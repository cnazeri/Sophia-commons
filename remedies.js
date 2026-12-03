// Anthroposophic remedies page (owner, 2026-12-02): a searchable list of Weleda and WALA remedies from
// remedies.json (copied from the Sophia Care app's remedy-catalog.json). Names, makers, forms, strengths,
// pack sizes and markets only. STRICT no-advice rule: never show what a remedy is for, indications or doses.
// The search is kept in the address (?q=arnica&maker=WALA&form=globuli) so it can be shared.
(function () {
  'use strict';
  // Display order of the forms in the filter; 'dilution (drops)' is shown as "Drops"
  var FORM_KEYS = {
    'globuli': 'globuli', 'dilution (drops)': 'drops', 'ampoules': 'ampoules', 'tablets': 'tablets',
    'trituration (powder)': 'powder', 'ointment': 'ointment', 'cream': 'cream', 'gel': 'gel', 'oil': 'oil',
    'essence (for compresses)': 'essence', 'eye drops': 'eye_drops', 'nasal spray': 'nasal_spray',
    'mouth spray': 'mouth_spray', 'suppositories': 'suppositories'
  };
  var FORM_EN = {
    globuli: 'Globuli', drops: 'Drops', ampoules: 'Ampoules', tablets: 'Tablets', powder: 'Powder', ointment: 'Ointment',
    cream: 'Cream', gel: 'Gel', oil: 'Oil', essence: 'Essence', eye_drops: 'Eye drops', nasal_spray: 'Nasal spray',
    mouth_spray: 'Mouth spray', suppositories: 'Suppositories'
  };
  var MARKET_EN = { DE: 'Germany', AT: 'Austria', CH: 'Switzerland', UK: 'United Kingdom', US: 'United States' };

  var state = { all: [], maker: '', ready: { data: false, lang: false } };
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function safeUrl(u) { return /^https:\/\//.test(u || '') ? esc(u) : ''; }
  // Accent- and case-insensitive: "schmerzol" finds "Schmerzöl", "ss" finds "ß"
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss');
  }
  function tr(key, def) { return (typeof SC_I18N !== 'undefined') ? SC_I18N.t(key, def) : def; }
  function formKey(raw) { return FORM_KEYS[raw] || ''; }
  function formLabel(raw) {
    var k = formKey(raw);
    return k ? tr('remedies.form_' + k, FORM_EN[k]) : raw;
  }
  function marketLabel(code) { return tr('remedies.market_' + code, MARKET_EN[code] || code); }
  function uniq(list) {
    var seen = {};
    return list.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; });
  }

  function readForm() {
    return { q: $('rem-q').value.trim(), maker: state.maker, form: $('rem-form-sel').value };
  }
  function writeUrl(f) {
    try {
      var u = new URL(location.href);
      ['q', 'maker', 'form'].forEach(function (k) { if (f[k]) u.searchParams.set(k, f[k]); else u.searchParams.delete(k); });
      history.replaceState(null, '', u.pathname + u.search);
    } catch (e) { /* old browsers: the search still works, it just is not kept in the address */ }
  }

  function matches(r, words, f) {
    if (f.maker && r.maker !== f.maker) return false;
    if (f.form && !(r.forms || []).some(function (x) { return formKey(x) === f.form; })) return false;
    var hay = r._hay;
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }

  function line(label, values) {
    if (!values || !values.length) return '';
    return '<div class="rem-line"><span class="rem-k">' + esc(label) + ':</span> ' + esc(values.join(', ')) + '</div>';
  }
  function row(r) {
    var url = safeUrl(r.source);
    var linkText = r.verified === 'pharmacy' ? tr('remedies.pharmacy_page', 'Pharmacy listing') : tr('remedies.maker_page', "Maker's page");
    return '<li class="rem-row">'
      + '<div class="rem-head"><span class="rem-name">' + esc(r.name) + '</span>'
      + '<span class="rem-maker">' + esc(r.maker) + '</span></div>'
      + line(tr('remedies.forms', 'Forms'), uniq((r.forms || []).map(formLabel)))
      + line(tr('remedies.potencies', 'Strengths'), r.potencies)
      + line(tr('remedies.packs', 'Pack sizes'), r.packs)
      + line(tr('remedies.markets', 'Sold in'), (r.markets || []).map(marketLabel))
      + (url ? '<a class="rem-link" href="' + url + '" target="_blank" rel="noopener">' + esc(linkText)
        + '<span class="rem-sr"> ' + esc(r.name) + ' ' + esc(tr('remedies.new_tab', '(opens in a new tab)')) + '</span></a>' : '')
      + '</li>';
  }

  function render() {
    if (!state.ready.data) return;
    var f = readForm();
    writeUrl(f);
    var words = fold(f.q).split(/\s+/).filter(Boolean);
    var hits = state.all.filter(function (r) { return matches(r, words, f); });
    $('rem-results').innerHTML = hits.map(row).join('');
    $('rem-status').textContent = hits.length
      ? tr('remedies.count', 'Showing {n} of {total} remedies').replace('{n}', hits.length).replace('{total}', state.all.length)
      : tr('remedies.none', 'No remedies match. Try a shorter word or clear the filters.');
    $('rem-clear').hidden = !(f.q || f.maker || f.form);
  }

  function fillForms() {
    var sel = $('rem-form-sel'), keep = sel.value || sel.getAttribute('data-want') || '';
    var present = {};
    state.all.forEach(function (r) { (r.forms || []).forEach(function (x) { var k = formKey(x); if (k) present[k] = 1; }); });
    var opts = '<option value="">' + esc(tr('remedies.all_forms', 'All forms')) + '</option>';
    Object.keys(FORM_EN).forEach(function (k) {
      if (present[k]) opts += '<option value="' + k + '">' + esc(tr('remedies.form_' + k, FORM_EN[k])) + '</option>';
    });
    sel.innerHTML = opts;
    sel.value = present[keep] ? keep : '';
  }

  function setMaker(m) {
    state.maker = m;
    var btns = document.querySelectorAll('.rem-seg button');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-maker') === m ? 'true' : 'false');
  }

  function rerender() {
    if (!state.ready.data) return;
    fillForms();
    render();
  }
  // i18n.js calls this after a language change
  window.rerenderForLang = rerender;

  function start() {
    var p = new URLSearchParams(location.search);
    $('rem-q').value = p.get('q') || '';
    setMaker(p.get('maker') === 'Weleda' || p.get('maker') === 'WALA' ? p.get('maker') : '');
    $('rem-form-sel').setAttribute('data-want', p.get('form') || '');

    $('rem-form').addEventListener('submit', function (e) { e.preventDefault(); render(); });
    $('rem-q').addEventListener('input', render);
    $('rem-form-sel').addEventListener('change', render);
    var btns = document.querySelectorAll('.rem-seg button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () { setMaker(this.getAttribute('data-maker')); render(); });
    }
    $('rem-clear').addEventListener('click', function () {
      $('rem-q').value = ''; $('rem-form-sel').value = ''; setMaker(''); render(); $('rem-q').focus();
    });

    if (typeof SC_I18N !== 'undefined') {
      SC_I18N.init().then(function () { state.ready.lang = true; rerender(); }, function () { rerender(); });
    }
    fetch('/remedies.json').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (list) {
      state.all = (Array.isArray(list) ? list : []).filter(function (r) { return r && r.name && r.maker; })
        .map(function (r) { r._hay = fold(r.name + ' ' + r.maker); return r; })
        .sort(function (a, b) { return fold(a.name).localeCompare(fold(b.name)) || a.maker.localeCompare(b.maker); });
      state.ready.data = true;
      rerender();
    }).catch(function (e) {
      if (window.console) console.warn('remedies: could not load the list', e);
      $('rem-status').textContent = tr('remedies.error', 'The list could not be loaded. Please reload the page.');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
