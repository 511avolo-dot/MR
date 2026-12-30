# بلد الصنع: «السعودية» فقط حين يوجد دليل منشور (كتالوج المصنع/المورد أو خبر عن المصنع). ما عداه فارغ.
import re
NOT=r'كبسول|أقراص|موزع|شريط LED|لمبة|كشاف'
RULES=[ # (تعبير على الاسم العربي، الدليل، الرابط)
 (r'\bموبي\b','كتالوج المورد: «صناعة سعودية» لكل منتجات موبي','https://alfaisl.com'),
 (r'\bدافا\b','مصنع دافا السعودي — الموقع الرسمي، وكتالوج مورد: «صناعة سعودية»','https://dafa.com.sa'),
 (r'قو غرين','المصنع السعودي البيئي للمنظفات (الشرقية)','https://gludo.org/en/business-directory/4577-the-saudi-environmental-detergents-factory---gogreen-ksa'),
 (r'برايتكس','الموقع الرسمي: «صنع في المملكة العربية السعودية»','https://britexksa.com'),
 (r'^(?:مسحوق|جل|سائل) غسيل.*(?:تايد|أريال)|^مسحوق غسيل (?:تايد|أريال)|^منعم ملابس داوني|^سائل غسيل صحون فيري','مصنع P&G في الدمام ينتج تايد وأريال وداوني وفيري','https://www.zawya.com/en/press-release/companies-news/procter-and-gambles-dammam-plant-showcases-innovative-manufacturing-capabilities-during-visit-from-minister-of-industry-uvkubv3o'),
 (r'^(?:مسحوق|جل|سائل) غسيل.*برسيل|^شامبو عبايات برسيل|^مطهر داك','مصنع هنكل في الرياض: مسحوق وجل وشامبو عبايات برسيل، ومطهر داك','https://www.zawya.com/en/press-release/companies-news/henkel-launches-cutting-edge-beauty-care-production-facility-in-riyadh-dvykc8pq'),
 (r'^مبيض كلوركس','مصنعا كلوركس في جدة والدمام ينتجان المبيض','https://thecloroxcompany.com/blog/achieving-100-zero-waste-to-landfill-in-dammam-and-jeddah/'),
 (r'^(?:مناديل|ورق مفرش طاولة).*سانيتا','نابكو الوطنية (الدمام/جدة/الرياض) تصنع مناديل سانيتا','https://napconational.com'),
 (r'^مناديل (?:علبة|جيب|ورقية كيس سحب) فاين','مصنع فاين في جدة','https://www.saudigazette.com.sa/article/152636'),
 (r'^مناديل.*مشوار','الشركة السعودية لتحويل الورق (الدمام)','https://www.barchart.com/story/news/34377331/saudi-paper-manufacturing-company-an-integrated-industrial-leader-at-the-heart-of-the-kingdom'),
 (r'الفنار','مصنع الفنار في الرياض ينتج المفاتيح والأفياش وعلب الحديد','https://alfanar.com/manufacturing'),
 (r'كابلات الرياض','مصانع كابلات الرياض','https://www.argaam.com/en/tadawul/tasi/riyadh-cables/profile'),
 (r'سافيتو','مصانع سافيتو في الرياض وجدة والدمام','https://source.thenbs.com/en-us/gb/manufacturer/saveto/xhnap1oitWJDgsz3s4SebC/overview'),
 (r'^(?!شحم|غراء).*نيبرو','مصنع نيبروبلاست في جدة','https://sabic.com/en/hoi/participants/new-products-industries-co-ltd-neproplast'),
 (r'^دهان جوتن إيزي كوت','مصنع جوتن في ينبع للدهانات المائية','https://www.zawya.com/en/press-release/jotun-inaugurates-new-state-of-the-art-paint-factory-in-yanbu-sirs6p4g'),
 (r'^سخان مياه (?:الخزف السعودي|الجزيرة|الوطني)','كتالوج المورد: «صناعة سعودية»','https://masdaralbina.com'),
]
R=[(re.compile(a),b,c) for a,b,c in RULES]
def origin(ar):
    if re.search(NOT,ar): return None
    for rx,why,url in R:
        if rx.search(ar): return 'السعودية',why,url
    return None
