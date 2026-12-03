-- 12/2 복권 남은 장수 등수별 표기: myhome_lottery_rounds 반환 JSON에 t1,t2,t3 키만 추가 (기존 키·시그니처·권한 그대로, 읽기 전용)
create or replace function public.myhome_lottery_rounds(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_actor private.session_actor;
  v_week text := private.lottery_week_key();
begin
  v_actor := private.current_member(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'round', r.id, 'opened_at', r.opened_at, 'closed', r.closed_at is not null,
             'remaining', (r.t1 + r.t2 + r.t3 + r.t4 + r.t5 + r.miss),
             'hi_remaining', (r.t1 + r.t2 + r.t3),
             't1', r.t1, 't2', r.t2, 't3', r.t3,
             'my_week_count', (select count(*) from private.lottery_draws d
                               where d.round_id = r.id and d.member_id = v_actor.member_id
                                 and d.week_key = v_week))
           order by r.id desc)
    from private.lottery_pool_rounds r
  ), '[]'::jsonb);
end $function$;
