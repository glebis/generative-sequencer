import { escapeHtml } from '../core/utils.js';

export class Transport {
  constructor(container, bus, loopEngine, sceneManager) {
    this._container = container;
    this._bus = bus;
    this._loop = loopEngine;
    this._scenes = sceneManager;
    this._render();
    this._bind();
  }

  _render() {
    this._container.innerHTML = `
      <div class="transport-group transport-group--playback">
        <button class="transport-btn" data-action="play">Play</button>
        <button class="transport-btn" data-action="stop">Stop</button>
        <button class="transport-btn" data-action="record" style="font-size:11px" title="Record audio">Rec</button>
        <label style="color:#888;font-size:12px">BPM</label>
        <input class="bpm-input" type="number" value="120" min="20" max="300">
        <label style="color:var(--text-muted);font-size:11px">Vol</label>
        <input class="bpm-input" style="width:50px" type="range" min="0" max="100" value="80" data-action="master-volume">
      </div>
      <div class="transport-group transport-group--musical">
        <label style="color:var(--text-muted,#888);font-size:11px">Key</label>
        <select class="bpm-input" style="width:auto" data-action="scale-root">
          ${['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].map(n =>
            `<option value="${n}">${n}</option>`
          ).join('')}
        </select>
        <select class="bpm-input" style="width:auto" data-action="scale-type">
          ${['minor','major','dorian','pentatonic','minor-pentatonic','mixolydian','whole-tone','harmonic-minor','phrygian','chromatic'].map(s =>
            `<option value="${s}">${s}</option>`
          ).join('')}
        </select>
        <button class="transport-btn" data-action="atonal" style="font-size:11px" title="Toggle atonal mode (chromatic scale)">Atonal</button>
        <input class="bpm-input" style="width:120px" type="text" placeholder="Chords: Am F C G" data-action="chord-input">
      </div>
      <div class="transport-group transport-group--scenes">
        <div class="scene-tabs"></div>
        <button class="transport-btn" data-action="dup-scene" style="font-size:11px" title="Duplicate current scene">Dup</button>
        <button class="transport-btn" data-action="add-scene" style="font-size:11px">+</button>
      </div>
      <div class="transport-group transport-group--panels">
        <button class="transport-btn" data-action="master-fx" style="font-size:11px" title="Master effects">FX</button>
        <button class="transport-btn" data-action="sample-panel" style="font-size:11px" title="Sample library">Samples</button>
        <button class="transport-btn" data-action="presets" style="font-size:11px" title="Browse presets (Cmd+P)">Presets</button>
      </div>
      <div class="transport-group transport-group--danger">
        <button class="transport-btn" data-action="chaos" style="font-size:11px;color:var(--danger)" title="Extinction event!">Chaos</button>
      </div>
    `;
    this._updateSceneTabs();
  }

  _bind() {
    this._container.addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      if (action === 'play') this._bus.emit('transport:play', {});
      if (action === 'stop') this._bus.emit('transport:stop-request', {});
      if (action === 'dup-scene') this._bus.emit('scene:duplicate-request', {});
      if (action === 'add-scene') this._bus.emit('scene:create-request', {});
      if (action === 'presets') this._bus.emit('preset:open-browser', {});
      if (action === 'record') this._bus.emit('record:toggle', {});
      if (action === 'master-fx') this._bus.emit('master-fx:toggle', {});
      if (action === 'sample-panel') this._bus.emit('sample-panel:toggle', {});
      if (action === 'chaos') this._bus.emit('extinction:request', {});
      if (action === 'atonal') {
        const scene = this._scenes.getActiveScene();
        if (scene?.scaleContext) {
          const isAtonal = scene.scaleContext.scale === 'chromatic';
          if (isAtonal) {
            scene.scaleContext.scale = scene._prevScale || 'minor';
            e.target.style.color = '';
          } else {
            scene._prevScale = scene.scaleContext.scale;
            scene.scaleContext.scale = 'chromatic';
            e.target.style.color = 'var(--accent)';
          }
          this._bus.emit('scale:changed', { scaleContext: scene.scaleContext });
        }
      }
      if (action === 'select-scene') {
        this._scenes.setActiveScene(e.target.dataset.sceneId);
        this._updateSceneTabs();
      }
    });

    // Double-click scene tab to rename
    this._container.addEventListener('dblclick', (e) => {
      const tab = e.target.closest('[data-action="select-scene"]');
      if (!tab) return;
      const sceneId = tab.dataset.sceneId;
      const scene = this._scenes.getScenes().find(s => s.id === sceneId);
      if (!scene) return;

      // Replace button with input
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'scene-tab-input';
      input.value = scene.name;
      tab.replaceWith(input);
      input.focus();
      input.select();

      let committed = false;
      const commit = () => {
        if (committed) return;
        committed = true;
        input.removeEventListener('blur', commit);
        const newName = input.value.trim() || scene.name;
        scene.name = newName;
        this._updateSceneTabs();
        this._bus.emit('scene:renamed', { scene });
      };

      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); }
        if (ev.key === 'Escape') { input.value = scene.name; input.blur(); }
      });
    });

    const bpmInput = this._container.querySelector('.bpm-input[type="number"]');
    bpmInput.addEventListener('change', (e) => {
      const bpm = parseInt(e.target.value, 10);
      if (!isNaN(bpm)) {
        this._loop.setBpm(bpm);
        const scene = this._scenes.getActiveScene();
        if (scene) scene.bpm = bpm;
      }
    });

    this._container.addEventListener('change', (e) => {
      const action = e.target.dataset.action;
      const scene = this._scenes.getActiveScene();
      if (!scene) return;
      if (action === 'scale-root') {
        scene.scaleContext.root = e.target.value;
        this._bus.emit('scale:changed', { scaleContext: scene.scaleContext });
      }
      if (action === 'scale-type') {
        scene.scaleContext.scale = e.target.value;
        this._bus.emit('scale:changed', { scaleContext: scene.scaleContext });
      }
      if (action === 'chord-input') {
        this._bus.emit('chords:changed', { input: e.target.value });
      }
    });

    this._bus.on('transport:start', () => {
      this._container.querySelector('[data-action="play"]').classList.add('active');
    });
    this._bus.on('transport:stop', () => {
      this._container.querySelector('[data-action="play"]').classList.remove('active');
    });
    this._bus.on('scene:switch', () => {
      this._updateSceneTabs();
      const scene = this._scenes.getActiveScene();
      if (scene) {
        bpmInput.value = scene.bpm;
        const rootSel = this._container.querySelector('[data-action="scale-root"]');
        const typeSel = this._container.querySelector('[data-action="scale-type"]');
        const chordIn = this._container.querySelector('[data-action="chord-input"]');
        if (rootSel && scene.scaleContext) rootSel.value = scene.scaleContext.root;
        if (typeSel && scene.scaleContext) typeSel.value = scene.scaleContext.scale;
        if (chordIn) chordIn.value = '';
      }
    });
    this._bus.on('scene:created', () => this._updateSceneTabs());

    this._bus.on('record:started', () => {
      const btn = this._container.querySelector('[data-action="record"]');
      if (btn) { btn.classList.add('recording'); btn.textContent = 'Stop Rec'; }
    });
    this._bus.on('record:stopped', () => {
      const btn = this._container.querySelector('[data-action="record"]');
      if (btn) { btn.classList.remove('recording'); btn.textContent = 'Rec'; }
    });

    this._container.addEventListener('input', (e) => {
      if (e.target.dataset.action === 'master-volume') {
        this._bus.emit('master:volume', { value: parseInt(e.target.value) / 100 });
      }
    });
  }

  _updateSceneTabs() {
    const tabsEl = this._container.querySelector('.scene-tabs');
    const active = this._scenes.getActiveScene();
    tabsEl.innerHTML = this._scenes.getScenes().map(s => `
      <button class="scene-tab ${s.id === active?.id ? 'active' : ''}"
              data-action="select-scene" data-scene-id="${s.id}">
        ${escapeHtml(s.name)}
      </button>
    `).join('');
  }
}
