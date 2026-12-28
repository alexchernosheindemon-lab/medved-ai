import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('const reducedMotion='),html.indexOf('/* ============ Markdown'));
function setup({saved='on',reduced=false,hidden=false}={}){
 const data=new Map([['medvedMotion',saved]]);
 const callbacks={};const media={matches:reduced,addEventListener:(event,cb)=>callbacks.media=cb};
 const btn={setAttribute(k,v){this[k]=v;}};
 let fadeCount=0,cancelCount=0,particles=0,cleaned=0;
 const chat={animate(){fadeCount++;return {cancel(){cancelCount++;}};},querySelectorAll(){return [{classList:{remove(){cleaned++;}}}];},addEventListener(k,cb){callbacks[k]=cb;}};
 const document={body:{dataset:{}},hidden,addEventListener(k,cb){callbacks[k]=cb;}};
 const ctx=vm.createContext({document,chat,matchMedia:()=>media,store:{get:(k,d)=>data.get(k)??d,set:(k,v)=>data.set(k,v)},$:()=>btn,refreshParticles:()=>particles++});
 vm.runInContext('let chatFade=null;\n'+source,ctx);
 return {ctx,data,media,btn,callbacks,document,stats:()=>({fadeCount,cancelCount,particles,cleaned})};
}
test('motion preference toggle and system restriction',()=>{
 const {ctx,data,btn,document,media,callbacks}=setup();
 assert.equal(document.body.dataset.motion,'on');
 vm.runInContext('toggleMotion()',ctx);assert.equal(data.get('medvedMotion'),'off');assert.equal(btn['aria-pressed'],'false');
 vm.runInContext('toggleMotion()',ctx);assert.equal(document.body.dataset.motion,'on');
 media.matches=true;callbacks.media();assert.equal(document.body.dataset.motion,'off');assert.equal(btn.disabled,true);
 vm.runInContext('toggleMotion()',ctx);assert.equal(data.get('medvedMotion'),'on');
 media.matches=false;callbacks.media();assert.equal(document.body.dataset.motion,'on');
});
test('hidden tab pauses and cancels transition; repeat switches cancel previous animation',()=>{
 const {ctx,document,callbacks,stats}=setup();
 vm.runInContext('animateChatSwitch();animateChatSwitch()',ctx);
 assert.equal(stats().fadeCount,2);assert.equal(stats().cancelCount,1);
 document.hidden=true;callbacks.visibilitychange();assert.equal(document.body.dataset.motion,'paused');
 vm.runInContext('animateChatSwitch()',ctx);assert.equal(stats().fadeCount,2);
 document.hidden=false;callbacks.visibilitychange();assert.equal(document.body.dataset.motion,'on');
});
test('disabled preference skips animation and clears old entry classes',()=>{
 const {ctx,document,stats}=setup({saved:'off'});
 vm.runInContext('animateChatSwitch()',ctx);
 assert.equal(stats().fadeCount,0);assert.ok(stats().cleaned>0);assert.equal(document.body.dataset.motion,'off');
});
test('response animation starts once, streaming completion removes indicator',()=>{
 const fn=html.slice(html.indexOf('function renderResponse('),html.indexOf('function addActs('));
 const classes=new Set(['is-waiting']);let animationAdds=0,updates=[];
 const row={classList:{remove:(k)=>classes.delete(k),toggle:(k,v)=>v?classes.add(k):classes.delete(k)},_bub:{set innerHTML(value){updates.push(value);},classList:{add(){animationAdds++;}}}};
 const ctx=vm.createContext({row,md:val=>val,motionEnabled:()=>true});vm.runInContext(fn,ctx);
 vm.runInContext('renderResponse(row,"П",true);renderResponse(row,"Привет",true)',ctx);
 assert(classes.has('is-streaming'));assert(!classes.has('is-waiting'));
 vm.runInContext('renderResponse(row,"Привет!",false)',ctx);
 assert(!classes.has('is-streaming'));assert.equal(animationAdds,1);assert.deepEqual(updates,['П','Привет','Привет!']);
});
test('history uses a guarded restore and one final scroll, not per-message animation',()=>{
 assert.match(html,/restoringHistory=true;\s*try\{/);
 assert.match(html,/finally\{restoringHistory=false;\}/);
 assert.match(html,/function scrollDown\(force\)\{if\(restoringHistory\)return/);
 assert.match(html,/restoringHistory\|\|!motionEnabled\(\)\?'':' entering'/);
});
