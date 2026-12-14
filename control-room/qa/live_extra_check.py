"""Read-only supplementary public acceptance checks; requires approved HTTPS origin."""
import argparse
import json
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit
from html.parser import HTMLParser

PRIVATE = ('/api/me', '/api/consent', '/api/privacy/requests', '/api/privacy/export',
           '/api/admin/privacy/requests', '/api/screens', '/api/notes', '/api/layout',
           '/api/events', '/api/recordings', '/privacy-requests')
SCREENS = tuple(f'/s{i:02d}/' for i in range(1, 7))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__(); self.title = False; self.viewport = False; self.noindex = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'title': self.title = True
        if tag == 'meta' and a.get('name', '').lower() == 'viewport': self.viewport = True
        if tag == 'meta' and a.get('name', '').lower() == 'robots':
            self.noindex = 'noindex' in a.get('content', '').lower()

def origin(value):
    u = urlsplit(value)
    if (u.scheme != 'https' or not u.hostname or u.username or u.password or
            u.path not in ('', '/') or u.query or u.fragment or
            u.hostname.lower() in ('localhost', '127.0.0.1', '::1')):
        raise ValueError('Use the approved production HTTPS origin, without credentials, path, query or fragment.')
    return value.rstrip('/')

def inspect(base, get):
    rows = []
    def check(label, passed): rows.append({'check': label, 'pass': bool(passed)})
    for path in PRIVATE + SCREENS:
        status, headers, body, ms = get(base + path)
        check(path + ' rejects anonymous visitor', status in (401, 403) or
              (path == '/privacy-requests' and status == 302 and headers.get('location') == '/login'))
    for path in ('/login', '/setup', '/privacy'):
        status, headers, body, ms = get(base + path)
        meta = Metadata(); meta.feed(body)
        check(path + ' HTTP 200', status == 200)
        check(path + ' title and mobile viewport', meta.title and meta.viewport)
        if path != '/privacy':
            check(path + ' excluded from indexing', meta.noindex or 'noindex' in headers.get('x-robots-tag', '').lower())
    status, headers, body, ms = get(base + '/healthz')
    try: healthy = json.loads(body).get('ok') is True
    except (ValueError, AttributeError): healthy = False
    check('/healthz responds healthy', status == 200 and healthy)
    return {'passed': sum(r['pass'] for r in rows), 'failed': sum(not r['pass'] for r in rows), 'checks': rows}

def get(url):
    start = time.monotonic()
    opener = urllib.request.build_opener(NoRedirect)
    try: response = opener.open(url, timeout=10)
    except urllib.error.HTTPError as exc: response = exc
    with response:
        return response.code, {k.lower(): v for k, v in response.headers.items()}, response.read(262144).decode('utf-8', 'replace'), round((time.monotonic()-start)*1000)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('origin'); args = parser.parse_args()
    try:
        timings = {}
        def measured(url):
            result = get(url); timings[url] = result[3]; return result
        report = inspect(origin(args.origin), measured); report['latency_ms_single_sample'] = timings
    except (ValueError, OSError) as exc:
        print(json.dumps({'status': 'BLOCKED', 'reason': str(exc)})); return 2
    print(json.dumps(report, indent=2)); return int(report['failed'] > 0)

if __name__ == '__main__': raise SystemExit(main())
