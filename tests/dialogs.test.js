import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function setup(fail=false){
  const data=new Map(), warnings=[];
  const ctx=vm.createContext({
    store:{get:(key,def)=>data.get(key)??def},
    localStorage:{setItem(k,v){if(fail)throw Error();data.set(k,v)},removeItem:k=>data.delete(k)},
    toast:msg=>warnings.push(msg)
  });
  vm.runInContext(html.slice(html.indexOf('const unsavedDrafts='),html.indexOf("$('chatFilter').addEventListener")),ctx);
  return {ctx,data,warnings};
}
const chats={
  a:{title:'Природа',created:1,history:[{content:'ёжик'},{content:'Вот ещё ЁЖИК'}]},
  b:{title:'Мой чат',created:2,history:[]},
  c:{title:'Привет',created:0,history:[],pinned:true}
};
test('pinned first, older conversations without pinned keep their order',()=>{
  const {ctx}=setup();
  assert.equal(ctx.findDialogs(chats,'').map(x=>x.c.title).join('/'),'Привет/Мой чат/Природа');
});
test('find both user and assistant messages ignoring case and ё',()=>{
  const {ctx}=setup();
  assert.equal(ctx.findDialogs(chats,'  ежиК ').map(x=>x.hit).join(','),'1,0');
  assert.equal(ctx.findDialogs(chats,'чАТ')[0].hit,-1);
  assert.equal(ctx.findDialogs(chats,'[.*]').length,0);
});
test('drafts survive storage reads and clear independently',()=>{
  const {ctx,data}=setup();
  ctx.writeDraft('a','один');ctx.writeDraft('b','два');ctx.writeDraft('a','');
  assert.equal(ctx.readDraft('a'),'');assert.equal(ctx.readDraft('b'),'два');
  assert.deepEqual([...data.keys()],['medvedDraft:b']);
});
test('storage failure keeps draft in memory and warns once',()=>{
  const {ctx,warnings}=setup(true);
  ctx.writeDraft('a','первая');ctx.writeDraft('a','вторая');
  assert.equal(ctx.readDraft('a'),'вторая');assert.equal(warnings.length,1);
});
