import {
  pixelReveal,
  pixelDissolve,
  pixelWave,
  pixelPulse,
  pixelFlip,
  pixelBuild
} from './pixel-animation.mjs';

/**
 * Named reusable animation presets built on top of pixel-animation.mjs.
 */
export const ANIMATION_PRESETS = {
  revealLtr: {
    fn: pixelReveal,
    options: { duration: 900, delayStep: 25, direction: 'ltr', lifecycle: 'once' }
  },
  revealLoop: {
    fn: pixelReveal,
    options: { duration: 1200, delayStep: 24, direction: 'ltr', lifecycle: 'loop' }
  },
  waveHorizontal: {
    fn: pixelWave,
    options: { duration: 2200, delayStep: 36, direction: 'ltr' }
  },
  dissolveMatrix: {
    fn: pixelDissolve,
    options: { duration: 3200, delayStep: 28, seed: 42, lifecycle: 'loop' }
  },
  pulseCenter: {
    fn: pixelPulse,
    options: { duration: 1800, delayStep: 22, direction: 'center-out' }
  },
  flipDiagonal: {
    fn: pixelFlip,
    options: { duration: 1600, delayStep: 26, direction: 'diagonal', lifecycle: 'once' }
  },
  buildLifecycle: {
    fn: pixelBuild,
    options: { duration: 6000, delayStep: 24, direction: 'ttb' }
  }
};

export function applyAnimationPreset(presetName, grid, overrides = {}) {
  const preset = ANIMATION_PRESETS[presetName];
  if (!preset) {
    throw new Error(`Unknown animation preset: ${presetName}`);
  }
  return preset.fn(grid, {
    ...preset.options,
    ...overrides
  });
}
