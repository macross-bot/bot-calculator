/* Complete game loadouts. Mounts are supplied by the player and independent of Sheets data. */
(function(root) {
  'use strict';
  const mounts=root.BOT_MOUNTS;
  const fail=message=>{throw new Error(message);};
  const owned=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
  const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  function slots(id){
    if(!owned(mounts.chassis,id))fail('Для этого корпуса ещё не заданы оружейные слоты');
    return Object.entries(mounts.chassis[id]).map(([id,spec])=>({
      id,label:mounts.labels[id],...(typeof spec==='string'?{category:spec}:spec)
    }));
  }
  // The target part cannot reliably be selected with these two low-precision
  // weapons. Fulgur has no damage. Ancile has no catalog ID in this release;
  // recognize it only when the catalog explicitly identifies it by name or ID.
  const excludedIds=new Set(['GCS2','GAS1','GEMPS1']);
  function excludedFromTotals(w){
    return excludedIds.has(w.id)||[w.id,w.name,w.ru].some(n=>typeof n==='string' && /(?:^|[^a-z0-9])ancile(?:$|[^a-z0-9])/i.test(n));
  }
  function shieldSpec(eng) {
    const rows=eng.shieldCatalog?.rows;
    if(!Array.isArray(rows) || !rows.length)return null;
    const [header,...data]=rows;
    const records=data.map(row=>Object.fromEntries(header.map((key,i)=>[key,row[i]])))
      .filter(record=>record.shield_id==='ANCILE' && Number(record.tier)===3);
    const base=records.find(r=>r.record_id==='BASE');
    if(!base)return null;
    const center=records.find(r=>r.record_id==='PLATE_CENTER'),side=records.find(r=>r.record_id==='PLATE_SIDE');
    const cap=records.find(r=>r.record_id==='RESIST_CAP');
    const mods=records.filter(r=>!['BASE','PLATE_CENTER','PLATE_SIDE','RESIST_CAP'].includes(r.record_id));
    return {base,center,side,cap,mods};
  }
  function shieldMount(eng,chassisId) {
    const route=shieldSpec(eng)?.base.mount;
    if(typeof route!=='string')return null;
    const [owner,mountId]=route.split(':');
    if(owner!==chassisId || !slots(chassisId).some(s=>s.id===mountId && !s.locked))return null;
    return mountId;
  }
  function shieldColumnNumber(record,key) {
    const value=record?.[key];
    if(typeof value==='number' && Number.isFinite(value))return value;
    fail('Нет числового значения Shield_Catalog для '+(record?.record_id || 'ANCILE')+' / '+key);
  }
  function shieldStats(eng, part) {
    const spec=shieldSpec(eng);
    if(!spec || !object(part) || part.id!=='ANCILE' || !Array.isArray(part.mods))fail('Неизвестный щит или конфигурация Ancile');
    const rawSlots=spec.base.module_slots, n=rawSlots==null || rawSlots===''?0:Number(rawSlots);
    if(!Number.isInteger(n) || n<0 || part.mods.length>n)fail('Проверьте количество модулей Ancile');
    const selected=[spec.base];
    for(const id of part.mods){
      if(id==='')continue;
      const module=spec.mods.find(r=>r.record_id===id);
      if(!module)fail('Неизвестный модуль Ancile: '+String(id));
      selected.push(module);
    }
    const sum=key=>selected.reduce((total,row)=>total+shieldColumnNumber(row,key),0);
    const shieldHp=sum('hp_delta');
    return {shieldHp,shieldWalkDelta:sum('walk_kmh'),shieldSprintDelta:sum('sprint_kmh'),
      shieldAp:Math.min(shieldColumnNumber(spec.cap,'ap_resist'),sum('ap_resist')),shieldHe:Math.min(shieldColumnNumber(spec.cap,'he_resist'),sum('he_resist')),
      shieldCenterHp:shieldHp*shieldColumnNumber(spec.center,'plate_share'),
      shieldSideHp:shieldHp*shieldColumnNumber(spec.side,'plate_share')};
  }
  function attachShield(body, shield) {
    const walk=body.walk+shield.shieldWalkDelta;
    if(body.movement!=='SPRINT')return {...body,...shield,walk};
    const sprint=body.sprint+shield.shieldSprintDelta, duration=body.sprintDuration, cooldown=body.sprintCooldown;
    return {...body,...shield,walk,sprint,sprintDistance:sprint*duration/3.6,
      averageSpeed:(sprint*duration+walk*cooldown)/(duration+cooldown)/3.6};
  }
  function normalizeScenario(raw,defaultArmor=0){
    const distance=raw.distance??0, armorAP=raw.armorAP??raw.armor??defaultArmor, armorHE=raw.armorHE??raw.armor??defaultArmor;
    if(!Number.isFinite(distance) || distance<0)fail('Введите неотрицательную дистанцию.');
    for(const value of [armorAP,armorHE]){
      if(!Number.isFinite(value)||value<0||value>1)fail('Защита цели должна быть от 0 до 100%.');
    }
    return {...raw,distance,armorAP,armorHE};
  }
  function protectionFor(weapon,scenario){
    if(weapon.damageType==='HE'||weapon.damageType==='HEF')return scenario.armorHE;
    if(weapon.damageType==='AP'||weapon.damageType==='Heating')return scenario.armorAP;
    fail('Неизвестный тип урона: '+(weapon.damageType??weapon.id));
  }
  function evaluate(eng,build){
    if(!object(build)||!object(build.chassis)||!object(build.weapons)||!object(build.scenario))fail('Укажите корпус, оружие и сценарий сборки');
    const {chassis,weapons}=build, scenario=normalizeScenario(build.scenario,chassis.bot==='R2H2'?.33:0);
    const hardpoints=slots(chassis.bot);
    if(!object(chassis.botMods))fail('В сборке отсутствуют модули корпуса');
    for(const key of ['tower','legs','core'])if(!Array.isArray(chassis.botMods[key]))fail('Не заданы слоты корпуса: '+key);
    for(const k of ['cover','fire'])if(!Number.isFinite(scenario[k])||scenario[k]<0)fail('Введите неотрицательное время укрытия и стрельбы');
    let body=eng.bot(chassis.bot,chassis.botMods);
    const atlas=hardpoints.some(s=>s.locked==='DRAGON');
    if(build.shield!=null){
      const mountId=shieldMount(eng,chassis.bot);
      if(!mountId)fail('Щит Ancile несовместим с выбранным корпусом');
      if(weapons[mountId]!=null)fail('Щит и оружие занимают одно крепление');
      body=attachShield(body,shieldStats(eng,build.shield));
    }
    const byId=new Map(eng.weapons.map(w=>[w.id,w]));
    const allowed=new Set(hardpoints.filter(s=>!s.locked).map(s=>s.id));
    if(Object.keys(weapons).some(id=>!allowed.has(id)))fail('У корпуса нет такого сменного слота');
    if(!Array.isArray(build.laserMods)||(!atlas&&build.laserMods.some(Boolean)))fail('Проверьте модули Dragon для выбранного корпуса');
    const laser=atlas?eng.laserWindow({...scenario,armor:scenario.armorAP,laserMods:build.laserMods,laserTimeline:'dragon'}):null;
    const groups=[],excluded=[];
    for(const slot of hardpoints){
      if(slot.locked || weapons[slot.id]==null)continue;
      const item=weapons[slot.id],w=byId.get(item.weapon);
      if(!w||w.category!==slot.category||!Array.isArray(item.mods))fail('Несовместимая сборка оружия в слоте «'+slot.label+'»');
      if(excludedFromTotals(w)){
        eng.validateWeaponMods(w.id,item.mods);
        excluded.push(w.ru||w.name||w.id);
        continue;
      }
      const armor=protectionFor(w,scenario);
      const calc=laser?eng.heatedWeapon(w.id,item.mods,laser,armor):eng.weapon(w.id,item.mods,{...scenario,armor});
      groups.push(calc);
    }
    const sum=key=>groups.reduce((n,g)=>n+g[key],0);
    // Relative hit-time protection is unobserved when a mounted gun never
    // fired. Its scenario damage is still exactly zero.
    const unobserved=laser?groups.filter(g=>g.factor===null).map(g=>g.w.ru):[];
    const combined=(key,t=0)=>groups.some(g=>g[key]==null)?null:sum(key)+t;
    const magazines=groups.filter(g=>g.w.mode!=='continuous');
    const maxMagazine=key=>magazines.length?Math.max(...magazines.map(g=>g[key])):null;
    const loneLaser=Boolean(laser && groups.length===0);
    // A one-shot launcher empties on its first shot. Its mechanical cycle
    // still governs reloads, but does not extend the last shot's timestamp.
    const scenarioBurstWindow=Boolean(laser && groups.length && !magazines.length);
    let gunWindow=null;
    if(magazines.length)gunWindow=Math.max(...magazines.map(g=>g.w.timing==='rotor_burst'?g.burstTime:(g.clip-1)/g.rate));
    else if(scenarioBurstWindow)gunWindow=scenario.fire;
    let burstTime=gunWindow===null?null:gunWindow+(laser?.preheat??0);
    if(loneLaser)burstTime=laser.duration;
    let physicalBurst=null;
    if(loneLaser)physicalBurst=0;
    // The scenario fallback already includes the actual opening charge and hits.
    else if(scenarioBurstWindow)physicalBurst=sum('windowDamage');
    else if(gunWindow!==null && !unobserved.length)
      physicalBurst=groups.reduce((damage,g)=>damage+eng.loadedShots(g,gunWindow)*g.salvo,0);
    const laserBurstDamage=loneLaser?laser.fullBeamDamage:
      laser?eng.burstHeatDamage(laser,burstTime):0;
    const burstDamage=physicalBurst===null?null:physicalBurst+laserBurstDamage;
    const burstRate=damage=>damage!==null && burstTime>0?damage/burstTime:null;
    const physical=sum('windowDamage'),raw=laser?sum('raw'):physical;
    const baseline=laser?sum('baseline'):physical;
    const windowTime=scenario.fire+(laser?scenario.preheat:0);
    const windowDamage=physical+(laser?.thermalDamage??0);
    let da=null;
    if(laser){
      // Use physical damage before protection to weight AP and HE. Equal protection
      // reduces to the Dragon sheet's time-averaged DA, even with no physical shots.
      if(scenario.armorAP===scenario.armorHE)da=laser.da;
      else if(baseline>0)da=laser.reduction*raw/baseline;
    }
    return {...body,wait:laser?.wait??0,raw,baseline,extra:laser?sum('extra'):0,withLaser:physical,
      windowDamage,windowTime,windowDps:windowTime>0?windowDamage/windowTime:null,
      average:combined('average',laser?.thermalDps??0),burst:burstRate(burstDamage),
      burstTime,burstDamage,scenarioBurstWindow,reload:loneLaser?laser.cooling:maxMagazine('reload'),
      salvo:combined('salvo'),excluded,unobserved,
      reduction:laser?.reduction??null,da,laserSalvo:laser?.effectivePower??null,laserRate:laser?1:null};
  }
  function validate(eng,build){evaluate(eng,build);return build;}
  // Schema 1 saved Atlas as R2H1 and Tirpitz as R2H2. Decode only at the import boundary.
  function decodeSavedBuild(build,schema,full){
    if(schema!==1 || !object(build))return build;
    const chassis=full?build.chassis:(build.type==='bot'?build:null);
    if(!object(chassis) || !['R2H1','R2H2'].includes(chassis.bot))return build;
    const bot=chassis.bot==='R2H1'?'R2H2':'R2H1';
    const updated={...chassis,bot};
    if(chassis.sourceId==='base-'+chassis.bot)updated.sourceId='base-'+bot;
    return full?{...build,chassis:updated}:updated;
  }
  root.BOT_FULL_ENGINE={slots,normalizeScenario,protectionFor,evaluate,validate,excludedFromTotals,shieldMount,shieldSpec,decodeSavedBuild};
})(globalThis);
