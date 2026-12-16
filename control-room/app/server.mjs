// TAKATAK Control Room — web server (Node 22, no third-party dependency).
// Login (password + SMS code) for the 3 accounts, the screen grid, locks,
// webcam recording, journal/notes, recordings list, and the authorized
// pass-through to the 6 screen containers.

import { createReadStream, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { completeSetup, endSession, finishLogin, getSession, startLogin } from "./lib/auth.mjs";
import { appendCameraChunk, listRecordings, MAX_CHUNK_BYTES, safeRecordingPath } from "./lib/camera.mjs";
import { loadConfig } from "./lib/config.mjs";
import { logEvent, openDb } from "./lib/db.mjs";
import { proxyHttp, proxyUpgrade } from "./lib/proxy.mjs";
import {
  canUseScreen,
  ensureScreens,
  heartbeatScreen,
  listScreens,
  releaseScreen,
  setAdminLock,
  sweepStaleLocks,
  takeScreen,
} from "./lib/screens.mjs";
import { createSms, maskPhone } from "./lib/sms.mjs";
import { parseWall } from "./public/wall-layout.js";
import { reconcileDistributedTunnels } from "./lib/distributed-revocation.mjs";
import { refreshRecordingLease } from "./lib/lease-coordinator.mjs";
import { exportUserData, logConsent, POLICY_VERSION, renderPolicy } from "./lib/privacy.mjs";

const PUBLIC_DIR = fileURLToPath(new URL("./public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };
const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'";

export async function createServer({ config, db, sms, now = () => Date.now() }) {
  await ensureScreens(db, config.screenCount);
  const tunnels = new Map(); // screen -> Set(close)
  const isSupervisor = (me) => config.supervisors.includes(me.username);

  const closeTunnels = (screen) => {
    for (const tunnel of tunnels.get(screen) ?? []) tunnel.close();
    tunnels.delete(screen);
  };

  const cookieOptions = (maxAgeSeconds) =>
    `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${config.cookieSecure ? "; Secure" : ""}`;

  function cookies(req) {
    const out = {};
    for (const part of String(req.headers.cookie ?? "").split(";")) {
      const i = part.indexOf("=");
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
  }

  function clientIp(req) {
    const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return forwarded.at(-1) ?? req.socket.remoteAddress ?? null;
  }

  function sameOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return false;
    if (config.publicOrigin) return origin === config.publicOrigin;
    return origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
  }

  function send(res, status, body, headers = {}) {
    // A private work tool: search engines are told to index nothing. Only the
    // privacy policy (a public notice) overrides this. 2026-12-16 — Taktak
    res.writeHead(status, { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow, noarchive", ...headers });
    res.end(body);
  }
  const json = (res, status, body) => send(res, status, JSON.stringify(body), { "content-type": "application/json; charset=utf-8" });

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > limit) {
          reject(Object.assign(new Error("too_large"), { status: 413 }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", reject);
    });
  }

  async function readJson(req) {
    const body = await readBody(req, 16 * 1024);
    try {
      return JSON.parse(body.toString("utf8") || "{}");
    } catch {
      throw Object.assign(new Error("bad_json"), { status: 400 });
    }
  }

  function page(res, name) {
    const html = name === "privacy.html" ? renderPolicy(join(PUBLIC_DIR, name), config) : readFileSync(join(PUBLIC_DIR, name));
    send(res, 200, html, {
      "content-type": TYPES[".html"],
      "content-security-policy": PAGE_CSP,
      "x-frame-options": "SAMEORIGIN",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "permissions-policy": "camera=(self), microphone=(self)",
      ...(name === "privacy.html" ? { "x-robots-tag": "index, nofollow" } : {}),
    });
  }

  function asset(res, name) {
    if (!/^[a-z0-9-]+\.(js|css|svg)$/.test(name)) return send(res, 404, "Not found");
    try {
      const body = readFileSync(join(PUBLIC_DIR, name));
      send(res, 200, body, { "content-type": TYPES[extname(name)], "x-content-type-options": "nosniff" });
    } catch {
      send(res, 404, "Not found");
    }
  }

  function streamRecording(req, res, full) {
    let size;
    try {
      size = statSync(full).size;
    } catch {
      return send(res, 404, "Not found");
    }
    const type = full.endsWith(".mp4") ? "video/mp4" : "video/webm";
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) return send(res, 416, "", { "content-range": `bytes */${size}` });
      res.writeHead(206, { "content-type": type, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "cache-control": "no-store" });
      return createReadStream(full, { start, end }).pipe(res);
    }
    res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": "no-store" });
    createReadStream(full).pipe(res);
  }

  async function handle(req, res) {
    const url = new URL(req.url, "http://local");
    const path = url.pathname;
    const jar = cookies(req);
    const me = await getSession(db, jar.cr_session, now());

    // Screens: authorized pass-through only.
    const screenMatch = /^\/s(\d{2})(\/|$)/.exec(path);
    if (screenMatch) {
      const screen = Number(screenMatch[1]);
      if (!screenMatch[2]) return send(res, 301, "", { location: `/s${screenMatch[1]}/${url.search}` });
      if (!me) return send(res, 403, "Take this screen in the Control Room first.");
      return db.tx(async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(7401202614)");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7401202613))", [me.idHash]);
        if (!(await canUseScreen(c, config, me, screen, now()))) return send(res, 403, "Take this screen in the Control Room first.");
        if (res.destroyed) return;
        const close = proxyHttp(req, res, config, screen);
        if (!tunnels.has(screen)) tunnels.set(screen, new Set());
        const tunnel={sessionHash:me.idHash,close};
        tunnels.get(screen).add(tunnel);
        res.once("close", () => {const set=tunnels.get(screen);set?.delete(tunnel);if(set?.size===0)tunnels.delete(screen);});
      });
    }

    if (req.method === "GET") {
      if (path === "/healthz") {
        // Healthy only when PostgreSQL answers.
        await db.one("SELECT 1 AS ok");
        return json(res, 200, { ok: true });
      }
      if (path === "/") return me ? page(res, "index.html") : send(res, 302, "", { location: "/login" });
      if (path === "/privacy") return page(res, "privacy.html");
      if (path === "/privacy-requests") {
        if (!me) return send(res, 302, "", { location: "/login" });
        return isSupervisor(me) ? page(res, "privacy-requests.html") : send(res, 403, "Supervisor access required.");
      }
      if (path === "/login") return page(res, "login.html");
      if (path === "/setup") return page(res, "setup.html");
      if (path.startsWith("/assets/")) return asset(res, path.slice("/assets/".length));
      if (path.startsWith("/recordings/")) {
        if (!me || !isSupervisor(me)) return send(res, 403, "Forbidden");
        const full = safeRecordingPath(config.recordingsDir, decodeURIComponent(path.slice("/recordings/".length)));
        if (!full) return send(res, 404, "Not found");
        await logEvent(db, { username: me.username, type: "recording.viewed", detail: path.slice(12), now: now() });
        return streamRecording(req, res, full);
      }
    }

    if (!path.startsWith("/api/")) return send(res, 404, "Not found");
    if (req.method === "POST" && !sameOrigin(req)) return json(res, 403, { ok: false, message: "Request refused (origin)." });

    // Public API: setup and login.
    if (req.method === "POST" && path === "/api/setup") {
      const body = await readJson(req);
      const result = await completeSetup(db, { token: body.token, password: body.password, now: now() });
      return json(res, result.ok ? 200 : 400, result);
    }
    if (req.method === "POST" && path === "/api/login") {
      const body = await readJson(req);
      const result = await startLogin(db, sms, { username: body.username, password: body.password, ip: clientIp(req), now: now() });
      if (!result.ok) return json(res, result.status, { ok: false, message: result.message });
      return send(res, 200, JSON.stringify({ ok: true, phone: maskPhone(result.phone) }), {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": `cr_pending=${encodeURIComponent(result.pendingId)}; ${cookieOptions(600)}`,
      });
    }
    if (req.method === "POST" && path === "/api/verify") {
      const body = await readJson(req);
      const result = await finishLogin(db, sms, {
        pendingId: jar.cr_pending,
        code: body.code,
        ip: clientIp(req),
        userAgent: req.headers["user-agent"],
        sessionHours: config.sessionHours,
        now: now(),
      });
      if (!result.ok) return json(res, result.status, { ok: false, message: result.message });
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "set-cookie": [`cr_session=${encodeURIComponent(result.sessionId)}; ${cookieOptions(config.sessionHours * 3600)}`, `cr_pending=; ${cookieOptions(0)}`],
      });
      return res.end(JSON.stringify({ ok: true }));
    }

    if (!me) return json(res, 401, { ok: false, message: "Log in first." });

    if (path === "/api/consent" && req.method === "GET") {
      const row = await db.one("SELECT camera, screen FROM recording_consent WHERE session_hash = $1 AND policy_version = '2026-12-09'", [me.idHash]);
      return json(res, 200, { ok: true, camera: row?.camera === true, screen: row?.screen === true, decided: Boolean(row), version: POLICY_VERSION });
    }
    if (path === "/api/consent" && req.method === "POST") {
      const body = await readJson(req);
      if (typeof body.camera !== "boolean" || typeof body.screen !== "boolean" || body.version !== "2026-12-09") return json(res, 400, { ok: false });
      const changed = await db.tx(async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(7401202614)");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7401202613))", [me.idHash]);
        if (!(await c.one("SELECT id_hash FROM sessions WHERE id_hash=$1 AND expires_at>$2",[me.idHash,now()]))) return false;
        await c.query("INSERT INTO recording_consent (session_hash, username, policy_version, camera, screen, updated_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (session_hash) DO UPDATE SET policy_version=excluded.policy_version,camera=excluded.camera,screen=excluded.screen,updated_at=excluded.updated_at", [me.idHash,me.username,body.version,body.camera,body.screen,now()]);
        await logConsent(c, { username: me.username, camera: body.camera, screen: body.screen, now: now() });
        if (!body.camera || !body.screen) {
          const scoped = {...c, tx: (fn) => fn(c)};
          for (const row of await c.many("SELECT screen FROM locks WHERE session_hash = $1", [me.idHash])) {
            await releaseScreen(scoped, config, me, row.screen, {now: now()});
            closeTunnels(row.screen);
          }
        }
        return true;
      });
      if (!changed) return json(res,401,{ok:false});
      return json(res, 200, {ok:true});
    }
    if (path === "/api/privacy/requests" && req.method === "POST") {
      const body = await readJson(req);
      if (!["access","correction","deletion","withdrawal","objection","portability"].includes(body.kind) || typeof body.detail !== "string" || body.detail.length > 2000) return json(res,400,{ok:false});
      if (!body.detail.trim()) return json(res,400,{ok:false});
      const row = await db.one("INSERT INTO privacy_requests (username,kind,detail,created_at) VALUES ($1,$2,$3,$4) RETURNING id", [me.username,body.kind,body.detail,now()]);
      await logEvent(db, { username: me.username, type: "privacy.request_created", detail: `#${row.id} ${body.kind}`, now: now() });
      return json(res,201,{ok:true,id:row.id});
    }
    if (path === "/api/admin/privacy/requests" && req.method === "GET") {
      if (!isSupervisor(me)) return json(res,403,{ok:false});
      return json(res,200,{ok:true,requests:await db.many("SELECT id,username,kind,detail,created_at,status,reviewed_by,reviewed_at,review_note FROM privacy_requests ORDER BY id DESC LIMIT 200")});
    }
    const privacyReview = /^\/api\/admin\/privacy\/requests\/(\d+)$/.exec(path);
    if (privacyReview && req.method === "POST") {
      if (!isSupervisor(me)) return json(res,403,{ok:false});
      const body = await readJson(req);
      if (!["pending","in_review","resolved","rejected"].includes(body.status) || typeof body.note !== "string" || !body.note.trim() || body.note.length > 2000) return json(res,400,{ok:false});
      const row = await db.one("UPDATE privacy_requests SET status=$1,review_note=$2,reviewed_by=$3,reviewed_at=$4 WHERE id=$5 RETURNING id",[body.status,body.note,me.username,now(),privacyReview[1]]);
      if (row) await logEvent(db, { username: me.username, type: "privacy.request_reviewed", detail: `#${row.id} ${body.status}`, now: now() });
      return json(res,row?200:404,{ok:!!row});
    }
    // Right of access / portability: a person downloads their own data; a supervisor
    // can produce the export for a named account while handling a request.
    if (path === "/api/privacy/export" && req.method === "GET") {
      const target = url.searchParams.get("username");
      if (target && target !== me.username && !isSupervisor(me)) return json(res,403,{ok:false});
      const username = target || me.username;
      await logEvent(db, { username: me.username, type: "privacy.export", detail: username, now: now() });
      return send(res, 200, JSON.stringify(await exportUserData(db, username, now()), null, 2), {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="takatak-donnees-${username}.json"`,
        "cache-control": "no-store",
      });
    }
    if (path === "/api/privacy/requests" && req.method === "GET") {
      return json(res,200,{ok:true,requests:await db.many("SELECT id,kind,created_at,status FROM privacy_requests WHERE username=$1 ORDER BY id DESC",[me.username])});
    }
    if (req.method === "POST" && path === "/api/logout") {
      await db.tx(async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(7401202614)");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7401202613))", [me.idHash]);
        const scoped = {...c, tx: (fn) => fn(c)};
        const ended = await c.query("UPDATE recording_consent SET camera=false,screen=false,updated_at=$2 WHERE session_hash=$1 AND (camera OR screen)",[me.idHash,now()]);
        if (ended.rowCount) await logConsent(c, { username: me.username, camera: false, screen: false, reason: "logout", now: now() });
        for (const row of await c.many("SELECT screen FROM locks WHERE session_hash=$1",[me.idHash])) {
          await releaseScreen(scoped,config,me,row.screen,{now:now()});
          closeTunnels(row.screen);
        }
        await endSession(scoped,jar.cr_session,now());
      });
      return send(res, 200, JSON.stringify({ ok: true }), { "content-type": "application/json; charset=utf-8", "set-cookie": `cr_session=; ${cookieOptions(0)}` });
    }
    if (req.method === "GET" && path === "/api/me") {
      return json(res, 200, { ok: true, username: me.username, supervisor: isSupervisor(me), screenCount: config.screenCount, cameraRequired: config.cameraRequired });
    }
    if (req.method === "GET" && path === "/api/screens") return json(res, 200, { ok: true, screens: await listScreens(db, config, me, now()) });

    const action = /^\/api\/screens\/(\d{1,2})\/(take|heartbeat|release|admin-lock)$/.exec(path);
    if (req.method === "POST" && action) {
      const screen = Number(action[1]);
      if (screen < 1 || screen > config.screenCount) return json(res, 404, { ok: false, message: "Unknown screen." });
      let result;
      if (action[2] === "take" || action[2] === "heartbeat") {
        result = await db.tx(async (c) => {
          await c.query("SELECT pg_advisory_xact_lock(7401202614)");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7401202613))", [me.idHash]);
          // Screen helpers reuse this transaction rather than borrowing another connection.
          const scoped = {...c, tx: (fn) => fn(c)};
          const consent = await c.one("SELECT camera,screen FROM recording_consent WHERE session_hash=$1 AND policy_version='2026-12-09'",[me.idHash]);
          if (consent?.screen !== true || (config.cameraRequired && consent?.camera !== true)) {
            return {ok:false,status:403,message:"Recording consent required."};
          }
          if (action[2] === "take") {
            const previous = await c.one("SELECT session_hash,heartbeat_at FROM locks WHERE screen=$1",[screen]);
            const result = await takeScreen(scoped, config, me, screen, now());
            if (result.ok && (previous?.session_hash !== me.idHash || !previous?.heartbeat_at || now()-previous.heartbeat_at > config.lockTimeoutSeconds*1000)) closeTunnels(screen);
            return result;
          }
          if (!(await canUseScreen(scoped, config, me, screen, now()))) {
            const lock = await c.one("SELECT session_hash FROM locks WHERE screen=$1", [screen]);
            if (lock?.session_hash === me.idHash) {
              await releaseScreen(scoped, config, me, screen, {reason:"consent_or_access_lost",now:now()});
              closeTunnels(screen);
            }
            return {ok:false,status:403,message:"Screen access no longer authorized."};
          }
          const result = await heartbeatScreen(scoped, config, me, screen, now());
          if (!result.ok) closeTunnels(screen);
          return result;
        });
      }
      else if (action[2] === "release") {
        const body = await readJson(req);
        const force = body.force === true;
        if (force && !isSupervisor(me)) return json(res, 403, { ok: false, message: "Only the administrator can free someone else's screen." });
        result = await db.tx(async (c) => {
          await c.query("SELECT pg_advisory_xact_lock(7401202614)");
          const result = await releaseScreen({...c,tx:fn=>fn(c)},config,me,screen,{force,now:now()});
          if (result.ok) closeTunnels(screen);
          return result;
        });
      } else {
        if (!isSupervisor(me)) return json(res, 403, { ok: false, message: "Administrator only." });
        const body = await readJson(req);
        result = await db.tx(async (c) => {
          await c.query("SELECT pg_advisory_xact_lock(7401202614)");
          const result = await setAdminLock({...c,tx:fn=>fn(c)},config,me,screen,body.locked===true,now());
          if (result.ok && body.locked===true) closeTunnels(screen);
          return result;
        });
      }
      return json(res, result.ok ? 200 : result.status, result);
    }

    if (req.method === "POST" && path === "/api/camera") {
      const consent = await db.one("SELECT camera FROM recording_consent WHERE session_hash=$1 AND policy_version='2026-12-09'", [me.idHash]);
      if (consent?.camera !== true) return json(res,403,{ok:false,message:"Camera consent required."});
      const chunk = await readBody(req, MAX_CHUNK_BYTES);
      const result = await db.tx(async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(7401202614)");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7401202613))", [me.idHash]);
        const currentConsent = await c.one("SELECT camera FROM recording_consent WHERE session_hash=$1 AND policy_version='2026-12-09'",[me.idHash]);
        if (currentConsent?.camera !== true) return {ok:false,status:403,message:"Camera consent withdrawn."};
        return appendCameraChunk(c, config.recordingsDir, me, chunk, now());
      });
      return json(res, result.ok ? 200 : result.status, result);
    }

    if (path === "/api/notes") {
      if (req.method === "GET") {
        return json(res, 200, { ok: true, notes: await db.many("SELECT id, at, username, screen, text FROM notes ORDER BY at DESC, id DESC LIMIT 200") });
      }
      if (req.method === "POST") {
        const body = await readJson(req);
        const text = String(body.text ?? "").trim().slice(0, 2000);
        const screen = Number.isInteger(body.screen) && body.screen >= 1 && body.screen <= config.screenCount ? body.screen : null;
        if (!text) return json(res, 400, { ok: false, message: "Write a note first." });
        await db.query("INSERT INTO notes (at, username, screen, text) VALUES ($1, $2, $3, $4)", [now(), me.username, screen, text]);
        return json(res, 200, { ok: true });
      }
    }

    if (path === "/api/layout") {
      // The wall layout shared with every device (Food Hub "Share layout"); each device keeps its own otherwise.
      if (req.method === "GET") {
        const row = await db.one("SELECT value FROM settings WHERE key = 'wall'");
        return json(res, 200, { ok: true, wall: row ? parseWall(row.value) : null });
      }
      if (req.method === "PUT") {
        if (!sameOrigin(req)) return json(res, 403, { ok: false, message: "Request refused (origin)." });
        if (!isSupervisor(me)) return json(res, 403, { ok: false, message: "Administrator only." });
        const body = await readJson(req);
        const wall = parseWall(body.wall);
        await db.query(
          "INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('wall', $1, $2, $3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
          [JSON.stringify(wall), me.username, now()],
        );
        await logEvent(db, { username: me.username, type: "layout.shared", now: now() });
        return json(res, 200, { ok: true, wall });
      }
    }

    if (req.method === "GET" && path === "/api/events") {
      if (!isSupervisor(me)) return json(res, 403, { ok: false, message: "Administrator only." });
      return json(res, 200, { ok: true, events: await db.many("SELECT id, at, username, screen, type, detail FROM events ORDER BY id DESC LIMIT 300") });
    }
    if (req.method === "GET" && path === "/api/recordings") {
      if (!isSupervisor(me)) return json(res, 403, { ok: false, message: "Administrator only." });
      return json(res, 200, { ok: true, recordings: listRecordings(config.recordingsDir) });
    }

    return json(res, 404, { ok: false, message: "Not found." });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      const status = error.status ?? 500;
      if (status === 500) console.error("[control-room]", error.message);
      if (!res.headersSent) json(res, status, { ok: false, message: status === 500 ? "Server error." : error.message });
      else res.end();
    });
  });

  server.on("upgrade", async (req, socket, head) => {
    try {
      const match = /^\/s(\d{2})\//.exec(new URL(req.url, "http://local").pathname);
      const me = await getSession(db, cookies(req).cr_session, now());
      const screen = match ? Number(match[1]) : 0;
      if (!match || !me) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      await db.tx(async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(7401202614)");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7401202613))", [me.idHash]);
        if (!(await canUseScreen(c, config, me, screen, now()))) {
          socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
          return;
        }
        if (socket.destroyed) return;
        const close = proxyUpgrade(req, socket, head, config, screen);
        if (!tunnels.has(screen)) tunnels.set(screen, new Set());
        const tunnel={sessionHash:me.idHash,close};
        tunnels.get(screen).add(tunnel);
        socket.on("close", () => {const set=tunnels.get(screen);set?.delete(tunnel);if(set?.size===0)tunnels.delete(screen);});
      });
    } catch (error) {
      console.error("[control-room]", error.message);
      socket.end("HTTP/1.1 503 Service Unavailable\r\n\r\n");
    }
  });

  const sweep = async () => db.tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(7401202614)");
    const before = new Set((await c.many("SELECT screen FROM locks WHERE username IS NOT NULL")).map(r=>r.screen));
    await sweepStaleLocks({...c,tx:fn=>fn(c)},config,now());
    const still = new Set((await c.many("SELECT screen FROM locks WHERE username IS NOT NULL")).map(r=>r.screen));
    for (const screen of before) if (!still.has(screen)) closeTunnels(screen);
  });
  const timer = setInterval(() => sweep().catch((error) => console.error("[control-room] sweep:", error.message)), 15_000);
  timer.unref();
  // Each instance independently polls the shared PostgreSQL authority and closes its own tunnels.
  let revocationRunning=false;
  const revocationTimer=setInterval(()=>{
    if(revocationRunning)return;
    revocationRunning=true;
    reconcileDistributedTunnels({db,config,tunnels,now}).catch((error)=>{
      console.error("[control-room] distributed revocation:",error.message);
      for(const screen of [...tunnels.keys()])closeTunnels(screen);
    }).finally(()=>{revocationRunning=false;});
  },500);
  revocationTimer.unref();
  // Screen recording permission: a lease of at most 5 s per screen, renewed only while
  // PostgreSQL shows a live session, a held screen and current consent. The recorder
  // inside each screen container records only while its lease is valid (fail closed).
  let leaseRunning = false;
  const refreshLeases = async () => {
    if (leaseRunning) return;
    leaseRunning = true;
    try {
      for (let screen = 1; screen <= config.screenCount; screen += 1) {
        await refreshRecordingLease(db, config, screen, now).catch((error) => console.error("[control-room] recording lease:", error.message));
      }
    } finally {
      leaseRunning = false;
    }
  };
  const leaseTimer = setInterval(refreshLeases, 2000);
  leaseTimer.unref();
  server.on("close", () => {clearInterval(timer);clearInterval(revocationTimer);clearInterval(leaseTimer);});
  server.refreshLeases = refreshLeases;
  server.sweep = sweep;
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { config, problems } = loadConfig();
  if (problems.length) {
    for (const problem of problems) console.error(`[control-room] ${problem}`);
    process.exit(1);
  }
  const db = await openDb(config.databaseUrl);
  const sms = createSms(config);
  const server = await createServer({ config, db, sms });
  const stop = () => server.close(() => db.end().finally(() => process.exit(0)));
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  server.listen(config.port, () => console.log(`[control-room] listening on ${config.port} (${config.screenCount} screens, SMS ${sms.mode})`));
}
