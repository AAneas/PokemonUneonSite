-- 0012 (27/12/2026) : ce que l'utilisateur a demandé après avoir collé la 0011. Peut être rejoué sans erreur. À
-- coller après la 0011, qu'elle ait été collée avec ou sans les dernières retouches de la capture.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un objet nommé par un meneur hors de la liste du site, et la poche qu'il lui choisit (ou qu'il crée), valent
--      pour sa table (table_custom_items), plus pour tout le site ; ceux déjà rangés le restent pour les tables où un
--      personnage en a dans son sac. Les membres de la table les lisent (list_table_items) ;
--   2. capture : chaque joueur qui le veut prépare une Ball au même tour (throw_ball, cancel_throw) ; elle ne quitte
--      le sac que si elle est lancée. Le meneur choisit l'ordre des lancers (resolve_throws) : tant que le Pokémon
--      n'est pas capturé, ils se suivent ; capturé, ceux dont la Ball n'est pas partie choisissent à nouveau quoi faire ;
--   3. les types du Pokémon sauvage : visibles des meneurs, et d'un joueur si l'espèce est « vue » ou possédée dans le
--      Pokédex de son personnage actif (le scanner la rend « vue », pour ce personnage seulement).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Tables et colonnes

-- Les objets nommés par un meneur hors de la liste des objets du site : la poche du sac où ils vont, choisie par le
-- meneur la première fois (une poche de la liste, ou une qu'il crée), pour sa table (demande du 27/12/2026).
create table if not exists public.table_custom_items (
  table_id uuid not null references public.tables (id) on delete cascade,
  item text not null check (char_length(item) between 1 and 60),
  category text not null check (char_length(category) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (table_id, item)
);
alter table public.table_custom_items enable row level security;
revoke all on public.table_custom_items from public, anon, authenticated;

-- Ceux que la 0011 gardait pour tout le site : pour chaque table où un personnage en a dans son sac.
do $$
begin
  if to_regclass('public.custom_items') is not null then
    execute $sql$
      insert into public.table_custom_items (table_id, item, category, created_at)
      select distinct t.t, u.item, u.category, u.created_at
      from public.custom_items u
      join public.character_items i on i.item = u.item
      cross join lateral public.character_tables(i.character_id) t
      on conflict (table_id, item) do nothing
    $sql$;
    execute 'drop table public.custom_items';
  end if;
end;
$$;

-- Les Balls préparées au même tour (personnage, nom, Ball, capacités, moment), et les lancers du dernier tour lancé.
alter table public.table_encounters add column if not exists throw_requests jsonb not null default '[]'::jsonb;
alter table public.table_encounters add column if not exists turn_throws jsonb not null default '[]'::jsonb;
-- La seconde Ball en attente et le scan pour toute la table, de la dernière version de la 0011 : remplacés.
alter table public.table_encounters drop column if exists pending_throw;
alter table public.table_encounters drop column if exists scanned_by;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Le sac

-- Le sac d'un personnage : nom et quantité de chaque objet, par nom ; la poche d'un objet nommé par un meneur, celle
-- qu'il a choisie pour une des tables du personnage (la plus ancienne s'il y en a plusieurs).
create or replace function public.character_items_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', i.item, 'quantity', i.quantity, 'category', u.category))
    order by i.item), '[]'::jsonb)
  from public.character_items i
  left join lateral (
    select t.category from public.table_custom_items t
    where t.item = i.item and t.table_id in (select public.character_tables(p_character))
    order by t.created_at, t.table_id limit 1) u on true
  where i.character_id = p_character;
$$;

-- Un meneur range un objet qu'il nomme hors de la liste du site dans une poche du sac (une de la liste, ou une qu'il
-- crée) : pour sa table, avant de l'ajouter à un sac (demande du 27/12/2026).
create or replace function public.set_item_pocket(p_token text, p_table uuid, p_item text, p_category text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := public.item_name(p_item);
  v_category text := left(btrim(regexp_replace(coalesce(p_category, ''), '[[:cntrl:]]', ' ', 'g')), 40);
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table range un objet dans une poche.';
  end if;
  if v_item = '' or v_category = '' then
    raise exception 'Il faut un objet et une poche.';
  end if;
  insert into public.table_custom_items (table_id, item, category) values (p_table, v_item, v_category)
  on conflict (table_id, item) do update set category = excluded.category;
end;
$$;

-- Les objets nommés par les meneurs d'une table hors de la liste du site, avec leur poche : pour ses membres. Le site
-- les propose avec ceux de la liste, et leurs poches avec celles du sac.
create or replace function public.list_table_items(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('item', t.item, 'category', t.category) order by t.category, t.item)
    from public.table_custom_items t where t.table_id = p_table), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les rencontres et la capture

-- La rencontre telle que la voit un membre : selon qu'il est meneur, et selon son personnage (les types). L'ancienne
-- forme (meneur ou non) est retirée.
drop function if exists public.encounter_json(uuid, boolean);

-- Une rencontre comme la voit un membre de la table : les PV en pourcentage (en chiffres, avec le bonus de capture et
-- « veut rejoindre l'équipe », pour les meneurs seulement), le dernier lancer (sans le jet), les lancers du dernier
-- tour, les Balls prêtes (sans les capacités), le Pokémon capturé. Les types : pour les meneurs ; pour un joueur, si
-- l'espèce est « vue » ou possédée dans le Pokédex de son personnage actif à la table (le scanner la rend « vue »).
create or replace function public.encounter_json(p_id uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', e.id, 'tableId', e.table_id, 'zone', e.zone, 'place', e.place, 'period', e.period,
    'season', e.season, 'formId', e.form_id, 'level', e.level, 'sex', e.sex, 'shiny', e.shiny,
    'types', case when k.known then to_jsonb(e.types) else '[]'::jsonb end, 'typesKnown', k.known,
    'restricted', e.restricted, 'status', e.status, 'turns', e.turns, 'attacked', e.attacked, 'awaiting', e.awaiting,
    'rerollRequest', e.reroll_request, 'throws', e.throws, 'lastThrow', e.last_throw,
    'turnThrows', coalesce(e.turn_throws, '[]'::jsonb),
    'throwRequests', (select coalesce(jsonb_agg(r.value - 'moves' order by r.ordinality), '[]'::jsonb)
      from jsonb_array_elements(e.throw_requests) with ordinality r),
    'capturedPokemonId', case when e.state = 'captured' then e.pokemon_id end, 'state', e.state,
    'capturedBy', e.captured_by, 'capturedByName', (select c.sheet ->> 'name' from public.characters c where c.id = e.captured_by),
    'hpPercent', case when e.max_hp is null then 100 else round(100.0 * least(coalesce(e.hp, e.max_hp), e.max_hp) / e.max_hp)::integer end,
    'createdAt', e.created_at, 'endedAt', e.ended_at)
    || case when m.master then jsonb_build_object('hp', e.hp, 'maxHp', e.max_hp, 'bonus', e.bonus, 'wantsToJoin', e.wants_to_join)
      else '{}'::jsonb end
  from public.table_encounters e
  cross join lateral (select public.is_master_of(p_user, e.table_id) as master) m
  cross join lateral (select m.master or exists (
    select 1 from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    join public.character_pokedex d on d.character_id = c.id and d.pokemon_id = e.form_id and (d.seen or d.owned)
    where tm.table_id = e.table_id and tm.user_id = p_user) as known) k
  where e.id = p_id;
$$;

-- Un meneur de la table lance une rencontre : un Pokémon sauvage tiré par la base dans la zone (pour l'instant Bourg
-- Saint Fines-Herbes, V1), selon le lieu, le moment (jour ou nuit : choisi par le meneur tant que l'horloge de la table
-- n'existe pas) et la saison réelle en France. Une seule rencontre en cours par table : celle d'avant se termine. Le
-- sexe suit la part de femelles de l'espèce, le chromatique sort sur 777 au d1000, les PV sont au maximum ; personne ne
-- voit les dés. Le Pokémon devient « vu » pour les personnages actifs des membres (à partir du palier Confirmé). Noté au
-- journal.
create or replace function public.start_encounter(p_token text, p_table uuid, p_zone text, p_place text, p_period text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_season text := public.current_season();
  v_period text;
  v_block_season text;
  v_sides integer;
  v_roll integer;
  v_slot public.encounter_slots%rowtype;
  v_base integer;
  v_id uuid;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  -- Le bloc de la zone : le moment et la saison ne comptent que s'il en dépend.
  select s.period, s.season into v_period, v_block_season
  from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period in ('', coalesce(p_period, '')) and s.season in ('', v_season)
  order by (s.period <> '') desc, (s.season <> '') desc
  limit 1;
  if v_period is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  -- Le dé du bloc, sans la plage bonus du Capstick (pas encore : elle est vide au Bourg Saint Fines-Herbes).
  select max(s.roll_max) into v_sides from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period = v_period and s.season = v_block_season;
  v_roll := floor(random() * v_sides)::integer + 1;
  select * into v_slot from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period = v_period and s.season = v_block_season
    and v_roll between s.roll_min and s.roll_max;
  if v_slot.form_id is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  update public.table_encounters set state = 'ended', ended_at = now() where table_id = p_table and state = 'active';
  v_base := public.form_base_hp(v_slot.form_id);
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, started_by)
  values (p_table, v_slot.zone, v_slot.place, v_slot.period, v_slot.season, v_slot.form_id, v_slot.level,
    case when v_slot.female_ratio is null then null when random() < v_slot.female_ratio then 'f' else 'm' end,
    floor(random() * 1000)::integer + 1 = 777, v_slot.types, v_slot.restricted,
    case when v_base is not null then greatest(1, public.max_hp(v_base, v_slot.level)) end, v_user)
  returning id into v_id;
  insert into public.table_events (table_id, author_id, type, payload)
  select p_table, v_user, 'encounter', jsonb_build_object('action', 'start', 'formId', e.form_id, 'level', e.level,
    'shiny', e.shiny, 'place', e.place)
  from public.table_encounters e where e.id = v_id;
  perform public.mark_pokedex_seen(v_user, p_table, v_slot.form_id);
  return public.encounter_json(v_id, v_user);
end;
$$;

-- La rencontre d'une table, pour ses membres : celle en cours, sinon la dernière terminée depuis moins de 5 minutes
-- (pour que chacun en voie la fin) ; null sinon.
create or replace function public.get_table_encounter(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_id uuid;
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  select e.id into v_id from public.table_encounters e
  where e.table_id = p_table and (e.state = 'active' or e.ended_at > now() - interval '5 minutes')
  order by (e.state = 'active') desc, e.created_at desc
  limit 1;
  if v_id is null then
    return null;
  end if;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Un meneur change la rencontre en cours (PV pleins au départ, ajustés à la main) : niveau (les PV max suivent), PV
-- (null : au maximum), statut, tours écoulés, déjà attaqué, bonus de capture (titre, Baie Nanab…), « veut rejoindre
-- l'équipe » (capture d'office). Ce que p_changes ne contient pas reste tel quel.
create or replace function public.update_encounter(p_token text, p_encounter uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_encounter public.table_encounters%rowtype;
  v_level integer;
  v_base integer;
  v_max integer;
  v_status text;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null or not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table change la rencontre.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  if v_changes ? 'level' and (jsonb_typeof(v_changes -> 'level') <> 'number'
      or (v_changes ->> 'level')::numeric <> trunc((v_changes ->> 'level')::numeric)
      or (v_changes ->> 'level')::numeric not between 1 and 1000) then
    raise exception 'Le niveau doit être un nombre entier de 1 à 1000.';
  end if;
  if v_changes ? 'hp' and jsonb_typeof(v_changes -> 'hp') <> 'null' and (jsonb_typeof(v_changes -> 'hp') <> 'number'
      or (v_changes ->> 'hp')::numeric <> trunc((v_changes ->> 'hp')::numeric)
      or (v_changes ->> 'hp')::numeric not between 0 and 100000) then
    raise exception 'Les PV doivent être un nombre entier positif.';
  end if;
  if v_changes ? 'turns' and (jsonb_typeof(v_changes -> 'turns') <> 'number'
      or (v_changes ->> 'turns')::numeric <> trunc((v_changes ->> 'turns')::numeric)
      or (v_changes ->> 'turns')::numeric not between 0 and 1000) then
    raise exception 'Les tours écoulés sont un nombre entier de 0 à 1000.';
  end if;
  if v_changes ? 'bonus' and (jsonb_typeof(v_changes -> 'bonus') <> 'number'
      or (v_changes ->> 'bonus')::numeric <> trunc((v_changes ->> 'bonus')::numeric)
      or (v_changes ->> 'bonus')::numeric not between -100 and 100) then
    raise exception 'Le bonus de capture est un nombre entier de -100 à 100.';
  end if;
  if v_changes ? 'status' then
    v_status := nullif(public.character_text(v_changes -> 'status', 30), '');
    if v_status is not null and v_status not in ('Brûlure', 'Gel', 'Paralysie', 'Poison', 'Poison grave', 'Sommeil', 'Confusion',
        'Amour', 'Malédiction') then
      raise exception 'Statut inconnu.';
    end if;
  else
    v_status := v_encounter.status;
  end if;
  v_level := case when v_changes ? 'level' then (v_changes ->> 'level')::integer else v_encounter.level end;
  v_base := public.form_base_hp(v_encounter.form_id);
  v_max := case when v_base is not null then greatest(1, public.max_hp(v_base, v_level)) else v_encounter.max_hp end;
  update public.table_encounters set
    level = v_level,
    max_hp = v_max,
    hp = case
      when v_changes ? 'hp' and jsonb_typeof(v_changes -> 'hp') = 'null' then null
      when v_changes ? 'hp' then case when v_max is null then (v_changes ->> 'hp')::integer else least((v_changes ->> 'hp')::integer, v_max) end
      when hp is null or v_max is null then hp
      else least(hp, v_max) end,
    status = v_status,
    turns = case when v_changes ? 'turns' then (v_changes ->> 'turns')::integer else turns end,
    attacked = case when v_changes ? 'attacked' then coalesce(v_changes -> 'attacked' = 'true'::jsonb, false) else attacked end,
    bonus = case when v_changes ? 'bonus' then (v_changes ->> 'bonus')::integer else bonus end,
    wants_to_join = case when v_changes ? 'wantsToJoin' then coalesce(v_changes -> 'wantsToJoin' = 'true'::jsonb, false) else wants_to_join end
  where id = p_encounter;
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- La suite d'une rencontre. Un joueur qui a un personnage à la table demande une relance (« request_reroll ») ; un
-- meneur relance (« reroll » : une nouvelle rencontre au même endroit, au même moment), refuse la relance
-- (« refuse_reroll »), ou dit ce que fait le Pokémon après un lancer raté : il reste (« stay », tour suivant), attaque
-- (« attack », tour suivant, la Rapide Ball perd son bonus) ou fuit (« flee ») ; « end » termine la rencontre (les
-- Balls prêtes restent dans les sacs). Un joueur qui a un personnage à la table scanne le Pokémon (« scan ») : il
-- devient « vu » dans le Pokédex de ce personnage, même au palier Débutant, et ce joueur voit ses types. La demande de
-- relance, son refus, la relance, le scan, la fuite et la fin sont notés au journal.
create or replace function public.encounter_action(p_token text, p_encounter uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_master boolean;
  v_name text;
  v_scanner uuid;
  v_seen boolean;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  v_master := public.is_master_of(v_user, v_encounter.table_id);
  if p_action = 'scan' then
    select c.id, coalesce(c.sheet ->> 'name', '') into v_scanner, v_name
    from public.table_memberships m join public.characters c on c.id = m.active_character_id and c.user_id = m.user_id
    where m.table_id = v_encounter.table_id and m.user_id = v_user and not c.npc and not c.draft;
    if v_scanner is null then
      raise exception 'Seul un joueur qui a un personnage à la table scanne le Pokémon.';
    end if;
    select d.seen into v_seen from public.character_pokedex d where d.character_id = v_scanner and d.pokemon_id = v_encounter.form_id;
    if not coalesce(v_seen, false) then
      insert into public.table_events (table_id, author_id, character_id, type, payload)
      values (v_encounter.table_id, v_user, v_scanner, 'encounter', jsonb_build_object('action', 'scan', 'characterName', v_name,
        'formId', v_encounter.form_id));
    end if;
    insert into public.character_pokedex (character_id, pokemon_id, seen) values (v_scanner, v_encounter.form_id, true)
    on conflict (character_id, pokemon_id) do update set seen = true;
    perform public.pokedex_rewards(v_user, v_scanner, v_encounter.table_id);
    return public.encounter_json(p_encounter, v_user);
  end if;
  if p_action = 'request_reroll' then
    select coalesce(c.sheet ->> 'name', '') into v_name
    from public.table_memberships m join public.characters c on c.id = m.active_character_id
    where m.table_id = v_encounter.table_id and m.user_id = v_user;
    if v_name is null then
      raise exception 'Seul un joueur qui a un personnage à la table demande une relance.';
    end if;
    update public.table_encounters set reroll_request = v_name where id = p_encounter;
    insert into public.table_events (table_id, author_id, type, payload)
    values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll_request', 'characterName', v_name,
      'formId', v_encounter.form_id));
    return public.encounter_json(p_encounter, v_user);
  end if;
  if not v_master then
    raise exception 'Seul un meneur de la table décide de la suite de la rencontre.';
  end if;
  case p_action
    when 'stay', 'attack' then
      update public.table_encounters
      set turns = least(turns + 1, 1000), attacked = attacked or p_action = 'attack', awaiting = false
      where id = p_encounter;
    when 'flee', 'end' then
      update public.table_encounters
      set state = case when p_action = 'flee' then 'fled' else 'ended' end, ended_at = now(), awaiting = false,
        throw_requests = '[]'::jsonb
      where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', p_action, 'formId', v_encounter.form_id));
    when 'refuse_reroll' then
      update public.table_encounters set reroll_request = null where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll_refused',
        'characterName', coalesce(v_encounter.reroll_request, ''), 'formId', v_encounter.form_id));
    when 'reroll' then
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll', 'formId', v_encounter.form_id));
      return public.start_encounter(p_token, v_encounter.table_id, v_encounter.zone, v_encounter.place, nullif(v_encounter.period, ''));
    else
      raise exception 'Action inconnue.';
  end case;
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- Un lancer, dans l'ordre choisi par le meneur (resolve_throws) : la Ball quitte le sac (même ratée), la base tire le
-- d100, que personne ne voit. « Veut rejoindre l'équipe » : capturé d'office ; Master Ball : toujours ; sinon capturé à
-- partir de 90. Capturé, le Pokémon garde ses PV et son statut durable (la Soin Ball le soigne) et rejoint l'équipe
-- s'il y reste une place, sinon le PC avec le Capstick, sinon une Ball fermée ; ses capacités sont celles que le site
-- a envoyées. La Ball tremble 3 fois quand elle capture ; ratée, 3, 2 ou 1 fois selon qu'il manquait au plus 10, au
-- plus 25 ou davantage. Noté au journal, sans le jet ; un point de restauration suit chaque lancer. null : la Ball
-- n'est plus dans le sac, le personnage ne joue plus à la table, ou le Pokémon ne peut plus être capturé.
create or replace function public.throw_one_ball(p_user uuid, p_encounter uuid, p_character uuid, p_ball text, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := p_user;
  v_encounter public.table_encounters%rowtype;
  v_character public.characters%rowtype;
  v_ball text := public.item_name(p_ball);
  v_name text;
  v_score integer;
  v_captured boolean;
  v_shakes integer;
  v_slot integer;
  v_destination text;
  v_pokemon uuid;
  v_throw jsonb;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  select * into v_character from public.characters where id = p_character and not draft for update;
  if v_encounter.id is null or v_encounter.state <> 'active' or v_character.id is null
      or coalesce(v_encounter.hp, 1) <= 0 or v_encounter.restricted
      or not exists (select 1 from public.character_tables(p_character) t where t = v_encounter.table_id)
      or not exists (select 1 from public.character_items where character_id = p_character and item = v_ball) then
    return null;
  end if;
  v_name := coalesce(v_character.sheet ->> 'name', '');
  perform public.bag_add(p_character, v_ball, -1);
  v_score := public.capture_score(floor(random() * 100)::integer + 1, v_ball, v_encounter.hp, v_encounter.max_hp,
    v_encounter.level, v_encounter.status, 0, v_encounter.bonus, v_encounter.types, v_encounter.attacked, v_encounter.turns);
  v_captured := v_encounter.wants_to_join or v_ball = 'Master Ball' or v_score >= 90;
  v_shakes := case when v_captured or v_score >= 80 then 3 when v_score >= 65 then 2 else 1 end;
  if v_captured then
    select s into v_slot from generate_series(1, 6) s
    where not exists (select 1 from public.character_pokemon cp where cp.character_id = p_character and cp.slot = s)
    order by s limit 1;
    v_destination := case when v_slot is not null then 'team' when v_character.capstick then 'pc' else 'closed-ball' end;
    insert into public.character_pokemon (character_id, form_id, nickname, sex, level, hp, status, shiny, moves, slot, starter,
      region, sealed)
    values (p_character, v_encounter.form_id, '', v_encounter.sex, v_encounter.level,
      case when v_ball = 'Soin Ball' or v_encounter.hp >= v_encounter.max_hp then null else v_encounter.hp end,
      case when v_ball <> 'Soin Ball' and v_encounter.status in ('Brûlure', 'Gel', 'Paralysie', 'Poison', 'Poison grave', 'Sommeil')
        then v_encounter.status end,
      v_encounter.shiny, public.character_moves(p_moves, 4), v_slot, false, '', v_destination = 'closed-ball')
    returning id into v_pokemon;
  end if;
  v_throw := jsonb_build_object('n', v_encounter.throws + 1, 'ball', v_ball,
    'outcome', case when v_captured then 'captured' else 'failed' end, 'shakes', v_shakes,
    'characterId', p_character, 'characterName', v_name, 'destination', v_destination, 'at', now());
  update public.table_encounters set
    throws = throws + 1,
    last_throw = v_throw,
    awaiting = not v_captured,
    reroll_request = null,
    state = case when v_captured then 'captured' else state end,
    captured_by = case when v_captured then p_character else captured_by end,
    pokemon_id = case when v_captured then v_pokemon else pokemon_id end,
    ended_at = case when v_captured then now() else ended_at end
  where id = p_encounter;
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, v_encounter.table_id, 'capture', jsonb_build_object(
    'ball', v_ball, 'outcome', case when v_captured then 'captured' else 'failed' end, 'shakes', v_shakes,
    'destination', v_destination, 'formId', v_encounter.form_id, 'level', v_encounter.level, 'shiny', v_encounter.shiny));
  if v_captured then
    perform public.pokedex_rewards(v_user, p_character, v_encounter.table_id);
  end if;
  perform public.add_restore_point(v_encounter.table_id, 'capture', jsonb_build_object('characterName', v_name,
    'formId', v_encounter.form_id, 'outcome', case when v_captured then 'captured' else 'failed' end));
  return v_throw || jsonb_build_object('pokemonId', v_pokemon);
end;
$$;

-- Un joueur prépare une Ball de son sac pour le Pokémon de la rencontre (un meneur peut le faire à sa place, ou pour
-- un PNJ) : tous ceux qui le veulent au même tour, une Ball par personnage (la dernière choisie). Elle ne quitte le sac
-- que si elle est lancée : le meneur choisit l'ordre des lancers (resolve_throws). Impossible sur un Pokémon K.O., ni
-- sur un légendaire, fabuleux ou paradoxe avant l'amélioration finale du Capstick. Noté au journal.
create or replace function public.throw_ball(p_token text, p_encounter uuid, p_character uuid, p_ball text, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_character public.characters%rowtype;
  v_ball text := public.item_name(p_ball);
  v_name text;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null then
    raise exception 'Rencontre introuvable.';
  end if;
  select * into v_character from public.characters where id = p_character and not draft;
  if v_character.id is null or not exists (select 1 from public.character_tables(p_character) t where t = v_encounter.table_id) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_character.user_id <> v_user and not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul son joueur, ou un meneur de la table, lance les Balls d''un personnage.';
  end if;
  if v_encounter.state = 'captured' then
    raise exception 'Ce Pokémon a déjà été capturé.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  v_name := coalesce(v_character.sheet ->> 'name', '');
  if v_ball not in ('Poké Ball', 'Super Ball', 'Hyper Ball', 'Master Ball', 'Rapide Ball', 'Filet Ball', 'Faiblo Ball',
      'Chrono Ball', 'Soin Ball', 'Safari Ball') then
    raise exception 'Cette Ball ne sert pas contre un Pokémon sauvage.';
  end if;
  if coalesce(v_encounter.hp, 1) <= 0 then
    raise exception 'Un Pokémon K.O. ne peut pas être capturé.';
  end if;
  if v_encounter.restricted then
    raise exception 'Ce Pokémon ne peut pas être capturé avant l''amélioration finale du Capstick.';
  end if;
  if not exists (select 1 from public.character_items where character_id = p_character and item = v_ball) then
    raise exception 'Il n''y a plus de « % » dans le sac.', v_ball;
  end if;
  update public.table_encounters set throw_requests = coalesce((
      select jsonb_agg(r.value order by r.ordinality) from jsonb_array_elements(throw_requests) with ordinality r
      where r.value ->> 'characterId' <> p_character::text), '[]'::jsonb)
    || jsonb_build_array(jsonb_build_object('characterId', p_character, 'characterName', v_name, 'ball', v_ball,
      'moves', to_jsonb(public.character_moves(p_moves, 4)), 'at', now()))
  where id = p_encounter;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (v_encounter.table_id, v_user, p_character, 'encounter', jsonb_build_object('action', 'throw_request',
    'characterName', v_name, 'ball', v_ball, 'formId', v_encounter.form_id));
  return jsonb_build_object('outcome', 'requested',
    'message', 'Votre Ball est prête : le meneur choisit l''ordre des lancers. Elle ne quitte le sac que si elle est lancée.',
    'encounter', public.encounter_json(p_encounter, v_user));
end;
$$;

-- Une Ball prête retirée, avant d'être lancée : par le joueur du personnage, ou un meneur de la table.
create or replace function public.cancel_throw(p_token text, p_encounter uuid, p_character uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if not public.is_master_of(v_user, v_encounter.table_id)
      and not exists (select 1 from public.characters where id = p_character and user_id = v_user) then
    raise exception 'Seul son joueur, ou un meneur de la table, retire la Ball d''un personnage.';
  end if;
  update public.table_encounters set throw_requests = coalesce((
      select jsonb_agg(r.value order by r.ordinality) from jsonb_array_elements(throw_requests) with ordinality r
      where r.value ->> 'characterId' <> p_character::text), '[]'::jsonb)
  where id = p_encounter;
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- Un meneur lance les Balls prêtes dans l'ordre qu'il choisit (p_order : les personnages, dans l'ordre ; ceux qu'il
-- n'y met pas suivent, dans l'ordre où leur Ball a été préparée). Tant que le Pokémon n'est pas capturé, les lancers
-- se suivent ; capturé, les joueurs dont la Ball n'est pas partie choisissent à nouveau quoi faire de leur tour (noté
-- au journal), leur Ball reste dans le sac. Après un lancer raté, il faut d'abord dire ce que fait le Pokémon.
create or replace function public.resolve_throws(p_token text, p_encounter uuid, p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_request jsonb;
  v_throw jsonb;
  v_done jsonb := '[]'::jsonb;
  v_left text[] := '{}';
  v_captured boolean := false;
  v_pokemon uuid;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table lance les Balls prêtes.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  if v_encounter.awaiting then
    raise exception 'Dites d''abord ce que fait le Pokémon après la Ball ratée.';
  end if;
  if jsonb_array_length(v_encounter.throw_requests) = 0 then
    raise exception 'Aucune Ball n''est prête.';
  end if;
  for v_request in
    select r.value from jsonb_array_elements(v_encounter.throw_requests) with ordinality r
    order by coalesce((select o.ordinality from jsonb_array_elements_text(case when jsonb_typeof(p_order) = 'array'
      then p_order else '[]'::jsonb end) with ordinality o where o.value = r.value ->> 'characterId' limit 1), 1000 + r.ordinality)
  loop
    if v_captured then
      v_left := v_left || (v_request ->> 'characterName');
      continue;
    end if;
    v_throw := public.throw_one_ball(v_user, p_encounter, (v_request ->> 'characterId')::uuid, v_request ->> 'ball',
      coalesce(v_request -> 'moves', '[]'::jsonb));
    if v_throw is null then
      v_left := v_left || (v_request ->> 'characterName');
      continue;
    end if;
    v_captured := v_throw ->> 'outcome' = 'captured';
    if v_captured then
      v_pokemon := (v_throw ->> 'pokemonId')::uuid;
    end if;
    v_done := v_done || jsonb_build_array(v_throw - 'pokemonId');
  end loop;
  update public.table_encounters set throw_requests = '[]'::jsonb, turn_throws = v_done where id = p_encounter;
  if cardinality(v_left) > 0 then
    insert into public.table_events (table_id, author_id, type, payload)
    values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'throws_left',
      'names', to_jsonb(v_left), 'captured', v_captured, 'formId', v_encounter.form_id));
  end if;
  return jsonb_build_object('throws', v_done,
    'pokemon', case when v_pokemon is not null then public.pokemon_json(v_pokemon) end,
    'encounter', public.encounter_json(p_encounter, v_user));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Droits

revoke all on function
  public.character_items_json(uuid),
  public.encounter_json(uuid, uuid),
  public.throw_one_ball(uuid, uuid, uuid, text, jsonb),
  public.set_item_pocket(text, uuid, text, text),
  public.list_table_items(text, uuid),
  public.start_encounter(text, uuid, text, text, text),
  public.get_table_encounter(text, uuid),
  public.update_encounter(text, uuid, jsonb),
  public.encounter_action(text, uuid, text),
  public.throw_ball(text, uuid, uuid, text, jsonb),
  public.cancel_throw(text, uuid, uuid),
  public.resolve_throws(text, uuid, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.set_item_pocket(text, uuid, text, text),
  public.list_table_items(text, uuid),
  public.start_encounter(text, uuid, text, text, text),
  public.get_table_encounter(text, uuid),
  public.update_encounter(text, uuid, jsonb),
  public.encounter_action(text, uuid, text),
  public.throw_ball(text, uuid, uuid, text, jsonb),
  public.cancel_throw(text, uuid, uuid),
  public.resolve_throws(text, uuid, jsonb)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
