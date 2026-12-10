-- 핀볼 목록 응답에 is_staff 추가 (v358)
--   일반 문파원에게 '운영진 화면' 버튼이 보이던 문제 수정용. 화면은 이 값으로 버튼을 숨긴다.

begin;

create or replace function public.pinball_public_list(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_staff boolean := v_actor.member_role in ('admin','officer','ai_admin');
  v_set private.pinball_settings;
  v_out jsonb;
begin
  select * into v_set from private.pinball_settings where id = 1;
  select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
    into v_out
    from (
      select e.created_at,
             jsonb_build_object(
               'id', e.id, 'title', e.title, 'status', e.status,
               'created_at', e.created_at, 'started_at', e.started_at, 'closed_at', e.closed_at,
               'prize_total', (select count(*) from private.pinball_prizes p where p.event_id = e.id),
               'prize_drawn', (select count(*) from private.pinball_prizes p
                                where p.event_id = e.id and p.status = 'drawn'),
               'participants', (select count(*) from private.pinball_entries n where n.event_id = e.id),
               'step_seq', e.step_seq,
               'me_entered', exists(select 1 from private.pinball_entries n
                                     where n.event_id = e.id and n.member_id = v_actor.member_id)
             ) as row_json
        from private.pinball_events e
       where e.status <> 'draft' or v_staff
    ) t;
  return jsonb_build_object('events', v_out,
    'is_staff', v_staff,
    'payout_enabled', coalesce(v_set.payout_enabled, false),
    'ball_price', coalesce(v_set.ball_price, 3000),
    'ball_max', coalesce(v_set.ball_max, 3),
    'my_balls', (select count(*) from private.pinball_tickets t
                  where t.member_id = v_actor.member_id and t.status = 'unused'));
end $$;

revoke all on function public.pinball_public_list(text) from public;
grant execute on function public.pinball_public_list(text) to anon, authenticated;

commit;
