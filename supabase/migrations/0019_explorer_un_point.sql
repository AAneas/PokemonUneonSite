-- 0019 (30/12/2026) : explorer un point de restauration, et les PV de la rencontre selon l'expertise. Peut être rejoué
-- sans erreur. À coller après la 0018.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un meneur de la table lit un point de restauration sans y revenir : la table et ses personnages tels qu'ils
--      étaient, et tels qu'ils sont maintenant, pour que le site montre ce qui a changé entre les deux. Rien n'est modifié ;
--   2. la base n'envoie plus à un joueur que les PV du Pokémon sauvage que son personnage a le droit de voir, comme en
--      combat : un mot (Débutant), le pourcentage (Confirmé, Avancé), les nombres aussi (Expert).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Explorer un point de restauration

-- Une ligne de la base (colonnes « capstick_upgrades ») avec les noms du site (« capstickUpgrades ») : p_names donne le
-- nom de chaque colonne gardée. Une colonne plus récente que le point n'y est pas : on ne sait pas ce qu'elle valait.
create or replace function public.renamed_json(p_row jsonb, p_names jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_object_agg(n.value, p_row -> n.key), '{}'::jsonb)
  from jsonb_each_text(p_names) n where p_row ? n.key;
$$;

-- Les données d'un point (table_snapshot), écrites comme le site lit une table et ses personnages (character_json).
create or replace function public.snapshot_json(p_table uuid, p_snapshot jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', p_snapshot -> 'scenario',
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

-- Un meneur de la table explore un de ses points de restauration : ce qu'il garde, et l'état actuel lu au même moment.
create or replace function public.view_restore_point(p_token text, p_point bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_point public.restore_points%rowtype;
begin
  select * into v_point from public.restore_points where id = p_point;
  if v_point.id is null then
    raise exception 'Point de restauration introuvable.';
  end if;
  if not public.is_master_of(v_user, v_point.table_id) then
    raise exception 'Seul un meneur de la table peut explorer un point de restauration.';
  end if;
  return jsonb_build_object('before', public.snapshot_json(v_point.table_id, v_point.snapshot),
    'now', public.snapshot_json(v_point.table_id, public.table_snapshot(v_point.table_id)));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les PV du Pokémon sauvage, selon l'expertise du personnage actif

-- Comme en 0015, avec les PV que le lecteur a le droit de voir : tout pour un meneur ; pour un joueur, un mot
-- (Débutant), le pourcentage (Confirmé, Avancé), les nombres en plus (Expert).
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
-- 3. Droits

revoke all on function public.renamed_json(jsonb, jsonb), public.snapshot_json(uuid, jsonb), public.encounter_json(uuid, uuid),
  public.view_restore_point(text, bigint)
  from public, anon, authenticated;
grant execute on function public.view_restore_point(text, bigint) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
