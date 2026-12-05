import crypto from 'node:crypto';
import {backend,hash,token,sessionToken,cookie,checkOrigin} from '../lib/backend.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Method Not Allowed'});
 try{
  checkOrigin(req);
  const {action,...body}=req.body||{};
  if(action==='sendCode'){
   const code=String(crypto.randomInt(0,1000000)).padStart(6,'0');
   const email=String(body.email||'').trim().toLowerCase();
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return res.status(400).json({error:'請輸入有效 Email'});
   await backend('sendCode',{email,code,codeHash:hash(email+':'+code)});
   return res.json({ok:true,retryAfter:60});
  }
  if(action==='verifyCode'){
   const email=String(body.email||'').trim().toLowerCase();const code=String(body.code||'');
   if(!/^\d{6}$/.test(code))return res.status(400).json({error:'請輸入六位數驗證碼'});
   const s=token();await backend('verifyCode',{email,codeHash:hash(email+':'+code),sessionHash:hash(s)});cookie(res,s);return res.json({ok:true});
  }
  const s=sessionToken(req);if(!s)return res.status(401).json({error:'請先登入'});
  const allowed=['session','logout','sessions','revoke','load','save','batchAppointments','backupNote','clinical','setAppointmentStatus'];
  if(!allowed.includes(action))return res.status(400).json({error:'不支援的操作'});
  const data=await backend(action,{...body,sessionHash:hash(s)});
  cookie(res,action==='logout'?'':s);return res.json(data);
 }catch(e){return res.status(e.status||500).json({error:e.status?e.message:'服務暫時無法使用'});}
}
