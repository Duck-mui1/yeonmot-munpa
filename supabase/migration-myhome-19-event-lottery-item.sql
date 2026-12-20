-- 이벤트 복권 아이템 경품 경로 + 크리스마스 케이크 5종(비매품) (2026-12-20)
-- 근거: 혜민 님 승인 · 뮤즈 확정 (여름이네 비서실 회의실 12/20)
--   · 케이크 5종 균등 20%, 무조건 1종 당첨, 전원 1장, 비매품·되팔기 불가
--   · 12/25 00:00 KST 전원 자동 지급, 7일(12/31 23:59까지 열 수 있음), AI관리자·이후 가입자 제외

-- 1) 비매품 아이템 등록 (상점 미노출 = active false, 되팔기 차단 = is_limited true)
insert into public.shop_items (id, name, category, price, rarity, is_limited, sale_start, sale_end, active, asset_path) values
  ('furn_xmas_cake_bear',        '곰 파티시에 딸기 생크림 케이크', 'furniture', 0, 'normal', true, null, null, false, 'assets/myhome/furniture/furn_xmas_cake_bear.png'),
  ('furn_xmas_cake_pudding',     '호랑가시 푸딩 케이크',           'furniture', 0, 'normal', true, null, null, false, 'assets/myhome/furniture/furn_xmas_cake_pudding.png'),
  ('furn_xmas_cake_gingerbread', '진저브레드 하우스 케이크',       'furniture', 0, 'normal', true, null, null, false, 'assets/myhome/furniture/furn_xmas_cake_gingerbread.png'),
  ('furn_xmas_cake_strawberry',  '딸기 산타 레드벨벳 케이크',      'furniture', 0, 'normal', true, null, null, false, 'assets/myhome/furniture/furn_xmas_cake_strawberry.png'),
  ('furn_xmas_cake_reindeer',    '루돌프 말차 트리 케이크',        'furniture', 0, 'normal', true, null, null, false, 'assets/myhome/furniture/furn_xmas_cake_reindeer.png')
on conflict (id) do update set name = excluded.name, category = excluded.category, price = excluded.price,
  is_limited = excluded.is_limited, active = excluded.active, asset_path = excluded.asset_path;

-- 2) 이벤트 복권: 아이템 경품 종류 추가
alter table private.event_lotteries add column if not exists prize_items text[];
alter table private.event_lotteries drop constraint if exists event_lotteries_kind_check;
alter table private.event_lotteries add constraint event_lotteries_kind_check check (kind = any (array['big'::text, 'small'::text, 'item'::text]));
alter table private.event_lottery_tickets add column if not exists prize_item text;

-- 3) 뽑기: kind='item' 이면 보유하지 않은 경품 중 균등 확률로 1종 지급
create or replace function public.myhome_event_lottery_draw(p_token text, p_lottery uuid)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_t private.event_lottery_tickets; v_prize int; v_kind text; v_items text[]; v_avail text[]; v_item text;
begin
  select * into v_t from private.event_lottery_tickets
   where lottery_id = p_lottery and member_id = v_actor.member_id for update;
  if not found then raise exception '받은 복권이 없어요.' using errcode = 'P0001'; end if;
  if v_t.drawn_at is not null then raise exception '이미 연 복권이에요.' using errcode = 'P0001'; end if;
  if exists (select 1 from private.event_lotteries where id = p_lottery and expires_at <= now()) then
    raise exception '기간이 지난 복권이에요.' using errcode = 'P0001'; end if;

  select kind, prize_items into v_kind, v_items from private.event_lotteries where id = p_lottery;

  if v_kind = 'item' then
    select array_agg(t.x) into v_avail from unnest(coalesce(v_items, array[]::text[])) as t(x)
     where not exists (select 1 from private.user_items u where u.member_id = v_actor.member_id and u.item_id = t.x);
    if v_avail is null or cardinality(v_avail) = 0 then
      raise exception '이미 이 이벤트의 경품을 모두 가지고 있어요.' using errcode = 'P0001'; end if;
    v_item := v_avail[1 + floor(random() * cardinality(v_avail))::int];
    update private.event_lottery_tickets set prize = 0, prize_item = v_item, drawn_at = now() where id = v_t.id;
    insert into private.user_items(member_id, item_id) values (v_actor.member_id, v_item) on conflict do nothing;
    return jsonb_build_object('prize', 0, 'item_id', v_item);
  end if;

  if v_kind = 'small' then v_prize := 500 + 500 * floor(random() * 6)::int;        -- 500..3,000, 500P 단위 균등
  else v_prize := 5000 + 1000 * floor(random() * 26)::int; end if;                -- 5,000..30,000, 1,000P 단위 균등
  update private.event_lottery_tickets set prize = v_prize, drawn_at = now() where id = v_t.id;
  update private.members set point_balance = point_balance + v_prize where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref) values (v_actor.member_id, v_prize, 'event_lottery', v_t.id::text);
  return jsonb_build_object('prize', v_prize);
end $function$;

-- 4) 내 이벤트 복권 목록: 아이템 경품 함께 반환
create or replace function public.myhome_event_lottery_my(p_token text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('lottery_id', l.id, 'title', l.title, 'kind', l.kind,
            'expires_at', l.expires_at, 'expired', (t.drawn_at is null and l.expires_at <= now()),
            'created_at', l.created_at, 'drawn_at', t.drawn_at, 'prize', t.prize, 'prize_item', t.prize_item) order by l.created_at desc), '[]'::jsonb)
          from private.event_lottery_tickets t join private.event_lotteries l on l.id = t.lottery_id
          where t.member_id = v_actor.member_id);
end $function$;

-- 5) 운영진용: 아이템 경품 이벤트 복권 지급 (요청 키로 중복 방지)
create or replace function public.admin_event_lottery_grant_item(p_token text, p_title text, p_items text[], p_request text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_actor private.session_actor := private.current_member(p_token); v_id uuid; v_n int; v_old private.event_lotteries;
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501'; end if;
  if p_request is null or char_length(p_request) < 8 then raise exception '요청 키가 필요해요.' using errcode = 'P0001'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 30 then
    raise exception '이벤트 이름은 1~30자예요.' using errcode = 'P0001'; end if;
  if p_items is null or cardinality(p_items) < 1 or cardinality(p_items) > 10 then
    raise exception '경품 아이템은 1~10개까지예요.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_items) x where not exists (select 1 from public.shop_items s where s.id = x)) then
    raise exception '없는 아이템이 들어 있어요.' using errcode = 'P0001'; end if;
  select * into v_old from private.event_lotteries where request_id = p_request;
  if found then
    return jsonb_build_object('status','already','id',v_old.id,
      'tickets',(select count(*) from private.event_lottery_tickets where lottery_id = v_old.id)); end if;
  begin
    insert into private.event_lotteries(title, kind, min_p, max_p, expires_at, scope, request_id, created_by, prize_items)
      values (btrim(p_title), 'item', 0, 0, now() + interval '7 days', 'all', p_request, v_actor.member_id, p_items)
      returning id into v_id;
  exception when unique_violation then
    raise exception '같은 이름의 이벤트를 오늘 이미 지급했어요.' using errcode = 'P0001';
  end;
  insert into private.event_lottery_tickets(lottery_id, member_id)
    select v_id, m.id from private.members m where m.status = 'active' and m.member_role <> 'ai_admin' on conflict do nothing;
  get diagnostics v_n = row_count;
  perform private.log_admin(v_actor.member_id, 'event_lottery.grant_item', 'event_lottery', v_id::text,
    jsonb_build_object('title', btrim(p_title), 'kind', 'item', 'expires_days', 7, 'items', p_items, 'tickets', v_n));
  return jsonb_build_object('status','ok','id',v_id,'tickets',v_n);
end $function$;

-- 6) 크리스마스 케이크 예약 지급 함수 (요청 키 고정 → 여러 번 실행해도 한 번만 지급)
create or replace function private.grant_xmas_cake_event()
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_items text[] := array['furn_xmas_cake_bear','furn_xmas_cake_pudding','furn_xmas_cake_gingerbread','furn_xmas_cake_strawberry','furn_xmas_cake_reindeer'];
  v_id uuid; v_n int; v_owner uuid;
begin
  select id into v_id from private.event_lotteries where request_id = 'xmas-cake-2026-12-25';
  if found then
    return jsonb_build_object('status','already','id',v_id,
      'tickets',(select count(*) from private.event_lottery_tickets where lottery_id = v_id));
  end if;
  select id into v_owner from private.members where member_role = 'admin' order by joined_at limit 1;
  insert into private.event_lotteries(title, kind, min_p, max_p, expires_at, scope, request_id, created_by, prize_items)
    values ('크리스마스 케이크', 'item', 0, 0, now() + interval '7 days', 'all', 'xmas-cake-2026-12-25', v_owner, v_items)
    returning id into v_id;
  insert into private.event_lottery_tickets(lottery_id, member_id)
    select v_id, m.id from private.members m where m.status = 'active' and m.member_role <> 'ai_admin' on conflict do nothing;
  get diagnostics v_n = row_count;
  return jsonb_build_object('status','ok','id',v_id,'tickets',v_n);
end $function$;
