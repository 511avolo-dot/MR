-- ════════════════════════════════════════════════════════════════════════════
--  نظام 1 — حراسة الكتابة على طلبات تسجيل الموردين (2026-12-13)
--  تُطبَّق على المشروع القديم yofcaxvstjcrmbgciwym بعد system1-self-update.sql.
--
--  ثلاث ثغرات مُثبَتة على الإنتاج (داخل معاملة أُجهِضت — صفر أثر):
--
--  ① سياستا إدراج متساهلتان تُجمَعان بـOR: `public_insert` (WITH CHECK true)
--     تُلغي `public_insert_pending` (status='pending'). فكان **زائرٌ بلا حساب**
--     يُدرِج طلباً **«معتمداً»** مباشرةً، ويضبط معه حقول المراجِع (reviewed_by)
--     ورمز التحديث وتاريخه وتحديثاً معلّقاً (pending_update) — أي يصنع مورّداً
--     «معتمداً» بآيبانه بلا أي مراجعة، ويظهر في بطاقة المورّد الحقيقيّ إن حمل
--     سجلّه التجاريّ.
--  ② `auth_update` = USING(true) WITH CHECK(true): أي موظّف مسجَّل (حتى من
--     سُحبت منه مراجعة التسجيلات) يعدّل أي طلب — الحالة والآيبان — مباشرةً،
--     متجاوزاً reg_can_review() التي تحرس دوالّ المراجِع وحدها.
--  ③ `auth_delete` = USING(true): أي موظّف مسجَّل يحذف طلب تسجيل ووثائقه
--     تتيتّم — ولا مسار في النظام يحذف طلب تسجيل أصلاً (CLAUDE.md).
--
--  العلاج:
--   • حذف `public_insert` (يبقى `public_insert_pending` — نموذج التسجيل يُرسل
--     'pending' أصلاً فلا انحدار).
--   • مُشغِّل BEFORE INSERT يفرض لكل إدراج من العميل (anon/authenticated) أنّ
--     الحقول التي يملكها المراجِع والخادم **فارغة** والحالة 'pending' — طبقة
--     ثانية لا تعتمد على أن تبقى السياسات صحيحة.
--   • التعديل للمراجِع وحده: reg_can_review() (نفس بوّابة دوالّ المراجِع).
--   • لا حذف من العميل إطلاقاً (لا سياسة DELETE + سحب الامتياز).
--  الدوالّ SECURITY DEFINER (إعادة التقديم/التحديث/الطلب الذاتيّ) تعمل بهويّة
--  مالكها فلا يمسّها شيء من هذا.
-- ════════════════════════════════════════════════════════════════════════════

-- ① سياسة الإدراج المتساهلة
DROP POLICY IF EXISTS "public_insert" ON proc_supplier_registrations;

-- ②③ كل سياسة متساهلة تمنح authenticated/anon تعديلاً أو حذفاً — بالتعداد لا
--     بالاسم (الإنتاج: auth_update/auth_delete؛ المُنصِّب القديم: auth_write FOR ALL).
DO $$
DECLARE r record; v_had_all_select boolean := false;
BEGIN
  FOR r IN
    SELECT policyname, cmd FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'proc_supplier_registrations'
       AND permissive = 'PERMISSIVE' AND cmd IN ('UPDATE', 'DELETE', 'ALL')
       AND (roles && ARRAY['authenticated', 'anon', 'public']::name[])
  LOOP
    IF r.cmd = 'ALL' THEN v_had_all_select := true; END IF;
    EXECUTE format('DROP POLICY %I ON proc_supplier_registrations', r.policyname);
  END LOOP;
  -- سياسة FOR ALL كانت تمنح القراءة أيضاً — لا تُفقَد القراءة للموظّف
  IF NOT EXISTS (SELECT 1 FROM pg_policies
                  WHERE schemaname = 'public' AND tablename = 'proc_supplier_registrations'
                    AND permissive = 'PERMISSIVE' AND cmd = 'SELECT'
                    AND roles && ARRAY['authenticated']::name[]) THEN
    CREATE POLICY "auth_read" ON proc_supplier_registrations FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

DROP POLICY IF EXISTS "reg_review_update" ON proc_supplier_registrations;
CREATE POLICY "reg_review_update" ON proc_supplier_registrations
  FOR UPDATE TO authenticated USING (reg_can_review()) WITH CHECK (reg_can_review());

REVOKE DELETE ON proc_supplier_registrations FROM anon, authenticated;
REVOKE UPDATE ON proc_supplier_registrations FROM anon;

-- الطبقة الثانية: ما يملكه المراجِع/الخادم لا يأتي من العميل أبداً.
-- ⚠️ SECURITY INVOKER عمداً: current_user هنا هو دور المتصل (anon/authenticated
--    من PostgREST، أو postgres/service_role للهجرات والخادم) — في DEFINER يصير
--    المالكَ فلا يُميَّز شيء. والدالّة لا تستدعي شيئاً فلا يُعطّلها سحب التنفيذ.
CREATE OR REPLACE FUNCTION reg_insert_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v jsonb; f jsonb;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  f := jsonb_build_object(
    'status', 'pending', 'submitted_at', now(),
    'reviewed_by', NULL, 'reviewed_at', NULL, 'review_notes', NULL,
    'revision_token', NULL, 'resubmitted_at', NULL, 'resubmission_history', '[]'::jsonb,
    'last_notify', NULL, 'local_content_none_at', NULL,
    'update_status', NULL, 'update_token', NULL, 'update_notes', NULL,
    'update_requested_at', NULL, 'update_requested_by', NULL,
    'update_submitted_at', NULL, 'pending_update', NULL);
  v := to_jsonb(NEW);
  -- الأعمدة الموجودة فعلاً وحدها (الجدول نما بهجرات متتابعة)
  v := v || coalesce((SELECT jsonb_object_agg(key, value) FROM jsonb_each(f) WHERE v ? key), '{}'::jsonb);
  NEW := jsonb_populate_record(NEW, v);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION reg_insert_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reg_insert_guard ON proc_supplier_registrations;
CREATE TRIGGER trg_reg_insert_guard BEFORE INSERT ON proc_supplier_registrations
  FOR EACH ROW EXECUTE FUNCTION reg_insert_guard();
