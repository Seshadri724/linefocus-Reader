#!/usr/bin/env node
/**
 * Offline layout accuracy, reliability, property-invariant, and regression
 * verification runner.
 *
 * Uses native TypeScript execution on Node >= 22.6 (including Node 24) with a
 * clean fallback loader for older Node 18 sandboxes.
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

async function loadLayoutEngine() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  // Node 22.6+ / Node 24 executes .ts natively without any regex stripping
  if (major > 22 || (major === 22 && minor >= 6)) {
    try {
      return await import('../src/layout/index.ts');
    } catch {
      // Fall through to legacy loader if experimental-strip-types is disabled
    }
  }

  function stripTypesAndLoad(relPath, exportsMap = {}) {
    const fullPath = resolve(ROOT, relPath);
    let code = readFileSync(fullPath, 'utf-8');
    code = code.replace(/import\s+type\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];?/g, '');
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
    code = code.replace(/(?:export\s+)?interface\s+\w+[\s\S]*?\n\}/g, '');
    code = code.replace(/(?:export\s+)?type\s+\w+\s*=[\s\S]*?;/g, '');
    const exported = [];
    code = code.replace(/export\s+function\s+(\w+)/g, (_, fn) => {
      exported.push(fn);
      return `function ${fn}`;
    });
    code = code.replace(/\)\s*:\s*\{[^{}]+\}\s*\{/g, ') {');
    code = code.replace(/\)\s*:\s*[A-Za-z0-9_<>\[\]\s|]+\s*\{/g, ') {');
    code = code.replace(/(function\s+\w+\s*\()([^)]*)(\))/g, (_, h, p, t) =>
      `${h}${p
        .split(',')
        .map((s) => s.trim().replace(/^(\w+)\s*:\s*[^=]+(=.*)?$/, '$1$2'))
        .join(', ')}${t}`,
    );
    code = code.replace(/^(\s*(?:const|let|var)\s+\w+)\s*:\s*Array<[^>]+>(?=\s*=)/gm, '$1');
    code = code.replace(/^(\s*(?:const|let|var)\s+\w+)\s*:\s*[^=;\n]+(?=\s*[=;])/gm, '$1');
    code = code.replace(/new\s+(Set|Map)<[^>]+>\(/g, 'new $1(');
    code = code.replace(/([A-Za-z0-9_\]])!(?![=])/g, '$1');
    const fn = vm.runInThisContext(
      `(function(__deps) {\n${code}\nreturn { ${exported.join(', ')} };\n})`,
      { filename: fullPath },
    );
    return fn(exportsMap);
  }

  const normalizeMod = stripTypesAndLoad('src/layout/normalize.ts');
  const reliabilityMod = stripTypesAndLoad('src/layout/reliability.ts');
  const xyCutMod = stripTypesAndLoad('src/layout/xyCut.ts');
  const detectorMod = stripTypesAndLoad('src/layout/lineDetector.ts', {
    './normalize.ts': normalizeMod,
    './reliability.ts': reliabilityMod,
    './xyCut.ts': xyCutMod,
  });
  const searchMod = stripTypesAndLoad('src/layout/search.ts');
  return { ...detectorMod, ...searchMod };
}

const { detectPageLines, findCrossLineMatches } = await loadLayoutEngine();

function assertLayoutInvariants(layout) {
  const seenKeys = new Set();
  for (let i = 0; i < layout.lines.length; i++) {
    const line = layout.lines[i];
    assert.equal(line.index, i, 'Line indices must be strictly monotonic');
    assert.ok(line.box.width > 0 && line.box.height > 0, 'No zero-width/zero-height lines');
    assert.ok(line.box.x >= -2 && line.box.y >= -2, 'Line box must stay within page left/top bounds');
    assert.ok(
      line.box.x + line.box.width <= layout.width + 4 &&
        line.box.y + line.box.height <= layout.height + 4,
      'Line box must stay within page right/bottom bounds',
    );
    const key = `${Math.round(line.baselineY)}:${line.text}`;
    assert.ok(!seenKeys.has(key), `Duplicate line detected: ${key}`);
    seenKeys.add(key);
  }
}

// 1. Single-column accuracy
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
  assert.equal(layout.reliability.reason, gtPage.reason);
  assert.equal(layout.lines.length, gtPage.lines.length);
  for (let j = 0; j < gtPage.lines.length; j++) {
    totalLines += 1;
    const exp = gtPage.lines[j];
    const act = layout.lines[j];
    if (act.text === exp.text && act.role === exp.role && act.navigable === exp.navigable) {
      exactMatches += 1;
    }
  }
}
const detectMs = performance.now() - t0;
console.log(
  `Single-column accuracy: ${exactMatches}/${totalLines} (${((exactMatches / totalLines) * 100).toFixed(2)}%) in ${detectMs.toFixed(2)} ms`,
);
assert.equal(exactMatches, totalLines);

// 2. Two-column & edge-case checks
const p1TwoCol = detectPageLines({ ...extracted.edgeCases[0], hasVisualContent: true });
assert.equal(p1TwoCol.reliability.reason, 'ok');
assert.equal(p1TwoCol.columnCount, 2);
assert.equal(p1TwoCol.lines.length, 13);
assert.equal(p1TwoCol.lines[0].column, 'full');
assert.equal(p1TwoCol.lines[1].column, 'left');
assert.equal(p1TwoCol.lines[7].column, 'right');

assert.equal(detectPageLines({ ...extracted.edgeCases[1], hasVisualContent: true }).reliability.reason, 'table');
assert.equal(detectPageLines({ ...extracted.edgeCases[2], hasVisualContent: true }).lines.length, 3);
assert.equal(detectPageLines({ ...extracted.edgeCases[4], hasVisualContent: true }).reliability.reason, 'scanned');
assert.equal(detectPageLines({ ...extracted.edgeCases[4], hasVisualContent: false }).reliability.reason, 'blank');
assert.equal(
  detectPageLines({
    pageNumber: 1,
    width: 612,
    height: 792,
    rotation: 0,
    hasVisualContent: true,
    items: [{ str: 'مرحبا بكم في هذا الكتاب', dir: 'rtl', width: 200, height: 12, transform: [12, 0, 0, 12, 320, 700] }],
  }).reliability.reason,
  'rtl',
);
console.log('Edge-case reliability checks: 6/6 passed');

// 3. Property invariants on all fixture pages
for (const rawPage of [...extracted.singleColumnBook, ...extracted.edgeCases]) {
  assertLayoutInvariants(detectPageLines({ ...rawPage, hasVisualContent: rawPage.items.length > 0 }));
}
console.log('Property-based invariants: 9/9 fixture pages passed');

// 4. Regression: 90-degree rotated page preserves horizontal width > height (no 12x120 swap bug)
const rotated90 = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 90,
  hasVisualContent: true,
  items: [
    // On a 90°-rotated page, upright horizontal text has PDF transform [0, -12, 12, 0, tx, ty]
    { str: 'Rotated horizontal line one', width: 160, height: 12, transform: [0, -12, 12, 0, 100, 700] },
    { str: 'Rotated horizontal line two', width: 160, height: 12, transform: [0, -12, 12, 0, 122, 700] },
  ],
});
assert.equal(rotated90.lines.length, 2);
assert.ok(rotated90.lines[0].box.width > rotated90.lines[0].box.height, 'Rotated horizontal line must keep width > height');
assertLayoutInvariants(rotated90);
console.log('Regression check: 90-degree rotated text keeps horizontal width > height');

// 5. Regression: stray small fragment touching two-column gutter does NOT shatter columns
const strayGutterLayout = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    { str: 'Left col line 1', width: 210, height: 11, transform: [11, 0, 0, 11, 54, 700] },
    { str: 'Left col line 2', width: 210, height: 11, transform: [11, 0, 0, 11, 54, 684] },
    { str: 'Left col line 3', width: 210, height: 11, transform: [11, 0, 0, 11, 54, 668] },
    { str: 'Left col line 4', width: 210, height: 11, transform: [11, 0, 0, 11, 54, 652] },
    // Small overhanging label near gutter (width 30pt, NOT a full-width barrier)
    { str: 'fig.', width: 30, height: 9, transform: [9, 0, 0, 9, 286, 668] },
    { str: 'Right col line 1', width: 210, height: 11, transform: [11, 0, 0, 11, 330, 700] },
    { str: 'Right col line 2', width: 210, height: 11, transform: [11, 0, 0, 11, 330, 684] },
    { str: 'Right col line 3', width: 210, height: 11, transform: [11, 0, 0, 11, 330, 668] },
    { str: 'Right col line 4', width: 210, height: 11, transform: [11, 0, 0, 11, 330, 652] },
  ],
});
assert.equal(strayGutterLayout.columnCount, 2);
assert.equal(strayGutterLayout.lines[0].column, 'left');
assert.equal(strayGutterLayout.lines[3].column, 'left');
assert.equal(strayGutterLayout.lines[4].column, 'right');
assertLayoutInvariants(strayGutterLayout);
console.log('Regression check: Stray gutter fragment does not shatter two-column reading order');

// 6. Regression: multi-line running headers in top margin band are all tagged as header
const multiHeaderLayout = detectPageLines({
  pageNumber: 2,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    { str: 'JOURNAL OF COMPUTING', width: 160, height: 9, transform: [9, 0, 0, 9, 72, 766] },
    { str: 'Vol. 12, No. 4 (2026)', width: 120, height: 9, transform: [9, 0, 0, 9, 72, 752] },
    { str: 'Main body line starts here cleanly.', width: 240, height: 12, transform: [12, 0, 0, 12, 72, 680] },
  ],
});
assert.equal(multiHeaderLayout.lines[0].role, 'header');
assert.equal(multiHeaderLayout.lines[1].role, 'header');
assert.equal(multiHeaderLayout.lines[2].role, 'body');
assert.deepEqual(multiHeaderLayout.navigableLineIndices, [2]);
console.log('Regression check: Multi-line running headers skipped cleanly');

// 7. Smart Auto-Crop contentBounds & Cross-Line Phrase/Hyphen Search verification
const p1Book = detectPageLines({ ...extracted.singleColumnBook[0], hasVisualContent: true });
assert.ok(p1Book.contentBounds !== null, 'contentBounds must be computed');
assert.ok(p1Book.contentBounds.width < p1Book.width * 0.85, 'contentBounds excludes blank side margins');

const crossMatches = findCrossLineMatches(p1Book, 'printed line, pausing only');
assert.equal(crossMatches.length, 1, 'Cross-line wrapped phrase must match');
assert.equal(crossMatches[0].spannedLineIndices.length, 2, 'Cross-line match must highlight both spanned lines');

const hyphenLayout = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    { str: 'Modern trans-', width: 120, height: 12, transform: [12, 0, 0, 12, 72, 700] },
    { str: 'former architectures scale well.', width: 200, height: 12, transform: [12, 0, 0, 12, 72, 682] },
  ],
});
const hyphenMatches = findCrossLineMatches(hyphenLayout, 'transformer architectures');
assert.equal(hyphenMatches.length, 1, 'Hyphenated cross-line word must match');
assert.deepEqual(hyphenMatches[0].spannedLineIndices, [0, 1]);
console.log('Enhancement checks: Smart Auto-Crop contentBounds + cross-line & hyphenated search passed');

// 8. Margin line-number filtering (arXiv review / legal drafts) & Block-aware tagging (code/caption/equation)
const draftWithLineNos = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    // Narrow left-margin line numbers 1..5
    { str: '1', width: 6, height: 9, transform: [9, 0, 0, 9, 24, 700] },
    { str: '2', width: 6, height: 9, transform: [9, 0, 0, 9, 24, 682] },
    { str: '3', width: 6, height: 9, transform: [9, 0, 0, 9, 24, 664] },
    { str: '4', width: 6, height: 9, transform: [9, 0, 0, 9, 24, 646] },
    { str: '5', width: 6, height: 9, transform: [9, 0, 0, 9, 24, 628] },
    // Body lines + 2-line monospace code block
    { str: 'First prose sentence of draft.', width: 200, height: 12, transform: [12, 0, 0, 12, 72, 700] },
    { str: 'Second prose sentence of draft.', width: 200, height: 12, transform: [12, 0, 0, 12, 72, 682] },
    { str: 'const x = compute(a, b);', width: 180, height: 11, fontName: 'Courier', transform: [11, 0, 0, 11, 88, 664] },
    { str: 'return x * 2;', width: 110, height: 11, fontName: 'Courier', transform: [11, 0, 0, 11, 88, 646] },
    { str: 'Figure 2: Latency distribution across pages.', width: 260, height: 10, transform: [10, 0, 0, 10, 72, 628] },
  ],
});
assert.equal(draftWithLineNos.lines.length, 5, 'Margin line numbers must be stripped cleanly');
assert.equal(draftWithLineNos.lines[0].text, 'First prose sentence of draft.');
assert.ok(draftWithLineNos.lines[2].blockId?.startsWith('code-'), 'Code line 1 tagged with code blockId');
assert.equal(draftWithLineNos.lines[2].blockId, draftWithLineNos.lines[3].blockId, 'Contiguous code block shares one blockId');
assert.ok(draftWithLineNos.lines[4].blockId?.startsWith('caption-'), 'Figure caption tagged with caption blockId');
console.log('Enhancement checks: Margin line-number filtering + block-aware code/caption grouping passed');

// 9. XY-Cut 3-column magazine & asymmetric Tufte sidebar layout tests
const threeColLayout = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    // Col 1 (x=36..186)
    { str: 'Column one line 1 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 36, 700] },
    { str: 'Column one line 2 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 36, 684] },
    { str: 'Column one line 3 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 36, 668] },
    { str: 'Column one line 4 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 36, 652] },
    // Col 2 (x=224..374)
    { str: 'Column two line 1 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 224, 700] },
    { str: 'Column two line 2 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 224, 684] },
    { str: 'Column two line 3 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 224, 668] },
    { str: 'Column two line 4 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 224, 652] },
    // Col 3 (x=412..562)
    { str: 'Column three line 1 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 412, 700] },
    { str: 'Column three line 2 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 412, 684] },
    { str: 'Column three line 3 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 412, 668] },
    { str: 'Column three line 4 prose', width: 145, height: 10, transform: [10, 0, 0, 10, 412, 652] },
  ],
});
assert.equal(threeColLayout.columnCount, 3, '3-column magazine must detect columnCount === 3');
assert.equal(threeColLayout.lines[0].column, 'left');
assert.equal(threeColLayout.lines[4].column, 'center');
assert.equal(threeColLayout.lines[8].column, 'right');
assertLayoutInvariants(threeColLayout);

const asymmetricSidebar = detectPageLines({
  pageNumber: 1,
  width: 612,
  height: 792,
  rotation: 0,
  hasVisualContent: true,
  items: [
    // Narrow left sidebar (22% width, x=36..156)
    { str: 'Note 1: See appendix', width: 115, height: 9, transform: [9, 0, 0, 9, 36, 700] },
    { str: 'Note 2: Margin gloss', width: 115, height: 9, transform: [9, 0, 0, 9, 36, 684] },
    { str: 'Note 3: Citation ref', width: 115, height: 9, transform: [9, 0, 0, 9, 36, 668] },
    // Wide main text column (62% width, x=196..560)
    { str: 'Main asymmetric textbook prose line one with generous width.', width: 350, height: 12, transform: [12, 0, 0, 12, 196, 700] },
    { str: 'Main asymmetric textbook prose line two continuing cleanly.', width: 350, height: 12, transform: [12, 0, 0, 12, 196, 682] },
    { str: 'Main asymmetric textbook prose line three in right column.', width: 350, height: 12, transform: [12, 0, 0, 12, 196, 664] },
    { str: 'Main asymmetric textbook prose line four in right column.', width: 350, height: 12, transform: [12, 0, 0, 12, 196, 646] },
  ],
});
assert.equal(asymmetricSidebar.columnCount, 2, 'Asymmetric sidebar + main text must detect columnCount === 2');
assert.equal(asymmetricSidebar.lines[0].column, 'left');
assert.equal(asymmetricSidebar.lines[3].column, 'right');
assertLayoutInvariants(asymmetricSidebar);
console.log('XY-Cut checks: 3-column magazine (left->center->right) + asymmetric sidebar passed');
