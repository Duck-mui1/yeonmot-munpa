-- 핀볼 22: AI관리자 계정이 라이브 화면 기록을 올릴 수 있게 (2026-12-11 02:46 실화면 점검 중 발견)
--   전: pinball_rec_append / pinball_rec_finish 가 admin·officer 만 허용 → AI오리 계정이 운영진 화면으로 라이브를 켜면 기록이 한 행도 안 쌓임('운영진만 쓸 수 있어요.')
--   후: ai_admin 도 허용. 그 외 검증(진행 중 이벤트만, chunk 1~, 프레임 형식)은 그대로.
-- 롤백: mig-pinball-22-rec-ai.ROLLBACK.sql
CREATE OR REPLACE FUNCTION public.pinball_rec_append(p_token text, p_event_id uuid, p_chunk integer, p_t_ms integer, p_frames jsonb, p_ball_count integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_size integer;
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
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

CREATE OR REPLACE FUNCTION public.pinball_rec_finish(p_token text, p_event_id uuid, p_complete boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_row private.pinball_recordings;
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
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
