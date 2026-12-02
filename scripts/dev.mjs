import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import auth from '../api/auth/[action].js';
import sheets from '../api/sheets.js';
import calendar from '../api/calendar.js';
import soap from '../api/generate-soap.js';

// Demo mode uses invented data and never loads credentials or contacts Google.
const demo=process.argv.includes('--demo');
const port=Number(process.env.PORT||3000);
const demoDB={cases:[{id:'demo-a',name:'示範個案甲',dob:'2021-01-01',status:'active',diagnosis:'示範資料',color:'#79a899'},{id:'demo-b',name:'示範個案乙',dob:'2022-01-01',status:'active',diagnosis:'示範資料',color:'#dca88a'},{id:'demo-c',name:'示範未排課',dob:'2020-01-01',status:'pause',diagnosis:'示範資料',color:'#929fb4'}],appts:[],notes:[],goals:[],assessments:[],milestones:[],initialAssessments:[],settings:{googleCalendarId:'demo-calendar'}};
const events=[{id:'demo-event-1',summary:'示範個案甲',status:'confirmed',start:{dateTime:'2026-12-03T16:00:00+08:00'},end:{dateTime:'2026-12-03T16:50:00+08:00'}},{id:'demo-event-2',summary:'尚未配對的示範事件',status:'confirmed',start:{dateTime:'2026-12-04T17:00:00+08:00'},end:{dateTime:'2026-12-04T17:50:00+08:00'}}];
createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,`http://localhost:${port}`);
  const route=url.pathname;
  const respond=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  if(demo&&route.startsWith('/api/')){
    if(route==='/api/calendar')return respond(200,{items:url.searchParams.get('action')==='events'?events:[{id:'demo-calendar',summary:'行政排程（虛構示範）'}]});
    return respond(503,{error:'這是虛構資料的唯讀展示，不會儲存資料。'});
  }
  if(route.startsWith('/api/')){
    req.query=Object.fromEntries(url.searchParams);
    const action=route.match(/^\/api\/auth\/([^/]+)$/)?.[1];
    if(action)req.query.action=action;
    let body='';for await(const chunk of req){body+=chunk;if(body.length>1_000_000)return respond(413,{error:'Request too large'});}
    if(body)req.body=JSON.parse(body);
    res.status=n=>{res.statusCode=n;return res;};
    res.json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
    res.redirect=(n,target)=>{res.statusCode=n;res.setHeader('Location',target);res.end();};
    const handler=action?auth:route==='/api/sheets'?sheets:route==='/api/calendar'?calendar:route==='/api/generate-soap'?soap:null;
    if(!handler)return respond(404,{error:'Not found'});
    return await handler(req,res);
  }
  if(route!=='/'&&!/^\/assets\/[a-z-]+\.js$/.test(route))return respond(404,{error:'Not found'});
  let content=await readFile(resolve(route==='/'?'index.html':'.'+route),'utf8');
  if(demo&&route==='/'){
    content=content.replace('initializeAuth();',`window.addEventListener('load',()=>{authSession={email:'demo@example.invalid',calendarConnected:true,expiresAt:Date.now()+86400000};DB=${JSON.stringify(demoDB)};const dates=OTWorkflows.week();DB.appts=[{id:'demo-appt-a',caseId:'demo-a',date:dates[0],time:'16:00',duration:50,type:'individual',groupSize:1,fee:1200,status:'upcoming'},{id:'demo-appt-b',caseId:'demo-b',date:dates[2],time:'17:00',duration:50,type:'individual',groupSize:1,fee:1200,status:'upcoming'}];document.getElementById('pwd-screen').style.display='none';document.getElementById('app').style.display='flex';document.querySelector('#topbar h1').textContent='虛構資料展示 · 不會儲存';nav('cases');});`);
  }
  res.writeHead(200,{'Content-Type':route==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(content);
 }catch{res.writeHead(500);res.end('Local server error');}
}).listen(port,'0.0.0.0',()=>console.log(`Local ${demo?'fictional demo':'app'} listening on ${port}`));
