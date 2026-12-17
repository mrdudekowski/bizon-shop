import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Local pilot only: public GETs, in-memory originals, temporary preview files.
const require = createRequire(new URL('../backend-app/package.json', import.meta.url));
const sharp = require('sharp');
const baselinePath = process.argv[2];
const outputPath = process.argv[3];
if (!baselinePath || !outputPath) throw new Error('Usage: node scripts/auditImageVariants.mjs baseline.json report.json');
const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
const directory = await mkdtemp(path.join(tmpdir(), 'bizon-image-pilot-'));
const homeResponse = await fetch(new URL('/', baseline.origin), { signal: AbortSignal.timeout(30000), redirect: 'error' });
if (!homeResponse.ok) throw new Error(`Homepage HTTP ${homeResponse.status}`);
const homeHtml = await homeResponse.text();
const imagePaths = new Set([...homeHtml.matchAll(/<img\b[^>]*\bsrc="([^"]+)"[^>]*>/g)].map(match => match[1]));
const files = baseline.media.filter(f => f.mimeType === 'image/png' && imagePaths.has(f.path)).slice(0, 3);
if (files.length !== 3) throw new Error('Expected three homepage PNG image elements; recheck the baseline');
const observations = [];
for (const item of files) {
  if (!/^\/snapshot-media\/[a-f0-9]{64}\.png$/.test(item.path)) throw new Error('Unexpected media path');
  const response = await fetch(new URL(item.path, baseline.origin), { signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  const hash = createHash('sha256').update(body).digest('hex');
  if (!item.path.includes(hash) || body.length !== item.byteSize) throw new Error('Public media differs from baseline');
  const metadata = await sharp(body).metadata();
  const variants = [];
  for (const edge of [640, 1280, 1600]) {
    const bytes = await sharp(body).rotate().resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
    const meta = await sharp(bytes).metadata();
    const preview = path.join(directory, `${hash}-${edge}.webp`);
    await writeFile(preview, bytes);
    variants.push({ edge, bytes: bytes.length, width: meta.width, height: meta.height, hasAlpha: meta.hasAlpha, preview });
  }
  observations.push({ sourceKey: item.sourceKey, sourceBytes: body.length, width: metadata.width, height: metadata.height, hasAlpha: metadata.hasAlpha, variants });
}
await writeFile(outputPath, JSON.stringify({ measuredAt: new Date().toISOString(), note: 'Local pilot. No storage or database changes. Visual approval and usage-specific sizing still required.', observations }, null, 2) + '\n');
console.log(JSON.stringify({ outputPath, directory, observations }));
