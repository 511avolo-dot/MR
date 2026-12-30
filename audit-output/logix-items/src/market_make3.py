# يضيف منتجات متاجر الأجهزة (من روابط خرائط الموقع) إلى market_db.json.gz: python3 -I market_make3.py <ملف الروابط>
import json,sys,re,gzip,os
from urllib.parse import unquote
D=os.path.dirname(os.path.abspath(__file__))+'/market_db.json.gz'; R=json.load(gzip.open(D,'rt',encoding='utf-8')); seen={(r[0],r[1]) for r in R}; n0=len(R)
KEEP=re.compile(r'air condition|\bac\b|water (?:dispenser|cooler)|refrigerator|freezer|wash|dryer|microwave|vacuum|\bfan\b|kettle|\biron\b|heater|purifier|humidifier|coffee|air curtain|insect|security|camera|\btv\b|evaporative|thermos|toaster|sandwich|fryer|cooker|oven|hob|blender|dishwasher',re.I)
for l in open(sys.argv[1],encoding='utf-8'):
    u=unquote(l.strip()); s='المنيع' if 'almanea' in u else 'الخنيزان'
    n=re.sub(r'[-_]',' ',u.split('/')[-1].split('-p-')[0]).lower()
    n=re.sub(r'\b(\d{2}) (\d{3})\b(?= ?(?:btu|cold|hot))',r'\1\2',n); n=re.sub(r'\b(\d{1,2}) (\d) ?(l|liter|litre|cu ft|ton|kg)\b',r'\1.\2 \3',n); n=re.sub(r'(\d)(l|w|kg|liter)\b',r'\1 \2',n)
    if KEEP.search(n) and (s,n) not in seen: seen.add((s,n)); R.append([s,n,l.strip(),''])
json.dump(R,gzip.open(D,'wt',encoding='utf-8'),ensure_ascii=False); print(n0,'→',len(R))
