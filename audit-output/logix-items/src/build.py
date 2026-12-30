# يبني قائمة الأصناف من names/*.txt + إجابات المالك (answers.json، وإلا فالمقترح)
import json,re,sys,os,glob,collections
os.chdir(os.path.dirname(os.path.abspath(__file__)))
R=json.load(open('items.json')); BY={r['code']:r for r in R}
QS={q['id']:q for q in json.load(open('questions.json'))}
ANS=json.load(open('answers.json')) if os.path.exists('answers.json') else {}
def A(i): return ANS[i]['c'] if i in ANS else QS[i]['r']
def N(i): return (ANS.get(i) or {}).get('n','')
PFX={'مواد التنظيف الكيماوية':'CHM','أدوات التنظيف':'CLN','مستهلكات':'CON','سباكة':'PLM','كهربائي':'ELE','عدد وأدوات وقطع غيار':'TLS','مبيدات ومكافحة الآفات':'PST','معدات التنظيف':'CEQ','المعدات الثقيلة والمركبات':'HEQ','تقنية المعلومات والأجهزة':'ITD','مدني وبناء':'CIV','إضاءة':'LGT','أغذية ومشروبات':'FNB','تبريد وتكييف':'HVC','دهانات وبويات':'PNT','قرطاسية ومكتبية':'STN','زراعة وتشجير':'AGR','خدمات':'SVC','القوى العاملة':'MPW','أثاث وديكور':'FUR','الأمن والسلامة':'SAF','سلال وحاويات القمامة':'BIN','اكسسوارات الأبواب':'DRA','معدات الكافيتيريا':'CAF','رياضة وترفيه':'SPT','الزي الموحد وملابس العمل':'UNF','كيماويات معالجة المياه':'WTR','عام':'GEN'}
rows=[]; dele=[]; tag={}
SC={'لافندر':'Lavender','ياسمين':'Jasmine','ليمون':'Lemon','ورد':'Rose','شمام':'Melon','فراولة':'Strawberry','صنوبر':'Pine','أصلي':'Original','أوركيد':'Orchid','أزهار':'Flowers','عود':'Oud','مسك':'Musk'}
CO={'أسود':'Black','أبيض':'White','أزرق':'Blue','شفاف':'Clear','أصفر طبي':'Yellow Medical','أخضر':'Green','أحمر':'Red','أصفر':'Yellow'}
def scents(q):
    extra=[x.strip() for x in re.split(r'[،,\n/]| و(?=\w)',N(q)) if x.strip()]
    return [QS[q]['o'][k] for k in A(q)]+extra
def add(p,codes,ar,en,why=None): rows.append(dict(p=p,codes=[c for c in codes if c],ar=ar.strip(),en=en.strip(),why=why,tag=cur))
def split_opts(p,q,ar,en,m,default):
    sel=scents(q); left=dict(m)
    for x in sel:
        add(p,left.pop(x,'').split(','),ar.replace('{}',x),en.replace('{}',SC.get(x,x)),None if x in m else 'اخترتَ إضافته')
    base=rows[-len(sel)]
    for x,c in left.items():
        # not selected but exists in source: keep it only if source names it explicitly
        if x!='_' and c: add(p,c.split(','),ar.replace('{}',x),en.replace('{}',SC.get(x,x)))
    base['codes']+= [c for c in m.get('_','').split(',') if c]
cur=''
BAGS=[];TIS=[]
for f in sorted(glob.glob('names/*.txt')):
    p=os.path.basename(f)[:3]; cur=''; q0=p
    for ln in open(f,encoding='utf-8'):
        ln=ln.rstrip('\n')
        if not ln.strip(): continue
        if ln[0]=='%': cur=ln[1:]; continue
        if ln[0]=='#': p=ln[1:]; continue
        x=ln.split('|')
        if x[0]=='X': dele.append((x[1].split(','),x[2],'اسم ناقص')); continue
        if x[0]=='D': dele.append((x[1].split(','),None,x[2])); continue
        if x[0]=='BAG': BAGS.append(x); continue
        if x[0]=='TIS': TIS.append(x); continue
        if x[0][0]=='+': add(p,[],x[1],x[2],'لون ناقص من السلسلة'); continue
        if x[0][0]=='@':
            k=x[0][1:]
            if k=='s_dac': split_opts(p,k,x[1],x[2],{'ورد':'CLNM-143','لافندر':'CLNM-152','أزهار':'CLNM-382','صنوبر':'CLNM-124','_':'CLNM-369,CLNM-195'},0)
            elif k=='s_dac_x': dele.append((['CLNM-417'],'CLNM-143','اسم ناقص'))
            elif k=='s_lux': split_opts(p,k,x[1],x[2],{'أصلي':'CLNM-387,CLNM-034,CLNM-095,CLNM-303,CLNM-401','ياسمين':'CLNM-Q0015,CLNM-140','لافندر':'CLNM-255','أوركيد':'CLNM-384'},0)
            elif k=='s_cottage': split_opts(p,k,x[1],x[2],{'شمام':'CLNM-Q0018','_':'CLNM-011,CLNM-043,CLNM-185,CLNM-216,CLNM-290,CLNM-342,CLNM-533'},0)
            elif k=='s_mobi': split_opts(p,k,x[1],x[2],{'_':'CLNM-345,CLNM-166'},0)
            elif k=='forsan':
                T='CLNM-155 CLNM-357 CLNM-039 3006'.split(); J='CLNM-351 CLNM-171 CLNM-246'.split()
                if A(k)==[0]: add(p,J+T,'معطر فورسان 125 مل','Forsan Freshener 125 ml')
                else: add(p,T,x[1],x[2]); add(p,J,'معطر جو فورسان 125 مل','Forsan Air Freshener 125 ml')
            elif k in('micro_plain','micro_rexo'):
                TIS.append(['MIC',k,x[1]])
            elif k=='dexa':
                a,b='CLN-196 CLN-199'.split(),['CLN-151']
                if A(k)==[0]: add(p,a+b,'ممسحة قطن دكسا 400 جرام','Dexa Cotton Mop 400 g')
                else: add(p,a,'ممسحة قطن دكسا 7011 مقاس 400 جرام','Dexa 7011 Cotton Mop 400 g'); add(p,b,'ممسحة قطن دكسا 6002 مقاس 400 جرام','Dexa 6002 Cotton Mop 400 g')
            elif k=='ppr':
                Z=[('1/2','1/2',20),('3/4','3/4',25),('1','1',32),('1-1/4','1-1/4',40),('1-1/2','1-1/2',50),('2','2',63)]
                M={'كوع':('Elbow',{'1/2':'PLM-156','1':'PLM-077,PLM-071','2':'PLM-102'}),'جلبة':('Socket',{'1':'PLM-078','3/4':'PLM-099','1-1/2':'PLM-083','2':'PLM-104'}),'جلبة ذكر':('Male Socket',{'1':'PLM-108','1-1/2':'PLM-081'}),
                   'ماسورة':('Pipe',{'1/2':'PLM-154','3/4':'PLM-155','1':'PLM-082,PLM-070','1-1/2':'PLM-084','2':'PLM-101'}),'تي':('Tee',{'1/2':'PLM-157','3/4':'PLM-098'}),'يونيون':('Union',{'1':'PLM-107','2':'PLM-103'}),'محبس':('Valve',{'1':'PLM-110','2':'PLM-105'})}
                for t,(e,m) in M.items():
                    for z,_,mm in Z:
                        if z in m or A('a_ppr')==[0]: add(p,m.get(z,'').split(','),f'{t} PPR حار {z} بوصة ({mm} مم)',f'PPR {e} {z} inch ({mm} mm)',None if z in m else 'مقاس قياسي ناقص')
            elif k=='ladders':
                al={3:'SPR-022',4:'SPR-023',6:'SPR-024',8:'SPR-025,CLN-Q0004'}; mz={3:'B-SLM023',4:'B-SLM024',6:'B-SLM026',8:'B-SLM028'}; pl={3:'SPR-043',4:'SPR-044',6:'SPR-045',8:'SPR-046'}
                for n in al:
                    c=(al[n]+','+pl[n]).split(',')
                    if A(k)==[1]: c.append(mz[n])
                    add(p,c,f'سلم ألمنيوم {n} درجات',f'Aluminium Ladder, {n} Steps')
                    if A(k)==[0]: add(p,[mz[n]],f'سلم مزايا {n} درجات',f'Mazaya Ladder, {n} Steps')
            elif k=='ink953':
                if A(k)==[0]:
                    next(r for r in rows if r['ar']=='حبر طابعة HP 953XL أسود')['codes'].append(x[1])
                else: add(p,[x[1]],x[2],x[3])
            elif k=='uniform':
                if A(k)==[0]: add(p,[x[1]],x[2],x[3])
                else:
                    for z in 'S M L XL XXL'.split(): add(p,[x[1]],f'{x[2]} مقاس {z}',f'{x[3]}, {z}')
            elif k=='shoes':
                if A(k)==[0]: add(p,x[1].split(','),'حذاء سلامة','Safety Shoes')
                else:
                    for z in range(39,47): add(p,x[1].split(','),f'حذاء سلامة مقاس {z}',f'Safety Shoes, Size {z}')
            elif k=='gloves':
                E_={'فينيل أسود':'Vinyl Gloves, Black','فينيل شفاف':'Vinyl Gloves, Clear','بلاستيك شفاف':'Plastic Gloves, Clear','نتريل أزرق':'Nitrile Gloves, Blue','نتريل أسود':'Nitrile Gloves, Black','لاتكس أبيض':'Latex Gloves, White'}
                m={'فينيل أسود':{'M':'CON-155,CON-020,CON-328','L':'CON-339'},'فينيل شفاف':{'M':'CON-050,CON-086,CON-165','L':'CON-089'},'بلاستيك شفاف':{'M':'CON-273,CON-214','XL':'CON-183,CON-206'}}
                for t in scents(k):
                    for z in ('M','L','XL'): add(p,m.get(t,{}).get(z,'').split(','),f'قفازات {t} مقاس {z}',E_.get(t,t+' Gloves')+f', {z}',None if z in m.get(t,{}) else 'مقاس قياسي')
                used={c for r in rows for c in r['codes']}
                rest=[c for d in m.values() for v in d.values() for c in v.split(',') if c not in used]
                if rest: dele.append((rest,None,'نوع لم تختره'))
            elif k=='rust':
                if A(k)==[0]: add(p,[x[1]],'مزيل صدأ 400 مل','Rust Remover 400 ml')
                else: add(p,[x[1]],'مزيل صدأ 800 مل','Rust Remover 800 ml')
            elif k=='wire':
                if A(k)==[1]: dele.append(([x[1]],None,'غير مفهوم'))
                else: add(p,[x[1]],'سلك 2×6 مم²','Wire 2×6 mm²')
            elif k=='mesh':
                if A(k)==[0]: add(p,[x[1]],'شبك صنفرة','Abrasive Sanding Mesh')
                elif A(k)==[1]: dele.append(([x[1]],None,'غير مفهوم'))
                else: add(p,[x[1]],N(k) or 'شبك صنفرة','Mesh')
            elif k=='ff502':
                if A(k)==[0]: add(p,[x[1]],'فلتر وقود FF5026','Fuel Filter FF5026')
                else: m=(re.findall(r'FF ?\d+',N(k).upper()) or ['FF502'])[0].replace(' ',''); add(p,[x[1]],'فلتر وقود '+m,'Fuel Filter '+m)
            elif k.startswith('a_'):
                if A(k)==[0]: add(p,[],x[1],x[2],'مقاس قياسي ناقص')
            else: raise SystemExit('?'+k)
            continue
        if len(x)!=3: raise SystemExit((f,ln))
        add(p,x[0].split(','),x[1],x[2])
cur=''
# micro
for r in [t for t in TIS if t[0]=='MIC']:
    rex=r[1]=='micro_rexo'
    if rex and A('micro')==[1]:
        first=next(z for z in rows if z['ar'].startswith('قماش مايكروفايبر 40×40')); first['codes']+=r[2].split(','); continue
    for j,c in enumerate(scents('microcol')):
        add('CLN',r[2].split(',') if j==0 else [],f"قماش مايكروفايبر {'ريكسو ' if rex else ''}40×40 سم {c}",f"{'Rexo ' if rex else ''}Microfiber Cloth 40×40 cm, {CO.get(c,c)}",None if j==0 else 'لون اخترته')
# bags
cols=[c.replace('أصفر (نفايات طبية)','أصفر طبي') for c in scents('bagcol')]; sizes=scents('bagsize')
B0=A('bags')==[0]
d=collections.OrderedDict()
if B0:
    for z in sizes:
        for c in cols: d[(z,c)]=[]
    for _,codes,z,c,b,be in BAGS:
        c=c or cols[0]
        z2=z if z in sizes else None
        if z2 is None: dele.append((codes.split(','),None,'مقاس لم تختره')); continue
        if (z,c) not in d: c=cols[0]
        d[(z,c)]+=codes.split(',')
    for (z,c),cs in d.items(): add('CON',cs,f'كيس نفايات {z} جالون {c}',f'Trash Bag {z} gal, {CO.get(c,c)}',None if cs else 'لون أو مقاس اخترته')
else:
    # شبكة بلا ماركة (كل مقاس × كل لون اختاره المالك) + الأصناف ذات الماركة كما في المصدر، ولا يُخترع لون لم يُذكر
    for z in sizes:
        for c in cols: d[(z,c)]=[]
    for _,codes,z,c,b,be in BAGS:
        if b: add('CON',codes.split(','),f"كيس نفايات {b} {z} جالون{' '+c if c else ''}",f"{be} Trash Bag {z} gal{', '+CO.get(c,c) if c else ''}")
        elif (z,c or cols[0]) in d: d[(z,c or cols[0])]+=codes.split(',')
        else: add('CON',codes.split(','),f"كيس نفايات {z} جالون {c or cols[0]}",f"Trash Bag {z} gal, {CO.get(c or cols[0],c or cols[0])}")
    for (z,c),cs in d.items(): add('CON',cs,f'كيس نفايات {z} جالون {c}',f'Trash Bag {z} gal, {CO.get(c,c)}',None if cs else 'لون أو مقاس اخترته')
g=collections.OrderedDict()
for t in [t for t in TIS if t[0]=='TIS']:
    _,codes,ar,en,z,b,be=t
    if A('tissue')==[0]: b=be=''
    base,sep,sz=ar.partition(' 3') if ar.startswith('مناديل ماكسي رول 3') else (ar,'','')
    if b: 
        m=re.match(r'(.*?)( \d.*)?$',ar); ar=m[1]+' '+b+(m[2] or ''); en=be+' '+en
    g.setdefault((ar,en),[]).extend(codes.split(','))
for (ar,en),cs in g.items(): add('CON',cs,ar,en)
# flash
c=A('flash')[0]
fl=next(r for r in rows if r['ar'].startswith('منظف مرحاض فلاش '+('سعودي' if c==0 else 'أمريكي')))
if c<2: fl['codes']+=['CLNM-546','CLNM-100']
else: add('CHM',['CLNM-546','CLNM-100'],'منظف مرحاض فلاش منجاز 950 مل','Flash (Manjaz) Toilet Cleaner 950 ml')
if A('tide')==[0]: add('CHM','CLNM-150 CLNM-249 CLNM-205'.split(),'صابون تايد 260 جرام','Tide Detergent 260 g')
else: add('CHM','CLNM-150 CLNM-249'.split(),'صابون تايد 260 جرام','Tide Detergent 260 g'); add('CHM',['CLNM-205'],'صابون تايد 240 جرام','Tide Detergent 240 g')
# scope
def drop(t,why):
    global rows
    k=[r for r in rows if r['tag']==t]; rows=[r for r in rows if r['tag']!=t]
    for r in k: dele.append((r['codes'],None,why))
if A('scope_mp')==[0]: drop('mp','قوى عاملة، ليست مواد')
if A('scope_svc')==[1]: drop('svc','خدمة')
if A('scope_proj')==[0]: drop('proj','عمل تفصيل لمشروع')
h=A('scope_heavy')[0]
if h in(0,1): drop('vehproj','مرتبط بلوحة أو مشروع')
if h==1: drop('veh','مركبة أو معدة ثقيلة')
if A('unclear')==[0]:
    U=set('IT-042 PLM-114 PEST-079 CLNM-025 PLM-115 AGR-032 ELE-088 CLN-022'.split())
    rows=[r for r in rows if not (r['codes'] and set(r['codes'])<=U)]; dele.append((sorted(U),None,'غير مفهوم'))
if A('known3')==[1]:
    # يُحذف الصف إن كانت كل أكواده من الثلاثة؛ والصف المضاف (بلا أكواد) لا يُمَسّ
    K=set('GEN-020 SAF-016 SAF-017'.split()); n0=len([z for z in rows if not z['codes']])
    rows=[z for z in rows if not (z['codes'] and set(z['codes'])<=K)]
    for z in rows: z['codes']=[c for c in z['codes'] if c not in K]
    assert n0==len([z for z in rows if not z['codes']])
    dele.append((sorted(K),None,'غير مفهوم'))
    for z in rows:
        if z['ar']=='زيت عطري أروماتيك فيس مون 1 لتر': z['ar']='زيت عطري أروماتيك فيس مون'; z['en']='Aromatic Fragrance Oil, Face Moon'
# نفس الاسم = صنف واحد
import variants as VAR
rows,MISS=VAR.apply(rows); print('تسميات لم تُطابق:',MISS)
import market as MKT
rows,INF=MKT.final(rows)
for k,v in INF.items(): print('السوق',k,len(v),v)
mg={}
for r in rows:
    if r['ar'] in mg: mg[r['ar']]['codes']+=r['codes']
    else: mg[r['ar']]=r
rows=list(mg.values())
VAR.anybrand(rows)
# checks
first={}
for r in rows:
    for c in r['codes']: first.setdefault(c,r)
dd={}
for cs,alt,why in dele:
    for c in cs:
        assert c not in dd,('deleted twice',c); assert c not in first,('kept and deleted',c); dd[c]=(alt,why)
un=[c for c in list(first)+list(dd) if c not in BY]; assert not un,un
miss=[c for c in BY if c not in first and c not in dd]
print('rows',len(rows),'deleted codes',len(dd),'missing',len(miss)); print(miss)
for c,(alt,why) in list(dd.items()):
    if alt not in first: dd[c]=(None,why)
def fold(s):
    s=re.sub('[\u064B-\u0652\u0640]','',s.lower())
    for a,b in [('أ','ا'),('إ','ا'),('آ','ا'),('ة','ه'),('ى','ي')]: s=s.replace(a,b)
    return re.sub(r'\s+',' ',s).strip()
for k in('ar','en'):
    cn=collections.Counter(fold(r[k]) for r in rows); print(k,'dups',[n for n,v in cn.items() if v>1])
bad=[r['ar'] for r in rows if re.search(r'شد \d|كرتون(?! كبير)|درزن|شدة|باكت|\d+ ?(حبة|حبات|قطعة|قطع)\b|×\s*\d+\s*$|  |\(\s*\)',r['ar'])]; print('pack words',bad)
print(collections.Counter(r['p'] for r in rows))
json.dump(dict(rows=rows,dele={c:v for c,v in dd.items()}),open('stage.json','w'),ensure_ascii=False)
