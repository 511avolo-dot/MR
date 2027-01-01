# يضيف كتالوجات الجولة الثانية إلى market_db.json.gz: python3 -I market_make2.py <مجلد السحب> <قائمة بنده> <القاعدة الأولى>
import json,sys,re,gzip,html,glob,os
C,P,B=sys.argv[1:4]; R=json.load(gzip.open(B,'rt',encoding='utf-8')); seen={(r[0],r[1]) for r in R}
N=dict(sallal='الصلال',vortex='فورتكس',emtedad='امتداد',mahd='مهد العدد',qbeerat='قلعة العدد',ajwad='أجواد',alfaisl='الفيصل',hulafa='الحلفاء',amniat='أمنيات',ariyaf='أرياف',bestcat='بست باك',britex='برايتكس',cayan='كيان باك',dafa='دافا',drb='درب باك',futurep='فيوتشر باك',gogreen='قو غرين',isco='المستورد',masdarb='مصدر البناء',mbmc='مستقبل البناء',muedda='معدة',shouse='بيت السلامة',toolx='تولكس',tghlif='تغليف',falcono='فالكون',hotpack='هوت باك',adawaty='أدواتي')
GEN=re.compile(r'^(?:الحلفاء لمواد البناء|متجر|تغليف$|404)')
for f in sorted(glob.glob(C+'/*.jsonl')):
    s=N[os.path.basename(f)[:-6]]
    for l in open(f,encoding='utf-8'):
        try: r=json.loads(l)
        except ValueError: continue
        n=re.sub(r'\s+',' ',html.unescape(str(r.get('name') or ''))).strip()
        if r.get('code')!='200' or not n or GEN.search(n): continue
        o='; '.join('، '.join(str(x) for x in v) for v in (r.get('opts') or {}).values()); n+=' | '+o if o else ''
        if (s,n) not in seen: seen.add((s,n)); R.append([s,n,r['u'],''])
for u in open(P,encoding='utf-8').read().split('\n'):
    if '/en/p/' not in u: continue
    n=re.sub(r'-\d+$','',u.split('/')[-1]); n=re.sub(r'\b(\d)-(\d{1,2})-?(l|kg)\b',r'\1.\2\3',n).replace('-',' ')
    if ('بنده',n) not in seen: seen.add(('بنده',n)); R.append(['بنده',n,u,''])
json.dump(R,gzip.open(os.path.dirname(os.path.abspath(__file__))+'/market_db.json.gz','wt',encoding='utf-8'),ensure_ascii=False)
import collections; print(len(R),collections.Counter(r[0] for r in R).most_common(40))
