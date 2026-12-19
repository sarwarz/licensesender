/**
 * Fail if first-party PHP still calls WordPress 7.2-deprecated (or removed) APIs.
 * Run: node scripts/assert-wp72-compat.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = join(root, 'src');

/** @see https://make.wordpress.org/core/2026/11/20/wordpress-7-2-field-guide/ */
const forbidden = [
  'wp_start_cross_origin_isolation_output_buffer',
  'wp_add_crossorigin_attributes',
  '_truncate_post_slug',
  'script_concat_settings',
  'compression_test',
  'wp_ajax_wp_compression_test',
  'wp_kses_html_error',
  '_print_scripts',
  '_print_styles',
  'spl_object_hash',
  'FILTER_SANITIZE_STRING',
  'create_function(',
  'get_page_by_title(',
  'like_escape(',
  'wp_convert_bytes_to_hr(',
  'force_ssl_login(',
  'add_object_page(',
  'add_utility_page(',
  'get_users_of_blog(',
  'wp_get_sites(',
  'wp_specialchars(',
  'attribute_escape(',
  'clean_url(',
  'screen_icon(',
  'wp_load_image(',
  'image_resize(',
];

function walk(dir) {
  /** @type {string[]} */
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      files.push(...walk(path));
    } else if (name.endsWith('.php')) {
      files.push(path);
    }
  }
  return files;
}

const hits = [];
for (const file of walk(srcRoot)) {
  const text = readFileSync(file, 'utf8');
  for (const needle of forbidden) {
    if (text.includes(needle)) {
      hits.push(`${relative(root, file)}: ${needle}`);
    }
  }
}

const header = readFileSync(join(root, 'licensesender.php'), 'utf8');
if (!/Tested up to:\s*7\.2/.test(header)) {
  hits.push('licensesender.php: missing "Tested up to: 7.2"');
}
if (!header.includes("declare_compatibility( 'cart_checkout_blocks'")) {
  hits.push('licensesender.php: missing cart_checkout_blocks compatibility declaration');
}

if (hits.length) {
  console.error('WordPress 7.2 compatibility assertions failed:\n' + hits.map((h) => ` - ${h}`).join('\n'));
  process.exit(1);
}

console.log('WordPress 7.2 compatibility assertions passed.');
