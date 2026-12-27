-- 0014 (27/12/2026) : ce que l'utilisateur a demandé après avoir collé la 0013. Peut être rejoué sans erreur. À
-- coller après la 0013.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. la Clé USB, utilisée sur Silvallié robot, change son type principal (Psy) : tout type sauf Acier (son second
--      type), Divin et Téracristal. Le type choisi est gardé par Pokémon (colonne main_type ; vide : celui du Pokédex),
--      noté au journal ;
--   2. la restauration d'une table garde aussi ce type.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. La colonne

-- Le type principal d'un Pokémon quand il n'est pas celui du Pokédex (Silvallié robot et sa Clé USB) ; vide sinon.
alter table public.character_pokemon add column if not exists main_type text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'character_pokemon_main_type_known') then
    alter table public.character_pokemon add constraint character_pokemon_main_type_known check (main_type is null or main_type in
      ('Normal', 'Feu', 'Eau', 'Électrique', 'Plante', 'Glace', 'Combat', 'Poison', 'Sol', 'Vol', 'Insecte', 'Roche',
       'Spectre', 'Dragon', 'Ténèbres', 'Fée'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les fonctions

-- Comme en 0013, avec le type principal.
create or replace function public.pokemon_json(p_pokemon uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', cp.id, 'formId', cp.form_id, 'nickname', cp.nickname, 'sex', cp.sex, 'level', cp.level,
    'hp', cp.hp, 'status', cp.status, 'shiny', cp.shiny, 'moves', to_jsonb(cp.moves), 'heldItem', cp.held_item,
    'slot', cp.slot, 'starter', cp.starter, 'region', cp.region, 'formMoves', cp.form_moves, 'sealed', cp.sealed,
    'vitamins', cp.vitamins, 'mainType', cp.main_type,
    'createdAt', cp.created_at)
  from public.character_pokemon cp where cp.id = p_pokemon;
$$;

create or replace function public.use_item(p_token text, p_table uuid, p_character uuid, p_item text, p_pokemon uuid, p_label text, p_choice jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := public.item_name(p_item);
  v_choice jsonb := case when jsonb_typeof(p_choice) = 'object' then p_choice else '{}'::jsonb end;
  v_owner uuid;
  v_master boolean;
  v_form text;
  v_level integer;
  v_hp integer;
  v_status text;
  v_moves text[];
  v_vitamins jsonb;
  v_heal integer;
  v_max integer;
  v_after integer;
  v_count integer;
  v_move text;
  v_forget text;
  v_to text;
  v_changes jsonb;
  v_type text;
  v_stat text := case lower(v_item) when 'pv plus' then 'hp' when 'protéine' then 'attack' when 'fer' then 'defense'
    when 'calcium' then 'specialAttack' when 'zinc' then 'specialDefense' when 'carbone' then 'speed' end;
  v_taken integer;
  v_ct boolean := v_item ~ '^CT\s';
  v_known boolean := v_item in ('Potion', 'Super Potion', 'Lait Meumeu', 'Hyper Potion', 'Baie Oran', 'Baie Citrus',
    'Guérison', 'Rappel', 'Rappel Max', 'Cendres Sacrées', 'Baie Fraive', 'Baie Ceriz', 'Baie Prine', 'Super Bonbon');
  -- Les CT, les leurres et les objets rares restent au sac (demande du 27/12/2026).
  v_kept boolean := v_item ~ '^CT\s' or v_item ~* '^Leurre\s' or v_item in ('Smartphone', 'Capstick', 'Bracelet Téra',
    'Bracelet Téra-Méga', 'Tente', 'Atelier Pokéball', 'Canne à Pêche', 'Nectar', 'Cartouche de jeu vidéo', 'Clé USB',
    'Vase Scellé', 'Orbe Platiné', 'Orbe Adamant', 'Orbe Perlé', 'Plaque Légende', 'Gracidée', 'Miroir Sacré', 'Masques');
  v_payload jsonb;
begin
  select user_id into v_owner from public.characters where id = p_character and not draft;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  v_master := p_table is not null and public.masters_character(v_user, p_table, p_character);
  if v_owner <> v_user and not v_master then
    raise exception 'Seul son joueur, ou un meneur d''une table où il joue, utilise les objets d''un personnage.';
  end if;
  if coalesce((select quantity from public.character_items where character_id = p_character and item = v_item), 0) < 1 then
    raise exception 'Il n''y a pas de « % » dans le sac.', v_item;
  end if;
  v_payload := jsonb_build_object('action', 'use', 'item', v_item);
  if p_pokemon is not null then
    select form_id, level, hp, status, moves, vitamins into v_form, v_level, v_hp, v_status, v_moves, v_vitamins
    from public.character_pokemon
    where id = p_pokemon and character_id = p_character and slot is not null and not sealed
    for update;
    if v_form is null then
      raise exception 'Ce Pokémon n''est pas dans l''équipe de ce personnage.';
    end if;
    v_payload := v_payload || jsonb_build_object('pokemon', public.event_label(to_jsonb(coalesce(p_label, ''))));
  elsif (v_known and v_item <> 'Cendres Sacrées') or v_ct or v_stat is not null or v_choice ? 'to'
      or v_item in ('Cartouche de jeu vidéo', 'Clé USB') then
    raise exception 'Choisissez le Pokémon sur qui utiliser « % ».', v_item;
  end if;

  v_heal := case v_item when 'Potion' then 20 when 'Super Potion' then 50 when 'Lait Meumeu' then 100 when 'Hyper Potion' then 200
    when 'Baie Oran' then 11 + floor(random() * 5)::integer when 'Baie Citrus' then 26 + floor(random() * 10)::integer end;
  if v_heal is not null or v_item in ('Guérison', 'Rappel') then
    v_max := public.max_hp(public.form_base_hp(v_form), v_level) + 2 * coalesce((v_vitamins ->> 'hp')::integer, 0);
  end if;

  if v_heal is not null then
    if v_hp = 0 then
      raise exception 'Ce Pokémon est K.O. : il lui faut un Rappel.';
    end if;
    if v_hp is null then
      raise exception 'Ce Pokémon a déjà tous ses PV.';
    end if;
    if v_max is null then
      raise exception 'Les PV max de ce Pokémon ne sont pas connus : un meneur les règle.';
    end if;
    v_after := case when v_hp + v_heal >= v_max then null else v_hp + v_heal end;
    update public.character_pokemon set hp = v_after where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('healed', least(v_heal, v_max - v_hp));
  elsif v_item = 'Guérison' then
    if v_hp = 0 then
      raise exception 'Ce Pokémon est K.O. : il lui faut un Rappel.';
    end if;
    if v_hp is null and v_status is null then
      raise exception 'Ce Pokémon a déjà tous ses PV, sans altération d''état.';
    end if;
    update public.character_pokemon set hp = null, status = null where id = p_pokemon;
    if v_hp is not null and v_max is not null then
      v_payload := v_payload || jsonb_build_object('healed', v_max - v_hp);
    end if;
    if v_status is not null then
      v_payload := v_payload || jsonb_build_object('cured', v_status);
    end if;
  elsif v_item in ('Rappel', 'Rappel Max') then
    if v_hp is distinct from 0 then
      raise exception 'Ce Pokémon n''est pas K.O.';
    end if;
    if v_item = 'Rappel' and v_max is null then
      raise exception 'Les PV max de ce Pokémon ne sont pas connus : un meneur les règle.';
    end if;
    update public.character_pokemon set hp = case when v_item = 'Rappel' then greatest(1, v_max / 2) end where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('revived', 1);
  elsif v_item = 'Cendres Sacrées' then
    update public.character_pokemon set hp = null where character_id = p_character and slot is not null and hp = 0;
    get diagnostics v_count = row_count;
    if v_count = 0 then
      raise exception 'Aucun Pokémon de l''équipe n''est K.O.';
    end if;
    v_payload := v_payload || jsonb_build_object('revived', v_count);
  elsif v_item in ('Baie Fraive', 'Baie Ceriz', 'Baie Prine') then
    if v_status is null
      or (v_item = 'Baie Fraive' and v_status not in ('Poison', 'Poison grave', 'Brûlure'))
      or (v_item = 'Baie Ceriz' and v_status not in ('Sommeil', 'Gel', 'Paralysie')) then
      raise exception '« % » ne soigne pas l''état de ce Pokémon.', v_item;
    end if;
    update public.character_pokemon set status = null where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('cured', v_status);
  elsif v_item = 'Super Bonbon' then
    if v_level >= 1000 then
      raise exception 'Ce Pokémon est au niveau le plus haut.';
    end if;
    update public.character_pokemon set hp = public.hp_at_level(v_hp, v_form, v_level, v_level + 1), level = v_level + 1
    where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('level', v_level + 1);
  elsif v_ct then
    -- Une CT apprend sa capacité ; au-delà de quatre, le joueur en fait oublier une.
    v_move := btrim(substr(v_item, 4));
    if v_move = any (v_moves) then
      raise exception 'Ce Pokémon connaît déjà « % ».', v_move;
    end if;
    if cardinality(v_moves) >= 4 then
      v_forget := v_choice ->> 'forget';
      if v_forget is null or not v_forget = any (v_moves) then
        raise exception 'Choisissez la capacité que ce Pokémon oublie pour apprendre « % ».', v_move;
      end if;
      v_moves := array_replace(v_moves, v_forget, v_move);
      v_payload := v_payload || jsonb_build_object('forgot', public.event_label(to_jsonb(v_forget)));
    else
      v_moves := v_moves || v_move;
    end if;
    update public.character_pokemon set moves = v_moves where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('learned', public.event_label(to_jsonb(v_move)));
  elsif v_stat is not null then
    -- Une vitamine : +2 à la statistique, 10 au plus par statistique ; le PV Plus ajoute aussi 2 PV actuels.
    v_taken := coalesce((v_vitamins ->> v_stat)::integer, 0);
    if v_taken >= 10 then
      raise exception 'Ce Pokémon a déjà pris 10 « % ».', v_item;
    end if;
    update public.character_pokemon set vitamins = vitamins || jsonb_build_object(v_stat, v_taken + 1),
      hp = case when v_stat = 'hp' and hp is not null and hp > 0 then hp + 2 else hp end
    where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('raised', v_stat);
  elsif v_choice ? 'to' then
    -- Une pierre fait évoluer vers une évolution que le Pokédex donne avec elle (celle de l'espèce modifiée pour tout le
    -- site ou par un meneur de la table, qui la remplace), une fois le niveau atteint ; un meneur, librement.
    v_to := v_choice ->> 'to';
    if v_to is null or v_to !~ '^[A-Za-z0-9+-]{1,20}$' then
      raise exception 'Forme inconnue.';
    end if;
    v_changes := public.species_changes_for(p_character, p_table, v_form);
    if not v_master and not (case
        when jsonb_typeof(v_changes -> 'evolutions') = 'array' then exists (
          select 1 from jsonb_array_elements(v_changes -> 'evolutions') e
          where e ->> 'to' = v_to and position(lower(v_item) in lower(coalesce(e ->> 'condition', ''))) > 0
            and (jsonb_typeof(e -> 'level') is distinct from 'number' or (e ->> 'level')::integer <= v_level))
        else exists (
          select 1 from public.allowed_evolutions a
          where a.from_form = v_form and a.to_form = v_to
            and (v_item = any (a.items) or position(lower(v_item) in lower(coalesce(a.condition, ''))) > 0)
            and (a.level is null or a.level <= v_level))
        end) then
      raise exception 'Ce Pokémon n''évolue pas ainsi avec « % ».', v_item;
    end if;
    perform public.add_restore_point(t, 'evolution', jsonb_build_object(
      'characterName', coalesce((select sheet ->> 'name' from public.characters where id = p_character), ''),
      'from', public.event_label(to_jsonb(coalesce(p_label, ''))), 'to', public.event_label(to_jsonb(coalesce(v_choice ->> 'toLabel', v_to)))))
    from public.character_tables(p_character) t;
    update public.character_pokemon set form_id = v_to where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('evolved', public.event_label(to_jsonb(coalesce(v_choice ->> 'toLabel', v_to))));
  elsif v_item = 'Clé USB' and v_form = 'U773R' then
    -- Sur Silvallié robot, la Clé USB change son type principal : tout type sauf Acier (son second type), Divin et
    -- Téracristal (demande du 27/12/2026).
    v_type := v_choice ->> 'type';
    if v_type is null or v_type not in ('Normal', 'Feu', 'Eau', 'Électrique', 'Plante', 'Glace', 'Combat', 'Poison', 'Sol',
        'Vol', 'Psy', 'Insecte', 'Roche', 'Spectre', 'Dragon', 'Ténèbres', 'Fée') then
      raise exception 'Choisissez le type principal que prend Silvallié robot (tout type sauf Acier, Divin et Téracristal).';
    end if;
    update public.character_pokemon set main_type = case when v_type = 'Psy' then null else v_type end where id = p_pokemon;
    v_payload := v_payload || jsonb_build_object('mainType', v_type);
  elsif v_item in ('Cartouche de jeu vidéo', 'Clé USB') then
    -- La Cartouche change la forme de Motisma, la Clé USB celle de Genesect (demande du 27/12/2026). Chaque forme
    -- reprend les capacités qu'elle avait, comme change_pokemon_form (0010).
    if not ((v_item = 'Cartouche de jeu vidéo' and v_form ~ '^U479[A-Z]?$')
        or (v_item = 'Clé USB' and v_form ~ '^U649[A-Z]?$')) then
      raise exception '« % » ne sert pas à ce Pokémon.', v_item;
    end if;
    v_to := v_choice ->> 'form';
    if v_to is not null then
      if v_to = v_form or not ((v_form ~ '^U479[A-Z]?$' and v_to ~ '^U479[A-Z]?$') or (v_form ~ '^U649[A-Z]?$' and v_to ~ '^U649[A-Z]?$')) then
        raise exception 'Ce Pokémon ne prend pas cette forme.';
      end if;
      update public.character_pokemon set
        form_moves = form_moves || jsonb_build_object(form_id, to_jsonb(moves)),
        form_id = v_to,
        moves = case when form_moves ? v_to then public.character_moves(form_moves -> v_to, 4) else moves end
      where id = p_pokemon;
      v_payload := v_payload || jsonb_build_object('form', public.event_label(to_jsonb(coalesce(v_choice ->> 'formLabel', v_to))));
    end if;
  elsif v_item in ('Bracelet Téra', 'Bracelet Téra-Méga') and v_choice ? 'type' then
    -- Le type Téra, parmi ceux des badges du personnage.
    v_type := v_choice ->> 'type';
    if v_type is null or not v_type = any (public.badge_types((select badges from public.characters where id = p_character))) then
      raise exception 'Ce type ne vient d''aucun badge de ce personnage.';
    end if;
    update public.characters set tera_type = v_type where id = p_character;
    v_payload := v_payload || jsonb_build_object('teraType', v_type);
  end if;

  if v_kept then
    v_payload := v_payload || jsonb_build_object('kept', true);
  else
    perform public.bag_add(p_character, v_item, -1);
  end if;
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'item', v_payload);
  return public.character_json(p_character);
end;
$$;

-- Comme en 0013, avec le type principal des Pokémon.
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
      insert into public.character_items (character_id, item, quantity)
      select v_id, i ->> 'item', (i ->> 'quantity')::integer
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
  end loop;

  update public.tables set
    scenario = case when v_snapshot ->> 'scenario' in ('prologue2', 'prologue1', 'campagne') then v_snapshot ->> 'scenario' else scenario end,
    discoveries = coalesce((
      select array_agg(d order by d) from jsonb_array_elements_text(
        case when jsonb_typeof(v_snapshot -> 'discoveries') = 'array' then v_snapshot -> 'discoveries' else '[]'::jsonb end) d
      where d in ('sinnoh', 'S704', 'U328K', 'apres-jeu')), '{}'),
    updated_at = now()
  where id = v_table;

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
-- 3. Droits

revoke all on function public.pokemon_json(uuid) from public, anon, authenticated;

revoke all on function
  public.use_item(text, uuid, uuid, text, uuid, text, jsonb),
  public.restore_table(text, bigint)
  from public, anon, authenticated;

grant execute on function
  public.use_item(text, uuid, uuid, text, uuid, text, jsonb),
  public.restore_table(text, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
