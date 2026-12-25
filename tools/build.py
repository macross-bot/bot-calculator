#!/usr/bin/env python3
"""Build a self-contained offline renderer. The committed HTMLs remain immutable unless --replace."""
import argparse
import base64
import csv
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[1]
VERSIONS=['1.7.0']

def script_json(x):
    return json.dumps(x,ensure_ascii=False,separators=(',',':'),allow_nan=False).replace('<','\\u003c')

def initial_garage(model):
    with (ROOT/'data/garage.csv').open(encoding='utf-8',newline='') as stream:
        rows=list(csv.reader(stream))
    data=json.dumps(dict(snapshot=model,rows=rows),ensure_ascii=False)
    return json.loads(subprocess.check_output(['node',str(ROOT/'tools/garage-seed.cjs')],input=data,text=True))

def build(ver,model):
    def load(name):
        return (ROOT/'work'/name).read_text(encoding='utf-8')
    schema=json.loads((ROOT/'data/schema.json').read_text(encoding='utf-8'))
    mounts=json.loads((ROOT/'data/mounts.json').read_text(encoding='utf-8'))
    globals_js='globalThis.BOT_RELEASE='+script_json(ver)+'; globalThis.BOT_SCHEMA='+script_json(schema)+'; globalThis.BOT_MOUNTS='+script_json(mounts)+';'
    globals_js+=' globalThis.BOT_INITIAL_GARAGE='+script_json(initial_garage(model))+';'
    globals_js+=' globalThis.BOT_GAME_LOCALE='+script_json(json.loads((ROOT/'data/locale-game.json').read_text(encoding='utf-8')))+';'
    globals_js+=' globalThis.BOT_LOCALE_EXTRA='+script_json(json.loads((ROOT/'data/locale-extra.json').read_text(encoding='utf-8')))+';'
    thumbnails={p.stem:'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode('ascii')
                for p in sorted((ROOT/'data/thumbnails').glob('*.webp'))}
    globals_js+=' globalThis.BOT_THUMBNAILS='+script_json(thumbnails)+';'
    scripts=[globals_js]+[load(n) for n in ('engine.js','full-engine.js','garage-codec.js','garage-api.js','sync.js','google-auth.js','locale-main.js','locale-full.js','i18n.js','build-names.js','build-picker.js','full-ui.js','ui.js')]
    if any('</script' in js.lower() for js in scripts):
        raise ValueError('Literal closing script tag in JavaScript')
    return ('<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="color-scheme" content="light"><meta name="referrer" content="no-referrer">'
            '<title>B.O.T. Calculator · Renderer '+ver+'</title><style>'+load('design.css')+'\n'+load('features.css')+'</style></head><body>'+
            load('body.html')+'<script type="application/json" id="model-data">'+script_json(model)+'</script>\n'+
            ''.join('<script>\n'+js+'\n</script>\n' for js in scripts)+'</body></html>\n')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--version',choices=VERSIONS+['all'],default=VERSIONS[-1])
    parser.add_argument('--snapshot',type=Path,default=ROOT/'data/snapshot.json')
    parser.add_argument('--out',type=Path,default=ROOT/'build',help='Output directory')
    parser.add_argument('--replace',action='store_true',help='Explicitly replace different artifacts in output')
    a=parser.parse_args()
    subprocess.run(['node',str(ROOT/'tools/validate.cjs'),str(a.snapshot)],check=True)
    for source in (ROOT/'work').glob('*.js'):
        subprocess.run(['node','--check',str(source)],check=True)
    model=json.loads(a.snapshot.read_text(encoding='utf-8'))
    a.out.mkdir(parents=True,exist_ok=True)
    for ver in VERSIONS if a.version=='all' else [a.version]:
        content=build(ver,model).encode('utf-8')
        dest=a.out/(ver+'.html')
        if dest.exists() and dest.read_bytes()!=content and not a.replace:
            parser.error(f'{dest} уже существует. Выберите новый каталог для нового выпуска.')
        with tempfile.NamedTemporaryFile(dir=a.out,delete=False) as tmp:
            tmp.write(content)
        Path(tmp.name).replace(dest)
        print(ver,hashlib.sha256(content).hexdigest(),dest)

if __name__=='__main__':
    main()
