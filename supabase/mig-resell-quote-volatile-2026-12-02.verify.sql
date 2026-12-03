-- 적용 전/후 동일하게 실행 (읽기 전용). 기대: 전 = provolatile s, 후 = v. proconfig·prosecdef·ACL·본문 해시는 전후 동일.
begin read only;
select provolatile, prosecdef, proconfig, md5(prosrc) body_md5, proacl from pg_proc where oid='public.myhome_resell_quote(text,text)'::regprocedure;
select count(*) filter(where reason='resale') resale_rows, count(*) total_rows, coalesce(sum(delta),0) sum_delta from private.point_ledger;
select count(*) items from private.user_items;
select count(*) from private.members where point_balance<0;
rollback;
