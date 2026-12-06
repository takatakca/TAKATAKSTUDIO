"""One-time copy of a former local SQLite studio file into PostgreSQL.

    STUDIO_DATABASE_URL=postgres://... python3 -m engine.import_sqlite data/studio.sqlite3

Refuses to run when PostgreSQL already holds projects (no merge, no overwrite).
The SQLite file is opened read-only and left untouched.

Signed: Taktak — 2026-12-05
"""
import os
import sqlite3
import sys

from engine.studio import Studio


def import_sqlite(studio, path):
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    src = sqlite3.connect('file:' + path + '?mode=ro', uri=True)
    src.row_factory = sqlite3.Row
    try:
        counts = {}
        with studio.pool.transaction() as db:
            if db.one('SELECT count(*)::int AS n FROM projects')['n']:
                raise ValueError('PostgreSQL already holds projects: import refused (no merge).')
            for row in src.execute('SELECT name, profile FROM characters'):
                db.execute('UPDATE characters SET profile=$1 WHERE name=$2', (row['profile'], row['name']))
            tables = (
                ('projects', 'SELECT id,title,brief,language,audience,created_at FROM projects ORDER BY created_at'),
                ('project_characters', 'SELECT project_id,name,profile FROM project_characters ORDER BY rowid'),
                ('jobs', 'SELECT id,project_id,track,status,draft,target_date,attempts,error,created_at FROM jobs ORDER BY rowid'),
                ('events', 'SELECT job_id,action,detail,created_at FROM events ORDER BY id'),
            )
            for table, sql in tables:
                rows = src.execute(sql).fetchall()
                for row in rows:
                    cols = row.keys()
                    marks = ','.join('$%d' % (i + 1) for i in range(len(cols)))
                    db.execute('INSERT INTO %s(%s) VALUES (%s)' % (table, ','.join(cols), marks), tuple(row))
                counts[table] = len(rows)
            db.execute('INSERT INTO events(job_id,action,detail,created_at) VALUES (NULL,$1,$2,now()::text)',
                       ('sqlite_imported', str(counts)))
        return counts
    finally:
        src.close()


if __name__ == '__main__':
    if len(sys.argv) != 2 or not os.environ.get('STUDIO_DATABASE_URL'):
        raise SystemExit('Usage: STUDIO_DATABASE_URL=postgres://... python3 -m engine.import_sqlite <studio.sqlite3>')
    studio = Studio(os.environ['STUDIO_DATABASE_URL'])
    try:
        print('Imported into PostgreSQL:', import_sqlite(studio, sys.argv[1]))
    finally:
        studio.close()
