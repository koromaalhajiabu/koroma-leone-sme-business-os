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
if (!recovery.includes('AUTH_COMPAT_COLUMNS = {') ||
    !recovery.includes("'audit_log_entries': [") ||
    !recovery.includes("('ip_address', 'varchar')")) {
  fail('Disposable recovery target does not model the current production Auth schema.');
}
for (const table of [
  'audit_log_entries','custom_oauth_providers','flow_state','identities','instances',
  'mfa_amr_claims','mfa_challenges','mfa_factors','mfa_recovery_code_sets',
  'mfa_recovery_codes','oauth_authorizations','oauth_client_states','oauth_clients',
  'oauth_consents','one_time_tokens','refresh_tokens','saml_providers',
  'saml_relay_states','schema_migrations','scim_tokens','scim_users','sessions',
  'sso_domains','sso_providers','users','webauthn_challenges','webauthn_credentials'
]) {
  if (!recovery.includes("'" + table + "': [")) {
    fail('Auth compatibility map is missing a live table: ' + table);
  }
}
if (!recovery.includes('auth.refresh_tokens_id_seq')) fail('Auth refresh-token sequence compatibility is missing.');
const recoveryWorkflow = read('.github/workflows/supabase-local-recovery-drill.yml');
if (!recoveryWorkflow.includes('local-recovery-post-schema.sql') ||
    !recoveryWorkflow.includes('--file "$DB_DIR/schema.sql"') ||
    !recoveryWorkflow.includes('--file "$DB_DIR/data.sql"')) {
  fail('Recovery drill must reapply the compatibility schema after the application schema and before data import.');
}
for (const marker of [
  'RECOVERY_INTEGRITY_WARNING',
  'a2200000-0000-4000-8000-000000000001',
  'a2200000-0000-4000-8000-000000000002',
  'known_fixture_valid IS TRUE',
  'business_industry_modules',
  'chart_of_accounts',
  'platform_business_registration_notifications',
  'outside the exact documented legacy-fixture exception'
]) {
  if (!recoveryWorkflow.includes(marker)) fail('Recovery drill is missing the strict legacy-orphan allowlist check: ' + marker);
}
if (!recovery.includes('STORAGE_COMPAT_COLUMNS = {')) {
  fail('Disposable recovery target is missing the live Storage schema compatibility map.');
}
for (const table of [
  'bucket_lifecycle_states','buckets','buckets_analytics','buckets_vectors',
  'lifecycle_abandoned_artifacts','migrations','objects','s3_multipart_uploads',
  's3_multipart_uploads_parts','vector_indexes'
]) {
  if (!recovery.includes("'" + table + "': [")) {
    fail('Storage compatibility map is missing a live table: ' + table);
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
