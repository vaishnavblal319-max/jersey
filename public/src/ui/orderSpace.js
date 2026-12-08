import { ALLOWED_SIZES, escapeXml } from '../validation.js';
import { renderFullKitPreviewSvg, renderJerseySvg } from '../jerseySvg.js';
import { renderOrdersListHtml } from './modals.js';

export function mountOrderSpace({
  container,
  store,
  orderFormState,
  getOrders,
  onSubmitOrder,
  onViewOrder,
  onLoadOrder,
  showToast,
}) {
  let subView = 'form'; // 'form' | 'history'

  function render() {
    const state = store.getState();
    const cfg = state.kitConfig;
    const roster = state.rosterItems;
    const orders = getOrders();
    const totalUnits = roster.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
    const gkUnits = roster
      .filter((r) => r.role === 'goalkeeper')
      .reduce((s, r) => s + (Number(r.quantity) || 0), 0);

    const headerHtml = `
      <div class="fitting-intro">
        <div>
          <h1 class="editorial-title">Team Order &amp; Tailoring Brief</h1>
          <p class="editorial-sub">Review your finished shirt, list the players and goalkeeper sizes you need, and send your kit request directly to our workshop.</p>
        </div>
        <div class="role-pill-bar">
          <button type="button" class="role-toggle ${subView === 'form' ? 'active' : ''}" data-ord-nav="form">New Kit Order</button>
          <button type="button" class="role-toggle ${subView === 'history' ? 'active' : ''}" data-ord-nav="history">Past Submissions (${orders.length})</button>
        </div>
      </div>
    `;

    if (subView === 'history') {
      container.innerHTML = `
        ${headerHtml}
        <div class="card-box">
          <h2 class="human-prompt">Received Customer Orders</h2>
          ${renderOrdersListHtml(orders)}
        </div>
      `;
      return;
    }

    container.innerHTML = `
      ${headerHtml}
      <div class="order-columns">
        <div class="card-box">
          <div class="section-header">
            <h2 class="human-prompt">Your Kit Preview</h2>
            <button type="button" class="btn btn-sm btn-ghost" data-ord-action="back-studio">Edit in Kit Room</button>
          </div>
          <div class="order-preview-pair">
            <div>${renderJerseySvg(cfg, { side: 'front', uid: 'ord-prev-f', interactive: false })}</div>
            <div>${renderJerseySvg(cfg, { side: 'back', uid: 'ord-prev-b', interactive: false })}</div>
          </div>

          <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; padding:12px; background:var(--bg-soft); border-radius:var(--radius-sm); border:1px solid var(--border-soft);">
            <div style="font-size:0.81rem; line-height:1.55;">
              <strong>Design Summary</strong><br />
              Role: <b>${escapeXml(cfg.role)}</b> (${escapeXml(cfg.sleeveLength)} ${cfg.sleeveLength === 'sleeveless' ? 'cut' : 'sleeve'})<br />
              Pattern: <b>${escapeXml(cfg.pattern === 'custom-structure' ? cfg.customDesignName || 'Custom Workspace Design' : cfg.pattern)}</b><br />
              Collar: <b>${escapeXml(cfg.collar)}</b> &bull; Crest: <b>${cfg.crest.enabled ? 'Yes' : 'No'}</b>
            </div>
            <div style="flex-shrink:0;">${renderFullKitPreviewSvg(cfg)}</div>
          </div>

          <div class="swatch-summary">
            <span class="swatch-chip"><span class="swatch-box" style="background:${cfg.colors.primary}"></span>Base</span>
            <span class="swatch-chip"><span class="swatch-box" style="background:${cfg.colors.secondary}"></span>Pattern</span>
            <span class="swatch-chip"><span class="swatch-box" style="background:${cfg.colors.accent}"></span>Trim</span>
            <span class="swatch-chip"><span class="swatch-box" style="background:${cfg.colors.text}"></span>Print</span>
          </div>
        </div>

        <div class="card-box">
          <div class="section-header">
            <h2 class="human-prompt">Contact &amp; Squad Details</h2>
            <span id="order-space-total" class="stage-pill-status">${totalUnits} Shirt${totalUnits === 1 ? '' : 's'} (${totalUnits - gkUnits} Outfield, ${gkUnits} GK)</span>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="sp-ord-name">Your Full Name *</label>
              <input id="sp-ord-name" class="input" type="text" data-order-field="customerName" value="${escapeXml(orderFormState.customerName)}" placeholder="e.g. Jordan Taylor" />
            </div>
            <div class="field">
              <label for="sp-ord-email">Email Address *</label>
              <input id="sp-ord-email" class="input" type="email" data-order-field="customerEmail" value="${escapeXml(orderFormState.customerEmail)}" placeholder="coach@meadowbrookfc.org" />
            </div>
          </div>

          <div class="field">
            <label for="sp-ord-club">Club, School, or Team Name *</label>
            <input id="sp-ord-club" class="input" type="text" data-order-field="clubName" value="${escapeXml(orderFormState.clubName || cfg.writings.clubName)}" placeholder="Meadowbrook FC" />
          </div>

          <div class="panel-section">
            <div class="section-header">
              <span class="section-title">Squad Lineup (Players &amp; Goalkeepers)</span>
              <button type="button" class="btn btn-sm btn-ghost" data-ord-action="sync-first">Copy Name &amp; # From Studio</button>
            </div>

            <div class="roster-list">
              ${roster
                .map(
                  (row, idx) => `
                <div class="roster-row">
                  <select class="select" data-roster-field="role" data-idx="${idx}" aria-label="Position">
                    <option value="outfield" ${row.role === 'outfield' ? 'selected' : ''}>Outfield</option>
                    <option value="goalkeeper" ${row.role === 'goalkeeper' ? 'selected' : ''}>Goalkeeper</option>
                  </select>
                  <select class="select" data-roster-field="size" data-idx="${idx}" aria-label="Size">
                    ${ALLOWED_SIZES.map((sz) => `<option value="${sz}" ${row.size === sz ? 'selected' : ''}>${sz}</option>`).join('')}
                  </select>
                  <select class="select" data-roster-field="sleeveLength" data-idx="${idx}" aria-label="Sleeve">
                    <option value="sleeveless" ${row.sleeveLength === 'sleeveless' ? 'selected' : ''}>Sleeveless</option>
                    <option value="short" ${row.sleeveLength === 'short' ? 'selected' : ''}>Short</option>
                    <option value="long" ${row.sleeveLength === 'long' ? 'selected' : ''}>Long</option>
                  </select>
                  <input class="input" type="text" maxlength="18" data-roster-field="playerName" data-idx="${idx}" value="${escapeXml(row.playerName)}" placeholder="NAME ON BACK" />
                  <input class="input" type="text" maxlength="2" inputmode="numeric" data-roster-field="playerNumber" data-idx="${idx}" value="${escapeXml(row.playerNumber)}" placeholder="#" />
                  <input class="input" type="number" min="1" max="500" data-roster-field="quantity" data-idx="${idx}" value="${Number(row.quantity) || 1}" title="Quantity" />
                  <button type="button" class="btn-remove-row" data-ord-action="remove-row" data-idx="${idx}" ${roster.length <= 1 ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''}>&times;</button>
                </div>`
                )
                .join('')}
            </div>

            <div class="upload-row">
              <button type="button" class="btn btn-sm btn-secondary" data-ord-action="add-outfield">+ Add Outfield Player</button>
              <button type="button" class="btn btn-sm btn-secondary" data-ord-action="add-gk">+ Add Goalkeeper</button>
            </div>
          </div>

          <div class="field">
            <label for="sp-ord-notes">Anything else our tailors should know?</label>
            <textarea id="sp-ord-notes" class="textarea" data-order-field="deliveryNotes" placeholder="Shorts/socks matching needs, captain armband, sizing notes, or matchday deadline...">${escapeXml(orderFormState.deliveryNotes)}</textarea>
          </div>

          ${
            orderFormState.errors.length
              ? `<div class="form-errors">${orderFormState.errors.map((e) => `<div>&bull; ${escapeXml(e)}</div>`).join('')}</div>`
              : ''
          }

          <button type="button" class="btn btn-primary" style="padding:13px;" data-ord-action="submit-order">
            ${orderFormState.submitting ? 'Sending Kit Request...' : 'Send My Kit Order &amp; Generate Tailoring Sheet'}
          </button>
        </div>
      </div>
    `;
  }

  container.addEventListener('click', (event) => {
    const navBtn = event.target.closest('[data-ord-nav]');
    if (navBtn) {
      subView = navBtn.dataset.ordNav;
      render();
      return;
    }

    const histBtn = event.target.closest('[data-order-action]');
    if (histBtn) {
      const action = histBtn.dataset.orderAction;
      const id = histBtn.dataset.orderId;
      if (action === 'view') onViewOrder(id);
      if (action === 'load') onLoadOrder(id);
      return;
    }

    const actBtn = event.target.closest('[data-ord-action]');
    if (!actBtn) return;
    const action = actBtn.dataset.ordAction;

    if (action === 'back-studio') {
      store.setUi({ workspace: 'kit-room' });
    } else if (action === 'add-outfield') {
      const items = [...store.getState().rosterItems];
      items.push({
        id: `row-${Date.now()}`,
        role: 'outfield',
        size: 'M',
        sleeveLength: 'short',
        playerName: '',
        playerNumber: String(items.length + 2),
        quantity: 1,
      });
      store.setRosterItems(items);
      render();
    } else if (action === 'add-gk') {
      const items = [...store.getState().rosterItems];
      items.push({
        id: `row-${Date.now()}`,
        role: 'goalkeeper',
        size: 'L',
        sleeveLength: 'long',
        playerName: 'KEEPER',
        playerNumber: '1',
        quantity: 1,
      });
      store.setRosterItems(items);
      render();
    } else if (action === 'remove-row') {
      const idx = Number(actBtn.dataset.idx);
      const items = store.getState().rosterItems.filter((_, i) => i !== idx);
      if (items.length > 0) {
        store.setRosterItems(items);
        render();
      }
    } else if (action === 'sync-first') {
      const st = store.getState();
      const cfg = st.kitConfig;
      const items = st.rosterItems.map((row, idx) =>
        idx === 0
          ? {
              ...row,
              role: cfg.role,
              sleeveLength: cfg.sleeveLength,
              playerName: cfg.writings.playerName,
              playerNumber: cfg.writings.playerNumber,
            }
          : row
      );
      store.setRosterItems(items);
      render();
      showToast('Copied player & position from the Kit Room');
    } else if (action === 'submit-order') {
      onSubmitOrder(render);
    }
  });

  container.addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches('select[data-roster-field]')) {
      const idx = Number(target.dataset.idx);
      const field = target.dataset.rosterField;
      const items = store.getState().rosterItems.map((row, i) => {
        if (i !== idx) return row;
        const updated = { ...row, [field]: target.value };
        if (field === 'role' && target.value === 'goalkeeper') {
          updated.sleeveLength = 'long';
        }
        return updated;
      });
      store.setRosterItems(items);
      render();
    }
  });

  container.addEventListener('input', (event) => {
    const target = event.target;
    if (target.matches('[data-order-field]')) {
      const field = target.dataset.orderField;
      orderFormState[field] = target.value;
      if (field === 'clubName') orderFormState.clubTouched = true;
      return;
    }

    if (target.matches('input[data-roster-field]')) {
      const idx = Number(target.dataset.idx);
      const field = target.dataset.rosterField;
      const items = store.getState().rosterItems.map((row, i) => {
        if (i !== idx) return row;
        let val = target.value;
        if (field === 'playerNumber') {
          val = val.replace(/[^0-9]/g, '').slice(0, 2);
          target.value = val;
        } else if (field === 'quantity') {
          val = Math.max(1, Math.min(500, parseInt(val || '1', 10) || 1));
        } else if (field === 'playerName') {
          val = val.toUpperCase();
        }
        return { ...row, [field]: val };
      });
      store.setRosterItems(items);
      const totalEl = container.querySelector('#order-space-total');
      if (totalEl) {
        const total = items.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
        const gk = items
          .filter((r) => r.role === 'goalkeeper')
          .reduce((s, r) => s + (Number(r.quantity) || 0), 0);
        totalEl.textContent = `${total} Shirt${total === 1 ? '' : 's'} (${total - gk} Outfield, ${gk} GK)`;
      }
    }
  });

  return {
    render,
    setSubView(v) {
      subView = v;
      render();
    },
  };
}
