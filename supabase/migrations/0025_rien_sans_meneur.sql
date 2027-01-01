-- 0025 (01/01/2027) : sans meneur connecté, un joueur ne change rien à son personnage. Peut être rejoué sans erreur. À coller après
-- la 0024.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. sans meneur connecté à une table de son personnage, un joueur ne peut plus faire tenir, utiliser, donner ni fabriquer un objet,
--      relâcher un Pokémon, le faire monter de niveau, évoluer, changer de forme ou de capacités, ni camper ou troquer ;
--   2. il garde l'ordre de son équipe et de son PC, les surnoms, les textes de sa fiche et ses dés ;
--   3. rien ne change pour les meneurs, ni pour leurs PNJ ;
--   4. un meneur compte comme connecté dès qu'il se connecte, sans attendre que sa page lise le journal.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. La présence d'un meneur

alter table public.sessions alter column seen_at set default now();

-- Refuse ce qu'un joueur fait sans meneur connecté : un meneur de la table d'où il agit ; de n'importe laquelle de celles du
-- personnage, depuis sa fiche. Un personnage en cours de création n'attend personne.
create or replace function public.check_presence(p_user uuid, p_table uuid, p_character uuid)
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

-- ---------------------------------------------------------------------------------------------------------
-- 2. Ce qui l'attend

-- Comme en 0011.
create or replace function public.hold_item(p_token text, p_table uuid, p_pokemon uuid, p_item text, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := nullif(public.item_name(p_item), '');
  v_character uuid;
  v_owner uuid;
  v_held text;
  v_sealed boolean;
begin
  select cp.character_id, c.user_id, nullif(public.item_name(cp.held_item), ''), cp.sealed into v_character, v_owner, v_held, v_sealed
  from public.character_pokemon cp join public.characters c on c.id = cp.character_id
  where cp.id = p_pokemon and not c.draft
  for update of cp;
  if v_character is null then
    raise exception 'Pokémon introuvable.';
  end if;
  if v_owner <> v_user and not (p_table is not null and public.masters_character(v_user, p_table, v_character)) then
    raise exception 'Seul son dresseur, ou un meneur d''une table où il joue, fait tenir un objet à un Pokémon.';
  end if;
  perform public.check_presence(v_user, p_table, v_character);
  if v_sealed then
    raise exception 'Ce Pokémon est dans une Ball fermée.';
  end if;
  if v_item is null and v_held is null then
    return public.pokemon_json(p_pokemon);
  end if;
  if v_item is not null then
    perform public.bag_add(v_character, v_item, -1);
  end if;
  if v_held is not null then
    perform public.bag_add(v_character, v_held, 1);
  end if;
  update public.character_pokemon set held_item = v_item where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_character;
  perform public.log_character_event(v_user, v_character, p_table, 'item', jsonb_build_object(
    'action', case when v_item is null then 'take' else 'hold' end, 'item', coalesce(v_item, v_held),
    'pokemon', public.event_label(to_jsonb(coalesce(p_label, '')))));
  return public.pokemon_json(p_pokemon);
end;
$$;

-- Comme en 0016.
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
  v_known boolean := v_item in ('Potion', 'Super Potion', 'Lait Meumeu', 'Hyper Potion', 'Baie Oran', 'Baie Sitrus',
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
  perform public.check_presence(v_user, p_table, p_character);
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
    when 'Baie Oran' then 11 + floor(random() * 5)::integer when 'Baie Sitrus' then 26 + floor(random() * 10)::integer end;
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

-- Comme en 0023.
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
  perform public.check_presence(v_user, p_table, p_character);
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

-- Comme en 0023.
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
  perform public.check_presence(v_user, p_table, p_character);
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

-- Comme en 0011.
create or replace function public.release_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character uuid;
  v_held text;
  v_label text := public.event_label(to_jsonb(coalesce(p_label, '')));
begin
  select cp.character_id, nullif(public.item_name(cp.held_item), '') into v_character, v_held
  from public.character_pokemon cp join public.characters c on c.id = cp.character_id
  where cp.id = p_pokemon and c.user_id = v_user and not c.draft;
  if v_character is null then
    raise exception 'Seul son dresseur relâche un Pokémon.';
  end if;
  perform public.check_presence(v_user, p_table, v_character);
  perform public.add_restore_point(t, 'release', jsonb_build_object(
    'characterName', coalesce((select sheet ->> 'name' from public.characters where id = v_character), ''), 'pokemon', v_label))
  from public.character_tables(v_character) t;
  if v_held is not null then
    perform public.bag_add(v_character, v_held, 1);
  end if;
  delete from public.character_pokemon where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_character;
  perform public.log_character_event(v_user, v_character, p_table, 'release', jsonb_build_object('pokemon', v_label));
  return public.character_json(v_character);
end;
$$;

-- Comme en 0015.
create or replace function public.level_up_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_pokemon public.character_pokemon%rowtype;
  v_owner uuid;
  v_master boolean;
begin
  select * into v_pokemon from public.character_pokemon where id = p_pokemon;
  if v_pokemon.id is null then
    raise exception 'Pokémon introuvable.';
  end if;
  select user_id into v_owner from public.characters where id = v_pokemon.character_id and not draft;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  v_master := public.masters_any_table_of(v_user, v_pokemon.character_id);
  if v_owner <> v_user and not v_master then
    raise exception 'Seul son joueur, ou un meneur d''une de ses tables, fait monter un Pokémon de niveau.';
  end if;
  perform public.check_presence(v_user, p_table, v_pokemon.character_id);
  if not v_master and exists (
      select 1 from public.table_characters tc
      join public.table_memberships m on m.table_id = tc.table_id and m.user_id = v_owner
      where tc.character_id = v_pokemon.character_id and not m.team_level_up) then
    raise exception 'Un meneur de votre table a désactivé la montée de niveau par le joueur.';
  end if;
  if v_pokemon.slot is null then
    raise exception 'Seul un Pokémon de l''équipe monte de niveau.';
  end if;
  if v_pokemon.level >= 1000 then
    raise exception 'Ce Pokémon est déjà au niveau 1000.';
  end if;
  update public.character_pokemon set level = v_pokemon.level + 1,
    hp = public.hp_at_level(v_pokemon.hp, v_pokemon.form_id, v_pokemon.level, v_pokemon.level + 1)
  where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_pokemon.character_id;
  perform public.log_character_event(v_user, v_pokemon.character_id, p_table, 'level_up', jsonb_build_object(
    'pokemon', jsonb_build_array(jsonb_build_object('id', p_pokemon,
      'label', coalesce(nullif(public.event_label(to_jsonb(coalesce(p_label, ''))), ''), nullif(v_pokemon.nickname, ''), v_pokemon.form_id),
      'level', v_pokemon.level + 1)),
    'delta', 1, 'single', true));
  return public.pokemon_json(p_pokemon);
end;
$$;

-- Comme en 0010.
create or replace function public.level_up_team(p_token text, p_table uuid, p_character uuid, p_delta integer, p_labels jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
  v_master boolean;
  v_labels jsonb := case when jsonb_typeof(p_labels) = 'object' then p_labels else '{}'::jsonb end;
  v_pokemon record;
  v_level integer;
  v_done jsonb := '[]'::jsonb;
begin
  if p_delta is null or p_delta not in (1, -1) then
    raise exception 'Le niveau change d''un seul cran à la fois.';
  end if;
  select user_id into v_owner from public.characters where id = p_character and not draft;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  v_master := public.masters_any_table_of(v_user, p_character);
  if v_owner <> v_user and not v_master then
    raise exception 'Seul son joueur, ou un meneur d''une de ses tables, fait monter son équipe de niveau.';
  end if;
  perform public.check_presence(v_user, p_table, p_character);
  if p_delta = -1 and not v_master then
    raise exception 'Seul un meneur d''une de ses tables fait redescendre une équipe de niveau.';
  end if;
  if not v_master and exists (
      select 1 from public.table_characters tc
      join public.table_memberships m on m.table_id = tc.table_id and m.user_id = v_owner
      where tc.character_id = p_character and not m.team_level_up) then
    raise exception 'Un meneur de votre table a désactivé la montée de niveau de toute l''équipe.';
  end if;
  for v_pokemon in
    select cp.id, cp.level, cp.hp, cp.nickname, cp.form_id
    from public.character_pokemon cp
    where cp.character_id = p_character and cp.slot is not null and cp.level + p_delta between 1 and 1000
    order by cp.slot
  loop
    v_level := v_pokemon.level + p_delta;
    update public.character_pokemon set
      level = v_level, hp = public.hp_at_level(v_pokemon.hp, v_pokemon.form_id, v_pokemon.level, v_level)
    where id = v_pokemon.id;
    v_done := v_done || jsonb_build_array(jsonb_build_object(
      'id', v_pokemon.id,
      'label', coalesce(nullif(public.event_label(v_labels -> v_pokemon.id::text), ''), nullif(v_pokemon.nickname, ''), v_pokemon.form_id),
      'level', v_level));
  end loop;
  if jsonb_array_length(v_done) = 0 then
    raise exception 'Aucun Pokémon de l''équipe ne peut changer de niveau.';
  end if;
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'level_up',
    jsonb_build_object('pokemon', v_done, 'delta', p_delta));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0013.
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

-- Comme en 0010.
create or replace function public.change_pokemon_form(p_token text, p_table uuid, p_pokemon uuid, p_form_id text, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_pokemon public.character_pokemon%rowtype;
  v_owner uuid;
begin
  select cp.* into v_pokemon from public.character_pokemon cp where cp.id = p_pokemon;
  if v_pokemon.id is null then
    raise exception 'Pokémon introuvable.';
  end if;
  select user_id into v_owner from public.characters where id = v_pokemon.character_id;
  if v_owner <> v_user and not (p_table is not null and public.masters_character(v_user, p_table, v_pokemon.character_id)) then
    raise exception 'Seul le dresseur de ce Pokémon, ou un meneur d''une table où il joue, change sa forme.';
  end if;
  perform public.check_presence(v_user, p_table, v_pokemon.character_id);
  if v_pokemon.form_id !~ '^U479[A-Z]?$' or coalesce(p_form_id, '') !~ '^U479[A-Z]?$' then
    raise exception 'Ce Pokémon ne change pas de forme ainsi.';
  end if;
  update public.character_pokemon set
    form_moves = form_moves || jsonb_build_object(form_id, to_jsonb(moves)),
    form_id = p_form_id,
    moves = case when form_moves ? p_form_id then public.character_moves(form_moves -> p_form_id, 4)
      else public.character_moves(p_moves, 4) end
  where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_pokemon.character_id;
  return public.pokemon_json(p_pokemon);
end;
$$;

-- Comme en 0015.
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
  perform public.check_presence(v_user, p_table, p_character);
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

-- Comme en 0016.
create or replace function public.barter(p_token text, p_encounter uuid, p_character uuid, p_item text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_character public.characters%rowtype;
  v_digger boolean;
  v_common constant text[] := array['Baie Oran', 'Baie Fraive', 'Baie Ceriz', 'Petit Champignon'];
  v_unique constant text[] := array['Baie Sitrus', 'Baie Prine', 'Double Extra', 'Esquive Extra', 'Épice bonus'];
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  if v_encounter.form_id !~ '^(U|0)6(59|60)([^0-9]|$)' then
    raise exception 'Seuls Sapereau et Excavarenne proposent un troc.';
  end if;
  v_digger := v_encounter.form_id ~ '^(U|0)660';
  select * into v_character from public.characters where id = p_character and not draft;
  if v_character.id is null or not exists (select 1 from public.character_tables(p_character) t where t = v_encounter.table_id) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_character.user_id <> v_user and not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul son joueur, ou un meneur de la table, fait le troc d''un personnage.';
  end if;
  perform public.check_presence(v_user, v_encounter.table_id, p_character);
  if p_item is null or not (p_item = any(v_common) or (v_digger and p_item = any(v_unique))) then
    raise exception 'Ce Pokémon ne propose pas « % ».', coalesce(p_item, '');
  end if;
  if p_item = any(v_unique) and p_item = any(v_encounter.bartered) then
    raise exception 'Ce Pokémon a déjà donné son « % ».', p_item;
  end if;
  if not exists (select 1 from public.character_items where character_id = p_character and item = 'Baie Nanab') then
    raise exception 'Il faut une Baie Nanab dans le sac pour ce troc.';
  end if;
  perform public.bag_add(p_character, 'Baie Nanab', -1);
  perform public.bag_add(p_character, p_item, 1);
  update public.table_encounters set bartered = bartered || p_item where id = p_encounter;
  update public.characters set updated_at = now() where id = p_character;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (v_encounter.table_id, v_user, p_character, 'encounter', jsonb_build_object('action', 'barter',
    'characterName', coalesce(v_character.sheet ->> 'name', ''), 'formId', v_encounter.form_id, 'item', p_item));
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- Comme en 0007. Le surnom se change toujours ; les capacités, quand un meneur est connecté.
create or replace function public.update_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_character uuid;
  v_owner uuid;
  v_master boolean;
begin
  select cp.character_id, c.user_id into v_character, v_owner
  from public.character_pokemon cp join public.characters c on c.id = cp.character_id
  where cp.id = p_pokemon;
  if v_character is null then
    raise exception 'Pokémon introuvable.';
  end if;
  v_master := p_table is not null and public.masters_character(v_user, p_table, v_character);
  if not v_master and v_owner <> v_user then
    raise exception 'Seul le dresseur de ce Pokémon, ou un meneur d''une table où il joue, peut le changer.';
  end if;
  if v_changes ? 'moves' and public.character_moves(v_changes -> 'moves', 4) is distinct from (select moves from public.character_pokemon where id = p_pokemon) then
    perform public.check_presence(v_user, p_table, v_character);
  end if;
  if not v_master and (v_changes - 'nickname' - 'moves') <> '{}'::jsonb then
    raise exception 'Seul un meneur de la table change le niveau, les PV, le statut, le sexe ou la chromaticité d''un Pokémon.';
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
  update public.character_pokemon set
    nickname = case when v_changes ? 'nickname' then public.character_text(v_changes -> 'nickname', 30) else nickname end,
    moves = case when v_changes ? 'moves' then public.character_moves(v_changes -> 'moves', 4) else moves end,
    level = case when v_changes ? 'level' then (v_changes ->> 'level')::integer else level end,
    hp = case when v_changes ? 'hp' then (v_changes ->> 'hp')::integer else hp end,
    status = case when v_changes ? 'status' then nullif(public.character_text(v_changes -> 'status', 30), '') else status end,
    sex = case when v_changes ? 'sex' then case when v_changes ->> 'sex' in ('m', 'f') then v_changes ->> 'sex' end else sex end,
    shiny = case when v_changes ? 'shiny' then coalesce(v_changes -> 'shiny' = 'true'::jsonb, false) else shiny end
  where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_character;
  return public.pokemon_json(p_pokemon);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Droits : les autres fonctions gardent les leurs.

revoke all on function public.check_presence(uuid, uuid, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
