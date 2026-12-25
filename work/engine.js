/* Pure T3 game calculations. Every source row keeps its native, one-based row number. */
(function (root) {
  'use strict';
  const schema = root.BOT_SCHEMA;
  const fail = message => { throw new Error(message); };
  const blank = x => x == null || x === '';
  const required = (x, label) => {
    if (blank(x) || !['number','string'].includes(typeof x) || !Number.isFinite(Number(x))) fail('Нет числового значения: ' + label);
    return Number(x);
  };
  const bounded = (x, label, min, max = Infinity) => {
    const n = required(x, label);
    if (n < min || n > max) fail(label + ': значение вне диапазона');
    return n;
  };
  const rounded = (x, digits = 10) => Number(x.toFixed(digits));
  const selectRows = (rows, index) => rows.slice(1).map((cells,i)=>({cells,row:i+2})).filter(v=>Number(v.cells[index])===3);
  const scopeNames = {Tower:'tower',Leg:'legs',Engine:'legs',Core:'core',Weapon:'weapon'};
  function indexUnique(items, key, label) {
    const out = new Map();
    for (const item of items) {
      const id = key(item);
      if (!id || out.has(id)) fail('Пустой или повторяющийся ID в '+label+': '+id);
      out.set(id,item);
    }
    return out;
  }
  function create(s,{spreadsheet=false}={}) {
    if (s?.schema!==1 || s.version!==(schema.dataVersion || schema.version || '2.2.0') || s.spreadsheetId!==schema.spreadsheetId) fail('Неподдерживаемая версия или источник снимка');
    if (typeof s.exportedAt!=='string' || !Number.isFinite(Date.parse(s.exportedAt))) fail('Дата снимка отсутствует');
    const data = {};
    for (const [tab,head] of Object.entries(schema.headers)) {
      const t = s.sheets?.[tab];
      if (!t || t.gid!==schema.gids[tab] || !Array.isArray(t.rows) || t.rows.length<2 ||
        !t.rows.every(Array.isArray) || head.some((name,i)=>name!==t.rows[0][i])) fail('Проверьте заголовки и строки '+tab);
      data[tab]=t.rows;
    }
    for (const tab of Object.keys(schema.references)) {
      const t=s.references?.[tab];
      if (t && (t.gid!==schema.gids[tab] || !Array.isArray(t.values) || !Array.isArray(t.formulas) || !t.values.every(Array.isArray) || !t.formulas.every(Array.isArray))) fail('Некорректный эталон '+tab);
    }
    const cat = table=>indexUnique(data[table].slice(1).filter(r=>r.some(v=>!blank(v))),r=>r[0],table);
    const wc=cat('Equipment_Catalog'),bc=cat('BOT_Catalog');
    const moduleNames=indexUnique(data.Module_Catalog.slice(1).filter(r=>r.some(v=>!blank(v))),r=>r[1],'Module_Catalog');
    const warnings=[];
    const weapons=selectRows(data.Weapons,3).map(({cells:r,row})=>{
      const c=wc.get(r[0]); if (!c) fail('Нет механики для '+r[0]);
      const mode=c[3],timing=c[6];
      const reserveWeapon=timing==='laser_tick'||timing==='rotor_burst';
      const validTiming={continuous:['standard'],magazine:['standard','single_cycle'],laser_cooling:['laser_tick'],rotor_cooling:['rotor_burst']};
      if(!validTiming[mode]?.includes(timing))fail('Неизвестная механика '+r[0]);
      const stats=timing==='laser_tick'?[13,14]:timing==='rotor_burst'?[6,7,14,16]:[6,7,9];
      for(const i of stats)required(r[i],'Weapons, строка '+row);
      if(reserveWeapon && !(bounded(r[17],'Порог запуска '+r[0],0,1)>0))fail('Нулевой порог запуска');
      const flag=c[5];
      if(![true,false].includes(flag))fail('Проверьте show_burst_dps строки '+r[0]);
      const slots=bounded(r[5],'Слоты '+r[0],0,32); if(!Number.isInteger(slots)) fail('Дробное число слотов');
      return {id:r[0],name:c[2],ru:c[1]||c[2],category:r[4],damageType:blank(r[15])?null:r[15],slots,range:required(r[11],'Дальность '+r[0]),row,cells:r,mode,timing,rounds:timing==='laser_tick'?null:bounded(c[4],'Снарядов в залпе',1),showBurst:flag};
    });
    const bots=selectRows(data.BOT,3).map(({cells:r,row})=>{
      const c=bc.get(r[0]);if (!c || !['SPRINT','JUMP','FLIGHT','NONE'].includes(c[3])) fail('Проверьте тип движения '+r[0]);
      const slots={tower:r[4],legs:r[5],core:r[6]};
      if(Object.values(slots).some(v=>!Number.isInteger(v)||v<0||v>32))fail('Недопустимое число слотов '+r[0]);
      const cells=[...r];
      for(let i=7;i<=23;i++) cells[i]=required(r[i],'BOT, строка '+row);
      return {id:r[0],name:c[1],ru:c[2]||c[1],movement:c[3],slots,row,cells};
    });
    const matrix=data.database_dropoff;
    const axis=matrix[0].map((distance,column)=>({distance,column})).filter(p=>Number.isFinite(p.distance));
    if(!axis.length || axis[0].distance!==0 || axis.some((p,i)=>i>0 && p.distance<=axis[i-1].distance)) {
      fail('Дистанции database_dropoff должны начинаться с нуля и возрастать');
    }
    const matrixRows=indexUnique(matrix.slice(1).map((cells,i)=>({cells,row:i+3})).filter(r=>!blank(r.cells[0])),r=>r.cells[0],'database_dropoff');
    const rangeModels=cat('Range_Models'),profiles=new Map();
    for(const weapon of weapons){
      const model=rangeModels.get(weapon.id),record=matrixRows.get(model?.[1]);
      if(!record || bounded(model[2],'Дальность '+weapon.id,0)!==weapon.range)fail('Проверьте справочник дальности '+weapon.id);
      const points=axis.filter(p=>p.distance<=weapon.range && Number.isFinite(record.cells[p.column]))
        .map(p=>({distance:p.distance,coefficient:bounded(record.cells[p.column],'Коэффициент '+weapon.id,0,1)}));
      if(!points.length || points[0].distance!==0)fail('Нет начальной точки дальности '+weapon.id);
      const stamp=record.cells[axis[axis.length-1].column+1];
      const lastCheck=Number.isFinite(stamp)?new Date((stamp-25569)*86400000).toISOString().slice(0,10):
        String(stamp??'').replace(/^last check [^:]*:/i,'').trim();
      profiles.set(weapon.id,{databaseRow:record.row,lastCheck,points});
    }
    function rangeFactor(weapon,distance) {
      if(distance>weapon.range)return 0;
      const points=profiles.get(weapon.id).points;
      const upper=points.findIndex(point=>point.distance>=distance);
      if(upper<0)return points[points.length-1].coefficient;
      if(upper===0)return points[0].coefficient;
      const a=points[upper-1],b=points[upper];
      return a.coefficient+(b.coefficient-a.coefficient)*(distance-a.distance)/(b.distance-a.distance);
    }
    const engineParams=s.references.Laser_Engine.values[1];
    const coolingPerTick=bounded(engineParams[8],'Остывание за тик',1);
    const heatCap=bounded(engineParams[9],'Предел нагрева',1);
    const tickSeconds=bounded(engineParams[10],'Шаг теплового тика',1,1);

    function thresholdRange(id,pct){
      const p=bounded(pct,'Порог эффективности',0,100)/100,points=profiles.get(id)?.points;
      if(!points?.length||points[0].coefficient<p)return null;
      for(let i=1;i<points.length;i++){
        const right=points[i],left=points[i-1];
        if(right.coefficient<p){
          const crossing=left.distance+(right.distance-left.distance)*(left.coefficient-p)/(left.coefficient-right.coefficient);
          return {distance:crossing,atLeast:false};
        }
      }
      return {distance:wi.get(id).range,atLeast:false};
    }
    function sprintTo(stats,distance){
      if(stats.movement!=='SPRINT')return null;
      const goal=bounded(distance,'Дистанция спринта',0),range=stats.sprintDistance;
      const eps=Number.EPSILON*16*Math.max(range,goal,1),reachable=goal<=range+eps;
      return {reachable,time:goal===0?0:reachable&&stats.sprint>0?goal/(stats.sprint/3.6):null,range,shortfall:reachable?0:goal-range};
    }
    function empDuration(seconds,resistance){
      return bounded(seconds,'Длительность импульса',0)*(1-bounded(resistance,'Сопротивление ЭМИ',0,1));
    }
    const wi=indexUnique(weapons,w=>w.id,'Weapons T3'),bi=indexUnique(bots,b=>b.id,'BOT T3');
    if(!wi.has('DRAGON')||!bots.length||!weapons.some(w=>w.category==='medium'))fail('Не хватает записей T3');
    for(const [id] of wc) if(!wi.has(id))warnings.push(id+': отсутствуют базовые характеристики T3');
    const modsByOwner=new Map();
    function upgrades(tab,tier,owner,idCol,kind,deltaCols) {
      const unique=new Set();
      for(const {cells:r,row} of selectRows(data[tab],tier)) {
        const ownerId=r[owner],id=r[idCol],m=moduleNames.get(id);
        if(kind==='weapon' && wc.has(ownerId) && !wi.has(ownerId))continue; // Catalog-only equipment has no calculable T3 base.
        if(!m || !(kind==='weapon'?wi:bi).has(ownerId))fail('Неизвестная ссылка '+tab+'!A'+row);
        if(!scopeNames[m[0]] || (kind==='weapon'?m[0]!=='Weapon':m[0]!==r[1]))fail('Группа модуля '+tab+'!A'+row);
        if(unique.has(ownerId+'/'+id))fail('Дублируется модуль '+ownerId+'/'+id);
        unique.add(ownerId+'/'+id);
        for(const i of deltaCols)if(!blank(r[i]))required(r[i],tab+'!A'+row);
        const key=kind+'/'+ownerId;
        if(!modsByOwner.has(key))modsByOwner.set(key,[]);
        modsByOwner.get(key).push({id,name:m[2],ru:m[3]||m[2],scope:scopeNames[m[0]],tag:m[0],row,cells:r});
      }
    }
    upgrades('WeaponsUpgrades',11,8,10,'weapon',[1,2,3,4,5,6,12,13]);
    upgrades('BOT_Upgrades',20,17,19,'bot',[...Array.from({length:14},(_,i)=>i+2),21,22]);
    function modules(kind,id,scope) {
      const list=modsByOwner.get(kind+'/'+id)||[];
      return scope?list.filter(m=>m.scope===scope):list;
    }
    function selected(kind,id,picks,limit,scope) {
      if(!Array.isArray(picks)||picks.length>limit)fail('Неверное количество слотов '+id);
      const valid=modules(kind,id,scope);
      return picks.filter(x=>!blank(x)).map(key=>valid.find(m=>m.id===key)||fail('Несовместимый модуль '+key+' для '+id));
    }
    const sum=(list,col,abs=false)=>list.reduce((v,m)=>v+(abs?Math.abs(Number(m.cells[col]||0)):Number(m.cells[col]||0)),0);
    function weaponStats(id,picks,distance=0,armor=0) {
      const w=wi.get(id)||fail('Оружие не найдено'); const r=w.cells;
      const list=selected('weapon',id,picks,w.slots);
      const stat=(base,delta)=>required(r[base],id)+sum(list,delta);
      const hp=stat(10,4),reload=stat(8,2);
      if(w.timing==='laser_tick')return {w,hp,reload,power:stat(13,12),duration:stat(14,13)};
      if(w.timing==='rotor_burst'){
        const count=id=>list.filter(m=>m.id===id).length;
        const thermal=count('ThermalComponents'),automatic=count('RateOfFire');
        const calibration=data.Fire_Reserve.slice(1).filter(row=>row[1]===0);
        const point=(automation,heat)=>calibration.find(row=>row[0]===automation && row[2]===heat)?.[3];
        const exact=point(automatic,thermal),rpm=stat(7,5),rate=rpm/60;
        const base=required(r[14],id);
        let duration=exact;
        if(duration==null){
          const one=point(0,1),two=point(0,2);
          if(one==null||two==null)fail('Fire_Reserve: проверьте замеры Ротора');
          duration=rounded((thermal?one+(thermal-1)*(two-one):base)*r[7]/rpm,2);
        }
        duration=rounded(duration+sum(list,13),2);
        if(duration<=0||reload<=0||rate<=0)fail('Проверьте длительность и охлаждение Ротора');
        const clip=Math.ceil(rounded(duration*rate,9));
        const salvo=stat(6,3)*w.rounds*rangeFactor(w,distance)*(1-armor),burstDamage=clip*salvo;
        return {w,hp,range:w.range,reload,clip,rate,salvo,burstTime:duration,burstDamage,
          estimatedDuration:exact==null,average:burstDamage/(duration+reload),burst:salvo*rate,nominalBurst:salvo*rate};
      }
      const ammo=stat(9,1),rpm=stat(7,5),salvo=stat(6,3)*w.rounds*rangeFactor(w,distance)*(1-armor);
      const clip=w.timing==='single_cycle'?1:ammo/w.rounds,rate=w.timing==='single_cycle'?1:rpm/60;
      if(reload<=0||rpm<=0||!Number.isInteger(clip)||clip<1||salvo<0)fail('Некорректный цикл выстрелов '+id);
      const supply=clip/reload;
      let burstTime=w.timing==='single_cycle'?ammo*60/rpm:(ammo-w.rounds)*60/rpm;
      let burstDamage=salvo*ammo/w.rounds;
      if(w.mode==='continuous'){
        burstTime=rate>supply?Math.trunc((clip-1)/(rate-supply)*rate)/rate:null;
        burstDamage=burstTime===null?null:salvo*(burstTime*rate+1);
      }
      const average=w.mode==='continuous'?salvo*Math.min(rate,supply):burstDamage/(burstTime+reload);
      return {w,hp,range:w.range,reload,clip,rate,salvo,supply,burstTime,burstDamage,average,nominalBurst:salvo*rpm/60,burst:w.showBurst?salvo*rate:null};
    }
    function reserveState(duration,cooling,fraction,cover,priorBurst){
      const spent=priorBurst==null?duration:Math.min(duration,bounded(priorBurst,'Очередь до укрытия',0));
      const wait=spent>=duration?Math.max(0,cooling*fraction-cover):0;
      const first=Math.min(duration,duration-spent+(cover+wait)*duration/cooling);
      return {wait,first,off:cooling*fraction,on:duration*fraction};
    }
    function rotorShots(v,elapsed,cover,priorBurst){
      const {wait,first,off,on}=reserveState(v.burstTime,v.reload,v.w.cells[17],cover,priorBurst);
      const time=rounded(elapsed-wait),period=off+on;
      const count=seconds=>Math.ceil(rounded(seconds*v.rate,9));
      const firstCount=count(first),repeatCount=count(on);
      const rest=Math.max(0,time-first),whole=Math.floor(rounded(rest/period));
      const tail=rounded(rest-whole*period-off);
      const shots=elapsed<=0||time<0?0:Math.min(firstCount,1+Math.floor(rounded(time*v.rate,9)))
        +whole*repeatCount+(tail<0?0:Math.min(repeatCount,1+Math.floor(rounded(tail*v.rate,9))));
      function shotTime(j){
        if(j<firstCount)return wait+j/v.rate;
        const repeat=j-firstCount;
        return wait+first+off+Math.floor(repeat/repeatCount)*period+(repeat%repeatCount)/v.rate;
      }
      return {shots,shotTime};
    }
    // Count complete volleys on a closed interval beginning with a full magazine.
    function loadedShots(v,elapsed){
      if(elapsed<0)return 0;
      if(v.w.timing==='rotor_burst')return rotorShots(v,elapsed,0,0).shots;
      if(v.w.mode==='continuous'){
        const byRate=1+Math.floor(rounded(elapsed*v.rate));
        const bySupply=Math.floor(rounded(v.clip+elapsed*v.supply));
        return Math.min(byRate,bySupply);
      }
      const cycle=v.burstTime+v.reload;
      const cycles=Math.floor(rounded(elapsed/cycle));
      const partial=Math.max(0,rounded(elapsed-cycles*cycle));
      return cycles*v.clip+Math.min(v.clip,1+Math.floor(rounded(partial*v.rate)));
    }
    // Both attacks have the same fire window. The first opens with a full magazine.
    // Shots exactly on an exposure boundary are included. No shots are fired in cover.
    function secondMagazine(v,fire,gap){
      const cycle=v.burstTime+v.reload;
      const phase=Math.max(0,rounded(fire-Math.floor(rounded(fire/cycle))*cycle));
      const fired=Math.min(v.clip,1+Math.floor(rounded(phase*v.rate)));
      // At cover entry an empty magazine is already reloading, a partial one starts a full reload.
      const reloadLeft=fired===v.clip?cycle-phase:v.reload;
      const ready=Math.max(0,reloadLeft-gap);
      const span=rounded(fire-ready);
      const shots=loadedShots(v,span);
      const shotTime=j=>ready+Math.floor(j/v.clip)*cycle+(j%v.clip)/v.rate;
      return {shots,shotTime};
    }
    function scenarioMetrics(damage,time){
      return {windowTime:time,windowDps:time>0?damage/time:null};
    }
    function weapon(id,picks=[],scenario={}) {
      const cover=bounded(scenario.cover,'Укрытие',0),fire=bounded(scenario.fire,'Стрельба',0);
      const distance=bounded(scenario.distance??0,'Дистанция',0),armor=bounded(scenario.armor??0,'Защита',0,1);
      const v=weaponStats(id,picks,distance,armor);
      if(v.w.timing==='laser_tick'){
        const timeline=scenario.laserTimeline || (scenario.preheat==null?'weapons':'dragon');
        if(!['weapons','dragon'].includes(timeline))fail('Неизвестный режим окна лазера');
        const heat=laserWindow({...scenario,laserMods:picks,laserTimeline:timeline});
        return {...v,...heat,...scenarioMetrics(heat.thermalDamage,heat.preheat+fire),average:heat.thermalDps,burst:heat.fullBeamDamage/heat.duration,
          burstTime:heat.duration,burstDamage:heat.fullBeamDamage,windowDamage:heat.thermalDamage,reload:heat.cooling,clip:null,shots:null,
          salvo:heat.effectivePower,rate:1/tickSeconds};
      }
      let shots;
      if(v.w.timing==='rotor_burst')shots=rotorShots(v,fire,cover,scenario.priorBurst).shots;
      else if(v.w.mode==='continuous'){
        const initial=Math.min(v.supply*cover,v.clip);
        const first=Math.max(0,(1-initial)/v.supply);
        shots=Math.max(0,Math.min(Math.floor(rounded(initial+fire*v.supply)),1+Math.floor(rounded((fire-first)*v.rate))));
      }else if(!spreadsheet){
        shots=secondMagazine(v,fire,cover).shots;
      }else{
        const time=Math.min(cover,v.reload)+fire,cycle=v.burstTime+v.reload;
        const full=Math.trunc(rounded(time/cycle)),remain=time-full*cycle-v.reload;
        shots=full*v.clip+Math.max(0,Math.trunc(rounded(remain*v.rate+1)));
      }
      const windowDamage=shots*v.salvo;
      return {...v,shots,windowDamage,...scenarioMetrics(windowDamage,fire)};
    }
    function bot(id,picks={}) {
      const b=bi.get(id)||fail('Робот не найден');const r=b.cells;
      const forSlot=slot=>selected('bot',id,picks[slot]||[],b.slots[slot],slot);
      const towerMods=forSlot('tower'),legs=forSlot('legs'),coreMods=forSlot('core'),moving=[...towerMods,...legs];
      const tower=r[7]+sum(towerMods,2),ap=Math.min(.75,Math.abs(r[8])+sum(towerMods,3,true)),he=Math.min(.75,Math.abs(r[9])+sum(towerMods,4,true));
      const core=r[11]+sum(coreMods,2),apEhp=tower/(1-ap),heEhp=tower/(1-he),towerEhp=(apEhp+heEhp)/2;
      const walk=r[13]+sum(moving,5),sprinting=b.movement==='SPRINT';
      const sprint=sprinting?r[14]+sum(moving,6):null,sprintDuration=sprinting?r[22]+sum(legs,14):null,sprintCooldown=sprinting?r[23]+sum(legs,15):null;
      const aircraft=b.movement==='FLIGHT';
      const empResistance=Math.min(1,Math.max(0,r[18]+sum(coreMods,10)));
      const flightBase=(index,key)=>!aircraft||blank(r[index])?null:required(r[index],key);
      const baseCooldown=flightBase(24,'Готовность полёта'),baseVertical=flightBase(25,'Вертикальная скорость');
      const flightReady=baseCooldown==null?null:Math.max(0,baseCooldown+sum(legs,21));
      const verticalSpeed=baseVertical==null?null:baseVertical+sum(moving,22);
      return {empResistance,verticalSpeed,flightReady,tower,ap,he,core,leg:r[10]+sum(legs.filter(m=>m.tag==='Leg'),2),thruster:r[12]+sum(legs.filter(m=>m.tag==='Engine'),2),apEhp,heEhp,towerEhp,ehp:towerEhp+core,walk,sprint,sprintDuration,sprintCooldown,
        sprintDistance:sprinting?sprint*sprintDuration/3.6:null,averageSpeed:sprinting?(sprint*sprintDuration+walk*sprintCooldown)/(sprintDuration+sprintCooldown)/3.6:null,
        jump:b.movement==='JUMP'?r[15]+sum(moving,7):null,jumpCooldown:b.movement==='JUMP'?r[21]-sum(legs,13):null,
        flight:b.movement==='FLIGHT'?r[16]+sum(moving,8):null,flightAccel:b.movement==='FLIGHT'?r[17]+sum(moving,9):null,radar:r[19]+sum(coreMods,11)/100,signature:r[20]+sum(coreMods,12)*100,movement:b.movement};
    }
    function beamSeconds(elapsed,first,on,off){
      const remaining=Math.max(0,elapsed-first),period=on+off;
      const cycles=Math.floor(rounded(remaining/period));
      return Math.min(elapsed,first)+cycles*on+Math.max(0,Math.min(on,remaining-cycles*period-off));
    }
    // Ticks are aligned with the first beam. A partial last second still
    // deposits its actual input; subsequent ticks cool the target to zero.
    function thermalTrace(power,end,first,on,off,preheat=0) {
      const ticks=[0];
      let residual=0,previousBeam=0,damage=0,weighted=0,peak=0;
      for(let t=1;t<=Math.ceil(end)||residual>0;t++){
        const beam=beamSeconds(Math.min(t,end),first,on,off);
        const heat=Math.min(heatCap,residual+Math.max(0,beam-previousBeam)*power);
        previousBeam=beam;
        ticks.push(heat);
        residual=Math.max(0,heat-coolingPerTick);
        damage+=Math.round(residual/2);
        weighted+=heat*Math.max(0,Math.min(t+1,end)-Math.max(t,preheat));
        peak=Math.max(peak,heat);
      }
      return {ticks,damage,weighted,peak};
    }
    function laserWindow(p) {
      const cover=bounded(p.cover,'Укрытие',0),fire=bounded(p.fire,'Стрельба',0);
      const sortie=p.laserTimeline==='weapons';
      const preheat=sortie?0:bounded(p.preheat??0,'Преднагрев',0);
      const armor=bounded(p.armor??0,'Защита',0,1),distance=bounded(p.distance??0,'Дистанция',0);
      const laser=weaponStats('DRAGON',p.laserMods||[]),duration=laser.duration,cooling=laser.reload,power=laser.power;
      if(duration<=0||cooling<=0||laser.w.range<=0||power<0)fail('Проверьте параметры луча');
      const {wait,first:startBeam,on,off}=reserveState(duration,cooling,laser.w.cells[17],cover,p.priorBurst);
      const end=sortie?Math.max(0,fire-wait):preheat+fire;
      if(end>660)fail('В Laser_Engine предусмотрено 660 секунд на преднагрев и стрельбу');
      const effectivePower=power*rangeFactor(laser.w,distance);
      const run=thermalTrace(effectivePower,end,startBeam,on,off,preheat);
      const fullBeamDamage=thermalTrace(effectivePower,duration,duration,duration,cooling).damage;
      const reduction=fire?run.weighted/fire/1000:0,da=armor===1?null:reduction/(1-armor);
      const thermalDps=fullBeamDamage/(duration+cooling);
      return {power,effectivePower,duration,cooling,hp:laser.hp,peak:run.peak,reduction,da,thermalDamage:run.damage,
        thermalDps,fullBeamDamage,ticks:run.ticks,wait,startBeam,on,off,priorBurst:p.priorBurst,cover,preheat,fire,armor,distance};
    }
    function burstHeatDamage(heat,elapsed) {
      return thermalTrace(heat.effectivePower,elapsed,heat.startBeam,heat.on,heat.off).damage;
    }
    function heatedWeapon(id,picks,heat,targetArmor=heat.armor) {
      const {cover,wait,preheat,fire,ticks}=heat;
      const armor=bounded(targetArmor,'Защита',0,1);
      const v=weaponStats(id,picks,heat.distance);
      if(v.w.timing==='laser_tick')fail('Лазер задаётся в верхнем креплении Атласа');
      const chargeTime=cover+wait+preheat,continuous=v.w.mode==='continuous';
      const initial=Math.min(v.clip,v.supply*chargeTime),first=continuous?Math.max(0,(1-initial)/v.supply):Math.max(0,v.reload-chargeTime);
      let shots=0,heatAtHits=0;
      const tactical=v.w.timing==='rotor_burst'?rotorShots(v,fire,chargeTime,heat.priorBurst):
        !continuous&&!spreadsheet?secondMagazine(v,fire,chargeTime):null;
      if(tactical||(fire>0&&fire>=first)){
        const dt=fire-first,cycle=v.burstTime+v.reload;
        if(tactical)shots=tactical.shots;
        else if(continuous)shots=Math.max(0,Math.min(Math.floor(rounded(initial+fire*v.supply,9)),1+Math.floor(rounded(dt*v.rate,9))));
        else {const full=Math.floor(rounded(dt/cycle));shots=full*v.clip+Math.min(v.clip,1+Math.floor(rounded(Math.max(0,dt-full*cycle)*v.rate,9)));}
        if(!Number.isSafeInteger(shots)||shots>1000000)fail('Слишком много залпов для расчёта по тикам. Проверьте скорострельность в справочнике.');
        for(let j=0;j<shots;j++){
          const hit=tactical?tactical.shotTime(j):continuous?Math.max(first+j/v.rate,(j+1-initial)/v.supply):first+Math.floor(j/v.clip)*cycle+(j%v.clip)/v.rate;
          heatAtHits+=ticks[Math.min(ticks.length-1,Math.floor(rounded(preheat+hit,9)))];
        }
      }
      const raw=shots*v.salvo,baseline=raw*(1-armor),extra=v.salvo*heatAtHits/1000,withLaser=baseline+extra;
      const factor=shots?(1-armor)+heatAtHits/(1000*shots):null;
      const scale=value=>factor===null||value==null?null:value*factor;
      return {...v,raw,baseline,extra,withLaser,windowDamage:withLaser,bonus:baseline?extra/baseline:null,shots,factor,
        average:scale(v.average),burst:scale(v.burst),nominalBurst:scale(v.nominalBurst),
        salvo:scale(v.salvo),burstDamage:scale(v.burstDamage)};
    }
    function dragon(p) {
      const heat=laserWindow({...p,laserTimeline:'dragon'}), gun=heatedWeapon(p.weapon,p.mods||[],heat);
      if(gun.w.category!=='medium')fail('Для Dragon выберите обычное среднее оружие');
      return {...gun,...heat,total:gun.withLaser+heat.thermalDamage};
    }
    function optimize(id,scenario,objective='windowDamage',installed=[]) {
      if(!['windowDamage','average','burst'].includes(objective))fail('Неизвестная цель подбора');
      const w=wi.get(id);if(!w)fail('Для подбора выберите оружие');
      validateWeaponMods(id,installed);
      const options=modules('weapon',id),results=[];
      const picks=Array.from({length:w.slots},(_,slot)=>installed[slot]==='Durability'?'Durability':'');
      const free=picks.map((mod,slot)=>mod?-1:slot).filter(slot=>slot>=0);
      let combos=1;for(let i=1;i<=free.length;i++)combos=combos*(options.length+i)/i;
      if(combos>50000)fail('Более 50 000 вариантов. Требуется отдельный поиск для этого справочника.');
      function enumerate(depth,start){
        const score=weapon(id,picks,scenario)[objective];
        if(Number.isFinite(score)){
          const mods=picks.slice();while(mods.length&&!mods[mods.length-1])mods.pop();
          results.push({mods,score});
        }
        if(depth===free.length)return;
        const slot=free[depth];
        for(let i=start;i<options.length;i++){
          picks[slot]=options[i].id;enumerate(depth+1,i);
        }
        picks[slot]='';
      }
      enumerate(0,0);
      return results.sort((a,b)=>b.score-a.score||a.mods.filter(Boolean).length-b.mods.filter(Boolean).length||a.mods.join().localeCompare(b.mods.join()));
    }
    function validateWeaponMods(id,picks) {
      const w=wi.get(id)||fail('Оружие не найдено');
      selected('weapon',id,picks,w.slots);
    }
    for(const w of weapons)weaponStats(w.id,[]);
    return {shieldCatalog:s.sheets.Shield_Catalog??null,rangeProfile:id=>profiles.get(id)||null,thresholdRange,sprintTo,empDuration,weapons,bots,modules,weapon,bot,dragon,laserWindow,heatedWeapon,burstHeatDamage,loadedShots,validateWeaponMods,optimize,warnings};
  }
  root.BOT={create};
})(globalThis);
