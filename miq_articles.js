// Admin > MistletoeIQ articles (owner, 2026-12-09). Review and publish the blog articles of
// mistletoeiq.com. Articles come in language pairs (English + German) that share a `pair` key;
// approving publishes both languages together. mistletoeiq.com reads published rows through
// its edge function (Sophia_Care/site/netlify/edge-functions/miq-articles.ts), so an approved
// article is live within about two minutes. A future publish date schedules it.
// Table miq_articles: backend/migrations/RUN_THIS_2026-12-09_miq_articles.sql.
// Batch mode with a timer (owner, 2026-12-09): every Saturday automation/miq_drafts.py adds next week's
// articles with planned_for (Tuesday and Friday, 6:00 am Pacific) and its rule checks in `checks`.
// Approving sets publish_at = planned_for, so each article goes live on its own at its time.
// Uses globals from sophia_commons_v9.js: _sb, isAdmin, esc, scNotify.

var MIQ_SITE = 'https://mistletoeiq.com';
var MIQ_SUBREDDIT = 'MistletoeTherapies';
var MIQ_LANGS = { en: 'English', de: 'Deutsch' };

function _miqPath(a) { return (a.lang === 'de' ? '/de' : '') + '/learn/' + a.slug + '.html'; }

function _miqLive(a) { return a.status === 'published' && a.publish_at && new Date(a.publish_at) <= new Date(); }

function _miqWhen(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function _miqState(a) {
  if (a.status === 'returned') return 'Sent back';
  if (a.status === 'review') return 'Waiting for review';
  return _miqLive(a) ? 'Live since ' + _miqWhen(a.publish_at) : 'Scheduled for ' + _miqWhen(a.publish_at);
}

function _miqPlanned(p) {
  var t = (p.en && p.en.planned_for) || (p.de && p.de.planned_for);
  return t && new Date(t) > new Date() ? t : null;
}

function _miqHasProblem(p) {
  return [p.en, p.de].some(function (a) { return a && /^PROBLEM:/m.test(a.checks || ''); });
}

function _miqChecks(a) {
  if (!a.checks || a.status === 'published') return '';
  var bad = /^PROBLEM:/m.test(a.checks);
  var lines = a.checks.split('\n').map(function (l) {
    return '<div' + (/^PROBLEM:/.test(l) ? ' style="color:#b3261e;font-weight:600;"' : '') + '>' + esc(l) + '</div>';
  }).join('');
  return '<details class="lmeta" style="margin-top:4px;"' + (bad ? ' open' : '') + '><summary>'
    + (bad ? 'Automated checks found a problem' : 'Automated checks') + '</summary>' + lines + '</details>';
}

function _miqGroup(rows) {
  var pairs = {}, order = [];
  rows.forEach(function (a) {
    if (!pairs[a.pair]) { pairs[a.pair] = {}; order.push(a.pair); }
    pairs[a.pair][a.lang] = a;
  });
  return order.map(function (k) { return { pair: k, en: pairs[k].en || null, de: pairs[k].de || null }; });
}

function _miqLangRow(a, lang) {
  if (!a) {
    return '<div class="miq-lang miq-missing"><b>' + MIQ_LANGS[lang] + '</b> <span class="ltag">missing</span>'
      + ' <span class="lmeta">No ' + MIQ_LANGS[lang] + ' version yet. Ask for one before publishing.</span></div>';
  }
  var live = _miqLive(a);
  var links = '<a href="' + MIQ_SITE + '/learn/preview/' + encodeURIComponent(a.preview_token) + '" target="_blank" rel="noopener">Preview</a>'
    + (live ? ' &middot; <a href="' + MIQ_SITE + _miqPath(a) + '" target="_blank" rel="noopener">Open live page</a>' : '');
  if (live && lang === 'en') {
    var submit = 'https://www.reddit.com/r/' + MIQ_SUBREDDIT + '/submit?url=' + encodeURIComponent(MIQ_SITE + _miqPath(a))
      + '&title=' + encodeURIComponent(a.title);
    links += ' &middot; <a href="' + submit + '" target="_blank" rel="noopener">Post to r/' + MIQ_SUBREDDIT + '</a>';
  }
  return '<div class="miq-lang"><b>' + MIQ_LANGS[lang] + '</b> <span class="ltag">' + esc(_miqState(a)) + '</span> '
    + '<span class="ltitle">' + esc(a.title) + '</span>'
    + '<div class="lmeta" style="margin-top:4px;">' + links + '</div>'
    + _miqChecks(a)
    + (a.status === 'returned' && a.review_note ? '<div class="lmeta" style="margin-top:4px;"><b>Your note:</b> ' + esc(a.review_note) + '</div>' : '')
    + '</div>';
}

function _miqPairCard(p) {
  var rows = [p.en, p.de].filter(Boolean);
  var anyLiveOrScheduled = rows.some(function (a) { return a.status === 'published'; });
  var allPublished = rows.every(function (a) { return a.status === 'published'; });
  var id = esc(p.pair);
  var actions = '';
  var planned = _miqPlanned(p);
  if (!allPublished && planned) {
    actions += '<span class="lmeta"><b>Planned for ' + esc(_miqWhen(planned)) + '</b></span>'
      + '<button class="btn-sm" onclick="miqApprovePlanned(\'' + id + '\')">Approve for that time</button>';
  }
  if (!allPublished) {
    actions += '<button class="btn-sm" onclick="miqApprove(\'' + id + '\')">' + (planned ? 'Publish now instead' : 'Approve and publish now') + '</button>'
      + '<label class="lmeta" style="display:inline-flex;align-items:center;gap:6px;">or on <input type="datetime-local" id="miq-when-' + id + '" style="min-height:36px;"></label>'
      + '<button class="btn-sm" onclick="miqSchedule(\'' + id + '\')">Schedule</button>'
      + '<button class="btn-sm" onclick="miqSendBack(\'' + id + '\')">Send back with a note</button>';
  }
  if (anyLiveOrScheduled) actions += '<button class="btn-sm" onclick="miqUnpublish(\'' + id + '\')">Unpublish</button>';
  return '<div class="lrow" id="miq-' + id + '" style="display:block;">'
    + _miqLangRow(p.en, 'en') + _miqLangRow(p.de, 'de')
    + '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' + actions + '</div></div>';
}

async function loadAdminMiq() {
  var el = document.getElementById('admin-miq-list');
  if (!el || !isAdmin()) return;
  el.innerHTML = 'Loading...';
  var r = await _sb.from('miq_articles')
    .select('id,pair,lang,slug,title,status,review_note,publish_at,planned_for,checks,preview_token,created_at')
    .order('created_at', { ascending: false }).limit(200);
  if (r.error) { el.textContent = 'Error: ' + r.error.message; return; }
  var pairs = _miqGroup(r.data || []);
  if (!pairs.length) { el.innerHTML = '<div class="empty-note">No articles yet. New drafts appear here for review.</div>'; return; }
  var waiting = pairs.filter(function (p) { return [p.en, p.de].some(function (a) { return a && a.status !== 'published'; }); });
  var done = pairs.filter(function (p) { return waiting.indexOf(p) < 0; });
  var batch = waiting.filter(function (p) { return _miqPlanned(p) && p.en && p.en.status === 'review'; });
  _miqBatch = batch.map(function (p) { return p.pair; });
  var batchBtn = batch.length
    ? '<div style="margin:8px 0 12px;"><button class="btn-sm" onclick="miqApproveBatch()">Approve this week\'s batch ('
      + batch.length + ' article' + (batch.length > 1 ? 's' : '') + ', each at its planned time)</button></div>'
    : '';
  el.innerHTML = (waiting.length ? '<h4 style="margin:8px 0;">Waiting for you</h4>' + batchBtn + waiting.map(_miqPairCard).join('') : '')
    + (done.length ? '<h4 style="margin:16px 0 8px;">Published and scheduled</h4>' + done.map(_miqPairCard).join('') : '');
}

async function _miqUpdate(pair, patch, okMsg) {
  if (!isAdmin()) return;
  var r = await _sb.from('miq_articles').update(patch).eq('pair', pair);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  if (okMsg) scNotify(okMsg);
  loadAdminMiq();
  if (typeof checkAdminPendingCounts === 'function') checkAdminPendingCounts();
}

async function _miqPairRows(pair) {
  var r = await _sb.from('miq_articles').select('lang').eq('pair', pair);
  return r.error ? [] : (r.data || []);
}

async function miqApprove(pair) {
  var rows = await _miqPairRows(pair);
  var hasDe = rows.some(function (a) { return a.lang === 'de'; });
  if (!hasDe && !confirm('This article has no German version yet. Publish the English version alone?')) return;
  if (!confirm('Publish this article on mistletoeiq.com now? It goes live within about two minutes.')) return;
  _miqUpdate(pair, { status: 'published', publish_at: new Date().toISOString(), review_note: null }, 'Published. Live on mistletoeiq.com within about two minutes.');
}

async function miqSchedule(pair) {
  var input = document.getElementById('miq-when-' + pair);
  var when = input && input.value ? new Date(input.value) : null;
  if (!when || isNaN(when.getTime())) { scNotify('Pick a date and time first.'); return; }
  if (when <= new Date()) { scNotify('Pick a time in the future, or use Approve and publish now.'); return; }
  var rows = await _miqPairRows(pair);
  if (!rows.some(function (a) { return a.lang === 'de'; }) && !confirm('This article has no German version yet. Schedule the English version alone?')) return;
  _miqUpdate(pair, { status: 'published', publish_at: when.toISOString(), review_note: null }, 'Scheduled for ' + _miqWhen(when.toISOString()) + '.');
}

var _miqBatch = [];

async function _miqPairFull(pair) {
  var r = await _sb.from('miq_articles').select('lang,planned_for,checks,title').eq('pair', pair);
  return r.error ? [] : (r.data || []);
}

async function miqApprovePlanned(pair) {
  var rows = await _miqPairFull(pair);
  var p = { en: rows.filter(function (a) { return a.lang === 'en'; })[0], de: rows.filter(function (a) { return a.lang === 'de'; })[0] };
  var when = _miqPlanned(p);
  if (!when) { scNotify('Its planned time has passed. Use Publish now, or Schedule a new time.'); return; }
  if (!p.de && !confirm('This article has no German version yet. Schedule the English version alone?')) return;
  if (_miqHasProblem(p) && !confirm('The automated checks found a problem in this article. Approve it anyway?')) return;
  _miqUpdate(pair, { status: 'published', publish_at: when, review_note: null }, 'Approved. It goes live on ' + _miqWhen(when) + '.');
}

async function miqApproveBatch() {
  if (!isAdmin() || !_miqBatch.length) return;
  var r = await _sb.from('miq_articles').select('pair,lang,title,planned_for,checks,status').in('pair', _miqBatch);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  var pairs = _miqGroup(r.data || []);
  var ok = pairs.filter(function (p) { return _miqPlanned(p) && !_miqHasProblem(p); });
  var skipped = pairs.length - ok.length;
  if (!ok.length) { scNotify('Nothing to approve: each article has a problem flagged or its time has passed.'); return; }
  var list = ok.map(function (p) { return '- ' + (p.en || p.de).title + ': ' + _miqWhen(_miqPlanned(p)); }).join('\n');
  if (!confirm('Approve these, each to go live at its planned time?\n\n' + list
    + (skipped ? '\n\n' + skipped + ' article(s) with a flagged problem stay waiting for you.' : ''))) return;
  for (var i = 0; i < ok.length; i++) {
    var u = await _sb.from('miq_articles').update({ status: 'published', publish_at: _miqPlanned(ok[i]), review_note: null }).eq('pair', ok[i].pair);
    if (u.error) { scNotify('Error: ' + u.error.message); loadAdminMiq(); return; }
  }
  scNotify('Approved ' + ok.length + '. Each goes live at its planned time.');
  loadAdminMiq();
  if (typeof checkAdminPendingCounts === 'function') checkAdminPendingCounts();
}

function miqSendBack(pair) {
  var note = prompt('What should change? The Saturday job reads this note and revises the article.');
  if (note === null) return;
  note = note.trim();
  if (!note) { scNotify('Add a short note so the change is clear.'); return; }
  _miqUpdate(pair, { status: 'returned', review_note: note.slice(0, 2000), publish_at: null }, 'Sent back with your note.');
}

function miqUnpublish(pair) {
  if (!confirm('Take this article off mistletoeiq.com? It moves back to Waiting for review.')) return;
  _miqUpdate(pair, { status: 'review', publish_at: null }, 'Unpublished. It leaves the site within about two minutes.');
}
