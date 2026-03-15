import euclidean from '../generators/euclidean.js';
import stepSequencer from '../generators/step-sequencer.js';
import probabilistic from '../generators/probabilistic.js';

export class ModuleRegistry {
  constructor(bus) {
    this._bus = bus;
    this._generators = new Map();
    this._voices = new Map();

    // Register built-in generators
    this.registerGenerator(euclidean);
    this.registerGenerator(stepSequencer);
    this.registerGenerator(probabilistic);
  }

  registerGenerator(mod) {
    this._generators.set(mod.id, mod);
  }

  getGenerator(id) {
    return this._generators.get(id) || null;
  }

  getAllGenerators() {
    return [...this._generators.values()];
  }

  registerVoice(mod) {
    this._voices.set(mod.id, mod);
  }

  getVoice(id) {
    return this._voices.get(id) || null;
  }

  /** Hot-load an agent-generated module from URL */
  async loadModule(url, type) {
    try {
      const cacheBust = `${url}?t=${Date.now()}`;
      const mod = (await import(/* @vite-ignore */ cacheBust)).default;

      if (type === 'generator') {
        if (typeof mod.generate !== 'function' || !mod.params || !mod.id) {
          throw new Error(`Invalid generator module: missing generate/params/id`);
        }
        this.registerGenerator(mod);
      } else if (type === 'voice') {
        if (typeof mod.createVoice !== 'function' || !mod.id) {
          throw new Error(`Invalid voice module: missing createVoice/id`);
        }
        this.registerVoice(mod);
      }

      this._bus.emit('module:loaded', { id: mod.id, type });
      return mod;
    } catch (err) {
      this._bus.emit('module:error', { url, type, error: err.message });
      throw err;
    }
  }
}
