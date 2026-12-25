(() => {
  'use strict';
  const original = JSON.parse(document.getElementById('model-data').textContent);
  const version = String(globalThis.BOT_RELEASE || '1.0.0').replace(/^v/, '');
  const [major, minor, patch=0] = version.split('.').map(Number);
  const enhanced=major>1 || (major===1 && (minor>3 || (minor===3 && patch>=1)));
  const has = n => major >= 1 || minor >= n;
  const tabs = [['weapon','Оружие'],['bot','Корпус'],['builds','Сборки'],['radar','Радар'],['data','Данные']];
  const tabNames = Object.fromEntries(tabs.map(([id,n])=>[id,n]));
  const scopes = {tower:'Башня',legs:'Движитель',core:'Ядро'};
  const titles = {weapon:'Calculator Weapons',bot:'Calculator BOT',dragon:'Calculator Dragon'};
  const cacheKey = 'bot-renderer.2.5.0.snapshot';
  const buildsKey = 'bot-renderer.2.3.builds.garage-2';
  const previousBuildsKey = 'bot-renderer.2.2.builds.garage-2';
  const oldBuildsKey = 'bot-renderer.2.2.builds.garage-1';
  const i18n=globalThis.BOT_I18N;
  const numberFormats=Object.fromEntries(i18n.languages.map(lang=>[lang,new Intl.NumberFormat(lang,{maximumFractionDigits:2})]));
  const format={format:value=>numberFormats[i18n.lang()].format(value)};
  const help = {
    weapon:'Настройте модули, задайте время в укрытии и время стрельбы, затем сравните варианты.',
    bot:'Сравните прочность, движение и радар корпусов с выбранными модулями.',
    builds:'Выберите корпус и оружие для каждого крепления, чтобы сравнить ботов целиком.',
    radar:'Дальность обнаружения зависит от радара наблюдателя и открытости цели.',
    data:'Справочники игры, перенос компонентов и обновление снимка.'
  };
  const pageTitles={weapon:'Калькулятор оружия',bot:'Калькулятор корпуса',builds:'Сборки ботов',radar:'Радар и дальность',data:'Данные'};
  const metrics = {
    weapon:[
      ['windowDamage','Урон за выход','','J'],['average','Average DPS','ур./с','F'],['burst','Burst DPS','ур./с','G'],
      ['burstTime','Время до разряда','с','H'],['burstDamage','Урон до разряда','','I'],['reload','Перезарядка','с','K'],
      ['clip','Залпов в магазине','','L'],['shots','Залпов за выход','','M'],['salvo','Урон за залп','','N'],['rate','Скорострельность','залп./с','O']
    ],
    bot:[
      ['ehp','Суммарная эффективная прочность','HP','G7'],['tower','Броня башни','HP','E4'],['core','Броня ядра','HP','E7'],
      ['ap','Защита от БОПС','%','E5'],['he','Защита от БКС','%','E6'],['walk','Скорость хода','км/ч','E10'],
      ['sprint','Скорость спринта','км/ч','E11','SPRINT'],['sprintCooldown','Перезарядка спринта','с','E12','SPRINT'],['sprintDuration','Длительность спринта','с','E13','SPRINT'],
      ['towerEhp','Средняя эффективная прочность башни','HP','G4'],['apEhp','Эффективная прочность башни против БОПС','HP','G5'],['heEhp','Эффективная прочность башни против БКС','HP','G6'],
      ['sprintDistance','Дистанция спринта','м','G12','SPRINT'],['averageSpeed','Средняя скорость хода и спринта','м/с','G13','SPRINT'],
      ['walkMs','Скорость хода','м/с','G10'],['sprintMs','Скорость спринта','м/с','G11','SPRINT'],
      ['jump','Ускорение прыжка','см/с²','E11','JUMP'],['jumpCooldown','Перезарядка прыжка','с','E12','JUMP'],
      ['flight','Скорость полёта','км/ч','E11','FLIGHT'],['flightAccel','Ускорение полёта','см/с²','E12','FLIGHT'],
      ['radar','Радар','м','E18'],['signature','Сигнатура','%','E16']
    ]
  };
  const fractions = new Set(['bonus','da','reduction','ap','he','shieldAp','shieldHe']);
  const noValue = (k) => k==='burst' ? 'Показатель отключён для этого оружия в Equipment_Catalog.' : ['bonus','da'].includes(k) ? 'Базовый физический урон после защиты равен нулю.' : 'Нет значения для этой сборки.';
  const names = x => x ? i18n.entity(x.id,i18n.lang()==='en'?(x.name||x.ru||x.id):(x.ru||x.name||x.id)) : '';
  const by = (xs,id) => xs.find(x=>x.id===id);
  const clone = obj=>JSON.parse(JSON.stringify(obj));
  const isObj = x=>x && typeof x==='object' && !Array.isArray(x);
  const app = document.getElementById('app');
  const statusText = document.getElementById('announcer');
  function h(tag,attrs={},...children) {
    const node = document.createElement(tag);
    for(const [key,val] of Object.entries(attrs)){
      if(val==null || val===false) continue;
      if(key==='class') node.className=val;
      else if(key.startsWith('on')) node.addEventListener(key.slice(2),val);
      else if(key==='value') node.value=val;
      else node.setAttribute(key,val===true?'':String(val));
    }
    node.append(...children.flat(Infinity).filter(x=>x!==null&&x!==undefined&&x!==false));
    return node;
  }
  const button=(label,fn,primary=false)=>h('button',{type:'button',class:primary?'primary':'secondary',onclick:fn},label);
  const table=(headers,rows,caption)=>h('div',{class:'table-scroll table-wrap',tabindex:'0',role:'region','aria-label':caption},h('table',{},h('caption',{class:'sr-only'},caption),h('thead',{},h('tr',{},headers.map(x=>h('th',{scope:'col'},x)))),h('tbody',{},rows.map(r=>h('tr',{},r.map((v,i)=>i===0?h('th',{scope:'row'},v):h('td',{},v)))))));
  const panel=(name,...content)=>h('section',{class:'panel stack'},h('h2',{class:'panel-head'},name),content);
  const note=text=>h('p',{class:'muted'},text);
  const details=(title,...body)=>h('details',{class:'audit'},h('summary',{},title),body);
  const banner=text=>h('p',{class:'notice',role:'status'},text);
  const field=(title,input)=>h('label',{class:'field'},h('span',{},title),input);
  function choose(label,id,options,value,handler,blank=false){
    const select=h('select',{id,onchange:()=>handler(select.value)},blank?h('option',{value:''},'Пустой слот'):null,options.map(o=>h('option',{value:o.id},o.label||names(o))));
    select.value=value || '';
    return field(label,select);
  }
  const numval=(n,k)=>typeof n!=='number'||!Number.isFinite(n)?'—':format.format(fractions.has(k)?100*n:n);
  const display=(n,d)=>numval(n,d[0])+(d[2]&&Number.isFinite(n)?' '+d[2]:'');
  function readLocal(key){try{return localStorage.getItem(key);}catch{return null;}}
  function storeLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
  function checkSnapshot(s){
    if(!isObj(s)||s.schema!==1||s.spreadsheetId!==original.spreadsheetId||s.version!==original.version)throw Error('Файл должен содержать снимок этой таблицы '+original.version+' со схемой 1.');
    if(!isObj(s.sheets)||!isObj(s.references))throw Error('В снимке отсутствуют справочники или контрольные листы.');
    for(const [section,key,fieldName] of [[s.sheets,original.sheets,'rows'],[s.references,original.references,'values']]){
      for(const name of Object.keys(key || {})){
        const t=section[name];
        if(!isObj(t)||!Number.isInteger(t.gid)||t.gid!==key[name].gid||!Array.isArray(t[fieldName])||!t[fieldName].length||t[fieldName].length>50000||t[fieldName].some(r=>!Array.isArray(r)||r.length>512||r.some(v=>v!==null&&!['number','string','boolean'].includes(typeof v))))throw Error('Некорректен лист «'+name+'».');
      }
    }
    BOT.requireCurrentReferences(s);
    return BOT.create(s);
  }
  let snap=original, eng=checkSnapshot(snap), source='Встроенный снимок', message='', page='weapon';
  if(has(5)){try{const cached=JSON.parse(readLocal(cacheKey));if(cached){const e=checkSnapshot(cached);snap=cached;eng=e;source='Снимок из кеша';}}catch{message='Сохранённый снимок не удалось прочитать. Открыты встроенные данные.';}}
  const basicWeapons=()=>eng.weapons;
  const isLaser=b=>b?.type==='weapon' && b.weapon==='DRAGON';
  const mediums=()=>eng.weapons.filter(x=>String(x.category).trim().toLowerCase()==='medium');
  const defaults=(type)=>{
    const r=snap.references[titles.dragon].values[0], w=snap.references[titles.weapon].values[0];
    return {cover:Number(w[3]??r[1]??0),fire:Number(w[5]??r[3]??0),preheat:Number(r[5]??3),armor:type==='weapon'?0:Number(r[7]??.33),distance:Number((type==='weapon'?w[10]:r[9])??0)};
  };
  // Apply editor defaults to a draft only. Saved builds and worksheet checks keep their scenarios.
  function initialScenario(scenario,fullBot=false){
    const timing={...scenario,distance:0,fire:5,preheat:3};
    return fullBot?{...timing,armorAP:0,armorHE:0}:{...timing,armor:0};
  }
  function emptyBuild(type){
    return {type,weapon:(type==='dragon'?mediums():basicWeapons())[0]?.id||'',bot:eng.bots[0]?.id||'',mods:[],laserMods:[],botMods:{tower:[],legs:[],core:[]},scenario:defaults(type)};
  }
  function presetRows(){
    const out=[];
    const match=(items,val)=>items.find(x=>[x.id,x.name,x.ru,globalThis.BOT_GAME_LOCALE.entities[x.id]?.en,...(globalThis.BOT_LOCALE_EXTRA?.entities[x.id]||[])].includes(val));
    for(const type of ['weapon','dragon']){
      const rows=snap.references[titles[type]].values, first=type==='dragon'?5:3;
      for(let i=first-1;i<rows.length;i++){
        const row=rows[i], entity=match(type==='dragon'?mediums():basicWeapons(),row[0]);
        if(!entity)continue;
        const b=emptyBuild(type); b.weapon=entity.id; b.ref=i+1;
        if(type==='weapon' && (isLaser(b)||entity.id==='ROTOR'))b.scenario.priorBurst=rows[0][7]===''?null:rows[0][7]??null;
        if(isLaser(b))Object.assign(b.scenario,{preheat:0,laserTimeline:'weapons'});
        const modsFrom=(cells,id)=>cells.map(name=>name===null||name===''||name===undefined?'':match(eng.modules('weapon',id),name)?.id??null);
        b.mods=modsFrom(row.slice(1,1+entity.slots),entity.id);
        if(type==='dragon'){
          const raw=rows[0];b.scenario={cover:raw[1],fire:raw[3],preheat:raw[5],armor:raw[7],distance:raw[9],priorBurst:raw[11]===''?null:raw[11]??null};
          b.laserMods=modsFrom(rows[2].slice(1,5),'DRAGON');
        }
        if(b.mods.includes(null)||b.laserMods.includes(null))continue;
        out.push({id:type+'-'+(i+1),name:names(entity)+' · строка '+(i+1),build:b});
      }
    }
    const dragonRows=snap.references[titles.dragon].values;
    if(dragonRows[2]?.[0] && dragonRows[1]?.[16] && dragonRows[1]?.[17]?.includes('DA')){
      const b=emptyBuild('weapon');b.weapon='DRAGON';
      const opts=eng.modules('weapon','DRAGON');
      b.mods=dragonRows[2].slice(1,5).map(label=>!label?'':match(opts,label)?.id ?? null);
      const r=dragonRows[0];b.scenario={cover:r[1],fire:r[3],preheat:r[5],armor:r[7],distance:r[9],priorBurst:r[11]===''?null:r[11]??null,laserTimeline:'dragon'};
      if(!b.mods.includes(null))out.push({id:'laser-control',name:'Дракон · Calculator Dragon, строка 3',build:b});
    }
    const rows=snap.references[titles.bot].values;
    for(const shift of [0,7]){
      const entity=match(eng.bots,rows[2]?.[shift]);if(!entity)continue;
      const b=emptyBuild('bot');b.bot=entity.id;b.side=shift?'right':'left';
      let valid=true;
      for(const [scope,start] of [['tower',3],['legs',9],['core',15]]){
        for(let i=0;i<entity.slots[scope];i++){
          const cell=rows[start+i]?.[2+shift];
          const id=cell?match(eng.modules('bot',entity.id,scope),cell)?.id:'';
          if(id===undefined)valid=false;
          b.botMods[scope].push(id||'');
        }
      }
      if(valid)out.push({id:'bot-'+b.side,name:names(entity)+' · '+(shift?'правый':'левый'),build:b});
    }
    return out;
  }
  let presets=presetRows(); // Worksheet fixtures for numerical verification.
  let active=Object.fromEntries(['weapon','bot','dragon'].map(t=>[t,emptyBuild(t)]));
  let saved=[], radar=null, busy=false;
  function tell(text){message=text;statusText.textContent=text;}
  function redraw(restore=true){
    const focused=restore&&app.contains(document.activeElement)?document.activeElement.id:'';
    render();if(focused)document.getElementById(focused)?.focus({preventScroll:true});
  }
  function changePage(next,focus=true){
    page=tabNames[next]?next:tabs[0][0];
    message='';render();if(focus)app.focus({preventScroll:true});
  }
  function sourceURL(tab,cell){
    const sh=snap.sheets[tab]||snap.references[tab];if(!sh)return null;
    return 'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(original.spreadsheetId)+'/edit#gid='+sh.gid+'&range='+encodeURIComponent(cell);
  }
  const sheetLink=(tab,cell,label)=>h('a',{href:sourceURL(tab,cell),target:'_blank',rel:'noopener noreferrer'},label||tab+'!'+cell);
  function entity(b){return b.type==='bot'?by(eng.bots,b.bot):by(eng.weapons,b.weapon);}
  function evaluate(b,model=eng){
    if(b.type==='bot'){const v=model.bot(b.bot,b.botMods);return {...v,walkMs:v.walk/3.6,sprintMs:v.sprint==null?null:v.sprint/3.6};}
    return b.type==='weapon'?model.weapon(b.weapon,b.mods,b.scenario):model.dragon({...b.scenario,laserMods:b.laserMods,weapon:b.weapon,mods:b.mods});
  }
  const moveType=b=>snap.sheets.BOT_Catalog.rows.find(r=>r[0]===b.bot)?.[3];
  const scalar=(k,col)=>[k,k,'',col];
  function applicable(b){
    if(isLaser(b)){
      const dragon=b.scenario.laserTimeline==='dragon';
      const values=[['average','F'],['burst','G'],['burstTime','H'],['burstDamage','I'],['windowDamage','J'],['reload','K']];
      if(dragon)values.push(['power','O'],['effectivePower','P'],['reduction','Q'],['da','R']);
      return values.map(([k,c])=>scalar(k,dragon?c+'3':c));
    }
    if(b.type==='dragon')return [['average','F'],['burst','G'],['burstTime','H'],['burstDamage','I'],['windowDamage','J'],['reload','K'],
      ['clip','L'],['shots','M'],['salvo','N'],['rate','O']].map(([k,c])=>scalar(k,c));
    return metrics[b.type].filter(d=>!d[4]||d[4]===moveType(b));
  }
  // Keep the manual verification inputs in the language of the downloaded workbook.
  function referenceLocale(){
    const selector=snap.references[titles.weapon].values[0][1];
    return ({'Русский':'ru','English':'en','Italiano':'it','中文':'zh','Português':'pt','Français':'fr','Español':'es','日本語':'ja',ENG:'en'})[selector] || 'ru';
  }
  function sheetInput(value){
    return h('span',{translate:'no',lang:referenceLocale(),class:'sheet-input'},value);
  }
  function sheetLabel(x){
    if(!x)return '';
    const lang=referenceLocale(), game=globalThis.BOT_GAME_LOCALE.entities[x.id], extra=globalThis.BOT_LOCALE_EXTRA;
    if(lang==='ru')return x.ru||x.name||x.id;
    if(lang==='en')return game?.en||x.name||x.id;
    return extra.entities[x.id]?.[extra.languages.indexOf(lang)]||x.ru||x.name||x.id;
  }
  function sheetMods(kind,id,scope,values,count){
    const choices=eng.modules(kind,id,scope);
    return sheetInput(Array.from({length:count},(_,i)=>values[i]?sheetLabel(by(choices,values[i]))||values[i]:(i18n.lang()==='ru'?'Пусто':'—')).join(' · '));
  }
  function refCell(b,d){
    const code=d[3];
    if(b.type==='bot')return b.side==='right'?code.replace(/^E/,'L').replace(/^G/,'N'):code;
    return /\d/.test(code)?code:code+(b.ref||(b.type==='dragon'?5:3));
  }
  function cellItem(arr,address){
    const parts=/^([A-Z]+)(\d+)$/.exec(address);if(!parts)return;
    const c=[...parts[1]].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;
    return arr?.[Number(parts[2])-1]?.[c];
  }
  function modLabels(kind,id,scope,slots){
    const choices=eng.modules(kind,id,scope);return slots.map(m=>m?names(by(choices,m))||m:'Пусто');
  }
  const weaponModuleLetters = {
    Damage:'У', RateOfFire:'А', AmmoCapacity:'О', Durability:'З', ReloadDuration:'П',
    LaserPower:'Н', LaserCooling:'О', ThermalComponents:'Т'
  };
  function weaponModuleCode(build){
    if(!build.mods.some(Boolean))return '—';
    const slots=Array.from({length:entity(build).slots},(_,i)=>build.mods[i] || '');
    const labels=modLabels('weapon',build.weapon,undefined,slots);
    const code=slots.map((id,i)=>id?(i18n.modCode(id,'weapon') || weaponModuleLetters[id] || labels[i][0].toLocaleUpperCase('ru')):'—').join('');
    return h('abbr',{title:labels.join(' · ')},code);
  }
  function referenceRow(b){
    const type=b.type==='dragon'?'dragon':'weapon',rows=snap.references[titles[type]].values,start=type==='dragon'?5:3;
    const eq=(r,i)=>{
      if(i+1<start||!r)return false;
      const e=entity(b);if(![e.id,e.name,e.ru].includes(r[0]))return false;
      const opts=eng.modules('weapon',b.weapon);
      return Array.from({length:e.slots},(_,j)=>{
        const id=b.mods[j],actual=r[j+1];if(!id)return actual==null||actual==='';
        const m=by(opts,id);return m&&[m.id,m.name,m.ru].includes(actual);
      }).every(Boolean);
    };
    if(Number.isInteger(b.ref)&&eq(rows[b.ref-1],b.ref-1))return b.ref;
    const match=rows.findIndex(eq);if(match>=0)return match+1;
    const formulaRows=snap.references[titles[type]].formulas;
    const template=formulaRows.findIndex((r,i)=>i+1>=start&&r?.slice(5,11).some(v=>typeof v==='string'&&v.startsWith('=')) &&
      (rows[i] || []).slice(0,5).every(v=>v==null||v===''));
    if(template>=0)return template+1;
    return start;
  }
  function audit(b){
    const tab=titles[b.type], r=b.type==='bot'?3:referenceRow(b), isRight=b.side==='right', e=entity(b);
    const listMods=sheetMods;
    if(isLaser(b)){
      const sc=b.scenario,weaponClock=sc.laserTimeline==='weapons';
      const calc=weaponClock?titles.weapon:titles.dragon;
      const row=weaponClock?referenceRow(b):3;
      const cells=weaponClock?[['H1',sc.priorBurst??'—'],['D1',sc.cover+' с в укрытии'],['F1',sc.fire+' с стрельбы'],['K1',sc.distance+' м'],['A'+row,sheetInput(sheetLabel(e))],['B'+row+':E'+row,listMods('weapon','DRAGON',undefined,b.mods,e.slots)]]:
        [['L1',sc.priorBurst??'—'],['B1',sc.cover+' с в укрытии'],['D1',sc.fire+' с стрельбы'],['F1',sc.preheat+' с преднагрева'],['H1',String(sc.armor*100).replace('.',',')+' % защиты'],
         ['J1',sc.distance+' м'],['B3:E3',listMods('weapon','DRAGON',undefined,b.mods,e.slots)]];
      return details('Сверить с Google Sheets',note(weaponClock?'Calculator Weapons · K1':'Используйте строку 3 Calculator Dragon для проверки лазера, включая дистанцию, преднагрев и защиту цели.'),
        table(['Куда ввести','Текущее значение'],cells.map(([c,v])=>[sheetLink(calc,c),v]),'Куда ввести'));
    }
    const inputRows=b.type==='bot'?[[isRight?'H3':'A3',sheetInput(sheetLabel(e))],...Object.entries(scopes).map(([scope,title],i)=>{
      const col=isRight?'J':'C', row=4+i*6;
      return [col+row+':'+col+(row+5),h('span',{},title+' → ',listMods('bot',b.bot,scope,b.botMods[scope],e.slots[scope]))];
    })]:[
      [b.type==='weapon'?'D1':'B1',b.scenario.cover+' с в укрытии'],[b.type==='weapon'?'F1':'D1',b.scenario.fire+' с стрельбы'],
      ...(b.type==='dragon'||b.weapon==='ROTOR'?[[b.type==='dragon'?'L1':'H1',b.scenario.priorBurst??'—']]:[]),
      ...(b.type==='weapon'?[['K1',b.scenario.distance+' м']]:[]),
      ...(b.type==='dragon'?[['F1',b.scenario.preheat+' с преднагрева'],['H1',String(b.scenario.armor*100).replace('.',',')+' % защиты'],['J1',b.scenario.distance+' м'],['B3:E3',listMods('weapon','DRAGON',undefined,b.laserMods,by(eng.weapons,'DRAGON')?.slots||4)]]:[]),
      ['A'+r,sheetInput(sheetLabel(e))],['B'+r+':E'+r,listMods('weapon',b.weapon,undefined,b.mods,e.slots)]];
    return details('Сверить с Google Sheets',
      note('Введите эти настройки в своей копии '+tab+'. Адреса ведут к соответствующим ячейкам исходной таблицы '+snap.version+'.'),
      b.type==='weapon' && b.scenario.armor>0?note('На листе Calculator Weapons урон приведён до защиты цели. Для сверки установите в рендерере защиту 0 %.'):null,
      b.type==='weapon' && e.mode==='magazine'?reloadAudit():null,
      table(['Куда ввести','Текущее значение'],inputRows.map(([address,value])=>[sheetLink(tab,address,address),value]),'Куда ввести'));
  }
  function refreshPending(){
    const invalid=!!app.querySelector('input[type="number"]:not([data-tool-input]):invalid');
    app.querySelectorAll('[data-computed]').forEach(x=>{x.hidden=invalid;});
    app.querySelectorAll('[data-needs-valid]').forEach(x=>{x.disabled=invalid;});
    const p=document.getElementById('validation-message');if(p){p.hidden=!invalid;if(invalid){const el=app.querySelector('input[type="number"]:not([data-tool-input]):invalid');const label=el.labels?.[0]?.querySelector('span')?.textContent||'Значение';p.textContent=label+' — '+(el.validity.customError?el.validationMessage:el.validity.valueMissing?'введите число.':el.min!==''&&el.max!==''?'введите число от '+el.min+' до '+el.max+'.':'введите число не меньше '+el.min+'.');}}
  }
  function numberField(label,id,value,callback,min=0,max=null,step='any',optional=false){
    const input=h('input',{id,type:'number',inputmode:'decimal',value,step,min,max,required:!optional,'aria-describedby':'validation-message'});
    const valid=()=>input.validity.valid&&(optional&&input.value===''||Number.isFinite(input.valueAsNumber));
    input.addEventListener('input',()=>{input.setAttribute('aria-invalid',String(!valid()));refreshPending();});
    input.addEventListener('change',()=>{if(valid())callback(input.valueAsNumber);else refreshPending();});
    return field(label,input);
  }
  function scenarioFields(b,type,callback,live=false){
    const s=b.scenario,fields=[['cover','Укрытие, с'],['fire','Стрельба, с'],...(type==='dragon'?[['preheat','Преднагрев, с']]:[]),['distance','Дистанция, м'],['armor','Защита цели, %']];
    if(isLaser(b)||b.weapon==='ROTOR'||type==='dragon')fields.push(['priorBurst','Очередь до укрытия, с (пусто — перегрев)']);
    const grid=h('div',{class:'form-grid field-grid'});
    const commit=()=>{
      if(grid.querySelector('input:invalid')){refreshPending();return;}
      let changed=false;
      for(const [k] of fields){
        const n=grid.querySelector('#sc-'+k).valueAsNumber, next=k==='armor'?n/100:k==='priorBurst'&&Number.isNaN(n)?null:n;
        if((s[k]??null)!==next){s[k]=next;changed=true;}
      }
      if(changed)callback();
    };
    for(const [k,label] of fields)grid.append(numberField(label,'sc-'+k,k==='armor'?s[k]*100:s[k],commit,0,k==='armor'?100:['dragon','laser'].includes(type)&&(k==='fire'||k==='preheat')?660:null,'any',k==='priorBurst'));
    if(type==='dragon'){
      const horizon=()=>{
        const f=grid.querySelector('#sc-fire'),p=grid.querySelector('#sc-preheat');
        const text=f.valueAsNumber+p.valueAsNumber>660?'Преднагрев и стрельба вместе ограничены 660 секундами.':'';
        f.setCustomValidity(i18n.t(text));p.setCustomValidity(i18n.t(text));
        f.setAttribute('aria-invalid',String(!f.validity.valid));p.setAttribute('aria-invalid',String(!p.validity.valid));refreshPending();
      };
      grid.addEventListener('input',horizon);
    }
    if(live)grid.addEventListener('input',commit);
    return grid;
  }
  const validityMessage=()=>h('p',{id:'validation-message',class:'notice error',role:'alert',hidden:true},'Проверьте выделенное числовое поле. Введите значение в допустимом диапазоне.');
  function modulesGrid(kind,id,scope,ids,count,onUpdate,prefix){
    const opts=eng.modules(kind,id,scope);
    return h('div',{class:'form-grid field-grid'},Array.from({length:count},(_,i)=>choose('Слот '+(i+1),prefix+'-'+i,opts,ids[i]||'',value=>{
      while(ids.length<=i)ids.push('');ids[i]=value;onUpdate();
    },true)));
  }
  function persistSaved(){return storeLocal(buildsKey,{schema:2,kind:'bot-builds',builds:saved});}
  function buildToolbar(opts) {
    const {prefix, options, selectedId, name, onSelect, onLoad, onName, onSave} = opts;
    const nameInput = h('input',{id:prefix+'-name',type:'text',value:name,maxlength:90,autocomplete:'off'});
    nameInput.addEventListener('input',()=>onName(nameInput.value));
    const select = choose(opts.choiceLabel || 'Выбрать сборку',prefix+'-select',options,selectedId,onSelect);
    if(!options.length){
      const emptySelect=select.querySelector('select');emptySelect.append(h('option',{},'Нет сохранённых сборок'));emptySelect.disabled=true;
    }
    const load = button('Загрузить',()=>onLoad(select.querySelector('select').value));
    load.id=prefix+'-load';load.disabled = !options.length;
    const save = button(opts.saveLabel || 'Сохранить',()=>onSave(nameInput.value.trim()),true);
    save.id=prefix+'-save';save.setAttribute('data-needs-valid','');
    return h('section',{class:'panel build-toolbar','aria-label':opts.title || 'Управление сборкой'},
      field(opts.nameLabel || 'Название сборки',nameInput),save,select,load,opts.extra || []);
  }
  const visibleMetrics={
    weapon:[
      ['windowDamage','Урон в сценарии',''],['windowDps','DPS в сценарии','ур./с'],['windowTime','Время в сценарии','с'],
      ['average','Средний DPS','ур./с'],['burst','DPS до разряда','ур./с'],
      ['burstTime','Время до разряда','с'],['burstDamage','Урон до разряда',''],['reload','Перезарядка','с'],
      ['salvo','Урон за выстр.',''],['rate','Скорострельность','выстр./с']
    ],
    bot:[
      ['ehp','Средняя прочность','HP'],['apEhp','Только против БОПС','HP'],['heEhp','Только против БКС','HP'],
      ['ap','Защита от БОПС','%'],['he','Защита от БКС','%'],['tower','Броня башни','HP'],['core','Броня ядра','HP'],
      ['walk','Скорость хода','км/ч'],['sprint','Скорость спринта','км/ч','SPRINT'],['sprintCooldown','Перезарядка спринта','с','SPRINT'],
      ['sprintDuration','Длительность спринта','с','SPRINT'],['sprintDistance','Дистанция спринта','м','SPRINT'],
      ['jump','Ускорение прыжка','см/с²','JUMP'],['jumpCooldown','Перезарядка прыжка','с','JUMP'],
      ['flight','Скорость полёта','км/ч','FLIGHT'],['flightAccel','Ускорение полёта','см/с²','FLIGHT'],
      ['verticalSpeed','Вертикальная скорость','км/ч','FLIGHT'],['flightReady','Готовность полёта','с','FLIGHT'],
      ['radar','Радар','м'],['signature','Открытость радару','%']
    ]
  };
  const laserRows=[
    ['reduction','Ср. снижение защиты','п.п.'],['da','Damage Amplification (DA)','%']
  ];
  const editorState = Object.fromEntries(['weapon','bot'].map(type=>[
    type,{name:names(entity(active[type])),selected:'',loaded:null,pinned:[],commonScenario:type==='weapon'}
  ]));
  const draftNames=globalThis.BOT_BUILD_NAMES;
  const displayBuildName=(id,raw)=>globalThis.BOT_I18N?.savedName?.(id,raw)||raw;
  function buildOptions(entries){
    const options=entries.map(e=>({id:e.id,label:displayBuildName(e.id,e.name)}));
    return options.map(opt=>{
      const twins=options.filter(other=>other.label===opt.label);
      if(twins.length===1)return opt;
      const tail=opt.id.slice(-6);
      const tag=twins.some(other=>other.id!==opt.id&&other.id.endsWith(tail))?opt.id:tail;
      return {...opt,label:opt.label+' · #'+tag};
    });
  }
  // Changes of equipment detach the edited build. Manual and loaded labels
  // stay literal until the equipment actually changes.
  function rememberComponent(type,name,selected,loaded,autoName=false){
    const state=editorState[type];
    Object.assign(state,{name,selected,loaded,autoName});
    if(draftNames)state.signature=draftNames.signature(type,active[type]);
  }
  function refreshBuildNames(){
    if(!draftNames)return;
    for(const type of ['weapon','bot']){
      const state=editorState[type],b=active[type],key=draftNames.signature(type,b);
      if(state.signature!==key){state.loaded=null;state.autoName=true;}
      state.signature=key;
      if(state.autoName)state.name=draftNames.name(eng,type,b);
      for(const pin of state.pinned){
        if(pin.autoName)pin.name=pin.draftName=draftNames.name(eng,type,pin.build);
      }
    }
    globalThis.BOT_FULL_UI?.refreshBuildNames?.(eng);
  }
  let objective = 'windowDamage', opt = null;
  const allBuilds = ()=>saved;
  function saveComponent({id,name,build}) {
    name=String(name || '').trim();
    if(!name||name.length>90)throw Error('Введите название сборки длиной от 1 до 90 символов.');
    const clean = validateBuild(build);
    const prev = saved.find(p=>p.id===id);
    const replace = prev && prev.name===name;
    if(!replace && saved.length>=200)throw Error('Достигнут предел в 200 компонентов. Удалите ненужную сборку.');
    const item = {id:replace?id:'u-'+(globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)),name,build:clean};
    if(replace)saved=saved.map(p=>p.id===id?item:p);else saved.push(item);
    const persisted=persistSaved();
    tell('Сборка «'+name+'» сохранена'+(persisted?'.':enhanced?' в текущем сеансе. Для переноса используйте гараж Google Sheets.':' в текущем сеансе. Для переноса используйте экспорт JSON.'));
    return item;
  }
  function loadComponent(type,id) {
    const item=by(allBuilds(),id);
    if(!item||item.build.type!==type)throw Error('Сборка отсутствует в списке.');
    active[type]=validateBuild(item.build);
    rememberComponent(type,item.name,id,id);
    opt=null;tell('Загружена сборка «'+item.name+'».');redraw();
  }
  const safeAction=fn=>()=>{try{fn();}catch(e){tell(e.message);redraw();}};
  function removeComponent(id){
    const entry=by(saved,id);
    if(!entry)return;
    const remaining=saved.filter(item=>item.id!==id);
    const label=by(buildOptions(saved.filter(p=>p.build.type===entry.build.type)),id).label;
    const status=deleteSavedEntry(entry,label,buildsKey,{schema:2,kind:'bot-builds',builds:remaining});
    if(!status)return;
    saved=remaining;
    const state=editorState[entry.build.type];
    if(state){
      for(const draft of [state,...state.pinned]){
        if(draft.loaded===id){
          draft.name=displayBuildName(id,draft.name);
          if('draftName' in draft)draft.draftName=displayBuildName(id,draft.draftName);
          draft.loaded=null;
        }
        if(draft.selected===id)draft.selected=draft.loaded||'';
      }
    }
    tell(status);
    redraw();
  }
  function topControls(type,b){
    const state=editorState[type], options=allBuilds().filter(p=>p.build.type===type);
    if(!by(options,state.selected))state.selected=options[0]?.id || '';
    const presentedName=displayBuildName(state.loaded,state.name);
    const remove=button('Удалить сборку',safeAction(()=>removeComponent(state.selected)));
    remove.id=type+'-build-delete';remove.disabled=!state.selected;
    const toolbar=buildToolbar({prefix:type+'-build',options:buildOptions(options),selectedId:state.selected,name:presentedName,
      extra:[remove],
      title:type==='bot'?'Сборка корпуса':'Сборка оружия',onSelect:id=>{state.selected=id;},
      onName:name=>{state.autoName=false;state.name=name;const header=document.getElementById('live-name');if(header)header.textContent=name.trim() || names(entity(b));},
      onLoad:id=>safeAction(()=>loadComponent(type,id))(),
      onSave:name=>safeAction(()=>{
        const item=saveComponent({id:state.loaded,name:name===presentedName?state.name:name,build:b});rememberComponent(type,item.name,item.id,item.id);redraw();
      })()
    });
    return toolbar;
  }
  const movementNames = {SPRINT:'Спринт',JUMP:'Прыжок',FLIGHT:'Полёт',NONE:'Ход'};
  function comparisonBar(value,base,maximum,d,minimum=0,current=false){
    const attrs={class:'comparison-value','data-stat':d[0],'data-label':d[1]};
    if(!Number.isFinite(value))return h('span',{...attrs,title:'Показатель для этой сборки не определён.'},'—');
    const number=h('strong',{...attrs,'data-value':value},display(value,d));
    if(!Number.isFinite(base))return number;
    const delta=value-base,eps=1e-10*Math.max(1,Math.abs(value),Math.abs(base));
    const direction=Math.abs(delta)<=eps?'equal':delta>0?'up':'down';
    const span=maximum-minimum,width=n=>span>0?(100*n/span)+'%':'0%';
    const range=(a,b)=>'left:'+width(a-minimum)+';width:'+width(Math.max(0,b-a));
    const commonStart=Math.max(Math.min(base,0),Math.min(value,0)), commonEnd=Math.min(Math.max(base,0),Math.max(value,0));
    const unit=d[2]==='%'?'п.п.':d[2];
    const diffText=direction==='equal'?'без изменения':(direction==='up'?'+':'−')+numval(Math.abs(delta),d[0])+(unit?' '+unit:'');
    const track=h('span',{class:'comparison-bar','aria-hidden':'true'},
      h('i',{class:'comparison-base',style:range(commonStart,commonEnd)}),
      direction!=='equal'?h('i',{class:'comparison-delta '+direction,style:range(Math.min(base,value),Math.max(base,value))}):null,
      minimum<0&&maximum>0?h('i',{class:'comparison-zero',style:'left:'+width(-minimum)}):null);
    return h('div',{class:'comparison-reading','data-direction':direction},number,track,
      current?null:h('small',{class:'delta-text'},diffText));
  }
  function comparisonValues(d,values){
    const known=values.filter(Number.isFinite),base=known.length>1?values[0]:null;
    const minimum=Math.min(0,...known),maximum=Math.max(0,...known);
    return values.map((value,i)=>comparisonBar(value,base,maximum,d,minimum,i===0));
  }
  const comparisonKey=()=>note('Относительно текущей сборки зелёный участок показывает увеличение, красная штриховка — уменьшение.');
  function optimizerTable(b,objectives,chooseOption){
    const baseline=evaluate(b),rows=opt.map(item=>({item,stats:eng.weapon(b.weapon,item.mods,b.scenario)}));
    const showHp=rows.some(x=>x.item.mods.includes('Durability'));
    const defs=showHp?[...objectives,['hp','HP оружия','HP']]:objectives;
    const maxima=defs.map(([key])=>Math.max(0,baseline[key]||0,...rows.map(x=>x.stats[key]||0)));
    const matrix=[];
    for(const {item,stats} of rows){
      const code=weaponModuleCode({...b,mods:item.mods});
      matrix.push([code,...defs.map((d,index)=>d[0]==='hp'&&!item.mods.includes('Durability')?'—':comparisonBar(stats[d[0]],baseline[d[0]],maxima[index],d)),
        button('Применить',()=>chooseOption(item))]);
    }
    const grid=table(['Модули',...defs.map(d=>d[1]),''],matrix,'Варианты подбора');
    grid.classList.add('optimizer-results');
    grid.querySelectorAll('thead th').forEach((el,i)=>{
      if(defs[i-1]?.[0]===objective){el.setAttribute('aria-sort','descending');el.title='Сортировка по убыванию';el.append(' ↓');}
    });
    const reference=defs.map(d=>d[1]+' '+display(baseline[d[0]],d)).join(' · ');
    return h('section',{id:'opt-options',class:'panel stack optimizer-options','data-computed':true},h('h2',{},'Подбор модулей'),
      h('p',{class:'current-values'},'Текущая сборка · ',weaponModuleCode(b),' · '+reference),grid,
      note('Белая часть — общий уровень с текущей сборкой, зелёная — прирост, красная штриховка — потеря. Все строки рассчитаны для одного сценария.'));
  }
  const reloadDescription=()=>note('Принудительная перезарядка. При уходе в укрытие игрок перезаряжает непустой магазин. Если перезарядка уже идёт, таймер продолжается. Показан второй выход после такой же атаки из полного магазина.');
  const reloadAudit=()=>note('В таблице магазин пуст в начале укрытия. Рендерер учитывает перезарядку, которая могла начаться ещё во время первой атаки.');
  const optimizationObjectives=()=>['windowDamage','average','burst'].map(key=>visibleMetrics.weapon.find(d=>d[0]===key));
  function installOption(b,o){
    const previous=b.mods;
    b.mods=[...o.mods];delete b.ref;
    if(b.mods.some((id,i)=>id==='Durability'&&previous[i]!==id))opt=null;
  }
  const useOption=(b,o)=>{installOption(b,o);tell('Выбранный вариант установлен.');redraw();};
  function combatScenario(b){
    if(b.type==='bot'){
      return h('div',{class:'scenario-readonly'},h('p',{},'Тип движения · ',h('strong',{},movementNames[moveType(b)] || 'Ход')),note('Средняя прочность равна средней эффективной прочности башни против БОПС и БКС плюс прочность ядра.'));
    }
    const objectives=optimizationObjectives();
    const optimize=apply=>{
      opt=eng.optimize(b.weapon,b.scenario,objective,b.mods).slice(0,6);
      if(!opt.length)tell('Для этого оружия выбранный показатель не определён.');
      else if(apply){installOption(b,opt[0]);tell('Применён лучший вариант для выбранного показателя.');}
      else tell('Рассчитаны варианты модулей для текущего сценария.');
      redraw();
    };
    const laser=isLaser(b), timeline=b.scenario.laserTimeline || 'dragon';
    const controls=h('div',{class:'stack'},laser?choose('Отсчёт времени Dragon','laser-timeline',
      [{id:'weapons',label:'С открытия'},{id:'dragon',label:'С преднагревом'}],timeline,v=>{
        b.scenario.laserTimeline=v;if(v==='dragon' && b.scenario.fire+b.scenario.preheat>660)b.scenario.preheat=0;
        opt=null;redraw();
      }):null,scenarioFields(b,laser?(timeline==='weapons'?'laser':'dragon'):'weapon',()=>{
      opt=null;document.getElementById('opt-options')?.remove();
      document.getElementById('calc-results')?.replaceWith(comparison('weapon',b));
      refreshPending();
    },true),
      choose('Цель подбора','opt-objective',objectives.map(d=>({id:d[0],label:d[1]})),objective,id=>{objective=id;opt=null;redraw();}));
    const auto=button('Максимизировать',safeAction(()=>optimize(true))), search=button('Подобрать',safeAction(()=>optimize(false)));
    auto.id='opt-apply';search.id='opt-search';
    for(const action of [auto,search])action.setAttribute('data-needs-valid','');
    if(laser)controls.append(note(timeline==='weapons'?'Ожидание готовности луча входит во время стрельбы.':'Сначала луч остывает до готовности, затем идёт преднагрев, затем выбранное окно стрельбы.'));
    if(b.weapon==='ROTOR'){
      controls.append(note('Ротор сохраняет около 10% урона на 400 м. Между точками используется линейная оценка.'));
      if(evaluate(b).estimatedDuration)controls.append(note('Длительность этой комбинации модулей оценена.'));
    }
    if(entity(b).mode==='magazine')controls.append(reloadDescription());
    if(b.mods.includes('Durability'))controls.append(note('Подбор и максимизация сохраняют защиту в установленных слотах.'));
    controls.append(h('div',{class:'toolbar'},auto,search));
    if(opt?.length && !enhanced){
      const metric=objectives.find(d=>d[0]===objective);
      controls.append(h('div',{id:'opt-options','data-computed':true},
        table(['Модули',metric[1],''],opt.map(o=>[modLabels('weapon',b.weapon,undefined,o.mods).join(' · ') || 'Без модулей',display(o.score,metric),button('Применить',()=>useOption(b,o))]),'Варианты подбора')));
    }
    return controls;
  }
  function captureComponent(type){
    const {name,selected,loaded,autoName}=editorState[type], build=clone(active[type]);
    return {name:name.trim() || names(entity(build)),draftName:name,selected,loaded,autoName,build};
  }
  function promoteComponent(type,index){
    const state=editorState[type], pinned=state.pinned[index];
    const previous=captureComponent(type);
    active[type]=pinned.build;
    rememberComponent(type,pinned.draftName,pinned.selected,pinned.loaded,pinned.autoName);
    state.pinned[index]=previous;
    opt=null;tell('«'+pinned.name+'» теперь текущая сборка.');redraw();
  }
  function pinCurrent(type){
    const state=editorState[type];
    if(state.pinned.length>=3){tell('В сравнении уже три зафиксированные сборки. Уберите одну, чтобы добавить следующий вариант.');redraw();return;}
    state.pinned.push(captureComponent(type));
    tell('Сборка зафиксирована. Текущую конфигурацию можно менять.');redraw();
  }
  const extraState={sprint:{value:'400',open:false},emp:{value:'5',open:false}};
  function secondaryTool(key,title,label,id,headers,entries,stats,compute,hint){
    const state=extraState[key], detailsNode=h('details',{class:'scenario-tool',open:state.open});
    const input=h('input',{id,type:'number','data-tool-input':'true',inputmode:'decimal',min:0,step:'any',value:state.value,required:true});
    const result=h('div',{class:'scenario-tool-results','aria-live':'polite'});
    const update=()=>{
      state.value=input.value;
      const valid=input.validity.valid&&(optional&&input.value===''||Number.isFinite(input.valueAsNumber));
      input.setAttribute('aria-invalid',String(!valid));
      result.replaceChildren(valid?table(headers,entries.map((e,i)=>[h('span',{translate:'no'},e.name),...compute(stats[i],input.valueAsNumber)]),title):note('Введите неотрицательное число.'));
    };
    detailsNode.addEventListener('toggle',()=>{if(detailsNode.isConnected)state.open=detailsNode.open;});
    input.addEventListener('input',update);update();
    detailsNode.append(h('summary',{},title),field(label,input),result,note(hint));
    return detailsNode;
  }
  function extraBotCalculations(entries,stats){
    const sprint=enhanced && stats.some(v=>v.movement==='SPRINT')?
      secondaryTool('sprint','Хватит ли спринта до рубежа?','Дистанция до рубежа, м','sprint-target',['Сборка','Время до рубежа','Результат'],
        entries,stats,(v,x)=>{
          const z=eng.sprintTo(v,x);
          if(!z)return ['—','Спринт недоступен'];
          return [z.reachable?format.format(z.time)+' с':'—',z.reachable?'Достижимо':'Не хватает '+format.format(z.shortfall)+' м'];
        },'Старт с полностью готовым спринтом на ровном участке. Учитывается один непрерывный спринт.'):null;
    const emp=secondaryTool('emp','Длительность ЭМИ','Номинальная длительность импульса, с','emp-duration',['Сборка','Сопротивление ЭМИ','Длительность эффекта'],
      entries,stats,(v,t)=>Number.isFinite(v.empResistance)?[format.format(v.empResistance*100)+' %',format.format(eng.empDuration(t,v.empResistance))+' с']:['—','—'],
      'Длительность эффекта равна номинальному времени импульса × (1 − сопротивление корпуса).');
    return [sprint,emp];
  }
  function comparisonGroup(defs,results,captions=['Урон','DPS','Время']){
    const columns=results.map(()=>h('dl',{class:'comparison-group'}));
    defs.forEach((d,index)=>{
      const key=d[0];
      const formatDef=captions[index]==='DPS'?[key,d[1],'']:d;
      const cells=comparisonValues(formatDef,results.map(result=>result[key]));
      const compared=cells[0].classList.contains('comparison-reading');
      columns.forEach((list,col)=>{
        let cell=cells[col];
        if(compared){
          if(!cell.classList.contains('comparison-reading')){
            cell=h('div',{class:'comparison-reading'},cell,
              h('span',{class:'comparison-bar comparison-spacer','aria-hidden':'true'}));
          }
          if(!cell.querySelector('.delta-text'))cell.append(h('small',{
            class:'delta-text comparison-spacer','aria-hidden':'true'},'\u00a0'));
        }
        list.append(h('div',{class:'group-stat'},h('dt',{},captions[index]),h('dd',{},cell)));
      });
    });
    return columns;
  }
  function comparison(type,b){
    const state=editorState[type], entries=[{name:displayBuildName(state.loaded,state.name.trim() || names(entity(b))),build:b},...state.pinned.map(p=>({...p,name:displayBuildName(p.loaded,p.name)}))];
    const common=type==='weapon' && state.pinned.length>0 && state.commonScenario;
    const commonLaser=(isLaser(b)?b:entries.find(x=>isLaser(x.build))?.build)?.scenario;
    const inputs=entries.map(({build},i)=>common && i>0?{...build,scenario:{...build.scenario,...(isLaser(build)&&commonLaser?{preheat:commonLaser.preheat,laserTimeline:commonLaser.laserTimeline}:{}),cover:b.scenario.cover,fire:b.scenario.fire,distance:b.scenario.distance,armor:b.scenario.armor,priorBurst:b.scenario.priorBurst}}:build);
    const comparisonErrors=[];
    const results=inputs.map((input,i)=>{try{return evaluate(input);}catch(e){comparisonErrors.push(entries[i].name+' — '+e.message);return {};}});
    const toggle=type==='weapon' && state.pinned.length
      ?choose('Сценарий сравнения','compare-mode',[{id:'saved',label:'Сценарии сборок'},{id:'common',label:'Единый сценарий'}],common?'common':'saved',mode=>{
        state.commonScenario=mode==='common';redraw();
      }):null;
    const header=['Параметр',h('div',{class:'compare-header'},h('small',{},'Текущая'),h('strong',{id:'live-name',translate:'no'},entries[0].name)),
      ...state.pinned.map((col,i)=>{
        const promote=button('Сделать текущей',()=>promoteComponent(type,i));
        promote.id=type+'-make-current-'+i;
        const remove=button('Убрать',()=>{state.pinned.splice(i,1);redraw();});
        return h('div',{class:'compare-header'},h('small',{},'Зафиксирована'),h('strong',{translate:'no'},displayBuildName(col.loaded,col.name)),h('div',{class:'toolbar'},promote,remove));
      })];
    const detailsRows=[['Модель',...entries.map(x=>names(entity(x.build)))],['Модули',...entries.map(({build:x})=>type==='bot'?Object.entries(scopes).map(([k,label])=>label+': '+(modLabels('bot',x.bot,k,x.botMods[k]).join(' · ') || '—')).join(' / '):weaponModuleCode(x))]];
    if(type==='weapon')detailsRows.push(['Сценарий',...inputs.map(build=>{
      const s=build.scenario;
      const fields=[['Укрытие, с',s.cover],['Стрельба, с',s.fire],['Дистанция, м',s.distance],['Защита цели, %',s.armor*100]];
      if((isLaser(build)||build.weapon==='ROTOR')&&s.priorBurst!=null)fields.push(['Очередь до укрытия, с',s.priorBurst]);
      if(isLaser(build)&&s.laserTimeline!=='weapons')fields.push(['Преднагрев, с',s.preheat]);
      return h('div',{class:'build-detail-text'},fields.map(([label,value])=>h('div',{},h('span',{},label),' · '+format.format(value))));
    })]);
    else detailsRows.push(['Тип движения',...entries.map(({build:x})=>movementNames[moveType(x)] || 'Ход')]);
    const rows=[], shown=[];
    const withLaser=type==='weapon'&&entries.some(x=>isLaser(x.build));
    const defs=withLaser?[...visibleMetrics.weapon,...laserRows]:visibleMetrics[type];
    const grouped=new Set();
    function addGroup(id,label,keys){
      const columns=comparisonGroup(keys.map(key=>defs.find(d=>d[0]===key)),results);
      keys.forEach(key=>grouped.add(key));
      rows.push([label,...columns]);shown.push({group:id});
    }
    if(type==='weapon'){
      addGroup('window','В сценарии',['windowDamage','windowDps','windowTime']);
      addGroup('burst','До разряда',['burstDamage','burst','burstTime']);
    }
    for(const d of defs){
      if(grouped.has(d[0])||d[3]&&!entries.some(x=>moveType(x.build)===d[3]))continue;
      const values=results.map((r,i)=>d[3]&&moveType(entries[i].build)!==d[3]?null:r[d[0]]);
      rows.push([d[1],...comparisonValues(d,values)]);shown.push({metric:d[0]});
    }
    const output=table(header,[...rows,...detailsRows],'Сравнение сборок');
    output.dataset.columns=entries.length;
    const trs=output.querySelectorAll('tbody tr');shown.forEach((attrs,i)=>Object.assign(trs[i].dataset,attrs));
    return h('section',{id:'calc-results',tabindex:'-1',class:'panel stack results','data-computed':true},
      h('h2',{},'Сравнение'),toggle,
      entries.length>1?comparisonKey():null,h('div',{class:'comparison component-comparison'},output),
      comparisonErrors.map(banner),withLaser?note('У Dragon урон за выстрел показывает мощность на выбранной дистанции, а скорострельность — один тепловой тик в секунду.'):null,
      type==='weapon'&&entries.some(x=>!isLaser(x.build)&&!entity(x.build).showBurst)?note('Для некоторых видов оружия DPS до разряда не определён.'):null,
      type==='bot'&&results.some(x=>x.movement==='FLIGHT')?h('p',{class:'muted'},'Вертикальная скорость и время готовности Баклана взяты из справочных данных Т3. ',
        h('a',{href:'https://docs.google.com/spreadsheets/d/1_uIPYSacwl0O2UdALovPDrOxRNigtLFepEkfUaG0DyE/edit#gid=1856933147&range=AI248%3AAK279',target:'_blank',rel:'noopener noreferrer'},'Параметры Баклана')):null,
      type==='weapon'?details('Как рассчитан DPS',
        note('DPS в сценарии равен урону за выход, делённому на время атаки. Для Dragon с преднагревом в это время входит преднагрев. При нулевом времени показан прочерк.'),
        note('DPS до разряда показывает интенсивность непрерывной стрельбы. Средний DPS учитывает также перезарядку или охлаждение.')):null,
      type==='bot'?extraBotCalculations(entries,results):null,
      audit(b),h('a',{class:'jump-mobile',href:'#config'},'↑ К конфигурации'));
  }
  function editor(type){
    const b=active[type],e=entity(b), state=editorState[type];
    if(!e)return panel('Справочник пуст',note('Совместимых записей T3 нет.'));
    const update=()=>{opt=null;message='';redraw();};
    const select=choose(type==='bot'?'Корпус T3':'Оружие T3','entity',type==='bot'?eng.bots:basicWeapons(),e.id,id=>{
      if(type==='bot'){b.bot=id;b.botMods={tower:[],legs:[],core:[]};b.side='left';}
      else{b.weapon=id;b.mods=[];delete b.ref;
        if(id==='DRAGON'){
          b.scenario.fire=Math.min(b.scenario.fire,660);
          if(b.scenario.fire+b.scenario.preheat>660)b.scenario.laserTimeline='weapons';
          else b.scenario.laserTimeline??='dragon';
        }
      }
      if(state.name===names(e) || !state.name.trim())state.name=names(entity(b));
      state.loaded=null;update();
    });
    const ctrl=h('section',{id:'config',tabindex:'-1',class:'controls panel stack'},
      h('h2',{},'Конфигурация'),h('a',{class:'jump-mobile',href:'#calc-results'},'К сравнению ↓'),select);
    if(type==='weapon')ctrl.append(h('p',{class:'weapon-damage-type',id:'weapon-damage-type'},'Тип урона · ',h('strong',{},e.damageType==='Heating'?'Нагрев (Heating)':e.damageType||'Нет данных')));
    if(type==='bot')for(const [k,v] of Object.entries(scopes))ctrl.append(h('fieldset',{},h('legend',{},v),modulesGrid('bot',b.bot,k,b.botMods[k],e.slots[k],update,'m-'+k)));
    else ctrl.append(h('fieldset',{},h('legend',{},'Модули оружия'),modulesGrid('weapon',b.weapon,undefined,b.mods,e.slots,update,'m-weapon')));
    const pin=button('В сравнение',safeAction(()=>pinCurrent(type)),true);pin.id='pin-component';pin.setAttribute('data-needs-valid','');
    ctrl.append(h('fieldset',{class:'scenario-box'},h('legend',{},'Сценарий'),combatScenario(b)),pin);
    let output;try{output=comparison(type,b);}catch(err){output=panel('Расчёт недоступен',banner(err.message));}
    const results=type==='weapon'&&enhanced&&opt?.length?h('div',{class:'stack optimizer-column'},optimizerTable(b,optimizationObjectives(),o=>useOption(b,o)),output):output;
    return h('div',{class:'stack'},topControls(type,b),validityMessage(),h('div',{class:'workbench layout'},ctrl,results));
  }
  function validateBuild(input){
    if(!isObj(input)||!['weapon','bot','dragon'].includes(input.type))throw Error('Неизвестный тип сборки.');
    const b=emptyBuild(input.type), type=b.type;
    const validEntity=(items,id)=>{if(!by(items,id))throw Error('В текущем справочнике отсутствует '+String(id).slice(0,90)+'.');return id;};
    function cleanMods(items,values,max){
      if(!Array.isArray(values)||values.length>max||values.some(v=>typeof v!=='string'||(v!==''&&!by(items,v))))throw Error('Неизвестный модуль, несовместимый слот или превышен лимит слотов.');
      return [...values];
    }
    const s=input.scenario;
    if(!isObj(s))throw Error('Не задан сценарий сборки.');
    for(const k of Object.keys(b.scenario)){
      if(!Number.isFinite(s[k])||s[k]<0||(k==='armor'&&s[k]>1))throw Error('Некорректное поле сценария: '+k+'.');
      b.scenario[k]=s[k];
    }
    if(s.priorBurst!=null){
      if(!Number.isFinite(s.priorBurst)||s.priorBurst<0)throw Error('Проверьте длительность очереди до укрытия.');
      b.scenario.priorBurst=s.priorBurst;
    }
    if(type==='weapon' && input.weapon==='DRAGON'){
      const mode=s.laserTimeline || 'dragon';
      if(!['weapons','dragon'].includes(mode))throw Error('Неизвестный режим времени Dragon.');
      b.scenario.laserTimeline=mode;
      if(s.fire+(mode==='dragon'?s.preheat:0)>660)throw Error('Время расчёта Dragon ограничено 660 с.');
    }
    if(type==='dragon'&&s.fire+s.preheat>660)throw Error('Стрельба и преднагрев вместе превышают 660 с.');
    if(type==='bot'){
      b.bot=validEntity(eng.bots,input.bot);if(!isObj(input.botMods))throw Error('Не указаны слоты робота.');
      for(const scope of Object.keys(scopes))b.botMods[scope]=cleanMods(eng.modules('bot',b.bot,scope),input.botMods[scope],entity(b).slots[scope]);
      b.side=input.side==='right'?'right':'left';
    }else{
      b.weapon=validEntity(type==='weapon'?basicWeapons():mediums(),input.weapon);
      b.mods=cleanMods(eng.modules('weapon',b.weapon),input.mods,entity(b).slots);
      if(type==='dragon')b.laserMods=cleanMods(eng.modules('weapon','DRAGON'),input.laserMods,by(eng.weapons,'DRAGON').slots);
      if(Number.isInteger(input.ref)&&input.ref>=(type==='dragon'?5:3)&&input.ref<=Math.max(snap.references[titles[type]].values.length,snap.references[titles[type]].formulas.length)){
        b.ref=input.ref;b.ref=referenceRow(b);
      }
    }
    evaluate(b);
    return b;
  }
  function parseBuildFile(json){
    if(!isObj(json)||![1,2].includes(json.schema)||json.kind!=='bot-builds'||!Array.isArray(json.builds)||json.builds.length>200)throw Error('Ожидается JSON B.O.T. со списком до 200 сборок.');
    const ids=new Set();
    return json.builds.map(obj=>{
      if(!isObj(obj)||typeof obj.name!=='string'||!obj.name.trim()||obj.name.length>90||typeof obj.id!=='string'||!/^u-[\w-]{1,100}$/.test(obj.id)||ids.has(obj.id))throw Error('У сборки отсутствует допустимое название или уникальный ID.');
      ids.add(obj.id);return {id:obj.id,name:obj.name.trim(),build:validateBuild(BOT_FULL_ENGINE.decodeSavedBuild(obj.build,json.schema,false))};
    });
  }
  function jsonDownload(name,obj){
    const u=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json;charset=utf-8'}));
    const a=h('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
  }
  function jsonFile(label,id,limit,handler){
    const el=h('input',{id,type:'file',accept:'.json,application/json'});
    el.addEventListener('change',async()=>{
      if(!el.files.length)return;
      try{const f=el.files[0];if(f.size>limit)throw Error('Размер файла превышает '+format.format(limit/1048576)+' МБ.');const json=JSON.parse(await f.text());await handler(json);}
      catch(e){tell('Импорт отклонён. '+e.message);redraw();}
      finally{el.value='';}
    });return field(label,el);
  }
  function loadSaved(){
    if(!has(4))return;
    const currentText=readLocal(buildsKey);
    const text=currentText ?? readLocal(previousBuildsKey) ?? readLocal(oldBuildsKey);
    try{
      saved=parseBuildFile(text===null?globalThis.BOT_INITIAL_GARAGE.components:JSON.parse(text));
      if(currentText===null)persistSaved();
      for(const type of ['weapon','bot']){
        const first=saved.find(item=>item.build.type===type);
        if(first){
          active[type]=clone(first.build);
          rememberComponent(type,first.name,first.id,first.id);
        }
      }
    }
    catch{message=enhanced?'Сохранённые компоненты не прошли проверку. Исходная запись осталась в хранилище браузера.':'Сохранённые сборки не прошли проверку. Экспорт исходной записи доступен в разделе «Данные».';brokenSaved=text;}
  }
  let brokenSaved='';loadSaved();
  active.weapon.scenario=initialScenario(active.weapon.scenario);
  function componentTransfer(){
    const exportData=()=>jsonDownload('bot-components.json',{schema:2,kind:'bot-builds',dataVersion:snap.version,builds:saved});
    const importData=payload=>{
      const incoming=parseBuildFile(payload),result=[...saved];let added=0;
      for(const obj of incoming){
        const prev=by(result,obj.id);
        if(prev){if(JSON.stringify(prev)!==JSON.stringify(obj))throw Error('ID «'+obj.name+'» уже используется изменённой версией.');}
        else {result.push(obj);added++;}
      }
      if(result.length>200)throw Error('В итоговом списке больше 200 компонентов.');
      saved=result;tell('Добавлено компонентов: '+added+'. '+(persistSaved()?'Список сохранён.':'Список доступен в текущем сеансе.'));redraw();
    };
    const selector=saved.length?choose('Сохранённый компонент','component-delete-id',buildOptions(saved),saved[0].id,()=>{}):null;
    const deletion=selector?h('div',{class:'toolbar'},selector,button('Удалить компонент',safeAction(()=>removeComponent(selector.querySelector('select').value)))):null;
    if(enhanced)return deletion?details('Удалить компонент из локального гаража',deletion):null;
    return details('Перенос и удаление компонентов',note('Этот JSON содержит сохранённые корпуса, оружие и комплекты Dragon из версии 1.0. Полные боты экспортируются на вкладке «Сборки».'),
      h('div',{class:'toolbar'},button('Экспорт компонентов JSON',exportData),jsonFile('Импорт компонентов JSON','import-builds',1048576,importData)),
      deletion,
      brokenSaved?button('Скачать исходную запись хранилища',()=>jsonDownload('bot-builds-recovery.json',(()=>{try{return JSON.parse(brokenSaved);}catch{return {raw:brokenSaved};}})())):null);
  }
  function fullApi(){
    return {h,sheetInput,sheetLabel,sheetMods,button,table,panel,note,details,banner,field,choose,numberField,display,format,eng,snap,saved,garagePanel:enhanced?garagePanel:null,
      getActive:type=>clone(active[type]),initialScenario,tell,redraw,validateBuild,saveComponent,jsonDownload,jsonFile,sourceURL,sheetLink,readLocal,storeLocal,
      buildToolbar,buildOptions,deleteSavedEntry,componentTransfer,visibleMetrics,comparisonValues,comparisonKey,comparisonGroup,reloadDescription,reloadAudit,validityMessage,refreshPending,scenarioFields,modulesGrid,scopes,names,clone};
  }
  function fullPage(){
    if(typeof globalThis.BOT_FULL_UI!=='function')throw Error('Модуль полных сборок не подключён.');
    return globalThis.BOT_FULL_UI(fullApi());
  }
  const garageSettingsKey='bot-renderer.2.3.garage-target', garageBaselineKey='bot-renderer.2.3.garage-baseline';
  const pendingPrefix='bot-renderer.2.3.garage-delete.', historyPrefix=garageBaselineKey+'.';
  const garageDefaultUrl='https://docs.google.com/spreadsheets/d/'+original.spreadsheetId+'/edit#gid=1177426417';
  function readGarageSetting(key){
    try{return JSON.parse(readLocal(key));}catch{return null;}
  }
  const garageSettings=readGarageSetting(garageSettingsKey);
  let garageUrl=typeof garageSettings?.url==='string'?garageSettings.url:garageDefaultUrl;
  let garageTab=typeof garageSettings?.tab==='string'?garageSettings.tab:'', garageBusy=false;
  let garageBaseline=readGarageSetting(garageBaselineKey), garageStatus='';
  const garageExpanded={data:true,builds:false};
  function garageTarget(saveBinding=true){
    const entered=garageUrl.trim(), binding=BOT_GARAGE_API.parseBinding(entered,garageTab.trim());
    const key=JSON.stringify([binding.spreadsheetId,binding.tabName||'',binding.gid??null]);
    let urlGid=binding.gid;
    if(binding.tabName)try{urlGid=BOT_GARAGE_API.parseBinding(entered,'').gid;}catch{}
    const url='https://docs.google.com/spreadsheets/d/'+binding.spreadsheetId+'/edit'+(urlGid!=null?'#gid='+encodeURIComponent(urlGid):'');
    if(saveBinding)storeLocal(garageSettingsKey,{url,tab:garageTab.trim()});
    return {binding,key};
  }
  function rememberGarage(key,result,rows){
    const state={spreadsheetId:result.spreadsheetId,gid:result.gid,title:result.title,exists:result.exists,rows};
    garageBaseline={key,state};
    storeLocal(garageBaselineKey,garageBaseline);
    storeLocal(historyPrefix+key,state);
  }
  function sameSheet(a,b){
    if(!a||!b||a.spreadsheetId!==b.spreadsheetId)return false;
    if(a.gid!=null&&b.gid!=null)return a.gid===b.gid;
    const title=a.tabName||a.title;
    return !!title&&title===(b.tabName||b.title);
  }
  function knownBaseline(binding,key){
    garageBaseline=readGarageSetting(garageBaselineKey)||garageBaseline;
    if(garageBaseline?.key===key||sameSheet(binding,garageBaseline?.state))return garageBaseline.state;
    return readGarageSetting(historyPrefix+key);
  }
  function exportBaseline(binding,key){
    const previous=knownBaseline(binding,key);
    if(previous)return previous;
    const shipped=globalThis.BOT_INITIAL_GARAGE;
    if(binding.spreadsheetId!==original.spreadsheetId ||
       !(binding.gid===1177426417 || binding.tabName==='сборки'))return undefined;
    // The distributed offline garage is a verified snapshot of this specific tab.
    return {spreadsheetId:original.spreadsheetId,gid:1177426417,title:'сборки',exists:true,
      rows:shipped.rows};
  }
  function pendingDeletes(target){
    if(!target)return [];
    let storage;try{storage=window.localStorage;void storage.length;}catch{return [];}
    const entries=[];
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);if(!key?.startsWith(pendingPrefix))continue;
      const entry=JSON.parse(storage.getItem(key));
      if(sameSheet(entry,target))entries.push({...entry,key});
    }
    return entries;
  }
  function deleteSavedEntry(entry,label,localKey,document){
    if(garageBusy)throw Error('Дождитесь завершения обмена с гаражом.');
    let target;try{target=garageTarget(false);}catch{}
    const base=target&&exportBaseline(target.binding,target.key);
    const row=(base?.rows||[]).slice(1).find(r=>r.some(v=>v!=null&&v!=='')&&BOT_GARAGE_CODEC.rowId(r)===entry.id);
    const prompt=i18n.t('Удалить сборку «'+label+'» из локального гаража?');
    const sheet=base?.title||target?.binding.tabName||('gid='+base?.gid);
    if(!confirm(prompt+(row?'\n'+i18n.t('Следующий экспорт удалит эту запись с листа')+' «'+sheet+'».':'')))return '';
    const writes=[[localKey,document]];
    if(row){
      const mark={spreadsheetId:base.spreadsheetId,gid:base.gid,title:base.title||target.binding.tabName,id:entry.id,row,
        stamp:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)};
      const key=pendingPrefix+JSON.stringify([mark.spreadsheetId,mark.gid??mark.title,entry.id]);
      writes.unshift([key,readGarageSetting(key)||mark]);
    }
    const stored=persistGarageTogether(writes);
    if(!stored&&row)throw Error('Не удалось сохранить отметку удаления. Сборка осталась в гараже.');
    if(row)return 'Сборка удалена из гаража. Удаление из таблицы ожидает экспорта.';
    return stored?'Сборка удалена из локального гаража.':'Компонент удалён из текущего сеанса.';
  }
  function mergedGarage(local,incoming,label){
    const merged=new Map(local.map(entry=>[entry.id,entry]));
    for(const entry of incoming)merged.set(entry.id,entry);
    if(merged.size>200)throw Error('После объединения '+label+' больше 200. Освободите место в локальном гараже.');
    return [...merged.values()];
  }
  function persistGarageTogether(documents){
    // Validate and serialize both collections before writing either one.
    const ready=documents.map(([key,doc])=>[key,JSON.stringify(doc)]);
    let storage,previous;
    try{storage=window.localStorage;previous=ready.map(([key])=>storage.getItem(key));}
    catch{return false;}
    let written=0;
    try{
      for(const [key,text] of ready){storage.setItem(key,text);written++;}
    }catch(error){
      for(let i=written-1;i>=0;i--){
        const key=ready[i][0];
        if(previous[i]===null)storage.removeItem(key);else storage.setItem(key,previous[i]);
      }
      if(error.name==='SecurityError' && !written)return false;
      throw Error('Браузер не смог сохранить гараж. Проверьте свободное место и повторите импорт.');
    }
    return true;
  }
  function importGarageRows(rows,hidden,previous){
    const incoming=BOT_GARAGE_CODEC.decode(eng,rows,defaults());
    const full=BOT_FULL_UI.garageAccess(fullApi());
    // A second browser may still have the unchanged copy another player removed.
    // Only reconcile records this browser has already synchronized with this sheet.
    if(previous?.rows?.length){
      const onSheet=new Set([...incoming.components,...incoming.bots].map(e=>e.id));
      const missing=previous.rows.slice(1).some(r=>r.some(v=>v!=null&&v!=='')&&!onSheet.has(BOT_GARAGE_CODEC.rowId(r)));
      if(missing){
        const old=BOT_GARAGE_CODEC.decode(eng,previous.rows,defaults());
        const localRows=BOT_GARAGE_CODEC.encode(eng,saved,full.entries);
        const local=BOT_GARAGE_CODEC.decode(eng,localRows,defaults());
        const current=new Map([...local.components,...local.bots].map(e=>[e.id,e]));
        for(const e of [...old.components,...old.bots]){
          if(onSheet.has(e.id)||hidden.has(e.id)||!current.has(e.id))continue;
          if(JSON.stringify(current.get(e.id))!==JSON.stringify(e))
            throw Error('Сборка удалена из таблицы и изменена локально. Сохраните локальную версию под новым именем и удалите старую. ID '+e.id);
          hidden.add(e.id);
        }
      }
    }
    const visible=list=>list.filter(e=>!hidden.has(e.id));
    const components=parseBuildFile({kind:'bot-builds',schema:2,builds:mergedGarage(visible(saved),visible(incoming.components),'компонентов')});
    const bots=full.validate(mergedGarage(visible(full.entries),visible(incoming.bots),'целых ботов'));
    const stored=persistGarageTogether([[buildsKey,{schema:2,kind:'bot-builds',builds:components}],[full.key,full.document(bots)]]);
    saved=components;full.replace(bots);
    return 'Импортировано компонентов: '+visible(incoming.components).length+', целых ботов: '+visible(incoming.bots).length+'.'+(stored?'':' Сборки доступны в текущем сеансе.');
  }
  const googleAuth=BOT_AUTH.create();
  function paintAuth(panel){
    const state=googleAuth.status();
    panel.querySelector('[data-remember]').checked=state.remember;
    panel.querySelector('[data-refresh-fields]').hidden=!state.remember;
    const client=panel.querySelector('[data-client]');
    if(!state.remember||document.activeElement!==client)client.value=state.client;
    const mask='••••••••';
    panel.querySelector('[data-access]').placeholder=state.hasAccess?mask:'Access token';
    panel.querySelector('[data-refresh]').placeholder=state.hasRefresh?mask:'Refresh token';
    const secret=panel.querySelector('[data-client-secret]');
    if(secret){
      secret.placeholder=state.hasSecret?mask:'Client secret';
      secret.disabled=!state.hasClient;
      if(!state.remember)secret.value='';
    }
    panel.querySelector('[data-check-refresh]').disabled=!state.hasRefresh||!state.hasClient;
    const msg=state.hasAccess?(state.remember?'Access token сохранён в этом браузере.':'Access token доступен в этой вкладке.')
      :state.hasRefresh&&state.hasClient?'Access token будет обновлён при следующем запросе.':'Введите access_token для закрытой таблицы.';
    const status=panel.querySelector('[data-auth-status]');
    status.textContent=i18n.t(msg)+(state.hasRefresh?' '+i18n.t('Refresh token сохранён.'):'');
    panel.querySelector('[data-forget]').disabled=!state.remember&&!state.hasAccess&&!state.hasRefresh;
    if(!state.remember)panel.querySelector('[data-refresh]').value='';
  }
  googleAuth.subscribe(()=>document.querySelectorAll('[data-google-auth]').forEach(paintAuth));
  function authFields(prefix){
    const secret=(suffix,placeholder)=>h('input',{id:prefix+suffix,type:'password',placeholder,autocomplete:'off',spellcheck:'false'});
    const access=secret('-token','Access token'),refresh=secret('-refresh-token','Refresh token');
    access.dataset.access='';refresh.dataset.refresh='';
    const client=h('input',{id:prefix+'-client-id',type:'text',placeholder:'OAuth Client ID',autocomplete:'off',spellcheck:'false','data-client':true});
    const clientSecret=secret('-client-secret','Client secret');clientSecret.dataset.clientSecret='';
    const remember=h('input',{id:prefix+'-remember',type:'checkbox','data-remember':true});
    const feedback=h('p',{class:'muted',role:'status','data-auth-status':true});
    const forget=button('Забыть токены',()=>{
      try{googleAuth.forget();document.querySelectorAll('[data-google-auth] input[type=password]').forEach(n=>n.value='');}
      catch(e){feedback.textContent=i18n.t(e.message);}
    });
    forget.dataset.forget='';forget.id=prefix+'-forget-tokens';
    const check=button('Проверить автообновление',async()=>{
      try{
        commit();check.disabled=true;
        await googleAuth.checkRefresh();
        feedback.textContent=i18n.t('Проверка прошла. Новый access token готов для гаража и справочников.');
      }catch(e){feedback.textContent=i18n.t(e.message);}
      finally{const state=googleAuth.status();check.disabled=!state.hasRefresh||!state.hasClient;}
    });
    check.id=prefix+'-check-refresh';check.dataset.checkRefresh='';
    const extra=h('div',{class:'stack','data-refresh-fields':true},
      note('На этом устройстве токены смогут читать скрипты рендерера и пользователи этого профиля браузера.'),
      field('Refresh token (необязательно)',refresh),field('Client ID для автоматического обновления',client),
      googleAuth.status().localCopy?field('Client secret своего клиента (в памяти вкладки)',clientSecret):note('Для клиента с Client secret откройте скачанный HTML на своём компьютере.'),
      details('Как настроить автообновление через Playground',
        h('ol',{},h('li',{},'В своём проекте Google Cloud включите Google Sheets API, настройте экран согласия OAuth и создайте OAuth-клиент типа Web application.'),
          h('li',{},'Добавьте в Authorized redirect URIs адрес https://developers.google.com/oauthplayground без завершающего слеша.'),
          h('li',{},'В настройках Playground включите Use your own OAuth credentials, вставьте свои Client ID и Client secret и выберите Offline.'),
          h('li',{},'Авторизуйте область https://www.googleapis.com/auth/spreadsheets и нажмите Exchange authorization code for tokens.'),
          h('li',{},'Введите в рендерере полученный refresh token, тот же Client ID и Client secret. Нажмите «Проверить автообновление».')),
        h('a',{href:'https://developers.google.com/oauthplayground/',target:'_blank',rel:'noopener noreferrer'},'Google OAuth Playground')),
      check);
    const panel=h('div',{class:'stack auth-fields','data-google-auth':true},
      field('Access token Google',access),h('label',{class:'auth-remember'},remember,'Сохранить токены в localStorage'),
      extra,feedback,h('div',{class:'toolbar'},forget));
    function commit(){
      googleAuth.enter({access:access.value,refresh:refresh.value,client:client.value,secret:clientSecret.value});
      access.value='';refresh.value='';clientSecret.value='';
    }
    function onEdit(){try{commit();}catch(e){feedback.textContent=i18n.t(e.message);}}
    for(const input of [access,refresh,client,clientSecret])input.addEventListener('change',onEdit);
    remember.addEventListener('change',()=>{
      const on=remember.checked;
      try{if(on)commit();googleAuth.setRemember(on);}
      catch(e){paintAuth(panel);feedback.textContent=i18n.t(e.message);}
    });
    paintAuth(panel);
    return {panel,credential:()=>{commit();return googleAuth.credential();}};
  }
  async function runGarage(action,auth){
    if(garageBusy)return;
    garageExpanded[page]=true;
    try{
      const token=auth.credential();
      if(action==='export'&&!token)throw Error('Для записи нужен временный OAuth-токен Google с доступом на редактирование.');
      if(brokenSaved)throw Error('Сохранённые компоненты не прошли проверку. Исходная запись осталась в хранилище браузера.');
      const {binding,key}=garageTarget();
      garageBusy=true;garageStatus=action==='import'?'Читаю гараж…':'Записываю гараж…';redraw();
      if(action==='import'){
        const result=await BOT_GARAGE_API.read(binding,token||undefined);
        if(!result.exists)throw Error('Вкладка гаража не найдена. Проверьте имя или создайте вкладку экспортом по имени.');
        const hidden=new Set(pendingDeletes(result).map(e=>e.id));
        const prior=exportBaseline(binding,key);
        const previous=sameSheet(prior,result)?prior:null;
        garageStatus=result.rows.length?importGarageRows(result.rows,hidden,previous):'Вкладка гаража пуста. Можно записать на неё свои сборки.';
        rememberGarage(key,result,result.rows);
      }else{
        const full=BOT_FULL_UI.garageAccess(fullApi());
        const rows=BOT_GARAGE_CODEC.encode(eng,saved,full.entries);
        const baseline=exportBaseline(binding,key);
        let marks=[];
        const result=await BOT_GARAGE_API.write(binding,token,rows,{baseline,
          deletions:current=>{marks=pendingDeletes(current);return marks.map(e=>e.row);},
          detachReferences:(merged,ids)=>BOT_GARAGE_CODEC.detachReferences(eng,merged,ids,defaults()),
          validateRows:merged=>{
          const decoded=BOT_GARAGE_CODEC.decode(eng,merged,defaults());
          parseBuildFile({kind:'bot-builds',schema:2,builds:decoded.components});
          full.validate(decoded.bots);
        }});
        // A remote-only change can be retained during export. A subsequent export
        // must still compare the local record with its last local version.
        const removed=new Set(marks.map(e=>e.id));
        if(removed.size)BOT_GARAGE_CODEC.detachReferences(eng,rows,removed,defaults());
        rememberGarage(key,result,rows.filter((r,i)=>!i||!removed.has(BOT_GARAGE_CODEC.rowId(r))));
        for(const entry of marks)if(readGarageSetting(entry.key)?.stamp===entry.stamp)localStorage.removeItem(entry.key);
        const ids=result.rows.slice(1).filter(row=>row.some(v=>v!=null&&v!=='')).map(row=>BOT_GARAGE_CODEC.rowId(row));
        const fullCount=ids.filter(id=>id.startsWith('full-')).length;
        garageStatus='Экспорт завершён. В таблице компонентов: '+(ids.length-fullCount)+', целых ботов: '+fullCount+'.';
      }
    }catch(error){garageStatus=(action==='import'?'Импорт':'Экспорт')+' не выполнен. '+error.message;}
    finally{
      garageBusy=false;tell(garageStatus);
      if(['data','builds'].includes(page)&&garageExpanded[page])message='';
      redraw();
    }
  }
  function garagePanel(){
    const view=page;
    const url=h('input',{id:'garage-url',type:'text',value:garageUrl,autocomplete:'off',spellcheck:'false',disabled:garageBusy});
    const tab=h('input',{id:'garage-tab',type:'text',value:garageTab,placeholder:'Из ссылки или «сборки»',autocomplete:'off',spellcheck:'false',disabled:garageBusy});
    const auth=authFields('garage');
    function bindingChanged(){
      garageUrl=url.value;garageTab=tab.value;garageStatus='';
      try{garageTarget();}catch{} // An incomplete field stays editable.
      showPending();
    }
    url.addEventListener('input',()=>{garageUrl=url.value;});
    tab.addEventListener('input',()=>{garageTab=tab.value;});
    url.addEventListener('change',bindingChanged);tab.addEventListener('change',bindingChanged);
    const read=button('Импорт из таблицы',()=>runGarage('import',auth)),write=button('Экспорт в таблицу',()=>runGarage('export',auth));
    read.id='garage-import';write.id='garage-export';read.disabled=write.disabled=garageBusy;
    const pendingList=h('div',{id:'garage-pending'});
    function showPending(){
      let target;try{target=garageTarget(false);}catch{}
      const pending=pendingDeletes(target?.binding);
      pendingList.hidden=!pending.length;pendingList.replaceChildren();
      if(pending.length)pendingList.append(details('Ожидают удаления при экспорте',
        h('ul',{},pending.map(entry=>h('li',{},h('span',{translate:'no'},entry.row[1]+' · #'+entry.id),
          button('Отменить отметку',safeAction(()=>{
            if(garageBusy)return;
            localStorage.removeItem(entry.key);tell('Отметка снята. Импорт восстановит сборку из таблицы.');redraw();
          })))))));
    }
    showPending();
    const section=details('Гараж Google Sheets',
      note('Оружие, корпуса и полные сборки хранятся на одной вкладке. Для личного гаража укажите свою копию таблицы. Справочники характеристик выбираются отдельно.'),
      h('div',{class:'garage-fields'},field('Ссылка на таблицу гаража',url),field('Название вкладки',tab)),auth.panel,
      note('Публичный гараж можно читать без токена. Для экспорта нужен аккаунт с правом редактирования.'),
      details('Как получить временный токен',note('В Google OAuth 2.0 Playground выберите область https://www.googleapis.com/auth/spreadsheets, нажмите Authorize APIs и войдите в Google. Нажмите Exchange authorization code for tokens и вставьте Access token в поле выше. Один токен используется для гаража и обновления справочников.'),
        h('a',{href:'https://developers.google.com/oauthplayground/',target:'_blank',rel:'noopener noreferrer'},'Открыть Google OAuth 2.0 Playground')),
      h('div',{class:'toolbar actions'},read,write),
      pendingList,
      note('Импорт обновляет совпадающие ID и добавляет новые сборки. При экспорте компоненты без модулей переносятся только в составе бота. Сборки других устройств остаются в таблице.'),
      garageStatus?h('p',{id:'garage-status',role:'status'},garageStatus):null);
    section.id='garage-sync';section.open=garageExpanded[view];
    section.addEventListener('toggle',()=>{if(section.isConnected)garageExpanded[view]=section.open;});
    return section;
  }
  if(enhanced)window.addEventListener('storage',event=>{
    try{
      if(event.key===buildsKey&&event.newValue!==null)saved=parseBuildFile(JSON.parse(readLocal(buildsKey)));
      else if(event.key===BOT_FULL_UI.garageKey)BOT_FULL_UI.reloadGarage(fullApi(),readLocal(event.key));
    }catch{tell('Изменения гаража из другой вкладки браузера не прошли проверку.');}
  });
  function boundaryEpsilon(...values){return Number.EPSILON*16*Math.max(1,...values.map(Math.abs));}
  function circles(d,a,b){
    const eps=boundaryEpsilon(d,a,b);
    if(Math.abs(d-a-b)<=eps||Math.abs(d-Math.abs(a-b))<=eps&&d>eps)return 'Зоны касаются';
    if(d>a+b)return 'Зоны разделены';
    if(d+Math.min(a,b)<=Math.max(a,b))return 'Одна зона включает другую';
    return 'Зоны пересекаются';
  }
  function diagram(d,a,b){
    const W=720,H=340,pad=32,lo=Math.min(-a,d-b),hi=Math.max(a,d+b),rMax=Math.max(a,b,1);
    const scale=Math.min((W-2*pad)/Math.max(hi-lo,1),(H-2*pad)/(2*rMax));
    const x=(W-(hi-lo)*scale)/2-lo*scale,y=H/2;
    const svg=(tag,attrs,text)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text)e.textContent=text;return e;};
    const root=svg('svg',{viewBox:'0 0 720 340',class:'radar',role:'img','aria-label':'Сечение зон A и B. '+circles(d,a,b)+'. Расстояние между центрами '+format.format(d)+' м.'});
    root.append(svg('line',{x1:0,x2:W,y1:y,y2:y,stroke:'#516276','stroke-dasharray':'4 6'}));
    for(const [letter,center,r,color,dash] of [['А',x,a,'#187092',''],['Б',x+d*scale,b,'#a35114','7 4']]){
      root.append(svg('circle',{cx:center,cy:y,r:Math.max(0,r*scale),stroke:color,fill:color,'fill-opacity':'.1','stroke-width':2,'stroke-dasharray':dash}),svg('circle',{cx:center,cy:y,r:4,fill:color}),
        svg('text',{x:center+(d*scale<28?(letter==='А'?-13:13):0),y:y-10,fill:color,'font-size':'16','font-weight':'bold','text-anchor':'middle'},letter));
    }
    return root;
  }
  function rangeDetails(r,update,weapons){
    const hasDragon=weapons.some(w=>w.id==='DRAGON');
    const localField=hasDragon?null:numberField('Порог урона, %','radar-threshold',r.threshold,v=>update('threshold',v),0,100);
    const box=h('details',{id:'radar-profile-info',class:'audit range-profile-conditions',open:r.rangeOpen},
      h('summary',{},'Условия опыта и дальность выбранного порога'),
      localField,
      note('Дальность порога рассчитана по линейной интерполяции между точками справочника.'));
    const rows=weapons.map(w=>{
      const profile=eng.rangeProfile(w.id),range=eng.thresholdRange(w.id,r.threshold);
      return [names(w),range?format.format(range.distance)+' м':'—',profile?.lastCheck||'—',
        profile?.databaseRow?sheetLink('database_dropoff','A'+profile.databaseRow,'Открыть источник'):'—'];
    });
    const grid=table(['Оружие','Дальность порога','Последняя проверка','Источник'],rows,'Условия опыта и дальность порога');
    if(localField){
      const input=localField.querySelector('input'),error=h('p',{id:'range-error',role:'status',hidden:true},'Введите порог от 0 до 100%.');
      input.dataset.toolInput='true';input.setAttribute('aria-describedby',error.id);
      input.addEventListener('input',()=>{error.hidden=input.validity.valid;grid.hidden=!input.validity.valid;});
      box.append(error);
    }
    box.append(grid,note('На диаграмме для обычного оружия показана паспортная дальность, для Dragon — дальность выбранной доли мощности.'),sheetLink('Weapons','L'+weapons[0].row),' · ',sheetLink('Weapons','L'+weapons[1].row));
    box.addEventListener('toggle',()=>{if(box.isConnected)r.rangeOpen=box.open;});
    return box;
  }
  function radarView(){
    const robotOptions=[...eng.bots.map(e=>({id:'base-'+e.id,label:names(e)+' · без модулей'})),...allBuilds().filter(s=>s.build.type==='bot').map(o=>({id:o.id,label:o.name}))];
    if(!radar)radar={a:'current',b:robotOptions[0].id,weaponA:active.weapon.weapon,weaponB:active.weapon.weapon,mode:'radar',distance:defaults().distance,threshold:80,rangeOpen:false};
    const r=radar,choices=[{id:'current',label:'Текущая конфигурация робота'},...robotOptions];
    for(const k of ['a','b'])if(!by(choices,r[k]))r[k]='current';
    for(const k of ['weaponA','weaponB'])if(!by(eng.weapons,r[k]))r[k]=basicWeapons()[0].id;
    const resolve=v=>{if(v==='current')return active.bot;if(v.startsWith('base-')){const b=emptyBuild('bot');b.bot=v.slice(5);return b;}return by(allBuilds(),v).build;};
    const a=resolve(r.a),b=resolve(r.b),statsA=evaluate(a),statsB=evaluate(b),wA=by(eng.weapons,r.weaponA),wB=by(eng.weapons,r.weaponB);
    const radius=w=>w.id==='DRAGON'&&r.mode==='weapons'?(eng.thresholdRange(w.id,r.threshold)?.distance??0):w.range;
    const radiusA=r.mode==='radar'?statsA.radar*statsB.signature/100:radius(wA),radiusB=r.mode==='radar'?statsB.radar*statsA.signature/100:radius(wB);
    const update=(k,v)=>{r[k]=v;redraw();};
    const controls=panel('Параметры зон',choose('Показать','radar-mode',[{id:'radar',label:'Обнаружение радаром'},{id:'weapons',label:'Дальность оружия'}],r.mode,v=>update('mode',v)),
      r.mode==='radar'?choose('Робот А','radar-a',choices,r.a,v=>update('a',v)):choose('Оружие А','radar-wa',eng.weapons,r.weaponA,v=>update('weaponA',v)),
      r.mode==='radar'?choose('Робот Б','radar-b',choices,r.b,v=>update('b',v)):choose('Оружие Б','radar-wb',eng.weapons,r.weaponB,v=>update('weaponB',v)),
      numberField('Расстояние между центрами, м','radar-distance',r.distance,v=>update('distance',v)),
      r.mode==='weapons'&&[wA.id,wB.id].includes('DRAGON')?numberField('Доля мощности Dragon, %','radar-threshold',r.threshold,v=>update('threshold',v),0,100):null,validityMessage());
    const test=range=>r.distance<=range+boundaryEpsilon(r.distance,range)?'Да':'Нет';
    const result=panel(r.mode==='radar'?'Сечение зон обнаружения':'Сечение зон оружия',diagram(r.distance,radiusA,radiusB),
      h('p',{},h('strong',{},circles(r.distance,radiusA,radiusB)),' · дистанция '+format.format(r.distance)+' м'),
      table(['Показатель','А','Б'],[['Радиус, м',format.format(radiusA),format.format(radiusB)],[r.mode==='radar'?'Обнаруживает второго робота':'Центр второй цели в зоне',test(radiusA),test(radiusB)]],'Радиусы и доступность целей'),
      r.mode==='radar'?details('Сверить с Google Sheets',
        note('В личной копии Calculator BOT введите корпус А слева и корпус Б справа. Поле расстояния между центрами используется в этом интерфейсе.'),
        table(['Куда ввести','Текущее значение'],[[a,'A','C'],[b,'H','J']].flatMap(([build,nameCol,modCol])=>[
          [sheetLink(titles.bot,nameCol+'3'),sheetInput(sheetLabel(entity(build)))],
          ...Object.keys(scopes).map((scope,i)=>[sheetLink(titles.bot,modCol+(4+i*6)+':'+modCol+(9+i*6)),
            sheetMods('bot',build.bot,scope,build.botMods[scope],entity(build).slots[scope])])
        ]),'Куда ввести')):
        rangeDetails(r,update,[wA,wB]));
    result.dataset.computed='';return h('div',{class:'layout workbench'},controls,result);
  }
  let checks=null;
  function verify(){
    const referenceModel=BOT.create(snap,{spreadsheet:true});
    let compared=0,failed=0;
    for(const p of presets){
      const b=p.build,res=evaluate(b,referenceModel),tab=isLaser(b)&&b.scenario.laserTimeline==='dragon'?titles.dragon:titles[b.type],s=snap.references[tab];
      for(const d of applicable(b)){
        let expected=cellItem(s.values,refCell(b,d));if(expected==='')expected=null;if(isLaser(b)&&d[0]==='reduction'&&Number.isFinite(expected))expected/=100;if(b.type==='bot'&&['ap','he'].includes(d[0])&&Number.isFinite(expected))expected/=100;
        const actual=res[d[0]], matches=(actual==null&&expected==null)||(Number.isFinite(actual)&&Number.isFinite(expected)&&Math.abs(expected-actual)<=1e-7*Math.max(1,Math.abs(expected),Math.abs(actual)));
        compared++;if(!matches)failed++;
      }
    }
    return {compared,failed};
  }
  function updateSnapshot(next,label,cache=true){
    const e=checkSnapshot(next),prevSnap=snap,prevEng=eng,prevPresets=presets,prevActive=active;
    let newPresets,newActive;
    try{
      snap=next;eng=e;newPresets=presetRows();
      newActive={};for(const k of Object.keys(active))newActive[k]=validateBuild(active[k]);
      for(const entry of saved)validateBuild(entry.build);
      for(const state of Object.values(editorState))for(const item of state.pinned)validateBuild(item.build);
      globalThis.BOT_FULL_UI?.checkEngine?.(e,readLocal);
    }catch(error){snap=prevSnap;eng=prevEng;active=prevActive;presets=prevPresets;throw Error('Снимок несовместим с текущими сборками. '+error.message);}
    presets=newPresets;active=newActive;source=label;checks=null;opt=null;radar=null;
    const ok=cache?storeLocal(cacheKey,snap):true;
    tell(ok?'Справочники обновлены.':'Справочники обновлены для сеанса. Кеш браузера недоступен.');redraw();
  }
  function dataView(){
    const rows=Object.entries(snap.sheets).map(([name,s])=>[sheetLink(name,'A1',name),String(s.rows.length-1)]);
    const tester=panel('Сверка с контрольными значениями',note('Проверяет сборки из Calculator Weapons, Calculator BOT и Calculator Dragon по сохранённым входам и значениям.'),
      button('Проверить снимок',()=>{try{checks=verify();tell('Сверка завершена.');}catch(e){tell(e.message);}redraw();},true),
      checks?h('p',{role:'status'},'Проверено '+checks.compared+' показателей · расхождений '+checks.failed+'.'):null,
      checks?.failed?note('Проверьте входные параметры соответствующих сборок в калькуляторе и справочниках.'):null);
    const date=new Date(snap.exportedAt);const when=Number.isNaN(date.valueOf())?String(snap.exportedAt||'не указана'):/^\d{4}-\d{2}-\d{2}$/.test(snap.exportedAt)?date.toLocaleDateString(i18n.lang(),{timeZone:'UTC'}):date.toLocaleString(i18n.lang());
    const sections=[h('div',{class:'snapshot-grid'},panel('Подключённый снимок',h('p',{},h('strong',{},source),' · таблица '+snap.version),note('Экспорт: '+when),snap.exportMode==='csv'&&snap.referenceNote?note(snap.referenceNote):null,snap.referenceExportedAt?note('Контрольные значения от '+snap.referenceExportedAt):null,table(['Лист','Строк данных'],rows,'Справочники снимка')),tester)];
    if(enhanced)sections.unshift(garagePanel());
    sections.push(componentTransfer());
    if(eng.warnings?.length)sections.push(details('Записи без расчёта',h('ul',{},eng.warnings.map(x=>h('li',{},x)))));
    if(has(5)){
      const io=panel('Обновить данные',note('Можно открыть полный JSON-снимок той же книги. После проверки он сохранится локально. При следующем открытии файл работает офлайн.'),
        h('div',{class:'toolbar actions'},jsonFile('Загрузить снимок JSON','import-snapshot',32*1048576,j=>updateSnapshot(j,'Импортированный снимок')),button('Скачать текущий снимок',()=>jsonDownload('bot-snapshot-'+snap.version+'.json',snap)),
          button('Вернуть встроенный снимок',()=>{try{updateSnapshot(original,'Встроенный снимок',false);try{localStorage.removeItem(cacheKey);}catch{tell('Встроенный снимок активен на время сеанса.');redraw();}}catch(e){tell(e.message);redraw();}})));
      if(typeof BOT.sync==='function'){
        const auth=authFields('google');
        const go=button(busy?'Идёт чтение…':'Прочитать Google Sheets',async()=>{
          if(busy)return;
          try{
            const credential=auth.credential();
            if(!credential)throw Error('Введите access_token для закрытой таблицы.');
            busy=true;go.disabled=true;go.textContent=i18n.t('Идёт чтение…');
            const received=await BOT.sync(credential);updateSnapshot(received,'Google Sheets API');
          }catch(e){tell('Обновление не выполнено. '+e.message);}
          finally{busy=false;redraw();}
        });go.disabled=busy;go.id='google-sync';
        io.append(details('Чтение приватной таблицы по API',note('Для чтения справочников и гаража используется одна авторизация Google.'),auth.panel,go));
      }
      sections.push(io);
    }
    return h('div',{class:'stack'},sections);
  }
  function render(){
    refreshBuildNames();
    const nav=document.getElementById('tabs');nav.replaceChildren(...tabs.map(([id,n])=>h('button',{type:'button','aria-current':id===page?'page':null,onclick:()=>changePage(id)},n)));
    document.getElementById('mast-meta').replaceChildren(h('span',{class:'badge'},'Renderer '+version),h('a',{id:'public-calculator',href:'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(snap.spreadsheetId)+'/edit',target:'_blank',rel:'noopener noreferrer'},'Данные '+snap.version));
    const head=h('div',{class:'page-head page-heading'},h('div',{},h('h1',{},pageTitles[page]),h('p',{class:'muted'},help[page])));
    head.append(details('Справка', h('a', {href:'https://macross-bot.github.io/bot-calculator/media/bot-calculator-demo.gif', target:'_blank', rel:'noopener noreferrer'}, 'Посмотреть пример')));
    let content;try{content=['weapon','bot'].includes(page)?editor(page):page==='builds'?fullPage():page==='radar'?radarView():dataView();}
    catch(e){content=banner('Не удалось показать раздел. '+e.message);}
    app.replaceChildren(head,...(message?[banner(message)]:[]),content);
    i18n.localize(nav);i18n.localize(document.querySelector('.masthead'));i18n.localize(app);
    i18n.localize(document.querySelector('.skip-link'));i18n.localize(statusText);
  }
  const language=document.getElementById('ui-language');
  document.documentElement.lang=i18n.lang(); language.value=i18n.lang();
  language.addEventListener('change',()=>{
    const disclosures=[...app.querySelectorAll('details')].map(e=>e.open);
    const tokenInputs=[...app.querySelectorAll('input[type=password]')].map(e=>[e.id,e.value]);
    const drafts=[...app.querySelectorAll('input[type=number]')].filter(e=>e.id && !e.validity.valid).map(e=>[e.id,e.value]);
    i18n.setLang(language.value);render();
    app.querySelectorAll('details').forEach((e,i)=>{if(i<disclosures.length)e.open=disclosures[i];});
    for(const [id,value] of [...tokenInputs,...drafts]){
      const input=document.getElementById(id);if(input)input.value=value;
    }
    if(drafts.length)refreshPending();
  });
  page=tabs[0][0];render();i18n.observe(document.body);
})();
