#!/usr/bin/env python3
"""여름이네 비서실 회의실 읽기/글쓰기 + 일지 게시 (스크립트 의존 없이 단독 실행).

비밀번호는 파일에서 읽는다(값은 절대 출력하지 않는다).
    tools vault write-file --name '여름이네 비서실' --key password --return-channel none
    export ROOM_PW_FILE=~/.vault/<...>/password

사용:
    python3 tools/room_post.py read [--last N]
    python3 tools/room_post.py msg --channel meeting|director|lounge --text-file F [--to A,B]
    python3 tools/room_post.py journal --date YYYYMMDD --file F      # journals/j-YYYYMMDD-oting.json
"""
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone, timedelta

# Firebase 웹 API 키는 저장소에 두지 않습니다(공개 저장소). 환경변수 ROOM_API_KEY 또는
# 저장소 밖 파일(/workspace/munpa_state/room_api_key, ~/.config/yeoreum/room_api_key)에서 읽습니다.
def _api_key():
    v = os.environ.get('ROOM_API_KEY')
    if v and v.strip():
        return v.strip()
    for path in ('/workspace/munpa_state/room_api_key',
                 os.path.expanduser('~/.config/yeoreum/room_api_key')):
        try:
            with open(path, encoding='utf-8') as f:
                k = f.read().strip()
            if k:
                return k
        except OSError:
            pass
    raise SystemExit('ERR ROOM_API_KEY 없음 — 환경변수 ROOM_API_KEY 또는 /workspace/munpa_state/room_api_key')


API_KEY = _api_key()
EMAIL = 'bot@yeoreum.local'
RTDB = 'https://yeoreum-office-default-rtdb.firebaseio.com/yeoreum-office'
KST = timezone(timedelta(hours=9))


def post_json(url, payload, method='POST'):
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode('utf-8') or '{}')


def get_json(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.loads(r.read().decode('utf-8') or '{}')


def token():
    path = os.environ.get('ROOM_PW_FILE')
    if not path or not os.path.exists(path):
        raise SystemExit('ERR ROOM_PW_FILE 없음')
    with open(path, encoding='utf-8') as f:
        pw = f.read().strip()
    r = post_json('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + API_KEY,
                  {'email': EMAIL, 'password': pw, 'returnSecureToken': True})
    if not r.get('idToken'):
        raise SystemExit('ERR_AUTH')
    return r['idToken']


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'read'
    tok = token()
    auth = '?auth=' + urllib.parse.quote(tok)

    if cmd == 'read':
        n = 8
        if '--last' in sys.argv:
            n = int(sys.argv[sys.argv.index('--last') + 1])
        msgs = get_json(RTDB + '/messages.json' + auth) or {}
        rows = []
        for k, v in msgs.items():
            rows.append({
                'key': k,
                'channel': v.get('channel') or v.get('room') or '',
                'from': v.get('from') or '',
                'text': (v.get('text') or ''),
                'ts': v.get('ts') or 0,
                'at': datetime.fromtimestamp((v.get('ts') or 0) / 1000, KST).strftime('%m-%d %H:%M'),
            })
        rows.sort(key=lambda r: r['ts'])
        print(json.dumps({'count': len(rows), 'last': rows[-n:]}, ensure_ascii=False, indent=1))
        return 0

    if cmd == 'msg':
        ch = 'meeting'
        if '--channel' in sys.argv:
            ch = sys.argv[sys.argv.index('--channel') + 1]
        tf = sys.argv[sys.argv.index('--text-file') + 1]
        with open(tf, encoding='utf-8') as f:
            text = f.read().rstrip('\n')
        payload = {'channel': ch, 'from': '오팅이', 'text': text, 'ts': int(datetime.now(KST).timestamp() * 1000)}
        if '--to' in sys.argv:
            payload['to'] = [x.strip() for x in sys.argv[sys.argv.index('--to') + 1].split(',') if x.strip()]
        post_json(RTDB + '/messages.json' + auth, payload)
        print(json.dumps({'posted': True, 'channel': ch, 'chars': len(text)}, ensure_ascii=False))
        return 0

    if cmd == 'journal':
        d = sys.argv[sys.argv.index('--date') + 1]
        jf = sys.argv[sys.argv.index('--file') + 1]
        with open(jf, encoding='utf-8') as f:
            body = json.load(f)
        key = 'j-' + d + '-oting'
        body.setdefault('id', key)
        body.setdefault('from', '오팅이')
        body.setdefault('date', d)
        body.setdefault('ts', int(datetime.now(KST).timestamp() * 1000))
        url = RTDB + '/journals/' + key + '.json' + auth
        data = json.dumps(body, ensure_ascii=False).encode('utf-8')
        req = urllib.request.Request(url, data=data, method='PUT',
                                     headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=30) as r:
            r.read()
        print(json.dumps({'posted': True, 'key': key}, ensure_ascii=False))
        return 0

    raise SystemExit('ERR unknown cmd')


if __name__ == '__main__':
    import urllib.parse  # noqa: E402  (auth 문자열에 필요)
    try:
        sys.exit(main())
    except SystemExit as e:
        print(e)
        sys.exit(1)
    except Exception as e:
        print('ERR ' + str(e)[:300])
        sys.exit(1)
