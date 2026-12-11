// config.js
// Safe to commit publicly: the anon key is designed to be exposed in client-side
// code. All real access control happens server-side via Supabase Row Level Security
// (only authenticated users can write; see sql/schema.sql).
//
window.SUPABASE_URL = "https://mltczzgoetkwyhwuochw.supabase.co";
window.SUPABASE_ANON_KEY = "sb_publishable_Z9T3WLCyqf57utOSovZt5A_ntRNQfP3";

// Shared passcode for agents viewing the portal (not a security boundary against a
// determined technical person -- same honest caveat as before. Keeps casual/outside
// visitors out of the live availability list and offer generator).
window.PORTAL_PASSCODE_HASH = "2f7fd8f19614497544971c9435ab2e9317ccab72a80e8a8218874f5875e3e491"; // sha256 of "SolankiOne2027"
