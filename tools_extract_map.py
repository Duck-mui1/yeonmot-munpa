import UnityPy, json, struct, re, sys
def varint(b,i):
    r=0;s=0
    while True:
        x=b[i]; i+=1; r|=(x&0x7f)<<s; s+=7
        if not x&0x80: return r,i
def fields(b):
    i=0; out=[]
    while i<len(b):
        try: k,i=varint(b,i)
        except IndexError: break
        fn=k>>3; wt=k&7
        if fn==0: break
        if wt==0:
            v,i=varint(b,i); out.append((fn,'v',v))
        elif wt==1:
            if i+8>len(b): break
            out.append((fn,'f64',struct.unpack('<d',b[i:i+8])[0])); i+=8
        elif wt==5:
            if i+4>len(b): break
            out.append((fn,'f32',struct.unpack('<f',b[i:i+4])[0])); i+=4
        elif wt==2:
            l,i=varint(b,i)
            if i+l>len(b): break
            out.append((fn,'ld',b[i:i+l])); i+=l
        else: break
    return out
def get(fs, n, kind=None):
    for f in fs:
        if f[0]==n and (kind is None or f[1]==kind): return f
    return None
def s(f):
    try: return f[2].decode('utf-8')
    except Exception: return ''
def shape(msg):
    fs=fields(msg)
    t=get(fs,3,'ld'); 
    return {
      'type': s(t) if t else '',
      'x': get(fs,4,'f32')[2] if get(fs,4,'f32') else 0.0,
      'y': get(fs,5,'f32')[2] if get(fs,5,'f32') else 0.0,
      'z': get(fs,6,'f32')[2] if get(fs,6,'f32') else 0.0,
      'r': get(fs,7,'f32')[2] if get(fs,7,'f32') else 0.0,
    }
env=UnityPy.load('1c1c80625f965cb77de06c703698c87c.bundle')
assets={}
for obj in env.objects:
    if obj.type.name!='TextAsset': continue
    d=obj.read()
    raw=d.m_Script
    if isinstance(raw,str): raw=raw.encode('utf-8','surrogateescape')
    assets[d.m_Name]=raw
zones={}
for name,raw in assets.items():
    if not raw or raw[:1]!=b'\n' and raw[:1]!=b'\x0a': pass
    fs=fields(raw)
    zid=get(fs,3,'v')
    if not zid: continue
    z=zid[2]
    if not (140001<=z<=140112): continue
    districts=[f[2] for f in fs if f[0]==4]
    areas=[]; spots=[]
    for dm in districts:
        dfs=fields(dm)
        nm=get(dfs,1,'ld'); nm=s(nm) if nm else ''
        kind=get(dfs,14,'ld'); kind=s(kind) if kind else ''
        sh=get(dfs,2,'ld')
        geo=shape(sh[2]) if sh else None
        if nm.startswith('MonsterArea'):
            areas.append({'name':nm,'geo':geo,'spots':[]})
        elif re.match(r'^s\d+_spot', nm):
            spots.append({'name':nm,'geo':geo})
    # spawn actions
    acts={}
    for f in fs:
        if f[0]!=5: continue
        trig=fields(f[2])
        for a in trig:
            if a[0]!=3: continue
            af=fields(a[2])
            sp=get(af,7,'ld'); mb=get(af,2,'v'); ar=get(af,8,'ld'); rs=get(af,11,'v')
            if sp and mb:
                acts[s(sp)]={'mob':mb[2],'area':s(ar) if ar else '','respawn':rs[2] if rs else None}
    for sp in spots:
        a=acts.get(sp['name'],{})
        sp['mob']=a.get('mob'); sp['respawn']=a.get('respawn')
    for a in areas:
        a['spots']=[sp for sp in spots if acts.get(sp['name'],{}).get('area')==a['name']]
    zones[z]={'asset':name,'areas':areas,'spots':spots,
              'bounds': shape(get(fs,2,'ld')[2]) if get(fs,2,'ld') else None}
json.dump({str(k):v for k,v in zones.items()}, open('hunt_map_raw.json','w'), ensure_ascii=False)
nz=len(zones); na=sum(len(v['areas']) for v in zones.values()); ns=sum(len(v['spots']) for v in zones.values())
mobs=set()
for v in zones.values():
    for sp in v['spots']:
        if sp.get('mob'): mobs.add(sp['mob'])
print('zones',nz,'areas',na,'spots',ns,'distinct mobs',len(mobs))
print('per-zone area counts sample', [(k,len(v['areas'])) for k,v in sorted(zones.items())[:6]])
print('stage1',len(zones.get(140001,{}).get('areas',[])),'stage60',len(zones.get(140060,{}).get('areas',[])),'stage112',len(zones.get(140112,{}).get('areas',[])))
