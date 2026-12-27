-- La base complète du site, pour installer un projet Supabase neuf en une fois : à coller dans l'éditeur SQL d'un
-- projet vide. Une base qui existe déjà reçoit plutôt les migrations de supabase/migrations, une par une.
--
-- Fichier écrit par `npm run schema:sql`, à partir des migrations 0001 à 0014 : ne pas le modifier à la main.

-- =========================================================================================================
-- 0001_schema_initial.sql
-- =========================================================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  pseudonyme text unique not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.tables (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.table_memberships (
  table_id uuid not null references public.tables(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('mj', 'joueur')),
  created_at timestamptz not null default now(),
  primary key (table_id, user_id)
);

alter table public.profiles enable row level security;
alter table public.tables enable row level security;
alter table public.table_memberships enable row level security;

create policy "Profiles are readable by authenticated users"
  on public.profiles for select to authenticated using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert to authenticated with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update to authenticated using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Table members can read tables"
  on public.tables for select to authenticated
  using (exists (
    select 1 from public.table_memberships m
    where m.table_id = tables.id and m.user_id = auth.uid()
  ));

create policy "Authenticated users can create tables"
  on public.tables for insert to authenticated
  with check (auth.uid() = owner_id);

create policy "Owners and masters can update tables"
  on public.tables for update to authenticated
  using (exists (
    select 1 from public.table_memberships m
    where m.table_id = tables.id and m.user_id = auth.uid() and m.role = 'mj'
  ));

create policy "Members can read memberships"
  on public.table_memberships for select to authenticated
  using (exists (
    select 1 from public.table_memberships own
    where own.table_id = table_memberships.table_id and own.user_id = auth.uid()
  ));

create policy "Users can create their own membership"
  on public.table_memberships for insert to authenticated
  with check (auth.uid() = user_id);

-- Réglages de chaque utilisateur : couleur du site, thème, mode spoiler et Pokémon capturés.
-- À exécuter une fois dans l'éditeur SQL de Supabase ; sans cette table, le site garde ces réglages
-- dans le navigateur seulement.
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "Users can read their own settings"
  on public.user_settings for select to authenticated using (auth.uid() = user_id);

create policy "Users can insert their own settings"
  on public.user_settings for insert to authenticated with check (auth.uid() = user_id);

create policy "Users can update their own settings"
  on public.user_settings for update to authenticated using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Sens de l'illustration principale des Pokémon qu'un meneur a retournée dans le Pokédex : vrai quand elle
-- regarde vers la droite. La valeur vaut pour tout le monde ; les Pokémon absents de la table gardent le sens
-- relevé dans src/data/directions.json. À exécuter une fois dans l'éditeur SQL de Supabase ; sans cette table,
-- le site garde ces corrections dans le navigateur seulement.
create table if not exists public.pokemon_artwork_directions (
  pokemon_id text primary key,
  faces_right boolean not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.pokemon_artwork_directions enable row level security;

create policy "Artwork directions are readable by authenticated users"
  on public.pokemon_artwork_directions for select to authenticated using (true);

-- Seul un meneur (rôle « mj » dans au moins une table) peut retourner une illustration.
create policy "Game masters can insert artwork directions"
  on public.pokemon_artwork_directions for insert to authenticated
  with check (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ));

create policy "Game masters can update artwork directions"
  on public.pokemon_artwork_directions for update to authenticated
  using (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ))
  with check (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ));

-- Boîte à propositions : chacun écrit une proposition, un meneur la valide ou la refuse avec un commentaire
-- facultatif. Les propositions sont anonymes : aucune colonne ne garde qui les a écrites ni qui y a répondu.
-- À exécuter une fois dans l'éditeur SQL de Supabase ; sans cette table, la boîte ne s'ouvre pas.
create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 1 and 2000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'refused')),
  answer text check (answer is null or char_length(answer) <= 1000),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);

alter table public.suggestions enable row level security;

create policy "Suggestions are readable by authenticated users"
  on public.suggestions for select to authenticated using (true);

-- Une nouvelle proposition attend toujours la réponse d'un meneur.
create policy "Authenticated users can add suggestions"
  on public.suggestions for insert to authenticated
  with check (status = 'pending' and answer is null and answered_at is null);

-- Seul un meneur (rôle « mj » dans au moins une table) valide ou refuse une proposition.
create policy "Game masters can answer suggestions"
  on public.suggestions for update to authenticated
  using (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ))
  with check (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ));

-- =========================================================================================================
-- 0002_capstick_et_meneurs.sql
-- =========================================================================================================

-- 0002 (25/12/2026) : case « 🌀 Capstick obtenu » des tables, arrivée dans une table par son code et
-- promotion d'un joueur en meneur par des fonctions serveur (DOCUMENT_CODAGE.md, annexes I.7 et M.2).
-- Peut être rejoué sans erreur.

-- Case cochée par un meneur de la table : ses joueurs voient alors le bouton « Capstick » du menu.
-- La règle « Owners and masters can update tables » permet déjà aux meneurs de la modifier.
alter table public.tables add column if not exists capstick_obtained boolean not null default false;

-- Rejoindre une table : le code d'invitation est vérifié ici et le rôle est toujours « joueur ».
-- Avant, un utilisateur qui connaissait l'identifiant d'une table pouvait s'y inscrire lui-même comme meneur.
create or replace function public.join_table(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_table uuid;
begin
  if auth.uid() is null then
    raise exception 'Connexion requise.';
  end if;
  select id into v_table from public.tables where invite_code = upper(trim(p_invite_code));
  if v_table is null then
    raise exception 'Code d''invitation introuvable.';
  end if;
  insert into public.table_memberships (table_id, user_id, role)
  values (v_table, auth.uid(), 'joueur')
  on conflict (table_id, user_id) do nothing;
  return v_table;
end;
$$;

revoke all on function public.join_table(text) from public, anon;
grant execute on function public.join_table(text) to authenticated;

-- Un meneur de la table fait passer un de ses joueurs meneur ; le joueur garde tout ce qu'il avait.
create or replace function public.promote_to_master(p_table uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.table_memberships m
    where m.table_id = p_table and m.user_id = auth.uid() and m.role = 'mj'
  ) then
    raise exception 'Seul un meneur de la table peut faire passer un joueur meneur.';
  end if;
  update public.table_memberships set role = 'mj' where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce joueur n''est pas dans la table.';
  end if;
end;
$$;

revoke all on function public.promote_to_master(uuid, uuid) from public, anon;
grant execute on function public.promote_to_master(uuid, uuid) to authenticated;

-- Seul le créateur d'une table s'y ajoute directement, comme meneur ; les autres passent par join_table.
drop policy if exists "Users can create their own membership" on public.table_memberships;
drop policy if exists "Table creators can add themselves as masters" on public.table_memberships;
create policy "Table creators can add themselves as masters"
  on public.table_memberships for insert to authenticated
  with check (
    auth.uid() = user_id
    and role = 'mj'
    and exists (select 1 from public.tables t where t.id = table_id and t.owner_id = auth.uid())
  );

-- =========================================================================================================
-- 0003_propositions_commentaires_reactions.sql
-- =========================================================================================================

-- 0003 (25/12/2026) : boîte à propositions, commentaires des joueurs, réactions 👍 / 👎 et suppression d'une
-- proposition par un meneur. Peut être rejoué sans erreur.

-- Un meneur supprime une proposition ; ses commentaires et réactions partent avec elle.
drop policy if exists "Game masters can delete suggestions" on public.suggestions;
create policy "Game masters can delete suggestions"
  on public.suggestions for delete to authenticated
  using (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ));

-- Commentaires : anonymes, comme les propositions (aucune colonne ne garde qui les a écrits).
create table if not exists public.suggestion_comments (
  id uuid primary key default gen_random_uuid(),
  suggestion_id uuid not null references public.suggestions (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.suggestion_comments enable row level security;

drop policy if exists "Suggestion comments are readable by authenticated users" on public.suggestion_comments;
create policy "Suggestion comments are readable by authenticated users"
  on public.suggestion_comments for select to authenticated using (true);

drop policy if exists "Authenticated users can comment suggestions" on public.suggestion_comments;
create policy "Authenticated users can comment suggestions"
  on public.suggestion_comments for insert to authenticated with check (true);

-- Réactions : une par compte et par proposition. Chacun ne lit que la sienne ; les nombres de 👍 et de 👎
-- viennent de la fonction suggestion_reaction_counts, qui ne dit pas qui a réagi.
create table if not exists public.suggestion_reactions (
  suggestion_id uuid not null references public.suggestions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reaction text not null check (reaction in ('up', 'down')),
  primary key (suggestion_id, user_id)
);

alter table public.suggestion_reactions enable row level security;

drop policy if exists "Users read their own reactions" on public.suggestion_reactions;
create policy "Users read their own reactions"
  on public.suggestion_reactions for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users add their own reactions" on public.suggestion_reactions;
create policy "Users add their own reactions"
  on public.suggestion_reactions for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users change their own reactions" on public.suggestion_reactions;
create policy "Users change their own reactions"
  on public.suggestion_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Users take back their own reactions" on public.suggestion_reactions;
create policy "Users take back their own reactions"
  on public.suggestion_reactions for delete to authenticated using (user_id = auth.uid());

create or replace function public.suggestion_reaction_counts()
returns table (suggestion_id uuid, up bigint, down bigint)
language sql
stable
security definer
set search_path = public
as $$
  select r.suggestion_id,
    count(*) filter (where r.reaction = 'up'),
    count(*) filter (where r.reaction = 'down')
  from public.suggestion_reactions r
  where auth.uid() is not null
  group by r.suggestion_id;
$$;

revoke all on function public.suggestion_reaction_counts() from public, anon;
grant execute on function public.suggestion_reaction_counts() to authenticated;

-- =========================================================================================================
-- 0004_gestion_des_tables.sql
-- =========================================================================================================

-- 0004 (25/12/2026) : gestion des tables (DOCUMENT_CODAGE.md, annexes I.7 et M.2) : repasser un meneur joueur,
-- retirer un membre, quitter une table, la supprimer, changer son code d'invitation, et le récapitulatif
-- anonyme des phobies de la table pour ses meneurs. Peut être rejoué sans erreur.

-- Vrai quand l'utilisateur connecté est meneur de la table.
create or replace function public.is_table_master(p_table uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.table_memberships m
    where m.table_id = p_table and m.user_id = auth.uid() and m.role = 'mj'
  );
$$;

revoke all on function public.is_table_master(uuid) from public, anon;
grant execute on function public.is_table_master(uuid) to authenticated;

-- Un meneur de la table fait repasser un autre meneur joueur ; jamais le créateur de la table.
create or replace function public.demote_to_player(p_table uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_table_master(p_table) then
    raise exception 'Seul un meneur de la table peut faire repasser un meneur joueur.';
  end if;
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = p_user) then
    raise exception 'Le créateur de la table reste meneur.';
  end if;
  update public.table_memberships set role = 'joueur' where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce membre n''est pas dans la table.';
  end if;
end;
$$;

-- Un meneur de la table en retire un membre ; jamais le créateur de la table.
create or replace function public.remove_member(p_table uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_table_master(p_table) then
    raise exception 'Seul un meneur de la table peut en retirer un membre.';
  end if;
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = p_user) then
    raise exception 'Le créateur de la table ne peut pas en être retiré.';
  end if;
  delete from public.table_memberships where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce membre n''est pas dans la table.';
  end if;
end;
$$;

-- Un membre quitte une table ; le créateur ne la quitte pas (il peut la supprimer).
create or replace function public.leave_table(p_table uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = auth.uid()) then
    raise exception 'Le créateur ne quitte pas sa table : il peut la supprimer.';
  end if;
  delete from public.table_memberships where table_id = p_table and user_id = auth.uid();
  if not found then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
end;
$$;

-- Un meneur de la table lui donne un nouveau code d'invitation ; l'ancien ne marche plus.
create or replace function public.regenerate_invite_code(p_table uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not public.is_table_master(p_table) then
    raise exception 'Seul un meneur de la table peut changer son code d''invitation.';
  end if;
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.tables where invite_code = v_code);
  end loop;
  update public.tables set invite_code = v_code, updated_at = now() where id = p_table;
  return v_code;
end;
$$;

-- Récapitulatif des phobies de la table, pour ses meneurs : les catégories cochées par ses membres et les
-- phobies « Autre », sans dire qui les a cochées (les réglages restent illisibles pour les autres comptes).
create or replace function public.table_phobias(p_table uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_table_master(p_table) then
    raise exception 'Seul un meneur de la table voit ses phobies.';
  end if;
  return coalesce((
    select array_agg(distinct value order by value)
    from public.table_memberships m
    join public.user_settings s on s.user_id = m.user_id
    cross join lateral (
      select jsonb_array_elements_text(coalesce(s.data -> 'phobias', '[]'::jsonb)) as value
      union
      select 'Autre : ' || jsonb_array_elements_text(coalesce(s.data -> 'customPhobias', '[]'::jsonb))
    ) phobias
    where m.table_id = p_table
  ), '{}');
end;
$$;

revoke all on function public.demote_to_player(uuid, uuid) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.leave_table(uuid) from public, anon;
revoke all on function public.regenerate_invite_code(uuid) from public, anon;
revoke all on function public.table_phobias(uuid) from public, anon;
grant execute on function public.demote_to_player(uuid, uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.leave_table(uuid) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.table_phobias(uuid) to authenticated;

-- Seul le créateur supprime sa table ; ses membres partent avec elle (on delete cascade).
drop policy if exists "Owners can delete tables" on public.tables;
create policy "Owners can delete tables"
  on public.tables for delete to authenticated
  using (owner_id = auth.uid());

-- =========================================================================================================
-- 0005_connexion_par_pseudonyme.sql
-- =========================================================================================================

-- 0005 (25/12/2026) : connexion par pseudonyme et mot de passe, sans Supabase Auth ni adresse e-mail
-- (DOCUMENT_CODAGE.md, annexes M.2 et M.3). Peut être rejoué sans erreur.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. les comptes ne dépendent plus de auth.users : le mot de passe haché (bcrypt) est dans account_secrets,
--      les sessions ouvertes dans sessions (seule l'empreinte du jeton est gardée) ;
--   2. plus aucun accès direct aux tables : toutes les règles (policies) sont retirées, et le site passe par
--      les fonctions ci-dessous, qui reçoivent le jeton de session et vérifient les droits ;
--   3. mot de passe oublié : l'utilisateur le signale, puis un meneur d'une de ses tables lui écrit un mot de
--      passe temporaire, à changer à la connexion suivante. La demande vaut une semaine. N'importe qui peut la
--      faire pour un autre pseudonyme : le compte connecté en est averti (current_account) et peut l'annuler.
--
-- Les comptes créés avant ce fichier (Supabase Auth) n'ont pas de mot de passe ici : ils ne peuvent plus se
-- connecter, et leur pseudonyme reste pris tant que leur ligne de profiles existe. Les supprimer est à la main du
-- propriétaire de la base (tableau de bord : Authentication → Users, puis la table profiles).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Comptes et sessions

alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles alter column id set default gen_random_uuid();
-- Deux pseudonymes qui ne diffèrent que par les majuscules sont le même.
create unique index if not exists profiles_pseudonyme_lower on public.profiles (lower(pseudonyme));

create table if not exists public.account_secrets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  password_hash text not null,
  -- Vrai après un mot de passe temporaire écrit par un meneur : à changer à la connexion suivante.
  must_change_password boolean not null default false,
  -- Date du clic sur « Mot de passe oublié » ; null quand rien n'est demandé. Ne vaut qu'une semaine
  -- (public.reset_request_valid).
  reset_requested_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  token_hash bytea primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists sessions_user_id on public.sessions (user_id);

alter table public.account_secrets enable row level security;
alter table public.sessions enable row level security;

-- Les réactions pointaient vers auth.users.
alter table public.suggestion_reactions drop constraint if exists suggestion_reactions_user_id_fkey;
alter table public.suggestion_reactions alter column user_id drop default;
delete from public.suggestion_reactions r where not exists (select 1 from public.profiles p where p.id = r.user_id);
alter table public.suggestion_reactions
  add constraint suggestion_reactions_user_id_fkey foreign key (user_id) references public.profiles (id) on delete cascade;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Plus aucun accès direct : ni règles, ni droits sur les tables

do $$
declare
  v_policy record;
begin
  for v_policy in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in (
      'profiles', 'tables', 'table_memberships', 'user_settings', 'pokemon_artwork_directions',
      'suggestions', 'suggestion_comments', 'suggestion_reactions', 'account_secrets', 'sessions')
  loop
    execute format('drop policy %I on public.%I', v_policy.policyname, v_policy.tablename);
  end loop;
end;
$$;

revoke all on public.profiles, public.tables, public.table_memberships, public.user_settings,
  public.pokemon_artwork_directions, public.suggestions, public.suggestion_comments, public.suggestion_reactions,
  public.account_secrets, public.sessions
  from public, anon, authenticated;

-- Les fonctions d'avant, qui lisaient auth.uid().
drop function if exists public.join_table(text);
drop function if exists public.promote_to_master(uuid, uuid);
drop function if exists public.demote_to_player(uuid, uuid);
drop function if exists public.remove_member(uuid, uuid);
drop function if exists public.leave_table(uuid);
drop function if exists public.regenerate_invite_code(uuid);
drop function if exists public.table_phobias(uuid);
drop function if exists public.is_table_master(uuid);
drop function if exists public.suggestion_reaction_counts();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Fonctions internes (jamais appelées par le site)

-- Le compte d'un jeton de session, même s'il a un mot de passe temporaire à changer ; erreur quand le jeton est
-- absent, inconnu ou périmé. Seul change_password s'en sert directement.
create or replace function public.session_owner(p_token text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid;
begin
  if p_token is not null and p_token <> '' then
    select s.user_id into v_user from public.sessions s
    where s.token_hash = digest(p_token, 'sha256') and s.expires_at > now();
  end if;
  if v_user is null then
    raise exception 'Connexion requise.';
  end if;
  return v_user;
end;
$$;

-- Le compte d'un jeton de session, pour toutes les autres fonctions : refusé tant qu'un mot de passe temporaire
-- n'est pas changé (le site montre l'écran de changement, mais la base ne compte pas sur lui).
create or replace function public.session_user_id(p_token text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := public.session_owner(p_token);
begin
  if exists (select 1 from public.account_secrets a where a.user_id = v_user and a.must_change_password) then
    raise exception 'Changez d''abord votre mot de passe temporaire.';
  end if;
  return v_user;
end;
$$;

-- Ouvre une session et donne son jeton : 32 octets tirés au hasard, dont la base ne garde que l'empreinte.
create or replace function public.open_session(p_user uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_token text := encode(gen_random_bytes(32), 'hex');
begin
  delete from public.sessions where expires_at <= now();
  insert into public.sessions (token_hash, user_id) values (digest(v_token, 'sha256'), p_user);
  return v_token;
end;
$$;

create or replace function public.is_master_of(p_user uuid, p_table uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.table_memberships m
    where m.table_id = p_table and m.user_id = p_user and m.role = 'mj'
  );
$$;

-- Vrai quand le compte est meneur d'au moins une table.
create or replace function public.is_any_master(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.table_memberships m where m.user_id = p_user and m.role = 'mj');
$$;

create or replace function public.check_password(p_password text)
returns void
language plpgsql
immutable
as $$
begin
  if p_password is null or char_length(p_password) < 8 then
    raise exception 'Le mot de passe doit contenir au moins 8 caractères.';
  end if;
  -- bcrypt ne lit que les 72 premiers octets.
  if octet_length(p_password) > 72 then
    raise exception 'Le mot de passe dépasse 72 octets.';
  end if;
end;
$$;

create or replace function public.profile_json(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', p.id, 'pseudonyme', p.pseudonyme, 'displayName', p.display_name)
  from public.profiles p where p.id = p_user;
$$;

create or replace function public.table_json(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'inviteCode', t.invite_code, 'ownerId', t.owner_id,
    'capstickObtained', t.capstick_obtained, 'createdAt', t.created_at, 'updatedAt', t.updated_at)
  from public.tables t where t.id = p_table;
$$;

create or replace function public.new_invite_code()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text;
begin
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.tables where invite_code = v_code);
  end loop;
  return v_code;
end;
$$;

create or replace function public.clean_table_name(p_name text)
returns text
language plpgsql
immutable
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_name = '' then
    raise exception 'Le nom de la table est requis.';
  end if;
  if char_length(v_name) > 60 then
    raise exception 'Le nom de la table dépasse 60 caractères.';
  end if;
  return v_name;
end;
$$;

-- Vrai quand une demande de « Mot de passe oublié » date de moins d'une semaine (décision du 25/12/2026).
create or replace function public.reset_request_valid(p_requested_at timestamptz)
returns boolean
language sql
stable
as $$
  select p_requested_at is not null and p_requested_at > now() - interval '7 days';
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Comptes

create or replace function public.sign_up(p_pseudonyme text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_pseudonyme text := btrim(coalesce(p_pseudonyme, ''));
  v_user uuid;
begin
  if char_length(v_pseudonyme) < 2 or char_length(v_pseudonyme) > 30 then
    raise exception 'Le pseudonyme doit contenir de 2 à 30 caractères.';
  end if;
  if v_pseudonyme ~ '[[:cntrl:]]' then
    raise exception 'Le pseudonyme contient un caractère invisible.';
  end if;
  perform public.check_password(p_password);
  if exists (select 1 from public.profiles where lower(pseudonyme) = lower(v_pseudonyme)) then
    raise exception 'Ce pseudonyme est déjà pris.';
  end if;
  insert into public.profiles (pseudonyme, display_name) values (v_pseudonyme, v_pseudonyme) returning id into v_user;
  insert into public.account_secrets (user_id, password_hash) values (v_user, crypt(p_password, gen_salt('bf', 10)));
  return jsonb_build_object('token', public.open_session(v_user), 'user', public.profile_json(v_user),
    'mustChangePassword', false);
end;
$$;

-- Le même message que le pseudonyme soit inconnu ou le mot de passe faux. Aucun blocage après des échecs
-- (décision du 25/12/2026).
create or replace function public.sign_in(p_pseudonyme text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid;
  v_hash text;
  v_must_change boolean;
begin
  select p.id, s.password_hash, s.must_change_password into v_user, v_hash, v_must_change
  from public.profiles p join public.account_secrets s on s.user_id = p.id
  where lower(p.pseudonyme) = lower(btrim(coalesce(p_pseudonyme, '')));
  if v_user is null then
    -- Un hachage pour rien : sans lui, un pseudonyme inconnu répondrait plus vite qu'un mot de passe faux.
    perform crypt(coalesce(p_password, ''), gen_salt('bf', 10));
    raise exception 'Pseudonyme ou mot de passe incorrect.';
  end if;
  if p_password is null or v_hash <> crypt(p_password, v_hash) then
    raise exception 'Pseudonyme ou mot de passe incorrect.';
  end if;
  -- Qui retrouve son mot de passe n'a plus besoin qu'on le lui change.
  update public.account_secrets set reset_requested_at = null
  where user_id = v_user and reset_requested_at is not null and not must_change_password;
  return jsonb_build_object('token', public.open_session(v_user), 'user', public.profile_json(v_user),
    'mustChangePassword', v_must_change);
end;
$$;

create or replace function public.sign_out(p_token text)
returns void
language sql
security definer
set search_path = public, extensions, pg_temp
as $$
  delete from public.sessions where token_hash = digest(coalesce(p_token, ''), 'sha256');
$$;

-- Le compte de la session, ou null quand elle n'existe plus : sans erreur, pour la reprise de session.
-- passwordResetRequestedAt : date d'une demande de « Mot de passe oublié » encore valable pour ce compte ; le site
-- en avertit l'utilisateur connecté, qui peut l'annuler s'il ne l'a pas faite (cancel_password_reset).
create or replace function public.current_account(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select jsonb_build_object('user', public.profile_json(s.user_id), 'mustChangePassword', a.must_change_password,
    'passwordResetRequestedAt',
    case when public.reset_request_valid(a.reset_requested_at) then a.reset_requested_at end)
  from public.sessions s join public.account_secrets a on a.user_id = s.user_id
  where s.token_hash = digest(coalesce(p_token, ''), 'sha256') and s.expires_at > now();
$$;

-- Change le mot de passe et ferme les autres sessions du compte.
create or replace function public.change_password(p_token text, p_current text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := public.session_owner(p_token);
  v_hash text;
begin
  select password_hash into v_hash from public.account_secrets where user_id = v_user;
  if p_current is null or v_hash <> crypt(p_current, v_hash) then
    raise exception 'Mot de passe actuel incorrect.';
  end if;
  perform public.check_password(p_new);
  update public.account_secrets
  set password_hash = crypt(p_new, gen_salt('bf', 10)), must_change_password = false, reset_requested_at = null,
    updated_at = now()
  where user_id = v_user;
  delete from public.sessions where user_id = v_user and token_hash <> digest(p_token, 'sha256');
end;
$$;

-- « Mot de passe oublié » : note la demande. Ne dit jamais si le pseudonyme existe.
create or replace function public.request_password_reset(p_pseudonyme text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.account_secrets a set reset_requested_at = now()
  from public.profiles p
  where p.id = a.user_id and lower(p.pseudonyme) = lower(btrim(coalesce(p_pseudonyme, '')));
$$;

-- Le compte connecté annule une demande de « Mot de passe oublié » qu'il n'a pas faite (ou plus besoin).
create or replace function public.cancel_password_reset(p_token text)
returns void
language sql
security definer
set search_path = public, extensions, pg_temp
as $$
  update public.account_secrets set reset_requested_at = null where user_id = public.session_user_id(p_token);
$$;

-- Pour un meneur : les membres de ses tables qui ont signalé un mot de passe oublié depuis moins d'une semaine.
create or replace function public.list_password_reset_requests(p_token text)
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
    select jsonb_agg(jsonb_build_object('userId', p.id, 'pseudonyme', p.pseudonyme, 'displayName', p.display_name,
      'requestedAt', a.reset_requested_at) order by a.reset_requested_at)
    from public.account_secrets a join public.profiles p on p.id = a.user_id
    where public.reset_request_valid(a.reset_requested_at) and a.user_id <> v_user and exists (
      select 1 from public.table_memberships mine
      join public.table_memberships theirs on theirs.table_id = mine.table_id
      where mine.user_id = v_user and mine.role = 'mj' and theirs.user_id = a.user_id)
  ), '[]'::jsonb);
end;
$$;

-- Un meneur écrit un mot de passe temporaire à un membre (joueur ou meneur) d'une de ses tables, seulement si
-- ce membre a cliqué sur « Mot de passe oublié ». Ses sessions sont fermées ; il devra changer ce mot de passe.
create or replace function public.set_temporary_password(p_token text, p_user uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_master uuid := public.session_user_id(p_token);
begin
  if p_user = v_master or not exists (
    select 1 from public.table_memberships mine
    join public.table_memberships theirs on theirs.table_id = mine.table_id
    where mine.user_id = v_master and mine.role = 'mj' and theirs.user_id = p_user
  ) then
    raise exception 'Seul un meneur d''une table de ce membre peut lui écrire un mot de passe temporaire.';
  end if;
  if not exists (select 1 from public.account_secrets
                 where user_id = p_user and public.reset_request_valid(reset_requested_at)) then
    raise exception 'Ce membre n''a pas signalé de mot de passe oublié (ou sa demande a plus d''une semaine).';
  end if;
  perform public.check_password(p_password);
  update public.account_secrets
  set password_hash = crypt(p_password, gen_salt('bf', 10)), must_change_password = true, reset_requested_at = null,
    updated_at = now()
  where user_id = p_user;
  delete from public.sessions where user_id = p_user;
end;
$$;

create or replace function public.find_pseudonymes(p_token text, p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_query text := btrim(coalesce(p_query, ''));
begin
  if v_query = '' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(found.pseudonyme) from (
      select p.pseudonyme from public.profiles p
      where position(lower(v_query) in lower(p.pseudonyme)) > 0
      order by p.pseudonyme limit 8
    ) found
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Tables

-- Les tables du compte, leurs membres, et pour les tables qu'il mène le récapitulatif anonyme des phobies.
create or replace function public.list_tables(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  return jsonb_build_object(
    'tables', coalesce((
      select jsonb_agg(public.table_json(t.id) || case when mine.role = 'mj' then
          jsonb_build_object('phobias', coalesce((
            select jsonb_agg(distinct value order by value)
            from public.table_memberships m
            join public.user_settings s on s.user_id = m.user_id
            cross join lateral (
              select jsonb_array_elements_text(
                case when jsonb_typeof(s.data -> 'phobias') = 'array' then s.data -> 'phobias' else '[]'::jsonb end) as value
              union
              select 'Autre : ' || jsonb_array_elements_text(
                case when jsonb_typeof(s.data -> 'customPhobias') = 'array' then s.data -> 'customPhobias' else '[]'::jsonb end)
            ) phobias
            where m.table_id = t.id), '[]'::jsonb))
        else '{}'::jsonb end order by t.updated_at desc)
      from public.tables t
      join public.table_memberships mine on mine.table_id = t.id and mine.user_id = v_user), '[]'::jsonb),
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object('tableId', m.table_id, 'userId', m.user_id, 'role', m.role,
        'displayName', p.display_name))
      from public.table_memberships m
      join public.profiles p on p.id = m.user_id
      where exists (select 1 from public.table_memberships mine
        where mine.table_id = m.table_id and mine.user_id = v_user)), '[]'::jsonb));
end;
$$;

create or replace function public.create_table(p_token text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_table uuid;
begin
  insert into public.tables (name, invite_code, owner_id)
  values (public.clean_table_name(p_name), public.new_invite_code(), v_user) returning id into v_table;
  insert into public.table_memberships (table_id, user_id, role) values (v_table, v_user, 'mj');
  return public.table_json(v_table);
end;
$$;

-- Rejoindre une table par son code : le rôle est toujours « joueur ».
create or replace function public.join_table(p_token text, p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_table uuid;
begin
  select id into v_table from public.tables where invite_code = upper(btrim(coalesce(p_invite_code, '')));
  if v_table is null then
    raise exception 'Code d''invitation introuvable.';
  end if;
  insert into public.table_memberships (table_id, user_id, role) values (v_table, v_user, 'joueur')
  on conflict (table_id, user_id) do nothing;
  return public.table_json(v_table);
end;
$$;

create or replace function public.set_capstick_obtained(p_token text, p_table uuid, p_obtained boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut cocher le Capstick.';
  end if;
  update public.tables set capstick_obtained = coalesce(p_obtained, false), updated_at = now() where id = p_table;
end;
$$;

create or replace function public.rename_table(p_token text, p_table uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut la renommer.';
  end if;
  update public.tables set name = public.clean_table_name(p_name), updated_at = now() where id = p_table;
end;
$$;

-- Seul le créateur supprime sa table ; ses membres partent avec elle.
create or replace function public.delete_table(p_token text, p_table uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.tables where id = p_table and owner_id = public.session_user_id(p_token);
  if not found then
    raise exception 'Seul le créateur de la table peut la supprimer.';
  end if;
end;
$$;

create or replace function public.promote_to_master(p_token text, p_table uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut faire passer un joueur meneur.';
  end if;
  update public.table_memberships set role = 'mj' where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce joueur n''est pas dans la table.';
  end if;
end;
$$;

create or replace function public.demote_to_player(p_token text, p_table uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut faire repasser un meneur joueur.';
  end if;
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = p_user) then
    raise exception 'Le créateur de la table reste meneur.';
  end if;
  update public.table_memberships set role = 'joueur' where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce membre n''est pas dans la table.';
  end if;
end;
$$;

create or replace function public.remove_member(p_token text, p_table uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut en retirer un membre.';
  end if;
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = p_user) then
    raise exception 'Le créateur de la table ne peut pas en être retiré.';
  end if;
  delete from public.table_memberships where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce membre n''est pas dans la table.';
  end if;
end;
$$;

create or replace function public.leave_table(p_token text, p_table uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = v_user) then
    raise exception 'Le créateur ne quitte pas sa table : il peut la supprimer.';
  end if;
  delete from public.table_memberships where table_id = p_table and user_id = v_user;
  if not found then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
end;
$$;

create or replace function public.regenerate_invite_code(p_token text, p_table uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text;
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut changer son code d''invitation.';
  end if;
  v_code := public.new_invite_code();
  update public.tables set invite_code = v_code, updated_at = now() where id = p_table;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. Réglages et sens des illustrations

create or replace function public.load_user_settings(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.data from public.user_settings s where s.user_id = public.session_user_id(p_token);
$$;

create or replace function public.save_user_settings(p_token text, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 1000000 then
    raise exception 'Réglages illisibles.';
  end if;
  insert into public.user_settings (user_id, data) values (v_user, p_data)
  on conflict (user_id) do update set data = excluded.data, updated_at = now();
end;
$$;

create or replace function public.load_artwork_directions(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.session_user_id(p_token);
  return coalesce((select jsonb_object_agg(d.pokemon_id, d.faces_right) from public.pokemon_artwork_directions d),
    '{}'::jsonb);
end;
$$;

-- Seul un meneur (d'au moins une table) retourne une illustration.
create or replace function public.save_artwork_direction(p_token text, p_pokemon text, p_faces_right boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_any_master(v_user) then
    raise exception 'Seul un meneur peut retourner une illustration.';
  end if;
  if p_pokemon is null or char_length(p_pokemon) not between 1 and 100 or p_faces_right is null then
    raise exception 'Illustration inconnue.';
  end if;
  insert into public.pokemon_artwork_directions (pokemon_id, faces_right, updated_by)
  values (p_pokemon, p_faces_right, v_user)
  on conflict (pokemon_id) do update
  set faces_right = excluded.faces_right, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 7. Boîte à propositions (anonyme : aucune colonne ne garde qui écrit ni qui répond)

create or replace function public.list_suggestions(p_token text)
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
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'text', s.text, 'createdAt', s.created_at, 'status', s.status, 'answer', s.answer,
      'answeredAt', s.answered_at,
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

create or replace function public.add_suggestion(p_token text, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
  v_row public.suggestions;
begin
  perform public.session_user_id(p_token);
  if v_text = '' then
    raise exception 'La proposition est vide.';
  end if;
  if char_length(v_text) > 2000 then
    raise exception 'La proposition dépasse 2000 caractères.';
  end if;
  insert into public.suggestions (text) values (v_text) returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'text', v_row.text, 'createdAt', v_row.created_at, 'status', v_row.status,
    'answer', v_row.answer, 'answeredAt', v_row.answered_at, 'comments', '[]'::jsonb, 'up', 0, 'down', 0, 'mine', null);
end;
$$;

create or replace function public.answer_suggestion(p_token text, p_id uuid, p_status text, p_answer text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur répond à une proposition.';
  end if;
  if p_status is null or p_status not in ('accepted', 'refused') then
    raise exception 'Réponse inconnue.';
  end if;
  if char_length(v_answer) > 1000 then
    raise exception 'Le commentaire dépasse 1000 caractères.';
  end if;
  update public.suggestions set status = p_status, answer = v_answer, answered_at = now() where id = p_id;
  if not found then
    raise exception 'Proposition introuvable.';
  end if;
end;
$$;

create or replace function public.add_suggestion_comment(p_token text, p_id uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.session_user_id(p_token);
  if v_text = '' then
    raise exception 'Le commentaire est vide.';
  end if;
  if char_length(v_text) > 1000 then
    raise exception 'Le commentaire dépasse 1000 caractères.';
  end if;
  if not exists (select 1 from public.suggestions where id = p_id) then
    raise exception 'Proposition introuvable.';
  end if;
  insert into public.suggestion_comments (suggestion_id, text) values (p_id, v_text);
end;
$$;

-- 👍 ou 👎, une réaction au plus par compte et par proposition ; null reprend la sienne.
create or replace function public.react_to_suggestion(p_token text, p_id uuid, p_reaction text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if p_reaction is null then
    delete from public.suggestion_reactions where suggestion_id = p_id and user_id = v_user;
    return;
  end if;
  if p_reaction not in ('up', 'down') then
    raise exception 'Réaction inconnue.';
  end if;
  if not exists (select 1 from public.suggestions where id = p_id) then
    raise exception 'Proposition introuvable.';
  end if;
  insert into public.suggestion_reactions (suggestion_id, user_id, reaction) values (p_id, v_user, p_reaction)
  on conflict (suggestion_id, user_id) do update set reaction = excluded.reaction;
end;
$$;

create or replace function public.delete_suggestion(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur supprime une proposition.';
  end if;
  delete from public.suggestions where id = p_id;
  if not found then
    raise exception 'Proposition introuvable.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 8. Droits : le site (rôle anon, clé publique) n'appelle que les fonctions ci-dessous

revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.sign_up(text, text),
  public.sign_in(text, text),
  public.sign_out(text),
  public.current_account(text),
  public.change_password(text, text, text),
  public.request_password_reset(text),
  public.cancel_password_reset(text),
  public.list_password_reset_requests(text),
  public.set_temporary_password(text, uuid, text),
  public.find_pseudonymes(text, text),
  public.list_tables(text),
  public.create_table(text, text),
  public.join_table(text, text),
  public.set_capstick_obtained(text, uuid, boolean),
  public.rename_table(text, uuid, text),
  public.delete_table(text, uuid),
  public.promote_to_master(text, uuid, uuid),
  public.demote_to_player(text, uuid, uuid),
  public.remove_member(text, uuid, uuid),
  public.leave_table(text, uuid),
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
  public.delete_suggestion(text, uuid)
  to anon, authenticated;

-- Supabase donne par défaut l'exécution des nouvelles fonctions de public à anon et authenticated : plus
-- maintenant. PostgreSQL, lui, la donne toujours à PUBLIC (cela ne se retire pas schéma par schéma) : chaque
-- fonction ajoutée plus tard doit donc finir par « revoke all on function … from public, anon, authenticated; »
-- avant ses propres « grant » (supabase/migrations/README.md).
alter default privileges in schema public revoke execute on functions from anon, authenticated;

commit;

-- =========================================================================================================
-- 0006_pseudonymes_mots_de_passe_et_sessions.sql
-- =========================================================================================================

-- 0006 (25/12/2026) : ce qu'il faut à la Brique 1 par-dessus la 0005 (DOCUMENT_CODAGE.md, annexe I.7).
-- Peut être rejoué sans erreur.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier (décisions du 25/12/2026) :
--   1. pseudonyme : n'importe quel texte visible de 2 à 30 caractères. Deux pseudonymes qui ne diffèrent que par
--      les majuscules, les accents ou les espaces sont le même (c'est ainsi que le site les comparait déjà). Le
--      joueur change le sien quand il veut, et un meneur renomme un joueur de sa table ; l'ancien redevient libre ;
--   2. mot de passe : plus aucune règle. Il peut être vide : le pseudonyme suffit alors pour se connecter ;
--   3. session : elle vaut un an et chaque visite la prolonge d'un an, donc on reste connecté sur un appareil
--      jusqu'à « Se déconnecter » (ou jusqu'à un an sans visite) ;
--   4. écran de connexion : find_pseudonymes ne demande plus de jeton, puisqu'il sert avant la connexion. Il dit
--      si le pseudonyme écrit a un compte, et en propose cinq au plus à partir de deux caractères (suggestion S22) ;
--   5. les refus « Connexion requise » et « mot de passe temporaire à changer » portent un code (UN001, UN002) que
--      le site reconnaît sans lire le texte du message ;
--   6. chacun peut supprimer son compte. Une table qu'il a créée passe à un autre de ses meneurs ; sans autre
--      meneur elle devient une partie sans meneur, figée, que tout meneur du site (meneur d'au moins une table)
--      voit dans une liste et peut reprendre ; sans autre membre elle est supprimée. Aucun compte n'est supprimé
--      autrement, même inactif ;
--   7. mot de passe oublié : le mot de passe temporaire est écrit par un meneur d'une table du compte, y compris
--      celui qui a repris une partie sans meneur. Un compte qui n'a aucun meneur dans ses tables (il en est le
--      seul meneur, ou il n'a pas de table) est dépanné par n'importe quel meneur du site.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Pseudonymes

-- Ce qui rend un pseudonyme unique : sans majuscules ni accents, sans les caractères qui ne se voient pas mais
-- servent dans les emoji (liant, sélecteurs de variante, étiquettes), puis les espaces de toute sorte ramenés à
-- un seul espace ordinaire et retirés autour. « Élodie », « elodie » et « ELODIE  » ont la même clé.
create or replace function public.pseudonyme_key(p_pseudonyme text)
returns text
language sql
immutable
as $$
  select lower(btrim(regexp_replace(
    regexp_replace(normalize(coalesce(p_pseudonyme, ''), NFD),
      '[\u0300-\u036F\u200D\uFE00-\uFE0F\U000E0000-\U000E0FFF]', '', 'g'),
    '[ \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+', ' ', 'g')));
$$;

-- Le pseudonyme tel qu'il est gardé : sans espaces autour ni en double ; erreur s'il contient un caractère
-- invisible, ou s'il n'a pas de 2 à 30 caractères.
create or replace function public.clean_pseudonyme(p_pseudonyme text)
returns text
language plpgsql
immutable
as $$
declare
  v_pseudonyme text := btrim(regexp_replace(coalesce(p_pseudonyme, ''),
    '[ \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+', ' ', 'g'));
begin
  -- Caractères de commande, césure invisible, marques de sens d'écriture, espaces sans largeur, blancs du
  -- coréen et du braille : rien de tout cela ne se voit.
  if v_pseudonyme ~ '[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0\uFFF9-\uFFFB]' then
    raise exception 'Le pseudonyme contient un caractère invisible.';
  end if;
  if char_length(public.pseudonyme_key(v_pseudonyme)) < 2 or char_length(v_pseudonyme) > 30 then
    raise exception 'Le pseudonyme doit contenir de 2 à 30 caractères.';
  end if;
  return v_pseudonyme;
end;
$$;

-- L'index refuserait deux comptes de même clé avec un message en anglais : on le dit d'abord en clair.
do $$
declare
  v_names text;
begin
  select string_agg(p.pseudonyme, ', ' order by p.pseudonyme) into v_names
  from public.profiles p
  where exists (
    select 1 from public.profiles q
    where q.id <> p.id and public.pseudonyme_key(q.pseudonyme) = public.pseudonyme_key(p.pseudonyme));
  if v_names is not null then
    raise exception 'Des pseudonymes ne diffèrent que par les majuscules, les accents ou les espaces : %. Renommer ou supprimer l''un d''eux (table profiles), puis rejouer ce fichier.', v_names;
  end if;
end;
$$;

-- Son nom ne peut pas être « profiles_pseudonyme_key » : c'est déjà celui de la contrainte d'unicité de la 0001
-- (texte exact), et « if not exists » n'aurait alors rien créé du tout. Cette contrainte reste : elle ne gêne pas.
create unique index if not exists profiles_pseudonyme_key_idx on public.profiles (public.pseudonyme_key(pseudonyme));
-- L'index de la 0005 (majuscules seulement) ne sert plus : le nouveau refuse tout ce qu'il refusait.
drop index if exists public.profiles_pseudonyme_lower;

-- Donne son pseudonyme à un compte, s'il est libre. Seuls change_pseudonyme et rename_member s'en servent.
create or replace function public.set_pseudonyme(p_user uuid, p_pseudonyme text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pseudonyme text := public.clean_pseudonyme(p_pseudonyme);
begin
  if exists (select 1 from public.profiles
             where id <> p_user and public.pseudonyme_key(pseudonyme) = public.pseudonyme_key(v_pseudonyme)) then
    raise exception 'Ce pseudonyme est déjà pris.';
  end if;
  update public.profiles set pseudonyme = v_pseudonyme, display_name = v_pseudonyme where id = p_user;
exception when unique_violation then
  -- Deux demandes au même instant : l'index a tranché.
  raise exception 'Ce pseudonyme est déjà pris.';
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Mot de passe et sessions

-- Plus aucune règle : même vide. Seule reste la limite de bcrypt, qui ne lit que les 72 premiers octets : au-delà,
-- deux mots de passe différents seraient pris pour le même.
create or replace function public.check_password(p_password text)
returns void
language plpgsql
immutable
as $$
begin
  if octet_length(coalesce(p_password, '')) > 72 then
    raise exception 'Le mot de passe est trop long : 72 caractères au plus (moins avec des accents ou des emoji).';
  end if;
end;
$$;

-- Une session vaut un an, et current_account la prolonge à chaque visite.
alter table public.sessions alter column expires_at set default now() + interval '365 days';
update public.sessions set expires_at = now() + interval '365 days' where expires_at > now();

-- Comme en 0005, avec un code que le site reconnaît : UN001, la session n'existe pas ou plus.
create or replace function public.session_owner(p_token text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid;
begin
  if p_token is not null and p_token <> '' then
    select s.user_id into v_user from public.sessions s
    where s.token_hash = digest(p_token, 'sha256') and s.expires_at > now();
  end if;
  if v_user is null then
    raise exception 'Connexion requise.' using errcode = 'UN001';
  end if;
  return v_user;
end;
$$;

-- Comme en 0005, avec un code que le site reconnaît : UN002, le mot de passe temporaire est à changer d'abord.
create or replace function public.session_user_id(p_token text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := public.session_owner(p_token);
begin
  if exists (select 1 from public.account_secrets a where a.user_id = v_user and a.must_change_password) then
    raise exception 'Changez d''abord votre mot de passe temporaire.' using errcode = 'UN002';
  end if;
  return v_user;
end;
$$;

-- Ce que le site sait du compte connecté : son profil, s'il doit changer un mot de passe temporaire, et la date
-- d'une demande de « Mot de passe oublié » encore valable (il en est averti et peut l'annuler).
create or replace function public.account_json(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('user', public.profile_json(a.user_id), 'mustChangePassword', a.must_change_password,
    'passwordResetRequestedAt',
    case when public.reset_request_valid(a.reset_requested_at) then a.reset_requested_at end)
  from public.account_secrets a where a.user_id = p_user;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Comptes

create or replace function public.sign_up(p_pseudonyme text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_pseudonyme text := public.clean_pseudonyme(p_pseudonyme);
  v_password text := coalesce(p_password, '');
  v_user uuid;
begin
  perform public.check_password(v_password);
  if exists (select 1 from public.profiles
             where public.pseudonyme_key(pseudonyme) = public.pseudonyme_key(v_pseudonyme)) then
    raise exception 'Ce pseudonyme est déjà pris.';
  end if;
  begin
    insert into public.profiles (pseudonyme, display_name) values (v_pseudonyme, v_pseudonyme) returning id into v_user;
  exception when unique_violation then
    -- Deux inscriptions au même instant : l'index a tranché.
    raise exception 'Ce pseudonyme est déjà pris.';
  end;
  insert into public.account_secrets (user_id, password_hash) values (v_user, crypt(v_password, gen_salt('bf', 10)));
  return jsonb_build_object('token', public.open_session(v_user)) || public.account_json(v_user);
end;
$$;

-- Le même message que le pseudonyme soit inconnu ou le mot de passe faux. Aucun blocage après des échecs. Un
-- compte au mot de passe vide s'ouvre avec le pseudonyme seul.
create or replace function public.sign_in(p_pseudonyme text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_password text := coalesce(p_password, '');
  v_user uuid;
  v_hash text;
begin
  select p.id, s.password_hash into v_user, v_hash
  from public.profiles p join public.account_secrets s on s.user_id = p.id
  where public.pseudonyme_key(p.pseudonyme) = public.pseudonyme_key(p_pseudonyme);
  if v_user is null then
    -- Un hachage pour rien : sans lui, un pseudonyme inconnu répondrait plus vite qu'un mot de passe faux.
    perform crypt(v_password, gen_salt('bf', 10));
    raise exception 'Pseudonyme ou mot de passe incorrect.';
  end if;
  if v_hash <> crypt(v_password, v_hash) then
    raise exception 'Pseudonyme ou mot de passe incorrect.';
  end if;
  -- Qui retrouve son mot de passe n'a plus besoin qu'on le lui change.
  update public.account_secrets set reset_requested_at = null
  where user_id = v_user and reset_requested_at is not null and not must_change_password;
  return jsonb_build_object('token', public.open_session(v_user)) || public.account_json(v_user);
end;
$$;

-- Le compte de la session, ou null quand elle n'existe plus : sans erreur, pour la reprise de session. Chaque
-- visite prolonge la session d'un an (une écriture par jour au plus).
create or replace function public.current_account(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hash bytea := digest(coalesce(p_token, ''), 'sha256');
begin
  update public.sessions set expires_at = now() + interval '365 days'
  where token_hash = v_hash and expires_at > now() and expires_at < now() + interval '364 days';
  return (
    select public.account_json(s.user_id) from public.sessions s
    where s.token_hash = v_hash and s.expires_at > now());
end;
$$;

-- Change le mot de passe (le nouveau peut être vide) et ferme les autres sessions du compte.
create or replace function public.change_password(p_token text, p_current text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := public.session_owner(p_token);
  v_new text := coalesce(p_new, '');
  v_hash text;
begin
  select password_hash into v_hash from public.account_secrets where user_id = v_user;
  if v_hash <> crypt(coalesce(p_current, ''), v_hash) then
    raise exception 'Mot de passe actuel incorrect.';
  end if;
  perform public.check_password(v_new);
  update public.account_secrets
  set password_hash = crypt(v_new, gen_salt('bf', 10)), must_change_password = false, reset_requested_at = null,
    updated_at = now()
  where user_id = v_user;
  delete from public.sessions where user_id = v_user and token_hash <> digest(p_token, 'sha256');
end;
$$;

-- « Mot de passe oublié » : note la demande. Ne dit jamais si le pseudonyme existe.
create or replace function public.request_password_reset(p_pseudonyme text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.account_secrets a set reset_requested_at = now()
  from public.profiles p
  where p.id = a.user_id and public.pseudonyme_key(p.pseudonyme) = public.pseudonyme_key(p_pseudonyme);
$$;

-- Un meneur écrit un mot de passe temporaire (même vide) à un compte, seulement si ce compte a cliqué sur « Mot
-- de passe oublié » : à un membre d'une de ses tables, ou à un compte qui n'a aucun meneur dans ses tables, que
-- tout meneur du site peut dépanner (voir masters_account_of). Les sessions du compte sont fermées ; il devra
-- changer ce mot de passe.
create or replace function public.set_temporary_password(p_token text, p_user uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_master uuid := public.session_user_id(p_token);
  v_password text := coalesce(p_password, '');
begin
  if not public.masters_account_of(v_master, p_user) then
    raise exception 'Seul un meneur d''une table de ce membre peut lui écrire un mot de passe temporaire (ou n''importe quel meneur, si ce membre n''a aucun meneur dans ses tables).';
  end if;
  if not exists (select 1 from public.account_secrets
                 where user_id = p_user and public.reset_request_valid(reset_requested_at)) then
    raise exception 'Ce membre n''a pas signalé de mot de passe oublié (ou sa demande a plus d''une semaine).';
  end if;
  perform public.check_password(v_password);
  update public.account_secrets
  set password_hash = crypt(v_password, gen_salt('bf', 10)), must_change_password = true, reset_requested_at = null,
    updated_at = now()
  where user_id = p_user;
  delete from public.sessions where user_id = p_user;
end;
$$;

-- Le joueur change son pseudonyme quand il veut, s'il est libre ; l'ancien redevient disponible.
create or replace function public.change_pseudonyme(p_token text, p_pseudonyme text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  perform public.set_pseudonyme(v_user, p_pseudonyme);
  return public.profile_json(v_user);
end;
$$;

-- Modération : un meneur renomme un joueur de sa table (jamais un autre meneur). Le joueur reste connecté, et
-- peut se renommer ensuite. Qui a repris une partie sans meneur le peut comme tout meneur de la table, y compris
-- pour les joueurs arrivés avant lui (décision du 25/12/2026).
create or replace function public.rename_member(p_token text, p_table uuid, p_user uuid, p_pseudonyme text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  if not public.is_master_of(public.session_user_id(p_token), p_table) then
    raise exception 'Seul un meneur de la table peut renommer un de ses joueurs.';
  end if;
  select role into v_role from public.table_memberships where table_id = p_table and user_id = p_user;
  if v_role is null then
    raise exception 'Ce joueur n''est pas dans la table.';
  end if;
  if v_role <> 'joueur' then
    raise exception 'Un meneur ne renomme que les joueurs de sa table, pas les autres meneurs.';
  end if;
  perform public.set_pseudonyme(p_user, p_pseudonyme);
end;
$$;

-- Pour l'écran de connexion, donc sans jeton. « exact » : le pseudonyme du compte que désigne ce qui est écrit
-- (le bouton dit alors « Se connecter »), sinon null. « suggestions » : cinq pseudonymes au plus qui contiennent
-- ce qui est écrit, à partir de deux caractères (suggestion S22) ; ceux qui commencent ainsi d'abord, puis dans
-- l'ordre alphabétique, majuscules et accents mis à part. Les anciens comptes sans mot de passe ici (d'avant la
-- 0005) ne peuvent pas se connecter : ils ne sont pas proposés.
drop function if exists public.find_pseudonymes(text, text);

create or replace function public.find_pseudonymes(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_key text := public.pseudonyme_key(p_query);
begin
  return jsonb_build_object(
    'exact', (
      select p.pseudonyme from public.profiles p join public.account_secrets a on a.user_id = p.id
      where v_key <> '' and public.pseudonyme_key(p.pseudonyme) = v_key),
    'suggestions', coalesce((
      select jsonb_agg(found.pseudonyme order by found.starts desc, found.sort_key, found.pseudonyme)
      from (
        select p.pseudonyme, public.pseudonyme_key(p.pseudonyme) as sort_key,
          position(v_key in public.pseudonyme_key(p.pseudonyme)) = 1 as starts
        from public.profiles p join public.account_secrets a on a.user_id = p.id
        where char_length(v_key) >= 2 and public.pseudonyme_key(p.pseudonyme) <> v_key
          and position(v_key in public.pseudonyme_key(p.pseudonyme)) > 0
        order by starts desc, sort_key, p.pseudonyme
        limit 5
      ) found), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Suppression de son compte, et parties sans meneur (décisions du 25/12/2026)

-- Une table peut ne plus avoir de créateur : celui-ci a supprimé son compte. La clé étrangère est refaite quel
-- que soit son nom : elle supprimait la table avec le compte.
alter table public.tables alter column owner_id drop not null;
-- Date de la dernière reprise de la table, restée sans meneur ; null si elle n'a jamais été reprise. Gardée à
-- titre d'information : aucun droit n'en dépend.
alter table public.tables add column if not exists taken_over_at timestamptz;

do $$
declare
  v_name text;
begin
  for v_name in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.tables'::regclass and c.contype = 'f'
      and c.conkey = array[(select a.attnum from pg_attribute a
                            where a.attrelid = 'public.tables'::regclass and a.attname = 'owner_id')]
  loop
    execute format('alter table public.tables drop constraint %I', v_name);
  end loop;
end;
$$;

alter table public.tables
  add constraint tables_owner_id_fkey foreign key (owner_id) references public.profiles (id) on delete set null;

-- Vrai quand un autre compte que p_user est meneur d'une de ses tables : c'est alors à ce meneur de le dépanner.
-- Faux pour le seul meneur de ses tables, pour le joueur d'une partie sans meneur et pour le compte sans table.
create or replace function public.has_master(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.table_memberships mine
    join public.table_memberships theirs on theirs.table_id = mine.table_id
    where mine.user_id = p_user and theirs.user_id <> p_user and theirs.role = 'mj');
$$;

-- Vrai quand p_master peut agir sur le compte de p_member, c'est-à-dire lui écrire un mot de passe temporaire
-- (décisions du 25/12/2026) :
--   - il est meneur d'une table de p_member. Cela vaut aussi pour le meneur qui a repris une partie sans meneur,
--     envers les membres arrivés avant lui : tout meneur d'une table a les mêmes droits ;
--   - ou bien p_member n'a aucun meneur dans ses tables (has_master) et p_master est meneur du site, c'est-à-dire
--     d'au moins une table : sans cela, personne ne pourrait dépanner ce compte.
create or replace function public.masters_account_of(p_master uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_master <> p_member and (
    exists (
      select 1 from public.table_memberships mine
      join public.table_memberships theirs on theirs.table_id = mine.table_id
      where mine.user_id = p_master and mine.role = 'mj' and theirs.user_id = p_member)
    or (public.is_any_master(p_master) and not public.has_master(p_member)));
$$;

-- Pour un meneur : les comptes qu'il peut dépanner (masters_account_of) et qui ont signalé un mot de passe oublié
-- depuis moins d'une semaine, la plus ancienne demande d'abord. « withoutMaster » : le compte n'a aucun meneur
-- dans ses tables ; ce meneur ne le connaît donc pas forcément, ce que le site lui signale.
create or replace function public.list_password_reset_requests(p_token text)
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
    select jsonb_agg(jsonb_build_object('userId', p.id, 'pseudonyme', p.pseudonyme, 'displayName', p.display_name,
      'requestedAt', a.reset_requested_at, 'withoutMaster', not public.has_master(p.id)) order by a.reset_requested_at)
    from public.account_secrets a join public.profiles p on p.id = a.user_id
    where public.reset_request_valid(a.reset_requested_at) and public.masters_account_of(v_user, a.user_id)
  ), '[]'::jsonb);
end;
$$;

-- Supprime le compte de la session : son profil, son mot de passe, ses sessions, ses réglages, ses réactions et
-- sa place dans les tables. Le site demande une simple confirmation ; le mot de passe n'est pas redemandé
-- (décision du 25/12/2026). Refusé tant qu'un mot de passe temporaire n'est pas changé (session_user_id). Ses
-- propositions et ses commentaires restent : ils sont anonymes. Une table qu'il a créée passe à son plus ancien
-- autre meneur ; sans autre meneur, elle reste à ses joueurs comme partie sans meneur, figée jusqu'à ce qu'un
-- meneur du site la reprenne (take_over_table) ; sans autre membre, elle est supprimée. Aucun compte n'est jamais
-- supprimé autrement, même inactif.
drop function if exists public.delete_account(text, text);

create or replace function public.delete_account(p_token text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  update public.tables t set owner_id = heir.user_id, updated_at = now()
  from (
    select distinct on (m.table_id) m.table_id, m.user_id
    from public.table_memberships m
    where m.role = 'mj' and m.user_id <> v_user
    order by m.table_id, m.created_at, m.user_id
  ) heir
  where t.owner_id = v_user and heir.table_id = t.id;
  -- Tout ce qui dépend du profil part avec lui ; les tables restées à son nom n'ont plus de créateur.
  delete from public.profiles where id = v_user;
  -- Une table sans créateur ni membre ne sert plus à personne.
  delete from public.tables t
  where t.owner_id is null and not exists (select 1 from public.table_memberships m where m.table_id = t.id);
end;
$$;

-- Pour un meneur du site (meneur d'au moins une table) : les parties sans meneur, avec le nom de leurs joueurs,
-- la dernière modifiée d'abord. Pour les autres : rien.
create or replace function public.list_masterless_tables(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_any_master(v_user) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'members', coalesce((
        select jsonb_agg(p.display_name order by public.pseudonyme_key(p.pseudonyme), p.pseudonyme)
        from public.table_memberships m join public.profiles p on p.id = m.user_id
        where m.table_id = t.id), '[]'::jsonb)) order by t.updated_at desc, t.name, t.id)
    from public.tables t where t.owner_id is null), '[]'::jsonb);
end;
$$;

-- Un meneur du site reprend une partie sans meneur : il en devient le créateur et le meneur, qu'il en ait été
-- joueur ou non. Ses joueurs restent.
create or replace function public.take_over_table(p_token text, p_table uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_any_master(v_user) then
    raise exception 'Seul un meneur (d''au moins une table) peut reprendre une partie sans meneur.';
  end if;
  update public.tables set owner_id = v_user, taken_over_at = now(), updated_at = now()
  where id = p_table and owner_id is null;
  if not found then
    raise exception 'Cette partie n''est pas sans meneur.';
  end if;
  insert into public.table_memberships (table_id, user_id, role) values (p_table, v_user, 'mj')
  on conflict (table_id, user_id) do update set role = 'mj';
  return public.table_json(p_table);
end;
$$;

-- Comme en 0005 ; de plus, une partie sans meneur est figée : personne ne la rejoint avant sa reprise.
create or replace function public.join_table(p_token text, p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_table uuid;
  v_owner uuid;
begin
  select id, owner_id into v_table, v_owner from public.tables
  where invite_code = upper(btrim(coalesce(p_invite_code, '')));
  if v_table is null then
    raise exception 'Code d''invitation introuvable.';
  end if;
  if v_owner is null then
    raise exception 'Cette partie n''a plus de meneur : personne ne peut la rejoindre avant qu''un meneur la reprenne.';
  end if;
  insert into public.table_memberships (table_id, user_id, role) values (v_table, v_user, 'joueur')
  on conflict (table_id, user_id) do nothing;
  return public.table_json(v_table);
end;
$$;

-- Comme en 0005 ; de plus, le dernier membre d'une partie sans meneur l'emporte avec lui.
create or replace function public.leave_table(p_token text, p_table uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if exists (select 1 from public.tables t where t.id = p_table and t.owner_id = v_user) then
    raise exception 'Le créateur ne quitte pas sa table : il peut la supprimer.';
  end if;
  delete from public.table_memberships where table_id = p_table and user_id = v_user;
  if not found then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  delete from public.tables t
  where t.id = p_table and t.owner_id is null
    and not exists (select 1 from public.table_memberships m where m.table_id = t.id);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Droits : le site (rôle anon, clé publique) n'appelle que les fonctions ci-dessous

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
  public.delete_suggestion(text, uuid)
  to anon, authenticated;

-- L'API relit la liste des fonctions (Supabase le fait aussi de lui-même après un changement).
notify pgrst, 'reload schema';

commit;

-- =========================================================================================================
-- 0007_personnages.sql
-- =========================================================================================================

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

-- =========================================================================================================
-- 0008_titres_de_dresseur.sql
-- =========================================================================================================

-- 0008 (26/12/2026) : la liste des titres de dresseur (DOCUMENT_CODAGE.md, questionnaire 62).
-- Peut être rejoué sans erreur. À coller après la 0007.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. une liste de titres, commune à tout le site, remplie avec les classes de dresseurs du document des règles
--      (« [Mécanique : classes de dresseurs] ») ;
--   2. tout compte connecté lit la liste ; un meneur d'au moins une table y ajoute un titre qui manque ;
--   3. le titre d'un personnage reste un texte (colonne characters.title de la 0007) : il est choisi dans la liste.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

create table if not exists public.trainer_titles (
  name text primary key check (char_length(name) between 1 and 60),
  -- L'ordre du document ; les titres ajoutés viennent après.
  position integer not null,
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.trainer_titles enable row level security;
revoke all on public.trainer_titles from public, anon, authenticated;

insert into public.trainer_titles (name, position) values
  ('Combattant', 1),
  ('Éleveur', 2),
  ('Infirmier', 3),
  ('Collectionneur', 4),
  ('Évolueur', 5),
  ('Échangeur', 6),
  ('Partenaire', 7),
  ('Membre/Admin Rocket', 8),
  ('Artiste', 9),
  ('Stratège', 10),
  ('Chanceux', 11),
  ('Pêcheur', 12),
  ('Campeur', 13),
  ('Cuisinier', 14),
  ('Jardinier', 15),
  ('Écolier', 16),
  ('Héritier de la Méga-Évolution', 17),
  ('Téracristalliseur', 18),
  ('Pillard', 19),
  ('Médium', 20),
  ('Policier', 21),
  ('Prof', 22),
  ('Pokéfan', 23),
  ('Surfer', 24),
  ('Mineur', 25),
  ('Pokémon Ranger', 26),
  ('Dresseur Aérien', 27),
  ('Arlequin', 28),
  ('Dénicheur', 29),
  ('Athlète', 30),
  ('Star', 31),
  ('Complice', 32),
  ('Topdresseur', 33),
  ('Champion d''arène', 34),
  ('Exorciste', 35),
  ('Karatéka', 36),
  ('Kinésiste', 37),
  ('Loubard', 38),
  ('Marin', 39),
  ('Mécano', 40),
  ('Ornithologue', 41),
  ('Pokémaniac', 42),
  ('Savant Fou', 43),
  ('Scout', 44),
  ('Crache-Feu', 45),
  ('Électricien', 46),
  ('Skieur', 47),
  ('Aromathérapeute', 48),
  ('Dracologue', 49),
  ('Ruinophile', 50),
  ('Montagnard', 51),
  ('Sage', 52),
  ('Kimono', 53),
  ('Touriste', 54),
  ('Maudit', 55)
on conflict (name) do nothing;

-- Les titres, dans l'ordre du document puis dans l'ordre d'ajout.
create or replace function public.list_trainer_titles(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.session_user_id(p_token);
  return coalesce((select jsonb_agg(t.name order by t.position, t.created_at, t.name) from public.trainer_titles t), '[]'::jsonb);
end;
$$;

-- Ajoute un titre (un meneur d'au moins une table) ; un titre déjà présent, à la casse près, n'est pas doublé.
-- Rend le nom gardé.
create or replace function public.add_trainer_title(p_token text, p_name text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_found text;
begin
  if not public.is_any_master(v_user) then
    raise exception 'Seul un meneur ajoute un titre.';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'Un titre fait de 1 à 60 caractères.';
  end if;
  select name into v_found from public.trainer_titles where lower(name) = lower(v_name) limit 1;
  if v_found is not null then
    return v_found;
  end if;
  insert into public.trainer_titles (name, position, added_by)
  values (v_name, coalesce((select max(position) from public.trainer_titles), 0) + 1, v_user);
  return v_name;
end;
$$;

revoke all on function public.list_trainer_titles(text), public.add_trainer_title(text, text) from public, anon, authenticated;
grant execute on function public.list_trainer_titles(text), public.add_trainer_title(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- =========================================================================================================
-- 0009_illustrations.sql
-- =========================================================================================================

-- 0009 (26/12/2026) : les illustrations des personnages (DOCUMENT_CODAGE.md, questionnaires 63 à 66).
-- Peut être rejoué sans erreur. À coller après la 0008.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. l'illustration d'un personnage est une adresse web, une image du dossier Drive des illustrations proposées
--      (« drive:<identifiant> ») ou un fichier envoyé depuis l'appareil (« fichier:<uuid> »). Seuls les fichiers
--      envoyés sont gardés dans la base : le site les réduit à 512 px en WebP (JPEG si le navigateur ne sait pas
--      faire de WebP) avant l'envoi. Les images du Drive et les adresses web ne sont jamais copiées ;
--   2. un fichier envoyé n'est lu que par son auteur et par les membres des tables d'un de ses personnages qui
--      l'utilisent, sauf si son auteur l'a mis dans la liste des illustrations proposées : il est alors visible de
--      tous, et son auteur ne peut plus l'en retirer ;
--   3. tout compte connecté signale une illustration ; un meneur d'au moins une table la masque (ou la remontre).
--      Une illustration masquée n'est plus proposée et ne s'affiche plus sur les fiches ;
--   4. la liste des images du Drive est dans le site (src/data/driveIllustrations.json,
--      scripts/import-drive-illustrations.mjs) : la base ne garde d'elles que les signalements et les masquages.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Tables

create table if not exists public.illustration_files (
  id uuid primary key default gen_random_uuid(),
  -- L'auteur ; un fichier proposé à tous reste quand son compte est supprimé.
  owner_id uuid references public.profiles (id) on delete set null,
  data bytea not null check (octet_length(data) between 12 and 307200),
  shared boolean not null default false,
  shared_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists illustration_files_owner on public.illustration_files (owner_id);

-- Une référence d'illustration (« drive:… » ou « fichier:… ») signalée par un compte.
create table if not exists public.illustration_reports (
  ref text not null check (char_length(ref) between 7 and 100),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ref, user_id)
);

-- Les illustrations masquées par un meneur.
create table if not exists public.hidden_illustrations (
  ref text primary key check (char_length(ref) between 7 and 100),
  hidden_by uuid references public.profiles (id) on delete set null,
  hidden_at timestamptz not null default now()
);

alter table public.illustration_files enable row level security;
alter table public.illustration_reports enable row level security;
alter table public.hidden_illustrations enable row level security;
revoke all on public.illustration_files, public.illustration_reports, public.hidden_illustrations from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Fonctions internes

-- La fiche accepte désormais les illustrations proposées et les fichiers envoyés.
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
  -- Une adresse web, une image du dossier Drive (« drive:… ») ou un fichier envoyé (« fichier:… », 0009).
  if v_illustration <> '' and v_illustration !~* '^https?://'
      and v_illustration !~ '^drive:[A-Za-z0-9_-]{10,80}$'
      and v_illustration !~* '^fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'L''illustration doit être une adresse web (https://…), une illustration proposée ou un fichier envoyé.';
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

-- Vrai quand une référence d'illustration a une forme connue.
create or replace function public.illustration_ref_ok(p_ref text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_ref ~ '^drive:[A-Za-z0-9_-]{10,80}$'
    or p_ref ~ '^fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false);
$$;

-- Vrai quand le compte peut voir le fichier : son auteur, tout le monde s'il est proposé, sinon les membres des
-- tables d'un personnage de son auteur qui l'utilise (le personnage d'un autre ne donne aucun droit).
create or replace function public.can_see_illustration_file(p_user uuid, p_file uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.illustration_files f
    where f.id = p_file and (
      f.owner_id = p_user or f.shared or exists (
        select 1 from public.characters c
        where c.user_id = f.owner_id and c.sheet ->> 'illustration' = 'fichier:' || f.id::text
          and exists (
            select 1 from public.table_characters tc
            join public.table_memberships m on m.table_id = tc.table_id
            where tc.character_id = c.id and m.user_id = p_user))));
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Fonctions du site

-- Garde un fichier envoyé (WebP ou JPEG en base64, 300 Ko au plus) ; rend sa référence.
create or replace function public.upload_illustration(p_token text, p_data text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_data bytea;
  v_id uuid;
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
  if (select count(*) from public.illustration_files where owner_id = v_user) >= 100 then
    raise exception 'Vous avez déjà envoyé 100 images.';
  end if;
  insert into public.illustration_files (owner_id, data) values (v_user, v_data) returning id into v_id;
  return 'fichier:' || v_id::text;
end;
$$;

-- Lit un fichier envoyé : { data, mine, shared, hidden }. Une image masquée n'est rendue qu'à son auteur et aux
-- meneurs (pour qu'ils puissent la remontrer).
create or replace function public.load_illustration(p_token text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_file public.illustration_files;
  v_hidden boolean;
begin
  if not public.can_see_illustration_file(v_user, p_id) then
    raise exception 'Image introuvable.';
  end if;
  select * into v_file from public.illustration_files where id = p_id;
  v_hidden := exists (select 1 from public.hidden_illustrations where ref = 'fichier:' || p_id::text);
  return jsonb_build_object(
    'data', case when not v_hidden or v_file.owner_id = v_user or public.is_any_master(v_user)
      then encode(v_file.data, 'base64') end,
    'mine', v_file.owner_id is not distinct from v_user,
    'shared', v_file.shared,
    'hidden', v_hidden);
end;
$$;

-- Les illustrations proposées envoyées par des joueurs (sans celles masquées), les références masquées, et pour un
-- meneur le nombre de signalements de chaque référence signalée.
create or replace function public.list_illustrations(p_token text)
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
  return jsonb_build_object(
    'shared', coalesce((
      select jsonb_agg(jsonb_build_object('ref', 'fichier:' || f.id::text, 'mine', f.owner_id is not distinct from v_user)
        order by f.shared_at, f.id)
      from public.illustration_files f
      where f.shared and not exists (select 1 from public.hidden_illustrations h where h.ref = 'fichier:' || f.id::text)),
      '[]'::jsonb),
    'hidden', coalesce((select jsonb_agg(h.ref order by h.ref) from public.hidden_illustrations h), '[]'::jsonb),
    'reports', case when v_master then coalesce((
      select jsonb_object_agg(r.ref, r.n) from (
        select ref, count(*) as n from public.illustration_reports group by ref) r), '{}'::jsonb)
      else '{}'::jsonb end);
end;
$$;

-- L'auteur d'un fichier le met dans la liste des illustrations proposées : visible de tous, pour de bon.
create or replace function public.share_illustration(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.illustration_files where id = p_id and owner_id = v_user) then
    raise exception 'Seul l''auteur d''une image la propose à tous.';
  end if;
  update public.illustration_files set shared = true, shared_at = coalesce(shared_at, now()) where id = p_id;
end;
$$;

-- Signale une illustration (une fois par compte).
create or replace function public.report_illustration(p_token text, p_ref text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.illustration_ref_ok(p_ref) then
    raise exception 'Illustration inconnue.';
  end if;
  if p_ref like 'fichier:%' and not public.can_see_illustration_file(v_user, substring(p_ref from 9)::uuid) then
    raise exception 'Image introuvable.';
  end if;
  insert into public.illustration_reports (ref, user_id) values (p_ref, v_user) on conflict do nothing;
end;
$$;

-- Un meneur masque une illustration, ou la remontre (ses signalements sont alors effacés).
create or replace function public.hide_illustration(p_token text, p_ref text, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_any_master(v_user) then
    raise exception 'Seul un meneur masque une illustration.';
  end if;
  if not public.illustration_ref_ok(p_ref) then
    raise exception 'Illustration inconnue.';
  end if;
  if coalesce(p_hidden, true) then
    insert into public.hidden_illustrations (ref, hidden_by) values (p_ref, v_user) on conflict (ref) do nothing;
  else
    delete from public.hidden_illustrations where ref = p_ref;
    delete from public.illustration_reports where ref = p_ref;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Droits : les fonctions internes restent fermées, les fonctions du site s'ouvrent à la clé publique

revoke all on function
  public.clean_character_sheet(jsonb, boolean),
  public.illustration_ref_ok(text),
  public.can_see_illustration_file(uuid, uuid),
  public.upload_illustration(text, text),
  public.load_illustration(text, uuid),
  public.list_illustrations(text),
  public.share_illustration(text, uuid),
  public.report_illustration(text, text),
  public.hide_illustration(text, text, boolean)
  from public, anon, authenticated;

grant execute on function
  public.upload_illustration(text, text),
  public.load_illustration(text, uuid),
  public.list_illustrations(text),
  public.share_illustration(text, uuid),
  public.report_illustration(text, text),
  public.hide_illustration(text, text, boolean)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- =========================================================================================================
-- 0010_journal_des_tables.sql
-- =========================================================================================================

-- 0010 (26/12/2026) : la fiche, partie 2 (DOCUMENT_CODAGE.md, questionnaires 63, 67 et 68) : le journal des tables,
-- les dés de la fiche, la montée de niveau, l'évolution et les soins ; puis la fiche revue le 26/12/2026.
-- Peut être rejoué sans erreur. À coller après la 0009.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. chaque table a un journal (table_events, prévu au S16) : les dés de la fiche, les montées de niveau, les
--      évolutions et les soins y sont notés. Le site le relit toutes les quelques secondes et annonce ce qui est
--      nouveau à toute la table ;
--   2. les dés de la fiche sont tirés par la base. Un joueur lance toujours devant une table de son personnage ; seul
--      un meneur de la table peut lancer en secret (visible de ses seuls meneurs) ;
--   3. le joueur et les meneurs des tables du personnage font monter toute l'équipe d'un niveau, sans confirmation ;
--      un meneur peut aussi la faire redescendre d'un niveau. La base calcule les PV : ils gardent la même part des
--      PV max (questionnaire 68). Elle connaît pour cela les PV de base de chaque Pokémon (pokemon_forms) ;
--   4. un Pokémon évolue : par son joueur, seulement vers une évolution de sa lignée dont le niveau est atteint
--      (allowed_evolutions, tirée du Pokédex) ; par un meneur, librement. Les évolutions par objet y sont aussi, pour
--      le jour où le sac permettra d'utiliser un objet ;
--   5. un meneur soigne toute l'équipe d'un personnage, ou toute sa table (PV au maximum, statut retiré), et donne
--      des PV précis à un Pokémon. Les PV ne sont montrés en chiffres qu'aux meneurs dans le journal ;
--   6. ce qui touche un personnage est noté dans le journal de chacune de ses tables, avec la table d'où vient le
--      changement ;
--   7. la fiche perd la taille écrite librement (voir 14), « Où vit ce Pokémon », la région d'origine du premier
--      Pokémon et la rencontre, qui rejoint l'histoire (« Histoire du dresseur, du Pokémon, et de leur rencontre ») ;
--      un meneur qui crée son propre personnage peut forcer le 777 du d1000 de son premier Pokémon : il garde ou
--      refuse la chromaticité comme tout joueur (refuse_shiny). Le rendre chromatique après coup reste à un meneur
--      d'une table du personnage, depuis la fiche (update_pokemon, 0007) ;
--   8. le Capstick appartient au personnage (questionnaire 68), coché par un meneur d'une de ses tables ;
--   9. chaque table garde ses découvertes, cochées par un meneur : Sinnoh visité, l'œuf de Mucuscule de Sinnoh ou de
--      Kraknoix de Kalos éclos (ou le Pokémon rencontré). Elles ouvrent ces formes aux Pokémon de départ ;
--  10. Motisma change de forme hors combat ; ses capacités sont gardées pour chaque forme ;
--  11. les meneurs donnent des mots-clés aux illustrations proposées, pour les chercher ;
--  12. un meneur corrige le niveau d'un Pokémon (noté au journal), ou annule une montée de niveau depuis le journal
--      (questionnaire 69) ;
--  13. un meneur désactive, joueur par joueur, la montée de niveau de toute l'équipe dans sa table (questionnaire 80) ;
--  14. la fiche garde la taille du dresseur, en centimètres (de 50 à 250) ; l'ancienne taille écrite y est reprise
--      quand elle se lit en centimètres ou en mètres ;
--  15. les titres de dresseur reçoivent leurs formes féminine et inclusive (« Éleveur·se », pour le genre
--      « indéterminé »), leur effet (montré en infobulle) ; les titres « ??? » restent désactivés (questionnaires 80
--      et 81). Aux 55 des règles s'ajoutent les 5 que donne le classeur des protagonistes (questionnaire 90) : Statik,
--      Fou, Richard, Fidèle et Maître Pokémon. Richard rapporte 2 000 PtdR quand un meneur le donne, une seule fois par
--      personnage ; Maître Pokémon, sans effet, ne s'obtient qu'après avoir battu Athéna aux Colonnes Lance : le site
--      le rappelle au meneur qui le donne (questionnaire 93).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Tables et colonnes

create table if not exists public.table_events (
  id bigint generated always as identity primary key,
  table_id uuid not null references public.tables (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  character_id uuid references public.characters (id) on delete set null,
  type text not null check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level')),
  -- Visible des seuls meneurs de la table (un dé lancé en secret).
  secret boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists table_events_table on public.table_events (table_id, id);

-- Les découvertes d'une table : « sinnoh », « S704 » (Mucuscule de Sinnoh), « U328K » (Kraknoix de Kalos).
alter table public.tables add column if not exists discoveries text[] not null default '{}';
-- Le Capstick, objet rare du personnage : un seul, à usage infini.
alter table public.characters add column if not exists capstick boolean not null default false;
-- Les titres dont le personnage a déjà reçu le bonus unique (Richard : +2 000 PtdR, questionnaire 93).
alter table public.characters add column if not exists title_bonuses text[] not null default '{}';
-- La montée de niveau de toute l'équipe, permise au joueur dans cette table ; un meneur peut la désactiver (Q80).
alter table public.table_memberships add column if not exists team_level_up boolean not null default true;
-- Les formes et l'effet de chaque titre de dresseur (0008) ; un titre désactivé (« ??? ») ne se donne pas encore.
alter table public.trainer_titles add column if not exists feminine text check (char_length(feminine) <= 60);
alter table public.trainer_titles add column if not exists inclusive text check (char_length(inclusive) <= 60);
alter table public.trainer_titles add column if not exists effect text;
alter table public.trainer_titles add column if not exists disabled boolean not null default false;
-- Un effet chiffré, que le code appliquera dans la brique concernée (combat, fouilles, mine…).
alter table public.trainer_titles add column if not exists numeric_effect jsonb;
-- Les titres que le classeur des protagonistes donne en plus (questionnaire 90), après ceux déjà dans la liste ; un
-- titre qu'un meneur aurait déjà ajouté (à la casse près) n'est pas doublé : il reçoit seulement ses formes.
insert into public.trainer_titles (name, position)
select v.name, coalesce((select max(position) from public.trainer_titles), 0) + v.n
from (values ('Statik', 1), ('Fou', 2), ('Richard', 3), ('Fidèle', 4), ('Maître Pokémon', 5)) as v (name, n)
where not exists (select 1 from public.trainer_titles t where lower(t.name) = lower(v.name));
update public.trainer_titles t
set feminine = v.feminine, inclusive = v.inclusive, effect = v.effect, disabled = v.disabled, numeric_effect = v.numeric_effect::jsonb
from (values
  ('Combattant', 'Combattante', 'Combattant·e', 'bonus force des attaques', false, null),
  ('Éleveur', 'Éleveuse', 'Éleveur·se', 'montée de niveau plus rapide', false, null),
  ('Infirmier', 'Infirmière', 'Infirmier·ère', 'soins rendant plus de PV', false, null),
  ('Collectionneur', 'Collectionneuse', 'Collectionneur·se', 'bonus capture', false, null),
  ('Évolueur', 'Évolueuse', 'Évolueur·se', 'niveau d''évolution requis baissé', false, null),
  ('Échangeur', 'Échangeuse', 'Échangeur·se', 'peut obtenir par échanges de meilleurs Pokémon qui ont des bonus', false, null),
  ('Partenaire', 'Partenaire', 'Partenaire', null, true, null),
  ('Membre/Admin Rocket', 'Membre/Admin Rocket', 'Membre/Admin Rocket', 'peut utiliser des Pokémon obscurs', false, null),
  ('Artiste', 'Artiste', 'Artiste', null, true, null),
  ('Stratège', 'Stratège', 'Stratège', 'peut utiliser deux Poké-tactiques par combat', false, '{"kind": "poketactics_per_combat", "value": 2}'),
  ('Chanceux', 'Chanceuse', 'Chanceux·se', 'améliore les pourcentages de chance positive et baisse les pourcentages de chance négative', false, null),
  ('Pêcheur', 'Pêcheuse', 'Pêcheur·se', 'zone bonus pêche', false, null),
  ('Campeur', 'Campeuse', 'Campeur·se', 'redonne plus de PV en camping', false, null),
  ('Cuisinier', 'Cuisinière', 'Cuisinier·ère', 'bonus d''effet de baies', false, null),
  ('Jardinier', 'Jardinière', 'Jardinier·ère', 'fait pousser les baies plus vite', false, null),
  ('Écolier', 'Écolière', 'Écolier·ère', 'apprend certaines attaques à volonté (Faux-Chage, Téra Explosion, ...)', false, null),
  ('Héritier de la Méga-Évolution', 'Héritière de la Méga-Évolution', 'Héritier·ère de la Méga-Évolution', 'bonus de stats pour Pokémon Méga-Évolué', false, null),
  ('Téracristalliseur', 'Téracristalliseuse', 'Téracristalliseur·se', 'bonus de dommage pour attaque STABée de Pokémon Téracristalisé', false, null),
  ('Pillard', 'Pillarde', 'Pillard·e', 'zone bonus pour obtention d''objet post-combat', false, null),
  ('Médium', 'Médium', 'Médium', 'devine le type du premier Pokémon du dresseur adverse', false, null),
  ('Policier', 'Policière', 'Policier·ère', 'bonus contre les membres de Team', false, null),
  ('Prof', 'Prof', 'Prof', 'fait durer les statuts ennemis un tour de plus', false, '{"kind": "enemy_status_extra_turns", "value": 1}'),
  ('Pokéfan', 'Pokéfan', 'Pokéfan', 'zone bonus de recherche de Pokémon sauvage', false, null),
  ('Surfer', 'Surfeuse', 'Surfer·euse', 'baisse le malus lié au Pokémon surfant', false, null),
  ('Mineur', 'Mineuse', 'Mineur·se', 'peut savoir exactement combien de PV il reste à la roche', false, '{"kind": "mining_wall_hp_visible", "value": true}'),
  ('Pokémon Ranger', 'Pokémon Ranger', 'Pokémon Ranger', 'zone bonus de Capstick', false, null),
  ('Dresseur Aérien', 'Dresseuse Aérienne', 'Dresseur·se Aérien·ne', 'bonus combat aérien', false, null),
  ('Arlequin', 'Arlequine', 'Arlequin·e', 'bonus points de réputation à chaque gain', false, null),
  ('Dénicheur', 'Dénicheuse', 'Dénicheur·se', 'Lance deux fois le dé pour obtenir l''objet le plus rare lors d''un drop', false, '{"kind": "drop_roll_twice_keep_rarest", "value": true}'),
  ('Athlète', 'Athlète', 'Athlète', 'bonus Pokéathlon', false, null),
  ('Star', 'Star', 'Star', 'bonus concours', false, null),
  ('Complice', 'Complice', 'Complice', 'bonus attaques combat à plusieurs', false, null),
  ('Topdresseur', 'Topdresseuse', 'Topdresseur·se', 'bonus toutes attaques', false, null),
  ('Champion d''arène', 'Championne d''arène', 'Champion·ne d''arène', 'bonus attaques type de prédilection', false, null),
  ('Exorciste', 'Exorciste', 'Exorciste', 'bonus attaques type Spectre', false, null),
  ('Karatéka', 'Karatéka', 'Karatéka', 'bonus attaques Combat', false, null),
  ('Kinésiste', 'Kinésiste', 'Kinésiste', 'bonus attaques Psy', false, null),
  ('Loubard', 'Loubarde', 'Loubard·e', 'bonus attaques Ténèbres', false, null),
  ('Marin', 'Marine', 'Marin·e', 'bonus attaques Eau', false, null),
  ('Mécano', 'Mécano', 'Mécano', 'bonus attaques Acier', false, null),
  ('Ornithologue', 'Ornithologue', 'Ornithologue', 'bonus attaques Vol', false, null),
  ('Pokémaniac', 'Pokémaniac', 'Pokémaniac', 'bonus attaques Normal', false, null),
  ('Savant Fou', 'Savante Folle', 'Savant·e Fou·Folle', 'bonus attaques Poison', false, null),
  ('Scout', 'Scoute', 'Scout·e', 'bonus attaques Insecte', false, null),
  ('Crache-Feu', 'Crache-Feu', 'Crache-Feu', 'bonus attaques Feu', false, null),
  ('Électricien', 'Électricienne', 'Électricien·ne', 'bonus attaques Électrique', false, null),
  ('Skieur', 'Skieuse', 'Skieur·se', 'bonus attaques Glace', false, null),
  ('Aromathérapeute', 'Aromathérapeute', 'Aromathérapeute', 'bonus attaques Plante', false, null),
  ('Dracologue', 'Dracologue', 'Dracologue', 'bonus attaques Dragon', false, null),
  ('Ruinophile', 'Ruinophile', 'Ruinophile', 'bonus attaques Roche', false, null),
  ('Montagnard', 'Montagnarde', 'Montagnard·e', 'bonus attaques Sol', false, null),
  ('Sage', 'Sage', 'Sage', 'bonus attaques de Pokémon Fée', false, null),
  ('Kimono', 'Kimono', 'Kimono', 'bonus évolitions', false, null),
  ('Touriste', 'Touriste', 'Touriste', 'bonus attaques de Pokémon ne venant pas de Uneon', false, null),
  ('Maudit', 'Maudite', 'Maudit·e', 'ajoute à son lancer de rencontre le niveau de Menos, et au lancer de capture 5+(NvMenos/5) sur Spectre (sinon malus)', false, '{"kind": "maudit_rolls", "encounter_roll_add": "level_of_menos", "capture_roll_add_on_ghost": "5+(level_of_menos/5)", "capture_malus_on_other_types": true}'),
  ('Statik', 'Statik', 'Statik', 'bonus sur les attaques Électrique (dégâts × 1,2)', false, '{"kind": "type_damage_multiplier", "type": "Électrique", "value": 1.2}'),
  ('Fou', 'Folle', 'Fou·Folle', 'perd en réputation quand il dit des dingueries', false, null),
  ('Richard', 'Richarde', 'Richard·e', 'commence avec le double de PtdR : +2 000 PtdR quand un meneur donne ce titre, une seule fois par personnage', false, '{"kind": "ptdr_bonus_once", "value": 2000}'),
  ('Fidèle', 'Fidèle', 'Fidèle', 'un seul Pokémon, qui progresse plus vite (au meneur de le faire monter plus souvent)', false, null),
  ('Maître Pokémon', 'Maîtresse Pokémon', 'Maître·sse Pokémon', 'aucun pour l''instant ; ne s''obtient qu''après avoir battu Athéna aux Colonnes Lance', false, null)
) as v (name, feminine, inclusive, effect, disabled, numeric_effect)
where lower(t.name) = lower(v.name);
-- Les capacités d'un Pokémon qui change de forme hors combat (Motisma), gardées pour chaque forme : { forme: [...] }.
alter table public.character_pokemon add column if not exists form_moves jsonb not null default '{}'::jsonb;

-- Les mots-clés des illustrations proposées (« drive:… » ou « fichier:… »), donnés par les meneurs.
create table if not exists public.illustration_keywords (
  ref text not null,
  keyword text not null,
  created_at timestamptz not null default now(),
  primary key (ref, keyword)
);

-- Les PV de base de chaque Pokémon du Pokédex (identifiant du site), pour calculer ses PV max à un niveau.
create table if not exists public.pokemon_forms (
  form_id text primary key,
  base_hp integer not null
);

-- Les évolutions de la lignée de chaque Pokémon : au niveau donné, ou par un des objets donnés.
create table if not exists public.allowed_evolutions (
  from_form text not null,
  to_form text not null,
  level integer,
  items text[] not null default '{}',
  condition text,
  primary key (from_form, to_form)
);

alter table public.table_events enable row level security;
alter table public.illustration_keywords enable row level security;
alter table public.pokemon_forms enable row level security;
alter table public.allowed_evolutions enable row level security;
revoke all on public.table_events, public.illustration_keywords, public.pokemon_forms, public.allowed_evolutions
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Données tirées du Pokédex du site (écrites par « npm run rules:sql », ne pas les changer à la main)

delete from public.pokemon_forms;
delete from public.allowed_evolutions;
-- <données générées>
-- 2968 Pokémon, 1078 évolutions.
insert into public.pokemon_forms (form_id, base_hp) values
('0001', 45),
('0002', 60),
('0003', 80),
('M0003', 80),
('G0003', 80),
('0004', 39),
('0005', 58),
('0006', 78),
('M0006X', 78),
('M0006Y', 78),
('G0006', 78),
('0007', 44),
('0008', 59),
('0009', 79),
('M0009', 79),
('G0009', 79),
('0010', 45),
('0011', 50),
('0012', 60),
('G0012', 60),
('0013', 40),
('0014', 45),
('0015', 65),
('M0015', 65),
('0016', 40),
('0017', 63),
('0018', 83),
('M0018', 83),
('0019', 30),
('0019A', 30),
('0020', 55),
('0020A', 75),
('0021', 40),
('0022', 65),
('0023', 35),
('0024', 60),
('0025', 35),
('G0025', 35),
('0026', 60),
('0026A', 60),
('M0026X', 60),
('M0026Y', 60),
('0027', 50),
('0027A', 50),
('0028', 75),
('0028A', 75),
('0029', 55),
('0030', 70),
('0031', 90),
('0032', 46),
('0033', 61),
('0034', 81),
('0035', 70),
('0036', 95),
('M0036', 95),
('0037', 38),
('0037A', 38),
('0038', 73),
('0038A', 73),
('0039', 115),
('0040', 140),
('0041', 40),
('0042', 75),
('0043', 45),
('0044', 60),
('0045', 75),
('0046', 35),
('0047', 60),
('0048', 60),
('0049', 70),
('0050', 10),
('0050A', 10),
('0051', 35),
('0051A', 35),
('0052', 40),
('0052A', 40),
('G0052', 40),
('0053', 65),
('0053A', 65),
('0054', 50),
('0055', 80),
('0056', 40),
('0057', 65),
('0058', 55),
('0058H', 60),
('0059', 90),
('0059H', 95),
('0060', 40),
('0061', 65),
('0062', 90),
('0063', 25),
('0064', 40),
('0065', 55),
('M0065', 55),
('0066', 70),
('0067', 80),
('0068', 90),
('G0068', 90),
('0069', 50),
('0070', 65),
('0071', 80),
('M0071', 80),
('0072', 40),
('0073', 80),
('0074', 40),
('0074A', 40),
('0075', 55),
('0075A', 55),
('0076', 80),
('0076A', 80),
('0077', 50),
('0077Ga', 50),
('0078', 65),
('0078Ga', 65),
('0079', 90),
('0079Ga', 90),
('0080', 95),
('0080Ga', 95),
('M0080', 95),
('0081', 25),
('0082', 50),
('0083', 52),
('0084', 35),
('0085', 60),
('0086', 65),
('0087', 90),
('0088', 80),
('0088A', 80),
('0089', 105),
('0089A', 105),
('0090', 30),
('0091', 50),
('0092', 30),
('0093', 45),
('0094', 60),
('M0094', 60),
('G0094', 60),
('0095', 35),
('0096', 60),
('0097', 85),
('0098', 30),
('0099', 55),
('G0099', 55),
('0100', 40),
('0100H', 40),
('0101', 60),
('0101H', 60),
('0102', 60),
('0103', 95),
('0103A', 95),
('0104', 50),
('0105', 60),
('0105A', 60),
('0106', 50),
('0107', 50),
('0108', 90),
('0109', 40),
('0110', 65),
('0110Ga', 65),
('0111', 80),
('0112', 105),
('0113', 250),
('0114', 65),
('0115', 105),
('M0115', 105),
('0116', 30),
('0117', 55),
('0118', 45),
('0119', 80),
('0120', 30),
('0121', 60),
('M0121', 60),
('0122', 40),
('0123', 70),
('0124', 65),
('0125', 65),
('0126', 65),
('0127', 65),
('M0127', 65),
('0128', 75),
('0128P', 75),
('0129', 20),
('0130', 95),
('M0130', 95),
('0131', 130),
('G0131', 130),
('0132', 48),
('0133', 55),
('G0133', 55),
('0134', 130),
('0135', 65),
('0136', 65),
('0137', 65),
('0138', 35),
('0139', 70),
('0140', 30),
('0141', 60),
('0142', 80),
('M0142', 80),
('0143', 160);
insert into public.pokemon_forms (form_id, base_hp) values
('G0143', 160),
('0144', 90),
('0144Ga', 90),
('0145', 90),
('0145Ga', 90),
('0146', 90),
('0146Ga', 90),
('0147', 41),
('0148', 61),
('0149', 91),
('M0149', 91),
('0150', 106),
('M0150X', 106),
('M0150Y', 106),
('0151', 100),
('0152', 45),
('0153', 60),
('0154', 80),
('M0154', 80),
('0155', 39),
('0156', 58),
('0157', 78),
('0157H', 73),
('0158', 50),
('0159', 65),
('0160', 85),
('M0160', 85),
('0161', 35),
('0162', 85),
('0163', 60),
('0164', 100),
('0165', 40),
('0166', 55),
('0167', 40),
('0168', 70),
('0169', 85),
('0170', 75),
('0171', 125),
('0172', 20),
('0173', 50),
('0174', 90),
('0175', 35),
('0176', 55),
('0177', 40),
('0178', 65),
('0179', 55),
('0180', 70),
('0181', 90),
('M0181', 90),
('0182', 75),
('0183', 70),
('0184', 100),
('0185', 70),
('0186', 90),
('0187', 35),
('0188', 55),
('0189', 75),
('0190', 55),
('0191', 30),
('0192', 75),
('0193', 65),
('0194', 55),
('0195', 95),
('0196', 65),
('0197', 95),
('0198', 60),
('0199', 95),
('0199Ga', 95),
('0200', 60),
('0201', 48),
('0202', 190),
('0203', 70),
('0204', 50),
('0205', 75),
('0206', 100),
('0207', 65),
('0208', 75),
('M0208', 75),
('0209', 60),
('0210', 90),
('0211', 65),
('0212', 70),
('M0212', 70),
('0213', 20),
('0214', 80),
('M0214', 80),
('0215', 55),
('0216', 60),
('0217', 90),
('0218', 40),
('0219', 60),
('0220', 50),
('0221', 100),
('0222', 65),
('0223', 35),
('0224', 75),
('0225', 45),
('0226', 85),
('0227', 65),
('M0227', 65),
('0228', 45),
('0229', 75),
('M0229', 75),
('0230', 75),
('0231', 90),
('0232', 90),
('0233', 85),
('0234', 73),
('0235', 55),
('0236', 35),
('0237', 50),
('0238', 45),
('0239', 45),
('0240', 45),
('0241', 95),
('0242', 255),
('0243', 90),
('0244', 115),
('0245', 100),
('0246', 50),
('0247', 70),
('0248', 100),
('M0248', 100),
('0249', 106),
('0250', 106),
('0251', 100),
('0252', 40),
('0253', 50),
('0254', 70),
('M0254', 70),
('0255', 45),
('0256', 60),
('0257', 80),
('M0257', 80),
('0258', 50),
('0259', 70),
('0260', 100),
('M0260', 100),
('0261', 35),
('0262', 70),
('0263', 38),
('0264', 78),
('0265', 45),
('0266', 50),
('0267', 60),
('0268', 50),
('0269', 60),
('0270', 40),
('0271', 60),
('0272', 80),
('0273', 40),
('0274', 70),
('0275', 90),
('0276', 40),
('0277', 60),
('0278', 40),
('0279', 60),
('0280', 28),
('0281', 38),
('0282', 68),
('M0282', 68),
('0283', 40),
('0284', 70),
('0285', 60),
('0286', 60),
('0287', 60),
('0288', 80),
('0289', 150),
('0290', 31),
('0291', 61),
('0292', 1),
('0293', 64),
('0294', 84),
('0295', 104),
('0296', 72),
('0297', 144),
('0298', 50),
('0299', 30),
('0300', 50),
('0301', 70),
('0302', 50),
('M0302', 50),
('0303', 50),
('M0303', 50),
('0304', 50),
('0305', 60),
('0306', 70),
('M0306', 70),
('0307', 30),
('0308', 60),
('M0308', 60),
('0309', 40),
('0310', 70),
('M0310', 70),
('0311', 60),
('0312', 60),
('0313', 65),
('0314', 65),
('0315', 50),
('0316', 70);
insert into public.pokemon_forms (form_id, base_hp) values
('0317', 100),
('0318', 45),
('0319', 70),
('M0319', 70),
('0320', 130),
('0321', 170),
('0322', 60),
('0323', 70),
('M0323', 70),
('0324', 70),
('0325', 60),
('0326', 80),
('0327', 60),
('0328', 45),
('0329', 50),
('0330', 80),
('0331', 50),
('0332', 70),
('0333', 45),
('0334', 75),
('M0334', 75),
('0335', 73),
('0336', 73),
('0337', 90),
('0338', 90),
('0339', 50),
('0340', 110),
('0341', 43),
('0342', 63),
('0343', 40),
('0344', 60),
('0345', 66),
('0346', 86),
('0347', 45),
('0348', 75),
('0349', 20),
('0350', 95),
('0351', 70),
('0352', 60),
('0353', 44),
('0354', 64),
('M0354', 64),
('0355', 20),
('0356', 40),
('0357', 99),
('0358', 75),
('M0358', 75),
('0359', 65),
('M0359', 65),
('M0359Z', 65),
('0360', 95),
('0361', 50),
('0362', 80),
('M0362', 80),
('0363', 70),
('0364', 90),
('0365', 110),
('0366', 35),
('0367', 55),
('0368', 55),
('0369', 100),
('0370', 43),
('0371', 45),
('0372', 65),
('0373', 95),
('M0373', 95),
('0374', 40),
('0375', 60),
('0376', 80),
('M0376', 80),
('0377', 80),
('0378', 80),
('0379', 80),
('0380', 80),
('M0380', 80),
('0381', 80),
('M0381', 80),
('0382', 100),
('P0382', 100),
('0383', 100),
('P0383', 100),
('0384', 105),
('M0384', 105),
('0385', 100),
('0386', 50),
('0387', 55),
('0388', 75),
('0389', 95),
('0390', 44),
('0391', 64),
('0392', 76),
('0393', 53),
('0394', 64),
('0395', 84),
('0396', 40),
('0397', 55),
('0398', 85),
('M0398', 85),
('0399', 59),
('0400', 79),
('0401', 37),
('0402', 77),
('0403', 45),
('0404', 60),
('0405', 80),
('0406', 40),
('0407', 60),
('0408', 67),
('0409', 97),
('0410', 30),
('0411', 60),
('0412', 40),
('0413', 60),
('0414', 70),
('0415', 30),
('0416', 70),
('0417', 60),
('0418', 55),
('0419', 85),
('0420', 45),
('0421', 70),
('0422', 76),
('0423', 111),
('0424', 75),
('0425', 90),
('0426', 150),
('0427', 55),
('0428', 65),
('M0428', 65),
('0429', 60),
('0430', 100),
('0431', 49),
('0432', 71),
('0433', 45),
('0434', 63),
('0435', 103),
('0436', 57),
('0437', 67),
('0438', 50),
('0439', 20),
('0440', 100),
('0441', 76),
('0442', 50),
('0443', 58),
('0444', 68),
('0445', 108),
('M0445', 108),
('M0445Z', 108),
('0446', 135),
('0447', 40),
('0448', 70),
('M0448', 70),
('M0448Z', 70),
('0449', 68),
('0450', 108),
('0451', 40),
('0452', 70),
('0453', 48),
('0454', 83),
('0455', 74),
('0456', 49),
('0457', 69),
('0458', 45),
('0459', 60),
('0460', 90),
('M0460', 90),
('0461', 70),
('0462', 70),
('0463', 110),
('0464', 115),
('0465', 100),
('0466', 75),
('0467', 75),
('0468', 85),
('0469', 86),
('0470', 65),
('0471', 65),
('0472', 75),
('0473', 110),
('0474', 85),
('0475', 68),
('M0475', 68),
('0476', 60),
('0477', 45),
('0478', 70),
('M0478', 70),
('0479', 50),
('0480', 75),
('0481', 80),
('0482', 75),
('0483', 100),
('0484', 90),
('0485', 91),
('M0485', 91),
('0486', 110),
('0487', 150),
('0488', 120),
('0489', 80),
('0490', 100),
('0491', 70);
insert into public.pokemon_forms (form_id, base_hp) values
('M0491', 70),
('0492', 100),
('0493', 120),
('0494', 100),
('0495', 45),
('0496', 60),
('0497', 75),
('0498', 65),
('0499', 90),
('0500', 110),
('M0500', 110),
('0501', 55),
('0502', 75),
('0503', 95),
('0503H', 90),
('0504', 45),
('0505', 60),
('0506', 45),
('0507', 65),
('0508', 85),
('0509', 41),
('0510', 64),
('0511', 50),
('0512', 75),
('0513', 50),
('0514', 75),
('0515', 50),
('0516', 75),
('0517', 76),
('0518', 116),
('0519', 50),
('0520', 62),
('0521', 80),
('0522', 45),
('0523', 75),
('0524', 55),
('0525', 70),
('0526', 85),
('0527', 65),
('0528', 67),
('0529', 60),
('0530', 110),
('M0530', 110),
('0531', 103),
('M0531', 103),
('0532', 75),
('0533', 85),
('0534', 105),
('0535', 50),
('0536', 75),
('0537', 105),
('0538', 120),
('0539', 75),
('0540', 45),
('0541', 55),
('0542', 75),
('0543', 30),
('0544', 40),
('0545', 60),
('M0545', 60),
('0546', 40),
('0547', 60),
('0548', 45),
('0549', 70),
('0549H', 70),
('0550', 70),
('0551', 50),
('0552', 60),
('0553', 95),
('0554', 70),
('0554Ga', 70),
('0555', 105),
('0555Ga', 105),
('0556', 75),
('0557', 50),
('0558', 70),
('0559', 50),
('0560', 65),
('M0560', 65),
('0561', 72),
('0562', 38),
('0563', 58),
('0564', 54),
('0565', 74),
('0566', 55),
('0567', 75),
('0568', 50),
('0569', 80),
('G0569', 80),
('0570', 40),
('0570H', 35),
('0571', 60),
('0571H', 55),
('0572', 55),
('0573', 75),
('0574', 45),
('0575', 60),
('0576', 70),
('0577', 45),
('0578', 65),
('0579', 110),
('0580', 62),
('0581', 75),
('0582', 36),
('0583', 51),
('0584', 71),
('0585', 60),
('0586', 80),
('0587', 55),
('0588', 50),
('0589', 70),
('0590', 69),
('0591', 114),
('0592', 55),
('0593', 100),
('0594', 165),
('0595', 50),
('0596', 70),
('0597', 44),
('0598', 74),
('0599', 40),
('0600', 60),
('0601', 60),
('0602', 35),
('0603', 65),
('0604', 85),
('M0604', 85),
('0605', 55),
('0606', 75),
('0607', 50),
('0608', 60),
('0609', 60),
('M0609', 60),
('0610', 46),
('0611', 66),
('0612', 76),
('0613', 55),
('0614', 95),
('0615', 80),
('0616', 50),
('0617', 80),
('0618', 109),
('0618Ga', 109),
('0619', 45),
('0620', 65),
('0621', 77),
('0622', 59),
('0623', 89),
('M0623', 89),
('0624', 45),
('0625', 65),
('0626', 95),
('0627', 70),
('0628', 100),
('0628H', 110),
('0629', 70),
('0630', 110),
('0631', 85),
('0632', 58),
('0633', 52),
('0634', 72),
('0635', 92),
('0636', 55),
('0637', 85),
('0638', 91),
('0639', 91),
('0640', 91),
('0641', 79),
('0642', 79),
('0643', 100),
('0644', 100),
('0645', 89),
('0646', 125),
('0647', 91),
('0648', 100),
('0649', 71),
('0650', 56),
('0651', 61),
('0652', 88),
('M0652', 88),
('0653', 40),
('0654', 59),
('0655', 75),
('M0655', 75),
('0656', 41),
('0657', 54),
('0658', 72),
('M0658', 72),
('0659', 38),
('0660', 85),
('0661', 45),
('0662', 62),
('0663', 78),
('0664', 38),
('0665', 45),
('0666', 80),
('0667', 62),
('0668', 86),
('M0668', 86),
('0669', 44);
insert into public.pokemon_forms (form_id, base_hp) values
('0670', 54),
('M0670', 74),
('0671', 78),
('0672', 66),
('0673', 123),
('0674', 67),
('0675', 95),
('0676', 75),
('0677', 62),
('0678', 74),
('M0678', 74),
('0679', 45),
('0680', 59),
('0681', 60),
('0682', 78),
('0683', 101),
('0684', 62),
('0685', 82),
('0686', 53),
('0687', 86),
('M0687', 86),
('0688', 42),
('0689', 72),
('M0689', 72),
('0690', 50),
('0691', 65),
('M0691', 65),
('0692', 50),
('0693', 71),
('0694', 44),
('0695', 62),
('0696', 58),
('0697', 82),
('0698', 77),
('0699', 123),
('0700', 95),
('0701', 78),
('M0701', 78),
('0702', 67),
('0703', 50),
('0704', 45),
('0705', 68),
('0705H', 58),
('0706', 90),
('0706H', 80),
('0707', 57),
('0708', 43),
('0709', 85),
('0710', 44),
('0711', 55),
('0712', 55),
('0713', 95),
('0713H', 95),
('0714', 40),
('0715', 85),
('0716', 126),
('0717', 126),
('0718', 54),
('M0718', 216),
('0719', 50),
('M0719', 50),
('0720', 80),
('0721', 80),
('0722', 68),
('0723', 78),
('0724', 78),
('0724H', 88),
('0725', 45),
('0726', 65),
('0727', 95),
('0728', 50),
('0729', 60),
('0730', 80),
('0731', 35),
('0732', 55),
('0733', 80),
('0734', 48),
('0735', 88),
('0736', 47),
('0737', 57),
('0738', 77),
('0739', 47),
('0740', 97),
('M0740', 97),
('0741', 75),
('0742', 40),
('0743', 60),
('0744', 45),
('0745', 75),
('0746', 45),
('0747', 50),
('0748', 50),
('0749', 70),
('0750', 100),
('0751', 38),
('0752', 68),
('0753', 40),
('0754', 70),
('0755', 40),
('0756', 60),
('0757', 48),
('0758', 68),
('0759', 70),
('0760', 120),
('0761', 42),
('0762', 52),
('0763', 72),
('0764', 51),
('0765', 90),
('0766', 100),
('0767', 25),
('0768', 75),
('M0768', 75),
('0769', 55),
('0770', 85),
('0771', 55),
('0772', 95),
('0773', 95),
('0774', 60),
('0775', 65),
('0776', 60),
('0777', 65),
('0778', 55),
('0779', 68),
('0780', 78),
('M0780', 78),
('0781', 70),
('0782', 45),
('0783', 55),
('0784', 75),
('0785', 70),
('0786', 70),
('0787', 70),
('0788', 70),
('0789', 43),
('0790', 43),
('0791', 137),
('0792', 137),
('0793', 109),
('0794', 107),
('0795', 71),
('0796', 83),
('0797', 97),
('0798', 59),
('0799', 223),
('0800', 97),
('0801', 80),
('M0801', 80),
('0802', 90),
('0803', 67),
('0804', 73),
('0805', 61),
('0806', 53),
('0807', 88),
('M0807', 88),
('0808', 46),
('0809', 135),
('G0809', 135),
('0810', 50),
('0811', 70),
('0812', 100),
('G0812', 100),
('0813', 50),
('0814', 65),
('0815', 80),
('G0815', 80),
('0816', 50),
('0817', 65),
('0818', 70),
('G0818', 70),
('0819', 70),
('0820', 120),
('0821', 38),
('0822', 68),
('0823', 98),
('G0823', 98),
('0824', 25),
('0825', 50),
('0826', 60),
('G0826', 60),
('0827', 40),
('0828', 70),
('0829', 40),
('0830', 60),
('0831', 42),
('0832', 72),
('0833', 50),
('0834', 90),
('G0834', 90),
('0835', 59),
('0836', 69),
('0837', 30),
('0838', 80),
('0839', 110),
('G0839', 110),
('0840', 40),
('0841', 70),
('G0841', 70),
('0842', 110),
('G0842', 110);
insert into public.pokemon_forms (form_id, base_hp) values
('0843', 52),
('0844', 72),
('G0844', 72),
('0845', 70),
('0846', 41),
('0847', 61),
('0848', 40),
('0849', 75),
('G0849', 75),
('0850', 50),
('0851', 100),
('G0851', 100),
('0852', 50),
('0853', 80),
('0854', 40),
('0855', 60),
('0856', 42),
('0857', 57),
('0858', 57),
('G0858', 57),
('0859', 45),
('0860', 65),
('0861', 95),
('G0861', 95),
('0263Ga', 38),
('0264Ga', 78),
('0862', 93),
('0052Ga', 50),
('0863', 70),
('0222Ga', 60),
('0864', 60),
('0083Ga', 52),
('0865', 62),
('0122Ga', 50),
('0866', 80),
('0562Ga', 38),
('0867', 58),
('0868', 45),
('0869', 65),
('G0869', 65),
('0870', 65),
('M0870', 65),
('0871', 48),
('0872', 30),
('0873', 70),
('0874', 100),
('0875', 75),
('0876', 60),
('0877', 58),
('0878', 72),
('0879', 122),
('G0879', 122),
('0880', 90),
('0881', 90),
('0882', 90),
('0883', 90),
('0884', 70),
('G0884', 70),
('0885', 28),
('0886', 68),
('0887', 88),
('0888', 92),
('0889', 92),
('0890', 140),
('0891', 60),
('0892', 100),
('G0892', 100),
('0893', 105),
('0894', 80),
('0895', 200),
('0896', 100),
('0897', 100),
('0898', 100),
('0899', 103),
('0900', 70),
('0901', 130),
('0902', 120),
('0215H', 55),
('0903', 80),
('0211H', 65),
('0904', 85),
('0905', 74),
('0906', 40),
('0907', 61),
('0908', 76),
('0909', 67),
('0910', 81),
('0911', 104),
('0912', 55),
('0913', 70),
('0914', 85),
('0915', 54),
('0916', 110),
('0917', 35),
('0918', 60),
('0919', 33),
('0920', 71),
('0921', 45),
('0922', 60),
('0923', 70),
('0924', 50),
('0925', 74),
('0926', 37),
('0927', 57),
('0928', 41),
('0929', 52),
('0930', 78),
('0931', 82),
('0932', 55),
('0933', 60),
('0934', 100),
('0935', 40),
('0936', 85),
('0937', 75),
('0938', 61),
('0939', 109),
('0940', 40),
('0941', 70),
('0942', 60),
('0943', 80),
('0944', 40),
('0945', 63),
('0946', 40),
('0947', 55),
('0948', 40),
('0949', 80),
('0950', 70),
('0951', 50),
('0952', 65),
('M0952', 65),
('0953', 41),
('0954', 75),
('0955', 30),
('0956', 95),
('0957', 50),
('0958', 65),
('0959', 85),
('0960', 10),
('0961', 35),
('0962', 70),
('0963', 70),
('0964', 100),
('0965', 45),
('0966', 80),
('0967', 70),
('0968', 70),
('0969', 48),
('0970', 83),
('M0970', 83),
('0971', 50),
('0972', 72),
('0973', 82),
('0974', 108),
('0975', 170),
('0976', 90),
('0977', 150),
('0978', 68),
('M0978', 68),
('0979', 110),
('0194P', 55),
('0980', 130),
('0981', 120),
('0982', 125),
('0983', 100),
('0984', 115),
('0985', 115),
('0986', 111),
('0987', 55),
('0988', 85),
('0989', 85),
('0990', 90),
('0991', 56),
('0992', 154),
('0993', 94),
('0994', 80),
('0995', 100),
('0996', 65),
('0997', 90),
('0998', 115),
('M0998', 115),
('0999', 45),
('1000', 87),
('1001', 85),
('1002', 80),
('1003', 155),
('1004', 55),
('1005', 105),
('1006', 74),
('1007', 100),
('1008', 100),
('1009', 99),
('1010', 90),
('1011', 80),
('1012', 40),
('1013', 71),
('1014', 88),
('1015', 88),
('1016', 88),
('1017', 80),
('1018', 90);
insert into public.pokemon_forms (form_id, base_hp) values
('1019', 106),
('1020', 105),
('1021', 125),
('1022', 90),
('1023', 90),
('1024', 90),
('1025', 88),
('U1', 45),
('U2', 60),
('U3', 80),
('UM3', 80),
('U4', 39),
('U5', 58),
('U6', 78),
('UM6', 78),
('UG6', 78),
('U7', 44),
('U8', 59),
('U9', 79),
('UM9', 99),
('U10', 45),
('U11', 50),
('U12f', 60),
('U12m', 60),
('UM12f', 80),
('UM12m', 80),
('U13', 40),
('U14', 45),
('U15', 65),
('UM15', 65),
('U16', 40),
('U17', 63),
('U18', 83),
('UM18', 83),
('U16+1E', 63),
('U16+2E', 83),
('U16+1F', 63),
('U16+2F', 83),
('U16+1G', 63),
('U16+2G', 83),
('U19', 25),
('U20', 55),
('U21', 40),
('U22', 65),
('UM22', 65),
('U23', 35),
('U24E', 60),
('U24F', 60),
('U172', 20),
('U25', 35),
('U25S', 35),
('U26', 60),
('U26R', 60),
('UM26', 90),
('U27', 50),
('U28', 75),
('U29', 55),
('U30', 70),
('U31', 90),
('U32', 46),
('U33', 61),
('U34', 81),
('U173', 50),
('U35', 70),
('U36', 95),
('U37-1', 25),
('U37', 38),
('U38', 73),
('UM38', 93),
('UG38', 73),
('U174', 90),
('U39', 115),
('U40', 140),
('U41', 35),
('U42', 70),
('U169', 80),
('U43', 45),
('U44', 60),
('U45', 75),
('U182', 75),
('UM182', 75),
('U46', 35),
('U47', 60),
('U48', 60),
('U49', 70),
('U49+1', 80),
('U50', 10),
('U51', 35),
('U51+1', 50),
('U52m', 40),
('U52f', 40),
('U53m', 65),
('U53f', 65),
('U54', 50),
('U54L', 55),
('U55', 80),
('U55I', 100),
('UM55', 80),
('U56f', 40),
('U56m', 40),
('U57f', 65),
('U57m', 65),
('UM57m', 110),
('U58m', 55),
('U58f', 60),
('U58fG', 60),
('U59m', 90),
('U59f', 95),
('U59fG', 95),
('UM59m', 106),
('UM59f', 115),
('UG59m', 90),
('UG59f', 95),
('U60', 40),
('U61', 65),
('U62', 90),
('UM62', 115),
('U186', 90),
('U63', 25),
('U64', 40),
('U65', 55),
('U66', 70),
('U67', 80),
('U68', 90),
('S66', 70),
('S67', 80),
('S68', 90),
('U69', 40),
('U70', 55),
('U71', 80),
('UM71', 100),
('U72', 60),
('U73', 100),
('U74', 40),
('U75', 55),
('U76', 80),
('UM76', 100),
('U77', 50),
('U77S', 50),
('U77R', 50),
('U78', 65),
('U78+1', 80),
('U78S', 73),
('UM78S', 93),
('UG78S', 73),
('U78R', 65),
('UM78R', 85),
('UG78R', 65),
('U79', 90),
('U80R', 95),
('U80M', 95),
('UM80R', 125),
('UM80M', 125),
('U199R', 95),
('U199M', 95),
('U81', 25),
('U82', 50),
('U462', 70),
('U83', 50),
('U83+1', 62),
('U84', 35),
('U85', 60),
('U86m', 65),
('U86f', 65),
('U87m', 90),
('U87f', 90),
('U87m+1', 110),
('U87f+1', 110),
('UM87f+1', 120),
('U88', 80),
('U89', 105),
('UM89', 125),
('U90R', 30),
('U90M', 30),
('U91R', 50),
('U91', 50),
('U91+1', 65),
('U92', 30),
('U92G', 30),
('U92F', 30),
('U92E', 30),
('U93', 45),
('U93G', 45),
('U93F', 45),
('U93E', 45),
('U94', 60),
('U94G', 60),
('U94F', 60),
('U94E', 60),
('UM94', 60),
('UM94-megaectoplasmaglace', 60),
('UM94-megaectoplasmaenflame', 60),
('UM94-megaectoplasmaelectrifie', 60),
('UG94', 60),
('UG94-ectoplasmagigamaxglace', 60),
('UG94-ectoplasmagigamaxenflame', 60),
('UG94-ectoplasmagigamaxelectrifie', 60),
('U95', 35),
('U208', 75),
('UM208', 75);
insert into public.pokemon_forms (form_id, base_hp) values
('U208+1', 85),
('U96J', 60),
('U96N', 60),
('U97J', 85),
('U97N', 85),
('U97+1', 95),
('U98', 30),
('U99', 55),
('U99+1', 70),
('U100f', 40),
('U100m', 40),
('U101f', 60),
('U101m', 60),
('U102', 60),
('U103', 95),
('U103+1', 95),
('U104', 50),
('U105', 60),
('U104+1', 60),
('UM104+1', 76),
('U236', 35),
('U106', 50),
('U107', 50),
('U237', 50),
('U108', 90),
('U108F', 90),
('S108', 90),
('U463', 110),
('U463F', 110),
('S463', 110),
('U109', 40),
('U110', 65),
('U110+1', 75),
('UM110+1', 35),
('U111', 80),
('U111S', 70),
('U112', 105),
('U112M', 125),
('U111+1', 105),
('U112S', 95),
('U464', 115),
('U464M', 135),
('U464S', 105),
('U440', 100),
('U113', 250),
('U242', 255),
('U114V', 65),
('U114R', 65),
('U465V', 100),
('U465R', 100),
('U115-1', 45),
('U115m', 105),
('U115f', 105),
('U116', 30),
('U117', 55),
('U230', 75),
('U118', 40),
('U119', 70),
('U120', 30),
('U121', 60),
('U439', 20),
('U122f', 40),
('U122m', 50),
('U866f', 80),
('U866m', 80),
('UM866', 100),
('U123', 70),
('U212', 70),
('UM212', 70),
('U900', 70),
('UM900', 95),
('U238', 45),
('U124', 65),
('U124+1', 75),
('UM124+1', 95),
('U239', 45),
('U125', 65),
('U466', 75),
('UM466', 95),
('U240', 45),
('U126', 65),
('U467', 75),
('UM467', 95),
('U127', 65),
('U128', 70),
('U128+1', 95),
('U129Rm', 20),
('U129Rf', 20),
('U129M', 20),
('U130Rm', 95),
('UM130Rm', 95),
('U130Rf', 90),
('U130M', 75),
('UM130M', 75),
('UG130M', 75),
('U131m', 130),
('U131f', 130),
('U132', 48),
('U133J', 55),
('U133N', 55),
('UM133', 65),
('UG133', 55),
('U134', 130),
('UM134', 147),
('U135', 65),
('UM135', 90),
('U136', 65),
('UM136', 80),
('U196', 65),
('UM196', 85),
('U197', 95),
('U470', 65),
('UM470', 65),
('U471', 65),
('UM471', 95),
('U700', 95),
('UM700', 115),
('U137', 65),
('U233', 85),
('U474', 85),
('U138', 35),
('U139', 70),
('U139+1', 80),
('U140', 30),
('U141', 60),
('U142', 80),
('U142S', 80),
('UM142S', 80),
('UG142S', 80),
('U446', 135),
('U143', 160),
('U144', 90),
('UM144', 110),
('U145', 90),
('U146', 80),
('U147', 41),
('U148', 60),
('U149', 91),
('UM149', 111),
('U150', 106),
('UM150', 106),
('U151', 100),
('UM151', 117),
('UG151', 100),
('U151R', 100),
('UM151R', 117),
('U152', 45),
('U153', 60),
('U154', 80),
('U155f', 39),
('U155m', 39),
('U156f', 58),
('U156m', 58),
('U157f', 78),
('U157m', 78),
('UM157m', 98),
('U158', 50),
('U159', 65),
('U160', 85),
('UM160', 115),
('UG160', 85),
('U161', 35),
('U162', 85),
('U163', 60),
('U164', 100),
('U164+1', 120),
('U165', 40),
('U166', 55),
('U166+1', 70),
('U167', 40),
('U168', 70),
('U170R', 75),
('U170M', 67),
('U171R', 125),
('U171M', 117),
('U175', 35),
('U176f', 55),
('U176m', 55),
('U468f', 85),
('U468m', 85),
('U177m', 40),
('U177f', 40),
('U178m', 65),
('U178f', 65),
('UM178', 85),
('U179m', 55),
('U179f', 55),
('U180m', 70),
('U180f', 70),
('U181m', 90),
('U181f', 90),
('UM181m', 100),
('UM181f', 100),
('U298m', 50),
('U298f', 50),
('U183m', 70),
('U183mS', 70),
('U183f', 70),
('U184m', 100),
('U184mS', 100);
insert into public.pokemon_forms (form_id, base_hp) values
('U184f', 100),
('U438', 50),
('U185', 70),
('U187', 35),
('U188', 55),
('U189', 75),
('UM189', 95),
('U190', 55),
('U424', 75),
('U424+1', 90),
('U191f', 30),
('U191m', 30),
('U192f', 75),
('U192m', 75),
('U192+1f', 85),
('U192+1m', 75),
('U193', 65),
('U469', 86),
('UM469', 106),
('U194', 55),
('U195', 95),
('UM195', 115),
('U198', 60),
('U430', 100),
('U200J', 70),
('U200Nm', 60),
('U200Nf', 60),
('U429J', 80),
('U429Nm', 60),
('U429Nf', 60),
('U201', 48),
('U360', 92),
('U202', 190),
('U203', 70),
('U981F', 85),
('U981T', 85),
('UM981F', 105),
('UM981T', 105),
('U204', 50),
('U205', 75),
('U206', 100),
('U982f', 125),
('U982m', 105),
('U982+1', 125),
('U207', 65),
('U207R', 65),
('U472', 75),
('U472R', 75),
('U209', 60),
('U210', 90),
('U211', 65),
('U904', 80),
('U213', 20),
('U213+1', 15),
('U214', 80),
('U215', 55),
('U215F', 55),
('U461', 75),
('U461F', 75),
('U216', 60),
('U216N', 60),
('U217', 90),
('U217N', 90),
('U901', 130),
('U901N', 130),
('UM901', 150),
('UM901N', 130),
('U218', 40),
('U218G', 40),
('U218P', 40),
('U219', 60),
('U219G', 60),
('U219P', 60),
('U220', 50),
('U221', 100),
('U473', 110),
('U222', 65),
('U223', 35),
('U224', 75),
('U225', 45),
('U458', 45),
('U226', 85),
('UM226', 105),
('UG226', 85),
('U227', 65),
('U227+1', 75),
('UM227+1', 95),
('U228', 45),
('U229', 75),
('U231', 90),
('U232', 90),
('U234-1', 50),
('U234', 73),
('U899', 93),
('U235', 55),
('U241', 95),
('UM241', 115),
('U243', 90),
('UM243', 100),
('U244', 115),
('U245', 100),
('U246', 50),
('S246', 55),
('U247', 70),
('S247', 75),
('U248', 100),
('UM248', 100),
('UG248', 100),
('U248R', 105),
('UG248R', 105),
('S248', 105),
('SM248', 105),
('U249', 106),
('UM249', 126),
('UG249', 106),
('U249O', 106),
('UM249O', 116),
('U250', 106),
('UM250', 126),
('UG250', 106),
('U251', 100),
('U252', 40),
('U253', 50),
('U254', 70),
('UM254', 70),
('U255', 45),
('U256', 60),
('UM256', 80),
('U257', 80),
('UM257', 80),
('UG257', 80),
('U258', 50),
('U259', 70),
('U260', 100),
('UM260', 100),
('U261', 35),
('U262', 70),
('U262+1', 90),
('U263f', 38),
('U263fP', 38),
('U263m', 38),
('U264f', 78),
('U264fP', 78),
('U264m', 78),
('U862', 83),
('U265', 45),
('U266', 50),
('U267', 60),
('U268', 50),
('U269', 60),
('U270', 35),
('U271', 55),
('U272m', 80),
('U272f', 70),
('U273f', 40),
('U273m', 40),
('U274f', 70),
('U274m', 70),
('U275f', 90),
('U275m', 90),
('U276', 35),
('U277', 60),
('U277+1', 80),
('U278', 40),
('U279', 60),
('U279+1', 80),
('U280C', 28),
('U280T', 28),
('U281C', 38),
('U281T', 38),
('U282C', 68),
('U282T', 68),
('UM282C', 68),
('UM282T', 68),
('UG282C', 68),
('UG282T', 68),
('UF282', 75),
('UMFL282', 75),
('UMFT282', 75),
('UGF282', 75),
('U475C', 68),
('U475F', 68),
('UF475', 75),
('UM475C', 68),
('UM475F', 68),
('UG475C', 68),
('UG475F', 68),
('U283', 40),
('U284', 70),
('U285', 60),
('U286', 60),
('U287', 60),
('U288', 90),
('U289', 140),
('UM289', 150),
('U290', 31),
('U291', 61),
('U292', 1),
('UM292', 1),
('UG292', 1);
insert into public.pokemon_forms (form_id, base_hp) values
('U293', 64),
('U294', 84),
('U295', 104),
('UM295', 104),
('U296', 72),
('U297', 144),
('U299', 30),
('U476', 65),
('U300', 50),
('UM300', 65),
('U301', 70),
('UM301', 90),
('U302', 50),
('UM302', 70),
('U303', 50),
('U303+1', 55),
('U304', 50),
('U305', 60),
('U306', 70),
('UM306', 70),
('UG306', 70),
('U307', 30),
('U308', 60),
('UM308', 60),
('U309', 40),
('U310', 70),
('U311', 60),
('U312', 60),
('U313F', 65),
('U313A', 65),
('UM313', 85),
('U313+1', 85),
('U314I', 65),
('U314T', 65),
('UM314', 85),
('U314+1', 85),
('U406', 40),
('U315', 50),
('U407', 60),
('UM407', 80),
('U316', 70),
('U316G', 70),
('U317', 100),
('U317G', 100),
('U318', 35),
('U319', 60),
('UM319', 60),
('U320', 130),
('U321', 170),
('U321+1', 200),
('UM321+1', 250),
('U322', 60),
('U323', 70),
('UM323', 70),
('U324m', 70),
('U324f', 70),
('UM324', 80),
('U325', 60),
('U326', 80),
('U327', 60),
('U328', 45),
('U328K', 45),
('U329', 50),
('U329K', 50),
('U330', 80),
('U330K', 80),
('UM330', 100),
('UM330K', 100),
('U331', 50),
('U332', 70),
('U332+1', 85),
('UM332+1', 105),
('UG332+1', 85),
('U333', 45),
('U333E', 45),
('U334', 75),
('U334E', 75),
('UM334', 75),
('U335', 73),
('U336', 73),
('U337', 90),
('UM337', 90),
('UG337', 90),
('U338', 90),
('UM338', 120),
('UG338', 90),
('U339', 50),
('U340', 110),
('U340+1', 130),
('U341', 43),
('U342', 63),
('U342+1', 90),
('U343', 40),
('U344', 60),
('U345', 66),
('U346', 86),
('U347', 45),
('U348', 75),
('U349R', 20),
('U349M', 20),
('U350R', 95),
('U350M', 85),
('UM350R', 115),
('UM350M', 105),
('UG350M', 85),
('U351', 70),
('U351F', 70),
('U351E', 70),
('U351G', 70),
('U351S', 70),
('UM351F', 90),
('UM351E', 90),
('U352', 50),
('U353', 40),
('U354', 65),
('U353+1', 64),
('UM354', 75),
('UG354', 65),
('UM353+1', 64),
('U355', 20),
('U356', 40),
('U477', 45),
('U357-1', 50),
('U357f', 70),
('U357m', 99),
('UM357m', 110),
('UG357m', 99),
('U433', 45),
('U358', 75),
('U358+1', 90),
('U359F', 65),
('U359T', 65),
('UM359F', 85),
('UM359T', 85),
('UG359F', 65),
('UG359T', 65),
('U361', 50),
('U362', 80),
('UM362', 80),
('UG362', 80),
('U478', 70),
('UM478', 80),
('U363m', 70),
('U363f', 70),
('U364m', 90),
('U364f', 90),
('U365m', 110),
('U365f', 110),
('U366', 35),
('U367', 55),
('U368', 55),
('U369', 100),
('UM369', 120),
('U370', 43),
('U370+1', 70),
('UM370+1', 90),
('U371', 45),
('U372', 65),
('U373', 95),
('UM373', 95),
('U374', 40),
('U375', 60),
('U376', 80),
('UM376', 80),
('U377', 80),
('U378', 80),
('U379', 80),
('U486', 110),
('UM486', 140),
('U894', 80),
('U895', 200),
('U380', 80),
('U381', 80),
('UM380&381', 100),
('U382', 100),
('U382E', 100),
('UO382', 100),
('U383', 100),
('UA383', 100),
('U384', 105),
('U385R', 100),
('U385C', 100),
('UM385', 117),
('U386', 50),
('UM386', 50),
('UG386', 50),
('U387', 55),
('U388', 75),
('U389', 95),
('UM389', 115),
('U390', 44),
('U391', 64),
('U392', 76),
('UM392', 84),
('U393', 53),
('U394', 64),
('U395', 84),
('UM395', 104),
('UG395', 84),
('U396', 40);
insert into public.pokemon_forms (form_id, base_hp) values
('U397', 55),
('U398', 95),
('U399', 59),
('U400', 79),
('U401', 37),
('U402', 77),
('U402+1', 100),
('U403', 45),
('U404', 60),
('U405', 80),
('UM405', 100),
('UG405', 80),
('U408', 67),
('U408S', 45),
('U409', 97),
('U409S', 70),
('UM409S', 90),
('U410', 30),
('U411', 60),
('UM411', 80),
('U412', 40),
('U413', 70),
('UM413', 90),
('U414', 70),
('U415', 30),
('U416', 70),
('U415+1', 60),
('UM416', 80),
('U417', 60),
('U418', 55),
('U419', 85),
('U420', 45),
('U421', 70),
('U421E', 70),
('U422S', 76),
('U422N', 76),
('U423S', 111),
('U423N', 111),
('UM423N', 131),
('UG423N', 111),
('U425', 90),
('U426', 150),
('U427', 55),
('U427S', 55),
('U428', 65),
('U428S', 65),
('UM428S', 65),
('U431', 49),
('U432', 71),
('U434', 63),
('U435f', 100),
('U435m', 100),
('U436', 57),
('U437', 67),
('U441', 76),
('U441+1', 90),
('UM441+1', 100),
('U442', 50),
('UM442', 70),
('UG442', 50),
('U443R', 50),
('U443M', 58),
('U444R', 60),
('U444M', 68),
('U445R', 100),
('U445M', 108),
('UM445M', 100),
('UM445R', 108),
('U447', 40),
('U448', 70),
('UM448', 70),
('UG448', 70),
('U449m', 68),
('U449f', 68),
('U450m', 108),
('U450f', 108),
('U451', 40),
('U452', 70),
('UM452', 70),
('U453', 48),
('U454', 83),
('U455', 74),
('U456', 49),
('U457', 69),
('U459', 60),
('U460', 90),
('UM460', 90),
('U479', 50),
('U479N', 70),
('U479F', 60),
('U479C', 70),
('U479D', 60),
('U479A', 50),
('U479I', 55),
('U479V', 70),
('U480', 75),
('UM480', 95),
('U481', 80),
('UM481', 90),
('U482', 75),
('UM482', 95),
('U483', 90),
('UG483', 100),
('U484', 80),
('UG484', 90),
('U484+483', 95),
('UG484+483', 95),
('U485', 91),
('UM485', 111),
('U487', 150),
('UM487', 150),
('U488', 120),
('UM488', 120),
('U489R', 80),
('U489M', 70),
('U490R', 100),
('UM490R', 117),
('U490M', 90),
('U491', 60),
('UM491', 80),
('UG491', 60),
('U492', 100),
('U492V', 100),
('UM493', 140),
('UG493', 120),
('U494', 100),
('U495', 45),
('U496', 60),
('U497', 75),
('UM497', 75),
('U498', 65),
('U499', 90),
('U500', 110),
('UM500', 130),
('UG500', 110),
('U501', 55),
('U502', 75),
('U503', 95),
('UM503', 95),
('U504', 45),
('U505', 60),
('U506', 45),
('U507', 65),
('U508', 85),
('U509', 41),
('U510', 64),
('U510+1', 100),
('U511', 50),
('U512', 75),
('U513', 50),
('U514', 75),
('UM514', 95),
('U515', 50),
('U516', 75),
('U517', 76),
('U518', 116),
('UM518', 136),
('U519', 50),
('U520', 62),
('U521', 80),
('UM521', 100),
('UG521', 80),
('U522', 45),
('U523', 75),
('U524', 55),
('S524', 55),
('U525', 70),
('S525', 70),
('U526', 85),
('S526', 85),
('SM526', 105),
('U527', 65),
('U528', 67),
('U528+1', 90),
('U529-1', 30),
('U529', 60),
('U530', 110),
('U531', 103),
('UM531', 103),
('U532', 75),
('U533', 85),
('U534', 105),
('U535', 50),
('U535F', 50),
('U536', 75),
('U536F', 75),
('U537', 105),
('U537F', 105),
('U538', 120),
('UM538', 140),
('U539', 75),
('UM539', 75),
('U540P', 45),
('U540E', 45),
('U540A', 45),
('U540H', 45),
('U541P', 55),
('U541E', 55),
('U541A', 55),
('U541H', 55);
insert into public.pokemon_forms (form_id, base_hp) values
('U542P', 75),
('U542E', 75),
('U542A', 75),
('U542H', 75),
('U543', 30),
('U544', 40),
('U545', 60),
('U546', 40),
('U547', 60),
('U548', 45),
('U549', 70),
('U550', 70),
('U902', 120),
('U551', 50),
('U552', 60),
('U553', 95),
('UM553', 95),
('U554', 70),
('U555', 105),
('U555Z', 105),
('U556', 71),
('U556+1', 85),
('U557', 50),
('U558', 70),
('U559', 50),
('U560', 60),
('U561-1', 60),
('U561', 72),
('U562', 38),
('U563', 58),
('U564', 54),
('U565', 74),
('U566', 55),
('U567', 70),
('U568', 50),
('U568M', 50),
('U569', 80),
('U569M', 80),
('U570', 40),
('U570F', 40),
('U571', 60),
('U571F', 60),
('UM571F', 60),
('U572', 55),
('U573', 75),
('U574', 45),
('U575', 60),
('U576', 70),
('U577', 45),
('U578', 65),
('U579', 110),
('U580', 62),
('U581', 75),
('U581+1', 90),
('U582', 36),
('U583', 51),
('U584', 71),
('U585f', 60),
('U585m', 60),
('U586f', 80),
('U586m', 80),
('UM586m', 100),
('U587-1', 45),
('U587', 55),
('U587+1', 80),
('U588', 50),
('U589', 70),
('U590', 69),
('U591', 114),
('U592m', 55),
('U592f', 55),
('U593m', 100),
('U593f', 100),
('U594', 145),
('U594B', 195),
('U595', 50),
('U596', 70),
('U597', 44),
('U598', 74),
('U599', 40),
('U600', 60),
('U601', 60),
('U602', 35),
('U603', 65),
('U604', 85),
('UM604', 110),
('UG604', 85),
('U605', 55),
('U606', 75),
('U607', 50),
('U608', 60),
('U609', 60),
('U610', 46),
('U611', 66),
('U612', 76),
('UM612', 93),
('U613', 55),
('U614', 95),
('U615', 80),
('U616', 50),
('U617', 80),
('U618', 109),
('U619', 45),
('U620', 65),
('U621-1S', 60),
('U621-1R', 60),
('U621S', 77),
('U621R', 85),
('U621+1', 100),
('U622', 59),
('S622', 59),
('U623', 89),
('S623', 89),
('UM623', 121),
('SM623', 121),
('U624B', 45),
('U624L', 45),
('U625B', 65),
('U625L', 65),
('U983B', 100),
('UM983B', 120),
('U983L', 100),
('UM983L', 120),
('UG983?', 100),
('U983f', 100),
('U626', 95),
('U627', 70),
('U628', 100),
('U629', 70),
('U630', 110),
('U631', 85),
('UM631', 106),
('U632', 58),
('UM632', 58),
('U633', 52),
('U634', 72),
('U635', 92),
('U636', 55),
('U637', 85),
('UM637', 105),
('U638', 91),
('U639', 91),
('UM639', 110),
('U640', 91),
('U647', 91),
('U641', 79),
('U641T', 79),
('U642', 79),
('U642T', 79),
('U645', 89),
('U645T', 89),
('U905', 74),
('U905T', 74),
('U643', 100),
('U644', 100),
('U646', 125),
('U648', 100),
('U648D', 100),
('UM648', 124),
('U649', 70),
('U649F', 70),
('U649E', 70),
('U649G', 70),
('U650', 56),
('U651', 61),
('U652', 88),
('UM652', 120),
('U653', 40),
('U654', 60),
('U655', 75),
('UM655', 85),
('UG655', 75),
('U656', 41),
('U657', 54),
('U658', 72),
('UM658', 72),
('UG658', 72),
('U659', 38),
('U660', 85),
('U661', 45),
('U662', 62),
('U663', 78),
('U664', 38),
('U665', 45),
('U666', 80),
('UM666', 97),
('U667', 62),
('U668f', 86),
('U668m', 88),
('UM668m', 88),
('U669', 44),
('U670', 54),
('U671', 75),
('U672m', 66),
('U672f', 66),
('U673m', 123),
('U673f', 123),
('UM673', 133),
('U674', 65),
('U675', 95);
insert into public.pokemon_forms (form_id, base_hp) values
('U676', 70),
('UM676', 94),
('UG676', 70),
('U677', 62),
('U678', 70),
('UM678f', 70),
('UM678m', 70),
('U679', 45),
('U680', 59),
('U681', 60),
('UM681', 80),
('U682J', 80),
('U682N', 78),
('U683J', 102),
('U683N', 100),
('U684', 62),
('U684F', 60),
('U685', 82),
('U685F', 80),
('U686M', 50),
('U686R', 53),
('U687M', 82),
('U687R', 86),
('U688J', 42),
('U688N', 42),
('U689J', 72),
('U689N', 72),
('UM689', 80),
('U690', 50),
('U691', 65),
('U692', 45),
('U693', 60),
('UM693', 60),
('U694', 44),
('U695', 62),
('UM695', 82),
('UG695', 62),
('U696', 58),
('U696S', 55),
('U697', 82),
('UM697', 100),
('U697S', 82),
('U698', 77),
('U698D', 77),
('U699', 123),
('U699D', 123),
('UM699', 143),
('U701', 80),
('UM701', 100),
('U702', 67),
('U702+1', 90),
('U703', 50),
('U704', 45),
('S704', 45),
('U705', 68),
('S705', 58),
('U706', 90),
('UM706', 110),
('S706', 80),
('U707', 57),
('U707+1', 70),
('U708', 43),
('U709', 85),
('U710', 49),
('U711', 65),
('U711F', 65),
('U712', 55),
('U713', 95),
('U714', 40),
('U715', 88),
('UM715', 88),
('UG715', 88),
('U716', 120),
('UM716', 120),
('UG716', 120),
('U717', 130),
('UM717', 130),
('UG717', 130),
('U718-5', 25),
('U718-20', 64),
('U718V', 110),
('U718M', 100),
('U718-70', 128),
('U718-90', 200),
('U718C', 222),
('U718S', 202),
('UM718', 236),
('UG718', 222),
('U719V', 60),
('UM719V', 80),
('U719T', 40),
('UM719T', 60),
('U719E', 50),
('UM719E', 50),
('U720', 70),
('U720D', 80),
('U721', 100),
('U722', 68),
('U723', 80),
('U724', 80),
('U725', 45),
('U726', 65),
('U727', 95),
('UM727', 105),
('U728', 40),
('U729', 60),
('U730', 80),
('UM730', 100),
('UG730', 80),
('U731', 35),
('U732', 55),
('U733', 80),
('U734', 50),
('U735', 90),
('U735+1', 110),
('U736', 47),
('U737', 57),
('U738', 90),
('U739', 48),
('U740', 100),
('U741', 75),
('U742', 35),
('U743', 55),
('U744', 45),
('U745', 85),
('U746R', 40),
('U746RB', 40),
('U746M', 35),
('U746MB', 35),
('U747', 50),
('U748', 50),
('U749', 70),
('U750', 100),
('U751', 38),
('U752', 68),
('U753', 40),
('U754', 70),
('U755', 30),
('U756', 50),
('U756+1m', 60),
('U756+1f', 80),
('UM756+1m', 70),
('UM756+1f', 100),
('U757', 48),
('S757', 48),
('U758f', 68),
('U758m', 90),
('UM758m', 110),
('UM758f', 98),
('S758', 68),
('U759', 60),
('U760', 110),
('U761', 42),
('U762', 52),
('U763', 72),
('U764', 50),
('U765', 80),
('U766', 100),
('U767', 25),
('U768', 75),
('UM768', 75),
('U769S', 55),
('U769G', 55),
('U770S', 70),
('U770G', 85),
('U771M', 40),
('U771R', 60),
('U772', 95),
('U773R', 95),
('U773', 95),
('UM773', 115),
('U774', 60),
('U774N', 60),
('U774+1', 80),
('UM774+1', 120),
('UG774+1', 80),
('U775', 65),
('UM775', 85),
('U776', 60),
('U777', 65),
('U778', 55),
('U778+1', 75),
('U779', 68),
('U780', 78),
('U780P', 78),
('U781', 60),
('U781+1', 90),
('U781+2', 120),
('U782', 45),
('U783', 55),
('U784', 75),
('U785', 70),
('U786', 70),
('U787', 70),
('U788', 70),
('UM788', 70),
('U789', 43),
('U790', 43),
('U791', 137),
('U792', 137);
insert into public.pokemon_forms (form_id, base_hp) values
('U791+792', 150),
('UM792', 157),
('U793', 109),
('U794', 107),
('U795', 71),
('U796', 83),
('UM796', 103),
('U797', 90),
('U798', 60),
('U799', 222),
('UG799', 250),
('U800', 97),
('UM800', 117),
('UU800', 117),
('U801', 80),
('UM801', 120),
('U802', 90),
('U803', 67),
('U804', 73),
('UM804', 93),
('U805', 60),
('U806', 53),
('U807', 100),
('U808', 46),
('U809', 135),
('U810', 50),
('U811', 70),
('U812', 100),
('UM812', 130),
('U813', 50),
('U814', 65),
('U815', 80),
('U816', 50),
('U817', 65),
('U818', 70),
('UM818', 70),
('U819', 70),
('U820', 120),
('U821', 38),
('U822', 68),
('U823', 98),
('U824', 25),
('U825', 50),
('U826', 60),
('UM826', 60),
('U827', 40),
('U828P', 70),
('U828T', 70),
('U829', 40),
('U830', 60),
('U830+1', 80),
('UM830+1', 80),
('U831', 42),
('U832', 72),
('U832+1', 88),
('U833', 50),
('U834', 90),
('U835m', 59),
('U835f', 59),
('U836m', 69),
('U836f', 69),
('U837', 30),
('U838', 80),
('U839', 110),
('U840', 40),
('U841', 70),
('U842', 110),
('UM842', 110),
('UG842', 110),
('U1011', 80),
('U1019', 106),
('UG841/842', 95),
('UG1019', 100),
('U843', 52),
('U844', 72),
('U845', 80),
('U846', 41),
('U847', 61),
('UM847', 81),
('U848', 40),
('U849', 75),
('UM849', 95),
('U850', 45),
('U851', 95),
('UM851', 95),
('U852', 50),
('U853', 80),
('U854m', 40),
('U854f', 40),
('U855m', 60),
('U855f', 70),
('U856m', 42),
('U856f', 42),
('U857m', 57),
('U857f', 57),
('U858m', 57),
('U858f', 57),
('U859N', 45),
('U859J', 45),
('U860N', 65),
('U860J', 65),
('U861N', 80),
('U861J', 80),
('U868', 44),
('U869', 65),
('U869+1', 85),
('U870', 65),
('U871', 48),
('U872', 30),
('U873', 70),
('U874', 110),
('U875', 75),
('UM875', 85),
('U876', 60),
('UM876', 80),
('U877J', 58),
('U877N', 58),
('U877+1J', 75),
('U877+1N', 75),
('U878', 70),
('U879', 120),
('U880', 90),
('UM880', 100),
('U881', 90),
('U882', 110),
('U883', 90),
('U884-1', 40),
('U884', 70),
('U1018', 90),
('U885', 28),
('U886', 68),
('U887', 88),
('UM887', 104),
('U888', 90),
('U889', 90),
('UG888/889', 110),
('U890', 140),
('U891', 60),
('U892F', 100),
('UG892F', 120),
('U892D', 100),
('UG892D', 120),
('U893', 100),
('U896', 100),
('U897', 100),
('U896+897', 120),
('U898', 100),
('UM898', 116),
('UMG898', 116),
('UG898', 100),
('UG898+', 132),
('U906', 40),
('U907', 61),
('U908', 76),
('UM908', 96),
('UG908', 76),
('U909', 60),
('U910', 80),
('U911', 100),
('UM911', 120),
('UG911', 100),
('U912', 55),
('U913', 70),
('U914', 85),
('U915', 50),
('U916m', 110),
('U916f', 120),
('U917', 35),
('U918', 70),
('U919', 33),
('U920H', 71),
('U920N', 60),
('UM920H', 71),
('U921', 45),
('U922', 60),
('U923', 70),
('U924J', 50),
('U924N', 45),
('U925J', 74),
('UM925J', 74),
('U925N', 70),
('U926', 37),
('U927', 57),
('U927+1', 80),
('UM927+1', 100),
('U928', 40),
('U929', 50),
('U930', 70),
('U931', 82),
('U931P', 82),
('U931F', 82),
('U931E', 82),
('U931+1', 100),
('U931+1P', 100),
('U931+1F', 100),
('U931+1E', 100),
('U932m', 55),
('U932f', 55),
('U933m', 60),
('U933f', 60);
insert into public.pokemon_forms (form_id, base_hp) values
('U934m', 100),
('U934f', 100),
('U935', 40),
('S935', 40),
('U936', 85),
('U936E', 75),
('U937', 75),
('U937T', 74),
('U937S', 75),
('UM936/937-megacarmadura', 90),
('UM936/937-megamalvalame', 90),
('UM936/937-megafeuvalier', 90),
('UM936/937-megaetinsecte', 90),
('UM936/937-megashinobscur', 90),
('UM936/937-megachevaliectre', 90),
('UG936/938-carmaduragigamax', 74),
('UG936/938-malvalamegigamax', 74),
('UG936/938-feuvaliergigamax', 74),
('UG936/938-etinsectegigamax', 74),
('UG936/938-shinobscurgigamax', 74),
('UG936/938-chevaliectregigamax', 74),
('U935+1&697', 100),
('U935+1&078', 80),
('U935+1&282', 100),
('S936', 85),
('SM936', 85),
('S937', 75),
('U938', 61),
('U939', 100),
('U940', 40),
('U941', 70),
('UM941', 90),
('U942', 60),
('U943', 80),
('UM943', 100),
('U944', 45),
('U945', 63),
('U945+1', 80),
('U946-1', 20),
('U946', 40),
('U947', 55),
('U948', 40),
('U949', 80),
('U950-1', 80),
('U950', 80),
('U951', 52),
('U952', 65),
('U953', 41),
('U954', 75),
('U955', 25),
('U956', 90),
('U957J', 50),
('U957N', 50),
('U958J', 65),
('U958N', 65),
('U959J', 85),
('U959N', 85),
('U960', 10),
('U961', 35),
('U962-1', 50),
('U962f', 70),
('U962m', 70),
('UM962f', 90),
('UM962m', 70),
('U963', 70),
('U964', 100),
('U965', 45),
('U966', 80),
('UM966', 100),
('UG966', 80),
('U966+1', 100),
('UM966+1', 120),
('U968', 75),
('U969', 43),
('U970', 80),
('U971J', 50),
('U971N', 50),
('U972J', 72),
('U972N', 72),
('UM972', 92),
('UG972', 72),
('U973', 82),
('U973+1', 95),
('U974R', 108),
('U974M', 108),
('U975G', 170),
('U975Tm', 170),
('U975Tf', 170),
('UM975Tf', 190),
('U976S', 80),
('U976', 90),
('U976+1', 110),
('U977', 150),
('U978', 68),
('U984', 115),
('U985', 115),
('U986', 111),
('U987', 55),
('U988', 85),
('U989', 85),
('U990', 90),
('U991', 56),
('U992', 154),
('U993', 94),
('U994', 80),
('U995', 100),
('U996', 65),
('U997', 90),
('U998', 115),
('UM998', 115),
('UG998', 115),
('U998G', 115),
('U999', 55),
('U999N', 45),
('U1000', 87),
('U1001', 85),
('U1002', 80),
('U1003', 155),
('U1004', 55),
('U1005', 105),
('U1006', 74),
('UM1006', 100),
('U967', 70),
('U967+1', 90),
('UM967+1', 100),
('UG967+1', 90),
('U1007', 100),
('U1008', 100),
('U1009', 100),
('U1010', 90),
('U1012', 40),
('U1013', 71),
('U1014J', 88),
('U1014N', 88),
('U1015J', 88),
('U1015N', 88),
('UM1015N', 108),
('U1016J', 88),
('U1016N', 88),
('U1017', 80),
('U1017D', 80),
('U1017G', 80),
('U1017P', 80),
('U1017V', 80),
('U1017S', 80),
('UM1017S', 80),
('UG1017S', 80),
('U1017+1025', 100),
('U1020', 105),
('UM1020', 122),
('U1021', 100),
('UM1021', 120),
('U1022', 90),
('U1023', 90),
('U1024', 95),
('UM1024', 160),
('UG1024', 95),
('U1025', 88),
('U9997', 40),
('U9998m', 60),
('U9999m', 85),
('U9998f', 80),
('U9999f', 95),
('S936F', 85),
('S937G', 85),
('S936D', 85),
('S937E', 85),
('S935+1&615', 100);
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('0001', '0002', 16, '{}', 'Nv16'),
('0002', '0003', 32, '{}', 'Nv32'),
('0004', '0005', 16, '{}', 'Nv16'),
('0005', '0006', 36, '{}', 'Nv36'),
('0007', '0008', 16, '{}', 'Nv16'),
('0008', '0009', 36, '{}', 'Nv36'),
('0010', '0011', 7, '{}', 'Nv7'),
('0011', '0012', 10, '{}', 'Nv10'),
('0013', '0014', 7, '{}', 'Nv7'),
('0014', '0015', 10, '{}', 'Nv10'),
('0016', '0017', 18, '{}', 'Nv18'),
('0017', '0018', 36, '{}', 'Nv36'),
('0019', '0020', 20, '{}', 'Nv20'),
('0019A', '0020A', 20, '{}', 'Nv20, nuit'),
('0021', '0022', 20, '{}', 'Nv20'),
('0023', '0024', 22, '{}', 'Nv22'),
('0025', '0026', null, array['Pierre Foudre'], 'Pierre Foudre'),
('0025', '0026A', null, array['Pierre Foudre'], 'Pierre Foudre à Alola'),
('0027', '0028', 22, '{}', 'Nv22'),
('0027A', '0028A', null, array['Pierre Glace'], 'Pierre Glace'),
('0029', '0030', 16, '{}', 'Nv16'),
('0030', '0031', null, array['Pierre Lune'], 'Pierre Lune'),
('0032', '0033', 16, '{}', 'Nv16'),
('0033', '0034', null, array['Pierre Lune'], 'Pierre Lune'),
('0035', '0036', null, array['Pierre Lune'], 'Pierre Lune'),
('0037', '0038', null, array['Pierre Feu'], 'Pierre Feu'),
('0037A', '0038A', null, array['Pierre Glace'], 'Pierre Glace'),
('0039', '0040', null, array['Pierre Lune'], 'Pierre Lune'),
('0041', '0042', 22, '{}', 'Nv22'),
('0042', '0169', null, '{}', 'Bonheur'),
('0043', '0044', 21, '{}', 'Nv21'),
('0044', '0045', null, array['Pierre Plante'], 'Pierre Plante'),
('0044', '0182', null, array['Pierre Soleil'], 'Pierre Soleil'),
('0046', '0047', 24, '{}', 'Nv24'),
('0048', '0049', 31, '{}', 'Nv31'),
('0050', '0051', 26, '{}', 'Nv26'),
('0050A', '0051A', 26, '{}', 'Nv26'),
('0052', '0053', 28, '{}', 'Nv28'),
('0052A', '0053A', null, '{}', 'Bonheur'),
('0054', '0055', 33, '{}', 'Nv33'),
('0056', '0057', 28, '{}', 'Nv28'),
('0057', '0979', null, '{}', 'Utiliser 20 fois la capacité Poing de Colère + gain de niveau'),
('0058', '0059', null, array['Pierre Feu'], 'Pierre Feu'),
('0058H', '0059H', null, array['Pierre Feu'], 'Pierre Feu'),
('0060', '0061', 25, '{}', 'Nv25'),
('0061', '0062', null, array['Pierre Eau'], 'Pierre Eau'),
('0061', '0186', null, '{}', 'Échange en tenant Roche Royale'),
('0063', '0064', 16, '{}', 'Nv16'),
('0064', '0065', null, '{}', 'Échange'),
('0066', '0067', 28, '{}', 'Nv28'),
('0067', '0068', null, '{}', 'Échange'),
('0069', '0070', 21, '{}', 'Nv21'),
('0070', '0071', null, array['Pierre Plante'], 'Pierre Plante'),
('0072', '0073', 30, '{}', 'Nv30'),
('0074', '0075', 25, '{}', 'Nv25'),
('0074A', '0075A', 25, '{}', 'Nv25'),
('0075', '0076', null, '{}', 'Échange'),
('0075A', '0076A', null, '{}', 'Échange'),
('0077', '0078', 40, '{}', 'Nv40'),
('0077Ga', '0078Ga', 40, '{}', 'Nv40'),
('0079', '0080', 37, '{}', 'Nv37'),
('0079', '0199', null, '{}', 'Échange en tenant Roche Royale'),
('0079Ga', '0080Ga', null, '{}', 'Bracelet Galanoa'),
('0079Ga', '0199Ga', null, '{}', 'Couronne Galanoa'),
('0081', '0082', 30, '{}', 'Nv30'),
('0082', '0462', null, '{}', 'Gain de niveau dans un champ magnétique spécial'),
('0084', '0085', 31, '{}', 'Nv31'),
('0086', '0087', 34, '{}', 'Nv34'),
('0088', '0089', 38, '{}', 'Nv38'),
('0088A', '0089A', 38, '{}', 'Nv38'),
('0090', '0091', null, array['Pierre Eau'], 'Pierre Eau'),
('0092', '0093', 25, '{}', 'Nv25'),
('0093', '0094', null, '{}', 'Échange'),
('0095', '0208', null, '{}', 'Échange en tenant Peau Métal'),
('0096', '0097', 26, '{}', 'Nv26'),
('0098', '0099', 28, '{}', 'Nv28'),
('0100', '0101', 30, '{}', 'Nv30'),
('0100H', '0101H', null, array['Pierre Plante'], 'Pierre Plante'),
('0102', '0103', null, array['Pierre Plante'], 'Pierre Plante'),
('0102', '0103A', null, array['Pierre Plante dans la région d''Alola'], 'Pierre Plante dans la région d''Alola'),
('0104', '0105', 28, '{}', 'Nv28'),
('0104', '0105A', 28, '{}', 'Nv28 de nuit à Alola'),
('0108', '0463', null, '{}', 'Monter d''un niveau en connaissant'),
('0109', '0110', 35, '{}', 'Nv35'),
('0109', '0110Ga', 35, '{}', 'Nv35 à Galar'),
('0111', '0112', 42, '{}', 'Nv42'),
('0112', '0464', null, '{}', 'Échange en tenant l''objet Protecteur'),
('0113', '0242', null, '{}', 'Bonheur'),
('0114', '0465', null, '{}', 'Connaître la capacité Pouvoir Antique + gagner un niveau'),
('0116', '0117', 32, '{}', 'Nv32'),
('0117', '0230', null, '{}', 'Échange en tenant l''objet Écaille Draco'),
('0118', '0119', 33, '{}', 'Nv33'),
('0120', '0121', null, array['Pierre Eau'], 'Pierre Eau'),
('0123', '0212', null, '{}', 'Échange en tenant Peau Métal'),
('0123', '0900', null, '{}', 'Obsidienne'),
('0125', '0466', null, '{}', 'Échange en tenant Électriseur'),
('0126', '0467', null, '{}', 'Échange en tenant Magmariseur'),
('0129', '0130', 20, '{}', 'Nv20'),
('0133', '0134', null, array['Pierre Eau'], 'Pierre Eau'),
('0133', '0135', null, array['Pierre Foudre'], 'Pierre Foudre'),
('0133', '0136', null, array['Pierre Feu'], 'Pierre Feu'),
('0133', '0196', null, '{}', 'Bonheur, de jour, aucune capacité Fée'),
('0133', '0197', null, '{}', 'Bonheur, de nuit, aucune capacité Fée'),
('0133', '0470', null, array['Pierre Plante'], 'Pierre Plante'),
('0133', '0471', null, array['Pierre Glace'], 'Pierre Glace'),
('0133', '0700', null, '{}', 'Bonheur, avec une capacité Fée (sauf DEPS)'),
('0137', '0233', null, '{}', 'Échange en tenant un Améliorator'),
('0138', '0139', 40, '{}', 'Nv40'),
('0140', '0141', 40, '{}', 'Nv40'),
('0147', '0148', 30, '{}', 'Nv30'),
('0148', '0149', 55, '{}', 'Nv55'),
('0152', '0153', 16, '{}', 'Nv16'),
('0153', '0154', 32, '{}', 'Nv32'),
('0155', '0156', 14, '{}', 'Nv14'),
('0156', '0157', 36, '{}', 'Nv36'),
('0156', '0157H', 36, '{}', 'Nv36 à Hisui'),
('0158', '0159', 18, '{}', 'Nv18'),
('0159', '0160', 30, '{}', 'Nv30'),
('0161', '0162', 15, '{}', 'Nv15'),
('0163', '0164', 20, '{}', 'Nv20'),
('0165', '0166', 18, '{}', 'Nv18'),
('0167', '0168', 22, '{}', 'Nv22'),
('0170', '0171', 27, '{}', 'Nv27'),
('0172', '0025', null, '{}', 'Bonheur'),
('0173', '0035', null, '{}', 'Bonheur'),
('0174', '0039', null, '{}', 'Bonheur'),
('0175', '0176', null, '{}', 'Bonheur'),
('0176', '0468', null, array['Pierre Éclat'], 'Pierre Éclat'),
('0177', '0178', 25, '{}', 'Nv25'),
('0179', '0180', 15, '{}', 'Nv15'),
('0180', '0181', 30, '{}', 'Nv30'),
('0183', '0184', 18, '{}', 'Nv18'),
('0187', '0188', 18, '{}', 'Nv18'),
('0188', '0189', 27, '{}', 'Nv27'),
('0190', '0424', null, '{}', 'Monter d''un niveau en connaissant la capacité Coup Double'),
('0191', '0192', null, array['Pierre Soleil'], 'Pierre Soleil'),
('0193', '0469', null, '{}', 'En apprenant la capacité Pouvoir Antique + passer un niveau'),
('0194', '0195', 20, '{}', 'Nv20'),
('0198', '0430', null, array['Pierre Nuit'], 'Pierre Nuit'),
('0200', '0429', null, array['Pierre Nuit'], 'Pierre Nuit'),
('0203', '0981', null, '{}', 'Connaître la capacité Double Laser + gagner un niveau'),
('0204', '0205', 31, '{}', 'Nv31'),
('0206', '0982', null, '{}', 'Connaître la capacité Hyperceuse + gagner un niveau'),
('0207', '0472', null, '{}', 'Gain d''un niveau de nuit en tenant un Croc Rasoir'),
('0209', '0210', 23, '{}', 'Nv23'),
('0215', '0461', null, '{}', 'Gain d''un niveau de nuit en tenant une Griffe Rasoir'),
('0216', '0217', 30, '{}', 'Nv30'),
('0217', '0901', null, array['Bloc de Tourbe lors d''une nuit de pleine lune'], 'Bloc de Tourbe lors d''une nuit de pleine lune'),
('0218', '0219', 38, '{}', 'Nv38'),
('0220', '0221', 33, '{}', 'Nv33'),
('0221', '0473', null, '{}', 'En connaissant l''attaque Pouvoir Antique + passer un niveau'),
('0223', '0224', 25, '{}', 'Nv25'),
('0228', '0229', 24, '{}', 'Nv24'),
('0231', '0232', 25, '{}', 'Nv25'),
('0233', '0474', null, '{}', 'Échange en tenant un CD Douteux'),
('0234', '0899', null, '{}', 'Utiliser 20 fois ou plus la capacité Sprint Bouclier sous Style Rapide'),
('0236', '0106', 20, '{}', 'Nv20'),
('0236', '0107', 20, '{}', 'Nv20'),
('0236', '0237', 20, '{}', 'Nv20'),
('0238', '0124', 30, '{}', 'Nv30'),
('0239', '0125', 30, '{}', 'Nv30'),
('0240', '0126', 30, '{}', 'Nv30'),
('0246', '0247', 30, '{}', 'Nv30'),
('0247', '0248', 55, '{}', 'Nv55'),
('0252', '0253', 16, '{}', 'Nv16'),
('0253', '0254', 36, '{}', 'Nv36'),
('0255', '0256', 16, '{}', 'Nv16'),
('0256', '0257', 36, '{}', 'Nv36'),
('0258', '0259', 16, '{}', 'Nv16'),
('0259', '0260', 36, '{}', 'Nv36'),
('0261', '0262', 18, '{}', 'Nv18'),
('0263', '0264', 20, '{}', 'Nv20'),
('0265', '0266', 7, '{}', 'Nv7, selon valeur interne personnelle'),
('0265', '0268', 7, '{}', 'Nv7, selon valeur interne personnelle'),
('0266', '0267', 10, '{}', 'Nv10'),
('0268', '0269', 10, '{}', 'Nv10'),
('0270', '0271', 14, '{}', 'Nv14'),
('0271', '0272', null, array['Pierre Eau'], 'Pierre Eau'),
('0273', '0274', 14, '{}', 'Nv14'),
('0274', '0275', null, array['Pierre Plante'], 'Pierre Plante'),
('0276', '0277', 22, '{}', 'Nv22'),
('0278', '0279', 25, '{}', 'Nv25'),
('0280', '0281', 20, '{}', 'Nv20'),
('0281', '0282', 30, '{}', 'Nv30'),
('0281', '0475', null, '{}', 'Mâle (♂)'),
('0283', '0284', 22, '{}', 'Nv22'),
('0285', '0286', 23, '{}', 'Nv23'),
('0287', '0288', 18, '{}', 'Nv18'),
('0288', '0289', 36, '{}', 'Nv36'),
('0290', '0291', 20, '{}', 'Nv20'),
('0290', '0292', 20, '{}', 'Nv20, emplacement libre et'),
('0293', '0294', 20, '{}', 'Nv20'),
('0294', '0295', 40, '{}', 'Nv40'),
('0296', '0297', 24, '{}', 'Nv24'),
('0298', '0183', null, '{}', 'Bonheur'),
('0299', '0476', null, '{}', 'Gain de niveau dans un champ magnétique spécial'),
('0300', '0301', null, array['Pierre Lune'], 'Pierre Lune'),
('0304', '0305', 32, '{}', 'Nv32'),
('0305', '0306', 42, '{}', 'Nv42'),
('0307', '0308', 37, '{}', 'Nv37');
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('0309', '0310', 26, '{}', 'Nv26'),
('0315', '0407', null, array['Pierre Éclat'], 'Pierre Éclat'),
('0316', '0317', 26, '{}', 'Nv26'),
('0318', '0319', 30, '{}', 'Nv30'),
('0320', '0321', 40, '{}', 'Nv40'),
('0322', '0323', 33, '{}', 'Nv33'),
('0325', '0326', 32, '{}', 'Nv32'),
('0328', '0329', 35, '{}', 'Nv35'),
('0329', '0330', 45, '{}', 'Nv45'),
('0331', '0332', 32, '{}', 'Nv32'),
('0333', '0334', 35, '{}', 'Nv35'),
('0339', '0340', 30, '{}', 'Nv30'),
('0341', '0342', 30, '{}', 'Nv30'),
('0343', '0344', 36, '{}', 'Nv36'),
('0345', '0346', 40, '{}', 'Nv40'),
('0347', '0348', 40, '{}', 'Nv40'),
('0349', '0350', null, '{}', 'Niveau de Beauté supérieur ou égal à 170 + gagner un niveau'),
('0353', '0354', 37, '{}', 'Nv37'),
('0355', '0356', 37, '{}', 'Nv37'),
('0356', '0477', null, '{}', 'Échange en tenant l''objet Tissu Fauche'),
('0360', '0202', 15, '{}', 'Nv15'),
('0361', '0362', 42, '{}', 'Nv42'),
('0361', '0478', null, '{}', 'Femelle (♀) + Pierre Aube'),
('0363', '0364', 32, '{}', 'Nv32'),
('0364', '0365', 44, '{}', 'Nv44'),
('0366', '0367', null, '{}', 'Échange en tenant une Dent Océan'),
('0366', '0368', null, '{}', 'Échange en tenant une Écaille Océan'),
('0371', '0372', 30, '{}', 'Nv30'),
('0372', '0373', 50, '{}', 'Nv50'),
('0374', '0375', 20, '{}', 'Nv20'),
('0375', '0376', 45, '{}', 'Nv45'),
('0387', '0388', 18, '{}', 'Nv18'),
('0388', '0389', 32, '{}', 'Nv32'),
('0390', '0391', 14, '{}', 'Nv14'),
('0391', '0392', 36, '{}', 'Nv36'),
('0393', '0394', 16, '{}', 'Nv16'),
('0394', '0395', 36, '{}', 'Nv36'),
('0396', '0397', 14, '{}', 'Nv14'),
('0397', '0398', 34, '{}', 'Nv34'),
('0399', '0400', 15, '{}', 'Nv15'),
('0401', '0402', 10, '{}', 'Nv10'),
('0403', '0404', 15, '{}', 'Nv15'),
('0404', '0405', 30, '{}', 'Nv30'),
('0406', '0315', null, '{}', 'Bonheur, Jour'),
('0408', '0409', 30, '{}', 'Nv30'),
('0410', '0411', 30, '{}', 'Nv30'),
('0412', '0413', 20, '{}', 'Si Femelle (♀), Niveau 20'),
('0412', '0414', 20, '{}', 'Si Mâle (♂), Niveau 20'),
('0415', '0416', 21, '{}', 'Si Femelle (♀), Niveau 21'),
('0418', '0419', 26, '{}', 'Nv26'),
('0420', '0421', 25, '{}', 'Nv25'),
('0422', '0423', 30, '{}', 'Nv30'),
('0425', '0426', 28, '{}', 'Nv28'),
('0427', '0428', null, '{}', 'Bonheur'),
('0431', '0432', 38, '{}', 'Nv38'),
('0433', '0358', null, '{}', 'Bonheur, Nuit'),
('0434', '0435', 34, '{}', 'Nv34'),
('0436', '0437', 33, '{}', 'Nv33'),
('0438', '0185', null, '{}', 'Connaître la capacité Copie + gagner un niveau'),
('0439', '0122', null, '{}', 'Connaître la capacité Copie + gagner un niveau'),
('0439', '0122Ga', null, '{}', 'Connaître la capacité Copie + gagner un niveau à Galar'),
('0440', '0113', null, '{}', 'Gain de niveau de jour en tenant une Pierre Ovale'),
('0443', '0444', 24, '{}', 'Nv24'),
('0444', '0445', 48, '{}', 'Nv48'),
('0446', '0143', null, '{}', 'Bonheur'),
('0447', '0448', null, '{}', 'Bonheur + gagne un niveau de jour'),
('0449', '0450', 34, '{}', 'Nv34'),
('0451', '0452', 40, '{}', 'Nv40'),
('0453', '0454', 37, '{}', 'Nv37'),
('0456', '0457', 31, '{}', 'Nv31'),
('0458', '0226', null, '{}', 'Gain de niveau avec Rémoraid dans l''équipe'),
('0459', '0460', 40, '{}', 'Nv40'),
('0495', '0496', 17, '{}', 'Nv17'),
('0496', '0497', 36, '{}', 'Nv36'),
('0498', '0499', 17, '{}', 'Nv17'),
('0499', '0500', 36, '{}', 'Nv36'),
('0501', '0502', 17, '{}', 'Nv17'),
('0502', '0503', 36, '{}', 'Nv36'),
('0502', '0503H', 36, '{}', 'Nv36 à Hisui'),
('0504', '0505', 20, '{}', 'Nv20'),
('0506', '0507', 16, '{}', 'Nv16'),
('0507', '0508', 32, '{}', 'Nv32'),
('0509', '0510', 20, '{}', 'Nv20'),
('0511', '0512', null, array['Pierre Plante'], 'Pierre Plante'),
('0513', '0514', null, array['Pierre Feu'], 'Pierre Feu'),
('0515', '0516', null, array['Pierre Eau'], 'Pierre Eau'),
('0517', '0518', null, array['Pierre Lune'], 'Pierre Lune'),
('0519', '0520', 21, '{}', 'Nv21'),
('0520', '0521', 32, '{}', 'Nv32'),
('0522', '0523', 27, '{}', 'Nv27'),
('0524', '0525', 25, '{}', 'Nv25'),
('0525', '0526', null, '{}', 'Échange'),
('0527', '0528', null, '{}', 'Bonheur'),
('0529', '0530', 31, '{}', 'Nv31'),
('0532', '0533', 25, '{}', 'Nv25'),
('0533', '0534', null, '{}', 'Échange'),
('0535', '0536', 25, '{}', 'Nv25'),
('0536', '0537', 36, '{}', 'Nv36'),
('0540', '0541', 20, '{}', 'Nv20'),
('0541', '0542', null, '{}', 'Bonheur'),
('0543', '0544', 22, '{}', 'Nv22'),
('0544', '0545', 30, '{}', 'Nv30'),
('0546', '0547', null, array['Pierre Soleil'], 'Pierre Soleil'),
('0548', '0549', null, array['Pierre Soleil'], 'Pierre Soleil'),
('0548', '0549H', null, array['Pierre Soleil'], 'Pierre Soleil à Hisui'),
('0550', '0902', null, '{}', 'Gain de niveau + avoir perdu 294 PV ou plus par contrecoup sans être mis K.O.'),
('0551', '0552', 29, '{}', 'Nv29'),
('0552', '0553', 40, '{}', 'Nv40'),
('0554', '0555', 35, '{}', 'Nv35'),
('0554Ga', '0555Ga', null, array['Pierre Glace'], 'Pierre Glace'),
('0557', '0558', 34, '{}', 'Nv34'),
('0559', '0560', 39, '{}', 'Nv39'),
('0562', '0563', 34, '{}', 'Nv34'),
('0564', '0565', 37, '{}', 'Nv37'),
('0566', '0567', 37, '{}', 'Nv37'),
('0568', '0569', 36, '{}', 'Nv36'),
('0570', '0571', 30, '{}', 'Nv30'),
('0570H', '0571H', 30, '{}', 'Nv30'),
('0572', '0573', null, array['Pierre Éclat'], 'Pierre Éclat'),
('0574', '0575', 32, '{}', 'Nv32'),
('0575', '0576', 41, '{}', 'Nv41'),
('0577', '0578', 32, '{}', 'Nv32'),
('0578', '0579', 41, '{}', 'Nv41'),
('0580', '0581', 35, '{}', 'Nv35'),
('0582', '0583', 35, '{}', 'Nv35'),
('0583', '0584', 47, '{}', 'Nv47'),
('0585', '0586', 34, '{}', 'Nv34'),
('0588', '0589', null, '{}', 'Échange avec Escargaume'),
('0590', '0591', 39, '{}', 'Nv39'),
('0592', '0593', 40, '{}', 'Nv40'),
('0595', '0596', 36, '{}', 'Nv36'),
('0597', '0598', 40, '{}', 'Nv40'),
('0599', '0600', 38, '{}', 'Nv38'),
('0600', '0601', 49, '{}', 'Nv49'),
('0602', '0603', 39, '{}', 'Nv39'),
('0603', '0604', null, array['Pierre Foudre'], 'Pierre Foudre'),
('0605', '0606', 42, '{}', 'Nv42'),
('0607', '0608', 41, '{}', 'Nv41'),
('0608', '0609', null, array['Pierre Nuit'], 'Pierre Nuit'),
('0610', '0611', 38, '{}', 'Nv38'),
('0611', '0612', 48, '{}', 'Nv48'),
('0613', '0614', 37, '{}', 'Nv37'),
('0616', '0617', null, '{}', 'Échange avec Carabing'),
('0619', '0620', 50, '{}', 'Nv50'),
('0622', '0623', 43, '{}', 'Nv43'),
('0624', '0625', 52, '{}', 'Nv52'),
('0625', '0983', null, '{}', 'Vaincre 3 Scalproie qui tiennent un Emblème du Général + gain de niveau'),
('0627', '0628', 54, '{}', 'Nv54'),
('0627', '0628H', 54, '{}', 'Nv54 à Hisui'),
('0629', '0630', 54, '{}', 'Nv54'),
('0633', '0634', 50, '{}', 'Nv50'),
('0634', '0635', 64, '{}', 'Nv64'),
('0636', '0637', 59, '{}', 'Nv59'),
('0650', '0651', 16, '{}', 'Nv16'),
('0651', '0652', 36, '{}', 'Nv36'),
('0653', '0654', 16, '{}', 'Nv16'),
('0654', '0655', 36, '{}', 'Nv36'),
('0656', '0657', 16, '{}', 'Nv16'),
('0657', '0658', 36, '{}', 'Nv36'),
('0659', '0660', 20, '{}', 'Nv20'),
('0661', '0662', 17, '{}', 'Nv17'),
('0662', '0663', 35, '{}', 'Nv35'),
('0664', '0665', 9, '{}', 'Nv9'),
('0665', '0666', 12, '{}', 'Nv12'),
('0667', '0668', 35, '{}', 'Nv35'),
('0669', '0670', 19, '{}', 'Nv19'),
('0670', '0671', null, array['Pierre Éclat'], 'Pierre Éclat'),
('0672', '0673', 32, '{}', 'Nv32'),
('0674', '0675', 32, '{}', 'Nv32, en ayant un Pokémon Ténèbres dans l''équipe'),
('0677', '0678', 25, '{}', 'Nv25'),
('0679', '0680', 35, '{}', 'Nv35'),
('0680', '0681', null, array['Pierre Nuit'], 'Pierre Nuit'),
('0682', '0683', null, '{}', 'Échange en tenant Sachet Senteur'),
('0684', '0685', null, '{}', 'Échange en tenant Chantibonbon'),
('0686', '0687', 30, '{}', 'Nv30, en retournant la console'),
('0688', '0689', 39, '{}', 'Nv39'),
('0690', '0691', 48, '{}', 'Nv48'),
('0692', '0693', 37, '{}', 'Nv37'),
('0694', '0695', null, array['Pierre Soleil'], 'Pierre Soleil'),
('0696', '0697', 39, '{}', 'Nv39 pendant la journée'),
('0698', '0699', 39, '{}', 'Nv39 pendant la nuit'),
('0704', '0705', 40, '{}', 'Nv40'),
('0704', '0705H', 40, '{}', 'Nv40 à Hisui'),
('0705', '0706', 50, '{}', 'Nv50, sous la pluie ou le brouillard'),
('0705H', '0706H', 50, '{}', 'Nv50, sous la pluie ou le brouillard'),
('0708', '0709', null, '{}', 'Échange'),
('0710', '0711', null, '{}', 'Échange'),
('0712', '0713', 37, '{}', 'Nv37'),
('0712', '0713H', 37, '{}', 'Nv37 à Hisui'),
('0714', '0715', 48, '{}', 'Nv48'),
('0722', '0723', 17, '{}', 'Nv17'),
('0723', '0724', 34, '{}', 'Nv34'),
('0723', '0724H', 36, '{}', 'Nv36 à Hisui'),
('0725', '0726', 17, '{}', 'Nv17'),
('0726', '0727', 34, '{}', 'Nv34'),
('0728', '0729', 17, '{}', 'Nv17'),
('0729', '0730', 34, '{}', 'Nv34'),
('0731', '0732', 14, '{}', 'Nv14'),
('0732', '0733', 28, '{}', 'Nv28'),
('0734', '0735', 20, '{}', 'Nv20, Jour');
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('0736', '0737', 20, '{}', 'Nv20'),
('0737', '0738', null, '{}', 'Gain de niveau dans un champ magnétique spécial'),
('0739', '0740', null, '{}', 'Gain de niveau, Mont Lanakila'),
('0742', '0743', 25, '{}', 'Nv25'),
('0744', '0745', null, '{}', 'Sans Tempo Perso'),
('0747', '0748', 38, '{}', 'Nv38'),
('0749', '0750', 30, '{}', 'Nv30'),
('0751', '0752', 22, '{}', 'Nv22'),
('0753', '0754', 34, '{}', 'Nv34 la journée'),
('0755', '0756', 24, '{}', 'Nv24'),
('0757', '0758', 33, '{}', 'Si Femelle (♀), Niveau 33'),
('0759', '0760', 27, '{}', 'Nv27'),
('0761', '0762', 18, '{}', 'Nv18'),
('0762', '0763', null, '{}', 'Monter d''un niveau en connaissant la capacité Écrasement'),
('0767', '0768', 30, '{}', 'Nv30'),
('0769', '0770', 42, '{}', 'Nv42'),
('0772', '0773', null, '{}', 'Bonheur max + gain de niveau'),
('0782', '0783', 35, '{}', 'Nv35'),
('0783', '0784', 45, '{}', 'Nv45'),
('0789', '0790', 43, '{}', 'Nv43'),
('0790', '0791', 53, '{}', 'Nv53'),
('0790', '0792', 53, '{}', 'Nv53'),
('0803', '0804', null, '{}', 'Connaître la capacité Draco-Choc + gagner un niveau'),
('0810', '0811', 16, '{}', 'Nv16'),
('0811', '0812', 35, '{}', 'Nv35'),
('0813', '0814', 16, '{}', 'Nv16'),
('0814', '0815', 35, '{}', 'Nv35'),
('0816', '0817', 16, '{}', 'Nv16'),
('0817', '0818', 35, '{}', 'Nv35'),
('0819', '0820', 24, '{}', 'Nv24'),
('0821', '0822', 18, '{}', 'Nv18'),
('0822', '0823', 38, '{}', 'Nv38'),
('0824', '0825', 10, '{}', 'Nv10'),
('0825', '0826', 30, '{}', 'Nv30'),
('0827', '0828', 18, '{}', 'Nv18'),
('0829', '0830', 20, '{}', 'Nv20'),
('0831', '0832', 24, '{}', 'Nv24'),
('0833', '0834', 22, '{}', 'Nv22'),
('0835', '0836', 25, '{}', 'Nv25'),
('0837', '0838', 18, '{}', 'Nv18'),
('0838', '0839', 34, '{}', 'Nv34'),
('0840', '0841', null, array['Pomme Acidulée'], 'Pomme Acidulée'),
('0840', '0842', null, array['Pomme Sucrée'], 'Pomme Sucrée'),
('0840', '1011', null, array['Pomme Nectar'], 'Pomme Nectar'),
('0843', '0844', 36, '{}', 'Nv36'),
('0846', '0847', 26, '{}', 'Nv26'),
('0848', '0849', 30, '{}', 'Nv30'),
('0850', '0851', 28, '{}', 'Nv28'),
('0852', '0853', null, '{}', 'Connaître la capacité Provoc + gagner un niveau'),
('0854', '0855', null, array['Théière Fêlée ou une Théière Ébréchée'], 'Théière Fêlée ou une Théière Ébréchée'),
('0856', '0857', 32, '{}', 'Nv32'),
('0857', '0858', 42, '{}', 'Nv42'),
('0859', '0860', 32, '{}', 'Nv32'),
('0860', '0861', 42, '{}', 'Nv42'),
('0263Ga', '0264Ga', 20, '{}', 'Nv20'),
('0264Ga', '0862', 35, '{}', 'Nv35, Nuit'),
('0052Ga', '0863', 28, '{}', 'Nv28'),
('0222Ga', '0864', 38, '{}', 'Nv38'),
('0083Ga', '0865', null, '{}', 'Infliger 3 coups critiques dans un même combat'),
('0122Ga', '0866', 42, '{}', 'Nv42'),
('0562Ga', '0867', null, '{}', 'Perdre 49 PV ou plus + aller sous un lieu spécifique'),
('0868', '0869', null, '{}', 'Objet en Sucre + tourner sur soi-même'),
('0872', '0873', null, '{}', 'Bonheur, Nuit'),
('0878', '0879', 34, '{}', 'Nv34'),
('0884', '1018', null, array['Métal Composite'], 'Métal Composite'),
('0885', '0886', 50, '{}', 'Nv50'),
('0886', '0887', 60, '{}', 'Nv60'),
('0891', '0892', null, '{}', 'Gravir la Tour des Ténèbres'),
('0215H', '0903', null, '{}', 'Gain d''un niveau de jour en tenant une Griffe Rasoir'),
('0211H', '0904', null, '{}', 'Utiliser 20 fois ou plus la capacité Multitoxik sous Style Puissant'),
('0906', '0907', 16, '{}', 'Nv16'),
('0907', '0908', 36, '{}', 'Nv36'),
('0909', '0910', 16, '{}', 'Nv16'),
('0910', '0911', 36, '{}', 'Nv36'),
('0912', '0913', 16, '{}', 'Nv16'),
('0913', '0914', 36, '{}', 'Nv36'),
('0915', '0916', 18, '{}', 'Nv18'),
('0917', '0918', 15, '{}', 'Nv15'),
('0919', '0920', 24, '{}', 'Nv24'),
('0921', '0922', 18, '{}', 'Nv18'),
('0922', '0923', null, '{}', 'Marcher 1000 pas avec la fonction En avant ! + gagner un niveau'),
('0924', '0925', 25, '{}', 'Nv25 avec gain de niveau en combat'),
('0926', '0927', 26, '{}', 'Nv26'),
('0928', '0929', 25, '{}', 'Nv25'),
('0929', '0930', 35, '{}', 'Nv35'),
('0932', '0933', 24, '{}', 'Nv24'),
('0933', '0934', 38, '{}', 'Nv38'),
('0935', '0936', null, array['Armure de la Fortune'], 'Armure de la Fortune'),
('0935', '0937', null, array['Armure de la Rancune'], 'Armure de la Rancune'),
('0938', '0939', null, array['Pierre Foudre'], 'Pierre Foudre'),
('0940', '0941', 25, '{}', 'Nv25'),
('0942', '0943', 30, '{}', 'Nv30'),
('0944', '0945', 28, '{}', 'Nv28'),
('0946', '0947', null, '{}', 'Marcher 1000 pas avec la fonction En avant ! + gagner un niveau'),
('0948', '0949', 30, '{}', 'Nv30'),
('0951', '0952', null, array['Pierre Feu'], 'Pierre Feu'),
('0953', '0954', null, '{}', 'Marcher 1000 pas avec la fonction En avant ! + gagner un niveau'),
('0955', '0956', 35, '{}', 'Nv35'),
('0957', '0958', 24, '{}', 'Nv24'),
('0958', '0959', 38, '{}', 'Nv38'),
('0960', '0961', 26, '{}', 'Nv26'),
('0963', '0964', 38, '{}', 'Nv38 en Club Union'),
('0965', '0966', 40, '{}', 'Nv40'),
('0969', '0970', 35, '{}', 'Nv35'),
('0971', '0972', 30, '{}', 'Nv30, Nuit'),
('0974', '0975', null, array['Pierre Glace'], 'Pierre Glace'),
('0194P', '0980', 20, '{}', 'Nv20'),
('0996', '0997', 35, '{}', 'Nv35'),
('0997', '0998', 54, '{}', 'Nv54'),
('0999', '1000', null, '{}', 'Collecter 999 Pièces de Mordudor + gagner un niveau'),
('1011', '1019', null, '{}', 'Connaître la capacité Cri Draconique + gagner un niveau'),
('U1', 'U2', 16, array['Pierre Plante'], 'Nv16, Pierre Plante'),
('U2', 'U3', 32, array['Pierre Plante'], 'Nv32, Pierre Plante'),
('U4', 'U5', 16, array['Écaille Draco'], 'Nv16, Écaille Draco'),
('U5', 'U6', 36, array['Écaille Draco'], 'Nv36, Écaille Draco'),
('U7', 'U8', 16, array['Pierre Lune'], 'Nv16, Pierre Lune'),
('U8', 'U9', 36, array['Pierre Lune', 'Sachet Senteur'], 'Nv36, Pierre Lune, Sachet Senteur'),
('U10', 'U11', 8, array['Joyau Insecte'], 'Nv8, Joyau Insecte'),
('U13', 'U14', 8, array['Peau Métal'], 'Nv8, Peau Métal'),
('U14', 'U15', 12, array['Peau Métal'], 'Nv12, Peau Métal'),
('U16', 'U17', 18, array['Pierre Aube', 'Pierre Foudre', 'Pierre Feu', 'Pierre Glace'], 'Nv18, Pierre Aube, Pierre Foudre, Pierre Feu, Pierre Glace'),
('U17', 'U18', 35, array['Pierre Aube'], 'Nv35, Pierre Aube'),
('U19', 'U20', 22, array['Pierre Nuit'], 'Nv22, Pierre Nuit'),
('U21', 'U22', 22, array['Pierre Aube'], 'Nv22, Pierre Aube'),
('U172', 'U25', 22, array['Pierre Foudre ou Pierre Nuit'], 'Nv22 ou K.O. par attaque super efficace, Pierre Foudre ou Pierre Nuit'),
('U25', 'U26', 45, array['Pierre Ovale'], 'Nv45, Pierre Ovale'),
('U25S', 'U26', null, array['Peau Métal'], 'Robotisé, Peau Métal'),
('U27', 'U28', 24, array['Roche Royale'], 'Nv24, Roche Royale'),
('U29', 'U30', 18, array['Pierre Éclat'], 'Nv18, Pierre Éclat'),
('U30', 'U31', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U32', 'U33', 18, array['Pierre Éclat'], 'Nv18, Pierre Éclat'),
('U33', 'U34', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U173', 'U35', 10, array['Joyau Psy', 'Pierre Éclat'], 'Nv10, Joyau Psy, Pierre Éclat'),
('U35', 'U36', 26, array['Joyau Psy', 'Pierre Éclat'], 'Nv26, Joyau Psy, Pierre Éclat'),
('U37', 'U38', 24, array['Pierre Nuit'], 'Nv24, Pierre Nuit'),
('U174', 'U39', 10, array['Pierre Aube'], 'Nv10, Pierre Aube'),
('U39', 'U40', 25, array['Pierre Aube'], 'Nv25, Pierre Aube'),
('U41', 'U42', 23, array['Pierre Nuit'], 'Nv23, Pierre Nuit'),
('U42', 'U169', 40, array['Pierre Aube'], 'Nv40, Pierre Aube'),
('U43', 'U44', 21, array['Pierre Eau ou Pierre Plante'], 'Nv21, Pierre Eau ou Pierre Plante'),
('U44', 'U45', 40, array['Pierre Eau', 'Pierre Plante'], 'Nv40, Pierre Eau, Pierre Plante'),
('U44', 'U182', 40, array['Pierre Eau', 'Pierre Plante'], 'Nv40, Pierre Eau, Pierre Plante'),
('U46', 'U47', 25, array['Peau Métal'], 'Nv25, Peau Métal'),
('U48', 'U49', 30, array['Joyau Insecte'], 'Nv30, Joyau Insecte'),
('U50', 'U51', 26, array['Pierre Plante'], 'Nv26, Pierre Plante'),
('U52m', 'U53m', 29, array['Pierre Ovale', 'Protecteur'], 'Nv29, Pierre Ovale, Protecteur'),
('U52f', 'U53f', 30, array['Joyau Psy', 'Pierre Lune'], 'Nv30, Joyau Psy, Pierre Lune'),
('U54', 'U55', 33, array['Pierre Eau'], 'Nv33, Pierre Eau'),
('U54L', 'U55', 35, array['Joyau Psy'], 'Nv35, Joyau Psy'),
('U56f', 'U57f', 30, array['Bloc de Tourbe'], 'Nv30, Bloc de Tourbe'),
('U56m', 'U57m', 31, array['Protecteur'], 'Nv31, Protecteur'),
('U58m', 'U59m', 32, array['Pierre Foudre'], 'Nv32, Pierre Foudre'),
('U58f', 'U59f', 32, array['Pierre Eau'], 'Nv32, Pierre Eau'),
('U58fG', 'U59fG', null, '{}', null),
('U60', 'U61', 25, array['Pierre Aube'], 'Nv25, Pierre Aube'),
('U61', 'U62', 36, array['Pierre Eau', 'Pierre Éclat'], 'Nv36, Pierre Eau, Pierre Éclat'),
('U61', 'U186', 36, array['Pierre Eau', 'Pierre Éclat'], 'Nv36, Pierre Eau, Pierre Éclat'),
('U63', 'U64', 18, array['Joyau Psy'], 'Nv18, Joyau Psy'),
('U64', 'U65', 36, array['Pierre Lune'], 'Nv36, Pierre Lune'),
('U66', 'U67', 28, array['Protecteur'], 'Nv28, Protecteur'),
('U67', 'U68', 36, array['Protecteur'], 'Nv36, Protecteur'),
('U69', 'U70', 21, array['Sachet Senteur'], 'Nv21, Sachet Senteur'),
('U70', 'U71', 32, array['Sachet Senteur'], 'Nv32, Sachet Senteur'),
('U72', 'U73', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U74', 'U75', 26, array['Peau Métal'], 'Nv26, Peau Métal'),
('U75', 'U76', 36, array['Roche Royale'], 'Nv36, Roche Royale'),
('U77', 'U78', 28, array['Pierre Plante'], 'Nv28, Pierre Plante, K.O. par attaque Feu'),
('U77S', 'U78S', 34, array['Pierre Nuit'], 'Nv34, Pierre Nuit'),
('U77R', 'U78R', 28, array['Pierre Eau'], 'Nv28, Pierre Eau'),
('U81', 'U82', 28, array['Roche Royale'], 'Nv28, Roche Royale'),
('U82', 'U462', 40, array['Pierre Foudre'], 'Nv40, Pierre Foudre'),
('U84', 'U85', 28, array['Pierre Glace'], 'Nv28, Pierre Glace'),
('U86m', 'U87m', 34, array['Pierre Lune'], 'Nv34, Pierre Lune'),
('U86f', 'U87f', 32, array['Pierre Glace'], 'Nv32, Pierre Glace'),
('U88', 'U89', 38, array['Roche Royale'], 'Nv38, Roche Royale'),
('U90R', 'U91R', 30, array['Pierre Éclat'], 'Nv30, Pierre Éclat'),
('U90M', 'U91', 28, array['Pierre Nuit'], 'Nv28, Pierre Nuit'),
('U92', 'U93', 27, array['Pierre Nuit'], 'Nv27, Pierre Nuit'),
('U92G', 'U93G', null, '{}', null),
('U92F', 'U93F', null, '{}', null),
('U92E', 'U93E', null, '{}', null),
('U93', 'U94', 38, array['Pierre Nuit'], 'Nv38, Pierre Nuit'),
('U93G', 'U94G', null, '{}', null),
('U93F', 'U94F', null, '{}', null),
('U93E', 'U94E', null, '{}', null),
('U95', 'U208', 30, array['Pierre Glace'], 'Nv30, Pierre Glace'),
('U96J', 'U97J', 26, array['Joyau Psy'], 'Nv26, Joyau Psy'),
('U96N', 'U97N', 26, array['Pierre Nuit'], 'Nv26, Pierre Nuit'),
('U98', 'U99', 26, array['Pierre Plante'], 'Nv26, Pierre Plante'),
('U100f', 'U101f', 30, array['Pierre Nuit'], 'Autodestruction Nv30, Pierre Nuit'),
('U100m', 'U101m', 30, array['Pierre Foudre'], 'Nv30, Pierre Foudre'),
('U102', 'U103', 20, array['Pierre Feu'], 'Nv20, Pierre Feu'),
('U104', 'U105', 28, array['Peau Métal', 'Pierre Nuit'], 'Nv28, Peau Métal, ou K.O. dans le Cimetierre Rance, Pierre Nuit'),
('U236', 'U106', 18, array['Protecteur'], 'Nv18, Protecteur'),
('U236', 'U107', 18, array['Protecteur'], 'Nv18, Protecteur'),
('U236', 'U237', 18, array['Protecteur'], 'Nv18, Protecteur'),
('U108', 'U463', 30, array['Sachet Senteur'], 'Nv30, Sachet Senteur'),
('U108F', 'U463F', null, '{}', null),
('U109', 'U110', 34, array['Roche Royale'], 'Nv34, Roche Royale'),
('U111', 'U112', 38, array['Roche Royale', 'Peau Métal'], 'Nv38, Roche Royale, Peau Métal, OHKO');
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('U111S', 'U112S', 38, array['Pierre Nuit'], 'Nv38, Pierre Nuit'),
('U112', 'U464', 50, array['Roche Royale'], 'Nv50, Roche Royale'),
('U112M', 'U464M', 50, array['Peau Métal'], 'Nv50, Peau Métal'),
('U112S', 'U464S', 50, array['Pierre Feu'], 'Nv50, Pierre Feu'),
('U440', 'U113', 12, array['Pierre Éclat'], 'Nv12, Pierre Éclat'),
('U113', 'U242', 32, array['Pierre Éclat'], 'Nv32, Pierre Éclat'),
('U114V', 'U465V', 30, array['Pierre Eau'], 'Nv30, Pierre Eau'),
('U114R', 'U465R', 31, array['Pierre Plante'], 'Nv31, Pierre Plante'),
('U116', 'U117', 28, array['Pierre Plante'], 'Nv28, Pierre Plante'),
('U117', 'U230', 40, array['Pierre Plante'], 'Nv40, Pierre Plante'),
('U118', 'U119', 30, array['Pierre Nuit'], 'Nv30, Pierre Nuit'),
('U120', 'U121', 25, array['Pierre Aube'], 'Nv25, Pierre Aube'),
('U122f', 'U866f', 42, array['Pierre Nuit'], 'Nv42, Pierre Nuit'),
('U122m', 'U866m', 42, array['Pierre Nuit'], 'Nv42, Pierre Nuit'),
('U123', 'U212', 36, array['Écaille Draco', 'Roche Royale'], 'Nv36, Écaille Draco, Roche Royale'),
('U123', 'U900', 36, array['Écaille Draco', 'Roche Royale'], 'Nv36, Écaille Draco, Roche Royale'),
('U238', 'U124', 16, array['Pierre Lune'], 'Nv16, Pierre Lune'),
('U239', 'U125', 18, array['Pierre Feu'], 'Nv18, Pierre Feu'),
('U125', 'U466', 42, array['Pierre Feu'], 'Nv42, Pierre Feu'),
('U240', 'U126', 18, array['Sachet Senteur'], 'Nv18, Sachet Senteur'),
('U126', 'U467', 42, array['Sachet Senteur'], 'Nv42, Sachet Senteur'),
('U129Rm', 'U130Rm', 30, array['Écaille Draco'], 'Nv30, Écaille Draco'),
('U129Rf', 'U130Rf', 30, array['Écaille Draco'], 'Nv30, Écaille Draco'),
('U129M', 'U130M', 30, array['Pierre Nuit'], 'Nv30, Pierre Nuit'),
('U133J', 'U134', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U135', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U136', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U196', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U197', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U470', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U471', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133J', 'U700', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U134', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U135', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U136', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U196', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U197', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U470', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U471', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U133N', 'U700', null, array['Pierre Eau', 'Pierre Foudre', 'Pierre Feu', 'Joyau Psy', 'Sachet Senteur', 'Pierre Plante', 'Pierre Glace', 'Pierre Éclat'], 'Pierre Eau, Pierre Foudre, Pierre Feu, Joyau Psy, Sachet Senteur, Pierre Plante, Pierre Glace, Pierre Éclat'),
('U137', 'U233', 20, array['Pierre Nuit'], 'Nv20, Pierre Nuit'),
('U233', 'U474', 32, array['Roche Royale'], 'Nv32, Roche Royale'),
('U138', 'U139', 28, array['Pierre Eau'], 'Nv28, Pierre Eau'),
('U140', 'U141', 32, array['Pierre Nuit'], 'Nv32, Pierre Nuit'),
('U446', 'U143', 28, array['Protecteur'], 'Nv28, Protecteur'),
('U147', 'U148', 30, array['Pierre Aube'], 'Nv30, Pierre Aube'),
('U148', 'U149', 55, array['Écaille Draco'], 'Nv55, Écaille Draco'),
('U152', 'U153', 16, array['Pierre Plante'], 'Nv16, Pierre Plante'),
('U153', 'U154', 32, array['Pierre Feu'], 'Nv32, Pierre Feu'),
('U155f', 'U156f', 14, array['Pierre Éclat'], 'Nv14, Pierre Éclat'),
('U155m', 'U156m', 14, array['Pierre Glace'], 'Nv14, Pierre Glace'),
('U156f', 'U157f', 34, array['Pierre Éclat'], 'Nv34, Pierre Éclat'),
('U156m', 'U157m', 34, array['Pierre Glace'], 'Nv34, Pierre Glace'),
('U158', 'U159', 18, array['Pierre Eau'], 'Nv18, Pierre Eau'),
('U159', 'U160', 32, array['Écaille Draco'], 'Nv32, Écaille Draco'),
('U161', 'U162', 16, array['Pierre Glace'], 'Nv16, Pierre Glace'),
('U163', 'U164', 22, array['Pierre Aube'], 'Nv22, Pierre Aube'),
('U165', 'U166', 16, array['Joyau Insecte'], 'Nv16, Joyau Insecte'),
('U167', 'U168', 26, array['Pierre Nuit'], 'Nv26, Pierre Nuit'),
('U170R', 'U171R', 27, array['Pierre Eau'], 'Nv27, Pierre Eau'),
('U170M', 'U171M', 29, array['Pierre Nuit'], 'Nv29, Pierre Nuit'),
('U176f', 'U468f', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U176m', 'U468m', 40, array['Écaille Draco'], 'Nv40, Écaille Draco'),
('U177m', 'U178m', 25, array['Pierre Aube'], 'Nv25, Pierre Aube'),
('U177f', 'U178f', 25, array['Pierre Aube'], 'Nv25, Pierre Aube'),
('U179m', 'U180m', 16, array['Pierre Lune'], 'Nv16, Pierre Lune'),
('U179f', 'U180f', 15, array['Joyau Psy'], 'Nv15, Joyau Psy'),
('U180m', 'U181m', 30, array['Pierre Lune'], 'Nv30, Pierre Lune'),
('U180f', 'U181f', 32, array['Joyau Psy'], 'Nv32, Joyau Psy'),
('U298m', 'U183m', 10, array['Bloc de Tourbe'], 'Nv10, Bloc de Tourbe'),
('U298f', 'U183f', 10, array['Pierre Éclat'], 'Nv10, Pierre Éclat'),
('U183m', 'U184m', 28, array['Roche Royale'], 'Nv28, Roche Royale'),
('U183mS', 'U184mS', null, '{}', null),
('U183f', 'U184f', 30, array['Pierre Éclat'], 'Nv30, Pierre Éclat'),
('U438', 'U185', 18, array['Peau Métal'], 'Nv18, Peau Métal'),
('U187', 'U188', 18, array['Pierre Plante'], 'Nv18, Pierre Plante'),
('U188', 'U189', 27, array['Pierre Éclat'], 'Nv27, Pierre Éclat'),
('U190', 'U424', 28, array['Pierre Nuit'], 'Nv28, Pierre Nuit'),
('U191f', 'U192f', 16, array['Pierre Plante'], 'Nv16, Pierre Plante'),
('U191m', 'U192m', 16, array['Pierre Plante'], 'Nv16, Pierre Plante'),
('U193', 'U469', 32, array['Écaille Draco'], 'Nv32, Écaille Draco'),
('U194', 'U195', 30, array['Pierre Éclat'], 'Nv30, Pierre Éclat'),
('U198', 'U430', 32, array['Pierre Aube'], 'Nv32, Pierre Aube'),
('U200J', 'U429J', 24, array['Pierre Nuit'], 'Nv24, Pierre Nuit'),
('U200Nm', 'U429Nm', 24, array['Pierre Nuit'], 'Nv24, Pierre Nuit'),
('U200Nf', 'U429Nf', 24, array['Pierre Nuit'], 'Nv24, Pierre Nuit'),
('U360', 'U202', 15, array['Pierre Nuit'], 'Nv15, Pierre Nuit'),
('U204', 'U205', 28, array['Pierre Eau', 'Roche Royale'], 'Nv28, Pierre Eau, Roche Royale'),
('U207', 'U472', 33, array['Pierre Aube'], 'Nv33, Pierre Aube'),
('U207R', 'U472R', 33, array['Pierre Aube'], 'Nv33, Pierre Aube'),
('U209', 'U210', 23, array['Peau Métal'], 'Nv23, Peau Métal'),
('U211', 'U904', 30, array['Sachet Senteur'], 'Nv30, Sachet Senteur'),
('U215', 'U461', 25, array['Pierre Plante'], 'Nv25, Pierre Plante'),
('U215F', 'U461F', null, '{}', null),
('U216', 'U217', 28, array['Pierre Nuit'], 'Nv28, Pierre Nuit'),
('U216N', 'U217N', 28, array['Joyau Psy'], 'Nv28, Joyau Psy'),
('U217', 'U901', 38, array['Bloc de Tourbe'], 'Nv38, Bloc de Tourbe'),
('U217N', 'U901N', 38, array['Joyau Psy'], 'Nv38, Joyau Psy'),
('U218', 'U219', 34, array['Pierre Glace'], 'Nv34, Pierre Glace'),
('U218G', 'U219G', null, '{}', null),
('U218P', 'U219P', null, '{}', null),
('U220', 'U221', 28, array['Bloc de Tourbe'], 'Nv28, Bloc de Tourbe'),
('U221', 'U473', 40, array['Pierre Plante'], 'Nv40, Pierre Plante'),
('U223', 'U224', 25, array['Pierre Lune'], 'Nv25, Pierre Lune'),
('U458', 'U226', 12, array['Pierre Aube'], 'Nv12, Pierre Aube'),
('U228', 'U229', 25, array['Pierre Nuit'], 'Nv25, Pierre Nuit'),
('U231', 'U232', 25, array['Pierre Eau'], 'Nv25, Pierre Eau'),
('U234', 'U899', 30, array['Pierre Éclat'], 'Nv30, Pierre Éclat'),
('U246', 'U247', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U247', 'U248', 55, array['Pierre Nuit'], 'Nv55, Pierre Nuit'),
('U252', 'U253', 16, array['Peau Métal'], 'Nv16, Peau Métal'),
('U253', 'U254', 36, array['Écaille Draco'], 'Nv36, Écaille Draco'),
('U255', 'U256', 16, array['Écaille Draco'], 'Nv16, Écaille Draco'),
('U256', 'U257', 36, array['Pierre Feu'], 'Nv36, Pierre Feu'),
('U258', 'U259', 16, array['Bloc de Tourbe'], 'Nv16, Bloc de Tourbe'),
('U259', 'U260', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U261', 'U262', 18, array['Bloc de Tourbe'], 'Nv18, Bloc de Tourbe'),
('U263f', 'U264f', 20, array['Pierre Ovale'], 'Nv20, Pierre Ovale'),
('U263fP', 'U264fP', 20, array['Pierre Ovale'], 'Nv20, Pierre Ovale'),
('U263m', 'U264m', 20, array['Pierre Glace'], 'Nv20, Pierre Glace'),
('U264f', 'U862', null, '{}', null),
('U264fP', 'U862', null, '{}', null),
('U264m', 'U862', 40, array['Pierre Glace'], 'Nv40, Pierre Glace'),
('U265', 'U266', 7, array['Joyau Insecte'], 'Nv7, Joyau Insecte'),
('U265', 'U268', 7, array['Joyau Insecte'], 'Nv7, Joyau Insecte'),
('U266', 'U267', 10, array['Joyau Psy'], 'Nv10, Joyau Psy'),
('U268', 'U269', 10, array['Pierre Nuit'], 'Nv10, Pierre Nuit'),
('U270', 'U271', 15, array['Pierre Nuit'], 'Nv15, Pierre Nuit'),
('U273f', 'U274f', 15, array['Pierre Feu'], 'Nv15, Pierre Feu'),
('U273m', 'U274m', 15, array['Pierre Lune'], 'Nv15, Pierre Lune'),
('U274f', 'U275f', 30, array['Pierre Plante'], 'Nv30, Pierre Plante'),
('U274m', 'U275m', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U276', 'U277', 24, array['Pierre Foudre'], 'Nv24, Pierre Foudre'),
('U278', 'U279', 25, array['Pierre Aube'], 'Nv25, Pierre Aube'),
('U280C', 'U281C', 20, array['Pierre Éclat'], 'Nv20, Pierre Éclat'),
('U280T', 'U281T', 20, array['Pierre Lune'], 'Nv20, Pierre Lune'),
('U281C', 'U282C', 30, array['Protecteur', 'Pierre Ovale'], 'Nv30, Protecteur, Pierre Ovale'),
('U281C', 'U475C', 30, array['Protecteur', 'Pierre Ovale'], 'Nv30, Protecteur, Pierre Ovale'),
('U281T', 'U282T', 30, array['Pierre Éclat', 'Peau Métal'], 'Nv30, Pierre Éclat, Peau Métal'),
('U283', 'U284', 22, array['Joyau Insecte'], 'Nv22, Joyau Insecte'),
('U285', 'U286', 24, array['Pierre Nuit'], 'Nv24, Pierre Nuit'),
('U287', 'U288', 28, array['Pierre Ovale'], 'Nv28, Pierre Ovale'),
('U288', 'U289', 50, array['Protecteur'], 'Nv50, Protecteur'),
('U290', 'U291', 22, array['Joyau Insecte'], 'Nv22, Joyau Insecte'),
('U290', 'U292', 22, array['Joyau Insecte'], 'Nv22, Joyau Insecte'),
('U293', 'U294', 20, array['Peau Métal'], 'Nv20, Peau Métal'),
('U294', 'U295', 40, array['Pierre Foudre'], 'Nv40, Pierre Foudre'),
('U296', 'U297', 24, array['Protecteur'], 'Nv24, Protecteur'),
('U299', 'U476', 30, array['Pierre Plante'], 'Nv30, Pierre Plante'),
('U300', 'U301', 24, array['Joyau Psy'], 'Nv24, Joyau Psy'),
('U304', 'U305', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U305', 'U306', 44, array['Peau Métal'], 'Nv44, Peau Métal'),
('U307', 'U308', 36, array['Protecteur'], 'Nv36, Protecteur'),
('U309', 'U310', 26, array['Pierre Nuit'], 'Nv26, Pierre Nuit'),
('U406', 'U315', 18, array['Pierre Feu'], 'Nv18, Pierre Feu'),
('U315', 'U407', 32, array['Peau Métal'], 'Nv32, Peau Métal'),
('U316', 'U317', 26, array['Pierre Éclat'], 'Nv26, Pierre Éclat'),
('U316G', 'U317G', null, '{}', null),
('U318', 'U319', 30, array['Pierre Nuit'], 'Nv30, Pierre Nuit'),
('U320', 'U321', 34, array['Pierre Lune'], 'Nv34, Pierre Lune'),
('U322', 'U323', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U325', 'U326', 30, array['Pierre Feu'], 'Nv30, Pierre Feu'),
('U328', 'U329', 35, array['Écaille Draco'], 'Nv35, Écaille Draco'),
('U328K', 'U329K', 35, array['Écaille Draco'], 'Nv35, Écaille Draco'),
('U329', 'U330', 45, array['Écaille Draco'], 'Nv45, Écaille Draco'),
('U329K', 'U330K', 45, array['Écaille Draco'], 'Nv45, Écaille Draco'),
('U331', 'U332', 28, array['Pierre Nuit'], 'Nv28, Pierre Nuit'),
('U333', 'U334', 35, array['Écaille Draco'], 'Nv35, Écaille Draco'),
('U333E', 'U334E', null, '{}', null),
('U339', 'U340', 24, array['Pierre Feu'], 'Nv24, Pierre Feu'),
('U341', 'U342', 30, array['Pierre Lune'], 'Nv30, Pierre Lune'),
('U343', 'U344', 36, array['Joyau Psy'], 'Nv36, Joyau Psy'),
('U345', 'U346', 38, array['Pierre Plante'], 'Nv38, Pierre Plante'),
('U347', 'U348', 38, array['Joyau Insecte'], 'Nv38, Joyau Insecte'),
('U349R', 'U350R', 30, array['Pierre Eau'], 'Nv30, Pierre Eau'),
('U349M', 'U350M', 30, array['Pierre Nuit'], 'Nv30, Pierre Nuit'),
('U353', 'U354', 38, array['Pierre Nuit'], 'Nv38, Pierre Nuit'),
('U355', 'U356', 36, array['Pierre Feu'], 'Nv36, Pierre Feu'),
('U356', 'U477', 45, array['Pierre Nuit'], 'Nv45, Pierre Nuit'),
('U433', 'U358', 14, array['Pierre Glace'], 'Nv14, Pierre Glace'),
('U361', 'U362', 40, array['Pierre Lune', 'Pierre Éclat'], 'Nv40, Pierre Lune, Pierre Éclat'),
('U361', 'U478', 40, array['Pierre Lune', 'Pierre Éclat'], 'Nv40, Pierre Lune, Pierre Éclat'),
('U363m', 'U364m', 30, array['Protecteur'], 'Nv30, Protecteur'),
('U363f', 'U364f', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U364m', 'U365m', 42, array['Protecteur'], 'Nv42, Protecteur'),
('U364f', 'U365f', 42, array['Roche Royale'], 'Nv42, Roche Royale'),
('U366', 'U367', 26, array['Roche Royale', 'Pierre Plante'], 'Nv26, Roche Royale, Pierre Plante'),
('U366', 'U368', 26, array['Roche Royale', 'Pierre Plante'], 'Nv26, Roche Royale, Pierre Plante'),
('U371', 'U372', 30, array['Sachet Senteur'], 'Nv30, Sachet Senteur'),
('U372', 'U373', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U374', 'U375', 25, array['Roche Royale'], 'Nv25, Roche Royale'),
('U375', 'U376', 45, array['Roche Royale'], 'Nv45, Roche Royale'),
('U387', 'U388', 18, array['Pierre Glace'], 'Nv18, Pierre Glace'),
('U388', 'U389', 32, array['Pierre Plante'], 'Nv32, Pierre Plante'),
('U390', 'U391', 14, array['Pierre Foudre'], 'Nv14, Pierre Foudre'),
('U391', 'U392', 36, array['Pierre Aube'], 'Nv36, Pierre Aube'),
('U393', 'U394', 16, array['Pierre Eau'], 'Nv16, Pierre Eau'),
('U394', 'U395', 34, array['Pierre Glace'], 'Nv34, Pierre Glace'),
('U396', 'U397', 16, array['Roche Royale'], 'Nv16, Roche Royale'),
('U397', 'U398', 36, array['Pierre Feu'], 'Nv36, Pierre Feu');
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('U399', 'U400', 14, array['Pierre Plante'], 'Nv14, Pierre Plante'),
('U401', 'U402', 12, array['Joyau Insecte'], 'Nv12, Joyau Insecte'),
('U403', 'U404', 15, array['Pierre Glace'], 'Nv15, Pierre Glace'),
('U404', 'U405', 30, array['Pierre Glace'], 'Nv30, Pierre Glace'),
('U408', 'U409', 30, array['Sachet Senteur'], 'Nv30, Sachet Senteur'),
('U408S', 'U409S', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U410', 'U411', 30, array['Pierre Glace'], 'Nv30, Pierre Glace'),
('U412', 'U413', 20, array['Pierre Glace', 'Joyau Insecte'], 'Nv20, Pierre Glace, Joyau Insecte'),
('U412', 'U414', 20, array['Pierre Glace', 'Joyau Insecte'], 'Nv20, Pierre Glace, Joyau Insecte'),
('U415', 'U416', 20, array['Joyau Insecte', 'Pierre Feu'], 'Nv20, Joyau Insecte, Pierre Feu'),
('U418', 'U419', 26, array['Pierre Eau'], 'Nv26, Pierre Eau'),
('U420', 'U421', 25, array['Pierre Plante'], 'Nv25, Pierre Plante'),
('U422S', 'U423S', 30, array['Pierre Plante'], 'Nv30, Pierre Plante'),
('U422N', 'U423N', 30, array['Écaille Draco'], 'Nv30, Écaille Draco'),
('U425', 'U426', 28, array['Pierre Aube'], 'Nv28, Pierre Aube'),
('U427', 'U428', 26, array['Joyau Psy'], 'Nv26, Joyau Psy'),
('U427S', 'U428S', null, '{}', null),
('U431', 'U432', 38, array['Pierre Feu'], 'Nv38, Pierre Feu'),
('U436', 'U437', 33, array['Peau Métal'], 'Nv33, Peau Métal'),
('U443R', 'U444R', 25, array['Pierre Nuit'], 'Nv25, Pierre Nuit'),
('U443M', 'U444M', 25, array['Pierre Eau'], 'Nv25, Pierre Eau'),
('U444R', 'U445R', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U444M', 'U445M', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U447', 'U448', 28, array['Protecteur'], 'Nv28, Protecteur'),
('U449m', 'U450m', 34, array['Peau Métal'], 'Nv34, Peau Métal'),
('U449f', 'U450f', 34, array['Pierre Eau'], 'Nv34, Pierre Eau'),
('U451', 'U452', 30, array['Bloc de Tourbe'], 'Nv30, Bloc de Tourbe'),
('U453', 'U454', 35, array['Joyau Psy'], 'Nv35, Joyau Psy'),
('U456', 'U457', 30, array['Pierre Eau'], 'Nv30, Pierre Eau'),
('U459', 'U460', 35, array['Pierre Plante'], 'Nv35, Pierre Plante'),
('U495', 'U496', 17, array['Pierre Plante'], 'Nv17, Pierre Plante'),
('U496', 'U497', 36, array['Pierre Foudre'], 'Nv36, Pierre Foudre'),
('U498', 'U499', 17, array['Bloc de Tourbe'], 'Nv17, Bloc de Tourbe'),
('U499', 'U500', 36, array['Pierre Feu'], 'Nv36, Pierre Feu'),
('U501', 'U502', 17, array['Pierre Nuit'], 'Nv17, Pierre Nuit'),
('U502', 'U503', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U504', 'U505', 20, array['Pierre Lune'], 'Nv20, Pierre Lune'),
('U506', 'U507', 16, array['Pierre Lune'], 'Nv16, Pierre Lune'),
('U507', 'U508', 34, array['Pierre Lune'], 'Nv34, Pierre Lune'),
('U509', 'U510', 20, array['Pierre Lune'], 'Nv20, Pierre Lune'),
('U511', 'U512', 26, array['Roche Royale'], 'Nv26, Roche Royale'),
('U513', 'U514', 26, array['Pierre Foudre'], 'Nv26, Pierre Foudre'),
('U515', 'U516', 26, array['Joyau Psy'], 'Nv26, Joyau Psy'),
('U517', 'U518', 24, array['Pierre Eau'], 'Nv24, Pierre Eau'),
('U519', 'U520', 21, array['Pierre Aube'], 'Nv21, Pierre Aube'),
('U520', 'U521', 34, array['Pierre Glace'], 'Nv34, Pierre Glace'),
('U522', 'U523', 24, array['Pierre Eau'], 'Nv24, Pierre Eau'),
('U524', 'U525', 24, array['Roche Royale'], 'Nv24, Roche Royale'),
('U525', 'U526', 40, array['Pierre Foudre'], 'Nv40, Pierre Foudre'),
('U527', 'U528', 22, array['Pierre Lune'], 'Nv22, Pierre Lune'),
('U529', 'U530', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U532', 'U533', 22, array['Protecteur'], 'Nv22, Protecteur'),
('U533', 'U534', 40, array['Pierre Plante'], 'Nv40, Pierre Plante'),
('U535', 'U536', 24, array['Pierre Plante'], 'Nv24, Pierre Plante'),
('U535F', 'U536F', null, '{}', null),
('U536', 'U537', 36, array['Pierre Eau'], 'Nv36, Pierre Eau'),
('U536F', 'U537F', null, '{}', null),
('U540P', 'U541P', 20, array['Pierre Plante'], 'Nv20, Pierre Plante'),
('U540E', 'U541E', 20, array['Joyau Insecte'], 'Nv20, Joyau Insecte'),
('U540A', 'U541A', 20, array['Joyau Insecte'], 'Nv20, Joyau Insecte'),
('U540H', 'U541H', 20, array['Joyau Insecte'], 'Nv20, Joyau Insecte'),
('U541P', 'U542P', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U541E', 'U542E', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U541A', 'U542A', 40, array['Pierre Plante'], 'Nv40, Pierre Plante'),
('U541H', 'U542H', 40, array['Pierre Glace'], 'Nv40, Pierre Glace'),
('U543', 'U544', 24, array['Peau Métal'], 'Nv24, Peau Métal'),
('U544', 'U545', 34, array['Peau Métal'], 'Nv34, Peau Métal'),
('U546', 'U547', 26, array['Pierre Glace'], 'Nv26, Pierre Glace'),
('U548', 'U549', 28, array['Pierre Plante'], 'Nv28, Pierre Plante'),
('U550', 'U902', 38, array['Pierre Glace'], 'Nv38, Pierre Glace'),
('U551', 'U552', 29, array['Pierre Eau'], 'Nv29, Pierre Eau'),
('U552', 'U553', 42, array['Pierre Lune'], 'Nv42, Pierre Lune'),
('U554', 'U555', 34, array['Roche Royale'], 'Nv34, Roche Royale'),
('U557', 'U558', 34, array['Pierre Eau'], 'Nv34, Pierre Eau'),
('U559', 'U560', 38, array['Pierre Glace'], 'Nv38, Pierre Glace'),
('U562', 'U563', 36, array['Peau Métal'], 'Nv36, Peau Métal'),
('U564', 'U565', 36, array['Pierre Eau'], 'Nv36, Pierre Eau'),
('U566', 'U567', 38, array['Pierre Nuit'], 'Nv38, Pierre Nuit'),
('U568', 'U569', 36, array['Pierre Glace'], 'Nv36, Pierre Glace'),
('U568M', 'U569M', 36, array['Pierre Eau'], 'Nv36, Pierre Eau'),
('U570', 'U571', 30, array['Joyau Psy'], 'Nv30, Joyau Psy'),
('U570F', 'U571F', null, '{}', null),
('U572', 'U573', 28, array['Pierre Glace'], 'Nv28, Pierre Glace'),
('U574', 'U575', 28, array['Pierre Ovale'], 'Nv28, Pierre Ovale'),
('U575', 'U576', 40, array['Pierre Ovale'], 'Nv40, Pierre Ovale'),
('U577', 'U578', 30, array['Pierre Eau'], 'Nv30, Pierre Eau'),
('U578', 'U579', 42, array['Joyau Psy'], 'Nv42, Joyau Psy'),
('U580', 'U581', 34, array['Sachet Senteur'], 'Nv34, Sachet Senteur'),
('U582', 'U583', 30, array['Pierre Glace'], 'Nv30, Pierre Glace'),
('U583', 'U584', 40, array['Pierre Glace'], 'Nv40, Pierre Glace'),
('U585f', 'U586f', 36, array['Pierre Éclat'], 'Nv36, Pierre Éclat'),
('U585m', 'U586m', 36, array['Pierre Lune'], 'Nv36, Pierre Lune'),
('U588', 'U589', 40, array['Peau Métal'], 'Nv40, Peau Métal'),
('U590', 'U591', 38, array['Sachet Senteur'], 'Nv38, Sachet Senteur'),
('U592m', 'U593m', 38, array['Pierre Glace'], 'Nv38, Pierre Glace'),
('U592f', 'U593f', null, '{}', null),
('U595', 'U596', 36, array['Pierre Feu'], 'Nv36, Pierre Feu'),
('U597', 'U598', 40, array['Peau Métal'], 'Nv40, Peau Métal'),
('U599', 'U600', 34, array['Peau Métal'], 'Nv34, Peau Métal'),
('U600', 'U601', 45, array['Peau Métal'], 'Nv45, Peau Métal'),
('U602', 'U603', 36, array['Sachet Senteur'], 'Nv36, Sachet Senteur'),
('U603', 'U604', 48, array['Sachet Senteur'], 'Nv48, Sachet Senteur'),
('U605', 'U606', 42, array['Bloc de Tourbe'], 'Nv42, Bloc de Tourbe'),
('U607', 'U608', 40, array['Pierre Éclat'], 'Nv40, Pierre Éclat'),
('U608', 'U609', 50, array['Pierre Éclat'], 'Nv50, Pierre Éclat'),
('U610', 'U611', 36, array['Bloc de Tourbe'], 'Nv36, Bloc de Tourbe'),
('U611', 'U612', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U613', 'U614', 37, array['Pierre Glace'], 'Nv37, Pierre Glace'),
('U616', 'U617', 40, array['Joyau Psy'], 'Nv40, Joyau Psy'),
('U619', 'U620', 48, array['Pierre Feu'], 'Nv48, Pierre Feu'),
('U622', 'U623', 43, array['Peau Métal'], 'Nv43, Peau Métal'),
('U624B', 'U625B', 30, array['Protecteur'], 'Nv30, Protecteur'),
('U624L', 'U625L', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U625B', 'U983B', 50, array['Protecteur'], 'Nv50, Protecteur'),
('U625L', 'U983L', 50, array['Peau Métal'], 'Nv50, Peau Métal'),
('U627', 'U628', 50, array['Pierre Aube'], 'Nv50, Pierre Aube'),
('U629', 'U630', 50, array['Pierre Aube'], 'Nv50, Pierre Aube'),
('U633', 'U634', 40, array['Pierre Foudre'], 'Nv40, Pierre Foudre'),
('U634', 'U635', 56, array['Pierre Foudre'], 'Nv56, Pierre Foudre'),
('U636', 'U637', 56, array['Joyau Insecte'], 'Nv56, Joyau Insecte'),
('U650', 'U651', 18, array['Peau Métal'], 'Nv18, Peau Métal'),
('U651', 'U652', 40, array['Protecteur'], 'Nv40, Protecteur'),
('U653', 'U654', 16, array['Pierre Éclat'], 'Nv16, Pierre Éclat'),
('U654', 'U655', 37, array['Pierre Éclat'], 'Nv37, Pierre Éclat'),
('U656', 'U657', 17, array['Pierre Feu'], 'Nv17, Pierre Feu'),
('U657', 'U658', 36, array['Pierre Feu'], 'Nv36, Pierre Feu'),
('U659', 'U660', 20, array['Pierre Ovale'], 'Nv20, Pierre Ovale'),
('U661', 'U662', 17, array['Pierre Aube'], 'Nv17, Pierre Aube'),
('U662', 'U663', 33, array['Pierre Aube'], 'Nv33, Pierre Aube'),
('U664', 'U665', 9, array['Pierre Glace'], 'Nv9, Pierre Glace'),
('U665', 'U666', 13, array['Joyau Insecte'], 'Nv13, Joyau Insecte'),
('U669', 'U670', 19, array['Pierre Éclat'], 'Nv19, Pierre Éclat'),
('U670', 'U671', 33, array['Pierre Glace'], 'Nv33, Pierre Glace'),
('U672m', 'U673m', 32, array['Pierre Glace'], 'Nv32, Pierre Glace'),
('U672f', 'U673f', 32, array['Pierre Glace'], 'Nv32, Pierre Glace'),
('U674', 'U675', 32, array['Protecteur'], 'Nv32, Protecteur'),
('U677', 'U678', 25, array['Pierre Nuit'], 'Nv25, Pierre Nuit'),
('U679', 'U680', 35, array['Peau Métal'], 'Nv35, Peau Métal'),
('U680', 'U681', 46, array['Peau Métal'], 'Nv46, Peau Métal'),
('U682J', 'U683J', 22, array['Pierre Lune'], 'Nv22, Pierre Lune'),
('U682N', 'U683N', 22, array['Pierre Lune'], 'Nv22, Pierre Lune'),
('U684', 'U685', 22, array['Pierre Glace'], 'Nv22, Pierre Glace'),
('U684F', 'U685F', null, '{}', null),
('U686M', 'U687M', 30, array['Sachet Senteur'], 'Nv30, Sachet Senteur'),
('U686R', 'U687R', 30, array['Pierre Lune'], 'Nv30, Pierre Lune'),
('U688J', 'U689J', 39, array['Roche Royale'], 'Nv39, Roche Royale'),
('U688N', 'U689N', null, '{}', null),
('U690', 'U691', 48, array['Écaille Draco'], 'Nv48, Écaille Draco'),
('U692', 'U693', 37, array['Pierre Feu'], 'Nv37, Pierre Feu'),
('U694', 'U695', 32, array['Pierre Foudre'], 'Nv32, Pierre Foudre'),
('U696', 'U697', 40, array['Pierre Ovale'], 'Nv40, Pierre Ovale'),
('U696S', 'U697S', 40, array['Pierre Nuit'], 'Nv40, Pierre Nuit'),
('U698', 'U699', 40, array['Roche Royale'], 'Nv40, Roche Royale'),
('U698D', 'U699D', null, '{}', null),
('U704', 'U705', 32, array['Pierre Glace'], 'Nv32, Pierre Glace'),
('U705', 'U706', 50, array['Écaille Draco'], 'Nv50, Écaille Draco'),
('U708', 'U709', 30, array['Roche Royale'], 'Nv30, Roche Royale'),
('U710', 'U711', 30, array['Pierre Plante'], 'Nv30, Pierre Plante'),
('U712', 'U713', 32, array['Bloc de Tourbe'], 'Nv32, Bloc de Tourbe'),
('U714', 'U715', 48, array['Écaille Draco'], 'Nv48, Écaille Draco'),
('U722', 'U723', 17, array['Pierre Aube'], 'Nv17, Pierre Aube'),
('U723', 'U724', 34, array['Pierre Glace'], 'Nv34, Pierre Glace'),
('U725', 'U726', 17, array['Pierre Feu'], 'Nv17, Pierre Feu'),
('U726', 'U727', 34, array['Protecteur'], 'Nv34, Protecteur'),
('U728', 'U729', 17, array['Pierre Eau'], 'Nv17, Pierre Eau'),
('U729', 'U730', 34, array['Pierre Nuit'], 'Nv34, Pierre Nuit'),
('U731', 'U732', 14, array['Pierre Aube'], 'Nv14, Pierre Aube'),
('U732', 'U733', 28, array['Pierre Aube'], 'Nv28, Pierre Aube'),
('U734', 'U735', 20, array['Peau Métal'], 'Nv20, Peau Métal'),
('U736', 'U737', 20, array['Joyau Insecte'], 'Nv20, Joyau Insecte'),
('U737', 'U738', 30, array['Peau Métal'], 'Nv30, Peau Métal'),
('U739', 'U740', 36, array['Pierre Plante'], 'Nv36, Pierre Plante'),
('U742', 'U743', 24, array['Joyau Insecte'], 'Nv24, Joyau Insecte'),
('U744', 'U745', 26, array['Pierre Lune'], 'Nv26, Pierre Lune'),
('U747', 'U748', 38, array['Pierre Lune'], 'Nv38, Pierre Lune'),
('U749', 'U750', 30, array['Pierre Ovale'], 'Nv30, Pierre Ovale'),
('U751', 'U752', 22, array['Joyau Insecte'], 'Nv22, Joyau Insecte'),
('U753', 'U754', 34, array['Pierre Ovale'], 'Nv34, Pierre Ovale'),
('U755', 'U756', 26, array['Sachet Senteur'], 'Nv26, Sachet Senteur'),
('U759', 'U760', 28, array['Pierre Ovale'], 'Nv28, Pierre Ovale'),
('U761', 'U762', 18, array['Pierre Éclat'], 'Nv18, Pierre Éclat'),
('U762', 'U763', 32, array['Pierre Éclat'], 'Nv32, Pierre Éclat'),
('U767', 'U768', 33, array['Peau Métal'], 'Nv33, Peau Métal'),
('U769S', 'U770S', 40, array['Bloc de Tourbe'], 'Nv40, Bloc de Tourbe'),
('U769G', 'U770G', 40, array['Pierre Glace'], 'Nv40, Pierre Glace'),
('U772', 'U773', null, array['Peau Métal'], 'Évolution aux Colonnes Lances ou par robotisation, Peau Métal'),
('U782', 'U783', 35, array['Écaille Draco'], 'Nv35, Écaille Draco'),
('U783', 'U784', 45, array['Pierre Glace'], 'Nv45, Pierre Glace'),
('U789', 'U790', 44, array['Joyau Psy'], 'Nv44, Joyau Psy'),
('U790', 'U791', 66, '{}', 'Nv66'),
('U790', 'U792', 66, '{}', 'Nv66'),
('U803', 'U804', 40, array['Pierre Foudre'], 'Nv40, Pierre Foudre'),
('U810', 'U811', 16, array['Pierre Lune'], 'Nv16, Pierre Lune'),
('U811', 'U812', 35, array['Pierre Plante'], 'Nv35, Pierre Plante'),
('U813', 'U814', 16, array['Pierre Ovale'], 'Nv16, Pierre Ovale'),
('U814', 'U815', 35, array['Protecteur'], 'Nv35, Protecteur'),
('U816', 'U817', 16, array['Pierre Eau'], 'Nv16, Pierre Eau'),
('U817', 'U818', 35, array['Pierre Lune'], 'Nv35, Pierre Lune'),
('U819', 'U820', 26, array['Pierre Feu'], 'Nv26, Pierre Feu'),
('U821', 'U822', 18, array['Pierre Aube'], 'Nv18, Pierre Aube');
insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values
('U822', 'U823', 36, array['Peau Métal'], 'Nv36, Peau Métal'),
('U824', 'U825', 10, array['Joyau Insecte'], 'Nv10, Joyau Insecte'),
('U825', 'U826', 30, array['Pierre Foudre'], 'Nv30, Pierre Foudre'),
('U829', 'U830', 20, array['Pierre Plante'], 'Nv20, Pierre Plante'),
('U831', 'U832', 24, array['Pierre Plante'], 'Nv24, Pierre Plante'),
('U833', 'U834', 24, array['Peau Métal'], 'Nv24, Peau Métal'),
('U835m', 'U836m', 25, array['Pierre Foudre'], 'Nv25, Pierre Foudre'),
('U835f', 'U836f', 25, array['Pierre Glace'], 'Nv25, Pierre Glace'),
('U837', 'U838', 18, array['Peau Métal'], 'Nv18, Peau Métal'),
('U838', 'U839', 34, array['Roche Royale'], 'Nv34, Roche Royale'),
('U840', 'U841', null, '{}', 'Montée de niveau avec Pitrouille ou Écaille Draco ; Montée de niveau avec Cacnea ou Pierre Nuit ; Ou les deux'),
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
('U872', 'U873', 30, array['Joyau Insecte'], 'Nv30, Joyau Insecte'),
('U878', 'U879', 32, array['Pierre Ovale'], 'Nv32, Pierre Ovale'),
('U884', 'U1018', 60, array['Pierre Éclat'], 'Nv60, Pierre Éclat'),
('U885', 'U886', 36, array['Pierre Eau'], 'Nv36, Pierre Eau'),
('U886', 'U887', 52, array['Écaille Draco'], 'Nv52, Écaille Draco'),
('U906', 'U907', 16, array['Pierre Plante'], 'Nv16, Pierre Plante'),
('U907', 'U908', 36, array['Pierre Éclat'], 'Nv36, Pierre Éclat'),
('U909', 'U910', 16, array['Pierre Nuit'], 'Nv16, Pierre Nuit'),
('U910', 'U911', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U912', 'U913', 16, array['Pierre Aube'], 'Nv16, Pierre Aube'),
('U913', 'U914', 36, array['Pierre Lune'], 'Nv36, Pierre Lune'),
('U917', 'U918', 18, array['Peau Métal'], 'Nv18, Peau Métal'),
('U921', 'U922', 18, array['Pierre Glace'], 'Nv18, Pierre Glace'),
('U922', 'U923', 36, array['Pierre Glace'], 'Nv36, Pierre Glace'),
('U924J', 'U925J', 26, array['Joyau Psy'], 'Nv26, Joyau Psy'),
('U924N', 'U925N', 26, array['Sachet Senteur'], 'Nv26, Sachet Senteur'),
('U926', 'U927', 26, array['Pierre Ovale'], 'Nv26, Pierre Ovale'),
('U928', 'U929', 25, array['Pierre Plante'], 'Nv25, Pierre Plante'),
('U929', 'U930', 35, array['Pierre Lune'], 'Nv35, Pierre Lune'),
('U932m', 'U933m', 24, array['Pierre Glace'], 'Nv24, Pierre Glace'),
('U932f', 'U933f', 24, array['Peau Métal'], 'Nv24, Peau Métal'),
('U933m', 'U934m', 38, array['Pierre Glace'], 'Nv38, Pierre Glace'),
('U933f', 'U934f', 38, array['Peau Métal'], 'Nv38, Peau Métal'),
('U935', 'U936', 50, array['Armure enflammée', 'Casque kabuto'], 'Nv50 au Cimetière Rance, Armure enflammée, Lance électrique, Casque kabuto, Shuriken sombres, ou niveau 50 en fusionnant avec Trépa ou Rexilius ou Gardevoir'),
('U935', 'U937', 50, array['Armure enflammée', 'Casque kabuto'], 'Nv50 au Cimetière Rance, Armure enflammée, Lance électrique, Casque kabuto, Shuriken sombres, ou niveau 50 en fusionnant avec Trépa ou Rexilius ou Gardevoir'),
('U938', 'U939', 20, array['Pierre Foudre'], 'Nv20, Pierre Foudre'),
('U940', 'U941', 26, array['Pierre Aube'], 'Nv26, Pierre Aube'),
('U942', 'U943', 28, array['Pierre Ovale'], 'Nv28, Pierre Ovale'),
('U944', 'U945', 26, array['Pierre Lune'], 'Nv26, Pierre Lune'),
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
('U969', 'U970', 34, array['Pierre Aube'], 'Nv34, Pierre Aube'),
('U971J', 'U972J', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U971N', 'U972N', 36, array['Pierre Nuit'], 'Nv36, Pierre Nuit'),
('U996', 'U997', 35, array['Écaille Draco'], 'Nv35, Écaille Draco'),
('U997', 'U998', 54, array['Écaille Draco'], 'Nv54, Écaille Draco'),
('U999', 'U1000', 80, '{}', 'Nv80 ou 1 bonbon de chaque lieu'),
('U999N', 'U1000', 80, '{}', 'Nv80 ou 1 bonbon de chaque lieu');
-- </données générées>

-- ---------------------------------------------------------------------------------------------------------
-- 3. Fonctions internes

-- Les tables où joue un personnage, et où son joueur est encore (un personnage resté dans une table quittée n'y
-- apparaît plus).
create or replace function public.character_tables(p_character uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select tc.table_id from public.table_characters tc
  join public.characters c on c.id = tc.character_id
  join public.table_memberships m on m.table_id = tc.table_id and m.user_id = c.user_id
  where tc.character_id = p_character;
$$;

-- Vrai quand le compte mène une des tables du personnage.
create or replace function public.masters_any_table_of(p_user uuid, p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.character_tables(p_character) t where public.is_master_of(p_user, t));
$$;

-- Note un changement d'un personnage dans le journal de chacune de ses tables ; p_from est la table d'où il vient.
create or replace function public.log_character_event(p_author uuid, p_character uuid, p_from uuid, p_type text, p_payload jsonb)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  select t, p_author, p_character, p_type,
    p_payload || jsonb_build_object('characterName', coalesce((select sheet ->> 'name' from public.characters where id = p_character), ''))
      || case when p_from is not null and p_from <> t
        then jsonb_build_object('fromTable', (select name from public.tables where id = p_from)) else '{}'::jsonb end
  from public.character_tables(p_character) t;
$$;

-- Un libellé de Pokémon envoyé par le site (« Bubu (Bulbizarre) »), nettoyé.
create or replace function public.event_label(p_value jsonb)
returns text
language sql
immutable
as $$
  select left(btrim(regexp_replace(case when jsonb_typeof(p_value) = 'string' then p_value #>> '{}' else '' end, '[[:cntrl:]]', ' ', 'g')), 80);
$$;

-- Les PV max d'un Pokémon à un niveau, comme le site les calcule (src/domain/rules/stats.ts, annexe A.3) :
-- ⌊(⌊2 × base × niveau / 100⌋ + niveau + 10) × 1,23⌋.
create or replace function public.max_hp(p_base integer, p_level integer)
returns integer
language sql
immutable
as $$
  select (((2 * p_base * p_level) / 100 + p_level + 10) * 123) / 100;
$$;

-- Comme en 0007, avec les découvertes.
create or replace function public.table_json(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'inviteCode', t.invite_code, 'ownerId', t.owner_id,
    'capstickObtained', t.capstick_obtained, 'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries),
    'createdAt', t.created_at, 'updatedAt', t.updated_at)
  from public.tables t where t.id = p_table;
$$;

-- Comme en 0009, sans la rencontre, « Où vit ce Pokémon » ni la région d'origine ; la taille devient un nombre de
-- centimètres (heightCm, de 50 à 250, arrondi, choisi sous l'illustration) ; l'histoire, qui reçoit la rencontre, va
-- jusqu'à 6 000 caractères ; le premier Pokémon peut porter la demande de chromaticité (seul un meneur la voit
-- suivie : voir complete_character).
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
  -- Une adresse web, une image du dossier Drive (« drive:… ») ou un fichier envoyé (« fichier:… », 0009).
  if v_illustration <> '' and v_illustration !~* '^https?://'
      and v_illustration !~ '^drive:[A-Za-z0-9_-]{10,80}$'
      and v_illustration !~* '^fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'L''illustration doit être une adresse web (https://…), une illustration proposée ou un fichier envoyé.';
  end if;
  v_result := jsonb_build_object(
    'name', public.character_text(v_sheet -> 'name', 60),
    'age', public.character_text(v_sheet -> 'age', 40),
    'gender', v_gender,
    'story', public.character_text(v_sheet -> 'story', 6000),
    'illustration', v_illustration,
    'shell', coalesce(nullif(public.character_text(v_sheet -> 'shell', 30), ''), 'v1'),
    'heightCm', case when jsonb_typeof(v_sheet -> 'heightCm') = 'number'
        and (v_sheet ->> 'heightCm')::numeric between 50 and 250
      then to_jsonb(round((v_sheet ->> 'heightCm')::numeric)::integer) else 'null'::jsonb end);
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
        'shiny', coalesce(v_starter -> 'shiny' = 'true'::jsonb, false))
      else 'null'::jsonb end);
end;
$$;

-- Comme en 0007, avec les capacités gardées pour chaque forme.
create or replace function public.pokemon_json(p_pokemon uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', cp.id, 'formId', cp.form_id, 'nickname', cp.nickname, 'sex', cp.sex, 'level', cp.level,
    'hp', cp.hp, 'status', cp.status, 'shiny', cp.shiny, 'moves', to_jsonb(cp.moves), 'heldItem', cp.held_item,
    'slot', cp.slot, 'starter', cp.starter, 'region', cp.region, 'formMoves', cp.form_moves, 'createdAt', cp.created_at)
  from public.character_pokemon cp where cp.id = p_pokemon;
$$;

-- Comme en 0007, avec le Capstick et les tables où la montée de niveau de l'équipe est désactivée pour son joueur.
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
      from public.character_pokemon cp where cp.character_id = c.id), '[]'::jsonb))
  from public.characters c join public.profiles p on p.id = c.user_id
  where c.id = p_character;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Les fiches déjà écrites : la rencontre rejoint l'histoire, les champs retirés disparaissent ; l'ancienne taille,
--    écrite librement, devient un nombre de centimètres quand elle se lit ainsi (« 160 », « 160 cm », « 1m60 »,
--    « 1,6 m », « 2 m ») ; sinon, la taille reste à choisir.

update public.characters set sheet = public.clean_character_sheet(
    case when coalesce(sheet ->> 'encounter', '') <> ''
      then sheet || jsonb_build_object('story', btrim(coalesce(sheet ->> 'story', '') || E'\n\n' || (sheet ->> 'encounter')))
      else sheet end
    || case when sheet ? 'heightCm' then '{}'::jsonb else jsonb_build_object('heightCm', (
      select to_jsonb(case
        when h ~ '^[0-9]{2,3}(cm)?$' then (regexp_match(h, '^([0-9]{2,3})'))[1]::integer
        when h ~ '^[0-9]([.,]|m)[0-9]{1,2}m?$'
          then (regexp_match(h, '^([0-9])'))[1]::integer * 100 + rpad((regexp_match(h, '^[0-9](?:[.,]|m)([0-9]{1,2})'))[1], 2, '0')::integer
        when h ~ '^[0-9]m$' then (regexp_match(h, '^([0-9])'))[1]::integer * 100
      end)
      from (select lower(regexp_replace(coalesce(sheet ->> 'height', ''), '\s', '', 'g')) as h) height)) end,
    draft)
where sheet ?| array['height', 'encounter', 'origin'] or coalesce(sheet -> 'starter', '{}'::jsonb) ? 'region';

-- ---------------------------------------------------------------------------------------------------------
-- 5. Fonctions du site

-- Lance un dé à p_sides faces (2 à 100 000), depuis la fiche d'un personnage. Avec une table : le lanceur en est
-- membre, le personnage y joue (ou c'est le sien), et le jet est noté dans son journal ; en secret pour un meneur
-- seulement. Sans table : un personnage qui ne joue nulle part, dont le jet n'est noté nulle part.
create or replace function public.roll_dice(p_token text, p_table uuid, p_character uuid, p_sides integer, p_label text, p_secret boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
  v_value integer;
  v_label text := left(btrim(coalesce(p_label, '')), 30);
  v_payload jsonb;
  v_id bigint;
begin
  if p_sides is null or p_sides not between 2 and 100000 then
    raise exception 'Un dé a de 2 à 100 000 faces.';
  end if;
  select user_id into v_owner from public.characters where id = p_character and not draft;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  if p_table is null then
    if v_owner <> v_user then
      raise exception 'Seul son joueur lance les dés d''un personnage sans table.';
    end if;
    if exists (select 1 from public.character_tables(p_character)) then
      raise exception 'Ce personnage joue à une table : ses dés y sont lancés.';
    end if;
  else
    if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
      raise exception 'Vous n''êtes pas membre de cette table.';
    end if;
    if not exists (select 1 from public.character_tables(p_character) t where t = p_table) then
      raise exception 'Ce personnage ne joue pas à cette table.';
    end if;
    if v_owner <> v_user and not public.is_master_of(v_user, p_table) then
      raise exception 'Seul son joueur, ou un meneur de la table, lance les dés d''un personnage.';
    end if;
    if coalesce(p_secret, false) and not public.is_master_of(v_user, p_table) then
      raise exception 'Seul un meneur lance les dés en secret.';
    end if;
  end if;
  v_value := floor(random() * p_sides)::integer + 1;
  v_payload := jsonb_build_object('sides', p_sides, 'value', v_value, 'label', v_label,
    'characterName', coalesce((select sheet ->> 'name' from public.characters where id = p_character), ''));
  if p_table is null then
    return jsonb_build_object('id', null, 'tableId', null, 'type', 'dice', 'secret', false, 'authorId', v_user,
      'characterId', p_character, 'payload', v_payload, 'createdAt', now());
  end if;
  insert into public.table_events (table_id, author_id, character_id, type, secret, payload)
  values (p_table, v_user, p_character, 'dice', coalesce(p_secret, false), v_payload)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'tableId', p_table, 'type', 'dice', 'secret', coalesce(p_secret, false),
    'authorId', v_user, 'characterId', p_character, 'payload', v_payload, 'createdAt', now());
end;
$$;

-- Le journal des tables du compte (une seule si p_table est donnée), après l'événement p_after : les 100 derniers
-- au plus, du plus ancien au plus récent. Les jets secrets ne vont qu'aux meneurs ; les PV en chiffres aussi.
create or replace function public.list_table_events(p_token text, p_after bigint, p_table uuid)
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
    select jsonb_agg(item order by (item ->> 'id')::bigint)
    from (
      select jsonb_build_object(
        'id', e.id, 'tableId', e.table_id, 'type', e.type, 'secret', e.secret, 'authorId', e.author_id,
        'authorName', coalesce(p.display_name, 'Compte supprimé'), 'characterId', e.character_id,
        'payload', case when e.type = 'hp' and m.role <> 'mj' then e.payload - 'from' - 'to' else e.payload end,
        'createdAt', e.created_at) as item
      from public.table_events e
      join public.table_memberships m on m.table_id = e.table_id and m.user_id = v_user
      left join public.profiles p on p.id = e.author_id
      where e.id > coalesce(p_after, 0)
        and (p_table is null or e.table_id = p_table)
        and (not e.secret or m.role = 'mj')
      order by e.id desc
      limit 100) last_ones), '[]'::jsonb);
end;
$$;

-- Toute l'équipe (les Pokémon qui ont une place) monte d'un niveau (p_delta = 1) : le joueur, ou un meneur d'une de
-- ses tables ; ou en redescend d'un (p_delta = -1) : un meneur seulement. Les PV actuels gardent la même part des PV
-- max (null : au maximum, le reste) ; sans PV de base connus, ils ne changent pas. p_labels donne, par Pokémon, son
-- libellé pour le journal.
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

-- Un meneur de la table permet ou non à un de ses joueurs de faire monter toute son équipe de niveau (Q80).
create or replace function public.set_team_level_up(p_token text, p_table uuid, p_user uuid, p_allowed boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user and role = 'mj') then
    raise exception 'Seul un meneur de la table permet ou non la montée de niveau de toute l''équipe.';
  end if;
  update public.table_memberships set team_level_up = coalesce(p_allowed, true)
  where table_id = p_table and user_id = p_user;
  if not found then
    raise exception 'Ce joueur n''est pas membre de la table.';
  end if;
end;
$$;

-- Un Pokémon évolue en p_form_id. Son joueur : seulement vers une évolution de sa lignée dont le niveau est atteint
-- (allowed_evolutions) ; un meneur d'une des tables du personnage : librement. Le journal garde la trace de chacune.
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
  if not v_master and not exists (
      select 1 from public.allowed_evolutions a
      where a.from_form = v_form and a.to_form = p_form_id and a.level is not null and a.level <= v_level) then
    raise exception 'Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.';
  end if;
  update public.character_pokemon set form_id = p_form_id where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_character;
  perform public.log_character_event(v_user, v_character, p_table, 'evolution',
    jsonb_build_object('from', public.event_label(to_jsonb(coalesce(p_from, ''))), 'to', public.event_label(to_jsonb(coalesce(p_to, '')))));
  return public.pokemon_json(p_pokemon);
end;
$$;

-- Un meneur de la table soigne toute l'équipe d'un personnage qui y joue : PV au maximum, statut retiré.
create or replace function public.heal_team(p_token text, p_table uuid, p_character uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.masters_character(v_user, p_table, p_character) then
    raise exception 'Seul un meneur d''une table où joue le personnage soigne son équipe.';
  end if;
  update public.character_pokemon set hp = null, status = null where character_id = p_character and slot is not null;
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'heal', '{}'::jsonb);
  return public.character_json(p_character);
end;
$$;

-- Un meneur soigne les équipes de tous les personnages de sa table ; rend leur nombre.
create or replace function public.heal_table(p_token text, p_table uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_count integer;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table la soigne.';
  end if;
  with healed as (
    select c.id from public.characters c
    where not c.draft and exists (select 1 from public.character_tables(c.id) t where t = p_table))
  , pokemon as (
    update public.character_pokemon cp set hp = null, status = null
    from healed where cp.character_id = healed.id and cp.slot is not null
    returning cp.character_id)
  select count(*) into v_count from healed;
  update public.characters set updated_at = now()
  where not draft and exists (select 1 from public.character_tables(id) t where t = p_table);
  insert into public.table_events (table_id, author_id, type, payload)
  values (p_table, v_user, 'heal_table', jsonb_build_object('count', v_count));
  return v_count;
end;
$$;

-- Un meneur de la table donne des PV précis à un Pokémon (null : au maximum) ; p_label est son libellé.
create or replace function public.set_pokemon_hp(p_token text, p_table uuid, p_pokemon uuid, p_hp integer, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_character uuid;
  v_before integer;
  v_nickname text;
  v_form text;
begin
  select character_id, hp, nickname, form_id into v_character, v_before, v_nickname, v_form
  from public.character_pokemon where id = p_pokemon;
  if v_character is null then
    raise exception 'Pokémon introuvable.';
  end if;
  if not public.masters_character(v_user, p_table, v_character) then
    raise exception 'Seul un meneur d''une table où joue le personnage change les PV de ses Pokémon.';
  end if;
  if p_hp is not null and p_hp not between 0 and 100000 then
    raise exception 'Les PV doivent être un nombre entier positif.';
  end if;
  update public.character_pokemon set hp = p_hp where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_character;
  perform public.log_character_event(v_user, v_character, p_table, 'hp', jsonb_build_object(
    'label', coalesce(nullif(public.event_label(to_jsonb(coalesce(p_label, ''))), ''), nullif(v_nickname, ''), v_form),
    'from', v_before, 'to', p_hp));
  return public.pokemon_json(p_pokemon);
end;
$$;

-- Les PV d'un Pokémon qui passe de p_from à p_to : la même part des PV max (null : au maximum, le reste) ; sans PV de
-- base connus, ils ne changent pas.
create or replace function public.hp_at_level(p_hp integer, p_form text, p_from integer, p_to integer)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when p_hp is null or f.base_hp is null or public.max_hp(f.base_hp, p_from) <= 0 then p_hp
    else least(public.max_hp(f.base_hp, p_to), round(p_hp::numeric * public.max_hp(f.base_hp, p_to) / public.max_hp(f.base_hp, p_from))::integer)
    end
  from (select p_form as form_id) wanted left join public.pokemon_forms f on f.form_id = wanted.form_id;
$$;

-- Un meneur d'une table où joue le personnage donne un niveau précis à un Pokémon (1 à 1 000), noté au journal ;
-- les PV gardent leur part des PV max. p_label est son libellé.
create or replace function public.set_pokemon_level(p_token text, p_table uuid, p_pokemon uuid, p_level integer, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_pokemon public.character_pokemon%rowtype;
begin
  select * into v_pokemon from public.character_pokemon where id = p_pokemon;
  if v_pokemon.id is null then
    raise exception 'Pokémon introuvable.';
  end if;
  if not public.masters_character(v_user, p_table, v_pokemon.character_id) then
    raise exception 'Seul un meneur d''une table où joue le personnage corrige le niveau de ses Pokémon.';
  end if;
  if p_level is null or p_level not between 1 and 1000 then
    raise exception 'Le niveau doit être un nombre entier de 1 à 1000.';
  end if;
  if p_level = v_pokemon.level then
    return public.pokemon_json(p_pokemon);
  end if;
  update public.character_pokemon set level = p_level,
    hp = public.hp_at_level(v_pokemon.hp, v_pokemon.form_id, v_pokemon.level, p_level)
  where id = p_pokemon;
  update public.characters set updated_at = now() where id = v_pokemon.character_id;
  perform public.log_character_event(v_user, v_pokemon.character_id, p_table, 'level', jsonb_build_object(
    'label', coalesce(nullif(public.event_label(to_jsonb(coalesce(p_label, ''))), ''), nullif(v_pokemon.nickname, ''), v_pokemon.form_id),
    'from', v_pokemon.level, 'to', p_level));
  return public.pokemon_json(p_pokemon);
end;
$$;

-- Un meneur de la table annule une montée de niveau de son journal : chaque Pokémon monté, encore à ce niveau,
-- redescend d'un niveau. La montée est marquée annulée dans chaque table du personnage, et l'annulation notée.
create or replace function public.undo_level_up(p_token text, p_event bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_event public.table_events%rowtype;
  v_item jsonb;
  v_pokemon public.character_pokemon%rowtype;
  v_done jsonb := '[]'::jsonb;
begin
  select * into v_event from public.table_events where id = p_event;
  if v_event.id is null or v_event.type <> 'level_up' or coalesce(v_event.payload ->> 'delta', '1') <> '1' then
    raise exception 'Montée de niveau introuvable.';
  end if;
  if not public.is_master_of(v_user, v_event.table_id) then
    raise exception 'Seul un meneur de la table annule une montée de niveau.';
  end if;
  if v_event.payload ? 'undone' then
    raise exception 'Cette montée de niveau est déjà annulée.';
  end if;
  for v_item in select value from jsonb_array_elements(coalesce(v_event.payload -> 'pokemon', '[]'::jsonb))
  loop
    select * into v_pokemon from public.character_pokemon
    where id::text = v_item ->> 'id' and character_id = v_event.character_id and level = (v_item ->> 'level')::integer and level > 1;
    if v_pokemon.id is not null then
      update public.character_pokemon set level = level - 1,
        hp = public.hp_at_level(v_pokemon.hp, v_pokemon.form_id, v_pokemon.level, v_pokemon.level - 1)
      where id = v_pokemon.id;
      v_done := v_done || jsonb_build_array(jsonb_build_object('id', v_pokemon.id, 'label', v_item ->> 'label', 'level', v_pokemon.level - 1));
    end if;
  end loop;
  -- La même montée, notée au même moment dans chaque table du personnage.
  update public.table_events set payload = payload || jsonb_build_object('undone', true)
  where type = 'level_up' and character_id = v_event.character_id and created_at = v_event.created_at;
  if jsonb_array_length(v_done) > 0 then
    update public.characters set updated_at = now() where id = v_event.character_id;
    perform public.log_character_event(v_user, v_event.character_id, v_event.table_id, 'level_up',
      jsonb_build_object('pokemon', v_done, 'delta', -1, 'undoes', v_event.id));
  end if;
  return public.character_json(v_event.character_id);
end;
$$;

-- Un meneur de la table coche ou décoche une de ses découvertes : « sinnoh », « S704 » ou « U328K ».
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
  if p_key is null or p_key not in ('sinnoh', 'S704', 'U328K') then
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

-- Comme en 0007 : le premier Pokémon n'a plus de région d'origine ; il est chromatique sur un 777 au d1000, tirage
-- qu'un créateur meneur d'une table peut forcer (🌟). Dans les deux cas, le joueur garde ou refuse ensuite la
-- chromaticité (refuse_shiny) ; le site lui pose la question.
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
    (v_starter -> 'shiny' = 'true'::jsonb and public.is_any_master(v_user)) or floor(random() * 1000)::integer + 1 = 777,
    public.character_moves(case when jsonb_typeof(p_moves) = 'object' then p_moves -> v_level::text end, 4),
    1, true, '');
  update public.characters
  set draft = false, nuzlocke = coalesce(sheet -> 'nuzlocke' = 'true'::jsonb, false),
    sheet = public.clean_character_sheet(sheet, false), updated_at = now()
  where id = p_id;
  return public.character_json(p_id);
end;
$$;

-- Comme en 0007, avec le Capstick ; un titre désactivé ne se donne pas ; un titre à bonus unique (Richard : +2 000
-- PtdR, questionnaire 93) le donne quand un meneur le lui attribue, une seule fois par personnage : le retirer puis le
-- redonner ne rapporte rien de plus.
create or replace function public.master_update_character(p_token text, p_table uuid, p_id uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_bonus_title text;
  v_bonus integer;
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
  -- Un titre « ??? » ne se donne pas encore ; celui que le personnage porte déjà lui reste.
  if v_changes ? 'title' and exists (select 1 from public.trainer_titles
      where disabled and lower(name) = lower(public.character_text(v_changes -> 'title', 60)))
    and public.character_text(v_changes -> 'title', 60) is distinct from (select title from public.characters where id = p_id) then
    raise exception 'Ce titre n''est pas encore disponible.';
  end if;
  -- Le titre change pour un titre à bonus unique que le personnage n'a jamais reçu.
  select tt.name, (tt.numeric_effect ->> 'value')::integer into v_bonus_title, v_bonus
  from public.trainer_titles tt join public.characters c on c.id = p_id
  where v_changes ? 'title' and tt.numeric_effect ->> 'kind' = 'ptdr_bonus_once'
    and lower(tt.name) = lower(public.character_text(v_changes -> 'title', 60))
    and lower(coalesce(c.title, '')) <> lower(tt.name)
    and not tt.name = any (c.title_bonuses);
  update public.characters set
    sheet = case when v_changes ? 'sheet' then public.clean_character_sheet(v_changes -> 'sheet', false) else sheet end,
    ptdr = case when v_changes ? 'ptdr' then (v_changes ->> 'ptdr')::integer else ptdr end + coalesce(v_bonus, 0),
    title_bonuses = case when v_bonus_title is not null then title_bonuses || v_bonus_title else title_bonuses end,
    expertise = case when v_changes ? 'expertise' then v_changes ->> 'expertise' else expertise end,
    nuzlocke = case when v_changes ? 'nuzlocke' then coalesce(v_changes -> 'nuzlocke' = 'true'::jsonb, false) else nuzlocke end,
    title = case when v_changes ? 'title' then nullif(public.character_text(v_changes -> 'title', 60), '') else title end,
    capstick = case when v_changes ? 'capstick' then coalesce(v_changes -> 'capstick' = 'true'::jsonb, false) else capstick end,
    updated_at = now()
  where id = p_id;
  return public.character_json(p_id);
end;
$$;

-- Motisma change de forme hors combat (son joueur, ou un meneur d'une table où il joue) : ses capacités sont gardées
-- pour la forme quittée, et il reprend celles gardées pour la nouvelle ; à défaut, p_moves (choisies par le site).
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

-- Comme en 0009, avec les mots-clés de chaque illustration proposée.
create or replace function public.list_illustrations(p_token text)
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
  return jsonb_build_object(
    'shared', coalesce((
      select jsonb_agg(jsonb_build_object('ref', 'fichier:' || f.id::text, 'mine', f.owner_id is not distinct from v_user)
        order by f.shared_at, f.id)
      from public.illustration_files f
      where f.shared and not exists (select 1 from public.hidden_illustrations h where h.ref = 'fichier:' || f.id::text)),
      '[]'::jsonb),
    'hidden', coalesce((select jsonb_agg(h.ref order by h.ref) from public.hidden_illustrations h), '[]'::jsonb),
    'reports', case when v_master then coalesce((
      select jsonb_object_agg(r.ref, r.n) from (
        select ref, count(*) as n from public.illustration_reports group by ref) r), '{}'::jsonb)
      else '{}'::jsonb end,
    'keywords', coalesce((
      select jsonb_object_agg(k.ref, k.words) from (
        select ref, jsonb_agg(keyword order by keyword) as words from public.illustration_keywords group by ref) k),
      '{}'::jsonb));
end;
$$;

-- Un meneur donne ses mots-clés à une illustration proposée (ils remplacent les précédents) : 20 au plus, de 1 à 30
-- caractères, en minuscules.
create or replace function public.set_illustration_keywords(p_token text, p_ref text, p_keywords jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_words text[];
begin
  if not public.is_any_master(public.session_user_id(p_token)) then
    raise exception 'Seul un meneur donne des mots-clés aux illustrations.';
  end if;
  if p_ref is null or (p_ref !~ '^drive:[A-Za-z0-9_-]{10,80}$'
      and p_ref !~* '^fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Illustration inconnue.';
  end if;
  select coalesce(array_agg(distinct w order by w), '{}') into v_words
  from (
    select lower(btrim(regexp_replace(value #>> '{}', '[[:cntrl:]]', ' ', 'g'))) as w
    from jsonb_array_elements(case when jsonb_typeof(p_keywords) = 'array' then p_keywords else '[]'::jsonb end)
    where jsonb_typeof(value) = 'string') words
  where w <> '';
  if exists (select 1 from unnest(v_words) w where char_length(w) > 30) then
    raise exception 'Un mot-clé a 30 caractères au plus.';
  end if;
  if coalesce(array_length(v_words, 1), 0) > 20 then
    raise exception 'Une illustration a 20 mots-clés au plus.';
  end if;
  delete from public.illustration_keywords where ref = p_ref;
  insert into public.illustration_keywords (ref, keyword) select p_ref, w from unnest(v_words) w;
  return to_jsonb(v_words);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. Droits

revoke all on function
  public.character_tables(uuid),
  public.masters_any_table_of(uuid, uuid),
  public.log_character_event(uuid, uuid, uuid, text, jsonb),
  public.event_label(jsonb),
  public.max_hp(integer, integer),
  public.hp_at_level(integer, text, integer, integer),
  public.table_json(uuid),
  public.clean_character_sheet(jsonb, boolean),
  public.pokemon_json(uuid),
  public.character_json(uuid),
  public.roll_dice(text, uuid, uuid, integer, text, boolean),
  public.list_table_events(text, bigint, uuid),
  public.level_up_team(text, uuid, uuid, integer, jsonb),
  public.evolve_pokemon(text, uuid, uuid, text, text, text),
  public.heal_team(text, uuid, uuid),
  public.heal_table(text, uuid),
  public.set_pokemon_hp(text, uuid, uuid, integer, text),
  public.set_pokemon_level(text, uuid, uuid, integer, text),
  public.undo_level_up(text, bigint),
  public.set_table_discovery(text, uuid, text, boolean),
  public.complete_character(text, uuid, jsonb),
  public.master_update_character(text, uuid, uuid, jsonb),
  public.change_pokemon_form(text, uuid, uuid, text, jsonb),
  public.list_illustrations(text),
  public.set_illustration_keywords(text, text, jsonb),
  public.set_team_level_up(text, uuid, uuid, boolean)
  from public, anon, authenticated;

grant execute on function
  public.roll_dice(text, uuid, uuid, integer, text, boolean),
  public.list_table_events(text, bigint, uuid),
  public.level_up_team(text, uuid, uuid, integer, jsonb),
  public.evolve_pokemon(text, uuid, uuid, text, text, text),
  public.heal_team(text, uuid, uuid),
  public.heal_table(text, uuid),
  public.set_pokemon_hp(text, uuid, uuid, integer, text),
  public.set_pokemon_level(text, uuid, uuid, integer, text),
  public.undo_level_up(text, bigint),
  public.set_table_discovery(text, uuid, text, boolean),
  public.complete_character(text, uuid, jsonb),
  public.master_update_character(text, uuid, uuid, jsonb),
  public.change_pokemon_form(text, uuid, uuid, text, jsonb),
  public.list_illustrations(text),
  public.set_illustration_keywords(text, text, jsonb),
  public.set_team_level_up(text, uuid, uuid, boolean)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- =========================================================================================================
-- 0011_export_propositions_restauration.sql
-- =========================================================================================================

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

-- =========================================================================================================
-- 0012_objets_de_table_et_lancers.sql
-- =========================================================================================================

-- 0012 (27/12/2026) : ce que l'utilisateur a demandé après avoir collé la 0011. Peut être rejoué sans erreur. À
-- coller après la 0011, qu'elle ait été collée avec ou sans les dernières retouches de la capture.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un objet nommé par un meneur hors de la liste du site, et la poche qu'il lui choisit (ou qu'il crée), valent
--      pour sa table (table_custom_items), plus pour tout le site ; ceux déjà rangés le restent pour les tables où un
--      personnage en a dans son sac. Les membres de la table les lisent (list_table_items) ;
--   2. capture : chaque joueur qui le veut prépare une Ball au même tour (throw_ball, cancel_throw) ; elle ne quitte
--      le sac que si elle est lancée. Le meneur choisit l'ordre des lancers (resolve_throws) : tant que le Pokémon
--      n'est pas capturé, ils se suivent ; capturé, ceux dont la Ball n'est pas partie choisissent à nouveau quoi faire ;
--   3. les types du Pokémon sauvage : visibles des meneurs, et d'un joueur si l'espèce est « vue » ou possédée dans le
--      Pokédex de son personnage actif (le scanner la rend « vue », pour ce personnage seulement).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Tables et colonnes

-- Les objets nommés par un meneur hors de la liste des objets du site : la poche du sac où ils vont, choisie par le
-- meneur la première fois (une poche de la liste, ou une qu'il crée), pour sa table (demande du 27/12/2026).
create table if not exists public.table_custom_items (
  table_id uuid not null references public.tables (id) on delete cascade,
  item text not null check (char_length(item) between 1 and 60),
  category text not null check (char_length(category) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (table_id, item)
);
alter table public.table_custom_items enable row level security;
revoke all on public.table_custom_items from public, anon, authenticated;

-- Ceux que la 0011 gardait pour tout le site : pour chaque table où un personnage en a dans son sac.
do $$
begin
  if to_regclass('public.custom_items') is not null then
    execute $sql$
      insert into public.table_custom_items (table_id, item, category, created_at)
      select distinct t.t, u.item, u.category, u.created_at
      from public.custom_items u
      join public.character_items i on i.item = u.item
      cross join lateral public.character_tables(i.character_id) t
      on conflict (table_id, item) do nothing
    $sql$;
    execute 'drop table public.custom_items';
  end if;
end;
$$;

-- Les Balls préparées au même tour (personnage, nom, Ball, capacités, moment), et les lancers du dernier tour lancé.
alter table public.table_encounters add column if not exists throw_requests jsonb not null default '[]'::jsonb;
alter table public.table_encounters add column if not exists turn_throws jsonb not null default '[]'::jsonb;
-- La seconde Ball en attente et le scan pour toute la table, de la dernière version de la 0011 : remplacés.
alter table public.table_encounters drop column if exists pending_throw;
alter table public.table_encounters drop column if exists scanned_by;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Le sac

-- Le sac d'un personnage : nom et quantité de chaque objet, par nom ; la poche d'un objet nommé par un meneur, celle
-- qu'il a choisie pour une des tables du personnage (la plus ancienne s'il y en a plusieurs).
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
  left join lateral (
    select t.category from public.table_custom_items t
    where t.item = i.item and t.table_id in (select public.character_tables(p_character))
    order by t.created_at, t.table_id limit 1) u on true
  where i.character_id = p_character;
$$;

-- Un meneur range un objet qu'il nomme hors de la liste du site dans une poche du sac (une de la liste, ou une qu'il
-- crée) : pour sa table, avant de l'ajouter à un sac (demande du 27/12/2026).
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
  insert into public.table_custom_items (table_id, item, category) values (p_table, v_item, v_category)
  on conflict (table_id, item) do update set category = excluded.category;
end;
$$;

-- Les objets nommés par les meneurs d'une table hors de la liste du site, avec leur poche : pour ses membres. Le site
-- les propose avec ceux de la liste, et leurs poches avec celles du sac.
create or replace function public.list_table_items(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('item', t.item, 'category', t.category) order by t.category, t.item)
    from public.table_custom_items t where t.table_id = p_table), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les rencontres et la capture

-- La rencontre telle que la voit un membre : selon qu'il est meneur, et selon son personnage (les types). L'ancienne
-- forme (meneur ou non) est retirée.
drop function if exists public.encounter_json(uuid, boolean);

-- Une rencontre comme la voit un membre de la table : les PV en pourcentage (en chiffres, avec le bonus de capture et
-- « veut rejoindre l'équipe », pour les meneurs seulement), le dernier lancer (sans le jet), les lancers du dernier
-- tour, les Balls prêtes (sans les capacités), le Pokémon capturé. Les types : pour les meneurs ; pour un joueur, si
-- l'espèce est « vue » ou possédée dans le Pokédex de son personnage actif à la table (le scanner la rend « vue »).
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
    'rerollRequest', e.reroll_request, 'throws', e.throws, 'lastThrow', e.last_throw,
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
-- (« attack », tour suivant, la Rapide Ball perd son bonus) ou fuit (« flee ») ; « end » termine la rencontre (les
-- Balls prêtes restent dans les sacs). Un joueur qui a un personnage à la table scanne le Pokémon (« scan ») : il
-- devient « vu » dans le Pokédex de ce personnage, même au palier Débutant, et ce joueur voit ses types. La demande de
-- relance, son refus, la relance, le scan, la fuite et la fin sont notés au journal.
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
  v_scanner uuid;
  v_seen boolean;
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
    select d.seen into v_seen from public.character_pokedex d where d.character_id = v_scanner and d.pokemon_id = v_encounter.form_id;
    if not coalesce(v_seen, false) then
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
      update public.table_encounters
      set turns = least(turns + 1, 1000), attacked = attacked or p_action = 'attack', awaiting = false
      where id = p_encounter;
    when 'flee', 'end' then
      update public.table_encounters
      set state = case when p_action = 'flee' then 'fled' else 'ended' end, ended_at = now(), awaiting = false,
        throw_requests = '[]'::jsonb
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

-- Un lancer, dans l'ordre choisi par le meneur (resolve_throws) : la Ball quitte le sac (même ratée), la base tire le
-- d100, que personne ne voit. « Veut rejoindre l'équipe » : capturé d'office ; Master Ball : toujours ; sinon capturé à
-- partir de 90. Capturé, le Pokémon garde ses PV et son statut durable (la Soin Ball le soigne) et rejoint l'équipe
-- s'il y reste une place, sinon le PC avec le Capstick, sinon une Ball fermée ; ses capacités sont celles que le site
-- a envoyées. La Ball tremble 3 fois quand elle capture ; ratée, 3, 2 ou 1 fois selon qu'il manquait au plus 10, au
-- plus 25 ou davantage. Noté au journal, sans le jet ; un point de restauration suit chaque lancer. null : la Ball
-- n'est plus dans le sac, le personnage ne joue plus à la table, ou le Pokémon ne peut plus être capturé.
create or replace function public.throw_one_ball(p_user uuid, p_encounter uuid, p_character uuid, p_ball text, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := p_user;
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
  select * into v_character from public.characters where id = p_character and not draft for update;
  if v_encounter.id is null or v_encounter.state <> 'active' or v_character.id is null
      or coalesce(v_encounter.hp, 1) <= 0 or v_encounter.restricted
      or not exists (select 1 from public.character_tables(p_character) t where t = v_encounter.table_id)
      or not exists (select 1 from public.character_items where character_id = p_character and item = v_ball) then
    return null;
  end if;
  v_name := coalesce(v_character.sheet ->> 'name', '');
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
  return v_throw || jsonb_build_object('pokemonId', v_pokemon);
end;
$$;

-- Un joueur prépare une Ball de son sac pour le Pokémon de la rencontre (un meneur peut le faire à sa place, ou pour
-- un PNJ) : tous ceux qui le veulent au même tour, une Ball par personnage (la dernière choisie). Elle ne quitte le sac
-- que si elle est lancée : le meneur choisit l'ordre des lancers (resolve_throws). Impossible sur un Pokémon K.O., ni
-- sur un légendaire, fabuleux ou paradoxe avant l'amélioration finale du Capstick. Noté au journal.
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
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null then
    raise exception 'Rencontre introuvable.';
  end if;
  select * into v_character from public.characters where id = p_character and not draft;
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
  update public.table_encounters set throw_requests = coalesce((
      select jsonb_agg(r.value order by r.ordinality) from jsonb_array_elements(throw_requests) with ordinality r
      where r.value ->> 'characterId' <> p_character::text), '[]'::jsonb)
    || jsonb_build_array(jsonb_build_object('characterId', p_character, 'characterName', v_name, 'ball', v_ball,
      'moves', to_jsonb(public.character_moves(p_moves, 4)), 'at', now()))
  where id = p_encounter;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (v_encounter.table_id, v_user, p_character, 'encounter', jsonb_build_object('action', 'throw_request',
    'characterName', v_name, 'ball', v_ball, 'formId', v_encounter.form_id));
  return jsonb_build_object('outcome', 'requested',
    'message', 'Votre Ball est prête : le meneur choisit l''ordre des lancers. Elle ne quitte le sac que si elle est lancée.',
    'encounter', public.encounter_json(p_encounter, v_user));
end;
$$;

-- Une Ball prête retirée, avant d'être lancée : par le joueur du personnage, ou un meneur de la table.
create or replace function public.cancel_throw(p_token text, p_encounter uuid, p_character uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if not public.is_master_of(v_user, v_encounter.table_id)
      and not exists (select 1 from public.characters where id = p_character and user_id = v_user) then
    raise exception 'Seul son joueur, ou un meneur de la table, retire la Ball d''un personnage.';
  end if;
  update public.table_encounters set throw_requests = coalesce((
      select jsonb_agg(r.value order by r.ordinality) from jsonb_array_elements(throw_requests) with ordinality r
      where r.value ->> 'characterId' <> p_character::text), '[]'::jsonb)
  where id = p_encounter;
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- Un meneur lance les Balls prêtes dans l'ordre qu'il choisit (p_order : les personnages, dans l'ordre ; ceux qu'il
-- n'y met pas suivent, dans l'ordre où leur Ball a été préparée). Tant que le Pokémon n'est pas capturé, les lancers
-- se suivent ; capturé, les joueurs dont la Ball n'est pas partie choisissent à nouveau quoi faire de leur tour (noté
-- au journal), leur Ball reste dans le sac. Après un lancer raté, il faut d'abord dire ce que fait le Pokémon.
create or replace function public.resolve_throws(p_token text, p_encounter uuid, p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_request jsonb;
  v_throw jsonb;
  v_done jsonb := '[]'::jsonb;
  v_left text[] := '{}';
  v_captured boolean := false;
  v_pokemon uuid;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table lance les Balls prêtes.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  if v_encounter.awaiting then
    raise exception 'Dites d''abord ce que fait le Pokémon après la Ball ratée.';
  end if;
  if jsonb_array_length(v_encounter.throw_requests) = 0 then
    raise exception 'Aucune Ball n''est prête.';
  end if;
  for v_request in
    select r.value from jsonb_array_elements(v_encounter.throw_requests) with ordinality r
    order by coalesce((select o.ordinality from jsonb_array_elements_text(case when jsonb_typeof(p_order) = 'array'
      then p_order else '[]'::jsonb end) with ordinality o where o.value = r.value ->> 'characterId' limit 1), 1000 + r.ordinality)
  loop
    if v_captured then
      v_left := v_left || (v_request ->> 'characterName');
      continue;
    end if;
    v_throw := public.throw_one_ball(v_user, p_encounter, (v_request ->> 'characterId')::uuid, v_request ->> 'ball',
      coalesce(v_request -> 'moves', '[]'::jsonb));
    if v_throw is null then
      v_left := v_left || (v_request ->> 'characterName');
      continue;
    end if;
    v_captured := v_throw ->> 'outcome' = 'captured';
    if v_captured then
      v_pokemon := (v_throw ->> 'pokemonId')::uuid;
    end if;
    v_done := v_done || jsonb_build_array(v_throw - 'pokemonId');
  end loop;
  update public.table_encounters set throw_requests = '[]'::jsonb, turn_throws = v_done where id = p_encounter;
  if cardinality(v_left) > 0 then
    insert into public.table_events (table_id, author_id, type, payload)
    values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'throws_left',
      'names', to_jsonb(v_left), 'captured', v_captured, 'formId', v_encounter.form_id));
  end if;
  return jsonb_build_object('throws', v_done,
    'pokemon', case when v_pokemon is not null then public.pokemon_json(v_pokemon) end,
    'encounter', public.encounter_json(p_encounter, v_user));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Droits

revoke all on function
  public.character_items_json(uuid),
  public.encounter_json(uuid, uuid),
  public.throw_one_ball(uuid, uuid, uuid, text, jsonb),
  public.set_item_pocket(text, uuid, text, text),
  public.list_table_items(text, uuid),
  public.start_encounter(text, uuid, text, text, text),
  public.get_table_encounter(text, uuid),
  public.update_encounter(text, uuid, jsonb),
  public.encounter_action(text, uuid, text),
  public.throw_ball(text, uuid, uuid, text, jsonb),
  public.cancel_throw(text, uuid, uuid),
  public.resolve_throws(text, uuid, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.set_item_pocket(text, uuid, text, text),
  public.list_table_items(text, uuid),
  public.start_encounter(text, uuid, text, text, text),
  public.get_table_encounter(text, uuid),
  public.update_encounter(text, uuid, jsonb),
  public.encounter_action(text, uuid, text),
  public.throw_ball(text, uuid, uuid, text, jsonb),
  public.cancel_throw(text, uuid, uuid),
  public.resolve_throws(text, uuid, jsonb)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- =========================================================================================================
-- 0013_objets_utilises.sql
-- =========================================================================================================

-- 0013 (27/12/2026) : ce que l'utilisateur a demandé après avoir collé la 0012. Peut être rejoué sans erreur. À
-- coller après la 0012.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. un objet du sac s'utilise d'un clic (use_item) : par son joueur, ou par un meneur d'une table où joue le
--      personnage. Le site ne le propose pas pour les Balls, les objets tenus, l'Épice bonus, les trésors (sauf
--      Repousse et Miel), les fossiles ni la Canne à Pêche. Les CT, les leurres et les objets rares (le Nectar aussi)
--      restent au sac ; les autres le quittent. Ce que la base sait faire, elle le fait : les soins rendent leurs PV,
--      les Rappels raniment, les baies de statut soignent l'altération, le Super Bonbon fait monter d'un niveau, une
--      pierre fait évoluer selon le Pokédex, une CT apprend sa capacité (une autre est oubliée au-delà de quatre), une
--      vitamine augmente une statistique, le Bracelet Téra prend le type d'un badge. Noté au journal ;
--   2. les badges d'arène d'un personnage, cochés par un meneur, et le type Téra choisi parmi ceux de ses badges ;
--   3. les améliorations du Capstick, une par Centre Ranger (questionnaire 138) : R2, R5, R6 puis R8 ;
--   4. les vitamines prises par chaque Pokémon ;
--   5. le drapeau « partie terminée » d'une table (découverte « apres-jeu »), posé ou retiré par un meneur : il ouvre
--      les rencontres d'après-jeu ;
--   6. la capture : le bonus des PV perdus devient 40 × PV perdus / PV max (au lieu de PV perdus / 2,7) ;
--   7. la restauration d'une table garde aussi les badges, le type Téra, les améliorations du Capstick et les vitamines ;
--   8. l'Atelier Pokéball fabrique des objets de leurs ingrédients (craft_item), selon les recettes de l'atelier ; la
--      Cartouche de jeu vidéo change la forme de Motisma, la Clé USB celle de Genesect (Silvallié robot n'a pas d'autre
--      forme) ;
--   9. un Scalpion ou un Scalproie qui évolue par son niveau devient brave ou lâche à une chance sur deux ;
--  10. le badge Draconique donne le type Dragon.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Les colonnes

alter table public.characters add column if not exists badges text[] not null default '{}';
alter table public.characters add column if not exists tera_type text;
alter table public.characters add column if not exists capstick_upgrades integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'characters_capstick_upgrades_range') then
    alter table public.characters add constraint characters_capstick_upgrades_range check (capstick_upgrades between 0 and 4);
  end if;
end;
$$;
-- Les vitamines prises, par statistique (« attack » : 2) ; chacune ajoute 2 points, 10 au plus par statistique.
alter table public.character_pokemon add column if not exists vitamins jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Fonctions internes

-- Les badges d'arène et les types que chacun donne au Bracelet Téra (src/data/tera-badges.json).
create or replace function public.tera_badges()
returns table (badge text, types text[])
language sql
immutable
as $$
  select * from (values
    ('Piment', array['Plante', 'Eau', 'Feu']),
    ('Fossile', array['Roche']),
    ('Mineur', array['Acier']),
    ('Boue', array['Sol']),
    ('Poing', array['Combat']),
    ('Draconique', array['Dragon']),
    ('Valkyrie', array['Vol']),
    ('Pixie', array['Fée']),
    ('Kunai', array['Poison']),
    ('Cinéma', array['Ténèbres']),
    ('Papillon', array['Insecte']),
    ('Diadème', array['Glace']),
    ('Microphone', array['Électrique']),
    ('Masque', array['Spectre', 'Normal']),
    ('Pensées', array['Psy'])
  ) as listed (badge, types);
$$;

-- Les types que des badges donnent au Bracelet Téra.
create or replace function public.badge_types(p_badges text[])
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct t.type order by t.type), '{}')
  from public.tera_badges() b cross join lateral unnest(b.types) as t(type)
  where b.badge = any (coalesce(p_badges, '{}'));
$$;

-- Comme en 0011, avec les vitamines.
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
    'vitamins', cp.vitamins,
    'createdAt', cp.created_at)
  from public.character_pokemon cp where cp.id = p_pokemon;
$$;

-- Comme en 0011, avec les badges, le type Téra et les améliorations du Capstick.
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

-- Le résultat d'un lancer, à comparer à 90 (demande du 27/12/2026) :
-- ⌊d100 + Ball + arrondi(40 × (PV max − PV) / PV max) + statut + Capstick + (100 − niveau) / 3⌋ + bonus.
-- Des PV inconnus (null) sont au maximum ; des PV max nuls comptent pour 1.
create or replace function public.capture_score(p_roll integer, p_ball text, p_hp integer, p_max_hp integer, p_level integer,
  p_status text, p_capstick integer, p_bonus integer, p_types text[], p_attacked boolean, p_turns integer)
returns integer
language sql
immutable
as $$
  select floor(p_roll + public.ball_bonus(p_ball, p_level, p_types, p_attacked, p_turns)
      + round(40 * greatest(0, coalesce(p_max_hp, 0) - coalesce(p_hp, p_max_hp, 0))::numeric / greatest(coalesce(p_max_hp, 0), 1))
      + public.status_capture_bonus(p_status) + coalesce(p_capstick, 0) + (100 - p_level)::numeric / 3)::integer
    + coalesce(p_bonus, 0);
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les objets utilisés

-- L'ancienne forme, avec p_keep : c'est la base qui sait désormais quels objets restent au sac.
drop function if exists public.use_item(text, uuid, uuid, text, uuid, boolean, text);

-- Un objet du sac est utilisé, sur un Pokémon de l'équipe (p_pokemon) ou sans (demande du 27/12/2026). p_label est le
-- libellé du Pokémon (« Bubu (Bulbizarre) »). p_choice : { "to", "toLabel" } l'évolution que donne une pierre,
-- { "forget" } la capacité qu'une CT fait oublier au-delà de quatre, { "type" } le type Téra choisi. Les PV max
-- viennent de form_base_hp et max_hp (0011), plus 2 par PV Plus. Rend le personnage.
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
  elsif v_item in ('Cartouche de jeu vidéo', 'Clé USB') then
    -- La Cartouche change la forme de Motisma, la Clé USB celle de Genesect ; Silvallié robot n'a pas d'autre forme
    -- (demande du 27/12/2026). Chaque forme reprend les capacités qu'elle avait, comme change_pokemon_form (0010).
    if not ((v_item = 'Cartouche de jeu vidéo' and v_form ~ '^U479[A-Z]?$')
        or (v_item = 'Clé USB' and v_form ~ '^(U649[A-Z]?|U773R)$')) then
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

-- ---------------------------------------------------------------------------------------------------------
-- 3 bis. L'atelier portable, la Cartouche et la Clé USB, les Scalpion

-- Les recettes de l'atelier (DOCUMENT_CODAGE §17, src/data/recipes.json) : pour chaque objet créé, ses façons de le
-- faire (option), chacune avec ses ingrédients et leur quantité. « Leurre » vaut n'importe quel leurre. Le leurre d'un
-- type, fait d'un badge, n'y est pas encore.
create or replace function public.workshop_recipes()
returns table (result text, option integer, item text, quantity integer)
language sql
immutable
as $$
  select * from (values
    ('Potion', 1, 'Baie Oran', 1),
    ('Super Potion', 1, 'Baie Oran', 1),
    ('Super Potion', 1, 'Baie Citrus', 1),
    ('Super Potion', 2, 'Potion', 1),
    ('Super Potion', 2, 'Baie Citrus', 1),
    ('Hyper Potion', 1, 'Super Potion', 4),
    ('Guérison', 1, 'Hyper Potion', 3),
    ('Rappel', 1, 'Guérison', 1),
    ('Rappel Max', 1, 'Rappel', 2),
    ('Repousse', 1, 'Engrais', 1),
    ('Miel', 1, 'Baie Nanab', 1),
    ('Poké Ball', 1, 'Baie Fraive', 1),
    ('Poké Ball', 2, 'Baie Ceriz', 1),
    ('Super Ball', 1, 'Baie Citrus', 1),
    ('Super Ball', 2, 'Super Potion', 1),
    ('Super Ball', 3, 'Épice bonus', 1),
    ('Hyper Ball', 1, 'Baie Prine', 1),
    ('Hyper Ball', 2, 'Hyper Potion', 1),
    ('Hyper Ball', 3, 'Rappel', 1),
    ('Hyper Ball', 4, 'Super Bonbon', 1),
    ('Faiblo Ball', 1, 'Baie Nanab', 1),
    ('Faiblo Ball', 2, 'Repousse', 1),
    ('Faiblo Ball', 3, 'Petit Champignon', 1),
    ('Soin Ball', 1, 'Baie Oran', 1),
    ('Soin Ball', 2, 'Potion', 1),
    ('Soin Ball', 3, 'Miel', 1),
    ('Filet Ball', 1, 'Engrais', 1),
    ('Filet Ball', 2, 'Leurre', 1),
    ('Chrono Ball', 1, 'Lait Meumeu', 1),
    ('Rapide Ball', 1, 'Guérison', 1),
    ('Rapide Ball', 2, 'Rappel Max', 1)
  ) as r(result, option, item, quantity);
$$;

-- Un objet fabriqué avec l'Atelier Pokéball (demande du 27/12/2026) : par son joueur, ou par un meneur d'une table où
-- joue le personnage. Les ingrédients de la façon choisie (p_option) quittent le sac, l'objet créé y entre ; un leurre
-- demandé est pris parmi ceux du sac, le plus nombreux d'abord. Noté au journal. Rend le personnage.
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
    raise exception 'Il faut l''Atelier Pokéball dans le sac pour fabriquer des objets.';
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
  perform public.bag_add(p_character, v_result, 1);
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, p_table, 'item',
    jsonb_build_object('action', 'craft', 'item', v_result, 'quantity', 1, 'ingredients', v_used));
  return public.character_json(p_character);
end;
$$;

-- Comme en 0011, et les Scalpion (demande du 27/12/2026) : un Scalpion ou un Scalproie, brave ou lâche, qui évolue par
-- son niveau devient brave ou lâche à une chance sur deux, tirée au moment de l'évolution (les natures viendront plus
-- tard).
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

-- ---------------------------------------------------------------------------------------------------------
-- 4. Les badges et le Capstick sur la fiche, la partie terminée, la restauration

-- Comme en 0010, avec les badges d'arène et les améliorations du Capstick (0013).
create or replace function public.master_update_character(p_token text, p_table uuid, p_id uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_bonus_title text;
  v_bonus integer;
  v_badges text[];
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
  -- Les badges d'arène, parmi ceux du jeu, dans leur ordre ; l'amélioration du Capstick, de 0 à 4 (0013).
  if v_changes ? 'badges' then
    if jsonb_typeof(v_changes -> 'badges') <> 'array' or exists (
        select 1 from jsonb_array_elements(v_changes -> 'badges') b
        where jsonb_typeof(b) <> 'string' or not exists (select 1 from public.tera_badges() t where t.badge = b #>> '{}')) then
      raise exception 'Badge inconnu.';
    end if;
    v_badges := array(select t.badge from public.tera_badges() with ordinality as t(badge, types, n)
      where t.badge in (select jsonb_array_elements_text(v_changes -> 'badges')) order by t.n);
  end if;
  if v_changes ? 'capstickUpgrades' and (jsonb_typeof(v_changes -> 'capstickUpgrades') <> 'number'
      or (v_changes ->> 'capstickUpgrades') not in ('0', '1', '2', '3', '4')) then
    raise exception 'Amélioration du Capstick inconnue.';
  end if;
  -- Un titre « ??? » ne se donne pas encore ; celui que le personnage porte déjà lui reste.
  if v_changes ? 'title' and exists (select 1 from public.trainer_titles
      where disabled and lower(name) = lower(public.character_text(v_changes -> 'title', 60)))
    and public.character_text(v_changes -> 'title', 60) is distinct from (select title from public.characters where id = p_id) then
    raise exception 'Ce titre n''est pas encore disponible.';
  end if;
  -- Le titre change pour un titre à bonus unique que le personnage n'a jamais reçu.
  select tt.name, (tt.numeric_effect ->> 'value')::integer into v_bonus_title, v_bonus
  from public.trainer_titles tt join public.characters c on c.id = p_id
  where v_changes ? 'title' and tt.numeric_effect ->> 'kind' = 'ptdr_bonus_once'
    and lower(tt.name) = lower(public.character_text(v_changes -> 'title', 60))
    and lower(coalesce(c.title, '')) <> lower(tt.name)
    and not tt.name = any (c.title_bonuses);
  update public.characters set
    sheet = case when v_changes ? 'sheet' then public.clean_character_sheet(v_changes -> 'sheet', false) else sheet end,
    ptdr = case when v_changes ? 'ptdr' then (v_changes ->> 'ptdr')::integer else ptdr end + coalesce(v_bonus, 0),
    title_bonuses = case when v_bonus_title is not null then title_bonuses || v_bonus_title else title_bonuses end,
    expertise = case when v_changes ? 'expertise' then v_changes ->> 'expertise' else expertise end,
    nuzlocke = case when v_changes ? 'nuzlocke' then coalesce(v_changes -> 'nuzlocke' = 'true'::jsonb, false) else nuzlocke end,
    title = case when v_changes ? 'title' then nullif(public.character_text(v_changes -> 'title', 60), '') else title end,
    capstick = case when v_changes ? 'capstick' then coalesce(v_changes -> 'capstick' = 'true'::jsonb, false) else capstick end,
    capstick_upgrades = case when v_changes ? 'capstickUpgrades' then (v_changes ->> 'capstickUpgrades')::integer else capstick_upgrades end,
    badges = coalesce(v_badges, badges),
    -- Un type Téra qu'aucun badge ne donne plus est retiré.
    tera_type = case when v_badges is not null and not coalesce(tera_type = any (public.badge_types(v_badges)), false) then null else tera_type end,
    updated_at = now()
  where id = p_id;
  return public.character_json(p_id);
end;
$$;

-- Comme en 0010, avec « apres-jeu » : la partie est terminée, les rencontres d'après-jeu s'ouvrent (questionnaire 138).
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
  if p_key is null or p_key not in ('sinnoh', 'S704', 'U328K', 'apres-jeu') then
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

-- Comme en 0011, avec les badges, le type Téra, les améliorations du Capstick, les vitamines et « apres-jeu ».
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
      region, created_at, form_moves, sealed, vitamins)
    select (p ->> 'id')::uuid, v_id, p ->> 'form_id', coalesce(p ->> 'nickname', ''), p ->> 'sex', (p ->> 'level')::integer,
      (p ->> 'hp')::integer, p ->> 'status', coalesce((p ->> 'shiny')::boolean, false),
      case when jsonb_typeof(p -> 'moves') = 'array' then array(select jsonb_array_elements_text(p -> 'moves')) else '{}' end,
      p ->> 'held_item', (p ->> 'slot')::integer, coalesce((p ->> 'starter')::boolean, false), coalesce(p ->> 'region', ''),
      coalesce((p ->> 'created_at')::timestamptz, now()), case when jsonb_typeof(p -> 'form_moves') = 'object' then p -> 'form_moves' else '{}'::jsonb end,
      coalesce((p ->> 'sealed')::boolean, false),
      case when jsonb_typeof(p -> 'vitamins') = 'object' then p -> 'vitamins' else '{}'::jsonb end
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
-- 5. Droits

revoke all on function
  public.tera_badges(),
  public.badge_types(text[])
  from public, anon, authenticated;

revoke all on function
  public.use_item(text, uuid, uuid, text, uuid, text, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.use_item(text, uuid, uuid, text, uuid, text, jsonb)
  to anon, authenticated;

revoke all on function public.workshop_recipes() from public, anon, authenticated;

revoke all on function
  public.craft_item(text, uuid, uuid, text, integer),
  public.evolve_pokemon(text, uuid, uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function
  public.craft_item(text, uuid, uuid, text, integer),
  public.evolve_pokemon(text, uuid, uuid, text, text, text)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- =========================================================================================================
-- 0014_type_de_silvallie.sql
-- =========================================================================================================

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
