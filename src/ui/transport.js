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
      <button class="transport-btn" data-action="play">Play</button>
      <button class="transport-btn" data-action="stop">Stop</button>
      <label style="color:#888;font-size:12px">BPM</label>
      <input class="bpm-input" type="number" value="120" min="20" max="300">
      <div class="scene-tabs"></div>
      <button class="transport-btn" data-action="presets" style="font-size:11px" title="Browse presets (Cmd+P)">Presets</button>
      <button class="transport-btn" data-action="dup-scene" style="font-size:11px" title="Duplicate current scene">Dup</button>
      <button class="transport-btn" data-action="add-scene" style="font-size:11px">+</button>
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

    const bpmInput = this._container.querySelector('.bpm-input');
    bpmInput.addEventListener('change', (e) => {
      const bpm = parseInt(e.target.value, 10);
      if (!isNaN(bpm)) {
        this._loop.setBpm(bpm);
        const scene = this._scenes.getActiveScene();
        if (scene) scene.bpm = bpm;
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
      if (scene) bpmInput.value = scene.bpm;
    });
    this._bus.on('scene:created', () => this._updateSceneTabs());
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
