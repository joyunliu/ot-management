import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('async function initializeAuth(){');
const end=html.indexOf('async function boot(){',start);
const source=html.slice(start,end);
function page(url,reply,error){
 const location=new URL(url),calls={login:[],redirect:[],boot:0,sync:0,toasts:[],history:[]},elements={};
 location.replace=target=>calls.redirect.push(target);
 const context=vm.createContext({
  URL,URLSearchParams,location,authSession:null,
  history:{replaceState:(_state,_title,path)=>calls.history.push(path)},
  document:{getElementById:id=>elements[id]||=( {style:{}} )},
  showLogin:message=>calls.login.push(message),
  apiJSON:async()=>{if(error)throw error;return reply;},
  boot:async()=>{calls.boot++;},maybeAutoCalendarSync:async()=>{calls.sync++;},nav:()=>{},
  toast:message=>calls.toasts.push(message)
 });
 vm.runInContext(source,context);
 return {context,calls};
}
test('Valid persistent session opens the app without another account selection',async()=>{
 const {context,calls}=page('https://example.test/',{email:'owner@example.test',expiresAt:Date.now()+3600000});
 await context.initializeAuth();assert.equal(calls.boot,1);assert.deepEqual(calls.login,[]);assert.deepEqual(calls.redirect,[]);
});
test('Opening an immutable deployment navigates the top-level page to APP_URL before login',async()=>{
 const {context,calls}=page('https://deployment-hash.vercel.app/?utm_source=example',{canonicalOrigin:'https://example.test'});
 await context.initializeAuth();assert.deepEqual(calls.redirect,['https://example.test/']);assert.equal(calls.boot,0);assert.deepEqual(calls.login,[]);
});
test('Canonical navigation preserves only relevant OAuth feedback',async()=>{
 const {context,calls}=page('https://deployment-hash.vercel.app/?calendar_connected=1&next=https://evil.example',{canonicalOrigin:'https://example.test'});
 await context.initializeAuth();assert.deepEqual(calls.redirect,['https://example.test/?calendar_connected=1']);
});
test('A stale OAuth error URL never forces an already valid session to log in again',async()=>{
 const {context,calls}=page('https://example.test/?auth_error=cancelled',{email:'owner@example.test'});
 await context.initializeAuth();assert.equal(calls.boot,1);assert.deepEqual(calls.login,[]);assert.equal(calls.history.length,1);assert.equal(calls.toasts.length,1);
});
test('Missing flow cookies are explained as expired verification rather than user cancellation',async()=>{
 const {context,calls}=page('https://example.test/?auth_error=flow_expired',null,new Error('請先登入'));
 await context.initializeAuth();assert.equal(calls.boot,0);assert.match(calls.login[0],/驗證已失效/);assert.doesNotMatch(calls.login[0],/取消/);
});
