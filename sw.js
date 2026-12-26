/* Koroma Leone SME OS — network-first application updates with offline fallback. */
const CACHE_NAME='koroma-leone-sme-v600';;
const APP_SHELL=[
  './',
  './customer-navigation.js?v=1',
  './index.html','./academy.html','./academy.js?v=7','./academy-admin.html','./academy-admin.js?v=8',
  './wassce.html','./wassce.js?v=12','./wassce-admin.html','./wassce-admin.js?v=9', './wassce.webmanifest?v=2','./academy-instructor.html','./academy-certificate.html','./academy-certificate.js?v=1','./academy.webmanifest?v=2','./admission-letter.html','./verify-admission-letter.html','./travel-applicant-portal.html',
  './travel-assistance.html',
  './business-application.html',
  './business-industry-catalog.js?v=4',
  './business-application.js?v=4',
  './business-module-profiles.js?v=5',
  './overview-refresh.css?v=2',
  './klt-visual-2027.css?v=2',
  './education-hub.css?v=1',
  './install.html',
  './pwa-update.js?v=3',
  './release.json',
  './release-dashboard.html',
  './login-premium.css?v=3',
  './workspace-polish.css?v=4',
  './dynamic-themes.css?v=3',
  './dynamic-themes.js?v=2',
  './motion-2026.css?v=2',
  './ui-80-refresh.css?v=2',
  './signature-2026.css?v=1',
  './night-sky.css?v=1',
  './motion-2026.js?v=2',
  './night-sky.js?v=1',
  './school-management.js?v=78',
  './school-analytics.js?v=3',
  './school-academic-intelligence.js?v=3',
  './student-portal.html',
  './student-portal.js?v=6',
  './campus-management.js?v=5',
  './campus-registrar.js?v=5',
  './education-learning-hub.js?v=1',
  './hospital-management.js?v=9',
  './photo-studio.js?v=36',
  './video-editor.js?v=14',
  './municipal-revenue.js?v=12','./municipal-portals.html','./municipal-portals.js?v=9',
  './fcc-epay.html','./fcc-epay.js?v=1',
  './travel-agency.js?v=20',
  './parent-portal.html',
  './admissions-portal.html',
  './teacher-portal.html',
  './teacher-portal.js?v=2',
  './campus-student-portal.html',
  './campus-student-portal.js?v=3',
  './campus-lecturer-portal.html',
  './campus-lecturer-portal.js?v=2',
  './education-teaching-portals.js?v=1',
  './parent-portal.webmanifest?v=3',
  './parent-portal.js?v=6',
  './storefront-admin.js?v=7',
  './delivery-admin.js?v=4',
  './delivery-tracking.html',
  './storefront.html',
  './device-services.html',
  './device-services-public.js?v=1',
  './storefront-public.js?v=4',
  './storefront-customer-tools.js?v=3',
  './manifest.webmanifest?v=53',
  './shared.js?v=2',
  './affiliate-marketing.js?v=4',
  './external-affiliate-networks.js?v=2',
  './platform-referrals.js?v=1',
  './cloud.js?v=105',
  './bookkeeping.js?v=2',
  './bookkeeping.css?v=1',
  './audit-trail.js?v=4',
  './i18n.js?v=42',
  './operations.js?v=34',
  './health-reliability.js?v=14',
  './financial-integrity.js?v=2',
  './documents.js?v=3',
  './phone-unlocking.js?v=2',
  './icons/koroma-leone-tech-crest.svg?v=5',
  './icons/koroma-leone-tech-192.png?v=1',
  './icons/koroma-leone-tech-512.png?v=1',
  './pwa-install.js?v=1',
  './league.js?v=6',
  './slfa-match-operations.js?v=4',
  './football-club-website.js?v=8',
  './football-club-onboarding-admin.js?v=1',
  './football-club-operations-centre.js?v=6',
  './football-platform.html',
  './football-club-apply.html',
  './club-website.html',
  './football-scouting.html',
  './football-scout-recruitment.html',
  './football-clubs.html',
  './football-player-marketplace.html',
  './football-player-network.js?v=1',
  './billing.js?v=23',
  './customer-checkout.html',
  './customer-checkout.js?v=5',
  './subscription-notifications.js?v=4',
  './analytics-charts.js?v=1',
  './executive-intelligence.js?v=3',
  './supplier-intelligence.js?v=2',
  './smart-reorder.js?v=2',
  './action-centre.js?v=4',
  './automation-centre.js?v=2',
  './premium-hr-loyalty.js?v=2',
  './business-growth-centre.js?v=3',
  './customer-retention-centre.js?v=4',
  './premium-experience.js?v=6',
  './dynamic-login.js?v=3',
  './public-leagues.html',
  './public-league.html',
  './public-leagues.webmanifest?v=4',
  './club-apply.html',
  './customer-support/index.html',
  './support-tickets.js?v=2',
  './diagnostics.html',
  './repair.html',
  './runtime-check.html',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async path => {
      try {
        const response = await fetch(path, {cache:'reload'});
        if (response && response.ok) await cache.put(path, response);
      } catch (_) {}
    }));
    // pwa-update.js automatically sends KLT_SKIP_WAITING after this full shell cache pass completes.
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'KLT_SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => (key.startsWith('white-lion-sme-') || key.startsWith('koroma-leone-sme-')) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname.toLowerCase();
  const isAppCode = request.mode === 'navigate' ||
    /\.(html|js|css|webmanifest)$/.test(path);

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (isAppCode) {
      // Always try the deployed version first. Use the cached copy only offline.
      try {
        const fresh = await fetch(request, {cache:'no-store'});
        if (fresh && fresh.ok) {
          await cache.put(request, fresh.clone());
          return fresh;
        }
        if (fresh) return fresh;
      } catch (_) {}
      // Preserve standalone Digital Academy entry points when offline.
      if (request.mode === 'navigate' && /\/academy\.html$/i.test(url.pathname)) {
        const academyPage = await cache.match('./academy.html', {ignoreSearch:true});
        return academyPage || Response.error();
      }
      if (request.mode === 'navigate' && /\/academy-admin\.html$/i.test(url.pathname)) {
        const academyAdminPage = await cache.match('./academy-admin.html', {ignoreSearch:true});
        return academyAdminPage || Response.error();
      }
      // Keep the parent portal on its own entry page, including offline app launches.
      if (request.mode === 'navigate' && /\/parent-portal\.html$/i.test(url.pathname)) {
        const parentPage = await cache.match('./parent-portal.html', {ignoreSearch:true});
        return parentPage || Response.error();
      }
      if (request.mode === 'navigate' && /\/student-portal\.html$/i.test(url.pathname)) {
        const studentPage = await cache.match('./student-portal.html', {ignoreSearch:true});
        return studentPage || Response.error();
      }
      if (request.mode === 'navigate' && /\/teacher-portal\.html$/i.test(url.pathname)) {
        const teacherPage = await cache.match('./teacher-portal.html', {ignoreSearch:true});
        return teacherPage || Response.error();
      }
      if (request.mode === 'navigate' && /\/campus-student-portal\.html$/i.test(url.pathname)) {
        const campusStudentPage = await cache.match('./campus-student-portal.html', {ignoreSearch:true});
        return campusStudentPage || Response.error();
      }
      if (request.mode === 'navigate' && /\/campus-lecturer-portal\.html$/i.test(url.pathname)) {
        const lecturerPage = await cache.match('./campus-lecturer-portal.html', {ignoreSearch:true});
        return lecturerPage || Response.error();
      }
      // Keep the public leagues app on its own entry page, including offline launches.
      if (request.mode === 'navigate' && /\/public-leagues\.html$/i.test(url.pathname)) {
        const publicPage = await cache.match('./public-leagues.html', {ignoreSearch:true});
        return publicPage || Response.error();
      }
      // Keep a club's public website on its own entry page when offline.
      if (request.mode === 'navigate' && /\/club-website\.html$/i.test(url.pathname)) {
        const clubPage = await cache.match('./club-website.html', {ignoreSearch:true});
        return clubPage || Response.error();
      }
      const cached = await cache.match(request) ||
        (request.mode === 'navigate' ? await cache.match('./index.html') : null);
      return cached || Response.error();
    }

    // Static media can be served from cache immediately.
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const fresh = await fetch(request);
      if (fresh && fresh.ok) await cache.put(request, fresh.clone());
      return fresh;
    } catch (_) {
      return Response.error();
    }
  })());
});
