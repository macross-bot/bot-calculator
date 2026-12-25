/* Only the fixed Google Sheets endpoint receives the Sheets access token. */
(function(root) {
  'use strict';
  const schema=root.BOT_SCHEMA;
  function requireCurrentReferences(snapshot) {
    const catalog=snapshot.sheets?.BOT_Catalog?.rows || [];
    const base=snapshot.sheets?.BOT?.rows || [];
    for(const [id,names] of [['R2H2',['atlas']],['R2H1',['tirpiz','tirpitz']]]){
      const inCatalog=catalog.find(row=>row[0]===id);
      const inBase=base.find(row=>row[0]===id && Number(row[3])===3);
      if(!names.includes(String(inCatalog?.[1]).toLowerCase()) ||
         !names.includes(String(inBase?.[2]).toLowerCase()))
        throw Error('Снимок использует несовместимые коды корпусов. Требуются R2H2 для Атласа и R2H1 для Тирпица.');
    }
    const weaponHeader=snapshot.references?.['Calculator Weapons']?.values?.[1];
    const dragonRows=snapshot.references?.['Calculator Dragon']?.values;
    const heatHeader=snapshot.references?.Laser_Engine?.values?.[0];
    if(!weaponHeader?.[22] || !dragonRows?.[1]?.[17] || !dragonRows?.[3]?.[22] ||
       dragonRows[1].slice(11,14).some(Boolean) ||
       heatHeader?.[5]!=='heat_damage' || heatHeader?.[10]!=='tick_length_s') {
      throw new Error('Раскладка контрольных листов не соответствует Calculator 2.5.0. Проверьте источник данных.');
    }
  }
  async function sync(token) {
    const shared=typeof token?.request==='function';
    if(!shared && (typeof token!=='string'||!token.trim()))throw new Error('Требуется временный OAuth-токен Google');
    const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(schema.spreadsheetId)+'/values:batchGet';
    const catalogs=Object.entries(schema.ranges),refs=Object.entries(schema.references);
    const quote=n=>"'"+n.replace(/'/g,"''")+"'";
    async function read(entries,mode) {
      const url=new URL(endpoint);
      for(const [name,range] of entries)url.searchParams.append('ranges',quote(name)+'!'+range);
      url.searchParams.set('valueRenderOption',mode);
      const response=await (shared?token.request(url):fetch(url,{headers:{Authorization:'Bearer '+token.trim()},cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'}));
      if(!response.ok)throw new Error('Google Sheets API: HTTP '+response.status+'. Проверьте право чтения и срок действия токена.');
      const json=await response.json();
      if(json.spreadsheetId!==schema.spreadsheetId||json.valueRanges?.length!==entries.length)throw new Error('Неполный ответ Google Sheets API');
      return json.valueRanges.map((item,i)=>{
        if(!Array.isArray(item.values)||!item.range||item.range.split('!')[0].replace(/^'|'$/g,'')!==entries[i][0])throw new Error('Нет данных для '+entries[i][0]);
        return item.values;
      });
    }
    const [values,formulas]=await Promise.all([read([...catalogs,...refs],'UNFORMATTED_VALUE'),read(refs.map(([name,range])=>[name,name==='Laser_Engine'?'A1:K2':range]),'FORMULA')]);
    const snapshot={schema:1,version:schema.dataVersion,spreadsheetId:schema.spreadsheetId,exportedAt:new Date().toISOString(),sheets:{},references:{}};
    catalogs.forEach(([name],i)=>{snapshot.sheets[name]={gid:schema.gids[name],rows:values[i]};});
    refs.forEach(([name],i)=>{snapshot.references[name]={gid:schema.gids[name],values:values[catalogs.length+i],formulas:formulas[i]};});
    requireCurrentReferences(snapshot);
    root.BOT.create(snapshot);
    return snapshot;
  }
  root.BOT.sync=sync;
  root.BOT.requireCurrentReferences=requireCurrentReferences;
})(globalThis);
