export class LayerSidebar {
  constructor(container, bus, sceneManager) {
    this._container = container;
    this._bus = bus;
    this._scenes = sceneManager;
    this._render();

    bus.on('layer:added', () => this._render());
    bus.on('layer:removed', () => this._render());
    bus.on('layer:updated', () => this._render());
    bus.on('scene:switch', () => this._render());
  }

  _render() {
    const scene = this._scenes.getActiveScene();
    if (!scene) {
      this._container.innerHTML = '<p style="color:#555;font-size:12px">No scene</p>';
      return;
    }

    this._container.innerHTML = `
      <div style="font-size:11px;color:#555;margin-bottom:8px;text-transform:uppercase;letter-spacing:1px">Layers</div>
      ${scene.layers.map(layer => `
        <div class="layer-dot" data-layer-id="${layer.id}">
          <div class="color-swatch" style="background:${layer.color}"></div>
          <span class="name">${layer.generatorId}</span>
          <span class="mute-btn" data-action="mute" data-layer-id="${layer.id}">
            ${layer.muted ? 'M' : ''}
          </span>
        </div>
        <div style="padding:0 8px 8px">
          <label style="font-size:10px;color:#555">stability</label>
          <input type="range" class="stability-slider" min="0" max="100" value="${layer.stability * 100}"
                 data-layer-id="${layer.id}" data-action="stability">
        </div>
      `).join('')}
      <button class="transport-btn" style="width:100%;margin-top:8px;font-size:11px" data-action="add-layer">
        + Layer
      </button>
    `;

    this._bind();
  }

  _bind() {
    this._container.addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      const layerId = e.target.dataset.layerId;

      if (action === 'mute' && layerId) {
        const layer = this._scenes.getLayer(layerId);
        if (layer) this._scenes.updateLayer(layerId, { muted: !layer.muted });
      }
      if (action === 'add-layer') {
        this._bus.emit('layer:add-request', {});
      }
    });

    this._container.addEventListener('input', (e) => {
      if (e.target.dataset.action === 'stability') {
        const layerId = e.target.dataset.layerId;
        this._scenes.updateLayer(layerId, { stability: parseInt(e.target.value) / 100 });
      }
    });
  }
}
