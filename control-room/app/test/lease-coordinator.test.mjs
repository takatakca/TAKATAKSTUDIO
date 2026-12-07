import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {newBootIdentity,refreshRecordingLease} from "../lib/lease-coordinator.mjs";
import {readLease} from "../lib/lease-store.mjs";
test("lease coordinator rejects revoked consent and rotates boot identity",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"lease-coordinator-"));
 try{
 const config={recordingsDir:dir,lockTimeoutSeconds:60,cameraRequired:false};
 const row={session_hash:"session",acquired_at:900,heartbeat_at:950,expires_at:9000,admin_locked:0,consent_screen:true};
 const db={tx:fn=>fn({query:async()=>{},one:async()=>row})};
 const first=newBootIdentity(dir,1);
 const lease=await refreshRecordingLease(db,config,1,1000);
 assert.ok(lease);assert.equal(lease.bootNonce,first);
 const second=newBootIdentity(dir,1);assert.notEqual(first,second);
 assert.equal(readLease(dir,{screen:1,bootNonce:second,now:1000}),null);
 assert.notEqual((await refreshRecordingLease(db,config,1,1000)).generation,lease.generation);
 row.consent_screen=false;
 assert.equal(await refreshRecordingLease(db,config,1,1000),null);
 assert.equal(readLease(dir,{screen:1,bootNonce:second,now:1000}),null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("database failure removes an existing lease and propagates the error",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"lease-outage-"));
 try{
 const config={recordingsDir:dir,lockTimeoutSeconds:60,cameraRequired:false};
 const row={session_hash:"session",acquired_at:900,heartbeat_at:950,expires_at:9000,admin_locked:0,consent_screen:true};
 const db={tx:fn=>fn({query:async()=>{},one:async()=>row})};
 const bootNonce=newBootIdentity(dir,1);
 assert.ok(await refreshRecordingLease(db,config,1,1000));
 await assert.rejects(refreshRecordingLease({tx:async()=>{throw Error("database unavailable");}},config,1,1001),/database unavailable/);
 assert.equal(readLease(dir,{screen:1,bootNonce,now:1001}),null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
