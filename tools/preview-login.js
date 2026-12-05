/* Injected only by the isolated, fictional-data development server. */
(function(){
 const email=document.getElementById('login-email');
 email.value='tester@example.invalid';email.readOnly=true;
 const send=document.getElementById('send-code');
 const status=document.createElement('div');status.id='test-login-status';status.setAttribute('role','status');status.style.cssText='font-size:13px;line-height:1.6;margin:10px 0;color:#546E7A';
 const enter=document.createElement('button');enter.id='test-enter';enter.type='button';enter.className='btn btn-sage btn-full';enter.textContent='直接進入測試（虛構資料）';
 document.querySelector('#pwd-screen .btn')?.insertAdjacentElement('beforebegin',enter);enter.insertAdjacentElement('afterend',status);
 const fill=document.createElement('button');fill.id='test-fill-code';fill.type='button';fill.className='btn btn-border btn-full';fill.textContent='填入測試驗證碼（免收信）';send.insertAdjacentElement('afterend',fill);
 function fail(message){status.textContent=message;status.style.color='#B34242';}
 window.addEventListener('error',()=>fail('測試程式未完整載入，請重新整理；若仍無法進入，請回報此訊息。'));
 window.addEventListener('unhandledrejection',event=>fail(event.reason?.message||'測試請求失敗，請重試。'));
 enter.addEventListener('click',async()=>{
  if(enter.disabled)return;enter.disabled=true;status.style.color='#546E7A';status.textContent='正在進入虛構資料測試…';
  try{
   if(typeof boot!=='function'||typeof p2SetData!=='function'||!window.OT)throw Error('測試程式未完整載入，請重新整理。');
   const response=await fetch('/__test/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
   const data=await response.json();if(!response.ok)throw Error(data.error||'無法建立測試登入');
   await api('session');document.getElementById('pwd-screen').style.display='none';document.getElementById('loading').style.display='flex';await boot();
   if(document.getElementById('app').style.display==='none'){showLogin();throw Error('測試資料尚未載入，請重試。');}
   status.textContent='';
  }catch(error){fail(error.name==='TimeoutError'?'連線逾時，請重新整理後重試。':error.message);}
  finally{enter.disabled=false;}
 });
 fill.addEventListener('click',async()=>{try{const response=await fetch('/__test/code',{credentials:'same-origin',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('無法取得測試碼');const data=await response.json();document.getElementById('login-code').value=data.code;status.textContent=data.code?'已填入測試碼，請按登入。':'請先按寄送驗證碼，或直接按上方「直接進入測試」。';}catch(error){fail(error.message);}});
 status.textContent='僅含虛構資料，按上方按鈕即可進入，免輸入 Email 或收信。';
})();
