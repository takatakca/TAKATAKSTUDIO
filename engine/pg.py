"""Minimal PostgreSQL client for TAKATAKSTUDIO (Python standard library only).

The engine has no third-party dependency, so this module speaks the
PostgreSQL wire protocol v3 itself: SCRAM-SHA-256 / MD5 / trust
authentication, optional TLS (sslmode=require), the extended query protocol
with $1..$n text parameters, a small thread-safe pool and transactions.

Values come back as int for int2/int4/int8, float for float4/float8, bool
for bool; everything else stays str. Rows are dicts.

Signed: Taktak — 2026-12-05 (owner rule: PostgreSQL on Coolify only, never MongoDB)
"""
import base64
import contextlib
import hashlib
import hmac
import os
import queue
import socket
import ssl
import struct
import threading
from urllib.parse import parse_qs, unquote, urlparse

PROTOCOL_V3 = 196608
SSL_REQUEST = 80877103

PARSERS = {16: lambda s: s == 't', 20: int, 21: int, 23: int, 700: float, 701: float}


class PgError(Exception):
    def __init__(self, fields):
        super().__init__(fields.get('M', 'PostgreSQL error'))
        self.code = fields.get('C')
        self.fields = fields


def parse_url(url):
    parsed = urlparse(url)
    if parsed.scheme not in ('postgres', 'postgresql'):
        raise ValueError('STUDIO_DATABASE_URL must start with postgres:// (PostgreSQL only).')
    query = parse_qs(parsed.query)
    sslmode = query.get('sslmode', ['disable'])[0]
    if sslmode not in ('disable', 'prefer', 'require', 'verify-full'):
        raise ValueError('Unsupported sslmode: ' + sslmode)
    user = unquote(parsed.username or '')
    return {
        'host': parsed.hostname or '127.0.0.1',
        'port': parsed.port or 5432,
        'user': user,
        'password': unquote(parsed.password or ''),
        'database': unquote(parsed.path.lstrip('/')) or user,
        'sslmode': sslmode,
        'options': query.get('options', [''])[0],
        'application_name': query.get('application_name', ['takatakstudio-engine'])[0],
    }


def _cstr(value):
    return str(value).encode('utf-8') + b'\0'


def _msg(kind, body=b''):
    return kind + struct.pack('!I', len(body) + 4) + body


def _encode(value):
    if value is None:
        return struct.pack('!i', -1)
    if isinstance(value, bool):
        text = 'true' if value else 'false'
    else:
        text = str(value)
    raw = text.encode('utf-8')
    return struct.pack('!i', len(raw)) + raw


class Connection:
    def __init__(self, options, timeout=10):
        self.o = options
        self.status = None
        sock = socket.create_connection((options['host'], options['port']), timeout=timeout)
        if options['sslmode'] != 'disable':
            sock.sendall(struct.pack('!II', 8, SSL_REQUEST))
            answer = sock.recv(1)
            if answer == b'S':
                ctx = ssl.create_default_context()
                if options['sslmode'] != 'verify-full':
                    ctx.check_hostname = False
                    ctx.verify_mode = ssl.CERT_NONE
                sock = ctx.wrap_socket(sock, server_hostname=options['host'])
            elif options['sslmode'] != 'prefer':
                sock.close()
                raise ConnectionError('The PostgreSQL server refused TLS (sslmode=require).')
        sock.settimeout(None)
        self.sock = sock
        self.buf = b''
        self.closed = False
        self._startup()

    # -- low level
    def _read(self):
        while True:
            if len(self.buf) >= 5:
                length = struct.unpack('!I', self.buf[1:5])[0]
                if len(self.buf) >= length + 1:
                    kind, body = self.buf[:1], self.buf[5:length + 1]
                    self.buf = self.buf[length + 1:]
                    if kind in (b'N', b'A', b'S'):  # notices, notifications, parameter status
                        continue
                    return kind, body
            chunk = self.sock.recv(65536)
            if not chunk:
                self.closed = True
                raise ConnectionError('PostgreSQL connection closed.')
            self.buf += chunk

    @staticmethod
    def _error(body):
        fields = {}
        for part in body.split(b'\0'):
            if part:
                fields[chr(part[0])] = part[1:].decode('utf-8', 'replace')
        return PgError(fields)

    def _startup(self):
        o = self.o
        params = [b'user', o['user'], b'database', o['database'], b'application_name', o['application_name'],
                  b'client_encoding', 'UTF8', b'TimeZone', 'UTC']
        if o['options']:
            params += [b'options', o['options']]
        body = struct.pack('!I', PROTOCOL_V3) + b''.join(
            (p if isinstance(p, bytes) else p.encode()) + b'\0' for p in params) + b'\0'
        self.sock.sendall(struct.pack('!I', len(body) + 4) + body)
        scram = None
        while True:
            kind, data = self._read()
            if kind == b'E':
                self.sock.close()
                raise self._error(data)
            if kind == b'R':
                code = struct.unpack('!I', data[:4])[0]
                if code == 0:
                    continue
                if code == 3:
                    self.sock.sendall(_msg(b'p', _cstr(o['password'])))
                elif code == 5:
                    inner = hashlib.md5((o['password'] + o['user']).encode()).hexdigest()
                    outer = hashlib.md5(inner.encode() + data[4:8]).hexdigest()
                    self.sock.sendall(_msg(b'p', _cstr('md5' + outer)))
                elif code == 10:
                    if b'SCRAM-SHA-256' not in data[4:].split(b'\0'):
                        raise ConnectionError('No supported SASL mechanism.')
                    nonce = base64.b64encode(os.urandom(18)).decode()
                    scram = {'nonce': nonce, 'first_bare': 'n=,r=' + nonce}
                    first = ('n,,' + scram['first_bare']).encode()
                    self.sock.sendall(_msg(b'p', _cstr('SCRAM-SHA-256') + struct.pack('!I', len(first)) + first))
                elif code == 11:
                    self.sock.sendall(_msg(b'p', self._scram_continue(scram, data[4:].decode())))
                elif code == 12:
                    attrs = dict(part.split('=', 1) for part in data[4:].decode().split(','))
                    if not hmac.compare_digest(base64.b64decode(attrs.get('v', '')), scram['server_signature']):
                        raise ConnectionError('SCRAM: the server signature does not match.')
                else:
                    raise ConnectionError('Unsupported PostgreSQL authentication method %d' % code)
            elif kind == b'Z':
                self.status = data[:1]
                return

    def _scram_continue(self, scram, server_first):
        attrs = dict(part.split('=', 1) for part in server_first.split(','))
        if not attrs['r'].startswith(scram['nonce']):
            raise ConnectionError('SCRAM: server nonce mismatch.')
        iterations = int(attrs['i'])
        if iterations < 4096:
            raise ConnectionError('SCRAM: unsafe iteration count.')
        salted = hashlib.pbkdf2_hmac('sha256', self.o['password'].encode(), base64.b64decode(attrs['s']), iterations)
        client_key = hmac.new(salted, b'Client Key', 'sha256').digest()
        stored_key = hashlib.sha256(client_key).digest()
        without_proof = 'c=biws,r=' + attrs['r']
        auth = ','.join((scram['first_bare'], server_first, without_proof)).encode()
        signature = hmac.new(stored_key, auth, 'sha256').digest()
        proof = bytes(a ^ b for a, b in zip(client_key, signature))
        server_key = hmac.new(salted, b'Server Key', 'sha256').digest()
        scram['server_signature'] = hmac.new(server_key, auth, 'sha256').digest()
        return (without_proof + ',p=' + base64.b64encode(proof).decode()).encode()

    def _until_ready(self, on_message):
        failure = None
        while True:
            kind, body = self._read()
            if kind == b'E':
                failure = failure or self._error(body)
            elif kind == b'Z':
                self.status = body[:1]
                if failure:
                    raise failure
                return
            else:
                on_message(kind, body)

    # -- public
    def simple(self, sql):
        self.sock.sendall(_msg(b'Q', _cstr(sql)))
        self._until_ready(lambda kind, body: None)

    def query(self, sql, params=()):
        params = list(params)
        bind = (b'\0\0' + struct.pack('!h', 0) + struct.pack('!h', len(params))
                + b''.join(_encode(p) for p in params) + struct.pack('!h', 0))
        self.sock.sendall(
            _msg(b'P', b'\0' + _cstr(sql) + struct.pack('!h', 0))
            + _msg(b'B', bind)
            + _msg(b'D', b'P\0')
            + _msg(b'E', b'\0' + struct.pack('!i', 0))
            + _msg(b'S'))
        state = {'columns': [], 'rows': [], 'command': ''}

        def on_message(kind, body):
            if kind == b'T':
                count = struct.unpack('!h', body[:2])[0]
                i, cols = 2, []
                for _ in range(count):
                    end = body.index(b'\0', i)
                    name = body[i:end].decode()
                    oid = struct.unpack('!I', body[end + 7:end + 11])[0]
                    i = end + 19
                    cols.append((name, PARSERS.get(oid)))
                state['columns'] = cols
            elif kind == b'D':
                count = struct.unpack('!h', body[:2])[0]
                i, row = 2, {}
                for c in range(count):
                    length = struct.unpack('!i', body[i:i + 4])[0]
                    i += 4
                    name, parse = state['columns'][c]
                    if length == -1:
                        row[name] = None
                    else:
                        text = body[i:i + length].decode('utf-8')
                        row[name] = parse(text) if parse else text
                        i += length
                state['rows'].append(row)
            elif kind == b'C':
                state['command'] = body[:-1].decode()

        self._until_ready(on_message)
        tail = state['command'].rsplit(' ', 1)[-1]
        return Result(state['rows'], int(tail) if tail.isdigit() else len(state['rows']))

    def close(self):
        if not self.closed:
            self.closed = True
            try:
                self.sock.sendall(_msg(b'X'))
                self.sock.close()
            except OSError:
                pass


class Result(list):
    def __init__(self, rows, rowcount):
        super().__init__(rows)
        self.rowcount = rowcount


class Client:
    """What a transaction body receives: execute / one / many on one connection."""

    def __init__(self, connection):
        self.c = connection

    def execute(self, sql, params=()):
        return self.c.query(sql, params)

    def many(self, sql, params=()):
        return list(self.c.query(sql, params))

    def one(self, sql, params=()):
        rows = self.c.query(sql, params)
        return rows[0] if rows else None

    def script(self, sql):
        self.c.simple(sql)


class Pool:
    def __init__(self, url, size=4):
        self.options = parse_url(url) if isinstance(url, str) else url
        self.size = size
        self.idle = queue.LifoQueue()
        self.created = 0
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(size)

    def _acquire(self):
        self.slots.acquire()
        try:
            while True:
                try:
                    conn = self.idle.get_nowait()
                except queue.Empty:
                    return Connection(self.options)
                if not conn.closed:
                    return conn
        except BaseException:
            self.slots.release()
            raise

    def _release(self, conn):
        try:
            if conn.closed or conn.status != b'I':
                conn.close()
            else:
                self.idle.put(conn)
        finally:
            self.slots.release()

    @contextlib.contextmanager
    def transaction(self):
        conn = self._acquire()
        try:
            conn.simple('BEGIN')
            try:
                yield Client(conn)
                conn.simple('COMMIT')
            except BaseException:
                if not conn.closed:
                    try:
                        conn.simple('ROLLBACK')
                    except (OSError, PgError, ConnectionError):
                        conn.close()
                raise
        finally:
            self._release(conn)

    def close(self):
        while True:
            try:
                self.idle.get_nowait().close()
            except queue.Empty:
                return
