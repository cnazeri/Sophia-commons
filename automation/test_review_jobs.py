# Run: python3 automation/test_review_jobs.py  (a job ad the news checker turns away goes to Jobs & Volunteering, owner 2026-12-31)
from news_review import job_from_story

STORY = {'title': 'Land & Animal Teacher - Ruskin Mill Trust: Grace Garden School, Bristol',
         'excerpt': 'Grace Garden School is on an 18-acre smallholding near Bristol […]',
         'source_name': 'Biodynamic Association UK', 'source_url': 'https://www.biodynamic.org.uk/land-animal-teacher/',
         'tags': ['roundup', 'biodynamic', 'en', 'review:pending']}


def test_job_ad_becomes_a_listing():
    row = job_from_story(STORY, {'reason': 'job-ad'}, 'owner-1')
    assert row['category_id'] == 11 and row['user_id'] == 'owner-1'
    assert row['website_url'] == STORY['source_url']
    assert row['location'] == 'Bristol' and row['country'] == 'UK'
    assert '[…]' not in row['description'] and row['description'].startswith('Grace Garden School')
    assert 'biodynamic' in row['tags'] and 'review:pending' not in row['tags'] and 'en' not in row['tags']


def test_other_rejections_are_not_jobs():
    assert job_from_story(STORY, {'reason': 'off-topic'}, 'owner-1') is None
    assert job_from_story(STORY, {'reason': 'job-ad'}, None) is None


if __name__ == '__main__':
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            fn(); print('ok', name)
