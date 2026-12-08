import { createStore, KIT_PRESETS } from './state.js';
import { renderFullKitPreviewSvg, renderJerseySvg } from './jerseySvg.js';
import {
  escapeXml,
  getContrastRatio,
  sanitizeDesignLayer,
  sanitizeKitConfig,
  validateDesignPayload,
  validateOrderPayload,
} from './validation.js';
import { downloadJson, downloadPng, downloadSvg } from './exportUtils.js';
import { mountControls } from './ui/controls.js';
import { mountDesignWorkspace } from './ui/designWorkspace.js';
import { mountOrderSpace } from './ui/orderSpace.js';
import { renderTechPackHtml } from './ui/modals.js';

const LOCAL_ORDERS_KEY = 'atelier_kit_orders_v2';
const LOCAL_DESIGNS_KEY = 'atelier_kit_designs_v2';

const store = createStore();

const orderFormState = {
  customerName: '',
  customerEmail: '',
  clubName: store.getState().kitConfig.writings.clubName,
  clubTouched: false,
  deliveryNotes: '',
  errors: [],
  submitting: false,
};

let ordersCache = [];
let savedDesignsCache = [];
let activeTechPackOrder = null;

// DOM refs
const spaceKitRoom = document.getElementById('space-kit-room');
const spaceDesignWs = document.getElementById('space-design-workspace');
const spaceOrder = document.getElementById('space-order-space');

const frontMount = document.getElementById('svg-front-mount');
const backMount = document.getElementById('svg-back-mount');
const jerseyGrid = document.getElementById('jersey-grid');
const jerseyStage = document.getElementById('jersey-stage');
const stageRolePill = document.getElementById('stage-role-pill');
const presetStrip = document.getElementById('preset-strip');
const contrastBadge = document.getElementById('contrast-badge');
const inspectorBody = document.getElementById('inspector-body');
const fullkitDrawer = document.getElementById('fullkit-drawer');
const fullkitMount = document.getElementById('fullkit-svg-mount');
const btnToggleFullkit = document.getElementById('btn-toggle-fullkit');

const designWorkspaceMount = document.getElementById('design-workspace-mount');
const orderSpaceMount = document.getElementById('order-space-mount');
const ordersCountEl = document.getElementById('orders-count');
const exportPopover = document.getElementById('export-popover');

const modalBackdrop = document.getElementById('modal-backdrop');
const techpackModal = document.getElementById('techpack-modal');
const techpackContent = document.getElementById('techpack-content');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 2600);
}

function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(key, items) {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(0, 50)));
  } catch {
    // Ignore quota errors
  }
}

async function refreshOrders() {
  try {
    const res = await fetch('/api/orders');
    if (res.ok) {
      const data = await res.json();
      ordersCache = Array.isArray(data.orders) ? data.orders : [];
    } else {
      ordersCache = readLocal(LOCAL_ORDERS_KEY);
    }
  } catch {
    ordersCache = readLocal(LOCAL_ORDERS_KEY);
  }
  ordersCountEl.textContent = String(ordersCache.length);
}

async function refreshSavedDesigns() {
  try {
    const res = await fetch('/api/designs');
    if (res.ok) {
      const data = await res.json();
      savedDesignsCache = Array.isArray(data.designs) ? data.designs : [];
    } else {
      savedDesignsCache = readLocal(LOCAL_DESIGNS_KEY);
    }
  } catch {
    savedDesignsCache = readLocal(LOCAL_DESIGNS_KEY);
  }
}

async function handleSaveDesign() {
  const ds = store.getState().designStudio;
  const check = validateDesignPayload({
    name: ds.designName,
    author: ds.author,
    baseColor: ds.baseColor,
    layers: ds.layers,
    specs: ds.specs,
  });

  if (!check.valid) {
    showToast(check.errors[0] || 'Please add layers and a name before saving.');
    return;
  }

  let saved = null;
  try {
    const res = await fetch('/api/designs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(check.sanitized),
    });
    if (res.ok) {
      const data = await res.json();
      saved = data.design;
    } else {
      throw new Error('Could not save design');
    }
  } catch {
    saved = {
      id: `DSN-${new Date().getFullYear()}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
      createdAt: new Date().toISOString(),
      ...check.sanitized,
    };
    const local = readLocal(LOCAL_DESIGNS_KEY);
    local.unshift(saved);
    writeLocal(LOCAL_DESIGNS_KEY, local);
  }

  await refreshSavedDesigns();
  if (!savedDesignsCache.some((d) => d.id === saved.id)) {
    savedDesignsCache.unshift(saved);
  }
  showToast(`Saved "${saved.name}" to your design library`);
}

async function handleDeleteDesign(id) {
  try {
    await fetch(`/api/designs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    const local = readLocal(LOCAL_DESIGNS_KEY).filter((d) => d.id !== id);
    writeLocal(LOCAL_DESIGNS_KEY, local);
  }
  await refreshSavedDesigns();
  savedDesignsCache = savedDesignsCache.filter((d) => d.id !== id);
  showToast('Removed design from library');
}

function handleApplySavedDesign(designId) {
  const found = savedDesignsCache.find((d) => d.id === designId);
  if (!found) return;
  store.updateDesignStudio((ds) => ({
    ...ds,
    designName: found.name,
    baseColor: found.baseColor || ds.baseColor,
    specs: found.specs ? { ...ds.specs, ...found.specs } : ds.specs,
    layers: found.layers.map((l, idx) => sanitizeDesignLayer(l, idx)),
    selectedLayerId: found.layers[0]?.id || null,
  }));
  showToast(`Applied "${found.name}" to your jersey`);
}

function openTechPackModal(order) {
  activeTechPackOrder = order;
  techpackContent.innerHTML = renderTechPackHtml(order);
  modalBackdrop.classList.remove('hidden');
  techpackModal.classList.remove('hidden');
}

function closeTechPackModal() {
  modalBackdrop.classList.add('hidden');
  techpackModal.classList.add('hidden');
}

async function handleOrderSubmit(rerenderOrder) {
  const st = store.getState();
  const payload = {
    customerName: orderFormState.customerName,
    customerEmail: orderFormState.customerEmail,
    clubName: orderFormState.clubName || st.kitConfig.writings.clubName,
    deliveryNotes: orderFormState.deliveryNotes,
    items: st.rosterItems,
    kitConfig: st.kitConfig,
  };

  const check = validateOrderPayload(payload);
  if (!check.valid) {
    orderFormState.errors = check.errors;
    rerenderOrder();
    return;
  }

  orderFormState.errors = [];
  orderFormState.submitting = true;
  rerenderOrder();

  let createdOrder = null;
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(check.sanitized),
    });
    if (res.ok) {
      const data = await res.json();
      createdOrder = data.order;
    } else {
      const errData = await res.json().catch(() => ({}));
      throw new Error((errData.details && errData.details[0]) || errData.error || 'Could not save order');
    }
  } catch (err) {
    if (window.location.protocol === 'file:' || err.name === 'TypeError') {
      const totalUnits = check.sanitized.items.reduce((acc, item) => acc + item.quantity, 0);
      createdOrder = {
        id: `KIT-${new Date().getFullYear()}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
        createdAt: new Date().toISOString(),
        status: 'received-local',
        totalUnits,
        ...check.sanitized,
      };
      const local = readLocal(LOCAL_ORDERS_KEY);
      local.unshift(createdOrder);
      writeLocal(LOCAL_ORDERS_KEY, local);
    } else {
      orderFormState.errors = [err.message || 'Could not submit order.'];
      orderFormState.submitting = false;
      rerenderOrder();
      return;
    }
  }

  orderFormState.submitting = false;
  await refreshOrders();
  if (!ordersCache.some((o) => o.id === createdOrder.id)) {
    ordersCache.unshift(createdOrder);
    ordersCountEl.textContent = String(ordersCache.length);
  }
  rerenderOrder();
  openTechPackModal(createdOrder);
  showToast(`Received order ${createdOrder.id}`);
}

const { renderInspector } = mountControls({
  container: inspectorBody,
  store,
  getSavedDesigns: () => savedDesignsCache,
  onApplySavedDesign: handleApplySavedDesign,
  showToast,
});

const designWorkspace = mountDesignWorkspace({
  container: designWorkspaceMount,
  store,
  getSavedDesigns: () => savedDesignsCache,
  onSaveDesign: handleSaveDesign,
  onDeleteDesign: handleDeleteDesign,
  showToast,
});

const orderSpace = mountOrderSpace({
  container: orderSpaceMount,
  store,
  orderFormState,
  getOrders: () => ordersCache,
  onSubmitOrder: handleOrderSubmit,
  onViewOrder: (id) => {
    const found = ordersCache.find((o) => o.id === id);
    if (found) openTechPackModal(found);
  },
  onLoadOrder: (id) => {
    const found = ordersCache.find((o) => o.id === id);
    if (!found) return;
    store.updateKit(sanitizeKitConfig(structuredClone(found.kitConfig)));
    if (Array.isArray(found.items) && found.items.length > 0) {
      store.setRosterItems(found.items.map((it, i) => ({ ...it, id: `loaded-${i}` })));
    }
    store.setUi({ workspace: 'kit-room' });
    renderInspector();
    showToast(`Loaded ${found.clubName} (${found.id}) into the Kit Room`);
  },
  showToast,
});

function renderPresets() {
  presetStrip.innerHTML = KIT_PRESETS.map(
    (p) => `
    <button type="button" class="preset-chip" data-preset="${escapeXml(p.id)}">
      <span class="preset-dots">
        <span class="preset-dot" style="background:${p.config.colors.primary}"></span>
        <span class="preset-dot" style="background:${p.config.colors.secondary}"></span>
        <span class="preset-dot" style="background:${p.config.colors.accent}"></span>
      </span>
      <span class="preset-label">
        <span class="preset-name">${escapeXml(p.name)}</span>
        <span class="preset-sub">${escapeXml(p.subtitle)}</span>
      </span>
    </button>
  `
  ).join('');
}

let lastWorkspace = store.getState().workspace;
let lastTab = store.getState().activeTab;

function renderStage(state) {
  const cfg = state.kitConfig;

  // Workspace view switching
  spaceKitRoom.classList.toggle('active', state.workspace === 'kit-room');
  spaceDesignWs.classList.toggle('active', state.workspace === 'design-workspace');
  spaceOrder.classList.toggle('active', state.workspace === 'order-space');

  document.querySelectorAll('[data-workspace]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.workspace === state.workspace);
  });

  if (state.workspace !== lastWorkspace) {
    lastWorkspace = state.workspace;
    if (state.workspace === 'design-workspace') designWorkspace.render();
    if (state.workspace === 'order-space') orderSpace.render();
    if (state.workspace === 'kit-room') renderInspector();
  }

  if (state.activeTab !== lastTab) {
    lastTab = state.activeTab;
    renderInspector();
  }

  frontMount.innerHTML = renderJerseySvg(cfg, { side: 'front', uid: 'stage-front' });
  backMount.innerHTML = renderJerseySvg(cfg, { side: 'back', uid: 'stage-back' });

  fullkitDrawer.classList.toggle('hidden', !state.showFullKit);
  btnToggleFullkit.textContent = state.showFullKit ? 'Hide Shorts & Socks' : 'Show Shorts & Socks';
  if (state.showFullKit) {
    fullkitMount.innerHTML = renderFullKitPreviewSvg(cfg);
  }

  jerseyGrid.className = `jersey-grid view-${state.viewMode}`;
  jerseyStage.className = `jersey-stage backdrop-${state.backdrop}`;

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.viewMode);
  });
  document.querySelectorAll('[data-backdrop]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.backdrop === state.backdrop);
  });

  const isGk = cfg.role === 'goalkeeper';
  const sleeveLabel =
    cfg.sleeveLength === 'sleeveless'
      ? 'Sleeveless'
      : cfg.sleeveLength === 'long'
        ? 'Long Sleeve'
        : 'Short Sleeve';
  const extraLabel = isGk && cfg.sleeveLength === 'long' && cfg.features.gkElbowPadding ? ' • Elbow Pads' : '';
  stageRolePill.textContent = `${isGk ? 'Goalkeeper' : 'Player'} • ${sleeveLabel}${extraLabel}`;
  stageRolePill.classList.toggle('is-gk', isGk);

  const hdrOut = document.getElementById('hdr-role-outfield');
  const hdrGk = document.getElementById('hdr-role-goalkeeper');
  if (hdrOut) hdrOut.classList.toggle('active', !isGk);
  if (hdrGk) hdrGk.classList.toggle('active', isGk);

  const heroOut = document.getElementById('hero-role-outfield');
  const heroGk = document.getElementById('hero-role-goalkeeper');
  const heroSl = document.getElementById('hero-role-sleeveless');
  if (heroOut) heroOut.classList.toggle('active', !isGk && cfg.sleeveLength !== 'sleeveless');
  if (heroGk) heroGk.classList.toggle('active', isGk);
  if (heroSl) heroSl.classList.toggle('active', cfg.sleeveLength === 'sleeveless');

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
  });

  const ratio = getContrastRatio(cfg.colors.primary, cfg.colors.text);
  const legible = ratio >= 4.5;
  contrastBadge.className = `contrast-badge ${legible ? 'contrast-good' : 'contrast-warn'}`;
  contrastBadge.textContent = legible
    ? `Number & Name Contrast: Clear (${ratio}:1)`
    : `Low Contrast (${ratio}:1) — try lighter/darker text`;
}

store.subscribe((state) => {
  renderStage(state);
});

// Workspace top navigation
document.querySelectorAll('[data-workspace]').forEach((btn) => {
  btn.addEventListener('click', () => {
    store.setUi({ workspace: btn.dataset.workspace });
  });
});

document.getElementById('brand-home-link')?.addEventListener('click', (e) => {
  e.preventDefault();
  store.setUi({ workspace: 'design-workspace' });
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

document.getElementById('btn-jump-writings')?.addEventListener('click', () => {
  store.setUi({ workspace: 'design-workspace' });
  designWorkspace.openWritingsTab();
  document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

document.querySelectorAll('[data-hero-sleeve]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sleeveLength = btn.dataset.heroSleeve;
    store.updateDesignStudio((ds) => ({
      ...ds,
      specs: {
        ...ds.specs,
        role: 'outfield',
        sport: sleeveLength === 'sleeveless' ? 'basketball' : ds.specs.sport,
        sleeveLength,
        collar: sleeveLength === 'sleeveless' ? 'scoop' : ds.specs.collar,
        gkElbowPadding: false,
      },
    }));
    store.updateKit((draft) => {
      draft.writings.showFrontNumber = true;
      return draft;
    });
    designWorkspace.render();
    showToast('Switched to Sleeveless Jersey (Basketball / Volleyball)');
  });
});

document.querySelectorAll('[data-hero-role]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const role = btn.dataset.heroRole;
    store.updateDesignStudio((ds) => ({
      ...ds,
      specs: {
        ...ds.specs,
        role,
        sleeveLength: role === 'goalkeeper' ? 'long' : 'short',
        gkElbowPadding: role === 'goalkeeper',
      },
    }));
    designWorkspace.render();
    showToast(role === 'goalkeeper' ? 'Switched to Goalkeeper Jersey' : 'Switched to Outfield Jersey');
  });
});

document.getElementById('btn-go-order').addEventListener('click', () => {
  store.setUi({ workspace: 'order-space' });
});
document.getElementById('btn-next-to-order').addEventListener('click', () => {
  store.setUi({ workspace: 'order-space' });
});
document.getElementById('btn-open-design-ws').addEventListener('click', () => {
  store.setUi({ workspace: 'design-workspace' });
});

// Kit Room Step Tabs
document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    store.setUi({ activeTab: btn.dataset.tab });
    renderInspector();
  });
});

// Quick Role Toggle
document.querySelectorAll('[data-quick-role]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const role = btn.dataset.quickRole;
    store.updateKit((draft) => {
      draft.role = role;
      if (role === 'goalkeeper') {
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
    if (store.getState().activeTab === 'role') renderInspector();
    showToast(role === 'goalkeeper' ? 'Switched to Goalkeeper fit' : 'Switched to Outfield fit');
  });
});

// View, Backdrop & Full Kit Preview
document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => store.setUi({ viewMode: btn.dataset.view }));
});
document.querySelectorAll('[data-backdrop]').forEach((btn) => {
  btn.addEventListener('click', () => store.setUi({ backdrop: btn.dataset.backdrop }));
});
btnToggleFullkit.addEventListener('click', () => {
  store.setUi({ showFullKit: !store.getState().showFullKit });
});

// Presets
presetStrip.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-preset]');
  if (!chip) return;
  store.applyPreset(chip.dataset.preset);
  if (!orderFormState.clubTouched) {
    orderFormState.clubName = store.getState().kitConfig.writings.clubName;
  }
  renderInspector();
  showToast(`Loaded ${chip.querySelector('.preset-name')?.textContent || 'kit'}`);
});

// Click shirt elements to jump to relevant tab
jerseyGrid.addEventListener('click', (event) => {
  const sectionEl = event.target.closest('[data-section]');
  if (!sectionEl) return;
  const tabMap = {
    collar: 'design',
    design: 'design',
    colors: 'colors',
    writings: 'writings',
    crest: 'writings',
    role: 'role',
  };
  const nextTab = tabMap[sectionEl.dataset.section];
  if (nextTab) {
    store.setUi({ activeTab: nextTab });
    renderInspector();
  }
});

// Export menu
document.getElementById('btn-export-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  exportPopover.classList.toggle('hidden');
});
document.addEventListener('click', () => {
  exportPopover.classList.add('hidden');
});
exportPopover.addEventListener('click', async (event) => {
  const item = event.target.closest('[data-export]');
  if (!item) return;
  exportPopover.classList.add('hidden');
  const kind = item.dataset.export;
  const cfg = store.getState().kitConfig;

  try {
    if (kind === 'front-svg') downloadSvg(cfg, 'front');
    if (kind === 'back-svg') downloadSvg(cfg, 'back');
    if (kind === 'front-png') await downloadPng(cfg, 'front');
    if (kind === 'back-png') await downloadPng(cfg, 'back');
    if (kind === 'spec-json') {
      downloadJson(
        {
          exportedAt: new Date().toISOString(),
          kitConfig: cfg,
          rosterItems: store.getState().rosterItems,
        },
        `${(cfg.writings.clubName || 'jersey').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-kit.json`
      );
    }
    showToast(`Saved ${kind.toUpperCase()}`);
  } catch (err) {
    showToast(err.message || 'Export failed');
  }
});

// Tech-Pack Modal Controls
modalBackdrop.addEventListener('click', closeTechPackModal);
document.getElementById('close-techpack').addEventListener('click', closeTechPackModal);
document.getElementById('btn-done-techpack').addEventListener('click', closeTechPackModal);
document.getElementById('btn-print-techpack').addEventListener('click', () => window.print());
document.getElementById('btn-dl-techpack-json').addEventListener('click', () => {
  if (activeTechPackOrder) downloadJson(activeTechPackOrder, `${activeTechPackOrder.id}.json`);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeTechPackModal();
    return;
  }

  const activeEl = document.activeElement;
  const isTyping =
    activeEl &&
    (activeEl.tagName === 'INPUT' ||
      activeEl.tagName === 'TEXTAREA' ||
      activeEl.tagName === 'SELECT' ||
      activeEl.isContentEditable);

  if (!isTyping && store.getState().workspace === 'design-workspace' && (e.ctrlKey || e.metaKey)) {
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      if (store.undoDesign()) {
        designWorkspace.render();
        showToast('Undid last change');
      }
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      e.preventDefault();
      if (store.redoDesign()) {
        designWorkspace.render();
        showToast('Redid change');
      }
    }
  }
});

// Boot
renderPresets();
renderStage(store.getState());
renderInspector();
designWorkspace.render();
Promise.all([refreshOrders(), refreshSavedDesigns()]).then(() => {
  if (store.getState().workspace === 'design-workspace') designWorkspace.render();
  if (store.getState().workspace === 'order-space') orderSpace.render();
});
