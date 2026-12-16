-- =====================================================================
-- نظام 2 — تصفّح الأصناف والسجل السعري لموظّف الميدان **قراءةً فقط** (2026-12-15)
-- =====================================================================
-- قرار المالك: «نفتح للسبكي ومصطفى كشك هذه الميزة لكن بدون إدخال أصناف أو أسعار».
-- صار ذلك مفتاحاً يُمنَح ويُسحَب من الإعدادات (`can_view_catalog`) لا استثناءً بالاسم.
--
-- كانت قراءة `proc_items`/`proc_history` للمُنطَّق مشروطةً برؤية المبالغ وحدها، فمن
-- يرى مبالغ أوامر قطاعه كان يقرأ الكتالوج والسجل كاملين عبر الـAPI مباشرةً رغم أنّ
-- الواجهة لا تعرضهما له. الآن الشرط **مفتاحان معاً**: رؤية المبالغ + تصفّح الكتالوج.
--
-- ⚠️ الكتابة **لم تُمَسّ**: سياسات `cat_insert/cat_update/cat_delete` = `NOT proc_is_scoped()`
--    فالمُنطَّق لا يُضيف صنفاً ولا سعراً ولا يعدّل ولا يحذف — ولو مُنح المفتاح.
-- ⚠️ موظّف المكتب بلا تغيير: `proc_has_perm(..., true)` افتراضيّه للمكتب true، وشرط
--    `NOT proc_is_scoped()` يسبقه أصلاً.
-- ⚠️ `proc_suppliers` لم يُمَسّ (دليل الموردين ليس ضمن هذا المنح).
-- idempotent.
-- =====================================================================
begin;

drop policy if exists cat_select on proc_items;
create policy cat_select on proc_items for select to authenticated
  using ((not proc_is_scoped()) or (proc_can_view_amounts() and proc_has_perm('can_view_catalog', true)));

drop policy if exists cat_select on proc_history;
create policy cat_select on proc_history for select to authenticated
  using ((not proc_is_scoped()) or (proc_can_view_amounts() and proc_has_perm('can_view_catalog', true)));

commit;
