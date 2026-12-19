/**
 * Regression check: the HTML boot config must not embed visitor secrets.
 * Run: node scripts/assert-support-public-config.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const php = readFileSync(join(root, 'src/Support/Shortcodes.php'), 'utf8');
const js = readFileSync(join(root, 'resources/public/support/main.tsx'), 'utf8');
const built = readFileSync(join(root, 'build/public/support.js'), 'utf8');

const start = php.indexOf('private static function app_config()');
const end = php.indexOf('private static function session_payload()');
if (start < 0 || end < 0 || end <= start) {
  console.error('Could not find app_config() / session_payload() in Shortcodes.php');
  process.exit(1);
}

const body = php.slice(start, end);
for (const needle of ['user_email', 'wp_create_nonce', 'get_customer_orders']) {
  if (body.includes(needle)) {
    console.error(`app_config() must not include ${needle} (visitor-specific / secret).`);
    process.exit(1);
  }
}

if (!php.includes("wp_ajax_ls_support_session") || !php.includes('function ajax_session')) {
  console.error('Missing ls_support_session AJAX endpoint.');
  process.exit(1);
}

if (!php.includes('function prevent_page_cache') || !php.includes('flying_press_is_cacheable')) {
  console.error('Missing page-cache prevention hooks.');
  process.exit(1);
}

if (!js.includes("ls_support_session") || !js.includes('loadSession')) {
  console.error('main.tsx must load ls_support_session before mount.');
  process.exit(1);
}

if (!built.includes('ls_support_session')) {
  console.error('build/public/support.js is missing ls_support_session — run npm run build.');
  process.exit(1);
}

console.log('Support public config assertions passed.');
