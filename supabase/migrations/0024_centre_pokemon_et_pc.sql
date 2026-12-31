-- 0024 (31/12/2026) : le Centre Pokémon et le PC. Peut être rejoué sans erreur. À coller après la 0023.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. au Centre Pokémon de la zone de sa table, un joueur soigne seul l'équipe de son personnage, sans perdre de PtdR : hors
--      combat et avec un meneur connecté, comme au magasin ; un meneur de la table le peut aussi ;
--   2. il y intervertit ses Pokémon entre l'équipe et le PC : il en envoie un, en reprend un, ou met l'un à la place de l'autre ;
--      ailleurs, le Capstick envoie au PC, et en ramène une fois amélioré au Centre Ranger 8, un meneur connecté là aussi ;
--   3. sans le Capstick, une Ball fermée part au PC depuis un Centre Pokémon, et pas ailleurs ;
--   4. l'objet que tient un Pokémon envoyé au PC reste avec lui, ou revient au sac : le site le demande ;
--   5. les Pokémon du PC se rangent dans l'ordre que veut leur dresseur.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Le journal : ce qui part au PC et ce qui en revient

alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp', 'battle', 'shop', 'zone', 'pc'));

-- ---------------------------------------------------------------------------------------------------------
-- 2. Le Centre Pokémon

-- Les zones qui en ont un, d'après les onglets « Magasin » du classeur (« places », dans src/data/shops.json).
create or replace function public.has_center(p_zone text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(p_zone in ('V1', 'V3', 'V4', 'V8'), false);
$$;

-- Vrai si la table est dans une de ces zones.
create or replace function public.at_center(p_table uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select public.has_center(coalesce(t.zone, public.start_zone(t.scenario))) from public.tables t where t.id = p_table), false);
$$;

-- Vrai si le personnage est dans un combat qui continue, à n'importe laquelle de ses tables (in_fight : à une table).
create or replace function public.fights_anywhere(p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.table_battles b where p_character = any (b.characters) and not b.closed and b.ended_at is null);
$$;

-- Refuse quand le Centre Pokémon ne sert pas : la table n'est pas dans sa zone, ou aucun meneur n'est connecté.
create or replace function public.check_center(p_user uuid, p_table uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.at_center(p_table) then
    raise exception 'La zone de la table n''a pas de Centre Pokémon.';
  end if;
  if not public.master_online(p_table, p_user) then
    raise exception 'Aucun meneur de la table n''est connecté : le Centre Pokémon attend son retour.';
  end if;
end;
$$;

-- Toute l'équipe retrouve ses PV et perd ses altérations d'état, K.O. compris, sans frais. Les Pokémon du PC n'y gagnent rien.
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

-- ---------------------------------------------------------------------------------------------------------
-- 3. L'équipe et le PC

-- Refuse un déplacement qui n'est pas permis ; « p_back » : un Pokémon revient du PC. Un PNJ, que la table ne suit pas, en fait partout ;
-- le Capstick envoie au PC partout, et en ramène après le Centre Ranger 8 (questionnaires 119 et 138) ; sinon, au Centre Pokémon.
-- Sans meneur connecté, un joueur ne fait rien (31/12/2026). Le personnage est retenu jusqu'à la fin : un déplacement à la fois.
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

-- Un point de restauration avant un dépôt au PC (annexe I.7), dans chaque table du personnage ; un seul pour une suite de dépôts.
create or replace function public.deposit_point(p_pokemon uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.add_restore_point(t, 'deposit', jsonb_build_object('characterId', c.id, 'characterName', coalesce(c.sheet ->> 'name', ''),
    'formId', cp.form_id, 'nickname', cp.nickname))
  from public.character_pokemon cp join public.characters c on c.id = cp.character_id
    cross join lateral public.character_tables(c.id) t
  where cp.id = p_pokemon and not exists (
    select 1 from public.restore_points r
    where r.id = (select max(newest.id) from public.restore_points newest where newest.table_id = t)
      and r.reason = 'deposit' and r.payload ->> 'characterId' = c.id::text and r.created_at > now() - interval '10 minutes');
$$;

-- Ce que tient un Pokémon revient au sac de son dresseur ; rend le nom de l'objet, ou null s'il ne tient rien.
create or replace function public.held_to_bag(p_pokemon uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_character uuid;
  v_held text;
begin
  select character_id, nullif(public.item_name(held_item), '') into v_character, v_held
  from public.character_pokemon where id = p_pokemon for update;
  if v_held is not null then
    perform public.bag_add(v_character, v_held, 1);
    update public.character_pokemon set held_item = null where id = p_pokemon;
  end if;
  return v_held;
end;
$$;

-- L'équipe d'un personnage, dans cet ordre : ceux qui n'y sont plus sont au PC.
create or replace function public.set_team(p_character uuid, p_team uuid[])
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.character_pokemon set slot = null where character_id = p_character and slot is not null;
  update public.character_pokemon cp set slot = o.place::integer
  from unnest(p_team) with ordinality as o(pokemon_id, place)
  where cp.id = o.pokemon_id and cp.character_id = p_character;
  update public.characters set updated_at = now() where id = p_character;
$$;

-- Envoie un Pokémon au PC, depuis l'équipe ou dans sa Ball fermée. « p_to_bag » : l'objet qu'il tient revient au sac.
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
  if v_pokemon.slot is not null and cardinality(v_team) = 0 then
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

-- Prend un Pokémon du PC dans l'équipe : à la dernière place, ou à celle de « p_instead », qui part au PC. « p_to_bag » : l'objet que
-- tient celui-ci revient au sac.
create or replace function public.take_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_instead uuid, p_to_bag boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_pokemon public.character_pokemon%rowtype;
  v_out public.character_pokemon%rowtype;
  v_team uuid[];
  v_held text;
begin
  perform public.check_pc(v_user, p_table, (select character_id from public.character_pokemon where id = p_pokemon), true);
  select * into v_pokemon from public.character_pokemon where id = p_pokemon;
  if v_pokemon.sealed then
    raise exception 'Cette Ball est fermée : il faut d''abord l''envoyer au PC.';
  end if;
  -- Il y est déjà : un double clic, ou un autre onglet.
  if v_pokemon.slot is not null then
    return public.character_json(v_pokemon.character_id);
  end if;
  v_team := array(select id from public.character_pokemon where character_id = v_pokemon.character_id and slot is not null order by slot);
  if p_instead is null then
    if cardinality(v_team) >= 6 then
      raise exception 'L''équipe est complète : choisissez le Pokémon qui part au PC.';
    end if;
    v_team := v_team || p_pokemon;
  else
    select * into v_out from public.character_pokemon where id = p_instead and character_id = v_pokemon.character_id and slot is not null;
    if v_out.id is null then
      raise exception 'Ce Pokémon n''est pas dans l''équipe de ce personnage.';
    end if;
    perform public.deposit_point(p_instead);
    if p_to_bag then
      v_held := public.held_to_bag(p_instead);
    end if;
    v_team := array_replace(v_team, p_instead, p_pokemon);
    -- Celui qui part prend aussi, au PC, la place de l'autre.
    update public.characters set pc_order = array_replace(array_remove(pc_order, p_instead), p_pokemon, p_instead) where id = v_pokemon.character_id;
  end if;
  perform public.set_team(v_pokemon.character_id, v_team);
  perform public.log_character_event(v_user, v_pokemon.character_id, p_table, 'pc', jsonb_strip_nulls(jsonb_build_object(
    'action', case when p_instead is null then 'take' else 'swap' end, 'formId', v_pokemon.form_id, 'nickname', v_pokemon.nickname,
    'outFormId', v_out.form_id, 'outNickname', v_out.nickname, 'item', v_held)));
  return public.character_json(v_pokemon.character_id);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. L'ordre des Pokémon du PC

-- Leur ordre, choisi par leur dresseur. Un Pokémon qui n'y est pas se montre en tête, les plus récents d'abord ; un numéro qui n'est
-- plus au PC ne compte pas : rien d'autre n'a donc à tenir cette liste à jour, et un point de restauration n'y touche pas.
alter table public.characters add column if not exists pc_order uuid[] not null default '{}';

-- Comme en 0015, avec l'ordre du PC.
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

-- Range les Pokémon du PC, les Balls fermées à part. Comme l'ordre de l'équipe (0015) : partout, sans rien noter dans le journal.
create or replace function public.order_pc(p_token text, p_table uuid, p_character uuid, p_order uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
begin
  select c.user_id into v_owner from public.characters c where c.id = p_character and not c.draft for update;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  if v_owner <> v_user and not (p_table is not null and public.masters_character(v_user, p_table, p_character)) then
    raise exception 'Seul son joueur, ou un meneur d''une table où il joue, range les Pokémon de son PC.';
  end if;
  if array(select unnest(p_order) order by 1) is distinct from
     array(select cp.id from public.character_pokemon cp where cp.character_id = p_character and cp.slot is null and not cp.sealed order by 1) then
    raise exception 'Cet ordre ne reprend pas exactement les Pokémon du PC.';
  end if;
  update public.characters set pc_order = coalesce(p_order, '{}'), updated_at = now() where id = p_character;
  return public.character_json(p_character);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Droits : les fonctions du site seulement.

revoke all on function public.has_center(text), public.at_center(uuid), public.fights_anywhere(uuid), public.check_center(uuid, uuid),
  public.check_pc(uuid, uuid, uuid, boolean), public.deposit_point(uuid), public.held_to_bag(uuid), public.set_team(uuid, uuid[]),
  public.heal_at_center(text, uuid, uuid), public.store_pokemon(text, uuid, uuid, boolean),
  public.take_pokemon(text, uuid, uuid, uuid, boolean), public.order_pc(text, uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.heal_at_center(text, uuid, uuid), public.store_pokemon(text, uuid, uuid, boolean),
  public.take_pokemon(text, uuid, uuid, uuid, boolean), public.order_pc(text, uuid, uuid, uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
