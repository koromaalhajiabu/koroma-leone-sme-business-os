import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const fail = message => { console.error('RELEASE INTEGRITY FAIL:', message); process.exitCode = 1; };
const migrationDir = path.join(root, 'supabase', 'migrations');
const migrations = fs.readdirSync(migrationDir).filter(name => name.endsWith('.sql')).sort();
const byVersion = new Map();

for (const name of migrations) {
  const match = name.match(/^(\d+)_/);
  if (!match) {
    fail('Migration filename has no numeric version prefix: ' + name);
    continue;
  }
  const files = byVersion.get(match[1]) || [];
  files.push(name);
  byVersion.set(match[1], files);
}

// Explicitly document the legacy duplicate labels already present in the repository.
// Do not rename or replay these SQL-Editor migrations automatically: first reconcile
// each file with the live Supabase migration history and its actual schema effects.
const legacyDuplicates = new Map([
  ['022', ['022_public_league_directory.sql', '022_public_leagues_directory.sql']],
  ['026', ['026_automatic_seven_day_business_trial.sql', '026_seven_day_professional_trial.sql']],
  ['046', ['046_independent_device_services_platform.sql', '046_integrated_missing_capabilities.sql']],
  ['047', ['047_device_services_catalogue_drafts.sql', '047_expansion_integrity_and_module_seeding.sql']],
  ['055', ['055_affiliate_marketing_foundation.sql', '055_hr_loyalty_workflows.sql']],
  ['056', ['056_affiliate_security_workflows.sql', '056_employee_attendance_register.sql']],
  ['057', ['057_affiliate_active_membership_rls.sql', '057_attendance_policy_roles.sql']],
  ['058', ['058_harden_device_service_financial_view.sql', '058_verified_affiliate_sale_commissions.sql']],
  ['059', ['059_external_affiliate_networks.sql', '059_restrict_platform_and_transaction_rpc_grants.sql']],
]);

for (const [version, names] of byVersion) {
  if (names.length < 2) continue;
  const expected = legacyDuplicates.get(version);
  if (!expected || [...names].sort().join('|') !== [...expected].sort().join('|')) {
    fail('Unexpected duplicate migration version ' + version + ': ' + names.join(', '));
  } else {
    console.warn('LEGACY MIGRATION COLLISION (manual migration-history review required): ' + version + ' — ' + names.join(', '));
  }
}
for (const [version, expected] of legacyDuplicates) {
  const actual = byVersion.get(version) || [];
  if (actual.length !== expected.length || [...actual].sort().join('|') !== [...expected].sort().join('|')) {
    fail('Legacy migration collision changed unexpectedly for version ' + version);
  }
}

try {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  if (!manifest.start_url || !manifest.scope || manifest.display !== 'standalone') {
    fail('PWA manifest is missing a valid start_url, scope or standalone display mode');
  }
  for (const icon of manifest.icons || []) {
    const iconSourcePath = icon.src.split(/[?#]/, 1)[0].replace(/^\.\//, '');
    const iconPath = path.resolve(root, iconSourcePath);
    if (!iconPath.startsWith(root + path.sep) || !fs.existsSync(iconPath)) {
      fail('PWA icon is missing or outside the repository: ' + icon.src);
    }
  }
} catch (error) {
  fail('PWA manifest is not valid JSON: ' + error.message);
}

const frontendFiles = fs.readdirSync(root)
  .filter(name => /\.(js|html)$/i.test(name))
  .map(name => path.join(root, name));
for (const file of frontendFiles) {
  const source = fs.readFileSync(file, 'utf8');
  if (/SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"`]/i.test(source)
      || /service_role\s*[:=]\s*['"`]eyJ/i.test(source)) {
    fail('Possible Supabase service-role secret embedded in browser source: ' + path.basename(file));
  }
}

const activity = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/whitelion/sme/MainActivity.java'), 'utf8');
if (!activity.includes('WebViewAssetLoader') || !activity.includes('APP_ASSET_URL')
    || /webView\.loadUrl\(APP_URL\)/.test(activity)) {
  fail('Android app must load its bundled local application shell through WebViewAssetLoader');
}
const actionCentre = fs.readFileSync(path.join(root, 'action-centre.js'), 'utf8');
if (!actionCentre.includes('actorLabel')) {
  fail('Executive Action Centre audit history must display actor labels');
}

// Keep critical runtime script versions aligned between the live HTML and offline app shell.
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const scriptRefs = [...indexHtml.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
const criticalScripts = ['cloud.js', 'operations.js', 'audit-trail.js', 'health-reliability.js', 'subscription-notifications.js'];
for (const name of criticalScripts) {
  const ref = scriptRefs.find(src => src.startsWith('./' + name + '?v='));
  if (!ref) {
    fail('Critical application script is not referenced by index.html: ' + name);
    continue;
  }
  if (!serviceWorker.includes("'" + ref + "'") && !serviceWorker.includes('"' + ref + '"')) {
    fail('Service-worker app shell does not precache the current index.html asset version: ' + ref);
  }
  if (!fs.existsSync(path.join(root, name))) fail('Critical application script is missing from the repository: ' + name);
}
const manifestMatch = indexHtml.match(/<link\b(?=[^>]*\brel=["']manifest["'])[^>]*\bhref=["']([^"']+)["']/i);
if (manifestMatch) {
  const manifestRef = manifestMatch[1].startsWith('./') ? manifestMatch[1] : './' + manifestMatch[1];
  if (!serviceWorker.includes("'" + manifestRef + "'") && !serviceWorker.includes('"' + manifestRef + '"')) {
    fail('Service-worker app shell does not precache the manifest version referenced by index.html: ' + manifestRef);
  }
}
if (!process.exitCode) {');
  const match = indexHtml.match(new RegExp('<script[^>]+src=["\\\\']\\\\./' + escaped + '\\\\?v=([^&"\\\\']+)["\\\\']'));
  if (!match) {
    fail('Critical application script is not referenced by index.html: ' + name);
    continue;
  }
  const expected = './' + name + '?v=' + match[1];
  if (!serviceWorker.includes("'" + expected + "'") && !serviceWorker.includes('"' + expected + '"')) {
    fail('Service-worker app shell does not precache the current index.html asset version: ' + expected);
  }
  if (!fs.existsSync(path.join(root, name))) fail('Critical application script is missing from the repository: ' + name);
}
const htmlManifest = (indexHtml.match(/<link[^>]+rel=["']manifest["'][^>]+href=["']([^"']+)["']/i) || [])[1];
if (htmlManifest) {
  const swManifest = htmlManifest.replace(/^\\.\\//, '');
  if (!serviceWorker.includes("'./" + swManifest + "'") && !serviceWorker.includes('"./' + swManifest + '"')) {
    fail('Service-worker app shell does not precache the manifest version referenced by index.html: ' + htmlManifest);
  }
}

if (!process.exitCode) {
  console.log('Release integrity checks passed. All known legacy migration collisions remain explicitly allowlisted for manual-history review.');
}
