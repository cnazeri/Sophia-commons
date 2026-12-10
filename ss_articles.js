// Admin > Spiritual Science articles (owner, 2026-12-09), a copy of miq_articles.js for the second blog.
// Review and publish the blog articles of spiritualscience.app, next to MistletoeIQ ("so I can work on all of
// the blogs at once"). Articles come in language pairs (English + German) that share a `pair` key;
// approving publishes both languages together. spiritualscience.app reads published rows through
// its edge function (SpiritualScience_App/site/netlify/edge-functions/ss-articles.ts), so an approved
// article is live within about two minutes. A future publish date schedules it.
// Table ss_articles: backend/migrations/RUN_THIS_2026-12-09_ss_articles.sql.
// Batch mode with a timer, one weekend a month (owner, 2026-12-09): on the first Saturday of each month
// automation/ss_drafts.py adds all of next month's articles with planned_for (Tuesday and Friday, 6:00 am
// Pacific) and its rule checks in `checks`. Approving sets publish_at = planned_for, so each article goes live
// on its own at its time. "Move planned time" changes one article's time before approving.
// Uses globals from sophia_commons_v9.js: _sb, isAdmin, esc, scNotify.

var SS_SITE = 'https://spiritualscience.app';
var SS_SUBREDDITS = ['anthroposophy', 'Waldorf'];
var SS_LANGS = { en: 'English', de: 'Deutsch' };

function _ssPath(a) { return (a.lang === 'de' ? '/de' : '') + '/blog/' + a.slug + '.html'; }

function _ssLive(a) { return a.status === 'published' && a.publish_at && new Date(a.publish_at) <= new Date(); }

function _ssWhen(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function _ssState(a) {
  if (a.status === 'returned') return 'Sent back';
  if (a.status === 'review') return 'Waiting for review';
  return _ssLive(a) ? 'Live since ' + _ssWhen(a.publish_at) : 'Scheduled for ' + _ssWhen(a.publish_at);
}

function _ssPlanned(p) {
  var t = (p.en && p.en.planned_for) || (p.de && p.de.planned_for);
  return t && new Date(t) > new Date() ? t : null;
}

function _ssHasProblem(p) {
  return [p.en, p.de].some(function (a) { return a && /^PROBLEM:/m.test(a.checks || ''); });
}

function _ssChecks(a) {
  if (!a.checks || a.status === 'published') return '';
  var bad = /^PROBLEM:/m.test(a.checks);
  var lines = a.checks.split('\n').map(function (l) {
    return '<div' + (/^PROBLEM:/.test(l) ? ' style="color:#b3261e;font-weight:600;"' : '') + '>' + esc(l) + '</div>';
  }).join('');
  return '<details class="lmeta" style="margin-top:4px;"' + (bad ? ' open' : '') + '><summary>'
    + (bad ? 'Automated checks found a problem' : 'Automated checks') + '</summary>' + lines + '</details>';
}

// -- Reddit drafts (owner, 2026-12-09): each Reddit post is due when its article goes live. The owner posts by hand. --
var _ssRows = {};

function _ssRedditLink(a, sub) {
  return 'https://www.reddit.com/r/' + sub + '/submit?type=TEXT&title=' + encodeURIComponent(a.reddit_title || '')
    + '&text=' + encodeURIComponent(a.reddit_body || '');
}

function _ssReddit(a) {
  if (!a.reddit_body) return '';
  var live = _ssLive(a);
  var when = a.reddit_planned_for;
  var state = a.reddit_posted_at ? 'Posted ' + _ssWhen(a.reddit_posted_at)
    : (when ? 'Planned for ' + _ssWhen(when) : 'Not planned yet');
  var due = !a.reddit_posted_at && when && new Date(when) <= new Date();
  var actions = '<button class="btn-sm" onclick="ssCopyReddit(\'' + a.id + '\')">Copy</button>';
  if (!a.reddit_posted_at) {
    actions += live
      ? SS_SUBREDDITS.map(function (sub) {
          return '<a class="btn-sm" href="' + _ssRedditLink(a, sub) + '" target="_blank" rel="noopener">Post to r/' + sub + '</a>';
        }).join('')
        + '<button class="btn-sm" onclick="ssRedditPosted(\'' + a.id + '\')">Mark as posted</button>'
      : '<span class="lmeta">The Post button appears once the article is live.</span>';
    actions += '<label class="lmeta" style="display:inline-flex;align-items:center;gap:6px;">move to <input type="date" id="ss-rd-' + a.id + '" style="min-height:36px;"></label>'
      + '<button class="btn-sm" onclick="ssRedditMove(\'' + a.id + '\')">Move</button>';
  }
  return '<details class="lmeta" style="margin-top:6px;"' + (due ? ' open' : '') + '><summary><b>Reddit post</b> &middot; '
    + esc(state) + (due ? ' <span style="color:#b3261e;font-weight:600;">(due now)</span>' : '') + '</summary>'
    + '<div style="margin:6px 0;padding:8px;border:1px solid #ddd;border-radius:6px;background:#fff;">'
    + '<div style="font-weight:600;margin-bottom:6px;">' + esc(a.reddit_title || '') + '</div>'
    + '<div style="white-space:pre-wrap;">' + esc(a.reddit_body) + '</div></div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' + actions + '</div></details>';
}

function _ssRedditDue(rows) {
  var now = new Date();
  return rows.filter(function (a) {
    return a.lang === 'en' && a.reddit_body && !a.reddit_posted_at && a.reddit_planned_for
      && new Date(a.reddit_planned_for) <= now && _ssLive(a);
  });
}

function ssCopyReddit(id) {
  var a = _ssRows[id];
  if (!a) return;
  var text = (a.reddit_title || '') + '\n\n' + (a.reddit_body || '');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { scNotify('Copied: title, then the post.'); },
      function () { prompt('Copy this:', text); });
  } else { prompt('Copy this:', text); }
}

function ssRedditPosted(id) {
  if (!confirm('Mark this Reddit post as posted?')) return;
  _ssUpdateRow(id, { reddit_posted_at: new Date().toISOString() }, 'Marked as posted.');
}

function ssRedditMove(id) {
  var input = document.getElementById('ss-rd-' + id);
  if (!input || !input.value) { scNotify('Pick a date first.'); return; }
  var d = new Date(input.value + 'T09:00:00');
  if (isNaN(d.getTime())) { scNotify('Pick a date first.'); return; }
  _ssUpdateRow(id, { reddit_planned_for: d.toISOString() }, 'Reddit post moved to ' + _ssWhen(d.toISOString()) + '.');
}

async function _ssUpdateRow(id, patch, okMsg) {
  if (!isAdmin()) return;
  var r = await _sb.from('ss_articles').update(patch).eq('id', id);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  scNotify(okMsg);
  loadAdminSs();
}

function _ssGroup(rows) {
  var pairs = {}, order = [];
  rows.forEach(function (a) {
    if (!pairs[a.pair]) { pairs[a.pair] = {}; order.push(a.pair); }
    pairs[a.pair][a.lang] = a;
  });
  return order.map(function (k) { return { pair: k, en: pairs[k].en || null, de: pairs[k].de || null }; });
}

function _ssLangRow(a, lang) {
  if (!a) {
    return '<div class="miq-lang miq-missing"><b>' + SS_LANGS[lang] + '</b> <span class="ltag">missing</span>'
      + ' <span class="lmeta">No ' + SS_LANGS[lang] + ' version yet. Ask for one before publishing.</span></div>';
  }
  var live = _ssLive(a);
  var links = '<a href="' + SS_SITE + '/blog/preview/' + encodeURIComponent(a.preview_token) + '" target="_blank" rel="noopener">Preview</a>'
    + (live ? ' &middot; <a href="' + SS_SITE + _ssPath(a) + '" target="_blank" rel="noopener">Open live page</a>' : '');
  return '<div class="miq-lang"><b>' + SS_LANGS[lang] + '</b> <span class="ltag">' + esc(_ssState(a)) + '</span> '
    + '<span class="ltitle">' + esc(a.title) + '</span>'
    + '<div class="lmeta" style="margin-top:4px;">' + links + '</div>'
    + _ssChecks(a)
    + (lang === 'en' ? _ssReddit(a) : '')
    + (a.status === 'returned' && a.review_note ? '<div class="lmeta" style="margin-top:4px;"><b>Your note:</b> ' + esc(a.review_note) + '</div>' : '')
    + '</div>';
}

function _ssPairCard(p) {
  var rows = [p.en, p.de].filter(Boolean);
  var anyLiveOrScheduled = rows.some(function (a) { return a.status === 'published'; });
  var allPublished = rows.every(function (a) { return a.status === 'published'; });
  var id = esc(p.pair);
  var actions = '';
  var planned = _ssPlanned(p);
  if (!allPublished && planned) {
    actions += '<span class="lmeta"><b>Planned for ' + esc(_ssWhen(planned)) + '</b></span>'
      + '<button class="btn-sm" onclick="ssApprovePlanned(\'' + id + '\')">Approve for that time</button>';
  }
  if (!allPublished) {
    actions += '<button class="btn-sm" onclick="ssApprove(\'' + id + '\')">' + (planned ? 'Publish now instead' : 'Approve and publish now') + '</button>'
      + '<label class="lmeta" style="display:inline-flex;align-items:center;gap:6px;">or on <input type="datetime-local" id="ss-when-' + id + '" style="min-height:36px;"></label>'
      + '<button class="btn-sm" onclick="ssSchedule(\'' + id + '\')">Schedule</button>'
      + (planned ? '<button class="btn-sm" onclick="ssMovePlanned(\'' + id + '\')">Move planned time</button>' : '')
      + '<button class="btn-sm" onclick="ssSendBack(\'' + id + '\')">Send back with a note</button>';
  }
  if (anyLiveOrScheduled) actions += '<button class="btn-sm" onclick="ssUnpublish(\'' + id + '\')">Unpublish</button>';
  return '<div class="lrow" id="ss-' + id + '" style="display:block;">'
    + _ssLangRow(p.en, 'en') + _ssLangRow(p.de, 'de')
    + '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' + actions + '</div></div>';
}

async function loadAdminSs() {
  var el = document.getElementById('admin-ss-list');
  if (!el || !isAdmin()) return;
  el.innerHTML = 'Loading...';
  var r = await _sb.from('ss_articles')
    .select('id,pair,lang,slug,title,status,review_note,publish_at,planned_for,checks,preview_token,created_at,reddit_title,reddit_body,reddit_planned_for,reddit_posted_at')
    .order('created_at', { ascending: false }).limit(200);
  if (r.error) { el.textContent = 'Error: ' + r.error.message; return; }
  _ssRows = {};
  (r.data || []).forEach(function (a) { _ssRows[a.id] = a; });
  var due = _ssRedditDue(r.data || []);
  var dueBox = due.length
    ? '<div style="margin:8px 0 12px;padding:10px;border:1px solid #b3261e;border-radius:8px;"><b>Reddit posts due now:</b> '
      + due.map(function (a) { return esc(a.reddit_title || a.title); }).join('; ')
      + '. Open the article below, click Copy or Post, then Mark as posted.</div>'
    : '';
  var pairs = _ssGroup(r.data || []);
  if (!pairs.length) { el.innerHTML = '<div class="empty-note">No articles yet. New drafts appear here for review.</div>'; return; }
  var waiting = pairs.filter(function (p) { return [p.en, p.de].some(function (a) { return a && a.status !== 'published'; }); });
  var done = pairs.filter(function (p) { return waiting.indexOf(p) < 0; });
  var batch = waiting.filter(function (p) { return _ssPlanned(p) && p.en && p.en.status === 'review'; });
  _ssBatch = batch.map(function (p) { return p.pair; });
  var batchBtn = batch.length
    ? '<div style="margin:8px 0 12px;"><button class="btn-sm" onclick="ssApproveBatch()">Approve this month\'s batch ('
      + batch.length + ' article' + (batch.length > 1 ? 's' : '') + ', each at its planned time)</button></div>'
    : '';
  el.innerHTML = dueBox + (waiting.length ? '<h4 style="margin:8px 0;">Waiting for you</h4>' + batchBtn + waiting.map(_ssPairCard).join('') : '')
    + (done.length ? '<h4 style="margin:16px 0 8px;">Published and scheduled</h4>' + done.map(_ssPairCard).join('') : '');
}

async function _ssUpdate(pair, patch, okMsg) {
  if (!isAdmin()) return;
  var r = await _sb.from('ss_articles').update(patch).eq('pair', pair);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  if (okMsg) scNotify(okMsg);
  loadAdminSs();
  if (typeof checkAdminPendingCounts === 'function') checkAdminPendingCounts();
}

async function _ssPairRows(pair) {
  var r = await _sb.from('ss_articles').select('lang').eq('pair', pair);
  return r.error ? [] : (r.data || []);
}

async function ssApprove(pair) {
  var rows = await _ssPairRows(pair);
  var hasDe = rows.some(function (a) { return a.lang === 'de'; });
  if (!hasDe && !confirm('This article has no German version yet. Publish the English version alone?')) return;
  if (!confirm('Publish this article on spiritualscience.app now? It goes live within about two minutes.')) return;
  var now = new Date().toISOString();
  _ssUpdate(pair, { status: 'published', publish_at: now, reddit_planned_for: now, review_note: null }, 'Published. Live on spiritualscience.app within about two minutes; its Reddit post is due now.');
}

async function ssSchedule(pair) {
  var input = document.getElementById('ss-when-' + pair);
  var when = input && input.value ? new Date(input.value) : null;
  if (!when || isNaN(when.getTime())) { scNotify('Pick a date and time first.'); return; }
  if (when <= new Date()) { scNotify('Pick a time in the future, or use Approve and publish now.'); return; }
  var rows = await _ssPairRows(pair);
  if (!rows.some(function (a) { return a.lang === 'de'; }) && !confirm('This article has no German version yet. Schedule the English version alone?')) return;
  _ssUpdate(pair, { status: 'published', publish_at: when.toISOString(), reddit_planned_for: when.toISOString(), review_note: null }, 'Scheduled for ' + _ssWhen(when.toISOString()) + ', with its Reddit post.');
}

var _ssBatch = [];

// Change one article's planned time before approving (owner, 2026-12-09). It stays waiting for review; its Reddit
// post moves with it. Uses the date and time field next to Schedule.
function ssMovePlanned(pair) {
  var input = document.getElementById('ss-when-' + pair);
  var when = input && input.value ? new Date(input.value) : null;
  if (!when || isNaN(when.getTime())) { scNotify('Pick a date and time first.'); return; }
  if (when <= new Date()) { scNotify('Pick a time in the future.'); return; }
  _ssUpdate(pair, { planned_for: when.toISOString(), reddit_planned_for: when.toISOString() },
    'Planned time moved to ' + _ssWhen(when.toISOString()) + '. It still waits for your approval.');
}

async function _ssPairFull(pair) {
  var r = await _sb.from('ss_articles').select('lang,planned_for,checks,title').eq('pair', pair);
  return r.error ? [] : (r.data || []);
}

async function ssApprovePlanned(pair) {
  var rows = await _ssPairFull(pair);
  var p = { en: rows.filter(function (a) { return a.lang === 'en'; })[0], de: rows.filter(function (a) { return a.lang === 'de'; })[0] };
  var when = _ssPlanned(p);
  if (!when) { scNotify('Its planned time has passed. Use Publish now, or Schedule a new time.'); return; }
  if (!p.de && !confirm('This article has no German version yet. Schedule the English version alone?')) return;
  if (_ssHasProblem(p) && !confirm('The automated checks found a problem in this article. Approve it anyway?')) return;
  _ssUpdate(pair, { status: 'published', publish_at: when, reddit_planned_for: when, review_note: null }, 'Approved. It goes live on ' + _ssWhen(when) + ', with its Reddit post.');
}

async function ssApproveBatch() {
  if (!isAdmin() || !_ssBatch.length) return;
  var r = await _sb.from('ss_articles').select('pair,lang,title,planned_for,checks,status').in('pair', _ssBatch);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  var pairs = _ssGroup(r.data || []);
  var ok = pairs.filter(function (p) { return _ssPlanned(p) && !_ssHasProblem(p); });
  var skipped = pairs.length - ok.length;
  if (!ok.length) { scNotify('Nothing to approve: each article has a problem flagged or its time has passed.'); return; }
  var list = ok.map(function (p) { return '- ' + (p.en || p.de).title + ': ' + _ssWhen(_ssPlanned(p)); }).join('\n');
  if (!confirm('Approve these, each to go live at its planned time?\n\n' + list
    + (skipped ? '\n\n' + skipped + ' article(s) with a flagged problem stay waiting for you.' : ''))) return;
  for (var i = 0; i < ok.length; i++) {
    var u = await _sb.from('ss_articles').update({ status: 'published', publish_at: _ssPlanned(ok[i]), reddit_planned_for: _ssPlanned(ok[i]), review_note: null }).eq('pair', ok[i].pair);
    if (u.error) { scNotify('Error: ' + u.error.message); loadAdminSs(); return; }
  }
  scNotify('Approved ' + ok.length + '. Each goes live at its planned time.');
  loadAdminSs();
  if (typeof checkAdminPendingCounts === 'function') checkAdminPendingCounts();
}

function ssSendBack(pair) {
  var note = prompt('What should change? The Saturday job reads this note and revises the article.');
  if (note === null) return;
  note = note.trim();
  if (!note) { scNotify('Add a short note so the change is clear.'); return; }
  _ssUpdate(pair, { status: 'returned', review_note: note.slice(0, 2000), publish_at: null }, 'Sent back with your note.');
}

function ssUnpublish(pair) {
  if (!confirm('Take this article off spiritualscience.app? It moves back to Waiting for review.')) return;
  _ssUpdate(pair, { status: 'review', publish_at: null }, 'Unpublished. It leaves the site within about two minutes.');
}
