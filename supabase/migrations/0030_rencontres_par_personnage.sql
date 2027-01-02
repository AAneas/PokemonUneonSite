-- 0030 (01/01/2027) : une rencontre par personnage, les Pokémon qui restent sur la carte, le menu d'un Pokémon visible, l'objet au sol,
-- le Miel, le Doux Parfum, la Repousse et le titre Pokéfan. Peut être rejoué sans erreur. À coller après la 0029.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. chaque personnage a sa rencontre : plusieurs durent à la fois à une table, et un combat peut en réunir plusieurs ;
--   2. un Pokémon que son personnage fuit reste visible, avec les PV qu'il a, jusqu'à ce que la table quitte la zone ;
--   3. un Pokémon visible peut recevoir une Baie Nanab (+15 à la capture) ou être capstické : le meneur dit ce que ça donne ;
--   4. chaque jour de jeu, un objet attend par terre dans la zone où est la table ; une fois sur dix, c'est le Pokémon qui lui ressemble ;
--   5. le Miel et Doux Parfum font venir un Pokémon visible de plus ; la Repousse évite la rencontre obligatoire d'une Route ;
--   6. le titre Pokéfan donne une plage bonus aux Pokémon rares des hautes herbes : le quart des Pokémon évolués les moins probables de la
--      zone, et ceux qui ne se trouvent dans aucune autre zone.
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Ce que la base garde de plus

-- Une rencontre en cours par personnage, et non plus par table. Celle que personne n'a faite (lancée pour toute la table) n'a pas de
-- personnage.
drop index if exists public.table_encounters_active;
create unique index table_encounters_active on public.table_encounters (table_id, met_by) where state = 'active';

-- fed_at : il a mangé une Baie Nanab ; son bonus compte les 15 points. capstick : le niveau du Capstick qui l'a contrôlé, dont il garde le
-- bonus de capture. carries : l'objet au sol qu'il était, qu'il laisse une fois battu ou capturé.
alter table public.table_encounters
  add column if not exists fed_at timestamptz,
  add column if not exists capstick integer check (capstick between 0 and 4),
  add column if not exists carries text;

-- Sur la carte, en plus des deux Pokémon visibles du jour (n), qui n'y restent que ce jour-là : ceux que fait venir un personnage
-- (Miel, Doux Parfum), sans numéro ; et ceux que leur personnage a fuis (left_behind), qui attendent que la table quitte la zone. Un
-- Pokémon fui garde l'identifiant de sa rencontre, son endroit, ses PV, son statut, son bonus et ce qu'il a déjà troqué. hurt_at : depuis
-- quand il les a.
-- held_by : le personnage dont le Capstick le contrôle ; tried_by : celui qui essaie, avant que le meneur dise ce que ça donne.
alter table public.map_pokemon alter column n drop not null;
alter table public.map_pokemon
  add column if not exists place text not null default 'visible' check (place in ('herbes', 'visible', 'eau')),
  add column if not exists spot_x integer,
  add column if not exists spot_y integer,
  add column if not exists left_behind boolean not null default false,
  add column if not exists hp integer check (hp >= 0),
  add column if not exists status text,
  add column if not exists bonus integer not null default 0 check (bonus between -100 and 100),
  add column if not exists hurt_at timestamptz,
  add column if not exists fed_at timestamptz,
  add column if not exists capstick integer check (capstick between 0 and 4),
  add column if not exists capstick_at timestamptz,
  add column if not exists held_by uuid references public.characters (id) on delete set null,
  add column if not exists tried_by uuid references public.characters (id) on delete set null,
  add column if not exists carries text,
  add column if not exists bartered text[] not null default '{}',
  add column if not exists created_at timestamptz not null default now();
create index if not exists map_pokemon_held on public.map_pokemon (held_by) where held_by is not null;
create index if not exists map_pokemon_tried on public.map_pokemon (tried_by) where tried_by is not null;

-- repelled_at : sa Repousse agit, jusqu'à ce que la table quitte la zone. Un personnage qui n'a pas encore bougé n'a pas d'endroit.
alter table public.map_places add column if not exists repelled_at timestamptz;
alter table public.map_places alter column x drop not null;
alter table public.map_places alter column y drop not null;

-- L'objet au sol d'une zone, un jour de jeu. taken_at : ramassé, ou parti avec le Pokémon que c'était.
create table if not exists public.map_items (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables (id) on delete cascade,
  zone text not null check (zone <> '' and public.is_note_zone(zone)),
  day integer not null,
  item text not null check (char_length(item) between 1 and 60),
  taken_at timestamptz,
  taken_by uuid references public.characters (id) on delete set null,
  unique (table_id, zone, day)
);
create index if not exists map_items_taken on public.map_items (taken_by) where taken_by is not null;

-- Les Pokémon qui ressemblent à un objet (§7 du document) ; condition : ce qu'il doit être, ou la météo qu'il faut.
create table if not exists public.ground_forms (
  item text not null check (char_length(item) between 1 and 60),
  form_id text not null check (char_length(form_id) between 1 and 40),
  condition text not null default '' check (condition in ('', 'chromatique', 'non chromatique', 'mâle', 'Grêle')),
  primary key (item, form_id)
);
alter table public.map_items enable row level security;
alter table public.ground_forms enable row level security;
revoke all on public.map_items, public.ground_forms from public, anon, authenticated;

-- <objets au sol>
-- 36 objets, 192 Pokémon.
delete from public.ground_forms;
insert into public.ground_forms (item, form_id, condition) values
('Baie Nanab', 'U618', ''),
('Baie Ceriz', 'U761', ''),
('Baie Ceriz', '0420', ''),
('Baie Ceriz', 'U420', ''),
('Baie Ceriz', '0421', ''),
('Baie Ceriz', 'U421', ''),
('Baie Ceriz', '0840', ''),
('Baie Oran', 'U659', ''),
('Baie Nanab', 'U659', ''),
('Baie Fraive', 'U659', ''),
('Baie Ceriz', 'U659', ''),
('Baie Oran', '0819', ''),
('Baie Nanab', '0819', ''),
('Baie Fraive', '0819', ''),
('Baie Ceriz', '0819', ''),
('Baie Oran', 'U660', ''),
('Baie Sitrus', 'U660', ''),
('Baie Nanab', 'U660', ''),
('Baie Fraive', 'U660', ''),
('Baie Ceriz', 'U660', ''),
('Baie Prine', 'U660', ''),
('Petit Champignon', '0590', ''),
('Petit Champignon', '0755', ''),
('Petit Champignon', '0948', ''),
('Petit Champignon', 'U590', ''),
('Petit Champignon', 'U755', ''),
('Petit Champignon', '0285', ''),
('Petit Champignon', 'U285', ''),
('Petit Champignon', '0047', ''),
('Gros Champignon', '0591', ''),
('Gros Champignon', '0756', ''),
('Gros Champignon', '0986', ''),
('Gros Champignon', '0949', ''),
('Gros Champignon', 'U591', ''),
('Gros Champignon', 'U756', ''),
('Gros Champignon', 'U986', ''),
('Gros Champignon', '0047', ''),
('Perle', '0557', ''),
('Perle', '0366', ''),
('Perle', 'U366', ''),
('Perle', '0090', ''),
('Perle', 'U90M', ''),
('Perle', 'U764', ''),
('Grande Perle', '0558', ''),
('Grande Perle', '0091', ''),
('Grande Perle', 'U91', ''),
('Grande Perle', '0325', ''),
('Poké Ball', '0590', ''),
('Poké Ball', '0591', ''),
('Poké Ball', 'U590', ''),
('Poké Ball', 'U591', ''),
('Poké Ball', '0618Ga', ''),
('Poké Ball', '0100', ''),
('Poké Ball', '0101', ''),
('Poké Ball', '0100H', ''),
('Poké Ball', 'U101m', ''),
('Potion', 'U223', ''),
('Potion', '0568', ''),
('Potion', 'U568', ''),
('Poussière d''Étoile', 'U173', ''),
('Poussière d''Étoile', '0120', ''),
('Poussière d''Étoile', 'U120', ''),
('Poussière d''Étoile', 'U216', ''),
('Poussière d''Étoile', 'U216N', ''),
('Poussière d''Étoile', 'U698', ''),
('Rappel Max', '0121', ''),
('Morceau d''Étoile', '0121', ''),
('Rappel Max', 'U121', ''),
('Morceau d''Étoile', 'U121', ''),
('Rappel Max', 'U699', ''),
('Morceau d''Étoile', 'U699', ''),
('Épice bonus', '0951', ''),
('Épice bonus', '0952', ''),
('Épice bonus', 'U420', ''),
('Épice bonus', 'U152', ''),
('Miel', '0415', ''),
('Miel', 'U415', ''),
('Super Bonbon', 'U999', ''),
('Super Bonbon', 'U999N', ''),
('Pépite', '0999', ''),
('Pépite', '0953', 'chromatique'),
('Pépite', 'U599', 'non chromatique'),
('Maxi Pépite', '1000', ''),
('Maxi Pépite', 'U600', 'non chromatique'),
('Maxi Pépite', '0562', ''),
('Morceau de Comète', '0774', ''),
('Morceau de Comète', 'U774', ''),
('Morceau de Comète', 'U774+1', ''),
('Os Rare', 'U7', ''),
('Os Rare', 'U167', ''),
('Os Rare', 'U213', ''),
('Os Rare', 'U246', ''),
('Os Rare', 'U261', 'mâle'),
('Os Rare', 'U262', 'mâle'),
('Os Rare', 'U318', ''),
('Os Rare', '0104', ''),
('Os Rare', '0105', ''),
('Os Rare', 'U349M', ''),
('Os Rare', 'U629', ''),
('Os Rare', '0629', ''),
('Os Rare', 'U775', ''),
('Os Rare', 'U778', ''),
('Os Rare', 'U778+1', ''),
('Os Rare', 'U909', ''),
('Os Rare', '0105A', ''),
('Os Rare', '0355', ''),
('Sachet Senteur', '0048', ''),
('Sachet Senteur', '0109', ''),
('Sachet Senteur', '0682', ''),
('Sachet Senteur', '0684', ''),
('Bloc de Tourbe', 'U298m', ''),
('Bloc de Tourbe', 'U183m', ''),
('Bloc de Tourbe', '0050', ''),
('Bloc de Tourbe', '0050A', ''),
('Bloc de Tourbe', '0194P', ''),
('Bloc de Tourbe', '0449', ''),
('Bloc de Tourbe', '0769', ''),
('Bloc de Tourbe', '0770', ''),
('Pierre Eau', '0060', ''),
('Pierre Eau', 'U60', ''),
('Roche Royale', 'U80M', ''),
('Peau Métal', 'U100m', ''),
('Peau Métal', 'U101m', ''),
('Peau Métal', 'U211', ''),
('Peau Métal', 'U273m', ''),
('Peau Métal', 'U293', ''),
('Peau Métal', 'U449m', ''),
('Peau Métal', 'U615', ''),
('Peau Métal', 'U686R', ''),
('Peau Métal', 'U406', ''),
('Peau Métal', '0436', ''),
('Peau Métal', '0599', ''),
('Peau Métal', '0616', ''),
('Pierre Ovale', 'U266', ''),
('Pierre Ovale', '0039', ''),
('Pierre Ovale', '0351', ''),
('Pierre Ovale', '0777', ''),
('Pierre Glace', 'U1', ''),
('Pierre Glace', 'U84', ''),
('Pierre Glace', 'U161', ''),
('Pierre Glace', 'U219', 'Grêle'),
('Pierre Glace', 'U234-1', ''),
('Pierre Glace', 'S246', ''),
('Pierre Glace', 'S247', ''),
('Pierre Glace', 'U328', ''),
('Pierre Glace', 'U387', ''),
('Pierre Glace', 'U412', ''),
('Pierre Glace', 'U417', ''),
('Pierre Glace', '0615', ''),
('Pierre Glace', 'U703', 'non chromatique'),
('Pierre Glace', 'U704', ''),
('Pierre Glace', 'U722', ''),
('Pierre Glace', 'U769S', ''),
('Pierre Glace', 'U868', ''),
('Pierre Glace', '0872', ''),
('Pierre Glace', 'U872', 'non chromatique'),
('Pierre Glace', 'U932m', ''),
('Pierre Glace', '0027A', ''),
('Pierre Glace', '0028A', ''),
('Pierre Glace', '0554Ga', ''),
('Pierre Glace', '0582', ''),
('Pierre Glace', '0712', ''),
('Pierre Nuit', '0092', ''),
('Pierre Nuit', 'U92', ''),
('Pierre Nuit', '0789', ''),
('Pierre Nuit', 'U789', ''),
('Pierre Foudre', '0938', ''),
('Pierre Foudre', 'U938', ''),
('Pierre Lune', '0337', ''),
('Pierre Lune', 'U337', ''),
('Pierre Lune', 'U517', ''),
('Pierre Feu', '0338', ''),
('Pierre Feu', 'U338', ''),
('Pierre Feu', 'U396', ''),
('Pierre Feu', 'U703', 'chromatique'),
('Pierre Feu', 'S704', ''),
('Pierre Feu', 'U191f', ''),
('Pierre Feu', '0554', ''),
('Pierre Plante', '0069', ''),
('Pierre Plante', '0070', ''),
('Pierre Plante', 'U220', ''),
('Pierre Plante', 'U316', ''),
('Pierre Plante', 'U422S', ''),
('Pierre Plante', 'U535', ''),
('Pierre Plante', '0043', ''),
('Pierre Plante', 'U43', ''),
('Pierre Plante', 'U710', ''),
('Pierre Plante', '0764', ''),
('Pierre Plante', '0191', ''),
('Pierre Plante', '0270', ''),
('Pierre Plante', 'U270', ''),
('Pierre Plante', '0406', ''),
('Pierre Plante', '0540', ''),
('Pierre Plante', '0541', ''),
('Pierre Plante', '0548', ''),
('Pierre Plante', '0669', ''),
('Pierre Plante', '0670', ''),
('Pierre Plante', '0928', ''),
('Pierre Ovale', 'U27', ''),
('Pierre Foudre', 'U27', ''),
('Pierre Aube', 'U27', ''),
('Pierre Feu', 'U27', ''),
('Pierre Eau', 'U27', ''),
('Pierre Plante', 'U27', ''),
('Pierre Éclat', 'U27', ''),
('Pierre Glace', 'U27', ''),
('Pierre Lune', 'U27', ''),
('Pierre Nuit', 'U27', ''),
('Pierre Ovale', 'U74', ''),
('Pierre Foudre', 'U74', ''),
('Pierre Aube', 'U74', ''),
('Pierre Feu', 'U74', ''),
('Pierre Eau', 'U74', ''),
('Pierre Plante', 'U74', ''),
('Pierre Éclat', 'U74', ''),
('Pierre Glace', 'U74', ''),
('Pierre Lune', 'U74', ''),
('Pierre Nuit', 'U74', ''),
('Pierre Ovale', '0074A', ''),
('Pierre Foudre', '0074A', ''),
('Pierre Aube', '0074A', ''),
('Pierre Feu', '0074A', ''),
('Pierre Eau', '0074A', ''),
('Pierre Plante', '0074A', ''),
('Pierre Éclat', '0074A', ''),
('Pierre Glace', '0074A', ''),
('Pierre Lune', '0074A', ''),
('Pierre Nuit', '0074A', ''),
('Pierre Ovale', '0524', ''),
('Pierre Foudre', '0524', ''),
('Pierre Aube', '0524', ''),
('Pierre Feu', '0524', ''),
('Pierre Eau', '0524', ''),
('Pierre Plante', '0524', ''),
('Pierre Éclat', '0524', ''),
('Pierre Glace', '0524', ''),
('Pierre Lune', '0524', ''),
('Pierre Nuit', '0524', ''),
('Pierre Ovale', 'U524', ''),
('Pierre Foudre', 'U524', ''),
('Pierre Aube', 'U524', ''),
('Pierre Feu', 'U524', ''),
('Pierre Eau', 'U524', ''),
('Pierre Plante', 'U524', ''),
('Pierre Éclat', 'U524', ''),
('Pierre Glace', 'U524', ''),
('Pierre Lune', 'U524', ''),
('Pierre Nuit', 'U524', ''),
('Pierre Ovale', 'U529', ''),
('Pierre Foudre', 'U529', ''),
('Pierre Aube', 'U529', ''),
('Pierre Feu', 'U529', ''),
('Pierre Eau', 'U529', ''),
('Pierre Plante', 'U529', ''),
('Pierre Éclat', 'U529', ''),
('Pierre Glace', 'U529', ''),
('Pierre Lune', 'U529', ''),
('Pierre Nuit', 'U529', ''),
('Pierre Ovale', 'U530', ''),
('Pierre Foudre', 'U530', ''),
('Pierre Aube', 'U530', ''),
('Pierre Feu', 'U530', ''),
('Pierre Eau', 'U530', ''),
('Pierre Plante', 'U530', ''),
('Pierre Éclat', 'U530', ''),
('Pierre Glace', 'U530', ''),
('Pierre Lune', 'U530', ''),
('Pierre Nuit', 'U530', ''),
('Pierre Ovale', 'U554', ''),
('Pierre Foudre', 'U554', ''),
('Pierre Aube', 'U554', ''),
('Pierre Feu', 'U554', ''),
('Pierre Eau', 'U554', ''),
('Pierre Plante', 'U554', ''),
('Pierre Éclat', 'U554', ''),
('Pierre Glace', 'U554', ''),
('Pierre Lune', 'U554', ''),
('Pierre Nuit', 'U554', ''),
('Pierre Ovale', '0837', ''),
('Pierre Foudre', '0837', ''),
('Pierre Aube', '0837', ''),
('Pierre Feu', '0837', ''),
('Pierre Eau', '0837', ''),
('Pierre Plante', '0837', ''),
('Pierre Éclat', '0837', ''),
('Pierre Glace', '0837', ''),
('Pierre Lune', '0837', ''),
('Pierre Nuit', '0837', ''),
('Pierre Ovale', 'U837', ''),
('Pierre Foudre', 'U837', ''),
('Pierre Aube', 'U837', ''),
('Pierre Feu', 'U837', ''),
('Pierre Eau', 'U837', ''),
('Pierre Plante', 'U837', ''),
('Pierre Éclat', 'U837', ''),
('Pierre Glace', 'U837', ''),
('Pierre Lune', 'U837', ''),
('Pierre Nuit', 'U837', ''),
('Pierre Ovale', '0838', ''),
('Pierre Foudre', '0838', ''),
('Pierre Aube', '0838', ''),
('Pierre Feu', '0838', ''),
('Pierre Eau', '0838', ''),
('Pierre Plante', '0838', ''),
('Pierre Éclat', '0838', ''),
('Pierre Glace', '0838', ''),
('Pierre Lune', '0838', ''),
('Pierre Nuit', '0838', ''),
('Pierre Ovale', 'U838', ''),
('Pierre Foudre', 'U838', ''),
('Pierre Aube', 'U838', ''),
('Pierre Feu', 'U838', ''),
('Pierre Eau', 'U838', ''),
('Pierre Plante', 'U838', ''),
('Pierre Éclat', 'U838', ''),
('Pierre Glace', 'U838', ''),
('Pierre Lune', 'U838', ''),
('Pierre Nuit', 'U838', ''),
('Pierre Ovale', 'U884-1', ''),
('Pierre Foudre', 'U884-1', ''),
('Pierre Aube', 'U884-1', ''),
('Pierre Feu', 'U884-1', ''),
('Pierre Eau', 'U884-1', ''),
('Pierre Plante', 'U884-1', ''),
('Pierre Éclat', 'U884-1', ''),
('Pierre Glace', 'U884-1', ''),
('Pierre Lune', 'U884-1', ''),
('Pierre Nuit', 'U884-1', ''),
('Pierre Ovale', '0302', ''),
('Pierre Foudre', '0302', ''),
('Pierre Aube', '0302', ''),
('Pierre Feu', '0302', ''),
('Pierre Eau', '0302', ''),
('Pierre Plante', '0302', ''),
('Pierre Éclat', '0302', ''),
('Pierre Glace', '0302', ''),
('Pierre Lune', '0302', ''),
('Pierre Nuit', '0302', ''),
('Pierre Ovale', '0703', ''),
('Pierre Foudre', '0703', ''),
('Pierre Aube', '0703', ''),
('Pierre Feu', '0703', ''),
('Pierre Eau', '0703', ''),
('Pierre Plante', '0703', ''),
('Pierre Éclat', '0703', ''),
('Pierre Glace', '0703', ''),
('Pierre Lune', '0703', ''),
('Pierre Nuit', '0703', ''),
('Pierre Ovale', '0932', ''),
('Pierre Foudre', '0932', ''),
('Pierre Aube', '0932', ''),
('Pierre Feu', '0932', ''),
('Pierre Eau', '0932', ''),
('Pierre Plante', '0932', ''),
('Pierre Éclat', '0932', ''),
('Pierre Glace', '0932', ''),
('Pierre Lune', '0932', ''),
('Pierre Nuit', '0932', '');
-- </objets au sol>

-- encounter_ids : les rencontres que réunit un combat ; encounter_id reste la première, pour les pages encore ouvertes.
alter table public.table_battles add column if not exists encounter_ids uuid[] not null default '{}';
update public.table_battles set encounter_ids = array[encounter_id] where encounter_id is not null and encounter_ids = '{}';

-- ---------------------------------------------------------------------------------------------------------
-- 2. Les tirages

-- Le bloc de rencontres d'un lieu de la zone, à l'heure et à la saison de la table : le scénario, le moment, la phase de la partie et la
-- saison ne comptent que s'il en dépend. Vide : rien ne se rencontre là à ce moment.
create or replace function public.encounter_block(p_table uuid, p_zone text, p_place text)
returns setof public.encounter_slots
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with here as (
    select t.scenario, case when 'apres-jeu' = any (t.discoveries) then 'apres' else 'avant' end as phase, public.table_moment(p_table) as moment
    from public.tables t where t.id = p_table
  ), chosen as (
    select s.scenario, s.period, s.phase, s.season
    from public.encounter_slots s cross join here h
    where s.zone = p_zone and s.place = p_place and s.scenario in ('', h.scenario) and s.period in ('', h.moment)
      and s.phase in ('', h.phase) and s.season in ('', public.current_season())
    order by (s.scenario <> '') desc, (s.period <> '') desc, (s.phase <> '') desc, (s.season <> '') desc
    limit 1
  )
  select s.* from public.encounter_slots s join chosen c
    on s.scenario = c.scenario and s.period = c.period and s.phase = c.phase and s.season = c.season
  where s.zone = p_zone and s.place = p_place;
$$;

-- Un même Pokémon, quels que soient son sexe, l'heure et la saison : Évoli de jour et Évoli de nuit n'en font qu'un. Sa forme de jour s'il
-- en a une, sinon celle de la saison, sans la lettre de son sexe.
create or replace function public.form_kind(p_form text)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select regexp_replace(coalesce((select f.day_form from public.day_night_forms() f where f.night_form = p_form limit 1),
    public.seasonal_form(p_form)), '[mf]$', '');
$$;

-- Les Pokémon rares d'un bloc, pour le titre Pokéfan (règle du 02/01/2027) : le quart de ses Pokémon évolués qui a les plus petites parts du
-- dé (un au moins, avec ceux qui ont la même part que le dernier du quart), et ceux qui ne se trouvent dans aucune autre zone.
create or replace function public.rare_forms(p_block public.encounter_slots[])
returns text[]
language sql
stable
set search_path = public, pg_temp
as $$
  with shares as (
    select s.form_id, sum(s.roll_max - s.roll_min + 1) as share, s.form_id in (select a.to_form from public.allowed_evolutions a) as evolved
    from unnest(p_block) s group by s.form_id
  ), ranked as (
    select share, row_number() over (order by share) as place, count(*) over () as many from shares where evolved
  ), elsewhere as materialized (
    select distinct public.form_kind(f.form_id) as kind
    from (select distinct o.form_id from public.encounter_slots o where o.zone <> (p_block[1]).zone) f
  )
  select coalesce(array_agg(s.form_id order by s.form_id), '{}') from shares s
  where (s.evolved and s.share <= (select r.share from ranked r where r.place = greatest(1, r.many / 4)))
    or public.form_kind(s.form_id) not in (select e.kind from elsewhere e);
$$;

-- Comme en 0029, avec la plage bonus du titre Pokéfan : un sixième du dé, pour les Pokémon rares des hautes herbes (comme « d140 au lieu de
-- d120 » pour Pokémon Ranger). Elle s'ajoute à celle du Capstick.
create or replace function public.draw_pokemon(p_table uuid, p_zone text, p_place text, p_type text, p_character uuid,
  out form_id text, out level integer, out sex text, out shiny boolean, out types text[], out restricted boolean, out season text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_capstick integer;
  v_block public.encounter_slots[];
  v_rare text[] := '{}';
  v_sides integer;
  v_sought integer := 0;
  v_fan integer := 0;
  v_roll integer;
  v_slot public.encounter_slots%rowtype;
begin
  -- Le type cherché au Capstick : un de ceux des badges de ce personnage, ou d'un personnage de la table, qui a le Capstick. Le plus
  -- amélioré de ces Capsticks compte.
  if p_type is not null then
    select max(coalesce(c.capstick_upgrades, 0)) into v_capstick
    from public.table_characters tc join public.characters c on c.id = tc.character_id
    where tc.table_id = p_table and (p_character is null or c.id = p_character)
      and c.capstick and not c.draft and p_type = any (public.badge_types(c.badges));
    if v_capstick is null then
      raise exception 'Le Capstick n''attire que les types des badges d''un personnage de la table qui l''a.';
    end if;
  end if;
  v_block := array(select s from public.encounter_block(p_table, p_zone, p_place) s);
  select max(s.roll_max) into v_sides from unnest(v_block) s;
  if v_sides is null then
    return;
  end if;
  -- Le dé du bloc, puis les plages bonus : celle du type cherché au Capstick, une part du dé qui dépend de son niveau ; celle du titre
  -- Pokéfan. Un résultat dans une plage bonus donne un des Pokémon qu'elle vise, chacun avec sa part habituelle ; sans aucun de
  -- ceux-là dans le bloc, elle ne compte pas.
  if p_type is not null and exists (select 1 from unnest(v_block) s where p_type = any (s.types)) then
    v_sought := greatest(1, round(v_sides * public.capstick_share(v_capstick) / 100.0)::integer);
  end if;
  if p_place = 'herbes' and exists (select 1 from public.characters c where c.id = p_character and c.title = 'Pokéfan') then
    v_rare := public.rare_forms(v_block);
    if v_rare <> '{}' then
      v_fan := greatest(1, round(v_sides / 6.0)::integer);
    end if;
  end if;
  v_roll := floor(random() * (v_sides + v_sought + v_fan))::integer + 1;
  select s.* into v_slot from unnest(v_block) s
  where case when v_roll <= v_sides then v_roll between s.roll_min and s.roll_max
    when v_roll <= v_sides + v_sought then p_type = any (s.types)
    else s.form_id = any (v_rare) end
  order by case when v_roll > v_sides then -ln(1 - random()) / (s.roll_max - s.roll_min + 1) end
  limit 1;
  if v_slot.form_id is null then
    return;
  end if;
  -- Larveyette, Couverdure et Manternel se rencontrent sous la forme de la saison en cours, avec ses types, quelle que soit la forme
  -- écrite dans le bloc (demande du 28/12/2026) ; ceux qui ont une forme de jour et une de nuit, sous celle de l'heure.
  sex := case when v_slot.female_ratio is null then null when random() < v_slot.female_ratio then 'f' else 'm' end;
  form_id := public.hour_form(public.seasonal_form(v_slot.form_id), sex, public.table_moment(p_table) = 'nuit');
  types := public.hour_types(form_id, public.seasonal_types(v_slot.form_id, v_slot.types));
  level := v_slot.level;
  shiny := floor(random() * 1000)::integer + 1 = 777;
  restricted := v_slot.restricted;
  season := v_slot.season;
end;
$$;

-- Une fois sur dix, l'objet au sol est le Pokémon qui lui ressemble (décision du 31/12/2026).
create or replace function public.ground_chance()
returns numeric
language sql
immutable
set search_path = public, pg_temp
as $$
  select 0.1;
$$;

-- Le Pokémon que peut être un objet au sol : un de ceux qui lui ressemblent et qui se rencontrent dans la zone à ce moment, dans les hautes
-- herbes, à découvert ou dans l'eau, chacun avec sa part habituelle. Sans form_id : aucun.
create or replace function public.draw_ground(p_table uuid, p_zone text, p_item text,
  out form_id text, out level integer, out sex text, out shiny boolean, out types text[], out restricted boolean, out season text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_night boolean := public.table_moment(p_table) = 'nuit';
  v_hail boolean := coalesce((select t.weather = 'Grêle' from public.tables t where t.id = p_table), false);
  v_shiny boolean := floor(random() * 1000)::integer + 1 = 777;
  v_found record;
begin
  select s.form_id, s.level, s.types, s.restricted, s.season, s.female_ratio, g.condition into v_found
  from (values ('herbes'), ('visible'), ('eau')) p (place)
  cross join lateral public.encounter_block(p_table, p_zone, p.place) s
  cross join lateral (
    select f.condition from public.ground_forms f
    where f.item = p_item and f.form_id in (s.form_id, public.hour_form(public.seasonal_form(s.form_id), null, v_night)) limit 1) g
  where case g.condition when 'chromatique' then v_shiny when 'non chromatique' then not v_shiny when 'Grêle' then v_hail
    when 'mâle' then coalesce(s.female_ratio, 0) < 1 else true end
  order by -ln(1 - random()) * s.sides / (s.roll_max - s.roll_min + 1)
  limit 1;
  if not found then
    return;
  end if;
  shiny := v_shiny;
  sex := case when v_found.female_ratio is null then null
    when v_found.condition <> 'mâle' and random() < v_found.female_ratio then 'f' else 'm' end;
  form_id := public.hour_form(public.seasonal_form(v_found.form_id), sex, v_night);
  types := public.hour_types(form_id, public.seasonal_types(v_found.form_id, v_found.types));
  level := v_found.level;
  restricted := v_found.restricted;
  season := v_found.season;
end;
$$;

-- Comme en 0029, avec l'objet au sol du jour, tiré parmi ceux que laissent les Pokémon de la zone.
create or replace function public.fill_map(p_table uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.draw_visible(p_table, h.zone, h.day, g.place)
  from (select public.table_zone(p_table) as zone, public.table_day(p_table) as day) h cross join generate_series(1, 2) g (place)
  where not exists (select 1 from public.map_pokemon m where m.table_id = p_table and m.zone = h.zone and m.day = h.day and m.n = g.place);
  insert into public.map_items (table_id, zone, day, item)
  select p_table, h.zone, h.day, i.item
  from (select public.table_zone(p_table) as zone, public.table_day(p_table) as day) h
  cross join lateral (select public.draw_drop(h.zone, null) as item) i
  where i.item is not null and not exists (select 1 from public.map_items m where m.table_id = p_table and m.zone = h.zone and m.day = h.day)
  on conflict (table_id, zone, day) do nothing;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Ce qui est visible sur la carte

-- Les Pokémon visibles de la zone où est la table : ceux du jour, et ceux que leur personnage a fuis.
create or replace function public.in_sight(p_table uuid)
returns setof public.map_pokemon
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.* from public.map_pokemon m
  where m.table_id = p_table and m.zone = public.table_zone(p_table) and m.gone_at is null and (m.left_behind or m.day = public.table_day(p_table));
$$;

-- Relancée, la rencontre d'un Pokémon de la carte en met un autre à sa place, en pleine forme ; l'objet au sol qu'il était reste avec le
-- nouveau. Rien ne change si rien ne se rencontre là.
create or replace function public.redraw_visible(p_pokemon uuid, p_character uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.map_pokemon m set form_id = d.form_id, level = d.level, sex = d.sex, shiny = d.shiny, types = d.types, restricted = d.restricted,
    hp = null, status = null, bonus = 0, hurt_at = null, fed_at = null, capstick = null, capstick_at = null, held_by = null, tried_by = null,
    bartered = '{}'
  from (select d.* from public.map_pokemon o cross join lateral public.draw_pokemon(o.table_id, o.zone, o.place, null, p_character) d where o.id = p_pokemon) d
  where m.id = p_pokemon and d.form_id is not null;
$$;

-- Un Pokémon que son personnage quitte reste sur la carte comme il est, s'il tient encore debout : celui qui y était déjà, à sa place ; celui
-- des hautes herbes ou de l'eau, là où il a été rencontré. Dit s'il reste.
create or replace function public.stay_on_map(p_encounter uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_encounter public.table_encounters%rowtype;
  v_status text;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter;
  if coalesce(v_encounter.hp, 1) <= 0 then
    return false;
  end if;
  -- La confusion, l'amour et la malédiction ne durent que le temps d'un combat.
  v_status := case when v_encounter.status in ('Brûlure', 'Gel', 'Paralysie', 'Poison', 'Poison grave', 'Sommeil') then v_encounter.status end;
  if v_encounter.visible_id is not null then
    update public.map_pokemon set form_id = v_encounter.form_id, level = v_encounter.level, hp = v_encounter.hp, status = v_status,
      bonus = v_encounter.bonus, hurt_at = now(), fed_at = v_encounter.fed_at, bartered = v_encounter.bartered
    where id = v_encounter.visible_id and gone_at is null;
    return found;
  end if;
  insert into public.map_pokemon (id, table_id, zone, day, left_behind, place, spot_x, spot_y, form_id, level, sex, shiny, types, restricted,
    hp, status, bonus, hurt_at, fed_at, carries, bartered, created_at)
  select v_encounter.id, v_encounter.table_id, v_encounter.zone, public.table_day(v_encounter.table_id), true, v_encounter.place,
    v_encounter.spot_x, v_encounter.spot_y, v_encounter.form_id, v_encounter.level, v_encounter.sex, v_encounter.shiny, v_encounter.types,
    v_encounter.restricted, v_encounter.hp, v_status, v_encounter.bonus, now(), v_encounter.fed_at, v_encounter.carries,
    v_encounter.bartered, v_encounter.created_at
  where v_encounter.zone = public.table_zone(v_encounter.table_id) and public.is_note_zone(v_encounter.zone)
  on conflict (id) do nothing;
  return found;
end;
$$;

-- Comme en 0029. La table quitte une zone : les rencontres qui y duraient finissent, sauf celles d'un combat en cours ; les Pokémon laissés là
-- s'en vont ; les Capsticks ne contrôlent plus rien.
create or replace function public.follow_table_day()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_zone text := coalesce(new.zone, public.start_zone(new.scenario));
begin
  if tg_op = 'UPDATE' then
    if coalesce(old.zone, public.start_zone(old.scenario)) <> v_zone then
      update public.table_encounters e set state = 'ended', ended_at = now(), awaiting = false, throw_requests = '[]'::jsonb
      where e.table_id = new.id and e.state = 'active' and e.zone <> v_zone
        and not exists (select 1 from public.table_battles b where e.id = any (b.encounter_ids) and not b.closed and b.ended_at is null);
      update public.map_pokemon set gone_at = now() where table_id = new.id and left_behind and gone_at is null and zone <> v_zone;
      update public.map_pokemon set held_by = null, tried_by = null where table_id = new.id and (held_by is not null or tried_by is not null);
    end if;
  end if;
  perform public.fill_map(new.id);
  return null;
end;
$$;

-- Comme en 0029. Un retour à un point de restauration ramène aussi l'objet ramassé depuis, et défait ce qui est arrivé aux Pokémon de la
-- carte ; ceux qui y sont venus depuis le point s'en vont.
create or replace function public.bring_visible_back()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_at timestamptz := (new.payload ->> 'pointAt')::timestamptz;
begin
  delete from public.map_pokemon where table_id = new.table_id and n is null and created_at > v_at;
  update public.map_pokemon set gone_at = null where table_id = new.table_id and gone_at > v_at;
  update public.map_pokemon set hp = null, status = null, hurt_at = null, bartered = '{}', bonus = case when fed_at is null then 0 else 15 end
  where table_id = new.table_id and hurt_at > v_at;
  update public.map_pokemon set fed_at = null, bonus = greatest(0, bonus - 15) where table_id = new.table_id and fed_at > v_at;
  update public.map_pokemon set capstick = null, capstick_at = null, held_by = null where table_id = new.table_id and capstick_at > v_at;
  update public.map_pokemon set tried_by = null where table_id = new.table_id and tried_by is not null;
  update public.map_items set taken_at = null, taken_by = null where table_id = new.table_id and taken_at > v_at;
  update public.map_places set repelled_at = null where table_id = new.table_id and repelled_at > v_at;
  return null;
end;
$$;

-- Comme en 0029, avec l'objet au sol (il dit au site que la base a cette migration), les combats en cours et leurs rencontres, les
-- personnages dont la Repousse agit, et ce que le menu d'un Pokémon visible doit savoir : son endroit, sa Baie Nanab, le niveau du
-- Capstick qui l'a contrôlé, qui le contrôle et qui essaie.
create or replace function public.table_map(p_token text, p_table uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_zone text := public.table_zone(p_table);
  v_visited text[] := public.visited_zones(p_table);
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return (select jsonb_build_object('zone', v_zone, 'visited', to_jsonb(v_visited), 'cameFrom', t.came_from, 'weather', t.weather,
      'masterOnline', public.master_online(p_table, v_user),
      'mapVersion', coalesce((select z.version from public.zone_maps z where z.table_id = p_table and z.zone = v_zone), 0),
      'places', coalesce((
        select jsonb_agg(jsonb_build_object('characterId', m.character_id, 'zone', m.zone, 'x', m.x, 'y', m.y, 'searched', m.searched)
          order by m.character_id)
        from public.map_places m join public.characters c on c.id = m.character_id
        where m.table_id = p_table and m.x is not null and case when c.npc then v_master or m.zone = any (v_visited) else m.zone = v_zone end
          and p_table in (select public.character_tables(m.character_id))), '[]'::jsonb),
      'repelled', coalesce((
        select jsonb_agg(m.character_id order by m.character_id) from public.map_places m
        where m.table_id = p_table and m.zone = v_zone and m.repelled_at is not null), '[]'::jsonb),
      'fighting', coalesce((
        select jsonb_agg(distinct f.id) from public.table_battles b cross join unnest(b.characters) f (id)
        where b.table_id = p_table and not b.closed and b.ended_at is null), '[]'::jsonb),
      'fights', coalesce((
        select jsonb_agg(jsonb_build_object('characters', to_jsonb(b.characters), 'encounters', to_jsonb(b.encounter_ids)) order by b.created_at, b.id)
        from public.table_battles b where b.table_id = p_table and not b.closed and b.ended_at is null), '[]'::jsonb),
      'ground', (select jsonb_build_object('id', i.id, 'item', i.item) from public.map_items i
        where i.table_id = p_table and i.zone = v_zone and i.day = public.table_day(p_table) and i.taken_at is null),
      'pokemon', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'formId', f.id, 'level', m.level, 'sex', m.sex, 'shiny', m.shiny,
            'types', case when v_master or public.knows_species(v_user, p_table, f.id) then to_jsonb(public.hour_types(f.id, m.types)) end,
            'place', m.place, 'spot', case when m.spot_x is not null and m.spot_y is not null then jsonb_build_object('x', m.spot_x, 'y', m.spot_y) end,
            'left', m.left_behind, 'fed', m.fed_at is not null, 'capstick', m.capstick, 'heldBy', m.held_by, 'triedBy', m.tried_by)
          order by m.n nulls last, m.created_at, m.id)
        from public.in_sight(p_table) m
        cross join lateral (select public.hour_form(m.form_id, m.sex, public.table_moment(p_table) = 'nuit') as id) f), '[]'::jsonb))
    from public.tables t where t.id = p_table);
end;
$$;

-- Comme en 0029, avec la Baie Nanab, le Capstick et l'objet que le Pokémon était.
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
    'rerollRequest', e.reroll_request, 'throws', e.throws, 'lastThrow', e.last_throw, 'bartered', to_jsonb(e.bartered),
    'turnThrows', coalesce(e.turn_throws, '[]'::jsonb),
    'throwRequests', (select coalesce(jsonb_agg(r.value - 'moves' order by r.ordinality), '[]'::jsonb)
      from jsonb_array_elements(e.throw_requests) with ordinality r),
    'capturedPokemonId', case when e.state = 'captured' then e.pokemon_id end, 'state', e.state,
    'capturedBy', e.captured_by, 'capturedByName', (select c.sheet ->> 'name' from public.characters c where c.id = e.captured_by),
    'metBy', e.met_by, 'metByName', (select c.sheet ->> 'name' from public.characters c where c.id = e.met_by),
    'spot', case when e.spot_x is not null and e.spot_y is not null then jsonb_build_object('x', e.spot_x, 'y', e.spot_y) end,
    'mandatory', e.from_x is not null, 'visibleId', e.visible_id,
    'fed', e.fed_at is not null, 'capstick', e.capstick, 'carries', e.carries,
    'loot', e.loot,
    'createdAt', e.created_at, 'endedAt', e.ended_at)
    || case when m.master or x.expertise <> 'debutant' then jsonb_build_object('hpPercent', round(100 * h.share)::integer)
      -- Les mots et les seuils du site (hpText, src/domain/character.ts).
      else jsonb_build_object('hpWord', case when h.share <= 0 then 'K.O.' when h.share > 0.5 then 'En pleine forme'
        when h.share > 0.2 then 'Fatigué' else 'À bout de forces' end) end
    || case when m.master or x.expertise = 'expert' then jsonb_build_object('hp', e.hp, 'maxHp', e.max_hp) else '{}'::jsonb end
    || case when m.master then jsonb_build_object('bonus', e.bonus, 'wantsToJoin', e.wants_to_join) else '{}'::jsonb end
  from public.table_encounters e
  cross join lateral (select public.is_master_of(p_user, e.table_id) as master) m
  cross join lateral (select m.master or public.knows_species(p_user, e.table_id, e.form_id) as known) k
  cross join lateral (select case when e.max_hp is null then 1.0 else least(coalesce(e.hp, e.max_hp), e.max_hp)::numeric / e.max_hp end as share) h
  cross join lateral (select coalesce((
    select c.expertise from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    where tm.table_id = e.table_id and tm.user_id = p_user), 'debutant') as expertise) x
  where e.id = p_id;
$$;

-- Comme en 0029, pour tout Pokémon visible.
create or replace function public.scan_pokemon(p_token text, p_pokemon uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_one public.map_pokemon%rowtype;
  v_form text;
begin
  select s.* into v_one from public.map_pokemon m join public.table_memberships t on t.table_id = m.table_id and t.user_id = v_user
  cross join lateral public.in_sight(m.table_id) s
  where m.id = p_pokemon and s.id = m.id;
  if v_one.id is null then
    raise exception 'Ce Pokémon n''est pas visible : le scanner ne le voit pas.';
  end if;
  v_form := public.hour_form(v_one.form_id, v_one.sex, public.table_moment(v_one.table_id) = 'nuit');
  perform public.scan_species(v_user, v_one.table_id, v_form);
  return jsonb_build_object('species', v_form);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Les rencontres, une par personnage

-- La rencontre en cours d'un personnage ; p_character null : celle qui a été lancée pour toute la table.
create or replace function public.meets(p_table uuid, p_character uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.table_encounters
    where table_id = p_table and state = 'active' and met_by is not distinct from p_character);
$$;

-- Comme en 0029, à la place de celle que ce personnage faisait encore, sauf si un combat est en cours contre elle ; celles des autres
-- durent. Un Pokémon de la carte garde ses PV, son statut, son bonus et ce que le Capstick lui a fait.
create or replace function public.begin_encounter(p_user uuid, p_met public.table_encounters)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_base integer := public.form_base_hp(p_met.form_id);
  v_max integer := case when v_base is not null then greatest(1, public.max_hp(v_base, p_met.level)) end;
  v_id uuid;
begin
  if exists (select 1 from public.table_encounters e join public.table_battles b on e.id = any (b.encounter_ids) and not b.closed and b.ended_at is null
      where e.table_id = p_met.table_id and e.state = 'active' and e.met_by is not distinct from p_met.met_by) then
    raise exception 'La rencontre à remplacer est en plein combat : il faut attendre la fin de ce combat.';
  end if;
  update public.table_encounters set state = 'ended', ended_at = now()
  where table_id = p_met.table_id and state = 'active' and met_by is not distinct from p_met.met_by;
  -- Relancé une fois battu, un Pokémon visible a laissé sa place à un autre, qui est bien là. Celui qu'on affronte n'est plus contrôlé.
  update public.map_pokemon set gone_at = null, held_by = null, tried_by = null where id = p_met.visible_id;
  update public.map_pokemon set tried_by = null where table_id = p_met.table_id and tried_by = p_met.met_by;
  insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, sex, shiny, types, restricted,
    max_hp, hp, status, bonus, started_by, met_by, spot_x, spot_y, from_x, from_y, visible_id, fed_at, capstick, carries, bartered)
  values (p_met.table_id, p_met.zone, p_met.place, public.table_moment(p_met.table_id), p_met.season, p_met.form_id, p_met.level, p_met.sex,
    p_met.shiny, p_met.types, p_met.restricted, v_max, case when p_met.hp < v_max then p_met.hp end, p_met.status, coalesce(p_met.bonus, 0),
    p_user, p_met.met_by, p_met.spot_x, p_met.spot_y, p_met.from_x, p_met.from_y, p_met.visible_id, p_met.fed_at, p_met.capstick, p_met.carries,
    coalesce(p_met.bartered, '{}'))
  returning id into v_id;
  insert into public.table_events (table_id, author_id, type, payload)
  select e.table_id, p_user, 'encounter', jsonb_build_object('action', 'start', 'formId', e.form_id, 'level', e.level,
      'shiny', e.shiny, 'place', e.place)
    || case when c.id is not null then jsonb_build_object('characterName', coalesce(c.sheet ->> 'name', '')) else '{}'::jsonb end
  from public.table_encounters e left join public.characters c on c.id = e.met_by where e.id = v_id;
  perform public.mark_pokedex_seen(p_user, p_met.table_id, p_met.form_id);
  return v_id;
end;
$$;

-- Comme en 0029, avec l'état où il est.
create or replace function public.meet_visible(p_user uuid, p_pokemon uuid, p_character uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_one public.map_pokemon%rowtype;
  v_met public.table_encounters%rowtype;
begin
  select * into v_one from public.map_pokemon where id = p_pokemon;
  v_met.table_id := v_one.table_id;
  v_met.zone := v_one.zone;
  v_met.place := v_one.place;
  v_met.season := public.current_season();
  v_met.form_id := public.hour_form(v_one.form_id, v_one.sex, public.table_moment(v_one.table_id) = 'nuit');
  v_met.level := v_one.level;
  v_met.sex := v_one.sex;
  v_met.shiny := v_one.shiny;
  v_met.types := public.hour_types(v_met.form_id, v_one.types);
  v_met.restricted := v_one.restricted;
  v_met.hp := public.hp_in_form(v_one.hp, v_one.form_id, v_met.form_id, v_one.level, null);
  v_met.status := v_one.status;
  v_met.bonus := v_one.bonus;
  v_met.met_by := p_character;
  v_met.visible_id := v_one.id;
  v_met.fed_at := v_one.fed_at;
  v_met.capstick := v_one.capstick;
  v_met.carries := v_one.carries;
  v_met.bartered := v_one.bartered;
  return public.begin_encounter(p_user, v_met);
end;
$$;

-- Comme en 0026, pour toutes les rencontres en cours de la table.
create or replace function public.apply_hour_to_encounter(p_user uuid, p_table uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_moment text := public.table_moment(p_table);
  v_encounter public.table_encounters%rowtype;
  v_form text;
begin
  for v_encounter in
    select * from public.table_encounters e where e.table_id = p_table and e.state = 'active' order by e.created_at, e.id for update
  loop
    v_form := public.hour_form(v_encounter.form_id, v_encounter.sex, v_moment = 'nuit');
    update public.table_encounters set period = v_moment where id = v_encounter.id and period <> v_moment;
    continue when v_form = v_encounter.form_id;
    update public.table_encounters set form_id = v_form, types = public.hour_types(v_form, types),
      max_hp = coalesce(public.max_hp(public.form_base_hp(v_form), level), max_hp), hp = public.hp_in_form(hp, form_id, v_form, level, null)
    where id = v_encounter.id;
    perform public.mark_pokedex_seen(p_user, p_table, v_form);
  end loop;
end;
$$;

-- Les rencontres d'une table, de la plus ancienne à la plus récente : la dernière de chaque personnage (et celle de toute la table), en cours
-- ou finie depuis moins de cinq minutes. get_table_encounter (0011) n'en donne qu'une, aux pages encore ouvertes.
create or replace function public.list_encounters(p_token text, p_table uuid)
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
  return coalesce((
    select jsonb_agg(public.encounter_json(o.id, v_user) order by o.created_at, o.id)
    from (
      select distinct on (e.met_by) e.id, e.created_at from public.table_encounters e
      where e.table_id = p_table and (e.state = 'active' or e.ended_at > now() - interval '5 minutes')
      order by e.met_by, (e.state = 'active') desc, e.created_at desc, e.id desc) o), '[]'::jsonb);
end;
$$;

-- Comme en 0017, avec le personnage qui la fait, là où il est sur la carte ; sans personnage : toute la table.
create or replace function public.start_encounter(p_token text, p_table uuid, p_zone text, p_place text, p_period text,
  p_type text, p_character uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_x integer;
  v_y integer;
  v_id uuid;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  if p_character is not null then
    if not exists (select 1 from public.characters c where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id))) then
      raise exception 'Ce personnage ne joue pas à cette table.';
    end if;
    if public.fights_at(p_table, p_character) then
      raise exception 'Ce personnage est en combat : il fera une rencontre après.';
    end if;
    select m.x, m.y into v_x, v_y from public.map_places m where m.table_id = p_table and m.character_id = p_character and m.zone = p_zone;
  end if;
  -- Deux instructions : encounter_json ne verrait pas une rencontre créée dans la sienne.
  v_id := public.draw_encounter(v_user, p_table, p_zone, p_place, p_type, p_character, v_x, v_y, null, null);
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Comme en 0026 : seulement celle que ce personnage faisait encore se termine, et il n'est pas en combat.
create or replace function public.start_chosen_encounter(p_token text, p_table uuid, p_character uuid, p_zone text, p_place text,
  p_period text, p_pokemon jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_name text;
  v_form text := coalesce(p_pokemon ->> 'formId', '');
  v_moment text := public.table_moment(p_table);
  v_level integer;
  v_types text[];
  v_met public.table_encounters%rowtype;
  v_id uuid;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table lance une rencontre.';
  end if;
  if coalesce(p_place, '') not in ('herbes', 'visible', 'eau') then
    raise exception 'Lieu de rencontre inconnu.';
  end if;
  if not exists (select 1 from public.encounter_slots s where s.zone = p_zone) then
    raise exception 'Zone inconnue.';
  end if;
  select coalesce(c.sheet ->> 'name', '') into v_name
  from public.table_characters tc join public.characters c on c.id = tc.character_id
  where tc.table_id = p_table and c.id = p_character and not c.draft;
  if v_name is null then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_form !~ '^[A-Za-z0-9+-]{1,20}$' or coalesce(p_pokemon ->> 'sex', '') not in ('m', 'f')
      or jsonb_typeof(p_pokemon -> 'types') is distinct from 'array' then
    raise exception 'Pokémon illisible.';
  end if;
  v_types := array(select left(t, 20) from jsonb_array_elements_text(p_pokemon -> 'types') t);
  if cardinality(v_types) not between 1 and 2 then
    raise exception 'Pokémon illisible.';
  end if;
  if coalesce(p_pokemon ->> 'level', '') !~ '^[0-9]{1,3}$' or (p_pokemon ->> 'level')::integer not between 1 and 100 then
    raise exception 'Le niveau doit être un nombre entier de 1 à 100.';
  end if;
  v_level := (p_pokemon ->> 'level')::integer;
  v_types := public.seasonal_types(v_form, v_types);
  v_form := public.hour_form(public.seasonal_form(v_form), p_pokemon ->> 'sex', v_moment = 'nuit');
  v_types := public.hour_types(v_form, v_types);
  if public.fights_at(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il fera une rencontre après.';
  end if;
  v_met.table_id := p_table;
  v_met.zone := p_zone;
  v_met.place := p_place;
  v_met.season := public.current_season();
  v_met.form_id := v_form;
  v_met.level := v_level;
  v_met.sex := p_pokemon ->> 'sex';
  v_met.shiny := coalesce(p_pokemon -> 'shiny' = 'true'::jsonb, false);
  v_met.types := v_types;
  v_met.restricted := coalesce(p_pokemon -> 'restricted' = 'true'::jsonb, false);
  v_met.met_by := p_character;
  select m.x, m.y into v_met.spot_x, v_met.spot_y from public.map_places m
  where m.table_id = p_table and m.character_id = p_character and m.zone = p_zone;
  v_id := public.begin_encounter(v_user, v_met);
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Un personnage approche un Pokémon visible, et se trouve alors à p_x, p_y : c'est sa rencontre, sauf s'il en fait déjà une, ou si un autre
-- l'a déjà rencontré (il le rejoint). Un meneur peut aussi la lancer pour toute la table, sans personnage.
create or replace function public.approach_pokemon(p_token text, p_table uuid, p_pokemon uuid, p_character uuid, p_x integer, p_y integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_owner uuid;
  v_id uuid;
begin
  select c.user_id into v_owner from public.characters c
  where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id));
  if v_owner is null and (p_character is not null or not v_master) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_owner <> v_user and not v_master then
    raise exception 'Un joueur ne déplace que son personnage.';
  end if;
  if p_character is not null then
    perform public.check_presence(v_user, p_table, p_character);
    if p_x is null or p_y is null or least(p_x, p_y) < 0 or greatest(p_x, p_y) > 199 then
      raise exception 'Déplacement illisible.';
    end if;
  end if;
  -- Deux joueurs qui avancent ensemble ne rencontrent pas tous deux le même.
  perform 1 from public.tables where id = p_table for update;
  if not exists (select 1 from public.in_sight(p_table) s where s.id = p_pokemon) then
    raise exception 'Ce Pokémon n''est plus là.';
  end if;
  if public.fights_at(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il bougera après.';
  end if;
  if public.meets(p_table, p_character) then
    raise exception '%', case when p_character is null then 'Une rencontre de toute la table est déjà en cours : il faut attendre sa fin.'
      else 'Ce personnage fait déjà une rencontre : il faut attendre sa fin.' end;
  end if;
  if exists (select 1 from public.table_encounters where table_id = p_table and state = 'active' and visible_id = p_pokemon) then
    raise exception 'Ce Pokémon est déjà en pleine rencontre : ce personnage peut le rejoindre.';
  end if;
  v_id := public.meet_visible(v_user, p_pokemon, p_character);
  if p_character is not null then
    perform public.put_character(p_table, p_character, p_x, p_y);
  end if;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- La place d'un personnage dans la zone où est la table. Ses hautes herbes fouillées et sa Repousse ne comptent plus dans une autre zone.
create or replace function public.put_character(p_table uuid, p_character uuid, p_x integer, p_y integer)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.map_places as m (table_id, character_id, zone, x, y) values (p_table, p_character, public.table_zone(p_table), p_x, p_y)
  on conflict (table_id, character_id) do update
    set zone = excluded.zone, x = excluded.x, y = excluded.y, searched = m.searched and m.zone = excluded.zone,
      repelled_at = case when m.zone = excluded.zone then m.repelled_at end, moved_at = now();
$$;

-- Comme en 0029.
create or replace function public.move_on_map(p_token text, p_table uuid, p_zone text, p_moves jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_move jsonb;
  v_character public.characters%rowtype;
begin
  if not exists (select 1 from public.table_memberships where table_id = p_table and user_id = v_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) not between 1 and 100 then
    raise exception 'Déplacement illisible.';
  end if;
  if p_zone is distinct from public.table_zone(p_table) then
    raise exception 'La table a changé de zone.';
  end if;
  for v_move in select m from jsonb_array_elements(p_moves) m loop
    select c.* into v_character from public.characters c
    where c.id::text = v_move ->> 'characterId' and not c.draft and p_table in (select public.character_tables(c.id));
    if v_character.id is null then
      raise exception 'Ce personnage ne joue pas à cette table.';
    end if;
    if not v_master then
      if v_character.npc or v_character.user_id <> v_user then
        raise exception 'Un joueur ne déplace que son personnage.';
      end if;
      perform public.check_presence(v_user, p_table, v_character.id);
      if public.fights_at(p_table, v_character.id) then
        raise exception 'Ce personnage est en combat : il bougera après.';
      end if;
      if public.meets(p_table, v_character.id) then
        raise exception 'Ce personnage fait une rencontre : il bougera après.';
      end if;
    end if;
    if v_character.npc and coalesce(v_move ->> 'x', v_move ->> 'y') is null then
      delete from public.map_places where table_id = p_table and character_id = v_character.id;
      continue;
    end if;
    if coalesce(v_move ->> 'x', '') !~ '^[0-9]{1,3}$' or coalesce(v_move ->> 'y', '') !~ '^[0-9]{1,3}$'
        or greatest((v_move ->> 'x')::integer, (v_move ->> 'y')::integer) > 199 then
      raise exception 'Déplacement illisible.';
    end if;
    perform public.put_character(p_table, v_character.id, (v_move ->> 'x')::integer, (v_move ->> 'y')::integer);
  end loop;
  return public.table_map(p_token, p_table);
end;
$$;

-- Comme en 0029. Seul un personnage qui fait déjà une rencontre attend ; celui dont la Repousse agit ne fait pas de rencontre obligatoire.
create or replace function public.search_grass(p_token text, p_table uuid, p_character uuid, p_zone text, p_x integer, p_y integer,
  p_type text, p_from_x integer default null, p_from_y integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_owner uuid;
  v_npc boolean;
  v_first boolean;
  v_id uuid;
begin
  select c.user_id, c.npc into v_owner, v_npc from public.characters c
  where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id));
  if v_owner is null then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_owner <> v_user and not public.is_master_of(v_user, p_table) then
    raise exception 'Seul son joueur, ou un meneur de la table, fait fouiller un personnage.';
  end if;
  perform public.check_presence(v_user, p_table, p_character);
  if p_x is null or p_y is null or (p_from_x is null) <> (p_from_y is null)
      or least(p_x, p_y, p_from_x, p_from_y) < 0 or greatest(p_x, p_y, p_from_x, p_from_y) > 199 then
    raise exception 'Déplacement illisible.';
  end if;
  -- Deux pages du même joueur ne lancent qu'une rencontre.
  perform 1 from public.tables where id = p_table for update;
  if p_zone is distinct from public.table_zone(p_table) then
    raise exception 'La table a changé de zone.';
  end if;
  if public.fights_at(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il fouillera après.';
  end if;
  if public.meets(p_table, p_character) then
    raise exception 'Ce personnage fait déjà une rencontre : il faut attendre sa fin.';
  end if;
  v_first := p_zone ~ '^R[0-9]$' and not v_npc and not exists (select 1 from public.map_places
    where table_id = p_table and character_id = p_character and zone = p_zone and (searched or repelled_at is not null));
  v_id := public.draw_encounter(v_user, p_table, p_zone, 'herbes', nullif(p_type, ''), p_character, p_x, p_y,
    case when v_first then coalesce(p_from_x, p_x) end, case when v_first then coalesce(p_from_y, p_y) end);
  perform public.put_character(p_table, p_character, p_x, p_y);
  update public.map_places set searched = true where table_id = p_table and character_id = p_character;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- Comme en 0029 ; finie ou fuie, la rencontre laisse sur la carte son Pokémon, s'il tient encore debout.
create or replace function public.encounter_action(p_token text, p_encounter uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_name text;
  v_stays boolean := false;
  v_id uuid := p_encounter;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.id is null
      or not exists (select 1 from public.table_memberships where table_id = v_encounter.table_id and user_id = v_user) then
    raise exception 'Rencontre introuvable.';
  end if;
  if v_encounter.state <> 'active' then
    raise exception 'Cette rencontre est terminée.';
  end if;
  if p_action = 'scan' then
    perform public.scan_species(v_user, v_encounter.table_id, v_encounter.form_id);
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
  if not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table décide de la suite de la rencontre.';
  end if;
  case p_action
    when 'stay', 'attack' then
      update public.table_encounters
      set turns = least(turns + 1, 1000), attacked = attacked or p_action = 'attack', awaiting = false
      where id = p_encounter;
    when 'flee', 'end', 'escape' then
      update public.table_encounters
      set state = case when p_action = 'flee' then 'fled' else 'ended' end, ended_at = now(), awaiting = false,
        throw_requests = '[]'::jsonb
      where id = p_encounter;
      if p_action <> 'flee' then
        v_stays := public.stay_on_map(p_encounter);
      end if;
      if p_action = 'escape' and v_encounter.from_x is not null then
        update public.map_places set x = v_encounter.from_x, y = v_encounter.from_y, searched = false, moved_at = now()
        where table_id = v_encounter.table_id and character_id = v_encounter.met_by and zone = v_encounter.zone;
      end if;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', p_action, 'formId', v_encounter.form_id)
        || case when v_stays then jsonb_build_object('stays', true) else '{}'::jsonb end
        || case when p_action = 'escape' then jsonb_build_object('back', v_encounter.from_x is not null, 'characterName',
          coalesce((select c.sheet ->> 'name' from public.characters c where c.id = v_encounter.met_by), '')) else '{}'::jsonb end);
    when 'refuse_reroll' then
      update public.table_encounters set reroll_request = null where id = p_encounter;
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll_refused',
        'characterName', coalesce(v_encounter.reroll_request, ''), 'formId', v_encounter.form_id));
    when 'reroll' then
      insert into public.table_events (table_id, author_id, type, payload)
      values (v_encounter.table_id, v_user, 'encounter', jsonb_build_object('action', 'reroll', 'formId', v_encounter.form_id));
      if v_encounter.visible_id is not null then
        perform public.redraw_visible(v_encounter.visible_id, v_encounter.met_by);
        v_id := public.meet_visible(v_user, v_encounter.visible_id, v_encounter.met_by);
      else
        v_id := public.draw_encounter(v_user, v_encounter.table_id, v_encounter.zone, v_encounter.place, null,
          v_encounter.met_by, v_encounter.spot_x, v_encounter.spot_y, v_encounter.from_x, v_encounter.from_y);
        update public.table_encounters set carries = v_encounter.carries where id = v_id and v_encounter.carries is not null;
      end if;
    else
      raise exception 'Action inconnue.';
  end case;
  return public.encounter_json(v_id, v_user);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Un combat réunit plusieurs rencontres

-- Les rencontres que dit un combat qu'on lance : « encounterIds », ou la seule « encounterId » d'une page d'avant.
create or replace function public.battle_encounters(p_battle jsonb)
returns uuid[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when jsonb_typeof(p_battle -> 'encounterIds') = 'array' and jsonb_array_length(p_battle -> 'encounterIds') > 0
      then array(select e.id::uuid from jsonb_array_elements_text(p_battle -> 'encounterIds') with ordinality e (id, place) order by e.place)
    when p_battle ->> 'encounterId' is not null then array[(p_battle ->> 'encounterId')::uuid]
    else '{}' end;
$$;

-- Les Pokémon de ces rencontres, dans leur ordre.
create or replace function public.forms_of(p_encounters uuid[])
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(e.form_id order by o.place), '[]'::jsonb)
  from unnest(p_encounters) with ordinality o (id, place) join public.table_encounters e on e.id = o.id;
$$;

-- Comme en 0018 ; formIds : les Pokémon sauvages, quand il y en a plusieurs.
create or replace function public.battle_event(p_battle uuid, p_action text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('action', p_action, 'kind', b.kind, 'opponent', b.title,
      'names', (select coalesce(jsonb_agg(coalesce(c.sheet ->> 'name', '') order by o.place), '[]'::jsonb)
        from unnest(b.characters) with ordinality o (id, place) join public.characters c on c.id = o.id),
      'formId', (select e.form_id from public.table_encounters e where e.id = b.encounter_id))
    || case when cardinality(b.encounter_ids) > 1 then jsonb_build_object('formIds', public.forms_of(b.encounter_ids)) else '{}'::jsonb end
    || case when p_action = 'end' then jsonb_build_object('outcome', b.shown -> 'outcome') else '{}'::jsonb end
  from public.table_battles b where b.id = p_battle;
$$;

-- Comme en 0018, avec toutes les rencontres que réunit un combat.
create or replace function public.start_battles(p_token text, p_table uuid, p_battles jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle jsonb;
  v_characters uuid[];
  v_each uuid[];
  v_all uuid[] := '{}';
  v_encounters uuid[] := '{}';
  v_id uuid;
  v_started jsonb := '[]'::jsonb;
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table peut lancer un combat.';
  end if;
  if jsonb_typeof(p_battles) is distinct from 'array' then
    raise exception 'Combat illisible.';
  end if;
  if jsonb_array_length(p_battles) not between 1 and 12 then
    raise exception 'De 1 à 12 combats se lancent à la fois.';
  end if;
  -- Deux meneurs ne lancent pas leurs combats en même temps.
  perform 1 from public.tables where id = p_table for no key update;

  for v_battle in select b from jsonb_array_elements(p_battles) b loop
    perform public.check_battle_save(v_battle -> 'save');
    if coalesce(v_battle ->> 'kind', '') not in ('rencontre', 'dresseur', 'duel') or char_length(coalesce(v_battle ->> 'title', '')) > 80
      or jsonb_typeof(v_battle -> 'characters') is distinct from 'array' then
      raise exception 'Combat illisible.';
    end if;
    v_characters := array(select c.id::uuid from jsonb_array_elements_text(v_battle -> 'characters') with ordinality c (id, place) order by c.place);
    if cardinality(v_characters) not between 1 and 12 then
      raise exception 'De 1 à 12 personnages mènent un combat.';
    end if;
    if exists (select 1 from unnest(v_characters) c where not exists (select 1 from public.character_tables(c) t where t = p_table)) then
      raise exception 'Ce personnage ne joue pas à cette table.';
    end if;
    if v_all && v_characters then
      raise exception 'Un personnage ne mène qu''un combat à la fois.';
    end if;
    v_all := v_all || v_characters;
    v_each := public.battle_encounters(v_battle);
    if cardinality(v_each) > 12 or v_encounters && v_each or cardinality(v_each) <> (select count(distinct e) from unnest(v_each) e) then
      raise exception 'Combat illisible.';
    end if;
    if exists (select 1 from unnest(v_each) o where not exists (
        select 1 from public.table_encounters e where e.id = o and e.table_id = p_table and e.state = 'active')) then
      raise exception 'Cette rencontre est terminée.';
    end if;
    v_encounters := v_encounters || v_each;
  end loop;

  perform public.add_restore_point(p_table, 'battle', jsonb_build_object('kind', p_battles -> 0 ->> 'kind',
    'opponent', (select left(string_agg(distinct b ->> 'title', ', '), 200) from jsonb_array_elements(p_battles) b where b ->> 'title' <> ''),
    'formId', (select e.form_id from public.table_encounters e where e.id = v_encounters[1]))
    || case when cardinality(v_encounters) > 1 then jsonb_build_object('formIds', public.forms_of(v_encounters)) else '{}'::jsonb end);
  update public.table_battles set closed = true, version = version + 1, updated_at = now()
  where table_id = p_table and not closed and (characters && v_all or encounter_ids && v_encounters);
  delete from public.table_battles where table_id = p_table
    and ((ended_at is not null and characters && v_all) or ((closed or ended_at is not null) and updated_at < now() - interval '1 day'));

  for v_battle in select b from jsonb_array_elements(p_battles) b loop
    insert into public.table_battles (table_id, kind, title, encounter_id, encounter_ids, characters, step, state, shown, orders, writer, ended_at)
    values (p_table, v_battle ->> 'kind', coalesce(v_battle ->> 'title', ''), (public.battle_encounters(v_battle))[1], public.battle_encounters(v_battle),
      array(select c.id::uuid from jsonb_array_elements_text(v_battle -> 'characters') with ordinality c (id, place) order by c.place),
      v_battle -> 'save' ->> 'step', v_battle -> 'save' -> 'state', v_battle -> 'save' -> 'shown', v_battle -> 'save' -> 'orders',
      coalesce(v_battle -> 'save' ->> 'writer', ''), case when v_battle -> 'save' ->> 'step' = 'fin' then now() end)
    returning id into v_id;
    insert into public.table_events (table_id, author_id, type, payload)
    values (p_table, v_user, 'battle', public.battle_event(v_id, 'start'));
    perform public.note_battle_foes(v_user, v_id);
    v_started := v_started || jsonb_build_object('id', v_id, 'version', 1);
  end loop;
  return v_started;
end;
$$;

-- Comme en 0018, avec ses rencontres.
create or replace function public.load_battle(p_token text, p_battle uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_battle public.table_battles%rowtype;
begin
  select * into v_battle from public.table_battles where id = p_battle;
  if v_battle.id is null then
    raise exception 'Ce combat n''existe plus.' using errcode = 'UN004';
  end if;
  if not public.is_master_of(v_user, v_battle.table_id) then
    raise exception 'Seul un meneur de la table peut mener ce combat.';
  end if;
  return jsonb_build_object('id', v_battle.id, 'tableId', v_battle.table_id, 'kind', v_battle.kind, 'title', v_battle.title,
    'encounterId', v_battle.encounter_id, 'encounterIds', to_jsonb(v_battle.encounter_ids),
    'characters', to_jsonb(v_battle.characters), 'step', v_battle.step, 'version', v_battle.version,
    'writer', v_battle.writer, 'closed', v_battle.closed, 'ended', v_battle.ended_at is not null, 'state', v_battle.state);
end;
$$;

-- Comme en 0019, avec ses rencontres ; balls : qui a une Ball prête, contre l'un des Pokémon sauvages.
create or replace function public.list_battles(p_token text, p_table uuid, p_known jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_master boolean := public.is_master_of(v_user, p_table);
  v_active uuid;
begin
  select m.active_character_id into v_active from public.table_memberships m where m.table_id = p_table and m.user_id = v_user;
  if not found then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object('id', b.id, 'tableId', b.table_id, 'kind', b.kind, 'title', b.title, 'encounterId', b.encounter_id,
        'encounterIds', to_jsonb(b.encounter_ids),
        'characters', to_jsonb(b.characters), 'mine', to_jsonb(m.mine), 'step', b.step, 'version', b.version, 'seal', s.seal,
        'ended', b.ended_at is not null, 'createdAt', b.created_at,
        'chosen', (select coalesce(jsonb_agg(c.character_id order by c.rev), '[]'::jsonb) from public.battle_choices c
          where c.battle_id = b.id and c.step = b.step),
        -- Une Ball prête tient lieu de tour : le meneur la lance quand il joue.
        'balls', (select coalesce(jsonb_agg(t ->> 'characterId'), '[]'::jsonb) from public.table_encounters e
          cross join lateral jsonb_array_elements(e.throw_requests) t where e.id = any (b.encounter_ids) and e.state = 'active'),
        'choices', (select coalesce(jsonb_agg(jsonb_build_object('character', c.character_id, 'rev', c.rev, 'choice', c.choice)
            order by c.rev), '[]'::jsonb) from public.battle_choices c
          where c.battle_id = b.id and c.step = b.step and (v_master or c.character_id = any (m.mine))))
      || case when v_master then jsonb_build_object('writer', b.writer, 'closed', b.closed) else '{}'::jsonb end
      || case when p_known ->> b.id::text is distinct from s.seal then jsonb_build_object(
          'shown', public.battle_shown(b.shown, v_master, m.mine, coalesce(r.expertise, 'debutant'), r.id),
          'orders', (select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb) from jsonb_each(b.orders) o where o.key = any (m.mine::text[])))
        else '{}'::jsonb end
      order by b.created_at, b.id)
    from public.table_battles b
    -- Ses personnages qui se battent ; à défaut, celui qu'il joue à cette table regarde.
    cross join lateral (select array(select c.id from public.characters c where c.id = any (b.characters) and c.user_id = v_user
      order by array_position(b.characters, c.id)) as mine) m
    left join public.characters r on r.id = coalesce(m.mine[1], v_active)
    cross join lateral (select b.version || '.' || case when v_master then 'mj' else coalesce(r.expertise, 'debutant') end as seal) s
    where b.table_id = p_table
      and ((not b.closed and (v_master or b.ended_at is null)) or b.ended_at > now() - interval '5 minutes')), '[]'::jsonb);
end;
$$;

-- Le bonus de capture d'un Pokémon capstické, selon le niveau du Capstick (CAPSTICK_BONUSES, src/domain/rules/capture.ts).
create or replace function public.capstick_bonus(p_level integer)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_level when 1 then 5 when 2 then 10 when 3 then 10 when 4 then 15 else 0 end;
$$;

-- Comme en 0026. Une Ball tient lieu de tour : un personnage n'en prépare qu'une à la fois, et celle qu'il avait préparée contre un autre
-- Pokémon de la table retourne au sac.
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
  -- Toujours dans le même ordre : deux joueurs qui préparent leur Ball au même moment ne se bloquent pas.
  perform 1 from public.table_encounters e where e.id = p_encounter
    or (e.state = 'active' and e.table_id = (select o.table_id from public.table_encounters o where o.id = p_encounter)) order by e.id for update;
  select * into v_encounter from public.table_encounters where id = p_encounter;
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
  perform public.check_rest(v_user, v_encounter.table_id, p_character);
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
  update public.table_encounters e set throw_requests = coalesce((
      select jsonb_agg(r.value order by r.ordinality) from jsonb_array_elements(e.throw_requests) with ordinality r
      where r.value ->> 'characterId' <> p_character::text), '[]'::jsonb)
  where e.table_id = v_encounter.table_id and e.state = 'active' and e.id <> p_encounter
    and e.throw_requests @> jsonb_build_array(jsonb_build_object('characterId', p_character));
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (v_encounter.table_id, v_user, p_character, 'encounter', jsonb_build_object('action', 'throw_request',
    'characterName', v_name, 'ball', v_ball, 'formId', v_encounter.form_id));
  return jsonb_build_object('outcome', 'requested',
    'message', 'Votre Ball est prête : le meneur choisit l''ordre des lancers. Elle ne quitte le sac que si elle est lancée.',
    'encounter', public.encounter_json(p_encounter, v_user));
end;
$$;

-- Comme en 0021, avec le bonus du Capstick, et un combat qui réunit plusieurs rencontres.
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
    v_encounter.level, v_encounter.status, public.capstick_bonus(v_encounter.capstick), v_encounter.bonus, v_encounter.types, v_encounter.attacked, v_encounter.turns);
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
    -- Hors d'un combat, son objet va aussitôt à celui qui l'a rencontré, sinon à celui qui l'a capturé ; pendant un combat,
    -- c'est la fin de ce combat qui dit à qui (give_drop).
    if not exists (select 1 from public.table_battles b where p_encounter = any (b.encounter_ids) and not b.closed and b.ended_at is null) then
      perform public.leave_drop(v_user, p_encounter, coalesce((select c.id from public.characters c where c.id = v_encounter.met_by
        and not c.draft and v_encounter.table_id in (select public.character_tables(c.id))), p_character));
    end if;
  end if;
  perform public.add_restore_point(v_encounter.table_id, 'capture', jsonb_build_object('characterName', v_name,
    'formId', v_encounter.form_id, 'outcome', case when v_captured then 'captured' else 'failed' end));
  return v_throw || jsonb_build_object('pokemonId', v_pokemon);
end;
$$;

-- Comme en 0021 ; un Pokémon qui était un objet au sol laisse cet objet, sauf un objet unique que le personnage a déjà.
create or replace function public.leave_drop(p_user uuid, p_encounter uuid, p_character uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_encounter public.table_encounters%rowtype;
  v_name text;
  v_item text;
begin
  select * into v_encounter from public.table_encounters where id = p_encounter for update;
  if v_encounter.loot is not null then
    return;
  end if;
  select coalesce(sheet ->> 'name', '') into v_name from public.characters where id = p_character for update;
  v_item := v_encounter.carries;
  if v_item is null or (public.item_is_unique(p_character, v_item)
      and exists (select 1 from public.character_items i where i.character_id = p_character and i.item = v_item)) then
    v_item := public.draw_drop(v_encounter.zone, p_character);
  end if;
  if v_item is not null then
    perform public.bag_add(p_character, v_item, 1);
    update public.characters set updated_at = now() where id = p_character;
    perform public.log_character_event(p_user, p_character, v_encounter.table_id, 'item',
      jsonb_build_object('action', 'drop', 'item', v_item, 'quantity', 1, 'formId', v_encounter.form_id));
  end if;
  update public.table_encounters set loot = jsonb_build_object('item', v_item, 'characterId', p_character, 'characterName', v_name)
  where id = p_encounter;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. Ce que fait un personnage sur la carte

-- Son joueur, ou un meneur de la table, agit pour lui ; un meneur est connecté, et il n'est pas endormi au camp.
create or replace function public.check_actor(p_user uuid, p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid;
begin
  select c.user_id into v_owner from public.characters c
  where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id));
  if v_owner is null then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if v_owner <> p_user and not public.is_master_of(p_user, p_table) then
    raise exception 'Seul son joueur, ou un meneur de la table, agit pour un personnage.';
  end if;
  perform public.check_presence(p_user, p_table, p_character);
end;
$$;

-- Ni en combat, ni en pleine rencontre.
create or replace function public.check_idle(p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if public.fights_at(p_table, p_character) then
    raise exception 'Ce personnage est en combat : il faut attendre sa fin.';
  end if;
  if public.meets(p_table, p_character) then
    raise exception 'Ce personnage fait déjà une rencontre : il faut attendre sa fin.';
  end if;
end;
$$;

-- Un Pokémon visible de plus, à côté de ce personnage : Miel, Doux Parfum. Il reste ce jour-là, comme les deux autres. Donne sa forme.
create or replace function public.attract_pokemon(p_table uuid, p_character uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_zone text := public.table_zone(p_table);
  v_drawn record;
begin
  select * into v_drawn from public.draw_pokemon(p_table, v_zone, 'visible', null, null);
  if v_drawn.form_id is null then
    raise exception 'Aucun Pokémon visible ne vit ici à ce moment : rien ne viendrait.';
  end if;
  if (select count(*) from public.in_sight(p_table)) >= 30 then
    raise exception 'Il y a déjà trop de Pokémon ici.';
  end if;
  insert into public.map_pokemon (table_id, zone, day, spot_x, spot_y, form_id, level, sex, shiny, types, restricted)
  select p_table, v_zone, public.table_day(p_table), m.x, m.y, v_drawn.form_id, v_drawn.level, v_drawn.sex, v_drawn.shiny, v_drawn.types, v_drawn.restricted
  from (select 1) one left join public.map_places m on m.table_id = p_table and m.character_id = p_character and m.zone = v_zone;
  return v_drawn.form_id;
end;
$$;

-- La Repousse de ce personnage agit jusqu'à ce que la table quitte la zone : pas de rencontre obligatoire. Refusée là où elle ne servirait à rien.
create or replace function public.repel_pokemon(p_table uuid, p_character uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_zone text := public.table_zone(p_table);
  v_place public.map_places%rowtype;
begin
  select * into v_place from public.map_places where table_id = p_table and character_id = p_character and zone = v_zone;
  if v_place.repelled_at is not null then
    raise exception 'Une Repousse agit déjà pour ce personnage, jusqu''à la sortie de la zone.';
  end if;
  if v_zone !~ '^R[0-9]$' or coalesce(v_place.searched, false) or exists (select 1 from public.characters where id = p_character and npc) then
    raise exception 'Une Repousse ne servirait à rien : aucune rencontre obligatoire n''attend ce personnage ici.';
  end if;
  insert into public.map_places as m (table_id, character_id, zone, repelled_at) values (p_table, p_character, v_zone, now())
  on conflict (table_id, character_id) do update set repelled_at = now(), zone = excluded.zone,
    x = case when m.zone = excluded.zone then m.x end, y = case when m.zone = excluded.zone then m.y end, searched = m.searched and m.zone = excluded.zone;
end;
$$;

-- La table sur la carte de laquelle un objet du sac agit : celle qui est ouverte, sinon la seule où joue ce personnage.
create or replace function public.table_of_use(p_table uuid, p_character uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tables uuid[] := array(select public.character_tables(p_character));
begin
  if p_table = any (v_tables) then
    return p_table;
  end if;
  if cardinality(v_tables) <> 1 then
    raise exception 'Cet objet agit sur la carte d''une zone : ouvrez la table où l''utiliser.';
  end if;
  return v_tables[1];
end;
$$;

-- Comme en 0026, avec le Miel et la Repousse, qui agissent sur la carte.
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
  v_known boolean := v_item in ('Potion', 'Super Potion', 'Lait Meumeu', 'Hyper Potion', 'Baie Oran', 'Baie Sitrus',
    'Guérison', 'Rappel', 'Rappel Max', 'Cendres Sacrées', 'Baie Fraive', 'Baie Ceriz', 'Baie Prine', 'Super Bonbon');
  -- Les CT, les leurres et les objets rares restent au sac (demande du 27/12/2026).
  v_kept boolean := v_item ~ '^CT\s' or v_item ~* '^Leurre\s' or v_item in ('Smartphone', 'Capstick', 'Bracelet Téra',
    'Bracelet Téra-Méga', 'Tente', 'Atelier Pokéball', 'Canne à Pêche', 'Nectar', 'Cartouche de jeu vidéo', 'Clé USB',
    'Vase Scellé', 'Orbe Platiné', 'Orbe Adamant', 'Orbe Perlé', 'Plaque Légende', 'Gracidée', 'Miroir Sacré', 'Masques');
  v_payload jsonb;
  v_where uuid;
begin
  select user_id into v_owner from public.characters where id = p_character and not draft;
  if v_owner is null then
    raise exception 'Personnage introuvable.';
  end if;
  v_master := p_table is not null and public.masters_character(v_user, p_table, p_character);
  if v_owner <> v_user and not v_master then
    raise exception 'Seul son joueur, ou un meneur d''une table où il joue, utilise les objets d''un personnage.';
  end if;
  perform public.check_presence(v_user, p_table, p_character);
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
    when 'Baie Oran' then 11 + floor(random() * 5)::integer when 'Baie Sitrus' then 26 + floor(random() * 10)::integer end;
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
  elsif v_item in ('Miel', 'Repousse') then
    -- Ils agissent sur la carte de la zone : ni en combat, ni en pleine rencontre, et seulement là où ils servent à quelque chose.
    v_where := public.table_of_use(p_table, p_character);
    perform 1 from public.tables where id = v_where for update;
    perform public.check_idle(v_where, p_character);
    if v_item = 'Miel' then
      v_payload := v_payload || jsonb_build_object('attracted', public.attract_pokemon(v_where, p_character));
    else
      perform public.repel_pokemon(v_where, p_character);
      v_payload := v_payload || jsonb_build_object('repels', true);
    end if;
  end if;

  if v_kept then
    v_payload := v_payload || jsonb_build_object('kept', true);
  else
    perform public.bag_add(p_character, v_item, -1);
  end if;
  update public.characters set updated_at = now() where id = p_character;
  perform public.log_character_event(v_user, p_character, coalesce(v_where, p_table), 'item', v_payload);
  return public.character_json(p_character);
end;
$$;

-- Doux Parfum, hors d'un combat : sans limite, mais pas d'un Pokémon K.O. p_label : son nom, pour le journal.
create or replace function public.sweet_scent(p_token text, p_table uuid, p_character uuid, p_pokemon uuid, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_one public.character_pokemon%rowtype;
  v_form text;
begin
  perform public.check_actor(v_user, p_table, p_character);
  perform 1 from public.tables where id = p_table for update;
  perform public.check_idle(p_table, p_character);
  select * into v_one from public.character_pokemon where id = p_pokemon and character_id = p_character and slot is not null and not sealed;
  if v_one.id is null then
    raise exception 'Ce Pokémon n''est pas dans l''équipe de ce personnage.';
  end if;
  if not 'Doux Parfum' = any (v_one.moves) then
    raise exception 'Ce Pokémon ne connaît pas Doux Parfum.';
  end if;
  if v_one.hp = 0 then
    raise exception 'Ce Pokémon est K.O. : il ne peut pas utiliser Doux Parfum.';
  end if;
  v_form := public.attract_pokemon(p_table, p_character);
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  select p_table, v_user, c.id, 'encounter', jsonb_build_object('action', 'scent', 'characterName', coalesce(c.sheet ->> 'name', ''),
    'pokemon', public.event_label(to_jsonb(coalesce(p_label, ''))), 'formId', v_form)
  from public.characters c where c.id = p_character;
  return public.table_map(p_token, p_table);
end;
$$;

-- L'objet au sol : au sac de celui qui le ramasse, à p_x, p_y ; ou, une fois sur dix, c'est le Pokémon qui lui ressemble, et sa rencontre.
-- Battu ou capturé, ce Pokémon laisse l'objet.
create or replace function public.take_ground(p_token text, p_table uuid, p_ground uuid, p_character uuid, p_x integer, p_y integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_ground public.map_items%rowtype;
  v_met public.table_encounters%rowtype;
  v_id uuid;
begin
  perform public.check_actor(v_user, p_table, p_character);
  if p_x is null or p_y is null or least(p_x, p_y) < 0 or greatest(p_x, p_y) > 199 then
    raise exception 'Déplacement illisible.';
  end if;
  perform 1 from public.tables where id = p_table for update;
  perform public.check_idle(p_table, p_character);
  select * into v_ground from public.map_items where id = p_ground and table_id = p_table and zone = public.table_zone(p_table)
    and day = public.table_day(p_table) and taken_at is null;
  if v_ground.id is null then
    raise exception 'Cet objet n''est plus là.';
  end if;
  update public.map_items set taken_at = now(), taken_by = p_character where id = p_ground;
  perform public.put_character(p_table, p_character, p_x, p_y);
  if random() < public.ground_chance() then
    select d.form_id, d.level, d.sex, d.shiny, d.types, d.restricted, d.season
    into v_met.form_id, v_met.level, v_met.sex, v_met.shiny, v_met.types, v_met.restricted, v_met.season
    from public.draw_ground(p_table, v_ground.zone, v_ground.item) d;
  end if;
  if v_met.form_id is null then
    perform public.bag_add(p_character, v_ground.item, 1);
    update public.characters set updated_at = now() where id = p_character;
    perform public.log_character_event(v_user, p_character, p_table, 'item', jsonb_build_object('action', 'ground', 'item', v_ground.item, 'quantity', 1));
    return jsonb_build_object('item', v_ground.item, 'encounter', null);
  end if;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  select p_table, v_user, c.id, 'encounter', jsonb_build_object('action', 'ground', 'characterName', coalesce(c.sheet ->> 'name', ''),
    'item', v_ground.item, 'formId', v_met.form_id)
  from public.characters c where c.id = p_character;
  v_met.table_id := p_table;
  v_met.zone := v_ground.zone;
  v_met.place := 'visible';
  v_met.met_by := p_character;
  v_met.spot_x := p_x;
  v_met.spot_y := p_y;
  v_met.carries := v_ground.item;
  v_id := public.begin_encounter(v_user, v_met);
  return jsonb_build_object('item', v_ground.item, 'encounter', public.encounter_json(v_id, v_user));
end;
$$;

-- Une Baie Nanab, hors d'un combat, à un Pokémon visible ou à celui d'une rencontre (p_target) : +15 à la capture, une seule fois. Sapereau
-- et Excavarenne l'échangent plutôt contre un objet (barter).
create or replace function public.feed_pokemon(p_token text, p_table uuid, p_character uuid, p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_encounter public.table_encounters%rowtype;
  v_one public.map_pokemon%rowtype;
  v_form text;
begin
  perform public.check_actor(v_user, p_table, p_character);
  perform 1 from public.tables where id = p_table for update;
  select * into v_encounter from public.table_encounters
  where table_id = p_table and state = 'active' and (id = p_target or visible_id = p_target) limit 1;
  if v_encounter.id is null then
    select * into v_one from public.in_sight(p_table) s where s.id = p_target;
  end if;
  v_form := coalesce(v_encounter.form_id, v_one.form_id);
  if v_form is null then
    raise exception 'Ce Pokémon n''est plus là.';
  end if;
  if public.fights_at(p_table, p_character) or exists (select 1 from public.table_battles b
      where b.table_id = p_table and v_encounter.id = any (b.encounter_ids) and not b.closed and b.ended_at is null) then
    raise exception 'Une Baie Nanab se donne avant le combat.';
  end if;
  if v_form ~ '^(U|0)6(59|60)([^0-9]|$)' then
    raise exception 'Ce Pokémon échange une Baie Nanab contre un objet : faites le troc pendant sa rencontre.';
  end if;
  if coalesce(v_encounter.fed_at, v_one.fed_at) is not null then
    raise exception 'Ce Pokémon a déjà mangé une Baie Nanab.';
  end if;
  if not exists (select 1 from public.character_items where character_id = p_character and item = 'Baie Nanab') then
    raise exception 'Il n''y a pas de « Baie Nanab » dans le sac.';
  end if;
  perform public.bag_add(p_character, 'Baie Nanab', -1);
  update public.characters set updated_at = now() where id = p_character;
  if v_encounter.id is not null then
    update public.table_encounters set fed_at = now(), bonus = least(100, bonus + 15) where id = v_encounter.id;
  else
    update public.map_pokemon set fed_at = now(), bonus = least(100, bonus + 15) where id = v_one.id;
  end if;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  select p_table, v_user, c.id, 'encounter', jsonb_build_object('action', 'nanab', 'characterName', coalesce(c.sheet ->> 'name', ''), 'formId', v_form)
  from public.characters c where c.id = p_character;
  return public.table_map(p_token, p_table);
end;
$$;

-- Pourquoi ce Capstick ne peut pas contrôler un Pokémon ; null : il le peut (capstickRefusal, src/domain/rules/capture.ts).
create or replace function public.capstick_refusal(p_upgrades integer, p_types text[], p_water boolean, p_restricted boolean)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when coalesce(p_upgrades, 0) < 1 then 'Le Capstick ne prend le contrôle d''un Pokémon qu''après l''amélioration du Centre Ranger 2.'
    when p_water and p_upgrades < 2 then 'Sous l''eau, il faut l''amélioration du Centre Ranger 5.'
    when cardinality(p_types) >= 2 and p_upgrades < 2 then 'Un Pokémon à deux types demande l''amélioration du Centre Ranger 5.'
    when 'Vol' = any (p_types) and p_upgrades < 3 then 'Un Pokémon volant demande le laser du Centre Ranger 6.'
    when p_restricted and p_upgrades < 4 then 'Un Pokémon légendaire demande l''amélioration du Centre Ranger 8.' end;
$$;

-- Le Capstick sur un Pokémon visible. « try » : ce personnage essaie ; « stop » : il y renonce. Un meneur dit ensuite ce que ça donne :
-- « caught », le Pokémon est sous son contrôle, et garde le bonus de capture de ce Capstick ; raté, « attack » : il attaque, c'est la
-- rencontre de ce personnage ; « flee » : il s'enfuit ; « stay » : il reste là. « free » : le meneur met fin au contrôle.
create or replace function public.capstick_pokemon(p_token text, p_table uuid, p_character uuid, p_pokemon uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_one public.map_pokemon%rowtype;
  v_who public.characters%rowtype;
  v_form text;
  v_refusal text;
begin
  if coalesce(p_action, '') not in ('try', 'stop', 'caught', 'attack', 'flee', 'stay', 'free') then
    raise exception 'Action inconnue.';
  end if;
  if p_action in ('try', 'stop') then
    perform public.check_actor(v_user, p_table, p_character);
  elsif not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table dit ce que donne le Capstick.';
  end if;
  perform 1 from public.tables where id = p_table for update;
  select * into v_one from public.in_sight(p_table) s where s.id = p_pokemon;
  if v_one.id is null then
    raise exception 'Ce Pokémon n''est plus là.';
  end if;
  v_form := public.hour_form(v_one.form_id, v_one.sex, public.table_moment(p_table) = 'nuit');
  if p_action = 'try' then
    perform public.check_idle(p_table, p_character);
    if exists (select 1 from public.table_encounters where table_id = p_table and state = 'active' and visible_id = p_pokemon) then
      raise exception 'Ce Pokémon est déjà en pleine rencontre.';
    end if;
    select * into v_who from public.characters where id = p_character;
    v_refusal := case when not v_who.capstick then 'Ce personnage n''a pas de Capstick.'
      when v_one.held_by is not null then 'Un Capstick contrôle déjà ce Pokémon.'
      when v_one.tried_by <> p_character then 'Un autre personnage essaie déjà de le capsticker.'
      else public.capstick_refusal(v_who.capstick_upgrades, public.hour_types(v_form, v_one.types), v_one.place = 'eau', v_one.restricted) end;
    if v_refusal is not null then
      raise exception '%', v_refusal;
    end if;
    update public.map_pokemon set tried_by = null where table_id = p_table and tried_by = p_character;
    update public.map_pokemon set tried_by = p_character where id = p_pokemon;
  elsif p_action = 'free' then
    if v_one.held_by is null then
      raise exception 'Aucun Capstick ne contrôle ce Pokémon.';
    end if;
    select * into v_who from public.characters where id = v_one.held_by;
    update public.map_pokemon set held_by = null where id = p_pokemon;
  else
    if v_one.tried_by is null or (p_action = 'stop' and v_one.tried_by <> p_character) then
      raise exception 'Personne n''essaie de capsticker ce Pokémon.';
    end if;
    select * into v_who from public.characters where id = v_one.tried_by;
    if p_action = 'attack' then
      perform public.check_idle(p_table, v_who.id);
    end if;
    update public.map_pokemon set tried_by = null, held_by = case when p_action = 'caught' then v_who.id end,
      capstick = case when p_action = 'caught' then v_who.capstick_upgrades else capstick end,
      capstick_at = case when p_action = 'caught' then now() else capstick_at end,
      gone_at = case when p_action = 'flee' then now() end
    where id = p_pokemon;
  end if;
  insert into public.table_events (table_id, author_id, character_id, type, payload)
  values (p_table, v_user, v_who.id, 'encounter', jsonb_build_object('action', 'capstick', 'outcome', p_action,
    'characterName', coalesce(v_who.sheet ->> 'name', ''), 'formId', v_form));
  if p_action = 'attack' then
    perform public.meet_visible(v_user, p_pokemon, v_who.id);
  end if;
  return public.table_map(p_token, p_table);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 7. Les droits

-- Les tables d'avant ont leur objet au sol tout de suite.
do $$
begin
  perform public.fill_map(t.id) from public.tables t;
end;
$$;

revoke all on function public.encounter_block(uuid, text, text), public.form_kind(text), public.rare_forms(public.encounter_slots[]),
  public.draw_pokemon(uuid, text, text, text, uuid), public.ground_chance(), public.draw_ground(uuid, text, text), public.fill_map(uuid),
  public.in_sight(uuid), public.redraw_visible(uuid, uuid), public.stay_on_map(uuid), public.follow_table_day(),
  public.bring_visible_back(), public.table_map(text, uuid), public.encounter_json(uuid, uuid), public.scan_pokemon(text, uuid),
  public.meets(uuid, uuid), public.begin_encounter(uuid, public.table_encounters), public.meet_visible(uuid, uuid, uuid),
  public.apply_hour_to_encounter(uuid, uuid), public.list_encounters(text, uuid),
  public.start_encounter(text, uuid, text, text, text, text, uuid),
  public.start_chosen_encounter(text, uuid, uuid, text, text, text, jsonb),
  public.approach_pokemon(text, uuid, uuid, uuid, integer, integer), public.put_character(uuid, uuid, integer, integer),
  public.move_on_map(text, uuid, text, jsonb), public.search_grass(text, uuid, uuid, text, integer, integer, text, integer, integer),
  public.encounter_action(text, uuid, text), public.battle_encounters(jsonb), public.forms_of(uuid[]), public.battle_event(uuid, text),
  public.start_battles(text, uuid, jsonb), public.load_battle(text, uuid), public.list_battles(text, uuid, jsonb),
  public.capstick_bonus(integer), public.throw_ball(text, uuid, uuid, text, jsonb), public.throw_one_ball(uuid, uuid, uuid, text, jsonb),
  public.leave_drop(uuid, uuid, uuid), public.check_actor(uuid, uuid, uuid), public.check_idle(uuid, uuid),
  public.attract_pokemon(uuid, uuid), public.repel_pokemon(uuid, uuid), public.table_of_use(uuid, uuid),
  public.use_item(text, uuid, uuid, text, uuid, text, jsonb), public.sweet_scent(text, uuid, uuid, uuid, text),
  public.take_ground(text, uuid, uuid, uuid, integer, integer), public.feed_pokemon(text, uuid, uuid, uuid),
  public.capstick_refusal(integer, text[], boolean, boolean), public.capstick_pokemon(text, uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.table_map(text, uuid), public.scan_pokemon(text, uuid), public.list_encounters(text, uuid),
  public.start_encounter(text, uuid, text, text, text, text, uuid),
  public.start_chosen_encounter(text, uuid, uuid, text, text, text, jsonb),
  public.approach_pokemon(text, uuid, uuid, uuid, integer, integer), public.move_on_map(text, uuid, text, jsonb),
  public.search_grass(text, uuid, uuid, text, integer, integer, text, integer, integer), public.encounter_action(text, uuid, text),
  public.start_battles(text, uuid, jsonb), public.load_battle(text, uuid), public.list_battles(text, uuid, jsonb),
  public.throw_ball(text, uuid, uuid, text, jsonb), public.use_item(text, uuid, uuid, text, uuid, text, jsonb),
  public.sweet_scent(text, uuid, uuid, uuid, text), public.take_ground(text, uuid, uuid, uuid, integer, integer),
  public.feed_pokemon(text, uuid, uuid, uuid), public.capstick_pokemon(text, uuid, uuid, uuid, text)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
