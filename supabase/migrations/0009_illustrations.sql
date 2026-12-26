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
