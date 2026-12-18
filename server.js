const http=require('http'),fs=require('fs'),path=require('path'),webpush=require('web-push');
const PORT=process.env.PORT||3000,DB=process.env.DB_FILE||path.join(__dirname,'data.json'),PIN=process.env.APP_PIN||'';
const PUB=path.join(__dirname,'public');
let db={state:null,subs:[],vapid:null,sent:{}};
try{db={...db,...JSON.parse(fs.readFileSync(DB,'utf8'))}}catch{}
if(process.env.VAPID_PUBLIC&&process.env.VAPID_PRIVATE)db.vapid={publicKey:process.env.VAPID_PUBLIC,privateKey:process.env.VAPID_PRIVATE};
if(!db.vapid)db.vapid=webpush.generateVAPIDKeys();
webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:cambia-este-correo@example.com',db.vapid.publicKey,db.vapid.privateKey);
const save=()=>{try{fs.writeFileSync(DB,JSON.stringify(db))}catch(e){console.error('No se pudo guardar',e.message)}};save();
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json','.json':'application/json','.svg':'image/svg+xml'};
const body=req=>new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>8e6)req.destroy()});req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch{r({})}})});
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
const ahora=tz=>{const f=(o)=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,...o}).format(new Date());
 return{hm:f({hour:'2-digit',minute:'2-digit',hour12:false}).replace(/^24/,'00'),dia:new Date().toLocaleDateString('sv',{timeZone:tz}),mes:new Date().toLocaleDateString('sv',{timeZone:tz}).slice(0,7)}};
const pend=mes=>((db.state&&db.state.obj)||[]).reduce((n,o)=>n+(o.tareas||[]).filter(t=>t.mes===mes&&!t.hecha).length,0);
async function notify(sub,mes){
 const n=pend(mes),p=JSON.stringify({title:'Objetivos SMART',body:n?`Tienes ${n} tarea(s) pendiente(s) este mes. ¡Vamos por ellas!`:'¡Todo al día este mes! 🎉'});
 try{await webpush.sendNotification(sub,p)}catch(e){if(e.statusCode===404||e.statusCode===410){db.subs=db.subs.filter(s=>s.sub.endpoint!==sub.endpoint);save()}else console.error('push',e.statusCode||e.message)}}
setInterval(()=>{for(const s of db.subs){try{const t=ahora(s.tz||'UTC'),k=t.dia+s.sub.endpoint;if(t.hm===s.hora&&!db.sent[k]){db.sent[k]=1;notify(s.sub,t.mes)}}catch(e){console.error(e.message)}}
 const hoy=new Date().toISOString().slice(0,10);for(const k of Object.keys(db.sent))if(k.slice(0,10)<hoy&&Math.abs(new Date(k.slice(0,10))-new Date(hoy))>2*864e5)delete db.sent[k];save()},30000);
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname.startsWith('/api/')){
  if(u.pathname==='/api/vapid')return send(res,200,{key:db.vapid.publicKey});
  if(PIN&&req.headers['x-pin']!==PIN)return send(res,401,{error:'pin'});
  if(u.pathname==='/api/state'&&req.method==='GET')return send(res,200,{state:db.state});
  if(u.pathname==='/api/state'&&req.method==='PUT'){const s=await body(req);if(!s||!Array.isArray(s.obj))return send(res,400,{error:'estado inválido'});db.state=s;save();return send(res,200,{ok:true})}
  if(u.pathname==='/api/subscribe'&&req.method==='POST'){const b=await body(req);if(!b.sub||!b.sub.endpoint)return send(res,400,{error:'sub'});
   db.subs=db.subs.filter(s=>s.sub.endpoint!==b.sub.endpoint);db.subs.push({sub:b.sub,tz:b.tz||'UTC',hora:b.hora||'09:00'});save();return send(res,200,{ok:true})}
  if(u.pathname==='/api/test'&&req.method==='POST'){for(const s of db.subs)await notify(s.sub,ahora(s.tz||'UTC').mes);return send(res,200,{enviados:db.subs.length})}
  return send(res,404,{error:'no existe'});
 }
 let f=path.normalize(path.join(PUB,u.pathname==='/'?'index.html':u.pathname));
 if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('No encontrado')}
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':f.endsWith('sw.js')?'no-cache':'public, max-age=300'});fs.createReadStream(f).pipe(res);
}).listen(PORT,()=>console.log('App SMART en http://localhost:'+PORT));
