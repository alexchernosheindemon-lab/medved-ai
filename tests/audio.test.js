import test from 'node:test';
import assert from 'node:assert/strict';
import {MedvedAudio} from '../audio.js';
import {readFileSync,existsSync} from 'node:fs';

function setup(saved={}){
  const storage=new Map([['medvedAudioV1',JSON.stringify(saved)]]);
  const sources=[],params=[],fetches=[];
  let hidden=false,changes=0;
  const ctx={currentTime:1,state:'suspended',destination:{},resume(){this.state='running';return Promise.resolve();},suspend(){this.state='suspended';return Promise.resolve();},
    createGain(){const param={value:0,cancelScheduledValues(){},setValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}};params.push(param);return {gain:param,connect(){}};},
    createBufferSource(){const src={loop:false,started:false,stopped:false,connect(){},disconnect(){},start(t,offset){this.started=true;this.offset=offset||0;},stop(){this.stopped=true;}};sources.push(src);return src;},
    decodeAudioData(ab){return Promise.resolve({duration:ab.byteLength===1?35:.21});}
  };
  const audio=new MedvedAudio({storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},contextFactory:()=>ctx,
    fetcher:async url=>{fetches.push(url);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(url.includes('winter')?1:2)};},
    hidden:()=>hidden,onChange:()=>changes++});
  const ready=async()=>{audio.activate();await Promise.all(Object.values(audio.loads));await Promise.resolve();};
  return {audio,ctx,sources,params,fetches,storage,ready,hide(v){hidden=v;audio.visibility();},get changes(){return changes;}};
}
test('context stays lazy until startup, then one looping source',async()=>{
 const t=setup();
 assert.equal(t.audio.context,null);assert.deepEqual(t.fetches,[]);
 await t.ready();
 assert.equal(t.audio.musicSource.loop,true);assert.equal(t.sources.filter(s=>s.loop).length,1);
 await t.ready();assert.equal(t.sources.filter(s=>s.loop).length,1);assert.equal(t.fetches.length,2);
});
test('music and effects are independent, volumes persist and are clamped',async()=>{
 const t=setup();await t.ready();
 const first=t.audio.musicSource;
 t.audio.set('music',false);assert(first.stopped);assert.equal(t.audio.musicSource,null);
 t.audio.tap();assert.equal(t.sources.at(-1).loop,false);
 t.audio.set('effects',false);const count=t.sources.length;t.audio.tap();assert.equal(t.sources.length,count);
 t.audio.set('musicVolume',1.5);assert.equal(t.audio.settings.musicVolume,1);
 t.audio.set('effectsVolume',-.2);assert.equal(t.audio.settings.effectsVolume,0);
 assert.equal(JSON.parse(t.storage.get('medvedAudioV1')).effects,false);
});
test('microphone and speech reasons pause both channels until all finish',async()=>{
 const t=setup();await t.ready();const first=t.audio.musicSource;
 t.ctx.currentTime=5;t.audio.block('mic',true);assert(first.stopped);assert.equal(t.params[0].value,0);assert.equal(t.params[1].value,0);
 t.audio.block('speech',true);t.audio.block('mic',false);assert.equal(t.audio.musicSource,null);
 const count=t.sources.length;t.audio.tap();assert.equal(t.sources.length,count);
 t.ctx.currentTime=6;t.audio.block('speech',false);assert.equal(t.audio.musicSource.offset,4);
});
test('hidden tab stops music and suspends audio engine, resumes when visible',async()=>{
 const t=setup();await t.ready();t.hide(true);
 assert.equal(t.audio.musicSource,null);assert.equal(t.ctx.state,'suspended');
 t.hide(false);await Promise.resolve();assert.equal(t.ctx.state,'running');assert(t.audio.musicSource);
});
test('disabled or unavailable audio avoids disruptive exceptions',async()=>{
 const t=setup({music:false,effects:false});await t.ready();assert.equal(t.audio.context,null);
 const disabled=new MedvedAudio({contextFactory:()=>{throw Error('not supported');}});
 assert.doesNotThrow(()=>disabled.activate());assert.equal(disabled.musicFailed,true);
});
test('both compressed assets exist, service worker caches them, voice hooks are wired',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
 for(const path of ['audio/winter.mp3','audio/tap.mp3','audio.js']){
   assert(existsSync(new URL('../'+path,import.meta.url)));assert(sw.includes('/'+path));
 }
 assert.match(html,/block\('mic',true\)/);assert.match(html,/block\('mic',false\)/);
 assert.match(html,/block\('speech',true\)/);assert.match(html,/block\('speech',false\)/);
});
test('page startup plays once when permitted and respects saved mute',async()=>{
 const t=setup();t.audio.startMusic();
 await Promise.all(Object.values(t.audio.loads));
 assert.ok(t.audio.musicSource?.loop);
 t.audio.startMusic();await t.ready();
 assert.equal(t.sources.filter(s=>s.loop).length,1);
 for(const prefs of [{music:false},{musicVolume:0}]){
   const off=setup(prefs);off.audio.startMusic();
   assert.equal(off.audio.context,null);
   assert.equal(off.fetches.length,0);
 }
});
test('blocked autoplay can start on a later ordinary activation',async()=>{
 const t=setup(),resume=t.ctx.resume;
 t.ctx.resume=()=>Promise.reject(new Error('autoplay blocked'));
 t.audio.startMusic();await Promise.all(Object.values(t.audio.loads));
 assert.equal(t.audio.musicSource,null);
 t.ctx.resume=resume;
 await t.ready();
 assert.equal(t.audio.musicSource.loop,true);
 assert.equal(t.sources.filter(s=>s.loop).length,1);
});
