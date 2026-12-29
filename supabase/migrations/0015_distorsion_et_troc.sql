-- 0015 (28/12/2026) : ce que l'utilisateur a demandé après avoir collé la 0014. Peut être rejoué sans erreur. À
-- coller après la 0014.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. le drapeau « Monde Distorsion atteint » d'une table (découverte « distorsion »), posé ou retiré par un meneur :
--      le Bracelet Téra-Méga y permet une transformation de chaque sorte par combat, au lieu d'une seule
--      (questionnaire 99) ; la restauration d'une table le garde ;
--   2. le troc de Sapereau et d'Excavarenne (slice 14, questionnaire 148) : quand la rencontre de la table est l'un
--      d'eux, un joueur échange une Baie Nanab de son sac contre un objet de son offre, autant de fois qu'il a de Baies
--      Nanab. Les deux offrent Baies Oran, Fraive et Ceriz et Petits Champignons ; Excavarenne offre aussi une seule
--      Baie Citrus, Baie Prine, Double Extra, Esquive Extra et Épice bonus, qu'un même Excavarenne ne donne qu'une
--      fois. Noté au journal ;
--   3. les rencontres de la Plaine Conscience (R1), en plus de celles du Bourg Saint Fines-Herbes (V1), et la phase de
--      la partie : un bloc de rencontres peut ne valoir qu'avant la fin du jeu ou qu'après. Tant que la table n'a pas le
--      drapeau « Partie terminée » (découverte « apres-jeu »), le tirage prend les blocs d'avant ; ensuite ceux
--      d'après : de jour, Ho-Oh peut alors apparaître parmi les Pokémon visibles de la Plaine Conscience
--      (questionnaire 138) ;
--   4. le camping et la cuisine (slice 9, questionnaire 123) : avec une Tente, hors combat, le joueur cuisine un repas
--      d'un aliment de son sac (baie, champignon, miel, lait) dans un mini-jeu, et le propose au meneur avec le score
--      obtenu et les effets de l'épice : une Épice bonus du sac posée dans la marmite pour chacun (demande du
--      28/12/2026). Le meneur le valide ou le refuse. Validé, l'aliment et les Épices bonus quittent le sac, les
--      Pokémon de l'équipe regagnent des PV et l'épice vaut pour eux jusqu'au prochain camping. Noté au journal ;
--   5. l'ordre de l'équipe : le joueur d'un personnage, ou un meneur d'une table où il joue, le change en glissant les
--      fiches de ses Pokémon (demande du 28/12/2026) ;
--   6. les objets uniques (demande du 28/12/2026) : un personnage n'a qu'un exemplaire de chaque objet rare et de
--      chaque leurre (poches « Objets rares » et « Leurres » du sac, y compris pour un objet qu'un meneur y a rangé).
--      Le sac qui en a un refuse le deuxième ; les exemplaires en trop des sacs d'avant sont retirés, et une
--      restauration n'en rend qu'un ;
--   7. le troc du marché (demande du 28/12/2026) : les Sapereau et Excavarenne du marché du Coin Plante-au-feu sont
--      ceux de dresseurs, pas des Pokémon sauvages ; un meneur fait donc le troc d'un personnage sans rencontre, avec
--      la même offre. Rien n'y retient ce qu'un Excavarenne a déjà donné : le meneur en juge. Noté au journal ;
--   8. la montée d'un seul Pokémon (demande du 28/12/2026) : le joueur d'un personnage fait monter d'un niveau un
--      Pokémon de son équipe, comme il fait monter toute l'équipe (tant qu'aucun meneur ne le lui a retiré). Noté au
--      journal comme une montée, qu'un meneur peut annuler ;
--   9. le K.O. (demande du 28/12/2026) : à 0 PV, un Pokémon d'un personnage perd son statut, quelle que soit la façon
--      dont ses PV tombent à 0 ; ceux déjà à 0 PV le perdent à l'application de ce fichier ;
--  10. les formes de saison (demande du 28/12/2026) : Larveyette, Couverdure et Manternel prennent la forme de la
--      saison en cours (printemps du 20 mars au 20 juin, été du 21 juin au 21 septembre, automne du 22 septembre au
--      20 décembre, hiver ensuite), toujours : à la rencontre, quelle que soit la forme écrite dans le bloc, à chaque
--      fois qu'un Pokémon est ajouté ou change de forme, et pour tous les Pokémon de tous les personnages dès qu'un
--      utilisateur ouvre le site après un changement de saison.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Les colonnes

-- Les objets que le Pokémon de la rencontre a déjà donnés en troc, dans l'ordre.
alter table public.table_encounters add column if not exists bartered text[] not null default '{}';

-- La phase de la partie d'un bloc de rencontres : « avant » ou « apres » la fin du jeu (drapeau « Partie terminée » de
-- la table) ; vide : avant comme après. Elle entre dans la clé des plages du dé.
alter table public.encounter_slots add column if not exists phase text not null default '';
alter table public.encounter_slots drop constraint if exists encounter_slots_phase_check;
alter table public.encounter_slots add constraint encounter_slots_phase_check check (phase in ('', 'avant', 'apres'));
alter table public.encounter_slots drop constraint if exists encounter_slots_pkey;
alter table public.encounter_slots add constraint encounter_slots_pkey primary key (zone, place, period, phase, season, roll_min);

-- Le repas qu'un joueur propose au meneur (camping), en attente de sa réponse : { food, effects, score, at } ; et
-- l'épice des Pokémon du personnage jusqu'au prochain camping : { effect, effects, bonus, food, score, at }, où
-- « effect » redit les effets en un texte (« Attaque, Vitesse » ; « Tout » pour les six).
alter table public.characters add column if not exists camp_request jsonb;
alter table public.characters add column if not exists spice jsonb;

-- Le journal des tables note le camping.
alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp'));

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les fonctions

-- Comme en 0012, avec les objets déjà donnés en troc.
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
    'hpPercent', case when e.max_hp is null then 100 else round(100.0 * least(coalesce(e.hp, e.max_hp), e.max_hp) / e.max_hp)::integer end,
    'createdAt', e.created_at, 'endedAt', e.ended_at)
    || case when m.master then jsonb_build_object('hp', e.hp, 'maxHp', e.max_hp, 'bonus', e.bonus, 'wantsToJoin', e.wants_to_join)
      else '{}'::jsonb end
  from public.table_encounters e
  cross join lateral (select public.is_master_of(p_user, e.table_id) as master) m
  cross join lateral (select m.master or exists (
    select 1 from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    join public.character_pokedex d on d.character_id = c.id and d.pokemon_id = e.form_id and (d.seen or d.owned)
    where tm.table_id = e.table_id and tm.user_id = p_user) as known) k
  where e.id = p_id;
$$;

-- Un joueur échange une Baie Nanab du sac de son personnage contre un objet de l'offre de Sapereau ou d'Excavarenne
-- (ou un meneur de la table, pour n'importe quel personnage qui y joue). Le Pokémon reste ensuite dans la rencontre :
-- on peut relancer le troc, l'affronter, le capturer.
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
  v_unique constant text[] := array['Baie Citrus', 'Baie Prine', 'Double Extra', 'Esquive Extra', 'Épice bonus'];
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

-- Les objets uniques (demande du 28/12/2026) : un personnage n'a qu'un exemplaire de chaque objet rare et de chaque
-- leurre. Ce sont les objets des poches « Objets rares » et « Leurres » du sac : ceux de la liste du site (les leurres,
-- et les objets rares que use_item garde au sac), quelle que soit leur casse, et ceux qu'un meneur d'une table du
-- personnage a rangés dans une de ces deux poches (la poche que donne character_items_json).
create or replace function public.item_is_unique(p_character uuid, p_item text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(p_item ~* '^Leurre\s'
    or lower(p_item) in ('smartphone', 'capstick', 'bracelet téra', 'bracelet téra-méga', 'tente', 'atelier pokéball',
      'canne à pêche', 'nectar', 'cartouche de jeu vidéo', 'clé usb', 'vase scellé', 'orbe platiné', 'orbe adamant',
      'orbe perlé', 'plaque légende', 'gracidée', 'miroir sacré', 'masques')
    or coalesce((select t.category from public.table_custom_items t
      where t.item = p_item and t.table_id in (select public.character_tables(p_character))
      order by t.created_at, t.table_id limit 1), '') in ('Objets rares', 'Leurres'), false);
$$;

-- Comme en 0011, avec les objets uniques : le sac qui en a un n'en prend pas d'autre.
create or replace function public.bag_add(p_character uuid, p_item text, p_delta integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
    insert into public.character_items (character_id, item, quantity) values (p_character, p_item, p_delta)
    on conflict (character_id, item) do update set quantity = public.character_items.quantity + excluded.quantity;
  elsif p_delta < 0 then
    delete from public.character_items where character_id = p_character and item = p_item and quantity = -p_delta;
    if not found then
      update public.character_items set quantity = quantity + p_delta
      where character_id = p_character and item = p_item and quantity > -p_delta;
      if not found then
        raise exception 'Il n''y a pas assez de « % » dans le sac.', p_item;
      end if;
    end if;
  end if;
end;
$$;

-- Les sacs d'avant : un seul exemplaire de chaque objet unique.
update public.character_items set quantity = 1
where quantity > 1 and public.item_is_unique(character_id, item);

-- Le troc du marché (demande du 28/12/2026) : les Sapereau et Excavarenne du marché du Coin Plante-au-feu sont ceux de
-- dresseurs (des PNJ), pas des Pokémon sauvages ; le troc se fait donc aussi sans rencontre. Un meneur d'une table où
-- joue le personnage échange une Baie Nanab de son sac contre un objet de l'offre du marchand (« sapereau » ou
-- « excavarenne »), la même qu'en rencontre. Rien ne retient ici ce qu'un Excavarenne a déjà donné : le meneur en
-- juge. Noté au journal comme le troc d'une rencontre. Rend le sac.
create or replace function public.market_barter(p_token text, p_table uuid, p_character uuid, p_trader text, p_item text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_name text;
  v_common constant text[] := array['Baie Oran', 'Baie Fraive', 'Baie Ceriz', 'Petit Champignon'];
  v_unique constant text[] := array['Baie Citrus', 'Baie Prine', 'Double Extra', 'Esquive Extra', 'Épice bonus'];
begin
  if not public.masters_character(v_user, p_table, p_character) then
    raise exception 'Seul un meneur d''une table où joue ce personnage fait le troc du marché.';
  end if;
  select coalesce(sheet ->> 'name', '') into v_name from public.characters where id = p_character and not draft;
  if v_name is null then
    raise exception 'Personnage introuvable.';
  end if;
  if p_trader is null or p_trader not in ('sapereau', 'excavarenne') then
    raise exception 'Seuls Sapereau et Excavarenne proposent un troc.';
  end if;
  if p_item is null or not (p_item = any(v_common) or (p_trader = 'excavarenne' and p_item = any(v_unique))) then
    raise exception 'Ce Pokémon ne propose pas « % ».', coalesce(p_item, '');
  end if;
  if not exists (select 1 from public.character_items where character_id = p_character and item = 'Baie Nanab') then
    raise exception 'Il faut une Baie Nanab dans le sac pour ce troc.';
  end if;
  perform public.bag_add(p_character, 'Baie Nanab', -1);
  perform public.bag_add(p_character, p_item, 1);
  update public.characters set updated_at = now() where id = p_character;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (p_table, v_user, p_character, 'encounter', jsonb_build_object('action', 'barter',
    'characterName', v_name, 'formId', case when p_trader = 'excavarenne' then 'U660' else 'U659' end, 'item', p_item,
    'market', true));
  return public.character_items_json(p_character);
end;
$$;

-- Comme en 0012, avec la phase de la partie : les blocs d'avant la fin du jeu tant que la table n'a pas le drapeau
-- « Partie terminée » (découverte « apres-jeu »), ceux d'après ensuite ; un bloc sans phase vaut pour les deux.
create or replace function public.start_encounter(p_token text, p_table uuid, p_zone text, p_place text, p_period text)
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
  v_period text;
  v_block_phase text;
  v_block_season text;
  v_sides integer;
  v_roll integer;
  v_slot public.encounter_slots%rowtype;
  v_base integer;
  v_id uuid;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  -- Le bloc de la zone : le moment, la phase de la partie et la saison ne comptent que s'il en dépend.
  select s.period, s.phase, s.season into v_period, v_block_phase, v_block_season
  from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period in ('', coalesce(p_period, '')) and s.phase in ('', v_phase)
    and s.season in ('', v_season)
  order by (s.period <> '') desc, (s.phase <> '') desc, (s.season <> '') desc
  limit 1;
  if v_period is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  -- Le dé du bloc, sans la plage bonus du Capstick (pas encore utilisée).
  select max(s.roll_max) into v_sides from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period = v_period and s.phase = v_block_phase and s.season = v_block_season;
  v_roll := floor(random() * v_sides)::integer + 1;
  select * into v_slot from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period = v_period and s.phase = v_block_phase and s.season = v_block_season
    and v_roll between s.roll_min and s.roll_max;
  if v_slot.form_id is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  -- Larveyette, Couverdure et Manternel se rencontrent sous la forme de la saison en cours, avec ses types, quelle que
  -- soit la forme écrite dans le bloc (demande du 28/12/2026).
  v_slot.types := public.seasonal_types(v_slot.form_id, v_slot.types);
  v_slot.form_id := public.seasonal_form(v_slot.form_id);
  update public.table_encounters set state = 'ended', ended_at = now() where table_id = p_table and state = 'active';
  v_base := public.form_base_hp(v_slot.form_id);
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, started_by)
  values (p_table, v_slot.zone, v_slot.place, v_slot.period, v_slot.season, v_slot.form_id, v_slot.level,
    case when v_slot.female_ratio is null then null when random() < v_slot.female_ratio then 'f' else 'm' end,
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

-- Comme en 0013, avec le repas proposé au meneur et l'épice (camping).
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
    'campRequest', c.camp_request, 'spice', c.spice,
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

-- Le joueur d'un personnage qui a une Tente propose au meneur le repas qu'il vient de cuisiner (mini-jeu de camping et
-- cuisine, slice 9) : un aliment du sac (baie, champignon, miel, lait), les effets de l'épice (une Épice bonus du sac
-- posée dans la marmite pour chacun, demande du 28/12/2026 ; aucune : le repas ne rend que des PV) et le score du
-- mini-jeu, de 0 à 100. Un meneur de la table peut le faire pour tout personnage qui y joue. Rien ne quitte le sac avant
-- qu'un meneur valide ; un nouveau repas remplace celui qui attend.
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

-- Un meneur d'une table où joue le personnage valide ou refuse le repas proposé. Validé : l'aliment et les Épices bonus
-- posées (une par effet) quittent le sac ; chaque Pokémon de l'équipe qui n'est pas K.O. regagne des PV : selon le
-- score, jusqu'à la moitié de ses PV max (×1,5 avec le titre Campeur), plus l'effet de l'aliment (Baie Oran 10 + 1d5,
-- Baie Citrus 25 + 1d10, ×1,5 avec le titre Cuisinier ; Lait Meumeu 100) ; les Baies Fraive, Ceriz et Prine soignent
-- leurs altérations d'état. L'épice vaut pour tous ses Pokémon jusqu'au prochain camping, sur chacun de ses effets :
-- +10 % sous 40, +20 % sous 70, +30 % ensuite ; sans Épice bonus posée, pas d'épice (celle du camping d'avant prend
-- fin). Les PV max viennent de form_base_hp et max_hp, plus 2 par PV Plus (comme use_item).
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
begin
  if not public.masters_character(v_user, p_table, p_character) then
    raise exception 'Seul un meneur d''une table où joue le personnage valide son camping.';
  end if;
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
      when 'Baie Citrus' then 26 + floor(random() * 10)::integer when 'Lait Meumeu' then 100 else 0 end;
    if v_character.title = 'Cuisinier' and v_food ~ '^Baie ' then
      v_food_heal := (v_food_heal * 3) / 2;
    end if;
    v_heal := case when v_max is null then 0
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
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (p_table, v_user, p_character, 'camp', jsonb_build_object('action', 'accept',
    'characterName', coalesce(v_character.sheet ->> 'name', ''), 'food', v_food, 'effects', to_jsonb(v_effects),
    'effect', v_label, 'bonus', v_bonus, 'score', v_score, 'healed', v_healed));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0013, avec « distorsion » : la table est entrée dans le Monde Distorsion (questionnaire 99).
create or replace function public.set_table_discovery(p_token text, p_table uuid, p_key text, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table coche ses découvertes.';
  end if;
  if p_key is null or p_key not in ('sinnoh', 'S704', 'U328K', 'apres-jeu', 'distorsion') then
    raise exception 'Découverte inconnue.';
  end if;
  update public.tables set
    discoveries = case when coalesce(p_on, false)
      then (select array_agg(distinct d order by d) from unnest(discoveries || p_key) d)
      else array_remove(discoveries, p_key) end,
    updated_at = now()
  where id = p_table;
  return public.table_json(p_table);
end;
$$;

-- Comme en 0014, avec « distorsion » parmi les découvertes gardées.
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
      -- Un seul exemplaire d'un objet unique, même si le point en gardait plusieurs (points d'avant la 0015).
      select v_id, i ->> 'item', case when public.item_is_unique(v_id, i ->> 'item') then 1 else (i ->> 'quantity')::integer end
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
      where d in ('sinnoh', 'S704', 'U328K', 'apres-jeu', 'distorsion')), '{}'),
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

-- Le joueur d'un personnage, ou un meneur d'une table où il joue, change l'ordre de son équipe (en glissant les fiches de
-- ses Pokémon, demande du 28/12/2026) : p_order donne tous les Pokémon de l'équipe, du premier au dernier. Les places
-- sont d'abord vidées : l'index unique (personnage, place) refuserait un échange fait ligne par ligne. Pas noté au
-- journal.
create or replace function public.reorder_team(p_token text, p_table uuid, p_character uuid, p_order uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
  v_team uuid[];
begin
  select c.user_id into v_owner from public.characters c where c.id = p_character and not c.draft for update;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  if v_owner <> v_user and not (p_table is not null and public.masters_character(v_user, p_table, p_character)) then
    raise exception 'Seul son joueur, ou un meneur d''une table où il joue, change l''ordre de son équipe.';
  end if;
  select array_agg(cp.id order by cp.id) into v_team
  from public.character_pokemon cp where cp.character_id = p_character and cp.slot is not null;
  if coalesce(array_length(p_order, 1), 0) <> coalesce(array_length(v_team, 1), 0)
     or (select array_agg(d.id order by d.id) from (select distinct unnest(p_order) as id) d) is distinct from v_team then
    raise exception 'Cet ordre ne reprend pas exactement les Pokémon de l''équipe.';
  end if;
  update public.character_pokemon set slot = null where character_id = p_character and slot is not null;
  update public.character_pokemon cp set slot = o.place::integer
  from unnest(p_order) with ordinality as o(pokemon_id, place)
  where cp.id = o.pokemon_id and cp.character_id = p_character;
  update public.characters set updated_at = now() where id = p_character;
  return public.character_json(p_character);
end;
$$;

-- Le joueur d'un personnage, ou un meneur d'une de ses tables, fait monter d'un niveau un seul Pokémon de son équipe
-- (demande du 28/12/2026), aux conditions de level_up_team : refusé au joueur à qui un meneur a retiré la montée de son
-- équipe. Ses PV gardent leur part des PV max. Noté comme une montée (« level_up », avec « single »), qu'un meneur
-- annule de son journal comme les autres (undo_level_up). p_label est le libellé du Pokémon. Rend le Pokémon.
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

-- La saison précise, par sa lettre : P (printemps, du 20 mars au 20 juin), E (été, du 21 juin au 21 septembre),
-- A (automne, du 22 septembre au 20 décembre) ou H (hiver). Les mêmes moitiés d'année que current_season. C'est la
-- dernière lettre des formes de Larveyette, Couverdure et Manternel (U540P, U541E, U542H…).
create or replace function public.season_letter()
returns text
language sql
stable
as $$
  select case
    when to_char(current_date, 'MMDD') between '0320' and '0620' then 'P'
    when to_char(current_date, 'MMDD') between '0621' and '0921' then 'E'
    when to_char(current_date, 'MMDD') between '0922' and '1220' then 'A'
    else 'H' end;
$$;

-- La forme qu'un Pokémon a aujourd'hui : celle de la saison pour Larveyette, Couverdure et Manternel, la sienne pour
-- tous les autres.
create or replace function public.seasonal_form(p_form text)
returns text
language sql
stable
as $$
  select case when p_form ~ '^U54[0-2][PEAH]$' then left(p_form, 4) || public.season_letter() else p_form end;
$$;

-- Ses types aujourd'hui : ceux de sa forme de la saison pour ces trois espèces (printemps Plante et Fée, été Insecte et
-- Fée, automne Insecte et Plante, hiver Insecte et Glace), ceux donnés pour toutes les autres.
create or replace function public.seasonal_types(p_form text, p_types text[])
returns text[]
language sql
stable
as $$
  select case when p_form ~ '^U54[0-2][PEAH]$' then
      case public.season_letter() when 'P' then array['Plante', 'Fée'] when 'E' then array['Insecte', 'Fée']
        when 'A' then array['Insecte', 'Plante'] else array['Insecte', 'Glace'] end
    else p_types end;
$$;

-- Ce qui vaut pour tout Pokémon d'un personnage, quelle que soit la fonction qui l'écrit (demandes du 28/12/2026) :
-- à 0 PV il est K.O. et perd son statut ; ajouté ou changeant de forme, Larveyette, Couverdure ou Manternel prend la
-- forme de la saison en cours.
create or replace function public.character_pokemon_rules()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.hp = 0 then
    new.status := null;
  end if;
  if tg_op = 'INSERT' or new.form_id is distinct from old.form_id then
    new.form_id := public.seasonal_form(new.form_id);
  end if;
  return new;
end;
$$;

drop trigger if exists character_pokemon_rules on public.character_pokemon;
create trigger character_pokemon_rules
  before insert or update of hp, status, form_id on public.character_pokemon
  for each row execute function public.character_pokemon_rules();

-- Les Pokémon d'avant : ceux à 0 PV perdent leur statut, ces trois espèces prennent la forme de la saison.
update public.character_pokemon set status = null where hp = 0 and status is not null;
update public.character_pokemon set form_id = public.seasonal_form(form_id)
where form_id ~ '^U54[0-2][PEAH]$' and form_id <> public.seasonal_form(form_id);

-- Le site l'appelle à son ouverture : si la saison a changé depuis, les Larveyette, Couverdure et Manternel de tous les
-- personnages (équipe, PC, Balls fermées) prennent sa forme ; l'espèce de la nouvelle forme devient possédée dans le
-- Pokédex de leur dresseur (déclencheur de la 0011). Rien n'est écrit quand ils l'ont déjà. Rend la lettre de la saison.
create or replace function public.apply_season(p_token text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_letter text := public.season_letter();
begin
  if v_user is null then
    raise exception 'Session expirée.';
  end if;
  update public.character_pokemon set form_id = left(form_id, 4) || v_letter
  where form_id ~ '^U54[0-2][PEAH]$' and right(form_id, 1) <> v_letter;
  return v_letter;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les rencontres des zones (src/data/encounters.json : Bourg Saint Fines-Herbes et Plaine Conscience), écrites par
-- « npm run rules:sql » (src/data/encounterRules.ts) tant que la 0015 n'est pas appliquée. Elles remplacent celles de la
-- 0011.

-- <rencontres>
-- 664 rencontres (Bourg Saint Fines-Herbes, V1 ; Plaine Conscience, R1).
delete from public.encounter_slots;
insert into public.encounter_slots (zone, place, period, phase, season, sides, roll_min, roll_max, form_id, level, types, restricted, female_ratio) values
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 1, 14, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 15, 28, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 29, 41, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 42, 53, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 54, 64, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 65, 74, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 75, 83, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 84, 92, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 93, 100, 'U540E', 5, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 101, 107, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 108, 114, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 115, 120, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 121, 126, 'U431', 6, array['Fée', 'Normal'], false, 0.75),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 127, 132, 'U999', 7, array['Fée'], false, null),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 133, 137, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 138, 141, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 142, 144, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 145, 146, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 147, 147, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 148, 148, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 149, 149, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 150, 150, 'U541E', 11, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 151, 165, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 166, 170, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 171, 175, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'herbes', 'jour', '', 'printemps-ete', 185, 176, 185, 'U529-1', 3, array['Fée', 'Sol'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 1, 12, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 13, 24, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 25, 37, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 38, 48, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 49, 59, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 60, 69, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 70, 76, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 77, 83, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 84, 94, 'U540H', 5, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 95, 101, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 102, 108, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 109, 119, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 120, 124, 'U431', 6, array['Fée', 'Normal'], false, 0.75),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 125, 130, 'U999', 7, array['Fée'], false, null),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 131, 134, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 135, 140, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 141, 142, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 143, 143, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 144, 144, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 145, 145, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 146, 146, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 147, 150, 'U541H', 11, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 151, 165, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 166, 170, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 171, 175, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'herbes', 'jour', '', 'automne-hiver', 185, 176, 185, 'U529-1', 13, array['Fée', 'Sol'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 1, 14, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 15, 28, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 29, 41, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 42, 53, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 54, 64, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 65, 74, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 75, 83, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 84, 92, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 93, 100, 'U540E', 5, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 101, 107, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 108, 114, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 115, 120, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 121, 126, 'U509', 6, array['Ténèbres', 'Psy'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 127, 132, 'U999N', 7, array['Fée', 'Spectre'], false, null),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 133, 137, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 138, 141, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 142, 144, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 145, 146, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 147, 147, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 148, 148, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 149, 149, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 150, 150, 'U541E', 11, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 151, 160, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 161, 165, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'nuit', '', 'printemps-ete', 170, 166, 170, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 1, 12, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 13, 24, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 25, 37, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 38, 48, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 49, 59, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 60, 69, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 70, 76, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 77, 83, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 84, 94, 'U540H', 5, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 95, 101, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 102, 108, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 109, 119, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 120, 124, 'U509', 6, array['Ténèbres', 'Psy'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 125, 130, 'U999N', 7, array['Fée', 'Spectre'], false, null),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 131, 134, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 135, 140, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 141, 142, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 143, 143, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 144, 144, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 145, 145, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 146, 146, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 147, 150, 'U541H', 11, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 151, 160, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 161, 165, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'nuit', '', 'automne-hiver', 170, 166, 170, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'visible', 'jour', '', '', 151, 1, 20, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('V1', 'visible', 'jour', '', '', 151, 21, 40, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('V1', 'visible', 'jour', '', '', 151, 41, 60, 'U188', 12, array['Plante', 'Fée'], false, 0.5),
('V1', 'visible', 'jour', '', '', 151, 61, 75, 'U431', 8, array['Fée', 'Normal'], false, 0.75),
('V1', 'visible', 'jour', '', '', 151, 76, 87, 'U174', 3, array['Vol'], false, 0.75),
('V1', 'visible', 'jour', '', '', 151, 88, 99, 'U439', 5, array['Fée'], false, 0.5),
('V1', 'visible', 'jour', '', '', 151, 100, 111, 'U731', 7, array['Vol', 'Fée'], false, 0.5),
('V1', 'visible', 'jour', '', '', 151, 112, 121, 'U999', 8, array['Fée'], false, null),
('V1', 'visible', 'jour', '', '', 151, 122, 123, 'U1001', 80, array['Plante'], true, null),
('V1', 'visible', 'jour', '', '', 151, 124, 124, 'U380', 80, array['Vol', 'Fée'], true, 1),
('V1', 'visible', 'jour', '', '', 151, 125, 125, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('V1', 'visible', 'jour', '', '', 151, 126, 149, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'visible', 'jour', '', '', 151, 150, 150, 'U9999m', 15, array['Combat', 'Roche'], false, 0),
('V1', 'visible', 'jour', '', '', 151, 151, 151, 'U25', 12, array['Électrique', 'Normal'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 1, 20, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 21, 40, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 41, 60, 'U188', 12, array['Plante', 'Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 61, 75, 'U509', 8, array['Ténèbres', 'Psy'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 76, 87, 'U174', 3, array['Vol'], false, 0.75),
('V1', 'visible', 'nuit', '', '', 151, 88, 99, 'U439', 5, array['Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 100, 111, 'U731', 7, array['Vol', 'Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', '', 151, 112, 121, 'U999N', 8, array['Fée', 'Spectre'], false, null),
('V1', 'visible', 'nuit', '', '', 151, 122, 123, 'U1001', 80, array['Plante'], true, null),
('V1', 'visible', 'nuit', '', '', 151, 124, 124, 'U380', 80, array['Vol', 'Fée'], true, 1),
('V1', 'visible', 'nuit', '', '', 151, 125, 125, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('V1', 'visible', 'nuit', '', '', 151, 126, 150, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'visible', 'nuit', '', '', 151, 151, 151, 'U9999f', 13, array['Glace', 'Vol'], false, 1),
('V1', 'eau', '', '', '', 12, 1, 4, 'U60', 3, array['Eau', 'Vol'], false, 0.5),
('V1', 'eau', '', '', '', 12, 5, 7, 'U223', 3, array['Eau', 'Fée'], false, 0.5),
('V1', 'eau', '', '', '', 12, 8, 8, 'U129Rm', 5, array['Dragon', 'Eau'], false, 0),
('V1', 'eau', '', '', '', 12, 9, 9, 'U129Rf', 5, array['Fée', 'Eau'], false, 1),
('V1', 'eau', '', '', '', 12, 10, 10, 'U370', 4, array['Fée', 'Eau'], false, 0.75),
('V1', 'eau', '', '', '', 12, 11, 12, 'U77R', 5, array['Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 1, 23, 'U915', 5, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 24, 46, 'U16', 5, array['Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 47, 68, 'U263f', 5, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 69, 90, 'U299', 6, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 91, 112, 'U919', 4, array['Insecte', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 113, 133, 'U587-1', 3, array['Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 134, 154, 'U674', 6, array['Combat', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 155, 174, 'U831', 5, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 175, 194, 'U753', 5, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 195, 214, 'U152', 6, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 215, 234, 'U951', 7, array['Plante', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 235, 254, 'U953', 4, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 255, 273, 'U273f', 5, array['Plante', 'Feu'], false, 1),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 274, 292, 'U165', 5, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 293, 311, 'U187', 4, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 312, 330, 'U761', 4, array['Plante', 'Fée'], false, 1),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 331, 349, 'U325', 6, array['Normal', 'Feu'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 350, 367, 'U417', 7, array['Glace', 'Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 368, 385, 'U77', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 386, 403, 'U431', 8, array['Fée', 'Normal'], false, 0.75),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 404, 421, 'U220', 8, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 422, 439, 'U420', 8, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 440, 456, 'U942', 8, array['Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 457, 473, 'U434', 8, array['Poison'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 474, 490, 'U287', 8, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 491, 507, 'U829', 7, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 508, 523, 'U661', 8, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 524, 539, 'U731', 8, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 540, 555, 'U276', 8, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 556, 571, 'U522', 8, array['Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 572, 587, 'U351', 8, array['Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 588, 603, 'U290', 7, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 604, 619, 'U519', 8, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 620, 635, 'U283', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 636, 651, 'U415', 7, array['Insecte', 'Fée'], false, 0.125),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 652, 667, 'U399', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 668, 683, 'U999', 8, array['Fée'], false, null),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 684, 698, 'U441', 8, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 699, 713, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 714, 727, 'U946-1', 4, array['Sol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 728, 741, 'U906', 8, array['Plante', 'Fée'], false, 0.125),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 742, 755, 'U912', 8, array['Ténèbres', 'Vol'], false, 0.125),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 756, 769, 'U540E', 6, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 770, 782, 'U669', 8, array['Fée', 'Glace'], false, 1),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 783, 795, 'U702', 8, array['Fée', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 796, 808, 'U572', 8, array['Normal', 'Glace'], false, 0.75),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 809, 821, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 822, 834, 'U819', 7, array['Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 835, 846, 'U422S', 7, array['Eau', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 847, 858, 'U193', 6, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 859, 869, 'U264f', 10, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 870, 880, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 881, 891, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 892, 902, 'U832', 12, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 903, 913, 'U754', 12, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 914, 923, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 924, 933, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 934, 942, 'U288', 12, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 943, 951, 'U541E', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 952, 960, 'U830', 12, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 961, 968, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 969, 976, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 977, 984, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 985, 992, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 993, 1000, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 1001, 1007, 'U400', 12, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 1008, 1013, 'U221', 13, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 1014, 1017, 'U542E', 15, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 1018, 1021, 'U18', 15, array['Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'printemps-ete', 1042, 1022, 1022, 'U492', 80, array['Feu', 'Plante'], true, null),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 1, 23, 'U915', 5, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 24, 46, 'U16', 5, array['Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 47, 68, 'U263f', 5, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 69, 90, 'U299', 6, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 91, 108, 'U919', 4, array['Insecte', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 109, 129, 'U587-1', 3, array['Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 130, 150, 'U674', 6, array['Combat', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 151, 167, 'U831', 5, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 168, 187, 'U753', 5, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 188, 207, 'U152', 6, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 208, 225, 'U951', 7, array['Plante', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 226, 245, 'U953', 4, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 246, 262, 'U273f', 5, array['Plante', 'Feu'], false, 1),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 263, 281, 'U165', 5, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 282, 298, 'U187', 4, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 299, 315, 'U761', 4, array['Plante', 'Fée'], false, 1),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 316, 332, 'U325', 6, array['Normal', 'Feu'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 333, 352, 'U417', 7, array['Glace', 'Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 353, 367, 'U77', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 368, 383, 'U431', 8, array['Fée', 'Normal'], false, 0.75),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 384, 398, 'U220', 8, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 399, 413, 'U420', 8, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 414, 430, 'U942', 8, array['Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 431, 447, 'U434', 8, array['Poison'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 448, 464, 'U287', 8, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 465, 479, 'U829', 7, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 480, 495, 'U661', 8, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 496, 511, 'U731', 8, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 512, 527, 'U276', 8, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 528, 543, 'U522', 8, array['Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 544, 559, 'U351', 8, array['Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 560, 575, 'U290', 7, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 576, 593, 'U519', 8, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 594, 610, 'U283', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 611, 625, 'U415', 7, array['Insecte', 'Fée'], false, 0.125),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 626, 639, 'U399', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 640, 655, 'U999', 8, array['Fée'], false, null),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 656, 670, 'U441', 8, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 671, 685, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 686, 699, 'U946-1', 4, array['Sol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 700, 713, 'U906', 8, array['Plante', 'Fée'], false, 0.125),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 714, 727, 'U912', 8, array['Ténèbres', 'Vol'], false, 0.125),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 728, 749, 'U161', 8, array['Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 750, 765, 'U540H', 6, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 766, 780, 'U669', 8, array['Fée', 'Glace'], false, 1),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 781, 795, 'U702', 8, array['Fée', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 796, 810, 'U572', 8, array['Normal', 'Glace'], false, 0.75),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 811, 825, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 826, 840, 'U819', 8, array['Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 841, 852, 'U422S', 7, array['Eau', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 853, 864, 'U193', 6, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 865, 875, 'U162', 10, array['Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 876, 886, 'U264f', 10, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 887, 893, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 894, 900, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 901, 906, 'U832', 12, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 907, 912, 'U754', 12, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 913, 921, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 922, 927, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 928, 936, 'U288', 12, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 937, 947, 'U541H', 12, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 948, 954, 'U830', 12, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 955, 962, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 963, 970, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 971, 978, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 979, 986, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 987, 996, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 997, 1002, 'U400', 13, array['Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 1003, 1007, 'U221', 15, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 1008, 1015, 'U542H', 15, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 1016, 1019, 'U18', 15, array['Vol'], false, 0.5),
('R1', 'herbes', 'jour', '', 'automne-hiver', 1040, 1020, 1020, 'U492', 80, array['Feu', 'Plante'], true, null),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1, 23, 'U915', 5, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 24, 46, 'U16', 5, array['Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 47, 68, 'U263f', 5, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 69, 90, 'U299', 6, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 91, 112, 'U919', 4, array['Insecte', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 113, 133, 'U587-1', 3, array['Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 134, 154, 'U659', 6, array['Normal', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 155, 175, 'U674', 5, array['Combat', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 176, 195, 'U831', 5, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 196, 215, 'U753', 6, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 216, 235, 'U19', 5, array['Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 236, 255, 'U152', 7, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 256, 274, 'U951', 4, array['Plante', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 275, 293, 'U953', 5, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 294, 312, 'U273f', 5, array['Plante', 'Feu'], false, 1),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 313, 330, 'U401', 4, array['Insecte', 'Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 331, 349, 'U165', 4, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 350, 367, 'U187', 6, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 368, 385, 'U761', 7, array['Plante', 'Fée'], false, 1),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 386, 403, 'U509', 7, array['Ténèbres', 'Psy'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 404, 420, 'U417', 7, array['Glace', 'Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 421, 437, 'U77', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 438, 454, 'U220', 8, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 455, 471, 'U420', 8, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 472, 488, 'U309', 8, array['Feu', 'Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 489, 504, 'U942', 8, array['Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 505, 521, 'U434', 8, array['Poison'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 522, 537, 'U287', 8, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 538, 553, 'U829', 7, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 554, 569, 'U163', 8, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 570, 585, 'U821', 8, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 586, 600, 'U661', 8, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 601, 615, 'U731', 8, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 616, 630, 'U276', 8, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 631, 645, 'U522', 8, array['Eau'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 646, 660, 'U351', 8, array['Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 661, 675, 'U519', 8, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 676, 690, 'U283', 7, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 691, 705, 'U415', 7, array['Insecte', 'Fée'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 706, 720, 'U399', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 721, 735, 'U506', 8, array['Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 736, 750, 'U999N', 8, array['Fée', 'Spectre'], false, null),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 751, 764, 'U909', 8, array['Spectre'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 765, 778, 'U618', 8, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 779, 791, 'U946-1', 6, array['Sol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 792, 803, 'U906', 6, array['Plante', 'Fée'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 804, 815, 'U912', 7, array['Ténèbres', 'Vol'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 816, 826, 'U540E', 4, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 827, 837, 'U669', 8, array['Fée', 'Glace'], false, 1),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 838, 848, 'U702', 8, array['Fée', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 849, 859, 'U572', 6, array['Normal', 'Glace'], false, 0.75),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 860, 870, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 871, 881, 'U819', 8, array['Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 882, 891, 'U422S', 8, array['Eau', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 892, 901, 'U193', 4, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 902, 910, 'U264f', 10, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 911, 919, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 920, 928, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 929, 936, 'U402', 10, array['Insecte', 'Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 937, 944, 'U660', 10, array['Normal', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 945, 952, 'U832', 10, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 953, 960, 'U20', 12, array['Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 961, 967, 'U754', 12, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 968, 974, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 975, 981, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 982, 988, 'U510', 12, array['Ténèbres', 'Psy'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 989, 994, 'U288', 12, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 995, 1000, 'U541E', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1001, 1006, 'U830', 12, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1007, 1011, 'U164', 12, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1012, 1016, 'U822', 12, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1017, 1021, 'U507', 12, array['Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1022, 1025, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1026, 1029, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1030, 1033, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1034, 1037, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1038, 1041, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1042, 1045, 'U400', 12, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1046, 1048, 'U221', 15, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1049, 1050, 'U542E', 15, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'printemps-ete', 1071, 1051, 1051, 'U18', 80, array['Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1, 23, 'U915', 5, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 24, 46, 'U16', 5, array['Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 47, 68, 'U263f', 5, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 69, 90, 'U299', 6, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 91, 108, 'U919', 4, array['Insecte', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 109, 129, 'U587-1', 3, array['Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 130, 150, 'U659', 6, array['Normal', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 151, 171, 'U674', 5, array['Combat', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 172, 188, 'U831', 5, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 189, 208, 'U753', 6, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 209, 228, 'U19', 5, array['Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 229, 248, 'U152', 7, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 249, 265, 'U951', 4, array['Plante', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 266, 284, 'U953', 5, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 285, 301, 'U273f', 5, array['Plante', 'Feu'], false, 1),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 302, 320, 'U401', 4, array['Insecte', 'Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 321, 338, 'U165', 4, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 339, 354, 'U187', 6, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 355, 370, 'U761', 7, array['Plante', 'Fée'], false, 1),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 371, 388, 'U509', 7, array['Ténèbres', 'Psy'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 389, 407, 'U417', 7, array['Glace', 'Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 408, 421, 'U77', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 422, 435, 'U220', 8, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 436, 449, 'U420', 8, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 450, 466, 'U309', 8, array['Feu', 'Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 467, 482, 'U942', 8, array['Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 483, 499, 'U434', 8, array['Poison'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 500, 515, 'U287', 8, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 516, 529, 'U829', 7, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 530, 545, 'U163', 8, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 546, 561, 'U821', 8, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 562, 576, 'U661', 8, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 577, 591, 'U731', 8, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 592, 606, 'U276', 8, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 607, 621, 'U522', 8, array['Eau'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 622, 636, 'U351', 8, array['Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 637, 654, 'U519', 8, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 655, 670, 'U283', 7, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 671, 683, 'U415', 7, array['Insecte', 'Fée'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 684, 696, 'U399', 8, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 697, 711, 'U506', 8, array['Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 712, 726, 'U999N', 8, array['Fée', 'Spectre'], false, null),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 727, 740, 'U909', 8, array['Spectre'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 741, 754, 'U618', 8, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 755, 767, 'U946-1', 6, array['Sol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 768, 779, 'U906', 6, array['Plante', 'Fée'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 780, 791, 'U912', 7, array['Ténèbres', 'Vol'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 792, 813, 'U161', 4, array['Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 814, 828, 'U540H', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 829, 843, 'U669', 8, array['Fée', 'Glace'], false, 1),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 844, 858, 'U702', 6, array['Fée', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 859, 873, 'U572', 8, array['Normal', 'Glace'], false, 0.75),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 874, 888, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 889, 903, 'U819', 8, array['Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 904, 913, 'U422S', 8, array['Eau', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 914, 923, 'U193', 4, array['Insecte', 'Eau'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 924, 934, 'U162', 10, array['Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 935, 943, 'U264f', 10, array['Normal', 'Fée'], false, 1),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 944, 947, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 948, 951, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 952, 959, 'U402', 10, array['Insecte', 'Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 960, 966, 'U660', 10, array['Normal', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 967, 971, 'U832', 12, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 972, 979, 'U20', 12, array['Spectre'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 980, 983, 'U754', 12, array['Plante', 'Normal'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 984, 989, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 990, 993, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 994, 1000, 'U510', 12, array['Ténèbres', 'Psy'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1001, 1006, 'U288', 12, array['Normal', 'Combat'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1007, 1015, 'U541H', 12, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1016, 1019, 'U830', 12, array['Plante', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1020, 1024, 'U164', 12, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1025, 1029, 'U822', 12, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1030, 1034, 'U507', 12, array['Ténèbres'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1035, 1038, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1039, 1042, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1043, 1046, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1047, 1050, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1051, 1057, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1058, 1060, 'U400', 12, array['Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1061, 1062, 'U221', 15, array['Sol', 'Plante'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1063, 1066, 'U542H', 15, array['Insecte', 'Glace'], false, 0.5),
('R1', 'herbes', 'nuit', '', 'automne-hiver', 1087, 1067, 1067, 'U18', 80, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 1, 23, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 24, 46, 'U761', 6, array['Plante', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 47, 69, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 70, 91, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 92, 112, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 113, 132, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 133, 151, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 152, 170, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 171, 189, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 190, 208, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 209, 226, 'U754', 14, array['Plante', 'Normal'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 227, 244, 'U832', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 245, 262, 'U476', 16, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 263, 280, 'U221', 17, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 281, 297, 'U400', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 298, 314, 'U830', 14, array['Plante', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 315, 331, 'U264f', 14, array['Normal', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 332, 347, 'U999', 10, array['Fée'], false, null),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 348, 362, 'U351', 10, array['Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 363, 377, 'U915', 9, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 378, 392, 'U951', 9, array['Plante', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 393, 406, 'U942', 9, array['Normal'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 407, 420, 'U522', 9, array['Eau'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 421, 434, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 435, 448, 'U674', 9, array['Combat', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 449, 460, 'U288', 15, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 461, 471, 'U542E', 18, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 472, 482, 'U18', 20, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 483, 492, 'U473', 20, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 493, 493, 'U380', 80, array['Vol', 'Fée'], true, 1),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 494, 494, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('R1', 'visible', 'jour', 'avant', 'printemps-ete', 520, 495, 500, 'U25', 81, array['Électrique', 'Normal'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 1, 23, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 24, 46, 'U761', 6, array['Plante', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 47, 69, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 70, 91, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 92, 112, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 113, 132, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 133, 151, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 152, 170, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 171, 189, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 190, 208, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 209, 226, 'U754', 14, array['Plante', 'Normal'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 227, 244, 'U832', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 245, 262, 'U476', 16, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 263, 280, 'U221', 17, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 281, 297, 'U400', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 298, 314, 'U830', 14, array['Plante', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 315, 331, 'U264f', 14, array['Normal', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 332, 347, 'U999', 10, array['Fée'], false, null),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 348, 362, 'U351', 10, array['Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 363, 377, 'U915', 9, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 378, 392, 'U951', 9, array['Plante', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 393, 406, 'U942', 9, array['Normal'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 407, 420, 'U522', 9, array['Eau'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 421, 434, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 435, 448, 'U674', 9, array['Combat', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 449, 460, 'U288', 15, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 461, 471, 'U542H', 18, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 472, 482, 'U18', 20, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 483, 492, 'U473', 20, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 493, 494, 'U250', 80, array['Feu', 'Fée'], true, null),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 495, 495, 'U380', 80, array['Vol', 'Fée'], true, 1),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 496, 496, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('R1', 'visible', 'jour', 'apres', 'printemps-ete', 525, 497, 505, 'U25', 81, array['Électrique', 'Normal'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 1, 22, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 23, 44, 'U761', 6, array['Plante', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 45, 66, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 67, 89, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 90, 109, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 110, 129, 'U162', 12, array['Glace'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 130, 150, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 151, 169, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 170, 189, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 190, 208, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 209, 227, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 228, 245, 'U754', 14, array['Plante', 'Normal'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 246, 262, 'U832', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 263, 280, 'U476', 16, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 281, 297, 'U221', 17, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 298, 313, 'U400', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 314, 329, 'U830', 14, array['Plante', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 330, 346, 'U264f', 14, array['Normal', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 347, 362, 'U999', 10, array['Fée'], false, null),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 363, 377, 'U351', 10, array['Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 378, 392, 'U915', 9, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 393, 406, 'U951', 9, array['Plante', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 407, 420, 'U942', 9, array['Normal'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 421, 434, 'U522', 9, array['Eau'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 435, 450, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 451, 464, 'U674', 9, array['Combat', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 465, 476, 'U288', 15, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 477, 489, 'U542E', 18, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 490, 500, 'U18', 20, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 501, 509, 'U473', 20, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 510, 510, 'U380', 80, array['Vol', 'Fée'], true, 1),
('R1', 'visible', 'jour', 'avant', 'automne-hiver', 531, 511, 511, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 1, 22, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 23, 44, 'U761', 6, array['Plante', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 45, 66, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 67, 89, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 90, 109, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 110, 129, 'U162', 12, array['Glace'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 130, 150, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 151, 169, 'U277', 12, array['Vol', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 170, 189, 'U520', 12, array['Glace', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 190, 208, 'U662', 12, array['Normal', 'Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 209, 227, 'U732', 12, array['Vol', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 228, 245, 'U754', 14, array['Plante', 'Normal'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 246, 262, 'U832', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 263, 280, 'U476', 16, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 281, 297, 'U221', 17, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 298, 313, 'U400', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 314, 329, 'U830', 14, array['Plante', 'Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 330, 346, 'U264f', 14, array['Normal', 'Fée'], false, 1),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 347, 362, 'U999', 10, array['Fée'], false, null),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 363, 377, 'U351', 10, array['Fée'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 378, 392, 'U915', 9, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 393, 406, 'U951', 9, array['Plante', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 407, 420, 'U942', 9, array['Normal'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 421, 434, 'U522', 9, array['Eau'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 435, 450, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 451, 464, 'U674', 9, array['Combat', 'Électrique'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 465, 476, 'U288', 15, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 477, 489, 'U542H', 18, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 490, 500, 'U18', 20, array['Vol'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 501, 509, 'U473', 20, array['Plante'], false, 0.5),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 510, 511, 'U250', 80, array['Feu', 'Fée'], true, null),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 512, 512, 'U380', 80, array['Vol', 'Fée'], true, 1),
('R1', 'visible', 'jour', 'apres', 'automne-hiver', 533, 513, 513, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 1, 14, 'U459', 6, array['Plante', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 15, 27, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 28, 40, 'U761', 6, array['Plante', 'Fée'], false, 1),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 41, 53, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 54, 65, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 66, 76, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 77, 87, 'U164', 12, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 88, 98, 'U20', 12, array['Spectre'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 99, 109, 'U510', 12, array['Ténèbres', 'Psy'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 110, 120, 'U507', 12, array['Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 121, 130, 'U660', 12, array['Normal', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 131, 140, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 141, 149, 'U822', 16, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 150, 158, 'U277', 17, array['Vol', 'Électrique'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 159, 167, 'U520', 14, array['Glace', 'Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 168, 176, 'U662', 14, array['Normal', 'Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 177, 185, 'U732', 14, array['Vol', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 186, 193, 'U402', 10, array['Insecte', 'Spectre'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 194, 201, 'U754', 14, array['Plante', 'Normal'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 202, 209, 'U832', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 210, 217, 'U476', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 218, 225, 'U221', 14, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 226, 232, 'U400', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 233, 239, 'U830', 14, array['Plante', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 240, 246, 'U264f', 14, array['Normal', 'Fée'], false, 1),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 247, 252, 'U999N', 12, array['Fée', 'Spectre'], false, null),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 253, 257, 'U351', 10, array['Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 258, 262, 'U915', 8, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 263, 267, 'U309', 8, array['Feu', 'Spectre'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 268, 272, 'U909', 8, array['Spectre'], false, 0.125),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 273, 277, 'U951', 8, array['Plante', 'Électrique'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 278, 281, 'U942', 8, array['Normal'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 282, 285, 'U522', 8, array['Eau'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 286, 289, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 290, 293, 'U674', 8, array['Combat', 'Électrique'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 294, 295, 'U288', 15, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 296, 296, 'U542E', 18, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 297, 297, 'U18', 20, array['Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'printemps-ete', 318, 298, 298, 'U473', 20, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 1, 13, 'U459', 6, array['Plante', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 14, 25, 'U618', 6, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 26, 37, 'U761', 6, array['Plante', 'Fée'], false, 1),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 38, 49, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 50, 61, 'U17', 12, array['Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 62, 71, 'U153', 12, array['Plante', 'Feu'], false, 0.125),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 72, 82, 'U164', 12, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 83, 93, 'U162', 12, array['Glace'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 94, 104, 'U20', 12, array['Spectre'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 105, 115, 'U510', 12, array['Ténèbres', 'Psy'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 116, 126, 'U507', 12, array['Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 127, 136, 'U660', 12, array['Normal', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 137, 145, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 146, 154, 'U822', 16, array['Vol', 'Ténèbres'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 155, 163, 'U277', 17, array['Vol', 'Électrique'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 164, 173, 'U520', 14, array['Glace', 'Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 174, 182, 'U662', 14, array['Normal', 'Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 183, 191, 'U732', 14, array['Vol', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 192, 199, 'U402', 10, array['Insecte', 'Spectre'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 200, 207, 'U754', 14, array['Plante', 'Normal'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 208, 214, 'U832', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 215, 221, 'U476', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 222, 228, 'U221', 14, array['Sol', 'Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 229, 234, 'U400', 14, array['Plante'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 235, 240, 'U830', 14, array['Plante', 'Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 241, 247, 'U264f', 14, array['Normal', 'Fée'], false, 1),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 248, 253, 'U999N', 12, array['Fée', 'Spectre'], false, null),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 254, 258, 'U351', 10, array['Fée'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 259, 263, 'U915', 8, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 264, 268, 'U309', 8, array['Feu', 'Spectre'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 269, 273, 'U909', 8, array['Spectre'], false, 0.125),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 274, 278, 'U951', 8, array['Plante', 'Électrique'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 279, 282, 'U942', 8, array['Normal'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 283, 286, 'U522', 8, array['Eau'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 287, 291, 'U751', 8, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 292, 295, 'U674', 8, array['Combat', 'Électrique'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 296, 297, 'U288', 15, array['Normal', 'Combat'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 298, 299, 'U542H', 18, array['Insecte', 'Glace'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 300, 300, 'U18', 20, array['Vol'], false, 0.5),
('R1', 'visible', 'nuit', '', 'automne-hiver', 321, 301, 301, 'U473', 20, array['Plante'], false, 0.5),
('R1', 'eau', '', '', '', 78, 1, 7, 'U43', 6, array['Plante', 'Eau'], false, 0.5),
('R1', 'eau', '', '', '', 78, 8, 13, 'U363m', 8, array['Combat', 'Eau'], false, 0),
('R1', 'eau', '', '', '', 78, 14, 19, 'U222', 6, array['Fée', 'Roche'], false, 0.75),
('R1', 'eau', '', '', '', 78, 20, 25, 'U223', 6, array['Eau', 'Fée'], false, 0.5),
('R1', 'eau', '', '', '', 78, 26, 30, 'U535', 8, array['Eau', 'Plante'], false, 0.5),
('R1', 'eau', '', '', '', 78, 31, 35, 'U60', 6, array['Eau', 'Vol'], false, 0.5),
('R1', 'eau', '', '', '', 78, 36, 39, 'U418', 8, array['Eau', 'Glace'], false, 0.5),
('R1', 'eau', '', '', '', 78, 40, 43, 'U370', 4, array['Fée', 'Eau'], false, 0.75),
('R1', 'eau', '', '', '', 78, 44, 47, 'U938', 6, array['Eau', 'Électrique'], false, 0.5),
('R1', 'eau', '', '', '', 78, 48, 50, 'U79', 6, array['Plante'], false, 0.5),
('R1', 'eau', '', '', '', 78, 51, 52, 'U129Rf', 4, array['Fée', 'Eau'], false, 1),
('R1', 'eau', '', '', '', 78, 53, 53, 'U129Rm', 4, array['Dragon', 'Eau'], false, 0),
('R1', 'eau', '', '', '', 78, 54, 54, 'U419', 12, array['Eau', 'Glace'], false, 0.5),
('R1', 'eau', '', '', '', 78, 55, 58, 'U77R', 8, array['Eau'], false, 0.5);
-- </rencontres>

-- ---------------------------------------------------------------------------------------------------------
-- 4. Droits

revoke all on function public.encounter_json(uuid, uuid) from public, anon, authenticated;
revoke all on function public.character_json(uuid) from public, anon, authenticated;

revoke all on function
  public.answer_camp(text, uuid, uuid, boolean),
  public.barter(text, uuid, uuid, text),
  public.propose_camp(text, uuid, uuid, text, text[], integer),
  public.reorder_team(text, uuid, uuid, uuid[]),
  public.start_encounter(text, uuid, text, text, text),
  public.set_table_discovery(text, uuid, text, boolean),
  public.restore_table(text, bigint)
  from public, anon, authenticated;

grant execute on function
  public.answer_camp(text, uuid, uuid, boolean),
  public.barter(text, uuid, uuid, text),
  public.propose_camp(text, uuid, uuid, text, text[], integer),
  public.reorder_team(text, uuid, uuid, uuid[]),
  public.start_encounter(text, uuid, text, text, text),
  public.set_table_discovery(text, uuid, text, boolean),
  public.restore_table(text, bigint)
  to anon, authenticated;

-- Les objets uniques (fonction interne) et le troc du marché.
revoke all on function public.item_is_unique(uuid, text) from public, anon, authenticated;
revoke all on function public.market_barter(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.market_barter(text, uuid, uuid, text, text) to anon, authenticated;

-- La montée d'un seul Pokémon, le K.O. et les formes de saison (les quatre dernières sont internes).
revoke all on function
  public.level_up_pokemon(text, uuid, uuid, text),
  public.apply_season(text),
  public.season_letter(),
  public.seasonal_form(text),
  public.seasonal_types(text, text[]),
  public.character_pokemon_rules()
  from public, anon, authenticated;
grant execute on function public.level_up_pokemon(text, uuid, uuid, text), public.apply_season(text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
