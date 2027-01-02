import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {describeImage,planSearch,lookup,officialSite} from '../api/_shared.js';
import {feed,weather} from '../api/_feeds.js';

const signal=new AbortController().signal;
function mock(t,fn){t.mock.method(globalThis,'fetch',fn);}
test('documentation query with a request for a link',async()=>{
  const [q]=await planSearch('Найди официальный сайт документации Python и дай ссылку.','auto',[],signal);
  assert.equal(officialSite(q)[1],'https://docs.python.org/3/');
  assert.equal(officialSite('официальный сайт Python')[1],'https://www.python.org/');
});
test('encyclopedia uses just the name, strips markup',async t=>{
  mock(t,url=>{
    assert.equal(new URL(url).searchParams.get('srsearch'),'Юрий Гагарин');
    return Response.json({query:{search:[{title:'Гагарин, Юрий',snippet:'<span>Космонавт</span>'}]}});
  });
  assert.equal((await lookup('кто такой Юрий Гагарин',signal))[0].snippet,'Космонавт');
});
test('no external fallback for secrets',async t=>{
  const f=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected')});
  assert.deepEqual(await lookup('пароль для входа',signal),[]);
  assert.equal(f.mock.callCount(),0);
});
test('RSS fallback rejects unsafe links and stale news',async t=>{
  const item=(url,d)=>'<item><title>Москва</title><link>'+url+'</link><pubDate>'+d+'</pubDate></item>';
  const now=new Date().toUTCString();
  mock(t,()=>new Response(item('https://example.org',now)+item('javascript:bad',now)+item('https://example.com',new Date(0).toUTCString())));
  const items=await feed('Москва',true,signal);
  assert.deepEqual(items.map(x=>x.url),['https://example.org/']);
});
test('Bing supplies sources on empty results',async t=>{
  mock(t,url=>new Response(url.includes('bing.com')?'<item><title>Справочник</title><link>https://example.org</link></item>':''));
  assert.equal((await lookup('Справочник',signal))[0].title,'Справочник');
});
test('weather accepts zero temperatures, rejects stale observations',async t=>{
  const current={time:new Date().toISOString().slice(0,16),temperature_2m:0,wind_speed_10m:2};
  mock(t,()=>Response.json({current,utc_offset_seconds:0}));
  assert.match((await weather('Какая сейчас погода в Москве',signal)).text,/0 °C/);
  current.time='2001-01-01T00:00';
  assert.equal(await weather('погода в Москве',signal),null);
});
test('forecast uses the local calendar',async t=>{
  const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
  mock(t,()=>Response.json({utc_offset_seconds:0,daily:{time:['',tomorrow],temperature_2m_min:[0,-3],temperature_2m_max:[1,5]}}));
  assert.match((await weather('погода в Москве завтра',signal)).text,/от -3 до 5/);
});
test('failed Gemini falls back to current Groq model without exposing private content',async t=>{
  const env={...process.env,GEMINI_API_KEY:'private-value',VISION_MODEL:'meta-llama/llama-4-scout-17b-16e-instruct'};
  const old=process.env;process.env=env;t.after(()=>{process.env=old});
  const logs=t.mock.method(console,'warn',()=>{});
  const models=[];
  mock(t,(url,opt)=>{
    if(url.includes('googleapis'))return new Response('private-error',{status:429});
    const b=JSON.parse(opt.body);
    models.push(b.model);
    assert.equal(b.messages[0].content[1].image_url.url,'data:image/jpeg;base64,abcd');
    return Response.json({choices:[{message:{content:'две фигуры'}}]});
  });
  assert.equal(await describeImage({mime:'image/jpeg',data:'abcd'},'private-question',signal),'две фигуры');
  assert.deepEqual(models,['qwen/qwen3.8-27b']);
  assert.deepEqual(logs.mock.calls.map(c=>c.arguments),[['provider','gemini-vision',429]]);
});
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const ctx=vm.createContext({URL});
vm.runInContext(readFileSync(new URL('../vendor/katex.min.js',import.meta.url),'utf8'),ctx);
vm.runInContext(html.slice(html.indexOf('function esc('),html.indexOf("chat.addEventListener('click'")),ctx);
test('KaTeX renders fractions and display equations',()=>{
  assert.match(ctx.md(String.raw`\(\frac{1}{3}\times12\)`),/<mfrac>/);
  assert.match(ctx.md('$$\nx^2\n$$'),/<msup>/);
  assert.match(ctx.md('$x^2$'),/<msup>/);
});
test('code stays literal, unsafe formula markup stays inactive',()=>{
  assert.doesNotMatch(ctx.md('`$x$`'),/<math/);
  assert.doesNotMatch(ctx.md(String.raw`\(\href{javascript:alert(1)}{x}\)`),/<a |href="/);
  assert.doesNotMatch(ctx.md('$$<img src=x onerror=alert(1)>$$'),/<img/);
});
test('world news uses the RSS topic and falls back on an empty feed',async t=>{
  const calls=[];
  mock(t,url=>{
    calls.push(url);
    return new Response(calls.length===1?'': '<item><title>Обзор</title><link>https://example.org</link><pubDate>'+new Date().toUTCString()+'</pubDate></item>');
  });
  const results=await lookup('Какие последние новости в мире на сегодня',signal);
  assert.match(calls[0],/rss\/topics\//);
  assert.match(calls[1],/rss\/search/);
  assert.equal(results[0].title,'Обзор');
});
test('release number comes from the official Python site',async t=>{
  const {pythonRelease}=await import('../api/_feeds.js');
  mock(t,url=>{
    assert.equal(url,'https://www.python.org/downloads/');
    return new Response('<a>Download Python 3.20.1</a>');
  });
  assert.match((await pythonRelease('Какая последняя версия Python',signal)).text,/3\.20\.1/);
});
test('the calendar check normalizes numeric and Russian dates',async()=>{
  const {datesIn}=await import('../api/_intent.js');
  assert.deepEqual([...datesIn('12 апреля 1961 года, 1961-04-12, 12.04.1961')],['1961-4-12']);
});
