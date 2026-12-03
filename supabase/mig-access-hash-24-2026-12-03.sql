-- 중복 가입·접속 확인용 비식별 접속 해시 (준형 22:16 WhatsApp 확인, 오둥이 요청 -P7w0iGjVaBiGp5U4AUH).
-- 실제 IP는 저장하지 않음. 서버 비밀값(DB 안에서 생성, 어디에도 출력하지 않음)을 섞은 HMAC-SHA256 값만 저장.
-- 일반 문파원 접근 불가(private 스키마, 권한 없음). 운영진 화면에는 해시 없이 '겹침 그룹'만 반환. 90일 지난 기록은 로그인 때 정리.
begin;

create table if not exists private.access_secret (
  id integer primary key check (id = 1),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into private.access_secret (id) values (1) on conflict (id) do nothing;
alter table private.access_secret enable row level security;
revoke all on private.access_secret from public, anon, authenticated;

create table if not exists private.member_access (
  member_id uuid not null references private.members(id) on delete cascade,
  access_hash text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  seen_count integer not null default 1,
  primary key (member_id, access_hash)
);
create index if not exists member_access_hash_idx on private.member_access (access_hash);
alter table private.member_access enable row level security;
revoke all on private.member_access from public, anon, authenticated;

create or replace function private.client_access_hash() returns text
 language plpgsql stable security definer set search_path to ''
as $$
declare
  h jsonb; ip text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  ip := nullif(btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1))), '');
  if ip is null or char_length(ip) > 64 then return null; end if;
  return encode(extensions.hmac(convert_to(ip, 'UTF8'), (select s.secret from private.access_secret s where s.id = 1), 'sha256'), 'hex');
end $$;
revoke all on function private.client_access_hash() from public, anon, authenticated;

create or replace function private.record_access(p_member_id uuid) returns void
 language plpgsql security definer set search_path to ''
as $$
declare v_hash text;
begin
  v_hash := private.client_access_hash();
  if v_hash is null then return; end if;
  insert into private.member_access (member_id, access_hash) values (p_member_id, v_hash)
  on conflict (member_id, access_hash) do update
    set last_seen = now(), seen_count = private.member_access.seen_count + 1;
  delete from private.member_access a where a.member_id = p_member_id and a.last_seen < now() - interval '90 days';
exception when others then
  null; -- 기록 실패가 가입·로그인을 막지 않게 함
end $$;
revoke all on function private.record_access(uuid) from public, anon, authenticated;

-- 가입·로그인 모두 issue_session을 거치므로 여기 한 곳에서 기록 (기존 본문 그대로 + 마지막 줄 추가)
create or replace function private.issue_session(p_member_id uuid)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_token text;
  v_hash  text;
begin
  v_token := replace(gen_random_uuid()::text, '-', '')
             || replace(gen_random_uuid()::text, '-', '');
  v_hash := private.token_hash(v_token);

  insert into private.member_sessions (member_id, token_hash)
  values (p_member_id, v_hash);

  -- 만료·폐기된 세션 정리
  delete from private.member_sessions s
   where s.member_id = p_member_id
     and (s.revoked_at is not null or s.expires_at <= now());

  -- 최근 3개만 남기기
  delete from private.member_sessions s
   where s.member_id = p_member_id
     and s.id not in (
       select s2.id from private.member_sessions s2
        where s2.member_id = p_member_id
        order by s2.created_at desc
        limit 3
     );

  perform private.record_access(p_member_id);

  return v_token;
end;
$function$;

create or replace function public.admin_access_overlaps(p_token text) returns jsonb
 language plpgsql stable security definer set search_path to ''
as $$
declare a private.session_actor := private.require_staff(p_token);
begin
  return coalesce((
    select jsonb_agg(g order by g->>'last_seen' desc) from (
      select jsonb_build_object(
        'count', count(*),
        'last_seen', max(x.last_seen),
        'members', jsonb_agg(jsonb_build_object('nickname', x.nickname, 'status', x.status, 'last_seen', x.last_seen) order by x.nickname)
      ) as g
      from (
        select ma.access_hash, m.nickname, m.status, max(ma.last_seen) as last_seen
          from private.member_access ma
          join private.members m on m.id = ma.member_id
         where m.member_role <> 'ai_admin' and m.status = 'active'
         group by ma.access_hash, m.id, m.nickname, m.status
      ) x
      group by x.access_hash
      having count(*) between 2 and 8
    ) q), '[]'::jsonb);
end $$;
revoke all on function public.admin_access_overlaps(text) from public;
grant execute on function public.admin_access_overlaps(text) to anon, authenticated;

commit;
