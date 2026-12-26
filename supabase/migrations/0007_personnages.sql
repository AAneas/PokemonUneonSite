-- 0007 (26/12/2026) : les personnages et leur premier Pokémon (DOCUMENT_CODAGE.md, §14 et annexe J.2).
-- Peut être rejoué sans erreur.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier (décisions de l'annexe I.7) :
--   1. chaque table a un scénario, choisi par ses meneurs : prologue 2 (niveau de départ 1), prologue 1 (niveau 2)
--      ou campagne (niveau 5, par défaut) ;
--   2. un compte a autant de personnages qu'il veut. Un personnage est d'abord un brouillon, enregistré à chaque
--      champ ; il est créé quand il a un nom et un premier Pokémon. Un seul brouillon à la fois ; il ne bloque rien,
--      le site rappelle seulement qu'il n'est pas terminé (questionnaire 62) ;
--   3. à la fin de la création, la base tire le d1000 du premier Pokémon (777 = chromatique, le joueur peut refuser)
--      et lui donne le niveau du scénario de la table choisie (5 sans table). Le site envoie les capacités du
--      Pokémon pour chacun des niveaux possibles : la base garde celles du niveau qu'elle a donné ;
--   4. un personnage joue dans une ou plusieurs tables de son joueur ; dans chaque table, le joueur choisit son
--      personnage actif. Un meneur crée aussi des PNJ, qui jouent dans les tables qu'il mène ;
--   5. après la création, le joueur change les textes et l'apparence de son personnage, le surnom et les capacités
--      de ses Pokémon ; un meneur d'une table où joue le personnage peut tout changer, chiffres compris ;
--   6. les membres d'une table voient le nom, le genre et l'illustration des personnages qui y jouent ; ses meneurs
--      voient leurs fiches entières.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Tables

alter table public.tables add column if not exists scenario text not null default 'campagne'
  check (scenario in ('prologue2', 'prologue1', 'campagne'));

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  -- Le joueur, ou pour un PNJ le meneur qui l'a créé.
  user_id uuid not null references public.profiles (id) on delete cascade,
  npc boolean not null default false,
  -- Vrai tant que la création n'est pas terminée.
  draft boolean not null default true,
  -- Les textes du joueur : nom, âge, taille, genre, histoire, rencontre, zone d'origine du Pokémon, illustration,
  -- coque du Smartphone ; pendant la création, aussi le premier Pokémon choisi, la table et le mode Nuzlocke.
  sheet jsonb not null default '{}'::jsonb,
  -- Points de réputation : 2 000 au départ, changés par le meneur (le registre viendra plus tard).
  ptdr integer not null default 2000,
  -- Palier d'expertise (suggestion S14), choisi par le meneur.
  expertise text not null default 'debutant' check (expertise in ('debutant', 'confirme', 'avance', 'expert')),
  nuzlocke boolean not null default false,
  -- Titre (classe de dresseur), donné par le meneur.
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists characters_user_id on public.characters (user_id);
-- Un seul brouillon par compte.
create unique index if not exists characters_one_draft on public.characters (user_id) where draft;

create table if not exists public.character_pokemon (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters (id) on delete cascade,
  -- La forme, par son identifiant du Pokédex (colonne A du tableur, ou numéro officiel).
  form_id text not null,
  -- Vide : le nom de l'espèce, qui suit l'évolution.
  nickname text not null default '',
  sex text check (sex in ('m', 'f')),
  level integer not null check (level between 1 and 1000),
  -- PV actuels ; null : au maximum.
  hp integer check (hp >= 0),
  status text,
  shiny boolean not null default false,
  moves text[] not null default '{}',
  held_item text,
  -- Place dans l'équipe (1 à 6) ; null : au PC.
  slot integer check (slot between 1 and 6),
  -- Le premier Pokémon du personnage, choisi à la création.
  starter boolean not null default false,
  -- Région d'origine notée à la création (Uneon, Classique, Alola…), sans effet sur la forme.
  region text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists character_pokemon_character_id on public.character_pokemon (character_id);
create unique index if not exists character_pokemon_slot on public.character_pokemon (character_id, slot) where slot is not null;

create table if not exists public.table_characters (
  table_id uuid not null references public.tables (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (table_id, character_id)
);
create index if not exists table_characters_character_id on public.table_characters (character_id);

-- Le personnage que le joueur fait jouer dans la table.
alter table public.table_memberships
  add column if not exists active_character_id uuid references public.characters (id) on delete set null;

alter table public.characters enable row level security;
alter table public.character_pokemon enable row level security;
alter table public.table_characters enable row level security;
revoke all on public.characters, public.character_pokemon, public.table_characters from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Fonctions internes (jamais appelées par le site)

-- Comme en 0005, avec le scénario.
create or replace function public.table_json(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'inviteCode', t.invite_code, 'ownerId', t.owner_id,
    'capstickObtained', t.capstick_obtained, 'scenario', t.scenario, 'createdAt', t.created_at, 'updatedAt', t.updated_at)
  from public.tables t where t.id = p_table;
$$;

-- Un texte de la fiche : sans espaces autour, coupé à p_max caractères ; vide quand ce n'est pas un texte.
create or replace function public.character_text(p_value jsonb, p_max integer)
returns text
language sql
immutable
as $$
  select left(btrim(case when jsonb_typeof(p_value) = 'string' then p_value #>> '{}' else '' end), p_max);
$$;

-- Une liste de capacités : des noms non vides, chacun une fois, dans l'ordre, p_max au plus.
create or replace function public.character_moves(p_moves jsonb, p_max integer)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(m.name order by m.first), '{}')
  from (
    select left(btrim(e.value), 60) as name, min(e.ord) as first
    from jsonb_array_elements_text(case when jsonb_typeof(p_moves) = 'array' then p_moves else '[]'::jsonb end)
      with ordinality as e(value, ord)
    where btrim(e.value) <> ''
    group by 1
    order by 2
    limit p_max
  ) m;
$$;

-- La fiche telle qu'elle est gardée : les champs connus seulement, bornés. Pendant la création, aussi le premier
-- Pokémon choisi, la table choisie et le mode Nuzlocke.
create or replace function public.clean_character_sheet(p_sheet jsonb, p_draft boolean)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_sheet jsonb := case when jsonb_typeof(p_sheet) = 'object' then p_sheet else '{}'::jsonb end;
  v_gender text := public.character_text(v_sheet -> 'gender', 20);
  v_illustration text := public.character_text(v_sheet -> 'illustration', 2000);
  v_starter jsonb := v_sheet -> 'starter';
  v_table text := public.character_text(v_sheet -> 'tableId', 40);
  v_result jsonb;
begin
  if v_gender not in ('fille', 'garcon', 'indetermine') then
    v_gender := 'indetermine';
  end if;
  if v_illustration <> '' and v_illustration !~* '^https?://' then
    raise exception 'L''illustration doit être une adresse web (https://…).';
  end if;
  v_result := jsonb_build_object(
    'name', public.character_text(v_sheet -> 'name', 60),
    'age', public.character_text(v_sheet -> 'age', 40),
    'height', public.character_text(v_sheet -> 'height', 40),
    'gender', v_gender,
    'story', public.character_text(v_sheet -> 'story', 4000),
    'encounter', public.character_text(v_sheet -> 'encounter', 2000),
    'origin', public.character_text(v_sheet -> 'origin', 60),
    'illustration', v_illustration,
    'shell', public.character_text(v_sheet -> 'shell', 30));
  if not p_draft then
    return v_result;
  end if;
  return v_result || jsonb_build_object(
    'nuzlocke', coalesce(v_sheet -> 'nuzlocke' = 'true'::jsonb, false),
    'tableId', case when v_table ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then to_jsonb(lower(v_table)) else 'null'::jsonb end,
    'starter', case when jsonb_typeof(v_starter) = 'object' and public.character_text(v_starter -> 'pokemonId', 20) <> ''
      then jsonb_build_object(
        'pokemonId', public.character_text(v_starter -> 'pokemonId', 20),
        'nickname', public.character_text(v_starter -> 'nickname', 30),
        'sex', case when v_starter ->> 'sex' in ('m', 'f') then v_starter -> 'sex' else 'null'::jsonb end,
        'region', public.character_text(v_starter -> 'region', 20))
      else 'null'::jsonb end);
end;
$$;

create or replace function public.pokemon_json(p_pokemon uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', cp.id, 'formId', cp.form_id, 'nickname', cp.nickname, 'sex', cp.sex, 'level', cp.level,
    'hp', cp.hp, 'status', cp.status, 'shiny', cp.shiny, 'moves', to_jsonb(cp.moves), 'heldItem', cp.held_item,
    'slot', cp.slot, 'starter', cp.starter, 'region', cp.region, 'createdAt', cp.created_at)
  from public.character_pokemon cp where cp.id = p_pokemon;
$$;

-- La fiche entière d'un personnage, avec ses Pokémon (l'équipe dans l'ordre, puis le PC), ses tables et celles où il
-- est le personnage actif de son joueur.
create or replace function public.character_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'userId', c.user_id, 'ownerName', p.display_name, 'npc', c.npc, 'draft', c.draft,
    'sheet', c.sheet, 'ptdr', c.ptdr, 'expertise', c.expertise, 'nuzlocke', c.nuzlocke, 'title', c.title,
    'createdAt', c.created_at, 'updatedAt', c.updated_at,
    'tableIds', coalesce((
      select jsonb_agg(tc.table_id order by tc.added_at, tc.table_id)
      from public.table_characters tc where tc.character_id = c.id), '[]'::jsonb),
    'activeIn', coalesce((
      select jsonb_agg(m.table_id order by m.table_id)
      from public.table_memberships m where m.active_character_id = c.id and m.user_id = c.user_id), '[]'::jsonb),
    'pokemon', coalesce((
      select jsonb_agg(public.pokemon_json(cp.id) order by cp.slot nulls last, cp.created_at, cp.id)
      from public.character_pokemon cp where cp.character_id = c.id), '[]'::jsonb))
  from public.characters c join public.profiles p on p.id = c.user_id
  where c.id = p_character;
$$;

-- Ce que les autres membres d'une table voient d'un personnage qui y joue.
create or replace function public.character_summary_json(p_character uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'userId', c.user_id, 'ownerName', p.display_name, 'npc', c.npc, 'draft', c.draft,
    'title', c.title, 'name', coalesce(c.sheet ->> 'name', ''), 'gender', coalesce(c.sheet ->> 'gender', 'indetermine'),
    'illustration', coalesce(c.sheet ->> 'illustration', ''))
  from public.characters c join public.profiles p on p.id = c.user_id
  where c.id = p_character;
$$;

-- Vrai quand p_user est meneur de p_table et que le personnage y joue, son joueur en étant toujours membre.
create or replace function public.masters_character(p_user uuid, p_table uuid, p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_master_of(p_user, p_table) and exists (
    select 1 from public.table_characters tc
    join public.characters c on c.id = tc.character_id
    join public.table_memberships m on m.table_id = tc.table_id and m.user_id = c.user_id
    where tc.table_id = p_table and tc.character_id = p_character);
$$;

-- Un personnage entre dans une table : son joueur doit en être membre (meneur, pour un PNJ), et la table avoir un
-- meneur. Il devient le personnage actif de son joueur dans la table si celui-ci n'en a pas encore.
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
  insert into public.table_characters (table_id, character_id) values (p_table, p_character)
  on conflict (table_id, character_id) do nothing;
  if not v_npc then
    update public.table_memberships set active_character_id = p_character
    where table_id = p_table and user_id = p_user and active_character_id is null;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Fonctions du site

-- Un meneur de la table choisit son scénario, qui donne le niveau de départ des personnages créés pour elle.
create or replace function public.set_table_scenario(p_token text, p_table uuid, p_scenario text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut choisir son scénario.';
  end if;
  if p_scenario is null or p_scenario not in ('prologue2', 'prologue1', 'campagne') then
    raise exception 'Scénario inconnu.';
  end if;
  update public.tables set scenario = p_scenario, updated_at = now() where id = p_table;
end;
$$;

-- Les personnages du compte, PNJ compris, le plus ancien d'abord.
create or replace function public.list_characters(p_token text)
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
    select jsonb_agg(public.character_json(c.id) order by c.created_at, c.id)
    from public.characters c where c.user_id = v_user), '[]'::jsonb);
end;
$$;

-- Commence un personnage : un brouillon, pour une table choisie d'avance ou non. Un PNJ est l'affaire d'un meneur.
create or replace function public.create_character(p_token text, p_npc boolean, p_table uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character uuid;
begin
  if coalesce(p_npc, false) and not public.is_any_master(v_user) then
    raise exception 'Seul un meneur peut créer un PNJ.';
  end if;
  if exists (select 1 from public.characters where user_id = v_user and draft) then
    raise exception 'Terminez d''abord le personnage en cours de création.';
  end if;
  insert into public.characters (user_id, npc, sheet)
  values (v_user, coalesce(p_npc, false), public.clean_character_sheet(jsonb_build_object('tableId', p_table), true))
  returning id into v_character;
  return public.character_json(v_character);
exception when unique_violation then
  -- Deux onglets au même instant : l'index a tranché.
  raise exception 'Terminez d''abord le personnage en cours de création.';
end;
$$;

-- Le joueur enregistre la fiche de son personnage : tout pendant la création, ensuite ses textes et son apparence.
create or replace function public.save_character(p_token text, p_id uuid, p_sheet jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_draft boolean;
begin
  select draft into v_draft from public.characters where id = p_id and user_id = v_user;
  if v_draft is null then
    raise exception 'Personnage introuvable.';
  end if;
  update public.characters set sheet = public.clean_character_sheet(p_sheet, v_draft), updated_at = now() where id = p_id;
  return public.character_json(p_id);
end;
$$;

-- Termine la création : le nom et le premier Pokémon sont obligatoires. La base tire le d1000 (777 = chromatique)
-- et donne le niveau du scénario de la table choisie (5 sans table). p_moves : pour chaque niveau possible
-- ("1", "2", "5"), les capacités que le site a trouvées pour le Pokémon (les 4 dernières apprises à ce niveau).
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
  values (p_id, v_starter ->> 'pokemonId', coalesce(v_starter ->> 'nickname', ''), v_starter ->> 'sex', v_level,
    floor(random() * 1000)::integer + 1 = 777,
    public.character_moves(case when jsonb_typeof(p_moves) = 'object' then p_moves -> v_level::text end, 4),
    1, true, coalesce(v_starter ->> 'region', ''));
  update public.characters
  set draft = false, nuzlocke = coalesce(sheet -> 'nuzlocke' = 'true'::jsonb, false),
    sheet = public.clean_character_sheet(sheet, false), updated_at = now()
  where id = p_id;
  return public.character_json(p_id);
end;
$$;

-- Le joueur refuse la chromaticité d'un de ses Pokémon (proposé à la fin de la création).
create or replace function public.refuse_shiny(p_token text, p_pokemon uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  update public.character_pokemon cp set shiny = false
  from public.characters c
  where cp.id = p_pokemon and c.id = cp.character_id and c.user_id = v_user;
  if not found then
    raise exception 'Pokémon introuvable.';
  end if;
end;
$$;

-- Le joueur supprime son personnage partout, avec ses Pokémon (ou abandonne un brouillon).
create or replace function public.delete_character(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.characters where id = p_id and user_id = public.session_user_id(p_token);
  if not found then
    raise exception 'Personnage introuvable.';
  end if;
end;
$$;

-- Le joueur fait entrer son personnage dans une de ses tables, ou l'en retire (il reste dans les autres).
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
  delete from public.table_characters where table_id = p_table and character_id = p_character;
  update public.table_memberships set active_character_id = null
  where table_id = p_table and active_character_id = p_character;
end;
$$;

-- Le joueur choisit son personnage actif dans une table, parmi les siens qui y jouent (null : aucun).
create or replace function public.set_active_character(p_token text, p_table uuid, p_character uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if p_character is not null and not exists (
    select 1 from public.table_characters tc join public.characters c on c.id = tc.character_id
    where tc.table_id = p_table and tc.character_id = p_character and c.user_id = v_user and not c.npc) then
    raise exception 'Ce personnage ne joue pas dans cette table.';
  end if;
  update public.table_memberships set active_character_id = p_character where table_id = p_table and user_id = v_user;
  if not found then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
end;
$$;

-- Les personnages qui jouent dans une table, pour ses membres : fiche entière pour ses meneurs et pour son propre
-- joueur (« full »), nom, genre et illustration pour les autres. « active » : le personnage actif de son joueur.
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
      || jsonb_build_object('active', m.active_character_id is not distinct from c.id)
      order by c.npc, public.pseudonyme_key(p.pseudonyme), c.created_at, c.id)
    from public.table_characters tc
    join public.characters c on c.id = tc.character_id
    join public.table_memberships m on m.table_id = tc.table_id and m.user_id = c.user_id
    join public.profiles p on p.id = c.user_id
    where tc.table_id = p_table), '[]'::jsonb);
end;
$$;

-- Un meneur d'une table où joue le personnage change sa fiche, chiffres compris. p_changes peut contenir « sheet »
-- (les textes), « ptdr », « expertise », « nuzlocke » et « title » ; ce qu'il ne contient pas reste tel quel.
create or replace function public.master_update_character(p_token text, p_table uuid, p_id uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
begin
  if not public.masters_character(public.session_user_id(p_token), p_table, p_id) then
    raise exception 'Seul un meneur d''une table où joue ce personnage peut changer ses chiffres.';
  end if;
  if v_changes ? 'ptdr' and (jsonb_typeof(v_changes -> 'ptdr') <> 'number'
      or (v_changes ->> 'ptdr')::numeric <> trunc((v_changes ->> 'ptdr')::numeric)
      or abs((v_changes ->> 'ptdr')::numeric) > 1000000000) then
    raise exception 'Les PtdR doivent être un nombre entier.';
  end if;
  if v_changes ? 'expertise' and coalesce(v_changes ->> 'expertise', '') not in ('debutant', 'confirme', 'avance', 'expert') then
    raise exception 'Palier d''expertise inconnu.';
  end if;
  update public.characters set
    sheet = case when v_changes ? 'sheet' then public.clean_character_sheet(v_changes -> 'sheet', false) else sheet end,
    ptdr = case when v_changes ? 'ptdr' then (v_changes ->> 'ptdr')::integer else ptdr end,
    expertise = case when v_changes ? 'expertise' then v_changes ->> 'expertise' else expertise end,
    nuzlocke = case when v_changes ? 'nuzlocke' then coalesce(v_changes -> 'nuzlocke' = 'true'::jsonb, false) else nuzlocke end,
    title = case when v_changes ? 'title' then nullif(public.character_text(v_changes -> 'title', 60), '') else title end,
    updated_at = now()
  where id = p_id;
  return public.character_json(p_id);
end;
$$;

-- Change un Pokémon d'un personnage. Son joueur : le surnom et les capacités (hors combat, sans l'accord du
-- meneur) ; un meneur d'une table où joue le personnage (p_table) : aussi le niveau, les PV, le statut, le sexe et
-- la chromaticité. Ce que p_changes ne contient pas reste tel quel ; « hp » à null remet les PV au maximum.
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
-- 4. Droits : le site (rôle anon, clé publique) n'appelle que les fonctions ci-dessous

revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.sign_up(text, text),
  public.sign_in(text, text),
  public.sign_out(text),
  public.current_account(text),
  public.change_password(text, text, text),
  public.change_pseudonyme(text, text),
  public.delete_account(text),
  public.request_password_reset(text),
  public.cancel_password_reset(text),
  public.list_password_reset_requests(text),
  public.set_temporary_password(text, uuid, text),
  public.find_pseudonymes(text),
  public.list_tables(text),
  public.create_table(text, text),
  public.join_table(text, text),
  public.set_capstick_obtained(text, uuid, boolean),
  public.rename_table(text, uuid, text),
  public.delete_table(text, uuid),
  public.promote_to_master(text, uuid, uuid),
  public.demote_to_player(text, uuid, uuid),
  public.remove_member(text, uuid, uuid),
  public.rename_member(text, uuid, uuid, text),
  public.leave_table(text, uuid),
  public.list_masterless_tables(text),
  public.take_over_table(text, uuid),
  public.regenerate_invite_code(text, uuid),
  public.load_user_settings(text),
  public.save_user_settings(text, jsonb),
  public.load_artwork_directions(text),
  public.save_artwork_direction(text, text, boolean),
  public.list_suggestions(text),
  public.add_suggestion(text, text),
  public.answer_suggestion(text, uuid, text, text),
  public.add_suggestion_comment(text, uuid, text),
  public.react_to_suggestion(text, uuid, text),
  public.delete_suggestion(text, uuid),
  public.set_table_scenario(text, uuid, text),
  public.list_characters(text),
  public.create_character(text, boolean, uuid),
  public.save_character(text, uuid, jsonb),
  public.complete_character(text, uuid, jsonb),
  public.refuse_shiny(text, uuid),
  public.delete_character(text, uuid),
  public.set_character_table(text, uuid, uuid, boolean),
  public.set_active_character(text, uuid, uuid),
  public.list_table_characters(text, uuid),
  public.master_update_character(text, uuid, uuid, jsonb),
  public.update_pokemon(text, uuid, uuid, jsonb)
  to anon, authenticated;

-- L'API relit la liste des fonctions (Supabase le fait aussi de lui-même après un changement).
notify pgrst, 'reload schema';

commit;
