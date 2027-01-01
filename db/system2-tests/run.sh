#!/usr/bin/env bash
# تشغيل تأكيدات نطاق موظفي الصيانة (النظام 2) على PostgreSQL محلّي.
#   PGHOST/PGPORT/PGUSER من البيئة، أو مثيل محلّي على 5433.
#   الاستعمال: bash db/system2-tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

DB="${DB:-system2_scope_test}"
export PGHOST="${PGHOST:-/tmp/pgsock}" PGPORT="${PGPORT:-5433}" PGUSER="${PGUSER:-postgres}"

psql -q -d postgres -c "DROP DATABASE IF EXISTS $DB;" >/dev/null
psql -q -d postgres -c "CREATE DATABASE $DB;"        >/dev/null

for f in db/system2-tests/00_stub.sql db/system2-staff-scope.sql db/system2-tests/10_scope.sql \
         db/system2-request-flow.sql db/system2-tests/11_flow.sql \
         db/system2-request-tracking.sql db/system2-tests/12_tracking.sql \
         db/system2-staff-invite.sql db/system2-tests/13_invite.sql \
         db/system2-request-numbering.sql db/system2-tests/14_numbering.sql \
         db/system2-scoped-least-privilege.sql db/system2-tests/15_least_privilege.sql \
         db/system2-notifications-hardening.sql db/system2-tests/16_notifications.sql \
         db/system2-scoped-table-lockdown.sql db/system2-tests/17_scoped_lockdown.sql \
         db/system2-field-permissions.sql db/system2-tests/18_field_permissions.sql \
         db/system2-purchase-request-workspace.sql db/system2-tests/19_purchase_request_workspace.sql \
         db/system2-request-closure.sql db/system2-tests/20_request_closure.sql \
         db/system2-approval-identity-and-history.sql db/system2-tests/21_approval_identity.sql \
         db/system2-email-token-revision.sql db/system2-tests/22_email_token_revision.sql \
         db/system2-pr-attachments-unlock.sql db/system2-tests/23_pr_attachments.sql \
         db/system2-request-workspace-clarity.sql db/system2-tests/24_workspace_clarity.sql \
         db/system2-notify-email.sql db/system2-tests/25_notify_email.sql \
         db/system2-item-lookup-and-units.sql db/system2-tests/26_item_lookup_units.sql \
         db/system2-closure-on-link.sql db/system2-tests/27_closure_on_link.sql \
         db/system2-anon-execute-hardening.sql db/system2-tests/28_anon_execute.sql \
         db/system2-tests/29_resubmit_full_fields.sql \
         db/system2-tests/30_supplier_update.sql \
         db/system2-tests/31_cr_status.sql \
         db/system2-tests/32_self_update.sql \
         db/system2-tests/33_registration_write_guard.sql \
         db/system2-tests/34_field_catalog_view.sql \
         db/system2-lookup-views-readonly.sql db/system2-tests/35_permissions_effective.sql \
         db/system2-tests/36_permissions_coverage.sql; do
  printf '  %-42s' "$(basename "$f")"
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null 2>/tmp/s2t.err \
    && echo "ok" \
    || { echo "FAILED"; grep -m3 'ERROR' /tmp/s2t.err || cat /tmp/s2t.err; exit 1; }
done

# الهجرة idempotent — إعادة تشغيلها يجب ألّا تكسر شيئاً
printf '  %-42s' "re-run (idempotent)"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-staff-scope.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-request-flow.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-request-tracking.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-staff-invite.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-notifications-hardening.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-request-numbering.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-scoped-table-lockdown.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-field-permissions.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-purchase-request-workspace.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-approval-identity-and-history.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-email-token-revision.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-pr-attachments-unlock.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-request-workspace-clarity.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-notify-email.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-item-lookup-and-units.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-closure-on-link.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-anon-execute-hardening.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system1-resubmit-full-fields.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system1-supplier-update-request.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system1-registration-cr-status.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system1-self-update.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system1-registration-write-guard.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-field-catalog-view.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-lookup-views-readonly.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-permissions-effective.sql >/dev/null 2>&1 \
  && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f db/system2-permissions-coverage.sql >/dev/null 2>&1 \
  && echo "ok" || { echo "FAILED"; exit 1; }

psql -q -d postgres -c "DROP DATABASE IF EXISTS $DB;" >/dev/null
echo "✓ النطاق (SC1–SC16) · دورة الطلب (FL1–FL16) · المتابعة (TR1–TR10) · الدعوة (IV1–IV3)"
echo "  الترقيم (NM1–NM6) · أقلّ امتياز (LP1–LP5) · الإشعارات (NT1–NT9) · الإقفال (LK1–LK9) · مساحة العمل (WS1–WS43)"
echo "  هويّة المعتمِدين (AI1–AI9) · ختم رمز البريد بالإصدار (TK1–TK8)"
echo "  مرفقات الطلب والمناقشة (PA1–PA12) · وضوح مساحة الطلبات (WC1–WC10)"
echo "  عنوان المراسلة (NE1–NE7) · الكتالوج والوحدات (IL0–IL9)"
echo "  الإقفال عند الربط وتحرير الملغى (CO0–CO14) · سحب تنفيذ anon (AX0–AX7)"
echo "  نظام 1: إعادة تقديم التسجيل بلا حقل يضيع (RS0–RS9)"
echo "  نظام 1: تحديث بيانات المورّد المعتمد (SU1–SU12) · السجل المسجّل مسبقاً (CR0–CR8)"
echo "  نظام 1: التحديث الذاتيّ وأجل رابط التحديث (SS0–SS10)"
echo "  نظام 1: حراسة الكتابة على طلبات التسجيل (RW0–RW10)"
echo "  تصفّح الكتالوج والسجل السعري للميدان قراءةً فقط (FC0–FC7)"
echo "  صلاحيات مؤثِّرة: كل شاشة بمفتاح ونطاق صريح (PE0–PE20)"
echo "  تغطية الصلاحيات والأدوار والمؤقتة (PC0–PC17) — خروج 0"
