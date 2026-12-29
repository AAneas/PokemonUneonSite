-- 0018 (29/12/2026) : les combats sur l'écran de chaque joueur (étape 2 de l'ordre de la V0). Peut être rejoué sans
-- erreur. À coller après la 0017.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un combat de la table s'enregistre à chaque tour : le meneur le retrouve où il en était, même sur un autre
--      appareil. Le combat se joue toujours dans le navigateur du meneur, la base n'en calcule rien ;
--   2. chaque membre de la table le suit sur son écran, et ne reçoit que ce qu'il a le droit de voir : les PV selon
--      l'expertise de son personnage, les types d'un adversaire selon son Pokédex, rien de ce qui est encore caché ;
--   3. le joueur d'un personnage qui combat choisit ce que fait son Pokémon ; le meneur peut jouer à sa place ;
--   4. un point de restauration est posé avant chaque combat, et le journal de la table en note le début et la fin ;
--   5. un adversaire entré en combat compte comme « vu » dans le Pokédex, à partir de l'expertise Confirmé.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Les combats, et ce que chaque joueur y a choisi

create table if not exists public.table_battles (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables (id) on delete cascade,
  kind text not null check (kind in ('rencontre', 'dresseur', 'duel')),
  -- Le dresseur ou le champion affronté ; vide contre un Pokémon sauvage.
  title text not null default '' check (char_length(title) <= 80),
  encounter_id uuid references public.table_encounters (id) on delete set null,
  characters uuid[] not null,
  -- L'étape du combat, pour laquelle on choisit : « 3:action », « 3:entree » (un Pokémon doit d'abord entrer), « fin ».
  step text not null,
  -- Tout le combat, pour les meneurs seulement ; ce qui s'en montre, avant de cacher à chacun ce qu'il n'a pas le droit
  -- de voir ; ce que peut choisir chaque personnage, par identifiant.
  state jsonb not null,
  shown jsonb not null,
  orders jsonb not null,
  -- Les adversaires déjà notés « vus ».
  seen text[] not null default '{}',
  -- Augmente à chaque enregistrement : un écran en retard ne remplace pas ce qu'un autre a joué.
  version integer not null default 1,
  -- L'écran du meneur qui le joue.
  writer text not null default '' check (char_length(writer) <= 80),
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists table_battles_table on public.table_battles (table_id, created_at);

create table if not exists public.battle_choices (
  battle_id uuid not null references public.table_battles (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  -- Change à chaque choix : l'écran du meneur sait lesquels il a déjà joués.
  rev bigint generated always as identity,
  step text not null,
  choice jsonb not null,
  created_at timestamptz not null default now(),
  primary key (battle_id, character_id)
);

alter table public.table_battles enable row level security;
alter table public.battle_choices enable row level security;
revoke all on public.table_battles, public.battle_choices from public, anon, authenticated;

alter table public.restore_points drop constraint if exists restore_points_reason_check;
alter table public.restore_points add constraint restore_points_reason_check
  check (reason in ('evolution', 'character_added', 'character_removed', 'character_deleted', 'restore', 'capture', 'release', 'gift',
    'deposit', 'battle'));

alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp', 'battle'));

-- ---------------------------------------------------------------------------------------------------------
-- 2. Ce que l'écran du meneur enregistre

create or replace function public.check_battle_save(p_save jsonb)
returns void
language plpgsql
immutable
as $$
begin
  if jsonb_typeof(p_save) is distinct from 'object'
    or coalesce(p_save ->> 'step', '') !~ '^(fin|[0-9]{1,4}:(entree|action))$'
    or jsonb_typeof(p_save -> 'state') is distinct from 'object'
    or jsonb_typeof(p_save -> 'shown') is distinct from 'object'
    or jsonb_typeof(p_save -> 'shown' -> 'fighters') is distinct from 'array'
    or jsonb_typeof(p_save -> 'shown' -> 'log') is distinct from 'array'
    or jsonb_typeof(p_save -> 'orders') is distinct from 'object'
    or char_length(coalesce(p_save ->> 'writer', '')) > 80 then
    raise exception 'Combat illisible.';
  end if;
  if octet_length((p_save -> 'state')::text) > 2000000 or octet_length((p_save -> 'shown')::text) > 300000
    or octet_length((p_save -> 'orders')::text) > 600000 then
    raise exception 'Ce combat est trop long pour être enregistré.';
  end if;
end;
$$;

-- Les adversaires entrés en combat depuis le dernier enregistrement sont « vus » (questionnaire 71).
create or replace function public.note_battle_foes(p_user uuid, p_battle uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_battle public.table_battles%rowtype;
  v_species text;
begin
  select * into v_battle from public.table_battles where id = p_battle;
  for v_species in
    select distinct f ->> 'species' from jsonb_array_elements(v_battle.shown -> 'fighters') f
    where f ->> 'side' = 'adversaires' and f ? 'entered' and public.pokemon_id_ok(f ->> 'species')
      and not (f ->> 'species') = any (v_battle.seen)
    order by 1
  loop
    perform public.mark_pokedex_seen(p_user, v_battle.table_id, v_species);
    update public.table_battles set seen = seen || v_species where id = p_battle;
  end loop;
end;
$$;

-- Ce que le journal de la table retient d'un combat : qui s'y bat, contre qui.
create or replace function public.battle_event(p_battle uuid, p_action text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('action', p_action, 'kind', b.kind, 'opponent', b.title,
      'names', (select coalesce(jsonb_agg(coalesce(c.sheet ->> 'name', '') order by o.place), '[]'::jsonb)
        from unnest(b.characters) with ordinality o (id, place) join public.characters c on c.id = o.id),
      'formId', (select e.form_id from public.table_encounters e where e.id = b.encounter_id))
    || case when p_action = 'end' then jsonb_build_object('outcome', b.shown -> 'outcome') else '{}'::jsonb end
  from public.table_battles b where b.id = p_battle;
$$;

-- Un meneur lance un combat, ou plusieurs duels à la fois. Ceux que ces personnages menaient encore s'arrêtent là ; de
-- ceux qu'ils ont finis, plus rien ne se montre.
create or replace function public.start_battles(p_token text, p_table uuid, p_battles jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle jsonb;
  v_characters uuid[];
  v_encounter uuid;
  v_all uuid[] := '{}';
  v_encounters uuid[] := '{}';
  v_id uuid;
  v_started jsonb := '[]'::jsonb;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table peut lancer un combat.';
  end if;
  if jsonb_typeof(p_battles) is distinct from 'array' then
    raise exception 'Combat illisible.';
  end if;
  if jsonb_array_length(p_battles) not between 1 and 12 then
    raise exception 'De 1 à 12 combats se lancent à la fois.';
  end if;
  -- Deux meneurs ne lancent pas leurs combats en même temps.
  perform 1 from public.tables where id = p_table for no key update;

  for v_battle in select b from jsonb_array_elements(p_battles) b loop
    perform public.check_battle_save(v_battle -> 'save');
    if coalesce(v_battle ->> 'kind', '') not in ('rencontre', 'dresseur', 'duel') or char_length(coalesce(v_battle ->> 'title', '')) > 80
      or jsonb_typeof(v_battle -> 'characters') is distinct from 'array' then
      raise exception 'Combat illisible.';
    end if;
    v_characters := array(select c.id::uuid from jsonb_array_elements_text(v_battle -> 'characters') with ordinality c (id, place) order by c.place);
    if cardinality(v_characters) not between 1 and 12 then
      raise exception 'De 1 à 12 personnages mènent un combat.';
    end if;
    if exists (select 1 from unnest(v_characters) c where not exists (select 1 from public.character_tables(c) t where t = p_table)) then
      raise exception 'Ce personnage ne joue pas à cette table.';
    end if;
    if v_all && v_characters then
      raise exception 'Un personnage ne mène qu''un combat à la fois.';
    end if;
    v_all := v_all || v_characters;
    v_encounter := (v_battle ->> 'encounterId')::uuid;
    if v_encounter is not null then
      if not exists (select 1 from public.table_encounters where id = v_encounter and table_id = p_table and state = 'active') then
        raise exception 'Cette rencontre est terminée.';
      end if;
      v_encounters := v_encounters || v_encounter;
    end if;
  end loop;

  perform public.add_restore_point(p_table, 'battle', jsonb_build_object('kind', p_battles -> 0 ->> 'kind',
    'opponent', (select left(string_agg(distinct b ->> 'title', ', '), 200) from jsonb_array_elements(p_battles) b where b ->> 'title' <> ''),
    'formId', (select e.form_id from public.table_encounters e where e.id = v_encounters[1])));
  update public.table_battles set closed = true, version = version + 1, updated_at = now()
  where table_id = p_table and not closed and (characters && v_all or encounter_id = any (v_encounters));
  delete from public.table_battles where table_id = p_table
    and ((ended_at is not null and characters && v_all) or ((closed or ended_at is not null) and updated_at < now() - interval '1 day'));

  for v_battle in select b from jsonb_array_elements(p_battles) b loop
    insert into public.table_battles (table_id, kind, title, encounter_id, characters, step, state, shown, orders, writer, ended_at)
    values (p_table, v_battle ->> 'kind', coalesce(v_battle ->> 'title', ''), (v_battle ->> 'encounterId')::uuid,
      array(select c.id::uuid from jsonb_array_elements_text(v_battle -> 'characters') with ordinality c (id, place) order by c.place),
      v_battle -> 'save' ->> 'step', v_battle -> 'save' -> 'state', v_battle -> 'save' -> 'shown', v_battle -> 'save' -> 'orders',
      coalesce(v_battle -> 'save' ->> 'writer', ''), case when v_battle -> 'save' ->> 'step' = 'fin' then now() end)
    returning id into v_id;
    insert into public.table_events (table_id, author_id, type, payload)
    values (p_table, v_user, 'battle', public.battle_event(v_id, 'start'));
    perform public.note_battle_foes(v_user, v_id);
    v_started := v_started || jsonb_build_object('id', v_id, 'version', 1);
  end loop;
  return v_started;
end;
$$;

-- Le combat tel que l'écran du meneur vient de le jouer. `used` : les choix déjà joués, par personnage ; un choix fait
-- depuis reste. `closed` : le meneur arrête de le partager.
create or replace function public.save_battle(p_token text, p_battle uuid, p_version integer, p_save jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle public.table_battles%rowtype;
  v_step text := p_save ->> 'step';
begin
  select * into v_battle from public.table_battles where id = p_battle for update;
  if v_battle.id is null then
    raise exception 'Ce combat n''existe plus.' using errcode = 'UN004';
  end if;
  if not public.is_master_of(v_user, v_battle.table_id) then
    raise exception 'Seul un meneur de la table peut mener ce combat.';
  end if;
  if v_battle.closed then
    raise exception 'Ce combat est terminé.' using errcode = 'UN004';
  end if;
  if v_battle.version is distinct from p_version then
    raise exception 'Ce combat a continué sur un autre écran.' using errcode = 'UN003';
  end if;
  if p_save -> 'closed' = 'true'::jsonb then
    update public.table_battles set closed = true, version = version + 1, updated_at = now() where id = p_battle;
    delete from public.battle_choices where battle_id = p_battle;
    return p_version + 1;
  end if;

  perform public.check_battle_save(p_save);
  update public.table_battles set step = v_step, state = p_save -> 'state', shown = p_save -> 'shown', orders = p_save -> 'orders',
    writer = coalesce(p_save ->> 'writer', writer), version = version + 1, updated_at = now(),
    ended_at = case when v_step = 'fin' then coalesce(ended_at, now()) end
  where id = p_battle;
  delete from public.battle_choices c where c.battle_id = p_battle and (c.step <> v_step
    or c.rev <= case when jsonb_typeof(p_save -> 'used' -> c.character_id::text) = 'number' then (p_save -> 'used' ->> c.character_id::text)::numeric end);
  perform public.note_battle_foes(v_user, p_battle);
  if v_step = 'fin' and v_battle.ended_at is null then
    insert into public.table_events (table_id, author_id, type, payload)
    values (v_battle.table_id, v_user, 'battle', public.battle_event(p_battle, 'end'));
  end if;
  return p_version + 1;
end;
$$;

-- Tout un combat, pour le meneur qui le reprend (sur un autre appareil, ou quand son écran avait du retard).
create or replace function public.load_battle(p_token text, p_battle uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle public.table_battles%rowtype;
begin
  select * into v_battle from public.table_battles where id = p_battle;
  if v_battle.id is null then
    raise exception 'Ce combat n''existe plus.' using errcode = 'UN004';
  end if;
  if not public.is_master_of(v_user, v_battle.table_id) then
    raise exception 'Seul un meneur de la table peut mener ce combat.';
  end if;
  return jsonb_build_object('id', v_battle.id, 'tableId', v_battle.table_id, 'kind', v_battle.kind, 'title', v_battle.title,
    'encounterId', v_battle.encounter_id, 'characters', to_jsonb(v_battle.characters), 'step', v_battle.step, 'version', v_battle.version,
    'writer', v_battle.writer, 'closed', v_battle.closed, 'ended', v_battle.ended_at is not null, 'state', v_battle.state);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Ce que chacun en voit, et ce qu'il choisit

-- Ce qu'un lecteur voit d'un combat, comme `seenBattle` (src/domain/combat/sharedBattle.ts) : les PV en mots (Débutant),
-- en barre, puis en nombres ; les siens dès Confirmé, ceux des alliés dès Avancé, ceux des adversaires pour un Expert. Les
-- types d'un adversaire : une fois dans le Pokédex du personnage. Un meneur voit tout.
create or replace function public.battle_shown(p_shown jsonb, p_master boolean, p_mine uuid[], p_expertise text, p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with fighters as (
    select f.value as one, f.ordinality as place, v.view,
      p_master or f.value ->> 'side' = 'joueurs' or f.value ? 'tera' or exists (
        select 1 from public.character_pokedex d
        where d.character_id = p_character and d.pokemon_id = f.value ->> 'species' and (d.seen or d.owned)) as known
    from jsonb_array_elements(p_shown -> 'fighters') with ordinality f
    cross join lateral (select coalesce(f.value ->> 'owner' = any (p_mine::text[]), false) as own) o
    cross join lateral (select case
      when p_master then 2
      when p_expertise = 'debutant' then 0
      when f.value ->> 'side' = 'adversaires' then case when p_expertise = 'expert' then 2 else 1 end
      when o.own then 2
      when p_expertise = 'confirme' then 1
      else 2 end as view) v
    where p_master or o.own or f.value ->> 'place' <> 'réserve' or f.value ? 'entered'
  )
  select p_shown || jsonb_build_object(
    'fighters', (select coalesce(jsonb_agg(
        (one - 'types' - 'hp' - 'maxHp' - 'percent' - 'word')
        || case when known then jsonb_build_object('types', one -> 'types') else '{}'::jsonb end
        || case view when 2 then jsonb_build_object('hp', one -> 'hp', 'maxHp', one -> 'maxHp')
          when 1 then jsonb_build_object('percent', one -> 'percent')
          else jsonb_build_object('word', one -> 'word') end
        order by place), '[]'::jsonb) from fighters),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('turn', l.value -> 'turn', 'kind', l.value -> 'kind', 'text',
        case when not l.value ? 'plain' then l.value -> 'text'
          when l.value ? 'of' and not exists (
            select 1 from jsonb_array_elements_text(l.value -> 'of') told
            where not exists (select 1 from fighters where view = 2 and one ->> 'id' = told)) then l.value -> 'text'
          else l.value -> 'plain' end)
        order by l.ordinality), '[]'::jsonb)
      from jsonb_array_elements(p_shown -> 'log') with ordinality l));
$$;

-- Les combats de la table : ceux en cours, et la fin de ceux terminés depuis moins de 5 minutes. `p_known` : le sceau
-- (`seal`) de ceux que l'écran connaît déjà ; tant qu'il n'a pas changé, le combat n'est pas renvoyé.
create or replace function public.list_battles(p_token text, p_table uuid, p_known jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_active uuid;
begin
  select m.active_character_id into v_active from public.table_memberships m where m.table_id = p_table and m.user_id = v_user;
  if not found then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object('id', b.id, 'tableId', b.table_id, 'kind', b.kind, 'title', b.title, 'encounterId', b.encounter_id,
        'characters', to_jsonb(b.characters), 'mine', to_jsonb(m.mine), 'step', b.step, 'version', b.version, 'seal', s.seal,
        'ended', b.ended_at is not null, 'createdAt', b.created_at,
        'chosen', (select coalesce(jsonb_agg(c.character_id order by c.rev), '[]'::jsonb) from public.battle_choices c
          where c.battle_id = b.id and c.step = b.step),
        -- Une Ball prête tient lieu de tour : le meneur la lance quand il joue.
        'balls', (select coalesce(jsonb_agg(t ->> 'characterId'), '[]'::jsonb) from public.table_encounters e
          cross join lateral jsonb_array_elements(e.throw_requests) t where e.id = b.encounter_id and e.state = 'active'),
        'choices', (select coalesce(jsonb_agg(jsonb_build_object('character', c.character_id, 'rev', c.rev, 'choice', c.choice)
            order by c.rev), '[]'::jsonb) from public.battle_choices c
          where c.battle_id = b.id and c.step = b.step and (v_master or c.character_id = any (m.mine))))
      || case when v_master then jsonb_build_object('writer', b.writer, 'closed', b.closed) else '{}'::jsonb end
      || case when p_known ->> b.id::text is distinct from s.seal then jsonb_build_object(
          'shown', public.battle_shown(b.shown, v_master, m.mine, coalesce(r.expertise, 'debutant'), r.id),
          'orders', (select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb) from jsonb_each(b.orders) o where o.key = any (m.mine::text[])))
        else '{}'::jsonb end
      order by b.created_at, b.id)
    from public.table_battles b
    -- Ses personnages qui se battent ; à défaut, celui qu'il joue à cette table regarde.
    cross join lateral (select array(select c.id from public.characters c where c.id = any (b.characters) and c.user_id = v_user
      order by array_position(b.characters, c.id)) as mine) m
    left join public.characters r on r.id = coalesce(m.mine[1], v_active)
    cross join lateral (select b.version || '.' || case when v_master then 'mj' else coalesce(r.expertise, 'debutant') end as seal) s
    where b.table_id = p_table
      and ((not b.closed and (v_master or b.ended_at is null)) or b.ended_at > now() - interval '5 minutes')), '[]'::jsonb);
end;
$$;

-- Ce que fait un personnage à cette étape du combat ; sans choix (`null`), il reprend le sien. Le meneur peut le faire à
-- la place de son joueur (questionnaire 88). Réponse : le numéro du choix.
create or replace function public.choose_in_battle(p_token text, p_battle uuid, p_character uuid, p_step text, p_choice jsonb)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle public.table_battles%rowtype;
  v_rev bigint;
begin
  -- Plusieurs choisissent à la fois ; pas pendant que le tour s'enregistre.
  select * into v_battle from public.table_battles where id = p_battle for share;
  if v_battle.id is null then
    raise exception 'Ce combat n''existe plus.' using errcode = 'UN004';
  end if;
  if not public.is_master_of(v_user, v_battle.table_id) and not exists (
    select 1 from public.characters c where c.id = p_character and c.user_id = v_user
      and v_battle.table_id in (select public.character_tables(c.id))) then
    raise exception 'Seul son joueur, ou un meneur de la table, choisit pour un personnage.';
  end if;
  if not p_character = any (v_battle.characters) then
    raise exception 'Ce personnage ne participe pas à ce combat.';
  end if;
  if v_battle.closed or v_battle.ended_at is not null then
    raise exception 'Ce combat est terminé.' using errcode = 'UN004';
  end if;
  if v_battle.step is distinct from p_step then
    raise exception 'Le combat a continué : choisissez à nouveau.' using errcode = 'UN003';
  end if;
  if p_choice is null or jsonb_typeof(p_choice) = 'null' then
    delete from public.battle_choices where battle_id = p_battle and character_id = p_character;
    return null;
  end if;
  if jsonb_typeof(p_choice) <> 'object' or octet_length(p_choice::text) > 2000 then
    raise exception 'Choix illisible.';
  end if;
  insert into public.battle_choices (battle_id, character_id, step, choice) values (p_battle, p_character, p_step, p_choice)
  on conflict (battle_id, character_id) do update set step = excluded.step, choice = excluded.choice, created_at = now(), rev = default
  returning rev into v_rev;
  return v_rev;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Ce qui arrête un combat en dehors de l'écran de combat

-- Un personnage supprimé, seul ou avec le compte de son joueur : ses combats le sont aussi.
create or replace function public.forget_battles_of_character()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.table_battles where old.id = any (characters);
  return null;
end;
$$;
drop trigger if exists characters_forget_battles on public.characters;
create trigger characters_forget_battles after delete on public.characters
  for each row execute function public.forget_battles_of_character();

-- La table revient à un point de restauration : les combats en cours n'ont plus cours.
create or replace function public.close_battles_on_restore()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.table_battles set closed = true, version = version + 1, updated_at = now() where table_id = new.table_id and not closed;
  return null;
end;
$$;
drop trigger if exists table_events_close_battles on public.table_events;
create trigger table_events_close_battles after insert on public.table_events
  for each row when (new.type = 'restore') execute function public.close_battles_on_restore();

-- ---------------------------------------------------------------------------------------------------------
-- 5. Droits

revoke all on function public.check_battle_save(jsonb), public.note_battle_foes(uuid, uuid), public.battle_event(uuid, text),
  public.battle_shown(jsonb, boolean, uuid[], text, uuid), public.forget_battles_of_character(), public.close_battles_on_restore(),
  public.start_battles(text, uuid, jsonb), public.save_battle(text, uuid, integer, jsonb), public.load_battle(text, uuid),
  public.list_battles(text, uuid, jsonb), public.choose_in_battle(text, uuid, uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.start_battles(text, uuid, jsonb), public.save_battle(text, uuid, integer, jsonb), public.load_battle(text, uuid),
  public.list_battles(text, uuid, jsonb), public.choose_in_battle(text, uuid, uuid, text, jsonb)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
