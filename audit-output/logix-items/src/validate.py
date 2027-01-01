import csv
# فحص مستقلّ يقرأ الإكسل النهائي نفسه ويقارنه بالمصدر
import json,re,os,sys,collections
from openpyxl import load_workbook
H=os.path.dirname(os.path.abspath(__file__)); BY={r['code']:r for r in json.load(open(H+'/items.json'))}
p=[f for f in os.listdir(H+'/..') if f.endswith('.xlsx')][0]; w=load_workbook(f'{H}/../{p}',read_only=True)
S={s.title:[list(r) for r in s.iter_rows(min_row=2,values_only=True)] for s in w}; I=S['الأصناف']; M=S['الكود القديم والجديد']
bad=0
def ck(n,x):
    global bad; x=list(x); bad+=bool(x); print('PASS' if not x else 'FAIL',n,x[:6])
def fold(s):
    s=re.sub('[\u064B-\u0652\u0640]','',s.lower())
    for a,b in [('أ','ا'),('إ','ا'),('آ','ا'),('ة','ه'),('ى','ي'),('×','x')]: s=s.replace(a,b)
    return re.sub(r'\s+',' ',s).strip()
dup=lambda v:[k for k,n in collections.Counter(v).items() if n>1]
codes=[r[0] for r in I]
ck('الكود بصيغة ABC-0000',[c for c in codes if not re.fullmatch('[A-Z]{3}-\\d{4}',c)])
ck('لا كود مكرر',dup(codes)); ck('لا اسم عربي مكرر',dup(fold(r[1]) for r in I)); ck('لا اسم إنجليزي مكرر',dup(fold(r[2]) for r in I))
ck('نفس الكلمات بترتيب آخر',dup(' '.join(sorted(fold(r[1]).split())) for r in I if not r[1].startswith(('توصيلة كهرباء','مجرى تصريف مياه'))))
ck('لا خانة فارغة',[r for r in I if any(x in (None,'') for x in r[:5])])
ck('بلد الصنع السعودية أو فارغ',[r for r in I if (r[5] or '') not in ('','السعودية')])
LM=list(csv.DictReader(open(H+'/lcgpa_map.csv',encoding='utf-8-sig'))); LT={x['code'] for x in csv.DictReader(open(H+'/lcgpa_list.csv',encoding='utf-8-sig'))}
ck('رقم القائمة للسعودي وحده وموجود في القائمة الرسمية',[r for r in I if (r[6] or '') and (r[5]!='السعودية' or str(r[6]) not in LT)])
ck('كل صنف سعودي له رقم أو سبب مكتوب',[x['name'] for x in LM if not x['number'] and x['why_blank'] in ('','بلا قاعدة')])
ck('الرقم في الملف = خريطة القائمة',{str(r[0]):str(r[6] or '') for r in I if r[5]}.items()^{x['code']:x['number'] for x in LM}.items())
ck('كل «السعودية» لها دليل ورابط',[c for c in (r[0] for r in I if r[5]) if c not in {e['code'] for e in csv.DictReader(open(H+'/origin_evidence.csv',encoding='utf-8-sig')) if e['url'].startswith('https://')}])
STORE=re.compile(r'المنيع|الخنيزان|باسلام|باوزير|القلعة المتقدمة|أوفيس سبلاي|بنده|تميمي|الصلال|مصدر البناء|الحلفاء|أدواتي|أرياف|درب باك|فيوتشر باك|بست باك|المستورد|أجواد|أمنيات')
ck('لا اسم متجر في الاسم',[r[1] for r in I if STORE.search(r[1])])
OKP=('شد وصل حديد 1 بوصة',); PK=re.compile(r'شد \d|\bشد\b|كرتون|درزن|دزينة|شدة|باكت|باكيت|\d+ ?(حبة|حبات|كيس شد)')
ck('لا كمية أو شد في الاسم',[r[1] for r in I if PK.search(r[1]) and not r[1].endswith(OKP) and not r[1].startswith(('شد وصل ','كرتون شحن ','صندوق قهوة كرتون','علبة بيتزا كرتون','علبة كيك كرتون','مصيدة فئران لاصقة كرتون','مكيف صحراوي كرتون سليلوز','صندوق أرشيف كرتون','ملف كرتون','فواصل ملفات كرتون'))])
ck('لا رموز غريبة أو أرقام هندية',[r[1] for r in I if re.search('[٠-٩۰-۹\uFB50-\uFEFF؟?*]|  ',r[1])])
ck('الإنجليزي بلا عربي',[r[2] for r in I if re.search('[\u0600-\u06FF]',r[2])])
ck('كل كود قديم مذكور مرة',set(BY)^{str(r[0]) for r in M} or dup(str(r[0]) for r in M))
ck('كل كود جديد في الربط موجود',[r for r in M if r[2] and set(r[2].split('، '))-set(codes)])
ck('كل محذوف له سبب',[r for r in S['المحذوف'] if not r[2]])
N={r[1] for r in I}
import csv; EV={r[0]:r for r in csv.reader(open(H+'/evidence.csv',encoding='utf-8-sig'))}
ck('كل مضاف له دليل بيع أو مقاس قياسي أو قرارك',[r[1] for r in S['المضاف'] if r[1] not in EV or not (EV[r[1]][2] or EV[r[1]][1] in ('مقاس أو لون قياسي','اخترتَ إضافته'))])
ck('لا متجر ولا رابط في الملف',[t for t in S for r in S[t] if any('http' in str(x) or 'يُباع في' in str(x) for x in r)])
INK=['أسود','أزرق سيان','أحمر ماجنتا','أصفر']
def fam(cols,pre):
    d=collections.defaultdict(set)
    for n in N:
        for c in sorted(cols,key=len,reverse=True):
            if n.startswith(pre) and n.endswith(' '+c): d[n[:-len(c)-1]].add(c); break
    return d
NOBLACK=re.compile(r'Xerox \d{3}R|HP (?:648A|933|971XL|971|935XL|935|653A|654A|502A|503A|652A|GT52)\b|Samsung CLT|BT5000|T591|LC73|HP (?:824A|646A|933XL)|Epson 159')  # رقم خرطوشة مستقل لكل لون أو أسوده برقم آخر
ck('كل حبر ملوّن بأربعة ألوانه',[k for k,s in fam(INK,'حبر طابعة').items() if s!={'أسود'} and s!=set(INK) and not NOBLACK.search(k)])
ck('كل طابعة لها حبر أسود',[k for k,s in fam(INK,'حبر طابعة').items() if 'أسود' not in s and not NOBLACK.search(k)])
for p in ('سلك نحاس مفرد','كيس نفايات','قماش مايكروفايبر'):
    F={k:s for k,s in fam(['أحمر','أسود','أزرق','أصفر','أخضر','أبيض','شفاف','أصفر طبي'],p).items() if 'كابلات الرياض' not in k and '50×90' not in k and re.search(r'\d',k)}
    ck('نفس الألوان في كل المقاسات: '+p,[] if len({frozenset(s) for s in F.values()})<2 else sorted(F.items(),key=lambda x:len(x[1]))[:3])
ck('لا مرادفات لمادة واحدة',[n for n in N if re.match('مطهر أرضيات |معقم ومطهر |منظف عام |منظف شامل |بريزة |صابون يدين (?!رغوة|سائل)',n) or 'MPC' in n or 'للجهاز' in n])
AR=re.compile(r'(\d+(?:\.\d+)?)\s*(مل|لتر|جرام|كجم|جالون|بوصة|واط|أمبير|سم|مم)')
ck('كل صنف من المصدر أو مضاف',set(codes)-{c for r in M if r[2] for c in r[2].split('، ')}-{r[0] for r in S['المضاف']})
num=lambda s:set(re.findall(r'\d+(?:\.\d+)?',s))
E=str.maketrans('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')
src=collections.defaultdict(str)
for r in M:
    if r[2] and not r[4].startswith('حُذف'):
        for c in r[2].split('، '): src[c]+=' '+str(r[1]).translate(E)+' '+str(BY[str(r[0])].get('en') or '')
print('--- أرقام في الاسم الجديد ليست في المصدر (للمراجعة)')
for r in I:
    if r[0] in src:
        x=num(r[1])-num(src[r[0]])
        if x: print('  ',r[0],r[1],'|',src[r[0]].strip()[:110])
print('--- أحجام أو مقاسات في المصدر سقطت من الاسم الجديد (للمراجعة)')
for r in M:
    if r[2] and '، ' not in r[2] and not r[4].startswith('حُذف'):
        s=str(r[1]).translate(E); s=s.replace('ملي','مل')
        for n,u in AR.findall(s):
            if n not in num(str(r[3])): print('  ',r[0],r[1],'=>',r[3]); break
print('أصناف:',len(I),'فشل:',bad); sys.exit(bool(bad))
