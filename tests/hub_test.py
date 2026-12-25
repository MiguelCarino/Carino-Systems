#!/usr/bin/env python3
"""The hub's browser tests: carino.systems in headless Chromium, with Playwright.

    python3 tests/hub_test.py             serve this checkout and test it
    python3 tests/hub_test.py --only sys  only the tests whose name has "sys"
    python3 tests/hub_test.py --base URL  test a page that is already served

Every request to another host is blocked, so the result never depends on the
network: Sys. Status's network rows read "--" or an error, which is fine; a
script error is not. Each test opens its own browser context; the run exits 1
if any test fails.

Needs: pip install -r tests/requirements.txt && python3 -m playwright install chromium
(CI: .forgejo/workflows/ci.yml.)
"""
import functools
import http.server
import json
import re
import socketserver
import sys
import threading
import time
import traceback
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LOCALES = ['es', 'pt-BR', 'ja', 'ru']
SIZES = {'desktop': (1920, 1080), 'laptop': (1280, 800), 'tablet': (820, 1180), 'phone': (390, 844)}
TOOLS = json.loads((ROOT / 'assets/json/tools.json').read_text(encoding='utf-8'))['tools']
TABS = ['all', 'infrastructure', 'health', 'multimedia', 'tools']
# The deck's slides below the hero, in order, and the principles that can be held.
SLIDES = ['home', 'why', 'core', 'explore']
HELD = {'files': ('0', '3'), 'intranet': ('1', '6'), 'source': ('anyone', 'one vendor'), 'ai': ('none', 'all of them')}
# The rows Sys. Status must have, by id.
STATUS_ROWS = ['lastCheck', 'ipv4', 'ipv6', 'pingVal', 'jitterVal', 'sysSpeed', 'loadPing', 'sysCPU', 'sysGPU', 'sysScreen',
               'sysRefresh', 'sysColour', 'sysVideo', 'sysScreens', 'sysInputs', 'sysDevices', 'topsGPU', 'topsCPU', 'topsMem',
               'topsNPU', 'topsAI', 'sysClient', 'sysClock', 'sysZone', 'sysLang', 'sysStorage', 'sysPrivacy']

TESTS = []
def test(fn):
    TESTS.append(fn)
    return fn


class Page:
    """One browser context and page, with every outside request blocked and
    every page error and failed local request collected."""
    def __init__(self, browser, base, size='laptop', theme='gold', lang='en', motion=False, js=True, perms=(), scale=1):
        w, h = SIZES[size]
        self.ctx = browser.new_context(viewport={'width': w, 'height': h}, reduced_motion='no-preference' if motion else 'reduce',
                                       java_script_enabled=js, permissions=list(perms), device_scale_factor=scale)
        self.ctx.add_init_script(f"try{{localStorage.setItem('carino-theme','{theme}');"
                                 f"{'' if motion else 'sessionStorage.setItem(`carino-intro`,`1`);'}}}catch(e){{}}")
        host = urlparse(base).netloc
        self.ctx.route('**/*', lambda r: r.continue_() if urlparse(r.request.url).netloc == host else r.abort())
        self.p = self.ctx.new_page()
        self.errors, self.bad = [], []
        self.p.on('pageerror', lambda e: self.errors.append(str(e)))
        self.p.on('response', lambda r: self.bad.append(f'{r.status} {r.url}') if r.status >= 400 and urlparse(r.url).netloc == host else None)
        self.base, self.lang = base, lang

    def go(self, path=''):
        sep = '&' if '?' in path else '?'
        url = self.base + (path if self.lang == 'en' else re.sub(r'^([^#]*)', lambda m: m.group(1) + (sep if m.group(1) else '?') + 'lang=' + self.lang, path, count=1))
        self.p.goto(url, wait_until='networkidle')
        self.p.wait_for_timeout(400)
        return self

    def js(self, expr, arg=None):
        return self.p.evaluate(expr, arg) if arg is not None else self.p.evaluate(expr)

    def clean(self):
        assert not self.errors, 'page errors: ' + '; '.join(self.errors)
        assert not self.bad, 'failed requests: ' + '; '.join(self.bad)

    def close(self):
        self.ctx.close()


def cards(pg):
    return pg.js("[...document.querySelectorAll('#grid .sw-card')].map(c => ({ slug: c.dataset.slug, name: c.querySelector('.sw-name').textContent,"
                 " href: c.getAttribute('href'), runs: c.querySelector('.sw-runs').textContent, hit: c.classList.contains('hit') }))")


def tab(pg):
    return pg.js("(document.querySelector('.sw-tab[aria-selected=true]') || {}).dataset?.tab || null")


# ── the page ──

@test
def loads_clean_at_every_size_and_theme(b, base):
    for size in SIZES:
        for theme in ('gold', 'color'):
            pg = Page(b, base, size, theme).go()
            assert pg.js("document.documentElement.getAttribute('data-carino-theme')") == theme
            assert len(cards(pg)) == len(TOOLS), f'{size}/{theme}: {len(cards(pg))} cards for {len(TOOLS)} tools'
            # nothing wider than the screen
            over = pg.js("document.documentElement.scrollWidth - innerWidth")
            assert over <= 1, f'{size}/{theme}: page is {over}px wider than the screen'
            pg.clean(); pg.close()


@test
def the_form_sends_from_the_page(b, base):
    """Would you like a hand?: Send posts the message to shop.carino.systems/contact (answered here, never reached)
    and says so; a refused address or an empty message is caught first; when the endpoint is down, the note points
    at the mail app."""
    for outcome in ('ok', 'down'):
        pg = Page(b, base).go('#quote')
        posted = []
        def answer(r):   # one parameter: with two, Playwright passes the request as the second
            posted.append(r.request.post_data or '')
            if outcome == 'ok':
                r.fulfill(status=200, content_type='application/json', body='{"ok":true,"id":7}',
                          headers={'Access-Control-Allow-Origin': base.rstrip('/'), 'Content-Type': 'application/json'})
            else:
                r.abort()
        pg.ctx.route('https://shop.carino.systems/contact', answer)
        pg.p.click('#mailGo'); pg.p.wait_for_timeout(200)
        assert 'email address' in pg.js("document.querySelector('#mailNote').textContent"), 'an empty email is not caught'
        pg.p.fill('#mailFrom', 'ana@example.com'); pg.p.fill('#mailName', 'Ana')
        assert pg.js("document.querySelector('#mailBody').value").strip(), 'the template left the message empty'
        pg.p.click('#mailGo')
        pg.p.wait_for_function("document.querySelector('#mailNote').textContent !== 'Sending…' && !document.querySelector('#mailGo').disabled", timeout=5000)
        note = pg.js("document.querySelector('#mailNote').textContent")
        assert len(posted) == 1, f'posted {len(posted)} times'
        f = {k: v[0] for k, v in parse_qs(posted[0], keep_blank_values=True).items()}
        assert (f['email'], f['kind'], f['name'], f['website']) == ('ana@example.com', 'quote', 'Ana', ''), f
        assert f['subject'].startswith('Quote request') and 'quote' in f['message'], f
        if outcome == 'ok':
            assert note == 'Sent. We will reply to ana@example.com.', note
            assert pg.js("document.querySelector('#mailNote').classList.contains('ok')")
        else:
            assert 'could not be sent' in note and 'mail app' in note, note
        pg.errors = [e for e in pg.errors if 'contact' not in e]   # the aborted fetch is the point of the 'down' case
        pg.clean()


@test
def the_page_opens_on_the_hero(b, base):
    """A plain address lands at the top, on the hero, whatever the size and whether or not things move."""
    for size in SIZES:
        for motion in (False, True):
            pg = Page(b, base, size=size, motion=motion).go()
            pg.p.wait_for_timeout(600)
            at = pg.js("[Math.round(scrollY), document.querySelector('#pager [aria-current=true]')?.dataset.s || null]")
            assert at[0] == 0 and at[1] in ('home', None), f'{size}, motion {motion}: the page opened at {at}'
            pg.clean(); pg.close()


@test
def every_tool_has_one_card(b, base):
    pg = Page(b, base).go()
    cs = cards(pg)
    urls = sorted(c['href'] for c in cs)
    assert urls == sorted(t['url'] for t in TOOLS), 'the cards and tools.json list different tools'
    assert len({c['slug'] for c in cs}) == len(cs), 'two cards share a #t/ address'
    for c in cs:
        assert c['name'].strip() and c['runs'].strip(), f'card {c["slug"]} has no name or no "runs"'
    pg.clean(); pg.close()


@test
def tabs_split_the_grid(b, base):
    pg = Page(b, base).go()
    total, seen = len(cards(pg)), 0
    for t in TABS[1:]:
        pg.p.click(f'.sw-tab[data-tab="{t}"]')
        n = len(cards(pg))
        assert n > 0, f'tab {t} is empty'
        assert tab(pg) == t and pg.js('location.hash') == ('#tools' if t == 'tools' else f'#products/{t}')
        seen += n
        # a tool is a row under its group's header; a product is a card with its picture
        rows, heads = pg.js("[document.querySelectorAll('#grid .sw-row').length, [...document.querySelectorAll('#grid .sw-head')].map(h => h.textContent)]")
        if t == 'tools': assert rows == n and len(heads) >= 5, f'More tools: {rows} rows of {n}, headers {heads}'
        else: assert rows == 0 and not heads, f'{t}: {rows} rows, headers {heads}'
    assert seen == total, f'the tabs hold {seen} cards, All holds {total}'
    pg.p.click('.sw-tab[data-tab="all"]')
    heads = pg.js("[...document.querySelectorAll('#grid .sw-head')].map(h => h.textContent)")
    assert heads[0] == 'Products' and len(heads) >= 6, f'All: headers {heads}'
    names = pg.js("[...document.querySelectorAll('#grid .sw-row .sw-name')].map(h => h.textContent)")
    assert not [x for x in names if x.startswith('Carino ') or ' — ' in x], f'long names in the rows: {names}'
    pg.clean(); pg.close()


@test
def search_finds_by_task(b, base):
    pg = Page(b, base).go()
    for q, first in (('password', 'Password'), ('map my network', 'Topo'), ('resume', 'Vitae'),
                     ('wifi is slow', 'Ping'), ('dicom', 'DICOM')):
        pg.p.fill('#find', q)
        got = [c['name'] for c in cards(pg)]
        assert got and got[0] == first, f'"{q}" → {got[:3]}, expected {first} first'
    pg.p.fill('#find', 'zzzzqx')
    assert not cards(pg) and pg.js("!!document.querySelector('.sw-none')"), 'no "nothing matches" message'
    pg.p.press('#find', 'Escape')
    assert len(cards(pg)) == len(TOOLS), 'Escape did not clear the search'
    pg.p.keyboard.press('/')
    assert pg.js('document.activeElement.id') == 'find', '/ does not focus the search'
    pg.clean(); pg.close()


@test
def old_and_new_addresses_land(b, base):
    pg = Page(b, base)
    pg.go('#products')
    assert abs(pg.js("document.getElementById('core').getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h'))")) < 4, \
        '#products does not land on the Products slide'
    for addr, want_tab, want_hit in (('#products', 'all', None), ('#products/health', 'health', None), ('#tools', 'tools', None),
                                     ('#services', 'tools', None), ('#network', 'tools', None), ('#media', 'tools', None),
                                     ('#t/vitae', 'tools', 'vitae'), ('#t/topo', 'infrastructure', 'topo'), ('#t/clinic', 'health', 'clinic'),
                                     ('#t/musubi', 'health', 'clinic'), ('#t/media', 'tools', 'files')):
        pg.go(addr)
        assert tab(pg) == want_tab, f'{addr}: tab {tab(pg)}, expected {want_tab}'
        hits = [c['slug'] for c in cards(pg) if c['hit']]
        assert hits == ([want_hit] if want_hit else []), f'{addr}: outlined {hits}'
    pg.go('#hand')
    assert pg.js("!document.getElementById('zoom').hidden"), '#hand does not open the help pane'
    pg.p.keyboard.press('Escape'); pg.p.wait_for_timeout(200)
    assert pg.js("document.getElementById('zoom').hidden"), 'Escape does not close the help pane'
    pg.go('#safe')
    assert pg.js('location.hash') == '' and pg.js('scrollY') == 0, '#safe does not land at the top'
    pg.clean(); pg.close()


@test
def consulting_opens_the_pane(b, base):
    pg = Page(b, base).go()
    pg.p.click('.hx-go a[href="#consult"]')
    assert pg.js("!document.getElementById('zoom').hidden") and pg.js('location.hash') == '#consult'
    pg.p.click('#zoom [data-close]'); pg.p.wait_for_timeout(300)
    assert pg.js("document.getElementById('zoom').hidden"), 'Back does not close the pane'
    pg.clean(); pg.close()


@test
def mail_writes_from_a_template(b, base):
    from urllib.parse import unquote
    pg = Page(b, base, perms=('clipboard-read', 'clipboard-write')).go('#quote/retina')
    val = lambda i: pg.js(f"document.getElementById('{i}').value")
    href = lambda: unquote(pg.js("document.getElementById('mailSend').getAttribute('href')"))
    assert pg.js("!document.getElementById('zoom').hidden"), '#quote/retina does not open the pane'
    assert pg.js("document.querySelector('input[name=mailKind]:checked').value") == 'quote', '#quote does not pick the quote'
    assert val('mailSubj') == 'Quote request: Retina (Carino Retina)', f'subject: {val("mailSubj")}'
    assert href().startswith('mailto:info@carino.systems?subject=Quote request: Retina') and 'Organisation:' in href(), f'link: {href()[:80]}'
    pg.p.fill('#mailName', 'Ana')
    assert val('mailBody').endswith('Thank you,\nAna') and href().endswith('Ana'), 'the name is not signed'
    pg.p.click('text=A question about a product')
    assert val('mailSubj') == 'Question about Retina (Carino Retina)', f'subject after the kind: {val("mailSubj")}'
    pg.p.fill('#mailBody', 'My own words')
    pg.p.select_option('#mailProd', label='DICOM (Carino DICOM)')
    assert val('mailBody') == 'My own words' and 'My own words' in href(), 'changing the product overwrote an edited message'
    pg.p.click('text=Something else')
    assert pg.js("document.getElementById('mailProdF').hidden") and val('mailSubj') == 'Hello from carino.systems', 'Something else is wrong'
    pg.p.click('#mailCopy'); pg.p.wait_for_timeout(200)
    clip = pg.js('navigator.clipboard.readText()')
    assert clip.startswith('To: info@carino.systems\nSubject: Hello from carino.systems'), f'copied: {clip[:60]}'
    pg.clean(); pg.close()
    pg = Page(b, base).go()
    pg.p.click('.hx-go a[href="#consult"]'); pg.p.wait_for_timeout(200)
    assert pg.js("document.querySelector('input[name=mailKind]:checked').value") == 'consult' and pg.js("document.getElementById('mailProdF').hidden"), 'Consulting does not open its template'
    assert pg.js("document.getElementById('mailSubj').value") == 'Consulting request', 'the consulting subject is wrong'
    pg.clean(); pg.close()
    es = Page(b, base, lang='es').go('#ask/dicom')
    assert es.js("document.getElementById('mailSubj').value") == 'Pregunta sobre DICOM (Carino DICOM)', 'the templates are not translated'
    es.clean(); es.close()


@test
def without_javascript_there_are_links(b, base):
    pg = Page(b, base, js=False).go()
    links = pg.js("document.querySelectorAll('#grid .starts-list a').length")
    assert links >= 3, f'without JavaScript the grid has {links} links'
    pg.close()


@test
def the_intro_plays_once_and_can_be_skipped(b, base):
    pg = Page(b, base, motion=True)
    pg.p.goto(base, wait_until='domcontentloaded'); pg.p.wait_for_timeout(500)
    assert pg.js("!document.getElementById('intro').hidden"), 'the intro does not play on a first visit'
    pg.p.wait_for_timeout(4500)
    assert pg.js("document.getElementById('intro').hidden"), 'the intro does not end by itself'
    pg.go()
    assert pg.js("document.getElementById('intro').hidden"), 'the intro plays twice in one session'
    pg.close()
    pg = Page(b, base, motion=True)
    pg.p.goto(base, wait_until='domcontentloaded'); pg.p.wait_for_timeout(400)
    pg.p.keyboard.press('a'); pg.p.wait_for_timeout(200)
    assert pg.js("document.getElementById('intro').hidden"), 'a key does not skip the intro'
    pg.close()
    pg = Page(b, base, motion=True)
    pg.p.goto(base + '#tools', wait_until='domcontentloaded'); pg.p.wait_for_timeout(400)
    assert pg.js("document.getElementById('intro').hidden"), 'the intro plays on an address with a #'
    pg.clean(); pg.close()


@test
def the_c_animates(b, base):
    pg = Page(b, base, motion=True)
    pg.p.goto(base + '#tools', wait_until='networkidle')
    styles = pg.js("CDots.styles.map(s => s.id)")
    assert len(styles) == 22, f'{len(styles)} C animations'
    themed = set(pg.js("CDots.styles.filter(s => s.industry).map(s => s.industry)"))
    want = {'health', 'imaging', 'eye care', 'infrastructure', 'space', 'networking', 'graphics', 'bits', 'information', 'multimedia'}
    assert themed == want, f'themed Cs: {sorted(themed)}'
    for s in styles:
        pg.p.goto(base + f'?c={s}#tools', wait_until='networkidle'); pg.p.wait_for_timeout(300)
        lit = pg.js("(() => { const c = document.getElementById('cdots'), x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;"
                    " let n = 0; for (let i = 3; i < x.length; i += 4) if (x[i]) n++; return n; })()")
        assert lit > 500, f'the {s} animation draws {lit} pixels'
    pg.clean(); pg.close()


def at(pg, sid):
    """Go to a slide, as the pager does, and let the dots catch up."""
    pg.js(f"document.getElementById('{sid}').scrollIntoView({{ behavior: 'instant' }})")
    pg.p.wait_for_timeout(500)


def lit(pg, canvas):
    return pg.js(f"(() => {{ const c = document.getElementById('{canvas}'), x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;"
                 " let n = 0; for (let i = 3; i < x.length; i += 4) if (x[i]) n++; return n; })()")


@test
def the_deck_has_every_slide(b, base):
    for size in ('laptop', 'phone'):
        pg = Page(b, base, size=size, motion=True).go('#why')       # an address with a # skips the intro
        ids = pg.js("[...document.querySelectorAll('.slide[data-dots]')].map(s => s.id)")
        assert ids == SLIDES, f'{size}: slides {ids}'
        assert pg.js("document.querySelectorAll('#hxInd .hx-chip').length") == 9, f'{size}: the hero does not show the 9 products'
        assert pg.js("[...document.querySelectorAll('#hxInd h2')].length") == 3, f'{size}: the hero does not show 3 industries'
        go = pg.js("[...document.querySelectorAll('.hx-go a')].map(a => a.getAttribute('href'))")
        assert go == ['#consult', 'https://support.carino.systems/', 'https://shop.carino.systems/', 'https://donate.carino.systems/'], f'{size}: hero services {go}'
        assert not pg.js("!!document.querySelector('.hx #find')") and pg.js("!!document.querySelector('#explore #find')"), f'{size}: the search is not with All software'
        assert pg.js("document.querySelectorAll('#core .product').length") == 9, f'{size}: not 9 products on the layers'
        assert pg.js("document.querySelectorAll('#core .product.pending').length") == 0, f'{size}: a product is still coming soon'
        links = pg.js("['images', 'offline'].map(id => document.querySelector(`#core .product[data-id=${id}]`)?.getAttribute('href'))")
        assert links == ['https://images.carino.systems/', 'https://offline.carino.systems/'], f'{size}: Images and Offline link to {links}'
        for sid in SLIDES:
            at(pg, sid)
            assert pg.js("document.querySelector('#pager [aria-current=true]')?.dataset.s") == sid, f'{size}: the pager is not on {sid}'
            # On What we do the swarm forms the layers for 1.3 s, then hands over to layers.js
            if sid == 'core': pg.p.wait_for_timeout(1400)
            on = pg.js("document.getElementById('deckDots').classList.contains('on')")
            assert on == (sid not in ('home', 'core', 'explore')), f'{size}: the dots are {"on" if on else "off"} on {sid}'
        at(pg, 'why'); pg.p.wait_for_timeout(1200)
        assert lit(pg, 'deckDots') > 800, 'the dots draw nothing on the Why slide'
        pg.clean(); pg.close()


@test
def the_dots_land_on_their_slide_at_every_density(b, base):
    """The deck's canvas covers the window and its dots are seen where the slide's picture belongs, on a Retina screen
    too (there the canvas once showed at twice its size, with the dots off the screen)."""
    for size, scale in (('laptop', 1), ('laptop', 2), ('desktop', 2), ('phone', 3)):
        pg = Page(b, base, size=size, scale=scale).go('#why')     # reduced motion: the dots jump into place
        at(pg, 'why')
        got = pg.js("""(() => { const c = document.getElementById('deckDots'), r = c.getBoundingClientRect(), s = document.querySelector('#why .sl-stage').getBoundingClientRect();
          const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, kx = r.width / c.width, ky = r.height / c.height; let all = 0, inside = 0;
          for (let i = 3; i < x.length; i += 4) if (x[i]) { const n = (i - 3) / 4, px = r.left + (n % c.width) * kx, py = r.top + Math.floor(n / c.width) * ky;
            all++; if (px >= s.left - 4 && px <= s.right + 4 && py >= s.top - 4 && py <= s.bottom + 4) inside++; }
          const d = document.documentElement; return { box: [r.width, r.height], win: [d.clientWidth, d.clientHeight], all, inside }; })()""")
        name = f'{size} at {scale}x'
        assert all(abs(a - w) <= 1 for a, w in zip(got['box'], got['win'])), f'{name}: the canvas is {got["box"]} in a window of {got["win"]}'
        assert got['all'] > 800, f'{name}: the dots draw {got["all"]} pixels'
        assert got['inside'] >= got['all'] * 0.98, f'{name}: only {got["inside"]} of {got["all"]} pixels are on the slide\'s picture'
        pg.clean(); pg.close()


@test
def the_animations_hold_their_place(b, base):
    """The intro's logo lands on the hero's C, a resize leaves the layers drawn, and a searched or tabbed grid stays still."""
    pg = Page(b, base, motion=True, scale=2)
    # The flight's end, before the logo melts away: hold the melt, which is the animation that only fades.
    pg.ctx.add_init_script("""(() => { const go = Element.prototype.animate; Element.prototype.animate = function (k, o) {
      const a = go.call(this, k, o); if (this.matches('.intro-c') && k.length === 2 && !k[0].transform) { a.pause(); window.landed = true; } return a; }; })()""")
    # A slow connection: the products come after the logo is ready to fly, and move the hero when they do.
    pg.ctx.route('**/tools.json*', lambda r: (time.sleep(1.6), r.continue_()))
    pg.p.goto(base + '?intro=1', wait_until='domcontentloaded')
    pg.p.wait_for_function('window.landed', timeout=8000)
    off = pg.js("""(() => { const i = document.querySelector('.intro-c').getBoundingClientRect(), c = document.getElementById('cdots').getBoundingClientRect();
      return [i.left + i.width * 0.5603 - (c.left + c.width * 0.53), i.top + i.height / 2 - (c.top + c.height / 2)]; })()""")
    assert max(map(abs, off)) < 1.5, f'the logo lands {off} px off the hero\'s C'
    pg.clean(); pg.close()

    pg = Page(b, base, motion=True, scale=2).go('#why')
    at(pg, 'core'); pg.p.wait_for_timeout(2500)
    for w in (1270, 1260, 1250):
        pg.p.set_viewport_size({'width': w, 'height': 800}); pg.p.wait_for_timeout(80)
        assert pg.js("getComputedStyle(document.querySelector('#core .ww-silicon')).opacity") == '1', f'a resize to {w}px hides the layers'
    at(pg, 'explore')
    pg.p.click('.sw-tab[data-tab="tools"]')
    assert pg.js("document.getElementById('grid').classList.contains('enter')"), 'the cards do not come in on a tab'
    pg.p.wait_for_timeout(1800)
    pg.p.hover('#grid .sw-card')
    try: pg.p.wait_for_function("new DOMMatrix(getComputedStyle(document.querySelector('#grid .sw-card')).transform).f < -2", timeout=5000)   # a busy runner draws late
    except Exception: raise AssertionError('a card does not lift after its entrance')
    pg.p.fill('#find', 'p'); pg.p.wait_for_timeout(100); pg.p.fill('#find', 'pd'); pg.p.wait_for_timeout(100)
    assert not pg.js("document.getElementById('grid').classList.contains('enter')"), 'the cards come in again on the second letter'
    pg.clean(); pg.close()


@test
def what_we_do_is_layered(b, base):
    for size in ('desktop', 'laptop'):
        pg = Page(b, base, size=size).go('#products')
        acts = pg.js("[...document.querySelectorAll('#core .activity')].map(a => a.getAttribute('href'))")
        assert acts == ['#consult', 'https://support.carino.systems/', 'https://shop.carino.systems/', 'https://donate.carino.systems/'], f'{size}: activities {acts}'
        hero = pg.js("[...document.querySelectorAll('#hxInd .hx-chip')].map(a => a.textContent.trim())")
        prods = pg.js("[...document.querySelectorAll('#core .product b')].map(b => b.textContent.trim())")
        assert prods == hero, f'{size}: the products layer {prods} is not the hero\'s {hero}'
        assert pg.js("[...document.querySelectorAll('#core .ww-zone h4')].map(h => h.textContent)") == ['Infrastructure', 'Health', 'Multimedia'], f'{size}: industries'
        tools = pg.js("document.querySelectorAll('#core .tool').length")
        every = int(re.search(r'\d+', pg.js("document.getElementById('wwAll').textContent")).group())
        assert tools == every and pg.js("document.getElementById('wwAll').getAttribute('href')") == '#tools', f'{size}: {tools} tools on the track, the chip says {every}'
        assert pg.js("!!document.querySelector('#core .ww-foot a[href=\"#quote\"]')"), f'{size}: no way to ask for a quote'
        # nothing lights more than one activity: an activity lights no other, a product or tool at most one
        many = pg.js("""(() => { const ids = [...document.querySelectorAll('#core .activity, #core .product, #core .tool')].map(a => a.dataset.id), out = [];
          ids.forEach(id => { CarinoLayers.show(id); if (document.querySelectorAll('#core .activity.origin, #core .activity.related').length > 1) out.push(id); });
          CarinoLayers.show(null); return out; })()""")
        assert not many, f'{size}: these light more than one activity: {many}'
        # the deck's swarm forms the layers (their rims and the C), then hands over to the full drawing
        assert pg.js("CarinoLayers.outline().length") > 500, f'{size}: too few dots for the swarm to form'
        pg.p.wait_for_timeout(300)
        handed = pg.js("[!document.getElementById('deckDots').classList.contains('on'), !document.getElementById('core').classList.contains('forming'), getComputedStyle(document.querySelector('#core .ww-silicon')).opacity]")
        assert handed == [True, True, '1'], f'{size}: the drawing was not handed over: {handed}'
        over = pg.js("""(() => { const shown = (e) => e.getBoundingClientRect().width > 0;
            const r = [...document.querySelectorAll('#core .activity, #core .product, #core .ww-zone h4, #core .ww-data, #core h3.ww-l, #core .ww-all')].filter(shown).map(e => [e.textContent.trim().slice(0, 30), e.getBoundingClientRect()]), o = [];
            for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i][1], c = r[j][1];
              if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) o.push(r[i][0] + ' / ' + r[j][0]); } return o; })()""")
        assert not over, f'{size}: overlapping on the layers: {over}'
        h = pg.js("document.querySelector('#core .ww').getBoundingClientRect().height")
        assert h <= pg.js('innerHeight') - 60, f'{size}: the layers are {h}px tall, more than the screen'
        # hovering lights what works with it, says what it is and draws the streams
        pg.p.hover('#core .activity[data-id="consult"]'); pg.p.wait_for_timeout(300)
        assert pg.js("document.querySelector('#core .product[data-id=\"topo\"]').classList.contains('related')"), f'{size}: Consulting does not light Topo'
        assert pg.js("document.querySelector('#core .ww-caption').textContent.length") > 20, f'{size}: no caption'
        assert pg.js("document.querySelector('#core .ww-action').getAttribute('href')") == '#consult', f'{size}: the readout does not lead to the form'
        assert pg.js("document.querySelectorAll('#core .ww-links path').length") > 0, f'{size}: no streams drawn'
        # the streams are vertical only: every path is made of moves each followed by one vertical line
        bent = pg.js("[...document.querySelectorAll('#core .ww-links path')].map(p => p.getAttribute('d')).filter(d => !/^(M[-\\d.]+,[-\\d.]+ V[-\\d.]+ ?)+$/.test(d))")
        assert not bent, f'{size}: streams that are not vertical: {bent[:2]}'
        pg.p.keyboard.press('Escape'); pg.p.wait_for_timeout(200)
        assert not pg.js("document.querySelector('#core .origin')"), f'{size}: Escape does not clear the light'
        pg.clean(); pg.close()
    pg = Page(b, base, size='phone').go('#products')
    hidden = pg.js("[...document.querySelectorAll('#core .activity, #core .product')].filter(a => !a.offsetWidth).length")
    assert hidden == 0, f'phone: {hidden} activities or products are hidden'
    pg.clean(); pg.close()


@test
def the_principles_play_both_ways(b, base):
    pg = Page(b, base, motion=True).go('#why')                   # an address with a # skips the intro
    at(pg, 'why')
    usual = lambda: pg.js("document.documentElement.classList.contains('usual-way')")
    scene = lambda: pg.js("document.getElementById('why').dataset.scene")
    tag = lambda: pg.js("[...document.querySelectorAll('#why .mode-tag span')].find(e => e.offsetParent)?.textContent")
    # By itself: the usual way first, then Carino's, then the next principle.
    assert scene() == 'files' and usual() and tag() == 'The usual way', 'the story does not open on the usual way'
    pg.p.wait_for_timeout(4700)
    assert scene() == 'files' and not usual() and tag() == 'With Carino', 'the story does not turn to the Carino way'
    pg.p.wait_for_timeout(5600)
    assert scene() == 'intranet' and usual(), f'the story does not go on to the next principle ({scene()})'
    # Each principle's words and number follow the way showing; picking one stops the story.
    for sid, (ours, theirs) in HELD.items():
        pg.p.click(f'.pr-t[data-p="{sid}"]'); pg.p.wait_for_timeout(150)
        assert scene() == sid and not pg.js("document.getElementById('why').classList.contains('auto')"), f'{sid}: picking it does not stop the story'
        num = f"[...document.querySelectorAll('.pr-body[data-p={sid}] .pr-num b')].find(e => e.offsetParent)?.textContent"
        pg.p.click('#prMode [data-mode="usual"]'); pg.p.wait_for_timeout(150)
        assert usual() and pg.js(num) == theirs, f'{sid}: the usual way shows {pg.js(num)}'
        pg.p.click('#prMode [data-mode="carino"]'); pg.p.wait_for_timeout(150)
        assert not usual() and pg.js(num) == ours, f'{sid}: the Carino way shows {pg.js(num)}'
    pg.p.wait_for_timeout(4000)
    assert scene() == 'ai' and not usual(), 'a picked way does not stay'
    at(pg, 'core')
    assert not usual(), 'leaving the slide leaves the usual way on'
    pg.clean(); pg.close()


# ── Sys. Status ──

@test
def sys_status_opens_with_every_row(b, base):
    for size, cols in (('desktop', 3), ('laptop', 3), ('tablet', 2), ('phone', 1)):
        pg = Page(b, base, size).go()
        pg.p.click('#diagToggle'); pg.p.wait_for_timeout(500)
        assert pg.js("document.getElementById('diagBox').classList.contains('open')"), f'{size}: Sys. Status does not open'
        assert pg.js("!!document.querySelector('#carinoNav #diagBox')"), 'the panel is not in the navbar'
        missing = [i for i in STATUS_ROWS if not pg.js(f"!!document.getElementById('{i}')")]
        assert not missing, f'missing rows: {missing}'
        n = pg.js("getComputedStyle(document.querySelector('.diag-cols')).gridTemplateColumns.split(' ').length")
        assert n == cols, f'{size}: {n} columns, expected {cols}'
        pg.p.click('#diagClose'); pg.p.wait_for_timeout(400)
        assert not pg.js("document.getElementById('diagBox').classList.contains('open')"), 'the close button does not close it'
        pg.clean(); pg.close()


@test
def sys_status_copies_plain_text(b, base):
    pg = Page(b, base, perms=['clipboard-read', 'clipboard-write']).go()
    pg.p.click('#diagToggle'); pg.p.wait_for_timeout(1500)
    pg.p.click('#copyStatus'); pg.p.wait_for_timeout(300)
    text = pg.js('navigator.clipboard.readText()')
    for want in ('Sys. Status', 'NETWORK', 'HARDWARE', 'COMPUTE', 'SYSTEM', 'Screen:', 'Clock:'):
        assert want in text, f'the copied text has no "{want}"'
    assert '<' not in text, 'the copied text has markup in it'
    pg.p.keyboard.press('Escape'); pg.p.wait_for_timeout(300)
    assert not pg.js("document.getElementById('diagBox').classList.contains('open')"), 'Escape does not close it'
    pg.clean(); pg.close()


@test
def sys_status_measures_compute(b, base):
    pg = Page(b, base).go()
    cpu = pg.js('CarinoTops.cpu()')
    assert cpu['ops'] > 1e9, f'the CPU test counted {cpu["ops"]:.0f} operations a second'
    assert cpu['simd'], 'WebAssembly SIMD did not validate in Chromium'
    mem = pg.js('CarinoTops.memory()')
    assert mem['bps'] > 1e9, f'the memory test measured {mem["bps"]:.0f} bytes a second'
    fit = pg.js('CarinoTops.fit(16)')
    assert fit['largest'] == '14B', f'16 GB fits up to {fit["largest"]}, expected 14B'
    # Opening the panel starts the measurement once the network checks are done
    # (they fail fast here, every outside request being blocked) or after 25 s.
    pg.p.click('#diagToggle')
    pg.p.wait_for_function("document.getElementById('topsAI').textContent.trim() !== '--' && document.getElementById('topsCPU').textContent.includes('OPS')", timeout=90000)
    assert 'WebAssembly' in pg.js("document.getElementById('topsCPU').textContent")
    for i in ('topsMem', 'topsNPU'):
        v = pg.js(f"document.getElementById('{i}').textContent")
        assert v and v != '--' and '…' not in v, f'{i} reads {v!r}'
    # the local rows fill without opening anything
    for i in ('sysScreens', 'sysInputs', 'sysDevices', 'sysZone', 'sysLang', 'sysStorage', 'sysPrivacy'):
        v = pg.js(f"document.getElementById('{i}').textContent")
        assert v and v != '--', f'{i} reads {v!r}'
    pg.clean(); pg.close()


# ── languages ──

@test
def every_string_is_translated(b, base):
    pg = Page(b, base).go()
    pg.p.click('#diagToggle'); pg.p.wait_for_timeout(300)
    keys = set(pg.js("[...document.querySelectorAll('[data-i18n]')].map(e => e.textContent.trim()).filter(Boolean)"))
    # and the ones the page's script translates as it draws
    src = (ROOT / 'index.html').read_text(encoding='utf-8')
    keys |= set(re.findall(r"\bT\('((?:[^'\\]|\\.)+)'\)", src))
    keys |= set(re.findall(r"\[\s*'[a-z-]+'\s*,\s*'([^']+)'\s*\]", src.split('const TABS = ')[1].split(';')[0]))
    keys |= set(re.findall(r"(?:line|tech): '((?:[^'\\]|\\.)+)'", src))
    deck = (ROOT / 'assets/js/cdeck.js').read_text(encoding='utf-8')
    keys |= set(re.findall(r"\bt\('((?:[^'\\]|\\.)+)'\)", deck))
    # the mail templates, written into the form in the visitor's language
    mail = src.split('const MAIL = {')[1].split('};')[0] + src.split('const MAIL_EXTRA = [')[1].split('];')[0]
    keys |= {k.replace('\\n', '\n') for k in re.findall(r"'((?:[^'\\]|\\.)+)'", mail)} - {'quote', 'product', 'other'}
    cn = (ROOT / 'assets/js/clock-network.js').read_text(encoding='utf-8')
    keys |= set(re.findall(r"\btt\('((?:[^'\\]|\\.)+)'\)", cn)) | set(re.findall(r'\btt\("((?:[^"\\]|\\.)+)"\)', cn))
    keys = {k.replace("\\'", "'") for k in keys if re.search('[A-Za-z]', k)}
    gaps = {}
    for loc in LOCALES:
        miss = pg.js('([loc, keys]) => keys.filter(k => !(I18N[loc] && k in I18N[loc]))', [loc, sorted(keys)])
        if miss: gaps[loc] = miss
    assert not gaps, 'untranslated: ' + json.dumps(gaps, ensure_ascii=False)
    for loc in LOCALES:
        lp = Page(b, base, lang=loc).go()
        h1 = lp.js("document.querySelector('.hx h1').innerText")
        assert 'Software you control' not in h1, f'{loc}: the headline is in English'
        assert len(cards(lp)) == len(TOOLS)
        lp.clean(); lp.close()
    pg.close()


# ── the other pages and the licence labels ──

@test
def other_pages_load(b, base):
    for path in ('legal.html', '404.html', 'jslicense.html'):
        pg = Page(b, base).go(path)
        pg.clean(); pg.close()


@test
def every_script_is_labelled_for_librejs(b, base):
    page = (ROOT / 'index.html').read_text(encoding='utf-8')
    labels = (ROOT / 'jslicense.html').read_text(encoding='utf-8')
    assert re.search(r'<a\b[^>]*rel="jslicense"', page), 'index.html has no rel="jslicense" link'
    for src in re.findall(r'<script\b[^>]*\bsrc="(?:\./)?([^"]+)"', page):
        assert f'href="{src}"' in labels, f'{src} is not in jslicense.html'
    for block in re.findall(r'<script>(.*?)</script>', page, re.S):
        if block.strip():
            assert '@license' in block and '@license-end' in block, 'an inline script has no @license comments'


# ── running them ──

def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=str(ROOT))
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}/'


def main(argv):
    base = argv[argv.index('--base') + 1] if '--base' in argv else None
    only = argv[argv.index('--only') + 1] if '--only' in argv else ''
    srv = None
    if not base:
        srv, base = serve()
    failed = 0
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for fn in TESTS:
            if only and only not in fn.__name__:
                continue
            t0 = time.time()
            try:
                fn(b, base)
                print(f'  ok    {fn.__name__}  ({time.time() - t0:.1f} s)')
            except Exception as e:
                failed += 1
                msg = str(e) if isinstance(e, AssertionError) else traceback.format_exc(limit=3)
                print(f'  FAIL  {fn.__name__}: {msg}')
        b.close()
    if srv:
        srv.shutdown()
    print(f'{len([f for f in TESTS if only in f.__name__]) - failed} passed, {failed} failed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
