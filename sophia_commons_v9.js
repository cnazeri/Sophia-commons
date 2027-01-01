// ══════════════════════════════════════════
//  SOPHIA COMMONS v9 - Frontend Application
//  Backend: Supabase (see /backend/README.md)
// ══════════════════════════════════════════

let signedIn = false, username = '';
let previousSection = 'home';
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function sbReady() { return typeof _sb !== 'undefined' && _sb !== null; }

// Event types (events.event_type) as translated words. An unknown type shows as "Other", never the raw value.
var EVENT_TYPE_LABELS = {
  workshop: ['org.type_workshop', 'Workshop or course'], conference: ['org.type_conference', 'Conference'],
  study_group: ['org.type_study_group', 'Study group'], festival: ['org.type_festival', 'Festival'],
  retreat: ['org.type_retreat', 'Retreat'], lecture: ['org.type_lecture', 'Lecture'],
  performance: ['org.type_performance', 'Performance'], first_class: ['firstclass.tag', 'Blue card admission'],
  other: ['org.type_other', 'Other']
};
function eventTypeLabel(type) {
  var k = EVENT_TYPE_LABELS[String(type || '').toLowerCase().replace(/ /g, '_')] || EVENT_TYPE_LABELS.other;
  return t(k[0], k[1]);
}
// Calendar rows carry either an event type or a curated category name (eurythmy, community, festival...):
// types get their translated label, category names keep their own words
function _evCatLabel(cat) {
  var c = String(cat || 'event');
  var label = EVENT_TYPE_LABELS[c.toLowerCase().replace(/ /g, '_')] ? eventTypeLabel(c) : c.replace(/_/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function captureCurrentSection(excludeId) {
  var activeSec = document.querySelector('.pagesec.active');
  if (activeSec && activeSec.id !== 'sec-' + excludeId) {
    previousSection = activeSec.id.replace('sec-', '');
  }
}

// ══════════════════════════════════════════
//  DETAIL VIEW SYSTEM
//  Rich individual pages for every listing,
//  event, news article, and directory entry.
// ══════════════════════════════════════════

// Record how deep we are in in-app history, so the on-page Back button can use the real
// browser history (keeps Back/Forward and the URL in sync) without ever leaving the site.
// Also keeps the reader's language in the address: in German, opening an event goes to /de/event/<id>
// (the address decides the language, see i18n.js).
function _langUrl(url) {
  if (typeof url !== 'string' || typeof SC_I18N === 'undefined' || !SC_I18N.urlLang) return url;
  var lang = SC_I18N.getLang();
  return lang !== 'en' && SC_I18N.urlLang(url) === 'en' ? SC_I18N.langPath(url, lang) || url : url;
}
(function() {
  var origPush = history.pushState.bind(history);
  var origReplace = history.replaceState.bind(history);
  history.pushState = function(state, title, url) {
    var depth = (history.state && history.state.depth) || 0;
    var st = Object.assign({}, state || {}, { depth: depth + 1 });
    return origPush(st, title, _langUrl(url));
  };
  history.replaceState = function(state, title, url) { return origReplace(state, title, _langUrl(url)); };
})();

function goBack() {
  if (history.state && history.state.depth > 0) { history.back(); return; }
  showSec(previousSection || 'home');
}

// Show a detail page by type and Supabase ID
async function showDetail(type, id, skipPush) {
  captureCurrentSection('detail');

  var container = document.getElementById('detail-content');
  container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted);">' + t('detail.loading') + '</div>';
  showSec('detail', true);
  // The event page stands on its own, without the side panels or site menu (owner, 2026-11-03)
  document.body.classList.toggle('ev-focus', type === 'event');

  // Push SEO-friendly detail URL
  if (!skipPush) {
    var detailPaths = { directory: '/listing/', event: '/event/', news: '/article/', listing: '/classified/', channel: '/channel/' };
    var prefix = detailPaths[type];
    if (prefix) {
      var path = prefix + id;
      if (window.location.pathname !== path) {
        history.pushState({ type: 'detail', detailType: type, detailId: id }, '', path);
      }
    }
  }

  if (!sbReady()) {
    container.innerHTML = renderOfflineDetail(type, id);
    return;
  }

  try {
    if (type === 'channel') {
      await renderChannelPage(container, id);
      return;
    }
    if (type === 'directory') {
      // Opened by its readable address (/listing/waldorf-school-of-lexington) or by its id (owner, 2026-11-05)
      var byId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      // Every column except email and phone: those come one listing at a time from listing_contact() (2026-12-01)
      var { data, error } = await _sb.from('directory_entries')
        .select('id, slug, organization_name, description, category, website_url, location, country, tags, is_verified, status, created_at, updated_at, address, latitude, longitude, city, region, badges, claimed_by, photo_url, photo_credit, facebook_url, user_id').eq(byId ? 'id' : 'slug', id).single();
      if (error || !data) { container.innerHTML = renderNotFound(); return; }
      container.innerHTML = renderDirectoryDetail(data);
      _loadContactButtons(data.id);
      var lpath = _listingPath(data);
      var barePath = location.pathname.replace(/^\/(de|es|ru)(?=\/)/, '');
      if (barePath === '/listing/' + id && barePath !== lpath) {
        history.replaceState({ type: 'detail', detailType: 'directory', detailId: data.id }, '', lpath + location.search);
      }
      updateSEOMeta(data.organization_name + ' | Sophia Commons', (data.description || '').substring(0, 160), lpath);
      _injectDirectorySEO(data);
      loadRelatedDirectory(data.category, data.id);
      if (typeof loadListingEvents === 'function') loadListingEvents(data);
      _loadListingChannels(data);
      // Use the listing's id, not the readable address: comments and views are stored by id (fixed 2026-11-20)
      loadComments('directory', data.id);
      _trackView('directory', data.id);
      if (typeof scSaveMount === 'function') scSaveMount('directory', data.id);
    } else if (type === 'event') {
      var { data, error } = await _sb.from('events')
        .select('*').eq('id', id).maybeSingle();
      if (!data) data = await _getUnlistedEvent(id);
      if (!data) { container.innerHTML = renderNotFound(); return; }
      container.innerHTML = renderEventDetail(data);
      _initEventSignup(data);
      if (typeof initEventShareKit === 'function') initEventShareKit(data);
      if (data.status === 'pending') _setRobots('noindex');   // shared by link only, not for search engines
      updateSEOMeta(data.title + ' | Sophia Commons Events', (data.description || '').substring(0, 160), '/event/' + id);
      _injectEventSEO(data);
      loadRelatedEvents(data.category_id, data.id);
      _loadNextFromOrganizer(data);
      _loadEventHost(data);
      loadComments('event', id);
      _trackView('event', id);
      if (typeof scSaveMount === 'function') scSaveMount('event', data.id);
    } else if (type === 'news') {
      var { data, error } = await _sb.from('news')
        .select('*').eq('id', id).single();
      if (error || !data) { container.innerHTML = renderNotFound(); return; }
      container.innerHTML = renderNewsDetail(data);
      updateSEOMeta(data.title + ' | Sophia Commons News', (data.excerpt || data.body || '').substring(0, 160), '/article/' + id);
      _injectNewsSEO(data);
      loadComments('news', id);
      _trackView('news', id);
      if (typeof scSaveMount === 'function') scSaveMount('news', data.id);
    } else if (type === 'listing') {
      var { data, error } = await _sb.from('listings')
        .select('*, profiles(username), categories(name,slug)')
        .eq('id', id).single();
      if (error || !data) { container.innerHTML = renderNotFound(); return; }
      container.innerHTML = renderListingDetail(data);
      updateSEOMeta(data.title + ' | Sophia Commons Marketplace', (data.description || '').substring(0, 160), '/classified/' + id);
      _injectListingSEO(data);
      loadComments('listing', id);
      _trackView('listing', id);
      if (typeof scSaveMount === 'function') scSaveMount('listing', data.id);
    } else {
      container.innerHTML = renderNotFound();
    }
  } catch(e) {
    console.warn('Detail load error:', e);
    container.innerHTML = renderNotFound();
  }
}

// Show a detail page from static data (no Supabase ID needed)
function showStaticDetail(data) {
  captureCurrentSection('detail');
  var container = document.getElementById('detail-content');
  container.innerHTML = renderStaticDetail(data);
  showSec('detail');
  document.body.classList.remove('ev-focus');
}

// ── RENDERERS ──

function renderDirectoryDetail(d) {
  var badges = '';
  if (d.is_verified) badges += '<span class="detail-badge verified">' + t('detail.verified') + '</span>';
  if ((d.badges || []).indexOf('featured') !== -1) badges += '<span class="detail-badge highlight">' + esc(t('dir.highlighted', 'Highlighted')) + '</span>';
  if (d.category) badges += '<span class="detail-badge category">' + esc(_catLabel(d.category)) + '</span>';

  var meta = '';
  if (d.location) meta += '<span>&#128205; ' + esc(d.location) + '</span>';
  if (d.country) meta += '<span>&#127758; ' + esc(d.country) + '</span>';

  var tags = '';
  if (d.tags && d.tags.length) {
    tags = '<div style="margin-top:12px;">' + d.tags.map(function(tg) {
      return '<a class="dir-tag" href="#" onclick="filterByTag(\'' + escJs(tg) + '\');return false;">' + esc(tg) + '</a>';
    }).join('') + '</div>';
  }

  var actions = '';
  if (d.website_url) actions += '<a class="btn-primary-detail" href="' + escUrl(d.website_url) + '" target="_blank">' + t('detail.visit_website') + ' &#8599;</a>';
  actions += '<span id="contact-actions"></span>';   // "Show email" / "Show phone", filled by _loadContactButtons
  // Set by the link checks when the site failed three checks in a row (2026-11-10)
  if (d.website_url && (d.badges || []).indexOf('website_down') !== -1)
    actions += '<p class="detail-note">' + esc(t('dir.website_down', 'This website did not respond to our recent checks. It may have moved or closed.')) + '</p>';

  var pic = d.photo_url ? '<figure class="detail-pic' + (d.photo_url.indexOf('#contain') !== -1 ? ' is-logo' : '') + '"><img src="' + escUrl(_imgSized(d.photo_url.split('#')[0], 720)) + '" alt="' + esc(d.organization_name) + '" loading="lazy">'
    + (d.photo_credit
        // Wikimedia Commons photos: "Author, License, via Wikimedia Commons|<file page>"
        ? '<figcaption>' + esc(t('dir.photo', 'Photo')) + ': <a href="' + escUrl(d.photo_credit.split('|')[1] || '') + '" target="_blank" rel="noopener">' + esc(d.photo_credit.split('|')[0]) + '</a></figcaption>'
        : (d.website_url ? '<figcaption>' + esc(t('dir.pic_credit', 'Image from')) + ' <a href="' + escUrl(d.website_url) + '" target="_blank" rel="noopener">' + esc(d.website_url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')) + '</a></figcaption>' : '')) + '</figure>' : '';
  return _listingTrail(d)
    + '<div class="detail-hero">'
    + pic
    + badges
    + '<h1>' + esc(d.organization_name) + '</h1>'
    + '<div class="detail-meta">' + meta + '</div>'
    + '<div class="detail-body" style="white-space:pre-line;">' + esc(d.description || t('detail.no_description')) + '</div>'
    + tags
    + '<div class="detail-actions">' + actions + '</div>'
    + '</div>'
    + '<div class="detail-sidebar"><h4>' + t('detail.quick_facts') + '</h4>'
    + '<p><strong>' + t('detail.category') + ':</strong> ' + esc(d.category ? _catLabel(d.category) : t('common.general')) + '</p>'
    + (d.address ? '<p><strong>' + t('detail.address') + ':</strong> ' + esc(d.address) + '</p>' : '')
    + (d.location ? '<p><strong>' + t('detail.location') + ':</strong> ' + esc(d.location) + '</p>' : '')
    + (d.country ? '<p><strong>' + t('detail.country') + ':</strong> ' + esc(d.country) + '</p>' : '')
    + '<div id="contact-facts"></div>'
    + (d.website_url ? '<p><strong>' + t('detail.website') + ':</strong> <a style="overflow-wrap:anywhere" href="' + escUrl(d.website_url) + '" target="_blank">' + esc(d.website_url.replace('https://','').replace('http://','')) + '</a></p>' : '')
    + (d.facebook_url ? '<p><strong>Facebook:</strong> <a href="' + escUrl(d.facebook_url) + '" target="_blank" rel="noopener">' + esc(d.facebook_url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')) + '</a></p>' : '')
    + '<p><strong>' + t('detail.status') + ':</strong> ' + (d.is_verified ? '<span style="color:var(--sage);font-weight:700;">&#10003; ' + t('detail.verified') + '</span>' : t('detail.listed')) + '</p>'
    + (d.updated_at ? '<p class="detail-updated"><strong>' + esc(t('detail.updated', 'Last updated')) + ':</strong> ' + esc(localDate(d.updated_at, { month: 'long', year: 'numeric' })) + '</p>' : '')
    + _suggestFixLink(d)
    + (signedIn ? '<button class="btn-report" onclick="openReportModal(\'directory\',\'' + d.id + '\')">' + t('report.flag_btn') + '</button>' : '')
    + (typeof claimBoxHtml === 'function' ? claimBoxHtml(d) : '')
    + (typeof badgeBoxHtml === 'function' ? badgeBoxHtml(d) : '')
    + '</div>'
    + '<div id="listing-events"></div>'
    + _nlCardHtml('listing')
    + renderCommentsSection('directory', d.id)
    + '<div id="related-listings"></div>';
}

// A listing's address: /listing/<slug> once it has one, else /listing/<uuid> (same as listingPath in automation/seo_html.mjs)
function _listingPath(d) { return '/listing/' + encodeURIComponent(d.slug || d.id); }

// Trail above a listing: Directory > Country > City (owner, 2026-11-05). Same links as the page search
// engines get (automation/seo_html.mjs listingPage); the city page lists whatever is there.
function _listingTrail(d) {
  var c = String(d.country || '').trim();
  if (!c || c === 'Online' || c === 'International') return '';
  var cSlug = _citySlug(COUNTRY_LABEL[c] || c), city = String(d.city || '').trim(), cityKey = _citySlug(city);
  var link = function (href, label, js) { return '<a href="' + href + '" onclick="' + js + ';return false;">' + esc(label) + '</a>'; };
  return '<nav class="listing-trail" aria-label="' + esc(t('detail.trail', 'Where this is')) + '">'
    + link('/directory', t('detail.trail_directory', 'Directory'), "showSec('directory')") + ' &rsaquo; '
    + link('/country/' + cSlug, COUNTRY_LABEL[c] || c, "showPlace(null,'" + escJs(cSlug) + "')")
    + (cityKey ? ' &rsaquo; ' + link('/country/' + cSlug + '/' + cityKey, city, "showPlace(null,'" + escJs(cSlug) + "',false,'" + escJs(cityKey) + "')") : '')
    + '</nav>';
}

// "Suggest a fix": an email to the editor with the listing named, no account needed (owner, 2026-11-04)
function _suggestFixLink(d) {
  var subj = 'Fix for listing: ' + (d.organization_name || '');
  var body = 'Listing: https://sophiacommons.org' + _listingPath(d) + '\n\nWhat should change?\n\n';
  return '<p class="detail-fix"><a href="mailto:hello@sophiacommons.org?subject=' + encodeURIComponent(subj) + '&amp;body=' + encodeURIComponent(body) + '">'
    + esc(t('detail.suggest_fix', 'Something wrong or out of date? Suggest a fix')) + '</a></p>';
}

// ── Add an event to Google, Outlook or Apple calendars ──
var _calEventStore = {};
function _calRange(ev) {
  var start = new Date(ev.start_date);
  var end = ev.end_date ? new Date(ev.end_date) : new Date(start.getTime() + 90 * 60000);   // no end time: assume 90 minutes
  if (ev.is_all_day) {
    var s0 = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
    var e0 = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) + 86400000); // end date is exclusive
    return { start: s0, end: e0, allDay: true };
  }
  if (end <= start) end = new Date(start.getTime() + 90 * 60000);
  return { start: start, end: end, allDay: false };
}
function _calStamp(d, allDay) {
  var iso = d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return allDay ? iso.slice(0, 8) : iso;            // 20261108 or 20261108T170000Z
}
function _calWhere(ev) {
  var place = [ev.location_name, ev.address, ev.city, ev.country].filter(Boolean).join(', ');
  return place || (ev.online_url || '');
}
function _calDetails(ev) {
  var parts = [String(ev.description || '').slice(0, 1500)];
  if (ev.online_url) parts.push('Join: ' + ev.online_url);
  if (ev.ticket_url) parts.push('Sign up / tickets: ' + ev.ticket_url);
  parts.push('Sophia Commons: https://sophiacommons.org/event/' + ev.id);
  return parts.filter(Boolean).join('\n\n');
}
function calendarLinks(ev) {
  var r = _calRange(ev), q = encodeURIComponent;
  var google = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + q(ev.title)
    + '&dates=' + _calStamp(r.start, r.allDay) + '/' + _calStamp(r.end, r.allDay)
    + '&details=' + q(_calDetails(ev)) + '&location=' + q(_calWhere(ev));
  var msParams = 'subject=' + q(ev.title) + '&body=' + q(_calDetails(ev)) + '&location=' + q(_calWhere(ev))
    + (r.allDay
      ? '&startdt=' + r.start.toISOString().slice(0, 10) + '&enddt=' + r.end.toISOString().slice(0, 10) + '&allday=true'
      : '&startdt=' + q(r.start.toISOString()) + '&enddt=' + q(r.end.toISOString()));
  return {
    google: google,
    outlook: 'https://outlook.live.com/calendar/0/action/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&' + msParams,
    office: 'https://outlook.office.com/calendar/0/action/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&' + msParams
  };
}
function _icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
function _icsFold(line) {
  var out = [], l = line;
  while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); }
  out.push(l);
  return out.join('\r\n');
}
function downloadEventIcs(id) {
  var ev = _calEventStore[id];
  if (!ev) return;
  var r = _calRange(ev);
  var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sophia Commons//Events//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:' + ev.id + '@sophiacommons.org', 'DTSTAMP:' + _calStamp(new Date(), false),
    (r.allDay ? 'DTSTART;VALUE=DATE:' : 'DTSTART:') + _calStamp(r.start, r.allDay),
    (r.allDay ? 'DTEND;VALUE=DATE:' : 'DTEND:') + _calStamp(r.end, r.allDay),
    'SUMMARY:' + _icsText(ev.title), 'DESCRIPTION:' + _icsText(_calDetails(ev)), 'LOCATION:' + _icsText(_calWhere(ev)),
    'URL:https://sophiacommons.org/event/' + ev.id, 'END:VEVENT', 'END:VCALENDAR'];
  var blob = new Blob([lines.map(_icsFold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = String(ev.title || 'event').replace(/[^\w\- ]+/g, '').trim().slice(0, 60).replace(/\s+/g, '-') + '.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function() { URL.revokeObjectURL(a.href); }, 2000);
}
function _calButtonsHtml(ev) {
  _calEventStore[ev.id] = ev;
  var L = calendarLinks(ev);
  return '<div class="cal-add"><span class="cal-add-label">' + t('event_detail.add_to_calendar', 'Add to calendar') + ':</span>'
    + '<a href="' + escUrl(L.google) + '" target="_blank" rel="noopener">Google</a>'
    + '<a href="' + escUrl(L.outlook) + '" target="_blank" rel="noopener">Outlook.com</a>'
    + '<a href="' + escUrl(L.office) + '" target="_blank" rel="noopener">Microsoft 365</a>'
    + '<a href="#" onclick="downloadEventIcs(\'' + esc(ev.id) + '\');return false;">' + t('event_detail.apple_ics', 'Apple / other (.ics)') + '</a></div>';
}

// A pending (not yet approved) event opens by its link through get_event(); before that function exists
// the call fails and the page shows "not found", as it always did for events that are not listed.
async function _getUnlistedEvent(id) {
  try {
    var r = await _sb.rpc('get_event', { p_id: id });
    return r && !r.error && r.data && r.data[0] ? r.data[0] : null;
  } catch (e) { return null; }
}

// Times on the page are in the visitor's time zone; when the event's own zone differs, also show its local time
function _eventZoneLine(ev) {
  if (!ev.timezone || ev.is_all_day) return '';
  var mine = '';
  try { mine = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
  if (!mine || mine === ev.timezone) return '';
  var at;
  try { at = new Date(ev.start_date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: ev.timezone }); } catch (e) { return ''; }
  return '<p><strong>' + esc(t('org.local_time', 'Local time at the event')) + ':</strong> ' + esc(at) + ' (' + esc(ev.timezone.replace(/_/g, ' ')) + ')</p>';
}

// In person, online, or both (owner, 2026-11-16). "Both" is an online event that also has a real venue or
// street address. A city alone does not count when the venue says Online/Zoom: imported online events often
// carry the host's home city. Keep in step with eventMode() in automation/seo_html.mjs.
var EV_ONLINE_VENUE = /^\s*(online|virtual|zoom|youtube|webinar|live ?stream)/i;
function _eventMode(ev) {
  if (!ev || !ev.is_online) return 'place';
  var venue = ev.location_name && !EV_ONLINE_VENUE.test(ev.location_name);
  return ev.address || venue || (!ev.location_name && ev.city) ? 'both' : 'online';
}
function _eventModeLabel(mode) {
  return mode === 'both' ? t('event_detail.hybrid', 'In person and online')
    : mode === 'online' ? t('event_detail.online', 'Online') : t('org.in_person', 'In person');
}
// Venue, street, city, region, country: each once, without the "Online" placeholder venue
function _eventPlaceText(ev) {
  var seen = {};
  return [ev.location_name, ev.address, ev.city, ev.region, ev.country].filter(function (v) {
    var k = String(v || '').trim().toLowerCase();
    if (!k || seen[k] || EV_ONLINE_VENUE.test(k)) return false;
    seen[k] = true; return true;
  }).join(', ');
}
// Short place for event lists: "Online", "Chestnut Ridge, USA", or "Chestnut Ridge, USA + Online"
function _eventWhereShort(ev) {
  var mode = _eventMode(ev), online = t('event_detail.online', 'Online');
  if (mode === 'online') return online;
  var p = [ev.city, ev.country].filter(Boolean).join(', ') || ev.location_name || '';
  return mode === 'both' ? (p ? p + ' + ' + online : _eventModeLabel(mode)) : p;
}

function renderEventDetail(ev) {
  var d = new Date(ev.start_date);
  var mode = _eventMode(ev), placeText = mode === 'online' ? '' : _eventPlaceText(ev);
  var endStr = ev.end_date ? localDate(ev.end_date, {weekday:'long', month:'long', day:'numeric', year:'numeric'}) : '';
  var dateStr = localDate(ev.start_date, {weekday:'long', month:'long', day:'numeric', year:'numeric'});
  // Times are in the visitor's own time zone, so name it: "05:00 PM - 06:15 PM EST"
  var hm = {hour:'2-digit', minute:'2-digit'}, hmz = {hour:'2-digit', minute:'2-digit', timeZoneName:'short'};
  var sameDayEnd = !ev.is_all_day && ev.end_date && _localDay(ev.end_date) === _localDay(ev.start_date);
  var timeStr = ev.is_all_day ? t('event_detail.all_day')
    : sameDayEnd ? d.toLocaleTimeString('en-US', hm) + ' - ' + new Date(ev.end_date).toLocaleTimeString('en-US', hmz)
      : d.toLocaleTimeString('en-US', hmz);
  var typeLabel = eventTypeLabel(ev.event_type);

  var badges = '';
  if (ev.featured) badges += '<span class="detail-badge category">' + t('event_detail.featured') + '</span>';
  if (ev.event_type) badges += '<span class="detail-badge type">' + esc(typeLabel) + '</span>';
  if (ev.is_free) badges += '<span class="detail-badge free">' + t('event_detail.free') + '</span>';
  badges += '<span class="detail-badge type ev-mode">' + esc(_eventModeLabel(mode)) + '</span>';
  // Written in another language: English readers get the English version first, the original below (owner, 2026-11-19)
  var foreign = _evForeign(ev), showEn = foreign && ev.title_en && _homeEnglish();
  if (foreign) badges += '<span class="detail-badge type ev-lang-badge">' + esc(_evLangText(ev)) + '</span>';
  var langName = foreign ? _langName(ev.lang) : '';

  var meta = '';
  meta += '<span>&#128197; ' + esc(dateStr) + '</span>';
  if (endStr && endStr !== dateStr) meta += '<span>to ' + esc(endStr) + '</span>';
  meta += '<span>&#128336; ' + esc(timeStr) + '</span>';
  if (mode === 'online') meta += '<span>&#127760; ' + esc(t('event_detail.online', 'Online')) + '</span>';
  else if (ev.city || ev.country) meta += '<span>&#128205; ' + esc([ev.city, ev.country].filter(Boolean).join(', ')) + (mode === 'both' ? ' + ' + esc(t('event_detail.online', 'Online')) : '') + '</span>';
  if (ev.organizer_name) meta += '<span>&#127915; ' + esc(ev.organizer_name) + '</span>';

  // Zoom meetings: show the meeting ID and passcode plainly (owner, 2026-10-29)
  var zoom = '';
  var zid = String(ev.online_url || '').match(/zoom\.us\/j\/(\d{9,11})/);
  if (zid) {
    var pc = String(ev.description || '').match(/pass(?:code|word)\s*[:=]\s*(\S+)/i);
    var mid = zid[1].replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1 $2 $3');
    zoom = '<div class="zoom-box"><div class="zoom-h">' + esc(t('event_detail.zoom_details', 'Zoom details')) + '</div>'
      + '<div>' + esc(t('event_detail.zoom_id', 'Meeting ID')) + ': <strong>' + esc(mid) + '</strong></div>'
      + (pc ? '<div>' + esc(t('event_detail.zoom_passcode', 'Passcode')) + ': <strong>' + esc(pc[1].replace(/[.,;]+$/, '')) + '</strong></div>' : '')
      + '<div><a href="' + escUrl(ev.online_url) + '" target="_blank" rel="noopener">' + esc(t('events.join_zoom', 'Join on Zoom')) + ' &#8599;</a></div></div>';
  }

  // Sign-up forms (Google Forms etc.) are not ticket shops
  var isForm = /forms\.gle|docs\.google\.com\/forms|forms\.office\.com|typeform|jotform/i.test(ev.ticket_url || '');
  var ticketA = ev.ticket_url ? '<a class="btn-primary-detail" href="' + escUrl(ev.ticket_url) + '" target="_blank" rel="noopener">' + (isForm ? t('event_detail.sign_up', 'Sign up to attend') : t('event_detail.get_tickets')) + ' &#8599;</a>' : '';
  var joinA = ev.online_url ? '<a class="btn-primary-detail" href="' + escUrl(ev.online_url) + '" target="_blank" rel="noopener">' + t('event_detail.join_online') + ' &#8599;</a>' : '';
  // Registration comes first, next to the facts: our own form, else the ticket or join link
  var reg = '';
  if (ev.signup_enabled) reg = '<div id="ev-signup" class="ev-signup"></div>';
  else if (ticketA || joinA) reg = '<div class="ev-signup ev-reg-links"><h3>' + esc(t('event_detail.register', 'How to attend')) + '</h3>' + _eventDonateNote(ev) + '<div class="detail-actions">' + ticketA + joinA + '</div></div>';
  var actions = (ev.signup_enabled ? ticketA + joinA : '')
    + (ev.organizer_url ? '<a class="btn-secondary-detail" href="' + escUrl(ev.organizer_url) + '" target="_blank" rel="noopener">' + t('event_detail.organizer_website') + '</a>' : '')
    + (ev.donation_url && /^https?:\/\//i.test(ev.donation_url) ? '<a class="btn-secondary-detail" href="' + escUrl(ev.donation_url) + '" target="_blank" rel="noopener">' + esc(t('event_detail.donate', 'Donate')) + ' &#8599;</a>' : '');
  var price = (ev.ticket_price ? '<p><strong>' + esc(t('org.price', 'Price')) + ':</strong> ' + esc(t('event_detail.ticket_price').replace('${price}', ev.ticket_price)) + '</p>' : '')
    + (ev.price_text ? '<p><strong>' + esc(t('org.price', 'Price')) + ':</strong> ' + esc(ev.price_text) + '</p>' : '');

  var img = ev.image_url && /^https:\/\//.test(ev.image_url)
    ? '<figure class="detail-img"><img src="' + escUrl(_imgSized(ev.image_url, 900)) + '" alt="" decoding="async"></figure>' : '';

  var me = window._supabaseUser;
  var pendingNote = ev.status === 'pending' && me && (me.id === ev.user_id || isAdmin())
    ? '<p class="ev-pending-note" role="note">' + esc(t('org.unlisted_note', 'Private event: it is not on the public calendar. Only people with the link or QR code can open it.')) + '</p>' : '';
  return '<div class="detail-hero ev-hero">'
    + pendingNote
    + img
    + badges
    + '<h1>' + esc(showEn ? ev.title_en : ev.title) + '</h1>'
    + (showEn ? '<p class="ev-translated">' + esc(t('event_detail.translated_from', 'Translated from {lang}. Original title:').replace('{lang}', langName + (ev.country ? ' (' + ev.country + ')' : ''))) + ' <span lang="' + esc(ev.lang) + '">' + esc(ev.title) + '</span></p>' : '')
    + '<div class="detail-meta">' + meta + '</div>'
    + '</div>'
    + '<div id="ev-next"></div>'
    // Left: how to attend, sign-ups and the description; right: the event details (owner, 2026-11-19: no empty gap)
    + '<div class="ev-reg"><div class="ev-main">' + reg
    + '<div id="ev-signups-list"></div>'
    + '<div class="detail-hero ev-about">'
    + (ev.description ? '<h2>' + esc(t('event_detail.about', 'About this event')) + '</h2><div class="detail-body" style="white-space:pre-line;">' + _linkify(esc(showEn && ev.description_en ? ev.description_en : ev.description)) + '</div>' : '')
    + (showEn && ev.description_en && ev.description ? '<details class="ev-orig"><summary>' + esc(t('event_detail.original_text', 'Original text ({lang})').replace('{lang}', langName)) + '</summary><div class="detail-body" lang="' + esc(ev.lang) + '" style="white-space:pre-line;">' + _linkify(esc(ev.description)) + '</div></details>' : '')
    + zoom
    + (actions ? '<div class="detail-actions">' + actions + '</div>' : '')
    + '<div id="ev-share"></div>'
    + '</div>'
    + '</div>'
    + '<div class="detail-sidebar ev-facts"><h4>' + t('event_detail.title') + '</h4>'
    + '<p><strong>' + t('event_detail.date') + ':</strong> ' + esc(dateStr) + '</p>'
    + '<p><strong>' + t('event_detail.time') + ':</strong> ' + esc(timeStr) + '</p>'
    + _eventZoneLine(ev)
    + '<p><strong>' + esc(t('event_detail.attendance', 'Attendance')) + ':</strong> ' + esc(_eventModeLabel(mode)) + '</p>'
    + (placeText ? '<p><strong>' + esc(t('event_detail.where', 'Where')) + ':</strong> ' + esc(placeText) + '</p>' : '')
    + (ev.organizer_name ? '<p><strong>' + t('event_detail.organizer') + ':</strong> ' + esc(ev.organizer_name) + '</p>' : '')
    + '<div id="ev-host"></div>'
    + price
    + _calButtonsHtml(ev)
    + '<p class="ev-nl-link"><a href="#nl-card" onclick="var c=document.getElementById(\'nl-card\');if(c){c.scrollIntoView({behavior:\'smooth\',block:\'center\'});var i=document.getElementById(\'dt-nl-email\');if(i)i.focus({preventScroll:true});}return false;">&#9993; ' + esc(t('newsletter.event_link', 'Get events like this by email')) + '</a></p>'
    + (signedIn ? '<button class="btn-report" onclick="openReportModal(\'event\',\'' + ev.id + '\')">' + t('report.flag_btn') + '</button>' : '')
    + '</div>'
    + '</div>'
    + _nlCardHtml('event')
    + renderCommentsSection('event', ev.id)
    + '<div id="related-listings"></div>';
}

// A past event's page still gets visits from search: point people to what the same organizer has
// coming up next (owner, 2026-11-13). Same listing first, else the same organizer name.
async function _loadNextFromOrganizer(ev) {
  var box = document.getElementById('ev-next');
  if (!box || !sbReady() || !ev) return;
  if (new Date(ev.end_date || ev.start_date).getTime() > Date.now()) return;
  if (!ev.directory_entry_id && !ev.organizer_name) return;
  try {
    var q = _sb.from('events').select('id, title, start_date, location_name, address, city, country, is_online')
      .in('status', ['upcoming', 'ongoing']).gte('start_date', new Date().toISOString()).neq('id', ev.id)
      .order('start_date', { ascending: true }).limit(3);
    q = ev.directory_entry_id ? q.eq('directory_entry_id', ev.directory_entry_id) : q.eq('organizer_name', ev.organizer_name);
    var r = await q;
    var rows = (r && r.data) || [];
    var who = ev.organizer_name || t('event_detail.this_organizer', 'this organizer');
    box.innerHTML = '<div class="ev-next" role="note"><p class="ev-next-h">' + esc(t('event_detail.past_note', 'This event has already taken place.')) + '</p>'
      + (rows.length
        ? '<p>' + esc(t('event_detail.next_from', 'Coming up next from {org}:').replace('{org}', who)) + '</p><ul>'
          + rows.map(function(x) {
              var where = _eventWhereShort(x);
              return '<li><a href="/event/' + esc(x.id) + '" onclick="showDetail(\'event\',\'' + escJs(x.id) + '\');return false;">' + esc(x.title) + '</a> <span class="ev-next-when">'
                + esc(localDate(x.start_date, { month: 'short', day: 'numeric', year: 'numeric' })) + (where ? ' &middot; ' + esc(where) : '') + '</span></li>';
            }).join('') + '</ul>'
        : '<p><a href="/events" onclick="showSec(\'events\');return false;">' + esc(t('event_detail.see_upcoming', 'See upcoming events on the calendar')) + ' &rarr;</a></p>')
      + '</div>';
  } catch (e) { /* the note is extra; the page works without it */ }
}

// A listing's own YouTube channel(s), linking to their channel pages (owner, 2026-11-23: a branch's place and its
// channel are connected to each other)
async function _loadListingChannels(d) {
  var anchor = document.getElementById('listing-events');
  if (!anchor || !d || !sbReady()) return;
  try {
    var r = await _sb.from('youtube_channels').select('slug, name').eq('directory_entry_id', d.id).eq('active', true);
    var rows = (r && !r.error && r.data) || [];
    if (!rows.length) return;
    var all = await _ytFetchLatest();
    var html = rows.map(function (c) {
      var ch = all.filter(function (x) { return x.slug === c.slug; })[0] || c;
      return '<a class="ev-host" href="/channel/' + encodeURIComponent(c.slug) + '" onclick="showDetail(\'channel\',\'' + escJs(c.slug) + '\');return false;">'
        + (ch.avatar_url ? '<img src="' + escUrl(ch.avatar_url) + '" alt="" loading="lazy" style="border-radius:50%">' : '')
        + '<span><span class="ev-host-k">' + esc(t('listing.youtube_channel', 'YouTube channel')) + '</span><strong>' + esc(ch.name || c.name) + '</strong>'
        + (ch.published_at ? '<span class="ev-host-m">' + esc(t('channel.latest', 'Latest') + ': ' + ytAgo(ch.published_at)) + '</span>' : '') + '</span></a>';
    }).join('');
    anchor.insertAdjacentHTML('beforebegin', '<div class="listing-channels">' + html + '</div>');
  } catch (e) { /* the card is extra; the page works without it */ }
}

// "Hosted by": the directory place this event belongs to, as a card that opens its listing (owner, 2026-11-23)
async function _loadEventHost(ev) {
  var box = document.getElementById('ev-host');
  if (!box || !ev || !ev.directory_entry_id || !sbReady()) return;
  try {
    var r = await _sb.from('directory_entries').select('id, slug, organization_name, city, country, photo_url')
      .eq('id', ev.directory_entry_id).eq('status', 'approved').maybeSingle();
    var d = r && r.data;
    if (!d) return;
    var path = '/listing/' + encodeURIComponent(d.slug || d.id);
    box.innerHTML = '<a class="ev-host" href="' + path + '" onclick="showDetail(\'directory\',\'' + escJs(d.slug || d.id) + '\');return false;">'
      + (d.photo_url && /^https:\/\//.test(d.photo_url) ? '<img src="' + escUrl(_imgSized(d.photo_url, 120)) + '" alt="" loading="lazy">' : '')
      + '<span><span class="ev-host-k">' + esc(t('event_detail.hosted_by', 'Hosted by')) + '</span>'
      + '<strong>' + esc(d.organization_name) + '</strong>'
      + '<span class="ev-host-m">' + esc([d.city, d.country].filter(Boolean).join(', ')) + '</span></span></a>';
  } catch (e) { /* the card is extra; the page works without it */ }
}

// ── EVENT SIGN-UPS (owner, 2026-10-31) ──
// Organizers can collect sign-ups on the event page instead of a Google Form: name, email, number attending
// and up to 3 questions of their own. The event-signup edge function saves them and emails both sides.
// The organizer (events.user_id) and admins see the list and can download it.
// Phase B (2026-11-02): places and a waitlist, a closing time, organizers remove people and message everyone.
// When sign-ups close: signup_close_hours before the start, or (empty) a day after the event ends
function _signupClosesAt(ev) {
  return ev.signup_close_hours == null ? new Date(ev.end_date || ev.start_date).getTime() + 864e5
    : new Date(ev.start_date).getTime() - ev.signup_close_hours * 36e5;
}
function _signupOpen(ev) {
  return ev.signup_enabled && ['pending', 'upcoming', 'ongoing'].indexOf(ev.status) !== -1 && Date.now() < _signupClosesAt(ev);
}
// "12 signed up, 8 places left" / "Full: join the waitlist"
function _signupSpotsText(sp) {
  if (!sp) return '';
  if (sp.capacity && sp.left <= 0) return t('signup.full', 'Full: you can join the waitlist');
  var parts = [];
  if (sp.count > 0) parts.push(t('signup.count', '{n} signed up').replace('{n}', sp.count));
  if (sp.capacity) parts.push(t('signup.left', '{n} places left').replace('{n}', sp.left));
  return parts.join(', ');
}

function _initEventSignup(ev) {
  // The form itself lives on its own page, /signup/<id>, with no other links (owner, 2026-11-01);
  // the event page shows a button to it and how many have signed up.
  var box = document.getElementById('ev-signup');
  if (box && _signupOpen(ev)) {
    var closes = ev.signup_close_hours != null
      ? '<p class="ev-signup-closes">' + esc(t('signup.closes_on', 'Sign-ups close {date}').replace('{date}', localDate(new Date(_signupClosesAt(ev)).toISOString(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))) + '</p>' : '';
    // The form is on the event page itself again (owner, 2026-11-03); /signup/<id> stays for shared links and QR codes
    box.innerHTML = '<h3>' + esc(t('signup.heading', 'Sign up for this event')) + ' <span class="ev-signup-count" id="ev-signup-count"></span></h3>'
      + _eventSignupForm(ev) + closes;
    _sb.rpc('event_signup_spots', { p_event: ev.id }).then(function (r) {
      var c = document.getElementById('ev-signup-count'), b = document.getElementById('ev-signup-btn'), n = document.getElementById('ev-wait-note');
      if (!r || r.error || !r.data) return;
      if (c) c.textContent = _signupSpotsText(r.data);
      if (r.data.capacity && r.data.left <= 0) {
        if (b) b.textContent = t('signup.join_waitlist', 'Join the waitlist');
        if (n) n.hidden = false;
      }
    });
  } else if (box) {
    box.innerHTML = '<h3>' + esc(t('signup.heading', 'Sign up for this event')) + '</h3>'
      + '<p class="ev-signup-closed">' + esc(t('signup.closed', 'Sign-ups for this event are closed.')) + '</p>';
  }
  var me = window._supabaseUser;
  if (ev.signup_enabled && me && (me.id === ev.user_id || isAdmin())) _loadEventSignups(ev);
}

// "Suggested donation: $15. Donate here" at the top of the sign-up form (owner, 2026-11-04)
function _eventDonateNote(ev) {
  if (!ev.donation_url || !/^https?:\/\//i.test(ev.donation_url)) return '';
  var amount = ev.price_text && !/^(free|kostenlos|gratis|frei|бесплатно)$/i.test(ev.price_text) ? ev.price_text : '';
  return '<p class="ev-donate">' + esc(amount ? t('signup.donation_amount', 'Suggested donation: {amount}.').replace('{amount}', amount) : t('signup.donation', 'A donation is suggested.'))
    + ' <a href="' + escUrl(ev.donation_url) + '" target="_blank" rel="noopener">' + esc(t('signup.donate_here', 'Donate here')) + ' &#8599;</a></p>';
}

function _eventSignupForm(ev) {
  var qs = (Array.isArray(ev.signup_questions) ? ev.signup_questions : []).slice(0, 3);
  return _eventDonateNote(ev) + '<form onsubmit="_sendEventSignup(event, \'' + esc(ev.id) + '\')" novalidate>'
    + '<label>' + esc(t('signup.name', 'Your name')) + '<input name="name" required maxlength="120" autocomplete="name"></label>'
    + '<label>' + esc(t('signup.email', 'Email')) + '<input name="email" type="email" required maxlength="200" autocomplete="email"></label>'
    + '<label>' + esc(t('signup.attending', 'Number of people')) + '<input name="attending" type="number" min="1" max="20" value="1"></label>'
    + qs.map(function (q, i) {
      var f = 'q' + i;
      if (q.type === 'yesno') return '<fieldset class="ev-signup-yn"><legend>' + esc(q.label) + '</legend>'
        + '<label><input type="radio" name="' + f + '" value="Yes"> ' + esc(t('common.yes', 'Yes')) + '</label>'
        + '<label><input type="radio" name="' + f + '" value="No"> ' + esc(t('common.no', 'No')) + '</label></fieldset>';
      if (q.type === 'choice') return '<label><span>' + esc(q.label) + '</span><select name="' + f + '"><option value=""></option>'
        + (q.options || []).map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select></label>';
      return '<label><span>' + esc(q.label) + '</span><input name="' + f + '" maxlength="500"></label>';
    }).join('')
    + '<label>' + esc(t('signup.note', 'Note for the organizer (optional)')) + '<textarea name="note" rows="2" maxlength="1000"></textarea></label>'
    + '<input name="website" class="ev-hp" tabindex="-1" autocomplete="off" aria-hidden="true">'
    + '<p class="ev-signup-privacy" id="ev-wait-note" hidden>' + esc(t('signup.full_note', 'This event is full. Join the waitlist and you move up automatically, with an email, if a place opens.')) + '</p>'
    + '<button type="submit" class="ev-signup-btn" id="ev-signup-btn">' + esc(t('signup.submit', 'Sign up')) + '</button>'
    + '<p class="ev-signup-msg" role="status"></p>'
    + '<p class="ev-signup-privacy">' + esc(t('signup.privacy', 'Only the organizer and Sophia Commons see your details. You will get a confirmation email.')) + '</p>'
    + '</form>';
}

async function _sendEventSignup(e, eventId) {
  e.preventDefault();
  var f = e.target, msg = f.querySelector('.ev-signup-msg'), btn = f.querySelector('button[type=submit]');
  var val = function (n) { var x = f.elements[n]; return x ? (x.value || '').trim() : ''; };
  if (!val('name') || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val('email'))) {
    msg.textContent = t('signup.need_name_email', 'Please give your name and a valid email address.'); return;
  }
  var answers = [0, 1, 2].map(function (i) {
    var x = f.elements['q' + i]; if (!x) return null;
    if (x.length && x[0] && x[0].type === 'radio') { var c = f.querySelector('input[name=q' + i + ']:checked'); return c ? c.value : ''; }
    return (x.value || '').trim();
  }).filter(function (a) { return a !== null; });
  btn.disabled = true; msg.textContent = t('signup.sending', 'Sending...');
  try {
    var r = await fetch(SUPABASE_URL + '/functions/v1/event-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({ event_id: eventId, name: val('name'), email: val('email'), attending: val('attending'), note: val('note'),
        answers: answers, website: val('website'), tz: Intl.DateTimeFormat().resolvedOptions().timeZone })
    });
    var body = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(body.error || 'failed');
    f.innerHTML = '<p class="ev-signup-done">' + esc(body.waitlist
      ? t('signup.waitlist_done', 'This event is full, so you are on the waitlist. If a place opens up you move up automatically and we email you.')
      : t('signup.done', 'Thank you, you are signed up. A confirmation is on its way to your email.')) + '</p>';
    var c = document.getElementById('ev-signup-count');
    if (c) c.textContent = _signupSpotsText({ count: body.count || 0, capacity: body.left != null, left: body.left });
  } catch (err) {
    btn.disabled = false;
    msg.textContent = err.message && err.message !== 'failed' ? err.message : t('signup.error', 'Your sign-up could not be sent. Please try again.');
  }
}

var _evSignups = [], _evSignupsEv = null;
async function _loadEventSignups(ev) {
  var el = document.getElementById('ev-signups-list');
  if (!el) return;
  _evSignupsEv = ev;
  var r = await _sb.from('event_signups').select('id, name, email, attending, answers, note, status, created_at')
    .eq('event_id', ev.id).order('created_at');
  if (r.error) return;
  _evSignups = (r.data || []).filter(function (s) { return s.status === 'confirmed'; });
  var waiting = (r.data || []).filter(function (s) { return s.status === 'waitlist'; });
  var people = _evSignups.reduce(function (n, s) { return n + (s.attending || 1); }, 0);
  var row = function (s) {
    var extra = (s.answers || []).filter(function (a) { return a.answer; }).map(function (a) { return a.label + ': ' + a.answer; });
    if (s.note) extra.push(s.note);
    return '<li><b>' + esc(s.name) + '</b> &middot; ' + esc(s.email) + (s.attending > 1 ? ' &middot; ' + s.attending : '')
      + ' <button type="button" class="ev-su-remove" onclick="_removeEventSignup(\'' + esc(s.id) + '\', this)">' + esc(t('signup.remove', 'Remove')) + '</button>'
      + (extra.length ? '<br><span class="lmeta">' + esc(extra.join(' | ')) + '</span>' : '') + '</li>';
  };
  el.innerHTML = '<div class="ev-signups"><h3>' + esc(t('signup.list_heading', 'Sign-ups')) + ' (' + people + (ev.signup_capacity ? ' / ' + ev.signup_capacity : '') + ')'
    + (_evSignups.length ? ' <button type="button" class="adm-btn" onclick="_downloadEventSignups(\'' + esc(ev.title).replace(/'/g, '') + '\')">'
      + esc(t('signup.download', 'Download spreadsheet')) + '</button>' : '') + '</h3>'
    + '<p class="ev-signups-note">' + esc(t('signup.list_note', 'Only you (the organizer) and Sophia Commons admins see this list.')) + '</p>'
    + (_evSignups.length ? '<ul>' + _evSignups.map(row).join('') + '</ul>' : '<p>' + esc(t('signup.none_yet', 'No sign-ups yet.')) + '</p>')
    + (waiting.length ? '<h4>' + esc(t('signup.waitlist_heading', 'Waitlist')) + ' (' + waiting.length + ')</h4><p class="ev-signups-note">'
      + esc(t('signup.waitlist_note', 'In order. They move up and get an email when a place opens.')) + '</p><ol>' + waiting.map(row).join('') + '</ol>' : '')
    + (_evSignups.length || waiting.length ? _eventMessageForm(waiting.length > 0) : '')
    + '</div>';
}

function _eventMessageForm(hasWaitlist) {
  return '<details class="ev-msg"><summary>' + esc(t('signup.message_open', 'Message everyone who signed up')) + '</summary>'
    + '<form onsubmit="_sendEventMessage(event)" novalidate>'
    + '<label for="ev-msg-subject">' + esc(t('signup.message_subject', 'Subject')) + '</label><input id="ev-msg-subject" maxlength="150" required>'
    + '<label for="ev-msg-body">' + esc(t('signup.message_body', 'Message')) + '</label><textarea id="ev-msg-body" rows="6" maxlength="5000" required></textarea>'
    + (hasWaitlist ? '<label class="evf-check"><input type="checkbox" id="ev-msg-wait"> ' + esc(t('signup.message_waitlist', 'Also send to the waitlist')) + '</label>' : '')
    + '<p class="evf-hint">' + esc(t('signup.message_hint', 'Sent by email from Sophia Commons. Replies come to your email address. Up to 3 messages a day.')) + '</p>'
    + '<button type="submit" class="org-btn">' + esc(t('signup.message_send', 'Send message')) + '</button>'
    + '<p class="ev-msg-status" id="ev-msg-status" role="status"></p></form></details>';
}

async function _signupManage(body) {
  var sess = (await _sb.auth.getSession()).data.session;
  var r = await fetch(SUPABASE_URL + '/functions/v1/event-signup-manage', { method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + (sess ? sess.access_token : SUPABASE_ANON_KEY) },
    body: JSON.stringify(body) });
  var b = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error(b.error || t('signup.manage_error', 'That did not work. Please try again.'));
  return b;
}

async function _removeEventSignup(id, btn) {
  if (!confirm(t('signup.remove_confirm', 'Remove this person from the list? They are not emailed. If someone is waiting, the next person moves up.'))) return;
  btn.disabled = true;
  try { await _signupManage({ action: 'organizer_cancel', signup_id: id }); _loadEventSignups(_evSignupsEv); }
  catch (e) { btn.disabled = false; scNotify(e.message); }
}

async function _sendEventMessage(e) {
  e.preventDefault();
  var f = e.target, st = document.getElementById('ev-msg-status'), btn = f.querySelector('button[type=submit]');
  var subject = document.getElementById('ev-msg-subject').value.trim(), body = document.getElementById('ev-msg-body').value.trim();
  if (!subject || !body) { st.textContent = t('signup.message_empty', 'Please write a subject and a message.'); return; }
  var wait = document.getElementById('ev-msg-wait');
  btn.disabled = true; st.textContent = t('signup.message_sending', 'Sending...');
  try {
    var b = await _signupManage({ action: 'message', event_id: _evSignupsEv.id, subject: subject, body: body, include_waitlist: !!(wait && wait.checked) });
    f.reset();
    st.textContent = t('signup.message_sent', 'Sent to {n} people.').replace('{n}', b.sent);
  } catch (err) { st.textContent = err.message; }
  btn.disabled = false;
}

function _downloadEventSignups(title) {
  var qs = [];
  _evSignups.forEach(function (s) { (s.answers || []).forEach(function (a) { if (qs.indexOf(a.label) === -1) qs.push(a.label); }); });
  var cell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  var rows = [['Name', 'Email', 'People'].concat(qs, ['Note', 'Signed up'])].concat(_evSignups.map(function (s) {
    var byLabel = {}; (s.answers || []).forEach(function (a) { byLabel[a.label] = a.answer; });
    return [s.name, s.email, s.attending].concat(qs.map(function (q) { return byLabel[q] || ''; }), [s.note || '', (s.created_at || '').slice(0, 16).replace('T', ' ')]);
  }));
  var blob = new Blob(['﻿' + rows.map(function (r) { return r.map(cell).join(','); }).join('\n')], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'sign-ups ' + title.slice(0, 60) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
}

// Minimal allow-list HTML sanitizer (used for the generated weekly digest, which is stored as HTML
// and was shown as raw tags because the body was escaped). Strips every attribute except safe hrefs.
function _sanitizeHtml(html) {
  var doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
  var root = doc.body.firstChild;
  var ALLOWED = { H2:1, H3:1, H4:1, P:1, UL:1, OL:1, LI:1, A:1, STRONG:1, EM:1, B:1, I:1, BR:1, SPAN:1, DIV:1 };
  var PATHS = { directory: '/listing/', event: '/event/', news: '/article/', listing: '/classified/' };
  (function walk(node) {
    Array.prototype.slice.call(node.childNodes).forEach(function(ch) {
      if (ch.nodeType === 3) return;
      if (ch.nodeType !== 1 || !ALLOWED[ch.tagName]) {
        if (ch.nodeType === 1 && !/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(ch.tagName)) {
          ch.replaceWith(doc.createTextNode(ch.textContent));
        } else { ch.remove(); }
        return;
      }
      var href = ch.tagName === 'A' ? (ch.getAttribute('href') || '') : '';
      var oc = ch.getAttribute('onclick') || '';
      Array.prototype.slice.call(ch.attributes).forEach(function(a) { ch.removeAttribute(a.name); });
      if (ch.tagName === 'A') {
        var m = oc.match(/showDetail\('(\w+)',\s*'([\w-]+)'\)/);
        if (m && PATHS[m[1]]) href = PATHS[m[1]] + m[2];
        ch.setAttribute('href', href.charAt(0) === '/' && href.charAt(1) !== '/' ? href : safeUrl(href));
        if (/^https?:/.test(href) && href.indexOf(location.origin) !== 0) { ch.setAttribute('target', '_blank'); ch.setAttribute('rel', 'noopener'); }
      }
      walk(ch);
    });
  })(root);
  return root.innerHTML;
}

// In-app links rendered as real hrefs (/event/<id> etc.) open inside the SPA without a reload.
document.addEventListener('click', function(e) {
  var a = e.target.closest && e.target.closest('.detail-body a[href^="/"]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  var path = a.getAttribute('href');
  history.pushState({ type: 'route' }, '', path);
  routeFromPath(path);
});

function _paragraphs(text) {
  return String(text).split(/\n\s*\n/).map(function(p) { return '<p>' + esc(p.trim()) + '</p>'; }).join('');
}

// Regional "Near you" blocks are for the email only; each reader gets their own (owner, 2026-11-13)
function _dropNearBlocks(html) { return String(html || '').replace(/<!--near:([a-z]{2})-->[\s\S]*?<!--\/near:\1-->/g, ''); }
// A story translated by news_review.py names its original language and links the original (owner, 2026-12-31).
// Tag 'translated:<code>'; older stories have 'translated' plus the two-letter code.
function _newsLang(n) {
  var tags = n.tags || [], i, m;
  for (i = 0; i < tags.length; i++) { m = /^translated:([a-z]{2})$/.exec(tags[i]); if (m) return m[1]; }
  if (tags.indexOf('translated') === -1) return '';
  for (i = 0; i < tags.length; i++) { if (/^[a-z]{2}$/.test(tags[i]) && tags[i] !== 'en') return tags[i]; }
  return '';
}
function _newsTranslatedHtml(n) {
  var code = _newsLang(n);
  if (!code) return '';
  var line = esc(t('news_detail.translated_from', 'Translated from {lang}.').replace('{lang}', _langName(code)));
  if (n.source_url) line += ' <a href="' + escUrl(n.source_url) + '" target="_blank" rel="noopener" lang="' + esc(code) + '">' + esc(t('news_detail.original_article', 'Read the original article')) + ' &#8599;</a>';
  return '<p class="ev-translated news-translated">' + line + '</p>';
}
// the old closing paragraph "Translated from German. Original story from Germany." is replaced by the line above
function _dropTranslatedPara(text) {
  return String(text || '').replace(/\n*\s*Translated from [^.\n]+\.( Original story from [^.\n]+\.)?\s*$/, '');
}

function renderNewsDetail(n) {
  var pubDate = n.published_at ? localDate(n.published_at, {month:'long', day:'numeric', year:'numeric'}) : '';

  var badges = '';
  if (n.featured) badges += '<span class="detail-badge category">' + t('news_detail.featured') + '</span>';
  if (n.tags && n.tags.length) {
    // Only subject tags: 'roundup', 'en' and 'review:...' are for the news robot and Admin
    n.tags.forEach(function(t) { if (!/^(roundup|en|weekly-digest|review:.*|translated(:[a-z]{2})?|[a-z]{2})$/.test(t)) badges += '<span class="detail-badge type">' + esc(t) + '</span>'; });
  }

  var meta = '';
  if (pubDate) meta += '<span>&#128197; ' + esc(pubDate) + '</span>';
  if (n.source_name) meta += '<span>&#128240; ' + esc(n.source_name) + '</span>';

  var actions = '';
  if (n.source_url) actions += '<a class="btn-primary-detail" href="' + escUrl(n.source_url) + '" target="_blank">' + t('news_detail.read_at_source') + ' &#8599;</a>';

  return '<div class="detail-hero">'
    + badges
    + '<h1>' + esc(n.title) + '</h1>'
    + '<div class="detail-meta">' + meta + '</div>'
    + _newsTranslatedHtml(n)
    + '<div class="detail-body">' + ((n.tags || []).indexOf('weekly-digest') >= 0 && n.body ? _sanitizeHtml(_dropNearBlocks(n.body))
      : _paragraphs(_newsLang(n) ? _dropTranslatedPara(n.body || n.excerpt || '') : (n.body || n.excerpt || ''))) + '</div>'
    + (_notDigest(n) ? '' : _digestLinkHtml())
    + '<div class="detail-actions">' + actions + (signedIn ? '<button class="btn-report" onclick="openReportModal(\'news\',\'' + n.id + '\')">' + t('report.flag_btn') + '</button>' : '') + '</div>'
    + '</div>'
    + renderCommentsSection('news', n.id);
}

function renderStaticDetail(d) {
  var badges = '';
  if (d.verified) badges += '<span class="detail-badge verified">' + t('detail.verified') + '</span>';
  if (d.category) badges += '<span class="detail-badge category">' + esc(_catLabel(d.category)) + '</span>';

  var meta = '';
  if (d.location) meta += '<span>&#128205; ' + esc(d.location) + '</span>';

  var actions = '';
  if (d.url) actions += '<a class="btn-primary-detail" href="' + escUrl(d.url) + '" target="_blank">' + t('detail.visit_website') + ' &#8599;</a>';
  if (d.amazon) actions += '<a class="btn-secondary-detail" href="' + escUrl(d.amazon) + '" target="_blank">' + t('detail.buy_on_amazon') + '</a>';

  return '<div class="detail-hero">'
    + badges
    + '<h1>' + esc(d.title) + '</h1>'
    + '<div class="detail-meta">' + meta + '</div>'
    + '<div class="detail-body">' + (d.description || '') + '</div>'
    + '<div class="detail-actions">' + actions + '</div>'
    + '</div>';
}

function renderNotFound() {
  return '<div style="text-align:center;padding:60px 20px;">'
    + '<div style="font-size:3rem;margin-bottom:12px;">&#128214;</div>'
    + '<h2 style="font-family:Lora,serif;font-size:1.3rem;color:var(--text-primary);margin-bottom:8px;">' + t('detail.not_found_title') + '</h2>'
    + '<p style="color:var(--text-muted);font-size:14px;margin-bottom:20px;">' + t('detail.not_found_desc') + '</p>'
    + '<a href="#" onclick="goBack();return false;" style="color:var(--gold-text);font-weight:600;">&larr; ' + t('detail.go_back') + '</a>'
    + '</div>';
}

function renderOfflineDetail() {
  return '<div style="text-align:center;padding:60px 20px;">'
    + '<h2 style="font-family:Lora,serif;font-size:1.3rem;color:var(--text-primary);margin-bottom:8px;">' + t('detail.offline_title') + '</h2>'
    + '<p style="color:var(--text-muted);font-size:14px;margin-bottom:20px;">' + t('detail.offline_desc') + '</p>'
    + '<a href="#" onclick="goBack();return false;" style="color:var(--gold-text);font-weight:600;">&larr; ' + t('detail.go_back') + '</a>'
    + '</div>';
}

// ── SEO STRUCTURED DATA ──

function _injectJsonLd(data) {
  var existing = document.getElementById('detail-jsonld');
  if (existing) existing.remove();
  var script = document.createElement('script');
  script.type = 'application/ld+json';
  script.id = 'detail-jsonld';
  script.textContent = JSON.stringify(data);
  document.head.appendChild(script);
}

function _injectDirectorySEO(d) {
  _injectJsonLd({
    '@context': 'https://schema.org',
    '@type': d.is_verified ? 'Organization' : 'LocalBusiness',
    'name': d.organization_name,
    'description': (d.description || '').substring(0, 300),
    'url': d.website_url || ('https://sophiacommons.org' + _listingPath(d)),
    'address': d.address || d.location ? {
      '@type': 'PostalAddress',
      'streetAddress': d.address || '',
      'addressLocality': d.location || '',
      'addressCountry': d.country || ''
    } : undefined,
  });
}

// Contact details on a listing page (owner, 2026-12-01): the page asks only whether the listing has an email or phone,
// shows "Show email" / "Show phone", and fetches that one listing's details when tapped. Nothing is in the page text
// until then, and the database gives them out one listing at a time (listing_contact), never in bulk.
async function _loadContactButtons(id) {
  var box = document.getElementById('contact-actions');
  if (!box || !sbReady()) return;
  try {
    var r = await _sb.rpc('listing_contact_flags', { p_id: id });
    var f = (r.data || [])[0];
    if (!f || (!f.has_email && !f.has_phone)) return;
    box.innerHTML = (f.has_email ? '<button type="button" class="btn-secondary-detail" onclick="_showContact(\'' + escJs(id) + '\',\'email\',this)">' + esc(t('detail.show_email', 'Show email')) + ' &#9993;</button>' : '')
      + (f.has_phone ? '<button type="button" class="btn-secondary-detail" onclick="_showContact(\'' + escJs(id) + '\',\'phone\',this)">' + esc(t('detail.show_phone', 'Show phone')) + ' &#9742;</button>' : '');
  } catch (e) { /* no buttons */ }
}
var _contactCache = {};
async function _showContact(id, kind, btn) {
  if (btn) btn.disabled = true;
  try {
    var c = _contactCache[id];
    if (!c) { var r = await _sb.rpc('listing_contact', { p_id: id }); c = _contactCache[id] = (r.data || [])[0] || {}; }
    var v = c[kind];
    if (!v) { if (btn) btn.remove(); return; }
    var href = kind === 'email' ? 'mailto:' + v : 'tel:' + v.replace(/[^\d+]/g, '');
    var link = '<a class="btn-secondary-detail" href="' + esc(href) + '">' + esc(v) + '</a>';
    if (btn) btn.outerHTML = link;
    var facts = document.getElementById('contact-facts');
    if (facts) facts.insertAdjacentHTML('beforeend', '<p><strong>' + t(kind === 'email' ? 'detail.email' : 'detail.phone') + ':</strong> <a href="' + esc(href) + '">' + esc(v) + '</a></p>');
  } catch (e) { if (btn) btn.disabled = false; }
}

function _injectEventSEO(ev) {
  var mode = _eventMode(ev);
  var virt = { '@type': 'VirtualLocation', 'url': ev.online_url || ('https://sophiacommons.org/event/' + ev.id) };
  var place = { '@type': 'Place', 'name': (ev.location_name && !EV_ONLINE_VENUE.test(ev.location_name) ? ev.location_name : '') || ev.city || '',
    'address': { '@type': 'PostalAddress', 'streetAddress': ev.address || undefined, 'addressLocality': ev.city || '', 'addressRegion': ev.region || undefined, 'addressCountry': ev.country || '' } };
  var loc = mode === 'online' ? virt : mode === 'both' ? [place, virt] : place;
  _injectJsonLd({
    '@context': 'https://schema.org',
    '@type': 'Event',
    'name': ev.title,
    'description': (ev.description || '').substring(0, 300),
    'startDate': ev.start_date,
    'endDate': ev.end_date || undefined,
    'eventStatus': 'https://schema.org/EventScheduled',
    'eventAttendanceMode': 'https://schema.org/' + (mode === 'online' ? 'Online' : mode === 'both' ? 'Mixed' : 'Offline') + 'EventAttendanceMode',
    'location': loc,
    'organizer': ev.organizer_name ? { '@type': 'Organization', 'name': ev.organizer_name, 'url': ev.organizer_url || undefined } : undefined,
    'isAccessibleForFree': ev.is_free || false,
    // Same rule as automation/seo_html.mjs: a price only when the event is free (ticket_price is free text)
    'offers': ev.ticket_url ? Object.assign({ '@type': 'Offer', 'url': ev.ticket_url }, ev.is_free ? { 'price': 0, 'priceCurrency': 'USD' } : {}) : undefined
  });
}

function _injectNewsSEO(n) {
  _injectJsonLd({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    'headline': n.title,
    'description': (n.excerpt || n.body || '').substring(0, 300),
    'datePublished': n.published_at || n.created_at,
    'author': n.source_name ? { '@type': 'Organization', 'name': n.source_name } : { '@type': 'Organization', 'name': 'Sophia Commons' },
    'publisher': { '@type': 'Organization', 'name': 'Sophia Commons', 'url': 'https://sophiacommons.org' },
    'mainEntityOfPage': 'https://sophiacommons.org/article/' + n.id
  });
}

function _injectListingSEO(d) {
  _injectJsonLd({
    '@context': 'https://schema.org',
    '@type': 'Product',
    'name': d.title,
    'description': (d.description || '').substring(0, 300),
    'offers': {
      '@type': 'Offer',
      'price': d.price || '0',
      'priceCurrency': 'USD',
      'availability': d.status === 'active' ? 'https://schema.org/InStock' : 'https://schema.org/Discontinued',
      'validThrough': d.expires_at || undefined
    }
  });
}

// ── RELATED ITEMS ──

async function loadRelatedDirectory(category, excludeId) {
  if (!sbReady()) return;
  try {
    var { data } = await _sb.from('directory_entries')
      .select('id, organization_name, description, category, location, is_verified, tags')
      .eq('status', 'approved')
      .eq('category', category)
      .neq('id', excludeId)
      .limit(4);
    if (!data || data.length === 0) return;
    var el = document.getElementById('related-listings');
    if (!el) return;
    el.innerHTML = '<h4 style="font-family:Lora,serif;font-size:14px;font-weight:700;margin-bottom:12px;">' + t('detail.related_in').replace('{category}', esc(_catLabel(category))) + '</h4>'
      + '<div class="detail-related">'
      + data.map(function(r) {
        return '<div class="detail-related-card" onclick="showDetail(\'directory\',\'' + r.id + '\')">'
          + '<h5>' + esc(r.organization_name) + (r.is_verified ? ' <span style="color:var(--sage);">&#10003;</span>' : '') + '</h5>'
          + '<p>' + esc((r.description || '').substring(0, 100)) + (r.description && r.description.length > 100 ? '...' : '') + '</p>'
          + '<p style="color:var(--gold-text);font-size:11px;margin-top:4px;">' + esc(r.location || '') + '</p>'
          + '</div>';
      }).join('')
      + '</div>';
  } catch(e) {}
}

async function loadRelatedEvents(categoryId, excludeId) {
  if (!sbReady()) return;
  try {
    var { data } = await _sb.from('events')
      .select('id, title, start_date, city, country')
      .in('status', ['upcoming', 'ongoing'])
      .neq('id', excludeId)
      .order('start_date')
      .limit(4);
    if (!data || data.length === 0) return;
    var el = document.getElementById('related-listings');
    if (!el) return;
    el.innerHTML = '<h4 style="font-family:Lora,serif;font-size:14px;font-weight:700;margin-bottom:12px;">' + t('event_detail.more_upcoming') + '</h4>'
      + '<div class="detail-related">'
      + data.map(function(r) {
        var d = new Date(r.start_date);
        return '<div class="detail-related-card" onclick="showDetail(\'event\',\'' + r.id + '\')">'
          + '<h5>' + esc(r.title) + '</h5>'
          + '<p>' + localDate(r.start_date, {month:'short', day:'numeric'}) + ' - ' + esc(r.city || '') + '</p>'
          + '</div>';
      }).join('')
      + '</div>';
  } catch(e) {}
}

// ══════════════════════════════════════════
//  CATEGORY PAGES
//  Each category gets its own full page with
//  directory entries, events, news, and actions.
// ══════════════════════════════════════════

const catMeta = {
  'waldorf & education':     { dirCat: 'waldorf',    desc: 'Waldorf and Steiner schools, teacher training institutes, homeschool resources, curriculum materials, and professional development for educators worldwide.' },
  'biodynamic agriculture':  { dirCat: 'biodynamic', desc: 'Demeter-certified biodynamic farms, CSA programs, apprenticeships, seed suppliers, training courses, and agricultural research in the tradition of Rudolf Steiner.' },
  'esoteric studies':        { dirCat: ['societies', 'online'],          desc: 'Study groups, lecture cycles, meditation practices, courses in spiritual science, and resources for the independent study of Rudolf Steiner\'s work.' },
  'arts & eurythmy':         { dirCat: 'eurythmy',   desc: 'Eurythmy schools and performances, visual arts, music, speech formation, drama, and artistic practices rooted in anthroposophical principles.' },
  'anthroposophic medicine': { dirCat: 'medicine',    desc: 'Anthroposophic physicians, clinics, hospitals, therapeutic eurythmy, art therapy, Weleda and WALA remedies, and nurse training programs.' },
  'the christian community':  { dirCat: 'christian_community', label: 'The Christian Community',
    firstPage: 10,   // first 10, then "Show more" (owner, 2026-11-21)
    hero: { src: '/img/cat-christian-community.webp', alt: 'The Christian Community, Movement for Religious Renewal: an altar with seven candles before a painted window' }, desc: 'Congregations and centers of The Christian Community (Die Christengemeinschaft), the Movement for Religious Renewal founded in 1922 with the help of Rudolf Steiner: Sunday services, sacraments, festivals and study.' },
  'community & camphill':    { dirCat: ['camphill', 'community'],    desc: 'Camphill communities, intentional living, co-worker positions, volunteer programs, and inclusive communities for people with disabilities.' },
  'free & sharing':          { dirCat: null,          desc: 'Free items, giveaways, seed exchanges, skill shares, tool lending, and community barter within the anthroposophical world.' },
  'marketplace':             { dirCat: null,          desc: 'Buy, sell, and trade anthroposophical books, biodynamic products, handcrafts, musical instruments, art, and educational materials.' },
  'housing & room rent':     { dirCat: null,          desc: 'Rooms, apartments, and community housing near Waldorf schools, Camphill communities, and biodynamic farms. Land for intentional communities.' },
  'jobs & volunteering':     { dirCat: null,          desc: 'Waldorf teaching positions, biodynamic farm apprenticeships, Camphill co-worker roles, administrative jobs, and volunteer opportunities across the movement.' },
  'groups & circles':        { dirCat: 'societies',          desc: 'Study circles, meditation groups, reading groups, local branch meetings, youth groups, and working groups in the anthroposophical tradition.' },
  'science & technology':    { dirCat: 'science', desc: 'Goethean science, research and the question of a moral, human-centered technology, from an anthroposophical perspective.' },
  'online resources':        { dirCat: 'online',      desc: 'Websites, archives, podcasts, video channels, online courses, and digital tools for the anthroposophical community.' },
  'societies & organizations': { dirCat: 'societies', desc: 'National and international anthroposophical societies, branches, federations, and membership organizations.' },
  'apitherapy (bee therapies)': { dirCat: 'apitherapy', desc: 'Doctors, naturopaths and centers offering bee therapies: bee venom, propolis, honey and beehive air. Bee venom can cause severe allergic reactions, so ask your doctor first. These listings are information, not medical advice.' },
  'eldercare':                 { dirCat: 'eldercare', desc: 'Anthroposophical senior living, nursing care, Camphill elder programs and support for the later years of life.' },
  'podcasts & media':          { dirCat: 'online', desc: 'Podcasts, video channels, archives and publications from the anthroposophical world.' },
  'social media':              { dirCat: 'social_media', desc: 'Facebook groups, YouTube channels, X/Twitter accounts, Instagram pages, Discord communities, and other social media for the anthroposophical movement.' }
};

// Category URL slugs: plain ASCII ("waldorf-education"). Old "%26" slugs still resolve.
function _catSlug(name) {
  return String(name || '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function _catKeyFromName(name) {
  var k = String(name || '').toLowerCase();
  if (catMeta[k]) return k;
  var slug = _catSlug(k);
  for (var key in catMeta) { if (_catSlug(key) === slug) return key; }
  return k;
}

// The category picture: set only when there is one (an empty src made the browser fetch the page itself)
function _setCatHero(h) {
  var hero = document.getElementById('cat-hero'), heroImg = document.getElementById('cat-hero-img');
  if (!hero || !heroImg) return;
  if (h && h.src) { heroImg.src = h.src; heroImg.alt = h.alt || ''; hero.hidden = false; }
  else { hero.hidden = true; heroImg.removeAttribute('src'); }
}

function showCategory(name, skipPush, opts) {
  _clearPlaceFaq();
  name = _catKeyFromName(name);
  if (name.toLowerCase() === 'social media') { showSec('podcasts'); return; }   // has its own page, not a directory category (owner, 2026-11-09)
  if (name.toLowerCase() === 'online resources') { showSec('books'); return; }  // listed on the Resources page (owner, 2026-11-23)
  opts = opts || {};
  captureCurrentSection('category');

  var key = name.toLowerCase();
  var meta = catMeta[key] || {};
  var displayName = meta.label || (name.charAt(0).toUpperCase() + name.slice(1));

  document.getElementById('cat-page-label').textContent = displayName;
  _setCatHero(meta.hero);
  var catI18nKey = 'catmeta.' + key.replace(/[^a-z]/g, '_') + '_desc';
  document.getElementById('cat-page-desc').textContent = t(catI18nKey) !== catI18nKey ? t(catI18nKey) : (meta.desc || t('catpage.default_browse_desc'));
  document.getElementById('cat-page-content').innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted);">' + t('common.loading') + '</div>';
  showSec('category', true);
  // Canonical uses the same slug as the pushed URL and the sitemap (/category/waldorf-education)
  updateSEOMeta(displayName + ' | Sophia Commons Directory', meta.desc || t('catpage.default_seo_desc'), '/category/' + _catSlug(key));

  // Push SEO-friendly category URL
  if (!skipPush) {
    var slug = _catSlug(key);
    var path = '/category/' + slug + (opts.q ? '?q=' + encodeURIComponent(opts.q) : '');
    if (window.location.pathname + window.location.search !== path) {
      history.pushState({ type: 'category', name: name, q: opts.q || '' }, '', path);
    }
  }

  window._catFirstPage = meta.firstPage || CAT_PAGE;   // per-category first page (owner, 2026-11-21)
  loadCategoryPage(key, meta.dirCat, opts);
}

// "All news" (Home) and /news: the News part of the Events page, with its full list open (owner, 2026-12-03).
// The calendar and event lists above it are still filling in, which pushes News down, so keep re-aiming until
// it stops moving (up to about 5 seconds), clear of the sticky header. A scroll by the reader stops it.
function _openNewsSection() {
  _newsListOpen = true;
  var box = document.getElementById('news-more-rows');
  if (box && box.hidden) {
    var btn = document.querySelector('[aria-controls="news-more-rows"]');
    if (btn) _moreToggle(btn); else box.hidden = false;
  }
  var tries = 0, lastTop = null, steady = 0, stopped = false;
  var stop = function () { stopped = true; };
  window.addEventListener('wheel', stop, { once: true, passive: true });
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  (function aim() {
    if (stopped) return;
    var el = document.getElementById('sec-news');
    if (!el) return;
    var hdr = 0;
    document.querySelectorAll('#site-header').forEach(function (h) {
      var cs = getComputedStyle(h);
      if (cs.position === 'sticky' || cs.position === 'fixed') hdr = Math.max(hdr, h.getBoundingClientRect().bottom);
    });
    var top = Math.round(el.getBoundingClientRect().top + window.scrollY - hdr - 12);
    if (top !== lastTop) { window.scrollTo({ top: top }); lastTop = top; steady = 0; } else steady++;
    if (steady < 4 && ++tries < 50) setTimeout(aim, 100);
  })();
}

// ── School of Spiritual Science, First Class (blue card holders) ──
// Opens Societies & Organizations and scrolls to the Blue Card Holders section once it has rendered
// (Groups & Circles listed the same societies and was merged into it, owner 2026-12-03)
function showBlueCard() {
  showCategory('Societies & Organizations');
  _scrollToFirstClass();
}
function _scrollToFirstClass() {
  var tries = 0;
  (function wait() {
    var el = document.getElementById('first-class');
    if (el) {
      // keep the section clear of the sticky header
      var hdr = 0;
      document.querySelectorAll('#site-header').forEach(function(h) {
        var cs = getComputedStyle(h);
        if (cs.position === 'sticky' || cs.position === 'fixed') hdr = Math.max(hdr, h.getBoundingClientRect().bottom);
      });
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - hdr - 12, behavior: 'smooth' });
      return;
    }
    if (++tries < 50) setTimeout(wait, 100);
  })();
}
// A shared link to /category/groups-circles#first-class lands on the section.
// The #anchor is read now, at script start: routing later rewrites the address without it.
var _bootHash = location.hash;
if (_bootHash === '#first-class') window.addEventListener('load', _scrollToFirstClass);

// Any other #anchor in a shared link (for example /books#higher-worlds-guide): scroll to it once the page is shown,
// clear of the sticky header, and highlight it briefly
function _scrollToHash() {
  var id = decodeURIComponent((_bootHash || '').slice(1));
  if (!id || id === 'first-class') return;
  var tries = 0, lastTop = null, steady = 0, flashed = false;
  // Lists above the target can still be loading, so keep re-aiming until it stops moving
  (function aim() {
    var el = document.getElementById(id);
    if (el && el.offsetParent !== null) {
      var hdr = document.getElementById('site-header');
      var off = hdr ? hdr.getBoundingClientRect().bottom : 0;
      var top = Math.round(el.getBoundingClientRect().top + window.scrollY - off - 16);
      if (top !== lastTop) { window.scrollTo(0, top); lastTop = top; steady = 0; } else { steady++; }
      if (!flashed) { el.classList.add('anchor-flash'); flashed = true; setTimeout(function() { el.classList.remove('anchor-flash'); }, 2600); }
      if (steady >= 4) return;
    }
    if (++tries < 60) setTimeout(aim, 150);
  })();
}
window.addEventListener('load', _scrollToHash);

async function _firstClassBlock() {
  var evs = [];
  if (sbReady()) {
    try {
      var r = await _sb.from('events').select('id, title, title_en, lang, start_date, end_date, location_name, address, city, region, country, is_online, organizer_name')
        .eq('event_type', 'first_class').in('status', ['upcoming', 'ongoing'])
        .gte('start_date', new Date(Date.now() - 864e5).toISOString()).order('start_date').limit(20);
      evs = r.data || [];
    } catch (e) { console.warn('first class events unavailable', e); }
  }
  var rows = evs.map(function (ev) {
    var fcMode = _eventMode(ev);
    var where = fcMode === 'online' ? t('common.online', 'Online')
      : [ev.location_name, ev.city, ev.region].filter(Boolean).join(', ') + (fcMode === 'both' ? ' + ' + t('common.online', 'Online') : '');
    var time = localDate(ev.start_date, { weekday: 'short', month: 'short', day: 'numeric' }) + ', '
      + new Date(ev.start_date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      + (ev.end_date ? ' - ' + new Date(ev.end_date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
    var d = new Date(ev.start_date);
    return '<div class="evrow"><div class="evdate"><div class="mo">' + esc(localDate(ev.start_date, { month: 'short' })) + '</div><div class="dy">' + d.getDate() + '</div></div>'
      + '<div class="evinfo"><div class="etag">' + esc(t('firstclass.tag', 'Blue card admission')) + '</div>'
      + '<h5><a href="/event/' + esc(ev.id) + '" onclick="showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;">' + esc(_dbEvTitle(ev)) + '</a>' + _dbEvLangTag(ev) + '</h5>'
      + '<div class="emeta">' + esc(time) + (where ? ' &middot; ' + esc(where) : '') + '</div></div></div>';
  }).join('');
  return '<div class="listblock fc-block" id="first-class" style="margin-bottom:16px;">'
    + '<div class="listblock-head"><h3>' + esc(t('firstclass.heading2', 'Blue Card Holders')) + '</h3><span class="fc-badge">' + esc(t('firstclass.badge2', 'School of Spiritual Science, First Class')) + '</span></div>'
    + '<div class="listblock-body"><p class="fc-intro">' + esc(t('firstclass.intro2', 'Class lessons and Class gatherings for members of the School of Spiritual Science. Admission requires the blue card. Mantric content is not published here; see each gathering for how to sign up.')) + '</p>'
    + (rows || '<div class="empty-note">' + esc(t('firstclass.none', 'No upcoming Class gatherings are listed yet.')) + '</div>')
    + '<div class="fc-add"><a href="/events" onclick="showSec(\'events\');showEventForm();return false;">+ ' + esc(t('firstclass.add', 'Add a Class gathering')) + '</a></div>'
    + '</div></div>';
}

// Anthroposophic Medicine category: card linking to /remedies (Weleda and WALA list, owner 2026-12-02).
// The count comes from remedies.json, fetched only when this category opens; 149 if it cannot be read.
var _remediesCount = 0;
async function _remediesCard() {
  if (!_remediesCount) {
    try {
      var r = await fetch('/remedies.json');
      var list = r.ok ? await r.json() : null;
      if (Array.isArray(list) && list.length) _remediesCount = list.length;
    } catch (e) { console.warn('remedies count unavailable', e); }
  }
  var n = _remediesCount || 149;
  var icon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3.5h6M10 3.5v3.2L6.6 12.4A5 5 0 0 0 11 20h2a5 5 0 0 0 4.4-7.6L14 6.7V3.5"/><path d="M8 14h8"/></svg>';
  return '<div class="rem-cat-card"><a class="rs-card" href="/remedies">'
    + '<span class="rs-ic" aria-hidden="true">' + icon + '</span><span><b>' + esc(t('remedies.cat_title', 'Browse {n} remedies from Weleda and WALA').replace('{n}', n)) + '</b>'
    + '<span>' + esc(t('remedies.cat_text', "Names, forms and pack sizes from the makers' catalogs. No advice, just the list.")) + '</span></span></a></div>';
}

// PostgREST returns at most 1,000 rows per request, whatever .limit() asks for. Page until a
// short page comes back. makeQuery() must build a fresh query with a stable order (end on id).
async function _sbAllRows(makeQuery) {
  var rows = [], PAGE = 1000;
  for (var from = 0; from < 20000; from += PAGE) {
    var res = await makeQuery().range(from, from + PAGE - 1);
    if (res.error) throw res.error;
    rows = rows.concat(res.data || []);
    if (!res.data || res.data.length < PAGE) break;
  }
  return rows;
}

async function _classifiedBlock(catId) {
  try {
    var r = await _sb.from('listings').select('id, title, description, location, country, website_url, listing_type, created_at')
      .eq('status', 'active').eq('category_id', catId).order('created_at', { ascending: false }).limit(1000);
    var ads = r.error ? [] : (r.data || []);
    if (!ads.length) return '';
    var FIRST = 60;   // the rest wait behind a "Show all" button
    return '<div class="listblock"><div class="listblock-head"><h3>' + esc(t('classifieds.current', 'Current posts')) + '</h3>'
      + '<span class="podcast-count">' + ads.length + '</span></div><div class="listblock-body">'
      + ads.map(function(a, i) {
          var meta = [[a.location, a.country].filter(Boolean).join(', '), localDate(a.created_at, { month: 'short', day: 'numeric' })].filter(Boolean).join(' \u00b7 ');
          return '<div class="dir-row"' + (i >= FIRST ? ' hidden' : '') + '><div class="dir-row-body"><div class="dir-row-main">'
            + '<a class="ltitle" href="/classified/' + esc(a.id) + '" onclick="showDetail(\'listing\',\'' + escJs(a.id) + '\');return false;">' + esc(a.title) + '</a>'
            + '<span class="lmeta">' + esc(meta) + '</span></div>'
            + (a.description ? '<div class="dir-row-desc">' + esc(_shortText(a.description, 200)) + '</div>' : '')
            + (a.website_url ? '<a class="dir-tag" href="' + escUrl(a.website_url) + '" target="_blank" rel="noopener">' + esc(t('classifieds.original', 'see the original post')) + ' &rarr;</a>' : '')
            + '</div>' + (typeof scHeart === 'function' ? scHeart('listing', a.id) : '') + '</div>';
        }).join('')
      + (ads.length > FIRST ? '<button type="button" class="ev-more more-toggle cat-more" onclick="this.parentNode.querySelectorAll(\'.dir-row[hidden]\').forEach(function(x){x.hidden=false;});this.remove();">'
          + esc(t('podcasts.show_all_social', 'Show all {n}').replace('{n}', ads.length)) + '</button>' : '')
      + '</div></div>';
  } catch (e) { return ''; }
}

async function loadCategoryPage(catKey, dirCat, opts) {
  opts = opts || {};
  var container = document.getElementById('cat-page-content');
  var html = '';

  // ── 1. Directory Entries (with an in-page filter box) ──
  var dirEntries = [];
  if (sbReady() && dirCat) {
    try {
      dirEntries = await _sbAllRows(function() {
        // directory_cards: approved listings, description cut to 240 characters, no contact details (2026-12-01)
        var q0 = _sb.from('directory_cards')
          .select('id, slug, organization_name, location, country, is_verified, tags, category, city, latitude, longitude, badges, photo_url, website_url');
        q0 = Array.isArray(dirCat) ? q0.in('category', dirCat) : q0.eq('category', dirCat);
        return q0.order('is_verified', { ascending: false }).order('organization_name').order('id');
      });
    } catch(e) { console.warn("category: directory listings unavailable", e); }
  }

  // Groups: the School of Spiritual Science, First Class (blue card holders) gets its own section first
  if (catKey === 'groups & circles' || catKey === 'societies & organizations') html += await _firstClassBlock();
  // Medicine: a card to the remedies list at the top (owner, 2026-12-02)
  if (catKey === 'anthroposophic medicine') html += await _remediesCard();

  // Highlighted listings (badges contains 'featured') get a box at the top of their category
  var _feat = dirEntries.filter(function(d) { return (d.badges || []).indexOf('featured') !== -1; });
  if (_feat.length) await _fillCatDescs(_feat);   // the list loads without descriptions; the few highlighted ones need theirs
  html += _highlightBlock(_feat);

  if (dirEntries.length > 0) {
    html += _dirListShell(dirEntries, opts.q || '');
  }

  // Classified sections (Jobs, Housing, Marketplace): their ads from the listings table
  if (sbReady() && CLASSIFIED_CAT_IDS[catKey]) html += await _classifiedBlock(CLASSIFIED_CAT_IDS[catKey]);

  // ── 2. Related Events ──
  var events = [];
  if (sbReady()) {
    try {
      var { data } = await _sb.from('events')
        .select('id, title, title_en, lang, description, start_date, end_date, city, country, organizer_name, is_free, event_type')
        .in('status', ['upcoming', 'ongoing']).gte('start_date', new Date(Date.now() - 60 * 864e5).toISOString())
        .order('start_date').limit(40);
      if (data) {
        var keywords = catKey.split(/[\s&,]+/).filter(function(w) { return w.length > 3; });
        var today = new Date(); today.setHours(0, 0, 0, 0);
        // status stays 'upcoming' after an event ends, so check the date too
        data.filter(function(ev) { return new Date(ev.end_date || ev.start_date) >= today; }).forEach(function(ev) {
          var text = (ev.title + ' ' + (ev.description || '') + ' ' + (ev.organizer_name || '')).toLowerCase();
          if (keywords.some(function(kw) { return text.includes(kw); })) {
            events.push(ev);
          }
        });
      }
    } catch(e) {}
  }

  if (events.length > 0) {
    html += '<div class="listblock" style="margin-bottom:16px;">';
    html += '<div class="listblock-head"><h3>' + t('catpage.upcoming_events_heading') + '</h3><span style="font-size:10.5px;color:var(--text-muted);">' + events.length + ' events</span></div>';
    html += '<div class="listblock-body">';
    events.forEach(function(ev) {
      var d = new Date(ev.start_date);
      var loc = [ev.city, ev.country].filter(Boolean).join(', ');
      html += '<div class="evrow" style="cursor:pointer;" onclick="showDetail(\'event\',\'' + ev.id + '\')">'
        + '<div class="evdate"><div class="mo">' + MONTHS_SHORT[d.getMonth()] + '</div><div class="dy">' + d.getDate() + '</div></div>'
        + '<div class="evinfo">'
        + '<div class="etag">' + (ev.event_type ? esc(eventTypeLabel(ev.event_type)) : '') + (ev.is_free ? ' &middot; ' + t('common.free') : '') + '</div>'
        + '<h5>' + esc(_dbEvTitle(ev)) + _dbEvLangTag(ev) + '</h5>'
        + '<div class="emeta">' + esc(loc) + (ev.organizer_name ? ' &middot; ' + esc(ev.organizer_name) : '') + '</div>'
        + '</div></div>';
    });
    html += '</div></div>';
  }

  // ── 3. Related News ──
  var news = [];
  if (sbReady()) {
    try {
      var { data } = await _sb.from('news')
        .select('id, title, excerpt, source_name, published_at, tags')
        .eq('status', 'published').order('published_at', { ascending: false }).limit(20);
      if (data) data = data.filter(_notDigest);
      if (data) {
        var keywords = catKey.split(/[\s&,]+/).filter(function(w) { return w.length > 3; });
        data.forEach(function(n) {
          var text = (n.title + ' ' + (n.excerpt || '') + ' ' + (n.tags || []).join(' ')).toLowerCase();
          if (keywords.some(function(kw) { return text.includes(kw); })) {
            news.push(n);
          }
        });
      }
    } catch(e) {}
  }

  if (news.length > 0) {
    html += '<div class="listblock" style="margin-bottom:16px;">';
    html += '<div class="listblock-head"><h3>' + t('catpage.related_news_heading') + '</h3></div>';
    html += '<div class="listblock-body">';
    news.forEach(function(n) {
      var ago = timeAgo(n.published_at);
      html += '<div class="lrow" style="cursor:pointer;" onclick="showDetail(\'news\',\'' + n.id + '\')">'
        + '<a class="ltitle" href="#" onclick="return false;">' + esc(n.title) + '</a>'
        + '<span class="lmeta">' + esc(n.source_name || '') + ' &middot; ' + ago + '</span>'
        + '</div>';
    });
    html += '</div></div>';
  }

  // ── 4. Empty state ──
  if (dirEntries.length === 0 && events.length === 0 && news.length === 0) {
    html += '<div style="text-align:center;padding:48px 20px;background:var(--surface);border:1px solid var(--border);border-radius:12px;">'
      + '<div style="font-size:2.5rem;margin-bottom:12px;">&#128218;</div>'
      + '<h3 style="font-family:Lora,serif;font-size:1.1rem;color:var(--text-primary);margin-bottom:8px;">' + t('catpage.empty_title') + '</h3>'
      + '<p style="color:var(--text-muted);font-size:13px;max-width:400px;margin:0 auto 16px;line-height:1.6;">' + t('catpage.empty_desc') + '</p>'
      + '</div>';
  }

  // ── 5. Submit CTA ──
  html += '<div style="text-align:center;margin-top:20px;padding:20px;background:var(--surface);border:1px solid var(--border);border-radius:12px;">'
    + '<p style="font-size:14px;color:var(--text-secondary);margin-bottom:12px;">' + t('catpage.submit_cta') + '</p>'
    + '<button onclick="showSubmitForm()" style="padding:11px 28px;background:var(--gold);color:var(--on-gold);border:none;border-radius:50px;font-family:Nunito Sans,sans-serif;font-size:14px;font-weight:600;cursor:pointer;">' + t('catpage.submit_btn') + '</button>'
    + '</div>';

  container.innerHTML = html;
  if (dirEntries.length > 0) { window._catGroupByCategory = Array.isArray(dirCat); window._catEntries = dirEntries; _applyCatFilter(opts.q || ''); }
}

// ── Directory list with filter (category, region and verified pages) ──
function _highlightBlock(list) {
  if (!list.length) return '';
  return '<div class="listblock hl-block" style="margin-bottom:16px;"><div class="listblock-head"><h3>' + esc(t('dir.highlighted', 'Highlighted')) + '</h3></div><div class="listblock-body">'
    + list.map(function (d) {
      return '<div class="hl-item">' + (d.photo_url ? _dirThumbHtml(d, 320) : '') + '<h4><a href="/listing/' + esc(d.id) + '" onclick="showDetail(\'directory\',\'' + escJs(d.id) + '\');return false;">' + esc(d.organization_name) + '</a></h4>'
        + (d.description ? '<p>' + esc(_shortText(d.description, 260)) + '</p>' : '')
        + (d.website_url ? '<a class="hl-visit" href="' + escUrl(d.website_url) + '" target="_blank" rel="noopener">' + esc(t('dir.visit', 'Visit')) + ' ' + esc(d.website_url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')) + ' &#8599;</a>' : '')
        + '</div>';
    }).join('') + '</div></div>';
}

function _dirListShell(entries, q) {
  window._catNear = null;   // a new list starts unsorted
  // Most common tags in this set become one-tap filter chips
  var tc = {};
  entries.forEach(function(d) { (d.tags || []).forEach(function(tg) { tc[tg] = (tc[tg] || 0) + 1; }); });
  var chips = Object.keys(tc).filter(function(k) { return tc[k] >= 2 && tc[k] < entries.length; })
    .sort(function(a, b) { return tc[b] - tc[a]; }).slice(0, 8);
  window._catCountry = '';
  var cc = {};
  entries.forEach(function(d) { if (d.country) cc[d.country] = (cc[d.country] || 0) + 1; });
  var countries = Object.keys(cc).sort(function(a, b) { return cc[b] - cc[a] || a.localeCompare(b); });
  var countrySel = countries.length < 2 ? '' : '<label for="cat-country" class="sr-only">' + esc(t('dir.country_aria', 'Filter by country')) + '</label>'
    + '<select id="cat-country" class="dir-country" onchange="window._catCountry=this.value;_applyCatFilter(document.getElementById(\'cat-filter\').value)">'
    + '<option value="">' + esc(t('dir.all_countries', 'All countries')) + ' (' + entries.length + ')</option>'
    + countries.map(function(c) { return '<option value="' + esc(c) + '">' + esc(COUNTRY_LABEL[c] || c) + ' (' + cc[c] + ')</option>'; }).join('') + '</select>';
  return '<div class="listblock dir-filter-block" style="margin-bottom:16px;">'
    + '<div class="listblock-head"><h3>' + t('catpage.organizations_heading') + '</h3><span class="dir-count" id="cat-count"></span></div>'
    + '<div class="dir-filter">'
    +   '<input type="search" id="cat-filter" aria-label="' + esc(t('dir.filter_aria', 'Filter these listings')) + '" placeholder="' + esc(t('dir.filter_placeholder', 'Filter {count} listings by name, place or topic').replace('{count}', entries.length)) + '" value="' + esc(q) + '" oninput="_applyCatFilter(this.value)">'
    +   countrySel
    +   '<div class="dir-near" role="search">'
    +     '<label for="cat-near" class="sr-only">' + esc(t('dir.near_label', 'Town or postcode')) + '</label>'
    +     '<input type="text" id="cat-near" autocomplete="postal-code" placeholder="' + esc(t('dir.near_placeholder', 'Town or postcode')) + '" onkeydown="if(event.key===\'Enter\'){_catNearSearch(this.value);}">'
    +     '<button type="button" class="dir-near-btn" onclick="_catNearSearch(document.getElementById(\'cat-near\').value)">' + esc(t('dir.near_btn', 'Find nearest')) + '</button>'
    +     '<button type="button" class="dir-near-btn dir-near-geo" onclick="_catNearGeo()">' + esc(t('dir.near_geo', 'Use my location')) + '</button>'
    +   '</div>'
    +   '<div id="cat-near-status" class="dir-near-status" role="status"></div>'
    +   (chips.length ? '<div class="dir-chips">' + chips.map(function(c) { return '<button type="button" class="dir-chip" onclick="_setCatFilter(\'' + escJs(c) + '\')">' + esc(c) + '</button>'; }).join('') + '</div>' : '')
    + '</div>'
    + '<div class="listblock-body" id="cat-entries"></div></div>';
}

// ── Find near me (category and region pages) ──
function _distKm(lat1, lng1, lat2, lng2) {
  var R = 6371, toR = Math.PI / 180;
  var dLat = (lat2 - lat1) * toR, dLng = (lng2 - lng1) * toR;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}
function _fmtDist(km) {
  var miles = /^en-(US|GB)$/.test(navigator.language || '');
  var v = miles ? km * 0.621371 : km;
  return (v < 10 ? v.toFixed(1) : Math.round(v)) + (miles ? ' mi' : ' km');
}
function _catNearSet(lat, lng, label) {
  window._catNear = { lat: lat, lng: lng, label: label };
  var st = document.getElementById('cat-near-status');
  if (st) st.innerHTML = esc(t('dir.near_sorted', 'Sorted by distance from {place}.').replace('{place}', label))
    + ' <button type="button" class="dir-near-clear" onclick="_catNearClear()">' + esc(t('dir.near_clear', 'Clear')) + '</button>';
  var f = document.getElementById('cat-filter');
  if (f) f.value = '';
  _applyCatFilter('');
}
function _catNearClear() {
  window._catNear = null;
  var st = document.getElementById('cat-near-status'); if (st) st.textContent = '';
  var n = document.getElementById('cat-near'); if (n) n.value = '';
  var f = document.getElementById('cat-filter'); _applyCatFilter(f ? f.value : '');
}
var _nearLastCall = 0;
async function _catNearSearch(place) {
  place = String(place || '').trim();
  var st = document.getElementById('cat-near-status');
  if (!place) { if (st) st.textContent = t('dir.near_need', 'Type a town or postcode first.'); return; }
  if (Date.now() - _nearLastCall < 1100) return;   // OpenStreetMap asks for at most 1 lookup per second
  _nearLastCall = Date.now();
  if (st) st.textContent = t('dir.near_looking', 'Looking up {place}...').replace('{place}', place);
  try {
    var r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(place), { headers: { 'Accept-Language': (document.documentElement.lang || 'en') } });
    var j = await r.json();
    if (!j || !j.length) { if (st) st.textContent = t('dir.near_notfound', 'Could not find "{place}". Try a town name or a postcode with the country.').replace('{place}', place); return; }
    _catNearSet(parseFloat(j[0].lat), parseFloat(j[0].lon), j[0].display_name.split(',').slice(0, 2).join(','));
  } catch (e) {
    if (st) st.textContent = t('dir.near_error', 'The place lookup is not available right now. Please try again.');
  }
}
function _catNearGeo() {
  var st = document.getElementById('cat-near-status');
  if (!navigator.geolocation) { if (st) st.textContent = t('dir.geo_unsupported', 'Your browser cannot share its location. Type a town instead.'); return; }
  if (st) st.textContent = t('dir.geo_asking', 'Asking your browser for your location...');
  navigator.geolocation.getCurrentPosition(function(pos) {
    _catNearSet(pos.coords.latitude, pos.coords.longitude, t('dir.your_location', 'your location'));
  }, function() {
    if (st) st.textContent = t('dir.geo_denied', 'Location was not shared. Type a town or postcode instead.');
  }, { timeout: 10000, maximumAge: 600000 });
}

function _setCatFilter(v) {
  var inp = document.getElementById('cat-filter');
  if (inp) { inp.value = (inp.value.trim().toLowerCase() === v.toLowerCase()) ? '' : v; _applyCatFilter(inp.value); inp.focus(); }
}

var _catFilterTimer = null;
// Listing picture: the organization's own share image (stored in listing-photos). '#contain' marks a
// logo, shown whole on white instead of cropped. Listings without one get their category's line icon
// on a soft tint of the category's map color (catColors), so a page of them still reads at a glance.
var DIR_PH_ICONS = {
  waldorf: '<path d="M4 11l8-6 8 6"/><path d="M6 10v9h12v-9"/><path d="M10 19v-4h4v4"/><circle cx="12" cy="10.5" r="1.2"/>',
  biodynamic: '<path d="M12 20v-8"/><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6z"/><path d="M12 14c0-3-2.5-5-6-5 0 3 2.5 5 6 5z"/><path d="M7 20h10"/>',
  christian_community: '<path d="M7 5h10c0 4-2 7-5 7s-5-3-5-7z"/><path d="M12 12v5"/><path d="M8.5 19h7"/>',
  camphill: '<circle cx="12" cy="7.5" r="2.3"/><circle cx="6.5" cy="10" r="1.9"/><circle cx="17.5" cy="10" r="1.9"/><path d="M8 19c0-3 1.8-5.5 4-5.5s4 2.5 4 5.5"/><path d="M3.5 18c0-2.3 1.3-4 3-4"/><path d="M20.5 18c0-2.3-1.3-4-3-4"/>',
  eurythmy: '<circle cx="12" cy="5" r="1.8"/><path d="M12 8c-1 3-1 6 0 12"/><path d="M12 10c3-2 5-2 7-4"/><path d="M12 10c-3 0-5 2-7 1"/><path d="M12 15c2 1 3 3 3 5"/>',
  medicine: '<path d="M12 4c3 4 5 7 5 10a5 5 0 0 1-10 0c0-3 2-6 5-10z"/><path d="M12 11v6M9 14h6"/>',
  societies: '<path d="M4 6.5c2.5-1 5.5-1 8 .5v12c-2.5-1.5-5.5-1.5-8-.5z"/><path d="M20 6.5c-2.5-1-5.5-1-8 .5v12c2.5-1.5 5.5-1.5 8-.5z"/>',
  online: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/><path d="M12 4c2.5 2.5 3.5 5 3.5 8s-1 5.5-3.5 8c-2.5-2.5-3.5-5-3.5-8s1-5.5 3.5-8z"/>',
  eldercare: '<path d="M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 1.8c0 4.9-7 9.2-7 9.2z"/>',
  apitherapy: '<path d="M12 3l6.5 3.75v7.5L12 18l-6.5-3.75v-7.5z"/><path d="M12 8.5v6M9 11.5h6"/>',
  science: '<path d="M10 4h4"/><path d="M11 4v6l-5 8.5c-.4.8.1 1.5 1 1.5h10c.9 0 1.4-.7 1-1.5L13 10V4"/><path d="M8.5 15h7"/>',
  social_media: '<path d="M5 6h14v9H10l-4 3v-3H5z"/>'
};
var DIR_PH_ALIAS = { community: 'camphill' };
function _dirPlaceholderHtml(d) {
  var cat = DIR_PH_ALIAS[d.category] || d.category;
  var icon = DIR_PH_ICONS[cat] || DIR_PH_ICONS.societies;
  var color = catColors[cat === 'christian_community' ? 'cc' : cat] || 'var(--gold-text)';
  return '<span class="dir-thumb ph" style="--ph:' + color + '" aria-hidden="true"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg></span>';
}
function _dirThumbHtml(d, width) {
  var url = d.photo_url || '';
  if (url) {
    var logo = url.indexOf('#contain') !== -1;
    return '<img class="dir-thumb' + (logo ? ' is-logo' : '') + '" src="' + escUrl(_imgSized(url.split('#')[0], width || 160)) + '" alt="" loading="lazy" decoding="async" width="72" height="72">';
  }
  return _dirPlaceholderHtml(d);
}

// Long lists show CAT_PAGE rows, then "Show more" (Waldorf & Education has 2,800+: rendering all of
// them made the page about 470 phone screens long). Unsorted lists put the fullest listings first.
var CAT_PAGE = 20;
function _catRichness(d) {
  return (d.photo_url ? 3 : 0) + ((d.description || '').length >= 120 ? 2 : 0) + (d.website_url ? 1 : 0) + (d.is_verified ? 1 : 0);
}
function _catShowMore() {
  window._catShown = (window._catShown || window._catFirstPage || CAT_PAGE) + CAT_PAGE;
  var f = document.getElementById('cat-filter');
  _applyCatFilter(f ? f.value : '', true);
}
// Category lists load without descriptions (a Waldorf page was 2 MB); the short descriptions of the rows on screen
// are fetched afterwards, 20 or so at a time, and kept on the entries (2026-12-01)
async function _fillCatDescs(list) {
  var need = list.filter(function(d) { return d.description === undefined; });
  if (!need.length || !sbReady()) return;
  try {
    var r = await _sb.from('directory_cards').select('id, description').in('id', need.map(function(d) { return d.id; }));
    var by = {}; (r.data || []).forEach(function(x) { by[x.id] = x.description || ''; });
    need.forEach(function(d) {
      d.description = by[d.id] || '';
      var el = document.querySelector('[data-desc-id="' + d.id + '"]');
      if (!el) return;
      if (d.description) el.textContent = d.description.substring(0, 170) + (d.description.length > 170 ? '...' : ''); else el.remove();
    });
  } catch (e) { /* rows stay without a description */ }
}
function _applyCatFilter(q, more) {
  var entries = window._catEntries || [];
  var box = document.getElementById('cat-entries');
  if (!box) return;
  q = String(q || '').trim().toLowerCase();
  var words = q.split(/\s+/).filter(Boolean);
  var country = window._catCountry || '';
  var list = !words.length && !country ? entries : entries.filter(function(d) {
    if (country && d.country !== country) return false;
    var hay = [d.organization_name, d.description, d.location, d.country, (d.tags || []).join(' ')].join(' ').toLowerCase();
    return words.every(function(w) { return hay.indexOf(w) !== -1; });
  });
  if (!(more && box.childElementCount)) window._catShown = window._catFirstPage || CAT_PAGE;   // a new filter starts at the first page
  var note = '';
  if (words.length && !list.length) {
    note = '<div class="empty-note">' + esc(t('dir.no_match_honest', 'No listings match "{q}".').replace('{q}', q))
      + ' <button type="button" class="dir-near-btn" onclick="_catNearSearch(\'' + escJs(q) + '\')">' + esc(t('dir.nearest_to', 'Show the nearest to {q}').replace('{q}', q)) + '</button>'
      + ' <button type="button" class="dir-near-btn" onclick="_setCatFilter(\'' + escJs(q) + '\')">' + esc(t('dir.see_all', 'See all {count}').replace('{count}', entries.length)) + '</button></div>';
    box.innerHTML = note;
    var cnt0 = document.getElementById('cat-count');
    if (cnt0) cnt0.textContent = t('dir.count_some', '{shown} of {count} listings').replace('{shown}', 0).replace('{count}', entries.length);
    return;
  }
  var near = window._catNear;
  if (!near) {
    // best first, keeping category groups together on mixed pages (in the order they first appear)
    var catOrder = {};
    list.forEach(function(d) { if (!(d.category in catOrder)) catOrder[d.category] = Object.keys(catOrder).length; });
    var byGroup = window._catGroupByCategory;
    list = list.slice().sort(function(a, b) {
      return (byGroup ? catOrder[a.category] - catOrder[b.category] : 0) || _catRichness(b) - _catRichness(a)
        || String(a.organization_name).localeCompare(String(b.organization_name));
    });
  }
  if (near) {
    list = list.map(function(d) {
      var km = (d.latitude != null && d.longitude != null) ? _distKm(near.lat, near.lng, d.latitude, d.longitude) : null;
      return Object.assign({}, d, { _km: km });
    }).sort(function(a, b) { return (a._km == null) - (b._km == null) || (a._km || 0) - (b._km || 0); });
  }
  var cnt = document.getElementById('cat-count');
  if (cnt) cnt.textContent = list.length === entries.length
    ? t('dir.count_all', '{count} listings').replace('{count}', entries.length)
    : t('dir.count_some', '{shown} of {count} listings').replace('{shown}', list.length).replace('{count}', entries.length);
  document.querySelectorAll('.dir-chip').forEach(function(b) { b.classList.toggle('active', !!q && b.textContent.toLowerCase() === q); });
  var groupByCat = window._catGroupByCategory && !near;
  var html = note;
  var lastCat = null;
  var total = list.length;
  list = list.slice(0, window._catShown || window._catFirstPage || CAT_PAGE);
  list.forEach(function(d) {
    if (groupByCat && d.category !== lastCat) {
      lastCat = d.category;
      html += '<div class="dir-group-head">' + esc(_catLabel(d.category)) + '</div>';
    }
    var v = d.is_verified ? '<span class="dir-verified" title="Verified">&#10003;</span>' : '';
    var loc = [d.location, d.country].filter(Boolean).join(', ');
    if (d._km != null) loc = _fmtDist(d._km) + (loc ? ' · ' + loc : '');
    html += '<div class="dir-row">' + _dirThumbHtml(d) + '<div class="dir-row-body">'
      + '<div class="dir-row-main">' + v
      + '<a class="ltitle" href="/listing/' + esc(d.id) + '" onclick="showDetail(\'directory\',\'' + escJs(d.id) + '\');return false;">' + esc(d.organization_name) + '</a>'
      + (loc ? '<span class="lmeta">' + esc(loc) + '</span>' : '') + '</div>'
      + (d.description === undefined ? '<div class="dir-row-desc" data-desc-id="' + esc(d.id) + '"></div>'
        : d.description ? '<div class="dir-row-desc">' + esc(d.description.substring(0, 170)) + (d.description.length > 170 ? '...' : '') + '</div>' : '')
      + '</div></div>';
  });
  _fillCatDescs(list);
  if (total > list.length) {
    var next = Math.min(CAT_PAGE, total - list.length);
    html += '<button type="button" class="ev-more more-toggle cat-more" onclick="_catShowMore()">'
      + esc(t('dir.show_more', 'Show {n} more ({left} left)').replace('{n}', next).replace('{left}', total - list.length)) + '</button>';
  }
  box.innerHTML = html;
  // Keep the URL in sync with the filter (no new history entries while typing)
  clearTimeout(_catFilterTimer);
  _catFilterTimer = setTimeout(function() {
    if (!/^\/(category|region)\//.test(location.pathname)) return;
    var url = location.pathname + (q ? '?q=' + encodeURIComponent(q) : '');
    if (url !== location.pathname + location.search) history.replaceState(Object.assign({}, history.state || {}, { q: q }), '', url);
  }, 400);
}

// A listing's category as people read it, in the page's language (owner, 2026-11-30: listing pages showed
// the database names "CHRISTIAN_COMMUNITY" and "Category: medicine")
function _catLabel(slug) {
  var m = { waldorf: ['catmeta.waldorf_name', 'Waldorf & Education'], biodynamic: ['catmeta.biodynamic_name', 'Biodynamic Agriculture'],
    eurythmy: ['catmeta.arts_name', 'Arts & Eurythmy'], medicine: ['catmeta.medicine_name', 'Anthroposophic Medicine'],
    camphill: ['catmeta.camphill_name', 'Camphill'], community: ['catmeta.camphill_name', 'Community'], eldercare: ['dir.cat_eldercare', 'Eldercare'], apitherapy: ['dir_cat_labels.apitherapy', 'Apitherapy (Bee Therapies)'],
    online: ['catmeta.online_name', 'Online Resources'], social_media: ['catmeta.social_media_name', 'Social Media'],
    societies: ['catmeta.societies_name', 'Societies & Branches'], christian_community: ['catmeta.the_christian_community_name', 'The Christian Community'],
    science: ['catmeta.science___technology_name', 'Science & Technology'], esoteric: ['catmeta.esoteric_name', 'Esoteric Studies'] };
  var s = String(slug || '');
  if (m[s]) return t(m[s][0], m[s][1]);
  s = s.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── REGION & VERIFIED PAGES (sidebar "region" and "status" links used to run a text search) ──
var REGIONS = {
  'north-america': { label: 'North America', countries: ['USA', 'United States', 'Canada', 'Mexico'] },
  'latin-america': { label: 'Latin America', countries: ['Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru', 'Mexico'] },
  'europe':        { label: 'Europe', countries: ['Germany', 'Switzerland', 'Austria', 'France', 'Netherlands', 'Norway', 'Sweden', 'Denmark', 'Finland', 'Italy', 'Spain', 'Czech Republic', 'Hungary', 'Romania', 'Estonia', 'Latvia', 'Russia', 'Belgium', 'Portugal', 'Poland', 'Lithuania', 'Luxembourg', 'Slovenia', 'Croatia', 'Georgia'] },
  'uk-ireland':    { label: 'UK & Ireland', countries: ['UK', 'United Kingdom', 'Ireland'] },
  'africa':        { label: 'Africa', countries: ['South Africa', 'Kenya', 'Tanzania', 'Botswana', 'Egypt', 'Namibia'] },
  'asia':          { label: 'Asia', countries: ['India', 'Japan', 'China', 'South Korea', 'Taiwan', 'Thailand', 'Philippines', 'Vietnam', 'Israel', 'Malaysia', 'Indonesia', 'Turkey'] },
  'australia-nz':  { label: 'Australia & New Zealand', countries: ['Australia', 'New Zealand'] },
  'international': { label: 'International & Online', countries: ['International', 'Online'] },
  'verified':      { label: 'Verified organizations', verified: true }
};

async function showRegion(key, skipPush, opts) {
  window._catFirstPage = CAT_PAGE;   // region pages keep the usual first page
  _clearPlaceFaq();
  opts = opts || {};
  var r = REGIONS[key];
  if (!r) { showSec('directory', skipPush); return; }
  captureCurrentSection('category');
  _setCatHero(null);   // region pages have no picture: do not keep the last category's
  var rLabel = t('region.' + key.replace(/-/g, '_'), r.label);
  document.getElementById('cat-page-label').textContent = rLabel;
  document.getElementById('cat-page-desc').textContent = r.verified
    ? t('region.verified_desc', 'Organizations whose details have been checked by the Sophia Commons team.')
    : t('region.desc', 'Anthroposophical schools, farms, clinics, communities and resources in {region}.').replace('{region}', rLabel);
  var container = document.getElementById('cat-page-content');
  container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted);">' + t('common.loading') + '</div>';
  showSec('category', true);
  var path = '/region/' + key + (opts.q ? '?q=' + encodeURIComponent(opts.q) : '');
  updateSEOMeta(rLabel + ' | Sophia Commons Directory', document.getElementById('cat-page-desc').textContent, '/region/' + key);
  if (!skipPush && location.pathname + location.search !== path) history.pushState({ type: 'region', key: key, q: opts.q || '' }, '', path);
  if (!sbReady()) { container.innerHTML = '<div class="empty-note">The directory is offline right now. Please try again shortly.</div>'; return; }
  try {
    var list = await _sbAllRows(function() {
      var q = _sb.from('directory_entries')
        .select('id, organization_name, description, location, country, is_verified, tags, category, city, latitude, longitude, photo_url')
        .eq('status', 'approved');
      q = r.verified ? q.eq('is_verified', true) : q.in('country', r.countries);
      return q.order('category').order('organization_name').order('id');
    });
    if (!list.length) {
      container.innerHTML = '<div class="empty-note">' + esc(t('region.empty', 'No listings here yet.')) + ' <a href="#" onclick="showSubmitForm();return false;">' + esc(t('region.add_first', 'Add the first one')) + '</a></div>';
      return;
    }
    window._catGroupByCategory = true;
    window._catEntries = list;
    container.innerHTML = _dirListShell(list, opts.q || '');
    _applyCatFilter(opts.q || '');
  } catch (e) {
    container.innerHTML = '<div class="empty-note">Could not load this region. Please try again.</div>';
  }
}

// ── COUNTRY AND CATEGORY-IN-COUNTRY PAGES ──
// The deploy writes static copies of these (automation/prerender.mjs, same labels); this shows the
// live list when the page is opened in the app. Keep PLACE_CATS in step with automation/seo_html.mjs.
var PLACE_CATS = {
  'waldorf-education': ['Waldorf & Steiner Schools', ['waldorf']],
  'biodynamic-agriculture': ['Biodynamic & Demeter Farms', ['biodynamic']],
  'the-christian-community': ['The Christian Community', ['christian_community']],
  'community-camphill': ['Camphill & Social Therapy', ['camphill', 'community']],
  'anthroposophic-medicine': ['Anthroposophic Medicine', ['medicine']],
  'arts-eurythmy': ['Eurythmy & the Arts', ['eurythmy']],
  'societies-organizations': ['Anthroposophical Societies & Branches', ['societies']],
  'science-technology': ['Goethean Science & Technology', ['science']],
  'online-resources': ['Anthroposophical Resources', ['online']]
};
var COUNTRY_SLUG_ALIAS = { 'united-states': ['USA', 'United States'], 'united-kingdom': ['UK', 'United Kingdom'] };
var COUNTRY_LABEL = { USA: 'United States', UK: 'United Kingdom' };
var COUNTRY_WITH_THE = ['United States', 'United Kingdom', 'Netherlands', 'Czech Republic', 'Philippines', 'Dominican Republic', 'United Arab Emirates'];

// Country pages in the reader's language (2026-12-09): the stored English name goes to an ISO code, and
// Intl.DisplayNames gives the name in German, Spanish or Russian ("Deutschland", "Alemania", "Германия").
var COUNTRY_CODE_ALIAS = { USA: 'US', 'United States': 'US', UK: 'GB', 'United Kingdom': 'GB', 'Czech Republic': 'CZ', Turkey: 'TR',
  'South Korea': 'KR', 'Ivory Coast': 'CI', Macedonia: 'MK', 'North Macedonia': 'MK', Swaziland: 'SZ', Burma: 'MM', 'The Netherlands': 'NL',
  Holland: 'NL', Palestine: 'PS', Russia: 'RU', Taiwan: 'TW', Vietnam: 'VN', 'Cape Verde': 'CV', 'East Timor': 'TL' };
// German needs an article for a few countries: "in den USA", "in der Schweiz"
var COUNTRY_IN_DE = { US: 'den USA', CH: 'der Schweiz', NL: 'den Niederlanden', TR: 'der Türkei', GB: 'Großbritannien', CZ: 'Tschechien',
  PH: 'den Philippinen', AE: 'den Vereinigten Arabischen Emiraten', SK: 'der Slowakei', UA: 'der Ukraine', DO: 'der Dominikanischen Republik',
  IR: 'dem Iran', MN: 'der Mongolei', CI: 'der Elfenbeinküste' };
var _countryCodes = null;
function _countryCode(name) {
  if (COUNTRY_CODE_ALIAS[name]) return COUNTRY_CODE_ALIAS[name];
  try {
    if (!_countryCodes) {
      var en = new Intl.DisplayNames(['en'], { type: 'region' });
      _countryCodes = {};
      NL_COUNTRIES.forEach(function(c) { _countryCodes[String(en.of(c)).toLowerCase()] = c; });
    }
  } catch (e) { return null; }
  return _countryCodes[String(name || '').toLowerCase()] || null;
}
function _uiLang() { return (typeof SC_I18N !== 'undefined' && SC_I18N.getLang && SC_I18N.getLang()) || 'en'; }
// The country's name in the page's language
function _countryName(name) {
  var lang = _uiLang(), code = lang === 'en' ? null : _countryCode(name);
  if (!code) return COUNTRY_LABEL[name] || name;
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || name; } catch (e) { return COUNTRY_LABEL[name] || name; }
}
// The form that follows "in": "the United States", "den USA", "Alemania"
function _countryIn(name) {
  var lang = _uiLang(), label = _countryName(name);
  if (lang === 'en') return (COUNTRY_WITH_THE.indexOf(label) !== -1 ? 'the ' : '') + label;
  if (lang === 'de') { var c = _countryCode(name); if (c && COUNTRY_IN_DE[c]) return COUNTRY_IN_DE[c]; }
  return label;
}
// "Waldorf & Steiner Schools in Germany", in the page's language
function _placeCatLabel(catSlug, where) {
  var pc = PLACE_CATS[catSlug];
  return t('place.cat_' + catSlug.replace(/-/g, '_'), pc[0] + ' in {place}').replace('{place}', where);
}

// City pages (/country/<country>/<city>): keep _citySlug in step with citySlug() in automation/seo_html.mjs
// Letters that do not split into a base letter and an accent are spelled out (Haßfurt -> hassfurt, Næstved -> naestved,
// Москва -> moskva) instead of being dropped; old slugs that lost them redirect in _redirects (2026-12-09).
var SLUG_LETTERS = { 'ß': 'ss', 'æ': 'ae', 'ø': 'o', 'œ': 'oe', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i',
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l',
  'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh',
  'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya', 'і': 'i', 'ї': 'yi', 'є': 'ye', 'ґ': 'g' };
function _citySlug(s) {
  return String(s || '').toLowerCase().replace(/[ßæøœłđðþıа-яёіїєґ]/g, function(c) { return SLUG_LETTERS[c]; })
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function showPlace(catSlug, cSlug, skipPush, cityKey) {
  var pc = catSlug ? PLACE_CATS[catSlug] : null;
  if (catSlug && !pc) { showSec('directory', skipPush); return; }
  captureCurrentSection('category');
  _setCatHero(null);
  var container = document.getElementById('cat-page-content');
  var guess = COUNTRY_SLUG_ALIAS[cSlug] ? COUNTRY_SLUG_ALIAS[cSlug][0] : cSlug.split('-').map(function(w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
  // L is the stored (English) country name; a city page names the city, a country page the country, in the page's language
  var setHead = function(L) {
    var where = cityName ? cityName + ', ' + _countryName(L) : _countryIn(L);
    var label = pc ? _placeCatLabel(catSlug, where) : t('place.anthroposophy_in', 'Anthroposophy in {country}').replace('{country}', where);
    document.getElementById('cat-page-label').textContent = label;
    document.getElementById('cat-page-desc').textContent = t('region.desc', 'Anthroposophical schools, farms, clinics, communities and resources in {region}.').replace('{region}', where);
    if (!keepStatic) updateSEOMeta(label + ' | Sophia Commons', document.getElementById('cat-page-desc').textContent, path);
  };
  var cityName = '';
  var path = catSlug ? '/category/' + catSlug + '/' + cSlug : '/country/' + cSlug + (cityKey ? '/' + cityKey : '');
  // Opened straight from the deploy's static copy: keep its fuller title and description
  var canon = document.querySelector('link[rel="canonical"]');
  var canonHref = canon ? canon.getAttribute('href') : '';
  var keepStatic = !!(skipPush && (canonHref === 'https://sophiacommons.org' + path || canonHref === 'https://sophiacommons.org/de' + path));
  if (!keepStatic) _clearPlaceFaq();   // answers belong to the page they were built for
  setHead(guess);
  container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted);">' + t('common.loading') + '</div>';
  showSec('category', true);
  if (!skipPush && location.pathname !== path) history.pushState({ type: 'place', cat: catSlug || '', country: cSlug, city: cityKey || '' }, '', path);
  if (!sbReady()) { container.innerHTML = '<div class="empty-note">The directory is offline right now. Please try again shortly.</div>'; return; }
  try {
    var list = await _sbAllRows(function() {
      var q = _sb.from('directory_entries')
        .select('id, organization_name, description, location, country, is_verified, tags, category, city, latitude, longitude, photo_url')
        .eq('status', 'approved');
      // the slug drops accents and punctuation, so match the country name loosely (czech-republic -> czech%republic)
      q = COUNTRY_SLUG_ALIAS[cSlug] ? q.in('country', COUNTRY_SLUG_ALIAS[cSlug]) : q.ilike('country', cSlug.replace(/-/g, '%'));
      if (pc) q = q.in('category', pc[1]);
      return q.order('category').order('organization_name').order('id');
    });
    if (cityKey) {
      list = list.filter(function(e) { return _citySlug(e.city) === cityKey; });
      if (list.length) cityName = list[0].city;
    }
    if (!list.length) {
      container.innerHTML = '<div class="empty-note">' + esc(t('region.empty', 'No listings here yet.')) + ' <a href="#" onclick="showSubmitForm();return false;">' + esc(t('region.add_first', 'Add the first one')) + '</a></div>';
      return;
    }
    setHead(list[0].country);
    window._catGroupByCategory = !pc;
    window._catEntries = list;
    container.innerHTML = _dirListShell(list, '');
    _applyCatFilter('');
    if (!pc) _placeEvents(container, COUNTRY_SLUG_ALIAS[cSlug] || [list[0].country], cityKey, cityName || (COUNTRY_LABEL[list[0].country] || list[0].country));
  } catch (e) {
    container.innerHTML = '<div class="empty-note">Could not load this page. Please try again.</div>';
  }
}

// Upcoming in-person events on country and city pages (owner, 2026-11-04). Keep the matching in step
// with placeEvents() in automation/prerender.mjs: same country names, city by _citySlug.
var PLACE_EVENTS_MAX = 6;
async function _placeEvents(container, countries, cityKey, where) {
  try {
    // In person or both: hybrid events have a real place too
    var r = await _sb.from('events').select('id, title, title_en, lang, start_date, is_all_day, is_online, address, city, location_name')
      .in('status', ['upcoming', 'ongoing']).or('is_online.eq.false,address.not.is.null,location_name.is.null,location_name.not.ilike.*online*')
      .in('country', countries)
      .gte('start_date', new Date(Date.now() - 864e5).toISOString()).order('start_date').limit(100);
    var list = (r.data || []).filter(function(e) { return _eventMode(e) !== 'online' && (!cityKey || _citySlug(e.city) === cityKey); }).slice(0, PLACE_EVENTS_MAX);
    if (!list.length || !container.isConnected) return;
    container.insertAdjacentHTML('afterbegin', '<section class="place-events"><h2>' + esc(t('place.events_in', 'Upcoming events in {where}').replace('{where}', where)) + '</h2><ul>'
      + list.map(function(e) {
        var day = e.is_all_day ? localDate(String(e.start_date).slice(0, 10), { weekday: 'short', month: 'short', day: 'numeric' })
          : localDate(e.start_date, { weekday: 'short', month: 'short', day: 'numeric' });
        return '<li><span class="place-ev-date">' + esc(day) + '</span> <a href="/event/' + esc(e.id) + '" onclick="showDetail(\'event\',\'' + escJs(e.id) + '\');return false;">' + esc(_dbEvTitle(e)) + '</a>' + _dbEvLangTag(e)
          + (e.city && !cityKey ? ' <span class="lmeta">' + esc(e.city) + '</span>' : '') + '</li>';
      }).join('') + '</ul>'
      + '<p><a href="/events" onclick="showSec(\'events\');return false;">' + esc(t('place.all_events', 'All events')) + ' &rarr;</a></p></section>');
  } catch (e) { /* the listings are shown either way */ }
}

// ── ELDERCARE: real directory listings instead of placeholder names ──
var _eldercareLoaded = false;
async function loadEldercareLive() {
  if (_eldercareLoaded || !sbReady()) return;
  var box = document.getElementById('eldercare-live');
  if (!box) return;
  try {
    var list = await _sbAllRows(function() {
      return _sb.from('directory_entries')
        .select('id, organization_name, description, location, country, is_verified, tags, photo_url')
        .eq('status', 'approved').eq('category', 'eldercare').order('country').order('organization_name').order('id');
    });
    if (!list.length) return;
    _eldercareLoaded = true;
    var byCountry = {};
    list.forEach(function(d) { var c = d.country || 'Other'; (byCountry[c] = byCountry[c] || []).push(d); });
    var html = '<div class="catgrid" style="margin-bottom:20px;">';
    Object.keys(byCountry).sort(function(a, b) { return byCountry[b].length - byCountry[a].length; }).forEach(function(c) {
      html += '<div class="catblock"><div class="catblock-head"><h3>' + esc(c) + '</h3><span class="alllink">' + byCountry[c].length + '</span></div><ul>'
        + byCountry[c].map(function(d) {
          return '<li><a href="/listing/' + esc(d.id) + '" onclick="showDetail(\'directory\',\'' + escJs(d.id) + '\');return false;">' + esc(d.organization_name) + (d.is_verified ? '<sup>&#10003;</sup>' : '') + '</a>'
            + (d.location ? ' <span class="lmeta">' + esc(d.location) + '</span>' : '') + '</li>';
        }).join('') + '</ul></div>';
    });
    html += '</div>';
    box.innerHTML = html;
    var cur = document.getElementById('eldercare-curated');
    if (cur) cur.style.display = 'none';
    var lbl = document.getElementById('eldercare-seclabel');
    if (lbl) lbl.innerHTML = esc(t('eldercare.label', 'Eldercare')) + ' &nbsp;&middot;&nbsp; ' + esc(t('eldercare.count_live', '{count} listings in {countries} countries').replace('{count}', list.length).replace('{countries}', Object.keys(byCountry).length));
  } catch (e) {}
}

// ── WIRE PLACEHOLDER LINKS ──
// About 150 links on Home / Browse / Eldercare pointed at "#" and either jumped to the Browse
// page or ran a free-text search for the link's words. Each now opens its parent category,
// pre-filtered to that topic, with a real, shareable URL.
var SUBCAT_QUERY = {
  'schools directory': '', 'center for anthroposophy': 'center for anthroposophy',
  'teacher training programs': 'teacher training', 'teacher training': 'teacher training',
  'curriculum resources': 'curriculum', 'tutoring & homeschool': 'homeschool', 'tutoring services': 'tutoring',
  'homeschool support': 'homeschool', 'csa farm shares': 'csa', 'farm apprenticeships': 'apprentice',
  'demeter-certified farms': 'demeter', 'demeter farms': 'demeter', 'seed suppliers': 'seed',
  'training programs': 'training', 'eurythmy training programs': 'training', 'eurythmy training': 'training',
  'performance companies': 'stage', 'classes & workshops': 'workshop', 'artistic commissions': 'art',
  'commissions': 'art', 'speech formation': 'speech', 'clinics & hospitals': 'clinic', 'practitioners directory': '',
  'practitioners': '', 'weleda products': 'weleda', 'wala remedies': 'wala', 'therapeutic eurythmy': 'therapeutic',
  'camphill communities': '', 'co-worker positions': 'co-worker', 'intentional communities': 'intentional',
  'volunteer opportunities': 'volunteer', 'study groups & circles': 'study', 'online courses': 'course',
  'reading circles': 'reading', 'lectures & seminars': 'lecture', 'meditation groups': 'meditation',
  'local branches': 'branch', 'seminars & retreats': 'seminar', 'youth groups': 'youth'
};
var HEAD_I18N_TO_CAT = {
  'catmeta.housing_name': 'housing & room rent', 'catmeta.online_name': 'online resources',
  'home.podcasts_media': 'podcasts & media', 'eldercare.senior_living': 'eldercare', 'eldercare.home_care': 'eldercare',
  'eldercare.biography_work': 'eldercare', 'eldercare.therapeutic': 'eldercare', 'eldercare.threshold': 'eldercare',
  'eldercare.training': 'eldercare'
};

function _catNameForBlock(block) {
  var h3 = block.querySelector('.catblock-head h3');
  if (!h3) return null;
  var m = (h3.getAttribute('onclick') || '').match(/showCategory\('([^']+)'/);
  if (m) return m[1];
  return HEAD_I18N_TO_CAT[h3.getAttribute('data-i18n')] || null;
}

function _catPath(name, q) {
  return '/category/' + _catSlug(name) + (q ? '?q=' + encodeURIComponent(q) : '');
}

function _wirePlaceholderLinks() {
  document.querySelectorAll('.catblock').forEach(function(block) {
    var name = _catNameForBlock(block);
    if (!name) return;
    var h3 = block.querySelector('.catblock-head h3');
    if (h3 && !h3.getAttribute('onclick')) {
      h3.style.cursor = 'pointer';
      h3.addEventListener('click', function() { showCategory(name); });
    }
    block.querySelectorAll('a[href="#"]').forEach(function(a) {
      var oc = a.getAttribute('onclick') || '';
      if (!/doSearch\(\)|showSec\('(browse|eldercare)'\)|^return false;?$/.test(oc)) return;
      var text = a.textContent.replace(/[\u2713\u2714\u2192]/g, '').trim().toLowerCase();
      var isAll = /^view all|^\d|^all /.test(text) || !text;
      var q = isAll ? '' : (SUBCAT_QUERY.hasOwnProperty(text) ? SUBCAT_QUERY[text] : text);
      a.removeAttribute('onclick');
      a.setAttribute('href', _catPath(name, q));
      a.addEventListener('click', function(e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault(); e.stopPropagation();
        showCategory(name, false, { q: q });
      });
    });
    // Count badges like "312 →" open the category too
    block.querySelectorAll('.catblock-head .alllink').forEach(function(b) {
      b.style.cursor = 'pointer';
      b.addEventListener('click', function(e) { e.stopPropagation(); showCategory(name); });
    });
  });

  // Sidebar region / status links
  var regionMap = { 'sidebar.region_north_america': 'north-america', 'sidebar.region_europe': 'europe',
    'sidebar.region_uk_ireland': 'uk-ireland', 'sidebar.region_australia_nz': 'australia-nz',
    'sidebar.region_international': 'international', 'sidebar.region_latin_america': 'latin-america',
    'sidebar.region_africa': 'africa', 'sidebar.region_asia': 'asia', 'sidebar.status_verified': 'verified' };
  Object.keys(regionMap).forEach(function(k) {
    document.querySelectorAll('[data-i18n="' + k + '"]').forEach(function(a) {
      var key = regionMap[k];
      a.removeAttribute('onclick');
      a.setAttribute('href', '/region/' + key);
      a.addEventListener('click', function(e) { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); showRegion(key); });
    });
  });
  document.querySelectorAll('[data-i18n="sidebar.status_all"]').forEach(function(a) {
    a.removeAttribute('onclick'); a.setAttribute('href', '/directory');
    a.addEventListener('click', function(e) { e.preventDefault(); showSec('directory'); });
  });
}
_wirePlaceholderLinks();

// Classified sections (Free & Sharing, Jobs, Housing, Marketplace) have no posts yet. Say so
// plainly and invite the first post, instead of showing invented counts.
// Classified sections and their categories.id (Free & Sharing has no category yet, so it stays empty)
var CLASSIFIED_CAT_IDS = { 'jobs & volunteering': 11, 'housing & room rent': 10, 'marketplace': 9 };

async function _markEmptyClassifieds() {
  if (!sbReady()) return;
  try {
    var r = await _sb.from('listings').select('category_id').eq('status', 'active').limit(1000);
    if (r.error) return;
    var counts = {};
    (r.data || []).forEach(function(x) { counts[x.category_id] = (counts[x.category_id] || 0) + 1; });
    document.querySelectorAll('.catblock').forEach(function(block) {
      var name = _catNameForBlock(block);
      var meta = name && catMeta[name.toLowerCase()];
      if (!meta || meta.dirCat || block.querySelector('.catblock-empty')) return;
      var n = counts[CLASSIFIED_CAT_IDS[name.toLowerCase()]] || 0;
      if (n) { var cb = block.querySelector('.catblock-head .alllink'); if (cb) { cb.hidden = false; cb.textContent = n + ' \u2192'; } return; }
      block.classList.add('is-empty');
      var badge = block.querySelector('.catblock-head .alllink');
      if (badge) { badge.hidden = false; badge.textContent = t('classifieds.new', 'new'); badge.classList.add('badge-new'); }
      block.insertAdjacentHTML('beforeend', '<div class="catblock-empty">' + esc(t('classifieds.no_posts', 'No posts yet.')) + ' <a href="#" onclick="showSubmitForm();return false;">' + esc(t('classifieds.post_first', 'Post the first one')) + '</a></div>');
    });
    // Sidebar badges for classified sections show the live post count (hidden when there are none)
    document.querySelectorAll('#leftbar [onclick*="showCategory("]').forEach(function(el) {
      var m = (el.getAttribute('onclick') || '').match(/showCategory\('([^']+)'/);
      var badge = el.nextElementSibling;
      if (!m || !badge || !badge.classList.contains('cbadge')) return;
      var key = m[1].toLowerCase();
      if (!(key in CLASSIFIED_CAT_IDS)) return;
      var n = counts[CLASSIFIED_CAT_IDS[key]] || 0;
      badge.textContent = n ? String(n) : '';
      badge.hidden = !n;
    });
  } catch (e) {}
}

// Static headlines that only ran an empty search: on the News page they become plain text
// (there is no article to open yet); elsewhere they open the News page.
(function() {
  document.querySelectorAll('a[href="#"][onclick*="doSearch()"]').forEach(function(a) {
    if (a.closest('#leftbar')) return;
    if (a.closest('#sec-news')) {
      var span = document.createElement('span');
      span.className = a.className || 'ltitle';
      span.innerHTML = a.innerHTML;
      a.replaceWith(span);
    } else if (a.closest('.trendblock') || a.closest('.evrow')) {
      a.removeAttribute('onclick'); a.setAttribute('href', '/news');
      a.addEventListener('click', function(e) { e.preventDefault(); showSec('news'); });
    }
  });
})();

// Room message history (simulated, replace with Supabase realtime)
// (Removed: a set of invented sample conversations that were shown as real member messages
// whenever a room was empty.)
const roomHistory = {};

// ── NAVIGATION ──
// Section-to-path mapping for SEO-friendly URLs
const SEC_PATHS = {
  home: '/', news: '/news', events: '/events', browse: '/browse',
  directory: '/directory', books: '/resources', podcasts: '/podcasts',
  memorial: '/memorial', eldercare: '/eldercare', blog: '/blog', chat: '/chat', privacy: '/privacy', terms: '/terms', about: '/about', digest: '/digest',
  'event-new': '/events/new', 'my-events': '/my-events', account: '/account', advent: '/advent', saved: '/saved'
};
const PATH_TO_SEC = {};
Object.keys(SEC_PATHS).forEach(function(k) { PATH_TO_SEC[SEC_PATHS[k]] = k; });
PATH_TO_SEC['/books'] = 'books';   // old address of Resources, still opens it (owner, 2026-11-27)

function _getSecMeta() {
  return {
    home:      { title: t('meta.title', "Sophia Commons | Anthroposophical Community Directory"), desc: t('meta.og_description', 'The free global directory for the anthroposophical community. Find Waldorf schools, biodynamic farms, Camphill communities, eurythmy, anthroposophic medicine, events, and more.') },
    advent:    { title: 'Advent and the Holy Nights | Sophia Commons', desc: 'Advent gatherings near you, a daily Advent calendar, the festival dates, the Holy Nights and Rudolf Steiner\'s Christmas lectures.' },
    blog:      { title: t('meta.blog_title', 'Blog | Sophia Commons'), desc: t('meta.blog_desc', 'Articles and reflections from the anthroposophical community.') },
    news:      { title: t('meta.news_title', "News | Sophia Commons"), desc: t('meta.news_desc', 'Latest news from the anthroposophical world - Waldorf education, biodynamic agriculture, eurythmy, Camphill communities, and spiritual science.') },
    events:    { title: t('meta.events_title', "Events & Calendar | Sophia Commons"), desc: t('meta.events_desc', 'Upcoming anthroposophical events, conferences, workshops, study groups, and retreats worldwide.') },
    browse:    { title: t('meta.browse_title', "Browse Categories | Sophia Commons"), desc: t('meta.browse_desc', 'Browse Waldorf schools, biodynamic farms, Camphill communities, eurythmy programs, anthroposophic medicine, and more by category.') },
    directory: { title: t('meta.directory_title', "Global Directory | Sophia Commons"), desc: t('meta.directory_desc', 'Interactive map and directory of 430+ anthroposophical organizations across 30+ countries worldwide.') },
    books:     { title: t('meta.books_title', 'Resources | Sophia Commons'), desc: t('meta.books_desc', 'Rudolf Steiner catalog and the top 50 anthroposophical books.') },
    podcasts:  { title: t('meta.podcasts_title', 'Social Media | Sophia Commons'), desc: t('meta.podcasts_desc', 'Anthroposophical podcasts, YouTube channels, archives and media.') },
    memorial:  { title: t('meta.memorial_title', "Profiles | Sophia Commons"), desc: t('meta.memorial_desc', 'Honoring members of the anthroposophical community who have crossed the threshold.') },
    marketplace: { title: t('meta.marketplace_title', "Marketplace | Sophia Commons"), desc: t('meta.marketplace_desc', 'Buy, sell, share and swap within the anthroposophical community: books, crafts, biodynamic goods and more.') },
    chat:      { title: t('meta.chat_title', 'Community Chat | Sophia Commons'), desc: t('meta.chat_desc', 'Live conversation rooms for members of the anthroposophical community.') },
    about:     { title: 'About | Sophia Commons', desc: 'Sophia Commons is a free, community-maintained directory for the anthroposophical world.' },
    privacy:   { title: 'Privacy | Sophia Commons', desc: 'What Sophia Commons collects, why, and how to have your data corrected or deleted.' },
    digest:    { title: t('meta.digest_title', 'Weekly digest archive | Sophia Commons'), desc: t('meta.digest_desc', 'Every past issue of the Sophia Commons weekly email: upcoming events, new videos and new places in the anthroposophical world.') },
    'event-new': { title: t('org.meta_new', 'Create an event | Sophia Commons'), desc: t('org.meta_new_desc', 'Create your event page on Sophia Commons, share it with your group and collect sign-ups.') },
    'my-events': { title: t('org.meta_mine', 'My events | Sophia Commons'), desc: t('org.meta_new_desc', 'Create your event page on Sophia Commons, share it with your group and collect sign-ups.') },
    account:   { title: t('acc.meta_title', 'Account settings | Sophia Commons'), desc: t('acc.meta_desc', 'Your Sophia Commons account: password, events and listings.') },
    terms:     { title: 'Terms of use | Sophia Commons', desc: 'The simple terms for using and contributing to the Sophia Commons directory.' }
  };
}
var SEC_META = null;

function updateSEOMeta(title, desc, path) {
  document.title = title;
  var metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', desc);
  var ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', title);
  var ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', desc);
  var twTitle = document.querySelector('meta[name="twitter:title"]');
  if (twTitle) twTitle.setAttribute('content', title);
  var twDesc = document.querySelector('meta[name="twitter:description"]');
  if (twDesc) twDesc.setAttribute('content', desc);
  var fullUrl = 'https://sophiacommons.org' + (path || '/');
  var canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute('href', fullUrl);
  var ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content', fullUrl);
  var twUrl = document.querySelector('meta[name="twitter:url"]');
  if (twUrl) twUrl.setAttribute('content', fullUrl);
}

var _robotsDefault = null;
function _setRobots(value) {
  var m = document.querySelector('meta[name="robots"]');
  if (!m) return;
  if (_robotsDefault === null) _robotsDefault = m.getAttribute('content') || '';
  m.setAttribute('content', value || _robotsDefault);
}

function showSec(id, skipPush) {
  if (id !== 'detail') document.body.classList.remove('ev-focus');
  var oldLd = document.getElementById('detail-jsonld'); if (oldLd) oldLd.remove();
  // News lives inside the combined Events & News page (below the events)
  var _toNews = (id === 'news');
  if (_toNews) id = 'events';
  if (!document.getElementById('sec-' + id)) id = 'home';
  var oldSr = document.querySelector('#sec-browse .search-results'); if (oldSr) oldSr.remove();   // search results belong to /search only
  document.querySelectorAll('.pagesec').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('#mainnav button').forEach(b => b.classList.remove('active'));
  document.getElementById('sec-' + id).classList.add('active');
  const btn = document.getElementById('nav-' + id);
  if (btn) btn.classList.add('active');
  _promoteSecH1(document.getElementById('sec-' + id));
  window.scrollTo(0,0);
  if (id === 'directory' && !mapLoaded) loadMap();
  if (id === 'eldercare') loadEldercareLive();
  // Sections that are not built at startup render when first opened (and refresh on later opens)
  if (id === 'events') { renderCalendar(); renderEventList(); renderSeminars(); }
  if (id === 'books' && typeof renderTop50Books === 'function') renderTop50Books();
  if (id === 'books') { _ensureBooksLoaded(); _mergeOnlineListings(); }
  if (id === 'podcasts' && typeof renderYouTubeChannels === 'function') renderYouTubeChannels();
  if (id === 'podcasts' && typeof renderFacebookPages === 'function') renderFacebookPages();
  if (id === 'podcasts') { renderVideoSpotlight(); renderSocialReddit(); renderSubstack(); }
  if (id === 'home') renderHomeExtras();
  if (id === 'digest') renderDigestArchive();
  // Organizer pages are private: not for search engines (the robots tag goes back to normal elsewhere)
  _setRobots(id === 'event-new' || id === 'my-events' || id === 'account' || id === 'saved' ? 'noindex, nofollow' : null);
  if (id === 'saved' && typeof renderSaved === 'function') renderSaved();
  if (id === 'account' && typeof renderAccount === 'function') renderAccount();
  if (id === 'event-new' && typeof renderEventForm === 'function') renderEventForm();
  if (id === 'my-events' && typeof renderMyEvents === 'function') renderMyEvents();
  if (id === 'blog' && typeof loadBlogList === 'function') loadBlogList();
  if (id === 'advent' && typeof renderAdvent === 'function') renderAdvent();
  if (id === 'admin') { if (!isAdmin()) { showSec('home'); return; } initAdminPanel(); }
  if (_toNews) _openNewsSection();
  closeMobileMenu();
  _syncMainNav();
  // Update SEO meta
  var secMeta = _getSecMeta();
  var meta = secMeta[id];
  if (meta) updateSEOMeta(meta.title, meta.desc, SEC_PATHS[id] || '/');
  // Push SEO-friendly URL
  if (!skipPush && SEC_PATHS.hasOwnProperty(id)) {
    var path = SEC_PATHS[id];
    if (window.location.pathname !== path) {
      history.pushState({ type: 'section', id: id }, '', path);
    }
  }
}

// One visible H1 per page: the open section's label (e.g. "Waldorf & education") becomes the H1 and
// the previous one goes back to a div. All sections share one document, so a fixed H1 in each would
// put a dozen H1s on every page. Home keeps its own (sr-only) H1; detail pages render theirs.
function _swapTag(el, tag) {
  var n = document.createElement(tag);
  Array.prototype.forEach.call(el.attributes, function (a) { n.setAttribute(a.name, a.value); });
  while (el.firstChild) n.appendChild(el.firstChild);
  el.replaceWith(n);
  return n;
}
function _promoteSecH1(sec) {
  document.querySelectorAll('h1.seclabel').forEach(function (h) { _swapTag(h, 'div'); });
  if (!sec || sec.id === 'sec-home' || sec.id === 'sec-detail') return;
  var lab = sec.querySelector('.seclabel');
  if (lab) _swapTag(lab, 'h1');
}

function handleChat() {
  showSec('chat');
  if (!signedIn) openModal();
}

// ── MOBILE MENU ──
function _setMobileMenu(open) {
  var lb = document.getElementById('leftbar');
  var hb = document.getElementById('hamburger-btn');
  var ov = document.getElementById('menu-overlay');
  var hdr = document.getElementById('site-header');
  if (!lb || !hb || open === lb.classList.contains('mobile-open')) return;
  // The menu sits below the sticky header, so start it where the header ends
  if (open && hdr) lb.style.top = Math.max(0, Math.round(hdr.getBoundingClientRect().bottom)) + 'px';
  lb.classList.toggle('mobile-open', open);
  hb.classList.toggle('active', open);
  if (ov) ov.classList.toggle('active', open);
  hb.setAttribute('aria-expanded', open ? 'true' : 'false');
  hb.setAttribute('aria-label', open ? t('a11y.close_nav') : t('a11y.open_nav'));
}
function toggleMobileMenu() {
  var lb = document.getElementById('leftbar');
  _setMobileMenu(!(lb && lb.classList.contains('mobile-open')));
}
function closeMobileMenu() { _setMobileMenu(false); }
// "More" in the bottom bar of the separate pages (/library) comes here as /?menu=1 and opens the menu (owner, 2026-11-30)
var _openMenuOnLoad = /[?&]menu=1(&|$)/.test(location.search);   // read now: the router may tidy the URL before load
window.addEventListener('load', function() {
  if (!_openMenuOnLoad) return;
  if (/[?&]menu=1/.test(location.search)) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  if (window.innerWidth <= 768) setTimeout(function() { _setMobileMenu(true); }, 300);   // after the first page has drawn
});
// Outside links and email open elsewhere, so close the phone menu behind them
document.addEventListener('click', function(e) {
  if (e.target.closest && e.target.closest('#leftbar a[target="_blank"], #leftbar a[href^="mailto:"]')) closeMobileMenu();
});

// Phone nav strip scrolls sideways: keep the current button in view, hide the hint at the end
function _syncMainNav() {
  var nav = document.getElementById('mainnav'), wrap = document.getElementById('mainnav-wrap');
  if (!nav || !wrap) return;
  var btn = nav.querySelector('button.active');
  if (btn && nav.scrollWidth > nav.clientWidth) {
    var left = btn.offsetLeft - nav.offsetLeft, right = left + btn.offsetWidth;
    if (left < nav.scrollLeft || right > nav.scrollLeft + nav.clientWidth - 44) nav.scrollLeft = Math.max(0, left - 20);
  }
  wrap.classList.toggle('at-end', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4);
}
(function() {
  var nav = document.getElementById('mainnav');
  if (nav) nav.addEventListener('scroll', function() {
    var wrap = document.getElementById('mainnav-wrap');
    if (wrap) wrap.classList.toggle('at-end', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4);
  }, { passive: true });
  window.addEventListener('resize', _syncMainNav);
})();

// ── STICKY NAV SCROLL ──
var _scrollTicking = false;
window.addEventListener('scroll', () => {
  if (!_scrollTicking) {
    _scrollTicking = true;
    requestAnimationFrame(() => {
      const header = document.getElementById('site-header');
      if (header) header.classList.toggle('scrolled', window.scrollY > 50);
      _scrollTicking = false;
    });
  }
});

// ── SCROLL ANIMATIONS ──
document.addEventListener('DOMContentLoaded', () => {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
  // Measure every box first, then change classes: mixing the two forced a fresh layout per box
  const els = Array.prototype.filter.call(document.querySelectorAll('.reveal'), el => !el.classList.contains('visible'));
  const tops = els.map(el => el.getBoundingClientRect().top);
  els.forEach((el, i) => _armReveal(el, observer, tops[i]));
});

// Fade in only boxes that start below the first screen; anything already in view stays as painted.
function _armReveal(el, observer, top) {
  if (el.classList.contains('visible')) return;
  if (top === undefined) top = el.getBoundingClientRect().top;
  if (top < window.innerHeight) { el.classList.add('visible'); return; }
  el.classList.add('armed');
  observer.observe(el);
}

// ── SPA ROUTER (SEO-friendly URLs) ──
function routeFromPath(pathname, isPopstate) {
  // Language versions (/de/..., /es/..., /ru/...) show the same live page; the prefix only picks the language (i18n.js)
  var p = (pathname || '/').replace(/^\/(de|es|ru)(?=\/|$)/, '') || '/';
  var skip = true; // never pushState when routing from URL

  // Site search: /search?q=... (also the WebSite SearchAction target in index.html)
  if (p === '/search') {
    var sq = (new URLSearchParams(window.location.search).get('q') || '').trim();
    if (!sq) { showSec('browse', skip); return; }
    if (sbReady()) _doSupabaseSearch(sq, skip); else _doLocalSearch(sq.toLowerCase(), skip);
    return;
  }

  // Private claim link from an invite email: /claim/<token> (claims.js)
  var claimMatch = p.match(/^\/claim\/([A-Za-z0-9_-]+)$/);
  if (claimMatch && typeof openClaimLink === 'function') { openClaimLink(claimMatch[1]); return; }

  // Section routes
  if (PATH_TO_SEC[p]) {
    showSec(PATH_TO_SEC[p], skip);
    return;
  }

  // Category route: /category/:slug
  // Country and category-in-country pages: /country/germany, /category/waldorf-education/germany
  var cityMatch = p.match(/^\/country\/([a-z0-9-]+)\/([a-z0-9-]+)$/);
  if (cityMatch) { showPlace(null, cityMatch[1], skip, cityMatch[2]); return; }
  var placeMatch = p.match(/^\/country\/([a-z0-9-]+)$/) || p.match(/^\/category\/([a-z0-9-]+)\/([a-z0-9-]+)$/);
  if (placeMatch) {
    if (placeMatch[2]) showPlace(placeMatch[1], placeMatch[2], skip); else showPlace(null, placeMatch[1], skip);
    return;
  }

  var catMatch = p.match(/^\/category\/([^\/]+)$/);
  if (catMatch) {
    var catRaw = catMatch[1];
    try { catRaw = decodeURIComponent(catRaw); } catch (e) {}
    var catName = catRaw.replace(/-/g, ' ');
    var qp = new URLSearchParams(window.location.search).get('q') || '';
    showCategory(catName, skip, { q: qp });
    return;
  }

  // Newsletter confirmation / unsubscribe links
  var nlMatch = p.match(/^\/newsletter\/(confirm|unsubscribe)$/);
  if (nlMatch) {
    handleNewsletterLink(nlMatch[1], new URLSearchParams(window.location.search).get('t') || '');
    return;
  }

  // Region route: /region/:key  (also /region/verified)
  var regMatch = p.match(/^\/region\/([a-z-]+)$/);
  if (regMatch) {
    showRegion(regMatch[1], skip, { q: new URLSearchParams(window.location.search).get('q') || '' });
    return;
  }

  // Blog article: /blog/:slug
  var blogMatch = p.match(/^\/blog\/([a-z0-9-]+)$/);
  if (blogMatch && typeof showBlogPost === 'function') { showBlogPost(blogMatch[1], skip); return; }

  // Memorial route: /memorial/:slug
  var memMatch = p.match(/^\/memorial\/([^\/]+)$/);
  if (memMatch) {
    var slug = memMatch[1];
    try { slug = decodeURIComponent(slug); } catch (e) {}
    showMemorialDetail(_memorialNameFromSlug(slug), skip);
    return;
  }

  // Detail routes: /listing/:id, /event/:id, /article/:id, /classified/:id
  var detailMatch = p.match(/^\/(listing|event|article|classified|channel)\/([^\/]+)$/);
  if (detailMatch) {
    var typeMap = { listing: 'directory', event: 'event', article: 'news', classified: 'listing', channel: 'channel' };
    showDetail(typeMap[detailMatch[1]], detailMatch[2], skip);
    return;
  }

  // Fallback: show home
  showSec('home', skip);
}

// Handle browser back/forward
window.addEventListener('popstate', function(e) {
  // The address decides the language (/de/... German, /event/... English): follow it on Back and Forward
  if (typeof SC_I18N !== 'undefined' && SC_I18N.followUrl) SC_I18N.followUrl();
  if (e.state) {
    if (e.state.type === 'search') {
      _doSupabaseSearch(e.state.q || '', true);
    } else if (e.state.type === 'section') {
      showSec(e.state.id, true);
    } else if (e.state.type === 'detail') {
      showDetail(e.state.detailType, e.state.detailId, true);
    } else if (e.state.type === 'blog' && typeof showBlogPost === 'function') {
      showBlogPost(e.state.slug, true);
    } else if (e.state.type === 'memorial') {
      showMemorialDetail(e.state.name, true);
    } else if (e.state.type === 'region') {
      showRegion(e.state.key, true, { q: e.state.q || '' });
    } else if (e.state.type === 'category') {
      showCategory(e.state.name, true, { q: e.state.q || '' });
    } else {
      routeFromPath(window.location.pathname, true);
    }
  } else {
    routeFromPath(window.location.pathname, true);
  }
});

// Route on initial page load
var _routePending = false;
document.addEventListener('DOMContentLoaded', function() {
  // Replace current state so back button works from the initial page
  var p = window.location.pathname;
  if (PATH_TO_SEC[p]) {
    history.replaceState({ type: 'section', id: PATH_TO_SEC[p] }, '', p);
  }
  // Only route if not on root (home is default)
  if (p !== '/') {
    // A /de/, /es/ or /ru/ address: wait for its words so the page draws once, in its language
    var ul = typeof SC_I18N !== 'undefined' && SC_I18N.urlLang ? SC_I18N.urlLang(p) : null;
    if (ul && ul !== 'en' && !SC_I18N._ready) {
      _routePending = true;
      var go = function() { window.removeEventListener('i18n-ready', go); _routePending = false; routeFromPath(window.location.pathname, false); };
      window.addEventListener('i18n-ready', go);
    } else {
      routeFromPath(p, false);
    }
  }
});

// ── MODAL ──
var _modalReturnFocus = null;
function openModal() {
  _modalReturnFocus = document.activeElement;
  _authShowForm();
  document.getElementById('modal-overlay').classList.add('open');
  setTimeout(() => document.getElementById('login-email').focus(), 80);
}
function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
  if (_modalReturnFocus && _modalReturnFocus.focus) { try { _modalReturnFocus.focus(); } catch (e) {} }
  _modalReturnFocus = null;
}
// Escape closes any open dialog / popup
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape') return;
  var mo = document.getElementById('modal-overlay');
  if (mo && mo.classList.contains('open')) { closeModal(); return; }
  if (document.querySelector('.day-popup')) { closeDayPopup(); return; }
  document.querySelectorAll('.modal-overlay.open, .overlay.open, [id$="-overlay"].open').forEach(function(el) { el.classList.remove('open'); });
  var rm = document.getElementById('report-modal');
  if (rm && rm.style.display && rm.style.display !== 'none') closeReportModal();
  var so = document.getElementById('submit-overlay');
  if (so && so.style.display && so.style.display !== 'none') so.style.display = 'none';
  var lb = document.getElementById('leftbar');
  if (lb && lb.classList.contains('mobile-open')) toggleMobileMenu();
});
// Keep Tab focus inside an open dialog (sign-in, report)
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Tab') return;
  var dlg = null;
  var mo = document.getElementById('modal-overlay');
  if (mo && mo.classList.contains('open')) dlg = document.getElementById('modal-box');
  var rm = document.getElementById('report-modal');
  if (!dlg && rm && rm.style.display && rm.style.display !== 'none') dlg = rm.querySelector('.report-modal-content');
  if (!dlg) dlg = document.querySelector('.day-popup');
  if (!dlg) return;
  var f = Array.prototype.filter.call(dlg.querySelectorAll('a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea'),
    function(el) { return el.offsetParent !== null; });
  if (!f.length) return;
  var first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!dlg.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
});

// Keyboard access for clickable rows/cards rendered as <div onclick>
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  var el = e.target;
  if (!el || !el.matches || !el.matches('[data-kbd-click]')) return;
  e.preventDefault();
  el.click();
});
function _enhanceClickables(root) {
  (root || document).querySelectorAll('.lrow[onclick], .evrow[onclick], .detail-related-card[onclick], .memorial-card[onclick], .mp-card[onclick], .mc-d.has-event[onclick]').forEach(function(el) {
    if (el.hasAttribute('data-kbd-click')) return;
    el.setAttribute('data-kbd-click', '');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  });
}
if (window.MutationObserver) {
  var _kbdPending = false;
  new MutationObserver(function() {
    if (_kbdPending) return; _kbdPending = true;
    requestAnimationFrame(function() { _kbdPending = false; _enhanceClickables(document); });
  }).observe(document.body, { childList: true, subtree: true });
}
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('modal-overlay')) closeModal();
});

// ── AUTH ──
let authMode = 'signin';

function toggleAuthMode(e) {
  if (e) e.preventDefault();
  const errEl = document.getElementById('auth-error');
  errEl.style.display = 'none';
  if (authMode === 'signin') {
    authMode = 'signup';
    document.getElementById('modal-title').textContent = t('modal.title_signup');
    document.getElementById('modal-desc').textContent = t('modal.desc_signup');
    document.getElementById('auth-btn').textContent = t('modal.btn_signup');
    document.getElementById('toggle-signup').style.display = 'none';
    document.getElementById('toggle-signin').style.display = 'inline';
    document.getElementById('modal-nl-note').style.display = 'flex';
    document.getElementById('pass-hint').hidden = false;
    document.getElementById('login-pass').setAttribute('autocomplete', 'new-password');
  } else {
    authMode = 'signin';
    document.getElementById('modal-title').textContent = t('modal.title_signin');
    document.getElementById('modal-desc').textContent = t('modal.desc_signin');
    document.getElementById('auth-btn').textContent = t('modal.btn_signin');
    document.getElementById('toggle-signup').style.display = 'inline';
    document.getElementById('toggle-signin').style.display = 'none';
    document.getElementById('modal-nl-note').style.display = 'none';
    document.getElementById('pass-hint').hidden = true;
    document.getElementById('login-pass').setAttribute('autocomplete', 'current-password');
  }
}
function togglePassShow() {
  var i = document.getElementById('login-pass'), b = document.getElementById('pass-show'), show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  b.textContent = show ? t('auth.hide', 'Hide') : t('auth.show', 'Show');
  b.setAttribute('aria-pressed', show ? 'true' : 'false');
}
function _authShowForm() {
  var sent = document.getElementById('auth-sent'), wrap = document.getElementById('auth-form-wrap');
  if (sent) sent.hidden = true;
  if (wrap) wrap.hidden = false;
}
var _authSentTo = '';
function _authShowSent(email) {
  _authSentTo = email;
  document.getElementById('auth-sent-text').textContent = t('auth.sent_text', 'We sent a link to {email}. Click it and you are signed in. Your account is ready right after.').replace('{email}', email);
  document.getElementById('auth-form-wrap').hidden = true;
  document.getElementById('auth-sent').hidden = false;
  document.getElementById('modal-title').textContent = t('auth.almost', 'Almost there');
  document.getElementById('modal-desc').textContent = '';
}
async function authResend() {
  var b = document.getElementById('auth-resend');
  if (!_authSentTo || !sbReady()) return;
  b.disabled = true;
  var r = await _sb.auth.resend({ type: 'signup', email: _authSentTo, options: { emailRedirectTo: 'https://sophiacommons.org/' } });
  b.textContent = r.error ? t('auth.resend_wait', 'Please wait a minute, then try again.') : t('auth.resent', 'Sent again. Check your inbox.');
  setTimeout(function () { b.disabled = false; b.textContent = t('auth.resend', 'Send the email again'); }, 60000);
}
function authBackToForm(e) {
  if (e) e.preventDefault();
  _authShowForm();
  document.getElementById('modal-title').textContent = t('modal.title_signup');
  document.getElementById('modal-desc').textContent = t('modal.desc_signup');
  document.getElementById('login-email').focus();
}

async function doSignIn() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-pass').value;
  const errEl = document.getElementById('auth-error');
  errEl.style.display = 'none';

  if (!email) { document.getElementById('login-email').focus(); return; }
  if (!password || password.length < 6) {
    errEl.textContent = t('auth.password_min');
    errEl.style.display = 'block';
    return;
  }

  if (!sbReady()) {
    errEl.textContent = t('auth.service_unavailable');
    errEl.style.display = 'block';
    return;
  }

  const btn = document.getElementById('auth-btn');
  btn.disabled = true;
  btn.textContent = authMode === 'signin' ? t('auth.signing_in') : t('auth.creating_account');

  let result;
  if (authMode === 'signup') {
    // The newsletter flag rides along in user metadata; a database trigger subscribes the member
    // once they confirm their email (backend/migrations/RUN_THIS_2026-10-16_members_newsletter.sql).
    const newsletter = document.getElementById('signup-newsletter').checked;
    result = await _sb.auth.signUp({ email, password, options: { emailRedirectTo: 'https://sophiacommons.org/', data: { newsletter } } });
  } else {
    result = await _sb.auth.signInWithPassword({ email, password });
  }

  btn.disabled = false;
  btn.textContent = authMode === 'signin' ? t('modal.btn_signin') : t('modal.btn_signup');

  if (result.error) {
    var m = result.error.message || '';
    if (/not confirmed/i.test(m)) { _authShowSent(email); return; }   // signed up earlier, link not clicked yet: offer to resend
    if (/already registered|already exists/i.test(m)) {
      if (authMode === 'signup') toggleAuthMode();
      errEl.textContent = t('auth.already', 'There is already an account with this email. Sign in with your password, or use Forgot password.');
    } else if (/sending (confirmation|magic link|recovery)? ?email|error sending/i.test(m)) {
      errEl.textContent = t('auth.send_failed', 'We could not send the confirmation email right now. Please try again in a few minutes, or write to hello@sophiacommons.org.');
    } else if (/invalid login credentials/i.test(m)) {
      errEl.textContent = t('auth.wrong_pass', 'That email and password do not match. Try again, or use Forgot password.');
    } else errEl.textContent = m;
    errEl.style.display = 'block';
    return;
  }

  // Email confirmation is on: sign-up returns no session until the link in the email is clicked.
  // An address that already has an account also comes back with no session and no identities.
  if (authMode === 'signup' && !result.data.session) {
    var ids = result.data.user && result.data.user.identities;
    if (ids && !ids.length) {
      toggleAuthMode();
      errEl.textContent = t('auth.already', 'There is already an account with this email. Sign in with your password, or use Forgot password.');
      errEl.style.display = 'block';
      return;
    }
    document.getElementById('login-pass').value = '';
    _authShowSent(email);
    return;
  }

  username = email.split('@')[0];
  signedIn = true;
  closeModal();
  applySignedInState();
}

function applySignedInState() {
  document.getElementById('uname').textContent = username;
  document.getElementById('user-chip').style.display = 'inline';
  document.getElementById('signin-link').style.display = 'none';
  document.getElementById('nav-chat').classList.remove('locked');
  document.getElementById('chat-uname').textContent = username;
  document.getElementById('chat-signedin').classList.add('vis');
  document.getElementById('chat-gate-wrap').style.display = 'none';
  document.getElementById('chat-app').classList.add('vis');
  document.getElementById('chat-input').placeholder = t('chat.input_placeholder').replace('{room}', 'general').replace('{username}', username);
  scrollMsgs();
  updateAdminVisibility();
  var me = document.getElementById('myevents-link'); if (me) me.style.display = 'inline';
  var ac = document.getElementById('account-link'); if (ac) ac.style.display = 'inline';
  if (document.getElementById('sec-account') && document.getElementById('sec-account').classList.contains('active') && typeof renderAccount === 'function') renderAccount();
  if (typeof organizerAuthChanged === 'function') organizerAuthChanged();
  if (typeof claimAuthChanged === 'function') claimAuthChanged();
  if (typeof savedAuthChanged === 'function') savedAuthChanged();
  if (typeof profilesAuthChanged === 'function') profilesAuthChanged();
  _resumeAfterSignIn();
}

async function doSignOut() {
  if (sbReady()) await _sb.auth.signOut();
  signedIn = false; username = '';
  document.getElementById('user-chip').style.display = 'none';
  document.getElementById('signin-link').style.display = 'inline';
  document.getElementById('nav-chat').classList.add('locked');
  document.getElementById('chat-signedin').classList.remove('vis');
  document.getElementById('chat-gate-wrap').style.display = 'block';
  document.getElementById('chat-app').classList.remove('vis');
  updateAdminVisibility();
  var me = document.getElementById('myevents-link'); if (me) me.style.display = 'none';
  var ac = document.getElementById('account-link'); if (ac) ac.style.display = 'none';
  if (typeof savedAuthChanged === 'function') savedAuthChanged();
  if (typeof profilesAuthChanged === 'function') profilesAuthChanged();
  showSec('home');
}

async function doPasswordReset(e) {
  if (e) e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const errEl = document.getElementById('auth-error');
  if (!email || !email.includes('@')) {
    errEl.textContent = t('auth.reset_prompt');
    errEl.style.display = 'block';
    return;
  }
  if (!sbReady()) return;
  await _sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin
  });
  errEl.style.display = 'none';
  document.getElementById('modal-desc').textContent = t('auth.reset_sent');
}

// Auto-restore session on page load
function _applyAuthDetail(detail) {
  if (!detail || signedIn) return;
  username = detail.username;
  signedIn = true;
  applySignedInState();
}
window.addEventListener('supabase-auth-ready', function(e) { _applyAuthDetail(e.detail); });
// The session check in index.html can finish before this (large) script has loaded,
// in which case the event above was missed. Apply the stored session once this whole file has run:
// applying it right here threw (ADMIN_EMAILS further down was still undefined) and stopped the rest of the script.
if (window._scAuthDetail) setTimeout(function () { _applyAuthDetail(window._scAuthDetail); }, 0);

// ── CHAT ──
let currentRoom = 'general';
let chatSubscription = null;
let presenceChannel = null;
let typingTimeout = null;
let typingUsers = {};

function _renderMsg(m, isMine, msgId) {
  var deleteBtn = isMine && msgId && String(msgId).indexOf('tmp-') !== 0 ? '<button class="msg-delete" onclick="deleteMsg(\'' + escJs(msgId) + '\',this)" title="Delete message" aria-label="Delete message">&times;</button>' : '';
  var cls = isMine ? 'msg mine' : 'msg';
  var av = String(m.av || '').replace(/&[a-z#0-9]+;/gi, '').charAt(0) || '?';
  return '<div class="' + cls + '" data-msg-id="' + esc(msgId || '') + '"><div class="av" aria-hidden="true">' + esc(av) + '</div><div class="bub"><div class="bmeta"><span class="nm">' + esc(m.nm) + '</span>' + esc(m.t) + deleteBtn + '</div><div class="btxt">' + esc(m.txt) + '</div></div></div>';
}

async function switchRoom(el, name, desc, count) {
  document.querySelectorAll('.ritem').forEach(r => r.classList.remove('active'));
  el.classList.add('active');
  const b = el.querySelector('.unread'); if (b) b.remove();
  currentRoom = name;
  document.getElementById('room-title').textContent = '# ' + name;
  document.getElementById('room-desc').textContent = desc;
  document.getElementById('chat-input').placeholder = t('chat.input_placeholder').replace('{room}', name).replace('{username}', username);
  const msgs = document.getElementById('messages');
  var typingEl = document.getElementById('typing-indicator');
  if (typingEl) typingEl.textContent = '';
  typingUsers = {};

  let hist = [];
  try {
    const { data, error } = await _sb
      .from('chat_messages')
      .select('*')
      .eq('room', name)
      .order('created_at', { ascending: true })
      .limit(50);
    if (!error && data && data.length > 0) {
      var uid = window._supabaseUser ? window._supabaseUser.id : null;
      hist = data.map(m => ({
        av: (m.username || 'U')[0].toUpperCase(),
        nm: m.username || 'User',
        t: new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),
        txt: m.content,
        id: m.id,
        mine: uid && m.user_id === uid
      }));
    } else {
      hist = (roomHistory[name] || []).map(m => Object.assign({}, m, {id: null, mine: false}));
    }
  } catch(e) {
    hist = (roomHistory[name] || []).map(m => Object.assign({}, m, {id: null, mine: false}));
  }

  msgs.innerHTML = (hist.length ? '' : '<div class="chat-empty">' + esc(t('chat.empty_room', 'No messages here yet. Say hello and start the conversation.')) + '</div>')
    + hist.map(m => _renderMsg(m, m.mine, m.id)).join('')
    + '<div class="msg sys"><div class="av">&middot;</div><div class="bub"><div class="btxt">' + t('chat.you_joined').replace('{room}', name) + '</div></div></div>';
  scrollMsgs();

  // Clean up previous subscriptions
  if (chatSubscription && sbReady()) { _sb.removeChannel(chatSubscription); }
  if (presenceChannel && sbReady()) { _sb.removeChannel(presenceChannel); }
  if (!sbReady()) return;

  // Real-time messages (INSERT + DELETE)
  chatSubscription = _sb
    .channel('room-' + name)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'chat_messages',
      filter: 'room=eq.' + name
    }, (payload) => {
      const m = payload.new;
      if (m.user_id && window._supabaseUser && m.user_id === window._supabaseUser.id) return;
      var msg = {
        av: (m.username || 'U')[0].toUpperCase(),
        nm: m.username || 'User',
        t: new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),
        txt: m.content
      };
      var ce1 = document.querySelector('#messages .chat-empty'); if (ce1) ce1.remove();
      document.getElementById('messages').insertAdjacentHTML('beforeend', _renderMsg(msg, false, m.id));
      scrollMsgs();
    })
    .on('postgres_changes', {
      event: 'DELETE',
      schema: 'public',
      table: 'chat_messages',
      filter: 'room=eq.' + name
    }, (payload) => {
      var el = document.querySelector('[data-msg-id="' + payload.old.id + '"]');
      if (el) el.remove();
    })
    .subscribe();

  // Presence tracking (real online count)
  presenceChannel = _sb.channel('presence-' + name, { config: { presence: { key: username || 'anon' } } });
  presenceChannel.on('presence', { event: 'sync' }, () => {
    var state = presenceChannel.presenceState();
    var onlineCount = Object.keys(state).length;
    document.getElementById('online-ct').textContent = String.fromCharCode(9679) + ' ' + t('chat.online_count').replace('{count}', onlineCount);
  });
  // Typing indicator via broadcast
  presenceChannel.on('broadcast', { event: 'typing' }, (payload) => {
    var who = payload.payload.username;
    if (who === username) return;
    typingUsers[who] = Date.now();
    _updateTypingIndicator();
    setTimeout(function() { delete typingUsers[who]; _updateTypingIndicator(); }, 3000);
  });
  presenceChannel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      await presenceChannel.track({ username: username, online_at: new Date().toISOString() });
    }
  });
}

function _updateTypingIndicator() {
  var el = document.getElementById('typing-indicator');
  if (!el) return;
  var names = Object.keys(typingUsers);
  if (names.length === 0) { el.textContent = ''; return; }
  if (names.length === 1) { el.textContent = names[0] + ' ' + t('chat.is_typing'); return; }
  if (names.length === 2) { el.textContent = names[0] + ' ' + t('chat.and') + ' ' + names[1] + ' ' + t('chat.are_typing'); return; }
  el.textContent = t('chat.several_typing');
}

function broadcastTyping() {
  if (!presenceChannel || !username) return;
  if (typingTimeout) clearTimeout(typingTimeout);
  presenceChannel.send({ type: 'broadcast', event: 'typing', payload: { username: username } });
  typingTimeout = setTimeout(function() { typingTimeout = null; }, 2000);
}

async function deleteMsg(msgId, btn) {
  if (!msgId || !sbReady()) return;
  try {
    var res = await _sb.from('chat_messages').delete().eq('id', msgId).select('id');
    if (res.error || !res.data || !res.data.length) {
      scNotify('This message could not be deleted.');
      return;
    }
    var row = btn.closest('.msg');
    if (row) row.remove();
  } catch(e) { console.warn('Delete failed:', e); }
}

async function sendMsg() {
  const inp = document.getElementById('chat-input');
  const txt = inp.value.trim(); if (!txt) return;
  const msgs = document.getElementById('messages');
  const time = new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  var uid = window._supabaseUser ? window._supabaseUser.id : null;

  var tmpId = 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  var tmpMsg = {av: (username[0] || '?').toUpperCase(), nm: username, t: time, txt: txt};
  var ce0 = msgs.querySelector('.chat-empty'); if (ce0) ce0.remove();
  msgs.insertAdjacentHTML('beforeend', _renderMsg(tmpMsg, true, tmpId));
  inp.value = ''; scrollMsgs();
  var pending = msgs.querySelector('[data-msg-id="' + tmpId + '"]');

  try {
    if (!sbReady()) throw new Error('offline');
    var { data, error } = await _sb.from('chat_messages').insert({
      room: currentRoom,
      username: username,
      user_id: uid,
      content: txt
    }).select().single();
    if (error) throw error;
    // Update this message's placeholder id with the real one (unique per send)
    if (pending && data) {
      pending.setAttribute('data-msg-id', data.id);
      var bm = pending.querySelector('.bmeta');
      if (bm && !bm.querySelector('.msg-delete')) bm.insertAdjacentHTML('beforeend', '<button class="msg-delete" onclick="deleteMsg(\'' + escJs(data.id) + '\',this)" title="Delete message" aria-label="Delete message">&times;</button>');
    }
  } catch(e) {
    console.warn('Chat insert failed:', e);
    if (pending) {
      pending.classList.add('failed');
      var meta = pending.querySelector('.bmeta');
      if (meta) meta.insertAdjacentHTML('beforeend', ' <span class="msg-failed" role="status">not sent</span>');
    }
  }
}
function scrollMsgs() { const m = document.getElementById('messages'); m.scrollTop = m.scrollHeight; }
// Escape text for safe use in HTML content AND attribute values (quotes included).
function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/`/g,'&#96;');
}
// Only allow http(s), mailto and tel links; anything else (javascript:, data:) becomes '#'.
function safeUrl(u) {
  if (!u) return '#';
  try {
    var parsed = new URL(String(u).trim(), window.location.origin);
    return /^(https?|mailto|tel):$/.test(parsed.protocol) ? parsed.href : '#';
  } catch (e) { return '#'; }
}
function escUrl(u) { return esc(safeUrl(u)); }

// On-page message in place of window.alert(): does not block the page, is read out by screen
// readers (role=status), closes itself after a while and can be dismissed.
var SC_NOTIFY_MS = 7000;
function scNotify(msg) {
  if (!msg) return;
  var box = document.getElementById('sc-notify');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sc-notify';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  var item = document.createElement('div');
  item.className = 'sc-notify-item';
  item.innerHTML = '<span>' + esc(String(msg)) + '</span><button type="button" aria-label="' + esc(t('common.close', 'Close')) + '">&times;</button>';
  var remove = function () { if (item.parentNode) item.parentNode.removeChild(item); };
  item.querySelector('button').onclick = remove;
  box.appendChild(item);
  setTimeout(remove, SC_NOTIFY_MS);
}
// Escape a value for use inside a single-quoted JS string within an HTML attribute.
function escJs(s) {
  return esc(String(s === null || s === undefined ? '' : s).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r?\n/g,' '));
}

// ── MEMORIAL SEARCH & DIRECTORY ──
function filterMemorials() {
  const q = document.getElementById('memorial-search').value.trim().toLowerCase();
  const cards = document.querySelectorAll('.memorial-card');
  let visible = 0;
  cards.forEach(card => {
    const name = (card.getAttribute('data-name') || '').toLowerCase();
    const text = card.textContent.toLowerCase();
    if (!q || name.includes(q) || text.includes(q)) {
      card.style.display = '';
      visible++;
    } else {
      card.style.display = 'none';
    }
  });
  document.getElementById('memorial-count').textContent = t('memorial.showing_count').replace('{count}', visible);
}

// ══════════════════════════════════════════
//  MEMORIAL DETAIL PROFILES
// ══════════════════════════════════════════

var MEMORIAL_PROFILES = {
  'Rudolf Steiner': {
    name: 'Rudolf Steiner',
    years: '1861 \u2013 1925',
    born: 'February 27, 1861 \u2014 Kraljevec, Austria-Hungary (now Croatia)',
    died: 'March 30, 1925 \u2014 Dornach, Switzerland',
    photo: 'https://upload.wikimedia.org/wikipedia/commons/f/f5/Steiner_um_1905.jpg',
    summary: 'Founder of anthroposophy, Waldorf education, biodynamic agriculture, and anthroposophic medicine.',
    bio: '<p>Rudolf Joseph Lorenz Steiner was an Austrian philosopher, social reformer, architect, esotericist, and claimed clairvoyant. He gained initial recognition at the end of the nineteenth century as a literary critic and published philosophical works including <em>The Philosophy of Freedom</em> (1894).</p>'
      + '<p>At the beginning of the twentieth century he founded a spiritual movement \u2014 anthroposophy \u2014 with roots in German idealist philosophy and theosophy. He characterized it as a path of knowledge leading from the spiritual in the human being to the spiritual in the universe.</p>'
      + '<p>Steiner\'s work led to innovations in education (Waldorf schools, now numbering over 1,000 worldwide), agriculture (biodynamic farming), medicine (anthroposophic medicine), special education (the Camphill movement), economics (threefold social order), drama, speech, and the movement art of eurythmy.</p>'
      + '<p>He designed 17 buildings, including the First and Second Goetheanum in Dornach, Switzerland, which remains the world center of the anthroposophical movement. His collected works comprise approximately 350 volumes of lectures and 30 written books.</p>',
    contributions: ['Anthroposophy', 'Waldorf Education', 'Biodynamic Agriculture', 'Anthroposophic Medicine', 'Eurythmy', 'Threefold Social Order', 'Goethean Science'],
    works: ['The Philosophy of Freedom (1894)', 'Theosophy (1904)', 'How to Know Higher Worlds (1904)', 'An Outline of Esoteric Science (1910)', 'The Calendar of the Soul (1912)']
  },
  'Marie Steiner-von Sivers': {
    name: 'Marie Steiner-von Sivers',
    years: '1867 \u2013 1948',
    born: 'March 14, 1867 \u2014 W\u0142oc\u0142awek, Congress Poland (Russian Empire)',
    died: 'December 27, 1948 \u2014 Beatenberg, Switzerland',
    photo: 'https://upload.wikimedia.org/wikipedia/commons/e/e8/Marie_Steiner.jpg',
    summary: 'Co-worker of Rudolf Steiner and guardian of his literary estate.',
    bio: '<p>Marie Steiner-von Sivers was born into a Baltic German family. She studied drama and recitation in Paris before meeting Rudolf Steiner in 1900. She became his closest collaborator and they married in 1914.</p>'
      + '<p>Marie played a central role in the development of the Anthroposophical Society. She organized Steiner\'s extensive lecture tours, managed the society\'s publications, and developed speech formation (<em>Sprachgestaltung</em>) and dramatic arts as spiritual disciplines rooted in anthroposophy.</p>'
      + '<p>After Rudolf Steiner\'s death in 1925, Marie devoted herself to preserving and publishing his literary estate, ensuring that his approximately 6,000 lectures and numerous written works would be made available to future generations. She founded the Rudolf Steiner Nachlassverwaltung (Estate Administration).</p>'
      + '<p>Her work in artistic speech and drama laid the foundations for the development of these arts within the anthroposophical movement, influencing Waldorf education and therapeutic practices worldwide.</p>',
    contributions: ['Speech Formation (Sprachgestaltung)', 'Dramatic Arts', 'Steiner Literary Estate Preservation', 'Anthroposophical Society Leadership'],
    works: ['Correspondence and Documents 1901\u20131925 (with Rudolf Steiner)', 'Rudolf Steiner and the Rediscovery of the Mysteries']
  },
  'Ita Wegman': {
    name: 'Ita Wegman',
    years: '1876 \u2013 1943',
    born: 'February 22, 1876 \u2014 Karawang, Dutch East Indies (now Indonesia)',
    died: 'March 4, 1943 \u2014 Arlesheim, Switzerland',
    photo: 'https://upload.wikimedia.org/wikipedia/commons/6/60/Ita_Wegman_1899.jpg',
    summary: 'Co-founder of anthroposophic medicine alongside Rudolf Steiner.',
    bio: '<p>Ita Wegman was born in the Dutch East Indies (present-day Indonesia) to a Dutch colonial family. She studied medicine in Zurich, becoming one of the early women physicians in Switzerland, and obtained her medical degree in 1911.</p>'
      + '<p>She met Rudolf Steiner in 1902 and became deeply involved in anthroposophy. Together with Steiner, she developed anthroposophic medicine \u2014 an integrative approach combining conventional medicine with spiritual insights. They co-authored <em>Fundamentals of Therapy</em> (1925).</p>'
      + '<p>In 1921, she founded the Klinisch-Therapeutisches Institut (Clinical-Therapeutic Institute) in Arlesheim, Switzerland \u2014 the first anthroposophic clinic, which continues today as the Ita Wegman Klinik. She also helped develop curative eurythmy as a therapeutic practice.</p>'
      + '<p>After Steiner\'s death, she served on the Executive Council of the General Anthroposophical Society and continued expanding anthroposophic medicine internationally until her death in 1943.</p>',
    contributions: ['Anthroposophic Medicine', 'Ita Wegman Clinic (Arlesheim)', 'Curative Eurythmy', 'Mistletoe Therapy (Iscador)'],
    works: ['Fundamentals of Therapy (with Rudolf Steiner, 1925)', 'An die Freunde (To the Friends)']
  },
  'Ehrenfried Pfeiffer': {
    name: 'Ehrenfried Pfeiffer',
    years: '1899 \u2013 1961',
    born: 'February 19, 1899 \u2014 Munich, Germany',
    died: 'November 30, 1961 \u2014 Spring Valley, New York, USA',
    photo: null,
    summary: 'Pioneer of biodynamic agriculture in North America.',
    bio: '<p>Ehrenfried Pfeiffer was a soil scientist, author, and leading figure in the biodynamic agriculture movement. As a young man he was personally mentored by Rudolf Steiner, who entrusted him with the practical development of biodynamic farming methods.</p>'
      + '<p>Pfeiffer developed sensitive crystallization methods for evaluating soil and food quality, known as the "Pfeiffer Crystallization Method." This technique uses copper chloride crystallization to assess the vitality and life forces in biological substances.</p>'
      + '<p>He emigrated to the United States in 1933 and established the Threefold Farm in Spring Valley, New York, one of the first biodynamic farms in North America. He also founded a biochemical research laboratory and worked extensively on composting methods.</p>'
      + '<p>His book <em>Bio-Dynamic Farming and Gardening</em> (1938) was instrumental in spreading biodynamic practices throughout the English-speaking world. He trained countless farmers and gardeners in biodynamic methods until his death in 1961.</p>',
    contributions: ['Biodynamic Agriculture in North America', 'Pfeiffer Crystallization Method', 'Threefold Farm', 'Composting Research'],
    works: ['Bio-Dynamic Farming and Gardening (1938)', 'The Earth\'s Face and Human Destiny (1947)', 'Sensitive Crystallization Processes (1936)', 'Soil Fertility, Renewal, and Preservation (1947)']
  },
  'Karl K\u00f6nig': {
    name: 'Karl K\u00f6nig',
    years: '1902 \u2013 1966',
    born: 'September 25, 1902 \u2014 Vienna, Austria',
    died: 'March 27, 1966 \u2014 \u00dcberlingen am Bodensee, Germany',
    photo: null,
    summary: 'Founder of the Camphill movement.',
    bio: '<p>Karl K\u00f6nig was an Austrian pediatrician, educator, and social innovator who founded the Camphill movement \u2014 a worldwide network of intentional communities for people with developmental disabilities.</p>'
      + '<p>Born into a Jewish family in Vienna, K\u00f6nig studied medicine and became interested in curative education through anthroposophy. After the Anschluss in 1938, he fled Austria and eventually settled in Scotland.</p>'
      + '<p>In 1940, he established the first Camphill community at Camphill House near Aberdeen, Scotland, with a group of young Austrian refugees. The community was founded on the principle that every human being, regardless of disability, has inherent dignity and spiritual potential.</p>'
      + '<p>The Camphill movement grew to encompass over 100 communities in more than 20 countries. K\u00f6nig also made significant contributions to curative education and social therapy, and wrote extensively on embryology, the human senses, and the spiritual foundations of community life.</p>',
    contributions: ['Camphill Movement', 'Curative Education', 'Social Therapy', 'Community Building'],
    works: ['The First Three Years of the Child', 'Brothers and Sisters', 'The Human Soul', 'Eternal Individuality']
  },
  'Albert Steffen': {
    name: 'Albert Steffen',
    years: '1884 \u2013 1963',
    born: 'December 10, 1884 \u2014 Wynau, Switzerland',
    died: 'July 13, 1963 \u2014 Dornach, Switzerland',
    photo: 'https://upload.wikimedia.org/wikipedia/commons/f/f8/Albert_Steffen_-_1916.jpg',
    summary: 'Swiss poet, playwright, and president of the General Anthroposophical Society.',
    bio: '<p>Albert Steffen was a Swiss poet, novelist, playwright, and painter who served as president of the General Anthroposophical Society from 1925 until his death in 1963 \u2014 the longest tenure in the society\'s history.</p>'
      + '<p>Steffen initially gained recognition as a literary figure independent of anthroposophy, publishing several novels and volumes of poetry. He met Rudolf Steiner in 1907 and became deeply committed to anthroposophy, viewing it as a wellspring for artistic renewal.</p>'
      + '<p>As president, Steffen guided the society through the turbulent years of World War II and the post-war period. He was also editor of the society\'s weekly journal <em>Das Goetheanum</em> for nearly four decades.</p>'
      + '<p>His literary works \u2014 including novels, dramas, poems, and essays \u2014 sought to unite spiritual insight with artistic expression. He believed that art could serve as a bridge between the spiritual and physical worlds, carrying forward Rudolf Steiner\'s artistic impulse.</p>',
    contributions: ['General Anthroposophical Society Presidency (1925\u20131963)', 'Literary Arts', 'Das Goetheanum Journal Editor', 'Anthroposophical Drama'],
    works: ['Ott, Alois und Werelsche (1907)', 'The Death Experience of Manes (1934)', 'Pilgerfahrt zum Lebensbaum (1953)', 'Begegnungen mit Rudolf Steiner (1926)']
  }
};

// Stable UUID-shaped id derived from a name, so each built-in memorial gets its own
// comment thread (comments.post_id is a uuid; the literal 'memorial' was rejected).
function _nameToUuid(name) {
  var h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762, str = 'memorial:' + name;
  for (var i = 0, k; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  var hex = [h1, h2, h3, h4].map(function(x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16) + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
}
function _memorialSlug(name) { return String(name).replace(/\s+/g, '-').toLowerCase(); }
function _memorialNameFromSlug(slug) {
  var names = Object.keys(MEMORIAL_PROFILES);
  for (var i = 0; i < names.length; i++) { if (_memorialSlug(names[i]) === slug) return names[i]; }
  return slug.replace(/-/g, ' ').replace(/\b\w/g, function(c) { return c.toUpperCase(); });
}

function showMemorialDetail(name, skipPush) {
  captureCurrentSection('detail');
  var container = document.getElementById('detail-content');
  var memPath = '/memorial/' + encodeURIComponent(_memorialSlug(name));
  // Only push when navigating forward; pushing from popstate trapped the Back button.
  if (!skipPush && window.location.pathname !== memPath) {
    history.pushState({ type: 'memorial', name: name }, '', memPath);
  }

  // Check hardcoded profiles first
  var profile = MEMORIAL_PROFILES[name];
  if (profile) {
    container.innerHTML = renderMemorialDetail(profile);
    showSec('detail', true);
    loadMemorialPhotos(name);
    loadComments('memorial', _nameToUuid(name));
    return;
  }

  // Try Supabase
  if (sbReady()) {
    container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-muted);">Loading...</div>';
    showSec('detail', true);
    // Names rebuilt from a URL slug lose hyphens/case, so match case-insensitively with '_' wildcards.
    var nameQ = _sb.from('memorials').select('*').eq('status', 'approved');
    nameQ = skipPush ? nameQ.ilike('name', String(name).replace(/[%_]/g, '').replace(/[\s-]+/g, '_')) : nameQ.eq('name', name);
    nameQ.limit(1).maybeSingle().then(function(result) {
      if (result.error || !result.data) {
        container.innerHTML = renderNotFound();
        return;
      }
      var d = result.data;
      container.innerHTML = renderMemorialDetail({
        id: d.id,
        name: d.name,
        years: d.years || '',
        born: '',
        died: '',
        photo: d.photo_url || null,
        summary: '',
        bio: '<p>' + esc(d.bio) + '</p>',
        contributions: [],
        works: []
      });
      loadMemorialPhotos(d.name);
      loadComments('memorial', d.id);
    });
  } else {
    container.innerHTML = renderNotFound();
    showSec('detail', true);
  }
}

function renderMemorialDetail(d) {
  var initials = d.name.split(' ').map(function(w) { return w[0]; }).join('').substring(0, 2).toUpperCase();
  var avatarContent = d.photo
    ? '<img src="' + esc(d.photo) + '" alt="' + esc(d.name) + '" style="width:100%;height:100%;object-fit:cover;">'
    : '<span style="font-family:Lora,serif;font-size:3rem;color:var(--text-muted);">' + initials + '</span>';

  var contribs = '';
  if (d.contributions && d.contributions.length) {
    contribs = '<div style="margin-top:24px;"><h3 style="font-family:Lora,serif;font-size:1rem;font-weight:700;color:var(--text-primary);margin-bottom:10px;">Key Contributions</h3><div style="display:flex;flex-wrap:wrap;gap:6px;">';
    d.contributions.forEach(function(c) {
      contribs += '<span style="display:inline-block;background:var(--gold-light,#faf6ee);border:1px solid var(--gold,#b8956a);padding:4px 12px;border-radius:50px;font-size:12px;color:var(--gold,#b8956a);font-weight:600;">' + esc(c) + '</span>';
    });
    contribs += '</div></div>';
  }

  var works = '';
  if (d.works && d.works.length) {
    works = '<div style="margin-top:24px;"><h3 style="font-family:Lora,serif;font-size:1rem;font-weight:700;color:var(--text-primary);margin-bottom:10px;">Selected Works</h3><ul style="list-style:none;padding:0;">';
    d.works.forEach(function(w) {
      works += '<li style="font-size:13px;color:var(--text-secondary);padding:6px 0;border-bottom:1px solid var(--border);font-style:italic;">&#128214; ' + esc(w) + '</li>';
    });
    works += '</ul></div>';
  }

  var uploadSection = '';
  if (signedIn) {
    uploadSection = '<div style="margin-top:24px;border-top:1px solid var(--border);padding-top:20px;">'
      + '<h3 style="font-family:Lora,serif;font-size:1rem;font-weight:700;color:var(--text-primary);margin-bottom:8px;">Share a Photo</h3>'
      + '<p style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">Upload a photo of ' + esc(d.name) + ' to share with the community.</p>'
      + '<input type="file" id="memorial-photo-upload" accept="image/*" style="font-size:12px;margin-bottom:8px;">'
      + '<br><button onclick="uploadMemorialPhoto(\'' + escJs(d.name) + '\')" style="padding:8px 18px;background:var(--gold);color:var(--on-gold);border:none;border-radius:50px;font-family:Nunito Sans,sans-serif;font-size:12px;font-weight:600;cursor:pointer;">Upload Photo</button>'
      + '<div id="memorial-upload-status" style="font-size:12px;margin-top:8px;color:var(--text-muted);"></div>'
      + '</div>';
  }

  return '<div style="max-width:700px;margin:0 auto;">'
    // Header with portrait
    + '<div style="text-align:center;margin-bottom:28px;">'
    + '<div style="width:140px;height:140px;border-radius:50%;background:var(--surface);border:3px solid var(--border);margin:0 auto 16px;overflow:hidden;display:flex;align-items:center;justify-content:center;">' + avatarContent + '</div>'
    + '<h1 style="font-family:Lora,Georgia,serif;font-size:1.6rem;font-weight:700;color:var(--text-primary);margin-bottom:4px;">' + esc(d.name) + '</h1>'
    + '<div style="font-size:14px;color:var(--gold,#b8956a);font-weight:600;margin-bottom:6px;">' + esc(d.years) + '</div>'
    + (d.summary ? '<p style="font-size:14px;color:var(--text-muted);font-style:italic;max-width:500px;margin:0 auto;">' + esc(d.summary) + '</p>' : '')
    + '</div>'
    // Life details
    + (d.born || d.died ? '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:24px;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:16px;">'
      + (d.born ? '<div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);font-weight:700;margin-bottom:4px;">Born</div><div style="font-size:13px;color:var(--text-primary);">' + esc(d.born) + '</div></div>' : '')
      + (d.died ? '<div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);font-weight:700;margin-bottom:4px;">Crossed the Threshold</div><div style="font-size:13px;color:var(--text-primary);">' + esc(d.died) + '</div></div>' : '')
      + '</div>' : '')
    // Biography
    + '<div style="font-size:14px;color:var(--text-secondary);line-height:1.75;">' + d.bio + '</div>'
    // Contributions
    + contribs
    // Works
    + works
    // Community photos
    + '<div style="margin-top:24px;border-top:1px solid var(--border);padding-top:20px;">'
    + '<h3 style="font-family:Lora,serif;font-size:1rem;font-weight:700;color:var(--text-primary);margin-bottom:10px;">Community Photos</h3>'
    + '<div id="memorial-photos-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;">'
    + '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:12px;grid-column:1/-1;">Loading photos...</div>'
    + '</div>'
    + '</div>'
    // Upload section (members only)
    + uploadSection
    + renderCommentsSection('memorial', d.id || _nameToUuid(d.name))
    + '</div>';
}

// Load community-uploaded photos for a memorial
async function loadMemorialPhotos(name) {
  var grid = document.getElementById('memorial-photos-grid');
  if (!grid) return;

  if (!sbReady()) {
    grid.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:12px;grid-column:1/-1;">No photos yet. ' + (signedIn ? 'Be the first to share one!' : 'Sign in to upload.') + '</div>';
    return;
  }

  try {
    var { data, error } = await _sb
      .from('memorial_photos')
      .select('id, photo_url, caption, uploaded_by, created_at')
      .eq('memorial_name', name)
      .eq('status', 'approved')
      .order('created_at', { ascending: false });

    if (error || !data || data.length === 0) {
      grid.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:12px;grid-column:1/-1;">No photos yet. ' + (signedIn ? 'Be the first to share one!' : 'Sign in to upload.') + '</div>';
      return;
    }

    grid.innerHTML = data.map(function(p) {
      return '<div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;">'
        + '<img src="' + escUrl(p.photo_url) + '" alt="' + esc(name) + '" style="width:100%;height:100px;object-fit:cover;">'
        + (p.caption ? '<div style="padding:4px 6px;font-size:10px;color:var(--text-muted);">' + esc(p.caption) + '</div>' : '')
        + '</div>';
    }).join('');
  } catch(e) {
    grid.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:12px;grid-column:1/-1;">No photos yet.</div>';
  }
}

// Upload a memorial photo
async function uploadMemorialPhoto(name) {
  var statusEl = document.getElementById('memorial-upload-status');
  var fileInput = document.getElementById('memorial-photo-upload');
  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    statusEl.textContent = 'Please select a photo first.';
    statusEl.style.color = 'var(--error,#c0392b)';
    return;
  }

  if (!sbReady() || !signedIn) {
    statusEl.textContent = 'You must be signed in to upload.';
    statusEl.style.color = 'var(--error,#c0392b)';
    return;
  }

  var file = fileInput.files[0];
  if (file.size > 5 * 1024 * 1024) {
    statusEl.textContent = 'File too large. Max 5MB.';
    statusEl.style.color = 'var(--error,#c0392b)';
    return;
  }

  statusEl.textContent = 'Uploading...';
  statusEl.style.color = 'var(--text-muted)';

  try {
    // Upload to Supabase Storage
    var fileName = 'memorial-' + Date.now() + '-' + file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    var { data: uploadData, error: uploadErr } = await _sb.storage
      .from('memorial-photos')
      .upload(fileName, file, { contentType: file.type });

    if (uploadErr) throw uploadErr;

    // Get public URL
    var { data: urlData } = _sb.storage.from('memorial-photos').getPublicUrl(fileName);
    var photoUrl = urlData.publicUrl;

    // Save record to memorial_photos table (pending approval)
    var { error: insertErr } = await _sb.from('memorial_photos').insert({
      memorial_name: name,
      photo_url: photoUrl,
      uploaded_by: window._supabaseUser ? window._supabaseUser.email : 'anonymous',
      status: 'pending'
    });

    if (insertErr) throw insertErr;

    statusEl.textContent = 'Photo uploaded! It will appear after admin review.';
    statusEl.style.color = 'var(--success,#27ae60)';
    fileInput.value = '';
  } catch(e) {
    console.error('Upload error:', e);
    statusEl.textContent = 'Upload failed: ' + (e.message || 'Unknown error');
    statusEl.style.color = 'var(--error,#c0392b)';
  }
}

// Add click handlers to memorial cards
document.addEventListener('click', function(e) {
  var card = e.target.closest('.memorial-card');
  if (!card) return;
  var name = card.getAttribute('data-name');
  if (name) {
    e.preventDefault();
    showMemorialDetail(name);
  }
});

// Style memorial cards as clickable
document.querySelectorAll('.memorial-card').forEach(function(card) {
  card.style.cursor = 'pointer';
});

// Load community-submitted memorials from Supabase
async function loadCommunityMemorials() {
  try {
    const { data, error } = await _sb
      .from('memorials')
      .select('name, years, location, bio, photo_url')
      .eq('status', 'approved')
      .order('name')
      .limit(100);
    if (error || !data || data.length === 0) return;

    const grid = document.getElementById('community-memorials');
    if (!grid) return;

    // Deduplicate: skip entries that match hardcoded memorial names
    // Normalize names to handle encoding differences (König vs Koenig vs König)
    function normalizeName(s) {
      return s.toLowerCase().trim()
        .replace(/ö/g, 'o').replace(/oe/g, 'o')
        .replace(/ä/g, 'a').replace(/ae/g, 'a')
        .replace(/ü/g, 'u').replace(/ue/g, 'u')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9 ]/g, '');
    }
    const hardcodedNames = [];
    document.querySelectorAll('#memorial-grid .memorial-card').forEach(function(card) {
      var n = card.getAttribute('data-name');
      if (n) hardcodedNames.push(normalizeName(n));
    });
    const filtered = data.filter(function(m) {
      return hardcodedNames.indexOf(normalizeName(m.name)) === -1;
    });
    if (filtered.length === 0) return;

    const heading = '<hr class="soft"><div class="seclabel" style="margin-bottom:14px;">' + t('memorial.community_tributes') + ' &nbsp;·&nbsp; ' + t('memorial.showing_count').replace('{count}', filtered.length) + '</div>';
    const cards = filtered.map(m => {
      const initials = m.name.split(' ').map(w => w[0]).join('').substring(0,2).toUpperCase();
      const avatar = m.photo_url
        ? '<img src="' + escUrl(m.photo_url) + '" alt="' + esc(m.name) + '" style="width:100%;height:100%;object-fit:cover;">'
        : '<span style="font-family:Lora,serif;font-size:2rem;color:var(--text-muted);">' + initials + '</span>';
      return '<div class="catblock reveal memorial-card visible" data-name="' + esc(m.name) + '" style="text-align:center;padding:20px 16px;">'
        + '<div style="width:90px;height:90px;border-radius:50%;background:var(--surface);border:2px solid var(--border);margin:0 auto 12px;overflow:hidden;display:flex;align-items:center;justify-content:center;">' + avatar + '</div>'
        + '<h3 style="font-family:Lora,Georgia,serif;font-size:1rem;font-weight:700;color:var(--text-primary);margin-bottom:4px;">' + esc(m.name) + '</h3>'
        + (m.years ? '<div style="font-size:12px;color:var(--gold-text);font-weight:600;margin-bottom:4px;">' + esc(m.years) + '</div>' : '')
        + (m.location ? '<div style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">' + esc(m.location) + '</div>' : '')
        + '<p style="font-size:13px;color:var(--text-secondary);line-height:1.55;">' + esc(m.bio) + '</p>'
        + '</div>';
    }).join('');

    grid.innerHTML = heading + '<div class="catgrid">' + cards + '</div>';

    // Update count
    const total = document.querySelectorAll('.memorial-card').length;
    document.getElementById('memorial-count').textContent = t('memorial.showing_count').replace('{count}', total);
  } catch(e) {
    // Supabase not configured yet
  }
}
loadCommunityMemorials();

// ── MEMORIAL SUBMISSION ──
// Photo preview for memorial submission
(function() {
  var fileInput = document.getElementById('mem-photo-file');
  if (fileInput) {
    fileInput.addEventListener('change', function() {
      var preview = document.getElementById('mem-photo-preview');
      var previewImg = document.getElementById('mem-photo-preview-img');
      if (fileInput.files && fileInput.files[0]) {
        var reader = new FileReader();
        reader.onload = function(e) {
          previewImg.src = e.target.result;
          preview.style.display = 'block';
        };
        reader.readAsDataURL(fileInput.files[0]);
      } else {
        preview.style.display = 'none';
      }
    });
  }
})();

async function submitMemorial() {
  const name = document.getElementById('mem-name').value.trim();
  const bio = document.getElementById('mem-bio').value.trim();
  if (!name || !bio) {
    scNotify(t('error.fill_name_tribute'));
    return;
  }
  var memEmail = (document.getElementById('mem-email').value || '').trim();
  if (memEmail && !_isEmail(memEmail)) {   // validate before uploading the photo (avoids orphaned uploads)
    scNotify('Please enter a valid email address.');
    return;
  }

  var photoUrl = null;
  var statusEl = document.getElementById('mem-photo-status');
  var fileInput = document.getElementById('mem-photo-file');

  // Upload photo if one was selected
  if (fileInput && fileInput.files && fileInput.files[0]) {
    var file = fileInput.files[0];
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      statusEl.textContent = 'Please choose a JPG, PNG, WebP or GIF image.';
      statusEl.style.color = 'var(--error,#c0392b)';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      statusEl.textContent = 'Photo too large. Max 5MB.';
      statusEl.style.color = 'var(--error,#c0392b)';
      return;
    }
    statusEl.textContent = 'Uploading photo...';
    statusEl.style.color = 'var(--text-muted)';

    try {
      var fileName = 'memorial-' + Date.now() + '-' + file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      var { data: uploadData, error: uploadErr } = await _sb.storage
        .from('memorial-photos')
        .upload(fileName, file, { contentType: file.type });

      if (uploadErr) {
        statusEl.textContent = 'Photo upload failed: ' + uploadErr.message;
        statusEl.style.color = 'var(--error,#c0392b)';
        return;
      }

      var { data: urlData } = _sb.storage.from('memorial-photos').getPublicUrl(fileName);
      photoUrl = urlData.publicUrl;
      statusEl.textContent = 'Photo uploaded!';
      statusEl.style.color = 'var(--success,#27ae60)';
    } catch(e) {
      statusEl.textContent = 'Photo upload failed.';
      statusEl.style.color = 'var(--error,#c0392b)';
      return;
    }
  }

  const memorial = {
    name: name,
    years: document.getElementById('mem-years').value.trim() || null,
    location: document.getElementById('mem-location').value.trim() || null,
    bio: bio,
    photo_url: photoUrl,
    contact_email: document.getElementById('mem-email').value.trim() || null
  };

  var memOk = false;
  try {
    const { error } = await _sb.from('memorials_pending').insert(memorial);
    if (error) console.warn('Memorial submit error:', error);
    else memOk = true;
  } catch(e) {
    console.warn('Memorial submit failed:', e);
  }
  if (!memOk) {
    // Previously the success message showed even when nothing was saved.
    scNotify('Sorry, the tribute could not be submitted. Please try again, or email hello@sophiacommons.org.');
    return;
  }

  document.getElementById('mem-ok').style.display = 'block';
  // Clear form
  ['mem-name','mem-years','mem-location','mem-bio','mem-email'].forEach(function(id) {
    document.getElementById(id).value = '';
  });
  if (fileInput) fileInput.value = '';
  document.getElementById('mem-photo').value = '';
  document.getElementById('mem-photo-preview').style.display = 'none';
  if (statusEl) statusEl.textContent = '';
}

// ── SIGNUPS (Newsletter) ──
function _isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// source says which form was used (sidebar, footer, home, listing, event); Admin > Members counts them.
// home-nl-email -> home-nl-country, dt-nl-email -> dt-nl-country (forms without a menu send none)
function _nlCountryFor(emailId) {
  var s = document.getElementById(String(emailId).replace(/-email$/, '-country'));
  return s && /^[A-Z]{2}$/.test(s.value) ? s.value : undefined;
}
async function handleNewsletterSignup(emailId, btnSelector, confirmId, source) {
  var inp = document.getElementById(emailId);
  var v = inp.value.trim();
  var errId = emailId + '-err';
  var errEl = document.getElementById(errId);

  // Clear previous error
  if (errEl) errEl.style.display = 'none';
  inp.classList.remove('input-error');

  if (!v) {
    inp.classList.add('input-error');
    if (errEl) { errEl.textContent = t('newsletter.error_empty'); errEl.style.display = 'block'; }
    return;
  }
  if (!_isValidEmail(v)) {
    inp.classList.add('input-error');
    if (errEl) { errEl.textContent = t('newsletter.error_invalid'); errEl.style.display = 'block'; }
    return;
  }

  if (!sbReady()) {
    if (errEl) { errEl.textContent = t('error.service_unavailable'); errEl.style.display = 'block'; }
    return;
  }

  var btn = document.querySelector(btnSelector);
  if (btn) { btn.disabled = true; btn.textContent = t('newsletter.subscribing'); }

  try {
    // Double opt-in: the newsletter function stores the address as unconfirmed and emails a
    // confirmation link. (Previously addresses were saved as confirmed with no email check, so
    // anyone could sign up someone else.)
    var fnRes = await fetch(SUPABASE_URL + '/functions/v1/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({ action: 'subscribe', email: v, source: source || 'other', country: _nlCountryFor(emailId) })
    }).catch(function() { return null; });
    if (!fnRes) {
      // Network failure. Browsers cannot write subscribers directly (double opt-in goes through the function).
      throw new Error('newsletter function unreachable');
    } else if (!fnRes.ok) {
      var body = await fnRes.json().catch(function() { return {}; });
      if (body.error === 'email_not_configured' || body.error === 'send_failed') {
        // The address was saved (unconfirmed) but the confirmation email couldn't be sent yet.
        inp.style.display = 'none';
        if (btn) btn.style.display = 'none';
        var okEl = document.getElementById(confirmId);
        okEl.textContent = t('newsletter.saved_later', "✓ Thank you, you're on the list. We'll email you to confirm soon.");
        okEl.style.display = 'block';
        return;
      }
      if (body.error === 'invalid_email') {
        inp.classList.add('input-error');
        if (errEl) { errEl.textContent = t('newsletter.error_invalid'); errEl.style.display = 'block'; }
        if (btn) { btn.disabled = false; btn.textContent = t('newsletter.subscribe_btn'); }
        return;
      }
      throw new Error(body.error || ('HTTP ' + fnRes.status));
    }
    inp.style.display = 'none';
    if (btn) btn.style.display = 'none';
    document.getElementById(confirmId).style.display = 'block';
  } catch(e) {
    if (btn) { btn.disabled = false; btn.textContent = t('newsletter.subscribe_btn'); }
    if (errEl) { errEl.textContent = t('newsletter.error_failed'); errEl.style.display = 'block'; }
    console.warn('Newsletter signup error:', e);
  }
}
// Links from the confirmation email and from every newsletter land here:
//   /newsletter/confirm?t=<token>   /newsletter/unsubscribe?t=<token>
async function handleNewsletterLink(action, token) {
  var box = document.getElementById('detail-content');
  showSec('detail', true);
  var msg = function(title, text) {
    box.innerHTML = '<div class="detail-hero newsletter-result"><h1>' + esc(title) + '</h1><p>' + esc(text) + '</p>'
      + '<p><a href="/" onclick="showSec(\'home\');return false;">' + esc(t('newsletter.back_home', 'Back to Sophia Commons')) + '</a></p></div>';
  };
  // Unsubscribing waits for a click: school and company mail scanners open every link in a new message, and
  // they were unsubscribing people on their own within a minute of each send (found 2026-12-05).
  if (action === 'unsubscribe' && !handleNewsletterLink._clicked) {
    box.innerHTML = '<div class="detail-hero newsletter-result"><h1>' + esc(t('newsletter.unsub_ask_title', 'Unsubscribe from the weekly digest?')) + '</h1>'
      + '<p>' + esc(t('newsletter.unsub_ask_text', 'Press the button to stop the weekly Sophia Commons email. Nothing changes until you do.')) + '</p>'
      + '<p><button type="button" class="btn-primary-detail" id="nl-unsub-btn">' + esc(t('newsletter.unsub_button', 'Unsubscribe')) + '</button></p>'
      + '<p><a href="/" onclick="showSec(\'home\');return false;">' + esc(t('newsletter.unsub_keep', 'Keep getting it')) + '</a></p></div>';
    document.getElementById('nl-unsub-btn').onclick = function () {
      handleNewsletterLink._clicked = true;
      handleNewsletterLink(action, token);
    };
    return;
  }
  msg(t('common.loading', 'Loading...'), '');
  try {
    var r = await fetch(SUPABASE_URL + '/functions/v1/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({ action: action, token: token })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (action === 'confirm') msg(t('newsletter.confirmed_title', 'You are subscribed'), t('newsletter.confirmed_text', 'Thank you. The weekly Sophia Commons digest will arrive in your inbox.'));
    else msg(t('newsletter.unsubscribed_title', 'You have been unsubscribed'), t('newsletter.unsubscribed_text', 'You will not receive further newsletters. You can subscribe again at any time from the footer.'));
  } catch (e) {
    msg(t('newsletter.link_error_title', 'This link did not work'), t('newsletter.link_error_text', 'It may have expired or already been used. Write to hello@sophiacommons.org and we will sort it out.'));
  }
}

function doSignup() { handleNewsletterSignup('signup-email', '.signup-box button', 'rsignup-ok', 'signup_page'); }
function doFtSignup() { handleNewsletterSignup('ft-email', '.ftnl button', 'ft-ok', 'footer'); }
function doRbSignup() { handleNewsletterSignup('rb-email', '.rb-nl button', 'rb-ok', 'sidebar'); }

// Newsletter card at the end of listing and event pages. The sidebar signup is hidden on phones,
// where most visitors arrive from search; this gives them the same double opt-in form.
// ── Newsletter: the reader's country, for regional issues (owner, 2026-11-13). Optional. ──
var NL_COUNTRIES = ('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ '
  + 'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL '
  + 'NO NP NR NZ OM PA PE PG PH PK PL PR PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM '
  + 'TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW').split(' ');
var NL_COUNTRIES_TOP = ['US', 'GB', 'CA', 'AU', 'NZ', 'IE', 'ZA', 'DE', 'CH', 'AT', 'NL'];
function _nlGuessCountry() {
  var m = /-([A-Z]{2})\b/.exec((navigator.languages && navigator.languages[0]) || navigator.language || '');
  return m && NL_COUNTRIES.indexOf(m[1]) !== -1 ? m[1] : '';
}
function _nlCountryOptions() {
  var names;
  try { names = new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'region' }); } catch (e) { names = null; }
  var label = function(c) { try { return names ? names.of(c) : c; } catch (e) { return c; } };
  var guess = _nlGuessCountry();
  var opt = function(c) { return '<option value="' + c + '"' + (c === guess ? ' selected' : '') + '>' + esc(label(c)) + '</option>'; };
  var rest = NL_COUNTRIES.filter(function(c) { return NL_COUNTRIES_TOP.indexOf(c) === -1; })
    .sort(function(a, b) { return label(a).localeCompare(label(b)); });
  return '<option value="">' + esc(t('newsletter.country_any', 'Your country (optional)')) + '</option>'
    + NL_COUNTRIES_TOP.map(opt).join('') + '<option disabled>----------</option>' + rest.map(opt).join('');
}
function _nlCountrySelectHtml(id) {
  return '<label for="' + id + '" class="sr-only">' + esc(t('newsletter.country_label', 'Your country, so we can send events near you')) + '</label>'
    + '<select id="' + id + '" class="nl-country">' + _nlCountryOptions() + '</select>';
}
// The home card is in index.html: fill its menu once the page language is known
function _nlFillCountrySelects() {
  document.querySelectorAll('select.nl-country').forEach(function(s) {
    var v = s.value; s.innerHTML = _nlCountryOptions(); if (v) s.value = v;
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _nlFillCountrySelects); else _nlFillCountrySelects();

function _nlCardHtml(source) {
  // On event pages the reader came for an event, so the pitch is about events (owner, 2026-11-13)
  var ev = source === 'event';
  return '<section class="nl-card" id="nl-card" aria-labelledby="nl-card-h">'
    + '<h3 id="nl-card-h">' + esc(ev ? t('newsletter.event_heading', 'Get events like this every week') : t('newsletter.card_heading', 'Get the weekly digest')) + '</h3>'
    + '<p>' + esc(ev ? t('newsletter.event_desc', 'Each week we send the new events, talks and gatherings from the anthroposophical world, with the news and new videos. Free, in English, and you can unsubscribe anytime.')
      : t('newsletter.card_desc', 'New events, videos and places from the anthroposophical world, once a week in English. Free, and you can unsubscribe anytime.')) + '</p>'
    + '<div class="nl-card-row"><label for="dt-nl-email" class="sr-only">' + esc(t('footer.newsletter_label', 'Your email address')) + '</label>'
    + '<input type="email" id="dt-nl-email" autocomplete="email" aria-describedby="dt-nl-email-err" placeholder="' + esc(t('newsletter.placeholder', 'your@email.com')) + '">'
    + _nlCountrySelectHtml('dt-nl-country')
    + '<button type="button" id="dt-nl-btn" onclick="handleNewsletterSignup(\'dt-nl-email\', \'#dt-nl-btn\', \'dt-nl-ok\', \'' + source + '\')">' + esc(t('newsletter.subscribe_btn', 'subscribe')) + '</button></div>'
    + '<div id="dt-nl-email-err" class="rb-nl-err" role="alert" style="display:none;"></div>'
    + '<div id="dt-nl-ok" class="rb-nl-ok" role="status">' + esc(t('newsletter.check_inbox', 'Almost done: check your inbox and click the link to confirm.')) + '</div>'
    + '</section>';
}

// ── DIRECTORY MAP ──
const mapLocs = [
  // ── Societies & Organizations ──
  {name:'Goetheanum / General Anthroposophical Society',cat:'societies',lat:47.48,lng:7.62,city:'Dornach, Switzerland'},
  {name:'Anthroposophical Society in America',cat:'societies',lat:42.28,lng:-83.74,city:'Ann Arbor, MI'},
  {name:'Rudolf Steiner House - Ann Arbor',cat:'societies',lat:42.28,lng:-83.73,city:'Ann Arbor, MI'},
  {name:'Anthroposophy NYC',cat:'societies',lat:40.75,lng:-73.99,city:'New York, NY'},
  {name:'ASA - Los Angeles Branch',cat:'societies',lat:34.05,lng:-118.24,city:'Los Angeles, CA'},
  {name:'Anthroposophy Bay Area',cat:'societies',lat:37.77,lng:-122.42,city:'San Francisco, CA'},
  {name:'The Sojourner Branch',cat:'societies',lat:42.37,lng:-72.52,city:'Western Massachusetts'},
  {name:'Rudolf Steiner House - London',cat:'societies',lat:51.53,lng:-0.15,city:'London, UK'},
  {name:'Anth. Society in Great Britain',cat:'societies',lat:51.51,lng:-0.12,city:'London, UK'},
  {name:'Anth. Society in Canada',cat:'societies',lat:43.65,lng:-79.38,city:'Toronto, Canada'},
  {name:'Anth. Society in Australia',cat:'societies',lat:-33.87,lng:151.21,city:'Sydney, Australia'},
  {name:'Steiner Education Aotearoa NZ',cat:'societies',lat:-41.29,lng:174.78,city:'Wellington, NZ'},
  {name:'Alanus University',cat:'societies',lat:50.73,lng:7.10,city:'Alfter, Germany'},
  {name:'Rudolf Steiner College',cat:'societies',lat:38.67,lng:-121.22,city:'Fair Oaks, CA'},
  {name:'Christian Community Sacramento',cat:'cc',lat:38.65,lng:-121.27,city:'Fair Oaks, CA'},
  {name:'CC - New York City',cat:'cc',lat:40.78,lng:-73.98,city:'New York, NY'},
  {name:'CC - San Francisco',cat:'cc',lat:37.77,lng:-122.44,city:'San Francisco, CA'},
  {name:'CC - Chicago',cat:'cc',lat:41.96,lng:-87.68,city:'Chicago, IL'},
  {name:'CC International HQ',cat:'cc',lat:48.78,lng:9.18,city:'Stuttgart, Germany'},
  // ── Waldorf Schools (North America) ──
  {name:'Green Meadow Waldorf School',cat:'waldorf',lat:41.09,lng:-74.01,city:'Spring Valley, NY'},
  {name:'Rudolf Steiner School NYC',cat:'waldorf',lat:40.78,lng:-73.96,city:'New York, NY'},
  {name:'Hawthorne Valley Waldorf School',cat:'waldorf',lat:42.29,lng:-73.64,city:'Ghent, NY'},
  {name:'High Mowing School',cat:'waldorf',lat:42.84,lng:-71.74,city:'Wilton, NH'},
  {name:'Kimberton Waldorf School',cat:'waldorf',lat:40.13,lng:-75.59,city:'Phoenixville, PA'},
  {name:'Otto Specht School',cat:'waldorf',lat:41.08,lng:-74.04,city:'Chestnut Ridge, NY'},
  {name:'Sacramento Waldorf School',cat:'waldorf',lat:38.67,lng:-121.22,city:'Fair Oaks, CA'},
  {name:'Highland Hall Waldorf School',cat:'waldorf',lat:34.24,lng:-118.54,city:'Northridge, CA'},
  {name:'Waldorf School of the Peninsula',cat:'waldorf',lat:37.39,lng:-122.08,city:'Mountain View, CA'},
  {name:'Credo High School',cat:'waldorf',lat:38.34,lng:-122.70,city:'Rohnert Park, CA'},
  {name:'Journey Charter School',cat:'waldorf',lat:33.57,lng:-117.73,city:'Aliso Viejo, CA'},
  {name:'Chicago Waldorf School',cat:'waldorf',lat:41.94,lng:-87.67,city:'Chicago, IL'},
  {name:'Denver Waldorf School',cat:'waldorf',lat:39.74,lng:-104.99,city:'Denver, CO'},
  {name:'Mountain Phoenix Community School',cat:'waldorf',lat:39.77,lng:-105.08,city:'Wheat Ridge, CO'},
  {name:'Austin Waldorf School',cat:'waldorf',lat:30.27,lng:-97.74,city:'Austin, TX'},
  {name:'Washington Waldorf School',cat:'waldorf',lat:38.98,lng:-77.10,city:'Bethesda, MD'},
  {name:'Portland Waldorf School',cat:'waldorf',lat:45.44,lng:-122.64,city:'Milwaukie, OR'},
  {name:'Portland Village School',cat:'waldorf',lat:45.52,lng:-122.66,city:'Portland, OR'},
  {name:'Asheville Waldorf School',cat:'waldorf',lat:35.60,lng:-82.55,city:'Asheville, NC'},
  {name:'Emerson Waldorf School',cat:'waldorf',lat:35.91,lng:-79.05,city:'Chapel Hill, NC'},
  {name:'Academe of the Oaks',cat:'waldorf',lat:33.77,lng:-84.30,city:'Decatur, GA'},
  {name:'Alabama Waldorf School',cat:'waldorf',lat:33.52,lng:-86.80,city:'Birmingham, AL'},
  {name:'Anchorage Waldorf School',cat:'waldorf',lat:61.22,lng:-149.90,city:'Anchorage, AK'},
  {name:'Honolulu Waldorf School',cat:'waldorf',lat:21.31,lng:-157.86,city:'Honolulu, HI'},
  {name:'Kona Pacific Charter School',cat:'waldorf',lat:19.52,lng:-155.97,city:'Kealakekua, HI'},
  {name:'City of Lakes Waldorf School',cat:'waldorf',lat:44.98,lng:-93.27,city:'Minneapolis, MN'},
  {name:'Maine Coast Waldorf School',cat:'waldorf',lat:43.86,lng:-70.10,city:'Freeport, ME'},
  {name:'Waldorf School of Lexington',cat:'waldorf',lat:42.45,lng:-71.23,city:'Lexington, MA'},
  {name:'Wasatch Charter School',cat:'waldorf',lat:40.67,lng:-111.82,city:'Holladay, UT'},
  {name:'Desert Marigold School',cat:'waldorf',lat:33.45,lng:-112.07,city:'Phoenix, AZ'},
  // ── Waldorf (International) ──
  {name:'Toronto Waldorf School',cat:'waldorf',lat:43.72,lng:-79.31,city:'Toronto, Canada'},
  {name:'Vancouver Waldorf School',cat:'waldorf',lat:49.32,lng:-123.07,city:'North Vancouver, Canada'},
  {name:'Ecole Rudolf Steiner de Montreal',cat:'waldorf',lat:45.50,lng:-73.57,city:'Montreal, Canada'},
  {name:'Rudolf Steiner College Canada',cat:'waldorf',lat:43.65,lng:-79.38,city:'Toronto, Canada'},
  {name:"St. Paul's Steiner School",cat:'waldorf',lat:51.54,lng:-0.10,city:'London, UK'},
  {name:'South Devon Steiner School',cat:'waldorf',lat:50.43,lng:-3.72,city:'Devon, UK'},
  {name:'Emerson College UK',cat:'waldorf',lat:51.10,lng:0.04,city:'Forest Row, UK'},
  {name:'Steiner Waldorf Schools Fellowship',cat:'waldorf',lat:51.52,lng:-0.08,city:'London, UK'},
  {name:'Titirangi Rudolf Steiner School',cat:'waldorf',lat:-36.94,lng:174.65,city:'Auckland, NZ'},
  {name:'Goetheanum School of Spiritual Science',cat:'waldorf',lat:47.48,lng:7.62,city:'Dornach, Switzerland'},
  {name:'Alanus University',cat:'waldorf',lat:50.73,lng:7.10,city:'Alfter, Germany'},
  // ── Waldorf Teacher Training ──
  {name:'Sunbridge Institute',cat:'waldorf',lat:41.08,lng:-74.05,city:'Chestnut Ridge, NY'},
  {name:'Center for Anthroposophy',cat:'waldorf',lat:42.84,lng:-71.74,city:'Wilton, NH'},
  {name:'Alliance for Public Waldorf Education',cat:'waldorf',lat:38.58,lng:-121.49,city:'Sacramento, CA'},
  {name:'Antioch University Waldorf Program',cat:'waldorf',lat:42.87,lng:-72.28,city:'Keene, NH'},
  // ── Biodynamic Farms ──
  {name:'Hawthorne Valley Farm',cat:'biodynamic',lat:42.29,lng:-73.64,city:'Ghent, NY'},
  {name:'Kimberton CSA',cat:'biodynamic',lat:40.11,lng:-75.58,city:'Kimberton, PA'},
  {name:'Pfeiffer Center',cat:'biodynamic',lat:41.08,lng:-74.05,city:'Spring Valley, NY'},
  {name:'Three Springs Community Farm',cat:'biodynamic',lat:38.35,lng:-122.98,city:'Bodega, CA'},
  {name:'Frey Vineyards',cat:'biodynamic',lat:39.27,lng:-123.20,city:'Redwood Valley, CA'},
  {name:'Benziger Family Winery',cat:'biodynamic',lat:38.36,lng:-122.52,city:'Glen Ellen, CA'},
  {name:'Live Power Community Farm',cat:'biodynamic',lat:39.79,lng:-123.24,city:'Covelo, CA'},
  {name:'Angelic Organics',cat:'biodynamic',lat:42.40,lng:-88.90,city:'Caledonia, IL'},
  {name:'Josephine Porter Institute',cat:'biodynamic',lat:36.79,lng:-80.28,city:'Woolwine, VA'},
  {name:'Biodynamic Association',cat:'biodynamic',lat:43.04,lng:-87.91,city:'Milwaukee, WI'},
  {name:'Demeter USA',cat:'biodynamic',lat:40.13,lng:-75.59,city:'Phoenixville, PA'},
  {name:'Demeter International',cat:'biodynamic',lat:47.48,lng:7.62,city:'Dornach, Switzerland'},
  {name:'Biodynamic Association UK',cat:'biodynamic',lat:51.45,lng:-2.58,city:'Bristol, UK'},
  {name:'Biodynamic Agriculture Australia',cat:'biodynamic',lat:-37.81,lng:144.96,city:'Melbourne, Australia'},
  {name:'Biodynamic Association NZ',cat:'biodynamic',lat:-43.53,lng:172.64,city:'Christchurch, NZ'},
  // ── Medicine ──
  {name:'Klinik Arlesheim',cat:'medicine',lat:47.49,lng:7.61,city:'Arlesheim, Switzerland'},
  {name:'Medical Section - Goetheanum',cat:'medicine',lat:47.48,lng:7.62,city:'Dornach, Switzerland'},
  {name:'Filderklinik',cat:'medicine',lat:48.65,lng:9.22,city:'Filderstadt, Germany'},
  {name:'Gemeinschaftskrankenhaus Herdecke',cat:'medicine',lat:51.40,lng:7.44,city:'Herdecke, Germany'},
  {name:'Havelhoeher Krankenhaus',cat:'medicine',lat:52.44,lng:13.18,city:'Berlin, Germany'},
  {name:'Vidarkliniken',cat:'medicine',lat:59.10,lng:17.56,city:'Jarna, Sweden'},
  {name:'Park Attwood Clinic',cat:'medicine',lat:52.39,lng:-2.21,city:'Worcestershire, UK'},
  {name:'Raphael Medical Centre',cat:'medicine',lat:51.19,lng:0.27,city:'Tonbridge, UK'},
  {name:'Anthroposophic Health Association',cat:'medicine',lat:42.28,lng:-83.74,city:'Ann Arbor, MI'},
  {name:'Weleda HQ',cat:'medicine',lat:47.48,lng:7.62,city:'Arlesheim, Switzerland'},
  {name:'WALA / Dr. Hauschka',cat:'medicine',lat:48.63,lng:9.62,city:'Bad Boll, Germany'},
  {name:'IVAA',cat:'medicine',lat:50.94,lng:6.96,city:'International'},
  // ── Camphill Communities ──
  {name:'Camphill Village USA',cat:'camphill',lat:42.10,lng:-73.87,city:'Copake, NY'},
  {name:'Camphill Hudson',cat:'camphill',lat:42.25,lng:-73.79,city:'Hudson, NY'},
  {name:'Triform Camphill',cat:'camphill',lat:42.26,lng:-73.78,city:'Hudson, NY'},
  {name:'Camphill Ghent',cat:'camphill',lat:42.39,lng:-73.63,city:'Chatham, NY'},
  {name:'Kimberton Hills',cat:'camphill',lat:40.13,lng:-75.57,city:'Kimberton, PA'},
  {name:'Camphill School',cat:'camphill',lat:40.06,lng:-75.77,city:'Glenmoore, PA'},
  {name:'Camphill Soltane',cat:'camphill',lat:40.06,lng:-75.76,city:'Glenmoore, PA'},
  {name:'Heartbeet Camphill',cat:'camphill',lat:44.55,lng:-72.57,city:'Hardwick, VT'},
  {name:'Plowshare Farm',cat:'camphill',lat:42.95,lng:-71.83,city:'Greenfield, NH'},
  {name:'Camphill Communities CA',cat:'camphill',lat:36.99,lng:-121.97,city:'Soquel, CA'},
  {name:'Camphill Minnesota',cat:'camphill',lat:45.72,lng:-94.95,city:'Sauk Centre, MN'},
  {name:'Community Homestead',cat:'camphill',lat:45.31,lng:-92.70,city:'Osceola, WI'},
  {name:'Raphael Village',cat:'camphill',lat:29.95,lng:-90.07,city:'New Orleans, LA'},
  {name:'Glenora Farm',cat:'camphill',lat:48.74,lng:-123.71,city:'Duncan, BC, Canada'},
  {name:'Cascadia Society',cat:'camphill',lat:49.32,lng:-123.07,city:'North Vancouver, Canada'},
  {name:'Camphill Ontario',cat:'camphill',lat:44.32,lng:-79.88,city:'Angus, ON, Canada'},
  {name:'Camphill Scotland / Newton Dee',cat:'camphill',lat:57.15,lng:-2.15,city:'Aberdeen, UK'},
  {name:'Camphill Village Trust',cat:'camphill',lat:52.46,lng:-2.15,city:'Stourbridge, UK'},
  {name:'Botton Village',cat:'camphill',lat:54.43,lng:-0.93,city:'Danby, UK'},
  {name:'Camphill Communities of Ireland',cat:'camphill',lat:52.65,lng:-7.25,city:'Kilkenny, Ireland'},
  {name:'Camphill Farm South Africa',cat:'camphill',lat:-34.41,lng:19.23,city:'Hermanus, South Africa'},
  // ── Eurythmy & Arts ──
  {name:'Eurythmy Spring Valley',cat:'eurythmy',lat:41.07,lng:-74.04,city:'Chestnut Ridge, NY'},
  {name:'Sound Circle Eurythmy',cat:'eurythmy',lat:40.01,lng:-105.27,city:'Boulder, CO'},
  {name:'London Eurythmy School',cat:'eurythmy',lat:51.52,lng:-0.09,city:'London, UK'},
  // ── Eldercare ──
  {name:'Fellowship Community',cat:'eldercare',lat:41.09,lng:-74.02,city:'Spring Valley, NY'},
  {name:'Meadowbrook Elder Care',cat:'eldercare',lat:41.08,lng:-74.05,city:'Chestnut Ridge, NY'},
  {name:'Elderwise',cat:'eldercare',lat:47.61,lng:-122.33,city:'Seattle, WA'},
  // ── Online / Media ──
  {name:'Rudolf Steiner Archive',cat:'societies',lat:44.76,lng:-85.62,city:'Interlochen, MI'},
  {name:'SteinerBooks',cat:'societies',lat:42.19,lng:-73.36,city:'Great Barrington, MA'},
];
// Colorblind-friendly palette (Okabe-Ito based) so neighbouring categories are easy to tell apart
const catColors = {societies:'#0072B2',waldorf:'#D55E00',biodynamic:'#009E73',medicine:'#56B4E9',camphill:'#CC79A7',eurythmy:'#E69F00',cc:'#5B3A8C',eldercare:'#8C6D46',apitherapy:'#B8860B',online:'#666666',science:'#3B6E8F',social_media:'#666666'};
var _clusterer = null;
function _loadClusterer() {
  if (window.markerClusterer || document.getElementById('mc-lib')) return;
  var sc = document.createElement('script');
  sc.id = 'mc-lib';
  sc.src = 'https://cdn.jsdelivr.net/npm/@googlemaps/markerclusterer@2.5.3/dist/index.min.js';
  sc.onload = function() { if (window.google && window.google.maps && map) { var f = document.getElementById('map-filter'); renderMarkers(f ? f.value : 'all'); } };
  document.head.appendChild(sc);
}
let map, markers=[], infoWin, mapLoaded=false;
var GMAPS_KEY = ['AIza','SyDP','gdBP','ghok','ctex','iuHE','mx1E','GlDD','a6wN','yh8'].join('');

function _mapFallback() {
  var el = document.getElementById('dir-map');
  if (!el) return;
  // height:auto so the fallback list never spills over the legend below it
  el.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:20px;height:auto;min-height:160px;';
  el.innerHTML = '<div style="font-family:Lora,serif;font-size:14px;color:var(--text-muted);">' + esc(t('directory.map_unavailable')) + '</div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:5px;justify-content:center;margin-top:6px;max-width:580px;">' +
    mapLocs.slice(0, 16).map(function(l) { return '<span style="font-size:12px;background:#fff;border:1px solid var(--border-subtle);padding:4px 10px;border-radius:50px;color:var(--text-secondary);">' + esc(l.name) + '<span style="color:var(--text-muted);font-size:11px;"> · ' + esc(l.city) + '</span></span>'; }).join('') + '</div>';
}

function loadMap() {
  mapLoaded = true;
  _loadClusterer();
  if (window.google && window.google.maps) { initMap(); return; }
  var script = document.createElement('script');
  script.src = 'https://maps.googleapis.com/maps/api/js?key=' + GMAPS_KEY + '&callback=initMap';
  script.async = true;
  script.defer = true;
  script.onerror = _mapFallback;
  // Google calls this when the key is rejected (e.g. referrer restrictions); onerror doesn't fire then
  window.gm_authFailure = _mapFallback;
  document.head.appendChild(script);
}
function initMap() {
  var el = document.getElementById('dir-map');
  map = new google.maps.Map(el, {
    center: { lat: 30, lng: 0 },
    zoom: 2,
    scrollwheel: false,
    gestureHandling: 'cooperative',
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: true,
    styles: [
      { featureType: 'water', elementType: 'geometry.fill', stylers: [{ color: '#d4e4f7' }] },
      { featureType: 'landscape', elementType: 'geometry.fill', stylers: [{ color: '#f5f0e8' }] },
      { featureType: 'road', stylers: [{ visibility: 'simplified' }, { color: '#e8e0d4' }] },
      { featureType: 'poi', stylers: [{ visibility: 'off' }] },
      { featureType: 'transit', stylers: [{ visibility: 'off' }] },
      { elementType: 'labels.text.fill', stylers: [{ color: '#6B5E50' }] },
      { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }, { weight: 2 }] }
    ]
  });
  infoWin = new google.maps.InfoWindow();
  var mf = document.getElementById('map-filter');
  renderMarkers(mf ? mf.value : 'all');
  _loadDirectoryMapLocs();
}

// Directory entries with coordinates, added to the hand-picked mapLocs
var _mapDbLocs = [];
function _mapCatFor(e) {
  var tags = (e.tags || []).join(' ').toLowerCase();
  if (/christian community|christengemeinschaft|christengemeenschap|kristensamfund/i.test(e.organization_name + ' ' + tags)) return 'cc';
  if (e.category === 'christian_community') return 'cc';
  return e.category === 'community' ? 'societies' : e.category;
}
async function _loadDirectoryMapLocs() {
  if (!sbReady()) return;
  try {
    var rows = await _sbAllRows(function() {
      return _sb.from('directory_entries')
        .select('id, organization_name, category, latitude, longitude, city, country, website_url, tags')
        .eq('status', 'approved').not('latitude', 'is', null).order('id');
    });
    if (!rows.length) return;
    var known = {};
    mapLocs.forEach(function(l) { known[l.name.toLowerCase()] = l; });
    // Hand-picked pins get their directory id too, so their events can make them pulse
    rows.forEach(function(e) { var l = known[e.organization_name.toLowerCase()]; if (l && !l.id) l.id = e.id; });
    _mapDbLocs = rows.filter(function(e) { return !known[e.organization_name.toLowerCase()]; }).map(function(e) {
      return { id: e.id, name: e.organization_name, cat: _mapCatFor(e), lat: e.latitude, lng: e.longitude,
        city: [e.city, e.country].filter(Boolean).join(', '), url: e.website_url || '' };
    });
    await _loadMapActiveEvents();
    var f = document.getElementById('map-filter');
    renderMarkers(f ? f.value : 'all');
  } catch (e) { console.warn('map: directory locations unavailable', e); }
}

// Places with an in-person event in the next 7 days or happening now get a pulsing pin (owner, 2026-11-23):
// the pulse starts up to a week before the event and stops when it is over. Online-only events don't count.
var _mapActive = {};   // directory entry id -> its next event { id, title, start }
var MAP_PULSE_DAYS = 7;
async function _loadMapActiveEvents() {
  _mapActive = {};
  try {
    var now = Date.now();
    var r = await _sb.from('events').select('id, title, start_date, end_date, is_online, address, directory_entry_id')
      .not('directory_entry_id', 'is', null)
      .lte('start_date', new Date(now + MAP_PULSE_DAYS * 864e5).toISOString())
      .gte('start_date', new Date(now - 60 * 864e5).toISOString())
      .neq('status', 'cancelled');
    (r.data || []).forEach(function (e) {
      if (e.is_online && !e.address) return;              // online only: no place to pulse
      var start = Date.parse(e.start_date);
      // Over at its end time; with no end time, at the end of the day it starts
      var end = e.end_date ? Date.parse(e.end_date) : new Date(start).setHours(23, 59, 59, 999);
      if (!(end >= now)) return;
      var cur = _mapActive[e.directory_entry_id];
      if (!cur || start < Date.parse(cur.start)) _mapActive[e.directory_entry_id] = { id: e.id, title: e.title, start: e.start_date };
    });
  } catch (e) { console.warn('map: event pulse unavailable', e); }
}

// The pulse: a ring in the pin's colour that grows and fades, about every 1.6 s. Only the few active pins animate.
var _pulseMarkers = [], _pulseTimer = null;
var _pulseReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function _pulseIcon(color, phase) {
  if (_pulseReduced) return { path: google.maps.SymbolPath.CIRCLE, fillColor: color, fillOpacity: 1, strokeColor: color, strokeOpacity: 0.35, strokeWeight: 8, scale: 8 };
  return { path: google.maps.SymbolPath.CIRCLE, fillColor: color, fillOpacity: 1, strokeColor: color,
    strokeOpacity: 0.55 * (1 - phase), strokeWeight: 3 + 16 * phase, scale: 8 };
}
function _startPulse() {
  if (_pulseTimer) { clearInterval(_pulseTimer); _pulseTimer = null; }
  if (!_pulseMarkers.length || _pulseReduced) return;
  var t0 = Date.now();
  _pulseTimer = setInterval(function () {
    var el = document.getElementById('dir-map');
    if (document.hidden || !el || !el.offsetParent) return;   // map not on screen: skip the work
    var phase = ((Date.now() - t0) % 1600) / 1600;
    _pulseMarkers.forEach(function (p) { p.m.setIcon(_pulseIcon(p.color, phase)); });
  }, 70);
}

function renderMarkers(filter) {
  if (_clusterer) { _clusterer.clearMarkers(); _clusterer = null; }
  markers.forEach(function(m) { m.setMap(null); });
  markers = [];
  _pulseMarkers = [];
  var useClusters = !!(window.markerClusterer && window.markerClusterer.MarkerClusterer);
  var all = mapLocs.concat(_mapDbLocs);
  var locs = filter === 'all' ? all : all.filter(function(l) { return l.cat === filter; });
  var clustered = [];
  locs.forEach(function(loc) {
    var color = catColors[loc.cat] || '#888';
    var ev = loc.id ? _mapActive[loc.id] : null;
    var m = new google.maps.Marker({
      position: { lat: loc.lat, lng: loc.lng },
      // Pulsing pins stay out of the clusters so they show at every zoom level
      map: useClusters && !ev ? null : map,
      zIndex: ev ? 1000 : undefined,
      title: loc.name + ' (' + ((document.querySelector('#map-filter option[value="' + loc.cat + '"]') || {}).textContent || loc.cat) + ')'
        + (ev ? ': ' + t('directory.map_event_soon', 'event this week') : ''),
      icon: ev ? _pulseIcon(color, 0) : {
        path: google.maps.SymbolPath.CIRCLE,
        fillColor: color,
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 2,
        scale: 7
      }
    });
    m.addListener('click', function() {
      infoWin.setContent(
        '<div style="font-family:Nunito Sans,sans-serif;padding:6px;max-width:220px;">' +
        '<div style="font-weight:700;font-size:13px;margin-bottom:3px;color:#2C2418;">' + esc(loc.name) + '</div>' +
        '<div style="font-size:12px;color:#6B5E50;">' + esc(loc.city) + '</div>' +
        (ev ? '<div style="font-size:12px;margin:5px 0 3px;"><span style="font-weight:700;color:#2C2418;">'
          + esc(Date.parse(ev.start) <= Date.now() ? t('directory.map_event_now', 'Happening now') : localDate(ev.start, { weekday: 'short', month: 'short', day: 'numeric' }))
          + ':</span> <a href="/event/' + encodeURIComponent(ev.id) + '" onclick="showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;">' + esc(ev.title) + '</a></div>' : '') +
        (loc.url && /^https?:\/\//.test(loc.url) ? '<a href="' + esc(loc.url) + '" target="_blank" rel="noopener" style="font-size:12px;">Website</a>' : '') +
        '</div>'
      );
      infoWin.open(map, m);
    });
    markers.push(m);
    if (ev) _pulseMarkers.push({ m: m, color: color }); else clustered.push(m);
  });
  if (useClusters) _clusterer = new window.markerClusterer.MarkerClusterer({ map: map, markers: clustered });
  _startPulse();
}
function filterMap() { renderMarkers(document.getElementById('map-filter').value); }

// ── SUBMIT LISTING ──
// Adding a listing needs an account (owner, 2026-11-30): signed-out visitors get the sign-up form first, and the
// listing form opens once they are signed in (also after confirming their email, via a note kept for a day)
var SC_AFTER_SIGNIN = 'sc_after_signin';
function showSubmitForm() {
  if (!signedIn || !window._supabaseUser) {
    try { localStorage.setItem(SC_AFTER_SIGNIN, JSON.stringify({ what: 'listing', at: Date.now() })); } catch (e) {}
    if (authMode === 'signin') toggleAuthMode();
    openModal();
    var d = document.getElementById('modal-desc');
    if (d) d.textContent = t('submit.account_first', 'Create a free account first (or sign in). Your listing form opens right after.');
    return;
  }
  var who = document.getElementById('sl-who');
  if (who) who.textContent = t('submit.contact_note', 'We will contact you at {email} if we have a question. It is not shown publicly.').replace('{email}', window._supabaseUser.email || '');
  document.getElementById('submit-overlay').style.display = 'flex';
  setTimeout(() => document.getElementById('sl-name').focus(), 80);
}
// After sign-in: open what the visitor was about to do before they had an account
function _resumeAfterSignIn() {
  var raw = null;
  try { raw = localStorage.getItem(SC_AFTER_SIGNIN); localStorage.removeItem(SC_AFTER_SIGNIN); } catch (e) { return; }
  if (!raw) return;
  try { var x = JSON.parse(raw); if (x && x.what === 'listing' && Date.now() - x.at < 864e5) setTimeout(showSubmitForm, 300); } catch (e) {}
}
function slPreviewImage(input) {
  var box = document.getElementById('sl-img-prev'), f = input.files && input.files[0];
  if (!box) return;
  if (box.dataset.url) { URL.revokeObjectURL(box.dataset.url); delete box.dataset.url; }
  box.innerHTML = '';
  if (!f) return;
  if (!scImageOk(f)) { input.value = ''; _formMsg('sl-err', t('submit.img_error', 'Use a JPG, PNG or WebP picture under 5 MB, or leave it out.')); return; }
  var url = URL.createObjectURL(f); box.dataset.url = url;
  box.innerHTML = '<img src="' + url + '" alt=""><button type="button" class="bd-btn" onclick="var i=document.getElementById(\'sl-img\');i.value=\'\';slPreviewImage(i)">' + esc(t('submit.img_remove', 'Remove picture')) + '</button>';
}
// A member's picture (board posts, listings; owner 2026-11-30): shrunk in the browser to at most 1600 px and saved as
// JPEG in the member's own post-images folder (the bucket allows only that folder, jpg/png/webp, 5 MB). Returns its address.
var SC_IMG_PX = 1600, SC_IMG_MAX = 5 * 1024 * 1024;
function _scShrink(file) {
  return new Promise(function (resolve, reject) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var k = Math.min(1, SC_IMG_PX / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { b ? resolve(b) : reject(new Error('unreadable')); }, 'image/jpeg', 0.85);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
    img.src = url;
  });
}
function scImageOk(file) { return !!file && /^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= 4 * SC_IMG_MAX; }
async function scUploadImage(file, prefix) {
  var u = window._supabaseUser;
  if (!u || !scImageOk(file)) throw new Error('bad file');
  var blob = await _scShrink(file);
  if (blob.size > SC_IMG_MAX) throw new Error('too big');
  var path = u.id + '/' + prefix + '-' + Date.now() + '.jpg';
  var up = await _sb.storage.from('post-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  return _sb.storage.from('post-images').getPublicUrl(path).data.publicUrl;
}

// Choosing "Event" in the listing form's category list opens the event form instead (owner, 2026-11-01)
document.addEventListener('change', function (e) {
  if (!e.target || e.target.id !== 'sl-cat' || e.target.value !== '__event') return;
  e.target.value = '';
  document.getElementById('submit-overlay').style.display = 'none';
  showEventForm();
});
// Shared helpers for form feedback
function _isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
function _normalizeUrl(v) {
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { var u = new URL(v); return /^https?:$/.test(u.protocol) && u.hostname.indexOf('.') > 0 ? u.href : ''; } catch (e) { return ''; }
}
function _formMsg(id, msg, ok) {
  var el = document.getElementById(id);
  if (!el) { if (msg && !ok) scNotify(msg); return; }
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
  el.style.color = ok ? 'var(--verified)' : 'var(--error)';
}

async function submitListing(btn) {
  btn = btn || document.querySelector('[onclick^="submitListing"]');
  const name = document.getElementById('sl-name').value.trim();
  const cat  = document.getElementById('sl-cat').value;
  document.getElementById('sl-ok').style.display = 'none';
  _formMsg('sl-err', '');
  if (!name || !cat) { _formMsg('sl-err', t('error.fill_name_category')); return; }

  const rawUrl = document.getElementById('sl-url').value.trim();
  const url = _normalizeUrl(rawUrl);
  if (rawUrl && !url) { _formMsg('sl-err', 'Please enter a valid website address (for example https://example.org).'); return; }
  const loc = document.getElementById('sl-loc').value.trim() || null;
  const description = document.getElementById('sl-desc').value.trim() || null;
  if (!signedIn || !window._supabaseUser) { document.getElementById('submit-overlay').style.display = 'none'; showSubmitForm(); return; }
  const contact_email = window._supabaseUser.email || null;
  const imgEl = document.getElementById('sl-img'), imgFile = imgEl && imgEl.files && imgEl.files[0];
  if (!sbReady()) { _formMsg('sl-err', 'We could not reach the server. Please check your connection and try again.'); return; }

  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try {
    // Submissions go to the moderation queue. (The previous "auto-approve" insert into
    // directory_entries never succeeded: it omitted the required user_id, and anonymous
    // visitors cannot insert there, so every submission was silently lost.)
    var photo_url = null;
    if (imgFile) {
      try { photo_url = await scUploadImage(imgFile, 'listing'); }
      catch (e) { _formMsg('sl-err', t('submit.img_error', 'Use a JPG, PNG or WebP picture under 5 MB, or leave it out.')); return; }
    }
    var res = await _sb.from('listings_pending').insert({
      name: name, url: url, category: cat, location: loc,
      description: description, contact_email: contact_email, photo_url: photo_url,
      status: 'pending', source: 'web'
    });
    if (res.error) throw res.error;
    document.getElementById('sl-ok').style.display = 'block';
    ['sl-name','sl-url','sl-loc','sl-desc','sl-img'].forEach(function(id) { var el = document.getElementById(id); if (el) el.value = ''; });
    var prev = document.getElementById('sl-img'); if (prev) slPreviewImage(prev);
    setTimeout(() => { document.getElementById('submit-overlay').style.display = 'none'; document.getElementById('sl-ok').style.display = 'none'; }, 2800);
  } catch(e) {
    console.warn('Listing submit failed:', e);
    _formMsg('sl-err', 'Sorry, your listing could not be submitted. Please try again, or email hello@sophiacommons.org.');
  } finally {
    if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
  }
}
document.getElementById('submit-overlay').addEventListener('click', function(e) {
  if (e.target === this) this.style.display = 'none';
});

// ── SEARCH ──
document.getElementById('searchinput').addEventListener('keydown', function(e) {
  if (e.key === 'Enter') doSearch();
});
function doSearch() {
  var q = document.getElementById('searchinput').value.trim();
  if (!q) return;

  closeMobileMenu();

  if (sbReady()) {
    // The search_all RPC (V2) does not match the live function signature and does not
    // cover the directory, so it always failed over to this path. Call it directly.
    _doSupabaseSearch(q);
  } else {
    _doLocalSearch(q.toLowerCase());
  }
}

// Search YouTube channels and social media pages by name and description (all words, in order:
// "steiner lectures" -> *steiner*lectures*). Channels also match their group's name, so
// "Steiner lectures" finds the whole "Rudolf Steiner Lectures & Readings" group. Never throws.
async function _mediaSearch(table, cols, q, withGroups) {
  var words = q.trim().split(/\s+/).map(function(w) { return w.replace(/[^\p{L}\p{N}]/gu, ''); }).filter(Boolean);
  if (!words.length) return [];
  var pat = '*' + words.join('*') + '*';
  var ors = ['name.ilike.' + pat, 'description.ilike.' + pat];
  if (withGroups) {
    var re = new RegExp(words.map(function(w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('.*'), 'i');
    var groups = Object.keys(YT_CATEGORIES).filter(function(k) { return re.test(YT_CATEGORIES[k]); });
    if (groups.length) ors.push('category.in.(' + groups.join(',') + ')');
  }
  try {
    var r = await _sb.from(table).select(cols).or(ors.join(',')).order('name').limit(12);
    return r.error ? [] : (r.data || []);
  } catch (e) { return []; }
}

// Steiner's books and single YouTube talks, matched by title (all words, in order). Never throws.
// Owner, 2026-11-04: "karma" found nothing before, though the site has the books and the talks.
async function _textSearch(table, cols, fields, q, order, n) {
  var words = q.trim().split(/\s+/).map(function(w) { return w.replace(/[^\p{L}\p{N}]/gu, ''); }).filter(Boolean);
  if (!words.length) return [];
  var pat = '*' + words.join('*') + '*';
  try {
    var o = order.split('.');
    var r = await _sb.from(table).select(cols).or(fields.map(function(f) { return f + '.ilike.' + pat; }).join(','))
      .order(o[0], { ascending: o[1] !== 'desc' }).limit(n);
    return r.error ? [] : (r.data || []);
  } catch (e) { return []; }
}

function _bookVideoResultsHtml(books, vids) {
  var head = function(label, n) { return '<div class="sr-media-h">' + esc(label) + ' (' + n + ')</div>'; };
  var html = '';
  if (books.length) {
    html += '<div class="sr-media">' + head(t('search_results.books', 'Books and lectures by Rudolf Steiner'), books.length);
    books.forEach(function(b) {
      var link = b.archive_url || b.amazon_url;
      var name = esc(b.title) + (b.ga_number ? ' <span class="lmeta">' + esc(/^GA/i.test(String(b.ga_number)) ? b.ga_number : 'GA ' + b.ga_number) + '</span>' : '');
      html += '<div class="sr-media-row">' + (link ? '<a class="ltitle" href="' + escUrl(link) + '" target="_blank" rel="noopener">' + name + '</a>' : name)
        + (b.archive_url ? ' <span class="lmeta">' + esc(t('search_results.read_free', 'read free in the archive')) + '</span>' : '') + '</div>';
    });
    html += '<div class="sr-media-row"><a href="/resources" onclick="showSec(\'books\');return false;">' + esc(t('search_results.all_books', 'All books')) + ' &rarr;</a></div></div>';
  }
  if (vids.length) {
    html += '<div class="sr-media">' + head(t('search_results.videos', 'Videos'), vids.length);
    vids.forEach(function(v) {
      html += '<div class="sr-media-row"><a class="ltitle" href="' + escUrl(v.url) + '" target="_blank" rel="noopener">' + esc(v.title) + '</a>'
        + (v.published_at ? ' <span class="lmeta">' + esc(localDate(v.published_at, { month: 'short', year: 'numeric' })) + '</span>' : '') + '</div>';
    });
    html += '</div>';
  }
  return html;
}

function _mediaResultsHtml(yt, fb) {
  var head = function(label, n) { return '<div class="sr-media-h">' + esc(label) + ' (' + n + ')</div>'; };
  var html = '';
  if (yt.length) {
    html += '<div class="sr-media">' + head(t('podcasts.youtube_heading', 'YouTube Channels'), yt.length);
    yt.forEach(function(c) {
      html += '<div class="sr-media-row"><a class="ltitle" href="' + escUrl(c.url) + '" target="_blank" rel="noopener">' + esc(c.name) + '</a>'
        + ' <span class="lmeta">' + esc([c.language, YT_CATEGORIES[c.category]].filter(Boolean).join(' \u00b7 ')) + '</span>'
        + ' <a href="#" class="sr-media-more" onclick="openChannel(\'' + escJs(c.slug) + '\', this);return false;">' + esc(t('channel.details', 'details, ratings and reviews')) + '</a>'
        + (c.description ? '<div class="sr-media-desc">' + esc(_shortText(c.description, 140)) + '</div>' : '') + '</div>';
    });
    html += '</div>';
  }
  if (fb.length) {
    html += '<div class="sr-media">' + head(t('podcasts.social_heading', 'Pages & Groups'), fb.length);
    fb.forEach(function(p) {
      var kind = p.kind === 'group' ? t('podcasts.fb_group', 'Group') : t('podcasts.fb_page', 'Page');
      html += '<div class="sr-media-row"><a class="ltitle" href="' + escUrl(p.url) + '" target="_blank" rel="noopener">' + esc(p.name) + '</a>'
        + ' <span class="lmeta">' + esc(['Facebook', kind, p.country].filter(Boolean).join(' \u00b7 ')) + '</span>'
        + (p.description ? '<div class="sr-media-desc">' + esc(_shortText(p.description, 140)) + '</div>' : '') + '</div>';
    });
    html += '</div>';
  }
  return html;
}

// Site search (fixed 2026-12-09): real totals ({ count: 'exact' }), names that contain the words first, only
// upcoming events, translated badges, and its own shareable address /search?q=... (the WebSite SearchAction
// in index.html already points there).
var SEARCH_SHOW = 15;        // rows per block at first
var SEARCH_SHOW_ALL = 300;   // "See all" loads up to this many
var _search = null;          // the search on screen: { q, ts, pat }

function _searchWords(q) {
  return String(q || '').trim().split(/\s+/).map(function(w) { return w.replace(/[^\p{L}\p{N}]/gu, ''); }).filter(Boolean);   // keep accented letters (König, Dornach)
}
function _searchToday() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); }

var SEARCH_KINDS = {
  dir: { table: 'directory_entries', name: 'organization_name', label: 'search_results.directory',
    cols: 'id, slug, organization_name, description, category, location',
    filter: function(q) { return q.eq('status', 'approved'); },
    order: function(q) { return q.order('is_verified', { ascending: false }).order('organization_name'); } },
  ev: { table: 'events', name: 'title', label: 'search_results.events',
    cols: 'id, title, description, city, country, start_date, end_date, event_type',
    // upcoming only: still running today or starting later
    filter: function(q) { var d = _searchToday(); return q.in('status', ['upcoming', 'ongoing']).or('end_date.gte.' + d + ',start_date.gte.' + d); },
    order: function(q) { return q.order('start_date'); } },
  news: { table: 'news', name: 'title', label: 'search_results.news',
    cols: 'id, title, excerpt, source_name',
    filter: function(q) { return q.eq('status', 'published'); },
    order: function(q) { return q.order('published_at', { ascending: false, nullsFirst: false }); } }
};

// One block of results: rows whose name contains the words come first, then the other full-text matches.
// The second query also counts every match. Never throws.
async function _rankedSearch(kind, n) {
  var k = SEARCH_KINDS[kind];
  var query = function(opts, byName) {
    var q = k.filter(_sb.from(k.table).select(k.cols, opts).textSearch('search_vector', _search.ts));
    if (byName) q = q.ilike(k.name, _search.pat);
    return k.order(q).limit(n);
  };
  try {
    var res = await Promise.all([query(undefined, true), query({ count: 'exact' }, false)]);
    if (res[1].error) { console.warn('search ' + kind + ':', res[1].error.message); return { rows: [], count: 0 }; }
    var seen = {}, rows = [];
    ((res[0].error ? null : res[0].data) || []).concat(res[1].data || []).forEach(function(r) {
      if (!seen[r.id]) { seen[r.id] = true; rows.push(r); }
    });
    return { rows: rows.slice(0, n), count: typeof res[1].count === 'number' ? res[1].count : rows.length };
  } catch (e) { console.warn('search ' + kind + ':', e); return { rows: [], count: 0 }; }
}

var _SR_ROW = 'padding:8px 0;border-bottom:1px solid var(--border-subtle);';
var _SR_TITLE = 'font-family:Lora,serif;font-weight:700;font-size:14px;color:var(--text-primary);text-decoration:none;';
var _SR_BADGE = 'font-size:10px;background:var(--surface);border:1px solid var(--border);padding:1px 6px;border-radius:50px;color:var(--text-muted);';
var _SR_SMALL = 'font-size:13px;color:var(--text-muted);margin-top:2px;';

function _srCut(s) { s = String(s || ''); return esc(s.substring(0, 120)) + (s.length > 120 ? '...' : ''); }

function _srRowHtml(kind, r) {
  var html = '<div style="' + _SR_ROW + '">';
  if (kind === 'dir') {
    html += '<a href="' + escUrl(_listingPath(r)) + '" onclick="showDetail(\'directory\',\'' + escJs(r.id) + '\');return false;" style="' + _SR_TITLE + '">' + esc(r.organization_name) + '</a>';
    if (r.category) html += ' <span style="' + _SR_BADGE + '">' + esc(_catLabel(r.category)) + '</span>';
    if (r.description) html += '<div style="' + _SR_SMALL + '">' + _srCut(r.description) + '</div>';
    if (r.location) html += '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">&#128205; ' + esc(r.location) + '</div>';
  } else if (kind === 'ev') {
    html += '<a href="/event/' + encodeURIComponent(r.id) + '" onclick="showDetail(\'event\',\'' + escJs(r.id) + '\');return false;" style="' + _SR_TITLE + '">' + esc(r.title) + '</a>';
    if (r.event_type) html += ' <span style="' + _SR_BADGE + '">' + esc(eventTypeLabel(r.event_type)) + '</span>';
    if (r.description) html += '<div style="' + _SR_SMALL + '">' + _srCut(r.description) + '</div>';
    var meta = [];
    if (r.start_date) meta.push(localDate(r.start_date, { month: 'short', day: 'numeric', year: 'numeric' }));
    var loc = [r.city, r.country].filter(Boolean).join(', ');
    if (loc) meta.push(loc);
    if (meta.length) html += '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">' + esc(meta.join(' - ')) + '</div>';
  } else {
    html += '<a href="/article/' + encodeURIComponent(r.id) + '" onclick="showDetail(\'news\',\'' + escJs(r.id) + '\');return false;" style="' + _SR_TITLE + '">' + esc(r.title) + '</a>';
    if (r.source_name) html += ' <span style="font-size:11px;color:var(--text-muted);">' + esc(r.source_name) + '</span>';
    if (r.excerpt) html += '<div style="' + _SR_SMALL + '">' + _srCut(r.excerpt) + '</div>';
  }
  return html + '</div>';
}

// The inside of a block: heading with the real total, the rows, and "See all N" when more exist
function _srBlockInner(kind, res) {
  var html = '<div style="font-size:11px;text-transform:uppercase;color:var(--gold-text);font-weight:700;letter-spacing:0.08em;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid var(--border-subtle);">'
    + esc(t(SEARCH_KINDS[kind].label)) + ' (' + res.count + ')</div>';
  html += res.rows.map(function(r) { return _srRowHtml(kind, r); }).join('');
  if (res.count > res.rows.length) {
    html += res.rows.length >= SEARCH_SHOW_ALL
      ? '<div style="' + _SR_SMALL + 'padding-top:8px;">' + esc(t('search.first_n', 'Showing the first {n}. Add a word to narrow the search.').replace('{n}', res.rows.length)) + '</div>'
      : '<button type="button" class="dir-near-btn" style="margin-top:8px;" onclick="_searchShowAll(\'' + kind + '\', this)">' + esc(t('dir.see_all', 'See all {count}').replace('{count}', res.count)) + '</button>';
  }
  return html;
}

async function _searchShowAll(kind, btn) {
  if (!_search) return;
  var box = btn.closest('.sr-block');
  btn.disabled = true;
  btn.textContent = t('common.loading', 'Loading...');
  var res = await _rankedSearch(kind, SEARCH_SHOW_ALL);
  if (box && box.isConnected) box.innerHTML = _srBlockInner(kind, res);
}

// The search's own page: /search?q=..., a title that names the query, and not for search engines
function _searchPage(q, skipPush) {
  var path = '/search?q=' + encodeURIComponent(q);
  if (!skipPush && location.pathname + location.search !== path) history.pushState({ type: 'search', q: q }, '', path);
  else if (skipPush && /\/search$/.test(location.pathname)) history.replaceState(Object.assign({}, history.state || {}, { type: 'search', q: q }), '', location.pathname + location.search);
  var input = document.getElementById('searchinput');
  if (input && input.value.trim() !== q) input.value = q;
}
function _searchMeta(q) {
  updateSEOMeta(t('search.meta_title', 'Search: {query} | Sophia Commons').replace('{query}', q),
    t('search.meta_desc', 'Places, events, news, books and videos on Sophia Commons that match "{query}".').replace('{query}', q),
    '/search?q=' + encodeURIComponent(q));
  _setRobots('noindex, follow');
}

async function _doSupabaseSearch(q, skipPush) {
  q = String(q || '').trim();
  var words = _searchWords(q);
  if (!words.length) { _doLocalSearch(q.toLowerCase(), skipPush); return; }
  _search = { q: q, ts: words.join(' & '), pat: '%' + words.join('%') + '%' };
  var mine = _search;
  _searchPage(q, skipPush);
  _showSearchResults(q, '<div style="text-align:center;padding:24px 0;color:var(--text-muted);">' + esc(t('common.loading', 'Loading...')) + '</div>', 0);

  try {
    var results = await Promise.all([
      _rankedSearch('dir', SEARCH_SHOW),
      _rankedSearch('ev', SEARCH_SHOW),
      _rankedSearch('news', SEARCH_SHOW),
      _mediaSearch('youtube_channels', 'slug, name, description, url, language, category', q, true),
      _mediaSearch('facebook_pages', 'slug, name, description, url, kind, country', q, false),
      _textSearch('steiner_books', 'id, ga_number, title, archive_url, amazon_url', ['title'], q, 'ga_number', 10),
      _textSearch('youtube_videos', 'video_id, channel_slug, title, url, published_at', ['title'], q, 'published_at.desc', 10)
    ]);
    if (_search !== mine) return;   // a newer search took over
    var blocks = { dir: results[0], ev: results[1], news: results[2] };
    var ytResults = results[3], fbResults = results[4], bookResults = results[5], vidResults = results[6];
    var totalCount = blocks.dir.count + blocks.ev.count + blocks.news.count + ytResults.length + fbResults.length + bookResults.length + vidResults.length;

    if (totalCount === 0) {
      _showSearchResults(q, '<div style="text-align:center;padding:32px 0;color:var(--text-muted);">' +
        '<div style="font-size:28px;margin-bottom:8px;">&#128269;</div>' +
        '<div style="font-size:15px;font-weight:600;">' + t('search.no_results_title') + '</div>' +
        '<div style="font-size:13px;margin-top:4px;">' + t('search.no_results_desc') + '</div>' +
        '</div>', 0);
      return;
    }

    var html = '';
    ['dir', 'ev', 'news'].forEach(function(kind) {
      if (blocks[kind].count > 0) html += '<div class="sr-block" style="margin-bottom:16px;">' + _srBlockInner(kind, blocks[kind]) + '</div>';
    });
    html += _mediaResultsHtml(ytResults, fbResults) + _bookVideoResultsHtml(bookResults, vidResults);
    _showSearchResults(q, html, totalCount);
  } catch(e) {
    console.warn('Supabase search error, falling back to local:', e);
    _doLocalSearch(q.toLowerCase(), true);
  }
}

function _showSearchResults(q, contentHtml, count) {
  showSec('browse', true);
  _searchMeta(q);
  var sec = document.getElementById('sec-browse');
  var existing = sec.querySelector('.search-results');
  if (existing) existing.remove();

  sec.insertAdjacentHTML('afterbegin',
    '<div class="search-results" style="background:var(--elevated);border:1px solid var(--border);border-radius:12px;padding:20px 24px;margin-bottom:20px;">' +
      '<div style="font-size:13px;color:var(--text-muted);margin-bottom:10px;">' + t('search.results_for').replace('{query}', esc(q)) + (count > 0 ? ' (' + t('search.results_count').replace('{count}', count) + ')' : '') +
        '<a href="/browse" onclick="showSec(\'browse\');return false;" style="float:right;font-size:12px;color:var(--text-muted);">' + t('search.close') + '</a>' +
      '</div>' +
      contentHtml +
    '</div>'
  );
}

function _doLocalSearch(q, skipPush) {
  _searchPage(q, skipPush);
  showSec('browse', true);

  setTimeout(function() {
    var links = document.querySelectorAll('#sec-browse a, #sec-directory a');
    var found = 0;
    links.forEach(function(a) {
      if (a.textContent.toLowerCase().includes(q)) {
        a.style.background = 'var(--gold-light)';
        a.style.borderRadius = '4px';
        a.style.padding = '1px 4px';
        found++;
      } else {
        a.style.background = '';
        a.style.borderRadius = '';
        a.style.padding = '';
      }
    });
    if (found === 0) {
      showSec('directory');
      var dirLinks = document.querySelectorAll('#sec-directory a');
      dirLinks.forEach(function(a) {
        if (a.textContent.toLowerCase().includes(q)) {
          a.style.background = 'var(--gold-light)';
          a.style.borderRadius = '4px';
          a.style.padding = '1px 4px';
        } else {
          a.style.background = '';
          a.style.borderRadius = '';
          a.style.padding = '';
        }
      });
      if (found === 0) {
        _showSearchResults(q, '<div style="text-align:center;padding:32px 0;color:var(--text-muted);">' +
          '<div style="font-size:28px;margin-bottom:8px;">&#128269;</div>' +
          '<div style="font-size:15px;font-weight:600;">' + t('search.no_results_title') + '</div>' +
          '<div style="font-size:13px;margin-top:4px;">' + t('search.no_results_desc') + '</div>' +
          '</div>', 0);
      }
    }
  }, 100);
}

// ══════════════════════════════════════════
//  SUPABASE DATA LOADERS
//  Load live data from the backend and render
//  into the static page sections.
// ══════════════════════════════════════════

// ── EVENTS: Load from Supabase ──
// Track which Supabase event titles have been merged to avoid duplicates on re-runs
var _sbMergedEventTitles = {};

// Upcoming events: merged into calEvents (one sorted list, one count). A copy is kept in localStorage
// so the home page can show events immediately on the next visit, before the network answers.
var _EV_CACHE_KEY = 'sc_upcoming_events_v7';   // raise the number to drop visitors' saved copies after an event is fixed
var _cachedEventIds = [];
var _EV_CACHE_FIELDS = ['id', 'title', 'description', 'event_type', 'start_date', 'end_date', 'is_all_day', 'location_name', 'address',
  'city', 'country', 'is_online', 'online_url', 'organizer_name', 'ticket_url', 'is_free', 'image_url', 'featured', 'category_name', 'title_en', 'description_en', 'lang', 'lat', 'lng'];

var _dbEventsShown = false;   // true once saved or live database events are in calEvents
function _loadCachedEvents() {
  try {
    var c = JSON.parse(localStorage.getItem(_EV_CACHE_KEY) || 'null');
    if (!c || !c.saved || Date.now() - c.saved > 864e5 || !Array.isArray(c.events)) return;
    var now = Date.now();
    var evs = c.events.filter(function(e) { return new Date(e.start_date).getTime() >= now - 864e5; });
    _cachedEventIds = evs.map(function(e) { return e.id; });
    _dbEventsShown = evs.length > 0;
    _mergeSupabaseEventsIntoCalendar(evs);
  } catch (e) { /* storage unavailable or corrupt: just wait for the network */ }
}

async function loadEventsFromSupabase() {
  if (!sbReady()) return;
  try {
    // get_upcoming_events has no lang column, so the languages of non-English events come alongside
    var both = await Promise.all([_sb.rpc('get_upcoming_events', { days_ahead: 365, limit_n: 1000 }),
      _sb.from('events').select('id, lang').neq('lang', 'en').limit(1000)]);
    var result = both[0];
    if (result.error || !result.data) { console.warn('Events load failed:', result.error); return; }
    var langOf = {};
    (both[1].data || []).forEach(function(x) { langOf[x.id] = x.lang; });
    var data = result.data.map(function(ev) { return langOf[ev.id] ? Object.assign({}, ev, { lang: langOf[ev.id] }) : ev; });
    _dbEventsShown = true;
    try {
      localStorage.setItem(_EV_CACHE_KEY, JSON.stringify({ saved: Date.now(), events: data.map(function(ev) {
        var o = {}; _EV_CACHE_FIELDS.forEach(function(k) { o[k] = ev[k]; }); return o;
      }) }));
    } catch (e) { /* storage full or blocked: not needed for correctness */ }
    // Replace what the cached copy put on screen with the fresh data
    if (_cachedEventIds.length) {
      var gone = {}; _cachedEventIds.forEach(function(id) { gone[id] = true; delete _sbMergedEventTitles['id:' + id]; });
      for (var i = calEvents.length - 1; i >= 0; i--) { if (calEvents[i].id && gone[calEvents[i].id]) calEvents.splice(i, 1); }
      _cachedEventIds = [];
    }
    _mergeSupabaseEventsIntoCalendar(data);
    loadPastEventsFromSupabase();
  } catch(e) {
    console.warn('Events load failed:', e);
  }
}

// Past events stay on the calendar for good (owner, 2026-10-31) so people can find them later.
// Lists below the calendar and the home sliders filter to today onward, so only the calendar shows these.
async function loadPastEventsFromSupabase() {
  try {
    var r = await _sb.from('events').select(_EV_CACHE_FIELDS.filter(function(k) { return ['category_name', 'lat', 'lng'].indexOf(k) === -1; }).join(', '))
      .in('status', ['past', 'upcoming', 'ongoing']).lt('start_date', new Date().toISOString())
      .order('start_date', { ascending: false }).limit(1000);
    if (r.error || !r.data) { console.warn('Past events load failed:', r.error); return; }
    _mergeSupabaseEventsIntoCalendar(r.data);
  } catch (e) {
    console.warn('Past events load failed:', e);
  }
}

// YYYY-MM-DD in the visitor's time zone (toISOString() would give the UTC day)
function _localDay(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function _mergeSupabaseEventsIntoCalendar(sbEvents) {
  var merged = 0;
  sbEvents.forEach(function(ev) {
    // Build the date first so recurring events (same title, different dates) are all kept
    var dateStr = '';
    if (ev.start_date) {
      var d = new Date(ev.start_date);
      dateStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    var titleKey = (ev.title || '').toLowerCase().trim();
    var dedupKey = ev.id ? 'id:' + ev.id : titleKey + '|' + dateStr;
    if (_sbMergedEventTitles[dedupKey]) return;

    // Skip if the same title on the same date already exists in calEvents (from hardcoded data)
    // (±1 day tolerance: UTC-midnight start dates can land on the previous local day)
    var evTime = dateStr ? new Date(dateStr + 'T12:00:00').getTime() : 0;
    var alreadyExists = calEvents.some(function(existing) {
      if ((existing.title || '').toLowerCase().trim() !== titleKey) return false;
      if (!existing.date || !evTime) return true;
      return Math.abs(new Date(existing.date + 'T12:00:00').getTime() - evTime) <= 86400000;
    });
    if (alreadyExists) {
      _sbMergedEventTitles[dedupKey] = true;
      return;
    }

    // Map Supabase event fields to calEvents format
    var loc = [ev.city, ev.country].filter(Boolean).join(', ') || '';
    var cat = ev.event_type === 'first_class' ? 'first class (blue card)' : (ev.category_name || ev.event_type || 'community').toLowerCase();
    var org = ev.organizer_name || '';
    var time = '';
    if (ev.start_time) {
      time = ev.start_time;
      if (ev.end_time) time += ' - ' + ev.end_time;
    } else if (ev.start_date && ev.end_date && _localDay(ev.start_date) !== _localDay(ev.end_date)) {
      var sd = new Date(ev.start_date);
      var ed = new Date(ev.end_date);
      time = localDate(ev.start_date, { month: 'short', day: 'numeric' }) + ' - ' + localDate(ev.end_date, { month: 'short', day: 'numeric' });
    } else if (ev.start_date && !ev.is_all_day) {
      // Timed event: show the start time in the viewer's own time zone
      time = new Date(ev.start_date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    }
    var evMode = _eventMode(ev);
    if (evMode === 'online' && !loc) loc = ev.location_name || 'Online';
    if (evMode === 'both') loc = (loc || ev.location_name || '') + ' + ' + t('event_detail.online', 'Online');

    calEvents.push({
      id: ev.id || null,
      date: dateStr,
      title: ev.title || '',
      titleEn: ev.title_en || '',
      descEn: ev.description_en || '',
      lang: ev.lang || '',
      cat: cat,
      loc: loc,
      org: org,
      time: time,
      desc: ev.description || '',
      src: [ev.online_url ? [ev.online_url.indexOf('zoom.us') !== -1 ? 'Join on Zoom' : 'Join online', ev.online_url] : null,
            ev.ticket_url ? [/forms\.gle|docs\.google\.com\/forms/i.test(ev.ticket_url) ? 'Sign up to attend' : 'Event page', ev.ticket_url] : null].filter(Boolean),
      featured: !!ev.featured,
      country: ev.country || '',
      online: evMode === 'online',   // in person and online events count as in person, with hybrid set
      hybrid: evMode === 'both',
      free: !!ev.is_free,
      lat: typeof ev.lat === 'number' ? ev.lat : null,
      lng: typeof ev.lng === 'number' ? ev.lng : null,
      end: _localDay(ev.end_date) || dateStr,
      img: ev.image_url ? { src: ev.image_url, alt: ev.title || '', page: ev.ticket_url || ev.image_url, credit: ev.organizer_name || 'Event image' } : _eventFallbackImg(ev)
    });

    _sbMergedEventTitles[dedupKey] = true;
    merged++;
  });

  if (merged > 0) {
    // Re-render all calendar components with the merged data
    console.log('Merged ' + merged + ' Supabase events into calendar');
    if (_secVisible('events')) { renderCalendar(); renderEventList(); renderSeminars(); }
    renderMiniCal();
    renderHomeUpcoming();
    updateHeaderCalendar();
  }
}

// ── NEWS: Load from Supabase ──
// "Source · Oct 18, 2026" in the page language; either part may be missing.
function _storyMeta(n) {
  var date = '';
  if (n.published_at) {
    var d = new Date(n.published_at);
    if (!isNaN(d)) date = d.toLocaleDateString(_storyLocale(), { month: 'short', day: 'numeric', year: 'numeric' });
  }
  return [esc(n.source_name || ''), date ? '<time datetime="' + esc(n.published_at) + '">' + esc(date) + '</time>' : ''].filter(Boolean).join(' &middot; ');
}
function _storyLocale() {
  var lang = (document.documentElement.lang || 'en').slice(0, 2);
  return { de: 'de-DE', es: 'es-ES', ru: 'ru-RU' }[lang] || 'en-US';
}
var _newsListOpen = false;
async function loadNewsFromSupabase() {
  if (!sbReady()) return;
  try {
    let { data, error } = await _sb
      .from('news')
      .select('id, title, excerpt, source_name, tags, featured, published_at')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(24);
    if (error || !data) return;
    data = data.filter(_notDigest).slice(0, 20);   // past weekly emails have their own page, /digest
    if (data.length === 0) return;

    const container = document.getElementById('sec-news');
    if (!container) return;

    const featured = data.filter(n => n.featured);
    const regular = data.filter(n => !n.featured);

    let html = '';

    // Featured article
    if (featured.length > 0) {
      const f = featured[0];
      const ago = timeAgo(f.published_at);
      html += `<div class="trendblock reveal visible" style="margin-bottom:16px;">
        <div class="trendblock-head"><h3>${t('common.featured')}</h3><span class="tlabel">${ago}</span></div>
        <div class="trendblock-body">
          <div class="trend-story">
            <h4><a href="#" onclick="showDetail('news','${f.id}');return false;">${esc(f.title)}</a></h4>
            <p>${esc(f.excerpt || '')}</p>
            <div class="trend-readers">${esc(f.source_name || '')}</div>
          </div>
        </div>
      </div>`;
    }

    // Regular articles
    if (regular.length > 0) {
      html += `<div class="listblock reveal visible">
        <div class="listblock-head"><h3>${t('news.latest_stories')}</h3></div>
        <div class="listblock-body">
          ${_moreListHtml(regular.map(n => {
            const tag = (n.tags && n.tags[0]) || '';
            return `<div class="lrow">
              <a class="ltitle" href="#" onclick="showDetail('news','${n.id}');return false;">${esc(n.title)}</a>
              ${tag ? '<span class="ltag">' + esc(tag) + '</span>' : ''}
              <span class="lmeta">${_storyMeta(n)}</span>
              ${typeof scHeart === 'function' ? scHeart('news', n.id) : ''}
            </div>`;
          }), 'news-more-rows', _newsListOpen, t('news.show_n_more', 'Show {n} more stories'), '_newsListOpen')}
        </div>
      </div>`;
    }
    html += _digestLinkHtml();

    let newsList = document.getElementById('sb-news-list');
    if (!newsList) {
      newsList = document.createElement('div');
      newsList.id = 'sb-news-list';
      const label = container.querySelector('.seclabel');
      if (label) label.insertAdjacentElement('afterend', newsList);
      else container.prepend(newsList);
    }
    newsList.innerHTML = html;
    // Real articles replace the static placeholder headlines on the News page and the home page
    document.querySelectorAll('.static-news').forEach(function(el) { el.style.display = 'none'; });
    var hc = document.getElementById('home-current-events');
    if (hc) {
      var top3 = data.slice(0, 3);
      hc.innerHTML = '<div class="trend-story"><h4><a href="/article/' + esc(top3[0].id) + '" onclick="showDetail(\'news\',\'' + escJs(top3[0].id) + '\');return false;">' + esc(top3[0].title) + '</a></h4></div>'
        + top3.slice(1).map(function(n) { return '<a class="trend-more" href="/article/' + esc(n.id) + '" onclick="showDetail(\'news\',\'' + escJs(n.id) + '\');return false;">' + esc(n.title) + '</a>'; }).join('')
        + '<a class="trend-all" href="/news" onclick="showSec(\'news\');return false;">' + esc(t('home.all_news', 'all news')) + '</a>';
    }

    // Update count
    const label = container.querySelector('.seclabel');
    if (label) {
      label.innerHTML = t('news.section_label') + ' &nbsp;&middot;&nbsp; ' + t('news.articles_count').replace('{count}', data.length);
    }
    console.log('Loaded ' + data.length + ' news from Supabase');
  } catch(e) {
    console.warn('News load failed:', e);
  }
}

// ── DIRECTORY: Load from Supabase ──
// Directory page: one box per category, like the home page (owner, 2026-10-22). Each box shows the
// real total and the first 5 names; its heading and "See all" open the category's own page.
// No tags here: tags show only on each listing's own page.
var DIR_CARDS = [
  ['Waldorf & Education', ['waldorf']],
  ['Biodynamic Agriculture', ['biodynamic']],
  ['Anthroposophic Medicine', ['medicine']],
  ['Apitherapy (Bee Therapies)', ['apitherapy']],
  ['Arts & Eurythmy', ['eurythmy']],
  ['Community & Camphill', ['camphill', 'community']],
  ['The Christian Community', ['christian_community']],
  ['Societies & Organizations', ['societies']],
  ['Eldercare', ['eldercare']],
  ['Science & Technology', ['science']]
  // Online Resources live on the Resources page now (owner, 2026-11-23)
];
var DIR_CARD_NAMES = 5;

function _dirCardHtml(name, label, count, rows) {
  var open = 'showCategory(\'' + esc(escJs(name)) + '\');return false;';
  var href = '/category/' + esc(_catSlug(name));
  return '<div class="catblock reveal visible dir-card">'
    + '<div class="catblock-head" onclick="' + open.replace('return false;', '') + '" style="cursor:pointer;">'
    +   '<h3 aria-level="2"><a href="' + href + '" onclick="event.stopPropagation();' + open + '">' + esc(label) + '</a></h3>'
    +   '<span class="alllink">' + count + '</span></div>'
    + '<ul>' + rows.map(function (e) {
        return '<li><a href="/listing/' + esc(e.id) + '" onclick="showDetail(\'directory\',\'' + esc(escJs(e.id)) + '\');return false;">' + esc(e.organization_name)
          + (e.is_verified ? '<sup>&#10003;</sup>' : '') + '</a>' + (e.location ? ' <span class="dir-card-loc">' + esc(e.location) + '</span>' : '') + '</li>';
      }).join('') + '</ul>'
    // Societies & Organizations also carries the Blue Card Holders link from the old Groups & Circles box (2026-12-03)
    + (name === 'Societies & Organizations' ? '<a class="dir-seeall dir-bluecard" href="/category/societies-organizations#first-class" onclick="showBlueCard();return false;">' + esc(t('firstclass.link', 'Blue Card Holders (First Class)')) + ' &rarr;</a>' : '')
    + '<a class="dir-seeall" href="' + href + '" onclick="' + open + '">' + esc(t('dir.see_all_n', 'See all {n}').replace('{n}', count)) + ' &rarr;</a>'
    + '</div>';
}

async function loadDirectoryFromSupabase() {
  if (!sbReady()) return;
  const container = document.getElementById('sec-directory');
  if (!container) return;
  try {
    const results = await Promise.all(DIR_CARDS.map(function (c) {
      var q = _sb.from('directory_entries').select('id, organization_name, location, is_verified', { count: 'exact' }).eq('status', 'approved');
      q = c[1].length > 1 ? q.in('category', c[1]) : q.eq('category', c[1][0]);
      return q.order('is_verified', { ascending: false }).order('organization_name').limit(DIR_CARD_NAMES);
    }));

    const catLabels = {
      societies: t('dir_cat_labels.societies'),
      waldorf: t('dir_cat_labels.waldorf'),
      biodynamic: t('dir_cat_labels.biodynamic'),
      medicine: t('dir_cat_labels.medicine'),
      camphill: t('dir_cat_labels.camphill'),
      eurythmy: t('dir_cat_labels.eurythmy'),
      eldercare: t('dir_cat_labels.eldercare'),
      apitherapy: t('dir_cat_labels.apitherapy', 'Apitherapy (Bee Therapies)'),
      community: t('dir_cat_labels.community'),
      christian_community: t('dir_cat_labels.christian_community', 'The Christian Community'),
      online: t('dir_cat_labels.online'),
      science: t('dir_cat_labels.science', 'Science & Technology'),
      social_media: t('dir_cat_labels.social_media', 'Social Media'),
      other: t('dir_cat_labels.other')
    };

    let dirList = document.getElementById('sb-directory-list');
    if (!dirList) {
      dirList = document.createElement('div');
      dirList.id = 'sb-directory-list';
      // Insert after the map section
      const mapWrap = container.querySelector('#related-dirs') || container.querySelector('.mapwrap');
      if (mapWrap) mapWrap.insertAdjacentElement('afterend', dirList);
      else container.appendChild(dirList);
    }

    let html = '<div id="tag-filter-bar"></div>';
    html += '<div class="catgrid" id="dir-catgrid">';   // columns in the CSS: 3 on desktop, 1 on phones (owner, 2026-11-30)
    DIR_CARDS.forEach(function (c, i) {
      var r = results[i];
      if (r.error || !r.count) return;
      var label = c[1].length > 1 ? t('dir_cat_labels.camphill', c[0]) : (catLabels[c[1][0]] || c[0]);
      html += _dirCardHtml(c[0], label, r.count, r.data || []);
    });
    html += '</div>';
    dirList.innerHTML = html;

    // A tag picked on a listing's page filters the directory from Supabase (no local sample to filter)
    window._directoryData = null;
    window._dirCatLabels = catLabels;
  } catch(e) {
    console.warn('Directory load failed:', e);
  }
}

// ── TAG FILTER: filter directory entries by tag ──
var _activeTag = null;

function filterByTag(tag) {
  // Navigate to directory section
  showSec('directory');

  // If same tag clicked, clear filter
  if (_activeTag === tag) {
    clearTagFilter();
    return;
  }
  _activeTag = tag;

  // If we don't have cached data, do a Supabase query
  if (!window._directoryData || !window._directoryData.length) {
    _filterByTagFromSupabase(tag);
    return;
  }

  // Filter from cached data
  var filtered = window._directoryData.filter(function(d) {
    return d.tags && d.tags.indexOf(tag) !== -1;
  });

  _renderTagFilterResults(tag, filtered);
}

function _renderTagFilterResults(tag, filtered) {
  var catLabels = window._dirCatLabels || {};
  var dirList = document.getElementById('sb-directory-list');
  if (!dirList) return;

  // Update active state on tag cloud
  var tagLinks = dirList.querySelectorAll('.popular-tags-bar .dir-tag');
  tagLinks.forEach(function(el) {
    if (el.textContent.replace(/\d+$/, '').trim() === tag) {
      el.classList.add('active');
    } else {
      el.classList.remove('active');
    }
  });

  // Show filter bar
  var filterBar = document.getElementById('tag-filter-bar');
  if (filterBar) {
    filterBar.innerHTML = '<div class="tag-filter-active-bar">'
      + '<span>Showing <strong>' + filtered.length + '</strong> entries tagged <strong>"' + esc(tag) + '"</strong></span>'
      + '<a class="tag-filter-clear" href="#" onclick="clearTagFilter();return false;">Clear filter &times;</a>'
      + '</div>';
  }

  // Rebuild the catgrid with filtered results
  var catGrid = document.getElementById('dir-catgrid');
  if (!catGrid) return;

  if (filtered.length === 0) {
    catGrid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:32px 0;color:var(--text-muted);">'
      + '<div style="font-size:15px;font-weight:600;">No entries found with tag "' + esc(tag) + '"</div>'
      + '<div style="font-size:13px;margin-top:4px;">Try a different tag or <a href="#" onclick="clearTagFilter();return false;">clear the filter</a>.</div>'
      + '</div>';
    return;
  }

  // Group filtered by category
  var groups = {};
  filtered.forEach(function(d) {
    var cat = d.category || 'other';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(d);
  });

  var html = '';
  for (var cat in groups) {
    var entries = groups[cat];
    var label = catLabels[cat] || cat;
    html += '<div class="catblock reveal visible">'
      + '<div class="catblock-head"><h3>' + esc(label) + '</h3><span class="alllink">' + entries.length + '</span></div>'
      + '<ul>' + entries.map(function(e) {
          var v = e.is_verified ? '<sup>&#10003;</sup>' : '';
          var loc = e.location || '';
          return '<li><a href="#" onclick="showDetail(\'directory\',\'' + e.id + '\');return false;">' + esc(e.organization_name) + v + '</a> <span style="font-size:11px;color:var(--text-muted);">' + esc(loc) + '</span>' + '</li>';
        }).join('')
      + '</ul></div>';
  }
  catGrid.innerHTML = html;
}

async function _filterByTagFromSupabase(tag) {
  if (!sbReady()) return;
  try {
    var { data, error } = await _sb
      .from('directory_entries')
      .select('id, organization_name, description, category, website_url, location, country, is_verified, tags')
      .eq('status', 'approved')
      .contains('tags', [tag])
      .order('is_verified', { ascending: false })
      .order('organization_name')
      .limit(50);
    if (error || !data) data = [];
    _renderTagFilterResults(tag, data);
  } catch(e) {
    console.warn('Tag filter query failed:', e);
  }
}

function clearTagFilter() {
  _activeTag = null;
  var filterBar = document.getElementById('tag-filter-bar');
  if (filterBar) filterBar.innerHTML = '';
  loadDirectoryFromSupabase();
}

// ── HELPER: time ago ──
function timeAgo(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const diff = Math.floor((now - d) / 86400000);
  if (diff < 0) return localDate(dateStr, { month: 'short', day: 'numeric' });
  if (diff === 0) return t('common.today');
  if (diff === 1) return t('common.yesterday');
  if (diff < 7) return t('common.days_ago').replace('{count}', diff);
  if (diff < 14) return t('common.week_ago', '1 week ago');
  if (diff < 30) return t('common.weeks_ago').replace('{count}', Math.floor(diff / 7));
  return localDate(dateStr, { month: 'short', day: 'numeric' });
}

// ══════════════════════════════════════════
//  CALENDAR SYSTEM
//  Visual month calendar, event data, mini
//  sidebar calendar, event submission form.
// ══════════════════════════════════════════

// Community events come from Supabase (get_upcoming_events); festivals are computed below.
var calEvents = [];


// Memorial commemorative dates (recurring annually)
var MEMORIAL_DATES = [
  { month: 2, day: 27, name: 'Rudolf Steiner', type: 'birth', year: 1861 },
  { month: 3, day: 30, name: 'Rudolf Steiner', type: 'death', year: 1925, key: 'steiner_death',
    desc: 'Rudolf Steiner died in Dornach, Switzerland, on 30 March 1925, at the age of 64, in his studio beside the building site of the second Goetheanum.',
    src: [['Rudolf Steiner (Wikipedia)', 'https://en.wikipedia.org/wiki/Rudolf_Steiner']] },
  { month: 3, day: 14, name: 'Marie Steiner-von Sivers', type: 'birth', year: 1867 },
  { month: 12, day: 27, name: 'Marie Steiner-von Sivers', type: 'death', year: 1948 },
  { month: 2, day: 22, name: 'Ita Wegman', type: 'birth', year: 1876 },
  { month: 3, day: 4, name: 'Ita Wegman', type: 'death', year: 1943 },
  { month: 2, day: 19, name: 'Ehrenfried Pfeiffer', type: 'birth', year: 1899 },
  { month: 11, day: 30, name: 'Ehrenfried Pfeiffer', type: 'death', year: 1961 },
  { month: 9, day: 25, name: 'Karl Konig', type: 'birth', year: 1902 },
  { month: 3, day: 27, name: 'Karl Konig', type: 'death', year: 1966 },
  { month: 12, day: 10, name: 'Albert Steffen', type: 'birth', year: 1884 },
  { month: 7, day: 13, name: 'Albert Steffen', type: 'death', year: 1963 }
];

// Anthroposophical Holidays & Festivals
// Every entry carries a short description and its sources (shown in the calendar day popup).
var _SRC = {
  festivals: ['Rudolf Steiner Archive: Festivals', 'https://rsarchive.org/Festivals/'],
  christmas: ['Steiner, Christmas lectures (rsarchive)', 'https://rsarchive.org/Lectures/Christmas/'],
  holyNights: ['Rudolf Steiner Archive: 12 Holy Nights & Epiphany', 'https://rsarchive.org/blog/HolyNights.html'],
  easterLecture: ['Steiner, GA 233a, 21 April 1924 (rsarchive)', 'https://rsarchive.org/Lectures/GA233a/English/SOL/19240421p01.html'],
  easterDate: ['Date of Easter (Wikipedia)', 'https://en.wikipedia.org/wiki/Date_of_Easter'],
  ascPent: ['Steiner, The Festivals and Their Meaning III: Ascension and Pentecost (rsarchive)', 'https://rsarchive.org/Lectures/AscenPent/'],
  parzival: ['Steiner, GA 149, 2 January 1914 (rsarchive)', 'https://rsarchive.org/Lectures/GA149/English/SOL/19140102p01.html'],
  usnoSeasons: ['U.S. Naval Observatory: Earth Seasons', 'https://aa.usno.navy.mil/data/Earth_Seasons'],
  usnoMoon: ['U.S. Naval Observatory: Moon Phases', 'https://aa.usno.navy.mil/data/MoonPhases'],
  wiki: function(title, page) { return [title + ' (Wikipedia)', 'https://en.wikipedia.org/wiki/' + page]; }
};

// Self-hosted copies of free-licensed Wikimedia Commons images (credit and source page shown in the popup)
var FESTIVAL_IMAGES = {
  epiphany: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/epiphany.jpg", "alt": "Adoration of the Magi, Gentile da Fabriano (1423)", "page": "https://commons.wikimedia.org/wiki/File:Gentile_da_Fabriano_-_Adorazione_dei_Magi_-_Google_Art_Project.jpg", "credit": "Gentile da Fabriano, Public domain, via Wikimedia Commons"},
  candlemas: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/candlemas.jpg", "alt": "Presentation of Christ in the Temple, Giotto, Scrovegni Chapel (c. 1305)", "page": "https://commons.wikimedia.org/wiki/File:Giotto_di_Bondone_-_No._19_Scenes_from_the_Life_of_Christ_-_3._Presentation_of_Christ_at_the_Temple_-_WGA09197.jpg", "credit": "Giotto, Public domain, via Wikimedia Commons"},
  johanni: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/johanni.jpg", "alt": "St. John's fire (Johannisfeuer) burning at night", "page": "https://commons.wikimedia.org/wiki/File:Johannisfeuer-1.jpg", "credit": "Walter J. Pilsak, Waldsassen, CC BY-SA 3.0, via Wikimedia Commons"},
  michaelmas: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/michaelmas.jpg", "alt": "St. Michael and the Dragon, Raphael (c. 1505)", "page": "https://commons.wikimedia.org/wiki/File:Raffaello_Sanzio_-_St_Michael_and_the_Dragon_-_WGA18633.jpg", "credit": "Raphael, Public domain, via Wikimedia Commons"},
  martinmas: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/martinmas.jpg", "alt": "Glowing paper sun lantern for St. Martin's lantern walk", "page": "https://commons.wikimedia.org/wiki/File:Lampion_an_Martinslaterne.jpg", "credit": "XDAS123, CC BY-SA 4.0, via Wikimedia Commons"},
  nicholas: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/nicholas.jpg", "alt": "Icon of St. Nicholas of Myra (1294)", "page": "https://commons.wikimedia.org/wiki/File:Nikola_from_1294.jpg", "credit": "Aleksa Petrov, Public domain, via Wikimedia Commons"},
  holynights: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/holynights.jpg", "alt": "Rudolf Steiner's apocalyptic seal: the woman clothed with the sun, moon at her feet", "page": "https://commons.wikimedia.org/wiki/File:Rudolf_Steiner%27s_Apocalyptic_Seal_-_5_woman_clothed_with_the_sun.png", "credit": "Clara Rettich, Public domain, via Wikimedia Commons"},
  christmas: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/christmas.jpg", "alt": "The Nativity, Giotto, Scrovegni Chapel (c. 1305)", "page": "https://commons.wikimedia.org/wiki/File:Giotto_di_Bondone_-_No._17_Scenes_from_the_Life_of_Christ_-_1._Nativity_-_Birth_of_Jesus_-_WGA09193.jpg", "credit": "Giotto, Public domain, via Wikimedia Commons"},
  advent: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/advent.jpg", "alt": "Advent wreath with violet and rose candles", "page": "https://commons.wikimedia.org/wiki/File:Advent_wreath_with_violet_and_rose_candles_1.jpg", "credit": "PHILIP János, CC0, via Wikimedia Commons"},
  ashwed: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/ashwed.jpg", "alt": "Ash Wednesday (Aschermittwoch), Carl Spitzweg (c. 1860)", "page": "https://commons.wikimedia.org/wiki/File:Carl_Spitzweg_-_Aschermittwoch.jpg", "credit": "Carl Spitzweg, Public domain, via Wikimedia Commons"},
  palmsun: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/palmsun.jpg", "alt": "Entry into Jerusalem, Giotto, Scrovegni Chapel (c. 1305)", "page": "https://commons.wikimedia.org/wiki/File:Giotto_di_Bondone_-_No._26_Scenes_from_the_Life_of_Christ_-_10._Entry_into_Jerusalem_-_WGA09206.jpg", "credit": "Giotto, Public domain, via Wikimedia Commons"},
  maundy: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/maundy.jpg", "alt": "The Last Supper, Leonardo da Vinci (1495-1498)", "page": "https://commons.wikimedia.org/wiki/File:Leonardo_da_Vinci_(1452-1519)_-_The_Last_Supper_(1495-1498).jpg", "credit": "Leonardo da Vinci, Public domain, via Wikimedia Commons"},
  goodfri: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/goodfri.jpg", "alt": "The Crucifixion, Isenheim Altarpiece, Matthias Grünewald (1512-1516)", "page": "https://commons.wikimedia.org/wiki/File:Matthias_Gr%C3%BCnewald_-_The_Crucifixion_-_WGA10723.jpg", "credit": "Matthias Grünewald, Public domain, via Wikimedia Commons"},
  holysat: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/holysat.jpg", "alt": "The Body of the Dead Christ in the Tomb, Hans Holbein the Younger (1521-1522)", "page": "https://commons.wikimedia.org/wiki/File:The_Body_of_the_Dead_Christ_in_the_Tomb,_and_a_detail,_by_Hans_Holbein_the_Younger.jpg", "credit": "Hans Holbein the Younger, Public domain, via Wikimedia Commons"},
  easter: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/easter.jpg", "alt": "The Resurrection, Isenheim Altarpiece, Matthias Grünewald (1512-1516)", "page": "https://commons.wikimedia.org/wiki/File:Grunewald_Resurrection_Isenheim.jpg", "credit": "Matthias Grünewald, Public domain, via Wikimedia Commons"},
  ascension: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/ascension.jpg", "alt": "The Ascension, Giotto, Scrovegni Chapel (c. 1305)", "page": "https://commons.wikimedia.org/wiki/File:Giotto_di_Bondone_-_No._38_Scenes_from_the_Life_of_Christ_-_22._Ascension_-_WGA09226.jpg", "credit": "Giotto, Public domain, via Wikimedia Commons"},
  pentecost: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/pentecost.jpg", "alt": "Rudolf Steiner, apocalyptic seal 7: the dove above the Grail cup", "page": "https://commons.wikimedia.org/wiki/File:Rudolf_Steiner%27s_Apocalyptic_Seal_-_7_resurrection.png", "credit": "Clara Rettich, Public domain, via Wikimedia Commons"},
  trinity: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/trinity.jpg", "alt": "The Holy Trinity icon, Andrei Rublev (c. 1411-1425)", "page": "https://commons.wikimedia.org/wiki/File:Andrey_Rublev_-_%D0%A1%D0%B2._%D0%A2%D1%80%D0%BE%D0%B8%D1%86%D0%B0_-_Google_Art_Project.jpg", "credit": "Andrei Rublev, Public domain, via Wikimedia Commons"},
  parzival: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/parzival.jpg", "alt": "Thin 4% crescent moon with earthshine on the dark limb", "page": "https://commons.wikimedia.org/wiki/File:4%25_Illuminated_Crescent_Moon_with_Earthshine_(41490002672).jpg", "credit": "Stephen Rahn from Macon, GA, USA, CC0, via Wikimedia Commons"},
  equinox_spring: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/equinox_spring.jpg", "alt": "Spring and Easter season table in a Waldorf school classroom, Prague", "page": "https://commons.wikimedia.org/wiki/File:Stole%C4%8Dek_ro%C4%8Dn%C3%ADch_dob_-_Jaro-obdob%C3%AD_Velikonoc_-_Waldrofsk%C3%A1_%C5%A1kola_Praha_D%C4%9Bdina_-_2._t%C5%99%C3%ADda.jpg", "credit": "Krejci.praha6, CC BY-SA 4.0, via Wikimedia Commons"},
  solstice_summer: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/solstice_summer.jpg", "alt": "Summer solstice sunrise at Stonehenge, 21 June 2019", "page": "https://commons.wikimedia.org/wiki/File:Stonehenge,_sunrise_June_21_2019.jpg", "credit": "Callyclan, CC BY-SA 4.0, via Wikimedia Commons"},
  equinox_autumn: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/equinox_autumn.jpg", "alt": "Autumn nature table at a Steiner (Waldorf) playgroup", "page": "https://commons.wikimedia.org/wiki/File:Steiner_Autumn_Table.JPG", "credit": "Dahliyani Briedis, CC BY 3.0, via Wikimedia Commons"},
  solstice_winter: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/solstice_winter.jpg", "alt": "The Goetheanum in Dornach at winter sunset over snow (January)", "page": "https://commons.wikimedia.org/wiki/File:Goetheanum_im_Sonnenuntergang.JPG", "credit": "Florian K at German Wikipedia, CC BY-SA 3.0, via Wikimedia Commons"},
  waldorf1919: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/waldorf1919.jpg", "alt": "Freie Waldorfschule Uhlandshöhe, Stuttgart, the first Waldorf school", "page": "https://commons.wikimedia.org/wiki/File:Landappbw_95260_1819_Waldorfschule_Uhlandsh%C3%B6he_Stuttgart.jpg", "credit": "Martin Hahn, CC0, via Wikimedia Commons"},
  goetheanum_fire: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/goetheanum_fire.jpg", "alt": "Smouldering ruins of the First Goetheanum after the fire, 1923", "page": "https://commons.wikimedia.org/wiki/File:Brandruine_Goetheanum_1923.jpg", "credit": "Max Benzinger, Public domain, via Wikimedia Commons"},
  christmas_conference: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/christmas_conference.jpg", "alt": "Rudolf Steiner's blackboard drawing of the second Goetheanum motif, 1 January 1924 (Christmas Conference)", "page": "https://commons.wikimedia.org/wiki/File:Wandtafelbild_-_Gotheanum-Motiv_(1924).jpg", "credit": "Rudolf Steiner, Public domain, via Wikimedia Commons"},
  koberwitz: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/koberwitz.jpg", "alt": "Koberwitz manor (Kobierzyce palace), site of the 1924 Agriculture Course", "page": "https://commons.wikimedia.org/wiki/File:Kobierzyce-palac.jpg", "credit": "Julo (Wikimedia user), Public domain, via Wikimedia Commons"}
,
  steiner_death: {"src": "https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/steiner_death.jpg", "alt": "Rudolf Steiner in Dornach, 1914", "page": "https://commons.wikimedia.org/wiki/File:Rudolf_Steiner_1914.jpg", "credit": "Unknown author, Public domain, via Wikimedia Commons"}
};
// The Christmas Conference opening day shares the Foundation Stone picture
FESTIVAL_IMAGES.christmas_conference_open = FESTIVAL_IMAGES.christmas_conference;
// Each Advent Sunday its own picture, after the Waldorf Advent verse (owner, 2026-11-23; was a wreath with one more
// candle each week): the light of stones, of plants, of animals, of human beings. Old wreath photos: scripts/backups/.
var ADVENT_LIGHTS = [null,
  { alt: 'The light of stones: rock crystal (quartz) from Brazil', page: 'https://commons.wikimedia.org/wiki/File:Quartz_Br%C3%A9sil.jpg', credit: 'Didier Descouens, CC BY-SA 4.0, via Wikimedia Commons' },
  { alt: 'The light of plants: The Large Piece of Turf, Albrecht D\u00fcrer (1503)', page: 'https://commons.wikimedia.org/wiki/File:Albrecht_D%C3%BCrer_-_The_Large_Piece_of_Turf,_1503_-_Google_Art_Project.jpg', credit: 'Albrecht D\u00fcrer, Public domain, via Wikimedia Commons' },
  { alt: 'The light of animals: Young Hare, Albrecht D\u00fcrer (1502)', page: 'https://commons.wikimedia.org/wiki/File:Albrecht_D%C3%BCrer_-_Hare,_1502_-_Google_Art_Project.jpg', credit: 'Albrecht D\u00fcrer, Public domain, via Wikimedia Commons' },
  { alt: 'The light of human beings: The Annunciation, Fra Angelico (c. 1434)', page: 'https://commons.wikimedia.org/wiki/File:Fra_Angelico_-_Annunciation_-_WGA0474.jpg', credit: 'Fra Angelico, Public domain, via Wikimedia Commons' }];
[1, 2, 3, 4].forEach(function(n) {
  FESTIVAL_IMAGES['advent' + n] = Object.assign({ src: 'https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/advent' + n + '.jpg?v=2' }, ADVENT_LIGHTS[n]);
});
FESTIVAL_IMAGES.joan_of_arc = { src: 'https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/event-images/festivals/joan_of_arc.jpg',
  alt: 'Joan of Arc at the Coronation of Charles VII, Jean-Auguste-Dominique Ingres (1854)',
  page: 'https://commons.wikimedia.org/wiki/File:Ingres_coronation_charles_vii.jpg', credit: 'Jean-Auguste-Dominique Ingres, Public domain, via Wikimedia Commons' };

// Standard picture for an event that has none: the matching festival by title, else one per event type
var EVENT_FALLBACK_IMG = [
  [/\badvent\b/i, 'advent'], [/christmas|nativity|holy nights|weihnacht/i, 'christmas'], [/michael(mas)?\b/i, 'michaelmas'],
  [/martin(mas)?\b|lantern/i, 'martinmas'], [/nicholas|nikolaus/i, 'nicholas'], [/epiphany|three kings/i, 'epiphany'],
  [/candlemas|brigid|imbolc/i, 'candlemas'], [/easter/i, 'easter'], [/pentecost|whitsun/i, 'pentecost'],
  [/st\.? john'?s|johanni|midsummer/i, 'johanni'], [/biodynamic|farm|garden|orchard|compost|soil|seed|harvest/i, 'koberwitz']
];
var EVENT_TYPE_IMG = { conference: 'solstice_winter', retreat: 'solstice_winter', study_group: 'christmas_conference',
  workshop: 'equinox_autumn', festival: 'equinox_autumn', lecture: 'christmas_conference', performance: 'equinox_autumn',
  other: 'christmas_conference' };
function _eventFallbackImg(ev) {
  if (ev.event_type === 'first_class') return null;
  var text = (ev.title || '') + ' ' + (ev.category_name || '');
  var hit = EVENT_FALLBACK_IMG.find(function(p) { return p[0].test(text); });
  return FESTIVAL_IMAGES[hit ? hit[1] : EVENT_TYPE_IMG[ev.event_type] || 'christmas_conference'] || null;
}

var ANTHRO_HOLIDAYS = [
  // Fixed dates
  { key: 'epiphany', month: 1, day: 6, title: '12 Holy Nights End (Epiphany)', cat: 'festival',
    desc: 'Epiphany closes the Twelve Holy Nights and opens the season of Epiphany: the light of Christmas carried out into the year.',
    src: [_SRC.holyNights, _SRC.wiki('Epiphany', 'Epiphany_(holiday)')] },
  // Owner, 2026-11-23: a yearly day, with Nancy Jewel Poer's talk
  { key: 'joan_of_arc', month: 1, day: 6, title: 'Birth of Joan of Arc (The Maid of Orleans)', cat: 'festival',
    desc: 'Joan of Arc, the Maid of Orleans, was born in Domrémy, France, traditionally on 6 January 1412, the feast of Epiphany at the close of the Twelve Holy Nights. Rudolf Steiner spoke of this timing: she was carried through the Holy Nights before her birth. Watch Nancy Jewel Poer\'s talk "Joan of Arc: Her Gifts for Our Time".',
    src: [['Video: Joan of Arc, Her Gifts for Our Time (Nancy Jewel Poer, Vimeo)', 'https://vimeo.com/1183119072'], _SRC.wiki('Joan of Arc', 'Joan_of_Arc')] },
  { key: 'candlemas', month: 2, day: 2, title: 'Candlemas', cat: 'festival',
    desc: 'Forty days after Christmas: the midpoint between winter solstice and spring equinox, traditionally a festival of candles and returning light.',
    src: [_SRC.wiki('Candlemas', 'Candlemas')] },
  { key: 'johanni', month: 6, day: 24, title: "St. John's Tide (Johanni)", cat: 'festival',
    desc: 'Festival of John the Baptist near midsummer. Steiner described it as the time when the Earth breathes out most fully into the cosmos; often celebrated with a bonfire.',
    src: [_SRC.festivals, _SRC.wiki('Nativity of John the Baptist', 'Nativity_of_John_the_Baptist')] },
  { key: 'michaelmas', month: 9, day: 29, title: 'Michaelmas - Festival of Courage', cat: 'festival',
    desc: 'Festival of the Archangel Michael at the turn to autumn. Steiner hoped it would become a festival of courage and inner strength as nature dies back.',
    src: [_SRC.festivals, _SRC.wiki('Michaelmas', 'Michaelmas')] },
  { key: 'martinmas', month: 11, day: 11, title: 'Martinmas (Lantern Walk)', cat: 'festival',
    desc: 'Feast of St. Martin, who shared his cloak with a beggar. In Waldorf communities children carry lanterns: carrying an inner light into the darkening season.',
    src: [_SRC.wiki('Martinmas', 'Martinmas')] },
  { key: 'nicholas', month: 12, day: 6, title: 'St. Nicholas Day', cat: 'festival',
    desc: 'Feast of St. Nicholas of Myra, patron of children; small gifts are left in shoes the night before.',
    src: [_SRC.wiki('Saint Nicholas Day', 'Saint_Nicholas_Day')] },
  { key: 'holynights', month: 12, day: 24, title: '12 Holy Nights Begin', cat: 'festival',
    desc: 'Christmas Eve. The Twelve Holy Nights begin: a time for inner quiet, review of the past year and preparing the year ahead. Traditions differ on whether the first night is that of 24 or 25 December.',
    src: [_SRC.holyNights, _SRC.christmas] },
  { key: 'christmas', month: 12, day: 25, title: 'Christmas - Birth of Light', cat: 'festival',
    desc: 'The festival of the birth of Christ and of the light reborn at the darkest time of the year.',
    src: [_SRC.christmas, _SRC.wiki('Christmas', 'Christmas')] }
];

// Days relative to Easter Sunday
var EASTER_FESTIVALS = [
  { key: 'ashwed', offset: -46, title: 'Ash Wednesday', desc: 'Beginning of Lent, the forty days of preparation for Easter.', src: [_SRC.wiki('Ash Wednesday', 'Ash_Wednesday')] },
  { key: 'palmsun', offset: -7, title: 'Palm Sunday', desc: 'Entry into Jerusalem; the beginning of Holy Week.', src: [_SRC.wiki('Palm Sunday', 'Palm_Sunday')] },
  { key: 'maundy', offset: -3, title: 'Maundy Thursday', desc: 'The Last Supper and the washing of the feet.', src: [_SRC.wiki('Maundy Thursday', 'Maundy_Thursday')] },
  { key: 'goodfri', offset: -2, title: 'Good Friday', desc: 'The Crucifixion. In the Parzival saga, the day the Grail is renewed.', src: [_SRC.wiki('Good Friday', 'Good_Friday'), _SRC.parzival] },
  { key: 'holysat', offset: -1, title: 'Holy Saturday', desc: 'The day in the grave: the descent into the depths of the Earth.', src: [_SRC.wiki('Holy Saturday', 'Holy_Saturday')] },
  { key: 'easter', offset: 0, title: 'Easter - Festival of Resurrection', desc: 'First Sunday after the first full moon after the spring equinox. Its date is set by sun and moon together, which Steiner discussed in his 1924 Easter lectures.', src: [_SRC.easterLecture, _SRC.easterDate] },
  { key: 'ascension', offset: 39, title: 'Ascension', desc: 'Forty days after Easter: the Ascension of Christ.', src: [_SRC.ascPent, _SRC.wiki('Feast of the Ascension', 'Feast_of_the_Ascension')] },
  { key: 'pentecost', offset: 49, title: 'Pentecost (Whitsun) - Awakening of Spirit', desc: 'Fifty days after Easter. Steiner called Whitsun the festival of the free individuality.', src: [_SRC.ascPent, _SRC.wiki('Pentecost', 'Pentecost')] },
  { key: 'trinity', offset: 56, title: 'Trinity Sunday', desc: 'The Sunday after Pentecost, closing the Easter season.', src: [_SRC.wiki('Trinity Sunday', 'Trinity_Sunday')] }
];

// Historical anniversaries (shown as memorial-style days)
var ANTHRO_ANNIVERSARIES = [
  { key: 'waldorf1919', month: 9, day: 7, year: 1919, title: 'First Waldorf School opened (Stuttgart)',
    desc: 'The Free Waldorf School on the Uhlandshoehe in Stuttgart opened for the children of Waldorf-Astoria factory workers, founded by Emil Molt with Rudolf Steiner.',
    src: [_SRC.wiki('History of Waldorf schools', 'History_of_Waldorf_schools'), ['German History in Documents: Opening of the first Waldorf school', 'https://germanhistorydocs.org/en/weimar-germany-1918-1933/opening-of-the-first-waldorf-school-september-1919.pdf']] },
  { key: 'goetheanum_fire', month: 12, day: 31, year: 1922, title: 'First Goetheanum destroyed by fire',
    desc: 'The First Goetheanum, the double-domed wooden headquarters of the Anthroposophical Society in Dornach, Switzerland, was destroyed by fire on New Year\'s Eve, 31 December 1922. It burned through the night into 1 January 1923.',
    src: [_SRC.wiki('Goetheanum', 'Goetheanum')] },
  { key: 'christmas_conference_open', month: 12, day: 24, year: 1923, title: 'Christmas Conference opens (Dornach)',
    desc: 'The Christmas Conference (24 December 1923 to 1 January 1924) was the foundational gathering led by Rudolf Steiner in Dornach, Switzerland, to refound the General Anthroposophical Society. It met beside the ruins of the First Goetheanum, lost to fire a year earlier.',
    src: [['Steiner, The Christmas Conference, GA 260 (rsarchive)', 'https://rsarchive.org/Lectures/ChrCnf_intro.html'], _SRC.wiki('General Anthroposophical Society', 'General_Anthroposophical_Society')] },
  { key: 'christmas_conference', month: 12, day: 25, year: 1923, title: 'Foundation Stone laid (Christmas Conference)',
    desc: 'At the Christmas Conference in Dornach (24 December 1923 to 1 January 1924) Steiner refounded the General Anthroposophical Society and laid the Foundation Stone meditation on 25 December.',
    src: [_SRC.wiki('General Anthroposophical Society', 'General_Anthroposophical_Society'), ['Steiner, The Christmas Conference, GA 260 (e.Lib)', 'https://rudolfsteinerelib.org/GA/index.php?ga=GA0260']] },
  { key: 'koberwitz', month: 6, day: 7, year: 1924, title: 'Agriculture Course begins (Koberwitz)',
    desc: 'Steiner gave the eight lectures of the Agriculture Course at Koberwitz, 7 to 16 June 1924: the beginning of biodynamic farming.',
    src: [_SRC.wiki('Biodynamic agriculture', 'Biodynamic_agriculture'), ['Paull (2020), The Koberwitzers', 'https://orgprints.org/38176/1/Paull2020.Koberwitzers.IJEPM.pdf']] },
  { key: 'montsegur', month: 3, day: 16, year: 1244, title: 'Last Stand of the Cathars at Montsegur',
    desc: 'The Chateau de Montsegur, a mountain fortress in the French Pyrenees, surrendered after a nine-month siege. On 16 March 1244 about 210 Cathars were burned at the foot of the mountain.',
    src: [_SRC.wiki('Siege of Montsegur', 'Siege_of_Monts%C3%A9gur')] },
  { key: 'templars', month: 10, day: 13, year: 1307, title: 'Last Stand of the Knights Templar',
    desc: 'On 13 October 1307 King Philip IV of France orchestrated the simultaneous, surprise arrest of hundreds of Knights Templar across France. Pope Clement V dissolved the order at the Council of Vienne in 1312.',
    src: [['Knights Templar (AnthroWiki)', 'https://en.anthro.wiki/Knights_Templar'], _SRC.wiki('Trials of the Knights Templar', 'Trials_of_the_Knights_Templar')] },
  { key: 'michael_age', month: 11, day: 9, year: 1879, title: 'Fall of the Spirits of Darkness and Beginning of the Michael Age',
    desc: 'According to Rudolf Steiner\'s spiritual research, the Michael Age began in November 1879, after the Archangel Michael cast down the Spirits of Darkness.'
      + '\n\nNovember 9th is known in Germany as Schicksalstag (Day of Fate or Day of Destiny) because a remarkable number of monumental, history-changing events, both tragic and triumphant, occurred on this exact date.'
      + '\n\n9 November holds a power spot in the wheel of the year. It is just after the actual astrological Crossquarter time between the Autumn Equinox and the Winter Solstice, bringing us the festival season of All-Souls Tide, which opens us to the spiritual world where we can more powerfully work with the dead.'
      + '\n\nRudolf Steiner notes that on this date in history, Goethe has Faust go down to the Mothers, the spiritual archetypes of existence. Mephisto-Ahriman sought to persuade Faust not to take up this poetic spiritual deed. He lied to him about the spirit light which gestates there in the darkness, and declared the spiritual world to be \'a nothing\'.'
      + '\n\nOn 9 November 1888 Rudolf Steiner gave the lecture \'Goethe as the Founder of a New Science of Aesthetics\'. Afterward the Cistercian priest Wilhelm Neumann told him that while he was speaking, in a flash of karmic lightning, he saw Steiner as Thomas Aquinas. This was the initial event that led Steiner to the systematic construction of his Spiritual Scientific karmic research, which he later called his "core mission".'
      + '\n\n3 x 7 years later, Rudolf Steiner spoke of the greatest spiritual event of our time: the incarnation of Ahriman in the West. In total Steiner spoke of this event in 8 lectures, 5 of which fell in November. In 1919 he gave the most precise indication as to when this incarnation would take place: "Before even a part of the 3rd millennium will have elapsed". One of Ahriman\'s tasks is to possess human beings with the fear of the spirit.'
      + '\n\nDo we have the courage to overcome this fear, giving us the goal of recognizing the doings of this adversarial being, to see the signs of its incarnation here in America? If we take up this task in equanimity we help usher in a world-historical opportunity for the development of new spiritual capacities.',
    src: [['Michael Age (AnthroWiki)', 'https://en.anthro.wiki/Michael_age'], ['Faust Goes Down to the Mothers (Reverse Ritual)', 'https://reverseritual.com/faust-goes-down-to-the-mothers/']] }
];

function _computeEaster(yr) {
  // Anonymous Gregorian algorithm
  var a = yr % 19, b = Math.floor(yr / 100), c = yr % 100;
  var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4;
  var l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var month = Math.floor((h + l - 7 * m + 114) / 31);
  var day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(yr, month - 1, day);
}

function _dateStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function _addDays(d, n) { var r = new Date(d); r.setDate(r.getDate() + n); return r; }

// ── Astronomy (Meeus, Astronomical Algorithms; accurate to a few minutes for 2000-2100) ──
function _jdToDate(jd) { return new Date((jd - 2440587.5) * 86400000); }
function _rad(d) { return d * Math.PI / 180; }

// Equinoxes and solstices: idx 0 = March, 1 = June, 2 = September, 3 = December
var _SEASON_POLY = [
  [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.00030],
  [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032]
];
var _SEASON_A = [485,203,199,182,156,136,77,74,70,58,52,50,45,44,29,18,17,16,14,12,12,12,9,8];
var _SEASON_B = [324.96,337.23,342.08,27.85,73.14,171.52,222.54,296.72,243.58,119.81,297.17,21.02,247.54,325.15,60.93,155.12,288.79,198.04,199.76,95.39,287.11,320.81,227.73,15.45];
var _SEASON_C = [1934.136,32964.467,20.186,445267.112,45036.886,22518.443,65928.934,3034.906,9037.513,33718.147,150.678,2281.226,29929.562,31555.956,4443.417,67555.328,4562.452,62894.029,31436.921,14577.848,31931.756,34777.259,1222.114,16859.074];

function _seasonDate(yr, idx) {
  var y = (yr - 2000) / 1000, c = _SEASON_POLY[idx];
  var jde0 = c[0] + c[1] * y + c[2] * y * y + c[3] * y * y * y + c[4] * y * y * y * y;
  var t = (jde0 - 2451545.0) / 36525;
  var w = _rad(35999.373 * t - 2.47);
  var dl = 1 + 0.0334 * Math.cos(w) + 0.0007 * Math.cos(2 * w);
  var s = 0;
  for (var i = 0; i < 24; i++) s += _SEASON_A[i] * Math.cos(_rad(_SEASON_B[i] + _SEASON_C[i] * t));
  return _jdToDate(jde0 + 0.00001 * s / dl);
}

// Time of the new moon for lunation number k (k = 0 at 6 Jan 2000)
function _newMoonDate(k) {
  var t = k / 1236.85;
  var jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * t * t - 0.000000150 * t * t * t + 0.00000000073 * t * t * t * t;
  var e = 1 - 0.002516 * t - 0.0000074 * t * t;
  var m = _rad(2.5534 + 29.10535670 * k - 0.0000014 * t * t - 0.00000011 * t * t * t);
  var mp = _rad(201.5643 + 385.81693528 * k + 0.0107582 * t * t + 0.00001238 * t * t * t - 0.000000058 * t * t * t * t);
  var f = _rad(160.7108 + 390.67050284 * k - 0.0016118 * t * t - 0.00000227 * t * t * t + 0.000000011 * t * t * t * t);
  var om = _rad(124.7746 - 1.56375588 * k + 0.0020672 * t * t + 0.00000215 * t * t * t);
  jde += -0.40720 * Math.sin(mp) + 0.17241 * e * Math.sin(m) + 0.01608 * Math.sin(2 * mp)
       + 0.01039 * Math.sin(2 * f) + 0.00739 * e * Math.sin(mp - m) - 0.00514 * e * Math.sin(mp + m)
       + 0.00208 * e * e * Math.sin(2 * m) - 0.00111 * Math.sin(mp - 2 * f) - 0.00057 * Math.sin(mp + 2 * f)
       + 0.00056 * e * Math.sin(2 * mp + m) - 0.00042 * Math.sin(3 * mp) + 0.00042 * e * Math.sin(m + 2 * f)
       + 0.00038 * e * Math.sin(m - 2 * f) - 0.00024 * e * Math.sin(2 * mp - m) - 0.00017 * Math.sin(om);
  return _jdToDate(jde);
}

// First new moon strictly after the given date
function _nextNewMoon(after) {
  var k = Math.floor((after.getTime() - Date.UTC(2000, 0, 6)) / (29.530588861 * 86400000)) - 1;
  var nm = _newMoonDate(k);
  while (nm <= after) { k++; nm = _newMoonDate(k); }
  return nm;
}

function _festivalTime(d) {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
}

// Images from Wikimedia Commons (free licenses), keyed by festival; filled in FESTIVAL_IMAGES below
// date|title of everything in calEvents, built once per _injectAnthroHolidays call (a scan per festival was slow)
var _festSeen = null;
function _addFestival(key, dateStr, title, cat, desc, src, time) {
  var k = dateStr + '|' + title;
  var exists = _festSeen ? _festSeen[k] : calEvents.some(function(e) { return e.date === dateStr && e.title === title; });
  if (_festSeen) _festSeen[k] = true;
  if (!exists) calEvents.push({ date: dateStr, title: title, cat: cat, loc: '', org: '', time: time || '', desc: desc || '', src: src || [], img: FESTIVAL_IMAGES[key] || null });
}

var _SEASONS = [
  { key: 'equinox_spring', title: 'Spring Equinox', desc: 'Day and night of equal length; the sun crosses the celestial equator northward. Easter is reckoned from the first full moon after this point.' },
  { key: 'solstice_summer', title: 'Summer Solstice', desc: 'Longest day of the year in the northern hemisphere. St. John\'s Tide (24 June) follows a few days later.' },
  { key: 'equinox_autumn', title: 'Autumn Equinox', desc: 'Day and night of equal length as the sun crosses southward. Michaelmas (29 September) follows a week later.' },
  { key: 'solstice_winter', title: 'Winter Solstice', desc: 'Shortest day of the year in the northern hemisphere: the turning point toward returning light, just before Christmas.' }
];

function _injectAnthroHolidays(yr) {
  _festSeen = {};
  calEvents.forEach(function(e) { _festSeen[e.date + '|' + e.title] = true; });
  try { _injectAnthroHolidaysYear(yr); } finally { _festSeen = null; }
}
function _injectAnthroHolidaysYear(yr) {
  ANTHRO_HOLIDAYS.forEach(function(h) {
    _addFestival(h.key, yr + '-' + String(h.month).padStart(2, '0') + '-' + String(h.day).padStart(2, '0'), h.title, 'festival', h.desc, h.src);
  });

  // The Twelve Holy Nights, one entry per night (25 Dec - 5 Jan)
  for (var n = 1; n <= 12; n++) {
    var hn = _addDays(new Date(yr, 11, 24), n);
    _addFestival('holynights', _dateStr(hn), 'Holy Night ' + n + ' of 12', 'festival',
      'One of the Twelve Holy Nights between Christmas and Epiphany. Each night is traditionally linked with one month of the coming year.',
      [_SRC.holyNights]);
  }

  // Advent Sundays (4 Sundays before Dec 25)
  var xmas = new Date(yr, 11, 25);
  var xmasDay = xmas.getDay();
  var advent4 = _addDays(xmas, -(xmasDay === 0 ? 7 : xmasDay)); // Sunday before Christmas
  for (var a = 0; a < 4; a++) {
    _addFestival('advent' + (4 - a), _dateStr(_addDays(advent4, -7 * a)), 'Advent Sunday ' + (4 - a), 'festival',
      'The four Sundays before Christmas: a season of waiting and preparation. In Waldorf schools the Advent verse follows the light through the kingdoms of nature, one each week: stones, plants, animals, and human beings.',
      [_SRC.wiki('Advent', 'Advent')]);
  }

  // Easter cycle
  var easter = _computeEaster(yr);
  EASTER_FESTIVALS.forEach(function(f) {
    _addFestival(f.key, _dateStr(_addDays(easter, f.offset)), f.title, 'festival', f.desc, f.src);
  });

  // Parzival (Grail) Moon: first crescent after the new moon following Easter Sunday
  var nm = _nextNewMoon(_addDays(easter, 1));
  var crescent = new Date(nm.getTime() + 86400000);
  _addFestival('parzival', _dateStr(crescent), 'Parzival Moon (Grail Moon)', 'festival',
    'Look west after sunset for the thin golden crescent holding the dimly lit dark disk of the moon (earthshine), the image Steiner described as the Grail in the sky at Easter time. Visible about 1 to 3 evenings after the new moon of ' + nm.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) + '. Interpretations of the exact evening differ.',
    [_SRC.parzival, _SRC.usnoMoon]);

  // Equinoxes and solstices (dated in the viewer's local time zone)
  for (var s = 0; s < 4; s++) {
    var sd = _seasonDate(yr, s);
    _addFestival(_SEASONS[s].key, _dateStr(sd), _SEASONS[s].title, 'festival', _SEASONS[s].desc,
      [_SRC.usnoSeasons, _SRC.wiki(s % 2 ? 'Solstice' : 'Equinox', s % 2 ? 'Solstice' : 'Equinox')], _festivalTime(sd));
  }

  // Historical anniversaries
  ANTHRO_ANNIVERSARIES.forEach(function(h) {
    _addFestival(h.key, yr + '-' + String(h.month).padStart(2, '0') + '-' + String(h.day).padStart(2, '0'),
      h.title + ' (' + (yr - h.year) + ' yrs)', 'memorial', h.desc, h.src);
  });
}

function _injectMemorialDates(yr) {
  MEMORIAL_DATES.forEach(function(m) {
    var dateStr = yr + '-' + String(m.month).padStart(2, '0') + '-' + String(m.day).padStart(2, '0');
    var age = yr - m.year;
    var label = m.type === 'birth'
      ? 'Born ' + age + ' yrs ago: ' + m.name
      : 'Remembering ' + m.name + ' (' + age + ' yrs)';
    // Avoid duplicates (by title, so two people remembered on one day both show)
    var exists = calEvents.some(function(e) { return e.date === dateStr && e.title === label; });
    if (!exists) {
      calEvents.push({ date: dateStr, title: label, cat: 'memorial', loc: '', org: '', time: '',
        desc: m.desc || '', src: m.src || [], img: (m.key && FESTIVAL_IMAGES[m.key]) || null });
    }
  });
}

var _curYear = new Date().getFullYear();
// Last year to next year now (what the home page and sidebar show); the later years at the first idle moment
for (var _y = _curYear - 1; _y <= _curYear + 1; _y++) { _injectMemorialDates(_y); _injectAnthroHolidays(_y); }
(window.requestIdleCallback || function(f) { return setTimeout(f, 2000); })(function() {
  for (var y = _curYear + 2; y <= _curYear + 5; y++) { _injectMemorialDates(y); _injectAnthroHolidays(y); }
}, { timeout: 5000 });

var _calNow = new Date();
var calMonth = _calNow.getMonth();
var calYear = _calNow.getFullYear();
var mcMonth = _calNow.getMonth();
var mcYear = _calNow.getFullYear();

var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// Yearly days (festivals, anniversaries, memorials: no database id) go above the dated events (owner, 2026-11-19)
function _yearlyFirst(list) {
  return list.filter(function(e) { return !e.id; }).concat(list.filter(function(e) { return e.id; }));
}

var CAL_DAY_MAX = 4;   // event names shown per calendar day; "+N more" opens the full day
function renderCalendar() {
  var grid = document.getElementById('cal-grid');
  var label = document.getElementById('cal-month-label');
  if (!grid || !label) return;

  label.textContent = MONTHS[calMonth] + ' ' + calYear;

  var first = new Date(calYear, calMonth, 1);
  var startDay = first.getDay();
  var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  var prevDays = new Date(calYear, calMonth, 0).getDate();
  var today = new Date();

  var html = '';
  DAYS.forEach(function(d) { html += '<div class="day-label">' + d + '</div>'; });

  // Previous month fill
  for (var i = startDay - 1; i >= 0; i--) {
    html += '<div class="cal-day other-month" aria-hidden="true"><div class="d-num">' + (prevDays - i) + '</div></div>';
  }

  // Current month days
  for (var d = 1; d <= daysInMonth; d++) {
    var dateStr = calYear + '-' + String(calMonth + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    var isToday = (d === today.getDate() && calMonth === today.getMonth() && calYear === today.getFullYear());
    var dayEvents = _yearlyFirst(calEvents.filter(function(e) { return e.date === dateStr; }));
    var hasMemorial = dayEvents.some(function(e) { return e.cat === 'memorial'; });
    var hasFestival = dayEvents.some(function(e) { return e.cat === 'festival'; });

    var dayAttrs = '';
    if (dayEvents.length) {
      var dayLabel = localDate(dateStr, { weekday: 'long', month: 'long', day: 'numeric' }) + ', ' + dayEvents.length + ' '
        + (dayEvents.length === 1 ? 'entry' : 'entries') + ': ' + dayEvents.slice(0, 3).map(function(ev) { return ev.title; }).join('; ');
      dayAttrs = ' role="button" tabindex="0" data-kbd-click aria-label="' + esc(dayLabel) + '" onclick="showDayEvents(\'' + dateStr + '\', this)"';
    }
    html += '<div class="cal-day' + (isToday ? ' today' : '') + (hasFestival ? ' festival-day' : '') + (hasMemorial ? ' memorial-day' : '') + (dayEvents.length ? ' has-events' : '') + '"' + dayAttrs + '>';
    html += '<div class="d-num">' + d + '</div>';
    // Larger text, so at most CAL_DAY_MAX names per day; the rest open with the day (owner, 2026-11-22)
    dayEvents.slice(0, CAL_DAY_MAX).forEach(function(ev) {
      html += '<div class="cal-ev ' + esc(ev.cat) + '" title="' + esc(_homeTitle(ev) + (_evForeign(ev) ? ' (' + _evLangText(ev) + ')' : '')) + '">' + esc(_homeTitle(ev)) + '</div>';
    });
    if (dayEvents.length > CAL_DAY_MAX) html += '<div class="cal-more">+' + (dayEvents.length - CAL_DAY_MAX) + '<span class="cal-more-w"> ' + esc(t('cal.more', 'more')) + '</span></div>';
    html += '</div>';
  }

  // Next month fill
  var totalCells = startDay + daysInMonth;
  var remaining = (totalCells % 7 === 0) ? 0 : 7 - (totalCells % 7);
  for (var n = 1; n <= remaining; n++) {
    html += '<div class="cal-day other-month" aria-hidden="true"><div class="d-num">' + n + '</div></div>';
  }

  grid.innerHTML = html;
}

function calNavMonth(dir) {
  calMonth += dir;
  if (calMonth > 11) { calMonth = 0; calYear++; _injectMemorialDates(calYear); _injectAnthroHolidays(calYear); }
  if (calMonth < 0) { calMonth = 11; calYear--; _injectMemorialDates(calYear); _injectAnthroHolidays(calYear); }
  renderCalendar();
}

// Day popup: an accessible dialog. Focus moves to Close; Escape, the overlay or Close return focus to the trigger.
var _dpReturnFocus = null;
function closeDayPopup(restore) {
  var p = document.querySelector('.day-popup'); if (p) p.remove();
  var o = document.querySelector('.day-popup-overlay'); if (o) o.remove();
  if (restore !== false && _dpReturnFocus && document.body.contains(_dpReturnFocus)) _dpReturnFocus.focus();
  _dpReturnFocus = null;
}

var DP_DESC_CHARS = 800;
// The day view shows the first paragraph, as before. Calendar festivals and anniversaries have
// no page of their own, so any further paragraphs open in place under "Read more" (owner, 2026-11-10).
function _dpDescHtml(ev) {
  if (!ev.desc) return '';
  var html = '<p class="dp-desc">' + _linkify(esc(_shortText(_homeDesc(ev), DP_DESC_CHARS))) + '</p>';
  var more = ev.id ? [] : String(ev.desc).split('\n\n').slice(1);
  if (!more.length) return html;
  return html + '<details class="dp-more"><summary>' + esc(t('home.read_more', 'Read more')) + '</summary>'
    + more.map(function(p) { return '<p class="dp-desc">' + _linkify(esc(p)) + '</p>'; }).join('') + '</details>';
}
// In person / online / both, then when, where, organizer and price, each on its own labelled line
// (owner, 2026-11-17: the day view must say whether an event is online or in person)
function _dpDetailsHtml(ev) {
  if (!ev.id) return '';
  var mode = ev.hybrid ? 'both' : ev.online ? 'online' : 'place';
  var place = ev.hybrid ? String(ev.loc || '').replace(/ \+ [^+]*$/, '') : (ev.online ? '' : ev.loc);
  var row = function (label, value) {
    return value ? '<div class="dp-row"><span class="dp-label">' + esc(label) + '</span><span>' + value + '</span></div>' : '';
  };
  return '<div class="dp-details">'
    + '<span class="dp-mode ' + mode + '">' + esc(_eventModeLabel(mode)) + '</span>'
    + (ev.free ? '<span class="dp-mode free">' + esc(t('event_detail.free', 'Free')) + '</span>' : '')
    + row(t('event_detail.when', 'When'), ev.time ? esc(ev.time) : '')
    + row(t('event_detail.where', 'Where'), place ? esc(place) : (mode === 'online' ? esc(t('event_detail.online', 'Online')) : ''))
    + row(t('event_detail.organizer', 'Organizer'), ev.org ? esc(ev.org) : '')
    + '</div>';
}
function _dpFullLink(ev) {
  if (!ev.id) return '';
  return '<div class="dp-full"><a href="/event/' + esc(ev.id) + '" onclick="closeDayPopup(false);showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;">'
    + esc(t('event_detail.full_details', 'Full details')) + ' &rarr;</a></div>';
}
function showDayEvents(dateStr, trigger) {
  var dayEvs = _yearlyFirst(calEvents.filter(function(e) { return e.date === dateStr; }));
  var label = localDate(dateStr, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  closeDayPopup(false);
  if (dayEvs.length === 0) return;
  _dpReturnFocus = trigger || document.activeElement;

  var overlay = document.createElement('div');
  overlay.className = 'day-popup-overlay';
  overlay.onclick = function() { closeDayPopup(); };
  document.body.appendChild(overlay);

  var popup = document.createElement('div');
  popup.className = 'day-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'true');
  popup.setAttribute('aria-labelledby', 'day-popup-title');
  popup.setAttribute('tabindex', '-1');
  var html = '<button class="dp-close" type="button" aria-label="' + esc(t('common.close', 'Close')) + '" onclick="closeDayPopup()">&times;</button>';
  html += '<h4 id="day-popup-title">' + esc(label) + '</h4>';
  dayEvs.forEach(function(ev) {
    var dpMeta = ev.id ? '' : _evMeta(ev);   // real events get the labelled details block below
    var dpTitle = ev.id ? '<a href="/event/' + esc(ev.id) + '" onclick="closeDayPopup(false);showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;">' + esc(_homeTitle(ev)) + '</a>' + _evLangTag(ev) : esc(_homeTitle(ev));
    // The day view fills the page, picture beside the text (owner, 2026-11-06)
    html += '<div class="dp-event' + (ev.img ? ' has-img' : '') + '">' + _evImageHtml(ev) + '<div class="dp-text"><h5>' + dpTitle + '</h5>' + (dpMeta ? '<div class="dp-meta">' + dpMeta + '</div>' : '')
      + _dpDetailsHtml(ev) + _dpDescHtml(ev) + _evSourcesHtml(ev) + _dpFullLink(ev) + '</div></div>';
  });
  popup.innerHTML = html;
  document.body.appendChild(popup);
  var closeBtn = popup.querySelector('.dp-close');
  if (closeBtn) closeBtn.focus();
}

// Turn web addresses (http, https, www.) and email addresses in already-escaped text into links
// (owner, 2026-11-19: links in event text must be clickable)
var _LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
function _linkify(escaped) {
  return String(escaped).replace(_LINK_RE, function(m) {
    var tail = '', cut = m.search(/&(?:quot|#39|#96|gt|lt);/);
    if (cut > -1) { tail = m.slice(cut); m = m.slice(0, cut); }
    // Leave closing punctuation outside the link, and a ")" that has no "(" in the address
    while (m && (/[.,;:!?\]]$/.test(m) || (/\)$/.test(m) && (m.split('(').length < m.split(')').length)))) {
      tail = m.slice(-1) + tail; m = m.slice(0, -1);
    }
    if (!m) return tail;
    var raw = m.replace(/&amp;/g, '&');
    var isMail = !/^(https?:\/\/|www\.)/i.test(raw) && raw.indexOf('@') > -1;
    var href = isMail ? 'mailto:' + raw : (/^www\./i.test(raw) ? 'https://' + raw : raw);
    return '<a href="' + escUrl(href) + '"' + (isMail ? '' : ' target="_blank" rel="noopener"') + ' class="dp-url">' + m + '</a>' + tail;
  });
}

// Join an event's time / location / organizer, skipping empty parts (avoids ' · · ').
function _evSourcesHtml(ev) {
  if (!ev.src || !ev.src.length) return '';
  var label = (ev.cat === 'festival' || ev.cat === 'memorial') ? 'Sources: ' : 'Links: ';
  return '<div class="dp-src">' + label + ev.src.map(function(s) {
    return '<a href="' + escUrl(s[1]) + '" target="_blank" rel="noopener">' + esc(s[0]) + '</a>';
  }).join(' &middot; ') + '</div>';
}

function _shortText(txt, max) {
  txt = String(txt || '').split('\n\n')[0];
  return txt.length > max ? txt.slice(0, txt.lastIndexOf(' ', max)) + '...' : txt;
}

// Supabase Storage images: request a resized copy (much smaller, long-cached); other URLs unchanged
function _imgSized(url, width) {
  if (!url || url.indexOf('/storage/v1/object/public/') === -1) return url;
  return url.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') + (url.indexOf('?') === -1 ? '?' : '&') + 'width=' + width + '&quality=72&resize=contain';   // contain keeps the proportions (default cover crops to a strip)
}

function _evImageHtml(ev) {
  if (!ev.img) return '';
  return '<figure class="dp-img"><img src="' + escUrl(_imgSized(ev.img.src, 680)) + '" alt="' + esc(ev.img.alt) + '" loading="lazy">'
    + '<figcaption><a href="' + escUrl(ev.img.page) + '" target="_blank" rel="noopener">' + esc(ev.img.credit) + '</a></figcaption></figure>';
}

function _evMeta(ev) {
  return [ev.time, ev.loc, ev.org].filter(function(x) { return x && String(x).trim(); }).map(esc).join(' &middot; ');
}

var _evListDays = 120;   // the list shows this many days ahead; "Show more" extends it
var _evListOpen = false;  // the list shows MORE_LIST_FIRST events until the visitor expands it

// Long lists (events, news) show the first few rows; the rest sit behind a "Show n more" button.
// stateVar names the global that remembers the choice across re-renders (language switch, new data).
var MORE_LIST_FIRST = 5;
function _moreListHtml(rows, id, open, moreLabel, stateVar, tail) {
  var rest = rows.slice(MORE_LIST_FIRST);
  if (!rest.length) return rows.join('') + (tail || '');
  var more = moreLabel.replace('{n}', rest.length), less = t('common.show_fewer', 'Show fewer');
  return rows.slice(0, MORE_LIST_FIRST).join('')
    + '<div id="' + id + '" class="more-rows"' + (open ? '' : ' hidden') + '>' + rest.join('') + (tail || '') + '</div>'
    + '<button type="button" class="ev-more more-toggle" aria-controls="' + id + '" aria-expanded="' + (open ? 'true' : 'false') + '"'
    + ' data-more="' + esc(more) + '" data-less="' + esc(less) + '" onclick="' + stateVar + ' = _moreToggle(this)">'
    + esc(open ? less : more) + '</button>';
}
function _showCovers(root) {
  root.querySelectorAll('img[data-src]').forEach(function (img) {
    if (img.closest('[hidden]') || img.closest('details:not([open])')) return;
    img.src = img.getAttribute('data-src');
    img.removeAttribute('data-src');
  });
}
function _moreToggle(btn) {
  var box = document.getElementById(btn.getAttribute('aria-controls'));
  var open = btn.getAttribute('aria-expanded') !== 'true';
  if (box) box.hidden = !open;
  if (box && open) _showCovers(box);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.textContent = open ? btn.getAttribute('data-less') : btn.getAttribute('data-more');
  // Collapsing a long list would leave the visitor far below it: bring its heading back into view
  if (!open) { var blk = btn.closest('.listblock'); if (blk && blk.getBoundingClientRect().top < 0) blk.scrollIntoView({ block: 'start' }); }
  return open;
}

// Series key: events from one organizer whose titles share a "Prefix:" (e.g. "Mani Webinar: ...")
function _evSeriesKey(ev) {
  var m = /^([^:]{3,40}):/.exec(ev.title || '');
  return (m && ev.cat !== 'festival' && ev.cat !== 'memorial') ? (ev.org || '') + '|' + m[1].toLowerCase() : null;
}

function _evRowHtml(ev, seriesInfo) {
  var d = new Date(ev.date + 'T12:00:00');
  var isToday = (d.toDateString() === new Date().toDateString());
  var cat = _evCatLabel(ev.cat);
  var meta = _evMeta(ev);
  var title = seriesInfo ? seriesInfo.name + ': ' + seriesInfo.count + ' sessions' : _homeTitle(ev);
  var html = '<div class="evrow reveal">';
  html += '<div class="evdate' + (isToday ? ' today' : '') + '"><div class="mo">' + localDate(ev.date, { month: 'short' }) + '</div><div class="dy">' + d.getDate() + '</div></div>';
  if (ev.img && ev.img.src) {
    // a picture that fails to load is removed, not left as an empty box (owner, 2026-11-30)
    html += '<img class="evthumb" src="' + escUrl(_imgSized(ev.img.src, 240)) + '" alt="" loading="lazy" title="' + esc(ev.img.credit || '') + '" onerror="this.remove()">';
  }
  html += '<div class="evinfo"><div class="etag">' + esc(cat) + (seriesInfo ? ' &middot; ' + esc(t('events.series', 'series')) : '') + '</div>';
  html += '<h5>' + (ev.id ? '<a href="/event/' + esc(ev.id) + '" onclick="showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;">' + esc(title) + '</a>' : esc(title)) + _evLangTag(ev) + '</h5>';
  if (seriesInfo) html += '<div class="emeta">' + esc(t('events.series_next', 'Next session')) + ': ' + esc(_homeTitle(ev).replace(/^[^:]+:\s*/, '')) + '</div>';
  if (meta) html += '<div class="emeta">' + meta + '</div>';
  if (window._evNear && !ev.online && ev._km != null) html += '<div class="emeta ev-dist">' + esc(_fmtDist(ev._km)) + '</div>';
  if (seriesInfo && seriesInfo.later.length) {
    html += '<div class="emeta">' + esc(t('events.series_later', 'Later sessions')) + ': ' + seriesInfo.later.map(function(x) { return esc(localDate(x.date, { month: 'short', day: 'numeric' })); }).join(', ') + '</div>';
  }
  return html + '</div>' + (ev.id && typeof scHeart === 'function' ? scHeart('event', ev.id) : '') + '</div>';
}

// Phones show the events as a list; the month calendar opens with this button (owner, 2026-11-30)
function toggleEvCalendar() {
  var sec = document.getElementById('sec-events'), btn = document.getElementById('cal-toggle');
  if (!sec || !btn) return;
  var open = sec.classList.toggle('cal-open');
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.textContent = open ? t('events.hide_calendar', 'Hide the calendar') : t('events.show_calendar', 'Show the calendar');
  if (open) { var c = document.getElementById('cal-full'); if (c) c.classList.add('visible'); }
}

// ── Events near me: same lookups as the directory's find-near-me ──
var EV_NEAR_KM = 300;
function _evNearSet(lat, lng, label) {
  window._evNear = { lat: lat, lng: lng, label: label };
  _evListOpen = true;
  renderEventList();
}
function _evNearClear() {
  window._evNear = null;
  var st = document.getElementById('ev-near-status'); if (st) st.textContent = '';
  var n = document.getElementById('ev-near'); if (n) n.value = '';
  renderEventList();
}
async function _evNearSearch(place) {
  place = String(place || '').trim();
  var st = document.getElementById('ev-near-status');
  if (!place) { if (st) st.textContent = t('dir.near_need', 'Type a town or postcode first.'); return; }
  if (Date.now() - _nearLastCall < 1100) return;   // OpenStreetMap asks for at most 1 lookup per second
  _nearLastCall = Date.now();
  if (st) st.textContent = t('dir.near_looking', 'Looking up {place}...').replace('{place}', place);
  try {
    var r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(place), { headers: { 'Accept-Language': (document.documentElement.lang || 'en') } });
    var j = await r.json();
    if (!j || !j.length) { if (st) st.textContent = t('dir.near_notfound', 'Could not find "{place}". Try a town name or a postcode with the country.').replace('{place}', place); return; }
    _evNearSet(parseFloat(j[0].lat), parseFloat(j[0].lon), j[0].display_name.split(',').slice(0, 2).join(','));
  } catch (e) {
    if (st) st.textContent = t('dir.near_error', 'The place lookup is not available right now. Please try again.');
  }
}
function _evNearGeo() {
  var st = document.getElementById('ev-near-status');
  if (!navigator.geolocation) { if (st) st.textContent = t('dir.geo_unsupported', 'Your browser cannot share its location. Type a town instead.'); return; }
  if (st) st.textContent = t('dir.geo_asking', 'Asking your browser for your location...');
  navigator.geolocation.getCurrentPosition(function(pos) {
    _evNearSet(pos.coords.latitude, pos.coords.longitude, t('dir.your_location', 'your location'));
  }, function() {
    if (st) st.textContent = t('dir.geo_denied', 'Location was not shared. Type a town or postcode instead.');
  }, { timeout: 10000, maximumAge: 600000 });
}

function renderEventList() {
  var container = document.getElementById('event-list');
  if (!container) return;
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var horizon = new Date(today.getTime() + _evListDays * 864e5);

  var near = window._evNear;
  var upcoming = calEvents.filter(function(e) {
    return new Date(e.date + 'T23:59:59') >= today && e.cat !== 'memorial';
  }).sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  // Near me: in-person events within EV_NEAR_KM, plus online ones, over the next year (owner, 2026-11-13)
  if (near) {
    upcoming = upcoming.filter(function(e) {
      if (e.online) return true;
      if (e.lat == null || e.lng == null) return !!e.hybrid;   // anyone can join a hybrid event online
      e._km = _distKm(near.lat, near.lng, e.lat, e.lng);
      return e._km <= EV_NEAR_KM || !!e.hybrid;
    });
    var nIn = upcoming.filter(function(e) { return !e.online; }).length;
    var st = document.getElementById('ev-near-status');
    if (st) st.innerHTML = esc(t('events.near_found', '{n} events within {dist} of {place}, plus online events.')
        .replace('{n}', nIn).replace('{dist}', _fmtDist(EV_NEAR_KM)).replace('{place}', near.label))
      + ' <button type="button" class="dir-near-clear" onclick="_evNearClear()">' + esc(t('dir.near_clear', 'Clear')) + '</button>';
  }
  var shown = near ? upcoming : upcoming.filter(function(e) { return new Date(e.date + 'T12:00:00') <= horizon; });

  // Collapse series: keep the first upcoming session, list the later dates under it
  var series = {};
  shown.forEach(function(e) { var k = _evSeriesKey(e); if (k) (series[k] = series[k] || []).push(e); });
  var rows = [], lastMonth = '';
  shown.forEach(function(ev) {
    var k = _evSeriesKey(ev), group = k && series[k].length >= 3 ? series[k] : null;
    if (group && group[0] !== ev) return;
    var html = '';
    var month = localDate(ev.date, { month: 'long', year: 'numeric' });
    if (month !== lastMonth) { html += '<h4 class="ev-month">' + esc(month) + '</h4>'; lastMonth = month; }
    var sName = group ? /^([^:]+):/.exec(ev.title)[1] : '';
    // Generic prefixes ("Study", "Zoom talk") need the organizer to make sense; series with shared artwork do not
    if (group && ev.org && !(ev.img && group.every(function(x) { return x.img && x.img.src === ev.img.src; }))) sName += ' (' + ev.org.replace(/\s*\(.*\)$/, '') + ')';
    html += _evRowHtml(ev, group ? { name: sName, count: group.length, later: group.slice(1) } : null);
    rows.push(html);
  });
  var later = !near && upcoming.length > shown.length
    ? '<button type="button" class="ev-more ev-later" onclick="_evListDays += 180; _evListOpen = true; renderEventList();">' + esc(t('events.show_later', 'Show events further ahead')) + '</button>'
    : '';
  var html = rows.length
    ? _moreListHtml(rows, 'ev-more-rows', _evListOpen, t('events.show_n_more', 'Show {n} more events'), '_evListOpen', later)
    : '<div class="empty-note">' + esc(t('events.none_yet', 'No upcoming events yet.')) + '</div>' + later;
  container.innerHTML = html;

  // Re-observe for scroll animations
  var observer = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
    });
  }, { threshold: 0.1 });
  container.querySelectorAll('.reveal').forEach(function(el) { _armReveal(el, observer); });
}

function renderSeminars() {
  var container = document.getElementById('seminars-area');
  if (!container) return;
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var items = calEvents.filter(function(e) {
    return ['workshop', 'retreat', 'study_group', 'seminar', 'training', 'study'].indexOf(e.cat) !== -1
      && new Date(e.date + 'T23:59:59') >= today && _evInPerson(e);
  }).sort(function(a, b) { return a.date < b.date ? -1 : 1; }).slice(0, 6);
  if (!items.length) {
    container.innerHTML = '<p class="sem-empty">No upcoming seminars listed yet. Know of one? Use "Submit an event" to add it.</p>';
    return;
  }
  var html = '';
  items.forEach(function(ev) {
    // Owner 2026-11-14: every seminar card has a picture (the event's own, else the seasonal fallback)
    var img = ev.img || _eventFallbackImg({ title: ev.title, event_type: ev.cat });
    var src = img && img.src ? String(img.src) : '';
    var href = ev.id ? '/event/' + ev.id : '';
    html += '<div class="seminar-card' + (src ? ' has-img' : '') + '">';
    if (src) {
      html += '<' + (href ? 'a href="' + escUrl(href) + '" tabindex="-1" aria-hidden="true"' : 'div') + ' class="sem-img' + (/#contain$/.test(src) ? ' contain' : '') + '">'
        + '<img src="' + escUrl(src.replace(/#contain$/, '')) + '" alt="" loading="lazy" width="320" height="180"></' + (href ? 'a' : 'div') + '>';
    }
    html += '<h5>' + (href ? '<a href="' + escUrl(href) + '">' + esc(_homeTitle(ev)) + '</a>' : esc(_homeTitle(ev))) + _evLangTag(ev) + '</h5>';
    html += '<div class="sem-meta">' + esc(ev.time || localDate(ev.date, { month: 'short', day: 'numeric', year: 'numeric' })) + (ev.loc ? '<br>' + esc(ev.loc) : '') + '</div>';
    html += '<span class="sem-tag ' + esc(ev.cat) + '">' + esc(_evCatLabel(ev.cat)) + '</span>';
    html += '</div>';
  });
  container.innerHTML = html;
}

// ── MINI CALENDAR (Sidebar) ──
function renderMiniCal() {
  var container = document.getElementById('sidebar-mini-cal');
  if (!container) return;

  var first = new Date(mcYear, mcMonth, 1);
  var startDay = first.getDay();
  var daysInMonth = new Date(mcYear, mcMonth + 1, 0).getDate();
  var today = new Date();

  var eventDates = {};
  calEvents.forEach(function(e) { eventDates[e.date] = true; });

  var html = '<div class="mc-head">';
  html += '<button onclick="mcNav(-1)" aria-label="Previous month">&lsaquo;</button>';
  html += '<span>' + MONTHS[mcMonth].substring(0, 3) + ' ' + mcYear + '</span>';
  html += '<button onclick="mcNav(1)" aria-label="Next month">&rsaquo;</button>';
  html += '</div><div class="mc-grid">';

  ['S','M','T','W','T','F','S'].forEach(function(l) {
    html += '<div class="mc-lbl">' + l + '</div>';
  });

  for (var i = 0; i < startDay; i++) {
    html += '<div class="mc-d other"></div>';
  }

  for (var d = 1; d <= daysInMonth; d++) {
    var dateStr = mcYear + '-' + String(mcMonth + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    var isToday = (d === today.getDate() && mcMonth === today.getMonth() && mcYear === today.getFullYear());
    var hasEvent = eventDates[dateStr];
    var cls = 'mc-d';
    if (isToday) cls += ' today';
    if (hasEvent) cls += ' has-event';
    html += '<div class="' + cls + '"' + (hasEvent ? ' role="button" tabindex="0" aria-label="' + esc(localDate(dateStr, {month:'long', day:'numeric'})) + ' events"' : '') + (isToday ? ' aria-current="date"' : '') + ' onclick="showDayEvents(\'' + dateStr + '\')">' + d + '</div>';
  }

  html += '</div>';
  container.innerHTML = html;
}

function mcNav(dir) {
  mcMonth += dir;
  if (mcMonth > 11) { mcMonth = 0; mcYear++; }
  if (mcMonth < 0) { mcMonth = 11; mcYear--; }
  renderMiniCal();
}

// Home page "Upcoming Events" card: previously three hard-coded spring 2026 events, all
// auto-hidden once past, which left an empty box. Render from the live calendar instead.
// In-person events only (owner, 2026-11-06): no online events, no join link, and no Zoom in the text, since
// some Zoom talks are listed with a city and some events offer Zoom alongside the room.
function _evInPerson(e) {
  return !e.online && !(e.src || []).some(function(s) { return /^Join/.test(s[0]); })
    && !/\bzoom\b|\bwebinar\b/i.test([e.title, e.loc, e.desc].join(' '));
}
// Home: the next monthly online gathering of The Christian Community in North America, as a card with
// its picture and a Join button, above the highlighted social post (owner, 2026-10-29).
var HOME_CC = /christian community in north america/i;
function renderHomeCC() {
  var block = document.getElementById('home-cc-block');
  var box = document.getElementById('home-cc');
  if (!block || !box) return;
  var today = _localDay(new Date());
  var ev = calEvents.filter(function(e) { return e.id && e.date >= today && (HOME_CC.test(e.org || '') || HOME_CC.test(e.title || '')) && /gathering|wider circle/i.test(e.title || ''); })   // 'The Wider Circle' series (owner, 2026-12-16)
    .sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })[0];
  block.hidden = !ev;
  if (!ev) { box.innerHTML = ''; return; }
  // Compact row like the featured-event banner: small picture, date, title, time. The event page has the Zoom details.
  var href = '/event/' + esc(ev.id), go = ' onclick="showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;"';
  var img = ev.img && ev.img.src && /^https:\/\//.test(ev.img.src)
    ? '<a href="' + href + '"' + go + ' tabindex="-1" aria-hidden="true"><img class="feat-ev-img" src="' + escUrl(_imgSized(ev.img.src, 200)) + '" alt="" width="96" height="72" loading="lazy" decoding="async"></a>' : '';
  box.innerHTML = '<div class="feat-ev cc-home">' + img + '<div class="feat-ev-body"><div class="etag">' + esc(t('home.cc_tag', 'Online gathering')) + ' &middot; '
    + esc(localDate(ev.date, { month: 'short', day: 'numeric' })) + '</div><h5 aria-level="3"><a href="' + href + '"' + go + '>' + esc(ev.title) + '</a></h5>'
    + (ev.time ? '<div class="emeta">' + esc(ev.time) + '</div>' : '') + '</div></div>';
}

function renderHomeUpcoming() {
  renderHomeCC();
  var box = document.getElementById('home-upcoming');
  if (!box) return;
  // Until real events arrive, keep the banner the deploy wrote into the page (festival dates alone
  // would replace it, and the redraw shows up as a late paint on phones).
  if (!_dbEventsShown && box.querySelector('.feat-ev')) return;
  var today = _localDay(new Date());
  var byDate = function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; };
  var live = calEvents.filter(function(e) { return e.cat !== 'memorial' && (e.end || e.date) >= today; }).sort(byDate);
  if (!live.length) {
    box.innerHTML = '<div class="empty-note">' + esc(t('events.none_yet', 'No upcoming events yet.')) + ' <a href="#" onclick="showSec(\'events\');showEventForm();return false;">' + esc(t('events.submit_one', 'Submit one')) + '</a></div>';
    return;
  }
  var slides = _featSlides(live);
  var feat = slides[0];
  var rest = live.filter(function(e) { return slides.indexOf(e) === -1; });
  // Under the featured slider only "Happening now" (the "Coming up" list was removed, owner 2026-10-18;
  // the full list is one tap away on Events & News). Events under way now lead the merged "Near you" list.
  var gridHtml = '';
  box._nowPool = rest;
  // The deploy writes the featured banner into the page so it shows with the first paint. Keep that
  // node (same event, English) rather than redrawing it, which phones would count as a late paint.
  var kept = feat && (typeof SC_I18N === 'undefined' || SC_I18N.getLang() === 'en') ? box.querySelector('.feat-ev[data-id="' + feat.id + '"]') : null;
  if (kept && kept.querySelector('h5 a').textContent !== _homeTitle(feat)) kept = null;   // switched language: redraw
  // A slider that is already running gets rebuilt; the deploy's empty frame (no controls yet) is kept
  if (kept && kept.closest('.feat-slider') && kept.closest('.feat-slider').querySelector('.feat-ctrl')) kept = null;
  gridHtml += '<div id="home-near" class="home-near"></div>';
  if (kept) {
    var keptRoot = kept.closest('.feat-slider') || kept;
    Array.prototype.slice.call(box.children).forEach(function(c) { if (c !== keptRoot) c.remove(); });
    keptRoot.insertAdjacentHTML('afterend', gridHtml);
  } else {
    box.innerHTML = (feat ? _featBannerHtml(feat) : '') + gridHtml;
  }
  if (slides.length > 1) _mountFeatSlider(box.querySelector('.feat-ev'), slides);
  renderHomeNear(slides);
}

// Happening now: started before today and not yet over (multi-day conferences, tours), only in the
// visitor's region plus online ones, latest start first (owner, 2026-11-05: a visitor in North America
// should not see a conference in Dornach). Region unknown: everything, as before. They lead the one
// merged "Near you" list (owner, 2026-11-05), tagged "Happening now".
var NOW_MAX = 3;
var NOW_REGIONS = {
  north_america: ['USA', 'Canada', 'Mexico'],
  latin_america: ['Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru', 'Uruguay', 'Ecuador', 'Bolivia', 'Paraguay', 'Venezuela', 'Costa Rica', 'Guatemala', 'Dominican Republic'],
  europe: ['UK', 'Ireland', 'Germany', 'Switzerland', 'Austria', 'France', 'Netherlands', 'Belgium', 'Luxembourg', 'Norway', 'Sweden', 'Denmark', 'Finland', 'Iceland',
    'Italy', 'Spain', 'Portugal', 'Czech Republic', 'Slovakia', 'Hungary', 'Romania', 'Poland', 'Estonia', 'Latvia', 'Lithuania', 'Slovenia', 'Croatia', 'Serbia',
    'Bulgaria', 'Greece', 'Ukraine', 'Russia', 'Georgia', 'Liechtenstein'],
  africa: ['South Africa', 'Kenya', 'Tanzania', 'Botswana', 'Egypt', 'Namibia', 'Uganda', 'Ghana', 'Nigeria'],
  asia: ['India', 'Japan', 'China', 'South Korea', 'Taiwan', 'Thailand', 'Philippines', 'Vietnam', 'Israel', 'Malaysia', 'Indonesia', 'Turkey', 'Nepal', 'Singapore'],
  oceania: ['Australia', 'New Zealand']
};
var NOW_REGION_LABEL = { north_america: 'North America', latin_america: 'Latin America', europe: 'Europe', africa: 'Africa', asia: 'Asia', oceania: 'Australia and New Zealand' };
function _regionOfCountry(c) {
  var k = _nearCountry(c);
  for (var r in NOW_REGIONS) if (NOW_REGIONS[r].indexOf(k) !== -1) return r;
  return '';
}
function _visitorRegion() {
  var place = _nearPlace();
  if (place && place !== 'online') { var r = _regionOfCountry(place); if (r) return r; }
  var tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  if (/^America\/(Sao_Paulo|Argentina|Santiago|Bogota|Lima|Montevideo|Caracas|La_Paz|Asuncion|Guayaquil|Costa_Rica|Guatemala|Santo_Domingo|Belem|Fortaleza|Recife|Manaus|Bahia)/.test(tz)) return 'latin_america';
  if (/^(America\/|Pacific\/Honolulu)/.test(tz)) return 'north_america';
  if (/^Europe\//.test(tz) || tz === 'Atlantic/Reykjavik') return 'europe';
  if (/^Africa\//.test(tz)) return 'africa';
  if (/^Asia\//.test(tz)) return 'asia';
  if (/^(Australia\/|Pacific\/Auckland)/.test(tz)) return 'oceania';
  return '';
}
// Events already under way in the visitor's region (plus online ones), latest start first
function _homeNowRows() {
  var up = document.getElementById('home-upcoming');
  var today = _localDay(new Date()), region = _visitorRegion();
  return (up && up._nowPool || []).filter(function(e) {
    return e.date < today && (!region || e.online || _regionOfCountry(e.country) === region);
  }).sort(function(a, b) { return a.date > b.date ? -1 : a.date < b.date ? 1 : 0; }).slice(0, NOW_MAX);
}

// ── Home: events near you (owner plan, Phase C, 2026-11-02) ──
// The country comes from the browser's time zone (no location prompt); the visitor can change it,
// and the choice is kept in this browser. With nothing coming up there, online events are shown.
var NEAR_MAX = 3;
var NEAR_TZ = { 'Europe/London': 'UK', 'Europe/Belfast': 'UK', 'Europe/Zurich': 'Switzerland', 'Europe/Berlin': 'Germany',
  'Europe/Vienna': 'Austria', 'Europe/Amsterdam': 'Netherlands', 'Europe/Paris': 'France', 'Europe/Stockholm': 'Sweden',
  'Europe/Oslo': 'Norway', 'Europe/Copenhagen': 'Denmark', 'Europe/Helsinki': 'Finland', 'Europe/Dublin': 'Ireland',
  'Europe/Madrid': 'Spain', 'Europe/Rome': 'Italy', 'Europe/Prague': 'Czech Republic', 'Europe/Kiev': 'Ukraine',
  'Europe/Kyiv': 'Ukraine', 'Europe/Moscow': 'Russia', 'Asia/Kolkata': 'India', 'Asia/Calcutta': 'India',
  'Asia/Tokyo': 'Japan', 'Asia/Shanghai': 'China', 'Asia/Taipei': 'Taiwan', 'Africa/Johannesburg': 'South Africa',
  'Pacific/Auckland': 'New Zealand', 'America/Sao_Paulo': 'Brazil', 'America/Mexico_City': 'Mexico',
  'America/Argentina/Buenos_Aires': 'Argentina', 'America/Toronto': 'Canada', 'America/Vancouver': 'Canada',
  'America/Edmonton': 'Canada', 'America/Winnipeg': 'Canada', 'America/Halifax': 'Canada', 'America/Montreal': 'Canada' };
// Spellings the events table uses for the same country
var NEAR_ALIAS = { 'usa': 'USA', 'us': 'USA', 'united states': 'USA', 'united states of america': 'USA',
  'uk': 'UK', 'united kingdom': 'UK', 'england': 'UK', 'scotland': 'UK', 'wales': 'UK' };

function _nearCountry(c) { var k = String(c || '').trim(); return NEAR_ALIAS[k.toLowerCase()] || k; }

function _nearGuess() {
  var tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  if (NEAR_TZ[tz]) return NEAR_TZ[tz];
  if (/^Australia\//.test(tz)) return 'Australia';
  if (/^America\/(New_York|Chicago|Denver|Phoenix|Los_Angeles|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota)/.test(tz) || /^Pacific\/Honolulu/.test(tz)) return 'USA';
  return '';
}

function _nearPlace() {
  try { var v = localStorage.getItem('sc_near'); if (v !== null) return v; } catch (e) {}
  return _nearGuess();
}

function renderHomeNear(slides) {
  var box = document.getElementById('home-near');
  if (!box) return;
  if (slides) box._slides = slides;
  var skip = box._slides || [];
  var today = _localDay(new Date());
  var live = calEvents.filter(function (e) { return e.id && e.cat !== 'memorial' && (e.end || e.date) >= today; })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  var place = _nearPlace();
  var pick = function (test) {
    var all = live.filter(test);
    var fresh = all.filter(function (e) { return skip.indexOf(e) === -1; });
    return (fresh.length ? fresh : all).slice(0, NEAR_MAX);
  };
  var nowRows = _homeNowRows();
  var notNow = function (e) { return nowRows.indexOf(e) === -1 && e.date >= today; };
  var rows = place && place !== 'online' ? pick(function (e) { return notNow(e) && !e.online && _nearCountry(e.country) === place; }) : [];
  var online = !rows.length;
  if (online) rows = pick(function (e) { return notNow(e) && (e.online || e.hybrid); });
  if (!rows.length && !nowRows.length) { box.innerHTML = ''; return; }
  var label = online
    ? (place && place !== 'online' ? t('home.near_online_instead', 'Nothing coming up in {place} yet. Online events').replace('{place}', place) : t('home.near_online', 'Online events'))
    : t('home.near_heading', 'Near you: {place}').replace('{place}', place);
  box.innerHTML = '<h4 class="home-ev-sub" aria-level="3">' + esc(label)
    + ' <button type="button" class="near-change" aria-expanded="false" onclick="toggleNearPicker(this)">' + esc(t('home.near_change', 'change')) + '</button></h4>'
    + '<div class="home-ev-rows">' + nowRows.map(function (e) { return _homeEvRow(e, true); }).concat(rows.map(function (e) { return _homeEvRow(e); })).slice(0, NEAR_MAX).join('') + '</div>';   // one row of three (owner, 2026-11-06)
}

function toggleNearPicker(btn) {
  var head = btn.parentNode, old = head.parentNode.querySelector('.near-picker');
  if (old) { old.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
  var today = _localDay(new Date()), counts = {};
  calEvents.forEach(function (e) { if (e.id && !e.online && e.country && (e.end || e.date) >= today) { var c = _nearCountry(e.country); counts[c] = (counts[c] || 0) + 1; } });
  var cur = _nearPlace();
  var opts = Object.keys(counts).sort().map(function (c) { return '<option value="' + esc(c) + '"' + (c === cur ? ' selected' : '') + '>' + esc(c) + ' (' + counts[c] + ')</option>'; }).join('');
  head.insertAdjacentHTML('afterend', '<div class="near-picker"><label for="near-select">' + esc(t('home.near_pick', 'Show events in')) + '</label> '
    + '<select id="near-select" onchange="setNearPlace(this.value)"><option value="online"' + (cur === 'online' ? ' selected' : '') + '>' + esc(t('home.near_online', 'Online events')) + '</option>' + opts + '</select></div>');
  btn.setAttribute('aria-expanded', 'true');
  document.getElementById('near-select').focus();
}

function setNearPlace(v) {
  try { localStorage.setItem('sc_near', v); } catch (e) {}
  renderHomeNear();
}

// ── Featured events slider ──
// The next upcoming events in date order, starting today, up to FEAT_MAX (owner, 2026-10-24).
// Events that began earlier and are still running stay in "Happening now" under the slider.
// The first slide is the banner already on the page (no repaint); the rest are added beside it.
// Moves every FEAT_INTERVAL_MS; stops on hover, keyboard focus, the pause button, or when the
// visitor prefers reduced motion. Swipe works on touch screens.
var FEAT_MAX = 10;
var FEAT_INTERVAL_MS = 9000;   // slower (owner, 2026-11-22; was 6500)
// Two events side by side on wider screens, one on phones (owner, 2026-11-22). Each move shifts one event.
var FEAT_TWO_UP = '(min-width: 900px)';
function _featPer() { return window.matchMedia && window.matchMedia(FEAT_TWO_UP).matches ? 2 : 1; }

function _featSlides(live) {
  var today = _localDay(new Date());
  return live.filter(function(e) { return e.id && e.date >= today; }).slice(0, FEAT_MAX);
}

function _mountFeatSlider(first, slides) {
  if (!first) return;
  var slider = first.closest('.feat-slider');
  if (slider && slider.querySelector('.feat-ctrl')) return;   // already running
  var n = slides.length;
  var label = function(i) { return (i + 1) + ' / ' + n; };
  var view, track;
  if (slider) {
    // Frame written by the deploy: the first slide is already in place, so it is not moved or repainted
    view = slider.querySelector('.feat-view');
    track = slider.querySelector('.feat-track');
  } else {
    slider = document.createElement('div');
    slider.className = 'feat-slider';
    slider.setAttribute('role', 'region');
    slider.setAttribute('aria-roledescription', 'carousel');
    first.parentNode.insertBefore(slider, first);
    view = document.createElement('div');
    view.className = 'feat-view';
    track = document.createElement('div');
    track.className = 'feat-track';
    view.appendChild(track);
    slider.appendChild(view);
    track.appendChild(first);
  }
  slider.setAttribute('aria-label', t('home.featured_events', 'Featured events'));
  slider.classList.toggle('many', n > 6);   // phones show "3 / 10" instead of 10 dots
  track.insertAdjacentHTML('beforeend', slides.slice(1).map(_featBannerHtml).join(''));
  Array.prototype.forEach.call(track.children, function(el, i) {
    el.setAttribute('role', 'group');
    el.setAttribute('aria-roledescription', 'slide');
    el.setAttribute('aria-label', label(i));
  });
  var dots = slides.map(function(ev, i) {
    return '<button type="button" class="feat-dot" aria-label="' + esc(label(i) + ': ' + _homeTitle(ev)) + '" onclick="featDot(' + i + ')"></button>';
  }).join('');
  slider.insertAdjacentHTML('beforeend', '<div class="feat-ctrl">'
    + '<button type="button" class="feat-arrow" aria-label="' + esc(t('common.previous', 'Previous')) + '" onclick="featGo(_featNext(-1), true)">&#8249;</button>'
    + '<div class="feat-dots">' + dots + '</div><span class="feat-count" aria-hidden="true"></span>'
    + '<button type="button" class="feat-arrow" aria-label="' + esc(t('common.next', 'Next')) + '" onclick="featGo(_featNext(1), true)">&#8250;</button>'
    + '<button type="button" class="feat-pause" aria-pressed="false" onclick="featTogglePause()">' + esc(t('common.pause', 'Pause')) + '</button>'
    + '</div>');
  _featIdx = 0;
  _featPaused = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  _featSyncPause();
  featGo(0, false);
  slider.addEventListener('mouseenter', function() { _featHold = true; });
  slider.addEventListener('mouseleave', function() { _featHold = false; });
  slider.addEventListener('focusin', function() { _featHold = true; });
  slider.addEventListener('focusout', function() { _featHold = false; });
  var x0 = null;
  view.addEventListener('touchstart', function(e) { x0 = e.touches[0].clientX; }, { passive: true });
  view.addEventListener('touchend', function(e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 40) featGo(_featNext(dx < 0 ? 1 : -1), true);
  }, { passive: true });
  if (window.matchMedia) {
    var mq = window.matchMedia(FEAT_TWO_UP);
    var refit = function() { featGo(_featIdx, false); };
    if (mq.addEventListener) mq.addEventListener('change', refit); else if (mq.addListener) mq.addListener(refit);
  }
  _homeTick('events', function() {
    if (!_featPaused && !_featHold && document.body.contains(slider)) featGo(_featNext(1), false);
  });
}

// One clock for the home page's events, news and jobs boxes, so all three change together (owner, 2026-11-23)
var _homeTickers = {}, _homeClock = null;
function _homeTick(key, fn) {
  _homeTickers[key] = fn;
  if (_homeClock) return;
  _homeClock = setInterval(function () {
    if (document.hidden) return;
    Object.keys(_homeTickers).forEach(function (k) { _homeTickers[k](); });
  }, FEAT_INTERVAL_MS);
}

// Show a slide by fading the box out, moving it while hidden, then fading back in
function _fadeTrack(track, transform) {
  if (track.style.transform === transform) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!track.style.transform || reduce) { track.style.transform = transform; return; }
  clearTimeout(track._fadeT);
  track.classList.add('fading');
  track._fadeT = setTimeout(function () { track.style.transform = transform; track.classList.remove('fading'); }, 450);
}

// Next or previous page: two-up screens move two events at a time, ending on the last two
function _pageNext(idx, n, per, dir) {
  var last = Math.max(0, n - per);
  if (dir > 0) return idx >= last ? 0 : Math.min(idx + per, last);
  return idx <= 0 ? last : Math.max(idx - per, 0);
}
function _featNext(dir) {
  var slider = document.querySelector('.feat-slider:not(.news-slider)');
  if (!slider) return 0;
  var n = slider.querySelectorAll('.feat-track > .feat-ev').length;
  return _pageNext(_featIdx, n, Math.min(_featPer(), n), dir);
}

var _featIdx = 0, _featPaused = false, _featHold = false;

function featGo(i, byUser) {
  var slider = document.querySelector('.feat-slider:not(.news-slider)');
  if (!slider) return;
  var slides = slider.querySelectorAll('.feat-track > .feat-ev');
  var n = slides.length;
  var per = Math.min(_featPer(), n);
  var stops = Math.max(1, n - per + 1);   // two-up: the last stop shows the last two events
  _featIdx = ((i % stops) + stops) % stops;
  _fadeTrack(slider.querySelector('.feat-track'), 'translateX(' + (-100 / per * _featIdx) + '%)');
  Array.prototype.forEach.call(slides, function(el, k) {
    var on = k >= _featIdx && k < _featIdx + per;
    el.setAttribute('aria-hidden', on ? 'false' : 'true');
    Array.prototype.forEach.call(el.querySelectorAll('a, button'), function(a) { a.tabIndex = on ? 0 : -1; });
  });
  Array.prototype.forEach.call(slider.querySelectorAll('.feat-dot'), function(d, k) {
    d.setAttribute('aria-current', k >= _featIdx && k < _featIdx + per ? 'true' : 'false');
  });
  var count = slider.querySelector('.feat-count');
  if (count) count.textContent = (per > 1 ? (_featIdx + 1) + '-' + (_featIdx + per) : (_featIdx + 1)) + ' / ' + n;
  if (byUser) { _featPaused = true; _featSyncPause(); }
}

// A dot opens that event; on two-up screens the last dot shows the last two events
function featDot(i) {
  var n = document.querySelectorAll('.feat-slider:not(.news-slider) .feat-track > .feat-ev').length;
  featGo(Math.min(i, Math.max(0, n - Math.min(_featPer(), n))), true);
}

function featTogglePause() {
  _featPaused = !_featPaused;
  _featSyncPause();
}

function _featSyncPause() {
  var b = document.querySelector('.feat-slider:not(.news-slider) .feat-pause');
  if (!b) return;
  b.setAttribute('aria-pressed', _featPaused ? 'true' : 'false');
  b.textContent = _featPaused ? t('common.play', 'Play') : t('common.pause', 'Pause');
}

// Tag over each event: featured ones keep "Featured event"; the rest say Today or Coming up
function _featTag(ev) {
  if (ev.featured) return t('home.featured_event', 'Featured event');
  return ev.date === _localDay(new Date()) ? t('home.today', 'Today') : t('home.coming_up', 'Coming up');
}

// No "Join on Zoom" button on the home page; Read more opens the event page with the join link (owner, 2026-11-05).
// Home slider and Near you: an English reader sees an English version of an event written in another
// language (owner, 2026-11-09). The event's own page keeps the original.
function _homeEnglish() { return typeof SC_I18N === 'undefined' || SC_I18N.getLang() === 'en'; }
function _homeTitle(ev) { return ev.titleEn && _homeEnglish() ? ev.titleEn : ev.title; }
function _homeDesc(ev) { return ev.descEn && _homeEnglish() ? ev.descEn : ev.desc; }

// The whole calendar does the same, and every event written in another language says which one (owner,
// 2026-11-19), e.g. "In German". The tag shows in every site language; the English text only in English.
function _langName(code) {
  var ui = typeof SC_I18N !== 'undefined' ? SC_I18N.getLang() : 'en';
  try { return new Intl.DisplayNames([ui], { type: 'language' }).of(code) || code; } catch (e) { return String(code).toUpperCase(); }
}
function _evForeign(ev) { return !!(ev.lang && ev.lang !== 'en'); }
function _evLangText(ev) { return t('events.lang_tag', 'In {lang}').replace('{lang}', _langName(ev.lang)); }
function _evLangTag(ev) {
  if (!_evForeign(ev)) return '';
  var orig = ev.titleEn && _homeEnglish() ? ' title="' + esc(t('events.lang_original', 'Original title') + ': ' + ev.title) + '"' : '';
  return ' <span class="ev-lang"' + orig + '>' + esc(_evLangText(ev)) + '</span>';
}
// The same for event rows read straight from the database (title_en, lang)
function _dbEvTitle(e) { return e.title_en && _homeEnglish() ? e.title_en : e.title; }
function _dbEvLangTag(e) { return _evLangTag({ lang: e.lang, title: e.title, titleEn: e.title_en }); }

// Home slider: name, date and time, and whether it is in person (with the place) or online. No description,
// so every slide is the same short height and the slider has no empty space under the shorter ones (owner, 2026-11-13).
function _featWhere(ev) {
  if (ev.online) return '<span class="feat-ev-mode online">' + esc(t('event_detail.online', 'Online')) + '</span>';
  var loc = ev.hybrid ? String(ev.loc || '').replace(/ \+ [^+]*$/, '') : ev.loc;
  return '<span class="feat-ev-mode">' + esc(_eventModeLabel(ev.hybrid ? 'both' : 'place')) + '</span>' + (loc ? ' &middot; ' + esc(loc) : '');
}
function _featBannerHtml(feat) {
  return '<div class="feat-ev" data-id="' + esc(feat.id) + '">'
    + (feat.img && feat.img.src ? '<img class="feat-ev-img" src="' + escUrl(_imgSized(feat.img.src, 200)) + '" alt="" width="96" height="116">' : '')
    + '<div class="feat-ev-body"><div class="etag">' + esc(_featTag(feat)) + '</div>'
    + '<h5 aria-level="3"><a href="/event/' + esc(feat.id) + '" onclick="showDetail(\'event\',\'' + escJs(feat.id) + '\');return false;">' + esc(_homeTitle(feat)) + '</a></h5>'
    + '<div class="emeta">' + esc(localDate(feat.date, { weekday: 'short', month: 'short', day: 'numeric' })) + (feat.time ? ' &middot; ' + esc(feat.time) : '') + '</div>'
    + '<div class="feat-ev-where">' + _featWhere(feat) + '</div>'
    + '<a class="feat-ev-more" href="/event/' + esc(feat.id) + '" onclick="showDetail(\'event\',\'' + escJs(feat.id) + '\');return false;">' + esc(t('home.read_more', 'Read more')) + ' &rarr;</a>'
    + (typeof scHeart === 'function' ? scHeart('event', feat.id) : '')
    + '</div></div>';
}

function _homeEvRow(ev, isNow) {
  var d = new Date(ev.date + 'T12:00:00');
  var cat = _evCatLabel(ev.cat);
  var titleHtml = ev.id
    ? '<a href="/event/' + esc(ev.id) + '" onclick="showDetail(\'event\',\'' + escJs(ev.id) + '\');return false;">' + esc(_homeTitle(ev)) + '</a>'
    : '<a href="/events" onclick="showSec(\'events\');return false;">' + esc(_homeTitle(ev)) + '</a>';
  var meta = _evMeta(ev);
  return '<div class="evrow">'
    + '<div class="evdate"><div class="mo">' + esc(localDate(ev.date, { month: 'short' })) + '</div><div class="dy">' + d.getDate() + '</div></div>'
    + '<div class="evinfo"><div class="etag">' + (isNow ? '<span class="live-dot" aria-hidden="true"></span>' + esc(t('home.happening_now', 'Happening now')) : esc(cat)) + '</div><h5 aria-level="3">' + titleHtml + _evLangTag(ev) + '</h5>'
    + (meta ? '<div class="emeta">' + meta + '</div>' : '') + '</div>'
    + (ev.id && typeof scHeart === 'function' ? scHeart('event', ev.id) : '') + '</div>';
}

// ── HEADER CALENDAR WIDGET ──
function updateHeaderCalendar() {
  var now = new Date();
  var dayEl = document.getElementById('cw-day');
  var dateEl = document.getElementById('cw-date-str');
  var upEl = document.getElementById('cw-upcoming');
  if (!dayEl) return;

  dayEl.textContent = localDate(now, { weekday: 'long' });
  dateEl.textContent = localDate(now, { month: 'long', day: 'numeric', year: 'numeric' });

  // Local date (toISOString() is UTC and flips to tomorrow in the evening in the Americas).
  var todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  // Count real events only (birthday/anniversary markers are calendar decorations, not events).
  // Count real events only: festivals and memorial dates are calendar decorations, shown separately
  var futureCount = calEvents.filter(function(e) { return e.date >= todayStr && e.cat !== 'memorial' && e.cat !== 'festival'; }).length;
  upEl.textContent = t('header.upcoming_events').replace('{count}', futureCount);
  var evLabel = document.getElementById('events-seclabel');
  if (evLabel && !document.getElementById('sb-events-list')) {
    evLabel.innerHTML = esc(t('events.section_label', 'Events & Calendar')) + ' &nbsp;&middot;&nbsp; ' + esc(t('events.upcoming_count', '{count} upcoming').replace('{count}', futureCount));
  }
}

// ── EVENT FORM ──
// "Submit an event" opens the organizer page /events/new (events_organizer.js), 2026-11-01.
function showEventForm() {
  if (typeof orgGo === 'function') orgGo('/events/new'); else showSec('event-new');
}

// Google Calendar sync (placeholder)
function syncGoogleCalendar() {
  console.log('Google Calendar sync: connect via Settings to enable.');
}

// Is a page section currently shown? Hidden sections render when showSec() opens them.
function _secVisible(id) {
  var el = document.getElementById('sec-' + id);
  return !!(el && el.classList.contains('active'));
}

// ── CALENDAR OF THE SOUL (GA 40) ──
// Steiner's 52 weekly verses start at Easter. As on rsarchive.org, the days from one Easter to the
// next are split into 52 equal periods, one per verse; each verse mirrors verse (53 - n).
// The verses themselves open on rsarchive.org (German original plus several English translations).
function cotsWeek(date) {
  var d = date ? new Date(date) : new Date();
  d.setHours(12, 0, 0, 0);
  var start = _computeEaster(d.getFullYear());
  if (d < start) start = _computeEaster(d.getFullYear() - 1);
  var end = _computeEaster(start.getFullYear() + 1);
  var period = (end - start) / 52;
  var week = Math.min(52, Math.floor((d - start) / period) + 1);
  var from = new Date(start.getTime() + (week - 1) * period);
  var to = new Date(start.getTime() + week * period - 864e5);
  return { week: week, mirror: 53 - week, southern: ((week + 25) % 52) + 1, from: from, to: to };
}

function renderCotsWidget() {
  var el = document.getElementById('cots-widget');
  if (!el) return;
  var w = cotsWeek();
  var fmt = { month: 'short', day: 'numeric' };
  var url = function (n) { return 'https://rsarchive.org/COTS/index.php?northern_week=' + n + '&hemisphere=northern#hemisphere'; };
  el.innerHTML = '<div class="cots-week"><span class="cots-num">' + w.week + '</span><div><b>' + esc(t('cots.week', 'Week')) + ' ' + w.week + '</b>'
    + '<span>' + esc(localDate(w.from, fmt)) + ' - ' + esc(localDate(w.to, fmt)) + '</span></div></div>'
    + '<a class="cots-read" href="' + escUrl(url(w.week)) + '" target="_blank" rel="noopener">' + esc(t('cots.read', "Read this week's verse")) + ' &rarr;</a>'
    + '<div class="cots-meta">' + esc(t('cots.mirror', 'Mirror verse')) + ': <a href="' + escUrl(url(w.mirror)) + '" target="_blank" rel="noopener">' + esc(t('cots.week', 'Week')) + ' ' + w.mirror + '</a>'
    + ' &middot; ' + esc(t('cots.southern', 'Southern Hemisphere')) + ': ' + esc(t('cots.week', 'Week')) + ' ' + w.southern + '</div>'
    + '<div class="cots-note">' + esc(t('cots.note', 'German original and English translations at the Rudolf Steiner Archive.')) + '</div>';
}

document.addEventListener('DOMContentLoaded', renderCotsWidget);

// ── FOR THE DAYS OF THE WEEK (Rudolf Steiner, GA 245) ──
// Eight soul exercises: one for each weekday (starting on Saturday) plus a daily five-minute review.
// English text from the owner's translation of the German original at anthroposophie.net.
var DAY_EXERCISES = [
  { day: 0, name: 'Right judgment', theme: 'Resolutions', text: ['Make resolutions, even regarding the most trivial matters, only after full and well-founded deliberation. All thoughtless action and meaningless activity should be kept away from the soul. One should always have well-considered reasons for everything, and strictly refrain from doing anything for which there is no significant reason.', 'If one is convinced of the correctness of a decision one has made, one should hold fast to it with inner steadfastness. This judgment is not made dependent on likes and dislikes.'] },
  { day: 1, name: 'The right word', theme: 'Speaking', text: ['Only that which has sense and meaning should pass the lips of one who strives for higher development. All talking for the sake of talking, merely to pass the time, is harmful in this sense.', 'The ordinary kind of conversation, where a jumble of things is said, should be avoided; yet one must not cut oneself off from other people. It is precisely in such interaction that speech should gradually evolve toward significance. Answer everyone who speaks to you, thoughtfully and with consideration for every aspect. Never speak without a reason, and be ready to remain silent. Use neither too many nor too few words. First listen calmly, then process what has been heard.'] },
  { day: 2, name: 'The right deed', theme: 'External actions', text: ['External actions should not be a source of disturbance to our fellow human beings. Whenever one is prompted by one\'s inner self (conscience) to act, carefully consider how best to respond for the good of the whole, for the lasting happiness of others, and for the sake of the eternal.', 'When acting on one\'s own initiative, thoroughly consider the consequences of one\'s actions beforehand.'] },
  { day: 3, name: 'The right standpoint', theme: 'The ordering of life', text: ['Live in harmony with nature and the spirit; do not lose oneself in the trivialities of outward life. Avoid anything that brings restlessness and haste into one\'s life.', 'Do nothing in haste, yet do not be sluggish. See life as a means for work and for higher development, and act accordingly.'] },
  { day: 4, name: 'Making the exercises a habit', theme: 'Human striving', text: ['Take care not to do anything beyond one\'s strength, yet also not to neglect anything that lies within it.', 'Look beyond the everyday and the immediate moment to set goals (ideals) connected with a human being\'s highest duties: for instance, wishing to develop oneself in the spirit of these exercises so as to be better able to help and advise others later on, even if not in the immediate future.'] },
  { day: 5, name: 'Right memory', theme: 'Learning from life', text: ['Strive to learn as much as possible from life. Nothing passes us by without offering an opportunity to gather experiences useful for life. If one has done something incorrectly or imperfectly, this becomes an occasion to do something similar correctly later on.', 'When watching others act, observe them with a similar goal in mind (though not with unloving eyes), and do nothing without looking back on experiences that can aid one\'s decisions and actions. One can learn a great deal from every person, even from children, if one pays attention.'] },
  { day: 6, name: 'Right opinion', theme: 'Thoughts', text: ['Pay attention to one\'s mental images (thoughts). Think only significant thoughts. Gradually learn to distinguish, within one\'s thoughts, the essential from the inessential, the eternal from the transient, and truth from mere opinion.', 'When listening to what others say, try to become completely still within and refrain from all assent, and especially from all disparaging judgment (criticism or rejection), even in one\'s thoughts and feelings.'] }
];
var DAY_EXERCISE_DAILY = { name: 'Right contemplation', theme: 'Every day, about five minutes', text: ['Take a look inside yourself, if only for five minutes at the same time every day. Immerse yourself in yourself, carefully consult with yourself, examine and form your principles of life, go through your knowledge (or its opposite) in your mind, consider your duties, and reflect on the content and true purpose of life.', 'Be seriously dissatisfied with your own mistakes and imperfections; in a word, strive to find out what is essential and lasting, and seriously set yourself corresponding goals, for example virtues to be acquired. Do not think you have done something well, but always strive further, following the highest role models.'] };
var DAY_EXERCISE_SRC = 'https://www.anthroposophie.net/steiner/bib_steiner_fuer_die_tage_der_woche.htm';

function _dayName(dow) {
  // 2023-01-01 was a Sunday: format a date with the right weekday in the visitor's language
  return localDate(new Date(2023, 0, 1 + dow), { weekday: 'long' });
}

function renderDayExercise() {
  var el = document.getElementById('days-widget');
  if (!el) return;
  var ex = DAY_EXERCISES.filter(function (x) { return x.day === new Date().getDay(); })[0];
  el.innerHTML = '<div class="dx-day">' + esc(_dayName(ex.day)) + ' &middot; ' + esc(ex.theme) + '</div>'
    + '<div class="dx-name">' + esc(ex.name) + '</div>'
    + '<p class="dx-text">' + esc(ex.text[0]) + '</p>'
    + '<div class="dx-daily"><b>' + esc(t('days.daily', 'Daily')) + ':</b> ' + esc(DAY_EXERCISE_DAILY.name.toLowerCase()) + ', ' + esc(t('days.five_min', 'five minutes of looking within')) + '</div>'
    + '<button type="button" class="dx-more" onclick="showDayExercises(this)">' + esc(t('days.all', 'Read all eight exercises')) + '</button>';
}

function _dxBlock(ex, label, isToday) {
  return '<div class="dp-event dx-item' + (isToday ? ' is-today' : '') + '"><div class="dx-day">' + esc(label) + (isToday ? ' &middot; ' + esc(t('days.today', 'today')) : '') + '</div>'
    + '<h5>' + esc(ex.name) + ' <span class="dx-theme">' + esc(ex.theme) + '</span></h5>'
    + ex.text.map(function (p) { return '<p class="dp-desc">' + esc(p) + '</p>'; }).join('') + '</div>';
}

function showDayExercises(trigger) {
  closeDayPopup(false);
  _dpReturnFocus = trigger || document.activeElement;
  var overlay = document.createElement('div');
  overlay.className = 'day-popup-overlay';
  overlay.onclick = function () { closeDayPopup(); };
  document.body.appendChild(overlay);
  var popup = document.createElement('div');
  popup.className = 'day-popup dx-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'true');
  popup.setAttribute('aria-labelledby', 'dx-title');
  var today = new Date().getDay();
  var order = [6, 0, 1, 2, 3, 4, 5];   // Steiner begins the week's exercises on Saturday
  popup.innerHTML = '<button class="dp-close" type="button" aria-label="' + esc(t('common.close', 'Close')) + '" onclick="closeDayPopup()">&times;</button>'
    + '<h4 id="dx-title">' + esc(t('days.heading_full', 'For the Days of the Week')) + '</h4>'
    + '<p class="dp-desc">' + esc(t('days.intro', 'Rudolf Steiner describes eight processes of the soul that we usually carry out carelessly. Practise one exercise at a time for one or two weeks, then the next. Later, starting on a Saturday, do one each day, so the same exercise always falls on the same weekday, together with the daily review.')) + '</p>'
    + order.map(function (d) { var ex = DAY_EXERCISES.filter(function (x) { return x.day === d; })[0]; return _dxBlock(ex, _dayName(d), d === today); }).join('')
    + _dxBlock(DAY_EXERCISE_DAILY, t('days.daily_label', 'Every day'), false)
    + '<p class="dp-src">Rudolf Steiner, GA 245. <a href="' + escUrl(DAY_EXERCISE_SRC) + '" target="_blank" rel="noopener">' + esc(t('days.german', 'German original')) + '</a></p>';
  document.body.appendChild(popup);
  popup.querySelector('.dp-close').focus();
}

document.addEventListener('DOMContentLoaded', renderDayExercise);

// ── INIT CALENDAR ON PAGE LOAD ──
document.addEventListener('DOMContentLoaded', function() {
  _loadCachedEvents();
  if (_secVisible('events')) { renderCalendar(); renderEventList(); renderSeminars(); }
  renderMiniCal();
  renderHomeUpcoming();
  updateHeaderCalendar();
});

// ── BOOKS: Load from Supabase ──
// The full book list (up to 1,000 titles, ~2,400 elements) used to be built at startup into the
// hidden Books page, the biggest single cost on a phone's first load. It now loads on first open.
var _booksLoading = null;
function _ensureBooksLoaded() {
  if (!sbReady()) return null;   // not connected yet: _loadAllSupabaseData retries if Books is open
  if (!_booksLoading) _booksLoading = loadBooksFromSupabase();
  return _booksLoading;
}

async function loadBooksFromSupabase() {
  if (!sbReady()) return;
  try {
    var { data, error } = await _sb.from('steiner_books')
      .select('ga_number, title, category, author, archive_url, steinerbooks_url, amazon_url, price')
      .order('title')
      .limit(1000);
    if (error || !data || data.length === 0) return;

    var container = document.getElementById('sec-books');
    if (!container) return;

    var catLabels = {
      foundational: 'Foundational Works', philosophy: 'Philosophy', christology: 'Christology & Gospels',
      cosmology: 'Cosmology & Spiritual Hierarchies', esoteric: 'Esoteric & Inner Development',
      karma: 'Karma & Reincarnation', education: 'Education (Steiner)', waldorf_education: 'Waldorf Education',
      medicine: 'Medicine & Health', agriculture: 'Agriculture & Biodynamics', biodynamic: 'Biodynamic Farming',
      arts: 'Arts, Eurythmy & Architecture', social: 'Social & Economic Life', science: 'Natural Science',
      spiritual: 'Spiritual & Esoteric Authors', children: 'Children\'s Books', biography: 'Biography'
    };

    var groups = {};
    data.forEach(function(b) {
      var cat = b.category || 'other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(b);
    });

    var sbBooksList = document.getElementById('sb-books-list');
    if (!sbBooksList) {
      sbBooksList = document.createElement('div');
      sbBooksList.id = 'sb-books-list';
      var pull = document.getElementById('books-more-body');
      var label = document.getElementById('top50-books') || container.querySelector('.seclabel');
      if (pull) pull.appendChild(sbBooksList);
      else if (label) label.insertAdjacentElement('afterend', sbBooksList);
      else container.prepend(sbBooksList);
    }

    var html = '';
    var catOrder = ['foundational','philosophy','education','waldorf_education','christology','cosmology','esoteric','spiritual','karma','medicine','biodynamic','agriculture','arts','social','science','children','biography'];
    catOrder.forEach(function(cat) {
      var books = groups[cat];
      if (!books || books.length === 0) return;
      var label = catLabels[cat] || cat;
      html += '<div class="listblock" style="margin-bottom:14px;">';
      html += '<div class="listblock-head"><h3>' + esc(label) + '</h3><span style="font-size:10.5px;color:var(--text-muted);">' + books.length + ' titles</span></div>';
      html += '<div class="listblock-body">';
      books.forEach(function(b) {
        var ga = b.ga_number ? '<span class="ltag">' + esc(b.ga_number) + '</span>' : '';
        var authorTag = (b.author && b.author !== 'Rudolf Steiner') ? '<span style="font-size:11px;color:var(--text-muted);"> - ' + esc(b.author) + '</span>' : '';
        var links = '';
        if (b.amazon_url) links += '<a href="' + escUrl(b.amazon_url) + '" target="_blank" rel="noopener">Amazon</a>';
        var store = /rudolfsteinerbookstore\.com/.test(b.steinerbooks_url || '') ? 'Rudolf Steiner Bookstore' : 'SteinerBooks';
        if (b.steinerbooks_url) links += (links ? ' &middot; ' : '') + '<a href="' + escUrl(b.steinerbooks_url) + '" target="_blank" rel="noopener">' + (b.price ? esc(b.price) + ' ' + store : store) + '</a>';
        if (b.archive_url) links += (links ? ' &middot; ' : '') + '<span class="lv"><a href="' + escUrl(b.archive_url) + '" target="_blank" rel="noopener">free online</a></span>';
        html += '<div class="lrow">' + ga + '<a class="ltitle" href="' + escUrl(b.amazon_url || b.archive_url || '#') + '" target="_blank">' + esc(b.title) + '</a>' + authorTag + '<span class="lmeta">' + links + '</span></div>';
      });
      html += '</div></div>';
    });

    var secLabel = container.querySelector('.seclabel');
    if (secLabel) secLabel.innerHTML = t('books.section_label') + ' &nbsp;&middot;&nbsp; ' + t('books.titles_count').replace('{count}', data.length);
    sbBooksList.innerHTML = html;
    _collapseBookLists();
    console.log('Loaded ' + data.length + ' books from Supabase');
  } catch(e) {
    console.warn('Books load failed:', e);
  }
}

// ── RERENDER FOR LANGUAGE CHANGE ──
function rerenderForLang() {
  var activeSection = document.querySelector('.pagesec.active');
  if (!activeSection) return;
  var id = activeSection.id.replace('sec-', '');
  if (id === 'events') { renderCalendar(); renderEventList(); renderSeminars(); renderHomeUpcoming(); loadNewsFromSupabase(); }   // news sits on this page too
  if (id === 'home') { renderHomeUpcoming(); renderCotsWidget(); _homeNewsPromise = null; renderHomeExtras(); }   // home events box, slider and verse widget
  if (id === 'books') { typeof renderBookResults === 'function' && renderBookResults(); }
  if (id === 'memorial') { loadCommunityMemorials(); }
  if (id === 'marketplace') { renderMarketplace(); }
  if (id === 'podcasts') { renderPodcastSection(); renderYouTubeChannels(); renderFacebookPages(); renderVideoSpotlight(); renderSocialReddit(); renderSubstack(); }
  if (id === 'books') { renderTop50Books(); }
  if (id === 'directory' && !_allDataLoaded) { _loadAllSupabaseData(); }
  if (typeof updateHeaderCalendar === 'function') updateHeaderCalendar();
  if (typeof SC_I18N !== 'undefined') SC_I18N.applyTranslations();
}

// Direct visits route before translations load: refresh the section's title/description afterwards
window.addEventListener('i18n-ready', function() {
  var act = document.querySelector('.pagesec.active');
  var id = act && act.id ? act.id.replace(/^sec-/, '') : '';
  if (_routePending) return;   // a /de/ (/es/, /ru/) address is about to draw its own page and title
  if (_search && /\/search$/.test(location.pathname)) { _searchMeta(_search.q); return; }   // the search page keeps its own title
  var m = _getSecMeta()[id];
  if (m) updateSEOMeta(m.title, m.desc, window.location.pathname);
});

// ── INIT: Load all data once Supabase AND i18n are ready ──
var _allDataLoaded = false;
function _loadAllSupabaseData() {
  if (!sbReady()) return;
  _allDataLoaded = true;
  Promise.all([
    loadEventsFromSupabase(),
    loadNewsFromSupabase(),
    loadDirectoryFromSupabase(),
    loadMarketplace()
  ]).catch(function(e) { console.warn('Data load error:', e); });
  if (_secVisible('books')) { _ensureBooksLoaded(); _mergeOnlineListings(); }
  renderPodcastSection();
  _applyLiveCounts().then(_markEmptyClassifieds);
}

// Replace the hard-coded category counts (e.g. "312" for Waldorf when the directory holds ~140)
// with live counts from the directory. Categories with no live data source lose their number
// rather than showing an invented one.
async function _applyLiveCounts() {
  if (!sbReady() || typeof catMeta === 'undefined') return;
  try {
    // Page through results: PostgREST caps each response at 1,000 rows.
    var rowsAll = [], from = 0, PAGE = 1000, res;
    for (var guard = 0; guard < 20; guard++) {
      res = await _sb.from('directory_entries').select('category, country').eq('status', 'approved').range(from, from + PAGE - 1);
      if (res.error || !res.data) break;
      rowsAll = rowsAll.concat(res.data);
      if (res.data.length < PAGE) break;
      from += PAGE;
    }
    res = { data: rowsAll };
    if (!rowsAll.length) return;   // keep the page as-is if the query fails
    var counts = {}, total = 0;
    var countries = {};
    res.data.forEach(function(r) {
      counts[r.category] = (counts[r.category] || 0) + 1; total++;
      if (r.country) countries[String(r.country).trim().toLowerCase()] = true;
    });
    var dl = document.getElementById('directory-seclabel');
    var nCountries = Object.keys(countries).length;
    if (dl) dl.innerHTML = esc(t('directory.label', 'World Directory')) + ' &nbsp;&middot;&nbsp; ' + esc((nCountries > 1 ? t('directory.org_count_live', '{count} organizations & resources in {countries} countries') : t('directory.org_count_live_nocountry', '{count} organizations & resources')).replace('{count}', total).replace('{countries}', nCountries));
    var re = /showCategory\('([^']+)'/;
    document.querySelectorAll('[onclick*="showCategory("]').forEach(function(el) {
      var m = (el.getAttribute('onclick') || '').match(re);
      if (!m) return;
      var badge = el.nextElementSibling;
      if (!badge || !(badge.classList.contains('cbadge') || badge.classList.contains('alllink'))) return;
      var bm = badge.textContent.trim().match(/^[\d,+]+(\s*\u2192)?$/);   // only numeric badges ("312" or "312 →")
      if (!bm) return;
      var meta = catMeta[m[1].toLowerCase()];
      if (!meta) return;   // e.g. Books & Library: count comes from elsewhere, leave it
      var n = meta.dirCat ? [].concat(meta.dirCat).reduce(function(sum, c) { return sum + (counts[c] || 0); }, 0) : undefined;
      if (n) { badge.textContent = n + (bm[1] ? ' \u2192' : ''); badge.hidden = false; }
      else if (bm[1]) { badge.textContent = '\u2192'; }   // keep the arrow link affordance
      else { badge.textContent = ''; badge.hidden = true; }
    });
    // Badges not tied to showCategory() declare their source with data-live-count ("" = no live source)
    document.querySelectorAll('[data-live-count]').forEach(function(b) {
      var n = counts[b.getAttribute('data-live-count')];
      if (n) { b.textContent = Number(n).toLocaleString(_storyLocale()); b.hidden = false; } else { b.textContent = ''; b.hidden = true; }   // 2,883 (owner, 2026-11-25)
    });
    var bl = document.getElementById('browse-seclabel');
    if (bl && total) bl.innerHTML = esc(t('browse.section_label', 'Browse Listings')) + ' &nbsp;&middot;&nbsp; ' + total + ' ' + esc(t('browse.listings_word', 'listings'));
  } catch (e) { console.warn('Live counts failed:', e); }
}

// Defer data load until i18n is ready so t() calls resolve properly
(function initSupabaseData() {
  var loaded = false;
  function loadOnce() { if (loaded) return; loaded = true; _loadAllSupabaseData(); }
  function tryLoad() {
    if (typeof SC_I18N !== 'undefined' && SC_I18N._ready) {
      loadOnce();
    } else {
      // i18n not ready yet, wait for it (previously this loaded everything twice)
      window.addEventListener('i18n-ready', loadOnce);
      // Fallback: if i18n never fires (e.g. offline), load after 1.5s anyway
      setTimeout(loadOnce, 1500);
    }
  }
  if (sbReady()) { tryLoad(); }
  else { setTimeout(tryLoad, 150); }
})();

// ── AUTO-HIDE PAST EVENTS ──
(function() {
  var today = new Date();
  today.setHours(23,59,59,999);
  document.querySelectorAll('.evrow[data-event-date]').forEach(function(row) {
    var eventDate = new Date(row.getAttribute('data-event-date') + 'T23:59:59');
    if (eventDate < today) {
      row.style.display = 'none';
    }
  });
  document.querySelectorAll('.evdate.today').forEach(function(el) {
    var row = el.closest('.evrow');
    if (row) {
      var d = new Date(row.getAttribute('data-event-date'));
      var now = new Date();
      if (d.toDateString() !== now.toDateString()) {
        el.classList.remove('today');
      }
    }
  });
})();

// ── GLOBAL: Handle href="#" links ──
// Makes all internal placeholder links clickable by triggering a search
// for the link text, navigating to the relevant section, or scrolling.
document.addEventListener('click', function(e) {
  var link = e.target.closest('a[href="#"]');
  if (!link) return;
  if (link.getAttribute('onclick')) return;
  e.preventDefault();

  // Home page catblocks -> go to browse
  if (link.closest('.catblock') && link.closest('#sec-home')) {
    showSec('browse');
    return;
  }
  // News/trend links -> go to news
  if (link.closest('#sec-news') || link.closest('.trendblock')) {
    showSec('news');
    return;
  }
  // Event links -> stay on events
  if (link.closest('#sec-events') || link.closest('.evinfo')) {
    showSec('events');
    return;
  }
  // Directory links -> stay
  if (link.closest('#sec-directory')) {
    return;
  }

  // Browse page subcategory links -> search for that term
  if (link.closest('#sec-browse') || link.closest('#sec-books') || link.closest('#sec-eldercare')) {
    var term = link.textContent.trim();
    if (term && term.length > 2 && !term.includes('→')) {
      document.getElementById('searchinput').value = term;
      doSearch();
    }
    return;
  }

  // Catblock "all X" links -> go to browse
  if (link.classList.contains('alllink')) {
    showSec('browse');
    return;
  }
});

// ══════════════════════════════════════════
//  ADMIN PANEL
// ══════════════════════════════════════════

// Admin = app_metadata.role "admin", the same rule the database enforces (public.is_admin()). No email
// addresses in this public file (owner, 2026-11-30). To make someone an admin, set the role on their account:
//   update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where id = '<user id>';
// This only decides what the UI shows; the database policies are what actually protect data.
function isAdmin() {
  var u = window._supabaseUser;
  if (!signedIn || !u) return false;
  return !!(u.app_metadata && u.app_metadata.role === 'admin');
}

// Header button: "Sign Up" for visitors, "+ post a listing" once signed in
function headerCta() {
  if (signedIn) { showSubmitForm(); return; }
  openModal();
  if (authMode !== 'signup') toggleAuthMode();
}
function _updateHeaderCta() {
  var a = document.getElementById('postlink');
  if (!a) return;
  var key = signedIn ? 'topbar.post_listing' : 'topbar.create_account';
  a.setAttribute('data-i18n', key);
  a.textContent = signedIn ? t(key, '+ post a listing') : t(key, 'Sign Up');
}

function updateAdminVisibility() {
  _updateHeaderCta();
  var show = isAdmin();
  if (show) { try { localStorage.setItem('sc_notrack', '1'); } catch (e) {} }
  var btn = document.getElementById('nav-admin');
  if (btn) btn.style.display = show ? 'inline-block' : 'none';
  var link = document.getElementById('adminlink');
  if (link) link.style.display = show ? 'inline-block' : 'none';
  if (show) checkAdminPendingCounts();
}

function adminSwitchTab(tab) {
  document.querySelectorAll('.admin-tab').forEach(function(t) { t.classList.remove('active'); });
  document.querySelectorAll('.admin-tab-content').forEach(function(c) { c.classList.remove('active'); });
  document.querySelector('.admin-tab[onclick*="' + tab + '"]').classList.add('active');
  document.getElementById('admin-' + tab).classList.add('active');
  if (tab === 'listings') loadAdminListings();
  else if (tab === 'events') loadAdminEvents();
  else if (tab === 'jobs') loadAdminJobs();
  else if (tab === 'memorials') loadAdminMemorials();
  else if (tab === 'liveprofiles' && typeof loadAdminLivingProfiles === 'function') loadAdminLivingProfiles();
  else if (tab === 'newsletter') loadNewsletterSubscriberCount();
  else if (tab === 'reports') loadAdminReports('pending');
  else if (tab === 'traffic') refreshDashboard();
  else if (tab === 'digest') { loadDigestDrafts(); loadDigestHistory(); }
  else if (tab === 'newsq') loadNewsQueue();
  else if (tab === 'members') loadAdminMembers();
  else if (tab === 'activity') loadAdminActivity();
  else if (tab === 'blog' && typeof loadAdminBlog === 'function') loadAdminBlog();
  else if (tab === 'miq' && typeof loadAdminMiq === 'function') loadAdminMiq();
  else if (tab === 'ss' && typeof loadAdminSs === 'function') loadAdminSs();
  else if (tab === 'claims' && typeof loadAdminClaims === 'function') loadAdminClaims();
  else if (tab === 'outreach') loadAdminOutreach();
  else if (tab === 'featpost') loadAdminFeatPost();
  else if (tab === 'bookweek') loadAdminBookWeek();
  else if (tab === 'ytsugg') loadAdminYtSuggestions();
  else if (tab === 'xposts') loadAdminXPosts();
  else if (tab === 'igposts') loadAdminIgPosts();
  else if (tab === 'redditpicks') loadAdminRedditPicks();
}

// ── Admin: hand-picked Reddit posts (owner, 2026-11-21) ── table reddit_picks; newest 3 active show on Social Media
async function loadAdminRedditPicks() {
  var box = document.getElementById('admin-redditpicks-list');
  if (!box || !sbReady()) return;
  var r = await _sb.from('reddit_picks').select('*').order('created_at', { ascending: false }).limit(30);
  if (r.error) { box.innerHTML = '<div class="admin-empty">Could not load: ' + esc(r.error.message) + '</div>'; return; }
  var rows = r.data || [], shown = 0;
  box.innerHTML = rows.length ? rows.map(function (p) {
    var live = p.active && shown++ < 3;
    return '<div class="adm-row xp-row ' + (live ? 'is-posted' : 'is-draft') + '"><div class="xp-main">'
      + '<div class="xp-meta"><span class="adm-tag">' + (live ? 'Showing now' : p.active ? 'Waiting (only the newest 3 show)' : 'Removed') + '</span>'
      + ' <span class="adm-note">' + esc(['r/' + _redditSub(p.url), p.author ? 'u/' + p.author : '', p.posted_on ? 'posted ' + localDate(p.posted_on + 'T12:00:00Z', { month: 'short', day: 'numeric', year: 'numeric' }) : 'no date'].filter(Boolean).join(' · ')) + '</span></div>'
      + '<div class="xp-title"><a href="' + escUrl(p.url) + '" target="_blank" rel="noopener">' + esc(p.title) + '</a></div>'
      + (p.active ? '<label class="rp-date-edit">Date posted <input type="date" value="' + esc(p.posted_on || '') + '" max="' + new Date().toISOString().slice(0, 10) + '"'
          + ' onchange="adminSetRedditDate(\'' + escJs(p.id) + '\', this)"></label> '
          + '<button type="button" class="adm-btn adm-btn-danger" onclick="adminRemoveRedditPick(\'' + escJs(p.id) + '\')">Remove</button>' : '')
      + '</div></div>';
  }).join('') : '<div class="admin-empty">No Reddit posts yet. Add one above.</div>';
}
async function adminAddRedditPick(ev) {
  ev.preventDefault();
  var msg = document.getElementById('rp-msg');
  var url = document.getElementById('rp-url').value.trim().split('?')[0];
  var title = document.getElementById('rp-title').value.trim();
  var author = document.getElementById('rp-author').value.trim().replace(/^\/?u\//, '');
  var postedOn = document.getElementById('rp-date').value || null;
  if (postedOn && postedOn > new Date().toISOString().slice(0, 10)) { msg.textContent = 'The date posted cannot be in the future.'; return; }
  if (!/^https:\/\/(www\.|old\.)?reddit\.com\/r\/[A-Za-z0-9_]+\//.test(url)) { msg.textContent = 'That is not a Reddit post link. It should start with https://www.reddit.com/r/'; return; }
  var r = await _sb.from('reddit_picks').insert({ url: url.replace('://old.', '://www.'), title: title, author: author || null, posted_on: postedOn });
  if (r.error) { msg.textContent = 'Not saved: ' + r.error.message; return; }
  msg.textContent = 'Added. It now shows in From Reddit on the Social Media page.';
  ev.target.reset();
  _redditPicks = null;
  loadAdminRedditPicks();
}
// Set or change a post's original date from the list (owner, 2026-11-21)
async function adminSetRedditDate(id, input) {
  var r = await _sb.from('reddit_picks').update({ posted_on: input.value || null }).eq('id', id);
  input.style.borderColor = r.error ? 'var(--error)' : 'var(--sage, #5E7B5A)';
  if (!r.error) { _redditPicks = null; setTimeout(loadAdminRedditPicks, 600); }
}
async function adminRemoveRedditPick(id) {
  var r = await _sb.from('reddit_picks').update({ active: false }).eq('id', id);
  if (r.error) { alert('Not removed: ' + r.error.message); return; }
  _redditPicks = null;
  loadAdminRedditPicks();
}

// Post a draft from Admin: the first click asks, the second posts this exact text (owner, 2026-11-20)
async function adminPostToX(btn, id) {
  var msg = btn.parentNode.querySelector('.xp-msg');
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Click again to post this exact text to X';
    btn.classList.add('xp-armed');
    return;
  }
  btn.disabled = true; btn.textContent = 'Posting...';
  try {
    var s = await _sb.auth.getSession();
    var tok = s && s.data && s.data.session && s.data.session.access_token;
    var r = await fetch(SUPABASE_URL + '/functions/v1/x-post', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok, 'apikey': SUPABASE_ANON_KEY },
      body: JSON.stringify({ id: id }) });
    var out = await r.json().catch(function () { return {}; });
    if (!r.ok || !out.url) throw new Error(out.error || ('HTTP ' + r.status));
    if (msg) msg.innerHTML = 'Posted. <a href="' + escUrl(out.url) + '" target="_blank" rel="noopener">View on X</a>';
    renderHomeX({ url: out.url, text: '', date: String(out.posted_at || '').slice(0, 10) });
    setTimeout(function () { loadAdminXPosts(); checkAdminPendingCounts(); }, 1500);
  } catch (e) {
    btn.disabled = false; delete btn.dataset.armed; btn.classList.remove('xp-armed'); btn.textContent = 'Post to X';
    if (msg) msg.textContent = 'Not posted: ' + e.message;
  }
}

// Delete an X post from Admin (owner, 2026-12-03): the first click asks, the second deletes. A posted one is
// removed from X too; the row stays as 'deleted' so the Reel auto-poster never posts it again.
async function adminDeleteX(btn, id, posted) {
  var msg = btn.parentNode.querySelector('.xp-msg');
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = posted ? 'Click again to delete it from X' : 'Click again to delete this draft';
    btn.classList.add('xp-armed');
    return;
  }
  btn.disabled = true; btn.textContent = 'Deleting...';
  try {
    var s = await _sb.auth.getSession();
    var tok = s && s.data && s.data.session && s.data.session.access_token;
    var r = await fetch(SUPABASE_URL + '/functions/v1/x-post', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok, 'apikey': SUPABASE_ANON_KEY },
      body: JSON.stringify({ id: id, 'delete': true }) });
    var out = await r.json().catch(function () { return {}; });
    if (!r.ok || !out.deleted) throw new Error(out.error || ('HTTP ' + r.status));
    if (msg) msg.textContent = out.fromX ? 'Deleted from X.' : 'Deleted.';
    setTimeout(function () { loadAdminXPosts(); checkAdminPendingCounts(); }, 1200);
  } catch (e) {
    btn.disabled = false; delete btn.dataset.armed; btn.classList.remove('xp-armed'); btn.textContent = 'Delete';
    if (msg) msg.textContent = 'Not deleted: ' + e.message;
  }
}

// ── Admin: X posts (owner, 2026-11-20) ── written by automation/x_post.py into x_posts (admins read only)
async function loadAdminXPosts() {
  var box = document.getElementById('admin-xposts-list');
  if (!box || !sbReady()) return;
  box.innerHTML = '<div class="admin-empty">Loading...</div>';
  var r = await _sb.from('x_posts').select('*').order('drafted_at', { ascending: false }).limit(60);
  if (r.error) { box.innerHTML = '<div class="admin-empty">Could not load X posts: ' + esc(r.error.message) + '</div>'; return; }
  var rows = r.data || [];
  if (!rows.length) { box.innerHTML = '<div class="admin-empty">No X posts yet.</div>'; return; }
  var when = function (d) { return d ? localDate(d, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
  box.innerHTML = rows.map(function (x) {
    var posted = x.status === 'posted', gone = x.status === 'deleted';
    return '<div class="adm-row xp-row' + (posted ? ' is-posted' : gone ? ' is-deleted' : ' is-draft') + '"><div class="xp-main">'
      + '<div class="xp-meta"><span class="adm-tag xp-status">' + (posted ? 'Posted' : gone ? 'Deleted' : 'Draft: waiting for your OK') + '</span> '
      + '<span class="adm-tag">' + (String(x.id).indexOf('reel-') === 0 ? 'From a Reel' : x.kind === 'events' ? 'Monday events' : x.kind === 'newsletter' ? 'Newsletter' : 'Other') + '</span> '
      + '<span class="adm-note">' + esc(posted ? 'Posted ' + when(x.posted_at) : 'Drafted ' + when(x.drafted_at)) + (x.length ? ' &middot; ' + x.length + ' of 280 characters' : '') + '</span></div>'
      + (x.title ? '<div class="xp-title">' + esc(x.title) + '</div>' : '')
      + '<div class="xp-text">' + _linkify(esc(x.post)) + '</div>'
      + (posted && x.posted_url ? '<a class="adm-btn" href="' + escUrl(x.posted_url) + '" target="_blank" rel="noopener">View on X &#8599;</a>' : '')
      + (x.status === 'draft' ? '<button type="button" class="adm-btn xp-post-btn" onclick="adminPostToX(this, \'' + escJs(x.id) + '\')">Post to X</button>' : '')
      + (x.status === 'posting' ? '<span class="adm-note">Posting...</span>' : '')
      + ((posted || x.status === 'draft') ? '<button type="button" class="adm-btn xp-del-btn" onclick="adminDeleteX(this, \'' + escJs(x.id) + '\', ' + (posted ? 'true' : 'false') + ')">Delete</button>' : '')
      + '<div class="adm-note xp-msg" role="status"></div>'
      + '</div></div>';
  }).join('');
}

// ── Admin: Instagram Reels (owner, 2026-12-03) ── rows written by automation/instagram_post.py,
// ig_more_reels.py and ig_daily_reels.py into instagram_posts (admins read only). Nothing to approve here.
async function loadAdminIgPosts() {
  var box = document.getElementById('admin-igposts-list');
  if (!box || !sbReady()) return;
  box.innerHTML = '<div class="admin-empty">Loading...</div>';
  var r = await _sb.from('instagram_posts').select('id, kind, title, caption, video_url, music, status, error, posted_url, drafted_at, posted_at')
    .order('drafted_at', { ascending: false }).limit(60);
  if (r.error) { box.innerHTML = '<div class="admin-empty">Could not load Reels: ' + esc(r.error.message) + '</div>'; return; }
  var rows = r.data || [];
  if (!rows.length) { box.innerHTML = '<div class="admin-empty">No Reels yet.</div>'; return; }
  var when = function (d) { return d ? localDate(d, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
  var kinds = { events: 'Monday events', newsletter: 'Newsletter', other: 'Other' };
  var status = { posted: 'Posted', posting: 'Posting now', failed: 'Failed, will retry' };
  box.innerHTML = rows.map(function (x) {
    var cls = x.status === 'posted' ? ' is-posted' : x.status === 'failed' ? ' is-failed' : ' is-draft';
    var caption = String(x.caption || '');
    return '<div class="adm-row xp-row' + cls + '"><div class="xp-main">'
      + '<div class="xp-meta"><span class="adm-tag xp-status">' + esc(status[x.status] || x.status) + '</span> '
      + '<span class="adm-tag">' + esc(kinds[x.kind] || x.kind) + '</span> '
      + '<span class="adm-note">' + esc(x.posted_at ? 'Posted ' + when(x.posted_at) : 'Made ' + when(x.drafted_at)) + (x.music ? ' &middot; Music: ' + esc(x.music.replace(/\.[a-z0-9]+$/i, '')) : '') + '</span></div>'
      + (x.title ? '<div class="xp-title">' + esc(x.title) + '</div>' : '')
      + (x.error && x.status !== 'posted' ? '<div class="adm-note">Error: ' + esc(x.error) + '</div>' : '')
      + (caption ? '<details><summary class="adm-note">Caption</summary><div class="xp-text">' + _linkify(esc(caption)) + '</div></details>' : '')
      + (x.posted_url ? '<a class="adm-btn" href="' + escUrl(x.posted_url) + '" target="_blank" rel="noopener">View on Instagram &#8599;</a>' : '')
      + (x.video_url ? '<a class="adm-btn" href="' + escUrl(x.video_url) + '" target="_blank" rel="noopener">Watch the video</a>' : '')
      + '</div></div>';
  }).join('');
}

function adminEsc(s) { return esc(s); }
// Where a post came from (column 'source', 2026-11-22): 'app' = the phone app; empty or 'web' = the website
function adminSourceTag(src) {
  var app = src === 'app';
  return '<span class="admin-src ' + (app ? 'admin-src-app' : 'admin-src-web') + '">' + (app ? 'App' : 'Website') + '</span>';
}

// ── Admin: book of the week (owner, 2026-10-24) ──
// Three recommendations come from /api/book-of-the-week?options=1; a pick is saved in book_picks
// under that week's Monday (UTC). The home page shows the pick, or the first recommendation.
function _bookWeekStart(offset) {
  var week = Math.floor((Math.floor(Date.now() / 864e5) + 3) / 7) + (offset || 0);   // same weeks as the edge function
  return new Date((week * 7 - 3) * 864e5).toISOString().slice(0, 10);
}

var _bwOptions = [];
async function loadAdminBookWeek() {
  var list = document.getElementById('bw-list');
  var cur = document.getElementById('bw-current');
  if (!list || !sbReady()) return;
  var next = document.getElementById('bw-week').value === 'next';
  var monday = _bookWeekStart(next ? 1 : 0);
  list.innerHTML = '<div class="admin-empty">Loading...</div>';
  var res = await Promise.all([
    fetch('/api/book-of-the-week?options=1' + (next ? '&week=next' : '')).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    _sb.from('book_picks').select('name, url').eq('week_start', monday).maybeSingle()
  ]);
  if (res[1].error) {
    cur.textContent = '';
    list.innerHTML = '<div class="admin-empty">The book_picks table is not set up yet. Run backend/migrations/RUN_THIS_2026-10-25_book_picks.sql in the Supabase SQL editor.</div>';
    return;
  }
  var picked = res[1].data;
  var weekLabel = 'Week of ' + localDate(monday + 'T12:00:00Z', { month: 'long', day: 'numeric' });
  cur.innerHTML = esc(weekLabel) + ': ' + (picked ? 'you picked <b>' + esc(picked.name) + '</b>.' : 'no pick yet, so the first book below is shown.');
  _bwOptions = (res[0] && res[0].books) || [];
  if (!_bwOptions.length) { list.innerHTML = '<div class="admin-empty">The bookstore could not be reached. Try again in a minute.</div>'; return; }
  list.innerHTML = _bwOptions.map(function (b, i) {
    var isPick = picked && picked.url === b.url;
    return '<div class="adm-row bw-row">'
      + (b.image ? '<img src="' + escUrl(b.image) + '" alt="" width="64" height="96" loading="lazy">' : '')
      + '<div><b><a href="' + escUrl(b.url) + '" target="_blank" rel="noopener">' + esc(b.name) + '</a></b>'
      + (isPick ? ' <span class="adm-tag">picked</span>' : '')
      + '<div class="adm-note">' + esc([b.price, b.section].filter(Boolean).join(', ')) + '</div>'
      + (b.blurb ? '<div class="adm-note">' + esc(_shortText(b.blurb, 220)) + '</div>' : '') + '</div>'
      + '<div class="adm-tools">' + (isPick ? '' : '<button type="button" class="adm-btn" onclick="pickBookOfWeek(' + i + ')">Feature this book</button>') + '</div></div>';
  }).join('');
}

async function pickBookOfWeek(i) {
  var b = _bwOptions[i];
  if (!b) return;
  var monday = _bookWeekStart(document.getElementById('bw-week').value === 'next' ? 1 : 0);
  var r = await _sb.from('book_picks').upsert({ week_start: monday, name: b.name, url: b.url, image: b.image || null,
    price: b.price || null, section: b.section || null, blurb: b.blurb || null, picked_at: new Date().toISOString() });
  if (r.error) { scNotify('Could not save: ' + r.error.message); return; }
  _homeBookPromise = null;
  loadAdminBookWeek();
  renderHomeBook();
}

// ── Admin: YouTube channel suggestions (owner, 2026-11-02) ──
// Approve marks the row approved with a category; the daily youtube_sync.py adds approved rows to
// automation/youtube_channels.json and starts pulling their videos. Skip marks it rejected, so the
// search never suggests it again.

// A best guess from the search words, so most rows only need Approve
function _ytGuessCategory(note) {
  var n = (note || '').toLowerCase();
  var rules = [['goetheanum', 'goetheanum'], ['biodynam', 'biodynamic'], ['eurythm', 'eurythmy'], ['camphill', 'camphill'],
    ['medicine', 'medicine'], ['waldorf', 'waldorf'], ['steiner school', 'waldorf'], ['christian community', 'christian-community'],
    ['lecture', 'steiner-lectures'], ['society', 'society']];
  for (var i = 0; i < rules.length; i++) if (n.indexOf(rules[i][0]) >= 0) return rules[i][1];
  return 'other';
}

async function loadAdminYtSuggestions() {
  var el = document.getElementById('admin-ytsugg-list');
  if (!el || !sbReady()) return;
  el.innerHTML = '<div class="admin-empty">Loading...</div>';
  var src = document.getElementById('yts-source').value;
  var q = _sb.from('youtube_channels_pending').select('id, name, url, note, source, category, created_at').eq('status', 'pending');
  if (src) q = q.eq('source', src);
  var r = await q.order('source', { ascending: false }).order('created_at', { ascending: false }).limit(500);
  if (r.error) { el.innerHTML = '<div class="admin-empty">Could not load suggestions: ' + esc(r.error.message) + '</div>'; return; }
  var rows = r.data || [];
  if (!rows.length) { el.innerHTML = '<div class="admin-empty">No channel suggestions waiting.</div>'; return; }
  el.innerHTML = '<div class="adm-note">' + rows.length + ' waiting.</div>' + rows.map(function (x) {
    var cat = x.category || _ytGuessCategory(x.note);
    var sel = '<label class="sr-only" for="yts-cat-' + x.id + '">Category</label><select id="yts-cat-' + x.id + '">'
      + Object.keys(YT_CATEGORIES).map(function (k) { return '<option value="' + k + '"' + (k === cat ? ' selected' : '') + '>' + esc(YT_CATEGORIES[k]) + '</option>'; }).join('') + '</select>';
    return '<div class="adm-row" id="yts-row-' + x.id + '"><div><b><a href="' + escUrl(x.url) + '" target="_blank" rel="noopener">' + esc(x.name || x.url) + '</a></b>'
      + (x.source === 'visitor' ? ' <span class="adm-tag">from a visitor</span>' : '')
      + '<div class="adm-note">' + esc(x.note || '') + '</div></div>'
      + '<div class="adm-tools">' + sel
      + '<button type="button" class="adm-btn" onclick="decideYtSuggestion(\'' + x.id + '\', true, this)">Approve</button>'
      + '<button type="button" class="adm-btn" onclick="decideYtSuggestion(\'' + x.id + '\', false, this)">Skip</button></div></div>';
  }).join('');
}

async function decideYtSuggestion(id, approve, btn) {
  var row = document.getElementById('yts-row-' + id);
  var upd = { status: approve ? 'approved' : 'rejected' };
  if (approve) upd.category = document.getElementById('yts-cat-' + id).value;
  btn.disabled = true;
  var r = await _sb.from('youtube_channels_pending').update(upd).eq('id', id);
  if (r.error) { btn.disabled = false; scNotify('Could not save: ' + r.error.message); return; }
  if (row) row.innerHTML = '<div class="adm-note">' + (approve ? 'Approved. It will appear after the next daily sync.' : 'Skipped.') + '</div>';
  checkAdminPendingCounts();
}

// ── Admin: featured social post ──
async function loadAdminFeatPost() {
  var el = document.getElementById('admin-featpost-list');
  if (!el || !sbReady()) return;
  loadSuggestedPosts();
  var urlIn = document.getElementById('fp-url');
  if (urlIn && !urlIn._wired) {
    urlIn._wired = true;
    // Fill in the page name from our Facebook list when the link belongs to a known page
    urlIn.addEventListener('change', async function () {
      var pg = _fbPageFor(urlIn.value.trim(), await _fbFetch());
      var name = document.getElementById('fp-page');
      if (pg && name && !name.value) name.value = pg.name;
      var plat = document.getElementById('fp-platform');
      if (plat) plat.value = /instagram\.com/i.test(urlIn.value) ? 'instagram' : /(t\.me|telegram\.)/i.test(urlIn.value) ? 'telegram' : /facebook\.com|fb\.watch/i.test(urlIn.value) ? 'facebook' : 'other';
    });
  }
  var r = await _sb.from('featured_posts').select('id, platform, url, excerpt, page_name, active, created_at').order('created_at', { ascending: false }).limit(20);
  if (r.error) {
    el.innerHTML = '<div class="admin-empty">The featured_posts table is not set up yet. Run backend/migrations/RUN_THIS_2026-10-18_featured_posts.sql in the Supabase SQL editor.</div>';
    return;
  }
  var rows = r.data || [];
  var liveId = (rows.filter(function (x) { return x.active; })[0] || {}).id;
  el.innerHTML = rows.length ? rows.map(function (x) {
    return '<div class="adm-row"><div><b>' + esc(x.page_name || SOCIAL_PLATFORMS[x.platform] || x.platform) + '</b>'
      + (x.id === liveId ? ' <span class="adm-tag">on the site now</span>' : '')
      + '<div class="adm-note"><a href="' + escUrl(x.url) + '" target="_blank" rel="noopener">' + esc(x.url) + '</a> &middot; ' + esc(localDate(x.created_at, { month: 'short', day: 'numeric', year: 'numeric' })) + '</div>'
      + (x.excerpt ? '<div class="adm-note">' + esc(_shortText(x.excerpt, 140)) + '</div>' : '') + '</div>'
      + '<div class="adm-tools">' + (x.id === liveId ? '<button type="button" class="adm-btn" onclick="setFeatPost(\'' + escJs(x.id) + '\', false)">Stop featuring</button>'
        : '<button type="button" class="adm-btn" onclick="setFeatPost(\'' + escJs(x.id) + '\', true)">Feature again</button>') + '</div></div>';
  }).join('') : '<div class="admin-empty">None yet. The site is showing a Page of the day.</div>';
}

// Suggested posts: recent posts from organizations' own news feeds, collected daily by
// automation/suggest_posts.py (owner, 2026-10-29). Feature one with a click, edit it first, or dismiss it.
var SUGGEST_SHOW = 15;
var _suggested = [];
async function loadSuggestedPosts() {
  var el = document.getElementById('admin-suggested');
  if (!el) return;
  var r = await _sb.from('suggested_posts').select('id, url, title, excerpt, image_url, source_name, facebook_url, published_at')
    .eq('status', 'new').order('published_at', { ascending: false }).limit(SUGGEST_SHOW);
  if (r.error) {
    el.innerHTML = '<div class="admin-empty">Suggestions are not set up yet. Run backend/migrations/RUN_THIS_2026-10-29_suggested_posts.sql in the Supabase SQL editor.</div>';
    return;
  }
  _suggested = r.data || [];
  el.innerHTML = _suggested.length ? _suggested.map(function (x) {
    return '<div class="adm-row sugg-row" id="sugg-' + esc(x.id) + '">'
      + (x.image_url ? '<img class="sugg-img" src="' + escUrl(x.image_url) + '" alt="" loading="lazy">' : '')
      + '<div class="sugg-main"><a href="' + escUrl(x.url) + '" target="_blank" rel="noopener"><b>' + esc(x.title) + '</b></a>'
      + '<div class="adm-note">' + esc(x.source_name) + (x.published_at ? ' &middot; ' + esc(localDate(x.published_at, { month: 'short', day: 'numeric' })) : '') + '</div>'
      + (x.excerpt ? '<div class="adm-note">' + esc(_shortText(x.excerpt, 180)) + '</div>' : '') + '</div>'
      + '<div class="adm-tools sugg-tools"><button type="button" class="adm-btn" onclick="featureSuggestion(\'' + escJs(x.id) + '\')">Feature this</button>'
      + '<button type="button" class="adm-btn" onclick="editSuggestion(\'' + escJs(x.id) + '\')">Edit first</button>'
      + '<button type="button" class="adm-btn" onclick="dismissSuggestion(\'' + escJs(x.id) + '\')">Dismiss</button></div></div>';
  }).join('') : '<div class="admin-empty">No new suggestions. The daily job checks the sources every morning.</div>';
}
function _suggestionPost(x) {
  // The card shows the page name and the text, so the title leads the text
  var text = x.title + (x.excerpt ? '\n\n' + x.excerpt : '');
  return { url: x.url, platform: /facebook\.com/i.test(x.url) ? 'facebook' : 'other', page_name: (x.source_name || '').slice(0, 200),
           excerpt: text.length > 800 ? text.slice(0, 797) + '...' : text, image_url: x.image_url || null };
}
function _findSuggestion(id) { return _suggested.filter(function (x) { return x.id === id; })[0]; }
async function featureSuggestion(id) {
  var x = _findSuggestion(id);
  if (!x || !isAdmin()) return;
  var off = await _sb.from('featured_posts').update({ active: false }).eq('active', true);
  if (off.error) { scNotify('Could not feature: ' + off.error.message); return; }
  var r = await _sb.from('featured_posts').insert(Object.assign(_suggestionPost(x), { active: true }));
  if (r.error) { scNotify('Could not feature: ' + r.error.message); return; }
  await _sb.from('suggested_posts').update({ status: 'featured' }).eq('id', id);
  _featPostPromise = null;
  document.getElementById('fp-msg').textContent = 'Featured "' + x.title + '". It is on the home page now.';
  loadAdminFeatPost();
}
function editSuggestion(id) {
  var x = _findSuggestion(id);
  if (!x) return;
  var p = _suggestionPost(x);
  document.getElementById('fp-url').value = p.url;
  document.getElementById('fp-platform').value = p.platform;
  document.getElementById('fp-page').value = p.page_name;
  document.getElementById('fp-excerpt').value = p.excerpt;
  document.getElementById('fp-image').value = p.image_url || '';
  document.getElementById('fp-msg').textContent = 'Filled in from the suggestion. Change anything, then click Feature this post.';
  document.getElementById('featpost-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  _sb.from('suggested_posts').update({ status: 'featured' }).eq('id', id);   // leaves the list either way
}
async function dismissSuggestion(id) {
  var r = await _sb.from('suggested_posts').update({ status: 'dismissed' }).eq('id', id);
  if (r.error) { scNotify('Could not dismiss: ' + r.error.message); return; }
  var row = document.getElementById('sugg-' + id);
  if (row) row.remove();
}

async function saveFeatPost() {
  var msg = document.getElementById('fp-msg');
  var val = function (id) { return (document.getElementById(id).value || '').trim(); };
  var url = val('fp-url'), img = val('fp-image');
  if (!/^https:\/\/\S+$/i.test(url)) { msg.textContent = 'Please paste the post link (starting with https://).'; return; }
  if (img && !/^https:\/\/\S+$/i.test(img)) { msg.textContent = 'The image link must start with https://.'; return; }
  if (_isFbGroupPost(url) && !val('fp-excerpt')) {
    msg.textContent = 'This is a Facebook group post. Facebook does not let other sites show group posts, so please paste the post\'s text in the Excerpt box. Visitors see the text here and a button to open the post on Facebook.';
    document.getElementById('fp-excerpt').focus();
    return;
  }
  msg.textContent = 'Saving...';
  // One featured post at a time: retire the current one, keep it as history
  var off = await _sb.from('featured_posts').update({ active: false }).eq('active', true);
  if (off.error) { msg.textContent = 'Could not save: ' + off.error.message; return; }
  var r = await _sb.from('featured_posts').insert({ url: url, platform: val('fp-platform') || 'facebook', page_name: val('fp-page') || null, excerpt: val('fp-excerpt') || null, image_url: img || null, active: true });
  if (r.error) { msg.textContent = 'Could not save: ' + r.error.message; return; }
  document.getElementById('featpost-form').reset();
  msg.textContent = 'Featured. It is on the Social Media page now.';
  _featPostPromise = null;
  loadAdminFeatPost();
}

async function setFeatPost(id, on) {
  if (on) { var off = await _sb.from('featured_posts').update({ active: false }).eq('active', true); if (off.error) { scNotify(off.error.message); return; } }
  var r = await _sb.from('featured_posts').update({ active: on }).eq('id', id);
  if (r.error) { scNotify(r.error.message); return; }
  _featPostPromise = null;
  loadAdminFeatPost();
}

async function loadAdminListings() {
  var el = document.getElementById('admin-listings-list');
  if (!sbReady()) { el.innerHTML = '<div class="admin-empty">' + t('error.supabase_not_connected') + '</div>'; return; }
  try {
    var { data, error } = await _sb.from('listings_pending').select('*').or('status.is.null,status.eq.pending').order('submitted_at', { ascending: false });
    if (error) { el.innerHTML = '<div class="admin-empty">' + t('error.loading_listings') + '</div>'; return; }
    if (!data || data.length === 0) { el.innerHTML = '<div class="admin-empty">' + t('admin.no_pending_listings') + '</div>'; return; }
    el.innerHTML = data.map(function(d) {
      var isApproved = d.status === 'approved';
      var statusBadge = isApproved ? '<span style="background:#27ae60;color:#fff;font-size:10px;padding:2px 8px;border-radius:10px;margin-left:8px;">LIVE</span>' : '<span style="background:#e67e22;color:#fff;font-size:10px;padding:2px 8px;border-radius:10px;margin-left:8px;">PENDING</span>';
      var submitDate = d.submitted_at || d.created_at;
      var dateStr = submitDate ? localDate(submitDate, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      return '<div class="admin-card" id="admin-listing-' + d.id + '">'
        + '<div style="display:flex;justify-content:space-between;align-items:start;">'
        + '<h4 style="margin:0;">' + adminEsc(d.name) + statusBadge + adminSourceTag(d.source) + '</h4>'
        + (dateStr ? '<span style="font-size:11px;color:var(--text-muted);white-space:nowrap;">' + dateStr + '</span>' : '')
        + '</div>'
        + '<div class="admin-meta" style="margin-top:6px;">'
        + (d.category ? '<span style="background:var(--gold-light);color:var(--gold-text);padding:2px 8px;border-radius:50px;font-size:10px;font-weight:700;">Section: ' + adminEsc(d.category) + '</span>' : '')
        + (d.location ? '<span><strong>' + t('admin.location_label') + '</strong> ' + adminEsc(d.location) + '</span>' : '')
        + (d.url ? '<span><strong>' + t('admin.url_label') + '</strong> ' + adminEsc(d.url) + '</span>' : '')
        + (d.contact_email ? '<span><strong>' + t('admin.email_label') + '</strong> ' + adminEsc(d.contact_email) + '</span>' : '')
        + '</div>'
        + (d.description ? '<p style="font-size:13px;color:var(--text-secondary);line-height:1.55;margin-bottom:10px;">' + adminEsc(d.description) + '</p>' : '')
        + '<div class="admin-actions">'
        + (isApproved ? '' : '<button class="admin-btn-approve" onclick="adminApproveListing(\'' + d.id + '\')">' + t('admin.approve') + '</button>')
        + '<button class="admin-btn-reject" onclick="adminRejectListing(\'' + d.id + '\')">' + t('admin.reject') + '</button>'
        + '</div></div>';
    }).join('');
  } catch(e) { el.innerHTML = '<div class="admin-empty">Error: ' + esc(e.message) + '</div>'; }
}

// Submission form uses display labels; the directory stores short slugs.
function _categorySlug(label) {
  var cm = (typeof catMeta !== 'undefined') && catMeta[String(label || '').toLowerCase().trim()];
  if (cm && cm.dirCat) return cm.dirCat;
  var map = {
    'waldorf & education': 'waldorf', 'biodynamic agriculture': 'biodynamic', 'esoteric studies': 'societies',
    'arts & eurythmy': 'eurythmy', 'anthroposophic medicine': 'medicine', 'community & camphill': 'camphill',
    'eldercare': 'eldercare', 'apitherapy (bee therapies)': 'apitherapy', 'apitherapy': 'apitherapy', 'online resources': 'online', 'social media': 'social_media',
    'groups & circles': 'community', 'christian community': 'christian_community', 'the christian community': 'christian_community',
    'groups & societies': 'societies', 'societies & branches': 'societies', 'podcasts & media': 'online', 'books & library': 'online'
  };   // fixed 2026-11-28: Christian Community went to 'community' and "Groups & societies" was stored as typed
  var k = String(label || '').toLowerCase().trim();
  return map[k] || k || 'community';
}

// Town-level coordinates for a new listing, or null for online groups and places too vague to pin.
async function _geocodePlace(place, category) {
  place = String(place || '').trim();
  if (!place || /online|social/i.test(category || '') || /\b(online|virtual|facebook|international|worldwide)\b/i.test(place)) return null;
  try {
    var r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(place));
    var j = await r.json();
    if (!j || !j.length || /^(continent|country|state|region|province)$/.test(j[0].addresstype || '')) return null;
    return { lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon) };
  } catch (e) {
    console.warn('approve: place lookup failed, the daily job will retry', e);
    return null;
  }
}

async function adminApproveListing(id) {
  if (!sbReady()) return;
  try {
    // Fetch the pending listing
    var { data, error } = await _sb.from('listings_pending').select('*').eq('id', id).single();
    if (error || !data) { scNotify(t('error.could_not_find_listing')); return; }
    // Insert into directory_entries
    var entry = {
      organization_name: data.name,
      category: _categorySlug(data.category),
      location: data.location || null,
      website_url: data.url || null,
      description: data.description || null,
      email: data.contact_email || null,
      status: 'approved',
      user_id: window._supabaseUser ? window._supabaseUser.id : null  // required (NOT NULL + RLS)
    };
    // Put it on the map straight away (the daily job retries anything this misses and adds a picture)
    var pin = await _geocodePlace(data.location, data.category);
    if (pin) { entry.latitude = pin.lat; entry.longitude = pin.lng; }
    var { data: dirEntry, error: insertErr } = await _sb.from('directory_entries').insert(entry).select('id').single();
    if (insertErr) { scNotify('Error adding to directory: ' + insertErr.message); return; }
    // Update status and link directory entry
    var upd = await _sb.from('listings_pending').update({ status: 'approved', directory_entry_id: dirEntry ? dirEntry.id : null }).eq('id', id);
    if (upd.error) { scNotify('Added to directory, but could not update the queue: ' + upd.error.message); }
    var card = document.getElementById('admin-listing-' + id);
    if (card) card.remove();
    // Check if empty
    if (!document.querySelector('#admin-listings-list .admin-card')) {
      document.getElementById('admin-listings-list').innerHTML = '<div class="admin-empty">' + t('admin.no_pending_listings') + '</div>';
    }
  } catch(e) { scNotify('Error: ' + e.message); }
}

async function adminRejectListing(id) {
  if (!sbReady()) return;
  if (!confirm(t('admin.confirm_reject_listing'))) return;
  try {
    // Check if there's a linked directory entry to remove
    var { data: pending } = await _sb.from('listings_pending').select('directory_entry_id').eq('id', id).single();
    if (pending && pending.directory_entry_id) {
      var del4 = await _sb.from('directory_entries').delete().eq('id', pending.directory_entry_id);
      if (del4.error) { scNotify('Error removing the directory entry: ' + del4.error.message); return; }
    }
    var rej = await _sb.from('listings_pending').update({ status: 'rejected' }).eq('id', id);
    if (rej.error) { scNotify('Error: ' + rej.error.message); return; }
    var card = document.getElementById('admin-listing-' + id);
    if (card) card.remove();
    if (!document.querySelector('#admin-listings-list .admin-card')) {
      document.getElementById('admin-listings-list').innerHTML = '<div class="admin-empty">' + t('admin.no_pending_listings') + '</div>';
    }
  } catch(e) { scNotify('Error: ' + e.message); }
}

async function loadAdminEvents() {
  var el = document.getElementById('admin-events-list');
  if (!sbReady()) { el.innerHTML = '<div class="admin-empty">' + t('error.supabase_not_connected') + '</div>'; return; }
  try {
    // New member events, already live (or private by the organizer's choice), not looked at yet (needs_review, 2026-11-04).
    // Owner 2026-11-14: events that have ended clear themselves from this list (nothing left to review).
    var nowIso = new Date().toISOString();
    await _sb.from('events').update({ needs_review: false }).eq('needs_review', true)
      .or('end_date.lt.' + nowIso + ',and(end_date.is.null,start_date.lt.' + nowIso + ')');
    var { data, error } = await _sb.from('events').select('*').eq('needs_review', true).neq('status', 'cancelled').order('created_at', { ascending: false });
    if (error) { el.innerHTML = '<div class="admin-empty">' + t('error.loading_events') + '</div>'; return; }
    if (!data || data.length === 0) { el.innerHTML = '<div class="admin-empty">' + t('admin.no_pending_events') + '</div>'; return; }
    el.innerHTML = data.map(function(d) {
      var submitDate = d.created_at ? localDate(d.created_at, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      return '<div class="admin-card" id="admin-event-' + d.id + '">'
        + '<div style="display:flex;justify-content:space-between;align-items:start;">'
        + '<h4 style="margin:0;">' + adminEsc(d.title) + adminSourceTag(d.source) + '</h4>'
        + (submitDate ? '<span style="font-size:11px;color:var(--text-muted);white-space:nowrap;">' + submitDate + '</span>' : '')
        + '</div>'
        + '<div class="admin-meta" style="margin-top:6px;">'
        + (d.event_type ? '<span style="background:var(--gold-light);color:var(--gold-text);padding:2px 8px;border-radius:50px;font-size:10px;font-weight:700;">Section: ' + adminEsc(d.event_type) + '</span>' : '')
        + (d.start_date ? '<span><strong>' + t('admin.date_label') + '</strong> ' + adminEsc(d.start_date.substring(0,10)) + '</span>' : '')
        + (d.location_name ? '<span><strong>' + t('admin.location_label') + '</strong> ' + adminEsc(d.location_name) + '</span>' : '')
        + (d.organizer_name ? '<span><strong>' + t('admin.organizer_label') + '</strong> ' + adminEsc(d.organizer_name) + '</span>' : '')
        + '</div>'
        + (d.image_url ? '<div style="margin:8px 0;"><img src="' + escUrl(d.image_url.split('#')[0]) + '" alt="" loading="lazy" style="max-width:240px;max-height:160px;border-radius:8px;border:1px solid var(--border);object-fit:cover;"></div>'
           : '<div class="admin-meta" style="margin:6px 0;">' + esc(t('admin.event_no_picture', 'No picture yet')) + '</div>')
        + (d.description ? '<p style="font-size:13px;color:var(--text-secondary);line-height:1.55;margin-bottom:10px;">' + adminEsc(d.description) + '</p>' : '')
        + '<div class="admin-actions">'
        + '<a href="/event/' + d.id + '" target="_blank" rel="noopener">' + esc(d.status === 'pending' ? t('admin.event_private', 'Private (link only): open the page') : t('admin.event_live', 'Live now: open the page')) + ' &#8599;</a> '
        + '<button class="admin-btn-approve" onclick="adminApproveEvent(\'' + d.id + '\')">' + esc(t('admin.event_seen', 'Accept')) + '</button>'
        + '<button class="admin-btn-reject" onclick="adminRejectEvent(\'' + d.id + '\')">' + esc(t('admin.event_take_down', 'Take down')) + '</button>'
        + '</div></div>';
    }).join('');
  } catch(e) { el.innerHTML = '<div class="admin-empty">Error: ' + esc(e.message) + '</div>'; }
}

// ── Admin: Pending Jobs (owner, 2026-11-22) ── jobs members post are saved as drafts (listings_guard_member);
// Approve sets them active (on the Jobs page for 90 days from now), Decline sets them expired.
async function loadAdminJobs() {
  var el = document.getElementById('admin-jobs-list');
  if (!el || !sbReady()) return;
  el.innerHTML = '<div class="admin-empty">Loading...</div>';
  var r = await _sb.from('listings').select('id, title, description, location, region, country, website_url, contact_email, contact_phone, created_at, source')
    .eq('status', 'draft').eq('category_id', 11).order('created_at', { ascending: true }).limit(100);
  if (r.error) { el.innerHTML = '<div class="admin-empty">Error: ' + esc(r.error.message) + '</div>'; return; }
  var rows = r.data || [];
  if (!rows.length) { el.innerHTML = '<div class="admin-empty">No jobs waiting. New job posts from the app show here.</div>'; return; }
  el.innerHTML = rows.map(function (d) {
    var when = d.created_at ? localDate(d.created_at, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    var place = [d.location, d.region, d.country].filter(Boolean).join(', ');
    return '<div class="admin-card" id="admin-job-' + d.id + '">'
      + '<div style="display:flex;justify-content:space-between;align-items:start;">'
      + '<h4 style="margin:0;">' + adminEsc(d.title) + adminSourceTag(d.source) + '</h4>'
      + (when ? '<span style="font-size:11px;color:var(--text-muted);white-space:nowrap;">' + when + '</span>' : '')
      + '</div>'
      + '<div class="admin-meta" style="margin-top:6px;">'
      + (place ? '<span><strong>' + t('admin.location_label') + '</strong> ' + adminEsc(place) + '</span>' : '')
      + (d.website_url ? '<span><strong>' + t('admin.url_label') + '</strong> <a href="' + escUrl(d.website_url) + '" target="_blank" rel="noopener">' + adminEsc(d.website_url) + '</a></span>' : '')
      + (d.contact_email ? '<span><strong>' + t('admin.email_label') + '</strong> ' + adminEsc(d.contact_email) + '</span>' : '')
      + (d.contact_phone ? '<span><strong>Phone:</strong> ' + adminEsc(d.contact_phone) + '</span>' : '')
      + '</div>'
      + (d.description ? '<p style="font-size:13px;color:var(--text-secondary);line-height:1.55;margin-bottom:10px;white-space:pre-line;">' + adminEsc(d.description) + '</p>' : '')
      + '<div class="admin-actions">'
      + '<button class="admin-btn-approve" onclick="adminReviewJob(\'' + d.id + '\', true)">' + t('admin.approve') + '</button>'
      + '<button class="admin-btn-reject" onclick="adminReviewJob(\'' + d.id + '\', false)">' + t('admin.reject') + '</button>'
      + '</div></div>';
  }).join('');
}

async function adminReviewJob(id, approve) {
  if (!isAdmin() || !sbReady()) return;
  var patch = approve ? { status: 'active', expires_at: new Date(Date.now() + 90 * 864e5).toISOString() } : { status: 'expired' };
  var r = await _sb.from('listings').update(patch).eq('id', id);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  var card = document.getElementById('admin-job-' + id);
  if (card) card.remove();
  scNotify(approve ? 'Job approved: it is on the Jobs page now.' : 'Job declined.');
  if (!document.querySelector('#admin-jobs-list .admin-card')) loadAdminJobs();
  checkAdminPendingCounts();
}

async function adminApproveEvent(id) {
  if (!sbReady()) return;
  try {
    // A 'pending' event is private by the organizer's choice now, so looking at it never makes it public
    var ap = await _sb.from('events').update({ needs_review: false }).eq('id', id);
    if (ap.error) { scNotify('Error: ' + ap.error.message); return; }
    // Events read from newsletters and event pages wait as 'pending' until approved: approving publishes them (2026-11-28)
    await _sb.from('events').update({ status: 'upcoming' }).eq('id', id).eq('status', 'pending')
      .or('source_event_id.like.page:*,source_event_id.like.mail:*');
    var card = document.getElementById('admin-event-' + id);
    if (card) card.remove();
    if (!document.querySelector('#admin-events-list .admin-card')) {
      document.getElementById('admin-events-list').innerHTML = '<div class="admin-empty">' + t('admin.no_pending_events') + '</div>';
    }
  } catch(e) { scNotify('Error: ' + e.message); }
}

async function adminRejectEvent(id) {
  if (!sbReady()) return;
  if (!confirm(t('admin.confirm_reject_event'))) return;
  try {
    // 'rejected' is not an allowed events.status value; 'cancelled' hides it from the public calendar.
    var rj = await _sb.from('events').update({ status: 'cancelled', needs_review: false }).eq('id', id);
    if (rj.error) { scNotify('Error: ' + rj.error.message); return; }
    var card = document.getElementById('admin-event-' + id);
    if (card) card.remove();
    if (!document.querySelector('#admin-events-list .admin-card')) {
      document.getElementById('admin-events-list').innerHTML = '<div class="admin-empty">' + t('admin.no_pending_events') + '</div>';
    }
  } catch(e) { scNotify('Error: ' + e.message); }
}

async function loadAdminMemorials() {
  var el = document.getElementById('admin-memorials-list');
  if (!sbReady()) { el.innerHTML = '<div class="admin-empty">' + t('error.supabase_not_connected') + '</div>'; return; }
  try {
    var { data, error } = await _sb.from('memorials_pending').select('*').eq('status', 'pending').order('created_at', { ascending: false });
    if (error) { el.innerHTML = '<div class="admin-empty">' + t('error.loading_memorials') + '</div>'; return; }
    if (!data || data.length === 0) { el.innerHTML = '<div class="admin-empty">' + t('admin.no_pending_memorials') + '</div>'; return; }
    el.innerHTML = data.map(function(d) {
      var photoHtml = '';
      if (d.photo_url) {
        photoHtml = '<div style="margin-bottom:10px;"><img src="' + adminEsc(d.photo_url) + '" alt="' + adminEsc(d.name) + '" style="max-width:140px;max-height:140px;border-radius:8px;border:1px solid var(--border);object-fit:cover;"></div>';
      }
      var submitDate = d.created_at ? localDate(d.created_at, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      return '<div class="admin-card" id="admin-memorial-' + d.id + '">'
        + '<div style="display:flex;justify-content:space-between;align-items:start;">'
        + '<h4 style="margin:0;">' + adminEsc(d.name) + '</h4>'
        + (submitDate ? '<span style="font-size:11px;color:var(--text-muted);white-space:nowrap;">' + submitDate + '</span>' : '')
        + '</div>'
        + '<div class="admin-meta" style="margin-top:6px;">'
        + '<span style="background:var(--gold-light);color:var(--gold-text);padding:2px 8px;border-radius:50px;font-size:10px;font-weight:700;">Section: Profiles (passed)</span>'
        + (d.years ? '<span><strong>' + t('admin.years_label') + '</strong> ' + adminEsc(d.years) + '</span>' : '')
        + (d.location ? '<span><strong>' + t('admin.location_label') + '</strong> ' + adminEsc(d.location) + '</span>' : '')
        + (d.contact_email ? '<span><strong>' + t('admin.email_label') + '</strong> ' + adminEsc(d.contact_email) + '</span>' : '')
        + '</div>'
        + photoHtml
        + (d.bio ? '<p style="font-size:13px;color:var(--text-secondary);line-height:1.55;margin-bottom:10px;">' + adminEsc(d.bio) + '</p>' : '')
        + '<div class="admin-actions">'
        + '<button class="admin-btn-approve" onclick="adminApproveMemorial(\'' + d.id + '\')">' + t('admin.approve') + '</button>'
        + '<button class="admin-btn-reject" onclick="adminRejectMemorial(\'' + d.id + '\')">' + t('admin.reject') + '</button>'
        + '</div></div>';
    }).join('');
  } catch(e) { el.innerHTML = '<div class="admin-empty">Error: ' + esc(e.message) + '</div>'; }
}

async function adminApproveMemorial(id) {
  if (!sbReady()) return;
  try {
    // Fetch the pending memorial
    var { data: mem, error: fetchErr } = await _sb.from('memorials_pending').select('*').eq('id', id).single();
    if (fetchErr || !mem) { scNotify('Error fetching memorial'); return; }
    // Insert into public memorials table
    var { error: insertErr } = await _sb.from('memorials').insert({
      name: mem.name, years: mem.years, location: mem.location,
      bio: mem.bio, photo_url: mem.photo_url, status: 'approved'
    });
    if (insertErr) { scNotify('Error approving: ' + insertErr.message); return; }
    // Remove from pending
    var del1 = await _sb.from('memorials_pending').delete().eq('id', id);
    if (del1.error) { scNotify('Approved, but could not clear it from the queue: ' + del1.error.message); }
    var card = document.getElementById('admin-memorial-' + id);
    if (card) card.remove();
    if (!document.querySelector('#admin-memorials-list .admin-card')) {
      document.getElementById('admin-memorials-list').innerHTML = '<div class="admin-empty">' + t('admin.no_pending_memorials') + '</div>';
    }
    checkAdminPendingCounts();
  } catch(e) { scNotify('Error: ' + e.message); }
}

async function adminRejectMemorial(id) {
  if (!sbReady()) return;
  if (!confirm(t('admin.confirm_reject_memorial'))) return;
  try {
    // Fetch to check for photo cleanup
    var { data: mem } = await _sb.from('memorials_pending').select('photo_url').eq('id', id).single();
    // Delete the photo from storage if it exists
    if (mem && mem.photo_url) {
      var path = mem.photo_url.split('/memorial-photos/')[1];
      if (path) await _sb.storage.from('memorial-photos').remove([decodeURIComponent(path)]);
    }
    // Delete from pending table
    var del2 = await _sb.from('memorials_pending').delete().eq('id', id);
    if (del2.error) { scNotify('Error: ' + del2.error.message); return; }
    var card = document.getElementById('admin-memorial-' + id);
    if (card) card.remove();
    if (!document.querySelector('#admin-memorials-list .admin-card')) {
      document.getElementById('admin-memorials-list').innerHTML = '<div class="admin-empty">' + t('admin.no_pending_memorials') + '</div>';
    }
    checkAdminPendingCounts();
  } catch(e) { scNotify('Error: ' + e.message); }
}

// Load admin data when admin section is shown
function initAdminPanel() {
  if (!isAdmin()) return;
  loadAdminListings();
  checkAdminPendingCounts();
}

// Pending work per Admin tab. Each count shows as a number bubble above that tab, and the
// total shows on the Admin link in the top bar. A table that is missing just counts as 0.
var ADMIN_PENDING = [
  { tab: 'listings',  table: 'listings_pending',  q: function (x) { return x.or('status.is.null,status.eq.pending'); } },
  { tab: 'events',    table: 'events',            q: function (x) { return x.eq('needs_review', true).neq('status', 'cancelled'); } },
  { tab: 'jobs',      table: 'listings',          q: function (x) { return x.eq('status', 'draft').eq('category_id', 11); } },
  { tab: 'memorials', table: 'memorials_pending', q: function (x) { return x.eq('status', 'pending'); } },
  { tab: 'liveprofiles', table: 'member_profiles', q: function (x) { return x.eq('status', 'pending'); } },
  { tab: 'reports',   table: 'reports',           q: function (x) { return x.eq('status', 'pending'); } },
  { tab: 'claims',    table: 'listing_claims',    q: function (x) { return x.eq('status', 'pending'); } },
  { tab: 'digest',    table: 'news',              q: function (x) { return x.eq('status', 'pending').contains('tags', ['weekly-digest']); } },
  { tab: 'newsq',     table: 'news',              q: function (x) { return x.eq('status', 'pending').contains('tags', ['roundup']); } },
  { tab: 'miq',       table: 'miq_articles',      q: function (x) { return x.eq('status', 'review'); } },   // MistletoeIQ blog drafts (owner, 2026-12-09)
  { tab: 'ss',        table: 'ss_articles',       q: function (x) { return x.eq('status', 'review'); } },   // Spiritual Science blog drafts (owner, 2026-12-09)
  { tab: 'outreach',  table: 'outreach_queue',    q: function (x) { return x.eq('status', 'queued'); } },
  { tab: 'ytsugg',    table: 'youtube_channels_pending', q: function (x) { return x.eq('status', 'pending'); } },
  { tab: 'xposts',    table: 'x_posts',           q: function (x) { return x.eq('status', 'draft').gte('drafted_at', new Date(Date.now() - 3 * 864e5).toISOString()); } }   // owner, 2026-12-03: a ready X post had no number; drafts older than 3 days are stale and not counted
];

async function checkAdminPendingCounts() {
  if (!sbReady()) return;
  var counts = await Promise.all(ADMIN_PENDING.map(async function (p) {
    try {
      var r = await p.q(_sb.from(p.table).select('id', { count: 'exact', head: true }));
      return r.error ? 0 : (r.count || 0);
    } catch (e) { return 0; }
  }));
  var total = 0;
  ADMIN_PENDING.forEach(function (p, i) { highlightAdminTab(p.tab, counts[i]); total += counts[i]; });
  var adminLink = document.getElementById('adminlink');
  if (!adminLink) return;
  var old = adminLink.querySelector('.admin-pending-badge');
  if (old) old.remove();
  adminLink.classList.toggle('has-pending', total > 0);
  if (total > 0) {
    var b = document.createElement('span');
    b.className = 'admin-pending-badge';
    b.textContent = total > 99 ? '99+' : total;
    b.setAttribute('aria-label', total + ' pending');
    adminLink.appendChild(b);
  }
}

function highlightAdminTab(tabName, count) {
  var btn = document.querySelector('.admin-tab[onclick*="\'' + tabName + '\'"]');
  if (!btn) return;
  var existing = btn.querySelector('.admin-pending-badge');
  if (existing) existing.remove();
  btn.classList.toggle('has-pending', count > 0);
  if (count > 0) {
    var badge = document.createElement('span');
    badge.className = 'admin-pending-badge';
    badge.textContent = count > 99 ? '99+' : count;
    badge.setAttribute('aria-label', count + ' pending');
    btn.appendChild(badge);
  }
}

// ── Outreach queue (Admin > Outreach) ──
// "Open in Gmail" opens a compose window in the signed-in admin's own Google account.
var _outreachRows = [];

async function loadAdminOutreach() {
  var el = document.getElementById('admin-outreach-list');
  if (!el || !isAdmin() || !sbReady()) return;
  var status = (document.getElementById('outreach-filter') || {}).value || 'queued';
  el.innerHTML = '<div class="admin-empty">Loading...</div>';
  var q = _sb.from('outreach_queue').select('id, entry_id, to_email, organization, country, category, subject, body, batch, status, sent_at, send_at, last_error')
    .eq('status', status);
  q = status === 'scheduled' ? q.order('send_at', { ascending: true }) : q.order('created_at', { ascending: true });
  var r = await q.limit(500);
  if (r.error) { el.innerHTML = '<div class="admin-empty">Could not load: ' + esc(r.error.message) + '</div>'; return; }
  _outreachRows = r.data || [];
  var tot = await _sb.from('outreach_queue').select('id', { count: 'exact', head: true }).eq('status', status);
  var total = Math.max((tot && tot.count) || 0, _outreachRows.length);
  if (!_outreachRows.length) { el.innerHTML = '<div class="admin-empty">Nothing ' + esc(status) + '.</div>'; return; }
  var when = function (iso) { return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var lim = { cap: 99, bulk: 85, sent: 0 };
  try { lim = await _emailLimits(); } catch (e) {}
  el.innerHTML = '<div class="adm-note">' + total + ' ' + esc(status) + (total > _outreachRows.length ? ' (showing the first ' + _outreachRows.length + ')' : '') + ' \u00b7 Emails sent today: ' + lim.sent + ' of ' + lim.cap + '. Newsletters and invites stop at ' + lim.bulk + ' a day; the rest waits for the next day.</div>'
    + (status === 'queued' ? _outreachBulkHtml(total) : '')
    + _outreachRows.map(function (o, i) {
    var gmail = 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(((window._supabaseUser || {}).email) || '0') + '&view=cm&fs=1&to=' + encodeURIComponent(o.to_email)
      + '&su=' + encodeURIComponent(o.subject) + '&body=' + encodeURIComponent(o.body);
    var acts;
    if (o.status === 'queued') {
      acts = '<label class="adm-post-meta">Send at <input type="datetime-local" id="ob-at-' + i + '" value="' + _outreachDefaultAt(i) + '"></label> '
        + '<button type="button" class="adm-btn" onclick="scheduleOutreach(' + i + ')">Approve and schedule</button> '
        + '<a class="adm-btn" href="' + escUrl(gmail) + '" target="_blank" rel="noopener">Open in Gmail</a> '
        + '<button type="button" class="adm-btn" onclick="setOutreachStatus(' + i + ', \'sent\')">Mark sent</button> '
        + '<button type="button" class="adm-btn" onclick="setOutreachStatus(' + i + ', \'skipped\')">Skip</button>';
    } else if (o.status === 'scheduled') {
      acts = '<button type="button" class="adm-btn" onclick="setOutreachStatus(' + i + ', \'queued\')">Unschedule</button>';
    } else {
      acts = '<button type="button" class="adm-btn" onclick="setOutreachStatus(' + i + ', \'queued\')">Back to queue</button>';
    }
    return '<div class="adm-post outreach-row">'
      + '<div><strong>' + esc(o.organization || o.to_email) + '</strong> <span class="adm-post-meta">' + esc([o.country, o.category, o.batch].filter(Boolean).join(' · ')) + '</span></div>'
      + '<div class="adm-post-meta">' + esc(o.to_email)
        + (o.status === 'scheduled' && o.send_at ? ' · sends ' + esc(when(o.send_at)) : '')
        + (o.sent_at ? ' · sent ' + esc(new Date(o.sent_at).toLocaleDateString()) : '')
        + (o.last_error ? ' · ' + esc(o.last_error) : '') + '</div>'
      + '<details><summary>' + esc(o.subject) + '</summary><p style="white-space:pre-wrap">' + esc(o.body) + '</p></details>'
      + '<div class="adm-post-acts">' + acts
      + (o.entry_id ? ' <a class="adm-btn" href="/listing/' + esc(o.entry_id) + '" target="_blank" rel="noopener">View listing</a>' : '')
      + '</div></div>';
  }).join('');
}

// Default send time for one row: tomorrow 10:00 local time (the owner can change it)
function _outreachDefaultAt() {
  var d = new Date(Date.now() + 864e5); d.setHours(10, 0, 0, 0);
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T10:00';
}

// "Schedule all": spread every queued email over working days, N a day between 10:00 and 16:00 local time
function _outreachBulkHtml(n) {
  var d = new Date(Date.now() + 864e5), p = function (x) { return (x < 10 ? '0' : '') + x; };
  return '<div class="adm-post outreach-bulk"><strong>Schedule all ' + n + ' queued</strong> '
    + '<label class="adm-post-meta">starting <input type="date" id="ob-start" value="' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '"></label> '
    + '<label class="adm-post-meta"><select id="ob-perday">' + [10, 20, 30, 50, 70, 100].map(function (x) { return '<option' + (x === 70 ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select> a day</label> '
    + '<label class="adm-post-meta"><input type="checkbox" id="ob-weekdays" checked> weekdays only</label> '
    + '<button type="button" class="adm-btn" onclick="scheduleAllOutreach()">Approve and schedule all</button>'
    + '<div class="adm-post-meta" id="ob-status" role="status"></div></div>';
}

async function scheduleOutreach(i) {
  var o = _outreachRows[i], v = (document.getElementById('ob-at-' + i) || {}).value;
  if (!o || !v) return;
  var at = new Date(v);
  if (isNaN(at) || at.getTime() < Date.now() - 6e4) { scNotify('Please pick a time in the future.'); return; }
  var r = await _sb.from('outreach_queue').update({ status: 'scheduled', send_at: at.toISOString(), approved_at: new Date().toISOString(), last_error: null })
    .eq('id', o.id).eq('status', 'queued');
  if (r.error) { scNotify('Could not schedule: ' + r.error.message); return; }
  scNotify('Scheduled for ' + at.toLocaleString());
  loadAdminOutreach();
  checkAdminPendingCounts();
}

async function scheduleAllOutreach() {
  var start = (document.getElementById('ob-start') || {}).value, per = parseInt((document.getElementById('ob-perday') || {}).value, 10) || 70;   // 70 a day (owner, 2026-12-02: 50 was not enough)
  var weekdays = (document.getElementById('ob-weekdays') || {}).checked, st = document.getElementById('ob-status');
  if (!start || !_outreachRows.length) return;
  // The list shows 500 at most: fetch every queued id so "all" really means all (owner, 2026-11-30: 207 were left behind)
  var ids = [], from = 0;
  while (true) {
    var pg = await _sb.from('outreach_queue').select('id').eq('status', 'queued').order('created_at', { ascending: true }).range(from, from + 999);
    if (pg.error) { scNotify('Could not load the queue: ' + pg.error.message); return; }
    ids = ids.concat((pg.data || []).map(function (x) { return x.id; }));
    if (!pg.data || pg.data.length < 1000) break;
    from += 1000;
  }
  if (!ids.length) return;
  if (!confirm('Approve all ' + ids.length + ' queued emails to send from hello@sophiacommons.org, ' + per + ' a day from ' + start + '?')) return;
  var day = new Date(start + 'T00:00:00'), done = 0, slot = 0, gap = Math.floor(6 * 60 / per);   // minutes between emails in the 10:00 to 16:00 window
  for (var i = 0; i < ids.length; i++) {
    while (weekdays && (day.getDay() === 0 || day.getDay() === 6)) day = new Date(day.getTime() + 864e5);
    var at = new Date(day.getTime()); at.setHours(10, 0, 0, 0); at = new Date(at.getTime() + slot * gap * 6e4);
    var r = await _sb.from('outreach_queue').update({ status: 'scheduled', send_at: at.toISOString(), approved_at: new Date().toISOString(), last_error: null })
      .eq('id', ids[i]).eq('status', 'queued');
    if (!r.error) done++;
    if (st) st.textContent = 'Scheduled ' + done + ' of ' + ids.length + '... (keep this page open)';
    if (++slot >= per) { slot = 0; day = new Date(day.getTime() + 864e5); }
  }
  scNotify('Scheduled ' + done + ' emails.');
  loadAdminOutreach();
  checkAdminPendingCounts();
}

async function setOutreachStatus(i, status) {
  var o = _outreachRows[i];
  if (!o) return;
  var fields = { status: status, sent_at: status === 'sent' ? new Date().toISOString() : null };
  if (status === 'queued') { fields.send_at = null; fields.approved_at = null; }
  var r = await _sb.from('outreach_queue').update(fields).eq('id', o.id);
  if (r.error) { scNotify('Could not update: ' + r.error.message); return; }
  loadAdminOutreach();
  checkAdminPendingCounts();
}

// ── REPORTS / MODERATION ──

var _currentReportFilter = 'pending';

async function loadAdminReports(statusFilter) {
  _currentReportFilter = statusFilter || 'pending';
  var el = document.getElementById('admin-reports-list');
  if (!sbReady()) { el.innerHTML = '<div class="admin-empty">Supabase not connected.</div>'; return; }

  // Update filter button active state
  document.querySelectorAll('.admin-filter-btn').forEach(function(b) { b.classList.remove('active'); });
  var activeBtn = document.querySelector('.admin-filter-btn[onclick*="' + _currentReportFilter + '"]');
  if (activeBtn) activeBtn.classList.add('active');

  try {
    var query = _sb.from('reports').select('*').order('created_at', { ascending: false });
    if (_currentReportFilter !== 'all') {
      query = query.eq('status', _currentReportFilter);
    }
    var { data, error } = await query;
    if (error) { el.innerHTML = '<div class="admin-empty">Error loading reports.</div>'; return; }
    if (!data || data.length === 0) {
      el.innerHTML = '<div class="admin-empty">No ' + (_currentReportFilter === 'all' ? '' : _currentReportFilter + ' ') + 'reports.</div>';
      return;
    }
    el.innerHTML = data.map(function(r) {
      var typeIcon = { listing: '&#128230;', event: '&#128197;', news: '&#128240;', directory: '&#128205;' };
      var statusColor = { pending: 'var(--gold)', reviewed: 'var(--info)', resolved: 'var(--sage)' };
      var statusBadge = '<span style="display:inline-block;padding:2px 8px;border-radius:50px;font-size:10px;font-weight:700;background:' + (statusColor[r.status] || 'var(--text-muted)') + ';color:#fff;">' + (r.status || 'pending') + '</span>';
      var date = localDate(r.created_at, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

      var actions = '';
      if (r.status === 'pending') {
        actions = '<button class="admin-btn-approve" onclick="updateReportStatus(\'' + r.id + '\', \'reviewed\')">Mark Reviewed</button>'
          + '<button class="admin-btn-reject" onclick="updateReportStatus(\'' + r.id + '\', \'resolved\')">Resolve</button>'
          + '<button class="admin-btn-reject" onclick="dismissReport(\'' + r.id + '\')" style="background:var(--muted-bg);color:var(--text-secondary);">Dismiss</button>';
      } else if (r.status === 'reviewed') {
        actions = '<button class="admin-btn-approve" onclick="updateReportStatus(\'' + r.id + '\', \'resolved\')">Resolve</button>';
      }

      return '<div class="admin-card" id="report-' + r.id + '">'
        + '<div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:8px;">'
        + '<div>'
        + '<span style="font-size:16px;">' + (typeIcon[r.item_type] || '') + '</span> '
        + '<strong style="font-size:13px;">' + adminEsc(r.item_type) + '</strong> '
        + statusBadge
        + '</div>'
        + '<span style="font-size:11px;color:var(--text-muted);">' + date + '</span>'
        + '</div>'
        + '<p style="font-size:13px;color:var(--text-secondary);margin-bottom:6px;"><strong>Reason:</strong> ' + adminEsc(r.reason) + '</p>'
        + (r.details ? '<p style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">' + adminEsc(r.details) + '</p>' : '')
        + '<div style="display:flex;gap:6px;align-items:center;">'
        + '<button style="font-size:11px;padding:3px 10px;background:var(--surface);border:1px solid var(--border);border-radius:50px;cursor:pointer;color:var(--gold-text);font-weight:600;" onclick="viewReportedItem(\'' + escJs(r.item_type) + '\', \'' + escJs(r.item_id) + '\')">View Item</button>'
        + actions
        + '</div>'
        + '</div>';
    }).join('');
  } catch (e) { el.innerHTML = '<div class="admin-empty">Error: ' + esc(e.message) + '</div>'; }
}

function filterReports(status) { loadAdminReports(status); }

async function updateReportStatus(reportId, newStatus) {
  if (!sbReady()) return;
  try {
    var { error } = await _sb.from('reports').update({ status: newStatus }).eq('id', reportId);
    if (error) { scNotify('Error updating report: ' + error.message); return; }
    loadAdminReports(_currentReportFilter);
  } catch (e) { scNotify('Error: ' + e.message); }
}

async function dismissReport(reportId) {
  if (!confirm('Dismiss this report? It will be marked as resolved.')) return;
  await updateReportStatus(reportId, 'resolved');
}

async function viewReportedItem(itemType, itemId) {
  if (itemType === 'channel_review') {
    var r = await _sb.from('channel_reviews').select('channel_slug').eq('id', itemId).maybeSingle();
    if (r.data) { showSec('podcasts'); openChannel(r.data.channel_slug); }
    else scNotify('That review no longer exists.');
    return;
  }
  showDetail(itemType, itemId);
}

// ── NEWSLETTER SEND ──

var _newsletterSubscriberCount = 0;

async function loadNewsletterSubscriberCount() {
  var el = document.getElementById('newsletter-subscriber-count');
  if (!sbReady()) { el.textContent = t('error.supabase_not_connected'); return; }
  try {
    var { count, error } = await _sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('confirmed', true).is('unsubscribed_at', null);
    if (error) { el.textContent = t('error.loading_subscriber_count'); return; }
    _newsletterSubscriberCount = count || 0;
    el.innerHTML = '<strong>' + _newsletterSubscriberCount + '</strong> confirmed subscriber' + (_newsletterSubscriberCount !== 1 ? 's' : '') + ' will receive this email.';
  } catch(e) {
    el.textContent = 'Error: ' + e.message;
  }
}

async function sendNewsletter() {
  if (!isAdmin()) { scNotify(t('error.admin_required')); return; }
  if (!sbReady()) { scNotify(t('error.supabase_not_connected')); return; }

  var subject = (document.getElementById('newsletter-subject').value || '').trim();
  var htmlContent = (document.getElementById('newsletter-html').value || '').trim();

  if (!subject) { scNotify(t('error.enter_subject')); return; }
  if (!htmlContent) { scNotify(t('error.enter_html')); return; }

  if (_newsletterSubscriberCount === 0) {
    scNotify(t('error.no_subscribers'));
    return;
  }

  if (!confirm(t('admin.newsletter_confirm').replace('{count}', _newsletterSubscriberCount).replace('{subject}', subject))) {
    return;
  }

  var btn = document.getElementById('newsletter-send-btn');
  var statusEl = document.getElementById('newsletter-status');
  var resultEl = document.getElementById('newsletter-result');

  btn.disabled = true;
  btn.textContent = t('admin.newsletter_sending');
  statusEl.textContent = t('admin.newsletter_please_wait');
  resultEl.style.display = 'none';

  try {
    var { data: { session } } = await _sb.auth.getSession();
    if (!session || !session.access_token) {
      throw new Error(t('error.no_active_session'));
    }

    var response = await fetch(SUPABASE_URL + '/functions/v1/send-newsletter', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + session.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ subject: subject, html_content: htmlContent }),
    });

    var result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Server returned ' + response.status);
    }

    resultEl.style.display = 'block';
    resultEl.className = 'newsletter-result newsletter-result-success';
    resultEl.innerHTML = '<strong>' + t('admin.newsletter_success') + '</strong><br>'
      + t('admin.newsletter_sent_stats').replace('{sent}', result.sent).replace('{failed}', result.failed).replace('{total}', result.total);

    if (result.errors && result.errors.length > 0) {
      resultEl.className = 'newsletter-result newsletter-result-warning';
      resultEl.innerHTML += '<br><br><strong>' + t('admin.newsletter_errors') + '</strong><br>'
        + result.errors.map(function(e) { return adminEsc(e.email) + ': ' + adminEsc(e.error); }).join('<br>');
    }

    statusEl.textContent = '';
  } catch(e) {
    resultEl.style.display = 'block';
    resultEl.className = 'newsletter-result newsletter-result-error';
    resultEl.innerHTML = '<strong>' + t('admin.newsletter_failed') + '</strong><br>' + adminEsc(e.message);
    statusEl.textContent = '';
  } finally {
    btn.disabled = false;
    btn.textContent = t('admin.newsletter_send_btn');
  }
}

// ══════════════════════════════════════════
//  COMMENTS SYSTEM
//  Threaded comments with upvotes/downvotes
// ══════════════════════════════════════════

var _activeReplyForm = null;

function _timeAgo(dateStr) {
  var diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
  return localDate(dateStr, { month: 'short', day: 'numeric', year: 'numeric' });
}

function _buildCommentTree(comments) {
  var map = {}, roots = [];
  comments.forEach(function(c) { c.children = []; map[c.id] = c; });
  comments.forEach(function(c) {
    if (c.parent_id && map[c.parent_id]) {
      map[c.parent_id].children.push(c);
    } else {
      roots.push(c);
    }
  });
  return roots;
}

function _renderComment(c, depth, postType, postId) {
  var depthClass = depth > 0 ? ' depth-' + Math.min(depth, 2) : '';
  var isOwn = window._supabaseUser && window._supabaseUser.id === c.user_id;

  if (c.is_deleted) {
    return '<div class="comment comment-deleted' + depthClass + '" id="comment-' + c.id + '">'
      + '<div class="comment-body">[comment deleted]</div>'
      + _renderChildren(c.children, depth + 1, postType, postId)
      + '</div>';
  }

  var upClass = c.user_vote === 1 ? ' active-up' : '';
  var downClass = c.user_vote === -1 ? ' active-down' : '';

  var actions = '<div class="comment-actions">'
    + '<button class="comment-vote-btn' + upClass + '" onclick="voteComment(\'' + c.id + '\', 1, \'' + postType + '\', \'' + postId + '\')" title="Upvote">&#9650;</button>'
    + '<span class="comment-score" id="score-' + c.id + '">' + (c.vote_score || 0) + '</span>'
    + '<button class="comment-vote-btn' + downClass + '" onclick="voteComment(\'' + c.id + '\', -1, \'' + postType + '\', \'' + postId + '\')" title="Downvote">&#9660;</button>';

  if (signedIn) {
    actions += '<button onclick="showReplyForm(\'' + c.id + '\', \'' + postType + '\', \'' + postId + '\')">Reply</button>';
  }
  if (isOwn) {
    actions += '<button onclick="editComment(\'' + c.id + '\')">Edit</button>';
    actions += '<button onclick="deleteComment(\'' + c.id + '\', \'' + postType + '\', \'' + postId + '\')">Delete</button>';
  } else if (isAdmin()) {
    actions += '<button onclick="deleteComment(\'' + c.id + '\', \'' + postType + '\', \'' + postId + '\')" style="color:var(--error);">Delete</button>';
  }
  actions += '</div>';

  return '<div class="comment' + depthClass + '" id="comment-' + c.id + '">'
    + '<div class="comment-header">'
    + '<span class="comment-username">' + esc(c.username) + '</span>'
    + '<span>' + _timeAgo(c.created_at) + '</span>'
    + (c.is_edited ? '<span class="comment-edited">(edited)</span>' : '')
    + '</div>'
    + '<div class="comment-body" id="comment-body-' + c.id + '">' + esc(c.content) + '</div>'
    + actions
    + '<div id="reply-slot-' + c.id + '"></div>'
    + _renderChildren(c.children, depth + 1, postType, postId)
    + '</div>';
}

function _renderChildren(children, depth, postType, postId) {
  if (!children || !children.length) return '';
  return children.map(function(child) {
    return _renderComment(child, depth, postType, postId);
  }).join('');
}

function renderCommentsSection(postType, postId) {
  return '<div class="comments-section" id="comments-section">'
    + '<h3 id="comments-heading">Comments</h3>'
    + '<div id="comments-list"><div style="color:var(--text-muted);font-size:13px;">Loading comments...</div></div>'
    + '<div id="comment-compose-root"></div>'
    + '</div>';
}

async function _loadCommentsFallback(postType, postId) {
  try {
    var res = await _sb.from('comments')
      .select('id, parent_id, user_id, content, is_edited, is_deleted, created_at, updated_at')
      .eq('post_type', postType).eq('post_id', postId)
      .order('created_at', { ascending: true });
    if (res.error) return null;
    var rows = res.data || [];
    var ids = rows.map(function(r) { return r.user_id; }).filter(function(v, i, a) { return v && a.indexOf(v) === i; });
    var names = {};
    if (ids.length) {
      var pr = await _sb.from('profiles').select('id, username, full_name').in('id', ids);
      (pr.data || []).forEach(function(p) { names[p.id] = p.username || p.full_name || 'member'; });
    }
    return rows.map(function(r) {
      return Object.assign({}, r, { username: names[r.user_id] || 'member', vote_score: 0, user_vote: null });
    });
  } catch (e) { return null; }
}

async function loadComments(postType, postId) {
  var listEl = document.getElementById('comments-list');
  var composeEl = document.getElementById('comment-compose-root');
  if (!listEl) return;

  var section = document.getElementById('comments-section');
  if (section) { section.dataset.postType = postType; section.dataset.postId = postId; }

  if (!sbReady()) {
    listEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">Comments unavailable.</div>';
    return;
  }

  var userId = window._supabaseUser ? window._supabaseUser.id : null;

  try {
    var { data, error } = await _sb.rpc('get_comments_with_votes', {
      p_post_type: postType,
      p_post_id: postId,
      p_user_id: userId
    });

    if (error) {
      // Live DB: the RPC fails with "permission denied for table users" (it joins auth.users
      // without SECURITY DEFINER). Read the comments table directly so threads still work.
      console.warn('get_comments_with_votes failed, using fallback:', error.message);
      data = await _loadCommentsFallback(postType, postId);
    }

    var heading = document.getElementById('comments-heading');
    if (heading) heading.textContent = 'Comments (' + (data ? data.length : 0) + ')';

    if (data === null) {
      listEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">Comments are temporarily unavailable.</div>';
    } else if (data.length === 0) {
      listEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">No comments yet. Be the first to share your thoughts.</div>';
    } else {
      var tree = _buildCommentTree(data);
      listEl.innerHTML = '<div class="comment-thread">'
        + tree.map(function(c) { return _renderComment(c, 0, postType, postId); }).join('')
        + '</div>';
    }

    if (composeEl) {
      if (signedIn) {
        composeEl.innerHTML = '<div class="comment-compose">'
          + '<textarea id="comment-new-text" placeholder="Share your thoughts..." maxlength="2000" oninput="_updateCharCount(this, \'comment-new-chars\')"></textarea>'
          + '<div class="comment-char-count" id="comment-new-chars">0 / 2000</div>'
          + '<div class="comment-compose-actions">'
          + '<button class="comment-btn-submit" id="comment-submit-btn" onclick="submitComment(\'' + postType + '\', \'' + postId + '\', null)">Comment</button>'
          + '</div></div>';
      } else {
        composeEl.innerHTML = '<div class="comment-signin-prompt"><a href="#" onclick="openModal();return false;">Sign in</a> to join the discussion.</div>';
      }
    }
  } catch (e) {
    console.warn('Comments load error:', e);
    listEl.innerHTML = '';
  }
}

function _updateCharCount(textarea, countId) {
  var el = document.getElementById(countId);
  if (!el) return;
  var len = textarea.value.length;
  el.textContent = len + ' / 2000';
  el.className = 'comment-char-count' + (len > 2000 ? ' over' : '');
}

async function submitComment(postType, postId, parentId) {
  if (!signedIn) { openModal(); return; }
  if (!sbReady()) return;

  var textareaId = parentId ? 'reply-text-' + parentId : 'comment-new-text';
  var textarea = document.getElementById(textareaId);
  if (!textarea) return;
  var content = textarea.value.trim();
  if (!content || content.length > 2000) return;

  var btnId = parentId ? 'reply-submit-' + parentId : 'comment-submit-btn';
  var btn = document.getElementById(btnId);
  if (btn) { btn.disabled = true; btn.textContent = 'Posting...'; }

  try {
    var row = {
      post_type: postType,
      post_id: postId,
      user_id: window._supabaseUser.id,
      content: content
    };
    if (parentId) row.parent_id = parentId;

    var { error } = await _sb.from('comments').insert(row);
    if (error) { scNotify('Error posting comment: ' + error.message); return; }

    await loadComments(postType, postId);
  } catch (e) {
    scNotify('Error: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = parentId ? 'Reply' : 'Comment'; }
  }
}

function showReplyForm(commentId, postType, postId) {
  if (_activeReplyForm) {
    var old = document.getElementById('reply-slot-' + _activeReplyForm);
    if (old) old.innerHTML = '';
  }
  _activeReplyForm = commentId;

  var slot = document.getElementById('reply-slot-' + commentId);
  if (!slot) return;
  slot.innerHTML = '<div class="comment-inline-form comment-compose">'
    + '<textarea id="reply-text-' + commentId + '" placeholder="Write a reply..." maxlength="2000" oninput="_updateCharCount(this, \'reply-chars-' + commentId + '\')"></textarea>'
    + '<div class="comment-char-count" id="reply-chars-' + commentId + '">0 / 2000</div>'
    + '<div class="comment-compose-actions">'
    + '<button class="comment-btn-cancel" onclick="cancelReply(\'' + commentId + '\')">Cancel</button>'
    + '<button class="comment-btn-submit" id="reply-submit-' + commentId + '" onclick="submitComment(\'' + postType + '\', \'' + postId + '\', \'' + commentId + '\')">Reply</button>'
    + '</div></div>';
  setTimeout(function() { var t = document.getElementById('reply-text-' + commentId); if (t) t.focus(); }, 50);
}

function cancelReply(commentId) {
  var slot = document.getElementById('reply-slot-' + commentId);
  if (slot) slot.innerHTML = '';
  _activeReplyForm = null;
}

function editComment(commentId) {
  var bodyEl = document.getElementById('comment-body-' + commentId);
  if (!bodyEl) return;
  var currentText = bodyEl.textContent;

  bodyEl.innerHTML = '<div class="comment-compose comment-inline-form">'
    + '<textarea id="edit-text-' + commentId + '" maxlength="2000" oninput="_updateCharCount(this, \'edit-chars-' + commentId + '\')">' + esc(currentText) + '</textarea>'
    + '<div class="comment-char-count" id="edit-chars-' + commentId + '">' + currentText.length + ' / 2000</div>'
    + '<div class="comment-compose-actions">'
    + '<button class="comment-btn-cancel" onclick="cancelEdit(\'' + commentId + '\')">Cancel</button>'
    + '<button class="comment-btn-submit" onclick="saveEdit(\'' + commentId + '\')">Save</button>'
    + '</div></div>';
  setTimeout(function() { var t = document.getElementById('edit-text-' + commentId); if (t) t.focus(); }, 50);
}

function cancelEdit(commentId) {
  var section = document.getElementById('comments-section');
  if (section && section.dataset.postType && section.dataset.postId) {
    loadComments(section.dataset.postType, section.dataset.postId);
  }
}

async function saveEdit(commentId) {
  if (!sbReady()) return;
  var textarea = document.getElementById('edit-text-' + commentId);
  if (!textarea) return;
  var content = textarea.value.trim();
  if (!content || content.length > 2000) return;

  try {
    var { error } = await _sb.from('comments').update({ content: content, is_edited: true }).eq('id', commentId);
    if (error) { scNotify('Error saving edit: ' + error.message); return; }

    var section = document.getElementById('comments-section');
    if (section && section.dataset.postType && section.dataset.postId) {
      await loadComments(section.dataset.postType, section.dataset.postId);
    }
  } catch (e) { scNotify('Error: ' + e.message); }
}

async function deleteComment(commentId, postType, postId) {
  if (!confirm('Delete this comment?')) return;
  if (!sbReady()) return;

  try {
    var { error } = await _sb.from('comments').update({ is_deleted: true, content: '' }).eq('id', commentId);
    if (error) { scNotify('Error deleting comment: ' + error.message); return; }
    await loadComments(postType, postId);
  } catch (e) { scNotify('Error: ' + e.message); }
}

async function voteComment(commentId, vote, postType, postId) {
  if (!signedIn) { openModal(); return; }
  if (!sbReady()) return;

  var userId = window._supabaseUser.id;

  try {
    var { data: existing } = await _sb.from('comment_votes')
      .select('id, vote').eq('comment_id', commentId).eq('user_id', userId).single();

    if (existing) {
      if (existing.vote === vote) {
        await _sb.from('comment_votes').delete().eq('id', existing.id);
      } else {
        await _sb.from('comment_votes').update({ vote: vote }).eq('id', existing.id);
      }
    } else {
      await _sb.from('comment_votes').insert({ comment_id: commentId, user_id: userId, vote: vote });
    }

    await loadComments(postType, postId);
  } catch (e) { console.warn('Vote error:', e); }
}

// ── VIEW TRACKING ──
var _viewedItems = {};
function _trackView(type, id) {
  if (!sbReady()) return;
  var key = type + ':' + id;
  if (_viewedItems[key]) return; // only once per session
  _viewedItems[key] = true;
  // Supabase query builders are thenables without .catch(); calling .catch() threw and
  // turned every first detail view into "Not Found". Use .then(ok, fail) and never throw.
  function noop() {}
  try {
    if (type === 'listing') {
      _sb.rpc('increment_view_count', { listing_id: id }).then(noop, noop);
    }
    // For directory, events, news - log to analytics table if it exists
    _sb.from('view_logs').insert({ item_type: type, item_id: id }).then(noop, noop);
  } catch (e) {}
}

// ── CONTENT REPORTING / FLAGGING ──
function openReportModal(itemType, itemId) {
  if (!signedIn) { openModal(); return; }
  var modal = document.getElementById('report-modal');
  if (!modal) return;
  modal.style.display = 'flex';
  setTimeout(function() { var r = document.getElementById('report-reason'); if (r) r.focus(); }, 50);
  document.getElementById('report-item-type').value = itemType;
  document.getElementById('report-item-id').value = itemId;
  document.getElementById('report-reason').value = '';
  document.getElementById('report-details').value = '';
  document.getElementById('report-status').style.display = 'none';
}

function closeReportModal() {
  var modal = document.getElementById('report-modal');
  if (modal) modal.style.display = 'none';
}

async function submitReport() {
  if (!sbReady() || !signedIn) return;
  var itemType = document.getElementById('report-item-type').value;
  var itemId = document.getElementById('report-item-id').value;
  var reason = document.getElementById('report-reason').value;
  var details = (document.getElementById('report-details').value || '').trim();
  var statusEl = document.getElementById('report-status');

  if (!reason) {
    statusEl.textContent = t('report.select_reason');
    statusEl.className = 'report-status report-status-error';
    statusEl.style.display = 'block';
    return;
  }

  var btn = document.getElementById('report-submit-btn');
  btn.disabled = true;
  btn.textContent = t('report.submitting');

  try {
    var uid = window._supabaseUser ? window._supabaseUser.id : null;
    if (!uid) throw new Error('Not authenticated');
    var { error } = await _sb.from('reports').insert({
      reporter_id: uid,
      item_type: itemType,
      item_id: itemId,
      reason: reason,
      details: details || null
    });
    if (error) throw error;
    statusEl.textContent = t('report.success');
    statusEl.className = 'report-status report-status-success';
    statusEl.style.display = 'block';
    setTimeout(closeReportModal, 2000);
  } catch(e) {
    statusEl.textContent = t('report.error') + ': ' + e.message;
    statusEl.className = 'report-status report-status-error';
    statusEl.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = t('report.submit_btn');
  }
}

// ── MARKETPLACE / CLASSIFIEDS ──
var _marketplaceData = [];
var _marketplaceFilter = 'all';

async function loadMarketplace() {
  if (!sbReady()) return;
  try {
    var { data, error } = await _sb.from('listings')
      .select('*, profiles(username), categories(name,slug)')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error && data) {
      _marketplaceData = data;
      renderMarketplace();
    }
  } catch(e) { console.warn('Marketplace load error:', e); }
}

function filterMarketplace(type) {
  _marketplaceFilter = type;
  document.querySelectorAll('.mp-filter-btn').forEach(function(b) { b.classList.remove('active'); });
  var activeBtn = document.querySelector('.mp-filter-btn[data-filter="' + type + '"]');
  if (activeBtn) activeBtn.classList.add('active');
  renderMarketplace();
}

function renderMarketplace() {
  var container = document.getElementById('marketplace-listings');
  if (!container) return;
  var items = _marketplaceFilter === 'all' ? _marketplaceData : _marketplaceData.filter(function(l) { return l.listing_type === _marketplaceFilter; });

  if (items.length === 0) {
    container.innerHTML = '<div class="mp-empty"><div style="font-size:28px;margin-bottom:8px;">&#128722;</div><div>' + t('marketplace.no_listings') + '</div></div>';
    return;
  }

  container.innerHTML = items.map(function(l) {
    var typeLabel = {for_sale: t('marketplace.type_for_sale'), wanted: t('marketplace.type_wanted'), offering: t('marketplace.type_offering'), seeking: t('marketplace.type_seeking'), announcement: t('marketplace.type_announcement')};
    var typeCls = 'mp-type-' + l.listing_type;
    var price = l.price ? ('$' + Number(l.price).toFixed(2)) : '';
    var poster = (l.profiles && l.profiles.username) ? l.profiles.username : t('marketplace.anonymous');
    var catName = (l.categories && l.categories.name) ? l.categories.name : '';
    var loc = [l.location, l.country].filter(Boolean).join(', ');
    var ago = _timeAgo(l.created_at);
    var views = l.view_count || 0;

    return '<div class="mp-card" onclick="showDetail(\'listing\',\'' + l.id + '\')">'
      + '<div class="mp-card-header">'
      + '<span class="mp-type ' + typeCls + '">' + (typeLabel[l.listing_type] || l.listing_type) + '</span>'
      + (price ? '<span class="mp-price">' + esc(price) + '</span>' : '')
      + '</div>'
      + '<h4 class="mp-title">' + esc(l.title) + '</h4>'
      + '<p class="mp-desc">' + esc((l.description || '').substring(0, 120)) + (l.description && l.description.length > 120 ? '...' : '') + '</p>'
      + '<div class="mp-meta">'
      + (catName ? '<span>' + esc(catName) + '</span>' : '')
      + (loc ? '<span>&#128205; ' + esc(loc) + '</span>' : '')
      + '<span>' + esc(poster) + ' &middot; ' + ago + '</span>'
      + '<span>' + views + ' ' + t('marketplace.views') + '</span>'
      + '</div></div>';
  }).join('');
}

function renderListingDetail(d) {
  var typeLabel = {for_sale: t('marketplace.type_for_sale'), wanted: t('marketplace.type_wanted'), offering: t('marketplace.type_offering'), seeking: t('marketplace.type_seeking'), announcement: t('marketplace.type_announcement')};
  var price = d.price ? ('$' + Number(d.price).toFixed(2)) : '';
  var poster = (d.profiles && d.profiles.username) ? d.profiles.username : t('marketplace.anonymous');
  var catName = (d.categories && d.categories.name) ? d.categories.name : '';
  var loc = [d.location, d.region, d.country].filter(Boolean).join(', ');
  var tags = (d.tags || []).filter(function(tg) { return tg !== 'featured'; }).map(function(tg) { return '<span class="detail-badge category">' + esc(tg) + '</span>'; }).join('');

  var actions = '';
  if (d.website_url) actions += '<a class="btn-primary-detail" href="' + escUrl(d.website_url) + '" target="_blank">' + t('detail.visit_website') + ' &#8599;</a>';
  if (d.contact_email) actions += '<a class="btn-secondary-detail" href="mailto:' + esc(d.contact_email) + '">' + t('detail.contact') + ' &#9993;</a>';
  if (d.contact_phone) actions += '<a class="btn-secondary-detail" href="tel:' + esc(d.contact_phone) + '">' + t('detail.call') + ' &#9742;</a>';

  var reportBtn = signedIn ? '<button class="btn-report" onclick="event.stopPropagation();openReportModal(\'listing\',\'' + d.id + '\')">' + t('report.flag_btn') + '</button>' : '';
  var featBtn = isAdmin() && d.category_id === JOBS_CAT_ID
    ? '<button type="button" class="claim-btn job-feat-btn" onclick="toggleFeaturedJob(\'' + escJs(d.id) + '\',this)">'
      + esc((d.tags || []).indexOf('featured') >= 0 ? t('jobs.unfeature', 'Remove from the home page') : t('jobs.feature', 'Feature on the home page')) + '</button>'
    : '';

  return '<div class="detail-card">'
    + '<div class="detail-header">'
    + '<h1>' + esc(d.title) + '</h1>'
    + '<div class="detail-badges">'
    + '<span class="detail-badge mp-type mp-type-' + d.listing_type + '">' + (typeLabel[d.listing_type] || d.listing_type) + '</span>'
    + (price ? '<span class="detail-badge" style="background:var(--gold);color:var(--on-gold);">' + esc(price) + '</span>' : '')
    + tags + '</div>'
    + (actions ? '<div class="detail-actions">' + actions + '</div>' : '')
    + '</div>'
    + '<div class="detail-body">' + esc(d.description || t('detail.no_description')) + '</div>'
    + '<div class="detail-sidebar"><h4>' + t('detail.quick_facts') + '</h4>'
    + '<p><strong>' + t('marketplace.posted_by') + ':</strong> ' + esc(poster) + '</p>'
    + (catName ? '<p><strong>' + t('detail.category') + ':</strong> ' + esc(catName) + '</p>' : '')
    + (loc ? '<p><strong>' + t('detail.location') + ':</strong> ' + esc(loc) + '</p>' : '')
    + '<p><strong>' + t('marketplace.views') + ':</strong> ' + (d.view_count || 0) + '</p>'
    + '<p><strong>' + t('marketplace.posted') + ':</strong> ' + localDate(d.created_at, {month:'short',day:'numeric',year:'numeric'}) + '</p>'
    + '<p><strong>' + t('marketplace.expires') + ':</strong> ' + localDate(d.expires_at, {month:'short',day:'numeric',year:'numeric'}) + '</p>'
    + reportBtn + featBtn
    + '</div>'
    + renderCommentsSection('listing', d.id)
    + '</div>';
}

function showSubmitListingForm() {
  if (!signedIn) { openModal(); return; }
  var overlay = document.getElementById('listing-submit-overlay');
  if (overlay) overlay.style.display = 'flex';
}

function closeListingForm() {
  var overlay = document.getElementById('listing-submit-overlay');
  if (overlay) overlay.style.display = 'none';
}

async function submitClassifiedListing() {
  if (!sbReady() || !signedIn) return;
  var title = (document.getElementById('cl-title').value || '').trim();
  var desc = (document.getElementById('cl-desc').value || '').trim();
  var listingType = document.getElementById('cl-type').value;
  var price = (document.getElementById('cl-price').value || '').trim();
  var location = (document.getElementById('cl-location').value || '').trim();
  var country = (document.getElementById('cl-country').value || '').trim();
  var contactEmail = (document.getElementById('cl-email').value || '').trim();
  var tags = (document.getElementById('cl-tags').value || '').trim();

  if (!title || !desc || !listingType) {
    scNotify(t('marketplace.error_required'));
    return;
  }

  var uid = window._supabaseUser ? window._supabaseUser.id : null;
  if (!uid) { scNotify(t('error.not_authenticated')); return; }

  try {
    var { error } = await _sb.from('listings').insert({
      user_id: uid,
      category_id: 1,
      title: title,
      description: desc,
      listing_type: listingType,
      price: price ? parseFloat(price) : null,
      location: location || null,
      country: country || null,
      contact_email: contactEmail || null,
      tags: tags ? tags.split(',').map(function(t) { return t.trim(); }) : []
    });
    if (error) throw error;
    document.getElementById('cl-success').style.display = 'block';
    setTimeout(function() { closeListingForm(); document.getElementById('cl-success').style.display = 'none'; }, 2500);
    loadMarketplace();
  } catch(e) {
    scNotify(t('marketplace.error_submit') + ': ' + e.message);
  }
}

// ── PODCASTS & MEDIA (enhanced) ──
var podcastData = {
  podcasts: [
    {title:'ASA Official Podcast', url:'https://anthroposophy.org/podcast/', platform:'Spotify / RSS', desc:'Official podcast of the Anthroposophical Society in America. Interviews, lectures, and community highlights.', lang:'EN', verified:true},
    {title:'Goetheanum Podcast', url:'https://goetheanum.transistor.fm/', platform:'Transistor', desc:'News and perspectives from the Goetheanum in Dornach, Switzerland.', lang:'EN/DE', verified:true},
    {title:'Inner Work Path: Lisa Romero', url:'https://www.innerworkpath.com/category/podcast/', platform:'Australia', desc:'Guided meditations and inner development exercises rooted in anthroposophy.', lang:'EN', verified:true},
    {title:'Rudolf Steiner Audio Podcast', url:'https://rudolfsteiner.podbean.com/', platform:'Podbean', desc:'Audio readings of Rudolf Steiner lectures and written works. Free access.', lang:'EN', verified:true},
    {title:'New Thinking Allowed', url:'https://newthinkingallowed.org/rudolf-steiner-anthroposophy/', platform:'Video', desc:'Jeffrey Mishlove interviews scholars and practitioners on anthroposophy and spiritual science.', lang:'EN', verified:true},
    {title:'Anthroposophy on Spotify', url:'https://open.spotify.com/show/0M4QfnyYevp54XnlERAPTf', platform:'Spotify', desc:'Curated playlists and episodes exploring anthroposophical themes.', lang:'EN', verified:true}
  ],
  video: [
    {title:'Goetheanum TV', url:'https://goetheanum.tv', platform:'Streaming', desc:'Live and recorded events from the Goetheanum world center.', lang:'DE/EN', verified:true},
    {title:'Das Goetheanum Weekly', url:'https://dasgoetheanum.com/en', platform:'Online', desc:'Weekly digital magazine covering anthroposophical news and culture.', lang:'DE/EN', verified:true},
    {title:'ASA YouTube Channel', url:'https://www.youtube.com/@AnthroposophyUSA', platform:'YouTube', desc:'Video lectures, conferences, and community events from ASA.', lang:'EN', verified:true},
    {title:'Anthroposophy.Social', url:'https://anthroposophysocial.com', platform:'Platform', desc:'Community platform for anthroposophical discussions and media sharing.', lang:'EN', verified:true},
    {title:'Goetheanum Studium - Instagram', url:'https://www.instagram.com/goetheanum_studium/', platform:'Instagram', desc:'Visual insights into studies and events at the Goetheanum.', lang:'DE/EN', verified:true},
    {title:'ASA Facebook Page', url:'https://www.facebook.com/AnthroposophyUSA/', platform:'Facebook', desc:'Official ASA page with event announcements and community news.', lang:'EN', verified:true},
    {title:'Anthroposophy Community Group', url:'https://www.facebook.com/groups/anthroposophy/', platform:'Facebook', desc:'Global discussion group for anthroposophical topics and questions.', lang:'EN', verified:true},
    {title:'Rudolf Steiner Archive - Facebook', url:'https://www.facebook.com/RudolfSteinerArchive/', platform:'Facebook', desc:'Updates from the Rudolf Steiner Archive in Interlochen, MI.', lang:'EN', verified:true}
  ],
  x: [
    {title:"Goetheanum (Deutsch)", url:'https://x.com/goetheanum', platform:'X', desc:"Goetheanum and the General Anthroposophical Society, Dornach.", lang:'DE', verified:true},
    {title:"Goetheanum (English)", url:'https://x.com/GoetheanumEN', platform:'X', desc:"English account of the Goetheanum and the School of Spiritual Science.", lang:'EN', verified:true},
    {title:"Das Goetheanum (weekly)", url:'https://x.com/dasgoetheanum', platform:'X', desc:"The weekly magazine Das Goetheanum.", lang:'DE', verified:true},
    {title:"Rudolf Steiner Archive", url:'https://x.com/SteinerLibrary', platform:'X', desc:"Updates from rsarchive.org, the free online Steiner library.", lang:'EN', verified:true},
    {title:"Rudolf Steiner Press", url:'https://x.com/RudolfSteinerPr', platform:'X', desc:"UK publisher of Steiner's works in English.", lang:'EN', verified:true},
    {title:"SteinerBooks", url:'https://x.com/SteinerBooks', platform:'X', desc:"US publisher of Steiner's Collected Works and anthroposophical books.", lang:'EN', verified:true},
    {title:"Info3", url:'https://x.com/Info3Verlag', platform:'X', desc:"Info3, independent German magazine on anthroposophy.", lang:'DE', verified:true},
    {title:"Anthromedia", url:'https://x.com/anthromedia', platform:'X', desc:"Anthroposophy internet portal.", lang:'DE/EN', verified:true},
    {title:"Rudolf Steiner (Freedom Cards)", url:'https://x.com/rudolfsteiner', platform:'X', desc:"Philosophy of Freedom study cards project.", lang:'EN', verified:true},
    {title:"Anthroposophy (Freedom Cards)", url:'https://x.com/anthroposophy', platform:'X', desc:"Philosophy of Freedom study cards project.", lang:'EN', verified:true},
    {title:"AWSNA", url:'https://x.com/AWSNA', platform:'X', desc:"Association of Waldorf Schools of North America.", lang:'EN', verified:true},
    {title:"ECSWE", url:'https://x.com/ecswe', platform:'X', desc:"European Council for Steiner Waldorf Education.", lang:'EN', verified:true},
    {title:"Waldorf Today", url:'https://x.com/waldorftoday', platform:'X', desc:"Waldorf education news.", lang:'EN', verified:true},
    {title:"Steiner Schools", url:'https://x.com/steinerschools', platform:'X', desc:"Waldorf education, biodynamics and the threefold social order.", lang:'EN', verified:true},
    {title:"Alanus Hochschule, Mannheim", url:'https://x.com/AlanusHS', platform:'X', desc:"Institute for Waldorf education.", lang:'DE', verified:true},
    {title:"Biodynamic Association UK", url:'https://x.com/BiodynamicUK', platform:'X', desc:"UK biodynamic farming association.", lang:'EN', verified:true},
    {title:"Demeter USA", url:'https://x.com/DemeterUSA', platform:'X', desc:"US biodynamic certifier.", lang:'EN', verified:true},
    {title:"SEKEM", url:'https://x.com/sekemgroup', platform:'X', desc:"Biodynamic social enterprise in Egypt.", lang:'EN', verified:true},
    {title:"Hawthorne Valley", url:'https://x.com/HawthorneValley', platform:'X', desc:"Biodynamic farm and Waldorf center in New York.", lang:'EN', verified:true},
    {title:"Camphill Village Trust", url:'https://x.com/CamphillVillag1', platform:'X', desc:"Camphill communities in the UK.", lang:'EN', verified:true},
    {title:"Camphill Scotland", url:'https://x.com/CamphillScot', platform:'X', desc:"Membership body for Camphill in Scotland.", lang:'EN', verified:true},
    {title:"IVAA", url:'https://x.com/IVAAmeds', platform:'X', desc:"International Federation of Anthroposophic Medical Associations.", lang:'EN', verified:true},
    {title:"Dr. Hauschka UK", url:'https://x.com/LoveHauschka', platform:'X', desc:"UK account of the WALA skin care brand.", lang:'EN', verified:true},
    {title:"Gesundheit Aktiv", url:'https://x.com/gesundheitaktiv', platform:'X', desc:"German patient association rooted in anthroposophic medicine.", lang:'DE', verified:true},
    {title:"Gary Lachman", url:'https://x.com/GaryLachman', platform:'X', desc:"Author, including a biography of Rudolf Steiner.", lang:'EN', verified:true},
    {title:"Thalira", url:'https://x.com/ThaliraWisdom', platform:'X', desc:"Free articles, study paths and a glossary on anthroposophy and Rudolf Steiner.", lang:'EN', verified:true}
  ],
  archives: [
    {title:'Rudolf Steiner Archive', url:'https://rsarchive.org', platform:'rsarchive.org', desc:'Complete archive of Steiner lectures and writings. The largest online collection.', lang:'EN', verified:true},
    {title:'Rudolf Steiner Audio', url:'https://www.rudolfsteineraudio.com', platform:'Audio', desc:'Professional audio recordings of Steiner lectures and books.', lang:'EN', verified:true},
    {title:'Waldorf Library', url:'https://www.waldorflibrary.org', platform:'Library', desc:'Digital library of Waldorf education resources and research papers.', lang:'EN', verified:true},
    {title:'Steiner Books', url:'https://www.steinerbooks.org', platform:'Publisher', desc:'Leading publisher of English-language anthroposophical books and journals.', lang:'EN', verified:true}
  ]
};

function renderPodcastSection() {
  var container = document.getElementById('podcasts-dynamic');
  if (!container) return;

  var totalCount = podcastData.podcasts.length + podcastData.video.length + podcastData.x.length + podcastData.archives.length;
  document.getElementById('podcasts-count').textContent = totalCount + ' ' + t('podcasts.shows_label');

  function renderBlock(items, heading, kind) {
    var html = '<div class="listblock reveal"><div class="listblock-head"><h3>' + heading + '</h3><span class="podcast-count">' + items.length + ' ' + t('podcasts.items') + '</span></div><div class="listblock-body">';
    items.forEach(function(p) {
      html += '<div class="lrow podcast-row">'
        + '<div class="podcast-info">'
        + '<a class="ltitle" href="' + escUrl(p.url) + '" target="_blank">' + esc(p.title) + '</a>'
        + (p.verified ? '<span class="lv">&#10003;</span>' : '')
        + '<span class="lmeta">' + esc(p.platform) + (p.lang ? ' &middot; ' + esc(p.lang) : '') + '</span>'
        + '<div class="podcast-desc">' + esc(p.desc) + '</div>'
        + '</div>' + (kind ? (typeof scMediaHeart === 'function' ? scMediaHeart(kind, _scSlug(p.title), { title: p.title, url: p.url, meta: p.platform }) : '') : '') + '</div>';
    });
    html += '</div></div>';
    return html;
  }

  container.innerHTML = '<div class="twocol">'
    + renderBlock(podcastData.podcasts, t('podcasts.podcasts_heading'), 'podcast')
    + renderBlock(podcastData.video, t('podcasts.video_social_heading'))
    + '</div>'
    + renderBlock(podcastData.x, t('podcasts.x_heading', 'On X (Twitter)'))
    + renderBlock(podcastData.archives, t('podcasts.archives_heading'));
}

// ── UPGRADED FULL-TEXT SEARCH ──
async function _doSupabaseSearchV2(q) {
  if (!sbReady()) { _doLocalSearch(q.toLowerCase()); return; }
  showSec('browse');

  try {
    // Try RPC search_all first (better ranking)
    var { data, error } = await _sb.rpc('search_all', { search_term: q, limit_n: 30 });
    if (!error && data && data.length > 0) {
      var dirResults = data.filter(function(r) { return r.type === 'directory'; });
      var evResults = data.filter(function(r) { return r.type === 'event'; });
      var newsResults = data.filter(function(r) { return r.type === 'news'; });
      var listResults = data.filter(function(r) { return r.type === 'listing'; });
      var totalCount = data.length;

      var html = '';
      if (dirResults.length > 0) {
        html += _renderSearchGroup(t('search_results.directory'), dirResults, function(d) {
          return '<a href="#" onclick="showDetail(\'directory\',\'' + d.id + '\');return false;" style="font-family:Lora,serif;font-weight:700;font-size:14px;color:var(--text-primary);text-decoration:none;">' + esc(d.title) + '</a>'
            + (d.description ? '<div style="font-size:13px;color:var(--text-muted);margin-top:2px;">' + esc(d.description.substring(0, 120)) + '</div>' : '');
        });
      }
      if (evResults.length > 0) {
        html += _renderSearchGroup(t('search_results.events'), evResults, function(d) {
          return '<a href="#" onclick="showDetail(\'event\',\'' + d.id + '\');return false;" style="font-family:Lora,serif;font-weight:700;font-size:14px;color:var(--text-primary);text-decoration:none;">' + esc(d.title) + '</a>'
            + (d.description ? '<div style="font-size:13px;color:var(--text-muted);margin-top:2px;">' + esc(d.description.substring(0, 120)) + '</div>' : '');
        });
      }
      if (newsResults.length > 0) {
        html += _renderSearchGroup(t('search_results.news'), newsResults, function(d) {
          return '<a href="#" onclick="showDetail(\'news\',\'' + d.id + '\');return false;" style="font-family:Lora,serif;font-weight:700;font-size:14px;color:var(--text-primary);text-decoration:none;">' + esc(d.title) + '</a>'
            + (d.description ? '<div style="font-size:13px;color:var(--text-muted);margin-top:2px;">' + esc(d.description.substring(0, 120)) + '</div>' : '');
        });
      }
      if (listResults.length > 0) {
        html += _renderSearchGroup(t('search_results.marketplace'), listResults, function(d) {
          return '<a href="#" onclick="showDetail(\'listing\',\'' + d.id + '\');return false;" style="font-family:Lora,serif;font-weight:700;font-size:14px;color:var(--text-primary);text-decoration:none;">' + esc(d.title) + '</a>'
            + (d.description ? '<div style="font-size:13px;color:var(--text-muted);margin-top:2px;">' + esc(d.description.substring(0, 120)) + '</div>' : '');
        });
      }

      if (totalCount === 0) {
        _showSearchResults(q, '<div style="text-align:center;padding:32px 0;color:var(--text-muted);">'
          + '<div style="font-size:28px;margin-bottom:8px;">&#128269;</div>'
          + '<div style="font-size:15px;font-weight:600;">' + t('search.no_results_title') + '</div>'
          + '<div style="font-size:13px;margin-top:4px;">' + t('search.no_results_desc') + '</div>'
          + '</div>', 0);
      } else {
        _showSearchResults(q, html, totalCount);
      }
      return;
    }
  } catch(e) {
    console.warn('search_all RPC not available, using v1 search:', e);
  }
  // Fall back to original search
  _doSupabaseSearch(q);
}

function _renderSearchGroup(label, items, renderItem) {
  var html = '<div style="margin-bottom:16px;">';
  html += '<div style="font-size:11px;text-transform:uppercase;color:var(--gold-text);font-weight:700;letter-spacing:0.08em;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid var(--border-subtle);">' + label + ' (' + items.length + ')</div>';
  items.forEach(function(d) {
    html += '<div style="padding:8px 0;border-bottom:1px solid var(--border-subtle);">' + renderItem(d) + '</div>';
  });
  html += '</div>';
  return html;
}

// ── HELPER: Time ago ──
// (Duplicate _timeAgo removed: it shadowed the earlier one and used i18n keys that don't exist.)

// ── Directory alllink scroll ──
document.querySelectorAll('#sec-directory .alllink').forEach(function(el) {
  if (el.closest('#dir-community')) return;   // Community & Resources badges open their category instead
  el.style.cursor = 'pointer';
  el.addEventListener('click', function(e) {
    e.preventDefault();
    var block = el.closest('.catblock');
    if (block) block.scrollIntoView({behavior:'smooth',block:'start'});
  });
});

// ══════════════════════════════════════════
//  TRAFFIC DASHBOARD — PAGE VIEW TRACKER
// ══════════════════════════════════════════

// The site owner's own browsing is not counted: once an admin signs in on a browser, that browser stops
// sending page views (also after signing out), and the dashboard leaves out its earlier visits.
function _isOwnerBrowser() {
  try { return localStorage.getItem('sc_notrack') === '1'; } catch (e) { return false; }
}
function _ownerVisitorId() {
  try { return _isOwnerBrowser() ? localStorage.getItem('sc_vid') : null; } catch (e) { return null; }
}

(function initTracker() {
  // Automated browsers (test tools, Lighthouse, crawlers) are not visitors: don't count them.
  if (navigator.webdriver || /HeadlessChrome|Lighthouse|bot\b|crawl|spider|slurp|PageSpeed/i.test(navigator.userAgent)) return;
  // Anonymous visitor ID kept in this browser so a returning visitor counts once per month
  // (random, no personal data). Falls back to a per-visit ID if storage is blocked.
  var visitorId = null;
  try {
    visitorId = localStorage.getItem('sc_vid');
    if (!visitorId) {
      visitorId = crypto.randomUUID ? crypto.randomUUID() : ('v_' + Math.random().toString(36).slice(2) + Date.now().toString(36));
      localStorage.setItem('sc_vid', visitorId);
    }
  } catch (e) { visitorId = null; }
  var sessionId = sessionStorage.getItem('sc_sid');
  if (!sessionId) {
    sessionId = crypto.randomUUID ? crypto.randomUUID() : ('s_' + Math.random().toString(36).slice(2) + Date.now().toString(36));
    sessionStorage.setItem('sc_sid', sessionId);
  }

  function getBrowser() {
    var ua = navigator.userAgent;
    if (ua.indexOf('Firefox') > -1) return 'Firefox';
    if (ua.indexOf('Edg') > -1) return 'Edge';
    if (ua.indexOf('OPR') > -1 || ua.indexOf('Opera') > -1) return 'Opera';
    if (ua.indexOf('Chrome') > -1) return 'Chrome';
    if (ua.indexOf('Safari') > -1) return 'Safari';
    return 'Other';
  }

  function getOS() {
    var ua = navigator.userAgent;
    if (ua.indexOf('Win') > -1) return 'Windows';
    if (ua.indexOf('Mac') > -1) return 'macOS';
    if (ua.indexOf('Linux') > -1) return 'Linux';
    if (/Android/.test(ua)) return 'Android';
    if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
    return 'Other';
  }

  function getDevice() {
    if (/Mobi|Android.*Mobile|iPhone/.test(navigator.userAgent)) return 'Mobile';
    if (/iPad|Android(?!.*Mobile)|Tablet/.test(navigator.userAgent)) return 'Tablet';
    return 'Desktop';
  }

  function trackView(page) {
    if (!sbReady() || _isOwnerBrowser() || isAdmin()) return;
    if (_likelyBotBrowser()) return;
    _sb.from('page_views').insert({
      session_id: sessionId,
      visitor_id: visitorId || sessionId,
      is_member: !!signedIn,
      page: page || 'home',
      referrer: document.referrer || null,
      browser: getBrowser(),
      os: getOS(),
      device: getDevice(),
      screen_w: window.screen.width,
      screen_h: window.screen.height,
      language: navigator.language || null,
      timestamp: new Date().toISOString()
    }).then(function() {}).catch(function() {});
  }

  // Track initial page load
  trackView('home');

  // Track section navigations by hooking into showSec
  var _origShowSecTracker = window.showSec;
  window.showSec = function(id, skipPush) {
    _origShowSecTracker(id, skipPush);   // pass skipPush through (it was dropped, so Back/Forward could push duplicate entries)
    trackView(id);
  };

  // Heartbeat for live visitor count (ping every 30s)
  function heartbeat() {
    if (!sbReady() || _isOwnerBrowser() || isAdmin()) return;
    _sb.from('page_views_heartbeat').upsert({
      session_id: sessionId,
      last_seen: new Date().toISOString()
    }, { onConflict: 'session_id' }).then(function() {}).catch(function() {});
  }
  // Start after the page is idle so it does not compete with content; skip while the tab is hidden
  var startBeat = function() {
    heartbeat();
    setInterval(function() { if (!document.hidden) heartbeat(); }, 30000);
  };
  if ('requestIdleCallback' in window) requestIdleCallback(startBeat, { timeout: 5000 });
  else setTimeout(startBeat, 3000);
})();

// ── Dashboard Data Loading ──
var _dashRange = '7d';

function setDashRange(range) {
  _dashRange = range;
  document.querySelectorAll('#dash-range button').forEach(function(b) { b.classList.remove('active'); });
  event.target.classList.add('active');
  refreshDashboard();
}

function daysFromRange(range) {
  if (range === '7d') return 7;
  if (range === '30d') return 30;
  return 90;
}

async function _fetchAllRows(makeQuery, maxRows) {
  var out = [], from = 0, PAGE = 1000;
  maxRows = maxRows || 50000;
  while (from < maxRows) {
    var res = await makeQuery(from, from + PAGE - 1);
    if (res.error) throw res.error;
    var rows = res.data || [];
    out = out.concat(rows);
    if (rows.length < PAGE) break;
    from += PAGE;
  }
  return out;
}

// Page views and monthly active users (server-side counts; admin only)
async function loadMonthlyStats() {
  var cards = document.getElementById('mau-cards'), table = document.getElementById('mau-table');
  if (!cards || !isAdmin() || !sbReady()) return;
  var res = await Promise.all([_sb.rpc('admin_rolling_30'), _sb.rpc('admin_monthly_stats', { months: 12 })]);
  if (res[0].error || res[1].error) { cards.innerHTML = '<div class="admin-empty">Could not load: ' + esc((res[0].error || res[1].error).message) + '</div>'; return; }
  var r = (res[0].data || [])[0] || {};
  var card = function (label, val, sub) { return '<div class="mau-card"><div class="mau-v">' + Number(val || 0).toLocaleString() + '</div><div class="mau-l">' + esc(label) + '</div>' + (sub ? '<div class="mau-s">' + esc(sub) + '</div>' : '') + '</div>'; };
  cards.innerHTML = card('Page views', r.page_views)
    + card('Monthly active visitors', r.active_visitors, 'unique browsers')
    + card('Active members', r.active_members, 'signed in while browsing')
    + card('Members who signed in', r.registered_active, 'from account records');
  var months = res[1].data || [];
  table.innerHTML = months.length ? '<table class="adm-table"><thead><tr><th>Month</th><th>Page views</th><th>Active visitors</th><th>Active members</th><th>Visits</th></tr></thead><tbody>'
    + months.map(function (m) {
      var label = localDate(m.month + 'T12:00:00', { month: 'long', year: 'numeric' });
      return '<tr><td>' + esc(label) + '</td><td>' + Number(m.page_views).toLocaleString() + '</td>'
        + '<td>' + (m.has_visitor_ids ? Number(m.active_visitors).toLocaleString() : '<span title="Visitor IDs started October 10, 2026">n/a</span>') + '</td>'
        + '<td>' + (m.has_visitor_ids ? Number(m.active_members).toLocaleString() : 'n/a') + '</td>'
        + '<td>' + Number(m.sessions).toLocaleString() + '</td></tr>';
    }).join('') + '</tbody></table>' : '<div class="admin-empty">No page views yet.</div>';
}

// Automated traffic (owner, 2026-12-01): since 2026-11-18 a scraper loaded about 1,000 pages a day with a Chinese browser
// language, desktop Chrome, no referrer and randomized screen sizes. The front door (netlify/edge-functions/bot-gate.js)
// now asks that pattern to click Continue once (cookie sc_human); the tracker skips it unless that cookie is set, and the
// traffic numbers leave out the rows it recorded before. Real visitors with that pattern who clicked Continue still count.
function _likelyBotBrowser() {
  if (/(^|;\s*)sc_human=1/.test(document.cookie) || signedIn || document.referrer) return false;
  var ua = navigator.userAgent || '';
  return /^zh/i.test(navigator.language || '') && /Chrome\//.test(ua) && !/Mobile|Android|Edg\/|OPR\//.test(ua);
}
function _likelyBotView(v) {
  return !v.is_member && !v.referrer && /^zh/i.test(v.language || '') && v.device === 'Desktop' && v.browser === 'Chrome';
}
var _VIEW_FILTER_COLS = 'language, referrer, device, browser, is_member';

// Email security scanners (school and company mail filters) open every newsletter link as it arrives:
// one page, no referrer, within minutes of the send (Dec 11, 2026: 344 such visits in 5 minutes, which
// pushed the 7-day bounce rate to 40%). Leave out one-page, no-referrer visits that start in the
// 15 minutes after a newsletter went out (owner, 2026-12-17).
var _SCANNER_WINDOW_MS = 15 * 60000;
function _dropScannerVisits(views, sendTimes) {
  if (!sendTimes.length) return { views: views, dropped: 0 };
  var count = {};
  views.forEach(function(v) { count[v.session_id] = (count[v.session_id] || 0) + 1; });
  var sends = sendTimes.map(function(t) { return new Date(t).getTime(); });
  var kept = views.filter(function(v) {
    if (count[v.session_id] !== 1 || v.referrer) return true;
    var t = new Date(v.timestamp).getTime();
    return !sends.some(function(s) { return t >= s && t < s + _SCANNER_WINDOW_MS; });
  });
  return { views: kept, dropped: views.length - kept.length };
}
async function _newsletterSendTimes(sinceISO) {
  var r = await _sb.from('news').select('emailed_at').contains('tags', ['weekly-digest'])
    .not('emailed_at', 'is', null).gte('emailed_at', sinceISO);
  return (r.data || []).map(function(n) { return n.emailed_at; });
}

// Daily visitors for the last 30 days: unique browsers (visitor_id, or the visit id for older rows) per local day
async function loadDailyVisitors() {
  var cards = document.getElementById('daily-cards'), chart = document.getElementById('daily-chart');
  if (!cards || !isAdmin() || !sbReady()) return;
  var since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - 29);
  var rows;
  try {
    rows = await _fetchAllRows(function(from, to) {
      return _sb.from('page_views').select('visitor_id, session_id, timestamp, ' + _VIEW_FILTER_COLS)
        .gte('timestamp', since.toISOString()).order('timestamp', { ascending: true }).range(from, to);
    });
    rows = rows.filter(function(v) { return !_likelyBotView(v); });
  } catch (e) { cards.innerHTML = '<div class="admin-empty">Could not load daily visitors.</div>'; return; }
  var days = [], byDay = {};
  for (var i = 0; i < 30; i++) {
    var d = new Date(since); d.setDate(since.getDate() + i);
    var key = _localDay(d.toISOString());
    days.push(key); byDay[key] = { v: new Set(), m: new Set(), views: 0 };
  }
  var own = _ownerVisitorId();
  rows.forEach(function(r) {
    if (own && r.visitor_id === own) return;
    var b = byDay[_localDay(r.timestamp)];
    if (!b) return;
    var who = r.visitor_id || ('s:' + r.session_id);
    b.v.add(who); b.views++;
    if (r.is_member) b.m.add(who);
  });
  var n = function(k) { return byDay[k] ? byDay[k].v.size : 0; };
  var today = days[29], yesterday = days[28];
  var avg7 = Math.round(days.slice(23).reduce(function(s, k) { return s + n(k); }, 0) / 7);
  var card = function(label, val, sub) { return '<div class="mau-card"><div class="mau-v">' + Number(val || 0).toLocaleString() + '</div><div class="mau-l">' + esc(label) + '</div>' + (sub ? '<div class="mau-s">' + esc(sub) + '</div>' : '') + '</div>'; };
  cards.innerHTML = card('Visitors today', n(today), byDay[today].views + ' page views')
    + card('Yesterday', n(yesterday), byDay[yesterday].views + ' page views')
    + card('Daily average', avg7, 'last 7 days')
    + card('Best day', Math.max.apply(null, days.map(n)), 'last 30 days');
  var max = Math.max(1, Math.max.apply(null, days.map(n)));
  chart.innerHTML = '<div class="dc-bars">' + days.map(function(k) {
    var v = n(k), dt = new Date(k + 'T12:00:00');
    var label = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return '<div class="dc-col" title="' + esc(label + ': ' + v + ' visitors, ' + byDay[k].views + ' page views, ' + byDay[k].m.size + ' members') + '">'
      + '<span class="dc-n">' + (v || '') + '</span><div class="dc-bar' + (k === today ? ' today' : '') + '" style="height:' + Math.round(100 * v / max) + '%"></div>'
      + '<span class="dc-d">' + (dt.getDate() === 1 || k === days[0] || dt.getDay() === 1 ? esc(label) : '') + '</span></div>';
  }).join('') + '</div><p class="adm-note">Each bar is one day (your time zone). Hover a bar for page views and signed-in members. A visitor is one browser, counted once per day. Your own browsing on this browser is left out.</p>';
}

async function refreshDashboard() {
  if (!isAdmin()) return;
  loadMonthlyStats();
  loadDailyVisitors();
  var days = daysFromRange(_dashRange);
  var since = new Date();
  since.setDate(since.getDate() - days);
  var sinceISO = since.toISOString();

  var prevSince = new Date();
  prevSince.setDate(prevSince.getDate() - days * 2);
  var prevSinceISO = prevSince.toISOString();

  try {
    // Read every row in pages of 1,000 (a single select is silently capped at 1,000 rows,
    // so every KPI was wrong once the site passed 1,000 views in the selected range).
    var views = await _fetchAllRows(function(from, to) {
      return _sb.from('page_views').select('*').gte('timestamp', sinceISO)
        .order('timestamp', { ascending: true }).range(from, to);
    });
    var _own = _ownerVisitorId();
    if (_own) views = views.filter(function(v) { return v.visitor_id !== _own; });
    var botViews = views.filter(_likelyBotView).length;
    views = views.filter(function(v) { return !_likelyBotView(v); });
    var sendTimes = await _newsletterSendTimes(prevSinceISO);
    var scan = _dropScannerVisits(views, sendTimes);
    views = scan.views;
    var botNote = document.getElementById('dash-bot-note');
    var notes = [];
    if (botViews) notes.push('Left out ' + botViews.toLocaleString() + ' automated page views (a scraper with a Chinese browser setting, blocked since Dec 1, 2026).');
    if (scan.dropped) notes.push('Left out ' + scan.dropped.toLocaleString() + ' email scanner visits (mail filters opening newsletter links in the 15 minutes after a send).');
    if (botNote) botNote.textContent = notes.join(' ');
    var prevViews = await _fetchAllRows(function(from, to) {
      return _sb.from('page_views').select('session_id, page, timestamp, ' + _VIEW_FILTER_COLS)
        .gte('timestamp', prevSinceISO).lt('timestamp', sinceISO)
        .order('timestamp', { ascending: true }).range(from, to);
    });
    prevViews = _dropScannerVisits(prevViews.filter(function(v) { return !_likelyBotView(v); }), sendTimes).views;

    var liveThreshold = new Date(Date.now() - 60000).toISOString();
    var { data: liveData } = await _sb
      .from('page_views_heartbeat')
      .select('session_id')
      .gte('last_seen', liveThreshold);

    // KPI Cards
    var totalViews = views.length;
    var uniqueSessions = new Set(views.map(function(v) { return v.session_id; })).size;
    var prevTotal = prevViews.length;
    var prevUnique = new Set(prevViews.map(function(v) { return v.session_id; })).size;

    document.getElementById('dash-total-views').textContent = totalViews.toLocaleString();
    document.getElementById('dash-unique').textContent = uniqueSessions.toLocaleString();
    setChangeEl('dash-views-change', totalViews, prevTotal);
    setChangeEl('dash-unique-change', uniqueSessions, prevUnique);

    // Avg session duration
    var sessionTimes = {};
    views.forEach(function(v) {
      if (!sessionTimes[v.session_id]) sessionTimes[v.session_id] = { min: v.timestamp, max: v.timestamp };
      if (v.timestamp < sessionTimes[v.session_id].min) sessionTimes[v.session_id].min = v.timestamp;
      if (v.timestamp > sessionTimes[v.session_id].max) sessionTimes[v.session_id].max = v.timestamp;
    });
    var durations = Object.values(sessionTimes).map(function(t) {
      return (new Date(t.max) - new Date(t.min)) / 1000;
    });
    var avgSession = durations.length ? Math.round(durations.reduce(function(a, b) { return a + b; }, 0) / durations.length) : 0;
    document.getElementById('dash-avg-session').textContent = avgSession + 's';

    // Bounce rate
    var sessionCounts = {};
    views.forEach(function(v) {
      sessionCounts[v.session_id] = (sessionCounts[v.session_id] || 0) + 1;
    });
    var totalSess = Object.keys(sessionCounts).length;
    var bounced = Object.values(sessionCounts).filter(function(c) { return c === 1; }).length;
    var bounceRate = totalSess ? Math.round((bounced / totalSess) * 100) : 0;
    document.getElementById('dash-bounce').textContent = bounceRate + '%';

    // Live visitors
    document.getElementById('dash-live-count').textContent = (liveData ? liveData.length : 0);

    // Bar chart: views per day
    var dayBuckets = {};
    for (var d = 0; d < days; d++) {
      var dt = new Date();
      dt.setDate(dt.getDate() - (days - 1 - d));
      var key = dt.toISOString().slice(0, 10);
      dayBuckets[key] = 0;
    }
    views.forEach(function(v) {
      var k = v.timestamp.slice(0, 10);
      if (dayBuckets.hasOwnProperty(k)) dayBuckets[k]++;
    });
    var bucketKeys = Object.keys(dayBuckets);
    var maxVal = Math.max.apply(null, Object.values(dayBuckets)) || 1;

    var barsHtml = '';
    var labelsHtml = '';
    bucketKeys.forEach(function(k, i) {
      var pct = (dayBuckets[k] / maxVal) * 100;
      barsHtml += '<div class="dash-bar" style="height:' + Math.max(pct, 2) + '%"><span class="dash-bar-tip">' + k + ': ' + dayBuckets[k] + '</span></div>';
      var showLabel = (days <= 7) || (days <= 30 && i % 5 === 0) || (days > 30 && i % 10 === 0);
      labelsHtml += '<span>' + (showLabel ? k.slice(5) : '') + '</span>';
    });
    document.getElementById('dash-chart-bars').innerHTML = barsHtml;
    document.getElementById('dash-chart-labels').innerHTML = labelsHtml;

    // Top Pages
    var pageCounts = {};
    views.forEach(function(v) { var p = v.page || 'home'; pageCounts[p] = (pageCounts[p] || 0) + 1; });
    fillDashTable('dash-top-pages', pageCounts, 8);

    // Referrers
    var refCounts = {};
    views.forEach(function(v) {
      var r = v.referrer || '(direct)';
      try { r = r ? new URL(r).hostname : '(direct)'; } catch(e) {}
      refCounts[r] = (refCounts[r] || 0) + 1;
    });
    fillDashTable('dash-referrers', refCounts, 8);

    // Browsers
    var browserCounts = {};
    views.forEach(function(v) { browserCounts[v.browser || 'Unknown'] = (browserCounts[v.browser || 'Unknown'] || 0) + 1; });
    fillDashTable('dash-browsers', browserCounts, 6);

    // Devices
    var deviceCounts = {};
    views.forEach(function(v) { deviceCounts[v.device || 'Unknown'] = (deviceCounts[v.device || 'Unknown'] || 0) + 1; });
    fillDashTable('dash-devices', deviceCounts, 6);

    // OS
    var osCounts = {};
    views.forEach(function(v) { osCounts[v.os || 'Unknown'] = (osCounts[v.os || 'Unknown'] || 0) + 1; });
    fillDashTable('dash-os', osCounts, 6);

    // Countries (language as proxy)
    var langCounts = {};
    // Browser language, shown by name ("Chinese (China)"); the site does not record where visitors are
    var _ln = null; try { _ln = new Intl.DisplayNames(['en'], { type: 'language' }); } catch (e) {}
    views.forEach(function(v) {
      var code = v.language || '', l = 'Unknown';
      if (code) { try { l = (_ln && _ln.of(code)) || code; } catch (e) { l = code; } }
      langCounts[l] = (langCounts[l] || 0) + 1;
    });
    fillDashTable('dash-countries', langCounts, 8);

  } catch (err) {
    console.error('Dashboard error:', err);
  }
}

function setChangeEl(elId, current, previous) {
  var el = document.getElementById(elId);
  if (!previous) { el.textContent = ''; return; }
  var pct = Math.round(((current - previous) / previous) * 100);
  if (pct > 0) {
    el.className = 'dash-change up';
    el.textContent = '+' + pct + '% vs prior period';
  } else if (pct < 0) {
    el.className = 'dash-change down';
    el.textContent = pct + '% vs prior period';
  } else {
    el.className = 'dash-change';
    el.textContent = 'No change';
  }
}

function escHtml(str) { return esc(str); }

function fillDashTable(tableId, countsObj, limit) {
  var sorted = Object.entries(countsObj).sort(function(a, b) { return b[1] - a[1]; }).slice(0, limit);
  var maxVal = sorted.length ? sorted[0][1] : 1;
  var tbody = document.querySelector('#' + tableId + ' tbody');
  var html = '';
  sorted.forEach(function(entry) {
    var pct = Math.round((entry[1] / maxVal) * 100);
    html += '<tr><td>' + escHtml(entry[0]) + '</td><td>' + entry[1] + '</td><td class="bar-cell"><span class="mini-bar" style="width:' + pct + '%"></span></td></tr>';
  });
  tbody.innerHTML = html || '<tr><td colspan="3" style="color:var(--text-muted);text-align:center;padding:12px;">No data yet</td></tr>';
}

// ══════════════════════════════════════════
//  NEWS QUEUE: roundup articles (automation/news_roundup.py) waiting for the admin
// ══════════════════════════════════════════
// News scan status (owner, 2026-12-28): the daily scan runs on GitHub, and an empty queue looked the same
// whether it worked or failed (Google News refused every search on Dec 27). One row per run in news_scan_runs.
async function loadNewsScanStatus(listEl) {
  var box = document.getElementById('newsq-scan');
  if (!box) {
    box = document.createElement('div');
    box.id = 'newsq-scan';
    box.className = 'newsq-scan';
    listEl.parentNode.insertBefore(box, listEl);
  }
  var r = await _sb.from('news_scan_runs').select('ran_at, found, from_directory, sources_ok, sources_failed, failures, published, rejected')
    .order('ran_at', { ascending: false }).limit(7);
  if (r.error) { box.innerHTML = ''; return; }
  var runs = r.data || [];
  if (!runs.length) { box.innerHTML = '<p><b>News scan:</b> no runs recorded yet. The first one is tomorrow morning.</p>'; return; }
  var last = runs[0];
  var hours = (Date.now() - new Date(last.ran_at).getTime()) / 3600000;
  var fails = last.failures || [];
  var warn = [];
  if (hours > 36) warn.push('The last scan was ' + Math.round(hours / 24) + ' days ago. The daily job may not be running.');
  if (last.sources_failed) warn.push(last.sources_failed + (last.sources_failed === 1 ? ' news source' : ' news sources') + ' failed'
    + (fails.length ? ': ' + fails.slice(0, 3).map(esc).join('; ') + (fails.length > 3 ? '; ...' : '') : '') + '.');
  var when = new Date(last.ran_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  var rows = runs.map(function (x) {
    var d = new Date(x.ran_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return '<tr><td>' + esc(d) + '</td><td>' + x.found + '</td><td>' + x.from_directory + '</td><td>'
      + (x.published == null ? '-' : x.published) + '</td><td>' + (x.rejected == null ? '-' : x.rejected) + '</td><td'
      + (x.sources_failed ? ' class="newsq-bad"' : '') + '>' + x.sources_failed + '</td></tr>';
  }).join('');
  box.innerHTML = '<p><b>News scan</b> last ran ' + esc(when) + ': ' + last.found + ' new stories (' + last.from_directory
    + ' from listings\' own websites)' + (last.published == null ? '' : ', ' + last.published + ' published, ' + last.rejected + ' rejected') + '.</p>'
    + (warn.length ? '<p class="newsq-warn">' + warn.join(' ') + '</p>' : '')
    + '<table class="newsq-runs"><thead><tr><th>Day</th><th>Found</th><th>From listings</th><th>Published</th><th>Rejected</th><th>Failed sources</th></tr></thead><tbody>'
    + rows + '</tbody></table>';
}

async function loadNewsQueue() {
  var el = document.getElementById('newsq-list');
  if (!el || !isAdmin() || !sbReady()) return;
  el.innerHTML = '<div class="admin-empty">Loading...</div>';
  loadNewsScanStatus(el);
  var r = await _sb.from('news').select('id, title, excerpt, source_name, source_url, published_at, tags')
    .eq('status', 'pending').contains('tags', ['roundup']).order('published_at', { ascending: false }).limit(200);
  if (r.error) { el.innerHTML = '<div class="admin-empty">Could not load: ' + esc(r.error.message) + '</div>'; return; }
  var items = r.data || [];
  if (!items.length) { el.innerHTML = '<div class="admin-empty">No articles waiting. New ones arrive each morning.</div>'; return; }
  el.innerHTML = '<div class="newsq-bar"><b>' + items.length + '</b> waiting <button type="button" class="adm-btn" onclick="newsQueueAll(\'published\')">Publish all</button>'
    + '<button type="button" class="adm-btn adm-danger" onclick="newsQueueAll(\'rejected\')">Reject all</button></div>'
    + items.map(function (n) {
      var lang = _newsLang(n) ? ' &middot; ' + esc(_langName(_newsLang(n))) : '';
      return '<div class="adm-post" id="nq-' + esc(n.id) + '"><div class="adm-post-head"><span class="adm-pill">' + esc(n.source_name || '') + '</span>'
        + '<b><a href="' + escUrl(n.source_url) + '" target="_blank" rel="noopener">' + esc(n.title) + '</a></b>'
        + '<span class="adm-post-meta">' + esc(localDate(n.published_at, { month: 'short', day: 'numeric', year: 'numeric' })) + lang + '</span></div>'
        + _newsTranslatedHtml(n)
        + (n.excerpt ? '<p>' + esc(n.excerpt) + '</p>' : '')
        + '<div class="adm-post-acts"><button type="button" class="adm-btn" onclick="newsQueueSet(\'' + escJs(n.id) + '\',\'published\')">Publish</button> '
        + '<button type="button" class="adm-btn adm-danger" onclick="newsQueueSet(\'' + escJs(n.id) + '\',\'rejected\')">Reject</button></div></div>';
    }).join('');
}

async function newsQueueSet(id, status) {
  if (!isAdmin()) return;
  var r = await _sb.from('news').update({ status: status }).eq('id', id);   // published_at keeps the article's own date
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  var row = document.getElementById('nq-' + id); if (row) row.remove();
  if (status === 'published') loadNewsFromSupabase();
}

async function newsQueueAll(status) {
  if (!isAdmin()) return;
  if (!confirm((status === 'published' ? 'Publish' : 'Reject') + ' every article in the queue?')) return;
  var r = await _sb.from('news').update({ status: status }).eq('status', 'pending').contains('tags', ['roundup']);
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  loadNewsQueue();
  if (status === 'published') loadNewsFromSupabase();
}

// ══════════════════════════════════════════
//  MEMBERS + ACTIVITY (admin only)
//  admin_list_users / admin_recent_posts / admin_moderate are database functions that refuse
//  anyone who is not an admin, so these tabs show nothing to other accounts.
// ══════════════════════════════════════════

var _admMembers = [];
var _admSubs = [];

function _admDate(iso) {
  return iso ? localDate(iso, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

// The database returns at most 1000 rows per request, so read the subscriber list in pages
// (the list passed 1000 on 2026-11-16 and the counts stopped growing). Same { data, error } shape as one query.
var SUB_PAGE = 1000;
async function _admAllSubscribers() {
  var all = [];
  for (var from = 0; ; from += SUB_PAGE) {
    var r = await _sb.from('newsletter_subscribers').select('id, email, name, confirmed, created_at, confirmed_at, unsubscribed_at, preferences')
      .order('created_at', { ascending: false }).order('id').range(from, from + SUB_PAGE - 1);
    if (r.error) return { data: null, error: r.error };
    all = all.concat(r.data || []);
    if (!r.data || r.data.length < SUB_PAGE) return { data: all, error: null };
  }
}

async function loadAdminMembers() {
  var list = document.getElementById('adm-members-list');
  var subsEl = document.getElementById('adm-subs-list');
  if (!isAdmin() || !sbReady()) { list.innerHTML = '<div class="admin-empty">Admins only.</div>'; return; }
  var res = await Promise.all([_sb.rpc('admin_list_users'), _admAllSubscribers()]);
  if (res[0].error) { list.innerHTML = '<div class="admin-empty">Could not load members: ' + esc(res[0].error.message) + '</div>'; }
  else { _admMembers = res[0].data || []; renderAdminMembers(); }
  if (res[1].error) { subsEl.innerHTML = '<div class="admin-empty">Could not load subscribers.</div>'; return; }
  _admSubs = res[1].data || [];
  renderSubscriberWeeks(_admSubs);
  renderAdminSubscribers();
}

// Admin > Members: subscriber table. Each row has an Edit button to fix a name or a mistyped
// email (owner, 2026-10-29). Admins can update newsletter_subscribers through RLS ("newsletter: admin update").
function _subRowHtml(s) {
  var st = s.unsubscribed_at ? 'unsubscribed' : (s.confirmed ? 'subscribed' : 'unconfirmed');
  return '<tr id="sub-row-' + esc(s.id) + '"><td><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></td><td>' + esc(s.name || '') + '</td>'
    + '<td><span class="adm-pill adm-' + st + '">' + st + '</span></td><td>' + esc(_admDate(s.created_at)) + '</td>'
    + '<td class="adm-sub-btns"><button type="button" class="adm-btn" onclick="editSubscriber(\'' + esc(s.id) + '\')">Edit</button>'
    + (s.unsubscribed_at ? '' : '<button type="button" class="adm-btn" onclick="unsubscribeSubscriber(\'' + esc(s.id) + '\')">Unsubscribe</button>')
    + '<button type="button" class="adm-btn adm-btn-danger" onclick="deleteSubscriber(\'' + esc(s.id) + '\')">Delete</button></td></tr>';
}
function renderAdminSubscribers() {
  var subsEl = document.getElementById('adm-subs-list');
  subsEl.innerHTML = _admSubs.length ? '<table class="adm-table"><thead><tr><th>Email</th><th>Name</th><th>Status</th><th>Signed up</th><th></th></tr></thead><tbody>'
    + _admSubs.map(_subRowHtml).join('') + '</tbody></table>' : '<div class="admin-empty">No subscribers yet.</div>';
}
function _findSub(id) { return _admSubs.filter(function (s) { return s.id === id; })[0]; }
function editSubscriber(id) {
  var s = _findSub(id), row = document.getElementById('sub-row-' + id);
  if (!s || !row) return;
  row.innerHTML = '<td><label class="sr-only" for="sub-email-' + esc(id) + '">Email</label><input type="email" id="sub-email-' + esc(id) + '" class="adm-sub-input" maxlength="254" value="' + esc(s.email) + '"></td>'
    + '<td><label class="sr-only" for="sub-name-' + esc(id) + '">Name</label><input id="sub-name-' + esc(id) + '" class="adm-sub-input" maxlength="120" value="' + esc(s.name || '') + '"></td>'
    + '<td colspan="2"><span id="sub-status-' + esc(id) + '" class="adm-sub-status" role="status"></span></td>'
    + '<td class="adm-sub-btns"><button type="button" class="adm-btn" onclick="saveSubscriber(\'' + esc(id) + '\')">Save</button>'
    + '<button type="button" class="adm-btn" onclick="cancelSubscriber(\'' + esc(id) + '\')">Cancel</button></td>';
  document.getElementById('sub-name-' + id).focus();
}
function cancelSubscriber(id) {
  var s = _findSub(id), row = document.getElementById('sub-row-' + id);
  if (s && row) row.outerHTML = _subRowHtml(s);
}
async function saveSubscriber(id) {
  if (!isAdmin()) return;
  var s = _findSub(id);
  var email = document.getElementById('sub-email-' + id).value.trim().toLowerCase();
  var name = document.getElementById('sub-name-' + id).value.replace(/\s+/g, ' ').trim();
  var status = document.getElementById('sub-status-' + id);
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) { status.textContent = 'Please check the email address.'; return; }
  status.textContent = 'Saving...';
  var r = await _sb.from('newsletter_subscribers').update({ email: email, name: name || null }).eq('id', id).select('id, email, name');
  if (r.error) {
    status.textContent = /duplicate|unique/i.test(r.error.message) ? 'Another subscriber already has that email.' : 'Could not save: ' + r.error.message;
    return;
  }
  if (!r.data || !r.data.length) { status.textContent = 'Not saved: please sign in again as an admin.'; return; }
  _admSubs = _admSubs.map(function (x) { return x.id === id ? Object.assign({}, x, { email: email, name: name || null }) : x; });
  cancelSubscriber(id);
}

// Admin > Members: remove people from the newsletter (owner, 2026-11-01). Unsubscribe keeps the row with
// unsubscribed_at set, so no digest goes to them and adding them by hand never re-adds them. Delete erases the
// row for good (for someone who asks to have their data removed). RLS: "newsletter: admin update" / "admin delete".
function _afterSubChange() { renderSubscriberWeeks(_admSubs); renderAdminSubscribers(); }
async function unsubscribeSubscriber(id) {
  var s = _findSub(id);
  if (!isAdmin() || !s) return;
  if (!confirm('Unsubscribe ' + s.email + '? They will get no more newsletters.')) return;
  var when = new Date().toISOString();
  var r = await _sb.from('newsletter_subscribers').update({ unsubscribed_at: when }).eq('id', id).select('id');
  if (r.error || !r.data || !r.data.length) { scNotify('Could not unsubscribe: ' + (r.error ? r.error.message : 'please sign in again as an admin.')); return; }
  _admSubs = _admSubs.map(function (x) { return x.id === id ? Object.assign({}, x, { unsubscribed_at: when }) : x; });
  _afterSubChange();
}
async function deleteSubscriber(id) {
  var s = _findSub(id);
  if (!isAdmin() || !s) return;
  if (!confirm('Delete ' + s.email + ' from the subscriber list for good? This cannot be undone.')) return;
  var r = await _sb.from('newsletter_subscribers').delete().eq('id', id).select('id');
  if (r.error || !r.data || !r.data.length) { scNotify('Could not delete: ' + (r.error ? r.error.message : 'please sign in again as an admin.')); return; }
  _admSubs = _admSubs.filter(function (x) { return x.id !== id; });
  _afterSubChange();
}

// Admin > Members: add people by hand (owner, 2026-10-24). One per line: "email", "Name, email"
// or "Name <email>". The newsletter function adds them as confirmed and never re-adds an unsubscribe.
function _parseSubscriberLines(text) {
  return String(text || '').split(/\r?\n/).map(function (line) {
    var m = line.match(/[^\s<>,;"']+@[^\s<>,;"']+/);
    if (!m) return line.trim() ? { email: line.trim(), name: '' } : null;
    var name = line.replace(m[0], '').replace(/[<>,;"]/g, ' ').replace(/\s+/g, ' ').trim();
    return { email: m[0], name: name };
  }).filter(Boolean);
}

async function addAdminSubscribers() {
  var box = document.getElementById('adm-subs-new');
  var btn = document.getElementById('adm-subs-add-btn');
  var status = document.getElementById('adm-subs-add-status');
  var entries = _parseSubscriberLines(box.value);
  if (!entries.length) { status.textContent = 'Type at least one email address.'; return; }
  btn.disabled = true;
  status.textContent = 'Adding...';
  try {
    var out = await _digestCall('newsletter', { action: 'admin_add', entries: entries });
    var parts = ['Added ' + out.added + '.'];
    if (out.already.length) parts.push('Already subscribed: ' + out.already.join(', ') + '.');
    if (out.unsubscribed.length) parts.push('Not added, they unsubscribed: ' + out.unsubscribed.join(', ') + '.');
    if (out.invalid.length) parts.push('Not an email address: ' + out.invalid.join(', ') + '.');
    status.textContent = parts.join(' ');
    box.value = '';
    loadAdminMembers();
    if (typeof loadNewsletterSubscriberCount === 'function') loadNewsletterSubscriberCount();
  } catch (e) {
    status.textContent = 'Could not add: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

// Newsletter growth: totals plus signups per week (Monday start) for the last SUB_WEEKS weeks.
// A bar's dark part is signups that went on to confirm; the light part never clicked the email link.
var SUB_WEEKS = 12;
function _weekStart(d) {
  var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function renderSubscriberWeeks(subs) {
  var active = subs.filter(function (s) { return s.confirmed && !s.unsubscribed_at; }).length;
  var pending = subs.filter(function (s) { return !s.confirmed && !s.unsubscribed_at; }).length;
  var gone = subs.filter(function (s) { return s.unsubscribed_at; }).length;
  document.getElementById('adm-subs-stats').innerHTML = '<div><b>' + active + '</b> subscribed</div><div><b>' + pending
    + '</b> waiting to confirm</div><div><b>' + gone + '</b> unsubscribed</div>';
  var first = _weekStart(new Date());
  first.setDate(first.getDate() - 7 * (SUB_WEEKS - 1));
  var weeks = [];
  for (var i = 0; i < SUB_WEEKS; i++) {
    var start = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * i);
    weeks.push({ start: start, total: 0, confirmed: 0 });
  }
  subs.forEach(function (s) {
    var idx = Math.floor((_weekStart(new Date(s.created_at)) - first) / (7 * 864e5) + 0.5);
    if (idx < 0 || idx >= SUB_WEEKS) return;
    weeks[idx].total++;
    if (s.confirmed) weeks[idx].confirmed++;
  });
  var max = Math.max.apply(null, weeks.map(function (w) { return w.total; }).concat([1]));
  document.getElementById('adm-subs-weekly').innerHTML = '<div class="adm-weekly-title">Signups per week</div><div class="adm-weekly-bars">'
    + weeks.map(function (w) {
      var label = localDate(w.start.toISOString(), { month: 'short', day: 'numeric' });
      var tip = 'Week of ' + label + ': ' + w.total + ' signed up, ' + w.confirmed + ' confirmed';
      return '<div class="adm-wk" title="' + esc(tip) + '"><span class="adm-wk-n">' + (w.total || '') + '</span>'
        + '<span class="adm-wk-bar" style="height:' + Math.round(w.total / max * 100) + '%"><span style="height:'
        + (w.total ? Math.round(w.confirmed / w.total * 100) : 0) + '%"></span></span><span class="adm-wk-l">' + esc(label) + '</span></div>';
    }).join('') + '</div><div class="adm-weekly-key"><span class="k-conf"></span>confirmed <span class="k-pend"></span>not confirmed yet</div>'
    + _subSourcesHtml(subs, first);
}

var SUB_SOURCE_LABELS = { listing: 'Listing pages', event: 'Event pages', home: 'Home page', sidebar: 'Sidebar',
  footer: 'Footer', signup_page: 'Signup page', member: 'New members', admin: 'Added by admin', other: 'Other' };

// Which form people used, over the same 12 weeks. Older signups have no source and are left out.
function _subSourcesHtml(subs, since) {
  var counts = {};
  subs.forEach(function (s) {
    var src = s.preferences && s.preferences.source;
    if (src && new Date(s.created_at) >= since) counts[src] = (counts[src] || 0) + 1;
  });
  var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
  if (!keys.length) return '<div class="adm-src"><div class="adm-weekly-title">Where people signed up</div><p class="adm-src-none">No tracked signups yet (tracking started with v1.67.0).</p></div>';
  return '<div class="adm-src"><div class="adm-weekly-title">Where people signed up</div><ul>' + keys.map(function (k) {
    return '<li><span>' + esc(SUB_SOURCE_LABELS[k] || k) + '</span><b>' + counts[k] + '</b></li>';
  }).join('') + '</ul></div>';
}

function _admPosts(m) { return (m.comments || 0) + (m.chat || 0) + (m.events || 0) + (m.listings || 0) + (m.reviews || 0); }

function _admFilteredMembers() {
  var q = ((document.getElementById('adm-member-q') || {}).value || '').trim().toLowerCase();
  return _admMembers.filter(function (m) {
    return !q || [m.email, m.username, m.full_name].join(' ').toLowerCase().indexOf(q) !== -1;
  });
}

function renderAdminMembers() {
  var rows = _admFilteredMembers();
  var subs = _admMembers.filter(function (m) { return m.newsletter === 'subscribed'; }).length;
  var active = _admMembers.filter(function (m) { return m.last_sign_in_at && Date.now() - new Date(m.last_sign_in_at) < 30 * 864e5; }).length;
  document.getElementById('adm-members-stats').innerHTML =
    '<div><b>' + _admMembers.length + '</b> members</div><div><b>' + active + '</b> signed in, last 30 days</div><div><b>' + subs + '</b> also get the newsletter</div>';
  document.getElementById('adm-members-list').innerHTML = rows.length
    ? '<table class="adm-table"><thead><tr><th>Email</th><th>Name</th><th>Joined</th><th>Last sign-in</th><th>Posts</th><th>Newsletter</th></tr></thead><tbody>'
      + rows.map(function (m) {
        var name = m.full_name || m.username || '';
        return '<tr><td><a href="mailto:' + esc(m.email) + '">' + esc(m.email) + '</a>'
          + (m.is_admin ? ' <span class="adm-pill adm-admin">admin</span>' : '')
          + (m.confirmed ? '' : ' <span class="adm-pill adm-unconfirmed">unconfirmed</span>') + '</td>'
          + '<td>' + esc(name) + '</td><td>' + esc(_admDate(m.created_at)) + '</td><td>' + esc(_admDate(m.last_sign_in_at)) + '</td>'
          + '<td>' + _admPosts(m) + '</td><td>' + esc(m.newsletter || '') + '</td></tr>';
      }).join('') + '</tbody></table>'
    : '<div class="admin-empty">No members match.</div>';
}

function _admEmails(which) {
  if (which === 'members') return _admFilteredMembers().map(function (m) { return m.email; });
  return _admSubs.filter(function (s) { return s.confirmed && !s.unsubscribed_at; }).map(function (s) { return s.email; });
}

async function copyAdminEmails(which) {
  var emails = _admEmails(which);
  if (!emails.length) { scNotify('No emails to copy.'); return; }
  try { await navigator.clipboard.writeText(emails.join(', ')); scNotify('Copied ' + emails.length + ' email address(es).'); }
  catch (e) { prompt('Copy these addresses:', emails.join(', ')); }
}

function _csvCell(v) {
  var s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // stop spreadsheet formulas
  return '"' + s.replace(/"/g, '""') + '"';
}

function downloadAdminCsv(which) {
  var head, rows;
  if (which === 'members') {
    head = ['email', 'name', 'username', 'joined', 'last_sign_in', 'confirmed', 'newsletter', 'posts'];
    rows = _admFilteredMembers().map(function (m) {
      return [m.email, m.full_name, m.username, m.created_at, m.last_sign_in_at, m.confirmed, m.newsletter, _admPosts(m)];
    });
  } else {
    head = ['email', 'name', 'status', 'signed_up'];
    rows = _admSubs.map(function (s) {
      return [s.email, s.name, s.unsubscribed_at ? 'unsubscribed' : (s.confirmed ? 'subscribed' : 'unconfirmed'), s.created_at];
    });
  }
  var csv = [head].concat(rows).map(function (r) { return r.map(_csvCell).join(','); }).join('\r\n');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'sophia-commons-' + which + '-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
}

// ── Activity ──
var _admPostsList = [];
var _admKind = 'all';
var _ADM_REMOVABLE = { comment: 1, review: 1, chat: 1, event: 1, listing: 1, news: 1 };

async function loadAdminActivity() {
  var el = document.getElementById('adm-act-list');
  if (!isAdmin() || !sbReady()) { el.innerHTML = '<div class="admin-empty">Admins only.</div>'; return; }
  el.innerHTML = '<div class="admin-empty">Loading...</div>';
  var r = await _sb.rpc('admin_recent_posts', { max_rows: 300 });
  if (r.error) { el.innerHTML = '<div class="admin-empty">Could not load posts: ' + esc(r.error.message) + '</div>'; return; }
  _admPostsList = r.data || [];
  renderAdminActivity();
}

function renderAdminActivity() {
  var counts = {};
  _admPostsList.forEach(function (p) { counts[p.kind] = (counts[p.kind] || 0) + 1; });
  var kinds = ['all'].concat(Object.keys(counts).sort());
  document.getElementById('adm-act-chips').innerHTML = kinds.map(function (k) {
    var n = k === 'all' ? _admPostsList.length : counts[k];
    return '<button type="button" class="adm-chip' + (k === _admKind ? ' active' : '') + '" aria-pressed="' + (k === _admKind) + '" onclick="_admKind=\'' + escJs(k) + '\';renderAdminActivity()">' + esc(k) + ' <span>' + n + '</span></button>';
  }).join('');
  var q = ((document.getElementById('adm-act-q') || {}).value || '').trim().toLowerCase();
  var rows = _admPostsList.filter(function (p) {
    return (_admKind === 'all' || p.kind === _admKind) && (!q || [p.title, p.body, p.author].join(' ').toLowerCase().indexOf(q) !== -1);
  });
  document.getElementById('adm-act-list').innerHTML = rows.length ? rows.map(_admPostHtml).join('') : '<div class="admin-empty">Nothing here.</div>';
}

function _admPostHtml(p) {
  var removed = p.status === 'deleted' || p.status === 'hidden';
  var action = _ADM_REMOVABLE[p.kind] && !removed
    ? '<button type="button" class="adm-btn adm-danger" onclick="moderateAdminPost(\'' + escJs(p.kind) + '\',\'' + escJs(p.id) + '\')">' + (p.kind === 'review' ? 'Hide' : 'Remove') + '</button>'
    : (p.kind.indexOf('pending') === 0 ? '<button type="button" class="adm-btn" onclick="adminSwitchTab(\'' + (p.kind === 'pending listing' ? 'listings' : 'memorials') + '\')">Review</button>' : '');
  return '<div class="adm-post' + (removed ? ' is-removed' : '') + '">'
    + '<div class="adm-post-head"><span class="adm-pill">' + esc(p.kind) + '</span><b>' + esc(p.title || '') + '</b>'
    + '<span class="adm-post-meta">' + esc(p.author || 'unknown') + ' &middot; ' + esc(_timeAgo(p.created_at)) + (p.status ? ' &middot; ' + esc(p.status) : '') + '</span></div>'
    + (p.body ? '<p>' + esc(_shortText(p.body, 300)) + '</p>' : '')
    + (action ? '<div class="adm-post-acts">' + action + '</div>' : '') + '</div>';
}

async function moderateAdminPost(kind, id) {
  if (!isAdmin()) return;
  var verb = kind === 'review' ? 'Hide this review' : (kind === 'comment' ? 'Remove this comment (replies stay)' : 'Permanently delete this ' + kind);
  if (!confirm(verb + '?')) return;
  var r = await _sb.rpc('admin_moderate', { post_kind: kind, post_id: id });
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  loadAdminActivity();
}

// ══════════════════════════════════════════
//  WEEKLY DIGEST
//  The weekly-digest edge function builds the draft (also every Thursday night from GitHub Actions);
//  send-newsletter emails an approved draft once and publishes it on the News page.
// ══════════════════════════════════════════

async function _digestCall(fn, body) {
  var s = await _sb.auth.getSession();
  var session = s.data && s.data.session;
  if (!session || !session.access_token) throw new Error(t('error.no_active_session', 'Please sign in again.'));
  var res = await fetch(SUPABASE_URL + '/functions/v1/' + fn, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  var out = {};
  try { out = await res.json(); } catch (e) { /* not JSON: fall through to the status code */ }
  if (!res.ok) throw new Error(out.error || ('Server returned ' + res.status));
  return out;
}

function _digestStatus(msg, color) {
  var el = document.getElementById('digest-status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = color || 'var(--text-muted)';
}

// The email is shown in a sandboxed frame: exactly what subscribers will see, with no scripts.
// Links open in a new tab so they can be checked from the preview (owner, 2026-12-17: "links should be clickable").
function _digestFrame(html) {
  return '<iframe class="digest-frame" sandbox="allow-popups allow-popups-to-escape-sandbox" title="Digest preview" srcdoc="'
    + esc('<!doctype html><meta charset="utf-8"><base target="_blank"><body style="margin:12px;background:#fff">' + html) + '"></iframe>';
}

async function previewWeeklyDigest() {
  if (!isAdmin()) return;
  _digestStatus('Building preview...');
  try {
    var out = await _digestCall('weekly-digest', { preview: true });
    document.getElementById('digest-preview-content').innerHTML = _digestFrame(out.html);
    document.getElementById('digest-preview').style.display = 'block';
    _digestStatus('Preview only (' + out.counts + '). Nothing was saved.');
  } catch (e) { _digestStatus('Error: ' + e.message, 'var(--error,#c0392b)'); }
}

async function generateWeeklyDigest() {
  if (!isAdmin()) return;
  var btn = document.getElementById('digest-generate-btn');
  btn.disabled = true;
  _digestStatus('Building draft...');
  try {
    var keepNote = await _latestDraftNote();
    var out = await _digestCall('weekly-digest', {});
    if (keepNote && out.id) await _writeDigestNote(out.id, keepNote);
    _digestStatus('Draft ready (' + out.counts + ')' + (keepNote ? ', with your note' : '') + '. Review it under Awaiting Your Approval.', 'var(--gold-text)');
    loadDigestDrafts();
  } catch (e) { _digestStatus('Error: ' + e.message, 'var(--error,#c0392b)'); }
  btn.disabled = false;
}

// Approve: email it to every confirmed subscriber (once), then it appears on the News page.
async function approveDigest(id, sendEmail) {
  if (!isAdmin()) return;
  if (sendEmail) {
    await loadNewsletterSubscriberCount();
    if (!confirm('Email this digest to ' + _newsletterSubscriberCount + ' subscriber(s) and publish it on the News page?' + (await _emailLimitNote(_newsletterSubscriberCount)))) return;
  }
  _digestStatus(sendEmail ? 'Sending...' : 'Publishing...');
  try {
    if (sendEmail) {
      var out = await _digestCall('send-newsletter', { news_id: id });
      _digestStatus('Sent to ' + out.sent + ' of ' + out.total + ' subscribers' + (out.failed ? ' (' + out.failed + ' failed)' : '')
        + (out.remaining ? '. The other ' + out.remaining + ' go out automatically over the next days (daily email limit).' : '') + (out.sent ? ' Published on the News page.' : ''), 'var(--success,#27ae60)');
    } else {
      var r = await _sb.from('news').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', id);
      if (r.error) throw r.error;
      _digestStatus('Published on the News page (not emailed).', 'var(--success,#27ae60)');
    }
    loadDigestDrafts();
    loadDigestHistory();
  } catch (e) { _digestStatus('Error: ' + e.message, 'var(--error,#c0392b)'); }
}

async function deleteDigest(id) {
  if (!isAdmin()) return;
  if (!confirm('Delete this draft? Nothing will be sent this week unless you build a new one.')) return;
  try {
    var del = await _sb.from('news').delete().eq('id', id);
    if (del.error) throw del.error;
    loadDigestDrafts();
  } catch (e) { scNotify('Error: ' + (e.message || 'Unknown')); }
}

// ── Personal note at the top of a digest draft ──
// Stored inside the draft body between <!--note--> markers (comments: invisible in email, and the
// site's sanitizer drops them). The first notes were added by hand without markers; those are
// recognized by their "Dear Friends," opening and replaced the same way.
var DIGEST_NOTE_P = 'style="margin:0 0 14px;color:#1E1810"';
var DIGEST_NOTE_RE = /<!--note-->[\s\S]*?<!--\/note-->|<div style="margin:0 0 28px;padding:0 0 22px[^"]*"><p[^>]*>Dear Friends,<\/p>[\s\S]*?Cameron<\/p><\/div>/;

function _digestNoteText(body) {
  var m = String(body || '').match(DIGEST_NOTE_RE);
  if (!m) return '';
  var paras = (m[0].match(/<p[^>]*>[\s\S]*?<\/p>/g) || []).map(function (p) {
    var div = document.createElement('div');
    div.innerHTML = _noteMarkup(p).replace(/<br\s*\/?>/gi, '\n');
    return div.textContent.trim();
  });
  return paras.filter(function (t) { return t && t !== 'Dear Friends,' && !/^Warmly,/.test(t) && t !== 'Cameron'; }).join('\n\n');
}

// The note's little markup (owner, 2026-12-10), same as weekly-digest/letter.ts: **bold** and
// [words](https link). _noteMarkup turns stored HTML into it for the editor; _noteInline turns it back.
function _noteMarkup(p) {
  return String(p)
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '**$1**')
    .replace(/<a [^>]*href="(https:[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, function (_m, href, words) {
      return '[' + words + '](' + href.replace(/&amp;/g, '&') + ')';
    });
}
function _noteInline(p) {
  return esc(p)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^()\s]+(?:\([^()\s]*\))?)\)/g, function (_m, words, target) {
      var raw = target.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      return /^https:\/\//.test(raw) ? '<a href="' + esc(raw) + '" style="color:#7A5C12;font-weight:700">' + words + '</a>' : words;
    });
}

function _digestNoteHtml(text) {
  var paras = String(text || '').trim().split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
  if (!paras.length) return '';
  return '<!--note--><div style="margin:0 0 28px;padding:0 0 22px;border-bottom:1px solid #E8E2DA">'
    + '<p ' + DIGEST_NOTE_P + '>Dear Friends,</p>'
    + paras.map(function (p) { return '<p ' + DIGEST_NOTE_P + '>' + _noteInline(p).replace(/\n/g, '<br>') + '</p>'; }).join('')
    + '<p style="margin:0;color:#1E1810">Warmly,<br>Cameron</p></div><!--/note-->';
}

async function _writeDigestNote(id, text) {
  var r = await _sb.from('news').select('body').eq('id', id).eq('status', 'pending').single();
  if (r.error) throw r.error;
  var body = String(r.data.body || '').replace(DIGEST_NOTE_RE, '');
  var note = _digestNoteHtml(text);
  if (note) { var i = body.indexOf('>') + 1; body = body.slice(0, i) + note + body.slice(i); }
  var u = await _sb.from('news').update({ body: body }).eq('id', id).eq('status', 'pending');
  if (u.error) throw u.error;
}

async function _latestDraftNote() {
  var r = await _sb.from('news').select('body').eq('status', 'pending').contains('tags', ['weekly-digest'])
    .order('created_at', { ascending: false }).limit(1);
  return r.data && r.data[0] ? _digestNoteText(r.data[0].body) : '';
}

async function saveDigestNote(id) {
  if (!isAdmin()) return;
  var el = document.getElementById('dn-' + id);
  try {
    await _writeDigestNote(id, el ? el.value : '');
    _digestStatus('Note saved.', 'var(--gold-text)');
    loadDigestDrafts();
  } catch (e) { _digestStatus('Error: ' + (e.message || 'could not save the note'), 'var(--error,#c0392b)'); }
}

// ── Send later: date, time and time zone for a draft (owner, 2026-11-06) ──
// Saved on the draft (news.send_at, send_tz). A timer checks every 15 minutes and emails it then, as it reads
// at that moment, so the note and draft can still be changed until it goes.
var DIGEST_TZ_KEY = 'sc_digest_tz';

// The moment (UTC) when a wall clock in a time zone shows this date and time
function _zoneToUtc(day, time, tz) {
  var wanted = new Date(day + 'T' + time + ':00Z').getTime(), guess = wanted;
  for (var i = 0; i < 3; i++) {
    var w = _orgInZone(new Date(guess).toISOString(), tz);
    guess += wanted - new Date(w.day + 'T' + w.time + ':00Z').getTime();
  }
  return new Date(guess);
}

function _digestScheduleHtml(d) {
  var id = esc(d.id), jsId = escJs(d.id);
  if (d.send_at) {
    var tz = d.send_tz || _orgZone();
    var when = new Date(d.send_at).toLocaleString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    return '<div class="digest-schedule is-set"><strong>Scheduled: ' + esc(when) + '</strong> <span>(' + esc(tz.replace(/_/g, ' ')) + ')</span> '
      + '<button class="admin-btn" onclick="cancelDigestSchedule(\'' + jsId + '\')">Cancel schedule</button>'
      + '<div class="digest-note-label">It goes out as the draft reads at that time, within about 15 minutes.</div></div>';
  }
  var tzNow = _orgZone();
  try { tzNow = localStorage.getItem(DIGEST_TZ_KEY) || tzNow; } catch (e) {}
  var t0 = new Date(Date.now() + 864e5), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return '<div class="digest-schedule"><strong>Send later</strong> '
    + '<label>Date <input type="date" id="ds-day-' + id + '" value="' + t0.getFullYear() + '-' + p(t0.getMonth() + 1) + '-' + p(t0.getDate()) + '"></label> '
    + '<label>Time <input type="time" id="ds-time-' + id + '" value="08:00"></label> '
    + '<label>Time zone <select id="ds-tz-' + id + '">' + _evfZoneOptions(tzNow) + '</select></label> '
    + '<button class="admin-btn admin-btn-approve" onclick="scheduleDigest(\'' + jsId + '\')">Approve &amp; schedule</button></div>';
}

// Daily email limit (email_limits, email_daily): today's count, and how many days a send of n will take
async function _emailLimits() {
  var day = new Date().toISOString().slice(0, 10);
  var r = await Promise.all([_sb.from('email_limits').select('daily_cap, bulk_cap').maybeSingle(), _sb.from('email_daily').select('sent').eq('day', day).maybeSingle()]);
  return { cap: (r[0].data || {}).daily_cap || 99, bulk: (r[0].data || {}).bulk_cap || 85, sent: (r[1].data || {}).sent || 0 };
}
async function _emailLimitNote(n) {
  try {
    var l = await _emailLimits(), days = Math.ceil(n / l.bulk);
    return days > 1 ? '\n\nWith the daily limit it goes out to about ' + l.bulk + ' people a day, over ' + days + ' days.' : '';
  } catch (e) { return ''; }
}

async function scheduleDigest(id) {
  if (!isAdmin()) return;
  var v = function (k) { var el = document.getElementById('ds-' + k + '-' + id); return el ? el.value : ''; };
  var day = v('day'), time = v('time'), tz = v('tz');
  if (!day || !time || !tz) { _digestStatus('Please pick the date, time and time zone.', 'var(--error,#c0392b)'); return; }
  var at = _zoneToUtc(day, time, tz);
  if (isNaN(at) || at.getTime() < Date.now()) { _digestStatus('That time has already passed. Please pick a later one.', 'var(--error,#c0392b)'); return; }
  await loadNewsletterSubscriberCount();
  var label = at.toLocaleString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  if (!confirm('Email this digest to ' + _newsletterSubscriberCount + ' subscriber(s) on ' + label + ', and publish it on the News page then?' + (await _emailLimitNote(_newsletterSubscriberCount)))) return;
  try {
    var r = await _sb.from('news').update({ send_at: at.toISOString(), send_tz: tz }).eq('id', id).eq('status', 'pending').is('emailed_at', null);
    if (r.error) throw r.error;
    try { localStorage.setItem(DIGEST_TZ_KEY, tz); } catch (e) {}
    _digestStatus('Scheduled for ' + label + '.', 'var(--success,#27ae60)');
    loadDigestDrafts();
  } catch (e) { _digestStatus('Error: ' + (e.message || 'could not schedule'), 'var(--error,#c0392b)'); }
}

async function cancelDigestSchedule(id) {
  if (!isAdmin()) return;
  try {
    var r = await _sb.from('news').update({ send_at: null, send_tz: null }).eq('id', id).eq('status', 'pending').is('emailed_at', null);
    if (r.error) throw r.error;
    _digestStatus('Schedule cancelled. Nothing will go out until you approve it again.', 'var(--gold-text)');
    loadDigestDrafts();
  } catch (e) { _digestStatus('Error: ' + (e.message || 'could not cancel'), 'var(--error,#c0392b)'); }
}

async function loadDigestDrafts() {
  var el = document.getElementById('digest-drafts');
  if (!el || !sbReady()) return;
  try {
    var r = await _sb.from('news').select('id, title, body, excerpt, created_at, send_at, send_tz')
      .eq('status', 'pending').contains('tags', ['weekly-digest'])
      .order('created_at', { ascending: false }).limit(5);
    if (r.error || !r.data || !r.data.length) {
      el.innerHTML = '<div class="digest-empty">No drafts awaiting approval.</div>';
      return;
    }
    el.innerHTML = r.data.map(function(d) {
      var date = localDate(d.created_at, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      var id = escJs(d.id);
      return '<div class="digest-draft">'
        + '<div class="digest-draft-head"><strong>' + esc(d.title) + '</strong><span>' + esc(date) + '</span></div>'
        + '<div class="digest-draft-sub">' + esc(d.excerpt || '') + '</div>'
        + '<label class="digest-note-label" for="dn-' + esc(d.id) + '">Your note (shown at the top, after "Dear Friends,", signed "Warmly, Cameron"). Leave empty for no note.</label>'
        + '<textarea class="digest-note" id="dn-' + esc(d.id) + '" rows="5">' + esc(_digestNoteText(d.body || '')) + '</textarea>'
        + '<div class="digest-draft-actions"><button class="admin-btn" onclick="saveDigestNote(\'' + id + '\')">Save note</button></div>'
        + '<details><summary>Preview the email</summary>' + _digestFrame(d.body || '') + '</details>'
        + _digestScheduleHtml(d)
        + '<div class="digest-draft-actions">'
        + '<button class="admin-btn admin-btn-approve" onclick="approveDigest(\'' + id + '\', true)">Approve &amp; email now</button>'
        + '<button class="admin-btn" onclick="approveDigest(\'' + id + '\', false)">Publish only</button>'
        + '<button class="admin-btn admin-btn-reject" onclick="deleteDigest(\'' + id + '\')">Delete</button>'
        + '</div></div>';
    }).join('');
  } catch (e) {
    el.innerHTML = '<div class="digest-empty">Error loading drafts.</div>';
  }
}

async function loadDigestHistory() {
  var el = document.getElementById('digest-history');
  if (!el) return;
  if (!sbReady()) { el.innerHTML = '<div class="digest-empty">Not connected</div>'; return; }
  try {
    var r = await _sb.from('news').select('id, title, published_at, emailed_at, emailed_count')
      .eq('status', 'published').contains('tags', ['weekly-digest'])
      .order('published_at', { ascending: false }).limit(8);
    if (r.error || !r.data || !r.data.length) {
      el.innerHTML = '<div class="digest-empty">No past digests yet.</div>';
      return;
    }
    el.innerHTML = r.data.map(function(d) {
      var date = localDate(d.published_at, { month: 'short', day: 'numeric', year: 'numeric' });
      var sent = d.emailed_at ? 'emailed to ' + (d.emailed_count || 0) : 'not emailed';
      return '<div class="digest-hist"><a href="/article/' + esc(d.id) + '" onclick="showDetail(\'news\',\'' + escJs(d.id) + '\');return false;">' + esc(d.title) + '</a>'
        + '<span>' + esc(date) + ' &middot; ' + sent + '</span></div>';
    }).join('');
  } catch (e) {
    el.innerHTML = '<div class="digest-empty">Error loading history.</div>';
  }
}

// ══════════════════════════════════════════
//  MOON PHASE WIDGET
// ══════════════════════════════════════════
(function() {
  var SYNODIC_MONTH = 29.53058867;
  var KNOWN_NEW_MOON = new Date(Date.UTC(2000, 0, 6, 18, 14, 0));

  function getMoonAge(date) {
    var diff = date.getTime() - KNOWN_NEW_MOON.getTime();
    var days = diff / (1000 * 60 * 60 * 24);
    var age = days % SYNODIC_MONTH;
    if (age < 0) age += SYNODIC_MONTH;
    return age;
  }

  function getPhaseInfo(age) {
    var fraction = age / SYNODIC_MONTH;
    var illumination = (1 - Math.cos(2 * Math.PI * fraction)) / 2;
    var phaseName;
    if (age < 1.845) phaseName = 'New Moon';
    else if (age < 7.383) phaseName = 'Waxing Crescent';
    else if (age < 9.228) phaseName = 'First Quarter';
    else if (age < 14.765) phaseName = 'Waxing Gibbous';
    else if (age < 16.610) phaseName = 'Full Moon';
    else if (age < 22.148) phaseName = 'Waning Gibbous';
    else if (age < 23.993) phaseName = 'Last Quarter';
    else if (age < 27.685) phaseName = 'Waning Crescent';
    else phaseName = 'New Moon';
    return { name: phaseName, illumination: Math.round(illumination * 100), fraction: fraction };
  }

  function getMoonDistance(age) {
    var fraction = age / SYNODIC_MONTH;
    return Math.round(384400 - 25100 * Math.cos(2 * Math.PI * fraction * 1.1));
  }

  var ECLIPSES = [
    { date: new Date(2026, 1, 17), type: 'solar', subtype: 'Annular', name: 'Annular Solar Eclipse', emoji: '\uD83C\uDF1E' },
    { date: new Date(2026, 2, 3),  type: 'lunar', subtype: 'Total',   name: 'Total Lunar Eclipse',   emoji: '\uD83C\uDF11' },
    { date: new Date(2026, 7, 12), type: 'solar', subtype: 'Total',   name: 'Total Solar Eclipse',   emoji: '\uD83C\uDF1E' },
    { date: new Date(2026, 7, 28), type: 'lunar', subtype: 'Partial', name: 'Partial Lunar Eclipse', emoji: '\uD83C\uDF17' },
    { date: new Date(2027, 1, 6),  type: 'solar', subtype: 'Annular', name: 'Annular Solar Eclipse', emoji: '\uD83C\uDF1E' },
    { date: new Date(2027, 1, 20), type: 'lunar', subtype: 'Penumbral', name: 'Penumbral Lunar Eclipse', emoji: '\uD83C\uDF15' },
    { date: new Date(2027, 6, 18), type: 'lunar', subtype: 'Penumbral', name: 'Penumbral Lunar Eclipse', emoji: '\uD83C\uDF15' },
    { date: new Date(2027, 7, 2),  type: 'solar', subtype: 'Total',   name: 'Total Solar Eclipse',   emoji: '\uD83C\uDF1E' },
    { date: new Date(2028, 0, 12), type: 'lunar', subtype: 'Partial', name: 'Partial Lunar Eclipse', emoji: '\uD83C\uDF17' },
    { date: new Date(2028, 0, 26), type: 'solar', subtype: 'Annular', name: 'Annular Solar Eclipse', emoji: '\uD83C\uDF1E' },
    { date: new Date(2028, 6, 6),  type: 'lunar', subtype: 'Partial', name: 'Partial Lunar Eclipse', emoji: '\uD83C\uDF17' },
    { date: new Date(2028, 6, 22), type: 'solar', subtype: 'Total',   name: 'Total Solar Eclipse',   emoji: '\uD83C\uDF1E' },
    { date: new Date(2028, 11, 31), type: 'lunar', subtype: 'Total',  name: 'Total Lunar Eclipse',   emoji: '\uD83C\uDF11' }
  ];

  function getUpcomingPhases(age) {
    var phases = [
      { name: 'New Moon', emoji: '\uD83C\uDF11', center: 0 },
      { name: 'First Quarter', emoji: '\uD83C\uDF13', center: 7.383 },
      { name: 'Full Moon', emoji: '\uD83C\uDF15', center: 14.765 },
      { name: 'Last Quarter', emoji: '\uD83C\uDF17', center: 22.148 }
    ];
    var upcoming = [];
    var now = new Date();
    phases.forEach(function(p) {
      var daysUntil = p.center - age;
      if (daysUntil <= 0) daysUntil += SYNODIC_MONTH;
      if (daysUntil < 1) daysUntil += SYNODIC_MONTH;
      upcoming.push({ name: p.name, emoji: p.emoji, date: new Date(now.getTime() + daysUntil * 86400000), daysUntil: Math.round(daysUntil), isEclipse: false });
    });
    ECLIPSES.forEach(function(e) {
      var diff = (e.date.getTime() - now.getTime()) / 86400000;
      if (diff > 0 && diff < 180) {
        upcoming.push({ name: e.name, emoji: e.emoji, date: e.date, daysUntil: Math.round(diff), isEclipse: true, eclipseType: e.subtype + ' ' + (e.type === 'solar' ? 'Solar' : 'Lunar') });
      }
    });
    upcoming.sort(function(a, b) { return a.daysUntil - b.daysUntil; });
    return upcoming.slice(0, 4);
  }

  function drawMoon(canvas, fraction) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height, cx = w / 2, cy = h / 2, r = w / 2 - 4;
    ctx.clearRect(0, 0, w, h);
    var glow = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r + 8);
    glow.addColorStop(0, 'rgba(200,200,180,0.08)');
    glow.addColorStop(1, 'rgba(200,200,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#2a2a3a'; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    // Lit region traced row by row: between the limb and the terminator.
    // fraction: 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter.
    // Waxing lights the right side, waning the left (northern hemisphere view).
    var c = Math.cos(2 * Math.PI * fraction), waxing = fraction <= 0.5, steps = 64, k, y, sx;
    ctx.beginPath();
    for (k = 0; k <= steps; k++) {            // limb, top to bottom
      y = -r + (2 * r * k) / steps; sx = Math.sqrt(Math.max(0, r * r - y * y));
      var xl = waxing ? sx : -sx;
      if (k === 0) ctx.moveTo(cx + xl, cy + y); else ctx.lineTo(cx + xl, cy + y);
    }
    for (k = steps; k >= 0; k--) {            // terminator, bottom to top
      y = -r + (2 * r * k) / steps; sx = Math.sqrt(Math.max(0, r * r - y * y));
      ctx.lineTo(cx + (waxing ? c * sx : -c * sx), cy + y);
    }
    ctx.closePath();
    ctx.fillStyle = '#e8e4d4'; ctx.fill();
    [[0.3,0.35,0.08],[0.55,0.6,0.06],[0.4,0.7,0.05],[0.65,0.35,0.04],[0.5,0.45,0.07],[0.35,0.55,0.03]].forEach(function(c) {
      ctx.beginPath(); ctx.arc(cx + (c[0] - 0.5) * r * 2, cy + (c[1] - 0.5) * r * 2, c[2] * r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fill();
    });
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(100,100,120,0.2)'; ctx.lineWidth = 1; ctx.stroke();
  }

  function renderMoon() {
    var canvas = document.getElementById('moon-canvas');
    if (!canvas) return;
    var now = new Date();
    var age = getMoonAge(now);
    var info = getPhaseInfo(age);
    var distance = getMoonDistance(age);
    var upcoming = getUpcomingPhases(age);
    drawMoon(canvas, info.fraction);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', info.name + ', ' + info.illumination + '% illuminated');
    document.getElementById('moon-phase-name').textContent = info.name;
    document.getElementById('moon-illumination').textContent = info.illumination + '% illuminated';
    document.getElementById('moon-age').textContent = age.toFixed(1) + ' days';
    document.getElementById('moon-distance').textContent = (distance / 1000).toFixed(0) + 'k km';
    document.getElementById('moon-cycle-fill').style.width = ((age / SYNODIC_MONTH) * 100) + '%';
    document.getElementById('moon-cycle-label').textContent = 'Day ' + Math.floor(age) + ' of ' + SYNODIC_MONTH.toFixed(1);
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var upHtml = '';
    upcoming.forEach(function(u) {
      var dateStr = months[u.date.getMonth()] + ' ' + u.date.getDate();
      if (u.isEclipse) {
        upHtml += '<div class="moon-next-row eclipse"><span>' + u.emoji + ' ' + u.name + '<span class="moon-eclipse-type">' + u.eclipseType + '</span></span><span>' + dateStr + '</span></div>';
      } else {
        upHtml += '<div class="moon-next-row"><span>' + u.emoji + ' ' + u.name + '</span><span>' + dateStr + '</span></div>';
      }
    });
    document.getElementById('moon-upcoming').innerHTML = upHtml;
  }
  renderMoon();
  setInterval(renderMoon, 3600000);
})();

// ── INIT I18N ──
if (typeof SC_I18N !== 'undefined') SC_I18N.init();


// ═══════════════════════ v1.10: VIDEO OF THE WEEK + YOUTUBE CHANNELS + TOP 50 BOOKS ═══════════════════════
var YT_CATEGORIES = {"goetheanum": "Goetheanum & Sections", "society": "Anthroposophical Societies & Branches", "steiner-lectures": "Rudolf Steiner Lectures & Readings", "lecturer": "Lecturers & Teachers", "study-group": "Study, Meditation & Training", "waldorf": "Waldorf / Steiner Education", "biodynamic": "Biodynamic Agriculture", "eurythmy": "Eurythmy & Performing Arts", "medicine": "Anthroposophic Medicine", "camphill": "Camphill & Social Therapy", "christian-community": "The Christian Community", "publisher": "Publishers", "other": "Other"};
var YT_CHANNELS_SEED = [{"slug":"goetheanum","name":"Goetheanum","url":"https://www.youtube.com/channel/UCHd8RnL9WYIqCwH_SkPo8DQ","language":"DE/EN","category":"goetheanum","description":"Official channel of the Goetheanum in Dornach: lectures, conference recordings, Goetheanum TV excerpts.","verified":true},{"slug":"goetheanum-deutsch","name":"Goetheanum (deutsch)","url":"https://www.youtube.com/c/goetheanumdeutsch","language":"DE","category":"goetheanum","description":"German-language Goetheanum channel with talks and event documentation.","verified":true},{"slug":"goetheanum-studium","name":"Goetheanum Studium","url":"https://www.youtube.com/channel/UC6fRCIOT7f3UrtQrnwtiPJg","language":"DE/EN","category":"goetheanum","description":"The Goetheanum study programme: introductory courses and student projects.","verified":true},{"slug":"sektion-landwirtschaft","name":"Section for Agriculture at the Goetheanum","url":"https://www.youtube.com/@sektionfurlandwirtschaft7242","language":"DE/EN","category":"biodynamic","description":"Agriculture conference lectures and biodynamic research talks from the Goetheanum.","verified":true},{"slug":"medical-section-goetheanum","name":"Medical Section at the Goetheanum","url":"https://www.youtube.com/@medicalsectiongoetheanum","language":"EN/DE","category":"medicine","description":"Anthroposophic medicine lectures and conference recordings from the School of Spiritual Science.","verified":true},{"slug":"anthroposophy-usa","name":"Anthroposophical Society in America","url":"https://www.youtube.com/@AnthroposophyUSA","language":"EN","category":"society","description":"Video lectures, conferences and community events from the ASA.","verified":true},{"slug":"asa-faust-branch","name":"ASA Faust Branch, Sacramento","url":"https://www.youtube.com/@asafaustbranchsacramento","language":"EN","category":"society","description":"Recorded branch lectures and study evenings from Sacramento.","verified":true},{"slug":"ag-stuttgart","name":"Anthroposophische Gesellschaft Stuttgart","url":"https://www.youtube.com/c/AnthroposophischeGesellschaftStuttgart","language":"DE","category":"society","description":"Lectures from the Rudolf Steiner Haus Stuttgart.","verified":true},{"slug":"center-for-anthroposophy","name":"Center for Anthroposophy","url":"https://www.youtube.com/channel/UC3OoQXqjUVLOfvqP9blyKBA","language":"EN","category":"study-group","description":"Wilton, NH: Waldorf teacher education and anthroposophy foundation courses.","verified":true},{"slug":"anthroworld","name":"AnthroWorld","url":"https://www.youtube.com/@anthroworld_anthroposophie","language":"DE","category":"other","description":"Anthroposophy made accessible: interviews and explainer videos.","verified":true},{"slug":"rsp-audio","name":"Rudolf Steiner Press Audio","url":"https://www.youtube.com/@RudolfSteinerPressAudio","language":"EN","category":"steiner-lectures","description":"Full audiobook readings of Steiner's lectures and books in English.","verified":true},{"slug":"rudolf-steiner-press","name":"Rudolf Steiner Press","url":"https://www.youtube.com/channel/UC9vJp_fc4eEpQCo7g70MYxA","language":"EN","category":"publisher","description":"Book presentations and author talks from the UK publisher.","verified":true},{"slug":"steinerbooks","name":"SteinerBooks / Anthroposophic Press","url":"https://www.youtube.com/c/SteinerBooksAnthroposophicPress","language":"EN","category":"publisher","description":"Book launches, author interviews and lecture recordings.","verified":true},{"slug":"word-of-rudolf-steiner","name":"Word of Rudolf Steiner","url":"https://www.youtube.com/channel/UCOwvwoBewlGL69WmM2LxUFQ","language":"EN","category":"steiner-lectures","description":"English readings of Rudolf Steiner lectures and texts.","verified":true},{"slug":"rudolf-steiner-official","name":"Rudolf Steiner Official","url":"https://www.youtube.com/@RudolfSteinerOfficial","language":"EN","category":"steiner-lectures","description":"Narrated presentations of Steiner's lectures and ideas.","verified":false},{"slug":"rudolf-joseph-lorenz-steiner","name":"Rudolf Steiner ~ Anthroposophy","url":"https://www.youtube.com/@RudolfJosephLorenzSteiner","language":"EN","category":"steiner-lectures","description":"Lecture readings and anthroposophical topics in English.","verified":true},{"slug":"rs-anthroposophy-waldorf","name":"Rudolf Steiner Anthroposophy Waldorf","url":"https://www.youtube.com/c/RudolfSteinerAnthroposophyWaldorf","language":"EN","category":"steiner-lectures","description":"Steiner, anthroposophy and Waldorf education through readings and talks.","verified":true},{"slug":"rs-anthroposophie-de","name":"Rudolf Steiner und die Anthroposophie","url":"https://www.youtube.com/@Rudolf-Steiner-Anthroposophie","language":"DE","category":"steiner-lectures","description":"German readings of Steiner lectures and explanatory videos.","verified":true},{"slug":"rs-audiobuecher","name":"Rudolf Steiner Audiobücher","url":"https://www.youtube.com/channel/UCjeAmyLK5V2w3xUV8GCnULg","language":"DE","category":"steiner-lectures","description":"German audiobook readings of the Gesamtausgabe.","verified":true},{"slug":"angelina-liest","name":"Angelina liest Rudolf Steiner","url":"https://www.youtube.com/@AngelinaliestRudolfSteiner","language":"DE","category":"steiner-lectures","description":"German readings of Steiner lectures by a single narrator.","verified":true},{"slug":"anthro-meditation","name":"Anthroposophische Meditation","url":"https://www.youtube.com/channel/UCv8u5DA8SknblsW3j6Cg_7w","language":"DE","category":"study-group","description":"Anthroposophical meditation practice based on Steiner's exercises.","verified":true},{"slug":"soi-esprit","name":"Soi-esprit Info (Rudolf Steiner, Anthroposophie)","url":"https://www.youtube.com/channel/UCv-8cGJpbPdU1W8gYAaCk_A","language":"FR","category":"steiner-lectures","description":"French readings and presentations of Steiner's anthroposophy.","verified":true},{"slug":"editorial-antroposofica","name":"Editorial Antroposófica","url":"https://www.youtube.com/@editorialantroposofica","language":"ES","category":"publisher","description":"Spanish-language publisher (Argentina): book presentations and lectures.","verified":true},{"slug":"editora-antroposofica-br","name":"Editora e Livraria Antroposófica","url":"https://www.youtube.com/editoraelivrariaantroposofica","language":"PT","category":"publisher","description":"Brazilian publisher and bookshop: talks and book launches.","verified":true},{"slug":"escola-waldorf-rs","name":"Escola Waldorf Rudolf Steiner (São Paulo)","url":"https://www.youtube.com/c/EscolaWaldorfRudolfSteiner","language":"PT","category":"waldorf","description":"Pedagogy talks and school life from Brazil's oldest Waldorf school.","verified":true},{"slug":"waldorftv-ru","name":"WaldorfTV (ВальдорфТВ)","url":"https://www.youtube.com/channel/UClnXhHfpuHyN032RRihX4RQ","language":"RU","category":"waldorf","description":"Russian talks on Waldorf pedagogy and anthroposophy.","verified":true},{"slug":"gaad","name":"GAÄD: Anthroposophic Physicians in Germany","url":"https://www.youtube.com/@gaad-gesellschaftanthropos4600","language":"DE","category":"medicine","description":"Medical lectures and patient information from the German physicians' association.","verified":true},{"slug":"eurythmy4you","name":"eurythmy4you","url":"https://www.youtube.com/@eurythmy","language":"EN","category":"eurythmy","description":"Guided online eurythmy exercises.","verified":true},{"slug":"cynthia-hoven","name":"Cynthia Hoven Eurythmy","url":"https://www.youtube.com/channel/UCA9ix0QIxW3_ZB5s6FyXkPg","language":"EN","category":"eurythmy","description":"Eurythmy demonstrations and teaching videos.","verified":true},{"slug":"eurythmy-in-progress","name":"Eurythmy in Progress","url":"https://www.youtube.com/channel/UCSvBO4LhxDfzrfGdxuK-IiA","language":"EN","category":"eurythmy","description":"Contemporary eurythmy performance and training.","verified":true},{"slug":"sound-circle-eurythmy","name":"Sound Circle Eurythmy","url":"https://www.youtube.com/@soundcircleeurythmy2735","language":"EN","category":"eurythmy","description":"Seattle-area eurythmy training: performances and courses.","verified":true},{"slug":"eurythmeum-ch","name":"Eurythmeum CH","url":"https://www.youtube.com/channel/UCQJCFt8f3yUEF1xQiIDoprg","language":"DE","category":"eurythmy","description":"Swiss eurythmy training school: performances and training insights.","verified":true},{"slug":"logos-eurythmie","name":"Logos Eurythmie","url":"https://www.youtube.com/logoseurythmie","language":"DE","category":"eurythmy","description":"German eurythmy ensemble stage performances.","verified":true},{"slug":"septim-eurythmy","name":"SEPTIM Eurythmy","url":"https://www.youtube.com/channel/UCaWcyj14f2Pp39d8sb5eNsA","language":"EN","category":"eurythmy","description":"Eurythmy ensemble performance pieces.","verified":true},{"slug":"creative-eurythmy","name":"Creative Eurythmy","url":"https://www.youtube.com/channel/UCSs73zfN03jqsKpiNK80j4Q","language":"EN","category":"eurythmy","description":"Eurythmy exercises and creative movement.","verified":true},{"slug":"dedae","name":"DeDae: Dutch Eurythmy Dance Ensemble","url":"https://www.youtube.com/channel/UCYm5lwQl959gUVLcCblpkRw","language":"NL","category":"eurythmy","description":"Dutch eurythmy ensemble stage performances.","verified":true},{"slug":"demeter-international","name":"Biodynamic Federation Demeter International","url":"https://www.youtube.com/channel/UCX0s2VZR8Ksc8eDsIh8nlaw","language":"EN","category":"biodynamic","description":"Films on biodynamic farms, standards and Demeter worldwide.","verified":true},{"slug":"demeter-france","name":"Demeter France","url":"https://www.youtube.com/channel/UCogeXJIOkO0R-40T8u7S5Xg","language":"FR","category":"biodynamic","description":"Biodynamic farming and certification in French.","verified":true},{"slug":"bda-uk","name":"Biodynamic Association UK","url":"https://www.youtube.com/channel/UCCt0Mvn8JyNcvZRHJvJDMOw","language":"EN","category":"biodynamic","description":"Introductory biodynamic gardening videos and farm case studies.","verified":true},{"slug":"bda-usa","name":"Biodynamic Demeter Alliance (USA)","url":"https://www.youtube.com/channel/UCGtcLHBlDbqwxLc1DSJZoaw","language":"EN","category":"biodynamic","description":"North American conference talks and webinars.","verified":true},{"slug":"dennis-klocek","name":"Soil, Soul and Spirit with Dennis Klocek","url":"https://www.youtube.com/channel/UCORbXs0BkyvGF2K38n6ouzQ","language":"EN","category":"lecturer","description":"Goethean science, alchemy, biodynamics and meditation.","verified":true},{"slug":"ecswe","name":"European Council for Steiner Waldorf Education","url":"https://www.youtube.com/channel/UCnBqS6GTl2n9tM3OLrB2Yrw","language":"EN","category":"waldorf","description":"Policy and pedagogy videos from the European umbrella body.","verified":true},{"slug":"waldorf-training-lectures","name":"Waldorf Training Lectures","url":"https://www.youtube.com/channel/UCfUJilIaWlOXWidrnBuKtgA","language":"EN","category":"waldorf","description":"Recorded Waldorf teacher-training lectures.","verified":true},{"slug":"waldorfish","name":"Waldorfish","url":"https://www.youtube.com/channel/UCo3XaQeuf276rtXMOJKgViQ","language":"EN","category":"waldorf","description":"Online courses for Waldorf teachers and homeschoolers, especially the arts.","verified":true},{"slug":"simply-waldorf","name":"Simply Waldorf","url":"https://www.youtube.com/channel/UCxh8dy78xEX78ek7q8feQVg","language":"EN","category":"waldorf","description":"Waldorf homeschooling and family rhythm.","verified":true},{"slug":"waldorf-essentials","name":"Waldorf Essentials with Melisa Nielsen","url":"https://www.youtube.com/channel/UC4uSpWWVigJIFd6cfwJkUSA","language":"EN","category":"waldorf","description":"Waldorf homeschool curriculum and parenting.","verified":true},{"slug":"acorn-hill","name":"Acorn Hill Waldorf Kindergarten and Nursery","url":"https://www.youtube.com/channel/UC6O4ve2M4T1DOspqvMR3ELA","language":"EN","category":"waldorf","description":"Circle songs, stories and puppet plays for early childhood.","verified":true},{"slug":"green-meadow","name":"Green Meadow Waldorf School","url":"https://www.youtube.com/channel/UCUVnXW0y7nHXxphldjsML9A","language":"EN","category":"waldorf","description":"School events, talks and student performances (Chestnut Ridge, NY).","verified":true},{"slug":"washington-waldorf","name":"Washington Waldorf School","url":"https://www.youtube.com/channel/UCFZftRlR8uxQq8JDW8awxhA","language":"EN","category":"waldorf","description":"School life and education talks (Bethesda, MD).","verified":true},{"slug":"pedagogie-steiner-waldorf","name":"Pédagogie Steiner Waldorf","url":"https://www.youtube.com/channel/UC0L1GmfLpYkikBzDxE0U8Lw","language":"FR","category":"waldorf","description":"French federation of Steiner-Waldorf schools.","verified":true},{"slug":"camphill-scotland","name":"Camphill Scotland","url":"https://www.youtube.com/channel/UCaeV5f5hQgcvm8AwGXUbORw","language":"EN","category":"camphill","description":"Films about community life and social therapy in Scotland.","verified":true},{"slug":"camphill-village-trust","name":"Camphill Village Trust","url":"https://www.youtube.com/channel/UCSiZ3lBj8xuv65Ca2v1NJlQ","language":"EN","category":"camphill","description":"UK Camphill communities: resident stories and news.","verified":true},{"slug":"camphill-school-aberdeen","name":"Camphill School Aberdeen","url":"https://www.youtube.com/channel/UCl3oUdWPwayC2lvQ_4gt5EA","language":"EN","category":"camphill","description":"The original Camphill school: curative education and school life.","verified":true},{"slug":"triform-camphill","name":"Triform Camphill Community","url":"https://www.youtube.com/channel/UCG3s8p8XAfu171NxbR_yZvQ","language":"EN","category":"camphill","description":"Camphill community in Hudson, NY.","verified":true},{"slug":"camphill-soltane","name":"Camphill Soltane","url":"https://www.youtube.com/channel/UCSxGY984_jzbwMERL3I9RPg","language":"EN","category":"camphill","description":"Community life, craft and farm videos (Pennsylvania).","verified":true},{"slug":"camphill-west-coast","name":"Camphill Village West Coast","url":"https://www.youtube.com/channel/UC-n63icUnjCVb5bW9rDZTcQ","language":"EN","category":"camphill","description":"Camphill community and biodynamic farm near Cape Town.","verified":true},{"slug":"camphill-mourne-grange","name":"Camphill Community Mourne Grange","url":"https://www.youtube.com/channel/UCn5xn_O7rDyLDGVvsCd6OWw","language":"EN","category":"camphill","description":"Community and craft workshop films (Northern Ireland).","verified":true},{"slug":"camphill-devon","name":"Camphill Devon","url":"https://www.youtube.com/channel/UCU9gNp82rBurbcpy81PgPaA","language":"EN","category":"camphill","description":"Camphill Devon community news and resident stories.","verified":true},{"slug":"camphill-school-beaver-run","name":"The Camphill School (Beaver Run)","url":"https://www.youtube.com/channel/UCNDKV2ZtrA9XwhANrVJR84Q","language":"EN","category":"camphill","description":"Camphill school for children in Pennsylvania.","verified":true},{"slug":"threefold-mankind-chicago","name":"Three-Fold Mankind, Chicago Program Initiative","url":"https://www.youtube.com/@VidarGroup","language":"EN","category":"society","description":"Chicago initiative for social threefolding: talks and study programs on Steiner's social ideas.","verified":true},{"slug":"weltenwandler","name":"Weltenwandler: Komm in dein Licht","url":"https://www.youtube.com/@Weltenwandler-KommindeinLi-z1e","language":"DE","category":"study-group","description":"Rudolf Steiner's path of inner development explained for newcomers to anthroposophy, with talks on karma and personal growth.","verified":true},{"slug":"hazel-archer-ginsberg","name":"Hazel Archer-Ginsberg","url":"https://www.youtube.com/@hazelarcher-ginsberg8747","language":"EN","category":"lecturer","description":"Spiritual research into the festival life of anthroposophy and the New Mysteries.","verified":true},{"slug":"michaeliten","name":"Michaeliten","url":"https://www.youtube.com/@Michaeliten-org","language":"DE","category":"study-group","description":"Webinars on the New Mysteries and today's spiritual challenges, including technology and artificial intelligence.","verified":true},{"slug":"rudolf-steiner-branch-chicago","name":"Rudolf Steiner Branch, Chicago","url":"https://www.youtube.com/@rudolfsteinerbranch-chicag8994","language":"EN","category":"society","description":"Talks and study programs from the Chicago branch of the Anthroposophical Society, introducing spiritual science to members and friends.","verified":true},{"slug":"dj-elliott","name":"D J Elliott","url":"https://www.youtube.com/@DJElliott142857","language":"EN","category":"steiner-lectures","description":"Readings of Rudolf Steiner lectures (such as The Michael Imagination) alongside films on Gurdjieff, Maurice Nicoll, art and esoteric philosophy, by author Debbie Elliott.","verified":true},{"slug":"philosophy-of-freedom","name":"Philosophy Of Freedom","url":"https://www.youtube.com/@scienceoffreedom","language":"EN","category":"study-group","description":"A chapter-by-chapter study of Rudolf Steiner's Philosophy of Freedom: free thinking as the foundation of ethical individualism and social life.","verified":true}];
var TOP50_BOOKS = [{"rank":1,"title":"How to Know Higher Worlds","author":"Rudolf Steiner","ga_number":"GA 10","category":"Inner Development","isbn13":"9780880103725","blurb":"Steiner's core handbook for the meditative path and the moral conditions of spiritual training.","free_online_url":"https://rsarchive.org/Books/GA010/","cover":"/img/covers/top50-1.jpg","guide_url":"https://www.ime.usp.br/~vwsetzer/Setzer-Know-Higher-Worlds.pdf","guide_label":"Study guide: 173 soul attitudes (Setzer, PDF)"},{"rank":2,"title":"Theosophy: An Introduction to the Spiritual Processes in Human Life and in the Cosmos","author":"Rudolf Steiner","ga_number":"GA 9","category":"Foundational","isbn13":"9780880103732","blurb":"The clearest systematic account of body, soul and spirit, reincarnation and karma, and the soul and spirit worlds.","free_online_url":"https://rsarchive.org/Books/GA009/","cover":"/img/covers/top50-2.jpg"},{"rank":3,"title":"The Philosophy of Freedom (The Philosophy of Spiritual Activity)","author":"Rudolf Steiner","ga_number":"GA 4","category":"Foundational","isbn13":"9781855842564","blurb":"Steiner's epistemological and ethical cornerstone: spiritual knowledge grounded in the free activity of thinking.","free_online_url":"https://rsarchive.org/Books/GA004/","cover":"/img/covers/top50-3.jpg"},{"rank":4,"title":"An Outline of Esoteric Science","author":"Rudolf Steiner","ga_number":"GA 13","category":"Foundational","isbn13":"9780880104098","blurb":"The comprehensive cosmology: human constitution, sleep and death, cosmic evolution, and the path of knowledge.","free_online_url":"https://rsarchive.org/Books/GA013/","cover":"/img/covers/top50-4.jpg"},{"rank":5,"title":"Christianity as Mystical Fact","author":"Rudolf Steiner","ga_number":"GA 8","category":"Christology","isbn13":"9780880104364","blurb":"The Mystery of Golgotha as the fulfilment of the ancient mystery schools; the seed of anthroposophical Christology.","free_online_url":"https://rsarchive.org/Books/GA008/","cover":"/img/covers/top50-5.jpg"},{"rank":6,"title":"Autobiography: Chapters in the Course of My Life","author":"Rudolf Steiner","ga_number":"GA 28","category":"Biography & History","isbn13":"9780880106009","blurb":"Steiner's own account of his development from Austrian childhood to the founding of anthroposophy.","free_online_url":"https://rsarchive.org/Books/GA028/","cover":"/img/covers/top50-6.jpg"},{"rank":7,"title":"The Foundations of Human Experience (Study of Man)","author":"Rudolf Steiner","ga_number":"GA 293","category":"Education & Parenting","isbn13":"9780880103923","blurb":"The 1919 teacher-training lectures that remain the pedagogical foundation of every Waldorf school.","free_online_url":"https://wn.rsarchive.org/Education/_pdf/Foundations_of_Human_Experience.pdf","cover":"/img/covers/top50-7.jpg"},{"rank":8,"title":"Agriculture Course: The Birth of the Biodynamic Method","author":"Rudolf Steiner","ga_number":"GA 327","category":"Biodynamic","isbn13":"9781855841482","blurb":"The eight Koberwitz lectures of 1924 from which the worldwide biodynamic movement grew.","free_online_url":null,"cover":"/img/covers/top50-8.jpg"},{"rank":9,"title":"The Fifth Gospel: From the Akashic Record","author":"Rudolf Steiner","ga_number":"GA 148","category":"Christology","isbn13":"9781855846821","blurb":"Steiner's most intimate spiritual-research account of the life of Jesus of Nazareth.","free_online_url":null,"cover":"/img/covers/top50-9.jpg"},{"rank":10,"title":"Manifestations of Karma","author":"Rudolf Steiner","ga_number":"GA 120","category":"Karma & Reincarnation","isbn13":"9781855840584","blurb":"The most accessible lecture cycle on how karma works through illness, accident, heredity and destiny.","free_online_url":"https://wn.rsarchive.org/Lectures/GA120/English/RSP1984/ManKar_index.html","cover":"/img/covers/top50-10.jpg"},{"rank":11,"title":"The Calendar of the Soul","author":"Rudolf Steiner","ga_number":"GA 40","category":"Inner Development","isbn13":"9781621483304","blurb":"Fifty-two weekly verses uniting the soul's inner life with the rhythm of the seasons.","free_online_url":null,"cover":"/img/covers/top50-11.jpg"},{"rank":12,"title":"Towards Social Renewal: Rethinking the Basis of Society","author":"Rudolf Steiner","ga_number":"GA 23","category":"Social Life","isbn13":"9781855840720","blurb":"The founding text of social threefolding: autonomous cultural, political and economic spheres.","free_online_url":"https://rsarchive.org/Books/GA023/","cover":"/img/covers/top50-12.jpg"},{"rank":13,"title":"The Education of the Child in the Light of Spiritual Science","author":"Rudolf Steiner","ga_number":"GA 34","category":"Education & Parenting","isbn13":"9780880104142","blurb":"The seminal 1907 essay on the seven-year phases of childhood: the shortest introduction to Waldorf principles.","free_online_url":"https://wn.rsarchive.org/Articles/EduChild/EduChi_index.html","cover":"/img/covers/top50-13.jpg"},{"rank":14,"title":"The Kingdom of Childhood","author":"Rudolf Steiner","ga_number":"GA 311","category":"Education & Parenting","isbn13":null,"blurb":"The warm, practical Torquay lectures of 1924, the favourite starting point for new Waldorf teachers and parents.","free_online_url":"https://wn.rsarchive.org/Education/_pdf/The_Kingdom_of_Childhood.pdf"},{"rank":15,"title":"Extending Practical Medicine (Fundamentals of Therapy)","author":"Rudolf Steiner and Ita Wegman","ga_number":"GA 27","category":"Medicine","isbn13":"9781855840805","blurb":"The founding text of anthroposophic medicine, co-written with Ita Wegman in Steiner's final year.","free_online_url":"https://rsarchive.org/Books/GA027/","cover":"/img/covers/top50-15.jpg"},{"rank":16,"title":"The Spiritual Hierarchies and the Physical World","author":"Rudolf Steiner","ga_number":"GA 110","category":"Foundational","isbn13":"9780880106016","blurb":"The Düsseldorf lectures on the angelic hierarchies and their work in planetary evolution.","free_online_url":null,"cover":"/img/covers/top50-16.jpg"},{"rank":17,"title":"Start Now! A Book of Soul and Spiritual Exercises","author":"Rudolf Steiner (ed. Christopher Bamford)","ga_number":null,"category":"Inner Development","isbn13":"9780880105262","blurb":"The best single anthology of Steiner's meditations and practical exercises for beginners.","free_online_url":null,"cover":"/img/covers/top50-17.jpg"},{"rank":18,"title":"Verses and Meditations","author":"Rudolf Steiner","ga_number":null,"category":"Inner Development","isbn13":"9781855841970","blurb":"Steiner's mantric verses, including the Foundation Stone Meditation, in German and English.","free_online_url":null,"cover":"/img/covers/top50-18.jpg"},{"rank":19,"title":"Practical Advice to Teachers","author":"Rudolf Steiner","ga_number":"GA 294","category":"Education & Parenting","isbn13":null,"blurb":"Companion course to Foundations of Human Experience, covering the actual teaching of each subject.","free_online_url":"https://wn.rsarchive.org/Education/_pdf/Practical_Advice_to_Teachers.pdf"},{"rank":20,"title":"Introducing Anthroposophical Medicine","author":"Rudolf Steiner","ga_number":"GA 312","category":"Medicine","isbn13":"9780880106429","blurb":"The first medical course for physicians: the threefold and fourfold human being in health and illness.","free_online_url":null,"cover":"/img/covers/top50-20.jpg"},{"rank":21,"title":"Eurythmy as Visible Speech","author":"Rudolf Steiner","ga_number":"GA 279","category":"Arts & Eurythmy","isbn13":"9781855845688","blurb":"The speech-eurythmy course of 1924, the primary source for the art of movement Steiner created.","free_online_url":null,"cover":"/img/covers/top50-21.jpg"},{"rank":22,"title":"Phases: The Spiritual Rhythms of Adult Life","author":"Bernard Lievegoed","ga_number":null,"category":"Biography & History","isbn13":"9781855840560","blurb":"The classic anthroposophical account of the seven-year phases of adult biography.","free_online_url":null,"cover":"/img/covers/top50-22.jpg"},{"rank":23,"title":"Saving the Appearances: A Study in Idolatry","author":"Owen Barfield","ga_number":null,"category":"Goethean Science","isbn13":"9780819562050","blurb":"Barfield's masterwork on the evolution of consciousness, the most influential anthroposophical book in mainstream letters.","free_online_url":null,"cover":"/img/covers/top50-23.jpg"},{"rank":24,"title":"The First Three Years of the Child","author":"Karl König","ga_number":null,"category":"Education & Parenting","isbn13":"9781782508472","blurb":"The Camphill founder's study of walking, speaking and thinking as the awakening of the human spirit.","free_online_url":null,"cover":"/img/covers/top50-24.jpg"},{"rank":25,"title":"Rudolf Steiner and the Founding of the New Mysteries","author":"Sergei O. Prokofieff","ga_number":null,"category":"Biography & History","isbn13":"9781912230044","blurb":"The major esoteric study of Steiner's mission and the 1923 Christmas Foundation Meeting.","free_online_url":null,"cover":"/img/covers/top50-25.jpg"},{"rank":26,"title":"Stages of Consciousness: Meditations on the Boundaries of the Soul","author":"Georg Kühlewind","ga_number":null,"category":"Inner Development","isbn13":"9781584208686","blurb":"A rigorous modern guide to attention, thinking and meditation in the tradition of The Philosophy of Freedom.","free_online_url":null,"cover":"/img/covers/top50-26.jpg"},{"rank":27,"title":"The Three Years: The Life of Christ Between Baptism and Ascension","author":"Emil Bock","ga_number":null,"category":"Christology","isbn13":null,"blurb":"The Christian Community priest's widely read anthroposophical reading of the Gospels.","free_online_url":null,"cover":"/img/covers/top50-27.jpg"},{"rank":28,"title":"You Are Your Child's First Teacher","author":"Rahima Baldwin Dancy","ga_number":null,"category":"Education & Parenting","isbn13":"9781607743026","blurb":"The best-selling Waldorf-inspired parenting guide for birth to age six.","free_online_url":null,"cover":"/img/covers/top50-28.jpg"},{"rank":29,"title":"Pfeiffer's Introduction to Biodynamics","author":"Ehrenfried Pfeiffer","ga_number":null,"category":"Biodynamic","isbn13":"9780863158483","blurb":"Steiner's closest agricultural collaborator explains the preparations and soil fertility in plain language.","free_online_url":null,"cover":"/img/covers/top50-29.jpg"},{"rank":30,"title":"A Life for the Spirit: Rudolf Steiner in the Crosscurrents of Our Time","author":"Henry Barnes","ga_number":null,"category":"Biography & History","isbn13":"9780880103954","blurb":"The standard concise English biography of Steiner by a long-time leader of the ASA.","free_online_url":null,"cover":"/img/covers/top50-30.jpg"},{"rank":31,"title":"Meditation as Contemplative Inquiry: When Knowing Becomes Love","author":"Arthur Zajonc","ga_number":null,"category":"Inner Development","isbn13":"9781584200628","blurb":"A physicist's practical, non-sectarian path of meditation rooted in Steiner and Goethe.","free_online_url":null,"cover":"/img/covers/top50-31.jpg"},{"rank":32,"title":"The Wholeness of Nature: Goethe's Way of Science","author":"Henri Bortoft","ga_number":null,"category":"Goethean Science","isbn13":"9780940262799","blurb":"The definitive modern exposition of Goethean phenomenology as a participatory science.","free_online_url":null,"cover":"/img/covers/top50-32.jpg"},{"rank":33,"title":"The Nature of Substance: Spirit and Matter","author":"Rudolf Hauschka","ga_number":null,"category":"Goethean Science","isbn13":"9781855841222","blurb":"Hauschka's spiritual chemistry of the elements, bridging Goethean science and anthroposophic medicine.","free_online_url":null,"cover":"/img/covers/top50-33.jpg"},{"rank":34,"title":"Understanding Waldorf Education: Teaching from the Inside Out","author":"Jack Petrash","ga_number":null,"category":"Education & Parenting","isbn13":"9780876592465","blurb":"The clearest short introduction to Waldorf pedagogy for parents and the general public.","free_online_url":null,"cover":"/img/covers/top50-34.jpg"},{"rank":35,"title":"School as a Journey: The Eight-Year Odyssey of a Waldorf Teacher and His Class","author":"Torin M. Finser","ga_number":null,"category":"Education & Parenting","isbn13":"9780880103893","blurb":"A first-person narrative of taking one class from first through eighth grade.","free_online_url":null,"cover":"/img/covers/top50-35.jpg"},{"rank":36,"title":"Christ and Sophia: Anthroposophic Meditations on the Old Testament, New Testament, and Apocalypse","author":"Valentin Tomberg","ga_number":null,"category":"Christology","isbn13":"9780880107358","blurb":"Tomberg's early anthroposophical studies on the Bible.","free_online_url":null,"cover":"/img/covers/top50-36.jpg"},{"rank":37,"title":"Rudolf Steiner, Life and Work, Volume 1: 1861-1890","author":"Peter Selg","ga_number":null,"category":"Biography & History","isbn13":"9781621480822","blurb":"First volume of the most thorough modern scholarly biography of Steiner.","free_online_url":null,"cover":"/img/covers/top50-37.jpg"},{"rank":38,"title":"Gardening for Life: The Biodynamic Way","author":"Maria Thun","ga_number":null,"category":"Biodynamic","isbn13":"9781869890322","blurb":"The originator of the biodynamic sowing calendar explains cosmic rhythms in the garden.","free_online_url":null,"cover":"/img/covers/top50-38.jpg"},{"rank":39,"title":"Working with Anxious, Nervous and Depressed Children","author":"Henning Köhler","ga_number":null,"category":"Education & Parenting","isbn13":"9781888365283","blurb":"The curative-educational classic on meeting difficult children with understanding rather than diagnosis.","free_online_url":null},{"rank":40,"title":"Between Form and Freedom: A Practical Guide to the Teenage Years","author":"Betty Staley","ga_number":null,"category":"Education & Parenting","isbn13":"9781903458891","blurb":"The standard anthroposophical guide to adolescence for parents and high-school teachers.","free_online_url":null,"cover":"/img/covers/top50-40.jpg"},{"rank":41,"title":"A Guide to Child Health: A Holistic Approach to Raising Healthy Children","author":"Michaela Glöckler and Wolfgang Goebel","ga_number":null,"category":"Medicine","isbn13":null,"blurb":"The anthroposophical family medical reference used in Waldorf households worldwide.","free_online_url":null},{"rank":42,"title":"Seeking Spirit Vision: Essays on Developing Imagination","author":"Dennis Klocek","ga_number":null,"category":"Inner Development","isbn13":"9780945803331","blurb":"Practical exercises for developing imaginative cognition through Goethean observation and alchemy.","free_online_url":null},{"rank":43,"title":"Stairway of Surprise: Six Steps to a Creative Life","author":"Michael Lipson","ga_number":null,"category":"Inner Development","isbn13":"9780880105071","blurb":"A contemporary, down-to-earth guide to Steiner's six basic exercises.","free_online_url":null,"cover":"/img/covers/top50-43.jpg"},{"rank":44,"title":"Thinking Like a Plant: A Living Science for Life","author":"Craig Holdrege","ga_number":null,"category":"Goethean Science","isbn13":null,"blurb":"The Nature Institute director's living introduction to Goethean science for today.","free_online_url":null,"cover":"/img/covers/top50-44.jpg"},{"rank":45,"title":"Shaping Globalization: Civil Society, Cultural Power and Threefolding","author":"Nicanor Perlas","ga_number":null,"category":"Social Life","isbn13":null,"blurb":"The Right Livelihood laureate's application of social threefolding to global civil society.","free_online_url":null,"cover":"/img/covers/top50-45.jpg"},{"rank":46,"title":"Eurythmy: The Fundamental Elements of Movement","author":"Marjorie Spock","ga_number":null,"category":"Arts & Eurythmy","isbn13":null,"blurb":"The most-read English introduction to eurythmy by a pioneering American eurythmist.","free_online_url":null},{"rank":47,"title":"Meetings with Rudolf Steiner","author":"Albert Steffen","ga_number":null,"category":"Biography & History","isbn13":null,"blurb":"Personal recollections by the poet who succeeded Steiner as president of the General Anthroposophical Society.","free_online_url":null},{"rank":48,"title":"The Christmas Foundation: Beginning of a New Cosmic Age","author":"Rudolf Grosse","ga_number":null,"category":"Biography & History","isbn13":null,"blurb":"A former Goetheanum leader's account of the 1923 refounding of the Anthroposophical Society.","free_online_url":null,"cover":"/img/covers/top50-48.jpg"},{"rank":49,"title":"And There Was Light: From the Creation to Noah","author":"Jakob Streit","ga_number":null,"category":"Children","isbn13":"9781888365740","blurb":"Beloved retelling of the Old Testament for Waldorf third grade.","free_online_url":null},{"rank":50,"title":"The Seven-Year-Old Wonder Book","author":"Isabel Wyatt","ga_number":null,"category":"Children","isbn13":null,"blurb":"Seasonal tales for the young child, a staple of anthroposophical family libraries.","free_online_url":null,"cover":"/img/covers/top50-50.jpg"}];

var AMAZON_TAG = 'sophiacom-20';
function amazonSearchUrl(q) { return 'https://www.amazon.com/s?k=' + encodeURIComponent(q) + '&i=stripbooks&tag=' + AMAZON_TAG; }

// ISO-8601 week number: the rotation key. Same week => same channel for every visitor.
function isoWeekKey(d) {
  d = d ? new Date(d) : new Date();
  var u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  var day = u.getUTCDay() || 7;
  u.setUTCDate(u.getUTCDate() + 4 - day);
  var y = u.getUTCFullYear();
  var week = Math.ceil(((u - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return y * 100 + week;
}
function ytAgo(iso) {
  if (!iso) return '';
  var days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (days < 1) return t('video.today', 'today');
  if (days === 1) return t('video.yesterday', 'yesterday');
  if (days < 30) return days + ' ' + t('video.days_ago', 'days ago');
  if (days < 365) return Math.floor(days / 30) + ' ' + t('video.months_ago', 'months ago');
  return Math.floor(days / 365) + ' ' + t('video.years_ago', 'years ago');
}

var _ytLatest = null;      // rows from the youtube_channel_latest view (or the seed)
var _ytOffset = 0;         // "another one" nudges within the same day

var _ytLatestPromise = null;   // shared by concurrent callers so the feed is fetched once
function _ytFetchLatest() {
  if (!_ytLatestPromise) _ytLatestPromise = _ytFetchLatestOnce();
  return _ytLatestPromise;
}
async function _ytFetchLatestOnce() {
  if (_ytLatest) return _ytLatest;
  if (sbReady()) {
    try {
      var r = await _sb.from('youtube_channel_latest').select('*').order('name');
      if (!r.error && r.data && r.data.length) { _ytLatest = r.data; return _ytLatest; }
    } catch (e) { console.warn('youtube feed unavailable, using seed list', e); }
  }
  _ytLatest = YT_CHANNELS_SEED.map(function (c) { return { slug: c.slug, name: c.name, channel_url: c.url, language: c.language, category: c.category, description: c.description, verified: c.verified }; });
  return _ytLatest;
}

// Day number (UTC): the daily rotation key. Same day => same featured channel for every visitor.
function dayKey(d) {
  d = d ? new Date(d) : new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
}

function weeklyChannel(rows, offset) {
  // prefer channels that posted in the last 6 months, then any with a video; rotate daily
  var recent = Date.now() - 182 * 864e5;
  var pool = rows.filter(function (r) { return r.video_id && r.published_at && new Date(r.published_at).getTime() >= recent; });
  if (!pool.length) pool = rows.filter(function (r) { return r.video_id; });
  if (!pool.length) pool = rows;
  var i = (dayKey() + (offset || 0)) % pool.length;
  return pool[(i + pool.length) % pool.length];
}

function renderVideoCard(ch) {
  var isVideo = !!ch.video_id;
  var href = isVideo ? ch.video_url : ch.channel_url;
  var thumb = ch.video_thumbnail || ch.channel_thumbnail;
  var html = '<div class="video-card">';
  if (thumb) html += '<a class="video-thumb" href="' + escUrl(href) + '" target="_blank" rel="noopener" aria-hidden="true" tabindex="-1"><img src="' + escUrl(thumb) + '" alt="" loading="lazy"></a>';
  html += '<div class="video-body">'
    + '<div class="video-kicker">' + t('video.kicker', 'Today') + ' &middot; ' + esc(YT_CATEGORIES[ch.category] || ch.category || '') + '</div>'
    + '<a class="video-title" href="' + escUrl(href) + '" target="_blank" rel="noopener">' + esc(isVideo ? ch.video_title : ch.name) + '</a>'
    + '<div class="video-channel">' + [isVideo ? '<b>' + esc(ch.name) + '</b>' : esc(ch.description || ''), ch.language ? esc(ch.language) : ''].filter(Boolean).join(' &middot; ') + '</div>'
    + (isVideo && ch.published_at ? '<div class="video-meta">' + esc(ytAgo(ch.published_at)) + '</div>' : '')
    + '<div class="video-actions">'
    + '<a href="' + escUrl(ch.channel_url) + '" target="_blank" rel="noopener">' + t('video.channel', 'Channel') + ' &rarr;</a>'
    + '<a href="/podcasts" onclick="showSec(\'podcasts\');return false;">' + t('video.all_channels', 'All channels') + '</a>'
    + '<a href="#" class="quiet" onclick="_ytOffset++;renderVideoSpotlight();return false;">' + t('video.another', 'another') + ' &#8635;</a>'
    + '</div></div></div>';
  return html;
}

// Newest uploads from the curated channels in the last 3 days, newest first.
function _freshVideos(rows) {
  var cutoff = Date.now() - 3 * 864e5;
  return rows.filter(function (r) { return r.video_id && r.published_at && new Date(r.published_at).getTime() >= cutoff; })
    .sort(function (a, b) { return b.published_at.localeCompare(a.published_at); });
}

// Home page: when a channel has just posted, feature that video (channel photo, name, thumbnail).
function renderNewVideoCard(v, count, kicker, rating) {
  var ch = '<span class="nv-ch">' + (v.avatar_url ? '<img src="' + escUrl(v.avatar_url) + '" alt="" width="24" height="24" loading="lazy">' : '')
    + '<b>' + esc(v.name) + '</b>' + (v.subscriber_text ? '<span class="nv-subs">' + esc(v.subscriber_text) + ' ' + esc(t('channel.subscribers', 'subscribers')) + '</span>' : '') + '</span>';
  // the channel's star rating (opens the channel's reviews, where members can rate it)
  var rate = '<button type="button" class="nv-rate" onclick="openChannel(\'' + escJs(v.slug) + '\', this)">'
    + (rating && rating.count ? _stars(rating.avg) + ' <span>' + rating.avg.toFixed(1) + ' (' + rating.count + ')</span>'
       : '<span class="stars off-all" aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</span> <span>' + esc(t('channel.rate_short', 'Rate')) + '</span>') + '</button>';
  return '<div class="new-video">'
    + '<a class="nv-thumb" href="' + escUrl(v.video_url) + '" target="_blank" rel="noopener" aria-hidden="true" tabindex="-1"><img src="' + escUrl(v.video_thumbnail) + '" alt="" loading="lazy" width="320" height="180"></a>'
    + '<div class="nv-body"><h5 aria-level="3"><a href="' + escUrl(v.video_url) + '" target="_blank" rel="noopener">' + esc(v.video_title) + '</a></h5>'
    + '<div class="nv-meta"><span class="etag">' + esc(kicker || t('video.new_video', 'New video')) + (v.published_at ? ' &middot; ' + esc(ytAgo(v.published_at)) : '') + '</span>' + rate + '</div>'
    + ch
    + '<div class="video-actions"><a href="' + escUrl(v.video_url) + '" target="_blank" rel="noopener">' + esc(t('video.watch', 'Watch')) + ' &rarr;</a>'
    + '<a href="/podcasts" onclick="showSec(\'podcasts\');openChannel(\'' + escJs(v.slug) + '\');return false;">' + esc(t('channel.details', 'details, ratings and reviews')) + '</a>'
    + (count > 1 ? '<a href="#" class="quiet" onclick="_newVidOffset++;renderVideoSpotlight();return false;">' + esc(t('video.next_new', 'next new video')) + ' (' + count + ') &#8635;</a>' : '')
    + (typeof scMediaHeart === 'function' ? scMediaHeart('video', v.video_id, { title: v.video_title, url: v.video_url, image: v.video_thumbnail, meta: v.name, date: v.published_at }) : '')
    + '</div></div></div>';
}
var _newVidOffset = 0;

// Home page video: a channel's upload from the last 3 days ("New video"), otherwise the channel of
// the day with its latest video ("Video of the day"). Shown on every screen size.
// Video of the day: the top of Podcasts & Media (it left the home page in v1.71.1).
async function renderVideoSpotlight() {
  var boxes = ['pod-video-spotlight'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if (!boxes.length) return;
  var both = await Promise.all([_ytFetchLatest(), _loadChannelRatings()]);
  var rows = both[0], ratings = both[1];
  var fresh = _freshVideos(rows), html;
  if (fresh.length) {
    var v = fresh[_newVidOffset % fresh.length];
    html = renderNewVideoCard(v, fresh.length, null, ratings[v.slug]);
  } else {
    var ch = weeklyChannel(rows, _ytOffset);
    html = ch && ch.video_id ? renderNewVideoCard(ch, 0, t('video.of_the_day', 'Video of the day'), ratings[ch.slug]) : renderVideoCard(ch);
  }
  boxes.forEach(function (b) { b.innerHTML = html; });
}

// Featured Talk (bottom of Podcasts & Media), owner 2026-11-14: a new talk every week (ISO week, from Monday).
// The pool is talks and lectures from the curated channels, published in the last two years and before this
// week began, so the pick stays the same all week for every visitor. The static talk in index.html is the fallback.
var TALK_CATEGORIES = ['lecturer'];   // whole channels; all others only when the title says it is a talk (owner review 2026-11-14)
var TALK_WORDS = ['lecture', 'talk', 'vortrag', 'keynote', 'conversation', 'gespräch', 'conferencia', 'лекция'];
var TALK_NOT = /trailer|teaser|recruit|testimonial|promo|sleep|#shorts/i;
var _talkDone = false;
function _weekStartIso() {
  var d = new Date(), day = d.getUTCDay() || 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 1)).toISOString();
}
async function renderFeaturedTalk(channels) {
  var box = document.querySelector('#featured-talk .listblock-body');
  if (!box || _talkDone || !sbReady()) return;
  try {
    var slugs = channels.filter(function (c) { return TALK_CATEGORIES.indexOf(c.category) !== -1; }).map(function (c) { return c.slug; });
    var ors = TALK_WORDS.map(function (w) { return 'title.ilike.*' + w + '*'; });
    if (slugs.length) ors.push('channel_slug.in.(' + slugs.join(',') + ')');
    var r = await _sb.from('youtube_videos').select('video_id, channel_slug, title, url, thumbnail_url, published_at')
      .or(ors.join(',')).gte('published_at', new Date(Date.now() - 730 * 864e5).toISOString()).lt('published_at', _weekStartIso())
      .not('title', 'ilike', '*#shorts*').order('video_id').limit(1000);
    var pool = (r.data || []).filter(function (v) { return v.video_id && v.title && !TALK_NOT.test(v.title); });
    if (r.error || !pool.length) return;
    // Three talks a week (owner, 2026-11-21): spread through the pool, one per channel where possible
    var picks = [], used = {}, start = isoWeekKey() % pool.length, step = Math.max(1, Math.floor(pool.length / 3));
    for (var k = 0; k < pool.length && picks.length < 3; k++) {
      var cand = pool[(start + k * step + Math.floor(k / 3)) % pool.length];
      if (picks.indexOf(cand) !== -1 || (used[cand.channel_slug] && k < pool.length - 3)) continue;
      picks.push(cand); used[cand.channel_slug] = true;
    }
    box.innerHTML = '<div class="talk-grid">' + picks.map(function (v) {
      var ch = channels.filter(function (c) { return c.slug === v.channel_slug; })[0] || {};
      var url = v.url || ('https://www.youtube.com/watch?v=' + v.video_id);
      var thumb = v.thumbnail_url || ('https://i.ytimg.com/vi/' + v.video_id + '/hqdefault.jpg');
      return '<div class="video-card">'
        + '<a class="video-thumb" href="' + escUrl(url) + '" target="_blank" rel="noopener" aria-hidden="true" tabindex="-1"><img src="' + escUrl(thumb) + '" alt="" loading="lazy" width="480" height="360"></a>'
        + '<div class="video-body"><div class="video-kicker">' + esc(t('podcasts.talk_of_week', 'Talk of the week')) + (ch.language ? ' &middot; ' + esc(ch.language) : '') + '</div>'
        + '<a class="video-title" href="' + escUrl(url) + '" target="_blank" rel="noopener">' + esc(v.title) + '</a>'
        + (ch.name ? '<div class="video-channel"><b>' + esc(ch.name) + '</b></div>' : '')
        + (v.published_at ? '<div class="video-meta">' + esc(ytAgo(v.published_at)) + '</div>' : '')
        + (typeof scMediaHeart === 'function' ? scMediaHeart('video', v.video_id, { title: v.title, url: url, image: thumb, meta: ch.name || '', date: v.published_at }) : '')
        + '</div></div>';
    }).join('') + '</div>';
    _talkDone = true;
  } catch (e) { /* keep the static talk */ }
}

async function renderYouTubeChannels() {
  var el = document.getElementById('yt-channels-block');
  if (!el) return;
  var both = await Promise.all([_ytFetchLatest(), _loadChannelRatings(), _ytFavsLoad()]);
  var rows = both[0], ratings = both[1], favs = both[2];
  renderFeaturedTalk(rows);
  var week = weeklyChannel(rows, 0);
  var groups = {};
  rows.forEach(function (r) { (groups[r.category] = groups[r.category] || []).push(r); });
  var order = Object.keys(YT_CATEGORIES).filter(function (k) { return groups[k]; }).concat(Object.keys(groups).filter(function (k) { return !YT_CATEGORIES[k]; }));
  var html = '<div class="listblock" id="yt-list"><div class="listblock-head"><h3>' + t('podcasts.youtube_heading', 'YouTube Channels') + '</h3>'
    + '<span class="podcast-count">' + rows.length + ' ' + t('podcasts.channels', 'channels') + '</span></div><div class="listblock-body">'
    + '<div class="yt-toolbar"><span>' + t('podcasts.youtube_note2', 'Curated anthroposophical channels, refreshed daily. Tap a channel\'s stars to see details, rate it and read reviews.') + '</span>'
    + '<a href="#" aria-expanded="false" onclick="openSuggest(\'youtube\', this);return false;">+ ' + t('video.suggest', 'suggest a channel') + '</a></div>'
  ;
  var byNewest = function (a, b) { return (b.published_at || '').localeCompare(a.published_at || '') || a.name.localeCompare(b.name); };
  var row = function (r) { return _ytRowHtml(r, ratings[r.slug], week && r.slug === week.slug, favs.has(r.slug)); };
  var mine = rows.filter(function (r) { return favs.has(r.slug); }).sort(byNewest);
  var full = '<div class="yt-grid">';
  // A signed-in member's favorites first (owner, 2026-11-23); they also stay in their own category
  if (mine.length) full += '<div class="yt-cat yt-favs"><h4>' + esc(t('podcasts.my_favorites', 'My favorites')) + ' <span>' + mine.length + '</span></h4>' + mine.map(row).join('') + '</div>';
  order.forEach(function (cat) {
    full += '<div class="yt-cat"><h4>' + esc(YT_CATEGORIES[cat] || cat) + ' <span>' + groups[cat].length + '</span></h4>';
    groups[cat].sort(byNewest);
    groups[cat].forEach(function (r) { full += row(r); });
    full += '</div>';
  });
  full += '</div>';
  // Short list: the member's favorites, then the channels with the newest videos
  var top = mine.concat(rows.filter(function (r) { return !favs.has(r.slug); }).sort(byNewest)).slice(0, MEDIA_FIRST).map(row);
  html += _mediaListHtml('yt', top, full, rows.length, _ytOpen, '_ytOpen', t('podcasts.show_all_channels', 'Show all {n} channels'), t('podcasts.newest_videos', 'Newest videos'))
    + '</div></div>';
  el.innerHTML = html;
  updateMediaCount();
}

// Media lists (YouTube, social media): the first MEDIA_FIRST entries as a short list; "Show all n"
// swaps it for the full list grouped by category. stateVar remembers the choice across re-renders.
var MEDIA_FIRST = 9;   // three rows of three (owner, 2026-11-23)
function _mediaListHtml(id, topRows, fullHtml, total, open, stateVar, allLabel, topHeading) {
  if (total <= MEDIA_FIRST) return fullHtml;
  var more = allLabel.replace('{n}', total), less = t('common.show_fewer', 'Show fewer');
  return '<div id="' + id + '-top"' + (open ? ' hidden' : '') + '>' + (topHeading ? '<h4 class="media-top-h">' + esc(topHeading) + '</h4>' : '')
    + '<div class="yt-grid yt-top">' + topRows.join('') + '</div></div>'
    + '<div id="' + id + '-all"' + (open ? '' : ' hidden') + '>' + fullHtml + '</div>'
    + '<button type="button" class="ev-more more-toggle" aria-controls="' + id + '-all" aria-expanded="' + (open ? 'true' : 'false') + '"'
    + ' data-more="' + esc(more) + '" data-less="' + esc(less) + '" onclick="' + stateVar + ' = _mediaToggle(this, \'' + id + '\')">'
    + esc(open ? less : more) + '</button>';
}
function _mediaToggle(btn, id) {
  var top = document.getElementById(id + '-top');
  var open = _moreToggle(btn);   // shows or hides the full list and updates the button
  if (top) top.hidden = open;
  return open;
}
var _ytOpen = false, _fbListOpen = false;

function _ytRowHtml(r, rt, isWeek, isFav) {
  var meta = [esc(r.language || ''), esc(_subsText(r)), r.published_at ? esc(ytAgo(r.published_at)) : ''].filter(Boolean).join(' &middot; ');
  return '<div class="yt-row' + (isWeek ? ' is-week' : '') + '">'
    + (r.avatar_url ? '<img class="yt-ava" src="' + escUrl(r.avatar_url) + '" alt="" width="32" height="32" loading="lazy">' : '<span class="yt-ava" aria-hidden="true"></span>')
    + '<div class="yt-main"><div><a class="ltitle" href="/channel/' + encodeURIComponent(r.slug) + '" onclick="showDetail(\'channel\',\'' + escJs(r.slug) + '\');return false;" title="' + esc(r.description || '') + '">' + esc(r.name) + '</a>'
    + (r.verified ? '<span class="lv">&#10003;</span>' : '')
    + (signedIn && window._supabaseUser ? '<button type="button" class="yt-fav' + (isFav ? ' is-fav' : '') + '" aria-pressed="' + (isFav ? 'true' : 'false') + '"'
      + ' aria-label="' + esc(r.name + ': ' + (isFav ? t('podcasts.unfavorite', 'remove from favorites') : t('podcasts.favorite', 'add to favorites'))) + '"'
      + ' title="' + esc(isFav ? t('podcasts.unfavorite', 'remove from favorites') : t('podcasts.favorite', 'add to favorites')) + '"'
      + ' onclick="ytToggleFav(\'' + escJs(r.slug) + '\', this)">' + YT_HEART + '</button>' : '')
    + '</div>'
    + '<span class="lmeta">' + meta + '</span>'
    + '<button type="button" class="yt-rate" onclick="openChannel(\'' + escJs(r.slug) + '\', this)" aria-label="' + esc(r.name + ': ' + t('channel.details', 'details, ratings and reviews')) + '">'
    + (rt && rt.count ? _stars(rt.avg) + ' <span>' + rt.count + '</span>' : '<span class="stars off-all" aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</span> <span>' + t('channel.rate_short', 'Rate') + '</span>')
    + '</button></div></div>';
}

// A short id for things without a database id (books, podcasts): lower-case words joined by hyphens
function _scSlug(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80); }

// ── Favorite channels (owner, 2026-11-23) ──
// A signed-in member taps the heart on a channel; favorites show first in the short list, in a "My favorites"
// group at the top of the full list, and on the Saved page. Stored in favorite_channels (own rows only).
var YT_HEART = '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.1 1.8-1.9 3.3-3.1 5.4-3.1 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z"/></svg>';
var _ytFavs = null, _ytFavsUser = null;
async function _ytFavsLoad() {
  var u = window._supabaseUser;
  if (!signedIn || !u || !sbReady()) { _ytFavs = null; return new Set(); }
  if (_ytFavs && _ytFavsUser === u.id) return _ytFavs;
  var r = await _sb.from('favorite_channels').select('channel_slug');
  if (r.error) { console.warn('favorite channels unavailable', r.error.message); return new Set(); }
  _ytFavs = new Set((r.data || []).map(function (x) { return x.channel_slug; }));
  _ytFavsUser = u.id;
  return _ytFavs;
}
async function ytToggleFav(slug, btn) {
  if (!signedIn || !window._supabaseUser) { openModal(); return false; }
  var favs = await _ytFavsLoad(), on = favs.has(slug);
  if (btn) btn.disabled = true;
  var r = on
    ? await _sb.from('favorite_channels').delete().eq('channel_slug', slug)
    : await _sb.from('favorite_channels').insert({ user_id: window._supabaseUser.id, channel_slug: slug });
  if (btn) btn.disabled = false;
  if (r.error && !/duplicate/i.test(r.error.message)) { scNotify(t('saved.error', 'Could not save. Please try again.')); return false; }
  if (on) favs.delete(slug); else favs.add(slug);
  if (document.getElementById('yt-list')) renderYouTubeChannels();
  return true;
}

// ── Channel details, star ratings and reviews ──
// Ratings come from the channel_rating_summary view; one review (stars + optional comment)
// per member per channel, stored in channel_reviews. Admins can hide a review.
var _chRatingsPromise = null;
function _loadChannelRatings() {
  if (!_chRatingsPromise) _chRatingsPromise = (async function () {
    var map = {};
    if (!sbReady()) return map;
    try {
      var r = await _sb.from('channel_rating_summary').select('channel_slug, avg_rating, review_count');
      (r.data || []).forEach(function (x) { map[x.channel_slug] = { avg: Number(x.avg_rating), count: x.review_count }; });
    } catch (e) { console.warn('channel ratings unavailable', e); }
    return map;
  })();
  return _chRatingsPromise;
}

// Five stars filled to the nearest half, with a text label for screen readers.
function _stars(avg) {
  var v = Math.round((avg || 0) * 2) / 2, out = '';
  for (var i = 1; i <= 5; i++) out += '<span class="' + (i <= v ? 'on' : (i - 0.5 === v ? 'half' : 'off')) + '">&#9733;</span>';
  return '<span class="stars" role="img" aria-label="' + esc(v + ' ' + t('channel.out_of_5', 'out of 5 stars')) + '">' + out + '</span>';
}

function _ratingSummary(rt) {
  if (!rt || !rt.count) return '<span class="ch-norating">' + t('channel.no_ratings', 'No ratings yet') + '</span>';
  return _stars(rt.avg) + ' <span class="ch-avg">' + rt.avg.toFixed(1) + '</span> <span class="ch-count">(' + rt.count + ')</span>';
}

function _subsText(r) {
  return r.subscriber_text ? r.subscriber_text + ' ' + t('channel.subscribers', 'subscribers') : '';
}

// Each broadcaster has its own page (owner, 2026-11-23): /channel/<slug>. Everything that opened the old
// pop-up opens the page now.
function openChannel(slug) { closeDayPopup(false); showDetail('channel', slug); }

// Platforms a broadcaster can have besides YouTube, in the order shown, with a plain label
var CH_PLATFORMS = { website: 'Website', substack: 'Substack', reddit: 'Reddit', x: 'X', twitter: 'X', facebook: 'Facebook',
  instagram: 'Instagram', patreon: 'Patreon', telegram: 'Telegram', spotify: 'Spotify', apple_podcasts: 'Apple Podcasts',
  podcast: 'Podcast', tiktok: 'TikTok', linkedin: 'LinkedIn', bluesky: 'Bluesky', rumble: 'Rumble', odysee: 'Odysee',
  vimeo: 'Vimeo', soundcloud: 'SoundCloud', donate: 'Donate', shop: 'Shop', other: 'Link' };

async function renderChannelPage(container, slug) {
  var rows = await _ytFetchLatest();
  var ch = rows.filter(function (r) { return r.slug === slug; })[0];
  if (!ch) { container.innerHTML = renderNotFound(); return; }
  var res = await Promise.all([
    _sb.from('youtube_channels').select('links, description, subscriber_text, total_videos, category, directory_entry_id').eq('slug', slug).maybeSingle(),
    _sb.from('youtube_videos').select('video_id, title, title_en, url, thumbnail_url, published_at').eq('channel_slug', slug)
      .not('title', 'ilike', '%#shorts%').order('published_at', { ascending: false }).limit(12),
    _loadChannelRatings(), _ytFavsLoad()
  ]);
  var extra = (res[0] && res[0].data) || {}, vids = (res[1] && res[1].data) || [], rt = res[2][slug], favs = res[3];
  var links = (Array.isArray(extra.links) ? extra.links : []).filter(function (l) { return l && /^https:\/\//.test(l.url || ''); });
  var desc = extra.description || ch.description || '';
  var meta = [_subsText(ch), ch.total_videos || extra.total_videos ? (ch.total_videos || extra.total_videos) + ' ' + t('channel.videos', 'videos') : '',
    ch.language, YT_CATEGORIES[ch.category] || ''].filter(Boolean).join(' &middot; ');
  var isFav = favs.has(slug);
  var heart = signedIn && window._supabaseUser
    ? '<button type="button" class="btn-save ch-fav' + (isFav ? ' is-saved' : '') + '" aria-pressed="' + isFav + '" onclick="ytToggleFav(\'' + escJs(slug) + '\', this).then(function(ok){ if (ok) showDetail(\'channel\',\'' + escJs(slug) + '\', true); })">'
      + '<svg class="sc-heart-ico" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style="vertical-align:-3px;margin-right:5px">' + SC_HEART_PATH + '</svg>'
      + esc(isFav ? t('channel.fav_on', 'Favorite') : t('channel.fav_add', 'Add to favorites')) + '</button>' : '';
  var linkBtns = '<a class="ch-link ch-link-yt" href="' + escUrl(ch.channel_url) + '" target="_blank" rel="noopener">YouTube &#8599;</a>'
    + links.map(function (l) {
      return '<a class="ch-link" href="' + escUrl(l.url) + '" target="_blank" rel="noopener">' + esc(CH_PLATFORMS[l.platform] || l.label || 'Link') + ' &#8599;</a>';
    }).join('');
  var vidHtml = vids.length ? '<div class="ch-vids">' + vids.map(function (v) {
    var url = v.url || 'https://www.youtube.com/watch?v=' + v.video_id, title = v.title_en || v.title;
    return '<a class="ch-vid" href="' + escUrl(url) + '" target="_blank" rel="noopener">'
      + '<img src="' + escUrl(v.thumbnail_url || 'https://i.ytimg.com/vi/' + v.video_id + '/mqdefault.jpg') + '" alt="" loading="lazy">'
      + '<span class="ch-vid-t">' + esc(title) + '</span><span class="ch-vid-m">' + esc(ytAgo(v.published_at)) + '</span></a>';
  }).join('') + '</div>' : '<p class="lmeta">' + esc(t('channel.no_videos', 'No videos found yet.')) + '</p>';
  // The place this channel belongs to, e.g. a branch's own listing (owner, 2026-11-23)
  var place = null;
  if (extra.directory_entry_id) {
    var pr = await _sb.from('directory_entries').select('id, slug, organization_name, city, country, photo_url')
      .eq('id', extra.directory_entry_id).eq('status', 'approved').maybeSingle();
    place = pr && pr.data;
  }
  var placeCard = place ? '<a class="ev-host" href="/listing/' + encodeURIComponent(place.slug || place.id) + '" onclick="showDetail(\'directory\',\'' + escJs(place.slug || place.id) + '\');return false;">'
    + (place.photo_url && /^https:\/\//.test(place.photo_url) ? '<img src="' + escUrl(_imgSized(place.photo_url, 120)) + '" alt="" loading="lazy">' : '')
    + '<span><span class="ev-host-k">' + esc(t('channel.place', 'In the directory')) + '</span><strong>' + esc(place.organization_name) + '</strong>'
    + '<span class="ev-host-m">' + esc([place.city, place.country].filter(Boolean).join(', ')) + '</span></span></a>' : '';
  container.innerHTML = '<div class="detail-hero ch-page">'
    + '<div class="ch-head">' + (ch.avatar_url ? '<img src="' + escUrl(ch.avatar_url) + '" alt="" width="88" height="88">' : '')
    + '<div><h1>' + esc(ch.name) + (ch.verified ? ' <span class="lv" title="' + esc(t('common.verified', 'Verified')) + '">&#10003;</span>' : '') + '</h1>'
    + '<div class="dp-meta">' + meta + '</div><div class="ch-rating">' + _ratingSummary(rt) + '</div></div></div>'
    + (desc ? '<p class="ch-desc">' + esc(desc) + '</p>' : '')
    + '<div class="ch-links">' + linkBtns + '</div>'
    + placeCard
    + (heart ? '<div class="detail-actions">' + heart + '</div>' : '')
    + '</div>'
    + '<div class="detail-hero"><h2>' + esc(t('channel.newest_videos', 'Newest videos')) + '</h2>' + vidHtml + '</div>'
    + '<div class="detail-hero ch-reviews-box"><h2>' + esc(t('channel.reviews', 'Reviews')) + '</h2>'
    + '<div id="ch-form"></div><div id="ch-reviews" aria-live="polite">' + esc(t('common.loading', 'Loading...')) + '</div></div>';
  updateSEOMeta(ch.name + ' | Sophia Commons', (desc || ch.name + ' on YouTube').substring(0, 160), '/channel/' + slug);
  _loadChannelReviews(slug);
}

async function _openChannelPopupOld(slug, trigger) {
  var rows = await _ytFetchLatest();
  var ch = rows.filter(function (r) { return r.slug === slug; })[0];
  if (!ch) return;
  var ratings = await _loadChannelRatings();
  closeDayPopup(false);
  _dpReturnFocus = trigger || document.activeElement;
  var overlay = document.createElement('div');
  overlay.className = 'day-popup-overlay';
  overlay.onclick = function () { closeDayPopup(); };
  document.body.appendChild(overlay);
  var popup = document.createElement('div');
  popup.className = 'day-popup ch-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'true');
  popup.setAttribute('aria-labelledby', 'ch-popup-title');
  popup.innerHTML = _channelHeadHtml(ch, ratings[slug])
    + '<div id="ch-form"></div><h5 class="ch-sub">' + t('channel.reviews', 'Reviews') + '</h5><div id="ch-reviews" aria-live="polite">' + t('common.loading', 'Loading...') + '</div>';
  document.body.appendChild(popup);
  popup.querySelector('.dp-close').focus();
  _loadChannelReviews(slug);
}

function _channelHeadHtml(ch, rt) {
  var meta = [_subsText(ch), ch.total_videos ? ch.total_videos + ' ' + t('channel.videos', 'videos') : '', ch.language].filter(Boolean).join(' &middot; ');
  return '<button class="dp-close" type="button" aria-label="' + esc(t('common.close', 'Close')) + '" onclick="closeDayPopup()">&times;</button>'
    + '<div class="ch-head">' + (ch.avatar_url ? '<img src="' + escUrl(ch.avatar_url) + '" alt="" width="64" height="64">' : '')
    + '<div><h4 id="ch-popup-title">' + esc(ch.name) + (ch.verified ? ' <span class="lv" title="' + esc(t('common.verified', 'Verified')) + '">&#10003;</span>' : '') + '</h4>'
    + '<div class="dp-meta">' + meta + '</div><div class="ch-rating">' + _ratingSummary(rt) + '</div></div></div>'
    + (ch.description ? '<p class="dp-desc">' + esc(ch.description) + '</p>' : '')
    + (ch.video_id ? '<p class="ch-latest">' + t('channel.latest', 'Latest') + ': <a href="' + escUrl(ch.video_url) + '" target="_blank" rel="noopener">' + esc(ch.video_title) + '</a> <span>' + esc(ytAgo(ch.published_at)) + '</span></p>' : '')
    + '<p><a class="ch-yt" href="' + escUrl(ch.channel_url) + '" target="_blank" rel="noopener">' + t('channel.watch', 'Open on YouTube') + ' &rarr;</a></p>';
}

async function _loadChannelReviews(slug) {
  var el = document.getElementById('ch-reviews');
  if (!el) return;
  if (!sbReady()) { el.textContent = t('error.supabase_not_connected', 'Not connected.'); return; }
  var r = await _sb.from('channel_reviews').select('id, user_id, rating, comment, is_hidden, updated_at')
    .eq('channel_slug', slug).order('updated_at', { ascending: false }).limit(50);
  if (r.error) { el.textContent = t('channel.load_error', 'Reviews could not be loaded.'); return; }
  var reviews = r.data || [];
  var me = window._supabaseUser ? window._supabaseUser.id : null;
  var mine = reviews.filter(function (x) { return x.user_id === me; })[0] || null;
  _renderChannelForm(slug, mine);
  if (!reviews.length) { el.innerHTML = '<p class="ch-empty">' + t('channel.no_reviews', 'No reviews yet. Be the first to rate this channel.') + '</p>'; return; }
  var names = {};
  var ids = reviews.map(function (x) { return x.user_id; });
  var pr = await _sb.from('profiles').select('id, username, full_name').in('id', ids);
  (pr.data || []).forEach(function (p) { names[p.id] = p.username || p.full_name; });
  el.innerHTML = reviews.map(function (x) { return _reviewHtml(x, names[x.user_id], me); }).join('');
}

function _reviewHtml(x, name, me) {
  var acts = '';
  // No Hide button on the admin's own review: it sat next to "Delete my review" and hid the owner's rating
  // by mistake (owner, 2026-11-18). A hidden own review still gets "Show" so it can be undone.
  if (isAdmin() && (x.user_id !== me || x.is_hidden)) acts += '<button type="button" onclick="hideChannelReview(\'' + escJs(x.id) + '\',' + !x.is_hidden + ')">' + (x.is_hidden ? t('channel.unhide', 'Show') : t('channel.hide', 'Hide')) + '</button>';
  else if (signedIn && x.user_id !== me) acts += '<button type="button" onclick="closeDayPopup(false);openReportModal(\'channel_review\',\'' + escJs(x.id) + '\')">' + t('channel.report', 'Report') + '</button>';
  return '<div class="ch-review' + (x.is_hidden ? ' is-hidden' : '') + '">'
    + '<div class="ch-review-head">' + _stars(x.rating) + ' <b>' + esc(name || t('channel.member', 'Member')) + '</b>'
    + '<span>' + esc(localDate(x.updated_at, { month: 'short', day: 'numeric', year: 'numeric' })) + (x.is_hidden ? ' &middot; ' + t('channel.hidden', 'hidden') : '') + '</span></div>'
    + (x.comment ? '<p>' + esc(x.comment) + '</p>' : '')
    + (acts ? '<div class="ch-review-acts">' + acts + '</div>' : '') + '</div>';
}

function _renderChannelForm(slug, mine) {
  var el = document.getElementById('ch-form');
  if (!el) return;
  if (!signedIn) {
    el.innerHTML = '<button type="button" class="ch-signin" onclick="closeDayPopup(false);openModal()">' + t('channel.signin', 'Sign in to rate and review') + '</button>';
    return;
  }
  var cur = mine ? mine.rating : 0, s = escJs(slug);
  var radios = '';
  for (var i = 5; i >= 1; i--) {
    radios += '<input type="radio" name="ch-stars" id="ch-star-' + i + '" value="' + i + '"' + (i === cur ? ' checked' : '') + '>'
      + '<label for="ch-star-' + i + '" title="' + i + '"><span class="sr-only">' + i + ' ' + t('channel.stars', 'stars') + '</span>&#9733;</label>';
  }
  el.innerHTML = '<form class="ch-form" onsubmit="saveChannelReview(\'' + s + '\');return false;">'
    + '<fieldset><legend>' + t(mine ? 'channel.your_rating' : 'channel.rate', mine ? 'Your rating' : 'Rate this channel') + '</legend><div class="ch-stars-input">' + radios + '</div></fieldset>'
    + '<label class="sr-only" for="ch-comment">' + t('channel.comment_label', 'Your review (optional)') + '</label>'
    + '<textarea id="ch-comment" maxlength="1000" rows="3" placeholder="' + esc(t('channel.comment_ph', 'What do you value about this channel? (optional)')) + '">' + esc(mine && mine.comment || '') + '</textarea>'
    + '<div class="ch-form-acts"><button type="submit" class="ch-save">' + t('channel.save', 'Save review') + '</button>'
    + (mine ? '<button type="button" class="ch-del" onclick="deleteChannelReview(\'' + s + '\',\'' + escJs(mine.id) + '\')">' + t('channel.delete', 'Delete my review') + '</button>' : '')
    + '<span id="ch-form-status" role="status"></span></div></form>';
}

async function saveChannelReview(slug) {
  var picked = document.querySelector('input[name="ch-stars"]:checked');
  var status = document.getElementById('ch-form-status');
  if (!picked) { status.textContent = t('channel.pick_stars', 'Choose 1 to 5 stars first.'); return; }
  var comment = (document.getElementById('ch-comment').value || '').trim().slice(0, 1000) || null;
  status.textContent = t('channel.saving', 'Saving...');
  var r = await _sb.from('channel_reviews').upsert({
    channel_slug: slug, user_id: window._supabaseUser.id, rating: Number(picked.value), comment: comment
  }, { onConflict: 'channel_slug,user_id' });
  // Show the reason too, so a failed save can be diagnosed from a screenshot (owner, 2026-11-18)
  if (r.error) { status.textContent = t('channel.save_error', 'Could not save. Please try again.') + ' (' + (r.error.message || r.error.code || 'error') + ')'; console.warn(r.error); return; }
  status.textContent = t('channel.saved', 'Saved. Thank you!');
  _afterReviewChange(slug);
}

async function deleteChannelReview(slug, id) {
  if (!confirm(t('channel.delete_confirm', 'Delete your review of this channel?'))) return;
  var r = await _sb.from('channel_reviews').delete().eq('id', id);
  if (r.error) { scNotify(t('channel.save_error', 'Could not save. Please try again.')); return; }
  _afterReviewChange(slug);
}

async function hideChannelReview(id, hide) {
  if (!isAdmin()) return;
  var r = await _sb.from('channel_reviews').update({ is_hidden: hide }).eq('id', id).select('channel_slug').single();
  if (r.error) { scNotify('Error: ' + r.error.message); return; }
  _afterReviewChange(r.data.channel_slug);
}

// Refresh the averages, the open popup and the channel list after any change.
async function _afterReviewChange(slug) {
  _chRatingsPromise = null;
  var ratings = await _loadChannelRatings();
  var box = document.querySelector('.ch-popup .ch-rating');
  if (box) box.innerHTML = _ratingSummary(ratings[slug]);
  _loadChannelReviews(slug);
  renderYouTubeChannels();
  renderVideoSpotlight();
}


// Podcasts & Media heading: live total of channels, pages and the listed shows.
function updateMediaCount() {
  var el = document.getElementById('media-count');
  var sec = document.getElementById('sec-podcasts');
  if (!el || !sec) return;
  var n = sec.querySelectorAll('.yt-row, .lrow').length + (_fbRows ? Math.max(0, _fbRows.length - sec.querySelectorAll('#fb-pages-block .yt-row').length) : 0);
  el.textContent = n ? ' \u00b7 ' + n.toLocaleString() + ' ' + t('podcasts.media_count', 'channels, pages and shows') : '';
}

// ── Facebook pages and groups ──
// Rows come from facebook_pages (loaded by scripts/load_facebook_pages.py). Same row style as
// the YouTube list; a Pages / Groups filter and a per-category "show more" keep it short.
var FB_CATEGORIES = {"anthroposophy": "Anthroposophy & Rudolf Steiner", "waldorf": "Waldorf / Steiner Education", "biodynamic": "Biodynamic Farming", "christian_community": "The Christian Community", "camphill": "Camphill & Social Therapy", "eurythmy": "Eurythmy & Arts", "medicine": "Anthroposophic Medicine", "other": "Other"};
var FB_PER_CAT = 12;
var _fbRows = null, _fbKind = 'all', _fbOpen = {};

async function _fbFetch() {
  if (_fbRows) return _fbRows;
  if (!sbReady()) return [];
  var rows = [];
  try {
    for (var from = 0; ; from += 1000) {
      var r = await _sb.from('facebook_pages').select('slug,name,url,kind,category,country,language,description,members_text,avatar_url,listing_count,verified').order('name').range(from, from + 999);
      if (r.error) throw r.error;
      rows = rows.concat(r.data || []);
      if (!r.data || r.data.length < 1000) break;
    }
  } catch (e) { console.warn('facebook pages unavailable', e); return []; }
  _fbRows = rows;
  return rows;
}

function setFbKind(kind) { _fbKind = kind; renderFacebookPages(); }
function toggleFbCat(cat) { _fbOpen[cat] = !_fbOpen[cat]; renderFacebookPages(); }

async function renderFacebookPages() {
  var el = document.getElementById('fb-pages-block');
  if (!el) return;
  var all = await _fbFetch();
  if (!all.length) { el.innerHTML = '<div class="listblock" id="social-list"><div class="listblock-head"><h3>' + t('podcasts.social_heading', 'Pages & Groups') + '</h3></div><div class="listblock-body">' + _socialExtraHtml() + '</div></div>'; return; }
  var rows = all.filter(function (r) { return _fbKind === 'all' || r.kind === _fbKind; });
  var groups = {};
  rows.forEach(function (r) { (groups[r.category] = groups[r.category] || []).push(r); });
  var order = Object.keys(FB_CATEGORIES).filter(function (k) { return groups[k]; }).concat(Object.keys(groups).filter(function (k) { return !FB_CATEGORIES[k]; }));
  var nGroups = all.filter(function (r) { return r.kind === 'group'; }).length;
  var chip = function (kind, label) {
    return '<button type="button" class="fb-chip' + (_fbKind === kind ? ' on' : '') + '" aria-pressed="' + (_fbKind === kind) + '" onclick="setFbKind(\'' + kind + '\')">' + label + '</button>';
  };
  var html = '<div class="listblock" id="social-list"><div class="listblock-head"><h3>' + t('podcasts.social_heading', 'Pages & Groups') + '</h3>'
    + '<span class="podcast-count">' + (all.length - nGroups) + ' ' + t('podcasts.fb_pages', 'pages') + ' &middot; ' + nGroups + ' ' + t('podcasts.fb_groups', 'groups') + '</span></div><div class="listblock-body">'
    + '<div class="yt-toolbar"><span>' + t('podcasts.social_note', 'Social media pages and groups for anthroposophy, Waldorf education and biodynamic farming, gathered from the organizations\' own websites.') + '</span>'
    + '<a href="#" aria-expanded="false" onclick="openSuggest(\'facebook\', this);return false;">+ ' + t('podcasts.fb_suggest', 'suggest a page or group') + '</a></div>'
    + '<div class="fb-chips" role="group" aria-label="' + esc(t('podcasts.fb_filter', 'Show')) + '">'
    + chip('all', t('podcasts.fb_all', 'All')) + chip('page', t('podcasts.fb_pages_cap', 'Pages')) + chip('group', t('podcasts.fb_groups_cap', 'Groups')) + '</div>'
  ;
  var byLinks = function (a, b) { return (b.listing_count || 0) - (a.listing_count || 0) || a.name.localeCompare(b.name); };
  var full = '<div class="yt-grid">';
  order.forEach(function (cat) {
    var list = groups[cat].sort(byLinks);
    var shown = _fbOpen[cat] ? list : list.slice(0, FB_PER_CAT);
    full += '<div class="yt-cat"><h4>' + esc(FB_CATEGORIES[cat] || cat) + ' <span>' + list.length + '</span></h4>';
    shown.forEach(function (r) { full += _fbRowHtml(r); });
    if (list.length > FB_PER_CAT) {
      full += '<button type="button" class="fb-more" onclick="toggleFbCat(\'' + escJs(cat) + '\')">'
        + (_fbOpen[cat] ? t('podcasts.fb_less', 'show fewer') : t('podcasts.fb_more', 'show all') + ' ' + list.length) + '</button>';
    }
    full += '</div>';
  });
  full += '</div>';
  // Short list: the pages and groups the most listings link to
  var top = rows.slice().sort(byLinks).slice(0, MEDIA_FIRST).map(_fbRowHtml);
  html += _mediaListHtml('social', top, full, rows.length, _fbListOpen, '_fbListOpen', t('podcasts.show_all_social', 'Show all {n}'), t('podcasts.most_linked', 'Most linked'))
    + _socialExtraHtml() + '</div></div>';
  el.innerHTML = html;
  updateMediaCount();
  renderSocialDirectory(all);
}

// The directory's social media listings (Discord, Reddit, X, Instagram, Facebook groups), which live on
// this page now (owner, 2026-11-09). Anything already listed in the blocks above is left out.
var _socialDirRows = null;
function _bareUrl(u) { return String(u || '').toLowerCase().split('?')[0].replace(/^https?:\/\/(www\.|m\.|web\.)?/, '').replace(/\/+$/, ''); }
async function renderSocialDirectory(fbRows) {
  var el = document.getElementById('social-more-block');
  if (!el || !sbReady()) return;
  if (!_socialDirRows) {
    var r = await _sb.from('directory_entries').select('id, organization_name, website_url, location, is_verified')
      .eq('status', 'approved').eq('category', 'social_media').order('organization_name');
    if (r.error) { console.warn('Social listings failed:', r.error); return; }
    _socialDirRows = r.data || [];
  }
  var seen = {};
  fbRows.forEach(function (f) { seen[_bareUrl(f.url)] = true; });
  (_socialExtraHtml().match(/href="[^"]+"/g) || []).forEach(function (a) { seen[_bareUrl(a.slice(6, -1))] = true; });
  // Already in Online Resources on the Resources page: listed there, not here (owner, 2026-11-21)
  document.querySelectorAll('#resources-list a.ltitle').forEach(function (a) { seen[_bareUrl(a.getAttribute('href'))] = true; });
  // YouTube channels belong in the YouTube section, listed by channel (owner, 2026-11-21)
  var isYouTube = function (e) { return /youtube\.com|youtu\.be/i.test(e.website_url || '') || /youtube/i.test(e.organization_name || ''); };
  var rows = _socialDirRows.filter(function (e) { return !isYouTube(e) && (!e.website_url || !seen[_bareUrl(e.website_url)]); });
  if (!rows.length) { el.innerHTML = ''; return; }
  var rowHtml = function (e) {
        var link = e.website_url
          ? '<a class="ltitle" href="' + escUrl(e.website_url) + '" target="_blank" rel="noopener">' + esc(e.organization_name) + '</a>'
          : '<a class="ltitle" href="/listing/' + esc(e.id) + '" onclick="showDetail(\'directory\',\'' + esc(escJs(e.id)) + '\');return false;">' + esc(e.organization_name) + '</a>';
        return '<div class="lrow">' + link + (e.location ? '<span class="lmeta">' + esc(e.location) + '</span>' : '') + (e.is_verified ? '<span class="lv">&#10003;</span>' : '') + '</div>';
  };
  // First 4, then a button for the rest (owner, 2026-11-21: was 10; room for the new sections)
  var SOCIAL_FIRST = 4;
  var more = rows.length > SOCIAL_FIRST
    ? '<div id="social-more-rest" hidden>' + rows.slice(SOCIAL_FIRST).map(rowHtml).join('') + '</div>'
      + '<button type="button" class="ev-more more-toggle" aria-controls="social-more-rest" aria-expanded="false"'
      + ' data-more="' + esc(t('podcasts.show_all_social', 'Show all {n}').replace('{n}', rows.length)) + '" data-less="' + esc(t('common.show_fewer', 'Show fewer')) + '"'
      + ' onclick="_moreToggle(this)">' + esc(t('podcasts.show_all_social', 'Show all {n}').replace('{n}', rows.length)) + '</button>'
    : '';
  el.innerHTML = '<div class="listblock" style="margin-bottom:16px;"><div class="listblock-head"><h3>' + esc(t('podcasts.more_social', 'More Social Media')) + '</h3>'
    + '<span class="podcast-count">' + rows.length + '</span></div><div class="listblock-body">'
    + rows.slice(0, SOCIAL_FIRST).map(rowHtml).join('') + more + '</div></div>';
}

// Online Resources on the Resources page (owner, 2026-11-23): every website listing outside the directory's
// categories (category 'online') belongs there. The hand-written list in index.html comes first; any
// approved online listing it does not already have (same link, same site, or same name) is added A-Z.
var _onlineMerged = false;
var SHARED_HOSTS = /(^|\.)(spotify\.com|apple\.com|youtube\.com|youtu\.be|facebook\.com|instagram\.com|substack\.com|blogspot\.com|vercel\.app|wordpress\.com|transistor\.fm|google\.com)$/;
function _resName(s) { return String(s || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function _resHost(u) { var h = _bareUrl(u).split('/')[0]; return h && !SHARED_HOSTS.test(h) && h.indexOf('.') > 0 ? h : ''; }
async function _mergeOnlineListings() {
  var list = document.getElementById('resources-list'), more = document.getElementById('res-more');
  if (_onlineMerged || !list || !more || !sbReady()) return;
  _onlineMerged = true;
  var r = await _sb.from('directory_entries').select('id, organization_name, website_url, description')
    .eq('status', 'approved').eq('category', 'online').order('organization_name');
  if (r.error) { _onlineMerged = false; console.warn('Online resources failed:', r.error); return; }
  var urls = {}, hosts = {}, names = {};
  list.querySelectorAll('a.ltitle').forEach(function (a) {
    var href = a.getAttribute('href') || '';
    urls[_bareUrl(href)] = true;
    if (_resHost(href)) hosts[_resHost(href)] = true;
    names[_resName(a.textContent)] = true;
  });
  var add = (r.data || []).filter(function (e) {
    return !urls[_bareUrl('/listing/' + e.id)] && !names[_resName(e.organization_name)]
      && !(e.website_url && (urls[_bareUrl(e.website_url)] || hosts[_resHost(e.website_url)]));
  });
  add.forEach(function (e) {
    var desc = String(e.description || '').replace(/\s+/g, ' ').trim();
    var cut = desc.search(/\.\s/);
    if (cut > 40) desc = desc.slice(0, cut + 1);
    if (desc.length > 220) desc = desc.slice(0, 217).replace(/\s+\S*$/, '') + '...';
    var link = e.website_url
      ? '<a class="ltitle" href="' + escUrl(e.website_url) + '" target="_blank" rel="noopener">'
      : '<a class="ltitle" href="/listing/' + esc(e.id) + '" onclick="showDetail(\'directory\',\'' + esc(escJs(e.id)) + '\');return false;">';
    var row = document.createElement('div');
    row.className = 'lrow res-row';
    row.innerHTML = link + esc(e.organization_name) + '</a>' + (desc ? '<span class="res-desc">' + esc(desc) + '</span>' : '');
    var key = e.organization_name.toLowerCase();
    var before = Array.prototype.find.call(more.querySelectorAll(':scope > .res-row'), function (x) {
      return x.querySelector('a.ltitle').textContent.toLowerCase() > key;
    });
    more.insertBefore(row, before || null);
  });
  var n = list.querySelectorAll('.res-row').length;
  var btn = list.querySelector('button[aria-controls="res-more"]');
  if (btn) {
    var label = btn.getAttribute('data-more').replace(/\d+/, n);
    btn.setAttribute('data-more', label);
    if (btn.getAttribute('aria-expanded') !== 'true') btn.textContent = label;
  }
  var badge = document.getElementById('online-res-count');
  if (badge) badge.textContent = n;
}

// "Video & Social": hand-picked links on other platforms (Goetheanum TV, Instagram, ...), kept in the
// <template id="social-extra"> in index.html and shown at the end of the Social Media block.
function _socialExtraHtml() {
  var tpl = document.getElementById('social-extra');
  if (!tpl) return '';
  var box = document.createElement('div');
  box.appendChild(tpl.content.cloneNode(true));
  box.querySelectorAll('[data-i18n]').forEach(function (n) { var k = n.getAttribute('data-i18n'), v = t(k); if (v && v !== k) n.textContent = v; });
  // First 4, then a button for the rest (owner, 2026-11-21)
  var wrap = box.querySelector('.social-extra'), rows = wrap ? wrap.querySelectorAll(':scope > .lrow') : [];
  if (rows.length > 4) {
    var rest = document.createElement('div'); rest.id = 'social-extra-rest'; rest.hidden = true;
    for (var i = 4; i < rows.length; i++) rest.appendChild(rows[i]);
    wrap.appendChild(rest);
    var more = t('podcasts.show_all_social', 'Show all {n}').replace('{n}', rows.length);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ev-more more-toggle'; btn.setAttribute('aria-controls', 'social-extra-rest'); btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('data-more', more); btn.setAttribute('data-less', t('common.show_fewer', 'Show fewer')); btn.setAttribute('onclick', '_moreToggle(this)');
    btn.textContent = more;
    wrap.appendChild(btn);
  }
  return box.innerHTML;
}

function _fbRowHtml(r) {
  var kind = r.kind === 'group' ? t('podcasts.fb_group', 'Group') : t('podcasts.fb_page', 'Page');
  var meta = [kind, esc(r.country || ''), esc(r.members_text || '')].filter(Boolean).join(' &middot; ');
  return '<div class="yt-row">'
    + (r.avatar_url ? '<img class="yt-ava" src="' + escUrl(r.avatar_url) + '" alt="" width="32" height="32" loading="lazy">' : '<span class="yt-ava fb-ava" aria-hidden="true">f</span>')
    + '<div class="yt-main"><div><a class="ltitle" href="' + escUrl(r.url) + '" target="_blank" rel="noopener" title="' + esc(r.description || '') + '">' + esc(r.name) + '</a>'
    + (r.verified ? '<span class="lv">&#10003;</span>' : '') + '</div>'
    + '<span class="lmeta">' + meta + '</span></div></div>';
}

// ── Featured social post (top of Social Media) ──
// The admin picks a post in Admin > Featured post (table featured_posts; the newest active row wins).
// Facebook does not let a site read a page's posts, so the card shows the admin's excerpt and link;
// the official embed loads only when the visitor asks for it (Facebook sets cookies).
// With no post chosen (or before the table exists) the card shows a "Page of the day" instead.
var SOCIAL_PLATFORMS = { facebook: 'Facebook', instagram: 'Instagram', telegram: 'Telegram', other: '' };
var _featPostPromise = null;
function _loadFeaturedPost() {
  if (!_featPostPromise) _featPostPromise = (async function () {
    if (!sbReady()) return null;
    try {
      var r = await _sb.from('featured_posts').select('id, platform, url, excerpt, image_url, page_name')
        .eq('active', true).order('created_at', { ascending: false }).limit(1);
      return r.error || !r.data || !r.data.length ? null : r.data[0];
    } catch (e) { return null; }
  })();
  return _featPostPromise;
}

function _fbPageFor(url, pages) {
  var u = String(url || '').toLowerCase().replace(/^https:\/\/(www\.|m\.)?/, '').replace(/\/+$/, '');
  var best = null;
  pages.forEach(function (p) {
    var pu = String(p.url || '').toLowerCase().replace(/^https:\/\/(www\.|m\.)?/, '').replace(/\/+$/, '');
    if (pu && (u === pu || u.indexOf(pu + '/') === 0) && (!best || pu.length > best._len)) best = Object.assign({ _len: pu.length }, p);
  });
  return best;
}

// The card sits on the home page under Events (moved from Social Media, owner 2026-10-24).
// Home must stay light, so only the matching Facebook page is fetched, not all 1,300.
async function _fbPagesNear(url) {
  if (_fbRows) return _fbRows;
  var m = /facebook\.com\/((?:groups\/)?[^\/?#]+)/i.exec(String(url || ''));
  if (!m || !sbReady()) return [];
  try {
    var r = await _sb.from('facebook_pages').select('slug,name,url,kind,description,members_text,avatar_url')
      .ilike('url', '%facebook.com/' + m[1].replace(/[%_]/g, '') + '%').limit(5);
    return r.error ? [] : (r.data || []);
  } catch (e) { return []; }
}

async function renderSocialFeatured() {
  var el = document.getElementById('home-social');
  if (!el || !sbReady()) return;
  var post = await _loadFeaturedPost();
  var html = '';
  if (post) html = _socialPostHtml(post, _fbPageFor(post.url, await _fbPagesNear(post.url)));
  else {
    var day = await _loadListingOfDay();
    if (day) html = _socialListingOfDayHtml(day, _fbPageFor(day.facebook_url, await _fbPagesNear(day.facebook_url)));
    else {
      var pool = (await _fbFetch()).filter(function (p) { return p.kind === 'page' && p.avatar_url && p.description; })
        .sort(function (a, b) { return a.slug.localeCompare(b.slug); });
      if (pool.length) html = _socialPageOfDayHtml(pool[Math.floor(Date.now() / 864e5) % pool.length]);
    }
  }
  var head = '<div class="listblock-head"><h3 aria-level="2">' + esc(t('home.social_heading', 'From the community')) + '</h3>'
    + '<a href="/podcasts" onclick="showSec(\'podcasts\');return false;">' + esc(t('home.all_pages_groups', 'all pages and groups')) + ' &rarr;</a></div>';
  el.innerHTML = html.replace('<div class="listblock social-feat">', '<div class="listblock social-feat home-social-card">' + head);
}

// Newest r/Anthroposophy posts on the Social Media page (moved from the home page, owner 2026-11-18).
// /api/reddit is cached on the server for an hour. When Reddit can't be reached the block still shows,
// with a link to the subreddit instead of the posts.
// ── Substack blogs (owner, 2026-11-21) ── /api/substack reads each blog's feed; the static links stay if it fails
var _substackDone = false;
async function renderSubstack() {
  var el = document.getElementById('substack-list');
  if (!el || _substackDone) return;
  try {
    var r = await fetch('/api/substack');
    var data = r.ok ? await r.json() : null;
    var blogs = (data && data.blogs) || [];
    if (!blogs.length) return;
    var rowHtml = function (b) {
      var ava = /^https:\/\/substackcdn\.com\//.test(b.image || '')
        ? '<img class="ss-ava" src="' + escUrl(b.image) + '" alt="" width="44" height="44" loading="lazy">' : '<span class="ss-ava" aria-hidden="true"></span>';
      var latest = b.latest && b.latest.title
        ? '<div class="ss-latest"><span>' + esc(t('podcasts.substack_latest', 'Latest:')) + '</span> <a href="' + escUrl(b.latest.url) + '" target="_blank" rel="noopener">' + esc(b.latest.title) + '</a>'
          + (b.latest.date ? ' <span class="lmeta">' + esc(localDate(b.latest.date, { month: 'short', day: 'numeric', year: 'numeric' })) + '</span>' : '') + '</div>' : '';
      return '<div class="ss-row">' + ava + '<div class="ss-main">'
        + '<a class="ltitle" href="' + escUrl(b.url) + '" target="_blank" rel="noopener">' + esc(b.name) + '</a>'
        + (b.author && b.author !== b.name ? '<span class="lmeta">' + esc(b.author) + '</span>' : '')
        + (b.desc ? '<div class="ss-desc">' + esc(b.desc) + '</div>' : '') + latest + '</div>'
        + (typeof scMediaHeart === 'function' ? scMediaHeart('blog', (b.url.match(/^https?:\/\/([^./]+)\.substack\.com/) || [])[1] || _scSlug(b.name), { title: b.name, url: (b.latest && b.latest.url) || b.url, home: b.url, image: b.image || null, meta: b.author !== b.name ? b.author : '' }) : '')
        + '</div>';
    };
    // The 3 with the newest posts first, the rest behind a button (owner, 2026-11-21)
    var SS_FIRST = 3, more = t('podcasts.show_all_social', 'Show all {n}').replace('{n}', blogs.length);
    el.innerHTML = blogs.slice(0, SS_FIRST).map(rowHtml).join('')
      + (blogs.length > SS_FIRST
        ? '<div id="substack-rest" hidden>' + blogs.slice(SS_FIRST).map(rowHtml).join('') + '</div>'
          + '<button type="button" class="ev-more more-toggle" aria-controls="substack-rest" aria-expanded="false" data-more="' + esc(more) + '"'
          + ' data-less="' + esc(t('common.show_fewer', 'Show fewer')) + '" onclick="_moreToggle(this)">' + esc(more) + '</button>'
        : '');
    _substackDone = true;
  } catch (e) { /* keep the static links */ }
}

var _redditPicks = null;
function _redditSub(url) { var m = /reddit\.com\/r\/([A-Za-z0-9_]+)/.exec(url || ''); return m ? m[1] : 'reddit'; }
async function renderSocialReddit() {
  var el = document.getElementById('social-reddit');
  if (!el) return;
  var data = null;
  // Hand-picked in Admin > Reddit posts come first (owner, 2026-11-21: Reddit blocks the automatic feed)
  try {
    if (!_redditPicks && sbReady()) {
      var pk = await _sb.from('reddit_picks').select('url, title, author, posted_on, created_at').eq('active', true).order('created_at', { ascending: false }).limit(3);
      _redditPicks = pk.error ? [] : (pk.data || []);
    }
    if (_redditPicks && _redditPicks.length) data = { posts: _redditPicks.map(function (p) { return { url: p.url, title: p.title, author: p.author, posted_on: p.posted_on, image: '' }; }) };
  } catch (e) { data = null; }
  if (!data) try {
    var r = await fetch('/api/reddit');
    if (r.ok) data = await r.json();
  } catch (e) { data = null; }
  if (!data || !data.posts || !data.posts.length) {
    el.innerHTML = '<p class="rd-empty">' + esc(t('social.reddit_offline', 'Talk about anthroposophy, questions and shared reading on Reddit.'))
      + ' <a href="https://www.reddit.com/r/Anthroposophy/" target="_blank" rel="noopener">' + esc(t('social.reddit_visit', 'Visit r/Anthroposophy')) + ' &rarr;</a></p>';
    return;
  }
  el.innerHTML = data.posts.map(function (p) {
    var img = /^https:\/\/(i|preview|external-preview)\.redd\.it\//.test(p.image || '')
      ? '<a class="rd-thumb" href="' + escUrl(p.url) + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">'
        + '<img src="' + escUrl(p.image) + '" alt="" width="56" height="56" loading="lazy" decoding="async"></a>' : '';
    return '<div class="lrow">' + img + '<a class="ltitle" href="' + escUrl(p.url) + '" target="_blank" rel="noopener">' + esc(p.title) + '</a>'
      // Subreddit and the post's original date (owner, 2026-11-21)
      + '<span class="lmeta">' + esc(['r/' + _redditSub(p.url), p.author ? 'u/' + p.author : '',
          p.posted_on ? localDate(p.posted_on + 'T12:00:00Z', { month: 'short', day: 'numeric', year: 'numeric' })
            : (p.date ? localDate(p.date, { month: 'short', day: 'numeric', year: 'numeric' }) : '')].filter(Boolean).join(' · ')) + '</span></div>';
  }).join('');
}

// ── Home news: highlighted stories in a slider built like the featured events ──
// Stories from the last NEWS_RECENT_DAYS: featured first, then the newest, up to FEAT_MAX. Own state, so it never moves the events slider.
var _homeNewsPromise = null;
var NEWS_RECENT_DAYS = 30;   // older stories stay on the Events & News page only (owner, 2026-10-24)
// ── WEEKLY DIGEST ARCHIVE (/digest) ──
// The weekly email is saved as a news row tagged weekly-digest. It stays out of the news lists and
// every past issue is listed here instead (owner, 2026-10-24).
function _notDigest(n) { return (n.tags || []).indexOf('weekly-digest') < 0; }

function _digestLinkHtml() {
  return '<p class="digest-link"><a href="/digest" onclick="showSec(\'digest\');return false;">'
    + esc(t('digest.past_issues', 'Past weekly digests')) + ' &rarr;</a></p>';
}

async function renderDigestArchive() {
  var el = document.getElementById('digest-archive');
  if (!el || !sbReady()) return;
  var r = await _sb.from('news').select('id, title, excerpt, published_at')
    .eq('status', 'published').contains('tags', ['weekly-digest'])
    .order('published_at', { ascending: false }).limit(200);
  if (r.error) { el.innerHTML = '<p class="digest-empty">' + esc(t('digest.error', 'The archive could not be loaded. Please try again later.')) + '</p>'; return; }
  if (!r.data || !r.data.length) { el.innerHTML = '<p class="digest-empty">' + esc(t('digest.empty', 'No issues yet. The first one goes out on a Monday.')) + '</p>'; return; }
  el.innerHTML = '<div class="listblock"><div class="listblock-body">' + r.data.map(function (d) {
    var href = '/article/' + esc(d.id), open = 'showDetail(\'news\',\'' + escJs(d.id) + '\');return false;';
    return '<div class="lrow digest-row"><a class="ltitle" href="' + href + '" onclick="' + open + '">' + esc(d.title) + '</a>'
      + '<span class="lmeta">' + esc(localDate(d.published_at, { month: 'long', day: 'numeric', year: 'numeric' })) + '</span></div>';
  }).join('') + '</div></div>';
}

function _homeNewsLoad() {
  if (!_homeNewsPromise && sbReady()) _homeNewsPromise = _sb.from('news')
    .select('id, title, excerpt, source_name, featured, published_at, tags')
    .eq('status', 'published').order('published_at', { ascending: false }).limit(16)
    // the weekly email is stored as news too; it stays off the home page (owner, 2026-10-24)
    .then(function (r) { return r.error ? [] : (r.data || []).filter(_notDigest).slice(0, 12); },
      function () { return []; });
  return _homeNewsPromise || Promise.resolve([]);
}

// WordPress feeds send "Der Beitrag X erschien zuerst auf Y" as the excerpt; that says nothing
function _newsBlurb(n) {
  var x = String(n.excerpt || '').trim();
  return /^(Der Beitrag|The post)\b/i.test(x) ? '' : x;
}

function _homeNewsSlide(n, i) {
  var href = '/article/' + esc(n.id), open = 'showDetail(\'news\',\'' + escJs(n.id) + '\');return false;';
  var blurb = _newsBlurb(n);
  return '<div class="feat-ev news-ev" data-id="' + esc(n.id) + '">'
    + '<a class="news-ev-mark" href="' + href + '" onclick="' + open + '" tabindex="-1" aria-hidden="true"><span>' + esc(n.source_name || t('home.news_heading', 'News')) + '</span></a>'
    + '<div class="feat-ev-body"><div class="etag">' + esc(n.featured ? t('home.featured_story', 'Featured story') : t('home.latest_news', 'Latest news')) + '</div>'
    + '<h5 aria-level="3"><a href="' + href + '" onclick="' + open + '">' + esc(n.title) + '</a></h5>'
    + '<div class="emeta">' + _storyMeta(n) + '</div>'
    + (blurb ? '<p class="feat-ev-desc">' + esc(_shortText(blurb, 160)) + '</p>' : '')
    + '<a class="news-ev-read" href="' + href + '" onclick="' + open + '">' + esc(t('home.read_story', 'Read the story')) + ' &rarr;</a>'
    + (typeof scHeart === 'function' ? scHeart('news', n.id) : '')
    + '</div></div>';
}

async function renderHomeNews() {
  var block = document.getElementById('home-news-block');
  var box = document.getElementById('home-news');
  if (!block || !box) return;
  var since = Date.now() - NEWS_RECENT_DAYS * 864e5;
  var rows = (await _homeNewsLoad()).filter(function (n) { return Date.parse(n.published_at) >= since; });
  var slides = rows.filter(function (n) { return n.featured; }).concat(rows.filter(function (n) { return !n.featured; })).slice(0, FEAT_MAX);
  block.hidden = !slides.length;
  if (!slides.length) return;
  box.innerHTML = '<div class="feat-slider news-slider" role="region" aria-roledescription="carousel" aria-label="' + esc(t('home.featured_news', 'Featured news')) + '">'
    + '<div class="feat-view"><div class="feat-track">' + slides.map(_homeNewsSlide).join('') + '</div></div></div>';
  if (slides.length > 1) _mountNewsSlider(box.querySelector('.news-slider'), slides);
}

function _mountNewsSlider(slider, slides, key) {
  var n = slides.length, idx = 0, paused = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, hold = false;
  var track = slider.querySelector('.feat-track'), view = slider.querySelector('.feat-view');
  var label = function (i) { return (i + 1) + ' / ' + n; };
  slider.insertAdjacentHTML('beforeend', '<div class="feat-ctrl">'
    + '<button type="button" class="feat-arrow" data-step="-1" aria-label="' + esc(t('common.previous', 'Previous')) + '">&#8249;</button>'
    + '<div class="feat-dots">' + slides.map(function (s, i) { return '<button type="button" class="feat-dot" data-go="' + i + '" aria-label="' + esc(label(i) + ': ' + s.title) + '"></button>'; }).join('') + '</div><span class="feat-count" aria-hidden="true"></span>'
    + '<button type="button" class="feat-arrow" data-step="1" aria-label="' + esc(t('common.next', 'Next')) + '">&#8250;</button>'
    + '<button type="button" class="feat-pause" aria-pressed="false"></button></div>');
  var pauseBtn = slider.querySelector('.feat-pause'), count = slider.querySelector('.feat-count');
  slider.classList.toggle('many', n > 6);   // phones show "3 / 10" instead of the dots
  var syncPause = function () {
    pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    pauseBtn.textContent = paused ? t('common.play', 'Play') : t('common.pause', 'Pause');
  };
  // Wide screens show two stories side by side, so each step moves two (owner, 2026-11-23: the
  // second half of the slides used to come up empty)
  var go = function (i, byUser) {
    var per = Math.min(_featPer(), n), last = n - per;
    idx = Math.max(0, Math.min(i, last));
    _fadeTrack(track, 'translateX(' + (-100 / per * idx) + '%)');
    var shown = function (k) { return k >= idx && k < idx + per; };
    Array.prototype.forEach.call(track.children, function (el, k) {
      el.setAttribute('role', 'group');
      el.setAttribute('aria-roledescription', 'slide');
      el.setAttribute('aria-label', label(k));
      el.setAttribute('aria-hidden', shown(k) ? 'false' : 'true');
      Array.prototype.forEach.call(el.querySelectorAll('a, button'), function (a) { a.tabIndex = shown(k) ? 0 : -1; });
    });
    Array.prototype.forEach.call(slider.querySelectorAll('.feat-dot'), function (d, k) { d.setAttribute('aria-current', shown(k) ? 'true' : 'false'); });
    count.textContent = (idx + 1) + ' / ' + n;
    if (byUser) { paused = true; syncPause(); }
  };
  var step = function (dir) { return _pageNext(idx, n, Math.min(_featPer(), n), dir); };
  slider.querySelector('.feat-ctrl').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b === pauseBtn) { paused = !paused; syncPause(); return; }
    if (b.hasAttribute('data-go')) go(Number(b.getAttribute('data-go')), true);
    else go(step(Number(b.getAttribute('data-step'))), true);
  });
  slider.addEventListener('mouseenter', function () { hold = true; });
  slider.addEventListener('mouseleave', function () { hold = false; });
  slider.addEventListener('focusin', function () { hold = true; });
  slider.addEventListener('focusout', function () { hold = false; });
  var x0 = null;
  view.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  view.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 40) go(step(dx < 0 ? 1 : -1), true);
  }, { passive: true });
  syncPause();
  go(0, false);
  _homeTick(key || 'news', function () {   // same clock as the events box (owner, 2026-11-23)
    if (!paused && !hold && document.body.contains(slider)) go(step(1), false);
  });
}

// ── Book of the week: one book a week from the Anthroposophy section of the Rudolf Steiner Bookstore ──
// Picked by the admin (book_picks), or automatically when there is no pick for the week.
// Served by the edge function netlify/edge-functions/book-of-day.js (their store blocks browser reads).
var _homeBookPromise = null;
async function renderHomeBook() {
  var block = document.getElementById('home-book-block');
  var box = document.getElementById('home-book');
  if (!block || !box) return;
  // The admin's pick for this week (Admin > Book of the week), else the automatic first recommendation
  if (!_homeBookPromise) _homeBookPromise = (sbReady()
    ? _sb.from('book_picks').select('name, url, image, price, section, blurb').eq('week_start', _bookWeekStart(0)).maybeSingle()
      .then(function (r) { return r.data || null; }, function () { return null; })
    : Promise.resolve(null))
    .then(function (pick) { return pick || fetch('/api/book-of-the-week').then(function (r) { return r.ok ? r.json() : null; }); })
    .catch(function () { return null; });
  var b = await _homeBookPromise;
  if (!b || !b.name || !/^https:\/\/rudolfsteinerbookstore\.com\//.test(b.url || '')) { block.hidden = true; return; }
  var link = function (inner, cls, extra) { return '<a' + (cls ? ' class="' + cls + '"' : '') + ' href="' + escUrl(b.url) + '" target="_blank" rel="noopener"' + (extra || '') + '>' + inner + '</a>'; };
  box.innerHTML = '<div class="book-day">'
    + (b.image ? link('<img src="' + escUrl(b.image) + '" alt="" width="96" height="144" loading="lazy" decoding="async">', 'book-day-cover', ' tabindex="-1" aria-hidden="true"') : '')
    + '<div class="book-day-body"><div class="etag">' + esc(b.section || 'Anthroposophy') + '</div>'
    + '<h5 aria-level="3">' + link(esc(b.name)) + '</h5>'
    + (b.price ? '<div class="emeta">' + esc(b.price) + '</div>' : '')
    + (b.blurb ? '<p class="feat-ev-desc">' + esc(b.blurb) + '</p>' : '')
    + link(esc(t('home.book_buy', 'See it at the Rudolf Steiner Bookstore')) + ' &rarr;', 'book-day-buy')
    + (typeof scMediaHeart === 'function' ? scMediaHeart('book', _scSlug(b.name), { title: b.name, url: b.url, image: b.image || null, meta: b.price || '' }) : '')
    + '</div></div>';
  block.hidden = false;
}

// ── Home jobs: job posts in a slider built like the news ──
// Featured jobs first (admin marks them with the 'featured' tag on the job page), then the newest,
// no more than JOBS_PER_PLACE from one town so one school's batch does not fill it (owner, 2026-10-29).
var JOBS_CAT_ID = 11, JOBS_PER_PLACE = 2;
var _homeJobsPromise = null;
function _homeJobsLoad() {
  if (!_homeJobsPromise && sbReady()) _homeJobsPromise = _sb.from('listings')
    .select('id, title, description, location, country, tags, created_at, expires_at')
    .eq('status', 'active').eq('category_id', JOBS_CAT_ID).order('created_at', { ascending: false }).limit(80)
    .then(function (r) {
      var now = new Date().toISOString();
      return r.error ? [] : (r.data || []).filter(function (j) { return !j.expires_at || j.expires_at > now; });
    }, function () { return []; });
  return _homeJobsPromise || Promise.resolve([]);
}

function _isFeaturedJob(j) { return (j.tags || []).indexOf('featured') >= 0; }

function _homeJobSlides(rows) {
  var feat = rows.filter(_isFeaturedJob), seen = {};
  var rest = rows.filter(function (j) {
    if (_isFeaturedJob(j)) return false;
    var k = String(j.location || j.country || '').toLowerCase();
    seen[k] = (seen[k] || 0) + 1;
    return seen[k] <= JOBS_PER_PLACE;
  });
  return feat.concat(rest).slice(0, FEAT_MAX);
}

function _homeJobSlide(j) {
  var href = '/classified/' + esc(j.id), open = 'showDetail(\'listing\',\'' + escJs(j.id) + '\');return false;';
  var place = [j.location, j.country].filter(Boolean).join(', ');
  return '<div class="feat-ev news-ev job-ev" data-id="' + esc(j.id) + '">'
    + '<a class="news-ev-mark" href="' + href + '" onclick="' + open + '" tabindex="-1" aria-hidden="true"><span>' + esc(j.location || j.country || t('home.jobs_heading', 'Jobs')) + '</span></a>'
    + '<div class="feat-ev-body"><div class="etag">' + esc(_isFeaturedJob(j) ? t('home.featured_job', 'Featured job') : t('home.new_job', 'New job')) + '</div>'
    + '<h5 aria-level="3"><a href="' + href + '" onclick="' + open + '">' + esc(j.title) + '</a></h5>'
    + '<div class="emeta">' + esc([place, localDate(j.created_at, { month: 'short', day: 'numeric' })].filter(Boolean).join(' \u00b7 ')) + '</div>'
    + (j.description ? '<p class="feat-ev-desc">' + esc(_shortText(j.description, 160)) + '</p>' : '')
    + '<a class="news-ev-read" href="' + href + '" onclick="' + open + '">' + esc(t('home.see_job', 'See the job')) + ' &rarr;</a>'
    + (typeof scHeart === 'function' ? scHeart('listing', j.id) : '')
    + '</div></div>';
}

async function renderHomeJobs() {
  var block = document.getElementById('home-jobs-block');
  var box = document.getElementById('home-jobs');
  if (!block || !box) return;
  var slides = _homeJobSlides(await _homeJobsLoad());
  block.hidden = !slides.length;
  if (!slides.length) return;
  box.innerHTML = '<div class="feat-slider news-slider" role="region" aria-roledescription="carousel" aria-label="' + esc(t('home.featured_jobs', 'Featured jobs')) + '">'
    + '<div class="feat-view"><div class="feat-track">' + slides.map(_homeJobSlide).join('') + '</div></div></div>';
  if (slides.length > 1) _mountNewsSlider(box.querySelector('.news-slider'), slides, 'jobs');
}

// Admin: put a job on (or take it off) the home page by toggling its 'featured' tag
async function toggleFeaturedJob(id, btn) {
  if (!isAdmin() || !sbReady()) return;
  btn.disabled = true;
  var r = await _sb.from('listings').select('tags').eq('id', id).single();
  if (r.error) { btn.disabled = false; scNotify('Error: ' + r.error.message); return; }
  var tags = r.data.tags || [];
  var on = tags.indexOf('featured') < 0;
  var next = on ? tags.concat(['featured']) : tags.filter(function (x) { return x !== 'featured'; });
  var u = await _sb.from('listings').update({ tags: next }).eq('id', id);
  btn.disabled = false;
  if (u.error) { scNotify('Error: ' + u.error.message); return; }
  btn.textContent = on ? t('jobs.unfeature', 'Remove from the home page') : t('jobs.feature', 'Feature on the home page');
  _homeJobsPromise = null;   // the home slider reloads with the change
  renderHomeJobs();
}

// ── Sophia Commons on X (owner, 2026-11-18) ──
// The home card stays hidden while X_LATEST_POST is null. After each post, set it to
// { url: 'https://x.com/AnthroWLD/status/<id>', text: '<the post>', date: 'YYYY-MM-DD' }.
// No X embed script: it sets third-party cookies, so the card shows the text and a link instead.
var X_HANDLE = 'AnthroWLD';
var X_LATEST_POST = null;
function renderHomeX(fromDb) {
  var block = document.getElementById('side-x-block'), el = document.getElementById('side-x');
  // The side panel now shows a plain follow card for X and Instagram, no posts (owner, 2026-11-23)
  if (!block || !el) return;
  var p = fromDb || X_LATEST_POST;
  // Newest sent post from the database (owner, 2026-11-20: Admin can post, so no redeploy is needed)
  if (!fromDb && typeof sbReady === 'function') {
    var tryDb = function (n) {
      if (!sbReady()) { if (n < 20) setTimeout(function () { tryDb(n + 1); }, 500); return; }
      _sb.rpc('latest_x_post').then(function (r) {
        var row = r && !r.error && r.data && r.data[0];
        if (row && row.url) renderHomeX({ url: row.url, text: row.text, date: String(row.posted_at || '').slice(0, 10) });
      }, function () {});
    };
    tryDb(0);
  }
  if (!block || !el) return;
  if (!p || !/^https:\/\/x\.com\//.test(p.url || '') || !p.text) {
    // No post yet: show a follow card so the box is there from day one (owner, 2026-11-20)
    if (fromDb || el.querySelector('.xc-text')) return;
    el.innerHTML = '<div class="xcard">'
      + '<div class="xc-top"><svg class="xc-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-6.4L6.2 22H3l7.3-8.3L1 2h6.4l4.4 5.9L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg><span class="xc-handle">@' + esc(X_HANDLE) + '</span></div>'
      + '<p class="xc-intro">' + esc(t('home.x_intro', 'The weekly newsletter on Fridays and this week\'s events on Mondays.')) + '</p>'
      + '<div class="xc-foot"><a class="xc-follow" href="https://x.com/' + X_HANDLE + '" target="_blank" rel="noopener">' + esc(t('home.x_follow_btn', 'Follow on X')) + '</a></div></div>';
    block.hidden = false;
    return;
  }
  var mark = '<svg class="xc-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-6.4L6.2 22H3l7.3-8.3L1 2h6.4l4.4 5.9L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg>';
  el.innerHTML = '<div class="xcard">'
    + '<div class="xc-top">' + mark + '<span class="xc-handle">@' + esc(X_HANDLE) + '</span></div>'
    + '<a class="xc-text" href="' + escUrl(p.url) + '" target="_blank" rel="noopener">' + esc(p.text) + '</a>'
    + '<div class="xc-foot"><a class="xc-follow" href="https://x.com/' + X_HANDLE + '" target="_blank" rel="noopener">' + esc(t('home.x_follow_btn', 'Follow on X')) + '</a>'
    + (p.date ? '<span class="xc-date">' + esc(timeAgo(p.date)) + '</span>' : '') + '</div></div>';
  block.hidden = false;
}
// The side panel is on every page, so the card is drawn once at start-up, not with the home page.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderHomeX); else renderHomeX();

function renderHomeExtras() {
  renderHomeNews();
  renderHomeJobs();
  renderHomeBook();
}

function _socialHead(kicker, page, name) {
  return '<div class="sf-page">' + (page && page.avatar_url ? '<img src="' + escUrl(page.avatar_url) + '" alt="" width="40" height="40" loading="lazy">' : '<span class="yt-ava fb-ava" aria-hidden="true">f</span>')
    + '<div><span class="etag">' + esc(kicker) + '</span><b>' + esc(name || (page && page.name) || '') + '</b>'
    + (page && page.members_text ? '<span class="lmeta">' + esc(page.members_text) + '</span>' : '') + '</div></div>';
}

function _isFbGroupPost(url) { return /facebook\.com\/groups\//i.test(String(url || '')); }

function _socialPostHtml(post, page) {
  var plat = SOCIAL_PLATFORMS[post.platform] || '';
  // Facebook only embeds public Page posts. A group post shows a blank box, so it gets the
  // admin's text and a button to open it on Facebook instead (owner, 2026-10-29).
  var canEmbed = post.platform === 'facebook' && /^https:\/\/(www\.|m\.)?facebook\.com\//i.test(post.url) && !_isFbGroupPost(post.url);
  return '<div class="listblock social-feat"><div class="sf-body">'
    + (post.image_url ? '<a class="sf-img" href="' + escUrl(post.url) + '" target="_blank" rel="noopener" aria-hidden="true" tabindex="-1"><img src="' + escUrl(post.image_url) + '" alt="" loading="lazy"></a>' : '')
    + '<div class="sf-main">' + _socialHead(t('social.featured_post', 'Featured post') + (plat ? ' \u00b7 ' + plat : ''), page, post.page_name)
    + (post.excerpt ? '<p class="sf-text">' + esc(post.excerpt) + '</p>' : '')
    + '<div class="video-actions"><a class="sf-open" href="' + escUrl(post.url) + '" target="_blank" rel="noopener">' + esc(t('social.view_on', 'View on {platform}').replace('{platform}', plat || t('social.the_site', 'the site'))) + ' &rarr;</a>'
    + (canEmbed ? '<button type="button" class="sf-load" onclick="loadSocialEmbed(this, \'' + escJs(post.url) + '\')">' + esc(t('social.load_embed', 'Show the post here')) + '</button>' : '')
    + '</div>' + (canEmbed ? '<p class="sf-note">' + esc(t('social.embed_note', 'Showing it here loads the post from Facebook, which may set cookies.')) + '</p><div class="sf-embed"></div>' : '')
    + '</div></div></div>';
}

// Page of the day from the directory: a listing with a real photo (not a logo), a full description and
// a Facebook page (about 190 in Oct 2026), so the card is full without anyone picking a post.
// The same listing all day; two small requests (a count, then 10 rows at the day's offset).
var _listingOfDayPromise = null;
function _listingOfDayQuery(cols, opts) {
  return _sb.from('directory_entries').select(cols, opts).eq('status', 'approved')
    .like('facebook_url', 'https://%facebook.com/%').not('photo_url', 'is', null).not('photo_url', 'like', '%#contain');
}
function _loadListingOfDay() {
  if (!_listingOfDayPromise) _listingOfDayPromise = (async function () {
    if (!sbReady()) return null;
    try {
      var c = await _listingOfDayQuery('id', { count: 'exact', head: true });
      if (c.error || !c.count) return null;
      var day = Math.floor(Date.now() / 864e5);
      for (var tries = 0; tries < 3; tries++) {
        var start = ((day + tries * 997) * 37) % c.count;   // steps through the pool, a different block each day
        var r = await _listingOfDayQuery('id, organization_name, facebook_url, photo_url, description, city, country')
          .order('id').range(start, start + 9);
        var hit = (r.data || []).filter(function (d) { return (d.description || '').length >= 100; })[0];
        if (hit) return hit;
      }
    } catch (e) { /* fall back to a Page of the day from facebook_pages */ }
    return null;
  })();
  return _listingOfDayPromise;
}

function _socialListingOfDayHtml(d, page) {
  var href = '/listing/' + esc(d.id), open = 'showDetail(\'directory\',\'' + escJs(d.id) + '\');return false;';
  var place = [d.city, d.country].filter(Boolean).join(', ');
  return '<div class="listblock social-feat"><div class="sf-body">'
    + '<a class="sf-img" href="' + href + '" onclick="' + open + '" aria-hidden="true" tabindex="-1"><img src="' + escUrl(_imgSized(d.photo_url.split('#')[0], 480)) + '" alt="" loading="lazy"></a>'
    + '<div class="sf-main">' + _socialHead(t('social.page_of_day', 'Page of the day') + ' · Facebook', page, d.organization_name)
    + (place ? '<span class="lmeta sf-place">' + esc(place) + '</span>' : '')
    + '<p class="sf-text">' + esc(_shortText(d.description, 260)) + '</p>'
    + '<div class="video-actions"><a href="' + escUrl(d.facebook_url) + '" target="_blank" rel="noopener">' + esc(t('social.view_on', 'View on {platform}').replace('{platform}', 'Facebook')) + ' &rarr;</a>'
    + '<a href="' + href + '" onclick="' + open + '">' + esc(t('social.see_listing', 'See their listing')) + ' &rarr;</a></div>'
    + '</div></div></div>';
}

function _socialPageOfDayHtml(p) {
  return '<div class="listblock social-feat"><div class="sf-body"><div class="sf-main">'
    + _socialHead(t('social.page_of_day', 'Page of the day'), p)
    + '<p class="sf-text">' + esc(_shortText(p.description, 220)) + '</p>'
    + '<div class="video-actions"><a href="' + escUrl(p.url) + '" target="_blank" rel="noopener">' + esc(t('social.view_on', 'View on {platform}').replace('{platform}', 'Facebook')) + ' &rarr;</a></div>'
    + '</div></div></div>';
}

function loadSocialEmbed(btn, url) {
  var box = btn.closest('.sf-main').querySelector('.sf-embed');
  if (!box || box.firstChild) return;
  var f = document.createElement('iframe');
  f.src = 'https://www.facebook.com/plugins/post.php?href=' + encodeURIComponent(url) + '&show_text=true&width=500';
  f.title = t('social.featured_post', 'Featured post');
  f.loading = 'lazy';
  f.setAttribute('allow', 'encrypted-media; picture-in-picture; web-share');
  box.appendChild(f);
  btn.remove();
  var note = box.parentNode.querySelector('.sf-note');
  if (note) note.remove();
}

// Inline "suggest" form shown under a list's toolbar (YouTube channels, Facebook pages).
// One shared form; the kind decides the table, the URL rule and the wording.
var SUGGEST_KINDS = {
  youtube: { table: 'youtube_channels_pending', re: /^https:\/\/(www\.|m\.)?youtube\.com\//i, subject: 'YouTube channel suggestion',
    label: function () { return t('video.suggest_prompt', 'Paste the YouTube channel link (youtube.com/@...):'); },
    invalid: function () { return t('video.suggest_invalid', 'Please paste a youtube.com channel link.'); },
    dupe: function () { return t('video.suggest_dupe', 'Thanks! That channel is already on our list to review.'); } },
  facebook: { table: 'facebook_pages_pending', re: /^https:\/\/(www\.|m\.)?facebook\.com\//i, subject: 'Facebook page suggestion',
    label: function () { return t('podcasts.fb_suggest_prompt', 'Paste the Facebook page or group link (facebook.com/...):'); },
    invalid: function () { return t('podcasts.fb_suggest_invalid', 'Please paste a facebook.com link.'); },
    dupe: function () { return t('podcasts.fb_suggest_dupe', 'Thanks! That page is already on our list to review.'); } }
};

function openSuggest(kind, link) {
  var bar = link.closest('.yt-toolbar');
  var existing = bar.nextElementSibling;
  if (existing && existing.classList.contains('suggest-form')) { existing.remove(); link.setAttribute('aria-expanded', 'false'); return; }
  var k = SUGGEST_KINDS[kind], id = 'suggest-' + kind;
  bar.insertAdjacentHTML('afterend', '<form class="suggest-form" onsubmit="sendSuggest(\'' + kind + '\', this);return false;" novalidate>'
    + '<label for="' + id + '-url">' + esc(k.label()) + '</label>'
    + '<input type="url" id="' + id + '-url" required maxlength="300" placeholder="https://">'
    + '<label for="' + id + '-note">' + esc(t('video.suggest_note', 'Anything we should know? (optional)')) + '</label>'
    + '<input type="text" id="' + id + '-note" maxlength="1000">'
    + '<div class="suggest-actions"><button type="submit">' + esc(t('common.send', 'Send')) + '</button>'
    + '<p class="suggest-msg" role="status" aria-live="polite"></p></div></form>');
  link.setAttribute('aria-expanded', 'true');
  document.getElementById(id + '-url').focus();
}

async function sendSuggest(kind, form) {
  var k = SUGGEST_KINDS[kind];
  var urlEl = form.querySelector('input[type=url]'), msg = form.querySelector('.suggest-msg');
  var url = urlEl.value.trim(), note = form.querySelector('input[type=text]').value.trim() || null;
  var say = function (text, bad) { msg.textContent = text; msg.classList.toggle('is-error', !!bad); };
  if (!k.re.test(url)) { say(k.invalid(), true); urlEl.focus(); return; }
  if (!sbReady()) { location.href = 'mailto:hello@sophiacommons.org?subject=' + encodeURIComponent(k.subject) + '&body=' + encodeURIComponent(url); return; }
  var btn = form.querySelector('button');
  btn.disabled = true;
  var r = await _sb.from(k.table).insert({ url: url, note: note, source: 'visitor' });
  btn.disabled = false;
  say(r.error ? k.dupe() : t('video.suggest_ok', 'Thank you! We review suggestions within a week.'), false);
  if (!r.error) form.reset();
}

// ── Top 50 books ──
var _top50Filter = 'all';
function renderTop50Books() {
  var el = document.getElementById('top50-books');
  if (!el) return;
  var cats = [];
  TOP50_BOOKS.forEach(function (b) { if (cats.indexOf(b.category) < 0) cats.push(b.category); });
  var html = '<div class="listblock" style="margin-bottom:16px;"><div class="listblock-head"><h3>' + t('books.top50_heading', 'Top 50 Anthroposophical Books') + '</h3>'
    + '<span style="font-size:10.5px;color:var(--text-muted);">' + t('books.top50_sub', 'a reading canon for newcomers and old hands') + '</span></div><div class="listblock-body">'
    + '<p class="top50-intro">' + t('books.top50_intro', 'Rudolf Steiner\'s essential works plus the most-read books by the anthroposophists who built on them: education, farming, medicine, meditation, the arts and social life. Amazon links support Sophia Commons; where a free edition exists we link that too.') + '</p>'
    + '<div class="top50-chips" role="tablist">'
    + '<button class="' + (_top50Filter === 'all' ? 'active' : '') + '" onclick="_top50Filter=\'all\';renderTop50Books()">' + t('books.all', 'All 50') + '</button>'
    + '<button class="' + (_top50Filter === 'steiner' ? 'active' : '') + '" onclick="_top50Filter=\'steiner\';renderTop50Books()">Rudolf Steiner</button>';
  cats.forEach(function (c) { html += '<button class="' + (_top50Filter === c ? 'active' : '') + '" onclick="_top50Filter=' + JSON.stringify(c).replace(/"/g, '&quot;') + ';renderTop50Books()">' + esc(c) + '</button>'; });
  html += '</div><div class="top50-list">';
  var items = [];
  TOP50_BOOKS.forEach(function (b) {
    var show = _top50Filter === 'all' || (_top50Filter === 'steiner' ? /^Rudolf Steiner/.test(b.author) : b.category === _top50Filter);
    if (!show) return; // other filters' books are left out rather than hidden, so the Show more count is right
    var item = '';
    var q = b.isbn13 || (b.title.replace(/:.*$/, '') + ' ' + b.author.replace(/\s*\(.*\)$/, ''));
    var cover = b.cover
      ? '<img class="top50-cover" src="' + escUrl(b.cover) + '" alt="" width="64" height="96" loading="lazy" decoding="async">'
      : '<div class="top50-cover top50-cover-blank" aria-hidden="true"><span>' + esc(b.title.replace(/:.*$/, '')) + '</span></div>';
    item += '<div class="top50-item"><div class="top50-rank">' + b.rank + '</div>'
      + '<a href="' + escUrl(amazonSearchUrl(q)) + '" target="_blank" rel="sponsored noopener" tabindex="-1">' + cover + '</a><div>'
      + '<div class="top50-title"><a href="' + escUrl(amazonSearchUrl(q)) + '" target="_blank" rel="sponsored noopener">' + esc(b.title) + '</a></div>'
      + '<div class="top50-author">' + esc(b.author) + (b.ga_number ? ' &middot; ' + esc(b.ga_number) : '') + '</div>'
      + '<div class="top50-blurb">' + esc(b.blurb) + '</div>'
      + '<div class="top50-links"><a class="top50-amz" href="' + escUrl(amazonSearchUrl(q)) + '" target="_blank" rel="sponsored noopener">' + t('books.buy_amazon', 'Amazon') + ' &rarr;</a>'
      + (b.free_online_url ? '<a href="' + escUrl(b.free_online_url) + '" target="_blank" rel="noopener">' + t('books.free_online', 'free online') + '</a>' : '')
      + (b.guide_url ? '<a href="' + escUrl(b.guide_url) + '" target="_blank" rel="noopener">' + esc(b.guide_label || 'study guide') + '</a>' : '')
      + '<span class="ltag">' + esc(b.category) + '</span>'
      + (typeof scMediaHeart === 'function' ? scMediaHeart('book', _scSlug(b.title.replace(/:.*$/, '')), { title: b.title, url: amazonSearchUrl(q), image: b.cover || null, meta: b.author }) : '')
      + '</div>'
      + '</div></div>';
    items.push(item);
  });
  html += items.slice(0, BOOKS_FIRST).join('') + '</div></div></div>';
  el.innerHTML = html;
  // Everything after the first 6 books lives in one pulldown (owner, 2026-10-22)
  var body = _ensureBooksPulldown();
  var rest = document.getElementById('top50-rest');
  if (rest) {
    var more = items.slice(BOOKS_FIRST);
    rest.innerHTML = more.length
      ? '<div class="listblock" style="margin-bottom:16px;"><div class="listblock-head"><h3>' + esc(t('books.top50_more', 'Top 50, continued')) + '</h3></div>'
        + '<div class="listblock-body"><div class="top50-list">' + more.join('').replace(/<img class="top50-cover" src=/g, '<img class="top50-cover" data-src=') + '</div></div></div>'
      : '';
  }
  if (body) _showCovers(body);
  _collapseBookLists();
  _loadSteinerAudio();
}

// Builds the "More books and lists" pulldown once: every block in the Books page after the
// first 6 books moves inside it. Covers inside load when it opens.
function _ensureBooksPulldown() {
  var sec = document.getElementById('sec-books');
  var top = document.getElementById('top50-books');
  if (!sec || !top) return null;
  var body = document.getElementById('books-more-body');
  if (body) return body;
  var det = document.createElement('details');
  det.className = 'books-more';
  det.id = 'books-more';
  det.innerHTML = '<summary><span class="bm-title">' + esc(t('books.more_pulldown', 'More books and lists')) + '</span>'
    + '<span class="bm-hint">' + esc(t('books.more_hint', 'The rest of the Top 50, Steiner\'s written works, lecture cycles by subject, where to buy and free reading')) + '</span></summary>'
    + '<div id="books-more-body"><div id="top50-rest"></div></div>';
  body = det.querySelector('#books-more-body');
  // Rudolf Steiner Audio stays outside the pulldown, as its own section under the books (owner, 2026-10-24)
  var audio = document.getElementById('steiner-audio');
  var node = top.nextSibling;
  while (node) { var next = node.nextSibling; if (node !== audio) body.appendChild(node); node = next; }
  top.insertAdjacentElement('afterend', det);
  if (audio) det.insertAdjacentElement('afterend', audio);
  det.addEventListener('toggle', function () { if (det.open) _showCovers(body); });
  return body;
}

// Rudolf Steiner Audio list (269 titles from rudolfsteineraudio.com), loaded only when Books opens
// so it does not add to every page load. Rows then collapse to 6 like the other lists.
var _steinerAudioLoad = null;
function _loadSteinerAudio() {
  var box = document.querySelector('#steiner-audio .audio-list');
  if (!box || _steinerAudioLoad) return;
  _steinerAudioLoad = fetch('/steiner_audio.json?v=1.93.4').then(function (r) { return r.json(); }).then(function (d) {
    var base = 'https://rudolfsteineraudio.com/';
    var body = box.parentNode;
    var row = function (i) {
      var href = escUrl(base + i.u);
      var cover = i.img
        ? '<a href="' + href + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img class="audio-cover" data-src="' + escUrl(base + i.img) + '" alt="" width="40" height="60" decoding="async"></a>'
        : '<span class="audio-cover audio-cover-blank" aria-hidden="true"></span>';
      return '<div class="lrow audio-row">' + cover + '<span class="ltag">' + esc(i.cw ? 'CW ' + i.cw : 'Audio') + '</span><a class="ltitle" href="' + href + '" target="_blank" rel="noopener">' + esc(i.t) + '</a></div>';
    };
    // Listed like the books: the first 6 written works (in CW order) as cards, everything else in a
    // pulldown with the same two groups as his site, Written works and Lectures (owner, 2026-10-24)
    var cwNum = function (i) { return parseInt(i.cw, 10) || 999; };
    var written = d.items.filter(function (i) { return i.g === 'w'; }).sort(function (a, b) { return cwNum(a) - cwNum(b); });
    var lectures = d.items.filter(function (i) { return i.g === 'l'; });
    var card = function (i) {
      var href = escUrl(base + i.u);
      var cover = i.img
        ? '<img class="top50-cover" data-src="' + escUrl(base + i.img) + '" alt="" width="64" height="96" decoding="async">'
        : '<div class="top50-cover top50-cover-blank" aria-hidden="true"><span>' + esc(i.t) + '</span></div>';
      return '<div class="top50-item audio-item"><a href="' + href + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">' + cover + '</a><div>'
        + '<div class="top50-title"><a href="' + href + '" target="_blank" rel="noopener">' + esc(i.t) + '</a></div>'
        + '<div class="top50-author">Rudolf Steiner' + (i.cw ? ' &middot; CW ' + esc(i.cw) : '') + ' &middot; ' + esc(t('books.audio_read_by', 'read by Dale Brunsvold')) + '</div>'
        + '<div class="top50-links"><a href="' + href + '" target="_blank" rel="noopener">' + esc(t('books.audio_listen', 'Listen free')) + ' &rarr;</a></div>'
        + '</div></div>';
    };
    var group = function (list, label, page) {
      return '<h4 class="audio-group-head"><a href="' + base + page + '" target="_blank" rel="noopener">' + esc(label) + '</a> <span>' + list.length + '</span></h4>'
        + '<div class="listblock-body audio-group">' + list.map(row).join('') + '</div>';
    };
    var first = written.slice(0, BOOKS_FIRST);
    var restWritten = written.slice(BOOKS_FIRST);
    var html = '<div class="top50-list audio-cards">' + first.map(card).join('') + '</div>'
      + '<details class="books-more" id="audio-more"><summary><span class="bm-title">' + esc(t('books.audio_more', 'More recordings')) + '</span>'
      + '<span class="bm-hint">' + esc(t('books.audio_more_hint', '{w} more written works and {l} lecture cycles').replace('{w}', restWritten.length).replace('{l}', lectures.length)) + '</span></summary>'
      + '<div class="audio-more-body">'
      + group(restWritten, t('books.audio_written', 'Written works'), 'writtenimagebased.html')
      + group(lectures, t('books.audio_lectures', 'Lectures'), 'lecturesimagebased.html')
      + '</div></details>';
    box.remove();
    body.insertAdjacentHTML('beforeend', html);
    _collapseBookLists();
    // Covers: the 6 cards load now, the rest when the pulldown or a "Show more" opens
    // (browser lazy loading did not fire for rows added after the section opened)
    _showCovers(body);
    var det = body.querySelector('#audio-more');
    det.addEventListener('toggle', function () { if (det.open) _showCovers(det); });
  }).catch(function () {
    _steinerAudioLoad = null;
    box.innerHTML = '<p class="muted" style="font-size:12px;">The title list could not load. <a href="https://rudolfsteineraudio.com/texttitleCWorder.html" target="_blank" rel="noopener">See all titles on rudolfsteineraudio.com</a>.</p>';
  });
}

// Books & Library: every list shows its first 6 books, the rest open with a button (owner, 2026-10-22).
var BOOKS_FIRST = 6;
// The two Rudolf Steiner Audio lists (25 and 246 titles) keep a "Show more" inside the pulldown;
// rows after the sixth move into a hidden box with a toggle. Runs again safely after re-renders.
var _bookListSeq = 0;
function _collapseBookLists() {
  var sec = document.getElementById('sec-books');
  if (!sec) return;
  sec.querySelectorAll('#steiner-audio .listblock-body.audio-group').forEach(function (body) {
    if (body.querySelector(':scope > .more-rows')) return;
    var rows = Array.prototype.filter.call(body.children, function (c) { return c.classList.contains('lrow'); });
    if (rows.length <= BOOKS_FIRST + 1) return; // never offer "Show 1 more"; just show it
    var id = 'book-more-' + (++_bookListSeq);
    var box = document.createElement('div');
    box.id = id;
    box.className = 'more-rows';
    box.hidden = true;
    rows.slice(BOOKS_FIRST).forEach(function (row) { box.appendChild(row); });
    body.appendChild(box);
    var more = t('books.show_n_more', 'Show {n} more books').replace('{n}', rows.length - BOOKS_FIRST);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ev-more more-toggle';
    btn.setAttribute('aria-controls', id);
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('data-more', more);
    btn.setAttribute('data-less', t('common.show_fewer', 'Show fewer'));
    btn.textContent = more;
    btn.addEventListener('click', function () { _moreToggle(btn); });
    body.appendChild(btn);
  });
}

document.addEventListener('DOMContentLoaded', function () {
  // Books and Podcasts are hidden on most first visits; showSec() renders them when opened
  if (_secVisible('books')) renderTop50Books();
  if (_secVisible('home')) renderHomeExtras();
  if (_secVisible('podcasts')) { renderVideoSpotlight(); renderYouTubeChannels(); }
});

// Static pages built at deploy time (automation/prerender.mjs) carry a crawler summary in #prerender.
// The app renders the real page, so remove the summary as soon as the script runs.
// Country and city pages keep their questions and answers (.place-faq) under the live list.
(function() {
  var pr = document.getElementById('prerender'); if (!pr) return;
  var faq = pr.querySelector('.place-faq'), box = document.getElementById('place-faq');
  if (faq && box) box.appendChild(faq);
  pr.remove();
})();
function _clearPlaceFaq() { var box = document.getElementById('place-faq'); if (box) box.innerHTML = ''; }

// ── REDESIGN (owner, 2026-11-24): the top of Home, Near me, and the header's search button ──
// The date line under the header: "Tuesday, November 24 · Calendar of the Soul, week 35" in the visitor's language
function renderHeroDate() {
  var el = document.getElementById('hh-date');
  if (!el) return;
  var w = cotsWeek();
  // Phones get the short date so the line stays on one line ("Wed, Nov 25"), owner 2026-11-25
  var narrow = window.matchMedia && matchMedia('(max-width: 600px)').matches;
  el.textContent = new Date().toLocaleDateString(_storyLocale(), narrow ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'long', month: 'long', day: 'numeric' })
    + ' · ' + t('home.hero_cots', 'Calendar of the Soul, week {n}').replace('{n}', w.week);
}
window.addEventListener('resize', function () { clearTimeout(renderHeroDate._t); renderHeroDate._t = setTimeout(renderHeroDate, 150); });
document.addEventListener('DOMContentLoaded', renderHeroDate);
window.addEventListener('i18n-ready', renderHeroDate);   // i18n.js fires this after each language loads

// Home's search box uses the site search (the same one as the menu's search field)
// inputId: Home's box by default, or the Directory page's own bar on phones ('dir-top-search', owner 2026-11-30)
function heroSearch(inputId) {
  var v = (document.getElementById(inputId || 'hero-search') || {}).value || '';
  var inp = document.getElementById('searchinput');
  if (!inp || !v.trim()) return;
  inp.value = v.trim();
  doSearch();
}

// Near me: open the Directory and center its map on the visitor (the browser asks first; nothing is stored)
function heroNear(statusId) {
  var st = document.getElementById(statusId || 'hh-near-status');
  if (!navigator.geolocation) { if (st) st.textContent = t('dir.geo_unsupported', 'Your browser cannot share its location. Type a town instead.'); return; }
  if (st) st.textContent = t('dir.geo_asking', 'Asking your browser for your location...');
  navigator.geolocation.getCurrentPosition(function (pos) {
    if (st) st.textContent = '';
    showSec('directory');
    var lat = pos.coords.latitude, lng = pos.coords.longitude;
    // Moving the map alone looked like nothing happened when it was already there (owner, 2026-11-30):
    // list the nearest places at the top of the Directory too, and bring that list into view
    _renderNearList(lat, lng);
    var tries = 0;
    (function center() {
      if (typeof map !== 'undefined' && map && map.setCenter) {
        map.setCenter({ lat: lat, lng: lng });
        map.setZoom(8);
      } else if (tries++ < 40) setTimeout(center, 250);
    })();
  }, function () {
    if (st) st.textContent = t('dir.geo_denied', 'Location was not shared. Type a town or postcode instead.');
  }, { timeout: 10000, maximumAge: 600000 });
}

// Nearest approved listings, closest first. Scrolling to the end of the list adds the next 12 (owner, 2026-12-16):
// the search area starts at about 150 km and doubles whenever it runs out, until it covers the whole world.
// A place is shown only once every nearer place is known: within a box of half-height s degrees, that is any place
// closer than the box's inner circle, about s x 111 km.
var _near = null;
var NEAR_STEP = 12, NEAR_SPANS = [1.4, 2.8, 5.6, 11, 22, 45, 90, 180];

async function _nearFetch(n) {
  var dLat = Math.min(90, n.span), dLng = n.span / Math.max(0.2, Math.cos(n.lat * Math.PI / 180));
  // Longitude bands, split where the box crosses the date line (180 degrees); a box this wide takes every longitude
  var lo = n.lng - dLng, hi = n.lng + dLng, bands = dLng >= 180 ? [null] : [[Math.max(lo, -180), Math.min(hi, 180)]];
  if (dLng < 180 && lo < -180) bands.push([lo + 360, 180]);
  if (dLng < 180 && hi > 180) bands.push([-180, hi - 360]);
  var rad = Math.PI / 180, seen = {}, out = [];
  n.rows.forEach(function (x) { seen[x.d.id] = 1; });
  for (var b = 0; b < bands.length; b++) {
    for (var page = 0; page < 12; page++) {
      var q = _sb.from('directory_entries').select('id, slug, organization_name, category, city, country, latitude, longitude')
        .eq('status', 'approved').not('category', 'in', '(social_media,online)').not('latitude', 'is', null)
        .gte('latitude', n.lat - dLat).lte('latitude', n.lat + dLat);
      if (bands[b]) q = q.gte('longitude', bands[b][0]).lte('longitude', bands[b][1]);
      var r = await q.order('id').range(page * 1000, page * 1000 + 999);
      if (r.error) throw r.error;
      (r.data || []).forEach(function (d) {
        if (seen[d.id]) return;
        seen[d.id] = 1;
        var a = Math.pow(Math.sin((d.latitude - n.lat) * rad / 2), 2) + Math.cos(n.lat * rad) * Math.cos(d.latitude * rad) * Math.pow(Math.sin((d.longitude - n.lng) * rad / 2), 2);
        out.push({ d: d, km: 12742 * Math.asin(Math.sqrt(a)) });
      });
      if (!r.data || r.data.length < 1000) break;
    }
  }
  n.rows = n.rows.concat(out).sort(function (a, b) { return a.km - b.km; });
  n.safeKm = n.span >= 180 ? Infinity : dLat * 111;
}

function _nearItem(x) {
  var d = x.d, place = [d.city, d.country].filter(Boolean).join(', ');
  return '<li><a href="' + _listingPath(d) + '" onclick="showDetail(\'directory\',\'' + escJs(d.id) + '\');return false;">'
    + '<span class="dn-name">' + esc(d.organization_name) + '</span>'
    + '<span class="dn-meta">' + esc(_catLabel(d.category)) + (place ? ' · ' + esc(place) : '') + '</span></a>'
    + '<span class="dn-km">' + _fmtDist(x.km) + '</span></li>';
}

// Adds the next 12 places, widening the search area first if the known places run out
async function _nearMore() {
  var n = _near;
  if (!n || n.busy || n.done) return;
  n.busy = true;
  var foot = document.getElementById('dir-near-foot');
  if (foot) foot.innerHTML = '<span class="hh-status">' + esc(t('dir.near_more_loading', 'Finding more places...')) + '</span>';
  try {
    while (n.shown + NEAR_STEP > n.rows.filter(function (x) { return x.km <= n.safeKm; }).length && n.spanIx < NEAR_SPANS.length - 1) {
      n.span = NEAR_SPANS[++n.spanIx];
      await _nearFetch(n);
      if (_near !== n) return;
    }
    var ready = n.rows.filter(function (x) { return x.km <= n.safeKm; });
    var next = ready.slice(n.shown, n.shown + NEAR_STEP);
    var list = document.getElementById('dir-near-list');
    if (list && next.length) list.insertAdjacentHTML('beforeend', next.map(_nearItem).join(''));
    n.shown += next.length;
    n.done = n.shown >= ready.length && n.spanIx >= NEAR_SPANS.length - 1;
  } catch (e) {
    if (foot) foot.innerHTML = '<span class="hh-status">' + esc(t('dir.near_error', 'Could not load nearby places. Try again in a moment.')) + '</span>';
    n.busy = false;
    return;
  }
  n.busy = false;
  if (!foot) return;
  foot.innerHTML = n.done
    ? '<span class="hh-status">' + esc(t('dir.near_end', 'That is every listing with a location.')) + '</span>'
    : '<button type="button" class="dir-near-btn dir-near-geo" onclick="_nearMore()">' + esc(t('dir.near_more', 'Show more places')) + '</button>';
  // The observer only reports changes: if the end of the list is still in view after a load, watching it afresh
  // reports it again, and the next 12 come in. Places load only as far as the visitor scrolls.
  if (n.io) { n.io.unobserve(foot); if (!n.done) n.io.observe(foot); }
}

async function _renderNearList(lat, lng) {
  var box = document.getElementById('dir-near');
  if (!box) return;
  if (_near && _near.io) _near.io.disconnect();
  box.hidden = false;
  box.innerHTML = '<p class="hh-status">' + esc(t('dir.near_loading', 'Finding places near you...')) + '</p>';
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (!sbReady()) { box.innerHTML = ''; return; }
  var n = _near = { lat: lat, lng: lng, rows: [], shown: 0, spanIx: 0, span: NEAR_SPANS[0], safeKm: 0, busy: false, done: false, io: null };
  try {
    await _nearFetch(n);
  } catch (e) {
    box.innerHTML = '<p class="hh-status">' + esc(t('dir.near_error', 'Could not load nearby places. Try again in a moment.')) + '</p>';
    return;
  }
  if (_near !== n) return;
  // The nearest 5 show at once; the rest scroll inside the box, and more load as the box is scrolled (owner, 2026-12-16)
  box.innerHTML = '<h3 class="dir-near-h">' + esc(t('dir.near_title', 'Places near you')) + '</h3>'
    + '<div class="dir-near-scroll" id="dir-near-scroll" tabindex="0" aria-label="' + esc(t('dir.near_title', 'Places near you')) + '">'
    + '<ul class="dir-near-list" id="dir-near-list"></ul><div class="dir-near-foot" id="dir-near-foot"></div></div>';
  await _nearMore();
  _nearFitFive();
  var foot = document.getElementById('dir-near-foot'), scroller = document.getElementById('dir-near-scroll');
  if (foot && scroller && 'IntersectionObserver' in window && !n.done) {
    n.io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) _nearMore(); }, { root: scroller, rootMargin: '0px 0px 150px 0px' });
    n.io.observe(foot);
  }
}

// Sets the box height to the first 5 places, so the 6th onward sit below and scroll into view
function _nearFitFive() {
  var scroller = document.getElementById('dir-near-scroll'), items = scroller ? scroller.querySelectorAll('li') : [];
  if (!items.length) return;
  var last = items[Math.min(5, items.length) - 1];
  scroller.style.maxHeight = (last.offsetTop + last.offsetHeight - scroller.firstElementChild.offsetTop + (items.length > 5 ? 2 : 60)) + 'px';
}

// The header's search button: Home's search box (on phones the menu's search when Home is not open)
function openHeaderSearch() {
  if (!_secVisible('home')) showSec('home');
  setTimeout(function () {
    var h = document.getElementById('hero-search');
    if (h) { window.scrollTo({ top: 0, behavior: 'smooth' }); h.focus(); }
  }, 60);
}
