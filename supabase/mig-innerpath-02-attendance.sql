-- 내면의 길 2단계 — 기존 출석체크(mark_attendance)에 내면의 길 재화 지급을 붙입니다.
-- 준형님 확정(12/24 11:40): 매일 출석 한 번에 요혼석 250개 · 천요석 25개.
-- 기존 포인트 500·연속 7일 1,000 지급은 그대로 둡니다. 출석이 새로 잡힌 날에만 들어가므로 하루 두 번 들어가지 않습니다.
-- 되돌리기: 이 파일 적용 전 정의로 다시 만들면 됩니다(지급 블록만 빠진 같은 함수).

CREATE OR REPLACE FUNCTION public.mark_attendance(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_actor private.session_actor := private.current_member(p_token);
 v_today date := private.today_kst();
 v_new boolean := false;
 v_rows bigint := 0;
 v_streak integer := 0;
 v_total integer := 0;
 v_pts integer := 0;
 v_rstreak integer := 0;
 v_start date;
begin
 insert into private.attendance (member_id, day)
 values (v_actor.member_id, v_today)
 on conflict (member_id, day) do nothing;

 get diagnostics v_rows = row_count;
 v_new := v_rows > 0;

 select count(*) into v_total
 from private.attendance a
 where a.member_id = v_actor.member_id;

 select count(*) into v_streak
 from (
 select a.day, row_number() over (order by a.day desc) as rn
 from private.attendance a
 where a.member_id = v_actor.member_id
 and a.day <= v_today
 ) d
 where d.day = v_today - (d.rn - 1)::integer;

 -- 포인트 보상 (신규 출석 행일 때만. 시작일 이전 출석은 보상 연속일에서 제외, 화면 연속일 v_streak 은 그대로)
 if v_new then
 select ps.start_date into v_start from private.point_settings ps where ps.id = 1;
 if v_start is not null and v_today >= v_start then
 if private.grant_points(v_actor.member_id, 'attendance', v_today::text, v_today) then
 v_pts := v_pts + 500;
 end if;
 select count(*) into v_rstreak
 from (
 select a.day, row_number() over (order by a.day desc) as rn
 from private.attendance a
 where a.member_id = v_actor.member_id
 and a.day <= v_today
 and a.day >= v_start
 ) d
 where d.day = v_today - (d.rn - 1)::integer;
 if v_rstreak > 0 and v_rstreak % 7 = 0 then
 if private.grant_points(v_actor.member_id, 'attendance_streak', v_today::text, v_today) then
 v_pts := v_pts + 1000;
 end if;
 end if;
 end if;
 end if;

 -- 내면의 길 재화 — 출석이 새로 잡힌 날에만 요혼석 250 · 천요석 25 (준형님 12/24 11:40)
 if v_new then
   insert into private.inner_path_states (member_id, state, yohon_count, cheonyo_count, geumgang_count, updated_at)
   values (v_actor.member_id, '{}'::jsonb, 250, 25, 0, now())
   on conflict (member_id) do update set
     yohon_count   = private.inner_path_states.yohon_count   + 250,
     cheonyo_count = private.inner_path_states.cheonyo_count + 25,
     updated_at    = now();
 end if;

 return jsonb_build_object(
 'points', v_pts,
 'day', v_today,
 'already', not v_new,
 'streak', v_streak,
 'total', v_total
 );
end;
$function$
