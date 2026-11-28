begin;

grant update (requestor_name, tags) on public.movie_requests to authenticated;

alter policy "Room participants can mark movie requests as watched"
  on public.movie_requests rename to "Room participants can update movie requests";

commit;
