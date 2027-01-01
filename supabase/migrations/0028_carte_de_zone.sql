-- 0028 (01/01/2027) : la carte de zone, et le texte à dire d'une note de scène dans le journal. Peut être rejoué sans erreur. À coller
-- en entier après la 0027, même si une première version de la 0028 (le texte de scène seul) a déjà été collée.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un meneur envoie au journal de la table le texte à dire d'une note de scène, et lui seul : ni le titre, ni le texte du meneur ;
--   2. une table retient les zones où elle est allée, celle d'où elle arrive, et la météo que règle un meneur ;
--   3. chaque personnage a sa place sur la carte de la zone : son joueur l'y déplace tant qu'un meneur est connecté et que le
--      personnage ne campe pas ni ne se bat ; un meneur déplace tout le monde, et y place ses PNJ ;
--   4. dans les hautes herbes, un personnage fait sa propre rencontre, une seule à la fois par table pour l'instant ; la première de la
--      zone est obligatoire : la fuir le ramène d'où il venait ;
--   5. un meneur garde pour sa table la carte d'une zone qu'il a modifiée ;
--   6. un joueur scanne aussi les Pokémon d'un combat.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Le texte de scène au journal

-- Un texte dit aux joueurs s'inscrit au journal de la table (« scene »).
alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp', 'battle', 'shop', 'zone', 'pc', 'clock', 'scene'));

-- Le texte à dire d'une note, au journal de la table, pour tous ses membres. Ni le titre ni le texte du meneur n'y vont : ils
-- peuvent dévoiler la suite. p_version : celle que le meneur a sous les yeux ; il n'envoie pas un texte qu'il n'a pas lu.
create or replace function public.tell_scene_note(p_token text, p_table uuid, p_id uuid, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.scene_notes_master(p_token, p_table, true);
  v_note public.scene_notes%rowtype;
begin
  select * into v_note from public.scene_notes where id = p_id and table_id = p_table;
  if not found then
    raise exception 'Cette note n''existe plus.';
  end if;
  if p_version is distinct from v_note.version then
    raise exception 'Cette note a été modifiée entre-temps.' using errcode = 'UN005';
  end if;
  if v_note.spoken = '' then
    raise exception 'Cette note n''a rien à dire aux joueurs.';
  end if;
  insert into public.table_events (table_id, author_id, type, payload)
  values (p_table, v_user, 'scene', jsonb_build_object('spoken', v_note.spoken));
  return public.scene_notes_json(p_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les zones visitées et la météo d'une table

-- visited : les zones où la table est allée, sans celle où elle est si elle n'en a jamais changé. came_from : celle d'où elle
-- arrive, pour que les personnages apparaissent du bon côté de la carte. weather : la météo du terrain ; null : aucune.
alter table public.tables add column if not exists visited text[] not null default '{}';
alter table public.tables add column if not exists came_from text;
alter table public.tables add column if not exists weather text;
alter table public.tables drop constraint if exists tables_weather_check;
alter table public.tables add constraint tables_weather_check check (weather in ('Zénith', 'Pluie', 'Grêle', 'Tempête de sable'));

-- La zone où est une table.
create or replace function public.table_zone(p_table uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(t.zone, public.start_zone(t.scenario)) from public.tables t where t.id = p_table;
$$;

-- Celles où elle est déjà allée, celle où elle est comprise.
create or replace function public.visited_zones(p_table uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select array(select distinct z from unnest(t.visited || coalesce(t.zone, public.start_zone(t.scenario))) z order by z)
  from public.tables t where t.id = p_table;
$$;

-- Les tables d'avant : les zones de leur journal, de leurs rencontres et de leurs points de restauration.
update public.tables t set visited = array(
  select distinct z from (
    select coalesce(t.zone, public.start_zone(t.scenario)) as z
    union select e.zone from public.table_encounters e where e.table_id = t.id
    union select v.payload ->> 'zone' from public.table_events v where v.table_id = t.id and v.type = 'zone'
    union select p.payload ->> 'from' from public.restore_points p where p.table_id = t.id and p.reason = 'zone') known
  where z <> '' and public.is_note_zone(z) order by z)
where t.visited = '{}';

-- Comme en 0026, avec les zones visitées, celle d'où la table arrive et la météo.
create or replace function public.table_json(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'inviteCode', t.invite_code, 'ownerId', t.owner_id,
    'capstickObtained', t.capstick_obtained, 'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries),
    'zone', coalesce(t.zone, public.start_zone(t.scenario)),
    'visited', to_jsonb(public.visited_zones(t.id)), 'cameFrom', t.came_from, 'weather', t.weather,
    'clock', coalesce(t.clock, public.start_clock(t.scenario)), 'dayStart', t.day_start, 'clockOffer', t.clock_offer,
    'createdAt', t.created_at, 'updatedAt', t.updated_at)
  from public.tables t where t.id = p_table;
$$;

-- Un meneur règle la météo ; vide ou null : aucune.
create or replace function public.set_table_weather(p_token text, p_table uuid, p_weather text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_weather text := nullif(p_weather, '');
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table change la météo.';
  end if;
  if v_weather is not null and v_weather not in ('Zénith', 'Pluie', 'Grêle', 'Tempête de sable') then
    raise exception 'Météo inconnue.';
  end if;
  update public.tables set weather = v_weather, updated_at = now() where id = p_table and weather is distinct from v_weather;
  if found then
    insert into public.table_events (table_id, author_id, type, payload)
    values (p_table, v_user, 'zone', jsonb_build_object('weather', coalesce(v_weather, '')));
  end if;
  return public.table_json(p_table);
end;
$$;

-- Un meneur coche ou décoche une zone visitée : celles d'avant le site, ou jouées à l'oral. Celle où est la table le reste.
create or replace function public.set_zone_visited(p_token text, p_table uuid, p_zone text, p_visited boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table dit où elle est allée.';
  end if;
  if coalesce(p_zone, '') = '' or not public.is_note_zone(p_zone) then
    raise exception 'Zone inconnue.';
  end if;
  update public.tables set updated_at = now(), visited = case when coalesce(p_visited, false)
    then array(select distinct z from unnest(visited || p_zone) z order by z) else array_remove(visited, p_zone) end
  where id = p_table and (p_zone = any (visited)) is distinct from coalesce(p_visited, false);
  return public.table_json(p_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les places sur la carte

-- La place d'un personnage, en tuiles, sur la carte d'une zone. Un personnage de joueur suit sa table : sa place ne vaut que dans la
-- zone où elle est ; sans place, le site le montre à l'arrivée. Un PNJ reste où un meneur l'a mis, même quand la table s'en va.
-- searched : il a fait la rencontre obligatoire des hautes herbes depuis que la table est là.
create table if not exists public.map_places (
  table_id uuid not null references public.tables (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  zone text not null check (zone <> '' and public.is_note_zone(zone)),
  x integer not null check (x between 0 and 199),
  y integer not null check (y between 0 and 199),
  searched boolean not null default false,
  moved_at timestamptz not null default now(),
  primary key (table_id, character_id)
);
create index if not exists map_places_character on public.map_places (character_id);

-- La carte d'une zone qu'un meneur a modifiée pour sa table (src/domain/map/zoneMap.ts) ; null : il est revenu à celle du site.
-- version : augmente à chaque écriture, pour qu'un meneur n'écrase pas sans le savoir ce qu'un autre vient d'écrire.
create table if not exists public.zone_maps (
  table_id uuid not null references public.tables (id) on delete cascade,
  zone text not null check (zone <> '' and public.is_note_zone(zone)),
  map jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (table_id, zone)
);
alter table public.map_places enable row level security;
alter table public.zone_maps enable row level security;
revoke all on public.map_places, public.zone_maps from public, anon, authenticated;

-- La table change de zone, de quelque façon que ce soit : la nouvelle est visitée, et les personnages des joueurs y arrivent. Un retour
-- à un point de la même zone ne déplace personne.
create or replace function public.note_table_zone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_from text := coalesce(old.zone, public.start_zone(old.scenario));
  v_to text := coalesce(new.zone, public.start_zone(new.scenario));
begin
  if v_from <> v_to then
    new.came_from := v_from;
    new.visited := array(select distinct z from unnest(old.visited || v_from || v_to) z order by z);
    delete from public.map_places m using public.characters c where m.table_id = new.id and c.id = m.character_id and not c.npc;
  end if;
  return new;
end;
$$;
drop trigger if exists tables_note_zone on public.tables;
create trigger tables_note_zone before update of zone on public.tables
  for each row execute function public.note_table_zone();

-- Ce personnage mène un combat à cette table.
create or replace function public.fights_at(p_table uuid, p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.table_battles b
    where b.table_id = p_table and p_character = any (b.characters) and not b.closed and b.ended_at is null);
$$;

-- Ce que montre la carte de la zone où est la table. Un joueur ne sait où sont les PNJ que dans les zones qu'il a visitées.
-- mapVersion : 0 tant que personne n'a modifié la carte de cette zone.
create or replace function public.table_map(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_zone text := public.table_zone(p_table);
  v_visited text[] := public.visited_zones(p_table);
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return (select jsonb_build_object('zone', v_zone, 'visited', to_jsonb(v_visited), 'cameFrom', t.came_from, 'weather', t.weather,
      'masterOnline', public.master_online(p_table, v_user),
      'mapVersion', coalesce((select z.version from public.zone_maps z where z.table_id = p_table and z.zone = v_zone), 0),
      'places', coalesce((
        select jsonb_agg(jsonb_build_object('characterId', m.character_id, 'zone', m.zone, 'x', m.x, 'y', m.y, 'searched', m.searched)
          order by m.character_id)
        from public.map_places m join public.characters c on c.id = m.character_id
        where m.table_id = p_table and case when c.npc then v_master or m.zone = any (v_visited) else m.zone = v_zone end
          and p_table in (select public.character_tables(m.character_id))), '[]'::jsonb),
      'fighting', coalesce((
        select jsonb_agg(distinct f.id) from public.table_battles b cross join unnest(b.characters) f (id)
        where b.table_id = p_table and not b.closed and b.ended_at is null), '[]'::jsonb))
    from public.tables t where t.id = p_table);
end;
$$;

-- Déplace des personnages : [{ "characterId", "x", "y" }] ; sans place ([{ "characterId" }]), un PNJ quitte la carte. p_zone : celle de la
-- carte que voit celui qui déplace. Le site seul connaît les obstacles ; la base dit qui bouge, et quand.
create or replace function public.move_on_map(p_token text, p_table uuid, p_zone text, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_move jsonb;
  v_character public.characters%rowtype;
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) not between 1 and 100 then
    raise exception 'Déplacement illisible.';
  end if;
  if p_zone is distinct from public.table_zone(p_table) then
    raise exception 'La table a changé de zone.';
  end if;
  for v_move in select m from jsonb_array_elements(p_moves) m loop
    select c.* into v_character from public.characters c
    where c.id::text = v_move ->> 'characterId' and not c.draft and p_table in (select public.character_tables(c.id));
    if v_character.id is null then
      raise exception 'Ce personnage ne joue pas à cette table.';
    end if;
    if not v_master then
      if v_character.npc or v_character.user_id <> v_user then
        raise exception 'Un joueur ne déplace que son personnage.';
      end if;
      perform public.check_presence(v_user, p_table, v_character.id);
      if public.fights_at(p_table, v_character.id) then
        raise exception 'Ce personnage est en combat : il bougera après.';
      end if;
    end if;
    if v_character.npc and coalesce(v_move ->> 'x', v_move ->> 'y') is null then
      delete from public.map_places where table_id = p_table and character_id = v_character.id;
      continue;
    end if;
    if coalesce(v_move ->> 'x', '') !~ '^[0-9]{1,3}$' or coalesce(v_move ->> 'y', '') !~ '^[0-9]{1,3}$'
        or greatest((v_move ->> 'x')::integer, (v_move ->> 'y')::integer) > 199 then
      raise exception 'Déplacement illisible.';
    end if;
    insert into public.map_places as m (table_id, character_id, zone, x, y)
    values (p_table, v_character.id, p_zone, (v_move ->> 'x')::integer, (v_move ->> 'y')::integer)
    on conflict (table_id, character_id) do update
      set zone = excluded.zone, x = excluded.x, y = excluded.y, searched = m.searched and m.zone = excluded.zone, moved_at = now();
  end loop;
  return public.table_map(p_token, p_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Les rencontres sur la carte

-- spot : l'endroit d'une rencontre des hautes herbes, celui du personnage qui la fait. Null : le site choisit un endroit de la carte.
-- from : d'où venait ce personnage, pour la rencontre obligatoire seulement, la première de la zone : la fuir l'y ramène.
alter table public.table_encounters add column if not exists spot_x integer;
alter table public.table_encounters add column if not exists spot_y integer;
alter table public.table_encounters add column if not exists from_x integer;
alter table public.table_encounters add column if not exists from_y integer;

-- Comme en 0021, avec l'endroit de la rencontre, et si elle est obligatoire.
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
    'rerollRequest', e.reroll_request, 'throws', e.throws, 'lastThrow', e.last_throw, 'bartered', to_jsonb(e.bartered),
    'turnThrows', coalesce(e.turn_throws, '[]'::jsonb),
    'throwRequests', (select coalesce(jsonb_agg(r.value - 'moves' order by r.ordinality), '[]'::jsonb)
      from jsonb_array_elements(e.throw_requests) with ordinality r),
    'capturedPokemonId', case when e.state = 'captured' then e.pokemon_id end, 'state', e.state,
    'capturedBy', e.captured_by, 'capturedByName', (select c.sheet ->> 'name' from public.characters c where c.id = e.captured_by),
    'metBy', e.met_by, 'metByName', (select c.sheet ->> 'name' from public.characters c where c.id = e.met_by),
    'spot', case when e.spot_x is not null and e.spot_y is not null then jsonb_build_object('x', e.spot_x, 'y', e.spot_y) end,
    'mandatory', e.from_x is not null,
    'loot', e.loot,
    'createdAt', e.created_at, 'endedAt', e.ended_at)
    || case when m.master or x.expertise <> 'debutant' then jsonb_build_object('hpPercent', round(100 * h.share)::integer)
      -- Les mots et les seuils du site (hpText, src/domain/character.ts).
      else jsonb_build_object('hpWord', case when h.share <= 0 then 'K.O.' when h.share > 0.5 then 'En pleine forme'
        when h.share > 0.2 then 'Fatigué' else 'À bout de forces' end) end
    || case when m.master or x.expertise = 'expert' then jsonb_build_object('hp', e.hp, 'maxHp', e.max_hp) else '{}'::jsonb end
    || case when m.master then jsonb_build_object('bonus', e.bonus, 'wantsToJoin', e.wants_to_join) else '{}'::jsonb end
  from public.table_encounters e
  cross join lateral (select public.is_master_of(p_user, e.table_id) as master) m
  cross join lateral (select m.master or exists (
    select 1 from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    join public.character_pokedex d on d.character_id = c.id and d.pokemon_id = e.form_id and (d.seen or d.owned)
    where tm.table_id = e.table_id and tm.user_id = p_user) as known) k
  cross join lateral (select case when e.max_hp is null then 1.0 else least(coalesce(e.hp, e.max_hp), e.max_hp)::numeric / e.max_hp end as share) h
  cross join lateral (select coalesce((
    select c.expertise from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    where tm.table_id = e.table_id and tm.user_id = p_user), 'debutant') as expertise) x
  where e.id = p_id;
$$;

-- Le tirage que faisait start_encounter (0026), pour toute la table ou pour un personnage, à un endroit de la carte.
create or replace function public.draw_encounter(p_user uuid, p_table uuid, p_zone text, p_place text, p_type text, p_character uuid,
  p_x integer, p_y integer, p_from_x integer, p_from_y integer)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_season text := public.current_season();
  v_phase text := case when exists (select 1 from public.tables t where t.id = p_table and 'apres-jeu' = any(t.discoveries))
    then 'apres' else 'avant' end;
  v_scenario text := (select t.scenario from public.tables t where t.id = p_table);
  v_moment text := public.table_moment(p_table);
  v_block_scenario text;
  v_period text;
  v_block_phase text;
  v_block_season text;
  v_sides integer;
  v_bonus integer := 0;
  v_level integer;
  v_roll integer;
  v_slot public.encounter_slots%rowtype;
  v_sex text;
  v_base integer;
  v_id uuid;
begin
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  -- Le type cherché au Capstick : un de ceux des badges de ce personnage, ou d'un personnage de la table, qui a le Capstick. Le plus
  -- amélioré de ces Capsticks compte.
  if p_type is not null then
    select max(coalesce(c.capstick_upgrades, 0)) into v_level
    from public.table_characters tc join public.characters c on c.id = tc.character_id
    where tc.table_id = p_table and (p_character is null or c.id = p_character)
      and c.capstick and not c.draft and p_type = any (public.badge_types(c.badges));
    if v_level is null then
      raise exception 'Le Capstick n''attire que les types des badges d''un personnage de la table qui l''a.';
    end if;
  end if;
  -- Le bloc de la zone : le scénario, le moment, la phase de la partie et la saison ne comptent que s'il en
  -- dépend.
  select s.scenario, s.period, s.phase, s.season into v_block_scenario, v_period, v_block_phase, v_block_season
  from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.scenario in ('', v_scenario) and s.period in ('', v_moment)
    and s.phase in ('', v_phase) and s.season in ('', v_season)
  order by (s.scenario <> '') desc, (s.period <> '') desc, (s.phase <> '') desc, (s.season <> '') desc
  limit 1;
  if v_period is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  -- Le dé du bloc et, quand un type est cherché au Capstick, sa plage bonus : une part du dé qui dépend de son niveau. Un
  -- résultat dans la plage bonus donne un Pokémon du bloc qui a ce type, chacun avec sa part habituelle ; sans aucun
  -- Pokémon de ce type dans le bloc, la plage bonus ne compte pas.
  select max(s.roll_max) into v_sides from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.scenario = v_block_scenario and s.period = v_period and s.phase = v_block_phase
    and s.season = v_block_season;
  if p_type is not null and exists (select 1 from public.encounter_slots s
      where s.zone = p_zone and s.place = p_place and s.scenario = v_block_scenario and s.period = v_period and s.phase = v_block_phase
        and s.season = v_block_season and p_type = any (s.types)) then
    v_bonus := greatest(1, round(v_sides * public.capstick_share(v_level) / 100.0)::integer);
  end if;
  v_roll := floor(random() * (v_sides + v_bonus))::integer + 1;
  if v_roll > v_sides then
    select s.roll_min into v_roll from public.encounter_slots s
    where s.zone = p_zone and s.place = p_place and s.scenario = v_block_scenario and s.period = v_period
      and s.phase = v_block_phase and s.season = v_block_season
      and p_type = any (s.types)
    order by -ln(1 - random()) / (s.roll_max - s.roll_min + 1)
    limit 1;
  end if;
  select * into v_slot from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.scenario = v_block_scenario and s.period = v_period
      and s.phase = v_block_phase and s.season = v_block_season
    and v_roll between s.roll_min and s.roll_max;
  if v_slot.form_id is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  -- Larveyette, Couverdure et Manternel se rencontrent sous la forme de la saison en cours, avec ses types, quelle que
  -- soit la forme écrite dans le bloc (demande du 28/12/2026).
  v_slot.types := public.seasonal_types(v_slot.form_id, v_slot.types);
  v_slot.form_id := public.seasonal_form(v_slot.form_id);
  -- Comme eux, ceux qui ont une forme de jour et une de nuit se rencontrent sous celle de l'heure.
  v_sex := case when v_slot.female_ratio is null then null when random() < v_slot.female_ratio then 'f' else 'm' end;
  v_slot.form_id := public.hour_form(v_slot.form_id, v_sex, v_moment = 'nuit');
  v_slot.types := public.hour_types(v_slot.form_id, v_slot.types);
  update public.table_encounters set state = 'ended', ended_at = now() where table_id = p_table and state = 'active';
  v_base := public.form_base_hp(v_slot.form_id);
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, started_by, met_by, spot_x, spot_y, from_x, from_y)
  values (p_table, v_slot.zone, v_slot.place, v_moment, v_slot.season, v_slot.form_id, v_slot.level, v_sex,
    floor(random() * 1000)::integer + 1 = 777, v_slot.types, v_slot.restricted,
    case when v_base is not null then greatest(1, public.max_hp(v_base, v_slot.level)) end, p_user, p_character, p_x, p_y,
    p_from_x, p_from_y)
  returning id into v_id;
  insert into public.table_events (table_id, author_id, type, payload)
  select p_table, p_user, 'encounter', jsonb_build_object('action', 'start', 'formId', e.form_id, 'level', e.level,
      'shiny', e.shiny, 'place', e.place)
    || case when c.id is not null then jsonb_build_object('characterName', coalesce(c.sheet ->> 'name', '')) else '{}'::jsonb end
  from public.table_encounters e left join public.characters c on c.id = e.met_by where e.id = v_id;
  perform public.mark_pokedex_seen(p_user, p_table, v_slot.form_id);
  return v_id;
end;
$$;

create or replace function public.start_encounter(p_token text, p_table uuid, p_zone text, p_place text, p_period text,
  p_type text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_id uuid;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  -- Deux instructions : encounter_json ne verrait pas une rencontre créée dans la sienne.
  v_id := public.draw_encounter(v_user, p_table, p_zone, p_place, p_type, null, null, null, null, null);
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Un personnage fouille les hautes herbes où il est : sa propre rencontre, la première fois d'office, ensuite quand son joueur le veut.
-- Une seule à la fois par table pour l'instant. p_from : d'où il venait, hors des hautes herbes ; sans lui, il reste où il est.
create or replace function public.search_grass(p_token text, p_table uuid, p_character uuid, p_zone text, p_x integer, p_y integer,
  p_type text, p_from_x integer default null, p_from_y integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
  v_first boolean;
  v_id uuid;
begin
  select c.user_id into v_owner from public.characters c
  where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id));
  if v_owner is null then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_owner <> v_user and not public.is_master_of(v_user, p_table) then
    raise exception 'Seul son joueur, ou un meneur de la table, fait fouiller un personnage.';
  end if;
  perform public.check_presence(v_user, p_table, p_character);
  if p_x is null or p_y is null or (p_from_x is null) <> (p_from_y is null)
      or least(p_x, p_y, p_from_x, p_from_y) < 0 or greatest(p_x, p_y, p_from_x, p_from_y) > 199 then
    raise exception 'Déplacement illisible.';
  end if;
  -- Deux joueurs qui fouillent ensemble ne lancent qu'une rencontre.
  perform 1 from public.tables where id = p_table for update;
  if p_zone is distinct from public.table_zone(p_table) then
    raise exception 'La table a changé de zone.';
  end if;
  if public.fights_at(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il fouillera après.';
  end if;
  if exists (select 1 from public.table_encounters where table_id = p_table and state = 'active') then
    raise exception 'Une rencontre est déjà en cours à cette table : il faut attendre sa fin.';
  end if;
  v_first := not exists (select 1 from public.map_places
    where table_id = p_table and character_id = p_character and zone = p_zone and searched);
  v_id := public.draw_encounter(v_user, p_table, p_zone, 'herbes', nullif(p_type, ''), p_character, p_x, p_y,
    case when v_first then coalesce(p_from_x, p_x) end, case when v_first then coalesce(p_from_y, p_y) end);
  insert into public.map_places (table_id, character_id, zone, x, y, searched) values (p_table, p_character, p_zone, p_x, p_y, true)
  on conflict (table_id, character_id) do update
    set zone = excluded.zone, x = excluded.x, y = excluded.y, searched = true, moved_at = now();
  return public.encounter_json(v_id, v_user);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Le scanner

-- Le personnage que joue cet utilisateur à la table note l'espèce « vue », même débutant ; le journal le dit la première fois.
create or replace function public.scan_species(p_user uuid, p_table uuid, p_species text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scanner uuid;
  v_name text;
begin
  select c.id, coalesce(c.sheet ->> 'name', '') into v_scanner, v_name
  from public.table_memberships m join public.characters c on c.id = m.active_character_id and c.user_id = m.user_id
  where m.table_id = p_table and m.user_id = p_user and not c.npc and not c.draft;
  if v_scanner is null then
    raise exception 'Seul un joueur qui a un personnage à la table scanne le Pokémon.';
  end if;
  if not exists (select 1 from public.character_pokedex d where d.character_id = v_scanner and d.pokemon_id = p_species and d.seen) then
    insert into public.table_events (table_id, author_id, character_id, type, payload)
    values (p_table, p_user, v_scanner, 'encounter', jsonb_build_object('action', 'scan', 'characterName', v_name, 'formId', p_species));
  end if;
  insert into public.character_pokedex (character_id, pokemon_id, seen) values (v_scanner, p_species, true)
  on conflict (character_id, pokemon_id) do update set seen = true;
  perform public.pokedex_rewards(p_user, v_scanner, p_table);
end;
$$;

-- Un Pokémon qui se bat : sur le terrain, et pas hors d'atteinte (Vol, Tunnel, Plongée).
create or replace function public.scan_fighter(p_token text, p_battle uuid, p_fighter text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle public.table_battles%rowtype;
  v_one jsonb;
begin
  select * into v_battle from public.table_battles where id = p_battle;
  if v_battle.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_battle.table_id and user_id = v_user) then
    raise exception 'Combat introuvable.';
  end if;
  if v_battle.closed or v_battle.ended_at is not null then
    raise exception 'Ce combat est terminé.' using errcode = 'UN004';
  end if;
  select f into v_one from jsonb_array_elements(v_battle.shown -> 'fighters') f where f ->> 'id' = p_fighter;
  if v_one is null or v_one ->> 'place' is distinct from 'terrain' or not public.pokemon_id_ok(v_one ->> 'species')
      or exists (select 1 from jsonb_array_elements_text(coalesce(v_one -> 'tags', '[]'::jsonb)) t where t like '%(hors d''atteinte)') then
    raise exception 'Ce Pokémon n''est pas visible : le scanner ne le voit pas.';
  end if;
  perform public.scan_species(v_user, v_battle.table_id, v_one ->> 'species');
  return jsonb_build_object('species', v_one ->> 'species');
end;
$$;

-- Comme en 0012 ; une relance garde celui qui a fait la rencontre, son endroit, et si elle est obligatoire. « escape » : c'est ce
-- personnage qui s'enfuit. La rencontre obligatoire l'empêche alors d'avancer : il revient d'où il venait, et la retrouvera dès ses
-- prochains pas dans les hautes herbes (décision du 26/12/2026).
create or replace function public.encounter_action(p_token text, p_encounter uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_name text;
  v_id uuid := p_encounter;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  if p_action = 'scan' then
    perform public.scan_species(v_user, v_encounter.table_id, v_encounter.form_id);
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
  if not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table décide de la suite de la rencontre.';
  end if;
  case p_action
    when 'stay', 'attack' then
      update public.table_encounters
      set turns = least(turns + 1, 1000), attacked = attacked or p_action = 'attack', awaiting = false
      where id = p_encounter;
    when 'flee', 'end', 'escape' then
      update public.table_encounters
      set state = case when p_action = 'flee' then 'fled' else 'ended' end, ended_at = now(), awaiting = false,
        throw_requests = '[]'::jsonb
      where id = p_encounter;
      if p_action = 'escape' and v_encounter.from_x is not null then
        update public.map_places set x = v_encounter.from_x, y = v_encounter.from_y, searched = false, moved_at = now()
        where table_id = v_encounter.table_id and character_id = v_encounter.met_by and zone = v_encounter.zone;
      end if;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', p_action, 'formId', v_encounter.form_id)
        || case when p_action = 'escape' then jsonb_build_object('back', v_encounter.from_x is not null, 'characterName',
          coalesce((select c.sheet ->> 'name' from public.characters c where c.id = v_encounter.met_by), '')) else '{}'::jsonb end);
    when 'refuse_reroll' then
      update public.table_encounters set reroll_request = null where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll_refused',
        'characterName', coalesce(v_encounter.reroll_request, ''), 'formId', v_encounter.form_id));
    when 'reroll' then
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll', 'formId', v_encounter.form_id));
      v_id := public.draw_encounter(v_user, v_encounter.table_id, v_encounter.zone, v_encounter.place, null,
        v_encounter.met_by, v_encounter.spot_x, v_encounter.spot_y, v_encounter.from_x, v_encounter.from_y);
    else
      raise exception 'Action inconnue.';
  end case;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. La carte modifiée par un meneur

-- La carte d'une zone à cette table ; « map » null : celle du site.
create or replace function public.zone_map(p_token text, p_table uuid, p_zone text)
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
  return coalesce((select jsonb_build_object('zone', z.zone, 'version', z.version, 'map', z.map)
      from public.zone_maps z where z.table_id = p_table and z.zone = p_zone),
    jsonb_build_object('zone', p_zone, 'version', 0, 'map', null));
end;
$$;

-- p_map null : revient à la carte du site. p_version : celle qu'a ouverte le meneur, 0 s'il est parti de celle du site. Le site contrôle
-- ce qu'elle contient chaque fois qu'il la lit ; la base n'en garde que la taille.
create or replace function public.save_zone_map(p_token text, p_table uuid, p_zone text, p_map jsonb, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_version integer;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table modifie sa carte.';
  end if;
  if coalesce(p_zone, '') = '' or not public.is_note_zone(p_zone) then
    raise exception 'Zone inconnue.';
  end if;
  if p_map is not null and jsonb_typeof(p_map) not in ('object', 'null') then
    raise exception 'Carte illisible.';
  end if;
  if octet_length(p_map::text) > 65536 then
    raise exception 'Cette carte est trop lourde.';
  end if;
  perform 1 from public.tables where id = p_table for update;
  select z.version into v_version from public.zone_maps z where z.table_id = p_table and z.zone = p_zone;
  if coalesce(v_version, 0) is distinct from p_version then
    raise exception 'Cette carte a été modifiée entre-temps.' using errcode = 'UN005';
  end if;
  insert into public.zone_maps as z (table_id, zone, map) values (p_table, p_zone, case when jsonb_typeof(p_map) = 'object' then p_map end)
  on conflict (table_id, zone) do update set map = excluded.map, version = z.version + 1, updated_at = now();
  return public.zone_map(p_token, p_table, p_zone);
end;
$$;

revoke all on function public.tell_scene_note(text, uuid, uuid, integer), public.table_zone(uuid), public.visited_zones(uuid),
  public.table_json(uuid), public.set_table_weather(text, uuid, text), public.set_zone_visited(text, uuid, text, boolean),
  public.note_table_zone(), public.fights_at(uuid, uuid), public.table_map(text, uuid), public.move_on_map(text, uuid, text, jsonb),
  public.encounter_json(uuid, uuid), public.draw_encounter(uuid, uuid, text, text, text, uuid, integer, integer, integer, integer),
  public.start_encounter(text, uuid, text, text, text, text),
  public.search_grass(text, uuid, uuid, text, integer, integer, text, integer, integer),
  public.scan_species(uuid, uuid, text), public.scan_fighter(text, uuid, text), public.encounter_action(text, uuid, text),
  public.zone_map(text, uuid, text), public.save_zone_map(text, uuid, text, jsonb, integer)
  from public, anon, authenticated;
grant execute on function public.tell_scene_note(text, uuid, uuid, integer), public.set_table_weather(text, uuid, text),
  public.set_zone_visited(text, uuid, text, boolean), public.table_map(text, uuid), public.move_on_map(text, uuid, text, jsonb),
  public.start_encounter(text, uuid, text, text, text, text),
  public.search_grass(text, uuid, uuid, text, integer, integer, text, integer, integer),
  public.scan_fighter(text, uuid, text), public.encounter_action(text, uuid, text), public.zone_map(text, uuid, text),
  public.save_zone_map(text, uuid, text, jsonb, integer)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
