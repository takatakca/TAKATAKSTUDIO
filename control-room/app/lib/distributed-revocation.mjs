import {canUseScreen,cameraLive} from "./screens.mjs";

/**
 * Each Control Room instance owns a local tunnel registry. PostgreSQL is the
 * shared authority: poll it and close local HTTP/WebSocket tunnels as soon as
 * their session, consent, lock or heartbeat is no longer valid. DB errors are
 * fail-closed. This deliberately avoids LISTEN (the bundled pg client has no
 * asynchronous notification protocol).
 */
async function within(promise,ms=1200){
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("revocation_database_timeout")),ms);})]);}
 finally{clearTimeout(timer);}
}
export async function reconcileDistributedTunnels({db,config,tunnels,now=Date.now,timeoutMs=1200}) {
 let closed=0;
 for(const [screen,entries] of tunnels) {
  for(const entry of [...entries]) {
   let valid=false;
   try {
    const at=now();
    const me={idHash:entry.sessionHash};
    valid=await within(canUseScreen(db,config,me,screen,at),timeoutMs);
    const session=valid?await within(db.one("SELECT expires_at FROM sessions WHERE id_hash=$1",[entry.sessionHash]),timeoutMs):null;
    valid=Boolean(valid&&session&&session.expires_at>at);
    if(valid&&config.cameraRequired) valid=await within(cameraLive(db,entry.sessionHash,config.cameraTimeoutSeconds,at),timeoutMs);
   } catch {
    valid=false;
   }
   if(!valid) {
    try{entry.close();}finally{entries.delete(entry);closed++;}
   }
  }
  if(entries.size===0)tunnels.delete(screen);
 }
 return closed;
}
