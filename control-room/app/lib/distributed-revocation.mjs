import {canUseScreen,cameraLive} from "./screens.mjs";

/**
 * Each Control Room instance owns a local tunnel registry. PostgreSQL is the
 * shared authority: poll it and close local HTTP/WebSocket tunnels as soon as
 * their session, consent, lock or heartbeat is no longer valid. DB errors are
 * fail-closed. This deliberately avoids LISTEN (the bundled pg client has no
 * asynchronous notification protocol).
 */
export async function reconcileDistributedTunnels({db,config,tunnels,now=Date.now}) {
 let closed=0;
 for(const [screen,entries] of tunnels) {
  for(const entry of [...entries]) {
   let valid=false;
   try {
    const at=now();
    const me={idHash:entry.sessionHash};
    valid=await canUseScreen(db,config,me,screen,at);
    const session=valid?await db.one("SELECT expires_at FROM sessions WHERE id_hash=$1",[entry.sessionHash]):null;
    valid=Boolean(valid&&session&&session.expires_at>at);
    if(valid&&config.cameraRequired) valid=await cameraLive(db,entry.sessionHash,config.cameraTimeoutSeconds,at);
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
