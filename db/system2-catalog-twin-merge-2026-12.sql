-- =====================================================================
-- نظام 2 — دمج توائم الكتالوج كما قرّرها ملف أصناف ERP (2026-12-13)
-- =====================================================================
-- ملف الإكسل الذي ضبطه المالك دمج أربعة أزواج: الباقي ← المدموج فيه
--   ELE-020 ← ELE-024  (ماسورة إيجا 25 ملي)
--   ELE-021 ← ELE-026  (جلبة إيجا 25 ملي)
--   ELE-022 ← ELE-025  (ملبوش إيجا 25 ملي)
--   IT-019  ← IT-Q0013 (طقم حبر HP 150NW)
--
-- ⚠️ الترتيب مُلزِم: يُشغَّل **بعد نشر** index.html الذي أُزيلت منه الأكواد
-- المدموجة من البذرة. قبل النشر، حذف الصنف من السحابة يُحييه من بذرة الملف
-- (refreshFromCloud يدمج كل صنف بذرة ليس له نظير سحابيّ) فيظهر بطاقةً شبحاً.
--
-- ما يفعله (idempotent — إعادة تشغيله بعد نجاحه لا تفعل شيئاً):
--   ١. نسخة احتياطية مُقفَلة لكل صفّ يُمَسّ (الأصناف والأسعار والمرادفات).
--   ٢. يحذف سجلّ السعر المدموج الذي يطابق سجلاً للباقي في المورد والسعر
--      والتاريخ والمرجع (المستند نفسه ⇒ ملاحظة واحدة لا عرضان): 328 و594.
--   ٣. ينقل بقيّة أسعار المدموج إلى الباقي **دون مسّ اسم المورّد** في السجلّ.
--   ٤. ينقل مرادفات المدموج، ويحفظ اسمه مرادفاً للباقي (مفاتيح siNormalize
--      محسوبة من الواجهة نفسها) فلا يتكرّر السؤال عند عرض قادم بالاسم القديم.
--   ٥. يحذف الأصناف المدموجة، ويكتب أثر تدقيق.
-- التراجع: الصفوف كاملة في proc_catalog_merge_backup_20261213 (عمود row jsonb).
-- =====================================================================
begin;

create table if not exists proc_catalog_merge_backup_20261213 (
  tbl text not null, row jsonb not null, taken_at timestamptz not null default now()
);
-- ⚠️ Supabase تمنح ALL افتراضياً على كل جدول جديد في public — يُسحب في الخطوة نفسها
revoke all on proc_catalog_merge_backup_20261213 from anon, authenticated;
alter table proc_catalog_merge_backup_20261213 enable row level security;

create temp table _m(keep text, absorb text) on commit drop;
insert into _m values ('ELE-020','ELE-024'),('ELE-021','ELE-026'),('ELE-022','ELE-025'),('IT-019','IT-Q0013');

-- حارس: الباقي يجب أن يكون موجوداً (وإلّا لا دمج — لا يُخلَق صنف من كود)
do $$ begin
  if exists (select 1 from _m where not exists (select 1 from proc_items i where i.code = _m.keep)) then
    raise exception 'كود باقٍ غير موجود — أُلغي الدمج';
  end if;
end $$;

-- ١. النسخة الاحتياطية (مرّة واحدة لكل صفّ)
insert into proc_catalog_merge_backup_20261213(tbl,row)
select 'proc_items', to_jsonb(i) from proc_items i join _m on i.code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261213 b where b.tbl='proc_items' and b.row->>'code' = i.code);
insert into proc_catalog_merge_backup_20261213(tbl,row)
select 'proc_history', to_jsonb(h) from proc_history h join _m on h.code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261213 b where b.tbl='proc_history' and (b.row->>'num')::bigint = h.num);
insert into proc_catalog_merge_backup_20261213(tbl,row)
select 'proc_item_aliases', to_jsonb(a) from proc_item_aliases a join _m on a.item_code = _m.absorb
where not exists (select 1 from proc_catalog_merge_backup_20261213 b where b.tbl='proc_item_aliases' and b.row->>'id' = a.id::text);

-- ٢. سجلّ المدموج المطابق لسجلٍّ قائم للباقي من المستند نفسه = ملاحظة واحدة
delete from proc_history h using _m
where h.code = _m.absorb
  and exists (select 1 from proc_history k
              where k.code = _m.keep and k.supplier = h.supplier and k.price = h.price
                and k.date = h.date and coalesce(k.reference,'') = coalesce(h.reference,''));

-- ٣. بقيّة الأسعار تنتقل للباقي (الاسم في السجلّ وصفُ المورّد — لا يُمَسّ)
update proc_history h set code = _m.keep from _m where h.code = _m.absorb;

-- ٤. المرادفات: ما يتصادم مع مرادف قائم للباقي يُحذف، والبقيّة تُنقل
delete from proc_item_aliases a using _m
where a.item_code = _m.absorb
  and exists (select 1 from proc_item_aliases x where x.item_code = _m.keep
              and x.normalized_alias = a.normalized_alias and coalesce(x.supplier_key,'') = coalesce(a.supplier_key,''));
update proc_item_aliases a set item_code = _m.keep from _m where a.item_code = _m.absorb;

insert into proc_item_aliases(normalized_alias, item_code, original_text, confirmed_by, confirmed_count, supplier_key, source)
select v.norm, v.keep, v.orig, 'catalog-merge-2026-12', 1, '', 'merge'
from (values
  ('انبوب 25 ملي اسود ايجا',            'ELE-020', 'ماسورة 25 ملي أسود إيجا'),
  ('جلبه 25 ملي اسود ايجا',             'ELE-021', 'جلبة 25 ملي أسود إيجا'),
  ('ملبوش 25 ملي اسود ايجا',            'ELE-022', 'ملبوش 25 ملي أسود إيجا'),
  ('طقم حبر hp 150nw ليزر ملون واسود',  'IT-019',  'طقم حبر HP 150NW، ليزر ملون وأسود')
) as v(norm, keep, orig)
where not exists (select 1 from proc_item_aliases x where x.normalized_alias = v.norm and coalesce(x.supplier_key,'') = '');

-- ٥. الأصناف المدموجة تُحذف — بعد أن لم يبقَ سعر يشير إليها
do $$ begin
  if exists (select 1 from proc_history h join _m on h.code = _m.absorb) then
    raise exception 'بقي سعر على كود مدموج — أُلغي الدمج';
  end if;
end $$;
delete from proc_items i using _m where i.code = _m.absorb;

insert into proc_audit_log(action, entity_type, entity_id, new_value, username)
select 'merge', 'item', _m.absorb, jsonb_build_object('into', _m.keep, 'source', 'ERP-2026-12'), 'catalog-merge'
from _m
where not exists (select 1 from proc_audit_log l where l.action='merge' and l.entity_type='item' and l.entity_id=_m.absorb);

commit;
