// Only accept isolated, solid shapes on a uniform, pale background.
// Return null on ambiguity so normal image understanding still handles photos.
globalThis.medvedShapes=(()=>{
  function color(r,g,b){
    const top=Math.max(r,g,b),bottom=Math.min(r,g,b),d=top-bottom;
    if(top<48)return 'чёрный';
    if(d<22)return 'серый';
    if(d<65)return null;
    const h=(360+60*(top===r?(g-b)/d:top===g?2+(b-r)/d:4+(r-g)/d))%360;
    if(h<13||h>=348)return 'красный';
    if(h<43)return 'оранжевый';
    if(h<70)return 'жёлтый';
    if(h<160)return 'зелёный';
    if(h<204)return 'голубой';
    if(h<255)return 'синий';
    return h<290?'фиолетовый':'розовый';
  }
  function scan({width:w,height:h,data:p}){
    if(w*h>1280*1280||Math.min(w,h)<16||Math.min(...p.slice(0,3))<225)return null;
    const mask=new Uint8Array(w*h),queue=new Int32Array(w*h),found=[];
    for(let i=0;i<mask.length;i++){
      const j=4*i;
      if(Math.max(Math.abs(p[j]-p[0]),Math.abs(p[j+1]-p[1]),Math.abs(p[j+2]-p[2]))>65)mask[i]=1;
    }
    for(let i=0;i<mask.length;i++){
      if(mask[i]!==1)continue;
      let l=w,r=0,t=h,b=0,n=1;
      mask[i]=2;queue[0]=i;
      for(let k=0;k<n;k++){
        const a=queue[k],x=a%w,y=Math.floor(a/w);
        if(x===0||x===w-1||y===0||y===h-1)return null;
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        for(const j of [a-1,a+1,a-w,a+w])if(mask[j]===1){mask[j]=2;queue[n++]=j;}
      }
      const width=r-l+1,height=b-t+1,area=width*height,fill=n/area;
      if(Math.min(width,height)<12||found.length>=50)return null;
      const square=Math.abs(width-height)<=Math.max(width,height)*.04;
      const circle=square&&Math.abs(fill-Math.PI/4)<.055;
      if(!circle&&fill<.99)return null;
      const cx=(l+r)/2,cy=(t+b)/2,center=(Math.round(cy)*w+Math.round(cx))*4;
      const rgb=p.slice(center,center+3),name=color(...rgb);
      if(!name)return null;
      let errors=0;
      for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
        const j=y*w+x;
        const distance=((x-cx)*2/width)**2+((y-cy)*2/height)**2;
        if(circle&&distance>1.1){if(mask[j]===2)errors++;continue;}
        if(circle?distance>.88:x===l||x===r||y===t||y===b)continue;
        if(mask[j]!==2||Math.abs(p[j*4]-rgb[0])+Math.abs(p[j*4+1]-rgb[1])+Math.abs(p[j*4+2]-rgb[2])>48)errors++;
      }
      if(errors>area*.012)return null;
      found.push({x:cx,y:cy,label:name+' '+(circle?'круг':square?'квадрат':'прямоугольник')});
    }
    return found.length?found.sort((a,b)=>a.x-b.x||a.y-b.y):null;
  }
  function answer(question,shapes){
    if(!shapes?.length||!/(фигур|объект|предмет|изображено|на картинке)/i.test(question))return null;
    // Do not answer a subset count, comparison, or a multi-part exercise as a total.
    const words=question.toLowerCase().match(/[а-яёa-z0-9]+/g)||[];
    if(!words.every(x=>/^(?:фигур[ыау]?|объект(?:ы|ов)?|предмет(?:ы|ов)?|какие|какого|каких|цвет[аов]*|сколько|всего|их|тут|на|этой|этом|картинке|изображении|рисунке|изображено|изображены|нарисовано|что|видишь|ты|и|есть|все|дай|назови|перечисли|посчитай|сосчитай|общее|количество|число|слева|направо|укажи|здесь|пожалуйста|по|порядку)$/.test(x)))return null;
    return 'Всего фигур — **'+shapes.length+'**.\n\n'+shapes.map((s,i)=>(i+1)+'. '+s.label).join('\n');
  }
  return {scan,answer};
})();
