# -*- coding: utf-8 -*-
"""카탈로그(catalog.txt = catalog.bundle을 JSON으로 푼 것)에서 자산 → 번들 해시를 뽑고,
두 가지 경로로 교차 검증합니다. 2026-12-20 오팅이.
  1) 자산 주소 버킷에서 같은 버킷에 든 32자리 해시 키
  2) 번들 키 목록(m_InternalIds의 {LoadPath}\\<hash>.bundle)에 그 해시가 실제로 있는지
둘 다 맞을 때만 '확정'으로 출력합니다. (한 번만 보고 단정하지 않기 위한 절차)
사용: python3 tools_catalog_bundle.py <catalog.txt> <자산경로 일부>
"""
import sys, json, base64, struct

def load(path):
    j = json.load(open(path))
    kd = base64.b64decode(j['m_KeyDataString'])
    bd = base64.b64decode(j['m_BucketDataString'])
    ed = base64.b64decode(j['m_EntryDataString'])
    n = struct.unpack_from('<i', kd, 0)[0]
    i = 4; keys = {}
    for _ in range(n):
        ln = struct.unpack_from('<i', kd, i + 1)[0]
        keys[i] = kd[i + 5:i + 5 + ln].decode('utf-8', 'ignore')
        i += 5 + ln
    nb = struct.unpack_from('<i', bd, 0)[0]; buckets = []; i = 4
    for _ in range(nb):
        ko = struct.unpack_from('<i', bd, i)[0]; i += 4
        ec = struct.unpack_from('<i', bd, i)[0]; i += 4
        buckets.append((ko, list(struct.unpack_from('<%di' % ec, bd, i)) if ec > 0 else []))
        i += 4 * ec
    ents = [struct.unpack_from('<7i', ed, k) for k in range(0, len(ed) - 27, 28)]
    ids = j['m_InternalIds']
    return keys, buckets, ents, ids

def is_hash(s):
    return len(s) == 32 and all(c in '0123456789abcdef' for c in s)

def bundles_for(keys, buckets, ents, ids, needle):
    """자산 경로 일부(needle) → 후보 번들 해시 집합 (경로 1)"""
    tid = [k for k, v in enumerate(ids) if needle in v]
    if not tid:
        return set(), []
    tidset = set(tid)
    eis = [ei for ei, e in enumerate(ents) if e[1] in tidset]
    out = set()
    for ko, lst in buckets:
        if not any(e in lst for e in eis):
            continue
        k = keys.get(ko, '')
        if is_hash(k):
            out.add(k)
        elif k.endswith('.bundle'):
            out.add(k.replace('\\', '/').split('/')[-1].replace('.bundle', ''))
    return out, [ids[t] for t in tid]

def known_bundle_keys(keys, ids):
    """m_InternalIds에 실제로 적힌 번들 파일 이름(경로 2)"""
    out = set()
    for s in ids:
        if s.endswith('.bundle'):
            out.add(s.replace('\\', '/').split('/')[-1].replace('.bundle', ''))
    return out

def main():
    if len(sys.argv) < 3:
        print(__doc__); return
    keys, buckets, ents, ids = load(sys.argv[1])
    needle = sys.argv[2]
    cand, paths = bundles_for(keys, buckets, ents, ids, needle)
    listed = known_bundle_keys(keys, ids)
    print('자산:', paths[:3])
    print('후보 번들:', sorted(cand))
    for h in sorted(cand):
        print('  %s  번들목록에 있음=%s' % (h, h in listed))
    ok = [h for h in cand if h in listed]
    print('확정:', sorted(ok) if ok else '없음 — 다른 경로로 재확인 필요')

if __name__ == '__main__':
    main()
