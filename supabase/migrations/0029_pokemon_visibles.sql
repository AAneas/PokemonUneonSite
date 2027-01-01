-- 0029 (01/01/2027) : les Pokémon visibles sur la carte, la rencontre obligatoire des Routes, l'heure proposée quand la table change de
-- zone. Peut être rejoué sans erreur. À coller après la 0028.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. chaque jour de jeu, deux Pokémon visibles attendent dans la zone où est la table. Un personnage en approche un : c'est une
--      rencontre, toujours une seule à la fois par table pour l'instant. Battu, capturé ou enfui, il n'est plus là jusqu'au
--      lendemain ; si c'est le personnage qui s'en va, il reste. Un joueur peut aussi le scanner ;
--   2. la première rencontre des hautes herbes n'est obligatoire que sur une Route (R1 à R9), et jamais pour un PNJ ; un personnage en
--      pleine rencontre ne bouge plus avant la fin ;
--   3. quand la table change de zone, la base propose aux meneurs d'avancer l'heure d'une heure.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Le tirage d'un Pokémon sauvage

-- Le Pokémon que donne le dé d'un lieu de la zone, à l'heure et à la saison de la table, comme le faisait draw_encounter (0028). Sans
-- form_id : rien ne se rencontre là à ce moment. p_type : le type cherché au Capstick de p_character, ou d'un personnage de la table.
create or replace function public.draw_pokemon(p_table uuid, p_zone text, p_place text, p_type text, p_character uuid,
  out form_id text, out level integer, out sex text, out shiny boolean, out types text[], out restricted boolean, out season text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_scenario text;
  v_phase text;
  v_moment text := public.table_moment(p_table);
  v_capstick integer;
  v_key record;
  v_block public.encounter_slots[];
  v_sides integer;
  v_bonus integer := 0;
  v_roll integer;
  v_slot public.encounter_slots%rowtype;
begin
  -- Le type cherché au Capstick : un de ceux des badges de ce personnage, ou d'un personnage de la table, qui a le Capstick. Le plus
  -- amélioré de ces Capsticks compte.
  if p_type is not null then
    select max(coalesce(c.capstick_upgrades, 0)) into v_capstick
    from public.table_characters tc join public.characters c on c.id = tc.character_id
    where tc.table_id = p_table and (p_character is null or c.id = p_character)
      and c.capstick and not c.draft and p_type = any (public.badge_types(c.badges));
    if v_capstick is null then
      raise exception 'Le Capstick n''attire que les types des badges d''un personnage de la table qui l''a.';
    end if;
  end if;
  -- Le bloc de la zone : le scénario, le moment, la phase de la partie et la saison ne comptent que s'il en dépend.
  select t.scenario, case when 'apres-jeu' = any (t.discoveries) then 'apres' else 'avant' end into v_scenario, v_phase
  from public.tables t where t.id = p_table;
  select s.scenario, s.period, s.phase, s.season into v_key
  from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.scenario in ('', v_scenario) and s.period in ('', v_moment)
    and s.phase in ('', v_phase) and s.season in ('', public.current_season())
  order by (s.scenario <> '') desc, (s.period <> '') desc, (s.phase <> '') desc, (s.season <> '') desc
  limit 1;
  v_block := array(select s from public.encounter_slots s where s.zone = p_zone and s.place = p_place
    and s.scenario = v_key.scenario and s.period = v_key.period and s.phase = v_key.phase and s.season = v_key.season);
  select max(s.roll_max) into v_sides from unnest(v_block) s;
  if v_sides is null then
    return;
  end if;
  -- Le dé du bloc et, quand un type est cherché au Capstick, sa plage bonus : une part du dé qui dépend de son niveau. Un résultat dans
  -- la plage bonus donne un Pokémon du bloc qui a ce type, chacun avec sa part habituelle ; sans aucun Pokémon de ce type dans le bloc,
  -- la plage bonus ne compte pas.
  if p_type is not null and exists (select 1 from unnest(v_block) s where p_type = any (s.types)) then
    v_bonus := greatest(1, round(v_sides * public.capstick_share(v_capstick) / 100.0)::integer);
  end if;
  v_roll := floor(random() * (v_sides + v_bonus))::integer + 1;
  select s.* into v_slot from unnest(v_block) s
  where case when v_roll > v_sides then p_type = any (s.types) else v_roll between s.roll_min and s.roll_max end
  order by case when v_roll > v_sides then -ln(1 - random()) / (s.roll_max - s.roll_min + 1) end
  limit 1;
  if v_slot.form_id is null then
    return;
  end if;
  -- Larveyette, Couverdure et Manternel se rencontrent sous la forme de la saison en cours, avec ses types, quelle que soit la forme
  -- écrite dans le bloc (demande du 28/12/2026) ; ceux qui ont une forme de jour et une de nuit, sous celle de l'heure.
  sex := case when v_slot.female_ratio is null then null when random() < v_slot.female_ratio then 'f' else 'm' end;
  form_id := public.hour_form(public.seasonal_form(v_slot.form_id), sex, v_moment = 'nuit');
  types := public.hour_types(form_id, public.seasonal_types(v_slot.form_id, v_slot.types));
  level := v_slot.level;
  shiny := floor(random() * 1000)::integer + 1 = 777;
  restricted := v_slot.restricted;
  season := v_slot.season;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les Pokémon visibles

-- Ceux de la carte d'une zone, un jour de jeu : deux (n), les mêmes toute la journée, même si la table s'en va et revient. Le site leur
-- choisit une place d'après leur identifiant. gone_at : battu, capturé ou enfui depuis.
create table if not exists public.map_pokemon (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables (id) on delete cascade,
  zone text not null check (zone <> '' and public.is_note_zone(zone)),
  day integer not null,
  n integer not null check (n in (1, 2)),
  form_id text not null check (char_length(form_id) between 1 and 40),
  level integer not null check (level between 1 and 1000),
  sex text check (sex in ('m', 'f')),
  shiny boolean not null default false,
  types text[] not null,
  restricted boolean not null default false,
  gone_at timestamptz,
  unique (table_id, zone, day, n)
);
alter table public.map_pokemon enable row level security;
revoke all on public.map_pokemon from public, anon, authenticated;

-- visible_id : le Pokémon visible que fait affronter cette rencontre.
alter table public.table_encounters add column if not exists visible_id uuid references public.map_pokemon (id) on delete set null;

-- Tire un Pokémon visible ; s'il y en avait déjà un à cette place, il le remplace. Rien si la zone n'en a pas.
create or replace function public.draw_visible(p_table uuid, p_zone text, p_day integer, p_n integer)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.map_pokemon as m (table_id, zone, day, n, form_id, level, sex, shiny, types, restricted)
  select p_table, p_zone, p_day, p_n, d.form_id, d.level, d.sex, d.shiny, d.types, d.restricted
  from public.draw_pokemon(p_table, p_zone, 'visible', null, null) d where d.form_id is not null
  on conflict (table_id, zone, day, n) do update set form_id = excluded.form_id, level = excluded.level, sex = excluded.sex,
    shiny = excluded.shiny, types = excluded.types, restricted = excluded.restricted;
$$;

-- Ceux de la zone où est une table, ce jour-là, s'ils n'ont pas encore été tirés.
create or replace function public.fill_map(p_table uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.draw_visible(p_table, h.zone, h.day, n)
  from (select public.table_zone(p_table) as zone, public.table_day(p_table) as day) h cross join generate_series(1, 2) n
  where not exists (select 1 from public.map_pokemon m where m.table_id = p_table and m.zone = h.zone and m.day = h.day and m.n = n);
$$;

-- À la création d'une table, à son arrivée dans une zone, au changement du jour de jeu.
create or replace function public.follow_table_day()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.fill_map(new.id);
  return null;
end;
$$;
drop trigger if exists tables_fill_map on public.tables;
create trigger tables_fill_map after insert or update of zone, scenario, clock, day_start on public.tables
  for each row execute function public.follow_table_day();

-- Une rencontre finie : battu (plus de PV), capturé ou enfui, le Pokémon visible s'en va.
create or replace function public.note_visible_gone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.map_pokemon set gone_at = now() where id = new.visible_id and (new.state in ('captured', 'fled') or new.hp = 0);
  return null;
end;
$$;
drop trigger if exists table_encounters_visible_gone on public.table_encounters;
create trigger table_encounters_visible_gone after update of state on public.table_encounters
  for each row when (old.state = 'active' and new.state <> 'active' and new.visible_id is not null) execute function public.note_visible_gone();

-- Un retour à un point de restauration (restore_table, 0026, le dit au journal) ramène ceux qui sont partis depuis.
create or replace function public.bring_visible_back()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.map_pokemon set gone_at = null where table_id = new.table_id and gone_at > (new.payload ->> 'pointAt')::timestamptz;
  return null;
end;
$$;
drop trigger if exists table_events_bring_visible_back on public.table_events;
create trigger table_events_bring_visible_back after insert on public.table_events
  for each row when (new.type = 'restore') execute function public.bring_visible_back();

-- Le personnage que joue cet utilisateur à la table a vu, scanné ou possédé l'espèce : il en connaît les types.
create or replace function public.knows_species(p_user uuid, p_table uuid, p_species text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    join public.character_pokedex d on d.character_id = c.id and d.pokemon_id = p_species and (d.seen or d.owned)
    where tm.table_id = p_table and tm.user_id = p_user);
$$;

-- Comme en 0028, avec les Pokémon visibles du jour, sous leur forme de l'heure ; types null : ce joueur ne les connaît pas.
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
        where b.table_id = p_table and not b.closed and b.ended_at is null), '[]'::jsonb),
      'pokemon', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'formId', f.id, 'level', m.level, 'sex', m.sex, 'shiny', m.shiny,
          'types', case when v_master or public.knows_species(v_user, p_table, f.id) then to_jsonb(public.hour_types(f.id, m.types)) end) order by m.n)
        from public.map_pokemon m
        cross join lateral (select public.hour_form(m.form_id, m.sex, public.table_moment(p_table) = 'nuit') as id) f
        where m.table_id = p_table and m.zone = v_zone and m.day = public.table_day(p_table) and m.gone_at is null), '[]'::jsonb))
    from public.tables t where t.id = p_table);
end;
$$;

-- Comme en 0028, avec le Pokémon visible dont il s'agit.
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
    'mandatory', e.from_x is not null, 'visibleId', e.visible_id,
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
  cross join lateral (select m.master or public.knows_species(p_user, e.table_id, e.form_id) as known) k
  cross join lateral (select case when e.max_hp is null then 1.0 else least(coalesce(e.hp, e.max_hp), e.max_hp)::numeric / e.max_hp end as share) h
  cross join lateral (select coalesce((
    select c.expertise from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    where tm.table_id = e.table_id and tm.user_id = p_user), 'debutant') as expertise) x
  where e.id = p_id;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les rencontres

-- La rencontre de la table à partir de maintenant, à la place de celle qui durait encore : le journal la dit, et le Pokédex la note. p_met :
-- où, quoi et par qui ; ses PV sont au maximum.
create or replace function public.begin_encounter(p_user uuid, p_met public.table_encounters)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_base integer := public.form_base_hp(p_met.form_id);
  v_id uuid;
begin
  update public.table_encounters set state = 'ended', ended_at = now() where table_id = p_met.table_id and state = 'active';
  -- Relancé une fois battu, un Pokémon visible a laissé sa place à un autre, qui est bien là.
  update public.map_pokemon set gone_at = null where id = p_met.visible_id;
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, started_by, met_by, spot_x, spot_y, from_x, from_y, visible_id)
  values (p_met.table_id, p_met.zone, p_met.place, public.table_moment(p_met.table_id), p_met.season, p_met.form_id, p_met.level, p_met.sex,
    p_met.shiny, p_met.types, p_met.restricted, case when v_base is not null then greatest(1, public.max_hp(v_base, p_met.level)) end,
    p_user, p_met.met_by, p_met.spot_x, p_met.spot_y, p_met.from_x, p_met.from_y, p_met.visible_id)
  returning id into v_id;
  insert into public.table_events (table_id, author_id, type, payload)
  select e.table_id, p_user, 'encounter', jsonb_build_object('action', 'start', 'formId', e.form_id, 'level', e.level,
      'shiny', e.shiny, 'place', e.place)
    || case when c.id is not null then jsonb_build_object('characterName', coalesce(c.sheet ->> 'name', '')) else '{}'::jsonb end
  from public.table_encounters e left join public.characters c on c.id = e.met_by where e.id = v_id;
  perform public.mark_pokedex_seen(p_user, p_met.table_id, p_met.form_id);
  return v_id;
end;
$$;

-- Comme en 0028 : un Pokémon tiré, pour toute la table ou pour un personnage, à un endroit de la carte.
create or replace function public.draw_encounter(p_user uuid, p_table uuid, p_zone text, p_place text, p_type text, p_character uuid,
  p_x integer, p_y integer, p_from_x integer, p_from_y integer)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_drawn record;
  v_met public.table_encounters%rowtype;
begin
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  select * into v_drawn from public.draw_pokemon(p_table, p_zone, p_place, p_type, p_character);
  if v_drawn.form_id is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  v_met.table_id := p_table;
  v_met.zone := p_zone;
  v_met.place := p_place;
  v_met.season := v_drawn.season;
  v_met.form_id := v_drawn.form_id;
  v_met.level := v_drawn.level;
  v_met.sex := v_drawn.sex;
  v_met.shiny := v_drawn.shiny;
  v_met.types := v_drawn.types;
  v_met.restricted := v_drawn.restricted;
  v_met.met_by := p_character;
  v_met.spot_x := p_x;
  v_met.spot_y := p_y;
  v_met.from_x := p_from_x;
  v_met.from_y := p_from_y;
  return public.begin_encounter(p_user, v_met);
end;
$$;

-- La rencontre d'un Pokémon visible : par un personnage, ou par toute la table (p_character null).
create or replace function public.meet_visible(p_user uuid, p_pokemon uuid, p_character uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_one public.map_pokemon%rowtype;
  v_met public.table_encounters%rowtype;
begin
  select * into v_one from public.map_pokemon where id = p_pokemon;
  v_met.table_id := v_one.table_id;
  v_met.zone := v_one.zone;
  v_met.place := 'visible';
  v_met.season := public.current_season();
  v_met.form_id := public.hour_form(v_one.form_id, v_one.sex, public.table_moment(v_one.table_id) = 'nuit');
  v_met.level := v_one.level;
  v_met.sex := v_one.sex;
  v_met.shiny := v_one.shiny;
  v_met.types := public.hour_types(v_met.form_id, v_one.types);
  v_met.restricted := v_one.restricted;
  v_met.met_by := p_character;
  v_met.visible_id := v_one.id;
  return public.begin_encounter(p_user, v_met);
end;
$$;

-- Un personnage approche un Pokémon visible, et se trouve alors à p_x, p_y : c'est sa rencontre. Un meneur peut aussi la lancer pour toute
-- la table, sans personnage.
create or replace function public.approach_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_character uuid, p_x integer, p_y integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_zone text;
  v_owner uuid;
  v_id uuid;
begin
  select c.user_id into v_owner from public.characters c
  where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id));
  if v_owner is null and (p_character is not null or not v_master) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_owner <> v_user and not v_master then
    raise exception 'Un joueur ne déplace que son personnage.';
  end if;
  if p_character is not null then
    perform public.check_presence(v_user, p_table, p_character);
    if p_x is null or p_y is null or least(p_x, p_y) < 0 or greatest(p_x, p_y) > 199 then
      raise exception 'Déplacement illisible.';
    end if;
  end if;
  -- Deux joueurs qui avancent ensemble ne lancent qu'une rencontre.
  perform 1 from public.tables where id = p_table for update;
  v_zone := public.table_zone(p_table);
  if not exists (select 1 from public.map_pokemon where id = p_pokemon and table_id = p_table and zone = v_zone
      and day = public.table_day(p_table) and gone_at is null) then
    raise exception 'Ce Pokémon n''est plus là.';
  end if;
  if public.fights_at(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il bougera après.';
  end if;
  if exists (select 1 from public.table_encounters where table_id = p_table and state = 'active') then
    raise exception 'Une rencontre est déjà en cours à cette table : il faut attendre sa fin.';
  end if;
  v_id := public.meet_visible(v_user, p_pokemon, p_character);
  if p_character is not null then
    insert into public.map_places as m (table_id, character_id, zone, x, y) values (p_table, p_character, v_zone, p_x, p_y)
    on conflict (table_id, character_id) do update
      set zone = excluded.zone, x = excluded.x, y = excluded.y, searched = m.searched and m.zone = excluded.zone, moved_at = now();
  end if;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Le scanner du Smartphone sur un Pokémon visible.
create or replace function public.scan_pokemon(p_token text, p_pokemon uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_one public.map_pokemon%rowtype;
  v_form text;
begin
  select m.* into v_one from public.map_pokemon m join public.table_memberships t on t.table_id = m.table_id and t.user_id = v_user
  where m.id = p_pokemon and m.gone_at is null and m.zone = public.table_zone(m.table_id) and m.day = public.table_day(m.table_id);
  if v_one.id is null then
    raise exception 'Ce Pokémon n''est pas visible : le scanner ne le voit pas.';
  end if;
  v_form := public.hour_form(v_one.form_id, v_one.sex, public.table_moment(v_one.table_id) = 'nuit');
  perform public.scan_species(v_user, v_one.table_id, v_form);
  return jsonb_build_object('species', v_form);
end;
$$;

-- Comme en 0028. Un joueur ne quitte pas non plus la rencontre de son personnage : il bouge quand elle est finie. Un meneur déplace qui il veut.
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
      if exists (select 1 from public.table_encounters
          where table_id = p_table and state = 'active' and met_by = v_character.id and zone = p_zone) then
        raise exception 'Ce personnage fait une rencontre : il bougera après.';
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

-- Comme en 0028. La première fouille n'est une rencontre obligatoire que sur une Route, pour le personnage d'un joueur.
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
  v_npc boolean;
  v_first boolean;
  v_id uuid;
begin
  select c.user_id, c.npc into v_owner, v_npc from public.characters c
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
  v_first := p_zone ~ '^R[0-9]$' and not v_npc and not exists (select 1 from public.map_places
    where table_id = p_table and character_id = p_character and zone = p_zone and searched);
  v_id := public.draw_encounter(v_user, p_table, p_zone, 'herbes', nullif(p_type, ''), p_character, p_x, p_y,
    case when v_first then coalesce(p_from_x, p_x) end, case when v_first then coalesce(p_from_y, p_y) end);
  insert into public.map_places (table_id, character_id, zone, x, y, searched) values (p_table, p_character, p_zone, p_x, p_y, true)
  on conflict (table_id, character_id) do update
    set zone = excluded.zone, x = excluded.x, y = excluded.y, searched = true, moved_at = now();
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Comme en 0028 ; relancée, la rencontre d'un Pokémon visible en met un autre à sa place, sur la carte aussi.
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
      if v_encounter.visible_id is not null then
        perform public.draw_visible(m.table_id, m.zone, m.day, m.n) from public.map_pokemon m where m.id = v_encounter.visible_id;
        v_id := public.meet_visible(v_user, v_encounter.visible_id, v_encounter.met_by);
      else
        v_id := public.draw_encounter(v_user, v_encounter.table_id, v_encounter.zone, v_encounter.place, null,
          v_encounter.met_by, v_encounter.spot_x, v_encounter.spot_y, v_encounter.from_x, v_encounter.from_y);
      end if;
    else
      raise exception 'Action inconnue.';
  end case;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. L'heure proposée

-- Comme en 0026 : une heure après un combat, ou quand la table change de zone ; huit après un repos au camp. La plus longue l'emporte,
-- elles ne s'ajoutent pas ; à durée égale, la raison est la dernière.
create or replace function public.offer_clock(p_table uuid, p_reason text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.tables t set clock_offer = jsonb_build_object('reason', p_reason, 'minutes', o.minutes, 'at', now())
  from (select case p_reason when 'camp' then 480 else 60 end as minutes) o
  where t.id = p_table and coalesce((t.clock_offer ->> 'minutes')::integer, 0) <= o.minutes;
$$;

-- Comme en 0021, avec le temps du trajet à proposer.
create or replace function public.move_table(p_table uuid, p_zone text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_from text := (select coalesce(t.zone, public.start_zone(t.scenario)) from public.tables t where t.id = p_table for update);
begin
  if v_from is null or v_from = p_zone then
    return false;
  end if;
  perform public.add_restore_point(p_table, 'zone', jsonb_build_object('from', v_from, 'to', p_zone));
  update public.tables set zone = p_zone, updated_at = now() where id = p_table;
  update public.shop_visits set closed_at = now() where table_id = p_table and closed_at is null;
  perform public.offer_clock(p_table, 'zone');
  return true;
end;
$$;

-- Les tables d'avant ont leurs deux Pokémon visibles tout de suite.
do $$
begin
  perform public.fill_map(t.id) from public.tables t;
end;
$$;

revoke all on function public.draw_pokemon(uuid, text, text, text, uuid), public.draw_visible(uuid, text, integer, integer), public.fill_map(uuid),
  public.follow_table_day(), public.note_visible_gone(), public.bring_visible_back(), public.knows_species(uuid, uuid, text),
  public.table_map(text, uuid), public.encounter_json(uuid, uuid), public.begin_encounter(uuid, public.table_encounters),
  public.draw_encounter(uuid, uuid, text, text, text, uuid, integer, integer, integer, integer), public.meet_visible(uuid, uuid, uuid),
  public.approach_pokemon(text, uuid, uuid, uuid, integer, integer), public.scan_pokemon(text, uuid), public.move_on_map(text, uuid, text, jsonb),
  public.search_grass(text, uuid, uuid, text, integer, integer, text, integer, integer), public.encounter_action(text, uuid, text),
  public.offer_clock(uuid, text), public.move_table(uuid, text)
  from public, anon, authenticated;
grant execute on function public.table_map(text, uuid), public.approach_pokemon(text, uuid, uuid, uuid, integer, integer),
  public.scan_pokemon(text, uuid), public.search_grass(text, uuid, uuid, text, integer, integer, text, integer, integer),
  public.encounter_action(text, uuid, text), public.move_on_map(text, uuid, text, jsonb)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
