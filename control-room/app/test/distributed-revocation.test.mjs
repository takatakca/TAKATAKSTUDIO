import test from "node:test";
import assert from "node:assert/strict";
import {setup} from "./helpers.mjs";
import {ensureScreens} from "../lib/screens.mjs";
import {reconcileDistributedTunnels} from "../lib/distributed-revocation.mjs";
import http from "node:http";
import {prepareAccount,completeSetup} from "../lib/auth.mjs";
import {createServer} from "../server.mjs";

test("two independent instance registries revoke their own active tunnels after PostgreSQL consent withdrawal",async()=>{
 const {db,config:baseConfig}=await setup({CAMERA_REQUIRED:"false"});
 const config={...baseConfig,cameraRequired:false};
 const now=2_000_000_000_000,id="c".repeat(64),screen=1;
 await ensureScreens(db,config.screenCount);
 await db.query("INSERT INTO sessions(id_hash,username,created_at,expires_at) VALUES ($1,'sheroz',$2,$3)",[id,now-1000,now+60000]);
 await db.query("UPDATE locks SET username='sheroz',session_hash=$1,acquired_at=$2,heartbeat_at=$2 WHERE screen=$3",[id,now,screen]);
 await db.query("INSERT INTO recording_consent(session_hash,username,policy_version,camera,screen,updated_at) VALUES ($1,'sheroz','2026-12-07',true,true,$2)",[id,now]);
 let a=0,b=0;
 const instanceA=new Map([[screen,new Set([{sessionHash:id,close:()=>a++}])]]);
 const instanceB=new Map([[screen,new Set([{sessionHash:id,close:()=>b++}])]]);
 try{
  assert.equal(await reconcileDistributedTunnels({db,config,tunnels:instanceA,now:()=>now}),0);
  assert.equal(await reconcileDistributedTunnels({db,config,tunnels:instanceB,now:()=>now}),0);
  await db.query("UPDATE recording_consent SET screen=false,updated_at=$1 WHERE session_hash=$2",[now+1,id]);
  assert.equal(await reconcileDistributedTunnels({db,config,tunnels:instanceA,now:()=>now+1}),1);
  assert.equal(await reconcileDistributedTunnels({db,config,tunnels:instanceB,now:()=>now+1}),1);
  assert.equal(a,1);assert.equal(b,1);
  assert.equal(instanceA.size,0);assert.equal(instanceB.size,0);
 }finally{await db.query("DELETE FROM sessions WHERE id_hash=$1",[id]);}
});

test("distributed tunnel reconciliation fails closed when PostgreSQL is unavailable",async()=>{
 const closeA=()=>{a++;},closeB=()=>{b++;};let a=0,b=0;
 const config={};
 const instanceA=new Map([[1,new Set([{sessionHash:"a",close:closeA}])]]);
 const instanceB=new Map([[1,new Set([{sessionHash:"b",close:closeB}])]]);
 const unavailable={one:async()=>{throw Error("database unavailable");}};
 assert.equal(await reconcileDistributedTunnels({db:unavailable,config,tunnels:instanceA}),1);
 assert.equal(await reconcileDistributedTunnels({db:unavailable,config,tunnels:instanceB}),1);
 assert.equal(a,1);assert.equal(b,1);
});

import http from "node:http";
import {prepareAccount,completeSetup} from "../lib/auth.mjs";
import {createServer} from "../server.mjs";

async function listen(server){await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));return server.address().port;}
async function loginOn(base,codes){
 const headers={"content-type":"application/json",origin:base};
 const one=await fetch(base+"/api/login",{method:"POST",headers,body:JSON.stringify({username:"sheroz",password:"a-long-family-password"})});
 assert.equal(one.status,200);
 const pending=one.headers.get("set-cookie").split(";")[0];
 const two=await fetch(base+"/api/verify",{method:"POST",headers:{...headers,cookie:pending},body:JSON.stringify({code:codes.at(-1)})});
 assert.equal(two.status,200);
 return two.headers.getSetCookie().find(v=>v.startsWith("cr_session=")).split(";")[0];
}

test("two independent Control Room instances close their own HTTP tunnels after shared PostgreSQL consent withdrawal",async()=>{
 const screen=http.createServer((req,res)=>{
  res.writeHead(200,{"content-type":"text/plain"});res.write("stream-start");
  const timer=setInterval(()=>res.write("chunk"),40);res.once("close",()=>clearInterval(timer));
 });
 const screenPort=await listen(screen);
 const ctx=await setup({CAMERA_REQUIRED:"false",SCREEN_URL_TEMPLATE:"http://127.0.0.1:"+screenPort});
 const appA=await createServer({config:ctx.config,db:ctx.db,sms:ctx.sms});
 const appB=await createServer({config:ctx.config,db:ctx.db,sms:ctx.sms});
 const portA=await listen(appA),portB=await listen(appB),baseA="http://127.0.0.1:"+portA,baseB="http://127.0.0.1:"+portB;
 try{
  const token=await prepareAccount(ctx.db,{username:"sheroz",email:"sheroz@two-instance.test",phone:"+15145550100"});
  await completeSetup(ctx.db,{token,password:"a-long-family-password"});
  const cookie=await loginOn(baseA,ctx.codes);
  const headers={cookie,origin:baseA,"content-type":"application/json"};
  assert.equal((await fetch(baseA+"/api/consent",{method:"POST",headers,body:JSON.stringify({camera:true,screen:true,version:"2026-12-07"})})).status,200);
  assert.equal((await fetch(baseA+"/api/screens/1/take",{method:"POST",headers,body:"{}"})).status,200);
  const streamA=await fetch(baseA+"/s01/active-a",{headers:{cookie}});
  const streamB=await fetch(baseB+"/s01/active-b",{headers:{cookie}});
  assert.equal(streamA.status,200);assert.equal(streamB.status,200);
  const readerA=streamA.body.getReader(),readerB=streamB.body.getReader();
  await readerA.read();await readerB.read();
  assert.equal((await fetch(baseA+"/api/consent",{method:"POST",headers,body:JSON.stringify({camera:true,screen:false,version:"2026-12-07"})})).status,200);
  const closed=await Promise.race([readerB.read().then(()=>true,()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),2500))]);
  assert.equal(closed,true,"second instance must close its existing HTTP tunnel after observing PostgreSQL revocation");
  await readerA.cancel().catch(()=>{});await readerB.cancel().catch(()=>{});
 }finally{
  await Promise.all([new Promise(resolve=>appA.close(resolve)),new Promise(resolve=>appB.close(resolve)),new Promise(resolve=>screen.close(resolve))]);
 }
});

async function listen(server){await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));return server.address().port;}
test("two live Control Room instances revoke their separate HTTP tunnels on shared PostgreSQL consent withdrawal",async()=>{
 const screen=http.createServer((req,res)=>{res.writeHead(200,{"content-type":"text/plain"});res.write("started");const timer=setInterval(()=>res.write("chunk"),40);res.once("close",()=>clearInterval(timer));});
 const screenPort=await listen(screen);
 const ctx=await setup({CAMERA_REQUIRED:"false",SCREEN_URL_TEMPLATE:"http://127.0.0.1:"+screenPort});
 const a=await createServer({config:ctx.config,db:ctx.db,sms:ctx.sms}),b=await createServer({config:ctx.config,db:ctx.db,sms:ctx.sms});
 const pa=await listen(a),pb=await listen(b),baseA="http://127.0.0.1:"+pa,baseB="http://127.0.0.1:"+pb;
 try{
  const token=await prepareAccount(ctx.db,{username:"sheroz",email:"two-instances@example.test",phone:"+15145550100"});
  await completeSetup(ctx.db,{token,password:"a-long-family-password"});
  const headers={"content-type":"application/json",origin:baseA};
  const first=await fetch(baseA+"/api/login",{method:"POST",headers,body:JSON.stringify({username:"sheroz",password:"a-long-family-password"})});
  assert.equal(first.status,200);
  const pending=first.headers.get("set-cookie").split(";")[0];
  const verified=await fetch(baseA+"/api/verify",{method:"POST",headers:{...headers,cookie:pending},body:JSON.stringify({code:ctx.codes.at(-1)})});
  assert.equal(verified.status,200);
  const cookie=verified.headers.getSetCookie().find(x=>x.startsWith("cr_session=")).split(";")[0];
  const auth={cookie,origin:baseA,"content-type":"application/json"};
  assert.equal((await fetch(baseA+"/api/consent",{method:"POST",headers:auth,body:JSON.stringify({camera:true,screen:true,version:"2026-12-07"})})).status,200);
  assert.equal((await fetch(baseA+"/api/screens/1/take",{method:"POST",headers:auth,body:"{}"})).status,200);
  const ra=await fetch(baseA+"/s01/instance-a",{headers:{cookie}}),rb=await fetch(baseB+"/s01/instance-b",{headers:{cookie}});
  assert.equal(ra.status,200);assert.equal(rb.status,200);
  const readerA=ra.body.getReader(),readerB=rb.body.getReader();await readerA.read();await readerB.read();
  const remoteClosed=(async()=>{try{while(true){if((await readerB.read()).done)return true;}}catch{return true;}})();
  assert.equal((await fetch(baseA+"/api/consent",{method:"POST",headers:auth,body:JSON.stringify({camera:true,screen:false,version:"2026-12-07"})})).status,200);
  assert.equal(await Promise.race([remoteClosed,new Promise(resolve=>setTimeout(()=>resolve(false),2500))]),true);
  await readerA.cancel().catch(()=>{});
 }finally{
  await Promise.all([new Promise(resolve=>a.close(resolve)),new Promise(resolve=>b.close(resolve)),new Promise(resolve=>screen.close(resolve))]);
 }
});
