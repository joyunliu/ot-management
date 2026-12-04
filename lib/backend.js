import crypto from 'node:crypto';
export const hash = value => crypto.createHash('sha256').update(value).digest('hex');
export const token = () => crypto.randomBytes(32).toString('hex');
export function sessionToken(req){const value=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-ot_session='))?.slice(18);return /^[a-f0-9]{64}$/.test(value||'')?value:null;}
export async function backend(action,payload={}){
 if(!process.env.OT_BACKEND_URL||!process.env.OT_BACKEND_SECRET)throw Object.assign(new Error('安全後端尚未設定，請聯絡管理者'),{status:503});
 const r=await fetch(process.env.OT_BACKEND_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:process.env.OT_BACKEND_SECRET,action,...payload}),signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Object.assign(new Error('後端服務暫時無法使用'),{status:502});
 const data=await r.json();if(data.error)throw Object.assign(new Error(data.error),{status:data.status||400});return data;
}
export function cookie(res,value){res.setHeader('Set-Cookie',`__Host-ot_session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${value?34560000:0}`);}
export function checkOrigin(req){const origin=req.headers.origin;const expected=process.env.OT_APP_ORIGIN;if(!expected)throw Object.assign(new Error('尚未設定網站來源'),{status:503});if(origin!==expected)throw Object.assign(new Error('來源驗證失敗'),{status:403});}
export async function authorize(req){const s=sessionToken(req);if(!s)throw Object.assign(new Error('請先登入'),{status:401});await backend('session',{sessionHash:hash(s)});return s;}
