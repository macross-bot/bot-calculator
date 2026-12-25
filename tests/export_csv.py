"""Round-trip a full local input and verify labels, locale decimals, booleans and all live fixture results."""
from pathlib import Path
import tempfile
import json
import subprocess
import csv
import sys
import runpy
ROOT=Path(__file__).resolve().parents[1]
convert=runpy.run_path(str(ROOT/'tools/export.py'))['convert']
assert convert('29,3 п.п.') == 29.3
assert abs(convert('43,7%')-0.437)<1e-12
s=json.loads((ROOT/'data/snapshot.json').read_text())
with tempfile.TemporaryDirectory() as temp:
    folder=Path(temp)
    for k,obj in {**s['sheets'],**s['references']}.items():
        with (folder/(k+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
            writer=csv.writer(f)
            if k in ('Range_Models','database_dropoff'):
                writer.writerow(['Workbook title'])
            for row in obj.get('rows',obj.get('values')):
                writer.writerow((['']*18 if k=='Fire_Reserve' else [])+[str(v).replace('.',',') if isinstance(v,float) else v for v in row])
    out=folder/'fresh.json'
    subprocess.run([sys.executable,str(ROOT/'tools/export.py'),'--csv',str(folder),'--output',str(out)],check=True)
    restored=json.loads(out.read_text())['sheets']['database_dropoff']['rows']
    assert 420 in restored[0] and restored[0][0]=='Weapon'
    i=restored[0].index(420)
    assert next(row for row in restored if row[0]=='Cyclone')[i] == next(row for row in s['sheets']['database_dropoff']['rows'] if row[0]=='Cyclone')[i]
    subprocess.run(['node',str(ROOT/'tests/model.cjs'),str(out)],check=True)
    previous=out.read_bytes()
    (folder/'Weapons.csv').write_text('broken,header\n',encoding='utf8')
    res=subprocess.run([sys.executable,str(ROOT/'tools/export.py'),'--csv',str(folder),'--output',str(out)],capture_output=True)
    assert res.returncode and out.read_bytes()==previous
    print('CSV: полный цикл и сохранность предыдущего файла при ошибке')
