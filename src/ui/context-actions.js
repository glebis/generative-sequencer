import { escapeHtml } from '../core/utils.js';

export class ContextActions {
  constructor(bus, sceneManager, registry, renderer) {
    this._bus = bus;
    this._scenes = sceneManager;
    this._registry = registry;
    this._renderer = renderer;
    this._menuEl = null;
    this._pinnedEl = null;

    // Container for pinned action buttons
    this._pinnedEl = document.createElement('div');
    this._pinnedEl.id = 'pinned-actions';
    this._pinnedEl.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:10';
    const canvasParent = this._renderer._canvas.parentElement;
    canvasParent.style.position = 'relative';
    canvasParent.appendChild(this._pinnedEl);

    this._renderer._canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this._handleRightClick(e);
    });

    document.addEventListener('click', () => this._hideMenu());

    // Update pinned action positions on animation frame
    this._updatePinnedPositions();

    bus.on('layer:added', () => this._renderPinned());
    bus.on('layer:removed', () => this._renderPinned());
    bus.on('scene:switch', () => this._renderPinned());
  }

  _handleRightClick(e) {
    const rect = this._renderer._canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const layer = this._renderer.hitTest(x, y);
    if (!layer) return;

    const gen = this._registry.getGenerator(layer.generatorId);
    const actions = gen?.actions || [];
    const globalActions = [
      { label: 'Ask Agent...', apply: null, action: () => {
        this._bus.emit('agent:ask-layer', { layerId: layer.id, generatorId: layer.generatorId, params: layer.params });
      }},
      { label: 'Remove layer', apply: null, action: () => {
        this._bus.emit('layer:remove-request', { layerId: layer.id });
      }},
    ];

    this._showMenu(e.clientX, e.clientY, layer, [...actions, ...globalActions]);
  }

  _showMenu(x, y, layer, actions) {
    this._hideMenu();
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    const pinned = layer.pinnedActions || [];

    for (const action of actions) {
      const item = document.createElement('div');
      item.className = 'context-menu-item';
      const isPinned = pinned.includes(action.label);
      item.innerHTML = `
        <span>${escapeHtml(action.label)}</span>
        ${action.apply ? `<span class="pin-icon ${isPinned ? 'pinned' : ''}" data-pin="${escapeHtml(action.label)}">&#9733;</span>` : ''}
      `;

      item.addEventListener('click', (e) => {
        // Check if pin icon was clicked
        if (e.target.classList.contains('pin-icon')) {
          e.stopPropagation();
          this._togglePin(layer, action.label);
          e.target.classList.toggle('pinned');
          return;
        }

        e.stopPropagation();
        if (action.apply) {
          const newParams = action.apply(layer.params);
          this._scenes.updateLayer(layer.id, { params: newParams });
          // Regenerate cached steps
          const gen = this._registry.getGenerator(layer.generatorId);
          if (gen) layer._cachedSteps = gen.generate(newParams);
        }
        if (action.action) action.action();
        this._hideMenu();
      });

      menu.appendChild(item);
    }

    document.body.appendChild(menu);
    this._menuEl = menu;
  }

  _hideMenu() {
    if (this._menuEl) {
      this._menuEl.remove();
      this._menuEl = null;
    }
  }

  _togglePin(layer, actionLabel) {
    if (!layer.pinnedActions) layer.pinnedActions = [];
    const idx = layer.pinnedActions.indexOf(actionLabel);
    if (idx === -1) {
      layer.pinnedActions.push(actionLabel);
    } else {
      layer.pinnedActions.splice(idx, 1);
    }
    this._renderPinned();
  }

  _renderPinned() {
    if (!this._pinnedEl) return;
    this._pinnedEl.innerHTML = '';
    if (this._rafId) cancelAnimationFrame(this._rafId);

    const scene = this._scenes.getActiveScene();
    if (!scene) return;

    for (const layer of scene.layers) {
      if (!layer.pinnedActions?.length) continue;
      const gen = this._registry.getGenerator(layer.generatorId);
      if (!gen?.actions) continue;

      for (const label of layer.pinnedActions) {
        const action = gen.actions.find(a => a.label === label);
        if (!action) continue;

        const btn = document.createElement('button');
        btn.className = 'pinned-action-btn';
        btn.textContent = label;
        btn.dataset.layerId = layer.id;
        btn.dataset.actionLabel = label;
        btn.style.pointerEvents = 'auto';

        btn.addEventListener('click', () => {
          if (action.apply) {
            const newParams = action.apply(layer.params);
            this._scenes.updateLayer(layer.id, { params: newParams });
            if (gen) layer._cachedSteps = gen.generate(newParams);
          }
        });

        this._pinnedEl.appendChild(btn);
      }
    }

    // Restart position update loop (it stops when no buttons exist)
    this._updatePinnedPositions();
  }

  _updatePinnedPositions() {
    const update = () => {
      if (!this._pinnedEl) return;

      const buttons = this._pinnedEl.querySelectorAll('.pinned-action-btn');
      if (buttons.length === 0) return; // Stop rAF loop when no pinned actions

      const scene = this._scenes.getActiveScene();
      if (!scene) { this._rafId = requestAnimationFrame(update); return; }

      const canvas = this._renderer._canvas;
      const cx = canvas.clientWidth / 2;
      const cy = canvas.clientHeight / 2;
      const maxRings = 12;
      const layers = scene.layers.slice(0, maxRings);
      const maxRadius = Math.min(cx, cy) * 0.85;
      const minRadius = maxRadius * (layers.length <= 4 ? 0.25 : 0.15);
      const ringSpacing = layers.length > 1 ? (maxRadius - minRadius) / (layers.length - 1) : 0;

      // Pre-group buttons by layerId to avoid O(n^2)
      const btnsByLayer = new Map();
      for (const btn of buttons) {
        const lid = btn.dataset.layerId;
        if (!btnsByLayer.has(lid)) btnsByLayer.set(lid, []);
        btnsByLayer.get(lid).push(btn);
      }

      for (const [lid, layerBtns] of btnsByLayer) {
        const layerIdx = layers.findIndex(l => l.id === lid);
        if (layerIdx === -1) {
          for (const btn of layerBtns) btn.style.display = 'none';
          continue;
        }

        const radius = layers.length === 1 ? (minRadius + maxRadius) / 2 : minRadius + layerIdx * ringSpacing;
        const x = cx + radius + 15;

        for (let i = 0; i < layerBtns.length; i++) {
          const btn = layerBtns[i];
          const y = cy - 10 - i * 24;
          btn.style.position = 'absolute';
          btn.style.left = `${x}px`;
          btn.style.top = `${y}px`;
          btn.style.display = '';
        }
      }

      this._rafId = requestAnimationFrame(update);
    };
    this._rafId = requestAnimationFrame(update);
  }
}
