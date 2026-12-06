import json
import os
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlencode, urlparse, urlunparse, parse_qsl
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from http.server import ThreadingHTTPServer
from engine.pg import Pool, PgError
from engine.studio import Studio
from server import handler_for

# Tests run against a real PostgreSQL server (never a fake). Each test gets its
# own schema, dropped afterwards. Example:
#   TEST_DATABASE_URL=postgres://user:password@127.0.0.1:5432/takatakstudio_test
TEST_DATABASE_URL = os.environ.get('TEST_DATABASE_URL', '')
if not TEST_DATABASE_URL:
    raise RuntimeError('TEST_DATABASE_URL is required: the engine tests run against a real PostgreSQL server.')


def with_search_path(url, schema):
    parts = urlparse(url)
    query = dict(parse_qsl(parts.query))
    query['options'] = '-c search_path=' + schema
    return urlunparse(parts._replace(query=urlencode(query)))


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.admin = Pool(TEST_DATABASE_URL, size=1)
        self.schema = 't_' + uuid.uuid4().hex[:12]
        with self.admin.transaction() as db:
            db.script('CREATE SCHEMA ' + self.schema)
        self.path = with_search_path(TEST_DATABASE_URL, self.schema)
        self.s = Studio(self.path)
        self.pid = self.s.create_project(dict(title='Pilot', brief='Original story', language='TBD', audience='TBD'))
        self.jobs = self.s.snapshot()['jobs']

    def tearDown(self):
        self.s.close()
        with self.admin.transaction() as db:
            db.script('DROP SCHEMA IF EXISTS ' + self.schema + ' CASCADE')
        self.admin.close()

    def test_parallel_tracks_and_persistence(self):
        self.assertEqual({j['track'] for j in self.jobs}, {'video','book','music'})
        again = Studio(self.path)  # a second process opening the same database
        restored = again.snapshot()
        again.close()
        self.assertEqual(len(restored['jobs']),3)
        self.assertEqual([c['name'] for c in restored['characters']], ['Macyna','Mariella','Matthys'])
        self.assertTrue(all(c['profile']=='' for c in restored['characters']))

    def test_blocked_dispatch_does_not_complete_other_tracks(self):
        self.s.job(self.jobs[0]['id'],'dispatch',{})
        states = self.s.snapshot()['jobs']
        self.assertEqual(sum(j['status']=='blocked' for j in states),1)
        self.assertEqual(sum(j['status']=='queued' for j in states),2)
        self.assertEqual(states[0]['attempts'],1)

    def test_approval_requires_review_and_edit_invalidates_it(self):
        jid = self.jobs[0]['id']
        for action in ('review','approve'):
            with self.assertRaises(ValueError): self.s.job(jid,action,{'reviewed':True})
        self.s.job(jid,'save',{'draft':'Original lyrics'})
        self.s.job(jid,'review',{})
        with self.assertRaises(ValueError): self.s.job(jid,'approve',{})
        self.s.job(jid,'approve',{'reviewed':True})
        self.assertEqual(self.s.snapshot()['jobs'][0]['status'],'approved')
        self.s.job(jid,'save',{'draft':'Revised lyrics'})
        self.assertEqual(self.s.snapshot()['jobs'][0]['status'],'draft')

    def test_plan_is_not_publication(self):
        jid=self.jobs[0]['id']
        with self.assertRaises(ValueError): self.s.job(jid,'plan',{'target_date':'2026-99-99'})
        self.s.job(jid,'plan',{'target_date':'2026-12-01'})
        self.assertEqual(self.s.snapshot()['jobs'][0]['status'],'queued')
        self.assertEqual(self.s.request_pack(self.pid)['kind'],'production_request_pack')

    def test_invalid_project_is_atomic(self):
        with self.assertRaises(ValueError): self.s.create_project({'title':'Empty'})
        self.assertEqual(len(self.s.snapshot()['projects']),1)
        self.assertEqual(len(self.s.snapshot()['jobs']),3)

    def test_import_drops_authority_and_pins_character_snapshot(self):
        pack = {'studio':'TAKATAKSTUDIO','version':1,'kind':'production_request_pack',
                'project':{'title':'Imported','brief':'New idea','language':'en','audience':'Families','clientId':'forged'},
                'characters':[{'name':'Macyna','profile':'Confirmed profile'}],
                'jobs':[{'status':'published','approved':True}]}
        imported = self.s.import_pack(pack)
        exported = self.s.request_pack(imported)
        self.assertEqual(exported['characters'], pack['characters'])
        self.assertTrue(all(j['status']=='queued' for j in exported['jobs']))
        self.assertNotIn('clientId',exported['project'])
        self.s.character('Macyna','Changed global profile')
        self.assertEqual(self.s.request_pack(imported)['characters'][0]['profile'],'Confirmed profile')

    def test_invalid_import_does_not_create_partial_project(self):
        for pack in ({}, {'studio':'TAKATAKSTUDIO','version':2},
                     {'studio':'TAKATAKSTUDIO','version':1,'kind':'production_request_pack','project':{'language':'en'},'characters':[{'name':'A','profile':''},{'name':'a','profile':''}]}):
            with self.assertRaises(ValueError): self.s.import_pack(pack)
        self.assertEqual(len(self.s.snapshot()['projects']),1)

    def test_http_boundary_and_roundtrip(self):
        server = ThreadingHTTPServer(('127.0.0.1',0),handler_for(self.s))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        origin='http://127.0.0.1:'+str(server.server_port)
        try:
            with urlopen(origin+'/api/state') as r: self.assertEqual(len(json.load(r)['jobs']),3)
            body=json.dumps({'name':'Macyna','profile':'Confirmed test profile'}).encode()
            for headers in ({'Content-Type':'application/json'}, {'Content-Type':'application/json','Origin':'https://evil.example'}):
                with self.assertRaises(HTTPError) as cm: urlopen(Request(origin+'/api/characters',body,headers))
                self.assertEqual(cm.exception.code,403)
            with urlopen(Request(origin+'/api/characters',body,{'Content-Type':'application/json','Origin':origin})) as r:
                self.assertTrue(json.load(r)['ok'])
            with self.assertRaises(HTTPError): urlopen(Request(origin+'/',headers={'Host':'evil.example'}))
            with urlopen(origin+'/') as r: self.assertIn('TAKATAKSTUDIO',r.read().decode())
        finally:
            server.shutdown();server.server_close();thread.join()

    def test_postgresql_only_and_migrations_idempotent(self):
        for bad in ('', 'mongodb://db:27017/studio', 'sqlite:///data/studio.sqlite3', '/data/studio.sqlite3'):
            with self.assertRaises(ValueError): Studio(bad)
        others = [Studio(self.path) for _ in range(3)]
        for other in others: other.close()
        with self.s.pool.transaction() as db:
            self.assertEqual([r['version'] for r in db.many('SELECT version FROM schema_migrations')], [1])
            self.assertEqual(db.one('SELECT count(*)::int AS n FROM characters')['n'], 3)

    def test_parallel_operators_on_one_job_are_serialized(self):
        jid = self.jobs[0]['id']
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(lambda _: self.s.job(jid, 'dispatch', {}), range(6)))
        job = next(j for j in self.s.snapshot()['jobs'] if j['id'] == jid)
        self.assertEqual(job['attempts'], 6, 'no lost update under concurrency')
        self.assertEqual(sum(e['action'] == 'dispatch' for e in self.s.snapshot()['events']), 6)

    def test_failed_action_rolls_back_and_pool_survives(self):
        jid = self.jobs[0]['id']
        with self.assertRaises(ValueError): self.s.job(jid, 'unknown', {})
        with self.assertRaises(ValueError): self.s.job('missing', 'save', {'draft': 'x'})
        with self.assertRaises(PgError):
            with self.s.pool.transaction() as db:
                db.execute('SELECT * FROM table_that_does_not_exist')
        self.assertEqual(len(self.s.snapshot()['events']), 3, 'no partial event written')
        big = 'é' * 50000
        self.s.job(jid, 'save', {'draft': big})
        self.assertEqual(next(j for j in self.s.snapshot()['jobs'] if j['id'] == jid)['draft'], big)

    def test_one_time_sqlite_import(self):
        import sqlite3, tempfile
        from engine.import_sqlite import import_sqlite
        old_schema = """
        CREATE TABLE characters (name TEXT PRIMARY KEY, profile TEXT NOT NULL DEFAULT '');
        CREATE TABLE projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, brief TEXT NOT NULL,
          language TEXT NOT NULL, audience TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE jobs (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
          track TEXT NOT NULL, status TEXT NOT NULL, draft TEXT NOT NULL DEFAULT '',
          target_date TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0,
          error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, UNIQUE(project_id, track));
        CREATE TABLE project_characters (project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
          profile TEXT NOT NULL, PRIMARY KEY(project_id, name));
        CREATE TABLE events (id INTEGER PRIMARY KEY, job_id TEXT, action TEXT NOT NULL,
          detail TEXT NOT NULL, created_at TEXT NOT NULL);
        INSERT INTO characters VALUES ('Macyna','Profil confirmé'),('Mariella',''),('Matthys','');
        INSERT INTO projects VALUES ('p1','Ancien','Brief','fr','Familles','2026-11-05T10:00:00+00:00');
        INSERT INTO project_characters VALUES ('p1','Macyna','Profil confirmé');
        INSERT INTO jobs VALUES ('j1','p1','video','draft','Script é','',0,'','2026-11-05T10:00:00+00:00');
        INSERT INTO events VALUES (1,'j1','save','Draft saved','2026-11-05T10:01:00+00:00');
        """
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'studio.sqlite3')
            src = sqlite3.connect(path); src.executescript(old_schema); src.commit(); src.close()
            with self.assertRaises(ValueError): import_sqlite(self.s, path)  # setUp already created a project
            fresh = 't_' + uuid.uuid4().hex[:12]
            with self.admin.transaction() as db: db.script('CREATE SCHEMA ' + fresh)
            target = Studio(with_search_path(TEST_DATABASE_URL, fresh))
            try:
                counts = import_sqlite(target, path)
                self.assertEqual(counts, {'projects': 1, 'project_characters': 1, 'jobs': 1, 'events': 1})
                snap = target.snapshot()
                self.assertEqual(snap['jobs'][0]['draft'], 'Script é')
                self.assertEqual(snap['characters'][0]['profile'], 'Profil confirmé')
                self.assertEqual(target.request_pack('p1')['characters'][0]['name'], 'Macyna')
            finally:
                target.close()
                with self.admin.transaction() as db: db.script('DROP SCHEMA ' + fresh + ' CASCADE')


if __name__=='__main__': unittest.main()
