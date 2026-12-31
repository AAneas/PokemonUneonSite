-- 0023 (31/12/2026) : ce que vaut un objet fabriqué, et Motisma. Peut être rejoué sans erreur. À coller après la 0022.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un objet fabriqué se revend au prix des objets qui ont servi à le faire, jamais plus que le prix de l'objet : chaque
--      exemplaire garde sa valeur (avant : la recette la moins chère, quels que soient les ingrédients) ;
--   2. le Motisma de Uneon se vend 10 000 PtdR et sa version chromatique 50 000, autant qu'on en veut par achat ; le meneur
--      n'a plus à en fixer le prix.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. La valeur des objets fabriqués

-- Les exemplaires fabriqués, par valeur : {"100": 3, "200": 1}. Leur total est « crafted ».
alter table public.character_items add column if not exists crafted_values jsonb not null default '{}'::jsonb;

-- Combien d'exemplaires dans une telle liste.
create or replace function public.made_count(p_made jsonb)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(sum(value::integer), 0)::integer from jsonb_each_text(coalesce(p_made, '{}'::jsonb));
$$;

-- Les exemplaires fabriqués que garde un sac ou un point de restauration ; ceux d'avant la 0023 valent la recette la moins chère.
create or replace function public.made_of(p_item text, p_crafted integer, p_made jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when coalesce(p_crafted, 0) <= 0 then '{}'::jsonb
    when jsonb_typeof(p_made) = 'object' and public.made_count(p_made) = p_crafted then p_made
    else jsonb_build_object(coalesce(public.crafted_price(p_item), 1)::text, p_crafted) end;
$$;
update public.character_items set crafted_values = public.made_of(item, crafted, crafted_values)
where crafted_values is distinct from public.made_of(item, crafted, crafted_values);

-- Met « p_delta » exemplaires d'un objet dans un sac, dont les fabriqués « p_made » (par valeur), ou les en retire si c'est négatif :
-- alors, sans « p_made », les fabriqués partent les premiers, du moins cher au plus cher. Rend les fabriqués mis ou retirés.
drop function if exists public.bag_move(uuid, text, integer, integer);
create or replace function public.move_in_bag(p_character uuid, p_item text, p_delta integer, p_made jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.character_items%rowtype;
  v_made jsonb := coalesce(p_made, '{}'::jsonb);
  v_crafted integer;
  v_left jsonb;
begin
  if p_delta > 0 then
    v_crafted := public.made_count(v_made);
    if public.item_is_unique(p_character, p_item) and (p_delta > 1
        or exists (select 1 from public.character_items where character_id = p_character and item = p_item)) then
      raise exception '« % » est unique : un sac n''en garde qu''un.', p_item;
    end if;
    if exists (select 1 from public.character_items
        where character_id = p_character and item = p_item and quantity > 1000000000 - p_delta) then
      raise exception 'Un sac garde au plus un milliard d''exemplaires d''un objet.';
    end if;
    insert into public.character_items as i (character_id, item, quantity, crafted, crafted_values)
    values (p_character, p_item, p_delta, v_crafted, v_made)
    on conflict (character_id, item) do update set quantity = i.quantity + excluded.quantity, crafted = i.crafted + excluded.crafted,
      crafted_values = (
        select coalesce(jsonb_object_agg(m.key, m.many), '{}'::jsonb)
        from (select e.key, sum(e.value::integer) as many
          from (select * from jsonb_each_text(i.crafted_values) union all select * from jsonb_each_text(excluded.crafted_values)) e
          group by e.key) m);
  elsif p_delta < 0 then
    select * into v_line from public.character_items where character_id = p_character and item = p_item for update;
    if p_made is null and v_line.crafted > 0 then
      select coalesce(jsonb_object_agg(t.key, t.taken), '{}'::jsonb) into v_made
      from (select e.key, least(e.value::bigint, -p_delta - coalesce(sum(e.value::bigint) over (order by e.key::integer
          rows between unbounded preceding and 1 preceding), 0)) as taken
        from jsonb_each_text(v_line.crafted_values) e) t
      where t.taken > 0;
    end if;
    v_crafted := public.made_count(v_made);
    if v_line.item is null or v_line.quantity - v_line.crafted < -p_delta - v_crafted
        or exists (select 1 from jsonb_each_text(v_made) m where coalesce((v_line.crafted_values ->> m.key)::integer, 0) < m.value::integer) then
      raise exception 'Il n''y a pas assez de « % » dans le sac.', p_item;
    end if;
    if v_line.quantity = -p_delta then
      delete from public.character_items where character_id = p_character and item = p_item;
    else
      select coalesce(jsonb_object_agg(e.key, e.value::integer - coalesce((v_made ->> e.key)::integer, 0)), '{}'::jsonb) into v_left
      from jsonb_each_text(v_line.crafted_values) e where e.value::integer > coalesce((v_made ->> e.key)::integer, 0);
      update public.character_items set quantity = quantity + p_delta, crafted = crafted - v_crafted, crafted_values = v_left
      where character_id = p_character and item = p_item;
    end if;
  end if;
  return v_made;
end;
$$;

-- Comme en 0022 : un objet donné, trouvé ou utilisé ; ce qui part est d'abord ce qui a été fabriqué.
create or replace function public.bag_add(p_character uuid, p_item text, p_delta integer)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.move_in_bag(p_character, p_item, p_delta, null);
$$;

-- Le prix d'un objet acheté : celui de la liste, à défaut celui des magasins (les leurres, uniques, ne se revendent pas).
create or replace function public.item_price(p_item text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select r.price from public.resale_prices r where lower(r.item) = lower(p_item)),
    (select min(s.price) from public.shop_items s where s.pokemon_id is null and lower(s.item) = lower(p_item)));
$$;

-- Comme en 0022 ; l'objet fabriqué vaut ce que valaient ceux qui ont servi (un ingrédient fabriqué : sa propre valeur), jamais plus
-- que son prix.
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
  v_made jsonb;
  v_cost bigint := 0;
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
    v_made := public.move_in_bag(p_character, v_item, -v_ingredient.quantity, null);
    -- Null : un ingrédient sans prix ; l'objet vaut alors le sien.
    v_cost := v_cost + (select coalesce(sum(m.key::bigint * m.value::bigint), 0) from jsonb_each_text(v_made) m)
      + case when v_ingredient.quantity > public.made_count(v_made)
        then (v_ingredient.quantity - public.made_count(v_made))::bigint * public.item_price(v_item) else 0 end;
    v_used := v_used || jsonb_build_object('item', v_item, 'quantity', v_ingredient.quantity);
  end loop;
  perform public.move_in_bag(p_character, v_result, 1, jsonb_build_object(coalesce(least(v_cost, public.item_price(v_result)), 1)::text, 1));
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'item',
    jsonb_build_object('action', 'craft', 'item', v_result, 'quantity', 1, 'ingredients', v_used));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0022 : les exemplaires fabriqués partent les premiers, et gardent leur valeur chez l'autre.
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
  v_made jsonb;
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
  v_made := public.move_in_bag(p_character, v_item, -p_quantity, null);
  perform public.move_in_bag(p_to, v_item, p_quantity, v_made);
  update public.characters set updated_at = now() where id in (p_character, p_to);
  perform public.log_character_event(v_user, p_character, p_table, 'item', jsonb_build_object(
    'action', 'give', 'item', v_item, 'quantity', p_quantity, 'toName', v_to_name));
  return public.character_items_json(p_character);
end;
$$;

-- Comme en 0022, avec la valeur des objets fabriqués.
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

-- Comme en 0022, avec la valeur des objets fabriqués.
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
-- 2. Motisma, et sa version chromatique cinq fois plus chère

alter table public.shop_items add column if not exists shiny boolean not null default false;
update public.shop_items set price = 10000 where item = 'Motisma' and pokemon_id = 'U479';
insert into public.shop_items (zone, shop, rank, item, price, pokemon_id, level, shiny)
select s.zone, s.shop, (select max(o.rank) + 1 from public.shop_items o where o.zone = s.zone and o.shop = s.shop),
  'Motisma chromatique', 50000, s.pokemon_id, s.level, true
from public.shop_items s where s.item = 'Motisma' and s.pokemon_id = 'U479'
on conflict (zone, shop, item) do nothing;

-- Les Pokémon qu'un achat a donnés (« pokemon »), et les formes que le personnage n'avait jamais eues (« owned »), ou jamais
-- chromatiques (« shiny ») : de quoi annuler l'achat. Remplace « bought_pokemon » et « first_owned », d'un seul Pokémon.
alter table public.shop_operations add column if not exists bought jsonb;
update public.shop_operations set bought = jsonb_build_object('pokemon', jsonb_build_array(bought_pokemon),
  'owned', case when first_owned is null then '[]'::jsonb else jsonb_build_array(first_owned) end, 'shiny', '[]'::jsonb)
where bought_pokemon is not null and bought is null;

-- Comme en 0022, chromatique ou non.
drop function if exists public.give_pokemon(uuid, text, integer, jsonb);
create or replace function public.give_pokemon(p_character uuid, p_form text, p_level integer, p_moves jsonb, p_shiny boolean)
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
  select c.id, p_form, '', case when random() < 0.5 then 'm' else 'f' end, p_level, p_shiny, public.character_moves(p_moves, 4), v_slot, false, '',
    v_slot is null and not c.capstick
  from public.characters c where c.id = p_character
  returning id into v_id;
  return v_id;
end;
$$;

-- Comme en 0022, avec la valeur des objets fabriqués, sans prix fixé par le meneur.
create or replace function public.shop_visit_json(p_visit uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', v.id, 'tableId', v.table_id, 'characterId', v.character_id, 'characterName', coalesce(c.sheet ->> 'name', ''),
    'zone', v.zone, 'shop', v.shop, 'open', public.in_shop(v.id, p_user), 'fighting', public.in_fight(v.table_id, c.id), 'ptdr', c.ptdr,
    'masterOnline', public.master_online(v.table_id, p_user),
    'bag', coalesce((
      select jsonb_agg(b.line || jsonb_build_object('unique', public.item_is_unique(c.id, b.line ->> 'item'),
          'price', public.resale_price(c.id, b.line ->> 'item', v.shop),
          'bonus', exists (select 1 from public.resale_prices r where lower(r.item) = lower(b.line ->> 'item') and r.bonus_at = v.shop))
        || case when b.line ? 'crafted' then jsonb_build_object('craftedValues', (
            select i.crafted_values from public.character_items i where i.character_id = c.id and i.item = b.line ->> 'item')) else '{}'::jsonb end order by b.n)
      from jsonb_array_elements(public.character_items_json(c.id)) with ordinality b (line, n)), '[]'::jsonb),
    'operations', coalesce((
      select jsonb_agg(public.shop_operation_json(o.id, p_user) order by o.id desc) from public.shop_operations o where o.visit_id = v.id), '[]'::jsonb))
  from public.shop_visits v join public.characters c on c.id = v.character_id
  where v.id = p_visit;
$$;

-- Comme en 0022, en disant quel Pokémon est chromatique.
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
    select jsonb_agg(jsonb_build_object('item', s.item, 'price', s.price, 'pokemonId', s.pokemon_id, 'level', s.level, 'shiny', s.shiny) order by s.rank)
    from public.shop_items s where s.zone = p_zone and s.shop = p_shop));
end;
$$;

-- Comme en 0022. Une ligne vendue de « crafted » dit la valeur des siens (« price ») ; un achat compte autant de Pokémon qu'on veut,
-- jusqu'à 1 000 par ligne.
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
  v_pokemon jsonb := '[]'::jsonb;
  v_one jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_goods jsonb;
  v_total bigint := 0;
  v_bought jsonb;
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
      v_price := v_good.price;
      if v_price is null then
        raise exception '« % » n''a pas de prix : il ne s''achète pas encore.', v_item;
      end if;
      if v_good.pokemon_id is not null then
        if v_quantity > 1000 then
          raise exception 'Un achat compte au plus 1 000 fois le même Pokémon.';
        end if;
        v_pokemon := v_pokemon || jsonb_build_object('form', v_good.pokemon_id, 'level', coalesce(v_good.level, 1), 'shiny', v_good.shiny,
          'moves', v_line -> 'moves', 'quantity', v_quantity);
      end if;
    else
      v_price := case when v_crafted then case when public.crafted_price(v_item) is not null and v_line ->> 'price' ~ '^[1-9][0-9]{0,8}$'
          then (v_line ->> 'price')::integer end else public.resale_price(v_visit.character_id, v_item, v_visit.shop) end;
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
  perform public.move_in_bag(v_visit.character_id, l ->> 'item', (l ->> 'quantity')::integer * case p_kind when 'purchase' then 1 else -1 end,
    case when l ? 'crafted' then jsonb_build_object(l ->> 'price', (l ->> 'quantity')::integer) else '{}'::jsonb end)
  from jsonb_array_elements(v_lines) l where not l ? 'level';
  if v_pokemon <> '[]'::jsonb then
    select jsonb_build_object('pokemon', '[]'::jsonb,
      'owned', coalesce(jsonb_agg(distinct f.form) filter (where not coalesce(d.owned, false)), '[]'::jsonb),
      'shiny', coalesce(jsonb_agg(distinct f.form) filter (where f.shiny and not coalesce(d.shiny, false)), '[]'::jsonb)) into v_bought
    from (select p ->> 'form' as form, (p ->> 'shiny')::boolean as shiny from jsonb_array_elements(v_pokemon) p) f
    left join public.character_pokedex d on d.character_id = v_visit.character_id and d.pokemon_id = f.form;
    for v_one in select p from jsonb_array_elements(v_pokemon) with ordinality a (p, n) order by n loop
      for i in 1 .. (v_one ->> 'quantity')::integer loop
        v_bought := jsonb_set(v_bought, '{pokemon}', (v_bought -> 'pokemon') || to_jsonb(public.give_pokemon(v_visit.character_id,
          v_one ->> 'form', (v_one ->> 'level')::integer, v_one -> 'moves', (v_one ->> 'shiny')::boolean)));
      end loop;
    end loop;
  end if;
  insert into public.shop_operations (table_id, character_id, visit_id, author_id, zone, shop, kind, lines, total, bought)
  values (v_visit.table_id, v_visit.character_id, v_visit.id, v_user, v_visit.zone, v_visit.shop, p_kind, v_lines, v_total, v_bought)
  returning id into v_operation;
  perform public.note_trade(v_operation, v_user, p_kind);
  if v_bought is not null then
    perform public.pokedex_rewards(v_user, v_visit.character_id, v_visit.table_id);
  end if;
  return public.shop_visit_json(v_visit.id, v_user);
end;
$$;

-- Comme en 0022 ; tous les Pokémon de l'achat doivent être encore à ce personnage.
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
  if v_operation.bought is not null then
    if (select count(*) from public.character_pokemon where character_id = v_operation.character_id
        and id::text in (select jsonb_array_elements_text(v_operation.bought -> 'pokemon'))) < jsonb_array_length(v_operation.bought -> 'pokemon') then
      raise exception 'Un Pokémon acheté n''est plus avec ce personnage : cet achat ne s''annule plus.';
    end if;
    if public.in_fight(v_operation.table_id, v_operation.character_id) then
      raise exception 'Ce personnage est en combat : l''achat de ce Pokémon s''annule après.';
    end if;
    for v_pokemon in select * from public.character_pokemon where character_id = v_operation.character_id
        and id::text in (select jsonb_array_elements_text(v_operation.bought -> 'pokemon')) for update loop
      if nullif(public.item_name(v_pokemon.held_item), '') is not null then
        perform public.bag_add(v_operation.character_id, public.item_name(v_pokemon.held_item), 1);
      end if;
      delete from public.character_pokemon where id = v_pokemon.id;
    end loop;
    update public.character_pokedex d set
      owned = d.owned and (not v_operation.bought -> 'owned' ? d.pokemon_id
        or exists (select 1 from public.character_pokemon cp where cp.character_id = d.character_id and cp.form_id = d.pokemon_id)),
      shiny = d.shiny and (not v_operation.bought -> 'shiny' ? d.pokemon_id
        or exists (select 1 from public.character_pokemon cp where cp.character_id = d.character_id and cp.form_id = d.pokemon_id and cp.shiny))
    where d.character_id = v_operation.character_id and (v_operation.bought -> 'owned' ? d.pokemon_id or v_operation.bought -> 'shiny' ? d.pokemon_id);
    delete from public.character_pokedex where character_id = v_operation.character_id and v_operation.bought -> 'owned' ? pokemon_id
      and not (seen or owned or shiny or wanted);
  end if;
  perform public.move_in_bag(v_operation.character_id, l ->> 'item', (l ->> 'quantity')::integer * case v_operation.kind when 'purchase' then -1 else 1 end,
    case when l ? 'crafted' then jsonb_build_object(l ->> 'price', (l ->> 'quantity')::integer) else '{}'::jsonb end)
  from jsonb_array_elements(v_operation.lines) l where not l ? 'level';
  update public.shop_operations set cancelled_at = now(), cancelled_by = v_user, cancel_reason = 'cancel' where id = p_operation;
  perform public.note_trade(p_operation, v_user, v_operation.kind || '_cancelled');
  return public.shop_operation_json(p_operation, v_user);
end;
$$;

-- Plus aucun prix n'attend le meneur.
drop function if exists public.set_shop_price(text, uuid, text, integer);
alter table public.tables drop column if exists shop_prices;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Droits

revoke all on function public.made_count(jsonb), public.made_of(text, integer, jsonb), public.move_in_bag(uuid, text, integer, jsonb),
  public.bag_add(uuid, text, integer), public.item_price(text), public.craft_item(text, uuid, uuid, text, integer),
  public.give_item(text, uuid, uuid, text, integer, uuid), public.table_snapshot(uuid), public.restore_table(text, bigint),
  public.give_pokemon(uuid, text, integer, jsonb, boolean), public.shop_visit_json(uuid, uuid), public.enter_shop(text, uuid, uuid, text, text),
  public.trade_in_shop(text, uuid, text, jsonb, integer), public.cancel_shop_operation(text, bigint)
  from public, anon, authenticated;
grant execute on function public.craft_item(text, uuid, uuid, text, integer), public.give_item(text, uuid, uuid, text, integer, uuid),
  public.restore_table(text, bigint), public.enter_shop(text, uuid, uuid, text, text), public.trade_in_shop(text, uuid, text, jsonb, integer),
  public.cancel_shop_operation(text, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
