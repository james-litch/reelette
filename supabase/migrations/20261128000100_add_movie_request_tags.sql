begin;

alter table public.movie_requests
  add column tags text[] not null default '{}',
  add constraint movie_requests_tags_no_nulls check (array_position(tags, null) is null);

-- Use the same room access checks as reading requests directly.
create function public.get_room_request_tags(room_id uuid)
returns table (name text)
language sql stable security invoker
set search_path = ''
as $$
  select min(btrim(tag)) as name
  from public.movie_requests
  cross join lateral unnest(movie_requests.tags) as tags(tag)
  where movie_requests.room_id = $1 and btrim(tag) <> ''
  group by lower(btrim(tag))
  order by lower(btrim(tag));
$$;

revoke all on function public.get_room_request_tags(uuid) from public, anon, authenticated;
grant execute on function public.get_room_request_tags(uuid) to authenticated;

commit;
