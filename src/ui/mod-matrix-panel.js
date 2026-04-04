/**
 * Mod Matrix UI Panel
 *
 * Minimal panel for adding/removing input-to-parameter mappings.
 * Opens as a floating panel toggled via keyboard shortcut or bus event.
 */
export class ModMatrixPanel {
  /**
   * @param {import('../core/event-bus.js').EventBus} bus
   * @param {import('../core/mod-matrix.js').ModMatrix} modMatrix
   * @param {import('../core/scene-manager.js').SceneManager} sceneManager
   * @param {import('../core/module-registry.js').ModuleRegistry} registry
   */
  constructor(bus, modMatrix, sceneManager, registry) {
    this._bus = bus;
    this._modMatrix = modMatrix;
    this._sceneManager = sceneManager;
    this._registry = registry;
    this._el = null;
    this._visible = false;
    this._build();

    bus.on('mod-matrix:toggle', () => this.toggle());
    // Only re-render target options when layers change (not on every param update)
    bus.on('layer:added', () => { if (this._visible) this._renderTargetOptions(); });
    bus.on('layer:removed', () => { if (this._visible) this._renderTargetOptions(); });
  }

  toggle() {
    this._visible = !this._visible;
    this._el.style.display = this._visible ? 'flex' : 'none';
    if (this._visible) {
      this._renderTargetOptions();
      this._renderMappings();
    }
  }

  _build() {
    this._el = document.createElement('div');
    this._el.className = 'mod-matrix-panel';
    this._el.style.cssText = `
      display: none; position: fixed; bottom: 60px; right: 16px;
      width: 380px; max-height: 70vh; background: #111; border: 1px solid #333;
      border-radius: 12px; flex-direction: column; z-index: 1000;
      font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      font-size: 13px; color: #ccc; overflow: hidden;
    `;

    this._el.innerHTML = `
      <div style="padding: 12px 16px; border-bottom: 1px solid #222; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-weight: 600; font-size: 14px;">Mod Matrix</span>
        <button class="mm-close" style="background:none; border:none; color:#666; cursor:pointer; font-size:18px;">&times;</button>
      </div>
      <div class="mm-add" style="padding: 12px 16px; border-bottom: 1px solid #222;">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
          <div>
            <label style="font-size:11px; opacity:0.5; display:block; margin-bottom:4px;">SOURCE</label>
            <select class="mm-source" style="width:100%; padding:6px; background:#1a1a1a; border:1px solid #333; color:#ccc; border-radius:6px;">
              <option value="phone-accel:tilt-x">Tilt X</option>
              <option value="phone-accel:tilt-y">Tilt Y</option>
              <option value="phone-accel:shake">Shake</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; opacity:0.5; display:block; margin-bottom:4px;">TARGET</label>
            <select class="mm-target" style="width:100%; padding:6px; background:#1a1a1a; border:1px solid #333; color:#ccc; border-radius:6px;"></select>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-bottom:8px;">
          <div>
            <label style="font-size:11px; opacity:0.5; display:block; margin-bottom:4px;">CURVE</label>
            <select class="mm-curve" style="width:100%; padding:6px; background:#1a1a1a; border:1px solid #333; color:#ccc; border-radius:6px;">
              <option value="linear">Linear</option>
              <option value="exponential">Expo</option>
              <option value="logarithmic">Log</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; opacity:0.5; display:block; margin-bottom:4px;">SMOOTH</label>
            <input class="mm-smooth" type="range" min="0" max="0.95" step="0.05" value="0.1"
              style="width:100%; accent-color:#6366f1;">
          </div>
          <div style="display:flex; align-items:end;">
            <label style="font-size:12px; cursor:pointer;">
              <input class="mm-invert" type="checkbox" style="accent-color:#6366f1;"> Invert
            </label>
          </div>
        </div>
        <button class="mm-add-btn" style="width:100%; padding:8px; background:#6366f1; border:none; color:white; border-radius:6px; cursor:pointer; font-size:13px;">
          Add Mapping
        </button>
      </div>
      <div class="mm-list" style="overflow-y:auto; flex:1; padding:8px 16px;"></div>
      <div class="mm-status" style="padding:8px 16px; border-top:1px solid #222; font-size:11px; opacity:0.4;"></div>
    `;

    document.body.appendChild(this._el);

    // Events
    this._el.querySelector('.mm-close').onclick = () => this.toggle();
    this._el.querySelector('.mm-add-btn').onclick = () => this._addMapping();

    // Live output indicator — show what mod:update is actually sending
    this._bus.on('mod:update', ({ targetPath, value, mappingId }) => {
      if (!this._visible) return;
      const paramName = targetPath.split('.').slice(-1)[0];
      this._el.querySelector('.mm-status').textContent =
        `→ ${paramName} = ${value.toFixed(3)}`;
    });
  }

  _updateStatus(param, value) {
    if (!this._visible) return;
    this._el.querySelector('.mm-status').textContent =
      `Receiving: ${param} = ${value.toFixed(3)}`;
  }

  _renderTargetOptions() {
    const scene = this._sceneManager.getActiveScene();
    if (!scene) return;
    const select = this._el.querySelector('.mm-target');
    select.innerHTML = '';

    scene.layers.forEach((layer, i) => {
      const gen = this._registry.getGenerator(layer.generatorId);
      const genName = gen?.name || layer.generatorId;

      // stability
      const opt0 = document.createElement('option');
      opt0.value = `layers.${i}.stability`;
      opt0.textContent = `L${i + 1} ${genName}: stability`;
      select.appendChild(opt0);

      // each param
      for (const [key, param] of Object.entries(layer.params)) {
        if (typeof param !== 'object' || !('value' in param)) continue;
        const opt = document.createElement('option');
        opt.value = `layers.${i}.params.${key}`;
        opt.textContent = `L${i + 1} ${genName}: ${key} [${param.min}-${param.max}]`;
        select.appendChild(opt);
      }
    });
  }

  _addMapping() {
    const sourceVal = this._el.querySelector('.mm-source').value;
    const [channel, param] = sourceVal.split(':');
    const target = this._el.querySelector('.mm-target').value;
    const curve = this._el.querySelector('.mm-curve').value;
    const smoothing = parseFloat(this._el.querySelector('.mm-smooth').value);
    const invert = this._el.querySelector('.mm-invert').checked;

    if (!target) return;

    // Determine range from target param
    let range = [0, 1];
    const scene = this._sceneManager.getActiveScene();
    if (scene) {
      const parts = target.split('.');
      if (parts[2] === 'params' && parts[3]) {
        const layerIdx = parseInt(parts[1]);
        const layer = scene.layers[layerIdx];
        if (layer) {
          const p = layer.params[parts[3]];
          if (p) range = [p.min, p.max];
        }
      }
    }

    this._modMatrix.addMapping({
      id: `mod-${Date.now()}`,
      source: { channel, param },
      target,
      range,
      curve,
      invert,
      smoothing,
      active: true,
    });

    this._renderMappings();
  }

  _renderMappings() {
    const list = this._el.querySelector('.mm-list');
    const mappings = this._modMatrix.getMappings();

    if (mappings.length === 0) {
      list.innerHTML = '<div style="opacity:0.3; text-align:center; padding:16px;">No mappings yet</div>';
      return;
    }

    list.innerHTML = mappings.map(m => `
      <div style="display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid #1a1a1a;" data-id="${m.id}">
        <span style="flex:1; font-size:12px; ${!m.active ? 'opacity:0.3;' : ''}">
          <strong>${m.source.param}</strong> → ${m.target.split('.').slice(-1)[0]}
          <span style="opacity:0.4; font-size:11px;">${m.curve}${m.invert ? ' inv' : ''}</span>
        </span>
        <button class="mm-toggle" data-id="${m.id}" style="background:${m.active ? '#6366f1' : '#333'}; border:none; color:white; border-radius:4px; padding:2px 8px; cursor:pointer; font-size:11px;">
          ${m.active ? 'ON' : 'OFF'}
        </button>
        <button class="mm-remove" data-id="${m.id}" style="background:none; border:none; color:#666; cursor:pointer; font-size:16px;">&times;</button>
      </div>
    `).join('');

    list.querySelectorAll('.mm-toggle').forEach(btn => {
      btn.onclick = () => {
        this._modMatrix.toggleMapping(btn.dataset.id);
        this._renderMappings();
      };
    });

    list.querySelectorAll('.mm-remove').forEach(btn => {
      btn.onclick = () => {
        this._modMatrix.removeMapping(btn.dataset.id);
        this._renderMappings();
      };
    });
  }
}
