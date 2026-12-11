// offer-template.js
//
// Live sales-offer renderer: the original Solanki One HTML/CSS offer layout,
// filled with real data from the (live, database-backed) unit record at the
// moment an agent clicks "Generate Offer." Nothing here is pre-generated —
// computeOffer() runs fresh every time, against whatever price/status is
// currently in the database, and the resulting HTML is handed to the
// browser's own print-to-PDF so the output is pixel-identical to the
// original template (same fonts, same table widths, same page size).
//
// NOTE: the Solanki Realty logo image is NOT embedded here -- that binary
// data isn't something to reconstruct from memory. Using a text header for
// now; send the logo file and it can be dropped back in.
//
// ---------------------------------------------------------------------------
// PAYMENT PLAN DATA — verified cell-by-cell against the office's own Excel
// templates (New_55-45_WP.xlsx and NEW_PAYMENT_PLAN_60-40_PHPP.xlsx), formulas
// included, not just their example output. Three business rules apply to both
// plans (confirmed by the office):
//   1. All percentages in a plan sum to exactly 100% (20% deposit + the rest).
//   2. Title Deed Fee = ceil(price * 4%) + 40, always a whole dirham — never
//      a fils/cents amount.
//   3. Every installment is rounded to the nearest 100 AED, EXCEPT the very
//      last installment of the plan, which instead takes whatever is left
//      over (price - deposit - sum of all other rounded installments) so the
//      grand total always reconciles exactly to the unit's real sale price,
//      with no leftover excess or shortfall from the rounding.
// ---------------------------------------------------------------------------

// WP 55/45: 20% deposit, then a fixed monthly run starting Dec 2026 where
// every 3rd month is 7% (5 occurrences = 35%), then a final "On Completion"
// installment that absorbs the remainder (nominally 45%). 20+35+45=100%.
const WP5545_BLANKS = 12;
const WP5545_START = new Date(2026, 11, 1); // Dec 2026
const WP5545_PCT = [
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0,
]; // inst #2 (Dec 2026) .. inst #18 (Apr 2028); first 7% lands Feb 2027

// 60/40 Post Handover Payment Plan: 20% deposit, then a pre-handover run
// starting Nov 2026 (44%, first real 2% installment Jan 2027), then an
// 18-month post-handover run starting Aug 2028 at a flat 2%/month (36%),
// whose LAST installment absorbs the remainder. 20+44+36=100%.
const PP6040_LEFT_BLANKS = 11;
const PP6040_LEFT_START = new Date(2026, 10, 1); // Nov 2026
const PP6040_LEFT_PCT = [
  0, 0,
  0.02, 0.02, 0.02, 0.02, 0.08, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02,
  0,
  0.04, 0.02, 0.02,
]; // inst #2 (Nov 2026) .. inst #22 (Jul 2028); pre-handover run starts Jan 2027
const PP6040_RIGHT_START = new Date(2028, 7, 1); // Aug 2028
const PP6040_RIGHT_COUNT = 18; // flat 2% each, Aug 2028 .. Jan 2030

function roundUpWhole(value) { return Math.ceil(value - 1e-9); }
function roundToHundred(value) { return Math.round(value / 100 + 1e-9) * 100; }

function monthLabel(d) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `1/${months[d.getMonth()]}/${d.getFullYear()}`;
}

function computeOffer(unit, plan) {
  const price = unit.price;
  const titleDeedFee = roundUpWhole(price * 0.04) + 40; // whole dirham, never fils
  const oqood = 1575;
  const totalPrice = price + titleDeedFee + oqood;
  const downPayment = roundUpWhole(price * 0.20);

  let nominalSum = 0;
  const leftRows = [];
  const rightRows = [];

  if (plan === 'PP6040') {
    for (let i = 0; i < PP6040_LEFT_BLANKS; i++) leftRows.push({ blank: true });
    PP6040_LEFT_PCT.forEach((pct, idx) => {
      const d = new Date(PP6040_LEFT_START.getFullYear(), PP6040_LEFT_START.getMonth() + idx, 1);
      const amount = pct === 0 ? 0 : roundToHundred(price * pct);
      nominalSum += amount;
      leftRows.push({ dateLabel: monthLabel(d), pct, amount });
    });
    for (let idx = 0; idx < PP6040_RIGHT_COUNT - 1; idx++) {
      const d = new Date(PP6040_RIGHT_START.getFullYear(), PP6040_RIGHT_START.getMonth() + idx, 1);
      const amount = roundToHundred(price * 0.02);
      nominalSum += amount;
      rightRows.push({ dateLabel: monthLabel(d), pct: 0.02, amount });
    }
    // Last installment absorbs the rounding remainder so the total reconciles exactly.
    const lastAmount = price - downPayment - nominalSum;
    const lastDate = new Date(PP6040_RIGHT_START.getFullYear(), PP6040_RIGHT_START.getMonth() + PP6040_RIGHT_COUNT - 1, 1);
    rightRows.push({ dateLabel: monthLabel(lastDate), pct: 0.02, amount: lastAmount, isLast: true });

    return {
      price, titleDeedFee, oqood, totalPrice, downPayment, leftRows, rightRows, nominalSum,
      paymentPlanTotal: nominalSum + lastAmount, totalInstallments: 40,
    };
  } else {
    // WP5545
    for (let i = 0; i < WP5545_BLANKS; i++) leftRows.push({ blank: true });
    WP5545_PCT.forEach((pct, idx) => {
      const d = new Date(WP5545_START.getFullYear(), WP5545_START.getMonth() + idx, 1);
      const amount = pct === 0 ? 0 : roundToHundred(price * pct);
      nominalSum += amount;
      leftRows.push({ dateLabel: monthLabel(d), pct, amount });
    });
    // Final "On Completion" installment absorbs the rounding remainder.
    const lastAmount = price - downPayment - nominalSum;
    leftRows.push({ dateLabel: 'On Completion', pct: 0.45, amount: lastAmount, isLast: true });

    return {
      price, titleDeedFee, oqood, totalPrice, downPayment, leftRows, rightRows, nominalSum,
      paymentPlanTotal: nominalSum + lastAmount, totalInstallments: 19,
    };
  }
}

const fmt = n => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
const fmt2 = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const OFFER_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Times New Roman", Times, serif; }
  :root {
    --off-blue: #DBEEF4; --off-rose: #F2DCDB; --off-lavender: #E6E0EC; --off-green: #E3FDE3;
    --off-pink: #FDF0FE; --off-yellow: #FFFFCC; --off-peach: #FDEADA; --off-nearwhite: #FDF9F9;
    --off-gray: #F2F2F2; --off-red: #FF0000; --off-blue-text: #0070C0; --off-border: #000;
  }
  .offer-page { background: #fff; max-width: 780px; margin: 0 auto; padding: 20px 34px; font-size: 11px; color: #000; font-family: "Times New Roman", Times, serif; }
  .offer-page table { font-family: "Times New Roman", Times, serif; }
  .offer-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2px; }
  .offer-head .brand { font-size: 20px; font-weight: 700; letter-spacing: 1px; color: #1F2A44; }
  .offer-head .brand .sub { display: block; font-size: 10px; font-weight: 600; letter-spacing: 3px; color: #B08D57; }
  .offer-title { text-align: center; font-weight: 700; font-size: 12.5px; margin: 3px 0 10px; }
  .offer-date { text-align: right; font-size: 10.5px; }
  .offer-namefields { margin-bottom: 10px; }
  .offer-namefields div { border: 1px solid var(--off-border); padding: 3px 8px; margin-bottom: 2px; font-size: 10.5px; background: #fff; }
  table.offer-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10px; }
  table.offer-table th, table.offer-table td { border: 1px solid var(--off-border); padding: 3px 6px; text-align: center; background: var(--off-blue); }
  table.offer-table th { font-weight: 700; font-size: 9px; }
  .summary-box { display: flex; gap: 10px; margin-bottom: 10px; align-items: flex-start; }
  .summary-box > table:first-child { flex: 0 0 43%; border-collapse: collapse; font-size: 9.5px; }
  .summary-box > table:last-child { flex: 0 0 55%; border-collapse: collapse; font-size: 9.5px; }
  .summary-box > table td, .summary-box > table th { border: 1px solid var(--off-border); padding: 3px 6px; }
  .summary-box .rose-header td { background: var(--off-rose); font-weight: 700; text-align: center; }
  .summary-box .yellow-header td { background: var(--off-yellow); font-weight: 700; }
  .summary-box .yellow-header td.cheque-label { color: var(--off-red); }
  .summary-box .nearwhite-header td { background: var(--off-nearwhite); font-weight: 700; text-align: center; font-size: 9px; }
  .summary-box .green-row td { background: var(--off-green); }
  .summary-box .pink-row td { background: var(--off-pink); }
  .summary-box .peach-row td { background: var(--off-peach); font-weight: 700; }
  .summary-box .lbl-red { color: var(--off-red); }
  .summary-box .lbl-blue { color: var(--off-blue-text); }
  .summary-box td.amt { text-align: right; font-weight: 700; }
  .summary-box td.pct { text-align: center; }
  .schedule-title { font-weight: 700; font-size: 10.5px; margin: 8px 0 0; text-align: center; background: var(--off-lavender); padding: 4px; border: 1px solid var(--off-border); border-bottom: none; }
  table.schedule { width: 100%; border-collapse: collapse; font-size: 8.5px; margin-bottom: 8px; table-layout: fixed; }
  table.schedule th, table.schedule td { border: 1px solid var(--off-border); padding: 1.5px 4px; text-align: center; overflow: hidden; white-space: nowrap; }
  table.schedule th { background: var(--off-nearwhite); font-weight: 700; font-size: 8px; }
  table.schedule td { background: #fff; }
  table.schedule tfoot td { background: var(--off-nearwhite); }
  table.schedule .gapcol { border: none; background: transparent; }
  .terms-row { display: flex; gap: 12px; align-items: stretch; margin-top: 6px; }
  .terms { font-size: 8.5px; flex: 1 1 60%; }
  .terms .terms-title { font-weight: 700; margin-bottom: 3px; font-size: 9.5px; }
  .terms div { margin-bottom: 1.5px; }
  .sign-block { font-size: 9px; flex: 0 0 36%; border: 1px solid var(--off-border); padding: 6px 8px; }
  .sign-block div:first-child { margin-bottom: 16px; }
  .office-bar { margin-top: 10px; text-align: center; font-weight: 700; font-size: 9.5px; background: var(--off-gray); border-top: 2px solid var(--off-border); border-bottom: 2px solid var(--off-border); padding: 4px; }
  table.office-table { width: 100%; border-collapse: collapse; margin-top: 22px; font-size: 9px; }
  table.office-table .office-line { border-top: 2px solid var(--off-border); text-align: center; padding-top: 3px; width: 30%; }
  table.office-table .office-gap { width: 5%; }
  @media print {
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
    html, body { height: auto !important; overflow: visible !important; margin: 0; background: #fff !important; }
    .offer-page { box-shadow: none; margin: 0; max-width: 100%; background: #fff !important; }
    @page { size: A4; margin: 14mm; }
  }
`;

function buildOfferBodyHTML(unit, plan, meta) {
  meta = meta || {};
  const offer = computeOffer(unit, plan);
  const typeText = (unit.type || '').toUpperCase();
  const planTitle = plan === 'PP6040' ? 'Sales Offer Form - Monthly Payment Plan' : 'Sales Offer Form';

  const totalInstNo = offer.totalInstallments;
  const hasRight = offer.rightRows.length > 0;
  const leftDatedCount = offer.leftRows.filter(r => !r.blank).length;
  const rightStartInstNo = 1 + leftDatedCount + 1;

  const totalRows = 1 + offer.leftRows.length;
  let leftInstCounter = 1;
  const scheduleRows = [];
  for (let i = 0; i < totalRows; i++) {
    let leftHTML;
    if (i === 0) {
      leftHTML = `<td>1</td><td>${meta.dateText || ''}</td><td>Deposit</td><td>-</td>`;
    } else {
      const lr = offer.leftRows[i - 1];
      if (lr.blank) {
        leftHTML = `<td></td><td></td><td></td><td>-</td>`;
      } else {
        leftInstCounter++;
        const pctText = lr.pct ? (lr.pct * 100).toFixed(2) + '%' : '';
        const amtText = lr.amount ? fmt(lr.amount) : '-';
        leftHTML = `<td>${leftInstCounter}</td><td>${lr.dateLabel}</td><td>${pctText}</td><td>${amtText}</td>`;
      }
    }
    let rightHTML = `<td></td><td></td><td></td><td></td>`;
    if (hasRight && i < offer.rightRows.length) {
      const rr = offer.rightRows[i];
      const rInstNo = rightStartInstNo + i;
      const pctText = (rr.pct * 100).toFixed(2) + '%';
      const amtText = fmt(rr.amount);
      rightHTML = `<td>${rInstNo}</td><td>${rr.dateLabel}</td><td>${pctText}</td><td>${amtText}</td>`;
    }
    scheduleRows.push(`<tr>${leftHTML}<td class="gapcol"></td>${rightHTML}</tr>`);
  }

  return `
    <div class="offer-head">
      <div class="brand">SOLANKI<span class="sub">REALTY</span></div>
      <div class="offer-date">Date<br><strong>${meta.dateText || '&nbsp;'}</strong></div>
    </div>
    <div class="offer-title">${planTitle}</div>
    <div class="offer-namefields">
      <div>CLIENT'S NAME: ${meta.clientName || ''}</div>
      <div>AGENT'S NAME: ${meta.agentName || ''}</div>
    </div>
    <table class="offer-table">
      <thead><tr>
        <th>Unit No.</th><th>Unit Type</th><th>Total Area (SqFt)</th><th>Total Area (SqM)</th>
        <th>Unit / Cost Price (AED)</th><th>Tittle Deed Fees (4% DLD + 40 AED)</th><th>Oqood Reg. (AED)</th><th>Total Price (AED)</th>
      </tr></thead>
      <tbody><tr>
        <td>${unit.unitNo}</td><td>${typeText}</td><td>${fmt2(unit.areaSqft)}</td><td>${fmt2(unit.areaSqm)}</td>
        <td>${fmt(offer.price)}</td><td>${fmt(offer.titleDeedFee)}</td><td>${fmt(offer.oqood)}</td><td>${fmt(offer.totalPrice)}</td>
      </tr></tbody>
    </table>
    <div class="summary-box">
      <table>
        <tr class="rose-header"><td colspan="4">PAYMENT PLAN -SOLANKI ONE DLRC</td></tr>
        <tr class="nearwhite-header"><td>Inst. No</td><td>Particulars</td><td>Total %</td><td>Amount. AED</td></tr>
        <tr><td></td><td class="lbl-blue">Unit Cost</td><td class="pct lbl-blue">100%</td><td class="amt">${fmt(offer.price)}</td></tr>
        <tr class="green-row"><td class="lbl-red">CDC</td><td class="lbl-red">on Booking Deposit</td><td class="pct lbl-red">20%</td><td class="amt">${fmt(offer.downPayment)}</td></tr>
        <tr><td>${totalInstNo}</td><td>Payment Plan</td><td class="pct">80%</td><td class="amt">${fmt(offer.paymentPlanTotal)}</td></tr>
      </table>
      <table>
        <tr class="yellow-header"><td colspan="2">Total payment upon booking:</td><td class="cheque-label">Cheque under the name of</td></tr>
        <tr class="green-row"><td class="amt">${fmt(offer.downPayment)}</td><td>20% Booking Deposit</td><td rowspan="1">Solanki One -Escrow Account</td></tr>
        <tr class="pink-row"><td class="amt">${fmt(offer.titleDeedFee)}</td><td>Tittle Deed Fees (4% DLD + 40 AED)</td><td rowspan="2">Solanki Real Estate Development LLC -&nbsp;&nbsp;&nbsp;&nbsp;Corporate Account</td></tr>
        <tr class="pink-row"><td class="amt">${fmt(offer.oqood)}</td><td>Oqood Registration</td></tr>
        <tr class="peach-row"><td class="amt">${fmt(offer.downPayment + offer.titleDeedFee + offer.oqood)}</td><td class="lbl-red" colspan="2">To complete Booking Procedure</td></tr>
      </table>
    </div>
    <div class="schedule-title">PAYMENT PLAN - SOLANKI ONE, DLRC</div>
    <table class="schedule schedule-2col">
      <colgroup>
        <col style="width:7%"><col style="width:14%"><col style="width:12%"><col style="width:12%">
        <col style="width:2%">
        <col style="width:5%"><col style="width:22%"><col style="width:12%"><col style="width:14%">
      </colgroup>
      <thead><tr>
        <th>Inst. No</th><th>Payment Milestones</th><th>Percentage-80%</th><th>Amount</th>
        <th class="gapcol"></th>
        <th>${hasRight?'Inst. No':''}</th><th>${hasRight?'Payment Milestones':''}</th><th>${hasRight?'Percentage-80%':''}</th><th>${hasRight?'Amount':''}</th>
      </tr></thead>
      <tbody>${scheduleRows.join('')}</tbody>
      <tfoot><tr>
        <td colspan="7" style="text-align:right;font-weight:700;">Total Payment Plan</td>
        <td style="text-align:center;font-weight:700;">80.00%</td>
        <td style="text-align:right;font-weight:700;">${fmt(offer.paymentPlanTotal)}</td>
      </tr></tfoot>
    </table>
    <div class="terms-row">
      <div class="terms">
        <div class="terms-title">Terms &amp; Condition</div>
        <div>1. Booking properties are subject to availability.</div>
        <div>2. The booking/reservation deposit is not refundable, and the booking amount must be completed within 10 working days.</div>
        <div>3. Prices may change before paying the booking/reservation deposit.</div>
        <div>4. The booking deposit/reservation deposit will not be transferred / Adjusted to another client or another apartment.</div>
      </div>
      <div class="sign-block">
        <div>I agreed to the terms and conditions.</div>
        <div>Signature as per Passport / EID</div>
      </div>
    </div>
    <div class="office-bar">FOR OFFICE USE ONLY</div>
    <table class="office-table">
      <tr>
        <td class="office-line">Staff Signature</td>
        <td class="office-gap"></td>
        <td class="office-line">Checked By</td>
        <td class="office-gap"></td>
        <td class="office-line">Approved By</td>
      </tr>
    </table>
  `;
}

function buildStandaloneOfferHTML(unit, plan, meta) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Unit ${unit.unitNo} - ${plan} Sales Offer</title>
<style>${OFFER_CSS}</style>
</head>
<body>
<div class="offer-page" id="offerPage">${buildOfferBodyHTML(unit, plan, meta)}</div>
</body>
</html>`;
}

const OfferTemplate = { computeOffer, buildStandaloneOfferHTML, buildOfferBodyHTML, OFFER_CSS, fmt, fmt2 };

// UMD-ish export: usable both as a Node module (tests) and as a plain
// browser <script> (site/offer-template.js is a copy of this same file).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = OfferTemplate;
}
if (typeof window !== 'undefined') {
  window.OfferTemplate = OfferTemplate;
}
