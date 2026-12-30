# يجمع كتالوجات المتاجر المسحوبة في market_db.json.gz (متجر، اسم المنتج مع خياراته، الرابط). يُشغَّل: python3 -I market_make.py <مجلد السحب> <مجلد المواقع>
import json,sys,os,re,gzip,urllib.parse,html
C,W,O=sys.argv[1:4]; R=[]; seen=set()
def put(s,n,u,o='',k=''):
    n=re.sub(r'\s+',' ',html.unescape(str(n))).strip()
    if re.search(r'\d[.,/]\d',n): k=re.sub(r'\d+','',k)  # الرابط يُسقط الفاصلة فيصير 2.5 = 25
    if n and (s,n,u) not in seen: seen.add((s,n,u)); R.append([s,n+(' | '+o if o else ''),u,k])
CODE=dict(aromatic='أروماتك',clean8='كلينيت',tbmart='باوزير مارت',savvy='سافي',ecoclean='إيكو كلين',boussah='بوصة',alsweed='السويد',basalamah='باسلامة',castle='القلعة المتقدمة',maharh='المهارة العالية',js4='JS',cleantools='أدوات التنظيف')
for k,s in CODE.items():
    done=set()
    for l in open(f'{C}/{k}.jsonl',encoding='utf-8'):
        r=json.loads(l)
        if r.get('code')!='200': continue
        done.add(r['u']); put(s,r['name'] or r.get('k',''),r['u'],'; '.join('، '.join(str(x) for x in v) for v in r.get('opts',{}).values()),r.get('k',''))
    for n,u in json.load(open(W+'/catalog.json')).get(k,{}).items():
        if u not in done: put(s,n,u)
t=open(W+'/p_office.xml',encoding='utf-8',errors='replace').read()
for u in re.findall(r'<loc[^>]*>\s*(?:<!\[CDATA\[)?([^<\]]+)',t): put('أوفيس سبلاي',u.strip().rstrip('/').split('/')[-1].replace('-',' '),u.strip())
for f in('off.json','off2.json'):
    for r in json.load(open(f'{O}/{f}')):
        if re.search(r'\d ?(ml|g|L)\b',r['name']) or r['site']=='clorox': put({'clorox':'موقع كلوركس الرسمي','dettol':'موقع ديتول الرسمي','harpic':'موقع هاربيك الرسمي','pifpaf':'موقع بيف باف الرسمي'}[r['site']],r['name'],r['u'],', '.join(r.get('sizes',[])) if r['site']=='clorox' else '')
json.dump(R,gzip.open('market_db.json.gz','wt',encoding='utf-8'),ensure_ascii=False); import collections; print(len(R),collections.Counter(r[0] for r in R))
