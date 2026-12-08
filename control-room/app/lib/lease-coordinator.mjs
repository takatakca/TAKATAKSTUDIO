import {randomBytes,createHash} from "node:crypto";
import {publishLease,revokeLease} from "./lease-store.mjs";
import {cameraLive} from "./screens.mjs";
import {mkdirSync,writeFileSync,renameSync,readFileSync,rmSync} from "node:fs";
import {join} from "node:path";
const nonce=()=>randomBytes(32).toString("hex");
const bootPath=(dir,screen)=>{if(!Number.isInteger(screen)||screen<1)throw Error("invalid screen");return join(dir,"control",`screen-${screen}.boot`);};
export function newBootIdentity(dir,screen){
 const target=bootPath(dir,screen),value=nonce(),temp=target+"."+nonce()+".tmp";
 mkdirSync(join(dir,"control"),{recursive:true});
 try{writeFileSync(temp,value,{flag:"wx",mode:0o600});renameSync(temp,target);}finally{rmSync(temp,{force:true});}
 return value;
}
export async function refreshRecordingLease(db,config,screen,clock){
 try{return await db.tx(async c=>{
  await c.query("SELECT pg_advisory_xact_lock(7401202614)");
  const now=typeof clock==="function"?clock():clock??Date.now();
  const row=await c.one("SELECT l.session_hash,l.acquired_at,l.heartbeat_at,l.admin_locked,s.expires_at,r.camera,r.screen AS consent_screen FROM locks l JOIN sessions s ON s.id_hash=l.session_hash JOIN recording_consent r ON r.session_hash=l.session_hash AND r.policy_version='2026-12-07' WHERE l.screen=$1",[screen]);
  let bootNonce;
  try{bootNonce=readFileSync(bootPath(config.recordingsDir,screen),"utf8");}catch{}
  const authorized=Boolean(row&&!row.admin_locked&&row.consent_screen===true&&row.expires_at>now&&row.heartbeat_at<=now&&now-row.heartbeat_at<=config.lockTimeoutSeconds*1000&&(!config.cameraRequired||(row.camera===true&&await cameraLive(c,row.session_hash,config.cameraTimeoutSeconds,now))));
  if(!authorized||!bootNonce){revokeLease(config.recordingsDir,screen);return null;}
  const generation=createHash("sha256").update(JSON.stringify([row.session_hash,row.acquired_at,bootNonce])).digest("hex");
  return publishLease(config.recordingsDir,{screen,bootNonce,generation,now,authorized:true});
 });}catch(error){revokeLease(config.recordingsDir,screen);throw error;}
}
// Deliberately no scheduler or recorder activation.
