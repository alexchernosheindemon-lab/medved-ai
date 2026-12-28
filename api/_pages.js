// Read only public HTTPS pages. Pin DNS results to the connection, never follow
// redirects, never send cookies/credentials, and cap bytes and elapsed time.
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { budget } from './_security.js';

export function publicIPv4(ip) {
  if (isIP(ip) !== 4) return false;
  const [a,b,c] = ip.split('.').map(Number);
  return !(a===0 || a===10 || a===127 || a>=224 ||
    (a===100 && b>=64 && b<=127) || (a===169 && b===254) ||
    (a===172 && b>=16 && b<=31) || (a===192 && (b===168 || b===0 || (b===88 && c===99))) ||
    (a===198 && (b===18 || b===19 || (b===51 && c===100))) ||
    (a===203 && b===0 && c===113));
}
export function pageUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || isIP(u.hostname) || u.hostname.startsWith('[') || !u.hostname.includes('.') || u.hostname.endsWith('.') || /\.(local|internal|localhost|test|invalid|example)$/i.test(u.hostname)) return null;
    return u;
  } catch { return null; }
}
function abortable(p, signal) {
  return new Promise((resolve,reject)=>{
    if(signal.aborted) return reject(signal.reason);
    const abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    p.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
  });
}
export function extractText(html) {
  return html.replace(/<(script|style|noscript|svg|nav|footer|header|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<!--[\s\S]*?-->/g,' ').replace(/<[^>]*>/g,' ')
    .replace(/&(?:nbsp|amp|quot|lt|gt|#39);/g,m=>({'&nbsp;':' ','&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&#39;':"'"}[m]))
    .replace(/\s+/g,' ').trim().slice(0,3600);
}
export async function readPage(raw, parent) {
  const u=pageUrl(raw); if (!u) return '';
  const signal=budget(2800,parent);
  try {
    const addresses=await abortable(lookup(u.hostname,{family:4,all:true}),signal);
    if (!addresses.length || addresses.some(x=>!publicIPv4(x.address))) return '';
    const ip=addresses[0].address;
    const html=await new Promise((resolve,reject)=>{
      const req=https.get(u,{signal, family:4, autoSelectFamily:false, agent:false,
        lookup:(_h,opts,cb)=>opts?.all?cb(null,[{address:ip,family:4}]):cb(null,ip,4),
        headers:{'User-Agent':'MedvedAI/2.1','Accept':'text/html,text/plain','Accept-Encoding':'identity'}
      },res=>{
        if(res.statusCode!==200 || !/^text\/(html|plain)\b/i.test(res.headers['content-type']||'')) {res.destroy();resolve('');return;}
        let size=0;const chunks=[];
        res.on('data',c=>{size+=c.length;if(size>240000){res.destroy();resolve(Buffer.concat(chunks).toString('utf8'));}else chunks.push(c);});
        res.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));
        res.on('error',reject);
      });
      req.on('error',reject);
    });
    return extractText(html);
  } catch { return ''; }
}
