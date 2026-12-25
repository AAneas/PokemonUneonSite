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
