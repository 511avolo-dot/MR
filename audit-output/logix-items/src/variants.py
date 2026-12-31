# توحيد أسماء المواد المتشابهة + استكمال الأحجام والألوان. يُستدعى من build.py قبل دمج الأسماء المتطابقة.
import re,itertools
T={'مل':'ml','لتر':'L','جرام':'g','كجم':'kg','بوصة':'inch','سم':'cm','مم':'mm','مم²':'mm²','واط':'W','أمبير':'A','متر':'m','أونص':'oz','درجات':'Steps','ياردة':'yd','جالون':'gal',
'أسود':'Black','أبيض':'White','أزرق':'Blue','أحمر':'Red','أصفر':'Yellow','أخضر':'Green','رمادي':'Grey','شفاف':'Clear','وردي':'Pink','برتقالي':'Orange','بيج':'Beige','ذهبي':'Gold','بني':'Brown','رصاصي':'Lead Grey','زرقاء':'Blue','بيضاء':'White','سوداء':'Black',
'أزرق (سيان)':'Cyan','أحمر (ماجنتا)':'Magenta','أصفر دافئ':'Warm White',
'لافندر':'Lavender','ياسمين':'Jasmine','ليمون':'Lemon','ورد':'Rose','شمام':'Melon','فراولة':'Strawberry','صنوبر':'Pine','أصلي':'Original','أوركيد':'Orchid','أزهار':'Floral','عود':'Oud','بخور':'Bakhoor','كيوي':'Kiwi','نعناع':'Mint','جريب فروت':'Grapefruit','توت':'Berry','زهور':'Flowers','حمضيات':'Citrus','ماغنوليا':'Magnolia','فانيلا':'Vanilla','مانجو':'Mango','برتقال':'Orange',
'مفرد':'Single','مزدوج':'Double','ثلاثي':'Triple','صغير':'Small','وسط':'Medium','كبير':'Large','صغيرة':'Small','كبيرة':'Large','سلكي':'Wired','لاسلكي':'Wireless'}
def en1(v):
    if v in T: return T[v]
    m=re.fullmatch(r'([\d./×\-]+) (.+)',v)
    if m and m[2] in T: return f'{m[1]} {T[m[2]]}'
    assert not re.search('[\u0600-\u06FF]',v),('ترجمة ناقصة',v); return v
REN=[];GRID=[]
def ren(new,en,*old): REN.extend((o,new,en) for o in old)
def grid(p,ar,en,why,*dims): GRID.append((p,ar,en,why,dims))
S='حجم شائع في السوق'; Z='مقاس قياسي ناقص'; C='لون ناقص'; H='عطر شائع في السوق'
def u(unit,*n): return [f'{x} {unit}' for x in n]

# ===== كيماويات =====
ren('مطهر ديتول 500 مل','Dettol Disinfectant 500 ml','مطهر ديتول أصلي 500 مل')
ren('مطهر ديتول 1 لتر','Dettol Disinfectant 1 L','مطهر ديتول أصلي 1 لتر')
ren('مطهر ديتول 900 مل','Dettol Disinfectant 900 ml','مطهر ديتول صنوبر 900 مل','مطهر ديتول متعدد الأغراض MPC مقاس 900 مل')
ren('مطهر ديتول 4 لتر','Dettol Disinfectant 4 L','مطهر حمامات ديتول محلي 3.78 لتر')
grid('CHM','مطهر ديتول {}','Dettol Disinfectant {}',S,['250 مل','500 مل','750 مل','900 مل','1 لتر','1.8 لتر','2 لتر','3 لتر','4 لتر'])
grid('CHM','صابون يدين ديتول {}','Dettol Hand Wash {}',S,['200 مل','400 مل','1 لتر'])
for a,b in [('470 مل','470 ml'),('950 مل','950 ml'),('1.89 لتر','1.89 L'),('3.78 لتر','3.78 L'),('30 لتر','30 L')]: ren('مبيض كلوركس أصلي '+a,'Clorox Bleach, Original, '+b,'مبيض كلوركس '+a)
grid('CHM','مبيض كلوركس ليمون {}','Clorox Bleach, Lemon, {}',H,['950 مل','1.89 لتر']); grid('CHM','مبيض كلوركس زهور {}','Clorox Bleach, Flowers, {}',H,['1.89 لتر','3.78 لتر'])
grid('CHM','منظف أرضيات كلوركس {}','Clorox Floor Cleaner {}',S,['1.5 لتر','3 لتر'])
grid('CHM','منظف عام كلوركس {}','Clorox General Cleaner {}',S,['470 مل','750 مل'])
F='سائل غسيل صحون فيري '
ren(F+'أصلي 500 مل','Fairy Dishwashing Liquid, Original, 500 ml',F+'500 مل')
ren(F+'أصلي 450 مل','Fairy Dishwashing Liquid, Original, 450 ml',F+'450 مل')
ren(F+'ليمون 900 مل','Fairy Dishwashing Liquid, Lemon, 900 ml',F+'بلس 900 مل')
grid('CHM',F+'ليمون {}','Fairy Dishwashing Liquid, Lemon, {}',S,['400 مل','450 مل','800 مل','900 مل','1 لتر','1.25 لتر','1.5 لتر','2.2 لتر'])
grid('CHM',F+'أصلي {}','Fairy Dishwashing Liquid, Original, {}',S,['450 مل','500 مل','1 لتر','1.5 لتر'])
for a,b in [('100 جرام','100 g'),('110 جرام','110 g'),('240 جرام','240 g'),('260 جرام','260 g'),('9 كجم','9 kg')]: ren('مسحوق غسيل تايد '+a,'Tide Washing Powder '+b,'صابون تايد '+a)
ren('مسحوق غسيل أريال 100 جرام','Ariel Washing Powder 100 g','صابون أريال 100 جرام')
grid('CHM','مسحوق غسيل تايد {}','Tide Washing Powder {}',S,['1.5 كجم','2.25 كجم','3 كجم','6 كجم','9 كجم','10 كجم'])
grid('CHM','مسحوق غسيل أريال {}','Ariel Washing Powder {}',S,['260 جرام','1.5 كجم','2.5 كجم','6 كجم','7 كجم'])
ren('منظف ملابس سائل برسيل 950 مل','Persil Liquid Detergent 950 ml')
grid('CHM','منظف ملابس سائل برسيل {}','Persil Liquid Detergent {}',S,['950 مل','1.8 لتر','2.9 لتر','4.8 لتر'])
ren('منظف مرحاض هاربيك 500 مل','Harpic Toilet Cleaner 500 ml','منظف مرحاض هاربيك باور بلس 500 مل')
grid('CHM','منظف مرحاض هاربيك {}','Harpic Toilet Cleaner {}',S,['500 مل','750 مل','1 لتر'])
ren('منظف مرحاض جيف 750 مل','Jif Toilet Cleaner 750 ml','منظف مرحاض جيف')
ren('كريم تنظيف جيف 500 مل','Jif Cream Cleaner 500 ml','كريم تنظيف أحواض جيف')
grid('CHM','كريم تنظيف جيف {}','Jif Cream Cleaner {}',S,['500 مل','750 مل'])
ren('مطهر أرضيات جنتو لافندر 3 لتر','Gento Floor Disinfectant, Lavender, 3 L','ملمع أرضيات جنتو لافندر 3 لتر')
grid('CHM','مطهر أرضيات جنتو {} 3 لتر','Gento Floor Disinfectant, {}, 3 L',H,['بخور'])
ren('مطهر أرضيات داك 4 لتر','DAC Floor Disinfectant 4 L','منظف ومطهر أرضيات داك 4 لتر')
grid('CHM','مطهر أرضيات داك {} {}','DAC Floor Disinfectant, {}, {}',S,['ورد','لافندر','أزهار','صنوبر','بخور','عود'],['3 لتر']); grid('CHM','مطهر أرضيات داك {} 1.5 لتر','DAC Floor Disinfectant, {}, 1.5 L',S,['ورد','لافندر','صنوبر','بخور']); grid('CHM','مطهر أرضيات داك {} 1 لتر','DAC Floor Disinfectant, {}, 1 L',S,['ورد','لافندر','عود'])
grid('CHM','منظف زجاج داك {}','DAC Glass Cleaner {}',S,['400 مل','650 مل','4 لتر'])
ren('منظف زجاج 4 لتر','Glass Cleaner 4 L','منظف زجاج للتعبئة 1 جالون')
ren('منظف زجاج 250 مل','Glass Cleaner 250 ml','منظف زجاج بخاخ 250 مل')
ren('مطهر أرضيات موبي ورد 3 لتر','Mobi Floor Disinfectant, Rose, 3 L','مطهر موبي 3 لتر')
grid('CHM','مطهر أرضيات موبي {} 3 لتر','Mobi Floor Disinfectant, {}, 3 L',H,['ورد','ليمون','نعناع','توت'])
ren('صابون يدين موبي 450 مل','Mobi Hand Soap 450 ml','صابون يدين موبي 500 مل')
ren('صابون يدين موبي 4 لتر','Mobi Hand Soap 4 L','صابون سائل موبي 4 لتر')
grid('CHM','صابون يدين موبي {}','Mobi Hand Soap {}',S,['300 مل','450 مل','3 لتر'])
ren('منظف متعدد الأغراض موبي 600 مل','Mobi Multi-Purpose Cleaner 600 ml','منظف متعدد الأغراض موبي')
grid('CHM','منظف أفران موبي {}','Mobi Oven Cleaner {}',S,['400 مل','750 مل'])
ren('منظف أفران موبي 400 مل','Mobi Oven Cleaner 400 ml','منظف مطبخ وأفران موبي 400 مل')
L='صابون يدين لوكس '
ren(L+'ياسمين 500 مل','Lux Hand Wash, Jasmine, 500 ml',L+'أصلي 500 مل',L+'مصري 500 مل')
ren(L+'ياسمين 250 مل','Lux Hand Wash, Jasmine, 250 ml',L+'250 مل')
ren(L+'ورد 250 مل','Lux Hand Wash, Rose, 250 ml',L+'وردي 250 مل')
grid('CHM',L+'{} {}','Lux Hand Wash, {}, {}',H,['ياسمين','أوركيد','ورد','نعناع','جريب فروت'],['250 مل','500 مل'])
ren('صابون يدين لايف بوي 200 مل','Lifebuoy Hand Wash 200 ml','صابون يدين لايف بوي انتعاش البرودة 180 مل')
grid('CHM','صابون يدين لايف بوي {}','Lifebuoy Hand Wash {}',S,['200 مل','500 مل','1 لتر'])
ren('ملمع أثاث بليدج أصلي 300 مل','Pledge Furniture Polish, Original, 300 ml','ملمع أثاث بليدج 300 مل')
grid('CHM','ملمع أثاث بليدج {} 300 مل','Pledge Furniture Polish, {}, 300 ml',H,['لافندر','برتقال'])
grid('CHM','معطر جو فريدا {} 460 مل','Freeda Air Freshener, {}, 460 ml',H,['فانيلا','مانجو','عود'])
grid('CHM','معطر جو كوتاج {} 300 مل','Cottage Air Freshener, {}, 300 ml',H,['كيوي'])
ren('معطر جو إيرويك أوتوماتيك لافندر 250 مل','Air Wick Automatic Air Freshener, Lavender, 250 ml','معطر جو إيرويك أوتوماتيك 250 مل')
grid('CHM','معطر جو إيرويك أوتوماتيك {} 250 مل','Air Wick Automatic Air Freshener, {}, 250 ml',H,['لافندر','ورد','حمضيات','توت','ماغنوليا','عود'])
ren('معطر جو أوتوماتيك لافندر 250 مل','Automatic Air Freshener, Lavender, 250 ml','معطر جو أوتوماتيك لافندر')
ren('معطر جو أوتوماتيك ليمون 250 مل','Automatic Air Freshener, Lemon, 250 ml','معطر جو أوتوماتيك ليمون')
for a,b in [('زهور','Flowers'),('توت','Berry'),('خوخ','Peach')]: ren(f'معطر جو {a} 300 مل',f'Air Freshener, {b}, 300 ml',f'معطر جو {a}')
ren('معطر جو ليمون 300 مل','Air Freshener, Lemon, 300 ml','معطر جو ليمون كبير')
grid('CHM','معطر جو {} 300 مل','Air Freshener, {}, 300 ml',H,['لافندر','ورد','ياسمين','عود'])
ren('مزيل دهون داستي 1 لتر','Dasty Degreaser 1 L','منظف داستي كلاسيك','منظف مطبخ داستي أصفر 1 لتر','منظف شامل داستي أصفر 1 لتر')
grid('CHM','مزيل دهون داستي {}','Dasty Degreaser {}',S,['750 مل','1 لتر'])
ren('مزيل دهون زماك 1 لتر','Zamak Degreaser 1 L')
R_='صابون يدين رغوة '
ren(R_+'1 لتر','Foam Hand Soap 1 L',R_+'1 لتر للجهاز',R_+'900 مل')
grid('CHM',R_+'{}','Foam Hand Soap {}',S,['500 مل','1 لتر','4 لتر','5 لتر','20 لتر'])
ren('صابون يدين 4 لتر','Hand Soap 4 L','صابون سائل 4 لتر'); ren('صابون يدين كلين بلس 5 لتر','Clean Plus Hand Soap 5 L','صابون سائل كلين بلس 5 لتر')
grid('CHM','صابون يدين {}','Hand Soap {}',S,['500 مل','4 لتر','5 لتر','20 لتر'])
ren('صابون تنظيف أرضيات دلتا','Delta Floor Soap','صابون سائل أرضيات دلتا')
grid('CHM','معقم يدين {}','Hand Sanitizer {}',S,['100 مل','500 مل','1 لتر','5 لتر'])
ren('أسيد تنظيف 4 لتر','Cleaning Acid 4 L','أسيد تنظيف')
ren('بخاخ مزيل صدأ WD-40 سعة 330 مل','WD-40 Rust Remover Spray 330 ml','بخاخ مزيل صدأ WD-40')
for a in ('100','500'): GRID.append(('CHM',f'بخاخ مزيل صدأ WD-40 سعة {a} مل',f'WD-40 Rust Remover Spray {a} ml',S,()))
OIL=[('أليكانتي','Alicante'),('هارموني','Harmony'),('هيلتون','Hilton'),('أتراكشن','Attraction'),('سيجنتشر','Signature'),('فيس مون','Face Moon'),('إليجنت','Elegant'),('لاكجري','Luxury')]
ren('زيت عطري أروماتيك فيس مون 500 مل','Aromatic Fragrance Oil, Face Moon, 500 ml','زيت عطري أروماتيك فيس مون')
for a,b in OIL:
    ren(f'زيت عطري أروماتيك {a} 1 لتر',f'Aromatic Fragrance Oil, {b}, 1 L',f'معطر أروماتيك {a} 1 لتر')
    for s,e in (('500 مل','500 ml'),('1 لتر','1 L')): GRID.append(('CHM',f'زيت عطري أروماتيك {a} {s}',f'Aromatic Fragrance Oil, {b}, {e}','حجم مقترح',()))
grid('CHM','مطهر درامر {}','Drummer Disinfectant {}',S,['2 لتر','4 لتر'])
grid('CHM','مطهر السيف {}','Al-Saif Disinfectant {}',S,['500 مل','4 لتر'])
# ===== مبيدات =====
P='مبيد حشري بخاخ بيف باف '
ren(P+'300 مل','Pif Paf Insect Spray 300 ml',P.strip())
grid('PST',P+'{}','Pif Paf Insect Spray {}',S,['300 مل','400 مل','600 مل'])
grid('PST','مبيد حشري بخاخ ريد {}','Raid Insect Spray {}',S,['300 مل','400 مل']); grid('PST','مبيد حشري بخاخ ريد بدون رائحة {}','Raid Odorless Insect Spray {}',S,['300 مل','400 مل'])
grid('PST','مبيد صراصير ونمل بخاخ ريد {}','Raid Cockroach & Ant Spray {}',S,['300 مل','400 مل'])
ren('جل صراصير حقنة','Cockroach Gel Syringe','حقنة جل صراصير')
# ===== أدوات تنظيف =====
MC=['أزرق','أخضر','أحمر','أصفر','أبيض']
ren('قماش مايكروفايبر 40×40 سم أزرق','Microfiber Cloth 40×40 cm, Blue','قماش مايكروفايبر 38×40 سم')
ren('قماش مايكروفايبر 30×30 سم أزرق','Microfiber Cloth 30×30 cm, Blue','قماش مايكروفايبر 30×30 سم'); ren('قماش مايكروفايبر 30×40 سم أزرق','Microfiber Cloth 30×40 cm, Blue','قماش مايكروفايبر 30×40 سم')
ren('قماش مايكروفايبر 40×60 سم أزرق','Microfiber Cloth 40×60 cm, Blue','قماش مايكروفايبر ريكسو 40×60 سم')
grid('CLN','قماش مايكروفايبر {} {}','Microfiber Cloth {}, {}',C,['30×30 سم','30×40 سم','40×40 سم','40×60 سم'],MC)
ren('لباد جلي أبيض 17 بوصة','Floor Pad, White, 17 inch','صنفرة تلميع أرضيات بيضاء'); ren('لباد جلي أسود 17 بوصة','Floor Pad, Black, 17 inch','صنفرة تلميع أرضيات سوداء'); ren('لباد جلي Americo مقاس 17 بوصة','Americo Floor Pad 17 inch','قرص جلي Americo مقاس 17 بوصة')
grid('CLN','لباد جلي {} {}','Floor Pad, {}, {}',Z,['أحمر','أبيض','أسود','أخضر'],['13 بوصة','17 بوصة','20 بوصة'])
Q='مساحة أرضيات '
def sq(new,en,*o): ren(Q+new,'Floor Squeegee, '+en,*o)
sq('بلاستيك 35 سم','Plastic, 35 cm','مساحة خشب وبلاستيك 35 سم','مساحة ماء مطاط بعصا 35 سم'); sq('بلاستيك 45 سم','Plastic, 45 cm','مساحة بلاستيك 45 سم'); sq('بلاستيك 55 سم','Plastic, 55 cm','مساحة أرضيات 55 سم','مساحة خشب وبلاستيك 55 سم')
sq('بلاستيك 60 سم','Plastic, 60 cm','مساحة ماء مطاط بعصا 60 سم'); sq('بلاستيك 75 سم','Plastic, 75 cm','مساحة أرضيات 75 سم')
for n in ('35','45','55','75'): sq(f'معدن {n} سم',f'Metal, {n} cm',f'مساحة خشب ومعدن {n} سم')
ren('مساحة أرضيات بلاستيك نيبكو 75 سم','Nipco Plastic Floor Squeegee 75 cm','مساحة أرضيات عريضة نيبكو 75 سم','مساحة بلاستيك نيبكو')
grid('CLN',Q+'بلاستيك {}','Floor Squeegee, Plastic, {}',Z,u('سم',35,45,55,60,75)); grid('CLN',Q+'معدن {}','Floor Squeegee, Metal, {}',Z,u('سم',35,45,55,75)); grid('CLN',Q+'بلجيكية {}','Belgian Floor Squeegee {}',Z,u('سم',35,55,75))
ren('ممسحة زجاج 45 سم','Glass Squeegee 45 cm','ممسحة زجاج ألمنيوم 45 سم'); ren('ممسحة زجاج 25 سم','Glass Squeegee 25 cm','ممسحة زجاج بلاستيك ثابتة 25 سم')
ren('مطاط بديل لممسحة الزجاج 45 سم','Replacement Squeegee Rubber 45 cm','ربلة لمساحة الزجاج')
grid('CLN','مطاط بديل لممسحة الزجاج {}','Replacement Squeegee Rubber {}',Z,u('سم',25,35,45,90)); grid('CLN','ممسحة زجاج {}','Glass Squeegee {}',Z,u('سم',25,35,45))
grid('CLN','أداة توزيع المياه على الزجاج {}','Window Water Applicator {}',Z,u('سم',35,45))
ren('عصا تلسكوبية 9 متر','Telescopic Pole 9 m','عصا ممسحة 9 متر'); grid('CLN','عصا تلسكوبية {}','Telescopic Pole {}',Z,u('متر',2,4,6,9))
for o,n,e in [('مكنسة أرضية شعر بعصا 25 سم','25 سم','25 cm'),('فرشاة كنس ناعمة سوداء بعصا 30 سم','30 سم','30 cm'),('مكنسة بلدية ناعمة سوداء 40 سم','40 سم','40 cm')]: ren('مكنسة ناعمة بعصا '+n,'Soft Broom with Stick '+e,o)
grid('CLN','مكنسة ناعمة بعصا {}','Soft Broom with Stick {}',Z,u('سم',25,30,40,60)); grid('CLN','مكنسة خشنة بعصا {}','Coarse Broom with Stick {}',Z,u('سم',30,40,60))
ren('مكنسة ناعمة بعصا 60 سم','Soft Broom with Stick 60 cm','مكنسة كبيرة ملونة','مكنسة ناعمة كبيرة')
D='ممسحة غبار (دست موب) '
for n in ('40','60','80'): ren(D+n+' سم',f'Dust Mop {n} cm',f'مكنسة قطنية للغبار {n} سم')
ren(D+'60 سم','Dust Mop 60 cm','ممسحة دست موب 60 سم'); grid('CLN',D+'{}','Dust Mop {}',Z,u('سم',40,60,80,100)); grid('CLN','قماش بديل لممسحة الغبار {}','Dust Mop Refill {}',Z,u('سم',40,60,80,100))
ren('ممسحة قطن تايواني كبيرة','Taiwanese Cotton Mop, Large','ممسحة قطن ريكسو تايواني')
ren('ممسحة قطن بعصا وسط','Cotton Mop with Stick, Medium','ممسحة أرضيات وسط 50 بوصة','ممسحة أرضيات قطن 40 سم'); ren('ممسحة قطن بعصا كبير','Cotton Mop with Stick, Large','ممسحة قطن بعصا كبيرة')
grid('CLN','ممسحة قطن بعصا {}','Cotton Mop with Stick, {}',Z,['صغير','وسط','كبير'])
ren('رأس ممسحة قطن 400 جرام','Cotton Mop Head 400 g','رأس ممسحة قطن شعر'); ren('رأس ممسحة قطن 680 جرام (24 أونص)','Cotton Mop Head 680 g (24 oz)','رأس ممسحة قطن 24 أونص')
grid('CLN','رأس ممسحة قطن {}','Cotton Mop Head {}',Z,u('جرام',300,400,500))
ren('إسفنج مع ليفة خشنة','Sponge Scourer','إسفنج تنظيف أواني','سلك مع إسفنج 2 في 1'); ren('إسفنج غسيل صغير','Washing Sponge, Small','إسفنج تنظيف صغير'); ren('إسفنج غسيل كبير','Washing Sponge, Large','إسفنج غسيل')
ren('جاروف مع فرشاة يدوية','Dustpan with Hand Brush','جاروف مع مكنسة يدوية','جاروف بلاستيك مع فرشاة صغيرة')
ren('قماش تنظيف أبيض رول 25 ياردة','White Cleaning Cloth Roll 25 yd','قماش تنظيف مكاتب رول 25 ياردة')
grid('CLN','عبوة بخاخ فارغة {}','Empty Spray Bottle {}',S,['500 مل','750 مل','1 لتر'])
# ===== مستهلكات =====
ren('كيس نفايات 50 جالون أسود','Trash Bag 50 gal, Black','كيس نفايات سميك سابك 50 جالون'); ren('كيس نفايات صغير ملون 15 لتر','Small Coloured Trash Bag 15 L','كيس نفايات ملون 50×60 سم مقاس 15 لتر')
GT=['فينيل أسود','فينيل شفاف','بلاستيك شفاف','نتريل أزرق','نتريل أسود','لاتكس أبيض']; GE=['Vinyl Gloves, Black','Vinyl Gloves, Clear','Plastic Gloves, Clear','Nitrile Gloves, Blue','Nitrile Gloves, Black','Latex Gloves, White']
for a,b in zip(GT,GE): GRID.append(('CON',f'قفازات {a} مقاس S',b+', S',Z,()))
ren('قفازات مطاط يودو مقاس L','Yodo Rubber Gloves, L','قفازات مطاط يودو'); GRID.append(('CON','قفازات مطاط يودو مقاس M','Yodo Rubber Gloves, M',Z,()))
ren('كمامة طبية بيضاء','Medical Face Mask, White','كمامة بيضاء'); grid('CON','كمامة طبية {}','Medical Face Mask, {}',C,['زرقاء','بيضاء','سوداء']); GRID.append(('CON','كمامة N95','N95 Respirator Mask','شائع الاستخدام',()))
ren('كوب ورقي مزدوج 9 أونص','Double-Wall Paper Cup 9 oz','كوب ورقي دبل 9 أونص')
grid('CON','كوب ورقي {}','Paper Cup {}',Z,u('أونص',4,6,8,12,16)); grid('CON','كوب ورقي مزدوج {}','Double-Wall Paper Cup {}',Z,u('أونص',4,8,9,12,16))
ren('صحن بلاستيك الإناء الذهبي 7 بوصة','Golden Vessel Plastic Plate 7 inch','صحن بلاستيك الإناء الذهبي مقاس 7'); grid('CON','صحن بلاستيك الإناء الذهبي {}','Golden Vessel Plastic Plate {}',Z,u('بوصة',7,9,10))
for a,b in [('ملعقة أكل بلاستيك','Plastic Spoon'),('شوكة بلاستيك','Plastic Fork'),('سكين بلاستيك','Plastic Knife')]: GRID.append(('CON',a,b,'شائع الاستخدام',()))
# ===== تقنية: الأحبار بكل ألوانها =====
K=[('أسود','Black'),('أزرق سيان','Cyan'),('أحمر ماجنتا','Magenta'),('أصفر','Yellow')]
I='حبر طابعة '
def color(code,note,en,olds={},sets=(),new=()):
    for a,b in K:
        n=f'{I}{code}{note} {a}'; e=f'{en} {b}'
        o=olds.get(a); 
        if o: ren(n,e,o)
        for s in sets: SETS.append((s,n,e))
        GRID.append(('ITD',n,e,C,()))
SETS=[]
for x in ('117A','953XL'): color('HP '+x,' (طابعة 150/178/179)' if x=='117A' else ' (طابعة 7720/7740)','HP '+x+(' Toner,' if x=='117A' else ' Ink,'),{'أزرق سيان':f'{I}HP {x} سيان','أحمر ماجنتا':f'{I}HP {x} ماجنتا','أسود':f'{I}HP {x} أسود','أصفر':f'{I}HP {x} أصفر'},('طقم حبر طابعة HP 117A أربعة ألوان',) if x=='117A' else ())
color('HP 953',' (طابعة 7720/7740)','HP 953 Ink,')
color('HP 207A',' (طابعة M255)','HP 207A Toner,',sets=('طقم حبر طابعة HP Color LaserJet M255dw',)); color('HP 207X',' (طابعة M255)','HP 207X High-Yield Toner,')
color('HP 203A',' (طابعة M254)','HP 203A Toner,',sets=('طقم حبر طابعة HP LaserJet Pro M254 ألوان',)); color('HP 203X',' (طابعة M254)','HP 203X High-Yield Toner,')
color('HP 3303','','HP Color LaserJet 3303 Toner,',sets=('حبر طابعة HP 3303',))
color('Brother DCP-L3560CDW','','Brother DCP-L3560CDW Toner,',sets=('طقم حبر طابعة Brother DCP-L3560CDW',))
def mono(code,en,*o): 
    ren(f'{I}{code} أسود',en+', Black',*o); GRID.append(('ITD',f'{I}{code} أسود',en+', Black','حجم شائع في السوق',()))
for x,pr in (('26A','M402/M426'),('44A','M15/M28'),('80A','M401/M425'),('83A','M127/M225'),('150A','M111/M141')): mono(f'HP {x} (طابعة {pr})',f'HP {x} Toner for {pr}',f'{I}HP {x} أسود')
for x,pr in (('26X','M402/M426'),('80X','M401/M425'),('83X','M225')): mono(f'HP {x} (طابعة {pr})',f'HP {x} High-Yield Toner for {pr}')
mono('HP 151A (طابعة 4103)','HP 151A Toner for 4103',I+'HP LaserJet MFP 4103 أسود'); mono('HP 151X (طابعة 4103)','HP 151X High-Yield Toner for 4103')
mono('HP W9024MC (طابعة E42540)','HP W9024MC Toner for E42540',I+'HP LaserJet Managed E42540'); mono('متوافق HP W9024MC (طابعة E42540)','Compatible HP W9024MC Toner for E42540',I+'متوافق HP W9024MC أسود')
mono('Canon C-EXV42 (طابعة 2206)','Canon C-EXV42 Toner for 2206',I+'Canon imageRUNNER 2206F')
ren('رام مكتبي DDR3 سعة 4 جيجا','Desktop RAM DDR3 4 GB','رام 4 جيجا'); ren('رام مكتبي DDR3 سعة 8 جيجا','Desktop RAM DDR3 8 GB','رام مكتبي DDR3 مقاس 8 جيجا')
for a,b,ns in [('مكتبي','Desktop',(8,16)),('لابتوب','Laptop',(8,16))]:
    for n in ns: GRID.append(('ITD',f'رام {a} DDR4 سعة {n} جيجا',f'{b} RAM DDR4 {n} GB',S,()))
grid('ITD','شاشة كمبيوتر {}','Computer Monitor {}',S,u('بوصة',22,24,27)); ren('ماوس كمبيوتر سلكي','Computer Mouse, Wired','ماوس كمبيوتر'); grid('ITD','ماوس كمبيوتر {}','Computer Mouse, {}','نوع ناقص',['سلكي','لاسلكي'])
for x in ('CAT6',): GRID+= [('ITD','كيبل شبكة CAT6 UTP','Network Cable CAT6 UTP',S,()),('ITD','رؤوس شبكة RJ45 مقاس CAT6','RJ45 Connectors CAT6',S,())]
for n in ('1','3','5','10'): GRID.append(('ITD',f'كيبل شبكة جاهز CAT6 طول {n} متر',f'CAT6 Patch Cable {n} m',S,()))
# ===== قرطاسية =====
ren('قلم حبر أطلس أزرق','Atlas Ink Pen, Blue','قلم حبر أطلس'); grid('STN','قلم حبر أطلس {}','Atlas Ink Pen, {}',C,['أزرق','أسود','أحمر']); grid('STN','قلم حبر {}','Ink Pen, {}',C,['أزرق','أسود','أحمر']); grid('STN','قلم جاف {}','Ballpoint Pen, {}',C,['أزرق','أسود','أحمر','أخضر'])
ren('قلم تظليل أصفر','Highlighter, Yellow','قلم تظليل'); grid('STN','قلم تظليل {}','Highlighter, {}',C,['أصفر','أخضر','وردي','برتقالي','أزرق']); ren('قلم توقيع أزرق','Signature Pen, Blue','قلم توقيع'); grid('STN','قلم توقيع {}','Signature Pen, {}',C,['أزرق','أسود'])
grid('STN','قلم سبورة {}','Whiteboard Marker, {}',C,['أسود','أزرق','أحمر','أخضر']); grid('STN','ملف بوكس فايل {}','Box File, {}',C,['أحمر','أصفر','أزرق','أسود','أخضر','رمادي']); grid('STN','ملف بوجه شفاف {}','Clear-Face File, {}',C,['أزرق','أسود','أحمر','أخضر','أبيض'])
ren('ورق ملون A4 أصفر','Coloured Paper A4, Yellow','ورق ملون A4'); grid('STN','ورق ملون A4 {}','Coloured Paper A4, {}',C,['أصفر','أزرق','أخضر','وردي']); GRID+= [('STN','ورق تصوير A3','Copy Paper A3',Z,()),('STN','ورق تصوير A5','Copy Paper A5',Z,())]
ren('ملاحظات لاصقة Post-it مقاس 3×3 بوصة','Post-it Sticky Notes 3×3 inch'); GRID.append(('STN','ملاحظات لاصقة Post-it مقاس 3×5 بوصة','Post-it Sticky Notes 3×5 inch',Z,()))
# ===== كهرباء =====
WC=['أحمر','أسود','أزرق','أصفر','أخضر']
for n in ('1.5','2.5','4','6','10'): ren(f'سلك نحاس مفرد {n} مم² أحمر',f'Single Copper Wire {n} mm², Red',f'سلك نحاس مفرد {n} مم²')
grid('ELE','سلك نحاس مفرد {} {}','Single Copper Wire {}, {}',C,u('مم²','1.5','2.5','4','6','10','16'),WC)
for n in ('14','12','10','8','6'):
    ren(f'سلك كابلات الرياض THHN رقم {n} أحمر',f'Riyadh Cables THHN Wire No. {n}, Red',f'سلك كابلات الرياض THHN رقم {n}')
    for c in WC: GRID.append(('ELE',f'سلك كابلات الرياض THHN رقم {n} {c}',f'Riyadh Cables THHN Wire No. {n}, {T[c]}',C,()))
for n in ('2×1.5','2×2.5','2×4','3×1.5','3×2.5','3×4','3×6'): GRID.append(('ELE',f'سلك مبروم وطني {n} مم²',f'National Twisted Cable {n} mm²',Z,()))
for n in (10,16,20,25,32,40,63): ren(f'قاطع كهربائي مفرد {n} أمبير',f'Circuit Breaker, 1-Pole, {n} A',f'قاطع كهربائي {n} أمبير')
for a,b,ns in [('مفرد','1-Pole',(10,16,20,25,32,40,50,63)),('ثلاثي','3-Pole',(16,20,25,32,40,50,63,80,100))]:
    for n in ns: GRID.append(('ELE',f'قاطع كهربائي {a} {n} أمبير',f'Circuit Breaker, {b}, {n} A',Z,()))
ren('قاطع تسرب أرضي RCD بقوة 40 أمبير','RCD Earth Leakage Breaker 40 A','قاطع حماية من التسرب الأرضي RCD')
for n in (25,40,63): GRID.append(('ELE',f'قاطع تسرب أرضي RCD بقوة {n} أمبير',f'RCD Earth Leakage Breaker {n} A',Z,()))
for a,b,g in [('ماسورة كهرباء إيجا','Ega Conduit Pipe','f'),('جلبة ماسورة كهرباء إيجا','Ega Conduit Coupling','f'),('ملبوش ماسورة كهرباء إيجا','Ega Conduit Adaptor','m')]:
    old='سوداء' if g=='f' else 'أسود'
    for n in (20,25,32):
        ren(f'{a} {n} مم أسود',f'{b} {n} mm, Black',f'{a} {old} {n} مم')
        for c in ('أسود','أبيض'): GRID.append(('ELE',f'{a} {n} مم {c}',f'{b} {n} mm, {T[c]}',Z,()))
ren('شطرطون كهرباء أسود','Electrical Tape, Black','شريط لاصق كهرباء'); grid('ELE','شطرطون كهرباء {}','Electrical Tape, {}',C,['أسود','أحمر','أزرق','أصفر','أخضر','أبيض'])
LT=[('مفتاح مفرد لجراند','Legrand Switch, Single'),('مفتاح مزدوج لجراند','Legrand Switch, Double'),('مفتاح ثلاثي لجراند','Legrand Switch, Triple'),('مفتاح سخان لجراند','Legrand Heater Switch'),('مفتاح مكيف لجراند','Legrand AC Switch'),('فيش لجراند 7×14 سم','Legrand Socket 7×14 cm')]
ren('مفتاح مزدوج لجراند ذهبي','Legrand Switch, Double, Gold','مفتاح ثنائي لجراند ذهبي')
for c in ('ذهبي','بني','رصاصي','أبيض'):
    ren(f'فيش لجراند 7×14 سم {c}',f'Legrand Socket 7×14 cm, {T[c]}',f'فيش لجراند {c} 7×14 سم')
    for a,b in LT: GRID.append(('ELE',f'{a} {c}',f'{b}, {T[c]}',C,()))
ren('مفتاح مزدوج الفنار بيانو أسود','Alfanar Piano Switch, Double, Black','مفتاح مجوز الفنار بيانو أسود'); GRID.append(('ELE','مفتاح مفرد الفنار بيانو أسود','Alfanar Piano Switch, Single, Black','نوع ناقص',()))
ren('مفتاح مزدوج بيلانكو أبيض 16 أمبير 7×7 سم','Bilanko Switch, Double, White, 16 A, 7×7 cm','مفتاح مجوز بيلانكو أبيض 16 أمبير 7×7 سم'); GRID+= [('ELE','مفتاح ثلاثي بيلانكو أبيض 16 أمبير 7×7 سم','Bilanko Switch, Triple, White, 16 A, 7×7 cm','نوع ناقص',()),('ELE','فيش مزدوج بيلانكو أبيض مع مفتاح 13 أمبير 7×14 سم','Bilanko Switched Socket, Double, White, 13 A, 7×14 cm','نوع ناقص',())]
ren('فلور بوكس مزدوج','Floor Box, Double','فلور بوكس مجوز'); ren('غطاء فلور بوكس مزدوج','Floor Box Cover, Double','غطاء فلور بوكس مجوز')
ren('توصيلة كهرباء 4 مخارج 3 متر','Extension Cord, 4 Outlets, 3 m','توصيلة كهرباء 4 مخارج')
for o in (4,5,6):
    for m in (3,5): GRID.append(('ELE',f'توصيلة كهرباء {o} مخارج {m} متر',f'Extension Cord, {o} Outlets, {m} m',Z,()))
grid('ELE','توصيلة بكرة {}','Cable Reel {}',Z,u('متر',25,50))
ren('رابط كابلات بلاستيك أبيض 20 سم','Cable Tie, White, 20 cm','رابط كابلات بلاستيك'); grid('ELE','رابط كابلات بلاستيك {} {}','Cable Tie, {}, {}',Z,['أبيض','أسود'],u('سم',10,20,30,40))
GRID+= [('ELE','بطارية C','Battery C',Z,()),('ELE','بطارية D','Battery D',Z,()),('ELE','بطارية قرص CR2032','Coin Battery CR2032',Z,())]
for n in (20,25,32): GRID.append(('ELE',f'قفيز ماسورة حديد طرف واحد {n} مم',f'Steel Conduit Saddle, One Hole, {n} mm',Z,()))
for n in ('1/2','3/4','1'): GRID.append(('ELE',f'كلبس ماسورة EMT حديد فتحة واحدة {n} بوصة',f'EMT Steel Conduit Clip, One Hole, {n} inch',Z,()))
grid('ELE','ماسورة ديكور لاصقة {}','Self-Adhesive Cable Trunking {}',Z,u('مم',16,25,40)); grid('ELE','لي كهرباء أحمر {}','Flexible Conduit, Red, {}',Z,u('مم',16,20,25))
# ===== إضاءة =====
LC=['أبيض','أصفر']
ren('لمبة LED 9 واط أبيض','LED Bulb 9 W, White','لمبة LED مقاس 9 واط'); ren('لمبة LED 18 واط أبيض','LED Bulb 18 W, White','لمبة LED مقاس 18 واط'); ren('لمبة LED 12 واط أبيض','LED Bulb 12 W, White','لمبة LED كروية أبيض 12 واط')
grid('LGT','لمبة LED {} {}','LED Bulb {}, {}',Z,u('واط',5,7,9,12,15,18),LC)
for n in (60,120): ren(f'لمبة أنبوب LED {n} سم أبيض',f'LED Tube {n} cm, White',f'أنبوب LED مقاس {n} سم')
grid('LGT','لمبة أنبوب LED {} {}','LED Tube {}, {}',C,u('سم',60,120),LC)
ren('كشاف LED خارجي 50 واط أبيض','Outdoor LED Floodlight 50 W, White','كشاف LED خارجي 50 واط'); ren('كشاف LED خارجي 200 واط أبيض','Outdoor LED Floodlight 200 W, White','كشاف LED خارجي أسود 200 واط'); ren('كشاف LED خارجي 100 واط أصفر','Outdoor LED Floodlight 100 W, Yellow','كشاف LED أصفر مقاوم للماء 100 واط'); ren('كشاف LED خارجي 100 واط أخضر','Outdoor LED Floodlight 100 W, Green','كشاف LED أخضر مقاوم للماء 100 واط'); ren('كشاف LED خارجي 100 واط ملون RGB','Outdoor LED Floodlight 100 W, RGB','كشاف LED ملون RGB مقاوم للماء 100 واط')
grid('LGT','كشاف LED خارجي {} {}','Outdoor LED Floodlight {}, {}',Z,u('واط',10,20,30,50,100,150,200),LC)
ren('لمبة سقف LED COB 30 واط أصفر','LED COB Downlight 30 W, Yellow','لمبة سقف LED COB أصفر دافئ 30 واط'); ren('لمبة سقف LED COB 7 واط أصفر','LED COB Downlight 7 W, Yellow','لمبة سقف LED COB أصفر دافئ 7 واط 3 بوصة')
grid('LGT','لمبة سقف LED COB {} {}','LED COB Downlight {}, {}',Z,u('واط',7,12,20,30),LC)
for n in ('30×30','30×60','60×60','60×120'): GRID.append(('LGT',f'لوحة إنارة LED داخلية {n} سم',f'Indoor LED Panel {n} cm',Z,()))
ren('شريط LED أبيض 220 فولت','LED Strip, White, 220 V','شريط LED زينة داخلي 220 فولت','شريط LED مخفي')
for c,e in (('أبيض','White'),('أصفر','Yellow'),('ملون RGB','RGB')): GRID.append(('LGT',f'شريط LED {c} 220 فولت',f'LED Strip, {e}, 220 V',C,()))
# ===== سباكة =====
IN=['1/2','3/4','1','1-1/4','1-1/2','2']
for a,b in [('كوع حديد','Steel Elbow'),('تي حديد','Steel Tee'),('جلبة حديد','Steel Socket'),('نبل حديد','Steel Nipple'),('شد وصل حديد','Steel Union'),('سدة حديد','Steel Plug'),('كلبس حديد','Steel Pipe Clamp')]:
    for n in IN: GRID.append(('PLM',f'{a} {n} بوصة',f'{b} {n} inch',Z,()))
ren('نقاصة حديد 1×3/4 بوصة','Steel Reducer 1×3/4 inch','نقاصة حديد')
for n in ('3/4×1/2','1×1/2','1×3/4'): GRID.append(('PLM',f'نقاصة حديد {n} بوصة',f'Steel Reducer {n} inch',Z,()))
for a,b in [('ماسورة صرف UPVC','UPVC Drain Pipe'),('كوع صرف UPVC','UPVC Drain Elbow'),('تي صرف UPVC','UPVC Drain Tee'),('جلبة صرف UPVC','UPVC Drain Socket')]:
    if a.startswith('ماسورة'): ren(f'{a} 4 بوصة',f'{b} 4 inch',f'{a} مقاس 4 بوصة')
    for n in ('2','3','4','6'): GRID.append(('PLM',f'{a} {n} بوصة',f'{b} {n} inch',Z,()))
for n in IN: GRID.append(('PLM',f'محبس إيطالي {n} بوصة',f'Italian Valve {n} inch',Z,()))
for n in ('1/2','3/4'): GRID.append(('PLM',f'بزبوز إيطالي {n} بوصة',f'Italian Bib Tap {n} inch',Z,()))
for a,b,ns in [('لي سخان','Heater Hose',(40,50,60,80,100)),('لي مغسلة','Washbasin Hose',(40,50,60)),('لي خلاط','Mixer Hose',(40,50,60))]:
    if a=='لي خلاط': ren('لي خلاط 50 سم','Mixer Hose 50 cm','لي خلاط')
    for n in ns: GRID.append(('PLM',f'{a} {n} سم',f'{b} {n} cm',Z,()))
for a,b,ns in [('سخان مياه الخزف السعودي','Saudi Ceramics Water Heater',(30,50,80,100)),('سخان مياه كهربائي','Electric Water Heater',(30,50,80,100)),('خزان مياه','Water Tank',(1000,2000,3000,5000,10000))]:
    for n in ns: GRID.append(('PLM',f'{a} {n} لتر',f'{b} {n} L',S,()))
for n in ('1/2','1','1.5','2'): GRID.append(('PLM',f'مضخة مياه {n} حصان',f'Water Pump {n} HP',Z,()))
ren('كلبس مسمار ألماني 1 بوصة','German Nail Clip 1 inch','كلبس مسمار لماسورة حار 1 بوصة')
for n in ('1/2','3/4','1','2'): GRID.append(('PLM',f'كلبس مسمار ألماني {n} بوصة',f'German Nail Clip {n} inch',Z,()))
for n in ('10×10','15×15','20×20'): GRID.append(('PLM',f'صفاية بلاستيك {n} سم',f'Plastic Floor Drain {n} cm',Z,()))
ren('خرطوم مياه طول 500 متر','Water Hose, 500 m','خرطوم مياه 500 متر')
for n in (25,50): GRID.append(('PLM',f'خرطوم مياه طول {n} متر',f'Water Hose, {n} m',Z,()))
ren('هوز هراب 1-1/4 بوصة','Trap Hose 1-1/4 inch','هوز هراب مغسلة 1-1/4 بوصة','لي جرجور مغسلة 1-1/4 بوصة')
# ===== تكييف =====
for n in ('1/4','3/8','1/2','5/8','3/4','7/8'): GRID.append(('HVC',f'ماسورة نحاس تكييف {n} بوصة',f'AC Copper Pipe {n} inch',Z,()))
ren('ماسورة نحاس تكييف 1/2 بوصة','AC Copper Pipe 1/2 inch','ماسورة نحاس تكييف'); ren('كباستور تشغيل مكيف 45 ميكروفاراد','AC Run Capacitor 45 µF','كباستور تشغيل مكيف')
for n in (5,25,30,35,40,45,50,60): GRID.append(('HVC',f'كباستور تشغيل مكيف {n} ميكروفاراد',f'AC Run Capacitor {n} µF',Z,()))
for n in (15,20,25,30,40,50): GRID.append(('HVC',f'مروحة شفط {n} سم',f'Exhaust Fan {n} cm',Z,()))
ren('مروحة شفط 15 سم','Exhaust Fan 15 cm','مروحة شفط دائرية 15 سم'); ren('مروحة شفط حديد 60×60 سم','Steel Exhaust Fan 60×60 cm','مروحة شفط حديد 60×60 سم 220 فولت','مروحة شفط حديد')
GRID+= [('HVC','فريون R32','Refrigerant R32',S,()),('HVC','فريون R404A','Refrigerant R404A',S,())]
# ===== مدني ودهانات وعدد =====
for n in ('1','1-1/2','2','2-1/2','3'): GRID.append(('CIV',f'مسمار جبس أسود {n} بوصة',f'Drywall Screw, Black, {n} inch',Z,()))
for n in (6,8,10,12): GRID.append(('CIV',f'خابور جدار {n} مم',f'Wall Plug {n} mm',Z,()))
for n in ('1/2','3/4','1','1-1/2','2'): GRID.append(('CIV',f'برغي ذاتي الحفر فاستن باور مجلفن {n} بوصة',f'FastenPower Self-Drilling Screw, Galvanized, {n} inch',Z,()))
for n in ('2.5','4','5','6'): GRID.append(('CIV',f'مسمار صلب أزرق {n} سم',f'Blue Concrete Nail {n} cm',Z,()))
for n in (60,80,100,120,150,220,400): GRID.append(('CIV',f'ورق صنفرة {n}',f'Sandpaper {n} Grit',Z,()))
ren('سيليكون ألماني شفاف','German Silicone, Clear','سيليكون ألماني GP شفاف'); grid('CIV','سيليكون ألماني {}','German Silicone, {}',C,['شفاف','أبيض','أسود','رمادي','بيج','بني'])
ren('أسمنت أسود كيس','Black Cement, Bag','أسمنت'); GRID.append(('CIV','أسمنت أبيض كيس','White Cement, Bag','نوع ناقص',()))
GRID+= [('CIV','لوح جبس كناوف عادي 3000×1200 مم','Knauf Gypsum Board, Standard, 3000×1200 mm','نوع ناقص',()),('CIV','لوح جبس كناوف مقاوم للرطوبة 3000×1200 مم','Knauf Gypsum Board, Moisture-Resistant, 3000×1200 mm','نوع ناقص',())]
ren('رولة دهان 4 بوصة','Paint Roller 4 inch','رولة دهان صغيرة')
for n in (4,7,9): GRID.append(('PNT',f'رولة دهان {n} بوصة',f'Paint Roller {n} inch',Z,()))
ren('شريط لاصق دهانات 2 بوصة','Masking Tape 2 inch','شريط لاصق دهانات أبيض 2 بوصة')
for n in (1,2): GRID.append(('PNT',f'شريط لاصق دهانات {n} بوصة',f'Masking Tape {n} inch',Z,()))
ren('سكين معجون 5 بوصة','Putty Knife 5 inch','سكين معجون مقاس 5')
for n in (2,3,4,5,6): GRID.append(('PNT',f'سكين معجون {n} بوصة',f'Putty Knife {n} inch',Z,()))
GRID.append(('PNT','دهان أرصفة جوتن أصفر','Jotun Curb Paint, Yellow',C,()))
for n in (6,8,12,14,16): ren(f'ريشة دريل حديد {n} مم',f'Metal Drill Bit {n} mm',f'ريشة دريل {n} مم')
ren('ريشة دريل جدار 10 مم','Masonry Drill Bit 10 mm','ريشة دريل جدار صيني 10 مم')
for a,b,ns in [('حديد','Metal',(3,4,5,6,8,10,12,14,16)),('جدار','Masonry',(6,8,10,12,14,16))]:
    for n in ns: GRID.append(('TLS',f'ريشة دريل {a} {n} مم',f'{b} Drill Bit {n} mm',Z,()))
ren('قرص قص جريندر 4.5 بوصة','Grinder Cutting Disc 4.5 inch','قرص جريندر 4.5 بوصة')
for a,b in [('قص','Cutting'),('جلخ','Grinding')]:
    for n in ('4.5','7','9'): GRID.append(('TLS',f'قرص {a} جريندر {n} بوصة',f'Grinder {b} Disc {n} inch',Z,()))
ren('مفك عادي وسط','Flat Screwdriver, Medium','مفك عادي ثقيل وسط')
for a,b in [('عادي','Flat'),('مربع','Phillips')]:
    for c in ('صغير','وسط','كبير'): GRID.append(('TLS',f'مفك {a} {c}',f'{b} Screwdriver, {T[c]}',Z,()))
for n in (3,4,5,6,8): 
    for a,b in [('متحرك','Swivel'),('ثابت','Fixed')]: GRID.append(('TLS',f'كفر عربة تحميل {a} {n} بوصة',f'Trolley Castor, {b}, {n} inch',Z,()))
ren('شريط قياس (متر) 5 متر','Measuring Tape 5 m','شريط قياس (متر)')
for n in (3,5,8): GRID.append(('TLS',f'شريط قياس (متر) {n} متر',f'Measuring Tape {n} m',Z,()))
ren('سلم ألمنيوم 5 درجات','Aluminium Ladder, 5 Steps','سلم ألمنيوم حرف A مقاس 5 درجات'); ren('سلم ألمنيوم 10 درجات','Aluminium Ladder, 10 Steps','سلم 10 درجات','سلم ألمنيوم حرف A ارتفاع 3 متر')
for n in (3,4,5,6,7,8,10,12): GRID.append(('TLS',f'سلم ألمنيوم {n} '+('درجات' if n<11 else 'درجة'),f'Aluminium Ladder, {n} Steps',Z,()))
for n in (8,10,12): GRID.append(('TLS',f'مفتاح إنجليزي {n} بوصة',f'Adjustable Wrench {n} inch','شائع الاستخدام',()))
for n in (12,18,24): GRID.append(('TLS',f'مفتاح مواسير {n} بوصة',f'Pipe Wrench {n} inch','شائع الاستخدام',()))
# ===== سلامة وسلال ومياه =====
for a in ('بودرة','CO2 مقاس'): pass
ren('طفاية حريق CO2 وزن 6 كجم','CO2 Fire Extinguisher 6 kg','طفاية حريق CO2 مقاس 6 كجم')
for n in (2,5,6): GRID.append(('SAF',f'طفاية حريق CO2 وزن {n} كجم',f'CO2 Fire Extinguisher {n} kg',S,()))
for n in (1,2,4,6,9,12): GRID.append(('SAF',f'طفاية حريق بودرة {n} كجم',f'Powder Fire Extinguisher {n} kg',S,()))
ren('خوذة سلامة أصفر','Safety Helmet, Yellow','خوذة سلامة'); grid('SAF','خوذة سلامة {}','Safety Helmet, {}',C,['أصفر','أبيض','أزرق','أحمر','أخضر','برتقالي'])
ren('سترة عاكسة أصفر','Reflective Vest, Yellow','سترة عاكسة'); grid('SAF','سترة عاكسة {}','Reflective Vest, {}',C,['أصفر','برتقالي']); ren('نظارة سلامة شفاف','Safety Goggles, Clear','نظارة سلامة'); grid('SAF','نظارة سلامة {}','Safety Goggles, {}',C,['شفاف','أسود'])
for n in (120,240,360,660,1100): GRID.append(('BIN',f'حاوية نفايات بلاستيك بعجلات {n} لتر',f'Wheeled Plastic Waste Container {n} L',S,()))
for n in (10,20,30,50): GRID.append(('BIN',f'سلة نفايات ستيل بدواسة {n} لتر',f'Steel Pedal Bin {n} L',S,()))
for n in (30,50,70,100): GRID.append(('BIN',f'حاوية نفايات بلاستيك بدواسة {n} لتر',f'Plastic Pedal Bin {n} L',S,()))
for a in ('200 مل','330 مل','600 مل','1.5 لتر'): GRID.append(('FNB','مياه نوفا '+a,'Nova Water '+en1(a),S,())); GRID.append(('FNB','مياه شرب '+a,'Drinking Water '+en1(a),S,()))
for n in (1,2,5,10): GRID.append(('FNB',f'سكر الأسرة أبيض {n} كجم',f'Al Osra White Sugar {n} kg',S,()))

ren('فيش 13 أمبير 7×7 سم','Socket 13 A, 7×7 cm','بريزة 13 أمبير 7×7 سم'); ren('فيش 13 أمبير 7×14 سم','Socket 13 A, 7×14 cm','بريزة 13 أمبير 14×7 سم'); ren('فيش مقاوم للماء','Waterproof Socket','بريزة مقاومة للماء')
ren('مفتاح إنارة مفرد أبيض','Light Switch, Single, White','مفتاح إنارة'); grid('ELE','مفتاح إنارة {} أبيض','Light Switch, {}, White','نوع ناقص',['مفرد','مزدوج','ثلاثي'])
ren('زيت عطري 1 لتر (أي ماركة)','Fragrance Oil 1 L (Any Brand)','زيت عطري لمعطر جو مركزي 1 لتر')
ren('معطر جو فورسان ديلوكس 125 مل','Forsan Deluxe Air Freshener 125 ml','معطر فورسان ديلوكس 125 مل')
ren('منظف متعدد الأغراض ديفينس 1 لتر','Defense Multi-Purpose Cleaner 1 L','منظف شامل ديفينس 1 لتر')
WORDS=[('مطهر أرضيات ','مطهر ','Floor Disinfectant','Disinfectant'),('معقم ومطهر ','مطهر ',None,None),('منظف عام ','منظف متعدد الأغراض ','General Cleaner','Multi-Purpose Cleaner'),('صابون يدين (?!رغوة)','صابون يدين سائل ','Hand Soap','Liquid Hand Soap')]
BR=set('كابلات الرياض 3M مونو يال باتكس أريستون نابكو سلايل سكوت أفينو زادو ويتي هامر هومي لومر أم سيل دافا أور كلين بلس روزيت لاكسي فيرلي العملاق موبي داك ديكسي أسيل الندى سانتكس دكتور ويندولين بريق جرين سيل إيرويك كوتاج فريدا الرحاب لامونت بنافع ألما فلوريت رحال هاندي ديتول لوكس حلا فاين سانيتا سوبر تاول سايا بوابة هومي سيتي جلانس زهرة ساندي كومفورت لنا مشوار ممتعة سنا كلينكس SPC PRO نجد مسايا لوليت رويال جود سندس جولدن بوينو هلا وايبر كينزا سيفين نيبكو نيسكو دوراسيل الفنار سامسونج TwinMos روكو أطلس ألماني إيطالي كنزوا الواحة أبرو M3 تايواني HS 2 بوصة فيشر دكسا ريكس راف الشبح ماكس KC باكستانية Americo الثعلب بلجيكية تركي ناردن هيلتي نوفا سكاي الخزف السعودي إسباني ميلان دروبس فيكوا كروم فيبروسايد أرس شوت ريد بيف باف جسرين القحطاني لؤلؤة يودو جروهي كوستماخ هاجر بات'.split())
def apply(rows,sel_any=True):
    ix={}
    for r in rows: ix.setdefault(r['ar'],[]).append(r)
    done=set(); miss=[]
    # الأطقم الملونة: كود الطقم يُربط بكل لون
    codes={}
    for s,n,e in SETS:
        for r in ix.get(s,[]): codes.setdefault(n,[]).extend(r['codes'])
    dropn={s for s,_,_ in SETS}
    out=[r for r in rows if r['ar'] not in dropn]
    for o,n,e in REN:
        if o not in ix: miss.append(o); continue
        for r in ix[o]: r['ar'],r['en']=n,e
    have={r['ar'] for r in out}
    for p,ar,en,why,dims in GRID:
        for c in (itertools.product(*dims) if dims else [()]):
            a=ar.format(*c) if c else ar; e=en.format(*[en1(x) for x in c]) if c else en
            if a not in have: have.add(a); out.append(dict(p=p,codes=list(codes.get(a,[])),ar=a,en=e,why=why,tag=''))
            elif a in codes: 
                r=next(z for z in out if z['ar']==a); r['codes']+=[x for x in codes[a] if x not in r['codes']]
    for r in out:
        for o,n,eo,en in WORDS:
            if re.match(o,r['ar']):
                r['ar']=re.sub('^'+o,n,r['ar'])
                if eo and eo in r['en']: r['en']=r['en'].replace(eo,en)
    # كلمة «مقاس» قبل السعة أو الوزن أو القدرة
    U=[('لتر|مل|جالون|جيجا','سعة'),('كجم|جرام','وزن'),('طن','حمولة'),('واط|كيلوواط|حصان|KVA','قدرة'),('أمبير','قوة'),('فولت','جهد')]
    for r in out:
        for un,w in U: r['ar']=re.sub(rf' مقاس (?=[\d.,/\-]+ (?:{un})(?:\s|$))',f' {w} ',r['ar'])
    return out,miss
CS=set('أسود أبيض أزرق أحمر أصفر أخضر رمادي شفاف وردي برتقالي بيج بني ذهبي رصاصي لافندر ياسمين ليمون ورد توت خوخ زهور عود'.split())
GEN={'منظف أرضيات 4 لتر','شامبو ملابس 30 لتر','منعم ملابس وردي 30 لتر'}   # اسم عام يقابله أسماء بماركات
def anybrand(rows):
    tk=lambda s:set(s.replace('(',' ').replace(')',' ').split())
    base=lambda s:(re.sub(r'\s+',' ',re.sub(r'[\d./×\-]+ ?(?:مل|لتر|جرام|كجم|بوصة|سم|مم²?|واط|أمبير|متر|جيجا)|\b[SMLX]+$','',' '.join(w for w in s.split() if w not in CS)))).strip()
    by={}
    for r in rows: by.setdefault(r['p'],[]).append((r,tk(r['ar'])))
    n=0
    for l in by.values():
        fam=set()
        for r,x in l:
            if x&(BR-{'2','بوصة'}) or 'أي ماركة' in r['ar'] or 'فيري' in x: continue
            if any(x<y and (y-x)<=BR and (y-x)&(BR-{'2','بوصة'}) for q,y in l if q is not r): fam.add(base(r['ar']))
        for r,x in l:
            if (base(r['ar']) in fam and 'فيري' not in x or r['ar'] in GEN) and 'أي ماركة' not in r['ar']: r['ar']+=' (أي ماركة)'; r['en']+=' (Any Brand)'; n+=1
    return n
