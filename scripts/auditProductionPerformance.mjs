import { writeFile } from 'node:fs/promises';

// Read-only public HTTP baseline. Never loads credentials or calls admin APIs.
const origin = new URL(process.argv[2] ?? 'https://mrdudekowski-bizon-shop-931a.twc1.net');
const output = process.argv[3];
if (origin.protocol !== 'https:' || origin.username || origin.password) throw new Error('Expected public HTTPS origin');
async function read(path) {
  const start = performance.now();
  const response = await fetch(new URL(path, origin), { headers: { 'Accept-Encoding': 'gzip, br', 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(30000), redirect: 'error' });
  const body = await response.text();
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return { body, observation: { path, status: response.status, decodedBytes: Buffer.byteLength(body), elapsedMs: Math.round(performance.now() - start), contentLength: response.headers.get('content-length'), encoding: response.headers.get('content-encoding'), cacheControl: response.headers.get('cache-control'), lastModified: response.headers.get('last-modified') } };
}
const pages = [];
for (const path of ['/', '/tire-iq/', '/models/', '/shop/']) pages.push(await read(path));
const marker = JSON.parse((await read('/content-revision.json')).body);
const manifest = JSON.parse((await read('/media-manifest.json')).body);
if (manifest.schema !== 1 || !Array.isArray(manifest.files) || manifest.revision !== marker.revision) throw new Error('Manifest/revision mismatch');
const media = manifest.files.map(({ path, sourceKey, mimeType, byteSize }) => {
  if (!Number.isSafeInteger(byteSize) || byteSize < 0) throw new Error('Invalid manifest byteSize');
  return { path, sourceKey, mimeType, byteSize, routes: pages.filter(p => p.body.includes(path)).map(p => p.observation.path) };
});
const byMime = {};
for (const file of media) {
  byMime[file.mimeType] ??= { count: 0, bytes: 0 };
  byMime[file.mimeType].count++;
  byMime[file.mimeType].bytes += file.byteSize;
}
const report = { measuredAt: new Date().toISOString(), origin: origin.origin, timingNote: 'Single sequential samples; decodedBytes is not wire transfer size. Route matches include serialized page data, not proof of browser download.', marker, pages: pages.map(p => p.observation), byMime, totalMediaBytes: media.reduce((n, f) => n + f.byteSize, 0), media: media.sort((a,b) => b.byteSize-a.byteSize) };
const json = JSON.stringify(report, null, 2) + '\n';
if (output) await writeFile(output, json);
else process.stdout.write(json);
if (output) console.log(JSON.stringify({ output, pages: report.pages.length, media: media.length, bytes: report.totalMediaBytes, byMime }));
