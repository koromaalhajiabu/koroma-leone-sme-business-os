/* Koroma Leone Tech — return from standalone product portals to the official public website. */
(function () {
  'use strict';
  if (document.getElementById('klt-main-return-bar')) return;
  if (!document.body) return;
  var bar=document.createElement('nav');
  bar.id='klt-main-return-bar';
  bar.setAttribute('aria-label','Koroma Leone Tech website navigation');
  var link=document.createElement('a');
  link.href='https://koromaalhajiabu.github.io/';
  link.className='klt-main-return-link';
  link.setAttribute('aria-label','Back to the Koroma Leone Tech public website');
  link.textContent='← Koroma Leone Tech Website';
  var style=document.createElement('style');
  style.textContent='.klt-main-return-bar{position:sticky;top:0;z-index:2147483000;width:100%;padding:calc(7px + env(safe-area-inset-top,0px)) 12px 7px;background:linear-gradient(105deg,#075b3c,#087653);box-shadow:0 3px 12px rgba(13,45,31,.18);font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif}.klt-main-return-link{display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:8px 15px;border:1px solid rgba(238,218,164,.85);border-radius:9px;background:#f0dca5;color:#173c2b;text-decoration:none;font-size:12px;font-weight:850;line-height:1.2;box-shadow:0 2px 5px rgba(0,0,0,.12)}.klt-main-return-link:focus-visible{outline:3px solid #fff;outline-offset:3px}@media print{.klt-main-return-bar{display:none!important}}';
  bar.className='klt-main-return-bar';
  bar.appendChild(link);
  document.head.appendChild(style);
  document.body.insertAdjacentElement('afterbegin',bar);
})();