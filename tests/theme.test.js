import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const themeVars=html.slice(html.indexOf('const themes='),html.indexOf('let pendingImage='));
const themeFns=html.slice(html.indexOf('function isWinter()'),html.indexOf('/* ============ Анимации'));
function setup(saved={},reduced=false){
  const values=new Map(Object.entries(saved));
  const el=()=>({value:'',style:{},textContent:'',children:[],appendChild(c){this.children.push(c);},replaceChildren(){this.children=[];}});
  const items=Object.fromEntries(['landing','sprout','landingTheme','chatTheme','heroSubtitle','themeColor'].map(id=>[id,el()]));
  const ctx=vm.createContext({
    store:{get:(k,d)=>values.has(k)?values.get(k):d,set:(k,v)=>values.set(k,String(v))},
    $:id=>items[id]||null,
    document:{body:{dataset:{}},documentElement:{style:{}},createElement:el},
    matchMedia:()=>({matches:reduced}),requestAnimationFrame:f=>f(),getComputedStyle:()=>({getPropertyValue:()=> '#101f2d'}),
    toast:()=>{},busy:false
  });
  vm.runInContext(themeVars+'\n'+themeFns,ctx);
  return {ctx,items,values};
}
test('winter is default, both theme selectors match and snow is bounded',()=>{
  const {ctx,items,values}=setup();
  assert.equal(ctx.document.body.dataset.theme,'winter');
  assert.equal(items.landingTheme.value,'6');assert.equal(items.chatTheme.value,'6');
  assert.equal(items.sprout.children.length,24);assert.equal(values.get('medvedTheme'),'6');
});
test('legacy dark updates once; custom and subsequent selections preserved',()=>{
  assert.equal(setup({medvedTheme:'0'}).ctx.document.body.dataset.theme,'winter');
  assert.equal(setup({medvedTheme:'3'}).ctx.document.body.dataset.theme,'indigo');
  assert.equal(setup({medvedTheme:'0',medvedWinterIntro:'1'}).ctx.document.body.dataset.theme,'dark');
});
test('switch theme, preserve numeric storage and synchronize selectors',()=>{
  const {ctx,items,values}=setup();
  vm.runInContext('selectTheme("2")',ctx);
  assert.equal(ctx.document.body.dataset.theme,'honey');assert.equal(values.get('medvedTheme'),'2');
  assert.equal(items.sprout.children.length,16);
  vm.runInContext('selectTheme("999")',ctx);
  assert.equal(ctx.document.body.dataset.theme,'honey');
  vm.runInContext('selectTheme("6")',ctx);
  assert.equal(ctx.document.body.dataset.theme,'winter');assert.equal(items.chatTheme.value,'6');
});
test('reduced motion and entering chat remove particles',()=>{
  assert.equal(setup({},true).items.sprout.children.length,0);
  const {ctx,items}=setup();items.landing.style.display='none';vm.runInContext('refreshParticles()',ctx);
  assert.equal(items.sprout.children.length,0);
});
test('winter styles and both controls exist, original themes remain',()=>{
  assert.match(html,/body\[data-theme=winter\]/);
  assert.match(html,/class="winter-hat"/);assert.match(html,/id="landingTheme"/);assert.match(html,/id="chatTheme"/);
  assert.equal((html.match(/<option value="6">❄ Новый год<\/option>/g)||[]).length,2);
  assert.match(html,/prefers-reduced-motion:reduce/);
});
