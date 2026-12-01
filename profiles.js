// ══════════════════════════════════════════
//  Living profiles on the Profiles page (owner, 2026-11-30)
//  Members write their own profile; it shows only after an admin approves it, and any edit goes back for review.
//  Table member_profiles (backend/migrations/RUN_THIS_2026-11-30_member_profiles.sql).
//  The passed members (memorials) stay below, as before.
//  Uses globals: _sb, sbReady, signedIn, esc, escUrl, t, scNotify, openModal, isAdmin, localDate.
// ══════════════════════════════════════════

var MP_COMMUNITY = {
  anthroposophy: ['profiles.c_anthro', 'Anthroposophy'],
  christian_community: ['profiles.c_cc', 'The Christian Community'],
  both: ['profiles.c_both', 'Anthroposophy and The Christian Community']
};
var _mpMine = null;       // the signed-in member's own row, if any
var _mpFormOpen = false;

function _mpUserId() { var u = window._supabaseUser; return (typeof signedIn !== 'undefined' && signedIn && u) ? u.id : null; }
function _mpCommunity(c) { var m = MP_COMMUNITY[c] || MP_COMMUNITY.anthroposophy; return t(m[0], m[1]); }
function _mpHttps(u) { u = String(u || '').trim(); return /^https:\/\//i.test(u) ? u : ''; }

function _mpCard(p) {
  var photo = _mpHttps(p.photo_url);
  var site = String(p.website || '').trim();
  return '<div class="catblock memorial-card living-card" data-name="' + esc(p.full_name) + '">'
    + '<div class="mem-avatar lp-avatar">' + (photo
      ? '<img src="' + escUrl(photo) + '" alt="' + esc(p.full_name) + '" loading="lazy" width="90" height="90" onerror="this.remove()">'
      : '<span aria-hidden="true">' + esc(p.full_name.charAt(0)) + '</span>') + '</div>'
    + '<h3 class="lp-name">' + esc(p.full_name) + '</h3>'
    + (p.role ? '<div class="lp-role">' + esc(p.role) + '</div>' : '')
    + '<div class="lp-meta">' + esc([_mpCommunity(p.community), p.location].filter(Boolean).join(' · ')) + '</div>'
    + '<p class="lp-bio">' + esc(p.bio) + '</p>'
    + (/^https?:\/\//i.test(site) ? '<a class="lp-site" href="' + escUrl(site) + '" target="_blank" rel="noopener nofollow">' + esc(t('profiles.website', 'Website')) + '</a>' : '')
    + '</div>';
}

function _mpStatusLine(p) {
  if (!p) return '';
  var s = p.status === 'approved' ? t('profiles.st_approved', 'Your profile is on this page.')
    : p.status === 'rejected' ? t('profiles.st_rejected', 'Your profile was not approved. You can edit it and send it again.')
    : t('profiles.st_pending', 'Your profile is waiting for review. It will appear here once it is approved.');
  return '<p class="lp-status" role="status">' + esc(s) + '</p>';
}

function _mpField(id, label, value, opts) {
  opts = opts || {};
  var attrs = ' id="' + id + '" name="' + id + '"' + (opts.max ? ' maxlength="' + opts.max + '"' : '') + (opts.required ? ' required' : '')
    + (opts.type ? ' type="' + opts.type + '"' : '') + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '');
  var input = opts.area ? '<textarea' + attrs + ' rows="6">' + esc(value || '') + '</textarea>' : '<input' + attrs + ' value="' + esc(value || '') + '">';
  return '<label class="lp-field" for="' + id + '"><span>' + esc(label) + '</span>' + input + '</label>';
}

function _mpFormHtml(p) {
  p = p || {};
  var comm = Object.keys(MP_COMMUNITY).map(function (k) {
    return '<option value="' + k + '"' + (p.community === k ? ' selected' : '') + '>' + esc(_mpCommunity(k)) + '</option>';
  }).join('');
  return '<form class="lp-form" id="lp-form" onsubmit="saveMyProfile(event)">'
    + _mpField('lp-name', t('profiles.f_name', 'Your full name *'), p.full_name, { max: 120, required: true })
    + _mpField('lp-role', t('profiles.f_role', 'What you do (e.g. class teacher, priest, farmer)'), p.role, { max: 160 })
    + '<label class="lp-field" for="lp-community"><span>' + esc(t('profiles.f_community', 'Your connection')) + '</span><select id="lp-community">' + comm + '</select></label>'
    + _mpField('lp-location', t('profiles.f_location', 'Where you live (town, country)'), p.location, { max: 120 })
    + _mpField('lp-bio', t('profiles.f_bio', 'About you * (20 to 2000 characters)'), p.bio, { max: 2000, required: true, area: true })
    + '<div class="lp-field"><span>' + esc(t('profiles.f_photo_up', 'Your photo (optional, JPG or PNG)')) + '</span>'
    + (_mpHttps(p.photo_url) ? '<img class="lp-photo-now" src="' + escUrl(p.photo_url) + '" alt="" width="64" height="64">' : '')
    + '<input type="file" id="lp-photo-file" accept="image/jpeg,image/png,image/webp" aria-label="' + esc(t('profiles.f_photo_up', 'Your photo (optional, JPG or PNG)')) + '"></div>'
    + _mpField('lp-website', t('profiles.f_website', 'Your website (optional)'), p.website, { max: 300, type: 'url', ph: 'https://' })
    + '<label class="lp-consent"><input type="checkbox" id="lp-consent" required> <span>' + esc(t('profiles.f_consent', 'I am this person, and I agree that this profile is shown publicly on Sophia Commons.')) + '</span></label>'
    + '<div class="lp-actions"><button type="submit" class="lp-btn lp-primary">' + esc(t('profiles.f_send', 'Send for review')) + '</button>'
    + '<button type="button" class="lp-btn" onclick="closeMyProfileForm()">' + esc(t('profiles.cancel', 'Cancel')) + '</button>'
    + (p.id ? '<button type="button" class="lp-btn lp-danger" onclick="deleteMyProfile()">' + esc(t('profiles.remove', 'Remove my profile')) + '</button>' : '')
    + '</div><p class="lp-err" id="lp-err" role="alert"></p></form>';
}

function _mpCtaHtml() {
  if (_mpFormOpen) return _mpFormHtml(_mpMine);
  var label = _mpMine ? t('profiles.edit', 'Edit your profile') : t('profiles.create', 'Create your profile');
  return '<div class="lp-cta">' + _mpStatusLine(_mpMine)
    + '<p>' + esc(t('profiles.cta_text', 'Are you part of anthroposophy or The Christian Community? Add your own profile. We check each one before it appears.')) + '</p>'
    + '<button type="button" class="lp-btn lp-primary" onclick="openMyProfileForm()">' + esc(label) + '</button></div>';
}

async function renderLivingProfiles() {
  var box = document.getElementById('living-profiles');
  if (!box || typeof sbReady !== 'function' || !sbReady()) return;
  var r = await _sb.from('member_profiles').select('id, full_name, role, community, location, bio, photo_url, website')
    .eq('status', 'approved').order('full_name', { ascending: true }).limit(300);
  var list = (r && !r.error && r.data) || [];
  var uid = _mpUserId();
  _mpMine = null;
  if (uid) {
    var m = await _sb.from('member_profiles').select('*').eq('user_id', uid).maybeSingle();
    if (m && !m.error) _mpMine = m.data;
  }
  box.innerHTML = '<h3 class="mem-group-h" id="living-h">' + esc(t('profiles.living_h', 'Living members')) + '</h3>'
    + (list.length ? '<div class="catgrid lp-grid">' + list.map(_mpCard).join('') + '</div>'
      : '<p class="lp-empty">' + esc(t('profiles.none_yet', 'No living profiles yet. Be the first to add yours.')) + '</p>')
    + '<div id="lp-cta-box">' + _mpCtaHtml() + '</div>';
  var cnt = document.getElementById('memorial-count');
  if (cnt) cnt.textContent = t('memorial.showing_count', 'Showing {count} people').replace('{count}', document.querySelectorAll('#sec-memorial .memorial-card').length);
}

function _mpRedrawCta() { var b = document.getElementById('lp-cta-box'); if (b) b.innerHTML = _mpCtaHtml(); }

function openMyProfileForm() {
  if (!_mpUserId()) { if (typeof openModal === 'function') openModal(); return; }
  _mpFormOpen = true; _mpRedrawCta();
  var f = document.getElementById('lp-name'); if (f) f.focus();
}
function closeMyProfileForm() { _mpFormOpen = false; _mpRedrawCta(); }

function _mpVal(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }

async function saveMyProfile(e) {
  if (e) e.preventDefault();
  var uid = _mpUserId(), err = document.getElementById('lp-err');
  var say = function (m) { if (err) err.textContent = m; };
  if (!uid) { openModal(); return; }
  var row = {
    user_id: uid, full_name: _mpVal('lp-name'), role: _mpVal('lp-role') || null, community: _mpVal('lp-community') || 'anthroposophy',
    location: _mpVal('lp-location') || null, bio: _mpVal('lp-bio'), photo_url: (_mpMine && _mpMine.photo_url) || null, website: _mpVal('lp-website') || null,
    status: 'pending'
  };
  if (row.full_name.length < 2) return say(t('profiles.e_name', 'Please enter your full name.'));
  if (row.bio.length < 20) return say(t('profiles.e_bio', 'Please write at least 20 characters about yourself.'));
  if (row.website && !/^https?:\/\//i.test(row.website)) return say(t('profiles.e_site', 'The website must start with http:// or https://'));
  if (!(document.getElementById('lp-consent') || {}).checked) return say(t('profiles.e_consent', 'Please tick the box to agree.'));
  var file = ((document.getElementById('lp-photo-file') || {}).files || [])[0];
  if (file) {
    say(t('profiles.uploading', 'Uploading your photo...'));
    try { row.photo_url = await _mpUploadPhoto(file, uid); }
    catch (ex) { return say(t('profiles.e_photo_up', 'Could not upload the photo. Try a JPG or PNG under 5 MB.') + ' (' + ex.message + ')'); }
    say('');
  }
  var r = _mpMine ? await _sb.from('member_profiles').update(row).eq('id', _mpMine.id)
                  : await _sb.from('member_profiles').insert(row);
  if (r.error) return say(t('profiles.e_save', 'Could not save your profile. Please try again.') + ' (' + r.error.message + ')');
  _mpFormOpen = false;
  scNotify(t('profiles.sent', 'Thank you. Your profile is waiting for review.'));
  renderLivingProfiles();
}

// Shrinks the photo to 800 px (a portrait needs no more) and stores it in the member's own folder of the
// post-images bucket (backend/migrations/RUN_THIS_2026-11-22_post_images.sql: own folder only, jpg/png/webp, 5 MB)
var MP_PHOTO_PX = 800;
function _mpShrink(file) {
  return new Promise(function (resolve, reject) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var s = Math.min(1, MP_PHOTO_PX / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { b ? resolve(b) : reject(new Error('could not read the picture')); }, 'image/jpeg', 0.85);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
    img.src = url;
  });
}
async function _mpUploadPhoto(file, uid) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('JPG, PNG or WebP only');
  var blob = await _mpShrink(file);
  var path = uid + '/profile-' + Date.now() + '.jpg';
  var up = await _sb.storage.from('post-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw new Error(up.error.message);
  return _sb.storage.from('post-images').getPublicUrl(path).data.publicUrl;
}

async function deleteMyProfile() {
  if (!_mpMine || !confirm(t('profiles.confirm_remove', 'Remove your profile from Sophia Commons?'))) return;
  var r = await _sb.from('member_profiles').delete().eq('id', _mpMine.id);
  if (r.error) { scNotify(r.error.message); return; }
  _mpFormOpen = false;
  scNotify(t('profiles.removed', 'Your profile was removed.'));
  renderLivingProfiles();
}

function profilesAuthChanged() {
  var s = document.getElementById('sec-memorial');
  if (s && s.classList.contains('active')) renderLivingProfiles();
}

// ── Admin > Profiles (living) ──
async function loadAdminLivingProfiles() {
  var el = document.getElementById('admin-liveprofiles-list');
  if (!el || !isAdmin() || !sbReady()) return;
  el.innerHTML = '<div class="admin-empty">Loading...</div>';
  var r = await _sb.from('member_profiles').select('*').eq('status', 'pending').order('updated_at', { ascending: true });
  if (r.error) { el.innerHTML = '<div class="admin-empty">Could not load: ' + esc(r.error.message) + '</div>'; return; }
  if (!r.data || !r.data.length) { el.innerHTML = '<div class="admin-empty">No living profiles waiting.</div>'; return; }
  el.innerHTML = r.data.map(function (p) {
    return '<div class="admin-card">' + _mpCard(p)
      + '<div class="adm-post-meta">' + esc(t('profiles.sent_on', 'Sent')) + ' ' + esc(localDate(p.updated_at, { month: 'short', day: 'numeric', year: 'numeric' })) + '</div>'
      + '<div class="admin-actions"><button class="admin-btn-approve" onclick="adminReviewLivingProfile(\'' + esc(p.id) + '\', \'approved\')">Approve</button>'
      + '<button class="admin-btn-reject" onclick="adminReviewLivingProfile(\'' + esc(p.id) + '\', \'rejected\')">Decline</button></div></div>';
  }).join('');
}

async function adminReviewLivingProfile(id, status) {
  if (status === 'rejected' && !confirm('Decline this profile? The member can edit it and send it again.')) return;
  var r = await _sb.from('member_profiles').update({ status: status, reviewed_at: new Date().toISOString() }).eq('id', id);
  if (r.error) { scNotify('Could not update: ' + r.error.message); return; }
  scNotify(status === 'approved' ? 'Approved: the profile is on the Profiles page.' : 'Declined.');
  loadAdminLivingProfiles();
  if (typeof checkAdminPendingCounts === 'function') checkAdminPendingCounts();
}

// Draw when the Profiles page opens (and again when the language changes)
(function () {
  var _show = window.showSec;
  if (typeof _show === 'function') window.showSec = function (id) {
    var r = _show.apply(this, arguments);
    if (id === 'memorial') renderLivingProfiles();
    return r;
  };
  var _rl = window.rerenderForLang;
  if (typeof _rl === 'function') window.rerenderForLang = function () {
    var r = _rl.apply(this, arguments);
    profilesAuthChanged();
    return r;
  };
  window.addEventListener('load', function () { setTimeout(profilesAuthChanged, 800); });
})();
