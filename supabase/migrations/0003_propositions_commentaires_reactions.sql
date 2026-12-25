-- 0003 (25/12/2026) : boîte à propositions, commentaires des joueurs, réactions 👍 / 👎 et suppression d'une
-- proposition par un meneur. Peut être rejoué sans erreur.

-- Un meneur supprime une proposition ; ses commentaires et réactions partent avec elle.
drop policy if exists "Game masters can delete suggestions" on public.suggestions;
create policy "Game masters can delete suggestions"
  on public.suggestions for delete to authenticated
  using (exists (
    select 1 from public.table_memberships m
    where m.user_id = auth.uid() and m.role = 'mj'
  ));

-- Commentaires : anonymes, comme les propositions (aucune colonne ne garde qui les a écrits).
create table if not exists public.suggestion_comments (
  id uuid primary key default gen_random_uuid(),
  suggestion_id uuid not null references public.suggestions (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.suggestion_comments enable row level security;

drop policy if exists "Suggestion comments are readable by authenticated users" on public.suggestion_comments;
create policy "Suggestion comments are readable by authenticated users"
  on public.suggestion_comments for select to authenticated using (true);

drop policy if exists "Authenticated users can comment suggestions" on public.suggestion_comments;
create policy "Authenticated users can comment suggestions"
  on public.suggestion_comments for insert to authenticated with check (true);

-- Réactions : une par compte et par proposition. Chacun ne lit que la sienne ; les nombres de 👍 et de 👎
-- viennent de la fonction suggestion_reaction_counts, qui ne dit pas qui a réagi.
create table if not exists public.suggestion_reactions (
  suggestion_id uuid not null references public.suggestions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reaction text not null check (reaction in ('up', 'down')),
  primary key (suggestion_id, user_id)
);

alter table public.suggestion_reactions enable row level security;

drop policy if exists "Users read their own reactions" on public.suggestion_reactions;
create policy "Users read their own reactions"
  on public.suggestion_reactions for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users add their own reactions" on public.suggestion_reactions;
create policy "Users add their own reactions"
  on public.suggestion_reactions for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users change their own reactions" on public.suggestion_reactions;
create policy "Users change their own reactions"
  on public.suggestion_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Users take back their own reactions" on public.suggestion_reactions;
create policy "Users take back their own reactions"
  on public.suggestion_reactions for delete to authenticated using (user_id = auth.uid());

create or replace function public.suggestion_reaction_counts()
returns table (suggestion_id uuid, up bigint, down bigint)
language sql
stable
security definer
set search_path = public
as $$
  select r.suggestion_id,
    count(*) filter (where r.reaction = 'up'),
    count(*) filter (where r.reaction = 'down')
  from public.suggestion_reactions r
  where auth.uid() is not null
  group by r.suggestion_id;
$$;

revoke all on function public.suggestion_reaction_counts() from public, anon;
grant execute on function public.suggestion_reaction_counts() to authenticated;
