#!/usr/bin/env node
/**
 * CI Performance Budget Gate
 * Fails if the initial entry JS bundle exceeds 250 KB gzipped.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST_ASSETS = resolve(process.cwd(), 'dist/assets');
const INITIAL_JS_BUDGET_BYTES = 250 * 1024;

const files = readdirSync(DIST_ASSETS).filter((f) => f.endsWith('.js'));
let entryGzipBytes = 0;

for (const file of files) {
  const full = resolve(DIST_ASSETS, file);
  const raw = readFileSync(full);
  const gz = gzipSync(raw).length;
  const isEntry = file.startsWith('index-');
  console.log(
    `${isEntry ? '[ENTRY]' : '[CHUNK]'} ${file}: ${(statSync(full).size / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gzip`,
  );
  if (isEntry) {
    entryGzipBytes += gz;
  }
}

if (entryGzipBytes > INITIAL_JS_BUDGET_BYTES) {
  console.error(
    `FAIL: Initial JS gzip size ${(entryGzipBytes / 1024).toFixed(1)} KB exceeds 250 KB budget.`,
  );
  process.exit(1);
}

console.log(
  `PASS: Initial JS gzip size ${(entryGzipBytes / 1024).toFixed(1)} KB <= 250 KB budget.`,
);
