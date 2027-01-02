import {budget} from './_security.js';

// No provider payloads, query text, credentials or user identifiers in logs.
export function diagnostic(provider, status) {
  console.warn('provider',provider,Number.isInteger(status)?status:'unavailable');
}
async function get(provider,url,signal) {
  try {
    const r=await fetch(url,{signal:budget(5800,signal),redirect:'error'});
    if(!r.ok){diagnostic(provider,r.status);return null;}
    return await r.text();
  } catch { if(!signal?.aborted)diagnostic(provider);return null; }
}
function tag(item,name) {
  return (item.match(new RegExp('<'+name+'(?: [^>]*)?>([\\s\\S]*?)</'+name+'>','i'))?.[1]||'')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
}
export async function feed(q,news,signal){
  const world=news&&/^(?:мировые новости|новости (?:в мире|мира))$/i.test(q);
  const url=world?'https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx1YlY4U0FuSjFHZ0pTVlNnQVAB?hl=ru&gl=RU&ceid=RU:ru':news?'https://news.google.com/rss/search?q='+encodeURIComponent(q+' when:1d')+'&hl=ru&gl=RU&ceid=RU:ru'
    :'https://www.bing.com/search?format=rss&q='+encodeURIComponent(q);
  const xml=await get(news?'news':'bing',url,signal);
  const results=[];
  for(const [item] of (xml||'').slice(0,500000).matchAll(/<item>[\s\S]*?<\/item>/gi)){
    const stamp=Date.parse(tag(item,'pubDate')),age=Date.now()-stamp;
    if(news&&!(age>=-300000&&age<=86400000))continue;
    try{
      const link=new URL(tag(item,'link')),title=tag(item,'title').slice(0,240);
      if(!title||link.protocol!=='https:'||link.username||link.password)continue;
      results.push({title,url:link.href,snippet:news?new Date(stamp).toISOString()+' '+title:tag(item,'description').slice(0,700)});
    }catch{}
    if(results.length===12)break;
  }
  if(world&&!results.length&&!signal?.aborted)return feed("международные новости",true,signal);
  return results;
}
const places={
 'лондоне':['Лондон',51.51,-0.13],'лондон':['Лондон',51.51,-0.13],
 'москве':['Москва',55.75,37.62],'москва':['Москва',55.75,37.62],
 'петербурге':['Санкт-Петербург',59.94,30.31],'санкт-петербурге':['Санкт-Петербург',59.94,30.31],
 'казани':['Казань',55.79,49.12],'сочи':['Сочи',43.6,39.73],
 'новосибирске':['Новосибирск',55.03,82.92],'екатеринбурге':['Екатеринбург',56.84,60.61]
};
export async function weather(q,signal){
  const m=q.toLowerCase().match(/^(?:какая )?(?:сейчас )?погода (?:сейчас )?(?:в )?([а-яё-]{2,35})(?: (сейчас|сегодня|завтра))?$/);
  if(!m)return null;
  try{
    let place=places[m[1]];
    if(!place){
      const name=m[1].replace(/([бвгджзклмнпрстфхцчшщ])е$/,'$1');
      const city=JSON.parse(await get('geocoding','https://geocoding-api.open-meteo.com/v1/search?language=ru&count=1&name='+encodeURIComponent(name),signal))?.results?.[0];
      if(!city||city.name.toLowerCase()!==name)return null;
      place=[city.name,city.latitude,city.longitude];
    }
    const [name,lat,lon]=place;
    if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
    const url='https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lon+'&current=temperature_2m,wind_speed_10m&timezone=auto'
      +(m[2]&&m[2]!=='сейчас'?'&daily=temperature_2m_min,temperature_2m_max&forecast_days=2':'');
    const data=JSON.parse(await get('weather',url,signal));
    if(!data||!Number.isFinite(data.utc_offset_seconds))return null;
    const now=Date.now()+data.utc_offset_seconds*1000;
    let text;
    if(m[2]&&m[2]!=='сейчас'){
      const i=Number(m[2]==='завтра'),d=data.daily;
      const date=new Date(now+i*86400000).toISOString().slice(0,10);
      if(d?.time?.[i]!==date||![d.temperature_2m_min[i],d.temperature_2m_max[i]].every(Number.isFinite))return null;
      text=date+', от '+d.temperature_2m_min[i]+' до '+d.temperature_2m_max[i]+' °C';
    }else{
      const c=data.current;
      if(![c?.temperature_2m,c?.wind_speed_10m].every(Number.isFinite)||!(Math.abs(now-Date.parse(c.time+'Z'))<5400000))return null;
      text=c.time.replace('T',' ')+' по местному времени, '+c.temperature_2m+' °C, ветер '+c.wind_speed_10m+' км/ч';
    }
    return {text:name+', '+text+' [1].',source:{title:'Open-Meteo · '+name,url}};
  }catch{return null;}
}

export async function pythonRelease(q,signal){
  if(!/^(?:какая |назови |покажи )?(?:самая )?(?:последняя|актуальная|текущая|новая) (?:стабильная )?версия (?:python|питона|пайтона)(?: сейчас| сегодня)?$/i.test(q))return null;
  const url='https://www.python.org/downloads/';
  const html=await get('python-releases',url,signal);
  const version=html?.match(/>\s*Download Python (3\.\d+\.\d+)\s*<\/a>/i)?.[1];
  if(!version)return null;
  return {text:'На странице загрузки Python указана версия **'+version+'** [1].',source:{title:'Python.org · Загрузка',url}};
}
