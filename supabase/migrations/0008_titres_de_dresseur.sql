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
