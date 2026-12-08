import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import net from "node:net";
import test from "node:test";

import { completeSetup, prepareAccount } from "../lib/auth.mjs";
import { createServer } from "../server.mjs";
import { setup } from "./helpers.mjs";

const PASSWORD = "a-long-family-password";

/** A fake screen: records requests, answers HTTP, and accepts a WebSocket that echoes. */
function fakeScreen() {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers });
    if (req.url === "/s01/slow-stream") {
      res.writeHead(200, {"content-type":"text/plain"});
      res.write("started");
      const timer = setInterval(()=>res.write("chunk"),50);
      res.once("close",()=>clearInterval(timer));
      return;
    }
    res.writeHead(200, { "content-type": "text/plain", "www-authenticate": 'Basic realm="x"' });
    res.end(`screen ok ${req.url}`);
  });
  server.on("upgrade", (req, socket) => {
    seen.push({ url: req.url, headers: req.headers, upgrade: true });
    const accept = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on("data", (d) => socket.write(d));
  });
  return { server, seen };
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

async function start() {
  const screen = fakeScreen();
  const screenPort = await listen(screen.server);
  const ctx = await setup({ SCREEN_URL_TEMPLATE: `http://127.0.0.1:${screenPort}` });
  const app = await createServer({ config: ctx.config, db: ctx.db, sms: ctx.sms });
  const port = await listen(app);
  const base = `http://127.0.0.1:${port}`;
  for (const [username, phone] of [["sheroz", "+15145550100"], ["takatak", "+15145550101"]]) {
    const token = await prepareAccount(ctx.db, { username, email: `${username}@example.test`, phone });
    await completeSetup(ctx.db, { token, password: PASSWORD });
  }
  return { ...ctx, app, screen, base, port, close: () => { app.close(); screen.server.close(); } };
}

async function login(t, username = "sheroz") {
  const headers = { "content-type": "application/json", origin: t.base };
  const r1 = await fetch(`${t.base}/api/login`, { method: "POST", headers, body: JSON.stringify({ username, password: PASSWORD }) });
  assert.equal(r1.status, 200);
  assert.match((await r1.json()).phone, /010[01]$/);
  const pending = r1.headers.get("set-cookie").split(";")[0];
  assert.match(r1.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  const r2 = await fetch(`${t.base}/api/verify`, { method: "POST", headers: { ...headers, cookie: pending }, body: JSON.stringify({ code: t.codes.at(-1) }) });
  assert.equal(r2.status, 200);
  const session = r2.headers.getSetCookie().find((c) => c.startsWith("cr_session=")).split(";")[0];
  return { cookie: session, origin: t.base, "content-type": "application/json" };
}

test("pages need a session; POSTs need the same origin", async () => {
  const t = await start();
  try {
    const home = await fetch(`${t.base}/`, { redirect: "manual" });
    assert.equal(home.status, 302);
    assert.equal(home.headers.get("location"), "/login");
    const login = await fetch(`${t.base}/login`);
    assert.match(login.headers.get("content-security-policy"), /script-src 'self'/);
    const noOrigin = await fetch(`${t.base}/api/login`, { method: "POST", body: "{}" });
    assert.equal(noOrigin.status, 403);
    const evil = await fetch(`${t.base}/api/login`, { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" });
    assert.equal(evil.status, 403);
    const me = await fetch(`${t.base}/api/me`);
    assert.equal(me.status, 401);
  } finally {
    t.close();
  }
});

test("a screen is reachable only by its holder; the screen password never reaches the browser", async () => {
  const t = await start();
  try {
    const headers = await login(t);
    const denied = await fetch(`${t.base}/s01/`, { headers });
    assert.equal(denied.status, 403, "not taken yet");

    const noConsent = await fetch(`${t.base}/api/screens/1/take`, {method:"POST",headers,body:"{}"});
    assert.equal(noConsent.status,403);
    const deniedCamera = await fetch(`${t.base}/api/camera`, {method:"POST",headers,body:"unconsented"});
    assert.equal(deniedCamera.status,403);
    const grant = await fetch(`${t.base}/api/consent`, {method:"POST",headers,body:JSON.stringify({camera:true,screen:true,version:"2026-12-07"})});
    assert.equal(grant.status,200);
    const noCam = await fetch(`${t.base}/api/screens/1/take`, { method: "POST", headers, body: "{}" });
    assert.equal(noCam.status, 412);
    const cam = await fetch(`${t.base}/api/camera`, { method: "POST", headers: { cookie: headers.cookie, origin: t.base }, body: Buffer.from("webm-bytes") });
    assert.equal(cam.status, 200);
    const take = await fetch(`${t.base}/api/screens/1/take`, { method: "POST", headers, body: "{}" });
    assert.equal(take.status, 200);

    const bare = await fetch(`${t.base}/s01?x=1`, { headers, redirect: "manual" });
    assert.equal(bare.status, 301);
    assert.equal(bare.headers.get("location"), "/s01/?x=1");

    const page = await fetch(`${t.base}/s01/index.html?x=1`, { headers });
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'self'/, "embeddable by the Control Room only");
    assert.equal(await page.text(), "screen ok /s01/index.html?x=1");
    assert.equal(page.headers.get("www-authenticate"), null);
    const upstream = t.screen.seen.at(-1);
    assert.equal(upstream.headers.authorization, `Basic ${Buffer.from("abc:screen-password-for-tests").toString("base64")}`);
    assert.equal(upstream.headers.cookie, undefined, "the session cookie stays here");

    assert.equal((await fetch(`${t.base}/s02/`, { headers })).status, 403, "other screens stay closed");

    // WebSocket through the tunnel.
    const echoed = await new Promise((resolve, reject) => {
      const socket = net.connect(t.port, "127.0.0.1", () => {
        socket.write(
          `GET /s01/websocket HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nCookie: ${headers.cookie}\r\n\r\n`,
        );
      });
      let buffer = "";
      socket.on("data", (d) => {
        buffer += d.toString();
        if (buffer.includes("101 Switching Protocols") && !buffer.includes("ping")) socket.write("ping");
        if (buffer.endsWith("ping")) {
          socket.destroy();
          resolve(buffer);
        }
      });
      socket.on("error", reject);
      setTimeout(() => reject(new Error("timeout")), 3000);
    });
    assert.match(echoed, /101 Switching Protocols/);

    const anonymousWs = await new Promise((resolve) => {
      const socket = net.connect(t.port, "127.0.0.1", () => socket.write("GET /s01/websocket HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"));
      socket.on("data", (d) => resolve(d.toString()));
    });
    assert.match(anonymousWs, /403/);

    const release = await fetch(`${t.base}/api/consent`, { method: "POST", headers, body: JSON.stringify({camera:false,screen:false,version:"2026-12-07"}) });
    assert.equal(release.status, 200);
    assert.equal((await fetch(`${t.base}/s01/`, { headers })).status, 403);

    assert.equal((await fetch(`${t.base}/api/camera`,{method:"POST",headers,body:"revoked"})).status,403);
    assert.equal((await fetch(`${t.base}/api/screens/1/take`,{method:"POST",headers,body:"{}"})).status,403);
    const note = await fetch(`${t.base}/api/notes`, { method: "POST", headers, body: JSON.stringify({ text: "Client X: draft done", screen: 1 }) });
    assert.equal(note.status, 200);
    const notes = await (await fetch(`${t.base}/api/notes`, { headers })).json();
    assert.equal(notes.notes[0].text, "Client X: draft done");

    assert.equal((await fetch(`${t.base}/api/events`, { headers })).status, 403, "journal and recordings: administrator only");
    assert.equal((await fetch(`${t.base}/recordings/webcam/x.webm`, { headers })).status, 403);
  } finally {
    t.close();
  }
});

test("shared wall layout: everyone reads it, only the administrator shares it", async () => {
  const t = await start();
  try {
    const sheroz = await login(t);
    const empty = await (await fetch(`${t.base}/api/layout`, { headers: sheroz })).json();
    assert.equal(empty.wall, null);
    const wall = { view: "custom", order: ["s02", "s01"], tab: "s02", custom: [{ id: "s01", x: 0, y: 0, w: 6, h: 12 }] };
    const denied = await fetch(`${t.base}/api/layout`, { method: "PUT", headers: sheroz, body: JSON.stringify({ wall }) });
    assert.equal(denied.status, 403);

    const admin = await login(t, "takatak");
    const shared = await fetch(`${t.base}/api/layout`, { method: "PUT", headers: admin, body: JSON.stringify({ wall }) });
    assert.equal(shared.status, 200);
    const read = await (await fetch(`${t.base}/api/layout`, { headers: sheroz })).json();
    assert.equal(read.wall.view, "custom");
    assert.deepEqual(read.wall.order, ["s02", "s01"]);
    assert.deepEqual(read.wall.custom, [{ id: "s01", x: 0, y: 0, w: 6, h: 12 }]);
  } finally {
    t.close();
  }
});

test("concurrent camera uploads and consent withdrawal stop subsequent writes", async () => {
  const t = await start();
  try {
    const headers = await login(t);
    const consent = (value) => fetch(t.base + "/api/consent", {method:"POST",headers,body:JSON.stringify({camera:value,screen:value,version:"2026-12-07"})});
    const upload = () => fetch(t.base + "/api/camera", {method:"POST",headers,body:Buffer.from("chunk")});
    assert.equal((await consent(true)).status,200);
    assert.equal((await upload()).status,200);
    const [withdrawal,...uploads] = await Promise.all([consent(false),...Array.from({length:8},upload)]);
    assert.equal(withdrawal.status,200);
    for (const response of uploads) assert.ok([200,403].includes(response.status));
    const before = await t.db.one("SELECT SUM(bytes)::integer AS bytes FROM camera");
    const afterWithdrawal = await Promise.all(Array.from({length:8},upload));
    for (const response of afterWithdrawal) assert.equal(response.status,403);
    assert.deepEqual(await t.db.one("SELECT SUM(bytes)::integer AS bytes FROM camera"),before);
  } finally { t.close(); }
});

test("withdrawal closes an active websocket and prevents concurrent screen acquisition", async () => {
  const t = await start();
  let socket;
  try {
    const headers = await login(t);
    const post = (path,body) => fetch(t.base+path,{method:"POST",headers,body:JSON.stringify(body)});
    assert.equal((await post("/api/consent",{camera:true,screen:true,version:"2026-12-07"})).status,200);
    assert.equal((await fetch(t.base+"/api/camera",{method:"POST",headers,body:"chunk"})).status,200);
    assert.equal((await post("/api/screens/1/take",{})).status,200);
    socket = net.connect(t.port,"127.0.0.1");
    const closed = new Promise(resolve => socket.once("close",resolve));
    await new Promise((resolve,reject) => {
      socket.once("error",reject);
      socket.once("connect",()=>socket.write(`GET /s01/websocket HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nCookie: ${headers.cookie}\r\n\r\n`));
      let data="";
      socket.on("data",chunk=>{data+=chunk.toString();if(data.includes("101 Switching Protocols"))resolve();});
      setTimeout(()=>reject(new Error("upgrade timeout")),3000).unref();
    });
    const [withdrawal,...actions] = await Promise.all([post("/api/consent",{camera:false,screen:false,version:"2026-12-07"}),post("/api/screens/1/heartbeat",{}),post("/api/screens/2/take",{})]);
    assert.equal(withdrawal.status,200);
    for(const response of actions) assert.ok([200,403].includes(response.status));
    await Promise.race([closed,new Promise((_,reject)=>setTimeout(()=>reject(new Error("tunnel remained open")),3000).unref())]);
    assert.equal((await t.db.many("SELECT screen FROM locks WHERE username IS NOT NULL")).length,0);
    assert.equal((await fetch(t.base+"/s01/",{headers})).status,403);
    assert.equal((await post("/api/screens/2/take",{})).status,403);
  } finally { socket?.destroy(); t.close(); }
});

test("consent withdrawal terminates an active HTTP stream", async () => {
  const t = await start();
  let request;
  try {
    const headers = await login(t);
    const post = (path,body) => fetch(t.base+path,{method:"POST",headers,body:JSON.stringify(body)});
    assert.equal((await post("/api/consent",{camera:true,screen:true,version:"2026-12-07"})).status,200);
    assert.equal((await fetch(t.base+"/api/camera",{method:"POST",headers,body:"chunk"})).status,200);
    assert.equal((await post("/api/screens/1/take",{})).status,200);
    let response;
    await new Promise((resolve,reject)=>{
      request=http.get(t.base+"/s01/slow-stream",{headers},res=>{
        response=res;
        assert.equal(res.statusCode,200);
        res.once("data",resolve);
        res.on("error",()=>{});
      });
      request.on("error",reject);
      setTimeout(()=>reject(new Error("stream start timeout")),3000).unref();
    });
    const closed=new Promise(resolve=>response.once("close",resolve));
    assert.equal((await post("/api/consent",{camera:false,screen:false,version:"2026-12-07"})).status,200);
    await Promise.race([closed,new Promise((_,reject)=>setTimeout(()=>reject(new Error("HTTP stream remained open")),3000).unref())]);
    assert.equal(response.complete,false);
    assert.equal((await fetch(t.base+"/s01/",{headers})).status,403);
  } finally { request?.destroy(); t.close(); }
});

test("logout racing consent and capture cannot restore a terminated session", async () => {
  const t = await start();
  try {
    const headers = await login(t);
    const post = (path,body) => fetch(t.base+path,{method:"POST",headers,body:JSON.stringify(body)});
    const grant = {camera:true,screen:true,version:"2026-12-07"};
    assert.equal((await post("/api/consent",grant)).status,200);
    assert.equal((await post("/api/camera","chunk")).status,200);
    assert.equal((await post("/api/screens/1/take",{})).status,200);
    const [logout,...racing] = await Promise.all([post("/api/logout",{}),post("/api/consent",grant),post("/api/camera","chunk"),post("/api/screens/1/heartbeat",{}),post("/api/screens/2/take",{})]);
    assert.equal(logout.status,200);
    for(const response of racing) assert.ok([200,401,403].includes(response.status));
    assert.equal((await t.db.many("SELECT screen FROM locks WHERE session_hash IS NOT NULL")).length,0);
    assert.equal((await t.db.many("SELECT session_hash FROM recording_consent WHERE camera OR screen")).length,0);
    for(const path of ["/api/consent","/api/camera","/api/screens/1/take"]) assert.equal((await post(path,grant)).status,401);
  } finally { t.close(); }
});

test("administrator lock racing two sessions leaves no authorized screen holder", async () => {
  const t = await start();
  try {
    const first = await login(t);
    const admin = await login(t,"takatak");
    const post = (headers,path,body) => fetch(t.base+path,{method:"POST",headers,body:JSON.stringify(body)});
    for(const headers of [first,admin]) {
      assert.equal((await post(headers,"/api/consent",{camera:true,screen:true,version:"2026-12-07"})).status,200);
      assert.equal((await post(headers,"/api/camera","chunk")).status,200);
    }
    assert.equal((await post(first,"/api/screens/1/take",{})).status,200);
    const [locked] = await Promise.all([post(admin,"/api/screens/1/admin-lock",{locked:true}),post(first,"/api/screens/1/heartbeat",{}),post(admin,"/api/screens/1/take",{})]);
    assert.equal(locked.status,200);
    const row=await t.db.one("SELECT session_hash,admin_locked FROM locks WHERE screen=1");
    assert.equal(row.session_hash,null);
    assert.equal(row.admin_locked,1);
    for(const headers of [first,admin]) assert.equal((await fetch(t.base+"/s01/",{headers})).status,403);
  } finally { t.close(); }
});

test("expired owner HTTP stream closes before another session takes screen", async () => {
  const t = await start();
  let request;
  try {
    const first=await login(t), second=await login(t,"takatak");
    const post=(headers,path,body)=>fetch(t.base+path,{method:"POST",headers,body:JSON.stringify(body)});
    for(const headers of [first,second]) {
      assert.equal((await post(headers,"/api/consent",{camera:true,screen:true,version:"2026-12-07"})).status,200);
      assert.equal((await post(headers,"/api/camera","chunk")).status,200);
    }
    assert.equal((await post(first,"/api/screens/1/take",{})).status,200);
    let response;
    await new Promise((resolve,reject)=>{
      request=http.get(t.base+"/s01/slow-stream",{headers:first},res=>{
        response=res; res.on("error",()=>{}); res.once("data",resolve);
      });
      request.on("error",reject);
      setTimeout(()=>reject(new Error("stream timeout")),3000).unref();
    });
    const closed=new Promise(resolve=>response.once("close",resolve));
    await t.db.query("UPDATE locks SET heartbeat_at=1 WHERE screen=1");
    assert.equal((await post(second,"/api/screens/1/take",{})).status,200);
    await Promise.race([closed,new Promise((_,reject)=>setTimeout(()=>reject(new Error("old stream survived")),3000).unref())]);
    assert.equal((await fetch(t.base+"/s01/",{headers:first})).status,403);
    assert.equal((await fetch(t.base+"/s01/",{headers:second})).status,200);
  } finally {request?.destroy();t.close();}
});

test("consent withdrawal and logout remove active recording leases in PostgreSQL-backed API",async()=>{
 const {publishLease,readLease}=await import("../lib/lease-store.mjs");
 const t=await start();
 try{
  const headers=await login(t);
  const post=(path,body)=>fetch(t.base+path,{method:"POST",headers,body:JSON.stringify(body)});
  const grant={camera:true,screen:true,version:"2026-12-07"};
  for(const action of ["/api/consent","/api/logout"]){
   assert.equal((await post("/api/consent",grant)).status,200);
   assert.equal((await post("/api/camera","chunk")).status,200);
   assert.equal((await post("/api/screens/1/take",{})).status,200);
   const now=Date.now(),bootNonce="a".repeat(64),generation="b".repeat(64);
   assert.ok(publishLease(t.config.recordingsDir,{screen:1,bootNonce,generation,now,authorized:true}));
   const read=()=>readLease(t.config.recordingsDir,{screen:1,bootNonce,now});
   assert.ok(read());
   assert.equal((await post(action,action==="/api/consent"?{...grant,camera:false,screen:false}:{})).status,200);
   assert.equal(read(),null);
  }
 }finally{t.close();}
});

test("privacy rights requests are authenticated, stored and administratively reviewable",async()=>{
 const t=await start();
 try{
  assert.equal((await fetch(t.base+"/privacy-requests",{redirect:"manual"})).status,302);
  const user=await login(t,"sheroz");
  const request=await fetch(t.base+"/api/privacy/requests",{method:"POST",headers:user,body:JSON.stringify({kind:"access",detail:"Please provide my personal information."})});
  assert.equal(request.status,201);
  const created=await request.json();assert.ok(created.id);
  const mine=await fetch(t.base+"/api/privacy/requests",{headers:user});
  assert.equal(mine.status,200);assert.equal((await mine.json()).requests[0].status,"pending");
  const admin=await login(t,"takatak");
  const queue=await fetch(t.base+"/api/admin/privacy/requests",{headers:admin});
  assert.equal(queue.status,200);assert.ok((await queue.json()).requests.some(x=>x.id===created.id));
  const reviewed=await fetch(t.base+"/api/admin/privacy/requests/"+created.id,{method:"POST",headers:admin,body:JSON.stringify({status:"in_review",note:"Identity verified; reviewing request."})});
  assert.equal(reviewed.status,200);
  const updated=await fetch(t.base+"/api/admin/privacy/requests",{headers:admin});
  assert.equal((await updated.json()).requests.find(x=>x.id===created.id).status,"in_review");
 }finally{t.close();}
});
