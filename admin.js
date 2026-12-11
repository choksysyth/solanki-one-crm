// admin.js — office-only screen for updating live availability/pricing.
// Auth: Supabase email/password sign-in. Writes only succeed for an authenticated user
// because of the RLS policies in sql/schema.sql — this page has no special privilege of
// its own, it just happens to be the only page that asks for a login.

(function () {
  'use strict';

  var sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

  var gateEl = document.getElementById('gate');
  var appEl = document.getElementById('app');
  var loginForm = document.getElementById('loginForm');
  var loginEmail = document.getElementById('loginEmail');
  var loginPassword = document.getElementById('loginPassword');
  var loginBtn = document.getElementById('loginBtn');
  var loginError = document.getElementById('loginError');
  var whoEmail = document.getElementById('whoEmail');
  var signOutBtn = document.getElementById('signOutBtn');
  var unitsBody = document.getElementById('unitsBody');
  var searchBox = document.getElementById('searchBox');

  var allUnits = [];
  var appStarted = false;

  loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    loginError.style.display = 'none';
    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in…';
    var { data, error } = await sb.auth.signInWithPassword({
      email: loginEmail.value.trim(),
      password: loginPassword.value,
    });
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign in';
    if (error) {
      loginError.textContent = error.message;
      loginError.style.display = 'block';
      return;
    }
    showApp(data.user);
  });

  signOutBtn.addEventListener('click', async function () {
    await sb.auth.signOut();
    location.reload();
  });

  function showApp(user) {
    gateEl.style.display = 'none';
    appEl.style.display = 'block';
    whoEmail.textContent = user.email;
    if (!appStarted) {
      appStarted = true;
      loadUnits();
    }
  }

  // If already signed in (session persisted by supabase-js), skip the login form.
  sb.auth.getSession().then(function (res) {
    var session = res.data.session;
    if (session && session.user) showApp(session.user);
  });

  function fmtAED(n) { return Number(n).toLocaleString('en-US'); }

  async function loadUnits() {
    var { data, error } = await sb.from('units').select('*').order('unit_no', { ascending: true });
    if (error) {
      unitsBody.innerHTML = '<tr><td colspan="9" style="padding:20px;color:#B3261E;">Could not load units: ' + error.message + '</td></tr>';
      return;
    }
    allUnits = data || [];
    renderTable(allUnits);
  }

  function renderTable(units) {
    unitsBody.innerHTML = units.map(function (u) {
      return '<tr data-unit="' + u.unit_no + '">' +
        '<td>' + u.unit_no + '</td>' +
        '<td>' + u.floor + '</td>' +
        '<td>' + (u.type || '') + '</td>' +
        '<td>' + fmtAED(u.area_sqft) + '</td>' +
        '<td><input type="number" class="parking-input" value="' + (u.parking != null ? u.parking : 0) + '" step="1" min="0"></td>' +
        '<td><input type="number" class="price-input" value="' + u.price + '" step="1"></td>' +
        '<td><select class="status-select">' +
          ['Available', 'Reserved', 'Sold'].map(function (s) {
            return '<option value="' + s + '"' + (s === u.status ? ' selected' : '') + '>' + s + '</option>';
          }).join('') +
        '</select></td>' +
        '<td><button class="btn-save">Save</button></td>' +
        '<td><span class="row-status"></span></td>' +
        '</tr>';
    }).join('');

    if (units.length === 0) {
      unitsBody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#6B7280;padding:28px;">No units match your search.</td></tr>';
    }

    Array.prototype.forEach.call(unitsBody.querySelectorAll('tr[data-unit]'), function (tr) {
      var unitNo = Number(tr.getAttribute('data-unit'));
      var saveBtn = tr.querySelector('.btn-save');
      var statusEl = tr.querySelector('.row-status');
      saveBtn.addEventListener('click', async function () {
        var price = Number(tr.querySelector('.price-input').value);
        var status = tr.querySelector('.status-select').value;
        var parking = Number(tr.querySelector('.parking-input').value);
        saveBtn.disabled = true;
        statusEl.className = 'row-status';
        statusEl.textContent = 'Saving…';
        var { error } = await sb.from('units').update({ price: price, status: status, parking: parking }).eq('unit_no', unitNo);
        saveBtn.disabled = false;
        if (error) {
          statusEl.className = 'row-status err';
          statusEl.textContent = 'Error: ' + error.message;
        } else {
          statusEl.className = 'row-status ok';
          statusEl.textContent = 'Saved ✓';
          var u = allUnits.find(function (x) { return x.unit_no === unitNo; });
          if (u) { u.price = price; u.status = status; u.parking = parking; }
          setTimeout(function () { statusEl.textContent = ''; }, 3000);
        }
      });
    });
  }

  searchBox.addEventListener('input', function () {
    var q = (searchBox.value || '').trim().toLowerCase();
    if (!q) { renderTable(allUnits); return; }
    var filtered = allUnits.filter(function (u) {
      var hay = (String(u.unit_no) + ' ' + String(u.floor) + ' ' + (u.type || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    renderTable(filtered);
  });
})();
