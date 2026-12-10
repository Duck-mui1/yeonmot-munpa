-- 운영 권한 23: AI관리자(AI오리1~5) 계정에 운영진 쓰기 권한 전체 개방 (준형님 지시 2026-12-11 02:51, wamid.HBgMODIxMDk2MzU1MDQwFQIAEhggQUNGRTg0RkRCRDRGMEQ5QjQ3QjA0MjZDQjVBRDcxNkUA)
--   전: private.require_staff / require_staff_read 와 일부 함수가 admin·officer 만 허용 → AI오리 계정은 핀볼 밖 운영 기능에서 거절
--   후: ai_admin 도 허용(회원 관리·포인트 지급·주간보고·복권 지급 등). 지급 스위치는 꺼진 상태 유지.
--   안전장치: 변경 전 전체 표 스냅샷 backup_20261211 (63개 표), 함수 정의는 이 파일의 ROLLBACK 으로 복원.
--   감사: private.log_admin 이 actor 닉네임을 함께 남기도록 보강(별도 파일 23b).
-- 롤백: mig-admin-23-ai-operators.ROLLBACK.sql
CREATE OR REPLACE FUNCTION public.admin_set_role(p_token text, p_member_id uuid, p_role text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor  private.session_actor := private.require_admin(p_token);
  v_role   text := lower(btrim(coalesce(p_role, '')));
  v_target private.members;
begin
  if v_role not in ('officer', 'member') then
    raise exception '직위는 officer 또는 member 로만 바꿀 수 있어요.' using errcode = '22023';
  end if;

  select * into v_target from private.members m where m.id = p_member_id for update;
  if not found then
    raise exception '대상 문파원을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_target.member_role = 'admin' then
    raise exception '문주 자리는 바꿀 수 없어요.' using errcode = '42501';
  end if;

  if v_target.status <> 'active' then
    raise exception '지금 문파에 없는 사람이에요. 먼저 복귀시켜 주세요.' using errcode = '42501';
  end if;

  update private.members set member_role = v_role where id = p_member_id;

  perform private.log_admin(v_actor.member_id, 'member.set_role', 'member', p_member_id::text,
                            jsonb_build_object('role', v_role, 'nickname', v_target.nickname));

  return jsonb_build_object('id', p_member_id, 'nickname', v_target.nickname, 'role', v_role);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_members(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor  private.session_actor := private.require_admin(p_token);
  v_today  date := private.today_kst();
  v_result jsonb;
begin
  select coalesce(jsonb_agg(s.x order by s.priority, s.joined_at), '[]'::jsonb)
    into v_result
    from (
      select jsonb_build_object(
               'id', m.id,
               'nickname', m.nickname,
               'role', m.member_role,
               'level', m.member_level,
               'status', m.status,
               'status_reason', m.status_reason,
               'status_changed_at', m.status_changed_at,
               'avatar', m.avatar,
               'joined_at', m.joined_at,
               'last_seen_at', m.last_seen_at,
               'wave_today', exists (select 1 from private.attendance a
                                      where a.member_id = m.id and a.day = v_today)
             ) as x,
             case m.member_role when 'admin' then 0 when 'officer' then 1 else 2 end as priority,
             m.joined_at,
             case m.status when 'active' then 0 when 'kicked' then 1 else 2 end as status_order
        from private.members m
       where m.member_role <> 'ai_admin'
    ) s;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_guide(p_token text, p_guide_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_guide public.guides;
begin
  select * into v_guide
    from public.guides g
   where g.id = p_guide_id
     and g.deleted_at is null
   for update;

  if not found then
    raise exception '공략을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_guide.created_by is distinct from v_actor.member_id
     and v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '내가 올린 공략이나 운영진만 지울 수 있어요.' using errcode = '42501';
  end if;

  update public.guides
     set deleted_at = now()
   where id = p_guide_id;

  perform private.log_admin(v_actor.member_id, 'guide.delete', 'guide', p_guide_id::text,
                            jsonb_build_object('by_role', v_actor.member_role,
                                               'owner', v_guide.created_by::text));

  return jsonb_build_object('id', p_guide_id, 'deleted', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_weekly_excuse_list(p_token text, p_week date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', e.content_key, 'member_id', e.member_id, 'nick', m.nickname) order by e.content_key, m.nickname)
                     from private.weekly_excuses e join private.members m on m.id = e.member_id where e.week_start = p_week), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_weekly_excuse_set(p_token text, p_week date, p_key text, p_member uuid, p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 바꿀 수 있어요.' using errcode = '42501';
  end if;
  if p_week is null or p_key not in ('yosin','gyegye','mihok','singi') or p_member is null
     or extract(dow from p_week) <> 3 then
    raise exception '값이 올바르지 않아요.' using errcode = '22023';
  end if;
  if not exists (select 1 from private.members m where m.id = p_member) then
    raise exception '문파원을 찾지 못했어요.' using errcode = '22023';
  end if;
  if coalesce(p_on, false) then
    insert into private.weekly_excuses(week_start, content_key, member_id, set_by) values (p_week, p_key, p_member, v_actor.member_id)
    on conflict do nothing;
  else
    delete from private.weekly_excuses where week_start = p_week and content_key = p_key and member_id = p_member;
  end if;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.revoke_guest_game_link(p_session text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor   private.session_actor := private.current_member(p_session);
  v_link    private.guest_game_links;
  v_already boolean;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '문주·운영진만 체험 링크를 만료시킬 수 있어요.' using errcode = '42501';
  end if;

  select * into v_link
    from private.guest_game_links l
   where l.id = p_id
   for update;

  if not found then
    raise exception '체험 링크를 찾지 못했어요. 새로고침한 뒤 다시 시도해 주세요.' using errcode = '22023';
  end if;

  v_already := v_link.revoked;

  if not v_already then
    update private.guest_game_links
       set revoked = true
     where id = p_id;
  end if;

  return jsonb_build_object('ok', true, 'id', p_id, 'revoked', true, 'already', v_already);
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_absence(p_token text, p_start_date date, p_end_date date, p_reason text, p_target_member_id uuid DEFAULT NULL::uuid, p_target_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor     private.session_actor := private.current_member(p_token);
  v_today     date := private.today_kst();
  v_reason    text := btrim(coalesce(p_reason, ''));
  v_name      text := nullif(btrim(coalesce(p_target_name, '')), '');
  v_target_id uuid := p_target_member_id;
  v_target    private.members;
  v_proxy     boolean := false;
  v_row       public.member_absences;
begin
  if p_start_date is null or p_end_date is null then
    raise exception '시작일과 종료일을 정해 주세요.' using errcode = '22023';
  end if;
  if p_start_date < v_today then
    raise exception '시작일은 오늘(한국 시간)보다 빠를 수 없어요.' using errcode = '22023';
  end if;
  if p_end_date < p_start_date then
    raise exception '종료일은 시작일과 같거나 뒤여야 해요.' using errcode = '22023';
  end if;
  if char_length(v_reason) = 0 or char_length(v_reason) > 60 then
    raise exception '이유는 1~60자로 적어 주세요.' using errcode = '22023';
  end if;

  -- 대상 정하기: 본인 / 가입한 다른 문파원 / 아직 가입하지 않은 문파원의 이름(직접 입력)
  if v_name is not null then
    if v_target_id is not null and v_target_id <> v_actor.member_id then
      raise exception '대상은 문파원 목록에서 고르거나 이름을 직접 적는 것 중 하나만 해 주세요.' using errcode = '22023';
    end if;
    if char_length(v_name) < 2 or char_length(v_name) > 20 then
      raise exception '대신 올릴 문파원의 이름은 2~20자로 적어 주세요.' using errcode = '22023';
    end if;
    v_proxy := true;
    v_target_id := v_actor.member_id;   -- 미가입자: 대상 행이 없으므로 올린 운영진에게 매답니다
  elsif v_target_id is not null and v_target_id <> v_actor.member_id then
    v_proxy := true;
  else
    v_target_id := v_actor.member_id;
  end if;

  -- 남의 자리비움은 운영진만
  if v_proxy and v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '다른 문파원의 자리비움은 운영진(문주·부문주)만 대신 올릴 수 있어요.' using errcode = '42501';
  end if;

  -- 응답에 쓸 대상 정보(닉네임·아바타) — 가입 문파원 대상은 실제로 있는 active 문파원이어야 합니다
  if v_name is null then
    select * into v_target from private.members m where m.id = v_target_id;
    if not found or (v_proxy and v_target.status <> 'active') then
      raise exception '대상 문파원을 찾을 수 없어요.' using errcode = 'P0002';
    end if;
  end if;

  insert into public.member_absences (member_id, start_date, end_date, reason, created_by, target_name)
  values (v_target_id, p_start_date, p_end_date, v_reason, v_actor.member_id, v_name)
  returning * into v_row;

  if v_proxy then
    perform private.log_admin(v_actor.member_id, 'absence.proxy_create', 'absence', v_row.id::text,
                              jsonb_build_object('by_role', v_actor.member_role,
                                                 'target_member', case when v_name is null then v_target_id::text else null end,
                                                 'target_name', v_name));
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'member_id', v_row.member_id,
    'nickname', coalesce(v_row.target_name, v_target.nickname),
    'avatar', case when v_row.target_name is not null then null else v_target.avatar end,
    'target_name', v_row.target_name,
    'is_proxy', v_proxy,
    'proxy_by', case when v_proxy then v_actor.nickname else null end,
    'start_date', v_row.start_date,
    'end_date', v_row.end_date,
    'reason', v_row.reason,
    'created_at', v_row.created_at
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_absence(p_token text, p_absence_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_row   public.member_absences;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '자리비움은 운영진만 지울 수 있어요.' using errcode = '42501';
  end if;

  select * into v_row
    from public.member_absences a
   where a.id = p_absence_id
     and a.deleted_at is null
   for update;

  if not found then
    raise exception '자리비움을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  update public.member_absences
     set deleted_at = now()
   where id = p_absence_id;

  perform private.log_admin(v_actor.member_id, 'absence.delete', 'absence', p_absence_id::text,
                            jsonb_build_object('by_role', v_actor.member_role,
                                               'owner', v_row.member_id::text));

  return jsonb_build_object('id', p_absence_id, 'deleted', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_guest_game_link(p_session text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_session);
  v_link  private.guest_game_links;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '문주·운영진만 체험 링크를 지울 수 있어요.' using errcode = '42501';
  end if;

  select * into v_link
    from private.guest_game_links l
   where l.id = p_id;

  if not found then
    raise exception '체험 링크를 찾지 못했어요. 새로고침한 뒤 다시 시도해 주세요.' using errcode = '22023';
  end if;

  if not v_link.revoked and v_link.expires_at > now() then
    raise exception '아직 열려 있는 링크는 지울 수 없어요. 먼저 만료시켜 주세요.' using errcode = '22023';
  end if;

  delete from private.guest_game_links where id = p_id;

  return jsonb_build_object('ok', true, 'id', p_id, 'deleted', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_guide(p_token text, p_guide_id uuid, p_title text, p_youtube_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_title text := btrim(coalesce(p_title, ''));
  v_url   text := btrim(coalesce(p_youtube_url, ''));
  v_video text;
  v_guide public.guides;
begin
  select * into v_guide
    from public.guides g
   where g.id = p_guide_id
     and g.deleted_at is null
   for update;

  if not found then
    raise exception '공략을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_guide.created_by is distinct from v_actor.member_id
     and v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '내가 올린 공략이나 운영진만 고칠 수 있어요.' using errcode = '42501';
  end if;

  if char_length(v_title) = 0 or char_length(v_title) > 80 then
    raise exception '공략 제목은 1~80자로 적어 주세요.' using errcode = '22023';
  end if;

  if char_length(v_url) = 0 or char_length(v_url) > 300 then
    raise exception '유튜브 주소를 넣어 주세요.' using errcode = '22023';
  end if;

  if v_url ~ '^[A-Za-z0-9_-]{11}$' then
    v_video := v_url;
    v_url := 'https://www.youtube.com/watch?v=' || v_url;
  else
    v_video := substring(v_url from '(?:youtu\.be/|youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/|v/))([A-Za-z0-9_-]{11})');
  end if;

  if v_video is null then
    raise exception '유튜브 주소를 알아보지 못했어요. youtu.be/… 또는 youtube.com/watch?v=… 를 붙여 넣어 주세요.' using errcode = '22023';
  end if;

  update public.guides
     set title = v_title,
         youtube_url = v_url,
         video_id = v_video
   where id = p_guide_id;

  perform private.log_admin(v_actor.member_id, 'guide.update', 'guide', p_guide_id::text,
                            jsonb_build_object('by_role', v_actor.member_role,
                                               'owner', v_guide.created_by::text,
                                               'video_id', v_video));

  return jsonb_build_object(
    'id', p_guide_id,
    'title', v_title,
    'youtube_url', v_url,
    'video_id', v_video
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_album_post_text(p_token text, p_post_id uuid, p_caption text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor   private.session_actor := private.current_member(p_token);
  v_caption text := btrim(coalesce(p_caption, ''));
  v_post    private.album_posts;
  v_title   text;
begin
  if char_length(v_caption) > 300 then
    raise exception '글은 300자까지 쓸 수 있어요.' using errcode = '22023';
  end if;

  select * into v_post
    from private.album_posts p
   where p.id = p_post_id
     and p.deleted_at is null
   for update;

  if not found then
    raise exception '사진을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_post.member_id is distinct from v_actor.member_id
     and v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '내가 올린 사진이나 운영진만 글을 고칠 수 있어요.' using errcode = '42501';
  end if;

  select left(btrim(s), 40) into v_title
    from regexp_split_to_table(v_caption, E'\n') s
   where btrim(s) <> ''
   limit 1;
  v_title := coalesce(v_title, '');

  update private.album_posts
     set caption = v_caption,
         title = v_title
   where id = p_post_id;

  perform private.log_admin(v_actor.member_id, 'album.update_text', 'album_post', p_post_id::text,
                            jsonb_build_object('owner', v_post.member_id::text,
                                               'chars', char_length(v_caption)));

  return jsonb_build_object(
    'id', p_post_id,
    'caption', v_caption,
    'title', v_title,
    'ok', true
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_dosul_builds(p_token text, p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor  private.session_actor := private.current_member(p_token);
  v_limit  integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  v_result jsonb;
begin
  select coalesce(jsonb_agg(s.item order by s.created_at desc, s.title), '[]'::jsonb)
    into v_result
    from (
      select b.created_at,
             b.title,
             jsonb_build_object(
               'id', b.id,
               'title', b.title,
               'memo', b.memo,
               'slots', b.slots,
               'config', b.config,
               'idle_pct', b.idle_pct,
               'dps', b.dps,
               'member_id', m.id,
               'nickname', m.nickname,
               'avatar', m.avatar,
               'role', m.member_role,
               'mine', (b.member_id = v_actor.member_id),
               'can_delete', (b.member_id = v_actor.member_id
                              or v_actor.member_role in ('admin', 'officer', 'ai_admin')),
               'created_at', b.created_at
             ) as item
        from private.dosul_builds b
        join private.members m on m.id = b.member_id
       where m.status = 'active'
       order by b.created_at desc
       limit v_limit
    ) s;

  return coalesce(v_result, '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_dosul_build(p_token text, p_build_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_build private.dosul_builds;
begin
  select * into v_build
    from private.dosul_builds b
   where b.id = p_build_id
   for update;

  if not found then
    raise exception '조합을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_build.member_id is distinct from v_actor.member_id
     and v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '내가 올린 조합이나 운영진만 지울 수 있어요.' using errcode = '42501';
  end if;

  delete from private.dosul_builds where id = p_build_id;

  perform private.log_admin(v_actor.member_id, 'dosul.delete', 'dosul_build', p_build_id::text,
                            jsonb_build_object('by_role', v_actor.member_role,
                                               'owner', v_build.member_id::text,
                                               'title', v_build.title));

  return jsonb_build_object('id', p_build_id, 'deleted', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_guest_game_links(p_session text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor  private.session_actor := private.current_member(p_session);
  v_limit  integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_result jsonb;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '문주·운영진만 체험 링크를 볼 수 있어요.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(g.item order by g.created_at desc), '[]'::jsonb)
    into v_result
    from (
      select jsonb_build_object(
               'id', l.id,
               'token', l.token,
               'game', l.game,
               'expires_at', l.expires_at,
               'created_at', l.created_at,
               'revoked', l.revoked,
               'active', (not l.revoked and l.expires_at > now()),
               'remaining_seconds',
                 case when not l.revoked and l.expires_at > now()
                      then ceil(extract(epoch from (l.expires_at - now())))::integer
                      else 0 end
             ) as item,
             l.created_at
        from private.guest_game_links l
       order by l.created_at desc
       limit v_limit
    ) g;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_guest_game_link(p_session text, p_game text, p_minutes integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor   private.session_actor := private.current_member(p_session);
  v_game    text := lower(btrim(coalesce(p_game, '')));
  v_minutes integer := coalesce(p_minutes, 0);
  v_link    private.guest_game_links;
  v_token   text;
  v_try     integer := 0;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '문주·운영진만 체험 링크를 만들 수 있어요.' using errcode = '42501';
  end if;

  if v_game not in ('all', 'gyeongdan', 'sinsupang', 'sinsumoa', 'survival') then
    raise exception '게임을 골라 주세요. (all · gyeongdan · sinsupang · sinsumoa · survival)' using errcode = '22023';
  end if;

  if v_minutes < 1 or v_minutes > 10080 then
    raise exception '기간은 1분에서 10080분(7일) 사이로 정해 주세요.' using errcode = '22023';
  end if;

  loop
    v_try := v_try + 1;
    v_token := private.guest_link_token();
    begin
      insert into private.guest_game_links (token, game, expires_at, created_by, created_at)
      values (v_token, v_game, now() + make_interval(mins => v_minutes), v_actor.member_id,
              clock_timestamp())
      returning * into v_link;
      exit;
    exception when unique_violation then
      if v_try >= 5 then
        raise exception '체험 링크 주소를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.' using errcode = '22023';
      end if;
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'id', v_link.id,
    'token', v_link.token,
    'game', v_link.game,
    'expires_at', v_link.expires_at,
    'minutes', v_minutes
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_weekly_report_list(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('week_start', w.week_start, 'week_end', w.week_start + 6, 'updated_at', w.updated_at) order by w.week_start desc)
                     from private.weekly_reports w), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_weekly_report_get(p_token text, p_week date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token); v_w date; v_data jsonb;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  select w.week_start, w.data into v_w, v_data from private.weekly_reports w
   where (p_week is null or w.week_start = p_week) order by w.week_start desc limit 1;
  if v_w is null then return null; end if;
  return jsonb_build_object('week_start', v_w, 'week_end', v_w + 6, 'data', v_data);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_rename_member(p_token text, p_member_id uuid, p_new_nickname text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor   private.session_actor := private.current_member(p_token);
  v_new     text := btrim(coalesce(p_new_nickname, ''));
  v_target  private.members;
  v_hof     integer := 0;
  v_abs     integer := 0;
  v_cids    bigint[] := '{}';
  v_con     integer := 0;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;

  if v_new !~ '^([가-힣a-zA-Z]|[가-힣a-zA-Z0-9_]{2,10})$' then
    raise exception '닉네임은 한글·영문·숫자 1~10자(숫자·_는 2자부터)로 정해주세요.' using errcode = '22023';
  end if;

  select * into v_target from private.members m where m.id = p_member_id for update;
  if not found then
    raise exception '대상 문파원을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_target.member_role = 'admin' and v_actor.member_role <> 'admin' then
    raise exception '문주 이름은 문주만 바꿀 수 있어요.' using errcode = '42501';
  end if;

  if v_target.nickname = v_new then
    raise exception '지금 닉네임과 같아요.' using errcode = '22023';
  end if;

  if exists (select 1 from private.members m
             where m.nickname_key = lower(v_new) and m.id <> p_member_id) then
    raise exception '이미 쓰고 있는 닉네임이에요.' using errcode = '23505';
  end if;

  update private.members set nickname = v_new where id = p_member_id;

  update private.hall_of_fame_entries
     set nickname = v_new
   where member_id = p_member_id and nickname = v_target.nickname;
  get diagnostics v_hof = row_count;

  update public.member_absences
     set target_name = v_new
   where member_id = p_member_id and target_name = v_target.nickname;
  get diagnostics v_abs = row_count;

  -- v3: 컨텐츠 기록(content_run_entries)은 회원 id가 없어 이름이 옛 이름과 정확히 같은 행만 바꾸고, 바뀐 행 id를 감사 기록에 남김(되돌릴 때 정확히 그 행만 복원).
  with u as (
    update private.content_run_entries
       set nickname = v_new
     where nickname = v_target.nickname
    returning id)
  select coalesce(array_agg(id), '{}'), count(*) into v_cids, v_con from u;

  perform private.log_admin(v_actor.member_id, 'member.rename', 'member', p_member_id::text,
                            jsonb_build_object('old', v_target.nickname, 'new', v_new,
                                               'hall_of_fame_rows', v_hof, 'absence_rows', v_abs,
                                               'content_rows', v_con, 'content_ids', to_jsonb(v_cids)));

  return jsonb_build_object('id', p_member_id, 'old', v_target.nickname, 'nickname', v_new,
                            'hall_of_fame_rows', v_hof, 'absence_rows', v_abs, 'content_rows', v_con);
exception
  when unique_violation then
    raise exception '이미 쓰고 있는 닉네임이에요.' using errcode = '23505';
end;
$function$;

CREATE OR REPLACE FUNCTION public.pinball_state(p_token text, p_event_id uuid, p_since_seq integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_ev private.pinball_events;
  v_set private.pinball_settings;
  v_is_staff boolean;
  v_steps jsonb;
  v_prizes jsonb;
  v_entries jsonb;
  v_entered boolean;
  v_myballs jsonb;
begin
  v_is_staff := v_actor.member_role in ('admin','officer','ai_admin');
  select * into v_set from private.pinball_settings where id = 1;
  if not v_is_staff and not coalesce(v_set.member_access, false) then
    raise exception '지금은 운영진만 볼 수 있는 화면이에요.' using errcode = '42501';
  end if;

  select * into v_ev from private.pinball_events where id = p_event_id;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'draft' and not v_is_staff then
    raise exception '아직 공개되지 않은 이벤트예요.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'seq', s.seq, 'kind', s.kind, 'prize_id', s.prize_id,
           'member_key', md5(s.member_id::text || p_event_id::text), 'nickname', m.nickname,
           'prize', p.label, 'item_id', p.item_id,
           'payload', s.payload, 'created_at', s.created_at
         ) order by s.seq), '[]'::jsonb)
    into v_steps
    from private.pinball_steps s
    left join private.members m on m.id = s.member_id
    left join private.pinball_prizes p on p.id = s.prize_id
   where s.event_id = p_event_id and s.seq > coalesce(p_since_seq, 0);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'position', p.position, 'label', p.label,
           'item_id', p.item_id, 'point_value', p.point_value,
           'kind', p.kind, 'qty', p.qty, 'note', p.note,
           'handed_over_at', p.handed_over_at,
           'handed_over_by', (select m3.nickname from private.members m3 where m3.id = p.handed_over_by),
           'status', p.status, 'rank', p.position,
           'awarded_nickname', (select m2.nickname from private.members m2 where m2.id = p.awarded_member_id),
           'payout_status', p.payout_status
         ) order by p.position), '[]'::jsonb)
    into v_prizes
    from private.pinball_prizes p
   where p.event_id = p_event_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'entry_id', n.id, 'member_key', md5(n.member_id::text || p_event_id::text), 'nickname', m.nickname,
           'ball', n.ticket_id, 'status', n.status, 'rank', n.rank, 'drop_seq', n.drop_seq,
           'no', coalesce(n.no, (select n2.no from private.pinball_member_no n2 where n2.member_id = n.member_id)),
           'mine', (n.member_id = v_actor.member_id)
         ) order by n.entered_at, n.id), '[]'::jsonb)
    into v_entries
    from private.pinball_entries n
    join private.members m on m.id = n.member_id
   where n.event_id = p_event_id;

  select exists(select 1 from private.pinball_entries e
                 where e.event_id = p_event_id and e.member_id = v_actor.member_id)
    into v_entered;

  select jsonb_build_object(
           'unused', (select count(*) from private.pinball_tickets t
                       where t.member_id = v_actor.member_id and t.status = 'unused'),
           'in_event', (select count(*) from private.pinball_entries e
                         where e.event_id = p_event_id and e.member_id = v_actor.member_id),
           'max', coalesce(v_set.ball_max, 3), 'price', coalesce(v_set.ball_price, 3000),
           'balance', (select point_balance from private.members where id = v_actor.member_id)
         ) into v_myballs;

  return jsonb_build_object(
    'id', v_ev.id, 'title', v_ev.title, 'note', v_ev.note, 'status', v_ev.status,
    'live_mode', v_ev.live_mode, 'stream_url', v_ev.stream_url, 'replay_url', v_ev.replay_url,
    'seed_hash', v_ev.seed_hash,
    'seed', case when v_ev.status = 'closed' then v_ev.seed else null end,
    'step_seq', v_ev.step_seq,
    'started_at', v_ev.started_at, 'closed_at', v_ev.closed_at,
    'prize_count', jsonb_array_length(v_prizes),
    'prizes', v_prizes,
    'entries', v_entries,
    'steps', v_steps,
    'my_balls', v_myballs,
    'payout_enabled', coalesce(v_set.payout_enabled, false),
    'me_entered', v_entered,
    'my_no', (select n3.no from private.pinball_member_no n3 where n3.member_id = v_actor.member_id),
    'is_staff', v_is_staff
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_list_renames(p_token text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor  private.session_actor := private.current_member(p_token);
  v_limit  integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_result jsonb;
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(s.a order by s.created_at desc), '[]'::jsonb)
    into v_result
    from (
      select jsonb_build_object(
               'id', au.id,
               'actor', m.nickname,
               'target_id', au.target_id,
               'old', au.detail ->> 'old',
               'new', au.detail ->> 'new',
               'created_at', au.created_at
             ) as a,
             au.created_at
        from private.admin_audit au
        left join private.members m on m.id = au.actor_id
       where au.action = 'member.rename'
       order by au.created_at desc
       limit v_limit
    ) s;
  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_event_lottery_grant(p_token text, p_member uuid, p_title text, p_kind text, p_request text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token); v_id uuid; v_n int; v_old private.event_lotteries;
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('big','small') then raise exception '복권 종류는 큰 복권/작은 복권 중 하나예요.' using errcode = 'P0001'; end if;
  if p_request is null or char_length(p_request) < 8 then raise exception '요청 키가 필요해요.' using errcode = 'P0001'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 30 then
    raise exception '이벤트 이름은 1~30자예요.' using errcode = 'P0001'; end if;
  select * into v_old from private.event_lotteries where request_id = p_request;
  if found then
    return jsonb_build_object('status','already','id',v_old.id,
      'tickets',(select count(*) from private.event_lottery_tickets where lottery_id = v_old.id));
  end if;
  if p_member is not null and not exists (select 1 from private.members where id = p_member and status = 'active' and member_role <> 'ai_admin') then
    raise exception '지급할 수 없는 회원이에요.' using errcode = 'P0001'; end if;
  begin
    insert into private.event_lotteries(title, kind, min_p, max_p, expires_at, scope, target_id, request_id, created_by)
      values (btrim(p_title), p_kind, case when p_kind = 'small' then 500 else 5000 end, case when p_kind = 'small' then 3000 else 30000 end, now() + interval '7 days', case when p_member is null then 'all' else 'one' end, p_member, p_request, v_actor.member_id) returning id into v_id;
  exception when unique_violation then
    raise exception '같은 이름의 이벤트를 오늘 이미 지급했어요.' using errcode = 'P0001';
  end;
  insert into private.event_lottery_tickets(lottery_id, member_id)
    select v_id, m.id from private.members m where m.status = 'active' and m.member_role <> 'ai_admin' and (p_member is null or m.id = p_member) on conflict do nothing;
  get diagnostics v_n = row_count;
  perform private.log_admin(v_actor.member_id, 'event_lottery.grant', 'event_lottery', v_id::text,
                            jsonb_build_object('title', btrim(p_title), 'kind', p_kind, 'expires_days', 7, 'scope', case when p_member is null then 'all' else 'one' end, 'target', p_member, 'tickets', v_n, 'min', case when p_kind = 'small' then 500 else 5000 end, 'max', case when p_kind = 'small' then 3000 else 30000 end));
  return jsonb_build_object('status','ok','id',v_id,'tickets',v_n,'expires_at',(select expires_at from private.event_lotteries where id = v_id));
end $function$;

CREATE OR REPLACE FUNCTION public.admin_event_lottery_list(p_token text, p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select l.id, l.title, l.created_at, l.kind, l.expires_at, l.scope, (select mm.nickname from private.members mm where mm.id = l.target_id) as target_nick,
           count(t.id) as tickets, count(t.drawn_at) as drawn,
           count(t.id) filter (where t.drawn_at is null and l.expires_at <= now()) as expired_unopened,
           count(t.id) filter (where t.drawn_at is null and l.expires_at > now()) as open_unopened, coalesce(sum(t.prize),0) as paid
      from private.event_lotteries l left join private.event_lottery_tickets t on t.lottery_id = l.id
     group by l.id order by l.created_at desc limit greatest(1, least(coalesce(p_limit,10), 50))) x);
end $function$;

CREATE OR REPLACE FUNCTION private.reset_member_pin(p_actor_id uuid, p_target_id uuid, p_via text DEFAULT 'app'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t private.members;
  v_h text;
begin
  select * into v_t from private.members m where m.id = p_target_id for update;
  if not found then raise exception '대상 문파원을 찾을 수 없어요.' using errcode = 'P0002'; end if;
  if v_t.status <> 'active' then raise exception '활동 중인 문파원만 초기화할 수 있어요.' using errcode = '22023'; end if;
  if v_t.member_role not in ('member','officer') then raise exception '이 계정은 초기화할 수 없어요.' using errcode = '42501'; end if;
  select c.default_hash into v_h from private.pin_reset_config c where c.id = 1;
  if v_h is null then raise exception '초기화 설정이 아직 없어요.' using errcode = '55000'; end if;
  update private.members
     set pin_hash = v_h, must_change_pin = true, pin_reset_at = now(), failed_login_count = 0, locked_until = null
   where id = p_target_id;
  update private.member_sessions
     set revoked_at = now(), revoked_reason = 'pin_reset'
   where member_id = p_target_id and revoked_at is null;
  perform private.log_admin(p_actor_id, 'pin_reset', 'member', p_target_id::text,
    jsonb_build_object('via', coalesce(p_via,'app'), 'at', now()));
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_public_list(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_staff boolean := v_actor.member_role in ('admin','officer','ai_admin');
  v_set private.pinball_settings;
  v_out jsonb;
  v_open boolean;
begin
  select * into v_set from private.pinball_settings where id = 1;
  v_open := coalesce(v_set.member_access, false);

  if not v_staff and not v_open then
    return jsonb_build_object(
      'events', '[]'::jsonb,
      'is_staff', false,
      'member_access', false,
      'payout_enabled', coalesce(v_set.payout_enabled, false),
      'ball_price', coalesce(v_set.ball_price, 3000),
      'ball_max', coalesce(v_set.ball_max, 3),
      'my_balls', 0);
  end if;

  select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
    into v_out
    from (
      select e.created_at,
             jsonb_build_object(
               'id', e.id, 'title', e.title, 'status', e.status,
               'created_at', e.created_at, 'started_at', e.started_at, 'closed_at', e.closed_at,
               'prize_total', (select count(*) from private.pinball_prizes p where p.event_id = e.id),
               'prize_drawn', (select count(*) from private.pinball_prizes p
                                where p.event_id = e.id and p.status = 'drawn'),
               'participants', (select count(*) from private.pinball_entries n where n.event_id = e.id),
               'step_seq', e.step_seq,
               'me_entered', exists(select 1 from private.pinball_entries n
                                     where n.event_id = e.id and n.member_id = v_actor.member_id)
             ) as row_json
        from private.pinball_events e
       where e.status <> 'draft' or v_staff
    ) t;
  return jsonb_build_object('events', v_out,
    'is_staff', v_staff,
    'member_access', v_open,
    'payout_enabled', coalesce(v_set.payout_enabled, false),
    'ball_price', coalesce(v_set.ball_price, 3000),
    'ball_max', coalesce(v_set.ball_max, 3),
    'my_balls', (select count(*) from private.pinball_tickets t
                  where t.member_id = v_actor.member_id and t.status = 'unused'));
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_my_balls(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set   private.pinball_settings;
  v_unused integer;
  v_bought integer;
  v_free   integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if v_actor.member_role not in ('admin','officer','ai_admin')
     and not coalesce(v_set.member_access, false) then
    raise exception '지금은 운영진만 볼 수 있는 화면이에요.' using errcode = '42501';
  end if;
  select count(*) filter (where status = 'unused'),
         count(*) filter (where status = 'unused' and source = 'purchase'),
         count(*) filter (where status = 'unused' and source <> 'purchase')
    into v_unused, v_bought, v_free
    from private.pinball_tickets where member_id = v_actor.member_id;
  return jsonb_build_object(
    'unused', coalesce(v_unused,0), 'bought', coalesce(v_bought,0), 'free', coalesce(v_free,0),
    'max', coalesce(v_set.ball_max,3), 'price', coalesce(v_set.ball_price,3000),
    'balance', (select point_balance from private.members where id = v_actor.member_id)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_ball_buy(p_token text, p_count integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set   private.pinball_settings;
  v_cnt   integer := coalesce(p_count, 1);
  v_have  integer;
  v_price integer;
  v_total integer;
  v_bal   integer;
  i       integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if v_actor.member_role not in ('admin','officer','ai_admin')
     and not coalesce(v_set.member_access, false) then
    raise exception '지금은 볼을 살 수 없어요.' using errcode = '42501';
  end if;
  if v_cnt < 1 or v_cnt > 10 then
    raise exception '볼은 1개부터 살 수 있어요.' using errcode = '22023';
  end if;
  v_price := coalesce(v_set.ball_price, 3000);
  select count(*) into v_have from private.pinball_tickets
   where member_id = v_actor.member_id and status = 'unused' and source = 'purchase';
  if v_have + v_cnt > coalesce(v_set.ball_max, 3) then
    raise exception '볼은 최대 %개까지 살 수 있어요.', coalesce(v_set.ball_max, 3) using errcode = '22023';
  end if;
  v_total := v_price * v_cnt;

  update private.members set point_balance = point_balance - v_total
   where id = v_actor.member_id and point_balance >= v_total
  returning point_balance into v_bal;
  if v_bal is null then
    raise exception '포인트가 부족해요. (볼 %개 %sP)', v_cnt, v_total using errcode = '22023';
  end if;

  insert into private.point_ledger (member_id, delta, reason, ref)
  values (v_actor.member_id, -v_total, 'pinball_ball', 'buy:' || v_cnt);

  for i in 1..v_cnt loop
    insert into private.pinball_tickets (member_id, source, source_ref, price_paid, bought_at)
    values (v_actor.member_id, 'purchase', gen_random_uuid()::text, v_price, now());
  end loop;

  return jsonb_build_object('ok', true, 'bought', v_cnt, 'price', v_price,
                            'total', v_total, 'balance', v_bal);
end $function$;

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

CREATE OR REPLACE FUNCTION public.pinball_recording(p_token text, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
