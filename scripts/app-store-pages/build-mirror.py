# Builds the two mirror copies the App Store captures use: app-en.html and app-fr.html (the app's own
# Localizable.xcstrings applied to every text node), both with the extra sample data in hooks.js.
import json, re, sys, pathlib
root = pathlib.Path(__file__).resolve().parents[2]
work = root / '.context/app-store-pages'
work.mkdir(parents=True, exist_ok=True)
cat = json.load(open(root / 'FitFight/Localizable.xcstrings'))['strings']
TOK = re.compile(r'%(?:(\d+)\$)?(lld|ld|d|@|\.?\d*f|%)')

def forms(entry, lang, key):
    loc = entry.get('localizations', {}).get(lang)
    if loc is None:
        return {'_': key} if lang == 'en' else None
    if 'variations' in loc:
        pl = loc['variations'].get('plural', {})
        return {k: v['stringUnit']['value'] for k, v in pl.items() if 'stringUnit' in v}
    return {'_': loc['stringUnit']['value']}

exact, pats = {}, []
def add(en, fr):
    if not en or not fr or en == fr and '%' not in en:
        return
    if '%' not in en:
        exact[en] = fr
        return
    seq = 0; src = ''; pos = 0; order = []
    for m in TOK.finditer(en):
        src += re.escape(en[pos:m.start()]); pos = m.end()
        if m.group(2) == '%': src += '%'; continue
        seq += 1; idx = int(m.group(1) or seq); order.append(idx)
        src += r'([+−\-]?[\d,.]+)' if m.group(2) != '@' else '(.+?)'
    src += re.escape(en[pos:])
    seq = 0; out = []; pos = 0
    for m in TOK.finditer(fr):
        out.append(['t', fr[pos:m.start()]]); pos = m.end()
        if m.group(2) == '%': out.append(['t', '%']); continue
        seq += 1; idx = int(m.group(1) or seq)
        out.append(['a', order.index(idx) if idx in order else 0, m.group(2) != '@'])
    out.append(['t', fr[pos:]])
    pats.append([src.replace('\\ ', ' '), out, len(en)])

for key, entry in cat.items():
    en, fr = forms(entry, 'en', key), forms(entry, 'fr', key)
    if not fr: continue
    if en is None: en = {'_': key}
    if '_' in en and '_' in fr: add(en['_'], fr['_'])
    elif '_' in fr:
        for v in en.values(): add(v, fr['_'])
    else:
        for k, v in en.items():
            add(v, fr.get(k) or fr.get('other') or next(iter(fr.values())))
        if '_' in en: add(en['_'], fr.get('other'))

extra = json.load(open(pathlib.Path(__file__).with_name('fr-extra.json')))
exact.update(extra)
pats.sort(key=lambda p: -p[2])
shim = (pathlib.Path(__file__).with_name('fr-shim.js')).read_text()
html = (root / 'docs/design/source/kit/app.html').read_text()
loop = 'for (const hook of DATA_HOOKS) hook(data, scenario);'
assert html.count(loop) == 1
html = html.replace(loop, loop + ' globalThis.__AFTER_HOOK && globalThis.__AFTER_HOOK(data, scenario);')
hooks = (pathlib.Path(__file__).with_name('hooks.js')).read_text()
base = f'<base href="file://{root}/docs/design/source/kit/">'
html = html.replace('<head>', '<head>' + base + f'<script>{hooks}</script>', 1)
en = html + ''
rx = json.load(open(pathlib.Path(__file__).with_name('fr-extra-rx.json')))
inject = f'<script>window.__FR={json.dumps({"exact": exact, "pats": [p[:2] for p in pats], "rx": rx}, ensure_ascii=False)};</script><script>{shim}</script>'
html = html.replace('</body>', inject + '</body>') if '</body>' in html else html + inject
(work / 'app-fr.html').write_text(html)
(work / 'app-en.html').write_text(en)
print('exact', len(exact), 'patterns', len(pats), '->', work)
