import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {act,createGame,safeGame,BOARD} from './game.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const publicDir=path.join(root,'public');
const dataDir=path.resolve(process.env.DATA_DIR||path.join(root,'data'));
await fs.mkdir(dataDir,{recursive:true});
const dbFile=path.join(dataDir,'rooms.json');
let rooms={};
try{rooms=JSON.parse(await fs.readFile(dbFile,'utf8'))}catch{}
const streams=new Map(), limits=new Map(), streamSeats=new Map(), offlineTimers=new Map();
const hashToken=t=>createHash('sha256').update(String(t||'')).digest();
const validToken=(player,token)=>{if(!player?.sessionHash||!token)return false;const a=hashToken(token),b=Buffer.from(player.sessionHash,'hex');return a.length===b.length&&timingSafeEqual(a,b)};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
let persistQueue=Promise.resolve();
function persist(){const snapshot=JSON.stringify(rooms),tmp=dbFile+'.tmp';persistQueue=persistQueue.then(async()=>{await fs.writeFile(tmp,snapshot);await fs.rename(tmp,dbFile)});return persistQueue}
function send(res,status,obj){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*'});res.end(JSON.stringify(obj))}
function safe(room){return safeGame(rooms[room])}
function broadcast(code){const game=rooms[code];if(!game)return;for(const res of streams.get(code)||[])res.write(`event: state\ndata: ${JSON.stringify(safeGame(game))}\n\n`)}
function rate(req){const key=req.socket.remoteAddress||'local',now=Date.now(),a=(limits.get(key)||[]).filter(t=>now-t<10000);a.push(now);limits.set(key,a);return a.length<=45}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>20000)throw Error('Request is too large.')}return s?JSON.parse(s):{}}
const server=http.createServer(async(req,res)=>{
  res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','strict-origin-when-cross-origin');res.setHeader('x-frame-options','DENY');res.setHeader('permissions-policy','camera=(), microphone=(), geolocation=()');
  const u=new URL(req.url,'http://localhost');
  if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'});return res.end()}
  if(u.pathname==='/health')return send(res,200,{ok:true,rooms:Object.keys(rooms).length});
  if(u.pathname.startsWith('/api/')&&!rate(req))return send(res,429,{error:'Too many requests. Please wait a moment.'});
  try{
    if(req.method==='GET'&&u.pathname==='/api/rooms')return send(res,200,{rooms:Object.values(rooms).filter(g=>g.visibility==='public'&&g.status==='lobby').map(g=>({code:g.code,name:g.name,host:g.players[0]?.name,count:g.players.length,max:g.maxPlayers,mode:g.mode,status:g.status}))});
    if(req.method==='GET'&&u.pathname==='/api/board')return send(res,200,{board:BOARD});
    if(req.method==='GET'&&u.pathname==='/api/state'){const code=(u.searchParams.get('room')||'').toUpperCase(),g=rooms[code];if(!g)return send(res,404,{error:'Room not found.'});if(g.visibility==='private'&&!g.players.some(p=>validToken(p,u.searchParams.get('token'))))return send(res,403,{error:'Join this private table to view its game.'});return send(res,200,{game:safe(code)})}
    if(req.method==='GET'&&u.pathname==='/api/events'){
      const code=(u.searchParams.get('room')||'').toUpperCase(),g=rooms[code];if(!g)return send(res,404,{error:'Room not found.'});if(g.visibility==='private'&&!g.players.some(p=>validToken(p,u.searchParams.get('token'))))return send(res,403,{error:'Join this private table to view its game.'});
      const pid=u.searchParams.get('playerId'),player=g.players.find(p=>p.id===pid);if(validToken(player,u.searchParams.get('token'))){const key=code+'/'+pid;clearTimeout(offlineTimers.get(key));offlineTimers.delete(key);player.online=true;streamSeats.set(res,{code,pid})}
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','connection':'keep-alive','x-accel-buffering':'no'});res.write(`event: state\ndata: ${JSON.stringify(safe(code))}\n\n`);if(!streams.has(code))streams.set(code,new Set());streams.get(code).add(res);const timer=setInterval(()=>res.write(': ping\n\n'),20000);req.on('close',()=>{clearInterval(timer);streams.get(code)?.delete(res);const seat=streamSeats.get(res);streamSeats.delete(res);if(seat){const key=seat.code+'/'+seat.pid;clearTimeout(offlineTimers.get(key));offlineTimers.set(key,setTimeout(()=>{const stillConnected=[...(streams.get(seat.code)||[])].some(r=>streamSeats.get(r)?.pid===seat.pid);const person=rooms[seat.code]?.players.find(p=>p.id===seat.pid);if(!stillConnected&&person){person.online=false;persist().then(()=>broadcast(seat.code))}offlineTimers.delete(key)},25000).unref())}});return;
    }
    if(req.method==='POST'&&u.pathname==='/api/rooms'){
      const x=await body(req),name=String(x.name||'Neon Table').trim().slice(0,32),pid=String(x.clientId||randomUUID()).slice(0,64),playerName=String(x.playerName||'Player').trim().slice(0,18),token=randomUUID();
      let code;do{code=Array.from({length:5},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*32)]).join('')}while(rooms[code]);
      rooms[code]=createGame(code,{id:pid,name:playerName,character:Number(x.character)||0,color:'#4deeea',sessionHash:hashToken(token).toString('hex')},{...x,name});await persist();broadcast(code);return send(res,201,{game:safe(code),playerId:pid,token});
    }
    const join=u.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/join$/i);
    if(req.method==='POST'&&join){const code=join[1].toUpperCase(),g=rooms[code];if(!g)return send(res,404,{error:'Room not found.'});const x=await body(req),pid=String(x.clientId||randomUUID()).slice(0,64);let player=g.players.find(p=>p.id===pid),token=String(x.token||'');if(player){if(!validToken(player,token))return send(res,403,{error:'This player ID is already in use on another device.'});player.online=true}else{token=randomUUID();act(g,pid,{type:'join',name:x.playerName,character:x.character,password:x.password});player=g.players.find(p=>p.id===pid);player.sessionHash=hashToken(token).toString('hex')}await persist();broadcast(code);return send(res,200,{game:safe(code),playerId:pid,token})}
    const action=u.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/actions$/i);
    if(req.method==='POST'&&action){const code=action[1].toUpperCase(),g=rooms[code];if(!g)return send(res,404,{error:'Room not found.'});const x=await body(req),pid=String(x.playerId||''),player=g.players.find(p=>p.id===pid);if(!validToken(player,x.token))return send(res,403,{error:'Reconnect to this room before taking actions.'});const result=act(g,pid,x.action||{});if(x.action?.type==='leave'&&g.status==='lobby'&&g.players.length===0)delete rooms[code];await persist();broadcast(code);return send(res,200,{game:rooms[code]?safe(code):null,result})}
    if(req.method==='GET'&&u.pathname.startsWith('/api/'))return send(res,404,{error:'Not found.'});
    let file=decodeURIComponent(u.pathname==='/ ' ? '/' : u.pathname);if(file==='/'||file==='/index.html')file='/index.html';const resolved=path.resolve(publicDir,'.'+file);if(!resolved.startsWith(publicDir))return send(res,403,{error:'Forbidden.'});try{const data=await fs.readFile(resolved);res.writeHead(200,{'content-type':mime[path.extname(resolved)]||'application/octet-stream','cache-control':path.extname(resolved)==='.html'?'no-cache':'public, max-age=3600','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"});return res.end(data)}catch{return send(res,404,{error:'Not found.'})}
  }catch(e){return send(res,e.message==='Room not found.'?404:400,{error:e.message||'Something went wrong.'})}
});
const port=Number(process.env.PORT)||3000;server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`Neon Monopoly listening on ${port}`));
process.on('SIGTERM',()=>{server.close(()=>process.exit(0))});
