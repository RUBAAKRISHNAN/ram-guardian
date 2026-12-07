/**
 * Minimal page opened by scanning a transfer QR code on another device. It only displays the
 * code from the URL fragment; claiming always happens inside the extension after sign-in.
 * Script is served separately so the default helmet CSP (script-src 'self') stays intact.
 */
export const RECEIVE_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>RAM Guardian – Receive tabs</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #060b18; color: #e6edf9;
         font: 15px/1.5 Inter, "Segoe UI", system-ui, sans-serif; }
  main { max-width: 420px; padding: 32px 24px; text-align: center; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { color: #93a3c4; margin: 0 0 20px; }
  code { display: inline-block; padding: 12px 20px; border-radius: 10px; border: 1px solid rgba(34,211,238,.3);
         background: rgba(34,211,238,.12); color: #22d3ee; font: 600 26px/1 Consolas, monospace; letter-spacing: .18em; }
  ol { text-align: left; color: #93a3c4; padding-left: 20px; }
</style>
</head>
<body>
<main>
  <h1>Receive tabs with RAM Guardian</h1>
  <p>Enter this code in the RAM Guardian extension on the profile or device that should open the tabs.</p>
  <code id="code">—</code>
  <ol>
    <li>Open RAM Guardian → Share Center → Receive tabs.</li>
    <li>Enter the code and review the tabs.</li>
    <li>Confirm to open only the tabs you choose.</li>
  </ol>
</main>
<script src="/receive.js"></script>
</body>
</html>`;

export const RECEIVE_PAGE_JS = `(function () {
  var m = /code=([0-9A-Za-z-]{10,11})/.exec(location.hash);
  if (m) document.getElementById('code').textContent = m[1].toUpperCase();
})();`;
