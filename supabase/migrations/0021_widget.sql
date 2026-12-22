-- =====================================================================
-- Widget iPhone (app Scriptable) : un jeton personnel par étudiant.
-- Le jeton n'est jamais stocké en clair : seulement son empreinte SHA-256.
-- La route GET /api/widget le reçoit dans l'en-tête Authorization et appelle
-- widget_data() avec la clé secrète (service_role).
-- Relançable.
-- =====================================================================

create table if not exists public.widget_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.widget_tokens enable row level security;
revoke all on public.widget_tokens from anon;

-- Chacun voit, crée, remplace et supprime SON jeton. Jamais celui des autres.
drop policy if exists "widget_tokens : gérer le sien" on public.widget_tokens;
create policy "widget_tokens : gérer le sien"
  on public.widget_tokens for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- Données du widget pour le jeton dont l'empreinte est the_hash, ou null.
-- Mêmes règles de visibilité que le RLS : ses listes, celles de ses groupes,
-- celles partagées avec lui (task_shares acceptés) et les tâches qu'on lui confie.
-- ---------------------------------------------------------------------
create or replace function public.widget_data(the_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
-- sessions a une colonne « uid » : la variable du même nom l'emporte partout.
#variable_conflict use_variable
declare
  uid uuid;
  t0 timestamptz := date_trunc('day', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels';
  result jsonb;
begin
  update public.widget_tokens set last_used_at = now() where token_hash = the_hash
  returning user_id into uid;
  if uid is null then
    return null;
  end if;

  with visible as (
    select l.id
      from public.todo_lists l
     where l.user_id = uid
        or (l.group_id is not null and exists (
              select 1 from public.group_members gm where gm.group_id = l.group_id and gm.user_id = uid))
        or exists (
              select 1 from public.task_shares s
               where s.recipient_id = uid and s.owner_id = l.user_id and s.status = 'accepted'
                 and (s.list_id = l.id or (s.list_id is null and l.scope <> 'project')))
  ),
  open_items as (
    select i.title, i.created_at,
           coalesce(i.course_name, l.course_name, '') as course,
           -- Date de la tâche : son échéance, sinon le début de sa séance.
           coalesce(i.due_at, case when l.scope = 'session' then l.session_start end) as task_at
      from public.todo_items i
      join public.todo_lists l on l.id = i.list_id
     where (l.id in (select id from visible)
            or exists (select 1 from public.todo_item_assignees a where a.item_id = i.id and a.user_id = uid))
       and not exists (select 1 from public.todo_completions c where c.item_id = i.id and c.user_id = uid)
  )
  select jsonb_build_object(
    'at', now(),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', s.title, 'location', s.location, 'start', s.start_at, 'end', s.end_at,
               'cancelled', s.status = 'cancelled', 'roomChanged', coalesce((s.changes ->> 'room')::boolean, false))
             order by s.start_at)
        from (select * from public.sessions
               where user_id = uid and end_at > t0
                 and not coalesce((changes ->> 'removed')::boolean, false)
               order by start_at limit 12) s), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object('title', t.title, 'course', t.course, 'due', t.task_at) order by t.task_at)
        from (select * from open_items where task_at >= t0 order by task_at limit 20) t), '[]'::jsonb),
    'todo', coalesce((
      select jsonb_agg(jsonb_build_object('title', t.title, 'course', t.course) order by t.created_at)
        from (select * from open_items where task_at is null order by created_at limit 10) t), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke execute on function public.widget_data(text) from public, anon, authenticated;
grant execute on function public.widget_data(text) to service_role;
