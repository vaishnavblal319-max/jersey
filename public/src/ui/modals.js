import { escapeXml } from '../validation.js';
import { renderJerseySvg } from '../jerseySvg.js';
import { COLLAR_CATALOG, PATTERN_CATALOG } from '../state.js';
import { shadeLabelSummary, shadeSwatchCss } from './shadeControls.js';

function lookupLabel(list, id) {
  return list.find((item) => item.id === id)?.name || id;
}

export function renderTechPackHtml(order) {
  const cfg = order.kitConfig;
  const frontSvg = renderJerseySvg(cfg, { side: 'front', uid: 'tp-front', interactive: false });
  const backSvg = renderJerseySvg(cfg, { side: 'back', uid: 'tp-back', interactive: false });
  const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleString() : 'Just now';

  const colorEntries = [
    ['Shirt Base', cfg.shades?.primary, cfg.colors.primary],
    ['Pattern', cfg.shades?.secondary, cfg.colors.secondary],
    ['Hand Edge / Cuff', cfg.shades?.sleeveCuff, cfg.colors.sleeveCuff || cfg.colors.collarCuff],
    ['Collar', cfg.shades?.collarCuff, cfg.colors.collarCuff],
    ['Trim', cfg.shades?.accent, cfg.colors.accent],
    ['Writings/Num', cfg.shades?.text, cfg.colors.text],
  ];

  const patternLabel =
    cfg.pattern === 'custom-structure'
      ? `${cfg.customDesignName || 'Custom Design Structure'} (${(cfg.customDesignLayers || []).length} layers)`
      : lookupLabel(PATTERN_CATALOG, cfg.pattern);

  return `
    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
      <div>
        <div style="font-size:1.05rem; font-weight:800;">${escapeXml(order.clubName)} — ${escapeXml(order.id)}</div>
        <div style="font-size:0.78rem; color:var(--ink-secondary);">Submitted by ${escapeXml(order.customerName)} (${escapeXml(order.customerEmail)}) &bull; ${escapeXml(dateStr)}</div>
      </div>
      <span class="stage-pill-status ${cfg.role === 'goalkeeper' ? 'is-gk' : ''}">${order.totalUnits} Jerseys &bull; ${escapeXml(cfg.role.toUpperCase())}</span>
    </div>

    <div class="techpack-previews">
      <div>${frontSvg}</div>
      <div>${backSvg}</div>
    </div>

    <div class="spec-grid">
      <div class="spec-box">
        <strong>Garment &amp; Cut</strong>
        Role: ${escapeXml(cfg.role)} (${escapeXml(cfg.kitSlot)})<br />
        Design: ${escapeXml(patternLabel)}<br />
        Collar: ${escapeXml(lookupLabel(COLLAR_CATALOG, cfg.collar))}<br />
        Sleeve: ${escapeXml(cfg.sleeveLength)} &bull; Cut: ${escapeXml(cfg.fit)}
        ${cfg.features.gkElbowPadding ? '<br />GK Padded Elbows: Enabled' : ''}
      </div>
      <div class="spec-box">
        <strong>Writings &amp; Sponsor</strong>
        Sponsor: ${cfg.writings.showSponsor ? escapeXml(cfg.writings.sponsorText || 'Custom Logo') : 'None'}<br />
        Neck Motto: ${escapeXml(cfg.writings.collarMotto || '—')}<br />
        Sleeve Patch: ${cfg.writings.showSleevePatch ? escapeXml(cfg.writings.sleeveText || '—') : 'None'}<br />
        Typography: ${escapeXml(cfg.writings.numberFont)}
      </div>
    </div>

    <div class="spec-box">
      <strong>Color Specification</strong>
      <div class="swatch-summary" style="margin-top:6px;">
        ${colorEntries
          .map(
            ([name, shade, hex]) => `
          <span class="swatch-chip">
            <span class="swatch-box" style="background:${shadeSwatchCss(shade, hex)}"></span>
            <span>${name}: <code>${escapeXml(shadeLabelSummary(shade, hex))}</code></span>
          </span>`
          )
          .join('')}
      </div>
    </div>

    <div>
      <strong style="font-size:0.76rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--ink-secondary);">Squad Roster Breakdown</strong>
      <table class="spec-table" style="margin-top:8px;">
        <thead>
          <tr>
            <th>#</th>
            <th>Position</th>
            <th>Back Name</th>
            <th>Number</th>
            <th>Size</th>
            <th>Sleeve</th>
            <th>Qty</th>
          </tr>
        </thead>
        <tbody>
          ${order.items
            .map(
              (item, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${escapeXml(item.role)}</td>
              <td>${escapeXml(item.playerName || '—')}</td>
              <td>${escapeXml(item.playerNumber || '—')}</td>
              <td>${escapeXml(item.size)}</td>
              <td>${escapeXml(item.sleeveLength)}</td>
              <td>${item.quantity}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    ${
      order.deliveryNotes
        ? `<div class="spec-box"><strong>Production / Delivery Notes</strong>${escapeXml(order.deliveryNotes)}</div>`
        : ''
    }
  `;
}

export function renderOrdersListHtml(orders) {
  if (!orders.length) {
    return `
      <div class="spec-box" style="text-align:center; padding:32px 16px;">
        <strong style="font-size:0.95rem; color:var(--ink-primary);">No kit orders sent yet</strong>
        <p style="margin:6px 0 0; color:var(--ink-secondary);">Once you fill out your team details and submit an order, it will appear here so you can reprint or reload the kit anytime.</p>
      </div>
    `;
  }

  return orders
    .map((ord) => {
      const dateStr = ord.createdAt ? new Date(ord.createdAt).toLocaleString() : '';
      return `
        <div class="orders-card">
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:52px; flex-shrink:0;">
              ${renderJerseySvg(ord.kitConfig, { side: 'front', uid: `ord-${ord.id}`, interactive: false, showHanger: false })}
            </div>
            <div>
              <div style="font-weight:800; font-size:0.94rem;">${escapeXml(ord.clubName)} <span style="color:var(--pine); font-size:0.78rem;">${escapeXml(ord.id)}</span></div>
              <div style="font-size:0.79rem; color:var(--ink-secondary);">${escapeXml(ord.customerName)} &bull; ${escapeXml(ord.customerEmail)}</div>
              <div style="font-size:0.75rem; color:var(--ink-muted); margin-top:2px;">${ord.totalUnits} shirt${ord.totalUnits === 1 ? '' : 's'} &bull; ${escapeXml(ord.kitConfig.role.toUpperCase())} &bull; ${escapeXml(dateStr)}</div>
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-sm btn-secondary" data-order-action="load" data-order-id="${escapeXml(ord.id)}">Load into Kit Room</button>
            <button type="button" class="btn btn-sm btn-primary" data-order-action="view" data-order-id="${escapeXml(ord.id)}">Tailoring Sheet</button>
          </div>
        </div>
      `;
    })
    .join('');
}
