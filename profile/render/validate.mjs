import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

import { createPixelGrid } from './engine/pixel-grid.mjs';
import { processAvatarToPixelGrid } from './engine/pixel-image.mjs';
import { createPixelTextGrid, measurePixelText } from './engine/pixel-text.mjs';
import {
  pixelReveal,
  pixelDissolve,
  pixelWave,
  pixelPulse,
  pixelFlip,
  pixelBuild
} from './engine/pixel-animation.mjs';
import { ANIMATION_PRESETS } from './engine/animation-presets.mjs';
import { generateStableShortHash } from './cards/about.mjs';

function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then((detail) => ({ name, passed: true, detail: detail || 'OK' }))
    .catch((err) => ({ name, passed: false, detail: err.message || String(err) }));
}

export async function runValidation() {
  const configPath = path.resolve('profile/config.json');
  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const checks = [];

  // 1. Config & Themes
  checks.push(await check('config.json & themes', () => {
    for (const name of ['dark', 'light']) {
      const theme = config.themes?.[name];
      if (!theme) throw new Error(`Missing theme: ${name}`);
      if (!Array.isArray(theme.accentShades) || theme.accentShades.length !== 7) {
        throw new Error(`Theme ${name} must define 7 accentShades`);
      }
    }
    return 'dark & light themes with 7 accent shades each';
  }));

  // 2. Dependencies (sharp, simple-icons, subset-font)
  checks.push(await check('dependencies (sharp, simple-icons, subset-font)', () => {
    if (typeof sharp !== 'function') throw new Error('sharp not loaded');
    if (!simpleIcons.siGithub) throw new Error('simple-icons siGithub missing');
    if (typeof subsetFont !== 'function') throw new Error('subset-font not loaded');
    return 'sharp, simple-icons, subset-font loaded';
  }));

  // 3. Pixel Grid deterministic output
  checks.push(await check('pixel-grid deterministic 12x12', () => {
    const g1 = createPixelGrid({ rows: 12, cols: 12, pixelSize: 10, gap: 2 });
    const g2 = createPixelGrid({ rows: 12, cols: 12, pixelSize: 10, gap: 2 });
    if (g1.pixels.length !== 144) throw new Error(`Expected 144 pixels, got ${g1.pixels.length}`);
    if (JSON.stringify(g1) !== JSON.stringify(g2)) throw new Error('Non-deterministic grid output');
    return `144 pixels (${g1.width}x${g1.height})`;
  }));

  // 4. Pixel Image (driven by config.engine.avatarGrid)
  const { rows: imgRows, cols: imgCols } = config.engine.avatarGrid;
  checks.push(await check(`pixel-image ${imgCols}x${imgRows} portrait`, async () => {
    const res = await processAvatarToPixelGrid({
      avatarPath: config.profile.avatarPath,
      fallbackPath: config.profile.avatarFallbackPath,
      rows: imgRows,
      cols: imgCols,
      shades: config.themes.dark.accentShades
    });
    const expected = imgRows * imgCols;
    if (res.pixels.length !== expected) throw new Error(`Expected ${expected} pixels, got ${res.pixels.length}`);
    if (res.representativeColors.length === 0) throw new Error('No representative colors extracted');
    return `${imgCols}x${imgRows} (${res.nonEmptyCount} active pixels, fallback=${res.usedFallbackPattern})`;
  }));

  // 5. Pixel Text JAWAHAR
  checks.push(await check('pixel-text JAWAHAR (5x7)', () => {
    const m = measurePixelText('JAWAHAR', { pixelSize: 6, gap: 1, letterSpacing: 1 });
    const g = createPixelTextGrid('JAWAHAR', { pixelSize: 6, gap: 1, letterSpacing: 1 });
    if (m.rows !== 7 || m.cols !== 41) throw new Error(`Unexpected text grid ${m.cols}x${m.rows}`);
    if (g.activePixels < 50) throw new Error('Too few active text pixels');
    return `${m.cols}x${m.rows} grid (${m.width}x${m.height}px, ${g.activePixels} active pixels)`;
  }));

  // 6. All 6 Animation Generators + Presets
  checks.push(await check('animation engine (6 generators + presets)', () => {
    const sampleGrid = createPixelGrid({ rows: 4, cols: 4, pixelSize: 8, gap: 2 });
    const fns = [pixelReveal, pixelDissolve, pixelWave, pixelPulse, pixelFlip, pixelBuild];
    for (const fn of fns) {
      const anim = fn(sampleGrid, { scopeId: `val-${fn.name}` });
      if (!anim.css.includes('@keyframes') || !anim.css.includes('prefers-reduced-motion')) {
        throw new Error(`${fn.name} missing keyframes or reduced-motion support`);
      }
    }
    const presetCount = Object.keys(ANIMATION_PRESETS).length;
    return `6 generators & ${presetCount} presets verified`;
  }));

  // 7. Generated SVG Cards (engine-test.svg + header.svg)
  for (const themeName of ['dark', 'light']) {
    checks.push(await check(`generated SVG (${themeName}/engine-test.svg)`, async () => {
      const svgPath = path.resolve(`profile/cards/${themeName}/engine-test.svg`);
      const svg = await fs.readFile(svgPath, 'utf8');
      if (!svg.startsWith('<svg ') || !svg.includes('viewBox=')) throw new Error('Invalid SVG root');
      if (!svg.includes('<title') || !svg.includes('<desc')) throw new Error('Missing title/desc');
      if (svg.includes('<script')) throw new Error('SVG must not contain <script>');
      if (!svg.includes('prefers-reduced-motion')) throw new Error('Missing reduced-motion media query');
      if (!svg.includes('reveal') || !svg.includes('wave') || !svg.includes('dissolve')) {
        throw new Error('Missing required animation test sections');
      }
      return `${Buffer.byteLength(svg, 'utf8')} bytes, valid SVG`;
    }));

    checks.push(await check(`generated SVG (${themeName}/header.svg)`, async () => {
      const svgPath = path.resolve(`profile/cards/${themeName}/header.svg`);
      const svg = await fs.readFile(svgPath, 'utf8');
      if (!svg.startsWith('<svg ') || !svg.includes('viewBox="0 0 1280 420"')) throw new Error('Invalid 1280x420 SVG root');
      if (!svg.includes('<title') || !svg.includes('<desc')) throw new Error('Missing title/desc');
      if (svg.includes('<script')) throw new Error('SVG must not contain <script>');
      if (!svg.includes('prefers-reduced-motion')) throw new Error('Missing reduced-motion media query');
      if (!svg.includes('JAWAHAR') || !svg.includes('Software Developer Engineer') || !svg.includes('Coimbatore, India')) {
        throw new Error('Missing developer identity text');
      }
      return `${Buffer.byteLength(svg, 'utf8')} bytes, valid 1280x420 SVG`;
    }));

    checks.push(await check(`generated SVG (${themeName}/about.svg)`, async () => {
      const svgPath = path.resolve(`profile/cards/${themeName}/about.svg`);
      const svg = await fs.readFile(svgPath, 'utf8');
      if (!svg.startsWith('<svg ') || !svg.includes('viewBox="0 0 1280 420"')) throw new Error('Invalid 1280x420 SVG root');
      if (!svg.includes('<title') || !svg.includes('<desc')) throw new Error('Missing title/desc');
      if (svg.includes('<script')) throw new Error('SVG must not contain <script>');
      if (!svg.includes('prefers-reduced-motion')) throw new Error('Missing reduced-motion media query');
      if (!svg.includes('git log --graph --oneline') || !svg.includes('HEAD -&gt; main')) {
        throw new Error('Missing terminal prompt or HEAD -> main indicator');
      }
      const firstMilestone = config.about?.milestones?.[0];
      if (firstMilestone) {
        const expectedHash = generateStableShortHash(firstMilestone);
        if (!svg.includes(expectedHash)) throw new Error(`Missing deterministic hash ${expectedHash}`);
      }
      return `${Buffer.byteLength(svg, 'utf8')} bytes, valid 1280x420 SVG`;
    }));

    for (const card of [
      { file: 'stats.svg', vb: '0 0 630 420' },
      { file: 'languages.svg', vb: '0 0 630 420' },
      { file: 'streak.svg', vb: '0 0 1280 420' }
    ]) {
      checks.push(await check(`generated SVG (${themeName}/${card.file})`, async () => {
        const svgPath = path.resolve(`profile/cards/${themeName}/${card.file}`);
        const svg = await fs.readFile(svgPath, 'utf8');
        if (!svg.startsWith('<svg ') || !svg.includes(`viewBox="${card.vb}"`)) {
          throw new Error(`Invalid ${card.vb} SVG root`);
        }
        if (!svg.includes('<title') || !svg.includes('<desc')) throw new Error('Missing title/desc');
        if (svg.includes('<script')) throw new Error('SVG must not contain <script>');
        if (!svg.includes('prefers-reduced-motion')) throw new Error('Missing reduced-motion media query');
        return `${Buffer.byteLength(svg, 'utf8')} bytes, valid ${card.vb} SVG`;
      }));
    }
  }

  const passed = checks.every((c) => c.passed);
  return {
    passed,
    timestamp: new Date().toISOString(),
    checks
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  runValidation()
    .then((report) => {
      console.log('PixelVerse Validation Report:');
      for (const c of report.checks) {
        const icon = c.passed ? '[PASS]' : '[FAIL]';
        console.log(`  ${icon} ${c.name}: ${c.detail}`);
      }
      if (!report.passed) {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error('Validation error:', err);
      process.exit(1);
    });
}
