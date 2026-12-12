// app.js — public/agent-facing portal logic
// 1) Passcode gate (casual-access deterrence only, not real security)
// 2) Live units table from Supabase (anon, read-only — RLS enforces that server-side)
// 3) Realtime subscription so a status change made in admin.html appears here without a reload
// 4) Sales offer: the ENTIRE offer (price, fees, payment schedule) is computed live from
//    whatever is currently in the database via offer-template.js (the original offer
//    HTML/CSS template, filled with live data), then handed to the browser's own
//    print-to-PDF so the output is pixel-identical to the office's original format.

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
          '<td style="text-align:center;">' + (u.parking != null ? u.parking : '') + '</td>' +
          '<td>' + fmtAED(u.price) + '</td>' +
          '<td><span class="status-pill status-' + u.status + '">' + u.status + '</span></td>' +
          '<td><button class="btn-gen" data-unit="' + u.unit_no + '" ' + disabled + '>Generate Offer</button></td>' +
          '</tr>';
      }).join('');

      if (units.length === 0) {
        unitsBody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#6B7280;padding:28px;">No units match your filters.</td></tr>';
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
    var planWPBtn = document.getElementById('planWPBtn');
    var planPPBtn = document.getElementById('planPPBtn');
    var clientNameInput = document.getElementById('clientName');
    var cancelBtn = document.getElementById('cancelBtn');
    var confirmBtn = document.getElementById('confirmBtn');

    var currentUnit = null;
    var currentPlan = 'WP5545';

    function openOfferModal(unit) {
      currentUnit = unit;
      currentPlan = 'WP5545';
      setPlanButtons();
      modalTitle.textContent = 'Generate Sales Offer — Unit ' + unit.unit_no;
      modalSub.textContent = unit.type + ' · Floor ' + unit.floor + ' · ' + Number(unit.area_sqft).toLocaleString('en-US') + ' sqft · ' + fmtAED(unit.price);
      clientNameInput.value = '';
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
      planWPBtn.classList.toggle('active', currentPlan === 'WP5545');
      planPPBtn.classList.toggle('active', currentPlan === 'PP6040');
    }

    planWPBtn.addEventListener('click', function () { currentPlan = 'WP5545'; setPlanButtons(); });
    planPPBtn.addEventListener('click', function () { currentPlan = 'PP6040'; setPlanButtons(); });
    cancelBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });

    function todayStamp() {
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var d = new Date();
      var dd = String(d.getDate()).padStart(2, '0');
      return dd + '/' + months[d.getMonth()] + '/' + d.getFullYear();
    }

    // The entire offer — payment schedule, price, everything — is built right here from
    // whatever is currently in the database (currentUnit, loaded live from Supabase),
    // using the office's own original HTML/CSS template (offer-template.js). The
    // filled page is drawn straight into a PDF and downloaded directly (works on
    // phones and laptops alike — no print dialog involved).
    function unitForTemplate(u) {
      return {
        unitNo: u.unit_no,
        type: u.type,
        areaSqft: Number(u.area_sqft),
        areaSqm: Number(u.area_sqm),
        price: Number(u.price),
      };
    }

    // jsPDF is loaded on demand (from a CDN, with a second CDN as backup) and
    // pre-loaded as soon as the page opens so the download starts instantly.
    var jsPdfPromise = null;
    function loadScript(src) {
      return new Promise(function (resolve, reject) {
        var el = document.createElement('script');
        el.src = src;
        el.onload = resolve;
        el.onerror = function () { reject(new Error('Could not load ' + src)); };
        document.head.appendChild(el);
      });
    }
    function loadJsPdf() {
      if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
      if (!jsPdfPromise) {
        jsPdfPromise = loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')
          .catch(function () { return loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'); })
          .then(function () { return window.jspdf.jsPDF; })
          .catch(function (e) { jsPdfPromise = null; throw e; });
      }
      return jsPdfPromise;
    }
    loadJsPdf().catch(function () { /* retried when the button is pressed */ });

    var CONFIRM_LABEL = 'Download Offer (PDF)';
    confirmBtn.textContent = CONFIRM_LABEL;
    Array.prototype.forEach.call(document.querySelectorAll('p'), function (el) {
      if (/print dialog/i.test(el.textContent)) el.textContent = 'Downloads the sales offer as a PDF to your device.';
    });

    confirmBtn.addEventListener('click', function () {
      if (!currentUnit) return;
      genError.style.display = 'none';
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Preparing…';
      var unit = unitForTemplate(currentUnit);
      var plan = currentPlan;
      var meta = {
        clientName: clientNameInput.value.trim(),
        dateText: todayStamp(),
      };
      loadJsPdf().then(function (JsPDF) {
        var doc = window.OfferTemplate.buildOfferPDF(JsPDF, unit, plan, meta);
        doc.save(window.OfferTemplate.offerFileName(unit, plan));
        closeModal();
      }).catch(function (err) {
        genError.style.display = 'block';
        genError.textContent = 'Could not generate the offer: ' + err.message +
          '. Check your internet connection and try again.';
      }).then(function () {
        confirmBtn.disabled = false;
        confirmBtn.textContent = CONFIRM_LABEL;
      });
    });
  }
})();
