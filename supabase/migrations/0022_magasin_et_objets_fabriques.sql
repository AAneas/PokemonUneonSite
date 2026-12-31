-- 0022 (31/12/2026) : le magasin et les objets fabriqués. Peut être rejoué sans erreur. À coller après la 0021.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. le sac sait combien d'exemplaires d'un objet sont fabriqués : ils partent les premiers quand l'objet sert, et se revendent au
--      prix de leurs ingrédients, à part des autres. Ceux que les sacs ont déjà comptent comme achetés ;
--   2. une CT se revend à la moitié de son prix ; le Musée donne aussi une fois et demie leur prix pour la Perle, l'Os Rare, la Grande
--      Perle, le Morceau d'Étoile, la Perle Triple et le Morceau de Comète ;
--   3. un achat ne fait pas descendre un solde sous -5 000 PtdR ;
--   4. un personnage en combat n'entre pas dans un magasin, n'y achète et n'y vend rien ;
--   5. une visite finit quand la fenêtre du magasin se ferme : l'heure sans nouvelles ne compte plus ;
--   6. le Motisma de Uneon, niveau 25, s'achète une fois qu'un meneur de la table en a fixé le prix ;
--   7. les Pokémon sauvages ne laissent plus « CT (diverses) », qui rappelait seulement dans le classeur que la zone vend des CT.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Les objets fabriqués

-- Parmi les exemplaires de cet objet, ceux qui ont été fabriqués à l'atelier.
alter table public.character_items add column if not exists crafted integer not null default 0;
alter table public.character_items drop constraint if exists character_items_crafted_check;
alter table public.character_items add constraint character_items_crafted_check check (crafted between 0 and quantity);

-- Met « p_delta » exemplaires d'un objet dans un sac, dont « p_crafted » fabriqués, ou les en retire si c'est négatif : alors, sans
-- « p_crafted », les fabriqués partent les premiers. Rend le nombre de fabriqués mis ou retirés.
create or replace function public.bag_move(p_character uuid, p_item text, p_delta integer, p_crafted integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.character_items%rowtype;
  v_crafted integer := coalesce(p_crafted, 0);
begin
  if p_delta > 0 then
    if public.item_is_unique(p_character, p_item) and (p_delta > 1
        or exists (select 1 from public.character_items where character_id = p_character and item = p_item)) then
      raise exception '« % » est unique : un sac n''en garde qu''un.', p_item;
    end if;
    if exists (select 1 from public.character_items
        where character_id = p_character and item = p_item and quantity > 1000000000 - p_delta) then
      raise exception 'Un sac garde au plus un milliard d''exemplaires d''un objet.';
    end if;
    insert into public.character_items (character_id, item, quantity, crafted) values (p_character, p_item, p_delta, v_crafted)
    on conflict (character_id, item) do update set quantity = public.character_items.quantity + excluded.quantity,
      crafted = public.character_items.crafted + excluded.crafted;
  elsif p_delta < 0 then
    select * into v_line from public.character_items where character_id = p_character and item = p_item for update;
    v_crafted := coalesce(p_crafted, least(v_line.crafted, -p_delta));
    if v_line.item is null or v_line.crafted < v_crafted or v_line.quantity - v_line.crafted < -p_delta - v_crafted then
      raise exception 'Il n''y a pas assez de « % » dans le sac.', p_item;
    end if;
    if v_line.quantity = -p_delta then
      delete from public.character_items where character_id = p_character and item = p_item;
    else
      update public.character_items set quantity = quantity + p_delta, crafted = crafted - v_crafted
      where character_id = p_character and item = p_item;
    end if;
  end if;
  return v_crafted;
end;
$$;

-- Un objet donné, trouvé ou utilisé : comme avant, mais ce qui part est d'abord ce qui a été fabriqué.
create or replace function public.bag_add(p_character uuid, p_item text, p_delta integer)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.bag_move(p_character, p_item, p_delta, null);
$$;

-- Comme en 0012, avec le nombre d'exemplaires fabriqués quand il y en a.
create or replace function public.character_items_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', i.item, 'quantity', i.quantity, 'crafted', nullif(i.crafted, 0),
      'category', u.category)) order by i.item), '[]'::jsonb)
  from public.character_items i
  left join lateral (
    select t.category from public.table_custom_items t
    where t.item = i.item and t.table_id in (select public.character_tables(p_character))
    order by t.created_at, t.table_id limit 1) u on true
  where i.character_id = p_character;
$$;

-- Comme en 0021 : ce qui sort de l'atelier est fabriqué.
create or replace function public.craft_item(p_token text, p_table uuid, p_character uuid, p_result text, p_option integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_result text := public.item_name(p_result);
  v_owner uuid;
  v_ingredient record;
  v_item text;
  v_used jsonb := '[]'::jsonb;
begin
  select user_id into v_owner from public.characters where id = p_character and not draft;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  if v_owner <> v_user and not (p_table is not null and public.masters_character(v_user, p_table, p_character)) then
    raise exception 'Seul son joueur, ou un meneur d''une table où il joue, fabrique des objets pour un personnage.';
  end if;
  if coalesce((select quantity from public.character_items where character_id = p_character and item = 'Atelier Pokéball'), 0) < 1 then
    if not exists (select 1 from public.tables t where t.id in (select public.character_tables(p_character)) and (p_table is null or t.id = p_table)
        and coalesce(t.zone, public.start_zone(t.scenario)) = 'V3') then
      raise exception 'Il faut l''Atelier Pokéball dans le sac, ou être au Regroupement Chantier, pour fabriquer des objets.';
    end if;
    if v_result = 'Miel' then
      raise exception 'Le Miel ne se fait qu''avec l''Atelier Pokéball, pas à l''atelier du Regroupement Chantier.';
    end if;
  end if;
  if not exists (select 1 from public.workshop_recipes() r where r.result = v_result and r.option = p_option) then
    raise exception 'Recette inconnue.';
  end if;
  for v_ingredient in select r.item, r.quantity from public.workshop_recipes() r where r.result = v_result and r.option = p_option loop
    if v_ingredient.item = 'Leurre' then
      select i.item into v_item from public.character_items i
      where i.character_id = p_character and i.item ~* '^Leurre\s' and i.quantity >= v_ingredient.quantity
      order by i.quantity desc, i.item limit 1;
      if v_item is null then
        raise exception 'Il manque un leurre dans le sac.';
      end if;
    else
      v_item := v_ingredient.item;
      if coalesce((select quantity from public.character_items where character_id = p_character and item = v_item), 0) < v_ingredient.quantity then
        raise exception 'Il manque « % » dans le sac.', v_item;
      end if;
    end if;
    perform public.bag_add(p_character, v_item, -v_ingredient.quantity);
    v_used := v_used || jsonb_build_object('item', v_item, 'quantity', v_ingredient.quantity);
  end loop;
  perform public.bag_move(p_character, v_result, 1, 1);
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'item',
    jsonb_build_object('action', 'craft', 'item', v_result, 'quantity', 1, 'ingredients', v_used));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0011 : les exemplaires fabriqués partent les premiers, et le restent chez l'autre.
create or replace function public.give_item(p_token text, p_table uuid, p_character uuid, p_item text, p_quantity integer, p_to uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := public.item_name(p_item);
  v_name text;
  v_to_name text;
  v_crafted integer;
begin
  select coalesce(sheet ->> 'name', '') into v_name from public.characters where id = p_character and user_id = v_user and not draft;
  if v_name is null then
    raise exception 'Seul son joueur donne les objets d''un personnage.';
  end if;
  if not exists (select 1 from public.character_tables(p_character) t where t = p_table) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if p_to is null or p_to = p_character or not exists (select 1 from public.character_tables(p_to) t where t = p_table) then
    raise exception 'Un objet se donne à un autre personnage de la table.';
  end if;
  if p_quantity is null or p_quantity not between 1 and 1000000000 then
    raise exception 'La quantité est un nombre entier positif.';
  end if;
  if coalesce((select quantity from public.character_items where character_id = p_character and item = v_item), 0) < p_quantity then
    raise exception 'Il n''y a pas assez de « % » dans le sac.', v_item;
  end if;
  select coalesce(sheet ->> 'name', '') into v_to_name from public.characters where id = p_to;
  perform public.add_restore_point(p_table, 'gift', jsonb_build_object('characterName', v_name, 'toName', v_to_name,
    'item', v_item, 'quantity', p_quantity));
  v_crafted := public.bag_move(p_character, v_item, -p_quantity, null);
  perform public.bag_move(p_to, v_item, p_quantity, v_crafted);
  update public.characters set updated_at = now() where id in (p_character, p_to);
  perform public.log_character_event(v_user, p_character, p_table, 'item', jsonb_build_object(
    'action', 'give', 'item', v_item, 'quantity', p_quantity, 'toName', v_to_name));
  return public.character_items_json(p_character);
end;
$$;

-- Comme en 0021, avec les objets fabriqués.
create or replace function public.table_snapshot(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries), 'zone', coalesce(t.zone, public.start_zone(t.scenario)),
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', tc.character_id, 'addedAt', tc.added_at,
        'row', to_jsonb(c) - 'updated_at',
        'pokemon', coalesce((
          select jsonb_agg(to_jsonb(cp) order by cp.created_at, cp.id) from public.character_pokemon cp where cp.character_id = c.id), '[]'::jsonb),
        'items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', i.item, 'quantity', i.quantity, 'crafted', nullif(i.crafted, 0))) order by i.item)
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

-- Comme en 0021, avec les objets fabriqués.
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
      region, created_at, form_moves, sealed, vitamins, main_type)
    select (p ->> 'id')::uuid, v_id, p ->> 'form_id', coalesce(p ->> 'nickname', ''), p ->> 'sex', (p ->> 'level')::integer,
      (p ->> 'hp')::integer, p ->> 'status', coalesce((p ->> 'shiny')::boolean, false),
      case when jsonb_typeof(p -> 'moves') = 'array' then array(select jsonb_array_elements_text(p -> 'moves')) else '{}' end,
      p ->> 'held_item', (p ->> 'slot')::integer, coalesce((p ->> 'starter')::boolean, false), coalesce(p ->> 'region', ''),
      coalesce((p ->> 'created_at')::timestamptz, now()), case when jsonb_typeof(p -> 'form_moves') = 'object' then p -> 'form_moves' else '{}'::jsonb end,
      coalesce((p ->> 'sealed')::boolean, false),
      case when jsonb_typeof(p -> 'vitamins') = 'object' then p -> 'vitamins' else '{}'::jsonb end,
      case when p ->> 'main_type' in ('Normal', 'Feu', 'Eau', 'Électrique', 'Plante', 'Glace', 'Combat', 'Poison', 'Sol', 'Vol',
        'Insecte', 'Roche', 'Spectre', 'Dragon', 'Ténèbres', 'Fée') then p ->> 'main_type' end
    from jsonb_array_elements(case when jsonb_typeof(v_entry -> 'pokemon') = 'array' then v_entry -> 'pokemon' else '[]'::jsonb end) p
    on conflict (id) do nothing;
    -- Son sac, et son Pokédex (vus, possédés, chromatiques ; les « voulu » restent comme ils sont), quand le point les a.
    if jsonb_typeof(v_entry -> 'items') = 'array' then
      delete from public.character_items where character_id = v_id;
      insert into public.character_items (character_id, item, quantity, crafted)
      -- Un seul exemplaire d'un objet unique, même si le point en gardait plusieurs (points d'avant la 0015).
      select v_id, i ->> 'item', case when public.item_is_unique(v_id, i ->> 'item') then 1 else (i ->> 'quantity')::integer end,
        case when public.item_is_unique(v_id, i ->> 'item') or jsonb_typeof(i -> 'crafted') is distinct from 'number' then 0
          else least(greatest((i ->> 'crafted')::integer, 0), (i ->> 'quantity')::integer) end
      from jsonb_array_elements(v_entry -> 'items') i
      where char_length(coalesce(i ->> 'item', '')) between 1 and 60 and jsonb_typeof(i -> 'quantity') = 'number'
        and (i ->> 'quantity')::numeric between 1 and 1000000000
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
  insert into public.table_characters (table_id, character_id, added_at)
  select v_table, c.id, coalesce((s ->> 'addedAt')::timestamptz, now())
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

  insert into public.table_events (table_id, author_id, type, payload)
  values (v_table, v_user, 'restore', jsonb_build_object('pointAt', v_point.created_at, 'reason', v_point.reason, 'point', v_point.payload));
  return public.table_json(v_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Ce que rapporte un objet

-- Le prix d'un exemplaire fabriqué : celui des ingrédients de sa recette la moins chère, jamais plus que le prix de l'objet.
alter table public.resale_prices add column if not exists crafted_price integer check (crafted_price > 0);
update public.resale_prices r set crafted_price = made.price
from (values
  ('Potion', 100),
  ('Super Potion', 400),
  ('Hyper Potion', 1500),
  ('Guérison', 3000),
  ('Rappel', 2000),
  ('Rappel Max', 4000),
  ('Repousse', 200),
  ('Miel', 150),
  ('Poké Ball', 200),
  ('Super Ball', 300),
  ('Hyper Ball', 350),
  ('Faiblo Ball', 150),
  ('Soin Ball', 100),
  ('Filet Ball', 200),
  ('Chrono Ball', 600),
  ('Rapide Ball', 1000)
) as made (item, price)
where r.item = made.item;
update public.resale_prices set bonus_at = 'Musée'
where item in ('Perle', 'Os Rare', 'Grande Perle', 'Morceau d''Étoile', 'Perle Triple', 'Morceau de Comète');

-- Ce que donne un magasin pour un exemplaire de cet objet : son prix, la moitié pour une CT, une fois et demie chez le marchand qui le
-- recherche. Null : il ne se revend pas (unique, ou sans prix).
create or replace function public.resale_price(p_character uuid, p_item text, p_shop text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when r.item like 'CT %' then r.price / 2 when r.bonus_at = p_shop then (r.price * 3) / 2 else r.price end
  from public.resale_prices r
  where lower(r.item) = lower(p_item) and not public.item_is_unique(p_character, p_item);
$$;

-- Ce que donne un magasin pour un exemplaire fabriqué. Null : cet objet ne se fabrique pas.
create or replace function public.crafted_price(p_item text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.crafted_price from public.resale_prices r where lower(r.item) = lower(p_item);
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Qui est dans un magasin

-- Ce personnage est dans un combat en cours de cette table.
create or replace function public.in_fight(p_table uuid, p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.table_battles b
    where b.table_id = p_table and p_character = any (b.characters) and not b.closed and b.ended_at is null);
$$;

-- Le personnage est dans ce magasin, avec celui qui l'y a mené : la fenêtre du magasin est encore ouverte.
create or replace function public.in_shop(p_visit uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.shop_visits v where v.id = p_visit and v.user_id = p_user and v.closed_at is null);
$$;
-- Celles que l'heure sans nouvelles avait finies.
update public.shop_visits set closed_at = now() where closed_at is null and seen_at < now() - interval '1 hour';

-- ---------------------------------------------------------------------------------------------------------
-- 4. Un Pokémon à vendre

-- Le niveau du Pokémon vendu ; null pour un objet.
alter table public.shop_items add column if not exists level integer check (level between 1 and 100);
update public.shop_items set level = 25 where item = 'Motisma' and pokemon_id = 'U479';
-- Le prix de ce que le classeur laisse sans prix, fixé par un meneur pour sa table.
alter table public.tables add column if not exists shop_prices jsonb not null default '{}'::jsonb;
-- Le Pokémon que cet achat a donné, et sa forme si le personnage n'en avait jamais eu : de quoi annuler l'achat.
alter table public.shop_operations add column if not exists bought_pokemon uuid;
alter table public.shop_operations add column if not exists first_owned text;

create or replace function public.set_shop_price(p_token text, p_table uuid, p_item text, p_price integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := public.item_name(p_item);
  v_prices jsonb;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table fixe un prix.';
  end if;
  if not exists (select 1 from public.shop_items s where s.item = v_item and s.price is null) then
    raise exception 'Seul ce que les magasins vendent sans prix attend celui du meneur.';
  end if;
  if p_price is null or p_price not between 1 and 1000000000 then
    raise exception 'Un prix est un nombre entier de 1 à 1 000 000 000 PtdR.';
  end if;
  update public.tables set shop_prices = shop_prices || jsonb_build_object(v_item, p_price), updated_at = now()
  where id = p_table returning shop_prices into v_prices;
  return v_prices;
end;
$$;

-- Un Pokémon reçu autrement que d'une rencontre : dans l'équipe s'il y a une place, sinon au PC avec le Capstick, sinon dans sa Ball
-- fermée. Son sexe est tiré au sort ; ses capacités sont celles que dit le site.
create or replace function public.give_pokemon(p_character uuid, p_form text, p_level integer, p_moves jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slot integer;
  v_id uuid;
begin
  select s into v_slot from generate_series(1, 6) s
  where not exists (select 1 from public.character_pokemon cp where cp.character_id = p_character and cp.slot = s)
  order by s limit 1;
  insert into public.character_pokemon (character_id, form_id, nickname, sex, level, shiny, moves, slot, starter, region, sealed)
  select c.id, p_form, '', case when random() < 0.5 then 'm' else 'f' end, p_level, false, public.character_moves(p_moves, 4), v_slot, false, '',
    v_slot is null and not c.capstick
  from public.characters c where c.id = p_character
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Entrer, acheter, vendre, annuler

-- Comme en 0021, avec un combat en cours, les prix fixés par le meneur et ce que rapportent les exemplaires fabriqués.
create or replace function public.shop_visit_json(p_visit uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', v.id, 'tableId', v.table_id, 'characterId', v.character_id, 'characterName', coalesce(c.sheet ->> 'name', ''),
    'zone', v.zone, 'shop', v.shop, 'open', public.in_shop(v.id, p_user), 'fighting', public.in_fight(v.table_id, c.id), 'ptdr', c.ptdr,
    'masterOnline', public.master_online(v.table_id, p_user), 'prices', t.shop_prices,
    'bag', coalesce((
      select jsonb_agg(b.line || jsonb_build_object('unique', public.item_is_unique(c.id, b.line ->> 'item'),
          'price', public.resale_price(c.id, b.line ->> 'item', v.shop),
          'bonus', exists (select 1 from public.resale_prices r where lower(r.item) = lower(b.line ->> 'item') and r.bonus_at = v.shop))
        || case when b.line ? 'crafted' then jsonb_build_object('craftedPrice', public.crafted_price(b.line ->> 'item')) else '{}'::jsonb end order by b.n)
      from jsonb_array_elements(public.character_items_json(c.id)) with ordinality b (line, n)), '[]'::jsonb),
    'operations', coalesce((
      select jsonb_agg(public.shop_operation_json(o.id, p_user) order by o.id desc) from public.shop_operations o where o.visit_id = v.id), '[]'::jsonb))
  from public.shop_visits v join public.characters c on c.id = v.character_id join public.tables t on t.id = v.table_id
  where v.id = p_visit;
$$;

-- Une visite commence quand la fenêtre du magasin s'ouvre : celle d'avant, si sa page a disparu sans la fermer, est finie.
create or replace function public.enter_shop(p_token text, p_table uuid, p_character uuid, p_zone text, p_shop text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_visit uuid;
begin
  perform public.check_shopper(v_user, p_table, p_character);
  if p_zone is distinct from (public.table_json(p_table) ->> 'zone') then
    raise exception 'La table n''est plus dans cette zone.';
  end if;
  if not exists (select 1 from public.shop_items s where s.zone = p_zone and s.shop = p_shop) then
    raise exception 'Magasin inconnu.';
  end if;
  if public.in_fight(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il ira au magasin après.';
  end if;
  -- Une entrée à la fois pour un personnage.
  perform 1 from public.characters where id = p_character for update;
  update public.shop_visits set closed_at = now() where character_id = p_character and user_id = v_user and closed_at is null;
  delete from public.shop_visits v where v.character_id = p_character and v.user_id = v_user and v.closed_at < now() - interval '1 day'
    and not exists (select 1 from public.shop_operations o where o.visit_id = v.id);
  insert into public.shop_visits (table_id, character_id, user_id, zone, shop) values (p_table, p_character, v_user, p_zone, p_shop)
  returning id into v_visit;
  return public.shop_visit_json(v_visit, v_user) || jsonb_build_object('goods', (
    select jsonb_agg(jsonb_build_object('item', s.item, 'price', s.price, 'pokemonId', s.pokemon_id, 'level', s.level) order by s.rank)
    from public.shop_items s where s.zone = p_zone and s.shop = p_shop));
end;
$$;

create or replace function public.read_shop(p_token text, p_visit uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.shop_visits where id = p_visit and user_id = v_user) then
    raise exception 'Visite introuvable.';
  end if;
  return public.shop_visit_json(p_visit, v_user);
end;
$$;

-- Comme en 0021 : tout le panier d'un coup, au total montré. Une ligne vendue dit si elle est « crafted » (exemplaires fabriqués) ; un
-- Pokémon acheté vient avec ses capacités (« moves »), un seul par panier. Un achat ne fait pas descendre un solde sous -5 000 PtdR.
create or replace function public.trade_in_shop(p_token text, p_visit uuid, p_kind text, p_lines jsonb, p_total integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_visit public.shop_visits%rowtype;
  v_name text;
  v_ptdr integer;
  v_line jsonb;
  v_item text;
  v_quantity integer;
  v_crafted boolean;
  v_price integer;
  v_good public.shop_items%rowtype;
  v_pokemon public.shop_items%rowtype;
  v_moves jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_goods jsonb;
  v_total bigint := 0;
  v_first text;
  v_bought uuid;
  v_operation bigint;
begin
  -- Un achat à la fois pour un personnage.
  select coalesce(c.sheet ->> 'name', ''), c.ptdr into v_name, v_ptdr from public.characters c
  where c.id = (select v.character_id from public.shop_visits v where v.id = p_visit) for update;
  select * into v_visit from public.shop_visits where id = p_visit for update;
  if not public.in_shop(p_visit, v_user) then
    raise exception 'Le personnage n''est plus dans ce magasin.';
  end if;
  perform public.check_shopper(v_user, v_visit.table_id, v_visit.character_id);
  if public.in_fight(v_visit.table_id, v_visit.character_id) then
    raise exception 'Ce personnage est en combat : les achats et les ventes attendent la fin du combat.';
  end if;
  if not public.master_online(v_visit.table_id, v_user) then
    raise exception 'Aucun meneur de la table n''est connecté : les achats et les ventes attendent son retour.';
  end if;
  if coalesce(p_kind, '') not in ('purchase', 'sale') or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Panier illisible.';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 500 then
    raise exception 'Un panier compte de 1 à 500 objets différents.';
  end if;
  for v_line in select l from jsonb_array_elements(p_lines) l loop
    v_item := public.item_name(v_line ->> 'item');
    v_crafted := p_kind = 'sale' and coalesce(v_line -> 'crafted', 'false'::jsonb) = 'true'::jsonb;
    if coalesce(v_line ->> 'quantity', '') !~ '^[1-9][0-9]{0,6}$' or (v_line ->> 'quantity')::integer > 1000000 then
      raise exception 'La quantité de « % » est un nombre entier de 1 à 1 000 000.', v_item;
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    if p_kind = 'purchase' then
      select * into v_good from public.shop_items s where s.zone = v_visit.zone and s.shop = v_visit.shop and s.item = v_item;
      if v_good.item is null then
        raise exception 'Ce magasin ne vend pas « % ».', v_item;
      end if;
      v_price := coalesce(v_good.price, (select (t.shop_prices ->> v_item)::integer from public.tables t where t.id = v_visit.table_id));
      if v_price is null then
        raise exception '« % » attend son prix : le meneur le fixe dans ce magasin.', v_item;
      end if;
      if v_good.pokemon_id is not null then
        if v_quantity > 1 or v_pokemon.item is not null then
          raise exception 'Un seul Pokémon par achat.';
        end if;
        v_pokemon := v_good;
        v_moves := v_line -> 'moves';
      end if;
    else
      v_price := case when v_crafted then public.crafted_price(v_item) else public.resale_price(v_visit.character_id, v_item, v_visit.shop) end;
      if v_price is null then
        raise exception '« % » ne se revend pas.', v_item;
      end if;
    end if;
    v_lines := v_lines || (jsonb_build_object('item', v_item, 'quantity', v_quantity, 'price', v_price)
      || case when v_crafted then jsonb_build_object('crafted', true) else '{}'::jsonb end
      || case when v_good.pokemon_id is not null then jsonb_build_object('level', coalesce(v_good.level, 1)) else '{}'::jsonb end);
    v_total := v_total + v_price::bigint * v_quantity;
  end loop;
  if v_total is distinct from p_total::bigint then
    raise exception 'Les prix ont changé : rouvrez le magasin.';
  end if;
  if p_kind = 'purchase' and v_ptdr - v_total < -5000 then
    raise exception 'Un achat ne fait pas descendre le solde sous −5 000 PtdR.';
  end if;
  v_goods := (select jsonb_agg(l - 'price' order by n) from jsonb_array_elements(v_lines) with ordinality a (l, n));
  perform public.add_restore_point(v_visit.table_id, p_kind, jsonb_build_object('characterName', v_name, 'zone', v_visit.zone, 'shop', v_visit.shop,
    'lines', v_goods, 'total', v_total));
  perform public.bag_move(v_visit.character_id, l ->> 'item', (l ->> 'quantity')::integer * case p_kind when 'purchase' then 1 else -1 end,
    case when l ? 'crafted' then (l ->> 'quantity')::integer else 0 end)
  from jsonb_array_elements(v_lines) l where not l ? 'level';
  if v_pokemon.item is not null then
    if not exists (select 1 from public.character_pokedex d
        where d.character_id = v_visit.character_id and d.pokemon_id = v_pokemon.pokemon_id and d.owned) then
      v_first := v_pokemon.pokemon_id;
    end if;
    v_bought := public.give_pokemon(v_visit.character_id, v_pokemon.pokemon_id, coalesce(v_pokemon.level, 1), v_moves);
  end if;
  insert into public.shop_operations (table_id, character_id, visit_id, author_id, zone, shop, kind, lines, total, bought_pokemon, first_owned)
  values (v_visit.table_id, v_visit.character_id, v_visit.id, v_user, v_visit.zone, v_visit.shop, p_kind, v_lines, v_total, v_bought, v_first)
  returning id into v_operation;
  perform public.note_trade(v_operation, v_user, p_kind);
  if v_bought is not null then
    perform public.pokedex_rewards(v_user, v_visit.character_id, v_visit.table_id);
  end if;
  return public.shop_visit_json(v_visit.id, v_user);
end;
$$;

-- Comme en 0021. Un achat annulé reprend des exemplaires qui n'ont pas été fabriqués, et le Pokémon acheté s'il est encore à ce
-- personnage ; une vente annulée rend les siens comme ils étaient.
create or replace function public.cancel_shop_operation(p_token text, p_operation bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_operation public.shop_operations%rowtype;
  v_missing record;
  v_pokemon public.character_pokemon%rowtype;
begin
  select o.* into v_operation from public.shop_operations o
  where o.id = p_operation and exists (select 1 from public.table_memberships m where m.table_id = o.table_id and m.user_id = v_user)
  for update;
  if v_operation.id is null then
    raise exception 'Achat ou vente introuvable.';
  end if;
  if v_operation.cancelled_at is not null then
    raise exception 'C''est déjà annulé.';
  end if;
  if not (public.shop_operation_json(p_operation, v_user) -> 'cancellable')::boolean then
    raise exception 'Une fois sorti du magasin, seul un meneur de la table annule un achat ou une vente.';
  end if;
  perform 1 from public.characters where id = v_operation.character_id for update;
  if v_operation.kind = 'purchase' then
    select l ->> 'item' as item, coalesce(i.crafted, 0) as crafted into v_missing
    from jsonb_array_elements(v_operation.lines) with ordinality a (l, n)
    left join public.character_items i on i.character_id = v_operation.character_id and i.item = l ->> 'item'
    where not l ? 'level' and coalesce(i.quantity - i.crafted, 0) < (l ->> 'quantity')::integer
    order by n limit 1;
    if v_missing.crafted > 0 then
      raise exception 'Sans compter ceux qui ont été fabriqués, « % » n''est plus dans le sac en nombre suffisant : cet achat ne s''annule plus.', v_missing.item;
    elsif v_missing.item is not null then
      raise exception '« % » n''est plus dans le sac en nombre suffisant : cet achat ne s''annule plus.', v_missing.item;
    end if;
  end if;
  if v_operation.bought_pokemon is not null then
    select * into v_pokemon from public.character_pokemon where id = v_operation.bought_pokemon and character_id = v_operation.character_id for update;
    if v_pokemon.id is null then
      raise exception 'Le Pokémon acheté n''est plus avec ce personnage : cet achat ne s''annule plus.';
    end if;
    if public.in_fight(v_operation.table_id, v_operation.character_id) then
      raise exception 'Ce personnage est en combat : l''achat de ce Pokémon s''annule après.';
    end if;
    if nullif(public.item_name(v_pokemon.held_item), '') is not null then
      perform public.bag_add(v_operation.character_id, public.item_name(v_pokemon.held_item), 1);
    end if;
    delete from public.character_pokemon where id = v_pokemon.id;
    update public.character_pokedex d set owned = false
    where d.character_id = v_operation.character_id and d.pokemon_id = v_operation.first_owned
      and not exists (select 1 from public.character_pokemon cp where cp.character_id = d.character_id and cp.form_id = d.pokemon_id);
    delete from public.character_pokedex where character_id = v_operation.character_id and pokemon_id = v_operation.first_owned
      and not (seen or owned or shiny or wanted);
  end if;
  perform public.bag_move(v_operation.character_id, l ->> 'item', (l ->> 'quantity')::integer * case v_operation.kind when 'purchase' then -1 else 1 end,
    case when l ? 'crafted' then (l ->> 'quantity')::integer else 0 end)
  from jsonb_array_elements(v_operation.lines) l where not l ? 'level';
  update public.shop_operations set cancelled_at = now(), cancelled_by = v_user, cancel_reason = 'cancel' where id = p_operation;
  perform public.note_trade(p_operation, v_user, v_operation.kind || '_cancelled');
  return public.shop_operation_json(p_operation, v_user);
end;
$$;

-- Comme en 0021, avec les personnages de la table en combat, qui n'entrent pas dans les magasins.
create or replace function public.table_shopping(p_token text, p_table uuid)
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
  return jsonb_build_object('masterOnline', public.master_online(p_table, v_user), 'operations', coalesce((
    select jsonb_agg(public.shop_operation_json(o.id, v_user) order by o.id desc)
    from (select s.id from public.shop_operations s join public.characters c on c.id = s.character_id
      where s.table_id = p_table and (v_master or c.user_id = v_user) order by s.id desc limit 100) o), '[]'::jsonb),
    'fighting', coalesce((
    select jsonb_agg(distinct f.id) from public.table_battles b cross join unnest(b.characters) f (id)
    where b.table_id = p_table and not b.closed and b.ended_at is null), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. Ce que laissent les Pokémon sauvages

-- Sans la ligne « CT (diverses) » : les autres objets gardent leur nombre de faces, sur un dé qui en a moins.
with faces as (delete from public.zone_drops returning zone, first, last, item)
insert into public.zone_drops (zone, first, last, item)
select zone, sum(last - first + 1) over dice - (last - first), sum(last - first + 1) over dice, item
from faces where item <> 'CT (diverses)'
window dice as (partition by zone order by first);

-- Un jet du dé de la zone pour ce personnage, deux avec le titre Dénicheur, qui garde l'objet le plus rare (celui qui a le moins de
-- faces). Un objet unique qu'il a déjà n'est pas sur son dé. Null : la zone n'a pas d'objets.
create or replace function public.draw_drop(p_zone text, p_character uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_rolls integer := case when exists (select 1 from public.characters where id = p_character and title = 'Dénicheur') then 2 else 1 end;
  v_item text;
begin
  with faces as materialized (
    select d.item, d.last - d.first + 1 as share, sum(d.last - d.first + 1) over (order by d.first) as upto
    from public.zone_drops d
    where d.zone = p_zone and not (public.item_is_unique(p_character, d.item)
      and exists (select 1 from public.character_items i where i.character_id = p_character and i.item = d.item))
  ), rolls as materialized (
    select n, floor(random() * (select max(upto) from faces))::integer + 1 as roll from generate_series(1, v_rolls) n
  )
  select f.item into v_item from rolls r join faces f on r.roll > f.upto - f.share and r.roll <= f.upto
  order by f.share, r.n limit 1;
  return v_item;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 7. Droits

revoke all on function public.bag_move(uuid, text, integer, integer), public.bag_add(uuid, text, integer), public.character_items_json(uuid),
  public.craft_item(text, uuid, uuid, text, integer), public.give_item(text, uuid, uuid, text, integer, uuid), public.table_snapshot(uuid),
  public.restore_table(text, bigint), public.resale_price(uuid, text, text), public.crafted_price(text), public.in_fight(uuid, uuid),
  public.in_shop(uuid, uuid), public.set_shop_price(text, uuid, text, integer), public.give_pokemon(uuid, text, integer, jsonb),
  public.shop_visit_json(uuid, uuid), public.enter_shop(text, uuid, uuid, text, text), public.read_shop(text, uuid),
  public.trade_in_shop(text, uuid, text, jsonb, integer), public.cancel_shop_operation(text, bigint), public.table_shopping(text, uuid),
  public.draw_drop(text, uuid)
  from public, anon, authenticated;
grant execute on function public.craft_item(text, uuid, uuid, text, integer), public.give_item(text, uuid, uuid, text, integer, uuid),
  public.restore_table(text, bigint), public.set_shop_price(text, uuid, text, integer), public.enter_shop(text, uuid, uuid, text, text),
  public.read_shop(text, uuid), public.trade_in_shop(text, uuid, text, jsonb, integer), public.cancel_shop_operation(text, bigint),
  public.table_shopping(text, uuid)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
