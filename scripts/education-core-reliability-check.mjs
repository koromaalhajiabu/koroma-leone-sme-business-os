import fs from 'node:fs';

const read = path => fs.readFileSync(path, 'utf8');
const fail = message => { console.error('EDUCATION RELIABILITY FAIL:', message); process.exitCode = 1; };
const school = read('school-management.js');
const campus = read('campus-management.js');
const analytics = read('school-analytics.js');
const html = read('index.html');
const sw = read('sw.js');
const release = JSON.parse(read('release.json'));
const migration = read('supabase/migrations/20261226093851_education_core_reliability_2.sql');
const recovery = read('scripts/prepare_local_recovery.py');

function loader(source, label) {
  const start = source.indexOf('function loadOne(k)');
  const end = source.indexOf('function load()', start);
  if (start < 0 || end <= start) {
    fail(label + ' loader could not be located.');
    return '';
  }
  return source.slice(start, end);
}

for (const [name, source] of [['school', school], ['campus', campus]]) {
  const code = loader(source, name);
  if (!source.includes('function fetchAllPages(query,pageSize)')) fail(name + ' loader is missing paginated retrieval.');
  if (!source.includes('query.range(offset,offset+pageSize-1)')) fail(name + ' loader is missing bounded PostgREST ranges.');
  if (!code.includes('fetchAllPages(q.order(\'created_at\',{ascending:false}).order(\'id\',{ascending:true}),500)')) {
    fail(name + ' loader is not using a stable 500-row paginated query.');
  }
  if (code.includes('.limit(')) fail(name + ' loader still uses a fixed record cap.');
}
if (!analytics.includes("from('school_curriculum_settings').select('grading_configuration')") ||
    !analytics.includes('grading.pass_mark') || !analytics.includes('hasPassMark')) {
  fail('School analytics must use the configured curriculum pass mark.');
}
if (analytics.includes('Number(x.percentage)>=50') || analytics.includes('50% provisional benchmark')) {
  fail('School analytics still contains the provisional hard-coded 50% pass threshold.');
}
for (const marker of [
  'campus_audit_events',
  'campus_write_audit_event',
  'campus_audit_change',
  'education_prevent_business_reassignment',
  'school_audit_change',
  'drop index if exists public.school_admissions_business_application_number_uidx'
]) {
  if (!migration.includes(marker)) fail('Education SQL migration is missing: ' + marker);
}
if (!recovery.includes('ALTER TABLE auth.audit_log_entries') ||
    !recovery.includes('ADD COLUMN IF NOT EXISTS ip_address varchar')) {
  fail('Disposable recovery target does not model the production Auth audit-log ip_address column.');
}
for (const table of [
  'auth.flow_state','auth.oauth_authorizations','auth.oauth_client_states',
  'auth.oauth_clients','auth.oauth_consents','auth.one_time_tokens',
  'auth.scim_tokens','auth.scim_users','auth.webauthn_challenges',
  'auth.webauthn_credentials'
]) {
  if (!recovery.includes('CREATE TABLE IF NOT EXISTS ' + table)) {
    fail('Disposable recovery target is missing a managed Auth compatibility table: ' + table);
  }
}
const expectedAssets = [
  './school-management.js?v=78',
  './school-analytics.js?v=3',
  './campus-management.js?v=5'
];
for (const asset of expectedAssets) {
  if (!html.includes(asset)) fail('index.html is missing current asset ' + asset);
  if (!sw.includes("'" + asset + "'")) fail('Service worker does not cache current asset ' + asset);
}
const cache = (sw.match(/const CACHE_NAME\s*=\s*['"]([^'"]+)['"]/) || [])[1];
if (!cache || cache !== release.service_worker) fail('Service-worker cache and release.json do not match.');
if (!process.exitCode) console.log('Education core reliability checks passed.');
