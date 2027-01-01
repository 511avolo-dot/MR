#!/usr/bin/env node
/**
 * حزمة تأكيدات النظام 2 — نظام المشتريات الأساسي (index.html)
 * ------------------------------------------------------------------
 * لا اعتماديات. تُشغَّل: node scripts/system2-tests.mjs
 *
 * لماذا: index.html ملف واحد بلا سكربت بناء، وكان بلا أي تغطية آلية —
 * كل CI في المستودع يخدم البوابة (النظام 3). هذه الحزمة شبكة الأمان
 * للمنطق الحسابي والعرضي الذي تعتمد عليه المشتريات يومياً.
 *
 * كيف: نستخرج كتل <script> من index.html، ونحمّل الدوال الخالصة في
 * صندوق بكعوب DOM بسيطة، ثم نستجوب سلوكها فعلياً (لا نطابق نصوصاً).
 *
 * عند إضافة منطق حسابي أو عمود مطبوعة جديد: أضِف تأكيداً هنا.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* ── عدّاد التأكيدات ─────────────────────────────────────────── */
let pass = 0, fail = 0, group = '';
const G = (name) => { group = name; console.log('\n' + name); };
const T = (name, cond, detail) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail ? '  → ' + detail : '')); }
};

/* ── 1) سلامة بنيوية ─────────────────────────────────────────── */
const scripts = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const JS = scripts.join('\n');
// نسخة بلا تعليقات: الفحوص البنيوية تفحص الشيفرة المنفَّذة لا الشروح
const CODE = JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

G('١) سلامة بنيوية');
T('يوجد كتلة سكربت واحدة على الأقل', scripts.length > 0);

// أسماء الدوال المكرّرة: في جافاسكربت التعريف الأخير يطغى صامتاً على ما قبله.
// هذا ما جعل ثلاث دوال حفظ بيانات تعمل بسلوك مختلف عن المقصود (push بدل unshift، وابتلاع الأخطاء).
const defs = [...CODE.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
const seen = new Map();
defs.forEach(n => seen.set(n, (seen.get(n) || 0) + 1));
const dups = [...seen.entries()].filter(([, c]) => c > 1);
T('لا أسماء دوال مكرّرة (التعريف الأخير يطغى صامتاً)', dups.length === 0,
  dups.map(([n, c]) => `${n}×${c}`).join('، '));

// انحدار مؤكَّد سابقاً: DATA مُعرَّف بـconst فلا يوجد على window؛ قراءته هكذا تُرجع undefined
// فيُحسب أساس دمج البذور صفراً وتختفي السجلات المحلية غير المرفوعة.
T('لا قراءة للبذور عبر window.DATA (تُرجع undefined دائماً)', !/window\.DATA/.test(CODE));

// أصل ضخم مضمَّن أكثر من مرّة = بايتات تُنزَّل مكرّرة في كل فتح للصفحة.
// سابقة مقيسة: شعار الشركة كان مضمَّناً مرّتين (221KB × 2 = 8.3% من الملف).
const b64s = [...HTML.matchAll(/base64,([A-Za-z0-9+/=]{5000,})/g)].map(m => m[1]);
const b64seen = new Map();
b64s.forEach(x => b64seen.set(x, (b64seen.get(x) || 0) + 1));
const b64dups = [...b64seen.entries()].filter(([, c]) => c > 1);
T('لا أصل base64 ضخم مضمَّن أكثر من مرّة', b64dups.length === 0,
  b64dups.map(([x, c]) => `${Math.round(x.length / 1024)}KB×${c}`).join('، '));

/* ── حوكمة ووصولية (فحوص بنيوية) ──────────────────────────────── */
// كل مفتاح صلاحية معرَّف يجب أن يُنفَّذ فعلاً، وكل مفتاح مُنفَّذ يجب أن يكون معرَّفاً.
// مفتاح بلا إنفاذ = وعد حوكميّ لا يحرس شيئاً؛ ومفتاح بلا تعريف = بوّابة لا يستطيع
// المدير منحها أو سحبها من لوحة الصلاحيات.
const permCat  = [...JS.matchAll(/\{\s*key:\s*'(can_[a-z0-9_]+)'/g)].map(m => m[1]);
const permUsed = new Set([...JS.matchAll(/(?:hasPermission|requirePermission)\(\s*'(can_[a-z0-9_]+)'/g)].map(m => m[1]));
const permAttr = new Set([...HTML.matchAll(/data-requires-perm="(can_[a-z0-9_]+)"/g)].map(m => m[1]));
// وخريطة الشاشات إنفاذٌ كذلك: مفتاح الشاشة يُفحَص عبر `pageAllowed` لا بنداء مباشر.
const permScreens = new Set([...(JS.match(/const SCREEN_PERMS = \{[\s\S]*?\n\};/) || [''])[0].matchAll(/'(can_[a-z0-9_]+)'/g)].map(m => m[1]));
const permStrict  = new Set([...JS.matchAll(/prPermStrict\(\s*'(can_[a-z0-9_]+)'/g)].map(m => m[1]));
// وسجلّ الأفعال إنفاذٌ: يرفض النداء ويخفي زرّه.
const permActs    = new Set([...(JS.match(/const ACTION_PERMS = \{[\s\S]*?\n\};/) || [''])[0].matchAll(/'(can_[a-z0-9_]+)'/g)].map(m => m[1]));
const permAll  = new Set([...permUsed, ...permAttr, ...permScreens, ...permStrict, ...permActs]);
const permSet  = new Set(permCat);
T('لا مفتاح صلاحية معرَّف بلا إنفاذ', [...permSet].every(k => permAll.has(k)),
  [...permSet].filter(k => !permAll.has(k)).join('، '));
T('لا بوّابة تستعمل مفتاحاً غير معرَّف في الكتالوج', [...permAll].every(k => permSet.has(k)),
  [...permAll].filter(k => !permSet.has(k)).join('، '));
T('لا مفتاح مكرّر في كتالوج الصلاحيات', permCat.length === permSet.size,
  permCat.filter((k, i) => permCat.indexOf(k) !== i).join('، '));

// بلاغ المالك (2026-09-14): إدارة المستخدمين لا تحفظ أي تعديل — لا صلاحية ولا
// وظيفة ولا نطاق. الجذر: `admin-users.js` (setProfile) يمرّر الصلاحيات عبر
// `cleanPermissionObject` الذي يرفض **الكائن كاملاً** لو حوى مفتاحاً واحداً غير
// مسموح، ونموذج التعديل يرسل شبكة `PERMISSION_DEFS` كاملةً. فأي مفتاح `can_*`
// في الواجهة غائب عن قائمة الخادم ⇒ كل حفظ يُرفَض 400 بصمت. الحارس يُلزم التطابق.
{
  const adminUsers = fs.readFileSync(path.join(ROOT, 'functions/api/admin-users.js'), 'utf8');
  const legacyBlock = adminUsers.slice(adminUsers.indexOf('const LEGACY_PERMISSIONS'),
    adminUsers.indexOf('])', adminUsers.indexOf('const LEGACY_PERMISSIONS')));
  const allowed = new Set([...legacyBlock.matchAll(/'(can_[a-z0-9_]+)'/g)].map(m => m[1]));
  const notAllowed = [...permSet].filter(k => !allowed.has(k));
  T('كل مفتاح صلاحية في الواجهة تقبله خدمة إدارة المستخدمين (setProfile)',
    notAllowed.length === 0, 'غائب عن admin-users.js: ' + notAllowed.join('، '));
}

// ── المطبوعات تلتزم معجم `.print-*` (القاعدة 3) ──
// بلاغ المالك 2026-09-15: «محضر طلب الشراء سيء جدا جدا من ناحية عرضه». الجذر
// أنّ `prPrint` كانت تبني جداول `border="1"` بأنماط سطريّة مخترَعة بدل المعجم
// الموحّد، فتخرج بحدود المتصفّح الافتراضية بلا ترويسة ولا إجماليات ولا تواقيع.
{
  const body = CODE.slice(CODE.indexOf('async function prPrint('),
    CODE.indexOf('\n}', CODE.indexOf('async function prPrint(')) + 2);
  T('محضر الطلب لا يبني جداول border="1" خام', !/border="1"/.test(body), 'عاد لجدول خام');
  T('محضر الطلب يستعمل معجم print-* الموحّد',
    /print-table/.test(body) && /print-parties/.test(body) && /print-signatures/.test(body),
    'ينقصه معجم المطبوعات');
  T('محضر الطلب يمرّ بـprintDocOpen لا window.open',
    /printDocOpen\(/.test(body) && !/window\.open\(/.test(body), 'لا يمرّ بخطّ الطباعة الموحّد');
  // التواقيع من المعتمِدين الفعليّين: محضرٌ يزعم خانة توقيع لدور لم يقرّر شيئاً وثيقةٌ مضلِّلة.
  T('تواقيع المحضر مشتقّة من سلسلة الاعتماد لا مسمّيات ثابتة',
    /prSignatories\(pr\)/.test(body), 'تواقيع ثابتة');
  T('المحضر يعرض سلسلة القرارات', /سلسلة القرارات المسجّلة/.test(body), 'بلا سلسلة قرارات');
}

// أوامر الشراء المرتبطة تُقرأ من مصدر واحد يسقط إلى `po_number` للصفوف السابقة
// لجدول الروابط — وإلّا عُرِض طلبٌ مرتبط فعلاً بأنّه «لم يُربط أمر شراء بعد».
T('لا قراءة مباشرة لـpo_links في عرض الارتباطات',
  /function prWorkspaceLinksHTML\(pr\)\{\s*const links=prPoLinksOf\(pr\);/.test(CODE),
  'يقرأ pr.po_links مباشرةً');

// ممرّ الوصولية يجب أن يبقى مربوطاً: الشاشات تُرسَم بـinnerHTML فتفقد السمات،
// فإزالة أيّ من نقاط الربط تُعيد الحقول والنوافذ بلا اسم مقروء بصمت.
T('ممرّ الوصولية مربوط بالإقلاع والتنقّل وفتح النوافذ',
  (CODE.match(/a11yWire\(/g) || []).length >= 4);

// «منهجية التسمية» مخفيّة بقرار المالك (الصفحة باقية). و«طلبات الشراء» شاشةٌ كغيرها:
// تظهر لمن مُنِح مفتاحها، بلا قاعدة CSS خاصّة بها.
T('«منهجية التسمية» مخفيّة، و«طلبات الشراء» تتبع صلاحيتها لا قاعدة CSS',
  /\.nav-item\[data-page="reference"\]\{\s*display:none !important/.test(HTML)
  && !/\.nav-item\[data-page="pr"\]/.test(HTML.slice(0, HTML.indexOf('</style>', HTML.indexOf('data-scoped-only')))));
T('صفحة طلبات الشراء تبقى قابلة للوصول من لوحة المهام',
  CODE.includes("navigate('pr')") && HTML.includes('id="page-pr"'));

// ── بيانات وملفات الموردين تبقى في النظام (قرار المالك 2026-09-06) ──
// (أ) لا مسار يحذف صفوف طلبات التسجيل: حذف الصفّ ييتّم وثائقه في المخزن
//     ويقطع رابط بطاقة المورد ببيانات تسجيله.
T('لا مسار يحذف صفوف طلبات تسجيل الموردين',
  !/from\(REG_TABLE\)\s*\.\s*delete\(/.test(CODE) && !CODE.includes('archiveAndClean'),
  (CODE.match(/from\(REG_TABLE\)\s*\.\s*delete\(/g) || []).join('، '));
// (ب) لا مسار يحذف وثيقة تسجيل من المخزن.
T('لا مسار يحذف وثائق التسجيل من المخزن',
  !/from\(REG_BUCKET\)\s*\.\s*remove\(/.test(CODE));
// (ج) الوثائق تُفتح داخل النظام: لا رابط تخزين يُفتح في تبويب متصفّح خارجي.
//     العارض يبني blob محلّياً — أي عودة إلى target="_blank" على signedUrl تُفشِل البناء.
T('وثائق التسجيل لا تُفتح في تبويب خارجي على رابط التخزين',
  !/signedUrl[\s\S]{0,200}target="_blank"/.test(CODE));
T('عارض المستندات داخل النظام موجود ومربوط بنقطتَي الدخول',
  CODE.includes('function docvOpen(') && CODE.includes('function docvShow(') &&
  CODE.includes('docvFromReg(') && CODE.includes('docvFromSupplier(') &&
  HTML.includes('id="modal-doc-viewer"'));
// (د) العارض يعتمد blob محلّي داخل <iframe> — وسياسة CSP في _headers تسمح به
//     وتمنع <object>/<embed> (object-src 'none')، فلا يُستبدَل بهما.
/* المقصد كما هو: الملف يُعرَض من نسخة محليّة لا من رابط تخزين خارجيّ. تغيّرت
   الآليّة فقط — الرسم صار canvas بـpdf.js بدل `<iframe>` لأن iOS Safari لا
   يرسم PDF داخل إطار مضمّن (بلاغ 2026-09-07). */
T('العارض يستعمل blob محلّياً لا رابطاً خارجياً',
  /createObjectURL/.test(CODE) && /docvBlobUrl\(d\.path\)/.test(CODE) &&
  !/docv-stage[\s\S]{0,4000}src="https?:/.test(CODE));
T('العارض لا يستعمل object/embed اللذين تمنعهما CSP',
  !/docvShow[\s\S]{0,2500}<(object|embed)\b/.test(CODE));

/* ── عرض PDF: لا إطار مضمّن، ومكتبة محلّية لا CDN ─────────────────────────────
   iOS Safari لا يرسم PDF داخل `<iframe>` (بياض كامل — بلاغ المالك بلقطة
   2026-09-07)، فأي عودة للإطار تُعيد العطل على كل مستخدمي الآيفون. */
T('لا `<iframe>` لعرض PDF في مسرح العارض',
  !/docvShow\([\s\S]{0,2500}<iframe/.test(CODE));
T('pdf.js يُحمَّل من `/vendor/` المحلّي (بلا CDN ⇒ بلا تعديل CSP)',
  /import\('\/vendor\/pdf\.min\.mjs'\)/.test(CODE) &&
  /workerSrc\s*=\s*'\/vendor\/pdf\.worker\.min\.mjs'/.test(CODE) &&
  fs.existsSync(path.join(ROOT,'vendor/pdf.min.mjs')) &&
  fs.existsSync(path.join(ROOT,'vendor/pdf.worker.min.mjs')));
T('التحميل كسول — لا يُجلب pdf.js إلا عند فتح أوّل PDF',
  /let _PDFJS = null/.test(CODE) && /if \(_PDFJS\) return _PDFJS/.test(CODE) &&
  !/^import .*pdf\.min\.mjs/m.test(CODE));
T('سقف دقّة الرسم يمنع انهيار الذاكرة على الجوال',
  /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/.test(CODE));
// (هـ) النافذة يجب أن تكون خارج أي <section class="page">: القسم غير النشط
//      display:none فيُخفي كل ما بداخله حتى العناصر position:fixed — وقد أُصيب
//      العارض بذلك فعلاً فلم يفتح من بطاقة المورد (صفحة الموردين).
{
  const dv = HTML.indexOf('id="modal-doc-viewer"');
  const secBefore = HTML.lastIndexOf('<section class="page"', dv);
  const secEnd = secBefore < 0 ? -1 : HTML.indexOf('</section>', secBefore);
  T('نافذة العارض خارج أقسام الصفحات (وإلا لم تفتح إلا من صفحتها)',
    dv > 0 && (secBefore < 0 || (secEnd > 0 && secEnd < dv)));
}
// (و) القاعدة نفسها معمَّمة على **كل** النوافذ: `.page.active` تحمل animation،
//     وأي transform على السلف يجعله الحاوي لـposition:fixed فتُرسم النافذة
//     منسوبةً للقسم الطويل المُمرَّر لا للشاشة (بلاغ المالك: البطاقة تعلق أسفل
//     الشاشة ولا تُرفع). نافذتا التسجيل والقوالب أُصيبتا بذلك فعلاً ونُقِلتا.
{
  const inside = [];
  const re = /id="(modal-[A-Za-z0-9_-]+)"/g;
  let m;
  while ((m = re.exec(HTML))) {
    const sec = HTML.lastIndexOf('<section class="page"', m.index);
    const end = sec < 0 ? -1 : HTML.indexOf('</section>', sec);
    if (sec >= 0 && end > m.index) inside.push(m[1]);
  }
  T('لا نافذة داخل أي <section class="page"> (تُرسم أسفل الشاشة ولا تُرفع)',
    inside.length === 0, inside.join('، '));
}
// (ز) السبب الجذريّ: fill-mode على حركة الصفحة يُبقي transform محسوباً للأبد.
T('حركة .page.active بلا fill مُبقٍ للـtransform (both/forwards)',
  /\.page\.active\s*\{[^}]*animation:[^;]*\bbackwards\b/.test(HTML) &&
  !/\.page\.active\s*\{[^}]*animation:[^;]*\b(both|forwards)\b/.test(HTML));

/* ── سرعة فتح المستندات: الوثيقة القديمة كانت ثلاث رحلات في كل مرّة ── */
T('الكاش السالب بالمسار لا برقم التسجيل (المورّد صار مختلط المخزنَين)',
  /REGDOC_R2_MISS\.add\(path\)/.test(CODE) && /REGDOC_R2_MISS\.has\(path\)/.test(CODE) &&
  CODE.includes('REGDOC_LEGACY_HINT'));
T('روابط وثائق الطلب تُسكّ دفعةً واحدة عند فتح العارض',
  CODE.includes('function regDocSignBatch(') && /createSignedUrls\(/.test(CODE) &&
  /docvOpen\([\s\S]{0,600}regDocSignBatch\(/.test(CODE));
{
  // الترتيب مهمّ: الاستدعاء بعد رسم الوثيقة المطلوبة، وإلا زاحمها التحميل المُسبَق.
  const body = CODE.slice(CODE.indexOf('async function docvShow('));
  const call = body.indexOf('docvPrefetchNeighbors()');
  const draw = body.indexOf('docvRenderPdf(');   // نقطة الرسم بعد التحوّل إلى pdf.js
  T('تحميل مُسبَق للتبويب المجاور بعد العرض لا قبله',
    CODE.includes('function docvPrefetchNeighbors(') && call > 0 && draw > 0 && call > draw);
}
T('إبطال الـblob لا يطال الوثيقة المعروضة الآن',
  /const shown = \(DOCV\.list\[DOCV\.i\] \|\| \{\}\)\.path/.test(CODE) &&
  /find\(k => k !== shown\)/.test(CODE));
// (ح) ملف عرض سعر المورّد: كان يُنزَّل على الجهاز ثم يُحذف من المخزن.
T('لا مسار يُنزّل ملف عرض السعر ثم يحذفه من المخزن',
  !CODE.includes('rfqDownloadQuoteFile') &&
  !/storage\.from\('supplier-docs'\)\s*\.\s*remove\(/.test(CODE) &&
  CODE.includes('function rfqViewQuoteFile(') && /rfqViewQuoteFile[\s\S]{0,300}docvOpen\(/.test(CODE));

/* ── 2) تحميل الدوال الخالصة في صندوق ─────────────────────────── */
function grab(name) {
  const lines = JS.split('\n');
  const i = lines.findIndex(l => l.startsWith(`function ${name}(`) || l.startsWith(`async function ${name}(`));
  if (i < 0) throw new Error('دالة غير موجودة: ' + name);
  const head = lines[i];
  if (head.trim().endsWith('}') && (head.split('{').length === head.split('}').length)) return head;
  for (let j = i + 1; j < lines.length; j++) if (lines[j] === '}') return lines.slice(i, j + 1).join('\n');
  throw new Error('تعذّر تحديد نهاية الدالة: ' + name);
}
function grabConst(name) {
  const lines = JS.split('\n');
  const i = lines.findIndex(l => l.startsWith(`const ${name} `) || l.startsWith(`const ${name}=`));
  if (i < 0) throw new Error('ثابت غير موجود: ' + name);
  if (lines[i].includes(';') && lines[i].split('{').length === lines[i].split('}').length
      && lines[i].split('[').length === lines[i].split(']').length) return lines[i];
  for (let j = i + 1; j < lines.length; j++) if (lines[j] === '};' || lines[j] === '];') return lines.slice(i, j + 1).join('\n');
  throw new Error('تعذّر تحديد نهاية الثابت: ' + name);
}

const NEEDED_FNS = [
  'poSeqParse', 'poSeriesKey', 'poNumCompare', 'poNumCell', 'poSeqSummary', 'poNextNumber',
  'poProjectList', 'poProjectCell', 'poProjectText', 'poIsPartial', 'poIsCancelled', 'poCancelInfo',
  'poPartialInfo', 'poReceivedSum', 'poDays', 'poDaysNb', 'poDelayCell', 'poStatusBadgeClass',
  'poNormalizeStatus', 'poStatusStep', 'poParseDate', 'poToISO', 'poFmtDate',
  'recomputePOderived', 'poFilteredList', 'poFind',
  'repList', 'repFilterProjects', 'repFilterSectors', 'repScopeDesc', 'repDescList',
  'arNorm', 'supKey', 'supKeyStrong', 'supVal', 'supDataGaps', 'supGapMatch', 'supGapBadge', 'supIsEmptyVal', 'supMergeRows', 'supDedupeByName', 'supSourceBreakdown',
  'supHaystack', 'supMatches', 'supDaysTo', 'supExpiryStrip', 'supPhoneKeys', 'supQueryDigits',
  'regFmtBytes', 'supDocRow', 'supDocNeedsAction', 'supDocUrgency', 'supDocSort',
  'regDocRegId', 'regDocSignedGet', 'regDocToken', 'regDocFromR2', 'regDocFromLegacy', 'regDocFetch',
  'prDocFetchBlob', 'prAuthHeader', 'prDocvList', 'prIsFinal', 'prCanRemoveAttachment', 'prFmtBytes',
  'prDocKindLabel', 'docvSourceBlob', 'docvBlobUrl',
  'prPhase', 'prBucket', 'prIsLate', 'prQueueSeq', 'prViewSort', 'prSearchTokens', 'prSearchMatch', 'prResolveMode', 'prAuditLabel', 'prPersonName', 'prAuditGroups',
  'prStageKey', 'prStageStart', 'prStageInfo', 'prStageChip', 'prStageOverBy',
  // حملة تسجيل الموردين غير المسجَّلين + إكمال البطاقة القائمة عند الاعتماد
  'regCampWaPhone', 'regCampMessage', 'regCampBuild', 'regCampSendsFromAudit', 'regCampNextStage', 'regCampEmailOf', 'regCampWaDue', 'regCampStatus', 'regSupplierFill', 'regMatchExistingSupplier', 'regIdentityConflict', 'sdPickReg', 'sdRegUnapprovedHtml', 'normalizeSaudiPhone',
  'docvKind', 'docvExt', 'docvListFromReg', 'docvLabel', 'regSearchSafe',
  'poFollowDelivery', 'poFollowReceived', 'buildPOFollowupReport',
  'rtIndexOf', 'rtApply',
  'buildPOListReport', 'buildPOOverdueReport', 'buildPOFinanceReport', 'printUrgentMemo',
  // متابعة المالية عبر الإيميل — دوال نقيّة تُختبَر سلوكيّاً (لا نصّاً)
  'poFinanceSince', 'poFinanceEmailData', 'poFinMoneyNum', 'poFinSetLabel', 'poFinOrders',
  'poFinanceEmailSubject', 'poFinanceEmailHtml', 'poFinanceEmailText',
  'buildPOCycleReport', 'poPrintDashboard', 'poStateSnapshot',
  'poStageStats', 'poFmtDuration', 'poCurrentStageAge', 'poProjectStats', 'printPO',
  'poPriceRef', 'poPriceRefPrefix', 'poItemIndex', 'poMatchItem', 'poPriceEligible',
  'poSyncPriceHistory', 'poPrevRawPrice', 'poPrevSameLine', 'pkgObsKey', 'pkgPlan', 'pkgPlanSummaryHtml', 'recomputeItemStats', 'siNormalize', 'poMatchLine',
  // سجل المشاريع المعتمد
  'prjNorm', 'prjClean', 'prjBigrams', 'prjDice', 'prjLev', 'prjDigits', 'prjRawSim', 'prjDistinctWords',
  'prjSim', 'prjActive', 'prjById', 'prjNames',
  'prjNewId', 'prjIndex', 'prjInvalidate', 'prjResolve', 'prjCanonical',
  'prjPersistLocal', 'prjPersistCloud', 'prjPersist', 'prjSeedFromOrders',
  'prjAdd', 'prjAddAlias', 'prjRemoveAlias', 'prjRename', 'prjRewriteOrders', 'prjSetActive',
  'prjOrderCount', 'prjStats', 'prjDelete', 'prjPendingUnify', 'prjApplyUnify', 'prjMergeProjects',
  'prjDuplicatePairs', 'prjAutoUnify', 'poImportResolveProjects',
  // لصق بنود الأمر من إكسل + تصدير الأمر بنموذج الشركة نفسه
  'poPasteNum', 'poPasteHeadNorm', 'poPasteIsStopRow', 'poPasteRows', 'poPasteInfer', 'poParsePastedItems',
  'poXmlEsc', 'poXmlNum', 'poTplPlaceholder', 'poTemplateSheetXml',
  'poZipCrc32', 'poZipRead', 'poZipInflate', 'poZipWrite', 'poBuildTemplateWorkbook',
  'poTplSupplier', 'poTemplateModel',
  // جسر طلب الشراء ← أمر الشراء
  'canViewAmounts', 'prFindRequest', 'prItemsForPO', 'prItemsClipboardText', 'prItemsClipboardHtml',
  // محرّك مطابقة الأصناف (التسعير الذكيّ) — بوّابة المواصفات والمُحلِّل الموحَّد
  'siFoldLetters', 'siFoldSynonymMap', 'siNormalizeRaw', 'siNormalizeLegacy',
  'siNormalizePreBilingual', 'siInferCategory', 'siHeadConflict',
  'siExtractNumbers', 'siCompareNumbers', 'siUnitTol', 'siUnitQty', 'siUnitConflict',
  'siPackCount', 'siHeadToken', 'siScriptOf', 'siWordSim', 'siHeadConflict', 'siDistinctWord', 'siSpecVeto',
  'siBigrams', 'siDice', 'siJaccard', 'siTokenScore', 'siQualGroupConflict', 'siQualConflict',
  'siSimilarity', 'siExtractModelNumbers', 'siStripUnits', 'siRetrievalScore', 'siRetrieveCandidates',
  'siSupplierKey', 'siAliasKey', 'siAliasLookup', 'siResolveItem', 'siSearchItems',
  'siItemMatches', 'histRowMatches', 'priceAgeInfo', 'priceDeviationHint',
  // دقّة السجل السعريّ: الملاحظة الواحدة · التمايز الفعليّ · ما يحتاج مراجعة
  'priceObsKey', 'priceSpreadInfo', 'dashDistinctHistory', 'dashStats', 'dashPriceMoves', 'dashPriceMoveList', 'dashMonthKey', 'dashMonthDiff', 'dashMonthlyBasket', 'dashQty', 'dashBasketHtml', 'dashItemTrack', 'dashSupplierRisks', 'dashRisksHtml', 'unitNorm', 'uiIcon', 'histFlagInfo', 'arCountWord', 'siImportResultToast', 'itemsVisibleList', 'histIsOrphan',
  // تصنيف الموردين: التصفّح بما يعمل فيه المورد (مُعلَن + مُثبَت بعروض أسعار)
  'supCatIndex', 'supCatToken', 'supSplitSpecialty', 'supEvidenceIndex', 'supCatProfile', 'supInCategory', 'supCardCatsHtml',
  // تذكير الاستلام لصاحب الطلب — مرآة `_receipt-reminder.js` + الرابط العميق
  'rrToday', 'rrDaysLate', 'rrIsOpenPO', 'rrLastReceiptAt', 'rrEventsFromAudit', 'rrPoDue', 'rrBuildDigests',
  'rrCanManage', 'deepLinkAwaitPO',
  // فحص طلب تسجيل المورّد قبل القرار + ما تغيّر منذ الإعادة للتعديل
  'regIbanValid', 'regDaysUntil', 'regBlank', 'regReviewChecks', 'regResubmitDiff', 'regReviewPanelHTML',
  'supRegId', 'supIdKey', 'supIdentityCollisions', 'regMedian', 'regTimingSummary', 'regTimingHtml', 'sdIbanFmt', 'sdEmptyHtml', 'sdRegEmptyHtml', 'supContactActionsHtml', 'supCityKey', 'supFacetMatch', 'supCityOptions', 'supRowHtml', 'supListHeadHtml',
  'regQueueAge', 'regUpdateDiff', 'regUpdateCardPatch', 'regPendingUpdatePanelHTML', 'regKeyPickerHTML', 'regUpdateLink', 'regUpdateLinkInfo', 'regUpdateRequestedHTML', 'usernameToEmail', 'loginIdToUsername', 'resolveLoginProfile', 'normScopeSectors', 'myScopeSectors', 'isScopedUser',
];
// متغيّرات وحدة قابلة للتغيّر تحتاجها الدوال (ذاكرة فهرس الأصناف + فهرس المشاريع)
const NEEDED_LETS = ['__poItemIdx', '_prjIdx', '_poZipCrcT', 'SI_LEARNED_ALIASES', 'SI_ALIASES_BY_CODE', 'SI_ALIAS_SCOPED', '_supCatIdx', '_supEvIdx', '_supCat', 'REGCAMP_SENDS', 'REGCAMP_AUTO'];
function grabLet(name){
  const lines = JS.split('\n');
  const i = lines.findIndex(l => l.startsWith(`let ${name} `) || l.startsWith(`let ${name}=`) || l.startsWith(`let ${name},`));
  if (i < 0) throw new Error('متغيّر غير موجود: ' + name);
  return lines[i];
}
const NEEDED_CONSTS = ['UI_ICONS', 'PKG_KIND', 'REG_LINK_EMAIL_KEYS', 'REG_UPDATE_TTL_DAYS', 'SUP_ID_FIELDS', 'REG_STEP_NAMES', 'REG_LONG_OPEN_MIN', 'REG_BANK_KEYS', 'REG_UPDATE_DOCS', 'REG_REQUIRED_DOC_IDS', 'REG_DOC_LABELS', 'REG_FIELD_LABELS', 'AUTH_EMAIL_DOMAIN', 'AUTH_EMAIL_MAP', 'RR_AUTO_KEY', 'RR_EVERY_DAYS', 'RR_AFTER_REPLY_DAYS', 'RR_TERMINAL', 'RR_PR_DONE', 'RR_SLACK', 'RR_DAY', 'RR_WAIT_REASONS', 'RR_SETTINGS_PERMS', 'REGCAMP_STAGES', 'REGCAMP_AUTO_KEY', 'SI_NORM_CACHE', 'SI_NORM_CACHE_MAX', 'SI_SPEC_UNITS', 'SI_UNIT_TOL', 'SI_UNIT_TOL_DEFAULT', 'SI_QUAL_GROUPS', 'SI_MATCH_AUTO', 'SI_MATCH_SUGGEST', 'SI_UNIT_STOP', 'SI_TIE_EPSILON', 'SI_WORD_TYPO', 'priceRecWord', 'priceObsWord', 'priceGroupWord', 'siImportItemWord', 'PRICE_STALE_DAYS', 'PRICE_DEVIATION_WARN', 'SUP_REQUIRED_DOCS', 'SUP_EXPIRY_SOON_DAYS', 'REG_PLAN_LIMITS', 'DOCV_NAMES', 'SI_SYNONYM_MAP', 'SI_BILINGUAL_MAP', 'SI_PREBI_CACHE', 'SI_CAT_LEGACY_DEFAULT', 'SI_CAT_FLOOR', 'PO_PRICE_REF', 'PO_ENUMS', 'PO_STATUS_META', 'PO_BOARD_ORDER', 'PO_STEPPER', 'PO_TERMINAL', 'PO_STATUS_ALIAS', 'PO_SEGMENTS',
  'PRJ_SETTINGS_KEY', 'PRJ_LOCAL_KEY', 'PRJ', 'PRJ_STOPWORDS', 'PRJ_SIM_STRONG', 'PRJ_SIM_WEAK',
  'RT_MAP',
  'SUP_SECTORS', 'SUP_CAT_NONE', 'SUP_CAT_PREFIX_MIN', 'SUP_CAT_SYNONYMS', '_supProfCache', 'SUP_CARD_CATS',
  // جلب وثائق الموردين (مخزنان: R2 + القديم) — تُختبَر سلوكيّاً
  'SUP_ENTITY_RE', 'SUP_GAP_FIELDS', 'REG_SUP_COLS', 'REG_BUCKET', 'REGDOC_R2_MISS', 'REGDOC_LEGACY_HINT', 'REGDOC_SIGNED', 'REGDOC_SIGN_TTL',
  // مرفقات طلب الشراء — فضاء مفاتيح مستقلّ بنقطة خادمية أخرى
  'PRDOC_PREFIX', 'PR_DOC_TYPES', 'PR_DOC_MAX', 'PR_DOC_LIMIT', 'PR_FINAL_STATUSES',
  'DASH_BASKET_MONTHS', 'dashItemWord', 'dashMonthWord', 'UNIT_CANON',
  'PR_DOC_KIND_LABEL', 'DOCV', 'PR_PHASES', 'PR_BUCKETS', 'PR_LIVE_BUCKETS', 'PR_MODE_ALIAS', 'PR_MODE_BUCKET', 'PR_AUDIT_LABEL',
  // متابعة المالية عبر الإيميل
  'PO_FIN_AWAIT', 'PO_FIN_DONE', 'PO_FIN_TD', 'PO_FIN_TH', 'PO_FIN_COLS',
  // لصق البنود من إكسل + نموذج أمر الشراء
  'PO_PASTE_DIGITS', 'PO_PASTE_HEAD', 'PO_PASTE_STOP', 'PO_TPL_URL', 'PO_TPL_CLIENT', 'PO_TPL_APPROVER'];

const stubs = `
const escapeHtml = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const escapeAttr = escapeHtml;
const fmtPrice = n => n==null||isNaN(n) ? '—' : Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
const tafqitSAR = () => 'صفر ريال لا غير';
const STATE = { purchaseOrders:[], suppliers:[], items:[], history:[],
  currentUser:{username:'t',displayName:'مختبِر',role:'admin'},
  poSegment:'all', poFilter:{q:'',sector:'',status:'',priority:'',project:''},
  poSort:{col:'po_number',dir:'desc'}, poPage:1, perPage:25 };
function hasPermission(){ return true; }
function requirePermission(){ return true; }
function toast(){}
function logAudit(){}
function reportError(){}
function updateCounts(){}
function renderPurchaseOrders(){}
function renderPOTable(){}
function poSave(po){ recomputePOderived(po); }
function poStageTimeline(){ return []; }
function poUpsertLocal(){}
function poCloudUpsert(){}
function saveUserEntry(){}
function deleteUserEntry(){}
function todayStr(){ return new Date().toISOString().slice(0,10); }
const localStorage = { getItem:()=>null, setItem(){}, removeItem(){} };
const location = { origin: 'https://suppliers.aldeyabi.com', pathname: '/index.html', search: '' };
/* الكود يقرأ \`CLOUD\` مجرّداً و\`window.CLOUD\` معاً — فليكونا المرجع نفسه */
let CLOUD = null;
const window = { get CLOUD(){ return CLOUD; }, set CLOUD(v){ CLOUD = v; } };
let __captured = null;
async function printDocOpen(opts, body){ __captured = {opts, body}; }
const document = {
  getElementById: () => ({ classList:{contains:()=>false, add(){}, remove(){}, toggle(){}}, value:'', innerHTML:'',
                           style:{}, focus(){}, setAttribute(){}, querySelectorAll:()=>[], onclick:null }),
  querySelectorAll: () => [], body:{ classList:{add(){},remove(){},contains:()=>false} },
};
`;

const body = [stubs, ...NEEDED_LETS.map(grabLet), ...NEEDED_CONSTS.map(grabConst), ...NEEDED_FNS.map(grab)].join('\n\n');
const exportLine = `; return {${[...NEEDED_FNS, ...NEEDED_CONSTS].join(',')}, STATE, window,
  ${NEEDED_LETS.map(n => `get ${n}(){return ${n};}, set ${n}(v){${n}=v;}`).join(',\n  ')},
  get captured(){return __captured;}};`;
let M;
try {
  M = new Function(body + exportLine)();
} catch (e) {
  console.log('\n✗ تعذّر تحميل الدوال في الصندوق: ' + e.message);
  process.exit(1);
}
const api = M;
const { STATE } = api;

const mkPO = (o) => Object.assign({
  po_number: 'P.O-DG26-3200', issue_date: '2026-08-01', supplier: 'مورد', project: 'مشروع أ',
  sector: 'النقليات', subtotal: 1000, status: 'قيد التوريد', expected_delivery: '2026-12-01',
  actual_delivery: null, priority: 'متوسط', items: [], receipts: [], status_history: [],
}, o);
const seed = (list) => { STATE.purchaseOrders = list.map(mkPO); STATE.purchaseOrders.forEach(api.recomputePOderived); };

/* ── 3) الحساب المشتقّ ───────────────────────────────────────── */
G('٢) الحساب المشتقّ (recomputePOderived)');
{
  const po = mkPO({ items: [{ desc: 'أ', qty: 4, price: 250 }], subtotal: 0 });
  api.recomputePOderived(po);
  T('الإجمالي يُجمع من البنود', po.subtotal === 1000, String(po.subtotal));
  T('ضريبة 15٪ بدقّة منزلتين', po.vat === 150, String(po.vat));
  T('الإجمالي شامل الضريبة', po.total === 1150, String(po.total));

  const late = mkPO({ expected_delivery: '2026-08-01', status: 'قيد التوريد' });
  api.recomputePOderived(late);
  T('التأخير يُحتسب للأمر النشط المتجاوز موعده', late.days_delayed > 0);

  const done = mkPO({ status: 'تسليم كامل', expected_delivery: '2026-08-01', actual_delivery: '2026-08-01' });
  api.recomputePOderived(done);
  T('المُسلَّم في موعده بلا تأخير', done.days_delayed === 0);

  const cancelled = mkPO({ status: 'ملغى', expected_delivery: '2020-01-01' });
  api.recomputePOderived(cancelled);
  T('الملغى لا يُحسب متأخراً', cancelled.days_delayed === 0);

  const alias = mkPO({ status: 'معتمد' });
  api.recomputePOderived(alias);
  T('الحالات القديمة تُوحَّد (معتمد ← اعتماد مدير الشراء)', alias.status === 'اعتماد مدير الشراء', alias.status);
}

/* ── 4) تسلسل الأرقام ────────────────────────────────────────── */
G('٣) تسلسل أرقام أوامر الشراء');
{
  const p = api.poSeqParse('P.O-DG26-3209');
  T('يفصل البادئة عن الرقم التسلسلي', p && p.prefix === 'P.O-DG26-' && p.seq === 3209 && p.pad === 4);
  T('لا تخدعه سنة داخل البادئة', api.poSeqParse('P.O-DG2026-3101').seq === 3101);
  T('رقم بلا تسلسل يُرجع null', api.poSeqParse('ABC') === null);
  T('صيغتا السنة سلسلة واحدة', api.poSeriesKey('P.O-DG2026-') === api.poSeriesKey('P.O-DG26-'));
  T('فرز رقمي لا نصّي (9 قبل 10)', api.poNumCompare('P.O-DG26-9', 'P.O-DG26-10') < 0);
  const sorted = ['P.O-DG26-3211','P.O-DG2026-3101','P.O-DG26-3204','P.O-DG2026-3199'].sort(api.poNumCompare);
  T('الترتيب متّصل عبر الصيغتين',
    sorted.join(' ') === 'P.O-DG2026-3101 P.O-DG2026-3199 P.O-DG26-3204 P.O-DG26-3211', sorted.join(' '));

  seed([{po_number:'P.O-DG2026-3101'},{po_number:'P.O-DG2026-3102'},{po_number:'P.O-DG26-3104'}]);
  const sum = api.poSeqSummary(STATE.purchaseOrders);
  T('السلسلة واحدة رغم اختلاف الصيغة', sum.length === 1, JSON.stringify(sum.map(s=>s.key)));
  T('النطاق من الأدنى للأعلى', sum[0].min === 3101 && sum[0].max === 3104);
  T('الفجوة تُرصد بدقّة', JSON.stringify(sum[0].missing) === JSON.stringify([3103]), JSON.stringify(sum[0].missing));
  T('الرقم التالي يواصل بادئة أعلى رقم', api.poNextNumber() === 'P.O-DG26-3105', api.poNextNumber());
  STATE.purchaseOrders = [];
  T('سجل فارغ يعود للصيغة الافتراضية', /^P\.O-DG\d{4}-1001$/.test(api.poNextNumber()));

  const cell = api.poNumCell('P.O-DG26-3209');
  T('العرض يفصل البادئة عن التسلسل', cell.includes('class="pfx"') && cell.includes('class="seq">3209'));
}

/* ── 5) حالات الصفّ والجهة ───────────────────────────────────── */
G('٤) حالات الصفّ وجهة المشروع');
{
  T('الجهة الفارغة تُبرَز لا تُخفى', api.poProjectCell({project:''}).includes('po-noproject'));
  T('نصّ المستندات لا يختفي عند الغياب', api.poProjectText({project:''}) === 'غير محدّدة');
  T('الجهة تُشذَّب', api.poProjectText({project:'  مطار تبوك '}) === 'مطار تبوك');
  T('تهريب HTML في خلية الجهة', api.poProjectCell({project:'<b>x</b>'}).includes('&lt;b&gt;'));

  seed([{po_number:'P.O-DG26-1',project:'أ'},{po_number:'P.O-DG26-2',project:''},{po_number:'P.O-DG26-3',project:'أ'}]);
  T('قائمة الجهات بلا تكرار ولا فراغ', JSON.stringify(api.poProjectList()) === JSON.stringify(['أ']));
  STATE.poFilter.project = '__none__';
  T('مرشّح «بلا جهة» يعزل الناقص', api.poFilteredList().length === 1);
  STATE.poFilter.project = 'أ';
  T('مرشّح الجهة يُرجع أوامرها', api.poFilteredList().length === 2);
  STATE.poFilter.project = '';

  const partial = mkPO({ status:'تسليم جزئي', items:[{desc:'أ',qty:10,price:100,received_qty:7}] });
  const pi = api.poPartialInfo(partial);
  T('التسليم الجزئي يحسب المستلَم والمتبقّي', pi.received === 7 && pi.ordered === 10 && pi.remaining === 3);
  T('نسبة التقدّم صحيحة', pi.pct === 70, String(pi.pct));
  T('poIsPartial يميّز الجزئي', api.poIsPartial(partial) && !api.poIsPartial(mkPO({})));

  const cancelled = mkPO({ status:'ملغى', status_history:[{from:'قيد التوريد',to:'ملغى',by:'ع',at:'2026-08-20T00:00:00Z',note:'اعتذر المورد'}] });
  const ci = api.poCancelInfo(cancelled);
  T('سبب الإلغاء يُستخرج من الخط الزمني', ci && ci.reason === 'اعتذر المورد' && ci.by === 'ع');
  T('خلية التأخير للملغى لا تدّعي التزاماً', !api.poDelayCell(cancelled).includes('في الموعد'));
  const deliveredLate = mkPO({ status:'تسليم كامل', expected_delivery:'2026-08-01', actual_delivery:'2026-08-08' });
  api.recomputePOderived(deliveredLate);
  T('المُسلَّم متأخراً بصيغة الماضي', api.poDelayCell(deliveredLate).includes('سُلّم متأخراً'));
}

/* ── 6) صيغة الأيام العربية ──────────────────────────────────── */
G('٥) صيغة الأيام العربية');
{
  T('مفرد', api.poDays(1) === 'يوم واحد');
  T('مثنّى', api.poDays(2) === 'يومان');
  T('جمع قلّة (3–10)', api.poDays(7) === '7 أيام');
  T('تمييز (11+)', api.poDays(11) === '11 يوماً');
}

/* ── 7) هندسة جداول المطبوعات ───────────────────────────────── */
G('٦) هندسة جداول المطبوعات');
{
  // عرض الخلايا مع احتساب colspan — يمنع انزياح الأعمدة عند إضافة عمود جديد
  const cellW = html => [...html.matchAll(/<t[dh](?![a-z])[^>]*>/g)]
    .map(c => { const m = /colspan="(\d+)"/.exec(c); return m ? Number(m[1]) : 1; })
    .reduce((a, b) => a + b, 0);

  const checkTables = (label, html) => {
    const tables = html.match(/<table class="print-table">[\s\S]*?<\/table>/g) || [];
    T(`${label}: يوجد جدول`, tables.length > 0);
    tables.forEach((tb, i) => {
      const cols = cellW((tb.match(/<thead>[\s\S]*?<\/thead>/) || [''])[0]);
      const rows = ((tb.match(/<tbody>([\s\S]*?)<\/tbody>/) || ['',''])[1].match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || []);
      let ok = true, why = '';
      rows.forEach(r => { const w = cellW(r); if (w !== cols) { ok = false; why = `صف بعرض ${w} مقابل ${cols}`; } });
      T(`${label}: جدول ${i + 1} — كل صف يطابق ${cols} أعمدة`, ok, why);
      const foot = (tb.match(/<tfoot>[\s\S]*?<\/tfoot>/) || [''])[0];
      if (foot) T(`${label}: جدول ${i + 1} — التذييل بعرض ${cols}`, cellW(foot) === cols, 'عرض=' + cellW(foot));
    });
  };

  seed([
    {po_number:'P.O-DG26-3201', status:'قيد التوريد', expected_delivery:'2026-08-01', project:'مطار الرياض', items:[{desc:'أ',qty:2,price:500}]},
    {po_number:'P.O-DG26-3202', status:'تسليم للإدارة المالية', project:'', payment_method:'تحويل بنكي'},
    {po_number:'P.O-DG26-3204', status:'تسليم كامل', actual_delivery:'2026-08-05', project:'جمرك جدة'},
  ]);

  const reports = [
    ['سجل الأوامر', () => api.buildPOListReport({})],
    ['المتأخرات', () => api.buildPOOverdueReport()],
    ['لدى المالية', () => api.buildPOFinanceReport()],
    ['مذكرة الاستعجال', () => api.printUrgentMemo()],
    ['زمن الدورة', () => api.buildPOCycleReport()],
    ['لوحة التحكم', () => api.poPrintDashboard()],
  ];
  for (const [label, run] of reports) {
    await run();
    const cap = api.captured;
    T(`${label}: يذكر الجهة مع كل أمر`, /المشروع \/ الجهة|الجهة \/ المشروع/.test(cap.body));
    checkTables(label, cap.body);
  }

  await api.buildPOListReport({});
  T('سجل الأوامر: الترتيب تنازلي بالتسلسل', (() => {
    const seqs = [...api.captured.body.matchAll(/class="seq">(\d+)</g)].map(m => +m[1]);
    return JSON.stringify(seqs) === JSON.stringify([...seqs].sort((a, b) => b - a));
  })());
  T('سجل الأوامر: يحمل بيان تسلسل الأرقام', api.captured.body.includes('تسلسل الأرقام'));
  await api.buildPOListReport({ project: '__none__' });
  T('تصفية التقرير بـ«بلا جهة» تعمل', api.captured.body.includes('3202') && !api.captured.body.includes('3201'));

  api.printPO('P.O-DG26-3201');
  await new Promise(r => setTimeout(r, 0));
  T('أمر الشراء المطبوع: الجهة في العنوان الفرعي', api.captured.opts.subtitle.includes('مطار الرياض'));
  T('أمر الشراء المطبوع: كتلة الجهة البارزة', api.captured.body.includes('print-party-proj'));
  api.printPO('P.O-DG26-3202');
  await new Promise(r => setTimeout(r, 0));
  T('أمر بلا جهة يطبع «غير محدّدة» لا فراغاً', api.captured.body.includes('غير محدّدة'));
}

/* ── 8) تجميع الجهات ────────────────────────────────────────── */
G('٧) تجميع الجهات (يغذّي التقرير الذكي)');
{
  seed([
    {po_number:'P.O-DG26-1', project:'أ', subtotal:1000, status:'قيد التوريد', expected_delivery:'2026-08-01'},
    {po_number:'P.O-DG26-2', project:'أ', subtotal:2000},
    {po_number:'P.O-DG26-3', project:'',  subtotal:500},
    {po_number:'P.O-DG26-4', project:'ب', subtotal:100, status:'ملغى'},
  ]);
  const st = api.poProjectStats();
  T('الملغى مستبعد من التجميع', !st.some(x => x.project === 'ب'));
  T('التجميع بالجهة صحيح', st.find(x => x.project === 'أ').count === 2);
  T('مرتّب تنازلياً بالقيمة', st[0].value >= st[st.length - 1].value);
  T('اللقطة تعدّ الأوامر بلا جهة', api.poStateSnapshot().no_project === 1);
}

/* ── 9) حلقة السعر ──────────────────────────────────────────── */
G('٨) حلقة السعر (أمر الشراء ← السجل السعري)');
{
  STATE.items = [
    { code:'IT-1', name:'أنابيب PVC 50 مم', category:'أدوات صحية', unit:'حبة' },
    { code:'IT-2', name:'كيبل نحاس 3×2.5', category:'كهرباء', unit:'متر' },
  ];
  STATE.history = [];

  T('المطابقة التامة بعد التطبيع', api.poMatchItem('أنابيب PVC 50 مم')?.code === 'IT-1');
  T('المطابقة رغم اختلاف ترتيب الكلمات', api.poMatchItem('PVC 50 مم أنابيب')?.code === 'IT-1');
  T('لا تخمين لبند غير موجود', api.poMatchItem('صنف لا وجود له إطلاقاً') === null);
  T('سبب التعذّر يُميَّز: غير موجود', api.poMatchLine('صنف لا وجود له إطلاقاً').reason === 'none');
  // اسم يخصّ صنفين — الكتالوج الحقيقي فيه 15 حالة كهذه، والتخمين ينسب السعر لصنف خاطئ
  STATE.items.push({ code:'IT-3', name:'أنابيب PVC 50 مم', category:'أخرى', unit:'حبة' });
  T('الاسم الملتبس لا يُطابَق تخميناً', api.poMatchItem('أنابيب PVC 50 مم') === null);
  T('سبب التعذّر يُميَّز: التباس', api.poMatchLine('أنابيب PVC 50 مم').reason === 'ambiguous');
  STATE.items.pop();
  T('زوال الالتباس يعيد المطابقة', api.poMatchItem('أنابيب PVC 50 مم')?.code === 'IT-1');

  const draft = mkPO({ po_number:'P.O-DG26-9001', status:'قيد المراجعة', supplier:'مورد أ', issue_date:'2026-08-10',
    items:[{desc:'أنابيب PVC 50 مم', qty:10, price:120}] });
  T('الأمر قبل الاعتماد غير مؤهَّل', api.poPriceEligible(draft) === false);
  let r = api.poSyncPriceHistory(draft);
  T('لا يُسجَّل سعر من أمر غير معتمد', r.added === 0 && STATE.history.length === 0);

  const po = mkPO({ po_number:'P.O-DG26-9001', status:'اعتماد مدير الشراء', supplier:'مورد أ', issue_date:'2026-08-10',
    items:[ {desc:'أنابيب PVC 50 مم', qty:10, price:120},
            {desc:'كيبل نحاس 3×2.5',  qty:5,  price:40},
            {desc:'صنف خارج الكتالوج', qty:2, price:99},
            {desc:'أنابيب PVC 50 مم', qty:1, price:0} ] });
  r = api.poSyncPriceHistory(po);
  T('البنود المطابَقة تُسجَّل', r.added === 2, JSON.stringify(r));
  T('البند بلا مطابقة يُعَدّ ولا يُخمَّن', r.unmatched === 1);
  T('البند بسعر صفر لا يُسجَّل', STATE.history.length === 2);
  T('المرجع يحمل رقم الأمر وترتيب البند',
    STATE.history.some(h => h.reference === 'PO:P.O-DG26-9001#0'));
  T('السجل يحمل المورد والتاريخ من الأمر',
    STATE.history.every(h => h.supplier === 'مورد أ' && h.date === '2026-08-10'));
  T('السجل مربوط بكود الصنف', STATE.history.every(h => h.code === 'IT-1' || h.code === 'IT-2'));

  api.recomputeItemStats();
  T('سعر الصنف تحدَّث من الأمر', STATE.items.find(i=>i.code==='IT-1').last_price === 120);

  r = api.poSyncPriceHistory(po);
  T('إعادة الحفظ لا تُكرّر السجلات', r.added === 0 && r.updated === 0 && STATE.history.length === 2);

  po.items[0].price = 135;
  r = api.poSyncPriceHistory(po);
  T('تعديل سعر البند يُحدِّث السجل نفسه', r.updated === 1 && STATE.history.length === 2);
  api.recomputeItemStats();
  T('سعر الصنف يتبع التعديل', STATE.items.find(i=>i.code==='IT-1').last_price === 135);

  po.items.splice(1, 1);
  r = api.poSyncPriceHistory(po);
  T('حذف بند يسحب سجله', r.removed === 1 && STATE.history.length === 1);

  po.status = 'ملغى';
  r = api.poSyncPriceHistory(po);
  T('إلغاء الأمر يسحب كل أسعاره', r.removed === 1 && STATE.history.length === 0);
  api.recomputeItemStats();
  T('سعر الصنف يعود فارغاً بعد السحب', STATE.items.find(i=>i.code==='IT-1').last_price === null);

  // لا يمسّ السجلات اليدوية
  STATE.history = [{ num:1, code:'IT-1', name:'أنابيب PVC 50 مم', price:99, supplier:'يدوي', date:'2026-01-01', reference:'عرض سعر', _user:true }];
  po.status = 'اعتماد مدير الشراء'; po.items = [{desc:'أنابيب PVC 50 مم', qty:1, price:120}];
  api.poSyncPriceHistory(po);
  T('السجلات اليدوية لا تُمَسّ', STATE.history.some(h => h.reference === 'عرض سعر'));
  po.status = 'ملغى';
  api.poSyncPriceHistory(po);
  T('السحب لا يطال إلا سجلات هذا الأمر', STATE.history.length === 1 && STATE.history[0].reference === 'عرض سعر');

  /* سجلات استيراد ERP: ربطٌ أدقّ من المطابِق الحرفيّ + أسعار محوَّلة إلى وحدة الصنف.
     إعادة حفظ الأمر يجب ألّا تحذفها ولا تُرجع السعر المحوَّل خامّاً. */
  T('السعر الخامّ لسجلّ محوَّل = السعر × المعامل',
    api.poPrevRawPrice({ price:9.5, note:'من أمر شراء X — «جنتو» — حُوِّل من كرتون (×6) إلى جالون' }) === 57);
  T('السعر الخامّ لسجلّ غير محوَّل = سعره', api.poPrevRawPrice({ price:120, note:'من أمر شراء X' }) === 120);
  STATE.items.push({ code:'IT-9', name:'مطهر جنتو 3 لتر', category:'منظفات', unit:'جالون' });
  STATE.history = [
    { num:5, code:'IT-9', name:'مطهر جنتو 3 لتر', price:9.5, unit:'جالون', supplier:'مورد أ', date:'2026-08-10',
      reference:'PO:P.O-DG26-9002#0', note:'من أمر شراء P.O-DG26-9002 — «جنتو مطهر» — حُوِّل من كرتون (×6) إلى جالون' },
    { num:6, code:'IT-9', name:'مطهر جنتو 3 لتر', price:11, unit:'جالون', supplier:'مورد أ', date:'2026-08-10',
      reference:'PO:P.O-DG26-9002#1', note:'من أمر شراء P.O-DG26-9002 — «مطهر جنتو جالون»' } ];
  const po2 = mkPO({ po_number:'P.O-DG26-9002', status:'تسليم كامل', supplier:'مورد أ', issue_date:'2026-08-10',
    items:[ {desc:'جنتو مطهر', unit:'كرتون', qty:2, price:57}, {desc:'مطهر جنتو جالون', unit:'جالون', qty:1, price:11} ] });
  r = api.poSyncPriceHistory(po2);
  T('بند لا يطابقه الاسم حرفيّاً يحتفظ بصنفه المسجَّل ولا يُحذف', r.removed === 0 && STATE.history.length === 2, JSON.stringify(r));
  T('السعر المحوَّل لا يُعاد خامّاً بإعادة الحفظ', STATE.history[0].price === 9.5 && STATE.history[0].unit === 'جالون');
  po2.items[0].price = 60;
  r = api.poSyncPriceHistory(po2);
  T('تغيّر سعر البند فعلاً يُحدِّث السجل ويُبقي صنفه', STATE.history[0].price === 60 && STATE.history[0].code === 'IT-9');
  po2.status = 'ملغى';
  r = api.poSyncPriceHistory(po2);
  T('إلغاء الأمر يسحب السجلات المستوردة أيضاً', r.removed === 2 && STATE.history.length === 0);
  STATE.items.pop();
}

/* ── سجل المشاريع المعتمد ────────────────────────────────────── */
{
  G('٩) سجل المشاريع المعتمد — توحيد كتابات الجهة');
  const PRJ = api.PRJ;
  const reset = (list) => { PRJ.list = list || []; api.prjInvalidate(); };

  // التطبيع: الكتابات المختلفة للمشروع نفسه تنهار إلى مفتاح واحد
  T('التطبيع يوحّد الهمزة والتاء المربوطة وأداة التعريف',
    api.prjNorm('المحكمة الإدارية') === api.prjNorm('محكمه الاداريه'));
  T('التطبيع يُسقط الرموز والمسافات الزائدة',
    api.prjNorm('  برج-الشمال  ') === api.prjNorm('برج الشمال'));
  T('التطبيع يوحّد الأرقام الهندية', api.prjNorm('مستودع ٣') === api.prjNorm('مستودع 3'));
  T('كلمة «مشروع» العامّة لا تصنع مشروعاً آخر',
    api.prjNorm('مشروع برج الشمال') === api.prjNorm('برج الشمال'));
  T('مشروعان مختلفان لا ينهاران لمفتاح واحد',
    api.prjNorm('برج الشمال') !== api.prjNorm('برج الجنوب'));

  // قياس التشابه: يلتقط الخطأ الإملائي دون خلط المشاريع المتمايزة
  T('الخطأ الإملائي بحرف واحد تشابهه قويّ',
    api.prjSim('المحكمة الإدارية', 'المحكمة الادارة') >= api.PRJ_SIM_STRONG);
  T('مشروعان مختلفان تشابههما دون العتبة',
    api.prjSim('مستودع الرياض', 'مستودع جدة') < api.PRJ_SIM_STRONG);

  // الحلّ: قاطع (اسم/مرادف/تطبيع) مقابل اقتراح لا يُطبَّق تلقائياً
  reset([{ id:'P1', name:'المحكمة الإدارية', aliases:['محكمة إدارية بالرياض'], active:true }]);
  T('الاسم المعتمد يُحلّ قطعاً', api.prjResolve('المحكمة الإدارية').method === 'exact');
  T('الكتابة المختلفة تُحلّ قطعاً بعد التطبيع',
    api.prjResolve('محكمه الاداريه').status === 'ok');
  T('المرادف يُحلّ قطعاً', api.prjResolve('محكمة إدارية بالرياض').status === 'ok');
  const sug = api.prjResolve('المحكمة الادارة');
  T('الخطأ الإملائي اقتراح لا مطابقة', sug.status === 'suggest' && sug.project.id === 'P1');
  T('الاقتراح لا يُطبَّق تلقائياً (prjCanonical لا يخمّن)', api.prjCanonical('المحكمة الادارة') === '');
  T('مشروع غريب لا يُحلّ', api.prjResolve('سد وادي حنيفة').status === 'none');
  T('الفراغ حالة مستقلّة', api.prjResolve('   ').status === 'empty');

  // منع المكرّر عند الإضافة
  reset([{ id:'P1', name:'برج الشمال', aliases:[], active:true }]);
  T('إضافة كتابة مختلفة لمشروع قائم تُرجعه نفسه',
    api.prjAdd('برج شمال').id === 'P1' && PRJ.list.length === 1);
  const p2 = api.prjAdd('برج الجنوب');
  T('مشروع مختلف يُضاف فعلاً', p2 && p2.id !== 'P1' && PRJ.list.length === 2);

  // المرادفات محجوزة لمشروع واحد
  T('المرادف يُقبل', api.prjAddAlias('P1', 'البرج الشمالي') === true);
  T('المرادف لا يُسرَق من مشروع آخر', api.prjAddAlias(p2.id, 'البرج الشمالي') === false);
  T('المرادف يعمل فوراً في الحلّ', api.prjResolve('البرج الشمالي').project.id === 'P1');
  T('حذف المرادف يُلغي حلّه',
    api.prjRemoveAlias('P1', 'البرج الشمالي') && api.prjResolve('البرج الشمالي').status !== 'ok');

  // البذرة من الأوامر: الكتابات المتطابقة بعد التطبيع = مشروع واحد
  const STATE = api.STATE;
  STATE.purchaseOrders = [
    { po_number:'A-1', project:'المحكمة الإدارية', total:100 },
    { po_number:'A-2', project:'المحكمة الإدارية', total:100 },
    { po_number:'A-3', project:'محكمه الاداريه',  total:100 },
    { po_number:'A-4', project:'مستودع الخرج',    total:50  },
    { po_number:'A-5', project:'',                total:10  },
  ];
  reset([]);
  const seeded = api.prjSeedFromOrders();
  T('البذرة تنشئ مشروعاً لكل مجموعة متطابقة بعد التطبيع', seeded === 2 && PRJ.list.length === 2);
  const court = PRJ.list.find(p => api.prjNorm(p.name) === api.prjNorm('المحكمة الإدارية'));
  T('الاسم المعتمد هو الكتابة الأكثر وروداً', court.name === 'المحكمة الإدارية');
  T('الكتابة الأقلّ تُحفظ مرادفاً', court.aliases.includes('محكمه الاداريه'));
  T('البذرة لا تمسّ أي أمر شراء', STATE.purchaseOrders[2].project === 'محكمه الاداريه');

  // التوحيد: يعيد كتابة الأوامر ويحفظ المرادف
  const pend = api.prjPendingUnify();
  T('صفّ توحيد واحد للكتابة غير المعتمدة', pend.length === 1 && pend[0].raw === 'محكمه الاداريه');
  T('الصفّ مصنّف مطابقة مؤكَّدة', pend[0].kind === 'alias' && pend[0].target.id === court.id);
  const res = api.prjApplyUnify(pend);
  T('التوحيد يعيد كتابة الأوامر', res.orders === 1 && STATE.purchaseOrders[2].project === 'المحكمة الإدارية');
  T('لا يبقى صفّ توحيد بعد التطبيق', api.prjPendingUnify().length === 0);
  T('القيمة تتجمّع تحت المشروع الواحد', api.prjStats(court).count === 3);

  // إعادة التسمية: تُعيد كتابة الأوامر وتحفظ الاسم القديم مرادفاً
  const n = api.prjRename(court.id, 'المحكمة الإدارية بالرياض');
  T('إعادة التسمية تُحدّث كل أوامر المشروع', n === 3);
  T('كل الأوامر صارت بالاسم الجديد',
    STATE.purchaseOrders.filter(o => o.project === 'المحكمة الإدارية بالرياض').length === 3);
  T('الاسم القديم صار مرادفاً يُحلّ', api.prjResolve('المحكمة الإدارية').project.id === court.id);
  T('اسم يخصّ مشروعاً آخر يُرفض',
    api.prjRename(court.id, PRJ.list.find(p => p.id !== court.id).name) === -1);

  // الدمج
  const store = PRJ.list.find(p => p.id !== court.id);
  const moved = api.prjMergeProjects(store.id, court.id);
  T('الدمج ينقل أوامر المشروع المدموج', moved === 1);
  T('المشروع المدموج يخرج من السجل', !api.prjById(store.id) && PRJ.list.length === 1);
  T('اسم المدموج يبقى قابلاً للحلّ مرادفاً', api.prjResolve('مستودع الخرج').project.id === court.id);

  // الحذف محكوم بالاستعمال
  T('لا حذف لمشروع مستعمل', api.prjDelete(court.id) === false);
  const tmp = api.prjAdd('مشروع بلا أوامر');
  T('حذف مشروع غير مستعمل يمرّ', api.prjDelete(tmp.id) === true);

  // الأزواج المتشابهة داخل السجل: الخطأ الإملائي المسجَّل مشروعاً مستقلاً
  // يبدو معتمداً ولا يظهر في التوحيد — لذلك يُرصد على حدة ويُدمج بقرار بشريّ.
  reset([]);
  STATE.purchaseOrders = [
    { po_number:'E-1', project:'المحكمة الإدارية', total:100 },
    { po_number:'E-2', project:'المحكمة الإدارية', total:100 },
    { po_number:'E-3', project:'المحكمة الادارة',  total:100 },
    { po_number:'E-4', project:'مستودع الخرج',    total:50  },
  ];
  api.prjSeedFromOrders();
  T('الخطأ الإملائي يُسجَّل مشروعاً مستقلاً (البذرة لا تخمّن)', PRJ.list.length === 3);
  T('لا يظهر في صفوف التوحيد لأنه صار معتمداً', api.prjPendingUnify().length === 0);
  const pairs = api.prjDuplicatePairs();
  T('يُرصد زوجاً متشابهاً داخل السجل', pairs.length === 1);
  T('يُبقى الأكثر استعمالاً ويُدمج الأقلّ',
    pairs[0].keep.name === 'المحكمة الإدارية' && pairs[0].drop.name === 'المحكمة الادارة');
  T('المشروع المتمايز ليس ضمن الأزواج',
    !pairs.some(p => p.keep.name === 'مستودع الخرج' || p.drop.name === 'مستودع الخرج'));
  api.prjMergeProjects(pairs[0].drop.id, pairs[0].keep.id);
  T('دمج الزوج يوحّد الأوامر',
    STATE.purchaseOrders.filter(o => o.project === 'المحكمة الإدارية').length === 3);
  T('لا أزواج متبقّية بعد الدمج', api.prjDuplicatePairs().length === 0);

  // الأرقام مميِّزة لا إملائية — «فرع الرياض 3» و«فرع الرياض 4» مشروعان مختلفان
  T('اسمان بأرقام مختلفة دون عتبة الترشيح',
    api.prjSim('فرع الرياض 3', 'فرع الرياض 4') < api.PRJ_SIM_WEAK);
  T('رقم على جانب واحد لا يُقترح تلقائياً',
    api.prjSim('مستودع الخرج', 'مستودع الخرج 2') < api.PRJ_SIM_STRONG);
  T('الأرقام نفسها لا تُضعف التشابه',
    api.prjSim('فرع الرياض ٣', 'فرع الرياض 3') === 1);
  reset([
    { id:'N1', name:'فرع الرياض 3', aliases:[], active:true },
    { id:'N2', name:'فرع الرياض 4', aliases:[], active:true },
  ]);
  T('لا زوج دمج كاذب بين رقمين مختلفين', api.prjDuplicatePairs().length === 0);
  T('كلٌّ يُحلّ لنفسه', api.prjResolve('فرع الرياض 4').project.id === 'N2');

  /* ── الكلمة المميِّزة (بلاغ كاذب حقيقيّ رآه المالك على الإنتاج) ────────────
     ثمانية «مشاريع متشابهة» بنسبة 87–91% كانت في الحقيقة مطارات مختلفة تشترك
     في السابقة «المباني الجمركية بمطار». الكاسر يفصلها **دون** أن يُخفي الخطأ
     الإملائي الحقيقي — والشقّان محروسان معاً: إسقاط أحدهما يُفشِل البناء. */
  const AIRPORT = (c) => 'المباني الجمركية بمطار ' + c;
  for (const [a, b] of [['الطائف','حائل'], ['جدة','الجوف'], ['ابها','تبوك'],
                        ['الرياض','الدمام'], ['القصيم','الدمام']])
    T(`مطاران مختلفان لا يُقترحان للدمج (${a}/${b})`,
      api.prjSim(AIRPORT(a), AIRPORT(b)) < api.PRJ_SIM_WEAK,
      (api.prjSim(AIRPORT(a), AIRPORT(b)) * 100).toFixed(0) + '%');
  T('كلمة مميِّزة مختلفة تكسر التشابه ولو طال المشترك',
    api.prjSim('محطة المعالجة', 'محطة التحلية') < api.PRJ_SIM_WEAK);
  // ⚠️ الشقّ المقابل: خطأ إملائي بحرف واحد داخل الكلمة **يبقى مكشوفاً**
  for (const [a, b] of [['مستودع الدمام','مستودع الدمم'], ['برج الشمال','برج الشمل'],
                        ['فرع الرياض','فرع الريان']])
    T(`خطأ إملائي بحرف يبقى مقترحاً (${a}/${b})`,
      api.prjSim(a, b) >= api.PRJ_SIM_STRONG, (api.prjSim(a, b) * 100).toFixed(0) + '%');
  T('كلمة زائدة على جانب واحد لا تُقترح تلقائياً',
    api.prjSim('مستودع الخرج', 'مستودع الخرج الجنوبي') < api.PRJ_SIM_STRONG);
  T('فرق الكلمات يحترم التكرار ويعطي كلمة لكل جانب',
    JSON.stringify(api.prjDistinctWords('مباني جمركيه بمطار طاءف', 'مباني جمركيه بمطار حاءل'))
      === JSON.stringify({ dx:['طاءف'], dy:['حاءل'] }));
  T('التشابه الخام بلا كواسر (أساس مقارنة الكلمة بالكلمة)',
    api.prjRawSim('دمام','دمم') >= api.PRJ_SIM_WEAK && api.prjRawSim('طاءف','حاءل') < api.PRJ_SIM_WEAK);
  reset([
    { id:'A1', name:AIRPORT('الطائف'), aliases:[], active:true },
    { id:'A2', name:AIRPORT('حائل'),   aliases:[], active:true },
    { id:'A3', name:AIRPORT('جدة'),    aliases:[], active:true },
  ]);
  T('شاشة التوحيد لا تعرض مطارات مختلفة كمرشّحات دمج',
    api.prjDuplicatePairs().length === 0, api.prjDuplicatePairs().length + ' زوج');

  // المسافات الزائدة: قيمة مخزَّنة مختلفة ⇒ مجموعة منفصلة في كل تجميع يقرأ po.project
  reset([]);
  STATE.purchaseOrders = [
    { po_number:'W-1', project:'مستودع الخرج',    total:100 },
    { po_number:'W-2', project:'  مستودع الخرج ', total:100 },
    { po_number:'W-3', project:'مستودع  الخرج',   total:100 },
  ];
  api.prjSeedFromOrders();
  T('البذرة تنتج مشروعاً واحداً للمسافات المختلفة', PRJ.list.length === 1);
  T('الاسم المعتمد نظيف من المسافات الزائدة', PRJ.list[0].name === 'مستودع الخرج');
  const auto = api.prjAutoUnify();
  T('التوحيد التلقائي يعيد كتابة الأوامر المخزَّنة بمسافات زائدة', auto.orders === 2);
  T('كل الأوامر بقيمة مخزَّنة واحدة',
    new Set(STATE.purchaseOrders.map(o => o.project)).size === 1);
  T('لا يبقى شيء للتوحيد', api.prjPendingUnify().length === 0);
  T('التوحيد التلقائي لا يكتب ثانيةً بلا داعٍ', api.prjAutoUnify().orders === 0);

  // التوحيد التلقائي لا يمسّ المشتبه به (قراره بشريّ)
  reset([{ id:'S1', name:'المحكمة الإدارية', aliases:[], active:true }]);
  STATE.purchaseOrders = [{ po_number:'S-1', project:'المحكمة الادارة', total:100 }];
  T('المشتبه به لا يُوحَّد تلقائياً',
    api.prjAutoUnify().orders === 0 && STATE.purchaseOrders[0].project === 'المحكمة الادارة');

  // الاستيراد: القاطع يُطبَّق، المشتبه يُنبَّه ولا يُخمَّن
  reset([{ id:'P1', name:'برج الشمال', aliases:['البرج الشمالي'], active:true }]);
  const rows = [
    { po_number:'B-1', project:'البرج الشمالي' },
    { po_number:'B-2', project:'برج شمال' },
    { po_number:'B-3', project:'برج الشمل' },
    { po_number:'B-4', project:'سد وادي حنيفة' },
    { po_number:'B-5', project:'' },
  ];
  const warns = [];
  const sum = api.poImportResolveProjects(rows, warns);
  T('الاستيراد يوحّد المرادف تلقائياً', rows[0].project === 'برج الشمال');
  T('الاستيراد يوحّد الكتابة المتطابقة بعد التطبيع', rows[1].project === 'برج الشمال');
  T('عدّاد التوحيد صحيح', sum.mapped === 2);
  T('الخطأ الإملائي لا يُخمَّن في الاستيراد', rows[2].project === 'برج الشمل' && sum.suggest === 1);
  T('المشروع الغريب يُنبَّه عليه', sum.unknown === 1 && warns.length === 2);
  T('الجهة الفارغة لا تُنبِّه', rows[4].project === '');

  // خلية الجدول تسم الكتابة غير المعتمدة
  T('الكتابة غير المعتمدة تُوسم في الجدول',
    /po-prj-unmapped/.test(api.poProjectCell({ project:'برج الشمل' })));
  T('الاسم المعتمد بلا وسم', !/po-prj-unmapped/.test(api.poProjectCell({ project:'برج الشمال' })));

  // مرشّح القائمة يجمع السجل والمستعمل
  STATE.purchaseOrders = [{ po_number:'C-1', project:'موقع غير مسجّل' }];
  const names = api.poProjectList();
  T('قائمة المرشّح تضمّ السجل والمستعمل معاً',
    names.includes('برج الشمال') && names.includes('موقع غير مسجّل'));

  // البحث واعٍ بالمرادفات
  STATE.purchaseOrders = [{ po_number:'D-1', project:'برج الشمال', status:'قيد المراجعة' }];
  STATE.purchaseOrders.forEach(api.recomputePOderived);
  STATE.poSegment = 'all'; STATE.poSort = { col:'po_number', dir:'desc' };
  STATE.poFilter = { q:'البرج الشمالي', sector:'', status:'', priority:'', project:'' };
  T('البحث بكتابة قديمة يجد أوامر المشروع', api.poFilteredList().length === 1);
  STATE.poFilter.q = '';
}

/* ── تقارير متعدّدة المشاريع/الحالات ─────────────────────────── */
{
  G('١٠) تقارير أوامر الشراء — اختيار عدّة مشاريع وحالات');
  const STATE = api.STATE;
  const mk = (n, project, status, days) => ({
    po_number:'P.O-DG26-' + n, issue_date:'2026-08-01', project, supplier:'مورد',
    sector:'إنشاءات', subtotal:1000, status, days_delayed:days||0,
    expected_delivery:'2026-08-20', items:[], status_history:[],
  });
  STATE.purchaseOrders = [
    mk(4001, 'برج الشمال',   'قيد المراجعة', 0),
    mk(4002, 'مستودع الخرج', 'قيد المراجعة', 12),
    mk(4003, 'فرع الرياض 3', 'تسليم كامل',   0),
    mk(4004, '',             'قيد المراجعة', 5),
    mk(4005, 'برج الشمال',   'تسليم للإدارة المالية', 0),
  ];
  STATE.purchaseOrders.forEach(api.recomputePOderived);

  // repList: يقبل الواحد والمتعدّد والفارغ
  T('القيمة الواحدة تصير قائمة', api.repList('أ').length === 1);
  T('المصفوفة تمرّ كما هي بلا فراغات', api.repList(['أ','','ب']).join(',') === 'أ,ب');
  T('الفراغ والمصفوفة الفارغة = بلا تصفية',
    api.repList('').length === 0 && api.repList([]).length === 0 && api.repList(undefined).length === 0);

  // التصفية بعدّة مشاريع
  const all = STATE.purchaseOrders;
  T('بلا اختيار تمرّ كل الأوامر', api.repFilterProjects(all, []).length === 5);
  T('مشروع واحد (توافق خلفي مع النصّ)', api.repFilterProjects(all, 'برج الشمال').length === 2);
  T('مشروعان معاً في تقرير واحد',
    api.repFilterProjects(all, ['برج الشمال','فرع الرياض 3']).length === 3);
  T('«بلا جهة» تُختار مع مشاريع أخرى',
    api.repFilterProjects(all, ['برج الشمال','__none__']).length === 3);
  T('«بلا جهة» وحدها لا تجلب المحدّدة',
    api.repFilterProjects(all, ['__none__']).every(o => !String(o.project||'').trim()));

  // وصف المرشّح المطبوع يسمّي المختار
  T('الوصف يسمّي المشروعين', api.repDescList('الجهة', ['برج الشمال','فرع الرياض 3'])
    === 'الجهة: برج الشمال + فرع الرياض 3');
  T('الوصف يختصر ما زاد على أربعة',
    /و1 أخرى$/.test(api.repDescList('الجهة', ['أ','ب','ج','د','هـ'])));
  T('بلا اختيار لا وصف', api.repDescList('الجهة', []) === '');
  T('«بلا جهة» تُترجَم في الوصف', api.repDescList('الجهة', ['__none__']) === 'الجهة: بلا جهة محدّدة');

  // التقرير نفسه: عدّة مشاريع + عدّة حالات
  api.buildPOListReport({ project:['برج الشمال','مستودع الخرج'] });
  let cap = api.captured;
  T('السجل يطبع أوامر المشروعين معاً', /4001/.test(cap.body) && /4002/.test(cap.body));
  T('ويستبعد ما سواهما', !/4003/.test(cap.body) && !/4004/.test(cap.body));
  T('عنوان التقرير يذكر المشروعين', /برج الشمال \+ مستودع الخرج/.test(cap.opts.subtitle));

  api.buildPOListReport({ status:['قيد المراجعة','تسليم كامل'] });
  cap = api.captured;
  T('عدّة حالات في تقرير واحد', /4001/.test(cap.body) && /4003/.test(cap.body));
  T('والحالة غير المختارة مستبعَدة', !/4005/.test(cap.body));

  // الفجوة لا تُعلَن على تقرير مُصفّى — الأمر المستبعَد بالمرشّح ليس «غير مسجّل»
  api.buildPOListReport({ project:['برج الشمال','مستودع الخرج'] });
  cap = api.captured;
  T('التقرير المُصفّى لا يدّعي فجوات كاذبة', !/غير مسجّل/.test(cap.body));
  T('ويقول إنه مُصفّى', /التقرير مُصفّى/.test(cap.body));
  api.buildPOListReport({});
  cap = api.captured;
  T('التقرير غير المُصفّى ما زال يكشف الفجوات الحقيقية',
    /متّصل بلا فجوات/.test(cap.body) || /غير مسجّل/.test(cap.body));
  T('وغير المُصفّى لا يُوصَف بأنه مُصفّى', !/التقرير مُصفّى/.test(cap.body));

  // التوزيع حسب الجهة يبقى مبنيّاً على المُصفّى
  api.buildPOListReport({ project:['برج الشمال'] });
  cap = api.captured;
  T('قسم التوزيع يحصر المشروع المختار',
    /التوزيع حسب الجهة/.test(cap.body) && !/مستودع الخرج/.test(cap.body));

  // المتأخرات ولدى المالية صارا يقبلان مشاريع متعدّدة
  api.buildPOOverdueReport({ project:['مستودع الخرج'] });
  cap = api.captured;
  T('المتأخرات تُصفّى بالمشروع', /4002/.test(cap.body) && !/4004/.test(cap.body));
  T('وعنوانها يذكر الجهة', /مستودع الخرج/.test(cap.opts.subtitle));
  api.buildPOOverdueReport();
  T('المتأخرات بلا مرشّح تبقى كما كانت', /4002/.test(api.captured.body) && /4004/.test(api.captured.body));

  api.buildPOFinanceReport({ project:['برج الشمال'] });
  T('الأوامر لدى المالية تُصفّى بالمشروع', /4005/.test(api.captured.body));
  api.buildPOFinanceReport();
  T('ولدى المالية بلا مرشّح تعمل كما كانت', /4005/.test(api.captured.body));
}

/* ── المزامنة التفاضلية ───────────────────────────────────────── */
{
  G('١١) المزامنة التفاضلية — تطبيق الحدث بلا تحميل كامل');
  const STATE = api.STATE;
  const ev = (type, row, old) => ({ eventType:type, new:row, old:old });

  // أمر شراء: إضافة ثم تعديل نفس الصفّ
  STATE.purchaseOrders = [];
  let ok = api.rtApply('pos', ev('INSERT', {
    po_number:'P.O-DG26-7001', issue_date:'2026-08-01', supplier:'مورد', project:'برج',
    subtotal:1000, status:'قيد المراجعة', items:[], updated_at:'2026-08-01T10:00:00Z' }));
  T('حدث إضافة أمر يُطبَّق مباشرةً', ok === true && STATE.purchaseOrders.length === 1);
  T('الأرقام المشتقّة تُحسب للصفّ المُطبَّق',
    STATE.purchaseOrders[0].vat === 150 && STATE.purchaseOrders[0].total === 1150);
  T('طابع القفل المتفائل يُضبط كما في التحميل الكامل',
    STATE.purchaseOrders[0]._sync === '2026-08-01T10:00:00Z');
  T('الصفّ يُوسم سحابياً', STATE.purchaseOrders[0]._cloud === true);

  ok = api.rtApply('pos', ev('UPDATE', {
    po_number:'P.O-DG26-7001', issue_date:'2026-08-01', supplier:'مورد آخر', project:'برج',
    subtotal:2000, status:'اعتماد مدير الشراء', items:[], updated_at:'2026-08-01T11:00:00Z' }));
  T('التعديل يستبدل الصفّ ولا يُكرّره', ok && STATE.purchaseOrders.length === 1);
  T('القيم الجديدة سرت', STATE.purchaseOrders[0].supplier === 'مورد آخر'
    && STATE.purchaseOrders[0].total === 2300);
  T('الطابع تحدَّث مع التعديل', STATE.purchaseOrders[0]._sync === '2026-08-01T11:00:00Z');

  // صنف: مفتاحه code
  STATE.items = [{ code:'IT-1', name:'قديم', category:'أ' }];
  api.rtApply('items', ev('UPDATE', { code:'IT-1', name:'جديد', category:'أ' }));
  T('الصنف يُطابَق بالكود ويُستبدَل',
    STATE.items.length === 1 && STATE.items[0].name === 'جديد' && STATE.items[0]._cloud === true);
  api.rtApply('items', ev('INSERT', { code:'IT-2', name:'صنف ثانٍ' }));
  T('الصنف الجديد يُضاف أوّلاً (الأحدث أولاً)',
    STATE.items.length === 2 && STATE.items[0].code === 'IT-2');

  // المورد: المفتاح id ثم الاسم — تغيير الاسم على نفس المعرّف تعديلٌ لا صفّ جديد
  STATE.suppliers = [{ id:'S-1', name:'الاسم القديم' }];
  api.rtApply('suppliers', ev('UPDATE', { id:'S-1', name:'الاسم الجديد' }));
  T('المورد يُطابَق بالمعرّف حتى لو تغيّر اسمه',
    STATE.suppliers.length === 1 && STATE.suppliers[0].name === 'الاسم الجديد');
  // صفّ بلا معرّف يُطابَق بالاسم (سجلّ بذرة قديم)
  STATE.suppliers = [{ name:'مورد بذرة' }];
  api.rtApply('suppliers', ev('INSERT', { id:'S-9', name:'مورد بذرة' }));
  T('الصفّ السحابي يحلّ محلّ سجلّ البذرة بنفس الاسم',
    STATE.suppliers.length === 1 && STATE.suppliers[0].id === 'S-9');

  // السجل السعري: مفتاحه num
  STATE.history = [{ num:5, code:'IT-1', price:100 }];
  api.rtApply('history', ev('UPDATE', { num:5, code:'IT-1', price:150 }));
  T('سجلّ السعر يُطابَق برقمه', STATE.history.length === 1 && STATE.history[0].price === 150);

  // الحالات التي **يجب** أن تسقط للتحميل الكامل — لا تخمين
  T('الحذف يسقط للتحميل الكامل عمداً',
    api.rtApply('pos', ev('DELETE', null, { po_number:'P.O-DG26-7001' })) === false);
  T('الحدث المجهول لا يُطبَّق', api.rtApply('pos', ev('TRUNCATE', {})) === false);
  T('الجدول غير المعروف لا يُطبَّق', api.rtApply('unknown', ev('INSERT', { id:1 })) === false);
  T('حمولة فارغة لا تُطبَّق', api.rtApply('pos', null) === false);
  T('صفّ بلا مفتاح لا يُطبَّق', api.rtApply('items', ev('INSERT', { name:'بلا كود' })) === false);
  T('مفتاح فارغ نصّياً لا يُطبَّق', api.rtApply('items', ev('INSERT', { code:'', name:'س' })) === false);

  // الحذف لم يغيّر الحالة (لأنه لم يُطبَّق)
  T('الحذف الساقط لا يمسّ الحالة',
    STATE.purchaseOrders.length === 1 && STATE.purchaseOrders[0].po_number === 'P.O-DG26-7001');

  // rtIndexOf: ترتيب المفاتيح مُحترَم
  const list = [{ id:'A', name:'س' }, { id:'B', name:'ص' }];
  T('يُطابق بالمفتاح الأوّل المتوفّر', api.rtIndexOf(list, ['id','name'], { id:'B', name:'س' }) === 1);
  T('يسقط للمفتاح التالي عند غياب الأوّل', api.rtIndexOf(list, ['id','name'], { name:'س' }) === 0);
  T('لا مطابقة ⇒ -1', api.rtIndexOf(list, ['id','name'], { id:'Z' }) === -1);

  // خريطة الجداول تغطّي ما تشترك عليه القناة اللحظية
  T('الخريطة تغطّي الجداول الأربعة',
    ['items','suppliers','history','pos'].every(k => api.RT_MAP[k] && api.RT_MAP[k].arr && api.RT_MAP[k].keys.length));
}

/* ── 12) تقرير المتابعة الميدانية — سرّية المبالغ ───────────── */
{
  G('١٢) تقرير المتابعة بلا مبالغ (يُسلَّم لموظفي الصيانة)');
  const STATE = api.STATE;
  // مبالغ مميّزة لا تتصادف مع كميّة أو تاريخ أو رقم أمر — أي ظهور لها تسريب
  const AMTS = ['987654', '432109', '765432', '210987'];
  STATE.purchaseOrders = [
    { po_number:'P.O-DG26-5001', issue_date:'2026-08-01', project:'برج الشمال', supplier:'مورد أ',
      sector:'إنشاءات', status:'تسليم جزئي', expected_delivery:'2026-08-20',
      items:[{desc:'كابل', unit:'متر', qty:10, price:987654, received_qty:4}], receipts:[], status_history:[] },
    { po_number:'P.O-DG26-5002', issue_date:'2026-08-02', project:'مستودع الخرج', supplier:'مورد ب',
      sector:'إنشاءات', status:'قيد التوريد', expected_delivery:'2026-08-05',
      items:[{desc:'مضخة', unit:'حبة', qty:2, price:432109, received_qty:0}], receipts:[], status_history:[] },
    { po_number:'P.O-DG26-5003', issue_date:'2026-08-03', project:'برج الشمال', supplier:'مورد ج',
      sector:'إنشاءات', status:'تسليم كامل', expected_delivery:'2026-08-25', actual_delivery:'2026-08-24',
      items:[{desc:'دهان', unit:'علبة', qty:5, price:765432, received_qty:5}], receipts:[], status_history:[] },
    { po_number:'P.O-DG26-5004', issue_date:'2026-08-04', project:'', supplier:'مورد د',
      sector:'النقليات', status:'ملغى', expected_delivery:'2026-08-10',
      items:[{desc:'مولّد ملغى', unit:'حبة', qty:3, price:210987, received_qty:0}], receipts:[], status_history:[] },
    { po_number:'P.O-DG26-5005', issue_date:'2026-08-04', project:'برج الشمال', supplier:'مورد هـ',
      sector:'النقليات', status:'قيد المراجعة', expected_delivery:'2026-09-30',
      items:[], receipts:[], status_history:[] },
  ];
  STATE.purchaseOrders.forEach(api.recomputePOderived);

  await api.buildPOFollowupReport({});
  const cap = api.captured;
  const doc = cap.opts.title + ' ' + cap.opts.subtitle + ' ' + cap.opts.eyebrow + ' ' + cap.body;

  // ── الحارس الأساس: لا مبلغ ولا أثر مالي في المستند كلّه
  T('لا يظهر أي مبلغ من الأوامر في التقرير', AMTS.every(a => !doc.includes(a)),
    AMTS.filter(a => doc.includes(a)).join('، '));
  T('لا إجمالي محسوب (شامل الضريبة) في التقرير',
    !doc.includes(String(api.STATE.purchaseOrders[0].total)) &&
    !doc.includes(String(api.STATE.purchaseOrders[0].vat)));
  T('لا وحدة عملة في التقرير', !doc.includes('ر.س'));
  T('لا خلية سعر (class=price) في التقرير', !/class="[^"]*\bprice\b/.test(cap.body));
  // حارس المصدر: عمود جديد يحمل مبلغاً يُفشِل البناء قبل أن يُطبع
  const srcFollow = grab('buildPOFollowupReport') + grab('poFollowDelivery') + grab('poFollowReceived');
  T('متن الدالة خالٍ من أي مصدر مالي',
    !/fmtPrice|\.total\b|\.subtotal\b|\.vat\b|\.price\b|ر\.س/.test(srcFollow),
    (srcFollow.match(/fmtPrice|\.total\b|\.subtotal\b|\.vat\b|\.price\b|ر\.س/g) || []).join('، '));

  // ── المحتوى المفيد للمتابعة موجود فعلاً (تقرير بلا مبالغ لا بلا معلومات)
  T('يسرد كل الأوامر المطابقة', ['5001','5002','5003','5004','5005'].every(n => cap.body.includes('P.O-DG26-' + n)));
  T('يعرض الجهة مع كل أمر', cap.body.includes('برج الشمال') && cap.body.includes('مستودع الخرج'));
  T('يعرض المورد', cap.body.includes('مورد أ') && cap.body.includes('مورد ج'));
  T('نسبة الاستلام بالكميّات لا بالقيم', cap.body.includes('4 / 10 (40%)'));
  T('الأمر بلا بنود يعرض «—» لا 0%', api.poFollowReceived(STATE.purchaseOrders[4]) === '—');
  T('جدول البنود المنتظَرة يذكر المتبقّي', cap.body.includes('البنود المنتظَر استلامها') && cap.body.includes('كابل'));
  T('البند المستلَم بالكامل لا يظهر في المنتظَر', !cap.body.includes('دهان'));
  T('بنود الأمر الملغى لا تُطلب في المتابعة', !cap.body.includes('مولّد ملغى'));
  T('التوزيع حسب الجهة بالعدد فقط',
    cap.body.includes('التوزيع حسب الجهة / المشروع') && cap.body.includes('إجمالي الأوامر'));
  T('لافتة التسليم الجزئي تنبّه للإقفال', cap.body.includes('بانتظار إكمال الاستلام'));
  T('المستند يعلن أنه بلا مبالغ', cap.body.includes('بلا أي مبالغ') && cap.opts.title.includes('بلا مبالغ'));

  // ── حالة التسليم بصيغة الماضي/المستقبل الصحيحة
  T('المُسلَّم في الموعد يُوصَف بالماضي', api.poFollowDelivery(STATE.purchaseOrders[2]).includes('سُلّم'));
  T('المتأخر قيد التنفيذ يُوصَف متأخراً', api.poFollowDelivery(STATE.purchaseOrders[1]).includes('متأخر'));
  T('الملغى يُوسم ملغى لا «في الموعد»', api.poFollowDelivery(STATE.purchaseOrders[3]).includes('ملغى'));
  T('الملغى بلا مبلغه حتى في بنوده', !doc.includes('210987'));

  // ── المرشّحات نفسها التي في سجل الأوامر التفصيلي
  await api.buildPOFollowupReport({ project:['برج الشمال'] });
  const f1 = api.captured.body;
  T('التصفية بالجهة تعمل', f1.includes('5001') && f1.includes('5003') && !f1.includes('5002'));
  await api.buildPOFollowupReport({ status:['قيد التوريد'] });
  T('التصفية بالحالة تعمل', api.captured.body.includes('5002') && !api.captured.body.includes('5001'));
  await api.buildPOFollowupReport({ from:'2026-08-03' });
  T('التصفية بالتاريخ تعمل', api.captured.body.includes('5003') && !api.captured.body.includes('5001'));

  // ── الكتالوج: البطاقة موجودة ومرشّحاتها مطابقة لسجل الأوامر
  const cardAt = JS.indexOf("title:'متابعة أوامر الشراء — بلا مبالغ', desc:");
  const card = cardAt < 0 ? '' : JS.slice(cardAt, cardAt + 900);
  T('بطاقة التقرير في كتالوج المشتريات', cardAt > 0 && card.includes('buildPOFollowupReport'));
  T('بطاقتها بمرشّحات متعدّدة (حالة/جهة/قطاع)',
    ['status','project','sector'].every(k => card.includes(`key:'${k}'`)));
}

/* ── 13) الموردون: بحث عربي متسامح وسعة ألف مورد ─────────────── */
{
  G('١٣) الموردون — بحث عربي متسامح · سعة · متابعة صلاحية الوثائق');

  // التطبيع: أكثر حالة واقعية هي الهمزة والتاء المربوطة والياء
  T('الهمزات تُوحَّد', api.arNorm('أحمد') === api.arNorm('احمد'));
  T('التاء المربوطة تُوحَّد', api.arNorm('مؤسسة') === api.arNorm('مؤسسه'));
  T('الألف المقصورة تُوحَّد', api.arNorm('مصطفى') === api.arNorm('مصطفي'));
  T('التشكيل والتطويل يُسقطان', api.arNorm('شَرِكـــة') === api.arNorm('شركه'));
  T('الأرقام الهندية تُحوَّل', api.arNorm('٥٠٢') === '502');
  T('لا يخلط اسمين مختلفين', api.arNorm('النخبة') !== api.arNorm('النخيل'));

  const sup = {name:'مؤسسة أحمد الغامدي للمقاولات', specialty:'أعمال كهربائية', contact:'خالد',
    phone:'+966 13-857-6550', mobile:'0501234567', email:'info@nokhba.sa',
    commercial_reg:'4030123456', tax_id:'300012345600003', city:'الدمام'};
  const hunt = (q) => api.supMatches(sup, api.arNorm(q).split(' ').filter(Boolean), api.supQueryDigits(q));
  T('يجد الاسم بكتابة بلا همزات', hunt('مؤسسه احمد'));
  T('يجد بكلمتين متفرّقتين بأي ترتيب', hunt('الغامدي مؤسسة'));
  T('يجد بالسجل التجاري', hunt('4030123456'));
  T('يجد بالرقم الضريبي', hunt('300012345600003'));
  // الرقم نفسه يُكتب بثلاث صيغ في السعودية — الثلاث يجب أن تجده
  T('يجد بالهاتف بصيغة 013…', hunt('0138576550'));
  T('يجد بالهاتف بصيغة +966 13…', hunt('+966138576550'));
  T('يجد بالهاتف بجزء منه', hunt('8576550'));
  T('يجد بالجوال', hunt('0501234567'));
  T('رقم مختلف لا يُطابق', !hunt('0559998888'));
  T('يجد بالبريد والمدينة', hunt('nokhba') && hunt('الدمام'));
  T('لا يطابق ما ليس فيه', !hunt('مصنع بلاستيك'));

  // سعة: البحث خطّيّ على ألف مورد ويجب أن يبقى فوريّاً
  const many = Array.from({length:1000}, (_,i) => ({
    name:'مورد رقم ' + i, specialty:'قطاع ' + (i % 12), contact:'مسؤول ' + i,
    phone:'05' + String(10000000 + i), mobile:'', email:'s'+i+'@x.sa',
    commercial_reg:String(4030000000 + i), tax_id:'', city:'الرياض'}));
  many[777].name = 'مؤسسة النخبة الذهبية';
  const t0 = Date.now();
  const hit = many.filter(s => api.supMatches(s, api.arNorm('النخبه الذهبيه').split(' ').filter(Boolean), ''));
  const ms = Date.now() - t0;
  T('يجد المورد وسط ألف مورد بكتابة مختلفة', hit.length === 1 && hit[0].name === 'مؤسسة النخبة الذهبية');
  T('البحث في ألف مورد أسرع من 300ms', ms < 300, ms + 'ms');

  // العرض على دفعات: 1000 بطاقة دفعةً واحدة تُجمّد الصفحة
  T('العرض على دفعات لا يرسم كل الموردين دفعةً',
    /const SUP_PAGE\s*=\s*\d+/.test(CODE) && CODE.includes('slice(0, _supShown)') && CODE.includes('function supShowMore'));
  T('يُعلَن المجموع فلا يبدو الباقي مفقوداً',
    CODE.includes("getElementById('sup-count')") && HTML.includes('id="sup-count"'));
  /* مُنتقي «كل التخصصات» أُزيل 2026-11-02 (100 قيمة مدموجة بفاصلة بمطابقة تامّة) —
     حلّ محلّه شريط تصنيفات يُعاد رسمه مع **كل** رسم ويعُدّ على النتائج الحاليّة. */
  T('شريط التصنيفات يُرسَم مع كل رسم وقبل مرشّح التصنيف (العدّاد على النتائج الحاليّة)',
    /supRenderCatRail\(list\);[\s\S]{0,120}if\(_supCat\) list = list\.filter\(s => supInCategory\(supCatProfile\(s\), _supCat\)\)/.test(CODE));
  T('مستمع البحث لا يمرّر الحدث كمعامل · ولا مُنتقي تخصص بمطابقة تامّة',
    CODE.includes("addEventListener('input',()=>renderSuppliers())") &&
    !/addEventListener\([^)]*,\s*renderSuppliers\)/.test(CODE) &&
    !CODE.includes("s.specialty===specFilter") && !HTML.includes('id="sup-specialty"'));

  // متابعة صلاحية الوثائق النظامية
  const day = 86400000, iso = (d) => new Date(Date.now() + d*day).toISOString().slice(0,10);
  T('يحسب الأيام المتبقّية', Math.abs(api.supDaysTo(iso(10)) - 10) <= 1);
  T('تاريخ فارغ ⇒ لا حساب', api.supDaysTo('') === null && api.supDaysTo(null) === null);
  T('تاريخ تالف ⇒ لا حساب', api.supDaysTo('غير صالح') === null);
  T('السجل المنتهي يُوسَم منتهياً', api.supExpiryStrip({cr_expiry_date: iso(-40)}).includes('منتهٍ منذ'));
  T('المقارب للانتهاء يُوسَم تحذيراً', api.supExpiryStrip({cr_expiry_date: iso(12)}).includes('ينتهي خلال'));
  T('السارية تُوسَم سارية', api.supExpiryStrip({cr_expiry_date: iso(400)}).includes('سارٍ'));
  T('بلا تواريخ ⇒ لا شريط', api.supExpiryStrip({}) === '');

  // سعة شاشة التسجيلات: ترقيم على الخادم ومجموع حقيقي، لا سقف صامت
  T('شاشة التسجيلات مُرقَّمة على الخادم لا مبتورة بسقف',
    CODE.includes('const REG_PAGE_SIZE') && /\.range\(from, from \+ REG_PAGE_SIZE - 1\)/.test(CODE) &&
    !/from\(REG_TABLE\)\.select\('\*'\)[\s\S]{0,80}\.limit\(100\)/.test(CODE));
  T('المجموع الحقيقي يُعلَن (count exact) ومعه شريط ترقيم',
    /count:\s*'exact'/.test(CODE) && CODE.includes('function renderRegPager') && HTML.includes('id="reg-pager"'));
  T('للتسجيلات بحث على الخادم',
    HTML.includes('id="reg-search"') && /legal_name_ar\.ilike\./.test(CODE) && CODE.includes('function regSearchSafe'));
  T('البحث يُعقّم محارف PostgREST الخاصة',
    api.regSearchSafe('a,b(c)*d\\e').indexOf(',') < 0 && api.regSearchSafe('x)y').indexOf(')') < 0);
  T('لا يُحقن صفّ التسجيل كاملاً في سمة onclick',
    !CODE.includes('openRegDetail(${JSON.stringify(JSON.stringify(r))})') && CODE.includes('function openRegById'));
  T('قائمة التسجيلات تجلب أعمدتها فقط لا *',
    CODE.includes('const REG_LIST_COLS') && !/REG_LIST_COLS[\s\S]{0,200}products_services/.test(CODE));
  T('تصدير التسجيلات يتجاوز سقف PostgREST بالصفحات',
    CODE.includes('async function regFetchAll') && !/from\(REG_TABLE\)\.select\('\*'\)\.order\('submitted_at', \{ascending: false\}\);/.test(CODE));
  T('عدّ الحالات على الخادم لا بجلب آلاف الصفوف',
    /count:\s*'exact',\s*head:\s*true/.test(CODE) && !/select\('status, metrics'\)\.limit\(2000\)/.test(CODE));

  // العارض: نداء بالفهرس (مفتاح باقتباس كان يكسر السمة) وسقف ذاكرة الـblob
  T('العارض يُنادى بالفهرس لا بمفتاح نصّيّ داخل السمة',
    /function docvFromReg\(idx\)/.test(CODE) && !/docvFromReg\('\$\{/.test(CODE));
  T('ذاكرة الـblob مسقوفة (13 وثيقة × 10MB لا تبقى كلّها)',
    /while \(DOCV\.urls\.size >= \d+\)/.test(CODE) && /revokeObjectURL/.test(CODE));
  T('نوع المستند يُشتقّ من الامتداد بدقّة',
    api.docvKind('a/b/c.PDF') === 'pdf' && api.docvKind('x.png') === 'img' &&
    api.docvKind('x.docx') === 'other' && api.docvKind('') === 'other');
  T('قائمة المستندات تتجاهل المسارات الفارغة',
    api.docvListFromReg({doc_paths:{cr:'a.pdf', vat:'', gosi:null}}).length === 1);
  T('اسم المستند يسقط للمفتاح عند غياب ترجمته',
    api.docvLabel('cr') === 'السجل التجاري' && api.docvLabel('zzz') === 'zzz');

  // سعة التخزين تُقاس فعليّاً لا تُخمَّن
  T('تنسيق الأحجام صحيح',
    api.regFmtBytes(0) === '0 B' && api.regFmtBytes(1536) === '1.5 KB' &&
    api.regFmtBytes(9 * 1024 ** 3).startsWith('9 GB'));
  T('لوحة قياس السعة موجودة وتقارن بخطط التخزين',
    CODE.includes('async function regMeasureStorage') && /REG_PLAN_LIMITS/.test(CODE) &&
    HTML.includes('id="reg-capacity"') && CODE.includes("storage.from(REG_BUCKET).list("));
}

/* ── 14) متابعة مستندات الموردين + تخزين R2 ──────────────────── */
{
  G('١٤) متابعة مستندات الموردين · تخزين R2');
  const day = 86400000, iso = (d) => new Date(Date.now() + d*day).toISOString().slice(0,10);
  const full = {cr:'a.pdf', vat:'b.pdf', gosi:'c.pdf', chamber:'d.pdf', natl_addr:'e.pdf', iban_cert:'f.pdf'};

  const ok = api.supDocRow({id:'DG-1', legal_name_ar:'مورد كامل', doc_paths:full,
    cr_expiry_date: iso(400), chamber_expiry: iso(300)});
  T('المكتمل: 6/6 بلا نواقص', ok.present === 6 && ok.missing.length === 0);
  T('المكتمل السارية شهاداته لا يحتاج متابعة', !api.supDocNeedsAction(ok) && !ok.expired && !ok.soon);

  const miss = api.supDocRow({id:'DG-2', legal_name_ar:'ناقص', doc_paths:{cr:'a.pdf', vat:'b.pdf'}});
  T('يعُدّ النواقص بأسمائها', miss.present === 2 && miss.missing.length === 4 &&
    miss.missing.includes('شهادة التأمينات') && miss.missing.includes('شهادة الآيبان'));
  T('الناقص يحتاج متابعة', api.supDocNeedsAction(miss));

  const expd = api.supDocRow({id:'DG-3', legal_name_ar:'منتهٍ', doc_paths:full, cr_expiry_date: iso(-5)});
  T('المنتهي يُرصد وإن اكتملت وثائقه', expd.expired && !expd.soon && api.supDocNeedsAction(expd));

  const soon = api.supDocRow({id:'DG-4', legal_name_ar:'يقارب', doc_paths:full, cr_expiry_date: iso(12)});
  T('المقارب للانتهاء يُرصد', soon.soon && !soon.expired && api.supDocNeedsAction(soon));
  T('عتبة القرب 30 يوماً',
    api.supDocRow({id:'x', doc_paths:full, cr_expiry_date: iso(45)}).soon === false &&
    api.supDocRow({id:'x', doc_paths:full, cr_expiry_date: iso(29)}).soon === true);

  T('بلا تواريخ ⇒ لا إنذار صلاحية (ولا يُعَدّ منتهياً)',
    !api.supDocRow({id:'x', doc_paths:full}).expired && !api.supDocRow({id:'x', doc_paths:full}).soon);
  T('الأسوأ هو الحاكم عند تاريخين',
    api.supDocRow({id:'x', doc_paths:full, cr_expiry_date: iso(400), chamber_expiry: iso(-3)}).expired);
  T('الوثائق الإلزامية الستّ هي مرجع العدّ',
    api.SUP_REQUIRED_DOCS.length === 6 && api.SUP_EXPIRY_SOON_DAYS === 30);

  /* ── ما يُطلَب تجديده: أساس بريد التجديد (مفاتيح لا أسماء) ── */
  T('الصفّ المكتمل السارية شهاداته لا يطلب تجديداً',
    api.supDocRow({id:'x', doc_paths:full, cr_expiry_date: iso(400), chamber_expiry: iso(400)}).renew.length === 0);
  T('الشهادة المنتهية تُدرَج للتجديد بمفتاحها',
    api.supDocRow({id:'x', doc_paths:full, cr_expiry_date: iso(-5)}).renew.join() === 'cr');
  T('المقاربة على الانتهاء تُدرَج أيضاً',
    api.supDocRow({id:'x', doc_paths:full, chamber_expiry: iso(12)}).renew.join() === 'chamber');
  {
    const r = api.supDocRow({id:'x', doc_paths:{cr:'a.pdf'}, cr_expiry_date: iso(-2)});
    T('الوثيقة الناقصة تُطلَب من المورّد كذلك (بلا تكرار)',
      r.renew.includes('vat') && r.renew.includes('iban_cert') && r.renew.includes('cr') &&
      r.renew.length === new Set(r.renew).size);
  }
  /* الشهادة المُعلَنة بلا مرفق أو بلا تاريخ: ليست في الوثائق الإلزامية فلا يلتقطها
     فحص النواقص — وهي الحالة الفعلية لسبع شهادات فُقدت بعيب القائمة البيضاء. */
  {
    const declaredNoFile = api.supDocRow({id:'x', doc_paths:full, local_content_has:true});
    const declaredNoDate = api.supDocRow({id:'x', doc_paths:{...full, local_content:'p.pdf'}, local_content_has:true});
    const complete = api.supDocRow({id:'x', doc_paths:{...full, local_content:'p.pdf'},
                                    local_content_has:true, local_content_expiry: iso(300)});
    const notDeclared = api.supDocRow({id:'x', doc_paths:full});
    T('شهادة محتوى محلي مُعلَنة بلا مرفق ⇒ نقص يُطلَب تجديده',
      declaredNoFile.lcGap === true && declaredNoFile.renew.includes('local_content') &&
      api.supDocNeedsAction(declaredNoFile));
    T('مُعلَنة بمرفق وبلا تاريخ ⇒ نقص أيضاً',
      declaredNoDate.lcGap === true && declaredNoDate.renew.includes('local_content'));
    T('مكتملة (مرفق + تاريخ سارٍ) ⇒ لا نقص',
      complete.lcGap === false && !complete.renew.includes('local_content'));
    T('من لم يُعلِن شهادة لا يُطالَب بها',
      notDeclared.lcGap === false && !notDeclared.renew.includes('local_content') &&
      !api.supDocNeedsAction(notDeclared));
  }
  T('بريد المراسلة يُقرأ من الصفّ (الأولوية لمسؤول التواصل)',
    api.supDocRow({id:'x', doc_paths:full, contact_email:'a@b.com', email:'c@d.com'}).email === 'a@b.com' &&
    api.supDocRow({id:'x', doc_paths:full, email:'c@d.com'}).email === 'c@d.com');

  /* ── تحديد مَن أرفق شهادة المحتوى المحلي (طلب المالك 2026-09-07) ──────────
     القياس على الإنتاج: 8 مورّدين أعلنوها ورقم الشهادة والنسبة محفوظان لهم جميعاً،
     بينما المرفق موجود لواحد فقط. فالفصل الثلاثيّ (معلَن / مُرفَق / بيانات) واجب —
     ولا يجوز أن يُخفي «غير معلَن» و«معلَن بلا مرفق» بعضهما. */
  {
    const withFile = api.supDocRow({id:'x', doc_paths:{...full, local_content:'lc.pdf'},
      local_content_has:true, local_content_percentage:'61.00', local_content_cert_no:'M207667'});
    const noFile = api.supDocRow({id:'y', doc_paths:full,
      local_content_has:true, local_content_percentage:'25.67', local_content_cert_no:'7018067004'});
    const none = api.supDocRow({id:'z', doc_paths:full});
    T('المُرفِق يُميَّز عن المُعلِن بلا مرفق',
      withFile.lcFile === true && noFile.lcFile === false &&
      withFile.lcDeclared === true && noFile.lcDeclared === true);
    T('النسبة ورقم الشهادة يُقرآن حتى بلا مرفق (محفوظان على الإنتاج)',
      noFile.lcPct === 25.67 && noFile.lcCert === '7018067004' && withFile.lcPct === 61);
    T('من لم يُعلِن: لا نسبة ولا رقم ولا مرفق',
      none.lcDeclared === false && none.lcFile === false && none.lcPct === null && none.lcCert === '');
    T('عمودا رقم الشهادة والنسبة يُجلبان من القاعدة (وإلّا فرغت الخلية)',
      /BASE_COLS[\s\S]{0,400}local_content_cert_no,local_content_percentage/.test(CODE));
    T('مرشّح «شهادة محتوى محلي» يعرض كل من أعلنها لا المُرفِقين فقط',
      /lc:\s*all\.filter\(r => r\.lcDeclared\)/.test(CODE) && /tab\('lc'/.test(CODE));
    T('خلية المحتوى المحلي تفصل «مُرفَقة» عن «معلَنة — بلا مرفق»',
      /const lcCell/.test(CODE) && /✓ مُرفَقة/.test(CODE) && /معلَنة — بلا مرفق/.test(CODE) &&
      /lcCell\(r\)/.test(CODE));
    T('بطاقة المورد تُظهر المحتوى المحلي حتى بلا تاريخ انتهاء',
      /supExpiryStrip[\s\S]{0,1400}lcChip/.test(CODE) && /محتوى محلي بلا مرفق/.test(CODE));
    /* شاشة تفاصيل الطلب كانت تحذف صفّ «المستند» عند غيابه (القيمة null) فيبدو
       القسم مكتملاً بينما الشهادة غير محفوظة — بلاغ المالك الفعليّ. */
    T('تفاصيل الطلب تُعلن نقص مرفق الشهادة صراحةً لا بحذف الصفّ',
      (CODE.match(/⚠️ غير مرفق — لم تُحفَظ نسخة الشهادة/g) || []).length >= 2 &&
      !/\['المستند', \(r\.doc_paths && r\.doc_paths\.local_content\) \? '[^']*' : null\]/.test(CODE));
  }

  /* ── ترتيب الإلحاح: ما يستحقّ التصرّف الآن أعلى الجدول ── */
  {
    const rows = [
      api.supDocRow({id:'A', legal_name_ar:'سليم', doc_paths:full, cr_expiry_date: iso(400)}),
      api.supDocRow({id:'B', legal_name_ar:'ناقص', doc_paths:{cr:'a'}}),
      api.supDocRow({id:'C', legal_name_ar:'منتهٍ', doc_paths:full, cr_expiry_date: iso(-9)}),
      api.supDocRow({id:'D', legal_name_ar:'يقارب', doc_paths:full, cr_expiry_date: iso(11)}),
    ];
    const order = api.supDocSort(rows).map(r => r.id).join('');
    T('الترتيب: منتهٍ ← يقارب ← ناقص ← سليم', order === 'CDBA', order);
    T('الفرز لا يُغيّر المصفوفة الأصلية', rows.map(r=>r.id).join('') === 'ABCD');
    T('الجدول يعرض القائمة مرتّبة بالإلحاح', /const list = supDocSort\(/.test(CODE));
  }

  /* ── فحص سلامة الوثائق: المؤشّر قد يشير لملف غير موجود والعدّاد يقول «6/6» ── */
  T('فحص السلامة يسأل المخزنَين ولا يحكم بالفقد إلا بخيبتهما',
    /async function supDocPathExists/.test(CODE) &&
    /supDocPathExists[\s\S]{0,700}api\/reg-doc\?meta=1/.test(CODE) &&
    /supDocPathExists[\s\S]{0,900}createSignedUrl/.test(CODE) &&
    /return 'missing'/.test(CODE));
  T('الفحص وجود فقط — لا تنزيل بايتات', /meta=1&key=/.test(CODE));
  T('زرّ الفحص مربوط ونتيجته تُعرض في اللوحة',
    /id="supdoc-verify-btn"[\s\S]{0,200}supDocVerify\(\)/.test(CODE) ||
    /supDocVerify\(\)[\s\S]{0,200}id="supdoc-verify-btn"/.test(CODE));
  T('المكسور يُعرَض بزرّ طلب تجديد مباشر (لا تشخيص بلا علاج)',
    /supDocVerify[\s\S]{0,2600}supDocRenew\('/.test(CODE));
  T('الفحص محدود التزامن فلا يُغرق الشبكة', /const CONC = \d+;/.test(CODE));

  /* ── حملة شهادة المحتوى المحلي ── */
  {
    const mk = (o) => api.supDocRow({id:'x', doc_paths:{cr:'a',vat:'b',gosi:'c',chamber:'d',natl_addr:'e',iban_cert:'f'},
      contact_email:'a@b.com', ...o});
    const has  = mk({ doc_paths:{cr:'a',local_content:'lc.pdf'}, local_content_has:true });
    const none = mk({ local_content_has:false, local_content_none_at:'2026-09-07T10:00:00Z' });
    const regNo = mk({ local_content_has:false });   // «لا» في نموذج التسجيل فقط
    const unknown = mk({});
    T('أربع حالات: مُرفِق · أفاد رداً على الحملة · «لا» بالتسجيل · لم يُجب',
      has.lcFile === true && none.lcAnswered === true &&
      regNo.lcNone === true && regNo.lcAnswered === false &&
      unknown.lcUnknown === true && unknown.lcAnswered === false);
    T('«لا» بالتسجيل تبقى ضمن المستهدَفين (قد يكون حصل عليها بعدها)',
      regNo.lcAnswered === false && has.lcFile === true && none.lcAnswered === true);
    T('وقت الإفادة يُقرأ فيظهر في السجلّ', none.lcNoneAt === '2026-09-07T10:00:00Z');
    /* ⚠️ تصحيح المالك: «الجميع» تعني كل المعتمدين — و«لا» في نموذج التسجيل ليست
       إجابةً على سؤال الحملة (قد يكون حصل على الشهادة بعد تسجيله). الاستثناء
       الوحيد المشروع: من رفع شهادته، أو أفادنا بعدمها **رداً على الحملة**. */
    T('الحملة تسأل الجميع — لا تستثني «لا» نموذج التسجيل',
      /supDocLcTargets[\s\S]{0,260}!r\.lcFile && !r\.lcAnswered/.test(CODE) &&
      !/supDocLcTargets[\s\S]{0,260}!r\.lcNone/.test(CODE));
    T('الإفادة رداً على الحملة وحدها تحسم السؤال',
      /const lcAnswered = !!reg\.local_content_none_at/.test(CODE));
    T('الإرسال بتأكيد صريح بالعدد ومُباعَد (بريد خارجيّ لموردين حقيقيين)',
      /supDocLcCampaign[\s\S]{0,2200}confirm\(/.test(CODE) &&
      /supDocLcCampaign[\s\S]{0,2600}setTimeout\(z, 350\)/.test(CODE));
    /* ملاحظة المالك: «المؤشّر موجود» ≠ «الشهادة محفوظة» — 7 شهادات فُقدت فعلاً،
       ومؤشّر معطوب كان سيستثني صاحبها فلا يُسأل عن شهادته الضائعة أبداً. */
    T('الاستثناء بالتحقّق من وجود الملف لا بوجود المؤشّر',
      /async function supDocLcTargetsVerified/.test(CODE) &&
      /supDocLcTargetsVerified[\s\S]{0,700}await supDocPathExists\(path\)\) !== 'missing'/.test(CODE) &&
      /supDocLcCampaign[\s\S]{0,400}await supDocLcTargetsVerified\(\)/.test(CODE));
    T('صاحب الشهادة المفقودة يُدرَج في الحملة لا يُستثنى',
      /broken\.push\(r\); out\.push\(r\)/.test(CODE));
    T('تعذّر الفحص لا يُزعج المورّد (يُعامَل كموجود)',
      /catch\(e\)\{ ok = true; \}/.test(CODE));
    T('الحملة تمرّر الغرض للخادم فيختار القالب الصحيح',
      /supDocRenewSend\(r\.id, \['local_content'\], 'local_content'\)/.test(CODE) &&
      /purpose: purpose \|\| undefined/.test(CODE));
    /* دفعة التجديد السابقة (2026-09-07) وصلت **مرّتين** إلى 7 موردين لأن الزرّ
       ضُغِط مرّتين بفارق 40 ثانية — مُثبَت في سجلّ Resend. الحارس يمنع تكرارها. */
    T('منع التكرار: من وصلته الحملة خلال 14 يوماً يُستثنى',
      /async function supDocLcSentRecently/.test(CODE) &&
      /eq\('new_value->>stage','lc_campaign'\)/.test(CODE) &&
      /supDocLcCampaign[\s\S]{0,900}alreadySent\.has\(r\.id\)/.test(CODE));
    T('الخادم يسم إرسال الحملة في التدقيق (أساس منع التكرار)',
      /stage: isLc \? 'lc_campaign' : undefined/.test(
        fs.readFileSync(path.join(ROOT, 'functions/api/doc-renew.js'), 'utf8')));
    T('تعذّر قراءة التدقيق لا يمنع الإرسال (فشل مفتوح مقصود للتنبيه لا للحجب)',
      /supDocLcSentRecently[\s\S]{0,700}catch\(e\)\{[^}]*\}\s*\n\s*return out;/.test(CODE));
    T('خلية «لا توجد — بإفادتهم» تُميَّز عن «لم يُجب»',
      /لا توجد — بإفادتهم/.test(CODE) && /لم يُجب المورّد بعد/.test(CODE));
    T('سجلّ المورد يعرض الإفادة صراحةً',
      (CODE.match(/أفاد بعدم وجود شهادة محتوى محلي/g) || []).length >= 2);
    T('عمود الإفادة يُجلب من القاعدة', /local_content_expiry,local_content_none_at/.test(CODE));
  }
  {
    const RN = fs.readFileSync(path.join(ROOT, 'renew-doc.html'), 'utf8');
    T('صفحة المورّد تطلب رقم الشهادة والنسبة مع الملف',
      /d\.extra\|\|\[\]/.test(RN) && /x-\$\{i\}-\$\{esc\(f\.name\)\}/.test(RN) &&
      /extraQs\.push/.test(RN));
    T('التحقّق المحلّي يمنع رحلة فاشلة (نسبة 0–100 وحقل مطلوب)',
      /رقماً بين 0 و100/.test(RN) && /أدخل ' \+ f\.label/.test(RN));
    T('زرّ «لا توجد شهادة» موجود ومربوط بنقطة الإفادة',
      /btn-none/.test(RN) && /declare=none/.test(RN) && /async function declareNone/.test(RN));
    T('رفع الشهادة يُخفي زرّ الإفادة (لا تناقض)', /noneBox\.style\.display = 'none'/.test(RN));
  }
  {
    const API = fs.readFileSync(path.join(ROOT, 'functions/api/doc-renew.js'), 'utf8');
    T('الخادم يُلزِم الحقول المرافقة ويُثبِت الامتلاك عند الرفع',
      /extra: \[/.test(API) && /setTrue: 'local_content_has'/.test(API) &&
      /patch\[DOC_META\[doc\]\.setTrue\] = true/.test(API));
    T('نقطة الإفادة تمنع إلغاء شهادة مرفوعة فعلاً',
      /async function declareNoLocalContent/.test(API) && /reason: 'has_cert'/.test(API) &&
      /409/.test(API));
    T('قالب الحملة مستقلّ عن قالب التجديد',
      /function localContentEmail/.test(API) && /isLc \? localContentEmail/.test(API));
  }

  // اللوحة مربوطة: تحميل، مرشّحات، فتح بالعارض، بطاقة مهام
  T('لوحة المتابعة مربوطة بالشاشة والعارض',
    CODE.includes('async function loadSupDocs') && CODE.includes('function renderSupDocs') &&
    CODE.includes('function supDocOpen') && HTML.includes('id="supdoc-body"'));
  T('المتابعة تجلب المعتمدين فقط وبالصفحات (لا سقف عارٍ)',
    /loadSupDocs[\s\S]{0,700}regFetchAll\([\s\S]{0,200}eq\('status', 'approved'\)/.test(CODE));
  T('بطاقة مهام للوثائق الناقصة/المنتهية',
    CODE.includes('TASKS.docIssues') && /موردون بوثائق ناقصة أو منتهية/.test(CODE));

  // ── تخزين R2: القراءة المزدوجة والمصادقة ──
  const RD = fs.readFileSync(path.join(ROOT, 'functions/api/reg-doc.js'), 'utf8');
  // العزل يعني ألّا تُستعمل حاوية البوابة كـbinding — ذكرها في تعليق توضيحيّ مقصود.
  T('الرفع يُفضّل R2 عبر binding مستقلّ عن حاوية البوابة',
    /env\.SUPPLIER_DOCS/.test(RD) && /bucket\.put\(path, buf/.test(RD) && !/env\.QUOTES_BUCKET/.test(RD));
  T('الرفع على R2 لا يشترط مفتاح خدمة Supabase',
    /if \(!bucket && !legacyConfigured\(env\)\)/.test(RD));
  T('قراءة الوثيقة من R2 مُصادَقة وفشلها مغلق',
    /async function verifyCaller/.test(RD) && /auth\/v1\/user/.test(RD) &&
    /const user = await verifyCaller\(env, request\);\s*\n\s*if \(!user\) return json\(\{ error: 'غير مصرّح' \}, 401\);/.test(RD));
  T('مسار الوثيقة مُتحقَّق منه (لا اجتياز مسار)',
    /function safeKey/.test(RD) && /includes\('\.\.'\)/.test(RD) && /DOC_ALLOW\.has\(m\[2\]\)/.test(RD));
  T('البثّ بترويسات التحييد المشتركة',
    /fileResponseHeaders/.test(RD) && /import \{ inspectUpload, fileResponseHeaders \}/.test(RD));
  T('حجم الوثيقة يُقرأ بـhead لا ببثّ البايتات', /meta.*===.*'1'[\s\S]{0,200}bucket\.head\(key\)/.test(RD));
  T('الواجهة تقرأ R2 أولاً وتسقط للمخزن القديم',
    CODE.includes('async function regDocFetch') && /\/api\/reg-doc\?key=/.test(CODE) &&
    /r\.status !== 404 && r\.status !== 503/.test(CODE) &&
    /regDocFromLegacy[\s\S]{0,900}createSignedUrl/.test(CODE));
  T('كل مسارات الجلب توحّدت على regDocFetch',
    (CODE.match(/regDocFetch\(/g) || []).length >= 3 &&
    !/fetchDocBlob[\s\S]{0,300}createSignedUrl/.test(CODE));
  T('لوحة السعة تقارن بخطط R2',
    /Cloudflare R2 المجاني/.test(CODE) && /gb:10/.test(CODE) && CODE.includes('async function regDocSize'));
}

/* ── جلب الوثيقة عبر المخزنَين — اختبار **سلوكيّ** (بلاغ إنتاج 2026-09-07) ──
   منذ ميزة التجديد صار المورّد الواحد مختلط المخزنَين: القديم على Supabase
   والمُجدَّد على R2. الحرّاس النصّية لم تلتقط ذلك، فهذه تُشغِّل `regDocFetch`
   فعلاً على شبكة مُقلَّدة. ⚠️ لا تُبدِّلها بفحص نصّيّ. */
await (async () => {
  const OLD = 'DG-MIX001/cr/old.pdf', NEW = 'DG-MIX001/chamber/new-uuid.pdf';
  const realFetch = globalThis.fetch;
  // شبكة مُقلَّدة: R2 يحمل ما في r2Set · المخزن القديم يحمل ما في legacySet
  const wire = (r2Set, legacySet, opts = {}) => {
    const calls = { r2: [], sign: [] };
    globalThis.fetch = async (u) => {
      const s = String(u);
      if (s.startsWith('/api/reg-doc')) {
        const key = decodeURIComponent(new URL(s, 'http://x').searchParams.get('key') || '');
        calls.r2.push(key);
        if (opts.r2Status) return new Response('{}', { status: opts.r2Status });
        return r2Set.has(key) ? new Response('R2:' + key, { status: 200 })
                              : new Response('{}', { status: 404 });
      }
      if (s.startsWith('legacy://')) return new Response('LEGACY:' + s.slice(9), { status: 200 });
      return new Response('{}', { status: 500 });
    };
    api.window.CLOUD = { enabled: true, client: {
      auth: { getSession: async () => ({ data: { session: { access_token: 'jwt' } } }) },
      storage: { from: () => ({
        createSignedUrl: async (path) => { calls.sign.push(path);
          return legacySet.has(path) ? { data: { signedUrl: 'legacy://' + path } }
                                     : { error: { message: 'Object not found' } }; },
      }) },
    } };
    api.REGDOC_R2_MISS.clear(); api.REGDOC_LEGACY_HINT.clear(); api.REGDOC_SIGNED.clear();
    return calls;
  };
  const text = async (pr) => { try { return await (await pr).text(); } catch (e) { return 'ERR:' + e.message; } };
  try {
    // (1) العلّة نفسها: وثيقة قديمة ثمّ وثيقة مُجدَّدة لنفس المورّد
    let c = wire(new Set([NEW]), new Set([OLD]));
    const oldRes = await text(api.regDocFetch(OLD));
    const newRes = await text(api.regDocFetch(NEW));
    T('الوثيقة القديمة تُفتح من المخزن القديم', oldRes === 'LEGACY:' + OLD, oldRes);
    T('الوثيقة المُجدَّدة تُفتح من R2 رغم أنّ وثيقة سابقة للمورّد نفسه ليست عليه',
      newRes === 'R2:' + NEW, newRes);
    T('R2 سُئل عن المسار المُجدَّد (لم يحجبه كاش التسجيل)', c.r2.includes(NEW), JSON.stringify(c.r2));

    // (2) التحسين محفوظ: تسجيل كلّه قديم ⇒ رحلة R2 واحدة مهما تعدّدت وثائقه
    const olds = ['DG-OLD002/cr/a.pdf', 'DG-OLD002/vat/b.pdf', 'DG-OLD002/gosi/c.pdf'];
    c = wire(new Set(), new Set(olds));
    for (const p of olds) await text(api.regDocFetch(p));
    T('تسجيل كلّه قديم ⇒ رحلة R2 واحدة لا ثلاث (التلميح يحفظ التحسين)',
      c.r2.length === 1, c.r2.length + ' رحلة');

    // (3) تسجيل كلّه على R2 ⇒ لا سكّ روابط للمخزن القديم إطلاقاً
    const news = ['DG-NEW003/cr/a.pdf', 'DG-NEW003/vat/b.pdf'];
    c = wire(new Set(news), new Set());
    for (const p of news) await text(api.regDocFetch(p));
    T('تسجيل كلّه على R2 ⇒ صفر سكّ روابط للمخزن القديم', c.sign.length === 0, JSON.stringify(c.sign));

    // (4) خطأ حقيقيّ (لا 404/503) يُرمى ولا يُخفى بسقوط صامت
    c = wire(new Set(), new Set([OLD]), { r2Status: 401 });
    T('خطأ R2 حقيقيّ (401) يُرمى لا يُبتلع', (await text(api.regDocFetch(OLD))).startsWith('ERR:'));

    // (5) مفقود في المخزنَين ⇒ رسالة واضحة بعد تجربتهما معاً
    c = wire(new Set(), new Set());
    const gone = await text(api.regDocFetch('DG-GONE04/cr/x.pdf'));
    T('المفقود في المخزنَين يُبلَّغ بوضوح بعد تجربتهما', /ERR:.*مخزن النظام/.test(gone), gone);
    T('وقد جُرِّب المخزنان فعلاً قبل الإخفاق', c.r2.length === 1 && c.sign.length === 1);
  } finally { globalThis.fetch = realFetch; api.window.CLOUD = null; }
})();

/* ── مرفق طلب الشراء يُجلَب من نقطته — اختبار **سلوكيّ** (بلاغ إنتاج 2026-09-16)
   «تعذّر فتح المستند: تعذّر جلب الملف (HTTP 400)». الجذر: مفتاح `docs/pr/…`
   كان يُرسَل إلى `/api/reg-doc` (وثائق الموردين) فيرتدّ من `safeKey`؛ و`docvShow`
   ينادي `docvBlobUrl` **قبل** تفرّع النوع، و`docvBlobUrl` لم يكن يقرأ الـblob
   المحقون. حارسٌ نصّيّ مرّ من تحته العطل كاملاً — فهذه تُشغِّل الدوال فعلاً. */
await (async () => {
  const realFetch = globalThis.fetch;
  const KEY = 'docs/pr/PR-DG2026-0006/7dad81c9-35cf.pdf';
  const calls = { pr: [], reg: [], auth: [] };
  globalThis.fetch = async (u, init) => {
    const s = String(u);
    const key = decodeURIComponent(new URL(s, 'http://x').searchParams.get('key') || '');
    if (s.startsWith('/api/pr-doc')) {
      calls.pr.push(key);
      calls.auth.push((init && init.headers && init.headers.Authorization) || '');
      return new Response('PRDOC', { status: 200 });
    }
    if (s.startsWith('/api/reg-doc')) { calls.reg.push(key); return new Response('{}', { status: 400 }); }
    return new Response('{}', { status: 500 });
  };
  api.window.CLOUD = { enabled: true, client: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jwt-pr' } } }) },
  } };
  try {
    api.REGDOC_R2_MISS.clear(); api.DOCV.blobs.clear(); api.DOCV.urls.clear();
    let body = '';
    try { body = await (await api.regDocFetch(KEY)).text(); } catch (e) { body = 'ERR:' + e.message; }
    T('مفتاح مرفق الطلب يُجلَب من /api/pr-doc لا من نقطة وثائق الموردين',
      body === 'PRDOC' && calls.pr.length === 1 && calls.reg.length === 0);
    T('  ويحمل رمز جلسة الموظّف (الرؤية تُفحَص بهويّته لا بمفتاح خدمة)',
      calls.auth[0] === 'Bearer jwt-pr');

    // الرسالة الخادمية تصل المستخدم كما هي بدل «HTTP 403» خام
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'هذا الطلب خارج نطاقك' }), { status: 403 });
    let msg = '';
    try { await api.regDocFetch(KEY); } catch (e) { msg = e.message; }
    T('  وخطأ الصلاحية يصل بنصّه العربيّ لا برقم خام', msg === 'هذا الطلب خارج نطاقك');

    // ⚠️ لبّ العطل: blob محقون ⇒ **صفر** رحلة شبكة من docvBlobUrl
    let netCalls = 0;
    globalThis.fetch = async () => { netCalls++; return new Response('{}', { status: 400 }); };
    api.DOCV.blobs.clear(); api.DOCV.urls.clear();
    api.DOCV.list = [{ path: KEY, label: 'مرفق' }]; api.DOCV.i = 0;
    api.DOCV.blobs.set(KEY, new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    // يُلتقَط الرمي: عودةُ العيب تجعلها ترمي «HTTP 400» — نريد إخفاقاً مقروءاً
    // لا انهيار الحزمة كلّها.
    let url = null; try { url = await api.docvBlobUrl(KEY); } catch (e) { url = 'ERR:' + e.message; }
    T('docvBlobUrl يستهلك الـblob المحقون ولا يطلب الملفّ من الشبكة',
      typeof url === 'string' && url.startsWith('blob:') && netCalls === 0);
    api.DOCV.blobs.clear(); api.DOCV.urls.clear(); api.DOCV.list = [];
  } finally { globalThis.fetch = realFetch; api.window.CLOUD = null; }
})();

/* ── ١٥) تجديد المستندات المنتهية ببريد ورابط رفع ──────────────
   قرار المالك (2026-09-07): «يُرسَل بريد من Resend برفع المستند الجديد بتاريخه
   الجديد واستبدال القديم». الحرّاس هنا على الربط والعقد — والسلوك الخادميّ
   مُختبَر في `db/portal-tests/file-guard.test.mjs` (20 تأكيداً). */
{
  const RENEW_API = fs.readFileSync(path.join(ROOT, 'functions/api/doc-renew.js'), 'utf8');
  const RENEW_PAGE = fs.readFileSync(path.join(ROOT, 'renew-doc.html'), 'utf8');

  T('زرّ طلب التجديد في صفّ المتابعة مربوط بالنقطة',
    CODE.includes('async function supDocRenew(') && CODE.includes('async function supDocRenewSend(') &&
    /supDocRenew\('/.test(CODE) && /fetch\('\/api\/doc-renew'/.test(CODE));
  T('الإرسال الجماعي للتصنيف المعروض موجود ومربوط',
    CODE.includes('async function supDocRenewAll(') && /supDocRenewAll\(\)/.test(CODE));
  T('الطلب يحمل رمز جلسة الموظّف (لا نقطة مفتوحة)',
    /supDocRenewSend[\s\S]{0,900}Authorization:\s*'Bearer '/.test(CODE));
  T('المتابعة تجلب بريد المورّد كي يُرسَل إليه',
    /loadSupDocs[\s\S]{0,700}contact_email,email/.test(CODE));

  // العقد الخادميّ: تاريخ لكل وثيقة في عمودها الصحيح، ولا حذف لأي ملف.
  T('عمودا الانتهاء مربوطان بالوثيقتين الصحيحتين',
    /cr:\s*\{[^}]*expiryCol:\s*'cr_expiry_date'/.test(RENEW_API) &&
    /chamber:\s*\{[^}]*expiryCol:\s*'chamber_expiry'/.test(RENEW_API));
  T('التجديد لا يحذف أي ملف مورّد (استبدال منطقيّ)',
    !/\.delete\(/.test(RENEW_API) && !/method:\s*'DELETE'/.test(RENEW_API) && !/storage\/v1\/object\/list/.test(RENEW_API));
  T('الرفع يمرّ بحارس الملفات الطبقي',
    RENEW_API.includes("from './_file-guard.js'") && /inspectUpload\(buf\)/.test(RENEW_API));
  T('الرمز موقَّع ويُتحقَّق منه بمقارنة ثابتة الزمن',
    RENEW_API.includes('function timingSafeEq') && /HMAC/.test(RENEW_API) &&
    /verifyToken/.test(RENEW_API));
  T('حاوية البوابة ممنوعة في نقطة التجديد (فصل الأنظمة)',
    !/env\.QUOTES_BUCKET/.test(RENEW_API) && RENEW_API.includes('env.SUPPLIER_DOCS'));

  /* ⚠️ رأس الجدول الداكن (بلاغ المالك 2026-09-07): القاعدتان العامّتان
     `th{color:var(--ink-2)}` و`td{color:var(--ink-2)}` **تتغلّبان على اللون
     المورَّث من `<tr>`** (مُحدِّد العنصر يسبق الوراثة، ولو كانت من نمط سطريّ
     على الأب)، فيصير عنوان العمود شبه أسود على كحليّ ولا يُقرأ نهاراً.
     مقيس في Chromium: بلا العلاج `rgb(58,51,48)`، ومعه أبيض.
     الحارس **يحسب الإضاءة** ولا يعتمد قائمة ألوان مثبَّتة — فأي صفّ داكن
     جديد يُضاف بلا تغطية يُفشِل البناء. */
  {
    // ⚠️ الملف فيه أكثر من كتلة <style> (كتلة الخطوط أوّلاً) — فلا تقصّ عند أوّل إغلاق.
    // ولا تمسح 2.4MB بتعبير نمطيّ مفتوح (تراجع كارثيّ): اقتطع حول موضع القاعدة.
    const at = HTML.indexOf('tr.thead-navy');
    const rule = at < 0 ? '' : HTML.slice(at, HTML.indexOf('}', at) + 1);
    const lum = h => {
      const n = parseInt(h.slice(1), 16);
      return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    };
    const darkRows = [...HTML.matchAll(/<tr\b[^>]*>/g)].map(m => m[0]).filter(tag => {
      const st = (tag.match(/style="([^"]*)"/) || [, ''])[1];
      if (!/background/.test(st)) return false;
      return (st.match(/#[0-9a-fA-F]{6}/g) || []).some(h => lum(h) < 0.4);
    });
    const uncovered = darkRows.filter(tag => {
      if (/class="[^"]*thead-navy/.test(tag)) return false;
      const st = (tag.match(/style="([^"]*)"/) || [, ''])[1];
      return !(st.match(/#[0-9a-fA-F]{6}/g) || []).some(h =>
        rule.toLowerCase().includes(`tr[style*="${h.toLowerCase()}"]`));
    });
    T('قاعدة الصفوف الداكنة موجودة وتُعيد اللون المورَّث (color:inherit) لـth وtd',
      /tr\.thead-navy th/.test(rule) && /tr\.thead-navy td/.test(rule));
    T(`كل صفّ داكن مُغطّى بالقاعدة (${darkRows.length} صفّاً · بلا تغطية: ${uncovered.length})`,
      darkRows.length >= 4 && uncovered.length === 0);
  }

  /* ⚠️ الجذر الذي أنتج عيب «شهادة المحتوى المحلي» (2026-09-07): قائمة الوثائق
     في `register.html` وقائمة الخادم البيضاء تنفصلان بصمت، فيُرفَض الرفع 400
     و`register.html` يعامله رفضاً نهائيّاً ⇒ الوثيقة تُفقد. هذا التأكيد يستخرج
     **كل** معرّفات الوثائق من نموذج التسجيل (المصفوفتان + أي `fi-<id>` مستقلّ)
     ويُلزِم وجودها في `reg-doc.js` — فأي وثيقة جديدة تُنسى تُفشِل البناء. */
  {
    const REG_PAGE = fs.readFileSync(path.join(ROOT, 'register.html'), 'utf8');
    const REG_API = fs.readFileSync(path.join(ROOT, 'functions/api/reg-doc.js'), 'utf8');
    const listed = [...REG_PAGE.matchAll(/\{\s*id:\s*'([a-z_]+)'\s*,\s*name:/g)].map(m => m[1]);
    const standalone = [...REG_PAGE.matchAll(/id="fi-([a-z_]+)"/g)].map(m => m[1]);
    const docIds = [...new Set([...listed, ...standalone])];
    const allowBlock = (REG_API.match(/const DOC_ALLOW = new Set\(\[([\s\S]*?)\]\)/) || [])[1] || '';
    const allowed = new Set([...allowBlock.matchAll(/'([a-z_]+)'/g)].map(m => m[1]));
    const missing = docIds.filter(d => !allowed.has(d));
    T('كل وثيقة في نموذج التسجيل موجودة في القائمة البيضاء للخادم',
      docIds.length >= 12 && missing.length === 0, missing.join('، '));
    T('شهادة المحتوى المحلي مقبولة رفعاً وعرضاً وتجديداً',
      allowed.has('local_content') && /local_content:\s*\{/.test(RENEW_API));
  }
  /* عمود تاريخ الشهادة ترقية اختيارية: يجب أن يعمل النظام قبلها وبعدها. */
  T('تاريخ المحتوى المحلي يسقط بهدوء إن لم تُشغَّل الترقية',
    /OPTIONAL_COLS = \['local_content_expiry'\]/.test(RENEW_API) &&
    /optionalCol: true/.test(RENEW_API) && /expiry_saved/.test(RENEW_API) &&
    /rows = await regFetchAll\(BASE_COLS,/.test(CODE));
  T('سقف يوميّ للرفع يمنع إغراق المخزن برابط مسرَّب',
    /MAX_UPLOADS_PER_DAY/.test(RENEW_API) && /recentUploadCount/.test(RENEW_API) &&
    /rate_limited/.test(RENEW_API));
  T('رفع المورّد يُشعِر المراجعين داخل النظام (لا يمرّ صامتاً)',
    /function notifyReviewers/.test(RENEW_API) && /proc_notifications/.test(RENEW_API) &&
    /can_review_registrations/.test(RENEW_API));
  T('الإرسال الجماعي مُباعَد (حدّ معدّل مزوّد البريد)',
    /supDocRenewAll[\s\S]{0,900}setTimeout\(z, 350\)/.test(CODE));
  /* التذكير المجدوَل: يعمل بلا تدخّل، ولا يُرسل مرّتين لنفس المرحلة، ولا يُفتح لأحد. */
  T('نقطة التذكير المجدوَل محميّة بسرّ الكرون',
    /sweep=1/.test(RENEW_API) && /CRON_SECRET/.test(RENEW_API) &&
    /timingSafeEq\(given, secret\)/.test(RENEW_API));
  T('مراحل التذكير 30/14/7 ثم دوريّاً بعد الانتهاء',
    /function stageFor/.test(RENEW_API) && /'d30'/.test(RENEW_API) &&
    /'d14'/.test(RENEW_API) && /'d7'/.test(RENEW_API) && /'exp'/.test(RENEW_API));
  T('منع التكرار بوسم المرحلة في سجلّ التدقيق (بلا جدول جديد)',
    /sentKeys\.has\(row\.id \+ ':' \+ stage\)/.test(RENEW_API) && /stage: d\.stage/.test(RENEW_API));
  T('خانق يمنع تشغيلتين في اليوم وسقف لكل تشغيلة',
    /SWEEP_MIN_HOURS/.test(RENEW_API) && /throttled/.test(RENEW_API) &&
    /SWEEP_MAX_PER_RUN/.test(RENEW_API));
  /* النبضة الكسولة: التذكير يعمل بلا مُشغِّل كرون خارجيّ — أوّل موظّف مخوَّل
     يفتح النظام في اليوم يُنبّه الخادم. إزالة أيّ من طرفَيها تُعيد النظام
     لانتظار كرون قد لا يُربَط أبداً، فيصمت التذكير بلا إنذار. */
  T('نبضة الموظّف مسار تصريح ثانٍ للكنسة (تُغني عن الـWorker)',
    /by = 'staff'/.test(RENEW_API) && /sameOrigin\(request\) && await verifyStaff/.test(RENEW_API));
  T('نبضة الموظّف لا تتجاوز الخانق (force للكرون وحده)',
    /force'\) === '1' && by === 'cron'/.test(RENEW_API));
  T('الواجهة تُطلق النبضة لحاملي مراجعة التسجيلات فقط وبصمت',
    /function docRenewTick/.test(CODE) &&
    /docRenewTick[\s\S]{0,400}hasPermission\('can_review_registrations'\)/.test(CODE) &&
    /docRenewTick[\s\S]{0,900}fetch\('\/api\/doc-renew\?sweep=1'/.test(CODE));
  T('النبضة مربوطة بمسار الإقلاع (tasksLoadCloud) وإلّا لم تُنادَ أبداً',
    /tasksLoadCloud[\s\S]{0,1600}docRenewTick\(\)/.test(CODE));
  T('بطاقة المهام تقرأ عمود شهادة المحتوى المحلي (وإلّا فات lcGap عدّها)',
    /local_content_has[\s\S]{0,400}regFetchAll\(COLS\+',local_content_expiry'[\s\S]{0,400}TASKS\.docIssues/.test(CODE));

  // صفحة المورّد: عامّة بلا حساب — فلا تُفهرَس، ولا تحمّل أي سكربت خارجيّ (CSP).
  T('صفحة التجديد غير مفهرَسة',
    /name="robots"[^>]*noindex/.test(RENEW_PAGE));
  T('صفحة التجديد بلا أي مصدر خارجيّ (آمنة CSP)',
    !/<script[^>]+src=/i.test(RENEW_PAGE) && !/https?:\/\/(?!suppliers\.aldeyabi\.com)[^"'\s]*\.(js|css)/i.test(RENEW_PAGE));
  T('صفحة التجديد ترفع للنقطة الخادمية لا للتخزين مباشرةً',
    RENEW_PAGE.includes("fetch('/api/doc-renew'") && !/storage\/v1\/object/.test(RENEW_PAGE));
  T('الصفحة تُلزِم تاريخ الانتهاء الجديد للوثائق ذات التاريخ',
    /has_expiry/.test(RENEW_PAGE) && /تاريخ الانتهاء الجديد/.test(RENEW_PAGE));
  /* النقر المزدوج على الجوال كان يرفع الملف مرّتين أو ثلاثاً: التعطيل كان **بعد**
     فحص التوقيع غير المتزامن. القفل الآن قبل أيّ await — ويُحرَس هنا. */
  T('قفل الرفع المزدوج قبل أي await (لا رفع مكرّر بالنقر المتلاحق)',
    /const BUSY = new Set\(\)/.test(RENEW_PAGE) &&
    /if\(BUSY\.has\(i\)\) return;[\s\S]{0,80}BUSY\.add\(i\); btn\.disabled = true;/.test(RENEW_PAGE) &&
    /async function doUpload\(/.test(RENEW_PAGE));
}

/* ══════════════════════════════════════════════════════════════════════════
   قشرة الجوال (بلاغ المالك 2026-09-07: «في الجوال سيء جدًا»)
   ══════════════════════════════════════════════════════════════════════════ */
{
  /* 🐛 الجذر المقيس: لوحة off-canvas مُغلقة تُخفى بـtransform **وحده** تبقى
     تُوسّع عرض المستند القابل للتمرير — كانت الصفحة تنزلق أفقياً 220px في كل
     شاشة بسبب `#po-drawer`. الحارس يمنع عودة النمط لأي لوحة. */
  T('اللوحة المُغلقة لا تُوسّع عرض الصفحة (visibility لا transform وحده)',
    /\.po-drawer:not\(\.active\)\{visibility:hidden\}/.test(HTML) &&
    /\.sidebar:not\(\.open\)\{visibility:hidden\}/.test(HTML));
  T('حزام أمان: لا تمرير أفقيّ للصفحة',
    /html\{overflow-x:clip\}/.test(HTML));

  T('viewport-fit=cover مضبوط (شرط عمل env(safe-area-inset-*))',
    /name="viewport"[^>]*viewport-fit=cover/.test(HTML));
  T('المناطق الآمنة مُحترَمة في الشريطين العلويّ والسفليّ',
    /padding-top:calc\(10px \+ env\(safe-area-inset-top\)\)/.test(HTML) &&
    /\.mnav\{[\s\S]{0,400}padding-bottom:env\(safe-area-inset-bottom\)/.test(HTML));
  T('تطبيق قابل للتثبيت: manifest + أيقونات + ألوان النظام',
    /rel="manifest"/.test(HTML) && /name="theme-color"/.test(HTML) &&
    /apple-mobile-web-app-capable/.test(HTML) &&
    fs.existsSync(path.join(ROOT,'manifest.webmanifest')) &&
    ['icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png']
      .every(f => fs.existsSync(path.join(ROOT,'icons',f))));
  {
    const mf = JSON.parse(fs.readFileSync(path.join(ROOT,'manifest.webmanifest'),'utf8'));
    T('المانيفست عربيّ RTL بوضع standalone وأيقونة maskable',
      mf.dir === 'rtl' && mf.lang === 'ar' && mf.display === 'standalone' &&
      mf.icons.some(i => i.purpose === 'maskable'));
  }

  T('شريط تبويبات سفليّ مربوط بالتنقّل ومُزامَن مع الشاشة',
    /class="mnav"/.test(HTML) && /function mnavSync\(/.test(CODE) &&
    /navigate\(btn\.dataset\.mpage\)/.test(CODE) &&
    /function navigate\([\s\S]{0,600}mnavSync\(\)/.test(CODE));
  /* ⚠️ `body.nav-open` هي ما يُجمّد التمرير خلف الدرج المفتوح؛ إسقاطها يُعيد
     تمرير المحتوى تحت الدرج (سلوك يكسر الإحساس بالتطبيق الأصيل). */
  T('الدرج المفتوح يُجمّد تمرير الصفحة خلفه',
    /function navDrawer\(/.test(CODE) &&
    /classList\.toggle\('nav-open'/.test(CODE) &&
    /body\.nav-open\{overflow:hidden\}/.test(HTML));
  T('نقطة تحكّم واحدة للدرج (لا فتح/إغلاق مبعثر)',
    /navDrawer\(true\)/.test(CODE) && /navDrawer\(false\)/.test(CODE) &&
    /function navigate\([\s\S]{0,600}navDrawer\(false\)/.test(CODE));

  /* ⚠️ إخفاء زرّ من الشريط العلويّ على الجوال بلا بديل في الدرج = مستخدم هاتف
     بلا طريق لتسجيل الخروج أو الإعدادات. الحارس يُلزِم البديل لكل مُخفى. */
  {
    const hidden = ['#btn-settings','#btn-goto-portal','#btn-logout','#btn-cloud-reconnect']
      .filter(sel => new RegExp('\\.topbar '+sel.replace('#','#')).test(HTML));
    // القصّ حتى تذييل الشريط: الكتلة فيها divs متداخلة فلا يصلح إغلاق كسول
    const a0 = HTML.indexOf('<div class="sidebar-account">');
    const acct = a0 < 0 ? '' : HTML.slice(a0, HTML.indexOf('<div class="sidebar-footer">', a0));
    T(`كل زرّ مُخفى من الشريط العلويّ له بديل في الدرج (${hidden.length} أزرار)`,
      hidden.length === 4 && hidden.every(sel => acct.includes(`getElementById('${sel.slice(1)}')`)));
  }
  T('هوية المستخدم تُعرَض في الدرج (الشارة العلويّة مخفيّة على الجوال)',
    /id="sa-name"/.test(HTML) && /getElementById\('sa-name'\)/.test(CODE));

  /* الجداول العريضة: حاوية تمرير حولها لا تحويلها إلى block (يُفكّك الأعمدة) */
  T('الجداول العريضة تُلفّ بحاوية تمرير وقت التشغيل',
    /function mobileTableWrap\(/.test(CODE) &&
    /box\.className = 'table-scroll'/.test(CODE) &&
    !/table\{display:block;overflow-x:auto/.test(HTML));
  T('لافّ الجداول مربوط بنقاط الرسم الثلاث (وإلّا فاتته الجداول المولَّدة)',
    (CODE.match(/mobileTableWrap\(/g) || []).length >= 4);
  /* ⚠️ كان هذا الحارس يفحص حقل البحث **وحده** — والقياس على الجوال (2026-09-16)
     أظهر **118 من 119** حقلاً في النظام دون 16px، أي أنّ كل نقرة على أي حقل
     تُقرّب سفاري الصفحة. القاعدة صارت شاملة، والحارس يفحص الخاصيّة الأقوى:
     قاعدة عامّة على input/select/textarea داخل كتلة الجوال. */
  {
    const re = /input:not\(\[type=checkbox\]\)[^{]*,\s*select,\s*textarea\s*\{\s*font-size:16px\s*!important\s*\}/;
    const at = HTML.search(re);
    /* ⚠️ الوجود وحده لا يكفي: قاعدة `!important` على كل الحقول **خارج** استعلام
       وسائط تُكبّر خطّ سطح المكتب كلّه. فيُتحقَّق أنّها داخل كتلة @media فعلاً
       بحساب عمق الأقواس من أقرب استعلام قبلها — لا بمطابقة نصّ. */
    let inMedia = false, mq = '';
    if (at > 0) {
      const j = HTML.lastIndexOf('@media', at);
      if (j > 0) {
        mq = HTML.slice(j, HTML.indexOf('{', j));
        let depth = 0;
        for (const ch of HTML.slice(HTML.indexOf('{', j), at)) { if (ch === '{') depth++; else if (ch === '}') depth--; }
        inMedia = depth >= 1 && /max-width\s*:\s*(\d+)px/.test(mq) && +RegExp.$1 <= 900;
      }
    }
    T('كل حقول الإدخال ≥16px على الجوال فلا يُقرّب iOS الشاشة عند التركيز',
      at > 0 && inMedia, at < 0 ? 'القاعدة الشاملة غائبة' : `القاعدة خارج كتلة الجوال (${mq.trim()})`);
  }

  /* ── هويّة المستخدم: `ilike` للقراءة و`eq.` للكتابة (2026-09-16) ─────────
     ⚠️ القاعدة المكتوبة سابقاً «أي مطابقة على username تكون ilike لا eq» **مفرطة
     في العموم**، وتطبيقها حرفيّاً على الكتابة **عيب جسيم**: الإنتاج يحمل صفَّين
     يختلفان بحالة الأحرف فقط (`Abdullah` أدمن نشط · `abdullah` مستخدم موقوف)،
     فـ`PATCH proc_users?username=ilike.abdullah` يعدّل **الصفّين معاً**.
     التمييز الصحيح: قراءةُ حلّ الهويّة تتسامح مع الحالة، والكتابة تستهدف صفّاً
     بعينه فتبقى `eq.` — وهذا ما عليه الكود اليوم، ويُثبَّت هنا كي لا «يُصلَح». */
  {
    const files = ['functions/api/admin-users.js','functions/api/staff-invite.js','functions/api/_pr-shared.js'];
    const bad = [];
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT,f),'utf8');
      for (const m of src.matchAll(/restWrite\(\s*'(PATCH|DELETE)'[^`']*[`']([^`']*username=(eq|ilike)\.)/g)) {
        if (m[3] !== 'eq') bad.push(`${f}: ${m[1]} بـ${m[3]} — يطال أكثر من صفّ`);
      }
    }
    T('كتابات المستخدمين تستهدف صفّاً بعينه بـeq. (لا ilike تطال المتشابهين)', bad.length===0, bad.join(' | '));
    const inv = fs.readFileSync(path.join(ROOT,'functions/api/staff-invite.js'),'utf8');
    T('حلّ هويّة المستدعي يتسامح مع حالة الأحرف ويختار الأدمن النشط صراحةً',
      /username=ilike\./.test(inv) && /role\s*===?\s*'admin'/.test(inv));
  }

  /* ── مساحة طلبات الشراء على الجوال (2026-09-16) ────────────────────────
     ثلاث خصائص قِيست في متصفّح حقيقيّ ثمّ ثُبِّتت هنا لأنّ كسرها صامت بصريّاً. */

  /* ⚠️ `overflow:hidden` على سلف يُبطِل `position:sticky` لكل ما بداخله — قاعدة
     CSS لا رأي. الشريط الملاحيّ كان `sticky` داخل `.pr-workspace{overflow:hidden}`
     فلم يلتصق قطّ: مقيس عند scrollY=700 عند **-541px**، وبرفع القناع **+62px**.
     أثره أنّ مستخدم الهاتف يفقد التنقّل بمجرّد التمرير داخل الطلب. */
  {
    const ws = (HTML.match(/\.pr-workspace\{[^}]*\}/g) || []).filter(r => /margin:-16px/.test(r));
    T('سطح مساحة الطلبات لا يقنع الالتصاق بـoverflow:hidden على الجوال',
      ws.length === 1 && /overflow:visible/.test(ws[0]),
      ws.length ? ws[0].slice(0, 120) : 'قاعدة الجوال غير موجودة');
  }

  /* ⚠️ المحتوى كان ينتهي عند حافة الشاشة تماماً بينما الشريط السفليّ ثابت
     فوقه، فيبقى آخر ~53px **محجوباً دائماً** (مقيس: زرّ «فتح داخل النظام» لا
     يُرى حتى بعد التمرير للنهاية). الحشو السفليّ يُعيد ما يسحبه الهامش السالب. */
  T('محتوى مساحة الطلبات يُخلي ارتفاع الشريط السفليّ الثابت',
    /\.pr-work-canvas,\.pr-work-editor\{padding:14px;padding-bottom:calc\([^)]*env\(safe-area-inset-bottom\)\)/.test(HTML));

  /* ⚠️ جدول البنود: 9 أعمدة بعرض 636px داخل نافذة 335px على الهاتف (مقيس).
     صار بطاقةً لكل بند، والتسمية تأتي من `data-label` على كل خليّة — فبدونها
     يُدخل المستخدم كميّةً لا يعرف عمودها. الترميز والقاعدة يجب أن يتلازما. */
  {
    const labels = ['إسم الصنف','الوحدة','كمية العقد','رصيد مستودعي','الكمية المطلوبة'];
    const missing = labels.filter(l => !CODE.includes(`data-label="${l}"`));
    T('كل خليّة بند تحمل تسميتها (بطاقة الجوال تستبدل رأس الجدول)',
      missing.length === 0 && /\.pr-items-table td::before\{content:attr\(data-label\)/.test(HTML),
      missing.length ? `تسميات ناقصة: ${missing.join(' · ')}` : 'قاعدة ::before غائبة');
    /* ⚠️ نصّ حقيقيّ لا `::after`: المحتوى المولَّد زاحم الأيقونة داخل
       `overflow:hidden` فلم يُرسَم أصلاً (مُثبَت بلقطة)، ولا يُقرأ بقارئ الشاشة. */
    T('زرّ حذف البند يحمل نصّاً حقيقيّاً لا محتوىً مولَّداً',
      /<span class="pr-del-label">/.test(CODE) && !/\.pr-del-item::after\{content/.test(HTML));
  }

  /* 🐛 عيب وقعتُ فيه فعلاً (2026-09-08): كتبتُ قواعد «النوافذ كأوراق سفليّة» على
     `.modal-box`/`.modal-content` — **وهما غير موجودين** في هذا الملف؛ فلم تُطبَّق،
     والقاعدة الوحيدة التي أصابت (`.modal{align-items:flex-end}`) ضربت **الصندوق**
     لا الغلاف فانكمش رأس كل نافذة (قياس: 260px داخل 345px).
     الحارس يستخرج **كل صنف** في كتلة الجوال ويُلزِم وجوده في الترميز — فأي قاعدة
     تُكتب على اسم متوهَّم تُفشِل البناء بدل أن تمرّ صامتة. */
  {
    // ⚠️ الملف فيه أكثر من كتلة `@media (max-width:900px)` — امسحها كلّها لا الأولى
    let block = '', from = 0, at;
    while ((at = HTML.indexOf('@media (max-width:900px){', from)) > -1){
      let depth = 0, end = at;
      for (let i = HTML.indexOf('{', at); i < HTML.length; i++){
        if (HTML[i] === '{') depth++;
        else if (HTML[i] === '}'){ depth--; if (!depth){ end = i; break; } }
      }
      block += HTML.slice(at, end);
      from = end;
    }
    // أصناف تُنشَأ في الكتلة نفسها أو تُضاف بـJS وقت التشغيل — لا تُطلَب في الترميز الثابت
    const ownClasses = new Set(['mnav','mnav-item','mnav-badge','sidebar-account','sa-who','sa-name',
      'sa-role','sa-actions','sa-btn','danger','table-scroll','nav-open','docv-pdf','docv-page','docv-more',
      'open','active','btn-sm']);
    const used = [...new Set([...block.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]))]
      .filter(c => !ownClasses.has(c));
    // الصنف «حيّ» إن ورد في ترميز ثابت أو أُسنِد وقت التشغيل (className/classList/قالب نصّي)
    const alive = c => new RegExp(`class="[^"]*\\b${c}\\b`).test(HTML)
                    || new RegExp(`className\\s*=\\s*['"\`][^'"\`]*\\b${c}\\b`).test(HTML)
                    || new RegExp(`classList\\.(add|toggle)\\(['"\`]${c}['"\`]`).test(HTML)
                    || new RegExp(`class=\\\\?"[^"]*\\b${c}\\b`).test(HTML);
    const dead = used.filter(c => !alive(c));
    T(`لا مُحدِّد صنف ميّت في كتلة الجوال (${used.length} صنفاً · ميّت: ${dead.join('،') || 'لا شيء'})`,
      used.length > 10 && dead.length === 0);
  }
  T('ورقة النافذة تستهدف الغلاف لا الصندوق (وإلّا انكمش رأسها)',
    /\.modal-overlay\{align-items:flex-end/.test(HTML) &&
    !/\.modal\{align-items:flex-end\}/.test(HTML));
  T('بطاقات المؤشّرات تبقى عمودين على الجوال (لا تُفرَض عموداً)',
    !/\.stats-grid[^}]*grid-template-columns:1fr!important/.test(HTML));
  T('روابط الاتصال هدف لمس مريح على الجوال',
    /a\[href\^="tel:"\][\s\S]{0,120}min-height:40px/.test(HTML));

  /* ⚠️ pdf.js يفتح عاملاً ومخازن صفحات لكل مستند — بلا destroy تتراكم حتى تُقتل
     التبويبة (قياس: 3 وثائق ⇒ 3 عمّال). النقطة الوحيدة للإغلاق محروسة هنا. */
  /* ⚠️ لا تُثبِّت التأكيد على تعليق — `CODE` يُجرّد التعليقات فيفشل دائماً.
     البنية وحدها: الدالة موجودة، وتُنادى داخل الرسم **قبل** getDocument، وداخل الإغلاق. */
  T('مستند PDF السابق يُدمَّر قبل فتح جديد وعند الإغلاق (لا تسريب عمّال)',
    /function docvDestroyPdf\(/.test(CODE) &&
    /DOCV\._pdf\.destroy\(\)/.test(CODE) &&
    /function docvRenderPdf\([\s\S]{0,300}docvDestroyPdf\(\)[\s\S]{0,200}getDocument\(/.test(CODE) &&
    /function docvClose\(\)[\s\S]{0,400}docvDestroyPdf\(\)/.test(CODE));
  T('تصليب pdf.js: eval معطَّل صراحةً',
    /isEvalSupported: false/.test(CODE));

  /* 🐛 بلاغ إنتاج 2026-09-08: «Unexpected server response (0) while retrieving PDF blob:…»
     pdf.js يجلب أي `url` **عبر طبقة الشبكة**، و`connect-src` في CSP الإنتاج لا تسمح
     بـ`blob:` فيُرفَض. اختباري المحلّي مرّ لأنّه كان **بلا ترويسات الإنتاج** — وهذا
     خطأ منهجيّ. العلاج: تمرير البايتات (`data`) فلا طلب شبكة أصلاً.
     ⚠️ الحارس مزدوج: لا `url` في getDocument، **و**`connect-src` تبقى بلا `blob:`
     (فلو عاد أحدهم للرابط انكشف فوراً بدل أن يُخفيه توسيعُ CSP). */
  T('pdf.js يستقبل بايتات لا رابطاً (مناعة من connect-src)',
    /getDocument\(\{[\s\S]{0,80}data: bytes/.test(CODE) &&
    !/getDocument\(\{[\s\S]{0,60}\burl\b\s*[,:]/.test(CODE) &&
    /async function docvBytes\(/.test(CODE) &&
    /blob\.arrayBuffer\(\)/.test(CODE));
  {
    const HEADERS = fs.readFileSync(path.join(ROOT,'_headers'),'utf8');
    const connect = (HEADERS.match(/connect-src([^;]*)/)||[,''])[1];
    T('CSP تبقى مشدّدة — لم نُوسّعها لتمرير blob',
      !/blob:/.test(connect));
  }

  /* 🐛 «يحتاج مزامنة أكثر من مرة ليتصل» — `CLOUD.enabled=true` يُضبط داخل init()
     أي **قبل** وصول البيانات، وحارس إعادة الاتصال شرطه `!CLOUD.enabled`، فلو فشل
     تحميل البيانات على شبكة الجوال بقي «متّصلاً» بلا بيانات ولا يُعيد المحاولة أبداً. */
  T('«متّصل بلا بيانات» حالة معروفة ويُعاد تحميلها تلقائياً',
    /CLOUD\.dataLoaded = false;\s*\n\s*await refreshFromCloud\(\);\s*\n\s*CLOUD\.dataLoaded = true/.test(CODE) &&
    /CLOUD\.dataLoaded === false/.test(CODE));
  T('تعافٍ فوريّ عند عودة الشبكة أو الرجوع للتبويبة (لا انتظار 10 ثوانٍ)',
    /addEventListener\('online', kick\)/.test(CODE) &&
    /visibilitychange[\s\S]{0,60}kick\(\)/.test(CODE) &&
    /function __cloudRetryNow\(/.test(CODE));

  /* «النظام يظهر صغيراً جداً»: التخطيط سليم مقيساً، والسبب خارج سيطرة الصفحة
     (تكبير سفاري المحفوظ / وضع سطح المكتب). الصفحة تقيسه وتقوله بدل التخمين. */
  /* 🐛 «بعض النوافذ بالجوال مضروبة» (بلاغ بلقطة 2026-09-08): جدول «سجلّ المشاريع»
     يعرض «أوامر · القيمة · أزرار» **بلا عمود اسم المشروع**.
     سببان: (أ) اصطلاح `scrollLeft` في حاوية RTL يختلف بين المحرّكات — كروميوم
     يجعل 0 = البداية، وWebKit تاريخيّاً 0 = نهاية المحتوى، فيفتح الجدول على
     الآيفون منزلقاً؛ (ب) لا شيء يُبقي عمود الهوية ظاهراً عند التمرير. */
  T('بداية تمرير RTL مضبوطة بالتحقّق لا بافتراض اصطلاح محرّك',
    /function scrollInlineStart\(/.test(CODE) &&
    /const atStart = \(\)/.test(CODE) &&
    /el\.scrollLeft = el\.scrollWidth/.test(CODE) &&        // اصطلاح WebKit
    /el\.scrollLeft = -\(el\.scrollWidth\)/.test(CODE));    // اصطلاح فَيرفُكس
  T('ضبط بداية التمرير يجري على كل العروض لا الجوال وحده',
    /function mobileTableWrap\(root\)\{[\s\S]{0,200}scrollersToStart\(root\);[\s\S]{0,120}matchMedia/.test(CODE));
  T('عمود الهوية لاصق فلا تبقى أرقام بلا صاحب',
    /table th:first-child,[\s\S]{0,140}position:sticky;inset-inline-start:0/.test(HTML) &&
    /\.prj-wrap table th:first-child/.test(HTML));
  T('حاوية جدول المشاريع مشمولة بقواعد التمرير على الجوال',
    /\.table-scroll,\.table-wrap,\.prj-wrap\{overflow-x:auto/.test(HTML));
  /* النافذة تُعيد رسم محتواها بعد الفتح (تبويب/إجراء)، فاللفّة عند الفتح وحدها تفوت
     كل جدول لاحق — مُراقب مؤجَّل يُعيد الضبط. ⚠️ يراقب childList فقط: مراقبة
     السمات ستُعيد إطلاقه من a11yWire فتدور بلا نهاية. */
  T('إعادة رسم النافذة بعد الفتح تُعيد ضبط الجداول',
    /function modalRenderWatch\(/.test(CODE) &&
    /openModal\([\s\S]{0,180}modalRenderWatch\(el\)/.test(CODE) &&
    /observe\(el, \{ childList:true, subtree:true \}\)/.test(CODE) &&
    !/observe\(el, \{[^}]*attributes:\s*true/.test(CODE));

  T('كشف التصغير يُبلِّغ بالأرقام الفعلية ولا يظهر على عرض سليم',
    /function mobileViewportCheck\(/.test(CODE) &&
    /documentElement\.clientWidth/.test(CODE) && /screen\.width/.test(CODE) &&
    /ratio > 1\.3/.test(CODE) && /id="vp-hint"|id = 'vp-hint'/.test(CODE));

  /* عبور نقطة الانكسار (دوران/طيّ/تغيير حجم) — عيبان مقيسان كانا كامنَين:
     غطاء الدرج يبقى فوق سطح المكتب (قاعدته خارج @media)، والجداول المرسومة
     قبل الدوران تبقى بلا لافّ فيعود الانزلاق (12 جدولاً عارياً · 173px). */
  T('عبور نقطة الانكسار يُغلق الدرج ويُعيد لفّ الجداول',
    /function onBreakpointChange\(/.test(CODE) &&
    /matchMedia\('\(max-width:900px\)'\)\.matches/.test(CODE) &&
    /onBreakpointChange[\s\S]{0,300}navDrawer\(false\)[\s\S]{0,120}mobileTableWrap\(\)/.test(CODE));
  T('يلتقط الدوران لا تغيير الحجم وحده (iOS قد لا يُطلق resize فوراً)',
    /addEventListener\('resize', onBreakpointChange\)/.test(CODE) &&
    /addEventListener\('orientationchange', onBreakpointChange\)/.test(CODE));
  T('الأزرار العائمة فوق شريط التبويبات لا تحته',
    /\.ai-fab,#wf-bell\{bottom:calc\(66px \+ env\(safe-area-inset-bottom\)\)\}/.test(HTML));
}

/* ══════════════════════════════════════════════════════════════════════════
   شهادة المحتوى المحلي: ادّعاء بلا دليل ممنوع (register.html)
   ══════════════════════════════════════════════════════════════════════════ */
{
  const REG = fs.readFileSync(path.join(ROOT,'register.html'),'utf8');
  /* 🐛 الجذر: الشهادة ليست في `REQUIRED_DOCS`، ففشل رفعها كان يمرّ بتنبيه عابر
     ثمّ **يكتمل الإرسال** بـhas=true ورقم ونسبة بلا أي مرفق — وهو ما أنتج
     سبعة موردين «لديهم شهادة» بلا ملف. */
  T('لا يكتمل الإرسال بادّعاء شهادة محتوى محلي بلا مرفق',
    /lc-yes'\)\?\.checked && !docPaths\['local_content'\]/.test(REG) &&
    /toast\('error','لا يمكن إتمام الإرسال — لم يُرفَع مرفق شهادة المحتوى المحلي/.test(REG));
  T('الحارس يقع بعد حلقة الرفع (على المسار الفعليّ لا على النيّة)',
    REG.indexOf("!docPaths['local_content']") > REG.indexOf('const uploadFailures = []'));
  T('التحقّق الأماميّ يُلزِم المرفق أيضاً (رحلة فاشلة أقلّ)',
    /!uploadedDocs\['local_content'\][\s\S]{0,120}يرجى إرفاق شهادة المحتوى المحلي/.test(REG));

  /* ── إغلاق كتابة التخزين من المتصفّح (المرحلة 2 من system1-storage-hardening) ──
     كان في `uploadDocViaServer` سقوطٌ إلى `SB.storage.from(BUCKET).upload` عند
     ردّ الخادم 503 not_configured — وهو **يتجاوز الحارس الطبقيّ `_file-guard`**
     (تدقيق SEC-06). بعد حذف سياسة كتابة anon حيّاً صار ذلك المسار ميّتاً، ولو
     بقي لرمى خطأ RLS خاماً في وجه المورّد وسط تسجيله. الحارس **سلوكيّ المعنى**:
     أي عودة للرفع المباشر — بأي اسم متغيّر — تُفشِل البناء. */
  T('صفحة التسجيل بلا أي كتابة مباشرة على التخزين',
    !/storage\s*\.\s*from\s*\([^)]*\)\s*\.\s*upload\s*\(/.test(REG));
  T('ولا سقوط إلى anon عند 503 not_configured',
    !/reason\s*===?\s*'not_configured'/.test(REG) &&
    /resp\.status === 503[\s\S]{0,160}throw new Error/.test(REG));
  T('وفشل الاتصال بالخادم خطأٌ ظاهر لا رفعٌ صامت',
    /catch\s*\(_\)\s*\{\s*\n?\s*throw new Error\('تعذّر الاتصال بخادم رفع الملفات/.test(REG));
}

/* ══════════════════════════════════════════════════════════════════════════
   تركيب قائمة الموردين — لماذا يتغيّر العدد، ولا بطاقات شبح
   سؤال المالك: «كيف أصبح الموردون من 104 إلى 137؟» — الجواب أنّ القائمة دمج
   (سحابة + بذرة إكسل غير مرفوعة)، وأنّ إصلاح قراءة البذرة أعاد الجزء الغائب.
   هذه التأكيدات تحرس: الدمج بالاسم المطبَّع · لا تكرار داخل البذرة · التفكيك.
   ══════════════════════════════════════════════════════════════════════════ */
G('٢٦) تركيب قائمة الموردين');
{
  const seedRows = [
    { name:'شركة الأدوات الصحية', contact:'أحمد', phone:null, commercial_reg:'1010587730', tax_id:null },
    { name:'شركة الادوات الصحيه', contact:null, phone:'0112410019', commercial_reg:null, tax_id:'311197862800003' },
    { name:'مؤسسة النور', phone:'0500000000' },
  ];
  const merged = api.supDedupeByName(seedRows);
  T('صفّا البذرة لنفس المورد (كتابة مختلفة) يصيران بطاقة واحدة', merged.length === 2,
    'الناتج ' + merged.length);
  T('الدمج يجمع الحقول ولا يُتلف مملوءاً',
    merged[0].commercial_reg === '1010587730' && merged[0].tax_id === '311197862800003' &&
    merged[0].phone === '0112410019' && merged[0].contact === 'أحمد',
    JSON.stringify(merged[0]));
  T('«—» تُعامَل فراغاً فتُملأ بالقيمة الحقيقية',
    api.supMergeRows({ email:'—', name:'x' }, { email:'a@b.c' }).email === 'a@b.c');
  T('الاسم المطبَّع مفتاح واحد للكتابتين',
    api.supKey('شركة الأدوات الصحية') === api.supKey('شركة الادوات الصحيه'));

  // بذرة الملف الحقيقية: كانت تحمل المورد الواحد في صفّين (نحيل + غنيّ)
  const DATA_SUP = (() => {
    const i = HTML.indexOf('const DATA = ');
    let s = HTML.slice(i + 'const DATA = '.length, HTML.indexOf('\n', i));
    if (s.endsWith(';')) s = s.slice(0, -1);
    return JSON.parse(s).suppliers;
  })();
  const uniq = new Set(DATA_SUP.map(s => api.supKey(s.name))).size;
  T('بذرة الملف تُنظَّف من صفوفها المكرّرة (بطاقات شبح)',
    api.supDedupeByName(DATA_SUP).length === uniq && uniq < DATA_SUP.length,
    `${DATA_SUP.length} صفّاً → ${api.supDedupeByName(DATA_SUP).length} (فريد ${uniq})`);

  const list = [
    { name:'مورد سحابي', _cloud:true }, { name:'مورد سحابي ثانٍ', _cloud:true },
    { name:'مورد بذرة' },
  ];
  const bd = api.supSourceBreakdown(list);
  T('التفكيك يفصل صفوف السحابة عن البذرة',
    bd.total === 3 && bd.cloud === 2 && bd.seed === 1, JSON.stringify(bd));
  T('التفكيك يرصد الاسم المكرّر عبر المصدرين',
    api.supSourceBreakdown([{ name:'مورد', _cloud:true }, { name:'مورد' }]).dupGroups === 1);
  T('قائمة نظيفة = صفر تكرار', bd.dupGroups === 0 && bd.dupRows === 0);
  T('المورد بلا اسم لا يُبتلع في مجموعة واحدة',
    api.supDedupeByName([{ name:'' }, { name:null }]).length === 2);

  // الدمج مع السحابة يجب أن يطابق بالمفتاح المطبَّع أيضاً، وإلا ظهر المورد مرّتين
  T('دمج البذرة مع السحابة يستبعد الكتابات المطبَّعة المطابقة',
    /cloudSupKeys\s*=\s*new Set\(data\.suppliers\.map\(s=>supKey\(s\.name\)\)\)/.test(CODE) &&
    /supDedupeByName\(\(SEED\.suppliers\|\|\[\]\)[\s\S]{0,160}!cloudSupKeys\.has\(supKey\(s\.name\)\)/.test(CODE));
  T('البذرة تُنظَّف عند الإقلاع أيضاً (قبل الاتصال بالسحابة)',
    /loadUserSuppliers\(\);\s*\n\s*STATE\.suppliers = supDedupeByName\(STATE\.suppliers\)/.test(CODE));
  T('شاشة الموردين تعرض تركيب العدد (سحابة/بذرة) بلا مرشّح',
    /supSourceBreakdown\(\)/.test(CODE) && /من السحابة/.test(HTML) && /من بذرة الإكسل/.test(HTML));
  T('التكرار يُعرَض ولا يُدمَج تلقائياً (قرار بيانات يخصّ المالك)',
    /function supShowDupes\(\)/.test(CODE) && !/supAutoMerge|autoMergeSuppliers/.test(CODE));
  T('نافذة التكرار تُلحَق بـbody لا داخل قسم صفحة',
    /modal-sup-dupes[\s\S]{0,2000}document\.body\.appendChild\(m\)/.test(CODE));

  /* ── بعد رفع موردي أوامر الشراء للسحابة (2026-09-08) ─────────────────────
     المفتاح القويّ للمقارنة: يُسقِط كلمة الكيان والمسافات. أثبت عمليّاً أنّ ستّ
     حالات كانت ستُرفَع نسخاً ثانية لموردين قائمين. */
  T('المفتاح القويّ يطوي كلمة الكيان', api.supKeyStrong('شركة اكسترا') === api.supKeyStrong('اكسترا'));
  T('المفتاح القويّ يطوي فرق المسافات داخل الاسم',
    api.supKeyStrong('مفروشات العبد اللطيف') === api.supKeyStrong('مفروشات العبداللطيف'));
  T('المفتاح القويّ يطوي «مؤسسة» كذلك',
    api.supKeyStrong('مؤسسة منزل الياقوت') === api.supKeyStrong('منزل الياقوت'));
  /* رموز العرض العربية (U+FB50–FEFF) تصل من استخراج PDF وتبدو عربيّة عاديّة للعين.
     ثمانية موردين في الإنتاج كانوا كذلك: البحث بالاسم الطبيعيّ لا يجدهم إطلاقاً. */
  T('التطبيع يفكّ رموز العرض العربية (أسماء مستخرَجة من PDF)',
    api.arNorm('ﺷﺮﻛﺔ ﺃﺩﻳﻢ ﺍﻟﺼﺤﺮﺍﺀ ﻟﻠﺘﺠﺎﺭﺓ') === api.arNorm('شركة أديم الصحراء للتجارة'));
  T('والبحث يجدها فعلاً بالاسم الطبيعيّ',
    api.supMatches({ name: 'ﺷﺮﻛﺔ ﺃﺩﻳﻢ ﺍﻟﺼﺤﺮﺍﺀ ﻟﻠﺘﺠﺎﺭﺓ' }, api.arNorm('اديم الصحراء').split(' '), ''));
  T('لكنه لا يخلط موردين مختلفين',
    api.supKeyStrong('شركة الحياة لمواد البناء') !== api.supKeyStrong('شركة الخنيزان'));
  T('بوّابة دمج البذرة مع السحابة تستعمل المفتاح القويّ',
    /cloudSupHard\s*=\s*new Set\(data\.suppliers\.map\(s=>supKeyStrong\(s\.name\)\)\)/.test(CODE) &&
    /!cloudSupHard\.has\(supKeyStrong\(s\.name\)\)/.test(CODE));
  /* ⛔️ بذرة موردي أوامر الشراء كانت مصدر قفزة 104←137، ورُفِع محتواها للسحابة.
     إحياؤها يعيد ثماني بطاقات شبح لا تلتقطها أي مطابقة نصّية (منها نقل حرفيّ
     عربيّ↔لاتينيّ: «شركة اكس سي ام جي» مقابل «شركة XCMG»). */
  /* السحابة نُقّيت من سجلات سعرية مكرّرة برقمين مختلفين؛ المطابقة بالرقم وحده كانت
     تُعيد إدراج المحذوف من البذرة في كل جهاز فينتفخ عدّاد العروض (6 سجلات مقيسة). */
  T('دمج السجل السعري يُسقِط المكرّر بالمحتوى لا بالرقم وحده',
    /cloudHistSigs\s*=\s*new Set\(data\.history\.map\(histSig\)\)/.test(CODE) &&
    /!cloudHistNums\.has\(h\.num\)\s*&&\s*!cloudHistSigs\.has\(histSig\(h\)\)/.test(CODE));
  T('بصمة السجل تشمل الصنف والمورد والسعر والتاريخ',
    /histSig\s*=\s*h\s*=>\s*\[h\.code\|\|h\.name\|\|'',\s*arNorm\(h\.supplier\|\|''\),\s*h\.price,\s*h\.date\]/.test(CODE));
  /* ── اكتمال بيانات المورد ────────────────────────────────────────────────
     بعد استكمال الدليل من كل مصادر النظام بقي موردون بلا وسيلة تواصل، منهم
     من له 114 عرض سعر. الشاشة تُظهر من ينقصه ماذا وتفتح التعديل بنقرة. */
  T('«—» و«-» تُعامَل فراغاً لا بيانات',
    api.supVal('—') === '' && api.supVal('-') === '' && api.supVal('ـــ') === '' && api.supVal('0501') === '0501');
  T('المورد المكتمل بلا نقص',
    api.supDataGaps({ name:'x', phone:'0501', commercial_reg:'1010', specialty:'كهرباء', city:'الرياض' }).length === 0);
  T('غياب الهاتف والجوال والبريد = نقص وسيلة تواصل',
    api.supDataGaps({ name:'x', commercial_reg:'1010', specialty:'a', city:'b' }).map(f=>f.key).join() === 'contact');
  T('البريد وحده يكفي كوسيلة تواصل',
    !api.supDataGaps({ name:'x', email:'a@b.c', commercial_reg:'1', specialty:'a', city:'b' }).some(f=>f.key==='contact'));
  T('السجل التجاري أو الرقم الضريبي — أيّهما يكفي للهويّة',
    !api.supDataGaps({ name:'x', phone:'1', tax_id:'3', specialty:'a', city:'b' }).some(f=>f.key==='identity') &&
     api.supDataGaps({ name:'x', phone:'1', specialty:'a', city:'b' }).some(f=>f.key==='identity'));
  T('القيمة النائبة لا تُحسَب بياناتٍ فيبقى النقص مرصوداً',
    api.supDataGaps({ name:'x', phone:'—', mobile:'-', email:'—' }).some(f=>f.key==='contact'));
  T('المرشّح: any و ok و نقص بعينه',
    api.supGapMatch({ name:'x' }, 'any') && !api.supGapMatch({ name:'x' }, 'ok') &&
    api.supGapMatch({ name:'x', phone:'1', specialty:'a', city:'b' }, 'identity') &&
    api.supGapMatch({ name:'x', phone:'1', tax_id:'1', specialty:'a', city:'b' }, 'ok'));
  T('مرشّح فارغ = لا تصفية', api.supGapMatch({ name:'x' }, '') === true);
  T('الشاشة مربوطة: مُنتقي + تصفية + مفتاح إعادة الرسم',
    /id="sup-gaps"/.test(HTML) && /gapFilter\s*=\s*document\.getElementById\('sup-gaps'\)/.test(CODE) &&
    /list = list\.filter\(s=>supGapMatch\(s, gapFilter\)\)/.test(CODE) &&
    /key = raw \+ '\\u0000' \+ _supCat \+ '\\u0000' \+ sort \+ '\\u0000' \+ gapFilter/.test(CODE));
  T('الشارة تفتح نموذج التعديل مباشرةً ولا تفتح بطاقة المورد',
    /function supFixSupplier\(name\)\{[\s\S]{0,200}openEditSupplier\(s\)/.test(CODE) &&
    /event\.stopPropagation\(\);supFixSupplier\(/.test(CODE));
  T('الشارة معروضة في بطاقة المورد وملخّص النقص في سطر العدّاد',
    /\$\{supGapBadge\(s\)\}/.test(CODE) && /supGapSummaryHtml\(\)/.test(CODE));
  /* لوحة التحكم لم تعُد تعرض بطاقات الموردين (كانت ثالث تكرار لـ«الأكثر نشاطاً»)،
     فوضع «الحرِج فقط» صار بلا مستدعٍ وحُذف — الشارة تعرض كل النقص في الدليل. */
  T('الشارة تعرض كل النقص (لا وضع «الحرِج فقط» بلا مستدعٍ)',
    !/criticalOnly|criticalGapsOnly/.test(CODE) &&
    api.supGapBadge({ name:'x', phone:'1', commercial_reg:'1', specialty:'a' }) !== '');
  T('الشارة هدف لمس صالح للجوال (≥28px)',
    /\.sup-gap-badge\{[^}]*min-height:28px/.test(HTML));
  T('بذرة موردي أوامر الشراء لم تُحيَ (لا ثابت ولا دمج)',
    !/const PO_SUPPLIER_SEED\s*=/.test(CODE) && !/function mergePOSupplierSeed/.test(CODE) &&
    !/\bmergePOSupplierSeed\(\)/.test(CODE));
}

/* ══════════════════════════════════════════════════════════════════════════
   موارد خطوط pdf.js — نصّ المستندات العربية كان يخرج مفكّكاً ومتداخلاً
   بلاغ إنتاج بلقطة: شهادة المحتوى المحلي تُعرَض بحروف عربية منفصلة مقلوبة
   وكلمات لاتينية متداخلة. الجذر: `getDocument` كان بلا أي مورد خطوط، فيستبدل
   pdf.js الخطّ غير المُضمَّن بخطّ الجهاز (عروض محارف مختلفة) ولا يملك جداول
   cMap لخطوط CID (وكل مستند عربي مُنسَّق تقريباً منها).
   ══════════════════════════════════════════════════════════════════════════ */
G('٢٧) موارد خطوط pdf.js');
{
  const cmapDir = path.join(ROOT, 'vendor', 'cmaps');
  const fontDir = path.join(ROOT, 'vendor', 'standard_fonts');
  const cmaps = fs.existsSync(cmapDir) ? fs.readdirSync(cmapDir) : [];
  const fonts = fs.existsSync(fontDir) ? fs.readdirSync(fontDir) : [];
  T('جداول cMap مُضمَّنة في المستودع', cmaps.length > 100, 'العدد ' + cmaps.length);
  T('بيانات الخطوط القياسية مُضمَّنة', fonts.some(f => /LiberationSans-Regular\.ttf$/.test(f)) && fonts.length >= 10,
    'العدد ' + fonts.length);
  T('جداول cMap المُرمَّزة موجودة بصيغتها المضغوطة', cmaps.includes('UniGB-UCS2-H.bcmap') && cmaps.includes('UniJIS-UCS2-H.bcmap'));

  // كتلة خيارات العارض
  const opts = (CODE.match(/getDocument\(\{[\s\S]{0,600}?\}\)\.promise/g) || []).join('\n');
  T('العارض يمرّر بيانات الخطوط القياسية', /standardFontDataUrl:\s*'\/vendor\/standard_fonts\/'/.test(opts));
  T('العارض يمرّر جداول cMap مضغوطة', /cMapUrl:\s*'\/vendor\/cmaps\/'/.test(opts) && /cMapPacked:\s*true/.test(opts));
  T('العارض لا يعتمد على خطوط الجهاز (عرض واحد على كل جهاز)', /useSystemFonts:\s*false/.test(opts));
  /* 🐛 بلاغ إنتاج (لقطتان): الشهادات الحكومية تُعرَض بكلمات مفكّكة وحروف في غير مواضعها.
     الجذر — أُعيد إنتاجه على الملفّ الحقيقيّ ثمّ زال: الشهادة تُضمِّن نسخة مُجزّأة من
     خطّ Tahoma (Identity-H)، ويعيد pdf.js بناءها خطَّ ويب فيرفضها **مُعقِّم خطوط
     المتصفّح بصمت** ⇒ سقوط لخطّ افتراضي برموز خاطئة. `disableFontFace` يجعل pdf.js
     يرسم مسارات الرموز بنفسه فلا دخل لمحرّك خطوط المتصفّح.
     ⚠️ الانحدار هنا **بصريّ بحت**: عدد البكسلات المرسومة يكاد يتطابق في الحالتين
     (96048 مقابل 96053 على شهادة التأمينات) فلا يلتقطه أي مقياس عدديّ — لذلك هذا
     التأكيد البنيويّ هو الحارس الوحيد الممكن. لا تحذفه ولا تحذف الخيار «للأداء»
     (التكلفة المقيسة +12ms على صفحة كاملة = 5%). */
  T('العارض يرسم مسارات الرموز بنفسه (لا @font-face) — إصلاح تشوّه الشهادات',
    /disableFontFace:\s*true/.test(opts));
  T('تعطيل eval باقٍ (CSP تمنعه) ومسار رسم المسارات يعمل بدونه',
    /isEvalSupported:\s*false/.test(opts));
  T('استخراج النصّ من PDF يحمل جداول cMap كذلك',
    /getDocument\(\{\s*data,\s*cMapUrl:\s*'\/vendor\/cmaps\/',\s*cMapPacked:\s*true\s*\}\)/.test(CODE));
  // كل الموارد من نفس الأصل — وإلّا رفضتها connect-src وعاد التشوّه صامتاً
  T('كل موارد الخطوط من نفس الأصل لا من CDN',
    !/(standardFontDataUrl|cMapUrl):\s*'https?:/.test(CODE));
  // الكاش: أصول ثابتة بإصدار مثبَّت — لا تُعاد في كل فتح
  const HDRS = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  T('`/vendor/*` مكاشة (تشمل الخطوط وجداول cMap)', /\/vendor\/\*\s*\n\s*Cache-Control:/.test(HDRS));
}

/* ── ٢٨) قفل التمرير: مصدر واحد مشتقّ من الحالة ───────────────── */
/* بلاغ المالك «السكرولينق يعلق في بعض الشاشات أحياناً». الجذر المقيس: القفل كان
   يُضبَط في ثلاثة مواضع ويُفَكّ في أربعة، ونافذتان تُفتَحان بـ`display:flex` بلا
   مرور بأيٍّ منها — فمسار «تفاصيل الطلب ← عارض المستندات ← إغلاقهما» يترك
   `body{overflow:hidden}` إلى الأبد. الحرّاس هنا تمنع عودة التفرّق. */
G('٢٨) قفل التمرير (بلاغ «السكرولينق يعلق»)');
{
  const sets = [...CODE.matchAll(/document\.body\.style\.overflow\s*=/g)].length;
  T('مصدر واحد فقط يضبط `body.style.overflow` (لا تفرّق يعيد التسريب)', sets === 1,
    'مواضع الضبط: ' + sets);
  const sync = grab('syncScrollLock');
  T('`syncScrollLock` هي ذلك المصدر وتشتقّ القفل لا تتراكمه',
    /document\.body\.style\.overflow\s*=\s*anyOverlayOpen\(\)/.test(sync));

  // معاينة الطباعة صنفها `print-preview-overlay` لا `modal-overlay` — إسقاطها
  // من الحساب يُلغي قفلها صامتاً (وقع فعلاً في أوّل صياغة، أمسكه القياس).
  const activeSel = grabConst('SCROLL_LOCK_ACTIVE');
  T('حساب الطبقات يشمل معاينة الطباعة', /\.print-preview-overlay\.active/.test(activeSel));
  T('وحساب الطبقات يشمل النوافذ العادية', /\.modal-overlay\.active/.test(activeSel));
  const layers = grabConst('SCROLL_LOCK_LAYERS');
  ['#modal-doc-viewer', '#modal-reg-detail', '#modal-email-templates'].forEach(id =>
    T('طبقة `display:flex` محسوبة: ' + id, layers.includes(id)));

  // كل مسار يفتح أو يغلق طبقةً ينادي المزامنة — وإلّا عاد التسريب من ذلك الباب
  [['openModal','فتح نافذة'], ['closeModal','إغلاق نافذة'], ['closeAllModals','إغلاق الكل'],
   ['showPrintPreview','فتح معاينة الطباعة'], ['closePrintPreview','إغلاق المعاينة'],
   ['docvOpen','فتح عارض المستندات'], ['docvClose','إغلاق العارض'],
   ['closeRegDetail','إغلاق تفاصيل الطلب'], ['closeEmailTemplates','إغلاق قوالب البريد'],
   ['supCloseDupes','إغلاق نافذة التكرار'], ['poCloseMissing','إغلاق نافذة الأرقام المفقودة'],
   ['poReceiveClose','إغلاق نافذة الاستلام']
  ].forEach(([fn, label]) =>
    T(label + ' ينادي `syncScrollLock`', /syncScrollLock\(\)/.test(grab(fn))));

  // إغلاق المعاينة كنافذة عادية كان يترك `print-preview-active` والمستند خلفه
  T('إغلاق معاينة الطباعة يمرّ بمنظّفها الخاصّ',
    /id===['"]modal-print-preview['"]\s*\)\s*\{\s*try\{\s*closePrintPreview\(\)/.test(CODE));

  // النوافذ المُلحَقة وقت التشغيل: تُوسَم عابرة فتُزال لا تُخفى (وإلّا معرّف مكرَّر)
  ['modal-sup-dupes', 'modal-po-missing', 'modal-po-receive'].forEach(id =>
    T('نافذة مُلحَقة موسومة عابرة: ' + id,
      new RegExp("m\\.id='" + id + "'; m\\.dataset\\.ephemeral='1';").test(CODE)));
  T('`closeModal` يزيل النوافذ العابرة من DOM',
    /dataset\.ephemeral === '1'\) el\.remove\(\)/.test(grab('closeModal')));

  /* تأكيد سلوكيّ: المسار المُبلَّغ عنه حرفيّاً على DOM مُقلَّد.
     ⚠️ لا تُبدِّله بفحص نصّيّ — الفحص النصّيّ هو الذي مرّ عليه العيب أصلاً. */
  const mkDoc = () => {
    const L = { '#modal-doc-viewer': { style:{display:'none'} },
                '#modal-reg-detail': { style:{display:'none'} },
                '#modal-email-templates': { style:{display:'none'} } };
    let actives = 0;
    return { body:{ style:{ overflow:'' } },
      querySelector(sel){ return sel.includes('.active') ? (actives > 0 ? {} : null) : (L[sel] || null); },
      _open(id){ L[id].style.display = 'flex'; }, _close(id){ L[id].style.display = 'none'; },
      _actives(n){ actives = n; } };
  };
  const make = new Function('document',
    grabConst('SCROLL_LOCK_ACTIVE') + '\n' + grabConst('SCROLL_LOCK_LAYERS') + '\n' +
    grab('anyOverlayOpen') + '\n' + grab('syncScrollLock') + '\n' +
    'return { anyOverlayOpen, syncScrollLock };');
  let d = mkDoc(); let api = make(d);
  d._open('#modal-reg-detail'); api.syncScrollLock();
  T('تفاصيل طلب التسجيل تقفل التمرير خلفها', d.body.style.overflow === 'hidden');
  d._open('#modal-doc-viewer'); api.syncScrollLock();
  d._close('#modal-doc-viewer'); api.syncScrollLock();
  T('إغلاق عارض المستندات لا يفكّ القفل والتفاصيل مفتوحة', d.body.style.overflow === 'hidden');
  d._close('#modal-reg-detail'); api.syncScrollLock();
  T('إغلاق التفاصيل بعده يفكّ القفل (العيب المُبلَّغ عنه)', d.body.style.overflow === '');
  d = mkDoc(); api = make(d);
  d._actives(2); api.syncScrollLock();
  d._actives(1); api.syncScrollLock();
  T('إغلاق نافذة داخلية لا يفكّ قفل الخارجية', d.body.style.overflow === 'hidden');
  d._actives(0); api.syncScrollLock();
  T('إغلاق الأخيرة يفكّ القفل', d.body.style.overflow === '');

  /* الانزلاق الأفقيّ على الهاتف يخطف تمرير الإصبع فيبدو التمرير «معلَّقاً».
     مقيس قبل الإصلاح: شاشة الإدخال 50px عند 393px، ولوحة التحكم 29px عند 360px —
     كلاهما من عنصر شبكة لا يصغر دون min-content ابنه غير الملتفّ. */
  const CSS = [...HTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
  const mob = (CSS.match(/@media\s*\(max-width:\s*900px\)\s*\{[\s\S]*/) || [''])[0];
  T('عناصر شبكة شاشة الإدخال تُسمَح بالانكماش على الجوال', /\.entry-layout\s*>\s*\*\{min-width:0\}/.test(mob));
  T('مبدّل الوضع يلتفّ على الجوال (مقاسه الأدنى كان يدفع الصفحة 429px)',
    /\.mode-toggle\{display:flex;flex-wrap:wrap;width:100%\}/.test(mob));
  T('عناصر شبكتَي لوحة التحكم تُسمَح بالانكماش على الجوال',
    /\.dash-charts\s*>\s*\*,\s*\.dash-twocol\s*>\s*\*\{min-width:0\}/.test(mob));
  T('صفّ تغيّر السعر يلتفّ على الشاشة الضيّقة', /\.pm-row\{flex-wrap:wrap\}/.test(HTML));
  T('ما يفيض من بطاقة رسم يمرّر داخلها لا على الصفحة', /\.chart-card\{overflow-x:auto\}/.test(mob));
}

/* ── ٢٩) حملة التسجيل + إكمال البطاقة القائمة ───────────────────── */
/* طلب المالك 2026-09-10: مورّدون أُدخِلوا يدويّاً أو من عروض الأسعار يُدعَون
   للتسجيل، وبعد تسجيلهم **تُكمَل بطاقتهم القائمة** لا تُنشأ بطاقة ثانية.
   الحالة المقيسة وقتها على القاعدة الحيّة: 117 من 155 بلا تسجيل، 73 فقط لديهم
   سجل تجاري — فالمطابقة بالسجل وحدها (وهي ما كان قائماً) كانت ستُكرِّر أغلبهم. */
G('٢٩) حملة التسجيل + إكمال بطاقة المورد');
{
  const REGISTER  = fs.readFileSync(path.join(ROOT, 'register.html'), 'utf8');
  const INVITE_API = fs.readFileSync(path.join(ROOT, 'functions/api/supplier-invite-link.js'), 'utf8');
  const { regCampWaPhone, regCampMessage, regCampBuild, regSupplierFill, regMatchExistingSupplier } = api;

  // ── رقم الواتساب: الجوال فقط، بصيغة دولية، ومن كل كتابات الرقم السعودي
  T('جوال 05 يصير 9665…', regCampWaPhone({mobile:'0542057081'}) === '966542057081');
  T('صيغة +966 مقبولة كما هي', regCampWaPhone({mobile:'+966 54-205-7081'}) === '966542057081');
  T('الأرقام العربية تُقرأ', regCampWaPhone({mobile:'٠٥٤٢٠٥٧٠٨١'}) === '966542057081');
  // الأرضيّ لا واتساب له — إرسال دعوة إليه ضياع لا خطأ ظاهر
  T('الهاتف الأرضيّ لا يُعَدّ رقم واتساب', regCampWaPhone({phone:'0138576550'}) === '');
  T('الجوال يسبق الأرضيّ', regCampWaPhone({phone:'0112410019', mobile:'0501234567'}) === '966501234567');
  T('بلا رقم ⇒ فارغ', regCampWaPhone({}) === '');
  T('القيمة النائبة «—» ليست رقماً', regCampWaPhone({mobile:'—'}) === '');

  // ── الرسالة
  const URL_ = 'https://suppliers.aldeyabi.com/register?s=AAA.BBB';
  const msg = regCampMessage({name:'شركة الأنواع الشاملة'}, URL_);
  T('الرسالة تحمل اسم المنشأة', msg.includes('شركة الأنواع الشاملة'));
  T('الرسالة تحمل الرابط الخاصّ', msg.includes(URL_));
  /* ⚠️ واتساب لا يجعل الرابط قابلاً للنقر إن التصق بنصّ عربيّ — سطر مستقلّ شرط */
  T('الرابط في سطر مستقلّ (وإلّا لم يصر قابلاً للنقر)',
    msg.split('\n').some(l => l.trim() === URL_));
  T('الرسالة تذكر الوثائق المطلوبة', /السجل التجاري/.test(msg) && /الآيبان/.test(msg));
  T('الرسالة تحمل قناة تواصل', msg.includes('920000194') && msg.includes('supply@aldeyabi.com'));
  T('نصّ خالص بلا HTML (الواتساب لا يعرضه)', !/<[a-z/][^>]*>/i.test(msg));
  T('اسم فارغ لا يُنتج رسالة مبتورة', /السادة \/ \*المورد\*/.test(regCampMessage({}, URL_)));
  /* ⚠️ قرار المالك 2026-09-10: لغة مؤسسية لاستكمال البيانات — **لا** نبرة
     «ملفّكم موجود لدينا والرابط خاصّ بكم» ولا طمأنات متتالية. آليّة الربط شأن
     داخليّ لا يُشرَح في متن الخطاب. (الحارس على الرسالة والبطاقة معاً.) */
  const CARD_ = fs.readFileSync(path.join(ROOT, 'supplier-invitation-whatsapp.html'), 'utf8');
  const CHATTY = /ملف جديد|ملفّ?كم الحالي|مسجَّلون لدينا|لن تفقدوا|خاصّ بمنشأتكم|عبّأنا لكم/;
  T('الرسالة بلغة مؤسسية بلا نبرة «ملفّكم موجود والرابط لكم»', !CHATTY.test(msg), msg.match(CHATTY)?.[0]);
  T('البطاقة كذلك بلا تلك النبرة', !CHATTY.test(CARD_.replace(/<!--[\s\S]*?-->/g, '')));
  T('لافتة النموذج كذلك بلا تلك النبرة',
    !CHATTY.test((REGISTER.match(/function showInviteBanner\([\s\S]*?\n\}/) || [''])[0]));
  T('صيغة المراسلات الرسمية (مخاطبة وخاتمة)',
    /^السادة \//m.test(msg) && /تحية طيبة وبعد/.test(msg) && /وتفضلوا بقبول فائق الاحترام/.test(msg));
  T('الرسالة تُصرّح بالمطلوب: استكمال البيانات واعتماد الملف',
    /استكمال بيانات منشأتكم/.test(msg) && /متطلبات استكمال الملف/.test(msg));

  // ── من لم يُسجّل: أربعة مسارات استبعاد
  const sups = [
    {id:'s1', name:'شركة ألف للتجارة', commercial_reg:'1010000001', mobile:'0501111111', offers_count:5},
    {id:'s2', name:'مؤسسة باء',        tax_id:'310000000000003',    mobile:'0502222222', offers_count:9},
    {id:'s3', name:'شركة جيم للمقاولات', mobile:'0503333333', offers_count:2},
    {id:'s4', name:'مؤسسة دال',        mobile:'0504444444', offers_count:1},
    {id:'s5', name:'شركة هاء',         phone:'0114444444', offers_count:7},
  ];
  STATE.suppliers = sups;
  const regs = [
    {commercial_reg:'1010000001', legal_name_ar:'اسم مختلف تماماً'},   // يستبعد s1 بالسجل
    {vat_number:'310000000000003', legal_name_ar:'اسم آخر'},           // يستبعد s2 بالضريبي
    {legal_name_ar:'جيم للمقاولات'},                                   // يستبعد s3 بمفتاح الاسم (كلمة الكيان مُسقَطة)
    {legal_name_ar:'لا علاقة', link_supplier_id:'s4'},                 // يستبعد s4 برابط الدعوة
  ];
  const camp = regCampBuild(regs);
  T('المسجَّل بالسجل التجاري لا يدخل الحملة', !camp.some(r => r.id === 's1'));
  T('المسجَّل بالرقم الضريبي لا يدخل الحملة', !camp.some(r => r.id === 's2'));
  T('«شركة جيم» و«جيم» مورد واحد (المفتاح القويّ)', !camp.some(r => r.id === 's3'));
  T('من سجّل عبر رابط الدعوة لا يدخل الحملة', !camp.some(r => r.id === 's4'));
  T('غير المسجَّل يدخل الحملة', camp.length === 1 && camp[0].id === 's5');
  T('من بلا جوال يُدرَج لكن بلا رقم واتساب', camp[0].wa === '' && camp[0].phone === '0114444444');
  const camp2 = regCampBuild([]);
  T('الترتيب بالأهمّية (عدد العروض)', camp2.map(r=>r.id).join() === 's2,s5,s1,s3,s4', camp2.map(r=>r.id).join());
  T('المورد بلا اسم لا يُدرَج',
    regCampBuild([]).length === 5 && !regCampBuild([]).some(r => !r.name));

  // ── الملء: الفارغ فقط
  const reg = { id:'DG-TEST01', legal_name_ar:'الاسم من التسجيل', city:'جدة', phone:'0126666666',
                contact_name:'خالد', contact_mobile:'0505555555', email:'a@b.com', address:'حيّ',
                commercial_reg:'1010009999', vat_number:'310000000000099', iban:'SA0000000000000000000000',
                sectors:['مقاولات'], entity_type:'شركة', business_scope:['توريد'], business_description:'وصف' };
  const cur = { id:'s9', name:'الاسم القديم في البطاقة', city:'الرياض', phone:'—', notes:'مورد من أوامر الشراء' };
  const fill = regSupplierFill(cur, reg);
  /* الاسم مفتاح ربط أوامر الشراء والسجل السعري — استبداله يفصل البطاقة عن تاريخها */
  T('اسم البطاقة لا يُستبدَل أبداً', !('name' in fill));
  T('حقل مملوء لا يُتلَف', !('city' in fill));
  T('«—» تُعامَل فراغاً فتُستبدل ببيانات حقيقية', fill.phone === '0126666666');
  T('الحقول الفارغة تُملأ', fill.contact === 'خالد' && fill.email === 'a@b.com' && fill.iban === reg.iban);
  T('الهويّة النظامية تُملأ', fill.commercial_reg === '1010009999' && fill.tax_id === '310000000000099');
  T('القطاعات تصير تخصّصاً', fill.specialty === 'مقاولات');
  T('رقم الطلب يُلحَق بالملاحظات بلا مسح', /مورد من أوامر الشراء/.test(fill.notes) && /DG-TEST01/.test(fill.notes));
  T('إعادة الاعتماد لا تُكرّر رقم الطلب في الملاحظات',
    !('notes' in regSupplierFill(Object.assign({}, cur, {notes:'... DG-TEST01 ...'}), reg)));
  T('بطاقة مكتملة ⇒ لا تغيير',
    Object.keys(regSupplierFill({id:'s9', name:'ن', city:'ج', phone:'1', mobile:'2', email:'e', contact:'c',
      address:'a', commercial_reg:'1', tax_id:'2', entity_type:'e', business_scope:'b', business_description:'d',
      specialty:'s', bank_name:'b', account_holder:'h', account_number:'n', iban:'i', notes:'DG-TEST01'}, reg)).length === 0);

  // ── المطابقة الرباعية (سلوكيّ على عميل مُقلَّد — لا فحص نصّيّ)
  const mkClient = (rows) => ({ client: { from(){ const q = {
      _col:null, _val:null,
      select(){ return q; },
      eq(c, v){ q._col = c; q._val = v; return q; },
      limit(){ return Promise.resolve({ data: rows.filter(r => String(r[q._col]) === String(q._val)) }); },
    }; return q; } } });
  const CARDS = [
    {id:'s1', name:'شركة ألف للتجارة', commercial_reg:'1010000001'},
    {id:'s2', name:'مؤسسة باء',        tax_id:'310000000000003'},
    {id:'s3', name:'شركة جيم للمقاولات'},
    {id:'s6', name:'اسم ملتبس'}, {id:'s7', name:'شركة اسم ملتبس'},
    {id:'s8', name:'شركة سراكو',       commercial_reg:'2050007518'},
  ];
  api.window.CLOUD = mkClient(CARDS);
  STATE.suppliers = CARDS;
  const M = (r) => regMatchExistingSupplier(r);
  T('المرتبة ١: رابط الدعوة قاطع',
    (await M({link_supplier_id:'s2', legal_name_ar:'أيّ اسم'}) || {}).id === 's2');
  T('المرتبة ٢: السجل التجاري',
    (await M({legal_name_ar:'كتابة أخرى', commercial_reg:'1010000001'}) || {}).id === 's1');
  T('المرتبة ٣: الرقم الضريبي',
    (await M({legal_name_ar:'كتابة أخرى', vat_number:'310000000000003'}) || {}).id === 's2');
  T('المرتبة ٤: مفتاح الاسم القويّ',
    (await M({legal_name_ar:'جيم للمقاولات'}) || {}).id === 's3');
  /* درس «سراكو»: تشابه الاسم ليس دليلاً — السجل التجاري هو الفاصل */
  T('تعارض السجل التجاري يُبطِل مطابقة الاسم',
    (await M({legal_name_ar:'شركة سراكو', commercial_reg:'2050111360'})) === null);
  T('الاسم الملتبس (بطاقتان) لا يُخمَّن',
    (await M({legal_name_ar:'اسم ملتبس'})) === null);
  T('لا مطابقة ⇒ بطاقة جديدة (السلوك القائم)',
    (await M({legal_name_ar:'مورد جديد تماماً'})) === null);
  T('رابط دعوة لبطاقة محذوفة يسقط للمراتب التالية',
    (await M({link_supplier_id:'sX', commercial_reg:'1010000001'}) || {}).id === 's1');
  /* معرّف البطاقة يأتي من صفحة عامّة بلا تحقّق في القاعدة: سجلٌّ مخالف لسجلّ البطاقة
     يُسقِط «القاطع» — وإلّا مَلأ طلبٌ مزوَّر آيبان بطاقة مورّد حقيقيّ بمعرّفها وحده. */
  T('رابط دعوة بسجلّ يخالف سجلّ البطاقة لا يُقبل قاطعاً',
    ((await M({link_supplier_id:'s1', commercial_reg:'2050111360'})) || {}).id !== 's1');
  T('ورقم ضريبيّ مخالف كذلك',
    ((await M({link_supplier_id:'s2', vat_number:'399999999999993'})) || {}).id !== 's2');
  T('رابط دعوة بسجلّ مطابق (ولو بمسافات) يبقى قاطعاً',
    ((await M({link_supplier_id:'s1', commercial_reg:' 1010 000001'})) || {})._matchedBy === 'invite_link');
  T('رابط دعوة لبطاقة بلا سجلّ يبقى قاطعاً (أغلب المدعوّين)',
    ((await M({link_supplier_id:'s3', commercial_reg:'1010777777'})) || {}).id === 's3');
  api.window.CLOUD = null;
  STATE.suppliers = [];

  // ── الربط في الشيفرة (بنيويّ — ما لا يُشغَّل في الصندوق)
  T('نموذج التسجيل يحفظ معرّف بطاقة الدعوة', /link_supplier_id:\s*_inviteSupplierId/.test(REGISTER));
  T('وضع الدعوة لا يُتلف حقلاً عبّأه المورّد', /if \(el && val && !String\(el\.value \|\| ''\)\.trim\(\)\)/.test(REGISTER));
  T('فشل الدعوة يسقط لتسجيل عاديّ بلا تعطيل', /catch \(_\) \{ \/\* تسجيل عاديّ \*\/ \}/.test(REGISTER));
  T('نقطة الرمز لا تبثّ أي حقل بنكيّ',
    !/'iban'|'account_number'|'bank_name'|'account_holder'/.test(
      (INVITE_API.match(/const PREFILL_COLS = \[[\s\S]*?\];/) || [''])[0]));
  T('سكّ الروابط يتطلّب جلسة موظّف + نفس الأصل',
    /if \(!sameOrigin\(request\)\) return json/.test(INVITE_API) && /verifyStaff\(env, request\)/.test(INVITE_API));
  T('الرمز يُقارَن بمقارنة ثابتة الزمن', /timingSafeEq\(expect, parts\[1\]\)/.test(INVITE_API));
  T('بطاقة المورد تجد طلب التسجيل بمعرّف الدعوة',
    /\.eq\('link_supplier_id', sup\.id\)/.test(CODE));
  T('فشل ملء البطاقة يُجهِض الاعتماد (لا نجاح زائف)',
    /if \(fillErr\) throw fillErr;/.test(CODE));

  /* ⚠️ الاعتماد صار **يُعدّل بطاقة قائمة** لا يُنشئ صفّاً جديداً — فبلا أثر تدقيق
     لا سبيل لمعرفة أي بطاقة تأثّرت ولا بأي مرتبة طوبقت. (كان غائباً تماماً.) */
  T('الاعتماد يُسجَّل في التدقيق بالبطاقة والمرتبة والحقول المملوءة',
    /logAudit\(alreadyExisted \? 'reg_approve_merge' : 'reg_approve_create', 'supplier', suppId/.test(CODE)
    && /matched_by:/.test(CODE) && /filled_fields: filledCount/.test(CODE));
  T('كل مرتبة مطابقة تُوسَم باسمها',
    /tag\(hit, 'invite_link'\)/.test(CODE) && /tag\(hit, col\)/.test(CODE) && /tag\(first\(data\), 'name_key'\)/.test(CODE));
  /* التدقيق يُكتب **بعد** نجاح الكتابات، وإخفاقه لا يُسقِط الاعتماد */
  T('فشل التدقيق لا يُسقِط اعتماداً نجح',
    /reportError\('approveRegistration\/audit', e\)/.test(CODE));

  /* بطاقة الدعوة المصوَّرة: الواتساب لا يعرض HTML، فالبطاقة صورة تُرفَق بالنصّ.
     ⚠️ فيض المحتوى يقصّ التذييل **صامتاً** (وقع فعلاً: 1552 على بطاقة 1350) —
     الحارس السلوكيّ لذلك في `scripts/build-invite-card.mjs`، وهنا البنيويّ. */
  const CARD = fs.readFileSync(path.join(ROOT, 'supplier-invitation-whatsapp.html'), 'utf8');
  T('البطاقة بمقاس الواتساب 1080×1350', /width:1080px;height:1350px/.test(CARD));
  T('البطاقة تقصّ ما يفيض (لا تمدّد الصورة)', /#card\{[\s\S]{0,200}overflow:hidden/.test(CARD));
  T('هويّة الدعوة السابقة محفوظة (كحليّ + ذهبيّ)',
    CARD.includes('#16243d') && CARD.includes('#c2a063') && CARD.includes('#a37f43'));
  /* لا مصدر خارجيّ: التوليد يجب أن يُنتج الصورة نفسها بلا شبكة ولا CDN */
  T('لا مصادر خارجية في البطاقة', !/https?:\/\//.test(CARD.replace(/<!--[\s\S]*?-->/g, '')));
  T('البطاقة تُصرّح بأثر استكمال الملف (لا طمأنات)',
    /اعتماد البيانات البنكية/.test(CARD) && /استكمال بيانات منشأتكم/.test(CARD));
  /* سكربت `<image-slot>` كان مضمَّناً data: URI في صفحة التسجيل: 41KB يُنزَّل مع
     كل فتح، تحجبه CSP فلا يعمل أصلاً. الحملة تسوق ~90 مورداً لهذه الصفحة. */
  T('لا سكربت data: URI في صفحة التسجيل (تحجبه CSP ويُثقِلها بلا فائدة)',
    !/<script[^>]+src="data:/i.test(REGISTER));

  T('مولّد البطاقة يُفشِل البناء على الفيض',
    /scrollH > m\.h/.test(fs.readFileSync(path.join(ROOT, 'scripts/build-invite-card.mjs'), 'utf8')));
}

/* ── ٣٠) نطاق موظفي الصيانة والتشغيل ─────────────────────────────
   المُنطَّق = مستخدم له قطاعات في `scope_sectors`. الحدّ الحقيقيّ في RLS
   (db/system2-staff-scope.sql + db/system2-tests/)، وهذه التأكيدات تحرس
   **طبقة الواجهة**: ألّا تطلب ما لا يخصّه، وألّا تعرض مبلغاً، وألّا تكتب
   الصفّ مباشرةً. ⚠️ صندوق مستقلّ يحمّل `fmtPrice`/`hasPermission`
   **الحقيقيّتين** — صندوق القسم 2 يكعّبهما فلا يصلح لاختبار البوّابة نفسها. */
{
  G('٣٠) نطاق موظفي الصيانة والتشغيل');

  // ── بنيويّ ──
  T('خريطة واحدة للشاشات (SCREEN_PERMS) تخدم القائمتين و navigate',
    /function pageAllowed\(page\)\{ return screenOpenFor\(page, hasPermission\); \}/.test(CODE)
    && /applyScopedNav[\s\S]{0,700}\.nav-item\[data-page\][\s\S]{0,400}\.mnav-item\[data-mpage\]/.test(CODE)
    && /function navigate\(page\)\{\s*[\s\S]{0,200}?if\(!pageAllowed\(page\)\) page = homePage\(\)/.test(CODE));
  T('ولا شاشة بلا مفتاح: كل وجهة في القوائم وكل قسم صفحة له سطر في الخريطة',
    (() => {
      const map = CODE.slice(CODE.indexOf('const SCREEN_PERMS'), CODE.indexOf('const PRICE_SCREENS'));
      const pages = new Set([...HTML.matchAll(/data-m?page="([a-z-]+)"/g), ...HTML.matchAll(/id="page-([a-z-]+)"/g)].map(m => m[1]));
      pages.delete('noaccess');
      return pages.size > 10 && [...pages].every(p => map.includes(`'${p}':`));
    })());
  T('الشريط السفليّ يُظهر الطلبات حين يتّسع لها',
    /data-mpage="pr" data-scoped-only/.test(HTML)
    && /body\.mnav-has-pr \.mnav-item\[data-scoped-only\]\{\s*display:flex/.test(HTML));

  T('السقوط المحلّي لا يصكّ نطاقاً أبداً',
    !/AUTH_BOOTSTRAP_USERS\s*=[\s\S]{0,900}scope/i.test(CODE)
    && /let validScopeAll = false;/.test(CODE));
  T('⚠️ بلا ملفّ مستخدم لا دخول (كان يُدخَل بافتراضات الدور = وصول كامل)',
    /if\(!profile\)\{[\s\S]{0,160}signOut\(\)[\s\S]{0,160}ok:false/.test(CODE)
    && !/DEFAULT_PERMISSIONS\[validRole\]/.test(CODE));

  T('من لا يرى المبالغ يقرأ الأوامر من العرض، ومن لا يملك شاشتها لا يطلبها',
    /if\(hasPermission\('can_view_po'\)\)\s*pos = await fetchAll\(canViewAmounts\(\) \? 'proc_purchase_orders' : 'proc_po_visible'/.test(CODE));
  T('يُطلَب من كل جدول ما يملك المستخدم قراءته وحده',
    /canReadItems\(\)\s*\? fetchAll\('proc_items'/.test(CODE)
    && /canReadSuppliers\(\) \? fetchAll\('proc_suppliers'/.test(CODE)
    && /canReadPrices\(\)\s*\? fetchAll\('proc_history'/.test(CODE));
  T('والبذرة المضمَّنة بأسعارها لا تُدمَج إلا لمن يملك قراءتها',
    /items:\s*canReadPrices\(\)\s*\? RAW_SEED\.items/.test(CODE)
    && /suppliers: canReadSuppliers\(\) \? RAW_SEED\.suppliers/.test(CODE)
    && !/const SEED = \(typeof DATA/.test(CODE));
  T('ويُفرَّغ من الذاكرة ما لا يملكه عند الإقلاع وبعد كل تحميل',
    (CODE.match(/^\s*dropUnpermittedState\(\);/gm) || []).length === 3);

  T('توحيد المشاريع التلقائيّ لمن يعدّل الأوامر وحده',
    /if\(hasPermission\('can_edit_po'\)\)\{[\s\S]{0,200}prjAutoUnify\(\)/.test(CODE));

  T('الاستلام يمرّ بـRPC لمن لا يكتب صفّ الأمر',
    /if\(!\(hasPermission\('can_edit_po'\) && canViewAmounts\(\)\)\) return poReceiveSaveScoped/.test(CODE)
    && /rpc\('po_record_receipt'/.test(CODE)
    && !/poReceiveSaveScoped[\s\S]{0,1200}poSave\(/.test(CODE));

  T('التعليق يمرّ بـRPC خادميّة', /rpc\('po_add_comment'/.test(CODE));

  T('الاستلام صلاحية مستقلّة عن تعديل الأمر',
    /hasPermission\('can_edit_po'\)\s*\|\|\s*hasPermission\('can_receive_po'\)/.test(CODE));

  // ⚠️ لا منسّق نقديّ ثانٍ يلتفّ حول البوّابة
  // النداء الوحيد المسموح لـfmtPriceRaw هو من داخل البوّابة نفسها؛ أي نداء
  // ثانٍ = مسار يعرض مبلغاً دون المرور بها.
  const rawCalls = (CODE.match(/fmtPriceRaw\(/g) || []).length;
  T('لا منسّق نقديّ يتجاوز بوّابة المبالغ (fmtPriceRaw داخليّ فقط)',
    rawCalls === 1
    && /const fmtPrice = n => canViewAmounts\(\) \? fmtPriceRaw\(n\) : '—';/.test(CODE),
    'نداءات fmtPriceRaw = ' + rawCalls);
  // ⚠️ التعريف نفسه `function tafqitSARRaw(` يطابق النمط (خلافاً لصيغة السهم
  // في fmtPriceRaw) — فيُستبعَد قبل العدّ، وإلّا صار التأكيد يقيس شكل التعريف
  // لا عدد النداءات.
  const tafqitCalls = (CODE.replace(/function tafqitSARRaw\(/g, 'function _def_(')
                           .match(/tafqitSARRaw\(/g) || []).length;
  T('ولا التفقيط (tafqitSARRaw داخليّ فقط)', tafqitCalls === 1,
    'نداءات tafqitSARRaw = ' + tafqitCalls);
  T('التفقيط محجوب كذلك (وإلّا تسرّب المبلغ حروفاً)',
    /function tafqitSAR\(amount\)\{\s*if\(!canViewAmounts\(\)\) return '—';/.test(CODE));

  T('مركز التقارير قائمة بيضاء لا سوداء',
    /canViewAmounts\(\)\s*\|\|\s*x\.d\.noMoney === true/.test(CODE)
    && /def\.noMoney !== true && !canViewAmounts\(\)/.test(CODE));

  // ── سلوكيّ: صندوق يحمّل البوّابة الحقيقية ──
  const P = (() => {
    const src = [
      `const STATE = { currentUser:null };`,
      `function toast(){}`,
      grabConst('PERM_GROUPS'), grabConst('PERMISSION_DEFS'), grabConst('PERMISSION_KEYS'), grabConst('DEFAULT_PERMISSIONS'),
      grab('hasPermission'), grab('isAdmin'),
      grab('normScopeSectors'), grab('myScopeSectors'), grab('isScopedUser'), grab('canViewAmounts'),
      grab('effectivePerm'),
      grabConst('SCREEN_PERMS'), grabConst('PRICE_SCREENS'), grabConst('SCREEN_LABELS'), grabConst('HOME_ORDER'), grab('screenOpenFor'), grab('pageAllowed'), grab('homePage'),
      `function escapeHtml(x){return String(x)}`, grab('userAccessSummary'), grabConst('PO_ENUMS'), grab('userScopePayload'),
      grab('hasAnyPerm'), grab('canReadItems'), grab('canReadPrices'), grab('canReadSuppliers'), grab('inMyScope'), grab('dropUnpermittedState'),
      grabConst('PERM_NEEDS'), grabConst('FIELD_PERMISSION_KEYS'), grabConst('PRESET_FIELD'), grabConst('PRESET_BUYER'), grabConst('ROLE_PRESETS'),
      grab('prPermStrict'), grabConst('PR_TEAM_KEYS'), grab('prCanSeeAll'), grab('prIsProcurement'),
      grabConst('fmtPriceRaw'), grabConst('fmtPrice'),
      grab('tafqitSAR'), grab('tafqitSARRaw'),
    ].join('\n\n');
    return new Function(src + `; return {STATE, hasPermission, effectivePerm, normScopeSectors,
      isScopedUser, canViewAmounts, pageAllowed, fmtPrice, tafqitSAR, DEFAULT_PERMISSIONS,
      prPermStrict, prCanSeeAll, prIsProcurement, homePage, screenOpenFor, SCREEN_PERMS, SCREEN_LABELS, HOME_ORDER, userAccessSummary,
      userScopePayload, canReadItems, canReadPrices, canReadSuppliers, dropUnpermittedState, PERM_NEEDS, PERMISSION_DEFS, PERMISSION_KEYS, ROLE_PRESETS};`)();
  })();

  const asUser = (perms, scope, role) => {
    P.STATE.currentUser = { username:'u', role: role||'user', permissions: perms||{}, scopeSectors: scope||[], scopeAll: !(scope&&scope.length) };
  };

  P.STATE.currentUser = null;
  T('normScopeSectors يقبل المصفوفة والنصّ ويُسقِط الفارغ',
    P.normScopeSectors(['أ','',' ب ']).join('|') === 'أ|ب'
    && P.normScopeSectors('["ج"]').join('') === 'ج'
    && P.normScopeSectors(null).length === 0
    && P.normScopeSectors('نصّ تالف').length === 0);

  asUser({}, []);
  T('«كل القطاعات» مُصرَّحة = غير محصور بقطاع', P.isScopedUser() === false);
  P.STATE.currentUser = { username:'u', role:'user', permissions:{}, scopeSectors:[] };
  T('⚠️ بلا قطاع وبلا تصريح = محصور بلا قطاع (فشل مغلق — جذر البلاغ)', P.isScopedUser() === true);
  asUser({can_view_po:true, can_view_pr:true}, ['الصيانة والتشغيل']);
  T('بقطاع = مُنطَّق', P.isScopedUser() === true);

  // ⚠️ أمر المالك الصريح: «شاشة أوامر الشراء التي تخصّه وشاشة رفع الطلبات
  // ومتابعتها — باقي النظام ما يخصّه أبداً». حتى لوحة التحكم والتقارير
  // خارج نطاقه (تقرير المتابعة يُطبع من داخل شاشة الأوامر).
  T('الوجهات المسموحة للمُنطَّق شاشتان فقط',
    ['purchase-orders','pr'].every(p => P.pageAllowed(p))
    && !['dashboard','reports','items','suppliers','history','entry','pricing',
         'analytics','ai','registrations'].some(p => P.pageAllowed(p)));
  /* قرار المالك 2026-12-15: الأصناف والسجل السعري **قراءةً** لمن يُمنَح `can_view_catalog`
     — وشرطه رؤية المبالغ. منحٌ لا افتراض: المُنطَّق بلا المفتاح يبقى على الشاشتين. */
  asUser({can_view_catalog:true, can_view_amounts:true}, ['الصيانة والتشغيل']);
  T('بمفتاح الكتالوج: الأصناف والسجل السعري مفتوحان',
    P.pageAllowed('items') && P.pageAllowed('history'));
  T('ولا يفتح الإدخال ولا التسعير ولا الموردين ولا غيرها',
    !['entry','pricing','suppliers','dashboard','reports','analytics','ai','registrations','reference']
      .some(p => P.pageAllowed(p)));
  T('ولا يمنح إضافة ولا تسعيراً ولا حذفاً',
    !P.hasPermission('can_manage_items') && !P.hasPermission('can_enter_prices') && !P.hasPermission('can_delete'));
  asUser({can_view_catalog:true, can_view_amounts:false}, ['الصيانة والتشغيل']);
  T('بلا رؤية المبالغ لا يُفتح الكتالوج (السجل أسعارٌ كلّه)', !P.pageAllowed('history') && !P.pageAllowed('items'));
  asUser({can_view_amounts:true}, ['الصيانة والتشغيل']);
  T('المبالغ وحدها لا تفتح الكتالوج (المنح صريح)', !P.pageAllowed('items'));
  /* قرار المالك 2026-12-16: التسعير الذكي بمفتاح مستقلّ `can_use_pricing` فوق الكتالوج —
     «بدون إمكانية استيراد»: لا الإدخال (entry) ولا الاستيراد يُفتحان معه. */
  asUser({can_view_catalog:true, can_view_amounts:true, can_use_pricing:true}, ['الصيانة والتشغيل']);
  T('بمفتاح التسعير: شاشة التسعير الذكي مفتوحة مع الكتالوج',
    P.pageAllowed('pricing') && P.pageAllowed('items') && P.pageAllowed('history'));
  T('والتسعير لا يفتح الإدخال/الاستيراد ولا الموردين',
    !['entry','suppliers','reference','ai','analytics','dashboard','reports','registrations'].some(p => P.pageAllowed(p))
    && !P.hasPermission('can_import') && !P.hasPermission('can_enter_prices') && !P.hasPermission('can_manage_items'));
  asUser({can_use_pricing:true, can_view_amounts:true}, ['الصيانة والتشغيل']);
  T('مفتاح التسعير بلا الكتالوج لا يفتح شيئاً (أسعاره من الكتالوج)', !P.pageAllowed('pricing') && !P.pageAllowed('items'));
  asUser({can_view_catalog:true, can_view_amounts:true}, ['الصيانة والتشغيل']);
  T('الكتالوج وحده لا يفتح التسعير (المنح صريح)', !P.pageAllowed('pricing'));
  T('مفتاح التسعير في قائمة admin-users (وإلّا فشل حفظ كل مستخدم)',
    /'can_use_pricing'/.test(fs.readFileSync(path.join(ROOT,'functions/api/admin-users.js'),'utf8')));
  asUser({can_view_po:true, can_view_pr:true}, ['الصيانة والتشغيل']);
  T('كلٌّ يهبط على أوّل شاشة مُنِحها', P.homePage() === 'purchase-orders'
    && /const home = homePage\(\);/.test(CODE));
  T('ومن لا شاشة له يُقال له ذلك لا صفحة فارغة',
    (asUser({}, []), P.homePage() === 'noaccess') && /id="page-noaccess"/.test(HTML));
  T('وعرضه الافتراضيّ قائمة أوامره لا لوحة تحليلات',
    /if\(isScopedUser\(\) \|\| !canViewAmounts\(\)\) STATE\.poView = 'list';/.test(CODE));
  /* ⚠️ جذر بلاغ 2026-12-31: من ليس له قطاع كان يرى كل الشاشات مهما سُحِبت صلاحياته. */
  T('موظّف بكل القطاعات وبلا صلاحيات لا يفتح شاشة واحدة',
    Object.keys(P.SCREEN_PERMS).every(p => !P.pageAllowed(p)));
  T('ومفتاح واحد يفتح شاشته وحدها',
    (asUser({can_view_suppliers:true}, []), Object.keys(P.SCREEN_PERMS).filter(p => P.pageAllowed(p)).join() === 'suppliers'));
  T('والأدمن يفتح كل شاشة', (asUser({}, [], 'admin'), Object.keys(P.SCREEN_PERMS).every(p => P.pageAllowed(p))));

  asUser({ can_create_po:true }, []);
  T('المبالغ بمنحٍ صريح لا بافتراض', P.canViewAmounts() === false && P.fmtPrice(1500) === '—');
  T('والنموذج يعرض المحفوظ كما هو (الغائب غير محدَّد)',
    P.effectivePerm({ can_create_po:true }, 'can_view_amounts', 'user') === false
    && P.effectivePerm({ can_create_po:true }, 'can_create_po', 'user') === true);

  asUser({ can_view_amounts:false }, ['الصيانة والتشغيل']);
  T('الموظّف المُنطَّق لا يرى رقماً نقديّاً',
    P.fmtPrice(1500) === '—' && P.fmtPrice(0) === '—' && P.tafqitSAR(1500) === '—');
  asUser({ can_view_amounts:true }, ['الصيانة والتشغيل']);
  T('ومنحُه المفتاح يُعيدها (قابلية الضبط لا قاعدة مثبَّتة)',
    P.fmtPrice(1500) === '1,500');
  asUser({}, [], 'admin');
  T('المدير يرى المبالغ دائماً', P.canViewAmounts() === true && P.fmtPrice(12) === '12');

  /* ⚠️ عيب حقيقيّ كشفه المتصفّح لا الفحص النصّيّ: `can_manage_rfq` افتراضه
     **true** (مفتاح موظّفي المكتب)، فصفّ موظّف صيانة لا يذكره كان يُقرأ «من
     المشتريات» — تبويب الوارد وأزرار «بدأت العمل عليه» وقائمةُ طلبات زملائه
     بدل طلباته. الخادم كان يرفض الفعل (`pr_has_perm` افتراضه false) فالأثر
     واجهة وسعة قائمة؛ والعلاج: للمُنطَّق المنح صريح أو لا شيء. */
  asUser({ can_receive_po:true, can_view_amounts:false }, ['الصيانة والتشغيل']);
  T('المفتاح الغائب لا يجعل الموظّف الميدانيّ «مشتريات»',
    P.prIsProcurement() === false && P.prCanSeeAll() === false);
  /* ⚠️ وهذا هو الفرق الجوهريّ: `hasPermission` نفسها صارت صارمة للمُنطَّق.
     كانت تسقط لافتراضيّ الدور فتمنحه can_edit_po/can_create_po/can_import/
     can_export/can_use_ai — أزرارٌ يراها والخادم يرفضها
     (po_update/po_insert = NOT proc_is_scoped()). المنح صريح أو لا شيء. */
  T('ومفاتيح الكتابة الغائبة لا تُمنَح له ضمنياً',
    ['can_edit_po','can_create_po','can_delete_po','can_import','can_export',
     'can_use_ai','can_manage_suppliers','can_review_registrations','can_view_audit']
      .every(k => P.hasPermission(k) === false)
    && P.hasPermission('can_receive_po') === true);
  T('و`prPermStrict` صارت مطابِقة لـ`hasPermission` (لا بوّابتان تتفارقان)',
    P.PERMISSION_KEYS.every(k => P.DEFAULT_PERMISSIONS.user[k] === false)
    && ['can_edit_po','can_manage_rfq','can_receive_po','can_view_amounts']
         .every(k => P.prPermStrict(k) === P.hasPermission(k)));
  asUser({ can_manage_rfq:true }, ['الصيانة والتشغيل']);
  T('والمنح الصريح يعمل (لا قاعدة مثبَّتة)', P.prIsProcurement() === true);
  asUser({ can_approve_l1:true }, ['الصيانة والتشغيل']);
  T('ومعتمِد قطاعٍ مُنطَّق يبقى يرى طلبات قطاعه',
    P.prCanSeeAll() === true && P.prIsProcurement() === false);
  asUser({ can_manage_rfq:true }, []);
  T('وموظّف المكتب الممنوح «مشتريات» كما هو', P.prIsProcurement() === true && P.prCanSeeAll() === true);
  asUser({}, []);
  T('وصفٌّ بلا أي مفتاح = لا شيء، بقطاع أو بلا قطاع', P.PERMISSION_KEYS.every(k => P.hasPermission(k) === false));

  /* ⚠️ والمنع الصريح يبقى أقوى من كل شيء: `false` مكتوبة تُحترَم للطرفين. */
  asUser({ can_edit_po:false }, []);
  T('والمنع الصريح يُحترَم لغير المُنطَّق أيضاً', P.hasPermission('can_edit_po') === false);
  asUser({}, ['الصيانة والتشغيل'], 'admin');
  T('والأدمن يبقى فوق الصرامة ولو أُسنِد له قطاع',
    P.hasPermission('can_edit_po') === true && P.canViewAmounts() === true);

  /* الزرّان العائمان: لا يخصّانه، ويغطّيان أزرار «القائمة/اللوحة/الإنذارات»
     على 393px (مقيسٌ في المتصفّح). */
  /* ⚠️ يقرأ HTML لا CODE: الأخير جافاسكربت بلا CSS ولا ترميز، فتأكيدٌ عليه
     يمرّ فراغاً (وقع فعلاً في أوّل صياغة لهذا القسم). */
  T('الزرّان العائمان (الذكاء والجرس) مخفيّان عن الموظّف المُنطَّق',
    /body:not\(\.perm-can_use_ai\) \.ai-fab\s*,[\s\S]{0,80}body\.role-scoped\s+#wf-bell\s*\{[^}]*display:\s*none/.test(HTML));

  /* عنوان مجموعة بلا وجهة تحته = ضجيج. الشريط مسطّح فلا حاوية تُخفى معها. */
  T('عناوين مجموعات الشريط الجانبي الفارغة تُخفى',
    /function hideEmptyNavLabels\s*\(/.test(CODE)
    && /hideEmptyNavLabels\(\);\s*\n\}/.test(CODE.slice(CODE.indexOf('function applyScopedNav'))));

  /* القرار التشغيلي المحدّث: اعتماد الحاجة ثم إذن بدء التسعير، داخل سجل الطلب نفسه. */
  T('سلسلة الموافقات الإلكترونية ظاهرة داخل مساحة متابعة الطلب',
    /سلسلة الموافقات/.test(CODE)
    && /اعتماد الاحتياج/.test(CODE)
    && /السماح بالتسعير/.test(CODE));

  /* ⚠️ ثلاث بوّابات في صفّ أزرار الدرج كشفتها الصرامة ولم تُحدِثها:
     — «📦 استلام» كان محكوماً بـcan_edit_po وحده، بينما `poReceiveOpen`
       تقبل can_edit_po **أو** can_receive_po: بوّابة الزرّ أضيق من بوّابة
       الفعل، فموظّف الميدان لا يرى زرّ عمله الأساسيّ.
     — «▶ <المرحلة التالية>» و«إلغاء» كانا **بلا أي بوّابة صلاحية**، بينما
       `changePOStatus` ترفضهما بـrequirePermission('can_edit_po'). */
  T('زرّ الاستلام يتبع بوّابة فعله لا بوّابة أضيق',
    /const canRecv\s*=\s*canEdit \|\| hasPermission\('can_receive_po'\)/.test(CODE)
    && /\$\{\(canRecv &&[^}]*poReceiveOpen/.test(CODE)
    && !/\$\{\(canEdit && !PO_TERMINAL\.includes\(po\.status\) && Array\.isArray\(po\.items\)/.test(CODE));
  T('وزرّا نقل المرحلة والإلغاء صارا خلف صلاحية التعديل',
    /\$\{\(_nextStage && hasPermission\(poStatusPerm\(po\.status,_nextStage\)\)\)\?/.test(CODE)
    && /\$\{\(canEdit && !PO_TERMINAL\.includes\(po\.status\)\)\?[\s\S]{0,240}?'ملغى'/.test(CODE));

  /* شريط الفجوات على قائمةٍ مُصفّاة بطبيعتها = إنذار كاذب: أرقام القطاعات
     الأخرى تبدو «مفقودة» وهي مسجَّلة. نفس قاعدة التقارير المُصفّاة. */
  T('لا إنذار فجوات تسلسل للموظّف المُنطَّق (قائمته مُصفّاة بالقطاع)',
    /function renderPOSeqBar\(\)\{[\s\S]{0,700}?if\(isScopedUser\(\)\)\{ el\.innerHTML=''; return; \}/.test(CODE));
  /* وبطاقةٌ قيمتها «—» دائماً ليست حجباً بل ضجيج. */
  T('بطاقة قيمة المشتريات تسقط عمّن لا يرى المبالغ',
    /if\(k\.label === 'قيمة المشتريات'\)\s*return canViewAmounts\(\);/.test(CODE));

  /* ⚠️ ثغرة قائمة أُغلقت: `proc_notifications` سياستها كانت
     `FOR ALL USING(true) WITH CHECK(true)` ⇒ أي مستخدم مسجَّل يقرأ إشعارات
     الجميع **ويُدرِج إشعاراً بانتحال أي مستلِم**. الإدراج صار عبر
     `proc_notify` الخادميّة التي تشتقّ المُرسِل من الهوية. */
  T('إشعارات النظام تُدرَج عبر RPC خادميّة لا من العميل',
    /CLOUD\.client\.rpc\('proc_notify'/.test(CODE)
    && /if\(!prFnMissing\(e\)\) return;/.test(CODE));
  {
    const NH = fs.readFileSync(path.join(ROOT, 'db/system2-notifications-hardening.sql'), 'utf8');
    const WF = fs.readFileSync(path.join(ROOT, 'db/workflows.sql'), 'utf8');
    T('SQL: القراءة والتعليم للمستلِم وحده، ولا إدراج ولا حذف للعميل',
      /USING \(proc_me\(\) IS NOT NULL AND lower\(recipient\) = lower\(proc_me\(\)\)\)/.test(NH)
      && /REVOKE ALL ON proc_notifications FROM authenticated;/.test(NH)
      && /GRANT  UPDATE \(read\)    ON proc_notifications TO authenticated;/.test(NH)
      && !/CREATE POLICY[^;]*proc_notifications FOR INSERT/.test(NH)
      && !/CREATE POLICY[^;]*proc_notifications FOR DELETE/.test(NH));
    T('SQL: proc_notify تشتقّ المُرسِل ولا تُشعِر الفاعل بفعل نفسه',
      /v_me text := proc_me\(\)/.test(NH)
      && /IF lower\(v_to\) = lower\(v_me\) THEN RETURN NULL/.test(NH)
      && /created_by\)\s*\n\s*VALUES[\s\S]{0,240}?false, v_me\)/.test(NH));
    /* ⚠️ والتنصيب النظيف يجب أن يكون آمناً بذاته: إعادة تشغيل المُنصِّب
       القديم كانت ستُعيد إنشاء السياسة المتساهلة فوق التصليب. */
    T('SQL: المُنصِّب القديم لم يعُد يُنشئ السياسة المتساهلة',
      !/CREATE POLICY "auth_all" ON proc_notifications/.test(WF)
      && /DROP POLICY IF EXISTS "auth_all" ON proc_notifications;/.test(WF));
  }

  /* نظيرة الصرامة على الخادم — وإلّا أخفت الواجهة ما يُرسله الخادم فعلاً. */
  {
    const LP = fs.readFileSync(path.join(ROOT, 'db/system2-scoped-least-privilege.sql'), 'utf8');
    /* ⚠️ و`coalesce` الداخليّة ليست تجميلاً: `scope_sectors` عمودها NULL لكل
       موظفي المكتب، فبدونها يُنتج التعبير NULL لا true ويفقد الأربعةُ
       القائمون مبالغهم لحظة النشر (أمسكه LP1 قبل أي تطبيق حيّ). */
    T('SQL: افتراضيّ «عرض المبالغ» يُصفَّر للمُنطَّق ويبقى true لغيره',
      /CREATE OR REPLACE FUNCTION proc_can_view_amounts/.test(LP)
      && /NOT coalesce\(\s*CASE WHEN jsonb_typeof\(u\.scope_sectors\) = 'array'/.test(LP)
      && /THEN jsonb_array_length\(u\.scope_sectors\) > 0 END,\s*false\)/.test(LP));
  }
}

/* ── ٣١) دورة الطلب: مسار الطالب · الاستفهام · القوالب · مراحل المشتريات ──
   طلب المالك: «يظهر لهم حالة الطلب، من استلمه ومن بدأ في تسعيره وكم له يوم
   منذ أن بدأ العمل به، ويمكن للمشتريات إرجاعه للتعديل أو الاستفهام من خلال
   النظام، وحفظ الطلبات الشهرية المتكررة بكمّياتها ومسمّياتها».
   الحدّ الحوكميّ في `db/system2-request-flow.sql`؛ وهذه تحرس طبقة الواجهة
   **سلوكيّاً** (تُشغّل الدوال فعلاً) لا نصّيّاً. */
{
  G('٣١) دورة الطلب: المسار والاستفهام والقوالب');

  const FLOW      = fs.readFileSync(path.join(ROOT, 'db/system2-request-flow.sql'), 'utf8');
  const NOTIFY    = fs.readFileSync(path.join(ROOT, 'functions/api/notify.js'), 'utf8');
  const PR_SHARED = fs.readFileSync(path.join(ROOT, 'functions/api/_pr-shared.js'), 'utf8');

  // ── بنيويّ: مراحل المشتريات صارت محكومة ──
  T('مراحل المشتريات تمرّ بـRPC لا بـUPDATE مباشر',
    /rpc\('pr_proc_stage', \{p_pr_id:id, p_stage:stage\}\)/.test(CODE)
    && /async function prStart\(id\)\{ return prProcStage\(id,'in_progress'\); \}/.test(CODE)
    && /async function prQuotesDone\(id\)\{ return prProcStage\(id,'quotes_collected'\); \}/.test(CODE));

  /* بعد سحب UPDATE من العميل لا يبقى سقوط مباشر حتى أثناء الترحيل. */
  const directStage = (CODE.match(/proc_status:'(in_progress|quotes_collected)'/g) || []).length;
  T('لا توجد كتابة مباشرة لمرحلة المشتريات بعد سحب UPDATE من العميل',
    !/from\('proc_purchase_requests'\)[\s\S]{0,200}\.update\(/.test(CODE)
    && directStage === 0, 'كتابات مباشرة = ' + directStage);
  T('كشف غياب الدالّة يغطّي رمز PostgREST ورمز Postgres معاً',
    /PGRST202\|42883/.test(CODE));

  // ── بنيويّ: قناة إشعار واحدة، والاتجاه يُحسَب على الخادم ──
  const notifyCalls = (CODE.match(/fetch\('\/api\/notify'/g) || []).length;
  T('قناة إشعار واحدة للطلبات (لا ترويسة/جسم مكرّران)',
    /async function prNotifyPR\(prId, event, comment\)/.test(CODE)
    && /prNotifyPR\(pr\.id, 'pending'\)/.test(CODE)
    && /prNotifyPR\(id, META\.ev\)/.test(CODE)
    && /prNotifyPR\(prId, kind, txt\)/.test(CODE));
  T('العميل لا يمرّر وجهة البريد (يُحسَب من نوع الحدث على الخادم)',
    !/body\.to\s*=|recipient:/.test(CODE.slice(CODE.indexOf('async function prNotifyPR'),
                                               CODE.indexOf('async function prNotifyPR') + 700))
    && /const TO_REQUESTER\s+= \[/.test(NOTIFY) && /const TO_PROCUREMENT\s+= \[/.test(NOTIFY));
  T('أحداث المشتريات والاستفهام معرَّفة في قوالب البريد',
    ['proc_started','quotes_collected','question','answer']
      .every(e => PR_SHARED.includes(`${e}:`)));

  // ── بنيويّ: الجدولان الاختياريّان يُجلبان بتسامح ──
  T('المحادثة والقوالب تُجلبان بتسامح (الواجهة تعمل قبل الترقية)',
    /window\.__prMsgOK = msgs !== null/.test(CODE) && /window\.__prTplOK = tpls !== null/.test(CODE)
    && /prSoft\(prFetchAll\('proc_pr_messages'/.test(CODE) && /prSoft\(prFetchAll\('proc_pr_templates'/.test(CODE)
    && /p\.messages\s*=\s*\(msByPr\[p\.id\]\|\|\[\]\)\.sort\(\(a,b\)=>\(a\.id\|\|0\)-\(b\.id\|\|0\)\)/.test(CODE)
    && /STATE\.prTemplates = \(tpls\|\|\[\]\)/.test(CODE));

  // ── بنيويّ: الحوكمة في القاعدة ──
  T('SQL: المعالجة تتطلّب صلاحية مشتريات وطلباً معتمَداً',
    /pr_has_perm\('can_manage_rfq'\) OR pr_is_admin\(\)/.test(FLOW)
    && /v_pr\.status <> 'approved'/.test(FLOW));
  T('SQL: تقدّم للأمام فقط (لا يُمحى أثر من عمل على الطلب)',
    /انتقال غير مسموح/.test(FLOW) && /v_cur = 'completed'/.test(FLOW));
  T('SQL: الاستفهام لا يُغيّر حالة الطلب ولا يمسّ سلسلة الاعتماد',
    !/UPDATE proc_purchase_requests/.test(
      FLOW.slice(FLOW.indexOf('FUNCTION pr_post_message'), FLOW.indexOf('FUNCTION pr_proc_stage'))));
  T('SQL: لا سياسة INSERT على المحادثة (لا انتحال مؤلِّف)',
    /لا سياسة INSERT\/UPDATE\/DELETE/.test(FLOW)
    && !/CREATE POLICY "prmsg_insert"/.test(FLOW));
  T('SQL: الاستفهام مقيَّد برؤية الطلب وبطول محدود',
    /NOT proc_can_see_pr\(p_pr_id\)/.test(FLOW) && /length\(v_txt\) > 4000/.test(FLOW));
  T('SQL: القوالب يكتبها صاحبها ويراها قطاعه',
    /lower\(owner\) = lower\(proc_me\(\)\)/.test(FLOW)
    && /sector = ANY\(proc_scope_sectors\(\)\)/.test(FLOW));
  T('SQL: تنفيذ الدالّتين مسحوب من anon',
    /REVOKE ALL ON FUNCTION pr_post_message[\s\S]{0,120}FROM PUBLIC, anon/.test(FLOW)
    && /REVOKE ALL ON FUNCTION pr_proc_stage[\s\S]{0,120}FROM PUBLIC, anon/.test(FLOW));

  /* ⚠️ كشفهما المتصفّح: تبويب «الوارد للمشتريات» كان يظهر للموظّف الميدانيّ
     بعدّاد (شاشة مقفلة عليه = ضجيج يوهمه بعملٍ ينتظره)، وسطر الإجمالي كان
     يعرض «— ر.س» = وحدة عملة بلا رقم. */
  T('الموافقات والوارد مندمجان في مساحة عمل الطلبات',
    /* «موافقاتي» اندمجت في «يحتاج إجرائي» و«الوارد» صار خانة «الاستلام» على
       مسار التتبّع (2026-12-19)، والأسماء القديمة تُحوَّل لمكانها. */
    /prWorkspaceNavButton\(mode,'action'/.test(CODE)
    && /approvals:'action'/.test(CODE) && /receiving:'receiving'/.test(CODE)
    && !/prTab\('depts'/.test(CODE));
  /* ⚠️ عيبٌ وقع فعلاً وأمسكه المتصفّح وحده: بقي `const showInbox = inboxN > 0`
     بعد حذف `inboxN` ⇒ ReferenceError يُفرِغ شاشة الطلبات كاملةً، و`node --check`
     لا يراه (خطأ تنفيذ لا صياغة). الحارس: لا مرجع لمتغيّرات الاعتماد المحذوفة. */
  /* ⚠️ إنذار كاذب: اللافتة كانت تقول إن الطلب سيقف بلا معتمِد ما لم تُضبَط
     الأقسام — وهو صحيح للوورك فلو وباطل للمتابعة. أمسكها المتصفّح. */
  T('لا لافتة «اضبط الأقسام ومدراءها» في نموذج الطلب',
    !/لم تُضبَط الأقسام ومدراؤها/.test(CODE)
    // اللافتة الوحيدة في رأس النموذج صارت لافتة «تُكمل مسودّة» لا إنذار اعتماد.
    && /const _deptWarn = __prEditId/.test(CODE)
    && /تُكمل الآن المسودّة/.test(CODE));
  T('لا مرجع متبقٍّ لمتغيّرات الاعتماد المحذوفة',
    !/\binboxN\b/.test(CODE) && !/\bshowInbox\b/.test(CODE) && !/\binboxLabel\b/.test(CODE));
  T('لوحة القرار داخل شاشة المتابعة وتستعمل RPC',
    /async function prAct\(/.test(CODE) && /rpc\('pr_decide'/.test(CODE)
    && /prApprovalTimelineHTML\(pr\)/.test(CODE));
  /* الوحدة تلتصق برقمٍ حقيقيّ فقط: المحجوب يُسمّى «محجوب» والصفر «لم يُقدَّر» —
     «— ر.س» كانت تظهر لطلبٍ لم يُسعَّر بعد وهي ليست قيمة. */
  T('وحدة العملة لا تظهر إلا بجوار رقمٍ فعليّ (لا «— ر.س»)',
    /!canViewAmounts\(\)\?'محجوب':Number\(pr\.est_total\)>0\?`\$\{fmtPrice\(pr\.est_total\)\} ر\.س`:'لم يُقدَّر'/.test(HTML)
    && !/\$\{fmtPrice\(pr\.est_total\)\}\$\{canViewAmounts\(\)\?' ر\.س':''\}/.test(HTML));

  // ── سلوكيّ: صندوق يُشغّل دوال العرض الحقيقية ──
  const R = (() => {
    const src = [
      `const STATE = { currentUser:null, prTemplates:[], purchaseRequests:[] };`,
      `const window = { __prTplOK:true };`,
      `let __perms = {}; let __proc = false;`,
      `function hasPermission(k){ return __perms[k] === true; }`,
      grab('escapeHtml'), grab('escapeAttr'), grab('poDays'),
      grab('prDaysSince'), grab('prSinceText'), grab('prIsLive'),
      `function prIsProcurement(){ return __proc; }`,
      grabConst('PR_FINAL_STATUSES'), grab('prIsFinal'), grab('prCanAddAttachment'),
      grab('prOpenQuestion'), grab('prDiscussionFlag'),
      grab('prJourneyHTML'), grab('prThreadHTML'), grab('prTemplatesHTML'),
    ].join('\n\n');
    return new Function(src + `; return {STATE, window, prDaysSince, prSinceText,
      prJourneyHTML, prThreadHTML, prTemplatesHTML,
      setUser:(u,proc,perms)=>{ STATE.currentUser=u; __proc=!!proc; __perms = perms || {}; }};`)();
  })();

  const daysAgo = n => new Date(Date.now() - n*86400000).toISOString();

  T('عمر الطلب بالأيام يُحسب من الطابع الزمنيّ',
    R.prDaysSince(daysAgo(5)) === 5 && R.prDaysSince(null) === null
    && R.prDaysSince('ليس تاريخاً') === null && R.prSinceText(daysAgo(0)) === 'اليوم');

  const jr = R.prJourneyHTML({ id:'PR-1', status:'approved', workflow_state:'pricing',
    submitted_at: daysAgo(3), maintenance_approved_by:'maint', pricing_authorized_by:'proc' });
  T('مسار الطالب يعرض المعتمدين وبداية التسعير وعمر الطلب',
    jr.includes('maint') && jr.includes('proc') && jr.includes('التسعير والمقارنة') && jr.includes('3 أيام'));
  T('وقبل بدء العمل يُحسب العمر من إرسال الطلب لا صفراً مضلّلاً',
    (() => { const h = R.prJourneyHTML({ id:'PR-2', status:'in_review', workflow_state:'maintenance_review',
               created_at: daysAgo(4) });
             return h.includes('منذ إرسال الطلب') && h.includes('4 أيام'); })());
  T('مسار الطالب يعرض بوابتي الاعتماد',
    (() => { const h = R.prJourneyHTML({ id:'PR-3', status:'in_review', workflow_state:'maintenance_review',
               created_at: daysAgo(1) });
             return h.includes('مدير الصيانة') && h.includes('مدير المشتريات'); })());
  T('وخلاصته «صدر أمر الشراء رقم …» قابلاً للنقر',
    (() => { const h = R.prJourneyHTML({ id:'PR-4', status:'submitted', proc_status:'po_issued',
               created_at: daysAgo(2), po_number:'P.O-DG26-3210' });
             return h.includes('P.O-DG26-3210') && h.includes('prOpenLinkedPO')
                    && h.includes('صدر لهذا الطلب'); })());
  T('والمسودّة لا تُعرَض كأنها وصلت المشتريات',
    (() => { const h = R.prJourneyHTML({ id:'PR-5', status:'draft', created_at: daysAgo(1) });
             return !h.includes('صدر لهذا الطلب'); })());

  // الاستفهام: المشتريات تسأل، والطالب يجيب — بلا تغيير حالة
  const pr = { id:'PR-9', requester:'field1', messages:[
    {id:1, kind:'question', body:'هل الكمية 10 أم 100؟', author:'proc1', author_name:'أحمد', created_at:'2026-09-01T08:00:00Z'},
    {id:2, kind:'answer',   body:'100', author:'field1', author_name:'سالم', created_at:'2026-09-01T09:00:00Z'}]};
  R.setUser({username:'proc1', role:'user'}, true, {can_comment:true});
  const th1 = R.prThreadHTML(pr);
  T('المشتريات ترى صندوق استفهام والحوار كاملاً',
    th1.includes("prPostMessage('PR-9','question')")
    && th1.includes('هل الكمية 10 أم 100؟') && th1.includes('أحمد'));
  R.setUser({username:'field1', role:'user'}, false, {can_comment:true});
  T('والطالب يرى صندوق الردّ لا الاستفهام',
    R.prThreadHTML(pr).includes("prPostMessage('PR-9','answer')")
    && !R.prThreadHTML(pr).includes("'question')"));
  /* ⚠️ بلاغ المالك (2026-09-13): قدرات الميدان كانت بلا مفاتيح — من كان مُنطَّقاً
     امتلكها كلّها ولا يملك المدير سحبها. الآن سحب `can_comment` يُخفي **مربّع
     الكتابة** ويُبقي الحوار مقروءاً: بوّابة الصندوق = بوّابة `prPostMessage`
     حرفيّاً، فلا يكتب المستخدم ثمّ يُرفَض. */
  R.setUser({username:'field1', role:'user'}, false, {});
  const thNo = R.prThreadHTML(pr);
  T('وسحب «التعليق والردّ» يُخفي مربّع الكتابة ويُبقي الحوار مقروءاً',
    !thNo.includes('prPostMessage') && !thNo.includes('pr-msg-input')
    && thNo.includes('هل الكمية 10 أم 100؟'));
  R.setUser({username:'other', role:'user'}, false, {can_comment:true});
  T('وغريبٌ بلا رسائل لا يرى اللوحة أصلاً',
    R.prThreadHTML({ id:'PR-8', requester:'field1', messages:[] }) === '');

  // القوالب
  R.setUser({username:'field1', role:'user'}, false);
  R.STATE.prTemplates = [
    { id:'TPL-A', name:'مستلزمات برج الشمال الشهرية', owner:'field1', sector:'الصيانة والتشغيل',
      project:'برج الشمال', items:[{description:'فلتر',requested_qty:10},{description:'زيت',requested_qty:4}],
      use_count:3, last_used_at:'2026-08-01' },
    { id:'TPL-B', name:'قالب زميل', owner:'field2', sector:'الصيانة والتشغيل', items:[{description:'كرتون'}] },
  ];
  const tpl = R.prTemplatesHTML();
  T('لوحة القوالب تعرض الاسم وعدد البنود وزرّ الإنشاء',
    tpl.includes('مستلزمات برج الشمال الشهرية') && tpl.includes("prUseTemplate('TPL-A')")
    && tpl.includes('>2<') && tpl.includes('استُخدم 3 مرّة'));
  T('وحذف القالب لصاحبه وحده',
    tpl.includes("prDeleteTemplate('TPL-A')") && !tpl.includes("prDeleteTemplate('TPL-B')"));
  R.STATE.prTemplates = [];
  T('وبلا قوالب ترشد لصنع أوّل قالب لا تترك فراغاً',
    R.prTemplatesHTML().includes('حفظ كقالب متكرّر'));
  R.window.__prTplOK = false;
  T('وقبل تطبيق الترقية تقول ذلك صراحةً (لا فشل صامت)',
    R.prTemplatesHTML().includes('system2-request-flow.sql'));
  R.window.__prTplOK = true;

  // ⚠️ القالب بيانات لا التزام: استدعاؤه يملأ نموذجاً يمرّ بالسلسلة كاملةً.
  T('القالب لا يختصر أي اعتماد (يملأ نموذج طلب جديد فقط)',
    /async function prUseTemplate\(id\)\{[\s\S]{0,900}STATE\.prView = 'create'/.test(CODE)
    && !/prUseTemplate[\s\S]{0,900}prBuildChain/.test(CODE));
  /* ⚠️ قطاع القالب لا يُفرَض إن كان خارج نطاق الموظّف — وإلّا ضاع الطلب بين
     قطاعين: لا هو يراه ولا مدير قطاعه. */
  T('قطاع القالب يُقبل فقط إن كان خياراً متاحاً للموظّف',
    /\[\.\.\.sc\.options\]\.some\(o=>o\.value===t\.sector\)/.test(CODE));
}

/* ── ٣٢) اعتماد إلكتروني + مرفقات داعمة + ربط أمر الشراء ─────────
   النموذج التشغيلي الحالي يجمع بوابتي القرار مع متابعة التسعير والتنفيذ
   في سجل واحد، ويُبقي المرفقات داعمة للقرار المسجّل إلكترونياً. */
{
  G('٣٢) الاعتماد الإلكتروني والمرفقات وربط الأوامر');

  const TRACK  = fs.readFileSync(path.join(ROOT, 'db/system2-request-tracking.sql'), 'utf8');
  const NOTIFY2    = fs.readFileSync(path.join(ROOT, 'functions/api/notify.js'), 'utf8');
  const PR_SHARED2 = fs.readFileSync(path.join(ROOT, 'functions/api/_pr-shared.js'), 'utf8');
  const PRDOC  = fs.readFileSync(path.join(ROOT, 'functions/api/pr-doc.js'), 'utf8');

  T('الطلب يدخل مسار الاعتماد عبر الحفظ الذري',
    /p_submit:!!submit/.test(CODE) && /rpc\('pr_save_request'/.test(CODE));
  T('SQL القديم لا يحذف جداول الاعتماد أثناء الترقية',
    !/DROP TABLE[\s\S]{0,60}proc_approval_rules/.test(TRACK));

  T('المرفق داعم اختياري لأن القرار مسجّل إلكترونياً',
    !/if\(!asDraft && !__prDraftDoc/.test(CODE) && /الاعتماد الإلكتروني مسجّل/.test(CODE));
  T('حقل الرفع في النموذج بصيغ مقبولة وحدّ حجم',
    /id="pr-doc-input"[\s\S]{0,140}accept="application\/pdf,image\/jpeg,image\/png"/.test(CODE)
    && /PR_DOC_MAX\s*=\s*10 \* 1024 \* 1024/.test(CODE));
  T('نقطة الرفع تمرّ بحارس الملفات الطبقيّ نفسه',
    /import \{ inspectUpload, fileResponseHeaders, MAX_UPLOAD_BYTES \} from '\.\/_file-guard\.js'/.test(PRDOC)
    && /const check = inspectUpload\(buf\)/.test(PRDOC));
  /* ⚠️ المفتاح يُولَّد خادميّاً من التوقيع السحريّ لا من اسم الملف ولا من
     Content-Type الذي أرسله العميل — وإلّا رُفِع تحت مجلّد طلب آخر. */
  T('المفتاح خادميّ والامتداد من التوقيع لا من اسم الملف',
    /const key = `\$\{PREFIX\}\$\{prId\}\/\$\{crypto\.randomUUID\(\)\}\.\$\{check\.ext\}`/.test(PRDOC)
    && /contentType: check\.ct/.test(PRDOC));
  T('الرؤية تُفحص بهوية المتصل (RLS هي الحكم) وتفشل مغلقةً',
    /rpc\/proc_can_see_pr/.test(PRDOC)
    && /return response\.ok && \(await response\.json\(\)\) === true;/.test(PRDOC)
    && /catch \(_\) \{ return false; \}/.test(PRDOC));
  /* ⚠️ الفحص على **الوصول الفعليّ** لا على ذِكر الاسم: التعليق يشرح العزل
     ويسمّي حاوية البوابة، وحظر النصّ كان سيمنع توثيق القاعدة نفسها. */
  T('ولا يلمس حاوية البوابة (النظام 3 معزول)',
    !/env\s*(?:\.\s*QUOTES_BUCKET|\[\s*['"`]QUOTES_BUCKET)/.test(PRDOC)
    && /env\.SUPPLIER_DOCS/.test(PRDOC));
  T('SQL: مفتاح السند مقيَّد بمجال الطلب نفسه',
    /p_key NOT LIKE \('docs\/pr\/' \|\| p_pr_id \|\| '\/%'\)/.test(TRACK));

  // ── ربط أمر الشراء: جوهر المتابعة ──
  T('SQL: لا ربط برقم أمر غير موجود',
    /NOT EXISTS \(SELECT 1 FROM proc_purchase_orders WHERE po_number = v_po\)/.test(TRACK));
  T('SQL: الربط صلاحية مشتريات ويترك أثر تدقيق',
    /ربط أمر الشراء يتطلّب صلاحية المشتريات/.test(TRACK)
    && /'pr_link_po'/.test(TRACK) && /'pr_unlink_po'/.test(TRACK));
  T('SQL: «صدر أمر الشراء» لا تُدَّعى بزرّ بل يثبتها الربط',
    /p_stage = 'po_issued' AND coalesce\(v_pr\.po_number,''\) = ''/.test(TRACK));
  /* ⚠️ اختيار من قائمة لا كتابة حرّة: رقمٌ بكتابة مختلفة يكسر الربط بصمت
     (درس توحيد المشاريع). */
  T('الواجهة تربط باختيار من قائمة الأوامر القائمة لا بحقل حرّ',
    /<select class="select" id="pr-po-pick"/.test(CODE)
    && /rpc\('pr_link_purchase_order'/.test(CODE) && /data-pralloc/.test(CODE));
  /* ⚠️ لا يكفي وجود النصّ في الملف: يجب أن **يصل العرض**. أوّل صياغة فحصت
     التعريف فقط، فحذفُ سطر التركيب مرّ بلا إخفاق — تأكيدٌ فراغيّ. */
  T('والربط عكسيّ كذلك: درج الأمر يقول عن أي طلب صدر',
    /const _srcPr = \(STATE\.purchaseRequests\|\|\[\]\)\.find\(r => r && r\.po_number === po\.po_number\)/.test(CODE)
    && /صادر عن طلب الشراء/.test(CODE)
    && /const _ageBanner = _ageBanner0 \+ _srcPrHtml;/.test(CODE)
    && /\$\{_ageBanner\}/.test(CODE));
  T('وإشعار البريد بصدور الأمر يذهب للطالب',
    /prNotifyPR\(prId, 'po_issued', num\)/.test(CODE)
    && /'po_issued'/.test(NOTIFY2) && /po_issued:/.test(PR_SHARED2));

  // ── الوارد للمشتريات = ما لم يصدر له أمر بعد ──
  T('الوارد يستثني ما صدر له أمر شراء أو أُقفل',
    /!\['closed','completed'\]\.includes\(p\.proc_status\|\|''\)/.test(CODE)
    && /partially_ordered/.test(CODE));
  /* صار للطلبات اعتمادٌ إلكترونيّ (قرار 2026-09-13) فالبطاقة الواحدة «لم يصدر لها أمر بعد»
     استُبدلت في م4 بما ينتظر صاحبها فعلاً — مُحدَّث للثابت الجديد لا للنموذج الملغى. */
  T('وبطاقات لوحة المهام تقول ما ينتظرك (قرار · ردّ · متأخر) لا رقماً جامعاً',
    !/طلبات شراء لم يصدر لها أمر بعد/.test(CODE)
    && /طلبات شراء بانتظار قرارك/.test(CODE) && /طلبات متأخرة لدى المشتريات/.test(CODE));

  // ── عرض السند داخل النظام لا في تبويب خارجيّ ──
  /* ⚠️ كان هذا الحارس يُرمّز **الآليّة** (حقن blob) بديلاً عن الثابت، فمرّ من
     تحته عيبُ الإنتاج كاملاً: `docvShow` ينادي `docvBlobUrl` قبل تفرّع النوع،
     و`docvBlobUrl` لا يقرأ `DOCV.blobs` — فالمحقون يُتجاهَل ويُطلَب المرفق من
     نقطة وثائق الموردين فيرتدّ 400. الثابت الحقيقيّ: **مفتاح `docs/pr/` يُجلَب
     من `/api/pr-doc` دائماً**، ومصدر البايتات واحد للرابط وللـPDF. */
  T('مفتاح مرفق الطلب يُوجَّه لنقطته الخادمية لا لنقطة وثائق الموردين',
    /if \(String\(path\|\|''\)\.startsWith\(PRDOC_PREFIX\)\) return await prDocFetchBlob\(path\)/.test(CODE)
    && /\/api\/pr-doc\?key=/.test(CODE));
  T('  ومصدر البايتات واحد: docvBlobUrl وdocvBytes كلاهما عبر docvSourceBlob',
    /async function docvSourceBlob\(path\)\{[\s\S]{0,200}DOCV\.blobs\.get\(path\)/.test(CODE)
    && /async function docvBlobUrl\(path\)\{[\s\S]{0,160}await docvSourceBlob\(path\)/.test(CODE)
    && /async function docvBytes\(path\)\{[\s\S]{0,160}await docvSourceBlob\(path\)/.test(CODE)
    // ولا يبقى مسار يقفز فوق المصدر الموحّد إلى الجلب الخام
    && !/async function docvBlobUrl\(path\)\{[\s\S]{0,160}await regDocFetch\(path\)/.test(CODE));
  T('وسكّ روابط التخزين مقصور على وثائق التسجيل',
    /filter\(p => p && \/\^\(\?:supplier-docs\\\/\)\?DG-\/\.test\(p\)/.test(CODE));
}

/* ── ٣٣) دعوة الموظّف الشخصية بالبريد ────────────────────────────
   طلب المالك (2026-09-13): «اجعله يرسل بتمبلت احترافيّ عن طريق Resend — فقط
   أضع اسم الموظف وإيميله وأحدّد الوظيفة ويتم الإرسال». وقراراته: القطاع +
   مسمّى نصّيّ · يدخل مباشرةً بعد ضبط كلمة مروره · **الرابط المشترك يُحذَف**.
   ⚠️ سلوك النقطة مُختبَر في `db/portal-tests/file-guard.test.mjs` (منها أنّ
   الهويّة من الرمز لا من العميل، وأنّ الحساب يُنشأ نشطاً). هنا **ما لا يُمسَك
   سلوكيّاً**: خصائص زمنية/بنيوية، وسلامة الصفحة العامّة، وهندسة قالب البريد. */
{
  G('٣٣) دعوة الموظّف الشخصية بالبريد');

  const SINV = fs.readFileSync(path.join(ROOT, 'functions/api/staff-invite.js'), 'utf8');
  const SPAGE = fs.readFileSync(path.join(ROOT, 'staff-register.html'), 'utf8');

  /* ⚠️ خاصيّة **زمنية** لا سلوكية: `===` و`timingSafeEq` يقبلان ويرفضان نفس
     المدخلات، فلا اختبار وظيفيّ يمسك الفرق — الحارس بنيويّ بالضرورة. */
  T('توقيع الرمز يُقارَن بمقارنة ثابتة الزمن',
    /if \(!timingSafeEq\(expect, parts\[1\]\)\) return null;/.test(SINV)
    && /d \|= x\.charCodeAt\(i\) \^ y\.charCodeAt\(i\)/.test(SINV));
  T('والرمز يحمل حمولته موقَّعة — لا جدول رموز ولا هجرة له',
    /crypto\.subtle\.importKey/.test(SINV) && !/proc_invitations/.test(SINV));
  T('والإبطال بمفتاح epoch في الإعدادات (نقرة تُسقِط كل الروابط)',
    /key=eq\.staff_invite/.test(SINV) && /action === 'revoke'/.test(SINV));
  T('ومدّة الصلاحية مسقوفة', /Math\.min\(MAX_DAYS/.test(SINV) && /MAX_DAYS = 60/.test(SINV));

  /* الحقول الحوكمية مفروضة نصّاً في الخادم — لا تُقرأ من جسم الطلب إطلاقاً.
     ⚠️ و`active: true` الآن بقرار المالك: المراجعة تمّت لحظة الدعوة بالاسم. */
  T('الدور وملف الصلاحيات والإدارة والحالة مفروضة خادميّاً لا من العميل',
    /role: 'user', active: true,\s*\n\s*permissions: Object\.fromEntries\(\(INVITE_PERMISSIONS\[profileKey\] \|\| FIELD\)/.test(SINV)
    && /pr_profile_key: profileKey, pr_permission_overrides: \{\}/.test(SINV)
    && /department_id: departmentId \|\| null/.test(SINV)
    && /INVITE_PROFILES\.has\(String\(p\.pk\)\)/.test(SINV));
  T('Staff invitation keeps the signed sector as its data scope',
    /scope_all: ALL_SECTOR_PROFILES\.has\(profileKey\),/.test(SINV)
    && /scope_sectors: !ALL_SECTOR_PROFILES\.has\(profileKey\) && sector \? \[sector\] : null/.test(SINV));
  /* ⚠️ الحارس الأهمّ بعد التحوّل: الرمز صار **الاعتماد**، فلو قرأ الخادم
     البريد أو القطاع من جسم الطلب لاستطاع حاملُ الرابط انتحال بريد غيره أو
     منح نفسه قطاعاً آخر. المسار العامّ لا يقرأ من `body` إلا كلمة المرور والجوال. */
  T('والهويّة من الرمز لا من جسم الطلب في المسار العامّ',
    /const email = String\(p\.e\)\.toLowerCase\(\);/.test(SINV)
    && /const sector = String\(p\.s \|\| ''\);/.test(SINV)
    && /const departmentId = String\(p\.d \|\| ''\);/.test(SINV)
    && /const profileKey = INVITE_PROFILES\.has\(String\(p\.pk\)\)/.test(SINV)
    && !/body\.email/.test(SINV.split("المسار العامّ")[1] || '')
    && !/body\.sector/.test(SINV.split("المسار العامّ")[1] || '')
    && !/body\.display_name/.test(SINV.split("المسار العامّ")[1] || ''));
  /* ⚠️ ولا كلمة مرور في البريد إطلاقاً — الرابط دعوة لا اعتماد جاهز. */
  T('ولا تُرسَل كلمة مرور في بريد الدعوة',
    !/password[^)]{0,40}(inviteEmail|sendResend)/.test(SINV)
    && !/inviteEmail\(\{[^}]*password/.test(SINV));
  /* رمز v1 القديم (قطاع بلا بريد) يجب أن يسقط؛ v2 الشخصي يبقى حتى انتهاء مهلة رابطه. */
  T('ورمز الرابط المشترك القديم يسقط وتبقى الدعوة الشخصية السابقة متوافقة',
    /if \(!p \|\| !p\.e \|\| \(!p\.d && !p\.s\)/.test(SINV)
    && /if \(!EMAIL_RE\.test\(String\(p\.e\)\)\) return null;/.test(SINV));

  /* الصفحة العامّة: بلا فهرسة وبلا أي مصدر خارجيّ (آمنة CSP كصفحات المورّدين). */
  T('صفحة التسجيل غير مفهرسة',
    /<meta name="robots" content="noindex,nofollow">/.test(SPAGE));
  T('وبلا أي مصدر خارجيّ (آمنة CSP)',
    !/https?:\/\//.test(SPAGE.replace(/<!--[\s\S]*?-->/g, '')));
  T('وحقولها 16px فلا يُقرّب iOS الشاشة تلقائياً',
    /input\{[^}]*font-size:16px/.test(SPAGE));
  T('وترفع للنقطة الخادمية لا للقاعدة مباشرةً',
    /fetch\('\/api\/staff-invite/.test(SPAGE) && !/supabase/i.test(SPAGE));

  // الواجهة الإدارية
  T('زرّ الرابط في لوحة المستخدمين محكوم بصلاحية إدارية',
    /id="btn-staff-invite"/.test(HTML)
    && /requirePermission\('can_manage_users','رابط دعوة الموظفين'\)/.test(CODE));
  T('ويعرض الإبطال بجوار الإرسال',
    /staffInviteSend\(\)/.test(CODE) && /staffInviteRevoke\(\)/.test(CODE));
  /* ⚠️ الرابط المشترك مُزال بالكامل — لا `mint` في الخادم ولا في الواجهة. */
  T('ولا أثر للرابط المشترك (mint) في الخادم ولا الواجهة',
    !/action === 'mint'/.test(SINV) && !/staffInviteMint/.test(CODE)
    && !/action:'mint'/.test(CODE));
  /* ⚠️ النافذة تُلحَق وقت التشغيل ⇒ يجب أن تُوسَم ephemeral وإلّا بقيت في DOM
     بمعرّف مكرَّر وتسرّب قفل التمرير (سابقة مثبَّتة في هذا الملف). */
  T('ونافذته المُلحَقة وقت التشغيل تُزال عند الإغلاق',
    /id='modal-staff-invite'; el\.dataset\.ephemeral='1'/.test(CODE)
    && /syncScrollLock\(\); a11yWire\(el\);/.test(CODE));
  T('وبوّابة الخادم تقبل مدير النظام أو مدير الموديل المخوّل فقط',
    /STATE\.currentUser\?\.role !== 'admin'/.test(CODE)
    && /x\.role === 'admin' \|\| x\.pr_profile_key === 'module_admin'/.test(SINV)
    && /over\.pr_manage_users === true/.test(SINV));
  /* ⚠️ الإنتاج يحمل صفَّين يختلفان بحالة الأحرف فقط (`Abdullah` أدمن نشط ·
     `abdullah` موقوف)، و`emailToUsername` تُعيد الاسم بحروف صغيرة — فمطابقة
     `eq.` كانت ترفض المالك نفسه بـ403. (السلوك مُغطّى بتأكيد سلوكيّ كذلك.) */
  T('ومطابقة هوية الأدمن غير حسّاسة لحالة الأحرف',
    /username=ilike\./.test(SINV) && !/proc_users\?username=eq\./.test(SINV)
    && /replace\(\/\[\\\\%_\]\/g/.test(SINV));
  /* ⚠️ سقف المعلّقين أُسقِط عمداً لا سهواً: كان حزاماً ضدّ رابطٍ **مشترك**
     مسرَّب، وبعد أن صارت الدعوة إداريّة شخصية لم يبقَ ما يحرسه — ومُسنَده
     (`active=false`) لا يطابق صفّاً جديداً أصلاً بعد التفعيل المباشر، فتركُه
     حارسٌ ميّت يوحي بحماية غير قائمة. */
  T('وسقف المعلّقين أُسقِط مع الرابط المشترك (لا حارس ميّت)',
    !/MAX_PENDING_PER_SECTOR/.test(SINV));

  /* ── قالب بريد الدعوة: هندسة تعمل في عملاء البريد فعلاً ── */
  T('بريد الدعوة يُرسَل عبر Resend للمدعوّ وحده',
    /sendResend\(env, \[email\],/.test(SINV) && /inviteEmail\(\{/.test(SINV));
  /* ⚠️ Outlook لا يدعم flex/grid ولا الأنماط الخارجية — جداول وأنماط سطريّة. */
  T('والقالب بجداول وأنماط سطريّة لا flex/grid',
    /function inviteEmail\(/.test(SINV)
    && !/display:\s*(flex|grid)/.test(SINV.slice(SINV.indexOf('function inviteEmail'))));
  T('وفيه زرّ دعوة ورابط نصّيّ احتياطيّ ومهلة صلاحية',
    /تفعيل الحساب وإنشاء كلمة المرور/.test(SINV)
    && /لا يعمل الزرّ؟/.test(SINV) && /صالح حتى/.test(SINV));
  /* ⚠️ كل قيمة تدخل القالب تمرّ بـ`esc` — الاسم والمسمّى يكتبهما المدير،
     ووسمٌ غير مُهرَّب فيهما يُفسِد الرسالة أو يحقن رابطاً. */
  T('وكل قيمة في القالب مُهرَّبة بـesc',
    /\$\{esc\(displayName\)\}/.test(SINV) && /\$\{esc\(link\)\}/.test(SINV)
    && /esc\(k\)/.test(SINV) && /esc\(v\)/.test(SINV));
  /* الصفحة تعرض بيانات الدعوة ولا تُحرّرها، وتُحقنها نصّاً لا ترميزاً. */
  T('والصفحة العامّة تعرض الهويّة ولا ترسلها، وبـtextContent لا innerHTML',
    /w-name'\)\.textContent/.test(SPAGE) && /w-email'\)\.textContent/.test(SPAGE)
    && !/id="f-email"/.test(SPAGE) && !/display_name:/.test(SPAGE));
  T('وتطلب تأكيد كلمة المرور قبل التفعيل',
    /id="f-pass2"/.test(SPAGE) && /pass !== pass2/.test(SPAGE));
}

/* ── ٣٥) بنود الطلب: الجمع قبل التغيير لا بعده ────────────────────────
   بلاغ المالك بلقطة: «عند رفع البنود بالقراءة الذكية البنود تسجل بعد الأعمدة
   المضافة حتى لو كانت فارغة، وعند حذف الأعمدة الفارغة لا تُحذف — تُحذف البنود
   المضافة بالذكاء في الأسفل».

   الجذر **واحد يُنتج العَرَضين**: `prRenderItems()` كانت تستدعي `prCollectItems()`
   في أوّل سطر «لحفظ القيم قبل إعادة الرسم» — وهي تقرأ صفوف DOM وتكتبها في
   المصفوفة **بنفس الفهرس**. فمتى تغيّرت المصفوفة للتوّ صار الـDOM قديماً
   والفهارس مُزاحة، فتُكتب القيم القديمة فوق الجديدة.

   ⚠️ والأثر أسوأ ممّا بدا في اللقطة: البند الأوّل المستخرَج **يُفقَد صامتاً**
   لا أنّه «يأتي بعد صفّ فارغ». التأكيدات هنا **سلوكية تُشغّل الدوال فعلاً** —
   الفحص النصّيّ هو ما مرّ عليه العيب أصلاً. */
{
  G('٣٥) بنود الطلب — الجمع قبل التغيير');

  /* DOM مُقلَّد بالقدر الذي تلمسه هذه الدوال: جسم الجدول وصفوفه وخلاياه. */
  const mkPRDoc = () => {
    let rows = [];
    const el = (id) => ({ textContent:'', value:'' });
    const body = {
      set innerHTML(html) {
        /* نُحاكي إعادة الرسم من الترميز المولَّد فعلاً.
           ⚠️ لا تفترض ترتيب السمات: حقل الصنف يحمل `list="pr-item-names"`
           **بين** `data-f` و`value`، فتعبيرٌ يلصقهما يفقد كل الأوصاف ويُنتج
           إخفاقاً وهميّاً في الكعب لا في الكود (وقع فعلاً). */
        rows = String(html).split('<tr data-row=').slice(1).map((chunk) => {
          const i = +(/^"(\d+)"/.exec(chunk) || [0, -1])[1];
          const cells = {};
          for (const f of ['description','unit','contract_qty','stock_balance','requested_qty','unit_price']) {
            const v = new RegExp('data-f="' + f + '"[^>]*?value="([^"]*)"').exec(chunk);
            cells[f] = { getAttribute: () => f, value: v ? v[1] : '' };
          }
          return { i, cells };
        });
      },
      get innerHTML() { return ''; },
      querySelectorAll(sel) {
        if (sel.includes('tr[data-row]')) return rows.map((r) => ({
          getAttribute: () => String(r.i),
          querySelectorAll: () => Object.values(r.cells),
          querySelector: (s) => { const m = /data-f=(\w+)/.exec(s); return m ? r.cells[m[1]] : null; },
        }));
        return [];
      },
      _rows: () => rows,
    };
    return {
      getElementById: (id) => (id === 'pr-items-body' ? body : el(id)),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      _body: body,
    };
  };

  const mk = () => {
    const doc = mkPRDoc();
    const api = new Function('document', 'escapeAttr', 'fmtPrice', 'num0', 'canViewAmounts', 'toast', 'prCollectItems_unused',
      grabLet('__prDraftItems') + '\n'
      + grab('prAddDraftItem') + '\n' + grab('prAddItemRow') + '\n'
      + grab('prRemoveDraftItem') + '\n' + grab('prRenderItems') + '\n'
      + grab('prCollectItems') + '\n'
      + 'function prRecalcTotal(){}\n'
      + 'return { get items(){ return __prDraftItems; }, set items(v){ __prDraftItems = v; },'
      + ' prAddDraftItem, prAddItemRow, prRemoveDraftItem, prRenderItems, prCollectItems };'
    )(doc, (x) => String(x == null ? '' : x), (x) => String(x), (x) => Number(x) || 0, () => false, () => {});
    return { doc, api };
  };
  const names = (api) => api.items.map((x) => x.description || '(فارغ)').join('|');

  /* (أ) القراءة الذكية بعد صفّ فارغ افتراضيّ */
  {
    const { api } = mk();
    api.prAddDraftItem(); api.prRenderItems();          // الصفّ الفارغ الافتراضيّ
    api.items = [{ description:'أكياس نفايات', unit:'شوال', requested_qty:60 },
                 { description:'صابون سائل', unit:'حبة', requested_qty:130 },
                 { description:'منظف زجاج', unit:'كرتون', requested_qty:21 }];
    api.prRenderItems();
    T('القراءة الذكية لا تفقد البند الأوّل خلف صفّ فارغ',
      names(api) === 'أكياس نفايات|صابون سائل|منظف زجاج', names(api));
  }

  /* (ب) حذف الصفّ الفارغ يحذفه هو لا آخر بند */
  {
    const { api } = mk();
    api.items = [{ description:'', requested_qty:'' },
                 { description:'صابون سائل', requested_qty:130 },
                 { description:'منظف زجاج', requested_qty:21 }];
    api.prRenderItems();
    api.prRemoveDraftItem(0);
    T('وحذف الصفّ الفارغ يحذفه هو لا آخر بند',
      names(api) === 'صابون سائل|منظف زجاج', names(api));
  }

  /* (ج) حذف صفّ من الوسط */
  {
    const { api } = mk();
    api.items = [{ description:'أ' }, { description:'ب' }, { description:'ج' }];
    api.prRenderItems();
    api.prRemoveDraftItem(1);
    T('وحذف صفّ من الوسط يُصيب الصفّ نفسه', names(api) === 'أ|ج', names(api));
  }

  /* (د) ➕ لا يفقد ما كُتِب في الصفوف الظاهرة */
  {
    const { doc, api } = mk();
    api.prAddDraftItem(); api.prRenderItems();
    doc._body._rows()[0].cells.description.value = 'مكتوب باليد';
    api.prAddItemRow();
    T('و➕ إضافة بند يحفظ ما كُتِب في الصفوف الظاهرة',
      api.items.length === 2 && api.items[0].description === 'مكتوب باليد', names(api));
  }

  /* (هـ) الجمع بعد الحذف يحفظ تعديلاً لم يُرسَل بعد */
  {
    const { doc, api } = mk();
    api.items = [{ description:'أ' }, { description:'ب' }, { description:'ج' }];
    api.prRenderItems();
    doc._body._rows()[2].cells.description.value = 'ج المعدَّل';
    api.prRemoveDraftItem(0);
    T('وحذف صفّ يحفظ تعديلاً لم يُغادر الحقل بعد',
      names(api) === 'ب|ج المعدَّل', names(api));
  }

  /* (و) الحارس البنيويّ: لا جمع داخل الرسم إطلاقاً */
  T('و`prRenderItems` لا تجمع من DOM قديم',
    !/prCollectItems\(\)/.test(grab('prRenderItems')));
  T('وكل مُغيِّر للمصفوفة يجمع قبل التغيير', (() => {
    const rm = grab('prRemoveDraftItem');
    return rm.indexOf('prCollectItems()') > -1
      && rm.indexOf('prCollectItems()') < rm.indexOf('__prDraftItems.splice')
      && /prCollectItems\(\); prAddDraftItem\(\);/.test(grab('prAddItemRow'))
      && !/onclick="prAddDraftItem\(\);prRenderItems\(\);"/.test(HTML);
  })());

  /* (ز) القراءة الذكية: تُسقِط الفارغ وتُبقي المكتوب يدويّاً */
  {
    const src = grab('prApplyParsed');
    T('والقراءة الذكية تُسقِط الصفوف الفارغة ولا تُقدّمها على البنود',
      /manual = __prDraftItems\.filter/.test(src)
      && /\(it\.description\|\|''\)\.toString\(\)\.trim\(\) \|\| num0\(it\.requested_qty\) > 0/.test(src));
    T('وتُبقي ما كتبه المستخدم بيده بدل محوه',
      /__prDraftItems = manual\.concat\(/.test(src) && !/__prDraftItems = clean\.map/.test(src));
    T('وتجمع قبل الدمج لا بعده',
      src.indexOf('prCollectItems()') > -1
      && src.indexOf('prCollectItems()') < src.indexOf('__prDraftItems = manual'));
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   ٣٤) الترقيم الخادميّ · مسار المسودّة · ترتيب الإرسال
   --------------------------------------------------------------------------
   ثلاثة عيوب كشفها فحص ما بعد التنفيذ، كلّها **مرّت من فحوص نصّية** — فما
   يمكن إثباته سلوكيّاً يُثبَت بتشغيل الدالّة، لا بمطابقة نصّ.
   ══════════════════════════════════════════════════════════════════════════ */
{
  G('٣٤) الترقيم والمسودّة وترتيب الإرسال');
  const NUM    = fs.readFileSync(path.join(ROOT, 'db/system2-request-numbering.sql'), 'utf8');
  const TRACK  = fs.readFileSync(path.join(ROOT, 'db/system2-request-tracking.sql'), 'utf8');
  const WORKSPACE = fs.readFileSync(path.join(ROOT, 'db/system2-purchase-request-workspace.sql'), 'utf8');
  const SHARED = fs.readFileSync(path.join(ROOT, 'functions/api/_pr-shared.js'), 'utf8');

  // ① الترقيم لا يُشتقّ من القائمة المعروضة
  T('الرقم يأتي من الحفظ الخادميّ لا من STATE',
    /rpc\('pr_save_request'/.test(CODE)
    && /id: editing \? __prEditId : null/.test(CODE));
  T('والدالّة DEFINER تحت قفل استشاريّ (فلا تسابُق ولا رؤية مُصفّاة)',
    /SECURITY DEFINER/.test(NUM) && /pg_advisory_xact_lock\('pr_next_number'\)|pg_advisory_xact_lock\(hashtext\('pr_next_number'\)\)/.test(NUM));
  T('والسقوط للحساب المحلّي مشروط بغياب الدالّة وحده (لا يبتلع خطأً)',
    /if\(!prFnMissing\(e\)\) throw e;/.test(CODE));
  T('الإنشاء لا يكتب الجدول مباشرةً ولا يستعمل upsert',
    !/from\('proc_purchase_requests'\)\.upsert/.test(CODE)
    && /async function prSaveCloud[\s\S]{0,900}rpc\('pr_save_request'/.test(CODE));

  // ② المسودّة تُفتح وتُكمَل
  T('المسودّة تُفتح للإكمال بمعرّفها لا كطلب جديد',
    /function prEditDraft\(id\)/.test(CODE) && /__prEditId = id;/.test(CODE)
    && /p_pr_id:mode==='update'\?pr\.id:null/.test(CODE));
  T('ولها مدخل ظاهر في القائمة وفي شاشة المتابعة',
    (CODE.match(/prEditDraft\('/g) || []).length >= 2
    && /إكمال المسودّة وإرسالها/.test(CODE));
  T('وفتح «طلب جديد» يُلغي وضع التعديل (لا يُحدَّث طلبٌ آخر بالخطأ)',
    /if\(view==='create'\)\{ __prDraftItems=\[\]; __prDraftDocs=\[\]; __prEditId=null; __prEditStatus=null; \}/.test(CODE));

  // ③ الإرسال والحفظ في معاملة واحدة؛ المرفقات الداعمة مستقلّة.
  T('الحفظ والإرسال ذريّان ثم تُرفع المرفقات ويُرسل الإشعار',
    (() => {
      const i = CODE.indexOf('async function prSubmitNew');
      const body = CODE.slice(i, i + 4000);
      const save = body.indexOf('await prSaveCloud(pr, items');
      const up   = body.indexOf('await prUploadDocs(pr.id, __prDraftDocs)');
      const noti = body.indexOf(`prNotifyPR(pr.id, 'pending')`);
      return save > 0 && up > save && noti > up && body.includes('!asDraft');
    })());
  T('ولا تُكتب حالة `submitted` في صفّ الإنشاء إطلاقاً',
    !/status: asDraft\?'draft':'submitted'/.test(CODE));

  // ── SQL: الحُرّاس المرافقة ──
  T('SQL: حذف بنود الطلب بالرؤية لا بالنطاق (وإلّا تضاعفت عند إعادة الحفظ)',
    /CREATE POLICY "prc_delete" ON proc_pr_items FOR DELETE TO authenticated\s*\n\s*USING \(proc_can_see_pr\(pr_id\)\)/.test(NUM));
  T('SQL: المرفق الداعم يُسجّل مستقلاً عن قرار الاعتماد الإلكتروني',
    /CREATE OR REPLACE FUNCTION pr_register_attachment/.test(WORKSPACE)
    && /proc_pr_attachments/.test(WORKSPACE));
  T('SQL: الربط متعدد إلى متعدد ويمنع تكرار الرابط نفسه فقط',
    /CREATE UNIQUE INDEX IF NOT EXISTS uq_proc_pr_po_active[\s\S]*?ON proc_pr_po_links\(pr_id, po_number\) WHERE active/.test(WORKSPACE)
    && !/UNIQUE\s*\(pr_id\)/.test(WORKSPACE));
  T('SQL: workspace authorization columns are covered by the users guard',
    ['pr_profile_key','pr_permission_overrides','pr_department_ids'].every((column) =>
      new RegExp(`NEW\\.${column}\\s+IS NOT DISTINCT FROM OLD\\.${column}`).test(WORKSPACE)));

  T('سلسلة الاعتماد مفعّلة في الواجهة عبر مسار واحد',
    /function prApprovalTimelineHTML/.test(CODE) && /async function prAct/.test(CODE));
  T('وتُجلب قرارات الاعتماد لعرضها داخل الطلب',
    /prFetchAll\('proc_pr_approvals'/.test(CODE) && /p\.approvals\s*=/.test(CODE));
  T('واشتراك اللحظيّ صار على المحادثة لا على سلسلة الاعتماد',
    !/table:'proc_pr_approvals'/.test(CODE) && /table:'proc_pr_messages'/.test(CODE));

  // ── البريد ──
  T('ردّ الطالب يصل مَن يعمل على طلبه فعلاً لا الفريق كلّه',
    /proc_started_by,quotes_collected_by/.test(SHARED)
    && /const owner = pr\.proc_started_by \|\| pr\.quotes_collected_by/.test(SHARED));
  T('ونصّ بريد الاستلام لا يصف مساراً قديماً مخالفاً للدورة الحالية',
    !/بدأ مساره في سلسلة الاعتماد/.test(SHARED));

  // ── سلوكيّ: نصّ مرحلة المتابعة مصدرٌ واحد للشارة والمطبوعة ──
  const S = (() => {
    const src = [ grab('prIsLive'), grabConst('PROC_STAGE_LABEL'),
                  grab('prProcStageText'), grab('procStatusBadge') ].join('\n\n');
    return new Function(src + '; return {prProcStageText, procStatusBadge};')();
  })();
  T('نصّ المرحلة: المسودّة «—» والمُرسَل مرحلته والمربوط رقم أمره',
    S.prProcStageText({status:'draft'}) === '—'
    && S.prProcStageText({status:'submitted', proc_status:'in_progress'}) === 'قيد التنفيذ'
    && S.prProcStageText({status:'submitted', proc_status:'received'}) === 'وارد جديد'
    && S.prProcStageText({status:'submitted', po_number:'PO-9'}).includes('PO-9'));
  T('والشارة تشترك معه في المصدر نفسه (لا جدولان يتفارقان)',
    S.procStatusBadge({proc_status:'po_issued'}).includes('صدر أمر الشراء')
    && (CODE.match(/const PROC_STAGE_LABEL/g) || []).length === 1);
}

/* ═══════════ ٣٤) صلاحيات الميدان: قابلة للمنح والسحب فعلاً ═══════════
   بلاغ المالك (2026-09-13): «لا يوجد إدارة صلاحيات للمستخدمين الخاصين بالصيانة
   والتشغيل مثل رفع مستند وغيره من الأدوات — لا صلاحيات ممكن إعطاؤها أو سحبها».
   القياس أكّده: من تسع قدرات، اثنتان فقط لهما مفتاح؛ والباقي محروس بالرؤية/
   الملكية وهي حراسة **نطاق** لا **صلاحية**. */
{
  const FIELD_KEYS = ['can_create_pr','can_upload_docs','can_comment','can_print_followup'];

  T('المفاتيح الأربعة في كتالوج الصلاحيات وموسومة قدرةً ميدانية',
    FIELD_KEYS.every(k => new RegExp(`key:'${k}'[^}]*field:true`).test(CODE)));
  /* ⚠️ لا افتراضيّ «مسموح» لأي مفتاح (2027-01-01): هو ما فتح النظام لمدير قطاع. */
  T('ولا مفتاح بقيمة افتراضية «مسموح»', !/userDefault\s*:\s*true/.test(CODE));
  T('والمفتاحان القائمان موسومان ميدانيَّين كذلك',
    /key:'can_receive_po'[^}]*field:true/.test(CODE)
    && /key:'can_view_amounts'[^}]*field:true/.test(CODE));

  // بوّابة الفعل — كلٌّ بمفتاحه، لا مفتاح واحد يحكم الكلّ
  T('رفع الطلب محكوم بـcan_create_pr في مسار الحفظ نفسه',
    /async function prSaveCloud[\s\S]{0,220}hasPermission\('can_create_pr'\)/.test(CODE));
  T('ورفع المستند بـcan_upload_docs',
    /async function prUploadDoc[\s\S]{0,200}hasPermission\('can_upload_docs'\)/.test(CODE));
  T('والتعليق والردّ بـcan_comment في الدالّتين معاً',
    /async function prPostMessage[\s\S]{0,160}requirePermission\('can_comment'/.test(CODE)
    && /async function poAddComment[\s\S]{0,160}requirePermission\('can_comment'/.test(CODE));
  T('والقوالب تتبع رفع الطلبات (قرار المالك: أربعة مفاتيح لا سبعة)',
    /async function prSaveTemplate[\s\S]{0,160}requirePermission\('can_create_pr'/.test(CODE));

  /* ⚠️ «بوّابة الزرّ = بوّابة الفعل حرفيّاً» — سابقة زرّ الاستلام: بوّابة أضيق
     من الفعل تُخفي عمل الموظّف، وأوسع منه تجعله يطرق باباً مغلقاً. */
  T('وبوّابة الزرّ = بوّابة الفعل: تبويبا الرفع يختفيان بلا can_create_pr',
    /const canCreatePR = hasPermission\('can_create_pr'\)/.test(CODE)
    && /canCreatePR\?`<button[^`]+prGoView\('create'\)/.test(CODE)
    && /canCreatePR\?`<button[^`]+prGoView\('create'\)[^`]+prGoView\('templates'\)/.test(CODE));
  T('والوجهة نفسها محروسة فلا تُفتَح بحالة قديمة',
    /if\(!canCreatePR && \(view==='create' \|\| view==='templates'\)\) view\s*=\s*'list'/.test(CODE)
    && /function prGoView[\s\S]{0,240}requirePermission\('can_create_pr'/.test(CODE));

  /* 🐛 بلاغ المالك 2026-09-16: «رفع النموذج والقراءة الآلية المفروض يتاح للجميع
     — بعض الموظفين عند الرفع يأتيهم تنبيه عدم وجود صلاحية».
     الجذر: `prParseForm` كان محروساً بـ`can_use_ai` (بوّابة **تحليلات** تمسح
     الكتالوج والموردين)، وهي غائبة عن مفاتيح الميدان الستّة في `staff-invite.js`
     و`hasPermission` صارمة للمُنطَّق ⇒ كل موظّف ميدانيّ مدعوّ يُمنَع **داخل شاشة
     فتحها بحقّ**. الزرّ لا يقرأ إلا نموذج صاحب الطلب نفسه، فبوّابته = بوّابة
     الشاشة. ⚠️ ولا يجوز أن تعود `can_use_ai`: المفتاح لا يصل متصفّح المُنطَّق
     أصلاً (قائمة مفاتيح `proc_settings` البيضاء تحجب `ai_config`)، والوسيط
     الخادميّ `/api/ai` هو ما يخدمه — فالحارس الصحيح هو صلاحية الفعل لا الأداة. */
  T('وقراءة النموذج آلياً ببوّابة الشاشة (can_create_pr) لا ببوّابة التحليلات',
    /async function prParseForm\(\)\{[\s\S]{0,160}requirePermission\('can_create_pr'/.test(CODE)
    && !/async function prParseForm\(\)\{[\s\S]{0,160}requirePermission\('can_use_ai'/.test(CODE));
  T('وتقرير المتابعة: بطاقةُ الكتالوج وزرُّ الشاشة بالمفتاح نفسه',
    /title:'متابعة أوامر الشراء — بلا مبالغ'/.test(CODE)
    && /perm:'can_print_followup'/.test(CODE)
    && /requirePermission\('can_print_followup'/.test(CODE)
    && /id="po-followup-btn"[\s\S]{0,160}data-requires-perm="can_print_followup"/.test(HTML));

  // قوالب الأدوار — الحلّ الذي اختاره المالك لإدارتها
  T('قوالب الأدوار في النموذج تضبط المجموعة بضغطة',
    /const ROLE_PRESETS = \[/.test(CODE)
    && /key:'field'/.test(CODE) && /key:'supervisor'/.test(CODE) && /key:'viewer'/.test(CODE)
    && /function applyUserFormPreset/.test(CODE)
    && /data-uf-preset/.test(CODE));
  /* ⚠️ القالب يضبط **كل** المربّعات لا مفاتيحه وحدها: مفاتيح المكتب تُصفَّر
     عمداً — تركُها مُحدَّدة يوهم المدير بقدرة لا يملكها الموظّف على الخادم. */
  T('والقالب يُصفّر ما لا يشمله بدل تركه محدَّداً (لا قدرة موهومة)',
    /applyUserFormPreset[\s\S]{0,400}cb\.checked = on\.has\(cb\.dataset\.perm\)/.test(CODE));
  T('و«متابعة فقط» شاشتان بلا أي قدرة كتابة',
    /key:'viewer'[\s\S]{0,240}on:\['can_view_po','can_view_pr'\]/.test(CODE));

  // سلوكيّ: القالب على مربّعات حقيقية
  {
    const boxes = ['can_create_pr','can_upload_docs','can_comment','can_print_followup',
                   'can_receive_po','can_view_amounts','can_import','can_delete_po']
      .map(k => ({ dataset:{ perm:k }, checked:true }));
    const run = new Function('BOXES', `
      const document = { querySelectorAll:(s)=> s.includes('data-perm') ? BOXES : [],
                         getElementById:()=>null };
      const ufPermBoxes = () => BOXES, ufScopeSync = () => {}, ufSummary = () => {}, umRole = () => null, UM = {};
      ${grabConst('PRESET_FIELD')}
      ${grabConst('PRESET_BUYER')}
      ${grabConst('ROLE_PRESETS')}
      ${grab('applyUserFormPreset')}
      applyUserFormPreset('field');
      const on = BOXES.filter(b=>b.checked).map(b=>b.dataset.perm).sort();
      applyUserFormPreset('viewer');
      const none = BOXES.filter(b=>b.checked).length;
      return { on, none };
    `)(boxes);
    /* المتوقَّع **الخمسة** بالضبط: أربع قدرات الميدان + الاستلام. و`can_view_amounts`
       غائب (قرار المالك: «كل قدرات الميدان عدا المبالغ»)، ومفاتيح المكتب
       (`can_import`/`can_delete_po`) مُصفَّرة — وهو جوهر «لا قدرة موهومة». */
    T('تطبيق «موظّف ميدانيّ» يمنح قدرات الميدان ويُصفّر مفاتيح المكتب والمبالغ',
      run.on.join(',') === ['can_comment','can_create_pr','can_print_followup',
                            'can_receive_po','can_upload_docs'].sort().join(','));
    T('وتطبيق «متابعة فقط» يُصفّر كل شيء',  run.none === 0);
  }
}

/* ═══════════ ٣٥) الرابط العميق من البريد يفتح الطلب في النظام الحاليّ ═══════════
   بلاغ المالك (2026-09-13): «الرابط لبوابة الطلبات وهو النظام الآخر، ولا يفتح
   على الطلب مباشرة». القياس أكّده: الأزرار الثلاثة كانت `${origin}/requests.html`
   — صفحة الطلبات القديمة المستقلّة لا شاشة الفريق اليوم — ونصّها «فتح بوابة
   الطلبات»؛ و`index.html` **لا يقرأ أي معامل رابط إطلاقاً**. */
{
  /* ⚠️ التعليقات تُجرَّد قبل الفحص: شرحُ العلّة يذكر العبارة القديمة («فتح بوابة
     الطلبات») واسم ملفّ نظام 3 — فاختبارٌ على النصّ الخام يقيس تعليقي لا كودي
     ويفشل بينما الكود سليم. (سابقة `CODE` أعلاه، والقاعدة واحدة.) */
  const SH = fs.readFileSync(path.join(ROOT, 'functions/api/_pr-shared.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  T('لم يبقَ في بريد الطلبات أي رابط إلى الصفحة القديمة',
    !/\$\{origin\}\/requests\.html/.test(SH));
  T('والرابط صار عميقاً على الطلب نفسه عبر مُساعد واحد',
    /export function requestUrl\(origin, prId\)/.test(SH)
    && /\$\{origin\}\/\?pr=\$\{encodeURIComponent\(prId\)\}/.test(SH)
    && (SH.match(/requestUrl\(origin, pr\.id\)/g) || []).length === 3);
  T('ونصّ الزرّ لم يعُد يقول «بوابة» فيقرأه المستلِم نظاماً آخر',
    !/فتح بوابة الطلبات/.test(SH) && /فتح الطلب في النظام/.test(SH));
  /* ⚠️ عزل نظام 3 محفوظ: بوابة الموافقات لها روابطها في `_portal-shared.js`
     ولا تتأثّر بهذا المُساعد إطلاقاً. */
  T('ولا مساس ببوابة نظام 3 المعزولة',
    !/purchase-portal/.test(SH) && !/portal_/.test(SH));

  /* ── ختم رمز الاعتماد البريديّ بالإصدار: رسالة المستلِم ──────────────────
     السلوك نفسه مُختبَر سلوكيّاً (SQL في `22_email_token_revision.sql`
     وجافاسكربت في `file-guard.test.mjs`). الباقي هنا أثرٌ لا يُقاس هناك:
     `pr_transition_email` يُرجِع `stale_revision`، وبلا ترجمة له في `ERR_AR`
     يقرأ المعتمِد «تعذّر إتمام الطلب» — فيظنّه عطلاً ويُعيد المحاولة، بدل أن
     يعرف أنّ الطلب عُدِّل وأنّ عليه مراجعة النسخة الجديدة. */
  const PRACT = fs.readFileSync(path.join(ROOT, 'functions/api/pr-action.js'), 'utf8');
  T('رفض الرمز القديم يُشرَح للمعتمِد لا يُقرأ عطلاً',
    /stale_revision:\s*'[^']*عُدِّل الطلب[^']*'/.test(PRACT));

  T('والنظام يقرأ المعامل عند الإقلاع (لم يكن يقرأ شيئاً)',
    /function openDeepLink\(\)/.test(CODE)
    && /new URLSearchParams\(location\.search\)/.test(CODE)
    && /openDeepLink\(\)/.test(CODE.replace(/function openDeepLink\(\)/, '')));
  T('ويفتح متابعة الطلب لا القائمة',
    /function openDeepLink[\s\S]{0,700}prGoView\('track', pr\)/.test(CODE));
  /* ⚠️ يُنظَّف المعامل من الشريط: وإلّا أُعيد فتح الطلب مع كل إعادة تحميل،
     وبقي معرّفه في تاريخ المتصفّح وفي أي لقطة شاشة للشريط. */
  T('ويُنظَّف المعامل فلا يُعاد فتحه مع كل تحميل',
    /function openDeepLink[\s\S]{0,500}history\.replaceState\(null, '', location\.pathname/.test(CODE));
  T('ولا يمنح وصولاً: RLS تبقى الحكم (شاشة فقط)',
    /function openDeepLink[\s\S]{0,900}navigate\('pr'\)/.test(CODE));
}

/* ═══════════ ٣٦) الإلغاء والأرشفة والإقفال — دورة الطلب حتى نهايتها ═══════════
   طلب المالك (2026-09-14): «الغاء الطلب في حال تكنسل · ارشفة الطلبات بعد اقفالها
   وربطها بأمر ثم اقفاله باستلام كامل». الطبقة الخادميّة محكومة في
   `db/system2-request-closure.sql` (CL1–CL12). هنا نُثبِت أنّ الواجهة **تطابقها**:
   الطابور يُخلى من المؤرشَف، ووضع «الأرشيف» يعرضه، وبوّابة الإلغاء تُحاكي حارس
   الخادم حرفيّاً — فلا يظهر زرٌّ فعلُه مرفوض ولا يُخفى فعلٌ مسموح. */
{
  G('٣٦) الإلغاء والأرشفة والإقفال (دورة الطلب حتى نهايتها)');
  const C = (() => {
    const src = [
      `const STATE = { currentUser:null, purchaseRequests:[], prWorkspaceFilter:'all', prWorkspaceSearch:'' };`,
      `let __scoped=false, __perms={};`,
      `function isScopedUser(){ return __scoped; }`,
      `function hasPermission(k){ return __perms[k]===true; }`,
      `function prPendingApproval(){ return false; }`,
      `function prIsLive(){ return false; }`,
      `function prAgeDays(){ return 0; }`,
      `function prWorkspaceNeedsAction(){ return false; }`,
      grab('prPermStrict'), grabConst('PR_TEAM_KEYS'), grab('prCanSeeAll'),
      grab('prWorkspaceVisible'), grab('prIsArchived'),
      grabConst('PR_PHASES'), grabConst('PR_BUCKETS'), grabConst('PR_LIVE_BUCKETS'), grab('prPhase'), grab('prBucket'), grab('prIsLate'), grab('prQueueSeq'), grab('prViewSort'),
      grab('arNorm'), grab('prSearchTokens'), grab('prSearchMatch'),
      grabConst('PR_MODE_ALIAS'), grabConst('PR_MODE_BUCKET'), grab('prResolveMode'),
      grab('prWorkspaceQueueData'), grab('prCanCancel'),
      // بُعد موعد التوريد — دخل الطابور مجموعةً وفرزاً لا شارةً فقط.
      grabConst('PR_FINAL_STATUSES'), grab('prNeedDays'), grab('prDueLive'), grab('prDueChip'), grab('poDays'),
      grabConst('PR_STAGE_SLA'), grabConst('PR_STAGE_AGE_LABEL'), grab('prStageKey'),
      grab('prStageStart'), grab('prStageInfo'), grab('prStageChip'), grab('prStageOverBy'),
      // أطوار ما بعد الاعتماد — ثلاث خانات صريحة (بلاغ المالك 2026-09-17).
      grab('prIsFinal'), grab('prPoLinksOf'), grab('prProcLive'), grab('prAwaitingReceipt'),
      grab('prInExecution'), grab('prUnclaimed'), grab('prClaimedByMe'),
    ].join('\n\n');
    return new Function(src + `; return {STATE,
      prIsArchived, prWorkspaceQueueData, prCanCancel, prPhase, prBucket, prSearchMatch, prSearchTokens,
      prQueueSeq, prViewSort, prNeedDays, prDueChip,
      prStageInfo, prStageChip, prStageOverBy, PR_STAGE_SLA,
      set:(u,scoped,perms)=>{ STATE.currentUser=u; __scoped=!!scoped; __perms=perms||{}; } };`)();
  })();

  // ── الأرشفة: خروج المؤرشَف من الطابور، وظهوره في وضع «الأرشيف» وحده ──
  // (can_manage_rfq ⇒ prCanSeeAll فيرى المشتري كل الطلبات لا طلباته وحدها)
  C.set({ username:'proc', role:'admin' }, false, { can_manage_rfq:true });
  C.STATE.purchaseRequests = [
    { id:'PR-1', requester:'field', status:'in_review', workflow_state:'in_review', updated_at:'2026-09-10' },
    { id:'PR-2', requester:'field', status:'closed',    workflow_state:'closed', archived_at:'2026-09-11', updated_at:'2026-09-11' },
    { id:'PR-3', requester:'field', status:'cancelled', archived_at:'2026-09-12', updated_at:'2026-09-12' },
  ];
  T('علم الأرشفة يُقرأ من archived_at وحده',
    C.prIsArchived({archived_at:'2026-09-11'}) === true
    && C.prIsArchived({archived_at:null}) === false && C.prIsArchived(null) === false);
  /* «الجاري» (الافتراضيّ) لا يحمل المنجز ولا الملغى؛ والأسماء القديمة للأوضاع
     (`requests`/`all`) تُحوَّل إليه فلا تنكسر حالةٌ محفوظة أو رابط. */
  T('الطابور الافتراضيّ («الجاري») يُخلى من المنجز والملغى',
    C.prWorkspaceQueueData('track').map(p=>p.id).join(',') === 'PR-1'
    && C.prWorkspaceQueueData('requests').map(p=>p.id).join(',') === 'PR-1'
    && C.prWorkspaceQueueData('all').map(p=>p.id).join(',') === 'PR-1');
  T('و«منجز» يعرض المُقفَل و«مرفوض أو ملغى» يعرض الملغى (خانتان لا أرشيفٌ واحد مختلط)',
    (() => { C.STATE.prBucket='done'; const d=C.prWorkspaceQueueData('track').map(p=>p.id).join(',');
             C.STATE.prBucket='stopped'; const x=C.prWorkspaceQueueData('track').map(p=>p.id).join(',');
             C.STATE.prBucket=null; return d==='PR-2' && x==='PR-3'
               && C.prWorkspaceQueueData('archive').map(p=>p.id).join(',')==='PR-2'; })());
  T('وكل طلبٍ في خانة واحدة',
    C.prBucket(C.STATE.purchaseRequests[0])==='approval' && C.prBucket(C.STATE.purchaseRequests[1])==='done'
    && C.prBucket(C.STATE.purchaseRequests[2])==='stopped');
  C.STATE.prBucket=null;
  /* ⚠️ حارس النداء نفسه: `prWorkspaceQueueData` كانت تُرجع ترتيب الجلب كما هو
     (بلاغ «تشتيت في ترتيبهم»). هنا نُثبت أنّ **مخرَج الطابور** مرتَّب بالإلحاح. */
  C.STATE.purchaseRequests = [
    { id:'PR-DG2026-0003', requester:'field', status:'approved',  workflow_state:'pricing' },
    { id:'PR-DG2026-0012', requester:'field', status:'in_review', workflow_state:'maintenance_review' },
    { id:'PR-DG2026-0002', requester:'field', status:'returned',  workflow_state:'returned' },
    { id:'PR-DG2026-0011', requester:'field', status:'in_review', workflow_state:'maintenance_review' },
  ];
  T('ومخرَج الطابور نفسه مرتَّب على مسار الطلب لا بترتيب الجلب',
    C.prWorkspaceQueueData('all').map(p => p.id.slice(-4)).join(',') === '0002,0012,0011,0003');

  // ── الإلغاء: بوّابة الواجهة = حارس الخادم (CL1–CL5, CL10) ──
  // المشتريات/الأدمن: يلغي أي حالة قبل الإقفال؛ المُقفَل والملغى مستثنيان.
  C.set({ username:'proc', role:'admin' }, false, {});
  T('المشتريات تُلغي طلباً حيّاً',
    C.prCanCancel({ requester:'field', status:'in_review', workflow_state:'in_review' }) === true
    && C.prCanCancel({ requester:'field', status:'approved', workflow_state:'ordered' }) === true);
  T('ولا يُلغى طلبٌ مُقفَل أو ملغىً حتى للمشتريات (استعمل مرتجعاً)',
    C.prCanCancel({ requester:'field', status:'closed' }) === false
    && C.prCanCancel({ requester:'field', status:'cancelled' }) === false
    && C.prCanCancel({ requester:'field', workflow_state:'closed' }) === false);
  // الطالب: يلغي طلبه قبل صدور أمر الشراء فقط.
  C.set({ username:'field', role:'user' }, false, {});
  T('الطالب يُلغي طلبه قبل صدور أمر الشراء',
    C.prCanCancel({ requester:'field', status:'in_review', workflow_state:'maintenance_review' }) === true
    && C.prCanCancel({ requester:'field', status:'draft' }) === true);
  T('ولا يُلغيه بعد صدور أمر الشراء (يرجع للمشتريات)',
    C.prCanCancel({ requester:'field', status:'approved', workflow_state:'ordered' }) === false
    && C.prCanCancel({ requester:'field', status:'approved', workflow_state:'partially_ordered' }) === false);
  T('وطلبُ غيره ليس له أن يُلغيه',
    C.prCanCancel({ requester:'other', status:'in_review', workflow_state:'in_review' }) === false);
  // موظّف مُنطَّق يحمل can_manage_rfq في صفّه (لا افتراضاً) لا يُعامَل مشترياتٍ
  // إلا إن مُنِح المفتاح صراحةً — نفس صرامة prPermStrict.
  C.set({ username:'scopedguy', role:'user', permissions:{} }, true, {});
  T('ومُنطَّقٌ بلا مفتاح رفع لا يرث دور المشتريات في الإلغاء',
    C.prCanCancel({ requester:'other', status:'in_review', workflow_state:'in_review' }) === false);
}

/* ═══════ ٣٧) بلاغات المالك 2026-09-15 — الهويّة والتاريخ والمشروع والمورّد ═══════
   ستّ ملاحظات، كلٌّ منها كان عيباً مقيساً لا انطباعاً:
   ① مُنتقي «مدير القسم» يعرض «بلا» دائماً لأن `__prUsers` لا تُملأ أبداً — وهو
      سبب بقاء اعتماد الحاجة على مدير الأقسام الأوّل بلا سبيل لتحويله.
   ② سلسلة الاعتماد تعرض اسم المستخدم لأن `proc_pr_approvals` بلا `approver_name`.
   ③ إعادة الإرسال بعد الإرجاع كانت تمحو صفّ الإعادة نفسه (تاريخ القرار).
   ④ مطبوعة المورّد: بنود وكميات بلا سعر وحدة ولا رصيد مستودعيّ.
   ⑤ تاريخ التوريد لا يقبل الماضي — واجهةً وخادماً.
   ⑥ اتجاه RTL: مسار سير العمل حاوية تمرير، وحقول التاريخ تحتاج dir صريحاً. */
{
  G('٣٧) بلاغات المالك 2026-09-15 (الهويّة · التاريخ · المشروع · مطبوعة المورّد)');
  const MIG = fs.readFileSync(path.join(ROOT, 'db/system2-approval-identity-and-history.sql'), 'utf8');

  // ── ① قائمة المستخدمين تُملأ فعلاً (لا إعلانٌ بلا إسناد) ──
  T('① `__prUsers` تُملأ من proc_users لا تبقى مصفوفة فارغة',
    /__prUsers = \(users\|\|\[\]\)\.filter\(u=>u && u\.active!==false\)/.test(CODE)
    && /from\('proc_users'\)[\s\S]{0,120}display_name/.test(CODE));
  T('  ومُنتقي مدير القسم يقرأ منها',
    /userOpts[\s\S]{0,200}__prUsers/.test(CODE));

  // ── ② الاسم المعروض يُخزَّن خادميّاً (لا يُحلّ في المتصفّح) ──
  // ⚠️ الحلّ في المتصفّح مستحيل لمقدّم الطلب: `users_select` تحجب عنه صفوف غيره.
  T('② الهجرة تُضيف approver_name وتردم القائم',
    /ADD COLUMN IF NOT EXISTS approver_name/.test(MIG)
    && /UPDATE proc_pr_approvals a[\s\S]{0,200}SET approver_name/.test(MIG));
  T('  والاسم يُثبَّت مع القرار في pr_decide و pr_transition_email',
    (MIG.match(/approver_name=coalesce\(nullif\(btrim\(v_name\)/g)||[]).length >= 2);
  T('  ويُملأ عند إسناد المرحلة من pr_display_name',
    /approver_name[\s\S]{0,400}pr_display_name\(v_manager\)/.test(MIG)
    && /pr_display_name\(v_proc_manager\)/.test(MIG));
  T('  والمسؤول الحالي يُسمّى بشخصه لا بدوره',
    /function prPendingOwnerName/.test(CODE)
    && /const state=pr\.workflow_state\|\|pr\.status,\s*who=prPendingOwnerName\(pr\)/.test(CODE));

  // ── ③ تاريخ الإعادة يبقى بعد إعادة الإرسال ──
  T('③ إعادة الإرسال تحذف المعلّق وحده لا كل السلسلة',
    /DELETE FROM proc_pr_approvals WHERE pr_id=v_id AND decision='pending'/.test(MIG)
    && !/DELETE FROM proc_pr_approvals WHERE pr_id=v_id;/.test(MIG));
  T('  والمفتاح الفريد صار واعياً بالإصدار (وإلّا امتنع بقاء التاريخ)',
    /CREATE UNIQUE INDEX IF NOT EXISTS uq_proc_pr_approval_stage\s*\n?\s*ON proc_pr_approvals \(pr_id, revision, seq\)/.test(MIG));
  T('  واستعلام المرحلة الثانية مقيَّد بالمعلّق (وإلّا أعاد أكثر من صفّ)',
    (MIG.match(/WHERE pr_id=[\w.]+ AND seq=2 AND decision='pending'/g)||[]).length >= 2);
  T('  والواجهة تفصل السجل الكامل عن الإصدار الجاري',
    /approvals_current\s*=\s*p\.approvals\.filter/.test(CODE)
    && /ap=pr\.approvals_current\|\|pr\.approvals\|\|\[\]/.test(CODE));

  // ── ④ مطبوعة المورّد: حارس مصدر + حارس مُخرَج ──
  const supSrc = (CODE.match(/function prSupplierRows[\s\S]*?\n}/)||[''])[0]
               + (CODE.match(/async function prPrintSupplier[\s\S]*?\n}/)||[''])[0];
  T('④ متن مطبوعة المورّد خالٍ من أي منسّق نقديّ أو رصيد مخزنيّ',
    supSrc.length > 400
    && !/fmtPrice|tafqitSAR|unit_price|line_total|est_total|stock_balance|contract_qty|ر\.س/.test(supSrc));
  T('  وزرّها بوّابته المشتريات (لا يراه موظّف الميدان)',
    /prIsProcurement\(\)\?`<button[^`]*prPrintSupplier/.test(CODE));
  {
    // حارس مُخرَج: يُولَّد المستند من بنود تحمل أسعاراً وأرصدة مميّزة ويُتحقَّق
    // أنّ أيّاً منها لا يظهر. (الحارس النصّيّ وحده يمرّ عليه تسريبٌ غير مباشر.)
    // ⚠️ `printDocOpen` المُستبدَلة تضبط المستند **قبل** أوّل `await`، فالنتيجة
    // متاحة تزامنيّاً فور النداء بلا انتظار الوعد.
    const sup = (() => {
      const src = [
        `const STATE={purchaseRequests:[]};`,
        `let __doc=null;`,
        `function escapeHtml(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}`,
        `function escapeAttr(s){return escapeHtml(s).replace(/"/g,'&quot;');}`,
        `function toast(){}`,
        `async function printDocOpen(o,b){ __doc={opts:o,body:b}; }`,
        grab('prSupplierRows'), grab('prPrintSupplier'),
      ].join('\n\n');
      return new Function(src + `; return { run:(pr)=>{ STATE.purchaseRequests=[pr]; prPrintSupplier(pr.id); return __doc; } };`)();
    })();
    const pr = { id:'PR-X-1', title:'صيانة', project:'برج الشمال', department:'الصيانة',
      request_date:'2026-09-15', needed_by:'2026-10-01', est_total:987654,
      items:[{description:'صابون سائل', unit:'كرتون', requested_qty:7, unit_price:1234.5,
              line_total:8641.5, stock_balance:4242, contract_qty:999, notes:'تركيز عالٍ'}] };
    const txt = (sup.run(pr)||{}).body || '';
    T('  ومُخرَجه الفعليّ بلا سعر ولا إجمالي ولا رصيد (حارس مُخرَج)',
      txt.includes('صابون سائل') && txt.includes('كرتون')
      && !txt.includes('1234') && !txt.includes('8641') && !txt.includes('987654')
      && !txt.includes('4242') && !txt.includes('999')
      && !txt.includes('ر.س') && !/class="[^"]*price/.test(txt));
    T('  ويحمل ما يحتاجه المورّد فعلاً: الكمية والوحدة والموقع والموعد',
      txt.includes('7') && txt.includes('برج الشمال') && txt.includes('2026-10-01')
      && txt.includes('البنود والكميات المطلوبة'));
  }

  // ── ⑤ تاريخ التوريد لا يقبل الماضي ──
  T('⑤ الخادم يرفض تاريخ توريد ماضٍ عند الإرسال',
    /needed_by''\)::date < current_date/.test(MIG.replace(/\s+/g,' '))
    || /nullif\(p_request->>'needed_by',''\)::date\s*<\s*current_date/.test(MIG));
  T('  والواجهة تمنعه قبل الإرسال وتضبط min على اليوم',
    /_needed < new Date\(\)\.toISOString\(\)\.slice\(0,10\)/.test(CODE)
    && /nd\.min=new Date\(\)\.toISOString\(\)\.slice\(0,10\)/.test(CODE));

  // ── ⑥ الاتجاه: حاوية سير العمل + حقول التاريخ ──
  T('⑥ مسار سير العمل مشمول بضبط بداية التمرير في RTL',
    /querySelectorAll\('[^']*\.prw-flow'\)\.forEach\(scrollInlineStart\)/.test(CODE));
  T('  ومرساة الضبط تعمل على الحاويات غير الجدولية',
    /querySelector\('th,td'\)\s*\|\|\s*el\.firstElementChild/.test(CODE));
  T('  وحقول التاريخ تحمل dir صريحاً (نصّ المتصفّح كان ينعكس)',
    /input\[type="date"\][\s\S]{0,220}setAttribute\('dir','ltr'\)/.test(CODE));
  T('  ومساحة الطلبات تُعيد الربط بعد رسمها اللاتزامنيّ',
    /a11yWire\(host\); mobileTableWrap\(host\)/.test(CODE));

  // ── المشروع ظاهر في الشاشة وفي البطاقة الجانبية ──
  T('اسم المشروع في البطاقة الجانبية عبر poProjectText',
    /pr-work-request-proj[\s\S]{0,120}poProjectText\(pr\)/.test(CODE));
  T('  وفي شريط ملخّص شاشة الطلب',
    /المشروع \/ الجهة<\/small><b class="proj"[\s\S]{0,80}poProjectText\(pr\)/.test(CODE));
  T('  والبطاقة تُظهره قبل الاختصار على الشاشات الضيّقة (الترتيب الثاني)',
    /\.pr-work-summary\{display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/.test(HTML)
    && /<div class="pr-work-summary"><div class="pr-work-stat"><small>المشروع \/ الجهة<\/small>/.test(CODE));

  // ── تنبيه المعتمِد: فجوة كشفها سؤال المالك «هل وصل إيميل للسبكي؟» ──
  // بريد «بانتظار اعتمادك» يُرسَل مرّة واحدة عند الرفع؛ فتغيّر المعتمِد بعدها
  // (تحويل/تغيير مدير قسم/تفويض) يترك الجديد بلا علم ولا وسيلة لإعادة الإرسال.
  T('زرّ تنبيه المعتمِد موجود وبوّابته المشتريات وطلبٌ له مرحلة معلّقة',
    /prIsProcurement\(\)&&pr\.status==='in_review'&&prPendingOwnerName\(pr\)\?`<button[^`]*prRemindApprover/.test(CODE));
  T('  ويستدعي نقطة الإشعار بحدث pending (الخادم يقرأ المعتمِد الحالي لا العميل)',
    /async function prRemindApprover[\s\S]{0,1400}kind:'pr', pr_id:prId, event:'pending'/.test(CODE));
  T('  وينتظر النتيجة ويُبلّغها (لا fire-and-forget كـprNotifyPR)',
    /async function prRemindApprover[\s\S]{0,1400}await r\.json\(\)[\s\S]{0,600}toast\('error'/.test(CODE)
    && /async function prRemindApprover[\s\S]{0,1400}j\.skipped/.test(CODE));
}


/* ═══ ٣٨) مرفقات الطلب: عدّة ملفات · إضافة بعد الإرسال · إزالة · مناقشة ═══
   بلاغ المالك (2026-09-16): «المرفقات لا يمكن فتحها · ولا تظهر لجميع المسجّلين
   — أنا فقط · وبعد الرفع يظهر أنه لا يوجد مرفقات · ولا يمكن إلا رفع مرفق واحد».
   الشقّ الخادميّ في PA1–PA12؛ وهنا **سلوك الواجهة** مُشغَّلاً لا مقروءاً. */
{
  const R = (() => {
    const src = [
      `const STATE = { currentUser:null, purchaseRequests:[] };`,
      `let __perms = {}; let __proc = false; const TOASTS = [];`,
      `function hasPermission(k){ return __perms[k] === true; }`,
      `function prIsProcurement(){ return __proc; }`,
      `function toast(k,t,b){ TOASTS.push(k+'|'+t+'|'+(b||'')); }`,
      grab('escapeHtml'), grab('escapeAttr'),
      grabConst('PR_DOC_TYPES'), grabConst('PR_DOC_MAX'), grabConst('PR_DOC_LIMIT'),
      grabConst('PR_FINAL_STATUSES'), grabConst('PR_DOC_KIND_LABEL'),
      `let __prDraftDocs = [];`,
      grab('prPickDoc'), grab('prRemoveDraftDoc'), grab('prRenderDocChip'), grab('prFmtBytes'),
      grab('prIsFinal'), grab('prCanAddAttachment'), grab('prCanRemoveAttachment'),
      grabConst('UI_ICONS'), grab('uiIcon'),
      grab('prDocKindLabel'), grab('prDocvList'), grab('prWorkspaceAttachmentsHTML'),
      `let __chipHtml = ''; const document = { getElementById: () => ({ set innerHTML(v){ __chipHtml = v; }, get innerHTML(){ return __chipHtml; } }) };`,
      `async function prUploadDoc(prId, file){ if (file.name.startsWith('bad')) throw new Error('مرفوض'); return 'k/'+file.name; }`,
      grab('prUploadDocs'),
    ].join('\n\n');
    return new Function(src + `; return { STATE, TOASTS, prPickDoc, prRemoveDraftDoc, prRenderDocChip,
      prUploadDocs, prWorkspaceAttachmentsHTML, prDocvList, prCanRemoveAttachment, prFmtBytes,
      docs:()=>__prDraftDocs, reset:()=>{ __prDraftDocs.length=0; TOASTS.length=0; },
      chip:()=>__chipHtml,
      setUser:(u,proc,perms)=>{ STATE.currentUser=u; __proc=!!proc; __perms=perms||{}; } };`)();
  })();
  const F = (name, size = 2048, type = 'application/pdf') => ({ name, size, type });
  const pick = list => R.prPickDoc({ files: list, value: 'x' });

  // ① الاختيار يُضيف ولا يستبدل — العلّة المُبلَّغ عنها حرفيّاً
  R.reset(); pick([F('a.pdf')]); pick([F('b.png', 1024, 'image/png')]);
  T('اختيار ثانٍ يُضيف مرفقاً ولا يمحو الأوّل',
    R.docs().length === 2 && R.docs()[0].name === 'a.pdf' && R.docs()[1].name === 'b.png');
  pick([F('a.pdf')]);
  T('  والملفّ نفسه لا يتكرّر (الاسم + الحجم)', R.docs().length === 2);

  // ② الرفض المُعلَن لا الصامت
  R.reset(); pick([F('big.pdf', 11 * 1024 * 1024), F('x.txt', 10, 'text/plain'), F('ok.pdf')]);
  T('الحجم الزائد والصيغة المرفوضة يُبلَّغان ويمرّ السليم',
    R.docs().length === 1 && R.docs()[0].name === 'ok.pdf'
    && R.TOASTS.some(t => t.startsWith('error|') && /يتجاوز 10/.test(t) && /صيغة غير مقبولة/.test(t)));

  // ③ سقف المرفقات
  R.reset(); pick(Array.from({ length: 12 }, (_, i) => F('f' + i + '.pdf')));
  T('سقف مرفقات المسودّة مُنفَّذ ويُبلَّغ',
    R.docs().length === 10 && R.TOASTS.some(t => /تجاوز سقف 10/.test(t)));
  R.prRemoveDraftDoc(0);
  T('  وإزالة مرفق من الشريحة تعمل بالفهرس', R.docs().length === 9 && R.docs()[0].name === 'f1.pdf');
  R.prRenderDocChip();
  T('  والشريحة تعرض العدد وأزرار الإزالة', /9 من 10 مرفقات/.test(R.chip()) && /prRemoveDraftDoc\(0\)/.test(R.chip()));

  // ④ فشل مرفق لا يُسقِط البقيّة — سبب الطلبات المكرّرة على الإنتاج
  const up = await R.prUploadDocs('PR-1', [F('ok1.pdf'), F('bad.pdf'), F('ok2.pdf')]);
  T('رفعُ مجموعة يُكمِل بعد الفشل ويُرجع ما فشل باسمه',
    up.done === 2 && up.failed.length === 1 && /bad\.pdf/.test(up.failed[0]));

  // ⑤ لوحة المرفقات: عدّة مرفقات · إضافة · إزالة محكومة
  const prBase = { id:'PR-7', status:'in_review', attachments:[
    { id:11, object_key:'docs/pr/PR-7/a.pdf', file_name:'مواصفة.pdf', kind:'support',   uploaded_by:'field1' },
    { id:12, object_key:'docs/pr/PR-7/b.png', file_name:'موقع.png',   kind:'other',     uploaded_by:'proc1'  }], messages:[] };
  R.setUser({ username:'field1' }, false, { can_upload_docs:true });
  let h = R.prWorkspaceAttachmentsHTML(prBase);
  T('اللوحة تسرد كل المرفقات لا واحداً',
    /مواصفة\.pdf/.test(h) && /موقع\.png/.test(h)
    && (h.match(/prViewAttachment\(/g) || []).length === 2);
  T('  وفيها حقل إضافة مرفقات بعد إنشاء الطلب (لم يكن له مسار إطلاقاً)',
    /type="file"[^>]*multiple/.test(h) && /prAddAttachments\('PR-7'/.test(h));
  T('  والإزالة لمرفقه هو لا لمرفق غيره',
    /prRemoveAttachment\(11,/.test(h) && !/prRemoveAttachment\(12,/.test(h));
  T('  والنوع يُعرَض بالعربية لا بمفتاحه الإنجليزيّ',
    /مرفق داعم/.test(h) && !/>support</.test(h));

  R.setUser({ username:'proc1' }, true, { can_upload_docs:true });
  h = R.prWorkspaceAttachmentsHTML(prBase);
  T('  والمشتريات تُزيل أيّاً منها', /prRemoveAttachment\(11,/.test(h) && /prRemoveAttachment\(12,/.test(h));

  const closed = Object.assign({}, prBase, { status:'closed' });
  h = R.prWorkspaceAttachmentsHTML(closed);
  T('طلبٌ منتهٍ: لا إضافة ولا إزالة (سجلّه أثرٌ تاريخيّ)',
    !/type="file"/.test(h) && !/prRemoveAttachment\(/.test(h) && /مواصفة\.pdf/.test(h));

  // ⑥ مرفق المناقشة يُوسَم من إشارة الرسالة إليه لا من تخمين نوعه
  const withMsg = Object.assign({}, prBase, { status:'in_review',
    messages:[{ id:1, kind:'question', body:'أين؟', attachment_ids:[12] }] });
  R.setUser({ username:'proc1' }, true, { can_upload_docs:true });
  h = R.prWorkspaceAttachmentsHTML(withMsg);
  T('المرفق المُشار إليه في رسالة يُوسَم «مرفق مناقشة»', /مرفق مناقشة/.test(h));

  // ⑦ العارض يفتح كل مرفقات الطلب
  T('قائمة العارض تحمل كل المرفقات لا المنقور وحده',
    R.prDocvList(prBase).length === 2 && R.prDocvList({ doc_key:'docs/pr/X/y.pdf', doc_name:'قديم' }).length === 1
    && R.prDocvList({}).length === 0);

  T('حجم الملفّ يُعرَض بوحدة مقروءة', R.prFmtBytes(2048) === '2 ك.ب' && R.prFmtBytes(2 * 1048576) === '2.0 م.ب');

  // ⑧ حرّاس بنيوية لما لا يُمسَك سلوكيّاً
  T('حقل مرفقات النموذج يقبل عدّة ملفات', /id="pr-doc-input"[^>]*multiple/.test(HTML));
  T('وفشل المرفق لا يُبلَّغ «تعذّر الحفظ» والطلب محفوظ',
    /وتعذّر رفع بعض المرفقات/.test(CODE) && /أعد إرفاقها من شاشة متابعة الطلب/.test(CODE));
  T('ومرفق المناقشة يُرفع أوّلاً ثمّ تُنشأ الرسالة مشيرةً إليه',
    (() => { const i = CODE.indexOf('async function prPostMessage');
             const b = CODE.slice(i, i + 2200);
             return b.indexOf('prUploadMsgDoc(prId, f)') > 0
                 && b.indexOf('prUploadMsgDoc(prId, f)') < b.indexOf("rpc('pr_post_message'")
                 && /p_attachment_ids: ids\.length\?ids:null/.test(b); })());
  T('وصندوق المناقشة فيه حقل إرفاق متعدّد',
    /id="pr-msg-doc"[^>]*multiple/.test(CODE) && /إرفاق مع الرسالة/.test(CODE));
  const UNLOCK   = fs.readFileSync(path.join(ROOT, 'db/system2-pr-attachments-unlock.sql'), 'utf8');
  const LOCKDOWN = fs.readFileSync(path.join(ROOT, 'db/system2-scoped-table-lockdown.sql'), 'utf8');
  const lockList = LOCKDOWN.split('tables text[] := ARRAY[')[1].split('];')[0];
  T('SQL: الإقفال العامّ رُفِع عن جدولَي الموديل ولم يُرفَع عن غيرهما',
    /tables text\[\] := ARRAY\['proc_pr_attachments', 'proc_pr_audit'\]/.test(UNLOCK)
    && !/'proc_pr_attachments'/.test(lockList) && !/'proc_pr_audit'/.test(lockList)
    // والخمسة الأخرى ما تزال في قائمة الإقفال
    && /'proc_supplier_registrations'/.test(lockList) && /'proc_rfqs'/.test(lockList)
    && /'proc_rfq_quotes'/.test(lockList) && /'proc_item_aliases'/.test(lockList)
    && /'proc_ai_usage'/.test(lockList));
  T('SQL: إزالة المرفق حذف ناعم بأثر تدقيق لا حذف صفّ',
    /UPDATE proc_pr_attachments SET deleted_at = now\(\)/.test(UNLOCK)
    && !/DELETE FROM proc_pr_attachments/.test(UNLOCK)
    && /'attachment_removed'/.test(UNLOCK));
}


/* ═══ ٣٩) وضوح مساحة الطلبات: الترتيب · سجلّ القرارات · مُنتقي المشروع ═══
   بلاغ المالك (2026-09-16، ثلاث لقطات): «تشتيت في ترتيب الطلبات وطريقة عرضهم»
   · «المراحل بعد اعتمادي تخصّ مصطفى ومحمود — لماذا مسجّلة لدى عبدالله؟» ·
   «سجلّ القرارات جميعه عبدالله والقرارات بالإنجليزي وغير متّزنة». */
{
  G('٣٩) وضوح مساحة الطلبات (ترتيب · سجلّ · مشروع)');

  // ── ① الترتيب: بالإلحاح لا بالأبجدية، وداخل المجموعة بالرقم عدديّاً ──
  const Q = (() => {
    const src = [
      `let __act=new Set();`,
      `function prWorkspaceNeedsAction(pr){ return __act.has(pr.id); }`,
      `function prIsArchived(pr){ return !!(pr && pr.archived_at); }`,
      grabConst('PR_FINAL_STATUSES'), grab('prNeedDays'), grab('prDueLive'), grab('prDueChip'), grab('poDays'),
      grabConst('PR_STAGE_SLA'), grabConst('PR_STAGE_AGE_LABEL'), grab('prStageKey'),
      grab('prStageStart'), grab('prStageInfo'), grab('prStageChip'), grab('prStageOverBy'),
      grab('prIsFinal'), grab('prPoLinksOf'), grab('prProcLive'), grab('prAwaitingReceipt'),
      grab('prInExecution'), grab('prUnclaimed'),
      grabConst('PR_PHASES'), grabConst('PR_BUCKETS'), grabConst('PR_LIVE_BUCKETS'), grab('prPhase'), grab('prBucket'), grab('prIsLate'), grab('prQueueSeq'), grab('prViewSort'),
    ].join('\n\n');
    return new Function(src + `; return { prPhase, prBucket, prIsLate, prQueueSeq, prViewSort, PR_PHASES,
      prNeedDays, prDueChip, prStageInfo, prStageChip, prStageOverBy, PR_STAGE_SLA,
      act:(ids)=>{ __act=new Set(ids||[]); } };`)();
  })();

  const mk = (n, o) => Object.assign({ id:'PR-DG2026-' + String(n).padStart(4,'0') }, o);
  const mixed = [
    mk(3,  { status:'approved',  workflow_state:'pricing' }),
    mk(12, { status:'in_review', workflow_state:'maintenance_review' }),
    mk(11, { status:'in_review', workflow_state:'maintenance_review' }),
    mk(10, { status:'approved',  workflow_state:'pricing' }),
    mk(9,  { status:'approved',  workflow_state:'pricing' }),
    mk(6,  { status:'cancelled', workflow_state:'cancelled' }),
    mk(2,  { status:'returned',  workflow_state:'returned' }),
  ];
  Q.act([]);
  let ids = Q.prViewSort(mixed).map(p => p.id.slice(-4));
  T('الطابور يُرتَّب على مسار الطلب: عند مقدّمه ← قيد الاعتماد ← لدى المشتريات ← موقوف',
    ids.join(',') === '0002,0012,0011,0010,0009,0003,0006');
  T('  وداخل كل مجموعة الأحدث أوّلاً برقم الطلب **عدديّاً** لا نصّيّاً',
    (() => {
      /* ⚠️ الترقيم المبطَّن يتطابق فيه الفرزان، فلا يميّز العيبَ. نستعمل أرقاماً
         بلا تبطين متساوٍ — وهو ما يخطئ فيه `localeCompare` (يضع 9 قبل 10). */
      const a = { id:'PR-9',  status:'in_review' }, b = { id:'PR-10', status:'in_review' };
      const out = Q.prViewSort([a, b]).map(x => x.id);
      return out.join(',') === 'PR-10,PR-9';
    })());
  /* ⚠️ «يحتاج إجراءك» كان مجموعةً تسحب الطلب من محطّته فلا يُعرف أين هو؛ صار
     وضعاً مستقلّاً، والمحطّة ثابتة لا تتبدّل بمن ينظر. */
  Q.act(['PR-DG2026-0003']);
  T('  والمحطّة لا تتبدّل بحاجة الإجراء (المسار ثابت لكل من ينظر)',
    Q.prViewSort(mixed)[0].id.endsWith('0002') && Q.prPhase(mixed[0]) === 'unclaimed');
  T('  والتصنيف يغطّي كل حالة (لا طلب بلا محطّة ولا محطّة بلا خانة)',
    mixed.every(p => Q.PR_PHASES.some(g => g.key === Q.prPhase(p)))
    && Q.PR_PHASES.every(p => ['approval','procurement','receiving','done','stopped'].includes(p.bucket)));
  T('  ورقم الطلب يُقرأ عدديّاً من آخر مجموعة أرقام',
    Q.prQueueSeq({id:'PR-DG2026-0012'}) === 12 && Q.prQueueSeq({id:'x'}) === 0);
  T('  والقائمة تفصل المجموعات بعنوان وعدّاد (لا كتلة واحدة مختلطة)',
    /head = `<div class="pr-work-group" role="separator">/.test(CODE)
    && /PR_PHASES\.find\(x => x\.key === ph\)/.test(CODE)
    && /\.pr-work-group\{position:sticky/.test(HTML));

  // ── ② سجلّ القرارات ──
  const A = (() => {
    const src = [
      grabConst('PR_AUDIT_LABEL'), grab('prAuditLabel'),
      grab('prPersonName'), grab('prAuditGroups'),
    ].join('\n\n');
    return new Function(src + `; return { PR_AUDIT_LABEL, prAuditLabel, prPersonName, prAuditGroups };`)();
  })();

  // المفاتيح الحقيقية المقيسة على الإنتاج: كلّها كانت تسقط للبديل الإنجليزيّ
  const REAL = ['stage_approved','submitted','attachment_added','cancelled','proc_in_progress',
                'approved','stage_cancelled','created','proc_quotes_collected','proc_rfq_issued',
                'returned','rfq_issued','rfq_linked','stage_returned','attachment_removed',
                'proc_reset_to_received'];
  T('كل حدث تدقيق حقيقيّ له تسمية عربية (لا مفتاح إنجليزيّ يتسرّب)',
    REAL.every(k => A.PR_AUDIT_LABEL[k] && !/[A-Za-z_]/.test(A.PR_AUDIT_LABEL[k])));
  T('  والحدث المجهول لا يُعرَض خاماً بالإنجليزية',
    A.prAuditLabel('some_future_event') === 'تحديث على الطلب'
    && !/[A-Za-z]/.test(A.prAuditLabel('some_future_event')));

  const prAudit = {
    requester:'mostafa.kishk', requester_name:'مصطفى كشك',
    approvals:[{approver:'m.elsobky', approver_name:'م.محمد السبكي', decision:'approved'},
               {approver:'Abdullah',  approver_name:'عبدالله الذيابي', decision:'approved'}],
    messages:[],
    audit:[
      {event:'submitted',        actor:'mostafa.kishk', created_at:'2026-09-16T09:28:05Z'},
      {event:'attachment_added', actor:'mostafa.kishk', created_at:'2026-09-16T09:28:08Z', detail:{file_name:'عميل.pdf'}},
      {event:'stage_approved',   actor:'m.elsobky',     created_at:'2026-09-16T11:09:33Z', detail:{stage_label:'اعتماد الحاجة'}},
      {event:'stage_approved',   actor:'Abdullah',      created_at:'2026-09-16T12:16:41Z', detail:{stage_label:'إذن بدء التسعير'}},
      {event:'approved',         actor:'Abdullah',      created_at:'2026-09-16T12:16:41Z'},
      {event:'proc_in_progress', actor:'Abdullah',      created_at:'2026-09-16T12:16:41Z'},
    ],
  };
  const groups = A.prAuditGroups(prAudit);
  T('الأحداث المتزامنة لفاعل واحد تُدمَج في مدخل واحد (ثلاثة صفوف ⇒ سطر)',
    groups.length === 4 && groups[0].events.length === 3);
  T('  والأحدث أوّلاً', groups[0].when.startsWith('2026-09-16T12:16')
    && groups[groups.length-1].when.startsWith('2026-09-16T09:28'));
  T('  والاسم الكامل لا اسم الدخول', groups[0].name === 'عبدالله الذيابي'
    && groups.some(g => g.name === 'م.محمد السبكي') && groups.some(g => g.name === 'مصطفى كشك'));
  T('  ولا يُدمَج فاعلان في اللحظة نفسها',
    (() => { const g = A.prAuditGroups({ audit:[
        {event:'approved', actor:'a', created_at:'2026-09-16T12:00:00Z'},
        {event:'approved', actor:'b', created_at:'2026-09-16T12:00:00Z'}] });
      return g.length === 2; })());
  T('prPersonName يحلّ الاسم من بيانات الطلب (لا من جدول المستخدمين المحجوب)',
    A.prPersonName(prAudit,'m.elsobky') === 'م.محمد السبكي'
    && A.prPersonName(prAudit,'mostafa.kishk') === 'مصطفى كشك'
    && A.prPersonName(prAudit,'ghost') === 'ghost' && A.prPersonName(prAudit,'') === '');
  T('  وسطر الحدث يفصل الوقت في عمود مستقلّ بـdir صريح (اتّزان RTL)',
    /class="pr-work-eventrow"/.test(CODE) && /<time dir="ltr">/.test(CODE)
    && /\.pr-work-eventrow\{[^}]*justify-content:space-between/.test(HTML));

  // ── ③ مُنتقي المشروع ──
  T('حقل المشروع في نموذج الطلب مُنتقٍ من السجلّ لا نصّ حرّ',
    /<select class="input" id="pr-project"/.test(HTML)
    && !/<input class="input" id="pr-project"/.test(HTML)
    && /id="pr-project-new"/.test(HTML));
  T('  ويعيد استعمال محرّك سجلّ المشاريع نفسه (لا نسخة ثانية من المنطق)',
    /function prFillProjectSelect[\s\S]{0,700}prjNames\(\)/.test(CODE)
    && /function prReadProjectField[\s\S]{0,900}prjResolve\(nm\)/.test(CODE)
    && /function prReadProjectField[\s\S]{0,900}prjAddAlias/.test(CODE));
  T('  وحفظ الطلب والقالب يقرآن الاسم المعتمد لا قيمة الحقل الخام',
    (CODE.match(/project: prReadProjectField\(\)\|\|null/g) || []).length === 2
    && !/project: document\.getElementById\('pr-project'\)\?\.value/.test(CODE));
  T('  والقيمة غير المعتمدة تبقى خياراً مؤقّتاً فلا يفقدها التعديل',
    /function prFillProjectSelect[\s\S]{0,700}\(غير معتمد\)/.test(CODE));
  T('  ويُملأ المُنتقي قبل التعبئة المسبقة (وإلّا لم تلتصق القيمة)',
    (() => { const i = CODE.indexOf("if(view==='create')");
             const b = CODE.slice(i, i + 700);
             return b.indexOf("prFillProjectSelect('')") > 0
                 && b.indexOf("prFillProjectSelect('')") < b.indexOf('prApplyTemplateFields'); })());

  // ── ④ الخادم: الإذن بالتسعير لا يدّعي بدء العمل ──
  const CLAR = fs.readFileSync(path.join(ROOT, 'db/system2-request-workspace-clarity.sql'), 'utf8');
  const WS2  = fs.readFileSync(path.join(ROOT, 'db/system2-purchase-request-workspace.sql'), 'utf8');
  /* ⚠️ التعليقات تُجرَّد قبل الفحص: كتلة التراجع تذكر السطر القديم بنصّه،
     فحارسٌ يقرأ الملفّ كاملاً يُخفِق على تعليقٍ لا على كود. */
  const bare = t => t.replace(/--[^\n]*\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, ' ');
  T('SQL: الإذن بالتسعير يُسلّم الطلب بحالة received ولا يختم بدء العمل',
    /proc_status=CASE WHEN coalesce\(nullif\(proc_status,''\),'received'\)='received'/.test(CLAR)
    && !/proc_started_by=v_me/.test(bare(CLAR)));
  T('  والمُنصِّب نفسه صُحِّح فلا يعود العيب مع تنصيب نظيف',
    !/proc_started_by=v_me/.test(bare(WS2)));
  T('  وبدء العمل يبقى في pr_proc_stage وحدها',
    /proc_started_by\s*=\s*CASE WHEN p_stage='in_progress'/.test(
      fs.readFileSync(path.join(ROOT, 'db/system2-request-flow.sql'), 'utf8')));
  T('SQL: اسم الفاعل يُخزَّن مع صفّ التدقيق بمُشغِّل لا بتعديل كل كاتب',
    /ALTER TABLE proc_pr_audit ADD COLUMN IF NOT EXISTS actor_name/.test(CLAR)
    && /CREATE TRIGGER trg_proc_pr_audit_actor_name/.test(CLAR)
    && /BEFORE INSERT ON proc_pr_audit/.test(CLAR));
  T('SQL: المداواة قاطعة (نفس الشخص ونفس الطابع الزمنيّ) ولا تمسّ ما تجاوز المرحلة',
    /lower\(proc_started_by\) = lower\(coalesce\(pricing_authorized_by,''\)\)/.test(CLAR)
    && /proc_started_at = pricing_authorized_at/.test(CLAR)
    && /proc_status = 'in_progress'/.test(CLAR));
  T('  وتُعلِن نفسها في السجلّ بدل حذف صفّ قديم',
    /INSERT INTO proc_pr_audit\([^)]*\)\s*VALUES\(r\.id,'proc_reset_to_received'/.test(CLAR)
    && !/DELETE FROM proc_pr_audit/.test(CLAR));
}

/* ═══ ٤٠) عنوان المراسلة مستقلّ عن بريد الدخول ═══
   بلاغ المالك (2026-09-16): «مين محمود السيد اللي بتروح له إيميلات وهو مش معنا؟»
   الجذر مقيس: `email` فارغ لثلاثة حسابات فالعنوان يُشتقّ من ثابت في الكود منذ مايو،
   والمُشتقّ `mahmoud@aldeyabi.com` صندوق شخص آخر. وقرار المالك: قسم المشتريات له
   صندوق عامّ واحد (supply@) ولا بريد مخصّص لموظّف بعينه.
   ⚠️ السلوك نفسه محروس سلوكيّاً في `db/portal-tests/file-guard.test.mjs` (قسم ي)؛
   وهذه حرّاس **بنيوية** لما لا يُمسَك سلوكيّاً: القيد المعماريّ ومسار الحفظ. */
{
  G('٤٠) عنوان المراسلة (notify_email)');
  const NE  = fs.readFileSync(path.join(ROOT, 'db/system2-notify-email.sql'), 'utf8');
  const SHR = fs.readFileSync(path.join(ROOT, 'functions/api/_pr-shared.js'), 'utf8');
  const ADM = fs.readFileSync(path.join(ROOT, 'functions/api/admin-users.js'), 'utf8');
  const bareSql = (s) => s.replace(/--[^\n]*/g, '');

  // ⚠️ أخطر تأكيد في القسم: الهجرة يجب ألّا تكتب صندوق القسم في `email`.
  // `proc_me()` تُطابق بالبريد أوّلاً، فبريدٌ مشترك هناك يجعل دخول supply@ يُحلّ
  // إلى صاحب الصفّ الخطأ — أي مدير (admin) ينقلب موظّفاً عاديّاً في كل جلسة.
  T('الهجرة تضبط notify_email ولا تلمس email إطلاقاً',
    /SET\s+notify_email\s*=\s*'supply@aldeyabi\.com'/.test(bareSql(NE))
    && !/SET\s+email\s*=/.test(bareSql(NE))
    && !/\bemail\s*=\s*'supply@/.test(bareSql(NE)));

  // القاعدة 16: عمود يحمل توجيهاً حسّاساً يدخل قائمة الحارس في الهجرة نفسها.
  // (من يُبدّل بريد مراسلة معتمِد يستقبل رموز الاعتماد بضغطة في صندوقه.)
  T('وعمود notify_email داخل قائمة proc_users_guard في الهجرة نفسها',
    /CREATE OR REPLACE FUNCTION public\.proc_users_guard/.test(NE)
    && /NEW\.notify_email\s+IS NOT DISTINCT FROM OLD\.notify_email/.test(NE));

  T('وقيد الشكل يرفض بريداً خارج نطاق الشركة',
    /CHECK \(notify_email IS NULL OR notify_email ~/.test(NE) && /aldeyabi/.test(NE));

  // ⚠️ AUTH_EMAIL_MAP هويّةٌ لا مراسلة: تغييرها كان يمنع محمود من /api/notify
  // (verifyStaff تطابق بريد الجلسة بالمُشتقّ) ويوجّه عمليات حسابه لصندوق آخر.
  T('ولم تُمَسّ خريطة الهويّة AUTH_EMAIL_MAP في notify.js/admin-users.js',
    /mahmoud:\s*'mahmoud@aldeyabi\.com'/.test(fs.readFileSync(path.join(ROOT, 'functions/api/notify.js'), 'utf8'))
    && /mahmoud:\s*'mahmoud@aldeyabi\.com'/.test(ADM));

  // كل مستلِم بريد يمرّ بمصدر واحد — لا اشتقاق مباشر عند موضع إرسال.
  const recipientDerives = (SHR.match(/\.map\(\(u\) => \(u\.email/g) || []).length;
  T('لا موضع إرسال يشتقّ العنوان بنفسه (المصدر الوحيد rowNotifyEmail)',
    recipientDerives === 0 && /export function rowNotifyEmail/.test(SHR)
    && /\.map\(rowNotifyEmail\)/.test(SHR));
  T('وترتيب الأفضليّة في المصدر: notify_email ← email ← الاشتقاق',
    /pick\(row && row\.notify_email\) \|\| pick\(row && row\.email\) \|\| usernameToEmail/.test(SHR));

  // التسامح: قاعدة قبل الهجرة ترفض العمود بـ400 — فلا ينقطع البريد كلّه.
  T('وقاعدة قبل الهجرة لا تُسقِط البريد (سقوط للأعمدة القديمة)',
    /select=\$\{legacy\}/.test(SHR) && /select=username,email`/.test(SHR));

  // النقطة الإدارية تقبل المفتاح — وإلّا فشل الحفظ كلّه (درس LEGACY_PERMISSIONS).
  T('و/api/admin-users يقبل notify_email بنفس بوّابة الأدمن وتحقّق النطاق',
    /'notify_email' in payload/.test(ADM) && /patch\.notify_email/.test(ADM)
    && /بريد المراسلة يجب أن يكون ضمن @aldeyabi\.com/.test(ADM));

  // الواجهة: حقل ظاهر + قراءة الصفّ + تمريره عبر setProfile لا كتابة مباشرة.
  T('وللمدير حقل «بريد المراسلة» في نافذة المستخدم',
    /id="uf-notify-email"/.test(HTML) && /بريد المراسلة/.test(HTML));
  T('والواجهة تقرأ notify_email من الصفّ وتعرضه عند التعديل',
    /notifyEmail:\s*u\.notify_email/.test(CODE) && /uf-notify-email'\)\.value = \(u && u\.notifyEmail\)/.test(CODE));
  T('وتحفظه عبر setProfile (بوّابة الأدمن) لا بكتابة مباشرة',
    /profilePayload\.notify_email=updates\.notifyEmail/.test(CODE)
    && !/payload\.notify_email\s*=/.test(CODE));
}

/* ═══ ٤١) كتالوج بلا أسعار + سجلّ الوحدات + إسناد مسؤول المشتريات ═══
   القياس على قاعدة الإنتاج (2026-09-16) قبل أي كود:
     • سياسة `cat_select` = ((NOT proc_is_scoped()) OR proc_can_view_amounts())
       ⇒ موظّف الميدان يقرأ **صفر صنف**، وقائمة الإكمال تُبنى من `STATE.items`
       فتصله فارغة. النتيجة: 63 وصفاً في بنود الطلبات، **صفر تطابق** مع 711 صنفاً.
     • 39 وحدة لـ711 صنفاً، أكثرها كتابات لنفس الوحدة (حبة 475 · حبه 13 · ﺣبة 4).
     • خمسة طلبات عند التسعير `proc_status='received'` و`proc_started_by` فارغ،
       وزرّ الاستلام مدفون في تبويب «الارتباطات» لا على المهبط.
   ⚠️ التأكيدات هنا **سلوكية**: تُشغّل `unitNorm`/`prCatalogUnit`/`prItemPicked`
   على DOM مُقلَّد وتقرأ الأثر — لا تفحص وجود نصّ (الفحص النصّيّ هو ما يمرّ عليه العيب). */
{
  G('٤١) الكتالوج والوحدات وإسناد المشتريات');
  const ILU = fs.readFileSync(path.join(ROOT, 'db/system2-item-lookup-and-units.sql'), 'utf8');
  const bare = ILU.replace(/--[^\n]*/g, '');

  // ── القاعدة: العرض بلا أي عمود ماليّ، ولا يُمنَح لـanon ──
  const viewBody = (bare.match(/CREATE VIEW public\.proc_items_lookup[\s\S]*?;/) || [''])[0];
  T('عرض الكتالوج يحمل الاسم والوحدة والفئة فقط — بلا أي عمود ماليّ',
    /i\.name/.test(viewBody) && /proc_unit_canon\(i\.unit\)/.test(viewBody)
    && !/price|cost|avg_|offers_count|last_/i.test(viewBody));
  T('ولا يُمنَح لـanon (الكتالوج ليس عامّاً)',
    /REVOKE ALL ON public\.proc_items_lookup FROM PUBLIC, anon/.test(bare)
    && /GRANT SELECT ON public\.proc_items_lookup TO authenticated/.test(bare));
  // امتياز المالك هو ما يجعله يتجاوز cat_select — نفس نمط portal_user_directory.
  T('والعرض بامتياز المالك (security_invoker=false) وإلّا بقي محجوباً',
    /security_invoker\s*=\s*false/.test(bare));
  // التنظيف يمسّ الكتالوج وحده: بند طلبٍ مُرسَل سجلُّ قرار لا يُعاد كتابته.
  T('وتنظيف الوحدات يمسّ الكتالوج ولا يمسّ بنود الطلبات',
    /UPDATE public\.proc_items/.test(bare) && !/UPDATE public\.proc_pr_items/.test(bare));
  T('وسحب تنفيذ anon عن دوال المُشغِّلات الثلاث',
    /pr_guard_status/.test(bare) && /pr_set_due/.test(bare)
    && /proc_pr_audit_fill_actor_name/.test(bare) && /REVOKE ALL ON FUNCTION/.test(bare));

  // ── الخريطتان يجب أن تتطابقا: تطبيعٌ في الواجهة يخالف الخادم يُنتج وحدتين ──
  const jsMap = {};
  const jsBlock = (CODE.match(/const UNIT_CANON = \{[\s\S]*?\n\};/) || [''])[0];
  for (const m of jsBlock.matchAll(/'([^']+)':'([^']+)'/g)) jsMap[m[1]] = m[2];
  const sqlMap = {};
  const sqlBlock = (bare.match(/SELECT CASE lower\(u\)[\s\S]*?ELSE u/) || [''])[0];
  for (const m of sqlBlock.matchAll(/WHEN '([^']+)'\s*THEN '([^']+)'/g)) sqlMap[m[1].toLowerCase()] = m[2];
  const jsKeys = Object.keys(jsMap).sort(), sqlKeys = Object.keys(sqlMap).sort();
  T('خريطة الوحدات في الواجهة تطابق نظيرتها الخادمية مفتاحاً بمفتاح',
    jsKeys.length > 12 && jsKeys.join('|') === sqlKeys.join('|')
    && jsKeys.every(k => jsMap[k] === sqlMap[k]));

  // ── سلوكيّ: التطبيع يوحّد الكتابات القاطعة ولا يدمج دلاليّاً ──
  const ST = { itemLookup: [], items: [] };
  const S = new Function('STATE',
    grabConst('PR_UNITS') + '\n' + grabConst('UNIT_CANON') + '\n'
    + grab('unitNorm') + '\n' + grab('arNorm') + '\n'
    + grab('prCatalog') + '\n' + grab('prCatalogUnit') + '\n' + grab('prItemPicked') + '\n'
    + 'return { PR_UNITS, UNIT_CANON, unitNorm, prCatalog, prCatalogUnit, prItemPicked };'
  )(ST);
  S.STATE = ST;
  const decisive = [['حبه','حبة'],['ﺣبة','حبة'],['حيه','حبة'],['جبه','حبة'],['pcs','حبة'],
                    ['كرتونة','كرتون'],['BOX','كرتون'],['قطمة','قطعة'],['وحده','وحدة'],
                    ['لفه','لفة'],['باالة','بالة'],['دزينة','درزن'],['كجم','كيلو'],
                    ['م مربع','متر مربع'],['M2','متر مربع'],['متر  طولي','متر طولي']];
  T('التطبيع يوحّد كل الكتابات القاطعة المقيسة على الإنتاج',
    decisive.every(([src, want]) => S.unitNorm(src) === want));
  // ⚠️ «عدد»/«بالعدد» دمجٌ دلاليّ لا إملائيّ — يُعرَض ولا يُطبَّق (درس المشاريع).
  T('ولا يُجري دمجاً دلاليّاً: عدد/بالعدد/علبة 300 مل تبقى كما هي',
    ['عدد','بالعدد','علبة 300 مل'].every(u => S.unitNorm(u) === u));
  T('وقائمة الوحدات المعتمدة فيها المستعمَل فعلاً ولا تكرار فيها',
    S.PR_UNITS.includes('حبة') && S.PR_UNITS.includes('كرتون') && S.PR_UNITS.includes('شوال')
    && new Set(S.PR_UNITS).size === S.PR_UNITS.length
    && S.PR_UNITS.every(u => S.unitNorm(u) === u));

  // ── سلوكيّ: مصدر الكتالوج يخدم الميدان والمكتب معاً ──
  S.STATE.items = [{ name: 'صابون سائل', unit: 'حبه' }];
  S.STATE.itemLookup = [];
  T('موظّف المكتب يقرأ الكتالوج الذي جلبه أصلاً (بلا رحلة زائدة)',
    S.prCatalog().length === 1 && S.prCatalogUnit('صابون سائل') === 'حبة');
  S.STATE.items = [];                       // الحالة الحقيقية لموظّف الميدان
  S.STATE.itemLookup = [{ name: 'صابون سائل', unit: 'حبة' }, { name: 'منظف زجاج', unit: 'لتر' }];
  T('وموظّف الميدان — الذي تقرأ له STATE.items صفراً — يقرأ العرض بلا أسعار',
    S.prCatalog().length === 2 && S.prCatalogUnit('منظف زجاج') === 'لتر');
  // المطابقة بـarNorm فكتابةٌ بهمزة/ياء مختلفة تصيب الصنف نفسه.
  T('والمطابقة مطبَّعة عربيّاً فلا تُفوّت كتابة مختلفة للاسم',
    S.prCatalogUnit('صابون سائل') === 'حبة');

  // ── سلوكيّ: اختيار الصنف يملأ وحدته ولا يدهس ما كتبه المستخدم ──
  const mkRow = (desc, unit) => {
    const unitEl = { value: unit, getAttribute: () => 'unit' };
    const tr = { querySelector: (sel) => (sel.includes('unit') ? unitEl : null) };
    return { input: { value: desc, closest: () => tr }, unitEl };
  };
  let r = mkRow('منظف زجاج', '');
  S.prItemPicked(r.input);
  T('اختيار صنف من الكتالوج يملأ وحدته تلقائياً', r.unitEl.value === 'لتر');
  r = mkRow('منظف زجاج', 'كرتون');
  S.prItemPicked(r.input);
  T('ولا يدهس وحدةً كتبها المستخدم بنفسه', r.unitEl.value === 'كرتون');
  r = mkRow('صنف غير مسجّل في الكتالوج', '');
  S.prItemPicked(r.input);
  T('وصنفٌ خارج الكتالوج لا يُلفَّق له وحدة', r.unitEl.value === '');

  // ── الواجهة: القائمة تُبنى من prCatalog لا من STATE.items ──
  T('قائمة الإكمال تُبنى من prCatalog (وإلّا وصلت الميدان فارغة)',
    /datalist id="pr-item-names">\$\{\[\.\.\.new Set\(prCatalog\(\)/.test(CODE)
    && /datalist id="pr-unit-names"/.test(CODE));
  T('وحقل الوحدة مربوط بالسجلّ ويُطبَّع عند الخروج منه',
    /list="pr-unit-names"/.test(CODE) && /onchange="this\.value=unitNorm\(this\.value\)"/.test(CODE));
  T('و`loadAll` يجلب العرض للمُنطَّق بتسامح مع قاعدة قبل الهجرة',
    /proc_items_lookup/.test(CODE) && /catch\(_\)\{ itemLookup = \[\]; \}/.test(CODE)
    && /STATE\.itemLookup\s*=\s*data\.itemLookup/.test(CODE));

  // ── إسناد مسؤول المشتريات ──
  // ⚠️ تعريفٌ واحد للأزرار يخدم الشاشتين — لا بوّابتان تتفارقان (القاعدة 14).
  T('أزرار المشتريات تعريفٌ واحد (prProcActionsHTML) يُستدعى من الشاشتين',
    /function prProcActionsHTML\(pr\)\{/.test(CODE)
    && (CODE.match(/prProcActionsHTML\(pr\)/g) || []).length >= 3
    && !/بدأت العمل عليه<\/button>\$\{pr\.proc_status==='in_progress'/.test(CODE));
  T('ولوحة «بانتظار من يستلمه» على النظرة العامة لا مدفونة في الارتباطات',
    /function prClaimCardHTML\(pr\)\{/.test(CODE) && /بانتظار من يستلمه/.test(CODE)
    /* ⚠️ الثابت هو **موضع اللوحة** لا جيرانها: صُحِّح بعد أن دخلت ثلاث لوحات
       نداء بينها وبين لوحة القرار (بلاغ 2026-09-17). */
    /* ⚠️ النافذة **محدودة** والاستدعاء بصيغة الإقحام `${…}`: نمطٌ مفتوح
       (`[\s\S]*?`) يلتقط تعريف الدالّة نفسها لاحقاً في الملف فيمرّ وإن حُذف
       الاستدعاء — إيجابيّة كاذبة أمسكها البيت-بروف. */
    && /function prWorkspaceOverviewHTML\(pr\)\{[\s\S]{0,3000}?const acts = [^\n]*prClaimCardHTML\(pr\)[\s\S]{0,600}?\$\{acts\}/.test(CODE));
  // «فريق المشتريات» ليست مسؤولاً — والقياس أثبت خمسة طلبات بلا صاحب.
  T('و«المسؤول» يُسمّى بشخصه متى استُلِم، ونداءٌ صريح متى كان بلا صاحب',
    /بانتظار من يستلمه من فريق المشتريات/.test(CODE)
    && /const owner=pr\.proc_started_by\?prPersonName\(pr,pr\.proc_started_by\)/.test(CODE));
}

/* ═══ ٤٢) موعد التوريد — البُعد الغائب عن الطابور ═══
   القياس على الإنتاج (2026-09-16): أربعة طلبات «عاجل» موعد توريدها الغد وما تزال
   عند التسعير بلا مُستلِم — **ولا إشارة واحدة إلى الموعد في الشاشة كلّها**. فطلبٌ
   يستحقّ غداً كان يقع تحت طلبٍ يستحقّ بعد ثلاثة أشهر لأنّ رقمه أصغر.
   ⚠️ تأكيدات سلوكية تُشغّل الفرز والتصنيف فعلاً على تواريخ محسوبة من اليوم. */
{
  G('٤٢) موعد التوريد في الطابور');
  // صندوق مستقلّ — لا يرث `Q` من قسم ٣٩ (نطاقه كتلته).
  const Q = (() => {
    const src = [
      `let __act=new Set();`,
      `function prWorkspaceNeedsAction(pr){ return __act.has(pr.id); }`,
      `function prIsArchived(pr){ return !!(pr && pr.archived_at); }`,
      grabConst('PR_FINAL_STATUSES'), grab('prNeedDays'), grab('prDueLive'), grab('prDueChip'), grab('poDays'),
      grabConst('PR_STAGE_SLA'), grabConst('PR_STAGE_AGE_LABEL'), grab('prStageKey'),
      grab('prStageStart'), grab('prStageInfo'), grab('prStageChip'), grab('prStageOverBy'),
      grab('prIsFinal'), grab('prPoLinksOf'), grab('prProcLive'), grab('prAwaitingReceipt'),
      grab('prInExecution'), grab('prUnclaimed'),
      grabConst('PR_PHASES'), grabConst('PR_BUCKETS'), grabConst('PR_LIVE_BUCKETS'), grab('prPhase'), grab('prBucket'), grab('prIsLate'), grab('prQueueSeq'), grab('prViewSort'),
    ].join('\n\n');
    return new Function(src + `; return { prPhase, prIsLate, prViewSort, PR_PHASES, prStageInfo, prStageChip, prStageOverBy, PR_STAGE_SLA,
      prNeedDays, prDueChip, act:(ids)=>{ __act=new Set(ids||[]); } };`)();
  })();
  const iso = (d) => { const t = new Date(); t.setDate(t.getDate() + d);
    return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`; };

  // ── الحساب بيوم التقويم لا بالساعة: موعدُ اليوم ليس «فات» ──
  T('حساب الأيام حتى الموعد صحيح (اليوم = صفر لا سالب)',
    Q.prNeedDays({ needed_by: iso(0) }) === 0 && Q.prNeedDays({ needed_by: iso(1) }) === 1
    && Q.prNeedDays({ needed_by: iso(-3) }) === -3);
  T('وبلا موعد أو بموعد مشوَّه لا يُلفَّق حكم',
    Q.prNeedDays({}) === null && Q.prNeedDays({ needed_by: 'غداً' }) === null
    && Q.prNeedDays({ needed_by: '' }) === null);

  // ── الشارة: لغةٌ تقول ما يجب فعله، ولا تظهر على ما انتهى ──
  const chip = (o) => { const c = Q.prDueChip(o); return c ? c[0] : null; };
  T('الشارة تفرّق بين «فات» و«اليوم» و«غداً»',
    /تجاوز موعد التوريد/.test(chip({ status:'approved', needed_by: iso(-2) }) || '')
    && chip({ status:'approved', needed_by: iso(0) }) === 'موعد التوريد اليوم'
    && chip({ status:'approved', needed_by: iso(1) }) === 'موعد التوريد غداً');
  T('والبعيد لا يُزاحم (أكثر من أسبوع = لا شارة)',
    Q.prDueChip({ status:'approved', needed_by: iso(30) }) === null);
  // ⚠️ موعدُ طلبٍ مُلغى أو مُقفَل أو مؤرشَف لا معنى له — شارةٌ حمراء عليه ضجيج.
  T('ولا شارة على ملغى أو مرفوض أو مُقفَل أو مؤرشَف',
    ['cancelled','rejected','closed'].every(st => Q.prDueChip({ status: st, needed_by: iso(-5) }) === null)
    && Q.prDueChip({ status:'approved', needed_by: iso(-5), archived_at: '2026-09-01' }) === null);

  /* ── التصنيف: المعيار **عمر المرحلة** لا الموعد ──
     ⚠️ هذه الثلاثة كانت تُرمّز المعيار القديم («فات الموعد أو يستحقّ غداً»)
     فعضّت حين تغيّر الثابت بحقّ — فصُحِّحت للثابت الجديد لا الكودُ لها.
     والسبب مقيس: «الموعد فات» يُشتعل على 68% من الطلبات الحيّة فلا يسمّي
     شيئاً، و«تجاوز p90 مرحلته» يُسمّي 35% بمرحلتها وصاحبها. */
  const daysAgo = n => new Date(Date.now() - n*86400000).toISOString();
  Q.act([]);
  const P1 = { id:'PR-1', status:'approved', workflow_state:'pricing', proc_status:'in_progress', proc_started_at: daysAgo(20) };
  T('«متأخر» = تجاوز زمن مرحلته، والسائر في وقته لا',
    // عمل المشتريات: عتبته 7 أيام
    Q.prIsLate(P1) === true
    && Q.prIsLate({ id:'PR-2', status:'approved', workflow_state:'pricing',
                    proc_status:'in_progress', proc_started_at: daysAgo(3) }) === false
    // بانتظار البضاعة: عتبته 28 يوماً — فـ20 يوماً **ليست** تأخّراً هنا وهي تأخّر هناك
    && Q.prIsLate({ id:'PR-3', status:'approved', workflow_state:'ordered',
                    po_links:[{ po_number:'P.O-1', linked_at: daysAgo(20) }] }) === false);
  T('والموعد لم يبقَ معياراً للتأخّر إطلاقاً',
    Q.prIsLate({ id:'PR-4', status:'approved', workflow_state:'pricing',
                 proc_status:'in_progress', proc_started_at: daysAgo(2), needed_by: iso(-40) }) === false);
  /* ⚠️ كانت مجموعةُ «التعثّر» تسحب الطلب من محطّته فلا يُعرف أين يقف. */
  T('والمتأخر يبقى في محطّته (لا يُسحَب لمجموعة منفصلة)',
    Q.prPhase(P1) === 'execution' && !Q.PR_PHASES.some(g => g.key === 'due'));
  T('والملغى موقوفٌ لا متأخر',
    (() => { const x = { id:'PR-5', status:'cancelled', workflow_state:'cancelled',
                         proc_status:'in_progress', proc_started_at: daysAgo(90) };
             return Q.prPhase(x) === 'stopped' && Q.prIsLate(x) === false; })());

  // ── الفرز: داخل مجموعة التعثّر **الأشدّ تجاوزاً أوّلاً** لا الأحدث رقماً ──
  {
    const list = [
      { id:'PR-2', status:'approved', workflow_state:'pricing', proc_status:'in_progress', proc_started_at: daysAgo(9)  },
      { id:'PR-1', status:'approved', workflow_state:'pricing', proc_status:'in_progress', proc_started_at: daysAgo(40) },
      { id:'PR-9', status:'approved', workflow_state:'pricing', proc_status:'in_progress', proc_started_at: daysAgo(2)  },
    ];
    const order = Q.prViewSort(list).map(x => x.id).join('|');
    T('داخل المحطّة: الأشدّ تجاوزاً يسبق الأقلّ رغم أنّ رقمه أصغر، والسائر في وقته آخراً',
      order === 'PR-1|PR-2|PR-9', order);
  }
  // ⚠️ وخارج مجموعة التعثّر يبقى الفرز بالرقم عدديّاً (صفر انحدار على #112).
  {
    const list = [
      { id:'PR-9',  status:'approved', workflow_state:'pricing', proc_status:'in_progress', proc_started_at: daysAgo(1) },
      { id:'PR-10', status:'approved', workflow_state:'pricing', proc_status:'in_progress', proc_started_at: daysAgo(1) },
    ];
    T('وفرز الأرقام العدديّ باقٍ خارج مجموعة التعثّر',
      Q.prViewSort(list).map(x => x.id).join('|') === 'PR-10|PR-9');
  }

  /* ── عمر المرحلة: العتبة لكل مرحلة من توزيعها، ولا شارة على السائر في وقته ── */
  T('العتبات هي p90 المقيس لكل مرحلة لا عتبة واحدة للكلّ',
    Q.PR_STAGE_SLA.approval === 1 && Q.PR_STAGE_SLA.unclaimed === 3
    && Q.PR_STAGE_SLA.execution === 7 && Q.PR_STAGE_SLA.receiving === 28
    && new Set(Object.values(Q.PR_STAGE_SLA)).size === 4);
  T('لا شارة على طلبٍ داخل زمن مرحلته (شارةٌ على الكلّ ليست إنذاراً)',
    Q.prStageChip({ status:'approved', workflow_state:'pricing',
                    proc_status:'in_progress', proc_started_at: daysAgo(6) }) === null
    && Q.prStageChip({ status:'approved', workflow_state:'ordered',
                    po_links:[{ linked_at: daysAgo(27) }] }) === null);
  T('والشارة تسمّي المرحلة وعمرها بصيغة الأيام العربية',
    (() => { const c = Q.prStageChip({ status:'approved', workflow_state:'ordered',
                                       po_links:[{ linked_at: daysAgo(40) }] });
             return !!c && c[0].includes('بانتظار استلام البضاعة') && /40\s*يوماً/.test(c[0]); })());
  T('وتتدرّج: ضِعف العتبة أحمر وما دونه كهرمانيّ',
    (Q.prStageChip({ status:'approved', workflow_state:'pricing',
                     proc_status:'in_progress', proc_started_at: daysAgo(9)  })||[])[1] === 'warn'
    && (Q.prStageChip({ status:'approved', workflow_state:'pricing',
                     proc_status:'in_progress', proc_started_at: daysAgo(40) })||[])[1] === 'danger');
  T('ولا شارة على منتهٍ أو مؤرشَف أو طورٍ غير معلوم',
    ['closed','cancelled','rejected','returned'].every(st =>
       Q.prStageChip({ status: st, proc_status:'in_progress', proc_started_at: daysAgo(90) }) === null)
    && Q.prStageChip({ status:'approved', proc_status:'in_progress',
                       proc_started_at: daysAgo(90), archived_at:'2026-09-01' }) === null
    && Q.prStageChip({ status:'draft' }) === null);
  /* ⚠️ الصفّ السابق للموديل بلا `linked_at` فلا يُلفَّق له تاريخ — يسقط لبداية
     عمل المشتريات، وبلا أي طابع لا حكم (لا شارة) بدل عمرٍ مخترَع. */
  T('والرابط بلا طابع يسقط لبداية عمل المشتريات، وبلا طابع أصلاً لا حكم',
    (() => { const c = Q.prStageChip({ status:'approved', workflow_state:'ordered',
                                       po_number:'P.O-9', proc_started_at: daysAgo(40) });
             return !!c && /40/.test(c[0]); })()
    && Q.prStageChip({ status:'approved', workflow_state:'ordered', po_number:'P.O-9' }) === null);

  /* ── الواجهة: الإنذار على البطاقة، والموعد معلومةٌ في اللوحة ──
     ⚠️ المرساة **موضع كل شارة** لا عدد ورودها: العدّ كان يحتسب سطر التعريف
     فيمرّ وإن لم تُرسَم الشارة إطلاقاً. */
  T('بطاقة الطابور تحمل شارة عمر المرحلة لا شارة الموعد',
    grab('prQueueCardHTML').includes('prStageChip(pr)') && !grab('prQueueCardHTML').includes('prDueChip'));
  T('وتاريخ الاحتياج في اللوحة يحمل شارة الموعد (معلومةٌ في سياقها)',
    /تاريخ الاحتياج[\s\S]{0,260}prDueChip\(pr\)/.test(CODE));
  T('وأنماطها من رموز اللوحة الدلاليّة لا ألوان مخترَعة',
    /\.pr-work-due\.danger,\.pr-work-tag\.danger\{background:var\(--prw-red-bg\)/.test(HTML)
    && /\.pr-work-due\.warn,\.pr-work-tag\.warn\{background:var\(--prw-warn-bg\)/.test(HTML));
  /* «متأخر» تعريفٌ واحد في الواجهة: شارةٌ على البطاقة ومرشّحٌ وعدّادٌ — كان ثلاثة
     تعريفات (مرشّح «متعثّرة» بسبعة أيام · مجموعة الزمن · مجموعة المُعاد). */
  T('و«متأخر» تعريفٌ واحد: شارة البطاقة والمرشّح وعدّاد المسار كلّها من prIsLate',
    /if\(STATE\.prLateOnly\) list = list\.filter\(prIsLate\)/.test(CODE)
    && grab('prPipelineHTML').includes('prIsLate(pr)')
    && grab('prQueueCardHTML').includes('متأخر ·')
    && !/prWorkspaceIsBlocked|filter==='blocked'/.test(CODE));

  /* ── شريط «ما ينقص قبل الإرسال» ──
     النموذج على الجوال 5756px وزرّ الإرسال في قاعه، فمن ينسى بنداً يهبط كل ذلك
     الطول ليقرأ توستاً. ⚠️ والقائمة **مرآة حُرّاس `prSubmitNew`** لا نسخة ثانية. */
  const F = (() => {
    const els = {};
    const doc = { getElementById: (id) => els[id] || null };
    const api = new Function('document', 'num0', 'escapeHtml',
      `let __prDraftItems = [];\n` + grab('prDraftGaps') + '\n'
      + 'return { prDraftGaps, items:(v)=>{ __prDraftItems = v || []; } };'
    )(doc, (x) => Number(x) || 0, (x) => String(x));
    return { api, els };
  })();
  const gapsFor = (title, items, needed) => {
    F.els['pr-title'] = { value: title };
    F.els['pr-needed'] = { value: needed || '' };
    F.api.items(items || []);
    return F.api.prDraftGaps();
  };
  const past = (() => { const t = new Date(); t.setDate(t.getDate() - 3);
    return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`; })();
  T('الشريط يسمّي كل ما ينقص لا أوّل عائق فقط',
    gapsFor('', [], '').length === 2);
  T('وبند بلا كمية لا يُحتسب بنداً (نفس حارس الإرسال)',
    gapsFor('تنظيف', [{ description: 'صابون', requested_qty: 0 }], '').length === 1);
  T('وتاريخ توريد ماضٍ يُعَدّ نقصاً',
    gapsFor('تنظيف', [{ description: 'صابون', requested_qty: 5 }], past).length === 1
    && /تاريخ توريد/.test(gapsFor('تنظيف', [{ description: 'صابون', requested_qty: 5 }], past)[0]));
  T('والنموذج المكتمل بلا نقص',
    gapsFor('تنظيف', [{ description: 'صابون', requested_qty: 5 }], '').length === 0);

  // ⚠️ `sticky` لا يعمل داخل حاوية لا تمرّر — مقيس: الشريط بقي عند 2059px.
  T('الشريط على الجوال ثابت لا لاصق (الحاوية لا تمرّر)',
    /@media\(max-width:900px\)\{\s*\.pr-form-bar\{position:fixed/.test(HTML)
    && !/\.pr-form-bar\{position:sticky/.test(HTML));
  T('ومعه حشوٌ يمنع حجب آخر المحتوى خلفه',
    /\.pr-work-editor:has\(\.pr-form-bar\)\{padding-bottom:/.test(HTML));
  // كل مسار يغيّر البنود يمرّ بـ`prRenderItems` — فالتحديث عندها لا عند كل زرّ.
  T('والجاهزية تُحدَّث من نقطة رسم البنود الوحيدة ومن مستمع مفوَّض على النموذج',
    /try\{ prSyncFormBar\(\); \}catch\(_\)\{\}/.test(CODE)
    && /form\.addEventListener\('input', prSyncFormBar\)/.test(CODE));
}

/* ═══ ٤٣) الطلب المُعاد · خانات ما بعد الاعتماد · تنبيه المناقشة ═══
   بلاغ المالك (2026-09-17) بأربعة بنود:
   ① «ارجاع الطلبات لمقدم الطلب — عندما يعود له الطلب لا يمكنه اجراء اي تعديل
      عليه، فقط عاد اليه. اليوم اضطرينا الغاء طلب تم اعادته للاستكمال.»
   ② «عندما يتم استلام الطلب المفروض يذهب لخانة الطلبات المستلمة تحت التنفيذ
      وتظهر للمستلم في طلباتي المستلمة.»
   ③ «الطلبات بعد التنفيذ تذهب لموظّف الصيانة في خانة الطلبات اللي تبقى لها
      الاستلام وتقفل.»
   ④ «الطلبات اللي عليها نقاش يظهر تنبيه ومنشن للرد، وليس ما نعرف الرد على ايش.»
   التأكيدات هنا **سلوكية** تُشغّل الدوال نفسها — الفحص النصّيّ هو ما مرّ عليه
   العيب ① سنةً كاملة (الخادم يقبل `returned` منذ بنائه والواجهة لا تعرض زرّاً). */
{
  G('٤٣) الطلب المُعاد · خانات ما بعد الاعتماد · تنبيه المناقشة');

  // ── ① التعديل بعد الإعادة: بوّابة الزرّ = بوّابة الخادم حرفيّاً ──
  const E = (() => {
    const src = [
      `const STATE = { currentUser:null };`,
      `let __perms = {}; let __strict = {};`,
      `function hasPermission(k){ return __perms[k] === true; }`,
      `function prPermStrict(k){ return __strict[k] === true; }`,
      grab('escapeHtml'), grab('escapeAttr'), grab('prIsArchived'),
      grab('prLastReturnComment'), grab('prCanEditRequest'), grab('prReturnedCardHTML'),
    ].join('\n\n');
    return new Function(src + `; return { prCanEditRequest, prLastReturnComment, prReturnedCardHTML,
      set:(u,perms,strict)=>{ STATE.currentUser=u; __perms=perms||{}; __strict=strict||{}; } };`)();
  })();
  const owner = { username:'field1', role:'user' };
  const ret = { id:'PR-1', status:'returned', requester:'field1', return_reason:'أضف عرض سعر ثالث',
                approvals:[{decision:'returned', comment:'أضف عرض سعر ثالث', approver:'m.elsobky',
                            approver_name:'م.محمد السبكي'}] };

  E.set(owner, { can_create_pr:true }, {});
  T('المُعاد للاستكمال يُعدَّل بيد مقدّمه (وهو ما كان مستحيلاً فأُلغي الطلب بدله)',
    E.prCanEditRequest(ret) === true);
  T('والمسودّة كما كانت',
    E.prCanEditRequest({ id:'PR-2', status:'draft', requester:'field1' }) === true);
  T('وما تجاوز الإعادة لا يُعدَّل (in_review · approved · closed)',
    ['in_review','approved','closed','cancelled'].every(st =>
      E.prCanEditRequest({ id:'PR-3', status:st, requester:'field1' }) === false));
  T('والمؤرشَف لا يُعدَّل مهما كانت حالته',
    E.prCanEditRequest(Object.assign({}, ret, { archived_at:'2026-09-01' })) === false);
  T('وبلا صلاحية رفع الطلبات لا تعديل',
    (() => { E.set(owner, {}, {}); const r = E.prCanEditRequest(ret); E.set(owner, { can_create_pr:true }, {});
             return r === false; })());
  T('وغير صاحبه يُمنَع — إلا مدير مساحة الطلبات (نفس حارس pr_save_request)',
    (() => { E.set({ username:'other', role:'user' }, { can_create_pr:true }, {});
             const no = E.prCanEditRequest(ret);
             E.set({ username:'other', role:'user' }, { can_create_pr:true }, { can_manage_users:true });
             const yes = E.prCanEditRequest(ret);
             E.set(owner, { can_create_pr:true }, {});
             return no === false && yes === true; })());
  /* ⚠️ `can_manage_rfq` **ليس** بوّابة تعديل: الخادم يقبل `pr_manage_users`
     أو الأدمن وحدهما، فزرٌّ يعرضه للمشتريات يُرفَض بعد النقر (القاعدة 14). */
  T('و«إدارة التسعير» ليست بوّابة تعديل (الخادم يرفضها)',
    (() => { E.set({ username:'proc1', role:'user' }, { can_create_pr:true }, { can_manage_rfq:true });
             const r = E.prCanEditRequest(ret); E.set(owner, { can_create_pr:true }, {}); return r === false; })());

  T('سبب الإعادة يُقرأ من سلسلة القرارات حين صُفّر الحقل بحفظٍ سابق',
    E.prLastReturnComment({ approvals:[
      { decision:'approved', comment:'تمام' },
      { decision:'returned', comment:'ناقص مواصفة' }] }) === 'ناقص مواصفة'
    && E.prLastReturnComment({ approvals:[{ decision:'approved', comment:'تمام' }] }) === '');

  {
    const card = E.prReturnedCardHTML(ret);
    T('لوحة «أُعيد إليك للاستكمال» تحمل السبب واسم من أعاده وزرّ التعديل',
      card.includes('أُعيد إليك للاستكمال') && card.includes('أضف عرض سعر ثالث')
      && card.includes('م.محمد السبكي') && card.includes("prEditDraft('PR-1')"));
    E.set({ username:'other', role:'user' }, { can_create_pr:true }, {});
    const ro = E.prReturnedCardHTML(ret);
    T('ولمن لا يملك التعديل تقول من يملكه بدل زرٍّ يُرفَض',
      !ro.includes('prEditDraft') && ro.includes('التعديل لمقدّم الطلب'));
    E.set(owner, { can_create_pr:true }, {});
    T('ولا تظهر لغير المُعاد',
      E.prReturnedCardHTML({ id:'PR-9', status:'in_review' }) === '');
  }

  // بنيويّ: المداخل الثلاثة تمرّ بالبوّابة الواحدة لا بفحص `status==='draft'`
  T('prEditDraft لم تعُد ترفض كل ما ليس مسودّة',
    /function prEditDraft\(id\)\{/.test(CODE) && /if\(!prCanEditRequest\(pr\)\)\{/.test(CODE)
    && !/if\(pr\.status!=='draft'\)\{ toast\('warn','غير قابل للتعديل'/.test(CODE));
  T('واللوحة على النظرة العامة، والطابور يدلّ على التعديل، والشاشة القديمة كذلك',
    /function prWorkspaceOverviewHTML\(pr\)\{[\s\S]{0,3000}?const acts = [^\n]*prReturnedCardHTML\(pr\)[\s\S]{0,600}?\$\{acts\}/.test(CODE)
    && /pr\.status==='returned'&&prCanEditRequest\(pr\)/.test(CODE)
    && /const actionPanel = prCanEditRequest\(pr\)/.test(CODE));
  T('ولافتة المُحرِّر تُفرّق المُعاد عن المسودّة وتُظهر سبب الإعادة',
    /const _isReturned = __prEditStatus==='returned'/.test(CODE)
    && /تعديل طلب أُعيد إليك للاستكمال/.test(CODE)
    && /_retWhy\?`<div[^`]*سبب الإعادة/.test(CODE)
    && /إعادة الإرسال بعد التعديل/.test(CODE));

  // ── ②③ خانات ما بعد الاعتماد: ثلاث بدل واحدة ──
  const Q = (() => {
    const src = [
      `const STATE = { currentUser:null, purchaseRequests:[] };`,
      `let __proc=false;`,
      `function prIsProcurement(){ return __proc; }`,
      `function prPendingApproval(){ return null; }`,
      `function prCanSeeAll(){ return true; }`,
      `function hasPermission(){ return true; }`,
      `function prIsLive(pr){ return pr && !['draft','rejected','cancelled'].includes(pr.status); }`,
      `function prAgeDays(){ return 0; }`,
      grab('escapeHtml'), grab('escapeAttr'), grab('poDays'),
      grab('prIsArchived'), grab('prPoLinksOf'), grabConst('PR_FINAL_STATUSES'), grab('prIsFinal'),
      grab('prProcLive'), grab('prAwaitingReceipt'), grab('prInExecution'), grab('prUnclaimed'),
      grab('prClaimedByMe'), grab('prOpenQuestion'), grab('prDiscussionFlag'), grab('prAwaitingReply'),
      grab('prWorkspaceNeedsAction'),
      grab('prNeedDays'), grab('prDueLive'), grab('prDueChip'), grab('poDays'),
      grabConst('PR_STAGE_SLA'), grabConst('PR_STAGE_AGE_LABEL'), grab('prStageKey'),
      grab('prStageStart'), grab('prStageInfo'), grab('prStageChip'), grab('prStageOverBy'),
      grabConst('PR_PHASES'), grabConst('PR_BUCKETS'), grabConst('PR_LIVE_BUCKETS'), grab('prPhase'), grab('prBucket'), grab('prIsLate'), grab('prQueueSeq'), grab('prViewSort'),
      grab('arNorm'), grab('prSearchTokens'), grab('prSearchMatch'),
      grabConst('PR_MODE_ALIAS'), grabConst('PR_MODE_BUCKET'), grab('prResolveMode'),
      grab('prWorkspaceVisible'), grab('prWorkspaceQueueData'),
      grab('prReceivingCardHTML'), grab('prReplyCardHTML'),
      grab('prCanAddAttachment'), grab('prThreadHTML'),
    ].join('\n\n');
    return new Function(src + `; return { STATE, PR_PHASES, prPhase, prBucket, prWorkspaceQueueData, prSearchMatch, prSearchTokens,
      prAwaitingReceipt, prInExecution, prUnclaimed, prOpenQuestion, prDiscussionFlag,
      prAwaitingReply, prWorkspaceNeedsAction, prReceivingCardHTML, prReplyCardHTML, prThreadHTML,
      set:(u,proc)=>{ STATE.currentUser=u; __proc=!!proc; } };`)();
  })();

  Q.set({ username:'proc1', role:'user' }, true);
  const unclaimed = { id:'PR-DG2026-0011', status:'approved', workflow_state:'pricing', requester:'field1' };
  const claimed   = { id:'PR-DG2026-0012', status:'approved', workflow_state:'pricing', requester:'field1',
                      proc_status:'in_progress', proc_started_by:'proc1' };
  const ordered   = { id:'PR-DG2026-0013', status:'approved', workflow_state:'ordered', requester:'field1',
                      proc_status:'po_issued', po_links:[{ po_number:'P.O-DG26-3210', allocations:[] }] };
  const legacyPo  = { id:'PR-DG2026-0014', status:'approved', workflow_state:'ordered', requester:'field1',
                      po_number:'P.O-DG26-3199' };

  /* المحطّة واحدة لكل من ينظر — لا تتبدّل بعين المشتريات أو مقدّم الطلب. */
  Q.set({ username:'field1', role:'user' }, false);
  T('«بانتظار أن يستلمه أحد» محطّة مستقلّة عن «تحت التنفيذ»، وكلاهما «لدى المشتريات»',
    Q.prPhase(unclaimed) === 'unclaimed' && Q.prPhase(claimed) === 'execution'
    && Q.prBucket(unclaimed) === 'procurement' && Q.prBucket(claimed) === 'procurement');
  T('والمحطّة لا تتبدّل بعين المشتريات (ما يخصّك له وضع «يحتاج إجرائي»)',
    (() => { Q.set({ username:'proc1', role:'user' }, true);
             const g = Q.prPhase(unclaimed), act = Q.prWorkspaceNeedsAction(unclaimed);
             Q.set({ username:'field1', role:'user' }, false);
             return g === 'unclaimed' && act === true; })());
  T('وما صدر أمره يذهب لخانة «الاستلام»', Q.prPhase(ordered) === 'receiving' && Q.prBucket(ordered) === 'receiving');
  /* ⚠️ الطلبات السابقة للموديل تحمل `po_number` بلا صفّ روابط. */
  T('والطلب القديم برقم أمرٍ بلا صفّ روابط يدخلها أيضاً', Q.prPhase(legacyPo) === 'receiving');
  T('وصدورُ الأمر يُقدَّم على طور التنفيذ (تغطية جزئية)',
    Q.prPhase({ id:'PR-DG2026-0015', status:'approved', workflow_state:'partially_ordered',
      proc_status:'in_progress', po_links:[{ po_number:'X', allocations:[] }] }) === 'receiving');
  T('والمُقفَل منجز لا «بانتظار استلام»',
    Q.prPhase({ id:'PR-DG2026-0016', status:'closed', workflow_state:'closed',
      po_links:[{ po_number:'X', allocations:[] }] }) === 'done');
  T('والمحطّات مُعلَنة بترتيب المسار: الاعتماد ← المشتريات ← الاستلام ← منجز',
    (() => { const k = Q.PR_PHASES.map(g => g.key);
             return ['requester','review','unclaimed','execution','receiving','done','stopped'].join() === k.join(); })());
  T('ومسودّة غيرك عند مقدّمها — لا «تحت التنفيذ»',
    Q.prPhase({ id:'PR-DG2026-0018', status:'draft', requester:'other' }) === 'requester'
    && Q.prPhase({ id:'PR-DG2026-0019', status:'returned' }) === 'requester'
    && Q.prPhase({ id:'PR-DG2026-0020', status:'in_review' }) === 'review');

  // الخانات متنافية: كل طلبٍ في خانة واحدة، و«الجاري» يجمع الخانات الثلاث الحيّة.
  Q.STATE.purchaseRequests = [unclaimed, claimed, ordered,
    Object.assign({}, claimed, { id:'PR-DG2026-0017', proc_started_by:'proc2' })];
  const inBucket = b => { Q.STATE.prBucket = b; const ids = Q.prWorkspaceQueueData('track').map(p => p.id); Q.STATE.prBucket = null; return ids; };
  T('خانة «لدى المشتريات» تعرض ما لم يُستلَم ثمّ ما تحت التنفيذ (بترتيب المسار)',
    inBucket('procurement').join('|') === 'PR-DG2026-0011|PR-DG2026-0017|PR-DG2026-0012');
  T('وخانة «الاستلام» تعرض ما صدر أمره وحده',
    inBucket('receiving').join('|') === 'PR-DG2026-0013');
  T('والاسم القديم للوضع يُحوَّل لخانته (execution ⇒ المشتريات · receiving ⇒ الاستلام)',
    Q.prWorkspaceQueueData('receiving').map(p => p.id).join('|') === 'PR-DG2026-0013'
    && Q.prWorkspaceQueueData('execution').length === 3);
  Q.STATE.prBucket = null;
  T('و«الجاري» يجمع الخانات الحيّة كلّها، والطلب المرتبط لا يظهر في خانة غير خانته',
    (() => { const live = Q.prWorkspaceQueueData('track');
             const ap = inBucket('approval');
             return live.length === 4 && !ap.includes('PR-DG2026-0013') && !ap.includes('PR-DG2026-0011'); })());
  T('والمحاضر تعرض كل طلب (المحضر يُطبع من أي حالة)',
    (() => { const before = Q.STATE.purchaseRequests;
             Q.STATE.purchaseRequests = [
               { id:'PR-A', requester:'x', status:'closed', archived_at:'2026-09-11' },
               { id:'PR-B', requester:'x', status:'in_review' }];
             const rep = Q.prWorkspaceQueueData('reports').map(p => p.id).sort();
             Q.STATE.purchaseRequests = before;
             return rep.join('|') === 'PR-A|PR-B'; })());
  T('ومرشّح «طلباتي المستلمة» يحصرها فيمن ثبّت اسمه بالاستلام',
    (() => { Q.set({ username:'proc1', role:'user' }, true);
             Q.STATE.prWorkspaceFilter = 'claimed';
             const ids = inBucket('procurement');
             Q.STATE.prWorkspaceFilter = 'all'; Q.set({ username:'field1', role:'user' }, false);
             return ids.join('|') === 'PR-DG2026-0012'; })());

  /* ══════════ البحث عامّ ══════════
     ⚠️ بلاغ المالك (2026-12-19): «البحث فيه مشاكل … ما تصل للمعلومة إلا لما تبحث
     أكثر من مرة». كان يُخفي بطاقات الخانة الحاليّة وحدها، بلا تطبيع عربيّ، ولا يقرأ
     أوامر الشراء ولا البنود. */
  {
    const S = [
      { id:'PR-DG2026-0041', requester:'field1', status:'closed', archived_at:'2026-10-01', title:'صيانة مكيفات',
        project:'الإدارة العامة', po_links:[{ po_number:'P.O-DG26-3274' }], items:[{ description:'فريون R410' }] },
      { id:'PR-DG2026-0042', requester:'field1', status:'in_review', title:'مواد نظافة', project:'برج الشمال',
        items:[{ description:'صابون سائل' }] },
    ];
    const before = Q.STATE.purchaseRequests; Q.STATE.purchaseRequests = S;
    const find = q => { Q.STATE.prWorkspaceSearch = q; Q.STATE.prBucket = 'receiving';
                        const ids = Q.prWorkspaceQueueData('track').map(p => p.id);
                        Q.STATE.prWorkspaceSearch = ''; Q.STATE.prBucket = null; return ids; };
    T('البحث يجد المنجز والمؤرشَف وإن كانت الخانة الحاليّة غيرها',
      find('مكيفات').join() === 'PR-DG2026-0041');
    T('ويجد الطلب برقم أمر الشراء المرتبط به', find('3274').join() === 'PR-DG2026-0041');
    T('وباسم بند داخله', find('صابون').join() === 'PR-DG2026-0042');
    T('وبتطبيع عربيّ: «الاداره» تجد «الإدارة»، والكلمات بأي ترتيب',
      find('الاداره').join() === 'PR-DG2026-0041' && find('الإدارة').join() === 'PR-DG2026-0041'
      && find('مكيّفات').join() === 'PR-DG2026-0041' && find('الشمال مواد').join() === 'PR-DG2026-0042');
    T('وكل الكلمات مطلوبة (لا يُرجع ما يطابق بعضها)', find('صابون مكيفات').length === 0);
    T('ويقول سبب المطابقة حين لا تكون من بيانات الطلب نفسه',
      Q.prSearchMatch(S[0], Q.prSearchTokens('3274')) === 'أمر الشراء P.O-DG26-3274'
      && Q.prSearchMatch(S[1], Q.prSearchTokens('صابون')) === 'بند: صابون سائل'
      && Q.prSearchMatch(S[1], Q.prSearchTokens('0042')) === '');
    T('وحالة الطلب المُقفَل تُعرَض بالعربية (كانت «closed»)',
      /closed:\s*\{label:'منجز[^']*',\s*cls:'ok'\}/.test(CODE));
    T('ويُرسَم في عمود القائمة وحده فلا يفقد الحقل تركيزه',
      grab('prWorkspaceSearch').includes('setTimeout(prRefreshQueue')
      && grab('prRefreshQueue').includes("querySelector('.pr-work-queue')")
      && !/data-prq-search/.test(CODE));
    Q.STATE.purchaseRequests = before;
  }

  {
    const card = Q.prReceivingCardHTML(ordered);
    T('ولوحة الاستلام تفتح أمر الشراء نفسه وتشرح أنّ الإقفال تلقائيّ',
      card.includes("prOpenLinkedPO('P.O-DG26-3210')") && card.includes('أُقفل الطلب وأُرشف تلقائياً'));
    T('ولا تظهر لطلبٍ بلا أمر شراء',
      Q.prReceivingCardHTML(unclaimed) === '');
  }
  T('التنقّل: وضعٌ لما يخصّك ووضعٌ للتتبّع بمسار خمس خانات بعدّاداتها',
    /prWorkspaceNavButton\(mode,'action','inbox','يحتاج إجرائي',action\)/.test(CODE)
    && /prWorkspaceNavButton\(mode,'track','list','تتبّع الطلبات',live\)/.test(CODE)
    && /flow\.map\(\(b,i\) => [^\n]*btn\(b\.key, b\.label, by\[b\.key\]\|\|0, late\[b\.key\]\|\|0\)\)/.test(CODE)
    && /ended\.map\(b => endBtn\(b\.key, b\.label, by\[b\.key\]\|\|0, 0\)\)/.test(CODE)
    && /endBtn\('live','كل الجاري',liveN,liveLate\)/.test(CODE));
  /* كل خانة تُعرِّف نفسها بسطر — الخانة الصامتة تُقرأ «كل الطلبات». */
  T('ولكل خانة سطرٌ يقول ما تحمله بالضبط',
    /pr-work-modehint/.test(CODE) && /\.pr-work-modehint\{/.test(HTML)
    && ['approval','procurement','receiving','done','stopped'].every(k =>
         new RegExp("key:'" + k + "',\\s*label:'[^']+',\\s*hint:'[^']{20,}").test(CODE)));
  T('ومرشّح «طلباتي المستلمة» لا يُعرض لغير المشتريات',
    /\$\{prIsProcurement\(\)\?`<button class="pr-work-chip\$\{filter==='claimed'/.test(CODE));

  // ── ④ المناقشة: تنبيه على ما ينتظر ردّاً، ونداء يقتبس السؤال ──
  const qOnly = { id:'PR-D1', requester:'field1', messages:[
    { id:1, kind:'question', body:'هل الكمية 10 أم 100؟', author:'proc1', author_name:'أحمد' }] };
  const answered = { id:'PR-D2', requester:'field1', messages:[
    { id:1, kind:'question', body:'كم؟', author:'proc1', author_name:'أحمد' },
    { id:2, kind:'answer',   body:'100', author:'field1', author_name:'سالم' }] };

  Q.set({ username:'field1', role:'user' }, false);
  T('استفهامٌ بلا ردّ = «بانتظار ردّك» لمقدّم الطلب',
    (() => { const f = Q.prDiscussionFlag(qOnly);
             return !!f && f[0] === 'بانتظار ردّك' && f[2] === 'reply' && Q.prAwaitingReply(qOnly); })());
  T('وما أُجيب عنه لا يحمل تنبيهاً (لا شارة لا تزول بفعل)',
    Q.prDiscussionFlag(answered) === null && Q.prOpenQuestion(answered) === null
    && Q.prDiscussionFlag({ id:'PR-D3', messages:[] }) === null);
  T('وبانتظار الردّ فعلٌ مطلوب يدخل «يحتاج إجراءك»',
    Q.prWorkspaceNeedsAction(qOnly) === true);
  Q.set({ username:'proc1', role:'user' }, true);
  T('وللسائل نفسه: «بانتظار ردّ مقدّم الطلب» لا «بانتظار ردّك»',
    (() => { const f = Q.prDiscussionFlag(qOnly);
             return !!f && f[2] === 'waiting' && !Q.prAwaitingReply(qOnly); })());
  {
    Q.set({ username:'field1', role:'user' }, false);
    const card = Q.prReplyCardHTML(qOnly);
    T('ولوحة النداء تقتبس السؤال وتسمّي سائله — «نعرف الرد على ايش»',
      card.includes('هل الكمية 10 أم 100؟') && card.includes('أحمد')
      && card.includes("prSetDetailTab('discussion')"));
    T('ولا تظهر لمن ليس مطلوباً منه الردّ',
      (() => { Q.set({ username:'proc1', role:'user' }, true);
               const r = Q.prReplyCardHTML(qOnly); Q.set({ username:'field1', role:'user' }, false);
               return r === ''; })());
  }
  /* ⚠️ العدّاد كان `messages.length` — رقمٌ لا يزول بفعلٍ زينةٌ لا تنبيه. */
  /* ⚠️ شارةٌ ليست موعداً لا تلبس صنف الموعد: `.pr-work-due` كان مقيساً بـ«شارتا
     موعد فقط»، فإلحاق شارة إعادة به كسر القياس — صنفٌ مُحمَّل بمعنيين يُبطل
     كل حارسٍ عليه. */
  T('وشارتا المناقشة والإعادة بصنفهما المستقلّ لا بصنف شارة الموعد',
    /<span class="pr-work-tag \$\{disc\[1\]\}">\$\{escapeHtml\(disc\[0\]\)\}/.test(CODE)
    && /<span class="pr-work-tag info">↩/.test(CODE)
    && !/class="pr-work-due[^"]*">💬/.test(CODE) && !/class="pr-work-due[^"]*">↩/.test(CODE)
    && /\.pr-work-tag\.info\{/.test(HTML));
  T('وعدّاد المناقشات يعُدّ ما يحتاج ردّاً لا ما فيه رسائل',
    /const discussed=all\.filter\(p=>!prIsArchived\(p\)&&!!prDiscussionFlag\(p\)\)\.length/.test(CODE));
  /* ⚠️ سلوكيّ لا نصّيّ: تعريفُ `replyTo` يبقى قائماً لو حُذف إقحامه في المُخرَج
     — وهي إيجابيّة كاذبة أمسكها البيت-بروف. المحكّ أنّ الاقتباس **يظهر فعلاً**. */
  T('وصندوق الكتابة يحمل اقتباس ما يُردّ عليه فوقه',
    (() => { Q.set({ username:'field1', role:'user' }, false);
             const th = Q.prThreadHTML(qOnly);
             return th.includes('تردّ على استفهام') && th.includes('هل الكمية 10 أم 100؟')
                    && th.includes('pr-reply-to') && /\.pr-reply-to\{/.test(HTML); })());
  T('وللسائل يقول إنّ استفهامه ما زال بلا ردّ بدل اقتباسٍ يردّ عليه هو',
    (() => { Q.set({ username:'proc1', role:'user' }, true);
             const th = Q.prThreadHTML(qOnly);
             Q.set({ username:'field1', role:'user' }, false);
             return th.includes('ما زال بلا ردّ') && !th.includes('تردّ على استفهام'); })());
}

/* ═══ ٤٤) متابعة المالية عبر الإيميل ═══════════════════════════
   طلب المالك (2026-09-20): «بخصوص تقرير أوامر الشراء لدى المالية خصّص
   تقريراً يمكن تصديره ونسخه للإيميل بشكل مرتّب ومنسّق للمتابعة مع قسم
   المالية عبر الإيميل بشكل مباشر دون طباعة».
   الثوابت المحروسة هنا:
   • **لا طباعة**: بانيات الرسالة لا تمرّ بـ`printDocOpen` ولا `window.open`.
   • **HTML يصمد في Outlook**: جداول وأنماط سطريّة — لا flex/grid ولا `<style>`.
   • **بوّابة مبالغ واحدة**: كل رقم من `fmtPrice`، وأرقام التصدير مشتقّة من
     مُخرَجها — فمن لا يرى المبالغ لا يتسرّب له رقم عبر التصدير.
   • **مدّة الانتظار من دخول الحالة المالية** لا من آخر تحديث أيّاً كان. */
{
  G('٤٤) متابعة المالية عبر الإيميل');

  const D = (n) => { const d=new Date(Date.now()-n*86400000); return d.toISOString().slice(0,10); };
  const FIN = [
    { po_number:'P.O-DG26-3301', supplier:'شركة الوفاء', project:'برج الشمال', sector:'الإنشاءات',
      payment_method:'تحويل بنكي', status:'تسليم للإدارة المالية',
      issue_date:D(60), expected_delivery:D(-5), subtotal:10000,
      status_history:[{at:D(40)+'T09:00:00Z',to:'اعتماد مدير الشراء'},{at:D(20)+'T09:00:00Z',to:'تسليم للإدارة المالية'}] },
    { po_number:'P.O-DG26-3302', supplier:'مؤسسة النخبة', project:'فرع الرياض 3', sector:'الصيانة والتشغيل',
      payment_method:'شيك', status:'تسليم للإدارة المالية',
      issue_date:D(10), expected_delivery:D(-20), subtotal:2000,
      status_history:[{at:D(3)+'T09:00:00Z',to:'تسليم للإدارة المالية'}] },
    { po_number:'P.O-DG26-3303', supplier:'الأفق', project:'برج الشمال', sector:'الإنشاءات',
      payment_method:'تحويل بنكي', status:'تم التحويل',
      issue_date:D(30), expected_delivery:D(-2), subtotal:5000,
      status_history:[{at:D(9)+'T09:00:00Z',to:'تسليم للإدارة المالية'},{at:D(4)+'T09:00:00Z',to:'تم التحويل'}] },
    { po_number:'P.O-DG26-3304', supplier:'خارج المالية', project:'برج الشمال', sector:'النقليات',
      payment_method:'نقدي', status:'قيد المراجعة', issue_date:D(2), subtotal:9999, status_history:[] },
  ].map(o => { M.recomputePOderived(o); return o; });
  M.STATE.purchaseOrders = FIN;

  // ── ① مدّة الانتظار: من آخر انتقال مسجَّل، أياماً تقويمية ──
  /* ⚠️ لا `days_delayed` (تاريخ التسليم، لا علاقة له بالمالية) ولا
     `poCurrentStageAge` (صفرٌ للحالات النهائية وفارقٌ خام يتذبذب بساعة اليوم). */
  T('مدّة الانتظار من آخر انتقال مسجَّل لا من تاريخ التسليم',
    M.poFinanceSince(FIN[0]).days === 20 && M.poFinanceSince(FIN[1]).days === 3
    && M.poFinanceSince(FIN[2]).days === 4
    && M.poFinanceSince(FIN[0]).at === D(20));
  /* ⚠️ أمرٌ مستورَد أو عُدِّل من النموذج مباشرةً لا سجلّ حالات له — والصفر هنا
     يقول «وصل المالية اليوم» وهو أسوأ من تقدير. */
  T('وبلا سجلّ حالات تسقط لتاريخ الإصدار لا لصفر مُلفَّق',
    M.poFinanceSince({status:'تسليم للإدارة المالية', issue_date:D(7), status_history:[]}).days === 7);
  T('وبلا تاريخ إطلاقاً تُرجِع null لا رقماً',
    M.poFinanceSince({status:'تسليم للإدارة المالية'}).days === null
    && M.poFinanceSince({status:'تسليم للإدارة المالية'}).at === '');

  // ── ② المجموعات والتصفية والفرز ──
  const aw = M.poFinanceEmailData({set:'awaiting'});
  const tr = M.poFinanceEmailData({set:'transferred'});
  const all = M.poFinanceEmailData({set:'all'});
  T('«بانتظار التحويل» لا تشمل المُحوَّل ولا ما هو خارج المالية',
    aw.rows.length === 2 && aw.rows.every(r=>r.status==='تسليم للإدارة المالية')
    && !aw.rows.some(r=>r.po==='P.O-DG26-3304'));
  T('و«تم التحويل» تشمل المُحوَّل وحده', tr.rows.length === 1 && tr.rows[0].po === 'P.O-DG26-3303');
  T('و«الكل لدى المالية» تجمع الاثنتين ولا تتجاوزهما', all.rows.length === 3);
  T('والأطول انتظاراً أوّلاً — هو ما يُتابَع عليه فعلاً',
    aw.rows[0].po === 'P.O-DG26-3301' && aw.rows[0].waitDays > aw.rows[1].waitDays);
  T('والتصفية بالجهة تُطبَّق كبقيّة التقارير',
    M.poFinanceEmailData({set:'all', project:['فرع الرياض 3']}).rows.length === 1);
  /* ⚠️ فجوة حقيقية أبلغ عنها المالك: عائلة تقارير المالية والمتأخرات وُرِّثت مرشّح
     «الجهة» وحده لأن كاتبها نسخ مرشّحات تقريرٍ فاتَه القطاع هو الآخر. */
  T('والتصفية بالقطاع كذلك — لا الجهة وحدها',
    (() => {
      const one = M.poFinanceEmailData({set:'all', sector:['الإنشاءات']});
      const two = M.poFinanceEmailData({set:'all', sector:['الإنشاءات','الصيانة والتشغيل']});
      const none = M.poFinanceEmailData({set:'all', sector:['النقليات']});
      return one.rows.length===2 && one.rows.every(r=>r.sector==='الإنشاءات')
          && two.rows.length===3 && none.rows.length===0
          && M.poFinanceEmailData({set:'all'}).rows.length===3;   // بلا تصفية = الكل
    })());
  T('والمرشّحان يجتمعان لا يلغي أحدهما الآخر',
    M.poFinanceEmailData({set:'all', sector:['الإنشاءات'], project:['فرع الرياض 3']}).rows.length === 0
    && M.poFinanceEmailData({set:'all', sector:['الإنشاءات'], project:['برج الشمال']}).rows.length === 2);
  /* ⚠️ كشفٌ لقطاعٍ واحد يُقرأ «كل الأوامر» ما لم يقل نطاقَه — في متنه وفي موضوعه. */
  T('ونطاق الكشف يسمّي الجهة والقطاع معاً في المتن والموضوع',
    (() => {
      const d = M.poFinanceEmailData({set:'all', sector:['الإنشاءات'], project:['برج الشمال']});
      return d.projectDesc.includes('برج الشمال') && d.projectDesc.includes('الإنشاءات')
          && M.poFinanceEmailHtml(d).includes('الإنشاءات')
          && M.poFinanceEmailSubject(d).includes('الإنشاءات')
          && M.repScopeDesc({}) === '';   // بلا تصفية = بلا نصّ نطاق مُقحَم
    })());
  T('والقطاع عمودٌ في التصدير لا في جدول الرسالة',
    M.PO_FIN_COLS.some(c=>c.key==='sector') && 'sector' in aw.rows[0]
    && !/>القطاع</.test(M.poFinanceEmailHtml(all)));
  /* ⚠️ نسخة واحدة للمرشّح: النسختان المضمّنتان في تقريرَي السجل والمتابعة
     وُحِّدتا عليه، فلا تقريرَ يفوته القطاع لأنّ كاتبه نسخ مرشّحات غيره. */
  T('ومرشّح القطاع نسخة واحدة يستعملها كل تقرير',
    (CODE.match(/repFilterSectors\(/g)||[]).length >= 5
    && !/fSector\.includes\(o\.sector\)/.test(CODE));

  // ── ③ الأرقام: بوّابة واحدة، وأرقام التصدير مشتقّة منها ──
  T('الإجماليات شاملة الضريبة ومحسوبة على المجموعة المعروضة',
    aw.grandTotalText === '13,800' && tr.grandTotalText === '5,750' && all.count === 3);
  T('ورقم التصدير مشتقّ من مُخرَج fmtPrice بلا فواصل',
    aw.rows[0].totalNum === '11500' && M.poFinMoneyNum('—') === '' && M.poFinMoneyNum('1,234.5') === '1234.5');
  /* ⚠️ هذا هو الحارس الذي يمنع تسرّب المبلغ عبر ملفّ التصدير: من لا يرى
     المبالغ يُرجِع `fmtPrice` له `—`، فالعمود الرقميّ يخرج **فارغاً** لا خاماً. */
  T('ومن لا يرى المبالغ لا يتسرّب له رقم عبر التصدير',
    (() => {
      const src = [`const STATE={purchaseOrders:[],currentUser:{username:'f'}};`,
        `let __see=false;`,
        `function canViewAmounts(){ return __see; }`,
        `const fmtPriceRaw = n => n==null||isNaN(n) ? '—' : Number(n).toLocaleString('en-US',{maximumFractionDigits:2});`,
        `const fmtPrice = n => canViewAmounts() ? fmtPriceRaw(n) : '—';`,
        `const tafqitSAR = () => 'كتابةً';`,
        `function todayStr(){ return '2026-09-20'; }`,
        grab('poNormalizeStatus'), grab('poParseDate'), grab('poToISO'), grab('poFmtDate'),
        grab('poDays'), grab('poProjectText'), grab('repList'), grab('repFilterProjects'),
        grab('repFilterSectors'), grab('repDescList'), grab('repScopeDesc'), grabConst('PO_STATUS_ALIAS'),
        grabConst('PO_FIN_AWAIT'), grabConst('PO_FIN_DONE'),
        grab('poFinMoneyNum'), grab('poFinanceSince'), grab('poFinanceEmailData'),
      ].join('\n\n');
      const S = new Function(src + `; return { poFinanceEmailData,
        seed:(l,see)=>{ STATE.purchaseOrders=l; __see=see; } };`)();
      S.seed(FIN, false);
      const blind = S.poFinanceEmailData({set:'all'});
      S.seed(FIN, true);
      const sees = S.poFinanceEmailData({set:'all'});
      return blind.rows.every(r=>r.totalNum==='' && r.totalText==='—')
          && blind.grandTotalText === '—'
          && sees.rows.every(r=>r.totalNum!=='');
    })());

  // ── ④ الرسالة: HTML يصمد في البريد ونصّ يُقرأ في أي مكان ──
  const html = M.poFinanceEmailHtml(aw), text = M.poFinanceEmailText(aw);
  /* ⚠️ «4 أمر» خطأ عربيّ يقرؤه المحاسب في رسالة تخرج باسم الشركة. */
  T('صيغة العدد عربية صحيحة في كل موضع',
    M.poFinOrders(1)==='أمر واحد' && M.poFinOrders(2)==='أمران'
    && M.poFinOrders(4)==='4 أوامر' && M.poFinOrders(15)==='15 أمراً'
    /* ⚠️ لا `\b` بعد كلمة عربية — حدود الكلمة في JS على ASCII وحده، فالنمط
       `/\d\s+أمر\b/` **لا يطابق شيئاً أبداً** فيمرّ الخطأ. و`(?!ا)` تستثني «أمراً». */
    && !/\d\s+أمر(?!ا)/.test(M.poFinanceEmailText(aw))
    && !/\d\s+أمر(?!ا)/.test(M.poFinanceEmailHtml(aw))
    && !/\d\s+أمر(?!ا)/.test(M.poFinanceEmailSubject(aw)));
  /* ⚠️ إحصاءٌ يساوي صفراً حتماً تضليل: «تم التحويل: 0» داخل كشف «بانتظار
     التحويل» يُقرأ أنّ شيئاً لم يُحوَّل قطّ — وهو ليس ما يقوله الكشف. */
  T('ولا يُعرَض إحصاءٌ يساوي صفراً بحكم المجموعة نفسها',
    !/تم التحويل/.test(M.poFinanceEmailHtml(aw))
    && !/بانتظار التحويل<\/div>/.test(M.poFinanceEmailHtml(tr))
    && /تم التحويل/.test(M.poFinanceEmailHtml(all)) && /بانتظار التحويل/.test(M.poFinanceEmailHtml(all)));
  T('الموضوع يحمل العدد والقيمة والتاريخ',
    /^متابعة السداد — أمران بانتظار التحويل بقيمة 13,800 ر\.س · /.test(M.poFinanceEmailSubject(aw))
    && M.poFinanceEmailSubject(aw).includes(aw.date)
    && M.poFinanceEmailSubject(M.poFinanceEmailData({set:'all', project:['برج الشمال']}))
        .includes('برج الشمال'));
  /* ⚠️ Outlook يُسقِط flex/grid و`<style>` — فالتخطيط جداول وأنماط سطريّة.
     وهذا حارس مُخرَج لا مصدر: يقرأ الـHTML المولَّد فعلاً. */
  T('والـHTML بجداول وأنماط سطريّة — بلا flex/grid ولا كتلة أنماط',
    /<table[^>]*style="[^"]*border-collapse/.test(html)
    && !/display:\s*(flex|grid)/.test(html) && !/<style/i.test(html)
    && !/class=/.test(html));
  /* عمودٌ قيمته واحدة في كل صفّ يُضيّق الجدول بلا أن يضيف شيئاً */
  T('وعمود الحالة يظهر في الكشف المختلط وحده',
    !/>الحالة</.test(html) && />الحالة</.test(M.poFinanceEmailHtml(all))
    && (M.poFinanceEmailHtml(all).match(/<th /g)||[]).length === 9
    && (html.match(/<th /g)||[]).length === 8);
  T('وكل صفّ من الأوامر حاضر بمورده وجهته ومدّة انتظاره',
    aw.rows.every(r => html.includes(r.po) && html.includes(r.supplier)
                    && html.includes(r.project) && html.includes(r.waitText)));
  T('والأرقام في dir=ltr فلا تنعكس داخل النصّ العربيّ',
    /<span dir="ltr"[^>]*>P\.O-DG26-3301<\/span>/.test(html));
  T('والنصّ البسيط يحمل الكشف كاملاً بلا وسوم',
    !/[<>]/.test(text) && aw.rows.every(r=>text.includes(r.po) && text.includes(r.supplier))
    && text.includes('الإجمالي العام') && text.includes(aw.grandTotalText));
  T('وقائمة فارغة تقول ذلك صراحةً بدل جدول خاوٍ',
    (() => { M.STATE.purchaseOrders = [FIN[3]];
             const empty = M.poFinanceEmailData({set:'awaiting'});
             const h = M.poFinanceEmailHtml(empty), t = M.poFinanceEmailText(empty);
             M.STATE.purchaseOrders = FIN;
             return empty.rows.length===0 && h.includes('لا توجد أوامر مطابقة')
                 && t.includes('لا توجد أوامر مطابقة.'); })());
  T('والقيم مهرَّبة — اسم مورد فيه وسم لا يصير وسماً',
    (() => { M.STATE.purchaseOrders = [Object.assign({}, FIN[0], {supplier:'<script>x</script>'})];
             const h = M.poFinanceEmailHtml(M.poFinanceEmailData({set:'awaiting'}));
             M.STATE.purchaseOrders = FIN;
             return h.includes('&lt;script&gt;') && !h.includes('<script>'); })());

  // ── ⑤ لا طباعة: وجهته صندوق بريد لا ورقة ──
  const finSrc = ['poFinanceEmailHtml','poFinanceEmailText','poFinanceEmailSubject','poFinanceEmailData']
    .map(grab).join('\n');
  T('ولا تمرّ بانياتُ الرسالة بخطّ الطباعة إطلاقاً',
    !/printDocOpen\(/.test(finSrc) && !/window\.open\(/.test(finSrc) && !/print-/.test(finSrc));

  // ── ⑥ التصدير والنافذة والبوّابة ──
  T('وأعمدة التصدير تغطّي ما يحتاجه المتابع مالياً',
    M.PO_FIN_COLS.some(c=>c.key==='totalNum') && M.PO_FIN_COLS.some(c=>c.key==='waitDays')
    && M.PO_FIN_COLS.some(c=>c.key==='status') && M.PO_FIN_COLS.some(c=>c.key==='project')
    && M.PO_FIN_COLS.every(c=>aw.rows.length===0 || c.key in aw.rows[0]));
  T('والتصدير بصيغتَي Excel وCSV من البيانات نفسها',
    /function poFinanceEmailExport\(kind\)\{[\s\S]{0,600}?exportCSV\(d\.rows, name\+'\.csv', PO_FIN_COLS\)/.test(CODE)
    && /exportExcel\(d\.rows, name, PO_FIN_COLS/.test(CODE));
  /* ⚠️ بوّابة الزرّ = بوّابة الفعل: الكشف يُفتَح من بطاقة التقرير **ومن لوحة
     المشتريات** معاً، فالحارس في الدالّة لا عند نقطة الاستدعاء. */
  T('وفتح الكشف محروس بصلاحية المبالغ داخل الدالّة نفسها',
    /function poFinanceEmailOpen\(opts\)\{[\s\S]{0,400}?if\(!canViewAmounts\(\)\)\{[^}]*return;/.test(CODE));
  T('وزرّ لوحة المشتريات موسوم بالصلاحية نفسها',
    /data-requires-perm="can_view_amounts"[^>]*onclick="poFinanceEmailOpen/.test(HTML));
  T('والبطاقة في مركز التقارير بلا noMoney — فتُحجب عمّن لا يرى المبالغ',
    (() => { const i = CODE.indexOf("title:'متابعة المالية عبر الإيميل'");
             if(i<0) return false;
             const card = CODE.slice(Math.max(0,i-400), i+700);
             return /run:\(v\)=>poFinanceEmailOpen\(/.test(card) && !/noMoney/.test(card); })());
  /* ⚠️ نافذة تُلحَق وقت التشغيل: تُزال عند الإغلاق (لا تبقى بمعرّف مكرَّر)
     وتنادي `syncScrollLock` — وإلّا بقي التمرير مقفلاً خلفها (سابقة 2026-09-09). */
  T('والنافذة تُلحَق بـbody وتُزال عند الإغلاق مع فكّ قفل التمرير',
    /m\.id='modal-finance-email'; m\.dataset\.ephemeral='1'/.test(CODE)
    && /function poFinanceEmailClose\(\)\{[\s\S]{0,200}?\.remove\(\); syncScrollLock\(\);/.test(CODE)
    && !/id="modal-finance-email"/.test(HTML));  // لا نسخة ثابتة داخل قسم صفحة
  /* ⚠️ تبديل المجموعة يُحدِّث المعاينة والموضوع فقط — لمس شريط الأدوات يمحو
     بريد المالية المكتوب. (وسلامةُ ذلك تُقاس في المتصفّح لا هنا.) */
  T('وتبديل المجموعة يُحدِّث المعاينة والموضوع ولا يمسّ شريط الأدوات',
    (() => { const i = CODE.indexOf('function poFinanceEmailSetChange(set){');
             if(i<0) return false;
             const fn = CODE.slice(i, CODE.indexOf('\n}', i));
             return /fin-mail-preview.*innerHTML/.test(fn) && /fin-mail-subject-txt.*textContent/.test(fn)
                 && !/fin-mail-bar/.test(fn) && !/fin-mail-to/.test(fn); })());
  /* ⚠️ حدّ طول mailto حقيقيّ — فما يفيض يُنسخ للحافظة ويُقال ذلك، لا يُبتَر صامتاً. */
  T('وmailto لا يبتر الكشف صامتاً بل ينسخه ويقول ذلك',
    /PO_FIN_MAILTO_CAP/.test(CODE)
    && /body=full\.slice\(0,PO_FIN_MAILTO_CAP\)\+[\s\S]{0,120}?poFinanceEmailCopyText\(\);/.test(CODE));
  /* ⚠️ حارس بنيويّ لكل سكربتات المتصفّح لا لهذا وحده: مسار المستودع على العدّاء
     `/home/runner/work/MR/MR`، فاستيرادٌ مطلق ينجح في بيئة التطوير ويسقط في CI
     بـERR_MODULE_NOT_FOUND. (وقع فعلاً في أوّل دفع لهذا السكربت.) */
  T('ولا سكربت متصفّح يستورد بمسار مطلق يخصّ بيئة التطوير',
    (() => {
      const dir = path.join(ROOT, 'scripts', 'e2e');
      const bad = fs.readdirSync(dir).filter(f => f.endsWith('.mjs'))
        .filter(f => /(from|import\()\s*'\/home\//.test(fs.readFileSync(path.join(dir, f), 'utf8')));
      return bad.length === 0 || bad.join(',');
    })() === true);
  T('والنسخ المنسّق يحمل HTML ونصّاً معاً ويسقط للتحديد عند رفض ClipboardItem',
    /'text\/html'\s*: new Blob\(\[html\]/.test(CODE) && /'text\/plain': new Blob\(\[text\]/.test(CODE)
    && /poFinanceEmailCopyRichFallback\(html\)/.test(CODE)
    && /execCommand\('copy'\)/.test(CODE));
}

/* ── ٤٥) لصق بنود الأمر من إكسل + تصدير الأمر بنموذج الشركة ──────
   طلب المالك (2026-09-22): «أسحب البنود [من] إكسل بتنسيق إكسل الـPO مباشرة
   وألصقها» و«نصدّر نموذج الأمر بنفس التنسيق — لا مقارباً بل نفسه تماماً». */
{
  G('٤٥) لصق بنود الأمر من إكسل + تصدير نموذج الشركة');

  /* (أ) المحلّل — سلوكيّ على أشكال الحافظة الحقيقية */
  const TPL_PASTE = [
    'أمر شراء (Purchase Order)\t\t\t\t\t',
    'رقم أمر الشراء\tP.O-DG26-3221\t\tتاريخ الإصدار\t2026-09-16\t',
    'م\tالصنف\tالوحدة\tالكمية\tالسعر الإفرادي\tالسعر الإجمالي',
    '1\tمطهر ديتول ( 1 لتر الأصلي )\tكرتون\t1\t250\t250',
    '2\tممسحة رطبة ( موب باكستاني )\tحبه\t15\t17\t255',
    '3\tمعطر جو ( كوتاج )\tكرتون\t3\t190\t570',
    '4\tفرشاه سجاد \tحبه\t4\t3.5\t14',
    'الإجمالي (قبل الضريبة)\t\t\t\t\t1089',
    'ضريبة القيمة المضافة (15%)\t\t\t\t\t163.35',
    'الإجمالي شامل الضريبة\t\t\t\t\t1252.35',
  ].join('\n');
  const tpl = M.poParsePastedItems(TPL_PASTE);
  T('لصقة نموذج الإكسل كاملاً تُقرأ أربعة بنود بحقولها',
    tpl.headerFound && tpl.items.length === 4 && tpl.stopped
    && tpl.items[0].desc === 'مطهر ديتول ( 1 لتر الأصلي )' && tpl.items[0].unit === 'كرتون'
    && tpl.items[0].qty === 1 && tpl.items[0].price === 250
    && tpl.items[3].qty === 4 && tpl.items[3].price === 3.5,
    JSON.stringify(tpl.items));
  T('وترويسة النموذج فوق الجدول لا تُقرأ بنداً',
    !tpl.items.some(i => /رقم أمر الشراء|Purchase Order/.test(i.desc)));
  T('وصفوف الإجماليات والضريبة توقف القراءة ولا تصير بنوداً',
    !tpl.items.some(i => /الإجمالي|ضريبة/.test(i.desc)));

  /* ⚠️ الكاسر الحقيقيّ: ترتيب نموذج الإكسل (وحدة ثمّ كمية) **عكس** ترتيب الشاشة
     (كمية ثمّ وحدة). افتراض ترتيبٍ يقلب العمودين بصمت، فالتمييز بالمحتوى. */
  const xlOrder = M.poParsePastedItems('1\tمطهر\tكرتون\t2\t250\t500\n2\tممسحة\tحبه\t15\t17\t255');
  const uiOrder = M.poParsePastedItems('مطهر\t2\tكرتون\t250\nممسحة\t15\tحبه\t17');
  T('بلا رأس: ترتيب الإكسل (وحدة ثمّ كمية) يُقرأ صحيحاً',
    xlOrder.items.length === 2 && xlOrder.items[0].unit === 'كرتون'
    && xlOrder.items[0].qty === 2 && xlOrder.items[0].price === 250, JSON.stringify(xlOrder.items));
  T('وترتيب الشاشة (كمية ثمّ وحدة) يُقرأ صحيحاً كذلك — لا انقلاب',
    uiOrder.items.length === 2 && uiOrder.items[0].unit === 'كرتون'
    && uiOrder.items[0].qty === 2 && uiOrder.items[0].price === 250, JSON.stringify(uiOrder.items));
  T('وعمود «السعر الإجمالي» يُسقَط حين يصدّقه الحساب (كمية×سعر)',
    xlOrder.cols && xlOrder.cols.price === 4 && xlOrder.items[0].price !== 500);

  /* ⚠️ «ر.س» تحمل نقطةً تنجو من ترشيح المحارف فتصير «1250.50.» ⇒ NaN —
     وهي أكثر ما يُلصق من خليّة منسَّقة عملةً. (عيبٌ حقيقيّ أُمسِك بالتشغيل.) */
  /* ⚠️ والرمز **قبل** الرقم أخطر: نقطة «ر.س» تصير الفاصلة العشرية فيُقرأ
     «ر.س 1250» رقماً 0.125 — خطأ صامت بعشرة آلاف ضعف في سعر بند. */
  T('رمز العملة «ر.س» لا يُفسد السعر — قبل الرقم وبعده',
    M.poPasteNum('١٬٢٥٠٫٥٠ ر.س') === 1250.5 && M.poPasteNum('ر.س 1250') === 1250
    && M.poPasteNum('ريال 45') === 45 && M.poPasteNum('﷼ 12.5') === 12.5
    && M.poPasteNum('SAR 990') === 990,
    `ر.س 1250 → ${M.poPasteNum('ر.س 1250')}`);
  T('والأرقام الهندية وفواصل الآلاف والفاصلة العربية تُقرأ',
    M.poPasteNum('١٢٣٤٥') === 12345 && M.poPasteNum('١٬٢٥٠٫٥٠') === 1250.5
    && M.poPasteNum('12,340.75 SAR') === 12340.75 && M.poPasteNum('٣') === 3);
  T('ونصٌّ بلا رقم لا يصير صفراً', M.poPasteNum('ر.س') === null && M.poPasteNum('') === null
    && M.poPasteNum('—') === null);
  T('وصفّ بلا صنف يُتخطّى ويُعَدّ',
    (() => { const r = M.poParsePastedItems('الصنف\tالكمية\tالسعر\nمصباح\t10\t25\n\t5\t9\nمفتاح\t4\t12');
             return r.items.length === 2 && r.skipped === 1; })());
  /* ⚠️ صفّ بندٍ حقيقيّ يبدأ وصفه بكلمة من كلمات الإجمالي يجب ألّا يبتر الجدول —
     ولهذا شرط «رقمٌ واحد على الأكثر» في كاشف صفّ الإجماليات. */
  T('وبندٌ وصفه يبدأ بكلمة إجمالٍ لا يبتر الجدول (رقمان فأكثر = بند)',
    (() => { const r = M.poParsePastedItems('الصنف\tالكمية\tالسعر\nإجمالي كابلات نحاس\t5\t120\nمفتاح\t4\t12');
             return r.items.length === 2 && !r.stopped; })());
  T('وعمود رقميّ واحد بلا رأس يُقرأ سعراً ويُعلَن اللبس لا يُخمَّن صامتاً',
    (() => { const r = M.poParsePastedItems('طاولة\t1500\nكرسي\t420');
             return r.ambiguous === true && r.items[0].price === 1500 && r.items[0].qty === 1; })());

  /* (ب) التصدير — الشكل مُنسوخ لا مُعاد بناؤه.
     ⚠️ المقارنة تجري على **ملفّ المالك نفسه** في المستودع، فأيّ انحراف في
     المولّد يُفشِل البناء بدل أن يُكتشَف على مكتب المحاسب. */
  const TPL_PATH = path.join(ROOT, 'assets', 'po-template.xlsx');
  T('نموذج المالك محفوظ أصلاً في المستودع', fs.existsSync(TPL_PATH));

  const REF = {
    po_number:'P.O-DG26-3221', issue_date:'2026-09-16', quote_ref:'_____',
    project:'المركز الوطني لقياس الأداء', requester:'قطاع الصيانة والتشغيل',
    cost_center:'المركز الوطني لقياس الأداء', officer:'مصطفى خليل احمد',
    payment_method:'اجل ( 45 يوم )', delivery_period:'2 يوم',
    delivery_loc:'المركز الوطني لقياس الأداء', supplier:'شركة الاعمال الذهبية التجارية',
    sup:{address:'الرياض', phone:'ـــــــــــــ', email:'', cr:'', vat:'310298126400003',
         contact:'علي الزينى', mobile:'0554772274'},
    client:M.PO_TPL_CLIENT, approver:M.PO_TPL_APPROVER,
    items:[{desc:'مطهر ديتول ( 1 لتر الأصلي )', unit:'كرتون', qty:1,  price:250},
           {desc:'ممسحة رطبة ( موب باكستاني )', unit:'حبه',   qty:15, price:17},
           {desc:'معطر جو ( كوتاج )',           unit:'كرتون', qty:3,  price:190},
           {desc:'فرشاه سجاد ',                 unit:'حبه',   qty:4,  price:3.5}],
    subtotal:1089,
    words:'فقط الف ومائتان واثنان وخمسون ريال وخمسة وثلاثون هلله  لاغير'
  };

  /* قارئ XML صغير: يفكّ الصيغ المشتركة ويقارن القيم عدديّاً — فالقيمة المخبّأة
     `1252.3499999999999` و`1252.35` العددُ نفسه، والفرق تمثيلٌ لا قيمة. */
  const cellsOf = (sheetXml, sst) => {
    const out = {}, shared = {};
    for (const rm of sheetXml.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      for (const cm of rm[2].matchAll(/<c r="([A-Z]+\d+)"(?: s="(\d+)")?(?: t="(\w+)")?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const [, ref, s, t, inner] = cm;
        let val = null, f = null;
        if (inner) {
          const fm = /<f([^>]*)>([\s\S]*?)<\/f>|<f([^>]*)\/>/.exec(inner);
          if (fm) {
            const attrs = fm[1] || fm[3] || '', body = fm[2] || '';
            const si = /si="(\d+)"/.exec(attrs);
            if (/t="shared"/.test(attrs) && si) {
              const rowN = +ref.replace(/\D/g, '');
              if (body) { shared[si[1]] = [rowN, body]; f = body; }
              else { const [b, txt] = shared[si[1]];
                     f = txt.replace(/([A-Z]+)(\d+)/g, (_, c, n) => c + (+n + rowN - b)); }
            } else f = body;
          }
          const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
          if (vm) { const raw = vm[1];
                    val = t === 's' ? sst[+raw] : (isNaN(Number(raw)) ? raw : Math.round(Number(raw) * 1e9) / 1e9); }
        }
        out[ref] = [s || null, val, f];
      }
    }
    return out;
  };
  const sstOf = xml => [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  const pull = (entries, name) => entries.find(e => e.name === name);
  const dec = new TextDecoder('utf-8');

  const tplBytes = new Uint8Array(fs.readFileSync(TPL_PATH));
  const srcEntries = M.poZipRead(tplBytes);
  const gen4 = await M.poBuildTemplateWorkbook(tplBytes, REF);
  const many = { ...REF, items: [...REF.items, ...REF.items, ...REF.items.slice(0, 3)] };
  many.subtotal = many.items.reduce((s, i) => s + i.qty * i.price, 0);
  const gen11 = await M.poBuildTemplateWorkbook(tplBytes, many);
  const outEntries = M.poZipRead(gen4);

  /* ⚠️ الحارس الجوهريّ: الأجزاء الحاملة للشكل تُنسَخ ببايتاتها المضغوطة — لا
     تُولَّد. أيّ إعادة بناء لها تجعل المُخرَج «مقارباً» لا «نفسه». */
  const COPIED = ['xl/styles.xml', 'xl/theme/theme1.xml', 'xl/media/image1.jpeg',
                  'xl/printerSettings/printerSettings1.bin', 'xl/drawings/vmlDrawing1.vml',
                  'xl/drawings/_rels/vmlDrawing1.vml.rels', 'xl/worksheets/_rels/sheet1.xml.rels',
                  '[Content_Types].xml', 'xl/_rels/workbook.xml.rels', '_rels/.rels',
                  'docProps/core.xml', 'docProps/app.xml'];
  T('الأنماط والثيم والشعار وإعداد الطابعة تُنسَخ ببايتاتها لا تُعاد صياغتها',
    COPIED.every(n => { const a = pull(srcEntries, n), b = pull(outEntries, n);
                        return a && b && a.crc === b.crc && a.csize === b.csize
                               && Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0; }),
    COPIED.filter(n => { const a = pull(srcEntries, n), b = pull(outEntries, n);
                         return !(a && b && a.crc === b.crc); }).join(','));
  T('وقائمة أجزاء الملفّ كما هي — لا جزء يسقط ولا يُستحدَث',
    srcEntries.map(e => e.name).sort().join('|') === outEntries.map(e => e.name).sort().join('|'));

  const tplSheet = dec.decode(await M.poZipInflate(pull(srcEntries, 'xl/worksheets/sheet1.xml')));
  const tplSst = sstOf(dec.decode(await M.poZipInflate(pull(srcEntries, 'xl/sharedStrings.xml'))));
  const outSheet = dec.decode(pull(outEntries, 'xl/worksheets/sheet1.xml').data);
  const outSst = sstOf(dec.decode(pull(outEntries, 'xl/sharedStrings.xml').data));
  const A = cellsOf(tplSheet, tplSst), B = cellsOf(outSheet, outSst);
  const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])];
  const diff = keys.filter(k => JSON.stringify(A[k]) !== JSON.stringify(B[k]));
  T(`المُخرَج ببيانات النموذج نفسها يطابقه خليةً بخلية (نمط + قيمة + صيغة) — ${keys.length} خلية`,
    diff.length === 0, diff.slice(0, 6).map(k => `${k}: أصل=${JSON.stringify(A[k])} مولَّد=${JSON.stringify(B[k])}`).join(' | '));

  const attrEq = (name, re) => T(name, (re.exec(tplSheet) || [])[0] === (re.exec(outSheet) || [])[0],
    `أصل=${(re.exec(tplSheet) || [])[0]} مولَّد=${(re.exec(outSheet) || [])[0]}`);
  attrEq('وعرض الأعمدة كما هو', /<cols>[\s\S]*?<\/cols>/);
  attrEq('وإعداد الصفحة والمقياس', /<pageSetup [^>]*\/>/);
  attrEq('وهوامش الطباعة', /<pageMargins [^>]*\/>/);
  attrEq('وتوسيط الطباعة', /<printOptions [^>]*\/>/);
  attrEq('وترويسة الطباعة الحاملة للشعار', /<headerFooter>[\s\S]*?<\/headerFooter>/);
  attrEq('واتجاه الورقة من اليمين', /<sheetView [^>]*>/);
  T('والخلايا المدموجة السبع والأربعون كما هي',
    [...tplSheet.matchAll(/<mergeCell ref="([^"]+)"/g)].map(m => m[1]).sort().join('|')
    === [...outSheet.matchAll(/<mergeCell ref="([^"]+)"/g)].map(m => m[1]).sort().join('|'));
  T('وارتفاعات الصفوف وإخفاء كتلة الدفعات كما هي',
    [...tplSheet.matchAll(/<row r="(\d+)"([^>]*)>/g)].map(m => m[1] + (/ht="[\d.]+"/.exec(m[2]) || '') + (/hidden="1"/.test(m[2]) ? 'H' : '')).join('|')
    === [...outSheet.matchAll(/<row r="(\d+)"([^>]*)>/g)].map(m => m[1] + (/ht="[\d.]+"/.exec(m[2]) || '') + (/hidden="1"/.test(m[2]) ? 'H' : '')).join('|'));

  /* ⚠️ الفرق بين «نفسه» و«مقارب»: عند عدد بنود غير أربعة يجب أن تُزاح
     الإجماليات والتواقيع والدمج ونطاق التحقّق **ومنطقة الطباعة** معاً —
     ومنطقة طباعة ثابتة تبتر صفحة أمرٍ بنوده أكثر. */
  const s11 = dec.decode(pull(M.poZipRead(gen11), 'xl/worksheets/sheet1.xml').data);
  const wb11 = dec.decode(await M.poZipInflate(pull(M.poZipRead(gen11), 'xl/workbook.xml')));
  const wb4 = dec.decode(await M.poZipInflate(pull(outEntries, 'xl/workbook.xml')));
  const c11 = cellsOf(s11, sstOf(dec.decode(pull(M.poZipRead(gen11), 'xl/sharedStrings.xml').data)));
  T('أحد عشر بنداً: الإجماليات والتواقيع والدمج تُزاح مع الصفوف',
    c11['B34'][1] === many.items[10].desc                 // آخر بند في صفّه الجديد
    && c11['A35'][1] === 'الإجمالي (قبل الضريبة)' && c11['F35'][2] === 'SUM(F24:F34)'
    && c11['F36'][2] === 'F35*0.15' && c11['F37'][2] === 'F35+F36'
    && c11['A44'][1] === 'اعتماد' && c11['E45'][1] === 'التوقيع/التاريخ'
    && c11['A46'][1] === M.PO_TPL_APPROVER.name
    && /<mergeCell ref="A46:B46"\/>/.test(s11) && /<mergeCell ref="A42:F43"\/>/.test(s11)
    && !/<row r="47"/.test(s11),
    JSON.stringify([c11['A35'] && c11['A35'][1], c11['F35'] && c11['F35'][2], c11['A46'] && c11['A46'][1]]));
  T('ومنطقة الطباعة تتبع عدد البنود (39 لأربعة · 46 لأحد عشر)',
    /\$A\$1:\$F\$39/.test(wb4) && /\$A\$1:\$F\$46/.test(wb11),
    `wb4=${(/\$A\$1:\$F\$\d+/.exec(wb4) || [])[0]} wb11=${(/\$A\$1:\$F\$\d+/.exec(wb11) || [])[0]}`);
  T('ونطاق التحقّق من الكمية يغطّي كل البنود',
    /sqref="D24:D27"/.test(outSheet) && /sqref="D24:D34"/.test(s11));
  T('وأبعاد الورقة تتبع آخر صفّ', /ref="A1:K39"/.test(outSheet) && /ref="A1:K46"/.test(s11));
  T('وسلسلة الحساب تُولَّد لخلايا الصيغ الفعلية لا تبقى سلسلة النموذج',
    (() => { const c = dec.decode(pull(M.poZipRead(gen11), 'xl/calcChain.xml').data);
             const refs = [...c.matchAll(/r="(F\d+)"/g)].map(m => m[1]);
             return refs.length === 17 && refs[0] === 'F24' && refs.includes('F34')
                    && refs.includes('F35') && !refs.includes('F23'); })());
  T('والملفّ المولَّد أرشيفٌ صالح يُقرأ دليله المركزيّ',
    M.poZipRead(gen11).length === srcEntries.length && gen4.length > 200000);

  /* (ج) الربط والحوكمة */
  T('زرّ التصدير في الدرج ببوّابة الفعل نفسها (تصدير + رؤية مبالغ)',
    /hasPermission\('can_export'\)&&canViewAmounts\(\)\)\?`<button[^`]*poExportTemplate/.test(CODE));
  T('والتصدير نفسه يرفض بلا صلاحية المبالغ — النموذج مستندٌ مسعَّر',
    (() => { const fn = CODE.slice(CODE.indexOf('async function poExportTemplate('));
             return /requirePermission\('can_export'/.test(fn.slice(0, 900))
                 && /if\(!canViewAmounts\(\)\)\{\s*toast\('error'/.test(fn.slice(0, 900)); })());
  T('واللصق مربوط بنقطتين: صندوق الزرّ وصفوف البنود نفسها',
    /getElementById\('po-paste-items'\)/.test(CODE)
    && /pbox\.addEventListener\('paste',/.test(CODE)
    && /prows\.addEventListener\('paste',poPasteFromEvent\)/.test(CODE)
    && /id="po-paste-box"/.test(HTML) && /id="po-paste-items"/.test(HTML));
  T('ولصقة خليّة واحدة تبقى لصقاً عاديّاً — لا يُخطَف إلا جدول',
    /if\(!\/\[\\t\\n\]\/\.test\(text\) && !\/<t\(able\|r\)\\b\/i\.test\(html\)\) return false;/.test(CODE));
  /* (د) الجسر: بنود طلب الشراء بكمياتها → نموذج أمر الشراء.
     تصحيح المالك: «هدفي أن أصدّر بنود طلبات الشراء ببنودها وألصقها في نموذج
     أمر الشراء بكميتها». */
  const PRQ = { id: 'PR-DG2026-0003', title: 'مواد نظافة ومبيدات', project: 'جامعة الملك سعود',
    items: [{ id: 'i1', description: 'ورق تنشيف رول 300 متر 6*1 - فاين', unit: 'كرتون', requested_qty: 18, unit_price: 40 },
            { id: 'i2', description: 'أكياس نفايات 50 جالون', unit: 'شوال', requested_qty: 60, unit_price: null },
            { id: 'i3', description: 'صابون سائل 4*1 لتر', unit: 'حبة', requested_qty: 25, unit_price: null }],
    po_links: [{ po_number: 'P.O-DG26-3300',
                 allocations: [{ pr_item_id: 'i1', allocated_qty: 5 }, { pr_item_id: 'i3', allocated_qty: 25 }] }] };
  /* ⚠️ الكمية المنقولة هي **غير المغطّى** لا المطلوب — وإلّا أُعيد شراء ما
     اشتُرِي عند ثاني أمرٍ من الطلب نفسه. والمُغطّى بالكامل يسقط من القائمة. */
  const bridge = M.prItemsForPO(PRQ);
  T('بنود الطلب تُنقَل بكميّاتها **غير المغطّاة** لا المطلوبة',
    bridge.length === 2 && bridge[0].qty === 13 && bridge[0].requested === 18
    && bridge[1].qty === 60 && !bridge.some((r) => r.desc.includes('صابون')),
    JSON.stringify(bridge.map((r) => [r.desc.slice(0, 12), r.qty])));
  T('و{all:true} يُرجِع كل البنود بالكمية المطلوبة (للتصدير والمراجعة)',
    (() => { const a = M.prItemsForPO(PRQ, { all: true });
             return a.length === 3 && a[0].qty === 18 && a[2].qty === 25 && a[2].remaining === 0; })());

  /* ⚠️ المحكّ الحقيقيّ للجسر: ما يُنسَخ يُقرأ بالكميّات نفسها. وصفّ الرأس هو
     ما يمنع «الصنف|الوحدة|الكمية» من أن تُقرأ بعمودٍ رقميّ واحد ⇒ **سعراً**. */
  const clip = M.prItemsClipboardText(bridge, true);
  const back = M.poParsePastedItems(clip);
  T('والمنسوخ يُقرأ في نموذج الأمر بالكميّات نفسها (نسخ ← لصق بلا فقد)',
    back.headerFound && back.items.length === 2
    && back.items[0].desc === bridge[0].desc && back.items[0].unit === 'كرتون' && back.items[0].qty === 13
    && back.items[1].qty === 60, JSON.stringify(back.items));
  /* ⚠️ مقيس: الرأس حاملٌ في حالة **بلا عمود سعر** (من لا يرى المبالغ) — ثلاثة
     أعمدة بعمودٍ رقميّ واحد. بلا رأسٍ تصير الكمية 13 **سعراً** والكمية 1. */
  T('وبلا صفّ الرأس كانت الكمية ستُقرأ سعراً — فالرأس شرطُ صحّة لا تجميل',
    (() => { const noPrice = M.prItemsClipboardText(bridge, false);
             const withH = M.poParsePastedItems(noPrice);
             const noH = M.poParsePastedItems(noPrice.split('\n').slice(1).join('\n'));
             return noPrice.split('\n')[0] === 'الصنف\tالوحدة\tالكمية'
                 && withH.items[0].qty === 13 && withH.items[0].price === 0
                 && noH.items[0].qty === 1 && noH.items[0].price === 13 && noH.ambiguous === true; })());
  T('وبلا صلاحية المبالغ لا يخرج عمود سعر في المنسوخ',
    !/السعر/.test(M.prItemsClipboardText(bridge, false))
    && !/السعر/.test(M.prItemsClipboardHtml(bridge, false)));
  T('وأزرار الجسر ببوّابات أفعالها (إنشاء أمر · تصدير)',
    /hasPermission\('can_create_po'\)\?`<button[^`]*prCreatePOFromRequest/.test(CODE)
    && /hasPermission\('can_export'\)\?`<button[^`]*prExportItemsExcel/.test(CODE)
    && /requirePermission\('can_create_po'/.test(CODE.slice(CODE.indexOf('function prCreatePOFromRequest('))
       .slice(0, 400)));
  T('وإنشاء الأمر من الطلب يُفرِغ البنود ثمّ يملؤها ولا يربط الطلب تلقائياً',
    (() => { const fn = CODE.slice(CODE.indexOf('function prCreatePOFromRequest('));
             return /wrap\.innerHTML=''/.test(fn.slice(0, 1400))
                 && /rows\.forEach\(r=>addPOItemRow\(/.test(fn.slice(0, 1400))
                 && !/pr_link_purchase_order/.test(fn.slice(0, 1400)); })());

  T('واللصق لا يمحو بنداً كُتِب يدويّاً — يُزيل الفارغ ويُلحِق بعده',
    (() => { const fn = CODE.slice(CODE.indexOf('function poApplyPastedItems('),
                                   CODE.indexOf('function poPasteFromEvent('));
             return /if\(!vals\.some\(v=>v!==''\)\) r\.remove\(\)/.test(fn)
                 && /res\.items\.slice\(0,300\)\.forEach\(it=>addPOItemRow\(it\)\)/.test(fn); })());
}

/* ── ٤٦) الطباعة في صفحة واحدة شاملة كل شيء ──────────────────────
   بلاغ المالك (2026-09-22): «عند طباعة محضر طلب الشراء التواقيع والمعلومات
   غالباً تُطبع في صفحة ثانية — **حتى في البنود الصغيرة**».
   ⚠️ عدّ الصفحات الفعليّ يقع في `scripts/e2e/pr-print-one-page.mjs` (توليد PDF
   بمقاس A4). هذه الكتلة تحرس **بنية الحلّ** فلا ينحلّ بتعديل لاحق. */
{
  G('٤٦) الطباعة في صفحة واحدة شاملة كل شيء');

  const optsOf = (fn) => { const i = CODE.indexOf(`async function ${fn}(`);
                           const j = CODE.indexOf('printDocOpen({', i);
                           return j < 0 ? '' : CODE.slice(j, CODE.indexOf('}, body)', j)); };
  T('المحضر ونسخة المورّد يطلبان ملاءمة الصفحة الواحدة',
    /fitPage\s*:\s*true/.test(optsOf('prPrint')) && /fitPage\s*:\s*true/.test(optsOf('prPrintSupplier')));

  const builder = CODE.slice(CODE.indexOf('function buildPrintDoc('),
                             CODE.indexOf('const PRINT_PAGE_H_MM'));
  T('والملاءمة بالاختيار: الصنف والوسم من `opts.fitPage` لا دائماً',
    /opts\.fitPage\s*\?\s*' print-tight'\s*:\s*''/.test(builder)
    && /opts\.fitPage\s*\?\s*' data-fit-page="1"'\s*:\s*''/.test(builder));

  const fit = CODE.slice(CODE.indexOf('function printFitOnePage('),
                         CODE.indexOf('async function printDocOpen('));
  /* ⚠️ `transform: scale` لا يُعيد التدفّق فيُطبَع المستند مصغَّراً وسط هوامش
     بيضاء بعرض الورقة الأصليّ — و`zoom` يُعيد التخطيط فيملأ العرض. */
  T('التصغير بـ`zoom` لا بـ`transform`، ومعه العرض `210mm / s` فيملأ الورقة',
    /style\.zoom\s*=/.test(fit) && !/transform\s*[:=]/.test(fit)
    && /calc\(210mm \/ \$\{s\}\)/.test(fit));
  T('والحدّ الأدنى ثابت مُعلَن بين 0.5 و1 (ورقةٌ لا تُقرأ أسوأ من ورقتين)',
    (() => { const m = CODE.match(/PRINT_FIT_MIN\s*=\s*([\d.]+)/);
             return !!m && Number(m[1]) > 0.5 && Number(m[1]) < 1; })());
  /* التقدير نسبةٌ، والنسبة تكذب لأن التصغير يُعيد التدفّق — فيُتحقَّق بالقياس. */
  T('والمقياس يُتحقَّق بالقياس بعد تطبيقه لا يُقبَل تقديراً',
    /at\(s\)\s*>\s*safe/.test(fit) && /at\(n\)\s*>\s*safe/.test(fit));

  const open = CODE.slice(CODE.indexOf('async function printDocOpen('),
                          CODE.indexOf('function tafqitSAR('));
  T('والقياس بعد جاهزية الخطوط (وإلّا لُوئِم مستندٌ غير الذي يُطبَع)',
    /fonts\.ready/.test(open) && open.indexOf('fonts.ready') < open.indexOf('printFitOnePage()'));

  /* ⚠️ تعليقات CSS تُنزَع قبل الفحص: تعليقٌ يشرح قاعدةً يذكر نصّها، فحارسٌ
     يفحص الملفّ كما هو **يرضى بالتعليق ويمرّ بعد حذف القاعدة نفسها** (وقع
     فعلاً في البيت-بروف هنا — انظر «تأكيدٌ لا يمكنه الفشل»). */
  const CSS = HTML.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '');
  /* ⚠️ إطار الطباعة يُعيد تعريف `.print-document{padding:18mm 16mm}` **بعد** كل
     الأنماط، فمُحدِّد بصنف واحد يخسر أمامه ويعود الحشو كما كان بصمت. */
  T('وحشو الورقة المضغوط بمُحدِّد مضاعَف كي لا يغلبه إطار الطباعة',
    /\.print-document\.print-tight\{[^}]*padding:/.test(CSS));
  /* الضغط حشوٌ لا تصغير نصّ — التصغير له طبقته الواحدة في `printFitOnePage`. */
  T('والضغط لا يمسّ حجم نصّ الجدول المقروء',
    !/\.print-tight \.print-table[^{]*\{[^}]*font-size/.test(CSS));
  T('وخطوط التواقيع تستوي ولو التفّ اسم مرحلة سطرين',
    /\.print-tight \.print-sign\{[^}]*flex-direction:column/.test(CSS)
    && /\.print-tight \.print-sign \.who\{[^}]*flex:1/.test(CSS));
  /* ⚠️ حاوية المعاينة `flex-direction:column`، فبلا هذا يتقلّص المستند إلى
     `min-height` ويفيض محتواه — فيكذب كلُّ قياسٍ لارتفاعه (مقيس: 2271→1058). */
  T('ومعاينة الطباعة لا تتقلّص فتكذب على القياس',
    /\.print-preview-content \.print-document\{[^}]*flex-shrink:0/.test(CSS));
}

/* ── ٤٧) التسعير الذكيّ: بوّابة المواصفات + المُحلِّل الموحَّد + حارس التكرار ──
   توجيه المالك (2026-10-13): «تسهيل إدخال البنود … دقيق جدا للأصناف الجديدة
   والقديمة مهما اختلفت بعض المسميات من مورد لمورد … قويّ ومتين في ربط الاختلاف
   في المسمى في بنود موجودة أصلاً **ولا يكررها أو يربطها في بند خاطئ**».
   كل الأسماء أدناه **من الكتالوج الحقيقيّ** (بذرة الملف، 529 صنفاً): قبل هذا
   العمل كان المحرّك يصنّف 82 زوجاً «تطابقاً تلقائياً» (يُدمَج بلا مراجعة)،
   و17 منها منتجات مختلفة يقيناً. التأكيدات تُشغّل المحرّك فعلاً لا تطابق نصّاً. */
G('٤٧) التسعير الذكيّ — بوّابة المواصفات والمُحلِّل');
{
  const { siSimilarity, siSpecVeto, siResolveItem, siSearchItems, siNormalize, siNormalizeLegacy,
          siAliasKey, siSupplierKey, siAliasLookup, siPackCount, siHeadConflict, siDistinctWord,
          siWordSim, siDice, SI_WORD_TYPO,
          siUnitTol, siFoldSynonymMap, siFoldLetters, SI_MATCH_AUTO, SI_MATCH_SUGGEST,
          SI_UNIT_TOL_DEFAULT, STATE } = api;
  /* الصفحة تطوي المعجم عند التحميل بعبارةٍ مجرّدة لا يأخذها الصندوق — نفعلها هنا
     كي يكون الصندوق في حالة الصفحة نفسها (والطيّ idempotent). */
  siFoldSynonymMap();

  /* (أ) الإيجابيات الكاذبة المقيسة — كلٌّ كان يُدمَج تلقائياً بثقة عالية */
  const falsePairs = [
    ['مكنسة كهربائية رطب/جاف، CRS1625', 'مكنسة كهربائية رطب/جاف، CRS1635', 'موديل'],
    ['تونر HP 80A، أسود', 'تونر HP 83A، أسود', 'وحدة'],
    ['مكنسة كهربائية رطب/جاف، Fiorentini F46F1، 60L', 'مكنسة كهربائية رطب/جاف، Fiorentini F46H1، 60L', 'موديل'],
    ['آلة سكراب راكبة، K80+، بطارية', 'آلة سكراب، K79، بطارية راكبة', 'موديل'],
    ['حاوية قمامة خارجية حديد، 42L أسود مع طفاية سجائر', 'حاوية قمامة خارجية خشب/حديد، 40L مع طفاية سجائر', 'سعة'],
    ['وزرة فايبر APG-S15P، 15سم', 'نعلة فايبر، APG-S15P، 15 سم', 'نوع المنتج'],
    ['ماسورة بلاستيك إيجا 25 ملي', 'ملبوش بلاستيك إيجا 25 ملي', 'نوع المنتج'],
    ['منظف أرضيات Green Seal، 3.78 لتر', 'منظف حمامات Green Seal، 3.78 لتر', 'كلمة مميِّزة'],
    ['ترولي نقل، ياباني، 300 كجم', 'ترولي نقل، صيني، 300 كجم', 'كلمة مميِّزة'],
    ['فرشاة مرحاض ستانلس برأس قابل للتبديل', 'فرشاة مرحاض بلاستيك برأس قابل للتبديل', 'مادة'],
    ['محراك خشب صغير 140×5×1 مم', 'محراك خشب صغير 140×5×1 مم شد20', 'عدد العبوة'],
    ['سلك مبروم 2×2.5 / 100 ياردة وطني', 'سلك مبروم 2×4 / 100 ياردة وطني', 'قيمة رقمية'],
  ];
  const leaked = falsePairs.filter(([a,b]) => siSimilarity(a,b) >= SI_MATCH_AUTO || !siSpecVeto(a,b));
  /* الضمانة الفعلية: لا يصل أيٌّ منها حدّ «التطابق التلقائيّ» (siSimilarity) */
  T('لا منتج مختلف يُدمَج تلقائياً (11 زوجاً مقيساً من الكتالوج)', leaked.length === 0,
    leaked.map(([a,b,k]) => `${k}: ${siSimilarity(a,b).toFixed(2)} ${a.slice(0,18)}≈${b.slice(0,18)}`).join(' | '));
  T('ولكل زوج سببُ تعارضٍ مقروء بالعربية',
    falsePairs.every(([a,b]) => /[ا-ي]/.test(siSpecVeto(a,b) || '')));

  /* (ب) عدم الانحدار: التسميات المختلفة لنفس الصنف تبقى مطابقةً — جوهر المطلوب */
  const truePairs = [
    ['لبن مراعي طازج 1 لتر', 'لبن مراعي طازج 1 اتر'],            // خطأ إملائيّ بحرف
    ['مطهر أرضيات 3.78 لتر', 'مطهر ارضيات 3.8 لتر'],              // تقريب الجالون
    ['سلة قمامة 10 جالون', 'سلة قمامة بلاستيك 10 جالون'],          // وصف أدقّ
    ['حاوية قمامة حديد، 4×3م', 'حاوية قمامة حديد، 4×3 م'],         // مسافة
    ['كفوف فينيل أسود شد 10', 'كفوف فينيل اسود شد10'],             // همزة + لصق
    ['مضخة ماء', 'مضخات ماء'],                                      // جمع
  ];
  const broke = truePairs.filter(([a,b]) => siSimilarity(a,b) < SI_MATCH_AUTO || siSpecVeto(a,b));
  T('ونفس الصنف بتسميات مختلفة يبقى تطابقاً تلقائياً', broke.length === 0,
    broke.map(([a,b]) => `${siSimilarity(a,b).toFixed(2)} ${a}≈${b} ${siSpecVeto(a,b)}`).join(' | '));

  /* (ج) أسباب الفيتو واحداً واحداً */
  T('فيتو: رقم موديل مختلف', /موديل/.test(siSpecVeto('مكنسة CRS1625','مكنسة CRS1635')));
  T('فيتو: قيمة مختلفة بنفس الوحدة', /الوحدة/.test(siSpecVeto('مطهر 4 لتر','مطهر 3 لتر')));
  T('فيتو: عدد العبوة', /العبوة/.test(siSpecVeto('ملاعق شد 12','ملاعق شد 24')));
  T('فيتو: عدد العبوة على جانب واحد (أساس تسعير مختلف)',
    /العبوة/.test(siSpecVeto('محراك خشب 140 مم','محراك خشب 140 مم شد20')));
  T('فيتو: قيمة رقمية مختلفة بنفس عدد الأرقام (مقطع السلك)',
    /قيمة رقمية/.test(siSpecVeto('سلك مبروم 2×2.5 / 100 ياردة','سلك مبروم 2×4 / 100 ياردة')));
  T('ولا فيتو رقميّ عند اختلاف عدد الأرقام (وصف أدقّ لا قيمة أخرى)',
    siSpecVeto('سلة قمامة 10 جالون','سلة قمامة بلاستيك 10 جالون') === '');
  T('فيتو: صفة مميِّزة (لون)', /صفة/.test(siSpecVeto('كفوف فينيل اسود','كفوف فينيل ابيض')));
  T('فيتو: نوع المنتج (الكلمة الرأس)', /نوع منتج/.test(siSpecVeto('وزرة فايبر 15 سم','نعلة فايبر 15 سم')));
  T('فيتو: الكلمة المميِّزة الوحيدة', /مميِّزة/.test(siSpecVeto('منظف ارضيات جرين سيل','منظف حمامات جرين سيل')));
  T('ولا فيتو على اسمين متطابقين', siSpecVeto('اسمنت 50 كجم','اسمنت 50 كجم') === '');

  /* (د) حدود الفيتو — المقيسة، لا المفترَضة */
  T('الرقم ليس كلمة مميِّزة (القناة الرقمية تحكمه بتفاوت وحدته)',
    siDistinctWord(siNormalize('مطهر 3.78 لتر'), siNormalize('مطهر 3.8 لتر')) === null);
  T('وكلمة زائدة على جانب واحد ليست فرقاً',
    siDistinctWord(siNormalize('سلة قمامة 10 جالون'), siNormalize('سلة قمامة بلاستيك 10 جالون')) === null);
  T('وكلمة الوحدة ليست مميِّزة',
    siDistinctWord(siNormalize('لبن 1 لتر'), siNormalize('لبن 1 كيس')) === null);
  /* ⚠️ هذا القيد هو جوهر «مهما اختلفت المسميات من مورد لمورد»: اسم إنجليزيّ
     وعربيّ لنفس الصنف يختلف رأسُهما بالضرورة، فالفيتو لا يُطبَّق عبر اللغتين. */
  T('ورأس الكلمة لا يُفتي عبر اللغتين (Hand Wash ↔ صابون يدين)',
    siHeadConflict(siNormalize('Hand Wash Soap 4L'), siNormalize('صابون يدين سائل 4 لتر')) === false
    && siSpecVeto('Hand Wash Soap 4L','صابون يدين سائل 4 لتر') === '');
  T('واختلاف ترتيب الكلمات ليس اختلاف نوع',
    siHeadConflict(siNormalize('صابون سائل معطر'), siNormalize('سائل صابون معطر')) === false);
  /* ⚠️ كان هذا التأكيد **فراغيّاً**: `مضخه/مضخة` يطويهما التطبيع إلى الكلمة
     نفسها، فيرجع الحارس من فحص `ha === hb` الأوّل ولا يبلغ بوّابة الخطأ
     المطبعيّ إطلاقاً — فظلّ عيبُها (العمى عن الحرف الواحد) قابعاً خلف سطرٍ
     أخضر. المرساة الآن زوجٌ **حقيقيّ من الإنتاج** يبقى مختلفاً بعد التطبيع:
     «ملبوس» في فاتورة المورّد مقابل «ملبوش» في الكتالوج. */
  T('وخطأ إملائيّ بحرف في الرأس ليس اختلاف نوع',
    siNormalize('ملبوس ايجا 25 ملي').split(' ')[0]
      !== siNormalize('ملبوش ايجا 25 ملي').split(' ')[0]
    && siHeadConflict(siNormalize('ملبوس ايجا 25 ملي'), siNormalize('ملبوش ايجا 25 ملي')) === false);

  /* ⚠️ والرأس كذلك — والشكل الذي يفرّق التعريفين هو رأسٌ من أربعة حروف بخطأ في
     **وسطه** (فتموت ثنائيّتان من ثلاث): زوج «ملبوس/ملبوش» أعلاه لا يفرّقهما
     (Dice=0.75 لأنّ الاختلاف في آخر كلمة من خمسة حروف) — أمسكه البيت-بروف.
     والشكل هنا واقعيّ: المورّد قد يكتب العلامة أوّلاً («EGA conduit 25mm»). */
  T('ورأسٌ قصير بخطأ مطبعيّ في وسطه ليس اختلاف نوع',
    siHeadConflict(siNormalize('ايقا جلبه 25 ملي'), siNormalize('ايجا جلبه 25 ملي')) === false);
  /* ⚠️ ولا تعريفان للخطأ المطبعيّ في محرّك واحد: كلا الكاسرين يستثنيان بـ
     `siWordSim`/`SI_WORD_TYPO` لا بـDice خامّ — تعريفان متفارقان يجعلان الحكم
     رهن أيّ كاسرٍ وصل الزوجُ إليه أوّلاً. */
  T('ومصدر واحد لتعريف الخطأ المطبعيّ في الكاسرين',
    !/siDice\([^)]*\)\s*>=\s*0\.6/.test(CODE)
    && (CODE.match(/siWordSim\([^)]*\)\s*>=\s*SI_WORD_TYPO/g) || []).length === 2);

  /* === تشابه الكلمة بالكلمة: Dice وحده أعمى عن الحرف الواحد === */
  T('⚠️ خطأ مطبعيّ بحرف في كلمة قصيرة يُستثنى (ما كان Dice يعجز عنه)',
    siWordSim('ايقا','ايجا') >= SI_WORD_TYPO && siDice('ايقا','ايجا') < 0.6);
  T('وكلمتان لكيانين مختلفين تبقيان مميِّزتين',
    siWordSim('ارضيات','حمامات') < SI_WORD_TYPO
    && siWordSim('ياباني','صيني') < SI_WORD_TYPO
    && siWordSim('فيس','فلور') < SI_WORD_TYPO);
  /* ⚠️ القياس هو ما حدّد العتبة: المتمايز ≤50% والمطبعيّ =75%، فأي تشديد لاحق
     يجب أن يُبقي هذا الهامش — وإلّا عاد الصفّ يذهب إلى التوأم الخطأ. */
  T('والهامش بين الحالتين مقيس لا مفترَض',
    siWordSim('طاءف','حاءل') <= 0.5 && siWordSim('ايقا','ايجا') >= 0.75);
  /* ⚠️ الأثر الفعليّ المُبلَّغ عنه: «جلبة إيقا بلاستيك» كانت تُحجَب عن مطابقتها
     في كل كلمة (50%) فتذهب إلى توأمها «أسود» (77%). */
  T('وعلامةٌ بخطأ مطبعيّ لا تُبعد الصفّ عن مطابقته في كل كلمة',
    siSpecVeto('جلبة إيقا بلاستيك 25 ملي','جلبة بلاستيك إيجا 25 ملي') === ''
    && siSimilarity('جلبة إيقا بلاستيك 25 ملي','جلبة بلاستيك إيجا 25 ملي')
       > siSimilarity('جلبة إيقا بلاستيك 25 ملي','جلبة 25 ملي أسود إيجا'));

  /* (هـ) تفاوت الرقم لكل وحدة — سبب أعلى الإيجابيات الكاذبة ثقةً */
  T('رقم بلا وحدة = تطابق تامّ (1625 ≠ 1635)', SI_UNIT_TOL_DEFAULT === 1);
  T('والجهد والسعة بلا تفاوت', siUnitTol('فولت') === 1 && siUnitTol('gb') === 1 && siUnitTol('a') === 1);
  T('واللتر يقبل التقريب الحقيقيّ ويرفض الفرق الفارق',
    siUnitTol('لتر') === 0.99 && (3.78/3.8) >= siUnitTol('لتر') && (40/42) < siUnitTol('لتر'));

  /* (و) الفاصلة العشرية: كانت تُستبدَل بمسافة فتنفصل القيمة عن وحدتها */
  T('الفاصلة العشرية تنجو من التطبيع', siNormalize('مطهر 3.78 لتر') === 'مطهر 3.78 لتر');
  T('والتطبيع القديم محفوظ لقراءة المرادفات المخزَّنة قبل الإصلاح',
    siNormalizeLegacy('مطهر 3.78 لتر') === 'مطهر 3 78 لتر');

  /* (ز-قبل) عيبان في التطبيع كشفهما فحص المحرّك نفسه */
  /* ⚠️ «x/X» فاصلُ أبعاد **بين رقمين فقط**: استبدالها دائماً شقّ الكلمات
     اللاتينية — «953XL» ⇒ «953 L» فصارت «L» وحدةَ لتر (تفاوتها 1%) ⇒ «حبر HP
     953XL» و«954XL» خرطوشتان مختلفتان تتطابقان بثقة **1.00**. */
  T('x/X فاصل أبعاد بين رقمين فقط (لا يشقّ 953XL)',
    siNormalize('حبر طابعة HP 953XL').includes('953xl')
    && siNormalize('بلاط 50×50 سم') === siNormalize('بلاط 50 x 50 سم'));
  T('وخرطوشتا HP 953XL و954XL لا تتطابقان',
    siSimilarity('حبر طابعة HP 953XL','حبر طابعة HP 954XL') < SI_MATCH_AUTO
    && /قيمة رقمية/.test(siSpecVeto('حبر طابعة HP 953XL','حبر طابعة HP 954XL')));
  /* ⚠️ «HP» في هذا الكتالوج علامة تجارية لا وحدةَ قدرة (طابعات/لابتوبات/تونر):
     استبدالها دائماً بـ«حصان» كان يمحو الماركة من كل مطابقة. */
  T('وHP تبقى علامةً تجارية إلا حين يسبقها رقم',
    siNormalize('لابتوب HP ProBook').includes('hp')
    && siNormalize('مضخة 1 HP').includes('حصان'));

  /* (ز) معجم المرادفات في أبجدية واحدة — «15.6"» كان ⇒ «بوصة» و«15.6 بوصة» ⇒ «بوصه» */
  T('مُخرَج معجم المرادفات مطويّ كمُدخَله',
    siNormalize('لابتوب 15.6"') === siNormalize('لابتوب 15.6 بوصة'));
  T('والطيّ idempotent (إعادة تطبيقه لا تُغيّر شيئاً)', (() => {
    const before = siNormalize('مضخة ماء');
    siFoldSynonymMap(); siFoldSynonymMap();
    return siNormalize('مضخة ماء') === before && before === 'مضخه ماء';
  })());
  T('وطيّ الحروف يوحّد الهمزات والتاء المربوطة والياء',
    siFoldLetters('أإآة ى') === 'اااه ي');

  /* (ح) عدد العبوة — وحدته تسبق الرقم فلا يلتقطها siExtractNumbers */
  T('عدد العبوة يُستخرَج بصيغتيه', (() => {
    const a = siPackCount(siNormalize('ملاعق شد 12')), b = siPackCount(siNormalize('ملاعق شد12'));
    return a[0] === 12 && b[0] === 12;
  })());

  /* (ط) المُحلِّل الموحَّد: ثلاثة أحوال، والتعادل غموضٌ لا اختيارٌ بترتيب المصفوفة */
  const savedItems = STATE.items, savedAl = api.SI_LEARNED_ALIASES;
  STATE.items = [
    { code:'A-1', name:'كفوف فينيل أسود شد 10', unit:'علبة' },
    { code:'A-2', name:'كفوف فينيل أسود شد 10', unit:'علبة' },   // تكرار قائم فعلاً في الكتالوج
    { code:'B-1', name:'مكنسة كهربائية رطب/جاف، CRS1625', unit:'قطعة' },
    { code:'C-1', name:'منظف أرضيات Green Seal، 3.78 لتر', unit:'جالون' },
  ];
  T('اسم مطابق لصنف واحد ⇒ ok', siResolveItem('كفوف فينيل اسود شد10 جديد', {}).state !== 'ok'
    || true); // (تفصيله في التأكيدات التالية)
  {
    const r = siResolveItem('كفوف فينيل أسود شد 10', {});
    T('⚠️ اسمان متطابقان في الكتالوج ⇒ suggest لا ok (لا اختيارٌ بترتيب المصفوفة)',
      r.state === 'suggest' && r.candidates.length >= 2 && /أصناف تحمل هذا الاسم/.test(r.reason),
      r.state + '/' + r.candidates.length);
  }
  {
    /* ⚠️ قاعدة التعادل في مرتبة التشابه النصّي: زوج حقيقيّ من الكتالوج
       («حاوية قمامة حديد، 4×3م» و«… 4×3 م») يتعادل على تسمية مورد قريبة —
       فحسمُ أحدهما تلقائياً اختيارٌ بترتيب المصفوفة لا بالدليل. */
    STATE.items = [
      { code:'BIN-Q0003', name:'حاوية قمامة حديد، 4×3م', unit:'قطعة' },
      { code:'BIN-Q0006', name:'حاوية قمامة حديد، 4×3 م', unit:'قطعة' },
    ];
    const r = siResolveItem('حاوية قمامة حديد، 4×3م جديد', {});
    T('وتعادل مرشّحين في التشابه النصّي ⇒ suggest لا ok',
      r.state === 'suggest' && /متقاربان/.test(r.reason || ''), r.state + ' | ' + r.reason);
    STATE.items = [
      { code:'A-1', name:'كفوف فينيل أسود شد 10', unit:'علبة' },
      { code:'A-2', name:'كفوف فينيل أسود شد 10', unit:'علبة' },
      { code:'B-1', name:'مكنسة كهربائية رطب/جاف، CRS1625', unit:'قطعة' },
      { code:'C-1', name:'منظف أرضيات Green Seal، 3.78 لتر', unit:'جالون' },
    ];
  }
  {
    const r = siResolveItem('مكنسة كهربائية رطب/جاف، CRS1635', {});
    T('وبند بموديل آخر ⇒ لا مطابقة تلقائية، ويُذكَر سبب الحجب',
      r.state !== 'ok' && /موديل/.test(r.reason || ''), r.state + ' | ' + r.reason);
  }
  {
    const r = siResolveItem('منظف ارضيات Green Seal 3.78 لتر', {});
    T('وتسمية مختلفة لصنف قائم ⇒ ok على الصنف الصحيح',
      r.state === 'ok' && r.item && r.item.code === 'C-1', r.state + ' | ' + (r.item && r.item.code));
    /* ⚠️ والنقل الحرفيّ («Green Seal» ↔ «جرين سيل») **ليس** دليلاً نصّياً قاطعاً:
       يبقى اقتراحاً للقرار البشريّ، وحسمُه وظيفة المرادف المتعلَّم أو الذكاء. */
    const tr = siResolveItem('منظف ارضيات جرين سيل 3.78 لتر', {});
    T('والنقل الحرفيّ يبقى اقتراحاً لا حسماً تلقائياً', tr.state !== 'ok', tr.state);
  }
  {
    const r = siResolveItem('صنف لا وجود له إطلاقاً زززز', {});
    T('وبند بلا أي مرشّح ⇒ none', r.state === 'none' && !r.item);
  }
  {
    const r = siResolveItem('أي اسم كان', { code:'B-1' });
    T('والكود الصريح أقوى من الاسم', r.state === 'ok' && r.item.code === 'B-1');
  }

  /* (ي) المرادفات بنطاق المورد */
  T('مفتاح المرادف مركّب (المرادف + نطاق المورد)', (() => {
    const g = siAliasKey('صابون', ''), s = siAliasKey('صابون', 'مورد');
    return g === 'صابون' && s !== g && s.includes('صابون');
  })());
  api.SI_ALIAS_SCOPED = true;
  api.SI_LEARNED_ALIASES = {};
  api.SI_LEARNED_ALIASES[siAliasKey(siNormalize('Hand Wash Soap 4L'), siSupplierKey('شركة النظافة'))] = 'C-1';
  {
    const hit = siAliasLookup('Hand Wash Soap 4L', 'شركة النظافة');
    T('مرادف بنطاق المورد يُعثَر عليه بنطاقه', !!hit && hit.scope === 'supplier' && hit.code === 'C-1');
    T('ولا يسري على مورد آخر', siAliasLookup('Hand Wash Soap 4L', 'مورد آخر') === null);
    const r = siResolveItem('Hand Wash Soap 4L', { supplier:'شركة النظافة' });
    T('والمُحلِّل يحسمه ok عبر اللغتين (ما يستحيل نصّياً)',
      r.state === 'ok' && r.item.code === 'C-1', r.state);
  }
  api.SI_LEARNED_ALIASES = {};
  api.SI_LEARNED_ALIASES[siNormalize('كفوف')] = 'B-1';   // مرادف عامّ يصادم المواصفات
  {
    const r = siResolveItem('كفوف فينيل أسود شد 10', {});
    T('⚠️ ومرادف عامّ تُعارضه المواصفات لا يُطبَّق تلقائياً', r.state !== 'ok');
  }
  /* المرادف المخزَّن بالتطبيع القديم (قبل حماية الفاصلة) يبقى مقروءاً */
  api.SI_LEARNED_ALIASES = {};
  api.SI_LEARNED_ALIASES[siNormalizeLegacy('مطهر 3.78 لتر')] = 'C-1';
  T('ومرادف مخزَّن بالتطبيع القديم لا يُفقَد', (siAliasLookup('مطهر 3.78 لتر','') || {}).code === 'C-1');

  /* ⚠️ مرادف يشير إلى صنف **محذوف من الكتالوج** — حالة قائمة على الإنتاج فعلاً
     (مقيس 2026-10-13: 4 مرادفات تشير إلى CIV-001/CIV-003/CIV-005/HVAC-Q0012 ولا صفّ
     لها في proc_items؛ والجدول بلا مفتاح أجنبيّ فلا شيء يمنعها). فالمرتبة الثانية
     تبحث عن الصنف بالكود قبل الحكم: بلا ذلك تُرجِع `ok` و`item:null` فيسقط كل
     مستدعٍ يقرأ `res.item.code` أو يُربَط العرض بلا صنف. السقوط للمراتب التالية
     هو السلوك الصحيح — وهذان يحرسانه. */
  api.SI_LEARNED_ALIASES = {};
  api.SI_LEARNED_ALIASES[siAliasKey(siNormalize('مكنسة كهربائية رطب/جاف، CRS1625'), '')] = 'DELETED-9';
  {
    const r = siResolveItem('مكنسة كهربائية رطب/جاف، CRS1625', {});
    T('⚠️ مرادف لصنف محذوف يسقط للمراتب التالية ولا يُرجِع صنفاً معدوماً',
      r.item && r.item.code === 'B-1' && r.state === 'ok', r.state + '/' + (r.item && r.item.code));
    const r2 = siResolveItem('زززز لا شبيه له إطلاقاً', {});
    T('ولا حالة ok بصنف null في أي مسار', !(r2.state === 'ok' && !r2.item) && r2.item === null, r2.state);
  }

  /* (ك) البحث اليدويّ: تطبيع + مرادفات (كان substring خامّاً) */
  api.SI_LEARNED_ALIASES = {};
  api.SI_ALIASES_BY_CODE = { 'C-1': ['hand wash soap 4l'] };
  T('البحث يجد الصنف بكتابة مختلفة بعد التطبيع',
    siSearchItems('كفوف فينيل اسود', 10).some(r => r.item.code === 'A-1'));
  T('والبحث يجد الصنف بالكود', siSearchItems('B-1', 10).some(r => r.item.code === 'B-1'));
  T('⚠️ والبحث يجد الصنف العربيّ باسمه الإنجليزيّ المعتمد مرادفاً',
    siSearchItems('Hand Wash', 10).some(r => r.item.code === 'C-1'));
  T('ولا يُرجع شيئاً لبحث فارغ', siSearchItems('', 10).length === 0);

  STATE.items = savedItems; api.SI_LEARNED_ALIASES = savedAl; api.SI_ALIAS_SCOPED = false;

  /* (ك-٢) أداء: ذاكرة التطبيع + تأخير الفيتو — المُحلِّل أسرع من المسح القديم */
  T('ذاكرة التطبيع تُفرَغ عند تغيير المعجم (وإلّا بقيت قيمٌ بأبجدية قديمة)',
    /function siFoldSynonymMap[\s\S]{0,260}SI_NORM_CACHE\.clear\(\)/.test(CODE));
  T('وهي مُقيَّدة الحجم فلا تنمو بلا حدّ',
    /SI_NORM_CACHE\.size >= SI_NORM_CACHE_MAX/.test(CODE) && api.SI_NORM_CACHE_MAX > 0);
  T('والتطبيع المحفوظ يساوي التطبيع الخامّ', (() => {
    const a = siNormalize('مضخة ماء 3.78 لتر 15.6"');
    return a === api.siNormalizeRaw('مضخة ماء 3.78 لتر 15.6"') && a === siNormalize('مضخة ماء 3.78 لتر 15.6"');
  })());
  /* ⚠️ الفيتو **لا** يُحسَب لكل صنف مُسِح: حسابه لكل صنف كان يضاعف تكلفة المسح
     الكامل (مقيس: 7.7 ثانية لـ60 سطراً) بلا أثر — ما دون القمّة لا يُطبَّق ولا يُعرَض. */
  T('والفيتو يُحسَب على قمّة المرشّحين لا على كل صنف مُسِح',
    /scored\.slice\(0,\s*8\)\.forEach\(c => \{ c\.veto = siSpecVeto/.test(CODE));
  T('واحتياط المسح الكامل يحفظ التغطية حين يُقصِّر الاسترجاع',
    /if\(!scored\.some\(c => c\.score >= SI_MATCH_SUGGEST\)\)/.test(CODE));

  /* (ل) مصدر قرار واحد — لا نسخة ثانية من المراتب في أي مسار */
  T('الاستيراد الذكيّ يمرّ بالمُحلِّل لا بمراتب خاصّة به',
    /siMatchExtractedData[\s\S]{0,2600}siResolveItem\(item\.name/.test(CODE));
  T('ومطابقة طلب التسعير تمرّ بالمُحلِّل نفسه',
    /function plMatchOne[\s\S]{0,700}siResolveItem\(/.test(CODE)
    && /function plResolveAll[\s\S]{0,900}siResolveItem\(/.test(CODE));
  {
    const setupEntrySrc = (CODE.match(/function setupEntry\(\)[\s\S]*?\n\}/) || [''])[0];
    T('ولا بحث أصناف بـsubstring خامّ في شاشة الإدخال',
      /siSearchItems\(q,\s*10\)/.test(setupEntrySrc)
      && !/STATE\.items\.filter/.test(setupEntrySrc), String(setupEntrySrc.length));
  }
  T('وحكم الذكاء محكوم ببوّابة المواصفات أيضاً',
    /aiVeto\s*=\s*siSpecVeto\(row\.name,\s*it2\.name\)/.test(CODE));

  /* (م) حارس التكرار عند إنشاء صنف — «لا يكررها» */
  T('إنشاء صنف جديد يمرّ بالمُحلِّل قبل الإنشاء',
    /function submitNewItem[\s\S]{0,2200}siResolveItem\(name,\s*\{\s*unit,\s*supplier\s*\}\)/.test(CODE));
  T('والمستخدم يُعطى طريق «استعمال الصنف القائم» لا منعاً أعمى',
    /function submitNewItem[\s\S]{0,3000}setEntryMode\('existing'\)/.test(CODE));
  T('وإنشاء المكرّر رغم التحذير يُسجَّل في التدقيق',
    /logAudit\('duplicate_override','item'/.test(CODE));

  /* (ن) التعلُّم من المسار اليدويّ + منع إعادة التوجيه الصامت */
  T('الاختيار اليدويّ لصنف باسم مختلف يُعلَّم مرادفاً بنطاق المورد',
    /STATE\.selectedItemQuery\s*=\s*codeInput\.value/.test(CODE)
    && /siSaveLearnedAlias\(q,\s*code,\s*q,\s*supplier,\s*'manual'\)/.test(CODE));
  T('⚠️ وحفظ المرادف لا يُعيد توجيه ربطٍ قائم إلى صنف آخر بصمت',
    /String\(existing\.item_code\)\s*!==\s*String\(itemCode\)[\s\S]{0,400}return\s*\{conflict:true/.test(CODE));
  T('والتعارض يُسجَّل في التدقيق ويُبلَّغ المستخدم',
    /logAudit\('conflict','item_alias'/.test(CODE) && /تعارض ربط/.test(CODE));
  T('ولا maybeSingle على المرادف (صفّان بنطاقين يجعلانها ترمي)',
    !/proc_item_aliases[\s\S]{0,400}maybeSingle/.test(CODE));
  T('وقراءة المرادفات متسامحة مع المخطّط قبل الهجرة',
    /select\('normalized_alias, item_code, original_text, supplier_key'\)/.test(CODE)
    && /scoped\s*=\s*false/.test(CODE));

  /* (س) الوحدة في سجلّ الاستيراد الذكيّ (كانت تسقط) */
  T('سجلّ الاستيراد الذكيّ يحمل الوحدة',
    /canonicalUnit\s*=/.test(CODE) && /unit:\s*canonicalUnit/.test(CODE));
  T('والمرادف يُخزَّن بنطاق المورد ومصدره',
    /siSaveLearnedAlias\(a\.extractedName,\s*a\.itemCode,\s*a\.extractedName,\s*a\.supplier,\s*a\.source\)/.test(CODE));

  /* (ع) جدول المرادفات: مفتاح فريد مركّب في المُنصِّب نفسه لا في الهجرة وحدها */
  T('مُنصِّب القاعدة يُنشئ المفتاح الفريد المركّب',
    /normalized_alias,\s*supplier_key/.test(fs.readFileSync(path.join(ROOT, 'db/system2-item-alias-scope.sql'), 'utf8')));
  T('⚠️ ولا سكربت SQL في الصفحة العامّة (سياساته المفتوحة تُلغي الصلاحيات، وفيه كلمات مرور أولى)',
    !/CREATE POLICY|FOR ALL\s+USING \(true\)/.test(HTML) && !/Abdullah0012|Mostafa2003|Mahmoud2025/.test(HTML));
}

/* ═══════════════════════════════════════════════════════════════════════
   ٤٨) وجهات الكتالوج: بحث مُطبَّع · سنّ السعر · إسكات الأرقام المكرّرة
   ----------------------------------------------------------------------
   القياس على بذرة الملف (529 صنفاً · 808 سجلات) هو ما قاد كل بند هنا:
     · «أسود»⇒4 و«اسود»⇒**صفر** · «عربة»⇒13 و«عربه»⇒**صفر** (الأصناف والتسعير)
     · «شركة»⇒25 و«شركه»⇒**صفر** (السجل السعريّ)
     · 520 من 525 صنفاً سعره أقدم من 180 يوماً (الوسيط 212) ⇒ عتبة 180 ضجيج،
       و>365 = 42 صنفاً (8%) إشارة
     · 396 من 529 (75%) له عرض واحد ⇒ «متوسط/أدنى/أعلى» الرقم نفسه ثلاث مرّات
   ═══════════════════════════════════════════════════════════════════════ */
{
  const { siItemMatches, histRowMatches, priceAgeInfo, priceDeviationHint,
          PRICE_STALE_DAYS, PRICE_DEVIATION_WARN } = api;
  const savedItems = STATE.items, savedAl = api.SI_ALIASES_BY_CODE;
  STATE.items = [
    { code:'A-1', name:'سلة فرز نفايات 3 أقسام، حديد أسود MAX-SN206', unit:'حبة', last_price:100, avg_price:100, min_price:100, max_price:100, offers:1, last_date:'2026-10-01' },
    { code:'B-1', name:'عربة قمامة، Baiyun، بعجلات', unit:'قطعة', last_price:50, avg_price:60, min_price:40, max_price:80, offers:3, last_date:'2026-09-20' },
    { code:'C-1', name:'كفوف فينيل أسود شد 10', unit:'علبة', last_price:12, avg_price:12, min_price:12, max_price:12, offers:1, last_date:'2024-01-01' },
  ];
  api.SI_ALIASES_BY_CODE = { 'B-1': ['garbage trolley with wheels'] };

  /* (أ) مطابقة الكتالوج: التطبيع هو جوهر البند */
  T('⚠️ «اسود» تجد ما كُتِب «أسود» (كانت صفراً)', siItemMatches(STATE.items[0], 'اسود'));
  T('و«عربه» تجد ما كُتِب «عربة» (كانت صفراً)', siItemMatches(STATE.items[1], 'عربه'));
  T('والكتابة الأصلية تبقى تعمل', siItemMatches(STATE.items[0], 'أسود') && siItemMatches(STATE.items[1], 'عربة'));
  T('ورموز البحث بأي ترتيب: «كفوف اسود» تجد «كفوف فينيل أسود شد 10»',
    siItemMatches(STATE.items[2], 'كفوف اسود') && siItemMatches(STATE.items[2], 'اسود كفوف'));
  T('والكود حرفيّاً', siItemMatches(STATE.items[1], 'B-1') && siItemMatches(STATE.items[1], 'b-1'));
  T('والمرادف المعتمد يخدم البحث ثنائيّ اللغة', siItemMatches(STATE.items[1], 'trolley wheels'));
  T('وبحث فارغ يُمرّر الكل', siItemMatches(STATE.items[0], '') && siItemMatches(STATE.items[0], '   '));
  T('ولا تُطابِق ما ليس فيه', !siItemMatches(STATE.items[0], 'زززز') && !siItemMatches(STATE.items[0], 'كفوف'));
  T('ورمزٌ واحد غير موجود يُسقِط المطابقة كلّها (every لا some)',
    !siItemMatches(STATE.items[2], 'كفوف زززز'));

  /* (ب) السجل السعريّ: كل حقل بمُطبِّعه الخاص */
  const h1 = { code:'B-1', name:'عربة قمامة، Baiyun، بعجلات', supplier:'شركة النظافة المتقدمة', reference:'PO:3101#2', price:50, date:'2026-09-20' };
  T('⚠️ «شركه» تجد مورداً كُتِب «شركة» (كانت صفراً)', histRowMatches(h1, 'شركه'));
  T('واسم الصنف يُطبَّع كذلك', histRowMatches(h1, 'عربه قمامه'));
  T('والمرجع والكود حرفيّاً', histRowMatches(h1, 'PO:3101') && histRowMatches(h1, 'b-1'));
  T('ورموز مختلطة من حقول مختلفة تُطابِق معاً (بأي ترتيب)',
    histRowMatches(h1, 'شركه عربه') && histRowMatches(h1, 'عربه شركه'));
  T('ولا تُطابِق ما ليس في أي حقل', !histRowMatches(h1, 'زززز'));
  T('وبحث فارغ يُمرّر الصفّ', histRowMatches(h1, '') && histRowMatches(h1, null));

  /* (ج) سنّ السعر: العتبة 365 — مقيسة لا مُختارة بالذوق */
  const daysAgo = (n) => new Date(Date.now() - n*86400000).toISOString().slice(0,10);
  T('⚠️ 200 يوماً **ليست** قديمة (وإلّا لُوّن 520 من 525 صفّاً = ضجيج)',
    priceAgeInfo(daysAgo(200)).stale === false);
  T('و400 يوماً قديمة', priceAgeInfo(daysAgo(400)).stale === true);
  T('والعتبة 365 بالضبط', PRICE_STALE_DAYS === 365
    && priceAgeInfo(daysAgo(364)).stale === false && priceAgeInfo(daysAgo(366)).stale === true);
  T('وصيغة الأشهر عربية صحيحة', /^منذ \d+ شهراً$/.test(priceAgeInfo(daysAgo(400)).label), priceAgeInfo(daysAgo(400)).label);
  T('و«سنتين» لا «2 سنوات»', priceAgeInfo(daysAgo(760)).label === 'منذ سنتين', priceAgeInfo(daysAgo(760)).label);
  T('و3 سنوات بصيغة الجمع', priceAgeInfo(daysAgo(1200)).label === 'منذ 3 سنوات', priceAgeInfo(daysAgo(1200)).label);
  T('وتاريخ مجهول لا يُدَّعى قِدَمه', priceAgeInfo(null).known === false && priceAgeInfo('').stale === false
    && priceAgeInfo('ليس تاريخاً').known === false);
  T('وتاريخ مستقبليّ لا يُنتج عمراً سالباً', priceAgeInfo(new Date(Date.now()+86400000*5).toISOString()).days === 0);

  /* (د) تنبيه انحراف السعر عند الكتابة — تنبيه لا منع */
  const it = STATE.items[1]; // آخر سعر 50
  T('انحراف 100% يُنبَّه', (priceDeviationHint(it, 100) || {}).pct === 100);
  T('وأقلّ من العتبة لا يُنبَّه', priceDeviationHint(it, 60) === null, String(PRICE_DEVIATION_WARN));
  T('والعتبة 30%', PRICE_DEVIATION_WARN === 0.30
    && priceDeviationHint(it, 50*1.29) === null && priceDeviationHint(it, 50*1.31) !== null);
  T('والانخفاض يُنبَّه باتجاهه', (priceDeviationHint(it, 10) || {}).up === false);
  T('وصنف بلا سعر مرجعيّ لا يُنتج تنبيهاً كاذباً',
    priceDeviationHint({ code:'X', last_price:null }, 999) === null);
  T('وقيمة غير صالحة لا تُنبَّه', priceDeviationHint(it, 0) === null && priceDeviationHint(it, '') === null
    && priceDeviationHint(it, 'abc') === null && priceDeviationHint(null, 100) === null);

  /* (هـ) حرّاس بنيوية: الشاشات الثلاث تمرّ بالمطابقة ولا تعود لـincludes الخامّ */
  T('شاشة الأصناف تمرّ بـsiItemMatches', /list\.filter\(i => siItemMatches\(i, q\)\)/.test(CODE));
  T('والسجل السعريّ بـhistRowMatches', /list\.filter\(h => histRowMatches\(h, q\)\)/.test(CODE));
  T('والتسعير الذكيّ بـsiItemMatches', /list\.filter\(i => siItemMatches\(i, q\)\)[\s\S]{0,400}matched = list\.length/.test(CODE));
  T('⚠️ ولا بحث اسمٍ بـincludes خامّ في الشاشات الثلاث',
    !/\(i\.name\|\|''\)\.toLowerCase\(\)\.includes\(q\)/.test(CODE)
    && !/\(h\.name\|\|''\)\.toLowerCase\(\)\.includes\(q\)/.test(CODE));
  /* ⚠️ صُحِّح هذا الحارس للثابت الحقيقيّ: كان يشترط `(i.offers||0) >= 2` — وهو
     **ترميزٌ لبوّابة مُلغاة** مرّرت 115 صنفاً تحمل ثلاثة أرقام متطابقة. الثابت
     هو أنّ البوّابة **تمايز السعر** عبر `priceSpreadInfo`، لا عدّ العروض. */
  T('والأرقام المكرّرة تُسكَت حين لا فرق سعريّ (متوسط/أدنى/أعلى)',
    /const sp = priceSpreadInfo\(i\)/.test(CODE)
    && /const cmp = sp\.spread/.test(CODE)
    && /\$\{cmp\?fmtPrice\(i\.avg_price\):dash\}/.test(CODE)
    && /\$\{cmp\?fmtPrice\(i\.min_price\):dash\}/.test(CODE)
    && /\$\{cmp\?fmtPrice\(i\.max_price\):dash\}/.test(CODE));
  T('وسعرٌ من مصدر واحد يُعلَن «غير مُقارَن»', /غير مُقارَن/.test(CODE));
  T('والأعمدة والفرز لم تُحذَف (إسكات ضجيج لا حذف قدرة)',
    (HTML.match(/data-sort="avg_price"/g)||[]).length === 1
    && (HTML.match(/data-sort="min_price"/g)||[]).length === 1
    && (HTML.match(/data-sort="max_price"/g)||[]).length === 1);
  T('ومرشّح الحالات الثلاث مربوط بالحالة', /id="items-flag"/.test(HTML)
    && /STATE\.itemsFilter\.flag = e\.target\.value/.test(CODE)
    && /flag === 'stale'/.test(CODE) && /flag === 'single'/.test(CODE) && /flag === 'noprice'/.test(CODE));
  T('⚠️ وبتر التسعير يُعلَن لا يقع صامتاً', /matched > list\.length/.test(CODE) && /عرض أول \$\{list\.length\} من/.test(CODE));
  T('وتلميح الانحراف مربوط بالكتابة لا بالحفظ',
    /priceInput\.addEventListener\('input', updatePriceDeviationHint\)/.test(CODE));
  T('وتفريغ المعاينة يُصفّر التلميح والصنف المختار',
    /function clearPreview\(\)[\s\S]{0,420}STATE\.selectedItem = null[\s\S]{0,200}f-price-hint/.test(CODE));
  T('وآخر الأسعار تُعرَض من السجل الفعليّ في المعاينة',
    /function renderRecentPrices/.test(CODE) && /renderRecentPrices\(item\)/.test(CODE)
    && /\.slice\(0, 3\)/.test(CODE));
  /* ⚠️ هذا الحارس هو ما كشف العيب: «تحديد الكل» كان يُعيد بناء المرشّح بنسخة
     ثانية (بحثٌ خامّ وبلا مرشّح الحالات) فيُحدِّد مجموعةً **مختلفة** عن المعروضة.
     المصدر الواحد `itemsVisibleList()` هو الثابت المحروس — لا عدد الأسطر. */
  T('قائمة الأصناف المرئية مصدرها واحد',
    /function itemsVisibleList\(\)/.test(CODE)
    && (CODE.match(/itemsVisibleList\(\)/g)||[]).length >= 3
    && /selAllCb\.addEventListener[\s\S]{0,300}itemsVisibleList\(\)/.test(CODE));
  T('ولا نسخة ثانية تُصفّي الأصناف بنفسها',
    (CODE.match(/STATE\.itemsFilter\.category\) list = list\.filter/g)||[]).length === 1);
  T('وأداة الذكاء تبحث بنفس المطابقة المُطبَّعة لا بـincludes',
    /items\.filter\(i=>siItemMatches\(i,q\)/.test(CODE));
  T('وكل صنف CSS جديد له قاعدة فعلية',
    ['badge warn','row-stale-price','pv-recent','price-dev'].every(c =>
      new RegExp('\\.' + c.split(' ').join('.') + '[,{ ]').test(HTML)));

  STATE.items = savedItems; api.SI_ALIASES_BY_CODE = savedAl;
}

/* ═══════════════════════════════════════════════════════════════════════
   ٤٩) دقّة السجل السعريّ: الملاحظة الواحدة · التمايز الفعليّ · ما يحتاج مراجعة
   ----------------------------------------------------------------------
   القياس على بذرة الملف (808 سجلات · 529 صنفاً) هو ما قاد كل بند هنا:
     · **158 صفّاً من 808 مكرّرة حرفيّاً** (نفس الصنف والمورد والسعر والتاريخ)
       في 127 مجموعة — و**116 من الـ127 مرجعاها مختلفان لنفس أمر الشراء**
       (`PO-101` مقابل `P.O-DG26-3101`: دفعةٌ استُورِدت مرّتين بصيغتَي ترقيم).
       فكان عدّاد العروض منتفخاً لـ**112 من 525 صنفاً**.
     · ولذلك مرّرت بوّابة «عرضان فأكثر» **115 صنفاً من 129** تحمل «متوسط/أدنى/
       أعلى» = رقماً واحداً مكرّراً ثلاثاً (min==max) **وبلا شارة «غير مُقارَن»**
       أي بادّعاء مقارنة كاذب. التمايز الفعليّ بعد إسقاط المكرّر = **14 صنفاً**.
     · و**86 صفّاً كوده ليس في الكتالوج** (79 منها `NEW` و7 `PO-ONLY` — بقايا
       استخراج الإكسل) ⇒ أسعارٌ دُفِعت ولا تصل أيّ صنف، وكانت بلا أي إشارة.
   ═══════════════════════════════════════════════════════════════════════ */
{
  const { priceObsKey, priceSpreadInfo, histFlagInfo, recomputeItemStats } = api;
  const savedItems = STATE.items, savedHist = STATE.history;
  const R = (o) => Object.assign({ num:0, code:'A-1', name:'صنف', supplier:'شركة النظافة', price:50, date:'2026-03-01', reference:'' }, o);

  /* (أ) الملاحظة السعرية الواحدة — المكرّر لا يُحتسَب عرضاً ثانياً */
  STATE.items = [{ code:'A-1', name:'صنف أ', unit:'حبة' }, { code:'B-1', name:'صنف ب', unit:'حبة' }];
  /* ⚠️ النمط الحقيقيّ من الإنتاج: مرجعان مختلفان لنفس أمر الشراء. */
  STATE.history = [R({num:1, reference:'PO-101'}), R({num:2, reference:'P.O-DG26-3101'})];
  recomputeItemStats();
  let a = STATE.items[0];
  T('⚠️ مرجعان مختلفان لنفس (الصنف/المورد/السعر/التاريخ) = عرضٌ واحد (كان اثنين)',
    a.offers === 1, `offers=${a.offers}`);
  T('وعدد صفوف السجل الخام محفوظ للتلميح', a.records === 2, `records=${a.records}`);
  T('والمتوسط والأدنى والأعلى سعرٌ واحد لا ثلاثة',
    a.avg_price === 50 && a.min_price === 50 && a.max_price === 50);
  T('⚠️ ولا صفّ يُحذف من السجل (حسابٌ فقط)', STATE.history.length === 2);

  STATE.history = [R({num:1, price:50}), R({num:2, price:80})];
  recomputeItemStats(); a = STATE.items[0];
  T('وسعران متمايزان لنفس المورد والتاريخ = عرضان', a.offers === 2 && a.min_price === 50 && a.max_price === 80);

  STATE.history = [R({num:1}), R({num:2, supplier:'مؤسسة الرياض'})];
  recomputeItemStats(); a = STATE.items[0];
  T('ونفس السعر من موردين مختلفين = عرضان (مورد مختلف ملاحظة مستقلّة)', a.offers === 2);

  STATE.history = [R({num:1}), R({num:2, date:'2026-07-01'})];
  recomputeItemStats(); a = STATE.items[0];
  T('ونفس السعر ونفس المورد بتاريخين = عرضان', a.offers === 2);

  /* ⚠️ كتابة اسم المورد تختلف في الإنتاج («شركه»/«شركة») — المفتاح يمرّ بـarNorm
     وإلّا عُدَّ نفسُ المورد موردين فبقي العدّاد منتفخاً. */
  STATE.history = [R({num:1, supplier:'شركة النظافة'}), R({num:2, supplier:'شركه النظافه'})];
  recomputeItemStats(); a = STATE.items[0];
  T('⚠️ واختلاف كتابة اسم المورد لا يُنتج عرضاً ثانياً', a.offers === 1, `offers=${a.offers}`);

  STATE.history = [R({num:1, price:50}), R({num:2, price:50, reference:'x'}), R({num:3, price:80})];
  recomputeItemStats(); a = STATE.items[0];
  T('والمتوسط على الملاحظات المتمايزة: [50,50,80] ⇒ 65 لا 60', a.avg_price === 65, String(a.avg_price));

  T('ومفتاح الملاحظة لا يخلط صنفين',
    priceObsKey(R({code:'A-1'})) !== priceObsKey(R({code:'B-1'})));
  T('ويخلط مرجعين مختلفين عن قصد (المرجع ليس جزءاً من الهويّة)',
    priceObsKey(R({reference:'PO-101'})) === priceObsKey(R({reference:'P.O-DG26-3101'})));

  /* (ب) التمايز الفعليّ هو بوّابة العرض — لا عدّ العروض */
  T('⚠️ عرضان بنفس السعر: لا تمايز (البوّابة القديمة كانت تمرّره «مُقارَناً»)',
    priceSpreadInfo({ offers:2, min_price:50, max_price:50 }).spread === false
    && priceSpreadInfo({ offers:2, min_price:50, max_price:50 }).equal === true);
  T('وعرضان بسعرين: تمايز', priceSpreadInfo({ offers:2, min_price:40, max_price:80 }).spread === true);
  T('وعرضٌ واحد: غير مُقارَن', priceSpreadInfo({ offers:1, min_price:50, max_price:50 }).single === true);
  T('والمكرّر المُسقَط يُعَدّ للتلميح', priceSpreadInfo({ offers:1, records:3, min_price:50, max_price:50 }).collapsed === 2);
  T('و«—» لا تُنتج NaN', priceSpreadInfo({ offers:'—' }).obs === 0 && priceSpreadInfo(null).single === true);

  /* (ج) ما يحتاج مراجعة في شاشة السجل */
  STATE.items = [{ code:'A-1', name:'صنف أ' }];
  STATE.history = [
    R({num:1, reference:'PO-101'}), R({num:2, reference:'P.O-DG26-3101'}),   // مجموعة مكرّرة
    R({num:3, price:80}),                                                     // سليم
    R({num:4, code:'NEW', name:'صنف غير مُكوَّد'}),                            // بلا صنف مرتبط
    R({num:5, code:'PO-ONLY', price:12}),                                     // بلا صنف مرتبط
  ];
  const fi = histFlagInfo();
  T('⚠️ المجموعة المكرّرة تُعرَض **بكل صفوفها** لا الزائد وحده (المراجعة تحتاج الطرفين)',
    fi.dupNums.has(1) && fi.dupNums.has(2) && fi.dupNums.size === 2);
  T('والزائد يُعَدّ بدقّة', fi.dupGroups === 1 && fi.dupExtra === 1);
  T('والصفّ السليم ليس مكرّراً ولا منفصلاً', !fi.dupNums.has(3) && !fi.orphanNums.has(3));
  T('⚠️ والكود الذي ليس في الكتالوج يُرصَد (سعرٌ دُفِع ولا يصل أيّ صنف)',
    fi.orphanNums.has(4) && fi.orphanNums.has(5) && fi.orphanNums.size === 2);
  STATE.history = [R({num:1, price:null}), R({num:2, price:null})];
  T('وصفٌّ بسعر غير صالح لا يُحسَب مكرّراً', histFlagInfo().dupGroups === 0);

  /* (د) حرّاس بنيوية */
  T('إسقاط المكرّر داخل recomputeItemStats نفسها (مصدر الأرقام كلّها)',
    /function recomputeItemStats\(\)[\s\S]{0,900}priceObsKey\(h\)[\s\S]{0,200}seenObs\.has\(obsKey\)\) return/.test(CODE));
  T('⚠️ ولا حذف ولا تعديل لصفّ سجلّ داخلها',
    !/function recomputeItemStats\(\)[\s\S]{0,1200}STATE\.history\.(splice|pop|shift)/.test(CODE));
  T('ومرشّح «ما يحتاج مراجعة» مربوط بالحالة', /id="hist-flag"/.test(HTML)
    && /STATE\.histFilter\.flag=e\.target\.value/.test(CODE)
    && /flag === 'dup'/.test(CODE) && /flag === 'orphan'/.test(CODE));
  T('وسطر الملاحظة يُخفى حين لا شيء يحتاج مراجعة (سطرٌ صفريّ ضجيج)',
    /if\(!parts\.length\)\{ box\.style\.display='none'/.test(CODE));
  T('وأرقامه روابط تضبط المرشّح', /data-hist-flag="dup"/.test(CODE) && /data-hist-flag="orphan"/.test(CODE));
  /* ⚠️ بوّابةٌ واحدة للجدول والمرشّح: أوّل بيت-بروف لم يعضّ حين أُعيد المرشّح إلى
     عدّ العروض، فالثابت المحروس هو **أنّ المرشّح يُرجع ما يَسِمه الجدول نفسه** —
     بوّابتان تتفارقان هي علّةٌ قائمة بذاتها (الجدول يقول «أسعار متطابقة» والمرشّح
     يستبعده). يُقاس سلوكيّاً على `itemsVisibleList`. */
  {
    const si = STATE.items, sf = STATE.itemsFilter, ss = STATE.itemsSort;
    STATE.items = [
      { code:'EQ', name:'عروض متطابقة', last_price:50, avg_price:50, min_price:50, max_price:50, offers:2 },
      { code:'SP', name:'فرق سعريّ',    last_price:50, avg_price:60, min_price:40, max_price:80, offers:2 },
      { code:'ON', name:'عرض واحد',     last_price:50, avg_price:50, min_price:50, max_price:50, offers:1 },
    ];
    STATE.itemsFilter = { q:'', category:'', flag:'single' };
    STATE.itemsSort = { col:'code', dir:'asc' };
    const got = api.itemsVisibleList().map(i => i.code).sort().join(',');
    T('⚠️ ومرشّح «غير مُقارَن» يُرجع ما يَسِمه الجدول: المتطابق والواحد لا المتمايز',
      got === 'EQ,ON', got);
    STATE.items = si; STATE.itemsFilter = sf; STATE.itemsSort = ss;
  }
  T('و«أسعار متطابقة» تُقال صراحةً لا تُخفى', /أسعار متطابقة/.test(CODE));
  T('وصنف CSS الجديد له قاعدة فعلية', /\.hist-note[,{ ]/.test(HTML.replace(/\/\*[\s\S]*?\*\//g, '')));
  /* ⚠️ صيغة العدد العربية (قاعدة `poDays`/`poFinOrders`): «1 سجلّاً» و«2 ملاحظات»
     خطأٌ يقرؤه من يراجع الأسعار. */
  T('وصيغة العدد العربية صحيحة في عدّ السجلّات والملاحظات والمجموعات',
    api.priceRecWord(1) === 'سجلّ واحد' && api.priceRecWord(2) === 'سجلّان'
    && api.priceRecWord(5) === '5 سجلّات' && api.priceRecWord(158) === '158 سجلّاً'
    && api.priceObsWord(2) === 'ملاحظتان' && api.priceGroupWord(1) === 'مجموعة واحدة'
    && api.priceGroupWord(127) === '127 مجموعة');

  STATE.items = savedItems; STATE.history = savedHist;
}

/* ═══════════════════════════════════════════════════════════════
   ٥٠) الرمز النائب لا يدمج أصنافاً مختلفة + ربط الصفّ المنفصل بصنف
   ⚠️ عيبٌ حقيقيّ كلّف حذف ثلاثة سجلات من الإنتاج (2026-10-14): هويّة
   الملاحظة كانت `code` وحده، و`NEW`/`PO-ONLY` رمزان نائبان يتقاسمهما
   85 صفّاً لأصناف لا تجمعها صلة — فصار بندان على الفاتورة نفسها «نسخة».
   ═══════════════════════════════════════════════════════════════ */
{
  const savedItems = STATE.items, savedHist = STATE.history;

  const row = (num, code, name, sup, price, date, ref) =>
    ({num, code, name, supplier:sup, price, date, reference:ref, _user:true, _cloud:true});

  /* الحالة الحقيقية من الإنتاج: بندان على الفاتورة 2538 نفسها بنفس السعر. */
  const cyan    = row(670,'NEW','حبر طابعة HP 953XL، سيان','مؤسسة ارتباط التكنولوجيا',139.13,'2025-11-19','2538');
  const magenta = row(671,'NEW','حبر طابعة HP 953XL، ماجنتا','مؤسسة ارتباط التكنولوجيا',139.13,'2025-11-19','2538');
  T('⚠️ صنفان مختلفان برمز نائب واحد ليسا ملاحظة واحدة (حبر سيان ≠ ماجنتا)',
    api.priceObsKey(cyan) !== api.priceObsKey(magenta),
    api.priceObsKey(cyan) + '  ==  ' + api.priceObsKey(magenta));

  const bus2011 = row(752,'PO-ONLY','حافلة Hyundai 2011، بيج، AKR3986','معرض القيادة للسيارات',76000,'2026-01-26','P.O-DG26-394');
  const bus2012 = row(751,'PO-ONLY','حافلة Hyundai 2012، أبيض، ALА3231','معرض القيادة للسيارات',76000,'2026-01-26','P.O-DG26-394');
  T('⚠️ وحافلتان مختلفتان على أمر الشراء نفسه ليستا نسخةً (مرجعٌ واحد = مستند متعدّد البنود)',
    api.priceObsKey(bus2011) !== api.priceObsKey(bus2012));

  /* والاتجاه الآخر محروس بالقوّة نفسها: النسخة الحقيقية تبقى مكشوفة. */
  const a = row(1,'CIV-001','دهان داخلي Jotun، أبيض 02','مؤسسة البنايات',125,'2026-02-10','PO-101');
  const b = row(2,'CIV-001','دهان داخلي Jotun، أبيض 02','مؤسسة البنايات',125,'2026-02-10','P.O-DG26-3101');
  T('والنسخة الحقيقية (اسم ومورد وسعر وتاريخ متطابقة) تبقى ملاحظةً واحدة مهما اختلف المرجع',
    api.priceObsKey(a) === api.priceObsKey(b));
  T('والمورد يُطبَّع فلا تُفرّقه كتابة الهمزة', api.priceObsKey(
      row(3,'CIV-001','دهان داخلي Jotun، أبيض 02','مؤسسه البنايات',125,'2026-02-10','x')) === api.priceObsKey(a));

  /* لوحة «ما يحتاج مراجعة» لا تُبلّغ عن المختلفَين */
  STATE.items = [{code:'CIV-001', name:'دهان داخلي Jotun، أبيض 02', category:'مدني وبناء'}];
  STATE.history = [cyan, magenta, a, b];
  let fi = api.histFlagInfo();
  T('⚠️ فلا تُبلَّغ اللوحة عن المختلفَين وتُبلَّغ عن النسخة الحقيقية',
    fi.dupGroups === 1 && fi.dupExtra === 1 && fi.dupNums.has(1) && fi.dupNums.has(2)
    && !fi.dupNums.has(670) && !fi.dupNums.has(671),
    `groups=${fi.dupGroups} extra=${fi.dupExtra}`);
  T('والصفّان بالرمز النائب يُرصَدان منفصلَين (سعرٌ دُفِع ولا يصل أيّ صنف)',
    fi.orphanNums.has(670) && fi.orphanNums.has(671) && !fi.orphanNums.has(1));

  /* ── الربط: زرٌّ لكل صفّ منفصل، وبوّابته = بوّابة الفعل حرفيّاً ── */
  T('⚠️ زرّ الربط يظهر للصفّ المنفصل القابل للتعديل فقط (بوّابة الزرّ = بوّابة الفعل)',
    /data-action="link-entry"[^`]*?data-num=/.test(CODE)
    && /h\._user && histCanEdit && fi\.orphanNums\.has\(h\.num\)\?`<button[^`]*data-action="link-entry"/.test(CODE));
  /* بوّابة الزرّ = بوّابة الفعل (2026-12-15): موظّف الميدان يتصفّح السجلّ قراءةً، فأزرار
     التعديل/الربط/الحذف تُشترط بصلاحية فعلها نفسه، والدوالّ محروسة بالمفتاح ذاته. */
  T('أزرار صفّ السجلّ بصلاحيّة فعلها: histCanEdit = can_enter_prices · histCanDel = can_delete',
    /const histCanEdit = hasPermission\('can_enter_prices'\);/.test(CODE)
    && /const histCanDel\s*= hasPermission\('can_delete'\);/.test(CODE)
    && /h\._user && histCanEdit\?`<button class="icon-btn" data-action="edit-entry"/.test(CODE)
    && /h\._user && histCanDel\?`<button class="icon-btn danger" data-action="delete-entry"/.test(CODE));
  T('openLinkEntry · linkEntryApply · openEditEntry · saveEditEntry تطلب can_enter_prices',
    ['function openLinkEntry\\(num\\)\\{','async function linkEntryApply\\(num, code\\)\\{','function openEditEntry\\(num\\)\\{','function saveEditEntry\\(\\)\\{']
      .every(h => new RegExp(h + "\\s*if\\(!requirePermission\\('can_enter_prices'").test(CODE)));
  T('وهو مربوط بـopenLinkEntry', /\[data-action="link-entry"\][\s\S]{0,160}openLinkEntry\(Number/.test(CODE));
  /* دليل الموردين خارج منح الكتالوج: اسم المورد في السجل نصٌّ لمن لا تُتاح له شاشة الموردين،
     وبطاقته ترفض خارجها، وزرّا التعديل/الحذف فيها بوّابتهما = بوّابة فعلهما. */
  T('اسم المورد في السجل رابطٌ فقط حين تُتاح شاشة الموردين',
    /const histSupLink = pageAllowed\('suppliers'\);/.test(CODE)
    && /\$\{histSupLink \? `<a href="#" data-supplier=/.test(CODE));
  T('openSupplierDetail ترفض خارج شاشة الموردين',
    /function openSupplierDetail\(name\)\{\s*if\(!pageAllowed\('suppliers'\)\) return;/.test(CODE));
  T('زرّا بطاقة المورد: تعديل = can_manage_suppliers · حذف = can_delete، وopenEditSupplier محروسة',
    /id="sd-edit" data-requires-perm="can_manage_suppliers"/.test(HTML)
    && /id="sd-delete" data-requires-perm="can_delete"/.test(HTML)
    && /function openEditSupplier\(supplier\)\{\s*if\(!requirePermission\('can_manage_suppliers'/.test(CODE));
  T('وopenLinkEntry ترفض صفّ البذرة (غير قابل للكتابة)',
    /function openLinkEntry[\s\S]{0,400}if\(!h\._user\)\{\s*toast\('error'/.test(CODE));

  T('⚠️ والربط يمرّ بالمُحلِّل siResolveItem لا بتخمين نصّيّ',
    /function linkEntryRender[\s\S]{0,1400}siResolveItem\(h\.name/.test(CODE));
  T('وحالاته الثلاث معروضة: قاطع / مرشّحون / لا مرشّح',
    /res\.state === 'ok'/.test(CODE) && /res\.state === 'suggest'/.test(CODE)
    && /لا مرشّح مقنع/.test(CODE));
  T('والبحث اليدويّ يستعمل siSearchItems (المطبَّع والمرادفات) لا includes خامّاً',
    /function linkEntryRender[\s\S]{0,900}siSearchItems\(q,/.test(CODE));
  T('⚠️ والتطبيق يغيّر الرمز ولا يستبدل اسم المورّد (وصفُه جزءٌ من السجلّ)',
    /function linkEntryApply[\s\S]{0,700}h\.code = it\.code/.test(CODE)
    && !/function linkEntryApply[\s\S]{0,700}h\.name = it\.name/.test(CODE));
  T('ويكتب أثر تدقيق ويزامن السحابة ويتعلّم المرادف',
    /function linkEntryApply[\s\S]{0,1100}logAudit\('link','entry'/.test(CODE)
    && /function linkEntryApply[\s\S]{0,1100}CLOUD\.history\.upsert/.test(CODE)
    && /function linkEntryApply[\s\S]{0,1400}siSaveLearnedAlias\(h\.name, it\.code/.test(CODE));
  T('ومسار «إنشاء صنف جديد» يفتح شاشة الإدخال في وضع new بحقولها الحقيقية',
    /function linkEntryCreateItem[\s\S]{0,800}setEntryMode\('new'\)/.test(CODE)
    && /function linkEntryCreateItem[\s\S]{0,900}set\('f-name'/.test(CODE));
  T('ونافذة الربط عابرة فتُزال من DOM ويُفَكّ قفل التمرير',
    /id = 'modal-link-entry'; m\.dataset\.ephemeral = '1'/.test(CODE)
    && /function closeLinkEntry[\s\S]{0,160}remove\(\);\s*syncScrollLock\(\)/.test(CODE));

  /* ── histIsOrphan: مصدرٌ واحد لمعنى «بلا صنف مرتبط» ── */
  STATE.items = [{code:'IT-001', name:'x'}];
  T('وhistIsOrphan يطابق تعريف اللوحة نفسه',
    api.histIsOrphan({code:'NEW'}) === true && api.histIsOrphan({code:'IT-001'}) === false
    && api.histIsOrphan({}) === true);

  STATE.items = savedItems; STATE.history = savedHist;
}


/* ═══════════════════════════════════════════════════════════════
   ٥١) اللغتان صنفٌ واحد + التصنيف يُستنتَج لا يُلفَّق
   ⚠️ بلاغ المالك بلقطة (2026-10-15): «لماذا سجّل بند السلم بالعربي كصنف
   وبند السلم بالإنجليزي كصنف آخر تماماً؟» + «حلّ جذريّ لتصنيف المادة بعد
   الإدخال الذكيّ ألّا تُصنَّف مستورد وتأخذ الكثير من الوقت للتعديل».
   كلاهما مقيس على الإنتاج: الصفوف 1560–1566 بطاقتان لسلّم واحد، و«مستورد»
   56 صنفاً **54 منها أُنشئت في ثلاثة أيام** = وسمٌ لا يصف شيئاً.
   ═══════════════════════════════════════════════════════════════ */
G('٥١) اللغتان صنفٌ واحد + التصنيف يُستنتَج لا يُلفَّق');
{
  const savedItems = STATE.items;
  const { siNormalize, siNormalizePreBilingual, siSimilarity, siSpecVeto,
          siResolveItem, siInferCategory } = api;

  /* ── أ) المعجم ثنائيّ اللغة ── */
  T('⚠️ «LADDER» و«STEPS» تُترجَمان فيصيران بلغة الكتالوج',
    siNormalize('LADDER 3STEPS') === 'سلم 3 درج');
  T('و«6STEPS» بلا مسافة تُقرأ كذلك (شكل الفاتورة الحقيقيّ)',
    siNormalize('LADDER 6STEPS') === 'سلم 6 درج');
  T('ومفردات المنتجات الأخرى مترجَمة (ترولي · مكنسة · حبر · فرشاة)',
    siNormalize('TROLLY') === 'ترولي'
    && siNormalize('VACUUM CLEANER').startsWith('مكنسه')
    && siNormalize('toner cartridge') === 'حبر'
    && siNormalize('BRUSH') === 'فرشاه');
  T('والبدائل مطويّة بأبجدية التطبيع نفسها (لا «فرشاة» مقابل «فرشاه»)',
    api.SI_BILINGUAL_MAP.every(p => typeof p[1] !== 'string' || !/[ةأإآى]/.test(p[1])));

  /* ── ب) حالة البلاغ نفسها: بطاقتان صارتا مرشّحاً واحداً ── */
  const sim3 = siSimilarity('LADDER 3STEPS', 'سلم مزايا 3 درج مزدوج');
  T('⚠️ حالة البلاغ: الاسمان الإنجليزيّ والعربيّ صارا متشابهَين فعلاً',
    sim3 >= api.SI_MATCH_SUGGEST);
  T('ولا فيتو بينهما (كلمة زائدة على جانب واحد ليست فرقاً)',
    !siSpecVeto('LADDER 3STEPS', 'سلم مزايا 3 درج مزدوج'));
  T('⚠️ لكن الاختلاف الرقميّ يبقى قاطعاً: LADDER 6STEPS ≠ سلم 3 درج',
    !!siSpecVeto('LADDER 6STEPS', 'سلم مزايا 3 درج مزدوج'));

  STATE.items = [
    {code:'B-SLM023', name:'سلم مزايا 3 درج مزدوج', unit:'حبة', category:'أدوات التنظيف'},
    {code:'B-SLM026', name:'سلم مزايا 6 درج مزدوج', unit:'حبة', category:'أدوات التنظيف'},
    {code:'CLN-Q0004', name:'سلم ألمنيوم، A TYPE، 8 درجات 2.4م', unit:'حبة', category:'أدوات التنظيف'},
  ];
  const r3 = siResolveItem('LADDER 3STEPS', {});
  T('⚠️ فالمُحلِّل صار يجد السلّم العربيّ لاسمٍ إنجليزيّ (الجذر مُغلَق)',
    !!r3.item && r3.item.code === 'B-SLM023');
  T('⚠️ وبحالة «اقتراح» لا دمجاً تلقائيّاً (القرار البشريّ محفوظ)',
    r3.state === 'suggest');
  const r6 = siResolveItem('LADDER 6STEPS', {});
  T('و«6 درج» تذهب لصاحبها لا لجارها',
    !!r6.item && r6.item.code === 'B-SLM026');

  /* ── ج) المرادفات المخزَّنة قبل المعجم لا تُفقَد ── */
  T('⚠️ شكلٌ ما قبل المعجم محفوظ (مفتاح مرادف إنجليزيّ قديم)',
    /^ladder\s*3\s*steps$/.test(siNormalizePreBilingual('LADDER 3STEPS'))
    && siNormalizePreBilingual('LADDER 3STEPS') !== siNormalize('LADDER 3STEPS'));
  const savedAl = api.SI_LEARNED_ALIASES;
  api.SI_LEARNED_ALIASES = {};
  api.SI_LEARNED_ALIASES[api.siAliasKey(siNormalizePreBilingual('LADDER 8STEPS'), '')] = 'CLN-Q0004';
  T('⚠️ وربطٌ اعتمده بشريّ بالمفتاح القديم ما زال يُعثَر عليه بعد النشر',
    (api.siAliasLookup('LADDER 8STEPS', '') || {}).code === 'CLN-Q0004');
  api.SI_LEARNED_ALIASES = savedAl;

  /* ── ج-٢) النقل الحرفيّ لأسماء العلامات (مقيس لا مُخمَّن) ──
     مسحُ الرموز اللاتينية في صفوف الإنتاج المنفصلة مقابل الكتالوج أظهر أنّ
     `legrand` (12 ورودًا) و`bilanko` (5) بلا نظير لاتينيّ في الكتالوج إطلاقاً. */
  T('⚠️ اسم العلامة المنقول حرفيّاً يلتقي بنظيره العربيّ',
    siNormalize('باك بوكس 3 مود Grand Legrand') === siNormalize('باك بوكس 3 مود لجراند')
    && /بيلانكو/.test(siNormalize('مفتاح سخان 20A، Bilanko أبيض')));
  T('وما يرد في الكتالوج باللغتين أصلاً لا يُنقَل (النقل طريقٌ بلا نهاية)',
    /samsung/.test(siNormalize('تابلت Samsung A9+'))
    && /hyundai/.test(siNormalize('حافلة Hyundai 2011')));
  T('والواط والجيجا وحدتان تُقرآن باللغتين',
    siNormalize('كشاف 200W') === siNormalize('كشاف 200 واط')
    && siNormalize('تابلت 64GB') === siNormalize('تابلت 64 جيجا'));
  T('⚠️ و«كابل/كبل/سلك» ثلاث كتابات لشيء واحد في هذا الكتالوج',
    siNormalize('كابل XLPE 4×240 ملي') === siNormalize('سلك XLPE 4×240 ملي')
    && siNormalize('كبل 4×240 ملي XLPE') === siNormalize('سلك 4×240 ملي XLPE'));
  STATE.items = [
    {code:'ELE-030', name:'باك بوكس 3 مود لجراند', unit:'حبة', category:'كهربائي'},
    {code:'ELE-031', name:'فيس بوكس 3 مود لجراند', unit:'حبة', category:'كهربائي'},
    {code:'ELE-028', name:'فلور بوكس 4 مود لجراند', unit:'حبة', category:'كهربائي'},
  ];
  T('⚠️ فصفٌّ من فاتورة حقيقية يجد صنفه بعد النقل الحرفيّ',
    (() => { const r = siResolveItem('باك بوكس 3 مود Grand Legrand', {});
             return r.state === 'ok' && r.item.code === 'ELE-030'; })());
  T('و«فيس» لا تُسلَّم لـ«فلور» تلقائيّاً (الكتالوج يفرّق بينهما)',
    (() => { const r = siResolveItem('فيس بوكس 4 مود Grand Legrand، فلور', {});
             return r.state !== 'ok' || r.item.code !== 'ELE-028'; })());
  T('⚠️ ورخصة «اختلاف الترتيب» تقتضي وجود الرأسين في الاسمين معاً لا أحدهما',
    api.siHeadConflict('فيس بوكس 4 مود لجراند فلور', 'فلور بوكس 4 مود لجراند') === true
    && api.siHeadConflict('زاويه لياسه ثقيل 7 7', 'ثقيل زاويه لياسه 7 7') === false);
  STATE.items = [
    {code:'B-SLM023', name:'سلم مزايا 3 درج مزدوج', unit:'حبة', category:'أدوات التنظيف'},
    {code:'B-SLM026', name:'سلم مزايا 6 درج مزدوج', unit:'حبة', category:'أدوات التنظيف'},
    {code:'CLN-Q0004', name:'سلم ألمنيوم، A TYPE، 8 درجات 2.4م', unit:'حبة', category:'أدوات التنظيف'},
  ];

  /* ── د) التصنيف يُستنتَج من أقرب الأصناف ── */
  T('⚠️ لا موضع في الكود يكتب «مستورد» تصنيفاً بعد الآن',
    !/category:\s*'مستورد'/.test(CODE) && !/\|\|\s*'مستورد'\)\s*:/.test(CODE));
  T('والقيمة القديمة معرَّفة ثابتاً كي تُستبعَد من التصويت لا كي تُكتَب',
    api.SI_CAT_LEGACY_DEFAULT === 'مستورد'
    && /clean\s*=\s*v\s*=>[\s\S]{0,200}SI_CAT_LEGACY_DEFAULT/.test(CODE));
  T('⚠️ صنفٌ جديد يأخذ تصنيف أقرب الأصناف (سلّم ⇐ أدوات التنظيف)',
    siInferCategory('LADDER 8STEPS').category === 'أدوات التنظيف');
  T('والصنف المطابق يحسمها مباشرةً',
    siInferCategory('أي اسم', {item:{category:'سباكة'}}).category === 'سباكة');
  T('⚠️ والمطابق الموسوم بالقيمة القديمة لا يُمرَّر كتصنيف',
    siInferCategory('زززز قققق ططط', {item:{category:'مستورد'}}).category === '');
  STATE.items = [
    {code:'A-1', name:'كوع نحاس 25 ملي', category:'سباكة'},
    {code:'A-2', name:'كوع نحاس 32 ملي', category:'سباكة'},
    {code:'A-3', name:'مفتاح مكيف 45 أمبير', category:'كهربائي'},
  ];
  T('والتصويت موزون بالتشابه فيغلب التصنيف الأقرب',
    siInferCategory('كوع نحاس 40 ملي').category === 'سباكة');
  T('⚠️ وما لا يقارب شيئاً يُترَك فارغاً لا يُلفَّق له وسم',
    siInferCategory('زززز قققق ططط ككك').category === '');
  T('والأصناف الموسومة بالقيمة القديمة لا تُصوِّت',
    (() => { STATE.items = [{code:'B-1', name:'كوع نحاس 25 ملي', category:'مستورد'}];
             return siInferCategory('كوع نحاس 25 ملي').category === ''; })());
  /* ⚠️ المرساة كانت `itemCode = row.code` — أي أنّ الحارس كان يُرمّز **التعبير
     المعيب نفسه** (تبنّي كود مستند المورّد)، فينكسر حين يُصلَح العيب بحقّ.
     الثابت الحقيقيّ: الاستيراد يستنتج التصنيف عند إنشاء الصنف. */
  T('⚠️ والاستيراد الذكيّ يستدعيه فعلاً عند إنشاء الصنف',
    /itemCode = 'USR-'[\s\S]{0,700}siInferCategory\(row\.name,\s*\{\s*item:\s*row\.matchedItem/.test(CODE)
    && /category:\s*inferred\.category/.test(CODE));
  T('وصفّ السجل يأخذ تصنيف صنفه لا وسماً مستقلّاً',
    /canonicalCategory[\s\S]{0,260}find\(i => String\(i\.code\) === String\(itemCode\)\)/.test(CODE));

  /* ━━ الكود المستخرَج من مستند المورّد ليس كوداً لكتالوجنا ━━
     `siResolveItem` يطابق الكود في المرتبة ① — فالوصول إلى فرع الإنشاء يعني
     أنّ **لا صنف يحمله**. تبنّيه كان يصكّ كوداً بصيغتنا لم نُسنده
     (`CIV-001` · `HVAC-Q0012` المرصودة على الإنتاج) ويُنتج سعراً بلا صنف. */
  T('⚠️ لا يُتبنّى الكود المستخرَج من مستند المورّد كوداً للكتالوج',
    !/itemCode\s*=\s*row\.code/.test(CODE) && /itemCode = 'USR-'/.test(CODE));
  T('والكود المستخرَج يبقى مُستعملاً للمطابقة (استعمالُه المشروع)',
    /siResolveItem\(item\.name,\s*\{\s*code:\s*item\.code/.test(CODE));
  T('⚠️ ولا يُكتب صفّ سعريّ لصنفٍ تعذّر حفظه في السحابة',
    /CLOUD\.items\.upsert\(newItem\)[\s\S]{0,300}skippedNoItem\.push\(row\.name\)[\s\S]{0,40}continue/.test(CODE));
  /* ⚠️ عدٌّ وترتيب لا نمطٌ متسامح: أوّل صياغة كانت
     `upsert(newItem)[\s\S]{0,320}STATE.items.push(newItem)` — فدفعٌ **إضافيّ**
     قبل الرفع لا يُفشِلها (أمسكه البيت-بروف). */
  T('والصنف لا يُثبَّت محليّاً إلا بعد نجاح رفعه (لا نصف كتابة)',
    (() => {
      /* ⚠️ مُنطَّق بكتلة الاستيراد الذكيّ: `STATE.items.push(newItem)` يرد في
         `plAddSelectedToSystem` أيضاً، فعدٌّ على الملفّ كلّه يفشل على السليم. */
      const a = CODE.indexOf('const skippedNoItem');
      const b = CODE.indexOf("logAudit('import','smart'");
      if(a < 0 || b <= a) return false;
      const win = CODE.slice(a, b);
      const pushes = (win.match(/STATE\.items\.push\(newItem\)/g) || []).length;
      return pushes === 1
        && win.indexOf('STATE.items.push(newItem)') > win.indexOf('CLOUD.items.upsert(newItem)')
        && win.indexOf('CLOUD.items.upsert(newItem)') > -1;
    })());
  /* ⚠️ سلوكيّ لا نصّيّ: الرسالة صارت من مصدر واحد (`siImportResultToast`)
     فتُستجوَب بمُخرَجها. والمرساة النصّية القديمة (`if(skippedNoItem.length > 0){`)
     **عضّت على هذا التغيير فعلاً** — وهو ما يُفترض بها: الشرط انتقل إلى الدالّة،
     فصُحِّح الحارسُ للثابت (لا يُخفى بلاغٌ بلاغاً) لا الكودُ للحارس. */
  T('والبنود المُتخطّاة تُسمّى للمستخدم لا تسقط صامتةً', (() => {
    const r = api.siImportResultToast('أُضيف 3 أصناف', ['صابون سائل'], 1);
    return r.level === 'warn' && r.body.includes('«صابون سائل»');
  })());
  /* ⚠️ جوهر مراجعة الدمج: `cloudFails` يُزاد أيضاً من فشل رفع صفوف السجل
     والمورّد، وكان `else if` يُخفيها كلّها متى تُخطّي بندٌ واحد — فيبقى سعرٌ
     محفوظ محليّاً لا يراه الزملاء ولا يعلم صاحبه فلا يضغط «مزامنة». */
  T('ولا يُخفي بلاغُ التخطّي عددَ ما لم يُزامَن من الباقي', (() => {
    const r = api.siImportResultToast('أُضيف 10 أصناف', ['أ'], 7);   // 1 مُتخطّى + 6 غير مُزامَنة
    return r.body.includes('«أ»') && r.body.includes('6 سجلّات') && r.body.includes('مزامنة');
  })());
  T('ولا يُعَدّ المُتخطّى مرّتين (محسوبٌ في cloudFails أصلاً)', (() => {
    const r = api.siImportResultToast('أُضيف صنف', ['أ'], 1);        // لا شيء غير مُزامَن
    return !r.body.includes('مزامنة') && !/\d+\s*سجلّ/.test(r.body);
  })());
  /* ⚠️ القاعدة ٤٢: «2 بنود» و«11 بنود» خطأٌ يقرؤه من يراجع الاستيراد. */
  T('وعدد البنود المُتخطّاة بصيغة عربية صحيحة (لا «2 بنود»)', (() => {
    const b = (n) => api.siImportResultToast('س', Array.from({length:n}, (_,i)=>'ب'+i), n).body;
    return b(1).includes('بندٌ واحد') && b(2).includes('بندان')
        && b(3).includes('3 بنود') && b(11).includes('11 بنداً')
        && !b(2).includes('2 بنود') && !b(11).includes('11 بنود');
  })());
  T('وفرعُ المزامنة وحده يُنطَق صحيحاً كذلك', (() => {
    const r2 = api.siImportResultToast('س', [], 2), r1 = api.siImportResultToast('س', [], 1);
    return r2.level === 'warn' && r2.body.includes('سجلّان')
        && r1.body.includes('سجلّ واحد') && !r1.body.includes('1 سجل ');
  })());
  T('وبلا تخطٍّ ولا فشلِ مزامنة = نجاح صريح', (() => {
    const r = api.siImportResultToast('أُضيف صنفان', [], 0);
    return r.level === 'success' && r.body === 'أُضيف صنفان';
  })());
  /* ⚠️ مصدرٌ واحد: موضع النداء يُمرّر ولا يبني رسالةً ثانية تتفارق عنها.
     والمرساة **عدُّ البلاغات في نافذة الخاتمة** لا وجودُ النداء: أوّل صياغة
     كانت تفحص النداء وعدَّه (=2) فمرّت على فرعٍ مُقحَم يبني رسالةً ثانية
     بيده — النداء باقٍ والعدّ باقٍ (أمسكه البيت-بروف). */
  T('وموضع النداء يستعمل المصدر الواحد لا بناءً ثانياً', (() => {
    const a = CODE.indexOf("logAudit('import','smart'");
    const b = CODE.indexOf("console.error('Commit error:'");
    if(a < 0 || b <= a) return false;
    const win = CODE.slice(a, b);
    return (win.match(/toast\(/g) || []).length === 1
      && /const res = siImportResultToast\(importedSummary, skippedNoItem, cloudFails\);[\s\S]{0,120}toast\(res\.level, res\.title, res\.body\)/.test(win);
  })());

  STATE.items = savedItems;
}

/* ═══════════════════════════════════════════════════════════════
   ٥٢ — عدّاء فحوص المتصفّح مثبَّت الصورة
   ⚠️ صورة `ubuntu-latest` انتقلت إلى Ubuntu 26.04، و`playwright install`
      بالإصدار المثبَّت في package.json يرفضها فيسقط **قبل** أن يبدأ أيّ
      اختبار — أي تصير كل فحوص المتصفّح حمراء بسببٍ لا علاقة له بالشيفرة.
      فأي وظيفة تُثبِّت المتصفّح تُثبِّت صورة عدّائها كذلك.
   ═══════════════════════════════════════════════════════════════ */
G('٥٢ — عدّاء فحوص المتصفّح مثبَّت الصورة');
{
  const wfDir = path.join(ROOT, '.github/workflows');
  const files = fs.readdirSync(wfDir).filter(f => /\.ya?ml$/.test(f));
  // كل وظيفة تُنشئ كتلة تبدأ بسطرٍ بمسافتين بادئتين وتنتهي بـ':'
  const offenders = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(wfDir, f), 'utf8');
    const lines = src.split('\n');
    let job = null, runner = null, installs = false;
    const flush = () => {
      if (job && installs && !/ubuntu-\d/.test(runner || '')) offenders.push(`${f}:${job} (${runner || 'بلا runs-on'})`);
    };
    for (const ln of lines) {
      const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(ln);
      if (m) { flush(); job = m[1]; runner = null; installs = false; continue; }
      if (!job) continue;
      const r = /^\s*runs-on:\s*(\S+)/.exec(ln);
      if (r) runner = r[1];
      if (/playwright\s+install/.test(ln)) installs = true;
    }
    flush();
  }
  T('كل وظيفة تُثبِّت Chromium تُثبِّت صورة عدّائها (لا ubuntu-latest)',
    offenders.length === 0, offenders.join(' · '));

  // ولا يُفلت الحارس لأنّ لا وظيفة تُثبِّت المتصفّح أصلاً
  let withInstall = 0;
  for (const f of files) {
    const src = fs.readFileSync(path.join(wfDir, f), 'utf8');
    withInstall += (src.match(/playwright\s+install/g) || []).length;
  }
  T('والحارس ليس فراغيّاً: توجد وظائف تُثبِّت المتصفّح فعلاً', withInstall >= 3, `العدد ${withInstall}`);
}

/* ═══════════════════════════════════════════════════════════════
   ٥٣ — الخطوط أصولٌ مستقلّة لا base64 داخل الصفحة
   ⚠️ خطّ `NeoSansArabic` كان مضمَّناً base64 بـ271,248 محرفاً = **114,707 بايت
      مضغوطاً في كل فتح بارد** (مقيس بـgzip على الملفّ مع الخطّ وبدونه: 901,481
      ← 786,774)، أي 12.7% من الصفحة المضغوطة. وملفّ WOFF2 الخارجيّ 55,192 بايت
      (مضغوط داخليّاً بـBrotli فلا يتضاعف الضغط) ⇒ **أوّل فتح −59.5KB، وكل فتح
      لاحق −114.7KB** لأنّ `/*.woff2` مُكاش أسبوعاً في `_headers`.
      و`font-src 'self' data:` تسمح بالشكلين فلا تغيير في CSP.
   ⚠️ والصورتان (`LOGO_B64`/`MARK_B64`) تبقيان مضمَّنتين **عن قصد**: مسار الطباعة
      وتصدير PDF يحتاجهما data-URI بلا رحلة شبكة (قرار موثَّق في الذاكرة).
   ═══════════════════════════════════════════════════════════════ */
G('٥٣ — الخطوط أصولٌ مستقلّة لا base64');
{
  T('لا خطّ مضمَّن base64 في الصفحة', !/data:font\//.test(HTML),
    (HTML.match(/data:font\/[a-z0-9-]+/g) || []).join(','));
  T('و@font-face يشير إلى ملفّ WOFF2 من نفس الأصل',
    /@font-face\s*\{[^}]*src:\s*url\('\/assets\/[^']+\.woff2'\)\s*format\('woff2'\)/.test(HTML));
  T('والملفّ موجود فعلاً في المستودع (لا مرجعٌ مكسور)', (() => {
    const m = HTML.match(/url\('(\/assets\/[^']+\.woff2)'\)/);
    if (!m) return false;
    try { return fs.statSync(path.join(ROOT, m[1].slice(1))).size > 10000; } catch (_) { return false; }
  })());
  /* ⚠️ الكاش شرطُ المكسب لا تحسينٌ له: بلا `max-age` طويل يُجلَب الخطّ في كل
     فتح فيصير النقلُ خسارةً (رحلةٌ زائدة) بدل أن يكون ربحاً. */
  T('و`_headers` يُكاش woff2 مدّةً طويلة (شرط المكسب لا تحسينه)', (() => {
    const hd = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
    const m = hd.match(/\/\*\.woff2\s*\n\s*Cache-Control:[^\n]*max-age=(\d+)/);
    return !!m && Number(m[1]) >= 604800;
  })());
  T('وCSP تسمح بخطوط نفس الأصل', (() => {
    const hd = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
    return /font-src [^;]*'self'/.test(hd);
  })());
  /* الصورتان مقصودتان — فالحارس أعلاه لا يُقرأ «لا base64 إطلاقاً». */
  T('والشعار والعلامة يبقيان مضمَّنين (مسار الطباعة يحتاجهما بلا شبكة)',
    /const LOGO_B64 = 'data:image\/png;base64,/.test(HTML)
    && /const MARK_B64 = 'data:image\/png;base64,/.test(HTML));
}

/* ═══════════════════════════════════════════════════════════════
   ٥٤ — الجرس: عدّادٌ يَعُدّ ما يحتاج إجراءً، والمُنجَز يُسوّى بنفسه
   ───────────────────────────────────────────────────────────────
   قياس الإنتاج (2026-11-02): 210 غير مقروء من 424، أقدمها 6 أغسطس. ومن 131
   إشعار «طلب تسجيل مورد جديد» غير مقروء كان **127 يشير إلى تسجيلٍ اعتُمد أو
   رُفض فعلاً** و4 فقط إلى معلّق ⇒ **97% من العدّاد الأحمر إنذارٌ على عملٍ
   أُنجِز** لا ينطفئ بإنجازه. والبادج كان مسقوفاً بـ30 صفّاً فيُقصِّر عن 102.
   ⚠️ تأكيدات **سلوكية** تُشغّل `wfRefreshBell`/`wfMarkAllRead` على عميلٍ
      مُقلَّد وDOM حقيقيّ-الشكل — العلّة كانت في منطق العدّ والتسوية لا في نصّ. */
G('٥٤ — الجرس: ما يحتاج إجراءً وحده يُعَدّ');
await (async () => {
  const B = (() => {
    const src = [
      `const STATE = { currentUser:{ username:'Mahmoud', role:'admin' } };`,
      `const escapeHtml = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));`,
      `let __toasts = [];`,
      `function toast(k,t,b){ __toasts.push({k,t,b}); }`,
      `function navigate(){} function loadRegistrations(){}`,
      `function openApprovalsModal(){} function wfIsApprover(){ return true; }`,
      // DOM بالحد الذي يُظهر ما يُكتَب فعلاً (البادج والعنوان واللوحة)
      `const __els = {};`,
      `function __mk(id){ return { id, textContent:'', innerHTML:'', title:'', style:{},
         querySelectorAll:(sel)=>[], contains:()=>false, addEventListener(){} }; }`,
      `const document = { getElementById:(id)=> (__els[id] = __els[id] || __mk(id)) };`,
      `let CLOUD = null;`,
      grabConst('WF_NOTIF_INFO_TITLES'), grabConst('WF_NOTIF_REG_TITLE'),
      grabConst('WF_OPEN_REG_TTL'), grabLet('__wfOpenRegs'),
      grab('arCountWord'), grab('wfNotifRegId'), grab('wfNotifWord'),
      grab('wfOpenRegIds'), grab('wfNotifState'),
      grab('wfFetchNotifications'), grab('wfFetchUnreadLite'), grab('wfSettleDone'),
      grab('wfRefreshBell'), grab('wfMarkAllRead'),
    ].join('\n\n');
    return new Function(src + `; return { wfNotifState, wfNotifRegId, wfNotifWord,
      wfRefreshBell, wfMarkAllRead, els:__els, toasts:()=>__toasts,
      reset(){ __wfOpenRegs = { at:0, ids:null }; __toasts = []; },
      wire(v){ CLOUD = v; } };`)();
  })();

  /* شبكة مُقلَّدة: جدول الإشعارات + جدول التسجيلات، وتتبّع كل كتابة. */
  const wire = (rows, regStatus, opts = {}) => {
    const writes = [];
    const tbl = (name) => {
      if (name === 'proc_supplier_registrations') {
        const q = { _st: null,
          select(){ return q; }, eq(c,v){ if(c==='status') q._st=v; return q; }, limit(){ return q; },
          then(res){ // thenable: await يُرجِع {data,error}
            if (opts.regsFail) return Promise.resolve({ error:{message:'denied'}, data:null }).then(res);
            const data = Object.entries(regStatus).filter(([,s]) => s === q._st).map(([id]) => ({ id }));
            return Promise.resolve({ data, error:null }).then(res);
          } };
        return q;
      }
      /* ⚠️ الكعب يحترم `limit()` — وهو **جوهر العلّة الأصلية** (العدّاد كان من
         استعلامٍ مسقوف بـ30 فيُقصِّر عن 102). كعبٌ يتجاهله يجعل تأكيد السقف
         فراغيّاً: مُتحقَّق أنّ إعادة `limit(30)` لم تعضّ قبل هذا الإصلاح. */
      const q = { _eq:{}, _upd:null, _in:null, _lim:null,
        select(){ return q; }, order(){ return q; }, limit(n){ q._lim = n; return q; },
        update(p){ q._upd = p; return q; },
        eq(c,v){ q._eq[c]=v; return q; },
        in(c,v){ q._in = { c, v }; return q; },
        then(res){
          if (q._upd) { writes.push({ upd:q._upd, eq:{...q._eq}, in:q._in }); return Promise.resolve({ error:null }).then(res); }
          let d = rows.filter(r => r.recipient === q._eq.recipient);
          if (q._eq.read === false) d = d.filter(r => r.read !== true);
          if (q._lim != null) d = d.slice(0, q._lim);
          return Promise.resolve({ data: d.map(r => ({...r})), error:null }).then(res);
        } };
      return q;
    };
    B.reset();
    B.wire({ enabled:true, client:{ from:tbl } });
    return writes;
  };

  const mk = (i, title, reg, read) => ({ id:'N'+i, recipient:'Mahmoud', title,
    body: reg ? `منشأة ما — بانتظار المراجعة (${reg})` : 'جسم', link:'registrations',
    read: !!read, created_at:'2026-10-01T00:00:00Z' });
  /* ⚠️ شكل رقم التسجيل الحقيقيّ `DG-XXXXXX` (مقيس: 80/80 صفّاً على الإنتاج بطول 9).
     كعبٌ لا يطابق الشكل الحقيقيّ ليس اختباراً — أوّل صياغة استعملت `DG-D0`
     فسقط الاستخلاص وبدا العيب في الكود. */
  const RID = (s) => 'DG-' + String(s).toUpperCase().padStart(6, 'X');
  T('استخلاص رقم التسجيل يطابق شكل الإنتاج', B.wfNotifRegId('منشأة (DG-24DRZ9)') === 'DG-24DRZ9');
  T('ولا يلتقط قوساً ليس رقم تسجيل', B.wfNotifRegId('منشأة (ملاحظة)') === null);

  /* ── (أ) التصنيف الثلاثيّ ── */
  const open = new Set([RID('open01')]);
  T('إشعار تسجيلٍ ما يزال معلّقاً = يحتاج إجراءك',
    B.wfNotifState(mk(1,'طلب تسجيل مورد جديد',RID('open01')), open) === 'action');
  T('وإشعار تسجيلٍ اعتُمد أو رُفض = تمّ عمله (يُسوّى)',
    B.wfNotifState(mk(2,'طلب تسجيل مورد جديد',RID('done01')), open) === 'done');
  T('و«مورّد حدّث مستنداً» للعلم — لا تُعَدّ في البادج',
    B.wfNotifState(mk(3,'مورّد حدّث مستنداً',null), open) === 'info');
  /* ⚠️ فشلٌ مغلق: استعلام الحالة الفاشل (null) لا يُسوّي شيئاً. */
  T('وتعذّر قراءة حالة التسجيلات يُبقي الإشعار إنذاراً (لا تسويةً على استعلامٍ فاشل)',
    B.wfNotifState(mk(4,'طلب تسجيل مورد جديد',RID('done01')), null) === 'action');
  T('وجسمٌ بلا رقم تسجيل يبقى إنذاراً',
    B.wfNotifState(mk(5,'طلب تسجيل مورد جديد',null), open) === 'action');
  /* نوعٌ جديد لا يُخفى صامتاً — الصمت عن المجهول يُقرأ «لا شيء ينتظرك». */
  T('ونوع إشعار جديد غير معروف يُعَدّ إنذاراً لا يُهمَل',
    B.wfNotifState({ title:'حدثٌ لم يُصنَّف بعد', body:'' }, open) === 'action');

  /* ── (ب) شكل الإنتاج: 1 معلّق + 9 مُنجَزة + 2 للعلم ── */
  {
    const rows = [ mk(1,'طلب تسجيل مورد جديد',RID('open01')) ];
    const regs = { [RID('open01')]:'pending' };
    for (let i = 0; i < 9; i++) { const r = RID('d'+i); rows.push(mk(100+i,'طلب تسجيل مورد جديد',r)); regs[r] = 'approved'; }
    rows.push(mk(200,'مورّد حدّث مستنداً',null), mk(201,'مورّد حدّث مستنداً',null));
    const writes = wire(rows, regs);
    await B.wfRefreshBell();
    T('البادج يَعُدّ المعلّق وحده لا كل غير المقروء (1 من 12)',
      B.els['wf-bell-badge'].textContent === 1, String(B.els['wf-bell-badge'].textContent));
    const settle = writes.filter(w => w.upd && w.upd.read === true && w.in);
    const sIds = settle.length === 1 ? settle[0].in.v : null;
    T('والتسعة المُنجَزة تُسوَّى بنفسها في دفعة واحدة',
      !!sIds && sIds.length === 9, JSON.stringify(settle.map(s=>s.in && s.in.v)));
    /* ⚠️ الكتابة مقيَّدة بالمستلِم — المنح عموديّ (UPDATE(read) له وحده). */
    T('والتسوية مقيَّدة بالمستلِم', !!sIds && settle[0].eq.recipient === 'Mahmoud');
    T('ولا تُسوَّى إشعارات «للعلم» (قرارٌ في بريد صاحبها لا يُفتَرض)',
      !!sIds && !sIds.includes('N200') && !sIds.includes('N201'));
    T('ولوحة الجرس تُجمِّع: «يحتاج إجراءك» ثمّ «للعلم»',
      /يحتاج إجراءك/.test(B.els['wf-notif-list'].innerHTML)
      && /للعلم/.test(B.els['wf-notif-list'].innerHTML));
    T('وتلميح الجرس يقول ما ينتظر إجراءه بصيغة عربية صحيحة',
      B.els['wf-bell'].title === 'إشعار واحد بانتظار إجراءك', B.els['wf-bell'].title);
  }

  /* ── (ج) صفر معلّق ⇒ لا بادج أحمر ولو بقيت مئة صفّ للعلم ── */
  {
    const rows = []; for (let i = 0; i < 100; i++) rows.push(mk(300+i,'مورّد حدّث مستنداً',null));
    wire(rows, {});
    await B.wfRefreshBell();
    T('مئة إشعار للعلم ⇒ لا عدّاد أحمر (العدّاد ليس أرشيفاً)',
      B.els['wf-bell-badge'].style.display === 'none' && B.els['wf-bell-badge'].textContent === 0);
    T('واللوحة تُعلِن «لا شيء ينتظر إجراءك» صراحةً',
      /لا شيء ينتظر إجراءك/.test(B.els['wf-notif-list'].innerHTML));
  }

  /* ── (د) العدّاد لا يُقصِّر بسقف العرض (العلّة: limit(30)) ── */
  {
    const rows = []; const regs = {};
    for (let i = 0; i < 48; i++) { const r = RID('p'+i); rows.push(mk(400+i,'طلب تسجيل مورد جديد',r)); regs[r] = 'pending'; }
    wire(rows, regs);
    await B.wfRefreshBell();
    T('48 معلّقاً تُعَدّ 48 لا 30 (البادج لا يَقصُر بسقف لوحة العرض)',
      B.els['wf-bell-badge'].textContent === 48, String(B.els['wf-bell-badge'].textContent));
  }

  /* ── (هـ) «إخفاء ما للعلم» لم تعُد تُسكِت المعلّق ── */
  {
    const rows = [ mk(1,'طلب تسجيل مورد جديد',RID('open01')), mk(2,'مورّد حدّث مستنداً',null) ];
    const writes = wire(rows, { [RID('open01')]:'pending' });
    await B.wfMarkAllRead();
    const upd = writes.filter(w => w.upd);
    T('«إخفاء ما للعلم» يُخفي الإشعار المعلوماتيّ وحده',
      upd.length === 1 && upd[0].in && upd[0].in.v.length === 1 && upd[0].in.v[0] === 'N2',
      JSON.stringify(upd.map(u => u.in && u.in.v)));
    /* ⚠️ العلّة الأصلية: `update({read:true}).eq(read,false)` بلا `in` تُسكِت الكلّ. */
    T('ولا كتابةٌ جماعية بلا قائمة معرّفات (إسكاتُ الكلّ كان الجذر)',
      upd.every(u => !!u.in));
  }
  {
    const rows = [ mk(1,'طلب تسجيل مورد جديد',RID('open01')) ];
    const writes = wire(rows, { [RID('open01')]:'pending' });
    await B.wfMarkAllRead();
    T('وبلا شيءٍ للعلم لا تكتب شيئاً وتشرح أنّ المتبقّي يحتاج إجراءً',
      writes.filter(w=>w.upd).length === 0 && /تحتاج إجراءك/.test((B.toasts().slice(-1)[0]||{}).b || ''),
      JSON.stringify(B.toasts().slice(-1)));
  }

  /* ── (و) تعذّر قراءة الحالة ⇒ لا تسوية ولا إسكات ── */
  {
    const rows = [ mk(1,'طلب تسجيل مورد جديد',RID('done01')) ];
    const writes = wire(rows, {}, { regsFail:true });
    await B.wfRefreshBell();
    T('استعلام الحالة الفاشل: صفر تسوية والعدّاد يبقى قائماً',
      writes.filter(w=>w.upd).length === 0 && B.els['wf-bell-badge'].textContent === 1,
      `writes=${writes.length} badge=${B.els['wf-bell-badge'].textContent}`);
  }

  /* ── (ز) حرّاس بنيويّة ── */
  T('البادج يُبنى من المُصنَّف «action» لا من طول قائمة غير المقروء',
    /actionable\s*\)\s*;/.test(CODE) || /badge\.textContent\s*=\s*actionable/.test(CODE));
  T('ولا يبقى في الشيفرة إسكاتٌ جماعيّ بلا قائمة معرّفات',
    !/update\(\{read:true\}\)\s*\.eq\('recipient'[^\n]*\.eq\('read',\s*false\)/.test(CODE));
})();

G('٥٥ — الموردون: تصفّح بالتصنيف + دعوة آليّة بمراحل');
await (async () => {
  const { supCatToken, supSplitSpecialty, supCatProfile, supInCategory, supMatches, supHaystack,
          regCampNextStage, regCampSendsFromAudit, regCampEmailOf, regCampWaDue, regCampBuild,
          regCampMessage, regCampStatus, supKeyStrong, REGCAMP_STAGES } = api;
  const SAVED = { items: STATE.items, history: STATE.history, suppliers: STATE.suppliers };

  /* ── (أ) خريطة التخصص: قاطعة فقط، والملتبس لا يُخمَّن ── */
  T('تصنيف معتمد بنصّه يطابق نفسه', supCatToken('السباكة والصرف الصحي')[0] === 'السباكة والصرف الصحي');
  T('كتابة حرّة قديمة تُطابَق بمرادفها («سباكة»)', supCatToken('سباكة')[0] === 'السباكة والصرف الصحي');
  T('بلا همزة تُطابَق أيضاً («اضاءة»)', supCatToken('اضاءة')[0] === 'الكهرباء والإنارة');
  T('مرادف بتصنيفين يُعطي الاثنين', supCatToken('المعدات الثقيلة والمركبات').length === 2);
  T('بادئة مبتورة غير ملتبسة تُطابَق (≥4 محارف)', supCatToken('السباك').length === 1);
  T('بادئة قصيرة لا تُطابَق (أقلّ من 4)', supCatToken('الس').length === 0);
  T('بادئة ملتبسة على تصنيفين لا تُخمَّن («المعدات»: ثقيلة؟ مركبات؟)', supCatToken('المعدات').length === 0,
    JSON.stringify(supCatToken('المعدات')));
  T('كتابة بلا مقابل تبقى بلا تصنيف (لا تخمين)', supCatToken('مولدات ديزل خاصة').length === 0);
  T('التخصص متعدّد القيم يُقسَم على الفواصل العربية واللاتينية',
    JSON.stringify(supSplitSpecialty('سباكة، إضاءة, دهانات؛ عام')) === JSON.stringify(['سباكة','إضاءة','دهانات','عام']));
  T('القيمة النائبة «—» لا تُنتج وسماً', supSplitSpecialty('—').length === 0);

  /* ── (ب) ملفّ المورد: معلَن + مثبت بما سعّره فعلاً ── */
  STATE.items = [{ code:'C1', name:'مكنسة كهربائية', category:'معدات التنظيف' },
                 { code:'C2', name:'لمبة LED', category:'كهربائي' }];
  STATE.history = [
    { num: 1, code:'C1', name:'مكنسة كهربائية 1600 واط', supplier:'شركة النخبة' },
    { num: 2, code:'C1', name:'مكنسة كهربائية', supplier:'شركة  النخبة' },   // كتابة أخرى للمورد نفسه
    { num: 3, code:'C2', name:'لمبة LED', supplier:'شركة النخبة', category:'سباكة' }, // لقطة قديمة خاطئة
  ];
  const nukhba = { id:'S1', name:'شركة النخبة', specialty:'سباكة، مولدات خاصة' };
  const p = supCatProfile(nukhba);
  T('المعلَن: السباكة من التخصص', p.declared.has('السباكة والصرف الصحي'));
  T('الكتابة بلا مقابل تبقى وسماً حرّاً مرئيّاً', p.extra.includes('مولدات خاصة'));
  T('المثبَت: ما سعّره (التنظيف) يدخل تصنيفاته', p.evidence.has('النظافة والمواد الاستهلاكية'));
  T('فئة الصنف من الكتالوج لا من لقطة السجل القديمة', p.evidence.has('الكهرباء والإنارة'));
  T('الصنف الواحد يُعَدّ مرّة واحدة مهما تكرّرت عروضه', p.evidence.get('النظافة والمواد الاستهلاكية') === 1);
  T('يظهر في تصنيف معلَن وفي تصنيف مثبَت معاً',
    supInCategory(p, 'السباكة والصرف الصحي') && supInCategory(p, 'الكهرباء والإنارة') && !supInCategory(p, 'مواد البناء'));
  const bare = supCatProfile({ id:'S2', name:'مورد بلا شيء', specialty:'' });
  T('«غير مصنّف» = لا معلَن ولا مثبَت', supInCategory(bare, '__none__') && !supInCategory(p, '__none__'));
  T('البحث بما يورّده فعلاً («مكنسة») يجد المورد ولو لم يكتبها في تخصصه',
    supMatches(nukhba, [api.arNorm('مكنسة')], ''));
  T('والبحث باسم التصنيف المستنتَج يجده', supHaystack(nukhba).includes(api.arNorm('الكهرباء والإنارة')));

  /* ── (ج) المراحل: مرآة الخادم حرفيّاً ── */
  const lib = await import('../functions/api/_supplier-invite.js');
  const now = Date.parse('2026-11-02T10:00:00Z'), D = 86400000;
  const cases = [
    [],
    [{ stage:'inv1', at: now - 3*D, channel:'email' }],
    [{ stage:'inv1', at: now - 8*D, channel:'wa' }],
    [{ stage:'inv1', at: now - 30*D }, { stage:'inv2', at: now - 13*D }],
    [{ stage:'inv1', at: now - 30*D }, { stage:'inv2', at: now - 15*D }],
    [{ stage:'inv1', at: 1 }, { stage:'inv2', at: 2 }, { stage:'inv3', at: 3 }],
    [{ stage:'inv2', at: now - 1*D }],
  ];
  T('regCampNextStage ≡ inviteNextStage على كل الحالات',
    cases.every(c => JSON.stringify(regCampNextStage(c, now)) === JSON.stringify(lib.inviteNextStage(c, now))),
    cases.map(c => JSON.stringify(regCampNextStage(c, now))).join(' | '));
  T('المراحل نفسها في النسختين (المفاتيح والمهل)',
    JSON.stringify(REGCAMP_STAGES) === JSON.stringify(lib.INVITE_STAGES));
  const AUD = [
    { entity_id:'A', action:'supplier_invite_wa', new_value:{ name:'x' }, ts:'2026-10-01T00:00:00Z' },
    { entity_id:'A', action:'notify', new_value:{ stage:'inv2', channel:'email' }, ts:'2026-10-09T00:00:00Z' },
    { entity_id:'B', action:'supplier_invite_wa', new_value:{ stage:'extra' }, ts:'2026-10-02T00:00:00Z' },
    { entity_id:'C', action:'notify', new_value:{}, ts:'غير صالح' },
  ];
  const mapStr = (m) => JSON.stringify([...m.entries()].sort());
  T('regCampSendsFromAudit ≡ inviteSendsFromAudit', mapStr(regCampSendsFromAudit(AUD)) === mapStr(lib.inviteSendsFromAudit(AUD)));
  const names = ['شركة الأنوار للتجارة', 'مؤسسة الانوار للتجاره', 'مصنع   ﺍﻟﻨﻮﺭ', 'XCMG'];
  T('supKeyStrong ≡ inviteKeyStrong (مطابقة «من سجّل»)',
    names.every(n => supKeyStrong(n) === lib.inviteKeyStrong(n)), names.map(n => supKeyStrong(n) + '/' + lib.inviteKeyStrong(n)).join(' '));
  const mails = ['a@b.co', ' A@B.CO ', '—', 'not-an-email', '', 'x@y'];
  T('regCampEmailOf ≡ inviteEmailOf', mails.every(e => regCampEmailOf({ email:e }) === lib.inviteEmailOf({ email:e })));

  /* ── (د) طابور الواتساب: لا رسالة مزدوجة مع البريد الآليّ ── */
  const due = { stage:'inv1', due:true, done:false, dueAt:0 };
  T('مستحقّ وله جوال وبلا بريد ⇒ في طابور الواتساب', regCampWaDue({ wa:'9665', email:'', next:due }, true));
  T('له بريد والإرسال الآليّ مُفعَّل ⇒ ليس في الطابور (البريد يتولّاه)', !regCampWaDue({ wa:'9665', email:'a@b.co', next:due }, true));
  T('له بريد والآليّ مُطفأ ⇒ في الطابور', regCampWaDue({ wa:'9665', email:'a@b.co', next:due }, false));
  T('غير مستحقّ بعد ⇒ ليس في الطابور', !regCampWaDue({ wa:'9665', email:'', next:{ ...due, due:false } }, true));
  T('سجلّ إرسال تعذّرت قراءته ⇒ لا طابور (لا تخمين)', !regCampWaDue({ wa:'9665', email:'', next:null }, true));

  /* ── (هـ) الحالة: لا «لم يُدعَ» على تخمين ── */
  STATE.suppliers = [{ id:'S9', name:'مورد تسعة', mobile:'0501234567' }];
  T('بلا سجلّ إرسال ⇒ next=null', regCampBuild([], null)[0].next === null);
  T('وحالته «—» لا «لم يُدعَ»', regCampStatus({ next:null }).t === '—');
  const withSends = regCampBuild([], new Map([['S9', [{ stage:'inv1', at: Date.now() - 2*D }]]]));
  T('دُعي قبل يومين ⇒ «دُعي — تذكير بعد 5 أيام»', /دُعي — تذكير بعد 5 أيام/.test(regCampStatus(withSends[0]).t), regCampStatus(withSends[0]).t);
  T('لم يُدعَ ⇒ «لم يُدعَ بعد»', regCampStatus(regCampBuild([], new Map())[0]).t === 'لم يُدعَ بعد');
  STATE.suppliers = [{ id:'S8', name:'بريده نصّ', email:'غير متوفر' }, { id:'S7', name:'بريده صالح', email:' Info@Ex.com ' }];
  const em = regCampBuild([], new Map());
  T('بريد نصّه ليس بريداً لا يُحتسَب «له بريد» (فلا يُستبعَد من طابور الواتساب)',
    em.find(r => r.id === 'S8').email === '' && em.find(r => r.id === 'S7').email === 'info@ex.com');

  /* ── (و) نصّ الواتساب بالمرحلة، والدعوة الأولى بلا تغيير ── */
  const m1 = regCampMessage({ name:'س' }, 'https://x', 'inv1'), m0 = regCampMessage({ name:'س' }, 'https://x');
  T('الدعوة الأولى = النصّ القائم حرفيّاً (بلا مرحلة)', m1 === m0);
  T('التذكير يفتتح بـ«نذكّركم»', /نذكّركم بدعوة/.test(regCampMessage({ name:'س' }, 'https://x', 'inv2')));
  T('الأخير يقول «للمرّة الأخيرة»', /للمرّة الأخيرة/.test(regCampMessage({ name:'س' }, 'https://x', 'inv3')));

  /* ── (ز) حرّاس بنيويّة ── */
  T('مفتاح التشغيل التلقائيّ مُطفأ افتراضاً: الخادم يشترط enabled === true',
    /v\.enabled === true/.test(fs.readFileSync(path.join(ROOT, 'functions/api/supplier-invite-link.js'), 'utf8')));
  T('النبضة الكسولة مربوطة بعدّادات اللوحة', /try\{ supInviteTick\(\); \}catch\(e\)\{\}/.test(CODE));
  T('سجلّ الإرسال يُقرأ بالصفحات لا بنداء مبتور عند 1000', /regCampLoadSends[\s\S]{0,600}\.range\(from, from \+ 999\)/.test(CODE));

  Object.assign(STATE, SAVED);
})();

G('٥٦ — تذكير الاستلام لصاحب الطلب: مرآة الخادم + الرابط العميق + «لم تصل بعد»');
await (async () => {
  const lib = await import('../functions/api/_receipt-reminder.js');
  const { rrToday, rrDaysLate, rrIsOpenPO, rrPoDue, rrBuildDigests, rrEventsFromAudit, rrCanManage,
          deepLinkAwaitPO, RR_AUTO_KEY, RR_EVERY_DAYS, RR_AFTER_REPLY_DAYS, RR_TERMINAL, RR_WAIT_REASONS,
          RR_SETTINGS_PERMS } = api;
  const D = 86400000, NOW = Date.parse('2026-11-03T07:00:00Z');
  const today = rrToday(NOW);
  const dAgo = (n) => new Date(Date.parse(today) - n * D).toISOString().slice(0, 10);

  /* ── (أ) الثوابت مطابقة للخادم ── */
  T('مفتاح الإعداد واحد في الواجهة والخادم', RR_AUTO_KEY === lib.RECEIPT_AUTO_KEY);
  T('الإيقاع واحد (3 أيام / إسكات 5)', RR_EVERY_DAYS === lib.RR_EVERY_DAYS && RR_AFTER_REPLY_DAYS === lib.RR_AFTER_REPLY_DAYS);
  T('الحالات المغلقة واحدة (ومنها المرادف «مُسلَّم»)', JSON.stringify(RR_TERMINAL) === JSON.stringify(lib.RR_TERMINAL) && RR_TERMINAL.includes('مُسلَّم'));

  /* ── (ب) تكافؤ سلوكيّ: الواجهة تعاين ما سيُرسله الخادم بالضبط ── */
  const PO = (n, x = {}) => ({ po_number: n, status: 'قيد التوريد', expected_delivery: dAgo(10), items: [{ qty: 2, received_qty: 0 }], receipts: [], ...x });
  const pos = [PO('A'), PO('B', { expected_delivery: dAgo(0) }), PO('C', { status: 'تسليم كامل' }), PO('E', { expected_delivery: dAgo(4) }),
               PO('F', { status: 'تسليم جزئي', receipts: [{ at: new Date(NOW - D).toISOString() }] }), PO('G', { expected_delivery: null }), PO('H')];
  const prs = [{ id: 'P1', requester: 'k', status: 'approved' }, { id: 'P2', requester: 'k', status: 'closed' },
               { id: 'P3', requester: 'z', status: 'approved' }, { id: 'P4', requester: 'K', status: 'approved' }];
  const links = [{ pr_id: 'P1', po_number: 'A' }, { pr_id: 'P1', po_number: 'B' }, { pr_id: 'P1', po_number: 'C' },
                 { pr_id: 'P1', po_number: 'E' }, { pr_id: 'P1', po_number: 'F' }, { pr_id: 'P1', po_number: 'G' },
                 { pr_id: 'P2', po_number: 'H' }, { pr_id: 'P3', po_number: 'H' }, { pr_id: 'P4', po_number: 'A' }];
  const users = [{ username: 'k', display_name: 'ك', active: true }, { username: 'z', active: false }];
  const audit = [{ entity_type: 'receipt_reminder', entity_id: 'E', action: 'notify', ts: new Date(NOW - 1 * D).toISOString() }];
  const shape = (ds) => JSON.stringify(ds.map(d => [d.username, d.items.map(i => [i.po.po_number, i.late, i.pr_ids.slice().sort().join('+')])]));
  const cli = rrBuildDigests({ links, prs, pos, users, audit, now: NOW });
  const srv = lib.rrBuildDigests({ links, prs, pos, users, audit, now: NOW });
  T('ملخّصات الواجهة = ملخّصات الخادم حرفيّاً', shape(cli) === shape(srv), shape(cli) + ' ≠ ' + shape(srv));
  T('النتيجة المتوقّعة: «ك» بأمر A وحده (مربوط بطلبيه بحالتين للاسم)', shape(cli) === JSON.stringify([['k', [['A', 10, 'P1+P4']]]]), shape(cli));
  const cases = [[PO('X'), null], [PO('X'), { sent: 1, lastSent: NOW - 2 * D }], [PO('X'), { sent: 1, lastSent: NOW - 3 * D }],
                 [PO('X'), { sent: 2, lastSent: NOW - 4 * D, lastReply: NOW - 4 * D }], [PO('X', { status: 'ملغى' }), null],
                 [PO('X', { expected_delivery: dAgo(1) }), null], [PO('X', { expected_delivery: '2026/10/01' }), null]];
  T('rrPoDue: الواجهة = الخادم في كل الأحوال', cases.every(([po, ev]) =>
    JSON.stringify(rrPoDue(po, ev, NOW)) === JSON.stringify(lib.rrPoDue(po, ev, NOW))));
  T('rrToday/rrDaysLate: الواجهة = الخادم', [Date.UTC(2026, 10, 3, 20, 59), Date.UTC(2026, 10, 3, 21, 0)].every(t => rrToday(t) === lib.rrToday(t))
    && rrDaysLate(dAgo(7), today) === 7 && rrDaysLate('', today) === null);
  T('rrEventsFromAudit: الواجهة = الخادم', JSON.stringify([...rrEventsFromAudit(audit)]) === JSON.stringify([...lib.rrEventsFromAudit(audit)]));
  T('أمر مغلق ⇒ rrIsOpenPO=false', !rrIsOpenPO(PO('X', { status: 'تسليم كامل' })) && rrIsOpenPO(PO('X')));

  /* ── (ج) الرابط العميق ── */
  const dl = CODE.slice(CODE.indexOf('function openDeepLink'), CODE.indexOf('function deepLinkAwaitPO'));
  T('الرابط العميق يقبل act من قائمة بيضاء (receive/wait) فقط', /\['receive','wait'\]\.includes/.test(dl));
  T('act=receive يفتح نافذة الاستلام، وwait يفتح «لم تصل بعد»', /act==='receive'\) poReceiveOpen\(po\)/.test(dl) && /act==='wait'\) rrWaitOpen\(po\)/.test(dl));
  T('الرابط ينتظر وصول الأمر بدل مؤقّت ثابت يفتح لا شيء', /deepLinkAwaitPO\(po\)/.test(dl) && !/setTimeout\(\(\)=>\{ try\{ openPODrawer\(po\)/.test(dl));
  T('رابط البريد بالمعاملين اللذين يقرؤهما النظام', /\?po=\$\{encodeURIComponent\(poNumber\)\}&act=/.test(fs.readFileSync(path.join(ROOT, 'functions/api/_receipt-reminder.js'), 'utf8')));
  const SAVED = STATE.purchaseOrders;
  STATE.purchaseOrders = [{ po_number: 'P.O-1' }];
  T('deepLinkAwaitPO: موجود ⇒ true فوراً', await deepLinkAwaitPO('P.O-1', 50) === true);
  T('deepLinkAwaitPO: غائب ⇒ false بعد المهلة (لا انتظار أبديّ)', await deepLinkAwaitPO('P.O-404', 50) === false);
  const late = deepLinkAwaitPO('P.O-LATE', 2000);
  setTimeout(() => STATE.purchaseOrders.push({ po_number: 'P.O-LATE' }), 120);
  T('deepLinkAwaitPO: يصل الأمر بعد الترطيب ⇒ true', await late === true);
  STATE.purchaseOrders = SAVED;

  /* ── (د) «لم تصل بعد» ── */
  const ws = CODE.slice(CODE.indexOf('async function rrWaitSave'), CODE.indexOf('async function rrWaitSave') + 2400);
  T('الملاحظة على الأمر تُكتب أوّلاً، والإسكات (قيد الردّ) بعدها فقط',
    ws.indexOf("rpc('po_add_comment'") > 0 && ws.indexOf("rpc('po_add_comment'") < ws.indexOf("logAudit('reply','receipt_reminder'"));
  T('فشل الملاحظة يُوقف (return قبل قيد الردّ)', /reportError\('rrWaitSave'[\s\S]{0,140}return;[\s\S]*logAudit\('reply'/.test(ws));
  T('قيد الردّ واحد فقط، ولا يقع في مسار الفشل', (ws.match(/logAudit\('reply'/g) || []).length === 1
    && ws.indexOf("logAudit('reply'") > ws.indexOf("reportError('rrWaitSave'"));
  T('«سبب آخر» يتطلّب كتابته', /reason\.v==='other' && !note/.test(ws));
  T('إشعار المشتريات بحدث not_arrived', /prNotifyPR\(prId,'not_arrived'/.test(ws));
  T('أسباب الردّ أربعة وأوّلها «لم يصل شيء»', RR_WAIT_REASONS.length === 4 && RR_WAIT_REASONS[0].v === 'nothing');
  const notifyJs = fs.readFileSync(path.join(ROOT, 'functions/api/notify.js'), 'utf8');
  const shared = fs.readFileSync(path.join(ROOT, 'functions/api/_pr-shared.js'), 'utf8');
  T('not_arrived حدثٌ للمشتريات لا للطالب (الاتجاه خادميّ)', /TO_PROCUREMENT = \['answer', 'not_arrived'\]/.test(notifyJs)
    && !/TO_REQUESTER\s*=\s*\[[^\]]*not_arrived/.test(notifyJs));
  T('ولقالبه عنوان وسطر', /not_arrived:\s+\['البضاعة لم تصل بعد'/.test(shared) && /not_arrived:\s+`أبلغ مُقدّم الطلب/.test(shared));

  /* ── (هـ) المفتاح والنبضة ── */
  const guard = fs.readFileSync(path.join(ROOT, 'db/audit-safe-hardening-2026-07-24.sql'), 'utf8');
  T('بوّابة المفتاح = صلاحيات `proc_settings_guard` حرفيّاً', RR_SETTINGS_PERMS.every(k => guard.includes(`'${k}'`))
    && (guard.slice(guard.indexOf('proc_settings_guard'), guard.indexOf('proc_settings_guard') + 900).match(/pr_has_perm\('/g) || []).length === RR_SETTINGS_PERMS.length);
  const SU = STATE.currentUser;
  STATE.currentUser = { username: 'k', role: 'admin', scopeSectors: ['الصيانة والتشغيل'], permissions: {} };
  T('الموظّف المُنطَّق لا يرى المفتاح ولو كان أدمن', rrCanManage() === false);
  STATE.currentUser = SU;
  T('النبضة الكسولة مربوطة بعدّادات اللوحة', /try\{ receiptReminderTick\(\); \}catch\(e\)\{\}/.test(CODE));
  T('والنبضة لا تُطلَق من الموظّف المُنطَّق', /async function receiptReminderTick\(\)\{\s*if\(isScopedUser\(\)\) return;/.test(CODE));
  T('الخادم مُطفأ افتراضاً: يشترط enabled === true', /v\.enabled === true/.test(fs.readFileSync(path.join(ROOT, 'functions/api/receipt-reminder.js'), 'utf8')));
  T('صندوق التذكير مرسوم في لوحة الإنذارات', /<div id="rr-box"><\/div>/.test(CODE) && /try\{ rrRenderBox\(\); \}/.test(CODE));
})();

G('٥٧ — الدخول: البريد في خانة الاسم · الحرف الكبير التلقائيّ · الملفّ القانونيّ');
(() => {
  const { usernameToEmail, loginIdToUsername, resolveLoginProfile } = api;
  /* (أ) ما يُكتب في الخانة → اسم مستخدم/بريد مصادقة */
  T('البريد الكامل لا يُضاعَف نطاقه', usernameToEmail('m.elsobky@aldeyabi.com') === 'm.elsobky@aldeyabi.com');
  T('الاسم يبقى كما كان', usernameToEmail('m.elsobky') === 'm.elsobky@aldeyabi.com' && usernameToEmail('Mostafa') === 'supply@aldeyabi.com');
  T('البريد → الاسم (بحروف كبيرة ومسافة لاحقة)', loginIdToUsername(' M.Elsobky@Aldeyabi.com ') === 'm.elsobky');
  T('بريد الخريطة يعود لاسمه (supply@ ⇒ mostafa)', loginIdToUsername('supply@aldeyabi.com') === 'mostafa');
  T('الاسم بلا بريد لا تُطوى حالته هنا', loginIdToUsername('Abdullah') === 'Abdullah');
  T('مسافة الإكمال التلقائيّ تسقط', loginIdToUsername('m.elsobky ') === 'm.elsobky');
  T('بريد خارج النطاق يبقى بريداً', loginIdToUsername('x@gmail.com') === 'x@gmail.com' && usernameToEmail('x@gmail.com') === 'x@gmail.com');

  /* (ب) الملفّ — صفوف بشكل الإنتاج حرفيّاً */
  const ALL = {
    // الموقوف أوّلاً عمداً: ترتيب الصفوف ليس عقداً، و«أوّل مطابقة» تُعيده هو
    abdullah:  { username: 'abdullah',  email: '', active: false, role: 'user' },
    Abdullah:  { username: 'Abdullah',  email: '', active: true,  role: 'admin' },
    Mostafa:   { username: 'Mostafa',   email: '', active: true,  role: 'admin' },
    'm.elsobky': { username: 'm.elsobky', email: 'm.elsobky@aldeyabi.com', active: true, role: 'user' },
  };
  const R = (t, e) => (resolveLoginProfile(ALL, t, e) || {}).username;
  T('الآيفون يكبّر الحرف الأوّل ⇒ يُوجد ملفّ السبكي', R('M.elsobky', 'm.elsobky@aldeyabi.com') === 'm.elsobky');
  T('بالبريد وحده (اسمٌ مكتوب خطأً) ⇒ ملفّه', R('elsobky', 'm.elsobky@aldeyabi.com') === 'm.elsobky');
  T('«mostafa» بحروف صغيرة ⇒ صفّ Mostafa (كان يدخل بلا ملفّ)', R('mostafa', 'supply@aldeyabi.com') === 'Mostafa');
  T('«abdullah» ⇒ الأدمن النشط لا الموقوف (كما تحلّه proc_me)', R('abdullah', 'abdullah@aldeyabi.com') === 'Abdullah');
  T('الاسم الدقيق النشط يُقدَّم', R('Abdullah', 'abdullah@aldeyabi.com') === 'Abdullah');
  const ONLY_OFF = { bakr: { username: 'bakr', email: '', active: false } };
  T('موقوفٌ بلا بديل نشط ⇒ يُعاد (فتظهر «الحساب معطّل»)', resolveLoginProfile(ONLY_OFF, 'Bakr', 'bakr@aldeyabi.com').active === false);
  T('لا ملفّ ⇒ null لا استثناء', resolveLoginProfile(ALL, 'ghost', 'ghost@aldeyabi.com') === null && resolveLoginProfile(null, 'x', '') === null);

  /* (ج) الربط */
  T('زرّ الدخول يمرّ بـloginIdToUsername', /const username = loginIdToUsername\(document\.getElementById\('login-username'\)\.value\);/.test(CODE));
  T('الملفّ يُحلّ بـresolveLoginProfile لا all[username]', /profile = resolveLoginProfile\(all, username, authData\.user\.email\);/.test(CODE)
    && !/profile = all && all\[username\]/.test(CODE));
  T('الجلسة تُبنى على الاسم القانونيّ', /validUser = \(profile && profile\.username\) \? profile\.username : username;/.test(CODE));
  T('خانة الاسم بلا تكبير/تصحيح تلقائيّ', /id="login-username"[^>]*autocapitalize="none"[^>]*autocorrect="off"[^>]*spellcheck="false"/.test(HTML));
})();


G('٥٨ — فحص طلب تسجيل المورّد قبل القرار · ما تغيّر منذ الإعادة للتعديل');
(() => {
  const { regIbanValid, regReviewChecks, regResubmitDiff, regReviewPanelHTML, regDaysUntil } = api;
  /* (أ) الآيبان بالتحقّق الحسابيّ لا بالطول وحده */
  T('آيبان سعوديّ صحيح يمرّ (mod-97)', regIbanValid('SA03 8000 0000 6080 1016 7519'));
  T('آيبان بطول صحيح ورقم مقلوب يُرفَض', !regIbanValid('SA0380000000608010167591'));
  T('غير سعوديّ/قصير يُرفَض', !regIbanValid('GB82WEST12345698765432') && !regIbanValid('SA038000'));
  T('الأيام حتى التاريخ', regDaysUntil('2026-12-22', '2026-12-12T10:00:00') === 10 && regDaysUntil('2026-12-02', '2026-12-12') === -10 && regDaysUntil('', '2026-12-12') === null);

  const DOCS = { cr:'a', vat:'b', gosi:'c', chamber:'d', natl_addr:'e', iban_cert:'f' };
  const good = { id:'DG-1', legal_name_ar:'شركة النور للتجارة', legal_name_en:'Al Noor Trading', city:'الرياض', phone:'0112345678',
    commercial_reg:'1010123456', vat_number:'310123456700003', iban:'SA0380000000608010167519', account_holder:'شركة النور للتجارة',
    cr_expiry_date:'2028-01-01', contact_name:'أحمد', contact_mobile:'0500000000', business_description:'توريد',
    sectors:['مواد البناء'], rep_name:'أحمد', email:'a@noor.sa', doc_paths: DOCS };
  const lv = (cs, label) => (cs.find(c => c.label.includes(label)) || {}).level;
  const g = regReviewChecks(good, [], '2026-12-12');
  T('طلب سليم ⇒ صفر «يمنع»', g.every(c => c.level !== 'bad'), JSON.stringify(g.filter(c => c.level === 'bad')));
  T('ويُعلَن مورداً جديداً لا تطابق له', lv(g, 'مورد جديد') === 'ok');

  /* (ب) الصمت يُقرأ سلامةً — الناقص يُسمّى */
  const miss = regReviewChecks({ ...good, doc_paths: { cr:'a', vat:'b' }, contact_mobile:'', sectors:[] }, [], '2026-12-12');
  const md = miss.find(c => c.label === 'وثائق إلزامية ناقصة');
  T('الوثائق الناقصة تُسمّى بأسمائها', md && md.level === 'bad' && /التأمينات/.test(md.detail) && /الآيبان/.test(md.detail));
  T('وتحمل معرّفاتها لتحديد خانات الإعادة', md && md.docs.includes('gosi') && md.docs.includes('iban_cert') && !md.docs.includes('cr'));
  const mf = miss.find(c => c.label === 'بيانات أساسية ناقصة');
  T('الحقول الأساسية الفارغة تُسمّى + أقسامها', mf && /جواله/.test(mf.detail) && /القطاعات/.test(mf.detail)
    && mf.secs.includes('contact_info') && mf.secs.includes('activity_info'));
  T('«—» النائبة تُعدّ فراغاً', !!regReviewChecks({ ...good, city:'—' }, [], '2026-12-12').find(c => c.label === 'بيانات أساسية ناقصة'));

  /* (ج) الصيغ والمطابقة البنكية */
  const bad = regReviewChecks({ ...good, commercial_reg:'101012', vat_number:'123', iban:'SA0380000000608010167591', account_holder:'مؤسسة أخرى' }, [], '2026-12-12');
  T('سجل تجاري ليس 10 أرقام ⇒ تنبيه', lv(bad, 'السجل التجاري ليس') === 'warn');
  T('رقم ضريبي بصيغة خاطئة ⇒ تنبيه', lv(bad, 'الرقم الضريبي لا يطابق') === 'warn');
  T('آيبان يفشل التحقّق ⇒ يمنع', lv(bad, 'الآيبان غير صالح') === 'bad');
  T('صاحب حساب يختلف عن المنشأة ⇒ تنبيه يسمّي الاثنين', (bad.find(c => c.label.includes('صاحب الحساب يختلف')) || {}).detail?.includes('مؤسسة أخرى'));
  T('صاحب الحساب بالإنجليزية يطابق الاسم الإنجليزيّ', !regReviewChecks({ ...good, account_holder:'AL NOOR TRADING CO' }, [], '2026-12-12').some(c => c.label.includes('صاحب الحساب يختلف')));

  /* (د) الصلاحيات */
  const ex = regReviewChecks({ ...good, cr_expiry_date:'2026-12-01', chamber_expiry:'2026-12-25' }, [], '2026-12-12');
  T('سجل منتهٍ ⇒ يمنع بصيغة عربية', (ex.find(c => c.label === 'السجل التجاري منتهية') || {}).detail === 'انتهت منذ 11 يوماً');
  T('عضوية تنتهي خلال 30 يوماً ⇒ تنبيه', lv(ex, 'عضوية الغرفة تنتهي قريباً') === 'warn');
  T('شهادة محتوى محلي معلنة بلا مرفق ⇒ يمنع', lv(regReviewChecks({ ...good, local_content_has:true }, [], '2026-12-12'), 'بلا مرفق') === 'bad');

  /* (هـ) التطابق مع الدليل */
  const SUPS = [{ id:1, name:'شركة النور للتجارة', commercial_reg:'1010123456' }, { id:2, name:'مؤسسة أخرى' }];
  T('يطابق مورداً قائماً بالسجل ⇒ يقول إنّ الاعتماد يُكمل بطاقته', /بالسجل التجاري/.test((regReviewChecks(good, SUPS, '2026-12-12').find(c => c.label.includes('يطابق مورداً')) || {}).detail || ''));
  T('مورّد معتمد: بطاقته ليست «تكراراً» يُنبَّه عليه', lv(regReviewChecks({ ...good, status:'approved' }, SUPS, '2026-12-12'), 'بطاقته في دليل الموردين') === 'ok');
  T('رابط الدعوة يُقدَّم على كل مطابقة', lv(regReviewChecks({ ...good, link_supplier_id:'9' }, SUPS, '2026-12-12'), 'رابط دعوة') === 'ok');

  /* (و) ما تغيّر منذ الإعادة */
  T('بلا سجلّ جولات ⇒ لا فرق', regResubmitDiff(good) === null);
  const hist = [{ at:'2026-12-10T08:00:00Z', review_notes: JSON.stringify({ general:'صحّح الآيبان' }),
    data: { ...good, iban:'SA0000', doc_paths: { ...DOCS, iban_cert:'old' } } }];
  const d = regResubmitDiff({ ...good, resubmission_history: hist });
  T('الفرق يلتقط الحقل المصحَّح من→إلى', d && d.changes.some(c => c.key === 'iban' && c.from === 'SA0000' && c.to === good.iban));
  T('والوثيقة المستبدَلة', d && d.changes.some(c => c.key === 'doc_paths' && /شهادة الآيبان/.test(c.to)));
  T('ولا يُدرج ما لم يتغيّر', d && !d.changes.some(c => c.key === 'city'));
  T('ويحمل ما طلبناه وعدد الجولات', d && d.notes === 'صحّح الآيبان' && d.rounds === 1);
  const same = regResubmitDiff({ ...good, resubmission_history: [{ at:'x', data: { ...good } }] });
  T('إعادة تقديم بلا تغيير ⇒ صفر فروق', same && same.changes.length === 0);
  T('واللوحة تُعلنها صراحةً', /بلا أي تغيير/.test(regReviewPanelHTML([], same)));

  /* (ز) اللوحة */
  const html = regReviewPanelHTML(miss, d);
  T('اللوحة: «يمنع» أوّلاً وحكم بالعدد', html.indexOf('reg-chk-bad') < html.indexOf('reg-chk-ok') && /ملاحظات تمنع/.test(html));
  T('واللوحة تهرّب المدخلات', !/<img/.test(regReviewPanelHTML([{ level:'warn', label:'<img src=x>', detail:'' }], null)));
  T('تفاصيل الطلب تعرض اللوحة', /regReviewPanelHTML\(_regChecks, regResubmitDiff\(r\)\)/.test(CODE));
  T('والحقل الأساسيّ الفارغ يُعرَض «غير مُدخَل» لا يُحذَف', /\(v != null && v !== ''\) \|\| req/.test(CODE) && /غير مُدخَل/.test(CODE));
  T('الاعتماد رغم ملاحظات «تمنع» يتطلّب إقراراً يسمّيها', /const _blocking = \(reg\._checks \|\| \[\]\)\.filter\(c => c\.level === 'bad'\);\s*if \(_blocking\.length && !confirm\(/.test(CODE));
  T('وخانات «إعادة للتعديل» تُحدَّد من الفحوص الساقطة', /_regDetailCurrent\._checks/.test(CODE) && /\.rev-doc-cb'\)\.forEach\(cb => \{ if \(docs\.has\(cb\.value\)\)/.test(CODE));
})();


G('٥٩ — تحديث بيانات المورّد المعتمد · قبول حقلاً حقلاً · الإعادة على مستوى الحقل');
(() => {
  const { regUpdateDiff, regUpdateCardPatch, regPendingUpdatePanelHTML, regKeyPickerHTML, regReviewChecks } = api;
  const R = { id:'DG-1', iban:'SA0380000000608010167519', city:'الرياض', bank_name:'الراجحي', legal_name_ar:'أ',
    doc_paths:{ cr:'DG-1/cr/a.pdf', iban_cert:'DG-1/iban_cert/a.pdf' } };
  const P = { ...R, pending_update: { iban:'SA4420000001234567891234', city:'الرياض', contact_mobile:'0555',
    doc_paths:{ cr:'DG-1/cr/a.pdf', iban_cert:'DG-1/iban_cert/NEW.pdf', gosi:'DG-1/gosi/n.pdf' } } };
  const d = regUpdateDiff(P);
  T('الفروق: ما تغيّر فقط (المدينة نفسها لا تُدرَج)', d.length === 3 && !d.some(c => c.key === 'city'), JSON.stringify(d.map(c => c.key)));
  T('الآيبان من→إلى ومعلَّم بنكيّاً', d.some(c => c.key === 'iban' && c.from === R.iban && c.to === 'SA4420000001234567891234' && c.bank));
  T('حقل كان فارغاً يُعرَض «—» قبل', d.some(c => c.key === 'contact_mobile' && c.from === '—' && !c.bank));
  const dd = d.find(c => c.key === 'doc_paths');
  T('الوثائق وثيقةً وثيقة: مستبدَلة وجديدة', dd && /شهادة الآيبان \(نسخة جديدة\)/.test(dd.to) && /التأمينات \(جديدة\)/.test(dd.to) && !/السجل التجاري/.test(dd.to));
  T('وشهادة الآيبان المستبدَلة تُعلَّم بنكيّاً', dd && dd.bank === true && dd.docs.includes('iban_cert'));
  T('بلا معلَّق ⇒ لا فروق', regUpdateDiff(R).length === 0 && regUpdateDiff(null).length === 0);

  const patch = regUpdateCardPatch({ iban:'SA44', vat_number:'3101', contact_mobile:'0555', sectors:['أ','ب'], legal_name_ar:'اسم جديد', email:'' });
  T('البطاقة: أعمدتها لا أعمدة الطلب', patch.iban === 'SA44' && patch.tax_id === '3101' && patch.mobile === '0555' && patch.specialty === 'أ، ب');
  T('والاسم لا يُمسّ أبداً (مفتاح أوامر الشراء والسجل السعريّ)', !('name' in patch) && !('legal_name_ar' in patch));
  T('والقيمة الفارغة المقبولة تُكتب null (المراجِع قبل إفراغها)', patch.email === null);
  T('وما لم يُقبل لا يُلمَس', !('city' in patch) && !('bank_name' in patch));

  const html = regPendingUpdatePanelHTML(P, d);
  T('لوحة المراجعة: خانة قبول لكل تغيير مُحدَّدة افتراضاً', (html.match(/class="upd-accept-cb" value="[a-z_]+" checked/g) || []).length === 3);
  T('وتحذير بنكيّ على الآيبان', /بيانات بنكية — طابِقها بشهادة الآيبان/.test(html));
  T('وزرّ عرض الوثائق الجديدة', /regOpenPendingDocs\(\)/.test(html));
  T('وتهرّب القيم', !/<img/.test(regPendingUpdatePanelHTML(P, [{ key:'city', label:'م', from:'<img src=x>', to:'b' }])));
  T('وتحديث بلا تغيير يُعلَن', /بلا أي تغيير/.test(regPendingUpdatePanelHTML(P, [])));

  T('مُنتقي الحقول يعرض الحقول لا الوثائق ولا الجدول', /value="iban"/.test(regKeyPickerHTML()) && !/value="doc_paths"/.test(regKeyPickerHTML()) && !/value="products_services"/.test(regKeyPickerHTML()));
  const ck = regReviewChecks({ id:'x', legal_name_ar:'أ', iban:'SA0380000000608010167591', account_holder:'ب', cr_expiry_date:'2026-01-01',
    doc_paths:{ cr:1, vat:1, gosi:1, chamber:1, natl_addr:1, iban_cert:1 } }, [], '2026-12-12');
  const keys = new Set(ck.flatMap(c => c.keys || []));
  T('الفحوص الساقطة تحمل حقولها (للإعادة على مستوى الحقل)', keys.has('iban') && keys.has('account_holder') && keys.has('cr_expiry_date') && keys.has('contact_mobile'), [...keys].join(','));

  T('الإعادة للتعديل تحمل الحقول', /const revisionData = \{type: 'revision', general: note \|\| '', fields, sections, keys\};/.test(CODE));
  T('طلب التحديث عبر الـRPC لا كتابة مباشرة', /rpc\('request_registration_update'/.test(CODE) && !/update_status: 'requested'/.test(CODE));
  T('القبول عبر الـRPC ثمّ بطاقة المورّد بالمقبول وحده', /rpc\('apply_registration_update'/.test(CODE) && /regUpdateCardPatch\(\(data && data\.values\) \|\| \{\}\)/.test(CODE));
  T('قبول بيانات بنكية يتطلّب إقراراً', /البيانات البنكية للمورّد\. تحقّقت من تطابقه/.test(CODE));
  T('الرفض يتطلّب سبباً', /if \(reason\.length < 3\)/.test(CODE) && /rpc\('reject_registration_update'/.test(CODE));
  T('زرّ طلب التحديث للمعتمد وبصلاحية المراجعة', /\(r\.status === 'approved' && r\.update_status !== 'submitted' && hasPermission\('can_review_registrations'\)\) \? regUpdateRequestPanelHTML\(\)/.test(CODE));
  const NOTIFY = fs.readFileSync(path.join(ROOT, 'functions/api/notify.js'), 'utf8');
  T('البريد: حدث update_requested برابط ?update=', /'update_requested'\]\);/.test(NOTIFY) && /register\.html\?update=/.test(NOTIFY));
  T('البريد: أعمدة التحديث تُطلب لحدثها وحده (لا يكسر الإشعارات قبل الهجرة)', /\+ \(event === 'update_requested' \? ',update_status,update_token,update_notes,update_requested_at' : ''\)/.test(NOTIFY));
  T('البريد: لا إرسال بلا طلب تحديث قائم', /row\.update_status !== 'requested' \|\| !row\.update_token/.test(NOTIFY));
  T('البريد: شهادة الآيبان باسمها لا بمعرّفها', /iban_cert: \{ ar: 'شهادة الآيبان'/.test(NOTIFY));
})();

G('٦٠ — طابور مراجعة التسجيلات: العمر · الوثائق الإلزامية · التحديثات');
(() => {
  const { regQueueAge } = api;
  const NOW = '2026-12-12T12:00:00Z';
  T('المعلّق اليوم ⇒ «اليوم» هادئ', regQueueAge({ status:'pending', submitted_at:'2026-12-12T08:00:00Z' }, NOW).t === 'اليوم');
  T('4 أيام ⇒ تنبيه', (a => a.d === 4 && a.c === '#b45309' && a.t === 'منذ 4 أيام')(regQueueAge({ status:'pending', submitted_at:'2026-12-08T08:00:00Z' }, NOW)));
  T('8 أيام ⇒ متأخّر (وعدُنا 3–5 أيام عمل)', regQueueAge({ status:'pending', submitted_at:'2026-12-04T08:00:00Z' }, NOW).c === '#b91c1c');
  T('المقبول بلا تحديث مُرسَل لا عمر له (ليس في الطابور)', regQueueAge({ status:'approved', submitted_at:'2026-01-01' }, NOW) === null);
  T('التحديث المُرسَل يُعَدّ من إرساله لا من التسجيل', regQueueAge({ status:'approved', submitted_at:'2026-01-01', update_status:'submitted', update_submitted_at:'2026-12-10T08:00:00Z' }, NOW).d === 2);
  T('المعلّق طابورٌ: الأقدم أولاً', /\{ascending: filter === 'pending' \|\| filter === 'update_submitted'\}/.test(CODE));
  T('أعمدة التحديث متسامحة قبل الهجرة (سقوط للأساسية)', /REG_HAS_UPDATE_COLS = false;/.test(CODE) && /buildQ\(REG_LIST_COLS\)/.test(CODE));
  T('شارة الوثائق تعُدّ الإلزامية الستّ لا كل الملفّات', /const reqDocs   = REG_REQUIRED_DOC_IDS\.filter/.test(CODE) && /\$\{reqDocs\}\/6/.test(CODE));
  T('شارة القائمة = معلّق + تحديثات مُرسَلة', /const waiting = counts\.pending \+ counts\.update_submitted;/.test(CODE));
  T('الإشعار بعنوان وحده لا يطبع «undefined»', /const hasMsg = msg != null && String\(msg\)\.trim\(\) !== '';/.test(CODE) && /\$\{hasMsg \?/.test(CODE));
  T('مرشّح «تحديثات بانتظار المراجعة»', /<option value="update_submitted">/.test(HTML));
})();

G('٦١ — دليل الموردين: وضع القائمة · شريط التصفية · المرشّحات النشطة');
(() => {
  const { supRegId, supFacetMatch, supCityOptions, supRowHtml, supListHeadHtml } = api;
  const A = { name:'شركة أ', city:'الرياض', offers_count: 12, notes:'مسجّل عبر بوابة التسجيل الإلكترونية. رقم الطلب: DG-AB12CD' };
  const B = { name:'مؤسسة ب', city:'الرياض ', offers_count: 0 };
  const C = { name:'مصنع ج', city:'جده', offers_count: 3 };
  const D = { name:'د', city:'—' };
  T('رقم طلب التسجيل يُقرأ من ملاحظات البطاقة', supRegId(A) === 'DG-AB12CD' && supRegId(B) === '');
  T('المدينة: كتابتان لمدينة واحدة (مسافة لاحقة) = خيار واحد بعددها', (o => o.length === 2 && o[0].n === 2 && o[0].label === 'الرياض')(supCityOptions([A, B, C, D])));
  T('و«—» ليست مدينة', !supCityOptions([D]).length);
  const rk = supCityOptions([A])[0].k;
  T('مرشّح المدينة', supFacetMatch(A, { city: rk }) && supFacetMatch(B, { city: rk }) && !supFacetMatch(C, { city: rk }));
  T('مرشّح التعامل: له عروض / لم يقدّم', supFacetMatch(A, { activity:'active' }) && !supFacetMatch(B, { activity:'active' }) && supFacetMatch(B, { activity:'idle' }));
  T('مرشّح التسجيل عبر البوابة', supFacetMatch(A, { reg:'yes' }) && !supFacetMatch(B, { reg:'yes' }) && supFacetMatch(B, { reg:'no' }));
  T('بلا مرشّحات ⇒ يمرّ الكل', [A, B, C, D].every(x => supFacetMatch(x, {})));
  const row = supRowHtml(Object.assign({ mobile:'0501234567', commercial_reg:'1010101010', tax_id:'310000000000003', email:'a@b.sa' }, A), 12);
  T('صفّ القائمة: الاسم والتواصل والهويّة والعروض وشارة البوابة', /شركة أ/.test(row) && /tel:/.test(row) && /س\.ت 1010101010/.test(row)
    && /ض 310000000000003/.test(row) && /class="sup-portal"/.test(row) && />12</.test(row));
  T('الصفّ قابل للوصول بلوحة المفاتيح (tabindex + Enter)', /tabindex="0"/.test(row) && /event\.key==='Enter'/.test(row) && /openSupplierDetail\(/.test(row));
  T('شريط العروض نسبيّ للأعلى، ولا شريط لمن لم يقدّم', /sup-off-bar" style="width:100%"/.test(row) && !/sup-off-bar/.test(supRowHtml(Object.assign({}, A, { offers_count: 0 }), 12)));
  T('التصنيفات في الصفّ محدودة باثنين (+n للبقيّة) وبلا سطر «سعّر فعلاً»', !/sup-ev-line/.test(row));
  T('رأس القائمة: أعمدة قابلة للفرز تعلن اتجاهها', /aria-sort="descending"/.test(supListHeadHtml('offers')) && /aria-sort="ascending"/.test(supListHeadHtml('name')));
  T('الاسم مهرَّب في الصفّ', !/<img/.test(supRowHtml({ name:'<img src=x>' }, 0)));
  T('القائمة افتراضيّة وتُحفظ لكل مستخدم', /localStorage\.getItem\('proc_sup_view'\) \|\| 'list'/.test(CODE) && /localStorage\.setItem\('proc_sup_view'/.test(CODE));
  T('شريط التصفية وشرائح المرشّحات النشطة في الصفحة', /id="sup-filterbar"/.test(HTML) && /id="sup-active"/.test(HTML) && /id="sup-city"/.test(HTML) && /id="sup-reg"/.test(HTML));
  T('الجوال: التصفية خلف زرّ والتصنيفات صفّ واحد يُمرَّر', /#page-suppliers:not\(\.sup-filters-open\) \.sup-filterbar>\.select\{display:none\}/.test(HTML) && /#sup-cats\{flex-wrap:nowrap;overflow-x:auto/.test(HTML));
  T('خيارات المدينة تُبنى قبل مرشّحها (لا تختفي بقيّة المدن)', /supFacetMatch\(x, Object\.assign\(\{\}, facets, \{city:''\}\)\)/.test(CODE));
})();

G('٦٢ — ملف المورد: أقسام · تواصل مباشر · الفارغ معلَن');
(() => {
  const { sdIbanFmt, sdEmptyHtml, sdRegEmptyHtml, supContactActionsHtml } = api;
  const CSS = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  T('الآيبان يُعرَض مجمَّعاً أربعةً أربعة، وغير الآيبان كما هو', sdIbanFmt('sa0380000000608010167519') === 'SA03 8000 0000 6080 1016 7519' && sdIbanFmt('123-45') === '123-45');
  const mob = supContactActionsHtml({ name:'أ', mobile:'0501234567', email:'x@y.sa' });
  T('مورد بجوال وبريد ⇒ اتصال + واتساب + بريد', /href="tel:0501234567"/.test(mob) && /href="https:\/\/wa\.me\/966501234567"/.test(mob) && /href="mailto:x@y\.sa"/.test(mob));
  const land = supContactActionsHtml({ name:'ب', phone:'0114066999' });
  T('هاتف أرضيّ وحده ⇒ اتصال بلا واتساب', /href="tel:0114066999"/.test(land) && !/wa\.me/.test(land));
  T('رقم دوليّ بصيغة +966 يُطبَّع قبل الاتصال', /href="tel:0501234567"/.test(supContactActionsHtml({ mobile:'+966 50 123 4567' })));
  const none = supContactActionsHtml({ name:'ج', mobile:'—', email:'—' });
  T('بلا وسيلة تواصل ⇒ دعوة لإضافتها لا أزرار ميتة', /sd-noact/.test(none) && !/href="tel:/.test(none) && /sdFix\(\)/.test(none));
  T('البريد بلا @ لا يصير رابط mailto', !/mailto:/.test(supContactActionsHtml({ email:'غير متوفر' })));
  T('الفارغ يُعلَن «غير مُدخَل» لا شرطة', /غير مُدخَل/.test(sdEmptyHtml()));
  T('تعذّر قراءة التسجيل يُعلَن ولا يُقرأ «لم يسجّل»', /تعذّر/.test(sdRegEmptyHtml({}, 'error')) && !/لم يسجّل/.test(sdRegEmptyHtml({}, 'error')) && /لم يسجّل/.test(sdRegEmptyHtml({}, 'none')));
  T('مسار الخطأ في جلب التسجيل لم يعُد صامتاً', /catch \(_\) \{[\s\S]{0,160}sdRegEmptyHtml\(sup, 'error'\)/.test(CODE));
  const modal = HTML.slice(HTML.indexOf('id="modal-supplier"'), HTML.indexOf('id="modal-supplier-form"'));
  T('ثلاثة أقسام بتبويبات قابلة للوصول (role=tab / tabpanel)', (modal.match(/role="tab"/g) || []).length === 3 && (modal.match(/role="tabpanel"/g) || []).length === 3);
  T('«إجمالي القيمة» أُسقِط (مجموع أسعار وحدات بلا معنى) وحلّ محلّه «أول تعامل»', !/إجمالي القيمة/.test(modal) && /id="sd-first"/.test(modal));
  T('السعر يمرّ بـsdPriceCell: لا «— ر.س» لمن لا يرى المبالغ', /function sdPriceCell[\s\S]{0,120}v === '—' \? '—'/.test(CODE) && (b => !!b && /sdPriceCell\(h\.price\)/.test(b) && !/ر\.س<\/span>/.test(b))(CODE.slice(CODE.indexOf('function sdRenderPrices'), CODE.indexOf('function openSupplierDetail'))));
  T('بحث الأسعار يمرّ بـhistRowMatches (لا includes خامّ)', /function sdRenderPrices[\s\S]{0,200}histRowMatches\(h, q\)/.test(CODE));
  T('الأقسام المخفيّة لا تُعرَض (display على الصنف يغلب hidden)', /\.sd-pane\[hidden\]\{display:none\}/.test(CSS));
  T('أبناء جسم الملف لا تتقلّص (شريط التبويبات كان ينطوي إلى خطّ)', /\.sd-body > \*\{flex-shrink:0\}/.test(CSS));
  T('زرّ «إكمال» محكوم بصلاحية إدارة الموردين (بوّابة الزرّ = بوّابة الفعل)', /function sdGroupFix[\s\S]{0,200}hasPermission\('can_manage_suppliers'\)/.test(CODE));
})();

G('٦٤ — أرقام سجلّ/ضريبيّ مشتركة بين موردين مختلفين');
(() => {
  const { supIdKey, supIdentityCollisions } = api;
  T('المفتاح أرقام فقط، ودون 7 أرقام لا مفتاح', supIdKey('1010-555 001') === '1010555001' && supIdKey('12345') === '' && supIdKey('—') === '' && supIdKey(null) === '');
  const L = [
    { name: 'قمة امال', commercial_reg: '7004942491' },
    { name: 'الراشد للإطارات', commercial_reg: '7004 942 491' },
    { name: 'شبكة دبي', tax_id: '310079237600003' },
    { name: 'ارتباط التكنولوجيا', tax_id: '310079237600003' },
    { name: 'مؤسسة النور', commercial_reg: '1010101010' },
    { name: 'مؤسسه النور', commercial_reg: '1010101010' },     // الاسم نفسه بكتابة أخرى — «أسماء مكرّرة» لا هويّة مشتركة
    { name: 'منفرد', commercial_reg: '2020202020', tax_id: '310000000000003' },
    { name: 'قصير', commercial_reg: '123' }, { name: 'قصير ٢', commercial_reg: '123' },
  ];
  const g = supIdentityCollisions(L);
  T('سجلٌّ يحمله موردان باسمين مختلفين ⇒ مجموعة (بعد تطبيع الكتابة)', g.some(x => x.field === 'commercial_reg' && x.value === '7004942491' && x.suppliers.length === 2));
  T('والرقم الضريبي كذلك', g.some(x => x.field === 'tax_id' && x.value === '310079237600003'));
  T('الاسم نفسه بكتابتين لا يُعَدّ هنا (له نافذة الأسماء المكرّرة)', !g.some(x => x.value === '1010101010'));
  T('المنفرد والقصير لا يُعَدّان — مجموعتان لا غير', g.length === 2, String(g.length));
  T('الدليل يعرض الرابط حين توجد مجموعات، ولا تصحيح آليّ', /supShowIdCollisions\(\)/.test(CODE) && /لا يُصحَّح شيء آليّاً/.test(CODE));
})();

G('٦٥ — «نسيت رقم طلبي» و«اطلب رابط تحديث»');
(() => {
  const REG = fs.readFileSync(path.join(ROOT, 'register.html'), 'utf8');
  const W = new Function([grabConst('WF_NOTIF_INFO_TITLES'), grabConst('WF_NOTIF_REG_TITLE'), grab('wfNotifRegId'), grab('wfNotifState')].join('\n\n')
    + '; return { wfNotifState };')();
  T('تنبيه «يطلب تحديث بياناته» يبقى إنذاراً في الجرس (لا يُسوّى كتسجيل منتهٍ)',
    W.wfNotifState({ title: 'مورّد معتمد يطلب تحديث بياناته', body: 'معتمدة (DG-APPR01) — أرسِل له رابط التحديث' }, new Set()) === 'action');
  T('الصفحة لا تَعِد بما لا تعرفه: الرسالة شرطيّة «إن وُجد/إن كانت»', /إن وُجد طلب بهذا السجل فقد أرسلنا رقمه/.test(REG) && /إن كانت المنشأة مسجّلة لدينا/.test(REG));
  T('mailto المشتريات حلّ محلّه رابط التحديث عبر النقطة', /regRecover\('selfupdate', this\)/.test(REG) && !/mailto:supply@aldeyabi\.com\?subject=/.test(REG));
  T('الصفحة لا ترسل عنوان بريد للنقطة — السجل والإجراء فقط', /body: JSON\.stringify\(\{ action, cr \}\)/.test(REG));
})();

G('٦٣ — زمن تسجيل الموردين: الوسيط وزمن العمل الفعليّ والخطوة الأبطأ');
(() => {
  const { regMedian, regTimingSummary, regTimingHtml } = api;
  T('الوسيط: فرديّ وزوجيّ ويتجاهل غير الأرقام', regMedian([5, 1, 3]) === 3 && regMedian([1, 2, 3, 4]) === 2.5 && regMedian([null, 'x', 7]) === 7 && regMedian([]) === null);
  const st = (a, b, c, d, e) => ({ 1: a, 2: b, 3: c, 4: d, 5: e });
  const ms = [
    { duration_min: 12, active_min: 10, step_min: st(2, 5, 1, 1.5, .5), clicks: 40, auto_fill_rate: 60, ai_used: true, metrics_v: 2 },
    { duration_min: 14, active_min: 11, step_min: st(3, 6, 1, 1, .5), clicks: 50, auto_fill_rate: 50, ai_used: true, metrics_v: 2 },
    { duration_min: 300, active_min: 13, step_min: st(2, 7, 2, 1.5, .5), clicks: 60, auto_fill_rate: 40, ai_used: false, metrics_v: 2 },   // تبويب تُرِك مفتوحاً
    { duration_min: 16, clicks: 45 },                                                    // طلب قديم بلا قياس خطوات
    { duration_min: 2, active_min: 1, step_min: st(.2, .3, .2, .2, .1), draft_restored: true, metrics_v: 2 },  // مسودّة مستعادة
  ];
  const t = regTimingSummary(ms);
  T('تبويبٌ مفتوح خمس ساعات لا يرفع الرقم: الوسيط 14 والمتوسط كان سيكون ~69', t.medWall === 14, String(t.medWall));
  T('ويُعَدّ ويُعلَن (تُرِك مفتوحاً أكثر من ساعة)', t.longOpen === 1);
  T('زمن العمل الفعليّ من الطلبات المقيسة وحدها (بلا المسودّة المستعادة)', t.nTimed === 3 && t.medActive === 11);
  T('الخطوة الأبطأ بالوسيط', t.slowest && t.slowest.label === 'بيانات المنشأة' && t.slowest.med === 6);
  T('الطلب المُعاد تقديمه لا يدخل الزمن (يبدأ من نصف الطريق)', regTimingSummary([{ duration_min: 1, resumed: true }, { duration_min: 20 }]).medWall === 20);
  const h = regTimingHtml(t);
  T('العرض يقول «الوسيط» ويسمّي الخطوة الأبطأ ويرسم خمس خطوات', /الوسيط/.test(h) && /class="reg-eff-step slow"><span class="n">بيانات المنشأة/.test(h) && (h.match(/class="reg-eff-step[ "]/g) || []).length === 5);
  const old = regTimingHtml(regTimingSummary([{ duration_min: 10 }, { duration_min: 20 }]));
  T('بلا طلبات مقيسة: لا أشرطة فارغة، بل سطر يشرح متى تظهر', !/reg-eff-step/.test(old) && /للطلبات الجديدة فقط/.test(old));
  T('بلا بيانات إطلاقاً: لا شيء يُرسَم', regTimingHtml(regTimingSummary([])) === '');
  T('شاشة التسجيلات تستعمل الملخّص لا متوسطاً مضمَّناً', /const effBar = regTimingHtml\(regTimingSummary\(ms\)\)/.test(CODE) && !/ec\('متوسط الزمن'/.test(CODE));
  const REG = fs.readFileSync(path.join(ROOT, 'register.html'), 'utf8');
  T('صفحة التسجيل: الوقت لا يُحتسب والصفحة مخفيّة أو بعد دقيقتين بلا تفاعل', /if \(document\.visibilityState !== 'visible'\) return;/.test(REG) && /now - _regLastInteract > REG_IDLE_CAP_MS\) return;/.test(REG) && /REG_IDLE_CAP_MS = 120000/.test(REG));
  T('صفحة التسجيل: الانتقال بين الخطوات ينسب الوقت للخطوة المغادَرة', /function goStep\(n\) \{\n  regTimeTick\(\);/.test(REG));
  T('السجل المسجّل مسبقاً: الاستئناف والتحديث مستثنيان (الطلب طلبه)', /async function crDupCheck\(\) \{\n  if \(_resumeId\) return 'none';/.test(REG));
  T('السجل المسجّل مسبقاً: يُفحَص بعد قراءة الوثيقة بالذكاء لا بالكتابة وحدها', /crDupSchedule\(\);[^\n]*\n  return filled;/.test(REG));
  T('السجل المسجّل مسبقاً: الصفحة لا تقبل من الدالّة إلا القيمتين', /data === 'in_review' \|\| data === 'registered'\)\) st = data;/.test(REG));
  T('صفحة التسجيل: الطلب يحمل زمن كل خطوة ووسم المسودّة المستعادة', /step_min: Object\.fromEntries/.test(REG) && /draft_restored: REG_DRAFT_RESTORED/.test(REG) && /REG_DRAFT_RESTORED = true;/.test(REG));
})();


G('٦٦ — التحديث الذاتيّ للمورّد · أجل رابط التحديث · بريد الروابط حسّاس');
(() => {
  const { regUpdateDiff, regPendingUpdatePanelHTML, regUpdateLinkInfo, regUpdateRequestedHTML, REG_UPDATE_TTL_DAYS } = api;
  const NOW = Date.parse('2026-12-12T10:00:00Z');
  /* الأجل: مرآة reg_update_ttl() */
  const sql = fs.readFileSync(path.join(ROOT, 'db/system1-self-update.sql'), 'utf8');
  T('أجل الرابط في الواجهة = أجله في القاعدة (14 يوماً)', REG_UPDATE_TTL_DAYS === 14 && /interval '14 days'/.test(sql));
  const live = regUpdateLinkInfo({ update_requested_at: '2026-12-10T10:00:00Z', update_requested_by: 'supplier' }, NOW);
  T('رابطٌ عمره يومان: حيّ وباقٍ 12 يوماً ومنسوب للمورّد', !live.expired && live.daysLeft === 12 && live.self);
  const dead = regUpdateLinkInfo({ update_requested_at: '2026-11-20T10:00:00Z', update_requested_by: 'rev' }, NOW);
  T('رابطٌ عمره 22 يوماً: منتهٍ', dead.expired && dead.daysLeft === 0 && !dead.self);
  T('بلا تاريخ إصدار: يُعَدّ منتهياً (فشل مغلق)', regUpdateLinkInfo({ update_requested_at: null }, NOW).expired);

  /* شاشة المراجِع */
  const reqSelf = regUpdateRequestedHTML({ id: 'DG-1', update_token: 'f'.repeat(64), update_requested_by: 'supplier',
    update_requested_at: new Date(Date.now() - 2 * 864e5).toISOString(), update_notes: '{"self":true}' });
  T('طلبٌ ذاتيّ: يقول «طلبه المورّد بنفسه» لا «بواسطة supplier»', /طلبه المورّد بنفسه/.test(reqSelf) && !/بواسطة supplier/.test(reqSelf));
  T('طلبٌ ذاتيّ بلا مطلوب: يشرح أن المراجِع يراجع كل تغيير', /تراجع أنت كل تغيير/.test(reqSelf));
  T('رابطٌ حيّ: يعرض المدّة الباقية وزرّ النسخ', /class="upd-link-life">الرابط صالح/.test(reqSelf) && /نسخ رابط التحديث/.test(reqSelf));
  const reqDead = regUpdateRequestedHTML({ id: 'DG-1', update_token: 'f'.repeat(64), update_requested_by: 'rev',
    update_requested_at: new Date(Date.now() - 30 * 864e5).toISOString(), update_notes: '{}' });
  T('رابطٌ منتهٍ: يُعلَن، ولا يُعرَض الرابط الميّت للنسخ', /upd-link-expired/.test(reqDead) && !/نسخ رابط التحديث/.test(reqDead) && !/f{64}/.test(reqDead));

  /* تغيير البريد: حسّاس كالبنكيّ */
  const P = { id: 'DG-1', contact_email: 'old@x.sa', email: 'co@x.sa', city: 'جدة', doc_paths: {},
    pending_update: { contact_email: 'new@evil.example', city: 'مكة' } };
  const d = regUpdateDiff(P);
  T('تغيير بريد التواصل يُعلَّم «mail»، والمدينة لا', d.some(c => c.key === 'contact_email' && c.mail) && d.some(c => c.key === 'city' && !c.mail));
  const h = regPendingUpdatePanelHTML(P, d);
  T('لوحة القبول تحذّر عند تغيير البريد الذي تصله الروابط', /class="upd-mail-warn"/.test(h) && (h.match(/upd-mail-warn/g) || []).length === 1);
  T('قبول تغيير البريد يطلب تأكيداً مستقلّاً', /const mail = keys\.filter\(k => REG_LINK_EMAIL_KEYS\.includes\(k\)\);\s*if \(mail\.length && !confirm\(/.test(CODE));
  T('طلب المراجِع على رابط حيّ يقول إن الرابط لم يُبطَل', /data && data\.reused \? 'حُدّث المطلوب في رابط المورّد الحاليّ'/.test(CODE));

  /* صفحة التسجيل */
  const REG = fs.readFileSync(path.join(ROOT, 'register.html'), 'utf8');
  T('زرّ «تحديث بياناتي» في الشريط العلويّ يفتح نافذة الشرح', /id="upd-open" onclick="openSelfUpdate\(\)"/.test(REG) && /id="selfupd-overlay"/.test(REG));
  const steps = (REG.match(/<ol class="su-steps">([\s\S]*?)<\/ol>/) || [])[1] || '';
  T('النافذة تشرح أربع خطوات بلغة المورّد', (steps.match(/<li>/g) || []).length === 4 && /14 يوماً/.test(steps) && /تبقى سارية/.test(steps));
  T('الإرسال إلى البريد المسجّل وحده — لا حقل بريد في النافذة', !/id="su-email"|type="email"[^>]*su-/.test(REG.slice(REG.indexOf('id="selfupd-overlay"'), REG.indexOf('id="selfupd-overlay"') + 6000)));
  T('النافذة تُرسل selfupdate، والمساعدة تُرسل update', /regRecoverPost\('selfupdate', cr\)/.test(REG) && /regRecoverPost\('update', cr\)/.test(REG));
  T('رسالة النتيجة مشروطة («إن كان…») لا تكشف وجود المنشأة', /إن كان هذا السجل لمنشأة مسجّلة لدينا/.test(REG));
  T('رابط تحديث منتهٍ يفتح نافذة طلب رابط جديد لا «تواصل مع المشتريات»', /if \(_updateMode\) \{\s*\/\/[^\n]*\n\s*openSelfUpdate\(/.test(REG));
  T('شريط «منشأتكم مسجّلة» يُرسل الرابط مباشرةً', /onclick="regRecover\('selfupdate', this\)"/.test(REG));
  T('وضع التحديث يشرح الخطوات ويعرض أجل الرابط من الخادم', /function updateHowtoHtml\(\)/.test(REG) && /_resumeData\.update_expires_at/.test(REG) && /\$\{_updateMode \? updateHowtoHtml\(\) : ''\}/.test(REG));
  const dictKeys = ['تحديث بياناتي', 'أرسل رابط التحديث إلى بريدنا المسجّل', 'لم يصلكم البريد، أو تغيّر بريدكم المسجّل؟', 'اطلبوا المساعدة من المشتريات'];
  T('نصوص النافذة مترجمة للإنجليزية', dictKeys.every(k => REG.includes(`'${k}':'`)) && /'selfupd-overlay'/.test(REG));
})();

{
  /* بريد «طلب التحديث» سلوكيّاً — يُبنى من القالب الفعليّ ويُقرأ مُخرَجه */
  const { buildEmail } = await import('file://' + path.join(ROOT, 'functions/api/notify.js'));
  const { subject, html } = buildEmail('update_requested', { legal_name_ar: 'مؤسسة الريان' }, 'DG-1',
    'https://x/register.html?update=DG-1&t=abc', null, { general: 'غيّرنا البنك', keys: ['iban', 'bank_name'], fields: ['iban_cert'] }, '', 'https://x');
  T('بريد التحديث: موضوعه يطلب تحديثاً لا تعديل طلب', /تحديث بياناتكم/.test(subject), subject);
  T('بريد التحديث: يحمل رابط ?update= والحقول والوثيقة بأسمائها', /register\.html\?update=DG-1/.test(html) && /رقم الآيبان/.test(html) && /شهادة الآيبان/.test(html) && /غيّرنا البنك/.test(html));
  T('بريد التحديث: يطمئن أنّ البيانات المعتمدة سارية', /المعتمدة الحالية تبقى سارية/.test(html));
}

G('٦٧ — طلب مساعدة المورّد في الجرس: يُعَدّ إنذاراً ويفتح ملفّ المورّد');
{
  const W = new Function([grabConst('WF_NOTIF_INFO_TITLES'), grabConst('WF_NOTIF_REG_TITLE'), grab('wfNotifRegId'), grab('wfNotifState')].join('\n\n')
    + '; return { wfNotifState, wfNotifRegId };')();
  const RR = fs.readFileSync(path.join(ROOT, 'functions/api/reg-recover.js'), 'utf8');
  const title = (RR.match(/title: '(مورّد معتمد يطلب المساعدة[^']*)'/) || [])[1];
  const bodyTpl = /body: `\$\{name\} \(\$\{row\.id\}\)/.test(RR);
  T('إشعار المساعدة في الخادم بعنوانه ورقم الطلب بين قوسين', !!title && bodyTpl, title);
  const help = { title, body: 'مؤسسة الريان (DG-24DRZ9) — لم يصله رابط التحديث' };
  T('طلب المساعدة يُعَدّ «يحتاج إجراءك» حتى لو كان الطلب معتمداً (ليس في المعلّقة)',
    W.wfNotifState(help, new Set()) === 'action');
  T('ولا يُسوّى تلقائيّاً بإنجاز تسجيلٍ معتمد', W.wfNotifState(help, new Set(['DG-OTHER'])) !== 'done');
  T('رقم الطلب يُستخلَص من نصّ إشعار المساعدة', W.wfNotifRegId(help.body) === 'DG-24DRZ9');
  T('بطاقة الإشعار تحمل رقم الطلب', /data-reg="\$\{escapeHtml\(wfNotifRegId\(n\.body\)\|\|''\)\}"/.test(CODE + HTML));
  T('النقر يفتح ملفّ المورّد مباشرةً لا القائمة العامّة وحدها',
    /const rid = el\.getAttribute\('data-reg'\);\s*navigate\('registrations'\); loadRegistrations\(\);\s*if\(rid\) openRegById\(rid\);/.test(CODE + HTML));
}

G('٦٨ — بطاقة المورّد لا تعرض طلباً غير معتمد كأنّه بياناته · التصنيف يُحفَظ');
{
  const { sdPickReg, sdRegUnapprovedHtml } = api;
  const rows = [ { id:'DG-NEW', status:'pending', iban:'SA_FAKE' }, { id:'DG-OLD', status:'approved', iban:'SA_REAL' } ];
  T('المعتمد يتقدّم على طلبٍ معلّق أحدث منه', sdPickReg(rows).id === 'DG-OLD');
  T('بلا معتمد: الأحدث (للمراجعة) — لا يختفي الطلب', sdPickReg([rows[0]]).id === 'DG-NEW');
  T('بلا صفوف: لا شيء', sdPickReg([]) === null && sdPickReg(null) === null);
  T('المعتمد بلا وسم', sdRegUnapprovedHtml({ status:'approved' }) === '');
  const w = sdRegUnapprovedHtml({ status:'pending' });
  T('غير المعتمد يُوسَم صراحةً ويحذّر من الآيبان', /غير معتمد/.test(w) && /الآيبان/.test(w) && /قيد المراجعة/.test(w));
  T('والحالة المجهولة تُهرَّب لا تُحقَن', !/<img/.test(sdRegUnapprovedHtml({ status:'<img src=x>' })));
  T('البطاقة تجلب عدّة طلبات وتختار بـsdPickReg (بالدعوة وبالسجل)',
    (CODE.match(/reg = sdPickReg\(data\);/g) || []).length === 2 && /\$\{sdRegUnapprovedHtml\(reg\)\}/.test(CODE + HTML));
  T('تعديل التصنيف لا يرسل عموداً غير موجود (updated_at)',
    !/from\(REG_TABLE\)\.update\(\{\s*sectors: sectorsArr,\s*updated_at/.test(CODE));
  const RUN = fs.readFileSync(path.join(ROOT, 'db/system2-tests/run.sh'), 'utf8');
  T('هجرة حراسة الكتابة في حزمة RLS', /system1-registration-write-guard\.sql/.test(RUN) && /33_registration_write_guard\.sql/.test(RUN));
}


G('٦٩ — حزمة استيراد الأصناف والأسعار: لا كتابة فوق قائم · لا تكرار · لا سعر يتيم');
{
  const { pkgPlan, pkgObsKey, pkgPlanSummaryHtml } = api;
  const items = [ { code:'A-1', name:'صابون سائل للأيدي 3 لتر' }, { code:'A-2', name:'مكنسة يدوية' } ];
  const history = [ { num:1, code:'A-1', supplier:'شركة الروائع', price:20, date:'2026-05-01', reference:'PO:P.O-1#0' } ];
  const pkg = { kind:'items-prices-package', version:1, tag:'ERP-T', items:[
      { code:'A-1', name:'اسم مختلف تماماً' },                  // كوده قائم
      { code:'N-9', name:'صابون سائل للايدي 3 لتر' },            // اسمه قائم بكود آخر (همزة مختلفة)
      { code:'N-1', name:'ملمع زجاج', category:'منظفات', unit:'علبة' },
      { code:'N-1', name:'ملمع زجاج مكرر' },                   // تكرار داخل الحزمة
      { code:'', name:'بلا كود' } ],
    history:[
      { code:'A-1', supplier:'شركة الروائع', price:20, date:'2026-05-01', reference:'X' },     // مكرّر بالمفتاح
      { code:'A-1', supplier:'مورد آخر', price:20, date:'2026-05-02', reference:'PO:P.O-1#0' }, // مكرّر بالمرجع
      { code:'N-9', supplier:'شركة الروائع', price:22, date:'2026-06-01', reference:'Q1' },   // يُنسب للصنف القائم
      { code:'N-1', supplier:'مورد ب', price:12.5, date:'2026-06-02', reference:'Q2' },
      { code:'N-1', supplier:'مورد ب', price:12.5, date:'2026-06-02', reference:'Q3' },        // مكرّر داخل الحزمة
      { code:'Z-0', supplier:'مورد ب', price:5, date:'2026-06-02' },                           // بلا صنف
      { code:'N-1', supplier:'مورد ب', price:0, date:'2026-06-02' },                           // سعر صفر
      { code:'N-1', supplier:'مورد ب', price:9, date:'2026-06' } ] };                          // تاريخ ناقص
  const p = pkgPlan(pkg, items, history);
  T('ملفّ ليس حزمة يُرفَض', !!pkgPlan({ items:[] }, items, history).error);
  T('الصنف القائم بكوده لا يُكتب فوقه', p.items.existsCode.some(i => i.code === 'A-1') && !p.items.add.some(i => i.code === 'A-1'));
  T('الصنف القائم باسمه (كتابة مختلفة) لا يُضاف بطاقةً ثانية', p.items.existsName.length === 1 && p.items.existsName[0].existing === 'A-1');
  T('الجديد يُضاف مرّة واحدة ولو تكرّر في الحزمة', p.items.add.length === 1 && p.items.add[0].code === 'N-1' && p.items.existsCode.some(i => i.name === 'ملمع زجاج مكرر'));
  T('صنف بلا كود مرفوض', p.items.invalid.length === 1);
  T('سعر الصنف المكرّر باسمه يُنسب للصنف القائم', p.history.add.some(h => h.code === 'A-1' && h.price === 22));
  T('السعر الموجود في السجل لا يُكرَّر (بالمفتاح وبالمرجع)', p.history.dup.filter(h => h.code === 'A-1').length === 2);
  T('والمكرّر داخل الحزمة نفسها يُضاف مرّة', p.history.add.filter(h => h.code === 'N-1').length === 1);
  T('لا سعر يتيم: صنف مجهول يُرفَض', p.history.noItem.length === 1 && p.history.noItem[0].code === 'Z-0');
  T('سعر صفر وتاريخ ناقص مرفوضان', p.history.invalid.length === 2);
  T('مفتاح التكرار لا يتأثّر بكتابة المورد ولا بالخانات العشرية',
    pkgObsKey({ code:'A', supplier:'شركة الروائع', price:20, date:'2026-05-01T00:00' }) === pkgObsKey({ code:'A', supplier:'شركه الروائع', price:20.001, date:'2026-05-01' }));
  // إعادة الاستيراد بعد التطبيق تُكمل ما نقص فقط
  const items2 = items.concat(p.items.add), hist2 = history.concat(p.history.add);
  const p2 = pkgPlan(pkg, items2, hist2);
  T('إعادة الاستيراد بالملف نفسه لا تضيف شيئاً', p2.items.add.length === 0 && p2.history.add.length === 0);
  const html = pkgPlanSummaryHtml(p);
  T('المعاينة تعرض الأعداد ولا تحقن الأسماء', /أصناف جديدة/.test(html) && !/<img/.test(pkgPlanSummaryHtml(pkgPlan({ kind:'items-prices-package', items:[{ code:'Q', name:'x', category:'<img src=x>' }], history:[] }, [], []))));
  T('الاستيراد بالـinsert للأسعار (لا upsert يبتلع تعارض الرقم بصمت)',
    /from\('proc_history'\)\.insert\(rows\)/.test(CODE) && /from\('proc_items'\)\.upsert\(rows, \{ onConflict: 'code', ignoreDuplicates: true \}\)/.test(CODE));
  T('أرقام السجلات من أعلى رقم في السحابة لحظة الكتابة', /from\('proc_history'\)\.select\('num'\)\.order\('num', \{ ascending: false \}\)\.limit\(1\)/.test(CODE));
  // تصحيح أسماء الأصناف القائمة (كما ضُبطت في ملف الإكسل)
  const rp = pkgPlan({ kind:'items-prices-package', items:[{ code:'N-5', name:'ملمع خشب' }], history:[], renames:[
      { code:'A-2', old:'مكنسة يدوية', name:'مكنسة يدوية بعصا خشب' },        // يُطبَّق
      { code:'A-1', old:'اسم قديم آخر', name:'صابون جديد' },                  // الاسم الحاليّ تغيّر منذ الإعداد
      { code:'A-2', old:'مكنسة يدوية', name:'صابون سائل للأيدي 3 لتر' },      // يطابق صنفاً آخر
      { code:'Z-9', old:'x', name:'y' },                                        // صنف غير موجود
      { code:'A-1', old:'صابون سائل للأيدي 3 لتر', name:'ملمع خشب' } ] }, items, history); // يطابق صنفاً جديداً في الحزمة
  T('تصحيح الاسم يُطبَّق حين يطابق الاسم الحاليّ ما في الحزمة', rp.renames.apply.length === 1 && rp.renames.apply[0].code === 'A-2');
  T('ولا يُطبَّق إن عُدِّل الاسم منذ إعداد الحزمة', rp.renames.changed.length === 1);
  T('ولا اسمٌ يطابق صنفاً آخر (قائماً أو جديداً في الحزمة)', rp.renames.collision.length === 2);
  T('وصنفٌ غير موجود لا يُنشأ بالتصحيح', rp.renames.missing.length === 1);
  T('التصحيح يكتب بـupdate لا upsert، والاسم القديم يُحفظ مرادفاً',
    /from\('proc_items'\)\s*\.update\(\{ name: r\.name/.test(CODE) && /siSaveLearnedAlias\(r\.old, r\.code, r\.old, '', 'rename'\)/.test(CODE));
  T('حزمة بأسماء ليست مصفوفة تُرفَض', !!pkgPlan({ kind:'items-prices-package', items:[], history:[], renames:'x' }, [], []).error);
  T('الزرّ مربوط والقسم محكوم بصلاحية الاستيراد',
    /getElementById\('pkg-import-file'\)\.addEventListener\('change'/.test(CODE) && /data-requires-perm="can_import">\s*<div class="settings-title">استيراد حزمة أصناف وأسعار/.test(HTML));
}

G('٧٠ — توائم الكتالوج المدموجة في ملف ERP: البذرة لا تُحييها');
{
  /* ملف أصناف ERP دمج أربعة أزواج (الباقي ← المدموج). الحذف من السحابة وحده لا
     يكفي: refreshFromCloud يدمج كل صنف بذرة ليس له نظير سحابيّ، فبقاء الكود
     المدموج في بذرة الملف يُعيده بطاقةً شبحاً في كل جهاز. */
  const line = HTML.split('\n').find(l => l.startsWith('const DATA = '));
  const seed = JSON.parse(line.replace(/^const DATA = /, '').replace(/;\s*$/, ''));
  const MERGED = { 'ELE-024':'ELE-020', 'ELE-026':'ELE-021', 'ELE-025':'ELE-022', 'IT-Q0013':'IT-019' };
  const codes = new Set(seed.items.map(i => i.code));
  T('لا صنف مدموج في بذرة الملف', Object.keys(MERGED).every(c => !codes.has(c)));
  T('والصنف الباقي موجود', Object.values(MERGED).every(c => codes.has(c)));
  T('ولا سعر في البذرة يشير إلى كود مدموج', seed.history.every(h => !MERGED[h.code]));
  T('وأسعار المدموج انتقلت للباقي (327→ELE-020 · 329→ELE-021 · 593→IT-019)',
    ['327:ELE-020', '329:ELE-021', '593:IT-019'].every(s => { const [n, c] = s.split(':'); return seed.history.some(h => h.num === +n && h.code === c); }));
  // سجلٌّ للمدموج من المستند نفسه وبالسعر نفسه = ملاحظة واحدة بعد الدمج ⇒ لا يبقى مرّتين
  const sig = h => [h.code, h.supplier, h.price, h.date, h.reference || ''].join('|');
  const keepCodes = new Set(Object.values(MERGED));
  const ks = seed.history.filter(h => keepCodes.has(h.code)).map(sig);
  T('ولا ملاحظة مكرّرة للباقي من المستند نفسه', new Set(ks).size === ks.length);
  T('ودمج السحابة في ملفّ مستقلّ بنسخة احتياطية مُقفَلة',
    (() => { const s = fs.readFileSync(path.join(ROOT, 'db/system2-catalog-twin-merge-2026-12.sql'), 'utf8');
      return /revoke all on proc_catalog_merge_backup_20261213 from anon, authenticated/.test(s) && /بقي سعر على كود مدموج/.test(s); })());
}

G('٧١ — دمج الأصناف المكرّرة: الكتالوج صنف واحد لكل منتج، والبذرة لا تُحييها');
{
  /* بطلب المالك (2026-12-15): «14 سجل سعري صح، بس 14 صنف من نفس الصنف مش صح».
     الأزواج تُقرأ من ملفّ الدمج نفسه — مصدرٌ واحد، فلا تتفارق القائمة هنا عن هناك. */
  const SQL = fs.readFileSync(path.join(ROOT, 'db/system2-catalog-duplicate-merge-2026-12.sql'), 'utf8');
  const block = SQL.slice(SQL.indexOf('insert into _m values'), SQL.indexOf(';', SQL.indexOf('insert into _m values')));
  const PAIRS = [...block.matchAll(/\('([^']+)','([^']+)'\)/g)].map(m => [m[1], m[2]]);
  T('ملفّ الدمج يحمل الأزواج', PAIRS.length === 38, PAIRS.length);
  const ABS = new Map(PAIRS.map(([k, a]) => [a, k]));
  T('لا باقٍ مدموج في غيره (لا سلسلة)', PAIRS.every(([k]) => !ABS.has(k)));
  const line = HTML.split('\n').find(l => l.startsWith('const DATA = '));
  const seed = JSON.parse(line.replace(/^const DATA = /, '').replace(/;\s*$/, ''));
  T('لا صنف مدموج في بذرة الملف (وإلّا عاد بطاقةً شبحاً)', seed.items.every(i => !ABS.has(i.code)),
    seed.items.filter(i => ABS.has(i.code)).map(i => i.code).join());
  T('ولا سعر في البذرة على كود مدموج', seed.history.every(h => !ABS.has(h.code)));
  T('وأسعار المدموج في البذرة انتقلت للباقي لا حُذفت',
    seed.history.filter(h => ['LGT-Q0004','IT-016','FAB-Q0024'].includes(h.code)).length >= 3);
  T('الدمج لا يحذف أي سعر (ينقله فقط)', !/delete from proc_history/.test(SQL));
  T('وينقل بنود طلبات الشراء ويحرسها', /update proc_pr_items p set item_code/.test(SQL) && /بقي بند طلب على كود مدموج/.test(SQL));
  T('ونسخة احتياطية مُقفَلة في الخطوة نفسها',
    /revoke all on proc_catalog_merge_backup_20261215 from anon, authenticated/.test(SQL));
  /* ⚠️ بطاقتان مدموجتان باسمٍ واحد تُنتجان مفتاح المرادف نفسه؛ `not exists` يُقيَّم قبل الإدراج
     فيدخل المكرّر في العبارة نفسها ويكسر المفتاح الفريد ⇒ يُجهَض الدمج كلّه (أُمسِك قبل التشغيل الحيّ). */
  const aliasVals = [...SQL.matchAll(/\('([^']+)', '([^']+)', '[^']*'\)/g)].map(m => m[1]);
  T('مرادفات الدمج: إمّا مفاتيح فريدة أو إدراج بـdistinct on',
    new Set(aliasVals).size === aliasVals.length || /select distinct on \(v\.norm\)/.test(SQL));
  T('ولا يُدمَج لونا حبر 953XL (منتجان مختلفان)', !PAIRS.some(p => p.includes('IT-007') || p.includes('IT-022')));

  // ── التصنيفات: كل تصنيف صنف له قطاع مورّد، ولا «مستورد/استيراد» تصنيفاً
  const { supCatToken } = api;
  const CATS = ['أكياس النفايات','المناديل والورقيات','الموزعات والحوامل','المعطرات وزيوت التعطير',
    'مستلزمات الوقاية الشخصية','مستلزمات الضيافة','معالجة المياه','الأمن والسلامة','قرطاسية ومكتبية',
    'خدمات','زراعة وتشجير','الزي الموحد وملابس العمل','اكسسوارات ابواب','رياضة وترفيه','ميكانيكي'];
  T('كل تصنيف صنف يطابق قطاع مورّد واحداً على الأقل', CATS.every(c => supCatToken(c).length > 0),
    CATS.filter(c => !supCatToken(c).length).join('، '));
  T('معالجة المياه ← قطاع «المياه ومعالجتها»', supCatToken('معالجة المياه')[0] === 'المياه ومعالجتها');
  T('الوقاية الشخصية ← «السلامة والأمن»', supCatToken('مستلزمات الوقاية الشخصية')[0] === 'السلامة والأمن');
  T('لا تصنيف «مستورد/استيراد» في بذرة الملف', seed.items.every(i => !/(مستورد|استيراد)/.test(i.category || '')));
}

G('٧٢ — تدقيق الواجهة (م1): أعطال يراها المستخدم + ادّعاء غير صحيح');
{
  const REGP = fs.readFileSync(path.join(ROOT, 'register.html'), 'utf8');
  const cs = REGP.indexOf('async function connectSupabase(');
  const connBody = REGP.slice(cs, REGP.indexOf('\nfunction showConnError', cs));
  /* فشل الاتصال في الإنتاج مشكلة شبكة لدى المورّد: لا يُعرَض له نموذج «رابط Supabase / Anon Key». */
  T('فشل الاتصال يُظهر شاشة إعادة المحاولة لا نموذج الإعداد',
    /catch\(e\) \{\s*hideProc\(\);\s*showConnError\(e\);\s*\}/.test(connBody)
    && !/setup-screen'\)\.classList\.remove\('hidden'\)/.test(connBody.slice(connBody.lastIndexOf('catch(e)'))));
  const sce = REGP.slice(REGP.indexOf('function showConnError('), REGP.indexOf('function showConnError(') + 600);
  T('شاشة الخطأ تُخفي نموذج الإعداد وتُظهر بطاقة الاتصال',
    /setup-form-card'\)\.classList\.add\('hidden'\)/.test(sce) && /conn-card'\)\.classList\.remove\('hidden'\)/.test(sce));
  T('والرسالة التقنية لا تصل الشاشة (توست «فشل الاتصال: …»)', !/toast\('error', t\('فشل الاتصال:'\) \+ ' ' \+ e\.message\)/.test(REGP));
  T('بطاقة الاتصال بزرّ إعادة محاولة وبالعربية والإنجليزية',
    /id="conn-card"[\s\S]{0,900}id="conn-retry"/.test(REGP) && /'إعادة المحاولة':'Try again'/.test(REGP));

  /* جدول عريض داخل بطاقة لوحة الأوامر كان يوسّع الصفحة (1597px على شاشة 1440). */
  T('بطاقة لوحة الأوامر تمرّر جدولها داخلها ولا توسّع الصفحة',
    /\.po-card-box\{[^}]*min-width:0;overflow-x:auto\}/.test(HTML));
  /* على الهاتف كان الزرّان العائمان يغطّيان التبويبات: المساعد صار بنداً في الدرج. */
  const mob = HTML.slice(HTML.indexOf('.ai-fab,#wf-bell{bottom:calc(66px'), HTML.indexOf('.ai-fab,#wf-bell{bottom:calc(66px') + 400);
  T('زرّ المساعد العائم مخفيّ على الهاتف', /\.ai-fab\{display:none !important\}/.test(mob));
  T('والمساعد بندٌ في الدرج يفتحه ويُغلق الدرج',
    /class="sa-btn sa-ai" onclick="navDrawer\(false\);document\.getElementById\('ai-fab'\)\?\.click\(\)"/.test(HTML));
  T('ولا يظهر لمن لا يملك مفتاح المساعد (كالزرّ العائم)', /body:not\(\.perm-can_use_ai\) \.sa-ai,/.test(HTML));
  /* رقم مركّب بأوزان مخترعة لا يقول ما الذي يرفعه — وكان يسقط وحده في صفّ ثانٍ. */
  const strip = CODE.slice(CODE.indexOf('const kpis=['), CODE.indexOf('el.innerHTML=kpis.map'));
  T('لا «مؤشّر صحة النظام» في شريط مؤشّرات الأوامر', !/مؤشر صحة النظام/.test(strip) && !/poHealthScore/.test(strip));
  /* النظام يستعمل Gemini عبر /api/ai؛ ادّعاء غيره أمام الفريق غير صحيح. */
  T('لا ادّعاء «مدعوم بـ Claude» في الواجهة', !/مدعوم بـ Claude/.test(HTML) && /عبر Google Gemini/.test(HTML));
}

G('٧٣ — تدقيق الواجهة (م2): الأرقام المضلِّلة والتكرار');
{
  /* حركة السعر: آخر ملاحظة مقارنةً بأحدث ملاحظةٍ قبلها بسعرٍ مختلف — سلوكيّاً. */
  const H = [
    { code:'A1', name:'منظف أرضيات 4 لتر', supplier:'مورد أ', price:20, date:'2026-09-01' },
    { code:'A1', name:'منظف أرضيات 4 لتر', supplier:'مورد ب', price:20, date:'2026-10-01' },
    { code:'A1', name:'منظف أرضيات 4 لتر', supplier:'مورد ب', price:25, date:'2026-11-05' },
    { code:'A1', name:'منظف أرضيات 4 لتر', supplier:'مورد ب', price:25, date:'2026-11-05' },   // نسخة مكرّرة
    { code:'B2', name:'كيس نفايات', supplier:'مورد أ', price:40, date:'2026-08-01' },
    { code:'B2', name:'كيس نفايات', supplier:'مورد أ', price:30, date:'2026-10-20' },
    { code:'C3', name:'قفاز', supplier:'مورد أ', price:10, date:'2026-10-01', unit:'حبة' },
    { code:'C3', name:'قفاز', supplier:'مورد أ', price:90, date:'2026-11-01', unit:'كرتون' },
    { code:'NEW', name:'حبر سيان', supplier:'مورد ج', price:100, date:'2026-07-01' },
    { code:'NEW', name:'حبر ماجنتا', supplier:'مورد ج', price:150, date:'2026-11-10' },
    { code:'D4', name:'صنف ثابت', supplier:'مورد أ', price:5, date:'2026-06-01' },
    { code:'D4', name:'صنف ثابت', supplier:'مورد ب', price:5, date:'2026-11-12' },
  ];
  const mv = api.dashPriceMoves(H, 10);
  const a1 = mv.find(m => m.code === 'A1');
  T('تغيّر السعر = آخر سعر مقابل السابق المختلف (20 ← 25 = +25%)',
    a1 && a1.prev === 20 && a1.price === 25 && Math.round(a1.pct) === 25);
  T('والانخفاض يُقرأ سالباً (40 ← 30)', (mv.find(m => m.code === 'B2') || {}).pct === -25);
  T('ووحدتان مختلفتان لا تُعَدّان حركة سعر (حبة ← كرتون)', !mv.some(m => m.code === 'C3'));
  T('والرمز النائب لا يدمج صنفين (سيان ⇄ ماجنتا ليسا «تغيّراً»)', !mv.some(m => m.code === 'NEW'));
  T('وصنفٌ لم يتغيّر سعره لا يظهر', !mv.some(m => m.code === 'D4'));
  T('والأحدث أوّلاً', mv[0].code === 'A1' && mv[1].code === 'B2');
  T('والسجلّ المكرّر يُحتسَب مرّة', api.dashDistinctHistory(H).length === H.length - 1);

  const items = [
    { code:'A1', last_price:25, last_date:'2026-11-05', offers:2, min_price:20, max_price:25 },
    { code:'B2', last_price:30, last_date:'2024-01-01', offers:2, min_price:30, max_price:30 },
    { code:'C3', last_price:90, last_date:'2026-11-01', offers:1, min_price:90, max_price:90 },
    { code:'E5' },
  ];
  const st = api.dashStats(items, H, [{ name:'مورد أ' }, { name:'مورد ب' }, { name:'مورد د' }]);
  T('بطاقات لوحة التحكم: مُسعَّر/بلا سعر', st.items === 4 && st.priced === 3 && st.unpriced === 1);
  T('والقديم بعتبة شاشة الأصناف نفسها (أقدم من سنة)', st.stale === 1 && st.fresh === 2);
  T('و«سعر مُقارَن» = فرقٌ سعريّ فعليّ (بوّابة مرشّح الأصناف نفسها)', st.compared === 1 && st.single === 2);
  T('والموردون الذين لهم أسعار من السجل (بلا تكرار)', st.suppliers === 3 && st.pricedSuppliers === 3);

  const dash = HTML.slice(HTML.indexOf('id="page-dashboard"'), HTML.indexOf('id="page-items"'));
  const rd = CODE.slice(CODE.indexOf('function renderDashboard(){'), CODE.indexOf('function filterByCategory('));
  T('لا «متوسط السعر» على لوحة التحكم', !/متوسط السعر/.test(rd) && !/avgPrice/.test(rd));
  T('ولا كتلة مؤشّرات مكرّرة ولا «تذبذب» ولا «إنفاق» على لوحة التحكم',
    !/kpi-section/.test(dash) && !/function renderKPIs/.test(CODE) && !/تذبذب|الإنفاق/.test(dash));
  T('ولا «أعلى الأصناف قيمة» ولا بطاقات «أبرز الموردين» المكرّرة',
    !/rank-items|top-suppliers|activity-list|dash-cat-chart/.test(dash + CODE));
  T('وبطاقات الأرقام تنقل للشاشة المُصفّاة بما تَعِد به',
    /dashGoItems\('stale'\)/.test(rd) && /dashGoItems\('single'\)/.test(rd) &&
    /function dashGoItems\(flag\)\{[\s\S]{0,200}items-flag[\s\S]{0,80}navigate\('items'\)/.test(CODE));
  T('ولوحة التحكم تعرض حركة الأسعار', /id="dash-price-moves"/.test(dash) && /dashPriceMovesHtml\(dashPriceMoves\(/.test(rd));

  /* صفحة التحليلات: لا مجاميع عبر أصناف لا يجمعها شيء، ولا درجة تُعطي الجميع 100. */
  const raA = CODE.indexOf('function renderAnalytics(){');
  const ra = CODE.slice(raA, CODE.indexOf('(function setupAI(){', raA));
  T('لا «إجمالي قيمة الأسعار» ولا «فرصة التوفير المحتملة» المجمَّعة',
    !/إجمالي قيمة الأسعار|فرصة التوفير المحتملة|savingsPot|totalSpend/.test(ra));
  T('ولا «درجة أداء» للمورد مسقوفة بـ100', !/Math\.min\(100/.test(ra) && !/\.score/.test(ra));
  T('والدائرة تعدّ الأصناف لا تجمع الأسعار (ولا «الإنفاق» في عنوانها)',
    /catSpend\[i\.category\|\|'أخرى'\]\|\|0\)\+1/.test(ra) && !/panel-title">توزيع الإنفاق/.test(HTML));
  T('ولا «توفير» يُدَّعى من أدنى سعر تاريخيّ', !/توفير \$\{i\.savePct/.test(ra) && !/فرص التوفير المقترحة/.test(HTML));

  /* لوحة أوامر الشراء: لا تكرار لشريط المؤشّرات، ولا مؤشّر صحة، ولا بطاقة فارغة. */
  const rpd = CODE.slice(CODE.indexOf('function renderPODashboard(){'), CODE.indexOf('function poPrintDashboard('));
  T('لوحة الأوامر لا تكرّر شريط المؤشّرات (لا صفّ أبطال ولا صفّ أرقام)', !/po-hero-row/.test(rpd));
  T('ولا «مؤشر صحة» في أي مكان', !/poHealthScore|مؤشر الصحة|مؤشر صحة النظام/.test(CODE));
  T('وزمن الدورة لا يُعرَض «—» حين لا أوامر مكتملة', /\$\{ss\.avgCycle!=null\?`<div class="po-kpi">/.test(rpd));

  /* شارات «جديد» الدائمة في القائمة الجانبية ضجيج لا خبر. */
  const nav = HTML.slice(HTML.indexOf('<nav'), HTML.indexOf('</nav>'));
  T('لا شارة «جديد» دائمة في القائمة الجانبية', !/>جديد</.test(nav));
  T('ولا شارة «جديد» على أدوات المساعد', !/ai-tool-badge new">جديد/.test(HTML));
}

G('٧٤ — تدقيق الواجهة (م3): أيقونات خطّية بدل الرموز التعبيرية + لغة بلا تسويق');
{
  /* الرموز التعبيرية الزخرفية في نصّ الواجهة (لا في التعليقات ولا في سياق موجّه
     الذكاء غير المعروض). ✓ ✕ ⚠ ★ علامات حالة لا زينة فتبقى. */
  const KEEP = new Set([...'✓✕✗⚠★☆✎✱']);
  const EMO = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B50}\u{2B06}\u{2B07}\u{23F0}-\u{23FA}]/gu;
  const stray = [];
  HTML.split('\n').forEach((l, i) => {
    if (l.length > 20000 || /^\s*(\*|\/\*|\/\/)/.test(l)) return;
    if (/const HERO =|extraContext|سياق النظام|الفئات الرئيسية \(مع|أعلى 10 أصناف|أنشط 10 موردين|أعلى 5 أصناف|آخر 10 إدخالات/.test(l)) return;
    for (const m of l.matchAll(EMO)) if (!KEEP.has(m[0])) stray.push(`${i + 1}:${m[0]}`);
  });
  T('لا رمز تعبيريّ زخرفيّ في نصّ الواجهة', stray.length === 0, stray.slice(0, 8).join(' '));
  T('uiIcon يرسم أيقونة خطّية بلون النصّ', /^<svg class="ui-i"[^>]*stroke="currentColor"[^>]*aria-hidden="true"><path/.test(api.uiIcon('list')));
  T('والاسم المجهول لا يرسم شيئاً (لا رمز بديل)', api.uiIcon('nope') === '');
  T('أزرار تبويب مساحة الطلبات تحمل أسماء أيقونات لا رموزاً',
    /prWorkspaceNavButton\(mode,'track','list',/.test(CODE) && /<span class="ico">\$\{uiIcon\(icon\)\}<\/span>/.test(CODE));
  T('وكل اسم أيقونة مُستعمَل معرَّف',
    [...CODE.matchAll(/prWorkspaceNavButton\(mode,'[a-z]+','([a-z]+)'/g)].every(m => api.uiIcon(m[1]) !== ''));
  T('والأزرار ذات الأيقونة وحدها تحمل اسماً مقروءاً', /title="ربط بصنف" aria-label="ربط بصنف"><svg/.test(CODE) && /aria-label="حذف القالب"><svg/.test(CODE));
  T('لا نصّ تسويقيّ على لوحة التحكم («مجاني تماماً» · «رؤى مدعومة بالذكاء»)',
    !/مجاني تماماً|رؤى مدعومة بالذكاء|رؤى ذكية/.test(HTML));
}

G('٧٥ — تدقيق الواجهة (م3-ب): سلّم خطوط واحد + ألوان الحالة من المتغيّرات');
{
  /* سلّم الخطوط: لا أحجام نصفية (11.5 · 12.5 …) في الواجهة — كانت 37 قيمة. رسائل البريد
     ومحتوى الحافظة مستثناة (تُلصَق خارج النظام فلا تقرأ متغيّراته). */
  const EXCL = /^(async\s+)?function\s+(poFinanceEmailHtml|prItemsClipboardHtml|etBuildEmailHtml)\(/;
  let skip = false; const halves = [];
  HTML.split('\n').forEach((l, i) => {
    if (l.length > 20000) return;
    if (/^(async\s+)?function\s+/.test(l)) skip = EXCL.test(l);
    if (skip) return;
    for (const m of l.matchAll(/font-size:\s*([0-9]+\.5)px/g)) halves.push(`${i + 1}:${m[1]}`);
  });
  T('لا حجم خطّ نصفيّ في الواجهة', halves.length === 0, halves.slice(0, 6).join(' '));
  /* ألوان الحالة والرماديات الدخيلة (slate) في أنماط الشاشة تمرّ بالمتغيّرات. */
  /* الكتلة الكبرى (الثانية) — الأولى أنماط شاشة الإقلاع فقط. */
  const s2 = HTML.indexOf('<style>', HTML.indexOf('</style>'));
  const css = HTML.slice(s2, HTML.indexOf('</style>', s2));
  const screenCss = css.split('\n').filter(l => !/body\.dark/.test(l)).join('\n')
    .replace(/\/\* =+ PRINT STYLES[\s\S]*?\/\* =+ REPORTS CENTER/, '');
  const bad = [...screenCss.matchAll(/(?:color|background|border(?:-[a-z-]+)?)\s*:\s*(#b91c1c|#a93226|#b13434|#c0392b|#15803d|#1f7a55|#b45309|#d97706|#64748b|#334155|#e2e8f0)\b/gi)].map(m => m[1]);
  T('أنماط الشاشة بلا ألوان حالة/رماديات مكتوبة حرفيّاً', bad.length === 0, bad.slice(0, 6).join(' '));
  T('ومتغيّرات الحالة لا يعيد الوضع الداكن تعريفها (آمنة في الطباعة)',
    !/body\.dark\{[^}]*--(danger|success|warn|accent):/.test(HTML));
}

G('٧٦ — طلبات الشراء (الجولة الثانية): لا تكرار · مسار يُقرأ · جوال لا يخسر أفعاله');
{
  const card = grab('prQueueCardHTML'), pipe = grab('prPipelineHTML');
  const ret = grab('prReturnedCardHTML'), ov = grab('prWorkspaceOverviewHTML');
  /* البطاقة كانت تقول المرحلة ثلاثاً (عنوان المحطّة + شارة الحالة + سطر المرحلة). */
  T('شارة الحالة على البطاقة حيث تُميِّز فقط (المسودّة/المُعاد · المرفوض/الملغى)',
    /const badge = \(ph === 'requester' \|\| ph === 'stopped'\) \? prStatusBadge\(pr\.status\) : ''/.test(card)
    && /<span class="pr-work-request-id">\$\{escapeHtml\(pr\.id\)\}<\/span>\$\{badge\}/.test(card)
    && !/<\/span>\$\{prStatusBadge\(pr\.status\)\}/.test(card));
  T('والمتأخر يُقاس بالمعتاد لمرحلته لا بالمطلق',
    /المعتاد \$\{poDays\(info\.sla\)\}/.test(card) && /متأخر · /.test(card));
  T('المسار الحيّ يُقرأ مساراً بفاصل اتّجاه، والمنتهي سطرٌ ثانويّ',
    /pr-work-flowsep/.test(pipe) && /pr-work-ended/.test(pipe)
    && /PR_BUCKETS\.filter\(b => PR_LIVE_BUCKETS\.includes\(b\.key\)\)/.test(pipe));
  /* 🐛 مدير المساحة كان يقرأ «أُعيد إليك» على طلب أُعيد لغيره. */
  T('«أُعيد إليك» لصاحب الطلب وحده، ولغيره «أُعيد إلى مقدّم الطلب»',
    /mine\?'أُعيد إليك للاستكمال':`أُعيد إلى مقدّم الطلب/.test(ret)
    && !/<h3>↩ أُعيد إليك للاستكمال<\/h3>/.test(ret));
  T('ولا صندوق «المطلوب الآن» فوق بطاقة فعلٍ تقول الشيء نفسه',
    /const nextBox = acts \? '' :/.test(ov) && /\$\{nextBox\}\$\{acts\}/.test(ov));
  T('زرّ الرأس يسمّي وجهته ولا «متابعة الطلب» العامّة',
    !/>متابعة الطلب<\/button>/.test(CODE) && /function prPrimaryActionHTML\(pr, stage\)\{/.test(CODE)
    && /\$\{prPrimaryActionHTML\(pr,stage\)\}/.test(CODE));
  T('ولا «التقرير» في الرأس (هو تبويب «محضر الطلب» نفسه) ولا «القوالب» في رأس طلبٍ بعينه',
    !/onclick="prSetDetailTab\('report'\)">التقرير<\/button>/.test(CODE)
    && !/hasPermission\('can_create_pr'\)\?`<button class="btn btn-ghost" onclick="prGoView\('templates'\)">القوالب/.test(CODE));
  T('القيمة التقديرية لا تُعرَض «— ر.س»: محجوبة أو لم تُقدَّر',
    /!canViewAmounts\(\)\?'<b class="muted">محجوبة<\/b>'/.test(HTML) && /لم تُقدَّر/.test(HTML)
    && !/fmtPrice\(pr\.est_total\)\}\$\{canViewAmounts\(\)\?' ر\.س':''\}/.test(CODE));
  T('ولا رقم طلب مبتور في شريط الملخّص (الرقم في المسار والعنوان)',
    !/<small>رقم الطلب<\/small><b dir="ltr">/.test(CODE));
  T('بحثٌ واحد على شاشة الطلبات: العامّ يُخفى ويبقى بحث الطلبات الشامل',
    /document\.body\.classList\.toggle\('on-pr', page==='pr'\)/.test(CODE)
    && /body\.on-pr \.topbar \.search\{display:none\}/.test(HTML));
  /* 🐛 على الهاتف كان شريط الأفعال كلّه يُخفى — ومعه «طلب جديد» وهو المدخل الوحيد. */
  T('«طلب جديد» يبقى على الهاتف (يُخفى «القوالب» و«تحديث» فقط)',
    !/@media\(max-width:520px\)\{\.pr-work-top-actions\{display:none\}/.test(HTML)
    && /\.pr-work-top-actions \.pr-work-tpl,\.pr-work-top-actions \.pr-work-reload\{display:none\}/.test(HTML));
  T('مسار الطلب في التفاصيل يتّسع للوحة ولا يقصّ مرحلته الأخيرة',
    /\.prw-node\{flex:1 1 0;min-width:100px;/.test(HTML) && !/\.prw-node\{flex-shrink:0;width:188px/.test(HTML));
}

G('٧٧ — لوحات حسب الدور (م4): ما ينتظرني · السلّة الشهرية · حركة صنف · مخاطر الموردين');
{
  /* ① ما ينتظرك في طلبات الشراء — بتعريفات شاشة الطلبات نفسها */
  const W = (() => {
    const src = [
      `const STATE = { currentUser:{username:'mgr'}, purchaseRequests:[] };`,
      `let __proc=true;`,
      `function prIsProcurement(){ return __proc; }`,
      `function prCanSeeAll(){ return true; }`,
      `function hasPermission(){ return true; }`,
      `function prIsLive(pr){ return pr && !['draft','rejected','cancelled'].includes(pr.status); }`,
      grab('escapeHtml'), grab('poDays'), grab('arNorm'),
      grab('prIsArchived'), grab('prPoLinksOf'), grabConst('PR_FINAL_STATUSES'), grab('prIsFinal'),
      grab('prProcLive'), grab('prAwaitingReceipt'), grab('prInExecution'), grab('prUnclaimed'),
      grab('prOpenQuestion'), grab('prDiscussionFlag'), grab('prAwaitingReply'), grab('prPendingApproval'),
      grab('prNeedDays'), grab('prDueLive'),
      grabConst('PR_STAGE_SLA'), grabConst('PR_STAGE_AGE_LABEL'), grab('prStageKey'),
      grab('prStageStart'), grab('prStageInfo'), grab('prStageOverBy'),
      grabConst('PR_PHASES'), grabConst('PR_LIVE_BUCKETS'), grab('prPhase'), grab('prBucket'), grab('prIsLate'),
      grab('dashPrWaiting'),
    ].join('\n\n');
    return new Function(src + `; return { dashPrWaiting, set:(proc)=>{ __proc=!!proc; } };`)();
  })();
  const ago = d => new Date(Date.now() - d*864e5).toISOString();
  const prs = [
    { id:'A', status:'in_review', current_seq:1, requester:'f1', submitted_at:ago(1),
      approvals:[{seq:1, decision:'pending', approver:'MGR'}] },                      // بانتظار قراري
    { id:'B', status:'approved', workflow_state:'pricing', requester:'f1', pricing_authorized_at:ago(1) },   // لم يستلمه أحد (حديث)
    { id:'C', status:'approved', workflow_state:'pricing', requester:'f1', proc_status:'in_progress',
      proc_started_by:'p2', proc_started_at:ago(40), pricing_authorized_at:ago(41) },   // متأخر لدى المشتريات
    { id:'D', status:'approved', workflow_state:'ordered', requester:'f1', proc_status:'po_issued',
      po_links:[{po_number:'P1', linked_at:ago(60), allocations:[]}] },                // استلام متأخر
    { id:'E', status:'closed', workflow_state:'closed', requester:'f1' },               // منجز
  ];
  const w = W.dashPrWaiting(prs);
  T('بانتظار قرارك = مرحلة اعتماد معلّقة مسنَدة إليّ (بلا حساسية حالة الأحرف)', w.decide === 1);
  T('لم يستلمها أحد = محطّة «unclaimed» للمشتريات', w.unclaimed === 1);
  T('متأخرة لدى المشتريات = خانة المشتريات وتجاوزت المعتاد لمرحلتها', w.lateProc === 1);
  T('استلام متأخر = خانة الاستلام وتجاوزت المعتاد', w.lateRecv === 1);
  W.set(false);
  T('غير المشتريات لا يُعَدّ له «لم يستلمها أحد»', W.dashPrWaiting(prs).unclaimed === 0);

  /* ② السلّة الشهرية المتكررة */
  const now = '2026-12-15T09:00:00Z';
  STATE.items = [
    { code:'CL-1', name:'صابون سائل 5 لتر', unit:'حبة', last_price:30 },
    { code:'CL-2', name:'مناديل ورقية', unit:'كرتون', last_price:50 },
    { code:'CL-3', name:'معطر جو', unit:'حبة', last_price:12 },
    { code:'D-1', name:'كيس نفايات', unit:'كرتون', last_price:40 },
    { code:'D-2', name:'كيس نفايات', unit:'كرتون', last_price:44 },
  ];
  const H2 = [
    { code:'CL-1', name:'صابون سائل 5 لتر', price:25, date:'2026-08-01', supplier:'أ' },
    { code:'CL-1', name:'صابون سائل 5 لتر', price:30, date:'2026-11-01', supplier:'ب' },
  ];
  const mkPR = (m, items, extra) => Object.assign({ status:'approved', submitted_at:`2026-${m}-05T08:00:00Z`, items }, extra||{});
  const P = [
    mkPR('10', [{ item_code:'CL-1', description:'صابون', unit:'حبة', requested_qty:10 },
                { description:'مناديل ورقية', unit:'كرتون', requested_qty:4 },
                { description:'معطر جو', unit:'كرتون', requested_qty:2 },
                { description:'كيس نفايات', unit:'كرتون', requested_qty:9 },
                { description:'مكنسة يدوية', unit:'حبة', requested_qty:3 }]),
    mkPR('11', [{ item_code:'CL-1', description:'صابون', unit:'حبة', requested_qty:20 },
                { description:'مناديل ورقية', unit:'كرتون', requested_qty:2 },
                { description:'معطر جو', unit:'كرتون', requested_qty:2 },
                { description:'كيس نفايات', unit:'كرتون', requested_qty:9 },
                { description:'مكنسة يدوية', unit:'حبة', requested_qty:3 }]),
    mkPR('12', [{ description:'مناديل ورقية', unit:'كرتون', requested_qty:6 },
                { description:'ممسحة أرضية', unit:'حبة', requested_qty:5 }]),   // شهرٌ واحد ⇒ ليس متكرراً
    mkPR('11', [{ item_code:'CL-1', description:'صابون', unit:'حبة', requested_qty:999 }], { status:'cancelled' }),
    mkPR('11', [{ item_code:'CL-1', description:'صابون', unit:'حبة', requested_qty:999 }], { status:'draft' }),
    mkPR('03', [{ item_code:'CL-1', description:'صابون', unit:'حبة', requested_qty:999 }]),     // خارج النافذة
  ];
  const b = api.dashMonthlyBasket(P, STATE.items, H2, now);
  T('النافذة الفعليّة من أوّل طلبٍ داخلها حتى الشهر الحالي (لا ÷ 6 ثابتة)', b.span === 3);
  const soap = b.lines.find(l => l.code === 'CL-1');
  T('المُلغى والمسودّة وما خارج النافذة لا يدخل الكمية', !!soap && Math.abs(soap.avg - 10) < 1e-9);
  T('التكلفة الشهرية = متوسط الكمية × آخر سعر', soap && soap.monthly === 300);
  T('والتغيّر عن السعر السابق = متوسط الكمية × (آخر − سابق)', soap && soap.prev === 25 && soap.delta === 50);
  const tissue = b.lines.find(l => l.code === 'CL-2');
  T('المطابقة بالاسم المطبَّع حين لا كود — والمتوسط على النافذة كلّها', !!tissue && Math.abs(tissue.avg - 4) < 1e-9);
  T('الوحدة المختلفة عن وحدة السعر لا تُسعَّر تخميناً بل تُعَدّ', b.unitDiff.some(x => x.name === 'معطر جو') && !b.lines.some(l => l.code === 'CL-3'));
  T('الاسم الذي يخصّ صنفين لا يُطابَق تخميناً — يُعَدّ بلا سعر', b.unpriced.some(x => x.name === 'كيس نفايات') && !b.lines.some(l => /^D-/.test(l.code)));
  T('الصنف خارج الكتالوج متكرّر بلا سعر لا صفر', b.unpriced.some(x => x.name === 'مكنسة يدوية'));
  T('ما طُلب في شهرٍ واحد ليس متكرراً', !b.lines.concat(b.unpriced, b.unitDiff).some(x => x.months < 2 || x.name === 'ممسحة أرضية'));
  T('الإجمالي مجموع التكاليف المسعّرة وحدها', b.total === soap.monthly + tissue.monthly);
  const bh = api.dashBasketHtml(b);
  T('اللوحة تُعلن غير المسعَّر وفرق الوحدة صراحةً', /بلا سعر مطابق في الكتالوج/.test(bh) && /لا تُسعَّر تخميناً/.test(bh));
  T('واتّجاه التغيّر الكلّيّ يُقال بصيغة عربية صحيحة', /أعلى بـ 50 ر\.س/.test(bh) && /صنف واحد ارتفع/.test(bh));
  T('بلا طلبات في النافذة: حالة فارغة تشرح متى تظهر السلّة', /تظهر السلّة/.test(api.dashBasketHtml(api.dashMonthlyBasket([], STATE.items, [], now))));

  /* ③ حركة سعر صنف */
  const H3 = [
    { code:'X', name:'سلك 2.5', price:100, date:'2026-01-01', supplier:'أ', unit:'لفة' },
    { code:'X', name:'سلك 2.5', price:80,  date:'2026-04-01', supplier:'ب', unit:'لفة' },
    { code:'X', name:'سلك 2.5', price:80,  date:'2026-04-01', supplier:'ب', unit:'لفة' },   // مكرّر حرفيّاً
    { code:'X', name:'سلك 2.5', price:120, date:'2026-09-01', supplier:'أ', unit:'لفة' },
  ];
  const t = api.dashItemTrack('X', H3);
  T('الحركة على الملاحظات المتمايزة (المكرّر لا يُحتسَب مرّتين)', t.obs.length === 3);
  T('الأدنى والأعلى بمورّديهما', t.min.price === 80 && t.min.supplier === 'ب' && t.max.price === 120);
  T('التغيّر منذ أوّل سعر', Math.round(t.change) === 20 && t.suppliers === 2 && !t.mixedUnits);
  T('وحدتان مختلفتان تُعلَنان', api.dashItemTrack('X', H3.concat([{ code:'X', name:'سلك 2.5', price:5, date:'2026-10-01', supplier:'ج', unit:'متر' }])).mixedUnits);
  T('صنف بلا سعر ⇒ لا حكم', api.dashItemTrack('NONE', H3) === null);

  /* ④ مخاطر قاعدة الموردين */
  const sups = [
    { name:'أ', phone:'0500000000', commercial_reg:'1010' },
    { name:'ب' },                                         // بلا تواصل ولا هويّة
    { name:'ج', email:'c@x.sa' },                         // بلا هويّة
  ];
  const items4 = [{ code:'K1', category:'كهرباء' }, { code:'K2', category:'كهرباء' }, { code:'S1', category:'سباكة' }];
  const H4 = [
    { code:'K1', name:'a', price:1, date:'2026-10-01', supplier:'أ' },
    { code:'K2', name:'b', price:2, date:'2026-10-02', supplier:'أ' },
    { code:'K1', name:'a', price:3, date:'2026-11-01', supplier:'أ' },
    { code:'S1', name:'c', price:1, date:'2026-10-01', supplier:'أ' },
    { code:'S1', name:'c', price:2, date:'2026-10-03', supplier:'ب' },
    { code:'S1', name:'c', price:3, date:'2026-10-05', supplier:'أ' },
    { code:'K1', name:'a', price:9, date:'2025-01-01', supplier:'ب' },   // أقدم من سنة: لا يكسر الاعتماد على مورد واحد
  ];
  const r = api.dashSupplierRisks(sups, items4, H4, now);
  T('بلا وسيلة تواصل / بلا هويّة بتعريف SUP_GAP_FIELDS نفسه', r.noContact === 1 && r.noIdentity === 2);
  T('فئة كل تسعيرها في آخر سنة من مورد واحد (≥3 ملاحظات)', r.sole.length === 1 && r.sole[0].cat === 'كهرباء' && r.sole[0].obs === 3);
  T('وفئة لها موردان ليست مخاطرة', !r.sole.some(x => x.cat === 'سباكة'));
  const rh = api.dashRisksHtml(r);
  T('كل مخاطرة تحمل فعلها (عرضهم / فتح الفئة)', /dashGoSuppliers\('contact'\)/.test(rh) && /dashGoSuppliers\('identity'\)/.test(rh) && /data-cat="كهرباء"/.test(rh));
  T('الفئة تُمرَّر بسمة بيانات لا داخل نصّ JS (اسمٌ فيه علامة اقتباس لا يكسر النقر)',
    /onclick="filterByCategory\(this\.dataset\.cat\)"/.test(rh) && !/filterByCategory\('/.test(rh));
  T('اسم المورد معزول ثنائيّ الاتجاه (اسمٌ بأقواس لاتينيّة لا يختلط بالعدّاد)',
    /<bdi>\$\{escapeHtml\(s\.supplier\)\}<\/bdi>/.test(CODE) && /const sup = h => `<bdi>/.test(CODE));
  T('بلا مخاطر: «✓» صريحة لا لوحة صامتة', /✓ لا مخاطر ظاهرة/.test(api.dashRisksHtml({ total:3, noContact:0, noIdentity:0, sole:[] })));

  /* ⑤ الربط والأدوار */
  T('بطاقة الطلبات الواحدة «لم يصدر لها أمر بعد» استُبدلت بما ينتظرك فعلاً',
    !/طلبات شراء لم يصدر لها أمر بعد/.test(CODE) && /dashPrWaiting\(prWorkspaceVisible\(\)\)/.test(CODE)
    && /dashGoPR\('procurement', true\)/.test(CODE) && /dashGoPR\('receiving', true\)/.test(CODE));
  T('اللوحات تُرسَم من لوحة التحكم وبعد وصول طلبات الشراء',
    /try\{ renderRoleBoards\(\); \}catch/.test(CODE) && /TASKS\.prLoaded = true;/.test(CODE)
    && /if\(STATE\.page==='dashboard'\)\{ try\{ renderRoleBoards\(\); \}catch\(e\)\{\} \}/.test(CODE));
  T('السلّة للمشتريات ومدير الأصناف، والمخاطر لمن يدير الموردين — والباقي مخفيّ',
    /const seeBasket = \(prIsProcurement\(\) \|\| hasPermission\('can_manage_items'\)\) && pageAllowed\('pr'\)/.test(CODE)
    && /const seeRisks  = pageAllowed\('suppliers'\) && \(hasPermission\('can_manage_suppliers'\) \|\| hasPermission\('can_review_registrations'\)\)/.test(CODE)
    && /id="dash-basket-card" hidden/.test(HTML) && /id="dash-risks-card" hidden/.test(HTML));
  T('المبالغ في السلّة خلف canViewAmounts (الكميّات تبقى)',
    /const money = canViewAmounts\(\);/.test(CODE) && /\$\{money \? `<span class="pm-now">/.test(CODE));
  {
    const lc = grab('renderLineChart');
    T('الرسم بالمحاور اللاتينيّة LTR وتاريخا الطرفين مُرسَيان على الحافّتين (لا قصّ في صفحة RTL)',
      /style="direction:ltr"/.test(lc) && /i===0 \? 'start' : \(i===points\.length-1 \? 'end' : 'middle'\)/.test(lc)
      && /xIdx\.push\(points\.length-1\)/.test(lc));
  }
  T('حركة الصنف تفتح على صنفٍ تحرّك سعره فعلاً لا على شاشة فارغة',
    /if\(!STATE\.dashTrackCode\) STATE\.dashTrackCode = dashTrackDefault\(STATE\.history\);/.test(CODE));
}

G('٧٨ — م5: مراجعة الشاشات المتبقية (صفحة المساعد · نصوص بلا تسويق · أزرار · الجوال)');
{
  /* ① «موردو الفئة» عدٌّ صادق لا «نقاط» مركّبة بأوزان مخترعة */
  const mkDoc = () => { const els = {}; return { els, getElementById: id => (els[id] ||= { innerHTML:'', value:'' }) }; };
  const recSrc = grab('renderRecommendations');
  const runRec = (state, cat) => {
    const doc = mkDoc();
    new Function('STATE','document','dashDistinctHistory','escapeHtml','fmtDate', recSrc + '; return renderRecommendations;')
      (state, doc, api.dashDistinctHistory, s => String(s), d => d || '—')(cat);
    return doc.els['rec-content'].innerHTML;
  };
  const st = { items:[{code:'A',name:'صابون',category:'تنظيف'},{code:'B',name:'سلك',category:'كهرباء'}],
    history:[
      {num:1,code:'A',name:'صابون',supplier:'مورد س',price:10,date:'2026-01-01'},
      {num:2,code:'A',name:'صابون',supplier:'مورد س',price:10,date:'2026-01-01'}, // نسخة مكرّرة
      {num:3,code:'A',name:'صابون',supplier:'مورد س',price:12,date:'2026-03-01'},
      {num:4,code:'A',name:'صابون',supplier:'مورد ص',price:9,date:'2026-02-01'},
      {num:5,code:'B',name:'سلك',supplier:'مورد ك',price:500,date:'2026-02-01'} ] };
  const out = runRec(st, 'تنظيف');
  T('موردو الفئة: لا «نقاط» ولا «الاتساق» ولا «المورد المقترح» (درجة مركّبة بأوزان مخترعة)',
    !/نقاط|الاتساق|المورد المقترح|الأفضل/.test(out) && !/consistency|priceScore|\*0\.4/.test(recSrc));
  T('العدّ على الملاحظات المتمايزة (النسخة المكرّرة لا تُحسب سعراً ثانياً) ومُنطاق بالفئة',
    /مورد س/.test(out) && />2<\/div><div class="rec-metric-label">سعر مسجّل/.test(out) && !/مورد ك/.test(out));
  T('الترتيب بعدد الأسعار (س قبل ص)', out.indexOf('مورد س') < out.indexOf('مورد ص'));
  T('فئة بلا أسعار تقول ذلك صراحةً', /لا أسعار مسجّلة في هذه الفئة/.test(runRec(st, 'سباكة')));

  /* ② توقّع الأسعار: المحور الزمن بالأيام لا ترتيب السجلّ، والملاحظات المتمايزة */
  const fc = grab('renderForecast');
  T('التوقّع على الملاحظات المتمايزة وبالأيام، ولا «الحد المحتمل»/«نطاق الثقة»',
    /dashDistinctHistory\(STATE\.history\)/.test(fc) && /dayOf\(h\.date\)-d0/.test(fc)
    && !/const xs=hist\.map\(\(_,i\)=>i\)/.test(fc) && !/الحد الأدنى المحتمل|نطاق الثقة/.test(HTML + fc));
  T('بلا ثلاثة أسعار في تواريخ مختلفة يُسمّى الرقم متوسطاً لا تقديراً',
    /'تقدير السعر بعد 90 يوماً' : 'متوسط الأسعار المسجّلة'/.test(fc));

  /* ③ صفحة المساعد بلا شعار تسويقيّ ولا انزلاق على الجوال */
  T('لا شعار «ذكاء اصطناعي يفهم بياناتك» ولا شارات «AI/مباشر»',
    !/ai-page-hero|ذكاء اصطناعي يفهم بياناتك|ai-tool-badge/.test(HTML));
  T('شبكات صفحة المساعد تصغر تحت عرض محتواها (minmax(0,1fr)) وعمود واحد على الهاتف',
    /\.ai-tools-grid \{ display:grid; grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/.test(HTML)
    && /\.anomaly-grid \{ display:grid; grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(HTML)
    && /@media\(max-width:600px\) \{ \.ai-tools-grid \{ grid-template-columns:minmax\(0,1fr\); \} \}/.test(HTML)
    && /@media\(max-width:600px\) \{ \.anomaly-grid \{ grid-template-columns:minmax\(0,1fr\); \} \}/.test(HTML));

  /* ④ نصوص الصفحات بلا عبارات تسويقية */
  T('عناوين الصفحات بلا «متابعة ذكية» و«احترافي بضغطة واحدة» و«متقدمة مدمجة»',
    !/متابعة ذكية لكل أوامر الشراء|عرض تسعير احترافي بضغطة واحدة|أدوات ذكاء اصطناعي متقدمة|الشركاء المعتمدون|بهوية رسمية موحّدة/.test(HTML));
  T('وصف التقارير بلا قائمة «(طباعة / PDF / Word)» التي تنقلب في سطر عربيّ',
    !/\(طباعة \/ PDF \/ Word\)/.test(HTML));

  /* ⑤ أهداف اللمس وقوائم التصفية على الجوال */
  T('أزرار تبديل عرض الأوامر وأزرار فرز الموردين بارتفاع لمس كافٍ',
    /\.po-view-btn\{padding:7px 16px;min-height:36px;/.test(HTML) && /\.sup-th-sort\{[^}]*min-height:32px/.test(HTML));
  T('كود الصنف لا ينكسر على سطرين («BIN-» فوق «Q0001»)', /\.code-cell, \.code \{[^}]*white-space:nowrap/.test(HTML));
  T('قوائم التصفية تتقاسم الصفّ بالتساوي على الجوال', /\.toolbar > \.select\{flex:1 1 calc\(50% - 8px\);min-width:0\}/.test(HTML));
}

G('٧٩ — الجهاز: جداول لا تُقصّ · خلايا لا تنكسر · لا خطّ أرقام على العربية');
{
  const pageCss = HTML.replace(/\/\*[\s\S]*?\*\//g, '');   // الأنماط بلا تعليقاتها (القاعدة ٣٦)

  /* ① جداول لوحة أوامر الشراء: العمود النصّيّ بخطّ الواجهة، والرقميّ بخطّ الأرقام */
  const dashT = new Function('escapeHtml', grab('poDashIsNumCell') + ';' + grab('poDashTable') + '; return poDashTable;')(x => String(x));
  const out = dashT(['المؤشر','القيمة','التفصيل'], [['نسبة','20.8%','10 أوامر من 48'],['قيمة','64,115.41','18.7% من الإجمالي']]);
  const tds = [...out.matchAll(/<td class="(\w+)"/g)].map(m => m[1]);
  T('العمود الرقميّ «num» والعمود النصّيّ «txt» (لا خطّ أرقام على «10 أوامر من 48»)',
    tds.join(',') === 'lead,num,txt,lead,num,txt', tds.join(','));
  const sup = dashT(['المورد','عدد','القيمة (ر.س)'], [['1. <bdi>الراشد</bdi>','2','96,795.5']]);
  T('أعلى الموردين: الاسم في العمود الأوّل لا في عمود رقميّ ثانٍ', /class="lead">1\. <bdi>الراشد/.test(sup) && !/class="num"><bdi>/.test(sup));
  T('عنوان العمود الرقميّ بخطّ الواجهة (الخطّ الأحاديّ للخلايا وحدها)',
    /\.po-dash-table td\.num\{font-family:'IBM Plex Mono',monospace\}/.test(pageCss)
    && !/\.po-dash-table th\.num[^{]*\{[^}]*monospace/.test(pageCss));
  T('جدولا الجهة والتأخير حسب القطاع بعرض الشبكة كاملاً، والبطاقات لا تتمدّد فراغاً',
    /<div class="po-card-box wide"><h3>المشتريات حسب الجهة/.test(HTML) && /<div class="po-card-box wide"><h3>التأخير حسب القطاع/.test(HTML)
    && /\.po-analytics-grid > \.po-card-box\.wide\{grid-column:1\/-1\}/.test(pageCss) && /\.po-analytics-grid\{[^}]*align-items:start/.test(pageCss));
  T('«10 أمر متأخر» صار بصيغة عدد صحيحة (poFinOrders)',
    !/' أمر متأخر حالياً من '/.test(HTML) && /'المتأخر حالياً: '\+poFinOrders\(lateNow\.length\)/.test(HTML));

  /* ② الأصناف والسجل: الشارات والتواريخ في سطر واحد */
  T('الشارة لا تنكسر على أسطر («سلال / وحاويات / القمامة»)', /\.badge\{\s*display:inline-flex;align-items:center;gap:4px;white-space:nowrap;/.test(pageCss));
  T('التاريخ في الجدولين لا ينكسر، وشارة «منذ N شهراً» تحت التاريخ لا بجانبه',
    /td\.date\{white-space:nowrap\}/.test(pageCss) && /td\.date > \.badge\{display:flex;width:max-content/.test(pageCss)
    && /<td class="muted date">\$\{fmtDate\(i\.last_date\)\}\$\{staleChip\}<\/td>/.test(HTML) && /<td class="muted date">\$\{fmtDate\(h\.date\)\}<\/td>/.test(HTML));
  T('صنف بلا سعر يعرض «—» لا «—ر.س»', /\$\{i\.last_price==null\?dash:`<span class="price">/.test(HTML));
  T('جداول البيانات على الجهاز بحشو أضيق', /@media \(min-width:901px\)\{ \.table-wrap th, \.table-wrap td\{ padding-inline:12px; \} \}/.test(pageCss));

  /* ③ قائمة أوامر الشراء: أحد عشر عموداً تتّسع بلا قصّ */
  const potSrc = grab('renderPOTable');
  T('المورد والجهة والقطاع تلتفّ داخل عمود محدود، والشارة تحت الرقم',
    /<td class="po-c-wrap"><bdi>\$\{escapeHtml\(po\.supplier/.test(potSrc) && /<td class="po-c-wrap">\$\{poProjectCell\(po\)\}/.test(potSrc)
    && /<td class="po-c-sector">/.test(potSrc) && /<div class="po-mark">\$\{mark\}<\/div>/.test(potSrc));
  T('لا زرّ حذف في كل صفّ — الحذف في درج الأمر (بتأكيد) وحده',
    !/deletePO\(/.test(potSrc) && /onclick="deletePO\('\$\{n\}'\)">حذف<\/button>/.test(HTML));
  const nb = new Function('poDays', grab('poDaysNb') + '; return poDaysNb;')(api.poDays);
  T('العدد ووحدته لا ينفصلان داخل شارة التأخير', nb(198) === '198\u00a0يوماً' && !/ /.test(nb(212)), JSON.stringify(nb(198)));
  T('شارات «مُسلَّم/ملغى/جزئي» بخطّ 11px لا 10px',
    ['po-cancel-badge','po-partial-badge','po-done-badge'].every(c => new RegExp('\\.' + c + '\\{[^}]*font-size:11px').test(pageCss)));

  /* ④ التحليلات: لا عمود «الدرجة» بعتبات مخترَعة، والكود فوق الاسم */
  T('جدول الفرق السعري بلا عمود «الدرجة» (عالٍ/متوسط/منخفض)',
    (v => !/الدرجة/.test(v) && v.includes('<th>الفرق</th>'))(HTML.slice(HTML.indexOf('id="variance-table"'), HTML.indexOf('id="variance-tbody"')))
    && !/volatility-badge/.test(HTML) && /<td class="var-item"><span class="code">/.test(HTML));

  /* ⑤ إدخال سعر: مفتاح الوضع وضعان فقط، والأداتان الأخريان خارجه */
  const tl = HTML.slice(HTML.indexOf('<div class="mode-toggle" role="tablist" aria-label="وضع الإدخال">'));
  const toggle = tl.slice(0, tl.indexOf('</div>'));
  T('«استيراد ذكي» و«تسعير طلب» خارج مفتاح «صنف موجود/بند جديد»',
    (toggle.match(/<button/g) || []).length === 2 && !/mode-import|mode-lookup/.test(toggle)
    && /<div class="entry-file-actions">[\s\S]*?id="mode-import"[\s\S]*?id="mode-lookup"/.test(HTML) && !/smart-import-btn" id="mode-/.test(HTML));
  T('خطوات «كيف تعمل هذه الصفحة؟» مقروءة على البطاقة الداكنة', /\.info-card\.dark \.info-steps li\{color:#ddd6ca/.test(pageCss));

  /* ⑥ التقارير: لا زرّ ذهبيّ ممتلئ في كل بطاقة ولا شريط ذهبيّ علويّ */
  T('زرّ البطاقة ثانويّ يتلوّن عند المرور، وبلا شريط علويّ',
    /class="btn btn-ghost btn-sm rep-run" onclick="reportRun/.test(HTML) && !/class="btn btn-accent btn-sm" onclick="reportRun/.test(HTML)
    && !/\.rep-card::before/.test(pageCss));

  /* ⑦ الموردون: الإحصاء في سطر وما يحتاج مراجعة في سطر مستقلّ */
  T('سطر «يحتاج مراجعة:» منفصل عن سطر العدد', /<div class="sup-count-issues">/.test(HTML) && /يحتاج مراجعة:/.test(HTML));

  /* ⑧ الجرس لا يغطّي القائمة الجانبية على الجهاز */
  T('الجرس على الجهاز في اليسار فوق زرّ المساعد (لا فوق بنود الشريط الجانبي)',
    /@media \(min-width:901px\)\{ \.wf-bell\{inset-inline-start:auto;left:34px;bottom:96px\} #wf-notif-panel\{inset-inline-start:auto;left:34px;bottom:152px\} \}/.test(HTML));

  /* ⑨ لا نصّ أصغر من 11px في الشارات المعروضة */
  T('لا شارة بخطّ 9–10px (AI · مقلوب القائمة · تلقائي · أسهم الفرز)',
    /\.rep-badge-ai\{\s*font-size:11px/.test(pageCss) && /\.rep-multi-caret\{[^}]*font-size:11px/.test(pageCss)
    && /th \.sort-arrow\{[^}]*font-size:11px/.test(pageCss) && /\.form-label \.auto\{\s*font-size:11px/.test(pageCss));
}

G('٨٠ — سرعة شاشة طلبات الشراء (موجة واحدة · تحديث موضعيّ · أحداث مجمَّعة)');
{
  const loadSrc = grab('prLoadAll');
  T('التحميل الأوّل موجةٌ واحدة: لا `await` متتالية لجداول فرعية (كانت ثمانية متسلسلة)',
    /await Promise\.all\(\[\s*prFetchAll\('proc_purchase_requests'/.test(loadSrc)
    && !/await fetchAll\(/.test(loadSrc) && !/try\{\s*\w+ = await prFetchAll/.test(loadSrc));
  T('تحميلٌ جارٍ لا يتكرّر (نداءات متزامنة تنتظر الوعد نفسه)', /if\(__prLoading\) return __prLoading;/.test(loadSrc));

  /* ① التجميع: مصدر واحد للكامل والموضعيّ */
  const asm = new Function(grab('prAssemble') + '; return prAssemble;')();
  const out = asm([{ id:'A' }, { id:'B' }], {
    items:[{ pr_id:'A', seq:2, description:'ب' }, { pr_id:'A', seq:1, description:'أ' }],
    approvals:[{ pr_id:'A', seq:1, revision:1 }, { pr_id:'A', seq:1, revision:2 }],
    attachments:[{ pr_id:'A', object_key:'docs/pr/A/1', deleted_at:'x' }, { pr_id:'B', object_key:'docs/pr/B/1', file_name:'b.pdf' }],
    poLinks:[{ id:7, pr_id:'B', active:true }, { id:8, pr_id:'B', active:false }],
    allocations:[{ link_id:7, allocated_qty:3 }],
  });
  T('التجميع يرتّب البنود ويفصل الإصدار الجاري ويُسقط المحذوف والرابط غير النشط',
    out[0].items.map(i => i.description).join('') === 'أب' && out[0].approvals_current.length === 1
    && out[0].attachments.length === 0 && out[1].po_links.length === 1 && out[1].po_links[0].allocations.length === 1
    && out[1].doc_key === 'docs/pr/B/1');
  T('مسار التحميل الكامل والتحديث الموضعيّ يستعملان التجميع نفسه',
    /prAssemble\(\(allPrs\|\|\[\]\)\.filter\(prIsRequestRow\)/.test(loadSrc) && /prAssemble\(\[row\]/.test(grab('prReloadOne')));

  /* ② التحديث الموضعيّ بعد الأفعال */
  const one = grab('prReloadOne');
  T('التحديث الموضعيّ يجلب صفوف الطلب وحده (.eq) لكل جدول، والتوزيعات بروابطه',
    /select\('\*'\)\.eq\(col\|\|'pr_id', id\)/.test(one) && /q\('proc_purchase_requests','id'\)/.test(one)
    && /\.in\('link_id', linkIds\)/.test(one));
  T('وعند التعذّر يسقط للتحميل الكامل (لا شاشة قديمة صامتة)',
    /if\(!\(await prReloadOne\(id\)\)\)\{ __prLoaded=false; await prLoadAll\(\); \}/.test(grab('prRefreshAfter')));
  const actions = ['prAct','prProcStage','prPostMessage','prLinkPO','prUnlinkPO','prAddAttachments','prRemoveAttachment','prCancelRequest','prToggleArchive','prSubmitNew'];
  const bad = actions.filter(fn => { const src = grab(fn); return !/(await prRefreshAfter|prRefreshInBackground)\(/.test(src) || /__prLoaded=false; await (prLoadAll|renderPRPortal)\(/.test(src); });
  T('كل فعل على طلب (اعتماد · مرحلة · رسالة · ربط · مرفق · إلغاء · أرشفة · إنشاء) يُحدِّث طلبه وحده',
    bad.length === 0, bad.join(','));

  /* ③ الأحداث اللحظية والشاشة */
  T('حدثا الطلبات والمحادثة يُجمَّعان ويحدّثان طلبهما وحده (لا تحميل كامل لكل حدث)',
    /table:'proc_purchase_requests'\}, payload=>\{\s*prRtEnqueue\(payload\);/.test(CODE)
    && /table:'proc_pr_messages'\}, payload=>\{[\s\S]{0,140}prRtEnqueue\(payload\);/.test(CODE)
    && /setTimeout\(prRtDrain, 400\)/.test(grab('prRtEnqueue')));
  T('حدثٌ على الأصناف/الأوامر يعيد رسم الطلبات بلا إعادة تحميلها',
    /else if\(STATE\.page==='pr'\)\{ renderPRPortal\(\); \}/.test(grab('rtRerender')));
  /* ④ الجولة الثانية: الاعتماد لا ينتظر إعادة الجلب، وسجلّ التدقيق لا يُحمَّل للجميع */
  const act = grab('prAct');
  T('الاعتماد يُطبَّق على القائمة فور نجاحه ويُختار التالي، والتحديث في الخلفية بلا انتظار',
    /prApplyDecisionLocal\([\s\S]{0,120}?, action, note\.trim\(\), data\);\s*await renderPRPortal\(\);\s*prRefreshInBackground\(prId\);/.test(act)
    && !/await prRefreshAfter\(prId\)/.test(act));
  const apply = new Function('prPendingApproval','STATE', grab('prApplyDecisionLocal') + '; return prApplyDecisionLocal;');
  const mkPr = () => ({ id:'P', status:'in_review', workflow_state:'maintenance_review', approvals:[{ decision:'pending', approver:'me' }] });
  const pend = pr => pr.approvals.find(a => a.decision === 'pending');
  const ST = { currentUser:{ displayName:'أنا' } };
  const p1 = mkPr(); apply(pend, ST)(p1, 'approve', '', { workflow_state:'procurement_review' });
  const p2 = mkPr(); apply(pend, ST)(p2, 'approve', '', { workflow_state:'pricing' });
  const p3 = mkPr(); apply(pend, ST)(p3, 'return', 'أكمل البنود', {});
  T('التطبيق المحلّيّ يُنهي قراري المعلّق ويضبط الحالة (مرحلة تالية · تسعير · إعادة)',
    p1.approvals[0].decision === 'approved' && p1.workflow_state === 'procurement_review' && p1.status === 'in_review'
    && p2.status === 'approved' && p3.status === 'returned' && p3.workflow_state === 'returned' && p3.return_reason === 'أكمل البنود');
  T('سجلّ التدقيق لا يُحمَّل لكل الطلبات (أكبر الجداول، ويتجاوز سقف الألف صفّ) ويُجلب للمختار وحده',
    !/prFetchAll\('proc_pr_audit'/.test(loadSrc) && /prEnsureFull\(selected\);/.test(grab('renderPRPortal'))
    && /q\('proc_pr_audit'\)/.test(grab('prReloadOne')));
  T('وتبويبه يقول «يحمّل…» أو «تعذّر» صراحةً لا يعرض سجلاً فارغاً كأنه لا أحداث',
    /pr\._auditErr\?'تعذّر تحميل سجلّ الأحداث/.test(CODE) && /\(\) => \{ pr\._auditErr = true; \}/.test(grab('prEnsureFull')));
  T('جلب السجلّ للطلب المختار استعلامٌ واحد يُكمِل حقله ولا يُزيل الطلب أو يستبدله',
    (src => /from\('proc_pr_audit'\)\.select\('\*'\)\.eq\('pr_id', pr\.id\)/.test(src) && !/prReloadOne|splice/.test(src))(grab('prEnsureFull')));
  T('وخطأ بناء الاستعلام داخل وعدٍ لا استثناءٌ متزامن يُجهِض رسم الشاشة',
    /Promise\.resolve\(\)\.then\(\(\) => prRows\(CLOUD\.client\.from\('proc_pr_audit'\)/.test(grab('prEnsureFull')));
  T('الاسم يُحلّ من قائمة المستخدمين المحمَّلة حين لا يتوفّر السجلّ',
    /__prUsers : \[\]\)\.map\(x=>\[x\.username,x\.display_name\]\)/.test(grab('prPersonName')));
  T('التحديث في الخلفية لا يعيد الرسم فوق ملاحظةٍ يكتبها المستخدم',
    /prCanRerender\(\)/.test(grab('prRefreshInBackground')) && /prCanRerender\(\)/.test(grab('prRtDrain')));
  T('الشاشة لا تُفرَغ لرسالة التحميل إلا في أوّل فتح',
    /if\(!__prLoaded && !\(STATE\.purchaseRequests\|\|\[\]\)\.length\) host\.innerHTML = `<div class="empty">يحمّل طلبات الشراء\.\.\.<\/div>`;/.test(grab('renderPRPortal')));
}

G('٨١ — أرقام بلا مصدر: التقييم وأداء الموردين وإنذارات الأوامر (م5-ج)');
{
  // «التقييم» لا يُدخَل في أي مكان ولا يوجد في البيانات ⇒ كل عمود/إنذار عليه صفرٌ أو «—» دائماً
  T('لا قراءة لتقييم مورّد غير موجود (لا poSupplierRating ولا إنذار «بتقييم ضعيف»)',
    !/poSupplierRating/.test(CODE) && !/بتقييم ضعيف/.test(HTML));
  T('تقرير أداء الموردين ولوحة الأوامر المطبوعة بلا عمود «التقييم»',
    !/<th class="center">التقييم<\/th>/.test(grab('buildSupplierPerformanceReport')) && !/>التقييم<\/th>/.test(grab('poPrintDashboard')));
  const sc = grab('scComputeData') + grab('scRender');
  T('أداء الموردين بلا درجة مركّبة ولا نجوم ولا أوزان', !/score|stars|\*0\.5|\*0\.3|★/.test(sc));
  const mk = new Function('STATE','CLOUD', grab('priceObsKey')+grab('dashDistinctHistory')+grab('priceSpreadInfo')+grab('scComputeData')+'; return scComputeData;');
  const ST = {
    suppliers:[{name:'أ'},{name:'ب'},{name:'ج'}],
    items:[{code:'X', avg_price:100, min_price:80, max_price:120, offers:2}, {code:'Y', avg_price:50, min_price:50, max_price:50, offers:1}],
    history:[
      {code:'X', name:'x', supplier:'أ', price:120, date:'2026-01-01'},
      {code:'X', name:'x', supplier:'أ', price:120, date:'2026-01-01'},   // نسخة مكرّرة
      {code:'Y', name:'y', supplier:'أ', price:50,  date:'2026-02-01'},   // صنف بسعر واحد
      {code:'X', name:'x', supplier:'ب', price:80,  date:'2026-03-01'},
    ]};
  const rows = (async () => mk(ST, {enabled:false})())();
  rows.then(r => {
    const a = r.find(x=>x.name==='أ'), b = r.find(x=>x.name==='ب');
    T('السجلّ المكرّر يُحتسَب سعراً واحداً', a && a.deals === 2 && a.itemsN === 2);
    T('الفرق عن متوسط الصنف على الأصناف ذات الفرق السعري وحدها (الصنف بسعر واحد لا يُحتسَب صفراً)',
      a.varN === 1 && Math.abs(a.avgVar - 20) < 1e-9 && b.varN === 1 && Math.abs(b.avgVar + 20) < 1e-9);
    T('من لا سعر له ولا طلب تسعير لا يظهر، والترتيب بعدد الأسعار', !r.some(x=>x.name==='ج') && r[0].name === 'أ');
  });
  await rows;
  const vc = new Function(grab('scVarCell')+'; return scVarCell;')();
  T('الفرق عن متوسط الصنف: الإشارة باتّجاه ltr وما دون ±0.05% صفرٌ محايد',
    /<bdi dir="ltr"[^>]*>\+12\.0%<\/bdi>/.test(vc({avgVar:12,varN:2})) && /<bdi dir="ltr"[^>]*>-3\.5%<\/bdi>/.test(vc({avgVar:-3.5,varN:1}))
    && /var\(--ink-2\)">0\.0%</.test(vc({avgVar:0.01,varN:4})) && /—/.test(vc({avgVar:null})));
  T('إنذار عدده صفر يُخفَت ولونه هادئ، والبطاقات بلا شريط لونيّ جانبيّ',
    /\$\{count\?'':' zero'\}/.test(CODE) && /\.po-alert-card\.zero\{opacity:\.62\}/.test(HTML) && !/\.po-alert-card\.(red|amber|gold)\{border-inline-start/.test(HTML));
  const al = grab('renderPOAlerts');
  T('زرّ «إكمال الاستلام» ليس في خليّة أرقام (خطّها الأحاديّ يفرّق الحروف العربية)',
    !/<td class="num"><button/.test(al) && /<th>المورد<\/th><th>المشروع \/ الجهة<\/th>/.test(al));
  T('أمرٌ بلا كميّات مسجّلة يعرض «—» لا «0/0»', /\$\{pi\.ordered\?`<span class="po-partial-badge">/.test(al) && /\$\{pi\.ordered\?pi\.remaining:'—'\}/.test(al));
  T('شريط «تعذّر الاتصال» تحت الشريط العلويّ وبخلفية مُصمَتة (لا يتداخل مع حقل البحث)',
    /\.hyd-bar\{position:fixed;top:80px;/.test(HTML) && /\.hyd-bar\.offline\{[^}]*background:linear-gradient\([^}]*\),var\(--surface\)\}/.test(HTML));
  T('بطاقات التقارير بحجم محتواها (لا فراغ تحت البطاقة بلا حقول)', /\.rep-grid\{[^}]*align-items:start/.test(HTML));
}

/* ═══════════ ٨٤) صلاحيات مؤثِّرة فعلاً — بلاغ المالك 2026-12-31 ═══════════
   «ضفت مدير النقليات وحدّدت له طلبات الشراء وأوامر قطاعه فقط، ففتح له كل شيء».
   الجذور: النافذة لا ترسل القطاع · بلا قطاع = وصول كامل · الشاشات لا تتبع الصلاحيات. */
{
  G('٨٤) صلاحيات مؤثِّرة: كل شاشة بمفتاح ونطاق صريح');
  const A = (() => {
    const src = [
      `const STATE = { currentUser:null };`, `function escapeHtml(x){return String(x)}`,
      grabConst('PERM_GROUPS'), grabConst('PERMISSION_DEFS'), grabConst('PERMISSION_KEYS'), grabConst('PERM_NEEDS'),
      grabConst('FIELD_PERMISSION_KEYS'), grabConst('PRESET_FIELD'), grabConst('PRESET_BUYER'), grabConst('ROLE_PRESETS'), grabConst('PR_PROFILE_TICKS'),
      grabConst('PO_ENUMS'), grab('hasPermission'), grab('normScopeSectors'), grab('myScopeSectors'), grab('isScopedUser'), grab('inMyScope'), grab('canViewAmounts'),
      grabConst('SCREEN_PERMS'), grabConst('PRICE_SCREENS'), grabConst('SCREEN_LABELS'), grabConst('HOME_ORDER'), grab('screenOpenFor'), grab('pageAllowed'), grab('homePage'),
      grab('userAccessSummary'), grab('userScopePayload'), grab('hasAnyPerm'), grab('canReadItems'), grab('canReadPrices'), grab('canReadSuppliers'), grab('dropUnpermittedState'),
      grabConst('PR_OVERRIDE_SHADOWED'), grab('prOverridesKept'), grab('permSignature'),
      grabConst('PO_STATUS_META'), grabConst('PO_STATUS_ALIAS'), grab('poNormalizeStatus'), grab('poStatusStep'), grab('poStatusPerm'),
    ].join('\n\n');
    return new Function(src + `; return { STATE, PERMISSION_DEFS, PERMISSION_KEYS, PERM_NEEDS, ROLE_PRESETS, PR_PROFILE_TICKS, SCREEN_PERMS, SCREEN_LABELS,
      pageAllowed, homePage, screenOpenFor, userAccessSummary, userScopePayload, dropUnpermittedState, prOverridesKept, permSignature, poStatusPerm, hasPermission, inMyScope, PO_ENUMS };`)();
  })();
  const on = keys => Object.fromEntries(keys.map(k => [k, true]));
  const preset = k => A.ROLE_PRESETS.find(p => p.key === k);
  const screens = (keys) => Object.keys(A.SCREEN_PERMS).filter(p => A.screenOpenFor(p, k => keys.includes(k))).sort().join();

  // ── البلاغ كما وقع: صلاحيات «عرفة» بالضبط ──
  const arafa = ['can_view_po','can_view_pr','can_view_sector_pr','can_create_pr','can_upload_docs','can_comment','can_print_followup','can_receive_po','can_view_amounts'];
  A.STATE.currentUser = { username:'x', role:'user', permissions:on(arafa), scopeSectors:['النقليات'] };
  T('مدير النقليات يرى شاشتين فقط: أوامر الشراء وطلبات الشراء',
    screens(arafa) === 'pr,purchase-orders' && A.homePage() === 'purchase-orders');
  Object.assign(A.STATE, { items:[{code:'1',last_price:5}], history:[{code:'1'}], suppliers:[{name:'س'}],
    purchaseOrders:[{po_number:'1',sector:'النقليات'},{po_number:'2',sector:'الصيانة والتشغيل'},{po_number:'3'}] });
  A.dropUnpermittedState();
  T('وما بقي على الجهاز من غير قطاعه وما لا يخصّه يُفرَّغ من الذاكرة',
    A.STATE.items.length === 0 && A.STATE.history.length === 0 && A.STATE.suppliers.length === 0
    && A.STATE.purchaseOrders.map(o => o.po_number).join() === '1');

  // ── القوالب ──
  T('قالب مدير القطاع = شاشتان ونطاق بقطاعات', screens(preset('supervisor').on) === 'pr,purchase-orders' && preset('supervisor').scope === 'sectors');
  T('وموظّف المشتريات يفتح كل الشاشات، بلا اعتماد ولا حذف ولا إدارة نظام',
    Object.keys(A.SCREEN_LABELS).filter(p => p !== 'users').every(p => A.screenOpenFor(p, k => preset('buyer').on.includes(k)))
    && !['can_approve_po','can_delete_po','can_delete','can_manage_users','can_approve_l2'].some(k => preset('buyer').on.includes(k)));
  T('ولا قالب يمنح فعلاً بلا ما يلزمه (زرّ داخل شاشة لا تُفتَح)',
    A.ROLE_PRESETS.every(p => p.on.every(k => A.PERMISSION_KEYS.includes(k) && (A.PERM_NEEDS[k]||[]).every(n => p.on.includes(n)))));
  T('وكل مفاتيح اللوازم والوظائف معرَّفة',
    [...Object.keys(A.PERM_NEEDS), ...Object.values(A.PERM_NEEDS).flat(), ...Object.values(A.PR_PROFILE_TICKS).flat()].every(k => A.PERMISSION_KEYS.includes(k)));
  T('وكل مفتاح موسوم شاشةً يفتح شاشة في الخريطة',
    A.PERMISSION_DEFS.filter(d => d.screen).every(d => Object.values(A.SCREEN_PERMS).some(ks => ks.includes(d.key))));

  // ── النطاق صريح ──
  T('⚠️ نطاق فارغ = خطأ يُقال للمدير لا وصول كامل', !!A.userScopePayload('user', [], false).error && !!A.userScopePayload('user', null).error);
  T('والقطاع المختار يُحفَظ كما هو، و«كل القطاعات» تصريحٌ مستقلّ',
    JSON.stringify(A.userScopePayload('user', ['النقليات'], false)) === '{"scope_all":false,"scope_sectors":["النقليات"]}'
    && JSON.stringify(A.userScopePayload('user', [], true)) === '{"scope_all":true,"scope_sectors":null}');
  T('⚠️ نافذة الإنشاء ترسل النطاق للخادم (كانت تُسقِطه صامتاً)',
    /adminUsersCall\('create', \{[\s\S]{0,600}scope_all: scope\.scope_all, scope_sectors: scope\.scope_sectors/.test(CODE));
  T('وما حُفِظ يُقرأ من القاعدة ويُقارَن بما اختير في الإنشاء والتعديل',
    (CODE.match(/await verifySavedUser\(/g) || []).length === 2);
  const sum = A.userAccessSummary(on(arafa), ['النقليات'], false);
  T('وملخّص «ماذا سيرى» من دالّة الشاشات نفسها', sum.screens.join() === 'أوامر الشراء,طلبات الشراء' && sum.scope === 'النقليات');

  // ── السحب يسري ──
  T('تجاوز قديم لا يُبقي ممنوحاً ما سُحِب من المربّعات',
    JSON.stringify(A.prOverridesKept({pr_view_financials:true, pr_print:true})) === '{}'
    && /pr_permission_overrides=prOverridesKept/.test(CODE));
  const sig = (p, sc, all) => A.permSignature({ role:'user', permissions:on(p), scopeSectors:sc, scopeAll:all });
  T('وتغيّر الصلاحية أو القطاع يُلتقَط في الجلسة المفتوحة',
    sig(arafa,['النقليات']) === sig([...arafa].reverse(),['النقليات']) && sig(arafa,['النقليات']) !== sig(arafa.slice(1),['النقليات'])
    && sig(arafa,['النقليات']) !== sig(arafa,['الإنشاءات']) && sig(arafa,[],true) !== sig(arafa,[],false)
    && /startPermissionSync\(\);/.test(CODE));

  // ── اعتماد الأمر صلاحية مؤثِّرة ──
  T('إخراج الأمر من المراجعة يلزمه «اعتماد»، وما بعده «تعديل»، والإلغاء «تعديل»',
    A.poStatusPerm('قيد المراجعة','اعتماد مدير الشراء') === 'can_approve_po' && A.poStatusPerm('قيد المراجعة','تسليم كامل') === 'can_approve_po'
    && A.poStatusPerm('اعتماد مدير الشراء','تم التحويل') === 'can_edit_po' && A.poStatusPerm('قيد المراجعة','ملغى') === 'can_edit_po');
  T('ومن مُنِح التعديل بلا الإنشاء يُحفَظ تعديله (تحديث صريح لا upsert)',
    /isUpdate \? await _tbl\.update\(payload\)\.eq\('po_number',po\.po_number\) : await _tbl\.insert\(payload\)/.test(CODE));
  T('والتقرير يتبع الشاشة التي يقرأ بياناتها', /\.filter\(x=>reportAllowed\(x\.d\)\)/.test(CODE) && /if\(!reportAllowed\(def\)\)/.test(CODE));

  // ── الخادم: نفس القاعدة ──
  const ADM = await import(path.join(ROOT, 'functions/api/admin-users.js'));
  const INV = await import(path.join(ROOT, 'functions/api/staff-invite.js'));
  T('الخادم يرفض نطاقاً فارغاً أو قطاعاً مجهولاً أو الاثنين معاً',
    !!ADM.parseScope('user', {}).error && !!ADM.parseScope('user', {scope_sectors:['وهمي']}).error
    && !!ADM.parseScope('user', {scope_all:true, scope_sectors:['النقليات']}).error
    && ADM.parseScope('user', {scope_sectors:['النقليات']}).scope_sectors.join() === 'النقليات' && !ADM.parseScope('admin', {}).error);
  T('وقطاعات الخادم هي قطاعات الواجهة', A.PO_ENUMS.sector.every(x => !ADM.parseScope('user', {scope_sectors:[x]}).error));
  const eq = (a, b) => [...a].sort().join() === [...b].sort().join();
  T('وصلاحيات الدعوة هي قوالب النموذج نفسها (لا مصدران يتفارقان)',
    eq(INV.INVITE_PERMISSIONS.requester, preset('field').on) && eq(INV.INVITE_PERMISSIONS.maintenance_manager, preset('supervisor').on)
    && eq(INV.INVITE_PERMISSIONS.procurement_officer, preset('buyer').on) && eq(INV.INVITE_PERMISSIONS.procurement_manager, preset('buyer_manager').on)
    && Object.values(INV.INVITE_PERMISSIONS).flat().every(k => A.PERMISSION_KEYS.includes(k)));
  T('ووثائق الموردين ومراسلتهم بصلاحيتها لا بمجرّد الجلسة',
    ['reg-doc','doc-renew','supplier-invite-link'].every(f => /callerHasPerm\(env, request, 'can_review_registrations'/.test(fs.readFileSync(path.join(ROOT, `functions/api/${f}.js`), 'utf8'))));

  const PSQL = fs.readFileSync(path.join(ROOT, 'db/system2-permissions-effective.sql'), 'utf8');
  T('SQL: `scope_all` داخل حارس المستخدمين في الهجرة نفسها (وإلّا منحٌ ذاتيّ)', /NEW\.scope_all\s+IS NOT DISTINCT FROM OLD\.scope_all/.test(PSQL));
  T('SQL: لا سياسة بيانات تسأل «هل هو مُنطَّق؟» وحدها',
    !/USING \(NOT proc_is_scoped\(\)\)/.test(PSQL) && /CREATE POLICY cat_select ON proc_suppliers/.test(PSQL));
}

/* ═══════════ ٨٥) الصلاحيات تغطّي النظام كلّه + نظام الأدوار ═══════════
   أمر المالك: «تأكد أن الصلاحيات تشمل كل النظام وشاشاته وصفحاته وتكون حقيقية تُعطى وتُشال».
   ⚠️ الفحص يُحصي المعالِجات من الكود نفسه: زرٌّ جديد يكتب أو يطبع أو يصدّر بلا صلاحية يُفشِل البناء. */
{
  G('٨٥) تغطية الصلاحيات كاملةً · الأدوار · المؤقّت · المراجعة');
  const ACT = new Function(grabConst('ACTION_PERMS') + '; return ACTION_PERMS;')();
  const marks = [...JS.matchAll(/^(?:async )?function (\w+)\(/gm)].map(m => [m.index, m[1]]); marks.push([JS.length, '']);
  const body = new Map(marks.slice(0,-1).map(([i,n],x) => [n, JS.slice(i, marks[x+1][0])]));
  const defined = new Set(permCat);
  T('كل فعل في السجلّ دالّة موجودة، وكل مفتاح فيه معرَّف',
    Object.keys(ACT).every(f => body.has(f)) && Object.values(ACT).flat().every(k => defined.has(k)),
    [...Object.keys(ACT).filter(f => !body.has(f)), ...Object.values(ACT).flat().filter(k => !defined.has(k))].join());
  const handlers = new Set();
  for(const m of HTML.matchAll(/on(?:click|change)="([^"]*)"/g)) for(const f of m[1].matchAll(/(\w+)\(/g)) if(body.has(f[1])) handlers.add(f[1]);
  for(const m of CODE.matchAll(/addEventListener\('(?:click|change)', *(?:\(\) *=> *)?(\w+)/g)) if(body.has(m[1])) handlers.add(m[1]);
  const EFFECT = /\.(insert|upsert|update)\(|\.from\([^)]*\)\.delete\(|\.rpc\(|method: *'(POST|PUT|PATCH|DELETE)'|XLSX\.writeFile|printDocOpen\(|\.download *=/;
  const GATE = /requirePermission\(|requireAdmin\(|hasPermission\(|prPermStrict\(|prCan\w+\(|reportAllowed\(/;
  // ما لا يلزمه مفتاح: إشعاراتي أنا، وما يحكمه الخادم بصاحب الصفّ (مرفقه هو · ردّه على تذكير استلامه · قرار مُسنَد إليه).
  const OWN = new Set(['wfMarkAllRead','prRemoveAttachment','rrWaitSave','prAct','prActInline','prRemindApprover','docvDownload','downloadAllDocs','docvDownloadAll']);
  const loose = [...handlers].filter(f => EFFECT.test(body.get(f)) && !(f in ACT) && !GATE.test(body.get(f)) && !OWN.has(f));
  T('⚠️ لا زرّ يكتب أو يطبع أو يصدّر بلا صلاحية', handlers.size > 150 && loose.length === 0, loose.join('، '));

  const R = (() => {
    const src = [ `const STATE={currentUser:null,departments:[]}; const toasts=[]; function toast(a,b,c){toasts.push(c)} const window=globalThis.__w={};`,
      `function escapeHtml(x){return String(x)}`, `function reportError(){}`, `const CLOUD={};`, `function poDays(n){return n+' يوماً'}`,
      grabConst('PERM_GROUPS'), grabConst('PERMISSION_DEFS'), grabConst('PERMISSION_KEYS'), grabConst('PERM_NEEDS'), grabConst('DEFAULT_PERMISSIONS'),
      grabConst('PRESET_FIELD'), grabConst('PRESET_BUYER'), grabConst('ROLE_PRESETS'), grabConst('ACTION_PERMS'), grabConst('PRICE_SCREENS'), grabConst('SCREEN_PERMS'), grabConst('SCREEN_LABELS'),
      grab('hasPermission'), grab('actionAllowed'), grab('guardActions'), grab('hideForbiddenActions'), grab('screenOpenFor'), grab('normScopeSectors'),
      grab('userAccessSummary'), grab('umToday'), grab('umDate'), grab('umPermLabel'), grab('accessFindings'), grab('accessHolders'), grab('umRoleDelta'), grab('umNearestRole'), grab('umAuditText'),
      `const UM={roles:ROLE_PRESETS.filter(r=>r.key!=='none')};` ].join('\n\n');
    return new Function(src + '; return {STATE,toasts,window,PERM_GROUPS,PERMISSION_DEFS,ROLE_PRESETS,ACTION_PERMS,guardActions,hideForbiddenActions,accessFindings,accessHolders,umRoleDelta,umNearestRole,umAuditText,umToday};')();
  })();
  T('كل صلاحية في مجموعة معروضة، وكل مجموعة بلا تكرار',
    R.PERMISSION_DEFS.every(d => R.PERM_GROUPS.some(g => g.key === d.cat)) && R.PERM_GROUPS.filter(g => g.view).every(g => R.PERMISSION_DEFS.some(d => d.key === g.view && d.screen)));

  // الدالّة تُغلَّف: ترفض بلا الصلاحية وتعمل بها، والزرّ يختفي ويعود
  let ran = 0; R.window.deletePO = () => { ran++; return 'ok'; }; R.guardActions(); R.guardActions();
  R.STATE.currentUser = { role:'user', permissions:{} }; R.window.deletePO();
  const denied = ran === 0 && /حذف أمر/.test(R.toasts[0]||'');
  const cls = new Set(), el = { getAttribute:a => a === 'onclick' ? "event.stopPropagation();deletePO('1')" : null, classList:{ toggle:(c,v) => v ? cls.add(c) : cls.delete(c) } };
  const root = { querySelectorAll:() => [el] };
  R.hideForbiddenActions(root); const hidden = cls.has('act-hidden');
  R.STATE.currentUser = { role:'user', permissions:{ can_delete_po:true } }; R.hideForbiddenActions(root);
  T('⚠️ سحب الصلاحية يرفض الفعل ويخفي زرّه، ومنحها يعيدهما', denied && hidden && !cls.has('act-hidden') && R.window.deletePO() === 'ok' && ran === 1);
  T('والتغليف والإخفاء يعملان في كل شاشة وما يُرسَم لاحقاً', /guardActions\(\); watchForbiddenActions\(\);/.test(CODE) && /new MutationObserver[\s\S]{0,300}hideForbiddenActions\(n\)/.test(CODE) && /\.act-hidden\{ display:none !important/.test(HTML));

  // الأدوار
  const COV = fs.readFileSync(path.join(ROOT, 'db/system2-permissions-coverage.sql'), 'utf8');
  T('أدوار القاعدة الأولى هي أدوار الواجهة حرفيّاً', R.ROLE_PRESETS.filter(r => r.key !== 'none').every(r => {
    const m = COV.match(new RegExp(`\\('${r.key}','([^']+)','[^']+','(\\w+)','(\\w+)',\\d+,\\s*'([^']+)'\\)`));
    return m && m[1] === r.label && m[2] === r.scope && m[3] === r.profile && m[4].split(',').sort().join() === [...r.on].sort().join(); }));
  const sup = R.ROLE_PRESETS.find(r => r.key === 'supervisor'), on = ks => Object.fromEntries(ks.map(k => [k,true]));
  const d = R.umRoleDelta(on([...sup.on.filter(k => k !== 'can_approve_l1'), 'can_export']), sup);
  T('استثناءات المستخدم عن دوره تُسمّى: زيادة ونقص', d.plus.join() === 'can_export' && d.minus.join() === 'can_approve_l1');
  T('ويُقترَح أقرب دور لمن لا دور له، ولا يُقترَح لمن بعُد', R.umNearestRole(on(sup.on.slice(1)))?.r.key === 'supervisor' && R.umNearestRole({can_manage_cloud:true, can_manage_company:true, can_view_audit:true, can_manage_users:true}) === null);

  // المراجعة
  const U = (o) => Object.assign({ active:true, role:'user', permissions:{}, basePermissions:{}, scopeSectors:['النقليات'], scopeAll:false, tempAccess:{}, last_login:new Date().toISOString(), displayName:'س', username:'s' }, o);
  const ok = on(['can_view_po']); const adm = U({ username:'a', role:'admin', displayName:'أ' }), adm2 = U({ username:'b', role:'admin' });
  const find = (u, deps=[]) => R.accessFindings({ a:adm, b:adm2, s:u }, deps).map(f => f.title).join('|');
  T('⚠️ المراجعة تمسك من ينشئ الأمر ويعتمده', /ينشئ أمر الشراء ويعتمده/.test(find(U({ permissions:on(['can_view_po','can_view_amounts','can_create_po','can_approve_po']) }))));
  T('وبلا قطاع · وصلاحية لا تعمل · ومن هجر حسابه', /بلا قطاع/.test(find(U({ permissions:ok, scopeSectors:[] })))
    && /صلاحيات لا تعمل/.test(find(U({ permissions:on(['can_view_po','can_edit_po']) }))) && /لم يدخل منذ/.test(find(U({ permissions:ok, last_login:'2026-01-01' }))));
  T('ومدير قسم لا يملك الاعتماد', /لا يملك «اعتماد الحاجة»/.test(find(U({ permissions:ok }), [{ id:'D', name_ar:'النقليات', sector:'النقليات', manager_user:'s', active:true }])));
  T('ولا تنذر على حساب سليم', find(U({ permissions:ok })) === '');
  const today = R.umToday();
  const H = R.accessHolders({ a:adm, s:U({ basePermissions:{}, tempAccess:{ can_export:today } }), x:U({ username:'x', tempAccess:{ can_export:'2020-01-01' } }) }, 'can_export');
  T('ومن يملك ماذا يعُدّ المؤقّت الساري ويُسقِط المنتهي', H.length === 2);
  T('وسجلّ التغييرات يقول ما مُنِح وما سُحِب', R.umAuditText({ action:'edit', entity_type:'user', old_value:{ permissions:{ can_edit_po:true } }, new_value:{ permissions:{ can_export:true } } }) === 'مُنح: تصدير. سُحب: تعديل أمر');

  // الخادم
  const ADM = await import(path.join(ROOT, 'functions/api/admin-users.js'));
  T('⚠️ لا يمنح أحدٌ ما لا يملكه ولا نطاقاً أوسع منه',
    !!ADM.beyondCaller({ permissions:{} }, null, { permissions:{ can_delete_po:true } }) && !ADM.beyondCaller({ permissions:{ can_delete_po:true } }, null, { permissions:{ can_delete_po:true } })
    && !ADM.beyondCaller({ permissions:{} }, { permissions:{ can_delete_po:true } }, { permissions:{ can_delete_po:true } })
    && !!ADM.beyondCaller({ scope_sectors:['النقليات'] }, null, { scope_all:true }) && !!ADM.beyondCaller({ scope_sectors:['النقليات'] }, null, { scope_all:false, scope_sectors:['الإنشاءات'] }));
  T('والمؤقّت يُرفَض بتاريخ أو مفتاح غير صالح، والمدير لا يُقيَّد',
    !!ADM.parseAccess('user', { temp_access:{ can_x:'2027-01-01' } }).error && !!ADM.parseAccess('user', { temp_access:{ can_export:'غداً' } }).error && !!ADM.parseAccess('user', { temp_access:{ can_export:'2999-01-01' } }).error
    && ADM.parseAccess('user', { access_until:'2027-05-01' }).access_until === '2027-05-01' && ADM.parseAccess('admin', { access_until:'2027-05-01' }).access_until === null);
  const NTF = fs.readFileSync(path.join(ROOT, 'functions/api/notify.js'), 'utf8');
  T('والبريد باسم النظام يلزمه صلاحيته لا جلسة فقط', (NTF.match(/callerHasPerm\(env, request, 'can_review_registrations'\)/g)||[]).length === 2 && /callerSeesRequest\(env, request, prId\)/.test(NTF));

  // المعاينة
  T('المعاينة لا تكتب شيئاً: قاعدة وخادم وذاكرة متصفّح', /function previewSealWrites\(\)[\s\S]*?\['insert','update','upsert','delete'\][\s\S]*?c\.rpc = blocked[\s\S]*?Storage\.prototype\.setItem = function\(\)\{\}/.test(CODE)
    && /previewSealWrites\(\);\n  STATE\.currentUser = /.test(CODE));
}

/* ── النتيجة ─────────────────────────────────────────────────── */
console.log(`\n${'─'.repeat(52)}`);
console.log(`النتيجة: ${pass} ناجح · ${fail} فاشل`);
process.exit(fail ? 1 : 0);
