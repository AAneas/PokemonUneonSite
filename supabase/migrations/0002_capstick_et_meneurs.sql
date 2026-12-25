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
