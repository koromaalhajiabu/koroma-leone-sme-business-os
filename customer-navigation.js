/* Koroma Leone Tech — consistent return-to-main navigation for standalone pages. */
(function () {
  'use strict';
  if (document.getElementById('klt-main-return-bar')) return;

  var currentScript = document.currentScript;
  if (!currentScript || !currentScript.src || !document.body) return;

  // Resolve the application root from this shared script, so nested pages
  // (for example /customer-support/index.html) use the same main destination.
  var mainUrl = new URL('./index.html', currentScript.src);
  var bar = document.createElement('nav');
  bar.id = 'klt-main-return-bar';
  bar.className = 'klt-main-return-bar';
  bar.setAttribute('aria-label', 'Main system navigation');

  var inner = document.createElement('div');
  inner.className = 'klt-main-return-inner';

  var link = document.createElement('a');
  link.className = 'klt-main-return-link';
  link.href = mainUrl.href;
  link.setAttribute('aria-label', 'Back to the Koroma Leone Tech main system');

  var arrow = document.createElement('span');
  arrow.className = 'klt-main-return-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '←';

  var label = document.createElement('span');
  label.textContent = 'Back to Main System';

  link.appendChild(arrow);
  link.appendChild(label);
  inner.appendChild(link);
  bar.appendChild(inner);

  var style = document.createElement('style');
  style.id = 'klt-main-return-style';
  style.textContent = [
    '.klt-main-return-bar{position:sticky;top:0;z-index:2147483000;width:100%;padding:calc(7px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) 7px max(12px,env(safe-area-inset-left,0px));background:linear-gradient(105deg,#075b3c,#087653);box-shadow:0 3px 12px rgba(13,45,31,.18);font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif}',
    '.klt-main-return-inner{width:min(1180px,100%);margin:0 auto;display:flex;align-items:center;justify-content:flex-start;min-height:38px}',
    '.klt-main-return-link{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:38px;padding:8px 15px;border:1px solid rgba(238,218,164,.85);border-radius:9px;background:#f0dca5;color:#173c2b;text-decoration:none;font-size:12px;font-weight:850;line-height:1.2;box-shadow:0 2px 5px rgba(0,0,0,.12);-webkit-tap-highlight-color:transparent}',
    '.klt-main-return-link:focus-visible{outline:3px solid #fff;outline-offset:3px}',
    '.klt-main-return-link:active{transform:translateY(1px)}',
    '.klt-main-return-arrow{font-size:19px;line-height:14px;font-weight:700}',
    '@media(prefers-reduced-motion:no-preference){.klt-main-return-link{transition:transform .15s ease,box-shadow .15s ease}.klt-main-return-link:hover{transform:translateY(-1px);box-shadow:0 4px 10px rgba(0,0,0,.17)}}',
    '@media print{.klt-main-return-bar{display:none!important}}'
  ].join('');
  document.head.appendChild(style);
  document.body.insertAdjacentElement('afterbegin', bar);
})();