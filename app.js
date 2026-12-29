var data = null, tab = 'Home', login = null;
try { login = JSON.parse(localStorage.getItem('lpgc_login')); } catch (e) {}
var view = document.getElementById('view'), nav = document.getElementById('nav');

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function toast(t) { var m = document.getElementById('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { m.style.display = 'none'; }, 4000); }
function api(body) {
  if (!API_URL) return Promise.reject(new Error('App is not set up yet: add API_URL in config.js'));
  return fetch(API_URL, {method: 'POST', body: JSON.stringify(body)}).then(function (r) { return r.json(); })
    .then(function (j) { if (j.error) throw new Error(j.error); return j; });
}
function call(action, extra) { return api(Object.assign({action: action}, login, extra)); }
function fail(e) { toast(e.message); }
function $(id) { return document.getElementById(id); }

function showLogin() {
  nav.hidden = true;
  view.innerHTML = '<div class="card"><h2>Member login</h2><form id="f"><label>Mobile number</label><input id="m" inputmode="numeric" required>' +
    '<label>Your club code</label><input id="c" autocapitalize="characters" required><div class="wrap"><button>Log in</button></div></form></div>' +
    '<div class="card"><h2>New to the club?</h2><p class="sub">Registrations open from 1 January 2027.</p><div class="wrap"><button id="reg">Register</button></div></div>';
  $('f').onsubmit = function (e) { e.preventDefault(); login = {mobile: $('m').value, code: $('c').value}; load(); };
  $('reg').onclick = showRegister;
}

var photoData = '';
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
function showRegister() {
  photoData = '';
  var fields = [['name','Full name *','text'],['mobile','Mobile number *','tel'],['dob','Date of birth','date'],['dom','Marriage anniversary','date'],
    ['address','Home address','text'],['occupation','Occupation / business','text'],['occAddress','Business address','text'],['business','Services you offer','text'],
    ['email','Email','email'],['native','Native place','text'],['assoc','Other organisations','text'],['blood','Blood group (seen by admins only)','text'],['emergency','Emergency contact (seen by admins only)','text']];
  view.innerHTML = '<div class="card"><h2>New registration</h2><form id="f">' + fields.map(function (f) {
    return '<label>' + f[1] + '</label><input name="' + f[0] + '" type="' + f[2] + '"' + (f[1].indexOf('*') > 0 ? ' required' : '') + '>';
  }).join('') + '<label>Photo</label><input type="file" id="ph" accept="image/*">' +
    '<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-999px">' +
    '<label><input type="checkbox" id="ok" required>I agree that my details, including phone and address, are shown to club members.</label>' +
    '<div class="wrap"><button id="send">Submit</button><button type="button" class="alt" id="back">Back</button></div></form></div>';
  $('back').onclick = showLogin;
  $('ph').onchange = function () {
    photoData = '';
    if (this.files[0]) shrink(this.files[0], 200, true).then(function (d) { photoData = d; }).catch(fail);
  };
  $('f').onsubmit = function (e) {
    e.preventDefault();
    var form = {}; new FormData(e.target).forEach(function (v, k) { form[k] = v; });
    form.consent = $('ok').checked; form.photo = photoData;
    $('send').disabled = true;
    api({action: 'register', form: form}).then(function () {
      view.innerHTML = '<div class="card"><h2>Request received</h2><p>The club committee will check it and send your login code on WhatsApp.</p></div>';
    }).catch(function (err) { $('send').disabled = false; fail(err); });
  };
}

function load() {
  view.innerHTML = '<div class="card">Loading…</div>';
  call('load').then(function (d) {
    data = d;
    try { localStorage.setItem('lpgc_login', JSON.stringify(login)); } catch (e) {}
    render();
  }).catch(function (e) { fail(e); showLogin(); });
}

function photoUrl(u) {
  if (!u) return '';
  if (u.indexOf('data:image/jpeg;base64,') === 0) return u;
  var m = u.match(/[?&]id=([\w-]+)/) || u.match(/\/d\/([\w-]+)/) || u.match(/^([\w-]{20,})$/);
  return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w800' : '';
}
function avatar(m) {
  var p = photoUrl(m.photo);
  return p ? '<img class="av" loading="lazy" alt="" src="' + esc(p) + '">' : '<div class="av">' + esc(m.name.split(' ').map(function (w) { return w.charAt(0); }).join('').slice(0, 2)) + '</div>';
}
function line(label, v) { return v ? '<div class="sub">' + label + ': ' + esc(v) + '</div>' : ''; }
function contact(m) {
  var d = String(m.mobile).replace(/\D/g, '').slice(-10);
  return d.length === 10 ? '<div class="wrap"><a class="btn alt" href="tel:+91' + d + '">Call</a><a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/91' + d + '">WhatsApp</a></div>' : '';
}
function memberCard(m) {
  return '<div class="card"><div class="row">' + avatar(m) + '<div><b>' + esc(m.name) + '</b><div class="sub">#' + esc(m.no) + (m.occupation ? ' · ' + esc(m.occupation) : '') + '</div></div></div>' +
    line('Services', m.business) + line('Mobile', m.mobile) + line('Email', m.email) + line('Address', m.address) + line('Office', m.occAddress) +
    line('Native place', m.native) + line('Also with', m.assoc) + line('Blood group', m.blood) + line('Emergency', m.emergency) + contact(m) + '</div>';
}
function listTab(title, pool) {
  view.innerHTML = '<input id="q" placeholder="Search name, work, city, service…"><div id="list" style="margin-top:12px"></div>';
  function draw() {
    var q = $('q').value.toLowerCase();
    var found = pool.filter(function (m) { return [m.name, m.occupation, m.address, m.native, m.business, m.blood].join(' ').toLowerCase().indexOf(q) > -1; });
    $('list').innerHTML = '<h2>' + title + ' (' + found.length + ')</h2>' + found.map(memberCard).join('');
  }
  $('q').oninput = draw; draw();
}

function occasions() {
  var md = data.today.slice(5), out = [];
  data.members.forEach(function (m) {
    if (m.birthday === md) out.push([m, 'Happy birthday', '🎂']);
    if (m.anniversary === md) out.push([m, 'Happy anniversary', '💐']);
  });
  return out;
}

var TABS = {
  Home: function () {
    var a = data.attendance;
    view.innerHTML = '<div class="card"><h2>Good morning, ' + esc(data.me.name) + '</h2><button id="in"' + (a.done ? ' disabled' : '') + '>' + (a.done ? 'Attendance marked ✓' : 'Mark today’s attendance') +
      '</button><p class="sub">' + a.mine + ' days this month. ' + a.today.length + ' here today' + (a.today.length ? ': ' + esc(a.today.join(', ')) : '') + '</p></div>' +
      (ONESIGNAL_APP_ID ? '<div class="card"><button id="bell">Turn on notifications</button><p class="sub">On iPhone, first add the app to your Home Screen and open it from there.</p></div>' : '') +
      '<div class="card"><h2>Today’s celebrations</h2>' + (occasions().map(function (o) {
        var d = String(o[0].mobile).replace(/\D/g, '').slice(-10);
        return '<p>' + o[2] + ' ' + esc(o[0].name) + (d.length === 10 ? ' <a target="_blank" rel="noopener" href="https://wa.me/91' + d + '?text=' + encodeURIComponent(o[1] + ', ' + o[0].name + '!') + '">Send wishes</a>' : '') + '</p>';
      }).join('') || '<p class="sub">None today.</p>') + '</div>';
    if ($('bell')) $('bell').onclick = function () {
      if (!window.OneSignalReady) return toast('Notifications are still loading, or not supported here');
      window.OneSignalReady.Notifications.requestPermission().then(function () {
        toast(window.OneSignalReady.Notifications.permission ? 'Notifications are on' : 'Notifications were not allowed');
      });
    };
    $('in').onclick = function () { this.disabled = true; call('checkin').then(load).catch(fail); };
  },
  Members: function () { listTab('Members', data.members); },
  Business: function () { listTab('Business and services', data.members.filter(function (m) { return m.business || m.occupation; })); },
  Notices: function () {
    view.innerHTML = '<h2>Notices and events</h2>' + (data.notices.map(function (n) {
      return '<div class="card"><b>' + esc(n.title) + '</b>' + line('Event date', n.eventDate) + '<p style="margin-top:8px;white-space:pre-wrap">' + esc(n.message) + '</p><div class="sub">Posted ' + esc(n.posted) + '</div></div>';
    }).join('') || '<div class="card">No notices yet.</div>');
  },
  Gallery: function () {
    view.innerHTML = '<h2>Gallery</h2>' + (data.gallery.map(function (g) {
      return '<div class="card gal"><img loading="lazy" alt="" src="' + esc(photoUrl(g.link)) + '"><b>' + esc(g.title) + '</b></div>';
    }).join('') || '<div class="card">No photos yet.</div>');
  },
  'My ID': function () {
    view.innerHTML = '<canvas id="id" width="900" height="560"></canvas><label>Change my photo</label><input type="file" id="mine" accept="image/*"><div class="wrap"><button id="share">Share or save</button><button class="alt" id="out">Log out</button></div>';
    var c = $('id'), x = c.getContext('2d'), me = data.me;
    function draw(img) {
      x.fillStyle = '#FDF6ED'; x.fillRect(0, 0, 900, 560);
      x.fillStyle = '#1A2744'; x.fillRect(0, 0, 900, 150);
      x.fillStyle = '#E8601C'; x.fillRect(0, 150, 900, 14);
      x.fillStyle = '#fff'; x.font = 'bold 40px Georgia'; x.fillText('Lokvihar Park Goodmorning Club', 40, 75);
      x.fillStyle = '#C9922A'; x.font = '26px sans-serif'; x.fillText('MEMBER CARD · PITAMPURA, DELHI', 40, 120);
      if (img) x.drawImage(img, 40, 220, 240, 240); else { x.fillStyle = '#1A2744'; x.fillRect(40, 220, 240, 240); x.fillStyle = '#fff'; x.font = 'bold 90px Georgia'; x.textAlign = 'center'; x.fillText(me.name.split(' ').map(function (w) { return w.charAt(0); }).join('').slice(0, 2), 160, 370); x.textAlign = 'left'; }
      x.fillStyle = '#1A2744'; x.font = 'bold 44px Georgia'; x.fillText(me.name, 320, 280, 540);
      x.font = '30px sans-serif'; x.fillText(me.occupation || '', 320, 335, 540);
      x.fillStyle = '#E8601C'; x.font = 'bold 56px sans-serif'; x.fillText('#' + String(me.no).padStart(3, '0'), 320, 440);
    }
    draw();
    // Drive photos cannot be copied onto a canvas, so only uploaded photos appear on the card
    if (me.photo.indexOf('data:image/jpeg;base64,') === 0) { var img = new Image(); img.onload = function () { draw(img); }; img.src = me.photo; }
    $('mine').onchange = function () {
      if (!this.files[0]) return;
      shrink(this.files[0], 200, true).then(function (d) { return call('myphoto', {photo: d}); }).then(function () { toast('Photo updated'); load(); }).catch(fail);
    };
    $('share').onclick = function () {
      c.toBlob(function (b) {
        var f = new File([b], 'lpgc-member-card.png', {type: 'image/png'});
        if (navigator.canShare && navigator.canShare({files: [f]})) navigator.share({files: [f]}).catch(function () {});
        else { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); }
      });
    };
    $('out').onclick = function () { try { localStorage.removeItem('lpgc_login'); } catch (e) {} login = data = null; showLogin(); };
  },
  Admin: function () {
    view.innerHTML = '<h2>New requests (' + data.pending.length + ')</h2><div id="done"></div>' + data.pending.map(function (m) {
      return memberCard(Object.assign({}, m, {no: 'new'})) + '<div class="wrap" style="margin:-4px 0 16px"><button data-a="approve" data-r="' + m.row + '">Approve ' + esc(m.name) + '</button><button class="alt" data-a="reject" data-r="' + m.row + '">Reject</button></div>';
    }).join('') +
    '<div class="card"><h2>Post a notice</h2><form id="n"><label>Title</label><input id="nt" required><label>Message</label><textarea id="nm" rows="3" required></textarea><label>Event date (optional)</label><input id="nd" type="date"><div class="wrap"><button>Post</button></div></form></div>' +
    '<div class="card"><h2>Add a gallery photo</h2><form id="g"><label>Caption</label><input id="gt" required><label>Photo</label><input id="gl" type="file" accept="image/*" required><div class="wrap"><button>Add</button></div></form></div>';
    view.querySelectorAll('[data-a]').forEach(function (btn) {
      btn.onclick = function () {
        var action = btn.dataset.a;
        if (action === 'reject' && !confirm('Reject this request?')) return;
        btn.disabled = true;
        call(action, {no: btn.dataset.r}).then(function (r) {
          return call('load').then(function (d) {
            data = d; render();
            var p = r.approved;
            if (p) $('done').innerHTML = '<div class="card">Approved ' + esc(p.name) + '. <a class="btn" target="_blank" rel="noopener" href="https://wa.me/91' + p.mobile + '?text=' +
              encodeURIComponent('Welcome to Lokvihar Park Goodmorning Club, ' + p.name + '! Member no. ' + p.no + '. Log in at ' + location.href.split('#')[0] + ' with your mobile number and code ' + p.code) + '">Send code on WhatsApp</a></div>';
          });
        }).catch(function (e) { btn.disabled = false; fail(e); });
      };
    });
    $('n').onsubmit = function (e) { e.preventDefault(); call('notice', {title: $('nt').value, message: $('nm').value, eventDate: $('nd').value}).then(function (r) { toast(r.pushed ? 'Posted and notification sent' : 'Posted (no notification sent)'); load(); }).catch(fail); };
    $('g').onsubmit = function (e) {
      e.preventDefault();
      var btn = e.target.querySelector('button'), title = $('gt').value;
      btn.disabled = true; toast('Uploading…');
      shrink($('gl').files[0], 1200, false).then(function (d) { return call('photo', {title: title, photo: d}); })
        .then(function () { toast('Added'); load(); }).catch(function (err) { btn.disabled = false; fail(err); });
    };
  }
};

function render() {
  nav.hidden = false;
  nav.innerHTML = Object.keys(TABS).filter(function (t) { return t !== 'Admin' || data.admin; }).map(function (t) {
    return '<button class="' + (t === tab ? 'on' : '') + '">' + t + (t === 'Admin' && data.pending.length ? ' (' + data.pending.length + ')' : '') + '</button>';
  }).join('');
  Array.prototype.forEach.call(nav.children, function (b) { b.onclick = function () { tab = b.textContent.replace(/ \(\d+\)$/, ''); render(); }; });
  TABS[tab]();
}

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
if (login) load(); else showLogin();
