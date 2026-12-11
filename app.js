// app.js — public/agent-facing portal logic
// 1) Passcode gate (casual-access deterrence only, not real security)
// 2) Live units table from Supabase (anon, read-only — RLS enforces that server-side)
// 3) Realtime subscription so a status change made in admin.html appears here without a reload
// 4) Sales offer PDF: fetch the matching pre-generated blank-fields PDF, stamp today's date +
//    client/agent name client-side with pdf-lib, then download.

(function () {
  'use strict';

  var GATE_KEY = 'solankiOnePortalUnlocked';
  var gateEl = document.getElementById('gate');
  var appEl = document.getElementById('app');
  var gateForm = document.getElementById('gateForm');
  var gatePasscode = document.getElementById('gatePasscode');
  var gateError = document.getElementById('gateError');

  function sha256Hex(text) {
    var enc = new TextEncoder().encode(text);
    return crypto.subtle.digest('SHA-256', enc).then(function (buf) {
      var bytes = Array.from(new Uint8Array(buf));
      return bytes.map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }

  function unlock() {
    gateEl.style.display = 'none';
    appEl.style.display = 'block';
    initApp();
  }

  try {
    if (localStorage.getItem(GATE_KEY) === '1') {
      unlock();
    }
  } catch (e) { /* localStorage unavailable — fall through to gate */ }

  if (gateForm) {
    gateForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var entered = gatePasscode.value || '';
      sha256Hex(entered).then(function (hash) {
        if (hash === window.PORTAL_PASSCODE_HASH) {
          try { localStorage.setItem(GATE_KEY, '1'); } catch (e) { /* ignore */ }
          gateError.style.display = 'none';
          unlock();
        } else {
          gateError.style.display = 'block';
          gatePasscode.value = '';
          gatePasscode.focus();
        }
      });
    });
  }

  // ---- Main app (runs only after unlock) ----
  var appStarted = false;
  function initApp() {
    if (appStarted) return;
    appStarted = true;

    var sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

    var unitsBody = document.getElementById('unitsBody');
    var statRow = document.getElementById('statRow');
    var loadError = document.getElementById('loadError');
    var searchBox = document.getElementById('searchBox');
    var statusFilter = document.getElementById('statusFilter');
    var floorFilter = document.getElementById('floorFilter');

    var allUnits = [];
    var sortKey = 'unit_no';
    var sortAsc = true;

    function fmtAED(n) {
      return 'AED ' + Number(n).toLocaleString('en-US');
    }

    function renderStats(units) {
      var counts = { Available: 0, Reserved: 0, Sold: 0 };
      units.forEach(function (u) { if (counts[u.status] !== undefined) counts[u.status]++; });
      statRow.innerHTML =
        '<div class="stat-tile"><div class="num">' + units.length + '</div><div class="lbl">Total Units</div></div>' +
        '<div class="stat-tile"><div class="num" style="color:#1E7B34">' + counts.Available + '</div><div class="lbl">Available</div></div>' +
        '<div class="stat-tile"><div class="num" style="color:#9A6400">' + counts.Reserved + '</div><div class="lbl">Reserved</div></div>' +
        '<div class="stat-tile"><div class="num" style="color:#B3261E">' + counts.Sold + '</div><div class="lbl">Sold</div></div>';
    }

    function populateFloorFilter(units) {
      var floors = Array.from(new Set(units.map(function (u) { return u.floor; }))).sort(function (a, b) { return a - b; });
      var current = floorFilter.value;
      floorFilter.innerHTML = '<option value="">All floors</option>' +
        floors.map(function (f) { return '<option value="' + f + '">Floor ' + f + '</option>'; }).join('');
      floorFilter.value = current;
    }

    function applyFilters() {
      var q = (searchBox.value || '').trim().toLowerCase();
      var statusQ = statusFilter.value;
      var floorQ = floorFilter.value;

      var filtered = allUnits.filter(function (u) {
        if (statusQ && u.status !== statusQ) return false;
        if (floorQ && String(u.floor) !== floorQ) return false;
        if (q) {
          var hay = (String(u.unit_no) + ' ' + String(u.floor) + ' ' + (u.type || '')).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      filtered.sort(function (a, b) {
        var av = a[sortKey], bv = b[sortKey];
        if (typeof av === 'string') { av = av.toLowerCase(); bv = bv.toLowerCase(); }
        if (av < bv) return sortAsc ? -1 : 1;
        if (av > bv) return sortAsc ? 1 : -1;
        return 0;
      });

      renderTable(filtered);
      renderStats(allUnits);
    }

    function renderTable(units) {
      unitsBody.innerHTML = units.map(function (u) {
        var disabled = u.status === 'Sold' ? 'disabled' : '';
        return '<tr>' +
          '<td>' + u.unit_no + '</td>' +
          '<td>' + u.floor + '</td>' +
          '<td>' + (u.type || '') + '</td>' +
          '<td>' + Number(u.area_sqft).toLocaleString('en-US') + '</td>' +
          '<td>' + fmtAED(u.price) + '</td>' +
          '<td><span class="status-pill status-' + u.status + '">' + u.status + '</span></td>' +
          '<td><button class="btn-gen" data-unit="' + u.unit_no + '" ' + disabled + '>Generate Offer</button></td>' +
          '</tr>';
      }).join('');

      if (units.length === 0) {
        unitsBody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#6B7280;padding:28px;">No units match your filters.</td></tr>';
      }

      Array.prototype.forEach.call(unitsBody.querySelectorAll('.btn-gen'), function (btn) {
        btn.addEventListener('click', function () {
          var unitNo = Number(btn.getAttribute('data-unit'));
          var unit = allUnits.find(function (u) { return u.unit_no === unitNo; });
          if (unit) openOfferModal(unit);
        });
      });
    }

    async function loadUnits(isReload) {
      var { data, error } = await sb.from('units').select('*').order('unit_no', { ascending: true });
      if (error) {
        loadError.style.display = 'block';
        loadError.textContent = 'Could not load live availability: ' + error.message;
        return;
      }
      loadError.style.display = 'none';
      allUnits = data || [];
      populateFloorFilter(allUnits);
      applyFilters();
    }

    loadUnits();

    // Realtime: when the office updates a unit in admin.html, reflect it here automatically.
    sb.channel('units-live-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'units' }, function () { loadUnits(true); })
      .subscribe();

    searchBox.addEventListener('input', applyFilters);
    statusFilter.addEventListener('change', applyFilters);
    floorFilter.addEventListener('change', applyFilters);

    Array.prototype.forEach.call(document.querySelectorAll('table.units thead th[data-key]'), function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-key');
        if (sortKey === key) { sortAsc = !sortAsc; } else { sortKey = key; sortAsc = true; }
        applyFilters();
      });
    });

    // ---- Offer generation modal ----
    var overlay = document.getElementById('overlay');
    var modalTitle = document.getElementById('modalTitle');
    var modalSub = document.getElementById('modalSub');
    var warnBanner = document.getElementById('warnBanner');
    var genError = document.getElementById('genError');
    var planStandardBtn = document.getElementById('planStandardBtn');
    var planWPBtn = document.getElementById('planWPBtn');
    var clientNameInput = document.getElementById('clientName');
    var agentNameInput = document.getElementById('agentName');
    var cancelBtn = document.getElementById('cancelBtn');
    var confirmBtn = document.getElementById('confirmBtn');

    var currentUnit = null;
    var currentPlan = 'Standard';

    function openOfferModal(unit) {
      currentUnit = unit;
      currentPlan = 'Standard';
      setPlanButtons();
      modalTitle.textContent = 'Generate Sales Offer — Unit ' + unit.unit_no;
      modalSub.textContent = unit.type + ' · Floor ' + unit.floor + ' · ' + Number(unit.area_sqft).toLocaleString('en-US') + ' sqft · ' + fmtAED(unit.price);
      clientNameInput.value = '';
      agentNameInput.value = '';
      genError.style.display = 'none';
      warnBanner.style.display = unit.status === 'Reserved'
        ? 'block' : 'none';
      warnBanner.textContent = 'This unit is currently marked Reserved. You can still generate an offer, but confirm with the office before sending it to a client.';
      overlay.classList.add('open');
    }

    function closeModal() {
      overlay.classList.remove('open');
      currentUnit = null;
    }

    function setPlanButtons() {
      planStandardBtn.classList.toggle('active', currentPlan === 'Standard');
      planWPBtn.classList.toggle('active', currentPlan === 'WP');
    }

    planStandardBtn.addEventListener('click', function () { currentPlan = 'Standard'; setPlanButtons(); });
    planWPBtn.addEventListener('click', function () { currentPlan = 'WP'; setPlanButtons(); });
    cancelBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });

    function todayStamp() {
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var d = new Date();
      var dd = String(d.getDate()).padStart(2, '0');
      return dd + '/' + months[d.getMonth()] + '/' + d.getFullYear();
    }

    // The entire PDF — payment schedule, price, everything — is built right here from
    // whatever is currently in the database (currentUnit, loaded live from Supabase).
    // There is no pre-made file to go stale: see offer-pdf.js for the renderer.
    confirmBtn.addEventListener('click', async function () {
      if (!currentUnit) return;
      genError.style.display = 'none';
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Generating…';
      try {
        var dateText = todayStamp();
        var stamped = await window.buildOfferPdf(window.PDFLib, {
          unit: currentUnit,
          plan: currentPlan,
          clientName: clientNameInput.value.trim(),
          agentName: agentNameInput.value.trim(),
          dateText: dateText,
        });

        var blob = new Blob([stamped], { type: 'application/pdf' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'Solanki-One-Unit-' + currentUnit.unit_no + '-' + currentPlan + '-Offer.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);

        closeModal();
      } catch (err) {
        genError.style.display = 'block';
        genError.textContent = 'Could not generate the offer: ' + err.message;
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Generate & Download PDF';
      }
    });
  }
})();
