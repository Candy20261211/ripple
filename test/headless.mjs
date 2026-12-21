// headless self-check: run the real bundle against a fake DOM, no browser needed.
// usage: node test/headless.mjs <bundle.js> [--expect=TEXT]
import fs from 'node:fs';
import path from 'node:path';

const bundlePath = process.argv[2];
const expect = (process.argv.find((a) => a.startsWith('--expect=')) || '').slice(9);

const els = new Map();
function mkEl(id) {
  const el = {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    placeholder: '',
    hidden: false,
    dataset: {},
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {},
    appendChild() {},
    setAttribute() {},
    closest: () => null,
    querySelectorAll: () => [],
  };
  return el;
}
const getEl = (id) => {
  if (!els.has(id)) els.set(id, mkEl(id));
  return els.get(id);
};

globalThis.document = {
  getElementById: getEl,
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener() {},
  createElement: (t) => mkEl(t),
  documentElement: { lang: 'en' },
};
globalThis.window = globalThis;
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.URLSearchParams = URLSearchParams;
globalThis.navigator = { language: 'en-US', languages: ['en-US'] };
if (process.env.RIPPLE_SAMPLE) {
  globalThis.__RIPPLE_SAMPLE__ = JSON.parse(fs.readFileSync(process.env.RIPPLE_SAMPLE, 'utf8'));
}

const code = fs.readFileSync(bundlePath, 'utf8');
// the bundles are plain iife; evaluate them in this context
const fn = new Function('globalThis', code);
fn(globalThis);

await new Promise((r) => setTimeout(r, 400));

const dump = [...els.entries()].map(([k, v]) => `${k}: ${(v.innerHTML || v.textContent || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`);
console.log(dump.join('\n'));
const all = [...els.values()].map((v) => (v.innerHTML || '') + (v.textContent || '')).join('\n');
if (expect) {
  const ok = all.includes(expect);
  console.log(ok ? `\nPASS: found "${expect}"` : `\nFAIL: "${expect}" not found`);
  if (!ok) process.exit(1);
}
