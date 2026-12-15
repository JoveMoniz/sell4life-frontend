// =====================================================
// Shared HTML-escaping helper — use before interpolating ANY
// vendor/buyer-controlled text (product names, messages, review text,
// addresses, etc.) into a template literal assigned to innerHTML.
// Plain global script (not a module) — load before any page script that
// calls window.escHtml(), same pattern as vendor-currency-display.js.
// =====================================================
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.escHtml = escHtml;
