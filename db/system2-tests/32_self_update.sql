-- ════════════════════════════════════════════════════════════════════════════
--  SS0–SS10 — التحديث الذاتيّ للمورّد + أجل رابط التحديث (db/system1-self-update.sql)
--  تُشغَّل بعد 30 (الهجرة الأمّ مطبَّقة). SS0 شرطٌ لازم: يُثبت العطل قبل الهجرة.
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-SS%';
INSERT INTO proc_supplier_registrations
  (id, legal_name_ar, commercial_reg, city, contact_email, doc_paths, status, resubmission_history,
   update_status, update_token, update_notes, update_requested_at, update_requested_by)
VALUES
  -- رابط من المراجِع عمره 30 يوماً
  ('DG-SS1', 'منشأة قديمة', '1010000201', 'الرياض', 'a@s.sa', '{}', 'approved', '[]',
   'requested', repeat('a', 64), '{"general":"حدّثوا الآيبان","keys":["iban"]}', now() - interval '30 days', 'su_rev'),
  -- معتمد بلا طلب
  ('DG-SS2', 'منشأة معتمدة', '1010000202', 'جدة', 'b@s.sa', '{}', 'approved', '[]', NULL, NULL, NULL, NULL, NULL),
  -- طلب قيد المراجعة (لا تحديث ذاتيّ)
  ('DG-SS3', 'طلب معلّق', '1010000203', 'الدمام', 'c@s.sa', '{}', 'pending', '[]', NULL, NULL, NULL, NULL, NULL);

CREATE TEMP TABLE ss_v (k text PRIMARY KEY, v jsonb);
GRANT ALL ON ss_v TO anon, authenticated, service_role;

-- ── SS0 — [شرط لازم] قبل الهجرة: الرابط ذو الثلاثين يوماً ما زال يفتح البيانات ──
DO $ss0$
BEGIN
  SET LOCAL ROLE anon;
  IF get_registration_for_update('DG-SS1', repeat('a', 64)) IS NULL THEN
    RAISE EXCEPTION 'SS0: الشرط اللازم لم يتحقّق — الرابط القديم لا يفتح قبل الهجرة فلا يُثبت الاختبار شيئاً';
  END IF;
  RAISE NOTICE 'SS0 ✅ قبل الهجرة: رابط عمره 30 يوماً يفتح البيانات (العطل قائم)';
END $ss0$;

\i db/system1-self-update.sql

-- ── SS1 — الرابط المنتهي لا يُقرأ ولا يُرسَل ──
DO $ss1$
DECLARE ok boolean := false;
BEGIN
  SET LOCAL ROLE anon;
  IF get_registration_for_update('DG-SS1', repeat('a', 64)) IS NOT NULL THEN
    RAISE EXCEPTION 'SS1 فشل: رابط عمره 30 يوماً ما زال يفتح البيانات';
  END IF;
  BEGIN PERFORM submit_registration_update('DG-SS1', repeat('a', 64), '{"city":"x"}');
  EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SS1 فشل: أُرسل تحديث برابط منتهٍ'; END IF;
  RAISE NOTICE 'SS1 ✅ الرابط المنتهي لا يُقرأ ولا يُرسَل';
END $ss1$;

-- ── SS2 — الطلب الذاتيّ خادميّ بحت ──
DO $ss2$
BEGIN
  IF has_function_privilege('anon', 'self_request_registration_update(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'self_request_registration_update(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'SS2 فشل: الطلب الذاتيّ قابل للتنفيذ من العميل مباشرةً (يتجاوز الخانق)';
  END IF;
  IF NOT has_function_privilege('service_role', 'self_request_registration_update(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'SS2 فشل: الخادم لا يملك تنفيذ الطلب الذاتيّ';
  END IF;
  IF has_function_privilege('anon', 'reg_new_token()', 'EXECUTE') THEN
    RAISE EXCEPTION 'SS2 فشل: مولّد الرموز مكشوف';
  END IF;
  RAISE NOTICE 'SS2 ✅ الطلب الذاتيّ ومولّد الرموز خادميّان';
END $ss2$;

-- ── SS3 — طلب ذاتيّ لمعتمد بلا طلب: رمز قويّ جديد بنسبة «المورّد» ──
SET ROLE service_role;
INSERT INTO ss_v VALUES ('r3', self_request_registration_update('DG-SS2'));
RESET ROLE;
DO $ss3$
DECLARE r jsonb := (SELECT v FROM ss_v WHERE k = 'r3'); row proc_supplier_registrations;
BEGIN
  SELECT * INTO row FROM proc_supplier_registrations WHERE id = 'DG-SS2';
  IF r->>'state' <> 'link' OR (r->>'reused')::boolean OR (r->>'by_reviewer')::boolean THEN
    RAISE EXCEPTION 'SS3 فشل: حالة غير متوقّعة %', r;
  END IF;
  IF row.update_token IS DISTINCT FROM r->>'token' OR row.update_token !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'SS3 فشل: الرمز غير مخزَّن أو ليس 64 محرفاً ستّ‌عشريّاً';
  END IF;
  IF row.update_status <> 'requested' OR row.update_requested_by <> 'supplier'
     OR (row.update_notes::jsonb->>'self')::boolean IS NOT TRUE OR row.status <> 'approved' THEN
    RAISE EXCEPTION 'SS3 فشل: لم يُسجَّل طلبٌ ذاتيّ صحيح';
  END IF;
  RAISE NOTICE 'SS3 ✅ طلب ذاتيّ: رمز جديد 64 محرفاً · بنسبة المورّد · الطلب ما زال معتمداً';
END $ss3$;

-- ── SS4 — طلب ثانٍ لا يُبطل الأوّل: الرمز نفسه، والأجل لا يُمدَّد ──
SET ROLE service_role;
INSERT INTO ss_v VALUES ('r4', self_request_registration_update('DG-SS2'));
RESET ROLE;
DO $ss4$
DECLARE a jsonb := (SELECT v FROM ss_v WHERE k = 'r3'); b jsonb := (SELECT v FROM ss_v WHERE k = 'r4');
BEGIN
  IF b->>'token' <> a->>'token' OR NOT (b->>'reused')::boolean OR b->>'expires_at' <> a->>'expires_at' THEN
    RAISE EXCEPTION 'SS4 فشل: الطلب الثاني أبطل الرابط الأوّل أو مدّد أجله (% / %)', a, b;
  END IF;
  RAISE NOTICE 'SS4 ✅ الطلب الثاني يُعيد الرابط نفسه — لا رابط ميّت في صندوق المورّد';
END $ss4$;

-- ── SS5 — المراجِع يطلب على رابط حيّ: الرمز نفسه، والملاحظات تُحدَّث ──
SELECT set_config('request.jwt.claims','{"email":"su_rev@aldeyabi.com","role":"authenticated"}',false);
SET ROLE authenticated;
INSERT INTO ss_v VALUES ('r5', request_registration_update('DG-SS2', '{"general":"أرفقوا السجل الجديد","fields":["cr"]}'));
RESET ROLE;
DO $ss5$
DECLARE a jsonb := (SELECT v FROM ss_v WHERE k = 'r3'); b jsonb := (SELECT v FROM ss_v WHERE k = 'r5');
        row proc_supplier_registrations;
BEGIN
  SELECT * INTO row FROM proc_supplier_registrations WHERE id = 'DG-SS2';
  IF b->>'token' <> a->>'token' OR NOT (b->>'reused')::boolean THEN
    RAISE EXCEPTION 'SS5 فشل: طلب المراجِع أبطل رابط المورّد';
  END IF;
  IF row.update_notes::jsonb->>'general' <> 'أرفقوا السجل الجديد' OR row.update_requested_by <> 'su_rev' THEN
    RAISE EXCEPTION 'SS5 فشل: لم تُحدَّث ملاحظات المراجِع ونسبته';
  END IF;
  RAISE NOTICE 'SS5 ✅ طلب المراجِع على رابط حيّ يُبقي الرابط ويحدّث «المطلوب»';
END $ss5$;

-- ── SS6 — الرابط الحيّ يُقرأ ويحمل أجله ──
DO $ss6$
DECLARE t text := (SELECT v->>'token' FROM ss_v WHERE k = 'r3'); d jsonb;
BEGIN
  SET LOCAL ROLE anon;
  d := get_registration_for_update('DG-SS2', t);
  IF d IS NULL OR d->>'update_expires_at' IS NULL OR d ? 'update_token' THEN
    RAISE EXCEPTION 'SS6 فشل: الرابط الحيّ لا يُقرأ أو بلا أجل أو يكشف الرمز';
  END IF;
  IF (d->>'update_expires_at')::timestamptz < now() + interval '13 days' THEN
    RAISE EXCEPTION 'SS6 فشل: الأجل أقصر من المتوقّع (%)', d->>'update_expires_at';
  END IF;
  RAISE NOTICE 'SS6 ✅ الرابط الحيّ يُقرأ ويحمل أجله (14 يوماً) ولا يكشف الرمز';
END $ss6$;

-- ── SS7 — بعد الإرسال: الطلب الذاتيّ يقول «قيد المراجعة» ولا يمسّ المعلَّق ──
DO $ss7a$
DECLARE t text := (SELECT v->>'token' FROM ss_v WHERE k = 'r3');
BEGIN
  SET LOCAL ROLE anon;
  PERFORM submit_registration_update('DG-SS2', t, '{"city":"مكة"}');
END $ss7a$;
SET ROLE service_role;
INSERT INTO ss_v VALUES ('r7', self_request_registration_update('DG-SS2'));
RESET ROLE;
DO $ss7$
DECLARE r jsonb := (SELECT v FROM ss_v WHERE k = 'r7'); row proc_supplier_registrations;
BEGIN
  SELECT * INTO row FROM proc_supplier_registrations WHERE id = 'DG-SS2';
  IF r->>'state' <> 'under_review' OR r ? 'token' THEN RAISE EXCEPTION 'SS7 فشل: %', r; END IF;
  IF row.update_status <> 'submitted' OR row.pending_update->>'city' <> 'مكة' OR row.update_token IS NOT NULL
     OR row.city <> 'جدة' THEN
    RAISE EXCEPTION 'SS7 فشل: الطلب الذاتيّ مسّ التحديث المعلَّق أو البيانات المعتمدة';
  END IF;
  RAISE NOTICE 'SS7 ✅ تحديثٌ قيد المراجعة لا يُستبدَل، ولا رابط جديد يُصدَر';
END $ss7$;

-- ── SS8 — طلب مراجِع منتهٍ يُجدَّد بملاحظاته ونسبته (لا يضيع «المطلوب») ──
SET ROLE service_role;
INSERT INTO ss_v VALUES ('r8', self_request_registration_update('DG-SS1'));
RESET ROLE;
DO $ss8$
DECLARE r jsonb := (SELECT v FROM ss_v WHERE k = 'r8'); row proc_supplier_registrations;
BEGIN
  SELECT * INTO row FROM proc_supplier_registrations WHERE id = 'DG-SS1';
  IF r->>'state' <> 'link' OR (r->>'reused')::boolean OR NOT (r->>'by_reviewer')::boolean
     OR r->>'token' = repeat('a', 64) THEN
    RAISE EXCEPTION 'SS8 فشل: %', r;
  END IF;
  IF row.update_notes::jsonb->>'general' <> 'حدّثوا الآيبان' OR row.update_requested_by <> 'su_rev'
     OR row.update_requested_at < now() - interval '1 minute' THEN
    RAISE EXCEPTION 'SS8 فشل: ضاعت ملاحظات المراجِع أو لم يُمدَّد الأجل';
  END IF;
  RAISE NOTICE 'SS8 ✅ الطلب المنتهي يُجدَّد برمز جديد مع ملاحظات المراجِع ونسبته';
END $ss8$;

-- ── SS9 — غير المعتمد لا يُصدَر له رابط تحديث ──
SET ROLE service_role;
INSERT INTO ss_v VALUES ('r9', self_request_registration_update('DG-SS3'));
INSERT INTO ss_v VALUES ('r9b', self_request_registration_update('DG-NOPE'));
RESET ROLE;
DO $ss9$
BEGIN
  IF (SELECT v->>'state' FROM ss_v WHERE k = 'r9') <> 'not_eligible'
     OR (SELECT v->>'state' FROM ss_v WHERE k = 'r9b') <> 'not_eligible'
     OR (SELECT update_token FROM proc_supplier_registrations WHERE id = 'DG-SS3') IS NOT NULL THEN
    RAISE EXCEPTION 'SS9 فشل: أُصدر رابط تحديث لطلب غير معتمد أو غير موجود';
  END IF;
  RAISE NOTICE 'SS9 ✅ غير المعتمد وغير الموجود: لا رابط';
END $ss9$;

-- ── SS10 — المراجِع يطلب على رابط منتهٍ: رمز جديد قويّ (لا random()) ──
UPDATE proc_supplier_registrations SET update_status = 'requested', update_token = repeat('b', 64),
       update_requested_at = now() - interval '20 days', pending_update = NULL WHERE id = 'DG-SS2';
SELECT set_config('request.jwt.claims','{"email":"su_rev@aldeyabi.com","role":"authenticated"}',false);
SET ROLE authenticated;
INSERT INTO ss_v VALUES ('r10', request_registration_update('DG-SS2', '{"general":"تجديد"}'));
RESET ROLE;
DO $ss10$
DECLARE r jsonb := (SELECT v FROM ss_v WHERE k = 'r10');
BEGIN
  IF r->>'token' = repeat('b', 64) OR (r->>'reused')::boolean OR r->>'token' !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'SS10 فشل: %', r;
  END IF;
  RAISE NOTICE 'SS10 ✅ الرابط المنتهي يُستبدَل برمز جديد قويّ';
END $ss10$;

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-SS%';
