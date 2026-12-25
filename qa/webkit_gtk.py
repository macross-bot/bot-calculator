"""Run the browser acceptance cases using a local WebKitGTK 4.1 + GTK 3 desktop.

Usage on Linux: python3 qa/webkit_gtk.py [--report result.json]. A display is
required; a headless CI with Xvfb can use `xvfb-run -a python3 qa/webkit_gtk.py`.
The browser renders the actual release files. Requests outside the device use an
unreachable loopback proxy. Each run has an isolated temporary storage directory.
"""
import argparse
import ctypes as C
from ctypes.util import find_library
import hashlib
import json
import os
from pathlib import Path
import tempfile
import time

from browser import ROOT, VERSION, release_phases


P = C.c_void_p
INT = C.c_int
STR = C.c_char_p
CALLBACK = C.CFUNCTYPE(None, P, P, P)


def load(name):
    soname = find_library(name)
    if not soname:
        raise SystemExit(f"Install the runtime library {name}.")
    return C.CDLL(soname)


def bind(lib, name, returns, *args):
    fn = getattr(lib, name)
    fn.restype = returns
    fn.argtypes = args
    return fn


class LocalBrowser:
    def __init__(self):
        gtk = load('gtk-3')
        self.webkit = wk = load('webkit2gtk-4.1')
        js = load('javascriptcoregtk-4.1')
        self.iterate = bind(load('glib-2.0'), 'g_main_context_iteration', INT, P, INT)
        if not bind(gtk, 'gtk_init_check', INT, P, P)(None, None):
            raise SystemExit('A graphical display is required. Run on a desktop or through xvfb-run.')
        self.window = bind(gtk, 'gtk_window_new', P, INT)(0)
        self.resize = bind(gtk, 'gtk_window_resize', None, P, INT, INT)
        bind(gtk, 'gtk_window_set_default_size', None, P, INT, INT)(self.window, 1200, 850)
        manager = bind(wk, 'webkit_user_content_manager_new', P)()
        observer = b"window.__qaErrors=[];addEventListener('error',e=>__qaErrors.push(String(e.message)),true);addEventListener('unhandledrejection',e=>__qaErrors.push(String(e.reason)));"
        script = bind(wk, 'webkit_user_script_new', P, STR, INT, INT, P, P)(observer, 0, 0, None, None)
        bind(wk, 'webkit_user_content_manager_add_script', None, P, P)(manager, script)
        self.view = bind(wk, 'webkit_web_view_new_with_user_content_manager', P, P)(manager)
        ctx = bind(wk, 'webkit_web_view_get_context', P, P)(self.view)
        storage = bind(wk, 'webkit_web_context_get_website_data_manager', P, P)(ctx)
        proxy = bind(wk, 'webkit_network_proxy_settings_new', P, STR, P)(b'http://127.0.0.1:1', None)
        bind(wk, 'webkit_website_data_manager_set_network_proxy_settings', None, P, INT, P)(storage, 2, proxy)
        bind(gtk, 'gtk_container_add', None, P, P)(self.window, self.view)
        bind(gtk, 'gtk_widget_show_all', None, P)(self.window)
        self.evaluate = bind(wk, 'webkit_web_view_evaluate_javascript', None, P, STR, C.c_ssize_t, STR, STR, P, CALLBACK, P)
        self.finish = bind(wk, 'webkit_web_view_evaluate_javascript_finish', P, P, P, P)
        self.to_str = bind(js, 'jsc_value_to_string', STR, P)
        self.is_loading = bind(wk, 'webkit_web_view_is_loading', INT, P)
        self.read_uri = bind(wk, 'webkit_web_view_load_uri', None, P, STR)
        self.reload = bind(wk, 'webkit_web_view_reload', None, P)
        self.destroy = bind(gtk, 'gtk_widget_destroy', None, P)

    def until(self, probe, timeout=15):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            while self.iterate(None, 0):
                pass
            result = probe()
            if result:
                return result
            time.sleep(.005)
        raise TimeoutError('WebKit did not finish in time.')

    def js(self, code):
        result = []

        @CALLBACK
        def complete(view, response, _):
            value = self.finish(view, response, None)
            result.append(self.to_str(value).decode() if value else None)

        self.evaluate(self.view, code.encode(), -1, None, None, None, complete, None)
        self.until(lambda: bool(result))
        if result[0] is None:
            raise RuntimeError('WebKit could not evaluate JavaScript: ' + code[:90])
        return result[0]

    def document_ready(self):
        self.until(lambda: not self.is_loading(self.view) and self.js('document.readyState') == 'complete')
        if self.js('document.querySelector("main") !== null') != 'true':
            raise ValueError('The renderer did not open.')

    def cases(self, code, version, phase):
        args = json.dumps(dict(version=version, phase=phase))
        self.js(f'window.__qaResults=null;({code})({args}).then(x=>window.__qaResults=JSON.stringify(x)).catch(e=>window.__qaResults=JSON.stringify([{{case:"suite",ok:false,detail:String(e.stack)}}]));true')
        results = json.loads(self.until(lambda: self.js('window.__qaResults || ""'), 35))
        for name, expr in [('Необработанные исключения', 'window.__qaErrors'), ('Внешние ресурсы', 'performance.getEntriesByType("resource").map(x=>x.name).filter(a=>/^https?:/.test(a))')]:
            values = json.loads(self.js('JSON.stringify(' + expr + ')'))
            results.append(dict(case=f'{version} · {phase} · {name}', ok=not values, detail=values))
        return results

    def version(self):
        return '.'.join(str(bind(self.webkit, 'webkit_get_' + key + '_version', INT)()) for key in ('major', 'minor', 'micro'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--version', choices=('1.3.0','1.3.1','1.3.2','1.3.3','1.3.4','1.3.5','1.3.6','1.3.7','1.3.8','1.4.0','1.4.1','1.5.0','1.6.0','1.6.1','1.7.0'), default=VERSION)
    parser.add_argument('--releases', type=Path, default=ROOT / 'build')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    tests = (ROOT / 'qa' / 'browser-cases.js').read_text(encoding='utf-8')
    current = (ROOT / 'qa' / 'release-160.js').read_text(encoding='utf-8')
    results = []
    additions = (ROOT / 'qa' / 'release-130.js').read_text(encoding='utf-8')
    transport = (ROOT / 'qa' / 'garage-test-transport.js').read_text(encoding='utf-8')
    hashes = {}
    with tempfile.TemporaryDirectory() as profile:
        for key in ['XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']:
            os.environ[key] = profile
        browser = LocalBrowser()
        path = (args.releases / f'{args.version}.html').resolve()
        hashes[args.version] = hashlib.sha256(path.read_bytes()).hexdigest()
        browser.read_uri(browser.view, path.as_uri().encode())
        browser.document_ready()
        for phase in release_phases(args.version):
            if phase in ('freshDevice','v13-garage','deleteComponents','syncDeleteStart','thumbnails'):
                browser.js('localStorage.clear(); true')
            if phase.startswith('v13-') or phase in ('restore160','thumbnails','thumbnailPrefs','syncDeleteStart','syncDeleteFinish','deleteComponents','deletedOnReload','reload','freshDevice','migrationBoot','swapWeapon','swapBody','swapFull','mobile360','mobile390'):
                browser.reload(browser.view)
                browser.document_ready()
            if phase.startswith('mobile'):
                width = int(phase[len('mobile'):])
                browser.resize(browser.window, width, 820)
                browser.until(lambda: int(browser.js('window.innerWidth')) == width)
            if args.version != '1.3.0':
                browser.js(transport)
            results.extend(browser.cases(current if args.version in ('1.6.0','1.6.1','1.7.0') else additions if phase.startswith('v13-') else tests, args.version, phase))
        engine = 'WebKitGTK ' + browser.version()
        browser.destroy(browser.window)
    for result in results:
        print(('PASS' if result['ok'] else 'FAIL'), result['case'], result.get('detail', ''))
    if args.report:
        args.report.write_text(json.dumps(dict(engine=engine, sha256=hashes, results=results), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(engine, sum(row['ok'] for row in results), '/', len(results))
    return int(any(not row['ok'] for row in results))


if __name__ == '__main__':
    raise SystemExit(main())
