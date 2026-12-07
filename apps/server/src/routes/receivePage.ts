/**
 * Minimal page opened by scanning a transfer QR code on another device. It validates the code
 * format and links to the receiving extension page; claiming still requires preview and consent.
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
  <p id="status" aria-live="polite">Checking sharing code…</p>
  <code id="code">—</code>
  <p><a id="open-extension" hidden>Continue in RAM Guardian</a></p>
  <button id="copy-code" type="button" hidden>Copy code</button>
  <p id="fallback" hidden>If the extension link does not open, use RAM Guardian → Share Center → Receive tabs and enter this code manually.</p>
  <ol>
    <li>Sign in to the receiving profile.</li>
    <li>Review the preview returned by the server.</li>
    <li>Confirm before any tabs are opened.</li>
  </ol>
</main>
<script src="/receive.js"></script>
</body>
</html>`;

export const RECEIVE_PAGE_JS = `(function () {
  var status = document.getElementById('status');
  var codeNode = document.getElementById('code');
  var openLink = document.getElementById('open-extension');
  var copyButton = document.getElementById('copy-code');
  var fallback = document.getElementById('fallback');
  var raw = new URLSearchParams(location.hash.slice(1)).get('code') || '';
  var compact = raw.replace(/-/g, '').toUpperCase();
  if (!/^[0-9A-HJKMNP-TV-Z]{10}$/.test(compact)) {
    status.textContent = 'This sharing code is malformed. Request a new code or enter one manually in the extension.';
    fallback.hidden = false;
    return;
  }
  var formatted = compact.slice(0, 5) + '-' + compact.slice(5);
  codeNode.textContent = formatted;
  status.textContent = 'Code format is valid. Sign in to RAM Guardian to verify the transfer and preview its tabs.';
  var extensionId = new URLSearchParams(location.search).get('extensionId') || '';
  if (/^[a-p]{32}$/.test(extensionId)) {
    openLink.href = 'chrome-extension://' + extensionId + '/src/dashboard/index.html#/share?code=' + encodeURIComponent(formatted);
    openLink.hidden = false;
  }
  fallback.hidden = false;
  copyButton.hidden = false;
  copyButton.addEventListener('click', function () {
    navigator.clipboard.writeText(formatted).then(function () {
      status.textContent = 'Code copied. Open the extension to preview the transfer.';
    }, function () {
      status.textContent = 'Copy failed. Select the code and enter it manually in the extension.';
    });
  });
})();`;
