const MODEL='openai/gpt-oss-120b';
const FALLBACK='openai/gpt-oss-20b';
function todayStr(){return new Date().toLocaleDateString('ru-RU',{weekday:'long',year:'numeric',month:'long',day:'numeric'});}
const BASE=()=>`Ты — Медвед, умный ИИ-медведь из русского леса. Отвечай точно, полезно, структурированно (списки, **жирный**). Сегодня ${todayStr()}. Отвечай на языке пользователя.`;
const PERSONAS={wise:'',joker:' Ты Шутник.',philosopher:' Ты Философ.',storyteller:' Ты Сказитель.'};

export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).end();
  const {message='',history=[],memory='',userName='',persona='wise',think=false,hw=false}=req.body;
  let sys=BASE()+(PERSONAS[persona]||'');
  if(userName)sys+=` Зовут ${userName}.`;
  if(memory)sys+=` Память: ${memory}`;
  if(think)sys+=' Рассуждай пошагово.';
  if(hw)sys+=' Режим домашки: решай пошагово как учитель.';
  const messages=[{role:'system',content:sys},...history,{role:'user',content:message}];

  res.setHeader('Content-Type','text/event-stream');
  res.setHeader('Cache-Control','no-cache');
  res.setHeader('Connection','keep-alive');

  async function tryStream(model){
    const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'Authorization':`Bearer ${process.env.GROQ_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model,messages,stream:true,temperature:0.7,max_completion_tokens:1200})});
    if(!r.ok)throw new Error('fail');
    return r;
  }
  let upstream;
  try{upstream=await tryStream(MODEL);}catch(e){try{upstream=await tryStream(FALLBACK);}catch(e2){res.write('data: '+JSON.stringify({error:'Не смог связаться с нейросетью 😢'})+'\n\n');return res.end();}}

  const reader=upstream.body.getReader();
  const decoder=new TextDecoder();
  let buf='';
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      buf+=decoder.decode(value,{stream:true});
      const lines=buf.split('\n');buf=lines.pop();
      for(const line of lines){
        const t=line.trim();
        if(!t.startsWith('data:'))continue;
        const payload=t.slice(5).trim();
        if(payload==='[DONE]')continue;
        try{const j=JSON.parse(payload);const c=j.choices&&j.choices[0];if(c&&c.delta&&c.delta.content!=null)res.write('data: '+JSON.stringify({chunk:c.delta.content})+'\n\n');}catch(e){}
      }
    }
  }catch(e){}
  res.write('data: [DONE]\n\n');
  res.end();
}
