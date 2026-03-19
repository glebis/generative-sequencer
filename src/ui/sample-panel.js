// src/ui/sample-panel.js
import { escapeHtml } from '../core/utils.js';

export class SamplePanel {
  constructor(container, bus, sceneManager, synthCore, sampleLibrary) {
    this._container = container;
    this._bus = bus;
    this._scenes = sceneManager;
    this._synth = synthCore;
    this._lib = sampleLibrary;
    this._visible = false;
    this._activeCat = 'all';
    this._selectedSampleId = null;
    this._auditionSource = null;
    this._contextMenu = null;

    this._el = document.createElement('div');
    this._el.className = 'sp-panel hidden';
    this._container.appendChild(this._el);

    // Hidden file input for import
    this._fileInput = document.createElement('input');
    this._fileInput.type = 'file';
    this._fileInput.accept = 'audio/*';
    this._fileInput.multiple = true;
    this._fileInput.style.display = 'none';
    this._container.appendChild(this._fileInput);
    this._fileInput.addEventListener('change', () => this._handleFileImport(this._fileInput.files));

    bus.on('sample-panel:toggle', () => this.toggle());
    bus.on('sample:added', () => this._renderList());
    bus.on('sample:deleted', () => this._renderList());
    bus.on('sample:renamed', () => this._renderList());

    this._render();
  }

  get selectedSampleId() { return this._selectedSampleId; }

  toggle() { this._visible ? this.hide() : this.show(); }

  show() {
    this._visible = true;
    this._el.classList.remove('hidden');
    this._render();
  }

  hide() {
    this._visible = false;
    this._el.classList.add('hidden');
    this._stopAudition();
    this._dismissContextMenu();
  }

  _render() {
    const bpm = this._scenes.getActiveScene()?.bpm || 120;
    this._el.innerHTML = `
      <div class="sp-header">
        <span>Sample Library</span>
        <span style="cursor:pointer" data-action="sp-close">&times;</span>
      </div>
      <div class="sp-body">
        <div class="sp-action-row">
          <button class="sp-rec-btn" data-action="sp-rec">&#9679; Rec</button>
          <div class="sp-length-selector" data-action="sp-length">
            <button class="sp-len-btn sp-len-btn--active" data-bars="0">free</button>
            <button class="sp-len-btn" data-bars="1">1</button>
            <button class="sp-len-btn" data-bars="2">2</button>
            <button class="sp-len-btn" data-bars="4">4</button>
            <button class="sp-len-btn" data-bars="8">8</button>
            <button class="sp-len-btn" data-bars="custom">...</button>
          </div>
          <input class="sp-len-custom" type="number" min="1" max="64" value="16" data-action="sp-custom-bars">
          <button class="sp-import-btn" data-action="sp-import">+</button>
        </div>
        <div class="sp-duration-hint" id="sp-duration-hint"></div>
        <div class="sp-recorder" id="sp-recorder"></div>
        <div class="sp-cat-tabs" id="sp-cat-tabs">
          <button class="sp-cat-tab sp-cat-tab--active" data-cat="all">All</button>
          <button class="sp-cat-tab" data-cat="drums">Drums</button>
          <button class="sp-cat-tab" data-cat="recorded">Recorded</button>
          <button class="sp-cat-tab" data-cat="imported">Imported</button>
        </div>
        <div class="sp-sample-list" id="sp-sample-list"></div>
        <div class="sp-drop-zone" data-action="sp-drop">Drop audio or click to import</div>
      </div>
    `;
    this._updateDurationHint();
    this._renderList();
    this._bind();
  }

  _renderList() {
    const listEl = this._el.querySelector('#sp-sample-list');
    if (!listEl) return;
    const items = this._lib.list();
    const filtered = this._activeCat === 'all' ? items : items.filter(s => s.category === this._activeCat);

    listEl.innerHTML = filtered.map(s => `
      <div class="sp-sample-row ${s.id === this._selectedSampleId ? 'sp-sample-row--selected' : ''}" data-sample-id="${escapeHtml(s.id)}">
        <div class="sp-sample-wf"><canvas width="88" height="44" data-sample-id="${escapeHtml(s.id)}"></canvas></div>
        <div class="sp-sample-info">
          <div class="sp-sample-name">${escapeHtml(s.id)}</div>
          <div class="sp-sample-meta">${escapeHtml(s.category)} &middot; ${s.duration.toFixed(1)}s</div>
        </div>
        <button class="sp-play-btn" data-action="sp-audition" data-sample-id="${escapeHtml(s.id)}">&#9654;</button>
      </div>
    `).join('');

    // Draw waveform thumbnails
    listEl.querySelectorAll('.sp-sample-wf canvas').forEach(canvas => {
      const id = canvas.dataset.sampleId;
      const peaks = this._lib.getWaveformPeaks(id);
      if (peaks) this._drawMiniWaveform(canvas, peaks, id === this._selectedSampleId);
    });
  }

  _drawMiniWaveform(canvas, peaks, selected) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = selected ? '#4af626' : '#555';
    ctx.globalAlpha = selected ? 0.7 : 0.5;
    const barW = (w - (peaks.length - 1)) / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const barH = peaks[i] * (h - 8);
      ctx.fillRect(i * (barW + 1), (h - barH) / 2, barW, barH);
    }
  }

  _updateDurationHint() {
    const hint = this._el.querySelector('#sp-duration-hint');
    if (!hint) return;
    const bars = this._selectedBars || 0;
    const bpm = this._scenes.getActiveScene()?.bpm || 120;
    if (bars === 0) {
      hint.textContent = 'free length \u2014 manual stop';
    } else {
      const dur = (bars * 4 * 60 / bpm).toFixed(1);
      hint.textContent = `${bars} bar${bars > 1 ? 's' : ''} = ${dur}s @ ${bpm} bpm`;
    }
  }

  _bind() {
    this._selectedBars = 0;

    this._el.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) {
        // Click on sample row (not a button inside it)
        const row = e.target.closest('.sp-sample-row');
        if (row && !e.target.closest('.sp-play-btn')) {
          this._selectedSampleId = row.dataset.sampleId;
          this._bus.emit('sample:select', { sampleId: this._selectedSampleId });
          this._renderList();
        }
        return;
      }

      const action = el.dataset.action;
      if (action === 'sp-close') this.hide();
      if (action === 'sp-import') this._fileInput.click();
      if (action === 'sp-drop') this._fileInput.click();
      if (action === 'sp-audition') this._toggleAudition(el.dataset.sampleId);
    });

    // Length selector
    this._el.querySelector('.sp-length-selector')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.sp-len-btn');
      if (!btn) return;
      this._el.querySelectorAll('.sp-len-btn').forEach(b => b.classList.remove('sp-len-btn--active'));
      btn.classList.add('sp-len-btn--active');
      const v = btn.dataset.bars;
      const customInput = this._el.querySelector('.sp-len-custom');
      if (v === 'custom') {
        customInput.classList.add('sp-len-custom--visible');
        customInput.focus();
        this._selectedBars = parseInt(customInput.value) || 16;
      } else {
        customInput.classList.remove('sp-len-custom--visible');
        this._selectedBars = parseInt(v);
      }
      this._updateDurationHint();
    });

    // Custom bar input
    this._el.querySelector('[data-action="sp-custom-bars"]')?.addEventListener('input', (e) => {
      this._selectedBars = Math.max(1, Math.min(64, parseInt(e.target.value) || 1));
      this._updateDurationHint();
    });

    // Category tabs
    this._el.querySelector('#sp-cat-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('.sp-cat-tab');
      if (!tab) return;
      this._activeCat = tab.dataset.cat;
      this._el.querySelectorAll('.sp-cat-tab').forEach(t => t.classList.remove('sp-cat-tab--active'));
      tab.classList.add('sp-cat-tab--active');
      this._renderList();
    });

    // Right-click context menu
    this._el.querySelector('#sp-sample-list')?.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.sp-sample-row');
      if (!row) return;
      e.preventDefault();
      this._showContextMenu(e.clientX, e.clientY, row.dataset.sampleId);
    });

    // Drop zone
    const dropZone = this._el.querySelector('.sp-drop-zone');
    if (dropZone) {
      dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('sp-drop-zone--active'); });
      dropZone.addEventListener('dragleave', () => dropZone.classList.remove('sp-drop-zone--active'));
      dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('sp-drop-zone--active');
        if (e.dataTransfer.files.length) this._handleFileImport(e.dataTransfer.files);
      });
    }

    // Dismiss context menu on click outside
    document.addEventListener('click', () => this._dismissContextMenu());
  }

  // --- Audition ---
  _toggleAudition(sampleId) {
    if (this._auditionSource) {
      this._stopAudition();
      return;
    }
    const buffer = this._lib.get(sampleId);
    if (!buffer) return;
    const ctx = this._synth.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this._synth.masterGain);
    source.onended = () => { this._auditionSource = null; };
    source.start();
    this._auditionSource = source;
  }

  _stopAudition() {
    if (this._auditionSource) {
      try { this._auditionSource.stop(); } catch (_) {}
      this._auditionSource = null;
    }
  }

  // --- Import ---
  async _handleFileImport(files) {
    const ctx = this._synth.ctx;
    for (const file of files) {
      try {
        const { id, buffer } = await this._lib.loadFromFile(ctx, file, 'imported');
        // Warn on large files (> 30s) but still import
        if (buffer.duration > 30) {
          console.warn(`Large sample imported: ${id} (${buffer.duration.toFixed(1)}s)`);
          // Show advisory in duration hint area briefly
          const hint = this._el.querySelector('#sp-duration-hint');
          if (hint) {
            const orig = hint.textContent;
            hint.textContent = `Warning: ${id} is ${buffer.duration.toFixed(1)}s (large)`;
            hint.style.color = 'var(--danger)';
            setTimeout(() => { hint.textContent = orig; hint.style.color = ''; }, 3000);
          }
        }
        this._bus.emit('sample:added', { id, category: 'imported' });
      } catch (err) {
        console.warn('Import failed:', err.message);
      }
    }
  }

  // --- Context menu ---
  _showContextMenu(x, y, sampleId) {
    this._dismissContextMenu();
    const meta = this._lib.getMeta(sampleId);
    if (!meta) return;
    const isDrum = meta.category === 'drums';

    const menu = document.createElement('div');
    menu.className = 'sp-context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.innerHTML = `
      <div class="sp-context-item" data-ctx-action="rename" data-sample-id="${escapeHtml(sampleId)}">Rename</div>
      <div class="sp-context-item sp-context-item--danger ${isDrum ? 'sp-context-item--disabled' : ''}"
           data-ctx-action="delete" data-sample-id="${escapeHtml(sampleId)}">Delete</div>
    `;
    menu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-ctx-action]');
      if (!item) return;
      const action = item.dataset.ctxAction;
      const id = item.dataset.sampleId;
      if (action === 'delete' && !isDrum) {
        // Show inline confirmation instead of immediate delete
        item.textContent = 'Confirm delete?';
        item.style.fontWeight = '600';
        item.dataset.ctxAction = 'confirm-delete';
        return; // don't dismiss — wait for second click
      }
      if (action === 'confirm-delete') {
        if (this._lib.delete(id)) {
          this._bus.emit('sample:deleted', { id });
          this._renderList();
        }
      }
      if (action === 'rename') {
        this._startInlineRename(id);
      }
      this._dismissContextMenu();
    });
    document.body.appendChild(menu);
    this._contextMenu = menu;
  }

  _dismissContextMenu() {
    if (this._contextMenu) {
      this._contextMenu.remove();
      this._contextMenu = null;
    }
  }

  _startInlineRename(sampleId) {
    const nameEl = this._el.querySelector(`.sp-sample-row[data-sample-id="${sampleId}"] .sp-sample-name`);
    if (!nameEl) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = sampleId;
    input.style.cssText = 'font-size:10px;background:var(--bg-base);border:1px solid var(--accent);color:var(--accent);padding:1px 4px;border-radius:2px;width:100%;font-family:inherit;outline:none;';
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    const commit = () => {
      const newName = input.value.trim();
      if (newName && newName !== sampleId) {
        if (this._lib.rename(sampleId, newName)) {
          if (this._selectedSampleId === sampleId) this._selectedSampleId = newName;
          this._bus.emit('sample:renamed', { id: sampleId, newName });
        }
      }
      this._renderList();
    };
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { input.value = sampleId; input.blur(); }
    });
  }
}
