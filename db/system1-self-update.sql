-- ═══════════════════════════════════════════════════════════════════════════
-- نظام 1 — التحديث الذاتيّ للمورّد المعتمد + معالجة نقاط ضعف رابط التحديث (2026-12-12)
-- ═══════════════════════════════════════════════════════════════════════════
-- يتطلّب: db/system1-supplier-update-request.sql. آمنة للتشغيل أكثر من مرّة.
--
-- نقاط الضعف التي تعالجها:
--   ١) الرابط بلا صلاحية زمنية — رابطٌ في صندوق بريد قديم يفتح البيانات البنكية للمنشأة
--      إلى الأبد. الآن: 14 يوماً من آخر إصدار (reg_update_ttl)، تُفرَض في القراءة والإرسال.
--   ٢) الرمز من random() — مولّد غير تشفيريّ. الآن: gen_random_uuid() (مولّد قويّ، أساسيّ في PG13+).
--   ٣) إصدار رابط جديد يُبطل رابطاً أُرسل للمورّد للتوّ — إن طلب المراجِع مرّتين، أو طلب
--      المورّد بنفسه بعد طلب المراجِع، صار في صندوقه رابطٌ ميّت. الآن: الرابط الصالح **يُعاد**
--      ولا يُستبدَل (تُحدَّث الملاحظات ويُمدَّد الأجل فقط).
--   ٤) المورّد لا يملك طلب الرابط بنفسه — يطلب ثمّ ينتظر المراجِع. الآن:
--      self_request_registration_update — **خادميّة بحتة** (service_role)، تستدعيها
--      /api/reg-recover بعد خانقها، والرابط يذهب للبريد المخزَّن في الطلب وحده.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION reg_update_ttl()
RETURNS interval LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT interval '14 days' $$;

CREATE OR REPLACE FUNCTION reg_new_token()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

-- الرابط صالح؟ — مصدر واحد للقراءة والإرسال والإعادة
CREATE OR REPLACE FUNCTION reg_update_link_live(p_row proc_supplier_registrations)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p_row.status = 'approved' AND p_row.update_status IS NOT DISTINCT FROM 'requested'
     AND p_row.update_token IS NOT NULL AND p_row.update_requested_at IS NOT NULL
     AND p_row.update_requested_at > now() - reg_update_ttl()
$$;

-- ١) طلب المراجِع — يُعيد الرابط الصالح ولا يُبطله
CREATE OR REPLACE FUNCTION request_registration_update(p_id text, p_notes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations; v_token text; v_reused boolean := false;
BEGIN
  IF NOT reg_can_review() THEN RAISE EXCEPTION 'غير مصرّح: مراجعة التسجيلات' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF v_row.status <> 'approved' THEN RAISE EXCEPTION 'طلب التحديث للموردين المعتمدين فقط'; END IF;
  IF v_row.update_status = 'submitted' THEN
    RAISE EXCEPTION 'لدى المورّد تحديث بانتظار المراجعة — راجِعه أولاً';
  END IF;
  IF reg_update_link_live(v_row) THEN v_token := v_row.update_token; v_reused := true;
  ELSE v_token := reg_new_token(); END IF;
  UPDATE proc_supplier_registrations SET
    update_status = 'requested', update_token = v_token,
    update_notes = coalesce(p_notes, '{}'::jsonb)::text,
    update_requested_at = now(), update_requested_by = proc_me(),
    update_submitted_at = NULL, pending_update = NULL
  WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'token', v_token, 'reused', v_reused,
                            'expires_at', now() + reg_update_ttl());
END;
$$;

-- ٢) طلب المورّد بنفسه — خادميّ بحت. لا يرمي: يُرجِع حالة يقرّر الخادم بها ماذا يُرسل.
CREATE OR REPLACE FUNCTION self_request_registration_update(p_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations; v_token text; v_notes text; v_by text;
BEGIN
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_row.status <> 'approved' THEN RETURN jsonb_build_object('state', 'not_eligible'); END IF;
  IF v_row.update_status = 'submitted' THEN
    RETURN jsonb_build_object('state', 'under_review', 'submitted_at', v_row.update_submitted_at);
  END IF;
  IF reg_update_link_live(v_row) THEN
    -- رابطٌ صالح في يد المورّد (ربما من المراجِع بملاحظاته) — يُعاد كما هو، بلا تمديد
    RETURN jsonb_build_object('state', 'link', 'token', v_row.update_token, 'reused', true,
      'expires_at', v_row.update_requested_at + reg_update_ttl(),
      'by_reviewer', coalesce(v_row.update_requested_by, '') <> 'supplier');
  END IF;
  -- طلبٌ منتهٍ من المراجِع يُجدَّد بملاحظاته ونسبته (لا تضيع «المطلوب»)، وإلّا طلبٌ ذاتيّ جديد
  IF v_row.update_status = 'requested' THEN
    v_notes := v_row.update_notes; v_by := v_row.update_requested_by;
  ELSE
    v_notes := '{"self":true}'; v_by := 'supplier';
  END IF;
  v_token := reg_new_token();
  UPDATE proc_supplier_registrations SET
    update_status = 'requested', update_token = v_token, update_notes = v_notes,
    update_requested_at = now(), update_requested_by = v_by,
    update_submitted_at = NULL, pending_update = NULL
  WHERE id = p_id;
  RETURN jsonb_build_object('state', 'link', 'token', v_token, 'reused', false,
    'expires_at', now() + reg_update_ttl(), 'by_reviewer', v_by <> 'supplier');
END;
$$;

-- ٣) قراءة المورّد — بالرمز **وضمن الأجل**
CREATE OR REPLACE FUNCTION get_registration_for_update(p_id text, p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations;
BEGIN
  IF p_id IS NULL OR p_token IS NULL OR length(p_token) < 16 THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id;
  IF NOT FOUND OR NOT reg_update_link_live(v_row) OR v_row.update_token <> p_token THEN
    RETURN NULL;
  END IF;
  RETURN (to_jsonb(v_row) - ARRAY['revision_token','update_token','resubmission_history',
                                  'pending_update','metrics','review_notes','reviewed_by','last_notify'])
         || jsonb_build_object('update_expires_at', v_row.update_requested_at + reg_update_ttl());
END;
$$;

-- ٤) إرسال المورّد — الأجل نفسه (رابطٌ فُتح قبل انتهائه لا يُرسَل بعده)
CREATE OR REPLACE FUNCTION submit_registration_update(p_id text, p_token text, p_data jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations; v_pending jsonb; v_name text;
BEGIN
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'registration not found'; END IF;
  IF NOT reg_update_link_live(v_row) OR v_row.update_token <> p_token THEN
    RAISE EXCEPTION 'invalid token or state';
  END IF;
  SELECT coalesce(jsonb_object_agg(k, v), '{}'::jsonb) INTO v_pending
    FROM jsonb_each(coalesce(p_data, '{}'::jsonb)) AS e(k, v)
   WHERE k = ANY (reg_update_keys());
  UPDATE proc_supplier_registrations SET
    pending_update = v_pending, update_status = 'submitted',
    update_submitted_at = now(), update_token = NULL
  WHERE id = p_id;

  v_name := coalesce(nullif(v_row.legal_name_ar, ''), v_row.legal_name_en, p_id);
  BEGIN
    INSERT INTO proc_notifications (id, recipient, type, title, body, link, read)
    SELECT 'ntf_' || floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint || '_' || md5(u.username || random()::text),
           u.username, 'system', 'تحديث بيانات مورّد بانتظار المراجعة',
           v_name || ' — أرسل تحديث بياناته (' || p_id || ')', 'registrations', false
      FROM proc_users u
     WHERE u.active AND (u.role = 'admin' OR coalesce(u.permissions->>'can_review_registrations', 'true') <> 'false')
       AND coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(u.scope_sectors) = 'array' THEN u.scope_sectors END), 0) = 0;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END;
$$;

-- الصلاحيات: سحب صريح (Supabase تمنح ALL افتراضياً) ثم منح محدَّد
REVOKE ALL ON FUNCTION reg_update_ttl() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION reg_new_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION reg_update_link_live(proc_supplier_registrations) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION self_request_registration_update(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION self_request_registration_update(text) TO service_role;
REVOKE ALL ON FUNCTION request_registration_update(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION request_registration_update(text, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION get_registration_for_update(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_registration_for_update(text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION submit_registration_update(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION submit_registration_update(text, text, jsonb) TO anon, authenticated;
