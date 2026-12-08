/**
 * Shared validation, sanitization, and color-contrast utilities
 * used by both the frontend studio and the Node order backend.
 */

export const ALLOWED_SPORTS = ['football', 'basketball', 'volleyball', 'rugby', 'training'];
export const ALLOWED_ROLES = ['outfield', 'goalkeeper'];
export const ALLOWED_KIT_SLOTS = ['home', 'away', 'third', 'goalkeeper'];
export const ALLOWED_PATTERNS = [
  'solid',
  'stripes',
  'pinstripes',
  'hoops',
  'sash',
  'half-split',
  'center-band',
  'chevron',
  'gradient-fade',
  'geometric-jacquard',
  'shoulder-panels',
  'gk-shatter',
  'custom-structure',
];
export const ALLOWED_LAYER_TYPES = [
  'stripe-v',
  'stripe-h',
  'sash',
  'chevron',
  'block',
  'diamond-grid',
  'radial-burst',
  'gradient-band',
  'piping-arc',
  'halftone-dots',
  'crest-watermark',
  'side-trim',
  'zigzag',
  'half-split',
  'cross',
  'shoulder-yoke',
  'waves',
  'checker',
  'camo-shards',
  'freehand',
];
export const ALLOWED_LAYER_TARGETS = ['torso', 'sleeves', 'both'];
export const ALLOWED_LAYER_SIDES = ['both', 'front', 'back'];
export const ALLOWED_LAYER_STYLES = ['fill', 'outline'];
export const ALLOWED_FABRIC_WEAVES = ['micro-mesh', 'jacquard', 'interlock', 'ribbed'];
export const ALLOWED_COLLARS = ['crew', 'vneck', 'scoop', 'polo', 'mandarin', 'crossover'];
export const ALLOWED_SLEEVES = ['sleeveless', 'short', 'long'];
export const ALLOWED_FITS = ['match-pro', 'stadium'];
export const ALLOWED_NUMBER_FONTS = [
  'modern-block',
  'classic-condensed',
  'angular-pro',
  'editorial-serif',
  'geometric-sans',
  'vintage-slab',
];
export const ALLOWED_TEXT_FONTS = ALLOWED_NUMBER_FONTS;
export const ALLOWED_SHADE_MODES = ['solid', 'linear-v', 'linear-h', 'diagonal', 'radial'];
export const ALLOWED_SHADE_SEGMENTS = [
  'primary',
  'secondary',
  'sleeveCuff',
  'collarCuff',
  'sleeveColor',
  'accent',
  'text',
];
export const ALLOWED_CREST_SHAPES = ['shield', 'chevron', 'roundel', 'hexagon', 'diamond'];
export const ALLOWED_CREST_MOTIFS = ['solid', 'stripes', 'sash', 'split', 'cross'];
export const ALLOWED_CREST_EMBLEMS = ['monogram', 'football', 'crown', 'wing', 'star', 'bolt'];
export const ALLOWED_SIZES = ['YS', 'YM', 'YL', 'YXL', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_SVG_DATA_URL_RE = /^data:image\/svg\+xml;(?:charset=utf-8;)?base64,[A-Za-z0-9+/=]+$/i;

export function isValidHexColor(value) {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexColor(value, fallback = '#111827') {
  if (!isValidHexColor(value)) return fallback;
  return value.trim().toLowerCase();
}

export function sanitizeShadeSpec(raw = {}, fallbackColor = '#ffffff') {
  const base = normalizeHexColor(fallbackColor, '#ffffff');
  if (typeof raw === 'string') {
    const c = normalizeHexColor(raw, base);
    return { mode: 'solid', color1: c, color2: c, color3: '' };
  }
  const obj = raw && typeof raw === 'object' ? raw : {};
  const mode = ALLOWED_SHADE_MODES.includes(obj.mode) ? obj.mode : 'solid';
  const color1 = normalizeHexColor(obj.color1, base);
  const color2 = normalizeHexColor(obj.color2, color1);
  const color3 = isValidHexColor(obj.color3) ? normalizeHexColor(obj.color3, color2) : '';
  return { mode, color1, color2, color3 };
}

export function sanitizeShadesMap(rawShades = {}, colors = {}) {
  const src = rawShades && typeof rawShades === 'object' ? rawShades : {};
  const out = {};
  for (const seg of ALLOWED_SHADE_SEGMENTS) {
    const fallback = normalizeHexColor(colors[seg], seg === 'primary' ? '#ffffff' : '#cbd5e1');
    out[seg] = sanitizeShadeSpec(src[seg], fallback);
  }
  return out;
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clampText(value, maxLen = 40) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

export function isSafeImageDataUrl(value, maxChars = 600_000) {
  if (!value) return true;
  if (typeof value !== 'string' || value.length > maxChars) return false;
  if (SAFE_RASTER_DATA_URL_RE.test(value)) return true;
  if (SAFE_SVG_DATA_URL_RE.test(value)) {
    try {
      const b64 = value.split(',')[1] || '';
      const decoded =
        typeof Buffer !== 'undefined'
          ? Buffer.from(b64, 'base64').toString('utf8')
          : atob(b64);
      const lowered = decoded.toLowerCase();
      if (
        lowered.includes('<script') ||
        lowered.includes('<foreignobject') ||
        lowered.includes('javascript:') ||
        /\son[a-z]+\s*=/.test(lowered)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function hexToRgb(hex) {
  const clean = normalizeHexColor(hex, '#000000').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function getRelativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(hexA, hexB) {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeDesignLayer(raw = {}, index = 0) {
  const type = ALLOWED_LAYER_TYPES.includes(raw.type) ? raw.type : 'stripe-v';
  const target = ALLOWED_LAYER_TARGETS.includes(raw.target) ? raw.target : 'torso';
  const side = ALLOWED_LAYER_SIDES.includes(raw.side) ? raw.side : 'both';
  const style = ALLOWED_LAYER_STYLES.includes(raw.style) ? raw.style : 'fill';
  const rawPoints = Array.isArray(raw.points) ? raw.points : [];
  const points = rawPoints
    .slice(0, 160)
    .filter((pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
    .map((pt) => ({
      x: Math.round(clampNumber(pt.x, 0, 460, 230) * 10) / 10,
      y: Math.round(clampNumber(pt.y, 0, 520, 260) * 10) / 10,
    }));

  return {
    id: clampText(String(raw.id || `layer-${index + 1}`), 32) || `layer-${index + 1}`,
    name: clampText(raw.name ?? `Layer ${index + 1}`, 30) || `Layer ${index + 1}`,
    type,
    target,
    side,
    style,
    strokeWidth: Math.round(clampNumber(raw.strokeWidth, 1, 18, 4)),
    radius: Math.round(clampNumber(raw.radius, 0, 60, 4)),
    color: normalizeHexColor(raw.color, '#d4af37'),
    shadeMode: ALLOWED_SHADE_MODES.includes(raw.shadeMode) ? raw.shadeMode : 'solid',
    color2: normalizeHexColor(raw.color2, normalizeHexColor(raw.color, '#d4af37')),
    color3: isValidHexColor(raw.color3) ? normalizeHexColor(raw.color3, '#ffffff') : '',
    opacity: Math.round(clampNumber(raw.opacity, 0.1, 1, 1) * 100) / 100,
    x: Math.round(clampNumber(raw.x, 40, 420, 230)),
    y: Math.round(clampNumber(raw.y, 40, 480, 240)),
    width: Math.round(clampNumber(raw.width, 4, 260, 28)),
    height: Math.round(clampNumber(raw.height, 8, 440, 120)),
    angle: Math.round(clampNumber(raw.angle, -85, 85, 0)),
    repeat: Math.round(clampNumber(raw.repeat, 1, 9, 1)),
    gap: Math.round(clampNumber(raw.gap, 10, 140, 44)),
    points,
    visible: raw.visible !== false,
  };
}

export function validateDesignPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Design payload must be an object.'], sanitized: null };
  }
  const name = clampText(payload.name, 48);
  const author = clampText(payload.author ?? 'Studio Designer', 40);
  const baseColor = normalizeHexColor(payload.baseColor, '#123d2e');
  const rawLayers = Array.isArray(payload.layers) ? payload.layers : [];

  if (name.length < 2) {
    errors.push('Design name must be at least 2 characters.');
  }
  if (rawLayers.length === 0) {
    errors.push('Add at least one structural layer before saving.');
  }
  if (rawLayers.length > 24) {
    errors.push('Maximum 24 structural layers allowed per design.');
  }

  const layers = rawLayers.slice(0, 24).map((layer, idx) => sanitizeDesignLayer(layer, idx));
  const rawSpecs = payload.specs && typeof payload.specs === 'object' ? payload.specs : {};
  const specs = {
    sport: ALLOWED_SPORTS.includes(rawSpecs.sport) ? rawSpecs.sport : 'football',
    role: ALLOWED_ROLES.includes(rawSpecs.role) ? rawSpecs.role : 'outfield',
    collar: ALLOWED_COLLARS.includes(rawSpecs.collar) ? rawSpecs.collar : 'crew',
    sleeveLength: ALLOWED_SLEEVES.includes(rawSpecs.sleeveLength) ? rawSpecs.sleeveLength : 'short',
    fabricWeave: ALLOWED_FABRIC_WEAVES.includes(rawSpecs.fabricWeave) ? rawSpecs.fabricWeave : 'micro-mesh',
    collarCuffColor: normalizeHexColor(rawSpecs.collarCuffColor, '#f1f5f9'),
    sleeveCuffColor: normalizeHexColor(
      rawSpecs.sleeveCuffColor,
      normalizeHexColor(rawSpecs.collarCuffColor, '#cbd5e1')
    ),
    accentColor: normalizeHexColor(rawSpecs.accentColor, '#cbd5e1'),
    sleeveColor: normalizeHexColor(rawSpecs.sleeveColor, baseColor),
    contrastSleeves: Boolean(rawSpecs.contrastSleeves),
    raglanSleeves: Boolean(rawSpecs.raglanSleeves),
    shoulderStripes: Boolean(rawSpecs.shoulderStripes),
    sideMeshPanels: rawSpecs.sideMeshPanels !== false,
    cuffTrim: rawSpecs.cuffTrim !== false,
    hemPiping: Boolean(rawSpecs.hemPiping),
    collarPiping: rawSpecs.collarPiping !== false,
    gkElbowPadding: Boolean(rawSpecs.gkElbowPadding),
  };
  specs.shades = sanitizeShadesMap(rawSpecs.shades, {
    primary: baseColor,
    secondary: specs.sleeveColor,
    collarCuff: specs.collarCuffColor,
    sleeveCuff: specs.sleeveCuffColor,
    sleeveColor: specs.sleeveColor,
    accent: specs.accentColor,
    text: rawSpecs.textColor || '#1e293b',
  });

  return {
    valid: errors.length === 0,
    errors,
    sanitized:
      errors.length === 0
        ? {
            name,
            author: author || 'Studio Designer',
            baseColor,
            layers,
            specs,
          }
        : null,
  };
}

export function sanitizeKitConfig(raw = {}) {
  const sport = ALLOWED_SPORTS.includes(raw.sport) ? raw.sport : 'football';
  const role = ALLOWED_ROLES.includes(raw.role) ? raw.role : 'outfield';
  const kitSlot = ALLOWED_KIT_SLOTS.includes(raw.kitSlot) ? raw.kitSlot : role === 'goalkeeper' ? 'goalkeeper' : 'home';
  const pattern = ALLOWED_PATTERNS.includes(raw.pattern) ? raw.pattern : 'solid';
  const collar = ALLOWED_COLLARS.includes(raw.collar) ? raw.collar : 'crew';
  const sleeveLength = ALLOWED_SLEEVES.includes(raw.sleeveLength)
    ? raw.sleeveLength
    : sport === 'basketball'
      ? 'sleeveless'
      : role === 'goalkeeper'
        ? 'long'
        : 'short';
  const fit = ALLOWED_FITS.includes(raw.fit) ? raw.fit : 'match-pro';

  const colorsRaw = raw.colors || {};
  const colors = {
    primary: normalizeHexColor(colorsRaw.primary, '#ffffff'),
    secondary: normalizeHexColor(colorsRaw.secondary, '#cbd5e1'),
    accent: normalizeHexColor(colorsRaw.accent, '#cbd5e1'),
    collarCuff: normalizeHexColor(colorsRaw.collarCuff, '#f1f5f9'),
    sleeveCuff: normalizeHexColor(colorsRaw.sleeveCuff, normalizeHexColor(colorsRaw.collarCuff, '#cbd5e1')),
    sleeveColor: normalizeHexColor(colorsRaw.sleeveColor, colorsRaw.primary || '#ffffff'),
    text: normalizeHexColor(colorsRaw.text, '#1e293b'),
    numberOutline: normalizeHexColor(colorsRaw.numberOutline, '#0f172a'),
  };
  for (const seg of ALLOWED_SHADE_SEGMENTS) {
    if (!colorsRaw[seg] && isValidHexColor(raw.shades?.[seg]?.color1)) {
      colors[seg] = normalizeHexColor(raw.shades[seg].color1, colors[seg]);
    }
  }
  const shades = sanitizeShadesMap(raw.shades, colors);

  const writingsRaw = raw.writings || {};
  const numberFont = ALLOWED_NUMBER_FONTS.includes(writingsRaw.numberFont)
    ? writingsRaw.numberFont
    : 'modern-block';
  const nameFont = ALLOWED_NUMBER_FONTS.includes(writingsRaw.nameFont)
    ? writingsRaw.nameFont
    : numberFont;
  const sponsorFont = ALLOWED_NUMBER_FONTS.includes(writingsRaw.sponsorFont)
    ? writingsRaw.sponsorFont
    : 'geometric-sans';
  const nameCurveDefault = writingsRaw.archPlayerName === false ? 0 : 26;
  const nameCurve = Math.round(
    clampNumber(
      writingsRaw.nameCurve !== undefined ? writingsRaw.nameCurve : nameCurveDefault,
      -40,
      50,
      nameCurveDefault
    )
  );
  const archPlayerName =
    writingsRaw.nameCurve !== undefined ? nameCurve !== 0 : writingsRaw.archPlayerName !== false;

  const writings = {
    clubName: clampText(writingsRaw.clubName ?? 'YOUR CLUB', 28),
    playerName: clampText(writingsRaw.playerName ?? 'PLAYER', 18),
    playerNumber: clampText(String(writingsRaw.playerNumber ?? '10'), 2).replace(/[^0-9]/g, ''),
    numberFont,
    nameFont,
    sponsorFont,
    uppercaseNames: writingsRaw.uppercaseNames !== false,
    archPlayerName,
    nameCurve,
    letterSpacing: Math.round(clampNumber(writingsRaw.letterSpacing, -4, 12, 2) * 10) / 10,
    backNameX: Math.round(clampNumber(writingsRaw.backNameX, 150, 310, 230)),
    backNameY: Math.round(clampNumber(writingsRaw.backNameY, 92, 230, 138)),
    backNameSize: Math.round(clampNumber(writingsRaw.backNameSize, 10, 56, 25)),
    backNumberX: Math.round(clampNumber(writingsRaw.backNumberX, 145, 315, 230)),
    backNumberY: Math.round(clampNumber(writingsRaw.backNumberY, 175, 415, 308)),
    backNumberSize: Math.round(clampNumber(writingsRaw.backNumberSize, 28, 240, 150)),
    showNumberOutline: Boolean(writingsRaw.showNumberOutline),
    numberOutlineWidth: Math.round(clampNumber(writingsRaw.numberOutlineWidth, 1, 14, 6) * 10) / 10,
    textShadow: Boolean(writingsRaw.textShadow),
    showNumberPerforations: writingsRaw.showNumberPerforations !== false,
    showFrontNumber: Boolean(writingsRaw.showFrontNumber),
    frontNumberX: Math.round(clampNumber(writingsRaw.frontNumberX, 145, 315, 230)),
    frontNumberY: Math.round(clampNumber(writingsRaw.frontNumberY, 118, 340, 182)),
    frontNumberSize: Math.round(clampNumber(writingsRaw.frontNumberSize, 12, 110, 30)),
    sponsorText: clampText(writingsRaw.sponsorText ?? 'YOUR SPONSOR', 22),
    sponsorSubtext: clampText(writingsRaw.sponsorSubtext ?? '', 26),
    sponsorSize:
      writingsRaw.sponsorSize === undefined || Number(writingsRaw.sponsorSize) <= 0
        ? 0
        : Math.round(clampNumber(writingsRaw.sponsorSize, 12, 56, 24)),
    sponsorX: Math.round(clampNumber(writingsRaw.sponsorX, 120, 340, 230)),
    sponsorY: Math.round(clampNumber(writingsRaw.sponsorY, 130, 420, 244)),
    showSponsor: writingsRaw.showSponsor !== false,
    collarMotto: clampText(writingsRaw.collarMotto ?? '', 26),
    sleeveText: clampText(writingsRaw.sleeveText ?? '', 16),
    showSleevePatch: writingsRaw.showSleevePatch !== false,
    jockTagText: clampText(writingsRaw.jockTagText ?? '', 28),
    customSponsorImage: isSafeImageDataUrl(writingsRaw.customSponsorImage)
      ? writingsRaw.customSponsorImage || ''
      : '',
    customSleeveImage: isSafeImageDataUrl(writingsRaw.customSleeveImage)
      ? writingsRaw.customSleeveImage || ''
      : '',
  };

  const crestRaw = raw.crest || {};
  const starsNum = Number(crestRaw.stars);
  const crest = {
    enabled: crestRaw.enabled !== false,
    shape: ALLOWED_CREST_SHAPES.includes(crestRaw.shape) ? crestRaw.shape : 'shield',
    motif: ALLOWED_CREST_MOTIFS.includes(crestRaw.motif) ? crestRaw.motif : 'solid',
    emblem: ALLOWED_CREST_EMBLEMS.includes(crestRaw.emblem) ? crestRaw.emblem : 'crown',
    monogram: clampText(crestRaw.monogram ?? 'FC', 3).toUpperCase(),
    stars: Number.isInteger(starsNum) && starsNum >= 0 && starsNum <= 5 ? starsNum : 0,
    x: Math.round(clampNumber(crestRaw.x, 140, 320, 286)),
    y: Math.round(clampNumber(crestRaw.y, 110, 260, 152)),
    primaryColor: normalizeHexColor(crestRaw.primaryColor, '#1e293b'),
    secondaryColor: normalizeHexColor(crestRaw.secondaryColor, '#94a3b8'),
    borderColor: normalizeHexColor(crestRaw.borderColor, '#cbd5e1'),
    customCrestImage: isSafeImageDataUrl(crestRaw.customCrestImage)
      ? crestRaw.customCrestImage || ''
      : '',
  };

  const featuresRaw = raw.features || {};
  const fabricWeave = ALLOWED_FABRIC_WEAVES.includes(raw.fabricWeave)
    ? raw.fabricWeave
    : 'micro-mesh';
  const features = {
    sideMeshPanels: featuresRaw.sideMeshPanels !== false,
    shoulderStripes: Boolean(featuresRaw.shoulderStripes),
    raglanSleeves: Boolean(featuresRaw.raglanSleeves),
    contrastSleeves: Boolean(featuresRaw.contrastSleeves),
    gkElbowPadding:
      featuresRaw.gkElbowPadding !== undefined ? Boolean(featuresRaw.gkElbowPadding) : role === 'goalkeeper',
    meshTexture: featuresRaw.meshTexture !== false,
    cuffTrim: featuresRaw.cuffTrim !== false,
    hemPiping: Boolean(featuresRaw.hemPiping),
    collarPiping: featuresRaw.collarPiping !== false,
    showTailorHanger: Boolean(featuresRaw.showTailorHanger),
  };

  const rawCustomLayers = Array.isArray(raw.customDesignLayers) ? raw.customDesignLayers : [];
  const customDesignLayers = rawCustomLayers.slice(0, 24).map((l, idx) => sanitizeDesignLayer(l, idx));
  const customDesignName = clampText(raw.customDesignName ?? '', 48);

  return {
    sport,
    role,
    kitSlot,
    pattern,
    collar,
    sleeveLength,
    fit,
    fabricWeave,
    colors,
    shades,
    writings,
    crest,
    features,
    customDesignName,
    customDesignLayers,
  };
}

export function validateOrderPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Order payload must be a JSON object.'], sanitized: null };
  }

  const customerName = clampText(payload.customerName, 60);
  const customerEmail = clampText(payload.customerEmail, 100);
  const clubName = clampText(payload.clubName, 60);
  const deliveryNotes = clampText(payload.deliveryNotes, 400);

  if (customerName.length < 2) {
    errors.push('Contact name must be at least 2 characters.');
  }
  if (!EMAIL_RE.test(customerEmail)) {
    errors.push('Please provide a valid email address.');
  }
  if (clubName.length < 2) {
    errors.push('Club or team name must be at least 2 characters.');
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0) {
    errors.push('At least one jersey item is required in the kit order.');
  }
  if (rawItems.length > 60) {
    errors.push('Maximum 60 roster rows per order.');
  }

  const sanitizedItems = [];
  rawItems.slice(0, 60).forEach((item, idx) => {
    if (!item || typeof item !== 'object') {
      errors.push(`Roster item #${idx + 1} is invalid.`);
      return;
    }
    const role = ALLOWED_ROLES.includes(item.role) ? item.role : null;
    const size = ALLOWED_SIZES.includes(item.size) ? item.size : null;
    const sleeveLength = ALLOWED_SLEEVES.includes(item.sleeveLength) ? item.sleeveLength : 'short';
    const playerName = clampText(item.playerName ?? '', 18).toUpperCase();
    const rawNum = String(item.playerNumber ?? '').trim();
    const playerNumber = rawNum === '' ? '' : rawNum.replace(/[^0-9]/g, '').slice(0, 2);
    const quantity = Number(item.quantity);

    if (!role) {
      errors.push(`Item #${idx + 1}: role must be outfield or goalkeeper.`);
    }
    if (!size) {
      errors.push(`Item #${idx + 1}: invalid garment size.`);
    }
    if (rawNum !== '' && !/^\d{1,2}$/.test(rawNum)) {
      errors.push(`Item #${idx + 1}: squad number must be 0–99.`);
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
      errors.push(`Item #${idx + 1}: quantity must be between 1 and 500.`);
    }

    sanitizedItems.push({
      role: role || 'outfield',
      size: size || 'M',
      sleeveLength,
      playerName,
      playerNumber,
      quantity: Number.isInteger(quantity) ? quantity : 1,
    });
  });

  const kitConfig = sanitizeKitConfig(payload.kitConfig || {});

  return {
    valid: errors.length === 0,
    errors,
    sanitized:
      errors.length === 0
        ? {
            customerName,
            customerEmail,
            clubName,
            deliveryNotes,
            items: sanitizedItems,
            kitConfig,
          }
        : null,
  };
}

export function removeLayersFromSide(layers, sideToRemove, targetLayerId = null) {
  if (!Array.isArray(layers)) return [];
  if (sideToRemove !== 'front' && sideToRemove !== 'back') {
    return targetLayerId ? layers.filter((l) => l && l.id !== targetLayerId) : [];
  }
  const oppositeSide = sideToRemove === 'front' ? 'back' : 'front';
  const out = [];
  for (const layer of layers) {
    if (!layer) continue;
    if (targetLayerId && layer.id !== targetLayerId) {
      out.push(layer);
      continue;
    }
    const curSide = layer.side || 'both';
    if (curSide === sideToRemove) continue;
    if (curSide === 'both') {
      out.push({ ...layer, side: oppositeSide });
    } else {
      out.push(layer);
    }
  }
  return out;
}
