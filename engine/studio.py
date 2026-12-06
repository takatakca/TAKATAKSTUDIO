"""TAKATAKSTUDIO production records and queue (PostgreSQL). No external provider calls yet."""
import uuid
from datetime import datetime, timezone

from engine.pg import Pool

TRACKS = ('video', 'book', 'music')
NAMES = ('Macyna', 'Mariella', 'Matthys')


def now():
    return datetime.now(timezone.utc).isoformat()


SCHEMA = [
    # 1 — initial PostgreSQL schema (same records as the former SQLite file).
    '''
    CREATE TABLE IF NOT EXISTS characters (
      name TEXT PRIMARY KEY, profile TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, brief TEXT NOT NULL,
      language TEXT NOT NULL, audience TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      track TEXT NOT NULL CHECK (track IN ('video', 'book', 'music')),
      status TEXT NOT NULL, draft TEXT NOT NULL DEFAULT '',
      target_date TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, seq BIGSERIAL,
      UNIQUE(project_id, track));
    CREATE TABLE IF NOT EXISTS project_characters (
      project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL, profile TEXT NOT NULL,
      seq BIGSERIAL, PRIMARY KEY(project_id, name));
    CREATE TABLE IF NOT EXISTS events (
      id BIGSERIAL PRIMARY KEY, job_id TEXT, action TEXT NOT NULL,
      detail TEXT NOT NULL, created_at TEXT NOT NULL);
    ''',
]

JOB_COLUMNS = 'id, project_id, track, status, draft, target_date, attempts, error, created_at'


class Studio:
    """Production records in PostgreSQL (self-hosted on Coolify; never MongoDB).

    2026-12-05 — Taktak: moved from SQLite to PostgreSQL. `database` is a
    postgres:// URL (STUDIO_DATABASE_URL).
    """

    def __init__(self, database, pool_size=4):
        if not isinstance(database, str) or not database.startswith(('postgres://', 'postgresql://')):
            raise ValueError('A PostgreSQL URL is required (postgres://user:password@host:5432/database).')
        self.pool = Pool(database, size=pool_size)
        with self.pool.transaction() as db:
            db.execute('SELECT pg_advisory_xact_lock(7401202613)')
            db.script('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
            done = {r['version'] for r in db.many('SELECT version FROM schema_migrations')}
            for version, sql in enumerate(SCHEMA, start=1):
                if version not in done:
                    db.script(sql)
                    db.execute('INSERT INTO schema_migrations(version, applied_at) VALUES ($1, $2)', (version, now()))
            for position, name in enumerate(NAMES):
                db.execute('INSERT INTO characters(name, position) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', (name, position))

    def close(self):
        self.pool.close()

    @staticmethod
    def event(db, job, action, detail):
        db.execute('INSERT INTO events(job_id,action,detail,created_at) VALUES ($1,$2,$3,$4)',
                   (job, action, detail, now()))

    def snapshot(self):
        with self.pool.transaction() as db:
            result = {key: db.many(sql) for key, sql in {
                'characters': 'SELECT name, profile FROM characters ORDER BY position, name',
                'projects': 'SELECT * FROM projects ORDER BY created_at DESC, id',
                'jobs': 'SELECT ' + JOB_COLUMNS + ' FROM jobs ORDER BY created_at DESC, seq DESC',
                'events': 'SELECT * FROM events ORDER BY id DESC LIMIT 60',
            }.items()}
        result['providers'] = [
            {'name': 'YouTube', 'status': 'Not connected', 'purpose': 'OAuth and automatic upload'},
            {'name': 'Songer / Songr', 'status': 'Not verified', 'purpose': 'Confirm product, API and commercial rights'},
            {'name': 'Amazon KDP', 'status': 'Export workflow pending', 'purpose': 'Book files and submission review'},
            {'name': 'AI generation', 'status': 'Not connected', 'purpose': 'Writing, illustrations, voice and music'},
        ]
        return result

    def create_project(self, data, characters=None):
        fields = {}
        for key in ('title', 'brief', 'language', 'audience'):
            value = data.get(key, '')
            if not isinstance(value, str) or not value.strip() or len(value) > (12000 if key == 'brief' else 240):
                raise ValueError('Enter a valid ' + key)
            fields[key] = value.strip()
        pid = str(uuid.uuid4())
        with self.pool.transaction() as db:
            db.execute('INSERT INTO projects(id,title,brief,language,audience,created_at) VALUES ($1,$2,$3,$4,$5,$6)',
                       (pid, fields['title'], fields['brief'], fields['language'], fields['audience'], now()))
            snapshot = characters if characters is not None else db.many('SELECT name, profile FROM characters ORDER BY position, name')
            for c in snapshot:
                db.execute('INSERT INTO project_characters(project_id,name,profile) VALUES ($1,$2,$3)',
                           (pid, c['name'], c['profile']))
            for track in TRACKS:
                jid = str(uuid.uuid4())
                db.execute('INSERT INTO jobs(id,project_id,track,status,created_at) VALUES ($1,$2,$3,$4,$5)',
                           (jid, pid, track, 'queued', now()))
                self.event(db, jid, 'queued', track + ' track created')
        return pid

    def import_pack(self, pack):
        if not isinstance(pack, dict) or pack.get('studio') != 'TAKATAKSTUDIO' or pack.get('version') != 1 or pack.get('kind') != 'production_request_pack':
            raise ValueError('Unsupported Studio request pack')
        project = pack.get('project')
        if not isinstance(project, dict) or project.get('language') not in ('en', 'fr'):
            raise ValueError('Choose en or fr for the imported production')
        characters = pack.get('characters')
        if not isinstance(characters, list) or len(characters) > 3:
            raise ValueError('Import supports up to three character profiles')
        clean = []
        for c in characters:
            if not isinstance(c, dict):
                raise ValueError('Invalid character')
            name, profile = c.get('name'), c.get('profile')
            if not isinstance(name, str) or not name.strip() or len(name) > 60 or not isinstance(profile, str) or len(profile) > 250:
                raise ValueError('Invalid character profile')
            if any(old['name'].casefold() == name.strip().casefold() for old in clean):
                raise ValueError('Duplicate character')
            clean.append({'name': name.strip(), 'profile': profile})
        # Import creative data only. Caller-supplied IDs, jobs, approvals and tenant claims are discarded.
        return self.create_project(project, characters=clean)

    def character(self, name, profile):
        if name not in NAMES or not isinstance(profile, str) or len(profile) > 12000:
            raise ValueError('Invalid character profile')
        with self.pool.transaction() as db:
            db.execute('UPDATE characters SET profile=$1 WHERE name=$2', (profile, name))
            self.event(db, None, 'character_updated', name)

    def job(self, jid, action, data):
        if not isinstance(jid, str):
            raise ValueError('Job not found')
        with self.pool.transaction() as db:
            # FOR UPDATE: two operators acting on one job are serialized (was BEGIN IMMEDIATE).
            row = db.one('SELECT * FROM jobs WHERE id=$1 FOR UPDATE', (jid,))
            if row is None:
                raise ValueError('Job not found')
            status = row['status']
            if action == 'save':
                draft = data.get('draft', '')
                if not isinstance(draft, str) or len(draft) > 100000:
                    raise ValueError('Draft must be text under 100,000 characters')
                db.execute("UPDATE jobs SET draft=$1,status='draft',error='' WHERE id=$2", (draft, jid))
                detail = 'Draft saved; previous approval cleared'
            elif action == 'review':
                if status != 'draft' or not row['draft'].strip():
                    raise ValueError('Save a nonempty draft before requesting review')
                db.execute("UPDATE jobs SET status='review' WHERE id=$1", (jid,))
                detail = 'Editorial review requested'
            elif action == 'approve':
                if status != 'review' or data.get('reviewed') is not True:
                    raise ValueError('Review the draft and confirm approval first')
                db.execute("UPDATE jobs SET status='approved' WHERE id=$1", (jid,))
                detail = 'Draft approved by local operator; media generation and publishing still pending'
            elif action == 'plan':
                date = data.get('target_date', '')
                try:
                    datetime.strptime(date, '%Y-%m-%d')
                except (ValueError, TypeError):
                    raise ValueError('Choose a valid target date')
                db.execute('UPDATE jobs SET target_date=$1 WHERE id=$2', (date, jid))
                detail = 'Target date set to ' + date + '; no publication scheduled'
            elif action == 'dispatch':
                if status not in ('queued', 'blocked'):
                    raise ValueError('Dispatch applies only to queued or blocked jobs')
                db.execute("UPDATE jobs SET status='blocked', attempts=attempts+1,error=$1 WHERE id=$2",
                           ('Generation provider is not connected. Export the request pack or add a draft manually.', jid))
                detail = 'Blocked before external work; no provider request made and no charge incurred'
            else:
                raise ValueError('Unknown action')
            self.event(db, jid, action, detail)

    def request_pack(self, pid):
        if not isinstance(pid, str):
            raise ValueError('Project not found')
        with self.pool.transaction() as db:
            row = db.one('SELECT * FROM projects WHERE id=$1', (pid,))
            if row is None:
                raise ValueError('Project not found')
            project = dict(row)
            characters = db.many('SELECT name,profile FROM project_characters WHERE project_id=$1 ORDER BY seq', (pid,))
            jobs = db.many('SELECT ' + JOB_COLUMNS + ' FROM jobs WHERE project_id=$1 ORDER BY seq', (pid,))
        return {'studio': 'TAKATAKSTUDIO', 'version': 1, 'kind': 'production_request_pack',
                'project': project, 'characters': characters, 'jobs': jobs,
                'instructions': {
                    'video': 'Create a distinct original script, storyboard, narration and shot list. Render and review before upload.',
                    'book': 'Create an original manuscript and illustration plan. Layout, proof and verify print files before KDP submission.',
                    'music': 'Create original lyrics and a composition brief. Verify provider commercial rights before generation/distribution.'},
                'notice': 'This is a planning export, not generated media or a publishing receipt.'}
