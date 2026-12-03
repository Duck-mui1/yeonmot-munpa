-- 12/2 준형 님: 미니게임 구간표 ✓ = 「실제로 받은 구간」 (지급 기록 기준, 12/1 이후 지급분만)
-- 본인 지급 기록만 읽는 읽기 전용 함수. 게임별로 (1) 지금까지 한 주에 받은 최대 누계 (2) 이번 주 받은 누계 (3) 이번 주 대기 중(아직 지급 전) 누계.
-- 지급 코드(private.pay_game_weekly_due)가 쓰는 point_ledger(reason='game_weekly', ref='gw:YYYYMMDD:게임:누계') 와 game_weekly_pending 을 그대로 읽습니다.
create or replace function public.myhome_game_rewards(p_token text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  v_actor private.session_actor;
  v_week text := to_char((date_trunc('week', now() at time zone 'Asia/Seoul'))::date, 'YYYYMMDD');
begin
  v_actor := private.current_member(p_token);
  return coalesce((
    select jsonb_object_agg(g.game, jsonb_build_object(
      'best_week_total', coalesce((select max(s.t) from (
          select sum(l.delta) t from private.point_ledger l
           where l.member_id = v_actor.member_id and l.reason = 'game_weekly'
             and split_part(l.ref, ':', 3) = g.game
           group by split_part(l.ref, ':', 2)) s), 0),
      'this_week_paid', coalesce((select sum(l.delta) from private.point_ledger l
           where l.member_id = v_actor.member_id and l.reason = 'game_weekly'
             and split_part(l.ref, ':', 2) = v_week and split_part(l.ref, ':', 3) = g.game), 0),
      'this_week_pending', coalesce((select max(p.total_amt) from private.game_weekly_pending p
           where p.member_id = v_actor.member_id and p.game = g.game
             and to_char(p.week, 'YYYYMMDD') = v_week
             and p.paid_at is null and p.voided_at is null), 0)))
    from (values ('gyeongdan'), ('sinsupang'), ('sinsumoa'), ('survival')) g(game)
  ), '{}'::jsonb);
end $function$;
revoke all on function public.myhome_game_rewards(text) from public;
grant execute on function public.myhome_game_rewards(text) to anon, authenticated;
