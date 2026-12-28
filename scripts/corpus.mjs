#!/usr/bin/env node
/**
 * Real-World PDF Corpus Harness
 *
 * Downloads curated public-domain / CC PDFs into .corpus-cache/, runs the
 * single-source-of-truth src/layout detector via pdfjs-dist v6, verifies
 * property invariants, and only writes docs/COMPATIBILITY.md when at least
 * one document succeeds (never overwrites compatibility docs on total failure).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';

const CACHE_DIR = resolve(process.cwd(), '.corpus-cache');
const OUT_MD = resolve(process.cwd(), 'docs/COMPATIBILITY.md');

const CORPUS = [
  // Single-column LaTeX, math & ML papers
  { id: 'arxiv-attention', title: 'Attention Is All You Need (arXiv:1706.03762)', category: 'Single-column LaTeX / author grid / math', url: 'https://arxiv.org/pdf/1706.03762.pdf', maxPages: 15 },
  { id: 'arxiv-adam', title: 'Adam: A Method for Stochastic Optimization (arXiv:1412.6980)', category: 'Single-column LaTeX / algorithms', url: 'https://arxiv.org/pdf/1412.6980.pdf', maxPages: 15 },
  { id: 'arxiv-lora', title: 'LoRA: Low-Rank Adaptation (arXiv:2106.09685)', category: 'Single-column LaTeX / dense tables', url: 'https://arxiv.org/pdf/2106.09685.pdf', maxPages: 15 },
  { id: 'arxiv-flashattn', title: 'FlashAttention (arXiv:2205.14135)', category: 'Single-column LaTeX / pseudocode & proofs', url: 'https://arxiv.org/pdf/2205.14135.pdf', maxPages: 15 },
  // Two-column IEEE / CVPR / ACL / systems papers
  { id: 'arxiv-resnet', title: 'Deep Residual Learning (arXiv:1512.03385)', category: 'Two-column IEEE/CVPR with floats', url: 'https://arxiv.org/pdf/1512.03385.pdf', maxPages: 12 },
  { id: 'arxiv-bert', title: 'BERT (arXiv:1810.04805)', category: 'Two-column ACL paper / tables', url: 'https://arxiv.org/pdf/1810.04805.pdf', maxPages: 12 },
  { id: 'arxiv-vit', title: 'An Image is Worth 16x16 Words (arXiv:2010.11929)', category: 'Single-column ICLR / figures', url: 'https://arxiv.org/pdf/2010.11929.pdf', maxPages: 12 },
  { id: 'arxiv-raft', title: 'In Search of an Understandable Consensus Algorithm (Raft)', category: 'Two-column USENIX systems paper', url: 'https://raft.github.io/raft.pdf', maxPages: 16 },
  { id: 'arxiv-mapreduce', title: 'MapReduce (OSDI 2004)', category: 'Two-column systems paper with code', url: 'https://static.googleusercontent.com/media/research.google.com/en//archive/mapreduce-osdi04.pdf', maxPages: 13 },
  // Technical specs & code-heavy docs (IETF RFCs)
  { id: 'rfc-http3', title: 'RFC 9114 — HTTP/3', category: 'Single-column technical spec', url: 'https://www.rfc-editor.org/rfc/rfc9114.pdf', maxPages: 20 },
  { id: 'rfc-tls13', title: 'RFC 8446 — TLS 1.3', category: 'Dense spec with ASCII diagrams', url: 'https://www.rfc-editor.org/rfc/rfc8446.pdf', maxPages: 20 },
  { id: 'rfc-json', title: 'RFC 8259 — JSON Data Interchange Format', category: 'Short technical RFC', url: 'https://www.rfc-editor.org/rfc/rfc8259.pdf', maxPages: 16 },
  // Books & long-form prose
  { id: 'progit', title: 'Pro Git (Chacon & Straub, CC BY-NC-SA)', category: 'Code-heavy technical book', url: 'https://github.com/progit/progit2/releases/download/2.1.436/progit.pdf', maxPages: 25 },
  // Legal / government opinions
  { id: 'scotus-sample', title: 'US Supreme Court Slip Opinion (Public Domain)', category: 'Legal prose with footnotes & syllabus', url: 'https://www.supremecourt.gov/opinions/23pdf/22-451_7m58.pdf', maxPages: 20 },
];

async function fetchCachedPdf(entry) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const filePath = resolve(CACHE_DIR, `${entry.id}.pdf`);
  if (existsSync(filePath)) {
    return new Uint8Array(readFileSync(filePath));
  }
  const res = await fetch(entry.url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${entry.url}`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  writeFileSync(filePath, buf);
  return buf;
}

function checkInvariants(layout) {
  const failures = [];
  const seen = new Set();
  for (let i = 0; i < layout.lines.length; i++) {
    const line = layout.lines[i];
    if (line.index !== i) failures.push(`non-monotonic index at ${i}`);
    if (line.box.width <= 0 || line.box.height <= 0) failures.push(`zero-dim box at ${i}`);
    if (
      line.box.x < -1 ||
      line.box.y < -1 ||
      line.box.x + line.box.width > layout.width + 2 ||
      line.box.y + line.box.height > layout.height + 2
    ) {
      failures.push(`out-of-bounds box at ${i}`);
    }
    const key = `${Math.round(line.baselineY)}:${line.text}`;
    if (seen.has(key)) failures.push(`duplicate line at ${i}`);
    seen.add(key);
  }
  return failures;
}

async function main() {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { detectPageLines } = await import('../src/layout/index.ts');

  const rows = [];
  let succeededCount = 0;

  for (const entry of CORPUS) {
    let loadingTask = null;
    try {
      const bytes = await fetchCachedPdf(entry);
      const sha = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
      loadingTask = pdfjsLib.getDocument({
        data: bytes,
        enableScripting: false,
      });
      const doc = await loadingTask.promise;

      const pagesToTest = Math.min(doc.numPages, entry.maxPages);
      let totalLines = 0;
      let invariantFailures = 0;
      const reasons = {};
      const t0 = performance.now();

      for (let p = 1; p <= pagesToTest; p++) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1, rotation: 0 });
        const tc = await page.getTextContent({ includeMarkedContent: false });
        const items = tc.items
          .filter((it) => 'str' in it)
          .map((it) => ({
            str: it.str,
            dir: it.dir,
            width: it.width,
            height: it.height,
            transform: it.transform,
            fontName: it.fontName,
            hasEOL: it.hasEOL,
          }));
        const layout = detectPageLines({
          pageNumber: p,
          width: vp.width,
          height: vp.height,
          rotation: ((page.rotate % 360) + 360) % 360,
          items,
          hasVisualContent: items.length > 0,
        });
        totalLines += layout.lines.length;
        reasons[layout.reliability.reason] =
          (reasons[layout.reliability.reason] || 0) + 1;
        invariantFailures += checkInvariants(layout).length;
      }

      const elapsedMs = (performance.now() - t0).toFixed(1);
      await doc.cleanup(false);
      await loadingTask.destroy();
      succeededCount += 1;

      rows.push(
        `| ${entry.title} (\`${sha}\`) | ${entry.category} | ${pagesToTest}/${doc.numPages} | ${totalLines} | ${invariantFailures} | ${elapsedMs} ms | ${JSON.stringify(reasons)} |`,
      );
    } catch (err) {
      if (loadingTask) {
        try {
          await loadingTask.destroy();
        } catch {
          // ignore
        }
      }
      rows.push(
        `| ${entry.title} | ${entry.category} | Error | — | — | — | ${String(err.message || err)} |`,
      );
    }
  }

  if (succeededCount === 0) {
    console.error(
      'Corpus run failed for all documents; preserving existing docs/COMPATIBILITY.md.',
    );
    process.exit(1);
  }

  const report = [
    '# PDF Compatibility Matrix (Corpus Run)',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '| Document | Category | Pages Tested | Lines Detected | Invariant Failures | Layout Time | Classifications |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');

  writeFileSync(OUT_MD, report, 'utf-8');
  console.log(`Wrote ${OUT_MD} (${succeededCount}/${CORPUS.length} succeeded).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
