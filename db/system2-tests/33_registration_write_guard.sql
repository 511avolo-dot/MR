-- ════════════════════════════════════════════════════════════════════════════
--  RW0–RW10 — حراسة الكتابة على طلبات التسجيل (db/system1-registration-write-guard.sql)
--  تُشغَّل بعد 32. RW0 شرطٌ لازم: يُعيد إنتاج الثغرات الثلاث قبل الهجرة.
--  سلوكيّ بأدوار فعليّة: anon (صفحة التسجيل) و authenticated (المراجِع/الموظّف).
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_users WHERE username IN ('rw_rev','rw_norev');
INSERT INTO proc_users (username, display_name, role, active, email, permissions, scope_sectors)
VALUES ('rw_rev','مراجِع','user', true, 'rw_rev@aldeyabi.com', '{"can_review_registrations":true}'::jsonb, NULL),
       ('rw_norev','موظّف','user', true, 'rw_norev@aldeyabi.com', '{"can_review_registrations":false}'::jsonb, NULL);
DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-RW%';
INSERT INTO proc_supplier_registrations (id, legal_name_ar, commercial_reg, iban, status, resubmission_history)
VALUES ('DG-RW1', 'مورّد معتمد', '1010000301', 'SA0380000000608010167519', 'approved', '[]'),
       ('DG-RW2', 'طلب معلّق', '1010000302', NULL, 'pending', '[]');

-- ⚠️ شكل سياسات الإنتاج حرفيّاً (pg_policies، 2026-12-13): auth_read · auth_update ·
--    auth_delete · public_insert · public_insert_pending. الكعب العامّ يحمل `auth_write
--    FOR ALL` بدلها، فاختبارٌ عليه لا يُثبت إسقاط سياستَي التعديل والحذف المنفصلتين.
DROP POLICY IF EXISTS "auth_write"  ON proc_supplier_registrations;
DROP POLICY IF EXISTS "auth_update" ON proc_supplier_registrations;
DROP POLICY IF EXISTS "auth_delete" ON proc_supplier_registrations;
CREATE POLICY "auth_update" ON proc_supplier_registrations FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_delete" ON proc_supplier_registrations FOR DELETE TO authenticated USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON proc_supplier_registrations TO anon, authenticated;

CREATE OR REPLACE FUNCTION rw_as(p_email text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('email', p_email, 'role', 'authenticated')::text, false);
$$;
GRANT EXECUTE ON FUNCTION rw_as(text) TO authenticated, anon;

-- ── RW0 — [شرط لازم] قبل الهجرة: الثغرتان قائمتان فعلاً ──
DO $rw0$
DECLARE v_status text; v_iban text;
BEGIN
  SET LOCAL ROLE anon;
  INSERT INTO proc_supplier_registrations (id, legal_name_ar, commercial_reg, status)
  VALUES ('DG-RW0A', 'مزوَّر', '1010000301', 'approved');
  RESET ROLE;
  SELECT status INTO v_status FROM proc_supplier_registrations WHERE id = 'DG-RW0A';
  IF v_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'RW0: الشرط اللازم لم يتحقّق — زائرٌ لا يُدرِج «معتمداً» قبل الهجرة فلا يُثبت الاختبار شيئاً';
  END IF;
  PERFORM rw_as('rw_norev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  UPDATE proc_supplier_registrations SET iban = 'SA0000000000000000000000' WHERE id = 'DG-RW2';
  RESET ROLE;
  SELECT iban INTO v_iban FROM proc_supplier_registrations WHERE id = 'DG-RW2';
  IF v_iban IS DISTINCT FROM 'SA0000000000000000000000' THEN
    RAISE EXCEPTION 'RW0: الشرط اللازم لم يتحقّق — موظّف بلا صلاحية المراجعة لا يعدّل قبل الهجرة';
  END IF;
  UPDATE proc_supplier_registrations SET iban = NULL WHERE id = 'DG-RW2';
  DELETE FROM proc_supplier_registrations WHERE id = 'DG-RW0A';
  RAISE NOTICE 'RW0 ✅ قبل الهجرة: زائرٌ يُدرِج «معتمداً» وموظّفٌ بلا صلاحية يعدّل الآيبان (الثغرة قائمة)';
END $rw0$;

\i db/system1-registration-write-guard.sql

-- ── RW1 — إدراج الزائر «معتمداً» بحقول المراجِع يُحفَظ معلّقاً بلا تلك الحقول ──
DO $rw1$
DECLARE r proc_supplier_registrations;
BEGIN
  SET LOCAL ROLE anon;
  INSERT INTO proc_supplier_registrations (id, legal_name_ar, commercial_reg, status, reviewed_by, revision_token,
     update_status, update_token, update_requested_at, pending_update, submitted_at)
  VALUES ('DG-RW3', 'مزوَّر', '1010000301', 'approved', 'attacker', repeat('r', 64),
     'submitted', repeat('u', 64), now(), '{"iban":"SA1111111111111111111111"}', '2020-01-01');
  RESET ROLE;
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-RW3';
  IF r.status <> 'pending' OR r.reviewed_by IS NOT NULL OR r.revision_token IS NOT NULL
     OR r.update_status IS NOT NULL OR r.update_token IS NOT NULL OR r.update_requested_at IS NOT NULL
     OR r.pending_update IS NOT NULL OR r.submitted_at < now() - interval '1 minute' THEN
    RAISE EXCEPTION 'RW1 فشل: حقلٌ يملكه المراجِع/الخادم جاء من الزائر: %', to_jsonb(r);
  END IF;
  RAISE NOTICE 'RW1 ✅ «معتمد» مزوَّر من زائر يُحفَظ معلّقاً وحقول المراجِع والرموز فارغة';
END $rw1$;

-- ── RW2 — نموذج التسجيل الحقيقيّ لم ينكسر: المعلّق يُدرَج ويحتفظ بما يرسله المورّد ──
DO $rw2$
DECLARE r proc_supplier_registrations;
BEGIN
  SET LOCAL ROLE anon;
  INSERT INTO proc_supplier_registrations (id, legal_name_ar, commercial_reg, iban, status, doc_paths, link_supplier_id)
  VALUES ('DG-RW4', 'مورّد جديد', '1010000304', 'SA0380000000608010167519', 'pending',
          '{"cr":"DG-RW4/cr/a.pdf"}', 'SUP-9');
  RESET ROLE;
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-RW4';
  IF r.status <> 'pending' OR r.iban <> 'SA0380000000608010167519' OR r.doc_paths->>'cr' <> 'DG-RW4/cr/a.pdf'
     OR r.link_supplier_id <> 'SUP-9' THEN
    RAISE EXCEPTION 'RW2 فشل: الإدراج الحقيقيّ فقد بياناته: %', to_jsonb(r);
  END IF;
  RAISE NOTICE 'RW2 ✅ التسجيل الحقيقيّ يُدرَج بآيبانه ووثائقه وربط الدعوة';
END $rw2$;

-- ── RW3 — الزائر لا يعدّل ولا يحذف ──
DO $rw3$
DECLARE upd boolean := false; del boolean := false;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN UPDATE proc_supplier_registrations SET status = 'approved' WHERE id = 'DG-RW4';
  EXCEPTION WHEN insufficient_privilege THEN upd := true; END;
  BEGIN DELETE FROM proc_supplier_registrations WHERE id = 'DG-RW4';
  EXCEPTION WHEN insufficient_privilege THEN del := true; END;
  RESET ROLE;
  IF NOT upd OR NOT del OR (SELECT status FROM proc_supplier_registrations WHERE id = 'DG-RW4') <> 'pending' THEN
    RAISE EXCEPTION 'RW3 فشل: الزائر عدّل أو حذف (upd=%, del=%)', upd, del;
  END IF;
  RAISE NOTICE 'RW3 ✅ الزائر لا يعدّل ولا يحذف';
END $rw3$;

-- ── RW4 — موظّف بلا صلاحية المراجعة لا يعدّل (الآيبان لا يتغيّر) ──
DO $rw4$
BEGIN
  PERFORM rw_as('rw_norev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  UPDATE proc_supplier_registrations SET iban = 'SA2222222222222222222222', status = 'approved' WHERE id = 'DG-RW4';
  RESET ROLE;
  IF (SELECT iban FROM proc_supplier_registrations WHERE id = 'DG-RW4') <> 'SA0380000000608010167519'
     OR (SELECT status FROM proc_supplier_registrations WHERE id = 'DG-RW4') <> 'pending' THEN
    RAISE EXCEPTION 'RW4 فشل: موظّف بلا صلاحية المراجعة عدّل الآيبان/الحالة';
  END IF;
  RAISE NOTICE 'RW4 ✅ موظّف بلا صلاحية المراجعة لا يعدّل طلب تسجيل';
END $rw4$;

-- ── RW5 — المراجِع يعدّل (الموافقة والتعليقات تعمل كما كانت) ──
DO $rw5$
BEGIN
  PERFORM rw_as('rw_rev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  UPDATE proc_supplier_registrations SET status = 'approved', reviewed_by = 'rw_rev' WHERE id = 'DG-RW4';
  RESET ROLE;
  IF (SELECT status FROM proc_supplier_registrations WHERE id = 'DG-RW4') <> 'approved' THEN
    RAISE EXCEPTION 'RW5 فشل: المراجِع لا يستطيع الموافقة';
  END IF;
  RAISE NOTICE 'RW5 ✅ المراجِع يوافق ويعدّل كما كان';
END $rw5$;

-- ── RW6 — لا حذف من العميل حتى للمراجِع ──
DO $rw6$
DECLARE denied boolean := false;
BEGIN
  PERFORM rw_as('rw_rev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  BEGIN DELETE FROM proc_supplier_registrations WHERE id = 'DG-RW4';
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM proc_supplier_registrations WHERE id = 'DG-RW4') THEN
    RAISE EXCEPTION 'RW6 فشل: حُذف طلب تسجيل من العميل';
  END IF;
  RAISE NOTICE 'RW6 ✅ لا حذف لطلب تسجيل من العميل (ولا للمراجِع)';
END $rw6$;

-- ── RW7 — الموظّف يقرأ كما كان (لم تُفقَد القراءة بحذف السياسات) ──
DO $rw7$
DECLARE n int;
BEGIN
  PERFORM rw_as('rw_norev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM proc_supplier_registrations WHERE id LIKE 'DG-RW%';
  RESET ROLE;
  IF n < 4 THEN RAISE EXCEPTION 'RW7 فشل: الموظّف فقد قراءة طلبات التسجيل (%)', n; END IF;
  RAISE NOTICE 'RW7 ✅ القراءة للموظّف المكتبيّ سليمة (% صفوف)', n;
END $rw7$;

-- ── RW8 — الخادم والهجرات لا يُفرَض عليهما (الإدراج الإداريّ يحتفظ بحالته) ──
DO $rw8$
BEGIN
  INSERT INTO proc_supplier_registrations (id, legal_name_ar, status, reviewed_by)
  VALUES ('DG-RW8', 'إدراج إداريّ', 'approved', 'admin');
  IF (SELECT status FROM proc_supplier_registrations WHERE id = 'DG-RW8') <> 'approved' THEN
    RAISE EXCEPTION 'RW8 فشل: المُشغِّل فرض قيوده على إدراج خادميّ/إداريّ';
  END IF;
  RAISE NOTICE 'RW8 ✅ الإدراج الخادميّ/الإداريّ لا يُفرَض عليه';
END $rw8$;

-- ── RW9 — لا سياسة متساهلة ناجية: إدراج بلا قيد أو تعديل/حذف بلا شرط ──
DO $rw9$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'proc_supplier_registrations' AND permissive = 'PERMISSIVE'
     AND ((cmd = 'INSERT' AND coalesce(with_check, 'true') = 'true')
       OR (cmd IN ('UPDATE','DELETE','ALL') AND coalesce(qual, 'true') = 'true'));
  IF n > 0 THEN RAISE EXCEPTION 'RW9 فشل: % سياسة متساهلة نجت', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='proc_supplier_registrations'
                   AND policyname = 'public_insert_pending') THEN
    RAISE EXCEPTION 'RW9 فشل: سياسة إدراج النموذج العامّ أُسقطت';
  END IF;
  RAISE NOTICE 'RW9 ✅ لا سياسة متساهلة ناجية، وسياسة النموذج العامّ باقية';
END $rw9$;

-- ── RW10 — إعادة التشغيل آمنة ──
\i db/system1-registration-write-guard.sql
DO $rw10$
BEGIN
  IF (SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_reg_insert_guard') <> 1 THEN
    RAISE EXCEPTION 'RW10 فشل: إعادة التشغيل كرّرت المُشغِّل';
  END IF;
  RAISE NOTICE 'RW10 ✅ الهجرة قابلة لإعادة التشغيل';
END $rw10$;

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-RW%';
DELETE FROM proc_users WHERE username IN ('rw_rev','rw_norev');
