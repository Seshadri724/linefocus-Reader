#!/usr/bin/env node
/**
 * Zero-dependency Node.js verification runner for offline environments.
 * Executes src/layout/*.ts directly against fixtures/extracted-items.json
 * and fixtures/ground-truth.json and reports real accuracy and timing metrics.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve(process.cwd());
const extracted = JSON.parse(
  readFileSync(resolve(ROOT, 'fixtures/extracted-items.json'), 'utf-8'),
);
const groundTruth = JSON.parse(
  readFileSync(resolve(ROOT, 'fixtures/ground-truth.json'), 'utf-8'),
);

function stripTypesAndLoad(relPath, exportsMap = {}) {
  const fullPath = resolve(ROOT, relPath);
  let code = readFileSync(fullPath, 'utf-8');

  // Remove import type statements
  code = code.replace(/import\s+type\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];?/g, '');
  // Rewrite value imports
  code = code.replace(
    /import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g,
    (_, names, spec) => {
      const cleanNames = names
        .split(',')
        .map((n) => n.trim())
        .filter((n) => n && !n.startsWith('type '))
        .join(', ');
      return cleanNames ? `const { ${cleanNames} } = __deps[${JSON.stringify(spec)}];` : '';
    },
  );
  // Remove interface declarations
  code = code.replace(/(?:export\s+)?interface\s+\w+[\s\S]*?\n\}/g, '');

  const exported = [];
  code = code.replace(/export\s+function\s+(\w+)/g, (_, fn) => {
    exported.push(fn);
    return `function ${fn}`;
  });

  // Strip return types on function declarations
  code = code.replace(/\)\s*:\s*\{[^{}]+\}\s*\{/g, ') {');
  code = code.replace(/\)\s*:\s*[A-Za-z0-9_<>\[\]\s|]+\s*\{/g, ') {');

  // Strip parameter type annotations inside function signatures
  code = code.replace(
    /(function\s+\w+\s*\()([^)]*)(\))/g,
    (_, head, params, tail) => {
      const cleanParams = params
        .split(',')
        .map((p) => {
          const trimmed = p.trim();
          if (!trimmed) return '';
          // Keep default values: `foo: boolean = false` -> `foo = false`
          return trimmed.replace(/^(\w+)\s*:\s*[^=]+(=.*)?$/, '$1$2');
        })
        .join(', ');
      return `${head}${cleanParams}${tail}`;
    },
  );

  // Strip generic Array<{...}> annotations first, then simple variable annotations
  code = code.replace(/^(\s*(?:const|let|var)\s+\w+)\s*:\s*Array<[^>]+>(?=\s*=)/gm, '$1');
  code = code.replace(
    /^(\s*(?:const|let|var)\s+\w+)\s*:\s*[^=;\n]+(?=\s*[=;])/gm,
    '$1',
  );
  // Strip non-null assertions `foo!` (not `!=` or `!foo`)
  code = code.replace(/([A-Za-z0-9_\]])!(?![=])/g, '$1');

  const wrapped = `(function(__deps) {\n${code}\nreturn { ${exported.join(', ')} };\n})`;
  const fn = vm.runInThisContext(wrapped, { filename: fullPath });
  return fn(exportsMap);
}

const normalizeMod = stripTypesAndLoad('src/layout/normalize.ts');
const reliabilityMod = stripTypesAndLoad('src/layout/reliability.ts');
const detectorMod = stripTypesAndLoad('src/layout/lineDetector.ts', {
  './normalize.ts': normalizeMod,
  './reliability.ts': reliabilityMod,
});

const { detectPageLines } = detectorMod;

// 1. Accuracy check on single-column book fixture
let totalLines = 0;
let exactMatches = 0;
const t0 = performance.now();

for (let i = 0; i < groundTruth.singleColumnBook.length; i++) {
  const gtPage = groundTruth.singleColumnBook[i];
  const rawPage = extracted.singleColumnBook[i];
  const layout = detectPageLines({
    ...rawPage,
    hasVisualContent: rawPage.items.length > 0,
  });

  assert.equal(
    layout.reliability.reason,
    gtPage.reason,
    `Page ${gtPage.pageNumber} reliability mismatch`,
  );
  assert.equal(
    layout.lines.length,
    gtPage.lines.length,
    `Page ${gtPage.pageNumber} line count mismatch (got ${layout.lines.length}, expected ${gtPage.lines.length})`,
  );

  for (let j = 0; j < gtPage.lines.length; j++) {
    totalLines += 1;
    const exp = gtPage.lines[j];
    const act = layout.lines[j];
    const ok =
      act.text === exp.text &&
      act.role === exp.role &&
      act.navigable === exp.navigable;
    if (ok) {
      exactMatches += 1;
    } else {
      console.error(`Mismatch P${gtPage.pageNumber} L${j}:`, { exp, act });
    }
  }
}

const detectMs = performance.now() - t0;
const accuracyPct = (exactMatches / totalLines) * 100;
console.log(
  `Single-column accuracy: ${exactMatches}/${totalLines} (${accuracyPct.toFixed(2)}%) in ${detectMs.toFixed(2)} ms`,
);
assert.ok(accuracyPct >= 98, `Accuracy ${accuracyPct}% below 98% target`);

// 2. Edge-case reliability checks
const p1TwoCol = detectPageLines({ ...extracted.edgeCases[0], hasVisualContent: true });
assert.equal(p1TwoCol.reliability.reason, 'multi-column');

const p2Table = detectPageLines({ ...extracted.edgeCases[1], hasVisualContent: true });
assert.equal(p2Table.reliability.reason, 'table');

const p3Landscape = detectPageLines({ ...extracted.edgeCases[2], hasVisualContent: true });
assert.equal(p3Landscape.reliability.reason, 'ok');
assert.equal(p3Landscape.lines.length, 3);

const p5Scanned = detectPageLines({ ...extracted.edgeCases[4], hasVisualContent: true });
assert.equal(p5Scanned.reliability.reason, 'scanned');

const p5Blank = detectPageLines({ ...extracted.edgeCases[4], hasVisualContent: false });
assert.equal(p5Blank.reliability.reason, 'blank');

const rtlLayout = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    {
      str: 'مرحبا بكم في هذا الكتاب',
      dir: 'rtl',
      width: 200,
      height: 12,
      transform: [12, 0, 0, 12, 320, 700],
    },
  ],
});
assert.equal(rtlLayout.reliability.reason, 'rtl');

console.log('Edge-case reliability checks: 6/6 passed (multi-column, table, landscape, scanned, blank, rtl)');
