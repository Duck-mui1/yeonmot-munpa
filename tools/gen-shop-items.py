#!/usr/bin/env python3
"""상점 아이템 정적 목록(js/shop-items-data.js)을 shop_items 표에서 다시 만듭니다.

  python3 tools/gen-shop-items.py

아이템을 추가·수정·가격 변경했다면 이 스크립트를 돌리고 앱을 배포해야 화면에 반영됩니다.
(서버만 고치면 배포 전까지 옛 목록이 보입니다 — 혜민님 확인 2026-12-17)
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'js', 'shop-items-data.js')
SQL = ("select coalesce(json_agg(t), '[]'::json) from ("
       "select id,name,category,price,rarity,is_limited,sale_start,sale_end,active,asset_path "
       "from public.shop_items order by price asc, id asc) t;")


def main():
    dsn = os.environ.get('YM_DB_DSN')
    pw = os.environ.get('PGPASSWORD')
    if not dsn or not pw:
        sys.exit('YM_DB_DSN 과 PGPASSWORD 환경변수가 필요합니다.')
    out = subprocess.run(['psql', dsn, '-t', '-A', '-c', SQL],
                         capture_output=True, text=True, env=dict(os.environ))
    if out.returncode != 0:
        sys.exit('psql 오류: ' + out.stderr.strip()[:300])
    rows = json.loads(out.stdout.strip() or '[]')
    body = json.dumps(rows, ensure_ascii=False, separators=(',', ':'))
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('/* 상점 아이템 정적 목록 — tools/gen-shop-items.py 로 shop_items 표에서 만듭니다.\n'
                '   아이템을 추가·수정·가격 변경하면 이 파일을 다시 만들고 앱을 배포해야 화면에 반영됩니다.\n'
                '   생성 %s · %d개 */\n' % ('2026-12-17', len(rows)))
        f.write('window.YM_SHOP_ITEMS = ' + body + ';\n')
    print('wrote', OUT, len(rows), 'items', len(body), 'bytes')


if __name__ == '__main__':
    main()
