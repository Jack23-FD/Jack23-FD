import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateEngineTestCard } from './cards/engine-test.mjs';

async function loadConfig() {
  const configPath = path.resolve('profile/config.json');
  const raw = await fs.readFile(configPath, 'utf8');
  return JSON.parse(raw);
}

export async function runBuild() {
  const config = await loadConfig();
  const themes = Object.keys(config.themes);
  const results = [];

  for (const themeName of themes) {
    const outDir = path.resolve(`profile/cards/${themeName}`);
    await fs.mkdir(outDir, { recursive: true });

    const { svg, meta } = await generateEngineTestCard(config, themeName);
    const outFile = path.join(outDir, 'engine-test.svg');
    await fs.writeFile(outFile, svg, 'utf8');

    results.push({
      theme: themeName,
      file: path.relative(process.cwd(), outFile).replace(/\\/g, '/'),
      bytes: Buffer.byteLength(svg, 'utf8'),
      meta
    });
  }

  return results;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  runBuild()
    .then((results) => {
      console.log('PixelVerse build complete:');
      for (const item of results) {
        console.log(`  - ${item.file} (${item.bytes} bytes, avatar ${item.meta.avatarGridSize}, fallback=${item.meta.avatarUsedFallback})`);
      }
    })
    .catch((err) => {
      console.error('Build failed:', err);
      process.exit(1);
    });
}
