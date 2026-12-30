"""Integrity checks for the Logix items package (stdlib only).
Run:  python3 -I audit-output/logix-items/validate.py   -> exits 1 on any failure."""
import csv, os, re, sys, collections
D = os.path.dirname(os.path.abspath(__file__))
def rd(n):
    with open(os.path.join(D, n), encoding='utf-8-sig') as f: return list(csv.reader(f))
items, src, mp, mg, kp, ad, ex = (rd(n) for n in ('items.csv','source-items.csv','mapping.csv','merges.csv','keep-separate.csv','added.csv','extra-units.csv'))
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)
H = items[0]; I = items[1:]; S = src[1:]; M = mp[1:]
check(H == src[0], 'items.csv keeps the exact ERP column layout (15 columns)')
codes = [r[0] for r in I]
check(len(codes) == len(set(codes)), f'new codes unique ({len(codes)})')
check(all(re.fullmatch(r'[A-Z]{3}-\d{4}', c) for c in codes), 'every new code is PFX-NNNN')
pref = collections.defaultdict(set)
for r in I: pref[r[0][:3]].add(r[4])
check(all(len(v) == 1 for v in pref.values()), 'one prefix per category, one category per prefix')
cats = collections.defaultdict(set)
for r in I: cats[r[4]].add(r[0][:3])
check(all(len(v) == 1 for v in cats.values()), 'no category split across prefixes')
for p in pref:
    nums = sorted(int(c[4:]) for c in codes if c.startswith(p))
    if nums != list(range(1, len(nums) + 1)): check(False, f'{p} numbering contiguous 1..N'); break
else: check(True, 'numbering contiguous 0001..N within every prefix')
srcc = [r[0] for r in S]
check(len(srcc) == len(set(srcc)) == 2162, 'source has 2162 unique codes')
check(sorted(r[0] for r in M) == sorted(srcc), 'mapping covers every source code exactly once')
cs = set(codes)
check(all(r[4] in cs for r in M), 'every mapped new code exists in items.csv')
kept = [r for r in M if r[6].startswith('يبقى')]; merged = [r for r in M if r[6].startswith('دُمج')]
check(len(set(r[4] for r in kept)) == len(kept), 'each kept source item owns a distinct new code')
canon = {r[0]: r[4] for r in kept}
check(all(r[6].split('دُمج في ')[1] in canon and canon[r[6].split('دُمج في ')[1]] == r[4] for r in merged), 'merged items point at a kept item and share its new code')
check(len(I) == len(kept) + len(ad) - 1, f'items = kept ({len(kept)}) + added ({len(ad)-1})')
def fold(s):
    s = re.sub('[\u064B-\u0652\u0640]', '', s.lower())
    for a, b in [('أ','ا'),('إ','ا'),('آ','ا'),('ة','ه'),('ى','ي'),('ئ','ي'),('ؤ','و')]: s = s.replace(a, b)
    s = re.sub(r'\bال', '', s); return re.sub(r'[^\w]', '', s)
names = collections.Counter(fold(r[1]) for r in I)
check(all(v == 1 for v in names.values()), 'no two items share a name (ignoring hamza/taa/ال/spaces/punctuation)')
check(not any(re.search(r'[\uFB50-\uFDFF\uFE70-\uFEFF]', r[1]) for r in I), 'no Arabic presentation-form glyphs in names')
check(not any(re.search(r'[٠-٩۰-۹]', r[1]) for r in I), 'digits normalised to 0-9')
check(all(r[1].strip() and r[4].strip() and r[9].strip() for r in I), 'every item has name, category and unit')
base = {r[0]: r[9] for r in I}
E = ex[1:]
check(all(r[0] in base for r in E), 'extra units reference existing items')
check(all(r[1] != base[r[0]] for r in E), 'extra unit differs from the base unit')
check(len({(r[0], r[1]) for r in E}) == len(E), 'one row per (item, extra unit)')
mrows = mg[1:]
grp = collections.defaultdict(set)
for r in mrows: grp[r[0]].add(r[1])
check(all(len(v) == 1 for v in grp.values()), 'every merge group maps to a single new code')
check(len([r for r in mrows if r[7] == 'يُدمج']) == len(merged), 'merge log matches mapping')
addn = {r[0] for r in ad[1:]}
check(addn <= cs and not (addn & set(r[4] for r in kept)), 'added items have their own new codes')
print('\n' + ('ALL CHECKS PASSED' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
