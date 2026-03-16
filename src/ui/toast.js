import { escapeHtml } from '../core/utils.js';

export class Toast {
  constructor() {
    this._el = document.createElement('div');
    this._el.id = 'toast-container';
    this._el.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:300;display:flex;flex-direction:column;gap:8px;pointer-events:none';
    document.body.appendChild(this._el);
  }

  show(message, undoFn, duration = 5000) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.style.pointerEvents = 'auto';
    toast.innerHTML = `
      <span class="toast-msg">${escapeHtml(message)}</span>
      ${undoFn ? '<button class="toast-undo">Undo</button>' : ''}
    `;
    this._el.appendChild(toast);

    let timer = setTimeout(() => remove(), duration);

    const remove = () => {
      clearTimeout(timer);
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 200);
    };

    if (undoFn) {
      toast.querySelector('.toast-undo').onclick = () => {
        undoFn();
        remove();
      };
    }

    return remove;
  }
}
