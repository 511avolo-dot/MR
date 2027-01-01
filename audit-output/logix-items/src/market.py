# أصناف من كتالوجات المتاجر (market.txt) + دليل لكل صنف مضاف. لا يُضاف صنف إلا إذا طابق منتجاً حقيقياً في market_db.json.gz
import json,gzip,re,itertools,os
H=os.path.dirname(os.path.abspath(__file__))
def fold(s):
    s=s.lower().translate(str.maketrans('٠١٢٣٤٥٦٧٨٩×','0123456789x')); s=re.sub('[\u064B-\u0652\u0640]','',s)
    for a,b in (('أ','ا'),('إ','ا'),('آ','ا'),('ة','ه'),('ى','ي')): s=s.replace(a,b)
    return re.sub(r'\s+',' ',s)
DB=[(s,n,u,' '+fold(n)+' ~ '+fold(k)+' ') for s,n,u,k in json.load(gzip.open(H+'/market_db.json.gz','rt',encoding='utf-8'))]
UN={'مل':r'(?:مل|ميلي|ml)','لتر':r'(?:لتر|ليتر|l\b)','جرام':r'(?:جرام|غرام|جم|g\b)','جم':r'(?:جرام|غرام|جم|g\b)','كجم':r'(?:كجم|كيلو|كليو|كغ|kg)','سم':r'(?:سم|cm|\*|x)','مم':r'(?:مم|مل|mm)','مم²':r'(?:مل|مم)','بوصة':r'(?:بوص|انش|يوص|")','أمبير':r'(?:امبير|a\b)','واط':r'(?:واط|وات|w)','متر':r'(?:متر|م\b|m\b)','جالون':r'جالون','أونص':r'(?:اونص|انز|اونز|اوز)','درجات':r'درج','ياردة':r'يارد','خط':'خط','حصان':'حصان','كجم/لفة':'','مراحل':'مراحل'}
FR={'1/2':r'(?<!\d )(?<!\dx)(?:1/2|2 1(?! 1)|(?<!و)نصف?|1-2)','3/4':r'(?:3/4|3\\4|4 3|ثلاث\w* ا?رباع|34)','1/4':r'(?:1/4|4 1|ربع)','1-1/2':r'(?:1[.,]50?|1-1/2|واحد ونص|بوصه ونص|2 1 1|1 1/2)','1-1/4':r'(?:1[.,]25|1-1/4|واحد وربع|4 1 1|1 1/4)','1 حصان':''}
AL={'دورين':'2','7 قطع':'7','5 طن':'5','2 ميكروفاراد':'\\b2(?: ?uf)?','4 ميكروفاراد':'\\b4(?: ?uf)?','6 ميكروفاراد':'\\b6(?: ?uf)?','8 ميكروفاراد':'\\b8(?: ?uf)?','10 ميكروفاراد':'\\b10(?: ?uf)?','12 ميكروفاراد':'\\b12(?: ?uf)?','70 ميكروفاراد':'\\b70(?: ?uf)?','80 ميكروفاراد':'\\b80(?: ?uf)?','30+5 ميكروفاراد':'30\\+5','45+6 ميكروفاراد':'45\\+6','50+6 ميكروفاراد':'50\\+6','60+6 ميكروفاراد':'60\\+6','30/40 أمبير 24 فولت':'30/40','30/40 أمبير 220 فولت':'30/40','40/50 أمبير 220 فولت':'40/50','سامسونج':'سامسونج','فوجي':'(?:فوجي|fujitsu)','كارير':'كارير','جري':'(?:جري|gree)','18 ألف وحدة':'18','بوز':'بوز','عريض':'عريض','8 قطع':'8','9 قطع':'9','12 قطعة':'12','360 درجة':'360','درجتين':'2','حديد':'حديد','أسفلت':'اسفلت','300 ميكرون':'300','1 طن':'1','2 طن':'2','3 طن':'3','6 طن':'6','12 فولت':'12','18 فولت':'18','20 فولت':'20','21 فولت':'21','500 فولت':'500','1000 فولت':'1000','7500 فولت':'7500','36000 فولت':'36000','مسطح':'flat','قبة':'dome','كرافت':'(?:كر[ا]?فت|kraft)','فتحتين':'(?:2 فتح|ثنائي)','أربع فتحات':'(?:4 فتح|رباعي)','دير برو':'دير برو','كيان باك':'كيان باك','ليمون 750 مل':'الليمون 750','توت 750 مل':'توت','باور':'باور','عطر الحرم':'الحرم','زهرة الوادي':'زهره الواد?ي?','صدف':'صدف','ملونة':'ملونه','سويت كلفر':'سويت كلفر','عبير الزهور':'عبير الزهور','الزهور الزرقاء':'الزهور الزرقا','بنفسج':'بنفسج','زهرة بيضاء':'الزهره البيضا','أوتوماتيك':'(?:اوتوماتيك|اتوماتيك)','عادي':'عادي','أخضر (400)':'اخضر','أحمر (800)':'احمر','أزرق (1500)':'ازرق','رمادي (3000)':'رصاصي','أحمر (400)':'احمر','أزرق (800)':'ازرق','أصفر (1500)':'اصفر','أخضر (3000)':'اخضر','إيطالي':'ايطالي','كلارك':'كلارك','أبيض 17 بوصة':'ابيض 17','أبيض 20 بوصة':'ابيض 20','أحمر 17 بوصة':'احمر 17','أحمر 20 بوصة':'احمر 20','ثقيل':'ثقيل','خفيف':'خفيف','متوسطة':'متوسطه','3 خانات':'3','4 خانات':'4','كلور':'كلور','عسر المياه':'عسر','مطهر كوات':'كوات','لافندر توسكاني':'tus(?:c?an)','بوكيه':'(?:بوكيه|bouquet)','أونو':'(?:اونو|uno)','مشوار':'(?:مشوار|mouchoir)','سانيتا':'(?:سانيتا|sanita)','فاين':'(?:فاين|fine)','خوخ':'(?:خوخ|peach)','ليلك':'(?:ليلك|lilac)','كركديه':'(?:كركديه|hibiscus)','أوركيد':'(?:اوركيد|orchid)','كلاسيك':'(?:كلاسيك|classic)','رمان':'(?:رمان|pomegranate)','برتقال':'(?:برتقال|orange)','فانيلا':'(?:فانيلا|vanil|vallina)','بخور':'(?:بخور|frankincense)','مسك':'(?:مسك|musk)','تفاح':'(?:تفاح|apple|fruity green)','زهور بيضاء':'white flower','عطر فرنسي':'french','حقول منعشة':'fresh fields','كمفورت':'comfort','انتعاش':'freshness','شرقي':'orient','لافندر وماغنوليا':'lavender and magnolia','أوركيد ومسك':'orchid and musk','سوسن وياسمين':'(?:iris and jasmine|jasmine and iris)','جاردينيا':'gardenia','ليلي ومسك':'lily musk','مسك أحمر':'red musk','ندى الربيع':'spring dew','زهور ناعمة':'flora soft','لافندر ومسك':'lavender and musk','فانيلا ومسك':'vanilla (?:and )?musk','حديقة الورد':'rose garden','ندى الوادي':'valley dew','نسيم الزهور':'flo(?:wer|ral) breeze','أكوا فريش':'aquafresh','زهور أنطاليا':'antalya','ملابس ملونة وبيضاء':'coloured and white','بلاتينيوم':'platinum','ربيع':'spr','منعش':'fr?e?sh','مزيل البقع':'stnremvr','لايم':'lime','أوكالبتوس':'eucalyptus','مسك الزهور':'floral musk','رخام':'marble','كتان منعش':'linen','كوانتم':'quantum','ألتميت بلس':'ultimate plus','زهر الكرز':'cherry blossom','فاوانيا وكرز':'peony and cherry','زهور استوائية':'tropical','شروق الشمس':'sunshine','لافندر وفانيلا':'lavender and vanilla','خشب الكشمير':'cashmere','فواكه استوائية':'fruity tropic','كول فريش':'cool fr','توتال 10':'total 10','عناية لطيفة':'mild care','ياسمين ولافندر':'jasmine and lavender','ورد وفاوانيا':'rose and peony','توت بري':'(?:cranberry|توت بري|توت)','توت وفاوانيا':'raspberry','زهر اللوز':'almond','كلينكس':'kleenex','ميزا':'miza','حلا':'hala','سيتي':'city','أورينكس':'(?:orinex|orenex)','ماوج':'maog','جوفي':'govyy','الحمراء':'al hamra','ثمن':'ثمن','ربع':'ربع','نص':'نص','مقسم 2':'مقسم 2','مقسم 3':'مقسم 3','فريش':'fresh','عناية بالبشرة':'skin ?care','مغذي':'nourish','للبشرة الحساسة':'sensitive','مهدئ':'soothe','أكتيف':'active','حمضيات':'citr','نسيم منعش':'crisp breeze','ندى الصباح':'morning dew','صغيرة':r'h 10 paper puncher|paper puncher roco','ثقيلة':r'heavy duty 2 holes punch','خشب':'(?:wood|خشب)','ألمنيوم':'(?:aluminum|المنيوم)','أفقي':'horizontal','عمودي':'vertical','ظهر عالي':'high back','ظهر وسط':'medium back','10 جيوب':'10 pocket','صغير':'(?:صغير|small|سمول)','وسط':'(?:وسط|medium|ميديم)','كبير':'(?:كبير|large|لارج)','A3':'a3','A4':'a4','A5':'a5','A7':'a7','مستقيمة':'مستقيمه','رباعية':'رباعيه','ثلاثية':'ثلاثيه','ستيل':'(?:ستيل|استيل)','جهاز إنذار الحريق':'جهاز انذار','لؤلؤي مطفي':'لؤلؤي مطفي','جروهي':'(?<!هانز )(?<!هانس )(?:جروهي|قروهي)','هانز جروهي':'(?:هانز|هانس) ?(?:جروهي|قروهي)|هانسجروهي','ستار بلس':'ستار بل[سص]','مدور':'(?:مدور|دائري)','دائري':'(?:دائري|مدور)','سيلفر':'سيلفر','كروم':'كروم','أكوا تاور':'(?:اكوا تاور|aquatower)','فضي':'(?:فضي|سيلفر|سلفر|silver|sliver)','أيديال ستاندرد':'ايديال','وردي':'(?:وردي|زهري|pink)','لافندر':'(?:لافندر|خزام|lavender)','ورد':'(?:ورد|الورد|rose)','ياسمين':'(?:ياسمين|jasmin)','أصلي':'(?:اصلي|original|عادي)','أزرق':'(?:ازرق|blue)','أحمر':'(?:احمر|red)','أسود':'(?:اسود|سودا|black)','أبيض':'(?:ابيض|بيضا|white|6500)','أصفر':'(?:اصفر|صفرا|yellow|3000)','كريمي':'(?:كريمي|4000)','أخضر':'(?:اخضر|green)','رمادي':'(?:رمادي|رصاصي|gray|grey)','رصاصي':'(?:رصاصي|رمادي)','صنوبر':'(?:صنوبر|pine)','ليمون':'(?:ليمون|حمضيات|lemon)','عود':'(?:عود|oud)','عطور فرنسية':'(?:فرنسيه|french)','فواكه':'(?:فواكه|فروت|fruit)','أخضر/أصفر (تأريض)':'اخضر اصفر','مفرد':'(?:مفرد|مفر )','مزدوج':'(?:مجوز|مزدوج|ثنائي)','نعناع':'(?:نعناع|cool|mint)','بني':'(?:بني|خشب|اسبريسو|brown)','أوشن':'(?:اوشن|ocean)','ثنائي':'(?:ثنائي|مزدوج)','زهور':'(?:زهور|flower|ورود|floral)'}
EN={}
def load_en():
    import variants as V
    EN.update(V.T)
    for l in open(H+'/market_en.txt',encoding='utf-8'):
        if '=' in l: a,b=l.rstrip('\n').split('=',1); EN[a]=b
def en1(v):
    if re.fullmatch(r'[\d/]+ مم × [\d/]+ بوصة',v): return v.replace('مم','mm').replace('بوصة','inch')
    if v in EN: return EN[v]
    m=re.fullmatch(r'([\d./×,\-]+) (.+)',v)
    if m and m[2] in EN: return f'{m[1]} {EN[m[2]]}'
    assert not re.search('[\u0600-\u06FF]',v),('ترجمة ناقصة',v); return v
def num(n): return FR.get(n) or re.escape(n).replace(r'\.','[.,]')
def tok(v):
    if v in AL: return AL[v]
    m=re.fullmatch(r'([\d./×,\-]+) (.+)',v)
    if m:
        if '×' in m[1]: return r'(?<![\d.])'+r' ?(?:سم)? ?[x*/ ] ?'.join(num(x) for x in m[1].split('×'))+r'(?![\d.])'
        q=UN.get(m[2],re.escape(fold(m[2]))); n=num(m[1]); return rf'(?:(?<![\d.,/]){n} ?{q}|{q} ?{n}(?![\d.,/]))'
    if re.fullmatch(r'[\d./]+',v): return rf'(?<![\d.,/]){num(v)}(?![\d.,/])'
    return re.escape(fold(v)).replace(r'\ ',' ')
Q={'30 سم':'300','45 سم':'450','0.5 مم':'0 5','0.7 مم':'0 7','17 سم':r'(?:17 cm|170 mm)','18 سم':r'18 cm','21 سم':r'21 cm','رقم 10':r'(?:rexel no 10|no 10 1000)','26/6':r'staples 26 6','24/8':r'24 8 super','23/8':r'23 8 1000','23/10':r'(?:no 2310|23 10)','23/15':r'no 23 15','23/20':'23 20','23/24':'23 24','13/6':'13 6','26 مم':'26 mm','30 مم':'30 mm','32 مم':'32 ?mm','25 مم':'25 mm','57×40 مم':'5740','80×70 مم':'8070','80×60 مم':'8060','110×57 مم':'11057','DJ-120D':'dj 120d','DS-1B':'ds 1b','DS-2B':'ds 2b','MJ-100D':'mj 100d','FX-82ES':'fx 82es','FX-95AR':'fx 95ar','تلفون':'(?:تلفون|تليفون)','دش':'دش','كمبيوتر':'كمبيوتر','1/2 بوصة':r'(?:نص|1/2)','3/4 بوصة':r'(?:ثلاث\w* ا?رباع|3/4)','1 بوصة':'1 بوصه','17 بوصة':'مقاس 17','20 بوصة':'مقاس 20'}
CACHE={}
def cut(l):
    # الفاصل | خارج الأقواس فقط، و\\| داخل النمط تعني «أو»
    out=[''];d=0;i=0
    while i<len(l):
        ch=l[i]
        if l.startswith('\\|',i): out[-1]+='|'; i+=2; continue
        if ch=='(': d+=1
        elif ch==')': d-=1
        if ch=='|' and d==0: out.append('')
        else: out[-1]+=ch
        i+=1
    return out
def find(q,site=None):
    ts=[]
    for t in q.split(' + '):
        t=t.strip()
        if t.startswith('@'): site=t[1:]; continue
        ts.append(t)
    k=(site,tuple(ts))
    if k not in CACHE:
        try: rx=[re.compile(t) for t in ts]
        except re.error as e: raise SystemExit(f'بحث غير صالح: {q} — {e}')
        CACHE[k]=next(((s,n,u) for s,n,u,f in DB if (not site or s==site) and all(r.search(f) for r in rx)),None)
    return CACHE[k]
def rows_():
    load_en(); out=[]; miss=[]
    for ln,l in enumerate(open(H+'/market.txt',encoding='utf-8'),1):
        l=l.strip()
        if not l or l.startswith('#'): continue
        P=cut(l); assert len(P)>=4,(ln,l); p,ar,en,q=P[:4]; opt=p.endswith('?'); p=p.rstrip('?'); dims=[d.split(';') for d in P[4:]]
        for c in itertools.product(*dims):
            a=ar.format(*c); e=en.format(*[en1(x) for x in c]); qq=q
            for i,x in enumerate(c): qq=qq.replace('{%dn}'%i,rf'(?<![\d.]){fold(re.split(" ",x)[0]).replace(".","[. ]")}(?![\d.])').replace('{%dq}'%i,Q.get(x,fold(re.sub(' درجات','',x)).replace('x','[ x*]+'))).replace('{%d}'%i,tok(x))
            hit=find(qq)
            if hit: out.append((p,a,e,hit))
            elif not opt: miss.append((ln,a))
    return out,miss
# ===== التطبيق النهائي على القائمة (بعد توحيد الأسماء في variants.py) =====
def lines(f): return [l.rstrip('\n') for l in open(H+'/'+f,encoding='utf-8') if l.strip() and not l.startswith('#')]
def final(rows):
    """1) توحيد أسماء بيانات المصدر مع الاسم الفعلي في السوق. 2) كل مضاف سابق: دليل من متجر، أو مقاس قياسي، وإلا يُحذف. 3) أصناف المتاجر."""
    load_en(); R={}
    for l in lines('market_ren.txt'):
        o,n,e=l.split('|'); assert o not in R,o; R[o]=(n,e)
    used=set()
    for r in rows:
        if r['ar'] in R: used.add(r['ar']); r['ar'],r['en']=R[r['ar']]
    miss=[o for o in R if o not in used]
    EV=[l.split(' => ',1) for l in lines('market_ev.txt')]; EV=[(re.compile(a),b) for a,b in EV]; out=[];drop=[];hitrx=set()
    mk,mm=rows_(); names={a for _,a,_,_ in mk}
    for r in rows:
        if not r['codes'] and r['ar'] in names: continue   # يأتي من المتجر بدليله
        if not r['codes']:
            for rx,q in EV:
                m=rx.fullmatch(r['ar'])
                if m: break
            else: drop.append(r['ar']); continue
            hitrx.add(rx.pattern)
            if q=='قياسي': r['why']=STD
            else:
                for i,g in enumerate(m.groups()): q=q.replace('{%d}'%i,tok(g))
                h=find(q)
                if not h: drop.append(r['ar']); continue
                r['why']=h[0]; r['url']=h[2]
        out.append(r)
    for p,a,e,h in mk: out.append(dict(p=p,codes=[],ar=a,en=e,why=h[0],tag='',url=h[2]))
    # مقترحات المراجعين (adds.tsv: فئة، عربي، إنجليزي، متجر أو «ويب»، رابط الدليل، عنوان المنتج) ثم تصحيحاتهم (fixes.tsv: قديم، جديد، إنجليزي)
    have={r['ar'] for r in out}
    for l in lines('adds.tsv'):
        p,a,e,w,u,t=l.split('\t')
        if a not in have: have.add(a); out.append(dict(p=p,codes=[],ar=a,en=e,why=w,tag='',url=u))
    for r in out: r['ar']=re.sub(r'(?<=\d )جم\b','جرام',r['ar'])   # وحدة واحدة للجرام
    for r in out:   # كتابة واحدة للكلمة
        for a,b in (('ميكرويف','مايكرويف'),('مكينة','ماكينة'),('كوع هواية','كوع تهوية'),('ويندي dvr','ويندي DVR')): r['ar']=re.sub(r'(?<![\u0621-\u064Aّ])(ل?)'+a,r'\1'+b,r['ar'])
        r['en']=r['en'].replace('Fastenpower','FastenPower').replace('dvr-','DVR-') if r['en'] else r['en']
    FX=dict((x[0],x[1:]) for x in (l.split('\t') for l in lines('fixes.tsv'))); ufx=set(); keep=[]
    for r in out:
        n=0
        while r['ar'] in FX:   # سلسلة تصحيحات قصيرة؛ الدورة خطأ
            n+=1; assert n<6,('دورة تصحيح',r['ar'])
            ufx.add(r['ar']); w,e=FX[r['ar']]
            if w=='-': assert not r['codes'],('حذف صنف له كود قديم يحتاج بديلاً',r['ar']); r=None; break
            same=w==r['ar']; r['ar'],r['en']=w,e
            if same: break
        if r: keep.append(r)
    out=keep; miss+=[o for o in FX if o not in ufx]
    en={r['ar']:r['en'] for r in out if r['en']}   # تحويل بلا إنجليزي = يأخذ إنجليزي الصنف الهدف، والهدف يجب أن يوجد
    for r in out:
        if not r['en']: assert r['ar'] in en,('هدف غير موجود',r['ar']); r['en']=en[r['ar']]
    CT=dict(l.split('\t') for l in lines('cats.tsv'))   # فئة صحّحها المدققون
    for r in out: r['p']=CT.get(r['ar'],r['p'])
    dead=[rx.pattern for rx,_ in EV if rx.pattern not in hitrx]
    return out,dict(ren_miss=miss,market_miss=mm,dropped=drop,dead_rules=dead)
STD='مقاس أو لون قياسي'
if __name__=='__main__':
    o,m=rows_(); print(len(o),'matched',len(m),'missed'); [print('  MISS',*x) for x in m]
