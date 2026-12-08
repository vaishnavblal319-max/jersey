import { escapeXml, normalizeHexColor, sanitizeShadeSpec } from '../validation.js';

export const FONT_CATALOG = [
  { id: 'modern-block', name: 'Modern Block (Barlow)' },
  { id: 'classic-condensed', name: 'Classic Pro (Oswald)' },
  { id: 'angular-pro', name: 'Sharp Sport (Teko)' },
  { id: 'editorial-serif', name: 'Heritage Serif' },
  { id: 'geometric-sans', name: 'Clean Geometric' },
  { id: 'vintage-slab', name: 'Matchday Slab' },
];

export const SHADE_MODE_OPTIONS = [
  { id: 'solid', name: 'Solid' },
  { id: 'linear-v', name: 'Top -> Bottom' },
  { id: 'linear-h', name: 'Left -> Right' },
  { id: 'diagonal', name: 'Diagonal' },
  { id: 'radial', name: 'Radial' },
];

export function shadeSwatchCss(shade, fallbackColor = '#ffffff') {
  const s = sanitizeShadeSpec(shade, fallbackColor);
  if (s.mode === 'solid') return s.color1;
  const stops = s.color3 ? `${s.color1}, ${s.color2}, ${s.color3}` : `${s.color1}, ${s.color2}`;
  if (s.mode === 'radial') {
    return `radial-gradient(circle at 50% 42%, ${stops})`;
  }
  const dir = s.mode === 'linear-h' ? '90deg' : s.mode === 'diagonal' ? '135deg' : '180deg';
  return `linear-gradient(${dir}, ${stops})`;
}

export function shadeLabelSummary(shade, fallbackColor = '#ffffff') {
  const s = sanitizeShadeSpec(shade, fallbackColor);
  if (s.mode === 'solid') return s.color1.toUpperCase();
  const stops = [s.color1, s.color2, s.color3].filter(Boolean).map((c) => c.toUpperCase());
  return stops.join(' -> ');
}

export function renderFontOptionsHtml(selectedFont = 'modern-block') {
  return FONT_CATALOG.map(
    (f) =>
      `<option value="${f.id}" ${selectedFont === f.id ? 'selected' : ''}>${escapeXml(f.name)}</option>`
  ).join('');
}

export function renderShadeControlHtml({
  segKey,
  label,
  shade,
  fallbackColor = '#ffffff',
  scope = 'ws',
  hintText = '',
  extraHtml = '',
}) {
  const s = sanitizeShadeSpec(shade, fallbackColor);
  const isGradient = s.mode !== 'solid';
  const swatchBg = shadeSwatchCss(s, fallbackColor);
  const summary = hintText || shadeLabelSummary(s, fallbackColor);

  return `
    <div class="shade-control ${isGradient ? 'is-gradient' : ''}">
      <div class="shade-head">
        <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
          <span class="shade-swatch" data-shade-preview="${escapeXml(scope)}:${escapeXml(segKey)}" style="background:${swatchBg};"></span>
          <div class="color-meta" style="min-width:0;">
            <span class="color-label">${escapeXml(label)}</span>
            <span class="color-hex" data-shade-hex="${escapeXml(scope)}:${escapeXml(segKey)}">${escapeXml(summary)}</span>
          </div>
        </div>
        <div class="shade-head-actions">
          ${extraHtml}
          <select class="select shade-mode-select" data-shade-mode="${escapeXml(segKey)}" data-shade-scope="${escapeXml(scope)}" aria-label="${escapeXml(label)} shade mode">
            ${SHADE_MODE_OPTIONS.map(
              (m) => `<option value="${m.id}" ${s.mode === m.id ? 'selected' : ''}>${escapeXml(m.name)}</option>`
            ).join('')}
          </select>
          <input type="color" class="color-input" data-shade-stop="color1" data-shade-seg="${escapeXml(segKey)}" data-shade-scope="${escapeXml(scope)}" value="${s.color1}" title="Shade 1 (Main color)" />
        </div>
      </div>
      ${
        isGradient
          ? `
        <div class="shade-stops">
          <label class="shade-stop-pill">
            <span>Shade 2</span>
            <input type="color" class="color-input color-input-sm" data-shade-stop="color2" data-shade-seg="${escapeXml(segKey)}" data-shade-scope="${escapeXml(scope)}" value="${s.color2}" title="Shade 2" />
          </label>
          ${
            s.color3
              ? `
            <label class="shade-stop-pill">
              <span>Shade 3</span>
              <input type="color" class="color-input color-input-sm" data-shade-stop="color3" data-shade-seg="${escapeXml(segKey)}" data-shade-scope="${escapeXml(scope)}" value="${s.color3}" title="Shade 3" />
              <button type="button" class="icon-mini" data-shade-clear3="${escapeXml(segKey)}" data-shade-scope="${escapeXml(scope)}" title="Remove 3rd shade">&times;</button>
            </label>`
              : `<button type="button" class="btn btn-sm btn-ghost" data-shade-add3="${escapeXml(segKey)}" data-shade-scope="${escapeXml(scope)}">+ 3rd Shade</button>`
          }
        </div>`
          : ''
      }
    </div>
  `;
}

export function nextShadeValue(prevShade, fallbackColor, action, value) {
  const current = sanitizeShadeSpec(prevShade, fallbackColor);
  if (action === 'mode') {
    const nextMode = SHADE_MODE_OPTIONS.some((m) => m.id === value) ? value : 'solid';
    // When switching to gradient from solid with matching color2, subtly suggest a darker/lighter partner
    let nextC2 = current.color2;
    if (nextMode !== 'solid' && nextC2 === current.color1) {
      nextC2 = current.color1 === '#ffffff' ? '#cbd5e1' : '#ffffff';
    }
    return { ...current, mode: nextMode, color2: nextC2 };
  }
  if (action === 'color1' || action === 'color2' || action === 'color3') {
    return { ...current, [action]: normalizeHexColor(value, current.color1) };
  }
  if (action === 'add3') {
    return { ...current, color3: current.color2 === '#ffffff' ? '#94a3b8' : '#ffffff' };
  }
  if (action === 'clear3') {
    return { ...current, color3: '' };
  }
  return current;
}

export function renderSizeControlHtml({
  prop,
  label,
  value,
  min,
  max,
  step = 1,
  unit = 'px',
  scope = 'ws',
}) {
  const numVal = Number(value) || min;
  return `
    <div class="field">
      <label>${escapeXml(label)} (${escapeXml(unit)})</label>
      <div class="size-stepper-row">
        <button type="button" class="icon-mini" data-size-step="${escapeXml(prop)}" data-step="-${step}" data-min="${min}" data-max="${max}" data-size-scope="${escapeXml(scope)}" aria-label="Decrease ${escapeXml(label)}">&minus;</button>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${numVal}" data-size-range="${escapeXml(prop)}" data-size-scope="${escapeXml(scope)}" aria-label="${escapeXml(label)} slider" />
        <input type="number" class="input size-num-input" min="${min}" max="${max}" step="${step}" value="${numVal}" data-size-input="${escapeXml(prop)}" data-size-scope="${escapeXml(scope)}" aria-label="${escapeXml(label)} exact value" />
        <button type="button" class="icon-mini" data-size-step="${escapeXml(prop)}" data-step="${step}" data-min="${min}" data-max="${max}" data-size-scope="${escapeXml(scope)}" aria-label="Increase ${escapeXml(label)}">+</button>
      </div>
    </div>
  `;
}

export function preserveScrollRender(container, innerSelectors, writeHtmlFn) {
  if (!container) return;
  const winX = typeof window !== 'undefined' ? window.scrollX : 0;
  const winY = typeof window !== 'undefined' ? window.scrollY : 0;
  const prevHeight = container.offsetHeight;
  const saved = (innerSelectors || []).map((sel) => {
    const el = container.querySelector(sel);
    return [sel, el ? el.scrollTop : 0];
  });
  if (prevHeight > 0) container.style.minHeight = `${prevHeight}px`;

  writeHtmlFn();

  for (const [sel, top] of saved) {
    const el = container.querySelector(sel);
    if (el && top > 0) el.scrollTop = top;
  }
  if (typeof window !== 'undefined' && (window.scrollX !== winX || window.scrollY !== winY)) {
    window.scrollTo(winX, winY);
  }
  container.style.minHeight = '';
}
