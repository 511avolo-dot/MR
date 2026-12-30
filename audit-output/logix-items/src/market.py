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
AL={'وردي':'(?:وردي|زهري|pink)','لافندر':'(?:لافندر|خزام|lavender)','ورد':'(?:ورد|الورد|rose)','ياسمين':'(?:ياسمين|jasmin)','أصلي':'(?:اصلي|original|عادي)','أزرق':'(?:ازرق|blue)','أحمر':'(?:احمر|red)','أسود':'(?:اسود|سودا|black)','أبيض':'(?:ابيض|بيضا|white|6500)','أصفر':'(?:اصفر|صفرا|yellow|3000)','كريمي':'(?:كريمي|4000)','أخضر':'(?:اخضر|green)','رمادي':'(?:رمادي|رصاصي|gray|grey)','رصاصي':'(?:رصاصي|رمادي)','صنوبر':'(?:صنوبر|pine)','ليمون':'(?:ليمون|حمضيات|lemon)','عود':'(?:عود|oud)','عطور فرنسية':'(?:فرنسيه|french)','فواكه':'(?:فواكه|فروت)','أخضر/أصفر (تأريض)':'اخضر اصفر','مفرد':'(?:مفرد|مفر )','مزدوج':'(?:مجوز|مزدوج|ثنائي)','نعناع':'(?:نعناع|cool)','بني':'(?:بني|خشب|اسبريسو)','أوشن':'اوشن','ثنائي':'(?:ثنائي|مزدوج)','زهور':'(?:زهور|flower|ورود)'}
EN={}
def load_en():
    import variants as V
    EN.update(V.T)
    for l in open(H+'/market_en.txt',encoding='utf-8'):
        if '=' in l: a,b=l.rstrip('\n').split('=',1); EN[a]=b
def en1(v):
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
Q={'تلفون':'(?:تلفون|تليفون)','دش':'دش','كمبيوتر':'كمبيوتر','1/2 بوصة':r'(?:نص|1/2)','3/4 بوصة':r'(?:ثلاث\w* ا?رباع|3/4)','1 بوصة':'1 بوصه','17 بوصة':'مقاس 17','20 بوصة':'مقاس 20'}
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
        rx=[re.compile(t) for t in ts]
        CACHE[k]=next(((s,n,u) for s,n,u,f in DB if (not site or s==site) and all(r.search(f) for r in rx)),None)
    return CACHE[k]
def rows_():
    load_en(); out=[]; miss=[]
    for ln,l in enumerate(open(H+'/market.txt',encoding='utf-8'),1):
        l=l.strip()
        if not l or l.startswith('#'): continue
        P=cut(l); assert len(P)>=4,(ln,l); p,ar,en,q=P[:4]; dims=[d.split(';') for d in P[4:]]
        for c in itertools.product(*dims):
            a=ar.format(*c); e=en.format(*[en1(x) for x in c]); qq=q
            for i,x in enumerate(c): qq=qq.replace('{%dn}'%i,rf'(?<![\d.]){re.split(" ",x)[0].replace(".","[. ]")}(?![\d.])').replace('{%dq}'%i,Q.get(x,fold(re.sub(' درجات','',x)).replace('x','[ x*]+'))).replace('{%d}'%i,tok(x))
            hit=find(qq)
            if hit: out.append((p,a,e,hit))
            else: miss.append((ln,a))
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
    dead=[rx.pattern for rx,_ in EV if rx.pattern not in hitrx]
    return out,dict(ren_miss=miss,market_miss=mm,dropped=drop,dead_rules=dead)
STD='مقاس أو لون قياسي'
if __name__=='__main__':
    o,m=rows_(); print(len(o),'matched',len(m),'missed'); [print('  MISS',*x) for x in m]
