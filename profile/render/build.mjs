import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateEngineTestCard } from './cards/engine-test.mjs';
import { generateHeaderCard } from './cards/header.mjs';
import { generateAboutCard } from './cards/about.mjs';
import { generateStatsCard } from './cards/stats.mjs';
import { generateLanguagesCard } from './cards/languages.mjs';
import { generateStreakCard } from './cards/streak.mjs';

async function loadConfig() {
  const configPath = path.resolve('profile/config.json');
  const raw = await fs.readFile(configPath, 'utf8');
  return JSON.parse(raw);
}

export async function runBuild() {
  const config = await loadConfig();
  const themes = Object.keys(config.themes);
  const results = [];

  const generators = [
    { filename: 'engine-test.svg', fn: generateEngineTestCard },
    { filename: 'header.svg', fn: generateHeaderCard },
    { filename: 'about.svg', fn: generateAboutCard },
    { filename: 'stats.svg', fn: generateStatsCard },
    { filename: 'languages.svg', fn: generateLanguagesCard },
    { filename: 'streak.svg', fn: generateStreakCard }
  ];

  for (const themeName of themes) {
    const outDir = path.resolve(`profile/cards/${themeName}`);
    await fs.mkdir(outDir, { recursive: true });

    for (const gen of generators) {
      const { svg, meta } = await gen.fn(config, themeName);
      const outFile = path.join(outDir, gen.filename);
      await fs.writeFile(outFile, svg, 'utf8');

      results.push({
        theme: themeName,
        file: path.relative(process.cwd(), outFile).replace(/\\/g, '/'),
        bytes: Buffer.byteLength(svg, 'utf8'),
        meta
      });
    }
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
