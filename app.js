var view = document.getElementById('view'), nav = document.getElementById('nav');
var data = null, login = read('lpgc_login'), tab = 'Home';
var seq = 0, busy = 0, loadedAt = 0, loading = false;
var query = '', onlyBusiness = false, shown = 30, codeQuery = '', photoData = '';

function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function write(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function $(id) { return document.getElementById(id); }
function each(sel, fn) { Array.prototype.forEach.call(view.querySelectorAll(sel), fn); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function toast(t) { var m = $('msg'); m.textContent = t; m.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { m.hidden = true; }, 4000); }
function phone(x) { var d = String(x || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : ''; }
function api(body) {
  if (!API_URL) return Promise.reject(new Error('App is not set up yet: add API_URL in config.js'));
  return fetch(API_URL, {method: 'POST', body: JSON.stringify(body)}).then(function (r) { return r.json(); })
    .then(function (j) { if (j.error) throw new Error(j.error); return j; });
}
function call(action, extra) { return api(Object.assign({action: action}, login, extra)); }

/* ---------- keeping data fresh ---------- */
// Saved on this phone so the app opens at once. Codes and health details are never saved.
function save() {
  if (!data) return;
  var copy = JSON.parse(JSON.stringify(data));
  delete copy.pending;
  copy.members.concat([copy.me]).forEach(function (m) { delete m.code; delete m.sent; delete m.blood; delete m.emergency; });
  copy.admin = false;
  write('lpgc_data', copy);
}
function refresh() {
  if (!login || loading || busy) return Promise.resolve();
  var mine = seq;
  loading = true; $('sync').className = 'on';
  return call('load').then(function (d) {
    if (mine !== seq || !login) return;
    loadedAt = Date.now();
    if (d.waiting) return showWaiting(d.name);
    var first = !data || nav.hidden;
    var changed = JSON.stringify(d) !== JSON.stringify(data);
    data = d; save();
    // Do not redraw while someone is typing or has a half filled form
    if (first || (changed && !typing())) render();
  }).catch(function (e) {
    if (/Wrong mobile|not approved/.test(e.message)) { logout(); toast(e.message); }
    else if (!data) { showLogin(); toast(e.message); }
    else toast('No connection. Showing saved information.');
  }).then(function () { loading = false; $('sync').className = ''; });
}
function typing() {
  var a = document.activeElement;
  if (a && /INPUT|TEXTAREA/.test(a.tagName)) return true;
  return Array.prototype.some.call(view.querySelectorAll('form input, form textarea'), function (i) { return i.value; });
}
// Show the result at once, then confirm with the server
function change(action, extra, apply, done) {
  seq++; busy++; $('sync').className = 'on';
  if (apply) { apply(); save(); render(); }
  return call(action, extra).then(function (r) { busy--; if (done) done(r); })
    .catch(function (e) { busy--; toast(e.message); })
    .then(function () { seq++; loading = false; $('sync').className = ''; return refresh(); });
}
setInterval(function () { if (!document.hidden && data) refresh(); }, 30000);
setInterval(function () { if (!document.hidden && login && !data && $('waiting')) refresh(); }, 15000);
document.addEventListener('visibilitychange', function () { if (!document.hidden && login) refresh(); });

/* ---------- photos ---------- */
function photoUrl(u, size) {
  if (!u) return '';
  if (u.indexOf('data:image/jpeg;base64,') === 0) return u;
  var m = u.match(/[?&]id=([\w-]+)/) || u.match(/\/d\/([\w-]+)/) || u.match(/^([\w-]{20,})$/);
  return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w' + size : '';
}
function initials(name) { return String(name).split(' ').map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase(); }
function avatar(m) {
  var p = photoUrl(m.photo, 120);
  return p ? '<img class="av" loading="lazy" decoding="async" alt="" src="' + esc(p) + '">' : '<span class="av">' + esc(initials(m.name)) + '</span>';
}
// Resizes a chosen photo on the phone. square: crop to a square of side max
function shrink(file, max, square) {
  return new Promise(function (ok, no) {
    var img = new Image();
    img.onload = function () {
      var w = img.width, h = img.height, side = Math.min(w, h), c = document.createElement('canvas');
      var sw = square ? side : w, sh = square ? side : h, k = square ? max / side : Math.min(1, max / Math.max(w, h));
      c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      c.getContext('2d').drawImage(img, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', square ? 0.75 : 0.8));
    };
    img.onerror = function () { no(new Error('Could not read that photo. Try a JPG.')); };
    img.src = URL.createObjectURL(file);
  });
}

/* ---------- logged out ---------- */
function logout() {
  write('lpgc_login', null); write('lpgc_data', null);
  login = data = null; seq++; tab = 'Home'; showLogin();
}
function showLogin() {
  nav.hidden = true;
  view.innerHTML = '<div class="panel"><h2>Member login</h2><form id="f"><label for="m">Mobile number</label><input id="m" inputmode="numeric" required>' +
    '<label for="c">Your club code</label><input id="c" autocapitalize="characters" required><div class="wrap"><button class="big">Log in</button></div></form></div>' +
    '<div class="panel"><h2>New to the club?</h2><button class="big alt" id="reg">Register</button></div>';
  $('f').onsubmit = function (e) {
    e.preventDefault();
    login = {mobile: $('m').value, code: $('c').value.trim().toUpperCase()};
    var b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Checking…';
    call('load').then(function (d) {
      write('lpgc_login', login);
      if (d.waiting) return showWaiting(d.name);
      data = d; loadedAt = Date.now(); save(); render();
    }).catch(function (err) { login = null; b.disabled = false; b.textContent = 'Log in'; toast(err.message); });
  };
  $('reg').onclick = showRegister;
}
function newCode() {
  var a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (n) { return a.charAt(n % a.length); }).join('');
}
function showRegister() {
  photoData = '';
  var fields = [['name','Full name','text',1],['mobile','Mobile number','tel',1],['dob','Date of birth','date'],['dom','Marriage anniversary','date'],
    ['address','Home address','text'],['occupation','Occupation or business','text'],['occAddress','Business address','text'],['business','Services you offer','text'],
    ['email','Email','email'],['native','Native place','text'],['assoc','Other organisations','text'],['blood','Blood group (only admins see this)','text'],['emergency','Emergency contact (only admins see this)','text']];
  view.innerHTML = '<div class="panel"><h2>Join the club</h2><form id="f">' + fields.map(function (f) {
    return '<label for="r-' + f[0] + '">' + f[1] + (f[3] ? '' : ' (optional)') + '</label><input id="r-' + f[0] + '" name="' + f[0] + '" type="' + f[2] + '"' + (f[3] ? ' required' : '') + '>';
  }).join('') + '<label for="ph">Your photo (optional)</label><input type="file" id="ph" accept="image/*">' +
    '<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-999px">' +
    '<label><input type="checkbox" id="ok" required>I agree that my details, including phone and address, are shown to club members.</label>' +
    '<div class="wrap"><button id="send" class="big">Send request</button><button type="button" class="alt big" id="back">Back</button></div></form></div>';
  window.scrollTo(0, 0);
  $('back').onclick = showLogin;
  $('ph').onchange = function () {
    photoData = '';
    if (this.files[0]) shrink(this.files[0], 200, true).then(function (d) { photoData = d; }).catch(function (e) { toast(e.message); });
  };
  $('f').onsubmit = function (e) {
    e.preventDefault();
    var form = {}; new FormData(e.target).forEach(function (v, k) { form[k] = v; });
    form.consent = $('ok').checked; form.photo = photoData; form.code = newCode();
    $('send').disabled = true; $('send').textContent = 'Sending…';
    api({action: 'register', form: form}).then(function () {
      login = {mobile: form.mobile, code: form.code}; write('lpgc_login', login);
      showWaiting(form.name);
    }).catch(function (err) { $('send').disabled = false; $('send').textContent = 'Send request'; toast(err.message); });
  };
}
function showWaiting(name) {
  nav.hidden = true; data = null;
  view.innerHTML = '<div class="panel" id="waiting"><h2>Waiting for approval</h2><p>Thank you, ' + esc(name) + '. When the committee approves you, this app opens by itself.</p>' +
    '<p class="sub" style="margin-top:14px">To log in on another phone, or from the Home Screen icon on an iPhone, you will need this code. Take a screenshot.</p><p class="code">' + esc(login.code) + '</p>' +
    '<div class="wrap"><button id="again">Check now</button><button class="alt" id="out">Use another number</button></div></div>';
  $('again').onclick = function () { refresh().then(function () { if ($('waiting')) toast('Not approved yet'); }); };
  $('out').onclick = function () { if (confirm('Leave this screen? Keep your code if you want to log in later.')) logout(); };
}

/* ---------- logged in ---------- */
var ICONS = {
  Home: '<path d="M3 11l9-7 9 7M5 10v10h14V10"/>',
  Members: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 5a3.500 3.500 0 010 6M18 14c2.500.8 3.500 3 3.500 6"/>',
  News: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4"/>',
  Photos: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 17l5-5 4 4 3-3 6 6"/><circle cx="15.500" cy="9" r="1.500"/>',
  Me: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.500" cy="11" r="2"/><path d="M5.500 16c.5-2 5.500-2 6 0M14 10h4M14 14h4"/>'
};
function render() {
  if (!data) return;
  nav.hidden = false;
  nav.innerHTML = Object.keys(ICONS).map(function (t) {
    return '<button class="' + (t === tab || (tab === 'Admin' && t === 'Home') ? 'on' : '') + '" data-t="' + t + '"><svg viewBox="0 0 24 24">' + ICONS[t] + '</svg>' + t + '</button>';
  }).join('');
  Array.prototype.forEach.call(nav.children, function (b) { b.onclick = function () { go(b.dataset.t); }; });
  var y = window.scrollY;
  TABS[tab]();
  window.scrollTo(0, y);
}
function go(t) {
  tab = t; view.innerHTML = ''; render(); window.scrollTo(0, 0);
  if (Date.now() - loadedAt > 10000) refresh();
}
function details(m) {
  var d = phone(m.mobile);
  return [['Work', m.occupation], ['Services', m.business], ['Mobile', m.mobile], ['Email', m.email], ['Address', m.address], ['Office', m.occAddress],
    ['Native place', m.native], ['Also with', m.assoc], ['Blood group', m.blood], ['Emergency', m.emergency]]
    .map(function (x) { return x[1] ? '<div class="sub">' + x[0] + ': ' + esc(x[1]) + '</div>' : ''; }).join('') +
    (d ? '<div class="wrap"><a class="btn" href="tel:+91' + d + '">Call</a><a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/91' + d + '">WhatsApp</a></div>' : '');
}
function drawMembers() {
  var q = query.toLowerCase();
  var found = data.members.filter(function (m) {
    if (onlyBusiness && !(m.business || m.occupation)) return false;
    return !q || [m.name, m.occupation, m.address, m.native, m.business, m.blood, m.mobile].join(' ').toLowerCase().indexOf(q) > -1;
  });
  $('list').innerHTML = '<p class="sub">' + found.length + (found.length === 1 ? ' member' : ' members') + '</p><div class="list">' + found.slice(0, shown).map(function (m, i) {
    return '<div class="item"><button class="who" data-i="' + i + '">' + avatar(m) + '<span><b>' + esc(m.name) + '</b><br><span class="sub">' + esc(m.business || m.occupation || 'Member ' + m.no) + '</span></span></button><div hidden></div></div>';
  }).join('') + '</div>' + (found.length > shown ? '<div class="wrap"><button class="big alt" id="more">Show more</button></div>' : '');
  each('#list [data-i]', function (b) {
    b.onclick = function () { var box = b.nextSibling; box.innerHTML = details(found[b.dataset.i]); box.hidden = !box.hidden; };
  });
  if ($('more')) $('more').onclick = function () { shown += 30; drawMembers(); };
}
function welcomeLink(name, mobile, code) {
  var text = 'Namaste ' + name + '! The Lokvihar club app is ready: ' + location.href.split('#')[0] + ' Log in with your mobile number and code ' + code + '. Please keep this code to yourself.';
  return 'https://wa.me/91' + mobile + '?text=' + encodeURIComponent(text);
}
function drawCodes() {
  var q = codeQuery.toLowerCase();
  var list = data.members.filter(function (m) { return m.code && (!q || (m.name + ' ' + m.mobile).toLowerCase().indexOf(q) > -1); })
    .sort(function (a, b) { return (a.sent ? 1 : 0) - (b.sent ? 1 : 0) || a.no - b.no; });
  var left = data.members.filter(function (m) { return !m.sent; }).length;
  $('codes').innerHTML = '<p class="sub">' + left + ' not sent yet</p><div class="list">' + list.slice(0, 15).map(function (m) {
    var d = phone(m.mobile);
    return '<div class="item"><b>' + esc(m.name) + '</b> <span class="sub">' + (m.sent ? 'sent ✓' : '') + '</span><div class="wrap">' +
      (d ? '<a class="btn' + (m.sent ? ' alt' : '') + '" target="_blank" rel="noopener" data-no="' + esc(m.no) + '" href="' + esc(welcomeLink(m.name, d, m.code)) + '">' + (m.sent ? 'Send again' : 'Send code') + '</a>'
        : '<span class="sub">No valid mobile number: ' + esc(m.mobile) + '</span>') + '</div></div>';
  }).join('') + '</div>';
  each('[data-no]', function (a) {
    a.onclick = function () {
      // Let WhatsApp open first, then mark it
      setTimeout(function () {
        change('sent', {no: a.dataset.no}, function () { data.members.forEach(function (m) { if (String(m.no) === a.dataset.no) m.sent = true; }); });
      }, 100);
    };
  });
}

var TABS = {
  Home: function () {
    var a = data.attendance, md = data.today.slice(5), party = [];
    data.members.forEach(function (m) {
      if (m.birthday === md) party.push([m, 'Happy birthday']);
      if (m.anniversary === md) party.push([m, 'Happy anniversary']);
    });
    var h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    var news = data.notices[0];
    view.innerHTML = '<div class="dawn"><h2>' + hello + ', ' + esc(data.me.name.split(' ')[0]) + '</h2><p>' + a.today.length + (a.today.length === 1 ? ' member' : ' members') + ' in the park today</p><div class="orb"><b>' + a.mine + '</b><span>your days this month</span></div></div>' +
      '<button class="big" id="in"' + (a.done ? ' disabled' : '') + '>' + (a.done ? 'You are marked present ✓' : 'I am here today') + '</button>' +
      (a.today.length ? '<p class="sub" style="margin-top:8px">' + esc(a.today.join(', ')) + '</p>' : '') +
      (data.admin ? '<div class="wrap"><button class="big alt" id="adm">Admin' + (data.pending.length ? ' (' + data.pending.length + ' waiting)' : '') + '</button></div>' : '') +
      (party.length ? '<h3>Celebrating today</h3><div class="list">' + party.map(function (p) {
        var d = phone(p[0].mobile);
        return '<div class="item"><div class="who">' + avatar(p[0]) + '<span><b>' + esc(p[0].name) + '</b><br><span class="sub">' + p[1] + '</span></span>' +
          (d ? '<a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/91' + d + '?text=' + encodeURIComponent(p[1] + ', ' + p[0].name + '!') + '">Wish</a>' : '') + '</div></div>';
      }).join('') + '</div>' : '') +
      (news ? '<h3>Latest notice</h3><div class="panel"><b>' + esc(news.title) + '</b><p>' + esc(news.message) + '</p></div>' : '') +
      (ONESIGNAL_APP_ID ? '<div class="wrap"><button class="big alt" id="bell">Turn on notifications</button></div>' : '');
    $('in').onclick = function () {
      change('checkin', {}, function () { a.done = true; a.mine++; a.today.push(data.me.name); });
    };
    if ($('adm')) $('adm').onclick = function () { go('Admin'); };
    if ($('bell')) $('bell').onclick = function () {
      if (!window.OneSignalReady) return toast('Notifications are still loading, or not supported here');
      window.OneSignalReady.Notifications.requestPermission().then(function () {
        toast(window.OneSignalReady.Notifications.permission ? 'Notifications are on' : 'Notifications were not allowed');
      });
    };
  },
  Members: function () {
    if (!$('q')) {
      view.innerHTML = '<input id="q" type="search" aria-label="Search members" placeholder="Search name, work or area" value="' + esc(query) + '"><div class="chips"><button id="all">Everyone</button><button id="biz">Businesses</button></div><div id="list"></div>';
      $('q').oninput = function () { query = this.value; shown = 30; drawMembers(); };
      $('all').onclick = function () { onlyBusiness = false; TABS.Members(); };
      $('biz').onclick = function () { onlyBusiness = true; TABS.Members(); };
    }
    $('all').className = onlyBusiness ? 'alt' : ''; $('biz').className = onlyBusiness ? '' : 'alt';
    drawMembers();
  },
  News: function () {
    view.innerHTML = '<h2>Notices and events</h2>' + (data.notices.map(function (n) {
      return '<div class="panel"><b>' + esc(n.title) + '</b>' + (n.eventDate ? '<div class="sub">Event date: ' + esc(n.eventDate) + '</div>' : '') + '<p style="white-space:pre-wrap">' + esc(n.message) + '</p><div class="sub">Posted ' + esc(n.posted) + '</div></div>';
    }).join('') || '<div class="panel">No notices yet. New ones appear here.</div>');
  },
  Photos: function () {
    view.innerHTML = '<h2>Club photos</h2>' + (data.gallery.length ? '<div class="grid">' + data.gallery.map(function (g, i) {
      return '<button data-g="' + i + '"><img loading="lazy" decoding="async" alt="' + esc(g.title) + '" src="' + esc(photoUrl(g.link, 400)) + '"><span>' + esc(g.title) + '</span></button>';
    }).join('') + '</div>' : '<div class="panel">No photos yet.</div>');
    each('[data-g]', function (b) {
      b.onclick = function () {
        var z = $('zoom');
        z.innerHTML = '<img alt="" src="' + esc(photoUrl(data.gallery[b.dataset.g].link, 1200)) + '">';
        z.hidden = false; z.onclick = function () { z.hidden = true; };
      };
    });
  },
  Me: function () {
    var me = data.me;
    view.innerHTML = '<canvas id="id" width="900" height="560"></canvas><div class="wrap"><button class="big" id="share">Share or save my card</button></div>' +
      '<div class="panel" style="margin-top:12px"><label for="mine">Change my photo</label><input type="file" id="mine" accept="image/*"><p class="sub" style="margin-top:12px">Your login code</p><p class="code">' + esc(login.code) + '</p></div>' +
      '<button class="big alt" id="out">Log out</button>';
    var c = $('id'), x = c.getContext('2d');
    function draw(img) {
      x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 560);
      x.fillStyle = '#14513A'; x.fillRect(0, 0, 900, 160);
      x.fillStyle = '#F2A71B'; x.beginPath(); x.arc(800, 160, 90, Math.PI, 0); x.fill(); x.fillRect(0, 160, 900, 10);
      x.fillStyle = '#fff'; x.font = '800 40px Mukta, sans-serif'; x.fillText('Lokvihar Park Goodmorning Club', 40, 78, 700);
      x.font = '28px Mukta, sans-serif'; x.fillText('Member card, Pitampura, Delhi', 40, 125);
      if (img) x.drawImage(img, 40, 220, 240, 240);
      else { x.fillStyle = '#14513A'; x.fillRect(40, 220, 240, 240); x.fillStyle = '#fff'; x.font = '800 90px Mukta, sans-serif'; x.textAlign = 'center'; x.fillText(initials(me.name), 160, 372); x.textAlign = 'left'; }
      x.fillStyle = '#17211D'; x.font = '800 48px Mukta, sans-serif'; x.fillText(me.name, 320, 280, 540);
      x.font = '32px Mukta, sans-serif'; x.fillText(me.occupation || '', 320, 335, 540);
      x.fillStyle = '#14513A'; x.font = '800 60px Mukta, sans-serif'; x.fillText('#' + String(me.no).padStart(3, '0'), 320, 450);
    }
    draw();
    // Drive photos cannot be copied onto a canvas, so only uploaded photos appear on the card
    if (me.photo.indexOf('data:image/jpeg;base64,') === 0) { var img = new Image(); img.onload = function () { draw(img); }; img.src = me.photo; }
    $('share').onclick = function () {
      c.toBlob(function (b) {
        var f = new File([b], 'lpgc-member-card.png', {type: 'image/png'});
        if (navigator.canShare && navigator.canShare({files: [f]})) navigator.share({files: [f]}).catch(function () {});
        else { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); }
      });
    };
    $('mine').onchange = function () {
      if (!this.files[0]) return;
      shrink(this.files[0], 200, true).then(function (d) {
        this.value = '';
        change('myphoto', {photo: d}, function () { me.photo = d; data.members.forEach(function (m) { if (m.no === me.no) m.photo = d; }); }, function () { toast('Photo saved'); });
      }.bind(this)).catch(function (e) { toast(e.message); });
    };
    $('out').onclick = logout;
  },
  Admin: function () {
    if (!data.admin) return go('Home');
    if (!$('n')) {
      view.innerHTML = '<div id="requests"></div>' +
        '<h3>Send login codes</h3><input id="cq" type="search" aria-label="Search for a member" placeholder="Search name or number"><div id="codes"></div>' +
        '<h3>Post a notice</h3><div class="panel"><form id="n"><label for="nt">Title</label><input id="nt" required><label for="nm">Message</label><textarea id="nm" rows="3" required></textarea><label for="nd">Event date (optional)</label><input id="nd" type="date"><div class="wrap"><button class="big">Post notice</button></div></form></div>' +
        '<h3>Add a club photo</h3><div class="panel"><form id="g"><label for="gt">Caption</label><input id="gt" required><label for="gl">Photo</label><input id="gl" type="file" accept="image/*" required><div class="wrap"><button class="big">Add photo</button></div></form></div>';
      $('cq').value = codeQuery;
      $('cq').oninput = function () { codeQuery = this.value; drawCodes(); };
      $('n').onsubmit = function (e) {
        e.preventDefault();
        var n = {title: $('nt').value, message: $('nm').value, eventDate: $('nd').value};
        e.target.reset(); document.activeElement.blur(); toast('Posting…');
        change('notice', n, function () { data.notices.unshift(Object.assign({posted: data.today}, n)); }, function (r) { toast(r.pushed ? 'Posted and notification sent' : 'Notice posted'); });
      };
      $('g').onsubmit = function (e) {
        e.preventDefault();
        var title = $('gt').value, file = $('gl').files[0];
        shrink(file, 1200, false).then(function (d) {
          e.target.reset(); document.activeElement.blur(); toast('Uploading photo…');
          change('photo', {title: title, photo: d}, function () { data.gallery.unshift({title: title, link: d}); }, function () { toast('Photo added'); });
        }).catch(function (err) { toast(err.message); });
      };
    }
    $('requests').innerHTML = '<h2>New requests (' + data.pending.length + ')</h2>' + (data.pending.map(function (m) {
      return '<div class="panel"><div class="who">' + avatar(m) + '<span><b>' + esc(m.name) + '</b></span></div>' + details(m) +
        '<p class="sub">Approve only if you know this person owns this number.</p><div class="wrap"><button data-a="approve" data-r="' + m.row + '">Approve</button><button class="alt" data-a="reject" data-r="' + m.row + '">Reject</button></div></div>';
    }).join('') || '<p class="sub">Nobody is waiting.</p>');
    each('[data-a]', function (btn) {
      btn.onclick = function () {
        var action = btn.dataset.a, row = btn.dataset.r;
        if (action === 'reject' && !confirm('Reject this request?')) return;
        change(action, {no: row}, function () { data.pending = data.pending.filter(function (m) { return String(m.row) !== row; }); }, function (r) {
          if (r.approved) toast(r.approved.auto ? r.approved.name + ' approved. Their app opens by itself.' : r.approved.name + ' approved. Send their code below.');
        });
      };
    });
    drawCodes();
  }
};

/* ---------- start ---------- */
var base = location.pathname.replace(/[^\/]*$/, '');
if (ONESIGNAL_APP_ID) {
  window.OneSignalDeferred = [function (OneSignal) {
    return OneSignal.init({appId: ONESIGNAL_APP_ID, serviceWorkerPath: base.slice(1) + 'sw.js', serviceWorkerParam: {scope: base}})
      .then(function () { window.OneSignalReady = OneSignal; });
  }];
  var sdk = document.createElement('script');
  sdk.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
  document.head.appendChild(sdk);
} else if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});

if (!login) showLogin();
else {
  data = read('lpgc_data');
  if (data) render(); else view.innerHTML = '<div class="panel">Opening…</div>';
  refresh();
}
