-- 0028 (01/01/2027) : un meneur envoie le texte à dire d'une note de scène dans le journal. Peut être rejoué sans erreur. À coller
-- après la 0027.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier : le texte à dire aux joueurs d'une note entre au journal de la table quand un meneur l'y envoie, et
-- seulement alors. Ni le titre de la note ni le texte du meneur n'y vont.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- Un texte dit aux joueurs s'inscrit au journal de la table (« scene »).
alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp', 'battle', 'shop', 'zone', 'pc', 'clock', 'scene'));

-- Le texte à dire d'une note, au journal de la table, pour tous ses membres. Ni le titre ni le texte du meneur n'y vont : ils
-- peuvent dévoiler la suite. p_version : celle que le meneur a sous les yeux ; il n'envoie pas un texte qu'il n'a pas lu.
create or replace function public.tell_scene_note(p_token text, p_table uuid, p_id uuid, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.scene_notes_master(p_token, p_table, true);
  v_note public.scene_notes%rowtype;
begin
  select * into v_note from public.scene_notes where id = p_id and table_id = p_table;
  if not found then
    raise exception 'Cette note n''existe plus.';
  end if;
  if p_version is distinct from v_note.version then
    raise exception 'Cette note a été modifiée entre-temps.' using errcode = 'UN005';
  end if;
  if v_note.spoken = '' then
    raise exception 'Cette note n''a rien à dire aux joueurs.';
  end if;
  insert into public.table_events (table_id, author_id, type, payload)
  values (p_table, v_user, 'scene', jsonb_build_object('spoken', v_note.spoken));
  return public.scene_notes_json(p_table);
end;
$$;

revoke all on function public.tell_scene_note(text, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.tell_scene_note(text, uuid, uuid, integer) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
