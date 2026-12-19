/**
 * Pure SVG + CSS keyframes pixel animation engine (no JavaScript required in SVG).
 * Supports deterministic sequencing, independent card timelines,
 * build/hold/clear/rebuild lifecycles, reduced-motion, and static fallbacks.
 */

function deterministicHash(row, col, seed = 1337) {
  let h = (row * 374761393 + col * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function getDirectionRank(pixel, grid, direction = 'ltr', seed = 1337) {
  const { row, col } = pixel;
  const { rows, cols } = grid;
  const maxRow = Math.max(1, rows - 1);
  const maxCol = Math.max(1, cols - 1);

  switch (direction) {
    case 'rtl':
      return (maxCol - col) + row * 0.25;
    case 'ttb':
      return row + col * 0.25;
    case 'btt':
      return (maxRow - row) + col * 0.25;
    case 'diagonal':
      return row + col;
    case 'center-out': {
      const cx = maxCol / 2;
      const cy = maxRow / 2;
      return Math.hypot(col - cx, row - cy);
    }
    case 'random':
      return deterministicHash(row, col, seed) * (rows + cols);
    case 'ltr':
    default:
      return col + row * 0.25;
  }
}

function computeNormalizedDelays(grid, {
  direction = 'ltr',
  delay = 0,
  delayStep = 24,
  seed = 1337
} = {}) {
  const ranks = grid.pixels.map((p) => getDirectionRank(p, grid, direction, seed));
  const minRank = Math.min(...ranks);
  const maxRank = Math.max(...ranks);
  const span = Math.max(0.0001, maxRank - minRank);

  return grid.pixels.map((_, idx) => {
    const normalized = (ranks[idx] - minRank) / span;
    const ms = Math.round(delay + normalized * Math.max(grid.cols, grid.rows) * delayStep);
    return ms;
  });
}

function buildReducedMotionRule(scopeClass) {
  return `@media (prefers-reduced-motion: reduce) {
  .${scopeClass} {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
  }
}`;
}

/**
 * 1. pixelReveal() - Crisp pixel-by-pixel reveal with static finished-state fallback.
 */
export function pixelReveal(grid, {
  scopeId = 'pv-reveal',
  duration = 900,
  delay = 0,
  delayStep = 25,
  direction = 'ltr',
  lifecycle = 'once'
} = {}) {
  const delays = computeNormalizedDelays(grid, { direction, delay, delayStep });
  const isLoop = lifecycle === 'loop';
  const iteration = isLoop ? 'infinite' : '1';
  const totalCycle = isLoop ? Math.max(duration + 3000, 6000) : duration;
  const keyframeName = `${scopeId}-kf`;
  const scopeClass = `${scopeId}-px`;

  const keyframes = isLoop
    ? `@keyframes ${keyframeName} {
  0% { opacity: 0; transform: scale(0.35); }
  14% { opacity: 1; transform: scale(1); }
  75% { opacity: 1; transform: scale(1); }
  88% { opacity: 0; transform: scale(0.45); }
  100% { opacity: 0; transform: scale(0.35); }
}`
    : `@keyframes ${keyframeName} {
  0% { opacity: 0; transform: scale(0.35); }
  70% { opacity: 1; transform: scale(1.06); }
  100% { opacity: 1; transform: scale(1); }
}`;

  const css = `
.${scopeClass} {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 1;
  animation: ${keyframeName} ${totalCycle}ms cubic-bezier(0.22, 1, 0.36, 1) ${iteration} both;
}
${keyframes}
${buildReducedMotionRule(scopeClass)}
`.trim();

  return {
    name: 'pixelReveal',
    scopeId,
    scopeClass,
    css,
    getPixelAttributes: (pixel) => ({
      className: scopeClass,
      style: `animation-delay: ${delays[pixel.index]}ms;`
    })
  };
}

/**
 * 2. pixelDissolve() - Deterministic hash-based pixel dissolve / materialize.
 */
export function pixelDissolve(grid, {
  scopeId = 'pv-dissolve',
  duration = 2800,
  delay = 0,
  delayStep = 30,
  seed = 42,
  lifecycle = 'loop'
} = {}) {
  const delays = computeNormalizedDelays(grid, {
    direction: 'random',
    delay,
    delayStep,
    seed
  });
  const keyframeName = `${scopeId}-kf`;
  const scopeClass = `${scopeId}-px`;
  const iteration = lifecycle === 'loop' ? 'infinite' : '1';

  const keyframes = lifecycle === 'loop'
    ? `@keyframes ${keyframeName} {
  0% { opacity: 1; transform: scale(1); }
  35% { opacity: 1; transform: scale(1); }
  55% { opacity: 0.08; transform: scale(0.4); }
  75% { opacity: 0.08; transform: scale(0.4); }
  92%, 100% { opacity: 1; transform: scale(1); }
}`
    : `@keyframes ${keyframeName} {
  0% { opacity: 1; transform: scale(1); }
  100% { opacity: 0.12; transform: scale(0.4); }
}`;

  const css = `
.${scopeClass} {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 1;
  animation: ${keyframeName} ${duration}ms ease-in-out ${iteration} both;
}
${keyframes}
${buildReducedMotionRule(scopeClass)}
`.trim();

  return {
    name: 'pixelDissolve',
    scopeId,
    scopeClass,
    css,
    getPixelAttributes: (pixel) => ({
      className: scopeClass,
      style: `animation-delay: ${delays[pixel.index]}ms;`
    })
  };
}

/**
 * 3. pixelWave() - Continuous directional wave across the pixel grid.
 */
export function pixelWave(grid, {
  scopeId = 'pv-wave',
  duration = 2200,
  delay = 0,
  delayStep = 38,
  direction = 'ltr'
} = {}) {
  const delays = computeNormalizedDelays(grid, { direction, delay, delayStep });
  const keyframeName = `${scopeId}-kf`;
  const scopeClass = `${scopeId}-px`;

  const css = `
.${scopeClass} {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 1;
  animation: ${keyframeName} ${duration}ms ease-in-out infinite;
}
@keyframes ${keyframeName} {
  0%, 100% { opacity: 0.45; transform: translateY(0px) scale(0.92); }
  50% { opacity: 1; transform: translateY(-2px) scale(1.06); }
}
${buildReducedMotionRule(scopeClass)}
`.trim();

  return {
    name: 'pixelWave',
    scopeId,
    scopeClass,
    css,
    getPixelAttributes: (pixel) => ({
      className: scopeClass,
      style: `animation-delay: ${delays[pixel.index]}ms;`
    })
  };
}

/**
 * 4. pixelPulse() - Subtle rhythmic pulse for status indicators and highlights.
 */
export function pixelPulse(grid, {
  scopeId = 'pv-pulse',
  duration = 1800,
  delay = 0,
  delayStep = 20,
  direction = 'center-out'
} = {}) {
  const delays = computeNormalizedDelays(grid, { direction, delay, delayStep });
  const keyframeName = `${scopeId}-kf`;
  const scopeClass = `${scopeId}-px`;

  const css = `
.${scopeClass} {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 1;
  animation: ${keyframeName} ${duration}ms ease-in-out infinite;
}
@keyframes ${keyframeName} {
  0%, 100% { opacity: 0.68; transform: scale(0.95); }
  50% { opacity: 1; transform: scale(1.05); }
}
${buildReducedMotionRule(scopeClass)}
`.trim();

  return {
    name: 'pixelPulse',
    scopeId,
    scopeClass,
    css,
    getPixelAttributes: (pixel) => ({
      className: scopeClass,
      style: `animation-delay: ${delays[pixel.index]}ms;`
    })
  };
}

/**
 * 5. pixelFlip() - Horizontal pixel flip-in effect.
 */
export function pixelFlip(grid, {
  scopeId = 'pv-flip',
  duration = 1600,
  delay = 0,
  delayStep = 26,
  direction = 'diagonal',
  lifecycle = 'once'
} = {}) {
  const delays = computeNormalizedDelays(grid, { direction, delay, delayStep });
  const keyframeName = `${scopeId}-kf`;
  const scopeClass = `${scopeId}-px`;
  const iteration = lifecycle === 'loop' ? 'infinite' : '1';
  const totalDuration = lifecycle === 'loop' ? Math.max(duration, 4500) : duration;

  const keyframes = lifecycle === 'loop'
    ? `@keyframes ${keyframeName} {
  0% { opacity: 0; transform: scaleX(0.05); }
  20% { opacity: 1; transform: scaleX(1); }
  80% { opacity: 1; transform: scaleX(1); }
  95%, 100% { opacity: 0; transform: scaleX(0.05); }
}`
    : `@keyframes ${keyframeName} {
  0% { opacity: 0; transform: scaleX(0.05); }
  65% { opacity: 1; transform: scaleX(1.08); }
  100% { opacity: 1; transform: scaleX(1); }
}`;

  const css = `
.${scopeClass} {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 1;
  animation: ${keyframeName} ${totalDuration}ms cubic-bezier(0.22, 1, 0.36, 1) ${iteration} both;
}
${keyframes}
${buildReducedMotionRule(scopeClass)}
`.trim();

  return {
    name: 'pixelFlip',
    scopeId,
    scopeClass,
    css,
    getPixelAttributes: (pixel) => ({
      className: scopeClass,
      style: `animation-delay: ${delays[pixel.index]}ms;`
    })
  };
}

/**
 * 6. pixelBuild() - Build animation; supports 'loop' (build->hold->clear->rebuild) or 'once' (build & stay).
 */
export function pixelBuild(grid, {
  scopeId = 'pv-build',
  duration = 6000,
  delay = 0,
  delayStep = 24,
  direction = 'ttb',
  lifecycle = 'loop'
} = {}) {
  const delays = computeNormalizedDelays(grid, { direction, delay, delayStep });
  const keyframeName = `${scopeId}-kf`;
  const scopeClass = `${scopeId}-px`;
  const isOnce = lifecycle === 'once';
  const iteration = isOnce ? '1' : 'infinite';

  const keyframes = isOnce
    ? `@keyframes ${keyframeName} {
  0% { opacity: 0; transform: scale(0.3); }
  75% { opacity: 1; transform: scale(1.04); }
  100% { opacity: 1; transform: scale(1); }
}`
    : `@keyframes ${keyframeName} {
  0% { opacity: 0; transform: scale(0.2); }
  18% { opacity: 1; transform: scale(1); }
  68% { opacity: 1; transform: scale(1); }
  84% { opacity: 0; transform: scale(0.2); }
  100% { opacity: 0; transform: scale(0.2); }
}`;

  const css = `
.${scopeClass} {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 1;
  animation: ${keyframeName} ${duration}ms cubic-bezier(0.25, 1, 0.5, 1) ${iteration} both;
}
${keyframes}
${buildReducedMotionRule(scopeClass)}
`.trim();

  return {
    name: 'pixelBuild',
    scopeId,
    scopeClass,
    css,
    getPixelAttributes: (pixel) => ({
      className: scopeClass,
      style: `animation-delay: ${delays[pixel.index]}ms;`
    })
  };
}
