-- myhome_resell_quote: STABLE -> VOLATILE (본문·권한 변경 없음)
-- 이유: 내부 private.current_member 가 오래된 세션이면 last_seen_at 을 UPDATE 하는데 STABLE 안에서는 read-only 오류가 남.
alter function public.myhome_resell_quote(text, text) volatile;
