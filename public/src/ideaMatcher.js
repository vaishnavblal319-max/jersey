import {
  getContrastRatio,
  getRelativeLuminance,
  normalizeHexColor,
  sanitizeDesignLayer,
  sanitizeShadesMap,
} from './validation.js';

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function colorDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function hexToRgb(hex) {
  const h = normalizeHexColor(hex, '#ffffff').slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function estimateBackground(pixels, w, h) {
  const samples = [];
  const marginX = Math.max(1, Math.floor(w * 0.1));
  const marginY = Math.max(1, Math.floor(h * 0.1));
  for (let y = 0; y < marginY; y++) {
    for (let x = 0; x < marginX; x++) {
      for (const [sx, sy] of [
        [x, y],
        [w - 1 - x, y],
        [x, h - 1 - y],
        [w - 1 - x, h - 1 - y],
      ]) {
        const idx = (sy * w + sx) * 4;
        if (pixels[idx + 3] > 80) {
          samples.push([pixels[idx], pixels[idx + 1], pixels[idx + 2]]);
        }
      }
    }
  }
  if (samples.length === 0) return { hasSolidBg: true, bgRgb: [255, 255, 255], transparent: true };

  const mean = [0, 0, 0];
  for (const s of samples) {
    mean[0] += s[0];
    mean[1] += s[1];
    mean[2] += s[2];
  }
  mean[0] /= samples.length;
  mean[1] /= samples.length;
  mean[2] /= samples.length;

  let spread = 0;
  for (const s of samples) spread += colorDistance(s, mean);
  spread /= samples.length;

  return { hasSolidBg: spread < 36, bgRgb: mean, transparent: false };
}

function extractForegroundPalette(pixels, w, h, bgInfo) {
  const buckets = new Map();
  const x0 = Math.floor(w * 0.2);
  const x1 = Math.ceil(w * 0.8);
  const y0 = Math.floor(h * 0.12);
  const y1 = Math.ceil(h * 0.88);

  const collect = (ignoreBg) => {
    buckets.clear();
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * w + x) * 4;
        if (pixels[idx + 3] < 100) continue;
        const rgb = [pixels[idx], pixels[idx + 1], pixels[idx + 2]];
        if (ignoreBg && bgInfo.hasSolidBg && !bgInfo.transparent && colorDistance(rgb, bgInfo.bgRgb) < 34) {
          continue;
        }
        const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
        const entry = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
        entry.count += 1;
        entry.r += rgb[0];
        entry.g += rgb[1];
        entry.b += rgb[2];
        buckets.set(key, entry);
      }
    }
  };

  collect(true);
  if (buckets.size === 0) collect(false);

  const clusters = [...buckets.values()]
    .map((e) => ({ count: e.count, rgb: [e.r / e.count, e.g / e.count, e.b / e.count] }))
    .sort((a, b) => b.count - a.count);

  const distinct = [];
  for (const c of clusters) {
    if (distinct.every((d) => colorDistance(c.rgb, d.rgb) >= 48)) {
      distinct.push(c);
      if (distinct.length >= 4) break;
    }
  }

  const baseHex = distinct[0] ? rgbToHex(...distinct[0].rgb) : '#123d2e';
  let secHex = distinct[1] ? rgbToHex(...distinct[1].rgb) : null;
  if (!secHex) {
    secHex = getRelativeLuminance(baseHex) > 0.45 ? '#1e293b' : '#ffffff';
  }
  let accHex = distinct[2] ? rgbToHex(...distinct[2].rgb) : null;
  if (!accHex) {
    accHex = getContrastRatio(baseHex, '#e2b95b') >= 2.2 ? '#e2b95b' : secHex;
  }
  const bestText =
    getContrastRatio(baseHex, '#ffffff') >= getContrastRatio(baseHex, '#18181b')
      ? '#ffffff'
      : '#18181b';

  return { baseHex, secHex, accHex, bestText, distinct };
}

function sampleTorsoGrid(pixels, w, h) {
  const cols = 12;
  const rows = 14;
  const xStart = Math.floor(w * 0.24);
  const xEnd = Math.floor(w * 0.76);
  const yStart = Math.floor(h * 0.16);
  const yEnd = Math.floor(h * 0.86);
  const grid = [];

  for (let r = 0; r < rows; r++) {
    const py = Math.min(h - 1, Math.floor(yStart + ((yEnd - yStart) * (r + 0.5)) / rows));
    const rowArr = [];
    for (let c = 0; c < cols; c++) {
      const px = Math.min(w - 1, Math.floor(xStart + ((xEnd - xStart) * (c + 0.5)) / cols));
      const idx = (py * w + px) * 4;
      rowArr.push([pixels[idx], pixels[idx + 1], pixels[idx + 2], pixels[idx + 3]]);
    }
    grid.push(rowArr);
  }
  return { grid, rows, cols };
}

function avgCells(cells) {
  if (!cells.length) return [128, 128, 128];
  const out = [0, 0, 0];
  for (const c of cells) {
    out[0] += c[0];
    out[1] += c[1];
    out[2] += c[2];
  }
  return [out[0] / cells.length, out[1] / cells.length, out[2] / cells.length];
}

function detectSleevePresence(pixels, w, h, bgInfo) {
  let shoulderFg = 0;
  let shoulderTotal = 0;
  for (let y = Math.floor(h * 0.16); y < Math.floor(h * 0.36); y++) {
    for (const xRange of [
      [Math.floor(w * 0.06), Math.floor(w * 0.18)],
      [Math.floor(w * 0.82), Math.floor(w * 0.94)],
    ]) {
      for (let x = xRange[0]; x < xRange[1]; x++) {
        const idx = (y * w + x) * 4;
        shoulderTotal++;
        if (pixels[idx + 3] < 100) continue;
        const rgb = [pixels[idx], pixels[idx + 1], pixels[idx + 2]];
        if (!bgInfo.hasSolidBg || bgInfo.transparent || colorDistance(rgb, bgInfo.bgRgb) >= 34) {
          shoulderFg++;
        }
      }
    }
  }
  const ratio = shoulderTotal > 0 ? shoulderFg / shoulderTotal : 0.5;
  return { looksSleeveless: bgInfo.hasSolidBg && ratio < 0.18, ratio };
}

function detectPatternsFromGrid(grid, rows, cols, palette, hintText = '') {
  const hint = hintText.toLowerCase();
  const baseRgb = hexToRgb(palette.baseHex);

  // Average by column & row
  const colMeans = Array.from({ length: cols }, (_, c) =>
    avgCells(Array.from({ length: rows }, (__, r) => grid[r][c]))
  );
  const rowMeans = Array.from({ length: rows }, (_, r) => avgCells(grid[r]));

  let horizDiffSum = 0;
  let horizAlternations = 0;
  for (let c = 0; c < cols - 1; c++) {
    const d = colorDistance(colMeans[c], colMeans[c + 1]);
    horizDiffSum += d;
    if (d > 42) horizAlternations++;
  }

  let vertDiffSum = 0;
  let vertAlternations = 0;
  for (let r = 0; r < rows - 1; r++) {
    const d = colorDistance(rowMeans[r], rowMeans[r + 1]);
    vertDiffSum += d;
    if (d > 42) vertAlternations++;
  }

  const leftHalf = avgCells(grid.flatMap((row) => row.slice(0, 6)));
  const rightHalf = avgCells(grid.flatMap((row) => row.slice(6)));
  const halfSplitDiff = colorDistance(leftHalf, rightHalf);

  const topColor = avgCells([...grid[0], ...grid[1], ...grid[2]]);
  const midColor = avgCells([...grid[6], ...grid[7]]);
  const botColor = avgCells([...grid[rows - 3], ...grid[rows - 2], ...grid[rows - 1]]);
  const gradientDist = colorDistance(topColor, botColor);

  // Diagonal sash check (main anti-diagonal / main diagonal contrast)
  const diagA = [];
  const diagOff = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const diagCoord = r / rows - c / cols;
      if (Math.abs(diagCoord) < 0.16) diagA.push(grid[r][c]);
      else diagOff.push(grid[r][c]);
    }
  }
  const sashDiff = colorDistance(avgCells(diagA), avgCells(diagOff));

  // Cross center vs corners
  const crossCells = [];
  const cornerCells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (Math.abs(c - 5.5) <= 1.2 || Math.abs(r - 5) <= 1.2) crossCells.push(grid[r][c]);
      else cornerCells.push(grid[r][c]);
    }
  }
  const crossDiff = colorDistance(avgCells(crossCells), avgCells(cornerCells));

  // Flank side-trim check
  const flankCells = grid.flatMap((row) => [...row.slice(0, 2), ...row.slice(cols - 2)]);
  const centerCells = grid.flatMap((row) => row.slice(3, cols - 3));
  const sideTrimDiff = colorDistance(avgCells(flankCells), avgCells(centerCells));

  // Checkerboard check (both local H and V alternations high)
  let localChecks = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const dh = colorDistance(grid[r][c], grid[r][c + 1]);
      const dv = colorDistance(grid[r][c], grid[r + 1][c]);
      if (dh > 46 && dv > 46) localChecks++;
    }
  }

  // Shoulder yoke check
  const yokeTop = avgCells([...grid[0], ...grid[1], ...grid[2], ...grid[3]]);
  const yokeBot = avgCells(grid.slice(5).flat());
  const yokeDiff = colorDistance(yokeTop, yokeBot);

  const scores = {
    'stripe-v': horizAlternations * 24 + horizDiffSum * 0.28 + (hint.includes('stripe') ? 45 : 0),
    'stripe-h': vertAlternations * 22 + vertDiffSum * 0.25 + (hint.includes('hoop') ? 45 : 0),
    'half-split':
      (halfSplitDiff > 58 && horizAlternations <= 2 ? halfSplitDiff * 1.15 : halfSplitDiff * 0.25) +
      (hint.includes('split') || hint.includes('half') ? 50 : 0),
    sash: sashDiff * 1.1 + (hint.includes('sash') || hint.includes('diagonal') ? 55 : 0),
    cross: crossDiff * 0.95 + (hint.includes('cross') ? 55 : 0),
    checker: (localChecks / (rows * cols)) * 220 + (hint.includes('check') ? 60 : 0),
    'shoulder-yoke':
      (yokeDiff > 50 && vertAlternations <= 3 ? yokeDiff * 0.9 : yokeDiff * 0.25) +
      (hint.includes('shoulder') || hint.includes('yoke') ? 50 : 0),
    'side-trim': sideTrimDiff * 0.85 + (hint.includes('basketball') || hint.includes('side') ? 45 : 0),
    'gradient-fade':
      (gradientDist > 45 && vertAlternations <= 2 ? gradientDist * 1.05 : gradientDist * 0.35) +
      (hint.includes('gradient') || hint.includes('fade') || hint.includes('shade') ? 55 : 0),
    chevron:
      Math.max(yokeDiff, sashDiff) * 0.72 + (hint.includes('chevron') || hint.includes('wing') ? 55 : 0),
  };

  // Ensure gradient baseline doesn't lose too easily when base color fades clearly
  if (colorDistance(baseRgb, botColor) > 48 && vertAlternations <= 2) {
    scores['gradient-fade'] += 24;
  }

  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .map(([type, score]) => ({ type, score, topHex: rgbToHex(...topColor), botHex: rgbToHex(...botColor), midHex: rgbToHex(...midColor) }));
}

function buildLayerForMotif(type, secHex, accHex, idxOffset = 0) {
  const id = `idea-${type}-${idxOffset}`;
  const table = {
    'stripe-v': { name: 'Matched Stripes', type: 'stripe-v', width: 26, repeat: 3, gap: 54, x: 230, y: 260 },
    'stripe-h': { name: 'Matched Hoops', type: 'stripe-h', width: 32, repeat: 3, gap: 68, x: 230, y: 245 },
    'half-split': { name: 'Half & Half Split', type: 'half-split', width: 150, x: 230, y: 260 },
    sash: { name: 'Diagonal Sash', type: 'sash', width: 54, angle: -34, x: 230, y: 260, side: 'front' },
    cross: { name: 'Heritage Cross', type: 'cross', width: 40, x: 230, y: 215, side: 'front' },
    checker: { name: 'Checkerboard Grid', type: 'checker', width: 36, x: 230, y: 260 },
    'shoulder-yoke': { name: 'Contrast Yoke', type: 'shoulder-yoke', y: 150, height: 115 },
    'side-trim': { name: 'Court Flank Stripes', type: 'side-trim', width: 14, gap: 22, x: 230, y: 260 },
    'gradient-fade': { name: 'Tonal Fade Band', type: 'gradient-band', width: 120, height: 220, x: 230, y: 360, opacity: 0.88 },
    chevron: { name: 'Chest Chevron', type: 'chevron', width: 42, height: 92, x: 230, y: 196 },
  };
  const cfg = table[type] || table['stripe-v'];
  return sanitizeDesignLayer(
    {
      id,
      target: 'torso',
      side: cfg.side || 'both',
      color: secHex,
      shadeMode: type === 'chevron' ? 'linear-h' : 'solid',
      color2: accHex || secHex,
      opacity: cfg.opacity ?? 0.94,
      ...cfg,
    },
    idxOffset
  );
}

/**
 * Analyzes raw RGBA pixel data of a user's jersey idea image and builds
 * 4 tailored jersey designs with matched colors, silhouette, and multi-shades.
 */
export function analyzeIdeaPixels({
  pixels,
  width,
  height,
  hintText = '',
  preferredSport = 'auto',
}) {
  const bgInfo = estimateBackground(pixels, width, height);
  const palette = extractForegroundPalette(pixels, width, height, bgInfo);
  const sleeveInfo = detectSleevePresence(pixels, width, height, bgInfo);
  const { grid, rows, cols } = sampleTorsoGrid(pixels, width, height);
  const ranked = detectPatternsFromGrid(grid, rows, cols, palette, hintText);

  const hint = hintText.toLowerCase();
  const isCourt =
    preferredSport === 'basketball' ||
    preferredSport === 'volleyball' ||
    hint.includes('basketball') ||
    hint.includes('volleyball') ||
    hint.includes('sleeveless') ||
    hint.includes('tank') ||
    sleeveInfo.looksSleeveless;

  const detectedSport =
    preferredSport !== 'auto'
      ? preferredSport
      : hint.includes('volleyball')
        ? 'volleyball'
        : isCourt
          ? 'basketball'
          : 'football';

  const topMotif = ranked[0]?.type || 'stripe-v';
  const secondMotif = ranked.find((r) => r.type !== topMotif)?.type || 'chevron';
  const fadeMeta = ranked[0];

  const baseSpecs = {
    sport: detectedSport,
    role: hint.includes('goalkeeper') || hint.includes('keeper') ? 'goalkeeper' : 'outfield',
    collar: isCourt ? 'scoop' : hint.includes('polo') ? 'polo' : 'crew',
    sleeveLength: isCourt ? 'sleeveless' : hint.includes('long') ? 'long' : 'short',
    fabricWeave: 'micro-mesh',
    collarCuffColor: palette.secHex,
    sleeveCuffColor: palette.accHex,
    accentColor: palette.accHex,
    sleeveColor: palette.baseHex,
    contrastSleeves: false,
    raglanSleeves: false,
    shoulderStripes: false,
    sideMeshPanels: true,
    cuffTrim: true,
    hemPiping: isCourt,
    collarPiping: true,
    gkElbowPadding: false,
  };

  const labelMap = {
    'stripe-v': 'Vertical Stripes',
    'stripe-h': 'Horizontal Hoops',
    'half-split': 'Half & Half Split',
    sash: 'Diagonal Sash',
    cross: 'Chest Cross',
    checker: 'Checkerboard',
    'shoulder-yoke': 'Shoulder Yoke',
    'side-trim': 'Side Flank Trim',
    'gradient-fade': 'Ombre Fade',
    chevron: 'Chest Chevron',
  };

  const match1 = {
    id: 'idea-match-1',
    title: `Closest Match: ${labelMap[topMotif] || 'Custom'}`,
    subtitle: 'Matched silhouette, dominant tones & structure',
    score: 95,
    tags: [
      detectedSport.charAt(0).toUpperCase() + detectedSport.slice(1),
      baseSpecs.sleeveLength === 'sleeveless' ? 'Sleeveless' : baseSpecs.sleeveLength === 'long' ? 'Long Sleeve' : 'Short Sleeve',
    ],
    baseColor: palette.baseHex,
    textColor: palette.bestText,
    showFrontNumber: isCourt,
    specs: {
      ...baseSpecs,
      shades: sanitizeShadesMap({}, {
        primary: palette.baseHex,
        collarCuff: palette.secHex,
        sleeveCuff: palette.accHex,
        sleeveColor: palette.baseHex,
        accent: palette.accHex,
        text: palette.bestText,
      }),
    },
    layers:
      topMotif === 'gradient-fade'
        ? []
        : [buildLayerForMotif(topMotif, palette.secHex, palette.accHex, 0)],
  };

  // Match 1 uses Multi-Shade primary if top detected pattern was gradient-fade!
  if (topMotif === 'gradient-fade') {
    match1.specs.shades.primary = {
      mode: 'linear-v',
      color1: fadeMeta.topHex || palette.baseHex,
      color2: fadeMeta.botHex || palette.secHex,
      color3: '',
    };
    match1.tags.push('Multi-Shade');
  }

  const match2 = {
    id: 'idea-match-2',
    title: `Multi-Shade Remix`,
    subtitle: 'Smooth gradient transition across your extracted palette',
    score: 90,
    tags: ['Multi-Shade', labelMap[secondMotif] || 'Clean Cut'],
    baseColor: palette.baseHex,
    textColor: palette.bestText,
    showFrontNumber: isCourt,
    specs: {
      ...baseSpecs,
      collar: isCourt ? 'vneck' : 'vneck',
      shades: sanitizeShadesMap(
        {
          primary: { mode: 'linear-v', color1: palette.baseHex, color2: palette.secHex, color3: '' },
          collarCuff: { mode: 'linear-h', color1: palette.secHex, color2: palette.accHex, color3: '' },
          sleeveCuff: { mode: 'linear-v', color1: palette.accHex, color2: palette.secHex, color3: '' },
        },
        {
          primary: palette.baseHex,
          collarCuff: palette.secHex,
          sleeveCuff: palette.accHex,
          sleeveColor: palette.baseHex,
          accent: palette.accHex,
          text: palette.bestText,
        }
      ),
    },
    layers: [
      buildLayerForMotif(
        topMotif === 'gradient-fade' ? 'side-trim' : secondMotif,
        palette.accHex,
        palette.secHex,
        1
      ),
    ],
  };

  const match3 = {
    id: 'idea-match-3',
    title: `Contrast Sleeve Pro Edition`,
    subtitle: 'Clean solid body with contrast shoulder & cuff trim',
    score: 86,
    tags: ['Contrast Trim', labelMap[secondMotif] || 'Match Cut'],
    baseColor: palette.baseHex,
    textColor: palette.bestText,
    showFrontNumber: false,
    specs: {
      ...baseSpecs,
      sleeveLength: isCourt ? 'short' : baseSpecs.sleeveLength,
      contrastSleeves: true,
      sleeveColor: palette.secHex,
      shoulderStripes: true,
      shades: sanitizeShadesMap({}, {
        primary: palette.baseHex,
        collarCuff: palette.secHex,
        sleeveCuff: palette.accHex,
        sleeveColor: palette.secHex,
        accent: palette.accHex,
        text: palette.bestText,
      }),
    },
    layers: [buildLayerForMotif('piping-arc', palette.accHex, palette.secHex, 2)],
  };

  const match4 = {
    id: 'idea-match-4',
    title: isCourt ? 'Short-Sleeve Club Variant' : 'Sleeveless Court Remix',
    subtitle: isCourt ? 'Convert your idea to a sleeved club shirt' : 'Basketball / Volleyball sleeveless cut with your colors',
    score: 83,
    tags: [isCourt ? 'Sleeved Variant' : 'Sleeveless', 'Multi-Sport'],
    baseColor: palette.baseHex,
    textColor: palette.bestText,
    showFrontNumber: !isCourt,
    specs: {
      ...baseSpecs,
      sport: isCourt ? 'volleyball' : 'basketball',
      sleeveLength: isCourt ? 'short' : 'sleeveless',
      collar: isCourt ? 'crew' : 'scoop',
      hemPiping: true,
      shades: sanitizeShadesMap({}, {
        primary: palette.baseHex,
        collarCuff: palette.secHex,
        sleeveCuff: palette.accHex,
        sleeveColor: palette.baseHex,
        accent: palette.accHex,
        text: palette.bestText,
      }),
    },
    layers: [buildLayerForMotif('side-trim', palette.secHex, palette.accHex, 3)],
  };

  return {
    palette: [palette.baseHex, palette.secHex, palette.accHex],
    detectedMotif: labelMap[topMotif] || topMotif,
    detectedSport,
    detectedSleeveless: isCourt,
    matches: [match1, match2, match3, match4],
  };
}

/**
 * Browser helper: decodes any user image File (PNG, JPG, WebP, SVG) via offscreen Canvas
 * and returns compact preview thumbnail + analyzed Jersey Matches.
 */
export async function analyzeUploadedIdeaPhoto(file, options = {}) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Please choose a valid PNG, JPG, WebP, or SVG image file.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode uploaded jersey image.'));
      el.src = objectUrl;
    });

    const w = 96;
    const h = 112;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // Compact display thumbnail for UI preview
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 160;
    thumbCanvas.height = 186;
    const tCtx = thumbCanvas.getContext('2d');
    let previewUrl = '';
    if (tCtx) {
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, 160, 186);
      const scale = Math.min(160 / img.naturalWidth, 186 / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      tCtx.drawImage(img, (160 - dw) / 2, (186 - dh) / 2, dw, dh);
      previewUrl = thumbCanvas.toDataURL('image/jpeg', 0.85);
    }

    const result = analyzeIdeaPixels({
      pixels: data,
      width: w,
      height: h,
      hintText: `${options.hintText || ''} ${file.name || ''}`,
      preferredSport: options.preferredSport || 'auto',
    });

    return {
      ...result,
      pixels: data,
      width: w,
      height: h,
      fileName: file.name || 'Idea Photo',
      previewUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
