/**
 * Deterministic pixel grid generator and SVG <rect> serializer.
 */

export function calculateGridDimensions({
  rows,
  cols,
  pixelSize = 10,
  gap = 2
}) {
  if (rows <= 0 || cols <= 0) {
    throw new Error(`Grid rows and cols must be positive (got ${rows}x${cols})`);
  }
  const width = cols * pixelSize + Math.max(0, cols - 1) * gap;
  const height = rows * pixelSize + Math.max(0, rows - 1) * gap;
  return { width, height };
}

/**
 * Generates a deterministic list of positioned pixel cells.
 *
 * @param {object} options
 * @param {number} options.rows
 * @param {number} options.cols
 * @param {number} [options.pixelSize=10]
 * @param {number} [options.gap=2]
 * @param {number} [options.rx=2]
 * @param {number} [options.offsetX=0]
 * @param {number} [options.offsetY=0]
 * @param {string} [options.defaultColor='#39d353']
 * @param {string|null} [options.emptyColor=null]
 * @param {Function} [options.colorResolver] - (row, col, index) => string | { fill, empty, opacity, shadeIndex } | null
 * @param {Array} [options.cells] - Optional 2D array [row][col] or flat array [row * cols + col]
 * @returns {object}
 */
export function createPixelGrid({
  rows,
  cols,
  pixelSize = 10,
  gap = 2,
  rx = 2,
  offsetX = 0,
  offsetY = 0,
  defaultColor = '#39d353',
  emptyColor = null,
  colorResolver = null,
  cells = null
}) {
  const { width, height } = calculateGridDimensions({ rows, cols, pixelSize, gap });
  const pixels = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      let cellValue = null;

      if (typeof colorResolver === 'function') {
        cellValue = colorResolver(row, col, index);
      } else if (Array.isArray(cells)) {
        cellValue = Array.isArray(cells[row]) ? cells[row][col] : cells[index];
      } else {
        cellValue = defaultColor;
      }

      let fill = defaultColor;
      let empty = false;
      let opacity = 1;
      let shadeIndex = null;

      if (cellValue === null || cellValue === undefined || cellValue === false) {
        empty = true;
        fill = emptyColor;
      } else if (typeof cellValue === 'string') {
        fill = cellValue;
      } else if (typeof cellValue === 'object') {
        empty = Boolean(cellValue.empty);
        fill = empty ? (cellValue.fill ?? emptyColor) : (cellValue.fill ?? defaultColor);
        opacity = cellValue.opacity ?? 1;
        shadeIndex = cellValue.shadeIndex ?? null;
      }

      pixels.push({
        id: `px-${row}-${col}`,
        index,
        row,
        col,
        x: offsetX + col * (pixelSize + gap),
        y: offsetY + row * (pixelSize + gap),
        width: pixelSize,
        height: pixelSize,
        rx,
        fill,
        opacity,
        empty,
        shadeIndex
      });
    }
  }

  return {
    rows,
    cols,
    pixelSize,
    gap,
    rx,
    offsetX,
    offsetY,
    width,
    height,
    pixels
  };
}

/**
 * Serializes a pixel grid into SVG <g> and <rect> elements.
 *
 * @param {object} grid
 * @param {object} [options]
 * @param {string} [options.groupClass='pixel-grid']
 * @param {string} [options.groupId='']
 * @param {boolean} [options.omitEmpty=false] - Skip rendering pixels with fill === null
 * @param {Function} [options.pixelAttributes] - (pixel) => { className, style, dataAttrs }
 */
export function renderPixelGrid(grid, {
  groupClass = 'pixel-grid',
  groupId = '',
  omitEmpty = false,
  pixelAttributes = null
} = {}) {
  const rects = [];

  for (const pixel of grid.pixels) {
    if (pixel.fill === null || (omitEmpty && pixel.empty)) {
      continue;
    }

    const attrs = typeof pixelAttributes === 'function' ? (pixelAttributes(pixel) || {}) : {};
    const classAttr = attrs.className ? ` class="${attrs.className}"` : '';
    const styleAttr = attrs.style ? ` style="${attrs.style}"` : '';
    const opacityAttr = pixel.opacity !== 1 ? ` fill-opacity="${pixel.opacity}"` : '';
    const rxAttr = pixel.rx > 0 ? ` rx="${pixel.rx}"` : '';
    const extraAttr = attrs.extra ? ` ${attrs.extra}` : '';

    rects.push(
      `  <rect x="${pixel.x}" y="${pixel.y}" width="${pixel.width}" height="${pixel.height}"${rxAttr} fill="${pixel.fill}"${opacityAttr}${classAttr}${styleAttr}${extraAttr} />`
    );
  }

  const idAttr = groupId ? ` id="${groupId}"` : '';
  const classAttr = groupClass ? ` class="${groupClass}"` : '';
  return `<g${idAttr}${classAttr}>\n${rects.join('\n')}\n</g>`;
}

/**
 * Renders a pixel grid with horizontal run-length merging (RLE) and banded <g> animation
 * to dramatically reduce SVG byte size and DOM node count for high-res grids (e.g. 160x160).
 */
export function renderOptimizedPixelGrid(grid, {
  groupId = '',
  scopePrefix = 'pv-opt',
  bands = 16,
  duration = 800,
  delay = 80,
  delayStep = 45
} = {}) {
  const bandCount = Math.max(1, Math.min(bands, grid.rows));
  const bandBuckets = Array.from({ length: bandCount }, () => []);

  for (let row = 0; row < grid.rows; row++) {
    const bandIdx = Math.min(bandCount - 1, Math.floor((row / grid.rows) * bandCount));
    let col = 0;

    while (col < grid.cols) {
      const px = grid.pixels[row * grid.cols + col];
      if (!px || px.empty || px.fill === null) {
        col += 1;
        continue;
      }

      let runLen = 1;
      while (col + runLen < grid.cols) {
        const next = grid.pixels[row * grid.cols + col + runLen];
        if (!next || next.empty || next.fill !== px.fill || next.opacity !== px.opacity) {
          break;
        }
        runLen += 1;
      }

      const w = runLen * px.width + (runLen - 1) * grid.gap;
      const rxAttr = px.rx > 0 ? ` rx="${px.rx}"` : '';
      const opAttr = px.opacity !== 1 ? ` fill-opacity="${px.opacity}"` : '';
      bandBuckets[bandIdx].push(
        `<rect x="${px.x}" y="${px.y}" width="${w}" height="${px.height}"${rxAttr} fill="${px.fill}"${opAttr}/>`
      );
      col += runLen;
    }
  }

  const kfName = `${scopePrefix}-kf`;
  const cssLines = [
    `@keyframes ${kfName}{0%{opacity:0}100%{opacity:1}}`
  ];
  const groupChunks = [];

  for (let b = 0; b < bandCount; b++) {
    if (bandBuckets[b].length === 0) continue;
    const cls = `${scopePrefix}-b${b}`;
    const bandDelay = delay + b * delayStep;
    cssLines.push(`.${cls}{animation:${kfName} ${duration}ms ease-out ${bandDelay}ms 1 both}`);
    groupChunks.push(`<g class="${cls}">${bandBuckets[b].join('')}</g>`);
  }

  cssLines.push(
    `@media (prefers-reduced-motion:reduce){${bandBuckets.map((_, b) => `.${scopePrefix}-b${b}`).join(',')}{animation:none!important;opacity:1!important}}`
  );

  const idAttr = groupId ? ` id="${groupId}"` : '';
  return {
    css: cssLines.join('\n'),
    svg: `<g${idAttr}>\n${groupChunks.join('\n')}\n</g>`
  };
}
