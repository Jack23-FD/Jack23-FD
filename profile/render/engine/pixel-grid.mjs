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
