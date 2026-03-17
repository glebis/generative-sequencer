import { escapeHtml } from '../core/utils.js';
import { generateLayerSteps } from '../core/step-pipeline.js';

export class LayerSidebar {
  constructor(container, bus, sceneManager, registry) {
    this._container = container;
    this._bus = bus;
    this._scenes = sceneManager;
    this._registry = registry;
    this._expandedLayerId = null;
    this._sampleList = [];

    this._render();

    // Pulse layer color swatch on step trigger
    bus.on('step:trigger', ({ layerId }) => {
      const swatch = this._container.querySelector(`[data-layer-id="${layerId}"] .color-swatch`);
      if (swatch) {
        swatch.classList.add('pulse');
        setTimeout(() => swatch.classList.remove('pulse'), 120);
      }
    });

    // Flash param values on mutation
    bus.on('layer:mutated', ({ layerId }) => {
      const layerEl = this._container.querySelector(`[data-layer-id="${layerId}"]`);
      if (!layerEl) return;
      const values = layerEl.querySelectorAll('.param-value');
      for (const v of values) {
        v.classList.add('mutated');
        setTimeout(() => v.classList.remove('mutated'), 300);
      }
    });

    // Mutate button heat effect
    bus.on('mutate:heat', ({ layerId, intensity }) => {
      const btn = this._container.querySelector(`[data-action="force-mutate"][data-layer-id="${layerId}"]`);
      if (!btn) return;
      // Shake intensity scales with heat level
      btn.classList.remove('mutate-shake', 'mutate-heat-2', 'mutate-heat-3', 'mutate-heat-4', 'mutate-heat-5');
      void btn.offsetWidth; // force reflow to restart animation
      btn.classList.add('mutate-shake');
      if (intensity >= 2) btn.classList.add(`mutate-heat-${Math.min(intensity, 5)}`);
      setTimeout(() => {
        btn.classList.remove('mutate-shake', 'mutate-heat-2', 'mutate-heat-3', 'mutate-heat-4', 'mutate-heat-5');
      }, 600);
    });

    bus.on('layer:added', () => this._render());
    bus.on('layer:removed', () => this._render());
    bus.on('layer:updated', ({ layer }) => {
      // Only full re-render if structure changed, otherwise update values in place
      if (!this._container.querySelector(`[data-layer-id="${layer.id}"]`)) {
        this._render();
      }
    });
    bus.on('scene:switch', () => { this._expandedLayerId = null; this._render(); });

    bus.on('layer:select', ({ layerId }) => {
      this._expandedLayerId = this._expandedLayerId === layerId ? null : layerId;
      this._render();
    });
  }

  setSampleList(list) {
    this._sampleList = list;
    if (this._expandedLayerId) this._render();
  }

  _render() {
    const scene = this._scenes.getActiveScene();
    if (!scene) {
      this._container.innerHTML = '<p style="color:#555;font-size:12px">No scene</p>';
      return;
    }

    this._container.innerHTML = `
      <div class="sidebar-header">Layers</div>
      ${scene.layers.map(layer => this._renderLayer(layer)).join('')}
      <button class="transport-btn sidebar-add-btn" data-action="add-layer">+ Layer</button>
    `;

    this._bind();
  }

  _renderLayer(layer) {
    const expanded = this._expandedLayerId === layer.id;
    const gen = this._registry?.getGenerator(layer.generatorId);

    return `
      <div class="layer-item ${expanded ? 'expanded' : ''}" data-layer-id="${layer.id}">
        <div class="layer-header" data-action="toggle" data-layer-id="${layer.id}">
          <div class="color-swatch" style="background:${layer.color}"></div>
          <span class="layer-name">${escapeHtml(layer.generatorId)}</span>
          <span class="layer-mute ${layer.muted ? 'active' : ''}" data-action="mute" data-layer-id="${layer.id}">M</span>
          <span class="layer-solo ${layer.soloed ? 'active' : ''}" data-action="solo" data-layer-id="${layer.id}">S</span>
          <span class="layer-expand">▸</span>
        </div>

        ${expanded ? this._renderLayerDetail(layer, gen) : `
          <div class="layer-compact">
            <div class="param-row">
              <label>stability</label>
              <input type="range" class="param-slider" min="0" max="100" value="${Math.round(layer.stability * 100)}"
                     data-layer-id="${layer.id}" data-action="stability">
              <span class="param-value">${Math.round(layer.stability * 100)}%</span>
            </div>
          </div>
        `}
      </div>
    `;
  }

  _renderLayerDetail(layer, gen) {
    const preset = layer.voice?.preset || {};
    const adsr = preset.adsr || { a: 5, d: 120, s: 0.4, r: 200 };
    const filter = preset.filter || { type: 'lowpass', freq: 800, q: 2.0 };
    const effect = preset.effect || { type: 'none' };

    return `
      <div class="layer-detail">
        <!-- Stability -->
        <div class="param-section">
          <div class="param-row">
            <label>stability</label>
            <input type="range" class="param-slider" min="0" max="100" value="${Math.round(layer.stability * 100)}"
                   data-layer-id="${layer.id}" data-action="stability">
            <span class="param-value">${Math.round(layer.stability * 100)}%</span>
          </div>
        </div>

        <!-- Generator Params -->
        <div class="param-section">
          <div class="section-label">Generator</div>
          ${this._renderGeneratorParams(layer, gen)}
        </div>

        <!-- Voice Mode -->
        <div class="param-section">
          <div class="section-label">Voice Mode</div>
          <div class="param-row">
            <label>mode</label>
            <select data-layer-id="${layer.id}" data-action="voice-mode">
              <option value="compact" ${layer.voice?.mode !== 'sample' ? 'selected' : ''}>Synth</option>
              <option value="sample" ${layer.voice?.mode === 'sample' ? 'selected' : ''}>Sample</option>
            </select>
          </div>
        </div>

        ${layer.voice?.mode === 'sample' ? `
        <!-- Sample -->
        <div class="param-section">
          <div class="section-label">Sample</div>
          <div class="param-row">
            <label>sample</label>
            <select data-layer-id="${layer.id}" data-action="sample-select">
              ${(this._sampleList || []).map(id =>
                `<option value="${id}" ${preset.sampleId === id ? 'selected' : ''}>${id}</option>`
              ).join('')}
            </select>
          </div>
          ${this._renderSlider(layer.id, 'sample-root', 'root', preset.rootNote ?? 60, 0, 127, '')}
          <div class="param-row">
            <label>loop</label>
            <select data-layer-id="${layer.id}" data-action="sample-loop-mode">
              <option value="oneshot" ${preset.loopMode !== 'loop' ? 'selected' : ''}>one-shot</option>
              <option value="loop" ${preset.loopMode === 'loop' ? 'selected' : ''}>loop</option>
            </select>
          </div>
        </div>
        ` : `
        <!-- Voice -->
        <div class="param-section">
          <div class="section-label">Voice</div>
          <div class="param-row">
            <label>osc</label>
            <select data-layer-id="${layer.id}" data-action="voice-osc">
              ${['sine', 'triangle', 'square', 'sawtooth', 'noise', 'FM'].map(t =>
                `<option value="${t}" ${preset.oscType === t ? 'selected' : ''}>${t}</option>`
              ).join('')}
            </select>
          </div>
        </div>
        `}

        <!-- ADSR -->
        <div class="param-section">
          <div class="section-label">Envelope</div>
          ${this._renderSlider(layer.id, 'adsr-a', 'attack', adsr.a, 1, 2000, 'ms')}
          ${this._renderSlider(layer.id, 'adsr-d', 'decay', adsr.d, 1, 2000, 'ms')}
          ${this._renderSlider(layer.id, 'adsr-s', 'sustain', Math.round(adsr.s * 100), 0, 100, '%')}
          ${this._renderSlider(layer.id, 'adsr-r', 'release', adsr.r, 1, 2000, 'ms')}
        </div>

        <!-- Filter -->
        <div class="param-section">
          <div class="section-label">Filter</div>
          <div class="param-row">
            <label>type</label>
            <select data-layer-id="${layer.id}" data-action="filter-type">
              ${['lowpass', 'highpass', 'bandpass'].map(t =>
                `<option value="${t}" ${filter.type === t ? 'selected' : ''}>${t}</option>`
              ).join('')}
            </select>
          </div>
          ${this._renderSlider(layer.id, 'filter-freq', 'freq', filter.freq, 20, 20000, 'Hz', true)}
          ${this._renderSlider(layer.id, 'filter-q', 'Q', Math.round(filter.q * 10), 1, 200, '', false, 10)}
        </div>

        <!-- Effect -->
        <div class="param-section">
          <div class="section-label">Effect</div>
          <div class="param-row">
            <label>type</label>
            <select data-layer-id="${layer.id}" data-action="effect-type">
              ${['none', 'delay', 'reverb'].map(t =>
                `<option value="${t}" ${effect.type === t ? 'selected' : ''}>${t}</option>`
              ).join('')}
            </select>
          </div>
          ${effect.type === 'delay' ? `
            ${this._renderSlider(layer.id, 'effect-time', 'time', effect.time || 200, 10, 1000, 'ms')}
            ${this._renderSlider(layer.id, 'effect-feedback', 'feedback', Math.round((effect.feedback || 0.3) * 100), 0, 95, '%')}
            ${this._renderSlider(layer.id, 'effect-mix', 'mix', Math.round((effect.mix || 0.2) * 100), 0, 100, '%')}
          ` : ''}
          ${effect.type === 'reverb' ? `
            ${this._renderSlider(layer.id, 'effect-decay', 'decay', Math.round((effect.decay || 1.5) * 10), 1, 50, 's', false, 10)}
            ${this._renderSlider(layer.id, 'effect-mix', 'mix', Math.round((effect.mix || 0.3) * 100), 0, 100, '%')}
          ` : ''}
        </div>

        <!-- Shuffle -->
        <div class="param-section">
          <div class="section-label">Timing</div>
          ${this._renderSlider(layer.id, 'shuffle', 'shuffle', Math.round((layer.shuffle?.value ?? 0) * 100), 0, 80, '%')}
        </div>

        ${layer.voice?.mode !== 'sample' && layer.melodicContext ? `
        <div class="param-section">
          <div class="section-label">Melody</div>
          <div class="param-row">
            <label>contour</label>
            <select data-layer-id="${layer.id}" data-action="melody-contour">
              ${['flat','rise','fall','arc','valley','zigzag','spiral','stairs'].map(c =>
                `<option value="${c}" ${(layer.melodicContext?.contour || 'flat') === c ? 'selected' : ''}>${c}</option>`
              ).join('')}
            </select>
          </div>
          ${this._renderSlider(layer.id, 'melody-octaves', 'range', layer.melodicContext?.octaveRange || 1, 1, 3, 'oct')}
          ${this._renderSliderWithLock(layer.id, 'melody-interval', 'interval', layer.melodicContext?.rules?.maxInterval?.value ?? 4, 1, 7, '', layer.melodicContext?.rules?.maxInterval)}
          ${this._renderSliderWithLock(layer.id, 'melody-gravity', 'chord grav', Math.round((layer.melodicContext?.rules?.chordGravity?.value ?? 0.5) * 100), 0, 100, '%', layer.melodicContext?.rules?.chordGravity)}
          ${this._renderSliderWithLock(layer.id, 'melody-bias', 'dir bias', Math.round(((layer.melodicContext?.rules?.directionBias?.value ?? 0) + 1) * 50), 0, 100, '', layer.melodicContext?.rules?.directionBias)}
        </div>
        ` : ''}

        <div style="display:flex;gap:4px;margin-top:8px">
          <button class="transport-btn" style="flex:1;font-size:10px;padding:6px 8px" data-action="force-mutate" data-layer-id="${layer.id}">Mutate</button>
          <button class="transport-btn" style="flex:1;font-size:10px;padding:6px 8px;color:var(--danger);border-color:var(--danger-border)" data-action="remove" data-layer-id="${layer.id}">Remove</button>
        </div>
      </div>
    `;
  }

  _renderGeneratorParams(layer, gen) {
    if (!gen || !layer.params) return '';
    return Object.entries(layer.params).map(([key, param]) => {
      if (key === 'pattern') {
        // Pattern is a string, not a range
        return `
          <div class="param-row">
            <label>${key}</label>
            <input type="text" class="param-text" value="${param.value}"
                   data-layer-id="${layer.id}" data-action="gen-param" data-param="${key}">
          </div>
        `;
      }
      const isFloat = param.step < 1;
      const displayVal = isFloat ? param.value.toFixed(2) : param.value;
      return `
        <div class="param-row">
          <label class="param-label-clickable" data-action="edit-param" data-layer-id="${layer.id}" data-param="${key}">${key}</label>
          <input type="range" class="param-slider" min="${param.min}" max="${param.max}" step="${param.step}"
                 value="${param.value}"
                 data-layer-id="${layer.id}" data-action="gen-param" data-param="${key}">
          <span class="param-value">${displayVal}</span>
          ${param.mutatable ? `<span class="param-lock ${param.locked ? 'locked' : ''}"
            data-action="toggle-lock" data-layer-id="${layer.id}" data-param="${key}"
            title="${param.locked ? 'Unlock' : 'Lock'} parameter">
            ${param.locked ? '&#128274;' : '&#128275;'}
          </span>` : ''}
        </div>
      `;
    }).join('');
  }

  _renderSlider(layerId, action, label, value, min, max, unit, log = false, divisor = 1) {
    const displayVal = divisor > 1 ? (value / divisor).toFixed(1) : value;
    return `
      <div class="param-row">
        <label>${label}</label>
        <input type="range" class="param-slider" min="${min}" max="${max}" value="${value}"
               data-layer-id="${layerId}" data-action="${action}" ${log ? 'data-log="true"' : ''} ${divisor > 1 ? `data-divisor="${divisor}"` : ''}>
        <span class="param-value">${displayVal}${unit ? '<small>' + unit + '</small>' : ''}</span>
      </div>
    `;
  }

  _renderSliderWithLock(layerId, action, label, value, min, max, unit, ruleParam) {
    const displayVal = value;
    const paramKey = action.replace('melody-', '');
    // Map action names to rule keys
    const ruleKeyMap = { 'melody-interval': 'maxInterval', 'melody-gravity': 'chordGravity', 'melody-bias': 'directionBias' };
    const ruleKey = ruleKeyMap[action] || paramKey;
    const isMutatable = ruleParam?.mutatable;
    const isLocked = ruleParam?.locked;
    return `
      <div class="param-row">
        <label>${label}</label>
        <input type="range" class="param-slider" min="${min}" max="${max}" value="${value}"
               data-layer-id="${layerId}" data-action="${action}">
        <span class="param-value">${displayVal}${unit ? '<small>' + unit + '</small>' : ''}</span>
        ${isMutatable ? `<span class="param-lock ${isLocked ? 'locked' : ''}"
          data-action="toggle-lock" data-layer-id="${layerId}" data-param="${ruleKey}"
          title="${isLocked ? 'Unlock' : 'Lock'} parameter">
          ${isLocked ? '&#128274;' : '&#128275;'}
        </span>` : ''}
      </div>
    `;
  }

  _bind() {
    // Use event delegation on container
    this._container.onclick = (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const action = el.dataset.action;
      const layerId = el.dataset.layerId;

      if (action === 'toggle' && layerId) {
        // Emit layer:select — the bus handler toggles expand + renderer highlights ring
        this._bus.emit('layer:select', { layerId: this._expandedLayerId === layerId ? null : layerId });
      }
      if (action === 'mute' && layerId) {
        e.stopPropagation();
        const layer = this._scenes.getLayer(layerId);
        if (layer) this._scenes.updateLayer(layerId, { muted: !layer.muted });
        this._render();
      }
      if (action === 'solo' && layerId) {
        e.stopPropagation();
        const scene = this._scenes.getActiveScene();
        if (!scene) return;
        const layer = this._scenes.getLayer(layerId);
        if (!layer) return;
        const wasSoloed = layer.soloed;
        // Toggle solo on this layer
        layer.soloed = !wasSoloed;
        // If any layer is soloed, mute all non-soloed layers
        const anySoloed = scene.layers.some(l => l.soloed);
        for (const l of scene.layers) {
          l.muted = anySoloed ? !l.soloed : false;
        }
        this._render();
      }
      if (action === 'add-layer') {
        this._bus.emit('layer:add-request', {});
      }
      if (action === 'force-mutate' && layerId) {
        e.stopPropagation();
        this._bus.emit('layer:force-mutate', { layerId });
      }
      if (action === 'remove' && layerId) {
        this._bus.emit('layer:remove-request', { layerId });
        this._expandedLayerId = null;
      }
      if (action === 'toggle-lock' && layerId) {
        e.stopPropagation();
        const layer = this._scenes.getLayer(layerId);
        const paramKey = el.dataset.param;
        if (layer?.params[paramKey]) {
          layer.params[paramKey].locked = !layer.params[paramKey].locked;
          this._render();
        } else if (layer?.melodicContext?.rules?.[paramKey]) {
          layer.melodicContext.rules[paramKey].locked = !layer.melodicContext.rules[paramKey].locked;
          this._render();
        }
      }
      if (action === 'edit-param' && layerId) {
        const paramKey = el.dataset.param;
        const layer = this._scenes.getLayer(layerId);
        const param = layer?.params?.[paramKey];
        if (param) {
          this._bus.emit('param:edit-request', {
            layerId, paramKey,
            paramMin: param.min, paramMax: param.max, paramStep: param.step
          });
        }
      }
    };

    this._container.oninput = (e) => {
      const el = e.target;
      const action = el.dataset.action;
      const layerId = el.dataset.layerId;
      if (!action || !layerId) return;

      const layer = this._scenes.getLayer(layerId);
      if (!layer) return;

      const val = parseFloat(el.value);
      const valueSpan = el.parentElement?.querySelector('.param-value');

      if (action === 'stability') {
        layer.stability = val / 100;
        if (valueSpan) valueSpan.textContent = Math.round(val) + '%';
        return;
      }
      if (action === 'shuffle') {
        if (layer.shuffle) layer.shuffle.value = val / 100;
        if (valueSpan) valueSpan.textContent = val + '%';
        return;
      }

      if (action === 'melody-octaves') {
        if (layer.melodicContext) {
          layer.melodicContext.octaveRange = val;
          if (valueSpan) valueSpan.textContent = val + 'oct';
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }
      if (action === 'melody-interval') {
        if (layer.melodicContext?.rules?.maxInterval) {
          layer.melodicContext.rules.maxInterval.value = val;
          if (valueSpan) valueSpan.textContent = val;
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }
      if (action === 'melody-gravity') {
        if (layer.melodicContext?.rules?.chordGravity) {
          layer.melodicContext.rules.chordGravity.value = val / 100;
          if (valueSpan) valueSpan.textContent = val + '%';
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }
      if (action === 'melody-bias') {
        if (layer.melodicContext?.rules?.directionBias) {
          layer.melodicContext.rules.directionBias.value = (val - 50) / 50;
          if (valueSpan) valueSpan.textContent = val;
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }

      // Generator params
      if (action === 'gen-param') {
        if (el.type === 'text') return; // text inputs handled by onchange
        const paramKey = el.dataset.param;
        if (layer.params[paramKey]) {
          layer.params[paramKey] = { ...layer.params[paramKey], value: val };
          // Regenerate steps
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          const isFloat = layer.params[paramKey].step < 1;
          if (valueSpan) valueSpan.textContent = isFloat ? val.toFixed(2) : val;
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }

      // Voice params — update preset and emit for voice recreation
      const preset = layer.voice?.preset;
      if (!preset) return;

      const divisor = parseFloat(el.dataset.divisor) || 1;
      const realVal = divisor > 1 ? val / divisor : val;

      if (action === 'sample-root') {
        if (preset.rootNote !== undefined || layer.voice?.mode === 'sample') {
          preset.rootNote = val;
          if (valueSpan) valueSpan.textContent = val;
          this._bus.emit('voice:param-changed', { layerId, preset });
        }
        return;
      }

      if (action === 'adsr-a') { preset.adsr.a = val; if (valueSpan) valueSpan.innerHTML = val + '<small>ms</small>'; }
      if (action === 'adsr-d') { preset.adsr.d = val; if (valueSpan) valueSpan.innerHTML = val + '<small>ms</small>'; }
      if (action === 'adsr-s') { preset.adsr.s = val / 100; if (valueSpan) valueSpan.innerHTML = val + '<small>%</small>'; }
      if (action === 'adsr-r') { preset.adsr.r = val; if (valueSpan) valueSpan.innerHTML = val + '<small>ms</small>'; }
      if (action === 'filter-freq') { preset.filter.freq = val; if (valueSpan) valueSpan.innerHTML = val + '<small>Hz</small>'; }
      if (action === 'filter-q') { preset.filter.q = realVal; if (valueSpan) valueSpan.textContent = realVal.toFixed(1); }
      if (action === 'effect-time') { preset.effect.time = val; if (valueSpan) valueSpan.innerHTML = val + '<small>ms</small>'; }
      if (action === 'effect-feedback') { preset.effect.feedback = val / 100; if (valueSpan) valueSpan.innerHTML = val + '<small>%</small>'; }
      if (action === 'effect-decay') { preset.effect.decay = realVal; if (valueSpan) valueSpan.textContent = realVal.toFixed(1) + 's'; }
      if (action === 'effect-mix') { preset.effect.mix = val / 100; if (valueSpan) valueSpan.innerHTML = val + '<small>%</small>'; }

      this._bus.emit('voice:param-changed', { layerId, preset });
    };

    this._container.onchange = (e) => {
      const el = e.target;

      // Text input for pattern (gen-param)
      if (el.dataset.action === 'gen-param' && el.type === 'text') {
        const layerId = el.dataset.layerId;
        const paramKey = el.dataset.param;
        const layer = this._scenes.getLayer(layerId);
        if (layer?.params[paramKey]) {
          layer.params[paramKey] = { ...layer.params[paramKey], value: String(el.value) };
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }

      if (el.tagName !== 'SELECT') return;
      const action = el.dataset.action;
      const layerId = el.dataset.layerId;
      const layer = this._scenes.getLayer(layerId);
      if (!layer) return;

      if (action === 'melody-contour') {
        if (layer.melodicContext) {
          layer.melodicContext.contour = el.value;
          const scene = this._scenes.getActiveScene();
          layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
          this._bus.emit('layer:updated', { layer });
        }
        return;
      }

      if (action === 'voice-mode') {
        if (el.value === 'sample') {
          layer.voice = { mode: 'sample', preset: { sampleId: 'kick', rootNote: 60, loopMode: 'oneshot', adsr: { a: 0, d: 50, s: 1, r: 50 }, filter: { type: 'lowpass', freq: 20000, q: 1 }, effect: { type: 'none' } } };
        } else {
          layer.voice = { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 5, d: 120, s: 0.3, r: 200 }, filter: { type: 'lowpass', freq: 1200, q: 2 }, effect: { type: 'none' } } };
        }
        this._bus.emit('voice:param-changed', { layerId, preset: layer.voice.preset });
        this._render();
        return;
      }

      if (action === 'sample-select') {
        if (layer.voice?.preset) {
          layer.voice.preset.sampleId = el.value;
          this._bus.emit('voice:param-changed', { layerId, preset: layer.voice.preset });
        }
        return;
      }

      if (action === 'sample-loop-mode') {
        if (layer.voice?.preset) {
          layer.voice.preset.loopMode = el.value;
          this._bus.emit('voice:param-changed', { layerId, preset: layer.voice.preset });
        }
        return;
      }

      if (!layer.voice?.preset) return;

      const preset = layer.voice.preset;

      if (action === 'voice-osc') { preset.oscType = el.value; }
      if (action === 'filter-type') { preset.filter.type = el.value; }
      if (action === 'effect-type') {
        if (el.value === 'none') {
          preset.effect = { type: 'none' };
        } else if (el.value === 'delay') {
          preset.effect = { type: 'delay', time: 200, feedback: 0.3, mix: 0.2 };
        } else if (el.value === 'reverb') {
          preset.effect = { type: 'reverb', decay: 1.5, mix: 0.3 };
        }
        // Re-render to show/hide effect params
        this._render();
      }

      this._bus.emit('voice:param-changed', { layerId, preset });
    };
  }
}
