import { escapeHtml } from '../core/utils.js';

/**
 * Master effects panel — collapsible panel showing compressor/limiter controls
 * with real-time gain reduction display.
 */
export class MasterFX {
  constructor(bus, synthCore) {
    this._bus = bus;
    this._synth = synthCore;
    this._visible = false;
    this._animId = null;

    this._el = document.createElement('div');
    this._el.id = 'master-fx';
    this._el.className = 'master-fx-panel hidden';
    document.body.appendChild(this._el);

    this._bind();
  }

  toggle() {
    this._visible ? this.hide() : this.show();
  }

  show() {
    this._visible = true;
    this._el.classList.remove('hidden');
    this._render();
    this._startMeters();
  }

  hide() {
    this._visible = false;
    this._el.classList.add('hidden');
    this._stopMeters();
  }

  _render() {
    const comp = this._synth.compressor;
    const lim = this._synth.limiter;

    this._el.innerHTML = `
      <div class="fx-header">
        <span class="fx-title">Master FX</span>
        <span class="fx-close" data-action="close">&times;</span>
      </div>

      <div class="fx-section">
        <div class="fx-section-label">Compressor</div>
        <div class="fx-meter">
          <div class="fx-meter-bar" id="comp-gr"></div>
          <span class="fx-meter-label" id="comp-gr-val">0 dB</span>
        </div>
        <div class="fx-param">
          <label>threshold</label>
          <input type="range" class="param-slider" min="-60" max="0" value="${comp?.threshold.value ?? -24}"
                 data-target="comp" data-param="threshold">
          <span class="fx-val" id="comp-threshold">${comp?.threshold.value ?? -24}dB</span>
        </div>
        <div class="fx-param">
          <label>ratio</label>
          <input type="range" class="param-slider" min="1" max="20" value="${comp?.ratio.value ?? 4}"
                 data-target="comp" data-param="ratio">
          <span class="fx-val" id="comp-ratio">${comp?.ratio.value ?? 4}:1</span>
        </div>
        <div class="fx-param">
          <label>knee</label>
          <input type="range" class="param-slider" min="0" max="40" value="${comp?.knee.value ?? 12}"
                 data-target="comp" data-param="knee">
          <span class="fx-val" id="comp-knee">${comp?.knee.value ?? 12}</span>
        </div>
        <div class="fx-param">
          <label>attack</label>
          <input type="range" class="param-slider" min="0" max="100" value="${Math.round((comp?.attack.value ?? 0.003) * 1000)}"
                 data-target="comp" data-param="attack">
          <span class="fx-val" id="comp-attack">${Math.round((comp?.attack.value ?? 0.003) * 1000)}ms</span>
        </div>
        <div class="fx-param">
          <label>release</label>
          <input type="range" class="param-slider" min="10" max="1000" value="${Math.round((comp?.release.value ?? 0.25) * 1000)}"
                 data-target="comp" data-param="release">
          <span class="fx-val" id="comp-release">${Math.round((comp?.release.value ?? 0.25) * 1000)}ms</span>
        </div>
      </div>

      <div class="fx-section">
        <div class="fx-section-label">Limiter</div>
        <div class="fx-meter">
          <div class="fx-meter-bar" id="lim-gr"></div>
          <span class="fx-meter-label" id="lim-gr-val">0 dB</span>
        </div>
        <div class="fx-param">
          <label>ceiling</label>
          <input type="range" class="param-slider" min="-12" max="0" value="${lim?.threshold.value ?? -3}"
                 data-target="lim" data-param="threshold">
          <span class="fx-val" id="lim-threshold">${lim?.threshold.value ?? -3}dB</span>
        </div>
      </div>
    `;
  }

  _bind() {
    this._el.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') this.hide();
    });

    this._el.addEventListener('input', (e) => {
      const target = e.target.dataset.target;
      const param = e.target.dataset.param;
      if (!target || !param) return;

      const val = parseFloat(e.target.value);
      const node = target === 'comp' ? this._synth.compressor : this._synth.limiter;
      if (!node) return;

      const now = this._synth.ctx?.currentTime || 0;

      if (param === 'threshold') {
        node.threshold.setValueAtTime(val, now);
        const label = this._el.querySelector(`#${target}-threshold`);
        if (label) label.textContent = val + 'dB';
      } else if (param === 'ratio') {
        node.ratio.setValueAtTime(val, now);
        const label = this._el.querySelector(`#${target}-ratio`);
        if (label) label.textContent = val + ':1';
      } else if (param === 'knee') {
        node.knee.setValueAtTime(val, now);
        const label = this._el.querySelector(`#${target}-knee`);
        if (label) label.textContent = val;
      } else if (param === 'attack') {
        node.attack.setValueAtTime(val / 1000, now);
        const label = this._el.querySelector(`#${target}-attack`);
        if (label) label.textContent = val + 'ms';
      } else if (param === 'release') {
        node.release.setValueAtTime(val / 1000, now);
        const label = this._el.querySelector(`#${target}-release`);
        if (label) label.textContent = val + 'ms';
      }
    });
  }

  _startMeters() {
    const update = () => {
      if (!this._visible) return;

      const comp = this._synth.compressor;
      const lim = this._synth.limiter;

      if (comp) {
        const gr = comp.reduction; // negative dB
        const bar = this._el.querySelector('#comp-gr');
        const val = this._el.querySelector('#comp-gr-val');
        if (bar) bar.style.width = Math.min(100, Math.abs(gr) * 3) + '%';
        if (val) val.textContent = gr.toFixed(1) + ' dB';
      }

      if (lim) {
        const gr = lim.reduction;
        const bar = this._el.querySelector('#lim-gr');
        const val = this._el.querySelector('#lim-gr-val');
        if (bar) bar.style.width = Math.min(100, Math.abs(gr) * 5) + '%';
        if (val) val.textContent = gr.toFixed(1) + ' dB';
      }

      this._animId = requestAnimationFrame(update);
    };
    this._animId = requestAnimationFrame(update);
  }

  _stopMeters() {
    if (this._animId) {
      cancelAnimationFrame(this._animId);
      this._animId = null;
    }
  }
}
