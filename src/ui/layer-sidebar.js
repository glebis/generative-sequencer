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

    this._sampleLibrary = null; // set via setSampleLibrary()
    this._auditionSource = null;
    this._render();

    // Update sample picker display when a sample is selected (from sample panel or elsewhere)
    bus.on('sample:select', ({ sampleId }) => {
      if (!this._expandedLayerId) return;
      // Update the sample picker display in-place if this layer is expanded
      const pickerName = this._container.querySelector(`.sample-picker[data-layer-id="${this._expandedLayerId}"] .sample-picker-name`);
      if (pickerName) {
        pickerName.textContent = sampleId || 'none';
        // Update audition button data attribute
        const audBtn = this._container.querySelector(`.sample-picker[data-layer-id="${this._expandedLayerId}"] [data-action="sample-audition"]`);
        if (audBtn) audBtn.dataset.sampleId = sampleId;
        // Redraw waveform thumbnail
        const canvas = this._container.querySelector(`.sample-picker[data-layer-id="${this._expandedLayerId}"] .sample-picker-wf`);
        if (canvas && this._sampleLibrary) {
          canvas.dataset.sampleId = sampleId;
          const peaks = this._sampleLibrary.getWaveformPeaks(sampleId);
          if (peaks) this._drawPickerWaveform(canvas, peaks);
          else {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        }
      }
    });

    // Pulse layer color swatch on step trigger
    bus.on('step:trigger', ({ layerId }) => {
      const swatch = this._container.querySelector(`[data-layer-id="${layerId}"] .color-swatch`);
      if (swatch) {
        swatch.classList.add('pulse');
        setTimeout(() => swatch.classList.remove('pulse'), 120);
      }
    });

    // Track which layers were just mutated (to suppress re-render from layer:updated)
    this._recentlyMutated = new Set();

    // Update slider positions + flash param values on mutation
    bus.on('layer:mutated', ({ layerId }) => {
      const layerEl = this._container.querySelector(`[data-layer-id="${layerId}"]`);
      if (!layerEl) return;

      // If this layer is expanded, update sliders in-place (no full re-render)
      if (this._expandedLayerId === layerId) {
        this._recentlyMutated.add(layerId);
        // Clear the flag after a tick so layer:updated (which fires right after) skips re-render
        setTimeout(() => this._recentlyMutated.delete(layerId), 50);
        this._updateSlidersInPlace(layerId);
        return;
      }

      // Collapsed view — just flash values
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
      // Skip re-render if this update was triggered by a mutation we already handled in-place
      if (this._recentlyMutated.has(layer.id)) return;
      // Re-render if layer is missing OR if the expanded layer was updated (slider sync)
      if (!this._container.querySelector(`[data-layer-id="${layer.id}"]`) ||
          this._expandedLayerId === layer.id) {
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

  setSampleLibrary(lib) {
    this._sampleLibrary = lib;
  }

  _drawPickerWaveform(canvas, peaks) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#4af626';
    ctx.globalAlpha = 0.6;
    const barW = (w - (peaks.length - 1)) / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const barH = peaks[i] * (h - 4);
      ctx.fillRect(i * (barW + 1), (h - barH) / 2, barW, barH);
    }
  }

  _drawPickerWaveforms() {
    if (!this._sampleLibrary) return;
    const canvases = this._container.querySelectorAll('.sample-picker-wf');
    for (const canvas of canvases) {
      const id = canvas.dataset.sampleId;
      if (!id) continue;
      const peaks = this._sampleLibrary.getWaveformPeaks(id);
      if (peaks) this._drawPickerWaveform(canvas, peaks);
    }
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
    this._drawPickerWaveforms();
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
    const effects = preset.effects || [];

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
          <div class="sample-picker" data-layer-id="${layer.id}">
            <div class="sample-picker-display">
              <canvas class="sample-picker-wf" width="44" height="22" data-sample-id="${escapeHtml(preset.sampleId || '')}"></canvas>
              <span class="sample-picker-name">${escapeHtml(preset.sampleId || 'none')}</span>
              <button class="sample-picker-audition" data-action="sample-audition" data-layer-id="${layer.id}" data-sample-id="${escapeHtml(preset.sampleId || '')}" title="Preview">&#9654;</button>
              <button class="sample-picker-browse" data-action="sample-browse" data-layer-id="${layer.id}" title="Browse samples">&#8230;</button>
            </div>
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

        <!-- Effects Chain -->
        <div class="param-section">
          <div class="section-label" style="display:flex;justify-content:space-between;align-items:center">
            <span>Effects</span>
            <button class="transport-btn" style="font-size:9px;padding:2px 6px;margin:0" data-action="add-effect" data-layer-id="${layer.id}">+ Add</button>
          </div>
          ${effects.length === 0 ? '<div class="param-row" style="color:#555;font-size:11px">No effects</div>' : ''}
          ${effects.map((fx, idx) => this._renderEffectUnit(layer.id, fx, idx, effects.length)).join('')}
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

  _renderEffectUnit(layerId, fx, idx, total) {
    const isBypassed = fx.bypassed || false;
    const bypassClass = isBypassed ? 'active' : '';

    return `
      <div class="effect-unit ${isBypassed ? 'effect-bypassed' : ''}" data-effect-id="${fx.id}">
        <div class="param-row" style="gap:2px">
          <span style="color:#888;font-size:10px;min-width:14px">${idx + 1}</span>
          <select data-layer-id="${layerId}" data-action="effect-type-change" data-effect-id="${fx.id}" style="flex:1">
            ${['delay', 'reverb', 'distortion'].map(t =>
              `<option value="${t}" ${fx.type === t ? 'selected' : ''}>${t}</option>`
            ).join('')}
          </select>
          <button class="transport-btn" style="font-size:9px;padding:2px 4px" data-action="effect-move-up" data-layer-id="${layerId}" data-effect-id="${fx.id}" ${idx === 0 ? 'disabled' : ''} title="Move up">&uarr;</button>
          <button class="transport-btn" style="font-size:9px;padding:2px 4px" data-action="effect-move-down" data-layer-id="${layerId}" data-effect-id="${fx.id}" ${idx === total - 1 ? 'disabled' : ''} title="Move down">&darr;</button>
          <button class="transport-btn ${bypassClass}" style="font-size:9px;padding:2px 4px" data-action="effect-bypass" data-layer-id="${layerId}" data-effect-id="${fx.id}" title="Bypass">B</button>
          <button class="transport-btn" style="font-size:9px;padding:2px 4px;color:var(--danger)" data-action="effect-remove" data-layer-id="${layerId}" data-effect-id="${fx.id}" title="Remove">&times;</button>
        </div>
        ${!isBypassed ? this._renderEffectParams(layerId, fx) : ''}
      </div>
    `;
  }

  _renderEffectParams(layerId, fx) {
    if (fx.type === 'delay') {
      return `
        ${this._renderFxSlider(layerId, fx.id, 'time', 'time', fx.time || 200, 10, 1000, 'ms')}
        ${this._renderFxSlider(layerId, fx.id, 'feedback', 'feedback', Math.round((fx.feedback ?? 0.3) * 100), 0, 95, '%')}
        ${this._renderFxSlider(layerId, fx.id, 'mix', 'mix', Math.round((fx.mix ?? 20) ), 0, 100, '%')}
      `;
    }
    if (fx.type === 'reverb') {
      return `
        ${this._renderFxSlider(layerId, fx.id, 'decay', 'decay', Math.round((fx.decay || 1.5) * 10), 1, 50, 's', 10)}
        ${this._renderFxSlider(layerId, fx.id, 'mix', 'mix', Math.round((fx.mix ?? 30)), 0, 100, '%')}
      `;
    }
    if (fx.type === 'distortion') {
      return `
        ${this._renderFxSlider(layerId, fx.id, 'drive', 'drive', fx.drive || 50, 0, 100, '%')}
        ${this._renderFxSlider(layerId, fx.id, 'tone', 'tone', fx.tone || 4000, 200, 8000, 'Hz')}
        ${this._renderFxSlider(layerId, fx.id, 'mix', 'mix', Math.round((fx.mix ?? 50)), 0, 100, '%')}
      `;
    }
    return '';
  }

  _renderFxSlider(layerId, effectId, paramName, label, value, min, max, unit, divisor = 1) {
    const displayVal = divisor > 1 ? (value / divisor).toFixed(1) : value;
    return `
      <div class="param-row">
        <label>${label}</label>
        <input type="range" class="param-slider" min="${min}" max="${max}" value="${value}"
               data-layer-id="${layerId}" data-action="fx-param" data-effect-id="${effectId}" data-param-name="${paramName}"
               ${divisor > 1 ? `data-divisor="${divisor}"` : ''}>
        <span class="param-value">${displayVal}${unit ? '<small>' + unit + '</small>' : ''}</span>
      </div>
    `;
  }

  /**
   * Update all sliders and param-value spans in-place for a mutated layer,
   * animating slider thumbs smoothly via requestAnimationFrame.
   */
  _updateSlidersInPlace(layerId) {
    const layer = this._scenes.getLayer(layerId);
    if (!layer) return;

    const layerEl = this._container.querySelector(`[data-layer-id="${layerId}"].layer-item`);
    if (!layerEl) return;

    const preset = layer.voice?.preset || {};
    const adsr = preset.adsr || { a: 5, d: 120, s: 0.4, r: 200 };
    const filter = preset.filter || { type: 'lowpass', freq: 800, q: 2.0 };
    const effects = preset.effects || [];

    const sliders = layerEl.querySelectorAll('.param-slider');

    for (const slider of sliders) {
      const action = slider.dataset.action;
      const paramKey = slider.dataset.param;
      const divisor = parseFloat(slider.dataset.divisor) || 1;
      let newValue = null;
      let displayText = null;

      // Determine new value based on action type
      if (action === 'stability') {
        newValue = Math.round(layer.stability * 100);
        displayText = newValue + '%';
      } else if (action === 'shuffle') {
        newValue = Math.round((layer.shuffle?.value ?? 0) * 100);
        displayText = newValue + '%';
      } else if (action === 'gen-param' && paramKey && layer.params?.[paramKey]) {
        const param = layer.params[paramKey];
        newValue = param.value;
        const isFloat = param.step < 1;
        displayText = isFloat ? param.value.toFixed(2) : String(param.value);
      } else if (action === 'adsr-a') {
        newValue = adsr.a; displayText = adsr.a + '<small>ms</small>';
      } else if (action === 'adsr-d') {
        newValue = adsr.d; displayText = adsr.d + '<small>ms</small>';
      } else if (action === 'adsr-s') {
        newValue = Math.round(adsr.s * 100); displayText = newValue + '<small>%</small>';
      } else if (action === 'adsr-r') {
        newValue = adsr.r; displayText = adsr.r + '<small>ms</small>';
      } else if (action === 'filter-freq') {
        newValue = filter.freq; displayText = filter.freq + '<small>Hz</small>';
      } else if (action === 'filter-q') {
        const realVal = filter.q;
        newValue = Math.round(realVal * (divisor > 1 ? divisor : 1));
        displayText = (divisor > 1 ? (newValue / divisor).toFixed(1) : realVal.toFixed(1));
      } else if (action === 'fx-param') {
        // Effect chain param sliders — look up by effect id and param name
        const effectId = slider.dataset.effectId;
        const paramName = slider.dataset.paramName;
        const fx = effects.find(f => f.id === effectId);
        if (fx && paramName) {
          if (paramName === 'feedback') {
            newValue = Math.round((fx.feedback ?? 0.3) * 100);
            displayText = newValue + '<small>%</small>';
          } else if (paramName === 'mix') {
            newValue = Math.round(fx.mix ?? 20);
            displayText = newValue + '<small>%</small>';
          } else if (paramName === 'decay') {
            const decayVal = fx.decay || 1.5;
            newValue = Math.round(decayVal * (divisor > 1 ? divisor : 10));
            displayText = (divisor > 1 ? (newValue / divisor).toFixed(1) : decayVal.toFixed(1)) + 's';
          } else if (paramName === 'time') {
            newValue = fx.time || 200;
            displayText = newValue + '<small>ms</small>';
          } else if (paramName === 'drive') {
            newValue = fx.drive || 50;
            displayText = newValue + '<small>%</small>';
          } else if (paramName === 'tone') {
            newValue = fx.tone || 4000;
            displayText = newValue + '<small>Hz</small>';
          }
        }
      } else if (action === 'melody-octaves') {
        newValue = layer.melodicContext?.octaveRange || 1;
        displayText = newValue + 'oct';
      } else if (action === 'melody-interval') {
        newValue = layer.melodicContext?.rules?.maxInterval?.value ?? 4;
        displayText = String(newValue);
      } else if (action === 'melody-gravity') {
        newValue = Math.round((layer.melodicContext?.rules?.chordGravity?.value ?? 0.5) * 100);
        displayText = newValue + '%';
      } else if (action === 'melody-bias') {
        newValue = Math.round(((layer.melodicContext?.rules?.directionBias?.value ?? 0) + 1) * 50);
        displayText = String(newValue);
      } else if (action === 'sample-root') {
        newValue = preset.rootNote ?? 60;
        displayText = String(newValue);
      }

      if (newValue === null) continue;

      // Animate the slider value from current to new over ~300ms
      const oldValue = parseFloat(slider.value);
      const targetValue = newValue;

      // Update the display text immediately with flash
      const valueSpan = slider.parentElement?.querySelector('.param-value');
      if (valueSpan && displayText !== null) {
        if (displayText.includes('<')) {
          valueSpan.innerHTML = displayText;
        } else {
          valueSpan.textContent = displayText;
        }
        valueSpan.classList.add('mutated');
        setTimeout(() => valueSpan.classList.remove('mutated'), 300);
      }

      // If value hasn't changed, skip animation
      if (oldValue === targetValue) continue;

      // Animate slider thumb position
      const duration = 300;
      const startTime = performance.now();

      const animate = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(elapsed / duration, 1);
        // ease-out quad
        const eased = 1 - (1 - t) * (1 - t);
        const current = oldValue + (targetValue - oldValue) * eased;
        slider.value = current;
        if (t < 1) {
          requestAnimationFrame(animate);
        } else {
          slider.value = targetValue;
        }
      };
      requestAnimationFrame(animate);
    }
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
      if (action === 'sample-browse' && layerId) {
        e.stopPropagation();
        this._bus.emit('sample-panel:toggle', {});
      }
      if (action === 'sample-audition' && layerId) {
        e.stopPropagation();
        const sampleId = el.dataset.sampleId;
        if (sampleId && this._sampleLibrary) {
          this._bus.emit('sample:audition-request', { sampleId });
        }
      }
      if (action === 'add-layer') {
        this._bus.emit('layer:add-request', {});
      }
      if (action === 'add-effect' && layerId) {
        e.stopPropagation();
        const effectId = 'fx_' + Date.now();
        this._bus.emit('effect:add', { layerId, effect: { id: effectId, type: 'delay', time: 200, feedback: 0.3, mix: 20 } });
      }
      if (action === 'effect-remove' && layerId) {
        e.stopPropagation();
        const effectId = el.dataset.effectId;
        this._bus.emit('effect:remove', { layerId, effectId });
      }
      if (action === 'effect-move-up' && layerId) {
        e.stopPropagation();
        const effectId = el.dataset.effectId;
        this._bus.emit('effect:move', { layerId, effectId, direction: -1 });
      }
      if (action === 'effect-move-down' && layerId) {
        e.stopPropagation();
        const effectId = el.dataset.effectId;
        this._bus.emit('effect:move', { layerId, effectId, direction: 1 });
      }
      if (action === 'effect-bypass' && layerId) {
        e.stopPropagation();
        const effectId = el.dataset.effectId;
        this._bus.emit('effect:bypass', { layerId, effectId });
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

      if (action === 'fx-param') {
        const effectId = el.dataset.effectId;
        const paramName = el.dataset.paramName;
        const fx = preset.effects?.find(f => f.id === effectId);
        if (fx && paramName) {
          if (paramName === 'feedback') {
            fx.feedback = val / 100;
            if (valueSpan) valueSpan.innerHTML = val + '<small>%</small>';
          } else if (paramName === 'mix') {
            fx.mix = val;
            if (valueSpan) valueSpan.innerHTML = val + '<small>%</small>';
          } else if (paramName === 'decay') {
            fx.decay = realVal;
            if (valueSpan) valueSpan.textContent = realVal.toFixed(1) + 's';
          } else if (paramName === 'time') {
            fx.time = val;
            if (valueSpan) valueSpan.innerHTML = val + '<small>ms</small>';
          } else if (paramName === 'drive') {
            fx.drive = val;
            if (valueSpan) valueSpan.innerHTML = val + '<small>%</small>';
          } else if (paramName === 'tone') {
            fx.tone = val;
            if (valueSpan) valueSpan.innerHTML = val + '<small>Hz</small>';
          }
          // Emit event for live update of individual effect
          this._bus.emit('effect:param-changed', { layerId, effectId, params: { [paramName]: fx[paramName] } });
          return;
        }
      }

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
          layer.voice = { mode: 'sample', preset: { sampleId: 'kick', rootNote: 60, loopMode: 'oneshot', adsr: { a: 0, d: 50, s: 1, r: 50 }, filter: { type: 'lowpass', freq: 20000, q: 1 }, effects: [] } };
        } else {
          layer.voice = { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 5, d: 120, s: 0.3, r: 200 }, filter: { type: 'lowpass', freq: 1200, q: 2 }, effects: [] } };
        }
        this._bus.emit('voice:param-changed', { layerId, preset: layer.voice.preset });
        this._render();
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
      if (action === 'effect-type-change') {
        const effectId = el.dataset.effectId;
        this._bus.emit('effect:type-change', { layerId, effectId, newType: el.value });
        return; // handled by main.js, which will re-render
      }

      this._bus.emit('voice:param-changed', { layerId, preset });
    };
  }
}
