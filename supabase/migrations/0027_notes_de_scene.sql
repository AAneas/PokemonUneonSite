-- 0027 (01/01/2027) : les notes de scène d'une table. Peut être rejoué sans erreur. À coller après la 0026.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. chaque table garde ses notes de scène : des textes du scénario, avec une partie à dire aux joueurs et une partie pour le
--      meneur seul. Une note est écrite pour un scénario (campagne ou prologue) et pour une zone, ou pour aucune (note générale) ;
--   2. seuls les meneurs de la table les lisent et les écrivent : un joueur n'en reçoit rien, pas même les titres ;
--   3. un meneur en ajoute, en modifie, en supprime, les range dans l'ordre qu'il veut, et en importe d'un fichier ;
--   4. rien ne se fait tout seul : une note ne change ni le journal ni les points de restauration, et n'y figure pas.
--
-- Aucun texte du scénario n'est dans ce fichier : les notes arrivent par l'import, depuis la page de la table.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Les notes

-- Les zones du voyage (src/data/zones.json), comme tables_zone_check (0021) ; vide : une note générale, d'aucune zone.
create or replace function public.is_note_zone(p_zone text)
returns boolean
language sql
immutable
as $$
  select p_zone is not null and p_zone in ('', 'V1', 'R1', 'V2', 'R2', 'V3', 'R3', 'V4', 'R4', 'D1', 'V5', 'R5', 'D2', 'V6', 'R6', 'V7', 'R7', 'V8',
    'R8', 'V9', 'D3', 'R9', 'V10', 'S', 'MD');
$$;

-- position : son rang parmi les notes de son scénario et de sa zone, à partir de 1. version : augmente à chaque écriture, pour
-- qu'un meneur n'écrase pas sans le savoir ce qu'un autre vient d'écrire.
create table if not exists public.scene_notes (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables (id) on delete cascade,
  scenario text not null check (scenario in ('campagne', 'prologue1', 'prologue2')),
  zone text not null default '' check (public.is_note_zone(zone)),
  position integer not null,
  title text not null check (char_length(title) between 1 and 120),
  -- À dire aux joueurs.
  spoken text not null default '' check (char_length(spoken) <= 10000),
  -- Pour le meneur seul.
  secret text not null default '' check (char_length(secret) <= 10000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists scene_notes_table on public.scene_notes (table_id, scenario, zone, position);
alter table public.scene_notes enable row level security;
revoke all on public.scene_notes from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Ce qu'un meneur a écrit, tel qu'il est gardé

-- Comme cleanNoteText (src/domain/rules/sceneNotes.ts) : les lignes finissent par un saut de ligne simple, sans espace ni ligne
-- vide autour du texte.
create or replace function public.clean_note_text(p_text text)
returns text
language sql
immutable
as $$
  select btrim(replace(replace(coalesce(p_text, ''), E'\r\n', E'\n'), E'\r', E'\n'), E' \t\n');
$$;

-- Un texte de la note reçue, nettoyé ; ce qui n'est pas un texte compte pour vide, comme sur le site.
create or replace function public.note_text(p_note jsonb, p_key text)
returns text
language sql
immutable
as $$
  select public.clean_note_text(case when jsonb_typeof(p_note -> p_key) = 'string' then p_note ->> p_key end);
$$;

-- Comme cleanSceneNote : la note telle qu'elle est gardée, ou le refus de ce qui ne va pas, avec les mots du site.
create or replace function public.clean_scene_note(p_note jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_scenario text;
  v_zone text;
  v_title text;
  v_spoken text;
  v_secret text;
begin
  if p_note is null or jsonb_typeof(p_note) <> 'object' then
    raise exception 'Scénario inconnu.';
  end if;
  v_scenario := p_note ->> 'scenario';
  if v_scenario is null or v_scenario not in ('campagne', 'prologue1', 'prologue2') then
    raise exception 'Scénario inconnu.';
  end if;
  v_zone := coalesce(p_note ->> 'zone', '');
  if not public.is_note_zone(v_zone) then
    raise exception 'Zone inconnue.';
  end if;
  -- Un titre tient sur une ligne.
  v_title := regexp_replace(public.note_text(p_note, 'title'), E'[\t\n]+', ' ', 'g');
  if v_title = '' then
    raise exception 'Le titre de la note est requis.';
  end if;
  if char_length(v_title) > 120 then
    raise exception 'Le titre de la note dépasse 120 caractères.';
  end if;
  v_spoken := public.note_text(p_note, 'spoken');
  if char_length(v_spoken) > 10000 then
    raise exception 'Le texte à dire aux joueurs dépasse 10 000 caractères.';
  end if;
  v_secret := public.note_text(p_note, 'secret');
  if char_length(v_secret) > 10000 then
    raise exception 'Le texte pour le meneur seul dépasse 10 000 caractères.';
  end if;
  return jsonb_build_object('scenario', v_scenario, 'zone', v_zone, 'title', v_title, 'spoken', v_spoken, 'secret', v_secret);
end;
$$;

-- Les notes d'une table. Le site les range lui-même (sortSceneNotes) : les scénarios, les notes générales puis les zones du voyage.
create or replace function public.scene_notes_json(p_table uuid)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'scenario', n.scenario, 'zone', n.zone, 'position', n.position, 'title', n.title,
    'spoken', n.spoken, 'secret', n.secret, 'version', n.version) order by n.scenario, n.zone, n.position, n.id), '[]'::jsonb)
  from public.scene_notes n
  where n.table_id = p_table;
$$;

-- Les rangs de chaque scénario et de chaque zone se suivent à partir de 1 ; une note ajoutée ou déplacée (rang 1 000 000 et plus)
-- passe en dernier.
create or replace function public.number_scene_notes(p_table uuid)
returns void
language sql
set search_path = public, pg_temp
as $$
  update public.scene_notes n set position = r.rank
  from (select id, row_number() over (partition by scenario, zone order by position, created_at, id) as rank
    from public.scene_notes where table_id = p_table) r
  where n.id = r.id and n.position <> r.rank;
$$;

-- Le meneur de la table qui lit ou écrit ses notes ; un seul y écrit à la fois (p_write).
create or replace function public.scene_notes_master(p_token text, p_table uuid, p_write boolean)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if p_table is null or not public.is_master_of(v_user, p_table) then
    raise exception 'Les notes de scène sont réservées aux meneurs de la table.';
  end if;
  if p_write then
    perform 1 from public.tables where id = p_table for update;
  end if;
  return v_user;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Ce que le site appelle : chaque fonction rend toutes les notes de la table

create or replace function public.list_scene_notes(p_token text, p_table uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.scene_notes_master(p_token, p_table, false);
  return public.scene_notes_json(p_table);
end;
$$;

-- p_id null : une nouvelle note, la dernière de son scénario et de sa zone. p_version : la version de la note telle qu'elle a été
-- lue ; null : écrite quoi qu'elle soit devenue.
create or replace function public.save_scene_note(p_token text, p_table uuid, p_id uuid, p_note jsonb, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note jsonb;
  v_old public.scene_notes%rowtype;
begin
  perform public.scene_notes_master(p_token, p_table, true);
  v_note := public.clean_scene_note(p_note);
  if p_id is null then
    if (select count(*) from public.scene_notes where table_id = p_table) >= 500 then
      raise exception 'Une table garde 500 notes de scène au plus.';
    end if;
    insert into public.scene_notes (table_id, scenario, zone, position, title, spoken, secret)
    values (p_table, v_note ->> 'scenario', v_note ->> 'zone', 1000000, v_note ->> 'title', v_note ->> 'spoken', v_note ->> 'secret');
  else
    select * into v_old from public.scene_notes where id = p_id and table_id = p_table;
    if not found then
      raise exception 'Cette note n''existe plus.';
    end if;
    if p_version is not null and v_old.version <> p_version then
      raise exception 'Cette note a été modifiée entre-temps.' using errcode = 'UN005';
    end if;
    -- Rien n'est écrit quand rien ne change. Une note qui change de scénario ou de zone y passe en dernier.
    update public.scene_notes set
      scenario = v_note ->> 'scenario', zone = v_note ->> 'zone', title = v_note ->> 'title', spoken = v_note ->> 'spoken',
      secret = v_note ->> 'secret', version = version + 1, updated_at = now(),
      position = case when scenario = v_note ->> 'scenario' and zone = v_note ->> 'zone' then position else 1000000 end
    where id = p_id
      and (scenario, zone, title, spoken, secret)
        is distinct from (v_note ->> 'scenario', v_note ->> 'zone', v_note ->> 'title', v_note ->> 'spoken', v_note ->> 'secret');
  end if;
  perform public.number_scene_notes(p_table);
  return public.scene_notes_json(p_table);
end;
$$;

-- Une note déjà supprimée par un autre meneur : rien à faire.
create or replace function public.delete_scene_note(p_token text, p_table uuid, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.scene_notes_master(p_token, p_table, true);
  delete from public.scene_notes where id = p_id and table_id = p_table;
  perform public.number_scene_notes(p_table);
  return public.scene_notes_json(p_table);
end;
$$;

-- p_ids : toutes les notes d'un scénario et d'une zone, dans leur nouvel ordre.
create or replace function public.order_scene_notes(p_token text, p_table uuid, p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scenario text;
  v_zone text;
begin
  perform public.scene_notes_master(p_token, p_table, true);
  select scenario, zone into v_scenario, v_zone from public.scene_notes where id = p_ids[1] and table_id = p_table;
  if not found or (select array_agg(n.id order by n.id) from public.scene_notes n
      where n.table_id = p_table and n.scenario = v_scenario and n.zone = v_zone)
    is distinct from (select array_agg(i order by i) from unnest(p_ids) i) then
    raise exception 'Les notes ont changé entre-temps : relisez-les avant de les ranger.';
  end if;
  update public.scene_notes n set position = o.rank
  from unnest(p_ids) with ordinality o(id, rank)
  where n.id = o.id and n.position <> o.rank;
  return public.scene_notes_json(p_table);
end;
$$;

-- Les notes d'un fichier, dans son ordre, à la suite de celles de la table. p_replace : celles des mêmes scénarios et des mêmes
-- zones partent d'abord. Toutes, ou aucune : ce qui ne va pas dans l'une d'elles la nomme (« Note 3 : … »).
create or replace function public.import_scene_notes(p_token text, p_table uuid, p_notes jsonb, p_replace boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_notes jsonb[] := '{}';
  v_note jsonb;
  v_index integer := 0;
begin
  perform public.scene_notes_master(p_token, p_table, true);
  if p_notes is null or jsonb_typeof(p_notes) <> 'array' or jsonb_array_length(p_notes) = 0 then
    raise exception 'Aucune note à importer.';
  end if;
  if jsonb_array_length(p_notes) > 500 then
    raise exception 'Une table garde 500 notes de scène au plus.';
  end if;
  for v_note in select e.value from jsonb_array_elements(p_notes) with ordinality e order by e.ordinality loop
    v_index := v_index + 1;
    begin
      v_notes := array_append(v_notes, public.clean_scene_note(v_note));
    exception when raise_exception then
      raise exception 'Note % : %', v_index, sqlerrm;
    end;
  end loop;
  if coalesce(p_replace, false) then
    delete from public.scene_notes n
    where n.table_id = p_table
      and exists (select 1 from unnest(v_notes) c where c ->> 'scenario' = n.scenario and c ->> 'zone' = n.zone);
  end if;
  if (select count(*) from public.scene_notes where table_id = p_table) + cardinality(v_notes) > 500 then
    raise exception 'Une table garde 500 notes de scène au plus.';
  end if;
  insert into public.scene_notes (table_id, scenario, zone, position, title, spoken, secret)
  select p_table, c.note ->> 'scenario', c.note ->> 'zone', 1000000 + c.rank, c.note ->> 'title', c.note ->> 'spoken', c.note ->> 'secret'
  from unnest(v_notes) with ordinality c(note, rank);
  perform public.number_scene_notes(p_table);
  return public.scene_notes_json(p_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Droits : les fonctions du site seulement.

revoke all on function public.is_note_zone(text), public.clean_note_text(text), public.note_text(jsonb, text), public.clean_scene_note(jsonb),
  public.scene_notes_json(uuid),
  public.number_scene_notes(uuid), public.scene_notes_master(text, uuid, boolean), public.list_scene_notes(text, uuid),
  public.save_scene_note(text, uuid, uuid, jsonb, integer), public.delete_scene_note(text, uuid, uuid),
  public.order_scene_notes(text, uuid, uuid[]), public.import_scene_notes(text, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.list_scene_notes(text, uuid), public.save_scene_note(text, uuid, uuid, jsonb, integer),
  public.delete_scene_note(text, uuid, uuid), public.order_scene_notes(text, uuid, uuid[]),
  public.import_scene_notes(text, uuid, jsonb, boolean) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
