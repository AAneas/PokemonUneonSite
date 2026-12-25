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
