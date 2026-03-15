export class CommandPalette {
  constructor(container, bus, wsClient) {
    this._container = container;
    this._bus = bus;
    this._ws = wsClient;
    this._visible = false;

    this._container.innerHTML = `
      <input type="text" placeholder="Describe a pattern or voice..." autofocus>
      <div class="response"></div>
    `;

    this._input = this._container.querySelector('input');
    this._response = this._container.querySelector('.response');

    this._bind();
  }

  _bind() {
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        this.toggle();
      }
      if (e.key === 'Escape' && this._visible) {
        this.hide();
      }
    });

    this._input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this._input.value.trim()) {
        e.preventDefault();
        this._submit(this._input.value.trim());
      }
    });
  }

  toggle() {
    this._visible ? this.hide() : this.show();
  }

  show() {
    this._visible = true;
    this._container.classList.remove('hidden');
    this._input.value = '';
    this._response.textContent = '';
    this._input.focus();
  }

  hide() {
    this._visible = false;
    this._container.classList.add('hidden');
  }

  _submit(prompt) {
    this._response.textContent = 'Generating...';
    this._input.disabled = true;

    this._ws.generate(prompt, {}, {
      onStream: (token) => {
        if (this._response.textContent === 'Generating...') {
          this._response.textContent = '';
        }
        this._response.textContent += token;
      },
      onComplete: (result) => {
        this._input.disabled = false;
        this._bus.emit('agent:result', { prompt, result });
        setTimeout(() => this.hide(), 800);
      },
      onError: (error) => {
        this._response.textContent = `Error: ${error}`;
        this._input.disabled = false;
      },
    });
  }
}
