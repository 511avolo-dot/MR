-- =====================================================================
-- نظام 2 — دمج الأصناف المكرّرة في الكتالوج (2026-12-15)
-- =====================================================================
-- بطلب المالك: «لا نبغى نفس الصنف له 14 تسجيل كبند — 14 سجل سعري صح، بس 14 صنف
-- من نفس الصنف مش صح». 38 بطاقة تُدمج في 25 صنفاً باقياً. المصدر: فحص الكتالوج كله
-- بمحرّك المطابقة نفسه (siResolveItem) + تطابق الأسماء بعد التطبيع، ثمّ مراجعة يدويّة:
-- لا يُدمج إلا الاسم المطابق أو المنتج نفسه بكتابة أخرى. ما يختلف بلون/علامة/موديل/
-- جنس/مقاس **لا يُدمج** (درس ألوان حبر 953XL).
--
-- الباقي ← المدموج:
--   LGT-Q0004                ← LGT-Q0001                إنارة LED، نوركو S20، مضاد للتوهج
--   LGT-Q0005                ← LGT-Q0002                إنارة LED، نوركو TL105، متغيرة
--   LGT-Q0006                ← LGT-Q0003                كشاف LED، نوركو MTL، أسود 36°
--   IT-016                   ← IT-Q0014                 تابلت Samsung Tab A9 Plus، 11 بوصة
--   IT-016                   ← IT-Q0011                 تابلت Samsung، A9+، 11 بوصة
--   IT-016                   ← IT-Q0012                 تابلت Samsung، A9+، 11 بوصة
--   CLN-Q0019                ← CLN-Q0003                ترولي نقل، بلاتفورم، 300 كجم
--   BIN-Q0003                ← BIN-Q0006                حاوية قمامة حديد، 4×3 م
--   FAB-Q0024                ← FAB-Q0009                حليب السعودية 1 لتر شد12
--   FAB-Q0022                ← FAB-Q0008                حليب نادك كامل الدسم 12×1 لتر شد10
--   FAB-Q0003                ← FAB-Q0012                سكر أصابع أبيض 500 حم شد24
--   FAB-Q0021                ← FAB-Q0007                لبن مراعي طازج 1 اتر
--   FAB-Q0002                ← FAB-Q0011                زعفران نقيل خيوط 1جم شد12
--   USR-1791977383925-sz8    ← USR-1791977427694-uvy    سلم المنيوم 3 درجات
--   USR-1791977384990-gf4    ← USR-1791977428665-6q2    سلم المنيوم 4 درجات
--   USR-1791977429688-os3    ← USR-1791977385942-gmz    سلم المنيوم 6 درجات
--   G002                     ← E11T                     عصا ممسحة  9 متر
--   PLM-001                  ← PLM-002                  كرسي حمام معلق، Grohe
--   CON-020                  ← CON-Q0002                كفوف فينيل أسود شد 10
--   CON-019                  ← CON-Q0001                ملاعق صغير أسود شاي شد 10
--   IT-005                   ← ELE-012                  لوحة مفاتيح وماوس لاسلكي
--   CIV-016                  ← CIV-Q0001                وزرة فايبر، APG-S15P، 15 سم
--   FUR-010                  ← USR-1791976787390-wp5    كرسي مكتبي بظهر شبكي و مسند للرأس
--   FUR-010                  ← USR-1791976811886-ygp    كرسي مكتبي بظهر شبكي و مسند رأس
--   IT-Q0005                 ← IT-Q0001                 لابتوب HP، Core 5-120U
--   IT-Q0005                 ← IT-Q0003                 لابتوب HP، Core 5-120U
--   IT-Q0006                 ← IT-Q0002                 لوحة مفاتيح وماوس، Dell، لاسلكي
--   IT-Q0006                 ← IT-Q0004                 لوحة مفاتيح وماوس، Dell، لاسلكي
--   IT-012                   ← IT-014                   لابتوب HP Intel Core 5-120U 8GB 512GB SSD 15.6 ب
--   IT-033                   ← USR-1791977543259-yzf    Hp OfficeJet Pro 7720 Ink
--   USR-1785149689937-cg1    ← CLNM-324                 شمع أرضيات 1×4×4 لتر - كويك واكس
--   CLNM-095                 ← CLNM-303                 صابون غسيل اليدين ضاغط ( 500 مل ) lux ( صناعة ال
--   CLNM-Q0008               ← CLNM-Q0011               منظف أرضيات Clean Plus Floor، 4×5 لتر
--   CE-Q0045                 ← CE-Q0014                 مكنسة كهربائية سجاد، C42
--   CE-Q0048                 ← CE-Q0013                 مكنسة كهربائية صناعية شفط ماء، F46F1
--   HVAC-019                 ← HVAC-008                 كبروسر تكييف
--   CLN-027                  ← CLN-168                  رول قماش ابيض ۲۲ ياردة
--   USR-1785149701897-dea    ← USR-1791892391474-oy8    مناديل وجه كلينكس 6*6
--
-- ⚠️ الترتيب مُلزِم: يُشغَّل **بعد نشر** index.html الذي أُزيلت منه الأكواد المدموجة
-- من البذرة (وإلّا يُحييها refreshFromCloud بطاقاتٍ شبحاً).
--
-- ما يفعله (idempotent):
--   ١. نسخة احتياطية مُقفَلة لكل صفّ يُمَسّ.
--   ٢. الأسعار تنتقل للباقي — **لا يُحذف أي سعر** (كل سعرٍ ملاحظة؛ المحرّك يُسقِط المكرّر حساباً).
--   ٣. بنود طلبات الشراء تشير للباقي.
--   ٤. المرادفات تنتقل، واسم المدموج يُحفَظ مرادفاً للباقي (مفاتيح siNormalize من الواجهة).
--   ٥. حذف المدموج + أثر تدقيق.
-- التراجع: proc_catalog_merge_backup_20261215 (عمود row jsonb).
-- =====================================================================
begin;

create table if not exists proc_catalog_merge_backup_20261215 (
  tbl text not null, row jsonb not null, taken_at timestamptz not null default now()
);
-- ⚠️ Supabase تمنح ALL افتراضياً على كل جدول جديد في public — يُسحب في الخطوة نفسها
revoke all on proc_catalog_merge_backup_20261215 from anon, authenticated;
alter table proc_catalog_merge_backup_20261215 enable row level security;

create temp table _m(keep text, absorb text) on commit drop;
insert into _m values
  ('LGT-Q0004','LGT-Q0001'),
  ('LGT-Q0005','LGT-Q0002'),
  ('LGT-Q0006','LGT-Q0003'),
  ('IT-016','IT-Q0014'),
  ('IT-016','IT-Q0011'),
  ('IT-016','IT-Q0012'),
  ('CLN-Q0019','CLN-Q0003'),
  ('BIN-Q0003','BIN-Q0006'),
  ('FAB-Q0024','FAB-Q0009'),
  ('FAB-Q0022','FAB-Q0008'),
  ('FAB-Q0003','FAB-Q0012'),
  ('FAB-Q0021','FAB-Q0007'),
  ('FAB-Q0002','FAB-Q0011'),
  ('USR-1791977383925-sz8','USR-1791977427694-uvy'),
  ('USR-1791977384990-gf4','USR-1791977428665-6q2'),
  ('USR-1791977429688-os3','USR-1791977385942-gmz'),
  ('G002','E11T'),
  ('PLM-001','PLM-002'),
  ('CON-020','CON-Q0002'),
  ('CON-019','CON-Q0001'),
  ('IT-005','ELE-012'),
  ('CIV-016','CIV-Q0001'),
  ('FUR-010','USR-1791976787390-wp5'),
  ('FUR-010','USR-1791976811886-ygp'),
  ('IT-Q0005','IT-Q0001'),
  ('IT-Q0005','IT-Q0003'),
  ('IT-Q0006','IT-Q0002'),
  ('IT-Q0006','IT-Q0004'),
  ('IT-012','IT-014'),
  ('IT-033','USR-1791977543259-yzf'),
  ('USR-1785149689937-cg1','CLNM-324'),
  ('CLNM-095','CLNM-303'),
  ('CLNM-Q0008','CLNM-Q0011'),
  ('CE-Q0045','CE-Q0014'),
  ('CE-Q0048','CE-Q0013'),
  ('HVAC-019','HVAC-008'),
  ('CLN-027','CLN-168'),
  ('USR-1785149701897-dea','USR-1791892391474-oy8');

do $$ begin
  if exists (select 1 from _m where not exists (select 1 from proc_items i where i.code = _m.keep)) then
    raise exception 'كود باقٍ غير موجود — أُلغي الدمج';
  end if;
  if exists (select 1 from _m a join _m b on a.keep = b.absorb) then
    raise exception 'سلسلة دمج (باقٍ مدموج في غيره) — أُلغي الدمج';
  end if;
end $$;

insert into proc_catalog_merge_backup_20261215(tbl,row)
select 'proc_items', to_jsonb(i) from proc_items i join _m on i.code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261215 b where b.tbl='proc_items' and b.row->>'code' = i.code);
insert into proc_catalog_merge_backup_20261215(tbl,row)
select 'proc_history', to_jsonb(h) from proc_history h join _m on h.code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261215 b where b.tbl='proc_history' and (b.row->>'num')::bigint = h.num);
insert into proc_catalog_merge_backup_20261215(tbl,row)
select 'proc_item_aliases', to_jsonb(a) from proc_item_aliases a join _m on a.item_code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261215 b where b.tbl='proc_item_aliases' and b.row->>'id' = a.id::text);
insert into proc_catalog_merge_backup_20261215(tbl,row)
select 'proc_pr_items', to_jsonb(p) from proc_pr_items p join _m on p.item_code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261215 b where b.tbl='proc_pr_items' and b.row->>'id' = p.id::text);

update proc_history h set code = _m.keep from _m where h.code = _m.absorb;
update proc_pr_items p set item_code = _m.keep from _m where p.item_code = _m.absorb;

delete from proc_item_aliases a using _m
where a.item_code = _m.absorb
  and exists (select 1 from proc_item_aliases x where x.item_code = _m.keep
              and x.normalized_alias = a.normalized_alias and coalesce(x.supplier_key,'') = coalesce(a.supplier_key,''));
update proc_item_aliases a set item_code = _m.keep from _m where a.item_code = _m.absorb;

insert into proc_item_aliases(normalized_alias, item_code, original_text, confirmed_by, confirmed_count, supplier_key, source)
-- ⚠️ distinct on: بطاقتان مدموجتان باسمٍ واحد تُنتجان المفتاح نفسه، و`not exists` يُقيَّم قبل
--    الإدراج فيدخل المكرّر في العبارة نفسها فيكسر المفتاح الفريد ويُجهِض الدمج كلّه.
select distinct on (v.norm) v.norm, v.keep, v.orig, 'catalog-merge-2026-12', 1, '', 'merge'
from (values
  ('تابلت samsung tab a9 plus 11 بوصه', 'IT-016', 'تابلت Samsung Tab A9 Plus، 11 بوصة'),
  ('تابلت samsung a9+ 11 بوصه', 'IT-016', 'تابلت Samsung، A9+، 11 بوصة'),
  ('تابلت samsung a9+ 11 بوصه', 'IT-016', 'تابلت Samsung، A9+، 11 بوصة'),
  ('حاويه قمامه حديد 4 3 م', 'BIN-Q0003', 'حاوية قمامة حديد، 4×3 م'),
  ('سكر اصابع ابيض 500 حم شد24', 'FAB-Q0003', 'سكر أصابع أبيض 500 حم شد24'),
  ('زعفران نقيل خيوط 1جم شد12', 'FAB-Q0002', 'زعفران نقيل خيوط 1جم شد12'),
  ('وزره فايبر apg s15p 15 سم', 'CIV-016', 'وزرة فايبر، APG-S15P، 15 سم'),
  ('كرسي مكتبي بظهر شبكي و مسند للراس', 'FUR-010', 'كرسي مكتبي بظهر شبكي و مسند للرأس'),
  ('كرسي مكتبي بظهر شبكي و مسند راس', 'FUR-010', 'كرسي مكتبي بظهر شبكي و مسند رأس'),
  ('لابتوب hp intel core 5 120u 8 جيجا 512 جيجا ssd 15.6 بوصه', 'IT-012', 'لابتوب HP Intel Core 5-120U 8GB 512GB SSD 15.6 بوصة'),
  ('hp officejet pro 7720 حبر', 'IT-033', 'Hp OfficeJet Pro 7720 Ink'),
  ('شمع ارضيات 1 4 4 لتر كويك واكس', 'USR-1785149689937-cg1', 'شمع أرضيات 1×4×4 لتر - كويك واكس'),
  ('صابون غسيل اليدين ضاغط 500 مل lux صناعه المنتج سعودي', 'CLNM-095', 'صابون غسيل اليدين ضاغط ( 500 مل ) lux ( صناعة المنتج سعودي)'),
  ('منظف ارضيات clean plus ارضيه 4 5 لتر', 'CLNM-Q0008', 'منظف أرضيات Clean Plus Floor، 4×5 لتر'),
  ('مكنسه كهرباءه سجاد c42', 'CE-Q0045', 'مكنسة كهربائية سجاد، C42'),
  ('مكنسه كهرباءه صناعيه شفط ماء f46f1', 'CE-Q0048', 'مكنسة كهربائية صناعية شفط ماء، F46F1'),
  ('كبروسر مكيف', 'HVAC-019', 'كبروسر تكييف'),
  ('رول قماش ابيض 22 يارده', 'CLN-027', 'رول قماش ابيض ۲۲ ياردة'),
  ('مناديل وجه كلينكس 6 6', 'USR-1785149701897-dea', 'مناديل وجه كلينكس 6*6')
) as v(norm, keep, orig)
where not exists (select 1 from proc_item_aliases x where x.normalized_alias = v.norm and coalesce(x.supplier_key,'') = '');

do $$ begin
  if exists (select 1 from proc_history h join _m on h.code = _m.absorb) then
    raise exception 'بقي سعر على كود مدموج — أُلغي الدمج';
  end if;
  if exists (select 1 from proc_pr_items p join _m on p.item_code = _m.absorb) then
    raise exception 'بقي بند طلب على كود مدموج — أُلغي الدمج';
  end if;
end $$;
delete from proc_items i using _m where i.code = _m.absorb;

insert into proc_audit_log(action, entity_type, entity_id, new_value, username)
select 'merge', 'item', _m.absorb, jsonb_build_object('into', _m.keep, 'source', 'catalog-duplicates-2026-12'), 'catalog-merge'
from _m
where not exists (select 1 from proc_audit_log l where l.action='merge' and l.entity_type='item' and l.entity_id=_m.absorb);

commit;
