-- 문파 핀볼: 라이브 진행 화면 기록(다시보기 원본) — 2026-12-11
-- 운영진 [진행] 화면이 20fps로 볼 좌표를 모아 5초 묶음으로 올린다.
-- 다시보기는 이 좌표를 그대로 따라 재생한다(장애물 충돌 포함).

create table if not exists private.pinball_recordings (
  event_id    uuid primary key references private.pinball_events(id) on delete cascade,
  status      text not null default 'recording',   -- recording | complete | partial
  fps         integer not null default 20,
  ball_count  integer not null default 0,
  chunk_count integer not null default 0,
  frame_count integer not null default 0,
  bytes       integer not null default 0,
  started_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  recorded_by uuid
);

create table if not exists private.pinball_frames (
  event_id uuid not null references private.pinball_events(id) on delete cascade,
  chunk    integer not null,
  t_ms     integer not null,          -- 이 묶음 첫 프레임의 시작 시각(ms)
  frames   jsonb   not null,          -- [[t, [볼번호,x,y,도착, ...]], ...]
  primary key (event_id, chunk)
);

alter table private.pinball_recordings enable row level security;
alter table private.pinball_frames enable row level security;
revoke all on private.pinball_recordings from anon, authenticated;
revoke all on private.pinball_frames from anon, authenticated;

-- 운영진: 묶음 업로드
create or replace function public.pinball_rec_append(
  p_token text, p_event_id uuid, p_chunk integer, p_t_ms integer,
  p_frames jsonb, p_ball_count integer default 0
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_size integer;
begin
  if v_actor.member_role not in ('admin','officer') then
    raise exception '운영진만 쓸 수 있어요.' using errcode = '42501';
  end if;
  if not exists (select 1 from private.pinball_events e where e.id = p_event_id) then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if p_frames is null or jsonb_typeof(p_frames) <> 'array' then
    raise exception '기록 형식이 올바르지 않아요.' using errcode = '22023';
  end if;

  v_size := length(p_frames::text);

  insert into private.pinball_recordings(event_id, status, ball_count, recorded_by)
  values (p_event_id, 'recording', greatest(0, coalesce(p_ball_count, 0)), v_actor.member_id)
  on conflict (event_id) do update
    set status = case when private.pinball_recordings.status = 'complete'
                      then 'complete' else 'recording' end,
        ball_count = greatest(private.pinball_recordings.ball_count, coalesce(p_ball_count, 0)),
        updated_at = now();

  insert into private.pinball_frames(event_id, chunk, t_ms, frames)
  values (p_event_id, p_chunk, greatest(0, coalesce(p_t_ms, 0)), p_frames)
  on conflict (event_id, chunk) do update
    set t_ms = excluded.t_ms, frames = excluded.frames;

  update private.pinball_recordings r
     set chunk_count = (select count(*) from private.pinball_frames f where f.event_id = p_event_id),
         frame_count = (select coalesce(sum(jsonb_array_length(f.frames)), 0)
                          from private.pinball_frames f where f.event_id = p_event_id),
         bytes       = (select coalesce(sum(length(f.frames::text)), 0)
                          from private.pinball_frames f where f.event_id = p_event_id),
         updated_at  = now()
   where r.event_id = p_event_id;

  return (select jsonb_build_object('status', r.status, 'chunk_count', r.chunk_count,
                                    'frame_count', r.frame_count, 'bytes', r.bytes)
            from private.pinball_recordings r where r.event_id = p_event_id);
end;
$function$;

-- 운영진: 기록 끝(완료/중단)
create or replace function public.pinball_rec_finish(
  p_token text, p_event_id uuid, p_complete boolean default true
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_row private.pinball_recordings;
begin
  if v_actor.member_role not in ('admin','officer') then
    raise exception '운영진만 쓸 수 있어요.' using errcode = '42501';
  end if;
  select * into v_row from private.pinball_recordings where event_id = p_event_id;
  if not found then
    return jsonb_build_object('status', 'none');
  end if;
  update private.pinball_recordings
     set status = case when coalesce(p_complete, true) then 'complete' else 'partial' end,
         updated_at = now()
   where event_id = p_event_id
   returning * into v_row;
  return jsonb_build_object('status', v_row.status, 'chunk_count', v_row.chunk_count,
                            'frame_count', v_row.frame_count, 'bytes', v_row.bytes,
                            'fps', v_row.fps, 'ball_count', v_row.ball_count);
end;
$function$;

-- 문파원·운영진: 기록 읽기(다시보기)
create or replace function public.pinball_recording(
  p_token text, p_event_id uuid
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set private.pinball_settings;
  v_is_staff boolean;
  v_row private.pinball_recordings;
  v_chunks jsonb;
begin
  v_is_staff := v_actor.member_role in ('admin','officer','ai_admin');
  select * into v_set from private.pinball_settings where id = 1;
  if not v_is_staff and not coalesce(v_set.member_access, false) then
    raise exception '지금은 운영진만 볼 수 있는 화면이에요.' using errcode = '42501';
  end if;

  select * into v_row from private.pinball_recordings where event_id = p_event_id;
  if not found then
    return jsonb_build_object('status', 'none');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('chunk', f.chunk, 't_ms', f.t_ms, 'frames', f.frames)
                            order by f.chunk), '[]'::jsonb)
    into v_chunks
    from private.pinball_frames f
   where f.event_id = p_event_id;

  return jsonb_build_object(
    'status', v_row.status, 'fps', v_row.fps, 'ball_count', v_row.ball_count,
    'chunk_count', v_row.chunk_count, 'frame_count', v_row.frame_count,
    'bytes', v_row.bytes, 'started_at', v_row.started_at, 'chunks', v_chunks
  );
end;
$function$;

grant execute on function public.pinball_rec_append(text, uuid, integer, integer, jsonb, integer) to anon, authenticated;
grant execute on function public.pinball_rec_finish(text, uuid, boolean) to anon, authenticated;
grant execute on function public.pinball_recording(text, uuid) to anon, authenticated;
