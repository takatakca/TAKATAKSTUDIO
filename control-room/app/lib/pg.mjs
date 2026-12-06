// TAKATAK Control Room — minimal PostgreSQL client (Node built-ins only).
//
// The Control Room ships without npm dependencies, so this file speaks the
// PostgreSQL wire protocol v3 itself: SCRAM-SHA-256 / MD5 / trust auth,
// optional TLS (sslmode=require), the extended query protocol with $1..$n
// text parameters, and a small connection pool with transactions.
//
// Scope: what the Control Room needs, nothing more. No COPY, no LISTEN, no
// binary formats. Values come back as JS numbers for int2/int4/int8/float and
// as booleans for bool; everything else stays a string. int8 values above
// Number.MAX_SAFE_INTEGER throw instead of losing precision.
//
// Signed: Taktak — 2026-12-05

import { createHash, createHmac, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import net from "node:net";
import tls from "node:tls";

const PROTOCOL_V3 = 196608;
const SSL_REQUEST = 80877103;

/** Parses postgres://user:pass@host:port/db?sslmode=require (also postgresql://). */
export function parseDatabaseUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL (postgres://user:password@host:5432/database).");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must start with postgres:// or postgresql:// (PostgreSQL only).");
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const sslmode = parsed.searchParams.get("sslmode") ?? "disable";
  if (!["disable", "prefer", "require", "verify-full"].includes(sslmode)) throw new Error(`Unsupported sslmode: ${sslmode}`);
  return {
    host: parsed.hostname || "127.0.0.1",
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: database || decodeURIComponent(parsed.username),
    sslmode,
    applicationName: parsed.searchParams.get("application_name") ?? "takatak-control-room",
    startupOptions: parsed.searchParams.get("options") ?? "",
  };
}

// ---------------------------------------------------------------- encoding

function cstring(value) {
  return Buffer.concat([Buffer.from(String(value), "utf8"), Buffer.from([0])]);
}

function message(type, body) {
  const header = Buffer.alloc(type ? 5 : 4);
  if (type) {
    header.write(type, 0, "ascii");
    header.writeInt32BE(body.length + 4, 1);
  } else {
    header.writeInt32BE(body.length + 4, 0);
  }
  return Buffer.concat([header, body]);
}

function int32(n) {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n, 0);
  return b;
}

function int16(n) {
  const b = Buffer.alloc(2);
  b.writeInt16BE(n, 0);
  return b;
}

function encodeParam(value) {
  if (value === null || value === undefined) return int32(-1);
  let text;
  if (typeof value === "boolean") text = value ? "true" : "false";
  else if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Non-finite number parameter.");
    text = String(value);
  } else if (typeof value === "bigint") text = value.toString();
  else if (value instanceof Date) text = value.toISOString();
  else if (Buffer.isBuffer(value)) text = `\\x${value.toString("hex")}`;
  else if (typeof value === "object") text = JSON.stringify(value);
  else text = String(value);
  const bytes = Buffer.from(text, "utf8");
  return Buffer.concat([int32(bytes.length), bytes]);
}

const PARSERS = {
  16: (s) => s === "t",
  20: (s) => {
    const n = Number(s);
    if (!Number.isSafeInteger(n)) throw new RangeError(`int8 value ${s} is outside the safe integer range.`);
    return n;
  },
  21: Number,
  23: Number,
  700: Number,
  701: Number,
  1700: (s) => s, // numeric stays a string (exact)
};

function parseError(body) {
  const fields = {};
  let i = 0;
  while (i < body.length && body[i] !== 0) {
    const code = String.fromCharCode(body[i]);
    const end = body.indexOf(0, i + 1);
    fields[code] = body.toString("utf8", i + 1, end);
    i = end + 1;
  }
  const error = new Error(fields.M ?? "PostgreSQL error");
  error.code = fields.C;
  error.severity = fields.S;
  error.detail = fields.D;
  error.constraint = fields.n;
  return error;
}

// -------------------------------------------------------------- connection

/** One PostgreSQL connection. Queries are serialized (one in flight at a time). */
export class Connection {
  constructor(options) {
    this.options = options;
    this.buffer = Buffer.alloc(0);
    this.handler = null;
    this.chain = Promise.resolve();
    this.closed = false;
    this.parameters = {};
  }

  async connect({ timeoutMs = 10_000 } = {}) {
    const { host, port } = this.options;
    let socket = await new Promise((resolve, reject) => {
      const s = host.startsWith("/") ? net.connect({ path: `${host}/.s.PGSQL.${port}` }) : net.connect({ host, port });
      const timer = setTimeout(() => {
        s.destroy();
        reject(new Error(`PostgreSQL connection timed out (${host}:${port}).`));
      }, timeoutMs);
      s.once("connect", () => {
        clearTimeout(timer);
        resolve(s);
      });
      s.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    if (this.options.sslmode !== "disable") socket = await this.#upgradeTls(socket);
    this.socket = socket;
    socket.setNoDelay(true);
    socket.on("data", (chunk) => this.#onData(chunk));
    socket.on("error", (error) => this.#fail(error));
    socket.on("close", () => this.#fail(new Error("PostgreSQL connection closed.")));
    await this.#startup();
    return this;
  }

  async #upgradeTls(socket) {
    const answer = await new Promise((resolve, reject) => {
      socket.once("data", (d) => resolve(d.toString("ascii", 0, 1)));
      socket.once("error", reject);
      socket.write(Buffer.concat([int32(8), int32(SSL_REQUEST)]));
    });
    if (answer !== "S") {
      if (this.options.sslmode === "prefer") return socket;
      socket.destroy();
      throw new Error("The PostgreSQL server refused TLS (sslmode=require).");
    }
    return new Promise((resolve, reject) => {
      const secure = tls.connect({
        socket,
        servername: net.isIP(this.options.host) ? undefined : this.options.host,
        rejectUnauthorized: this.options.sslmode === "verify-full",
      });
      secure.once("secureConnect", () => resolve(secure));
      secure.once("error", reject);
    });
  }

  #onData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.buffer.length >= 5) {
      const length = this.buffer.readInt32BE(1);
      if (this.buffer.length < length + 1) break;
      const type = String.fromCharCode(this.buffer[0]);
      const body = this.buffer.subarray(5, length + 1);
      this.buffer = this.buffer.subarray(length + 1);
      if (type === "S") {
        const [key, value] = body.toString("utf8").split("\0");
        this.parameters[key] = value;
        continue;
      }
      if (type === "N" || type === "A") continue; // notices / notifications ignored
      if (this.handler) this.handler(type, body);
    }
  }

  #fail(error) {
    if (this.closed) return;
    this.closed = true;
    this.socket?.destroy();
    const handler = this.handler;
    this.handler = null;
    if (handler) handler("!", error);
  }

  /** Sends bytes and collects messages until ReadyForQuery ('Z'). */
  #exchange(bytes, onMessage) {
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new Error("PostgreSQL connection is closed."));
      let failure = null;
      this.handler = (type, body) => {
        if (type === "!") {
          this.handler = null;
          return reject(body);
        }
        if (type === "E") {
          failure ??= parseError(body);
          return;
        }
        if (type === "Z") {
          this.handler = null;
          this.status = String.fromCharCode(body[0]);
          return failure ? reject(failure) : resolve();
        }
        try {
          onMessage(type, body);
        } catch (error) {
          failure ??= error;
        }
      };
      this.socket.write(bytes);
    });
  }

  async #startup() {
    const { user, database, password, applicationName } = this.options;
    const body = Buffer.concat([
      int32(PROTOCOL_V3),
      cstring("user"),
      cstring(user),
      cstring("database"),
      cstring(database),
      cstring("application_name"),
      cstring(applicationName),
      cstring("client_encoding"),
      cstring("UTF8"),
      cstring("TimeZone"),
      cstring("UTC"),
      ...(this.options.startupOptions ? [cstring("options"), cstring(this.options.startupOptions)] : []),
      Buffer.from([0]),
    ]);
    let scram = null;
    await new Promise((resolve, reject) => {
      let failure = null;
      this.handler = (type, data) => {
        try {
          if (type === "!") return reject(data);
          if (type === "E") {
            failure = parseError(data);
            this.socket.destroy();
            return reject(failure);
          }
          if (type === "R") {
            const code = data.readInt32BE(0);
            if (code === 0) return; // AuthenticationOk
            if (code === 3) return this.socket.write(message("p", cstring(password)));
            if (code === 5) {
              const salt = data.subarray(4, 8);
              const inner = createHash("md5").update(password + user).digest("hex");
              const outer = createHash("md5").update(Buffer.concat([Buffer.from(inner), salt])).digest("hex");
              return this.socket.write(message("p", cstring(`md5${outer}`)));
            }
            if (code === 10) {
              const mechanisms = data.toString("utf8", 4).split("\0");
              if (!mechanisms.includes("SCRAM-SHA-256")) throw new Error("Server offers no supported SASL mechanism.");
              scram = { nonce: randomBytes(18).toString("base64") };
              scram.clientFirstBare = `n=,r=${scram.nonce}`;
              const first = Buffer.from(`n,,${scram.clientFirstBare}`);
              return this.socket.write(message("p", Buffer.concat([cstring("SCRAM-SHA-256"), int32(first.length), first])));
            }
            if (code === 11) return this.socket.write(message("p", Buffer.from(scramContinue(scram, data.toString("utf8", 4), password))));
            if (code === 12) return scramFinal(scram, data.toString("utf8", 4));
            throw new Error(`Unsupported PostgreSQL authentication method (${code}).`);
          }
          if (type === "K") return;
          if (type === "Z") {
            this.handler = null;
            this.status = String.fromCharCode(data[0]);
            return resolve();
          }
        } catch (error) {
          this.socket.destroy();
          reject(error);
        }
      };
      this.socket.write(message(null, body));
    });
  }

  /** Runs one parameterized statement. Returns { rows, rowCount, command }. */
  query(sql, params = []) {
    const run = () => this.#extended(sql, params);
    const result = this.chain.then(run, run);
    this.chain = result.catch(() => {});
    return result;
  }

  /** Runs one or more statements without parameters (schema, BEGIN, ...). */
  simple(sql) {
    const run = () => this.#exchange(message("Q", cstring(sql)), () => {});
    const result = this.chain.then(run, run);
    this.chain = result.catch(() => {});
    return result;
  }

  async #extended(sql, params) {
    const bind = Buffer.concat([cstring(""), cstring(""), int16(0), int16(params.length), ...params.map(encodeParam), int16(0)]);
    const bytes = Buffer.concat([
      message("P", Buffer.concat([cstring(""), cstring(sql), int16(0)])),
      message("B", bind),
      message("D", Buffer.concat([Buffer.from("P"), cstring("")])),
      message("E", Buffer.concat([cstring(""), int32(0)])),
      message("S", Buffer.alloc(0)),
    ]);
    let columns = [];
    const rows = [];
    let command = "";
    await this.#exchange(bytes, (type, body) => {
      if (type === "T") {
        const count = body.readInt16BE(0);
        columns = [];
        let i = 2;
        for (let c = 0; c < count; c += 1) {
          const end = body.indexOf(0, i);
          const name = body.toString("utf8", i, end);
          i = end + 1;
          const typeOid = body.readInt32BE(i + 6);
          i += 18;
          columns.push({ name, parse: PARSERS[typeOid] });
        }
      } else if (type === "D") {
        const count = body.readInt16BE(0);
        const row = {};
        let i = 2;
        for (let c = 0; c < count; c += 1) {
          const length = body.readInt32BE(i);
          i += 4;
          const column = columns[c];
          if (length === -1) row[column.name] = null;
          else {
            const text = body.toString("utf8", i, i + length);
            row[column.name] = column.parse ? column.parse(text) : text;
            i += length;
          }
        }
        rows.push(row);
      } else if (type === "C") {
        command = body.toString("utf8", 0, body.length - 1);
      }
    });
    const tail = command.split(" ").pop();
    return { rows, rowCount: /^\d+$/.test(tail) ? Number(tail) : rows.length, command };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.socket.end(message("X", Buffer.alloc(0)));
    } catch {
      /* already gone */
    }
  }
}

function scramContinue(scram, serverFirst, password) {
  const attrs = Object.fromEntries(serverFirst.split(",").map((part) => [part[0], part.slice(2)]));
  if (!attrs.r?.startsWith(scram.nonce)) throw new Error("SCRAM: server nonce mismatch.");
  const salt = Buffer.from(attrs.s, "base64");
  const iterations = Number(attrs.i);
  if (!Number.isInteger(iterations) || iterations < 4096) throw new Error("SCRAM: unsafe iteration count.");
  const saltedPassword = pbkdf2Sync(password.normalize("NFKC"), salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", saltedPassword).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const finalWithoutProof = `c=biws,r=${attrs.r}`;
  const authMessage = `${scram.clientFirstBare},${serverFirst},${finalWithoutProof}`;
  const signature = createHmac("sha256", storedKey).update(authMessage).digest();
  const proof = Buffer.from(clientKey.map((byte, i) => byte ^ signature[i]));
  const serverKey = createHmac("sha256", saltedPassword).update("Server Key").digest();
  scram.serverSignature = createHmac("sha256", serverKey).update(authMessage).digest();
  return `${finalWithoutProof},p=${proof.toString("base64")}`;
}

function scramFinal(scram, serverFinal) {
  const v = serverFinal.split(",").find((part) => part.startsWith("v="));
  const received = Buffer.from(v ? v.slice(2) : "", "base64");
  if (received.length !== scram.serverSignature.length || !timingSafeEqual(received, scram.serverSignature)) {
    throw new Error("SCRAM: the server signature does not match.");
  }
}

// -------------------------------------------------------------------- pool

/**
 * A small pool. `query`, `one`, `many`, `exec` borrow a connection for one
 * statement; `tx(fn)` keeps one connection for BEGIN … COMMIT and passes fn a
 * client with the same methods. A failed fn rolls back.
 */
export function createPool(url, { max = 5, connectTimeoutMs = 10_000 } = {}) {
  const options = typeof url === "string" ? parseDatabaseUrl(url) : url;
  const idle = [];
  const waiters = [];
  let size = 0;
  let ended = false;

  async function acquire() {
    if (ended) throw new Error("The PostgreSQL pool is closed.");
    while (idle.length) {
      const connection = idle.pop();
      if (!connection.closed) return connection;
      size -= 1;
    }
    if (size < max) {
      size += 1;
      try {
        return await new Connection(options).connect({ timeoutMs: connectTimeoutMs });
      } catch (error) {
        size -= 1;
        throw error;
      }
    }
    return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  }

  function release(connection) {
    if (connection.closed || connection.status !== "I") {
      // A broken connection or one left inside a transaction is never reused.
      if (!connection.closed) connection.close();
      size -= 1;
      if (waiters.length) {
        const waiter = waiters.shift();
        acquire().then(waiter.resolve, waiter.reject);
      }
      return;
    }
    if (waiters.length) waiters.shift().resolve(connection);
    else idle.push(connection);
  }

  const clientFor = (run) => ({
    query: (sql, params) => run((c) => c.query(sql, params)),
    many: async (sql, params) => (await run((c) => c.query(sql, params))).rows,
    one: async (sql, params) => (await run((c) => c.query(sql, params))).rows[0],
    exec: (sql) => run((c) => c.simple(sql)),
  });

  const borrow = async (fn) => {
    const connection = await acquire();
    try {
      return await fn(connection);
    } finally {
      release(connection);
    }
  };

  return {
    ...clientFor(borrow),
    async tx(fn) {
      return borrow(async (connection) => {
        await connection.simple("BEGIN");
        try {
          const result = await fn(clientFor((op) => op(connection)));
          await connection.simple("COMMIT");
          return result;
        } catch (error) {
          if (!connection.closed) await connection.simple("ROLLBACK").catch(() => {});
          throw error;
        }
      });
    },
    async end() {
      ended = true;
      for (const waiter of waiters.splice(0)) waiter.reject(new Error("The PostgreSQL pool is closed."));
      await Promise.all(idle.splice(0).map((c) => c.close()));
    },
    get size() {
      return size;
    },
  };
}
