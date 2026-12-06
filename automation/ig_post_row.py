"""Posts one Reel that was prepared by hand (owner, 2026-12-05: the ChatGPT plugin announcement).

The row is made beforehand in instagram_posts with status 'failed' and error 'waiting' (the table allows no draft
status), the caption and video_url (an mp4 already in the
public social bucket). Run by .github/workflows/instagram-one-off.yml, where the Instagram keys live.
Never posts a row twice: it only takes a waiting row and claims it as 'posting' first.
"""
import sys
from datetime import datetime, timezone

import requests

from instagram_post import publish, save_row, supabase

WAITING = 'waiting'   # a hand-made row ready to post


def main(post_id: str) -> None:
    url, H = supabase()
    rows = requests.get(url + '/rest/v1/instagram_posts', headers=H, timeout=30,
                        params={'select': '*', 'id': 'eq.' + post_id}).json()
    if not rows or not isinstance(rows, list):
        sys.exit(f'No instagram_posts row {post_id}.')
    row = rows[0]
    if row.get('status') != 'failed' or row.get('error') != WAITING or not row.get('video_url') or not row.get('caption'):
        sys.exit(f"Row {post_id} is {row.get('status')}, or has no video or caption: nothing posted.")
    claimed = requests.patch(url + '/rest/v1/instagram_posts', headers={**H, 'Prefer': 'return=representation'},
                             timeout=30, params={'id': 'eq.' + post_id, 'status': 'eq.failed', 'error': 'eq.' + WAITING},
                             json={'status': 'posting', 'error': None}).json()
    if not claimed:
        sys.exit('Another run already claimed it.')
    try:
        link = publish(row['video_url'], row['caption'])
    except Exception as err:
        save_row({**row, 'status': 'failed', 'error': str(err)[:500]})
        sys.exit(f'Instagram post failed: {err}')
    save_row({**row, 'status': 'posted', 'posted_url': link, 'error': None,
              'posted_at': datetime.now(timezone.utc).isoformat()})
    print('Posted: ' + link)


if __name__ == '__main__':
    main(sys.argv[1])
