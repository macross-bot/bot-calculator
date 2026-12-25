'use strict';
const assert=require('node:assert/strict');
globalThis.BOT_SCHEMA=require('../data/schema.json');
require('../work/engine.js');
const engine=BOT.create(require('../data/snapshot.json'));
const gun=(scenario={},mods=[])=>engine.weapon('ROTOR',mods,{cover:99,fire:5,...scenario});
assert.equal(gun().clip,119);
assert.equal(gun().windowDamage,2975);
for(const [d,expected] of [[0,25],[200,13.75],[400,2.5],[401,0]])assert.ok(Math.abs(gun({distance:d}).salvo-expected)<1e-8);
for(const [n,d,c] of [[1,2.52,10.2],[2,2.66,8.4],[4,2.94,4.8]]){
  const stats=gun({},Array(n).fill('LaserCooling'));
  assert.equal(stats.burstTime,d);
  assert.ok(Math.abs(stats.reload-c)<1e-8);
}
assert.equal(gun({cover:3.59,fire:.009}).shots,0);
assert.equal(gun({cover:3.6,fire:1}).shots,36);
assert.equal(gun({cover:0,fire:1,priorBurst:1.19}).shots,51);
assert.equal(gun({cover:3,fire:20,priorBurst:1.19}).shots,234);
const beam=(priorBurst,cover)=>engine.laserWindow({cover,fire:2,priorBurst});
assert.equal(beam(8,0).wait,4.5);
assert.equal(beam(4,0).startBeam,4);
assert.equal(beam(4,0).wait,0);
assert.equal(engine.dragon({cover:99,fire:5,preheat:3,armor:0,distance:0,laserMods:Array(4).fill('LaserPower'),weapon:'ROTOR',mods:[]}).withLaser,5887.5);
console.log('Rotor: range, reserve, repeated bursts, upgrades and Dragon hit timing passed.');

const optimal = engine.optimize('ROTOR', {cover: 99, fire: 5}, 'windowDamage', ['', 'Durability']);
assert.ok(optimal.length > 6);
assert.ok(optimal.every(option => option.mods[1] === 'Durability'));
