#!/usr/bin/env python3
"""핀볼 기록 보관 (백업 전용). 지우지 않는다.

사용:
    PGPASSWORD="$(cat ~/.vault/<supabase>/password)" python3 tools/pinball_retention.py backup
    PGPASSWORD=... python3 tools/pinball_retention.py commit        # PB_SCHEDULED=1 이면 거부

규칙(준형 님 12/15 지시):
  - 예약 실행은 백업만 한다. 어떤 경우에도 프레임·기록을 지우지 않는다.
  - PB_SCHEDULED=1 로 실행하면 commit 은 무조건 거부한다.
  - 후보 = 실제 이벤트(is_real) 중 마감(closed)된 것, 최근 5판은 앱에 남기고 그 이전 판만 백업 대상.
  - 백업 파일은 state/pinball_exports/ 에 JSON 으로 쓰고 sha256 을 출력한다.
  - 드라이브 업로드와 검증은 이 스크립트가 하지 않는다(에이전트가 tools 로 수행).

출력(마지막 줄): JSON {candidates, exported:[{event_id,title,path,sha256,bytes}], deleted:0}
"""
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone, timedelta

HOST = 'aws-1-ap-northeast-1.pooler.supabase.com'
PORT = '5432'
USER = 'postgres.cwkyvpummgwelylcaayy'
DB = 'postgres'

BASE = os.path.dirname(os.path.abspath(__file__))
OUTDIR = os.path.join(BASE, 'state', 'pinball_exports')
KST = timezone(timedelta(hours=9))
KEEP_RECENT = 5


def psql_json(sql):
    cmd = ['psql', '-X', '-w', '-h', HOST, '-p', PORT, '-U', USER, '-d', DB, '-At', '-c',
           "select coalesce(json_agg(t), '[]'::json) from (" + sql + ") t"]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[:500])
    return json.loads(out.stdout.strip() or '[]')


def candidates():
    """마감된 실제 이벤트 중 최근 KEEP_RECENT 판을 넘긴 것."""
    return psql_json(
        "select id::text, title, coalesce(to_char(closed_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI'),'') as closed_at "
        "from private.pinball_events where is_real and status = 'closed' "
        "order by closed_at desc nulls last offset " + str(KEEP_RECENT)
    )


def export_event(ev):
    eid = ev['id']
    event = psql_json("select * from private.pinball_events where id = '" + eid + "'::uuid")
    entries = psql_json("select * from private.pinball_entries where event_id = '" + eid + "'::uuid")
    frames = psql_json("select chunk, t_ms, frames from private.pinball_frames where event_id = '" + eid + "'::uuid' order by chunk")
    payload = {
        'exported_at': datetime.now(KST).isoformat(timespec='seconds'),
        'event': event[0] if event else None,
        'entries': entries,
        'frames': frames,
    }
    os.makedirs(OUTDIR, exist_ok=True)
    path = os.path.join(OUTDIR, 'pinball-' + eid + '.json')
    raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    with open(path, 'wb') as f:
        f.write(raw)
    return {
        'event_id': eid,
        'title': ev.get('title') or '',
        'path': path,
        'sha256': hashlib.sha256(raw).hexdigest(),
        'bytes': len(raw),
    }


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'backup'
    scheduled = os.environ.get('PB_SCHEDULED') == '1'

    if mode == 'commit':
        if scheduled:
            print(json.dumps({'error': 'PB_SCHEDULED=1 에서는 commit 을 하지 않습니다(백업 전용).', 'deleted': 0}, ensure_ascii=False))
            return 1
        print(json.dumps({'error': 'commit 은 이 스크립트에서 지원하지 않습니다. 삭제는 준형 님 승인 없이 하지 않습니다.', 'deleted': 0}, ensure_ascii=False))
        return 1

    if mode != 'backup':
        print(json.dumps({'error': 'unknown mode: ' + mode}, ensure_ascii=False))
        return 1

    cands = candidates()
    exported = [export_event(ev) for ev in cands]
    print(json.dumps({'candidates': len(cands), 'exported': exported, 'deleted': 0}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as e:
        print(json.dumps({'error': str(e)[:300], 'deleted': 0}, ensure_ascii=False))
        sys.exit(1)
