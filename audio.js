/* App audio: policy-aware startup, independent volumes, no audio during speech. */
export class MedvedAudio {
  constructor({storage=null,contextFactory=()=>new (globalThis.AudioContext||globalThis.webkitAudioContext)(),fetcher=globalThis.fetch?.bind(globalThis),hidden=()=>globalThis.document?.hidden===true,onChange=()=>{}}={}){
    this.storage=storage;this.contextFactory=contextFactory;this.fetcher=fetcher;this.hidden=hidden;this.onChange=onChange;
    this.settings={music:true,effects:true,musicVolume:.22,effectsVolume:.35};
    try{const saved=JSON.parse(storage?.getItem('medvedAudioV1')||'{}');
      for(const key of ['music','effects'])if(typeof saved[key]==='boolean')this.settings[key]=saved[key];
      for(const key of ['musicVolume','effectsVolume'])if(typeof saved[key]==='number'&&Number.isFinite(saved[key]))this.settings[key]=Math.max(0,Math.min(1,saved[key]));
    }catch{}
    this.context=null;this.gains=null;this.buffers={};this.loads={};this.failed=new Set();this.reasons=new Set();this.offset=0;this.musicSource=null;this.lastClick=-Infinity;
    this.unlocked=false;this.visibilityRevision=0;this.musicFailed=false;this.effectsFailed=false;
  }
  set(key,value){
    if(!Object.hasOwn(this.settings,key))return;
    if(key.endsWith('Volume')){value=Number(value);if(!Number.isFinite(value))return;value=Math.max(0,Math.min(1,value));}
    else value=Boolean(value);
    this.settings[key]=value;
    try{this.storage?.setItem('medvedAudioV1',JSON.stringify(this.settings));}catch{}
    this.sync();this.onChange(this);
  }
  allowed(){return this.unlocked&&!this.hidden()&&!this.reasons.size;}
  connect(){
    if(this.context)return true;
    try{
      this.context=this.contextFactory();
      const music=this.context.createGain(),effects=this.context.createGain();
      music.gain.value=0;effects.gain.value=0;
      music.connect(this.context.destination);effects.connect(this.context.destination);
      this.gains={music,effects};
      this.context.addEventListener?.('statechange',()=>{
        if(this.context.state==='running'){
          this.unlocked=true;
          this.sync();
        }
        this.onChange(this);
      });
      return true;
    }catch{this.context=null;this.gains=null;return false;}
  }
  load(key){
    if(this.buffers[key])return Promise.resolve(this.buffers[key]);
    if(this.loads[key])return this.loads[key];
    if(this.failed.has(key)||!this.fetcher||!this.context)return Promise.resolve(null);
    const path=key==='music'?'/audio/winter.mp3':'/audio/tap.mp3';
    this.loads[key]=(async()=>{
      try{
        const res=await this.fetcher(path);if(!res.ok)throw Error('audio unavailable');
        const buffer=await this.context.decodeAudioData(await res.arrayBuffer());this.buffers[key]=buffer;
        this.sync();return buffer;
      }catch{
        this.failed.add(key);this[key==='music'?'musicFailed':'effectsFailed']=true;this.onChange(this);return null;
      }finally{delete this.loads[key];}
    })();
    return this.loads[key];
  }
  startMusic(){
    if(!this.settings.music||!this.settings.musicVolume||this.hidden()||this.reasons.size)return;
    this.activate();
  }
  activate(){
    if(this.hidden()||(!this.settings.music&&!this.settings.effects))return;
    if(!this.connect()){this.musicFailed=true;this.effectsFailed=true;this.onChange(this);return;}
    this.unlocked=true;
    const ctx=this.context;
    if(ctx.state!=='running')try{ctx.resume().then(()=>{if(this.hidden()){ctx.suspend().catch(()=>{});}else this.sync();}).catch(()=>{});}catch{}
    if(this.settings.music)this.load('music');
    if(this.settings.effects)this.load('effects');
    this.sync();
  }
  sync(){
    if(!this.context||!this.gains)return;
    const ctx=this.context;
    const allowed=this.allowed();
    const musicOn=allowed&&this.settings.music&&this.settings.musicVolume>0;
    const effectsOn=allowed&&this.settings.effects&&this.settings.effectsVolume>0;
    // Immediate silence while listening, speaking, or in a background tab.
    const time=ctx.currentTime;
    for(const [key,volume] of [['music',musicOn?this.settings.musicVolume:0],['effects',effectsOn?this.settings.effectsVolume:0]]){
      const param=this.gains[key].gain;
      param.cancelScheduledValues(time);
      if(!allowed||volume===0)param.setValueAtTime(0,time);
      else param.setTargetAtTime(volume,time,.035);
    }
    if(!musicOn){this.stopMusic();return;}
    if(this.buffers.music&&ctx.state==='running'&&!this.musicSource){
      const src=ctx.createBufferSource();src.buffer=this.buffers.music;src.loop=true;src.connect(this.gains.music);
      const offset=this.offset%src.buffer.duration;
      this.startedAt=time-offset;this.musicSource=src;
      try{src.start(0,offset);}catch{this.musicSource=null;try{src.disconnect();}catch{}}
    }
  }
  stopMusic(){
    const src=this.musicSource;if(!src)return;
    this.offset=Math.max(0,this.context.currentTime-this.startedAt)%src.buffer.duration;
    this.musicSource=null;try{src.stop();}catch{}try{src.disconnect();}catch{}
  }
  tap(){
    if(!this.allowed()||!this.settings.effects||!this.settings.effectsVolume||!this.buffers.effects||this.context?.state!=='running')return;
    const ctx=this.context;if(ctx.currentTime-this.lastClick<.045)return;
    this.lastClick=ctx.currentTime;
    const src=ctx.createBufferSource();src.buffer=this.buffers.effects;src.connect(this.gains.effects);
    src.onended=()=>{try{src.disconnect();}catch{}};
    try{src.start();}catch{try{src.disconnect();}catch{}}
  }
  block(reason,value){
    if(value)this.reasons.add(reason);else this.reasons.delete(reason);
    this.sync();
  }
  visibility(){
    const ctx=this.context;const revision=++this.visibilityRevision;
    this.sync();if(!ctx||!this.unlocked)return;
    if(this.hidden()){try{ctx.suspend().then(()=>{if(!this.hidden()&&this.unlocked&&(this.settings.music||this.settings.effects))this.visibility();}).catch(()=>{});}catch{}}
    else if(ctx.state!=='running'&&(this.settings.music||this.settings.effects)){
      try{ctx.resume().then(()=>{if(revision===this.visibilityRevision)this.sync();else if(this.hidden())ctx.suspend().catch(()=>{});}).catch(()=>{});}catch{}
    }
  }
}

export function bindAudio(doc=globalThis.document){
  let storage;try{storage=globalThis.localStorage;}catch{}
  const launch=doc.getElementById('landingMusic');
  const status=doc.getElementById('audioStatus');
  const fields={music:doc.getElementById('audioMusic'),effects:doc.getElementById('audioEffects'),musicVolume:doc.getElementById('musicVolume'),effectsVolume:doc.getElementById('effectsVolume')};
  const update=ctrl=>{
    for(const [key,input] of Object.entries(fields)){
      if(!input)continue;
      if(key.endsWith('Volume'))input.value=String(Math.round(ctrl.settings[key]*100));
      else input.checked=ctrl.settings[key];
    }
    if(launch){
      const waiting=ctrl.settings.music&&ctrl.context?.state==='suspended'&&!ctrl.reasons.size;
      launch.textContent=waiting?'♫ Включить звук':ctrl.settings.music?'♫ Музыка вкл.':'♫ Музыка выкл.';
      launch.title=waiting?'Включить звук':ctrl.settings.music?'Выключить музыку':'Включить музыку';
      launch.setAttribute('aria-label',launch.title);
      launch.setAttribute('aria-pressed',String(ctrl.settings.music&&!waiting));
    }
    if(status)status.textContent=ctrl.musicFailed||ctrl.effectsFailed?'Часть звуков недоступна.':'';
  };
  const ctrl=new MedvedAudio({storage,hidden:()=>doc.hidden,onChange:update});update(ctrl);
  // The bridge exists before the first interaction with voice input.
  globalThis.medvedAudio=ctrl;
  for(const [key,input] of Object.entries(fields)){
    input?.addEventListener(key.endsWith('Volume')?'input':'change',()=>{
      ctrl.set(key,key.endsWith('Volume')?Number(input.value)/100:input.checked);
      ctrl.activate();
    });
  }
  const unlock=e=>{
    if(!e.isTrusted||e.target?.closest?.('#landingMusic,#micBtn,video')||
      (e.type==='keydown'&&(e.repeat||e.ctrlKey||e.metaKey||e.altKey)))return;
    if(!ctrl.context||ctrl.context.state!=='running')ctrl.activate();
  };
  for(const type of ['pointerup','touchend','keydown']){
    doc.addEventListener(type,unlock,{capture:true,passive:true});
  }
  launch?.addEventListener('click',()=>{
    const waiting=launch.getAttribute('aria-pressed')==='false';
    ctrl.set('music',waiting);
    ctrl.activate();
    update(ctrl);
  });
  // A capture listener covers existing buttons, chat rows and keyboard-activated clicks.
  doc.addEventListener('click',e=>{
    if(!e.isTrusted)return;
    const target=e.target?.closest?.('button,.chat-item,summary');
    if(target?.disabled)return;
    // Do not play a click into the microphone when opening/closing recognition.
    if(target?.id==='micBtn')return;
    // The landing music control has its own activation handler; avoid starting then stopping.
    if(target===launch)return;
    ctrl.activate();
    if(target)ctrl.tap();
  },true);
  doc.addEventListener('visibilitychange',()=>{
    if(!doc.hidden&&!ctrl.context)ctrl.startMusic();
    ctrl.visibility();
  });
  ctrl.startMusic();
  update(ctrl);
  globalThis.addEventListener?.('pagehide',()=>{ctrl.block('pagehide',true);});
  globalThis.addEventListener?.('pageshow',()=>{ctrl.block('pagehide',false);ctrl.visibility();});
  return ctrl;
}
if(typeof document!=='undefined')bindAudio();
