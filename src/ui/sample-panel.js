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
    this._micRecorder = null; // lazy-init on first Rec press
    this._recState = 'idle'; // idle | recording | trim
    this._recordedBuffer = null;
    this._trimStart = 0;
    this._trimEnd = 1; // ratio 0-1
    this._recStartTime = 0;
    this._recAnimFrame = null;
    this._liveWaveformData = null;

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
      if (action === 'sp-rec') this._handleRecToggle();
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
  async _toggleAudition(sampleId) {
    if (this._auditionSource) {
      this._stopAudition();
      return;
    }
    const buffer = this._lib.get(sampleId);
    if (!buffer) return;
    await this._synth.init();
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

  // --- Recorder ---
  async _handleRecToggle() {
    if (this._recState === 'idle') {
      await this._startRecording();
    } else if (this._recState === 'recording') {
      await this._stopRecording();
    }
  }

  async _startRecording() {
    // Ensure AudioContext is initialized (requires user gesture — we're in a click handler)
    await this._synth.init();

    const { MicRecorder } = await import('../audio/mic-recorder.js');
    if (!this._micRecorder) {
      this._micRecorder = new MicRecorder(this._synth.ctx);
    }

    // Resume AudioContext if suspended
    if (this._synth.ctx.state === 'suspended') await this._synth.ctx.resume();

    // Populate device list
    const recEl = this._el.querySelector('#sp-recorder');
    const devices = await this._micRecorder.enumerateDevices();

    // Handle no-devices edge case
    if (devices.length === 0) {
      recEl.innerHTML = `<div style="color:var(--text-dim);font-size:10px;padding:8px">No audio input devices found</div>`;
      recEl.classList.add('sp-recorder--open');
      return;
    }

    const deviceId = devices[0]?.deviceId || undefined;
    const bars = this._selectedBars || 0;
    const bpm = this._scenes.getActiveScene()?.bpm || 120;

    // Build recorder UI
    recEl.innerHTML = `
      <select class="sp-device-select" id="sp-device-select">
        ${devices.map(d => `<option value="${d.deviceId}">${escapeHtml(d.label || 'Microphone')}</option>`).join('')}
      </select>
      <div class="sp-waveform sp-waveform--recording" id="sp-waveform">
        <canvas id="sp-wf-canvas"></canvas>
        <div class="sp-bar-grid" id="sp-bar-grid"></div>
      </div>
      <div class="sp-progress-row">
        <div class="sp-bar-text" id="sp-bar-text"></div>
        <div class="sp-progress-track"><div class="sp-progress-fill" id="sp-progress-fill"></div></div>
        <div class="sp-time-left" id="sp-time-display"></div>
      </div>
      <div class="sp-rec-footer">
        <span class="sp-rec-status--${bars > 0 ? 'synced' : 'live'}" id="sp-rec-status">
          ${bars > 0 ? `synced @ ${bpm} bpm` : 'recording'}
        </span>
      </div>
    `;

    // Render bar grid
    if (bars > 0) this._renderBarGrid(bars);

    // Expand recorder
    recEl.classList.add('sp-recorder--open', 'sp-recorder--recording');

    // Update button
    const recBtn = this._el.querySelector('[data-action="sp-rec"]');
    recBtn.innerHTML = '&#9632; Stop';
    recBtn.classList.add('sp-rec-btn--recording');

    // Start mic recording
    const selectedDeviceId = this._el.querySelector('#sp-device-select')?.value || deviceId;
    this._recState = 'recording';
    this._recStartTime = performance.now();

    this._micRecorder.onWaveformData((data) => this._drawLiveWaveform(data));

    try {
      await this._micRecorder.start({ deviceId: selectedDeviceId, bars, bpm });
      // For bar-synced, handle auto-stop
      if (bars > 0) {
        const totalMs = bars * 4 * (60 / bpm) * 1000;
        this._autoStopTimeout = setTimeout(() => {
          if (this._recState === 'recording') this._stopRecording();
        }, totalMs + 200); // small buffer
      }
      this._startRecAnimation(bars, bpm);
    } catch (err) {
      recEl.innerHTML = `<div style="color:var(--danger);font-size:10px;padding:8px">Microphone access required</div>`;
      this._recState = 'idle';
      recBtn.innerHTML = '&#9679; Rec';
      recBtn.classList.remove('sp-rec-btn--recording');
    }
  }

  async _stopRecording() {
    if (this._recState !== 'recording') return;
    if (this._autoStopTimeout) { clearTimeout(this._autoStopTimeout); this._autoStopTimeout = null; }
    this._stopRecAnimation();

    try {
      this._recordedBuffer = await this._micRecorder.stop();
    } catch (err) {
      console.warn('Recording failed:', err);
      this._recState = 'idle';
      this._renderRecorderIdle();
      const hint = this._el.querySelector('#sp-duration-hint');
      if (hint) {
        const orig = hint.textContent;
        hint.textContent = `Recording failed: ${err.message || 'decode error'}`;
        hint.style.color = 'var(--danger)';
        setTimeout(() => { hint.textContent = orig; hint.style.color = ''; }, 3000);
      }
      return;
    }

    // stop() returns null if recorder was already stopped (race with auto-stop)
    if (!this._recordedBuffer) {
      this._recState = 'idle';
      this._renderRecorderIdle();
      return;
    }

    // Check minimum duration — show brief message instead of silent discard
    if (this._recordedBuffer.duration < 0.05) {
      this._recordedBuffer = null;
      this._recState = 'idle';
      this._renderRecorderIdle();
      const hint = this._el.querySelector('#sp-duration-hint');
      if (hint) {
        const orig = hint.textContent;
        hint.textContent = 'Recording too short';
        hint.style.color = 'var(--danger)';
        setTimeout(() => { hint.textContent = orig; hint.style.color = ''; }, 2000);
      }
      return;
    }

    this._recState = 'trim';
    this._trimStart = 0;
    this._trimEnd = 1;
    this._renderTrimUI();
  }

  _renderRecorderIdle() {
    const recEl = this._el.querySelector('#sp-recorder');
    recEl.innerHTML = '';
    recEl.classList.remove('sp-recorder--open', 'sp-recorder--recording');
    const recBtn = this._el.querySelector('[data-action="sp-rec"]');
    recBtn.innerHTML = '&#9679; Rec';
    recBtn.classList.remove('sp-rec-btn--recording');
  }

  _renderTrimUI() {
    const recEl = this._el.querySelector('#sp-recorder');
    const recBtn = this._el.querySelector('[data-action="sp-rec"]');
    recBtn.innerHTML = '&#9679; Rec';
    recBtn.classList.remove('sp-rec-btn--recording');
    recEl.classList.remove('sp-recorder--recording');

    recEl.innerHTML = `
      <div class="sp-waveform sp-waveform--trim" id="sp-waveform">
        <canvas id="sp-wf-canvas"></canvas>
        <div class="sp-bar-grid" id="sp-bar-grid"></div>
        <div class="sp-trim-region" id="sp-trim-region"></div>
        <div class="sp-trim-handle" id="sp-trim-left" style="left:0%"></div>
        <div class="sp-trim-handle" id="sp-trim-right" style="right:0%"></div>
      </div>
      <div class="sp-rec-footer">
        <span style="font-size:9px;color:var(--accent)">drag handles to trim</span>
        <span style="font-size:9px;color:var(--text-dim)" id="sp-trim-time">${this._recordedBuffer.duration.toFixed(1)}s</span>
      </div>
      <div class="sp-trim-actions">
        <button class="sp-trim-btn sp-trim-btn--discard" data-action="sp-trim-discard">Discard</button>
        <button class="sp-trim-btn" data-action="sp-trim-play">&#9654; Play</button>
        <button class="sp-trim-btn sp-trim-btn--save" data-action="sp-trim-save">Save</button>
      </div>
    `;

    // Draw static waveform
    this._drawStaticWaveform();

    // Render bar grid if bar-synced
    const bars = this._selectedBars || 0;
    if (bars > 0) this._renderBarGrid(bars);

    // Bind trim handles (drag)
    this._bindTrimHandles();

    // Bind trim action buttons
    recEl.addEventListener('click', (e) => {
      const act = e.target.closest('[data-action]');
      if (!act) return;
      if (act.dataset.action === 'sp-trim-discard') {
        this._recordedBuffer = null;
        this._recState = 'idle';
        this._renderRecorderIdle();
      }
      if (act.dataset.action === 'sp-trim-play') this._auditionTrim();
      if (act.dataset.action === 'sp-trim-save') this._saveTrimmed();
    });
  }

  _bindTrimHandles() {
    const wfEl = this._el.querySelector('#sp-waveform');
    const leftHandle = this._el.querySelector('#sp-trim-left');
    const rightHandle = this._el.querySelector('#sp-trim-right');
    const region = this._el.querySelector('#sp-trim-region');
    if (!wfEl || !leftHandle || !rightHandle) return;

    const bpm = this._scenes.getActiveScene()?.bpm || 120;
    const beatDur = 60 / bpm;
    const barDur = beatDur * 4;
    const totalDur = this._recordedBuffer.duration;
    const bars = this._selectedBars || 0;

    const snap = (ratio, e) => {
      if (bars <= 0 || e?.shiftKey) return ratio; // no snap in free mode or with shift
      const seconds = ratio * totalDur;
      const snapUnit = e?.metaKey || e?.ctrlKey ? barDur : beatDur;
      const snapped = Math.round(seconds / snapUnit) * snapUnit;
      return Math.max(0, Math.min(1, snapped / totalDur));
    };

    const updateRegion = () => {
      region.style.left = `${this._trimStart * 100}%`;
      region.style.right = `${(1 - this._trimEnd) * 100}%`;
      leftHandle.style.left = `${this._trimStart * 100}%`;
      rightHandle.style.right = `${(1 - this._trimEnd) * 100}%`;
      const trimDur = (this._trimEnd - this._trimStart) * totalDur;
      const timeEl = this._el.querySelector('#sp-trim-time');
      if (timeEl) timeEl.textContent = `${trimDur.toFixed(1)}s`;
    };

    const makeDraggable = (handle, getSetter) => {
      let dragging = false;
      handle.addEventListener('mousedown', (e) => {
        e.preventDefault();
        dragging = true;
        const onMove = (me) => {
          if (!dragging) return;
          const rect = wfEl.getBoundingClientRect();
          let ratio = (me.clientX - rect.left) / rect.width;
          ratio = Math.max(0, Math.min(1, ratio));
          ratio = snap(ratio, me);
          getSetter(ratio);
          updateRegion();
        };
        const onUp = () => { dragging = false; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
    };

    makeDraggable(leftHandle, (r) => { this._trimStart = Math.min(r, this._trimEnd - 0.01); });
    makeDraggable(rightHandle, (r) => { this._trimEnd = Math.max(r, this._trimStart + 0.01); });
    updateRegion();
  }

  _auditionTrim() {
    this._stopAudition();
    const buf = this._recordedBuffer;
    if (!buf) return;
    const ctx = this._synth.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.connect(this._synth.masterGain);
    const start = this._trimStart * buf.duration;
    const dur = (this._trimEnd - this._trimStart) * buf.duration;
    source.start(0, start, dur);
    source.onended = () => { this._auditionSource = null; };
    this._auditionSource = source;
  }

  _saveTrimmed() {
    const buf = this._recordedBuffer;
    if (!buf) return;
    const sr = buf.sampleRate;
    const startSample = Math.round(this._trimStart * buf.duration * sr);
    const endSample = Math.round(this._trimEnd * buf.duration * sr);
    const length = endSample - startSample;
    if (length <= 0) return;

    const cropped = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length, sampleRate: sr });
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      cropped.copyToChannel(src.subarray(startSample, endSample), ch);
    }

    const id = this._lib.addWithUniqueId('rec', cropped, 'recorded');
    this._bus.emit('sample:added', { id, category: 'recorded' });

    this._recordedBuffer = null;
    this._recState = 'idle';
    this._renderRecorderIdle();
  }

  // --- Animation helpers ---
  _renderBarGrid(bars) {
    const grid = this._el.querySelector('#sp-bar-grid');
    if (!grid || bars <= 0) return;
    grid.innerHTML = Array.from({ length: bars }, (_, i) => {
      const beats = Array.from({ length: 3 }, (_, b) =>
        `<div class="sp-beat-div" style="left:${((b + 1) / 4) * 100}%"></div>`
      ).join('');
      return `<div class="sp-bar-cell" data-bar="${i}"><span class="sp-bar-label">${i + 1}</span>${beats}</div>`;
    }).join('');
  }

  _startRecAnimation(bars, bpm) {
    const canvas = this._el.querySelector('#sp-wf-canvas');
    const progressFill = this._el.querySelector('#sp-progress-fill');
    const timeDisplay = this._el.querySelector('#sp-time-display');
    const barText = this._el.querySelector('#sp-bar-text');
    if (!canvas) return;

    const totalDur = bars > 0 ? bars * 4 * (60 / bpm) : Infinity;
    const barDur = 4 * (60 / bpm);
    let waveData = [];

    const tick = () => {
      if (this._recState !== 'recording') return;
      const elapsed = (performance.now() - this._recStartTime) / 1000;
      const ctx2d = canvas.getContext('2d');
      const w = canvas.width = canvas.offsetWidth * 2;
      const h = canvas.height = canvas.offsetHeight * 2;
      ctx2d.clearRect(0, 0, w, h);

      // Use real analyser data if available, fallback to synthetic
      let v;
      if (this._liveWaveformData && this._liveWaveformData.length > 0) {
        // Compute RMS from Uint8Array time-domain data (centered at 128)
        let sum = 0;
        for (let i = 0; i < this._liveWaveformData.length; i++) {
          const sample = (this._liveWaveformData[i] - 128) / 128;
          sum += sample * sample;
        }
        v = Math.sqrt(sum / this._liveWaveformData.length) * 3; // amplify for visibility
        v = Math.min(1, Math.max(0.05, v));
      } else {
        v = Math.sin(elapsed * 8) * 0.3 + Math.random() * 0.4 + 0.15;
      }
      waveData.push(v);
      if (waveData.length > 200) waveData.shift();

      const barW = Math.max(2, w / 140);
      const gap = 1;
      const maxBars2 = Math.floor(w / (barW + gap));
      const visible = waveData.slice(-maxBars2);
      visible.forEach((val, i) => {
        const barH = val * (h - 10);
        const x = i * (barW + gap);
        const y = (h - barH) / 2;
        ctx2d.fillStyle = val > 0.7 ? `rgba(246,102,102,${0.5 + val * 0.3})` : `rgba(246,140,102,${0.4 + val * 0.3})`;
        ctx2d.fillRect(x, y, barW, barH);
      });

      // Timer
      const mins = Math.floor(elapsed / 60);
      const secs = Math.floor(elapsed % 60);
      const ms = Math.floor((elapsed * 10) % 10);
      const elapsedStr = `${mins}:${String(secs).padStart(2, '0')}.${ms}`;

      if (bars > 0 && totalDur !== Infinity) {
        const progress = Math.min(elapsed / totalDur, 1);
        const remaining = Math.max(0, totalDur - elapsed);
        const rMins = Math.floor(remaining / 60);
        const rSecs = Math.floor(remaining % 60);
        const rMs = Math.floor((remaining * 10) % 10);

        if (progressFill) {
          progressFill.style.width = `${progress * 100}%`;
          progressFill.className = 'sp-progress-fill' +
            (progress > 0.9 ? ' sp-progress-fill--danger' : progress > 0.75 ? ' sp-progress-fill--ending' : '');
        }
        if (timeDisplay) timeDisplay.innerHTML = `${elapsedStr} / ${rMins}:${String(rSecs).padStart(2, '0')}.${rMs}`;

        const currentBar = Math.min(Math.floor(elapsed / barDur), bars - 1);
        if (barText) barText.innerHTML = `bar ${currentBar + 1}/${bars}`;

        this._el.querySelectorAll('.sp-bar-cell').forEach((cell, i) => {
          cell.classList.toggle('sp-bar-cell--current', i === currentBar);
          cell.classList.toggle('sp-bar-cell--filled', i < currentBar);
        });
      } else {
        if (timeDisplay) timeDisplay.textContent = elapsedStr;
        if (barText) barText.textContent = 'free';
      }

      this._recAnimFrame = requestAnimationFrame(tick);
    };
    tick();
  }

  _stopRecAnimation() {
    if (this._recAnimFrame) { cancelAnimationFrame(this._recAnimFrame); this._recAnimFrame = null; }
  }

  _drawStaticWaveform() {
    const canvas = this._el.querySelector('#sp-wf-canvas');
    if (!canvas || !this._recordedBuffer) return;
    const ctx2d = canvas.getContext('2d');
    const w = canvas.width = canvas.offsetWidth * 2;
    const h = canvas.height = canvas.offsetHeight * 2;
    ctx2d.clearRect(0, 0, w, h);

    const data = this._recordedBuffer.getChannelData(0);
    const barW = 3, gap = 1;
    const numBars = Math.floor(w / (barW + gap));
    const bucketSize = Math.floor(data.length / numBars);

    for (let i = 0; i < numBars; i++) {
      let max = 0;
      for (let j = 0; j < bucketSize; j++) max = Math.max(max, Math.abs(data[i * bucketSize + j]));
      const barH = max * (h - 10);
      const x = i * (barW + gap);
      const y = (h - barH) / 2;
      ctx2d.fillStyle = `rgba(74,246,38,${0.35 + max * 0.35})`;
      ctx2d.fillRect(x, y, barW, barH);
    }
  }

  _drawLiveWaveform(data) {
    // Called by MicRecorder's onWaveformData callback with Uint8Array of time-domain data
    // This feeds real analyser data into the recording animation canvas
    // The _startRecAnimation tick loop handles the actual drawing;
    // we just store the latest data for it to use
    this._liveWaveformData = data;
  }
}
