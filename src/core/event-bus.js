export class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  on(event, fn) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(fn);
    return () => this._listeners.get(event)?.delete(fn);
  }

  emit(event, data) {
    const fns = this._listeners.get(event);
    if (fns) {
      for (const fn of fns) fn(data);
    }
  }
}

export const bus = new EventBus();
