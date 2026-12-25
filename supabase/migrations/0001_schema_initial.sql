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
