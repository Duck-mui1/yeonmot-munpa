-- v31: 등수 계산을 (문파원 번호, 볼 순번) 키로 — 같은 사람 볼 4개도 구분한다.
-- 프레임 키 = 번호*10 + 볼 순번 (v437 이후 기록). 이전(v436) 기록은 키가 번호뿐이라 판정하지 않는다.
create or replace function private.pinball_rank_from_rec(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  v_out jsonb := '[]'::jsonb;
begin
  with f as (
    select (fr->>0)::int as t, fr->1 as arr
      from private.pinball_frames pf, jsonb_array_elements(pf.frames) fr
     where pf.event_id = p_event_id
       and jsonb_array_length(fr) >= 4
       and (fr->3)::int = 2
  ), b as (
    select (f.arr->>(i*4))::int as key, (f.arr->>(i*4+3))::int as done, f.t
      from f, generate_series(0, (jsonb_array_length(f.arr)/4)-1) i
  ), fd as (
    select key, min(t) as t from b where done = 1 group by key
  ), ranked as (
    select key, row_number() over (order by t desc, key) as rank from fd
  ), dec as (
    select key, (key/10) as no, (key%10) as copy, rank from ranked
  ), ent as (
    select id, member_id, no, row_number() over (partition by no order by id) as copy
      from private.pinball_entries where event_id = p_event_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', d.rank, 'ball_no', d.no, 'copy', d.copy,
           'entry_id', e.id, 'member_id', e.member_id, 'nickname', m.nickname
         ) order by d.rank), '[]'::jsonb)
    into v_out
    from dec d
    join ent e on e.no = d.no and e.copy = d.copy
    join private.members m on m.id = e.member_id
   where d.rank <= 5;

  return v_out;
end $$;
