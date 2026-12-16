"""librejs.py — what GNU LibreJS needs from a Carino site, for apply.py and check.py.

LibreJS runs a script only when it can tell the script is free software:

  - an external script (<script src>, a worker, a module, anything a script loads)
    needs a row in the site's jslicense.html, a "JavaScript License Web Labels"
    page (<table id="jslicense-labels1">), which each page links to with
    rel="jslicense". On Carino's pages that link sits in the Licence block
    (<div data-carino-licence hidden>, which carino-navbar.js shows in its About
    window's Licence tab); LibreJS finds it there and moves it up before the
    first script itself. A page with no navbar has <link rel="jslicense"> in
    its <head> instead.
  - an inline <script> needs "// @license magnet:… <licence>" at its start and
    "// @license-end" at its end.
  - an on*= attribute (onclick="…") is JavaScript too, and is not labelled
    by either: pages use data-* attributes and listeners in a labelled script.

apply.py writes jslicense.html from every script the repository serves for the
site (git ls-files: tests, node_modules and the desktop apps left out), so a
script a page loads indirectly (carino-clock.js through the navbar,
carino-html2canvas.js through carino-pdf.js, a worker, an ES module) is covered
without being traced. Each script takes:

  - a shared carino-*.js file: the licence of its canonical repository, as
    propagate.sh names it (Branding's are MIT, the rest AGPL);
  - a vendored library (vendor/, carino-html2canvas.js): its upstream licence
    and a link to the release it came from, from jslicense.json; one missing
    there is reported, never guessed;
  - anything else: the site's own licence (LICENSE or COPYING at the
    repository root, or sites.json "license" where there is none).

Standard library only.
"""
import html
import json
import posixpath
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent

# The licences LibreJS knows (its common/license_definitions.json), by the
# identifier it matches a Web Labels row against: licence page, magnet link
# for inline scripts, name for people.
LICENCES = {
    'AGPL-3.0': ('http://www.gnu.org/licenses/agpl-3.0.html',
                 'magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt',
                 'GNU Affero General Public License, version 3'),
    'GPL-3.0': ('http://www.gnu.org/licenses/gpl-3.0.html',
                'magnet:?xt=urn:btih:1f739d935676111cfff4b4693e3816e664797050&dn=gpl-3.0.txt',
                'GNU General Public License, version 3'),
    'LGPL-3.0': ('http://www.gnu.org/licenses/lgpl-3.0.html',
                 'magnet:?xt=urn:btih:0ef1b8170b3b615170ff270def6427c317705f85&dn=lgpl-3.0.txt',
                 'GNU Lesser General Public License, version 3'),
    'Expat': ('http://www.jclark.com/xml/copying.txt',
              'magnet:?xt=urn:btih:d3d9a9a6595521f9666a5e94cc830dab83b65699&dn=expat.txt',
              'MIT (Expat) licence'),
    'Apache-2.0': ('http://www.apache.org/licenses/LICENSE-2.0',
                   'magnet:?xt=urn:btih:8e4f440f4c65981c5bf93c76d35135ba5064d8b7&dn=apache-2.0.txt',
                   'Apache License 2.0'),
    'MPL-2.0': ('http://www.mozilla.org/MPL/2.0',
                'magnet:?xt=urn:btih:3877d6d54b3accd4bc32f8a48bf32ebc0901502a&dn=mpl-2.0.txt',
                'Mozilla Public License 2.0'),
    'BSD-3-Clause': ('http://opensource.org/licenses/BSD-3-Clause',
                     'magnet:?xt=urn:btih:c80d50af7d3db9be66a4d0a86db0286e4fd33292&dn=bsd-3-clause.txt',
                     'BSD 3-Clause licence'),
    'BSD-2-Clause': ('http://www.freebsd.org/copyright/freebsd-license.html',
                     'magnet:?xt=urn:btih:87f119ba0b429ba17a44b4bffcab33165ebdacc0&dn=freebsd.txt',
                     'BSD 2-Clause licence'),
    'ISC': ('https://www.isc.org/downloads/software-support-policy/isc-license/',
            'magnet:?xt=urn:btih:b8999bbaf509c08d127678643c515b9ab0836bae&dn=ISC.txt', 'ISC licence'),
    'Zlib': ('https://www.zlib.net/zlib_license.html',
             'magnet:?xt=urn:btih:922bd98043fa3daf4f9417e3e8fec8406b1961a3&dn=zlib.txt', 'zlib licence'),
}
GNU = ('AGPL-3.0', 'GPL-3.0', 'LGPL-3.0')

# Not served to a browser, or not part of the site: never labelled.
NOT_SERVED = re.compile(r'(^|/)(node_modules|tests?|desktop|src-tauri|\.forgejo|\.github)/|\.test\.m?js$|(^|/)LICENSE[^/]*$')
VENDORED = re.compile(r'(^|/)vendor/|(^|/)carino-html2canvas\.js$')
SCRIPT_TAG = re.compile(r'<script(\s[^>]*)?>([\s\S]*?)</script\s*>', re.I)
NOT_JS = re.compile(r'\btype\s*=\s*["\']?(?!(?:text|application)/(?:java|ecma)script|module)[^"\'\s>]+', re.I)
HANDLER = re.compile(r'<[a-zA-Z][^>]*?\son[a-z]+\s*=', re.S)
RUNS_JS = re.compile(r'<script\b(?![^>]*\btype\s*=\s*["\']?application/(?:ld\+)?json)', re.I)
LINK = re.compile(r'<(?:a|link)\b[^>]*\brel="jslicense"', re.I)
ABOUT = re.compile(r'<div\s+data-carino-about\b[^>]*>(.*?)</div>', re.S)


def git_files(repo_root, sub=''):
    """Tracked files plus new ones not ignored, relative to the site's folder."""
    out = subprocess.run(['git', '-C', str(repo_root), 'ls-files', '--cached', '--others', '--exclude-standard']
                         + ([sub] if sub else []), capture_output=True, text=True).stdout.split('\n')
    return sorted(f[len(sub) + 1:] if sub else f for f in out if f)


def site_licence(repo_root, site):
    """(identifier, label) for the site's own code: sites.json "license" first,
    then the LICENSE or COPYING file at the repository root. GNU licences are
    "-or-later" when the README says so. None when there is no licence."""
    text = ''
    for name in ('LICENSE', 'COPYING', 'LICENSE.md', 'LICENSE.txt'):
        if (repo_root / name).is_file():
            text = (repo_root / name).read_text(encoding='utf-8', errors='ignore')[:600]
            break
    ident = site.get('license')
    if not ident:
        if 'GNU AFFERO GENERAL PUBLIC LICENSE' in text:
            ident = 'AGPL-3.0'
        elif 'GNU LESSER GENERAL PUBLIC LICENSE' in text:
            ident = 'LGPL-3.0'
        elif 'GNU GENERAL PUBLIC LICENSE' in text and 'Version 3' in text:
            ident = 'GPL-3.0'
        elif text.lstrip().startswith('MIT License') or 'Permission is hereby granted, free of charge' in text:
            ident = 'Expat'
        elif 'Mozilla Public License Version 2.0' in text:
            ident = 'MPL-2.0'
        elif 'Apache License' in text and 'Version 2.0' in text:
            ident = 'Apache-2.0'
    ident = ident.removesuffix('-or-later').removesuffix('-only') if ident else None
    if ident not in LICENCES:
        return None
    readme = (repo_root / 'README.md').read_text(encoding='utf-8', errors='ignore') \
        if (repo_root / 'README.md').is_file() else ''
    later = ident in GNU and (bool(re.search(r'\bv?3(?:\.0)? or later|-3\.0-or-later', readme))
                              or str(site.get('license', '')).endswith('-or-later'))
    return ident, ident + ('-or-later' if later else '')


def shared_sources(repos):
    """{file name: canonical repository} for the shared carino-* files, read from
    propagate.sh's *_SRC="Repo/file" lines."""
    text = (repos / 'Carino-Systems' / 'propagate.sh').read_text(encoding='utf-8')
    return {Path(p).name: p.split('/')[0] for p in re.findall(r'^\w+_SRC="([^"]+)"', text, re.M)}


def registry():
    """jslicense.json: the vendored libraries, each {"files": [site-relative
    paths], "name", "version", "licences": [identifiers], "source": URL}, with
    "sites": [dirs] when the same path holds different releases in different sites."""
    return json.loads((HERE / 'jslicense.json').read_text(encoding='utf-8'))['vendored']


def vendored(site, path, reg):
    for entry in reg:
        if path in entry['files'] and (not entry.get('sites') or site['dir'] in entry['sites']):
            return entry
    return None


def scripts(files, root=None):
    """Every .js and .mjs file served, plus any other file a page loads with
    <script src> (MusicGrid's catalog.json is JavaScript)."""
    out = [f for f in files if f.endswith(('.js', '.mjs')) and not NOT_SERVED.search(f)]
    if root is not None:
        have = set(files)
        for page in pages(files, None):
            text = (Path(root) / page).read_text(encoding='utf-8', errors='ignore')
            for src in re.findall(r'<script\b[^>]*\ssrc="([^"]+)"', text):
                src = src.split('?')[0].split('#')[0]
                if re.match(r'[a-z]+:|//', src):
                    continue
                f = posixpath.normpath(posixpath.join(posixpath.dirname(page), src)).lstrip('/')
                if f in have and f not in out and not NOT_SERVED.search(f):
                    out.append(f)
    return out


def pages(files, mark):
    """The site's own HTML pages: not tests, not generated (404.html, jslicense.html)."""
    return [f for f in files if f.endswith('.html') and not NOT_SERVED.search(f) and not VENDORED.search(f)
            and Path(f).name not in ('404.html', 'jslicense.html')]


def labels(site, repos, root, files):
    """([(script, [(licence id, label)], source href, source text)], problems)."""
    repo_root = repos / site['dir'].split('/')[0]
    own = site_licence(repo_root, site)
    if not own:
        return [], ['no LICENSE or COPYING at the repository root, and no sites.json "license"']
    shared, reg = shared_sources(repos), registry()
    licences, rows, problems = {}, [], []
    for f in scripts(files, root):
        name = Path(f).name
        lib = vendored(site, f, reg)
        if lib:
            rows.append((f, [(l, l) for l in lib['licences']], lib['source'], f'{lib["name"]} {lib["version"]}'))
        elif VENDORED.search(f):
            problems.append(f'{f}: vendored, but not in jslicense.json')
        elif name in shared and f == name:
            if shared[name] not in licences:
                licences[shared[name]] = site_licence(repos / shared[name], {})
            lic = licences[shared[name]]
            if not lic:
                problems.append(f'{f}: {shared[name]}, its canonical repository, has no licence')
                continue
            rows.append((f, [lic], f, f))
        else:
            rows.append((f, [own], f, f))
    # Own scripts first in the order they sort, then the shared ones, then the libraries.
    rank = lambda r: (2 if r[2].startswith('http') else 1 if Path(r[0]).name in shared else 0, r[0])
    return sorted(rows, key=rank), problems


def table_rows(rows):
    a = lambda href, text: f'<a href="{html.escape(href, quote=True)}">{html.escape(text)}</a>'
    return '\n'.join(
        f'      <tr><td>{a(f, f)}</td><td>{" ".join(a(LICENCES[i][0], label) for i, label in lics)}</td>'
        f'<td>{a(src, text)}</td></tr>' for f, lics, src, text in rows)


def inline_problems(page):
    """Inline scripts without @license … @license-end, by their first line."""
    own = None
    bad = []
    for m in SCRIPT_TAG.finditer(page):
        attrs, body = m.group(1) or '', m.group(2)
        if re.search(r'\ssrc\s*=', attrs) or NOT_JS.search(attrs) or not body.strip():
            continue
        if not re.match(r'\s*// @license magnet:\?xt=urn:btih:[0-9a-f]{40}&dn=[\w.-]+ \S+', body) \
                or not re.search(r'// @license-end\s*$', body):
            bad.append(body.strip().split('\n')[0][:60])
    return bad


def csp_problems(page):
    """Inline scripts a Content-Security-Policy meta tag pins by sha256 but no
    longer matches: adding the @license lines changes a script's hash."""
    import base64
    import hashlib
    csp = re.search(r'<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]*)"', page, re.I)
    if not csp or "'sha256-" not in csp.group(1):
        return []
    bad = []
    for m in SCRIPT_TAG.finditer(page):
        attrs, body = m.group(1) or '', m.group(2)
        if re.search(r'\ssrc\s*=', attrs) or NOT_JS.search(attrs) or not body.strip():
            continue
        h = base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode()
        if f"'sha256-{h}'" not in csp.group(1):
            bad.append(f'sha256-{h}')
    return bad


def handlers(page):
    """on*= attributes in the page's markup (not inside script bodies or comments)."""
    markup = re.sub(r'<!--.*?-->', '', SCRIPT_TAG.sub('', page), flags=re.S)
    return [m.group(0)[-40:] for m in HANDLER.finditer(markup)]


def inline_wrap(body, ident, label):
    """An inline script's body with the @license comments around it."""
    indent = re.search(r'\n([ \t]*)\S', body)
    indent = indent.group(1) if indent else ''
    end = re.search(r'\n([ \t]*)$', body)
    tail = '\n' + (end.group(1) if end else '')
    return f'\n{indent}// @license {LICENCES[ident][1]} {label}\n' + body.strip('\n').rstrip() \
        + f'\n{indent}// @license-end{tail}'
