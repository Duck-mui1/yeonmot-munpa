CREATE OR REPLACE FUNCTION public.myhome_event_lottery_draw(p_token text, p_lottery uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token); v_t private.event_lottery_tickets; v_prize int; v_kind text;
begin
  select * into v_t from private.event_lottery_tickets
   where lottery_id = p_lottery and member_id = v_actor.member_id for update;
  if not found then raise exception '받은 복권이 없어요.' using errcode = 'P0001'; end if;
  if v_t.drawn_at is not null then raise exception '이미 연 복권이에요.' using errcode = 'P0001'; end if;
  if exists (select 1 from private.event_lotteries where id = p_lottery and expires_at <= now()) then
    raise exception '기간이 지난 복권이에요.' using errcode = 'P0001'; end if;   -- 만료: 열기 불가, 포인트 지급 없음
  select kind into v_kind from private.event_lotteries where id = p_lottery;
  if v_kind = 'small' then v_prize := 500 + 500 * floor(random() * 6)::int;        -- 500..3,000, 500P 단위 균등 (6가지, 기대 1,750P)
  else v_prize := 5000 + 1000 * floor(random() * 26)::int; end if;                -- 5,000..30,000, 1,000P 단위 균등 (26가지, 기대 17,500P)
  update private.event_lottery_tickets set prize = v_prize, drawn_at = now() where id = v_t.id;
  update private.members set point_balance = point_balance + v_prize where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref) values (v_actor.member_id, v_prize, 'event_lottery', v_t.id::text);
  return jsonb_build_object('prize', v_prize);
end $function$

