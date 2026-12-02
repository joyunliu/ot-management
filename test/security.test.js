import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OAuth2Client } from 'google-auth-library';
import { seal, unseal, requireSession, requireSameOrigin, SESSION_COOKIE, FLOW_COOKIE, CALENDAR_SCOPES } from '../lib/session.js';
import auth from '../api/auth/[action].js';
import sheets, {sheetPath} from '../api/sheets.js';
import calendar from '../api/calendar.js';
import soap from '../api/generate-soap.js';
Object.assign(process.env,{APP_URL:'https://example.test',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',SESSION_SECRET:'test-only-session-secret-at-least-32-characters',ALLOWED_EMAILS:'owner@example.test'});
function response(){return {code:200,headers:{},status(n){this.code=n;return this;},json(data){this.data=data;return this;},setHeader(k,v){this.headers[k]=v;},getHeader(k){return this.headers[k];},redirect(n,url){this.code=n;this.location=url;return this;}};}
const session=(extra={})=>({email:'owner@example.test',exp:Date.now()+60000,remember:true,...extra});
const request=(extra={})=>({method:'GET',query:{},...extra,headers:{host:'example.test',...(extra.headers||{})}});
const withSession=(value=session())=>`${SESSION_COOKIE}=${seal(value,SESSION_COOKIE)}`;
test('Encrypted sessions reject tampering, expiry, wrong purpose and removed allowlist entries',()=>{
 const data=session(), token=seal(data,SESSION_COOKIE);
 assert.deepEqual(unseal(token,SESSION_COOKIE),data);
 assert.equal(unseal(token.slice(0,-3)+'abc',SESSION_COOKIE),null);
 assert.equal(unseal(token,FLOW_COOKIE),null);
 assert.equal(unseal(seal(session({exp:Date.now()-1}),SESSION_COOKIE),SESSION_COOKIE),null);
 assert.throws(()=>requireSession(request({headers:{cookie:withSession(session({email:'stranger@example.test'}))}})),/請先登入/);
 assert.throws(()=>requireSameOrigin(request({headers:{origin:'https://evil.example'}})),/請求來源/);
});
test('All data endpoints reject unauthenticated requests before network calls',async()=>{
 for(const handler of [sheets,calendar,soap]){
   const res=response();await handler(request({method:'POST'}),res);assert.equal(res.code,401);assert.match(res.data.error,/登入/);
 }
});
test('Cross-origin write requests fail closed',async()=>{
 const res=response();await sheets(request({method:'PUT',headers:{cookie:withSession(),origin:'https://evil.example'},query:{path:'/values/a'}}),res);assert.equal(res.code,403);
});
test('Login starts with PKCE, state, nonce and only identity scopes; Calendar scopes are read-only',async()=>{
 const res=response();await auth(request({query:{action:'start',remember:'1'}}),res);
 const url=new URL(res.location);assert.equal(url.origin,'https://accounts.google.com');
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 assert.ok(url.searchParams.get('state'));assert.ok(url.searchParams.get('nonce'));
 assert.equal(url.searchParams.get('scope'),'openid email');
 assert.ok(CALENDAR_SCOPES.every(s=>s.endsWith('.readonly')));
 const cookie=res.headers['Set-Cookie'][0];assert.match(cookie,/HttpOnly; Secure; SameSite=Lax; Max-Age=600/);
 const flow=unseal(cookie.split(';')[0].slice(FLOW_COOKIE.length+1),FLOW_COOKIE);assert.equal(flow.remember,true);
});
test('Callback rejects an absent/incorrect OAuth state without exchanging credentials',async()=>{
 const res=response();await auth(request({query:{action:'callback',state:'forged',code:'forged'}}),res);assert.match(res.location,/auth_error=flow_expired/);
});
test('Verified identity must match nonce, allowlist and connected account',async()=>{
 const originalGet=OAuth2Client.prototype.getToken,originalVerify=OAuth2Client.prototype.verifyIdToken;
 OAuth2Client.prototype.getToken=async()=>({tokens:{id_token:'mock-id',scope:'openid email'}});
 let identity={email:'owner@example.test',email_verified:true,nonce:'wrong'};
 OAuth2Client.prototype.verifyIdToken=async()=>({getPayload:()=>identity});
 const flow={state:'state',nonce:'nonce',verifier:'verifier',remember:true,exp:Date.now()+60000};
 try{
  const req=()=>request({query:{action:'callback',state:'state',code:'code'},headers:{cookie:`${FLOW_COOKIE}=${seal(flow,FLOW_COOKIE)}`}});
  let res=response();await auth(req(),res);assert.match(res.location,/not_allowed/);
  identity={...identity,nonce:'nonce',email:'stranger@example.test'};res=response();await auth(req(),res);assert.match(res.location,/not_allowed/);
  identity={...identity,email:'owner@example.test'};res=response();await auth(req(),res);assert.equal(res.location,'https://example.test/');
  const sessionCookie=res.headers['Set-Cookie'].find(s=>s.startsWith(SESSION_COOKIE+'='));
  const value=unseal(sessionCookie.split(';')[0].slice(SESSION_COOKIE.length+1),SESSION_COOKIE);
  assert.equal(value.email,identity.email);assert.ok(value.exp>Date.now()+29*86400_000);assert.deepEqual(value.tokens,{});
 }finally{OAuth2Client.prototype.getToken=originalGet;OAuth2Client.prototype.verifyIdToken=originalVerify;}
});
test('Sheet proxy cannot target another host or escape the configured sheet',()=>{
 assert.equal(sheetPath('https://evil.example/steal'),null);
 assert.equal(sheetPath('/../other-sheet'),null);
 assert.equal(sheetPath('/values/foo?key=secret'),null);
 assert.ok(sheetPath('/values/'+encodeURIComponent('預約!A2:O999')+'?valueInputOption=RAW'));
 assert.equal(sheetPath('/values:batchGet?ranges=a&ranges=b'),'/values:batchGet?ranges=a&ranges=b');
});
test('Calendar handles pagination and all outgoing calendar requests are GET',async()=>{
 const originalFetch=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{
  calls.push({url:String(url),options});
  return {ok:true,json:async()=>calls.length===1?{items:[{id:'a'}],nextPageToken:'page2'}:{items:[{id:'b'}]}};
 };
 try{
  const value=session({scope:CALENDAR_SCOPES.join(' '),tokens:{access_token:'test-only-access',expiry_date:Date.now()+3600_000}});
  const res=response();await calendar(request({headers:{cookie:withSession(value)},query:{action:'events',calendarId:'shared@example.test',start:'2026-12-01T00:00:00+08:00',end:'2027-01-01T00:00:00+08:00'}}),res);
  assert.equal(res.code,200);assert.deepEqual(res.data.items,[{id:'a'},{id:'b'}]);
  assert.equal(calls.length,2);assert.ok(calls.every(c=>(c.options.method||'GET')==='GET'));
  assert.match(calls[1].url,/pageToken=page2/);assert.match(calls[0].url,/shared%40example.test/);
  const denied=response();await calendar(request({method:'POST',headers:{cookie:withSession(value)}}),denied);assert.equal(denied.code,405);assert.equal(calls.length,2);
 }finally{globalThis.fetch=originalFetch;}
});
test('Browser source contains no service key, shared PIN or direct Sheets token flow',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/BEGIN PRIVATE KEY|const SA_KEY|const SA_EMAIL|input==='1106'|oauth2.googleapis.com\/token|boot\(\);\s*<\/script>/);
 assert.match(html,/initializeAuth\(\)/);
 assert.ok(html.includes('function openGoalModal'));assert.ok(html.includes('function openAssessModal'));
});

test('Deployment URL redirects to the configured host before creating a login flow cookie',async()=>{
 const res=response();await auth(request({headers:{host:'deployment-hash.vercel.app'},query:{action:'start',remember:'1'}}),res);
 assert.equal(res.location,'https://example.test/api/auth/start?remember=1');
 assert.equal(res.headers['Set-Cookie'],undefined);
});
test('Session probe on a deployment URL sends only the canonical origin, never identity',async()=>{
 const res=response();await auth(request({headers:{host:'deployment-hash.vercel.app',cookie:withSession()},query:{action:'session'}}),res);
 assert.equal(res.code,200);assert.deepEqual(res.data,{canonicalOrigin:'https://example.test'});
});
test('Non-canonical API hosts cannot read a replayed session or modify it',async()=>{
 const res=response();await sheets(request({headers:{host:'deployment-hash.vercel.app',cookie:withSession()},query:{path:''}}),res);
 assert.equal(res.code,409);
 const logout=response();await auth(request({method:'POST',headers:{host:'deployment-hash.vercel.app',origin:'https://example.test',cookie:withSession()},query:{action:'logout'}}),logout);
 assert.equal(logout.code,409);assert.equal(logout.headers['Set-Cookie'],undefined);
});
test('Wrong-host callback returns to the fixed callback without consuming the flow cookie',async()=>{
 const res=response();await auth(request({headers:{host:'deployment-hash.vercel.app'},query:{action:'callback',state:'state',code:'code',next:'https://evil.example'}}),res);
 const redirect=new URL(res.location);assert.equal(redirect.origin,'https://example.test');assert.equal(redirect.pathname,'/api/auth/callback');
 assert.equal(redirect.searchParams.get('state'),'state');assert.equal(redirect.searchParams.get('code'),'code');assert.equal(redirect.searchParams.has('next'),false);
 assert.equal(res.headers['Set-Cookie'],undefined);
});
test('Only an explicit Google access_denied is labelled cancellation',async()=>{
 const flow={state:'state',nonce:'nonce',verifier:'verifier',remember:true,exp:Date.now()+60000};
 const headers={cookie:`${FLOW_COOKIE}=${seal(flow,FLOW_COOKIE)}`};
 let res=response();await auth(request({headers,query:{action:'callback',state:'state',error:'access_denied'}}),res);assert.match(res.location,/auth_error=cancelled/);
 res=response();await auth(request({headers,query:{action:'callback',state:'state',error:'server_error'}}),res);assert.match(res.location,/auth_error=failed/);
 res=response();await auth(request({headers,query:{action:'callback',state:'wrong',code:'code'}}),res);assert.match(res.location,/auth_error=flow_expired/);
});
test('Remembered OAuth login remains authenticated in a fresh browser session request',async()=>{
 const originalGet=OAuth2Client.prototype.getToken,originalVerify=OAuth2Client.prototype.verifyIdToken;
 OAuth2Client.prototype.getToken=async()=>({tokens:{id_token:'mock-id',scope:'openid email'}});
 OAuth2Client.prototype.verifyIdToken=async()=>({getPayload:()=>({email:'owner@example.test',email_verified:true,nonce:'nonce'})});
 try {
  for(const remember of [true,false]){
   const flow={state:'state',nonce:'nonce',verifier:'verifier',remember,exp:Date.now()+60000};
   const res=response();await auth(request({query:{action:'callback',state:'state',code:'code'},headers:{cookie:`${FLOW_COOKIE}=${seal(flow,FLOW_COOKIE)}`}}),res);
   const saved=res.headers['Set-Cookie'].find(s=>s.startsWith(SESSION_COOKIE+'='));assert.ok(saved);
   assert.match(saved,/Path=\/; HttpOnly; Secure; SameSite=Lax/);assert.doesNotMatch(saved,/Domain=/);
   if(remember){const age=Number(saved.match(/Max-Age=(\d+)/)[1]);assert.ok(age>=2591998&&age<=2592000);}else assert.doesNotMatch(saved,/Max-Age=/);
   const reopened=response();await auth(request({query:{action:'session'},headers:{cookie:saved.split(';')[0]}}),reopened);
   assert.equal(reopened.code,200);assert.equal(reopened.data.email,'owner@example.test');
   assert.ok(reopened.data.expiresAt>Date.now()+(remember?29*86400_000:7*3600_000));
  }
 } finally {OAuth2Client.prototype.getToken=originalGet;OAuth2Client.prototype.verifyIdToken=originalVerify;}
});
