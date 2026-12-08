import test from "node:test";
import assert from "node:assert/strict";
import {setup} from "./helpers.mjs";
import {ensureScreens} from "../lib/screens.mjs";
import {reconcileDistributedTunnels} from "../lib/distributed-revocation.mjs";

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
