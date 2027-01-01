-- 0026 (01/01/2027) : l'horloge de la table, le jour et la nuit. Peut être rejoué sans erreur. À coller après la 0025.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. chaque table a son heure et son jour de jeu, que règle un meneur ; il fait jour de 6 h à 18 h. Une table commence le jour 1 à 7 h (à
--      14 h pour le premier prologue). Le jour de jeu change à minuit, ou à 6 h si un meneur le choisit ;
--   2. après un combat, la base propose une heure de plus ; après un repos au camp, huit : le meneur accepte, choisit une autre
--      heure ou écarte la proposition ;
--   3. une rencontre suit l'heure de la table, et un Pokémon sauvage déjà là change de forme avec elle ;
--   4. les Pokémon qui ont une forme de jour et une de nuit prennent celle de l'heure : ils gardent leur part de PV, et tout le reste.
--      ATTENTION : ceux qui existent déjà prennent tout de suite la forme de jour ou de nuit de leur table ;
--   5. une évolution « de jour » ou « de nuit » attend la bonne heure, pour un joueur ; Opermine de nuit évolue
--      comme celui de jour ;
--   6. un repas de camping ne rend des PV qu'une fois par jour de jeu, et le personnage qui a campé attend que le meneur avance
--      l'heure ;
--   7. un Pokémon n'a plus son statut après un jour entier au PC ;
--   8. les points de restauration gardent l'heure ;
--   9. un meneur peut envoyer au PC le dernier Pokémon d'une équipe ; un joueur en garde toujours un.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. L'heure d'une table

-- clock : les minutes depuis le jour 1 à 0 h ; null tant qu'un meneur ne l'a pas changée (start_clock). clock_offer : l'avance que
-- la base propose aux meneurs, {reason: 'battle' | 'camp', minutes, at}. day_start : l'heure où change le jour de jeu, 0 ou 6.
alter table public.tables add column if not exists clock integer;
alter table public.tables add column if not exists clock_at timestamptz;
alter table public.tables add column if not exists clock_offer jsonb;
alter table public.tables add column if not exists day_start integer not null default 0;
alter table public.tables drop constraint if exists tables_day_start_check;
alter table public.tables add constraint tables_day_start_check check (day_start in (0, 6));
alter table public.tables drop constraint if exists tables_clock_check;
alter table public.tables add constraint tables_clock_check check (clock between 0 and 1439999);

-- resting : il a campé et attend que le meneur avance l'heure. meal_day : le jour de jeu du dernier repas qui lui a rendu des PV.
alter table public.table_characters add column if not exists resting boolean not null default false;
alter table public.table_characters add column if not exists meal_day integer;

-- Le temps de jeu passé au PC avec un statut, en minutes.
alter table public.character_pokemon add column if not exists pc_minutes integer not null default 0;

alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp', 'battle', 'shop', 'zone', 'pc', 'clock'));

-- L'heure où commence un scénario (startClock, dans src/domain/rules/clock.ts) : 14 h pour le premier prologue, 7 h pour les autres.
create or replace function public.start_clock(p_scenario text)
returns integer
language sql
immutable
as $$
  select case when p_scenario = 'prologue1' then 840 else 420 end;
$$;

create or replace function public.table_clock(p_table uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(t.clock, public.start_clock(t.scenario)) from public.tables t where t.id = p_table;
$$;

-- Il fait nuit de 18 h à 6 h.
create or replace function public.clock_night(p_clock integer)
returns boolean
language sql
immutable
as $$
  select p_clock % 1440 < 360 or p_clock % 1440 >= 1080;
$$;

-- Le jour de jeu, à partir de 1 ; il change à p_start heures. Avant cette heure, le premier jour est déjà le jour 1.
create or replace function public.clock_day(p_clock integer, p_start integer)
returns integer
language sql
immutable
as $$
  select greatest(0, p_clock - p_start * 60) / 1440 + 1;
$$;

-- Le jour de jeu d'une table.
create or replace function public.table_day(p_table uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.clock_day(public.table_clock(t.id), t.day_start) from public.tables t where t.id = p_table;
$$;

-- « jour » ou « nuit », à l'heure de la table.
create or replace function public.table_moment(p_table uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.clock_night(public.table_clock(p_table)) then 'nuit' else 'jour' end;
$$;

-- Propose aux meneurs d'avancer l'heure. Plusieurs combats ne proposent qu'une heure ; un repos au camp l'emporte sur eux.
create or replace function public.offer_clock(p_table uuid, p_reason text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.tables t set clock_offer = jsonb_build_object('reason', p_reason, 'minutes', o.minutes, 'at', now())
  from (select case p_reason when 'camp' then 480 else 60 end as minutes) o
  where t.id = p_table and coalesce((t.clock_offer ->> 'minutes')::integer, 0) < o.minutes;
$$;

-- Un combat mené jusqu'au bout.
create or replace function public.offer_clock_after_battle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' or old.ended_at is null then
    perform public.offer_clock(new.table_id, 'battle');
  end if;
  return null;
end;
$$;
drop trigger if exists table_battles_offer_clock on public.table_battles;
create trigger table_battles_offer_clock after insert or update of ended_at on public.table_battles
  for each row when (new.ended_at is not null) execute function public.offer_clock_after_battle();

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les formes de jour et de nuit

-- Les Pokémon qui en ont deux (DAY_FORMS, dans src/data/dayForms.ts), d'après leurs noms dans le Pokédex ; sex : la forme de nuit
-- dépend du sexe.
create or replace function public.day_night_forms()
returns table (day_form text, night_form text, sex text, day_types text[], night_types text[])
language sql
immutable
as $$
  values
    ('U96J', 'U96N', null::text, array['Ténèbres'], array['Ténèbres', 'Spectre']),
    ('U133J', 'U133N', null, array['Normal', 'Fée'], array['Normal', 'Ténèbres']),
    ('U200J', 'U200Nm', 'm', array['Spectre', 'Ténèbres'], array['Spectre', 'Fée']),
    ('U200J', 'U200Nf', 'f', array['Spectre', 'Ténèbres'], array['Spectre', 'Feu']),
    ('U216', 'U216N', null, array['Spectre'], array['Spectre', 'Psy']),
    ('U217', 'U217N', null, array['Spectre'], array['Spectre', 'Psy']),
    ('U901', 'U901N', null, array['Spectre', 'Sol'], array['Spectre', 'Psy']),
    ('U313F', 'U313A', null, array['Fée', 'Électrique'], array['Acier', 'Électrique']),
    ('U314I', 'U314T', null, array['Fée', 'Insecte'], array['Fée', 'Ténèbres']),
    ('U621-1S', 'U621-1R', null, array['Dragon', 'Sol'], array['Dragon', 'Roche']),
    ('U621S', 'U621R', null, array['Dragon', 'Sol'], array['Dragon', 'Roche']),
    ('U682J', 'U682N', null, array['Fée', 'Normal'], array['Ténèbres']),
    ('U688J', 'U688N', null, array['Roche'], array['Roche', 'Spectre']),
    ('U689J', 'U689N', null, array['Roche'], array['Roche', 'Spectre']),
    ('U828P', 'U828T', null, array['Normal', 'Psy'], array['Normal', 'Ténèbres']),
    ('U859J', 'U859N', null, array['Ténèbres', 'Roche'], array['Ténèbres']),
    ('U860J', 'U860N', null, array['Ténèbres', 'Roche'], array['Ténèbres']),
    ('U861J', 'U861N', null, array['Ténèbres', 'Roche'], array['Ténèbres']),
    ('U877J', 'U877N', null, array['Normal'], array['Ténèbres']),
    ('U877+1J', 'U877+1N', null, array['Normal', 'Ténèbres'], array['Combat', 'Ténèbres']),
    ('U924J', 'U924N', null, array['Normal', 'Psy'], array['Spectre', 'Poison']),
    ('U957J', 'U957N', null, array['Ténèbres', 'Acier'], array['Spectre', 'Acier']),
    ('U958N', 'U958J', null, array['Ténèbres', 'Acier'], array['Spectre', 'Acier']),
    ('U959J', 'U959N', null, array['Ténèbres', 'Acier'], array['Spectre', 'Acier']),
    ('U971J', 'U971N', null, array['Spectre', 'Feu'], array['Spectre', 'Roche']),
    ('U972J', 'U972N', null, array['Spectre', 'Feu'], array['Spectre', 'Roche']),
    ('U999', 'U999N', null, array['Fée'], array['Fée', 'Spectre']),
    ('U1014J', 'U1014N', null, array['Fée', 'Normal'], array['Ténèbres', 'Normal']),
    ('U1015J', 'U1015N', null, array['Fée', 'Psy'], array['Ténèbres', 'Psy']),
    ('U1016J', 'U1016N', null, array['Fée', 'Vol'], array['Ténèbres', 'Vol']);
$$;

create or replace function public.changes_with_hour(p_form text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.day_night_forms() f where p_form in (f.day_form, f.night_form));
$$;

-- La forme d'un Pokémon le jour ou la nuit ; la sienne s'il n'en a qu'une, ou si p_night est null. Sans sexe connu, il garde sa forme
-- de nuit, ou prend celle du mâle.
create or replace function public.hour_form(p_form text, p_sex text, p_night boolean)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_night is null then p_form else coalesce((
    select case when p_night then f.night_form else f.day_form end
    from public.day_night_forms() g join public.day_night_forms() f on f.day_form = g.day_form
    where p_form in (g.day_form, g.night_form)
    order by coalesce(f.sex is null or f.sex = p_sex, false) desc, (f.night_form = p_form) desc, f.sex desc
    limit 1), p_form) end;
$$;

-- Ses types, à partir de sa forme : ceux donnés pour tous les autres Pokémon.
create or replace function public.hour_types(p_form text, p_types text[])
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce((
    select case when p_form = f.night_form then f.night_types else f.day_types end
    from public.day_night_forms() f where p_form in (f.day_form, f.night_form) limit 1), p_types);
$$;

-- Vrai s'il fait nuit pour ce personnage : à la table dont l'heure a changé en dernier, ou qu'il a rejointe depuis. Null s'il ne joue
-- nulle part.
create or replace function public.character_night(p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.clock_night(coalesce(t.clock, public.start_clock(t.scenario)))
  from public.table_characters tc join public.tables t on t.id = tc.table_id
  where tc.character_id = p_character and t.id in (select public.character_tables(p_character))
  order by greatest(t.clock_at, tc.added_at) desc, t.id limit 1;
$$;

-- Les PV d'un Pokémon qui change de forme : la même part de ses PV max. Seul un K.O. est à 0 ; au maximum (null), il y reste.
create or replace function public.hp_in_form(p_hp integer, p_from text, p_to text, p_level integer, p_vitamins jsonb)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when p_hp is null or p_hp <= 0 or m.most_from is null or m.most_to is null or m.most_from <= 0 then p_hp
    else greatest(1, least(m.most_to, round(p_hp::numeric * m.most_to / m.most_from)::integer)) end
  from (select public.max_hp(public.form_base_hp(p_from), p_level) + v.hp as most_from,
      public.max_hp(public.form_base_hp(p_to), p_level) + v.hp as most_to
    from (select 2 * coalesce((p_vitamins ->> 'hp')::integer, 0) as hp) v) m;
$$;

-- À chaque écriture d'un Pokémon (0015) : un K.O. n'a pas de statut, et sa forme est celle de la saison et de l'heure. Le temps passé
-- au PC repart de zéro quand il en sort, y entre ou change de statut. Pendant une restauration, l'heure attend la fin (restore_table).
create or replace function public.character_pokemon_rules()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_form text;
begin
  if new.hp = 0 then
    new.status := null;
  end if;
  if tg_op = 'INSERT' or new.form_id is distinct from old.form_id then
    new.form_id := public.seasonal_form(new.form_id);
  end if;
  if public.changes_with_hour(new.form_id) and coalesce(current_setting('uneon.restore', true), '') = '' then
    v_form := public.hour_form(new.form_id, new.sex, public.character_night(new.character_id));
    if v_form <> new.form_id then
      new.hp := public.hp_in_form(new.hp, new.form_id, v_form, new.level, new.vitamins);
      new.form_id := v_form;
    end if;
  end if;
  if tg_op = 'UPDATE' and (new.slot is distinct from old.slot or new.status is distinct from old.status) then
    new.pc_minutes := 0;
  end if;
  return new;
end;
$$;
-- Comme en 0015, et quand il change de place.
drop trigger if exists character_pokemon_rules on public.character_pokemon;
create trigger character_pokemon_rules before insert or update of form_id, hp, status, slot on public.character_pokemon
  for each row execute function public.character_pokemon_rules();

-- Donne leur forme de l'heure aux Pokémon des personnages d'une table (apply_hour), ou d'un seul (apply_hour_to).
create or replace function public.apply_hour_to(p_character uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.character_pokemon cp set form_id = cp.form_id
  from (select public.character_night(p_character) as night) n
  where cp.character_id = p_character and coalesce(current_setting('uneon.restore', true), '') = ''
    and public.hour_form(cp.form_id, cp.sex, n.night) <> cp.form_id;
$$;

create or replace function public.apply_hour(p_table uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.apply_hour_to(tc.character_id) from public.table_characters tc where tc.table_id = p_table;
$$;

-- Un Pokémon sauvage change de forme avec l'heure de la table, comme les autres, même pendant un combat.
create or replace function public.apply_hour_to_encounter(p_user uuid, p_table uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_moment text := public.table_moment(p_table);
  v_encounter public.table_encounters%rowtype;
  v_form text;
begin
  select * into v_encounter from public.table_encounters e
  where e.table_id = p_table and e.state = 'active' for update;
  if v_encounter.id is null then
    return;
  end if;
  v_form := public.hour_form(v_encounter.form_id, v_encounter.sex, v_moment = 'nuit');
  update public.table_encounters set period = v_moment where id = v_encounter.id and period <> v_moment;
  if v_form = v_encounter.form_id then
    return;
  end if;
  update public.table_encounters set form_id = v_form, types = public.hour_types(v_form, types),
    max_hp = coalesce(public.max_hp(public.form_base_hp(v_form), level), max_hp), hp = public.hp_in_form(hp, form_id, v_form, level, null)
  where id = v_encounter.id;
  perform public.mark_pokedex_seen(p_user, p_table, v_form);
end;
$$;

-- Un personnage qui rejoint une table vit à son heure ; quand il en part, lui ou son joueur, à celle de ses autres tables.
create or replace function public.follow_table_hour()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_table_name = 'table_memberships' then
    perform public.apply_hour_to(tc.character_id)
    from public.table_characters tc join public.characters c on c.id = tc.character_id
    where tc.table_id = old.table_id and c.user_id = old.user_id;
  elsif tg_op = 'DELETE' then
    perform public.apply_hour_to(old.character_id);
  else
    perform public.apply_hour_to(new.character_id);
  end if;
  return null;
end;
$$;
drop trigger if exists table_characters_follow_hour on public.table_characters;
create trigger table_characters_follow_hour after insert or delete on public.table_characters
  for each row execute function public.follow_table_hour();
drop trigger if exists table_memberships_follow_hour on public.table_memberships;
create trigger table_memberships_follow_hour after delete on public.table_memberships
  for each row execute function public.follow_table_hour();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Le meneur règle l'heure

-- p_clock null : l'heure reste la même, et la proposition s'en va. Dans tous les cas, le camping de ceux qui se reposaient est fini.
-- Un Pokémon laissé au PC pendant tout un jour de jeu n'a plus son statut.
create or replace function public.set_table_clock(p_token text, p_table uuid, p_clock integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_from integer;
  v_rested uuid[];
  v_healed record;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table change l''heure.';
  end if;
  if p_clock is not null and p_clock not between 0 and 1439999 then
    raise exception 'L''heure va du jour 1 à 0 h au jour 1000.';
  end if;
  perform 1 from public.tables where id = p_table for no key update;
  v_from := public.table_clock(p_table);
  with rested as (
    update public.table_characters set resting = false where table_id = p_table and resting returning character_id)
  select coalesce(array_agg(character_id), '{}') into v_rested from rested;
  if p_clock is null or p_clock = v_from then
    update public.tables set clock_offer = null, updated_at = now() where id = p_table;
    insert into public.table_events (table_id, author_id, character_id, type, payload)
    select p_table, v_user, c.id, 'camp', jsonb_build_object('action', 'end', 'characterName', coalesce(c.sheet ->> 'name', ''))
    from public.characters c where c.id = any (v_rested) order by c.created_at, c.id;
    return public.table_json(p_table);
  end if;
  update public.tables set clock = p_clock, clock_at = now(), clock_offer = null, updated_at = now() where id = p_table;
  insert into public.table_events (table_id, author_id, type, payload)
  values (p_table, v_user, 'clock', jsonb_build_object('from', v_from, 'to', p_clock,
    'dayStart', (select day_start from public.tables where id = p_table)));
  -- Une heure mise par erreur, puis corrigée, n'est pas du temps passé au PC.
  update public.character_pokemon cp set pc_minutes = greatest(0, least(1440, cp.pc_minutes + p_clock - v_from))
  from public.table_characters tc
  where tc.table_id = p_table and cp.character_id = tc.character_id and cp.slot is null and not cp.sealed and cp.status is not null
    and p_table in (select public.character_tables(tc.character_id));
  for v_healed in
    with healed as (
      update public.character_pokemon cp set status = null
      from public.table_characters tc
      where tc.table_id = p_table and cp.character_id = tc.character_id and cp.slot is null and cp.status is not null and cp.pc_minutes >= 1440
      returning cp.character_id)
    select character_id, count(*)::integer as number from healed group by character_id
  loop
    update public.characters set updated_at = now() where id = v_healed.character_id;
    perform public.log_character_event(v_user, v_healed.character_id, p_table, 'heal',
      jsonb_build_object('place', 'pc', 'count', v_healed.number));
  end loop;
  perform public.apply_hour(p_table);
  perform public.apply_hour_to_encounter(v_user, p_table);
  return public.table_json(p_table);
end;
$$;

-- L'heure où change le jour de jeu : minuit, ou 6 h, le début de la journée. L'heure de la table reste la même.
create or replace function public.set_table_day_start(p_token text, p_table uuid, p_hour integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table change l''heure.';
  end if;
  if p_hour is null or p_hour not in (0, 6) then
    raise exception 'Le jour de jeu change à minuit ou à 6 h.';
  end if;
  update public.tables set day_start = p_hour, updated_at = now() where id = p_table and day_start <> p_hour;
  if found then
    insert into public.table_events (table_id, author_id, type, payload)
    values (p_table, v_user, 'clock', jsonb_build_object('dayStart', p_hour));
  end if;
  return public.table_json(p_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Une rencontre suit l'heure de la table

-- Comme en 0017, mais p_period ne compte plus : le bloc de la zone est celui de l'heure, et la rencontre garde « jour » ou « nuit ».
create or replace function public.start_encounter(p_token text, p_table uuid, p_zone text, p_place text, p_period text,
  p_type text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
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
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  -- Le type cherché au Capstick : un de ceux des badges d'un personnage de la table qui a le Capstick. Le plus amélioré
  -- de ces Capsticks compte.
  if p_type is not null then
    select max(coalesce(c.capstick_upgrades, 0)) into v_level
    from public.table_characters tc join public.characters c on c.id = tc.character_id
    where tc.table_id = p_table and c.capstick and not c.draft and p_type = any (public.badge_types(c.badges));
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
    max_hp, started_by)
  values (p_table, v_slot.zone, v_slot.place, v_moment, v_slot.season, v_slot.form_id, v_slot.level, v_sex,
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

-- Comme en 0020, avec la forme et les types de l'heure. Un Pokémon qu'Uneon a ajouté à une espèce (« U877+1J ») se rencontre aussi.
create or replace function public.start_chosen_encounter(p_token text, p_table uuid, p_character uuid, p_zone text, p_place text,
  p_period text, p_pokemon jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_name text;
  v_form text := coalesce(p_pokemon ->> 'formId', '');
  v_moment text := public.table_moment(p_table);
  v_level integer;
  v_types text[];
  v_base integer;
  v_id uuid;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  if not exists (select 1 from public.encounter_slots s where s.zone = p_zone) then
    raise exception 'Zone inconnue.';
  end if;
  select coalesce(c.sheet ->> 'name', '') into v_name
  from public.table_characters tc join public.characters c on c.id = tc.character_id
  where tc.table_id = p_table and c.id = p_character and not c.draft;
  if v_name is null then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_form !~ '^[A-Za-z0-9+-]{1,20}$' or coalesce(p_pokemon ->> 'sex', '') not in ('m', 'f')
      or jsonb_typeof(p_pokemon -> 'types') is distinct from 'array' then
    raise exception 'Pokémon illisible.';
  end if;
  v_types := array(select left(t, 20) from jsonb_array_elements_text(p_pokemon -> 'types') t);
  if cardinality(v_types) not between 1 and 2 then
    raise exception 'Pokémon illisible.';
  end if;
  if coalesce(p_pokemon ->> 'level', '') !~ '^[0-9]{1,3}$' or (p_pokemon ->> 'level')::integer not between 1 and 100 then
    raise exception 'Le niveau doit être un nombre entier de 1 à 100.';
  end if;
  v_level := (p_pokemon ->> 'level')::integer;
  v_types := public.seasonal_types(v_form, v_types);
  v_form := public.hour_form(public.seasonal_form(v_form), p_pokemon ->> 'sex', v_moment = 'nuit');
  v_types := public.hour_types(v_form, v_types);
  v_base := public.form_base_hp(v_form);
  update public.table_encounters set state = 'ended', ended_at = now() where table_id = p_table and state = 'active';
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, started_by, met_by)
  values (p_table, p_zone, p_place, v_moment, public.current_season(),
    v_form, v_level, p_pokemon ->> 'sex', coalesce(p_pokemon -> 'shiny' = 'true'::jsonb, false), v_types,
    coalesce(p_pokemon -> 'restricted' = 'true'::jsonb, false),
    case when v_base is not null then greatest(1, public.max_hp(v_base, v_level)) end, v_user, p_character)
  returning id into v_id;
  insert into public.table_events (table_id, author_id, type, payload)
  select p_table, v_user, 'encounter', jsonb_build_object('action', 'start', 'formId', e.form_id, 'level', e.level,
    'shiny', e.shiny, 'place', e.place, 'characterName', v_name)
  from public.table_encounters e where e.id = v_id;
  perform public.mark_pokedex_seen(v_user, p_table, v_form);
  return public.encounter_json(v_id, v_user);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Les évolutions de jour et de nuit

-- L'heure qu'attend une évolution par niveau (evolutionHour, dans src/data/evolution.ts) : « jour », « nuit », ou null. Girafarig et
-- Lilliterelle (annexe H) ne la disent que dans leur description ; la Pierre Nuit est un objet.
create or replace function public.evolution_hour(p_to text, p_condition text)
returns text
language sql
immutable
as $$
  select case when p_to in ('U981F', 'U920H') then 'jour' when p_to in ('U981T', 'U920N') then 'nuit'
    when c.condition ~ 'nuit' then 'nuit' when c.condition ~ 'jour' then 'jour' end
  from (select replace(lower(coalesce(p_condition, '')), 'pierre nuit', '') as condition) c;
$$;

-- Opermine de nuit évolue en Golgopathe de nuit comme celui de jour (01/01/2027).
update public.allowed_evolutions set level = 39, items = array['Roche Royale'], condition = 'Nv39, Roche Royale'
where from_form = 'U688N' and to_form = 'U689N';

-- Comme en 0025, et à la bonne heure.
create or replace function public.evolve_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_form_id text, p_from text, p_to text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character uuid;
  v_owner uuid;
  v_form text;
  v_level integer;
  v_master boolean;
  v_changes jsonb;
  v_nature text;
  v_hour text;
begin
  select cp.character_id, c.user_id, cp.form_id, cp.level into v_character, v_owner, v_form, v_level
  from public.character_pokemon cp join public.characters c on c.id = cp.character_id
  where cp.id = p_pokemon and not c.draft;
  if v_character is null then
    raise exception 'Pokémon introuvable.';
  end if;
  v_master := public.masters_any_table_of(v_user, v_character);
  if v_owner <> v_user and not v_master then
    raise exception 'Seul son dresseur, ou un meneur d''une de ses tables, fait évoluer un Pokémon.';
  end if;
  perform public.check_presence(v_user, p_table, v_character);
  if p_form_id is null or p_form_id !~ '^[A-Za-z0-9+-]{1,20}$' then
    raise exception 'Forme inconnue.';
  end if;
  v_changes := public.species_changes_for(v_character, p_table, v_form);
  if not v_master and not (case
      when jsonb_typeof(v_changes -> 'evolutions') = 'array' then exists (
        select 1 from jsonb_array_elements(v_changes -> 'evolutions') e
        where e ->> 'to' = p_form_id and jsonb_typeof(e -> 'level') = 'number' and (e ->> 'level')::integer <= v_level)
      else exists (
        select 1 from public.allowed_evolutions a
        where a.from_form = v_form and a.to_form = p_form_id and a.level is not null and a.level <= v_level)
      end) then
    raise exception 'Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.';
  end if;
  -- « Nv30, Nuit » : il attend la bonne heure. Une évolution changée par un meneur ne suit que son texte.
  v_hour := case when v_master then null
    when jsonb_typeof(v_changes -> 'evolutions') = 'array' then (
      select public.evolution_hour('', e ->> 'condition') from jsonb_array_elements(v_changes -> 'evolutions') e where e ->> 'to' = p_form_id limit 1)
    else (select public.evolution_hour(a.to_form, a.condition) from public.allowed_evolutions a where a.from_form = v_form and a.to_form = p_form_id) end;
  if v_hour is not null and public.character_night(v_character) is distinct from (v_hour = 'nuit') then
    raise exception 'Cette évolution attend %.', case when v_hour = 'nuit' then 'la nuit' else 'le jour' end;
  end if;
  if (v_form ~ '^U624[BL]$' and p_form_id ~ '^U625[BL]$') or (v_form ~ '^U625[BL]$' and p_form_id ~ '^U983[BL]$') then
    v_nature := case when random() < 0.5 then 'B' else 'L' end;
    p_form_id := left(p_form_id, -1) || v_nature;
    p_to := regexp_replace(coalesce(p_to, ''), '(brave|lâche)', case v_nature when 'B' then 'brave' else 'lâche' end);
  end if;
  perform public.add_restore_point(t, 'evolution', jsonb_build_object(
    'characterName', coalesce((select sheet ->> 'name' from public.characters where id = v_character), ''),
    'from', public.event_label(to_jsonb(coalesce(p_from, ''))), 'to', public.event_label(to_jsonb(coalesce(p_to, '')))))
  from public.character_tables(v_character) t;
  update public.character_pokemon set form_id = p_form_id where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_character;
  perform public.log_character_event(v_user, v_character, p_table, 'evolution',
    jsonb_build_object('from', public.event_label(to_jsonb(coalesce(p_from, ''))), 'to', public.event_label(to_jsonb(coalesce(p_to, '')))));
  return public.pokemon_json(p_pokemon);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. Le camping

-- Refuse ce que fait un joueur dont le personnage campe, à la table d'où il agit ; à n'importe laquelle des siennes, depuis sa fiche.
-- Un meneur, et ses PNJ, font ce qu'ils veulent.
create or replace function public.check_rest(p_user uuid, p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
      select 1 from public.table_characters tc
      where tc.character_id = p_character and tc.resting
        and (tc.table_id = p_table or p_table is null or p_table not in (select public.character_tables(p_character))))
    or exists (select 1 from public.characters where id = p_character and npc) or public.masters_any_table_of(p_user, p_character) then
    return;
  end if;
  raise exception 'Ce personnage campe : il agira quand le meneur aura avancé l''heure.';
end;
$$;

-- Ce que faisait check_presence en 0025 ; camper ne demande rien de plus, même pendant un camping.
create or replace function public.check_master(p_user uuid, p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from public.characters where id = p_character and (npc or draft)) or public.masters_any_table_of(p_user, p_character) then
    return;
  end if;
  if not exists (
    select 1 from public.character_tables(p_character) t
    where (t = p_table or p_table is null or p_table not in (select public.character_tables(p_character))) and public.master_online(t, p_user)) then
    raise exception 'Aucun meneur n''est connecté : il faut attendre son retour.';
  end if;
end;
$$;

create or replace function public.check_presence(p_user uuid, p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.check_master(p_user, p_table, p_character);
  perform public.check_rest(p_user, p_table, p_character);
end;
$$;

-- Comme en 0025, avec check_master.
create or replace function public.propose_camp(p_token text, p_table uuid, p_character uuid, p_food text, p_effects text[],
  p_score integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character public.characters%rowtype;
  v_known constant text[] := array['XP', 'Attaque', 'Défense', 'Attaque Spé.', 'Défense Spé.', 'Vitesse'];
  v_effects text[];
  v_count integer := coalesce(array_length(p_effects, 1), 0);
begin
  select * into v_character from public.characters where id = p_character and not draft;
  if v_character.id is null or not exists (select 1 from public.character_tables(p_character) t where t = p_table) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_character.user_id <> v_user and not public.is_master_of(v_user, p_table) then
    raise exception 'Seul son joueur, ou un meneur de la table, fait camper un personnage.';
  end if;
  perform public.check_master(v_user, p_table, p_character);
  if not exists (select 1 from public.character_items where character_id = p_character and item = 'Tente') then
    raise exception 'Il faut une Tente dans le sac pour camper.';
  end if;
  if p_food is null or not (p_food ~ '^Baie ' or p_food ~ 'Champignon' or p_food in ('Miel', 'Lait Meumeu')) then
    raise exception 'Le repas se fait d''une baie, d''un champignon, de miel ou de lait.';
  end if;
  if not exists (select 1 from public.character_items where character_id = p_character and item = p_food) then
    raise exception 'Il n''y a pas de « % » dans le sac.', p_food;
  end if;
  if exists (select 1 from unnest(p_effects) as e(effect) where e.effect is null or e.effect <> all (v_known))
      or v_count <> (select count(distinct e.effect) from unnest(p_effects) as e(effect)) then
    raise exception 'Effet d''épice inconnu.';
  end if;
  if v_count > coalesce((select quantity from public.character_items where character_id = p_character and item = 'Épice bonus'), 0) then
    raise exception 'Il faut une Épice bonus dans le sac pour chaque effet de l''épice.';
  end if;
  if p_score is null or p_score not between 0 and 100 then
    raise exception 'Le score du repas va de 0 à 100.';
  end if;
  -- Dans l'ordre des cases de la marmite.
  select coalesce(array_agg(k.effect order by k.place), '{}') into v_effects
  from unnest(v_known) with ordinality as k(effect, place) where k.effect = any (p_effects);
  update public.characters set camp_request = jsonb_build_object('food', p_food, 'effects', to_jsonb(v_effects),
    'score', p_score, 'at', now()), updated_at = now()
  where id = p_character;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (p_table, v_user, p_character, 'camp', jsonb_build_object('action', 'propose',
    'characterName', coalesce(v_character.sheet ->> 'name', ''), 'food', p_food, 'effects', to_jsonb(v_effects),
    'effect', case when v_count = 6 then 'Tout' else array_to_string(v_effects, ', ') end, 'score', p_score));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0016, avec une seule fois des PV par jour de jeu, et le repos.
create or replace function public.answer_camp(p_token text, p_table uuid, p_character uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character public.characters%rowtype;
  v_request jsonb;
  v_food text;
  v_score integer;
  v_bonus integer;
  v_effects text[];
  v_count integer;
  v_label text;
  v_pokemon record;
  v_max integer;
  v_food_heal integer;
  v_heal integer;
  v_healed integer := 0;
  v_day integer := public.table_day(p_table);
  v_again boolean;
begin
  if not public.masters_character(v_user, p_table, p_character) then
    raise exception 'Seul un meneur d''une table où joue le personnage valide son camping.';
  end if;
  -- La table d'abord, comme set_table_clock : deux meneurs ne s'attendent jamais l'un l'autre.
  perform 1 from public.tables where id = p_table for no key update;
  select * into v_character from public.characters where id = p_character for update;
  v_request := v_character.camp_request;
  if v_request is null then
    raise exception 'Aucun repas n''attend de réponse.';
  end if;
  v_food := v_request ->> 'food';
  v_score := greatest(0, least(100, coalesce((v_request ->> 'score')::integer, 0)));
  select coalesce(array_agg(e.effect order by e.place), '{}') into v_effects
  from jsonb_array_elements_text(case when jsonb_typeof(v_request -> 'effects') = 'array' then v_request -> 'effects' else '[]'::jsonb end)
    with ordinality as e(effect, place);
  v_count := coalesce(array_length(v_effects, 1), 0);
  v_label := case when v_count = 6 then 'Tout' else array_to_string(v_effects, ', ') end;
  if not coalesce(p_accept, false) then
    update public.characters set camp_request = null, updated_at = now() where id = p_character;
    insert into public.table_events (table_id, author_id, character_id, type, payload)
    values (p_table, v_user, p_character, 'camp', jsonb_build_object('action', 'refuse',
      'characterName', coalesce(v_character.sheet ->> 'name', ''), 'food', v_food));
    return public.character_json(p_character);
  end if;
  if not exists (select 1 from public.character_items where character_id = p_character and item = v_food) then
    raise exception 'Il n''y a plus de « % » dans le sac.', v_food;
  end if;
  if v_count > coalesce((select quantity from public.character_items where character_id = p_character and item = 'Épice bonus'), 0) then
    raise exception 'Il n''y a plus assez d''Épices bonus dans le sac.';
  end if;
  -- Les PV ne reviennent qu'une fois par jour de jeu ; l'épice et les statuts, à chaque repas.
  v_again := exists (select 1 from public.table_characters where table_id = p_table and character_id = p_character and meal_day = v_day);
  perform public.bag_add(p_character, v_food, -1);
  if v_count > 0 then
    perform public.bag_add(p_character, 'Épice bonus', -v_count);
  end if;
  for v_pokemon in
    select cp.id, cp.form_id, cp.level, cp.hp, cp.status, cp.vitamins from public.character_pokemon cp
    where cp.character_id = p_character and cp.slot is not null and not cp.sealed
  loop
    continue when v_pokemon.hp = 0;
    v_max := public.max_hp(public.form_base_hp(v_pokemon.form_id), v_pokemon.level) + 2 * coalesce((v_pokemon.vitamins ->> 'hp')::integer, 0);
    v_food_heal := case v_food when 'Baie Oran' then 11 + floor(random() * 5)::integer
      when 'Baie Sitrus' then 26 + floor(random() * 10)::integer when 'Lait Meumeu' then 100 else 0 end;
    if v_character.title = 'Cuisinier' and v_food ~ '^Baie ' then
      v_food_heal := (v_food_heal * 3) / 2;
    end if;
    v_heal := case when v_max is null or v_again then 0
      else (v_max * v_score * case when v_character.title = 'Campeur' then 3 else 2 end) / 400 + v_food_heal end;
    if v_pokemon.hp is not null and v_heal > 0 then
      v_healed := v_healed + 1;
    end if;
    update public.character_pokemon set
      hp = case when v_pokemon.hp is null or v_max is null then v_pokemon.hp
        when v_pokemon.hp + v_heal >= v_max then null else v_pokemon.hp + v_heal end,
      status = case when v_pokemon.status is not null and (v_food = 'Baie Prine'
          or (v_food = 'Baie Fraive' and v_pokemon.status in ('Poison', 'Poison grave', 'Brûlure'))
          or (v_food = 'Baie Ceriz' and v_pokemon.status in ('Sommeil', 'Gel', 'Paralysie'))) then null
        else v_pokemon.status end
    where id = v_pokemon.id;
  end loop;
  v_bonus := case when v_count = 0 then null when v_score >= 70 then 30 when v_score >= 40 then 20 else 10 end;
  update public.characters set camp_request = null,
    spice = case when v_count = 0 then null else jsonb_build_object('effect', v_label, 'effects', to_jsonb(v_effects),
      'bonus', v_bonus, 'food', v_food, 'score', v_score, 'at', now()) end,
    updated_at = now()
  where id = p_character;
  -- Son joueur attend que le meneur avance l'heure : huit heures sont proposées.
  update public.table_characters set resting = not v_character.npc, meal_day = case when v_healed > 0 then v_day else meal_day end
  where table_id = p_table and character_id = p_character;
  perform public.offer_clock(p_table, 'camp');
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (p_table, v_user, p_character, 'camp', jsonb_build_object('action', 'accept',
    'characterName', coalesce(v_character.sheet ->> 'name', ''), 'food', v_food, 'effects', to_jsonb(v_effects),
    'effect', v_label, 'bonus', v_bonus, 'score', v_score, 'healed', v_healed, 'again', v_again));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0024 (le PC et le Centre Pokémon), en 0021 (le magasin) et en 0012 (les Balls), sauf pour un personnage qui campe.
create or replace function public.check_pc(p_user uuid, p_table uuid, p_character uuid, p_back boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_character public.characters%rowtype;
begin
  select * into v_character from public.characters where id = p_character and not draft for update;
  if v_character.id is null then
    raise exception 'Pokémon introuvable.';
  end if;
  if v_character.user_id <> p_user and not (p_table is not null and public.masters_character(p_user, p_table, p_character)) then
    raise exception 'Seul son dresseur, ou un meneur d''une table où il joue, déplace un Pokémon entre l''équipe et le PC.';
  end if;
  if public.fights_anywhere(p_character) then
    raise exception 'Ce personnage est en combat : le PC attend la fin du combat.';
  end if;
  if v_character.npc then
    return;
  end if;
  perform public.check_rest(p_user, p_table, p_character);
  if v_character.capstick and (not p_back or v_character.capstick_upgrades >= 4) then
    -- Un meneur de la table d'où il agit ; de n'importe laquelle des siennes, depuis sa fiche.
    if not exists (
      select 1 from public.character_tables(p_character) t where (p_table is null or t = p_table) and public.master_online(t, p_user)) then
      raise exception 'Aucun meneur n''est connecté : le PC attend son retour.';
    end if;
    return;
  end if;
  if p_table is null or p_table not in (select public.character_tables(p_character)) or not public.at_center(p_table) then
    raise exception 'On n''intervertit l''équipe et le PC que dans un Centre Pokémon ; ailleurs, il faut le Capstick%.',
      case when p_back then ' amélioré au Centre Ranger 8' else '' end;
  end if;
  perform public.check_center(p_user, p_table);
end;
$$;

create or replace function public.heal_at_center(p_token text, p_table uuid, p_character uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
  v_healed integer;
begin
  select c.user_id into v_owner from public.characters c
  where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id));
  if v_owner is null then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_owner <> v_user and not public.is_master_of(v_user, p_table) then
    raise exception 'Seul son joueur, ou un meneur de la table, soigne une équipe au Centre Pokémon.';
  end if;
  perform public.check_center(v_user, p_table);
  perform public.check_rest(v_user, p_table, p_character);
  if public.fights_anywhere(p_character) then
    raise exception 'Ce personnage est en combat : il ira au Centre Pokémon après.';
  end if;
  update public.character_pokemon set hp = null, status = null
  where character_id = p_character and slot is not null and (hp is not null or status is not null);
  get diagnostics v_healed = row_count;
  -- Une équipe déjà en forme : rien à noter.
  if v_healed > 0 then
    update public.characters set updated_at = now() where id = p_character;
    perform public.log_character_event(v_user, p_character, p_table, 'heal', jsonb_build_object('place', 'center'));
  end if;
  return public.character_json(p_character);
end;
$$;

create or replace function public.check_shopper(p_user uuid, p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_master boolean := public.is_master_of(p_user, p_table);
begin
  if not v_master and not exists (select 1 from public.table_memberships where table_id = p_table and user_id = p_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  if not exists (select 1 from public.characters c where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id))) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if not v_master and not exists (select 1 from public.characters where id = p_character and user_id = p_user) then
    raise exception 'Seul son joueur, ou un meneur de la table, achète et vend pour un personnage.';
  end if;
  perform public.check_rest(p_user, p_table, p_character);
end;
$$;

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
  perform public.check_rest(v_user, v_encounter.table_id, p_character);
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

-- Ce que lit le site.
create or replace function public.character_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'userId', c.user_id, 'ownerName', p.display_name, 'npc', c.npc, 'draft', c.draft,
    'sheet', c.sheet, 'ptdr', c.ptdr, 'expertise', c.expertise, 'nuzlocke', c.nuzlocke, 'title', c.title,
    'capstick', c.capstick, 'capstickUpgrades', c.capstick_upgrades, 'badges', to_jsonb(c.badges), 'teraType', c.tera_type,
    'campRequest', c.camp_request, 'spice', c.spice, 'pcOrder', to_jsonb(c.pc_order),
    'createdAt', c.created_at, 'updatedAt', c.updated_at,
    -- Les tables où un meneur a désactivé la montée de niveau de toute l'équipe pour son joueur.
    'levelUpLockedIn', coalesce((
      select jsonb_agg(tc.table_id order by tc.table_id)
      from public.table_characters tc
      join public.table_memberships m on m.table_id = tc.table_id and m.user_id = c.user_id
      where tc.character_id = c.id and not m.team_level_up), '[]'::jsonb),
    'tableIds', coalesce((
      select jsonb_agg(tc.table_id order by tc.added_at, tc.table_id)
      from public.table_characters tc where tc.character_id = c.id), '[]'::jsonb),
    -- S'il fait jour ou nuit pour lui.
    'moment', case public.character_night(c.id) when true then 'nuit' when false then 'jour' end,
    -- Les tables où il campe jusqu'à ce que le meneur avance l'heure ; celles où un repas lui a déjà rendu des PV aujourd'hui.
    'restingIn', coalesce((
      select jsonb_agg(tc.table_id order by tc.table_id) from public.table_characters tc where tc.character_id = c.id and tc.resting), '[]'::jsonb),
    'mealIn', coalesce((
      select jsonb_agg(tc.table_id order by tc.table_id) from public.table_characters tc
      where tc.character_id = c.id and tc.meal_day = public.table_day(tc.table_id)), '[]'::jsonb),
    'activeIn', coalesce((
      select jsonb_agg(m.table_id order by m.table_id)
      from public.table_memberships m where m.active_character_id = c.id and m.user_id = c.user_id), '[]'::jsonb),
    'pokemon', coalesce((
      select jsonb_agg(public.pokemon_json(cp.id) order by cp.slot nulls last, cp.created_at, cp.id)
      from public.character_pokemon cp where cp.character_id = c.id), '[]'::jsonb),
    'items', public.character_items_json(c.id))
  from public.characters c join public.profiles p on p.id = c.user_id
  where c.id = p_character;
$$;

create or replace function public.list_table_characters(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return coalesce((
    select jsonb_agg(
      case when v_master or c.user_id = v_user
        then public.character_json(c.id) || jsonb_build_object('full', true)
        else public.character_summary_json(c.id) || jsonb_build_object('full', false) end
      || jsonb_build_object('active', m.active_character_id is not distinct from c.id, 'resting', tc.resting)
      order by c.npc, public.pseudonyme_key(p.pseudonyme), c.created_at, c.id)
    from public.table_characters tc
    join public.characters c on c.id = tc.character_id
    join public.table_memberships m on m.table_id = tc.table_id and m.user_id = c.user_id
    join public.profiles p on p.id = c.user_id
    where tc.table_id = p_table), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 7. L'heure de la table, lue et restaurée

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
    'clock', coalesce(t.clock, public.start_clock(t.scenario)), 'dayStart', t.day_start, 'clockOffer', t.clock_offer,
    'createdAt', t.created_at, 'updatedAt', t.updated_at)
  from public.tables t where t.id = p_table;
$$;

-- Comme en 0023, avec l'heure et le jour du dernier repas.
create or replace function public.table_snapshot(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries), 'zone', coalesce(t.zone, public.start_zone(t.scenario)),
    'clock', public.table_clock(t.id), 'dayStart', t.day_start,
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', tc.character_id, 'addedAt', tc.added_at, 'mealDay', tc.meal_day,
        'row', to_jsonb(c) - 'updated_at',
        'pokemon', coalesce((
          select jsonb_agg(to_jsonb(cp) order by cp.created_at, cp.id) from public.character_pokemon cp where cp.character_id = c.id), '[]'::jsonb),
        'items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', i.item, 'quantity', i.quantity, 'crafted', nullif(i.crafted, 0),
            'craftedValues', nullif(i.crafted_values, '{}'::jsonb))) order by i.item)
          from public.character_items i where i.character_id = c.id), '[]'::jsonb),
        'pokedex', coalesce((
          select jsonb_agg(jsonb_build_object('pokemonId', d.pokemon_id, 'seen', d.seen, 'owned', d.owned, 'shiny', d.shiny) order by d.pokemon_id)
          from public.character_pokedex d where d.character_id = c.id and (d.seen or d.owned or d.shiny)), '[]'::jsonb))
        order by tc.added_at, tc.character_id)
      from public.table_characters tc join public.characters c on c.id = tc.character_id
      where tc.table_id = t.id), '[]'::jsonb),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('userId', m.user_id, 'activeCharacterId', m.active_character_id,
        'teamLevelUp', m.team_level_up) order by m.user_id)
      from public.table_memberships m where m.table_id = t.id), '[]'::jsonb))
  from public.tables t where t.id = p_table;
$$;

create or replace function public.snapshot_json(p_table uuid, p_snapshot jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', p_snapshot -> 'scenario',
    -- Un point d'avant la 0021 ne la connaît pas.
    'zone', p_snapshot -> 'zone',
    -- Ni, avant la 0026, l'heure.
    'clock', p_snapshot -> 'clock', 'dayStart', p_snapshot -> 'dayStart',
    'discoveries', case when jsonb_typeof(p_snapshot -> 'discoveries') = 'array' then p_snapshot -> 'discoveries' else '[]'::jsonb end,
    'characters', coalesce((
      select jsonb_agg(
        public.renamed_json(s.value -> 'row', '{"id": "id", "user_id": "userId", "npc": "npc", "sheet": "sheet", "ptdr": "ptdr",
          "expertise": "expertise", "nuzlocke": "nuzlocke", "title": "title", "capstick": "capstick", "capstick_upgrades": "capstickUpgrades",
          "badges": "badges", "tera_type": "teraType", "created_at": "createdAt"}'::jsonb)
        || jsonb_build_object('draft', false, 'ownerName', coalesce(p.display_name, ''), 'updatedAt', '',
          'tableIds', jsonb_build_array(p_table),
          'activeIn', case when m.value ->> 'activeCharacterId' = s.value ->> 'id' then jsonb_build_array(p_table) else '[]'::jsonb end,
          'levelUpLockedIn', case when m.value -> 'teamLevelUp' = 'false'::jsonb then jsonb_build_array(p_table) else '[]'::jsonb end,
          'pokemon', coalesce((
            select jsonb_agg(public.renamed_json(cp.value, '{"id": "id", "form_id": "formId", "nickname": "nickname", "sex": "sex", "level": "level",
              "hp": "hp", "status": "status", "shiny": "shiny", "moves": "moves", "held_item": "heldItem", "slot": "slot", "starter": "starter",
              "region": "region", "form_moves": "formMoves", "sealed": "sealed", "vitamins": "vitamins", "main_type": "mainType",
              "created_at": "createdAt"}'::jsonb)
              order by (cp.value ->> 'slot')::integer nulls last, cp.ordinality)
            from jsonb_array_elements(case when jsonb_typeof(s.value -> 'pokemon') = 'array' then s.value -> 'pokemon' else '[]'::jsonb end)
              with ordinality cp), '[]'::jsonb),
          'items', s.value -> 'items', 'pokedex', s.value -> 'pokedex')
        order by s.ordinality)
      from jsonb_array_elements(case when jsonb_typeof(p_snapshot -> 'characters') = 'array' then p_snapshot -> 'characters' else '[]'::jsonb end)
        with ordinality s
      left join public.profiles p on p.id::text = s.value #>> '{row,user_id}'
      left join lateral (
        select one.value
        from jsonb_array_elements(case when jsonb_typeof(p_snapshot -> 'members') = 'array' then p_snapshot -> 'members' else '[]'::jsonb end) one
        where one.value ->> 'userId' = s.value #>> '{row,user_id}' limit 1) m on true
      where jsonb_typeof(s.value -> 'row') = 'object'), '[]'::jsonb));
$$;

create or replace function public.restore_table(p_token text, p_point bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_point public.restore_points%rowtype;
  v_table uuid;
  v_snapshot jsonb;
  v_entry jsonb;
  v_row jsonb;
  v_id uuid;
  v_owner uuid;
  v_role text;
begin
  select * into v_point from public.restore_points where id = p_point;
  if v_point.id is null then
    raise exception 'Point de restauration introuvable.';
  end if;
  v_table := v_point.table_id;
  v_snapshot := v_point.snapshot;
  if not public.is_master_of(v_user, v_table) then
    raise exception 'Seul un meneur de la table peut revenir à un point de restauration.';
  end if;
  perform public.add_restore_point(v_table, 'restore', jsonb_build_object('pointAt', v_point.created_at));

  -- L'heure du point. Un point d'avant la 0026 ne la connaît pas. Les Pokémon reviennent comme ils étaient, et prennent la forme de
  -- l'heure une seule fois, à la fin.
  perform set_config('uneon.restore', 'on', true);
  update public.tables set clock_offer = null, clock_at = now(),
    clock = case when jsonb_typeof(v_snapshot -> 'clock') = 'number' then (v_snapshot ->> 'clock')::integer else clock end,
    day_start = case when jsonb_typeof(v_snapshot -> 'dayStart') = 'number' then (v_snapshot ->> 'dayStart')::integer else day_start end
  where id = v_table;

  -- Les personnages du point : leur ligne et leurs Pokémon, s'ils sont encore (ou à nouveau) ceux d'un membre de la
  -- table (meneur, pour un PNJ). Un Pokémon parti depuis chez un autre personnage y reste.
  for v_entry in
    select s from jsonb_array_elements(case when jsonb_typeof(v_snapshot -> 'characters') = 'array' then v_snapshot -> 'characters' else '[]'::jsonb end) s
  loop
    v_row := v_entry -> 'row';
    continue when jsonb_typeof(v_row) is distinct from 'object';
    v_id := (v_row ->> 'id')::uuid;
    v_owner := (v_row ->> 'user_id')::uuid;
    select m.role into v_role from public.table_memberships m where m.table_id = v_table and m.user_id = v_owner;
    continue when v_role is null or (coalesce((v_row ->> 'npc')::boolean, false) and v_role <> 'mj');
    perform public.explain_ptdr('restore', v_user, v_table, jsonb_build_object('pointAt', v_point.created_at));
    if exists (select 1 from public.characters where id = v_id) then
      update public.characters c set
        sheet = coalesce(v_row -> 'sheet', c.sheet),
        ptdr = coalesce((v_row ->> 'ptdr')::integer, c.ptdr),
        expertise = coalesce(v_row ->> 'expertise', c.expertise),
        nuzlocke = coalesce((v_row ->> 'nuzlocke')::boolean, c.nuzlocke),
        title = case when v_row ? 'title' then v_row ->> 'title' else c.title end,
        capstick = coalesce((v_row ->> 'capstick')::boolean, c.capstick),
        capstick_upgrades = case when (v_row ->> 'capstick_upgrades') in ('0', '1', '2', '3', '4') then (v_row ->> 'capstick_upgrades')::integer else c.capstick_upgrades end,
        badges = case when jsonb_typeof(v_row -> 'badges') = 'array' then array(select b from jsonb_array_elements_text(v_row -> 'badges') b
          where exists (select 1 from public.tera_badges() t where t.badge = b)) else c.badges end,
        tera_type = case when v_row ? 'tera_type' then left(v_row ->> 'tera_type', 20) else c.tera_type end,
        title_bonuses = case when jsonb_typeof(v_row -> 'title_bonuses') = 'array'
          then array(select jsonb_array_elements_text(v_row -> 'title_bonuses')) else c.title_bonuses end,
        pokedex_seen_reward = coalesce((v_row ->> 'pokedex_seen_reward')::integer, c.pokedex_seen_reward),
        pokedex_owned_reward = coalesce((v_row ->> 'pokedex_owned_reward')::integer, c.pokedex_owned_reward),
        updated_at = now()
      where c.id = v_id and c.user_id = v_owner and not c.draft;
      continue when not found;
    else
      insert into public.characters (id, user_id, npc, draft, sheet, ptdr, expertise, nuzlocke, title, created_at, capstick, title_bonuses,
        pokedex_seen_reward, pokedex_owned_reward, capstick_upgrades, badges, tera_type)
      values (v_id, v_owner, coalesce((v_row ->> 'npc')::boolean, false), false, coalesce(v_row -> 'sheet', '{}'::jsonb),
        coalesce((v_row ->> 'ptdr')::integer, 2000), coalesce(v_row ->> 'expertise', 'debutant'), coalesce((v_row ->> 'nuzlocke')::boolean, false),
        v_row ->> 'title', coalesce((v_row ->> 'created_at')::timestamptz, now()), coalesce((v_row ->> 'capstick')::boolean, false),
        case when jsonb_typeof(v_row -> 'title_bonuses') = 'array' then array(select jsonb_array_elements_text(v_row -> 'title_bonuses')) else '{}' end,
        coalesce((v_row ->> 'pokedex_seen_reward')::integer, 0), coalesce((v_row ->> 'pokedex_owned_reward')::integer, 0),
        case when (v_row ->> 'capstick_upgrades') in ('0', '1', '2', '3', '4') then (v_row ->> 'capstick_upgrades')::integer else 0 end,
        case when jsonb_typeof(v_row -> 'badges') = 'array' then array(select b from jsonb_array_elements_text(v_row -> 'badges') b
          where exists (select 1 from public.tera_badges() t where t.badge = b)) else '{}' end,
        left(v_row ->> 'tera_type', 20))
      on conflict (id) do nothing;
    end if;
    delete from public.character_pokemon where character_id = v_id;
    insert into public.character_pokemon (id, character_id, form_id, nickname, sex, level, hp, status, shiny, moves, held_item, slot, starter,
      region, created_at, form_moves, sealed, vitamins, main_type, pc_minutes)
    select (p ->> 'id')::uuid, v_id, p ->> 'form_id', coalesce(p ->> 'nickname', ''), p ->> 'sex', (p ->> 'level')::integer,
      (p ->> 'hp')::integer, p ->> 'status', coalesce((p ->> 'shiny')::boolean, false),
      case when jsonb_typeof(p -> 'moves') = 'array' then array(select jsonb_array_elements_text(p -> 'moves')) else '{}' end,
      p ->> 'held_item', (p ->> 'slot')::integer, coalesce((p ->> 'starter')::boolean, false), coalesce(p ->> 'region', ''),
      coalesce((p ->> 'created_at')::timestamptz, now()), case when jsonb_typeof(p -> 'form_moves') = 'object' then p -> 'form_moves' else '{}'::jsonb end,
      coalesce((p ->> 'sealed')::boolean, false),
      case when jsonb_typeof(p -> 'vitamins') = 'object' then p -> 'vitamins' else '{}'::jsonb end,
      case when p ->> 'main_type' in ('Normal', 'Feu', 'Eau', 'Électrique', 'Plante', 'Glace', 'Combat', 'Poison', 'Sol', 'Vol',
        'Insecte', 'Roche', 'Spectre', 'Dragon', 'Ténèbres', 'Fée') then p ->> 'main_type' end, coalesce((p ->> 'pc_minutes')::integer, 0)
    from jsonb_array_elements(case when jsonb_typeof(v_entry -> 'pokemon') = 'array' then v_entry -> 'pokemon' else '[]'::jsonb end) p
    on conflict (id) do nothing;
    -- Son sac, et son Pokédex (vus, possédés, chromatiques ; les « voulu » restent comme ils sont), quand le point les a.
    if jsonb_typeof(v_entry -> 'items') = 'array' then
      delete from public.character_items where character_id = v_id;
      insert into public.character_items (character_id, item, quantity, crafted, crafted_values)
      -- Un seul exemplaire d'un objet unique, même si le point en gardait plusieurs (points d'avant la 0015).
      select v_id, b.item, b.quantity, b.crafted, public.made_of(b.item, b.crafted, b.made)
      from (select i ->> 'item' as item, case when public.item_is_unique(v_id, i ->> 'item') then 1 else (i ->> 'quantity')::integer end as quantity,
        case when public.item_is_unique(v_id, i ->> 'item') or jsonb_typeof(i -> 'crafted') is distinct from 'number' then 0
          else least(greatest((i ->> 'crafted')::integer, 0), (i ->> 'quantity')::integer) end as crafted,
        i -> 'craftedValues' as made
      from jsonb_array_elements(v_entry -> 'items') i
      where char_length(coalesce(i ->> 'item', '')) between 1 and 60 and jsonb_typeof(i -> 'quantity') = 'number'
        and (i ->> 'quantity')::numeric between 1 and 1000000000) b
      on conflict (character_id, item) do nothing;
    end if;
    if jsonb_typeof(v_entry -> 'pokedex') = 'array' then
      update public.character_pokedex set seen = false, owned = false, shiny = false where character_id = v_id;
      insert into public.character_pokedex (character_id, pokemon_id, seen, owned, shiny)
      select v_id, d ->> 'pokemonId', coalesce((d ->> 'seen')::boolean, false), coalesce((d ->> 'owned')::boolean, false),
        coalesce((d ->> 'shiny')::boolean, false)
      from jsonb_array_elements(v_entry -> 'pokedex') d
      where char_length(coalesce(d ->> 'pokemonId', '')) between 1 and 40
      on conflict (character_id, pokemon_id) do update set seen = excluded.seen, owned = excluded.owned, shiny = excluded.shiny;
      delete from public.character_pokedex where character_id = v_id and not (seen or owned or shiny or wanted);
    end if;
    -- Ce qu'il a acheté ou vendu depuis le point est défait avec le reste ; ce qui a été annulé depuis vaut à nouveau.
    update public.shop_operations set cancelled_at = now(), cancelled_by = v_user, cancel_reason = 'restore'
    where character_id = v_id and cancelled_at is null and created_at >= v_point.created_at;
    update public.shop_operations set cancelled_at = null, cancelled_by = null, cancel_reason = null
    where character_id = v_id and created_at < v_point.created_at and cancelled_at >= v_point.created_at;
  end loop;

  update public.tables set
    scenario = case when v_snapshot ->> 'scenario' in ('prologue2', 'prologue1', 'campagne') then v_snapshot ->> 'scenario' else scenario end,
    discoveries = coalesce((
      select array_agg(d order by d) from jsonb_array_elements_text(
        case when jsonb_typeof(v_snapshot -> 'discoveries') = 'array' then v_snapshot -> 'discoveries' else '[]'::jsonb end) d
      where d in ('sinnoh', 'S704', 'U328K', 'apres-jeu', 'distorsion')), '{}'),
    zone = coalesce(v_snapshot ->> 'zone', zone),
    updated_at = now()
  where id = v_table;
  update public.shop_visits set closed_at = now() where table_id = v_table and closed_at is null;

  -- Les personnages qui y jouent : ceux du point, s'ils existent encore et que leur joueur est toujours membre (meneur,
  -- pour un PNJ). Ceux d'un joueur parti restent comme ils sont : ils ne se voient plus.
  delete from public.table_characters tc
  using public.characters c, public.table_memberships m
  where tc.table_id = v_table and c.id = tc.character_id and m.table_id = tc.table_id and m.user_id = c.user_id;
  insert into public.table_characters (table_id, character_id, added_at, meal_day)
  select v_table, c.id, coalesce((s ->> 'addedAt')::timestamptz, now()), (s ->> 'mealDay')::integer
  from jsonb_array_elements(case when jsonb_typeof(v_snapshot -> 'characters') = 'array' then v_snapshot -> 'characters' else '[]'::jsonb end) s
  join public.characters c on c.id::text = s ->> 'id' and not c.draft
  join public.table_memberships m on m.table_id = v_table and m.user_id = c.user_id
  where not c.npc or m.role = 'mj'
  on conflict (table_id, character_id) do nothing;

  -- Chaque membre retrouve son personnage actif et sa montée de niveau d'alors ; un membre arrivé depuis n'a plus de
  -- personnage actif (les siens ne jouaient pas encore à la table).
  update public.table_memberships m set
    team_level_up = coalesce((
      select s -> 'teamLevelUp' = 'true'::jsonb
      from jsonb_array_elements(case when jsonb_typeof(v_snapshot -> 'members') = 'array' then v_snapshot -> 'members' else '[]'::jsonb end) s
      where s ->> 'userId' = m.user_id::text limit 1), m.team_level_up),
    active_character_id = (
      select c.id
      from jsonb_array_elements(case when jsonb_typeof(v_snapshot -> 'members') = 'array' then v_snapshot -> 'members' else '[]'::jsonb end) s
      join public.characters c on c.id::text = s ->> 'activeCharacterId' and c.user_id = m.user_id and not c.npc
      join public.table_characters tc on tc.table_id = m.table_id and tc.character_id = c.id
      where s ->> 'userId' = m.user_id::text limit 1)
  where m.table_id = v_table;

  perform set_config('uneon.restore', '', true);
  perform public.apply_hour_to(c.id) from public.characters c join public.table_memberships m on m.user_id = c.user_id
  where m.table_id = v_table and not c.draft;
  perform public.apply_hour_to_encounter(v_user, v_table);

  insert into public.table_events (table_id, author_id, type, payload)
  values (v_table, v_user, 'restore', jsonb_build_object('pointAt', v_point.created_at, 'reason', v_point.reason, 'point', v_point.payload));
  return public.table_json(v_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 8. L'équipe vide

-- Comme en 0024, sauf pour un meneur : il peut envoyer au PC le dernier Pokémon de l'équipe.
create or replace function public.store_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_to_bag boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_pokemon public.character_pokemon%rowtype;
  v_team uuid[];
  v_held text;
begin
  perform public.check_pc(v_user, p_table, (select character_id from public.character_pokemon where id = p_pokemon), false);
  select * into v_pokemon from public.character_pokemon where id = p_pokemon;
  -- Il y est déjà : un double clic, ou un autre onglet.
  if v_pokemon.slot is null and not v_pokemon.sealed then
    return public.character_json(v_pokemon.character_id);
  end if;
  v_team := array(select id from public.character_pokemon
    where character_id = v_pokemon.character_id and slot is not null and id <> p_pokemon order by slot);
  if v_pokemon.slot is not null and cardinality(v_team) = 0 and not public.masters_any_table_of(v_user, v_pokemon.character_id) then
    raise exception 'Il faut garder au moins un Pokémon dans l''équipe.';
  end if;
  perform public.deposit_point(p_pokemon);
  if p_to_bag then
    v_held := public.held_to_bag(p_pokemon);
  end if;
  update public.character_pokemon set sealed = false where id = p_pokemon;
  perform public.set_team(v_pokemon.character_id, v_team);
  perform public.log_character_event(v_user, v_pokemon.character_id, p_table, 'pc', jsonb_strip_nulls(jsonb_build_object(
    'action', 'store', 'formId', v_pokemon.form_id, 'nickname', v_pokemon.nickname, 'item', v_held)));
  return public.character_json(v_pokemon.character_id);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 9. Les Pokémon d'aujourd'hui prennent la forme de l'heure de leur table

do $$
begin
  perform public.apply_hour_to(c.id) from public.characters c where not c.draft;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Droits : les fonctions du site seulement.

revoke all on function public.start_clock(text), public.table_clock(uuid), public.clock_night(integer), public.clock_day(integer, integer),
  public.table_day(uuid), public.table_moment(uuid), public.offer_clock(uuid, text), public.offer_clock_after_battle(), public.day_night_forms(),
  public.changes_with_hour(text), public.hour_form(text, text, boolean), public.hour_types(text, text[]), public.character_night(uuid),
  public.hp_in_form(integer, text, text, integer, jsonb), public.character_pokemon_rules(), public.apply_hour_to(uuid), public.apply_hour(uuid),
  public.apply_hour_to_encounter(uuid, uuid),
  public.follow_table_hour(), public.evolution_hour(text, text), public.check_rest(uuid, uuid, uuid), public.check_master(uuid, uuid, uuid),
  public.set_table_clock(text, uuid, integer), public.set_table_day_start(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.set_table_clock(text, uuid, integer), public.set_table_day_start(text, uuid, integer) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
