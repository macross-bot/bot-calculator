'use strict';
const assert=require('node:assert/strict');
const s=require('../data/snapshot.json');
globalThis.BOT_SCHEMA=require('../data/schema.json');
require('../work/engine.js');require('../work/sync.js');
(async()=>{
 let calls=0;
 global.fetch=async (url,options)=>{
   assert.equal(url.origin,'https://sheets.googleapis.com');
   assert.equal(options.credentials,'omit');
   assert.equal(options.headers.Authorization,'Bearer fixture');
   assert.ok(!url.href.includes('fixture'));
   const which=url.searchParams.get('valueRenderOption');
   const ranges=url.searchParams.getAll('ranges');
   if(which==='UNFORMATTED_VALUE'){
     assert.ok(ranges.includes("'database_dropoff'!2:461"));
     assert.ok(ranges.includes("'Range_Models'!A2:E"));
     assert.ok(ranges.includes("'Calculator Weapons'!A1:X84"));
     assert.ok(ranges.includes("'Laser_Engine'!A1:K1400"));
   }else assert.ok(ranges.includes("'Laser_Engine'!A1:K2"));
   assert.ok(!ranges.some(range=>range.includes('Range_Profiles')));
   const valueRanges=url.searchParams.getAll('ranges').map(range=>{
     const title=range.split('!')[0].slice(1,-1);
     return {range,values:s.sheets[title]?.rows??s.references[title][which==='FORMULA'?'formulas':'values']};
   });calls++;return {ok:true,json:async()=>({spreadsheetId:s.spreadsheetId,valueRanges})};
 };
 const fresh=await BOT.sync('fixture');assert.equal(calls,2);assert.ok(!JSON.stringify(fresh).includes('fixture'));
 assert.deepEqual(fresh.sheets,s.sheets);assert.deepEqual(fresh.references,s.references);
 const obsolete=structuredClone(s);
 obsolete.references['Calculator Dragon'].values[1][11]='pointAverage';
 assert.throws(()=>BOT.requireCurrentReferences(obsolete),/2.5.0/);
 const missing=structuredClone(s);delete missing.sheets.database_dropoff;
 assert.throws(()=>BOT.create(missing),/database_dropoff/);
 global.fetch=async()=>({ok:false,status:403});await assert.rejects(BOT.sync('fixture'),/403/);
 global.fetch=async()=>({ok:true,json:async()=>({valueRanges:[]})});await assert.rejects(BOT.sync('fixture'),/Неполный/);
 console.log('Sync: complete, incomplete, forbidden and missing token');
 await assert.rejects(BOT.sync(''),/токен/);
})().catch(err=>{console.error(err);process.exitCode=1;});
