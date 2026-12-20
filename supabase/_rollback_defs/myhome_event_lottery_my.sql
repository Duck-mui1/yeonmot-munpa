CREATE OR REPLACE FUNCTION public.myhome_event_lottery_my(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('lottery_id', l.id, 'title', l.title, 'kind', l.kind, 'expires_at', l.expires_at, 'expired', (t.drawn_at is null and l.expires_at <= now()),
            'created_at', l.created_at, 'drawn_at', t.drawn_at, 'prize', t.prize) order by l.created_at desc), '[]'::jsonb)
          from private.event_lottery_tickets t join private.event_lotteries l on l.id = t.lottery_id
          where t.member_id = v_actor.member_id);
end $function$

