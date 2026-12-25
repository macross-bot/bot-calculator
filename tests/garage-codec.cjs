'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const root=path.join(__dirname,'..');
const snap=require('../data/snapshot.json');
globalThis.BOT_SCHEMA=require('../data/schema.json');
globalThis.BOT_MOUNTS=require('../data/mounts.json');
require('../work/engine.js');require('../work/full-engine.js');require('../work/garage-codec.js');
const eng=BOT.create(snap), codec=BOT_GARAGE_CODEC;
const rows=JSON.parse(execFileSync('python3',['-c',
  'import csv,json,sys; print(json.dumps(list(csv.reader(open(sys.argv[1], newline="", encoding="utf-8")))))',path.join(root,'data/garage.csv')]));
const sc={cover:10,fire:5,preheat:3,distance:250,armor:.33};
const read=r=>codec.decode(eng,r,sc);
const write=g=>codec.encode(eng,g.components,g.bots);
const normalized=r=>r.map(row=>Array.from(codec.headers,(_,i)=>String(row[i]??'')));
const garage=read(rows);
assert.equal(garage.components.length,11);
assert.equal(garage.bots.length,3);
const expected=normalized(rows);
for(const row of expected.slice(1)){
  if(row[0]==='Бот'||(row[0]==='Оружие'&&row[2]!=='Инквизитор'))row[13]='принудительная перезарядка';
}
assert.deepEqual(normalized(write(garage)),expected);
const variants=Object.values(garage.bots.find(x=>x.name.startsWith('Нелли')).build.weapons);
assert.deepEqual(variants.map(x=>x.mods.join('/')),['Damage/Damage/RateOfFire/AmmoCapacity','Damage/Damage/RateOfFire/AmmoCapacity','RateOfFire/RateOfFire/AmmoCapacity/AmmoCapacity','RateOfFire/RateOfFire/AmmoCapacity/AmmoCapacity']);
const rename=structuredClone(rows);
rename.find(row=>row[14]==='u-ru-hammer-uuao')[1]='Моя сборка Молота';
assert.equal(read(rename).bots.find(x=>x.name.startsWith('Тирпиц')).build.weapons.left.name,'Моя сборка Молота');
const edited=rows.map(row=>row.slice());
const nelly=edited.find(r=>r[0]==='Бот' && r[2]==='Нелли');
nelly[7]=nelly[7].replace('ВЛ+ВП: Мучитель УУАО','ВЛ+ВП: Мучитель ААОО');
assert.deepEqual(read(edited).bots.find(x=>x.name.startsWith('Нелли')).build.weapons.upperLeft.mods,variants[3].mods);
nelly[7]=nelly[7].replace('×2','х3');
assert.throws(()=>read(edited),/Число орудий/);
const example=name=>({id:'full-sample',name,build:{chassis:{bot:'R2L2',botMods:{tower:[],legs:[],core:[]}},weapons:{},laserMods:[],scenario:sc}});
const shield=example('Щит');
shield.build.shield={id:'ANCILE',mods:Array(4).fill('Heavy_AP')};
const q=write({components:[],bots:[shield]});
assert.match(q[1][7],/Ancile тяж.БОПС\(×4\)/);
assert.deepEqual(read(q).bots[0],shield);
const laser={id:'u-dragon',name:'Луч ННТО',build:{type:'weapon',weapon:'DRAGON',mods:['LaserPower','LaserPower','ThermalComponents','LaserCooling'],scenario:{...sc,laserTimeline:'weapons'}}};
const atlas=example('Атлас');
atlas.build.chassis.bot='R2H2';
Object.assign(atlas.build,{laserName:laser.name,laserSourceId:laser.id,laserMods:laser.build.mods});
const a=read(write({components:[laser],bots:[atlas]}));
assert.deepEqual(a.bots[0],atlas);
assert.deepEqual(a.components[0],laser);
const empty={id:'u-empty',name:'Без модулей',build:{...laser.build,mods:[]}};
assert.equal(write({components:[empty],bots:[]}).length,1);
const hole={...laser,build:{...laser.build,mods:['LaserPower','','ThermalComponents']}};
assert.deepEqual(read(write({components:[hole],bots:[]})).components[0],hole);
const hand=[...rows[8]];hand[14]='';hand[1]='Новый вариант';hand[8]='6,25';hand[12]=33;
const user=read([codec.headers,hand]).components[0];
assert.match(user.id,/^u-sheet-/);
assert.equal(user.build.scenario.cover,6.25);
assert.equal(user.build.scenario.armor,.33);
console.log('Гараж: все 14 исходных сборок, сокращения, слоты, переименование, повторы Ancile, Dragon, пустые слоты и ручной ввод проверены.');

for(const magazineMode of ['keep','force']){
  const g=structuredClone(garage),gun=g.components.find(x=>x.build.weapon==='GC2');
  gun.build.scenario.magazineMode=magazineMode;
  g.bots[0].build.scenario.magazineMode=magazineMode;
  const transferred=write(g);
  assert.equal(transferred.find(row=>row[14]===gun.id)[13],'принудительная перезарядка');
  assert.equal(transferred.find(row=>row[14]===g.bots[0].id)[13],'принудительная перезарядка');
  for(const row of transferred)if([gun.id,g.bots[0].id].includes(row[14]))row[13]='сохранить остаток';
  const restored=read(transferred);
  assert.equal(restored.components.find(x=>x.id===gun.id).build.scenario.magazineMode,undefined);
  assert.equal(restored.bots[0].build.scenario.magazineMode,undefined);
}

const splitArmor=structuredClone(shield);
splitArmor.build.scenario={cover:10,fire:5,preheat:3,distance:415,armorAP:.175,armorHE:.605};
const splitRows=write({components:[],bots:[splitArmor]});
assert.equal(Number(splitRows[1][11]),415);
assert.equal(Number(splitRows[1][12]),17.5);
assert.match(splitRows[1][13],/БКС\s+60[,.]5%/);
assert.deepEqual(read(splitRows).bots[0],splitArmor);
const same=read(write({components:[],bots:[shield]})).bots[0].build.scenario;
const migrated=BOT_FULL_ENGINE.normalizeScenario(same);
assert.equal(migrated.armorAP,.33);assert.equal(migrated.armorHE,.33);
// Export/import keeps scenario provenance on a component independently from its bot.
const ordinary=structuredClone(garage.components.find(item=>item.build.weapon==='GC2'));
ordinary.build.scenario={...ordinary.build.scenario,distance:415,armor:.607};
const copied=read(write({components:[ordinary],bots:[]})).components[0].build.scenario;
assert.equal(copied.distance,415);assert.equal(copied.armor,.607);

for (const priorBurst of [0, 1.19]) {
  const rotor = {id:'u-rotor', name:'Ротор · ОО', build:{type:'weapon', weapon:'ROTOR', mods:['LaserCooling','LaserCooling'], scenario:{...sc, priorBurst}}};
  const build = structuredClone(atlas);
  build.build.weapons.left = {weapon:'ROTOR', mods:rotor.build.mods};
  build.build.scenario.priorBurst = priorBurst;
  const copy = read(write({components:[rotor], bots:[build]}));
  assert.deepEqual(copy.components[0], rotor);
  assert.equal(copy.bots[0].build.scenario.priorBurst, priorBurst);
  assert.deepEqual(copy.bots[0].build.weapons.left.mods, rotor.build.mods);
}
