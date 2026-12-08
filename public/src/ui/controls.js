import { escapeXml, getContrastRatio, normalizeHexColor, sanitizeShadesMap } from '../validation.js';
import { COLLAR_CATALOG, KIT_PRESETS, PATTERN_CATALOG, PRO_PALETTES, SPORT_CATALOG } from '../state.js';
import { renderCrestSvg } from '../jerseySvg.js';
import { readImageFileAsDataUrl } from '../exportUtils.js';
import {
  nextShadeValue,
  preserveScrollRender,
  renderFontOptionsHtml,
  renderShadeControlHtml,
  renderSizeControlHtml,
  shadeLabelSummary,
  shadeSwatchCss,
} from './shadeControls.js';

function renderPatternThumbSvg(patternId, colors) {
  const p = colors.primary;
  const s = colors.secondary;
  const a = colors.accent;
  let inner = '';
  switch (patternId) {
    case 'stripes':
      inner = `<rect x="8" y="0" width="8" height="48" fill="${s}"/><rect x="20" y="0" width="8" height="48" fill="${s}"/><rect x="32" y="0" width="8" height="48" fill="${s}"/>`;
      break;
    case 'pinstripes':
      inner = `<rect x="8" y="0" width="2" height="48" fill="${s}"/><rect x="16" y="0" width="2" height="48" fill="${s}"/><rect x="24" y="0" width="2" height="48" fill="${s}"/><rect x="32" y="0" width="2" height="48" fill="${s}"/><rect x="40" y="0" width="2" height="48" fill="${s}"/>`;
      break;
    case 'hoops':
      inner = `<rect x="0" y="8" width="48" height="9" fill="${s}"/><rect x="0" y="26" width="48" height="9" fill="${s}"/>`;
      break;
    case 'sash':
      inner = `<polygon points="0,8 10,0 48,40 38,48" fill="${s}"/><line x1="0" y1="8" x2="38" y2="48" stroke="${a}" stroke-width="1.5"/>`;
      break;
    case 'half-split':
      inner = `<rect x="24" y="0" width="24" height="48" fill="${s}"/>`;
      break;
    case 'center-band':
      inner = `<rect x="16" y="0" width="16" height="48" fill="${s}"/><rect x="13" y="0" width="2" height="48" fill="${a}"/><rect x="33" y="0" width="2" height="48" fill="${a}"/>`;
      break;
    case 'chevron':
      inner = `<polygon points="0,12 24,28 48,12 48,22 24,38 0,22" fill="${s}"/>`;
      break;
    case 'gradient-fade':
      inner = `<defs><linearGradient id="pt-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${p}"/><stop offset="100%" stop-color="${s}"/></linearGradient></defs><rect width="48" height="48" fill="url(#pt-grad)"/>`;
      break;
    case 'geometric-jacquard':
      inner = `<path d="M24 4 L44 24 L24 44 L4 24 Z" fill="none" stroke="${s}" stroke-width="2" stroke-opacity="0.7"/><path d="M24 14 L34 24 L24 34 L14 24 Z" fill="${s}" fill-opacity="0.35"/>`;
      break;
    case 'shoulder-panels':
      inner = `<rect x="0" y="0" width="48" height="17" fill="${s}"/><line x1="0" y1="17" x2="48" y2="17" stroke="${a}" stroke-width="2"/>`;
      break;
    case 'gk-shatter':
      inner = `<polygon points="0,8 28,20 4,38" fill="${s}" fill-opacity="0.55"/><polygon points="48,10 22,28 44,46" fill="${a}" fill-opacity="0.45"/>`;
      break;
    case 'solid':
    default:
      inner = '';
      break;
  }

  return `<svg class="pattern-thumb" viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="6" fill="${p}"/>
    <g>${inner}</g>
    <rect x="0.5" y="0.5" width="47" height="47" rx="6" fill="none" stroke="rgba(0,0,0,0.12)"/>
  </svg>`;
}

function renderRoleTab(cfg) {
  return `
    <div class="panel-section">
      <h3 class="section-title">Sport &amp; Jersey Category</h3>
      <div class="option-grid-2">
        ${SPORT_CATALOG.map(
          (sp) => `
          <button type="button" class="choice-card ${(cfg.sport || 'football') === sp.id ? 'active' : ''}" data-action="set-sport" data-value="${sp.id}">
            <span class="choice-title">${escapeXml(sp.name)}</span>
            <span class="choice-desc">${escapeXml(sp.desc)}</span>
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="panel-section">
      <h3 class="human-prompt">Who are we making this kit for?</h3>
      <p class="human-helper">Choose outfield/player cut across sports, or goalkeeper for long sleeves and forearm padding.</p>
      <div class="option-grid-2">
        <button type="button" class="choice-card ${cfg.role === 'outfield' ? 'active' : ''}" data-action="set-role" data-value="outfield">
          <span class="choice-title">Player / Outfield</span>
          <span class="choice-desc">Classic athletic fit</span>
        </button>
        <button type="button" class="choice-card ${cfg.role === 'goalkeeper' ? 'active' : ''}" data-action="set-role" data-value="goalkeeper">
          <span class="choice-title">Goalkeeper</span>
          <span class="choice-desc">Long sleeves &amp; elbow pads</span>
        </button>
      </div>
    </div>

    <div class="panel-section">
      <h3 class="section-title">Sleeves &amp; Fit</h3>
      <div class="option-grid-3">
        <button type="button" class="choice-card ${cfg.sleeveLength === 'sleeveless' ? 'active' : ''}" data-action="set-sleeve" data-value="sleeveless">
          <span class="choice-title">Sleeveless</span>
          <span class="choice-desc">Basketball / Court</span>
        </button>
        <button type="button" class="choice-card ${cfg.sleeveLength === 'short' ? 'active' : ''}" data-action="set-sleeve" data-value="short">
          <span class="choice-title">Short</span>
          <span class="choice-desc">Half sleeve</span>
        </button>
        <button type="button" class="choice-card ${cfg.sleeveLength === 'long' ? 'active' : ''}" data-action="set-sleeve" data-value="long">
          <span class="choice-title">Long</span>
          <span class="choice-desc">Full arm</span>
        </button>
      </div>
      <div class="toggle-list">
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Goalkeeper Elbow Padding</span>
            <span class="toggle-sub">Protective quilted zones on long sleeves</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="features.gkElbowPadding" ${cfg.features.gkElbowPadding ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Show Wooden Tailor Hanger</span>
            <span class="toggle-sub">Display shirt hanging in the fitting room</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="features.showTailorHanger" ${cfg.features.showTailorHanger ? 'checked' : ''} />
        </label>
      </div>
    </div>
  `;
}

function renderDesignTab(cfg, savedDesigns) {
  return `
    <div class="panel-section">
      <div class="custom-ws-banner">
        <div>
          <strong style="font-size:0.84rem; display:block;">Want your own custom stripe or pattern?</strong>
          <span style="font-size:0.76rem; color:var(--ink-secondary);">Build layers or draw freely in the separate Design Workspace.</span>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="open-design-ws">Open Workspace</button>
      </div>
    </div>

    ${
      cfg.pattern === 'custom-structure' || savedDesigns.length > 0
        ? `
      <div class="panel-section">
        <h3 class="section-title">Your Custom Workspace Designs</h3>
        <div class="option-grid-2">
          ${
            cfg.pattern === 'custom-structure'
              ? `<button type="button" class="choice-card active" data-action="open-design-ws">
                  <span class="choice-title">${escapeXml(cfg.customDesignName || 'Active Custom Design')}</span>
                  <span class="choice-desc">${cfg.customDesignLayers.length} custom layer(s) • Edit in Workspace</span>
                </button>`
              : ''
          }
          ${savedDesigns
            .slice(0, 4)
            .map(
              (d) => `
            <button type="button" class="choice-card" data-action="apply-saved-design" data-value="${escapeXml(d.id)}">
              <span class="choice-title">${escapeXml(d.name)}</span>
              <span class="choice-desc">${d.layers.length} layers &bull; by ${escapeXml(d.author)}</span>
            </button>`
            )
            .join('')}
        </div>
      </div>`
        : ''
    }

    <div class="panel-section">
      <div class="section-header">
        <h3 class="human-prompt">Ready-Made Club Templates (${KIT_PRESETS.length})</h3>
      </div>
      <div class="option-grid-2">
        ${KIT_PRESETS.map(
          (p) => `
          <button type="button" class="choice-card" data-action="apply-preset-card" data-value="${escapeXml(p.id)}">
            <div class="preset-dots" style="margin-bottom:3px;">
              <span class="preset-dot" style="background:${p.config.colors.primary}"></span>
              <span class="preset-dot" style="background:${p.config.colors.secondary}"></span>
              <span class="preset-dot" style="background:${p.config.colors.accent}"></span>
            </div>
            <span class="choice-title">${escapeXml(p.name)}</span>
            <span class="choice-desc">${escapeXml(p.subtitle)}</span>
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="panel-section">
      <h3 class="section-title">Classic Pattern Overlays</h3>
      <div class="pattern-grid">
        ${PATTERN_CATALOG.map(
          (pat) => `
          <button type="button" class="pattern-card ${cfg.pattern === pat.id ? 'active' : ''}" data-action="set-pattern" data-value="${pat.id}" title="${escapeXml(pat.desc)}">
            ${renderPatternThumbSvg(pat.id, cfg.colors)}
            <span class="pattern-name">${escapeXml(pat.name)}</span>
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="panel-section">
      <h3 class="section-title">Collar Style</h3>
      <div class="option-grid-2">
        ${COLLAR_CATALOG.map(
          (col) => `
          <button type="button" class="choice-card ${cfg.collar === col.id ? 'active' : ''}" data-action="set-collar" data-value="${col.id}">
            <span class="choice-title">${escapeXml(col.name)}</span>
            <span class="choice-desc">${escapeXml(col.desc)}</span>
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="panel-section">
      <h3 class="section-title">Tailoring Details</h3>
      <div class="toggle-list">
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Contrast Raglan Shoulders</span>
            <span class="toggle-sub">Sleeves &amp; shoulder yoke in secondary color</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="features.raglanSleeves" ${cfg.features.raglanSleeves ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">3-Stripe Shoulder Trim</span>
            <span class="toggle-sub">Traditional athletic sleeve stripes</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="features.shoulderStripes" ${cfg.features.shoulderStripes ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Breathable Side Panels</span>
            <span class="toggle-sub">Perforated mesh under the arms</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="features.sideMeshPanels" ${cfg.features.sideMeshPanels ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Contrast Sleeve Cuffs</span>
            <span class="toggle-sub">Knitted trim at sleeve openings</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="features.cuffTrim" ${cfg.features.cuffTrim ? 'checked' : ''} />
        </label>
      </div>
    </div>
  `;
}

function renderColorsTab(cfg) {
  const ratio = getContrastRatio(cfg.colors.primary, cfg.colors.text);
  const contrastGood = ratio >= 4.5;
  const colorFields = [
    { key: 'primary', label: 'Main Shirt Color' },
    { key: 'secondary', label: 'Stripes / Pattern Color' },
    { key: 'sleeveColor', label: 'Sleeves Color' },
    { key: 'sleeveCuff', label: 'Hand Edge / Sleeve Cuff' },
    { key: 'collarCuff', label: 'Collar & Hem Color' },
    { key: 'accent', label: 'Trim & Side Mesh' },
    { key: 'text', label: 'Names, Numbers & Sponsor' },
  ];

  return `
    <div class="panel-section">
      <h3 class="human-prompt">Choose your club colors</h3>
      <p class="human-helper">Start from a curated palette or turn any jersey segment into a multi-shaded gradient.</p>
      <div class="palette-grid">
        ${PRO_PALETTES.map(
          (pal) => `
          <button type="button" class="palette-card" data-action="apply-palette" data-value="${pal.id}">
            <div class="palette-swatches">
              <span style="background:${pal.colors.primary}"></span>
              <span style="background:${pal.colors.secondary}"></span>
              <span style="background:${pal.colors.accent}"></span>
              <span style="background:${pal.colors.text}"></span>
            </div>
            <span class="palette-name">${escapeXml(pal.name)}</span>
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="panel-section">
      <div class="section-header">
        <h3 class="section-title">Multi-Shaded Segments</h3>
        ${
          contrastGood
            ? `<span class="contrast-badge contrast-good">Easy to Read (${ratio}:1)</span>`
            : `<button type="button" class="btn btn-sm btn-secondary" data-action="auto-contrast">Make Numbers Clearer</button>`
        }
      </div>
      <div class="toggle-list">
        ${colorFields
          .map((cf) =>
            renderShadeControlHtml({
              segKey: cf.key,
              label: cf.label,
              shade: cfg.shades?.[cf.key],
              fallbackColor: cfg.colors[cf.key],
              scope: 'kit',
            })
          )
          .join('')}
        <div class="color-control">
          <div class="color-meta">
            <span class="color-label">Number Border Color</span>
            <span class="color-hex" data-hex-display="numberOutline">${cfg.colors.numberOutline.toUpperCase()}</span>
          </div>
          <input type="color" class="color-input" data-color-key="numberOutline" value="${cfg.colors.numberOutline}" aria-label="Number Border Color" />
        </div>
      </div>
    </div>
  `;
}

function renderWritingsAndCrestTab(cfg) {
  const w = cfg.writings;
  const cr = cfg.crest;
  const previewSvg = `<svg viewBox="0 0 80 86" width="66" height="70">${renderCrestSvg(
    'crest-prev',
    { ...cr, enabled: true },
    40,
    46,
    1.18
  )}</svg>`;

  return `
    <div class="panel-section">
      <h3 class="human-prompt">Who’s going on the back?</h3>
      <div class="field-row">
        <div class="field">
          <label for="inp-player-name">Player Name</label>
          <input id="inp-player-name" class="input" type="text" maxlength="18" data-writing="playerName" value="${escapeXml(w.playerName)}" placeholder="e.g. BELLINGHAM" />
        </div>
        <div class="field">
          <label for="inp-player-number">Squad Number</label>
          <input id="inp-player-number" class="input" type="text" inputmode="numeric" maxlength="2" data-writing="playerNumber" value="${escapeXml(w.playerNumber)}" placeholder="10" />
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="inp-club-name">Club / Team Name</label>
          <input id="inp-club-name" class="input" type="text" maxlength="28" data-writing="clubName" value="${escapeXml(w.clubName)}" placeholder="MEADOWBROOK FC" />
        </div>
        <div class="field">
          <label for="sel-number-font">Number Font</label>
          <select id="sel-number-font" class="select" data-writing-select="numberFont">
            ${renderFontOptionsHtml(w.numberFont)}
          </select>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="sel-name-font">Player Name Font</label>
          <select id="sel-name-font" class="select" data-writing-select="nameFont">
            ${renderFontOptionsHtml(w.nameFont || w.numberFont)}
          </select>
        </div>
        <div class="field">
          <label for="sel-sponsor-font">Sponsor Font</label>
          <select id="sel-sponsor-font" class="select" data-writing-select="sponsorFont">
            ${renderFontOptionsHtml(w.sponsorFont || 'geometric-sans')}
          </select>
        </div>
      </div>

        ${renderSizeControlHtml({
          prop: 'backNumberSize',
          label: 'Back # Size',
          value: Number(w.backNumberSize) || 150,
          min: 28,
          max: 240,
          step: 4,
          scope: 'kit',
        })}

      <div class="field-row">
        <div class="field">
          <label>Back # Left / Right: <span data-kit-wval="backNumberX">${Number(w.backNumberX) || 230}</span></label>
          <input type="range" min="145" max="315" step="1" value="${Number(w.backNumberX) || 230}" data-kit-wrange="backNumberX" />
        </div>
        <div class="field">
          <label>Back # Height: <span data-kit-wval="backNumberY">${Number(w.backNumberY) || 308}</span></label>
          <input type="range" min="175" max="415" step="1" value="${Number(w.backNumberY) || 308}" data-kit-wrange="backNumberY" />
        </div>
      </div>

      ${renderSizeControlHtml({
        prop: 'backNameSize',
        label: 'Player Name Size',
        value: Number(w.backNameSize) || 25,
        min: 10,
        max: 56,
        step: 1,
        scope: 'kit',
      })}

      <div class="field-row">
        <div class="field">
          <label>Name Height: <span data-kit-wval="backNameY">${Number(w.backNameY) || 138}</span></label>
          <input type="range" min="92" max="230" step="1" value="${Number(w.backNameY) || 138}" data-kit-wrange="backNameY" />
        </div>
        <div class="field">
          <label>Name Curve: <span data-kit-wval="nameCurve">${Number(w.nameCurve ?? 26)}</span></label>
          <input type="range" min="-40" max="50" step="2" value="${Number(w.nameCurve ?? 26)}" data-kit-wrange="nameCurve" />
        </div>
      </div>

      <div class="field">
        <label>Letter Spacing: <span data-kit-wval="letterSpacing">${Number(w.letterSpacing ?? 2)}</span></label>
        <input type="range" min="-2" max="12" step="0.5" value="${Number(w.letterSpacing ?? 2)}" data-kit-wrange="letterSpacing" />
      </div>

      <div class="toggle-list">
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Uppercase Lettering</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="writings.uppercaseNames" ${w.uppercaseNames !== false ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">3D Text Drop Shadow</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="writings.textShadow" ${w.textShadow ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Number Keyline Outline</span>
            <span class="toggle-sub">Add a subtle border around the squad number</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="writings.showNumberOutline" ${w.showNumberOutline ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Front Chest Number</span>
            <span class="toggle-sub">Show a small number on the front too</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="writings.showFrontNumber" ${w.showFrontNumber ? 'checked' : ''} />
        </label>
      </div>
    </div>

    <div class="panel-section">
      <h3 class="section-title">Front Sponsor &amp; Shirt Mottos</h3>
      <div class="field-row">
        <div class="field">
          <label for="inp-sponsor-text">Front Sponsor Name</label>
          <input id="inp-sponsor-text" class="input" type="text" maxlength="22" data-writing="sponsorText" value="${escapeXml(w.sponsorText)}" placeholder="e.g. VERDANT" />
        </div>
        <div class="field">
          <label for="inp-sponsor-sub">Sponsor Subline</label>
          <input id="inp-sponsor-sub" class="input" type="text" maxlength="26" data-writing="sponsorSubtext" value="${escapeXml(w.sponsorSubtext)}" placeholder="ROASTERY CO." />
        </div>
      </div>

      <div class="upload-row">
        <label class="btn btn-sm btn-secondary file-btn">
          Upload Sponsor Logo
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-upload="sponsor" />
        </label>
        ${
          w.customSponsorImage
            ? `<button type="button" class="btn btn-sm btn-ghost" data-action="clear-sponsor-img">Clear Sponsor Logo</button>`
            : `<span style="font-size:0.74rem; color:var(--ink-muted);">PNG or SVG under 400 KB</span>`
        }
      </div>

      <div class="field-row">
        <div class="field">
          <label for="inp-collar-motto">Inside Collar Motto</label>
          <input id="inp-collar-motto" class="input" type="text" maxlength="26" data-writing="collarMotto" value="${escapeXml(w.collarMotto)}" />
        </div>
        <div class="field">
          <label for="inp-sleeve-text">Sleeve Badge Text</label>
          <input id="inp-sleeve-text" class="input" type="text" maxlength="16" data-writing="sleeveText" value="${escapeXml(w.sleeveText)}" />
        </div>
      </div>

      <div class="toggle-list">
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Show Chest Sponsor</span>
            <span class="toggle-sub">Turn front sponsor text/logo on or off</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="writings.showSponsor" ${w.showSponsor ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <div class="toggle-copy">
            <span class="toggle-title">Show Sleeve Patch</span>
            <span class="toggle-sub">Competition or team motto patch on sleeve</span>
          </div>
          <input type="checkbox" class="switch" data-toggle="writings.showSleevePatch" ${w.showSleevePatch ? 'checked' : ''} />
        </label>
      </div>
    </div>

    <div class="panel-section">
      <h3 class="section-title">Club Badge / Crest</h3>
      <div class="crest-preview-card">
        <div class="crest-preview-box">${previewSvg}</div>
        <div style="flex:1; display:flex; flex-direction:column; gap:8px;">
          <div class="section-header">
            <strong style="font-size:0.86rem;">Include Club Crest</strong>
            <input type="checkbox" class="switch" data-toggle="crest.enabled" ${cr.enabled ? 'checked' : ''} />
          </div>
          <div class="upload-row">
            <label class="btn btn-sm btn-secondary file-btn">
              Upload Club Crest
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-upload="crest" />
            </label>
            ${
              cr.customCrestImage
                ? `<button type="button" class="btn btn-sm btn-ghost" data-action="clear-crest-img">Use Crest Maker</button>`
                : `<button type="button" class="btn btn-sm btn-ghost" data-action="sync-crest-colors">Match Colors</button>`
            }
          </div>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="sel-crest-shape">Crest Shape</label>
          <select id="sel-crest-shape" class="select" data-crest-select="shape">
            <option value="shield" ${cr.shape === 'shield' ? 'selected' : ''}>Classic Shield</option>
            <option value="chevron" ${cr.shape === 'chevron' ? 'selected' : ''}>Chevron Shield</option>
            <option value="roundel" ${cr.shape === 'roundel' ? 'selected' : ''}>Circle Roundel</option>
            <option value="hexagon" ${cr.shape === 'hexagon' ? 'selected' : ''}>Hexagon</option>
            <option value="diamond" ${cr.shape === 'diamond' ? 'selected' : ''}>Diamond</option>
          </select>
        </div>
        <div class="field">
          <label for="sel-crest-motif">Inner Pattern</label>
          <select id="sel-crest-motif" class="select" data-crest-select="motif">
            <option value="solid" ${cr.motif === 'solid' ? 'selected' : ''}>Solid</option>
            <option value="stripes" ${cr.motif === 'stripes' ? 'selected' : ''}>Stripes</option>
            <option value="sash" ${cr.motif === 'sash' ? 'selected' : ''}>Diagonal Sash</option>
            <option value="split" ${cr.motif === 'split' ? 'selected' : ''}>Half Split</option>
            <option value="cross" ${cr.motif === 'cross' ? 'selected' : ''}>Heritage Cross</option>
          </select>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="sel-crest-emblem">Center Icon</label>
          <select id="sel-crest-emblem" class="select" data-crest-select="emblem">
            <option value="crown" ${cr.emblem === 'crown' ? 'selected' : ''}>Crown</option>
            <option value="football" ${cr.emblem === 'football' ? 'selected' : ''}>Football</option>
            <option value="wing" ${cr.emblem === 'wing' ? 'selected' : ''}>Wing</option>
            <option value="star" ${cr.emblem === 'star' ? 'selected' : ''}>Star</option>
            <option value="bolt" ${cr.emblem === 'bolt' ? 'selected' : ''}>Lightning Bolt</option>
            <option value="monogram" ${cr.emblem === 'monogram' ? 'selected' : ''}>Initials Only</option>
          </select>
        </div>
        <div class="field">
          <label for="inp-crest-mono">Club Initials</label>
          <input id="inp-crest-mono" class="input" type="text" maxlength="3" data-crest-text="monogram" value="${escapeXml(cr.monogram)}" placeholder="MFC" />
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="sel-crest-stars">Stars Above Crest</label>
          <select id="sel-crest-stars" class="select" data-crest-stars="true">
            ${[0, 1, 2, 3, 4, 5]
              .map((n) => `<option value="${n}" ${cr.stars === n ? 'selected' : ''}>${n} ${n === 1 ? 'Star' : 'Stars'}</option>`)
              .join('')}
          </select>
        </div>
        <div class="field">
          <label>Crest Colors</label>
          <div style="display:flex; gap:8px; align-items:center; padding-top:3px;">
            <input type="color" class="color-input" data-crest-color="primaryColor" value="${cr.primaryColor}" title="Crest Base" />
            <input type="color" class="color-input" data-crest-color="secondaryColor" value="${cr.secondaryColor}" title="Crest Motif" />
            <input type="color" class="color-input" data-crest-color="borderColor" value="${cr.borderColor}" title="Crest Border" />
          </div>
        </div>
      </div>
    </div>
  `;
}

export function mountControls({ container, store, getSavedDesigns, onApplySavedDesign, showToast }) {
  let lastActiveTab = store.getState().activeTab;

  function renderInspector() {
    const state = store.getState();
    const cfg = state.kitConfig;
    const sameTab = lastActiveTab === state.activeTab;
    lastActiveTab = state.activeTab;
    let html = '';
    switch (state.activeTab) {
      case 'role':
        html = renderRoleTab(cfg);
        break;
      case 'design':
        html = renderDesignTab(cfg, getSavedDesigns());
        break;
      case 'colors':
        html = renderColorsTab(cfg);
        break;
      case 'writings':
      case 'crest':
        html = renderWritingsAndCrestTab(cfg);
        break;
      default:
        html = renderRoleTab(cfg);
    }
    if (sameTab) {
      preserveScrollRender(container, [], () => {
        container.innerHTML = html;
      });
    } else {
      container.innerHTML = html;
    }
  }

  function updateFieldPath(obj, path, value) {
    const parts = path.split('.');
    let cursor = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      cursor = cursor[parts[i]];
    }
    cursor[parts[parts.length - 1]] = value;
  }

  container.addEventListener('click', (event) => {
    const add3Btn = event.target.closest('[data-shade-add3][data-shade-scope="kit"]');
    if (add3Btn) {
      const seg = add3Btn.dataset.shadeAdd3;
      store.updateKit((draft) => {
        const nextShade = nextShadeValue(draft.shades?.[seg], draft.colors[seg], 'add3', '');
        draft.shades = sanitizeShadesMap({ ...(draft.shades || {}), [seg]: nextShade }, draft.colors);
        return draft;
      });
      renderInspector();
      return;
    }

    const clear3Btn = event.target.closest('[data-shade-clear3][data-shade-scope="kit"]');
    if (clear3Btn) {
      const seg = clear3Btn.dataset.shadeClear3;
      store.updateKit((draft) => {
        const nextShade = nextShadeValue(draft.shades?.[seg], draft.colors[seg], 'clear3', '');
        draft.shades = sanitizeShadesMap({ ...(draft.shades || {}), [seg]: nextShade }, draft.colors);
        return draft;
      });
      renderInspector();
      return;
    }

    const sizeStepBtn = event.target.closest('[data-size-step][data-size-scope="kit"]');
    if (sizeStepBtn) {
      const prop = sizeStepBtn.dataset.sizeStep;
      const delta = Number(sizeStepBtn.dataset.step) || 0;
      const min = Number(sizeStepBtn.dataset.min) || 10;
      const max = Number(sizeStepBtn.dataset.max) || 240;
      const cur = Number(store.getState().kitConfig.writings?.[prop]) || 150;
      const nextVal = Math.round(Math.max(min, Math.min(max, cur + delta)));
      store.updateKit((draft) => {
        draft.writings[prop] = nextVal;
        return draft;
      });
      renderInspector();
      return;
    }

    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const value = btn.dataset.value;

    switch (action) {
      case 'apply-preset-card':
        store.applyPreset(value);
        renderInspector();
        showToast(`Loaded "${KIT_PRESETS.find((x) => x.id === value)?.name || value}" template`);
        break;
      case 'open-design-ws':
        store.setUi({ workspace: 'design-workspace' });
        break;
      case 'set-sport': {
        const sp = SPORT_CATALOG.find((s) => s.id === value);
        if (!sp) break;
        store.updateKit((draft) => {
          draft.sport = sp.id;
          draft.sleeveLength = sp.defaultSleeve;
          draft.collar = sp.defaultCollar;
          if (sp.showFrontNum !== undefined) draft.writings.showFrontNumber = sp.showFrontNum;
          if (sp.id !== 'football') draft.features.gkElbowPadding = false;
          return draft;
        });
        renderInspector();
        showToast(`Switched to ${sp.name}`);
        break;
      }
      case 'apply-saved-design':
        onApplySavedDesign(value);
        renderInspector();
        break;
      case 'set-role':
        store.updateKit((draft) => {
          draft.role = value;
          if (value === 'goalkeeper') {
            draft.kitSlot = 'goalkeeper';
            draft.sleeveLength = 'long';
            draft.features.gkElbowPadding = true;
          } else {
            if (draft.kitSlot === 'goalkeeper') draft.kitSlot = 'home';
            draft.sleeveLength = 'short';
            draft.features.gkElbowPadding = false;
          }
          return draft;
        });
        renderInspector();
        break;
      case 'set-slot':
        store.updateKit((draft) => {
          draft.kitSlot = value;
          if (value === 'goalkeeper') {
            draft.role = 'goalkeeper';
            draft.sleeveLength = 'long';
            draft.features.gkElbowPadding = true;
          }
          return draft;
        });
        renderInspector();
        break;
      case 'set-sleeve':
        store.updateKit((draft) => {
          draft.sleeveLength = value;
          return draft;
        });
        renderInspector();
        break;
      case 'set-pattern':
        store.updateKit((draft) => {
          draft.pattern = value;
          return draft;
        });
        renderInspector();
        break;
      case 'set-collar':
        store.updateKit((draft) => {
          draft.collar = value;
          return draft;
        });
        renderInspector();
        break;
      case 'apply-palette': {
        const pal = PRO_PALETTES.find((p) => p.id === value);
        if (!pal) return;
        store.updateKit((draft) => {
          draft.colors = { ...draft.colors, ...pal.colors };
          draft.shades = sanitizeShadesMap({}, draft.colors);
          return draft;
        });
        renderInspector();
        showToast(`Switched colors to ${pal.name}`);
        break;
      }
      case 'auto-contrast':
        store.updateKit((draft) => {
          const darkRatio = getContrastRatio(draft.colors.primary, '#18181b');
          const lightRatio = getContrastRatio(draft.colors.primary, '#ffffff');
          const best = lightRatio >= darkRatio ? '#ffffff' : '#18181b';
          draft.colors.text = best;
          draft.shades = sanitizeShadesMap(
            { ...(draft.shades || {}), text: { mode: 'solid', color1: best, color2: best, color3: '' } },
            draft.colors
          );
          return draft;
        });
        renderInspector();
        showToast('Updated lettering color for better contrast');
        break;
      case 'clear-sponsor-img':
        store.updateKit((draft) => {
          draft.writings.customSponsorImage = '';
          return draft;
        });
        renderInspector();
        break;
      case 'clear-crest-img':
        store.updateKit((draft) => {
          draft.crest.customCrestImage = '';
          return draft;
        });
        renderInspector();
        break;
      case 'sync-crest-colors':
        store.updateKit((draft) => {
          draft.crest.primaryColor = draft.colors.primary;
          draft.crest.secondaryColor = draft.colors.secondary;
          draft.crest.borderColor = draft.colors.accent;
          return draft;
        });
        renderInspector();
        showToast('Matched crest to shirt colors');
        break;
      default:
        break;
    }
  });

  container.addEventListener('change', async (event) => {
    const target = event.target;

    if (target.matches('[data-shade-mode][data-shade-scope="kit"]')) {
      const seg = target.dataset.shadeMode;
      store.updateKit((draft) => {
        const nextShade = nextShadeValue(draft.shades?.[seg], draft.colors[seg], 'mode', target.value);
        draft.shades = sanitizeShadesMap({ ...(draft.shades || {}), [seg]: nextShade }, draft.colors);
        return draft;
      });
      renderInspector();
      return;
    }

    if (target.matches('[data-toggle]')) {
      store.updateKit((draft) => {
        updateFieldPath(draft, target.dataset.toggle, target.checked);
        return draft;
      });
      return;
    }

    if (target.matches('[data-size-input][data-size-scope="kit"]')) {
      const prop = target.dataset.sizeInput;
      const min = Number(target.min) || 10;
      const max = Number(target.max) || 240;
      const num = Number(target.value);
      const clamped = Number.isFinite(num) ? Math.round(Math.max(min, Math.min(max, num))) : min;
      target.value = String(clamped);
      store.updateKit((draft) => {
        draft.writings[prop] = clamped;
        return draft;
      });
      renderInspector();
      return;
    }

    if (target.matches('[data-writing-select]')) {
      const key = target.dataset.writingSelect;
      store.updateKit((draft) => {
        draft.writings[key] = target.value;
        return draft;
      });
      return;
    }

    if (target.matches('[data-crest-select]')) {
      const key = target.dataset.crestSelect;
      store.updateKit((draft) => {
        draft.crest[key] = target.value;
        return draft;
      });
      renderInspector();
      return;
    }

    if (target.matches('[data-crest-stars]')) {
      store.updateKit((draft) => {
        draft.crest.stars = Number(target.value) || 0;
        return draft;
      });
      renderInspector();
      return;
    }

    if (target.matches('[data-upload]')) {
      const kind = target.dataset.upload;
      const file = target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readImageFileAsDataUrl(file);
        store.updateKit((draft) => {
          if (kind === 'crest') draft.crest.customCrestImage = dataUrl;
          if (kind === 'sponsor') draft.writings.customSponsorImage = dataUrl;
          return draft;
        });
        renderInspector();
        showToast(`Uploaded ${kind} image`);
      } catch (err) {
        showToast(err.message || 'Upload failed');
      }
    }
  });

  container.addEventListener('input', (event) => {
    const target = event.target;

    if (target.matches('[data-size-range][data-size-scope="kit"]')) {
      const prop = target.dataset.sizeRange;
      const numVal = Number(target.value);
      const numEl = container.querySelector(`[data-size-scope="kit"][data-size-input="${prop}"]`);
      if (numEl) numEl.value = String(numVal);
      store.updateKit((draft) => {
        draft.writings[prop] = numVal;
        return draft;
      });
      return;
    }

    if (target.matches('[data-size-input][data-size-scope="kit"]')) {
      const prop = target.dataset.sizeInput;
      const raw = Number(target.value);
      if (!Number.isFinite(raw) || raw <= 0) return;
      const min = Number(target.min) || 10;
      const max = Number(target.max) || 240;
      const clamped = Math.round(Math.max(min, Math.min(max, raw)));
      const rangeEl = container.querySelector(`[data-size-scope="kit"][data-size-range="${prop}"]`);
      if (rangeEl) rangeEl.value = String(clamped);
      store.updateKit((draft) => {
        draft.writings[prop] = clamped;
        return draft;
      });
      return;
    }

    if (target.matches('[data-shade-stop][data-shade-scope="kit"]')) {
      const seg = target.dataset.shadeSeg;
      const stopKey = target.dataset.shadeStop;
      store.updateKit((draft) => {
        const nextShade = nextShadeValue(draft.shades?.[seg], draft.colors[seg], stopKey, target.value);
        if (stopKey === 'color1') draft.colors[seg] = nextShade.color1;
        draft.shades = sanitizeShadesMap({ ...(draft.shades || {}), [seg]: nextShade }, draft.colors);
        const sw = container.querySelector(`[data-shade-preview="kit:${seg}"]`);
        if (sw) sw.style.background = shadeSwatchCss(nextShade, draft.colors[seg]);
        const hx = container.querySelector(`[data-shade-hex="kit:${seg}"]`);
        if (hx) hx.textContent = shadeLabelSummary(nextShade, draft.colors[seg]);
        return draft;
      });
      return;
    }

    if (target.matches('[data-kit-wrange]')) {
      const prop = target.dataset.kitWrange;
      const numVal = Number(target.value);
      const valEl = container.querySelector(`[data-kit-wval="${prop}"]`);
      if (valEl) {
        valEl.textContent = prop === 'backNumberSize' ? `${numVal}px` : String(numVal);
      }
      store.updateKit((draft) => {
        draft.writings[prop] = numVal;
        if (prop === 'nameCurve') draft.writings.archPlayerName = numVal !== 0;
        return draft;
      });
      return;
    }

    if (target.matches('[data-color-key]')) {
      const key = target.dataset.colorKey;
      const val = normalizeHexColor(target.value);
      const label = container.querySelector(`[data-hex-display="${key}"]`);
      if (label) label.textContent = val.toUpperCase();
      store.updateKit((draft) => {
        draft.colors[key] = val;
        if (draft.shades?.[key]) {
          draft.shades = sanitizeShadesMap(
            { ...(draft.shades || {}), [key]: { ...draft.shades[key], color1: val } },
            draft.colors
          );
        }
        return draft;
      });
      return;
    }

    if (target.matches('[data-crest-color]')) {
      const key = target.dataset.crestColor;
      const val = normalizeHexColor(target.value);
      store.updateKit((draft) => {
        draft.crest[key] = val;
        return draft;
      });
      const prevBox = container.querySelector('.crest-preview-box');
      if (prevBox) {
        const cr = store.getState().kitConfig.crest;
        prevBox.innerHTML = `<svg viewBox="0 0 80 86" width="66" height="70">${renderCrestSvg(
          'crest-prev',
          { ...cr, enabled: true },
          40,
          46,
          1.18
        )}</svg>`;
      }
      return;
    }

    if (target.matches('[data-crest-text="monogram"]')) {
      store.updateKit((draft) => {
        draft.crest.monogram = target.value.toUpperCase();
        return draft;
      });
      const prevBox = container.querySelector('.crest-preview-box');
      if (prevBox) {
        const cr = store.getState().kitConfig.crest;
        prevBox.innerHTML = `<svg viewBox="0 0 80 86" width="66" height="70">${renderCrestSvg(
          'crest-prev',
          { ...cr, enabled: true },
          40,
          46,
          1.18
        )}</svg>`;
      }
      return;
    }

    if (target.matches('[data-writing]')) {
      const key = target.dataset.writing;
      let val = target.value;
      if (key === 'playerNumber') {
        val = val.replace(/[^0-9]/g, '').slice(0, 2);
        target.value = val;
      }
      store.updateKit((draft) => {
        draft.writings[key] = val;
        return draft;
      });
    }
  });

  return { renderInspector };
}
