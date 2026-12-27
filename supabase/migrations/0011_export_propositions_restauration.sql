-- 0011 (26 et 27/12/2026) : ce qui restait à faire dans les parties déjà codées (DOCUMENT_CODAGE.md, « Export », §13
-- et questionnaire complet) : le sexe du premier Pokémon, l'export d'une table vers le tableur, les modifications
-- d'espèce (bouton « Appliquer », mode édition du Pokédex) et les points de restauration ; puis les deux tranches
-- suivantes : le Pokédex de chaque personnage et le sac (questionnaires 70 à 79), et la capture simple (slice 1).
-- Peut être rejoué sans erreur. À coller après la 0010.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. le premier Pokémon d'un personnage a toujours un sexe : le site le préremplit ; s'il n'en reçoit pas, la base
--      en tire un (une chance sur deux) ;
--   2. un meneur d'une table l'exporte vers le tableur (export_table) : la table et les fiches entières des
--      personnages qui y jouent. Le site en fait un fichier .xlsx, depuis « Mon compte » ; la base refuse l'export à
--      qui n'est pas meneur de la table ;
--   3. un meneur propose une modification d'espèce dans la boîte à propositions (types, talent, description,
--      statistiques de base, évolutions). Un meneur l'accepte par le bouton « Appliquer » (apply_species_change) : elle
--      vaut alors pour tout le site (species_overrides), et la proposition est validée. Une telle proposition ne se
--      valide que par « Appliquer » ; refusée après coup, elle est retirée de l'espèce (les autres modifications
--      appliquées restent). Seuls les meneurs lisent ce qu'elle change. Les PV de base d'une espèce modifiée pour tout
--      le site priment sur ceux du Pokédex dans le calcul des PV (hp_at_level) ;
--   4. le mode édition du Pokédex : un meneur modifie une espèce pour les tables qu'il mène
--      (master_species_overrides) ; les comptes de ses tables la voient ainsi, et ses évolutions y valent. Un bouton la
--      propose pour tout le site. Les évolutions d'une espèce modifiée remplacent celles du Pokédex pour un joueur ;
--   5. chaque table garde ses 50 derniers points de restauration (restore_points), créés tout seuls : avant chaque
--      évolution ; avant l'arrivée d'un personnage dans la table, son retrait ou sa suppression ; avant chaque retour.
--      Les briques à venir (combat, capture, achats, PC, zones) y ajouteront les leurs. Tout meneur de la table revient
--      à un point (restore_table) : la table (son scénario, ses découvertes, les personnages qui y jouent, le
--      personnage actif et la montée de niveau de chaque membre) et les personnages qui y jouaient (fiche, équipe et
--      PC, PtdR) redeviennent ceux du point ; un personnage supprimé depuis revient, si son joueur est encore membre
--      de la table. Il est noté dans le journal, qui n'est pas effacé. Un compte supprimé, ses personnages quittent
--      aussi les copies de ces points (droit à l'effacement) ; un personnage supprimé seul y reste ;
--   6. les évolutions que le Pokédex donne et que la 0010 n'avait pas (formes de Sinnoh, espèce qui se divise en
--      plusieurs formes, évolutions et pré-évolutions ajoutées par Uneon) rejoignent allowed_evolutions ;
--   7. chaque personnage a son Pokédex (character_pokedex) : la base y note « possédé » (et chromatique) dès qu'un
--      Pokémon arrive chez lui ; une espèce qu'il n'a plus reste « possédée précédemment ». « Vu » : un Pokémon sauvage
--      paru à sa table, à partir du palier Confirmé. Le joueur marque « voulu » pour un personnage, ou pour tous ceux de
--      son compte (les « voulu » du compte rejoignent aussi chaque nouveau personnage, et ceux déjà marqués rejoignent
--      les personnages existants). Le Pokédex n'est visible que de son propriétaire (load_pokedex). Paliers : 50 PtdR
--      tous les 10 vus, 100 PtdR tous les 10 possédés actuellement, notés au journal ; un palier perdu puis regagné ne
--      redonne rien, et ceux déjà atteints par les personnages existants ne rapportent rien après coup ;
--   8. chaque personnage a son sac (character_items), visible de toute la table : un meneur y ajoute ou retire des
--      objets ; le joueur en donne à un autre personnage de la table (PNJ compris ; point de restauration avant) ou en
--      fait tenir un à un Pokémon (l'objet tenu avant revient au sac). Le joueur relâche un Pokémon (point de
--      restauration avant ; son objet tenu revient au sac). Un retour à un point remet aussi les sacs, les Pokédex
--      (sauf les « voulu ») et les paliers ;
--   9. la capture simple (slice 1) : les rencontres du Bourg Saint Fines-Herbes (encounter_slots) ; un meneur lance une
--      rencontre (table_encounters : Pokémon tiré par la base selon le lieu, le jour ou la nuit et la saison réelle,
--      sexe, chromatique au 777), ajuste PV, statut, tours, bonus, « veut rejoindre l'équipe », et dit la suite d'un
--      lancer raté (reste, attaque, fuit) ; un joueur lance une Ball de son sac (throw_ball : d100 tiré par la base, que
--      personne ne voit ; la Ball est perdue même ratée) ; capturé, le Pokémon rejoint l'équipe, le PC (avec le
--      Capstick) ou reste dans une Ball fermée. Chaque lancer est noté au journal et suivi d'un point de restauration ;
--  10. la boîte à propositions (questionnaire 130) : une proposition porte une catégorie facultative et des pièces
--      jointes (3 images au plus, données par leur adresse ou envoyées en fichier ; des blocs HTML désignés en mode
--      inspection et des extraits du journal, lus des seuls meneurs). Les images envoyées sont gardées sans
--      propriétaire : signalées par tout compte, masquées par un meneur. Le navigateur de l'auteur garde une clé dont
--      la base n'a que l'empreinte : il retrouve, modifie (tant qu'aucun meneur n'a répondu) ou retire ses propositions,
--      sans que la base sache qui les a écrites. Un meneur marque une proposition « Faite » (S24).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Tables et colonnes

-- Les modifications d'espèce appliquées à tout le site : identifiant du Pokémon sur le site → les champs changés
-- (« types », « ability », « description », « baseStats »).
create table if not exists public.species_overrides (
  pokemon_id text primary key check (char_length(pokemon_id) between 1 and 40),
  changes jsonb not null,
  updated_at timestamptz not null default now()
);

-- Une proposition peut porter une modification d'espèce : { pokemonId, changes } ; applied_at : le moment où un
-- meneur l'a appliquée à tout le site.
alter table public.suggestions add column if not exists species_change jsonb;
alter table public.suggestions add column if not exists applied_at timestamptz;

-- Questionnaire 130 (section 11) : une catégorie facultative ; les pièces jointes (images, blocs HTML désignés en mode
-- inspection, extraits du journal) ; l'empreinte d'une clé que seul le navigateur de l'auteur connaît (la base ne sait
-- toujours pas qui a écrit la proposition) et le moment où il l'a modifiée ; le statut « Faite » (S24).
alter table public.suggestions add column if not exists category text;
alter table public.suggestions add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.suggestions add column if not exists author_key_hash bytea;
alter table public.suggestions add column if not exists edited_at timestamptz;
alter table public.suggestions drop constraint if exists suggestions_status_check;
alter table public.suggestions add constraint suggestions_status_check
  check (status in ('pending', 'accepted', 'done', 'refused'));
alter table public.suggestions drop constraint if exists suggestions_category_check;
alter table public.suggestions add constraint suggestions_category_check
  check (category is null or category in ('bug', 'site', 'regle', 'pokedex', 'autre'));

-- Les points de restauration d'une table : ce qui l'a créé (reason, et payload pour le dire au meneur), le repère du
-- journal (event_id : le dernier événement de la table à ce moment) et les données de la table à ce moment.
create table if not exists public.restore_points (
  id bigint generated always as identity primary key,
  table_id uuid not null references public.tables (id) on delete cascade,
  reason text not null check (reason in ('evolution', 'character_added', 'character_removed', 'character_deleted', 'restore',
    'capture', 'release', 'gift', 'deposit')),
  payload jsonb not null default '{}'::jsonb,
  event_id bigint,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists restore_points_table on public.restore_points (table_id, id);
-- Les raisons de la capture (après chaque lancer), du relâcher, du don d'un objet et de l'envoi au PC (avant) : aussi
-- sur une table déjà créée par une version précédente de ce fichier.
alter table public.restore_points drop constraint if exists restore_points_reason_check;
alter table public.restore_points add constraint restore_points_reason_check
  check (reason in ('evolution', 'character_added', 'character_removed', 'character_deleted', 'restore', 'capture', 'release', 'gift',
    'deposit'));

-- Les modifications d'espèce d'un meneur pour les tables qu'il mène (mode édition du Pokédex), en plus de celles de
-- tout le site : identifiant du Pokémon → les champs changés.
create table if not exists public.master_species_overrides (
  user_id uuid not null references public.profiles (id) on delete cascade,
  pokemon_id text not null check (char_length(pokemon_id) between 1 and 40),
  changes jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, pokemon_id)
);

alter table public.species_overrides enable row level security;
alter table public.restore_points enable row level security;
alter table public.master_species_overrides enable row level security;
revoke all on public.species_overrides, public.restore_points, public.master_species_overrides from public, anon, authenticated;

-- Le journal note aussi le retour à un point de restauration, le sac (objets ajoutés par un meneur, donnés, tenus), le
-- relâcher d'un Pokémon, les paliers du Pokédex, les rencontres et les captures.
alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture'));

-- Le Pokédex de chaque personnage (questionnaires 70 à 76), par identifiant de Pokémon du site : vu, possédé (un jour :
-- s'il ne l'a plus, il l'a « possédé précédemment »), chromatique (il en a eu un) et voulu. Possédé et chromatique sont
-- notés par la base dès qu'un Pokémon arrive chez le personnage (note_pokemon_in_pokedex).
create table if not exists public.character_pokedex (
  character_id uuid not null references public.characters (id) on delete cascade,
  pokemon_id text not null check (char_length(pokemon_id) between 1 and 40),
  seen boolean not null default false,
  owned boolean not null default false,
  shiny boolean not null default false,
  wanted boolean not null default false,
  primary key (character_id, pokemon_id)
);

-- Les paliers du Pokédex déjà récompensés (50 PtdR tous les 10 vus, 100 PtdR tous les 10 possédés, questionnaires 75
-- et 76), en nombre de dizaines : un palier perdu puis regagné ne redonne rien.
alter table public.characters add column if not exists pokedex_seen_reward integer not null default 0;
alter table public.characters add column if not exists pokedex_owned_reward integer not null default 0;

-- Le sac de chaque personnage (questionnaire 79) : le nom de l'objet (celui de la liste des objets du site) et sa
-- quantité. Pas de limite de place ni de quantité ; un objet épuisé n'a plus de ligne. Le Capstick n'y est pas : c'est
-- la case de la fiche (characters.capstick).
create table if not exists public.character_items (
  character_id uuid not null references public.characters (id) on delete cascade,
  item text not null check (char_length(item) between 1 and 60),
  quantity integer not null check (quantity between 1 and 1000000000),
  primary key (character_id, item)
);

-- Les objets nommés par un meneur hors de la liste des objets du site : la poche du sac où ils vont, choisie par le
-- meneur la première fois (une poche de la liste, ou une qu'il crée), pour tout le site (demande du 27/12/2026).
create table if not exists public.custom_items (
  item text primary key check (char_length(item) between 1 and 60),
  category text not null check (char_length(category) between 1 and 40),
  created_at timestamptz not null default now()
);

-- Un Pokémon capturé quand l'équipe est pleine, sans Capstick, reste dans sa Ball fermée (sans place dans l'équipe) tant
-- qu'il n'est pas numérisé vers le PC.
alter table public.character_pokemon add column if not exists sealed boolean not null default false;

-- Les rencontres de chaque zone (onglet de la zone dans le tableur, src/data/encounters.json) : le lieu (hautes herbes,
-- Pokémon visibles, dans l'eau), le moment (jour, nuit ; vide : toujours), la saison (printemps-été, automne-hiver ;
-- vide : toujours), le dé du bloc, la plage de ce dé et le Pokémon qu'elle donne, avec son niveau, ses types, s'il est
-- impossible à capturer avant l'amélioration finale du Capstick (légendaire, fabuleux, paradoxe) et la part de femelles
-- (vide : asexué). Écrites par « npm run rules:sql » (section 9).
create table if not exists public.encounter_slots (
  zone text not null check (char_length(zone) between 1 and 10),
  place text not null check (place in ('herbes', 'visible', 'eau')),
  period text not null default '' check (period in ('', 'jour', 'nuit')),
  season text not null default '' check (season in ('', 'printemps-ete', 'automne-hiver')),
  sides integer not null check (sides between 1 and 100000),
  roll_min integer not null check (roll_min >= 1),
  roll_max integer not null,
  form_id text not null check (char_length(form_id) between 1 and 40),
  level integer not null check (level between 1 and 1000),
  types text[] not null default '{}',
  restricted boolean not null default false,
  female_ratio numeric check (female_ratio between 0 and 1),
  primary key (zone, place, period, season, roll_min),
  check (roll_max between roll_min and sides)
);

-- La rencontre d'une table (une seule en cours à la fois), lancée par un meneur : le Pokémon sauvage tiré, ses PV
-- (null : au maximum), son statut, les tours écoulés (Chrono Ball), s'il a déjà été attaqué (Rapide Ball), le bonus de
-- capture du meneur (titre, Baie Nanab…), « veut rejoindre l'équipe ». Après un lancer raté, elle attend que le meneur
-- dise si le Pokémon reste, attaque ou fuit (awaiting). last_throw : le dernier lancer, que toute la table voit
-- (sans le jet). pending_throw : une seconde Ball lancée au même tour, qui attend que le meneur choisisse laquelle
-- compte (elle n'a pas encore quitté le sac). scanned_by : le personnage dont le joueur a scanné le Pokémon (ses types
-- sont alors visibles de toute la table).
create table if not exists public.table_encounters (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables (id) on delete cascade,
  zone text not null,
  place text not null,
  period text not null default '',
  season text not null default '',
  form_id text not null,
  level integer not null check (level between 1 and 1000),
  sex text check (sex in ('m', 'f')),
  shiny boolean not null default false,
  types text[] not null default '{}',
  restricted boolean not null default false,
  max_hp integer check (max_hp >= 1),
  hp integer check (hp >= 0),
  status text,
  turns integer not null default 0 check (turns between 0 and 1000),
  attacked boolean not null default false,
  bonus integer not null default 0 check (bonus between -100 and 100),
  wants_to_join boolean not null default false,
  awaiting boolean not null default false,
  reroll_request text,
  throws integer not null default 0,
  last_throw jsonb,
  pending_throw jsonb,
  scanned_by text,
  state text not null default 'active' check (state in ('active', 'captured', 'fled', 'ended')),
  started_by uuid references public.profiles (id) on delete set null,
  captured_by uuid references public.characters (id) on delete set null,
  pokemon_id uuid references public.character_pokemon (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists table_encounters_active on public.table_encounters (table_id) where state = 'active';
create index if not exists table_encounters_table on public.table_encounters (table_id, created_at);

alter table public.character_pokedex enable row level security;
alter table public.character_items enable row level security;
alter table public.encounter_slots enable row level security;
alter table public.table_encounters enable row level security;
alter table public.custom_items enable row level security;
revoke all on public.character_pokedex, public.character_items, public.encounter_slots, public.table_encounters,
  public.custom_items
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Fonctions internes

-- Comme en 0010 ; les PV de base d'une espèce modifiée pour tout le site priment sur ceux du Pokédex.
create or replace function public.hp_at_level(p_hp integer, p_form text, p_from integer, p_to integer)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when p_hp is null or b.base_hp is null or public.max_hp(b.base_hp, p_from) <= 0 then p_hp
    else least(public.max_hp(b.base_hp, p_to), round(p_hp::numeric * public.max_hp(b.base_hp, p_to) / public.max_hp(b.base_hp, p_from))::integer)
    end
  from (select coalesce(
    (select (o.changes -> 'baseStats' ->> 0)::integer from public.species_overrides o
      where o.pokemon_id = p_form and jsonb_typeof(o.changes -> 'baseStats') = 'array'),
    (select f.base_hp from public.pokemon_forms f where f.form_id = p_form)) as base_hp) b;
$$;

-- Les champs d'une modification d'espèce, nettoyés : « types » (un ou deux, différents, de 1 à 20 caractères),
-- « ability » (le talent, 200 caractères au plus ; vide : aucun), « description » (2 000 caractères au plus ; vide :
-- aucune), « baseStats » (six entiers de 1 à 999 : PV, Attaque, Défense, Attaque Spé., Défense Spé., Vitesse) et
-- « evolutions » (ce en quoi elle évolue, dix au plus : l'identifiant du Pokémon, le niveau de 1 à 1000 ou aucun, la
-- condition en 200 caractères au plus ; vide : elle n'évolue pas). Le reste est ignoré ; une modification sans aucun
-- de ces champs est refusée.
create or replace function public.clean_species_changes(p_changes jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_result jsonb := '{}'::jsonb;
  v_types jsonb;
begin
  if v_changes ? 'types' then
    -- Un « case » plutôt qu'un « or » : la longueur d'un tableau ne se lit que sur un tableau. Entre parenthèses, car
    -- la condition d'un « if » s'arrête sinon au premier « then ».
    if (case when jsonb_typeof(v_changes -> 'types') <> 'array' then true
        when jsonb_array_length(v_changes -> 'types') not between 1 and 2 then true
        else exists (select 1 from jsonb_array_elements(v_changes -> 'types') t
          where case when jsonb_typeof(t) <> 'string' then true else char_length(btrim(t #>> '{}')) not between 1 and 20 end) end) then
      raise exception 'Une espèce a un ou deux types.';
    end if;
    select jsonb_agg(to_jsonb(btrim(t #>> '{}')) order by n) into v_types
    from jsonb_array_elements(v_changes -> 'types') with ordinality as listed (t, n);
    if v_types ->> 0 = v_types ->> 1 then
      raise exception 'Les deux types d''une espèce sont différents.';
    end if;
    v_result := v_result || jsonb_build_object('types', v_types);
  end if;
  if v_changes ? 'ability' then
    if jsonb_typeof(v_changes -> 'ability') not in ('string', 'null') or char_length(btrim(coalesce(v_changes ->> 'ability', ''))) > 200 then
      raise exception 'Le talent a 200 caractères au plus.';
    end if;
    v_result := v_result || jsonb_build_object('ability',
      nullif(btrim(regexp_replace(coalesce(v_changes ->> 'ability', ''), '[[:cntrl:]]', ' ', 'g')), ''));
  end if;
  if v_changes ? 'description' then
    if jsonb_typeof(v_changes -> 'description') not in ('string', 'null') or char_length(btrim(coalesce(v_changes ->> 'description', ''))) > 2000 then
      raise exception 'La description a 2 000 caractères au plus.';
    end if;
    v_result := v_result || jsonb_build_object('description', nullif(btrim(coalesce(v_changes ->> 'description', '')), ''));
  end if;
  if v_changes ? 'baseStats' then
    if (case when jsonb_typeof(v_changes -> 'baseStats') <> 'array' then true
        when jsonb_array_length(v_changes -> 'baseStats') <> 6 then true
        else exists (select 1 from jsonb_array_elements(v_changes -> 'baseStats') s
          where case when jsonb_typeof(s) <> 'number' then true
            else (s #>> '{}')::numeric <> trunc((s #>> '{}')::numeric) or (s #>> '{}')::numeric not between 1 and 999 end) end) then
      raise exception 'Les statistiques de base sont six nombres entiers de 1 à 999.';
    end if;
    v_result := v_result || jsonb_build_object('baseStats', (
      select jsonb_agg(to_jsonb((s #>> '{}')::integer) order by n)
      from jsonb_array_elements(v_changes -> 'baseStats') with ordinality as listed (s, n)));
  end if;
  if v_changes ? 'evolutions' then
    if (case when jsonb_typeof(v_changes -> 'evolutions') <> 'array' then true
        when jsonb_array_length(v_changes -> 'evolutions') > 10 then true
        else exists (select 1 from jsonb_array_elements(v_changes -> 'evolutions') e
          where case
            when jsonb_typeof(e) <> 'object' then true
            when jsonb_typeof(e -> 'to') is distinct from 'string' then true
            when (e ->> 'to') !~ '^[A-Za-z0-9+/&?-]{1,40}$' then true
            when coalesce(jsonb_typeof(e -> 'condition'), 'null') not in ('string', 'null') then true
            when char_length(btrim(coalesce(e ->> 'condition', ''))) > 200 then true
            when coalesce(jsonb_typeof(e -> 'level'), 'null') = 'null' then false
            when jsonb_typeof(e -> 'level') <> 'number' then true
            else (e ->> 'level')::numeric <> trunc((e ->> 'level')::numeric) or (e ->> 'level')::numeric not between 1 and 1000
          end) end) then
      raise exception 'Une évolution mène à un Pokémon, à un niveau de 1 à 1000 ou sans niveau, avec une condition de 200 caractères au plus ; dix au plus.';
    end if;
    v_result := v_result || jsonb_build_object('evolutions', coalesce((
      select jsonb_agg(jsonb_build_object('to', e ->> 'to',
        'level', case when jsonb_typeof(e -> 'level') = 'number' then (e ->> 'level')::integer end,
        'condition', nullif(btrim(regexp_replace(coalesce(e ->> 'condition', ''), '[[:cntrl:]]', ' ', 'g')), '')) order by n)
      from jsonb_array_elements(v_changes -> 'evolutions') with ordinality as listed (e, n)), '[]'::jsonb));
  end if;
  if v_result = '{}'::jsonb then
    raise exception 'La modification d''espèce est vide.';
  end if;
  return v_result;
end;
$$;

-- Toutes les modifications d'espèce appliquées : identifiant du Pokémon → champs changés.
create or replace function public.species_overrides_json()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select jsonb_object_agg(o.pokemon_id, o.changes) from public.species_overrides o), '{}'::jsonb);
$$;

-- Les espèces comme un compte les voit : les modifications de tout le site, puis celles des meneurs de ses tables (le
-- compte lui-même, s'il est meneur ; d'un meneur à l'autre, la plus récente).
create or replace function public.effective_species_overrides(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with masters as (
    select distinct led.user_id
    from public.table_memberships mine
    join public.table_memberships led on led.table_id = mine.table_id and led.role = 'mj'
    where mine.user_id = p_user
  ), by_masters as (
    select distinct on (o.pokemon_id) o.pokemon_id, o.changes
    from public.master_species_overrides o join masters on masters.user_id = o.user_id
    order by o.pokemon_id, o.updated_at desc
  ), changed as (
    select s.pokemon_id from public.species_overrides s union select b.pokemon_id from by_masters b
  )
  select coalesce(jsonb_object_agg(changed.pokemon_id,
    coalesce((select s.changes from public.species_overrides s where s.pokemon_id = changed.pokemon_id), '{}'::jsonb)
    || coalesce((select b.changes from by_masters b where b.pokemon_id = changed.pokemon_id), '{}'::jsonb)), '{}'::jsonb)
  from changed;
$$;

-- Les champs changés d'une espèce là où joue un personnage : ceux de tout le site, puis ceux des meneurs de la table
-- (de toutes ses tables, sans table donnée ; d'un meneur à l'autre, la plus récente).
create or replace function public.species_changes_for(p_character uuid, p_table uuid, p_pokemon text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select s.changes from public.species_overrides s where s.pokemon_id = p_pokemon), '{}'::jsonb)
    || coalesce((
      select o.changes from public.master_species_overrides o
      join public.table_memberships m on m.user_id = o.user_id and m.role = 'mj'
      where o.pokemon_id = p_pokemon
        and (m.table_id = p_table or (p_table is null and m.table_id in (select public.character_tables(p_character))))
      order by o.updated_at desc limit 1), '{}'::jsonb);
$$;

-- Les modifications d'une espèce pour tout le site, refaites d'après les propositions encore appliquées, dans l'ordre
-- où elles l'ont été : après le refus de l'une d'elles.
create or replace function public.recompute_species_override(p_pokemon text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_changes jsonb := '{}'::jsonb;
  v_applied jsonb;
begin
  for v_applied in
    select s.species_change -> 'changes' from public.suggestions s
    where s.species_change ->> 'pokemonId' = p_pokemon and s.applied_at is not null and s.status = 'accepted'
    order by s.applied_at, s.created_at, s.id
  loop
    v_changes := v_changes || public.clean_species_changes(v_applied);
  end loop;
  if v_changes = '{}'::jsonb then
    delete from public.species_overrides where pokemon_id = p_pokemon;
  else
    insert into public.species_overrides (pokemon_id, changes) values (p_pokemon, v_changes)
    on conflict (pokemon_id) do update set changes = excluded.changes, updated_at = now();
  end if;
end;
$$;

-- Ce qu'un retour à un point de restauration remet : les données de la table, et chaque personnage qui y joue tel qu'il
-- est (sa ligne, sa fiche, ses PtdR et ses paliers du Pokédex compris ; ses Pokémon, de l'équipe, du PC et des Balls
-- fermées ; son sac ; son Pokédex, sans les « voulu », qui restent comme ils sont).
create or replace function public.table_snapshot(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries),
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', tc.character_id, 'addedAt', tc.added_at,
        'row', to_jsonb(c) - 'updated_at',
        'pokemon', coalesce((
          select jsonb_agg(to_jsonb(cp) order by cp.created_at, cp.id) from public.character_pokemon cp where cp.character_id = c.id), '[]'::jsonb),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object('item', i.item, 'quantity', i.quantity) order by i.item)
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

-- Crée un point de restauration de la table, avant ce qui va la changer ; n'en garde que les 50 derniers.
create or replace function public.add_restore_point(p_table uuid, p_reason text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.tables where id = p_table) then
    return;
  end if;
  insert into public.restore_points (table_id, reason, payload, event_id, snapshot)
  values (p_table, p_reason, coalesce(p_payload, '{}'::jsonb),
    (select max(e.id) from public.table_events e where e.table_id = p_table), public.table_snapshot(p_table));
  delete from public.restore_points r
  where r.table_id = p_table
    and r.id not in (select kept.id from public.restore_points kept where kept.table_id = p_table order by kept.id desc limit 50);
end;
$$;

-- Droit à l'effacement (relecture de Doc, 27/12/2026) : quand un compte est supprimé, ses personnages, leur fiche et
-- leurs Pokémon quittent aussi les copies des points de restauration, et lui la liste des membres qu'elles gardent.
-- Un personnage supprimé seul y reste, pour qu'un retour le ramène. Un déclencheur, pour toute suppression du compte.
create or replace function public.forget_profile_in_restore_points()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.restore_points r
  set snapshot = r.snapshot
    || jsonb_build_object('characters', coalesce((
      select jsonb_agg(c order by n) from jsonb_array_elements(r.snapshot -> 'characters') with ordinality as listed (c, n)
      where (c -> 'row' ->> 'user_id') is distinct from old.id::text), '[]'::jsonb))
    || jsonb_build_object('members', coalesce((
      select jsonb_agg(m order by n) from jsonb_array_elements(r.snapshot -> 'members') with ordinality as listed (m, n)
      where (m ->> 'userId') is distinct from old.id::text), '[]'::jsonb))
  where exists (select 1 from jsonb_array_elements(r.snapshot -> 'characters') c where c -> 'row' ->> 'user_id' = old.id::text)
     or exists (select 1 from jsonb_array_elements(r.snapshot -> 'members') m where m ->> 'userId' = old.id::text);
  return old;
end;
$$;

drop trigger if exists forget_profile_in_restore_points on public.profiles;
create trigger forget_profile_in_restore_points
  before delete on public.profiles
  for each row execute function public.forget_profile_in_restore_points();

-- Comme en 0007, avec un point de restauration avant l'arrivée du personnage dans la table.
create or replace function public.add_character_to_table(p_user uuid, p_character uuid, p_table uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_npc boolean;
  v_role text;
begin
  select npc into v_npc from public.characters where id = p_character and user_id = p_user;
  select m.role into v_role from public.table_memberships m where m.table_id = p_table and m.user_id = p_user;
  if v_role is null then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  if v_npc and v_role <> 'mj' then
    raise exception 'Un PNJ ne joue que dans les tables que vous menez.';
  end if;
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id is null) then
    raise exception 'Cette partie n''a plus de meneur : elle est figée jusqu''à ce qu''un meneur la reprenne.';
  end if;
  if not exists (select 1 from public.table_characters where table_id = p_table and character_id = p_character) then
    perform public.add_restore_point(p_table, 'character_added', jsonb_build_object(
      'characterName', coalesce((select sheet ->> 'name' from public.characters where id = p_character), '')));
    insert into public.table_characters (table_id, character_id) values (p_table, p_character)
    on conflict (table_id, character_id) do nothing;
  end if;
  if not v_npc then
    update public.table_memberships set active_character_id = p_character
    where table_id = p_table and user_id = p_user and active_character_id is null;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Le sexe du premier Pokémon

-- Comme en 0010 ; un premier Pokémon envoyé sans sexe en reçoit un, tiré par la base (une chance sur deux) : le site
-- le préremplit selon l'espèce, et le joueur peut le changer avant de valider. Le nouveau personnage reçoit les « voulu »
-- du compte.
create or replace function public.complete_character(p_token text, p_id uuid, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character public.characters%rowtype;
  v_starter jsonb;
  v_table uuid;
  v_level integer;
begin
  select * into v_character from public.characters where id = p_id and user_id = v_user for update;
  if v_character.id is null then
    raise exception 'Personnage introuvable.';
  end if;
  if not v_character.draft then
    raise exception 'Ce personnage est déjà créé.';
  end if;
  if coalesce(v_character.sheet ->> 'name', '') = '' then
    raise exception 'Le nom du dresseur est obligatoire.';
  end if;
  v_starter := v_character.sheet -> 'starter';
  if jsonb_typeof(v_starter) is distinct from 'object' then
    raise exception 'Le premier Pokémon est obligatoire.';
  end if;
  v_table := (v_character.sheet ->> 'tableId')::uuid;
  v_level := case (select t.scenario from public.tables t where t.id = v_table)
    when 'prologue2' then 1 when 'prologue1' then 2 else 5 end;
  if v_table is not null then
    perform public.add_character_to_table(v_user, p_id, v_table);
  end if;
  insert into public.character_pokemon (character_id, form_id, nickname, sex, level, shiny, moves, slot, starter, region)
  values (p_id, v_starter ->> 'pokemonId', coalesce(v_starter ->> 'nickname', ''),
    coalesce(v_starter ->> 'sex', case when random() < 0.5 then 'm' else 'f' end), v_level,
    (v_starter -> 'shiny' = 'true'::jsonb and public.is_any_master(v_user)) or floor(random() * 1000)::integer + 1 = 777,
    public.character_moves(case when jsonb_typeof(p_moves) = 'object' then p_moves -> v_level::text end, 4),
    1, true, '');
  update public.characters
  set draft = false, nuzlocke = coalesce(sheet -> 'nuzlocke' = 'true'::jsonb, false),
    sheet = public.clean_character_sheet(sheet, false), updated_at = now()
  where id = p_id;
  -- Les Pokémon que le compte a marqués « voulu » sans personnage rejoignent le Pokédex du nouveau personnage
  -- (questionnaire 74 ; section 8).
  if not v_character.npc then
    perform public.copy_account_wanted(v_user, p_id);
  end if;
  return public.character_json(p_id);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. L'export d'une table vers le tableur

-- Pour un meneur de la table seulement : la table, et les fiches entières des personnages qui y jouent (ceux dont le
-- joueur est encore membre), dans l'ordre de la liste de la table.
create or replace function public.export_table(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table peut l''exporter vers le tableur.';
  end if;
  return jsonb_build_object(
    'table', public.table_json(p_table),
    'characters', coalesce((
      select jsonb_agg(public.character_json(c.id) order by c.npc, public.pseudonyme_key(p.pseudonyme), c.created_at, c.id)
      from public.table_characters tc
      join public.characters c on c.id = tc.character_id
      join public.table_memberships m on m.table_id = tc.table_id and m.user_id = c.user_id
      join public.profiles p on p.id = c.user_id
      where tc.table_id = p_table), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Les modifications d'espèce de la boîte à propositions

-- Comme en 0005, avec la modification d'espèce que porte la proposition et le moment où elle a été appliquée. Seuls
-- les meneurs lisent ce qu'une modification d'espèce change (les types et les statistiques d'un Pokémon ne se montrent
-- pas à tous les joueurs) : les autres n'en voient qu'une ligne sans détail. Avec aussi (questionnaire 130, section 11)
-- la catégorie, le moment d'une modification par l'auteur et les pièces jointes : les blocs HTML et les extraits du
-- journal ne sont lus que des meneurs.
create or replace function public.list_suggestions(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_any_master(v_user);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'text', case when s.species_change is not null and not v_master
        then 'Modification d''espèce proposée par un meneur (détail réservé aux meneurs).' else s.text end,
      'category', s.category, 'createdAt', s.created_at, 'editedAt', s.edited_at,
      'status', s.status, 'answer', s.answer, 'answeredAt', s.answered_at,
      'speciesChange', case when v_master then s.species_change end, 'appliedAt', s.applied_at,
      'attachments', public.suggestion_attachments_for(s.attachments, v_master),
      'comments', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'text', c.text, 'createdAt', c.created_at) order by c.created_at)
        from public.suggestion_comments c where c.suggestion_id = s.id), '[]'::jsonb),
      'up', (select count(*) from public.suggestion_reactions r where r.suggestion_id = s.id and r.reaction = 'up'),
      'down', (select count(*) from public.suggestion_reactions r where r.suggestion_id = s.id and r.reaction = 'down'),
      'mine', (select r.reaction from public.suggestion_reactions r where r.suggestion_id = s.id and r.user_id = v_user)
    ) order by s.created_at desc)
    from public.suggestions s), '[]'::jsonb);
end;
$$;

-- Comme en 0005, avec le statut « Faite » (S24, questionnaire 130) ; une modification d'espèce ne se valide que par
-- « Appliquer », et n'est jamais « Faite ». Refusée une fois appliquée, elle est retirée de l'espèce : celle-ci
-- redevient ce que font les autres modifications encore appliquées (sinon, le Pokédex).
create or replace function public.answer_suggestion(p_token text, p_id uuid, p_status text, p_answer text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
  v_suggestion public.suggestions%rowtype;
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur répond à une proposition.';
  end if;
  if p_status is null or p_status not in ('accepted', 'done', 'refused') then
    raise exception 'Réponse inconnue.';
  end if;
  if char_length(v_answer) > 1000 then
    raise exception 'Le commentaire dépasse 1000 caractères.';
  end if;
  select * into v_suggestion from public.suggestions where id = p_id for update;
  if v_suggestion.id is null then
    raise exception 'Proposition introuvable.';
  end if;
  if v_suggestion.species_change is not null
     and (p_status = 'done' or (p_status = 'accepted' and v_suggestion.applied_at is null)) then
    raise exception 'Une modification d''espèce se valide par le bouton « Appliquer ».';
  end if;
  if v_suggestion.species_change is not null and p_status = 'refused' and v_suggestion.applied_at is not null then
    update public.suggestions set status = 'refused', answer = v_answer, answered_at = now(), applied_at = null where id = p_id;
    perform public.recompute_species_override(v_suggestion.species_change ->> 'pokemonId');
    return;
  end if;
  update public.suggestions set status = p_status, answer = v_answer, answered_at = now() where id = p_id;
end;
$$;

-- Un meneur propose une modification d'espèce pour tout le site : elle attend dans la boîte à propositions, avec le
-- texte que le site en écrit (ce qui change, avant → après), qu'un meneur l'applique. Anonyme, comme les autres.
create or replace function public.propose_species_change(p_token text, p_pokemon text, p_changes jsonb, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
  v_changes jsonb;
  v_row public.suggestions;
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur propose une modification d''espèce.';
  end if;
  if p_pokemon is null or p_pokemon !~ '^[A-Za-z0-9+/&?-]{1,40}$' then
    raise exception 'Pokémon inconnu.';
  end if;
  v_changes := public.clean_species_changes(p_changes);
  if v_text = '' then
    raise exception 'La proposition est vide.';
  end if;
  if char_length(v_text) > 2000 then
    raise exception 'La proposition dépasse 2000 caractères.';
  end if;
  insert into public.suggestions (text, species_change)
  values (v_text, jsonb_build_object('pokemonId', p_pokemon, 'changes', v_changes)) returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'text', v_row.text, 'createdAt', v_row.created_at, 'status', v_row.status,
    'answer', v_row.answer, 'answeredAt', v_row.answered_at, 'speciesChange', v_row.species_change, 'appliedAt', v_row.applied_at,
    'comments', '[]'::jsonb, 'up', 0, 'down', 0, 'mine', null);
end;
$$;

-- Le bouton « Appliquer » : un meneur applique à tout le site une modification d'espèce proposée. Ses champs
-- remplacent ceux de l'espèce pour tout le monde (les autres champs déjà modifiés restent), et la proposition est
-- validée. Rend les espèces comme ce meneur les voit désormais (effective_species_overrides).
create or replace function public.apply_species_change(p_token text, p_id uuid, p_answer text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
  v_suggestion public.suggestions%rowtype;
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur applique une modification d''espèce.';
  end if;
  if char_length(v_answer) > 1000 then
    raise exception 'Le commentaire dépasse 1000 caractères.';
  end if;
  select * into v_suggestion from public.suggestions where id = p_id for update;
  if v_suggestion.id is null then
    raise exception 'Proposition introuvable.';
  end if;
  if v_suggestion.species_change is null then
    raise exception 'Cette proposition n''est pas une modification d''espèce.';
  end if;
  if v_suggestion.applied_at is not null then
    raise exception 'Cette modification est déjà appliquée.';
  end if;
  insert into public.species_overrides (pokemon_id, changes)
  values (v_suggestion.species_change ->> 'pokemonId', public.clean_species_changes(v_suggestion.species_change -> 'changes'))
  on conflict (pokemon_id) do update
  set changes = public.species_overrides.changes || excluded.changes, updated_at = now();
  update public.suggestions set status = 'accepted', answer = v_answer, answered_at = now(), applied_at = now() where id = p_id;
  return public.effective_species_overrides(public.session_user_id(p_token));
end;
$$;

-- Les modifications d'espèce, pour tout compte connecté : celles de tout le site, puis celles des meneurs de ses
-- tables (effective_species_overrides). Le site les pose sur son Pokédex.
create or replace function public.load_species_overrides(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  return public.effective_species_overrides(public.session_user_id(p_token));
end;
$$;

-- Le mode édition du Pokédex : un meneur modifie une espèce pour les tables qu'il mène (ses champs remplacent ceux
-- qu'il avait déjà changés) ; sans champ (null ou {}), il revient à la version du site. Rend les espèces comme il les
-- voit désormais.
create or replace function public.set_master_species_change(p_token text, p_pokemon text, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_any_master(v_user) then
    raise exception 'Seul un meneur modifie une espèce pour ses tables.';
  end if;
  if p_pokemon is null or p_pokemon !~ '^[A-Za-z0-9+/&?-]{1,40}$' then
    raise exception 'Pokémon inconnu.';
  end if;
  if p_changes is null or p_changes = '{}'::jsonb or p_changes = 'null'::jsonb then
    delete from public.master_species_overrides where user_id = v_user and pokemon_id = p_pokemon;
  else
    insert into public.master_species_overrides (user_id, pokemon_id, changes)
    values (v_user, p_pokemon, public.clean_species_changes(p_changes))
    on conflict (user_id, pokemon_id) do update set changes = excluded.changes, updated_at = now();
  end if;
  return public.effective_species_overrides(v_user);
end;
$$;

-- Les modifications d'espèce qu'un meneur a faites pour ses tables : identifiant du Pokémon → champs changés.
create or replace function public.load_my_species_changes(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  return coalesce((select jsonb_object_agg(o.pokemon_id, o.changes) from public.master_species_overrides o where o.user_id = v_user), '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. Les points de restauration

-- Comme en 0007, avec un point de restauration avant de retirer le personnage de la table.
create or replace function public.set_character_table(p_token text, p_character uuid, p_table uuid, p_in boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_draft boolean;
begin
  select draft into v_draft from public.characters where id = p_character and user_id = v_user;
  if v_draft is null then
    raise exception 'Personnage introuvable.';
  end if;
  if v_draft then
    raise exception 'Terminez d''abord la création de ce personnage.';
  end if;
  if coalesce(p_in, false) then
    perform public.add_character_to_table(v_user, p_character, p_table);
    return;
  end if;
  if exists (select 1 from public.table_characters where table_id = p_table and character_id = p_character) then
    perform public.add_restore_point(p_table, 'character_removed', jsonb_build_object(
      'characterName', coalesce((select sheet ->> 'name' from public.characters where id = p_character), '')));
  end if;
  delete from public.table_characters where table_id = p_table and character_id = p_character;
  update public.table_memberships set active_character_id = null
  where table_id = p_table and active_character_id = p_character;
end;
$$;

-- Comme en 0007, avec un point de restauration dans chaque table où joue le personnage, avant sa suppression : un
-- retour à ce point le fait revenir, avec sa fiche et ses Pokémon, si son joueur est encore membre de la table.
create or replace function public.delete_character(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_name text;
begin
  select coalesce(sheet ->> 'name', '') into v_name from public.characters where id = p_id and user_id = v_user;
  if not found then
    raise exception 'Personnage introuvable.';
  end if;
  perform public.add_restore_point(t, 'character_deleted', jsonb_build_object('characterName', v_name))
  from public.character_tables(p_id) t;
  delete from public.characters where id = p_id and user_id = v_user;
end;
$$;

-- Comme en 0010, avec un point de restauration dans chaque table du personnage, avant l'évolution. Un joueur fait
-- évoluer son Pokémon dans sa lignée, une fois le niveau atteint : celle du Pokédex (allowed_evolutions), ou celle de
-- l'espèce modifiée pour tout le site ou par un meneur de la table (species_changes_for), qui la remplace.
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

-- Les points de restauration d'une table, du plus récent au plus ancien : pour ses meneurs seulement.
create or replace function public.list_restore_points(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table voit ses points de restauration.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'tableId', r.table_id, 'reason', r.reason, 'payload', r.payload,
      'createdAt', r.created_at) order by r.id desc)
    from public.restore_points r where r.table_id = p_table), '[]'::jsonb);
end;
$$;

-- Un meneur de la table revient à un de ses points de restauration : les données de la table, et les personnages qui
-- y jouaient (fiche, équipe, PC et Balls fermées, PtdR, sac, Pokédex sauf les « voulu »), redeviennent ceux du point ;
-- un personnage supprimé depuis revient. La rencontre en cours de la table ne change pas. L'état
-- d'avant le retour devient lui-même un point (le retour peut ainsi être défait), et le retour est noté dans le
-- journal. Un personnage dont le joueur a quitté la table ne change pas, ni ne revient. Un personnage qui joue aussi
-- dans d'autres tables y est tel que le point le remet : sa fiche est celle de son compte.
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
        title_bonuses = case when jsonb_typeof(v_row -> 'title_bonuses') = 'array'
          then array(select jsonb_array_elements_text(v_row -> 'title_bonuses')) else c.title_bonuses end,
        pokedex_seen_reward = coalesce((v_row ->> 'pokedex_seen_reward')::integer, c.pokedex_seen_reward),
        pokedex_owned_reward = coalesce((v_row ->> 'pokedex_owned_reward')::integer, c.pokedex_owned_reward),
        updated_at = now()
      where c.id = v_id and c.user_id = v_owner and not c.draft;
      continue when not found;
    else
      insert into public.characters (id, user_id, npc, draft, sheet, ptdr, expertise, nuzlocke, title, created_at, capstick, title_bonuses,
        pokedex_seen_reward, pokedex_owned_reward)
      values (v_id, v_owner, coalesce((v_row ->> 'npc')::boolean, false), false, coalesce(v_row -> 'sheet', '{}'::jsonb),
        coalesce((v_row ->> 'ptdr')::integer, 2000), coalesce(v_row ->> 'expertise', 'debutant'), coalesce((v_row ->> 'nuzlocke')::boolean, false),
        v_row ->> 'title', coalesce((v_row ->> 'created_at')::timestamptz, now()), coalesce((v_row ->> 'capstick')::boolean, false),
        case when jsonb_typeof(v_row -> 'title_bonuses') = 'array' then array(select jsonb_array_elements_text(v_row -> 'title_bonuses')) else '{}' end,
        coalesce((v_row ->> 'pokedex_seen_reward')::integer, 0), coalesce((v_row ->> 'pokedex_owned_reward')::integer, 0))
      on conflict (id) do nothing;
    end if;
    delete from public.character_pokemon where character_id = v_id;
    insert into public.character_pokemon (id, character_id, form_id, nickname, sex, level, hp, status, shiny, moves, held_item, slot, starter,
      region, created_at, form_moves, sealed)
    select (p ->> 'id')::uuid, v_id, p ->> 'form_id', coalesce(p ->> 'nickname', ''), p ->> 'sex', (p ->> 'level')::integer,
      (p ->> 'hp')::integer, p ->> 'status', coalesce((p ->> 'shiny')::boolean, false),
      case when jsonb_typeof(p -> 'moves') = 'array' then array(select jsonb_array_elements_text(p -> 'moves')) else '{}' end,
      p ->> 'held_item', (p ->> 'slot')::integer, coalesce((p ->> 'starter')::boolean, false), coalesce(p ->> 'region', ''),
      coalesce((p ->> 'created_at')::timestamptz, now()), case when jsonb_typeof(p -> 'form_moves') = 'object' then p -> 'form_moves' else '{}'::jsonb end,
      coalesce((p ->> 'sealed')::boolean, false)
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
      where d in ('sinnoh', 'S704', 'U328K')), '{}'),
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
-- 7. Les évolutions que la 0010 n'avait pas
--
-- Celles que le Pokédex donne une fois connues les formes de Sinnoh, les espèces qui se divisent en plusieurs formes
-- (Abo → Arbok noble, Arbok aventurier) et les évolutions et pré-évolutions ajoutées par Uneon (Aéromite → Millusion,
-- Pixune → Goupix). Écrites par « npm run rules:sql » (src/data/baseRules.ts) tant que la 0011 n'est pas appliquée.

-- <évolutions ajoutées>
-- 207 évolutions de plus.
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('U11', 'U12f', 12, array['Joyau Insecte'], 'Nv12, Joyau Insecte'),
('U11', 'U12m', 12, array['Joyau Insecte'], 'Nv12, Joyau Insecte'),
('U16', 'U16+1E', 18, array['Pierre Aube', 'Pierre Foudre', 'Pierre Feu', 'Pierre Glace'], 'Nv18, Pierre Aube, Pierre Foudre, Pierre Feu, Pierre Glace'),
('U16', 'U16+1F', 18, array['Pierre Aube', 'Pierre Foudre', 'Pierre Feu', 'Pierre Glace'], 'Nv18, Pierre Aube, Pierre Foudre, Pierre Feu, Pierre Glace'),
('U16', 'U16+1G', 18, array['Pierre Aube', 'Pierre Foudre', 'Pierre Feu', 'Pierre Glace'], 'Nv18, Pierre Aube, Pierre Foudre, Pierre Feu, Pierre Glace'),
('U16+1E', 'U16+2E', 40, array['Pierre Foudre'], 'Nv40, Pierre Foudre'),
('U16+1F', 'U16+2F', 40, array['Pierre Feu'], 'Nv40, Pierre Feu'),
('U16+1G', 'U16+2G', 40, array['Pierre Glace'], 'Nv40, Pierre Glace'),
('U23', 'U24E', 22, array['Pierre Eau ou Pierre Feu'], 'Nv22, Pierre Eau ou Pierre Feu'),
('U23', 'U24F', 22, array['Pierre Eau ou Pierre Feu'], 'Nv22, Pierre Eau ou Pierre Feu'),
('U37-1', 'U37', 10, array['Pierre Nuit'], 'Nv10, Pierre Nuit'),
('U49', 'U49+1', 40, array['Joyau Insecte'], 'Nv40, Joyau Insecte'),
('U51', 'U51+1', 40, array['Pierre Plante'], 'Nv40, Pierre Plante'),
('S66', 'S67', 28, array['Protecteur'], 'Nv28, Protecteur'),
('S67', 'S68', 36, array['Joyau Psy'], 'Nv36, Joyau Psy'),
('U78', 'U78+1', 40, array['Pierre Aube'], 'Nv40, Pierre Aube'),
('U79', 'U80R', null, '{}', 'Kokiyas de rivière à la queue ou Pierre Eau, Kokiyas de mer à la queue ou Pierre Nuit, Kokiyas de rivière à la tête ou Pierre Éclat, Kokiyas de mer à la tête ou Pierre Lune'),
('U79', 'U80M', null, '{}', 'Kokiyas de rivière à la queue ou Pierre Eau, Kokiyas de mer à la queue ou Pierre Nuit, Kokiyas de rivière à la tête ou Pierre Éclat, Kokiyas de mer à la tête ou Pierre Lune'),
('U79', 'U199R', null, '{}', 'Kokiyas de rivière à la queue ou Pierre Eau, Kokiyas de mer à la queue ou Pierre Nuit, Kokiyas de rivière à la tête ou Pierre Éclat, Kokiyas de mer à la tête ou Pierre Lune'),
('U79', 'U199M', null, '{}', 'Kokiyas de rivière à la queue ou Pierre Eau, Kokiyas de mer à la queue ou Pierre Nuit, Kokiyas de rivière à la tête ou Pierre Éclat, Kokiyas de mer à la tête ou Pierre Lune'),
('U83', 'U83+1', 28, array['Pierre Feu'], 'Nv28, Pierre Feu'),
('U87m', 'U87m+1', 40, array['Pierre Eau'], 'Nv40, Pierre Eau'),
('U87f', 'U87f+1', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U91', 'U91+1', 40, array['Protecteur'], 'Nv40, Protecteur'),
('U208', 'U208+1', 42, array['Pierre Glace'], 'Nv42, Pierre Glace'),
('U97N', 'U97+1', 48, array['Pierre Nuit'], 'Nv48, Pierre Nuit'),
('U99', 'U99+1', 38, array['Roche Royale'], 'Nv38, Roche Royale'),
('U103', 'U103+1', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U104', 'U104+1', 28, array['Peau Métal', 'Pierre Nuit'], 'Nv28, Peau Métal, ou K.O. dans le Cimetière Rance, Pierre Nuit'),
('S108', 'S463', 30, array['Pierre Eau'], 'Nv30, Pierre Eau'),
('U110', 'U110+1', 42, array['Pierre Feu'], 'Nv42, Pierre Feu'),
('U111', 'U111+1', 38, array['Roche Royale', 'Peau Métal'], 'Nv38, Roche Royale, Peau Métal, OHKO'),
('U111S', 'U111+1', 38, array['Pierre Nuit'], 'Nv38, Pierre Nuit'),
('U115-1', 'U115m', 14, array['Pierre Ovale', 'Pierre Nuit'], 'Nv14, Pierre Ovale, Pierre Nuit'),
('U115-1', 'U115f', 14, array['Pierre Ovale', 'Pierre Nuit'], 'Nv14, Pierre Ovale, Pierre Nuit'),
('U439', 'U122f', 12, array['Joyau Psy'], 'Nv12, Joyau Psy'),
('U439', 'U122m', 12, array['Joyau Psy'], 'Nv12, Joyau Psy'),
('U124', 'U124+1', 40, array['Pierre Glace'], 'Nv40, Pierre Glace'),
('U128', 'U128+1', 40, array['Pierre Nuit'], 'Nv40, Pierre Nuit'),
('U139', 'U139+1', 38, array['Pierre Eau'], 'Nv38, Pierre Eau'),
('U164', 'U164+1', 40, array['Pierre Lune'], 'Nv40, Pierre Lune'),
('U166', 'U166+1', 30, array['Pierre Éclat'], 'Nv30, Pierre Éclat'),
('U175', 'U176f', 22, array['Pierre Éclat', 'Écaille Draco'], 'Nv22, Pierre Éclat, Écaille Draco'),
('U175', 'U176m', 22, array['Pierre Éclat', 'Écaille Draco'], 'Nv22, Pierre Éclat, Écaille Draco'),
('U424', 'U424+1', 42, array['Pierre Nuit'], 'Nv42, Pierre Nuit'),
('U192f', 'U192+1f', 30, array['Pierre Feu'], 'Nv30, Pierre Feu'),
('U192m', 'U192+1m', 30, array['Sachet Senteur'], 'Nv30, Sachet Senteur'),
('U203', 'U981F', 32, array['Pierre Éclat', 'Pierre Lune'], 'Nv32, Pierre Éclat, Pierre Lune'),
('U203', 'U981T', 32, array['Pierre Éclat', 'Pierre Lune'], 'Nv32, Pierre Éclat, Pierre Lune'),
('U206', 'U982f', 33, array['Écaille Draco'], 'Nv33, Écaille Draco'),
('U206', 'U982m', 33, array['Écaille Draco'], 'Nv33, Écaille Draco'),
('U982f', 'U982+1', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U982m', 'U982+1', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U213', 'U213+1', 25, array['Pierre Nuit'], 'Nv25, Pierre Nuit'),
('U227', 'U227+1', 25, array['Pierre Foudre'], 'Nv25, Pierre Foudre'),
('U234-1', 'U234', 10, array['Pierre Glace'], 'Nv10, Pierre Glace'),
('S246', 'S247', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('S247', 'S248', 55, array['Peau Métal'], 'Nv55, Peau Métal'),
('U262', 'U262+1', 30, array['Pierre Lune'], 'Nv30, Pierre Lune'),
('U271', 'U272m', 30, array['Pierre Nuit'], 'Nv30, Pierre Nuit'),
('U271', 'U272f', 30, array['Pierre Nuit'], 'Nv30, Pierre Nuit'),
('U277', 'U277+1', 40, array['Pierre Aube'], 'Nv40, Pierre Aube'),
('U279', 'U279+1', 36, array['Pierre Lune'], 'Nv36, Pierre Lune'),
('U281T', 'U475C', 30, array['Pierre Éclat', 'Peau Métal'], 'Nv30, Pierre Éclat, Peau Métal'),
('U281T', 'U475F', 30, array['Pierre Éclat', 'Peau Métal'], 'Nv30, Pierre Éclat, Peau Métal'),
('U303', 'U303+1', 37, array['Pierre Lune'], 'Nv37, Pierre Lune'),
('U313F', 'U313+1', 24, array['Protecteur'], 'Nv24, Protecteur'),
('U314I', 'U314+1', 24, array['Joyau Insecte'], 'Nv24, Joyau Insecte'),
('U321', 'U321+1', 46, array['Pierre Glace'], 'Nv46, Pierre Glace'),
('U332', 'U332+1', 40, array['Pierre Lune'], 'Nv40, Pierre Lune'),
('U340', 'U340+1', 40, array['Pierre Lune'], 'Nv40, Pierre Lune'),
('U342', 'U342+1', 42, array['Pierre Glace'], 'Nv42, Pierre Glace'),
('U353', 'U353+1', 38, array['Pierre Nuit'], 'Nv38, Pierre Nuit'),
('U357-1', 'U357f', 22, array['Pierre Eau ou Écaille Draco'], 'Nv22, Pierre Eau ou Écaille Draco'),
('U357-1', 'U357m', 22, array['Pierre Eau ou Écaille Draco'], 'Nv22, Pierre Eau ou Écaille Draco'),
('U358', 'U358+1', 36, array['Joyau Psy'], 'Nv36, Joyau Psy'),
('U370', 'U370+1', 26, array['Pierre Eau'], 'Nv26, Pierre Eau'),
('U402', 'U402+1', 28, array['Joyau Insecte'], 'Nv28, Joyau Insecte'),
('U415', 'U415+1', 20, array['Joyau Insecte', 'Pierre Feu'], 'Nv20, Joyau Insecte, Pierre Feu'),
('U434', 'U435f', 34, array['Sachet Senteur ou Protecteur'], 'Nv34, Sachet Senteur ou Protecteur'),
('U434', 'U435m', 34, array['Sachet Senteur ou Protecteur'], 'Nv34, Sachet Senteur ou Protecteur'),
('U441', 'U441+1', 30, array['Pierre Aube'], 'Nv30, Pierre Aube'),
('U510', 'U510+1', 36, array['Joyau Psy'], 'Nv36, Joyau Psy'),
('S524', 'S525', 24, array['Roche Royale'], 'Nv24, Roche Royale'),
('S525', 'S526', 40, array['Pierre Feu'], 'Nv40, Pierre Feu'),
('U528', 'U528+1', 40, array['Écaille Draco'], 'Nv40, Écaille Draco'),
('U529-1', 'U529', 10, array['Bloc de Tourbe'], 'Nv10, Bloc de Tourbe'),
('U556', 'U556+1', 32, array['Pierre Plante'], 'Nv32, Pierre Plante'),
('U561-1', 'U561', 20, array['Joyau Psy'], 'Nv20, Joyau Psy'),
('U581', 'U581+1', 46, array['Pierre Aube'], 'Nv46, Pierre Aube'),
('U587-1', 'U587', 10, array['Pierre Lune'], 'Nv10, Pierre Lune'),
('U587', 'U587+1', 38, array['Pierre Foudre'], 'Nv38, Pierre Foudre'),
('U621-1S', 'U621S', 20, array['Écaille Draco'], 'Nv20, Écaille Draco'),
('U621-1R', 'U621R', 20, array['Écaille Draco'], 'Nv20, Écaille Draco'),
('U621S', 'U621+1', 56, array['Roche Royale'], 'Nv56, Roche Royale'),
('U621R', 'U621+1', 56, array['Roche Royale'], 'Nv56, Roche Royale'),
('S622', 'S623', 43, array['Peau Métal'], 'Nv43, Peau Métal'),
('U667', 'U668f', 36, array['Joyau Psy'], 'Nv36, Joyau Psy'),
('U667', 'U668m', 36, array['Joyau Psy'], 'Nv36, Joyau Psy'),
('U702', 'U702+1', 20, array['Pierre Glace'], 'Nv20, Pierre Glace'),
('S704', 'S705', 32, array['Roche Royale'], 'Nv32, Roche Royale'),
('S705', 'S706', 50, array['Pierre Feu', 'Roche Royale'], 'Nv50, Pierre Feu, Roche Royale'),
('U707', 'U707+1', 28, array['Pierre Nuit'], 'Nv28, Pierre Nuit'),
('U735', 'U735+1', 34, array['Pierre Lune'], 'Nv34, Pierre Lune'),
('U756', 'U756+1m', 40, array['Pierre Plante', 'Sachet senteur'], 'Nv40, Pierre Plante, Sachet senteur'),
('U756', 'U756+1f', 40, array['Pierre Plante', 'Sachet senteur'], 'Nv40, Pierre Plante, Sachet senteur'),
('U757', 'U758f', 33, array['Pierre Eau', 'Pierre Feu'], 'Nv33, Pierre Eau, Pierre Feu'),
('U757', 'U758m', 33, array['Pierre Eau', 'Pierre Feu'], 'Nv33, Pierre Eau, Pierre Feu'),
('S757', 'S758', 33, array['Pierre Glace'], 'Nv33, Pierre Glace'),
('U774', 'U774+1', 30, array['Écaille Draco'], 'Nv30, Écaille Draco'),
('U781', 'U781+1', 50, array['Peau Métal'], 'Nv50, Peau Métal'),
('U781+1', 'U781+2', 80, array['Pierre Nuit'], 'Nv80, Pierre Nuit'),
('U827', 'U828P', 20, array['Pierre Ovale'], 'Nv20, Pierre Ovale'),
('U827', 'U828T', 20, array['Pierre Ovale'], 'Nv20, Pierre Ovale'),
('U830', 'U830+1', 32, array['Pierre Éclat'], 'Nv32, Pierre Éclat'),
('U832', 'U832+1', 38, array['Pierre Plante'], 'Nv38, Pierre Plante'),
('U840', 'U842', null, '{}', 'Montée de niveau avec Pitrouille ou Écaille Draco ; Montée de niveau avec Cacnea ou Pierre Nuit ; Ou les deux'),
('U840', 'U1011', null, '{}', 'Montée de niveau avec Pitrouille ou Écaille Draco ; Montée de niveau avec Cacnea ou Pierre Nuit ; Ou les deux'),
('U1011', 'U1019', 45, array['Écaille Draco'], 'Nv45, Écaille Draco'),
('U843', 'U844', 36, array['Pierre Feu'], 'Nv36, Pierre Feu'),
('U846', 'U847', 28, array['Pierre Eau'], 'Nv28, Pierre Eau'),
('U848', 'U849', 30, array['Pierre Foudre'], 'Nv30, Pierre Foudre'),
('U850', 'U851', 28, array['Sachet Senteur'], 'Nv28, Sachet Senteur'),
('U852', 'U853', 35, array['Pierre Eau'], 'Nv35, Pierre Eau'),
('U854m', 'U855m', 34, array['Joyau Psy'], 'Nv34, Joyau Psy'),
('U854f', 'U855f', 34, array['Pierre Éclat'], 'Nv34, Pierre Éclat'),
('U856m', 'U857m', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U856f', 'U857f', 30, array['Pierre Éclat'], 'Nv30, Pierre Éclat'),
('U857m', 'U858m', 42, array['Pierre Éclat'], 'Nv42, Pierre Éclat'),
('U857f', 'U858f', 42, array['Pierre Feu'], 'Nv42, Pierre Feu'),
('U859N', 'U860N', 30, array['Pierre Lune'], 'Nv30, Pierre Lune'),
('U859J', 'U860J', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U860N', 'U861N', 42, array['Pierre Lune'], 'Nv42, Pierre Lune'),
('U860J', 'U861J', 42, array['Roche Royale'], 'Nv42, Roche Royale'),
('U868', 'U869', 28, array['Pierre Glace'], 'Nv28, Pierre Glace'),
('U869', 'U869+1', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U872', 'U873', 30, array['Joyau Insecte'], 'Nv30, Joyau Insecte'),
('U877J', 'U877+1J', 22, array['Pierre Lune'], 'Nv22, Pierre Lune'),
('U877N', 'U877+1N', 22, array['Pierre Lune'], 'Nv22, Pierre Lune'),
('U878', 'U879', 32, array['Pierre Ovale'], 'Nv32, Pierre Ovale'),
('U884-1', 'U884', 25, array['Roche Royale'], 'Nv25, Roche Royale'),
('U884', 'U1018', 60, array['Pierre Éclat'], 'Nv60, Pierre Éclat'),
('U885', 'U886', 36, array['Pierre Eau'], 'Nv36, Pierre Eau'),
('U886', 'U887', 52, array['Écaille Draco'], 'Nv52, Écaille Draco'),
('U891', 'U892F', null, '{}', 'Rouleau du Feu ou Rouleau du Dragon'),
('U891', 'U892D', null, '{}', 'Rouleau du Feu ou Rouleau du Dragon'),
('U906', 'U907', 16, array['Pierre Plante'], 'Nv16, Pierre Plante'),
('U907', 'U908', 36, array['Pierre Éclat'], 'Nv36, Pierre Éclat'),
('U909', 'U910', 16, array['Pierre Nuit'], 'Nv16, Pierre Nuit'),
('U910', 'U911', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U912', 'U913', 16, array['Pierre Aube'], 'Nv16, Pierre Aube'),
('U913', 'U914', 36, array['Pierre Lune'], 'Nv36, Pierre Lune'),
('U915', 'U916m', 20, array['Pierre Aube', 'Bloc de Tourbe'], 'Nv20, Pierre Aube, Bloc de Tourbe'),
('U915', 'U916f', 20, array['Pierre Aube', 'Bloc de Tourbe'], 'Nv20, Pierre Aube, Bloc de Tourbe'),
('U917', 'U918', 18, array['Peau Métal'], 'Nv18, Peau Métal'),
('U919', 'U920H', 26, array['Protecteur', 'Pierre Lune'], 'Nv26, Protecteur, Pierre Lune'),
('U919', 'U920N', 26, array['Protecteur', 'Pierre Lune'], 'Nv26, Protecteur, Pierre Lune'),
('U921', 'U922', 18, array['Pierre Glace'], 'Nv18, Pierre Glace'),
('U922', 'U923', 36, array['Pierre Glace'], 'Nv36, Pierre Glace'),
('U924J', 'U925J', 26, array['Joyau Psy'], 'Nv26, Joyau Psy'),
('U924N', 'U925N', 26, array['Sachet Senteur'], 'Nv26, Sachet Senteur'),
('U926', 'U927', 26, array['Pierre Ovale'], 'Nv26, Pierre Ovale'),
('U927', 'U927+1', 40, array['Pierre Feu'], 'Nv40, Pierre Feu'),
('U928', 'U929', 25, array['Pierre Plante'], 'Nv25, Pierre Plante'),
('U929', 'U930', 35, array['Pierre Lune'], 'Nv35, Pierre Lune'),
('U931', 'U931+1', 33, array['Pierre Lune'], 'Nv33, Pierre Lune'),
('U932m', 'U933m', 24, array['Pierre Glace'], 'Nv24, Pierre Glace'),
('U932f', 'U933f', 24, array['Peau Métal'], 'Nv24, Peau Métal'),
('U933m', 'U934m', 38, array['Pierre Glace'], 'Nv38, Pierre Glace'),
('U933f', 'U934f', 38, array['Peau Métal'], 'Nv38, Peau Métal'),
('U935', 'U936', 50, array['Armure enflammée', 'Casque kabuto'], 'Nv50 au Cimetière Rance, Armure enflammée, Lance électrique, Casque kabuto, Shuriken sombres, ou niveau 50 en fusionnant avec Trépa ou Rexilius ou Gardevoir'),
('U935', 'U937', 50, array['Armure enflammée', 'Casque kabuto'], 'Nv50 au Cimetière Rance, Armure enflammée, Lance électrique, Casque kabuto, Shuriken sombres, ou niveau 50 en fusionnant avec Trépa ou Rexilius ou Gardevoir'),
('S935', 'S936', 50, '{}', 'Gants glacés anciens, Bottes glacées anciennes, Bouclier brûlant ancien, Cape glacée ancienne, Heaume glacé ancien, l''Aile glacée ancienne, ou niveau 50 en fusionnant avec Hexagel'),
('S935', 'S937', 50, '{}', 'Gants glacés anciens, Bottes glacées anciennes, Bouclier brûlant ancien, Cape glacée ancienne, Heaume glacé ancien, l''Aile glacée ancienne, ou niveau 50 en fusionnant avec Hexagel'),
('U938', 'U939', 20, array['Pierre Foudre'], 'Nv20, Pierre Foudre'),
('U940', 'U941', 26, array['Pierre Aube'], 'Nv26, Pierre Aube'),
('U942', 'U943', 28, array['Pierre Ovale'], 'Nv28, Pierre Ovale'),
('U944', 'U945', 26, array['Pierre Lune'], 'Nv26, Pierre Lune'),
('U945', 'U945+1', 38, array['Sachet Senteur'], 'Nv38, Sachet Senteur'),
('U946-1', 'U946', 12, array['Bloc de Tourbe'], 'Nv12, Bloc de Tourbe'),
('U946', 'U947', 32, array['Pierre Lune'], 'Nv32, Pierre Lune'),
('U948', 'U949', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U951', 'U952', 28, array['Pierre Plante'], 'Nv28, Pierre Plante'),
('U953', 'U954', 24, array['Pierre Eau'], 'Nv24, Pierre Eau'),
('U955', 'U956', 32, array['Pierre Nuit'], 'Nv32, Pierre Nuit'),
('U957J', 'U958J', 24, array['Pierre Lune'], 'Nv24, Pierre Lune'),
('U957N', 'U958N', 24, array['Pierre Nuit'], 'Nv24, Pierre Nuit'),
('U958J', 'U959J', 40, array['Peau Métal'], 'Nv40, Peau Métal'),
('U958N', 'U959N', 40, array['Peau Métal'], 'Nv40, Peau Métal'),
('U960', 'U961', 26, array['Pierre Eau'], 'Nv26, Pierre Eau'),
('U963', 'U964', 38, array['Pierre Lune'], 'Nv38, Pierre Lune'),
('U965', 'U966', 35, array['Pierre Feu'], 'Nv35, Pierre Feu'),
('U966', 'U966+1', 50, array['Peau Métal'], 'Nv50, Peau Métal'),
('U969', 'U970', 34, array['Pierre Aube'], 'Nv34, Pierre Aube'),
('U971J', 'U972J', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U971N', 'U972N', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U974R', 'U975G', 34, array['Protecteur'], 'Nv34, Protecteur'),
('U974R', 'U975Tm', 34, array['Protecteur'], 'Nv34, Protecteur'),
('U974R', 'U975Tf', 34, array['Protecteur'], 'Nv34, Protecteur'),
('U974M', 'U975G', 32, array['Pierre Lune ou Pierre Feu'], 'Nv32, Pierre Lune ou Pierre Feu')
on conflict (from_form, to_form) do update set level = excluded.level, items = excluded.items, condition = excluded.condition;
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('U974M', 'U975Tm', 32, array['Pierre Lune ou Pierre Feu'], 'Nv32, Pierre Lune ou Pierre Feu'),
('U974M', 'U975Tf', 32, array['Pierre Lune ou Pierre Feu'], 'Nv32, Pierre Lune ou Pierre Feu'),
('U976', 'U976+1', 38, array['Pierre Eau'], 'Nv38, Pierre Eau'),
('U996', 'U997', 35, array['Écaille Draco'], 'Nv35, Écaille Draco'),
('U997', 'U998', 54, array['Écaille Draco'], 'Nv54, Écaille Draco'),
('U999', 'U1000', 80, '{}', 'Nv80 ou 1 bonbon de chaque lieu'),
('U999N', 'U1000', 80, '{}', 'Nv80 ou 1 bonbon de chaque lieu')
on conflict (from_form, to_form) do update set level = excluded.level, items = excluded.items, condition = excluded.condition;
-- </évolutions ajoutées>

-- ---------------------------------------------------------------------------------------------------------
-- 8. Le Pokédex de chaque personnage (questionnaires 70 à 76)

-- Un identifiant de Pokémon du site, tel que le site les écrit (« U4 », « U129Rm », « 0025 », « U16+1E »…).
create or replace function public.pokemon_id_ok(p_id text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_id ~ '^[A-Za-z0-9+/&?-]{1,40}$', false);
$$;

-- Un Pokémon arrive chez un personnage (capture, création, évolution, changement de forme, retour à un point…) : son
-- espèce devient « possédée » dans le Pokédex du personnage, et chromatique s'il l'est. L'espèce d'avant une évolution
-- reste possédée : le site la montre « possédée précédemment ». Quand un meneur retire la chromaticité d'un Pokémon,
-- l'étoile ne reste que si le personnage en a un autre chromatique de la même espèce.
create or replace function public.note_pokemon_in_pokedex()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.character_pokedex (character_id, pokemon_id, owned, shiny)
  values (new.character_id, new.form_id, true, new.shiny)
  on conflict (character_id, pokemon_id) do update
    set owned = true, shiny = public.character_pokedex.shiny or excluded.shiny;
  if tg_op = 'UPDATE' and old.shiny and not new.shiny and old.character_id = new.character_id and old.form_id = new.form_id then
    update public.character_pokedex d set shiny = exists (
      select 1 from public.character_pokemon cp
      where cp.character_id = new.character_id and cp.form_id = new.form_id and cp.shiny)
    where d.character_id = new.character_id and d.pokemon_id = new.form_id;
  end if;
  return null;
end;
$$;

drop trigger if exists note_pokemon_in_pokedex on public.character_pokemon;
create trigger note_pokemon_in_pokedex
  after insert or update of form_id, shiny, character_id on public.character_pokemon
  for each row execute function public.note_pokemon_in_pokedex();

-- Les « voulu » du compte (marqués sans personnage, gardés dans ses réglages) rejoignent le Pokédex d'un de ses
-- personnages.
create or replace function public.copy_account_wanted(p_user uuid, p_character uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.character_pokedex (character_id, pokemon_id, wanted)
  select p_character, w.id, true
  from public.user_settings s
  cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(s.data -> 'wanted') = 'array' then s.data -> 'wanted' else '[]'::jsonb end) as w (id)
  where s.user_id = p_user and public.pokemon_id_ok(w.id)
  on conflict (character_id, pokemon_id) do update set wanted = true;
$$;

-- Les récompenses du Pokédex d'un personnage (questionnaires 75 et 76) : 50 PtdR tous les 10 vus (une espèce possédée,
-- même précédemment, compte comme vue), 100 PtdR tous les 10 possédés actuellement (une fois par forme, même avec
-- plusieurs individus ; dans l'équipe, au PC ou dans une Ball fermée). Un palier déjà récompensé ne rapporte plus rien,
-- même perdu puis regagné. Chaque palier atteint est noté au journal. Pas pour un PNJ.
create or replace function public.pokedex_rewards(p_author uuid, p_character uuid, p_from uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_character public.characters%rowtype;
  v_owned integer;
  v_seen integer;
begin
  select * into v_character from public.characters where id = p_character for update;
  if v_character.id is null or v_character.npc or v_character.draft then
    return;
  end if;
  select count(distinct cp.form_id) into v_owned from public.character_pokemon cp where cp.character_id = p_character;
  select count(*) into v_seen from public.character_pokedex d where d.character_id = p_character and (d.seen or d.owned);
  if v_seen / 10 > v_character.pokedex_seen_reward then
    update public.characters
    set ptdr = ptdr + 50 * (v_seen / 10 - v_character.pokedex_seen_reward), pokedex_seen_reward = v_seen / 10, updated_at = now()
    where id = p_character;
    perform public.log_character_event(p_author, p_character, p_from, 'pokedex', jsonb_build_object(
      'kind', 'seen', 'count', (v_seen / 10) * 10, 'ptdr', 50 * (v_seen / 10 - v_character.pokedex_seen_reward)));
  end if;
  if v_owned / 10 > v_character.pokedex_owned_reward then
    update public.characters
    set ptdr = ptdr + 100 * (v_owned / 10 - v_character.pokedex_owned_reward), pokedex_owned_reward = v_owned / 10, updated_at = now()
    where id = p_character;
    perform public.log_character_event(p_author, p_character, p_from, 'pokedex', jsonb_build_object(
      'kind', 'owned', 'count', (v_owned / 10) * 10, 'ptdr', 100 * (v_owned / 10 - v_character.pokedex_owned_reward)));
  end if;
end;
$$;

-- Un Pokémon sauvage paraît à une table : il devient « vu » dans le Pokédex du personnage actif de chaque membre, à
-- partir du palier Confirmé (questionnaires 71 et 72 ; au palier Débutant, seuls le scanner et l'appareil photo du
-- Smartphone le feront). Les paliers atteints rapportent leurs PtdR.
create or replace function public.mark_pokedex_seen(p_author uuid, p_table uuid, p_pokemon text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_character uuid;
begin
  for v_character in
    select c.id from public.table_memberships m
    join public.characters c on c.id = m.active_character_id and c.user_id = m.user_id
    where m.table_id = p_table and not c.npc and not c.draft and c.expertise <> 'debutant'
    order by c.id
  loop
    insert into public.character_pokedex (character_id, pokemon_id, seen) values (v_character, p_pokemon, true)
    on conflict (character_id, pokemon_id) do update set seen = true;
    perform public.pokedex_rewards(p_author, v_character, p_table);
  end loop;
end;
$$;

-- Les Pokémon déjà chez les personnages : leurs espèces sont possédées (et chromatiques s'il y a lieu).
insert into public.character_pokedex (character_id, pokemon_id, owned, shiny)
select cp.character_id, cp.form_id, true, bool_or(cp.shiny)
from public.character_pokemon cp
where char_length(cp.form_id) between 1 and 40
group by cp.character_id, cp.form_id
on conflict (character_id, pokemon_id) do update set owned = true, shiny = public.character_pokedex.shiny or excluded.shiny;

-- Les « voulu » déjà marqués par chaque compte rejoignent le Pokédex de ses personnages (pas de ses PNJ).
insert into public.character_pokedex (character_id, pokemon_id, wanted)
select c.id, w.id, true
from public.characters c
join public.user_settings s on s.user_id = c.user_id
cross join lateral jsonb_array_elements_text(
  case when jsonb_typeof(s.data -> 'wanted') = 'array' then s.data -> 'wanted' else '[]'::jsonb end) as w (id)
where not c.npc and not c.draft and public.pokemon_id_ok(w.id)
on conflict (character_id, pokemon_id) do update set wanted = true;

-- Les paliers déjà atteints par les personnages existants ne rapportent rien après coup.
update public.characters c set
  pokedex_owned_reward = greatest(c.pokedex_owned_reward,
    (select count(distinct cp.form_id) from public.character_pokemon cp where cp.character_id = c.id)::integer / 10),
  pokedex_seen_reward = greatest(c.pokedex_seen_reward,
    (select count(*) from public.character_pokedex d where d.character_id = c.id and (d.seen or d.owned))::integer / 10);

-- Le Pokédex de chacun des personnages du compte (pas des PNJ) : il n'est visible que de son propriétaire, pas même des
-- meneurs (questionnaire 72). Par personnage, les espèces vues, possédées (current : il l'a encore), chromatiques ou
-- voulues.
create or replace function public.load_pokedex(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  return coalesce((
    select jsonb_object_agg(c.id, coalesce((
      select jsonb_agg(jsonb_build_object('pokemonId', d.pokemon_id, 'seen', d.seen, 'owned', d.owned,
        'current', exists (select 1 from public.character_pokemon cp where cp.character_id = c.id and cp.form_id = d.pokemon_id),
        'shiny', d.shiny, 'wanted', d.wanted) order by d.pokemon_id)
      from public.character_pokedex d where d.character_id = c.id), '[]'::jsonb))
    from public.characters c where c.user_id = v_user and not c.npc and not c.draft), '{}'::jsonb);
end;
$$;

-- Marque un Pokémon « voulu », ou plus, dans le Pokédex d'un personnage du compte ; sans personnage, dans celui de tous
-- ses personnages (pas des PNJ). La liste du compte, que reçoivent les personnages créés ensuite, reste dans ses
-- réglages, que le site garde.
create or replace function public.set_pokedex_wanted(p_token text, p_character uuid, p_pokemon text, p_wanted boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.pokemon_id_ok(p_pokemon) then
    raise exception 'Pokémon inconnu.';
  end if;
  if p_character is not null and not exists (
      select 1 from public.characters where id = p_character and user_id = v_user and not npc and not draft) then
    raise exception 'Personnage introuvable.';
  end if;
  if coalesce(p_wanted, false) then
    insert into public.character_pokedex (character_id, pokemon_id, wanted)
    select c.id, p_pokemon, true from public.characters c
    where c.user_id = v_user and not c.npc and not c.draft and (p_character is null or c.id = p_character)
    on conflict (character_id, pokemon_id) do update set wanted = true;
  else
    update public.character_pokedex d set wanted = false
    from public.characters c
    where c.id = d.character_id and c.user_id = v_user and not c.npc and not c.draft
      and (p_character is null or c.id = p_character) and d.pokemon_id = p_pokemon;
    delete from public.character_pokedex d using public.characters c
    where c.id = d.character_id and c.user_id = v_user and d.pokemon_id = p_pokemon
      and not (d.seen or d.owned or d.shiny or d.wanted);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 9. Le sac de chaque personnage (questionnaire 79)

-- Le nom d'un objet envoyé par le site, nettoyé : 60 caractères au plus.
create or replace function public.item_name(p_item text)
returns text
language sql
immutable
as $$
  select left(btrim(regexp_replace(coalesce(p_item, ''), '[[:cntrl:]]', ' ', 'g')), 60);
$$;

-- Ajoute des objets au sac d'un personnage (p_delta positif), ou en retire (négatif) : jamais plus qu'il n'en a.
create or replace function public.bag_add(p_character uuid, p_item text, p_delta integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_delta > 0 then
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

-- Le sac d'un personnage : nom et quantité de chaque objet, par nom ; la poche d'un objet nommé par un meneur.
create or replace function public.character_items_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', i.item, 'quantity', i.quantity, 'category', u.category))
    order by i.item), '[]'::jsonb)
  from public.character_items i
  left join public.custom_items u on u.item = i.item
  where i.character_id = p_character;
$$;

-- Comme en 0010, avec « sealed » : le Pokémon est dans une Ball fermée.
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
    'createdAt', cp.created_at)
  from public.character_pokemon cp where cp.id = p_pokemon;
$$;

-- Comme en 0010, avec le sac (« items »).
create or replace function public.character_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'userId', c.user_id, 'ownerName', p.display_name, 'npc', c.npc, 'draft', c.draft,
    'sheet', c.sheet, 'ptdr', c.ptdr, 'expertise', c.expertise, 'nuzlocke', c.nuzlocke, 'title', c.title,
    'capstick', c.capstick, 'createdAt', c.created_at, 'updatedAt', c.updated_at,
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

-- Comme en 0007, avec le sac et le Capstick, que toute la table voit (questionnaire 79).
create or replace function public.character_summary_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'userId', c.user_id, 'ownerName', p.display_name, 'npc', c.npc, 'draft', c.draft,
    'title', c.title, 'name', coalesce(c.sheet ->> 'name', ''), 'gender', coalesce(c.sheet ->> 'gender', 'indetermine'),
    'illustration', coalesce(c.sheet ->> 'illustration', ''), 'capstick', c.capstick, 'items', public.character_items_json(c.id))
  from public.characters c join public.profiles p on p.id = c.user_id
  where c.id = p_character;
$$;

-- Un meneur d'une table où joue le personnage ajoute des objets à son sac (questionnaire 79 : recherche dans la liste
-- des objets, avec quantité), ou en retire (p_quantity négatif). Noté au journal. Le Capstick n'y va pas : il se coche
-- sur la fiche.
create or replace function public.add_item(p_token text, p_table uuid, p_character uuid, p_item text, p_quantity integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := public.item_name(p_item);
begin
  if not public.masters_character(v_user, p_table, p_character) then
    raise exception 'Seul un meneur d''une table où joue ce personnage remplit son sac.';
  end if;
  if v_item = '' then
    raise exception 'Objet inconnu.';
  end if;
  if lower(v_item) = 'capstick' then
    raise exception 'Le Capstick se donne par la case de la fiche du personnage.';
  end if;
  if p_quantity is null or p_quantity = 0 or abs(p_quantity) > 1000000000 then
    raise exception 'La quantité est un nombre entier différent de 0.';
  end if;
  perform public.bag_add(p_character, v_item, p_quantity);
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'item', jsonb_build_object(
    'action', case when p_quantity > 0 then 'add' else 'remove' end, 'item', v_item, 'quantity', abs(p_quantity)));
  return public.character_items_json(p_character);
end;
$$;

-- Un meneur range un objet qu'il nomme hors de la liste du site dans une poche du sac (une de la liste, ou une qu'il
-- crée) : pour tout le site, avant de l'ajouter à un sac (demande du 27/12/2026).
create or replace function public.set_item_pocket(p_token text, p_table uuid, p_item text, p_category text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_item text := public.item_name(p_item);
  v_category text := left(btrim(regexp_replace(coalesce(p_category, ''), '[[:cntrl:]]', ' ', 'g')), 40);
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table range un objet dans une poche.';
  end if;
  if v_item = '' or v_category = '' then
    raise exception 'Il faut un objet et une poche.';
  end if;
  insert into public.custom_items (item, category) values (v_item, v_category)
  on conflict (item) do update set category = excluded.category;
end;
$$;

-- Le joueur donne des objets de son sac à un autre personnage de la table, joueur ou PNJ (questionnaire 79). Un point
-- de restauration est créé avant (échange entre joueurs) ; le don est noté au journal.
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
  perform public.bag_add(p_character, v_item, -p_quantity);
  perform public.bag_add(p_to, v_item, p_quantity);
  update public.characters set updated_at = now() where id in (p_character, p_to);
  perform public.log_character_event(v_user, p_character, p_table, 'item', jsonb_build_object(
    'action', 'give', 'item', v_item, 'quantity', p_quantity, 'toName', v_to_name));
  return public.character_items_json(p_character);
end;
$$;

-- Fait tenir à un Pokémon un objet du sac de son dresseur (l'objet qu'il tenait revient au sac), ou le lui reprend
-- (p_item vide). Son joueur, ou un meneur d'une table où joue le personnage. Noté au journal.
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

-- Le joueur relâche un de ses Pokémon (questionnaire 74, après confirmation sur le site) : un point de restauration est
-- créé avant dans chaque table du personnage ; l'objet qu'il tenait revient au sac (questionnaire 75) ; son espèce
-- reste « possédée précédemment » dans le Pokédex. Noté au journal.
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

-- Numérise vers le PC un Pokémon resté dans sa Ball fermée, quand son dresseur a le Capstick : son joueur, ou un meneur
-- d'une table où joue le personnage. Comme pour tout dépôt au PC (DOCUMENT_CODAGE.md, annexe, « Points de restauration :
-- création »), un point de restauration est créé avant, dans chaque table du personnage. Déjà au PC : rien ne change.
create or replace function public.digitize_pokemon(p_token text, p_table uuid, p_pokemon uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character uuid;
  v_owner uuid;
  v_capstick boolean;
  v_sealed boolean;
  v_name text;
  v_form text;
  v_nickname text;
begin
  select cp.character_id, c.user_id, c.capstick, cp.sealed, coalesce(c.sheet ->> 'name', ''), cp.form_id, coalesce(cp.nickname, '')
    into v_character, v_owner, v_capstick, v_sealed, v_name, v_form, v_nickname
  from public.character_pokemon cp join public.characters c on c.id = cp.character_id
  where cp.id = p_pokemon and not c.draft;
  if v_character is null then
    raise exception 'Pokémon introuvable.';
  end if;
  if v_owner <> v_user and not (p_table is not null and public.masters_character(v_user, p_table, v_character)) then
    raise exception 'Seul son dresseur, ou un meneur d''une table où il joue, numérise un Pokémon.';
  end if;
  if not v_capstick then
    raise exception 'Il faut le Capstick pour numériser un Pokémon vers le PC.';
  end if;
  if v_sealed then
    perform public.add_restore_point(t, 'deposit', jsonb_build_object('characterName', v_name, 'formId', v_form,
      'nickname', v_nickname))
    from public.character_tables(v_character) t;
    update public.character_pokemon set sealed = false where id = p_pokemon;
    update public.characters set updated_at = now() where id = v_character;
  end if;
  return public.pokemon_json(p_pokemon);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 10. Les rencontres et la capture simple (slice 1)

-- Les PV de base d'une forme : ceux d'une espèce modifiée pour tout le site, sinon ceux du Pokédex (comme hp_at_level).
create or replace function public.form_base_hp(p_form text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select (o.changes -> 'baseStats' ->> 0)::integer from public.species_overrides o
      where o.pokemon_id = p_form and jsonb_typeof(o.changes -> 'baseStats') = 'array'),
    (select f.base_hp from public.pokemon_forms f where f.form_id = p_form));
$$;

-- La saison réelle en France, pour les rencontres : printemps-été du 20 mars au 21 septembre, automne-hiver sinon.
create or replace function public.current_season()
returns text
language sql
stable
as $$
  select case when to_char(current_date, 'MMDD') between '0320' and '0921' then 'printemps-ete' else 'automne-hiver' end;
$$;

-- Le bonus d'une Ball (src/domain/rules/capture.ts, annexe A.6) : Super +10, Hyper +20, Master +100, Rapide +25 avant
-- toute attaque, Filet +25 contre Insecte, Eau ou Fée, Faiblo +30, +20 ou +10 jusqu'aux niveaux 5, 10 et 20, Chrono +5
-- par tour écoulé (+30 au plus) ; les autres (Poké, Soin, Safari) rien.
create or replace function public.ball_bonus(p_ball text, p_level integer, p_types text[], p_attacked boolean, p_turns integer)
returns integer
language sql
immutable
as $$
  select case p_ball
    when 'Super Ball' then 10
    when 'Hyper Ball' then 20
    when 'Master Ball' then 100
    when 'Rapide Ball' then case when coalesce(p_attacked, false) then 0 else 25 end
    when 'Filet Ball' then case when coalesce(p_types, '{}') && array['Insecte', 'Eau', 'Fée'] then 25 else 0 end
    when 'Faiblo Ball' then case when p_level <= 5 then 30 when p_level <= 10 then 20 when p_level <= 20 then 10 else 0 end
    when 'Chrono Ball' then least(30, 5 * greatest(0, coalesce(p_turns, 0)))
    else 0 end;
$$;

-- Le bonus du statut du Pokémon sauvage : Sommeil +15 ; Paralysie, Gel +10 ; Poison, Poison grave, Brûlure,
-- Confusion, Amour +5.
create or replace function public.status_capture_bonus(p_status text)
returns integer
language sql
immutable
as $$
  select case p_status when 'Sommeil' then 15 when 'Paralysie' then 10 when 'Gel' then 10
    when 'Poison' then 5 when 'Poison grave' then 5 when 'Brûlure' then 5 when 'Confusion' then 5 when 'Amour' then 5
    else 0 end;
$$;

-- Le résultat d'un lancer, à comparer à 90 (annexe A.6) :
-- ⌊d100 + Ball + arrondi((PV max − PV) / 2,7) + statut + Capstick + (100 − niveau) / 3⌋ + bonus.
-- Des PV inconnus (null) sont au maximum.
create or replace function public.capture_score(p_roll integer, p_ball text, p_hp integer, p_max_hp integer, p_level integer,
  p_status text, p_capstick integer, p_bonus integer, p_types text[], p_attacked boolean, p_turns integer)
returns integer
language sql
immutable
as $$
  select floor(p_roll + public.ball_bonus(p_ball, p_level, p_types, p_attacked, p_turns)
      + round(greatest(0, coalesce(p_max_hp, 0) - coalesce(p_hp, p_max_hp, 0))::numeric / 2.7)
      + public.status_capture_bonus(p_status) + coalesce(p_capstick, 0) + (100 - p_level)::numeric / 3)::integer
    + coalesce(p_bonus, 0);
$$;

-- Une rencontre comme la voit un membre de la table : les PV en pourcentage (en chiffres, avec le bonus de capture et
-- « veut rejoindre l'équipe », pour les meneurs seulement), le dernier lancer (sans le jet), la seconde Ball du tour
-- qui attend le choix du meneur (sans les capacités). Les types : pour les meneurs, pour tous une fois le Pokémon
-- scanné, sinon pour un joueur dont le personnage actif à la table a au moins le palier Confirmé.
create or replace function public.encounter_json(p_id uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', e.id, 'tableId', e.table_id, 'zone', e.zone, 'place', e.place, 'period', e.period,
    'season', e.season, 'formId', e.form_id, 'level', e.level, 'sex', e.sex, 'shiny', e.shiny,
    'types', case when k.known then to_jsonb(e.types) else '[]'::jsonb end, 'typesKnown', k.known, 'scannedBy', e.scanned_by,
    'restricted', e.restricted, 'status', e.status, 'turns', e.turns, 'attacked', e.attacked, 'awaiting', e.awaiting,
    'rerollRequest', e.reroll_request, 'throws', e.throws, 'lastThrow', e.last_throw,
    'pendingThrow', e.pending_throw - 'moves', 'state', e.state,
    'capturedBy', e.captured_by, 'capturedByName', (select c.sheet ->> 'name' from public.characters c where c.id = e.captured_by),
    'hpPercent', case when e.max_hp is null then 100 else round(100.0 * least(coalesce(e.hp, e.max_hp), e.max_hp) / e.max_hp)::integer end,
    'createdAt', e.created_at, 'endedAt', e.ended_at)
    || case when m.master then jsonb_build_object('hp', e.hp, 'maxHp', e.max_hp, 'bonus', e.bonus, 'wantsToJoin', e.wants_to_join)
      else '{}'::jsonb end
  from public.table_encounters e
  cross join lateral (select public.is_master_of(p_user, e.table_id) as master) m
  cross join lateral (select m.master or e.scanned_by is not null or exists (
    select 1 from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    where tm.table_id = e.table_id and tm.user_id = p_user and not c.draft and c.expertise <> 'debutant') as known) k
  where e.id = p_id;
$$;

-- Un meneur de la table lance une rencontre : un Pokémon sauvage tiré par la base dans la zone (pour l'instant Bourg
-- Saint Fines-Herbes, V1), selon le lieu, le moment (jour ou nuit : choisi par le meneur tant que l'horloge de la table
-- n'existe pas) et la saison réelle en France. Une seule rencontre en cours par table : celle d'avant se termine. Le
-- sexe suit la part de femelles de l'espèce, le chromatique sort sur 777 au d1000, les PV sont au maximum ; personne ne
-- voit les dés. Le Pokémon devient « vu » pour les personnages actifs des membres (à partir du palier Confirmé). Noté au
-- journal.
create or replace function public.start_encounter(p_token text, p_table uuid, p_zone text, p_place text, p_period text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_season text := public.current_season();
  v_period text;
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
  -- Le bloc de la zone : le moment et la saison ne comptent que s'il en dépend.
  select s.period, s.season into v_period, v_block_season
  from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period in ('', coalesce(p_period, '')) and s.season in ('', v_season)
  order by (s.period <> '') desc, (s.season <> '') desc
  limit 1;
  if v_period is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
  -- Le dé du bloc, sans la plage bonus du Capstick (pas encore : elle est vide au Bourg Saint Fines-Herbes).
  select max(s.roll_max) into v_sides from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period = v_period and s.season = v_block_season;
  v_roll := floor(random() * v_sides)::integer + 1;
  select * into v_slot from public.encounter_slots s
  where s.zone = p_zone and s.place = p_place and s.period = v_period and s.season = v_block_season
    and v_roll between s.roll_min and s.roll_max;
  if v_slot.form_id is null then
    raise exception 'Aucun Pokémon ne se rencontre ici à ce moment.';
  end if;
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

-- La rencontre d'une table, pour ses membres : celle en cours, sinon la dernière terminée depuis moins de 5 minutes
-- (pour que chacun en voie la fin) ; null sinon.
create or replace function public.get_table_encounter(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_id uuid;
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  select e.id into v_id from public.table_encounters e
  where e.table_id = p_table and (e.state = 'active' or e.ended_at > now() - interval '5 minutes')
  order by (e.state = 'active') desc, e.created_at desc
  limit 1;
  if v_id is null then
    return null;
  end if;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Un meneur change la rencontre en cours (PV pleins au départ, ajustés à la main) : niveau (les PV max suivent), PV
-- (null : au maximum), statut, tours écoulés, déjà attaqué, bonus de capture (titre, Baie Nanab…), « veut rejoindre
-- l'équipe » (capture d'office). Ce que p_changes ne contient pas reste tel quel.
create or replace function public.update_encounter(p_token text, p_encounter uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_encounter public.table_encounters%rowtype;
  v_level integer;
  v_base integer;
  v_max integer;
  v_status text;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null or not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table change la rencontre.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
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
  if v_changes ? 'turns' and (jsonb_typeof(v_changes -> 'turns') <> 'number'
      or (v_changes ->> 'turns')::numeric <> trunc((v_changes ->> 'turns')::numeric)
      or (v_changes ->> 'turns')::numeric not between 0 and 1000) then
    raise exception 'Les tours écoulés sont un nombre entier de 0 à 1000.';
  end if;
  if v_changes ? 'bonus' and (jsonb_typeof(v_changes -> 'bonus') <> 'number'
      or (v_changes ->> 'bonus')::numeric <> trunc((v_changes ->> 'bonus')::numeric)
      or (v_changes ->> 'bonus')::numeric not between -100 and 100) then
    raise exception 'Le bonus de capture est un nombre entier de -100 à 100.';
  end if;
  if v_changes ? 'status' then
    v_status := nullif(public.character_text(v_changes -> 'status', 30), '');
    if v_status is not null and v_status not in ('Brûlure', 'Gel', 'Paralysie', 'Poison', 'Poison grave', 'Sommeil', 'Confusion',
        'Amour', 'Malédiction') then
      raise exception 'Statut inconnu.';
    end if;
  else
    v_status := v_encounter.status;
  end if;
  v_level := case when v_changes ? 'level' then (v_changes ->> 'level')::integer else v_encounter.level end;
  v_base := public.form_base_hp(v_encounter.form_id);
  v_max := case when v_base is not null then greatest(1, public.max_hp(v_base, v_level)) else v_encounter.max_hp end;
  update public.table_encounters set
    level = v_level,
    max_hp = v_max,
    hp = case
      when v_changes ? 'hp' and jsonb_typeof(v_changes -> 'hp') = 'null' then null
      when v_changes ? 'hp' then case when v_max is null then (v_changes ->> 'hp')::integer else least((v_changes ->> 'hp')::integer, v_max) end
      when hp is null or v_max is null then hp
      else least(hp, v_max) end,
    status = v_status,
    turns = case when v_changes ? 'turns' then (v_changes ->> 'turns')::integer else turns end,
    attacked = case when v_changes ? 'attacked' then coalesce(v_changes -> 'attacked' = 'true'::jsonb, false) else attacked end,
    bonus = case when v_changes ? 'bonus' then (v_changes ->> 'bonus')::integer else bonus end,
    wants_to_join = case when v_changes ? 'wantsToJoin' then coalesce(v_changes -> 'wantsToJoin' = 'true'::jsonb, false) else wants_to_join end
  where id = p_encounter;
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- La suite d'une rencontre. Un joueur qui a un personnage à la table demande une relance (« request_reroll ») ; un
-- meneur relance (« reroll » : une nouvelle rencontre au même endroit, au même moment), refuse la relance
-- (« refuse_reroll »), ou dit ce que fait le Pokémon après un lancer raté : il reste (« stay », tour suivant), attaque
-- (« attack », tour suivant, la Rapide Ball perd son bonus) ou fuit (« flee ») ; « end » termine la rencontre. Un
-- joueur qui a un personnage à la table scanne le Pokémon (« scan ») : ses types deviennent visibles de toute la table,
-- et il devient « vu » dans le Pokédex de ce personnage, même au palier Débutant. Deux
-- Balls au même tour : le meneur choisit laquelle compte, la première (« keep_first » : la seconde ne part pas) ou la
-- seconde (« keep_second » : la première revient dans son sac, la seconde part) ; le joueur de l'autre choisit à
-- nouveau quoi faire de son tour. Le Pokémon ne reste ni n'attaque tant que ce choix n'est pas fait. La demande de
-- relance, son refus, la relance, le choix de la Ball, la fuite et la fin sont notés au journal.
create or replace function public.encounter_action(p_token text, p_encounter uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_master boolean;
  v_name text;
  v_first jsonb;
  v_second jsonb;
  v_scanner uuid;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  v_master := public.is_master_of(v_user, v_encounter.table_id);
  if p_action = 'scan' then
    select c.id, coalesce(c.sheet ->> 'name', '') into v_scanner, v_name
    from public.table_memberships m join public.characters c on c.id = m.active_character_id and c.user_id = m.user_id
    where m.table_id = v_encounter.table_id and m.user_id = v_user and not c.npc and not c.draft;
    if v_scanner is null then
      raise exception 'Seul un joueur qui a un personnage à la table scanne le Pokémon.';
    end if;
    if v_encounter.scanned_by is null then
      update public.table_encounters set scanned_by = v_name where id = p_encounter;
      insert into public.table_events (table_id, author_id, character_id, type, payload)
      values (v_encounter.table_id, v_user, v_scanner, 'encounter', jsonb_build_object('action', 'scan', 'characterName', v_name,
        'formId', v_encounter.form_id));
    end if;
    insert into public.character_pokedex (character_id, pokemon_id, seen) values (v_scanner, v_encounter.form_id, true)
    on conflict (character_id, pokemon_id) do update set seen = true;
    perform public.pokedex_rewards(v_user, v_scanner, v_encounter.table_id);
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
  if not v_master then
    raise exception 'Seul un meneur de la table décide de la suite de la rencontre.';
  end if;
  case p_action
    when 'stay', 'attack' then
      if v_encounter.pending_throw is not null then
        raise exception 'Deux Balls sont parties à ce tour : choisissez d''abord celle qui compte.';
      end if;
      update public.table_encounters
      set turns = least(turns + 1, 1000), attacked = attacked or p_action = 'attack', awaiting = false
      where id = p_encounter;
    when 'keep_first', 'keep_second' then
      v_first := v_encounter.last_throw;
      v_second := v_encounter.pending_throw;
      if v_second is null then
        raise exception 'Aucune seconde Ball n''attend votre choix.';
      end if;
      update public.table_encounters set pending_throw = null where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'throw_chosen',
        'characterName', case when p_action = 'keep_first' then v_first else v_second end ->> 'characterName',
        'droppedName', case when p_action = 'keep_first' then v_second else v_first end ->> 'characterName',
        'formId', v_encounter.form_id));
      if p_action = 'keep_second' then
        -- La première Ball revient dans son sac ; la seconde part, lancée comme si elle était la seule du tour.
        if exists (select 1 from public.characters where id::text = v_first ->> 'characterId') then
          perform public.bag_add((v_first ->> 'characterId')::uuid, v_first ->> 'ball', 1);
        end if;
        update public.table_encounters set awaiting = false where id = p_encounter;
        return public.throw_ball(p_token, p_encounter, (v_second ->> 'characterId')::uuid, v_second ->> 'ball',
          coalesce(v_second -> 'moves', '[]'::jsonb)) -> 'encounter';
      end if;
    when 'flee', 'end' then
      update public.table_encounters
      set state = case when p_action = 'flee' then 'fled' else 'ended' end, ended_at = now(), awaiting = false,
        pending_throw = null
      where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', p_action, 'formId', v_encounter.form_id));
    when 'refuse_reroll' then
      update public.table_encounters set reroll_request = null where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll_refused',
        'characterName', coalesce(v_encounter.reroll_request, ''), 'formId', v_encounter.form_id));
    when 'reroll' then
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll', 'formId', v_encounter.form_id));
      return public.start_encounter(p_token, v_encounter.table_id, v_encounter.zone, v_encounter.place, nullif(v_encounter.period, ''));
    else
      raise exception 'Action inconnue.';
  end case;
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- Un joueur lance une Ball de son sac sur le Pokémon de la rencontre (un meneur peut le faire à sa place, ou pour un
-- PNJ) ; la base tire le d100, que personne ne voit. Impossible sur un Pokémon K.O., ni sur un légendaire, fabuleux ou
-- paradoxe avant l'amélioration finale du Capstick (la base ne garde pas encore ses améliorations : toujours
-- impossible) : la Ball n'est alors pas lancée. Sinon la Ball quitte le sac, même ratée (le talent Ramasse Ball n'existe
-- pas encore). « Veut rejoindre l'équipe » : capturé d'office ; Master Ball : toujours ; sinon capturé à partir de 90.
-- Capturé, le Pokémon garde ses PV et son statut durable (la Soin Ball le soigne) et rejoint l'équipe s'il y reste une
-- place, sinon le PC avec le Capstick, sinon une Ball fermée ; ses capacités sont celles que le site envoie (celles de
-- son niveau). Raté, la rencontre attend que le meneur dise la suite : une autre Ball lancée d'ici là (au même tour,
-- par un autre personnage) attend, sans quitter le sac, que le meneur choisisse laquelle compte ; une troisième est
-- refusée. La Ball tremble 3 fois quand elle capture ; ratée, 3, 2 ou 1 fois selon qu'il manquait
-- au plus 10, au plus 25 ou davantage. Noté au journal, sans le jet ; un point de restauration suit chaque lancer.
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
  v_score integer;
  v_captured boolean;
  v_shakes integer;
  v_slot integer;
  v_destination text;
  v_pokemon uuid;
  v_throw jsonb;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null then
    raise exception 'Rencontre introuvable.';
  end if;
  select * into v_character from public.characters where id = p_character and not draft for update;
  if v_character.id is null or not exists (select 1 from public.character_tables(p_character) t where t = v_encounter.table_id) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_character.user_id <> v_user and not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul son joueur, ou un meneur de la table, lance les Balls d''un personnage.';
  end if;
  if v_encounter.state = 'captured' then
    raise exception 'Ce Pokémon a déjà été capturé.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  v_name := coalesce(v_character.sheet ->> 'name', '');
  if v_encounter.awaiting and v_encounter.pending_throw is not null then
    raise exception 'Deux Balls attendent déjà que le meneur choisisse celle qui compte.';
  end if;
  if v_encounter.awaiting and v_encounter.last_throw ->> 'characterId' = p_character::text then
    raise exception 'Ce personnage a déjà lancé une Ball à ce tour.';
  end if;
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
  if v_encounter.awaiting then
    -- Deux Balls au même tour : la seconde attend, sans quitter le sac, que le meneur choisisse celle qui compte.
    update public.table_encounters set pending_throw = jsonb_build_object('characterId', p_character,
      'characterName', v_name, 'ball', v_ball, 'moves', to_jsonb(public.character_moves(p_moves, 4)), 'at', now())
    where id = p_encounter;
    insert into public.table_events (table_id, author_id, character_id, type, payload)
    values (v_encounter.table_id, v_user, p_character, 'encounter', jsonb_build_object('action', 'conflict',
      'characterName', v_name, 'ball', v_ball, 'formId', v_encounter.form_id));
    return jsonb_build_object('outcome', 'conflict',
      'message', 'Une autre Ball vient de partir à ce tour : le meneur choisit celle qui compte. La vôtre reste dans le sac d''ici là.',
      'encounter', public.encounter_json(p_encounter, v_user));
  end if;
  perform public.bag_add(p_character, v_ball, -1);
  v_score := public.capture_score(floor(random() * 100)::integer + 1, v_ball, v_encounter.hp, v_encounter.max_hp,
    v_encounter.level, v_encounter.status, 0, v_encounter.bonus, v_encounter.types, v_encounter.attacked, v_encounter.turns);
  v_captured := v_encounter.wants_to_join or v_ball = 'Master Ball' or v_score >= 90;
  v_shakes := case when v_captured or v_score >= 80 then 3 when v_score >= 65 then 2 else 1 end;
  if v_captured then
    select s into v_slot from generate_series(1, 6) s
    where not exists (select 1 from public.character_pokemon cp where cp.character_id = p_character and cp.slot = s)
    order by s limit 1;
    v_destination := case when v_slot is not null then 'team' when v_character.capstick then 'pc' else 'closed-ball' end;
    insert into public.character_pokemon (character_id, form_id, nickname, sex, level, hp, status, shiny, moves, slot, starter,
      region, sealed)
    values (p_character, v_encounter.form_id, '', v_encounter.sex, v_encounter.level,
      case when v_ball = 'Soin Ball' or v_encounter.hp >= v_encounter.max_hp then null else v_encounter.hp end,
      case when v_ball <> 'Soin Ball' and v_encounter.status in ('Brûlure', 'Gel', 'Paralysie', 'Poison', 'Poison grave', 'Sommeil')
        then v_encounter.status end,
      v_encounter.shiny, public.character_moves(p_moves, 4), v_slot, false, '', v_destination = 'closed-ball')
    returning id into v_pokemon;
  end if;
  v_throw := jsonb_build_object('n', v_encounter.throws + 1, 'ball', v_ball,
    'outcome', case when v_captured then 'captured' else 'failed' end, 'shakes', v_shakes,
    'characterId', p_character, 'characterName', v_name, 'destination', v_destination, 'at', now());
  update public.table_encounters set
    throws = throws + 1,
    last_throw = v_throw,
    awaiting = not v_captured,
    reroll_request = null,
    state = case when v_captured then 'captured' else state end,
    captured_by = case when v_captured then p_character else captured_by end,
    pokemon_id = case when v_captured then v_pokemon else pokemon_id end,
    ended_at = case when v_captured then now() else ended_at end
  where id = p_encounter;
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, v_encounter.table_id, 'capture', jsonb_build_object(
    'ball', v_ball, 'outcome', case when v_captured then 'captured' else 'failed' end, 'shakes', v_shakes,
    'destination', v_destination, 'formId', v_encounter.form_id, 'level', v_encounter.level, 'shiny', v_encounter.shiny));
  if v_captured then
    perform public.pokedex_rewards(v_user, p_character, v_encounter.table_id);
  end if;
  perform public.add_restore_point(v_encounter.table_id, 'capture', jsonb_build_object('characterName', v_name,
    'formId', v_encounter.form_id, 'outcome', case when v_captured then 'captured' else 'failed' end));
  return v_throw || jsonb_build_object(
    'pokemon', case when v_captured then public.pokemon_json(v_pokemon) end,
    'encounter', public.encounter_json(p_encounter, v_user));
end;
$$;

-- Les rencontres des zones (src/data/encounters.json), écrites par « npm run rules:sql » (src/data/encounterRules.ts)
-- tant que la 0011 n'est pas appliquée.

-- <rencontres>
-- 135 rencontres (Bourg Saint Fines-Herbes, V1).
delete from public.encounter_slots;
insert into public.encounter_slots (zone, place, period, season, sides, roll_min, roll_max, form_id, level, types, restricted, female_ratio) values
('V1', 'herbes', 'jour', 'printemps-ete', 185, 1, 14, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 15, 28, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 29, 41, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 42, 53, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 54, 64, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 65, 74, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 75, 83, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 84, 92, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 93, 100, 'U540E', 5, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 101, 107, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 108, 114, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 115, 120, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 121, 126, 'U431', 6, array['Fée', 'Normal'], false, 0.75),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 127, 132, 'U999', 7, array['Fée'], false, null),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 133, 137, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 138, 141, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 142, 144, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 145, 146, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 147, 147, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 148, 148, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 149, 149, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 150, 150, 'U541E', 11, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 151, 165, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 166, 170, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 171, 175, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'herbes', 'jour', 'printemps-ete', 185, 176, 185, 'U529-1', 3, array['Fée', 'Sol'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 1, 12, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 13, 24, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 25, 37, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 38, 48, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 49, 59, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 60, 69, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 70, 76, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 77, 83, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 84, 94, 'U540H', 5, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 95, 101, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 102, 108, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 109, 119, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 120, 124, 'U431', 6, array['Fée', 'Normal'], false, 0.75),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 125, 130, 'U999', 7, array['Fée'], false, null),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 131, 134, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 135, 140, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 141, 142, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 143, 143, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 144, 144, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 145, 145, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 146, 146, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 147, 150, 'U541H', 11, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 151, 165, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 166, 170, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 171, 175, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'herbes', 'jour', 'automne-hiver', 185, 176, 185, 'U529-1', 13, array['Fée', 'Sol'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 1, 14, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 15, 28, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 29, 41, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 42, 53, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 54, 64, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 65, 74, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 75, 83, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 84, 92, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 93, 100, 'U540E', 5, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 101, 107, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 108, 114, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 115, 120, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 121, 126, 'U509', 6, array['Ténèbres', 'Psy'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 127, 132, 'U999N', 7, array['Fée', 'Spectre'], false, null),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 133, 137, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 138, 141, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 142, 144, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 145, 146, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 147, 147, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 148, 148, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 149, 149, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 150, 150, 'U541E', 11, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 151, 160, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 161, 165, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'nuit', 'printemps-ete', 170, 166, 170, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 1, 12, 'U187', 3, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 13, 24, 'U165', 3, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 25, 37, 'U440', 3, array['Fée'], false, 1),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 38, 48, 'U325', 4, array['Normal', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 49, 59, 'U263f', 4, array['Normal', 'Fée'], false, 1),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 60, 69, 'U926', 5, array['Normal', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 70, 76, 'U829', 4, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 77, 83, 'U420', 5, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 84, 94, 'U540H', 5, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 95, 101, 'U731', 5, array['Vol', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 102, 108, 'U661', 5, array['Normal', 'Vol'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 109, 119, 'U921', 6, array['Glace', 'Électrique'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 120, 124, 'U509', 6, array['Ténèbres', 'Psy'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 125, 130, 'U999N', 7, array['Fée', 'Spectre'], false, null),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 131, 134, 'U77', 7, array['Plante'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 135, 140, 'U433', 4, array['Psy', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 141, 142, 'U439', 4, array['Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 143, 143, 'U193', 3, array['Insecte', 'Eau'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 144, 144, 'U188', 10, array['Plante', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 145, 145, 'U166', 10, array['Insecte', 'Fée'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 146, 146, 'U421', 10, array['Plante', 'Feu'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 147, 150, 'U541H', 11, array['Insecte', 'Glace'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 151, 160, 'U9997', 3, array['Normal'], false, 0.5),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 161, 165, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'herbes', 'nuit', 'automne-hiver', 170, 166, 170, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'visible', 'jour', '', 151, 1, 20, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('V1', 'visible', 'jour', '', 151, 21, 40, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('V1', 'visible', 'jour', '', 151, 41, 60, 'U188', 12, array['Plante', 'Fée'], false, 0.5),
('V1', 'visible', 'jour', '', 151, 61, 75, 'U431', 8, array['Fée', 'Normal'], false, 0.75),
('V1', 'visible', 'jour', '', 151, 76, 87, 'U174', 3, array['Vol'], false, 0.75),
('V1', 'visible', 'jour', '', 151, 88, 99, 'U439', 5, array['Fée'], false, 0.5),
('V1', 'visible', 'jour', '', 151, 100, 111, 'U731', 7, array['Vol', 'Fée'], false, 0.5),
('V1', 'visible', 'jour', '', 151, 112, 121, 'U999', 8, array['Fée'], false, null),
('V1', 'visible', 'jour', '', 151, 122, 123, 'U1001', 80, array['Plante'], true, null),
('V1', 'visible', 'jour', '', 151, 124, 124, 'U380', 80, array['Vol', 'Fée'], true, 1),
('V1', 'visible', 'jour', '', 151, 125, 125, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('V1', 'visible', 'jour', '', 151, 126, 149, 'U9998m', 12, array['Combat', 'Roche'], false, 0),
('V1', 'visible', 'jour', '', 151, 150, 150, 'U9999m', 15, array['Combat', 'Roche'], false, 0),
('V1', 'visible', 'jour', '', 151, 151, 151, 'U25', 12, array['Électrique', 'Normal'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 1, 20, 'U421', 12, array['Plante', 'Feu'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 21, 40, 'U166', 12, array['Insecte', 'Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 41, 60, 'U188', 12, array['Plante', 'Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 61, 75, 'U509', 8, array['Ténèbres', 'Psy'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 76, 87, 'U174', 3, array['Vol'], false, 0.75),
('V1', 'visible', 'nuit', '', 151, 88, 99, 'U439', 5, array['Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 100, 111, 'U731', 7, array['Vol', 'Fée'], false, 0.5),
('V1', 'visible', 'nuit', '', 151, 112, 121, 'U999N', 8, array['Fée', 'Spectre'], false, null),
('V1', 'visible', 'nuit', '', 151, 122, 123, 'U1001', 80, array['Plante'], true, null),
('V1', 'visible', 'nuit', '', 151, 124, 124, 'U380', 80, array['Vol', 'Fée'], true, 1),
('V1', 'visible', 'nuit', '', 151, 125, 125, 'U381', 80, array['Vol', 'Ténèbres'], true, 0),
('V1', 'visible', 'nuit', '', 151, 126, 150, 'U9998f', 12, array['Normal', 'Vol'], false, 1),
('V1', 'visible', 'nuit', '', 151, 151, 151, 'U9999f', 13, array['Glace', 'Vol'], false, 1),
('V1', 'eau', '', '', 12, 1, 4, 'U60', 3, array['Eau', 'Vol'], false, 0.5),
('V1', 'eau', '', '', 12, 5, 7, 'U223', 3, array['Eau', 'Fée'], false, 0.5),
('V1', 'eau', '', '', 12, 8, 8, 'U129Rm', 5, array['Dragon', 'Eau'], false, 0),
('V1', 'eau', '', '', 12, 9, 9, 'U129Rf', 5, array['Fée', 'Eau'], false, 1),
('V1', 'eau', '', '', 12, 10, 10, 'U370', 4, array['Fée', 'Eau'], false, 0.75),
('V1', 'eau', '', '', 12, 11, 12, 'U77R', 5, array['Eau'], false, 0.5);
-- </rencontres>

-- ---------------------------------------------------------------------------------------------------------
-- 11. Pièces jointes des propositions (questionnaire 130)

-- Les images envoyées en fichier avec une proposition : sans propriétaire, pour que la proposition reste anonyme.
-- Visibles tout de suite ; tout compte peut en signaler une ; un meneur la masque (comme les illustrations, 0009).
create table if not exists public.suggestion_images (
  id uuid primary key default gen_random_uuid(),
  suggestion_id uuid not null references public.suggestions (id) on delete cascade,
  data bytea not null check (octet_length(data) between 12 and 307200),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists suggestion_images_suggestion on public.suggestion_images (suggestion_id);

-- Une image de proposition signalée par un compte (une fois par compte) ; remontrée, ses signalements sont effacés.
create table if not exists public.suggestion_image_reports (
  image_id uuid not null references public.suggestion_images (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (image_id, user_id)
);

alter table public.suggestion_images enable row level security;
alter table public.suggestion_image_reports enable row level security;
revoke all on public.suggestion_images, public.suggestion_image_reports from public, anon, authenticated;

-- Une pièce jointe telle que la base la garde, refaite avec ses seuls champs connus : une image donnée par son adresse
-- ({ kind: 'image', url }), un bloc HTML ({ kind: 'html', html, page, address, context, capturedAt }) ou un extrait du
-- journal ({ kind: 'journal', entries: [{ time, kind, message, details }] }). Les images envoyées en fichier passent
-- par send_suggestion.
create or replace function public.clean_suggestion_attachment(p_item jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_kind text := case when jsonb_typeof(p_item) = 'object' then p_item ->> 'kind' end;
  v_text text;
  v_context jsonb;
  v_entry jsonb;
  v_entries jsonb := '[]'::jsonb;
begin
  if v_kind = 'image' and jsonb_typeof(p_item -> 'url') = 'string' then
    v_text := btrim(p_item ->> 'url');
    if v_text !~ '^https://\S+$' or char_length(v_text) > 2000 then
      raise exception 'Adresse d''image invalide.';
    end if;
    return jsonb_build_object('kind', 'image', 'url', v_text);
  end if;
  if v_kind = 'html' then
    if coalesce(jsonb_typeof(p_item -> 'html'), '') <> 'string' or char_length(p_item ->> 'html') not between 1 and 60000 then
      raise exception 'Bloc HTML vide ou trop long (60 000 caractères au plus).';
    end if;
    v_context := case when jsonb_typeof(p_item -> 'context') = 'object' then p_item -> 'context' end;
    if char_length(coalesce(v_context::text, '')) > 8000 then
      raise exception 'Contexte du bloc HTML trop long.';
    end if;
    return jsonb_strip_nulls(jsonb_build_object(
      'kind', 'html',
      'html', p_item ->> 'html',
      'page', left(nullif(btrim(coalesce(p_item ->> 'page', '')), ''), 300),
      'address', left(nullif(btrim(coalesce(p_item ->> 'address', '')), ''), 2000),
      'context', v_context,
      'capturedAt', left(nullif(p_item ->> 'capturedAt', ''), 40)));
  end if;
  if v_kind = 'journal' then
    if coalesce(jsonb_typeof(p_item -> 'entries'), '') <> 'array' or jsonb_array_length(p_item -> 'entries') not between 1 and 11 then
      raise exception 'Extrait du journal invalide.';
    end if;
    for v_entry in select value from jsonb_array_elements(p_item -> 'entries') loop
      if coalesce(jsonb_typeof(v_entry -> 'message'), '') <> 'string'
         or char_length(v_entry ->> 'message') not between 1 and 600
         or coalesce(v_entry ->> 'kind', '') not in ('action', 'erreur', 'info')
         or char_length(coalesce(v_entry ->> 'details', '')) > 600
         or char_length(coalesce(v_entry ->> 'time', '')) > 40 then
        raise exception 'Extrait du journal invalide.';
      end if;
      v_entries := v_entries || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'time', nullif(v_entry ->> 'time', ''), 'kind', v_entry ->> 'kind', 'message', v_entry ->> 'message',
        'details', nullif(v_entry ->> 'details', ''))));
    end loop;
    return jsonb_build_object('kind', 'journal', 'entries', v_entries);
  end if;
  raise exception 'Pièce jointe inconnue.';
end;
$$;

-- Le contenu d'une image envoyée (WebP ou JPEG en base64, 300 Ko au plus), comme upload_illustration (0009).
create or replace function public.suggestion_image_data(p_data text)
returns bytea
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_data bytea;
begin
  begin
    v_data := decode(coalesce(p_data, ''), 'base64');
  exception when others then
    raise exception 'Image illisible.';
  end;
  if octet_length(v_data) > 307200 then
    raise exception 'Image trop lourde (300 Ko au plus).';
  end if;
  if not ((octet_length(v_data) >= 12 and substring(v_data from 1 for 4) = '\x52494646'::bytea
           and substring(v_data from 9 for 4) = '\x57454250'::bytea)
          or (octet_length(v_data) >= 12 and substring(v_data from 1 for 3) = '\xffd8ff'::bytea)) then
    raise exception 'L''image doit être au format WebP ou JPEG.';
  end if;
  return v_data;
end;
$$;

-- Les pièces jointes qu'un compte lit : toutes pour un meneur ; les images seules pour les autres. Une image envoyée
-- dit si elle est masquée, et pour un meneur combien de fois elle a été signalée.
create or replace function public.suggestion_attachments_for(p_attachments jsonb, p_master boolean)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(
    case when a.value ? 'file' then a.value || jsonb_strip_nulls(jsonb_build_object(
      'hidden', coalesce((select i.hidden_at is not null from public.suggestion_images i where i.id = (a.value ->> 'file')::uuid), true),
      'reports', case when p_master then
        (select count(*) from public.suggestion_image_reports r where r.image_id = (a.value ->> 'file')::uuid) end))
    else a.value end
    order by a.ordinality), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_attachments) = 'array' then p_attachments else '[]'::jsonb end)
    with ordinality a
  where p_master or a.value ->> 'kind' = 'image';
$$;

-- La catégorie d'une proposition, ou null.
create or replace function public.clean_suggestion_category(p_category text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
begin
  if v_category is not null and v_category not in ('bug', 'site', 'regle', 'pokedex', 'autre') then
    raise exception 'Catégorie inconnue.';
  end if;
  return v_category;
end;
$$;

-- Envoie une proposition depuis la boîte : texte, catégorie facultative, pièces jointes (3 images au plus, 5 blocs HTML,
-- 3 extraits du journal) et, si le navigateur en donne une, une clé (20 à 200 caractères) dont la base ne garde que
-- l'empreinte : avec elle, ce navigateur la retrouve, la modifie ou la retire. Rien ne dit qui l'a écrite. Les images
-- envoyées en fichier ({ kind: 'image', data }) sont gardées dans suggestion_images, 1000 au plus pour tout le site.
create or replace function public.send_suggestion(p_token text, p_text text, p_category text, p_attachments jsonb, p_author_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_text text := btrim(coalesce(p_text, ''));
  v_category text := public.clean_suggestion_category(p_category);
  v_items jsonb := case when jsonb_typeof(p_attachments) = 'array' then p_attachments else '[]'::jsonb end;
  v_item jsonb;
  v_kind text;
  v_attachments jsonb := '[]'::jsonb;
  v_images integer := 0;
  v_blocks integer := 0;
  v_extracts integer := 0;
  v_image uuid;
  v_row public.suggestions;
begin
  if v_text = '' then
    raise exception 'La proposition est vide.';
  end if;
  if char_length(v_text) > 2000 then
    raise exception 'La proposition dépasse 2000 caractères.';
  end if;
  if p_author_key is not null and char_length(p_author_key) not between 20 and 200 then
    raise exception 'Clé de proposition invalide.';
  end if;
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_kind := case when jsonb_typeof(v_item) = 'object' then v_item ->> 'kind' end;
    if v_kind = 'image' then v_images := v_images + 1;
    elsif v_kind = 'html' then v_blocks := v_blocks + 1;
    elsif v_kind = 'journal' then v_extracts := v_extracts + 1;
    end if;
  end loop;
  if v_images > 3 then
    raise exception 'Trois images au plus par proposition.';
  end if;
  if v_blocks > 5 then
    raise exception 'Cinq blocs HTML au plus par proposition.';
  end if;
  if v_extracts > 3 then
    raise exception 'Trois extraits du journal au plus par proposition.';
  end if;
  if exists (select 1 from jsonb_array_elements(v_items) x where x.value ->> 'kind' = 'image' and x.value ? 'data')
     and (select count(*) from public.suggestion_images) >= 1000 then
    raise exception 'La boîte à propositions a déjà 1000 images : un meneur doit supprimer des propositions avant d''en ajouter.';
  end if;
  insert into public.suggestions (text, category, author_key_hash)
  values (v_text, v_category, case when p_author_key is not null then sha256(convert_to(p_author_key, 'UTF8')) end)
  returning * into v_row;
  for v_item in select value from jsonb_array_elements(v_items) loop
    if v_item ->> 'kind' = 'image' and jsonb_typeof(v_item -> 'data') = 'string' then
      insert into public.suggestion_images (suggestion_id, data)
      values (v_row.id, public.suggestion_image_data(v_item ->> 'data')) returning id into v_image;
      v_attachments := v_attachments || jsonb_build_array(jsonb_build_object('kind', 'image', 'file', v_image));
    else
      v_attachments := v_attachments || jsonb_build_array(public.clean_suggestion_attachment(v_item));
    end if;
  end loop;
  update public.suggestions set attachments = v_attachments where id = v_row.id returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'text', v_row.text, 'category', v_row.category, 'createdAt', v_row.created_at,
    'editedAt', null, 'status', v_row.status, 'answer', null, 'answeredAt', null, 'speciesChange', null, 'appliedAt', null,
    'attachments', public.suggestion_attachments_for(v_row.attachments, public.is_any_master(v_user)),
    'comments', '[]'::jsonb, 'up', 0, 'down', 0, 'mine', null);
end;
$$;

-- La proposition d'une clé : celle dont l'empreinte est gardée, sinon une erreur.
create or replace function public.suggestion_of_key(p_id uuid, p_author_key text)
returns public.suggestions
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_row public.suggestions;
begin
  select * into v_row from public.suggestions
  where id = p_id and author_key_hash is not null and author_key_hash = sha256(convert_to(coalesce(p_author_key, ''), 'UTF8'));
  if v_row.id is null then
    raise exception 'Proposition introuvable.';
  end if;
  return v_row;
end;
$$;

-- L'auteur (son navigateur, par sa clé) change le texte et la catégorie de sa proposition, tant qu'aucun meneur n'y a
-- répondu.
create or replace function public.edit_my_suggestion(p_token text, p_id uuid, p_author_key text, p_text text, p_category text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
  v_category text := public.clean_suggestion_category(p_category);
  v_row public.suggestions;
begin
  perform public.session_user_id(p_token);
  v_row := public.suggestion_of_key(p_id, p_author_key);
  if v_row.status <> 'pending' then
    raise exception 'Un meneur a déjà répondu à cette proposition : elle ne se modifie plus.';
  end if;
  if v_text = '' then
    raise exception 'La proposition est vide.';
  end if;
  if char_length(v_text) > 2000 then
    raise exception 'La proposition dépasse 2000 caractères.';
  end if;
  update public.suggestions set text = v_text, category = v_category, edited_at = now() where id = p_id;
end;
$$;

-- L'auteur (son navigateur, par sa clé) retire sa proposition, avec ses commentaires, réactions et images.
create or replace function public.withdraw_my_suggestion(p_token text, p_id uuid, p_author_key text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.suggestions;
begin
  perform public.session_user_id(p_token);
  v_row := public.suggestion_of_key(p_id, p_author_key);
  delete from public.suggestions where id = v_row.id;
end;
$$;

-- Lit une image envoyée avec une proposition : { data, hidden, reports }. Masquée, elle n'est rendue qu'aux meneurs,
-- qui voient aussi le nombre de signalements.
create or replace function public.load_suggestion_image(p_token text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_master boolean := public.is_any_master(public.session_user_id(p_token));
  v_image public.suggestion_images;
begin
  select * into v_image from public.suggestion_images where id = p_id;
  if v_image.id is null then
    raise exception 'Image introuvable.';
  end if;
  return jsonb_build_object(
    'data', case when v_image.hidden_at is null or v_master then encode(v_image.data, 'base64') end,
    'hidden', v_image.hidden_at is not null,
    'reports', case when v_master then (select count(*) from public.suggestion_image_reports r where r.image_id = p_id) else 0 end);
end;
$$;

-- Signale une image de proposition (une fois par compte).
create or replace function public.report_suggestion_image(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.suggestion_images where id = p_id) then
    raise exception 'Image introuvable.';
  end if;
  insert into public.suggestion_image_reports (image_id, user_id) values (p_id, v_user) on conflict do nothing;
end;
$$;

-- Un meneur masque une image de proposition, ou la remontre (ses signalements sont alors effacés).
create or replace function public.hide_suggestion_image(p_token text, p_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur masque une image.';
  end if;
  if not exists (select 1 from public.suggestion_images where id = p_id) then
    raise exception 'Image introuvable.';
  end if;
  if coalesce(p_hidden, true) then
    update public.suggestion_images set hidden_at = coalesce(hidden_at, now()) where id = p_id;
  else
    update public.suggestion_images set hidden_at = null where id = p_id;
    delete from public.suggestion_image_reports where image_id = p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 12. Droits

revoke all on function
  public.hp_at_level(integer, text, integer, integer),
  public.clean_species_changes(jsonb),
  public.species_overrides_json(),
  public.effective_species_overrides(uuid),
  public.species_changes_for(uuid, uuid, text),
  public.recompute_species_override(text),
  public.table_snapshot(uuid),
  public.add_restore_point(uuid, text, jsonb),
  public.forget_profile_in_restore_points(),
  public.add_character_to_table(uuid, uuid, uuid),
  public.complete_character(text, uuid, jsonb),
  public.export_table(text, uuid),
  public.list_suggestions(text),
  public.answer_suggestion(text, uuid, text, text),
  public.propose_species_change(text, text, jsonb, text),
  public.apply_species_change(text, uuid, text),
  public.load_species_overrides(text),
  public.set_master_species_change(text, text, jsonb),
  public.load_my_species_changes(text),
  public.set_character_table(text, uuid, uuid, boolean),
  public.delete_character(text, uuid),
  public.evolve_pokemon(text, uuid, uuid, text, text, text),
  public.list_restore_points(text, uuid),
  public.restore_table(text, bigint),
  public.pokemon_id_ok(text),
  public.note_pokemon_in_pokedex(),
  public.copy_account_wanted(uuid, uuid),
  public.pokedex_rewards(uuid, uuid, uuid),
  public.mark_pokedex_seen(uuid, uuid, text),
  public.load_pokedex(text),
  public.set_pokedex_wanted(text, uuid, text, boolean),
  public.item_name(text),
  public.bag_add(uuid, text, integer),
  public.character_items_json(uuid),
  public.pokemon_json(uuid),
  public.character_json(uuid),
  public.character_summary_json(uuid),
  public.add_item(text, uuid, uuid, text, integer),
  public.set_item_pocket(text, uuid, text, text),
  public.give_item(text, uuid, uuid, text, integer, uuid),
  public.hold_item(text, uuid, uuid, text, text),
  public.release_pokemon(text, uuid, uuid, text),
  public.digitize_pokemon(text, uuid, uuid),
  public.form_base_hp(text),
  public.current_season(),
  public.ball_bonus(text, integer, text[], boolean, integer),
  public.status_capture_bonus(text),
  public.capture_score(integer, text, integer, integer, integer, text, integer, integer, text[], boolean, integer),
  public.encounter_json(uuid, uuid),
  public.start_encounter(text, uuid, text, text, text),
  public.get_table_encounter(text, uuid),
  public.update_encounter(text, uuid, jsonb),
  public.encounter_action(text, uuid, text),
  public.throw_ball(text, uuid, uuid, text, jsonb),
  public.clean_suggestion_attachment(jsonb),
  public.suggestion_image_data(text),
  public.suggestion_attachments_for(jsonb, boolean),
  public.clean_suggestion_category(text),
  public.suggestion_of_key(uuid, text),
  public.send_suggestion(text, text, text, jsonb, text),
  public.edit_my_suggestion(text, uuid, text, text, text),
  public.withdraw_my_suggestion(text, uuid, text),
  public.load_suggestion_image(text, uuid),
  public.report_suggestion_image(text, uuid),
  public.hide_suggestion_image(text, uuid, boolean)
  from public, anon, authenticated;

grant execute on function
  public.complete_character(text, uuid, jsonb),
  public.export_table(text, uuid),
  public.list_suggestions(text),
  public.answer_suggestion(text, uuid, text, text),
  public.propose_species_change(text, text, jsonb, text),
  public.apply_species_change(text, uuid, text),
  public.load_species_overrides(text),
  public.set_master_species_change(text, text, jsonb),
  public.load_my_species_changes(text),
  public.set_character_table(text, uuid, uuid, boolean),
  public.delete_character(text, uuid),
  public.evolve_pokemon(text, uuid, uuid, text, text, text),
  public.list_restore_points(text, uuid),
  public.restore_table(text, bigint),
  public.load_pokedex(text),
  public.set_pokedex_wanted(text, uuid, text, boolean),
  public.add_item(text, uuid, uuid, text, integer),
  public.set_item_pocket(text, uuid, text, text),
  public.give_item(text, uuid, uuid, text, integer, uuid),
  public.hold_item(text, uuid, uuid, text, text),
  public.release_pokemon(text, uuid, uuid, text),
  public.digitize_pokemon(text, uuid, uuid),
  public.start_encounter(text, uuid, text, text, text),
  public.get_table_encounter(text, uuid),
  public.update_encounter(text, uuid, jsonb),
  public.encounter_action(text, uuid, text),
  public.throw_ball(text, uuid, uuid, text, jsonb),
  public.send_suggestion(text, text, text, jsonb, text),
  public.edit_my_suggestion(text, uuid, text, text, text),
  public.withdraw_my_suggestion(text, uuid, text),
  public.load_suggestion_image(text, uuid),
  public.report_suggestion_image(text, uuid),
  public.hide_suggestion_image(text, uuid, boolean)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
