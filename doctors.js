// Find an anthroposophic doctor (owner, 2026-12-03, wireframe version 2). The approved medicine listings from the
// directory, grouped: hospitals and clinics, practices and therapeutikums, then associations, training and therapies.
// Every place is shown the same way, sorted by country and town: no ratings, no featured spots.
// Email and phone stay on each listing's own page, where they are given out one listing at a time.
// The search is kept in the address (?q=stuttgart&country=Germany&mistletoe=1) so it can be shared.
(function () {
  'use strict';
  var SB_URL = 'https://bnrvgitzbpocratvszgk.supabase.co';
  var SB_KEY = 'sb_publishable_Quj2NdNaaDKJOe4UT5Y5nw_1Sog2yjI'; // public anon key, the same one sb-init.js uses
  var COLUMNS = 'id,slug,organization_name,description,city,region,country,location,address,tags,website_url';
  var FIRST = 5; // rows shown per group before "Show all"

  var state = { all: [], ready: false, mistletoe: false, open: { clinic: false, practice: false } };
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function safeUrl(u) { return /^https?:\/\//.test(u || '') ? esc(u) : ''; }
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss');
  }
  function tr(key, def) { return (typeof SC_I18N !== 'undefined') ? SC_I18N.t(key, def) : def; }
  function has(text, words) { return words.some(function (w) { return text.indexOf(w) >= 0; }); }

  // Sort a listing into one group, and give it a plain kind label. Order matters: an association
  // with "Center" in its name is still an association.
  function classify(d) {
    var tags = (d.tags || []).map(fold).join('|');
    var name = fold(d.organization_name);
    var text = name + ' ' + fold(d.description) + ' ' + tags;
    d._mistletoe = has(text, ['mistletoe', 'mistel', 'iscador', 'helixor', 'abnoba', 'viscum']);
    if (has(tags, ['professional association', 'training', 'research', 'pharmaceutical', 'pharmacy', 'health policy', 'certification'])
      || has(name, ['association', 'verein', 'verband', 'society', 'gesellschaft', 'section', 'institute', 'foundation', 'friends of',
        'federation', 'weleda', 'wala ', 'medicine uk', 'vereniging'])) {
      d._group = 'other'; d._kind = 'org';
    } else if (has(tags, ['hospital', 'clinic', 'health resort', 'rehabilitation'])
      || has(name, ['klinik', 'clinic', 'krankenhaus', 'hospital', 'spital', 'ospidal', 'kurheim', 'centre', 'center', 'casa'])) {
      d._group = 'clinic';
      d._kind = has(name, ['krankenhaus', 'hospital', 'spital', 'ospidal']) ? 'hospital' : 'clinic';
    } else if (has(tags, ['art therapy', 'eurythmy', 'rhythmical massage', 'therapeutic arts'])
      && !has(tags, ['physicians', 'family medicine', 'therapeutikum', 'anthroposophic medicine']) && !has(name, ['therapeutikum'])) {
      d._group = 'other'; d._kind = 'therapy';
    } else {
      d._group = 'practice';
      d._kind = has(name, ['therapeutikum']) ? 'therapeutikum' : /^(dr|dra)\.? /.test(name) ? 'doctor' : 'practice';
    }
    return d;
  }
  var KIND_EN = { hospital: 'Hospital', clinic: 'Clinic', practice: 'Practice', doctor: 'Doctor', therapeutikum: 'Therapeutikum', therapy: 'Therapy', org: 'Association' };
  function kindLabel(k) { return tr('doctors.kind_' + k, KIND_EN[k]); }

  // Countries in a fixed order (where most mistletoe patients are), with the visitor's own country first,
  // read from the browser language (de-CH -> Switzerland). Inside a country: town, then name, A to Z.
  var REGION_TO_COUNTRY = { DE: 'Germany', CH: 'Switzerland', AT: 'Austria', US: 'USA', GB: 'UK', IE: 'Ireland',
    NL: 'Netherlands', IT: 'Italy', BR: 'Brazil', AU: 'Australia', BE: 'Belgium', CZ: 'Czech Republic' };
  var COUNTRY_ORDER = ['Germany', 'Switzerland', 'Austria', 'USA', 'UK'];
  function homeCountry() {
    var langs = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < langs.length; i++) {
      var m = /-([A-Za-z]{2})$/.exec(langs[i] || '');
      if (m && REGION_TO_COUNTRY[m[1].toUpperCase()]) return REGION_TO_COUNTRY[m[1].toUpperCase()];
    }
    return '';
  }
  function countryRank(c, home) {
    if (home && c === home) return -1;
    var i = COUNTRY_ORDER.indexOf(c);
    return i >= 0 ? i : COUNTRY_ORDER.length;
  }
  function byPlace(home) {
    return function (a, b) {
      return countryRank(a.country, home) - countryRank(b.country, home)
        || fold(a.country).localeCompare(fold(b.country))
        || fold(a.city || a.location).localeCompare(fold(b.city || b.location))
        || fold(a.organization_name).localeCompare(fold(b.organization_name));
    };
  }

  // Town, region, country. Many listings have no city but a free-text location ("Arlesheim, Basel-Landschaft"),
  // so fall back to that. Repeats are dropped ("UK, UK").
  function place(d) {
    var parts = [];
    function add(s) {
      s = String(s == null ? '' : s).trim();
      if (s && parts.map(fold).indexOf(fold(s)) < 0) parts.push(s);
    }
    if (String(d.city || '').trim()) { add(d.city); add(d.region); }
    else String(d.location || '').split(',').forEach(add);
    add(d.country);
    return parts.join(', ');
  }
  function readForm() {
    return { q: $('doc-q').value.trim(), country: $('doc-country').value, mistletoe: state.mistletoe };
  }
  function writeUrl(f) {
    try {
      var u = new URL(location.href);
      if (f.q) u.searchParams.set('q', f.q); else u.searchParams.delete('q');
      if (f.country) u.searchParams.set('country', f.country); else u.searchParams.delete('country');
      if (f.mistletoe) u.searchParams.set('mistletoe', '1'); else u.searchParams.delete('mistletoe');
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) { /* the search still works, it is just not kept in the address */ }
  }

  function row(d) {
    var site = safeUrl(d.website_url);
    var href = '/listing/' + encodeURIComponent(d.slug || d.id);
    var where = place(d);
    return '<li class="rem-row doc-row">'
      + '<div class="rem-head"><a class="rem-name doc-name" href="' + href + '">' + esc(d.organization_name) + '</a>'
      + (d._mistletoe ? '<span class="rem-maker doc-badge">' + esc(tr('doctors.mistletoe', 'Mistletoe therapy')) + '</span>' : '') + '</div>'
      + '<div class="rem-line doc-place">' + esc(kindLabel(d._kind)) + (where ? ' · ' + esc(where) : '') + '</div>'
      + (String(d.address || '').trim() ? '<div class="rem-line doc-addr">' + esc(d.address) + '</div>' : '')
      + '<div class="doc-links"><a class="rem-link" href="' + href + '">' + esc(tr('doctors.details', 'Contact and details'))
      + '<span class="rem-sr"> ' + esc(d.organization_name) + '</span></a>'
      + (site ? '<a class="rem-link" href="' + site + '" target="_blank" rel="noopener">' + esc(tr('doctors.website', 'Website'))
        + '<span class="rem-sr"> ' + esc(d.organization_name) + ' ' + esc(tr('remedies.new_tab', '(opens in a new tab)')) + '</span></a>' : '')
      + '</div></li>';
  }

  function fillGroup(group, hits, filtering) {
    var list = hits.filter(function (d) { return d._group === group; });
    var btn = $('doc-all-' + group);
    var showAll = filtering || state.open[group] || list.length <= FIRST;
    $('doc-list-' + group).innerHTML = (showAll ? list : list.slice(0, FIRST)).map(row).join('')
      || '<li class="doc-empty">' + esc(tr('doctors.none_here', 'Nothing here for this search.')) + '</li>';
    if (btn) {
      btn.hidden = showAll;
      btn.textContent = tr('doctors.show_all', 'Show all {n}').replace('{n}', list.length);
    }
    var n = $('doc-n-' + group);
    if (n) n.textContent = list.length;
    return list.length;
  }

  function render() {
    if (!state.ready) return;
    var f = readForm();
    writeUrl(f);
    var words = fold(f.q).split(/\s+/).filter(Boolean);
    var filtering = !!(words.length || f.country || f.mistletoe);
    var hits = state.all.filter(function (d) {
      if (f.country && d.country !== f.country) return false;
      if (f.mistletoe && !d._mistletoe) return false;
      return words.every(function (w) { return d._hay.indexOf(w) >= 0; });
    });
    var places = fillGroup('clinic', hits, filtering) + fillGroup('practice', hits, filtering);
    var others = fillGroup('other', hits, true);
    if (filtering && others) $('doc-other').open = true;
    $('doc-status').textContent = !filtering
      ? ''
      : (places + others
        ? tr('doctors.count', '{n} places match').replace('{n}', places + others)
        : tr('doctors.none', 'Nothing matches. Try a shorter word or another country, or look in the national lists below.'));
    $('doc-clear').hidden = !filtering;
  }

  function fillCountries() {
    var sel = $('doc-country'), keep = sel.value || sel.getAttribute('data-want') || '';
    var counts = {};
    state.all.forEach(function (d) { if (d.country && d._group !== 'other') counts[d.country] = (counts[d.country] || 0) + 1; });
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
    sel.innerHTML = '<option value="">' + esc(tr('doctors.all_countries', 'All countries')) + '</option>'
      + names.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + ' (' + counts[c] + ')</option>'; }).join('');
    sel.value = counts[keep] ? keep : '';
  }

  function setMistletoe(on) {
    state.mistletoe = !!on;
    $('doc-mist').setAttribute('aria-pressed', state.mistletoe ? 'true' : 'false');
  }

  function rerender() {
    var nav = document.querySelector('.doc-jump');
    if (nav) nav.setAttribute('aria-label', tr('doctors.jump', 'Jump to'));
    if (state.ready) { fillCountries(); render(); }
  }
  window.rerenderForLang = rerender;

  function start() {
    var p = new URLSearchParams(location.search);
    $('doc-q').value = p.get('q') || '';
    setMistletoe(p.get('mistletoe') === '1');
    $('doc-country').setAttribute('data-want', p.get('country') || '');

    $('doc-form').addEventListener('submit', function (e) { e.preventDefault(); render(); });
    $('doc-q').addEventListener('input', render);
    $('doc-country').addEventListener('change', render);
    $('doc-mist').addEventListener('click', function () { setMistletoe(!state.mistletoe); render(); });
    $('doc-clear').addEventListener('click', function () {
      $('doc-q').value = ''; $('doc-country').value = ''; setMistletoe(false); render(); $('doc-q').focus();
    });
    ['clinic', 'practice'].forEach(function (g) {
      $('doc-all-' + g).addEventListener('click', function () {
        state.open[g] = true; render();
        var rows = $('doc-list-' + g).querySelectorAll('.doc-name');
        if (rows[FIRST]) rows[FIRST].focus(); // keep keyboard and screen reader users where the new rows start
      });
    });

    if (typeof SC_I18N !== 'undefined') SC_I18N.init().then(rerender, rerender);
    var url = SB_URL + '/rest/v1/directory_entries?select=' + COLUMNS
      + '&category=eq.medicine&status=eq.approved&order=country.asc,city.asc,organization_name.asc';
    fetch(url, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY } }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (list) {
      state.all = (Array.isArray(list) ? list : []).filter(function (d) { return d && d.organization_name; })
        .map(function (d) {
          classify(d);
          d._hay = fold([d.organization_name, d.city, d.region, d.country, d.location, d.address, (d.tags || []).join(' ')].join(' '));
          return d;
        })
        .sort(byPlace(homeCountry()));
      state.ready = true;
      $('doc-status').textContent = '';
      rerender();
    }).catch(function (e) {
      if (window.console) console.warn('doctors: could not load the list', e);
      $('doc-status').textContent = tr('doctors.error', 'The list could not be loaded. The national lists below still work.');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
