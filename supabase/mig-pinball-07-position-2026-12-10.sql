-- 2026-12-10 KST / 준형님 확정(18:46): 경품은 등수 선택으로 넣고 수량 칸은 없앱니다.
-- 등수당 당첨자는 한 명이며, 같은 등수에 경품을 여러 개 넣으면 그 한 명이 모두 받습니다. (지급 스위치는 그대로 꺼짐)

-- 같은 등수에 경품을 여러 개 넣을 수 있게 (event_id, position) 유니크 제약을 풀고 일반 인덱스로 바꿉니다.
alter table private.pinball_prizes drop constraint if exists pinball_prizes_event_id_position_key;
create index if not exists pinball_prizes_event_position_idx on private.pinball_prizes (event_id, position);

update private.pinball_prizes set qty = 1 where qty <> 1;

CREATE OR REPLACE FUNCTION public.pinball_prize_add_v3(p_token text, p_event_id uuid, p_position integer, p_kind text DEFAULT 'item'::text, p_item_id text DEFAULT NULL::text, p_point_value integer DEFAULT 0, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_position is null or p_position < 1 or p_position > 5 then
    raise exception '등수는 1~5등 중에서 골라 주세요.' using errcode = '22023';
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

  v_pos := p_position;
  if (select count(*) from private.pinball_prizes where event_id = p_event_id and position = v_pos) >= 5 then
    raise exception '같은 등수에는 경품을 5개까지 넣을 수 있어요.' using errcode = '22023';
  end if;

  insert into private.pinball_prizes
    (event_id, position, kind, item_id, internal_item_id, label, point_value, qty, note)
  values (p_event_id, v_pos, v_kind, v_ref, v_iid, v_label,
          greatest(coalesce(p_point_value, 0), 0), 1, v_note)
  returning * into v_prize;

  perform private.log_admin(v_actor.member_id, 'pinball.prize.add', 'pinball_prize',
                            v_prize.id::text, jsonb_build_object('event_id', p_event_id,
                            'position', v_pos, 'kind', v_kind, 'label', v_label));

  return jsonb_build_object('id', v_prize.id, 'position', v_prize.position,
                            'kind', v_prize.kind, 'label', v_prize.label,
                            'item_id', v_prize.item_id, 'internal_item_id', v_prize.internal_item_id,
                            'point_value', v_prize.point_value, 'qty', v_prize.qty,
                            'status', v_prize.status);
end $function$
;


CREATE OR REPLACE FUNCTION private.pinball_finish(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ev    private.pinball_events;
  v_seq   integer;
  v_surv  record;
  v_row   record;
  v_prize private.pinball_prizes;
  v_rank  integer;
  v_out   jsonb := '[]'::jsonb;
  v_ranks jsonb := '[]'::jsonb;
  v_pid   uuid;
  v_pay   jsonb;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  select e.id, e.member_id, m.nickname into v_surv
    from private.pinball_entries e join private.members m on m.id = e.member_id
   where e.event_id = p_event_id and e.status = 'waiting'
   order by e.id limit 1;

  if v_surv.id is not null then
    update private.pinball_entries set status = 'won', rank = 1, won_at = now() where id = v_surv.id;
    v_ranks := v_ranks || jsonb_build_object('rank', 1, 'member_id', v_surv.member_id,
                                             'nickname', v_surv.nickname, 'entry_id', v_surv.id);
    for v_row in
      select e.id, e.member_id, m.nickname
        from private.pinball_entries e join private.members m on m.id = e.member_id
       where e.event_id = p_event_id and e.status = 'out'
       order by e.drop_seq desc nulls last
       limit 4
    loop
      v_rank := jsonb_array_length(v_ranks) + 1;
      update private.pinball_entries set status = 'won', rank = v_rank, won_at = now() where id = v_row.id;
      v_ranks := v_ranks || jsonb_build_object('rank', v_rank, 'member_id', v_row.member_id,
                                               'nickname', v_row.nickname, 'entry_id', v_row.id);
    end loop;
  end if;

  for v_row in select value from jsonb_array_elements(v_ranks) loop
    v_rank := (v_row.value ->> 'rank')::integer;
    for v_pid in
      select id from private.pinball_prizes
       where event_id = p_event_id and position = v_rank and status = 'pending'
       order by id
    loop
      update private.pinball_prizes
         set status = 'drawn', awarded_member_id = (v_row.value ->> 'member_id')::uuid,
             awarded_at = now(), payout_status = 'pending'
       where id = v_pid;
      v_seq := v_ev.step_seq + 1;
      insert into private.pinball_steps (event_id, seq, kind, prize_id, member_id, payload)
      values (p_event_id, v_seq, 'winner', v_pid, (v_row.value ->> 'member_id')::uuid,
              jsonb_build_object('rank', v_rank, 'seed_hash', v_ev.seed_hash,
                                 'prize', (select label from private.pinball_prizes where id = v_pid)))
      on conflict (event_id, seq) do nothing;
      update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
      v_pay := private.pinball_payout_prize(v_pid);
      v_out := v_out || jsonb_build_object('rank', v_rank, 'prize_id', v_pid, 'payout', v_pay);
    end loop;
  end loop;

  for v_prize in select * from private.pinball_prizes
                  where event_id = p_event_id and status = 'pending' order by position
  loop
    update private.pinball_prizes set status = 'skipped' where id = v_prize.id;
    v_seq := v_ev.step_seq + 1;
    insert into private.pinball_steps (event_id, seq, kind, prize_id, payload)
    values (p_event_id, v_seq, 'skip', v_prize.id,
            jsonb_build_object('reason', 'not_enough_balls', 'prize', v_prize.label))
    on conflict (event_id, seq) do nothing;
    update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
  end loop;

  v_seq := v_ev.step_seq + 1;
  insert into private.pinball_steps (event_id, seq, kind, payload)
  values (p_event_id, v_seq, 'close', jsonb_build_object('reason', 'survived', 'ranks', v_ranks))
  on conflict (event_id, seq) do nothing;
  update private.pinball_events
     set status = 'closed', closed_at = coalesce(closed_at, now()), step_seq = v_seq
   where id = p_event_id;

  return jsonb_build_object('ok', true, 'ranks', v_ranks, 'payouts', v_out);
end $function$
;

