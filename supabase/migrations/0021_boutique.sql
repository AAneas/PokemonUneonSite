-- 0021 (30/12/2026) : la boutique et les objets laissés. Peut être rejoué sans erreur. À coller après la 0020.
--
-- Avant : faire une sauvegarde de la base, hors du dépôt.
--
-- Ce que fait ce fichier :
--   1. la base sait si un meneur est connecté : il l'est s'il a été actif sur le site depuis moins d'une heure ;
--   2. une table a une zone : celle où elle commence, puis celle que dit le meneur ou celle de sa dernière rencontre ;
--   3. les joueurs achètent et vendent seuls dans les magasins de cette zone, par panier, aux prix du classeur ; un point de
--      restauration est posé avant chaque achat et chaque vente ;
--   4. un achat ou une vente s'annule : par le joueur tant qu'il est dans le magasin, par un meneur ensuite ;
--   5. chaque changement de PtdR s'inscrit dans un journal (montant, motif, auteur), dont la somme est le solde du
--      personnage. Il commence avec le solde d'aujourd'hui ;
--   6. un Pokémon sauvage battu ou capturé laisse un objet de sa zone, tiré par la base et mis aussitôt dans le sac de celui
--      qui l'a rencontré ; le titre Dénicheur tire deux fois et garde le plus rare ;
--   7. au Regroupement Chantier, l'atelier de la zone sert sans l'Atelier Pokéball (sauf pour le Miel).
--
-- Tout le fichier passe en une seule transaction : en cas d'erreur, rien n'est changé.

begin;

-- ---------------------------------------------------------------------------------------------------------
-- 1. Un meneur connecté

-- La dernière fois que cette connexion a relu les journaux de ses tables : chaque page visible le fait toutes les 4
-- secondes. Écrite une fois par minute au plus.
alter table public.sessions add column if not exists seen_at timestamptz;

-- Comme en 0010, en notant cette présence.
create or replace function public.list_table_events(p_token text, p_after bigint, p_table uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  update public.sessions set seen_at = now()
  where token_hash = digest(p_token, 'sha256') and (seen_at is null or seen_at < now() - interval '1 minute');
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

-- Le meneur qui agit est là ; un autre, s'il a été vu depuis moins d'une heure.
create or replace function public.master_online(p_table uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.table_memberships m
    where m.table_id = p_table and m.role = 'mj' and (m.user_id = p_user or exists (
      select 1 from public.sessions s where s.user_id = m.user_id and s.expires_at > now() and s.seen_at > now() - interval '1 hour')));
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 2. Le journal des PtdR (S30) : on n'y fait qu'ajouter des lignes, leur somme est le solde du personnage

create table if not exists public.ptdr_ledger (
  id bigint generated always as identity primary key,
  character_id uuid not null references public.characters (id) on delete cascade,
  table_id uuid references public.tables (id) on delete set null,
  amount bigint not null,
  reason text not null check (reason in ('creation', 'opening', 'master', 'battle', 'title', 'pokedex', 'purchase', 'sale', 'purchase_cancelled',
    'sale_cancelled', 'restore', 'other')),
  detail jsonb not null default '{}'::jsonb,
  author_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ptdr_ledger_character on public.ptdr_ledger (character_id, id desc);
alter table public.ptdr_ledger enable row level security;
revoke all on public.ptdr_ledger from public, anon, authenticated;

-- Dit pourquoi le prochain changement de PtdR de la transaction a lieu, juste avant de le faire.
create or replace function public.explain_ptdr(p_reason text, p_author uuid, p_table uuid, p_detail jsonb)
returns void
language sql
set search_path = public, pg_temp
as $$
  select set_config('uneon.ptdr', jsonb_build_object('reason', p_reason, 'author', p_author, 'table', p_table,
    'detail', coalesce(p_detail, '{}'::jsonb))::text, true);
$$;

create or replace function public.note_ptdr()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_why jsonb := coalesce(nullif(current_setting('uneon.ptdr', true), ''), '{}')::jsonb;
  v_amount bigint := new.ptdr;
begin
  if tg_op = 'UPDATE' then
    v_amount := v_amount - old.ptdr;
  end if;
  if v_amount <> 0 then
    insert into public.ptdr_ledger (character_id, table_id, amount, reason, detail, author_id)
    values (new.id, (v_why ->> 'table')::uuid, v_amount, coalesce(v_why ->> 'reason', case tg_op when 'INSERT' then 'creation' else 'other' end),
      coalesce(v_why -> 'detail', '{}'::jsonb), case when v_why ? 'reason' then (v_why ->> 'author')::uuid when tg_op = 'INSERT' then new.user_id end);
  end if;
  -- L'explication ne vaut que pour ce changement.
  perform set_config('uneon.ptdr', '', true);
  return null;
end;
$$;
drop trigger if exists characters_note_ptdr on public.characters;
create trigger characters_note_ptdr after insert or update of ptdr on public.characters
  for each row execute function public.note_ptdr();

-- Les personnages d'avant : leur journal s'ouvre sur leur solde.
insert into public.ptdr_ledger (character_id, amount, reason)
select c.id, c.ptdr, 'opening' from public.characters c
where c.ptdr <> 0 and not exists (select 1 from public.ptdr_ledger l where l.character_id = c.id);

-- Comme en 0011, avec leur ligne au journal des PtdR.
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
    perform public.explain_ptdr('pokedex', p_author, p_from, jsonb_build_object('kind', 'seen', 'count', (v_seen / 10) * 10));
    update public.characters
    set ptdr = ptdr + 50 * (v_seen / 10 - v_character.pokedex_seen_reward), pokedex_seen_reward = v_seen / 10, updated_at = now()
    where id = p_character;
    perform public.log_character_event(p_author, p_character, p_from, 'pokedex', jsonb_build_object(
      'kind', 'seen', 'count', (v_seen / 10) * 10, 'ptdr', 50 * (v_seen / 10 - v_character.pokedex_seen_reward)));
  end if;
  if v_owned / 10 > v_character.pokedex_owned_reward then
    perform public.explain_ptdr('pokedex', p_author, p_from, jsonb_build_object('kind', 'owned', 'count', (v_owned / 10) * 10));
    update public.characters
    set ptdr = ptdr + 100 * (v_owned / 10 - v_character.pokedex_owned_reward), pokedex_owned_reward = v_owned / 10, updated_at = now()
    where id = p_character;
    perform public.log_character_event(p_author, p_character, p_from, 'pokedex', jsonb_build_object(
      'kind', 'owned', 'count', (v_owned / 10) * 10, 'ptdr', 100 * (v_owned / 10 - v_character.pokedex_owned_reward)));
  end if;
end;
$$;

-- Comme en 0013, avec leur ligne au journal des PtdR.
create or replace function public.master_update_character(p_token text, p_table uuid, p_id uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_changes jsonb := case when jsonb_typeof(p_changes) = 'object' then p_changes else '{}'::jsonb end;
  v_bonus_title text;
  v_bonus integer;
  v_badges text[];
begin
  if not public.masters_character(v_user, p_table, p_id) then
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
  perform public.explain_ptdr('master', v_user, p_table, null);
  update public.characters set
    sheet = case when v_changes ? 'sheet' then public.clean_character_sheet(v_changes -> 'sheet', false) else sheet end,
    ptdr = case when v_changes ? 'ptdr' then (v_changes ->> 'ptdr')::integer else ptdr end,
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
  -- Le bonus unique d'un titre a sa ligne au journal des PtdR.
  if v_bonus is not null then
    perform public.explain_ptdr('title', v_user, p_table, jsonb_build_object('title', v_bonus_title));
    update public.characters set ptdr = ptdr + v_bonus where id = p_id;
  end if;
  return public.character_json(p_id);
end;
$$;

-- Un meneur ajoute ou retire des PtdR, en disant pourquoi : à la main, ou à la fin d'un combat.
create or replace function public.change_ptdr(p_token text, p_table uuid, p_character uuid, p_amount integer, p_reason text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.masters_character(v_user, p_table, p_character) then
    raise exception 'Seul un meneur d''une table où joue ce personnage change ses PtdR.';
  end if;
  if coalesce(p_amount, 0) = 0 then
    raise exception 'Le montant est un nombre entier différent de 0.';
  end if;
  if coalesce(p_reason, '') not in ('master', 'battle') then
    raise exception 'Motif inconnu.';
  end if;
  perform public.explain_ptdr(p_reason, v_user, p_table,
    jsonb_strip_nulls(jsonb_build_object('note', nullif(public.character_text(to_jsonb(p_note), 80), ''))));
  perform public.move_ptdr(p_character, p_amount);
  return public.character_json(p_character);
end;
$$;

-- Le solde peut passer sous 0, achats compris (décision du 24/12/2026), dans les limites de la fiche.
create or replace function public.move_ptdr(p_character uuid, p_amount bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.characters set ptdr = ptdr + p_amount, updated_at = now()
  where id = p_character and abs(ptdr + p_amount) <= 1000000000;
  if not found then
    raise exception 'Un solde reste entre -1 000 000 000 et 1 000 000 000 PtdR.';
  end if;
end;
$$;

-- Le journal des PtdR d'un personnage, du plus récent au plus ancien, 50 lignes à la fois (p_before : la suite), avec le
-- solde après chaque ligne.
create or replace function public.list_ptdr(p_token text, p_character uuid, p_before bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.characters c where c.id = p_character and (c.user_id = v_user
      or exists (select 1 from public.character_tables(c.id) t where public.is_master_of(v_user, t)))) then
    raise exception 'Seul son joueur, ou un meneur d''une de ses tables, lit le journal des PtdR d''un personnage.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'amount', l.amount, 'balance', l.balance, 'reason', l.reason, 'detail', l.detail,
      'tableName', t.name, 'authorName', p.display_name, 'createdAt', l.created_at) order by l.id desc)
    from (
      select * from (
        select r.*, sum(r.amount) over (order by r.id) as balance from public.ptdr_ledger r where r.character_id = p_character) s
      where p_before is null or s.id < p_before
      order by s.id desc limit 50) l
    left join public.tables t on t.id = l.table_id
    left join public.profiles p on p.id = l.author_id), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Les magasins : ce qu'ils vendent, ce qu'ils donnent d'un objet, qui y est, ce qui s'y achète et s'y vend

create table if not exists public.shop_items (
  zone text not null,
  shop text not null,
  rank integer not null,
  item text not null,
  -- Aucun prix dans le classeur : ne s'achète pas encore.
  price integer check (price > 0),
  -- Un Pokémon vendu, pas un objet (Motisma, à la Métropole Igone).
  pokemon_id text,
  primary key (zone, shop, item)
);
create table if not exists public.resale_prices (
  item text primary key,
  price integer not null check (price > 0),
  -- Le marchand qui en donne une fois et demie le prix (S29).
  bonus_at text
);
create unique index if not exists resale_prices_name on public.resale_prices (lower(item));

-- Un personnage dans un magasin, avec celui qui le joue ou le mène : l'annulation lui est permise jusqu'à ce qu'il en sorte
-- (in_shop).
create table if not exists public.shop_visits (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  zone text not null,
  shop text not null,
  -- La dernière fois que sa page l'a relu, à une minute près.
  seen_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index if not exists shop_visits_open on public.shop_visits (character_id, user_id) where closed_at is null;
create index if not exists shop_visits_table on public.shop_visits (table_id) where closed_at is null;

create table if not exists public.shop_operations (
  id bigint generated always as identity primary key,
  table_id uuid not null references public.tables (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  visit_id uuid references public.shop_visits (id) on delete set null,
  author_id uuid references public.profiles (id) on delete set null,
  zone text not null,
  shop text not null,
  kind text not null check (kind in ('purchase', 'sale')),
  -- Les objets : « item », « quantity », « price » (d'un seul).
  lines jsonb not null,
  total integer not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  -- Annulé par quelqu'un, ou défait par le retour de la table à un point d'avant.
  cancel_reason text check (cancel_reason in ('cancel', 'restore'))
);
create index if not exists shop_operations_table on public.shop_operations (table_id, id desc);
create index if not exists shop_operations_character on public.shop_operations (character_id);
create index if not exists shop_operations_visit on public.shop_operations (visit_id);

alter table public.shop_items enable row level security;
alter table public.resale_prices enable row level security;
alter table public.shop_visits enable row level security;
alter table public.shop_operations enable row level security;
revoke all on public.shop_items, public.resale_prices, public.shop_visits, public.shop_operations from public, anon, authenticated;

alter table public.restore_points drop constraint if exists restore_points_reason_check;
alter table public.restore_points add constraint restore_points_reason_check
  check (reason in ('evolution', 'character_added', 'character_removed', 'character_deleted', 'restore', 'capture', 'release', 'gift',
    'deposit', 'battle', 'purchase', 'sale', 'zone'));
alter table public.table_events drop constraint if exists table_events_type_check;
alter table public.table_events add constraint table_events_type_check
  check (type in ('dice', 'level_up', 'evolution', 'heal', 'heal_table', 'hp', 'level', 'restore', 'item', 'release',
    'pokedex', 'encounter', 'capture', 'camp', 'battle', 'shop', 'zone'));

-- Écrit par « npm run rules:sql » depuis src/data/shops.json, src/data/items.json et les capacités.
-- <magasins>
-- Ce que vendent les magasins (Marché de V1 : 89 ; Marché de V2 : 207 ; Boutique de V3 : 42 ; Musée de V3 : 18 ; Boutique de V4 : 183).
delete from public.shop_items;
insert into public.shop_items (zone, shop, rank, item, price, pokemon_id) values
('V1', 'Marché', 1, 'Poké Ball', 200, null),
('V1', 'Marché', 2, 'Faiblo Ball', 500, null),
('V1', 'Marché', 3, 'Soin Ball', 300, null),
('V1', 'Marché', 4, 'Filet Ball', 1000, null),
('V1', 'Marché', 5, 'Baie Oran', 100, null),
('V1', 'Marché', 6, 'Baie Nanab', 150, null),
('V1', 'Marché', 7, 'Baie Fraive', 200, null),
('V1', 'Marché', 8, 'Baie Ceriz', 200, null),
('V1', 'Marché', 9, 'Engrais', 200, null),
('V1', 'Marché', 10, 'Potion', 200, null),
('V1', 'Marché', 11, 'CT Étreinte', 400, null),
('V1', 'Marché', 12, 'CT Vole-Vie', 450, null),
('V1', 'Marché', 13, 'CT Ronflement', 700, null),
('V1', 'Marché', 14, 'CT Étonnement', 700, null),
('V1', 'Marché', 15, 'CT Charge', 800, null),
('V1', 'Marché', 16, 'CT Griffe', 800, null),
('V1', 'Marché', 17, 'CT Feuillage', 800, null),
('V1', 'Marché', 18, 'CT Furie', 900, null),
('V1', 'Marché', 19, 'CT Combo-Griffe', 1000, null),
('V1', 'Marché', 20, 'CT Voix Enjôleuse', 800, null),
('V1', 'Marché', 21, 'CT Bluff', 1000, null),
('V1', 'Marché', 22, 'CT Vive-Attaque', 1000, null),
('V1', 'Marché', 23, 'CT Coupe', 1000, null),
('V1', 'Marché', 24, 'CT Aboiement', 1500, null),
('V1', 'Marché', 25, 'CT Tir de Boue', 1500, null),
('V1', 'Marché', 26, 'CT Météores', 1800, null),
('V1', 'Marché', 27, 'CT Cadeau', 2000, null),
('V1', 'Marché', 28, 'CT Onde de Choc', 2000, null),
('V1', 'Marché', 29, 'CT Picore', 2000, null),
('V1', 'Marché', 30, 'CT Piqûre', 2000, null),
('V1', 'Marché', 31, 'CT Implore', 2500, null),
('V1', 'Marché', 32, 'CT Morsure', 2500, null),
('V1', 'Marché', 33, 'CT Sacrifice', 3000, null),
('V1', 'Marché', 34, 'CT Tranche', 3500, null),
('V1', 'Marché', 35, 'CT Effort', 3500, null),
('V1', 'Marché', 36, 'CT Bélier', 4000, null),
('V1', 'Marché', 37, 'CT Câlinerie', 5000, null),
('V1', 'Marché', 38, 'CT Danse Éveil', 6000, null),
('V1', 'Marché', 39, 'CT Damoclès', 8000, null),
('V1', 'Marché', 40, 'CT Mimi-Queue', 400, null),
('V1', 'Marché', 41, 'CT Rugissement', 400, null),
('V1', 'Marché', 42, 'CT Armure', 400, null),
('V1', 'Marché', 43, 'CT Repli', 400, null),
('V1', 'Marché', 44, 'CT Par Ici', 600, null),
('V1', 'Marché', 45, 'CT Encore', 800, null),
('V1', 'Marché', 46, 'CT Recyclage', 600, null),
('V1', 'Marché', 47, 'CT Racines', 800, null),
('V1', 'Marché', 48, 'CT Métronome', 1000, null),
('V1', 'Marché', 49, 'CT Para-Spore', 1000, null),
('V1', 'Marché', 50, 'CT Poudre Dodo', 1000, null),
('V1', 'Marché', 51, 'CT Doux Baiser', 1100, null),
('V1', 'Marché', 52, 'CT Charme', 1200, null),
('V1', 'Marché', 53, 'CT Échange', 1200, null),
('V1', 'Marché', 54, 'CT Bâillement', 1600, null),
('V1', 'Marché', 55, 'CT Hâte', 1600, null),
('V1', 'Marché', 56, 'CT Copie', 1800, null),
('V1', 'Marché', 57, 'CT Chargeur', 2000, null),
('V1', 'Marché', 58, 'CT Protection', 2000, null),
('V1', 'Marché', 59, 'CT Chatouille', 2400, null),
('V1', 'Marché', 60, 'CT Coup d''Main', 2400, null),
('V1', 'Marché', 61, 'CT Gonflette', 2400, null),
('V1', 'Marché', 62, 'CT Croissance', 2600, null),
('V1', 'Marché', 63, 'CT Lilliput', 3000, null),
('V1', 'Marché', 64, 'CT Abri', 3300, null),
('V1', 'Marché', 65, 'CT Atterrissage', 3600, null),
('V1', 'Marché', 66, 'CT E-Coque', 3600, null),
('V1', 'Marché', 67, 'CT Lait à Boire', 3600, null),
('V1', 'Marché', 68, 'CT Paresse', 3600, null),
('V1', 'Marché', 69, 'CT Repos', 3600, null),
('V1', 'Marché', 70, 'Repousse', 700, null),
('V1', 'Marché', 71, 'Miel', 300, null),
('V1', 'Marché', 72, 'Leurre Acier', 300, null),
('V1', 'Marché', 73, 'Leurre Combat', 300, null),
('V1', 'Marché', 74, 'Leurre Dragon', 300, null),
('V1', 'Marché', 75, 'Leurre Eau', 300, null),
('V1', 'Marché', 76, 'Leurre Électrique', 300, null),
('V1', 'Marché', 77, 'Leurre Fée', 300, null),
('V1', 'Marché', 78, 'Leurre Feu', 300, null),
('V1', 'Marché', 79, 'Leurre Glace', 300, null),
('V1', 'Marché', 80, 'Leurre Normal', 300, null),
('V1', 'Marché', 81, 'Leurre Insecte', 300, null),
('V1', 'Marché', 82, 'Leurre Plante', 300, null),
('V1', 'Marché', 83, 'Leurre Poison', 300, null),
('V1', 'Marché', 84, 'Leurre Psy', 300, null),
('V1', 'Marché', 85, 'Leurre Roche', 300, null),
('V1', 'Marché', 86, 'Leurre Sol', 300, null),
('V1', 'Marché', 87, 'Leurre Spectre', 300, null),
('V1', 'Marché', 88, 'Leurre Ténèbres', 300, null),
('V1', 'Marché', 89, 'Leurre Vol', 300, null),
('V2', 'Marché', 1, 'Baie Oran', 100, null),
('V2', 'Marché', 2, 'Baie Nanab', 150, null),
('V2', 'Marché', 3, 'Baie Fraive', 200, null),
('V2', 'Marché', 4, 'Baie Ceriz', 200, null),
('V2', 'Marché', 5, 'Lait Meumeu', 600, null),
('V2', 'Marché', 6, 'Engrais', 200, null),
('V2', 'Marché', 7, 'Épice bonus', 800, null),
('V2', 'Marché', 8, 'Miel', 300, null),
('V2', 'Marché', 9, 'Poké Ball', 200, null),
('V2', 'Marché', 10, 'Filet Ball', 1000, null),
('V2', 'Marché', 11, 'Faiblo Ball', 500, null),
('V2', 'Marché', 12, 'CT Coud''Boue', 200, null),
('V2', 'Marché', 13, 'CT Dard-Venin', 300, null),
('V2', 'Marché', 14, 'CT Frotte-Frimousse', 300, null),
('V2', 'Marché', 15, 'CT Vole-Vie', 450, null),
('V2', 'Marché', 16, 'CT Purédpois', 500, null),
('V2', 'Marché', 17, 'CT Picpic', 575, null),
('V2', 'Marché', 18, 'CT Danse Flammes', 600, null),
('V2', 'Marché', 19, 'CT Siphon', 600, null),
('V2', 'Marché', 20, 'CT Tourbi-Sable', 600, null),
('V2', 'Marché', 21, 'CT Acide', 800, null),
('V2', 'Marché', 22, 'CT Bombe Acide', 800, null),
('V2', 'Marché', 23, 'CT Éclate-Roc', 800, null),
('V2', 'Marché', 24, 'CT Feuillage', 800, null),
('V2', 'Marché', 25, 'CT Pistolet à O', 800, null),
('V2', 'Marché', 26, 'CT Tapotige', 800, null),
('V2', 'Marché', 27, 'CT Tornade', 800, null),
('V2', 'Marché', 28, 'CT Vent Féérique', 800, null),
('V2', 'Marché', 29, 'CT Éclair', 820, null),
('V2', 'Marché', 30, 'CT Flammèche', 820, null),
('V2', 'Marché', 31, 'CT Poudreuse', 820, null),
('V2', 'Marché', 32, 'CT Ouragan', 840, null),
('V2', 'Marché', 33, 'CT Aqua-Jet', 900, null),
('V2', 'Marché', 34, 'CT Éclats Glace', 900, null),
('V2', 'Marché', 35, 'CT Mach Punch', 900, null),
('V2', 'Marché', 36, 'CT Ombre Portée', 900, null),
('V2', 'Marché', 37, 'CT Pisto-Poing', 900, null),
('V2', 'Marché', 38, 'CT Vif Roc', 900, null),
('V2', 'Marché', 39, 'CT Fouet Lianes', 1075, null),
('V2', 'Marché', 40, 'CT Méga-Sangsue', 1200, null),
('V2', 'Marché', 41, 'CT Anti-Air', 1400, null),
('V2', 'Marché', 42, 'CT Bond', 1400, null),
('V2', 'Marché', 43, 'CT Bain de Smog', 1450, null),
('V2', 'Marché', 44, 'CT Désherbaffe', 1450, null),
('V2', 'Marché', 45, 'CT Nitrocharge', 1450, null),
('V2', 'Marché', 46, 'CT Choc Mental', 1550, null),
('V2', 'Marché', 47, 'CT Griffe Acier', 1550, null),
('V2', 'Marché', 48, 'CT Douche Froide', 1600, null),
('V2', 'Marché', 49, 'CT Rayon Chargé', 1600, null),
('V2', 'Marché', 50, 'CT Survinsecte', 1600, null),
('V2', 'Marché', 51, 'CT Queue-Poison', 1700, null),
('V2', 'Marché', 52, 'CT Gliss''Herbe', 1775, null),
('V2', 'Marché', 53, 'CT Crochet Venin', 1800, null),
('V2', 'Marché', 54, 'CT Toile Élek', 1800, null),
('V2', 'Marché', 55, 'CT Vent Glace', 1800, null),
('V2', 'Marché', 56, 'CT Tranch''Herbe', 1850, null),
('V2', 'Marché', 57, 'CT Vampibaiser', 2000, null),
('V2', 'Marché', 58, 'CT Onde de Choc', 2000, null),
('V2', 'Marché', 59, 'CT Piqûre', 2000, null),
('V2', 'Marché', 60, 'CT Calcination', 2200, null),
('V2', 'Marché', 61, 'CT Feuille Magik', 2200, null),
('V2', 'Marché', 62, 'CT Poing Ombre', 2200, null),
('V2', 'Marché', 63, 'CT Roue de Feu', 2300, null),
('V2', 'Marché', 64, 'CT Poing Sonique', 2400, null),
('V2', 'Marché', 65, 'CT Vibraqua', 2600, null),
('V2', 'Marché', 66, 'CT Bulles d''O', 2675, null),
('V2', 'Marché', 67, 'CT Ère Glaciaire', 2675, null),
('V2', 'Marché', 68, 'CT Onde Boréale', 2700, null),
('V2', 'Marché', 69, 'CT Saumure', 2775, null),
('V2', 'Marché', 70, 'CT Crocs Éclair', 2900, null),
('V2', 'Marché', 71, 'CT Crocs Feu', 2900, null),
('V2', 'Marché', 72, 'CT Crocs Givre', 2900, null),
('V2', 'Marché', 73, 'CT Étincelle', 2900, null),
('V2', 'Marché', 74, 'CT Feu Envieux', 3200, null),
('V2', 'Marché', 75, 'CT Botte Sucrette', 3400, null),
('V2', 'Marché', 76, 'CT Tranch''Aqua', 3500, null),
('V2', 'Marché', 77, 'CT Poing Éclair', 3600, null),
('V2', 'Marché', 78, 'CT Poing Feu', 3600, null),
('V2', 'Marché', 79, 'CT Poing Glace', 3600, null),
('V2', 'Marché', 80, 'CT Poing Obscur', 3600, null),
('V2', 'Marché', 81, 'CT Balle Graine', 3775, null),
('V2', 'Marché', 82, 'CT Ball''Météo', 3775, null),
('V2', 'Marché', 83, 'CT Vampi-Poing', 3900, null),
('V2', 'Marché', 84, 'CT Coqui-Lame', 4000, null),
('V2', 'Marché', 85, 'CT Canon Graine', 4400, null),
('V2', 'Marché', 86, 'CT Danse Aquatique', 4400, null),
('V2', 'Marché', 87, 'CT Change-Éclair', 4500, null),
('V2', 'Marché', 88, 'CT Feu ensorcelé', 4600, null),
('V2', 'Marché', 89, 'CT Giga-Sangsue', 4800, null),
('V2', 'Marché', 90, 'CT Acide Malique', 4800, null),
('V2', 'Marché', 91, 'CT Cascade', 4800, null),
('V2', 'Marché', 92, 'CT Danse du Feu', 4800, null),
('V2', 'Marché', 93, 'CT Force G', 4800, null),
('V2', 'Marché', 94, 'CT Fouet de Feu', 4800, null),
('V2', 'Marché', 95, 'CT Ébullition', 4900, null),
('V2', 'Marché', 96, 'CT Indignition', 5000, null),
('V2', 'Marché', 97, 'CT Chant Flamboyant', 5000, null),
('V2', 'Marché', 98, 'CT Ébullilave', 5000, null),
('V2', 'Marché', 99, 'CT Tir de Précision', 5000, null),
('V2', 'Marché', 100, 'CT Triplattaque', 5000, null),
('V2', 'Marché', 101, 'CT Acrobatie', 5075, null),
('V2', 'Marché', 102, 'CT Aqua-Brèche', 5200, null),
('V2', 'Marché', 103, 'CT Pied Brûleur', 5300, null),
('V2', 'Marché', 104, 'CT Souffle Glacé', 5800, null),
('V2', 'Marché', 105, 'CT Choc Venin', 5800, null),
('V2', 'Marché', 106, 'CT Hydrovapeur', 5800, null),
('V2', 'Marché', 107, 'CT Hydro-Queue', 5800, null),
('V2', 'Marché', 108, 'CT Éco-Sphère', 5900, null),
('V2', 'Marché', 109, 'CT Mortier Matcha', 6000, null),
('V2', 'Marché', 110, 'CT Lance-Flammes', 6000, null),
('V2', 'Marché', 111, 'CT Ocroupi', 6100, null),
('V2', 'Marché', 112, 'CT Lame Feuille', 6200, null),
('V2', 'Marché', 113, 'CT Aria de l''Écume', 6400, null),
('V2', 'Marché', 114, 'CT Tempête Florale', 6400, null),
('V2', 'Marché', 115, 'CT Lame en Peine', 7000, null),
('V2', 'Marché', 116, 'CT Surf', 7000, null),
('V2', 'Marché', 117, 'CT Pince-Masse', 7700, null),
('V2', 'Marché', 118, 'CT Feu Sacré', 8200, null),
('V2', 'Marché', 119, 'CT Feu d''Enfer', 9000, null),
('V2', 'Marché', 120, 'CT Aquatacle', 9000, null),
('V2', 'Marché', 121, 'CT Hydrocanon', 9200, null),
('V2', 'Marché', 122, 'CT Martobois', 9200, null),
('V2', 'Marché', 123, 'CT Déflagration', 9400, null),
('V2', 'Marché', 124, 'CT Boutefeu', 9500, null),
('V2', 'Marché', 125, 'CT Jet de Vapeur', 9550, null),
('V2', 'Marché', 126, 'CT Canon Blindé', 10000, null),
('V2', 'Marché', 127, 'CT Lance-Soleil', 10000, null),
('V2', 'Marché', 128, 'CT Danse Fleurs', 11200, null),
('V2', 'Marché', 129, 'CT Grand Courroux', 11200, null),
('V2', 'Marché', 130, 'CT Mégafouet', 11200, null),
('V2', 'Marché', 131, 'CT Surchauffe', 12000, null),
('V2', 'Marché', 132, 'CT Tempête Verte', 12000, null),
('V2', 'Marché', 133, 'CT Fulmigraine', 12500, null),
('V2', 'Marché', 134, 'CT Flamme Ultime', 13400, null),
('V2', 'Marché', 135, 'CT Flamme Bleue', 14400, null),
('V2', 'Marché', 136, 'CT Magie Florale', 14575, null),
('V2', 'Marché', 137, 'CT Herblast', 16000, null),
('V2', 'Marché', 138, 'CT Éruption', 17000, null),
('V2', 'Marché', 139, 'CT Giclédo', 17000, null),
('V2', 'Marché', 140, 'CT Hydroblast', 17000, null),
('V2', 'Marché', 141, 'CT Rafale Feu', 17000, null),
('V2', 'Marché', 142, 'CT Végé-Attaque', 17000, null),
('V2', 'Marché', 143, 'CT Coup Victoire', 26000, null),
('V2', 'Marché', 144, 'CT Acidarmure', 4500, null),
('V2', 'Marché', 145, 'CT Anneau Hydro', 1200, null),
('V2', 'Marché', 146, 'CT Appel Défense', 2400, null),
('V2', 'Marché', 147, 'CT Aurore', 3600, null),
('V2', 'Marché', 148, 'CT Brume', 1000, null),
('V2', 'Marché', 149, 'CT Brume Capiteuse', 1000, null),
('V2', 'Marché', 150, 'CT Buée Noire', 1400, null),
('V2', 'Marché', 151, 'CT Cage Éclair', 1000, null),
('V2', 'Marché', 152, 'CT Chargeur', 2000, null),
('V2', 'Marché', 153, 'CT Copie-Type', 1200, null),
('V2', 'Marché', 154, 'CT Cotogarde', 6000, null),
('V2', 'Marché', 155, 'CT Croco Larme', 1200, null),
('V2', 'Marché', 156, 'CT Détrempage', 1200, null),
('V2', 'Marché', 157, 'CT Doux Parfum', 1200, null),
('V2', 'Marché', 158, 'CT Feu Follet', 1000, null),
('V2', 'Marché', 159, 'CT Fil Toxique', 1600, null),
('V2', 'Marché', 160, 'CT Garde-à-Joues', 2800, null),
('V2', 'Marché', 161, 'CT Gaz Toxik', 1000, null),
('V2', 'Marché', 162, 'CT Habanerage', 1400, null),
('V2', 'Marché', 163, 'CT Imitation', 1200, null),
('V2', 'Marché', 164, 'CT Jet de sable', 600, null),
('V2', 'Marché', 165, 'CT Larme à l''Œil', 2400, null),
('V2', 'Marché', 166, 'CT Lumi-Queue', 4500, null),
('V2', 'Marché', 167, 'CT Maléfice Sylvain', 1200, null),
('V2', 'Marché', 168, 'CT Onde Folie', 1400, null),
('V2', 'Marché', 169, 'CT Ondes Étranges', 1200, null),
('V2', 'Marché', 170, 'CT Papillodanse', 6000, null),
('V2', 'Marché', 171, 'CT Para-Spore', 1000, null),
('V2', 'Marché', 172, 'CT Piège de Fil', 3600, null),
('V2', 'Marché', 173, 'CT Poudre Dodo', 1000, null),
('V2', 'Marché', 174, 'CT Poudre Magique', 1200, null),
('V2', 'Marché', 175, 'CT Poudre Toxik', 1000, null),
('V2', 'Marché', 176, 'CT Rayon Simple', 1000, null),
('V2', 'Marché', 177, 'CT Reflet', 1600, null),
('V2', 'Marché', 178, 'CT Regard Touchant', 800, null),
('V2', 'Marché', 179, 'CT Rempart Brûlant', 3600, null),
('V2', 'Marché', 180, 'CT Soucigraine', 1000, null),
('V2', 'Marché', 181, 'CT Spore', 1800, null),
('V2', 'Marché', 182, 'CT Spore Coton', 1200, null),
('V2', 'Marché', 183, 'CT Suc Digestif', 1000, null),
('V2', 'Marché', 184, 'CT Synthèse', 3600, null),
('V2', 'Marché', 185, 'CT Tempête de Sable', 2000, null),
('V2', 'Marché', 186, 'CT Grêle', 2000, null),
('V2', 'Marché', 187, 'CT Toxik', 1600, null),
('V2', 'Marché', 188, 'CT Ultrason', 900, null),
('V2', 'Marché', 189, 'CT Vole-Force', 3000, null),
('V2', 'Marché', 190, 'Leurre Acier', 300, null),
('V2', 'Marché', 191, 'Leurre Combat', 300, null),
('V2', 'Marché', 192, 'Leurre Dragon', 300, null),
('V2', 'Marché', 193, 'Leurre Eau', 300, null),
('V2', 'Marché', 194, 'Leurre Électrique', 300, null),
('V2', 'Marché', 195, 'Leurre Fée', 300, null),
('V2', 'Marché', 196, 'Leurre Feu', 300, null),
('V2', 'Marché', 197, 'Leurre Glace', 300, null),
('V2', 'Marché', 198, 'Leurre Normal', 300, null),
('V2', 'Marché', 199, 'Leurre Insecte', 300, null),
('V2', 'Marché', 200, 'Leurre Plante', 300, null),
('V2', 'Marché', 201, 'Leurre Poison', 300, null),
('V2', 'Marché', 202, 'Leurre Psy', 300, null),
('V2', 'Marché', 203, 'Leurre Roche', 300, null),
('V2', 'Marché', 204, 'Leurre Sol', 300, null),
('V2', 'Marché', 205, 'Leurre Spectre', 300, null),
('V2', 'Marché', 206, 'Leurre Ténèbres', 300, null),
('V2', 'Marché', 207, 'Leurre Vol', 300, null),
('V3', 'Boutique', 1, 'Poké Ball', 200, null),
('V3', 'Boutique', 2, 'Super Ball', 600, null),
('V3', 'Boutique', 3, 'Faiblo Ball', 500, null),
('V3', 'Boutique', 4, 'Soin Ball', 300, null),
('V3', 'Boutique', 5, 'Chrono Ball', 1000, null),
('V3', 'Boutique', 6, 'Filet Ball', 1000, null),
('V3', 'Boutique', 7, 'Baie Oran', 100, null),
('V3', 'Boutique', 8, 'Baie Nanab', 150, null),
('V3', 'Boutique', 9, 'Baie Fraive', 200, null),
('V3', 'Boutique', 10, 'Baie Ceriz', 200, null),
('V3', 'Boutique', 11, 'Engrais', 200, null),
('V3', 'Boutique', 12, 'Potion', 200, null),
('V3', 'Boutique', 13, 'Super Potion', 700, null),
('V3', 'Boutique', 14, 'Protéine', 10000, null),
('V3', 'Boutique', 15, 'Fer', 10000, null),
('V3', 'Boutique', 16, 'Calcium', 10000, null),
('V3', 'Boutique', 17, 'Zinc', 10000, null),
('V3', 'Boutique', 18, 'Carbone', 10000, null),
('V3', 'Boutique', 19, 'Repousse', 700, null),
('V3', 'Boutique', 20, 'CT Éclate-Roc', 800, null),
('V3', 'Boutique', 21, 'CT Boul''Armure', 1000, null),
('V3', 'Boutique', 22, 'CT Poliroche', 1000, null),
('V3', 'Boutique', 23, 'CT Jet-Pierres', 1000, null),
('V3', 'Boutique', 24, 'CT Piège de Roc', 1500, null),
('V3', 'Boutique', 25, 'CT Météores', 1800, null),
('V3', 'Boutique', 26, 'CT Tomberoche', 2000, null),
('V3', 'Boutique', 27, 'CT Pouvoir Antique', 2200, null),
('V3', 'Boutique', 28, 'CT Écrasement', 2500, null),
('V3', 'Boutique', 29, 'CT Aiguisage', 3000, null),
('V3', 'Boutique', 30, 'CT Boule Roc', 4000, null),
('V3', 'Boutique', 31, 'CT Mur de Fer', 4500, null),
('V3', 'Boutique', 32, 'CT Éboulement', 5000, null),
('V3', 'Boutique', 33, 'CT Roulade', 5000, null),
('V3', 'Boutique', 34, 'CT Force', 5500, null),
('V3', 'Boutique', 35, 'CT Tunnel', 5500, null),
('V3', 'Boutique', 36, 'CT Rayon Gemme', 5500, null),
('V3', 'Boutique', 37, 'CT Luminocanon', 5600, null),
('V3', 'Boutique', 38, 'CT Tunnelier', 5700, null),
('V3', 'Boutique', 39, 'CT Tête de Fer', 5800, null),
('V3', 'Boutique', 40, 'CT Téra Explosion', 6000, null),
('V3', 'Boutique', 41, 'CT Fulmifer', 6000, null),
('V3', 'Boutique', 42, 'CT Fracass''Tête', 10000, null),
('V3', 'Musée', 1, 'Bloc de Tourbe', 3000, null),
('V3', 'Musée', 2, 'Pierre Ovale', 3000, null),
('V3', 'Musée', 3, 'Sachet Senteur', 3000, null),
('V3', 'Musée', 4, 'Joyau Insecte', 3000, null),
('V3', 'Musée', 5, 'Protecteur', 3000, null),
('V3', 'Musée', 6, 'Pierre Foudre', 3000, null),
('V3', 'Musée', 7, 'Joyau Psy', 3000, null),
('V3', 'Musée', 8, 'Roche Royale', 3000, null),
('V3', 'Musée', 9, 'Pierre Aube', 3000, null),
('V3', 'Musée', 10, 'Écaille Draco', 3000, null),
('V3', 'Musée', 11, 'Pierre Feu', 3000, null),
('V3', 'Musée', 12, 'Pierre Eau', 3000, null),
('V3', 'Musée', 13, 'Pierre Plante', 3000, null),
('V3', 'Musée', 14, 'Pierre Éclat', 3000, null),
('V3', 'Musée', 15, 'Pierre Glace', 3000, null),
('V3', 'Musée', 16, 'Peau Métal', 3000, null),
('V3', 'Musée', 17, 'Pierre Lune', 3000, null),
('V3', 'Musée', 18, 'Pierre Nuit', 3000, null),
('V4', 'Boutique', 1, 'Poké Ball', 200, null),
('V4', 'Boutique', 2, 'Super Ball', 600, null),
('V4', 'Boutique', 3, 'Hyper Ball', 800, null),
('V4', 'Boutique', 4, 'Faiblo Ball', 500, null),
('V4', 'Boutique', 5, 'Soin Ball', 300, null),
('V4', 'Boutique', 6, 'Rapide Ball', 1000, null),
('V4', 'Boutique', 7, 'Chrono Ball', 1000, null),
('V4', 'Boutique', 8, 'Filet Ball', 1000, null),
('V4', 'Boutique', 9, 'Baie Oran', 100, null),
('V4', 'Boutique', 10, 'Baie Sitrus', 300, null),
('V4', 'Boutique', 11, 'Baie Nanab', 150, null),
('V4', 'Boutique', 12, 'Baie Fraive', 200, null),
('V4', 'Boutique', 13, 'Baie Ceriz', 200, null),
('V4', 'Boutique', 14, 'Baie Prine', 350, null),
('V4', 'Boutique', 15, 'Engrais', 200, null),
('V4', 'Boutique', 16, 'Potion', 200, null),
('V4', 'Boutique', 17, 'Super Potion', 700, null),
('V4', 'Boutique', 18, 'Hyper Potion', 1500, null),
('V4', 'Boutique', 19, 'Guérison', 3000, null),
('V4', 'Boutique', 20, 'Rappel', 2000, null),
('V4', 'Boutique', 21, 'Rappel Max', 5000, null),
('V4', 'Boutique', 22, 'Protéine', 10000, null),
('V4', 'Boutique', 23, 'Fer', 10000, null),
('V4', 'Boutique', 24, 'Calcium', 10000, null),
('V4', 'Boutique', 25, 'Zinc', 10000, null),
('V4', 'Boutique', 26, 'Carbone', 10000, null),
('V4', 'Boutique', 27, 'PV Plus', 10000, null),
('V4', 'Boutique', 28, 'Double Extra', 2500, null),
('V4', 'Boutique', 29, 'Esquive Extra', 1500, null),
('V4', 'Boutique', 30, 'CT Croc Fatal', 4000, null),
('V4', 'Boutique', 31, 'CT Effort', 3500, null),
('V4', 'Boutique', 32, 'CT Empal''Korne', 9000, null),
('V4', 'Boutique', 33, 'CT Gigotage', 3500, null),
('V4', 'Boutique', 34, 'CT Guillotine', 9000, null),
('V4', 'Boutique', 35, 'CT Gyroballe', 5000, null),
('V4', 'Boutique', 36, 'CT Presse', 6000, null),
('V4', 'Boutique', 37, 'CT Pression Extrême', 5000, null),
('V4', 'Boutique', 38, 'CT Relâche', 6000, null),
('V4', 'Boutique', 39, 'CT Tacle Lourd', 5500, null),
('V4', 'Boutique', 40, 'CT Prolifération', 4500, null),
('V4', 'Boutique', 41, 'CT Plumo-Queue', 3700, null),
('V4', 'Boutique', 42, 'CT Ruse', 500, null),
('V4', 'Boutique', 43, 'CT Coup Double', 2800, null),
('V4', 'Boutique', 44, 'CT Bluff', 1000, null),
('V4', 'Boutique', 45, 'CT Charge', 800, null),
('V4', 'Boutique', 46, 'CT Éclair', 820, null),
('V4', 'Boutique', 47, 'CT Écras''Face', 800, null),
('V4', 'Boutique', 48, 'CT Faux-Chage', 900, null),
('V4', 'Boutique', 49, 'CT Griffe', 800, null),
('V4', 'Boutique', 50, 'CT Jackpot', 1000, null),
('V4', 'Boutique', 51, 'CT Pisto-Poing', 900, null),
('V4', 'Boutique', 52, 'CT Retenue', 900, null),
('V4', 'Boutique', 53, 'CT Vive-Attaque', 1000, null),
('V4', 'Boutique', 54, 'CT Griffe Acier', 1550, null),
('V4', 'Boutique', 55, 'CT Rayon Chargé', 1600, null),
('V4', 'Boutique', 56, 'CT Aboiement', 1500, null),
('V4', 'Boutique', 57, 'CT Assurance', 2800, null),
('V4', 'Boutique', 58, 'CT Larcin', 2500, null),
('V4', 'Boutique', 59, 'CT Morsure', 2500, null),
('V4', 'Boutique', 60, 'CT Onde de Choc', 2000, null),
('V4', 'Boutique', 61, 'CT Écrasement', 2500, null),
('V4', 'Boutique', 62, 'CT Étincelle', 2900, null),
('V4', 'Boutique', 63, 'CT Koud''Korne', 2700, null),
('V4', 'Boutique', 64, 'CT Parabocharge', 3800, null),
('V4', 'Boutique', 65, 'CT Ailes d''Acier', 3200, null),
('V4', 'Boutique', 66, 'CT Change-Éclair', 4500, null),
('V4', 'Boutique', 67, 'CT Coup d''Boule', 3800, null),
('V4', 'Boutique', 68, 'CT Estocorne', 3400, null),
('V4', 'Boutique', 69, 'CT Façade', 4000, null),
('V4', 'Boutique', 70, 'CT Monte-Tension', 3200, null),
('V4', 'Boutique', 71, 'CT Vif Éclair', 3300, null),
('V4', 'Boutique', 72, 'CT Éclate Griffe', 4400, null),
('V4', 'Boutique', 73, 'CT Coup d''Jus', 5000, null),
('V4', 'Boutique', 74, 'CT Croque Fort', 4800, null),
('V4', 'Boutique', 75, 'CT Électrikipik', 5000, null),
('V4', 'Boutique', 76, 'CT Luminocanon', 5600, null),
('V4', 'Boutique', 77, 'CT Mâchouille', 4800, null),
('V4', 'Boutique', 78, 'CT Overdrive', 4500, null),
('V4', 'Boutique', 79, 'CT Vitesse Extrême', 5000, null),
('V4', 'Boutique', 80, 'CT Bélier', 4000, null),
('V4', 'Boutique', 81, 'CT Brouhaha', 5400, null),
('V4', 'Boutique', 82, 'CT Éclair Fou', 4800, null),
('V4', 'Boutique', 83, 'CT Poing Météore', 6000, null),
('V4', 'Boutique', 84, 'CT Tonnerre', 6000, null),
('V4', 'Boutique', 85, 'CT Dérapage', 6800, null),
('V4', 'Boutique', 86, 'CT Éclair Croix', 7400, null),
('V4', 'Boutique', 87, 'CT Hyperceuse', 7600, null),
('V4', 'Boutique', 88, 'CT Jugement', 7400, null),
('V4', 'Boutique', 89, 'CT Queue de Fer', 6500, null),
('V4', 'Boutique', 90, 'CT Turbo Volt', 7400, null),
('V4', 'Boutique', 91, 'CT Typhon Fulgurant', 7600, null),
('V4', 'Boutique', 92, 'CT Volt Assaut', 6500, null),
('V4', 'Boutique', 93, 'CT Fatal-Foudre', 8800, null),
('V4', 'Boutique', 94, 'CT Roue Libre', 9600, null),
('V4', 'Boutique', 95, 'CT Double Décharge', 11200, null),
('V4', 'Boutique', 96, 'CT Élecanon', 9500, null),
('V4', 'Boutique', 97, 'CT Électacle', 9500, null),
('V4', 'Boutique', 98, 'CT Mania', 11200, null),
('V4', 'Boutique', 99, 'CT Charge Foudre', 14400, null),
('V4', 'Boutique', 100, 'CT Fulgurayon', 12500, null),
('V4', 'Boutique', 101, 'CT Métalliroue', 13400, null),
('V4', 'Boutique', 102, 'CT Dernier Recours', 13000, null),
('V4', 'Boutique', 103, 'CT Métalaser', 13000, null),
('V4', 'Boutique', 104, 'CT Giga Impact', 17000, null),
('V4', 'Boutique', 105, 'CT Ultralaser', 17000, null),
('V4', 'Boutique', 106, 'CT Abri', 3300, null),
('V4', 'Boutique', 107, 'CT Armure', 400, null),
('V4', 'Boutique', 108, 'CT Avale', 2400, null),
('V4', 'Boutique', 109, 'CT Barrage', 1000, null),
('V4', 'Boutique', 110, 'CT Blabla Dodo', 800, null),
('V4', 'Boutique', 111, 'CT Boost', 1600, null),
('V4', 'Boutique', 112, 'CT Cage Éclair', 1000, null),
('V4', 'Boutique', 113, 'CT Change-Vitesse', 5000, null),
('V4', 'Boutique', 114, 'CT Chargeur', 2000, null),
('V4', 'Boutique', 115, 'CT Conversion', 800, null),
('V4', 'Boutique', 116, 'CT Conversion 2', 1000, null),
('V4', 'Boutique', 117, 'CT Coup d''Main', 2400, null),
('V4', 'Boutique', 118, 'CT Croissance', 2600, null),
('V4', 'Boutique', 119, 'CT Entrave', 1200, null),
('V4', 'Boutique', 120, 'CT Étrennes', 1000, null),
('V4', 'Boutique', 121, 'CT Goudronnage', 1400, null),
('V4', 'Boutique', 122, 'CT Grand Nettoyage', 4000, null),
('V4', 'Boutique', 123, 'CT Grincement', 1200, null),
('V4', 'Boutique', 124, 'CT Grondement', 1000, null),
('V4', 'Boutique', 125, 'CT Groz''Yeux', 400, null),
('V4', 'Boutique', 126, 'CT Hurlement', 1200, null),
('V4', 'Boutique', 127, 'CT Lilliput', 3000, null),
('V4', 'Boutique', 128, 'CT Magné-Contrôle', 1600, null),
('V4', 'Boutique', 129, 'CT Mains Jointes', 400, null),
('V4', 'Boutique', 130, 'CT Métronome', 1000, null),
('V4', 'Boutique', 131, 'CT Mur de Fer', 4500, null),
('V4', 'Boutique', 132, 'CT Paresse', 3600, null),
('V4', 'Boutique', 133, 'CT Rayon Simple', 1000, null),
('V4', 'Boutique', 134, 'CT Recyclage', 600, null),
('V4', 'Boutique', 135, 'CT Rugissement', 400, null),
('V4', 'Boutique', 136, 'CT Soin', 3600, null),
('V4', 'Boutique', 137, 'CT Stockage', 2400, null),
('V4', 'Boutique', 138, 'CT Strido-Son', 1200, null),
('V4', 'Boutique', 139, 'CT Ténacité', 1800, null),
('V4', 'Boutique', 140, 'CT Verrouillage', 1000, null),
('V4', 'Boutique', 141, 'CT Vol Magnétik', 1200, null),
('V4', 'Boutique', 142, 'Repousse', 700, null),
('V4', 'Boutique', 143, 'Miel', 300, null),
('V4', 'Boutique', 144, 'Super Bonbon', 5000, null),
('V4', 'Boutique', 145, 'Pilule Talent', 100000, null),
('V4', 'Boutique', 146, 'Bloc de Tourbe', 3000, null),
('V4', 'Boutique', 147, 'Pierre Ovale', 3000, null),
('V4', 'Boutique', 148, 'Sachet Senteur', 3000, null),
('V4', 'Boutique', 149, 'Joyau Insecte', 3000, null),
('V4', 'Boutique', 150, 'Protecteur', 3000, null),
('V4', 'Boutique', 151, 'Pierre Foudre', 3000, null),
('V4', 'Boutique', 152, 'Joyau Psy', 3000, null),
('V4', 'Boutique', 153, 'Roche Royale', 3000, null),
('V4', 'Boutique', 154, 'Pierre Aube', 3000, null),
('V4', 'Boutique', 155, 'Écaille Draco', 3000, null),
('V4', 'Boutique', 156, 'Pierre Feu', 3000, null),
('V4', 'Boutique', 157, 'Pierre Eau', 3000, null),
('V4', 'Boutique', 158, 'Pierre Plante', 3000, null),
('V4', 'Boutique', 159, 'Pierre Éclat', 3000, null),
('V4', 'Boutique', 160, 'Pierre Glace', 3000, null),
('V4', 'Boutique', 161, 'Peau Métal', 3000, null),
('V4', 'Boutique', 162, 'Pierre Lune', 3000, null),
('V4', 'Boutique', 163, 'Pierre Nuit', 3000, null),
('V4', 'Boutique', 164, 'Motisma', null, 'U479'),
('V4', 'Boutique', 165, 'Cartouche de jeu vidéo', 5000, null),
('V4', 'Boutique', 166, 'Leurre Acier', 300, null),
('V4', 'Boutique', 167, 'Leurre Combat', 300, null),
('V4', 'Boutique', 168, 'Leurre Dragon', 300, null),
('V4', 'Boutique', 169, 'Leurre Eau', 300, null),
('V4', 'Boutique', 170, 'Leurre Électrique', 300, null),
('V4', 'Boutique', 171, 'Leurre Fée', 300, null),
('V4', 'Boutique', 172, 'Leurre Feu', 300, null),
('V4', 'Boutique', 173, 'Leurre Glace', 300, null),
('V4', 'Boutique', 174, 'Leurre Normal', 300, null),
('V4', 'Boutique', 175, 'Leurre Insecte', 300, null),
('V4', 'Boutique', 176, 'Leurre Plante', 300, null),
('V4', 'Boutique', 177, 'Leurre Poison', 300, null),
('V4', 'Boutique', 178, 'Leurre Psy', 300, null),
('V4', 'Boutique', 179, 'Leurre Roche', 300, null),
('V4', 'Boutique', 180, 'Leurre Sol', 300, null),
('V4', 'Boutique', 181, 'Leurre Spectre', 300, null),
('V4', 'Boutique', 182, 'Leurre Ténèbres', 300, null),
('V4', 'Boutique', 183, 'Leurre Vol', 300, null);
-- Ce que rapporte un objet revendu (862 objets).
delete from public.resale_prices;
insert into public.resale_prices (item, price, bonus_at) values
('Poké Ball', 200, null),
('Super Ball', 600, null),
('Hyper Ball', 800, null),
('Faiblo Ball', 500, null),
('Soin Ball', 300, null),
('Rapide Ball', 1000, null),
('Chrono Ball', 1000, null),
('Filet Ball', 1000, null),
('Master Ball', 100000, null),
('Potion', 200, null),
('Super Potion', 700, null),
('Lait Meumeu', 600, null),
('Hyper Potion', 1500, null),
('Guérison', 3000, null),
('Rappel', 2000, null),
('Rappel Max', 5000, null),
('Cendres Sacrées', 100000, null),
('Baie Oran', 100, null),
('Baie Sitrus', 300, null),
('Baie Nanab', 150, null),
('Baie Fraive', 200, null),
('Baie Ceriz', 200, null),
('Baie Prine', 350, null),
('Restes', 20000, null),
('Griffe Rasoir', 15000, null),
('Bandeau', 10000, null),
('Grelot Coque', 20000, null),
('Loupe', 20000, null),
('Pièce Rune', 10000, null),
('Protéine', 10000, null),
('Fer', 10000, null),
('Calcium', 10000, null),
('Zinc', 10000, null),
('Carbone', 10000, null),
('PV Plus', 10000, null),
('Double Extra', 2500, null),
('Esquive Extra', 1500, null),
('Épice bonus', 800, null),
('Super Bonbon', 5000, null),
('Pilule Talent', 100000, null),
('Bloc de Tourbe', 3000, null),
('Pierre Ovale', 3000, null),
('Sachet Senteur', 3000, null),
('Joyau Insecte', 3000, null),
('Pierre Foudre', 3000, null),
('Protecteur', 3000, null),
('Joyau Psy', 3000, null),
('Roche Royale', 3000, null),
('Pierre Aube', 3000, null),
('Écaille Draco', 3000, null),
('Pierre Feu', 3000, null),
('Pierre Eau', 3000, null),
('Pierre Plante', 3000, null),
('Pierre Éclat', 3000, null),
('Pierre Glace', 3000, null),
('Pierre Lune', 3000, null),
('Peau Métal', 3000, null),
('Pierre Nuit', 3000, null),
('Rouleau du Feu', 10000, null),
('Rouleau du Dragon', 10000, null),
('Lance électrique', 5000, null),
('Armure enflammée', 5000, null),
('Casque kabuto', 5000, null),
('Shuriken sombres', 5000, null),
('Engrais', 200, null),
('Repousse', 700, null),
('Miel', 300, null),
('Petit Champignon', 250, null),
('Perle', 1000, null),
('Poussière d''Étoile', 1000, null),
('Os Rare', 2500, null),
('Gros Champignon', 2500, null),
('Grande Perle', 4000, null),
('Morceau d''Étoile', 4900, null),
('Pépite', 5000, 'Musée'),
('Champignon Suave', 7500, null),
('Maxi Pépite', 10000, 'Musée'),
('Perle Triple', 15000, null),
('Morceau de Comète', 15000, null),
('Fossile Dôme', 7000, 'Musée'),
('Nautile', 7000, 'Musée'),
('Vieil Ambre', 7000, 'Musée'),
('Fossile Racine', 7000, 'Musée'),
('Fossile Griffe', 7000, 'Musée'),
('Fossile Crâne', 7000, 'Musée'),
('Fossile Armure', 7000, 'Musée'),
('Fossile Plume', 7000, 'Musée'),
('Fossile Plaque', 7000, 'Musée'),
('Fossile Mâchoire', 7000, 'Musée'),
('Fossile Nageoire', 7000, 'Musée'),
('Fossile Oiseau', 7000, 'Musée'),
('Fossile Aileron', 7000, 'Musée'),
('Fossile Poisson', 7000, 'Musée'),
('Fossile Dragon', 7000, 'Musée'),
('CT Abattage', 2200, null),
('CT Aboiement', 1500, null),
('CT Abri', 3300, null),
('CT Acidarmure', 4500, null),
('CT Acide', 800, null),
('CT Acide Malique', 4800, null),
('CT Acrobatie', 5075, null),
('CT Acupression', 1000, null),
('CT Affilage', 1000, null),
('CT Aiguisage', 3000, null),
('CT Ailes Psycho', 4400, null),
('CT Ailes d''Acier', 3200, null),
('CT Aire d''Eau', 4400, null),
('CT Aire d''Herbe', 4400, null),
('CT Aire de Feu', 4400, null),
('CT Allègement', 1000, null),
('CT Amass''Sable', 1000, null),
('CT Amnésie', 1000, null),
('CT Ancrage', 4400, null),
('CT Anneau Hydro', 1200, null),
('CT Anti-Air', 1400, null),
('CT Anti-Brume', 1000, null),
('CT Appel Attaque', 5800, null),
('CT Appel Défense', 2400, null),
('CT Après Vous', 1000, null),
('CT Aqua-Brèche', 5200, null),
('CT Aqua-Jet', 900, null),
('CT Aquatacle', 9000, null),
('CT Aria de l''Écume', 6400, null),
('CT Armure', 400, null),
('CT Aromathérapie', 1000, null),
('CT Assaut Frontal', 11200, null),
('CT Assurance', 2800, null),
('CT Astuce Force', 1000, null),
('CT Atterrissage', 3600, null),
('CT Attraction', 1000, null),
('CT Aurasphère', 4400, null),
('CT Aurore', 3600, null),
('CT Avalanche', 2200, null),
('CT Avale', 2400, null),
('CT Aéroblast', 7400, null),
('CT Aéropique', 2200, null),
('CT Babil', 2700, null),
('CT Bain de Smog', 1450, null),
('CT Balance', 1000, null),
('CT Balayette', 2700, null),
('CT Ball''Brume', 6600, null),
('CT Ball''Météo', 3775, null),
('CT Ball''Ombre', 4400, null),
('CT Balle Graine', 3775, null),
('CT Ballon Brûlant', 11200, null),
('CT Bang Sonique', 15800, null),
('CT Barrage', 1000, null),
('CT Baston', 200, null),
('CT Bec Vrille', 4400, null),
('CT Bec-Canon', 7400, null),
('CT Berceuse', 1000, null),
('CT Big Splash', 4400, null),
('CT Bise Glaciaire', 7400, null),
('CT Bisou Esquimau', 200, null),
('CT Blabla Dodo', 800, null),
('CT Blizzard', 9200, null),
('CT Blockhaus', 1000, null),
('CT Bluff', 1000, null),
('CT Bombe Acide', 800, null),
('CT Bombe Beurk', 5800, null),
('CT Bombe au Sirop', 2200, null),
('CT Bond', 1400, null),
('CT Bonhomme de neige', 1000, null),
('CT Boost', 1600, null),
('CT Botte Sucrette', 3400, null),
('CT Bouclier Royal', 1000, null),
('CT Boul''Armure', 1000, null),
('CT Boule Pollen', 5800, null),
('CT Boule Roc', 4000, null),
('CT Bourdon', 5800, null),
('CT Boutefeu', 9500, null),
('CT Branchicrok', 5100, null),
('CT Brouhaha', 5400, null),
('CT Brouillard', 1000, null),
('CT Brume', 1000, null),
('CT Brume Capiteuse', 1000, null),
('CT Bulles d''O', 2675, null),
('CT Buée Noire', 1400, null),
('CT Bâillement', 1600, null),
('CT Bélier', 4000, null),
('CT Caboche-Kaboum', 18400, null),
('CT Cadeau', 2000, null),
('CT Cage Éclair', 1000, null),
('CT Calcination', 2200, null),
('CT Camaraderie', 1000, null),
('CT Canicule', 6600, null),
('CT Canon Blindé', 10000, null),
('CT Canon Dynamax', 7400, null),
('CT Canon Floral', 13400, null),
('CT Canon Graine', 4400, null),
('CT Canon d''amour', 13400, null),
('CT Carapiège', 18400, null),
('CT Cascade', 4800, null),
('CT Casse du siècle', 13400, null),
('CT Casse-Brique', 3800, null),
('CT Cavalerie Alourdie', 5100, null),
('CT Cavalerie Lourde', 6600, null),
('CT Cent Rancunes', 3800, null),
('CT Centrifugifle', 2200, null),
('CT Champ Brumeux', 1000, null),
('CT Champ Herbu', 1000, null),
('CT Champ Psychique', 1000, null),
('CT Champ Électrifié', 1000, null),
('CT Champlification', 1400, null),
('CT Change-Côté', 1000, null),
('CT Change-Vitesse', 5000, null),
('CT Change-Éclair', 4500, null),
('CT Chant Antique', 3800, null),
('CT Chant Flamboyant', 5000, null),
('CT Chant funeste', 1000, null),
('CT Charge', 800, null),
('CT Charge Foudre', 14400, null),
('CT Charge Glaive', 11200, null),
('CT Charge Os', 300, null),
('CT Chargeur', 2000, null),
('CT Charme', 1200, null),
('CT Chatouille', 2400, null),
('CT Chaîne Malsaine', 7400, null),
('CT Choc Mental', 1550, null),
('CT Choc Météore', 7400, null),
('CT Choc Psy', 4400, null),
('CT Choc Venin', 5800, null),
('CT Choc Émotionnel', 3800, null),
('CT Chute Glace', 5100, null),
('CT Chute de Neige', 1000, null),
('CT Châtiment', 2700, null),
('CT Clepto-Mânes', 5800, null),
('CT Clonage', 1000, null),
('CT Close Combat', 11200, null),
('CT Coaching', 1000, null),
('CT Cogne', 200, null),
('CT Cognobidon', 1000, null),
('CT Colère', 11200, null),
('CT Combo-Griffe', 1000, null),
('CT Confidence', 1000, null),
('CT Conversion', 800, null),
('CT Conversion 2', 1000, null),
('CT Conversion Jeu', 1000, null),
('CT Copie', 1800, null),
('CT Copie-Type', 1200, null),
('CT Coqui-Lame', 4000, null),
('CT Corps Perdu', 3200, null),
('CT Cortège Funèbre', 2200, null),
('CT Cotogarde', 6000, null),
('CT Coud Ombre', 7400, null),
('CT Coud''Boue', 200, null),
('CT Coud''Krâne', 13400, null),
('CT Coup Bas', 3200, null),
('CT Coup Croix', 7400, null),
('CT Coup Double', 2800, null),
('CT Coup Fulgurant', 5800, null),
('CT Coup Varia-Type', 11200, null),
('CT Coup Victoire', 26000, null),
('CT Coup d''Boule', 3800, null),
('CT Coup d''Jus', 5000, null),
('CT Coup d''Main', 2400, null),
('CT Coupe', 1000, null),
('CT Coupe Psycho', 3200, null),
('CT Cradovague', 6600, null),
('CT Crash Brûlant', 4400, null),
('CT Crash Magique', 7400, null),
('CT Crash Musclé', 7400, null),
('CT Cri Draconique', 1000, null),
('CT Croc Fatal', 4000, null),
('CT Croc de Mort', 4400, null),
('CT Crochet Venin', 1800, null),
('CT Croco Larme', 1200, null),
('CT Crocs Feu', 2900, null),
('CT Crocs Givre', 2900, null),
('CT Crocs Éclair', 2900, null),
('CT Croissance', 2600, null),
('CT Croque Fort', 4800, null),
('CT Cru-Ailes', 2200, null),
('CT Cryo-Pirouette', 4400, null),
('CT Cyclone', 1000, null),
('CT Câlinerie', 5000, null),
('CT Célébration', 1000, null),
('CT Cœur de Rancœur', 3800, null),
('CT Damoclès', 8000, null),
('CT Damoclès d''acier', 11200, null),
('CT Danse Aquatique', 4400, null),
('CT Danse Buisson', 1000, null),
('CT Danse Draco', 1000, null),
('CT Danse Flammes', 600, null),
('CT Danse Fleurs', 11200, null),
('CT Danse Folle', 1000, null),
('CT Danse Lames', 1000, null),
('CT Danse Lune', 1000, null),
('CT Danse Pluie', 1000, null),
('CT Danse Plumes', 1000, null),
('CT Danse Victoire', 1000, null),
('CT Danse du Feu', 4800, null),
('CT Danse entraînante', 1000, null),
('CT Danse Éveil', 6000, null),
('CT Dard Mortel', 1400, null),
('CT Dard-Nuée', 300, null),
('CT Dard-Venin', 300, null),
('CT Dark Lariat', 5100, null),
('CT Demi-Tour', 3200, null),
('CT Dernier Mot', 1000, null),
('CT Dernier Recours', 13000, null),
('CT Destruction', 34400, null),
('CT Direct Toxik', 4400, null),
('CT Dissonance Psy', 3800, null),
('CT Distorsion', 1000, null),
('CT Double Baffe', 800, null),
('CT Double Décharge', 11200, null),
('CT Double Laser', 800, null),
('CT Double Pied', 400, null),
('CT Double Volée', 800, null),
('CT Douche Froide', 1600, null),
('CT Doux Baiser', 1100, null),
('CT Doux Parfum', 1200, null),
('CT Dracacophonie', 1000, null),
('CT Draco-Ascension', 11200, null),
('CT Draco-Charge', 7400, null),
('CT Draco-Choc', 5100, null),
('CT Draco-Flèches', 1400, null),
('CT Draco-Griffe', 4400, null),
('CT Draco-Griffe brûlantes', 4400, null),
('CT Draco-Marteau', 5800, null),
('CT Draco-Météore', 13400, null),
('CT Draco-Queue', 2200, null),
('CT Draco-Souffle', 2200, null),
('CT Draco-Tir', 7400, null),
('CT Draco-Énergie', 18400, null),
('CT Dynamo-Poing', 7400, null),
('CT Décalquage', 1000, null),
('CT Décharnement', 1000, null),
('CT Déflagration', 9400, null),
('CT Dépit', 1000, null),
('CT Dérapage', 6800, null),
('CT Désherbaffe', 1450, null),
('CT Détection', 1000, null),
('CT Détrempage', 1200, null),
('CT Détricanon', 11200, null),
('CT Détritus', 2700, null),
('CT Dévorêve', 7400, null),
('CT E-Coque', 3600, null),
('CT Eau Revoir', 2200, null),
('CT Effort', 3500, null),
('CT Empal''Korne', 9000, null),
('CT Encore', 800, null),
('CT Encornebois', 3800, null),
('CT Engrenage', 1000, null),
('CT Enroulement', 1000, null),
('CT Entrave', 1200, null),
('CT Escalade', 5800, null),
('CT Escarmouche', 5800, null),
('CT Esprit Frappeur', 9200, null),
('CT Estocorne', 3400, null),
('CT Et baie', 1000, null),
('CT Explo-Brume', 7400, null),
('CT Exploforce', 11200, null),
('CT Explonuit', 5100, null),
('CT Explosion', 55400, null),
('CT Extrasenseur', 4400, null),
('CT Extravaillance', 1000, null),
('CT Exuviation', 1000, null),
('CT Exécu-Son', 4400, null),
('CT Fatal-Foudre', 8800, null),
('CT Faux-Chage', 900, null),
('CT Façade', 4000, null),
('CT Fertilisation', 1000, null),
('CT Feu Envieux', 3200, null),
('CT Feu Follet', 1000, null),
('CT Feu Glacé', 15800, null),
('CT Feu Sacré', 8200, null),
('CT Feu d''Enfer', 9000, null),
('CT Feu ensorcelé', 4600, null),
('CT Feuillage', 800, null),
('CT Feuille Magik', 2200, null),
('CT Fil Toxique', 1600, null),
('CT Flair', 1000, null),
('CT Flaire-baie', 1000, null),
('CT Flamme Bleue', 14400, null),
('CT Flamme Croix', 7400, null),
('CT Flamme Ultime', 13400, null),
('CT Flammèche', 820, null),
('CT Flash', 1000, null),
('CT Flatterie', 1000, null),
('CT Flying Press', 7400, null),
('CT Fontaine de Vie', 1000, null),
('CT Force', 5500, null),
('CT Force Ajoutée', 200, null),
('CT Force Chtonienne', 5800, null),
('CT Force Cosmique', 1000, null),
('CT Force G', 4800, null),
('CT Force Mystique', 3200, null),
('CT Force Nature', 4400, null),
('CT Force Poigne', 1800, null),
('CT Forte-Paume', 2200, null),
('CT Fouet Lianes', 1075, null),
('CT Fouet de Feu', 4800, null),
('CT Fourbette', 4400, null),
('CT Fracass''Tête', 10000, null),
('CT Frappe Psy', 7400, null),
('CT Frotte-Frimousse', 300, null),
('CT Fulgurayon', 12500, null),
('CT Fulmifer', 6000, null),
('CT Fulmigraine', 12500, null),
('CT Fureur Ardente', 5800, null),
('CT Furie', 900, null),
('CT Furie Dimension', 7400, null),
('CT Furie Mimiqui', 7400, null),
('CT Furie-Bond', 4400, null),
('CT Fée nouilles', 2200, null),
('CT Garde Florale', 1000, null),
('CT Garde Large', 1000, null),
('CT Garde-à-Joues', 2800, null),
('CT Gaz Corrosif', 1000, null),
('CT Gaz Toxik', 1000, null),
('CT Giclédo', 17000, null),
('CT Giga Impact', 17000, null),
('CT Giga-Sangsue', 4800, null),
('CT Gigotage', 3500, null),
('CT Glas de Soin', 1000, null),
('CT Glaçage', 1000, null),
('CT Gliss''Herbe', 1775, null),
('CT Gonflette', 2400, null),
('CT Goudronnage', 1400, null),
('CT Grand Courroux', 11200, null),
('CT Grand Nettoyage', 4000, null),
('CT Gravité', 1000, null),
('CT Gribouille', 1000, null),
('CT Griffe', 800, null),
('CT Griffe Acier', 1550, null),
('CT Griffe Ombre', 3200, null),
('CT Griffes Funestes', 4400, null),
('CT Grimace', 1000, null),
('CT Grincement', 1200, null),
('CT Grobisou', 1000, null),
('CT Grondement', 1000, null),
('CT Groz''Yeux', 400, null),
('CT Grêle', 2000, null),
('CT Guillotine', 9000, null),
('CT Gyroballe', 5000, null),
('CT Génusection', 5100, null),
('CT Géo-Contrôle', 1000, null),
('CT Habanerage', 1400, null),
('CT Hache de Pierre', 2700, null),
('CT Halloween', 1000, null),
('CT Hantise', 5800, null),
('CT Harcèlement', 200, null),
('CT Herblast', 16000, null),
('CT Hurle-Temps', 18400, null),
('CT Hurlement', 1200, null),
('CT Hydro-Queue', 5800, null),
('CT Hydroblast', 17000, null),
('CT Hydrocanon', 9200, null),
('CT Hydrovapeur', 5800, null),
('CT Hyperceuse', 7600, null),
('CT Hypnose', 1000, null),
('CT Hâte', 1600, null),
('CT Imitation', 1200, null),
('CT Implore', 2500, null),
('CT Indignition', 5000, null),
('CT Interversion', 1000, null),
('CT J''ai Froid', 3200, null),
('CT Jackpot', 1000, null),
('CT Jet de Vapeur', 9550, null),
('CT Jet de sable', 600, null),
('CT Jet-Pierres', 1000, null),
('CT Joute Astrale', 18400, null),
('CT Jugement', 7400, null),
('CT Jus d''eau', 800, null),
('CT Kokiyarme', 5800, null),
('CT Koud''Korne', 2700, null),
('CT Lait à Boire', 3600, null),
('CT Lame Feuille', 6200, null),
('CT Lame Ointe', 5100, null),
('CT Lame Pangéenne', 11200, null),
('CT Lame Psychique', 4400, null),
('CT Lame Puissante', 6600, null),
('CT Lame Sainte', 5800, null),
('CT Lame Solaire', 12300, null),
('CT Lame Tachyonique', 1400, null),
('CT Lame d''Air', 3800, null),
('CT Lame de Roc', 7400, null),
('CT Lame en Peine', 7000, null),
('CT Lames Ultimes', 4400, null),
('CT Lance d''acier', 1400, null),
('CT Lance de foudre', 9200, null),
('CT Lance-Flammes', 6000, null),
('CT Lance-Soleil', 10000, null),
('CT Lancécrou', 1400, null),
('CT Larcimplore', 2200, null),
('CT Larcin', 2500, null),
('CT Larme à l''Œil', 2400, null),
('CT Laser Glace', 5800, null),
('CT Laser Hasard', 4400, null),
('CT Laser Météore', 11200, null),
('CT Laser Prisme', 21200, null),
('CT Lien du Destin', 1000, null),
('CT Ligotage', 200, null),
('CT Lilliput', 3000, null),
('CT Lire-Esprit', 1000, null),
('CT Lumi-Queue', 4500, null),
('CT Lumi-Éclat', 6600, null),
('CT Lumino-Impact', 4400, null),
('CT Luminocanon', 5600, null),
('CT Lune Rouge', 15800, null),
('CT Lutte', 1400, null),
('CT Lyophilisation', 3200, null),
('CT Léchouille', 400, null),
('CT Mach Punch', 900, null),
('CT Machination', 1000, null),
('CT Magie Florale', 14575, null),
('CT Magné-Contrôle', 1600, null),
('CT Mains Jointes', 400, null),
('CT Malédiction', 1000, null),
('CT Maléfice Sylvain', 1200, null),
('CT Mandibrûle', 200, null),
('CT Mania', 11200, null),
('CT Marteau Mastoc', 21200, null),
('CT Marteau de Glace', 7400, null),
('CT Marto-Poing', 7400, null),
('CT Martobois', 9200, null),
('CT Massue Liane', 7400, null),
('CT Mimi-Queue', 400, null),
('CT Mitra-Poing', 18400, null),
('CT Monte-Tension', 3200, null),
('CT Morphing', 1000, null),
('CT Morsure', 2500, null),
('CT Mort''Ailes', 4400, null),
('CT Mortier Matcha', 6000, null),
('CT Multi-Aide', 1000, null),
('CT Multitoxik', 2200, null),
('CT Mur Fumigène', 1000, null),
('CT Mur Lumière', 1000, null),
('CT Mur de Fer', 4500, null),
('CT Myria-Flèches', 5800, null),
('CT Myria-Vagues', 5800, null),
('CT Mâchouille', 4800, null),
('CT Méga-Sangsue', 1200, null),
('CT Mégacorne', 11200, null),
('CT Mégafouet', 11200, null),
('CT Mégaphone', 5800, null),
('CT Métalaser', 13000, null),
('CT Métalliroue', 13400, null),
('CT Métronome', 1000, null),
('CT Météores', 1800, null),
('CT Nappage', 1000, null),
('CT Neigeux de Mots', 1000, null),
('CT Ninjardent', 5100, null),
('CT Nitro Crash', 7400, null),
('CT Nitrocharge', 1450, null),
('CT Ocroupi', 6100, null),
('CT Octazooka', 2700, null),
('CT Octoprise', 1000, null),
('CT Ombre Portée', 900, null),
('CT Onde Boréale', 2700, null),
('CT Onde Folie', 1400, null),
('CT Onde Originelle', 9200, null),
('CT Onde Vide', 800, null),
('CT Onde de Choc', 2000, null),
('CT Ondes Étranges', 1200, null),
('CT Orage Adamantin', 7400, null),
('CT Os Ombre', 5100, null),
('CT Ouragan', 840, null),
('CT Overdrive', 4500, null),
('CT Papillodanse', 6000, null),
('CT Par Ici', 600, null),
('CT Para-Spore', 1000, null),
('CT Parabocharge', 3800, null),
('CT Paresse', 3600, null),
('CT Partage Force', 1000, null),
('CT Partage Garde', 1000, null),
('CT Passe-Passe', 1000, null),
('CT Peignée', 11200, null),
('CT Permucœur', 1000, null),
('CT Permuforce', 1000, null),
('CT Permugarde', 1000, null),
('CT Permuvitesse', 1000, null),
('CT Photo-Geyser', 7400, null),
('CT Photocopie', 1000, null),
('CT Phytomixeur', 2700, null),
('CT Pico-Défense', 1000, null),
('CT Picore', 2000, null),
('CT Picots', 1000, null),
('CT Picpic', 575, null),
('CT Pics Toxik', 1000, null),
('CT Pied Brûleur', 5300, null),
('CT Pied Voltige', 13400, null),
('CT Piments', 1000, null),
('CT Pince-Masse', 7700, null),
('CT Piqué', 15800, null),
('CT Piqûre', 2000, null),
('CT Pisto-Poing', 900, null),
('CT Pistolet à O', 800, null),
('CT Piège de Fil', 3600, null),
('CT Piège de Roc', 1500, null),
('CT Piège de Venin', 1000, null),
('CT Piétisol', 2200, null),
('CT Plaie Croix', 4400, null),
('CT Plaquage', 5100, null),
('CT Plasma Punch', 7400, null),
('CT Plat du Jour', 4400, null),
('CT Plongée', 4400, null),
('CT Pluie Térastrale', 11200, null),
('CT Pluie de bonbons', 11200, null),
('CT Plumo-Queue', 3700, null),
('CT Plénitude', 1000, null),
('CT Poing Boost', 800, null),
('CT Poing Feu', 3600, null),
('CT Poing Glace', 3600, null),
('CT Poing Météore', 6000, null),
('CT Poing Obscur', 3600, null),
('CT Poing Ombre', 2200, null),
('CT Poing Sonique', 2400, null),
('CT Poing Éclair', 3600, null),
('CT Poison Croix', 3200, null),
('CT Poliroche', 1000, null),
('CT Possessif', 1000, null),
('CT Poudre Dodo', 1000, null),
('CT Poudre Fureur', 1000, null),
('CT Poudre Magique', 1200, null),
('CT Poudre Toxik', 1000, null),
('CT Poudreuse', 820, null),
('CT Poursuite', 800, null),
('CT Pouvoir Antique', 2200, null),
('CT Pouvoir Lunaire', 6600, null),
('CT Prescience', 11200, null),
('CT Presse', 6000, null),
('CT Pression Extrême', 5000, null),
('CT Prio-Parade', 2700, null),
('CT Prise de Bec', 5100, null),
('CT Prière Lunaire', 1000, null),
('CT Projection', 2200, null),
('CT Prolifération', 4500, null),
('CT Protection', 2000, null),
('CT Provoc', 1000, null),
('CT Prévention', 1000, null),
('CT Psycho-Boost', 15800, null),
('CT Psycho-Croc', 5100, null),
('CT Psyko', 5800, null),
('CT Psykoud''Boul', 4400, null),
('CT Ptiteuf', 1000, null),
('CT Puissance', 1000, null),
('CT Puissance Cachée', 2200, null),
('CT Purédpois', 500, null),
('CT Queue de Fer', 6500, null),
('CT Queue-Poison', 1700, null),
('CT Queulonage', 1000, null),
('CT Racines', 800, null),
('CT Rafale Feu', 17000, null),
('CT Rafale Psy', 2700, null),
('CT Rafale Écailles', 300, null),
('CT Rancune', 1000, null),
('CT Rapace', 11200, null),
('CT Ravage Rampant', 3200, null),
('CT Rayon Chargé', 1600, null),
('CT Rayon Gemme', 5500, null),
('CT Rayon Lune', 1000, null),
('CT Rayon Simple', 1000, null),
('CT Rayon Spectral', 7400, null),
('CT Rebond', 5100, null),
('CT Rebondifeu', 3200, null),
('CT Recyclage', 600, null),
('CT Reflet', 1600, null),
('CT Reflet Magik', 1000, null),
('CT Regard Glaçant', 5800, null),
('CT Regard Médusant', 1000, null),
('CT Regard Noir', 1000, null),
('CT Regard Touchant', 800, null),
('CT Relais', 1000, null),
('CT Relâche', 6000, null),
('CT Rempart Brûlant', 3600, null),
('CT Rengorgement', 1000, null),
('CT Renversement', 1000, null),
('CT Repli', 400, null),
('CT Repos', 3600, null),
('CT Représailles', 1400, null),
('CT Requiem', 1000, null),
('CT Retenue', 900, null),
('CT Revenant', 11200, null),
('CT Riposte', 1000, null),
('CT Roc-Boulet', 18400, null),
('CT Ronflement', 700, null),
('CT Roue Libre', 9600, null),
('CT Roue de Feu', 2300, null),
('CT Roulade', 5000, null),
('CT Rugissement', 400, null),
('CT Rune Protect', 1000, null),
('CT Ruse', 500, null),
('CT Ruée d''Or', 11200, null),
('CT Râle Mâle', 1000, null),
('CT Sable Ardent', 3200, null),
('CT Sabotage', 2700, null),
('CT Sacrifice', 3000, null),
('CT Salaison', 800, null),
('CT Sanction Suprême', 7400, null),
('CT Saumure', 2775, null),
('CT Second Souffle', 1000, null),
('CT Selve Salvatrice', 1000, null),
('CT Sheauriken', 200, null),
('CT Shuriken obscurs', 9200, null),
('CT Siffl''Herbe', 1000, null),
('CT Siphon', 600, null),
('CT Soin', 3600, null),
('CT Soin Floral', 1000, null),
('CT Sommation', 1000, null),
('CT Sort Sinistre', 4400, null),
('CT Soucigraine', 1000, null),
('CT Souffle Glacé', 5800, null),
('CT Souplesse', 4400, null),
('CT Souvenir', 1000, null),
('CT Spatio-Rift', 7400, null),
('CT Spore', 1800, null),
('CT Spore Coton', 1200, null),
('CT Sprint Bouclier', 3200, null),
('CT Stalactite', 300, null),
('CT Stockage', 2400, null),
('CT Strido-Son', 1200, null),
('CT Suc Digestif', 1000, null),
('CT Surchauffe', 12000, null),
('CT Surf', 7000, null),
('CT Surpuissance', 11200, null),
('CT Survinsecte', 1600, null),
('CT Synthèse', 3600, null),
('CT Sécrétion', 1000, null),
('CT Séisme', 7400, null),
('CT Tacle Lourd', 5500, null),
('CT Talon-Marteau', 11200, null),
('CT Tambour Battant', 4400, null),
('CT Tapotige', 800, null),
('CT Taurogne', 5800, null),
('CT Techno-Buster', 11200, null),
('CT Telluriforce', 5800, null),
('CT Tempête Florale', 6400, null),
('CT Tempête Verte', 12000, null),
('CT Tempête de Sable', 2000, null),
('CT Ten-Danse', 1000, null),
('CT Thérémonie', 1000, null),
('CT Tir de Boue', 1500, null),
('CT Tir de Précision', 5000, null),
('CT Tisse Ombre', 4400, null),
('CT Toile Gluante', 1000, null),
('CT Toile brûlante', 1800, null),
('CT Toile Élek', 1800, null),
('CT Tomberoche', 2000, null),
('CT Tonnerre', 6000, null),
('CT Tornade', 800, null),
('CT Torrent de Coups', 300, null),
('CT Toupie Éclat', 400, null),
('CT Tour Rapide', 1400, null),
('CT Tour de Magie', 1000, null),
('CT Tourbi-Sable', 600, null),
('CT Tourmente', 1000, null),
('CT Tourniquet', 1000, null),
('CT Toxik', 1600, null),
('CT Tranch''Air', 2200, null),
('CT Tranch''Aqua', 3500, null),
('CT Tranch''Herbe', 1850, null),
('CT Tranche', 3500, null),
('CT Tranche-Nuit', 3200, null),
('CT Trempette', 1000, null),
('CT Tricherie', 6600, null),
('CT Triplattaque', 5000, null),
('CT Triple Axel', 200, null),
('CT Triple Flèche', 5800, null),
('CT Triple Pied', 200, null),
('CT Triple Plongeon', 400, null),
('CT Troquenard', 600, null),
('CT Trou Noir', 1000, null),
('CT TrouDimensionnel', 4400, null),
('CT Trépignement', 3800, null),
('CT Tunnel', 5500, null),
('CT Tunnelier', 5700, null),
('CT Turbo Volt', 7400, null),
('CT Typhon Fulgurant', 7600, null),
('CT Typhon Hivernal', 7400, null),
('CT Typhon Passionné', 7400, null),
('CT Typhon Pyrosable', 7400, null),
('CT Télékinésie', 1000, null),
('CT Téléport', 1000, null),
('CT Ténacité', 1800, null),
('CT Téra Explosion', 6000, null),
('CT Tête de Fer', 5800, null),
('CT Ultimapoing', 4400, null),
('CT Ultimawashi', 11200, null),
('CT Ultime Bastion', 1000, null),
('CT Ultralaser', 17000, null),
('CT Ultrason', 900, null),
('CT Vagues à Lames', 2700, null),
('CT Vampi-Poing', 3900, null),
('CT Vampibaiser', 2000, null),
('CT Vampigraine', 1000, null),
('CT Vampirisme', 4400, null),
('CT Vantardise', 1000, null),
('CT Vapeur Féérique', 5800, null),
('CT Vaste Pouvoir', 4400, null),
('CT Vendetta', 11200, null),
('CT Vengeance', 3200, null),
('CT Vent Argenté', 2200, null),
('CT Vent Arrière', 1000, null),
('CT Vent Féérique', 800, null),
('CT Vent Glace', 1800, null),
('CT Vent Violent', 9200, null),
('CT Verrou Enchanté', 1000, null),
('CT Verrouillage', 1000, null),
('CT Vibra Soin', 1000, null),
('CT Vibraqua', 2600, null),
('CT Vibrobscur', 4400, null),
('CT Vibrécaille', 9200, null),
('CT Vif Roc', 900, null),
('CT Vif Éclair', 3300, null),
('CT Vigilance', 1000, null),
('CT Vitesse Extrême', 5000, null),
('CT Vive-Attaque', 1000, null),
('CT Voile Aurore', 1000, null),
('CT Voix Enjôleuse', 800, null),
('CT Voix Envoûtante', 4400, null),
('CT Vol', 5800, null),
('CT Vol Magnétik', 1200, null),
('CT Vole-Force', 3000, null),
('CT Vole-Vie', 450, null),
('CT Volt Assaut', 6500, null),
('CT Voltageôle', 4400, null),
('CT Vortex Magma', 7400, null),
('CT Végé-Attaque', 17000, null),
('CT Vœu', 1000, null),
('CT Vœu Destructeur', 15800, null),
('CT Vœu Soin', 1000, null),
('CT Yama Arashi', 2200, null),
('CT Zone Magique', 1000, null),
('CT Zone Étrange', 1000, null),
('CT Zénith', 1000, null),
('CT À la Queue', 1000, null),
('CT Ère Glaciaire', 2675, null),
('CT Éboulement', 5000, null),
('CT Ébullilave', 5000, null),
('CT Ébullition', 4900, null),
('CT Échange', 1200, null),
('CT Échange Psy', 1000, null),
('CT Écho', 800, null),
('CT Éclair', 820, null),
('CT Éclair Croix', 7400, null),
('CT Éclair Fou', 4800, null),
('CT Éclair Gelé', 15800, null),
('CT Éclat Magique', 4400, null),
('CT Éclat Spectral', 11200, null),
('CT Éclate Griffe', 4400, null),
('CT Éclate-Roc', 800, null),
('CT Éclats Glace', 900, null),
('CT Éco-Sphère', 5900, null),
('CT Écras''Face', 800, null),
('CT Écrasement', 2500, null),
('CT Écrous d''Poing', 2200, null),
('CT Écume', 800, null),
('CT Élecanon', 9500, null),
('CT Électacle', 9500, null),
('CT Électrikipik', 5000, null),
('CT Électrisation', 1000, null),
('CT Épée & bouclier', 5800, null),
('CT Éructation', 11200, null),
('CT Éruption', 17000, null),
('CT Éternuement', 3200, null),
('CT Étincelle', 2900, null),
('CT Étonnement', 700, null),
('CT Étreinte', 400, null),
('CT Étrennes', 1000, null);
-- </magasins>

-- Ce qu'un magasin donne d'un objet du sac ; null : il ne s'y vend pas (unique, ou sans prix).
create or replace function public.resale_price(p_character uuid, p_item text, p_shop text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when r.bonus_at = p_shop then (r.price * 3) / 2 else r.price end
  from public.resale_prices r
  where lower(r.item) = lower(p_item) and not public.item_is_unique(p_character, p_item);
$$;

-- Il y est encore : il n'en est pas sorti, et sa page l'a relu depuis moins d'une heure (un onglet fermé n'en fait pas sortir).
create or replace function public.in_shop(p_visit uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.shop_visits v
    where v.id = p_visit and v.user_id = p_user and v.closed_at is null and v.seen_at > now() - interval '1 hour');
$$;

-- Un achat ou une vente, tel qu'un membre de la table le lit : « cancellable », s'il peut l'annuler.
create or replace function public.shop_operation_json(p_id bigint, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', o.id, 'tableId', o.table_id, 'characterId', o.character_id, 'characterName', coalesce(c.sheet ->> 'name', ''),
    'zone', o.zone, 'shop', o.shop, 'kind', o.kind, 'lines', o.lines, 'total', o.total, 'createdAt', o.created_at,
    'cancelledAt', o.cancelled_at, 'cancelReason', o.cancel_reason,
    'cancellable', o.cancelled_at is null
      and (public.masters_character(p_user, o.table_id, o.character_id) or public.in_shop(o.visit_id, p_user)))
  from public.shop_operations o join public.characters c on c.id = o.character_id
  where o.id = p_id;
$$;

-- Le magasin, vu de celui qui y est : les PtdR et le sac du personnage, ce que chaque objet y rapporte (« bonus » : plus que
-- son prix), et ce qui s'est acheté et vendu depuis qu'il y est entré.
create or replace function public.shop_visit_json(p_visit uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', v.id, 'tableId', v.table_id, 'characterId', v.character_id, 'characterName', coalesce(c.sheet ->> 'name', ''),
    'zone', v.zone, 'shop', v.shop, 'open', public.in_shop(v.id, p_user), 'ptdr', c.ptdr, 'masterOnline', public.master_online(v.table_id, p_user),
    'bag', coalesce((
      select jsonb_agg(b.line || jsonb_build_object('unique', public.item_is_unique(c.id, b.line ->> 'item'),
          'price', public.resale_price(c.id, b.line ->> 'item', v.shop),
          'bonus', exists (select 1 from public.resale_prices r where lower(r.item) = lower(b.line ->> 'item') and r.bonus_at = v.shop)) order by b.n)
      from jsonb_array_elements(public.character_items_json(c.id)) with ordinality b (line, n)), '[]'::jsonb),
    'operations', coalesce((
      select jsonb_agg(public.shop_operation_json(o.id, p_user) order by o.id desc) from public.shop_operations o where o.visit_id = v.id), '[]'::jsonb))
  from public.shop_visits v join public.characters c on c.id = v.character_id
  where v.id = p_visit;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. La zone d'une table

-- Null : celle où commence son scénario (start_zone).
alter table public.tables add column if not exists zone text;
alter table public.tables drop constraint if exists tables_zone_check;
alter table public.tables add constraint tables_zone_check
  check (zone in ('V1', 'R1', 'V2', 'R2', 'V3', 'R3', 'V4', 'R4', 'D1', 'V5', 'R5', 'D2', 'V6', 'R6', 'V7', 'R7', 'V8', 'R8', 'V9', 'D3', 'R9',
    'V10', 'S', 'MD'));

-- Comme startZone, dans src/data/zoneNames.ts.
create or replace function public.start_zone(p_scenario text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_scenario when 'prologue2' then 'V9' when 'prologue1' then 'V8' else 'V1' end;
$$;

-- Les tables d'avant : la zone de leur dernière rencontre.
update public.tables t set zone = e.zone
from (select distinct on (table_id) table_id, zone from public.table_encounters order by table_id, created_at desc) e
where e.table_id = t.id and t.zone is null;

-- Comme en 0010, avec la zone.
create or replace function public.table_json(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'inviteCode', t.invite_code, 'ownerId', t.owner_id,
    'capstickObtained', t.capstick_obtained, 'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries),
    'zone', coalesce(t.zone, public.start_zone(t.scenario)),
    'createdAt', t.created_at, 'updatedAt', t.updated_at)
  from public.tables t where t.id = p_table;
$$;

-- Comme en 0011, avec la zone.
create or replace function public.table_snapshot(p_table uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', t.scenario, 'discoveries', to_jsonb(t.discoveries), 'zone', coalesce(t.zone, public.start_zone(t.scenario)),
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

-- Comme en 0019, avec la zone.
create or replace function public.snapshot_json(p_table uuid, p_snapshot jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'scenario', p_snapshot -> 'scenario',
    -- Un point d'avant la 0021 ne la connaît pas.
    'zone', p_snapshot -> 'zone',
    'discoveries', case when jsonb_typeof(p_snapshot -> 'discoveries') = 'array' then p_snapshot -> 'discoveries' else '[]'::jsonb end,
    'characters', coalesce((
      select jsonb_agg(
        public.renamed_json(s.value -> 'row', '{"id": "id", "user_id": "userId", "npc": "npc", "sheet": "sheet", "ptdr": "ptdr",
          "expertise": "expertise", "nuzlocke": "nuzlocke", "title": "title", "capstick": "capstick", "capstick_upgrades": "capstickUpgrades",
          "badges": "badges", "tera_type": "teraType", "created_at": "createdAt"}'::jsonb)
        || jsonb_build_object('draft', false, 'ownerName', coalesce(p.display_name, ''), 'updatedAt', '',
          'tableIds', jsonb_build_array(p_table),
          'activeIn', case when m.value ->> 'activeCharacterId' = s.value ->> 'id' then jsonb_build_array(p_table) else '[]'::jsonb end,
          'levelUpLockedIn', case when m.value -> 'teamLevelUp' = 'false'::jsonb then jsonb_build_array(p_table) else '[]'::jsonb end,
          'pokemon', coalesce((
            select jsonb_agg(public.renamed_json(cp.value, '{"id": "id", "form_id": "formId", "nickname": "nickname", "sex": "sex", "level": "level",
              "hp": "hp", "status": "status", "shiny": "shiny", "moves": "moves", "held_item": "heldItem", "slot": "slot", "starter": "starter",
              "region": "region", "form_moves": "formMoves", "sealed": "sealed", "vitamins": "vitamins", "main_type": "mainType",
              "created_at": "createdAt"}'::jsonb)
              order by (cp.value ->> 'slot')::integer nulls last, cp.ordinality)
            from jsonb_array_elements(case when jsonb_typeof(s.value -> 'pokemon') = 'array' then s.value -> 'pokemon' else '[]'::jsonb end)
              with ordinality cp), '[]'::jsonb),
          'items', s.value -> 'items', 'pokedex', s.value -> 'pokedex')
        order by s.ordinality)
      from jsonb_array_elements(case when jsonb_typeof(p_snapshot -> 'characters') = 'array' then p_snapshot -> 'characters' else '[]'::jsonb end)
        with ordinality s
      left join public.profiles p on p.id::text = s.value #>> '{row,user_id}'
      left join lateral (
        select one.value
        from jsonb_array_elements(case when jsonb_typeof(p_snapshot -> 'members') = 'array' then p_snapshot -> 'members' else '[]'::jsonb end) one
        where one.value ->> 'userId' = s.value #>> '{row,user_id}' limit 1) m on true
      where jsonb_typeof(s.value -> 'row') = 'object'), '[]'::jsonb));
$$;

-- La table part dans une autre zone : un point de restauration avant (annexe I.7), et chacun sort de son magasin. Faux : elle y
-- est déjà.
create or replace function public.move_table(p_table uuid, p_zone text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_from text := (select coalesce(t.zone, public.start_zone(t.scenario)) from public.tables t where t.id = p_table for update);
begin
  if v_from is null or v_from = p_zone then
    return false;
  end if;
  perform public.add_restore_point(p_table, 'zone', jsonb_build_object('from', v_from, 'to', p_zone));
  update public.tables set zone = p_zone, updated_at = now() where id = p_table;
  update public.shop_visits set closed_at = now() where table_id = p_table and closed_at is null;
  return true;
end;
$$;

create or replace function public.set_table_zone(p_token text, p_table uuid, p_zone text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not public.is_master_of(v_user, p_table) then
    raise exception 'Seul un meneur de la table dit où elle se trouve.';
  end if;
  begin
    if public.move_table(p_table, coalesce(p_zone, '')) then
      insert into public.table_events (table_id, author_id, type, payload) values (p_table, v_user, 'zone', jsonb_build_object('zone', p_zone));
    end if;
  exception when check_violation then
    raise exception 'Zone inconnue.';
  end;
  return public.table_json(p_table);
end;
$$;

-- Une rencontre a lieu là où est la table : si le meneur la lance dans une autre zone, la table y va.
create or replace function public.follow_encounter()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.move_table(new.table_id, new.zone);
  return null;
end;
$$;
drop trigger if exists table_encounters_move_table on public.table_encounters;
create trigger table_encounters_move_table after insert on public.table_encounters
  for each row execute function public.follow_encounter();

-- Comme en 0015, avec la zone, le journal des PtdR, et les achats et ventes que le retour défait.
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
    perform public.explain_ptdr('restore', v_user, v_table, jsonb_build_object('pointAt', v_point.created_at));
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
      -- Un seul exemplaire d'un objet unique, même si le point en gardait plusieurs (points d'avant la 0015).
      select v_id, i ->> 'item', case when public.item_is_unique(v_id, i ->> 'item') then 1 else (i ->> 'quantity')::integer end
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
    -- Ce qu'il a acheté ou vendu depuis le point est défait avec le reste ; ce qui a été annulé depuis vaut à nouveau.
    update public.shop_operations set cancelled_at = now(), cancelled_by = v_user, cancel_reason = 'restore'
    where character_id = v_id and cancelled_at is null and created_at >= v_point.created_at;
    update public.shop_operations set cancelled_at = null, cancelled_by = null, cancel_reason = null
    where character_id = v_id and created_at < v_point.created_at and cancelled_at >= v_point.created_at;
  end loop;

  update public.tables set
    scenario = case when v_snapshot ->> 'scenario' in ('prologue2', 'prologue1', 'campagne') then v_snapshot ->> 'scenario' else scenario end,
    discoveries = coalesce((
      select array_agg(d order by d) from jsonb_array_elements_text(
        case when jsonb_typeof(v_snapshot -> 'discoveries') = 'array' then v_snapshot -> 'discoveries' else '[]'::jsonb end) d
      where d in ('sinnoh', 'S704', 'U328K', 'apres-jeu', 'distorsion')), '{}'),
    zone = coalesce(v_snapshot ->> 'zone', zone),
    updated_at = now()
  where id = v_table;
  update public.shop_visits set closed_at = now() where table_id = v_table and closed_at is null;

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
-- 5. Acheter, vendre, annuler

-- Qui peut acheter et vendre pour un personnage : son joueur, ou un meneur de la table.
create or replace function public.check_shopper(p_user uuid, p_table uuid, p_character uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_master boolean := public.is_master_of(p_user, p_table);
begin
  if not v_master and not exists (select 1 from public.table_memberships where table_id = p_table and user_id = p_user) then
    raise exception 'Vous n''êtes pas dans cette table.';
  end if;
  if not exists (select 1 from public.characters c where c.id = p_character and not c.draft and p_table in (select public.character_tables(c.id))) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  if not v_master and not exists (select 1 from public.characters where id = p_character and user_id = p_user) then
    raise exception 'Seul son joueur, ou un meneur de la table, achète et vend pour un personnage.';
  end if;
end;
$$;

-- Entrer dans un magasin de la zone de la table : ce qu'il vend, et la visite. Une page rechargée retrouve la sienne.
create or replace function public.enter_shop(p_token text, p_table uuid, p_character uuid, p_zone text, p_shop text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_visit uuid;
begin
  perform public.check_shopper(v_user, p_table, p_character);
  if p_zone is distinct from (public.table_json(p_table) ->> 'zone') then
    raise exception 'La table n''est plus dans cette zone.';
  end if;
  if not exists (select 1 from public.shop_items s where s.zone = p_zone and s.shop = p_shop) then
    raise exception 'Magasin inconnu.';
  end if;
  update public.shop_visits set closed_at = now()
  where character_id = p_character and user_id = v_user and closed_at is null
    and not (table_id = p_table and zone = p_zone and shop = p_shop and public.in_shop(id, v_user));
  insert into public.shop_visits (table_id, character_id, user_id, zone, shop) values (p_table, p_character, v_user, p_zone, p_shop)
  on conflict (character_id, user_id) where closed_at is null do nothing;
  select id into v_visit from public.shop_visits where character_id = p_character and user_id = v_user and closed_at is null;
  return public.shop_visit_json(v_visit, v_user) || jsonb_build_object('goods', (
    select jsonb_agg(jsonb_build_object('item', s.item, 'price', s.price, 'pokemonId', s.pokemon_id) order by s.rank)
    from public.shop_items s where s.zone = p_zone and s.shop = p_shop));
end;
$$;

-- La relire : le meneur a pu donner un objet, changer les PtdR, annuler un achat, ou emmener la table ailleurs.
create or replace function public.read_shop(p_token text, p_visit uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  if not exists (select 1 from public.shop_visits where id = p_visit and user_id = v_user) then
    raise exception 'Visite introuvable.';
  end if;
  update public.shop_visits set seen_at = now() where id = p_visit and seen_at < now() - interval '1 minute' and public.in_shop(id, v_user);
  return public.shop_visit_json(p_visit, v_user);
end;
$$;

create or replace function public.leave_shop(p_token text, p_visit uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
begin
  update public.shop_visits set closed_at = now() where id = p_visit and user_id = v_user and closed_at is null;
end;
$$;

-- Valider un panier : p_kind, « purchase » ou « sale » ; p_lines, les objets et combien (« item », « quantity ») ; p_total, le prix que
-- le joueur a vu. La base compte elle-même et refuse un autre total.
create or replace function public.trade_in_shop(p_token text, p_visit uuid, p_kind text, p_lines jsonb, p_total integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_visit public.shop_visits%rowtype;
  v_name text;
  v_line jsonb;
  v_item text;
  v_quantity integer;
  v_price integer;
  v_good public.shop_items%rowtype;
  v_lines jsonb := '[]'::jsonb;
  v_goods jsonb;
  v_total bigint := 0;
  v_operation bigint;
begin
  select * into v_visit from public.shop_visits where id = p_visit for update;
  if not public.in_shop(p_visit, v_user) then
    raise exception 'Le personnage n''est plus dans ce magasin.';
  end if;
  perform public.check_shopper(v_user, v_visit.table_id, v_visit.character_id);
  if not public.master_online(v_visit.table_id, v_user) then
    raise exception 'Aucun meneur de la table n''est connecté : les achats et les ventes attendent son retour.';
  end if;
  if coalesce(p_kind, '') not in ('purchase', 'sale') or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Panier illisible.';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 500 then
    raise exception 'Un panier compte de 1 à 500 objets différents.';
  end if;
  -- Un achat à la fois pour un personnage.
  select coalesce(sheet ->> 'name', '') into v_name from public.characters where id = v_visit.character_id for update;
  for v_line in select l from jsonb_array_elements(p_lines) l loop
    v_item := public.item_name(v_line ->> 'item');
    if coalesce(v_line ->> 'quantity', '') !~ '^[1-9][0-9]{0,6}$' or (v_line ->> 'quantity')::integer > 1000000 then
      raise exception 'La quantité de « % » est un nombre entier de 1 à 1 000 000.', v_item;
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    if p_kind = 'purchase' then
      select * into v_good from public.shop_items s where s.zone = v_visit.zone and s.shop = v_visit.shop and s.item = v_item;
      if v_good.item is null then
        raise exception 'Ce magasin ne vend pas « % ».', v_item;
      end if;
      if v_good.price is null or v_good.pokemon_id is not null then
        raise exception '« % » ne s''achète pas encore ici : voyez avec le meneur.', v_item;
      end if;
      v_price := v_good.price;
    else
      v_price := public.resale_price(v_visit.character_id, v_item, v_visit.shop);
      if v_price is null then
        raise exception '« % » ne se revend pas.', v_item;
      end if;
    end if;
    v_lines := v_lines || jsonb_build_object('item', v_item, 'quantity', v_quantity, 'price', v_price);
    v_total := v_total + v_price::bigint * v_quantity;
  end loop;
  if v_total is distinct from p_total::bigint then
    raise exception 'Les prix ont changé : rouvrez le magasin.';
  end if;
  v_goods := (select jsonb_agg(jsonb_build_object('item', l -> 'item', 'quantity', l -> 'quantity') order by n) from jsonb_array_elements(v_lines) with ordinality a (l, n));
  perform public.add_restore_point(v_visit.table_id, p_kind, jsonb_build_object('characterName', v_name, 'zone', v_visit.zone, 'shop', v_visit.shop,
    'lines', v_goods, 'total', v_total));
  perform public.bag_add(v_visit.character_id, l ->> 'item', (l ->> 'quantity')::integer * case p_kind when 'purchase' then 1 else -1 end)
  from jsonb_array_elements(v_lines) l;
  insert into public.shop_operations (table_id, character_id, visit_id, author_id, zone, shop, kind, lines, total)
  values (v_visit.table_id, v_visit.character_id, v_visit.id, v_user, v_visit.zone, v_visit.shop, p_kind, v_lines, v_total)
  returning id into v_operation;
  perform public.note_trade(v_operation, v_user, p_kind);
  return public.shop_visit_json(v_visit.id, v_user);
end;
$$;

-- Ce que change un achat, une vente, ou son annulation (p_reason) : les PtdR, et une ligne dans les journaux.
create or replace function public.note_trade(p_operation bigint, p_user uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_operation public.shop_operations%rowtype;
  v_detail jsonb;
begin
  select * into v_operation from public.shop_operations where id = p_operation;
  v_detail := jsonb_build_object('zone', v_operation.zone, 'shop', v_operation.shop,
    'lines', (select jsonb_agg(l - 'price' order by n) from jsonb_array_elements(v_operation.lines) with ordinality a (l, n)));
  perform public.explain_ptdr(p_reason, p_user, v_operation.table_id, v_detail);
  perform public.move_ptdr(v_operation.character_id, v_operation.total * case when p_reason in ('sale', 'purchase_cancelled') then 1 else -1 end);
  perform public.log_character_event(p_user, v_operation.character_id, v_operation.table_id, 'shop',
    v_detail || jsonb_build_object('action', p_reason, 'total', v_operation.total));
end;
$$;

-- Annuler un achat rend les objets au magasin et les PtdR au personnage ; annuler une vente fait l'inverse. Le joueur le
-- peut tant qu'il est dans le magasin où il l'a faite, un meneur de la table quand il veut.
create or replace function public.cancel_shop_operation(p_token text, p_operation bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := public.session_user_id(p_token);
  v_operation public.shop_operations%rowtype;
  v_missing text;
begin
  select o.* into v_operation from public.shop_operations o
  where o.id = p_operation and exists (select 1 from public.table_memberships m where m.table_id = o.table_id and m.user_id = v_user)
  for update;
  if v_operation.id is null then
    raise exception 'Achat ou vente introuvable.';
  end if;
  if v_operation.cancelled_at is not null then
    raise exception 'C''est déjà annulé.';
  end if;
  if not (public.shop_operation_json(p_operation, v_user) -> 'cancellable')::boolean then
    raise exception 'Une fois sorti du magasin, seul un meneur de la table annule un achat ou une vente.';
  end if;
  perform 1 from public.characters where id = v_operation.character_id for update;
  if v_operation.kind = 'purchase' then
    select l ->> 'item' into v_missing from jsonb_array_elements(v_operation.lines) l
    where coalesce((select i.quantity from public.character_items i where i.character_id = v_operation.character_id and i.item = l ->> 'item'), 0)
      < (l ->> 'quantity')::integer
    limit 1;
    if v_missing is not null then
      raise exception '« % » n''est plus dans le sac en nombre suffisant : cet achat ne s''annule plus.', v_missing;
    end if;
  end if;
  perform public.bag_add(v_operation.character_id, l ->> 'item', (l ->> 'quantity')::integer * case v_operation.kind when 'purchase' then -1 else 1 end)
  from jsonb_array_elements(v_operation.lines) l;
  update public.shop_operations set cancelled_at = now(), cancelled_by = v_user, cancel_reason = 'cancel' where id = p_operation;
  perform public.note_trade(p_operation, v_user, v_operation.kind || '_cancelled');
  return public.shop_operation_json(p_operation, v_user);
end;
$$;

-- Les 100 derniers achats et ventes de la table : tous pour un meneur, ceux de ses personnages pour un joueur.
create or replace function public.table_shopping(p_token text, p_table uuid)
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
  return jsonb_build_object('masterOnline', public.master_online(p_table, v_user), 'operations', coalesce((
    select jsonb_agg(public.shop_operation_json(o.id, v_user) order by o.id desc)
    from (select s.id from public.shop_operations s join public.characters c on c.id = s.character_id
      where s.table_id = p_table and (v_master or c.user_id = v_user) order by s.id desc limit 100) o), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 6. L'objet que laisse un Pokémon sauvage

-- Chaque plage du dé d'une zone donne un objet (onglets « Drops » du classeur).
create table if not exists public.zone_drops (
  zone text not null,
  first integer not null check (first > 0),
  last integer not null,
  item text not null,
  primary key (zone, first),
  check (last >= first)
);
alter table public.zone_drops enable row level security;
revoke all on public.zone_drops from public, anon, authenticated;

-- Écrit par « npm run rules:sql » depuis src/data/drops.json.
-- <objets laissés>
-- Les objets des zones (V1 : dé à 329 faces ; R1 : dé à 170 faces ; V2 : dé à 343 faces ; R2 : dé à 223 faces ; V3 : dé à 116 faces ; R3 : dé à 321 faces ; V4 : dé à 119 faces).
delete from public.zone_drops;
insert into public.zone_drops (zone, first, last, item) values
('V1', 1, 53, 'Baie Oran'),
('V1', 54, 107, 'Potion'),
('V1', 108, 152, 'Engrais'),
('V1', 153, 197, 'Miel'),
('V1', 198, 233, 'Poké Ball'),
('V1', 234, 260, 'Soin Ball'),
('V1', 261, 282, 'Faiblo Ball'),
('V1', 283, 302, 'CT (diverses)'),
('V1', 303, 311, 'Repousse'),
('V1', 312, 312, 'Leurre Acier'),
('V1', 313, 313, 'Leurre Combat'),
('V1', 314, 314, 'Leurre Dragon'),
('V1', 315, 315, 'Leurre Eau'),
('V1', 316, 316, 'Leurre Électrique'),
('V1', 317, 317, 'Leurre Fée'),
('V1', 318, 318, 'Leurre Feu'),
('V1', 319, 319, 'Leurre Glace'),
('V1', 320, 320, 'Leurre Normal'),
('V1', 321, 321, 'Leurre Insecte'),
('V1', 322, 322, 'Leurre Plante'),
('V1', 323, 323, 'Leurre Poison'),
('V1', 324, 324, 'Leurre Psy'),
('V1', 325, 325, 'Leurre Roche'),
('V1', 326, 326, 'Leurre Sol'),
('V1', 327, 327, 'Leurre Spectre'),
('V1', 328, 328, 'Leurre Ténèbres'),
('V1', 329, 329, 'Leurre Vol'),
('R1', 1, 35, 'Baie Oran'),
('R1', 36, 65, 'Baie Nanab'),
('R1', 66, 85, 'Engrais'),
('R1', 86, 112, 'Petit Champignon'),
('R1', 113, 132, 'Miel'),
('R1', 133, 147, 'Poké Ball'),
('R1', 148, 159, 'Soin Ball'),
('R1', 160, 169, 'Faiblo Ball'),
('R1', 170, 170, 'Gracidée'),
('V2', 1, 40, 'Baie Oran'),
('V2', 41, 78, 'Baie Nanab'),
('V2', 79, 116, 'Baie Fraive'),
('V2', 117, 151, 'Baie Ceriz'),
('V2', 152, 184, 'Miel'),
('V2', 185, 216, 'Petit Champignon'),
('V2', 217, 246, 'Lait Meumeu'),
('V2', 247, 271, 'Épice bonus'),
('V2', 272, 293, 'Poké Ball'),
('V2', 294, 313, 'Faiblo Ball'),
('V2', 314, 333, 'Filet Ball'),
('V2', 334, 343, 'CT (diverses)'),
('R2', 1, 22, 'Baie Oran'),
('R2', 23, 44, 'Baie Nanab'),
('R2', 45, 66, 'Baie Fraive'),
('R2', 67, 88, 'Baie Ceriz'),
('R2', 89, 109, 'Petit Champignon'),
('R2', 110, 129, 'Engrais'),
('R2', 130, 149, 'Miel'),
('R2', 150, 167, 'Baie Prine'),
('R2', 168, 185, 'Baie Sitrus'),
('R2', 186, 200, 'Repousse'),
('R2', 201, 210, 'Épice bonus'),
('R2', 211, 219, 'Gros Champignon'),
('R2', 220, 222, 'Champignon Suave'),
('R2', 223, 223, 'Restes'),
('V3', 1, 8, 'Poussière d''Étoile'),
('V3', 9, 16, 'Perle'),
('V3', 17, 23, 'Poké Ball'),
('V3', 24, 30, 'Potion'),
('V3', 31, 37, 'Baie Oran'),
('V3', 38, 44, 'Baie Fraive'),
('V3', 45, 50, 'Super Ball'),
('V3', 51, 56, 'Super Potion'),
('V3', 57, 62, 'Repousse'),
('V3', 63, 67, 'Protéine'),
('V3', 68, 72, 'Fer'),
('V3', 73, 76, 'Os Rare'),
('V3', 77, 79, 'CT (diverses)'),
('V3', 80, 81, 'Bloc de Tourbe'),
('V3', 82, 83, 'Pierre Ovale'),
('V3', 84, 85, 'Sachet Senteur'),
('V3', 86, 87, 'Joyau Insecte'),
('V3', 88, 89, 'Protecteur'),
('V3', 90, 91, 'Pierre Foudre'),
('V3', 92, 93, 'Joyau Psy'),
('V3', 94, 95, 'Roche Royale'),
('V3', 96, 97, 'Pierre Aube'),
('V3', 98, 99, 'Écaille Draco'),
('V3', 100, 101, 'Pierre Feu'),
('V3', 102, 103, 'Pierre Eau'),
('V3', 104, 105, 'Pierre Plante'),
('V3', 106, 107, 'Pierre Éclat'),
('V3', 108, 109, 'Pierre Glace'),
('V3', 110, 111, 'Peau Métal'),
('V3', 112, 113, 'Pierre Lune'),
('V3', 114, 115, 'Pierre Nuit'),
('V3', 116, 116, 'Griffe Rasoir'),
('R3', 1, 21, 'Poussière d''Étoile'),
('R3', 22, 41, 'Os Rare'),
('R3', 42, 60, 'Morceau d''Étoile'),
('R3', 61, 78, 'Pépite'),
('R3', 79, 95, 'Maxi Pépite'),
('R3', 96, 111, 'Morceau de Comète'),
('R3', 112, 126, 'Rappel'),
('R3', 127, 136, 'Bloc de Tourbe'),
('R3', 137, 146, 'Pierre Ovale'),
('R3', 147, 156, 'Sachet Senteur'),
('R3', 157, 166, 'Joyau Insecte'),
('R3', 167, 176, 'Protecteur'),
('R3', 177, 186, 'Pierre Foudre'),
('R3', 187, 196, 'Joyau Psy'),
('R3', 197, 206, 'Roche Royale'),
('R3', 207, 216, 'Pierre Aube'),
('R3', 217, 226, 'Écaille Draco'),
('R3', 227, 236, 'Pierre Feu'),
('R3', 237, 246, 'Pierre Eau'),
('R3', 247, 256, 'Pierre Plante'),
('R3', 257, 266, 'Pierre Éclat'),
('R3', 267, 276, 'Pierre Glace'),
('R3', 277, 286, 'Peau Métal'),
('R3', 287, 296, 'Pierre Lune'),
('R3', 297, 306, 'Pierre Nuit'),
('R3', 307, 307, 'Fossile Dôme'),
('R3', 308, 308, 'Nautile'),
('R3', 309, 309, 'Vieil Ambre'),
('R3', 310, 310, 'Fossile Racine'),
('R3', 311, 311, 'Fossile Griffe'),
('R3', 312, 312, 'Fossile Crâne'),
('R3', 313, 313, 'Fossile Armure'),
('R3', 314, 314, 'Fossile Plume'),
('R3', 315, 315, 'Fossile Plaque'),
('R3', 316, 316, 'Fossile Mâchoire'),
('R3', 317, 317, 'Fossile Nageoire'),
('R3', 318, 318, 'Fossile Oiseau'),
('R3', 319, 319, 'Fossile Aileron'),
('R3', 320, 320, 'Fossile Poisson'),
('R3', 321, 321, 'Fossile Dragon'),
('V4', 1, 6, 'Poké Ball'),
('V4', 7, 11, 'Super Ball'),
('V4', 12, 15, 'Hyper Ball'),
('V4', 16, 19, 'Rapide Ball'),
('V4', 20, 24, 'Chrono Ball'),
('V4', 25, 30, 'Baie Oran'),
('V4', 31, 35, 'Baie Sitrus'),
('V4', 36, 41, 'Baie Nanab'),
('V4', 42, 47, 'Baie Fraive'),
('V4', 48, 53, 'Baie Ceriz'),
('V4', 54, 57, 'Baie Prine'),
('V4', 58, 63, 'Potion'),
('V4', 64, 68, 'Super Potion'),
('V4', 69, 72, 'Hyper Potion'),
('V4', 73, 75, 'Rappel'),
('V4', 76, 78, 'Protéine'),
('V4', 79, 81, 'Fer'),
('V4', 82, 84, 'Calcium'),
('V4', 85, 87, 'Zinc'),
('V4', 88, 90, 'Carbone'),
('V4', 91, 93, 'PV Plus'),
('V4', 94, 95, 'Double Extra'),
('V4', 96, 97, 'Esquive Extra'),
('V4', 98, 99, 'CT (diverses)'),
('V4', 100, 105, 'Repousse'),
('V4', 106, 107, 'Super Bonbon'),
('V4', 108, 108, 'Pilule Talent'),
('V4', 109, 114, 'Perle'),
('V4', 115, 118, 'Pépite'),
('V4', 119, 119, 'Maxi Pépite');
-- </objets laissés>

-- L'objet laissé (« item », null : aucun) et le personnage qui l'a eu ; null : pas encore donné. Celui des rencontres déjà finies
-- l'a été à la main.
do $$
begin
  if not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'table_encounters' and column_name = 'loot') then
    alter table public.table_encounters add column loot jsonb;
    update public.table_encounters set loot = '{"item": null}'::jsonb where state <> 'active';
  end if;
end;
$$;

-- Un jet du dé de la zone pour ce personnage, deux avec le titre Dénicheur, qui garde l'objet le plus rare (celui qui a le moins de
-- faces). Un objet unique qu'il a déjà n'est pas sur son dé. « CT (diverses) » : une des CT que vend la zone. Null : la zone n'a
-- pas d'objets.
create or replace function public.draw_drop(p_zone text, p_character uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_rolls integer := case when exists (select 1 from public.characters where id = p_character and title = 'Dénicheur') then 2 else 1 end;
  v_item text;
  v_cts integer;
begin
  with faces as materialized (
    select d.item, d.last - d.first + 1 as share, sum(d.last - d.first + 1) over (order by d.first) as upto
    from public.zone_drops d
    where d.zone = p_zone and not (public.item_is_unique(p_character, d.item)
      and exists (select 1 from public.character_items i where i.character_id = p_character and i.item = d.item))
  ), rolls as materialized (
    select n, floor(random() * (select max(upto) from faces))::integer + 1 as roll from generate_series(1, v_rolls) n
  )
  select f.item into v_item from rolls r join faces f on r.roll > f.upto - f.share and r.roll <= f.upto
  order by f.share, r.n limit 1;
  if v_item = 'CT (diverses)' then
    v_cts := (select count(*) from public.shop_items s where s.zone = p_zone and s.item like 'CT %');
    v_item := (select s.item from public.shop_items s where s.zone = p_zone and s.item like 'CT %'
      order by s.shop, s.rank offset floor(random() * v_cts)::integer limit 1);
  end if;
  return v_item;
end;
$$;

-- Le Pokémon laisse son objet, une seule fois : il va tout de suite dans le sac.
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
  v_item := public.draw_drop(v_encounter.zone, p_character);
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

-- À la fin d'un combat gagné ou d'une capture, le meneur dit à qui va l'objet : au personnage qui a rencontré le Pokémon, sinon à
-- celui qui l'a battu ou capturé (décision du 29/12/2026). Un second appel ne donne rien de plus.
create or replace function public.give_drop(p_token text, p_encounter uuid, p_character uuid)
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
  if v_encounter.id is null or not public.is_master_of(v_user, v_encounter.table_id) then
    raise exception 'Seul un meneur de la table donne l''objet que laisse un Pokémon.';
  end if;
  if v_encounter.state not in ('captured', 'ended') then
    raise exception 'Un Pokémon laisse un objet une fois battu ou capturé.';
  end if;
  if not exists (select 1 from public.characters c where c.id = p_character and not c.draft
      and v_encounter.table_id in (select public.character_tables(c.id))) then
    raise exception 'Ce personnage ne joue pas à cette table.';
  end if;
  perform public.leave_drop(v_user, p_encounter, p_character);
  return public.encounter_json(p_encounter, v_user);
end;
$$;

-- Comme en 0012 : une capture hors d'un combat laisse aussitôt son objet.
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
    -- Hors d'un combat, son objet va aussitôt à celui qui l'a rencontré, sinon à celui qui l'a capturé ; pendant un combat,
    -- c'est la fin de ce combat qui dit à qui (give_drop).
    if not exists (select 1 from public.table_battles b where b.encounter_id = p_encounter and not b.closed and b.ended_at is null) then
      perform public.leave_drop(v_user, p_encounter, coalesce((select c.id from public.characters c where c.id = v_encounter.met_by
        and not c.draft and v_encounter.table_id in (select public.character_tables(c.id))), p_character));
    end if;
  end if;
  perform public.add_restore_point(v_encounter.table_id, 'capture', jsonb_build_object('characterName', v_name,
    'formId', v_encounter.form_id, 'outcome', case when v_captured then 'captured' else 'failed' end));
  return v_throw || jsonb_build_object('pokemonId', v_pokemon);
end;
$$;

-- Comme en 0020, avec l'objet laissé.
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
  cross join lateral (select m.master or exists (
    select 1 from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    join public.character_pokedex d on d.character_id = c.id and d.pokemon_id = e.form_id and (d.seen or d.owned)
    where tm.table_id = e.table_id and tm.user_id = p_user) as known) k
  cross join lateral (select case when e.max_hp is null then 1.0 else least(coalesce(e.hp, e.max_hp), e.max_hp)::numeric / e.max_hp end as share) h
  cross join lateral (select coalesce((
    select c.expertise from public.table_memberships tm
    join public.characters c on c.id = tm.active_character_id and c.user_id = tm.user_id
    where tm.table_id = e.table_id and tm.user_id = p_user), 'debutant') as expertise) x
  where e.id = p_id;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- 7. L'atelier du Regroupement Chantier

-- Comme en 0013 : la table qui est au Regroupement Chantier (V3) a l'atelier de la zone, sans l'objet ; il ne fait pas de Miel (§17).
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
    if not exists (select 1 from public.tables t where t.id in (select public.character_tables(p_character)) and (p_table is null or t.id = p_table)
        and coalesce(t.zone, public.start_zone(t.scenario)) = 'V3') then
      raise exception 'Il faut l''Atelier Pokéball dans le sac, ou être au Regroupement Chantier, pour fabriquer des objets.';
    end if;
    if v_result = 'Miel' then
      raise exception 'Le Miel ne se fait qu''avec l''Atelier Pokéball, pas à l''atelier du Regroupement Chantier.';
    end if;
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

-- ---------------------------------------------------------------------------------------------------------
-- 8. Droits

revoke all on function public.list_table_events(text, bigint, uuid), public.master_online(uuid, uuid), public.explain_ptdr(text, uuid, uuid, jsonb),
  public.note_ptdr(), public.pokedex_rewards(uuid, uuid, uuid), public.master_update_character(text, uuid, uuid, jsonb),
  public.change_ptdr(text, uuid, uuid, integer, text, text), public.move_ptdr(uuid, bigint), public.list_ptdr(text, uuid, bigint),
  public.resale_price(uuid, text, text), public.in_shop(uuid, uuid), public.shop_operation_json(bigint, uuid), public.shop_visit_json(uuid, uuid), public.start_zone(text),
  public.table_json(uuid), public.table_snapshot(uuid), public.snapshot_json(uuid, jsonb), public.move_table(uuid, text),
  public.set_table_zone(text, uuid, text), public.follow_encounter(), public.restore_table(text, bigint), public.check_shopper(uuid, uuid, uuid),
  public.enter_shop(text, uuid, uuid, text, text), public.read_shop(text, uuid), public.leave_shop(text, uuid),
  public.trade_in_shop(text, uuid, text, jsonb, integer), public.note_trade(bigint, uuid, text), public.cancel_shop_operation(text, bigint),
  public.table_shopping(text, uuid), public.draw_drop(text, uuid), public.leave_drop(uuid, uuid, uuid), public.give_drop(text, uuid, uuid),
  public.throw_one_ball(uuid, uuid, uuid, text, jsonb), public.encounter_json(uuid, uuid), public.craft_item(text, uuid, uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.list_table_events(text, bigint, uuid), public.master_update_character(text, uuid, uuid, jsonb),
  public.change_ptdr(text, uuid, uuid, integer, text, text), public.list_ptdr(text, uuid, bigint), public.set_table_zone(text, uuid, text),
  public.restore_table(text, bigint), public.enter_shop(text, uuid, uuid, text, text), public.read_shop(text, uuid), public.leave_shop(text, uuid),
  public.trade_in_shop(text, uuid, text, jsonb, integer), public.cancel_shop_operation(text, bigint), public.table_shopping(text, uuid),
  public.give_drop(text, uuid, uuid), public.craft_item(text, uuid, uuid, text, integer)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
