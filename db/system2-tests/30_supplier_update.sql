-- ════════════════════════════════════════════════════════════════════════════
--  SU1–SU12 — تحديث بيانات المورّد المعتمد (db/system1-supplier-update-request.sql)
--  تُشغَّل بعد 29 (جدول التسجيلات بأعمدته الحقيقية + resubmission_history).
--  سلوكية بأدوار فعليّة: anon (صفحة المورّد) و authenticated (المراجِع/الميدان).
--  ⚠️ الأهمّ إثباته: **البيانات المعتمدة لا تتغيّر** قبل قرار المراجِع.
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on

\i db/system1-supplier-update-request.sql

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_users WHERE username IN ('su_rev','su_field','su_norev');
INSERT INTO proc_users (username, display_name, role, active, email, permissions, scope_sectors)
VALUES ('su_rev','مراجِع','user', true, 'su_rev@aldeyabi.com', '{"can_review_registrations":true}'::jsonb, NULL),
       ('su_norev','موظّف','user', true, 'su_norev@aldeyabi.com', '{"can_review_registrations":false}'::jsonb, NULL),
       ('su_field','ميدانيّ','user', true, 'su_field@aldeyabi.com', '{}'::jsonb, '["الصيانة والتشغيل"]'::jsonb);

DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-SU%';
INSERT INTO proc_supplier_registrations
  (id, legal_name_ar, commercial_reg, iban, account_holder, bank_name, city, phone, contact_email,
   doc_paths, status, link_supplier_id, resubmission_history)
VALUES ('DG-SU1', 'مؤسسة التحديث', '1010000099', 'SA0380000000608010167519', 'مؤسسة التحديث', 'الراجحي',
        'الرياض', '0110000000', 's@u.sa', '{"cr":"DG-SU1/cr/a.pdf","iban_cert":"DG-SU1/iban_cert/a.pdf"}',
        'approved', 'SUP-1', '[]'),
       ('DG-SU2', 'طلب معلّق', '1010000098', NULL, NULL, NULL, 'جدة', NULL, 'p@u.sa', '{}', 'pending', NULL, '[]');

CREATE OR REPLACE FUNCTION su_as(p_email text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('email', p_email, 'role', 'authenticated')::text, false);
$$;
GRANT EXECUTE ON FUNCTION su_as(text) TO authenticated, anon;
-- قيم تُمرَّر بين الخطوات (متغيّرات psql لا تُستبدَل داخل كتل DO)
CREATE TEMP TABLE su_v (k text PRIMARY KEY, v jsonb);
GRANT ALL ON su_v TO anon, authenticated;

-- ── SU1 — الطلب يقتصر على المراجِع، والمعتمد وحده ──
DO $su1$
DECLARE ok boolean;
BEGIN
  PERFORM su_as('su_field@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  ok := false;
  BEGIN PERFORM request_registration_update('DG-SU1', '{}'::jsonb); EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SU1 فشل: موظّف ميدانيّ طلب تحديثاً'; END IF;
  PERFORM su_as('su_norev@aldeyabi.com');
  ok := false;
  BEGIN PERFORM request_registration_update('DG-SU1', '{}'::jsonb); EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SU1 فشل: موظّف بلا صلاحية المراجعة طلب تحديثاً'; END IF;
  PERFORM su_as('su_rev@aldeyabi.com');
  ok := false;
  BEGIN PERFORM request_registration_update('DG-SU2', '{}'::jsonb); EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SU1 فشل: طُلب تحديث لطلب غير معتمد'; END IF;
  RAISE NOTICE 'SU1 ✅ طلب التحديث للمراجِع وحده وللمعتمد وحده';
END $su1$;

-- ── SU2 — المراجِع يطلب: رمز + ملاحظات، والطلب يبقى معتمداً ──
SELECT su_as('su_rev@aldeyabi.com');
SET ROLE authenticated;
SELECT request_registration_update('DG-SU1', '{"general":"حدّثوا الآيبان","keys":["iban","account_holder"],"fields":["iban_cert"]}'::jsonb);
RESET ROLE;
DO $su2$
DECLARE r proc_supplier_registrations;
BEGIN
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-SU1';
  IF r.status <> 'approved' OR r.update_status <> 'requested' OR length(r.update_token) < 32
     OR r.update_requested_by <> 'su_rev' OR (r.update_notes::jsonb ->> 'general') <> 'حدّثوا الآيبان' THEN
    RAISE EXCEPTION 'SU2 فشل: % % % %', r.status, r.update_status, r.update_requested_by, r.update_notes;
  END IF;
  RAISE NOTICE 'SU2 ✅ رمز لمرّة واحدة + ملاحظات + الطالب، والطلب يبقى «مقبول»';
END $su2$;

SELECT update_token AS tok FROM proc_supplier_registrations WHERE id = 'DG-SU1' \gset
INSERT INTO su_v VALUES ('tok', to_jsonb(:'tok'::text));

-- ── SU3 — المورّد يقرأ بياناته بالرمز وحده، وبلا أسرار ──
SET ROLE anon;
INSERT INTO su_v VALUES ('bad_null', to_jsonb(get_registration_for_update('DG-SU1', 'wrong-token-0000000') IS NULL)),
                        ('row', get_registration_for_update('DG-SU1', :'tok'));
RESET ROLE;
DO $su3$
DECLARE j jsonb := (SELECT v FROM su_v WHERE k = 'row');
BEGIN
  IF NOT (SELECT v FROM su_v WHERE k = 'bad_null')::boolean THEN RAISE EXCEPTION 'SU3 فشل: رمز خاطئ كشف البيانات'; END IF;
  IF j ->> 'iban' <> 'SA0380000000608010167519' THEN RAISE EXCEPTION 'SU3 فشل: لم تُعَد البيانات المعتمدة'; END IF;
  IF j ? 'update_token' OR j ? 'revision_token' OR j ? 'resubmission_history' OR j ? 'pending_update' THEN
    RAISE EXCEPTION 'SU3 فشل: تسرّب حقل داخليّ: %', (SELECT array_agg(k) FROM jsonb_object_keys(j) k WHERE k ~ 'token|history|pending');
  END IF;
  RAISE NOTICE 'SU3 ✅ القراءة بالرمز وحده، بلا الرموز ولا السجلّ';
END $su3$;

-- ── SU4 — الإرسال يُحفَظ معلَّقاً: **البيانات المعتمدة لا تتغيّر** ──
SET ROLE anon;
SELECT submit_registration_update('DG-SU1', :'tok', jsonb_build_object(
  'iban','SA4420000001234567891234', 'account_holder','مؤسسة التحديث التجارية', 'city','الدمام',
  'doc_paths', '{"cr":"DG-SU1/cr/a.pdf","iban_cert":"DG-SU1/iban_cert/NEW.pdf"}'::jsonb,
  'status','pending', 'link_supplier_id','SUP-999', 'update_status','requested', 'resubmission_history','[]'::jsonb));
RESET ROLE;
DO $su4$
DECLARE r proc_supplier_registrations;
BEGIN
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-SU1';
  IF r.iban <> 'SA0380000000608010167519' OR r.city <> 'الرياض' OR r.doc_paths ->> 'iban_cert' <> 'DG-SU1/iban_cert/a.pdf' THEN
    RAISE EXCEPTION 'SU4 فشل: البيانات المعتمدة تغيّرت قبل القرار (iban=% city=%)', r.iban, r.city;
  END IF;
  IF r.update_status <> 'submitted' OR r.update_token IS NOT NULL OR r.pending_update ->> 'iban' <> 'SA4420000001234567891234' THEN
    RAISE EXCEPTION 'SU4 فشل: التحديث لم يُحفَظ معلَّقاً (%)', r.update_status;
  END IF;
  IF r.pending_update ? 'status' OR r.pending_update ? 'link_supplier_id' OR r.pending_update ? 'update_status'
     OR r.pending_update ? 'resubmission_history' THEN
    RAISE EXCEPTION 'SU4 فشل: حقل تحكّم دخل المعلّق: %', r.pending_update;
  END IF;
  IF r.status <> 'approved' OR r.link_supplier_id <> 'SUP-1' THEN RAISE EXCEPTION 'SU4 فشل: العميل غيّر الحالة/الرابط'; END IF;
  RAISE NOTICE 'SU4 ✅ التحديث معلَّق؛ المعتمد كما هو؛ الحالة والرابط لا يفرضهما العميل';
END $su4$;

-- ── SU5 — الرمز لمرّة واحدة ──
DO $su5$
DECLARE ok boolean := false;
BEGIN
  BEGIN PERFORM submit_registration_update('DG-SU1', (SELECT v ->> 0 FROM (SELECT jsonb_build_array(v) v FROM su_v WHERE k = 'tok') x), '{"city":"أبها"}'::jsonb);
  EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SU5 فشل: الرمز المستهلَك قُبِل'; END IF;
  RAISE NOTICE 'SU5 ✅ الرمز لمرّة واحدة';
END $su5$;

-- ── SU6 — المراجعون أُشعِروا (والميدانيّ لا) ──
DO $su6$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM proc_notifications WHERE recipient = 'su_rev' AND body LIKE '%DG-SU1%') THEN
    RAISE EXCEPTION 'SU6 فشل: المراجِع لم يُشعَر';
  END IF;
  IF EXISTS (SELECT 1 FROM proc_notifications WHERE recipient IN ('su_field','su_norev') AND body LIKE '%DG-SU1%') THEN
    RAISE EXCEPTION 'SU6 فشل: أُشعِر من لا يراجع';
  END IF;
  RAISE NOTICE 'SU6 ✅ الجرس للمراجعين وحدهم';
END $su6$;

-- ── SU7 — لا طلب تحديث جديد فوق تحديث لم يُراجَع ──
DO $su7$
DECLARE ok boolean := false;
BEGIN
  PERFORM su_as('su_rev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM request_registration_update('DG-SU1', '{}'::jsonb); EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SU7 فشل: طلبٌ جديد محا تحديثاً بانتظار المراجعة'; END IF;
  RAISE NOTICE 'SU7 ✅ طلبٌ جديد لا يمحو تحديثاً لم يُراجَع';
END $su7$;

-- ── SU8 — القبول الجزئيّ: المقبول وحده يُكتب، والسجلّ يحفظ ما قبله ──
SELECT su_as('su_rev@aldeyabi.com');
SET ROLE authenticated;
INSERT INTO su_v VALUES ('ap', apply_registration_update('DG-SU1', ARRAY['iban','doc_paths','status','not_a_column']));
RESET ROLE;
DO $su8$
DECLARE r proc_supplier_registrations; ap jsonb := (SELECT v FROM su_v WHERE k = 'ap'); h jsonb;
BEGIN
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-SU1';
  IF r.iban <> 'SA4420000001234567891234' OR r.doc_paths ->> 'iban_cert' <> 'DG-SU1/iban_cert/NEW.pdf' THEN
    RAISE EXCEPTION 'SU8 فشل: المقبول لم يُكتب (%)', r.iban;
  END IF;
  IF r.city <> 'الرياض' OR r.account_holder <> 'مؤسسة التحديث' THEN
    RAISE EXCEPTION 'SU8 فشل: كُتب ما لم يُقبل (city=% holder=%)', r.city, r.account_holder;
  END IF;
  IF r.status <> 'approved' OR r.update_status IS NOT NULL OR r.pending_update IS NOT NULL THEN
    RAISE EXCEPTION 'SU8 فشل: حالة ما بعد القبول (status=% upd=%)', r.status, r.update_status;
  END IF;
  IF (ap -> 'applied') @> '["status"]' OR (ap -> 'applied') @> '["not_a_column"]' OR jsonb_array_length(ap -> 'applied') <> 2 THEN
    RAISE EXCEPTION 'SU8 فشل: قُبِل مفتاح خارج القائمة البيضاء: %', ap -> 'applied';
  END IF;
  h := r.resubmission_history -> -1;
  IF h ->> 'kind' <> 'update' OR h -> 'data' ->> 'iban' <> 'SA0380000000608010167519' OR h ->> 'by' <> 'su_rev' THEN
    RAISE EXCEPTION 'SU8 فشل: السجلّ لم يحفظ صورة ما قبل القبول: %', h;
  END IF;
  RAISE NOTICE 'SU8 ✅ قبول جزئيّ: الآيبان والوثيقة فقط، وما قبلهما في السجلّ باسم المراجِع';
END $su8$;

-- ── SU9 — الرفض: المعتمد يبقى، والسبب والمقترَح في السجلّ ──
SELECT su_as('su_rev@aldeyabi.com');
SET ROLE authenticated;
SELECT request_registration_update('DG-SU1', '{"general":"جولة ثانية"}'::jsonb);
RESET ROLE;
SELECT update_token AS tok2 FROM proc_supplier_registrations WHERE id = 'DG-SU1' \gset
SET ROLE anon;
SELECT submit_registration_update('DG-SU1', :'tok2', '{"city":"تبوك"}'::jsonb);
RESET ROLE;
DO $su9$
DECLARE ok boolean := false; r proc_supplier_registrations;
BEGIN
  PERFORM su_as('su_rev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM reject_registration_update('DG-SU1', ''); EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'SU9 فشل: رفضٌ بلا سبب قُبِل'; END IF;
  PERFORM reject_registration_update('DG-SU1', 'المدينة لا تطابق العنوان الوطني');
  RESET ROLE;
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-SU1';
  IF r.city <> 'الرياض' OR r.update_status IS NOT NULL
     OR (r.resubmission_history -> -1 ->> 'kind') <> 'update_rejected'
     OR (r.resubmission_history -> -1 -> 'proposed' ->> 'city') <> 'تبوك' THEN
    RAISE EXCEPTION 'SU9 فشل: city=% upd=% last=%', r.city, r.update_status, r.resubmission_history -> -1;
  END IF;
  RAISE NOTICE 'SU9 ✅ الرفض يُبقي المعتمد ويحفظ السبب والمقترَح';
END $su9$;

-- ── SU10 — القبول بلا حقل مرفوض، والقبول من غير المراجِع مرفوض ──
DO $su10$
DECLARE ok1 boolean := false; ok2 boolean := false;
BEGIN
  UPDATE proc_supplier_registrations SET update_status = 'submitted', pending_update = '{"city":"حائل"}' WHERE id = 'DG-SU1';
  PERFORM su_as('su_rev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM apply_registration_update('DG-SU1', ARRAY[]::text[]); EXCEPTION WHEN raise_exception THEN ok1 := true; END;
  PERFORM su_as('su_field@aldeyabi.com');
  BEGIN PERFORM apply_registration_update('DG-SU1', ARRAY['city']); EXCEPTION WHEN insufficient_privilege THEN ok2 := true; END;
  IF NOT ok1 THEN RAISE EXCEPTION 'SU10 فشل: قبولٌ فارغ مرّ'; END IF;
  IF NOT ok2 THEN RAISE EXCEPTION 'SU10 فشل: موظّف ميدانيّ قبِل تحديثاً'; END IF;
  RAISE NOTICE 'SU10 ✅ القبول يتطلّب حقلاً ومراجِعاً';
END $su10$;

-- ── SU10ب — معلَّقٌ يحمل عمود تحكّم (كتابة قديمة/مباشرة) لا يُقبَل ولا يُسجَّل «مقبولاً» ──
DO $su10b$
DECLARE ap jsonb; r proc_supplier_registrations;
BEGIN
  UPDATE proc_supplier_registrations SET update_status = 'submitted',
         pending_update = '{"city":"حائل","status":"rejected","link_supplier_id":"SUP-X"}' WHERE id = 'DG-SU1';
  PERFORM su_as('su_rev@aldeyabi.com');
  SET LOCAL ROLE authenticated;
  ap := apply_registration_update('DG-SU1', ARRAY['city','status','link_supplier_id']);
  RESET ROLE;
  SELECT * INTO r FROM proc_supplier_registrations WHERE id = 'DG-SU1';
  IF ap -> 'applied' <> '["city"]'::jsonb OR (r.resubmission_history -> -1 -> 'accepted') <> '["city"]'::jsonb THEN
    RAISE EXCEPTION 'SU10ب فشل: السجلّ يقول قُبِل %', ap -> 'applied';
  END IF;
  IF r.status <> 'approved' OR r.link_supplier_id <> 'SUP-1' OR r.city <> 'حائل' THEN
    RAISE EXCEPTION 'SU10ب فشل: status=% link=% city=%', r.status, r.link_supplier_id, r.city;
  END IF;
  RAISE NOTICE 'SU10ب ✅ عمود التحكّم في المعلَّق لا يُكتب ولا يُسجَّل مقبولاً';
END $su10b$;

-- ── SU11 — الصلاحيات: anon لا يطلب ولا يقبل؛ لا تنفيذ لـPUBLIC ──
DO $su11$
BEGIN
  IF has_function_privilege('anon', 'request_registration_update(text,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'apply_registration_update(text,text[])', 'EXECUTE')
     OR has_function_privilege('anon', 'reject_registration_update(text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'SU11 فشل: anon يملك أفعال المراجِع';
  END IF;
  IF NOT has_function_privilege('anon', 'submit_registration_update(text,text,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'get_registration_for_update(text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'SU11 فشل: صفحة المورّد لا تستطيع القراءة/الإرسال';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.routine_privileges
              WHERE grantee = 'PUBLIC' AND routine_name IN ('request_registration_update','apply_registration_update',
                    'reject_registration_update','submit_registration_update','get_registration_for_update','reg_update_keys')) THEN
    RAISE EXCEPTION 'SU11 فشل: PUBLIC ينفّذ';
  END IF;
  RAISE NOTICE 'SU11 ✅ anon: قراءة/إرسال بالرمز فقط · أفعال المراجِع للمسجَّل';
END $su11$;

-- ── SU12 — القائمة البيضاء تطابق أعمدة الجدول فعلاً (لا اسم متوهَّم) ──
DO $su12$
DECLARE v_bad text[];
BEGIN
  SELECT array_agg(k) INTO v_bad FROM unnest(reg_update_keys()) k
   WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_name = 'proc_supplier_registrations' AND column_name = k);
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'SU12 فشل: مفاتيح بلا عمود: %', v_bad; END IF;
  IF 'status' = ANY (reg_update_keys()) OR 'link_supplier_id' = ANY (reg_update_keys())
     OR 'revision_token' = ANY (reg_update_keys()) THEN
    RAISE EXCEPTION 'SU12 فشل: عمود تحكّم في القائمة البيضاء';
  END IF;
  RAISE NOTICE 'SU12 ✅ القائمة البيضاء أعمدة حقيقية بلا أعمدة تحكّم';
END $su12$;

DROP FUNCTION su_as(text);
DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-SU%';
