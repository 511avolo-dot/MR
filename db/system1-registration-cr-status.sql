-- ════════════════════════════════════════════════════════════════════════════
--  نظام 1 — تنبيه «منشأتكم مسجّلة مسبقاً» أثناء التسجيل (2026-12-12)
--
--  المشكلة: مورّدٌ قدّم طلباً ثمّ نسيه، أو معتمَدٌ يريد تحديث بياناته، يملأ النموذج كلّه
--  من جديد — فيصل المراجِعَ طلبٌ مكرّر ويُنشأ صفٌّ ثانٍ للمنشأة نفسها. صفحة التسجيل
--  تعمل بلا حساب (anon) وجدول التسجيلات محجوبٌ عنها بـRLS، فلا تستطيع أن تعرف.
--
--  الحلّ: دالّة SECURITY DEFINER بأضيق إفصاح ممكن — حالةٌ من ثلاث قيم لا غير:
--    'none'       لا طلب قائم (أو كلّ طلباته مرفوضة — إعادة التقديم مشروعة)
--    'in_review'  طلب قيد المراجعة أو بانتظار تعديل المورّد
--    'registered' منشأة معتمدة
--  ⚠️ لا رقم طلب ولا اسم ولا تاريخ ولا بريد: تفاصيل الطلب تبقى خلف «تتبّع طلبي» الذي
--  يشترط رقم الطلب **و**قيمة تحقّق. والرفض لا يُكشَف (يُعاد 'none').
--  ⚠️ السجل التجاري يُطبَّع أرقاماً فقط، ودون 7 أرقام لا بحث (لا تخمين بالبادئات).
--  idempotent. تُطبَّق على المشروع القديم yofcaxvstjcrmbgciwym.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION reg_cr_status(p_cr text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cr text := regexp_replace(coalesce(p_cr, ''), '\D', '', 'g');
BEGIN
  IF length(v_cr) < 7 OR length(v_cr) > 15 THEN
    RETURN 'none';
  END IF;
  IF EXISTS (SELECT 1 FROM proc_supplier_registrations
              WHERE regexp_replace(coalesce(commercial_reg, ''), '\D', '', 'g') = v_cr
                AND status = 'approved') THEN
    RETURN 'registered';
  END IF;
  IF EXISTS (SELECT 1 FROM proc_supplier_registrations
              WHERE regexp_replace(coalesce(commercial_reg, ''), '\D', '', 'g') = v_cr
                AND status IN ('pending', 'needs_revision')) THEN
    RETURN 'in_review';
  END IF;
  RETURN 'none';
END;
$$;

REVOKE ALL ON FUNCTION reg_cr_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reg_cr_status(text) TO anon, authenticated;
