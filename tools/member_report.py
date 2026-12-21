#!/usr/bin/env python3
"""문파원 변동 아침 보고 (읽기 전용).

사용:
    PGPASSWORD="$(cat ~/.vault/<supabase>/password)" python3 tools/member_report.py [--since ISO]

동작:
  - private.members 를 읽어 활동 중 사람 수 / AI관리자 수를 센다.
  - state/member_snapshot.json 과 비교해 변동(새 가입·상태 변경·닉네임 변경)만 뽑는다.
  - 스냅샷이 없으면 joined_at / status_changed_at 시각으로 최근 변동을 계산한다.
  - 스냅샷을 갱신한다.
  - 누적 탈퇴/강퇴 수와 전체 가입 총수는 출력하지 않는다(지시).

이 스크립트는 어떤 것도 쓰지 않는다(DB 쓰기 없음).
"""
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone

HOST = 'aws-1-ap-northeast-1.pooler.supabase.com'
PORT = '5432'
USER = 'postgres.cwkyvpummgwelylcaayy'
DB = 'postgres'

BASE = os.path.dirname(os.path.abspath(__file__))
# 스냅샷은 저장소 밖(재빌드에도 남는 /workspace)에 둡니다.
# 저장소 안에 두면 (1) git 이 옛 사본으로 되돌려 변동이 중복되고 (2) Pages 로 공개 배포됩니다.
STATE = os.environ.get('MEMBER_SNAPSHOT') or '/workspace/munpa_state/member_snapshot.json'
KST = timezone(timedelta(hours=9))

HUMAN_ROLES = ('member', 'officer', 'admin')
ACTIVE = 'active'


def psql(sql):
    cmd = ['psql', '-X', '-w', '-h', HOST, '-p', PORT, '-U', USER, '-d', DB, '-At', '-F', '\t', '-c', sql]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[:500])
    rows = []
    for line in out.stdout.splitlines():
        if not line.strip():
            continue
        rows.append(line.split('\t'))
    return rows


def fetch():
    rows = psql(
        "select id::text, nickname, status, member_role, "
        "coalesce(to_char(joined_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI'),''), "
        "coalesce(to_char(status_changed_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI'),'') "
        "from private.members order by nickname"
    )
    members = {}
    for r in rows:
        mid, nick, status, role, joined, changed = (r + [''] * 6)[:6]
        members[mid] = {
            'nickname': nick,
            'status': status,
            'role': role,
            'joined': joined,
            'status_changed': changed,
        }
    return members


def load_state():
    try:
        with open(STATE, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return None


def save_state(members):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    data = {
        'taken_at': datetime.now(KST).strftime('%Y-%m-%d %H:%M'),
        'members': members,
    }
    with open(STATE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)


def main():
    since = None
    if '--since' in sys.argv:
        since = sys.argv[sys.argv.index('--since') + 1]

    members = fetch()
    active_humans = sum(1 for m in members.values() if m['status'] == ACTIVE and m['role'] in HUMAN_ROLES)
    active_ai = sum(1 for m in members.values() if m['status'] == ACTIVE and m['role'] == 'ai_admin')

    lines = [f"활동 중: 사람 {active_humans} + AI관리자 {active_ai}"]

    prev = load_state()
    changes = []

    if prev and isinstance(prev.get('members'), dict):
        old = prev['members']
        for mid, m in members.items():
            o = old.get(mid)
            if o is None:
                if m['status'] == ACTIVE:
                    changes.append(f"새로 가입: {m['nickname']}")
                continue
            if o.get('status') != m['status']:
                if o.get('status') != ACTIVE and m['status'] == ACTIVE:
                    changes.append(f"복구(활동 중으로): {m['nickname']}")
                elif m['status'] == 'kicked':
                    changes.append(f"강퇴: {m['nickname']}")
                elif m['status'] != ACTIVE:
                    changes.append(f"탈퇴({m['status']}): {m['nickname']}")
            elif o.get('nickname') != m['nickname']:
                changes.append(f"닉네임 변경: {o.get('nickname')} → {m['nickname']}")
            elif o.get('role') != m['role'] and m['status'] == ACTIVE:
                changes.append(f"직책 변경: {m['nickname']} {o.get('role')} → {m['role']}")
        for mid, o in old.items():
            if mid not in members and o.get('status') == ACTIVE:
                changes.append(f"명단에서 빠짐: {o.get('nickname')}")
        baseline_note = f"(기준: {prev.get('taken_at','?')} 스냅샷)"
    else:
        # 스냅샷이 없을 때: DB 시각으로 최근 변동을 계산한다.
        since = since or (datetime.now(KST) - timedelta(days=1)).strftime('%Y-%m-%d %H:%M')
        for m in members.values():
            if m['joined'] and m['joined'] >= since and m['status'] == ACTIVE:
                changes.append(f"새로 가입: {m['nickname']} ({m['joined']})")
        baseline_note = f"(기준: {since} 이후 가입/상태 변경 기록. 스냅샷이 없어 닉네임 변경은 비교 못 함)"

    if changes:
        lines.append(f"변동 {len(changes)}건 {baseline_note}")
        lines.extend(changes)
    else:
        lines.append(f"변동 없음 {baseline_note}")

    save_state(members)
    print('\n'.join(lines))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print(f"ERR {e}")
        sys.exit(1)
