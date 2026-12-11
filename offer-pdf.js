// offer-pdf.js
//
// Builds the ENTIRE sales offer PDF at generate-time, from whatever is in the database
// right now (price, unit details) plus the date/client/agent entered in the modal.
// No pre-generated files, no staleness: every byte of this PDF is computed live.
//
// Pure vector drawing via pdf-lib (drawText/drawRectangle/drawLine) -- not a screenshot of
// HTML, so there's no rendering-engine dependency and no risk of the "blank preview" issue
// that ruled out client-side html2canvas/jsPDF earlier in this project. It works equally in
// a browser (window.PDFLib) or in Node (require('pdf-lib')) for automated testing.
//
// Payment-plan math (computeOffer) is carried over unchanged from templates/offer-template.js
// -- same verified numbers, just a different renderer putting them on the page.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.buildOfferPdf = factory().buildOfferPdf;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- Payment plan math (identical to templates/offer-template.js) ----
  const STANDARD_LEFT_BLANKS = 8;
  const STANDARD_LEFT_START = new Date(2026, 7, 1); // Aug 2026
  const STANDARD_LEFT_PCT = [
    0.0125,0.0125,0.1075,0.0125,0.0125,0.0125,0.0125,0.0125,0.0125,0.0125,
    0.11,0.0125,0.0125,0.0125,0.0125,0.0125,0.0125,0.0125,0.0125,
    0,0,
    0.10,0.01,0.01
  ];
  const STANDARD_RIGHT_START = new Date(2028, 7, 1); // Aug 2028
  const STANDARD_RIGHT_COUNT = 25;

  const WP_BLANKS = 6;
  const WP_START = new Date(2026, 5, 1); // Jun 2026
  const WP_PCT = [0,0,0.05,0,0.05,0,0,0.05,0,0,0.05,0,0,0.05,0,0,0.05,0,0,0.05,0,0,0];

  function roundUpWhole(value) { return Math.ceil(value - 1e-9); }
  function roundToHundred(value) { return Math.round(value / 100 + 1e-9) * 100; }

  function monthLabel(d) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `1/${months[d.getMonth()]}/${d.getFullYear()}`;
  }

  function computeOffer(unit, plan) {
    const price = unit.price;
    const titleDeedFee = roundUpWhole(price * 0.04) + 40;
    const oqood = 1575;
    const totalPrice = price + titleDeedFee + oqood;
    const downPayment = roundUpWhole(price * 0.20);

    let nominalSum = 0;
    const leftRows = [];
    const rightRows = [];

    if (plan === 'Standard') {
      for (let i = 0; i < STANDARD_LEFT_BLANKS; i++) leftRows.push({ blank: true });
      STANDARD_LEFT_PCT.forEach((pct, idx) => {
        const d = new Date(STANDARD_LEFT_START.getFullYear(), STANDARD_LEFT_START.getMonth() + idx, 1);
        const amount = pct === 0 ? 0 : roundToHundred(price * pct);
        nominalSum += amount;
        leftRows.push({ dateLabel: monthLabel(d), pct, amount });
      });
      for (let idx = 0; idx < STANDARD_RIGHT_COUNT - 1; idx++) {
        const d = new Date(STANDARD_RIGHT_START.getFullYear(), STANDARD_RIGHT_START.getMonth() + idx, 1);
        const amount = roundToHundred(price * 0.01);
        nominalSum += amount;
        rightRows.push({ dateLabel: monthLabel(d), pct: 0.01, amount });
      }
      const lastAmount = price - downPayment - nominalSum;
      const lastDate = new Date(STANDARD_RIGHT_START.getFullYear(), STANDARD_RIGHT_START.getMonth() + STANDARD_RIGHT_COUNT - 1, 1);
      rightRows.push({ dateLabel: monthLabel(lastDate), pct: 0.01, amount: lastAmount, isLast: true });

      return { price, titleDeedFee, oqood, totalPrice, downPayment, leftRows, rightRows, nominalSum,
        paymentPlanTotal: nominalSum + lastAmount, totalInstallments: 50 };
    } else {
      for (let i = 0; i < WP_BLANKS; i++) leftRows.push({ blank: true });
      WP_PCT.forEach((pct, idx) => {
        const d = new Date(WP_START.getFullYear(), WP_START.getMonth() + idx, 1);
        const amount = pct === 0 ? 0 : roundToHundred(price * pct);
        nominalSum += amount;
        leftRows.push({ dateLabel: monthLabel(d), pct, amount });
      });
      const lastAmount = price - downPayment - nominalSum;
      leftRows.push({ dateLabel: 'On Completion', pct: 0.45, amount: lastAmount, isLast: true });
      leftRows.push({ blank: true }, { blank: true });

      return { price, titleDeedFee, oqood, totalPrice, downPayment, leftRows, rightRows, nominalSum,
        paymentPlanTotal: nominalSum + lastAmount, totalInstallments: 25 };
    }
  }

  const fmt = n => Math.round(n).toLocaleString('en-US');
  const fmt2 = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ---- Layout constants ----
  const PAGE_W = 595.28, PAGE_H = 841.89; // A4
  const MARGIN = 40;
  const CONTENT_W = PAGE_W - MARGIN * 2;

  const COLORS = {
    navy: [0.122, 0.165, 0.267],
    gold: [0.690, 0.553, 0.341],
    black: [0, 0, 0],
    white: [1, 1, 1],
    blue: [0.859, 0.933, 0.957],     // #DBEEF4
    rose: [0.949, 0.863, 0.859],     // #F2DCDB
    lavender: [0.902, 0.878, 0.925], // #E6E0EC
    green: [0.890, 0.992, 0.890],    // #E3FDE3
    pink: [0.992, 0.941, 0.996],     // #FDF0FE
    yellow: [1, 1, 0.80],            // #FFFFCC
    peach: [0.992, 0.918, 0.855],    // #FDEADA
    nearwhite: [0.992, 0.976, 0.976],// #FDF9F9
    gray: [0.949, 0.949, 0.949],     // #F2F2F2
    red: [0.80, 0, 0],
    blueText: [0, 0.439, 0.753],
    border: [0, 0, 0],
  };

  async function buildOfferPdf(PDFLib, { unit, plan, clientName, agentName, dateText, logoBytes }) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const offer = computeOffer(unit, plan);
    const pdfDoc = await PDFDocument.create();
    const fR = await pdfDoc.embedFont(StandardFonts.TimesRoman);
    const fB = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
    let logoImg = null;
    if (logoBytes) {
      try { logoImg = await pdfDoc.embedPng(logoBytes); } catch (e) { try { logoImg = await pdfDoc.embedJpg(logoBytes); } catch (e2) { logoImg = null; } }
    }

    const col = (c) => rgb(c[0], c[1], c[2]);

    let page, y;
    function addPage() {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
    }
    function ensure(h) {
      if (y - h < MARGIN) addPage();
    }

    // ---- Low-level primitives -------------------------------------------------
    // Every drawing helper below treats its `topY` argument as the TOP edge of the
    // thing being drawn (a box, or a line of text), and moves downward (decreasing
    // y) from there. `text()` is the ONLY place a line's baseline is computed, so
    // there is exactly one subtraction of `size` per line, never a double one.

    function rect(x, topY, w, h, fillColor, drawBorder) {
      page.drawRectangle({
        x, y: topY - h, width: w, height: h,
        color: fillColor ? col(fillColor) : undefined,
        borderColor: drawBorder !== false ? col(COLORS.border) : undefined,
        borderWidth: drawBorder !== false ? 0.6 : 0,
      });
    }

    function text(str, x, topY, size, font, color) {
      page.drawText(String(str == null ? '' : str), { x, y: topY - size * 0.92, size, font: font || fR, color: color ? col(color) : col(COLORS.black) });
    }

    function textIn(str, x, topY, w, size, font, color, align) {
      str = String(str == null ? '' : str);
      const f = font || fR;
      const wid = f.widthOfTextAtSize(str, size);
      let drawX = x;
      if (align === 'center') drawX = x + Math.max(0, (w - wid) / 2);
      else if (align === 'right') drawX = x + Math.max(0, w - wid);
      text(str, drawX, topY, size, f, color);
    }

    // Draws a bordered/filled box of size w x h with one line of text vertically centered.
    function cell(str, x, topY, w, h, opts) {
      opts = opts || {};
      rect(x, topY, w, h, opts.fill, opts.noBorder ? false : true);
      const size = opts.size || 8;
      const f = opts.bold ? fB : fR;
      const pad = 4;
      const lineTopY = topY - (h - size) / 2;
      textIn(str, x + pad, lineTopY, w - pad * 2, size, f, opts.color, opts.align || 'center');
    }

    function wrapText(str, font, size, maxWidth) {
      const words = String(str).split(' ');
      const lines = [];
      let cur = '';
      words.forEach(w => {
        const t = cur ? cur + ' ' + w : w;
        if (font.widthOfTextAtSize(t, size) > maxWidth && cur) { lines.push(cur); cur = w; }
        else cur = t;
      });
      if (cur) lines.push(cur);
      return lines;
    }

    addPage();

    // ---- Header: brand (stacked lockup) + date -------------------------------
    if (logoImg) {
      const logoH = 34, logoW = (logoImg.width / logoImg.height) * logoH;
      page.drawImage(logoImg, { x: MARGIN, y: y - logoH, width: logoW, height: logoH });
    } else {
      text('SOLANKI', MARGIN, y - 2, 20, fB, COLORS.navy);
      text('R E A L T Y', MARGIN + 2, y - 24, 9.5, fB, COLORS.gold);
    }
    textIn('Date', MARGIN, y - 2, CONTENT_W, 9, fR, COLORS.black, 'right');
    textIn(dateText, MARGIN, y - 16, CONTENT_W, 11, fB, COLORS.black, 'right');
    y -= 46;

    // ---- Title ----
    const planTitle = plan === 'Standard' ? 'Sales Offer Form — 5 Years Monthly Payment Plan' : 'Sales Offer Form — WP (55/45) Payment Plan';
    textIn(planTitle, MARGIN, y, CONTENT_W, 13, fB, COLORS.navy, 'center');
    y -= 24;

    // ---- Name fields ----
    const nameBoxH = 17;
    cell("CLIENT'S NAME:  " + (clientName || ''), MARGIN, y, CONTENT_W, nameBoxH, { align: 'left', size: 9.5 });
    y -= nameBoxH + 2;
    cell("AGENT'S NAME:  " + (agentName || ''), MARGIN, y, CONTENT_W, nameBoxH, { align: 'left', size: 9.5 });
    y -= nameBoxH + 10;

    // ---- Unit info table ----
    const unitHeaders = ['Unit No.', 'Unit Type', 'Total Area\n(SqFt)', 'Total Area\n(SqM)', 'Unit/Cost\nPrice (AED)', 'Title Deed Fee\n(4% DLD + 40)', 'Oqood Reg.\n(AED)', 'Total Price\n(AED)'];
    const unitFracs = [0.08, 0.10, 0.12, 0.12, 0.15, 0.17, 0.10, 0.16];
    const unitWidths = unitFracs.map(f => f * CONTENT_W);
    const headH = 24, dataH = 17;
    let x = MARGIN;
    unitHeaders.forEach((h, i) => {
      rect(x, y, unitWidths[i], headH, COLORS.blue, true);
      const lines = h.split('\n');
      const lineH = 8;
      const blockTop = y - (headH - lines.length * lineH) / 2;
      lines.forEach((ln, li) => textIn(ln, x + 2, blockTop - li * lineH, unitWidths[i] - 4, 7, fB, COLORS.black, 'center'));
      x += unitWidths[i];
    });
    y -= headH;
    const unitData = [unit.unit_no, (plan === 'Standard' ? unit.type : String(unit.type).toUpperCase()), fmt2(unit.area_sqft), fmt2(unit.area_sqm), fmt(offer.price), fmt(offer.titleDeedFee), fmt(offer.oqood), fmt(offer.totalPrice)];
    x = MARGIN;
    unitData.forEach((d, i) => {
      cell(d, x, y, unitWidths[i], dataH, { fill: COLORS.blue, size: 8.5 });
      x += unitWidths[i];
    });
    y -= dataH + 10;

    // ---- Summary box (two side-by-side tables) ----
    const leftW = CONTENT_W * 0.46, rightW = CONTENT_W * 0.50, gapW = CONTENT_W - leftW - rightW;
    const sumRowH = 15;
    const leftX = MARGIN, rightX = MARGIN + leftW + gapW;
    const leftCols = [0.14, 0.44, 0.14, 0.28].map(f => f * leftW);
    const rightCols = [0.22, 0.46, 0.32].map(f => f * rightW);

    // --- left table: plan breakdown ---
    let ly = y;
    cell('PAYMENT PLAN — SOLANKI ONE DLRC', leftX, ly, leftW, sumRowH, { fill: COLORS.rose, bold: true, size: 7.5 });
    ly -= sumRowH;
    {
      let cx = leftX;
      ['Inst. No', 'Particulars', 'Total %', 'Amount AED'].forEach((h, i) => { cell(h, cx, ly, leftCols[i], sumRowH, { fill: COLORS.nearwhite, bold: true, size: 7 }); cx += leftCols[i]; });
    }
    ly -= sumRowH;
    {
      let cx = leftX;
      const rowVals = [{ t: '' }, { t: 'Unit Cost', align: 'left', color: COLORS.blueText }, { t: '100%', color: COLORS.blueText }, { t: fmt(offer.price), align: 'right' }];
      rowVals.forEach((v, i) => { cell(v.t, cx, ly, leftCols[i], sumRowH, { size: 8, align: v.align, color: v.color }); cx += leftCols[i]; });
    }
    ly -= sumRowH;
    {
      let cx = leftX;
      const rowVals = [{ t: 'CDC', color: COLORS.red }, { t: 'on Booking Deposit', align: 'left', color: COLORS.red }, { t: '20%', color: COLORS.red }, { t: fmt(offer.downPayment), align: 'right' }];
      rowVals.forEach((v, i) => { cell(v.t, cx, ly, leftCols[i], sumRowH, { fill: COLORS.green, size: 8, align: v.align, color: v.color }); cx += leftCols[i]; });
    }
    ly -= sumRowH;
    {
      let cx = leftX;
      const rowVals = [{ t: offer.totalInstallments }, { t: 'Payment Plan', align: 'left' }, { t: '80%' }, { t: fmt(offer.paymentPlanTotal), align: 'right' }];
      rowVals.forEach((v, i) => { cell(v.t, cx, ly, leftCols[i], sumRowH, { size: 8, align: v.align }); cx += leftCols[i]; });
    }
    ly -= sumRowH;

    // --- right table: booking payment breakdown (one real rowspan: the corporate
    // account name spans the Title Deed + Oqood rows) ---
    let ry = y;
    rect(rightX, ry, rightCols[0] + rightCols[1], sumRowH, COLORS.yellow, true);
    textIn('Total payment upon booking:', rightX + 3, ry - (sumRowH - 7.5) / 2, rightCols[0] + rightCols[1] - 6, 7.5, fB, COLORS.black, 'left');
    cell('Cheque under the name of', rightX + rightCols[0] + rightCols[1], ry, rightCols[2], sumRowH, { fill: COLORS.yellow, size: 7, color: COLORS.red, align: 'left' });
    ry -= sumRowH;
    // Deposit row (single row tall, incl. escrow account name in col 3)
    cell(fmt(offer.downPayment), rightX, ry, rightCols[0], sumRowH, { fill: COLORS.green, size: 8, bold: true, align: 'right' });
    cell('20% Booking Deposit', rightX + rightCols[0], ry, rightCols[1], sumRowH, { fill: COLORS.green, size: 7.5, align: 'left' });
    cell('Solanki One — Escrow Account', rightX + rightCols[0] + rightCols[1], ry, rightCols[2], sumRowH, { size: 6.3, align: 'left' });
    ry -= sumRowH;
    // Title Deed + Oqood rows (col3 merged across both)
    cell(fmt(offer.titleDeedFee), rightX, ry, rightCols[0], sumRowH, { fill: COLORS.pink, size: 8, bold: true, align: 'right' });
    cell('Title Deed Fees (4% DLD + 40 AED)', rightX + rightCols[0], ry, rightCols[1], sumRowH, { fill: COLORS.pink, size: 6.8, align: 'left' });
    rect(rightX + rightCols[0] + rightCols[1], ry, rightCols[2], sumRowH * 2, false, true);
    {
      const mergedLines = wrapText('Solanki Real Estate Development LLC — Corporate Account', fR, 6.3, rightCols[2] - 6);
      const blockTop = ry - (sumRowH * 2 - mergedLines.length * 7.5) / 2;
      mergedLines.forEach((ln, li) => textIn(ln, rightX + rightCols[0] + rightCols[1] + 3, blockTop - li * 7.5, rightCols[2] - 6, 6.3, fR, COLORS.black, 'left'));
    }
    ry -= sumRowH;
    cell(fmt(offer.oqood), rightX, ry, rightCols[0], sumRowH, { fill: COLORS.pink, size: 8, bold: true, align: 'right' });
    cell('Oqood Registration', rightX + rightCols[0], ry, rightCols[1], sumRowH, { fill: COLORS.pink, size: 7.5, align: 'left' });
    ry -= sumRowH;
    // Totals row
    cell(fmt(offer.downPayment + offer.titleDeedFee + offer.oqood), rightX, ry, rightCols[0], sumRowH, { fill: COLORS.peach, size: 8, bold: true, align: 'right' });
    cell('To complete Booking Procedure', rightX + rightCols[0], ry, rightCols[1] + rightCols[2], sumRowH, { fill: COLORS.peach, size: 7.5, bold: true, color: COLORS.red, align: 'left' });
    ry -= sumRowH;

    y = Math.min(ly, ry) - 10;

    // ---- Schedule title ----
    ensure(24);
    cell('PAYMENT PLAN — SOLANKI ONE, DLRC', MARGIN, y, CONTENT_W, 16, { fill: COLORS.lavender, bold: true, size: 9.5 });
    y -= 16;

    // ---- Schedule table (two logical columns of installments, side by side) ----
    const hasRight = offer.rightRows.length > 0;
    const schedFracs = [0.06, 0.17, 0.12, 0.12, 0.02, 0.06, 0.17, 0.12, 0.12];
    const schedWidths = schedFracs.map(f => f * CONTENT_W);
    const schedHeadH = 18, schedRowH = 11.5;

    function drawScheduleHeader() {
      const headers = ['Inst. No', 'Payment Milestones', 'Percent -80%', 'Amount', '', hasRight ? 'Inst. No' : '', hasRight ? 'Payment Milestones' : '', hasRight ? 'Percent -80%' : '', hasRight ? 'Amount' : ''];
      let hx = MARGIN;
      headers.forEach((h, i) => {
        if (i === 4) { hx += schedWidths[i]; return; }
        rect(hx, y, schedWidths[i], schedHeadH, COLORS.nearwhite, true);
        const lines = wrapText(h, fB, 6.5, schedWidths[i] - 2);
        const blockTop = y - (schedHeadH - lines.length * 7) / 2;
        lines.forEach((ln, li) => textIn(ln, hx + 1, blockTop - li * 7, schedWidths[i] - 2, 6.5, fB, COLORS.black, 'center'));
        hx += schedWidths[i];
      });
      y -= schedHeadH;
    }

    drawScheduleHeader();

    const totalRows = 1 + offer.leftRows.length;
    const leftDatedCount = offer.leftRows.filter(r => !r.blank).length;
    const rightStartInstNo = 1 + leftDatedCount + 1;
    let leftInstCounter = 1;

    for (let i = 0; i < totalRows; i++) {
      if (y - schedRowH < MARGIN) { addPage(); drawScheduleHeader(); }

      let lCells;
      if (i === 0) {
        lCells = [{ t: '1' }, { t: dateText }, { t: 'Deposit', align: 'left' }, { t: '-', align: 'right' }];
      } else {
        const lr = offer.leftRows[i - 1];
        if (lr.blank) {
          lCells = [{ t: '' }, { t: '' }, { t: '' }, { t: '-', align: 'right' }];
        } else {
          leftInstCounter++;
          const pctText = lr.pct ? (lr.pct * 100).toFixed(2) + '%' : '';
          const amtText = lr.amount ? fmt(lr.amount) : '-';
          lCells = [{ t: leftInstCounter }, { t: lr.dateLabel }, { t: pctText }, { t: amtText, align: 'right' }];
        }
      }
      let rCells = [{ t: '' }, { t: '' }, { t: '' }, { t: '' }];
      if (hasRight && i < offer.rightRows.length) {
        const rr = offer.rightRows[i];
        rCells = [{ t: rightStartInstNo + i }, { t: rr.dateLabel }, { t: (rr.pct * 100).toFixed(2) + '%' }, { t: fmt(rr.amount), align: 'right' }];
      }

      const rowTop = y;
      let cx = MARGIN;
      [lCells[0], lCells[1], lCells[2], lCells[3]].forEach((c, ci) => { cell(c.t, cx, rowTop, schedWidths[ci], schedRowH, { size: 6.3, align: c.align }); cx += schedWidths[ci]; });
      cx += schedWidths[4];
      [rCells[0], rCells[1], rCells[2], rCells[3]].forEach((c, ci) => { cell(c.t, cx, rowTop, schedWidths[ci + 5], schedRowH, { size: 6.3, align: c.align }); cx += schedWidths[ci + 5]; });
      y -= schedRowH;
    }

    // Totals row
    if (y - schedHeadH < MARGIN) addPage();
    const firstSevenW = schedWidths.slice(0, 7).reduce((a, b) => a + b, 0);
    cell('Total Payment Plan', MARGIN, y, firstSevenW, schedHeadH, { fill: COLORS.nearwhite, bold: true, size: 8, align: 'right' });
    cell('80.00%', MARGIN + firstSevenW, y, schedWidths[7], schedHeadH, { fill: COLORS.nearwhite, bold: true, size: 8 });
    cell(fmt(offer.paymentPlanTotal), MARGIN + firstSevenW + schedWidths[7], y, schedWidths[8], schedHeadH, { fill: COLORS.nearwhite, bold: true, size: 8, align: 'right' });
    y -= schedHeadH + 14;

    // ---- Terms & signature ----
    const termsW = CONTENT_W * 0.6, signW = CONTENT_W - termsW - 10;
    const terms = [
      '1. Booking properties are subject to availability.',
      '2. The booking/reservation deposit is not refundable, and the booking amount must be completed within 10 working days.',
      '3. Prices may change before paying the booking/reservation deposit.',
      '4. The booking deposit/reservation deposit will not be transferred / adjusted to another client or another apartment.',
    ];
    let termsLineCount = 1;
    terms.forEach(t => { termsLineCount += wrapText(t, fR, 7.5, termsW - 4).length; });
    const termsBlockH = termsLineCount * 10 + 6;
    const signBlockH = 60;
    ensure(Math.max(termsBlockH, signBlockH) + 10);

    const blockTopY = y;
    text('Terms & Condition', MARGIN, blockTopY, 9.5, fB, COLORS.navy);
    let termY = blockTopY - 16;
    terms.forEach(t => {
      wrapText(t, fR, 7.5, termsW - 4).forEach(line => { text(line, MARGIN, termY, 7.5, fR); termY -= 10; });
    });
    rect(MARGIN + termsW + 10, blockTopY + 4, signW, signBlockH, false, true);
    text('I agree to the terms and conditions.', MARGIN + termsW + 16, blockTopY - 16, 8, fR);
    text('Signature as per Passport / EID', MARGIN + termsW + 16, blockTopY - 38, 8, fR);

    y = Math.min(termY, blockTopY - signBlockH) - 14;

    // ---- Office use footer ----
    ensure(50);
    cell('FOR OFFICE USE ONLY', MARGIN, y, CONTENT_W, 17, { fill: COLORS.gray, bold: true, size: 9.5 });
    y -= 36;
    const lineW = CONTENT_W * 0.28, gap2 = (CONTENT_W - lineW * 3) / 2;
    const labels = ['Staff Signature', 'Checked By', 'Approved By'];
    let lx = MARGIN;
    labels.forEach(lbl => {
      page.drawLine({ start: { x: lx, y: y }, end: { x: lx + lineW, y: y }, thickness: 1, color: col(COLORS.black) });
      textIn(lbl, lx, y - 12, lineW, 8, fR, COLORS.black, 'center');
      lx += lineW + gap2;
    });

    return await pdfDoc.save();
  }

  return { buildOfferPdf, computeOffer, fmt, fmt2 };
});
