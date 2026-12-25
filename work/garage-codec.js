/* Human-editable Google Sheets garage. One row per saved build; references resolve in a second pass. */
(function(root){
  'use strict';
  const headers=['Тип','Название','Модель','Модули оружия / башни','Движитель / луч','Ядро','Сборка корпуса','Крепления','Укрытие, с','Огонь, с','Преднагрев, с','Дистанция, м','Защита цели, %','Режим','ID','Связи'];
  const kinds={weapon:'Оружие',bot:'Корпус',full:'Бот',dragon:'Комплект Dragon'};
  const weaponCodes={Damage:'У',RateOfFire:'А',AmmoCapacity:'О',ReloadDuration:'П',Durability:'З',LaserPower:'Н',LaserCooling:'О',ThermalComponents:'Т'};
  const bodyCodes={Armor_Heavy:'тяж.',Armor_Medium:'ср.',Armor_Light:'легк.',Speed:'уск.хода',SprintSpeed:'уск.спр.',SprintDuration:'марафон',SprintCoolDown:'конд.спр.',JumpCoolDown:'конд.прыж.',JumpForce:'усил.прыж.',FlySpeed:'форс.двиг.',FlyAcceleration:'форс.кам.',FlightCooldown:'стартер',Armor_Core:'защ.ядра',Armor_Legs:'защ.ног',Armor_FlyEngine:'защ.двиг.',Radar:'РЛС',EMPResist:'ЭМ',Stealth:'стелс'};
  for(const [spec,label] of [['PDR','БОПС'],['RDR','БКС']]){
    for(const size of ['Heavy','Medium','Light'])bodyCodes['Armor_'+spec+'_'+size]=bodyCodes['Armor_'+size]+label;
  }
  const shieldCodes={};
  for(const size of ['Heavy','Medium','Light']){
    shieldCodes[size]=bodyCodes['Armor_'+size];
    for(const [variant,tag] of [['AP','БОПС'],['HE','БКС']])shieldCodes[size+'_'+variant]=shieldCodes[size]+tag;
  }
  const seats={left:'Л',right:'П',top:'Верх',back:'Спина',upperLeft:'ВЛ',upperRight:'ВП',lowerLeft:'НЛ',lowerRight:'НП'};
  const labels={GC1:'Мясорубка',GCS3:'Инквизитор'};
  const scopes=['tower','legs','core'];
  const scenarioKeys=['cover','fire','preheat','distance'];
  const percent=value=>Number((100*value).toPrecision(15));
  const txt=x=>String(x??'').trim();
  const norm=x=>txt(x).toLowerCase().replace(/ё/g,'е').replace(/[.·\s]/g,'');
  const fail=text=>{throw Error(text);};
  const getKind=v=>Object.keys(kinds).find(k=>norm(kinds[k])===norm(v))||fail('Неизвестный тип «'+txt(v)+'».');
  const label=o=>labels[o.id]||o.ru||o.name||o.id;
  function one(items,test,what){
    const hits=items.filter(test);
    if(hits.length!==1)fail((hits.length?'Неоднозначное значение':'Неизвестное значение')+' «'+what+'».');
    return hits[0];
  }
  function model(eng,kind,value){
    return one(kind==='bot'?eng.bots:eng.weapons,x=>[x.id,x.name,x.ru,label(x)].some(s=>s && norm(s)===norm(value)),value);
  }
  function rowId(row){
    const kind=getKind(row[0]),name=txt(row[1]),provided=txt(row[14]);
    if(!name||name.length>90)fail('Название должно содержать от 1 до 90 символов.');
    if(provided){
      const valid=kind==='full'?/^full-[\w-]{1,100}$/:/^u-[\w-]{1,100}$/;
      if(!valid.test(provided))fail('Некорректный ID «'+provided+'».');
      return provided;
    }
    let h=2166136261;
    for(const c of kind+'|'+name)h=Math.imul(h^c.codePointAt(0),16777619)>>>0;
    return (kind==='full'?'full-':'u-')+'sheet-'+h.toString(36);
  }
  const equipped=b=>b.type==='bot'?scopes.some(k=>b.botMods[k].some(Boolean)):(b.mods||[]).some(Boolean)||(b.laserMods||[]).some(Boolean);
  function compactBody(ids,dict=bodyCodes){
    const groups=[];
    for(const id of ids||[]){
      const token=id?(dict[id]||id):'—';
      if(groups.length && groups[groups.length-1].token===token)groups[groups.length-1].n++;
      else groups.push({token,n:1});
    }
    return groups.map(g=>g.token+(g.n===1?'':'(×'+g.n+')')).join(', ');
  }
  function expandBody(value,items,dict=bodyCodes){
    if(!txt(value))return [];
    const result=[];
    for(const item of txt(value).split(',')){
      const match=/^(.+?)(?:\s*\(\s*[xх×]\s*(\d+)\s*\))?$/i.exec(item.trim());
      if(!match)fail('Пустой элемент в списке модулей.');
      const count=Number(match[2]||1),s=txt(match[1]);
      if(count<1||count>32||result.length+count>32)fail('Проверьте количество модулей.');
      const id=s==='—'||s==='-'?'':one(items,m=>[dict[m.id],m.id,m.ru,m.name].some(v=>v&&norm(v)===norm(s)),s).id;
      result.push(...Array(count).fill(id));
    }
    return result;
  }
  const weaponText=mods=>(mods||[]).map(id=>id?(weaponCodes[id]||'{'+id+'}'):'—').join('');
  function weaponList(eng,id,value){
    const items=eng.modules('weapon',id),str=txt(value).replace(/\s/g,'');
    if(!str)return [];
    const lex=str.match(/\{[^{}]+\}|[^{}]/gu)||[];
    if(lex.join('')!==str||lex.length>model(eng,'weapon',id).slots)fail('Проверьте код модулей «'+str+'».');
    return lex.map(token=>token==='—'||token==='-'?'':one(items,m=>token==='{'+m.id+'}'||weaponCodes[m.id]===token.toUpperCase(),token).id);
  }
  const recordPart=(b,kind)=>kind==='bot'?{bot:b.bot,botMods:b.botMods}:{weapon:b.weapon,mods:b.mods};
  const samePart=(a,b,kind)=>JSON.stringify(recordPart(a,kind))===JSON.stringify(recordPart(b,kind));
  function reference(records,entry){
    const short=entry.name.replace(/\s*·\s*/g,' ').trim();
    if(!short||/[;\n\r]/.test(short)||/^[@=]/.test(short)||/\(\s*[хx×]\s*\d+\s*\)$/i.test(short)||records.filter(e=>norm(e.name)===norm(short)).length!==1)return '@'+entry.id;
    return short;
  }
  const partInfo=(record,part,caption,linked)=>[record,linked?'ссылка':'слоты',part.sourceId||'',part.name||'',caption];
  const escapeMeta=s=>String(s).replace(/%/g,'%25').replace(/\|/g,'%7C').replace(/\r/g,'%0D').replace(/\n/g,'%0A');
  const unescapeMeta=s=>s.replace(/%0A|%0D|%7C|%25/gi,k=>String.fromCharCode(parseInt(k.slice(1),16)));
  function metadata(text){
    const out=new Map();
    for(const line of txt(text).split('\n').filter(Boolean)){
      const p=line.split('|').map(unescapeMeta);
      if(p.length!==5||out.has(p[0]))fail('Повреждена колонка «Связи».');
      out.set(p[0],p);
    }return out;
  }
  function modulesToRow(row,b){
    if(b.type==='bot'||b.botMods && !b.weapon)scopes.forEach((s,i)=>row[3+i]=compactBody(b.botMods[s]));
    else {row[3]=weaponText(b.mods);if(b.type==='dragon')row[4]=weaponText(b.laserMods);}
  }
  function encode(eng,components,bots){
    const records=components.filter(o=>equipped(o.build));
    const named=records.filter(o=>o.build.type==='bot'||o.build.type==='weapon');
    function linked(part,kind){return named.find(o=>o.id===part.sourceId && o.build.type===kind && samePart(o.build,part,kind));}
    const rows=[headers.slice()];
    for(const entry of [...records,...bots]){
      const b=entry.build,kind=b.chassis?'full':b.type,row=Array(headers.length).fill('');
      row[0]=kinds[kind];row[1]=entry.name;row[14]=entry.id;
      row[2]=label(model(eng,kind==='bot'||kind==='full'?'bot':'weapon',kind==='full'?b.chassis.bot:kind==='bot'?b.bot:b.weapon));
      scenarioKeys.forEach((key,i)=>{row[8+i]=b.scenario[key];});
      const fullScenario=kind==='full'?root.BOT_FULL_ENGINE.normalizeScenario(b.scenario,b.chassis.bot==='R2H2'?.33:0):null;
      row[12]=percent(fullScenario?fullScenario.armorAP:(b.scenario.armor??0));
      if(kind!=='full'){
        modulesToRow(row,b);
        row[13]=kind==='bot'&&b.side==='right'?'справа':b.weapon==='DRAGON'?(b.scenario.laserTimeline==='weapons'?'с открытия':'с преднагревом'):'';
        if(kind==='weapon'&&model(eng,'weapon',b.weapon).mode==='magazine')row[13]='принудительная перезарядка';
        if(b.ref)row[15]=['Сверка','строка',String(b.ref),'',''].join('|');
      }else{
        if(Object.values(b.weapons).some(part=>part&&model(eng,'weapon',part.weapon).mode==='magazine'))row[13]='принудительная перезарядка';
        // Keep M numeric. Public gviz CSV discards minority types in mixed-type columns.
        // N is textual in every garage version and may already describe forced reload.
        if(fullScenario.armorAP!==fullScenario.armorHE){
          row[13]=[row[13],'БКС '+percent(fullScenario.armorHE)+'%'].filter(Boolean).join('; ');
        }
        const meta=[],groups=new Map(),hull=linked(b.chassis,'bot');
        if(hull)row[6]=reference(named,hull);
        else modulesToRow(row,{...b.chassis,type:'bot'});
        if(b.chassis.name||b.chassis.sourceId)meta.push(partInfo('Корпус',b.chassis,row[6],!!hull));
        function mount(key,part,caption,ref=false){
          const seat=seats[key];if(!seat)fail('Неизвестное крепление '+key);
          if(!groups.has(caption))groups.set(caption,[]);
          groups.get(caption).push(seat);
          if(part.name||part.sourceId)meta.push(partInfo(seat,part,caption,ref));
        }
        for(const [key,part] of Object.entries(b.weapons)){
          if(!part)continue;
          const ref=linked(part,'weapon'),caption=ref?reference(named,ref):'='+label(model(eng,'weapon',part.weapon))+(part.mods.length?' '+weaponText(part.mods):'');
          mount(key,part,caption,!!ref);
        }
        if(b.chassis.bot==='R2H2'){
          const part={weapon:'DRAGON',mods:b.laserMods,name:b.laserName,sourceId:b.laserSourceId};
          const ref=linked(part,'weapon');
          mount('top',part,ref?reference(named,ref):'=Дракон'+(part.mods.length?' '+weaponText(part.mods):''),!!ref);
        }
        if(b.shield)mount('left',b.shield,'=Ancile'+(b.shield.mods.length?' '+compactBody(b.shield.mods,shieldCodes):''));
        row[7]=[...groups].map(([caption,places])=>places.join('+')+': '+caption+(places.length>1?' (×'+places.length+')':'')).join('\n');
        row[15]=meta.map(p=>p.map(escapeMeta).join('|')).join('\n');
      }
      if(kind!=='bot'&&b.scenario.priorBurst!=null)row[13]=[row[13],'очередь '+b.scenario.priorBurst].filter(Boolean).join('; ');
      rows.push(row);
    }
    return rows;
  }
  function readPercent(input){
    const text=txt(input).replace(/\s*%$/, '').replace(',', '.');
    const value=Number(text);
    if(!text||!Number.isFinite(value)||value<0||value>100)fail('Некорректное поле «'+headers[12]+'».');
    return value/100;
  }
  function scenario(row,defaults,kind){
    const values={};
    const prior=txt(row[13]).split(';').map(txt).find(part=>part.startsWith('очередь '));
    if(prior){
      values.priorBurst=Number(prior.slice('очередь '.length).replace(',','.'));
      if(!Number.isFinite(values.priorBurst)||values.priorBurst<0)fail('Проверьте длительность очереди до укрытия.');
    }
    for(const [i,key] of scenarioKeys.entries()){
      const raw=txt(row[8+i]), n=raw===''?defaults[key]:Number(raw.replace(',','.'));
      if(!Number.isFinite(n)||n<0)fail('Некорректное поле «'+headers[8+i]+'».');
      values[key]=n;
    }
    const raw=txt(row[12]);
    if(kind==='full'){
      const pair=/^(?:БОПС|AP)\s+([\d.,]+%?)\s*\/\s*(?:БКС|HE)\s+([\d.,]+%?)$/i.exec(raw);
      if(pair)return {...values,armorAP:readPercent(pair[1]),armorHE:readPercent(pair[2])};
      const heSetting=txt(row[13]).split(';').map(txt).find(part=>/^(?:БКС|HE)(?:\s|$)/i.test(part));
      if(heSetting){
        const armorAP=raw?readPercent(raw):defaults.armorAP??defaults.armor??0;
        const armorHE=readPercent(heSetting.replace(/^(?:БКС|HE)\s*/i,''));
        return {...values,armorAP,armorHE};
      }
    }
    // A numeric M in older garages is the common resistance for both damage types.
    values.armor=raw?readPercent(raw):(defaults.armor??0);
    return values;
  }
  function decode(eng,rows,defaults){
    if(!Array.isArray(rows)||!headers.every((h,i)=>h===rows[0]?.[i]))fail('Нужны заголовки таблицы сборок в A1:P1.');
    const seen=new Set(), components=[], bots=[], fullRows=[];
    const wrap=(i,fn)=>{try{return fn();}catch(e){throw Error('Строка '+i+'. '+e.message);}};
    function body(id,row){
      const mods=Object.fromEntries(scopes.map((s,i)=>[s,expandBody(row[3+i],eng.modules('bot',id,s))]));
      eng.bot(id,mods);
      return {bot:id,botMods:mods};
    }
    for(let i=1;i<rows.length;i++){
      const row=rows[i];if(!row?.some(x=>txt(x)!==''))continue;
      wrap(i+1,()=>{
        const id=rowId(row),kind=getKind(row[0]),name=txt(row[1]);
        if(seen.has(id))fail('ID повторяется: '+id);seen.add(id);
        if(kind==='full'){fullRows.push({id,name,row,line:i+1});return;}
        const e=model(eng,kind==='bot'?'bot':'weapon',row[2]);
        const sc=scenario(row,kind==='weapon' && e.id!=='DRAGON'?{...defaults,armor:0}:defaults,kind);
        const b={type:kind,scenario:sc};
        if(kind==='bot'){Object.assign(b,body(e.id,row));b.side=txt(row[13])==='справа'?'right':'left';}
        else {
          b.weapon=e.id;b.mods=weaponList(eng,e.id,row[3]);
          if(kind==='dragon')b.laserMods=weaponList(eng,'DRAGON',row[4]);
          if(e.id==='DRAGON'){
            const mode=txt(row[13]).split(';').map(txt).find(x=>x&&!x.startsWith('очередь '))||'';if(!['','с преднагревом','с открытия'].includes(mode))fail('Неизвестный режим Dragon.');
            sc.laserTimeline=mode==='с открытия'?'weapons':'dragon';
          }
          if(kind==='dragon')eng.dragon({...sc,weapon:b.weapon,mods:b.mods,laserMods:b.laserMods});
          else eng.weapon(b.weapon,b.mods,sc);
        }
        const ref=metadata(row[15]).get('Сверка');if(ref && /^\d+$/.test(ref[2]))b.ref=Number(ref[2]);
        components.push({id,name,build:b});
      });
    }
    if(components.length>200||fullRows.length>200)fail('Превышено ограничение в 200 компонентов или 200 ботов.');
    function resolve(caption,kind,old){
      const candidates=components.filter(e=>e.build.type===kind);
      if(old?.[1]==='ссылка' && old[4]===caption){
        const stable=candidates.find(e=>e.id===old[2]);if(stable)return stable;
      }
      return one(candidates,e=>caption.startsWith('@')?e.id===caption.slice(1):norm(e.name)===norm(caption),caption);
    }
    for(const {row,id,name,line} of fullRows)wrap(line,()=>{
      const meta=metadata(row[15]),hullRef=txt(row[6]),b={weapons:{},laserMods:[]};
      function part(kind,caption,key,inline){
        const old=meta.get(key);
        if(inline){
          if(old?.[4]===caption){if(old[2])inline.sourceId=old[2];if(old[3])inline.name=old[3];}
          return inline;
        }
        const rec=resolve(caption,kind,old);
        return {...recordPart(rec.build,kind),sourceId:rec.id,name:rec.name};
      }
      if(hullRef){
        if(row.slice(3,6).some(x=>txt(x)))fail('Укажите ссылку на корпус или его модули в D:F.');
        b.chassis=part('bot',hullRef,'Корпус');
        if(txt(row[2])&&model(eng,'bot',row[2]).id!==b.chassis.bot)fail('Модель корпуса не совпадает с выбранной сборкой.');
      }else b.chassis=part('bot','','Корпус',body(model(eng,'bot',row[2]).id,row));
      b.scenario=scenario(row,{...defaults,armor:b.chassis.bot==='R2H2'?.33:0},'full');
      const taken=new Set();
      for(const token of txt(row[7]).split(/[;\n]/).map(txt).filter(Boolean)){
        const split=token.indexOf(':');if(split<1)fail('Перед оружием укажите крепление, например «Л+П: Мучитель УУАО (×2)».');
        const keys=token.slice(0,split).split('+').map(v=>one(Object.keys(seats),k=>norm(seats[k])===norm(v)||k===txt(v),v));
        const countMatch=(keys.length>1 || !/^=?ancile(?:\s|$)/i.test(txt(token.slice(split+1)))) && /\s*\(\s*[хx×]\s*(\d+)\s*\)$/i.exec(token);
        if(countMatch&&Number(countMatch[1])!==keys.length)fail('Число орудий и перечисленных креплений различается.');
        const caption=txt(token.slice(split+1,countMatch?countMatch.index:undefined));
        for(const key of keys){
          if(taken.has(key))fail('Крепление занято дважды: '+seats[key]);taken.add(key);
          const isShield=/^=?ancile(?:\s|$)/i.test(caption);
          if(isShield){
            if(key!=='left'||b.chassis.bot!=='R2L2')fail('Ancile занимает левое крепление Задиры.');
            const ids=Object.keys(shieldCodes).map(id=>({id}));
            b.shield=part('weapon',caption,seats[key],{id:'ANCILE',mods:expandBody(caption.replace(/^=?ancile\s*/i,''),ids,shieldCodes)});
            continue;
          }
          let inline;
          if(caption.startsWith('=')){
            const words=caption.slice(1).trim().split(/\s+/);
            let end=words.length;
            while(end>1 && !eng.weapons.some(w=>[w.id,w.name,w.ru,label(w)].some(n=>n && norm(n)===norm(words.slice(0,end).join(' ')))))end--;
            const w=model(eng,'weapon',words.slice(0,end).join(' '));
            inline={weapon:w.id,mods:weaponList(eng,w.id,words.slice(end).join(''))};
          }
          const w=part('weapon',caption,seats[key],inline);
          if(key==='top' && b.chassis.bot==='R2H2'){
            if(w.weapon!=='DRAGON')fail('Верхнее крепление Атласа предназначено для Dragon.');
            b.laserMods=w.mods;if(w.name)b.laserName=w.name;if(w.sourceId)b.laserSourceId=w.sourceId;
          }else b.weapons[key]=w;
        }
      }
      root.BOT_FULL_ENGINE.validate(eng,b);
      bots.push({id,name,build:b});
    });
    return {components,bots};
  }
  // Keep the installed configuration in complete bots, including bots from other devices.
  function detachReferences(eng,rows,deleted,defaults){
    const {components,bots}=decode(eng,rows,defaults);
    const affected=bots.filter(({id,build})=>!deleted.has(id)&&(
      deleted.has(build.chassis.sourceId)||deleted.has(build.laserSourceId)||
      Object.values(build.weapons).some(part=>part&&deleted.has(part.sourceId))));
    if(!affected.length)return;
    const replacement=new Map(encode(eng,components.filter(e=>!deleted.has(e.id)),affected)
      .slice(1).map(row=>[row[14],row]));
    for(const row of rows.slice(1)){
      if(!row.some(x=>x!=null&&x!==''))continue;
      const r=replacement.get(rowId(row));
      if(r&&getKind(row[0])==='full')for(const i of [3,4,5,6,7,15])row[i]=r[i];
    }
  }
  root.BOT_GARAGE_CODEC={headers,encode,decode,rowId,detachReferences};
})(globalThis);
