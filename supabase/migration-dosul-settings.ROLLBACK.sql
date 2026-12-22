-- 되돌리기: 계산기 「내 스펙·도술 설정」 계정 자동 저장 (v866)
-- 주의: 저장된 문파원 설정(private.dosul_settings)도 함께 지워집니다.
begin;
drop function if exists public.dosul_settings_set(text, jsonb);
drop function if exists public.dosul_settings_get(text);
drop table if exists private.dosul_settings;
commit;
