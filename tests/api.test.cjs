const {test}=require('node:test');const assert=require('node:assert/strict');
test('Vercel 憑證解析、安全 Cookie、同源限制與缺少後端設定',async()=>{
 const {sessionToken,cookie,checkOrigin,backend}=await import('../lib/backend.js');
 assert.equal(sessionToken({headers:{cookie:'__Host-ot_session='+'a'.repeat(64)}}),'a'.repeat(64));
 assert.equal(sessionToken({headers:{cookie:'__Host-ot_session=invalid'}}),null);
 const headers={};cookie({setHeader:(k,v)=>headers[k]=v},'b'.repeat(64));
 for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/'])assert.ok(headers['Set-Cookie'].includes(flag));
 process.env.OT_APP_ORIGIN='https://example.invalid';assert.throws(()=>checkOrigin({headers:{origin:'https://attacker.invalid'}}),e=>e.status===403);
 delete process.env.OT_BACKEND_URL;delete process.env.OT_BACKEND_SECRET;await assert.rejects(backend('load'),e=>e.status===503);
});
