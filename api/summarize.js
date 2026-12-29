export default function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Retry-After','300');
  return res.status(503).json({error:'Идёт обновление Medved AI. Попробуйте позже.'});
}
