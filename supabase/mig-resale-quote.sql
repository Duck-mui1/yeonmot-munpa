-- 마이홈 되팔기 견적(읽기 전용): myhome_resell과 같은 검증·같은 환급식, DB 쓰기 없음 (2026-12-01)
create or replace function public.myhome_resell_quote(p_token text, p_item text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor private.session_actor; v_buy int; v_sold int; v_paid int; v_refund int; v_cat text; v_limited boolean;
begin
  v_actor := private.current_member(p_token);
  select s.category, s.is_limited into v_cat, v_limited from public.shop_items s where s.id = p_item;
  if v_cat is null then
    return jsonb_build_object('ok', false, 'reason', '되팔 수 없는 아이템이에요.');
  end if;
  if coalesce(v_limited, true) then
    return jsonb_build_object('ok', false, 'reason', '한정판매 아이템은 지금은 되팔 수 없어요.');
  end if;
  if not exists (select 1 from private.user_items u where u.member_id = v_actor.member_id and u.item_id = p_item) then
    return jsonb_build_object('ok', false, 'reason', '가지고 있지 않은 아이템이에요.');
  end if;
  select count(*) into v_buy  from private.point_ledger l
   where l.member_id = v_actor.member_id and l.reason = 'purchase' and l.ref = p_item;
  select count(*) into v_sold from private.point_ledger l
   where l.member_id = v_actor.member_id and l.reason = 'resale'   and l.ref = p_item;
  if v_buy <= v_sold then
    return jsonb_build_object('ok', false, 'reason', '구매로 얻은 아이템만 되팔 수 있어요.');
  end if;
  select -l.delta into v_paid from private.point_ledger l
   join private.user_items u on u.member_id = l.member_id and u.item_id = l.ref
  where l.member_id = v_actor.member_id and l.reason = 'purchase' and l.ref = p_item
    and u.acquired_at = l.created_at
  order by l.id desc limit 1;
  if v_paid is null or v_paid < 0 then
    return jsonb_build_object('ok', false, 'reason', '구매 기록과 연결되지 않은 아이템이라 되팔 수 없어요.');
  end if;
  if (now() at time zone 'Asia/Seoul')::date <= date '2026-12-01' then
    v_refund := v_paid;
  else
    v_refund := floor(v_paid * 0.3)::int;
  end if;
  return jsonb_build_object('ok', true, 'paid', v_paid, 'refund', v_refund,
                            'refund_after', floor(v_paid * 0.3)::int,
                            'full_until', '2026-12-01');
end $$;
revoke all on function public.myhome_resell_quote(text, text) from public;
grant execute on function public.myhome_resell_quote(text, text) to anon, authenticated;
-- ROLLBACK: drop function public.myhome_resell_quote(text, text);
