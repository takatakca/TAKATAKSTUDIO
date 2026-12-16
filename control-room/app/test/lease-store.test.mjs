import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {publishLease,readLease,watchLease} from "../lib/lease-store.mjs";
test("lease renewal requires authorization and leaves no temporary file",()=>{
 const dir=mkdtempSync(join(tmpdir(),"lease-"));
 try{
 const context={screen:1,bootNonce:"a".repeat(64),now:1000};
 const input={...context,generation:"b".repeat(64),authorized:true};
 assert.ok(publishLease(dir,input));
 assert.ok(readLease(dir,context));
 assert.ok(publishLease(dir,{...input,now:2000}));
 assert.deepEqual(readdirSync(join(dir,"control")),["screen-1.lease.json"]);
 assert.equal(readLease(dir,{...context,now:7000}),null);
 assert.equal(publishLease(dir,{...input,authorized:false}),null);
 assert.equal(readLease(dir,context),null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("watchdog stops on generation change",async()=>{
 let current={generation:"old"},cancel;
 try{
 await new Promise((resolve,reject)=>{
 const timeout=setTimeout(()=>reject(new Error("watchdog did not stop")),1000);
 cancel=watchLease({read:()=>current,generation:"old",intervalMs:10,stop:()=>{clearTimeout(timeout);resolve();}});
 current={generation:"new"};
 });
 }finally{cancel?.();}
});
