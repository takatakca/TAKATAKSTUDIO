import {mkdirSync,writeFileSync,renameSync,rmSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {validRecordingLease,LEASE_MAX_MS} from "./recording-lease.mjs";
const nonce=()=>randomBytes(32).toString("hex");
function pathFor(dir,screen){
 if(!Number.isInteger(screen)||screen<1) throw new Error("invalid screen");
 return join(dir,"control",`screen-${screen}.lease.json`);
}
export function revokeLease(dir,screen){rmSync(pathFor(dir,screen),{force:true});}
export function readLease(dir,context){
 try {const lease=JSON.parse(readFileSync(pathFor(dir,context.screen),"utf8"));return validRecordingLease(lease,context)?lease:null;} catch{return null;}
}
// Caller must supply a committed, currently authorized snapshot under the global lock.
// This primitive is intentionally not scheduled or connected to the recorder.
export function publishLease(dir,{screen,bootNonce,generation,now,authorized}){
 if(authorized!==true){revokeLease(dir,screen);return null;}
 const lease={version:1,screen,bootNonce,generation,issuedAt:now,expiresAt:now+LEASE_MAX_MS};
 if(!validRecordingLease(lease,{screen,bootNonce,now})){revokeLease(dir,screen);return null;}
 const target=pathFor(dir,screen),temp=target+"."+nonce()+".tmp";
 mkdirSync(join(dir,"control"),{recursive:true});
 try {writeFileSync(temp,JSON.stringify(lease),{flag:"wx",mode:0o600});renameSync(temp,target);}
 catch(error){revokeLease(dir,screen);throw error;}
 finally{rmSync(temp,{force:true});}
 return lease;
}
export function watchLease({read,stop,generation,intervalMs=100}){
 let ended=false;
 const check=()=>{if(ended)return;let lease;try{lease=read();}catch{}if(!lease||lease.generation!==generation){ended=true;clearInterval(timer);stop();}};
 const timer=setInterval(check,intervalMs);
 check();
 return ()=>{ended=true;clearInterval(timer);};
}
