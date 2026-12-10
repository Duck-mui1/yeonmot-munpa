-- 핀볼 경품 입력 방식 변경 (v356): 자유 입력 → 목록 선택
--   1) 도깨비의세계 아이템 목록 테이블 + 운영진 추가·삭제 RPC (지금은 빈 목록으로 시작)
--   2) 경품 추가 v2: 문파앱 아이템(상점 목록에서 선택) / 도깨비의세계 아이템(목록에서 선택) / 포인트(금액만)
-- 지급 스위치(payout_enabled)는 건드리지 않는다.

begin;

create table if not exists private.pinball_internal_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references private.members(id) on delete set null
);
create unique index if not exists pinball_internal_items_name_uidx
  on private.pinball_internal_items (lower(name)) where active;
create index if not exists pinball_internal_items_active_idx
  on private.pinball_internal_items (active, sort_order, created_at);
alter table private.pinball_internal_items enable row level security;

alter table private.pinball_prizes
  add column if not exists internal_item_id uuid
  references private.pinball_internal_items(id) on delete set null;

create or replace function public.pinball_internal_items(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff_read(p_token);
  v_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name,
           'created_at', i.created_at) order by i.sort_order, i.created_at), '[]'::jsonb)
    into v_rows
    from private.pinball_internal_items i
   where i.active;
  return jsonb_build_object('items', v_rows);
end $$;

create or replace function public.pinball_internal_item_add(p_token text, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_name text := btrim(coalesce(p_name, ''));
  v_row private.pinball_internal_items;
  v_next integer;
begin
  if v_name = '' then
    raise exception '아이템 이름을 적어 주세요.' using errcode = '22023';
  end if;
  if char_length(v_name) > 40 then
    raise exception '아이템 이름은 40자까지 적을 수 있어요.' using errcode = '22023';
  end if;
  if exists (select 1 from private.pinball_internal_items
              where active and lower(name) = lower(v_name)) then
    raise exception '이미 목록에 있는 이름이에요.' using errcode = '22023';
  end if;
  select coalesce(max(sort_order), 0) + 10 into v_next
    from private.pinball_internal_items;
  insert into private.pinball_internal_items (name, sort_order, created_by)
  values (v_name, v_next, v_actor.member_id)
  returning * into v_row;
  perform private.log_admin(v_actor.member_id, 'pinball.internal.add', 'pinball_internal',
                            v_row.id::text, jsonb_build_object('name', v_row.name));
  return jsonb_build_object('id', v_row.id, 'name', v_row.name);
end $$;

create or replace function public.pinball_internal_item_delete(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_row private.pinball_internal_items;
begin
  select * into v_row from private.pinball_internal_items where id = p_id for update;
  if not found then
    raise exception '목록에 없는 아이템이에요.' using errcode = 'P0002';
  end if;
  update private.pinball_internal_items set active = false where id = p_id;
  perform private.log_admin(v_actor.member_id, 'pinball.internal.delete', 'pinball_internal',
                            p_id::text, jsonb_build_object('name', v_row.name));
  return jsonb_build_object('ok', true, 'id', p_id);
end $$;

create or replace function public.pinball_prize_add_v2(
  p_token text,
  p_event_id uuid,
  p_kind text default 'item',
  p_item_id text default null,
  p_point_value integer default 0,
  p_qty integer default 1,
  p_note text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_ev private.pinball_events;
  v_shop public.shop_items;
  v_ii private.pinball_internal_items;
  v_kind text := coalesce(nullif(btrim(p_kind), ''), 'item');
  v_ref text := nullif(btrim(coalesce(p_item_id, '')), '');
  v_iid uuid;
  v_label text := '';
  v_note text := btrim(coalesce(p_note, ''));
  v_pos integer;
  v_prize private.pinball_prizes;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '뽑기를 시작한 뒤에는 경품을 바꿀 수 없어요.' using errcode = '22023';
  end if;
  if v_kind not in ('item','point','internal') then
    raise exception '경품 종류가 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception '경품 설명은 200자까지 적을 수 있어요.' using errcode = '22023';
  end if;
  if coalesce(p_qty, 1) < 1 or coalesce(p_qty, 1) > 99 then
    raise exception '수량은 1~99 사이로 적어 주세요.' using errcode = '22023';
  end if;

  if v_kind = 'item' then
    if v_ref is null then
      raise exception '상점 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end if;
    select * into v_shop from public.shop_items where id = v_ref;
    if not found then
      raise exception '상점에 없는 아이템이에요.' using errcode = '22023';
    end if;
    v_label := v_shop.name;
  elsif v_kind = 'point' then
    if coalesce(p_point_value, 0) <= 0 then
      raise exception '포인트 값을 적어 주세요.' using errcode = '22023';
    end if;
    v_label := '포인트 ' || p_point_value || 'P';
  else
    if v_ref is null then
      raise exception '도깨비의세계 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end if;
    begin
      v_iid := v_ref::uuid;
    exception when others then
      raise exception '도깨비의세계 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end;
    select * into v_ii from private.pinball_internal_items where id = v_iid and active;
    if not found then
      raise exception '목록에 없는 아이템이에요.' using errcode = '22023';
    end if;
    v_label := v_ii.name;
    v_ref := null;
  end if;

  select coalesce(max(position), 0) + 1 into v_pos
    from private.pinball_prizes where event_id = p_event_id;
  if v_pos > 5 then
    raise exception '경품은 1~5등까지, 5개까지만 넣을 수 있어요.' using errcode = '22023';
  end if;

  insert into private.pinball_prizes
    (event_id, position, kind, item_id, internal_item_id, label, point_value, qty, note)
  values (p_event_id, v_pos, v_kind, v_ref, v_iid, v_label,
          greatest(coalesce(p_point_value, 0), 0), coalesce(p_qty, 1), v_note)
  returning * into v_prize;

  perform private.log_admin(v_actor.member_id, 'pinball.prize.add', 'pinball_prize',
                            v_prize.id::text, jsonb_build_object('event_id', p_event_id,
                            'position', v_pos, 'kind', v_kind, 'label', v_label));

  return jsonb_build_object('id', v_prize.id, 'position', v_prize.position,
                            'kind', v_prize.kind, 'label', v_prize.label,
                            'item_id', v_prize.item_id, 'internal_item_id', v_prize.internal_item_id,
                            'point_value', v_prize.point_value, 'qty', v_prize.qty,
                            'status', v_prize.status);
end $$;

revoke all on function public.pinball_internal_items(text) from public;
revoke all on function public.pinball_internal_item_add(text,text) from public;
revoke all on function public.pinball_internal_item_delete(text,uuid) from public;
revoke all on function public.pinball_prize_add_v2(text,uuid,text,text,integer,integer,text) from public;
grant execute on function public.pinball_internal_items(text) to anon, authenticated;
grant execute on function public.pinball_internal_item_add(text,text) to anon, authenticated;
grant execute on function public.pinball_internal_item_delete(text,uuid) to anon, authenticated;
grant execute on function public.pinball_prize_add_v2(text,uuid,text,text,integer,integer,text) to anon, authenticated;

commit;
