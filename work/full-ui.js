/* Complete bots keep embedded copies of every component. Browser storage contains
   no references that are required for an imported or previously saved bot to work. */
(() => {
  'use strict';
  const STORAGE = 'bot-renderer.2.3.full-builds.garage-2';
  const PREVIOUS_STORAGE = 'bot-renderer.2.2.full-builds.garage-2';
  const OLD_STORAGE = 'bot-renderer.2.2.full-builds.garage-1';
  const KIND = 'bot-full-builds';
  const LIMIT = 200;
  const ATLAS = 'R2H2';
  const groupLabels = {tower:'Башня', legs:'Движитель', core:'Ядро'};
  const categoryLabels = {
    light:'лёгкое', medium:'среднее', heavy:'тяжёлое',
    'light special':'лёгкое специальное', 'medium special':'среднее специальное', 'heavy special':'тяжёлое специальное'
  };
  const heatMetrics = [
    ['reduction','Ср. снижение защиты','п.п.'],['da','Damage Amplification (DA)','%']
  ];
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const copy = value => JSON.parse(JSON.stringify(value));
  const byId = (list,id) => list.find(x=>x.id===id);
  const title = x => x ? globalThis.BOT_I18N.entity(x.id,globalThis.BOT_I18N.lang()==='en'?(x.name||x.ru||x.id):(x.ru||x.name||x.id)) : '';
  const model = () => globalThis.BOT_FULL_ENGINE;
  const mounts = build => model().slots(build.chassis.bot);
  const atlas = build => build.chassis.bot === ATLAS;
  const emptyBotMods = () => ({tower:[], legs:[], core:[]});
  const scenarioKeys = ['cover','fire','preheat','distance','armorAP','armorHE'];
  let library = [], current, buildName = '', loadedId = '', selectedId = '', pins = [];
  let storageProblem = '', loaded = false, autoName = true, comparisonMode = 'common';

  const draftNames=globalThis.BOT_BUILD_NAMES;
  const displayName=(id,raw)=>globalThis.BOT_I18N?.savedName?.(id,raw)||raw;
  const lockedName=(api,id,raw)=>api.h('span',{translate:'no'},displayName(id,raw));
  function partLabel(eng,kind,part){
    const id=kind==='bot'?part.bot:part.weapon;
    const entity=byId(kind==='bot'?eng.bots:eng.weapons,id);
    if(!part.name || part.sourceId==='base-'+id)return title(entity);
    return displayName(part.sourceId,part.name);
  }
  function displayEmbedded(api,selector,items){
    const part=items.find(i=>i.id==='embedded')?.part;
    if(!part)return selector;
    const opt=selector.querySelector('option[value="embedded"]');
    if(opt){opt.setAttribute('translate','no');opt.textContent=partLabel(api.eng,part.bot?'bot':'weapon',part)+globalThis.BOT_I18N.t(' · в этом боте');}
    return selector;
  }
  let expanded=new Set(),drafts=new Map(), autoParts=new Set(),equipmentKey;
  function refreshBuildNames(eng){
    if(!draftNames||!current)return;
    const key=draftNames.signature('full',current);
    if(equipmentKey!==undefined&&key!==equipmentKey){autoName=true;loadedId='';}
    equipmentKey=key;
    if(autoName)buildName=draftNames.name(eng,'full',current);
    function refreshPartNames(build,keys){
      for(const slot of keys){
        if(slot==='chassis')build.chassis.name=draftNames.name(eng,'bot',build.chassis);
        else if(slot==='top'&&atlas(build))build.laserName=draftNames.name(eng,'weapon',{weapon:'DRAGON',mods:build.laserMods});
        else if(build.weapons[slot])build.weapons[slot].name=draftNames.name(eng,'weapon',build.weapons[slot]);
      }
    }
    refreshPartNames(current,autoParts);
    for(const pin of pins){
      if(pin.autoName)pin.name=pin.buildName=draftNames.name(eng,'full',pin.build);
      refreshPartNames(pin.build,pin.autoParts);
    }
  }
  function pickName(value) {
    if(typeof value !== 'string' || !value.trim() || value.length > 90) throw Error('Название сборки должно содержать от 1 до 90 символов.');
    return value.trim();
  }
  function component(kind,b,name,sourceId) {
    const out = kind==='bot' ? {bot:b.bot,botMods:copy(b.botMods)} : {weapon:b.weapon,mods:[...b.mods]};
    if(name)out.name=pickName(name);
    if(typeof sourceId==='string' && sourceId.length<120)out.sourceId=sourceId;
    return out;
  }
  function clean(eng,raw) {
    if(!isRecord(raw) || !isRecord(raw.chassis) || !isRecord(raw.weapons) || !isRecord(raw.scenario) ||
        !Array.isArray(raw.laserMods) || !isRecord(raw.chassis.botMods))throw Error('Неверные данные целого бота.');
    for(const k of Object.keys(groupLabels))if(!Array.isArray(raw.chassis.botMods[k]))throw Error('В корпусе отсутствует группа слотов «'+groupLabels[k]+'».');
    const scenario=model().normalizeScenario({armor:raw.chassis.bot===ATLAS ? .33 : 0,...raw.scenario});
    for(const k of scenarioKeys)if(!Number.isFinite(scenario[k]) || scenario[k]<0)throw Error('Проверьте параметр сценария '+k+'.');
    const slots=model().slots(raw.chassis.bot);
    if(!Array.isArray(slots) || !slots.length)throw Error('Неизвестны крепления корпуса.');
    const weapons={};
    for(const [key,part] of Object.entries(raw.weapons)){
      const mount=slots.find(item=>item.id===key && !item.locked);
      if(!mount)throw Error('В конфигурации есть неизвестное или закреплённое крепление: '+key+'.');
      if(part==null)continue;
      if(!isRecord(part) || !Array.isArray(part.mods))throw Error('Некорректная сборка оружия в креплении «'+mount.label+'».');
      weapons[key]=component('weapon',part,part.name,part.sourceId);
    }
    const chassis=component('bot',raw.chassis,raw.chassis.name,raw.chassis.sourceId);
    chassis.botMods=Object.fromEntries(Object.keys(groupLabels).map(k=>[k,[...raw.chassis.botMods[k]]]));
    const out={chassis,weapons,laserMods:[...raw.laserMods],scenario:Object.fromEntries(scenarioKeys.map(k=>[k,scenario[k]]))};
    if(scenario.priorBurst!=null){
      if(!Number.isFinite(scenario.priorBurst)||scenario.priorBurst<0)throw Error('Проверьте длительность очереди до укрытия.');
      out.scenario.priorBurst=scenario.priorBurst;
    }
    if(chassis.bot===ATLAS){
      if(raw.laserName)out.laserName=pickName(raw.laserName);
      if(typeof raw.laserSourceId==='string' && raw.laserSourceId.length<120)out.laserSourceId=raw.laserSourceId;
    }
    if(raw.shield!=null){
      if(!isRecord(raw.shield) || raw.shield.id!=='ANCILE' || !Array.isArray(raw.shield.mods))throw Error('Некорректная конфигурация щита Ancile.');
      out.shield={id:raw.shield.id,mods:[...raw.shield.mods]};
      if(typeof raw.shield.sourceId==='string' && raw.shield.sourceId.length<120)out.shield.sourceId=raw.shield.sourceId;
    }
    model().validate(eng,out);
    return out;
  }
  function readPack(eng,json) {
    if(!isRecord(json)||json.kind!==KIND||![1,2].includes(json.schema)||!Array.isArray(json.builds)||json.builds.length>LIMIT)throw Error('Нужен JSON целых ботов версии 1 или 2, до '+LIMIT+' сборок.');
    const seen=new Set();
    return json.builds.map(obj=>{
      if(!isRecord(obj)||typeof obj.id!=='string'||!/^full-[\w-]{1,100}$/.test(obj.id)||seen.has(obj.id))throw Error('ID сборки отсутствует или повторяется.');
      seen.add(obj.id);
      return {id:obj.id,name:pickName(obj.name),build:clean(eng,model().decodeSavedBuild(obj.build,json.schema,true))};
    });
  }
  const pack = (api,entries=library) => ({kind:KIND,schema:2,dataVersion:api.snap.version,builds:entries});
  function initializeLibrary(api) {
    if(!loaded){
      const currentText=api.readLocal(STORAGE);
      const raw=currentText ?? api.readLocal(PREVIOUS_STORAGE) ?? api.readLocal(OLD_STORAGE);
      try{
        library=readPack(api.eng,raw===null?globalThis.BOT_INITIAL_GARAGE.bots:JSON.parse(raw));
        if(currentText===null)api.storeLocal(STORAGE,pack(api));
      }
      catch(e){storageProblem=raw;api.tell(api.garagePanel?'Сохранённые целые боты не прошли проверку. Исходная запись осталась в хранилище браузера.':'Сохранённые целые боты не прошли проверку. Можно скачать исходную запись в разделе переноса.');}
      loaded=true;
    }
  }
  function initialize(api) {
    initializeLibrary(api);
    if(!current && library.length){
      const first=library[0];
      current=clean(api.eng,{...first.build,scenario:api.initialScenario(first.build.scenario,true)});buildName=first.name;loadedId=selectedId=first.id;autoName=false;
    }
    if(!current){
      const b=api.getActive('bot'), name=title(byId(api.eng.bots,b.bot));
      current=clean(api.eng,{chassis:component('bot',b,name),weapons:{},laserMods:[],scenario:api.initialScenario(api.getActive('weapon').scenario,true)});
      buildName=name;
    }
    refreshBuildNames(api.eng);
  }
  function feedback(api,text){api.tell(text);api.redraw();}
  function persist(api,text){
    const ok=api.storeLocal(STORAGE,pack(api));
    feedback(api,ok?text:text+(api.garagePanel?' Сборка доступна в текущем сеансе. Для переноса используйте гараж Google Sheets.':' Хранилище браузера недоступно. Скачайте сборки в JSON.'));
  }
  function safe(api,fn){
    return (...args)=>{try{return fn(...args);}catch(e){feedback(api,e.message);}};
  }
  function saveBuild(api,name){
    const normalized=pickName(name),b=clean(api.eng,current);
    const exists=byId(library,loadedId);
    if(exists&&exists.name===normalized){exists.build=b;}
    else{
      if(library.length>=LIMIT)throw Error('Сохранено '+LIMIT+' ботов. Перед добавлением освободите место.');
      const id='full-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
      library.push({id,name:normalized,build:b});loadedId=id;
    }
    selectedId=loadedId;buildName=normalized;if(draftNames)autoName=false;
    persist(api,'Сохранена сборка «'+normalized+'».');
  }
  function loadBuild(api,id){
    const item=byId(library,id);
    if(!item)throw Error('Выберите сохранённую сборку бота.');
    expanded.clear();drafts.clear();autoParts.clear();equipmentKey=undefined;current=clean(api.eng,item.build);loadedId=item.id;selectedId=item.id;buildName=item.name;autoName=false;
    feedback(api,'Загружена сборка «'+item.name+'».');
  }
  function importBuilds(api,json){
    const added=readPack(api.eng,json),next=[...library];let count=0;
    for(const item of added){
      const existing=byId(next,item.id);
      if(existing){if(JSON.stringify(existing)!==JSON.stringify(item))throw Error('ID «'+item.name+'» уже занят другой версией. Текущие записи сохранены.');}
      else{next.push(item);count++;}
    }
    if(next.length>LIMIT)throw Error('В результате получается больше '+LIMIT+' сборок.');
    library=next;
    if(!selectedId && added.length)selectedId=added[0].id;
    persist(api,'Добавлено целых ботов: '+count+'.');
  }
  function toolbar(api){
    const remove=api.button('Удалить выбранного',safe(api,()=>{
      const item=byId(library,selectedId);
      if(!item)return;
      const remaining=library.filter(x=>x.id!==item.id);
      const label=byId(api.buildOptions(library),item.id).label;
      const status=api.deleteSavedEntry(item,label,STORAGE,pack(api,remaining));
      if(!status)return;
      library=remaining;
      if(loadedId===item.id)loadedId='';
      selectedId=library[0]?.id||'';feedback(api,status);
    }));
    remove.disabled=!selectedId;
    const presentedName=displayName(loadedId,buildName);
    return api.buildToolbar({options:api.buildOptions(library),selectedId,name:presentedName,
      onName:name=>{buildName=name;autoName=!name.trim();const live=document.getElementById('full-live-name');if(live)live.textContent=name.trim()||title(byId(api.eng.bots,current.chassis.bot));},onSelect:id=>{selectedId=id;api.redraw();},onLoad:safe(api,id=>loadBuild(api,id)),onSave:safe(api,name=>saveBuild(api,name===presentedName?buildName:name)),
      prefix:'full',nameLabel:'Название сборки бота',choiceLabel:'Выбрать сборку бота',title:'Сборка целого бота',extra:[remove]});
  }
  function transfer(api){
    const download=api.button('Экспорт ботов JSON',()=>api.jsonDownload('bot-full-builds.json',pack(api)));download.id='full-export';
    const raw=storageProblem?api.button('Скачать исходную запись',()=>{
      try{api.jsonDownload('bot-full-recovery.json',JSON.parse(storageProblem));}catch{api.jsonDownload('bot-full-recovery.json',{raw:storageProblem});}
    }):null;
    return api.details('Перенос целых ботов',api.note('JSON сохраняет корпус, все установленные орудия, их модули и сценарий.'),
      api.h('div',{class:'toolbar actions'},download,api.jsonFile('Импорт ботов JSON','full-import',2*1048576,json=>importBuilds(api,json)),raw));
  }
  function sameComponent(kind,a,b){
    if(!a||!b)return false;
    return kind==='bot'?a.bot===b.bot&&Object.keys(groupLabels).every(k=>JSON.stringify(a.botMods[k])===JSON.stringify(b.botMods[k])):
      a.weapon===b.weapon&&JSON.stringify(a.mods)===JSON.stringify(b.mods);
  }
  function optionsFor(api,kind,category,part){
    const group=kind==='bot'?api.eng.bots:api.eng.weapons.filter(w=>category==='lockedDragon'?w.id==='DRAGON':w.category===category && w.id!=='DRAGON');
    const key=kind==='bot'?'bot':'weapon';
    const available=new Set(group.map(x=>x.id));
    const phrase=kind==='bot'?'Корпус':'Оружие';
    const items=[];
    const compatible=api.saved.filter(src=>src.build.type===kind&&available.has(src.build[key]));
    const options=api.buildOptions(compatible);
    compatible.forEach((src,i)=>items.push({...options[i],part:component(kind,src.build,src.name,src.id)}));
    for(const e of group){
      const b=kind==='bot'?{bot:e.id,botMods:emptyBotMods()}:{weapon:e.id,mods:[]};
      const id='base-'+e.id;
      items.push({id,label:title(e)+' · без модулей',part:component(kind,b,title(e),id)});
    }
    let choice='';
    if(part){
      const exact=items.find(i=>i.id===part.sourceId&&sameComponent(kind,i.part,part))||
        (!part.sourceId&&items.find(i=>i.part.name===part.name&&sameComponent(kind,i.part,part)));
      if(exact)choice=exact.id;
      else{
        choice='embedded';
        items.unshift({id:choice,label:(part.name||phrase)+' · в этом боте',part:copy(part)});
      }
    }
    return {items,choice};
  }
  function changeChassis(api,next){
    const slots=model().slots(next.bot),weapons={};let removed=0;
    for(const [id,p] of Object.entries(current.weapons)){
      const s=byId(slots,id),w=byId(api.eng.weapons,p.weapon);
      if(s && !s.locked && w?.category===s.category)weapons[id]=copy(p);
      else removed++;
    }
    const enteringAtlas=next.bot===ATLAS&&current.chassis.bot!==ATLAS;
    const candidate={...current,chassis:copy(next),weapons,laserMods:next.bot===ATLAS?[...current.laserMods]:[]};
    const removeShield=!!candidate.shield&&!model().shieldMount(api.eng,next.bot);
    if(removeShield)delete candidate.shield;
    if(enteringAtlas && candidate.scenario.fire+candidate.scenario.preheat>660)throw Error('Для Атласа преднагрев и стрельба должны укладываться в 660 с. Сначала сократите время стрельбы.');
    for(const key of autoParts){
      const retained=key==='chassis'||(key==='top'&&atlas(current)&&next.bot===ATLAS)||Object.hasOwn(weapons,key);
      if(!retained)autoParts.delete(key);
    }
    current=clean(api.eng,candidate);
    if(!draftNames&&autoName)buildName=title(byId(api.eng.bots,next.bot));
    if(removed||removeShield)feedback(api,[removed?'Оружие снято с несовместимых креплений: '+removed+'.':'',removeShield?'Щит Ancile снят.':''].filter(Boolean).join(' '));
    else api.redraw();
  }
  function asEditor(api,kind,part){
    const base=copy(api.getActive(kind)),scenario=current.scenario;
    const armor=kind==='weapon'?model().protectionFor(byId(api.eng.weapons,part.weapon),scenario):scenario.armorAP;
    base.scenario={...copy(scenario),armor};
    if(kind==='bot'){base.bot=part.bot;base.botMods=copy(part.botMods);base.side='left';}
    else{base.weapon=part.weapon;base.mods=[...part.mods];delete base.ref;if(part.weapon==='DRAGON')base.scenario.laserTimeline='dragon';}
    return api.validateBuild(base);
  }
  function inlinePart(api, key, kind, part, apply) {
    const id='inline-'+key, group=kind==='bot'?api.eng.bots:api.eng.weapons;
    const entity=part?byId(group,kind==='bot'?part.bot:part.weapon):null;
    const detail=api.h('details',{id,class:'inline-component',open:expanded.has(key)},
      api.h('summary',{},entity?'Модули и сохранение · '+title(entity):'Модули крепления'));
    detail.addEventListener('toggle',()=>{
      if(!detail.isConnected)return;
      if(detail.open)expanded.add(key);else expanded.delete(key);
    });
    if(!entity){detail.append(api.note('Выберите оружие для этого крепления.'));return detail;}
    const draw=(scope,picks,n,prefix)=>{
      const options=api.eng.modules(kind,entity.id,scope);
      return api.h('div',{class:'form-grid'},Array.from({length:n},(_,i)=>
        api.choose('Слот '+(i+1),prefix+'-'+i,options,picks[i]||'',value=>{
          const next=copy(part),ids=kind==='bot'?next.botMods[scope]:next.mods;
          while(ids.length<=i)ids.push('');ids[i]=value;
          if(draftNames&&draftNames.signature(kind,next)!==draftNames.signature(kind,part)){
            delete next.sourceId;next.name=draftNames.name(api.eng,kind,next);drafts.delete(key);autoParts.add(key);
          }
          expanded.add(key);apply(next);api.redraw();
        },true)));
    };
    if(kind==='bot')for(const [scope,label] of Object.entries(groupLabels)){
      if(entity.slots[scope])detail.append(api.h('fieldset',{},api.h('legend',{},label),
        draw(scope,part.botMods[scope],entity.slots[scope],id+'-'+scope)));
    }else detail.append(draw(undefined,part.mods,entity.slots,id+'-mod'));
    const rawName=part.name||title(entity), presentedName=partLabel(api.eng,kind,part);
    const name=api.h('input',{id:id+'-name',type:'text',maxlength:90,value:drafts.get(key)??presentedName});
    name.addEventListener('input',()=>drafts.set(key,name.value));
    const save=api.button('Сохранить сборку '+(kind==='bot'?'корпуса':'оружия'),safe(api,()=>{
      const label=!drafts.has(key)&&name.value===presentedName?rawName:name.value;
      const record=api.saveComponent({id:part.sourceId,name:pickName(label),build:asEditor(api,kind,part)});
      const next=component(kind,record.build,record.name,record.id);expanded.add(key);drafts.delete(key);autoParts.delete(key);apply(next);api.redraw();
    }));
    save.id=id+'-save';save.dataset.needsValid='';
    detail.append(api.h('div',{class:'inline-save'},api.field('Название компонента',name),save));
    return detail;
  }
  function chassisControl(api){
    const {items,choice}=optionsFor(api,'bot',null,current.chassis);
    const selector=api.choose('Сборка корпуса','full-chassis',items,choice,safe(api,id=>{
      drafts.clear();expanded.clear();autoParts.delete('chassis');changeChassis(api,byId(items,id).part);
    }));
    return api.h('fieldset',{},api.h('legend',{},'Корпус'),BOT_BUILD_PICKER.selectPart(api,displayEmbedded(api,selector,items),items),
      inlinePart(api,'chassis','bot',current.chassis,part=>{current.chassis=copy(part);}));
  }
  function shieldModuleLabel(id){
    const labels={Heavy:'Тяжёлая',Medium:'Средняя',Light:'Лёгкая'};
    const [weight,resist]=id.split('_'),material=labels[weight];
    if(!material)return id;
    return material+' плита'+(resist==='AP'?' · БОПС':resist==='HE'?' · БКС':' · прочность');
  }
  function shieldEditor(api,mount){
    const spec=model().shieldSpec(api.eng), shield=current.shield;
    const detail=api.h('details',{id:'full-shield-editor',class:'shield-editor',open:expanded.has(mount.id)},
      api.h('summary',{},'Бронемодули щита Ancile'));
    detail.addEventListener('toggle',()=>{
      if(detail.isConnected){if(detail.open)expanded.add(mount.id);else expanded.delete(mount.id);}
    });
    const options=spec.mods.map(r=>({id:r.record_id,label:shieldModuleLabel(r.record_id)}));
    const slots=Array.from({length:Number(spec.base.module_slots)},(_,i)=>api.choose('Слот '+(i+1),'full-shield-mod-'+i,options,shield.mods[i]||'',value=>{
      while(shield.mods.length<=i)shield.mods.push('');
      shield.mods[i]=value;delete shield.sourceId;expanded.add(mount.id);api.redraw();
    },true));
    detail.append(api.h('div',{class:'form-grid'},slots),api.note('Выбранные плиты сохраняются вместе с ботом. Его щит появится в списке левого крепления под именем этой сборки.'));
    const calc=model().evaluate(api.eng,current);
    const stats=api.h('p',{class:'shield-caption'},'Щит '+api.format.format(calc.shieldHp)+' HP · к ходу '+api.format.format(calc.shieldWalkDelta)+' км/ч · к спринту '+api.format.format(calc.shieldSprintDelta)+' км/ч');
    return [stats,detail];
  }
  function weaponControl(api,mount){
    const old=current.weapons[mount.id], choices=optionsFor(api,'weapon',mount.category,old);
    const leftShield=model().shieldMount(api.eng,current.chassis.bot)===mount.id;
    const items=[...choices.items];
    let choice=choices.choice;
    if(leftShield){
      const base={id:'shield-ANCILE',label:'Щит Ancile · без модулей',shield:{id:'ANCILE',mods:[]}};
      const variants=library.filter(item=>item.build.shield).map(item=>({
        id:'shield-'+item.id,label:'Щит Ancile · '+item.name,
        shield:{id:'ANCILE',mods:[...item.build.shield.mods],sourceId:item.id}
      }));
      items.unshift(base,...variants);
      if(current.shield){
        if(!current.shield.mods.some(Boolean)&&!current.shield.sourceId)choice=base.id;
        else{
          const source=variants.find(o=>o.shield.sourceId===current.shield.sourceId&&JSON.stringify(o.shield.mods)===JSON.stringify(current.shield.mods));
          if(source)choice=source.id;
          else{choice='shield-equipped';items.unshift({id:choice,label:'Щит Ancile · текущие модули',shield:copy(current.shield)});}
        }
      }
    }
    const label=mount.label+' · '+(categoryLabels[mount.category]||mount.category)+(leftShield?' или щит':'');
    const selector=api.choose(label,'full-weapon-'+mount.id,items,choice,safe(api,id=>{
      const selected=byId(items,id);
      if(selected?.shield){
        current.shield=copy(selected.shield);delete current.weapons[mount.id];
        expanded.add(mount.id);
      }else{
        if(leftShield)delete current.shield;
        if(selected)current.weapons[mount.id]=copy(selected.part);else delete current.weapons[mount.id];
      }
      drafts.delete(mount.id);autoParts.delete(mount.id);api.redraw();
    }),true);
    if(leftShield)for(const opt of selector.querySelectorAll('option')){
      if(!opt.value.startsWith('shield-full-'))continue;
      const item=byId(library,opt.value.slice('shield-'.length));
      if(item){opt.setAttribute('translate','no');opt.textContent=globalThis.BOT_I18N.t('Щит Ancile · ')+displayName(item.id,item.name);}
    }
    selector.querySelector('select').dataset.mount=mount.id;
    return api.h('div',{class:'mount-row'},BOT_BUILD_PICKER.selectPart(api,displayEmbedded(api,selector,items),items,current.chassis.bot),leftShield&&current.shield?shieldEditor(api,mount):
      inlinePart(api,mount.id,'weapon',old,part=>{current.weapons[mount.id]=copy(part);}));
  }
  function dragonControls(api){
    const key='top',old={weapon:'DRAGON',mods:[...current.laserMods],name:current.laserName,sourceId:current.laserSourceId};
    const setPart=part=>{current.laserMods=[...part.mods];current.laserName=part.name;current.laserSourceId=part.sourceId;};
    const {items,choice}=optionsFor(api,'weapon','lockedDragon',old);
    const selector=api.choose('Верх · Dragon','full-weapon-top',items,choice,safe(api,id=>{
      setPart(byId(items,id).part);drafts.delete(key);autoParts.delete(key);api.redraw();
    }));
    selector.querySelector('select').dataset.mount='top';
    return api.h('div',{class:'mount-row dragon-modules'},BOT_BUILD_PICKER.selectPart(api,displayEmbedded(api,selector,items),items,current.chassis.bot),inlinePart(api,key,'weapon',old,setPart));
  }
  function editorSnapshot(api){
    return {
      name:buildName.trim()||title(byId(api.eng.bots,current.chassis.bot)),build:clean(api.eng,current),
      buildName,loadedId,selectedId,autoName,expanded:new Set(expanded),drafts:new Map(drafts),autoParts:new Set(autoParts)
    };
  }
  function makeCurrent(api,index){
    const target=pins[index], previous=editorSnapshot(api), build=clean(api.eng,target.build);
    pins[index]=previous;
    current=build;buildName=target.buildName;loadedId=target.loadedId;selectedId=target.selectedId;
    autoName=target.autoName;equipmentKey=undefined;autoParts=new Set(target.autoParts);expanded=new Set(target.expanded);drafts=new Map(target.drafts);
    feedback(api,'Текущая сборка — «'+target.name+'».');
  }
  function hasMagazine(api,build){
    return Object.values(build.weapons).some(part=>part&&byId(api.eng.weapons,part.weapon)?.mode==='magazine');
  }
  function scenario(api){
    const labels={cover:'Укрытие, с',fire:'Стрельба, с',preheat:'Преднагрев, с',distance:'Дистанция, м',armorAP:'Защита БОПС, %',armorHE:'Защита БКС, %'};
    const keys=scenarioKeys.filter(k=>k!=='preheat'||atlas(current));
    if(atlas(current)||Object.values(current.weapons).some(part=>part?.weapon==='ROTOR')){
      keys.push('priorBurst');labels.priorBurst='Очередь до укрытия, с (пусто — перегрев)';
    }
    const isArmor=k=>k==='armorAP'||k==='armorHE';
    const grid=api.h('div',{class:'form-grid field-grid'}),inputs={};
    const commit=()=>{
      if(grid.querySelector('input:invalid')){api.refreshPending();return;}
      const next={...current.scenario};
      for(const k of keys)next[k]=k==='priorBurst'&&inputs[k].value===''?null:inputs[k].valueAsNumber/(isArmor(k)?100:1);
      const updated={...current,scenario:next};
      current=clean(api.eng,updated);api.redraw();
    };
    for(const k of keys){
      const f=api.numberField(labels[k],'full-scenario-'+k,k==='priorBurst'?current.scenario[k]:current.scenario[k]*(isArmor(k)?100:1),safe(api,commit),0,
        isArmor(k)?100:atlas(current)&&['fire','preheat'].includes(k)?660:null,'any',k==='priorBurst');
      inputs[k]=f.querySelector('input');grid.append(f);
    }
    if(atlas(current))grid.addEventListener('input',()=>{
      const error=inputs.fire.valueAsNumber+inputs.preheat.valueAsNumber>660?'Преднагрев и стрельба должны укладываться в 660 с.':'';
      for(const k of ['fire','preheat']){inputs[k].setCustomValidity(globalThis.BOT_I18N.t(error));inputs[k].setAttribute('aria-invalid',String(!inputs[k].validity.valid));}api.refreshPending();
    });
    const pin=api.button('В сравнение',safe(api,()=>{
      if(pins.length>=3)throw Error('Закреплены три сборки. Уберите один столбец, чтобы добавить следующий.');
      const item=editorSnapshot(api);
      pins.push(item);feedback(api,'Сборка «'+item.name+'» добавлена в сравнение.');
    }),true);
    pin.id='full-pin';pin.setAttribute('data-needs-valid','');
    return api.h('fieldset',{},api.h('legend',{},'Сценарий'),grid,
      hasMagazine(api,current)?api.reloadDescription():null,
      api.note('Защита цели: слабая 10 %, средняя 33 %, сильная 50 % и выше.'),
      api.validityMessage(),pin);
  }
  function comparison(api){
    const items=[{name:buildName.trim()||title(byId(api.eng.bots,current.chassis.bot)),loadedId,build:current},...pins];
    const laserSettings=items.find(r=>atlas(r.build))?.build.scenario || current.scenario;
    const runs=items.map(x=>{
      let b=x.build;
      if(pins.length && comparisonMode==='common'){
        const s={...current.scenario,preheat:atlas(b)?laserSettings.preheat:b.scenario.preheat};
        b={...b,scenario:s};
      }
      try{return {...x,build:b,result:model().evaluate(api.eng,b)};}
      catch(e){return {...x,build:b,result:{movement:byId(api.eng.bots,b.chassis.bot)?.movement},error:e.message};}
    });
    const modePicker=pins.length?api.choose('Условия сравнения','full-compare-mode',[{id:'saved',label:'Сценарии сборок'},{id:'common',label:'Единый сценарий'}],comparisonMode,id=>{comparisonMode=id;api.redraw();}):null;
    const head=runs.map((r,i)=>{
      if(!i)return api.h('div',{},'Текущая · ',api.h('span',{id:'full-live-name',translate:'no'},displayName(r.loadedId,r.name)));
      const remove=api.button('Убрать',()=>{pins.splice(i-1,1);api.redraw();});remove.setAttribute('aria-label','Убрать '+r.name);
      const swap=api.button('Сделать текущей',safe(api,()=>makeCurrent(api,i-1)));
      swap.id='full-make-current-'+i;swap.dataset.needsValid='';
      return api.h('div',{},lockedName(api,r.loadedId,r.name),swap,remove);
    });
    const rows=[],rowKeys=[];
    const row=(key,label,values)=>{rowKeys.push(key);rows.push([label,...values]);};
    const withShield=runs.some(r=>r.build.shield),withDragon=runs.some(r=>atlas(r.build));
    const results=runs.map(r=>r.result);
    function group(key,label,defs,captions){row(key,label,api.comparisonGroup(defs,results,captions));}
    group('window','В сценарии',[
      ['windowDamage','Урон в сценарии',''],['windowDps','DPS в сценарии','ур./с'],['windowTime','Время в сценарии','с']
    ]);
    group('burst','До разряда',[
      ['burstDamage','Урон до разряда',''],['burst','DPS до разряда','ур./с'],['burstTime','Время до разряда','с']
    ]);
    const defs=[['average','Средний DPS','ур./с'],['reload','Перезарядка','с'],...api.visibleMetrics.bot];
    for(const d of defs){
      if(d[3]&&!runs.some(r=>r.result.movement===d[3]))continue;
      row(d[0],d[1],api.comparisonValues(d,runs.map(r=>d[3]&&r.result.movement!==d[3]?null:r.result[d[0]])));
    }
    if(withDragon){
      group('dragon','Dragon',[
        ['laserSalvo','Урон за выстр.',''],['laserRate','Скорострельность','выстр./с']
      ],['Урон за выстр.','Скорострельность']);
      for(const d of heatMetrics)row(d[0],d[1],api.comparisonValues(d,results.map(r=>r[d[0]])));
    }
    if(withShield){
      for(const [key,label,unit] of [
        ['shieldHp','Прочность щита','HP'],['shieldAp','Защита щита от БОПС','%'],['shieldHe','Защита щита от БКС','%'],
        ['shieldCenterHp','Центральная пластина','HP'],['shieldSideHp','Одна боковая пластина из '+model().shieldSpec(api.eng).side.plate_count,'HP'],
        ['shieldWalkDelta','Щит: изменение скорости хода','км/ч'],['shieldSprintDelta','Щит: изменение скорости спринта','км/ч']
      ]){
        row(key,label,api.comparisonValues([key,label,unit],runs.map(({result})=>result[key])));
      }
    }
    const textRow=(key,label,values)=>row(key,label,values.map(value=>api.h('div',{class:'build-detail-text'},value)));
    textRow('chassis','Корпус',runs.map(r=>api.h('span',{translate:'no'},partLabel(api.eng,'bot',r.build.chassis))));
    textRow('weapons','Оружие',runs.map(({build})=>{
      const content=[];
      for(const mount of mounts(build)){
        const part=mount.locked?{weapon:mount.locked,name:build.laserName,sourceId:build.laserSourceId}:build.weapons[mount.id];
        if(!part)continue;
        if(content.length)content.push(' / ');
        content.push(mount.label+' · ',api.h('span',{translate:'no'},partLabel(api.eng,'weapon',part)));
      }
      return content.length?content:'—';
    }));
    if(withShield)row('shield','Щит',runs.map(r=>r.build.shield?'Ancile · '+(r.build.shield.mods.filter(Boolean).map(shieldModuleLabel).join(' / ')||'без модулей'):'Без щита'));
    textRow('scenario','Сценарий',runs.map(({build})=>{
      const s=build.scenario;
      const fields=[['Укрытие, с',s.cover],['Стрельба, с',s.fire],...(atlas(build)?[['Преднагрев, с',s.preheat]]:[]),
        ['Дистанция, м',s.distance],['Защита БОПС, %',s.armorAP*100],['Защита БКС, %',s.armorHE*100]];
      return fields.map(([label,value])=>api.h('div',{},api.h('span',{},label),' · '+api.format.format(value)));
    }));
    const grid=api.table(['Показатель',...head],rows,'Сравнение целых ботов');
    grid.id='full-compare';grid.dataset.columns=runs.length;
    grid.querySelectorAll('tbody tr').forEach((el,i)=>{const key=rowKeys[i];el.dataset[['window','burst','dragon'].includes(key)?'group':'metric']=key;});
    return api.h('section',{class:'results panel stack comparison',id:'calc-results',tabindex:'-1','data-computed':true},
      api.h('h2',{class:'panel-head'},'Сравнение'),modePicker,
      runs.length>1?api.comparisonKey():null,api.h('div',{class:'component-comparison'},grid),
      runs.filter(r=>r.error).map(r=>api.banner(r.name+' — '+r.error)),
      api.note('DPS до разряда равен урону сборки, делённому на время до последнего выстрела самой долгой обоймы. У Атласа время включает преднагрев. Если установлен только Dragon, используется длительность луча. Мортира, Маяк, Фулгур и Ancile исключены из боевых итогов.'),
      runs.some(r=>r.result.scenarioBurstWindow)?api.note('У Атласа с оружием непрерывного пополнения во всех занятых физических креплениях для расчёта взято время сценария с преднагревом.'):null,
      runs.filter(r=>r.result.excluded?.length).map(r=>api.note(r.name+' · исключены: '+r.result.excluded.join(', ')+'.')),
      runs.filter(r=>r.result.unobserved?.length).map(r=>api.note(r.name+' · нет попаданий для оценки DPS: '+r.result.unobserved.join(', ')+'.')),
      withDragon?api.note('DA показывает относительную прибавку к физическому урону от нагрева. При разной защите от БОПС и БКС учитывается вклад попаданий каждого типа до защиты.'):null,
      audit(api,current,model().evaluate(api.eng,current)),api.h('a',{class:'jump-mobile',href:'#config'},'↑ К конфигурации'));
  }
  function audit(api,b,result){
    const inputs=[];
    const add=(tab,range,text)=>inputs.push([api.sheetLink(tab,range,tab+'!'+range),text]);
    const modNames=api.sheetMods;
    const chassis=byId(api.eng.bots,b.chassis.bot);
    add('Calculator BOT','A3',api.sheetInput(api.sheetLabel(chassis)));
    for(const [scope,row] of [['tower',4],['legs',10],['core',16]]){
      const n=chassis.slots[scope];if(n)add('Calculator BOT','C'+row+':C'+(row+n-1),api.h('span',{},groupLabels[scope]+' → ',modNames('bot',chassis.id,scope,b.chassis.botMods[scope],n)));
    }
    const s=b.scenario,hasLaser=atlas(b),laserTab='Calculator Dragon',weaponTab='Calculator Weapons',nformat=v=>String(v).replace('.',',');
    if(hasLaser){
      const dragon=byId(api.eng.weapons,'DRAGON');
      add(laserTab,'L1',s.priorBurst==null?'—':nformat(s.priorBurst)+' с');
      if(s.armorAP===s.armorHE)add(laserTab,'H1',nformat(s.armorAP*100)+' % защиты');
      add(laserTab,'B3:E3',modNames('weapon','DRAGON',undefined,b.laserMods,dragon.slots));
      for(const [where,value] of [['B1',nformat(s.cover)+' с в укрытии'],['D1',nformat(s.fire)+' с стрельбы'],['F1',nformat(s.preheat)+' с преднагрева'],['J1',nformat(s.distance)+' м']])add(laserTab,where,value);
    }
    let weaponRow=3,dragonRow=5,otherHeated=false;
    for(const m of mounts(b)){
      if(m.locked||!b.weapons[m.id])continue;
      const part=b.weapons[m.id],w=byId(api.eng.weapons,part.weapon);
      if(hasLaser && w.category!=='medium' && !model().excludedFromTotals(w))otherHeated=true;
      const mediumLaser=hasLaser&&w.category==='medium',tab=mediumLaser?laserTab:weaponTab,r=mediumLaser?dragonRow++:weaponRow++;
      if(mediumLaser && s.armorAP!==s.armorHE)add(laserTab,'H1',api.h('span',{},m.label+' · ',api.sheetInput(api.sheetLabel(w)),' · '+nformat(model().protectionFor(w,s)*100)+' %'));
      add(tab,'A'+r,api.h('span',{},m.label+' → ',api.sheetInput(api.sheetLabel(w)),model().excludedFromTotals(w)?' · исключено из суммарных показателей':''));
      add(tab,'B'+r+':E'+r,modNames('weapon',w.id,undefined,part.mods,w.slots));
    }
    if(weaponRow>3){
      const charge=s.cover+(hasLaser?result.wait+s.preheat:0);
      add(weaponTab,'D1',nformat(charge)+' с на зарядку'+(hasLaser?' с учётом ожидания Dragon и преднагрева':''));
      add(weaponTab,'F1',nformat(s.fire)+' с стрельбы');
      add(weaponTab,'K1',nformat(s.distance)+' м');
      if(Object.values(b.weapons).some(part=>part?.weapon==='ROTOR'))add(weaponTab,'H1',s.priorBurst==null?'—':nformat(s.priorBurst)+' с');
    }
    return api.details('Сверить с Google Sheets',api.note('Перенесите входы в личную копию книги '+api.snap.version+'. Каждое установленное орудие занимает отдельную строку.'),
      weaponRow>3&&(s.armorAP>0||s.armorHE>0)?api.note('На листе Calculator Weapons урон приведён до защиты цели. Для сверки установите в рендерере защиту 0 %.'):null,
      hasMagazine(api,b)?api.reloadAudit():null,
      api.table(['Куда ввести','Текущее значение'],inputs,'Куда ввести'),
      b.shield?api.h('p',{class:'muted'},'На листе ',api.sheetLink('Shield_Catalog','A:M','Shield_Catalog'),' указаны база щита, прибавки его модулей и доли пластин. Сложите дельты скоростей со значениями Calculator BOT.'):null,
      hasLaser?api.note('В Calculator Dragon строка 3 относится к лазеру, строки ниже — к обычному среднему оружию при нагреве.'):null,
      otherHeated?api.h('p',{class:'muted'},'Для специального оружия Calculator Weapons покажет исходный урон. Его усиление в этой сборке рассчитывается по нагреву в моменты попаданий. Ряд нагрева доступен в ',api.sheetLink('Laser_Engine','A1:J700','Laser_Engine'),'.'):null);
  }
  function screen(api){
    initialize(api);
    if(!byId(library,selectedId))selectedId=library[0]?.id||'';
    const slots=mounts(current);
    const controls=api.h('section',{class:'panel controls stack',id:'config',tabindex:'-1'},
      api.h('div',{class:'build-config-heading'},api.h('h2',{class:'panel-head'},'Конфигурация'),BOT_BUILD_PICKER.toggle(api)),api.h('a',{class:'jump-mobile',href:'#calc-results'},'К сравнению ↓'),
      chassisControl(api),
      api.h('fieldset',{class:'mounts'},api.h('legend',{},'Крепления оружия'),slots.map(m=>m.locked==='DRAGON'?dragonControls(api):weaponControl(api,m))),scenario(api));
    return api.h('div',{class:'stack full-build'},toolbar(api),api.garagePanel?api.garagePanel():null,
      api.h('div',{class:'full-layout layout workbench'},controls,comparison(api)),api.garagePanel?null:transfer(api),api.componentTransfer());
  }
  screen.refreshBuildNames=refreshBuildNames;
  screen.garageKey=STORAGE;
  screen.garageAccess=api=>{
    initializeLibrary(api);
    if(storageProblem)throw Error('Сохранённые боты повреждены. Исходная запись осталась в хранилище браузера.');
    return {
      entries:library,key:STORAGE,document:entries=>pack(api,entries),
      validate:entries=>readPack(api.eng,pack(api,entries)),
      replace:entries=>{library=entries;}
    };
  };
  screen.reloadGarage=(api,text)=>{
    if(!loaded||text===null)return;
    library=readPack(api.eng,JSON.parse(text));
  };
  screen.checkEngine=(eng,readLocal)=>{
    if(!loaded){
      const text=readLocal(STORAGE) ?? readLocal(PREVIOUS_STORAGE) ?? readLocal(OLD_STORAGE);
      readPack(eng,text===null?globalThis.BOT_INITIAL_GARAGE.bots:JSON.parse(text));
    }
    for(const item of library)clean(eng,item.build);
    if(current)clean(eng,current);
    for(const pin of pins)clean(eng,pin.build);
  };
  globalThis.BOT_FULL_UI=screen;
})();
