async ({version,phase}) => {
  const results=[];
  const need=(x,why)=>{if(!x)throw Error(why);return x;};
  const get=id=>need(document.getElementById(id),'Missing #'+id);
  const tab=label=>need([...document.querySelectorAll('nav button')].find(x=>x.textContent.trim()===label),label).click();
  const set=(id,value)=>{
    const x=get(id);x.value=String(value);if(x.value!==String(value))throw Error('Missing option '+id+' / '+value);
    x.dispatchEvent(new Event('input',{bubbles:true}));x.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const measure=(key,col=0)=>{
    const sub=document.querySelectorAll('main [data-stat="'+key+'"]')[col];
    const row=document.querySelector('main tr[data-metric="'+key+'"]');
    const cell=sub||(row&&row.cells[col+1]);need(cell,'Missing metric '+key);
    const raw=cell.getAttribute('data-value');
    return raw!==null&&raw!==''?Number(raw):Number.parseFloat(cell.textContent.replace(/\s/g,'').replace(',','.'));
  };
  const near=(a,b)=>{if(!Number.isFinite(a)||Math.abs(a-b)>.011)throw Error(a+' != '+b);};
  const check=(name,fn)=>{try {const detail=fn();results.push({case:version+' · '+name,ok:true,detail});}catch(e){results.push({case:version+' · '+name,ok:false,detail:String(e.message||e)});}};
  const noDouble=()=>{
    need(!document.querySelector('#full-damage-total,#full-damage-point,[data-stat^="point"],[data-metric^="point"]'),'duplicate heat metrics or channel control');
  };
  if(phase==='weapon160'){
    tab('Оружие');
    check('Стартовые условия оружия и цель подбора',()=>{
      near(Number(get('sc-distance').value),0);near(Number(get('sc-armor').value),0);near(Number(get('sc-fire').value),5);
      need(get('opt-objective').value==='windowDamage' && get('opt-objective').selectedOptions[0].textContent==='Урон в сценарии','цель подбора');
      set('entity','DRAGON');near(Number(get('sc-preheat').value),3);
      set('laser-timeline','weapons');set('laser-timeline','dragon');near(Number(get('sc-preheat').value),3);
      get('weapon-build-load').click();
      const saved=BOT_INITIAL_GARAGE.components.builds.find(x=>x.id===get('weapon-build-select').value).build.scenario;
      near(Number(get('sc-distance').value),saved.distance);near(Number(get('sc-fire').value),saved.fire);
    });
    check('Обычное оружие: дальность, защита, закреплённый сценарий',()=>{
      set('entity','GC2');for(let i=0;i<4;i++)set('m-weapon-'+i,'');
      set('sc-cover',99);set('sc-fire',2);set('sc-distance',0);set('sc-armor',0);
      const base=measure('windowDamage');need(base>0,'empty comparison');get('pin-component').click();
      set('sc-distance',415);set('sc-armor',50);const mid=measure('windowDamage');
      need(get('compare-mode').value==='common','общий сценарий оружия');near(measure('windowDamage',1),mid);
      set('compare-mode','saved');near(measure('windowDamage',1),base);near(mid,base*.6320547945205479*.5);
      set('sc-distance',501);near(measure('windowDamage'),0);
      set('sc-distance',415);set('sc-armor',100);near(measure('windowDamage'),0);noDouble();
      return {base,at415:mid};
    });
    check('Dragon совпадает с Calculator Dragon при 415 м, включая догорание',()=>{
      set('entity','DRAGON');set('laser-timeline','dragon');
      for(const [k,v] of Object.entries({cover:99,fire:5,preheat:3,distance:415,armor:36}))set('sc-'+k,v);
      for(let i=0;i<4;i++)set('m-weapon-'+i,'LaserPower');
      for(const [k,v] of Object.entries({windowDamage:3269,burstDamage:3269,burst:408.625,average:192.294117647,rate:1,salvo:234}))near(measure(k),v);
      need(document.querySelector('[data-metric="reduction"]')&&document.querySelector('[data-metric="da"]'),'missing Dragon effects');noDouble();
      for(const key of ['power','effectivePower','thermalDps','thermalDamage'])need(!document.querySelector('[data-metric="'+key+'"]'),'duplicate '+key);
    });
  }
  if(phase==='full160'){
    tab('Сборки');
    check('Стартовые условия сборки, преднагрев Атласа и явная загрузка гаража',()=>{
      for(const [k,v] of Object.entries({distance:0,armorAP:0,armorHE:0,fire:5}))near(Number(get('full-scenario-'+k).value),v);
      set('full-chassis','base-R2H2');near(Number(get('full-scenario-preheat').value),3);
      get('full-load').click();
      const saved=BOT_INITIAL_GARAGE.bots.builds.find(x=>x.id===get('full-select').value).build.scenario;
      near(Number(get('full-scenario-distance').value),saved.distance);near(Number(get('full-scenario-fire').value),saved.fire);
    });
    check('Для обычного корпуса БОПС и БКС влияют на свои слоты',()=>{
      set('full-chassis','base-R2H1');
      for(const key of ['left','right','top'])set('full-weapon-'+key,'');
      set('full-weapon-left','base-GC2');set('full-weapon-right','base-GR2');
      for(const [k,v] of Object.entries({distance:0,cover:99,fire:2,armorAP:0,armorHE:0}))set('full-scenario-'+k,v);
      const both=measure('windowDamage');set('full-scenario-armorAP',100);const he=measure('windowDamage');
      set('full-scenario-armorAP',0);set('full-scenario-armorHE',100);const ap=measure('windowDamage');
      need(he>0&&ap>0&&he!==ap,'mounts give distinct damage');near(both,he+ap);
      set('full-scenario-distance',5000);near(measure('windowDamage'),0);
      need(!document.querySelector('#full-scenario-preheat'),'preheat visible on Tirpitz');noDouble();
      return {both,he,ap};
    });
    check('Атлас показывает мощность, тик, снижение защиты и DA в сравнении',()=>{
      set('full-chassis','base-R2H2');
      for(const key of ['left','right','back'])set('full-weapon-'+key,'');
      const inline=get('inline-top');inline.open=true;
      for(let i=0;i<4;i++)set('inline-top-mod-'+i,'LaserPower');
      for(const [k,v] of Object.entries({distance:415,cover:99,fire:5,preheat:3,armorAP:36,armorHE:36}))set('full-scenario-'+k,v);
      near(measure('windowDamage'),3269);near(measure('burst'),408.625);near(measure('laserSalvo'),234);near(measure('laserRate'),1);
      need(document.querySelector('[data-metric="reduction"]')&&document.querySelector('[data-metric="da"]'),'missing laser effects');noDouble();
      set('full-weapon-left','base-GC2');set('full-weapon-right','base-GR2');
      const mixed=measure('windowDamage');need(mixed>3269,'mixed Atlas');get('full-pin').click();
      set('full-scenario-armorHE',82);need(measure('windowDamage')<mixed,'HE armor on Atlas');
      need(get('full-compare-mode').value==='common','общий сценарий сборок');near(measure('windowDamage',1),measure('windowDamage'));
      set('full-compare-mode','saved');near(measure('windowDamage',1),mixed);
      set('full-name','QA paired armor');get('full-save').click();
      return {laser:3269,mixed};
    });
  }
  if(phase==='restore160'){
    tab('Сборки');
    check('Сохранённые дистанция и две защиты переживают повторное открытие',()=>{
      const option=[...get('full-select').options].find(o=>o.textContent==='QA paired armor');
      set('full-select',need(option,'missing saved bot').value);get('full-load').click();
      for(const [k,v] of Object.entries({distance:415,armorAP:36,armorHE:82}))near(Number(get('full-scenario-'+k).value),v);
      need(measure('windowDamage')>3269,'missing saved mounts');noDouble();
    });
  }
  if(phase==='rotor170'){
    tab('Оружие');
    check('Ссылка на публичную книгу',()=>{
      const link=get('public-calculator');
      need(link.href==='https://docs.google.com/spreadsheets/d/'+BOT_SCHEMA.spreadsheetId+'/edit','URL публичной книги');
    });
    check('Ротор: модули, дальность и короткая очередь',()=>{
      set('entity','ROTOR');for(let i=0;i<4;i++)set('m-weapon-'+i,'');
      set('sc-cover',99);set('sc-fire',5);set('sc-armor',0);
      for(const [d,damage] of [[0,2975],[200,1636.25],[400,297.5],[401,0]]){
        set('sc-distance',d);near(measure('windowDamage'),damage);
      }
      set('m-weapon-0','LaserCooling');set('m-weapon-1','LaserCooling');
      near(measure('burstTime'),2.66);near(measure('reload'),8.4);
      set('sc-cover',0);set('sc-distance',0);set('sc-fire',1);set('sc-priorBurst',0);
      near(measure('windowDamage'),1275);set('sc-priorBurst','');near(measure('windowDamage'),0);
      need(BOT_THUMBNAILS.ROTOR.startsWith('data:image/webp;base64,'),'missing thumbnail');
    });
  }
  return results;
}
