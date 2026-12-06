#!/usr/bin/env python3
"""alert_issue.py — open or update a Forgejo issue from a workflow's alerts.

    python3 baseline/alert_issue.py "Certificate alert" alerts.md

Used by .forgejo/workflows/certwatch.yml and fleet-check.yml. An empty or missing
file means no alerts: nothing happens. Otherwise the open issue with exactly that
title gets a comment, or a new one is opened (a closed issue means it was dealt
with, and a new alert after that deserves a new issue). When the alerts are the
same as the last post (its last comment carrying a "Run:" line, else the issue
body), it says nothing, so a lasting alert is not a daily notification.

Reads from the environment: FORGEJO_API (…/api/v1/repos/<owner>/<repo>), TOKEN
(the job's token) and RUN_URL (the run, added to the post). Standard library only.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def alerts_of(text):
    """The alert lines alone, to compare one post with the next."""
    return [l for l in text.replace('\r', '').split('\n') if l.strip() and not l.startswith('Run: ')]


def main(argv):
    title, path = argv
    body = open(path, encoding='utf-8').read() if os.path.exists(path) else ''
    if not body.strip():
        print('No alerts.')
        return 0
    api, token = os.environ['FORGEJO_API'].rstrip('/'), os.environ['TOKEN']

    def call(method, url, data=None):
        req = urllib.request.Request(api + url, method=method,
                                     data=json.dumps(data).encode() if data is not None else None,
                                     headers={'Authorization': f'token {token}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            sys.exit(f'{method} {url}: {e.code} {e.read().decode(errors="replace")[:300]}')

    q = urllib.parse.quote(title)
    found = [i for i in call('GET', f'/issues?state=open&type=issues&q={q}&limit=50') or [] if i['title'] == title]
    post = body.rstrip('\n') + f"\n\nRun: {os.environ.get('RUN_URL', '')}\n"
    if not found:
        made = call('POST', '/issues', {'title': title, 'body': post})
        print(f"Opened #{made['number']}: {made['html_url']}")
        return 0
    num = found[0]['number']
    ours = [c['body'] for c in call('GET', f'/issues/{num}/comments') or [] if '\nRun: ' in '\n' + c['body']]
    last = ours[-1] if ours else found[0]['body']
    if alerts_of(last) == alerts_of(body):
        print(f'Alerts unchanged since the last post on #{num}.')
        return 0
    call('POST', f'/issues/{num}/comments', {'body': post})
    print(f'Commented on #{num}.')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
