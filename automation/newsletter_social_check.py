"""Prints reel=yes|no and x=yes|no for .github/workflows/newsletter-social.yml.

yes means this week's newsletter has been emailed (in the last 4 days) and its Instagram Reel, or its X post,
has not gone out yet. Read-only. Owner, 2026-12-05: every newsletter gets a Reel and an X post the day it goes out.
"""
import os
import sys
from datetime import datetime, timedelta, timezone

import requests

MAX_AGE = timedelta(days=4)


def main() -> None:
    url, key = os.environ['SUPABASE_URL'].rstrip('/'), os.environ['SUPABASE_SERVICE_ROLE_KEY']
    h = {'apikey': key, 'Authorization': 'Bearer ' + key}
    since = (datetime.now(timezone.utc) - MAX_AGE).isoformat()
    issues = requests.get(url + '/rest/v1/news', headers=h, timeout=30, params={
        'select': 'id,title', 'tags': 'cs.{weekly-digest}', 'emailed_at': 'gte.' + since,
        'order': 'emailed_at.desc', 'limit': '1'}).json()
    if not isinstance(issues, list):
        sys.exit(f'Could not read the newsletter: {issues}')
    if not issues:
        print('reel=no'); print('x=no')
        print("No issue emailed in the last 4 days.", file=sys.stderr)
        return
    ig_id = 'newsletter-' + issues[0]['id']

    def posted(table: str, row_id: str) -> bool:
        rows = requests.get(f'{url}/rest/v1/{table}', headers=h, timeout=30,
                            params={'select': 'status', 'id': 'eq.' + row_id}).json()
        return bool(rows) and isinstance(rows, list) and rows[0].get('status') == 'posted'

    reel_done = posted('instagram_posts', ig_id)
    x_done = posted('x_posts', 'reel-' + ig_id)
    print('reel=' + ('no' if reel_done else 'yes'))
    print('x=' + ('no' if x_done else 'yes'))
    print(f"{issues[0]['title']}: Reel {'posted' if reel_done else 'missing'}, "
          f"X {'posted' if x_done else 'missing'}", file=sys.stderr)


if __name__ == '__main__':
    main()
