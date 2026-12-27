import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('maintenance-site');
const CONTACT_API = 'https://gracz-contact-api.onrender.com';
const errors = [];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

const htmlFiles = walk(ROOT).filter(file => file.endsWith('.html'));
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const rel = path.relative(process.cwd(), file).replaceAll('\\', '/');
  const match = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);

  if (!match) {
    errors.push(`${rel}: missing CSP meta tag`);
    continue;
  }

  const policy = match[1];
  const standaloneContact = rel === 'maintenance-site/kontakt/index.html';
  const selfOnlyScripts = standaloneContact || rel === 'maintenance-site/newsletter/index.html' ||
    rel === 'maintenance-site/szybki-start/index.html';
  for (const required of [
    "default-src 'none'",
    selfOnlyScripts ? "script-src 'self'" : "script-src 'self' https://www.googletagmanager.com",
    "style-src 'self'",
    "font-src 'self'",
    "base-uri 'none'",
    rel === 'maintenance-site/systemadmin/index.html'
      ? "form-action 'self' https://gracz-contact-api.onrender.com"
      : "form-action 'none'",
    "object-src 'none'"
  ]) {
    if (!policy.includes(required)) {
      errors.push(`${rel}: CSP missing required directive: ${required}`);
    }
  }

  if (selfOnlyScripts) {
    const script = policy.split(';').map(value => value.trim()).find(value => value.startsWith('script-src '));
    if (script !== "script-src 'self'") errors.push(`${rel}: standalone form must forbid third-party scripts`);
  }

  const hasContactUi =
    standaloneContact ||
    html.includes('data-modal="contact"') ||
    html.includes('data-contact-modal-style') ||
    html.includes('/assets/contact-modal.css');

  const connectDirective = policy
    .split(';')
    .map(part => part.trim())
    .find(part => part === 'connect-src' || part.startsWith('connect-src '));
  const connectSources = connectDirective ? connectDirective.split(/\s+/).slice(1) : [];

  if (hasContactUi && !connectSources.some(source => source === CONTACT_API)) {
    errors.push(`${rel}: contact UI present but CSP connect-src does not allow ${CONTACT_API}`);
  }

  if (/script-src[^;]*\*/.test(policy) || /default-src[^;]*\*/.test(policy)) {
    errors.push(`${rel}: wildcard detected in script/default CSP directive`);
  }
}

const renderYaml = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
const expectedHeaders = new Map([
  ['Strict-Transport-Security', 'max-age=31536000'],
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()']
]);

for (const [name, value] of expectedHeaders) {
  if (!renderYaml.includes(`name: ${name}`) || !renderYaml.includes(`value: ${value}`) && !renderYaml.includes(`value: "${value}"`)) {
    errors.push(`maintenance-site/render.yaml: missing or unexpected ${name} header`);
  }
}

if (!renderYaml.includes('name: Content-Security-Policy')) {
  errors.push('maintenance-site/render.yaml: missing Content-Security-Policy response header');
}
// Only the fixed HTTPS OWNER backend is a permitted form POST target.
// Every other HTML page retains form-action 'none' in its own CSP meta.
if (!renderYaml.includes("form-action 'self' https://gracz-contact-api.onrender.com;")) {
  errors.push('maintenance-site/render.yaml: OWNER form action must allow only exact backend origin');
}
if (renderYaml.includes("form-action *")) {
  errors.push('maintenance-site/render.yaml: wildcard form destinations are prohibited');
}
if (!renderYaml.includes("frame-ancestors 'none'")) {
  errors.push("maintenance-site/render.yaml: response CSP must include frame-ancestors 'none'");
}
const renderCspMatch = renderYaml.match(/name: Content-Security-Policy\s+value: "([^"]+)"/);
if (!renderCspMatch) {
  errors.push('maintenance-site/render.yaml: unable to parse Content-Security-Policy header value');
} else {
  const renderConnectDirective = renderCspMatch[1]
    .split(';')
    .map(part => part.trim())
    .find(part => part === 'connect-src' || part.startsWith('connect-src '));
  const renderConnectSources = renderConnectDirective ? renderConnectDirective.split(/\s+/).slice(1) : [];
  if (!renderConnectSources.some(source => source === CONTACT_API)) {
    errors.push('maintenance-site/render.yaml: response CSP missing exact contact API source in connect-src');
  }
}

if (errors.length) {
  console.error('Security headers/CSP gate failed:');
  for (const error of errors) console.error('- ' + error);
  process.exit(1);
}

console.log(`Security headers/CSP gate passed for ${htmlFiles.length} HTML files.`);
