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
const WP5545_START = new Date(2027, 1, 1); // Feb 2027 (no Dec 2026/Jan 2027 placeholder rows)
const WP5545_PCT = [
  0.07,
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0, 0.07,
  0, 0,
]; // inst #2 (Feb 2027) .. inst #16 (Apr 2028); first 7% lands Feb 2027

// 60/40 Post Handover Payment Plan: 20% deposit, then a pre-handover run
// starting Nov 2026 (44%, first real 2% installment Jan 2027), then an
// 18-month post-handover run starting Aug 2028 at a flat 2%/month (36%),
// whose LAST installment absorbs the remainder. 20+44+36=100%.
const PP6040_LEFT_BLANKS = 11;
const PP6040_LEFT_START = new Date(2027, 0, 1); // Jan 2027 (no Nov/Dec 2026 placeholder rows)
const PP6040_LEFT_PCT = [
  0.02, 0.02, 0.02, 0.02, 0.08, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02,
  0,
  0.04, 0.02, 0.02,
]; // inst #2 (Jan 2027) .. inst #20 (Jul 2028); pre-handover run starts Jan 2027
const PP6040_RIGHT_START = new Date(2028, 7, 1); // Aug 2028
const PP6040_RIGHT_COUNT = 18; // flat 2% each, Aug 2028 .. Jan 2030


// ---------------------------------------------------------------------------
// LAYOUT: exact coordinate copy of the office's own signed offer
// (SO_306_SOLANKI_60-40.pdf, Letter 612 x 792 pt, exported from the Excel
// sheet).  Every border rectangle, cell fill colour, text position, font
// (Times New Roman bold / regular), font size (6.71 pt, 5.03 pt for "To complete
// Booking Procedure"), text colour and both logo image slices are taken
// verbatim from that PDF.  Only the live values (unit data, amounts, dates,
// schedule rows) are substituted, at the same anchor positions as the original.
// ---------------------------------------------------------------------------
const SHEET = {"pal":["#daeef3","#f2dcdb","#fde9d9","#ffffcc","#fdf9f9","#e3fde3","#ffffff","#fdf0fe","#e4dfec","#f2f2f2","#000000"],"rects":[[50.76,116.04,462.0,150.12,0],[50.76,176.04,249.48,192.24,1],[301.2,176.04,462.0,192.24,2],[461.88,176.04,561.0,192.24,3],[50.76,192.12,249.48,209.76,4],[301.2,192.12,561.0,209.76,5],[50.76,209.64,249.48,228.96,6],[301.2,209.64,561.0,228.96,7],[50.76,228.84,249.48,246.48,5],[301.2,228.84,561.0,246.48,7],[50.76,246.36,249.48,264.0,4],[301.2,246.36,462.0,264.0,2],[50.76,272.52,522.6,290.04,8],[50.76,289.92,249.48,313.8,4],[301.2,289.92,522.6,313.8,4],[50.76,313.68,142.2,582.6,6],[195.84,313.68,249.48,582.6,6],[301.2,313.68,409.92,582.6,6],[461.88,313.68,522.6,582.6,6],[50.76,582.48,142.2,630.6,6],[195.84,582.48,249.48,630.6,6],[50.76,630.48,522.6,640.8,8],[50.76,649.56,110.64,658.32,6],[50.76,658.2,409.92,684.24,6],[50.76,701.88,561.0,714.24,9],[51.6,656.76,108.24,657.36,10],[50.88,89.88,141.6,90.36,10],[49.8,72.6,50.88,107.76,10],[141.6,73.68,142.68,107.76,10],[49.8,115.56,50.88,167.76,10],[249.12,116.64,249.6,166.68,10],[50.88,175.56,249.96,176.64,10],[300.96,116.64,301.44,166.68,10],[461.4,116.64,462.48,167.76,10],[82.2,116.64,82.68,166.68,10],[141.84,116.64,142.32,166.68,10],[195.6,116.64,196.08,166.68,10],[50.88,191.64,249.96,192.72,10],[359.28,116.64,359.76,166.68,10],[82.2,192.72,82.68,209.16,10],[141.84,192.72,142.32,209.16,10],[195.6,192.72,196.08,209.16,10],[50.88,209.16,249.96,210.24,10],[301.8,209.4,461.4,209.88,10],[82.2,210.24,82.68,228.36,10],[141.84,210.24,142.32,228.36,10],[195.6,210.24,196.08,228.36,10],[50.88,228.36,249.96,229.44,10],[82.2,229.44,82.68,245.88,10],[141.84,229.44,142.32,245.88,10],[195.6,229.44,196.08,245.88,10],[50.88,245.88,249.96,246.96,10],[359.28,192.72,359.76,245.88,10],[50.88,263.4,249.96,264.48,10],[49.8,175.56,50.88,264.48,10],[82.2,246.96,82.68,263.4,10],[141.84,246.96,142.32,263.4,10],[195.6,246.96,196.08,263.4,10],[248.88,176.64,249.96,264.48,10],[300.72,175.56,301.8,264.48,10],[324.36,73.68,325.44,107.76,10],[409.56,116.64,410.04,166.68,10],[461.4,176.64,462.48,264.48,10],[82.2,290.52,82.68,313.2,10],[141.84,290.52,142.32,313.2,10],[195.6,290.52,196.08,313.2,10],[50.88,313.2,249.96,314.28,10],[324.6,290.52,325.08,313.2,10],[409.56,290.52,410.04,313.2,10],[461.64,290.52,462.12,313.2,10],[50.88,323.28,82.2,323.4,10],[82.68,323.28,141.84,323.4,10],[142.32,323.28,195.6,323.4,10],[196.08,323.28,248.88,323.4,10],[301.8,323.28,324.6,323.4,10],[325.08,323.28,409.56,323.4,10],[409.56,314.28,410.04,322.8,10],[409.56,322.8,462.12,323.88,10],[461.64,314.28,462.12,322.8,10],[50.88,332.88,82.2,333.0,10],[82.68,332.88,141.84,333.0,10],[142.32,332.88,195.6,333.0,10],[196.08,332.88,248.88,333.0,10],[301.8,332.88,324.6,333.0,10],[325.08,332.88,409.56,333.0,10],[409.56,323.88,410.04,332.4,10],[409.56,332.4,462.12,333.48,10],[461.64,323.88,462.12,332.4,10],[50.88,342.48,82.2,342.6,10],[82.68,342.48,141.84,342.6,10],[142.32,342.48,195.6,342.6,10],[196.08,342.48,248.88,342.6,10],[301.8,342.48,324.6,342.6,10],[325.08,342.48,409.56,342.6,10],[409.56,333.48,410.04,342.0,10],[409.56,342.0,462.12,343.08,10],[461.64,333.48,462.12,342.0,10],[50.88,352.08,82.2,352.2,10],[82.68,352.08,141.84,352.2,10],[142.32,352.08,195.6,352.2,10],[196.08,352.08,248.88,352.2,10],[301.8,352.08,324.6,352.2,10],[325.08,352.08,409.56,352.2,10],[409.56,343.08,410.04,351.6,10],[409.56,351.6,462.12,352.68,10],[461.64,343.08,462.12,351.6,10],[50.88,361.68,82.2,361.8,10],[82.68,361.68,141.84,361.8,10],[142.32,361.68,195.6,361.8,10],[196.08,361.68,248.88,361.8,10],[301.8,361.68,324.6,361.8,10],[325.08,361.68,409.56,361.8,10],[409.56,352.68,410.04,361.2,10],[409.56,361.2,462.12,362.28,10],[461.64,352.68,462.12,361.2,10],[50.88,371.28,82.2,371.4,10],[82.68,371.28,141.84,371.4,10],[142.32,371.28,195.6,371.4,10],[196.08,371.28,248.88,371.4,10],[301.8,371.28,324.6,371.4,10],[325.08,371.28,409.56,371.4,10],[409.56,362.28,410.04,370.8,10],[409.56,370.8,462.12,371.88,10],[461.64,362.28,462.12,370.8,10],[50.88,380.88,82.2,381.0,10],[82.68,380.88,141.84,381.0,10],[142.32,380.88,195.6,381.0,10],[196.08,380.88,248.88,381.0,10],[301.8,380.88,324.6,381.0,10],[325.08,380.88,409.56,381.0,10],[409.56,371.88,410.04,380.4,10],[409.56,380.4,462.12,381.48,10],[461.64,371.88,462.12,380.4,10],[50.88,390.48,82.2,390.6,10],[82.68,390.48,141.84,390.6,10],[142.32,390.48,195.6,390.6,10],[196.08,390.48,248.88,390.6,10],[301.8,390.48,324.6,390.6,10],[325.08,390.48,409.56,390.6,10],[409.56,381.48,410.04,390.0,10],[409.56,390.0,462.12,391.08,10],[461.64,381.48,462.12,390.0,10],[50.88,400.08,82.2,400.2,10],[82.2,314.28,82.68,399.6,10],[82.2,399.6,142.32,400.68,10],[141.84,314.28,142.32,399.6,10],[142.32,400.08,195.6,400.2,10],[195.6,314.28,196.08,399.6,10],[195.6,399.6,249.96,400.68,10],[301.8,400.08,324.6,400.2,10],[325.08,400.08,409.56,400.2,10],[409.56,391.08,410.04,399.6,10],[409.56,399.6,462.12,400.68,10],[461.64,391.08,462.12,399.6,10],[50.88,409.68,82.2,409.8,10],[82.68,409.68,141.84,409.8,10],[142.32,409.68,195.6,409.8,10],[196.08,409.68,248.88,409.8,10],[301.8,409.68,324.6,409.8,10],[325.08,409.68,409.56,409.8,10],[409.56,400.68,410.04,409.2,10],[409.56,409.2,462.12,410.28,10],[461.64,400.68,462.12,409.2,10],[50.88,419.28,82.2,419.4,10],[82.68,419.28,141.84,419.4,10],[142.32,419.28,195.6,419.4,10],[196.08,419.28,248.88,419.4,10],[301.8,419.28,324.6,419.4,10],[325.08,419.28,409.56,419.4,10],[409.56,410.28,410.04,418.8,10],[409.56,418.8,462.12,419.88,10],[461.64,410.28,462.12,418.8,10],[50.88,428.88,82.2,429.0,10],[82.68,428.88,141.84,429.0,10],[142.32,428.88,195.6,429.0,10],[196.08,428.88,248.88,429.0,10],[301.8,428.88,324.6,429.0,10],[325.08,428.88,409.56,429.0,10],[409.56,419.88,410.04,428.4,10],[409.56,428.4,462.12,429.48,10],[461.64,419.88,462.12,428.4,10],[50.88,438.48,82.2,438.6,10],[82.68,438.48,141.84,438.6,10],[142.32,438.48,195.6,438.6,10],[196.08,438.48,248.88,438.6,10],[301.8,438.48,324.6,438.6,10],[325.08,438.48,409.56,438.6,10],[409.56,429.48,410.04,438.0,10],[409.56,438.0,462.12,439.08,10],[461.64,429.48,462.12,438.0,10],[50.88,448.08,82.2,448.2,10],[82.68,448.08,141.84,448.2,10],[142.32,448.08,195.6,448.2,10],[196.08,448.08,248.88,448.2,10],[301.8,448.08,324.6,448.2,10],[325.08,448.08,409.56,448.2,10],[409.56,439.08,410.04,447.6,10],[409.56,447.6,462.12,448.68,10],[461.64,439.08,462.12,447.6,10],[50.88,457.68,82.2,457.8,10],[82.68,457.68,141.84,457.8,10],[142.32,457.68,195.6,457.8,10],[196.08,457.68,248.88,457.8,10],[301.8,457.68,324.6,457.8,10],[325.08,457.68,409.56,457.8,10],[409.56,448.68,410.04,457.2,10],[409.56,457.2,462.12,458.28,10],[461.64,448.68,462.12,457.2,10],[50.88,467.28,82.2,467.4,10],[82.68,467.28,141.84,467.4,10],[142.32,467.28,195.6,467.4,10],[196.08,467.28,248.88,467.4,10],[301.8,467.28,324.6,467.4,10],[325.08,467.28,409.56,467.4,10],[409.56,458.28,410.04,466.8,10],[409.56,466.8,462.12,467.88,10],[461.64,458.28,462.12,466.8,10],[50.88,476.88,82.2,477.0,10],[82.68,476.88,141.84,477.0,10],[142.32,476.88,195.6,477.0,10],[196.08,476.88,248.88,477.0,10],[301.8,476.88,324.6,477.0,10],[325.08,476.88,409.56,477.0,10],[409.56,467.88,410.04,476.4,10],[409.56,476.4,462.12,477.48,10],[461.64,467.88,462.12,476.4,10],[50.88,486.48,82.2,486.6,10],[82.68,486.48,141.84,486.6,10],[142.32,486.48,195.6,486.6,10],[196.08,486.48,248.88,486.6,10],[301.8,486.48,324.6,486.6,10],[325.08,486.48,409.56,486.6,10],[409.56,477.48,410.04,486.0,10],[409.56,486.0,462.12,487.08,10],[461.64,477.48,462.12,486.0,10],[50.88,496.08,82.2,496.2,10],[82.68,496.08,141.84,496.2,10],[142.32,496.08,195.6,496.2,10],[196.08,496.08,248.88,496.2,10],[301.8,496.08,324.6,496.2,10],[325.08,496.08,409.56,496.2,10],[409.56,487.08,410.04,495.6,10],[409.56,495.6,462.12,496.68,10],[461.64,487.08,462.12,495.6,10],[50.88,505.68,82.2,505.8,10],[82.68,505.68,141.84,505.8,10],[142.32,505.68,195.6,505.8,10],[196.08,505.68,248.88,505.8,10],[301.8,505.68,324.6,505.8,10],[325.08,505.68,409.56,505.8,10],[409.56,496.68,410.04,505.2,10],[409.56,505.2,462.12,506.28,10],[461.64,496.68,462.12,505.2,10],[50.88,515.28,82.2,515.4,10],[82.2,400.68,82.68,514.8,10],[82.2,514.8,142.32,515.88,10],[141.84,400.68,142.32,514.8,10],[142.32,515.28,195.6,515.4,10],[195.6,400.68,196.08,514.8,10],[195.6,514.8,249.96,515.88,10],[301.8,515.28,324.6,515.4,10],[325.08,515.28,409.56,515.4,10],[409.56,506.28,410.04,514.8,10],[409.56,514.8,462.12,515.88,10],[461.64,506.28,462.12,514.8,10],[50.88,524.88,82.2,525.0,10],[82.68,524.88,141.84,525.0,10],[142.32,524.88,195.6,525.0,10],[196.08,524.88,248.88,525.0,10],[301.8,524.88,324.6,525.0,10],[325.08,524.88,409.56,525.0,10],[409.56,515.88,410.04,524.4,10],[409.56,524.4,462.12,525.48,10],[461.64,515.88,462.12,524.4,10],[50.88,534.48,82.2,534.6,10],[82.68,534.48,141.84,534.6,10],[142.32,534.48,195.6,534.6,10],[196.08,534.48,248.88,534.6,10],[301.8,534.48,324.6,534.6,10],[325.08,534.48,409.56,534.6,10],[409.56,525.48,410.04,534.0,10],[409.56,534.0,462.12,535.08,10],[461.64,525.48,462.12,534.0,10],[50.88,544.08,82.2,544.2,10],[82.68,544.08,141.84,544.2,10],[142.32,544.08,195.6,544.2,10],[196.08,544.08,248.88,544.2,10],[301.8,544.08,324.6,544.2,10],[325.08,544.08,409.56,544.2,10],[409.56,535.08,410.04,543.6,10],[409.56,543.6,462.12,544.68,10],[461.64,535.08,462.12,543.6,10],[50.88,553.68,82.2,553.8,10],[82.68,553.68,141.84,553.8,10],[142.32,553.68,195.6,553.8,10],[196.08,553.68,248.88,553.8,10],[301.8,553.68,324.6,553.8,10],[325.08,553.68,409.56,553.8,10],[409.56,544.68,410.04,553.2,10],[409.56,553.2,462.12,554.28,10],[461.64,544.68,462.12,553.2,10],[50.88,563.28,82.2,563.4,10],[82.68,563.28,141.84,563.4,10],[142.32,563.28,195.6,563.4,10],[196.08,563.28,248.88,563.4,10],[301.8,563.28,324.6,563.4,10],[325.08,563.28,409.56,563.4,10],[409.56,554.28,410.04,562.8,10],[409.56,562.8,462.12,563.88,10],[461.64,554.28,462.12,562.8,10],[50.88,572.88,82.2,573.0,10],[82.68,572.88,141.84,573.0,10],[142.32,572.88,195.6,573.0,10],[196.08,572.88,248.88,573.0,10],[301.8,572.88,324.6,573.0,10],[325.08,572.88,409.56,573.0,10],[409.56,563.88,410.04,572.4,10],[409.56,572.4,462.12,573.48,10],[461.64,563.88,462.12,572.4,10],[50.88,582.48,82.2,582.6,10],[82.68,582.48,141.84,582.6,10],[142.32,582.48,195.6,582.6,10],[196.08,582.48,248.88,582.6,10],[301.8,582.0,410.04,583.08,10],[410.04,582.48,461.64,582.6,10],[50.88,592.08,82.2,592.2,10],[82.68,592.08,141.84,592.2,10],[142.32,592.08,195.6,592.2,10],[50.88,601.68,82.2,601.8,10],[82.68,601.68,141.84,601.8,10],[142.32,601.68,195.6,601.8,10],[50.88,611.28,82.2,611.4,10],[82.68,611.28,141.84,611.4,10],[142.32,611.28,195.6,611.4,10],[50.88,620.88,82.2,621.0,10],[82.68,620.88,141.84,621.0,10],[142.32,620.88,195.6,621.0,10],[409.56,573.48,410.04,582.0,10],[461.64,573.48,462.12,582.0,10],[522.0,273.12,523.08,583.08,10],[409.56,631.08,410.04,640.2,10],[560.4,176.64,561.48,246.96,10],[49.8,272.04,50.88,641.28,10],[560.4,650.16,561.48,693.6,10],[82.44,740.4,142.2,741.48,10],[249.36,740.4,324.96,741.48,10],[49.8,701.4,50.88,749.64,10],[141.84,515.88,142.32,630.0,10],[324.6,314.28,325.08,582.0,10],[82.2,515.88,82.68,630.0,10],[195.6,515.88,196.08,630.0,10],[248.88,290.52,249.96,631.08,10],[300.72,290.52,301.8,583.08,10],[359.28,246.96,359.76,263.4,10],[409.32,649.08,410.4,693.6,10],[461.64,631.08,462.12,640.2,10],[560.4,702.48,561.48,749.64,10],[522.0,631.08,523.08,641.28,10],[50.88,72.6,325.44,73.68,10],[142.68,89.88,324.36,90.36,10],[50.88,106.68,325.44,107.76,10],[50.88,115.56,462.48,116.64,10],[50.88,149.76,461.4,150.24,10],[50.88,166.68,462.48,167.76,10],[301.8,175.56,561.48,176.64,10],[301.8,191.64,561.48,192.72,10],[462.48,209.4,560.4,209.88,10],[301.8,228.6,461.4,229.08,10],[301.8,245.88,561.48,246.96,10],[301.8,263.4,462.48,264.48,10],[50.88,272.04,523.08,273.12,10],[50.88,289.44,523.08,290.52,10],[301.8,313.2,523.08,314.28,10],[462.12,323.28,522.0,323.4,10],[462.12,332.88,522.0,333.0,10],[462.12,342.48,522.0,342.6,10],[462.12,352.08,522.0,352.2,10],[462.12,361.68,522.0,361.8,10],[462.12,371.28,522.0,371.4,10],[462.12,380.88,522.0,381.0,10],[462.12,390.48,522.0,390.6,10],[462.12,400.08,522.0,400.2,10],[462.12,409.68,522.0,409.8,10],[462.12,419.28,522.0,419.4,10],[462.12,428.88,522.0,429.0,10],[462.12,438.48,522.0,438.6,10],[462.12,448.08,522.0,448.2,10],[462.12,457.68,522.0,457.8,10],[462.12,467.28,522.0,467.4,10],[462.12,476.88,522.0,477.0,10],[462.12,486.48,522.0,486.6,10],[462.12,496.08,522.0,496.2,10],[462.12,505.68,522.0,505.8,10],[462.12,515.28,522.0,515.4,10],[462.12,524.88,522.0,525.0,10],[462.12,534.48,522.0,534.6,10],[462.12,544.08,522.0,544.2,10],[462.12,553.68,522.0,553.8,10],[462.12,563.28,522.0,563.4,10],[462.12,572.88,522.0,573.0,10],[461.64,582.0,523.08,583.08,10],[196.08,592.08,248.88,592.2,10],[196.08,601.68,248.88,601.8,10],[196.08,611.28,248.88,611.4,10],[196.08,620.88,248.88,621.0,10],[50.88,630.0,523.08,631.08,10],[50.88,640.2,523.08,641.28,10],[410.4,649.08,561.48,650.16,10],[410.4,657.96,560.4,658.44,10],[410.4,666.6,560.4,667.08,10],[410.4,692.52,561.48,693.6,10],[50.88,701.4,561.48,702.48,10],[50.88,713.64,561.48,714.72,10],[409.8,740.4,522.6,741.48,10]],"texts":[["Sales Offer Form -  Monthly Payment Plan",243.84,59.76,1,"k",0,0,124.31],["Date",429.6,71.16,1,"k",0,0,13.38],["CLIENT'S NAME:",51.6,83.52,1,"k",0,0,55.6],["AGENT'S NAME:",51.6,100.56,1,"k",0,0,53.68],["Tittle Deed Fees",307.32,126.72,1,"k",0,0,46.53],["Unit / Cost Price",251.64,130.92,1,"k",0,0,47.84],["Oqood Reg.",367.92,130.92,1,"k",0,0,33.91],["Total Price",420.0,130.92,1,"k",0,0,32.15],["Unit No.",54.48,135.24,1,"k",0,0,24.21],["Unit Type",98.14,135.24,1,"k",0,0,28.75],["Total Area (SqFt)",143.44,135.24,1,"k",0,0,51.27],["Total Area (SqM)",197.04,135.24,1,"k",0,0,51.27],["(4% DLD + 40",309.48,135.24,1,"k",0,0,42.24],["(AED)",266.28,139.44,1,"k",0,0,18.56],["(AED)",375.6,139.44,1,"k",0,0,18.56],["(AED)",426.84,139.44,1,"k",0,0,18.56],["AED)",322.44,143.76,1,"k",0,0,16.28],["PAYMENT PLAN -SOLANKI ONE DLRC",86.64,186.0,1,"k",0,0,125.58],["Total payment upon booking:",339.12,186.0,1,"k",0,0,85.3],["Cheque under the name of",473.64,186.0,1,"r",0,0,76.2],["20% Booking Deposit",360.77,202.68,2,"k",0,0,59.31],["Inst. No",55.8,202.92,2,"k",0,0,21.74],["Particulars",98.0,202.92,2,"k",0,0,28.88],["Total %",158.35,202.92,2,"k",0,0,21.53],["Amount. AED",203.47,202.92,2,"k",0,0,38.78],["Solanki One -Escrow Account",463.2,203.04,1,"k",0,0,85.92],["Tittle Deed Fees (4% DLD + 40",360.84,217.08,2,"k",0,0,86.45],["Unit Cost",99.72,221.04,2,"b",0,0,25.81],["100%",161.5,221.04,2,"b",0,0,15.65],["AED)",360.84,225.6,2,"k",0,0,15.79],["Solanki Real Estate Development",463.2,225.96,1,"k",0,0,95.65],["LLC -     Corporate Account",463.2,234.48,1,"k",0,0,81.37],["CDC",60.0,239.4,2,"r",0,0,13.74],["on Booking Deposit",85.77,239.4,2,"r",0,0,53.65],["20%",163.12,239.4,2,"r",0,0,12.29],["Oqood Registration",360.77,239.4,2,"k",0,0,52.67],["To complete Booking Procedure",376.68,256.56,1,"k",5.03,0,68.93],["Payment Plan",94.08,256.92,2,"k",0,0,37.18],["80%",163.19,256.92,2,"k",0,0,12.3],["PAYMENT PLAN - SOLANKI ONE, DLRC",222.36,283.2,1,"k",0,0,128.93],["Payment",99.84,299.76,1,"k",0,0,25.51],["Inst.",306.84,300.24,1,"k",0,1,12.91],["Payment Milestones",338.52,303.96,1,"k",0,1,58.17],["Inst. No",55.2,304.44,1,"k",0,0,22.77],["Percentage-80%",145.31,304.44,1,"k",0,0,47.58],["Amount",211.0,304.44,1,"k",0,0,23.58],["Percentage-80%",412.2,304.44,1,"k",0,1,47.61],["Amount",480.53,304.44,1,"k",0,1,23.58],["Milestones",97.08,308.28,1,"k",0,0,30.93],["No",309.24,308.76,1,"k",0,1,8.2],["Total  Payment Plan",120.72,637.56,1,"k",0,0,59.16],["80.00%",425.28,638.04,1,"k",0,0,21.8],["Terms & Condition",51.6,656.04,1,"k",0,0,56.63],["I agreed to the terms and conditions.",432.96,656.04,1,"k",0,0,105.49],["1. Booking properties are subject to availability.",51.6,664.68,2,"k",0,0,128.97],["Signature as per Passport / EID",443.49,664.68,2,"k",0,0,84.33],["2. The booking/reservation deposit is not refundable, and the booking amount must be completed within 10 working days.",51.6,673.32,2,"k",0,0,327.09],["3. Prices may change before paying the booking/reservation deposit.",51.6,681.96,2,"k",0,0,183.45],["4. The booking deposit/reservation deposit will not be transferred / Adjusted to another client or another apartment.",51.6,690.12,2,"k",0,0,310.19],["FOR OFFICE USE ONLY",267.48,711.36,1,"k",0,0,77.1],["Staff Signature",90.84,747.36,1,"k",0,0,43.66],["Checked By",270.37,747.36,1,"k",0,0,34.54],["Approved By",447.44,747.36,1,"k",0,0,38.25]]};
const LOGO_TOP = "data:image/jpeg;base64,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";
const LOGO_BOTTOM = "data:image/jpeg;base64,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";

function roundUpWhole(value) { return Math.ceil(value - 1e-9); }
function roundToHundred(value) { return Math.round(value / 100 + 1e-9) * 100; }

function monthLabel(d) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `1/${months[d.getMonth()]}/${d.getFullYear()}`;
}

// The office's real document spells out the unit type (e.g. "1 BEDROOM"), not
// the internal "1BHK" code used elsewhere in the portal/DB.
function typeLabel(type) {
  const t = (type || '').toString().trim();
  const m = t.match(/^(\d+)\s*BHK$/i);
  if (m) return `${m[1]} BEDROOM`;
  return t.toUpperCase();
}

function computeOffer(unit, plan) {
  const price = unit.price;
  const titleDeedFee = roundUpWhole(price * 0.04) + 40; // whole dirham, never fils
  const oqood = 1575;
  const totalPrice = price + titleDeedFee + oqood;
  // NOT rounded — the office's own documents show the exact 20% figure with cents
  // (e.g. 173,391.20), unlike the Title Deed Fee which must always be a whole dirham.
  const downPayment = price * 0.20;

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
      paymentPlanTotal: nominalSum + lastAmount, totalInstallments: 38,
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
      paymentPlanTotal: nominalSum + lastAmount, totalInstallments: 17,
    };
  }
}

const fmt = n => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
const fmt2 = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });


// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------
const BODY_TOP = 313.68;      // y of the first schedule row (pt, top-down)
const ROW_PITCH = 9.6;        // schedule row height (pt)
const SHEET_ROWS = 33;        // rows in the original sheet
const ROW0_BASE = 320.76;     // baseline of row 0 (inst / % / amount)
const DATE_DY = -0.48;        // the date column sits 0.48pt higher in the original
const FONT_PT = 6.71;

// Per-column anchors, measured from the original PDF.
const COL = {
  L_inst: 66.83, L_date: 112.70, L_pct: 169.35, L_amt: 245.72, L_dash: 236.86,
  R_inst: 313.40, R_date: 367.75, R_pct: 436.15, R_amt: 518.77,
};

function escXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Which original schedule rows are removed for each plan (band index ranges).
// 60/40: the two Nov/Dec 2026 rows are gone.  55/45: the sheet is shorter.
function cutsFor(plan, rows) {
  const keep = rows;                       // rows actually used
  const removed = SHEET_ROWS - keep;
  if (removed <= 0) return [];
  const start = plan === 'PP6040' ? 12 : keep; // PP6040: drop bands 12..; others: drop from the bottom
  return [[BODY_TOP + start * ROW_PITCH, BODY_TOP + (start + removed) * ROW_PITCH]];
}

function mapY(y, cuts) {
  let out = y;
  for (const c of cuts) {
    const a = c[0], b = c[1];
    if (y >= b) out -= (b - a); else if (y > a) out -= (y - a);
  }
  return out;
}

function n2(v) { return (Math.round(v * 100) / 100).toString(); }

function rectsOps(cuts) {
  const parts = [];
  for (const r of SHEET.rects) {
    let x0 = r[0], t = r[1], x1 = r[2], b = r[3];
    const h = b - t, w = x1 - x0;
    const horizontal = h < 1.5 && w > h;
    let nt, nb;
    if (horizontal) {
      const c = (t + b) / 2;
      let drop = false;
      for (const cu of cuts) if (c >= cu[0] - 0.3 && c < cu[1] - 0.3) drop = true;
      if (drop) continue;
      const mc = mapY(c, cuts);
      nt = mc - h / 2; nb = mc + h / 2;
    } else {
      nt = mapY(t, cuts); nb = mapY(b, cuts);
      if (nb - nt < 0.02) continue;
    }
    parts.push({ x: x0, y: nt, w: w, h: nb - nt, fill: SHEET.pal[r[4]] });
  }
  return parts;
}

function rectsSVG(ops) {
  return ops.map(function (r) {
    return '<rect x="' + n2(r.x) + '" y="' + n2(r.y) + '" width="' + n2(r.w) + '" height="' + n2(r.h) + '" fill="' + r.fill + '"/>';
  }).join('');
}

const TXT_COLOR = { k: '#000000', r: '#ff0000', b: '#0070c0' };

// One text primitive (shared by the SVG and the direct-PDF renderers).
function textOp(str, x, y, bold, color, anchor, size, clip, tlen) {
  if (str === '' || str === null || str === undefined) return null;
  return { s: String(str), x: x, y: y, bold: !!bold, color: color || 'k', anchor: anchor || 'start',
           size: size && Math.abs(size - FONT_PT) > 0.01 ? size : FONT_PT, clip: clip || null, tlen: tlen || 0 };
}

function textSVG(o) {
  if (!o) return '';
  return '<text x="' + n2(o.x) + '" y="' + n2(o.y) + '"' +
    (o.bold ? ' class="b"' : ' class="n"') +
    (Math.abs(o.size - FONT_PT) > 0.01 ? ' font-size="' + o.size + '"' : '') +
    (o.color !== 'k' ? ' fill="' + TXT_COLOR[o.color] + '"' : '') +
    (o.anchor !== 'start' ? ' text-anchor="' + o.anchor + '"' : '') +
    (o.clip ? ' clip-path="url(#' + o.clip + ')"' : '') +
    (o.tlen ? ' textLength="' + n2(o.tlen) + '" lengthAdjust="spacing"' : '') +
    ' xml:space="preserve">' + escXml(o.s) + '</text>';
}

function typeLabelText(type) { return typeLabel(type); }

function buildOps(unit, plan, meta) {
  meta = meta || {};
  const offer = computeOffer(unit, plan);
  const date = meta.dateText || '';
  const hasRight = offer.rightRows.length > 0;
  const totalRows = 1 + offer.leftRows.length;            // rows used in the schedule grid
  const cuts = cutsFor(plan, totalRows);
  const texts = [];
  const push = function (o) { if (o) texts.push(o); };

  // 1. fills + borders (exact rectangles from the original sheet)
  const rects = rectsOps(cuts);

  // 3. static text
  for (const t of SHEET.texts) {
    if (t[6] && !hasRight) continue;                       // right-hand schedule header only when used
    if (plan !== 'PP6040' && t[0] === 'Sales Offer Form -  Monthly Payment Plan') {
      // plain "Sales Offer Form" title, centred in the same title cell
      push(textOp('Sales Offer Form', 306, t[2], true, t[4], 'middle', t[5]));
      continue;
    }
    push(textOp(t[0], t[1], mapY(t[2], cuts), t[3] === 1, t[4], 'start', t[5], null, t[7]));
  }

  // 4. live values -------------------------------------------------------
  // header date
  push(textOp(date, 492.6, 70.56, true, 'k', 'middle'));
  // client / agent (written into the empty cell to the right of each label)
  const nameClip = 'nameclip';
  if (meta.clientName) push(textOp(meta.clientName, 145, 83.52, true, 'k', 'start', 0, nameClip));
  if (meta.agentName) push(textOp(meta.agentName, 145, 100.56, true, 'k', 'start', 0, nameClip));
  // unit table
  push(textOp(String(unit.unitNo), 66.59, 160.68, false, 'k', 'middle'));
  push(textOp(typeLabelText(unit.type), 112.66, 160.32, false, 'k', 'middle'));
  push(textOp(fmt2(unit.areaSqft), 178.6, 160.32, false, 'k', 'end'));
  push(textOp(fmt2(unit.areaSqm), 245.67, 160.32, false, 'k', 'end'));
  push(textOp(fmt2(offer.price), 297.52, 160.32, false, 'k', 'end'));
  push(textOp(fmt2(offer.titleDeedFee), 355.87, 160.32, false, 'k', 'end'));
  push(textOp(fmt2(offer.oqood), 406.11, 160.32, false, 'k', 'end'));
  push(textOp(fmt2(offer.totalPrice), 458.22, 160.32, false, 'k', 'end'));
  // summary box, right table
  push(textOp(fmt2(offer.downPayment), 355.86, 202.68, false, 'k', 'end'));
  push(textOp(fmt2(offer.titleDeedFee), 355.87, 221.04, false, 'k', 'end'));
  push(textOp(fmt2(offer.oqood), 355.88, 239.4, false, 'k', 'end'));
  push(textOp(fmt2(offer.downPayment + offer.titleDeedFee + offer.oqood), 355.81, 257.04, true, 'k', 'end'));
  // summary box, left table
  push(textOp(fmt2(offer.price), 245.7, 221.16, true, 'k', 'end'));
  push(textOp(fmt2(offer.downPayment), 245.7, 239.52, true, 'k', 'end'));
  push(textOp(String(offer.totalInstallments), 66.835, 256.92, false, 'k', 'middle'));
  push(textOp(fmt2(offer.paymentPlanTotal), 245.7, 257.04, true, 'k', 'end'));
  // schedule footer total
  push(textOp(fmt2(offer.paymentPlanTotal), 518.78, mapY(638.04, cuts), true, 'k', 'end'));

  // 5. schedule rows
  let inst = 1;
  for (let i = 0; i < totalRows; i++) {
    const base = ROW0_BASE + i * ROW_PITCH;
    const dBase = base + DATE_DY;
    if (i === 0) {
      push(textOp('1', COL.L_inst, base, false, 'k', 'middle'));
      push(textOp(date, COL.L_date, dBase, false, 'k', 'middle'));
      push(textOp('Deposit', COL.L_pct, base, false, 'k', 'middle'));
      push(textOp('-', COL.L_dash, base, false, 'k', 'start'));
    } else {
      const lr = offer.leftRows[i - 1];
      if (lr.blank) {
        push(textOp('-', COL.L_dash, base, false, 'k', 'start'));
      } else {
        inst++;
        // the original sheet shows the 4% instalment of the 60/40 plan in red
        const red = plan === 'PP6040' && lr.dateLabel === '1/May/2028' ? 'r' : 'k';
        push(textOp(String(inst), COL.L_inst, base, false, 'k', 'middle'));
        push(textOp(lr.dateLabel, COL.L_date, dBase, false, red, 'middle'));
        if (lr.pct) push(textOp((lr.pct * 100).toFixed(2) + '%', COL.L_pct, base, false, red, 'middle'));
        if (lr.amount) push(textOp(fmt2(lr.amount), COL.L_amt, base, false, red, 'end'));
        else push(textOp('-', COL.L_dash, base, false, red, 'start'));
      }
    }
    if (hasRight && i < offer.rightRows.length) {
      const rr = offer.rightRows[i];
      const rInst = 1 + offer.leftRows.filter(r => !r.blank).length + 1 + i;
      push(textOp(String(rInst), COL.R_inst, base, false, 'k', 'middle'));
      push(textOp(rr.dateLabel, COL.R_date, dBase, false, 'k', 'middle'));
      push(textOp((rr.pct * 100).toFixed(2) + '%', COL.R_pct, base, false, 'k', 'middle'));
      push(textOp(fmt2(rr.amount), COL.R_amt, base, false, 'k', 'end'));
    }
  }

  return { rects: rects, texts: texts };
}

function buildOfferBodyHTML(unit, plan, meta) {
  const ops = buildOps(unit, plan, meta);
  const out = [];
  out.push(rectsSVG(ops.rects));
  // logo (two slices, exactly as placed in the original)
  out.push('<image x="25.44" y="14.4" width="214.08" height="24.6" preserveAspectRatio="none" href="' + LOGO_TOP + '"/>');
  out.push('<image x="25.44" y="38.88" width="214.08" height="24.48" preserveAspectRatio="none" href="' + LOGO_BOTTOM + '"/>');
  for (const t of ops.texts) out.push(textSVG(t));
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" id="offerSheet" ' +
    'width="612pt" height="792pt" viewBox="0 0 612 792" font-size="' + FONT_PT + '">' +
    '<defs><clipPath id="nameclip"><rect x="143" y="70" width="181" height="40"/></clipPath></defs>' +
    out.join('') + '</svg>';
}

// ---------------------------------------------------------------------------
// Direct PDF download (works on phones, where the browser print dialog does not).
// Draws the very same rectangles / texts / logo slices as the SVG above straight
// into a Letter-size PDF with jsPDF, using the PDF-standard Times fonts (metric
// twins of Times New Roman, so they look identical on every device).
// `JsPDF` is the jsPDF constructor (window.jspdf.jsPDF in the browser).
// ---------------------------------------------------------------------------
function hexToRgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

function buildOfferPDF(JsPDF, unit, plan, meta) {
  const ops = buildOps(unit, plan, meta);
  const doc = new JsPDF({ unit: 'pt', format: [612, 792], orientation: 'portrait', compress: true });
  doc.setProperties({ title: 'Sales Offer - Unit ' + unit.unitNo });

  for (const r of ops.rects) {
    const c = hexToRgb(r.fill);
    doc.setFillColor(c[0], c[1], c[2]);
    doc.rect(r.x, r.y, r.w, r.h, 'F');
  }
  doc.addImage(LOGO_TOP, 'JPEG', 25.44, 14.4, 214.08, 24.6);
  doc.addImage(LOGO_BOTTOM, 'JPEG', 25.44, 38.88, 214.08, 24.48);

  for (const t of ops.texts) {
    const c = hexToRgb(TXT_COLOR[t.color]);
    doc.setFont('times', t.bold ? 'bold' : 'normal');
    doc.setFontSize(t.size);
    doc.setTextColor(c[0], c[1], c[2]);
    let str = t.s;
    if (t.clip) {
      // the client / agent cell is 181pt wide: cut the name off at the cell edge
      const maxW = 179;
      while (str.length > 1 && doc.getTextWidth(str) > maxW) str = str.slice(0, -1);
    }
    const opts = { baseline: 'alphabetic' };
    if (t.anchor === 'middle') opts.align = 'center';
    else if (t.anchor === 'end') opts.align = 'right';
    doc.text(str, t.x, t.y, opts);
  }
  return doc;
}

function offerFileName(unit, plan) {
  const label = plan === 'PP6040' ? '60-40' : '55-45';
  return 'Solanki_One_Unit_' + String(unit.unitNo).replace(/[^A-Za-z0-9_-]/g, '') + '_' + label + '_Sales_Offer.pdf';
}

const OFFER_CSS = `
  @page { size: 612pt 792pt; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  svg#offerSheet { display: block; width: 612pt; height: 792pt; }
  svg#offerSheet text { font-family: "Times New Roman", Times, "Liberation Serif", serif; white-space: pre; }
  svg#offerSheet text.b { font-weight: 700; }
  svg#offerSheet text.n { font-weight: 400; }
  @media print {
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
    html, body { height: 792pt; overflow: hidden; }
  }
`;

function buildStandaloneOfferHTML(unit, plan, meta) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Unit ${unit.unitNo} - ${plan} Sales Offer</title>
<style>${OFFER_CSS}</style>
</head>
<body>${buildOfferBodyHTML(unit, plan, meta)}</body>
</html>`;
}

const OfferTemplate = { computeOffer, buildStandaloneOfferHTML, buildOfferBodyHTML, buildOfferPDF, offerFileName, OFFER_CSS, fmt, fmt2 };

// UMD-ish export: usable both as a Node module (tests) and as a plain
// browser <script> (site/offer-template.js is a copy of this same file).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = OfferTemplate;
}
if (typeof window !== 'undefined') {
  window.OfferTemplate = OfferTemplate;
}
