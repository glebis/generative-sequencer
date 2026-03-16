export class ContextActions {
  constructor(bus, sceneManager, registry, renderer) {
    this._bus = bus;
    this._scenes = sceneManager;
    this._registry = registry;
    this._renderer = renderer;
    this._menuEl = null;

    this._renderer._canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this._handleRightClick(e);
    });

    document.addEventListener('click', () => this._hideMenu());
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
      { label: 'Remove layer', apply: null, action: () => this._scenes.removeLayer(layer.id) },
    ];

    this._showMenu(e.clientX, e.clientY, layer, [...actions, ...globalActions]);
  }

  _showMenu(x, y, layer, actions) {
    this._hideMenu();
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    for (const action of actions) {
      const item = document.createElement('div');
      item.className = 'context-menu-item';
      item.textContent = action.label;
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (action.apply) {
          const newParams = action.apply(layer.params);
          this._scenes.updateLayer(layer.id, { params: newParams });
        }
        if (action.action) {
          action.action();
        }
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
}
