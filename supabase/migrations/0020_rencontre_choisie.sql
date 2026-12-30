-- 0020 (30/12/2026) : la rencontre choisie par le meneur, et la suppression d'un point de restauration. Peut être rejoué sans erreur. À coller après la 0019.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un meneur choisit le personnage de la table qui fait la rencontre et le Pokémon rencontré, avec son niveau et son
--      sexe, au lieu de le tirer au dé ; la rencontre garde ce personnage (« met_by ») ;
--   2. un meneur de la table supprime un de ses points de restauration. Rien d'autre ne change.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Le personnage qui fait la rencontre (aucun : rencontre tirée au dé, pour toute la table)

alter table public.table_encounters add column if not exists met_by uuid references public.characters (id) on delete set null;

-- Comme en 0019, avec ce personnage.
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

-- ---------------------------------------------------------------------------------------------------------
-- 2. La rencontre choisie

-- p_pokemon : « formId », « level » (1 à 100), « sex » (m ou f), « shiny », « types » (un ou deux) et « restricted », que
-- le site lit dans le Pokédex. Comme start_encounter pour le reste : la rencontre d'avant se termine, le journal le dit, et
-- le Pokémon est « vu » des personnages qui le reconnaissent.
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
  if v_form !~ '^[A-Za-z0-9-]{1,20}$' or coalesce(p_pokemon ->> 'sex', '') not in ('m', 'f')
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
  v_form := public.seasonal_form(v_form);
  v_base := public.form_base_hp(v_form);
  update public.table_encounters set state = 'ended', ended_at = now() where table_id = p_table and state = 'active';
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, started_by, met_by)
  values (p_table, p_zone, p_place, case when p_period in ('jour', 'nuit') then p_period else '' end, public.current_season(),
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
-- 3. Supprimer un point de restauration : la table et ses personnages ne changent pas

create or replace function public.delete_restore_point(p_token text, p_point bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_table uuid;
begin
  select table_id into v_table from public.restore_points where id = p_point;
  if v_table is null then
    raise exception 'Point de restauration introuvable.';
  end if;
  if not public.is_master_of(v_user, v_table) then
    raise exception 'Seul un meneur de la table peut supprimer un point de restauration.';
  end if;
  delete from public.restore_points where id = p_point;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Droits

revoke all on function public.encounter_json(uuid, uuid), public.start_chosen_encounter(text, uuid, uuid, text, text, text, jsonb),
  public.delete_restore_point(text, bigint)
  from public, anon, authenticated;
grant execute on function public.start_chosen_encounter(text, uuid, uuid, text, text, text, jsonb), public.delete_restore_point(text, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
