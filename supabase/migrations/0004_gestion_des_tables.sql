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
