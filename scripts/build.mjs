import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(projectRoot, 'dist');
const publicAssets = [
  '_headers',
  'app.js',
  'apple-touch-icon.png',
  'favicon.png',
  'icon-192.png',
  'icon-512.png',
  'index.html',
  'manifest.webmanifest',
  'sketch.js',
  'style.css',
  'sw.js',
  'vendor',
];

await rm(outputDirectory, { force: true, recursive: true });
await mkdir(outputDirectory, { recursive: true });

for (const asset of publicAssets) {
  await cp(
    path.join(projectRoot, asset),
    path.join(outputDirectory, asset),
    { recursive: true },
  );
}

console.log(`Prepared ${publicAssets.length} LineUp assets in ${outputDirectory}`);
