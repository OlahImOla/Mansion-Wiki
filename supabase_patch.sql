-- MANSION LORE: NON-DESTRUCTIVE SUPABASE PATCH
-- This patch does NOT delete scenes, sections, accounts, or comments.
-- Run only in the Supabase project configured in assets/config.js.

-- Ensure the wiki page storage and RPCs exist.
create table if not exists public.wiki_pages (
  path text primary key check (path like 'Lore/%' and char_length(path) <= 240),
  content_html text not null,
  updated_at timestamptz not null default now()
);
alter table public.wiki_pages enable row level security;
revoke all on public.wiki_pages from anon, authenticated;

drop function if exists public.ml_wiki_page_data(text);
drop function if exists public.ml_wiki_page_save(text,text,text);

create or replace function public.ml_wiki_page_data(p_path text)
returns json
language sql stable security definer set search_path = public as $$
  select case when p.path is null then null else
    json_build_object('path',p.path,'content_html',p.content_html,'updated_at',p.updated_at)
  end
  from (select 1) seed
  left join public.wiki_pages p on p.path = p_path
  where p_path like 'Lore/%';
$$;

create or replace function public.ml_wiki_page_save(
  p_token text, p_path text, p_content_html text
) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_acc uuid := public._ml_account_from_token(p_token);
  v_row public.wiki_pages;
begin
  if v_acc is null or not exists (
    select 1 from public.accounts where id=v_acc and username_lc='olahimola'
  ) then raise exception 'Only OlahimOla can edit wiki pages.'; end if;
  if p_path is null or p_path !~ '^Lore/[A-Za-z0-9_./-]+\.html$' then
    raise exception 'Invalid wiki page.';
  end if;
  if p_content_html is null or char_length(p_content_html)>500000 then
    raise exception 'Wiki page content is too large.';
  end if;
  insert into public.wiki_pages(path,content_html)
  values(p_path,p_content_html)
  on conflict(path) do update set content_html=excluded.content_html,updated_at=now()
  returning * into v_row;
  return json_build_object('path',v_row.path,'updated_at',v_row.updated_at);
end;
$$;
revoke execute on function public.ml_wiki_page_data(text) from public, anon, authenticated;
revoke execute on function public.ml_wiki_page_save(text,text,text) from public, anon, authenticated;
grant execute on function public.ml_wiki_page_data(text) to anon, authenticated;
grant execute on function public.ml_wiki_page_save(text,text,text) to anon, authenticated;

-- Ensure public comment reading is enabled without exposing account credentials.
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  scene text not null check (char_length(scene) between 1 and 200),
  account_id uuid not null references public.accounts(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  parent_id uuid references public.comments(id) on delete cascade
);
create index if not exists comments_scene_idx on public.comments(scene,created_at desc);
create index if not exists comments_parent_idx on public.comments(parent_id,created_at asc);
alter table public.comments enable row level security;
revoke all on public.comments from anon, authenticated;
grant select on public.comments to anon, authenticated;
drop policy if exists "Anyone can read comments" on public.comments;
create policy "Anyone can read comments" on public.comments
  for select to anon, authenticated using (true);

drop function if exists public.ml_scene_writer_move_scene(text,uuid,text);

-- Scene order controls call this RPC. It swaps adjacent scene positions.
create or replace function public.ml_scene_writer_move_scene(
  p_token text, p_id uuid, p_direction text
) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_acc uuid := public._ml_account_from_token(p_token);
  v_section uuid;
  v_target_rank bigint;
  v_target_updated timestamptz;
  v_neighbor_id uuid;
  v_neighbor_updated timestamptz;
begin
  if v_acc is null or not exists (
    select 1 from public.accounts where id=v_acc and username_lc='olahimola'
  ) then raise exception 'Only OlahimOla can reorder scenes.'; end if;
  if p_direction not in ('up','down') then raise exception 'Invalid scene direction.'; end if;
  select section_id,updated_at into v_section,v_target_updated
    from public.scene_documents where id=p_id;
  if not found then raise exception 'Scene not found.'; end if;
  select ranked.rn into v_target_rank from (
    select id,row_number() over(order by updated_at desc,title asc,id) rn
    from public.scene_documents where section_id=v_section
  ) ranked where ranked.id=p_id;
  select ranked.id,ranked.updated_at into v_neighbor_id,v_neighbor_updated from (
    select id,updated_at,row_number() over(order by updated_at desc,title asc,id) rn
    from public.scene_documents where section_id=v_section
  ) ranked
  where ranked.rn=case when p_direction='up' then v_target_rank-1 else v_target_rank+1 end;
  if v_neighbor_id is null then raise exception 'There is no scene in that direction.'; end if;
  update public.scene_documents set updated_at=v_neighbor_updated where id=p_id;
  update public.scene_documents set updated_at=v_target_updated where id=v_neighbor_id;
  return json_build_object('moved',true,'id',p_id,'direction',p_direction);
end;
$$;
revoke execute on function public.ml_scene_writer_move_scene(text,uuid,text) from public, anon, authenticated;
grant execute on function public.ml_scene_writer_move_scene(text,uuid,text) to anon, authenticated;

notify pgrst, 'reload schema';
