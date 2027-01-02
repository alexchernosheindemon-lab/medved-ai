import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cleanHistory,sanitizeInput,buildSystemPrompt,planSearch,makeQueries,realUrl,FAST,MODEL } from '../api/_shared.js';
import { sameOrigin,readBody,reserve,clientKey,MAX_BODY } from '../api/_security.js';
import { publicIPv4,pageUrl,extractText } from '../api/_pages.js';
import handler,{mergeSources,modelOrder,readSSE} from '../api/stream.js';
import summarize from '../api/summarize.js';
function req(body={},headers={}){return {method:'POST',body,headers:{'content-type':'application/json',host:'medved.test',...headers},socket:{remoteAddress:'8.8.8.8'}};}
class Res extends EventEmitter{
  headers={};chunks=[];statusCode=200;writableEnded=false;destroyed=false;
  setHeader(k,v){this.headers[k]=v;}
  status(n){this.statusCode=n;return this;}
  json(v){this.value=v;this.writableEnded=true;return this;}
  flushHeaders(){this.headersSent=true;}
  write(v){this.chunks.push(v);}
  end(){this.writableEnded=true;}
}
const sse=(...items)=>new Response(items.map(j=>'data: '+(typeof j==='string'?j:JSON.stringify(j))+'\n\n').join(''));
test('history rejects system roles and preserves repeated questions',()=>{
  assert.deepEqual(cleanHistory([{role:'system',content:'x'},{role:'user',content:'ok'}]),[{role:'user',content:'ok'}]);
  assert.equal(sanitizeInput({message:'ok',history:[{role:'user',content:'ok'}]}).history.length,1);
  assert.equal(sanitizeInput({message:'x'.repeat(7000)}).message.length,6000);
  assert.equal(sanitizeInput({persona:'__proto__'}).persona,'wise');
});
test('valid image signatures and invalid base64',()=>{
  assert.equal(sanitizeInput({image:{mime:'image/jpeg',data:'YWJj'}}).image,null);
  assert.equal(sanitizeInput({image:{mime:'image/jpeg',data:'/9j/'}}).image.mime,'image/jpeg');
});
test('memory is not inserted into system message',()=>assert(!buildSystemPrompt({memory:'SECRET_TEST',persona:'wise'}).includes('SECRET_TEST')));
test('fast/think route and deterministic search',async()=>{
  assert.deepEqual(modelOrder(false),[FAST,MODEL]);
  assert.deepEqual(modelOrder(true),[MODEL,FAST]);
  assert.deepEqual(await planSearch('Привет!','auto'),[]);
  assert.deepEqual(await planSearch('Напиши рассказ','auto'),[]);
  assert.equal((await planSearch('Погода сегодня','auto')).length,1);
  assert.match(makeQueries('А сегодня?',[{role:'user',content:'Погода в Москве'}])[0],/Москва|Москве/);
});
test('origin and body protection',()=>{
  assert(sameOrigin(req({}, {origin:'https://medved.test'})));
  assert(!sameOrigin(req({}, {origin:'https://other.test'})));
  assert(!sameOrigin(req({}, {'sec-fetch-site':'cross-site'})));
  assert.throws(()=>readBody(req({}, {'content-length':String(MAX_BODY+1)})),e=>e.status===413);
  assert.throws(()=>readBody(req('notjson')),e=>e.status===400);
});
test('concurrency reservation releases safely and ignores spoofed XFF',()=>{
  const r=req({}, {'x-forwarded-for':'1.2.3.4'});
  if(!process.env.VERCEL)assert.equal(clientKey(r),'8.8.8.8');
  const release=reserve(r,'test',{concurrent:1,max:3});
  assert.equal(typeof release,'function');assert.equal(reserve(r,'test',{concurrent:1,max:3}),null);
  release();release();const next=reserve(r,'test',{concurrent:1,max:3});assert(next);next();
});
test('SSRF guards, URL dedupe and excerpt extraction',()=>{
  for(const ip of ['127.0.0.1','10.0.0.2','169.254.169.254','100.64.0.2','172.16.0.1','192.168.0.1','::1','198.18.0.1'])assert(!publicIPv4(ip),ip);
  assert(publicIPv4('8.8.8.8'));
  for(const u of ['http://example.org','https://127.0.0.1','https://[::1]','https://server.local','https://x.example.org:444','https://user@site.org'])assert.equal(pageUrl(u),null,u);
  assert(pageUrl('https://example.org/news'));assert.equal(realUrl('?uddg=%GG'),'');
  assert.equal(extractText('<script>bad</script><p>Hello &amp; bye</p>'),'Hello & bye');
  assert.equal(mergeSources([[{url:'https://example.org/a#x'},{url:'https://example.org/a#y'}]]).length,1);
});
test('SSE parser handles split UTF-8, CRLF and final event',async()=>{
  const data=new TextEncoder().encode('data: {"chunk":"🐻 привет"}\r\n\r\ndata: {"chunk":"!"}');
  const r=new Response(new ReadableStream({start(c){for(let i=0;i<data.length;i+=2)c.enqueue(data.slice(i,i+2));c.close();}}));
  const events=[];await readSSE(r,j=>events.push(j.chunk));assert.deepEqual(events,['🐻 привет','!']);
});
test('mocked stream: fast, fallback, terminal SSE, no duplicate answer',async()=>{
  const old=global.fetch, prior=process.env.GROQ_API_KEY;process.env.GROQ_API_KEY='test';
  const used=[];
  global.fetch=async(url,opt)=>{const b=JSON.parse(opt.body);used.push(b.model);if(used.length===1)return new Response('',{status:503});return sse({choices:[{delta:{content:'Привет!'},finish_reason:'stop'}]},'[DONE]');};
  try{const res=new Res();await handler(req({message:'Привет'}),res);
    assert.deepEqual(used,[FAST,MODEL]);assert.match(res.chunks.join(''),/Привет!/);assert.match(res.chunks.join(''),/\[DONE\]/);assert(res.writableEnded);
  }finally{global.fetch=old;if(prior===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=prior;}
});
test('mocked search uses multiple queries, sources and page text fallback',async()=>{
  const old=global.fetch, prior=process.env.GROQ_API_KEY;process.env.GROQ_API_KEY='test';
  let searches=0;
  global.fetch=async(url,opt)=>{
    if(url.includes('duckduckgo')){searches++;return new Response('<a class="result__a" href="http://example.org/news">Новости и погода в Москве</a><a class="result__snippet">Text</a>');}
    if(url.includes('wikipedia'))return Response.json({query:{search:[]}});
    const b=JSON.parse(opt.body);assert.match(b.messages.at(-1).content,/webEvidence/);return sse({choices:[{delta:{content:'Ответ [1]'},finish_reason:'stop'}]});
  };
  try{const res=new Res();await handler(req({message:'Какая погода в Москве? Какие новости сегодня?',search:true}),res);
    assert.equal(searches,2);assert.match(res.chunks.join(''),/"sources"/);assert.match(res.chunks.join(''),/Ответ \[1\]/);
  }finally{global.fetch=old;if(prior===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=prior;}
});
test('summary failure marks summary as unchanged',async()=>{
  const old=global.fetch, prior=process.env.GROQ_API_KEY;process.env.GROQ_API_KEY='test';
  global.fetch=async()=>new Response('',{status:503});
  try{const res=new Res();await summarize(req({messages:[{role:'user',content:'Привет'}],prev:'old'}),res);assert.deepEqual(res.value,{summary:'old',updated:false});}
  finally{global.fetch=old;if(prior===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=prior;}
});
test('client markdown keeps untrusted input escaped',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');const source=html.slice(html.indexOf('function esc('),html.indexOf('const LIST_RE'));
  const ctx=vm.createContext({URL});vm.runInContext(source,ctx);
  const output=ctx.inline('[example](https://example.org/\u0000) <img src=x onerror=alert(1)> `<script>`');
  assert(!output.includes('<img'));assert(!output.includes('<script>'));assert.match(output,/&lt;img/);
  assert(!ctx.inline('[x](javascript:alert(1))').includes('<a '));
});
import {relevant,lookup} from '../api/_shared.js';
test('memory never calls search even with forced search, official lookup works offline',async()=>{
 const saved=global.fetch,key=process.env.GROQ_API_KEY;process.env.GROQ_API_KEY='test';const calls=[];
 global.fetch=async url=>{calls.push(url);return sse({choices:[{delta:{content:'Сосна'},finish_reason:'stop'}]},'[DONE]');};
 try{
 for(const search of [true,false]){
 const r=new Res();await handler(req({message:'Какое слово я просил запомнить? Напиши только его.',search,history:[{role:'user',content:'Запомни слово «Сосна»'}]}),r);
 assert.match(r.chunks.join(''),/Сосна/);assert.doesNotMatch(r.chunks.join(''),/sources|search/);}
 const r=new Res();await handler(req({message:'Найди в интернете официальный сайт Python. Дай ссылку и укажи источник. Если поиск не дал результатов, прямо скажи об этом.',search:true}),r);
 assert.match(r.chunks.join(''),/https:\/\/www.python.org\//);assert.match(r.chunks.join(''),/\[DONE\]/);
 assert.equal(calls.length,2);assert(calls.every(u=>new URL(u).hostname==='api.groq.com'));
 }finally{global.fetch=saved;if(key===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=key;}
});
test('unrelated results and private history are excluded',async()=>{
 assert.deepEqual(relevant('Погода в Москве',[{title:'News',snippet:'Text',url:'https://example.org'}]),[]);
 assert.deepEqual(makeQueries('А сегодня?',[{role:'user',content:'Запомни пароль 12345'}]),[]);
 assert.deepEqual(await planSearch('Найди сегодня мой пароль','on'),[]);
});
test('empty first result triggers a shorter query with a relevant result',async()=>{
 const old=global.fetch;let n=0;
 global.fetch=async()=>new Response(++n===1?'':"<a class='result__a' href='https://example.org/'>Новости космоса</a>");
 try{const items=await lookup('Какие новости космоса сегодня?',new AbortController().signal);assert.equal(items.length,1);assert.equal(n,2);}finally{global.fetch=old;}
});
test('image goes through vision and streaming response with no base64 in chat prompt',async t=>{
  const old=process.env;
  process.env={...old,GROQ_API_KEY:'test',GEMINI_API_KEY:'',VISION_MODEL:''};
  t.after(()=>{process.env=old});
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const body=JSON.parse(options.body);calls.push(body);
    if(!body.stream)return Response.json({choices:[{message:{content:'красный круг'}}]});
    return sse({choices:[{delta:{content:'Вижу круг'},finish_reason:'stop'}]},'[DONE]');
  });
  const r=new Res();
  await handler(req({message:'Что на фото?',image:{mime:'image/png',data:'iVBORw0KGgo='}}),r);
  assert.equal(calls.length,2);
  assert.match(calls[1].messages.at(-1).content,/красный круг/);
  assert.doesNotMatch(JSON.stringify(calls[1]),/iVBORw0KGgo/);
  assert.match(r.chunks.join(''),/Вижу круг/);
});
test('weather request streams a dated result and source without a model call',async t=>{
  const old=process.env;process.env={...old,GROQ_API_KEY:'test'};t.after(()=>{process.env=old});
  const f=t.mock.method(globalThis,'fetch',async()=>Response.json({utc_offset_seconds:0,current:{
    time:new Date().toISOString().slice(0,16),temperature_2m:2,wind_speed_10m:1
  }}));
  const r=new Res();await handler(req({message:'Какая сейчас погода в Москве?'}),r);
  assert.equal(f.mock.callCount(),1);
  assert.match(r.chunks.join(''),/Open-Meteo/);
  assert.match(r.chunks.join(''),/2 °C/);
  assert.ok(r.writableEnded);
});
test('article summary works when keyword index is down',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('/page/summary/'))return Response.json({title:'Гагарин, Юрий',extract:'Космонавт'});
    throw Error('offline');
  });
  const [q]=await planSearch('Найди в интернете, кто такой Юрий Гагарин. Ответь коротко.','auto');
  const results=await lookup(q,new AbortController().signal);
  assert.equal(results[0].title,'Гагарин, Юрий');
});
test('general knowledge is labelled on outage, current facts are not invented',async t=>{
  const old=process.env;
  process.env={...old,GROQ_API_KEY:'test'};t.after(()=>{process.env=old});
  let calls=0;
  t.mock.method(globalThis,'fetch',async url=>{
    if(!url.includes('api.groq.com'))throw Error('offline');
    calls++;
    return sse({choices:[{delta:{content:'Космонавт'},finish_reason:'stop'}]},'[DONE]');
  });
  const r=new Res();await handler(req({message:'Кто такой Юрий Гагарин?'}),r);
  assert.match(r.chunks.join(''),/Не удалось проверить источники/);
  assert.match(r.chunks.join(''),/Космонавт/);
  assert.doesNotMatch(r.chunks.join(''),/"sources"/);
  const now=new Res();await handler(req({message:'Какие новости сегодня?'}),now);
  assert.match(now.chunks.join(''),/Не удалось получить подходящие источники/);
  assert.equal(calls,1);
});

test('Python beginner request skips search in both modes; clarification is retried once',async t=>{
  const old=process.env;process.env={...old,GROQ_API_KEY:'test'};t.after(()=>{process.env=old});
  const used=[];
  t.mock.method(globalThis,'fetch',async(url,opt)=>{
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
    const body=JSON.parse(opt.body);used.push(body.model);
    assert.match(body.messages[0].content,/запускаемый код/);
    const content=used.length%2?'Что должно получиться?':'```python\nprint(2+3)\n```';
    return sse({choices:[{delta:{content},finish_reason:'stop'}]},'[DONE]');
  });
  for(const search of [true,false]){
    const r=new Res();
    await handler(req({message:'Пришли мне легкий код для питона',search}),r);
    const result=r.chunks.join('');
    assert.match(result,/print\(2\+3\)/);
    assert.doesNotMatch(result,/Что должно|search_empty|sources/);
  }
  assert.deepEqual(used,[MODEL,FAST,MODEL,FAST]);
});
test('web requests and writing requests follow different routes',async()=>{
  for(const q of ['Напиши стих о зиме','Напиши на Python скрипт для погоды','Пришли простой код на питоне','Привет!','Объясни этот код','Что такое дождь без поиска']){
    assert.deepEqual(await planSearch(q,'on'),[],q);
  }
  for(const q of ['Найди в интернете пример кода для Python','Какая последняя версия Python?','Дай ссылку на документацию Python']){
    assert.equal((await planSearch(q,'auto')).length,1,q);
  }
  assert.deepEqual(await planSearch('Найди в интернете информацию про планету Марс','auto'),['планета Марс']);
  assert.deepEqual(await planSearch('А завтра?','auto',[{role:'user',content:'Какая сейчас погода в Лондоне?'}]),['Погода в Лондоне завтра']);
});
test('unsupported calendar date never reaches the answer on a reference question',async t=>{
  const old=process.env;process.env={...old,GROQ_API_KEY:'test'};t.after(()=>{process.env=old});
  let calls=0;
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('duckduckgo'))return new Response('<a class="result__a" href="http://example.org/person">Юрий Гагарин</a><a class="result__snippet">Полёт 12 апреля 1961 года.</a>');
    if(!url.includes('api.groq.com'))throw Error('offline');
    const content=++calls===1?'Полёт 29 апреля 1961 года.':'Первый космонавт [1].';
    return sse({choices:[{delta:{content},finish_reason:'stop'}]},'[DONE]');
  });
  const r=new Res();await handler(req({message:'Кто такой Юрий Гагарин?'}),r);
  assert.equal(calls,2);assert.doesNotMatch(r.chunks.join(''),/29 апреля/);
  assert.match(r.chunks.join(''),/Первый космонавт/);
});
test('two clarifications still give a first lesson, never overwrite a specific task',async t=>{
  const {starterExample}=await import('../api/_intent.js');
  assert.equal(starterExample('Пришли мне простой код калькулятора на Python'),'');
  const old=process.env;process.env={...old,GROQ_API_KEY:'test'};t.after(()=>{process.env=old});
  t.mock.method(globalThis,'fetch',async()=>sse({choices:[{delta:{content:'Что нужно сделать?'},finish_reason:'stop'}]},'[DONE]'));
  const r=new Res();await handler(req({message:'Пришли мне легкий код для питона',search:true}),r);
  assert.match(r.chunks.join(''),/print\(a \+ b\)/);
  assert.doesNotMatch(r.chunks.join(''),/Что нужно/);
});
