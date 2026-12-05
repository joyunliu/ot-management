/* Development only: in-memory fictional data, real bridge/session/command code.
 * Never deploy this server as the production API or connect it to real records. */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{harness}=require('../tests/support.cjs'),C=require('../shared/clinical.js'),crypto=require('node:crypto');
const inlineScripts=['shared/domain.js','shared/clinical.js','phase2.js'];
const allowed=new Set(['index.html','phase2.js','phase2.css','ui.css','shared/domain.js','shared/clinical.js']);
function createPreview({port=3000,host='0.0.0.0',origin,showTestCode=true}={}){
 const h=harness();h.enableClinical();
 h.tables.個案[1]=['c1','測試小安','2021-12-05','female','','','','',0,'active','#7BAF8E','虛構個案，僅供功能測試','',''];
 h.tables.個案.push(['c2','測試小樂','2022-04-10','male','','','','',0,'active','#9B8EC4','虛構個案','','']);
 h.tables.個案.push(['c3','測試小晴','2023-08-17','female','','','','',0,'active','#E8A87C','虛構個案','','']);
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const later=new Date(today+'T00:00:00Z');later.setUTCDate(later.getUTCDate()+7);const next=later.toISOString().slice(0,10);
 for(const [id,caseId,date,time]of [['p1','c1',today,'09:00'],['p2','c2',today,'10:00'],['p3','c1',next,'09:00'],['p4','c2',next,'10:00']])h.tables.預約.push([id,caseId,date,time,50,2000,'','upcoming','individual',1,'day','once','']);
 let s=h.c.clinicalRead(),n=0;const ctx={...h.c.clinicalContext(),uid:()=>crypto.randomUUID()};
 for(const d of [{title:'三色骰子積木挑戰',description:'擲骰後記住顏色順序，依序取出積木。',materials:'彩色骰子\n彩色積木',tagIds:['ability-0-2','ability-2-0'],caseIds:['c1'],appointmentId:'p1'},{title:'情緒情境接龍',description:'觀察情境卡，輪流描述感受與求助方式。',materials:'情緒情境卡',tagIds:['ability-6-0','ability-5-0'],caseIds:['c2'],appointmentId:'p2'},{title:'動物迷宮探險',description:'找出路線，再分段完成。',materials:'動物迷宮學習單\n色筆',tagIds:['ability-0-6','ability-4-0']}])s=C.apply(s,{op:'activity',data:d,requestId:crypto.randomUUID()},ctx);
 s=C.apply(s,{op:'directions',data:{caseId:'c1',tagIds:['ability-0-2','ability-2-0']},requestId:crypto.randomUUID()},ctx);h.c.clinicalCommit(h.c.clinicalRead(),s);
 h.tables.目標.push(['g1','c1','原有分類','能依序記憶並完成三步驟指令。','',25,'active']);
 const secret='test-only-secret';process.env.OT_BACKEND_URL='https://isolated-backend.invalid';process.env.OT_BACKEND_SECRET=secret;process.env.OT_APP_ORIGIN=origin||`http://localhost:${port}`;
 const savedFetch=global.fetch;global.fetch=async(url,options)=>{if(url!=='https://isolated-backend.invalid')return savedFetch(url,options);return {ok:true,json:async()=>h.post(JSON.parse(options.body))};};
 let handler;const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  try{
   const requestPath=new URL(req.url,'http://localhost').pathname;
   if(requestPath==='/__test/login'&&showTestCode){
    if(req.method!=='POST'){res.writeHead(405).end();return;}
    const {checkOrigin,token,hash,cookie}=await import('../lib/backend.js');
    try{checkOrigin(req);}catch(e){res.writeHead(e.status||403,{'Content-Type':'application/json'}).end(JSON.stringify({error:e.message}));return;}
    const session=token();h.data.set('session:'+hash(session),JSON.stringify({email:'tester@example.invalid',created:Date.now(),id:crypto.randomUUID()}));cookie(res,session);res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true}));return;
   }
   if(requestPath==='/__test/code'&&showTestCode){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({code:h.mails.at(-1)?.body.match(/\d{6}/)?.[0]||''}));return;}
   if(requestPath==='/api/bridge'){
    let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2000000){res.writeHead(413).end();return;}}
    req.body=JSON.parse(raw||'{}');res.status=n=>(res.statusCode=n,res);res.json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};handler??=(await import('../api/bridge.js')).default;await handler(req,res);return;
   }
   const file=requestPath==='/'?'index.html':requestPath.slice(1);if(!allowed.has(file)){res.writeHead(404).end();return;}
   let content=fs.readFileSync(path.join(__dirname,'..',file));res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
   if(file==='index.html'&&showTestCode){
    content=content.toString().replace('<body>','<body><div style="padding:8px;background:#FBF0D3;text-align:center;font-size:12px">第二階段隔離測試｜僅含虛構資料｜重新啟動會重設</div>');
    // A complete HTML response avoids independently cached/authenticated script requests.
    inlineScripts.forEach(file=>{content=content.replace('<script src="'+file+'"></script>',()=>'<script>'+fs.readFileSync(path.join(__dirname,'..',file),'utf8')+'</script>');});
    content=content.replace(/<\/body>\s*<\/html>\s*$/,()=>'<script>'+fs.readFileSync(path.join(__dirname,'preview-login.js'),'utf8')+'</script></body></html>');
   }
   res.end(content);
  }catch(e){res.statusCode=500;res.end('隔離測試服務發生錯誤');}
 });
 return {server,h,listen:()=>new Promise(resolve=>server.listen(port,host,resolve)),close:()=>new Promise(resolve=>server.close(()=>{global.fetch=savedFetch;resolve();}))};
}
module.exports={createPreview};
if(require.main===module){const app=createPreview({origin:process.env.PREVIEW_ORIGIN});app.listen().then(()=>process.stdout.write('Isolated fictional-data preview listening on port 3000\n'));}
