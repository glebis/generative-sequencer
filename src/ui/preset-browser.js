import { escapeHtml } from '../core/utils.js';
import { generateLayerSteps } from '../core/step-pipeline.js';

/**
 * Preset browser — modal overlay for discovering, loading, and saving presets.
 * Opens via a button in the transport bar or keyboard shortcut.
 */
export class PresetBrowser {
  constructor(bus, presetManager, sceneManager, registry) {
    this._bus = bus;
    this._presets = presetManager;
    this._scenes = sceneManager;
    this._registry = registry;
    this._visible = false;
    this._activeTag = null;
    this._searchQuery = '';
    this._mode = 'browse'; // 'browse' | 'save' | 'import'

    this._el = document.createElement('div');
    this._el.id = 'preset-browser';
    this._el.className = 'preset-overlay hidden';
    document.body.appendChild(this._el);

    this._bind();
  }

  _bind() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'p' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        this.toggle();
      }
      if (e.key === 'Escape' && this._visible) {
        this.hide();
      }
    });

    this._el.addEventListener('click', (e) => {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (!action) {
        // Click on backdrop
        if (e.target === this._el) this.hide();
        return;
      }

      const id = e.target.closest('[data-preset-id]')?.dataset.presetId;

      if (action === 'load-preset' && id) this._loadPreset(id);
      if (action === 'delete-preset' && id) this._deletePreset(id);
      if (action === 'export-preset' && id) this._exportPreset(id);
      if (action === 'filter-tag') {
        const tag = e.target.closest('[data-tag]')?.dataset.tag;
        this._activeTag = this._activeTag === tag ? null : tag;
        this._render();
      }
      if (action === 'show-save') { this._mode = 'save'; this._render(); }
      if (action === 'show-browse') { this._mode = 'browse'; this._render(); }
      if (action === 'save-preset') this._savePreset();
      if (action === 'close') this.hide();
      if (action === 'import-preset') { this._mode = 'import'; this._render(); }
      if (action === 'do-import') {
        const json = document.getElementById('preset-import-json')?.value;
        const errorEl = document.getElementById('preset-import-error');
        if (json) {
          const result = this._presets.importPreset(json);
          if (result) {
            this._mode = 'browse';
            this._render();
          } else {
            if (errorEl) { errorEl.textContent = 'Invalid preset format. Ensure it has "name" and "scene" fields.'; errorEl.style.display = 'block'; }
          }
        }
      }
    });

    this._el.addEventListener('input', (e) => {
      if (e.target.dataset.action === 'search') {
        this._searchQuery = e.target.value.toLowerCase();
        this._render();
      }
    });
  }

  toggle() {
    this._visible ? this.hide() : this.show();
  }

  show() {
    this._visible = true;
    this._mode = 'browse';
    this._activeTag = null;
    this._searchQuery = '';
    this._el.classList.remove('hidden');
    this._render();
  }

  hide() {
    this._visible = false;
    this._el.classList.add('hidden');
  }

  _render() {
    if (this._mode === 'save') {
      this._renderSaveMode();
    } else if (this._mode === 'import') {
      this._renderImportMode();
    } else {
      this._renderBrowseMode();
    }
  }

  _renderBrowseMode() {
    const allPresets = this._presets.getAllPresets();
    const tags = this._presets.getAllTags();

    let filtered = allPresets;
    if (this._activeTag) {
      filtered = filtered.filter(p => p.tags?.includes(this._activeTag));
    }
    if (this._searchQuery) {
      filtered = filtered.filter(p =>
        p.name.toLowerCase().includes(this._searchQuery) ||
        p.description?.toLowerCase().includes(this._searchQuery)
      );
    }

    const builtIn = filtered.filter(p => p.source === 'built-in');
    const user = filtered.filter(p => p.source === 'user');

    this._el.innerHTML = `
      <div class="preset-panel">
        <div class="preset-header">
          <h2>Presets</h2>
          <div class="preset-header-actions">
            <button class="preset-btn" data-action="show-save">Save Current</button>
            <button class="preset-btn" data-action="import-preset">Import</button>
            <button class="preset-btn preset-close" data-action="close">&times;</button>
          </div>
        </div>

        <input type="text" class="preset-search" placeholder="Search presets..."
               data-action="search" value="${this._searchQuery}">

        ${tags.length > 0 ? `
          <div class="preset-tags">
            ${tags.map(tag => `
              <span class="preset-tag ${this._activeTag === tag ? 'active' : ''}"
                    data-action="filter-tag" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</span>
            `).join('')}
          </div>
        ` : ''}

        <div class="preset-list">
          ${builtIn.length > 0 ? `
            <div class="preset-section-label">Built-in</div>
            ${builtIn.map(p => this._renderPresetCard(p)).join('')}
          ` : ''}
          ${user.length > 0 ? `
            <div class="preset-section-label">Your Presets</div>
            ${user.map(p => this._renderPresetCard(p, true)).join('')}
          ` : ''}
          ${filtered.length === 0 ? `
            <div class="preset-empty">No presets found</div>
          ` : ''}
        </div>
      </div>
    `;
  }

  _renderPresetCard(preset, deletable = false) {
    return `
      <div class="preset-card" data-preset-id="${preset.id}">
        <div class="preset-card-main" data-action="load-preset" data-preset-id="${preset.id}">
          <div class="preset-card-name">${escapeHtml(preset.name)}</div>
          <div class="preset-card-desc">${escapeHtml(preset.description || '')}</div>
          <div class="preset-card-meta">
            ${preset.scene?.bpm ? `<span>${preset.scene.bpm} BPM</span>` : ''}
            ${preset.scene?.layers ? `<span>${preset.scene.layers.length} layers</span>` : ''}
            ${preset.tags?.map(t => `<span class="preset-card-tag">${escapeHtml(t)}</span>`).join('') || ''}
          </div>
        </div>
        <div class="preset-card-actions">
          <button class="preset-card-btn" data-action="export-preset" data-preset-id="${preset.id}" title="Export">&#8599;</button>
          ${deletable ? `<button class="preset-card-btn preset-card-delete" data-action="delete-preset" data-preset-id="${preset.id}" title="Delete">&times;</button>` : ''}
        </div>
      </div>
    `;
  }

  _renderSaveMode() {
    const scene = this._scenes.getActiveScene();
    this._el.innerHTML = `
      <div class="preset-panel">
        <div class="preset-header">
          <h2>Save Preset</h2>
          <div class="preset-header-actions">
            <button class="preset-btn" data-action="show-browse">&larr; Back</button>
            <button class="preset-btn preset-close" data-action="close">&times;</button>
          </div>
        </div>
        <div class="preset-save-form">
          <label>Name</label>
          <input type="text" id="preset-save-name" class="preset-input"
                 value="${scene?.name || 'My Preset'}" placeholder="Preset name">
          <label>Description</label>
          <input type="text" id="preset-save-desc" class="preset-input"
                 placeholder="Short description">
          <label>Tags <span style="color:#555">(comma-separated)</span></label>
          <input type="text" id="preset-save-tags" class="preset-input"
                 placeholder="ambient, minimal, polyrhythm">
          <div class="preset-save-preview">
            <span>${scene?.layers?.length || 0} layers</span>
            <span>${scene?.bpm || 120} BPM</span>
          </div>
          <button class="preset-btn preset-btn-primary" data-action="save-preset">Save Preset</button>
        </div>
      </div>
    `;
  }

  _loadPreset(id) {
    const preset = this._presets.getPresetById(id);
    if (!preset?.scene) return;

    const scene = this._scenes.createScene(preset.name, preset.scene.bpm);

    if (preset.scene.scaleContext) {
      scene.scaleContext = { ...preset.scene.scaleContext };
    }
    if (preset.scene.chordProgression) {
      scene.chordProgression = { ...preset.scene.chordProgression, currentIndex: 0, cycleCounter: 0 };
    }

    // Switch to the new scene
    this._scenes.setActiveScene(scene.id);

    // Add layers from preset
    for (const layerData of preset.scene.layers) {
      const layer = this._scenes.addLayer({
        generatorId: layerData.generatorId,
        params: JSON.parse(JSON.stringify(layerData.params)),
        color: layerData.color,
        voice: JSON.parse(JSON.stringify(layerData.voice)),
        stability: layerData.stability,
        melodicContext: layerData.melodicContext ? JSON.parse(JSON.stringify(layerData.melodicContext)) : null,
        scaleOverride: layerData.scaleOverride ? { ...layerData.scaleOverride } : null,
      });
      // Generate cached steps using full pipeline
      if (layer) {
        layer._cachedSteps = generateLayerSteps(layer, scene, this._registry, Date.now());
      }
    }

    this._bus.emit('preset:loaded', { preset });
    this.hide();
  }

  _savePreset() {
    const name = document.getElementById('preset-save-name')?.value?.trim();
    const desc = document.getElementById('preset-save-desc')?.value?.trim();
    const tagsRaw = document.getElementById('preset-save-tags')?.value?.trim();
    const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];

    if (!name) return;

    const scene = this._scenes.getActiveScene();
    if (!scene) return;

    // Serialize scene data (without runtime fields like _cachedSteps)
    const sceneData = {
      bpm: scene.bpm,
      scaleContext: scene.scaleContext,
      chordProgression: { ...scene.chordProgression, currentIndex: 0, cycleCounter: 0 },
      layers: scene.layers.map(l => ({
        generatorId: l.generatorId,
        params: JSON.parse(JSON.stringify(l.params)),
        voice: JSON.parse(JSON.stringify(l.voice)),
        color: l.color,
        stability: l.stability,
        melodicContext: l.melodicContext ? JSON.parse(JSON.stringify(l.melodicContext)) : null,
        scaleOverride: l.scaleOverride ? { ...l.scaleOverride } : null,
      })),
    };

    this._presets.savePreset(name, desc, tags, sceneData);
    this._mode = 'browse';
    this._render();
  }

  _deletePreset(id) {
    this._bus.emit('preset:delete-request', { presetId: id });
  }

  _exportPreset(id) {
    const json = this._presets.exportPreset(id);
    if (json) {
      navigator.clipboard.writeText(json).then(() => {
        // Brief visual feedback
        const card = this._el.querySelector(`[data-preset-id="${id}"]`);
        if (card) {
          card.style.outline = '1px solid #4af626';
          setTimeout(() => card.style.outline = '', 600);
        }
      });
    }
  }

  _renderImportMode() {
    this._el.innerHTML = `
      <div class="preset-panel">
        <div class="preset-header">
          <h2>Import Preset</h2>
          <div class="preset-header-actions">
            <button class="preset-btn" data-action="show-browse">&larr; Back</button>
            <button class="preset-btn preset-close" data-action="close">&times;</button>
          </div>
        </div>
        <div class="preset-save-form">
          <label>Paste preset JSON</label>
          <textarea id="preset-import-json" class="preset-input" rows="10"
                    placeholder='{"name": "My Preset", "scene": {...}}'
                    style="resize:vertical;font-family:inherit;font-size:11px"></textarea>
          <div id="preset-import-error" style="color:var(--danger,#f66);font-size:11px;margin-top:6px;display:none"></div>
          <button class="preset-btn preset-btn-primary" data-action="do-import">Import Preset</button>
        </div>
      </div>
    `;
  }
}
