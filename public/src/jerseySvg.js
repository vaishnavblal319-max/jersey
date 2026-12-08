import { escapeXml, getRelativeLuminance, sanitizeShadesMap } from './validation.js';

/**
 * Generates an inline, self-contained SVG string for a professional football jersey.
 * Uses unique ID prefixes per render so Front + Back SVGs can coexist in the DOM
 * without <defs> ID collisions, and contains zero external references for clean PNG export.
 */

const FONT_FAMILIES = {
  'modern-block': "'Barlow Condensed', 'Bahnschrift', 'DIN Condensed', 'Arial Narrow', sans-serif",
  'classic-condensed': "'Oswald', 'Impact', 'Arial Narrow', sans-serif",
  'angular-pro': "'Teko', 'Bahnschrift', 'Impact', 'Arial Narrow', sans-serif",
  'editorial-serif': "'Fraunces', Georgia, 'Times New Roman', serif",
  'geometric-sans': "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif",
  'vintage-slab': "Rockwell, 'Roboto Slab', Georgia, serif",
};

const SHADE_SEGMENTS = ['primary', 'secondary', 'sleeveCuff', 'collarCuff', 'sleeveColor', 'accent', 'text'];

function buildGradientStops(shade) {
  const c1 = escapeXml(shade.color1 || '#ffffff');
  const c2 = escapeXml(shade.color2 || c1);
  if (shade.color3) {
    const c3 = escapeXml(shade.color3);
    return `
      <stop offset="0%" stop-color="${c1}" />
      <stop offset="50%" stop-color="${c2}" />
      <stop offset="100%" stop-color="${c3}" />
    `;
  }
  return `
    <stop offset="0%" stop-color="${c1}" />
    <stop offset="100%" stop-color="${c2}" />
  `;
}

function buildShadeGradientDef(gradId, shade, userSpace = false) {
  if (!shade || !shade.mode || shade.mode === 'solid') return '';
  const stops = buildGradientStops(shade);
  if (shade.mode === 'radial') {
    const radialAttrs = userSpace
      ? 'gradientUnits="userSpaceOnUse" cx="230" cy="240" r="190"'
      : 'cx="50%" cy="42%" r="65%"';
    return `<radialGradient id="${gradId}" ${radialAttrs}>${stops}</radialGradient>`;
  }
  const linearCoords = userSpace
    ? shade.mode === 'linear-h'
      ? 'gradientUnits="userSpaceOnUse" x1="90" y1="240" x2="370" y2="240"'
      : shade.mode === 'diagonal'
        ? 'gradientUnits="userSpaceOnUse" x1="100" y1="60" x2="360" y2="460"'
        : 'gradientUnits="userSpaceOnUse" x1="230" y1="50" x2="230" y2="475"'
    : shade.mode === 'linear-h'
      ? 'x1="0%" y1="0%" x2="100%" y2="0%"'
      : shade.mode === 'diagonal'
        ? 'x1="0%" y1="0%" x2="100%" y2="100%"'
        : 'x1="0%" y1="0%" x2="0%" y2="100%"';
  return `<linearGradient id="${gradId}" ${linearCoords}>${stops}</linearGradient>`;
}

function segFill(uid, cfg, segment, fallbackHex) {
  const shade = cfg.shades?.[segment];
  if (shade && shade.mode && shade.mode !== 'solid') {
    return `url(#${uid}-seg-${segment})`;
  }
  return escapeXml(fallbackHex || cfg.colors?.[segment] || '#ffffff');
}

const UI_FONT = "'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif";

const TORSO_PATH =
  'M 174 48 C 148 51 128 58 115 74 C 121 112 122 152 117 188 C 120 260 125 344 123 456 C 123 468 130 473 142 476 C 190 486 270 486 318 476 C 330 473 337 468 337 456 C 335 344 340 260 343 188 C 338 152 339 112 345 74 C 332 58 312 51 286 48 C 254 42 206 42 174 48 Z';

const SLEEVELESS_TORSO_PATH =
  'M 174 48 C 164 49 152 52 142 57 C 149 98 139 148 117 188 C 120 260 125 344 123 456 C 123 468 130 473 142 476 C 190 486 270 486 318 476 C 330 473 337 468 337 456 C 335 344 340 260 343 188 C 321 148 311 98 318 57 C 308 52 296 49 286 48 C 254 42 206 42 174 48 Z';

function getTorsoPath(sleeveLength) {
  return sleeveLength === 'sleeveless' ? SLEEVELESS_TORSO_PATH : TORSO_PATH;
}

const SHORT_L_PATH =
  'M 124 68 C 94 84 64 122 44 166 C 41 172 44 178 52 184 C 66 193 79 200 89 203 C 95 204 101 200 107 194 L 118 186 C 122 148 123 108 124 68 Z';
const SHORT_R_PATH =
  'M 336 68 C 366 84 396 122 416 166 C 419 172 416 178 408 184 C 394 193 381 200 371 203 C 365 204 359 200 353 194 L 342 186 C 338 148 337 108 336 68 Z';

const LONG_L_PATH =
  'M 124 68 C 94 92 66 178 36 320 C 35 327 39 332 47 335 C 55 338 63 339 69 337 C 73 335 75 330 77 322 C 92 260 105 220 118 186 C 122 148 123 108 124 68 Z';
const LONG_R_PATH =
  'M 336 68 C 366 92 394 178 424 320 C 425 327 421 332 413 335 C 405 338 397 339 391 337 C 387 335 385 330 383 322 C 368 260 355 220 342 186 C 338 148 337 108 336 68 Z';

function buildDefs(uid, cfg) {
  const { colors, features, pattern, writings = {} } = cfg;
  const primaryLum = getRelativeLuminance(colors.primary);
  const highlightOpacity = primaryLum < 0.12 ? 0.16 : 0.11;
  const shadowOpacity = primaryLum < 0.08 ? 0.34 : 0.18;

  const segmentShadeDefs = SHADE_SEGMENTS.map((seg) =>
    buildShadeGradientDef(`${uid}-seg-${seg}`, cfg.shades?.[seg], seg === 'accent')
  ).join('');

  const layerShadeDefs = (cfg.customDesignLayers || [])
    .map((l, idx) => {
      if (!l || !l.shadeMode || l.shadeMode === 'solid') return '';
      const useUserSpace = l.style === 'outline' || l.type === 'piping-arc' || l.type === 'freehand';
      return buildShadeGradientDef(
        `${uid}-lsh-${idx}`,
        { mode: l.shadeMode, color1: l.color, color2: l.color2 || l.color, color3: l.color3 || '' },
        useUserSpace
      );
    })
    .join('');

  const nameX = Number(writings.backNameX) || 230;
  const nameY = Number(writings.backNameY) || 138;
  const nameCurve =
    writings.nameCurve !== undefined
      ? Number(writings.nameCurve)
      : writings.archPlayerName === false
        ? 0
        : 26;
  const yEnds = (nameY + nameCurve * 0.35).toFixed(1);
  const yCtrl = (nameY - nameCurve * 0.9).toFixed(1);

  return `
    <defs>
      <style>
        .j-num { font-family: ${FONT_FAMILIES[writings.numberFont] || FONT_FAMILIES['modern-block']}; }
        .j-name { font-family: ${FONT_FAMILIES[writings.nameFont || writings.numberFont] || FONT_FAMILIES['modern-block']}; }
        .j-sponsor { font-family: ${FONT_FAMILIES[writings.sponsorFont] || UI_FONT}; }
        .j-ui { font-family: ${UI_FONT}; }
      </style>

      ${segmentShadeDefs}
      ${layerShadeDefs}

      <!-- Smooth athletic torso clip -->
      <clipPath id="${uid}-torso-clip">
        <path d="${getTorsoPath(cfg.sleeveLength)}" />
      </clipPath>

      ${
        cfg.sleeveLength === 'sleeveless'
          ? ''
          : `
      <!-- Left & right short sleeve clips -->
      <clipPath id="${uid}-l-short-clip">
        <path d="${SHORT_L_PATH}" />
      </clipPath>
      <clipPath id="${uid}-r-short-clip">
        <path d="${SHORT_R_PATH}" />
      </clipPath>

      <!-- Left & right long sleeve clips -->
      <clipPath id="${uid}-l-long-clip">
        <path d="${LONG_L_PATH}" />
      </clipPath>
      <clipPath id="${uid}-r-long-clip">
        <path d="${LONG_R_PATH}" />
      </clipPath>
      `
      }

      <!-- Soft studio garment shadow -->
      <filter id="${uid}-shadow" x="-12%" y="-8%" width="124%" height="122%">
        <feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#0f172a" flood-opacity="0.22" />
      </filter>

      <!-- Crisp 3D typography shadow -->
      <filter id="${uid}-text-shadow" x="-18%" y="-18%" width="136%" height="136%">
        <feDropShadow dx="1.5" dy="2.5" stdDeviation="1.3" flood-color="#000000" flood-opacity="0.45" />
      </filter>

      <!-- Silky fabric lighting & athletic contour gradients -->
      <radialGradient id="${uid}-chest-silk" cx="50%" cy="32%" r="54%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="${highlightOpacity * 1.35}" />
        <stop offset="65%" stop-color="#ffffff" stop-opacity="0.02" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.08" />
      </radialGradient>

      <linearGradient id="${uid}-torso-contour" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#000000" stop-opacity="${shadowOpacity}" />
        <stop offset="18%" stop-color="#000000" stop-opacity="0.03" />
        <stop offset="42%" stop-color="#ffffff" stop-opacity="${highlightOpacity}" />
        <stop offset="50%" stop-color="#ffffff" stop-opacity="${highlightOpacity * 1.15}" />
        <stop offset="58%" stop-color="#ffffff" stop-opacity="${highlightOpacity}" />
        <stop offset="82%" stop-color="#000000" stop-opacity="0.03" />
        <stop offset="100%" stop-color="#000000" stop-opacity="${shadowOpacity}" />
      </linearGradient>

      <linearGradient id="${uid}-vertical-drape" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.08" />
        <stop offset="34%" stop-color="#ffffff" stop-opacity="0.02" />
        <stop offset="76%" stop-color="#000000" stop-opacity="0.03" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.16" />
      </linearGradient>

      <linearGradient id="${uid}-sleeve-shade-l" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.09" />
        <stop offset="55%" stop-color="#000000" stop-opacity="0.02" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.18" />
      </linearGradient>
      <linearGradient id="${uid}-sleeve-shade-r" x1="100%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.09" />
        <stop offset="55%" stop-color="#000000" stop-opacity="0.02" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.18" />
      </linearGradient>

      <linearGradient id="${uid}-neck-cavity" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.48" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.12" />
      </linearGradient>

      <linearGradient id="${uid}-vapor-fade" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${colors.primary}" />
        <stop offset="52%" stop-color="${colors.primary}" />
        <stop offset="100%" stop-color="${colors.secondary}" />
      </linearGradient>

      <!-- Fabric texture weave -->
      <pattern id="${uid}-mesh-weave" width="${cfg.fabricWeave === 'ribbed' ? 6 : cfg.fabricWeave === 'jacquard' ? 12 : 7}" height="${cfg.fabricWeave === 'ribbed' ? 8 : cfg.fabricWeave === 'jacquard' ? 12 : 7}" patternUnits="userSpaceOnUse">
        ${
          !features.meshTexture || cfg.fabricWeave === 'interlock'
            ? ''
            : cfg.fabricWeave === 'ribbed'
              ? `<line x1="2" y1="0" x2="2" y2="8" stroke="#000000" stroke-width="1" stroke-opacity="0.09" />
                 <line x1="5" y1="0" x2="5" y2="8" stroke="#ffffff" stroke-width="0.8" stroke-opacity="0.06" />`
              : cfg.fabricWeave === 'jacquard'
                ? `<path d="M 6 0 L 12 6 L 6 12 L 0 6 Z" fill="none" stroke="#ffffff" stroke-width="0.7" stroke-opacity="0.08" />`
                : `<circle cx="2" cy="2" r="0.65" fill="#ffffff" fill-opacity="0.045" />
                   <circle cx="5.5" cy="5.5" r="0.65" fill="#000000" fill-opacity="0.075" />`
        }
      </pattern>

      <!-- Side panel breathable perforation texture -->
      <pattern id="${uid}-side-mesh" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2.5" cy="2.5" r="0.9" fill="#000000" fill-opacity="0.18" />
      </pattern>

      <!-- Engineered Jacquard diamond pattern -->
      <pattern id="${uid}-jacquard" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M 12 1 L 23 12 L 12 23 L 1 12 Z" fill="none" stroke="${colors.secondary}" stroke-width="1.1" stroke-opacity="0.16" />
        <path d="M 12 6 L 18 12 L 12 18 L 6 12 Z" fill="${colors.secondary}" fill-opacity="${pattern === 'geometric-jacquard' ? '0.07' : '0'}" />
      </pattern>

      <!-- Back number breathable pinholes -->
      <pattern id="${uid}-num-perf" width="6" height="6" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="0.85" fill="${colors.primary}" fill-opacity="0.34" />
      </pattern>

      <!-- Curved back player name path -->
      <path id="${uid}-name-arc" d="M ${nameX - 102} ${yEnds} Q ${nameX} ${yCtrl} ${nameX + 102} ${yEnds}" />
    </defs>
  `;
}

function renderTorsoPattern(uid, cfg) {
  const { pattern, colors } = cfg;
  const sec = segFill(uid, cfg, 'secondary', colors.secondary);
  const acc = segFill(uid, cfg, 'accent', colors.accent);

  switch (pattern) {
    case 'stripes': {
      const xs = [132, 180, 228, 276, 324];
      return xs
        .map((x) => `<rect x="${x - 14}" y="40" width="28" height="460" fill="${sec}" />`)
        .join('');
    }
    case 'pinstripes': {
      const lines = [];
      for (let x = 128; x <= 332; x += 18) {
        lines.push(`<rect x="${x}" y="40" width="2.2" height="460" fill="${sec}" fill-opacity="0.82" />`);
      }
      return lines.join('');
    }
    case 'hoops': {
      const ys = [92, 174, 256, 338, 420];
      return ys
        .map((y) => `<rect x="108" y="${y}" width="244" height="40" fill="${sec}" />`)
        .join('');
    }
    case 'sash':
      return `
        <polygon points="88,82 145,42 364,434 306,496" fill="${sec}" />
        <polygon points="84,94 94,86 312,488 300,498" fill="${acc}" fill-opacity="0.85" />
        <polygon points="140,44 150,38 370,428 360,438" fill="${acc}" fill-opacity="0.85" />
      `;
    case 'half-split':
      return `<rect x="230" y="36" width="130" height="466" fill="${sec}" />`;
    case 'center-band':
      return `
        <rect x="192" y="36" width="76" height="466" fill="${sec}" />
        <rect x="184" y="36" width="5" height="466" fill="${acc}" />
        <rect x="271" y="36" width="5" height="466" fill="${acc}" />
      `;
    case 'chevron':
      return `
        <polygon points="108,142 230,224 352,142 352,196 230,278 108,196" fill="${sec}" />
        <polygon points="108,198 230,280 352,198 352,208 230,290 108,208" fill="${acc}" fill-opacity="0.9" />
      `;
    case 'gradient-fade':
      return `<rect x="108" y="36" width="244" height="466" fill="url(#${uid}-vapor-fade)" />`;
    case 'geometric-jacquard':
      return `<rect x="108" y="36" width="244" height="466" fill="url(#${uid}-jacquard)" />`;
    case 'shoulder-panels':
      return `
        <path d="M 108 36 L 352 36 L 352 146 Q 230 166 108 146 Z" fill="${sec}" />
        <path d="M 108 146 Q 230 166 352 146" fill="none" stroke="${acc}" stroke-width="3" />
      `;
    case 'gk-shatter':
      return `
        <polygon points="116,96 218,162 126,238" fill="${sec}" fill-opacity="0.22" />
        <polygon points="344,122 246,192 338,292" fill="${sec}" fill-opacity="0.24" />
        <polygon points="122,290 254,236 210,368 120,396" fill="${sec}" fill-opacity="0.18" />
        <polygon points="212,366 342,312 338,452 240,478" fill="${sec}" fill-opacity="0.25" />
        <polygon points="178,128 286,98 240,184" fill="${acc}" fill-opacity="0.22" />
      `;
    case 'custom-structure':
      return renderCustomStructureLayers(cfg.customDesignLayers || [], 'torso', '', cfg._renderSide || 'front', uid);
    case 'solid':
    default:
      return '';
  }
}

export function renderCustomStructureLayers(
  layers,
  scope = 'torso',
  selectedLayerId = '',
  sideFilter = 'front',
  uid = 'lyr'
) {
  if (!Array.isArray(layers) || layers.length === 0) return '';

  return layers
    .map((l, origIdx) => ({ l, origIdx }))
    .filter(
      ({ l }) =>
        l &&
        l.visible !== false &&
        (l.target === 'both' || l.target === scope) &&
        (!l.side || l.side === 'both' || l.side === sideFilter)
    )
    .map(({ l, origIdx }) => {
      const idAttr = `data-layer-id="${escapeXml(l.id)}" style="cursor: move;"`;
      const isSelected = selectedLayerId && l.id === selectedLayerId;
      const isOutline = l.style === 'outline';
      const strokeW = Number(l.strokeWidth) || 4;
      const paint =
        l.shadeMode && l.shadeMode !== 'solid' ? `url(#${uid}-lsh-${origIdx})` : escapeXml(l.color);
      const fillOrStroke = isOutline
        ? `fill="none" stroke="${paint}" stroke-opacity="${Number(l.opacity) || 1}" stroke-width="${strokeW}"`
        : `fill="${paint}" fill-opacity="${Number(l.opacity) || 1}"`;
      const selOutline = isSelected && !isOutline ? 'stroke="#e0b84c" stroke-width="1.8" stroke-dasharray="4 3"' : '';
      const common = `${fillOrStroke} ${selOutline} ${idAttr}`;
      const rot = l.angle ? `transform="rotate(${Number(l.angle)} ${Number(l.x)} ${Number(l.y)})"` : '';
      const count = Math.max(1, Math.min(9, Number(l.repeat) || 1));
      const gap = Number(l.gap) || 44;

      let shapes = '';
      if (l.type === 'stripe-v') {
        const w = Number(l.width) || 26;
        const startOffset = -((count - 1) * gap) / 2;
        for (let i = 0; i < count; i++) {
          const cx = Number(l.x) + startOffset + i * gap;
          shapes += `<rect x="${cx - w / 2}" y="0" width="${w}" height="520" ${common} />`;
        }
      } else if (l.type === 'stripe-h') {
        const h = Number(l.width) || 34;
        const startOffset = -((count - 1) * gap) / 2;
        for (let i = 0; i < count; i++) {
          const cy = Number(l.y) + startOffset + i * gap;
          shapes += `<rect x="0" y="${cy - h / 2}" width="460" height="${h}" ${common} />`;
        }
      } else if (l.type === 'sash') {
        const w = Number(l.width) || 56;
        const sashAngle = l.angle || -34;
        return `<g transform="rotate(${sashAngle} ${Number(l.x)} ${Number(l.y)})" ${idAttr}>
          <rect x="${Number(l.x) - w / 2}" y="-140" width="${w}" height="800" ${common} />
        </g>`;
      } else if (l.type === 'chevron') {
        const h = Number(l.width) || 44;
        const spread = Math.max(40, Number(l.height) || 90);
        const cy = Number(l.y);
        const cx = Number(l.x);
        const pts = `${cx - 190},${cy - spread * 0.55} ${cx},${cy + spread * 0.35} ${cx + 190},${cy - spread * 0.55} ${cx + 190},${cy - spread * 0.55 + h} ${cx},${cy + spread * 0.35 + h} ${cx - 190},${cy - spread * 0.55 + h}`;
        shapes = `<polygon points="${pts}" ${common} />`;
      } else if (l.type === 'block') {
        const w = Number(l.width) || 120;
        const h = Number(l.height) || 140;
        const rad = Number(l.radius) || 4;
        shapes = `<rect x="${Number(l.x) - w / 2}" y="${Number(l.y) - h / 2}" width="${w}" height="${h}" rx="${rad}" ${common} />`;
      } else if (l.type === 'diamond-grid') {
        const size = Math.max(18, Number(l.width) || 38);
        const items = [];
        for (let gx = 80; gx <= 380; gx += size) {
          for (let gy = 40; gy <= 480; gy += size) {
            const half = size * 0.36;
            items.push(
              `<polygon points="${gx},${gy - half} ${gx + half},${gy} ${gx},${gy + half} ${gx - half},${gy}" ${common} />`
            );
          }
        }
        shapes = items.join('');
      } else if (l.type === 'radial-burst') {
        const rays = Math.max(4, Math.min(18, count * 2 + 4));
        const cx = Number(l.x);
        const cy = Number(l.y);
        const spreadAngle = Math.max(4, Math.min(28, (Number(l.width) || 28) * 0.32));
        const items = [];
        for (let r = 0; r < rays; r++) {
          const baseDeg = (360 / rays) * r + (Number(l.angle) || 0);
          const a1 = ((baseDeg - spreadAngle / 2) * Math.PI) / 180;
          const a2 = ((baseDeg + spreadAngle / 2) * Math.PI) / 180;
          const dist = 360;
          const x1 = (cx + Math.cos(a1) * dist).toFixed(1);
          const y1 = (cy + Math.sin(a1) * dist).toFixed(1);
          const x2 = (cx + Math.cos(a2) * dist).toFixed(1);
          const y2 = (cy + Math.sin(a2) * dist).toFixed(1);
          items.push(`<polygon points="${cx},${cy} ${x1},${y1} ${x2},${y2}" ${common} />`);
        }
        return `<g ${idAttr}>${items.join('')}</g>`;
      } else if (l.type === 'gradient-band') {
        const gradId = `${uid}-lgrad-${origIdx}`;
        const h = Number(l.height) || 180;
        const w = Math.max(180, Number(l.width) * 2.4 || 260);
        const op = Number(l.opacity) || 0.85;
        const stopMid = l.shadeMode && l.shadeMode !== 'solid' && l.color2 ? escapeXml(l.color2) : escapeXml(l.color);
        return `<g ${rot} ${idAttr}>
          <defs>
            <linearGradient id="${gradId}" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="${escapeXml(l.color)}" stop-opacity="${op}" />
              ${l.color3 ? `<stop offset="50%" stop-color="${stopMid}" stop-opacity="${(op * 0.6).toFixed(2)}" />` : ''}
              <stop offset="100%" stop-color="${l.color3 ? escapeXml(l.color3) : stopMid}" stop-opacity="0" />
            </linearGradient>
          </defs>
          <rect x="${Number(l.x) - w / 2}" y="${Number(l.y) - h / 2}" width="${w}" height="${h}" fill="url(#${gradId})" ${idAttr} />
        </g>`;
      } else if (l.type === 'piping-arc') {
        const strokeWidth = Math.max(2, Math.min(36, Number(l.width) || 8));
        const bend = Number(l.height) || 100;
        const cx = Number(l.x);
        const cy = Number(l.y);
        const d = `M ${cx - 170} ${cy - bend * 0.45} Q ${cx} ${cy + bend * 0.55} ${cx + 170} ${cy - bend * 0.45}`;
        shapes = `<path d="${d}" fill="none" stroke="${paint}" stroke-opacity="${Number(l.opacity) || 1}" stroke-width="${strokeWidth}" stroke-linecap="round" ${idAttr} />`;
      } else if (l.type === 'halftone-dots') {
        const step = Math.max(14, Number(l.gap) || 26);
        const maxR = Math.max(2, Math.min(14, (Number(l.width) || 24) * 0.25));
        const cy = Number(l.y);
        const items = [];
        for (let gx = 100; gx <= 360; gx += step) {
          for (let gy = 60; gy <= 470; gy += step) {
            const distFactor = Math.max(0.15, 1 - Math.abs(gy - cy) / 220);
            const r = (maxR * distFactor).toFixed(2);
            items.push(`<circle cx="${gx}" cy="${gy}" r="${r}" fill="${paint}" fill-opacity="${Number(l.opacity) || 0.7}" ${idAttr} />`);
          }
        }
        return `<g ${rot} ${idAttr}>${items.join('')}</g>`;
      } else if (l.type === 'crest-watermark') {
        const size = Math.max(24, Number(l.width) || 44);
        const items = [];
        for (let gx = 120; gx <= 340; gx += size * 1.45) {
          for (let gy = 80; gy <= 460; gy += size * 1.45) {
            items.push(
              `<polygon transform="translate(${gx}, ${gy}) scale(${size / 42})" points="0,-10 2.9,-3.2 10,-3.2 4.4,1.2 6.5,8.2 0,4 -6.5,8.2 -4.4,1.2 -10,-3.2 -2.9,-3.2" ${common} />`
            );
          }
        }
        return `<g ${rot} ${idAttr}>${items.join('')}</g>`;
      } else if (l.type === 'side-trim') {
        const w = Math.max(6, Math.min(44, Number(l.width) || 14));
        const inset = Math.max(0, Math.min(48, (Number(l.gap) || 24) * 0.25));
        const topY = Math.max(110, Math.min(260, Number(l.y) - 100));
        shapes = `
          <rect x="${112 + inset}" y="${topY}" width="${w}" height="340" rx="2" ${common} />
          <rect x="${348 - inset - w}" y="${topY}" width="${w}" height="340" rx="2" ${common} />
        `;
      } else if (l.type === 'zigzag') {
        const cy = Number(l.y);
        const amp = Math.max(10, Math.min(60, (Number(l.height) || 64) * 0.32));
        const thick = Math.max(8, Math.min(64, Number(l.width) || 22));
        const step = 28;
        const ptsTop = [];
        const ptsBot = [];
        for (let gx = 90, stepIdx = 0; gx <= 380; gx += step, stepIdx++) {
          const dy = stepIdx % 2 === 0 ? -amp : amp;
          ptsTop.push(`${gx},${(cy + dy - thick / 2).toFixed(1)}`);
          ptsBot.unshift(`${gx},${(cy + dy + thick / 2).toFixed(1)}`);
        }
        shapes = `<polygon points="${[...ptsTop, ...ptsBot].join(' ')}" ${common} />`;
      } else if (l.type === 'half-split') {
        const w = Math.max(60, Math.min(260, Number(l.width) || 140));
        shapes = `<rect x="${Number(l.x) - w}" y="20" width="${w}" height="480" ${common} />`;
      } else if (l.type === 'cross') {
        const thick = Math.max(14, Math.min(90, Number(l.width) || 44));
        const cx = Number(l.x);
        const cy = Number(l.y);
        shapes = `
          <rect x="${cx - thick / 2}" y="20" width="${thick}" height="480" ${common} />
          <rect x="60" y="${cy - thick / 2}" width="340" height="${thick}" ${common} />
        `;
      } else if (l.type === 'shoulder-yoke') {
        const dropY = Math.max(85, Math.min(240, Number(l.y) || 152));
        const arch = Math.max(-40, Math.min(60, (Number(l.height) || 90) - 90));
        shapes = `<path d="M 80 30 L 380 30 L 380 ${dropY} Q 230 ${dropY + arch} 80 ${dropY} Z" ${common} />`;
      } else if (l.type === 'waves') {
        const h = Math.max(8, Math.min(54, Number(l.width) || 22));
        const amp = Math.max(10, Math.min(48, (Number(l.height) || 80) * 0.25));
        const startOffset = -((count - 1) * gap) / 2;
        const items = [];
        for (let i = 0; i < count; i++) {
          const cy = Number(l.y) + startOffset + i * gap;
          const d = `M 70 ${cy - h / 2} C 150 ${cy - h / 2 - amp}, 310 ${cy - h / 2 + amp}, 390 ${cy - h / 2} L 390 ${cy + h / 2} C 310 ${cy + h / 2 + amp}, 150 ${cy + h / 2 - amp}, 70 ${cy + h / 2} Z`;
          items.push(`<path d="${d}" ${common} />`);
        }
        shapes = items.join('');
      } else if (l.type === 'checker') {
        const sq = Math.max(18, Math.min(72, Number(l.width) || 38));
        const items = [];
        for (let row = 0, gy = 36; gy < 490; gy += sq, row++) {
          for (let col = 0, gx = 92; gx < 370; gx += sq, col++) {
            if ((row + col) % 2 === 0) {
              items.push(`<rect x="${gx}" y="${gy}" width="${sq}" height="${sq}" ${common} />`);
            }
          }
        }
        return `<g ${rot} ${idAttr}>${items.join('')}</g>`;
      } else if (l.type === 'camo-shards') {
        const scale = Math.max(0.5, Math.min(2.2, (Number(l.width) || 44) / 44));
        const cx = Number(l.x);
        const cy = Number(l.y);
        const polys = [
          [-110, -140, -10, -85, -80, -35],
          [20, -155, 115, -105, 45, -45],
          [-120, -15, -20, 40, -95, 95],
          [5, -20, 110, 35, 30, 110],
          [-75, 105, 40, 145, -45, 200],
          [45, 115, 120, 165, 65, 215],
        ];
        shapes = polys
          .map((pts) => {
            const pStr = [
              `${(cx + pts[0] * scale).toFixed(1)},${(cy + pts[1] * scale).toFixed(1)}`,
              `${(cx + pts[2] * scale).toFixed(1)},${(cy + pts[3] * scale).toFixed(1)}`,
              `${(cx + pts[4] * scale).toFixed(1)},${(cy + pts[5] * scale).toFixed(1)}`,
            ].join(' ');
            return `<polygon points="${pStr}" ${common} />`;
          })
          .join('');
      } else if (l.type === 'freehand' && Array.isArray(l.points) && l.points.length >= 2) {
        const d = l.points
          .map((pt, pIdx) => `${pIdx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
          .join(' ');
        const strokeW = Math.max(4, Math.min(48, Number(l.width) || 14));
        return `<path d="${d}" fill="none" stroke="${paint}" stroke-opacity="${Number(l.opacity) || 1}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" ${idAttr} />`;
      }

      return `<g ${rot} ${idAttr}>${shapes}</g>`;
    })
    .join('');
}

function renderSleeves(uid, cfg) {
  const { sleeveLength, colors, features, pattern } = cfg;
  if (sleeveLength === 'sleeveless') return '';
  const isLong = sleeveLength === 'long';
  const primaryFill = segFill(uid, cfg, 'primary', colors.primary);
  const secondaryFill = segFill(uid, cfg, 'secondary', colors.secondary);
  const sleeveColorFill = segFill(uid, cfg, 'sleeveColor', colors.sleeveColor || colors.secondary);
  const accFill = segFill(uid, cfg, 'accent', colors.accent);

  const sleeveBase = features.raglanSleeves
    ? features.contrastSleeves
      ? sleeveColorFill
      : secondaryFill
    : features.contrastSleeves
      ? sleeveColorFill
      : primaryFill;
  const rightSleeveBase =
    pattern === 'half-split' && !features.raglanSleeves && !features.contrastSleeves
      ? secondaryFill
      : sleeveBase;

  const lPath = isLong ? LONG_L_PATH : SHORT_L_PATH;
  const rPath = isLong ? LONG_R_PATH : SHORT_R_PATH;

  const lClip = isLong ? `${uid}-l-long-clip` : `${uid}-l-short-clip`;
  const rClip = isLong ? `${uid}-r-long-clip` : `${uid}-r-short-clip`;

  // Smooth curved cuff trim bands (independent Hand Edge color)
  const handEdge = segFill(uid, cfg, 'sleeveCuff', colors.sleeveCuff || colors.collarCuff);
  const cuffTrim = features.cuffTrim
    ? isLong
      ? `
        <g clip-path="url(#${lClip})" data-section="colors">
          <path d="M 30 310 Q 55 322 82 324 L 76 346 L 28 336 Z" fill="${handEdge}" />
          <path d="M 33 311 Q 55 322 80 324" fill="none" stroke="${accFill}" stroke-width="1.4" stroke-opacity="0.7" />
        </g>
        <g clip-path="url(#${rClip})" data-section="colors">
          <path d="M 430 310 Q 405 322 378 324 L 384 346 L 432 336 Z" fill="${handEdge}" />
          <path d="M 427 311 Q 405 322 380 324" fill="none" stroke="${accFill}" stroke-width="1.4" stroke-opacity="0.7" />
        </g>
      `
      : `
        <g clip-path="url(#${lClip})" data-section="colors">
          <path d="M 45 158 Q 74 178 104 191 L 96 208 L 38 176 Z" fill="${handEdge}" />
          <path d="M 46 159 Q 74 179 102 191" fill="none" stroke="${accFill}" stroke-width="1.4" stroke-opacity="0.75" />
        </g>
        <g clip-path="url(#${rClip})" data-section="colors">
          <path d="M 415 158 Q 386 178 356 191 L 364 208 L 422 176 Z" fill="${handEdge}" />
          <path d="M 414 159 Q 386 179 358 191" fill="none" stroke="${accFill}" stroke-width="1.4" stroke-opacity="0.75" />
        </g>
      `
    : '';

  // Optional 3 athletic shoulder stripes running along top sleeve edge
  const shoulderStripes = features.shoulderStripes
    ? isLong
      ? `
        <g clip-path="url(#${lClip})" opacity="0.92">
          <path d="M 118 76 C 95 130 65 215 44 300" stroke="${accFill}" stroke-width="4" fill="none" />
          <path d="M 124 81 C 102 134 72 218 51 302" stroke="${accFill}" stroke-width="4" fill="none" />
          <path d="M 130 86 C 108 138 79 221 58 304" stroke="${accFill}" stroke-width="4" fill="none" />
        </g>
        <g clip-path="url(#${rClip})" opacity="0.92">
          <path d="M 342 76 C 365 130 395 215 416 300" stroke="${accFill}" stroke-width="4" fill="none" />
          <path d="M 336 81 C 358 134 388 218 409 302" stroke="${accFill}" stroke-width="4" fill="none" />
          <path d="M 330 86 C 352 138 381 221 402 304" stroke="${accFill}" stroke-width="4" fill="none" />
        </g>
      `
      : `
        <g clip-path="url(#${lClip})" opacity="0.92">
          <line x1="118" y1="78" x2="50" y2="167" stroke="${accFill}" stroke-width="4" />
          <line x1="124" y1="83" x2="56" y2="172" stroke="${accFill}" stroke-width="4" />
          <line x1="130" y1="88" x2="62" y2="177" stroke="${accFill}" stroke-width="4" />
        </g>
        <g clip-path="url(#${rClip})" opacity="0.92">
          <line x1="342" y1="78" x2="410" y2="167" stroke="${accFill}" stroke-width="4" />
          <line x1="336" y1="83" x2="404" y2="172" stroke="${accFill}" stroke-width="4" />
          <line x1="330" y1="88" x2="398" y2="177" stroke="${accFill}" stroke-width="4" />
        </g>
      `
    : '';

  // Goalkeeper articulated elbow & forearm padding zones
  const gkPadding =
    isLong && features.gkElbowPadding
      ? `
        <g clip-path="url(#${lClip})" opacity="0.88">
          <path d="M 60 206 L 94 214 L 84 268 L 48 258 Z" fill="#000000" fill-opacity="0.22" stroke="${accFill}" stroke-opacity="0.35" stroke-width="1" />
          <line x1="57" y1="222" x2="90" y2="230" stroke="${accFill}" stroke-opacity="0.3" stroke-width="1.2" />
          <line x1="53" y1="238" x2="87" y2="246" stroke="${accFill}" stroke-opacity="0.3" stroke-width="1.2" />
          <line x1="50" y1="252" x2="84" y2="260" stroke="${accFill}" stroke-opacity="0.3" stroke-width="1.2" />
        </g>
        <g clip-path="url(#${rClip})" opacity="0.88">
          <path d="M 400 206 L 366 214 L 376 268 L 412 258 Z" fill="#000000" fill-opacity="0.22" stroke="${accFill}" stroke-opacity="0.35" stroke-width="1" />
          <line x1="403" y1="222" x2="370" y2="230" stroke="${accFill}" stroke-opacity="0.3" stroke-width="1.2" />
          <line x1="407" y1="238" x2="373" y2="246" stroke="${accFill}" stroke-opacity="0.3" stroke-width="1.2" />
          <line x1="410" y1="252" x2="376" y2="260" stroke="${accFill}" stroke-opacity="0.3" stroke-width="1.2" />
        </g>
      `
      : '';

  // Hoops or shoulder-panel continuity on sleeves
  let sleevePattern = '';
  if (pattern === 'shoulder-panels' && !features.raglanSleeves) {
    sleevePattern = `
      <g clip-path="url(#${lClip})"><rect x="30" y="68" width="100" height="76" fill="${secondaryFill}" /></g>
      <g clip-path="url(#${rClip})"><rect x="330" y="68" width="100" height="76" fill="${secondaryFill}" /></g>
    `;
  } else if (pattern === 'hoops' && !features.raglanSleeves) {
    sleevePattern = `
      <g clip-path="url(#${lClip})">
        <rect x="20" y="96" width="110" height="32" fill="${secondaryFill}" />
        <rect x="20" y="160" width="110" height="32" fill="${secondaryFill}" />
      </g>
      <g clip-path="url(#${rClip})">
        <rect x="330" y="96" width="110" height="32" fill="${secondaryFill}" />
        <rect x="330" y="160" width="110" height="32" fill="${secondaryFill}" />
      </g>
    `;
  } else if (pattern === 'custom-structure' && !features.raglanSleeves) {
    const sleeveLayers = renderCustomStructureLayers(
      cfg.customDesignLayers || [],
      'sleeves',
      '',
      cfg._renderSide || 'front',
      uid
    );
    if (sleeveLayers) {
      sleevePattern = `
        <g clip-path="url(#${lClip})">${sleeveLayers}</g>
        <g clip-path="url(#${rClip})">${sleeveLayers}</g>
      `;
    }
  }

  return `
    <g data-section="design">
      <path d="${lPath}" fill="${sleeveBase}" />
      <path d="${rPath}" fill="${rightSleeveBase}" />
      ${sleevePattern}
      <path d="${lPath}" fill="url(#${uid}-mesh-weave)" />
      <path d="${rPath}" fill="url(#${uid}-mesh-weave)" />
      ${shoulderStripes}
      ${gkPadding}
      ${cuffTrim}
      <path d="${lPath}" fill="url(#${uid}-sleeve-shade-l)" />
      <path d="${rPath}" fill="url(#${uid}-sleeve-shade-r)" />
    </g>
  `;
}

function renderCollar(uid, cfg, side) {
  const { collar, colors, writings, features } = cfg;
  const primaryFill = segFill(uid, cfg, 'primary', colors.primary);
  const trim = segFill(uid, cfg, 'collarCuff', colors.collarCuff);
  const acc = segFill(uid, cfg, 'accent', colors.accent);
  const textFill = segFill(uid, cfg, 'text', colors.text);
  const showPiping = features?.collarPiping !== false;
  const motto = escapeXml((writings.collarMotto || '').toUpperCase());

  if (side === 'back') {
    const collarRibbon =
      collar === 'polo'
        ? `
          <path d="M 172 48 Q 230 36 288 48 L 284 68 Q 230 56 176 68 Z" fill="${trim}" stroke="#000000" stroke-opacity="0.25" stroke-width="1" />
          ${showPiping ? `<path d="M 174 68 Q 230 56 286 68" fill="none" stroke="${acc}" stroke-width="1.4" stroke-opacity="0.65" />` : ''}
        `
        : `
          <path d="M 172 48 Q 230 37 288 48 L 283 60 Q 230 50 177 60 Z" fill="${trim}" />
          ${showPiping ? `<path d="M 177 60 Q 230 50 283 60" fill="none" stroke="${acc}" stroke-width="1.3" stroke-opacity="0.6" />` : ''}
        `;

    const backNeckLabel = motto
      ? `<text x="230" y="75" text-anchor="middle" class="j-ui" font-size="6.4" font-weight="700" letter-spacing="1.6" fill="${textFill}" fill-opacity="0.82">${motto.slice(0, 18)}</text>`
      : '';

    return `
      <g data-section="collar">
        ${collarRibbon}
        ${backNeckLabel}
      </g>
    `;
  }

  // Front inner collar cavity & neck tape tailored to neckline depth
  const isDeepNeck = collar === 'vneck' || collar === 'crossover' || collar === 'scoop';
  const neckCavityPath =
    collar === 'scoop'
      ? 'M 174 48 Q 230 38 286 48 C 272 104 188 104 174 48 Z'
      : isDeepNeck
        ? 'M 174 48 Q 230 38 286 48 C 266 82 246 98 230 109 C 214 98 194 82 174 48 Z'
        : 'M 174 48 Q 230 38 286 48 C 270 92 190 92 174 48 Z';

  const innerNeck = `
    <path d="${neckCavityPath}" fill="${primaryFill}" />
    <path d="${neckCavityPath}" fill="url(#${uid}-neck-cavity)" />
    <path d="M 186 50 Q 230 43 274 50 L 270 59 Q 230 52 190 59 Z" fill="${trim}" fill-opacity="0.9" />
    ${
      motto
        ? `<text x="230" y="55" text-anchor="middle" class="j-ui" font-size="5.6" font-weight="700" letter-spacing="1.4" fill="${textFill}" fill-opacity="0.88">${motto}</text>`
        : ''
    }
  `;

  let frontCollar = '';
  switch (collar) {
    case 'vneck':
      frontCollar = `
        <path d="M 171 48 L 180 48 C 194 78 214 96 230 107 C 246 96 266 78 280 48 L 289 48 C 274 84 252 106 230 118 C 208 106 186 84 171 48 Z" fill="${trim}" />
        ${showPiping ? `<path d="M 179 49 C 193 79 213 98 230 110 C 247 98 267 79 281 49" fill="none" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.7" />` : ''}
      `;
      break;
    case 'polo':
      frontCollar = `
        <path d="M 222 76 L 238 76 L 237 142 L 223 142 Z" fill="${trim}" stroke="#000000" stroke-opacity="0.22" stroke-width="0.8" />
        <path d="M 172 48 Q 196 74 226 81 L 226 91 Q 192 83 169 54 Z" fill="${trim}" />
        <path d="M 288 48 Q 264 74 234 81 L 234 91 Q 268 83 291 54 Z" fill="${trim}" />
        <circle cx="230" cy="110" r="2.2" fill="${acc}" />
        <circle cx="230" cy="128" r="2.2" fill="${acc}" />
        <path d="M 172 47 L 194 42 L 227 89 L 196 103 L 164 76 Z" fill="${trim}" stroke="#000000" stroke-opacity="0.22" stroke-width="0.8" />
        <path d="M 288 47 L 266 42 L 233 89 L 264 103 L 296 76 Z" fill="${trim}" stroke="#000000" stroke-opacity="0.22" stroke-width="0.8" />
        ${showPiping ? `<path d="M 167 75 L 196 100 L 226 90" fill="none" stroke="${acc}" stroke-width="1.2" stroke-opacity="0.7" /><path d="M 293 75 L 264 100 L 234 90" fill="none" stroke="${acc}" stroke-width="1.2" stroke-opacity="0.7" />` : ''}
      `;
      break;
    case 'mandarin':
      frontCollar = `
        <path d="M 173 45 L 182 43 C 194 72 212 81 228 84 L 228 99 C 204 94 182 79 173 45 Z" fill="${trim}" />
        <path d="M 287 45 L 278 43 C 266 72 248 81 232 84 L 232 99 C 256 94 278 79 287 45 Z" fill="${trim}" />
        <rect x="225" y="81" width="10" height="40" rx="2" fill="${trim}" stroke="#000000" stroke-opacity="0.25" stroke-width="0.8" />
        <circle cx="230" cy="92" r="2.3" fill="${acc}" />
      `;
      break;
    case 'crossover':
      frontCollar = `
        <path d="M 171 48 L 181 48 C 195 79 218 96 244 104 L 233 114 C 204 104 184 82 171 48 Z" fill="${trim}" />
        <path d="M 289 48 L 279 48 C 265 79 242 96 216 104 L 227 114 C 256 104 276 82 289 48 Z" fill="${trim}" />
        ${showPiping ? `<path d="M 177 50 C 192 82 214 98 238 107" fill="none" stroke="${acc}" stroke-width="1.3" stroke-opacity="0.7" />` : ''}
      `;
      break;
    case 'scoop':
      frontCollar = `
        <path d="M 170 48 L 181 48 C 194 98 266 98 279 48 L 290 48 C 275 112 185 112 170 48 Z" fill="${trim}" />
        ${showPiping ? `<path d="M 180 50 C 194 100 266 100 280 50" fill="none" stroke="${acc}" stroke-width="1.5" stroke-opacity="0.72" />` : ''}
      `;
      break;
    case 'crew':
    default:
      frontCollar = `
        <path d="M 170 48 L 180 48 C 194 82 266 82 280 48 L 290 48 C 276 96 184 96 170 48 Z" fill="${trim}" />
        ${showPiping ? `<path d="M 179 49 C 194 84 266 84 281 49" fill="none" stroke="${acc}" stroke-width="1.4" stroke-opacity="0.65" />` : ''}
      `;
      break;
  }

  return `
    <g data-section="collar">
      ${innerNeck}
      ${frontCollar}
    </g>
  `;
}

export function renderCrestSvg(uid, crest, cx = 288, cy = 152, scale = 1) {
  if (!crest.enabled) return '';

  const p = crest.primaryColor;
  const s = crest.secondaryColor;
  const b = crest.borderColor;
  const monogram = escapeXml((crest.monogram || 'AFC').slice(0, 3).toUpperCase());

  if (crest.customCrestImage) {
    return `
      <g transform="translate(${cx}, ${cy}) scale(${scale})" data-section="crest">
        <image href="${escapeXml(crest.customCrestImage)}" x="-24" y="-26" width="48" height="52" preserveAspectRatio="xMidYMid meet" />
      </g>
    `;
  }

  const shapePaths = {
    shield: 'M -19 -20 L 19 -20 L 19 4 C 19 16 8 24 0 28 C -8 24 -19 16 -19 4 Z',
    chevron: 'M -20 -20 L 20 -20 L 20 8 L 0 28 L -20 8 Z',
    roundel: 'M 0 -22 A 22 22 0 1 0 0 22 A 22 22 0 1 0 0 -22 Z',
    hexagon: 'M 0 -23 L 20 -11 L 20 11 L 0 23 L -20 11 L -20 -11 Z',
    diamond: 'M 0 -25 L 21 0 L 0 25 L -21 0 Z',
  };

  const shapePath = shapePaths[crest.shape] || shapePaths.shield;

  let motifLayer = '';
  if (crest.motif === 'stripes') {
    motifLayer = `
      <rect x="-13" y="-26" width="7" height="56" fill="${s}" />
      <rect x="-2" y="-26" width="4" height="56" fill="${s}" />
      <rect x="6" y="-26" width="7" height="56" fill="${s}" />
    `;
  } else if (crest.motif === 'sash') {
    motifLayer = `<polygon points="-28,-12 -14,-28 28,14 14,28" fill="${s}" />`;
  } else if (crest.motif === 'split') {
    motifLayer = `<rect x="0" y="-28" width="28" height="56" fill="${s}" />`;
  } else if (crest.motif === 'cross') {
    motifLayer = `
      <rect x="-4" y="-28" width="8" height="56" fill="${s}" />
      <rect x="-28" y="-4" width="56" height="8" fill="${s}" />
    `;
  }

  let emblemLayer = '';
  switch (crest.emblem) {
    case 'football':
      emblemLayer = `
        <circle cx="0" cy="-2" r="9.5" fill="${b}" />
        <polygon points="0,-7 4.5,-3.5 3,2 -3,2 -4.5,-3.5" fill="${p}" />
        <text x="0" y="16" text-anchor="middle" class="j-ui" font-size="8" font-weight="800" letter-spacing="0.6" fill="${b}">${monogram}</text>
      `;
      break;
    case 'crown':
      emblemLayer = `
        <polygon points="-10,-2 -8,-11 -3,-5 0,-13 3,-5 8,-11 10,-2" fill="${b}" />
        <rect x="-10" y="-1" width="20" height="3" rx="1" fill="${b}" />
        <text x="0" y="14" text-anchor="middle" class="j-ui" font-size="9.5" font-weight="800" letter-spacing="0.7" fill="${b}">${monogram}</text>
      `;
      break;
    case 'wing':
      emblemLayer = `
        <path d="M -12 2 Q -4 -10 12 -10 Q 5 -2 10 2 Q 0 2 -12 8 Z" fill="${b}" />
        <text x="0" y="16" text-anchor="middle" class="j-ui" font-size="8.5" font-weight="800" letter-spacing="0.6" fill="${b}">${monogram}</text>
      `;
      break;
    case 'star':
      emblemLayer = `
        <polygon points="0,-13 3,-4 12,-4 5,2 7,11 0,5 -7,11 -5,2 -12,-4 -3,-4" fill="${b}" />
        <text x="0" y="18" text-anchor="middle" class="j-ui" font-size="7.5" font-weight="800" fill="${b}">${monogram}</text>
      `;
      break;
    case 'bolt':
      emblemLayer = `
        <polygon points="2,-14 -8,0 -1,0 -4,12 9,-3 1,-3" fill="${b}" />
      `;
      break;
    case 'monogram':
    default:
      emblemLayer = `
        <text x="0" y="5" text-anchor="middle" class="j-ui" font-size="13.5" font-weight="900" letter-spacing="0.5" fill="${b}">${monogram}</text>
      `;
      break;
  }

  // Stars above crest
  const stars = [];
  const count = crest.stars || 0;
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 9;
    const arcY = -28 - Math.cos((offset / 22) * 1.1) * 3;
    stars.push(
      `<polygon transform="translate(${offset}, ${arcY}) scale(0.32)" points="0,-10 2.9,-3.2 10,-3.2 4.4,1.2 6.5,8.2 0,4 -6.5,8.2 -4.4,1.2 -10,-3.2 -2.9,-3.2" fill="${b}" />`
    );
  }

  return `
    <g transform="translate(${cx}, ${cy}) scale(${scale})" data-section="crest">
      <clipPath id="${uid}-crest-clip">
        <path d="${shapePath}" />
      </clipPath>
      ${stars.join('')}
      <path d="${shapePath}" fill="${p}" />
      <g clip-path="url(#${uid}-crest-clip)">
        ${motifLayer}
        <rect x="-24" y="-26" width="48" height="54" fill="#000000" fill-opacity="0.18" />
      </g>
      <path d="${shapePath}" fill="none" stroke="${b}" stroke-width="2.4" />
      ${emblemLayer}
    </g>
  `;
}

function renderResizeGrip(rx, ry, itemType) {
  return `
    <g data-resize-item="${itemType}" style="cursor: nwse-resize;">
      <circle cx="${rx}" cy="${ry}" r="7.5" fill="#ffffff" stroke="#123d2e" stroke-width="2" />
      <path d="M ${rx - 2.6} ${ry - 2.6} L ${rx + 2.6} ${ry + 2.6} M ${rx - 0.2} ${ry + 2.6} L ${rx + 2.6} ${ry + 2.6} L ${rx + 2.6} ${ry - 0.2}" fill="none" stroke="#123d2e" stroke-width="1.35" stroke-linecap="round" />
    </g>
  `;
}

function renderFrontWritings(uid, cfg, options = {}) {
  const { writings, colors } = cfg;
  const elements = [];
  const textFill = segFill(uid, cfg, 'text', colors.text);
  const accFill = segFill(uid, cfg, 'accent', colors.accent);
  const shadowAttr = writings.textShadow ? `filter="url(#${uid}-text-shadow)"` : '';
  const toCase = (s) => (writings.uppercaseNames !== false ? String(s || '').toUpperCase() : String(s || ''));

  // Optional small front chest squad number (draggable & resizable in studio!)
  if (writings.showFrontNumber && writings.playerNumber) {
    const fx = Number(writings.frontNumberX) || 230;
    const fy = Number(writings.frontNumberY) || 182;
    const fSize = Number(writings.frontNumberSize) || 30;
    const gripRx = Math.min(340, fx + Math.round(fSize * (writings.playerNumber.length === 1 ? 0.36 : 0.6)));
    const gripRy = Math.min(370, fy + 4);
    elements.push(`
      <g data-section="writings" data-drag-item="front-number" style="cursor: move;" ${shadowAttr}>
        <text x="${fx}" y="${fy}" text-anchor="middle" class="j-num" font-size="${fSize}" font-weight="800" fill="${textFill}" letter-spacing="0.5">${escapeXml(writings.playerNumber)}</text>
      </g>
      ${options.interactiveResize ? renderResizeGrip(gripRx, gripRy, 'front-number') : ''}
    `);
  }

  // Front sponsor mark or custom sponsor image (draggable in studio!)
  if (writings.showSponsor) {
    const sponsorX = Number(writings.sponsorX) || 230;
    const defaultY = writings.showFrontNumber && writings.playerNumber ? 256 : 244;
    const sponsorY = Number(writings.sponsorY) || defaultY;
    if (writings.customSponsorImage) {
      elements.push(`
        <g data-section="writings" data-drag-item="sponsor" style="cursor: move;">
          <image href="${escapeXml(writings.customSponsorImage)}" x="${sponsorX - 75}" y="${sponsorY - 28}" width="150" height="52" preserveAspectRatio="xMidYMid meet" />
        </g>
      `);
    } else if (writings.sponsorText) {
      const len = writings.sponsorText.length;
      const autoSize = len <= 7 ? 31 : len <= 12 ? 24 : 18;
      const fontSize = Number(writings.sponsorSize) > 0 ? Number(writings.sponsorSize) : autoSize;
      const spSpacing = Math.max(0.5, Number(writings.letterSpacing ?? 2) * 1.1);
      elements.push(`
        <g data-section="writings" data-drag-item="sponsor" style="cursor: move;" ${shadowAttr}>
          <text x="${sponsorX}" y="${sponsorY}" text-anchor="middle" class="j-sponsor" font-size="${fontSize}" font-weight="900" letter-spacing="${spSpacing}" fill="${textFill}">${escapeXml(toCase(writings.sponsorText))}</text>
          ${
            writings.sponsorSubtext
              ? `<text x="${sponsorX}" y="${sponsorY + 15}" text-anchor="middle" class="j-sponsor" font-size="8.2" font-weight="700" letter-spacing="3.5" fill="${textFill}" fill-opacity="0.82">${escapeXml(toCase(writings.sponsorSubtext))}</text>`
              : ''
          }
        </g>
      `);
    }
  }

  // Lower right hem jock tag (Pro spec label)
  if (writings.jockTagText) {
    const tagText = escapeXml(writings.jockTagText.toUpperCase());
    elements.push(`
      <g transform="translate(274, 434)" data-section="writings" pointer-events="none">
        <rect x="0" y="0" width="54" height="19" rx="2.5" fill="#090d16" fill-opacity="0.72" stroke="${accFill}" stroke-opacity="0.65" stroke-width="0.9" />
        <text x="27" y="8.5" text-anchor="middle" class="j-ui" font-size="4.3" font-weight="800" letter-spacing="0.7" fill="${accFill}">${cfg.role === 'goalkeeper' ? 'PRO GK SPEC' : 'MATCH ISSUE'}</text>
        <text x="27" y="15" text-anchor="middle" class="j-ui" font-size="3.9" font-weight="600" letter-spacing="0.4" fill="#e2e8f0">${tagText.slice(0, 18)}</text>
      </g>
    `);
  }

  // Optional sleeve patch or uploaded sleeve logo on wearer's left sleeve (viewer right)
  if (writings.showSleevePatch && (writings.customSleeveImage || writings.sleeveText)) {
    const pos = cfg.sleeveLength === 'long' ? 'translate(376, 146) rotate(18)' : 'translate(378, 144) rotate(24)';
    if (writings.customSleeveImage) {
      elements.push(`
        <g transform="${pos}" data-section="crest" pointer-events="none">
          <image href="${escapeXml(writings.customSleeveImage)}" x="-16" y="-16" width="32" height="32" preserveAspectRatio="xMidYMid meet" />
        </g>
      `);
    } else {
      elements.push(`
        <g transform="${pos}" data-section="crest" pointer-events="none">
          <rect x="-18" y="-11" width="36" height="22" rx="4" fill="#0b1220" fill-opacity="0.82" stroke="${accFill}" stroke-width="1.2" />
          <text x="0" y="-1" text-anchor="middle" class="j-ui" font-size="4.6" font-weight="800" letter-spacing="0.6" fill="${accFill}">${cfg.role === 'goalkeeper' ? 'GK' : '26/27'}</text>
          <text x="0" y="6.5" text-anchor="middle" class="j-ui" font-size="4.8" font-weight="700" letter-spacing="0.5" fill="#ffffff">${escapeXml(writings.sleeveText.toUpperCase().slice(0, 11))}</text>
        </g>
      `);
    }
  }

  return elements.join('');
}

function renderBackWritings(uid, cfg, options = {}) {
  const { writings, colors } = cfg;
  const elements = [];
  const rawName = writings.playerName || '';
  const playerName = escapeXml(writings.uppercaseNames !== false ? rawName.toUpperCase() : rawName);
  const numStr = escapeXml(writings.playerNumber || '');
  const textFill = segFill(uid, cfg, 'text', colors.text);
  const shadowAttr = writings.textShadow ? `filter="url(#${uid}-text-shadow)"` : '';
  const letterSpacing = Number(writings.letterSpacing ?? 2);

  if (playerName) {
    const nameX = Number(writings.backNameX) || 230;
    const nameY = Number(writings.backNameY) || 138;
    const len = playerName.length;
    const defaultSize = len <= 7 ? 26 : len <= 11 ? 22 : len <= 14 ? 19 : 16;
    const baseNameSize = Number(writings.backNameSize) || defaultSize;
    const nameSize = len > 11 ? Math.round(baseNameSize * 0.86) : baseNameSize;
    const nameCurve =
      writings.nameCurve !== undefined
        ? Number(writings.nameCurve)
        : writings.archPlayerName === false
          ? 0
          : 26;

    if (nameCurve !== 0) {
      elements.push(`
        <g data-section="writings" data-drag-item="back-name" style="cursor: move;" ${shadowAttr}>
          <rect x="${nameX - 80}" y="${nameY - 26}" width="160" height="36" fill="none" pointer-events="all" />
          <text class="j-name" font-size="${nameSize}" font-weight="800" letter-spacing="${letterSpacing}" fill="${textFill}">
            <textPath href="#${uid}-name-arc" startOffset="50%" text-anchor="middle">${playerName}</textPath>
          </text>
        </g>
      `);
    } else {
      elements.push(`
        <g data-section="writings" data-drag-item="back-name" style="cursor: move;" ${shadowAttr}>
          <rect x="${nameX - 80}" y="${nameY - 26}" width="160" height="36" fill="none" pointer-events="all" />
          <text x="${nameX}" y="${nameY}" text-anchor="middle" class="j-name" font-size="${nameSize}" font-weight="800" letter-spacing="${letterSpacing}" fill="${textFill}">${playerName}</text>
        </g>
      `);
    }
  }

  if (numStr) {
    const numX = Number(writings.backNumberX) || 230;
    const numY = Number(writings.backNumberY) || 308;
    const numSize = Number(writings.backNumberSize) || (numStr.length === 1 ? 156 : 148);
    const skew = writings.numberFont === 'angular-pro' ? ` transform="skewX(-4)" transform-origin="${numX} ${numY - 36}"` : '';
    const outlineWidth = Number(writings.numberOutlineWidth) || 6.5;
    const strokeAttrs = writings.showNumberOutline
      ? `stroke="${colors.numberOutline}" stroke-width="${outlineWidth}" stroke-linejoin="round" paint-order="stroke fill"`
      : '';

    const rx = Math.min(340, numX + Math.round(numSize * (numStr.length === 1 ? 0.34 : 0.54)));
    const ry = Math.min(440, numY + 8);
    elements.push(`
      <g data-section="writings" data-drag-item="back-number" style="cursor: move;" ${shadowAttr}>
        <g${skew}>
          <text x="${numX}" y="${numY}" text-anchor="middle" class="j-num" font-size="${numSize}" font-weight="800" letter-spacing="-2" fill="${textFill}" ${strokeAttrs}>${numStr}</text>
          ${
            writings.showNumberPerforations
              ? `<text x="${numX}" y="${numY}" text-anchor="middle" class="j-num" font-size="${numSize}" font-weight="800" letter-spacing="-2" fill="url(#${uid}-num-perf)" pointer-events="none">${numStr}</text>`
              : ''
          }
        </g>
      </g>
      ${options.interactiveResize ? renderResizeGrip(rx, ry, 'back-number') : ''}
    `);
  }

  // Optional lower back club name
  if (writings.clubName) {
    elements.push(`
      <text x="230" y="428" text-anchor="middle" class="j-ui" font-size="9.5" font-weight="800" letter-spacing="3.2" fill="${textFill}" fill-opacity="0.72" data-section="writings" pointer-events="none">${escapeXml(writings.clubName.toUpperCase())}</text>
    `);
  }

  return elements.join('');
}

function renderArmholeBinding(uid, cfg) {
  if (cfg.sleeveLength !== 'sleeveless' || cfg.features?.cuffTrim === false) return '';
  const { colors } = cfg;
  const handEdge = segFill(uid, cfg, 'sleeveCuff', colors.sleeveCuff || colors.collarCuff);
  const accFill = segFill(uid, cfg, 'accent', colors.accent);
  return `
    <g clip-path="url(#${uid}-torso-clip)" data-section="colors">
      <path d="M 142 57 C 149 98 139 148 117 188" fill="none" stroke="${handEdge}" stroke-width="11" stroke-linecap="round" />
      <path d="M 318 57 C 311 98 321 148 343 188" fill="none" stroke="${handEdge}" stroke-width="11" stroke-linecap="round" />
      <path d="M 148 58 C 154 99 144 149 122 188" fill="none" stroke="${accFill}" stroke-width="1.3" stroke-opacity="0.72" />
      <path d="M 312 58 C 306 99 316 149 338 188" fill="none" stroke="${accFill}" stroke-width="1.3" stroke-opacity="0.72" />
    </g>
  `;
}

function renderSidePanelsAndSeams(uid, cfg) {
  const { colors, features, sleeveLength } = cfg;
  const isSleeveless = sleeveLength === 'sleeveless';
  const secondaryFill = segFill(uid, cfg, 'secondary', colors.secondary);
  const accFill = segFill(uid, cfg, 'accent', colors.accent);
  const collarFill = segFill(uid, cfg, 'collarCuff', colors.collarCuff);

  const raglanYokes =
    !isSleeveless && features.raglanSleeves
      ? `
        <g clip-path="url(#${uid}-torso-clip)" data-section="design">
          <path d="M 174 46 L 116 74 L 116 188 Q 152 122 174 46 Z" fill="${secondaryFill}" />
          <path d="M 286 46 L 344 74 L 344 188 Q 308 122 286 46 Z" fill="${secondaryFill}" />
        </g>
      `
      : '';

  const sidePanels = features.sideMeshPanels
    ? `
      <g clip-path="url(#${uid}-torso-clip)" data-section="design">
        <path d="M 112 186 Q 134 295 130 474 L 112 474 Z" fill="${accFill}" fill-opacity="0.88" />
        <path d="M 112 186 Q 134 295 130 474 L 112 474 Z" fill="url(#${uid}-side-mesh)" />
        <path d="M 348 186 Q 326 295 330 474 L 348 474 Z" fill="${accFill}" fill-opacity="0.88" />
        <path d="M 348 186 Q 326 295 330 474 L 348 474 Z" fill="url(#${uid}-side-mesh)" />
      </g>
    `
    : '';

  const armholeSeams = isSleeveless
    ? renderArmholeBinding(uid, cfg)
    : features.raglanSleeves
      ? `
        <path d="M 174 49 C 152 104 134 148 117 188" fill="none" stroke="#000000" stroke-opacity="0.16" stroke-width="1.1" />
        <path d="M 286 49 C 308 104 326 148 343 188" fill="none" stroke="#000000" stroke-opacity="0.16" stroke-width="1.1" />
      `
      : `
        <path d="M 116 74 C 122 114 122 152 117 188" fill="none" stroke="#000000" stroke-opacity="0.12" stroke-width="1.0" />
        <path d="M 344 74 C 338 114 338 152 343 188" fill="none" stroke="#000000" stroke-opacity="0.12" stroke-width="1.0" />
      `;

  const hemPiping = features.hemPiping
    ? `
      <g clip-path="url(#${uid}-torso-clip)" data-section="design">
        <path d="M 118 456 Q 230 480 342 456 L 342 492 L 118 492 Z" fill="${collarFill}" />
        <path d="M 120 456 Q 230 480 340 456" fill="none" stroke="${accFill}" stroke-width="1.6" stroke-opacity="0.75" />
      </g>
    `
    : '';

  const hemStitch = `
    <path d="M 124 459 C 182 478 278 478 336 459" fill="none" stroke="#ffffff" stroke-opacity="0.10" stroke-width="0.9" />
  `;

  return `${raglanYokes}${sidePanels}${hemPiping}${armholeSeams}${hemStitch}`;
}

function renderTailorHanger(uid) {
  return `
    <g pointer-events="none">
      <!-- Brushed brass hook -->
      <path d="M 230 22 L 230 16 C 230 8 242 8 242 15 C 242 19 237 21 234 23" fill="none" stroke="#b8903a" stroke-width="3.2" stroke-linecap="round" />
      <!-- Walnut contoured shoulder hanger peaking behind collar -->
      <path d="M 164 51 Q 200 32 230 26 Q 260 32 296 51 L 288 55 Q 230 39 172 55 Z" fill="#5c3d28" stroke="#3b2618" stroke-width="0.9" />
      <path d="M 176 46 Q 230 31 284 46" fill="none" stroke="#8b5e3c" stroke-width="1.2" stroke-opacity="0.65" />
    </g>
  `;
}

export function renderDesignCanvasSvg(options = {}) {
  const uid = options.uid || 'ws-canvas';
  const side = options.side === 'back' ? 'back' : 'front';
  const baseColor = escapeXml(options.baseColor || '#123d2e');
  const sleeveLength =
    options.sleeveLength === 'sleeveless' ? 'sleeveless' : options.sleeveLength === 'long' ? 'long' : 'short';
  const layers = Array.isArray(options.layers) ? options.layers : [];
  const selectedLayerId = options.selectedLayerId || '';
  const showGuides = options.showGuides !== false;
  const showWritingsPreview = Boolean(options.showWritingsPreview);

  const specs = options.specs || {};
  const kitCfg = options.kitConfig || {};
  const mergedColors = {
    primary: baseColor,
    secondary: specs.sleeveColor || kitCfg.colors?.secondary || '#cbd5e1',
    accent: specs.accentColor || kitCfg.colors?.accent || '#cbd5e1',
    collarCuff: specs.collarCuffColor || kitCfg.colors?.collarCuff || '#f1f5f9',
    sleeveCuff: specs.sleeveCuffColor || kitCfg.colors?.sleeveCuff || specs.collarCuffColor || '#cbd5e1',
    sleeveColor: specs.sleeveColor || baseColor,
    text: kitCfg.colors?.text || '#1e293b',
    numberOutline: kitCfg.colors?.numberOutline || '#0f172a',
  };
  const mergedShades = sanitizeShadesMap(
    {
      ...(kitCfg.shades || {}),
      ...(specs.shades || {}),
      primary: { ...(specs.shades?.primary || kitCfg.shades?.primary || {}), color1: mergedColors.primary },
      collarCuff: { ...(specs.shades?.collarCuff || kitCfg.shades?.collarCuff || {}), color1: mergedColors.collarCuff },
      sleeveCuff: { ...(specs.shades?.sleeveCuff || kitCfg.shades?.sleeveCuff || {}), color1: mergedColors.sleeveCuff },
      sleeveColor: { ...(specs.shades?.sleeveColor || kitCfg.shades?.sleeveColor || {}), color1: mergedColors.sleeveColor },
      accent: { ...(specs.shades?.accent || kitCfg.shades?.accent || {}), color1: mergedColors.accent },
      text: { ...(kitCfg.shades?.text || specs.shades?.text || {}), color1: mergedColors.text },
    },
    mergedColors
  );
  const mergedCfg = {
    role: specs.role || kitCfg.role || 'outfield',
    kitSlot: kitCfg.kitSlot || 'home',
    pattern: 'custom-structure',
    collar: specs.collar || kitCfg.collar || 'crew',
    sleeveLength,
    fabricWeave: specs.fabricWeave || kitCfg.fabricWeave || 'micro-mesh',
    colors: mergedColors,
    shades: mergedShades,
    features: {
      meshTexture: specs.fabricWeave !== 'interlock',
      contrastSleeves: Boolean(specs.contrastSleeves),
      raglanSleeves: Boolean(specs.raglanSleeves),
      shoulderStripes: Boolean(specs.shoulderStripes),
      sideMeshPanels: specs.sideMeshPanels !== false,
      cuffTrim: specs.cuffTrim !== false,
      hemPiping: Boolean(specs.hemPiping),
      collarPiping: specs.collarPiping !== false,
      gkElbowPadding: Boolean(specs.gkElbowPadding),
    },
    writings: kitCfg.writings || { numberFont: 'modern-block', collarMotto: '' },
    crest: kitCfg.crest || { enabled: false },
    customDesignLayers: layers,
  };

  const torsoPath = getTorsoPath(sleeveLength);

  const defs = buildDefs(uid, mergedCfg);
  const torsoLayers = renderCustomStructureLayers(layers, 'torso', selectedLayerId, side, uid);
  const sleeveLayers =
    sleeveLength === 'sleeveless' ? '' : renderCustomStructureLayers(layers, 'sleeves', selectedLayerId, side, uid);

  const lPath = sleeveLength === 'long' ? LONG_L_PATH : SHORT_L_PATH;
  const rPath = sleeveLength === 'long' ? LONG_R_PATH : SHORT_R_PATH;

  const lClip = sleeveLength === 'long' ? `${uid}-l-long-clip` : `${uid}-l-short-clip`;
  const rClip = sleeveLength === 'long' ? `${uid}-r-long-clip` : `${uid}-r-short-clip`;
  const primaryFill = segFill(uid, mergedCfg, 'primary', baseColor);
  const accFill = segFill(uid, mergedCfg, 'accent', mergedCfg.colors.accent);
  const sleeveColorFill = segFill(uid, mergedCfg, 'sleeveColor', mergedCfg.colors.sleeveColor);
  const sleeveFill =
    mergedCfg.features.raglanSleeves || mergedCfg.features.contrastSleeves ? sleeveColorFill : primaryFill;

  // Render smooth curved cuffs (Hand Edge color), shoulder stripes & GK padding
  const f = mergedCfg.features;
  const handEdge = segFill(uid, mergedCfg, 'sleeveCuff', mergedCfg.colors.sleeveCuff || mergedCfg.colors.collarCuff);
  const cuffMarkup = f.cuffTrim
    ? sleeveLength === 'long'
      ? `<g clip-path="url(#${lClip})"><path d="M 30 310 Q 55 322 82 324 L 76 346 L 28 336 Z" fill="${handEdge}" /><path d="M 33 311 Q 55 322 80 324" fill="none" stroke="${accFill}" stroke-width="1.3" stroke-opacity="0.7" /></g>
         <g clip-path="url(#${rClip})"><path d="M 430 310 Q 405 322 378 324 L 384 346 L 432 336 Z" fill="${handEdge}" /><path d="M 427 311 Q 405 322 380 324" fill="none" stroke="${accFill}" stroke-width="1.3" stroke-opacity="0.7" /></g>`
      : `<g clip-path="url(#${lClip})"><path d="M 45 158 Q 74 178 104 191 L 96 208 L 38 176 Z" fill="${handEdge}" /><path d="M 46 159 Q 74 179 102 191" fill="none" stroke="${accFill}" stroke-width="1.3" stroke-opacity="0.75" /></g>
         <g clip-path="url(#${rClip})"><path d="M 415 158 Q 386 178 356 191 L 364 208 L 422 176 Z" fill="${handEdge}" /><path d="M 414 159 Q 386 179 358 191" fill="none" stroke="${accFill}" stroke-width="1.3" stroke-opacity="0.75" /></g>`
    : '';

  const shoulderStripes = f.shoulderStripes
    ? sleeveLength === 'long'
      ? `<g clip-path="url(#${lClip})" opacity="0.92"><path d="M 118 76 C 95 130 65 215 44 300" stroke="${accFill}" stroke-width="4" fill="none" /><path d="M 124 81 C 102 134 72 218 51 302" stroke="${accFill}" stroke-width="4" fill="none" /><path d="M 130 86 C 108 138 79 221 58 304" stroke="${accFill}" stroke-width="4" fill="none" /></g>
         <g clip-path="url(#${rClip})" opacity="0.92"><path d="M 342 76 C 365 130 395 215 416 300" stroke="${accFill}" stroke-width="4" fill="none" /><path d="M 336 81 C 358 134 388 218 409 302" stroke="${accFill}" stroke-width="4" fill="none" /><path d="M 330 86 C 352 138 381 221 402 304" stroke="${accFill}" stroke-width="4" fill="none" /></g>`
      : `<g clip-path="url(#${lClip})" opacity="0.92"><line x1="118" y1="78" x2="50" y2="167" stroke="${accFill}" stroke-width="4" /><line x1="124" y1="83" x2="56" y2="172" stroke="${accFill}" stroke-width="4" /><line x1="130" y1="88" x2="62" y2="177" stroke="${accFill}" stroke-width="4" /></g>
         <g clip-path="url(#${rClip})" opacity="0.92"><line x1="342" y1="78" x2="410" y2="167" stroke="${accFill}" stroke-width="4" /><line x1="336" y1="83" x2="404" y2="172" stroke="${accFill}" stroke-width="4" /><line x1="330" y1="88" x2="398" y2="177" stroke="${accFill}" stroke-width="4" /></g>`
    : '';

  const gkPadMarkup =
    sleeveLength === 'long' && f.gkElbowPadding
      ? `<g clip-path="url(#${lClip})" opacity="0.88"><path d="M 60 206 L 94 214 L 84 268 L 48 258 Z" fill="#000000" fill-opacity="0.22" stroke="${accFill}" stroke-opacity="0.4" stroke-width="1" /></g>
         <g clip-path="url(#${rClip})" opacity="0.88"><path d="M 400 206 L 366 214 L 376 268 L 412 258 Z" fill="#000000" fill-opacity="0.22" stroke="${accFill}" stroke-opacity="0.4" stroke-width="1" /></g>`
      : '';

  const sidePanelsAndSeams = renderSidePanelsAndSeams(uid, mergedCfg);
  const collarMarkup = renderCollar(uid, mergedCfg, side);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId && l.visible !== false);
  const handleDot =
    selectedLayer && selectedLayer.type !== 'freehand'
      ? `<circle cx="${selectedLayer.x}" cy="${selectedLayer.y}" r="7.5" fill="#e0b84c" stroke="#18181b" stroke-width="2" pointer-events="none" />`
      : '';

  const guides = showGuides
    ? `
      <g pointer-events="none" opacity="0.4">
        <line x1="230" y1="44" x2="230" y2="484" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 4" />
        <line x1="118" y1="160" x2="342" y2="160" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 4" />
        <line x1="120" y1="260" x2="340" y2="260" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 4" />
        <line x1="122" y1="360" x2="338" y2="360" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 4" />
      </g>
    `
    : '';

  const crestX = Number(mergedCfg.crest?.x) || 286;
  const crestY = Number(mergedCfg.crest?.y) || 152;
  const previewOverlay = showWritingsPreview
    ? side === 'front'
      ? `<g opacity="0.95">
           <g data-drag-item="crest" style="cursor: move;">${renderCrestSvg(uid, mergedCfg.crest, crestX, crestY, 0.98)}</g>
           ${renderFrontWritings(uid, mergedCfg, { interactiveResize: true })}
         </g>`
      : `<g opacity="0.95">${renderBackWritings(uid, mergedCfg, { interactiveResize: true })}</g>`
    : '';

  const sleeveAssembly =
    sleeveLength === 'sleeveless'
      ? ''
      : `
      <path d="${lPath}" fill="${sleeveFill}" />
      <path d="${rPath}" fill="${sleeveFill}" />
      <g clip-path="url(#${lClip})">${sleeveLayers}</g>
      <g clip-path="url(#${rClip})">${sleeveLayers}</g>
      <path d="${lPath}" fill="url(#${uid}-mesh-weave)" pointer-events="none" />
      <path d="${rPath}" fill="url(#${uid}-mesh-weave)" pointer-events="none" />
      ${shoulderStripes}
      ${gkPadMarkup}
      ${cuffMarkup}
      <path d="${lPath}" fill="url(#${uid}-sleeve-shade-l)" pointer-events="none" />
      <path d="${rPath}" fill="url(#${uid}-sleeve-shade-r)" pointer-events="none" />
      `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 520" role="img" aria-label="Design Structure Workspace Canvas">
    ${defs}
    <g filter="url(#${uid}-shadow)">
      ${sleeveAssembly}

      <path d="${torsoPath}" fill="${primaryFill}" />
      <g clip-path="url(#${uid}-torso-clip)">${torsoLayers}</g>
      <path d="${torsoPath}" fill="url(#${uid}-mesh-weave)" pointer-events="none" />
      ${sidePanelsAndSeams}
      <path d="${torsoPath}" fill="url(#${uid}-chest-silk)" pointer-events="none" />
      <path d="${torsoPath}" fill="url(#${uid}-torso-contour)" pointer-events="none" />
      <path d="${torsoPath}" fill="url(#${uid}-vertical-drape)" pointer-events="none" />
      <path d="${torsoPath}" fill="none" stroke="#000000" stroke-opacity="0.14" stroke-width="1" pointer-events="none" />

      ${collarMarkup}
      ${previewOverlay}
      ${guides}
      ${handleDot}
    </g>
  </svg>`;
}

export function renderFullKitPreviewSvg(cfg) {
  const { colors } = cfg;
  const uid = 'fk';
  const defs = ['primary', 'secondary', 'collarCuff', 'accent']
    .map((seg) => buildShadeGradientDef(`${uid}-seg-${seg}`, cfg.shades?.[seg], seg === 'accent'))
    .join('');
  const primaryFill = segFill(uid, cfg, 'primary', colors.primary);
  const secondaryFill = segFill(uid, cfg, 'secondary', colors.secondary);
  const collarFill = segFill(uid, cfg, 'collarCuff', colors.collarCuff);
  const accFill = segFill(uid, cfg, 'accent', colors.accent);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 230" width="140" height="178" role="img" aria-label="Full Matchday Kit Preview">
    <defs>${defs}</defs>
    <!-- Match Shorts -->
    <path d="M 46 20 L 134 20 L 146 108 L 102 114 L 90 68 L 78 114 L 34 108 Z" fill="${primaryFill}" stroke="rgba(0,0,0,0.22)" stroke-width="1.2" />
    <rect x="46" y="20" width="88" height="10" fill="${collarFill}" />
    <line x1="41" y1="30" x2="36" y2="108" stroke="${accFill}" stroke-width="3.5" />
    <line x1="139" y1="30" x2="144" y2="108" stroke="${accFill}" stroke-width="3.5" />
    <!-- Pro Socks -->
    <path d="M 54 128 L 76 128 L 76 198 L 46 210 C 40 212 38 202 46 196 L 54 190 Z" fill="${primaryFill}" stroke="rgba(0,0,0,0.2)" stroke-width="1" />
    <rect x="54" y="136" width="22" height="10" fill="${secondaryFill}" />
    <path d="M 104 128 L 126 128 L 126 190 L 134 196 C 142 202 140 212 134 210 L 104 198 Z" fill="${primaryFill}" stroke="rgba(0,0,0,0.2)" stroke-width="1" />
    <rect x="104" y="136" width="22" height="10" fill="${secondaryFill}" />
  </svg>`;
}

export function renderJerseySvg(cfg, options = {}) {
  const side = options.side === 'back' ? 'back' : 'front';
  const renderCfg = { ...cfg, _renderSide: side };
  const uid = options.uid || `j-${side}-${Math.random().toString(36).slice(2, 8)}`;
  const interactive = options.interactive !== false;
  const showHanger = options.showHanger !== undefined ? options.showHanger : Boolean(renderCfg.features?.showTailorHanger);
  const torsoPath = getTorsoPath(renderCfg.sleeveLength);

  const defs = buildDefs(uid, renderCfg);
  const sleeves = renderSleeves(uid, renderCfg);
  const patternMarkup = renderTorsoPattern(uid, renderCfg);
  const sidePanelsAndSeams = renderSidePanelsAndSeams(uid, renderCfg);
  const collarMarkup = renderCollar(uid, renderCfg, side);
  const primaryFill = segFill(uid, renderCfg, 'primary', renderCfg.colors.primary);

  const crestX = Number(renderCfg.crest?.x) || 286;
  const crestY = Number(renderCfg.crest?.y) || 152;
  const frontContent =
    side === 'front'
      ? `
        ${renderCrestSvg(uid, renderCfg.crest, crestX, crestY, 0.98)}
        ${renderFrontWritings(uid, renderCfg)}
      `
      : renderBackWritings(uid, renderCfg);

  const cursorStyle = interactive ? 'style="cursor: pointer;"' : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 520" role="img" aria-label="${escapeXml(
    `${renderCfg.writings.clubName || 'Custom'} ${renderCfg.role} ${side} jersey view`
  )}" ${cursorStyle}>
    ${defs}
    ${showHanger ? renderTailorHanger(uid) : ''}
    <g filter="url(#${uid}-shadow)">
      ${sleeves}

      <!-- Torso base + pattern -->
      <path d="${torsoPath}" fill="${primaryFill}" data-section="colors" />
      <g clip-path="url(#${uid}-torso-clip)" data-section="design">
        ${patternMarkup}
      </g>

      <!-- Engineered mesh weave -->
      <path d="${torsoPath}" fill="url(#${uid}-mesh-weave)" pointer-events="none" />

      <!-- Side mesh panels + seams -->
      ${sidePanelsAndSeams}

      <!-- Silky 3D fabric contour shading -->
      <path d="${torsoPath}" fill="url(#${uid}-chest-silk)" pointer-events="none" />
      <path d="${torsoPath}" fill="url(#${uid}-torso-contour)" pointer-events="none" />
      <path d="${torsoPath}" fill="url(#${uid}-vertical-drape)" pointer-events="none" />

      <!-- Garment outer hairline contour -->
      <path d="${torsoPath}" fill="none" stroke="#000000" stroke-opacity="0.14" stroke-width="1" pointer-events="none" />

      <!-- Collar assembly -->
      ${collarMarkup}

      <!-- Crests, sponsor, writings & numbers -->
      ${frontContent}
    </g>
  </svg>`;
}
