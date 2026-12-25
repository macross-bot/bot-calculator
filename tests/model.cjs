'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const base=path.join(__dirname,'..');
globalThis.BOT_SCHEMA=require('../data/schema.json');
require('../work/engine.js');
const s=JSON.parse(fs.readFileSync(process.argv[2]||path.join(base,'data/snapshot.json'),'utf8'));
const e=BOT.create(s,{spreadsheet:true});
let count=0;const groups={}; let group='';
function eq(actual,expected,cell){
  if(expected==='' || expected==null)assert.equal(actual??null,null,cell);
  else if(typeof expected==='number')assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-8*Math.max(1,Math.abs(expected)),cell+': '+actual+' вместо '+expected);
  else assert.equal(actual,expected,cell);
  count++;groups[group]=(groups[group]||0)+1;
}
const gameLocale=require('../data/locale-game.json').entities;
const extraLocale=require('../data/locale-extra.json').entities;
const localName=(entries,name)=>{if(!name)return null;
  const obj=entries.find(x=>[x.name,x.ru,x.id,gameLocale[x.id]?.en,...(extraLocale[x.id]||[])].includes(name));assert.ok(obj,'Справочник: '+name);return obj.id;};
const mods=(kind,id,names,scope)=>names.map(n=>localName(e.modules(kind,id,scope),n));
group='Calculator Weapons';
const wr=s.references[group].values;
const scenario={cover:wr[0][3],fire:wr[0][5],distance:wr[0][10],priorBurst:wr[0][7]===""?null:wr[0][7]??null,armor:0};
for(let i=2;i<wr.length;i++){
  const r=wr[i];if(!r[0])continue;
  const id=localName(e.weapons,r[0]),v=e.weapon(id,mods('weapon',id,r.slice(1,5)),scenario);
  if(id==='ROTOR')eq(v.hp,r[23],group+'!X'+(i+1));
  ['average','burst','burstTime','burstDamage','windowDamage','reload','clip','shots','salvo','rate'].forEach((key,col)=>{
    // The sheet leaves the shot and cadence cells blank for beams.
    if(id==='DRAGON' && (key==='salvo'||key==='rate')) return;
    eq(v[key],r[5+col],group+'!'+String.fromCharCode(70+col)+(i+1));
  });
}
group='Calculator Dragon';const dr=s.references[group].values;
const laserMods=mods('weapon','DRAGON',dr[2].slice(1,5));
const ds={cover:dr[0][1],fire:dr[0][3],preheat:dr[0][5],armor:dr[0][7],distance:dr[0][9],priorBurst:dr[0][11]===""?null:dr[0][11]??null,laserMods};
for(let i=4;i<dr.length;i++){
 const r=dr[i]; if(!r[0])continue;
 const id=localName(e.weapons,r[0]),v=e.dragon({...ds,weapon:id,mods:mods('weapon',id,r.slice(1,5))});
 if(i===4){
  const beam=e.weapon('DRAGON',laserMods,{...ds,laserTimeline:'dragon'});
  for(const [col,key] of [[5,'average'],[6,'burst'],[7,'burstTime'],[8,'burstDamage'],[9,'windowDamage'],[10,'reload'],[14,'power'],[15,'effectivePower'],[17,'da']])eq(beam[key],dr[2][col],group+'!'+String.fromCharCode(65+col)+'3');
  eq(beam.salvo,dr[2][15],'Dragon: range adjusted shot power');eq(beam.rate,1,'Dragon: one tick per second');
  eq(100*beam.reduction,dr[2][16],group+'!Q3 (процентные пункты)');
  const er=s.references.Laser_Engine.values;
  for(let t=0;t<v.ticks.length&&t+1<er.length;t++)eq(v.ticks[t],er[t+1][3],'Laser_Engine!D'+(t+2));
 }
 for(const [c,k] of [[5,'average'],[6,'burst'],[7,'burstTime'],[8,'burstDamage'],[9,'withLaser'],[10,'reload'],[11,'clip'],[12,'shots'],[13,'salvo'],[14,'rate']])eq(v[k],r[c],group+'!'+String.fromCharCode(65+c)+(i+1));
}
group='Calculator BOT';const br=s.references[group].values;
const bvs=[];
for(const off of [0,7]){
 const id=localName(e.bots,br[2][off]),b=e.bots.find(b=>b.id===id);
 const picks={};
 for(const [scope,start] of [['tower',3],['legs',9],['core',15]])
    picks[scope]=mods('bot',id,br.slice(start,start+b.slots[scope]).map(r=>r[off+2]),scope);
 const v=e.bot(id,picks);bvs.push(v);
 const move=v.movement;
 const props=[[4,4,v.tower],[5,4,v.ap*100],[6,4,v.he*100],[7,4,v.core],[4,6,v.towerEhp],[5,6,v.apEhp],[6,6,v.heEhp],[7,6,v.ehp],[10,4,v.walk],[10,6,v.walk/3.6],[11,4,move==='SPRINT'?v.sprint:move==='JUMP'?v.jump:v.flight],[12,4,move==='SPRINT'?v.sprintCooldown:move==='JUMP'?v.jumpCooldown:v.flightAccel],[13,4,v.sprintDuration],[11,6,move==='SPRINT'?v.sprint/3.6:null],[12,6,v.sprintDistance],[13,6,v.averageSpeed],[16,4,v.signature],[18,4,v.radar]];
 for(const [row,col,value] of props)eq(value,br[row-1][off+col],group+'!'+String.fromCharCode(65+col+off)+row);
}
for(const [i,v] of bvs.entries()){const other=bvs[1-i],sees=v.radar*other.signature/100,seen=other.radar*v.signature/100;for(const [row,value] of [[17,seen],[19,sees],[20,sees-seen]])eq(value,br[row-1][4+i*7],group+' '+row);}
group='Граничные условия';
const hammer=e.weapon('GC2',[],{cover:20,fire:0}); eq(hammer.shots,1,'первый мгновенный выстрел');
eq(e.weapon('GC2',[],{cover:0,fire:0}).shots,0,'пустой магазин');
eq(e.weapon('GHS2',[],scenario).burst,null,'Пилум: пустой Burst DPS');
eq(e.weapon('GCS3',[],{...scenario,distance:0}).salvo,1800,'Инквизитор: два снаряда');
for(const fire of [0,.5,1,2,3.8,31,600]){
 const z=e.dragon({...ds,weapon:'GC2',mods:[],distance:1000,fire});eq(z.extra,0,'нулевая мощность на 1000 м');eq(z.thermalDamage,0,'нет нагрева на краю дальности');
}
const noTime=e.dragon({...ds,weapon:'GC2',mods:[],fire:0});eq(noTime.shots,0,'Dragon пустое окно');eq(noTime.bonus,null,'нет знаменателя');eq(noTime.da,0,'нет окна');
const dy=e.dragon({...ds,weapon:'GC2',armor:.5}),dx=e.dragon({...ds,weapon:'GC2',armor:.1});assert.ok(dy.da>dx.da&&dy.extra===dx.extra);
const op=e.optimize('GC2',scenario,'windowDamage');assert.ok(op.length>1&&op.every((x,i)=>!i||x.score<=op[i-1].score));eq(op[0].score,e.weapon('GC2',op[0].mods,scenario).windowDamage,'лучший вариант воспроизводим');
assert.throws(()=>e.weapon('GC2',['LaserPower'],scenario));assert.throws(()=>e.dragon({...ds,weapon:'GC2',fire:661}));assert.throws(()=>e.weapon('GC2',[],{cover:'',fire:0}));
assert.throws(()=>e.weapon('GC2',Array(5).fill('Damage'),scenario));assert.ok(e.warnings.some(w=>w.includes('GEMPS1')));
if(!process.argv[2])console.log('Совпадения и проверки чисел:',count,groups);else console.log('Эталон подтверждён:',count);
