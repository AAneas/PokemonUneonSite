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
