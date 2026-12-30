# يكتب ملف الإكسل وملفات CSV من stage.json
import json,csv,os,re,collections
from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill,Alignment
from openpyxl.utils import get_column_letter
H=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.dirname(H); os.chdir(H)
src=open('build.py',encoding='utf-8').read(); exec(src[src.index('PFX={'):src.index('\nrows=[]')].split('\nQS=')[0])
S=json.load(open('stage.json')); BY={r['code']:r for r in json.load(open('items.json'))}
CAT={v:k for k,v in PFX.items()}
def fold(s):
    for a,b in [('أ','ا'),('إ','ا'),('آ','ا'),('ة','ه'),('ى','ي')]: s=s.replace(a,b)
    return [int(x) if x.isdigit() else x for x in re.split(r'(\d+)',s)]
key=lambda r:[(isinstance(x,str),x if isinstance(x,int) else 0,str(x)) for x in fold(r['ar'])]
rows=S['rows']; final=[]
for p in PFX.values():
    for n,r in enumerate(sorted((r for r in rows if r['p']==p),key=key),1): r['code']=f'{p}-{n:04d}'; r['cat']=CAT[p]; final.append(r)
catno={c:i for i,c in enumerate([CAT[p] for p in PFX.values() if any(r['p']==p for r in rows)],1)}
UNITS=['حبة','كرتون','درزن','علبة','باكيت','ربطة','شدة','طقم','زوج','لفة','رول','كيس','شوال','شكارة','بالة','صندوق','لوح','متر','متر مربع','متر طولي','متر مكعب','لتر','جالون','مل','جركن','سطل','برميل','أسطوانة','عبوة','كيلو','جرام','طن','مقطوعية','خدمة','يوم','شهر']
from origin import origin
ORG={r['code']:origin(r['ar']) for r in final}
# رقم القائمة الإلزامية: قواعد lcgpa.py على نص القائمة الرسمية، وللمصنوع في السعودية وحده
from lcgpa import number
LC={r['code']:number(r['ar']) for r in final if ORG[r['code']]}
with open('lcgpa_map.csv','w',encoding='utf-8-sig',newline='') as fh:
    LT={x['code']:x for x in csv.DictReader(open('lcgpa_list.csv',encoding='utf-8-sig'))}; cw=csv.writer(fh); cw.writerow(['code','name','number','list_name','effective','why_blank'])
    for r in final:
        if r['code'] in LC: n,y=LC[r['code']]; cw.writerow([r['code'],r['ar'],n or '',LT[n]['name'] if n else '',LT[n]['effective'] if n else '',y])
items=[[r['code'],r['ar'],r['en'],catno[r['cat']],r['cat'],(ORG[r['code']] or ('',))[0],(LC.get(r['code']) or ('',))[0] or ''] for r in final]
owner=collections.OrderedDict()
for r in final:
    for c in r['codes']: owner.setdefault(c,[]).append(r)
mp=[]
for c,b in BY.items():
    if c in owner: mp.append([c,b['name'],'، '.join(r['code'] for r in owner[c]),'، '.join(r['ar'] for r in owner[c]),'انقسم إلى عدة أصناف' if len(owner[c])>1 else ('دُمج' if len(owner[c][0]['codes'])>1 else 'بقي')])
    else:
        alt,why=S['dele'][c]; a=owner[alt][0] if alt else None
        mp.append([c,b['name'],a['code'] if a else '',a['ar'] if a else '','حُذف: '+why])
added=[[r['code'],r['ar'],r['cat']] for r in final if not r['codes']]
# دليل كل مضاف يبقى داخلياً (ليس في ملف التسليم)
with open('evidence.csv','w',encoding='utf-8-sig',newline='') as f:
    k=csv.writer(f); k.writerow(['name','why','url']); k.writerows([r['ar'],r['why'] or 'اخترتَ إضافته',r.get('url','')] for r in final if not r['codes'])
with open('origin_evidence.csv','w',encoding='utf-8-sig',newline='') as f:
    k=csv.writer(f); k.writerow(['code','name','evidence','url']); k.writerows([r['code'],r['ar'],*ORG[r['code']][1:]] for r in final if ORG[r['code']])
dl=[[m[0],m[1],m[4][6:],m[2],m[3]] for m in mp if m[4].startswith('حُذف')]
cats=[[catno[c],c,PFX[c],sum(r['cat']==c for r in final)] for c in catno]
SH=[('الأصناف',['كود الصنف','اسم الصنف','الاسم الإنجليزي','رقم الفئة','الفئة','بلد الصنع','رقم البند في القائمة الإلزامية'],items,[13,52,52,10,28,14,20]),
    ('الوحدات',['م','الوحدة'],[[i,u] for i,u in enumerate(UNITS,1)],[6,18]),
    ('الفئات',['رقم الفئة','الفئة','رمز الكود','عدد الأصناف'],cats,[10,30,12,13]),
    ('الكود القديم والجديد',['الكود القديم','الاسم القديم','الكود الجديد','الاسم الجديد','ماذا حدث'],mp,[18,52,24,52,26]),
    ('المحذوف',['الكود القديم','الاسم القديم','السبب','البديل','اسم البديل'],dl,[18,52,26,14,46]),
    ('المضاف',['الكود','الاسم','الفئة'],added,[13,56,28])]
w=Workbook(); w.remove(w.active)
for t,h,d,wd in SH:
    s=w.create_sheet(t); s.sheet_view.rightToLeft=True; s.append(h)
    for r in d: s.append(r)
    for c in s[1]: c.font=Font(name='Arial',bold=True,color='FFFFFF'); c.fill=PatternFill('solid',fgColor='13242E'); c.alignment=Alignment(horizontal='center',vertical='center')
    for i,x in enumerate(wd,1): s.column_dimensions[get_column_letter(i)].width=x
    for r in s.iter_rows(min_row=2):
        for c in r:
            c.font=Font(name='Arial',size=11); c.alignment=Alignment(vertical='top',wrap_text=True)
            if c.data_type=='f': c.data_type='s'
    s.freeze_panes='A2'; s.auto_filter.ref=s.dimensions
w.save(f'{OUT}/أصناف-لوجيكس-النهائي.xlsx')
for n,(t,h,d,_) in zip(['items','units','categories','mapping','deleted','added'],SH):
    with open(f'{OUT}/{n}.csv','w',encoding='utf-8-sig',newline='') as f: k=csv.writer(f); k.writerow(h); k.writerows(d)
print(len(items),'items',len(dl),'deleted',len(added),'added',len(owner),'kept codes')
