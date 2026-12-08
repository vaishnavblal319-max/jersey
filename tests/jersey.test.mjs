import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  ALLOWED_COLLARS,
  ALLOWED_NUMBER_FONTS,
  ALLOWED_PATTERNS,
  escapeXml,
  getContrastRatio,
  isSafeImageDataUrl,
  removeLayersFromSide,
  sanitizeKitConfig,
  sanitizeShadeSpec,
  validateDesignPayload,
  validateOrderPayload,
} from '../public/src/validation.js';
import {
  renderDesignCanvasSvg,
  renderFullKitPreviewSvg,
  renderJerseySvg,
} from '../public/src/jerseySvg.js';
import { createInitialConfig, createStore, KIT_PRESETS, WORKSPACE_BLUEPRINTS } from '../public/src/state.js';
import { analyzeIdeaPixels } from '../public/src/ideaMatcher.js';
import { Readable } from 'node:stream';
import { createRequestHandler } from '../server.mjs';

async function invokeHandler(handler, method, url, jsonBody = null) {
  const rawBody = jsonBody !== null ? JSON.stringify(jsonBody) : '';
  const req = Readable.from(rawBody ? [Buffer.from(rawBody, 'utf8')] : []);
  req.method = method;
  req.url = url;
  req.headers = { host: '127.0.0.1:3456' };

  return new Promise((resolve, reject) => {
    const chunks = [];
    let statusCode = 200;
    let headers = {};
    const res = {
      writeHead(code, hdrs = {}) {
        statusCode = code;
        headers = hdrs;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: statusCode,
          headers,
          text: () => text,
          json: () => JSON.parse(text),
        });
      },
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

test('validation: contrast ratio and XML escaping work accurately', () => {
  assert.equal(getContrastRatio('#000000', '#ffffff'), 21);
  assert.equal(getContrastRatio('#111111', '#111111'), 1);
  assert.equal(
    escapeXml('<script>alert("x")</script>'),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
  );
});

test('validation: image data URL check rejects unsafe SVG scripts', () => {
  const safePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  assert.equal(isSafeImageDataUrl(safePng), true);

  const safeSvgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>').toString('base64');
  assert.equal(isSafeImageDataUrl(`data:image/svg+xml;base64,${safeSvgB64}`), true);

  const evilSvgB64 = Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64');
  assert.equal(isSafeImageDataUrl(`data:image/svg+xml;base64,${evilSvgB64}`), false);
});

test('validation: validateOrderPayload validates outfield and goalkeeper squad orders', () => {
  const cfg = createInitialConfig();
  const res = validateOrderPayload({
    customerName: 'Alex Mercer',
    customerEmail: 'alex@fcstudio.org',
    clubName: 'Atelier Athletic',
    deliveryNotes: 'Include matching socks if possible',
    items: [
      {
        role: 'outfield',
        size: 'M',
        sleeveLength: 'short',
        playerName: 'Silva',
        playerNumber: '8',
        quantity: 12,
      },
      {
        role: 'goalkeeper',
        size: 'L',
        sleeveLength: 'long',
        playerName: 'Raya',
        playerNumber: '1',
        quantity: 2,
      },
    ],
    kitConfig: cfg,
  });

  assert.equal(res.valid, true);
  assert.equal(res.sanitized.items.length, 2);
  assert.equal(res.sanitized.items[0].playerName, 'SILVA');
  assert.equal(res.sanitized.items[1].role, 'goalkeeper');

  const bad = validateOrderPayload({
    customerName: 'A',
    customerEmail: 'not-an-email',
    clubName: '',
    items: [],
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 3);
});

test('jerseySvg: renders all patterns, collars, and GK long-sleeve kits safely', () => {
  for (const preset of KIT_PRESETS) {
    const cfg = sanitizeKitConfig(preset.config);
    const front = renderJerseySvg(cfg, { side: 'front', uid: `f-${preset.id}` });
    const back = renderJerseySvg(cfg, { side: 'back', uid: `b-${preset.id}` });
    assert.ok(front.startsWith('<svg'));
    assert.ok(back.startsWith('<svg'));
    assert.ok(front.includes(`f-${preset.id}-torso-clip`));
    assert.ok(back.includes(`b-${preset.id}-name-arc`));
  }

  for (const pattern of ALLOWED_PATTERNS) {
    for (const collar of ALLOWED_COLLARS) {
      const cfg = sanitizeKitConfig({
        role: 'goalkeeper',
        pattern,
        collar,
        sleeveLength: 'long',
        features: { gkElbowPadding: true, raglanSleeves: true },
        writings: {
          playerName: 'TEST<XSS>',
          playerNumber: '1',
          clubName: 'CLUB & CO',
          sponsorText: 'SPONSOR "PRO"',
        },
      });
      const svg = renderJerseySvg(cfg, { side: 'front', uid: `${pattern}-${collar}` });
      assert.ok(svg.includes('</svg>'));
      assert.ok(!svg.includes('<XSS>'));
      const backSvg = renderJerseySvg(cfg, { side: 'back', uid: `bk-${pattern}-${collar}` });
      assert.ok(backSvg.includes('TEST&lt;XSS&gt;'));
    }
  }
});

test('designWorkspace: validates custom structure layers, new geometries, and undo/redo', () => {
  const invalid = validateDesignPayload({ name: 'A', layers: [] });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 2);

  const valid = validateDesignPayload({
    name: 'Sunday Diagonal Gold',
    author: 'Coach Sam',
    baseColor: '#123D2E',
    specs: {
      role: 'goalkeeper',
      collar: 'mandarin',
      sleeveLength: 'long',
      fabricWeave: 'ribbed',
      collarCuffColor: '#d4af37',
      sleeveCuffColor: '#ff3366',
      contrastSleeves: true,
      sleeveColor: '#091f17',
      hemPiping: true,
      gkElbowPadding: true,
    },
    layers: [
      { id: 'l1', name: 'Sash', type: 'sash', target: 'torso', side: 'front', color: '#e2b95b', width: 52, angle: -34 },
      { id: 'l2', name: 'Brush', type: 'freehand', target: 'both', color: '#ffffff', width: 10, points: [{ x: 150, y: 150 }, { x: 240, y: 220 }] },
      { id: 'l3', name: 'Burst', type: 'radial-burst', target: 'torso', side: 'both', color: '#e2b95b', repeat: 4 },
      { id: 'l4', name: 'Fade', type: 'gradient-band', target: 'torso', color: '#000000', height: 150 },
      { id: 'l5', name: 'Arc', type: 'piping-arc', target: 'torso', color: '#ffffff', width: 6 },
      { id: 'l6', name: 'Dots', type: 'halftone-dots', target: 'torso', color: '#e2b95b', gap: 22 },
      { id: 'l7', name: 'Watermark', type: 'crest-watermark', target: 'torso', color: '#ffffff', style: 'outline', strokeWidth: 2 },
    ],
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized.baseColor, '#123d2e');
  assert.equal(valid.sanitized.layers.length, 7);
  assert.equal(valid.sanitized.specs.fabricWeave, 'ribbed');
  assert.equal(valid.sanitized.specs.sleeveCuffColor, '#ff3366');

  const canvasSvg = renderDesignCanvasSvg({
    baseColor: valid.sanitized.baseColor,
    sleeveLength: 'long',
    layers: valid.sanitized.layers,
    selectedLayerId: 'l1',
    specs: valid.sanitized.specs,
  });
  assert.ok(canvasSvg.startsWith('<svg'));
  assert.ok(canvasSvg.includes('data-layer-id="l1"'));
  assert.ok(canvasSvg.includes('data-layer-id="l3"'));
  assert.ok(canvasSvg.includes('data-layer-id="l7"'));
  assert.ok(canvasSvg.includes('#ff3366'));
  assert.ok(canvasSvg.includes('M 150 150 L 240 220'));

  const kitCfg = sanitizeKitConfig({
    pattern: 'custom-structure',
    fabricWeave: 'ribbed',
    customDesignName: valid.sanitized.name,
    customDesignLayers: valid.sanitized.layers,
    colors: {
      primary: '#123d2e',
      collarCuff: '#d4af37',
      sleeveCuff: '#ff3366',
    },
    features: { hemPiping: true, contrastSleeves: true },
    writings: {
      playerName: 'USER PLAYER',
      playerNumber: '9',
      sponsorText: 'USER BRAND',
      sponsorX: 215,
      sponsorY: 270,
      showSleevePatch: true,
      customSponsorImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      customSleeveImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
    },
    crest: {
      x: 278,
      y: 162,
      customCrestImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
    },
  });
  const shirtSvg = renderJerseySvg(kitCfg, { side: 'front', uid: 'custom-test' });
  assert.ok(shirtSvg.includes('data-layer-id="l1"'));
  assert.ok(shirtSvg.includes('#ff3366'));
  assert.ok(shirtSvg.includes('translate(278, 162)'));
  assert.ok(shirtSvg.includes('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'));
  const backOnlyHidden = renderJerseySvg(kitCfg, { side: 'back', uid: 'custom-back' });
  assert.ok(!backOnlyHidden.includes('data-layer-id="l1"'));
  assert.ok(backOnlyHidden.includes('data-layer-id="l3"'));
  assert.ok(backOnlyHidden.includes('USER PLAYER'));

  const fullKitSvg = renderFullKitPreviewSvg(kitCfg);
  assert.ok(fullKitSvg.includes('Full Matchday Kit Preview'));

  // Verify clean neutral starting colors & Undo / Redo stack in store
  const store = createStore();
  assert.equal(store.getState().workspace, 'design-workspace');
  assert.equal(store.getState().designStudio.baseColor, '#ffffff');
  assert.equal(store.getDesignHistoryState().canUndo, false);

  const initialCount = store.getState().designStudio.layers.length;
  store.updateDesignStudio((ds) => ({
    ...ds,
    baseColor: '#111111',
    layers: [
      ...ds.layers,
      { id: 'added-1', name: 'Added Arc', type: 'piping-arc', target: 'torso', color: '#ffffff' },
    ],
  }));
  assert.equal(store.getState().designStudio.layers.length, initialCount + 1);
  assert.equal(store.getState().kitConfig.colors.primary, '#111111');
  assert.equal(store.getDesignHistoryState().canUndo, true);

  assert.equal(store.undoDesign(), true);
  assert.equal(store.getState().designStudio.layers.length, initialCount);
  assert.notEqual(store.getState().kitConfig.colors.primary, '#111111');
  assert.equal(store.getDesignHistoryState().canRedo, true);

  assert.equal(store.redoDesign(), true);
  assert.equal(store.getState().designStudio.layers.length, initialCount + 1);
  assert.equal(store.getState().kitConfig.colors.primary, '#111111');
});

test('multi-shade segments, 6 fonts, and adjustable writing positions render cleanly', () => {
  const shade = sanitizeShadeSpec({
    mode: 'linear-v',
    color1: '#0A2540',
    color2: '#1D4ED8',
    color3: '#38BDF8',
  });
  assert.equal(shade.mode, 'linear-v');
  assert.equal(shade.color1, '#0a2540');
  assert.equal(shade.color3, '#38bdf8');

  assert.equal(ALLOWED_NUMBER_FONTS.length, 6);

  const cfg = sanitizeKitConfig({
    pattern: 'custom-structure',
    colors: {
      primary: '#0a2540',
      sleeveCuff: '#f59e0b',
      collarCuff: '#e2b95b',
      accent: '#38bdf8',
      text: '#ffffff',
    },
    shades: {
      primary: { mode: 'linear-v', color1: '#0a2540', color2: '#1e3a8a', color3: '#0284c7' },
      sleeveCuff: { mode: 'radial', color1: '#f59e0b', color2: '#b45309' },
      collarCuff: { mode: 'linear-h', color1: '#e2b95b', color2: '#fef08a' },
      accent: { mode: 'diagonal', color1: '#38bdf8', color2: '#0f172a' },
      text: { mode: 'linear-v', color1: '#ffffff', color2: '#cbd5e1' },
    },
    customDesignLayers: [
      {
        id: 'grad-sash',
        name: 'Shaded Sash',
        type: 'sash',
        target: 'torso',
        side: 'both',
        color: '#f59e0b',
        shadeMode: 'diagonal',
        color2: '#ef4444',
        color3: '#7c2d12',
      },
    ],
    writings: {
      playerName: 'Midfield',
      playerNumber: '17',
      numberFont: 'vintage-slab',
      nameFont: 'editorial-serif',
      sponsorFont: 'geometric-sans',
      uppercaseNames: false,
      backNameX: 224,
      backNameY: 148,
      backNameSize: 28,
      nameCurve: -18,
      letterSpacing: 4.5,
      backNumberX: 254,
      backNumberY: 324,
      backNumberSize: 162,
      showNumberOutline: true,
      numberOutlineWidth: 8,
      textShadow: true,
      showFrontNumber: true,
      frontNumberX: 196,
      frontNumberY: 174,
      frontNumberSize: 34,
    },
  });

  const frontSvg = renderJerseySvg(cfg, { side: 'front', uid: 'ms-f' });
  const backSvg = renderJerseySvg(cfg, { side: 'back', uid: 'ms-b' });

  assert.ok(frontSvg.includes('<linearGradient id="ms-f-seg-primary"'));
  assert.ok(frontSvg.includes('<radialGradient id="ms-f-seg-sleeveCuff"'));
  assert.ok(frontSvg.includes('<linearGradient id="ms-f-seg-collarCuff"'));
  assert.ok(frontSvg.includes('<linearGradient id="ms-f-seg-accent"'));
  assert.ok(frontSvg.includes('<linearGradient id="ms-f-lsh-0"'));
  assert.ok(frontSvg.includes('fill="url(#ms-f-seg-primary)"'));
  assert.ok(frontSvg.includes('fill="url(#ms-f-seg-sleeveCuff)"'));
  assert.ok(frontSvg.includes('data-drag-item="front-number"'));
  assert.ok(frontSvg.includes('x="196" y="174"'));

  assert.ok(backSvg.includes('<linearGradient id="ms-b-seg-text"'));
  assert.ok(backSvg.includes('id="ms-b-text-shadow"'));
  assert.ok(backSvg.includes('data-drag-item="back-number"'));
  assert.ok(backSvg.includes('data-drag-item="back-name"'));
  assert.ok(backSvg.includes('x="254" y="324"'));
  assert.ok(backSvg.includes('font-size="162"'));
  assert.ok(backSvg.includes('stroke-width="8"'));
  assert.ok(backSvg.includes('Midfield'));
  assert.ok(backSvg.includes("Fraunces"));
  assert.ok(backSvg.includes("Rockwell"));

  const canvasBack = renderDesignCanvasSvg({
    baseColor: '#0a2540',
    layers: cfg.customDesignLayers,
    showWritingsPreview: true,
    specs: { shades: cfg.shades, sleeveCuffColor: '#f59e0b', collarCuffColor: '#e2b95b', accentColor: '#38bdf8' },
    kitConfig: cfg,
    side: 'back',
    uid: 'ms-ws-b',
  });
  assert.ok(canvasBack.includes('data-drag-item="back-number"'));
  assert.ok(canvasBack.includes('data-resize-item="back-number"'));
  assert.ok(canvasBack.includes('url(#ms-ws-b-seg-text)'));
  assert.ok(!backSvg.includes('data-resize-item'));
});

test('multi-sport: sleeveless tank, scoop collar, wide number size range, and court layers render', () => {
  const smallNumCfg = sanitizeKitConfig({
    sport: 'basketball',
    pattern: 'custom-structure',
    collar: 'scoop',
    sleeveLength: 'sleeveless',
    colors: {
      primary: '#0f2140',
      sleeveCuff: '#f59e0b',
      collarCuff: '#f59e0b',
      accent: '#ffffff',
      text: '#ffffff',
    },
    writings: {
      playerName: 'CURRY',
      playerNumber: '30',
      backNumberSize: 42,
      frontNumberSize: 54,
      showFrontNumber: true,
      sponsorSize: 34,
    },
    customDesignLayers: [
      { id: 'bb-side', name: 'Flank Stripes', type: 'side-trim', target: 'torso', color: '#f59e0b', width: 14 },
      { id: 'bb-zig', name: 'Zigzag', type: 'zigzag', target: 'torso', color: '#ffffff', width: 20, height: 60 },
    ],
  });
  assert.equal(smallNumCfg.sport, 'basketball');
  assert.equal(smallNumCfg.sleeveLength, 'sleeveless');
  assert.equal(smallNumCfg.collar, 'scoop');
  assert.equal(smallNumCfg.writings.backNumberSize, 42);
  assert.equal(smallNumCfg.writings.sponsorSize, 34);

  const frontTank = renderJerseySvg(smallNumCfg, { side: 'front', uid: 'bb-f' });
  const backTank = renderJerseySvg(smallNumCfg, { side: 'back', uid: 'bb-b' });
  assert.ok(frontTank.includes('M 142 57 C 149 98 139 148 117 188'));
  assert.ok(!frontTank.includes('M 124 68 C 94 84 64 122 44 166'));
  assert.ok(frontTank.includes('data-layer-id="bb-side"'));
  assert.ok(frontTank.includes('data-layer-id="bb-zig"'));
  assert.ok(frontTank.includes('font-size="54"'));
  assert.ok(frontTank.includes('font-size="34"'));
  assert.ok(backTank.includes('font-size="42"'));

  const jumboNumCfg = sanitizeKitConfig({
    ...smallNumCfg,
    writings: { ...smallNumCfg.writings, backNumberSize: 228 },
  });
  const jumboBack = renderDesignCanvasSvg({
    baseColor: '#0f2140',
    sleeveLength: 'sleeveless',
    layers: jumboNumCfg.customDesignLayers,
    showWritingsPreview: true,
    specs: { collar: 'scoop', sleeveCuffColor: '#f59e0b', collarCuffColor: '#f59e0b' },
    kitConfig: jumboNumCfg,
    side: 'back',
    uid: 'bb-jumbo',
  });
  assert.ok(jumboBack.includes('font-size="228"'));
  assert.ok(jumboBack.includes('M 142 57 C 149 98 139 148 117 188'));
  assert.ok(jumboBack.includes('data-resize-item="back-number"'));
});

test('new layers and idea photo matcher generate tailored jerseys', () => {
  const layersRes = validateDesignPayload({
    name: 'All New Primitives',
    baseColor: '#1e3a8a',
    layers: [
      { id: 'n1', type: 'half-split', target: 'torso', color: '#ffffff' },
      { id: 'n2', type: 'cross', target: 'torso', color: '#dc2626' },
      { id: 'n3', type: 'shoulder-yoke', target: 'torso', color: '#f59e0b' },
      { id: 'n4', type: 'waves', target: 'torso', color: '#38bdf8', repeat: 4 },
      { id: 'n5', type: 'checker', target: 'torso', color: '#ffffff', width: 40 },
      { id: 'n6', type: 'camo-shards', target: 'torso', color: '#10b981' },
    ],
  });
  assert.equal(layersRes.valid, true);
  assert.equal(layersRes.sanitized.layers.length, 6);
  const renderedAll = renderDesignCanvasSvg({
    baseColor: layersRes.sanitized.baseColor,
    layers: layersRes.sanitized.layers,
  });
  for (const id of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']) {
    assert.ok(renderedAll.includes(`data-layer-id="${id}"`), `Expected ${id} in rendered SVG`);
  }
  assert.ok(WORKSPACE_BLUEPRINTS.length >= 10);

  // Build synthetic sleeveless vertical-striped navy/gold jersey pixel image (60x72)
  const w = 60;
  const h = 72;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inTorso = x >= 15 && x < 45 && y >= 8 && y < 65;
      if (!inTorso) {
        // Transparent/white studio background around tank shoulders -> sleeveless detection
        px[i] = 255;
        px[i + 1] = 255;
        px[i + 2] = 255;
        px[i + 3] = 255;
      } else {
        const isStripe = Math.floor((x - 15) / 5) % 2 === 1;
        px[i] = isStripe ? 245 : 15;
        px[i + 1] = isStripe ? 158 : 33;
        px[i + 2] = isStripe ? 11 : 64;
        px[i + 3] = 255;
      }
    }
  }
  const analyzed = analyzeIdeaPixels({ pixels: px, width: w, height: h });
  assert.equal(analyzed.detectedSleeveless, true);
  assert.equal(analyzed.detectedSport, 'basketball');
  assert.equal(analyzed.detectedMotif, 'Vertical Stripes');
  assert.equal(analyzed.matches.length, 4);
  assert.equal(analyzed.matches[0].specs.sleeveLength, 'sleeveless');
  assert.ok(analyzed.matches[1].specs.shades.primary.mode !== 'solid');

  // Build top-to-bottom ombre gradient pixel image (should produce gradient primary match)
  const gradPx = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inTorso = x >= 6 && x < 54 && y >= 6 && y < 66;
      if (!inTorso) {
        gradPx[i] = 255;
        gradPx[i + 1] = 255;
        gradPx[i + 2] = 255;
        gradPx[i + 3] = 255;
      } else {
        const t = y / h;
        gradPx[i] = Math.round(18 + 180 * t);
        gradPx[i + 1] = Math.round(61 - 30 * t);
        gradPx[i + 2] = Math.round(46 + 160 * t);
        gradPx[i + 3] = 255;
      }
    }
  }
  const gradResult = analyzeIdeaPixels({ pixels: gradPx, width: w, height: h });
  assert.equal(gradResult.matches.length, 4);
  assert.equal(gradResult.detectedMotif, 'Ombre Fade');
  assert.equal(gradResult.matches[0].specs.shades.primary.mode, 'linear-v');
});

test('templates catalog expansion and front/back selective layer deletion', () => {
  assert.ok(KIT_PRESETS.length >= 12);
  assert.ok(WORKSPACE_BLUEPRINTS.length >= 15);
  for (const preset of KIT_PRESETS) {
    const cfg = sanitizeKitConfig(preset.config);
    const f = renderJerseySvg(cfg, { side: 'front', uid: `tpl-f-${preset.id}` });
    const b = renderJerseySvg(cfg, { side: 'back', uid: `tpl-b-${preset.id}` });
    assert.ok(f.startsWith('<svg') && f.includes('</svg>'));
    assert.ok(b.startsWith('<svg') && b.includes('</svg>'));
  }

  const layers = [
    { id: 'both-1', side: 'both', type: 'stripe-v', target: 'torso', color: '#ff0000' },
    { id: 'front-1', side: 'front', type: 'sash', target: 'torso', color: '#00ff00' },
    { id: 'back-1', side: 'back', type: 'chevron', target: 'torso', color: '#0000ff' },
  ];

  // Delete Front only globally -> keeps back-1 intact and switches both-1 to back only
  const afterDelFront = removeLayersFromSide(layers, 'front');
  assert.deepEqual(
    afterDelFront.map((l) => [l.id, l.side]),
    [
      ['both-1', 'back'],
      ['back-1', 'back'],
    ]
  );

  // Render check: front SVG must exclude both-1 while back SVG renders it
  const fSvg = renderDesignCanvasSvg({ baseColor: '#ffffff', layers: afterDelFront, side: 'front', uid: 'df-f' });
  const bSvg = renderDesignCanvasSvg({ baseColor: '#ffffff', layers: afterDelFront, side: 'back', uid: 'df-b' });
  assert.ok(!fSvg.includes('data-layer-id="both-1"'));
  assert.ok(bSvg.includes('data-layer-id="both-1"'));
  assert.ok(bSvg.includes('data-layer-id="back-1"'));

  // Delete Back only on a single target layer -> keeps front-1 and turns both-1 into front only
  const afterSingleBack = removeLayersFromSide(layers, 'back', 'both-1');
  assert.deepEqual(
    afterSingleBack.map((l) => [l.id, l.side]),
    [
      ['both-1', 'front'],
      ['front-1', 'front'],
      ['back-1', 'back'],
    ]
  );
});

test('server: serves static assets, blocks traversal, and persists orders + designs', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jersey-test-'));
  const handler = createRequestHandler({ dataDir: tempDir });

  try {
    const healthRes = await invokeHandler(handler, 'GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json().ok, true);

    const htmlRes = await invokeHandler(handler, 'GET', '/');
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.headers['Cache-Control']?.includes('no-cache'));
    assert.ok(htmlRes.text().includes('Atelier Kit House'));

    const travRes = await invokeHandler(handler, 'GET', '/..%2Fserver.mjs');
    assert.ok(travRes.status === 403 || travRes.status === 404);

    const badOrderRes = await invokeHandler(handler, 'POST', '/api/orders', { customerName: 'X' });
    assert.equal(badOrderRes.status, 400);

    const createRes = await invokeHandler(handler, 'POST', '/api/orders', {
      customerName: 'Elena Costa',
      customerEmail: 'elena@club.org',
      clubName: 'Costa United',
      deliveryNotes: 'Need 2 GK long sleeve',
      items: [
        {
          role: 'goalkeeper',
          size: 'XL',
          sleeveLength: 'long',
          playerName: 'OBLAK',
          playerNumber: '13',
          quantity: 2,
        },
        {
          role: 'outfield',
          size: 'L',
          sleeveLength: 'sleeveless',
          playerName: 'JAMES',
          playerNumber: '23',
          quantity: 10,
        },
      ],
      kitConfig: KIT_PRESETS[3].config,
    });
    assert.equal(createRes.status, 201);
    const createdJson = createRes.json();
    assert.ok(createdJson.order.id.startsWith('KIT-'));
    assert.equal(createdJson.order.totalUnits, 12);

    const listRes = await invokeHandler(handler, 'GET', '/api/orders');
    assert.equal(listRes.status, 200);
    const listJson = listRes.json();
    assert.equal(listJson.orders.length, 1);
    assert.equal(listJson.orders[0].clubName, 'Costa United');

    const getOneRes = await invokeHandler(handler, 'GET', `/api/orders/${createdJson.order.id}`);
    assert.equal(getOneRes.status, 200);
    assert.equal(getOneRes.json().order.id, createdJson.order.id);

    // Custom Design Structure API
    const badDsn = await invokeHandler(handler, 'POST', '/api/designs', { name: 'X', layers: [] });
    assert.equal(badDsn.status, 400);

    const createDsn = await invokeHandler(handler, 'POST', '/api/designs', {
      name: 'Club Heritage Hoop',
      author: 'Designer',
      baseColor: '#123d2e',
      layers: [{ id: 'd1', name: 'Chest Hoop', type: 'stripe-h', target: 'both', color: '#e2b95b', width: 40 }],
    });
    assert.equal(createDsn.status, 201);
    const dsnJson = createDsn.json();
    assert.ok(dsnJson.design.id.startsWith('DSN-'));

    const listDsn = await invokeHandler(handler, 'GET', '/api/designs');
    assert.equal(listDsn.status, 200);
    assert.equal(listDsn.json().designs.length, 1);

    const delDsn = await invokeHandler(handler, 'DELETE', `/api/designs/${dsnJson.design.id}`);
    assert.equal(delDsn.status, 200);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
