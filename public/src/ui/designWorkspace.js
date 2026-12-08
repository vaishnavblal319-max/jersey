import {
  escapeXml,
  getContrastRatio,
  getRelativeLuminance,
  normalizeHexColor,
  removeLayersFromSide,
  sanitizeDesignLayer,
  sanitizeShadesMap,
} from '../validation.js';
import { COLLAR_CATALOG, SPORT_CATALOG, WORKSPACE_BLUEPRINTS } from '../state.js';
import { renderCrestSvg, renderDesignCanvasSvg, renderFullKitPreviewSvg } from '../jerseySvg.js';
import { readImageFileAsDataUrl } from '../exportUtils.js';
import { analyzeIdeaPixels, analyzeUploadedIdeaPhoto } from '../ideaMatcher.js';
import {
  nextShadeValue,
  preserveScrollRender,
  renderFontOptionsHtml,
  renderShadeControlHtml,
  renderSizeControlHtml,
  shadeLabelSummary,
  shadeSwatchCss,
} from './shadeControls.js';

function clientToSvgCoords(svgEl, clientX, clientY) {
  const rect = svgEl.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 460;
  const y = ((clientY - rect.top) / rect.height) * 520;
  return {
    x: Math.max(20, Math.min(440, Math.round(x * 10) / 10)),
    y: Math.max(30, Math.min(495, Math.round(y * 10) / 10)),
  };
}

export function mountDesignWorkspace({
  container,
  store,
  getSavedDesigns,
  onSaveDesign,
  onDeleteDesign,
  showToast,
}) {
  let dragState = null;
  let rightTab = 'writings'; // 'layers' | 'specs' | 'writings' | 'idea'
  let lastRenderedRightTab = rightTab;
  let pendingSliderSnapshot = null;
  const ideaState = {
    hintText: '',
    preferredSport: 'auto',
    previewUrl: '',
    fileName: '',
    pixels: null,
    width: 0,
    height: 0,
    result: null,
    selectedMatchId: '',
  };

  function renderCanvasMarkup(ds, kitConfig) {
    const commonOpts = {
      baseColor: ds.baseColor,
      sleeveLength: ds.specs.sleeveLength,
      layers: ds.layers,
      selectedLayerId: ds.selectedLayerId,
      showGuides: ds.showGuides,
      showWritingsPreview: ds.showWritingsPreview,
      specs: ds.specs,
      kitConfig,
    };

    if (ds.viewSide === 'dual') {
      return `
        <div class="ws-dual-grid" style="transform:scale(${ds.zoom}); transform-origin:top center;">
          <div class="ws-board-col">
            <div class="ws-canvas-mount mode-${ds.toolMode}" data-canvas-side="front">
              ${renderDesignCanvasSvg({ ...commonOpts, uid: 'ws-front', side: 'front' })}
            </div>
            <span class="card-caption">Front</span>
          </div>
          <div class="ws-board-col">
            <div class="ws-canvas-mount mode-${ds.toolMode}" data-canvas-side="back">
              ${renderDesignCanvasSvg({ ...commonOpts, uid: 'ws-back', side: 'back' })}
            </div>
            <span class="card-caption">Back</span>
          </div>
        </div>
      `;
    }

    const side = ds.viewSide === 'back' ? 'back' : 'front';
    return `
      <div class="ws-single-wrap" style="transform:scale(${ds.zoom}); transform-origin:top center;">
        <div class="ws-canvas-mount mode-${ds.toolMode}" data-canvas-side="${side}">
          ${renderDesignCanvasSvg({ ...commonOpts, uid: `ws-${side}`, side })}
        </div>
      </div>
    `;
  }

  function renderWritingsAndLogoTab(ds, kitCfg) {
    const w = kitCfg.writings;
    const cr = kitCfg.crest;
    const ratio = getContrastRatio(ds.baseColor, kitCfg.colors.text);
    const contrastGood = ratio >= 4.5;
    const previewSvg = `<svg viewBox="0 0 80 86" width="60" height="64">${renderCrestSvg(
      'ws-crest-prev',
      { ...cr, enabled: true },
      40,
      46,
      1.12
    )}</svg>`;

    return `
      <div class="panel-section">
        <div class="section-header">
          <span class="section-title">Your Jersey Writings</span>
          <div style="display:flex; gap:4px;">
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-writings-front" title="Clear front sponsor, chest # and crest only">Del Front</button>
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-writings-back" title="Clear back name, squad # and club text only">Del Back</button>
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-writings">Clear All</button>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="ws-w-player">Player Name (Back)</label>
            <input id="ws-w-player" class="input" type="text" maxlength="18" data-ws-writing="playerName" value="${escapeXml(w.playerName)}" placeholder="Enter player name" />
          </div>
          <div class="field">
            <label for="ws-w-num">Number (0–99)</label>
            <input id="ws-w-num" class="input" type="text" inputmode="numeric" maxlength="2" data-ws-writing="playerNumber" value="${escapeXml(w.playerNumber)}" placeholder="10" />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="ws-w-club">Club / Team Name</label>
            <input id="ws-w-club" class="input" type="text" maxlength="28" data-ws-writing="clubName" value="${escapeXml(w.clubName)}" placeholder="Enter club name" />
          </div>
          <div class="field">
            <label for="ws-w-font">Number Font</label>
            <select id="ws-w-font" class="select" data-ws-writing-select="numberFont">
              ${renderFontOptionsHtml(w.numberFont)}
            </select>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="ws-w-namefont">Player Name Font</label>
            <select id="ws-w-namefont" class="select" data-ws-writing-select="nameFont">
              ${renderFontOptionsHtml(w.nameFont || w.numberFont)}
            </select>
          </div>
          <div class="field">
            <label for="ws-w-sponsorfont">Sponsor Font</label>
            <select id="ws-w-sponsorfont" class="select" data-ws-writing-select="sponsorFont">
              ${renderFontOptionsHtml(w.sponsorFont || 'geometric-sans')}
            </select>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="ws-w-sponsor">Front Sponsor Text</label>
            <input id="ws-w-sponsor" class="input" type="text" maxlength="22" data-ws-writing="sponsorText" value="${escapeXml(w.sponsorText)}" placeholder="Enter sponsor text" />
          </div>
          <div class="field">
            <label for="ws-w-sponsorsub">Sponsor Subline</label>
            <input id="ws-w-sponsorsub" class="input" type="text" maxlength="26" data-ws-writing="sponsorSubtext" value="${escapeXml(w.sponsorSubtext)}" placeholder="Optional tagline" />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="ws-w-motto">Neck Motto</label>
            <input id="ws-w-motto" class="input" type="text" maxlength="26" data-ws-writing="collarMotto" value="${escapeXml(w.collarMotto)}" placeholder="Optional motto" />
          </div>
          <div class="field">
            <label for="ws-w-sleeve">Sleeve Text</label>
            <input id="ws-w-sleeve" class="input" type="text" maxlength="16" data-ws-writing="sleeveText" value="${escapeXml(w.sleeveText)}" placeholder="Sleeve badge" />
          </div>
        </div>

        ${renderShadeControlHtml({
          segKey: 'text',
          label: 'Writings & Numbers Shade',
          shade: kitCfg.shades?.text,
          fallbackColor: kitCfg.colors.text,
          scope: 'ws-kit',
          hintText: contrastGood ? `Clear contrast (${ratio}:1)` : `Low contrast (${ratio}:1)`,
          extraHtml: !contrastGood
            ? `<button type="button" class="btn btn-sm btn-secondary" data-ws-action="auto-text-contrast">Fix</button>`
            : '',
        })}

        <div class="toggle-list">
          <label class="toggle-row">
            <div class="toggle-copy">
              <span class="toggle-title">Uppercase Lettering</span>
            </div>
            <input type="checkbox" class="switch" data-ws-wtoggle="uppercaseNames" ${w.uppercaseNames !== false ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <div class="toggle-copy">
              <span class="toggle-title">3D Text Drop Shadow</span>
            </div>
            <input type="checkbox" class="switch" data-ws-wtoggle="textShadow" ${w.textShadow ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <div class="toggle-copy">
              <span class="toggle-title">Number Breathable Pinholes</span>
            </div>
            <input type="checkbox" class="switch" data-ws-wtoggle="showNumberPerforations" ${w.showNumberPerforations !== false ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <div class="toggle-copy">
              <span class="toggle-title">Show Front Sponsor</span>
            </div>
            <input type="checkbox" class="switch" data-ws-wtoggle="showSponsor" ${w.showSponsor !== false ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <div class="toggle-copy">
              <span class="toggle-title">Number Keyline Border</span>
            </div>
            <input type="checkbox" class="switch" data-ws-wtoggle="showNumberOutline" ${w.showNumberOutline ? 'checked' : ''} />
          </label>
          ${
            w.showNumberOutline
              ? `
            <div class="field-row" style="align-items:center;">
              <div class="field">
                <label>Outline Width: <span data-ws-wval="numberOutlineWidth">${Number(w.numberOutlineWidth) || 6}px</span></label>
                <input type="range" min="1" max="14" step="0.5" value="${Number(w.numberOutlineWidth) || 6}" data-ws-wrange="numberOutlineWidth" />
              </div>
              <div class="field" style="flex:0 0 auto; align-items:flex-end;">
                <label>Outline</label>
                <input type="color" class="color-input" data-ws-kitcolor="numberOutline" value="${kitCfg.colors.numberOutline}" />
              </div>
            </div>`
              : ''
          }
          <label class="toggle-row">
            <div class="toggle-copy">
              <span class="toggle-title">Front Chest Number</span>
            </div>
            <input type="checkbox" class="switch" data-ws-wtoggle="showFrontNumber" ${w.showFrontNumber ? 'checked' : ''} />
          </label>
        </div>
      </div>

      <div class="panel-section" style="padding-top:10px; border-top:1px solid var(--border-soft);">
        <div class="section-header">
          <span class="section-title">Number, Name &amp; Size Controls</span>
          <div style="display:flex; gap:5px;">
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="center-number">Center #</button>
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="reset-text-pos">Reset</button>
          </div>
        </div>
        <p class="human-helper" style="font-size:0.73rem;">Drag text directly to move, drag the corner circle handle to resize numbers on the jersey, or use exact controls below.</p>

        ${renderSizeControlHtml({
          prop: 'backNumberSize',
          label: 'Back # Size',
          value: Number(w.backNumberSize) || 150,
          min: 28,
          max: 240,
          step: 4,
          scope: 'ws',
        })}

        <div class="field-row">
          <div class="field">
            <label>Back # Left / Right: <span data-ws-wval="backNumberX">${Number(w.backNumberX) || 230}</span></label>
            <input type="range" min="145" max="315" step="1" value="${Number(w.backNumberX) || 230}" data-ws-wrange="backNumberX" />
          </div>
          <div class="field">
            <label>Back # Height: <span data-ws-wval="backNumberY">${Number(w.backNumberY) || 308}</span></label>
            <input type="range" min="175" max="415" step="1" value="${Number(w.backNumberY) || 308}" data-ws-wrange="backNumberY" />
          </div>
        </div>

        ${renderSizeControlHtml({
          prop: 'backNameSize',
          label: 'Player Name Size',
          value: Number(w.backNameSize) || 25,
          min: 10,
          max: 56,
          step: 1,
          scope: 'ws',
        })}

        <div class="field-row">
          <div class="field">
            <label>Name Height: <span data-ws-wval="backNameY">${Number(w.backNameY) || 138}</span></label>
            <input type="range" min="92" max="230" step="1" value="${Number(w.backNameY) || 138}" data-ws-wrange="backNameY" />
          </div>
          <div class="field">
            <label>Name Curve: <span data-ws-wval="nameCurve">${Number(w.nameCurve ?? 26)}</span></label>
            <input type="range" min="-40" max="50" step="2" value="${Number(w.nameCurve ?? 26)}" data-ws-wrange="nameCurve" />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label>Letter Spacing: <span data-ws-wval="letterSpacing">${Number(w.letterSpacing ?? 2)}</span></label>
            <input type="range" min="-2" max="12" step="0.5" value="${Number(w.letterSpacing ?? 2)}" data-ws-wrange="letterSpacing" />
          </div>
          <div class="field">
            <label>Sponsor Height: <span data-ws-wval="sponsorY">${Number(w.sponsorY) || 244}</span></label>
            <input type="range" min="130" max="420" step="2" value="${Number(w.sponsorY) || 244}" data-ws-wrange="sponsorY" />
          </div>
        </div>

        ${renderSizeControlHtml({
          prop: 'sponsorSize',
          label: 'Sponsor Text Size',
          value: Number(w.sponsorSize) > 0 ? Number(w.sponsorSize) : 24,
          min: 12,
          max: 56,
          step: 1,
          scope: 'ws',
        })}

        ${
          w.showFrontNumber
            ? `
          ${renderSizeControlHtml({
            prop: 'frontNumberSize',
            label: 'Front Chest # Size',
            value: Number(w.frontNumberSize) || 30,
            min: 12,
            max: 110,
            step: 2,
            scope: 'ws',
          })}
          <div class="field-row">
            <div class="field">
              <label>Front # X: <span data-ws-wval="frontNumberX">${Number(w.frontNumberX) || 230}</span></label>
              <input type="range" min="145" max="315" step="1" value="${Number(w.frontNumberX) || 230}" data-ws-wrange="frontNumberX" />
            </div>
            <div class="field">
              <label>Front # Y: <span data-ws-wval="frontNumberY">${Number(w.frontNumberY) || 182}</span></label>
              <input type="range" min="118" max="340" step="1" value="${Number(w.frontNumberY) || 182}" data-ws-wrange="frontNumberY" />
            </div>
          </div>`
            : ''
        }
      </div>

      <div class="panel-section" style="padding-top:10px; border-top:1px solid var(--border-soft);">
        <div class="section-header">
          <span class="section-title">Upload Your Logos &amp; Badges</span>
          <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.74rem; font-weight:700; cursor:pointer;">
            <span>Show Crest</span>
            <input type="checkbox" class="switch" data-ws-crest-enabled="true" ${cr.enabled ? 'checked' : ''} />
          </label>
        </div>

        <div class="upload-box">
          <div class="upload-box-info">
            <span class="upload-box-title">Club Logo / Chest Crest</span>
            <span class="upload-box-sub">${cr.customCrestImage ? 'Custom logo uploaded' : 'PNG, JPG, or SVG under 400 KB'}</span>
          </div>
          <div style="display:flex; gap:6px;">
            ${cr.customCrestImage ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-crest-img">Remove</button>` : ''}
            <label class="btn btn-sm btn-secondary file-btn">
              Upload
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-ws-upload="crest" />
            </label>
          </div>
        </div>

        <div class="upload-box">
          <div class="upload-box-info">
            <span class="upload-box-title">Front Sponsor Logo</span>
            <span class="upload-box-sub">${w.customSponsorImage ? 'Custom sponsor uploaded' : 'Replaces sponsor text on chest'}</span>
          </div>
          <div style="display:flex; gap:6px;">
            ${w.customSponsorImage ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-sponsor-img">Remove</button>` : ''}
            <label class="btn btn-sm btn-secondary file-btn">
              Upload
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-ws-upload="sponsor" />
            </label>
          </div>
        </div>

        <div class="upload-box">
          <div class="upload-box-info">
            <span class="upload-box-title">Sleeve Patch Logo</span>
            <span class="upload-box-sub">${w.customSleeveImage ? 'Custom sleeve badge uploaded' : 'Replaces sleeve text badge'}</span>
          </div>
          <div style="display:flex; gap:6px;">
            ${w.customSleeveImage ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-sleeve-img">Remove</button>` : ''}
            <label class="btn btn-sm btn-secondary file-btn">
              Upload
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-ws-upload="sleeve" />
            </label>
          </div>
        </div>

        ${
          !cr.customCrestImage && cr.enabled
            ? `
          <div class="crest-preview-card">
            <div class="crest-preview-box">${previewSvg}</div>
            <div style="flex:1; display:flex; flex-direction:column; gap:6px;">
              <div class="field-row">
                <div class="field">
                  <label>Initials</label>
                  <input class="input" type="text" maxlength="3" data-ws-crest-text="monogram" value="${escapeXml(cr.monogram)}" placeholder="FC" />
                </div>
                <div class="field">
                  <label>Shield</label>
                  <select class="select" data-ws-crest-select="shape">
                    <option value="shield" ${cr.shape === 'shield' ? 'selected' : ''}>Shield</option>
                    <option value="roundel" ${cr.shape === 'roundel' ? 'selected' : ''}>Circle</option>
                    <option value="chevron" ${cr.shape === 'chevron' ? 'selected' : ''}>Chevron</option>
                    <option value="hexagon" ${cr.shape === 'hexagon' ? 'selected' : ''}>Hexagon</option>
                    <option value="diamond" ${cr.shape === 'diamond' ? 'selected' : ''}>Diamond</option>
                  </select>
                </div>
              </div>
              <div class="field-row">
                <select class="select" data-ws-crest-select="emblem" aria-label="Crest icon">
                  <option value="crown" ${cr.emblem === 'crown' ? 'selected' : ''}>Crown</option>
                  <option value="football" ${cr.emblem === 'football' ? 'selected' : ''}>Ball</option>
                  <option value="wing" ${cr.emblem === 'wing' ? 'selected' : ''}>Wing</option>
                  <option value="star" ${cr.emblem === 'star' ? 'selected' : ''}>Star</option>
                  <option value="bolt" ${cr.emblem === 'bolt' ? 'selected' : ''}>Bolt</option>
                  <option value="monogram" ${cr.emblem === 'monogram' ? 'selected' : ''}>Text Only</option>
                </select>
                <div style="display:flex; gap:5px; align-items:center;">
                  <input type="color" class="color-input" style="width:32px;height:26px;" data-ws-crest-color="primaryColor" value="${cr.primaryColor}" title="Crest Base" />
                  <input type="color" class="color-input" style="width:32px;height:26px;" data-ws-crest-color="secondaryColor" value="${cr.secondaryColor}" title="Crest Pattern" />
                  <input type="color" class="color-input" style="width:32px;height:26px;" data-ws-crest-color="borderColor" value="${cr.borderColor}" title="Crest Border" />
                </div>
              </div>
            </div>
          </div>`
            : ''
        }
      </div>
    `;
  }

  function renderIdeaMatchTab(kitCfg) {
    const res = ideaState.result;
    return `
      <div class="panel-section">
        <span class="section-title">Match From Your Idea Photo</span>
        <p class="human-helper" style="font-size:0.74rem;">Upload any jersey photo or inspiration image. We analyze its palette, silhouette, and pattern layout to build 4 customizable jerseys for you.</p>

        <div class="upload-box">
          <div class="upload-box-info">
            <span class="upload-box-title">${ideaState.fileName ? escapeXml(ideaState.fileName) : 'Upload Jersey Idea Photo'}</span>
            <span class="upload-box-sub">PNG, JPG, WebP, or SVG reference</span>
          </div>
          <label class="btn btn-sm btn-primary file-btn">
            ${res ? 'Change Photo' : 'Choose Photo'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-ws-upload="idea-photo" />
          </label>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="ws-idea-sport">Sport Style</label>
            <select id="ws-idea-sport" class="select" data-idea-sport="true">
              <option value="auto" ${ideaState.preferredSport === 'auto' ? 'selected' : ''}>Auto-Detect</option>
              ${SPORT_CATALOG.map(
                (s) =>
                  `<option value="${s.id}" ${ideaState.preferredSport === s.id ? 'selected' : ''}>${escapeXml(s.name)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label for="ws-idea-hint">Pattern Hint (optional)</label>
            <input id="ws-idea-hint" class="input" type="text" maxlength="40" data-idea-hint="true" value="${escapeXml(ideaState.hintText)}" placeholder="stripes, sash, fade..." />
          </div>
        </div>
      </div>

      ${
        res
          ? `
        <div class="panel-section" style="padding-top:10px; border-top:1px solid var(--border-soft);">
          <div class="idea-ref-box">
            ${
              ideaState.previewUrl
                ? `<img src="${ideaState.previewUrl}" alt="Uploaded idea reference" class="idea-thumb" />`
                : ''
            }
            <div style="min-width:0; flex:1; display:flex; flex-direction:column; gap:5px;">
              <div style="font-size:0.78rem; font-weight:800;">Detected: ${escapeXml(res.detectedMotif)}</div>
              <div style="font-size:0.71rem; color:var(--ink-secondary);">${escapeXml(res.detectedSport)} &bull; ${res.detectedSleeveless ? 'Sleeveless Silhouette' : 'Sleeved Silhouette'}</div>
              <div class="swatch-summary">
                ${res.palette
                  .map(
                    (hex) =>
                      `<span class="swatch-chip"><span class="swatch-box" style="background:${hex}"></span><code>${hex.toUpperCase()}</code></span>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <div class="section-header" style="margin-top:4px;">
            <span class="section-title">Similar Jerseys Ready to Edit</span>
          </div>

          <div class="idea-matches-grid">
            ${res.matches
              .map((m) => {
                const miniSvg = renderDesignCanvasSvg({
                  uid: `idea-${m.id}`,
                  side: 'front',
                  baseColor: m.baseColor,
                  sleeveLength: m.specs.sleeveLength,
                  layers: m.layers,
                  showGuides: false,
                  showWritingsPreview: true,
                  specs: m.specs,
                  kitConfig: {
                    ...kitCfg,
                    colors: { ...kitCfg.colors, text: m.textColor },
                    writings: { ...kitCfg.writings, showFrontNumber: m.showFrontNumber },
                    crest: { ...kitCfg.crest, enabled: false },
                  },
                });
                const isActive = ideaState.selectedMatchId === m.id;
                return `
                  <div class="idea-match-card ${isActive ? 'active' : ''}">
                    <div class="idea-match-top">
                      <span class="idea-score">${m.score}% Match</span>
                    </div>
                    <div class="idea-match-svg">${miniSvg}</div>
                    <div class="idea-match-meta">
                      <strong>${escapeXml(m.title)}</strong>
                      <span>${escapeXml(m.subtitle)}</span>
                    </div>
                    <button type="button" class="btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}" data-ws-apply-idea="${escapeXml(m.id)}">
                      ${isActive ? 'Applied on Canvas' : 'Apply This Jersey'}
                    </button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>`
          : ''
      }
    `;
  }

  function renderRightPanel(ds, kitCfg, selectedLayer) {
    if (rightTab === 'idea') {
      return renderIdeaMatchTab(kitCfg);
    }
    if (rightTab === 'writings') {
      return renderWritingsAndLogoTab(ds, kitCfg);
    }

    if (rightTab === 'specs') {
      const sp = ds.specs;
      const isSleeveless = sp.sleeveLength === 'sleeveless';
      return `
        <div class="panel-section">
          <span class="section-title">Sport &amp; Garment Category</span>
          <div class="option-grid-2">
            ${SPORT_CATALOG.map(
              (sport) => `
              <button type="button" class="choice-card ${(sp.sport || 'football') === sport.id ? 'active' : ''}" data-ws-spec-sport="${sport.id}">
                <span class="choice-title">${escapeXml(sport.name)}</span>
                <span class="choice-desc">${escapeXml(sport.desc)}</span>
              </button>`
            ).join('')}
          </div>
        </div>

        <div class="panel-section">
          <span class="section-title">Position &amp; Match Cut</span>
          <div class="option-grid-2">
            <button type="button" class="choice-card ${sp.role === 'outfield' ? 'active' : ''}" data-ws-spec-role="outfield">
              <span class="choice-title">Player / Outfield</span>
              <span class="choice-desc">Standard jersey cut</span>
            </button>
            <button type="button" class="choice-card ${sp.role === 'goalkeeper' ? 'active' : ''}" data-ws-spec-role="goalkeeper">
              <span class="choice-title">Goalkeeper Cut</span>
              <span class="choice-desc">Long sleeve + elbow pads</span>
            </button>
          </div>
        </div>

        <div class="panel-section">
          <span class="section-title">Collar &amp; Trim Colors</span>
          <div class="option-grid-2">
            ${COLLAR_CATALOG.map(
              (col) => `
              <button type="button" class="choice-card ${sp.collar === col.id ? 'active' : ''}" data-ws-spec-collar="${col.id}">
                <span class="choice-title">${escapeXml(col.name)}</span>
              </button>`
            ).join('')}
          </div>

          ${renderShadeControlHtml({
            segKey: 'primary',
            label: 'Main Shirt Shade',
            shade: sp.shades?.primary,
            fallbackColor: ds.baseColor,
            scope: 'ws-spec',
          })}

          ${renderShadeControlHtml({
            segKey: 'sleeveCuff',
            label: isSleeveless ? 'Armhole Binding Trim' : 'Hand Edge / Sleeve Cuff',
            shade: sp.shades?.sleeveCuff,
            fallbackColor: sp.sleeveCuffColor || sp.collarCuffColor,
            scope: 'ws-spec',
          })}

          ${renderShadeControlHtml({
            segKey: 'collarCuff',
            label: 'Collar & Hem Shade',
            shade: sp.shades?.collarCuff,
            fallbackColor: sp.collarCuffColor,
            scope: 'ws-spec',
          })}

          ${renderShadeControlHtml({
            segKey: 'accent',
            label: 'Piping & Side Mesh',
            shade: sp.shades?.accent,
            fallbackColor: sp.accentColor,
            scope: 'ws-spec',
          })}
        </div>

        <div class="panel-section">
          <span class="section-title">Sleeves &amp; Tailoring</span>
          <div class="option-grid-3">
            <button type="button" class="choice-card ${sp.sleeveLength === 'sleeveless' ? 'active' : ''}" data-ws-spec-sleeve="sleeveless">
              <span class="choice-title">Sleeveless</span>
              <span class="choice-desc">Tank cut</span>
            </button>
            <button type="button" class="choice-card ${sp.sleeveLength === 'short' ? 'active' : ''}" data-ws-spec-sleeve="short">
              <span class="choice-title">Short</span>
              <span class="choice-desc">Half arm</span>
            </button>
            <button type="button" class="choice-card ${sp.sleeveLength === 'long' ? 'active' : ''}" data-ws-spec-sleeve="long">
              <span class="choice-title">Long</span>
              <span class="choice-desc">Full sleeve</span>
            </button>
          </div>

          <div class="toggle-list">
            <label class="toggle-row">
              <div class="toggle-copy">
                <span class="toggle-title">${isSleeveless ? 'Ribbed Armhole Binding' : 'Sleeve Cuff Trim'}</span>
              </div>
              <input type="checkbox" class="switch" data-ws-spec-toggle="cuffTrim" ${sp.cuffTrim !== false ? 'checked' : ''} />
            </label>
            ${
              !isSleeveless
                ? `
              <label class="toggle-row">
                <div class="toggle-copy">
                  <span class="toggle-title">Contrast Sleeve Color</span>
                </div>
                <input type="checkbox" class="switch" data-ws-spec-toggle="contrastSleeves" ${sp.contrastSleeves ? 'checked' : ''} />
              </label>
              ${
                sp.contrastSleeves || sp.raglanSleeves
                  ? renderShadeControlHtml({
                      segKey: 'sleeveColor',
                      label: 'Sleeve Fabric Shade',
                      shade: sp.shades?.sleeveColor,
                      fallbackColor: sp.sleeveColor,
                      scope: 'ws-spec',
                    })
                  : ''
              }
              <label class="toggle-row">
                <div class="toggle-copy"><span class="toggle-title">Raglan Shoulder Cut</span></div>
                <input type="checkbox" class="switch" data-ws-spec-toggle="raglanSleeves" ${sp.raglanSleeves ? 'checked' : ''} />
              </label>
              <label class="toggle-row">
                <div class="toggle-copy"><span class="toggle-title">3-Stripe Shoulder Trim</span></div>
                <input type="checkbox" class="switch" data-ws-spec-toggle="shoulderStripes" ${sp.shoulderStripes ? 'checked' : ''} />
              </label>
              <label class="toggle-row">
                <div class="toggle-copy"><span class="toggle-title">Goalkeeper Elbow Pads</span></div>
                <input type="checkbox" class="switch" data-ws-spec-toggle="gkElbowPadding" ${sp.gkElbowPadding ? 'checked' : ''} />
              </label>`
                : ''
            }
            <label class="toggle-row">
              <div class="toggle-copy"><span class="toggle-title">Collar Piping Line</span></div>
              <input type="checkbox" class="switch" data-ws-spec-toggle="collarPiping" ${sp.collarPiping !== false ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <div class="toggle-copy"><span class="toggle-title">Side Ventilation Mesh</span></div>
              <input type="checkbox" class="switch" data-ws-spec-toggle="sideMeshPanels" ${sp.sideMeshPanels ? 'checked' : ''} />
            </label>
            <label class="toggle-row">
              <div class="toggle-copy"><span class="toggle-title">Drop-Tail Hem Piping</span></div>
              <input type="checkbox" class="switch" data-ws-spec-toggle="hemPiping" ${sp.hemPiping ? 'checked' : ''} />
            </label>
          </div>

          <div class="field">
            <label for="ws-fabric-weave">Fabric Finish</label>
            <select id="ws-fabric-weave" class="select" data-ws-spec-select="fabricWeave">
              <option value="micro-mesh" ${sp.fabricWeave === 'micro-mesh' ? 'selected' : ''}>Silky Match Knit</option>
              <option value="jacquard" ${sp.fabricWeave === 'jacquard' ? 'selected' : ''}>Diamond Jacquard</option>
              <option value="ribbed" ${sp.fabricWeave === 'ribbed' ? 'selected' : ''}>Ribbed Heritage Weave</option>
              <option value="interlock" ${sp.fabricWeave === 'interlock' ? 'selected' : ''}>Smooth Matte Interlock</option>
            </select>
          </div>
        </div>
      `;
    }

    return `
      <div class="panel-section">
        <div class="section-header">
          <span class="section-title">Design Layers (${ds.layers.length})</span>
          <div style="display:flex; gap:4px; flex-wrap:wrap; justify-content:flex-end;">
            ${
              ds.layers.length > 0
                ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-layers-front" title="Remove shapes from Front only">Del Front</button>
                   <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-layers-back" title="Remove shapes from Back only">Del Back</button>`
                : ''
            }
            ${
              selectedLayer
                ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-action="mirror-layer">Mirror</button>
                   <button type="button" class="btn btn-sm btn-ghost" data-ws-action="duplicate-layer">Duplicate</button>`
                : ''
            }
          </div>
        </div>
        ${
          ds.layers.length === 0
            ? `<div class="spec-box">No pattern layers yet. Add stripes, a sash, curved arc, or draw with the Freehand Brush on the left.</div>`
            : `<div class="layer-stack">
                ${[...ds.layers]
                  .reverse()
                  .map(
                    (layer) => `
                  <div class="layer-item ${layer.id === ds.selectedLayerId ? 'active' : ''}" data-ws-select-layer="${escapeXml(layer.id)}">
                    <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                      <span class="layer-dot" style="background:${shadeSwatchCss(
                        {
                          mode: layer.shadeMode || 'solid',
                          color1: layer.color,
                          color2: layer.color2 || layer.color,
                          color3: layer.color3 || '',
                        },
                        layer.color
                      )}; opacity:${layer.visible ? 1 : 0.3};"></span>
                      <div style="min-width:0;">
                        <div style="font-size:0.79rem; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; ${layer.visible ? '' : 'opacity:0.45;text-decoration:line-through;'}">${escapeXml(layer.name)}</div>
                        <div style="font-size:0.67rem; color:var(--ink-muted);">${escapeXml(layer.target)} &bull; ${escapeXml(layer.side || 'both')}</div>
                      </div>
                    </div>
                    <div class="layer-actions">
                      <button type="button" class="icon-mini" data-ws-layer-op="up" data-id="${escapeXml(layer.id)}" title="Bring forward">&uarr;</button>
                      <button type="button" class="icon-mini" data-ws-layer-op="down" data-id="${escapeXml(layer.id)}" title="Send back">&darr;</button>
                      <button type="button" class="icon-mini" data-ws-layer-op="vis" data-id="${escapeXml(layer.id)}" title="Show/Hide">${layer.visible ? 'V' : 'H'}</button>
                      ${
                        layer.side !== 'back'
                          ? `<button type="button" class="icon-mini" data-ws-layer-op="del-front" data-id="${escapeXml(layer.id)}" title="Delete from Front only">-F</button>`
                          : ''
                      }
                      ${
                        layer.side !== 'front'
                          ? `<button type="button" class="icon-mini" data-ws-layer-op="del-back" data-id="${escapeXml(layer.id)}" title="Delete from Back only">-B</button>`
                          : ''
                      }
                      <button type="button" class="icon-mini" data-ws-layer-op="del" data-id="${escapeXml(layer.id)}" title="Delete layer completely">&times;</button>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </div>

      ${
        selectedLayer
          ? `
        <div class="panel-section" style="padding-top:10px; border-top:1px solid var(--border-soft);">
          <div class="section-header">
            <span class="section-title">Selected Shape</span>
            <div style="display:flex; gap:4px; flex-wrap:wrap;">
              ${
                selectedLayer.type !== 'freehand'
                  ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-action="center-layer">Center X</button>`
                  : ''
              }
              ${
                selectedLayer.side !== 'back'
                  ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-layer-op="del-front" data-id="${escapeXml(selectedLayer.id)}" title="Delete this shape from Front only">Del Front</button>`
                  : ''
              }
              ${
                selectedLayer.side !== 'front'
                  ? `<button type="button" class="btn btn-sm btn-ghost" data-ws-layer-op="del-back" data-id="${escapeXml(selectedLayer.id)}" title="Delete this shape from Back only">Del Back</button>`
                  : ''
              }
              <button type="button" class="btn btn-sm btn-ghost" data-ws-layer-op="del" data-id="${escapeXml(selectedLayer.id)}" title="Delete this shape completely">Delete</button>
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>Name</label>
              <input class="input" type="text" maxlength="30" data-ws-prop="name" value="${escapeXml(selectedLayer.name)}" />
            </div>
            <div class="field">
              <label>Area</label>
              <select class="select" data-ws-prop="target">
                <option value="torso" ${selectedLayer.target === 'torso' ? 'selected' : ''}>Torso Only</option>
                <option value="sleeves" ${selectedLayer.target === 'sleeves' ? 'selected' : ''}>Sleeves Only</option>
                <option value="both" ${selectedLayer.target === 'both' ? 'selected' : ''}>Torso + Sleeves</option>
              </select>
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>Side</label>
              <select class="select" data-ws-prop="side">
                <option value="both" ${selectedLayer.side === 'both' ? 'selected' : ''}>Front &amp; Back</option>
                <option value="front" ${selectedLayer.side === 'front' ? 'selected' : ''}>Front Only</option>
                <option value="back" ${selectedLayer.side === 'back' ? 'selected' : ''}>Back Only</option>
              </select>
            </div>
            <div class="field">
              <label>Finish</label>
              <select class="select" data-ws-prop="style">
                <option value="fill" ${selectedLayer.style === 'fill' ? 'selected' : ''}>Solid Fill</option>
                <option value="outline" ${selectedLayer.style === 'outline' ? 'selected' : ''}>Outline</option>
              </select>
            </div>
          </div>

          ${renderShadeControlHtml({
            segKey: 'layer',
            label: 'Layer Color / Shade',
            shade: {
              mode: selectedLayer.shadeMode || 'solid',
              color1: selectedLayer.color,
              color2: selectedLayer.color2 || selectedLayer.color,
              color3: selectedLayer.color3 || '',
            },
            fallbackColor: selectedLayer.color,
            scope: 'ws-layer',
          })}

          <div class="field-row">
            <div class="field">
              <label>Opacity: <span data-ws-val="opacity">${Math.round(selectedLayer.opacity * 100)}%</span></label>
              <input type="range" min="0.1" max="1" step="0.05" value="${selectedLayer.opacity}" data-ws-range="opacity" />
            </div>
            <div class="field">
              <label>Width: <span data-ws-val="width">${selectedLayer.width}px</span></label>
              <input type="range" min="4" max="240" step="2" value="${selectedLayer.width}" data-ws-range="width" />
            </div>
          </div>

          ${
            selectedLayer.style === 'outline'
              ? `
            <div class="field">
              <label>Outline Stroke: <span data-ws-val="strokeWidth">${selectedLayer.strokeWidth}px</span></label>
              <input type="range" min="1" max="18" step="1" value="${selectedLayer.strokeWidth}" data-ws-range="strokeWidth" />
            </div>`
              : ''
          }

          ${
            selectedLayer.type === 'block' ||
            selectedLayer.type === 'chevron' ||
            selectedLayer.type === 'gradient-band' ||
            selectedLayer.type === 'piping-arc' ||
            selectedLayer.type === 'waves' ||
            selectedLayer.type === 'zigzag' ||
            selectedLayer.type === 'shoulder-yoke'
              ? `
            <div class="field">
              <label>Height / Curve: <span data-ws-val="height">${selectedLayer.height}px</span></label>
              <input type="range" min="16" max="400" step="4" value="${selectedLayer.height}" data-ws-range="height" />
            </div>`
              : ''
          }

          ${
            selectedLayer.type === 'block'
              ? `
            <div class="field">
              <label>Corner Roundness: <span data-ws-val="radius">${selectedLayer.radius}px</span></label>
              <input type="range" min="0" max="60" step="2" value="${selectedLayer.radius}" data-ws-range="radius" />
            </div>`
              : ''
          }

          ${
            selectedLayer.type !== 'freehand' && selectedLayer.type !== 'diamond-grid'
              ? `
            <div class="field">
              <label>Angle: <span data-ws-val="angle">${selectedLayer.angle}&deg;</span></label>
              <input type="range" min="-80" max="80" step="2" value="${selectedLayer.angle}" data-ws-range="angle" />
            </div>`
              : ''
          }

          ${
            selectedLayer.type === 'stripe-v' ||
            selectedLayer.type === 'stripe-h' ||
            selectedLayer.type === 'waves' ||
            selectedLayer.type === 'radial-burst' ||
            selectedLayer.type === 'halftone-dots'
              ? `
            <div class="field-row">
              <div class="field">
                <label>${selectedLayer.type === 'radial-burst' ? 'Rays' : 'Count'}: <span data-ws-val="repeat">${selectedLayer.repeat}</span></label>
                <input type="range" min="1" max="9" step="1" value="${selectedLayer.repeat}" data-ws-range="repeat" />
              </div>
              <div class="field">
                <label>Spacing: <span data-ws-val="gap">${selectedLayer.gap}px</span></label>
                <input type="range" min="12" max="120" step="2" value="${selectedLayer.gap}" data-ws-range="gap" />
              </div>
            </div>`
              : ''
          }
        </div>`
          : ''
      }
    `;
  }

  function render() {
    const state = store.getState();
    const ds = state.designStudio;
    const hist = store.getDesignHistoryState();
    const savedDesigns = getSavedDesigns();
    const selectedLayer = ds.layers.find((l) => l.id === ds.selectedLayerId) || null;
    const sameRightTab = lastRenderedRightTab === rightTab;
    lastRenderedRightTab = rightTab;

    preserveScrollRender(
      container,
      sameRightTab ? ['.ws-sidebar', '.ws-inspector'] : ['.ws-sidebar'],
      () => {
        container.innerHTML = `
      <!-- Left: Structure Tools & Blueprints -->
      <aside class="ws-sidebar" aria-label="Pattern Structure Tools">
        <div class="panel-section">
          <span class="section-title">Canvas Tool</span>
          <div class="tool-grid">
            <button type="button" class="tool-btn ${ds.toolMode === 'select' ? 'active' : ''}" data-ws-action="set-tool" data-value="select">
              <span>Move Shape</span>
              <span class="tool-sub">Drag on shirt</span>
            </button>
            <button type="button" class="tool-btn ${ds.toolMode === 'draw' ? 'active' : ''}" data-ws-action="set-tool" data-value="draw">
              <span>Freehand Brush</span>
              <span class="tool-sub">Draw strokes</span>
            </button>
          </div>
          ${
            ds.toolMode === 'draw'
              ? `
            <div class="color-control">
              <div class="color-meta">
                <span class="color-label">Brush</span>
                <span class="color-hex">${ds.brushWidth}px</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <input type="range" min="6" max="42" value="${ds.brushWidth}" data-ws-brush="width" style="width:74px;" />
                <input type="color" class="color-input" value="${ds.brushColor}" data-ws-brush="color" />
              </div>
            </div>`
              : ''
          }
        </div>

        <div class="panel-section">
          <span class="section-title">Add Design Elements</span>
          <div class="tool-grid">
            <button type="button" class="tool-btn" data-ws-add="stripe-v">
              <span>Vertical Stripes</span>
              <span class="tool-sub">Single or multi</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="stripe-h">
              <span>Hoops / Bands</span>
              <span class="tool-sub">Horizontal</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="sash">
              <span>Diagonal Sash</span>
              <span class="tool-sub">Cross-chest</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="chevron">
              <span>Chest Chevron</span>
              <span class="tool-sub">V-wing band</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="piping-arc">
              <span>Curved Arc</span>
              <span class="tool-sub">Smooth seam</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="radial-burst">
              <span>Sunburst Rays</span>
              <span class="tool-sub">Radiating lines</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="gradient-band">
              <span>Vapor Fade</span>
              <span class="tool-sub">Soft ombre</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="halftone-dots">
              <span>Halftone Dots</span>
              <span class="tool-sub">Pro fade matrix</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="block">
              <span>Color Block</span>
              <span class="tool-sub">Split or panel</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="diamond-grid">
              <span>Diamond Mesh</span>
              <span class="tool-sub">Jacquard weave</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="crest-watermark">
              <span>Star Watermark</span>
              <span class="tool-sub">Tonal repeat</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="side-trim">
              <span>Side Flank Bands</span>
              <span class="tool-sub">Court / Basketball</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="zigzag">
              <span>Lightning Zigzag</span>
              <span class="tool-sub">Volleyball / Court</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="half-split">
              <span>Half &amp; Half Split</span>
              <span class="tool-sub">Two-tone derby</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="cross">
              <span>Heritage Cross</span>
              <span class="tool-sub">Club centenary</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="shoulder-yoke">
              <span>Shoulder Yoke</span>
              <span class="tool-sub">Upper contrast block</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="waves">
              <span>Wave Tempo</span>
              <span class="tool-sub">Flowing ribbons</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="checker">
              <span>Checkerboard</span>
              <span class="tool-sub">Classic squares</span>
            </button>
            <button type="button" class="tool-btn" data-ws-add="camo-shards">
              <span>Geometric Shatter</span>
              <span class="tool-sub">Kinetic polygons</span>
            </button>
          </div>
        </div>

        <div class="panel-section">
          <span class="section-title">Starter Blueprints</span>
          <div style="display:flex; flex-direction:column; gap:6px;">
            ${WORKSPACE_BLUEPRINTS.map(
              (bp) => `
              <button type="button" class="choice-card" style="padding:8px 10px;" data-ws-blueprint="${escapeXml(bp.id)}">
                <span class="choice-title">${escapeXml(bp.name)}</span>
                <span class="choice-desc">${bp.layers.length} layer${bp.layers.length === 1 ? '' : 's'} &bull; ${escapeXml(bp.specs.role)}</span>
              </button>`
            ).join('')}
          </div>
        </div>

        <div class="panel-section">
          <span class="section-title">Saved Library (${savedDesigns.length})</span>
          ${
            savedDesigns.length === 0
              ? `<p class="human-helper">Save any custom design on the right to keep it here.</p>`
              : `<div style="display:flex; flex-direction:column; gap:6px;">
                  ${savedDesigns
                    .map(
                      (d) => `
                    <div class="saved-design-card">
                      <div style="min-width:0;">
                        <div style="font-size:0.79rem; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeXml(d.name)}</div>
                        <div style="font-size:0.69rem; color:var(--ink-muted);">${d.layers.length} layers</div>
                      </div>
                      <div style="display:flex; gap:4px;">
                        <button type="button" class="btn btn-sm btn-secondary" data-ws-load-saved="${escapeXml(d.id)}">Load</button>
                        <button type="button" class="icon-mini" data-ws-del-saved="${escapeXml(d.id)}" title="Delete design">&times;</button>
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>
      </aside>

      <!-- Center: Smooth Live Jersey Showcase & Undo/Redo Bar -->
      <section class="ws-center" aria-label="Jersey Preview Canvas">
        <div class="ws-top-strip">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <div class="undo-group" role="group" aria-label="Undo and Redo">
              <button type="button" class="btn btn-sm btn-secondary" data-ws-action="undo" ${hist.canUndo ? '' : 'disabled'} title="Undo (Ctrl+Z)">
                &#8630; Undo ${hist.undoCount ? `(${hist.undoCount})` : ''}
              </button>
              <button type="button" class="btn btn-sm btn-secondary" data-ws-action="redo" ${hist.canRedo ? '' : 'disabled'} title="Redo (Ctrl+Y)">
                Redo &#8631;
              </button>
            </div>

            <div class="segmented" role="group" aria-label="Shirt View">
              <button type="button" class="seg-btn ${ds.viewSide === 'front' ? 'active' : ''}" data-ws-side="front">Front</button>
              <button type="button" class="seg-btn ${ds.viewSide === 'back' ? 'active' : ''}" data-ws-side="back">Back</button>
              <button type="button" class="seg-btn ${ds.viewSide === 'dual' ? 'active' : ''}" data-ws-side="dual">Front &amp; Back</button>
            </div>
          </div>

          <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${ds.showWritingsPreview ? 'btn-secondary' : 'btn-ghost'}" data-ws-action="toggle-preview">
              ${ds.showWritingsPreview ? 'Writings &amp; Logo On' : 'Pattern Only'}
            </button>
            <button type="button" class="btn btn-sm ${ds.showGuides ? 'btn-secondary' : 'btn-ghost'}" data-ws-action="toggle-guides">
              Guides
            </button>
            <button type="button" class="btn btn-sm ${ds.showFullKitPreview ? 'btn-secondary' : 'btn-ghost'}" data-ws-action="toggle-shorts">
              Shorts Preview
            </button>
            <select class="select" style="width:auto; padding:5px 8px; font-size:0.76rem;" data-ws-zoom="true" aria-label="Zoom">
              <option value="0.85" ${ds.zoom === 0.85 ? 'selected' : ''}>85%</option>
              <option value="1" ${ds.zoom === 1 ? 'selected' : ''}>100%</option>
              <option value="1.15" ${ds.zoom === 1.15 ? 'selected' : ''}>115%</option>
            </select>
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-layers-front" title="Delete only Front shapes (keep Back)">Del Front</button>
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-layers-back" title="Delete only Back shapes (keep Front)">Del Back</button>
            <button type="button" class="btn btn-sm btn-ghost" data-ws-action="clear-layers" title="Clear all shapes from both sides">Clear Shapes</button>
          </div>
        </div>

        <!-- Always-visible Color Strip: Shirt, Hand Edge, Collar, Piping, Text -->
        <div class="ws-color-bar" aria-label="Jersey Colors">
          <label class="ws-color-pill">
            <span>Shirt</span>
            <input type="color" class="color-input" value="${ds.baseColor}" data-ws-basecolor="true" />
          </label>
          <label class="ws-color-pill">
            <span>${ds.specs.sleeveLength === 'sleeveless' ? 'Armhole' : 'Hand Edge'}</span>
            <input type="color" class="color-input" value="${ds.specs.sleeveCuffColor || ds.specs.collarCuffColor}" data-ws-spec-color="sleeveCuffColor" />
          </label>
          <label class="ws-color-pill">
            <span>Collar</span>
            <input type="color" class="color-input" value="${ds.specs.collarCuffColor}" data-ws-spec-color="collarCuffColor" />
          </label>
          <label class="ws-color-pill">
            <span>Side / Trim</span>
            <input type="color" class="color-input" value="${ds.specs.accentColor}" data-ws-spec-color="accentColor" />
          </label>
          <label class="ws-color-pill">
            <span>Writings</span>
            <input type="color" class="color-input" value="${state.kitConfig.colors.text}" data-ws-kitcolor="text" />
          </label>
          <button type="button" class="btn btn-sm btn-ghost" data-ws-action="open-shade-tab" title="Set multi-shaded gradients for any part">Multi-Shade&hellip;</button>
          <button type="button" class="btn btn-sm btn-secondary" data-ws-action="open-idea-tab" title="Upload an idea photo to get matching jerseys">Match Idea Photo</button>
        </div>

        <div class="ws-drafting-board ${ds.showGuides ? 'has-grid' : ''}">
          <div id="ws-board-inner" style="width:100%; display:flex; justify-content:center;">
            ${renderCanvasMarkup(ds, state.kitConfig)}
          </div>
          ${
            ds.showFullKitPreview
              ? `<div class="fullkit-drawer" style="margin-top:10px;">
                  <span class="fullkit-label">Matching Uniform Shorts &amp; Socks</span>
                  <div>${renderFullKitPreviewSvg(state.kitConfig)}</div>
                </div>`
              : ''
          }
          <p class="stage-tip" style="margin:10px 0 0;">
            ${
              ds.toolMode === 'draw'
                ? 'Brush Mode: draw directly on the shirt. Release to save an Undo step.'
                : 'Drag shapes, crest, sponsor, player name or numbers directly — drag the corner circle handle to resize numbers.'
            }
          </p>
        </div>
      </section>

      <!-- Right: Writings & Logo + Cut & Colors + Layers -->
      <aside class="ws-inspector" aria-label="Jersey Customization Panel">
        <div class="ws-right-tabs" role="tablist">
          <button type="button" class="step-tab ${rightTab === 'writings' ? 'active' : ''}" data-ws-rtab="writings">
            Writings
          </button>
          <button type="button" class="step-tab ${rightTab === 'specs' ? 'active' : ''}" data-ws-rtab="specs">
            Cut &amp; Shade
          </button>
          <button type="button" class="step-tab ${rightTab === 'layers' ? 'active' : ''}" data-ws-rtab="layers">
            Layers (${ds.layers.length})
          </button>
          <button type="button" class="step-tab ${rightTab === 'idea' ? 'active' : ''}" data-ws-rtab="idea">
            Idea Photo
          </button>
        </div>

        <div style="flex:1; display:flex; flex-direction:column; gap:14px;">
          ${renderRightPanel(ds, state.kitConfig, selectedLayer)}
        </div>

        <div class="panel-section" style="padding-top:10px; border-top:1px solid var(--border-soft);">
          <div class="field">
            <label for="ws-design-name">Design Name</label>
            <input id="ws-design-name" class="input" type="text" maxlength="48" data-ws-meta="designName" value="${escapeXml(ds.designName)}" placeholder="e.g. Sunday Home Shirt" />
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <button type="button" class="btn btn-secondary" data-ws-action="save-design">Save to Library</button>
            <button type="button" class="btn btn-primary" data-ws-action="go-order-from-ws">Order Team Kit &rarr;</button>
          </div>
        </div>
      </aside>
    `;
      }
    );
  }

  function refreshCanvasOnly() {
    const inner = container.querySelector('#ws-board-inner');
    if (!inner) return;
    const state = store.getState();
    const prevWinY = window.scrollY;
    inner.innerHTML = renderCanvasMarkup(state.designStudio, state.kitConfig);
    if (window.scrollY !== prevWinY) window.scrollTo(window.scrollX, prevWinY);
  }

  const SPEC_SEG_COLOR_FIELD = {
    primary: 'baseColor',
    sleeveCuff: 'sleeveCuffColor',
    collarCuff: 'collarCuffColor',
    sleeveColor: 'sleeveColor',
    accent: 'accentColor',
  };

  function syncShadePreviewDom(scope, segKey, shade, fallbackColor) {
    const sw = container.querySelector(`[data-shade-preview="${scope}:${segKey}"]`);
    if (sw) sw.style.background = shadeSwatchCss(shade, fallbackColor);
    const hexEl = container.querySelector(`[data-shade-hex="${scope}:${segKey}"]`);
    if (hexEl) {
      if (scope === 'ws-kit' && segKey === 'text') {
        const r = getContrastRatio(store.getState().designStudio.baseColor, shade.color1);
        hexEl.textContent = r >= 4.5 ? `Clear contrast (${r}:1)` : `Low contrast (${r}:1)`;
      } else {
        hexEl.textContent = shadeLabelSummary(shade, fallbackColor);
      }
    }
    const stop1 = container.querySelector(
      `[data-shade-scope="${scope}"][data-shade-seg="${segKey}"][data-shade-stop="color1"]`
    );
    if (stop1 && stop1.value !== shade.color1) stop1.value = shade.color1;
  }

  function applyShadeAction(scope, segKey, action, value, recordHistory = true) {
    if (scope === 'ws-spec') {
      const ds = store.getState().designStudio;
      const specField = SPEC_SEG_COLOR_FIELD[segKey];
      const curFallback =
        segKey === 'primary'
          ? ds.baseColor
          : ds.specs[specField] || ds.specs.collarCuffColor || '#cbd5e1';
      const nextShade = nextShadeValue(ds.specs.shades?.[segKey], curFallback, action, value);

      store.updateDesignStudio(
        (prev) => {
          const nextSpecs = {
            ...prev.specs,
            shades: sanitizeShadesMap({ ...(prev.specs.shades || {}), [segKey]: nextShade }, {
              primary: segKey === 'primary' ? nextShade.color1 : prev.baseColor,
              collarCuff: prev.specs.collarCuffColor,
              sleeveCuff: prev.specs.sleeveCuffColor || prev.specs.collarCuffColor,
              sleeveColor: prev.specs.sleeveColor,
              accent: prev.specs.accentColor,
            }),
          };
          if (specField && specField !== 'baseColor') {
            nextSpecs[specField] = nextShade.color1;
          }
          return {
            ...prev,
            baseColor: segKey === 'primary' ? nextShade.color1 : prev.baseColor,
            specs: nextSpecs,
          };
        },
        { recordHistory }
      );
      if (segKey === 'primary') {
        container.querySelectorAll('[data-ws-basecolor]').forEach((el) => {
          el.value = nextShade.color1;
        });
      } else if (specField) {
        container.querySelectorAll(`[data-ws-spec-color="${specField}"]`).forEach((el) => {
          el.value = nextShade.color1;
        });
      }
      syncShadePreviewDom(scope, segKey, nextShade, nextShade.color1);
      return;
    }

    if (scope === 'ws-kit') {
      const k = store.getState().kitConfig;
      const nextShade = nextShadeValue(k.shades?.[segKey], k.colors?.[segKey] || '#1e293b', action, value);
      store.updateKit((draft) => {
        draft.colors[segKey] = nextShade.color1;
        draft.shades = sanitizeShadesMap({ ...(draft.shades || {}), [segKey]: nextShade }, draft.colors);
        return draft;
      });
      container.querySelectorAll(`[data-ws-kitcolor="${segKey}"]`).forEach((el) => {
        el.value = nextShade.color1;
      });
      syncShadePreviewDom(scope, segKey, nextShade, nextShade.color1);
      return;
    }

    if (scope === 'ws-layer') {
      const ds = store.getState().designStudio;
      const layer = ds.layers.find((l) => l.id === ds.selectedLayerId);
      if (!layer) return;
      const nextShade = nextShadeValue(
        {
          mode: layer.shadeMode || 'solid',
          color1: layer.color,
          color2: layer.color2 || layer.color,
          color3: layer.color3 || '',
        },
        layer.color,
        action,
        value
      );
      store.updateDesignStudio(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === prev.selectedLayerId
              ? {
                  ...l,
                  color: nextShade.color1,
                  shadeMode: nextShade.mode,
                  color2: nextShade.color2,
                  color3: nextShade.color3,
                }
              : l
          ),
        }),
        { recordHistory }
      );
      syncShadePreviewDom(scope, segKey, nextShade, nextShade.color1);
    }
  }

  function addLayerOfType(type) {
    const ds = store.getState().designStudio;
    const presets = {
      'stripe-v': { name: 'Vertical Stripes', width: 26, repeat: 3, gap: 56, angle: 0, x: 230, y: 260, side: 'both' },
      'stripe-h': { name: 'Horizontal Hoops', width: 32, repeat: 2, gap: 68, angle: 0, x: 230, y: 220, side: 'both' },
      sash: { name: 'Diagonal Sash', width: 56, repeat: 1, gap: 40, angle: -34, x: 230, y: 260, side: 'front' },
      chevron: { name: 'Chest Chevron', width: 42, height: 92, repeat: 1, gap: 40, angle: 0, x: 230, y: 196, side: 'both' },
      'piping-arc': { name: 'Curved Arc', width: 8, height: 84, repeat: 1, gap: 40, angle: 0, x: 230, y: 185, side: 'both' },
      'radial-burst': { name: 'Sunburst Rays', width: 20, height: 120, repeat: 4, gap: 40, angle: 0, x: 286, y: 152, opacity: 0.28, side: 'front' },
      'gradient-band': { name: 'Vapor Fade', width: 110, height: 180, repeat: 1, gap: 40, angle: 0, x: 230, y: 340, opacity: 0.85, side: 'both' },
      'halftone-dots': { name: 'Halftone Fade', width: 24, height: 120, repeat: 1, gap: 22, angle: 0, x: 230, y: 390, opacity: 0.35, side: 'both' },
      block: { name: 'Color Block', width: 120, height: 150, radius: 6, repeat: 1, gap: 40, angle: 0, x: 230, y: 240, side: 'front' },
      'diamond-grid': { name: 'Diamond Mesh', width: 34, repeat: 1, gap: 40, angle: 0, x: 230, y: 260, opacity: 0.24, side: 'both' },
      'crest-watermark': { name: 'Star Watermark', width: 44, repeat: 1, gap: 40, angle: 0, x: 230, y: 260, opacity: 0.14, side: 'both' },
      'side-trim': { name: 'Court Side Bands', width: 14, gap: 24, repeat: 1, angle: 0, x: 230, y: 260, opacity: 0.95, side: 'both' },
      zigzag: { name: 'Lightning Zigzag', width: 22, height: 70, repeat: 1, gap: 40, angle: 0, x: 230, y: 260, opacity: 0.9, side: 'front' },
      'half-split': { name: 'Half & Half Split', width: 150, repeat: 1, gap: 40, angle: 0, x: 230, y: 260, opacity: 0.98, side: 'both' },
      cross: { name: 'Heritage Cross', width: 42, repeat: 1, gap: 40, angle: 0, x: 230, y: 215, opacity: 0.96, side: 'front' },
      'shoulder-yoke': { name: 'Shoulder Yoke', width: 40, height: 115, repeat: 1, gap: 40, angle: 0, x: 230, y: 152, opacity: 0.96, side: 'both' },
      waves: { name: 'Wave Ribbons', width: 24, height: 90, repeat: 4, gap: 60, angle: 0, x: 230, y: 260, opacity: 0.85, side: 'both' },
      checker: { name: 'Checkerboard', width: 38, repeat: 1, gap: 40, angle: 0, x: 230, y: 260, opacity: 0.92, side: 'both' },
      'camo-shards': { name: 'Geometric Shatter', width: 52, repeat: 1, gap: 40, angle: 0, x: 230, y: 260, opacity: 0.72, side: 'both' },
    };
    const p = presets[type] || presets['stripe-v'];
    const defaultLayerColor = getRelativeLuminance(ds.baseColor) > 0.4 ? '#1e293b' : '#e2b95b';
    const newLayer = sanitizeDesignLayer(
      {
        id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        type,
        target: 'torso',
        color: defaultLayerColor,
        opacity: p.opacity ?? 0.95,
        ...p,
      },
      ds.layers.length
    );

    rightTab = 'layers';
    store.updateDesignStudio((prev) => ({
      ...prev,
      toolMode: 'select',
      layers: [...prev.layers, newLayer],
      selectedLayerId: newLayer.id,
    }));
    render();
  }

  container.addEventListener('click', async (event) => {
    const rtab = event.target.closest('[data-ws-rtab]');
    if (rtab) {
      rightTab = rtab.dataset.wsRtab;
      render();
      return;
    }

    const addBtn = event.target.closest('[data-ws-add]');
    if (addBtn) {
      addLayerOfType(addBtn.dataset.wsAdd);
      return;
    }

    const bpBtn = event.target.closest('[data-ws-blueprint]');
    if (bpBtn) {
      const bp = WORKSPACE_BLUEPRINTS.find((b) => b.id === bpBtn.dataset.wsBlueprint);
      if (!bp) return;
      const mappedLayers = bp.layers.map((l, idx) =>
        sanitizeDesignLayer({ ...l, id: `bp-${Date.now()}-${idx}` }, idx)
      );
      store.updateDesignStudio((ds) => ({
        ...ds,
        designName: bp.name,
        baseColor: bp.baseColor,
        specs: {
          ...ds.specs,
          ...bp.specs,
          shades: sanitizeShadesMap(bp.specs.shades, {
            primary: bp.baseColor,
            collarCuff: bp.specs.collarCuffColor,
            sleeveCuff: bp.specs.sleeveCuffColor,
            sleeveColor: bp.specs.sleeveColor,
            accent: bp.specs.accentColor,
            text: store.getState().kitConfig.colors.text,
          }),
        },
        layers: mappedLayers,
        selectedLayerId: null,
      }));
      render();
      showToast(`Loaded "${bp.name}" blueprint`);
      return;
    }

    const loadSavedBtn = event.target.closest('[data-ws-load-saved]');
    if (loadSavedBtn) {
      const found = getSavedDesigns().find((d) => d.id === loadSavedBtn.dataset.wsLoadSaved);
      if (!found) return;
      store.updateDesignStudio((ds) => ({
        ...ds,
        designName: found.name,
        baseColor: found.baseColor,
        specs: found.specs ? { ...ds.specs, ...found.specs } : ds.specs,
        layers: found.layers.map((l, idx) => sanitizeDesignLayer(l, idx)),
        selectedLayerId: null,
      }));
      render();
      showToast(`Loaded "${found.name}"`);
      return;
    }

    const delSavedBtn = event.target.closest('[data-ws-del-saved]');
    if (delSavedBtn) {
      await onDeleteDesign(delSavedBtn.dataset.wsDelSaved);
      render();
      return;
    }

    const sideBtn = event.target.closest('[data-ws-side]');
    if (sideBtn) {
      store.updateDesignStudio((ds) => ({ ...ds, viewSide: sideBtn.dataset.wsSide }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
      return;
    }

    const specSportBtn = event.target.closest('[data-ws-spec-sport]');
    if (specSportBtn) {
      const sportId = specSportBtn.dataset.wsSpecSport;
      const sportMeta = SPORT_CATALOG.find((s) => s.id === sportId);
      if (!sportMeta) return;
      store.updateDesignStudio((ds) => ({
        ...ds,
        specs: {
          ...ds.specs,
          sport: sportMeta.id,
          sleeveLength: sportMeta.defaultSleeve,
          collar: sportMeta.defaultCollar,
          gkElbowPadding: sportMeta.id === 'football' ? ds.specs.gkElbowPadding : false,
        },
      }));
      if (sportMeta.showFrontNum !== undefined) {
        store.updateKit((draft) => {
          draft.writings.showFrontNumber = sportMeta.showFrontNum;
          return draft;
        });
      }
      render();
      showToast(`Switched to ${sportMeta.name} Jersey`);
      return;
    }

    const specRoleBtn = event.target.closest('[data-ws-spec-role]');
    if (specRoleBtn) {
      const role = specRoleBtn.dataset.wsSpecRole;
      store.updateDesignStudio((ds) => ({
        ...ds,
        specs: {
          ...ds.specs,
          role,
          sleeveLength: role === 'goalkeeper' ? 'long' : 'short',
          gkElbowPadding: role === 'goalkeeper',
        },
      }));
      render();
      return;
    }

    const specCollarBtn = event.target.closest('[data-ws-spec-collar]');
    if (specCollarBtn) {
      store.updateDesignStudio((ds) => ({
        ...ds,
        specs: { ...ds.specs, collar: specCollarBtn.dataset.wsSpecCollar },
      }));
      render();
      return;
    }

    const specSleeveBtn = event.target.closest('[data-ws-spec-sleeve]');
    if (specSleeveBtn) {
      store.updateDesignStudio((ds) => ({
        ...ds,
        specs: { ...ds.specs, sleeveLength: specSleeveBtn.dataset.wsSpecSleeve },
      }));
      render();
      return;
    }

    const opBtn = event.target.closest('[data-ws-layer-op]');
    if (opBtn) {
      event.stopPropagation();
      const op = opBtn.dataset.wsLayerOp;
      const id = opBtn.dataset.id;
      store.updateDesignStudio((ds) => {
        const layers = [...ds.layers];
        const idx = layers.findIndex((l) => l.id === id);
        if (idx === -1) return ds;
        if (op === 'del') {
          layers.splice(idx, 1);
          return {
            ...ds,
            layers,
            selectedLayerId: ds.selectedLayerId === id ? null : ds.selectedLayerId,
          };
        }
        if (op === 'del-front' || op === 'del-back') {
          const targetSide = op === 'del-front' ? 'front' : 'back';
          const nextLayers = removeLayersFromSide(layers, targetSide, id);
          return {
            ...ds,
            layers: nextLayers,
            selectedLayerId: nextLayers.some((l) => l.id === ds.selectedLayerId) ? ds.selectedLayerId : null,
          };
        }
        if (op === 'vis') {
          layers[idx] = { ...layers[idx], visible: !layers[idx].visible };
        } else if (op === 'up' && idx < layers.length - 1) {
          [layers[idx], layers[idx + 1]] = [layers[idx + 1], layers[idx]];
        } else if (op === 'down' && idx > 0) {
          [layers[idx], layers[idx - 1]] = [layers[idx - 1], layers[idx]];
        }
        return { ...ds, layers };
      });
      render();
      return;
    }

    const selRow = event.target.closest('[data-ws-select-layer]');
    if (selRow) {
      store.updateDesignStudio((ds) => ({ ...ds, selectedLayerId: selRow.dataset.wsSelectLayer }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
      return;
    }

    const add3Btn = event.target.closest('[data-shade-add3]');
    if (add3Btn) {
      applyShadeAction(add3Btn.dataset.shadeScope, add3Btn.dataset.shadeAdd3, 'add3', '', true);
      render();
      return;
    }

    const clear3Btn = event.target.closest('[data-shade-clear3]');
    if (clear3Btn) {
      applyShadeAction(clear3Btn.dataset.shadeScope, clear3Btn.dataset.shadeClear3, 'clear3', '', true);
      render();
      return;
    }

    const sizeStepBtn = event.target.closest('[data-size-step][data-size-scope="ws"]');
    if (sizeStepBtn) {
      const prop = sizeStepBtn.dataset.sizeStep;
      const delta = Number(sizeStepBtn.dataset.step) || 0;
      const min = Number(sizeStepBtn.dataset.min) || 10;
      const max = Number(sizeStepBtn.dataset.max) || 240;
      const cur = Number(store.getState().kitConfig.writings?.[prop]) || (prop === 'sponsorSize' ? 24 : 150);
      const nextVal = Math.round(Math.max(min, Math.min(max, cur + delta)));
      store.updateKit((draft) => {
        draft.writings[prop] = nextVal;
        return draft;
      });
      render();
      return;
    }

    const applyIdeaBtn = event.target.closest('[data-ws-apply-idea]');
    if (applyIdeaBtn && ideaState.result) {
      const matchId = applyIdeaBtn.dataset.wsApplyIdea;
      const found = ideaState.result.matches.find((m) => m.id === matchId);
      if (!found) return;
      ideaState.selectedMatchId = found.id;
      store.updateDesignStudio((ds) => ({
        ...ds,
        designName: found.title,
        baseColor: found.baseColor,
        specs: {
          ...ds.specs,
          ...found.specs,
        },
        layers: found.layers.map((l, idx) => sanitizeDesignLayer(l, idx)),
        selectedLayerId: null,
      }));
      store.updateKit((draft) => {
        draft.colors.text = found.textColor;
        draft.writings.showFrontNumber = Boolean(found.showFrontNumber);
        draft.shades = sanitizeShadesMap(
          { ...(draft.shades || {}), text: { mode: 'solid', color1: found.textColor, color2: found.textColor, color3: '' } },
          draft.colors
        );
        return draft;
      });
      render();
      showToast(`Applied "${found.title}" from your idea photo`);
      return;
    }

    const actBtn = event.target.closest('[data-ws-action]');
    if (!actBtn) return;
    const action = actBtn.dataset.wsAction;

    if (action === 'undo') {
      if (store.undoDesign()) {
        render();
        showToast('Undid last change');
      }
    } else if (action === 'redo') {
      if (store.redoDesign()) {
        render();
        showToast('Redid change');
      }
    } else if (action === 'set-tool') {
      store.updateDesignStudio((ds) => ({ ...ds, toolMode: actBtn.dataset.value }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
    } else if (action === 'toggle-guides') {
      store.updateDesignStudio((ds) => ({ ...ds, showGuides: !ds.showGuides }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
    } else if (action === 'toggle-shorts') {
      store.updateDesignStudio((ds) => ({ ...ds, showFullKitPreview: !ds.showFullKitPreview }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
    } else if (action === 'toggle-preview') {
      store.updateDesignStudio((ds) => ({ ...ds, showWritingsPreview: !ds.showWritingsPreview }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
    } else if (action === 'clear-layers') {
      if (store.getState().designStudio.layers.length === 0) return;
      store.updateDesignStudio((ds) => ({ ...ds, layers: [], selectedLayerId: null }));
      render();
      showToast('Shapes cleared (Undo available)');
    } else if (action === 'clear-layers-front') {
      const next = removeLayersFromSide(store.getState().designStudio.layers, 'front');
      if (JSON.stringify(next) === JSON.stringify(store.getState().designStudio.layers)) {
        showToast('No Front shapes to delete');
        return;
      }
      store.updateDesignStudio((ds) => ({
        ...ds,
        layers: next,
        selectedLayerId: next.some((l) => l.id === ds.selectedLayerId) ? ds.selectedLayerId : null,
      }));
      render();
      showToast('Deleted Front shapes only (Back kept, Undo available)');
    } else if (action === 'clear-layers-back') {
      const next = removeLayersFromSide(store.getState().designStudio.layers, 'back');
      if (JSON.stringify(next) === JSON.stringify(store.getState().designStudio.layers)) {
        showToast('No Back shapes to delete');
        return;
      }
      store.updateDesignStudio((ds) => ({
        ...ds,
        layers: next,
        selectedLayerId: next.some((l) => l.id === ds.selectedLayerId) ? ds.selectedLayerId : null,
      }));
      render();
      showToast('Deleted Back shapes only (Front kept, Undo available)');
    } else if (action === 'center-layer') {
      store.updateDesignStudio((ds) => ({
        ...ds,
        layers: ds.layers.map((l) => (l.id === ds.selectedLayerId ? { ...l, x: 230 } : l)),
      }));
      render();
    } else if (action === 'mirror-layer') {
      store.updateDesignStudio((ds) => {
        const src = ds.layers.find((l) => l.id === ds.selectedLayerId);
        if (!src || src.type === 'freehand') return ds;
        const mirrored = {
          ...src,
          id: `layer-${Date.now()}`,
          name: `${src.name} Mirror`,
          x: Math.max(40, Math.min(420, 460 - src.x)),
          angle: -src.angle,
        };
        return { ...ds, layers: [...ds.layers, mirrored], selectedLayerId: mirrored.id };
      });
      render();
      showToast('Added mirrored layer');
    } else if (action === 'duplicate-layer') {
      store.updateDesignStudio((ds) => {
        const src = ds.layers.find((l) => l.id === ds.selectedLayerId);
        if (!src) return ds;
        const copy = {
          ...src,
          id: `layer-${Date.now()}`,
          name: `${src.name} Copy`,
          x: Math.min(400, src.x + 18),
          y: Math.min(460, src.y + 18),
        };
        return { ...ds, layers: [...ds.layers, copy], selectedLayerId: copy.id };
      });
      render();
    } else if (action === 'clear-writings-front') {
      store.updateKit((draft) => ({
        ...draft,
        writings: {
          ...draft.writings,
          sponsorText: '',
          sponsorSubtext: '',
          customSponsorImage: '',
          showSponsor: false,
          showFrontNumber: false,
          jockTagText: '',
        },
        crest: {
          ...draft.crest,
          enabled: false,
        },
      }));
      render();
      showToast('Deleted Front sponsor, chest # and crest (Back kept)');
    } else if (action === 'clear-writings-back') {
      store.updateKit((draft) => ({
        ...draft,
        writings: {
          ...draft.writings,
          playerName: '',
          playerNumber: '',
          clubName: '',
          collarMotto: '',
        },
      }));
      render();
      showToast('Deleted Back name, # and club text (Front kept)');
    } else if (action === 'clear-writings') {
      store.updateKit((draft) => ({
        ...draft,
        writings: {
          ...draft.writings,
          clubName: '',
          playerName: '',
          playerNumber: '',
          sponsorText: '',
          sponsorSubtext: '',
          collarMotto: '',
          sleeveText: '',
          jockTagText: '',
        },
      }));
      render();
      showToast('Cleared all shirt writings');
    } else if (action === 'open-shade-tab') {
      rightTab = 'specs';
      render();
    } else if (action === 'open-idea-tab') {
      rightTab = 'idea';
      render();
    } else if (action === 'center-number') {
      store.updateKit((draft) => ({
        ...draft,
        writings: {
          ...draft.writings,
          backNumberX: 230,
          backNameX: 230,
          frontNumberX: 230,
          sponsorX: 230,
        },
      }));
      render();
      showToast('Centered numbers, name & sponsor');
    } else if (action === 'reset-text-pos') {
      store.updateKit((draft) => ({
        ...draft,
        writings: {
          ...draft.writings,
          backNumberX: 230,
          backNumberY: 308,
          backNumberSize: 150,
          backNameX: 230,
          backNameY: 138,
          backNameSize: 25,
          nameCurve: 26,
          archPlayerName: true,
          letterSpacing: 2,
          frontNumberX: 230,
          frontNumberY: 182,
          frontNumberSize: 30,
          sponsorSize: 0,
          sponsorX: 230,
          sponsorY: 244,
        },
      }));
      render();
      showToast('Reset writing positions');
    } else if (action === 'auto-text-contrast') {
      const base = store.getState().designStudio.baseColor;
      const darkRatio = getContrastRatio(base, '#181b1f');
      const lightRatio = getContrastRatio(base, '#ffffff');
      const best = lightRatio >= darkRatio ? '#ffffff' : '#181b1f';
      store.updateKit((draft) => {
        draft.colors.text = best;
        draft.shades = sanitizeShadesMap(
          { ...(draft.shades || {}), text: { mode: 'solid', color1: best, color2: best, color3: '' } },
          draft.colors
        );
        return draft;
      });
      render();
    } else if (action === 'clear-crest-img') {
      store.updateKit((draft) => {
        draft.crest.customCrestImage = '';
        return draft;
      });
      render();
    } else if (action === 'clear-sponsor-img') {
      store.updateKit((draft) => {
        draft.writings.customSponsorImage = '';
        return draft;
      });
      render();
    } else if (action === 'clear-sleeve-img') {
      store.updateKit((draft) => {
        draft.writings.customSleeveImage = '';
        return draft;
      });
      render();
    } else if (action === 'save-design') {
      await onSaveDesign();
      render();
    } else if (action === 'go-order-from-ws') {
      store.setUi({ workspace: 'order-space' });
    }
  });

  container.addEventListener('change', async (event) => {
    const target = event.target;

    if (target.matches('[data-ws-zoom]')) {
      store.updateDesignStudio((ds) => ({ ...ds, zoom: Number(target.value) || 1 }), {
        recordHistory: false,
        syncToKit: false,
      });
      render();
      return;
    }

    if (target.matches('[data-ws-spec-toggle]')) {
      const key = target.dataset.wsSpecToggle;
      store.updateDesignStudio((ds) => ({
        ...ds,
        specs: { ...ds.specs, [key]: target.checked },
      }));
      render();
      return;
    }

    if (target.matches('[data-ws-spec-select="fabricWeave"]')) {
      store.updateDesignStudio((ds) => ({
        ...ds,
        specs: { ...ds.specs, fabricWeave: target.value },
      }));
      render();
      return;
    }

    if (target.matches('[data-ws-prop="target"], [data-ws-prop="side"], [data-ws-prop="style"]')) {
      const key = target.dataset.wsProp;
      store.updateDesignStudio((ds) => ({
        ...ds,
        layers: ds.layers.map((l) => (l.id === ds.selectedLayerId ? { ...l, [key]: target.value } : l)),
      }));
      render();
      return;
    }

    if (target.matches('[data-size-input][data-size-scope="ws"]')) {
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
      render();
      return;
    }

    if (target.matches('[data-ws-writing-select]')) {
      const key = target.dataset.wsWritingSelect;
      store.updateKit((draft) => {
        draft.writings[key] = target.value;
        return draft;
      });
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-shade-mode]')) {
      const segKey = target.dataset.shadeMode;
      const scope = target.dataset.shadeScope;
      applyShadeAction(scope, segKey, 'mode', target.value, scope !== 'ws-kit');
      render();
      return;
    }

    if (target.matches('[data-ws-wtoggle]')) {
      const key = target.dataset.wsWtoggle;
      store.updateKit((draft) => {
        draft.writings[key] = target.checked;
        return draft;
      });
      if (key === 'showNumberOutline' || key === 'showFrontNumber') {
        render();
      } else {
        refreshCanvasOnly();
      }
      return;
    }

    if (target.matches('[data-ws-crest-enabled]')) {
      store.updateKit((draft) => {
        draft.crest.enabled = target.checked;
        return draft;
      });
      render();
      return;
    }

    if (target.matches('[data-ws-crest-select]')) {
      const key = target.dataset.wsCrestSelect;
      store.updateKit((draft) => {
        draft.crest[key] = target.value;
        return draft;
      });
      render();
      return;
    }

    if (target.matches('[data-idea-sport]')) {
      ideaState.preferredSport = target.value;
      if (ideaState.pixels) {
        ideaState.result = analyzeIdeaPixels({
          pixels: ideaState.pixels,
          width: ideaState.width,
          height: ideaState.height,
          hintText: `${ideaState.hintText} ${ideaState.fileName}`,
          preferredSport: ideaState.preferredSport,
        });
      }
      render();
      return;
    }

    if (target.matches('[data-idea-hint]')) {
      ideaState.hintText = target.value;
      if (ideaState.pixels) {
        ideaState.result = analyzeIdeaPixels({
          pixels: ideaState.pixels,
          width: ideaState.width,
          height: ideaState.height,
          hintText: `${ideaState.hintText} ${ideaState.fileName}`,
          preferredSport: ideaState.preferredSport,
        });
        render();
      }
      return;
    }

    if (target.matches('[data-ws-upload]')) {
      const kind = target.dataset.wsUpload;
      const file = target.files?.[0];
      if (!file) return;
      if (kind === 'idea-photo') {
        try {
          const analyzed = await analyzeUploadedIdeaPhoto(file, {
            hintText: ideaState.hintText,
            preferredSport: ideaState.preferredSport,
          });
          ideaState.previewUrl = analyzed.previewUrl;
          ideaState.fileName = analyzed.fileName;
          ideaState.pixels = analyzed.pixels;
          ideaState.width = analyzed.width;
          ideaState.height = analyzed.height;
          ideaState.result = analyzed;
          ideaState.selectedMatchId = analyzed.matches[0]?.id || '';
          rightTab = 'idea';
          render();
          showToast(`Found ${analyzed.matches.length} jerseys similar to your idea!`);
        } catch (err) {
          showToast(err.message || 'Could not analyze idea photo');
        }
        return;
      }
      try {
        const dataUrl = await readImageFileAsDataUrl(file);
        store.updateKit((draft) => {
          if (kind === 'crest') {
            draft.crest.enabled = true;
            draft.crest.customCrestImage = dataUrl;
          } else if (kind === 'sponsor') {
            draft.writings.showSponsor = true;
            draft.writings.customSponsorImage = dataUrl;
          } else if (kind === 'sleeve') {
            draft.writings.showSleevePatch = true;
            draft.writings.customSleeveImage = dataUrl;
          }
          return draft;
        });
        render();
        showToast(`Uploaded your ${kind} logo`);
      } catch (err) {
        showToast(err.message || 'Could not upload logo');
      }
      return;
    }

    if (
      pendingSliderSnapshot &&
      (target.matches('[data-ws-range]') ||
        target.matches('[data-ws-prop="color"]') ||
        target.matches('[data-ws-basecolor]') ||
        target.matches('[data-ws-spec-color]') ||
        target.matches('[data-shade-stop][data-shade-scope="ws-spec"]') ||
        target.matches('[data-shade-stop][data-shade-scope="ws-layer"]'))
    ) {
      store.pushDesignSnapshot(pendingSliderSnapshot);
      pendingSliderSnapshot = null;
      render();
      return;
    }

    if (target.matches('[data-ws-kitcolor], [data-shade-stop][data-shade-scope="ws-kit"]')) {
      render();
    }
  });

  const DRAG_KIT_ITEMS = {
    crest: { root: 'crest', xKey: 'x', yKey: 'y', minX: 140, maxX: 320, minY: 110, maxY: 260, snap: false },
    sponsor: { root: 'writings', xKey: 'sponsorX', yKey: 'sponsorY', minX: 120, maxX: 340, minY: 130, maxY: 420, snap: true },
    'back-number': { root: 'writings', xKey: 'backNumberX', yKey: 'backNumberY', minX: 145, maxX: 315, minY: 175, maxY: 415, snap: true },
    'back-name': { root: 'writings', xKey: 'backNameX', yKey: 'backNameY', minX: 150, maxX: 310, minY: 92, maxY: 230, snap: true },
    'front-number': { root: 'writings', xKey: 'frontNumberX', yKey: 'frontNumberY', minX: 145, maxX: 315, minY: 118, maxY: 340, snap: true },
  };

  container.addEventListener('pointerdown', (event) => {
    if (
      event.target.matches('[data-ws-range]') ||
      event.target.matches('[data-ws-prop="color"]') ||
      event.target.matches('[data-ws-basecolor]') ||
      event.target.matches('[data-ws-spec-color]') ||
      event.target.matches('[data-ws-kitcolor]') ||
      event.target.matches('[data-shade-stop][data-shade-scope="ws-spec"]') ||
      event.target.matches('[data-shade-stop][data-shade-scope="ws-layer"]')
    ) {
      pendingSliderSnapshot = store.createDesignSnapshot();
    }

    const mount = event.target.closest('.ws-canvas-mount');
    if (!mount) return;
    const svg = mount.querySelector('svg');
    if (!svg) return;
    const boardInner = container.querySelector('#ws-board-inner');

    const state = store.getState();
    const ds = state.designStudio;
    const pt = clientToSvgCoords(svg, event.clientX, event.clientY);
    const canvasSide = mount.dataset.canvasSide || 'front';

    if (ds.toolMode === 'draw') {
      const beforeSnap = store.createDesignSnapshot();
      const strokeId = `stroke-${Date.now()}`;
      const newLayer = sanitizeDesignLayer(
        {
          id: strokeId,
          name: `Brush Stroke ${ds.layers.length + 1}`,
          type: 'freehand',
          target: 'both',
          side: ds.viewSide === 'dual' ? canvasSide : 'both',
          color: ds.brushColor,
          width: ds.brushWidth,
          points: [pt],
          visible: true,
        },
        ds.layers.length
      );
      store.updateDesignStudio(
        (prev) => ({
          ...prev,
          layers: [...prev.layers, newLayer],
          selectedLayerId: strokeId,
        }),
        { recordHistory: false }
      );
      dragState = { mode: 'draw', layerId: strokeId, canvasSide, beforeSnap };
      boardInner?.setPointerCapture?.(event.pointerId);
      refreshCanvasOnly();
      return;
    }

    const hitResize = event.target.closest('[data-resize-item]');
    if (hitResize) {
      const itemType = hitResize.dataset.resizeItem;
      const isFront = itemType === 'front-number';
      const sizeKey = isFront ? 'frontNumberSize' : 'backNumberSize';
      const minSize = isFront ? 12 : 28;
      const maxSize = isFront ? 110 : 240;
      const curSize = Number(state.kitConfig.writings?.[sizeKey]) || (isFront ? 30 : 150);
      dragState = {
        mode: 'resize-kit-item',
        sizeKey,
        minSize,
        maxSize,
        canvasSide,
        startMouse: pt,
        startSize: curSize,
        moved: false,
      };
      boardInner?.setPointerCapture?.(event.pointerId);
      return;
    }

    // 1. Check if user grabbed a pattern design layer on the shirt
    const hitLayer = event.target.closest('[data-layer-id]');
    if (hitLayer) {
      const layer = ds.layers.find((l) => l.id === hitLayer.dataset.layerId);
      if (!layer) return;
      const beforeSnap = store.createDesignSnapshot();
      store.updateDesignStudio((prev) => ({ ...prev, selectedLayerId: layer.id }), {
        recordHistory: false,
        syncToKit: false,
      });
      dragState = {
        mode: 'move-layer',
        layerId: layer.id,
        canvasSide,
        startMouse: pt,
        startPos: { x: layer.x, y: layer.y },
        startPoints: Array.isArray(layer.points) ? layer.points.map((p) => ({ ...p })) : [],
        beforeSnap,
        moved: false,
      };
      boardInner?.setPointerCapture?.(event.pointerId);
      refreshCanvasOnly();
      return;
    }

    // 2. Check if user grabbed Crest, Sponsor, Back Number, Back Name, or Front Number
    const hitItem = event.target.closest('[data-drag-item]');
    if (hitItem) {
      const itemType = hitItem.dataset.dragItem;
      const spec = DRAG_KIT_ITEMS[itemType];
      if (!spec) return;
      const k = state.kitConfig;
      const sourceObj = k[spec.root] || {};
      dragState = {
        mode: 'move-kit-item',
        itemType,
        spec,
        canvasSide,
        startMouse: pt,
        startPos: {
          x: Number(sourceObj[spec.xKey]) || 230,
          y: Number(sourceObj[spec.yKey]) || 240,
        },
        moved: false,
      };
      boardInner?.setPointerCapture?.(event.pointerId);
      return;
    }

    if (ds.selectedLayerId) {
      store.updateDesignStudio((prev) => ({ ...prev, selectedLayerId: null }), {
        recordHistory: false,
        syncToKit: false,
      });
      refreshCanvasOnly();
    } else if (dragState.mode === 'resize-kit-item') {
      const delta = Math.round((dx + dy) * 0.75);
      const nextSize = Math.round(
        Math.max(dragState.minSize, Math.min(dragState.maxSize, dragState.startSize + delta))
      );
      store.updateKit((draft) => {
        draft.writings[dragState.sizeKey] = nextSize;
        return draft;
      });
      const rEl = container.querySelector(`[data-size-scope="ws"][data-size-range="${dragState.sizeKey}"]`);
      if (rEl) rEl.value = String(nextSize);
      const nEl = container.querySelector(`[data-size-scope="ws"][data-size-input="${dragState.sizeKey}"]`);
      if (nEl) nEl.value = String(nextSize);
      refreshCanvasOnly();
    }
  });

  container.addEventListener('pointermove', (event) => {
    if (!dragState) return;
    const liveSvg = container.querySelector(`[data-canvas-side="${dragState.canvasSide}"] svg`);
    if (!liveSvg) return;
    const pt = clientToSvgCoords(liveSvg, event.clientX, event.clientY);

    if (dragState.mode === 'draw') {
      store.updateDesignStudio(
        (ds) => ({
          ...ds,
          layers: ds.layers.map((l) => {
            if (l.id !== dragState.layerId) return l;
            const prevPts = l.points || [];
            const last = prevPts[prevPts.length - 1];
            if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 4) return l;
            return { ...l, points: [...prevPts, pt] };
          }),
        }),
        { recordHistory: false }
      );
      refreshCanvasOnly();
      return;
    }

    const dx = pt.x - dragState.startMouse.x;
    const dy = pt.y - dragState.startMouse.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) dragState.moved = true;

    if (dragState.mode === 'move-layer') {
      const snapOn = store.getState().designStudio.snapToCenter;
      let nextX = Math.round(Math.max(40, Math.min(420, dragState.startPos.x + dx)));
      if (snapOn && Math.abs(nextX - 230) <= 8) nextX = 230;
      const nextY = Math.round(Math.max(40, Math.min(480, dragState.startPos.y + dy)));

      store.updateDesignStudio(
        (ds) => ({
          ...ds,
          layers: ds.layers.map((l) => {
            if (l.id !== dragState.layerId) return l;
            if (l.type === 'freehand' && dragState.startPoints.length > 0) {
              return {
                ...l,
                points: dragState.startPoints.map((p) => ({
                  x: Math.round(Math.max(20, Math.min(440, p.x + dx)) * 10) / 10,
                  y: Math.round(Math.max(30, Math.min(495, p.y + dy)) * 10) / 10,
                })),
              };
            }
            return { ...l, x: nextX, y: nextY };
          }),
        }),
        { recordHistory: false }
      );
      refreshCanvasOnly();
      return;
    }

    if (dragState.mode === 'move-kit-item') {
      const { spec } = dragState;
      const snapOn = store.getState().designStudio.snapToCenter;
      let nextX = Math.round(Math.max(spec.minX, Math.min(spec.maxX, dragState.startPos.x + dx)));
      if (spec.snap && snapOn && Math.abs(nextX - 230) <= 8) nextX = 230;
      const nextY = Math.round(Math.max(spec.minY, Math.min(spec.maxY, dragState.startPos.y + dy)));
      store.updateKit((draft) => {
        draft[spec.root][spec.xKey] = nextX;
        draft[spec.root][spec.yKey] = nextY;
        return draft;
      });
      const rx = container.querySelector(`[data-ws-wrange="${spec.xKey}"]`);
      if (rx) rx.value = String(nextX);
      const vx = container.querySelector(`[data-ws-wval="${spec.xKey}"]`);
      if (vx) vx.textContent = String(nextX);
      const ry = container.querySelector(`[data-ws-wrange="${spec.yKey}"]`);
      if (ry) ry.value = String(nextY);
      const vy = container.querySelector(`[data-ws-wval="${spec.yKey}"]`);
      if (vy) vy.textContent = String(nextY);
      refreshCanvasOnly();
    } else if (dragState.mode === 'resize-kit-item') {
      const delta = Math.round((dx + dy) * 0.75);
      const nextSize = Math.round(
        Math.max(dragState.minSize, Math.min(dragState.maxSize, dragState.startSize + delta))
      );
      store.updateKit((draft) => {
        draft.writings[dragState.sizeKey] = nextSize;
        return draft;
      });
      const rEl = container.querySelector(`[data-size-scope="ws"][data-size-range="${dragState.sizeKey}"]`);
      if (rEl) rEl.value = String(nextSize);
      const nEl = container.querySelector(`[data-size-scope="ws"][data-size-input="${dragState.sizeKey}"]`);
      if (nEl) nEl.value = String(nextSize);
      refreshCanvasOnly();
    }
  });

  const finishPointer = (event) => {
    if (!dragState) return;
    const boardInner = container.querySelector('#ws-board-inner');
    try {
      boardInner?.releasePointerCapture?.(event.pointerId);
    } catch {
      // Ignore if pointer wasn't captured
    }
    if (dragState.mode === 'draw' || (dragState.mode === 'move-layer' && dragState.moved)) {
      store.pushDesignSnapshot(dragState.beforeSnap);
    }
    dragState = null;
    render();
  };

  container.addEventListener('pointerup', finishPointer);
  container.addEventListener('pointercancel', finishPointer);

  container.addEventListener('input', (event) => {
    const target = event.target;

    if (target.matches('[data-shade-stop]')) {
      const scope = target.dataset.shadeScope;
      const segKey = target.dataset.shadeSeg;
      const stopKey = target.dataset.shadeStop;
      applyShadeAction(scope, segKey, stopKey, target.value, false);
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-idea-hint]')) {
      ideaState.hintText = target.value;
      return;
    }

    if (target.matches('[data-size-range][data-size-scope="ws"]')) {
      const prop = target.dataset.sizeRange;
      const numVal = Number(target.value);
      const numEl = container.querySelector(`[data-size-scope="ws"][data-size-input="${prop}"]`);
      if (numEl) numEl.value = String(numVal);
      store.updateKit((draft) => {
        draft.writings[prop] = numVal;
        return draft;
      });
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-size-input][data-size-scope="ws"]')) {
      const prop = target.dataset.sizeInput;
      const raw = Number(target.value);
      if (!Number.isFinite(raw) || raw <= 0) return;
      const min = Number(target.min) || 10;
      const max = Number(target.max) || 240;
      const clamped = Math.round(Math.max(min, Math.min(max, raw)));
      const rangeEl = container.querySelector(`[data-size-scope="ws"][data-size-range="${prop}"]`);
      if (rangeEl) rangeEl.value = String(clamped);
      store.updateKit((draft) => {
        draft.writings[prop] = clamped;
        return draft;
      });
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-writing]')) {
      const key = target.dataset.wsWriting;
      let val = target.value;
      if (key === 'playerNumber') {
        val = val.replace(/[^0-9]/g, '').slice(0, 2);
        target.value = val;
      }
      store.updateKit((draft) => {
        draft.writings[key] = val;
        return draft;
      });
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-wrange]')) {
      const prop = target.dataset.wsWrange;
      const numVal = Number(target.value);
      const valEl = container.querySelector(`[data-ws-wval="${prop}"]`);
      if (valEl) {
        if (prop === 'backNumberSize' || prop === 'backNameSize' || prop === 'frontNumberSize' || prop === 'numberOutlineWidth') {
          valEl.textContent = `${numVal}px`;
        } else {
          valEl.textContent = String(numVal);
        }
      }
      store.updateKit((draft) => {
        draft.writings[prop] = numVal;
        if (prop === 'nameCurve') {
          draft.writings.archPlayerName = numVal !== 0;
        }
        return draft;
      });
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-kitcolor]')) {
      const key = target.dataset.wsKitcolor;
      const val = normalizeHexColor(target.value);
      container.querySelectorAll(`[data-ws-kitcolor="${key}"]`).forEach((el) => {
        if (el !== target) el.value = val;
      });
      store.updateKit((draft) => {
        draft.colors[key] = val;
        if (key === 'text') {
          draft.shades = sanitizeShadesMap(
            {
              ...(draft.shades || {}),
              text: { ...(draft.shades?.text || {}), color1: val },
            },
            draft.colors
          );
        }
        return draft;
      });
      if (key === 'text') {
        const textShade = store.getState().kitConfig.shades?.text;
        if (textShade) syncShadePreviewDom('ws-kit', 'text', textShade, val);
      }
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-crest-text="monogram"]')) {
      store.updateKit((draft) => {
        draft.crest.monogram = target.value.toUpperCase();
        return draft;
      });
      const prevBox = container.querySelector('.crest-preview-box');
      if (prevBox) {
        const cr = store.getState().kitConfig.crest;
        prevBox.innerHTML = `<svg viewBox="0 0 80 86" width="60" height="64">${renderCrestSvg(
          'ws-crest-prev',
          { ...cr, enabled: true },
          40,
          46,
          1.12
        )}</svg>`;
      }
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-crest-color]')) {
      const key = target.dataset.wsCrestColor;
      const val = normalizeHexColor(target.value);
      store.updateKit((draft) => {
        draft.crest[key] = val;
        return draft;
      });
      const prevBox = container.querySelector('.crest-preview-box');
      if (prevBox) {
        const cr = store.getState().kitConfig.crest;
        prevBox.innerHTML = `<svg viewBox="0 0 80 86" width="60" height="64">${renderCrestSvg(
          'ws-crest-prev',
          { ...cr, enabled: true },
          40,
          46,
          1.12
        )}</svg>`;
      }
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-basecolor]')) {
      const val = normalizeHexColor(target.value);
      applyShadeAction('ws-spec', 'primary', 'color1', val, false);
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-spec-color]')) {
      const key = target.dataset.wsSpecColor;
      const val = normalizeHexColor(target.value);
      const segForKey = Object.entries(SPEC_SEG_COLOR_FIELD).find(([, f]) => f === key)?.[0];
      if (segForKey) {
        applyShadeAction('ws-spec', segForKey, 'color1', val, false);
      } else {
        container.querySelectorAll(`[data-ws-spec-color="${key}"]`).forEach((el) => {
          if (el !== target) el.value = val;
        });
        store.updateDesignStudio(
          (ds) => ({ ...ds, specs: { ...ds.specs, [key]: val } }),
          { recordHistory: false }
        );
      }
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-brush="color"]')) {
      store.updateDesignStudio((ds) => ({ ...ds, brushColor: normalizeHexColor(target.value) }), {
        recordHistory: false,
        syncToKit: false,
      });
      return;
    }

    if (target.matches('[data-ws-brush="width"]')) {
      store.updateDesignStudio((ds) => ({ ...ds, brushWidth: Number(target.value) || 16 }), {
        recordHistory: false,
        syncToKit: false,
      });
      return;
    }

    if (target.matches('[data-ws-meta]')) {
      const key = target.dataset.wsMeta;
      store.updateDesignStudio((ds) => ({ ...ds, [key]: target.value }), {
        recordHistory: false,
      });
      return;
    }

    if (target.matches('[data-ws-prop="name"]')) {
      store.updateDesignStudio(
        (ds) => ({
          ...ds,
          layers: ds.layers.map((l) => (l.id === ds.selectedLayerId ? { ...l, name: target.value } : l)),
        }),
        { recordHistory: false }
      );
      return;
    }

    if (target.matches('[data-ws-prop="color"]')) {
      const val = normalizeHexColor(target.value);
      const hexEl = container.querySelector('#ws-layer-hex');
      if (hexEl) hexEl.textContent = val.toUpperCase();
      store.updateDesignStudio(
        (ds) => ({
          ...ds,
          layers: ds.layers.map((l) => (l.id === ds.selectedLayerId ? { ...l, color: val } : l)),
        }),
        { recordHistory: false }
      );
      refreshCanvasOnly();
      return;
    }

    if (target.matches('[data-ws-range]')) {
      const prop = target.dataset.wsRange;
      const numVal = Number(target.value);
      const valEl = container.querySelector(`[data-ws-val="${prop}"]`);
      if (valEl) {
        if (prop === 'opacity') valEl.textContent = `${Math.round(numVal * 100)}%`;
        else if (prop === 'angle') valEl.innerHTML = `${numVal}&deg;`;
        else if (prop === 'repeat') valEl.textContent = String(numVal);
        else valEl.textContent = `${numVal}px`;
      }
      store.updateDesignStudio(
        (ds) => ({
          ...ds,
          layers: ds.layers.map((l) => (l.id === ds.selectedLayerId ? { ...l, [prop]: numVal } : l)),
        }),
        { recordHistory: false }
      );
      refreshCanvasOnly();
    } else if (dragState.mode === 'resize-kit-item') {
      const delta = Math.round((dx + dy) * 0.75);
      const nextSize = Math.round(
        Math.max(dragState.minSize, Math.min(dragState.maxSize, dragState.startSize + delta))
      );
      store.updateKit((draft) => {
        draft.writings[dragState.sizeKey] = nextSize;
        return draft;
      });
      const rEl = container.querySelector(`[data-size-scope="ws"][data-size-range="${dragState.sizeKey}"]`);
      if (rEl) rEl.value = String(nextSize);
      const nEl = container.querySelector(`[data-size-scope="ws"][data-size-input="${dragState.sizeKey}"]`);
      if (nEl) nEl.value = String(nextSize);
      refreshCanvasOnly();
    }
  });

  return {
    render,
    openWritingsTab() {
      rightTab = 'writings';
      render();
    },
  };
}
