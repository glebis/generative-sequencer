/**
 * Manages built-in and user presets.
 * A preset is a serialized scene snapshot with metadata.
 */

const USER_PRESETS_KEY = 'radial-seq:user-presets';

export class PresetManager {
  constructor(bus) {
    this._bus = bus;
    this._builtIn = [];
    this._userPresets = this._loadUserPresets();
  }

  registerBuiltIn(presets) {
    this._builtIn = presets;
  }

  getAllPresets() {
    return [
      ...this._builtIn.map(p => ({ ...p, source: 'built-in' })),
      ...this._userPresets.map(p => ({ ...p, source: 'user' })),
    ];
  }

  getBuiltInPresets() {
    return this._builtIn;
  }

  getUserPresets() {
    return this._userPresets;
  }

  getPresetById(id) {
    return this._builtIn.find(p => p.id === id)
      || this._userPresets.find(p => p.id === id)
      || null;
  }

  getPresetsByTag(tag) {
    return this.getAllPresets().filter(p => p.tags?.includes(tag));
  }

  getAllTags() {
    const tags = new Set();
    for (const p of this.getAllPresets()) {
      if (p.tags) p.tags.forEach(t => tags.add(t));
    }
    return [...tags].sort();
  }

  /** Save current scene as a user preset */
  savePreset(name, description, tags, sceneData) {
    const preset = {
      id: `preset-${crypto.randomUUID().slice(0, 8)}`,
      name,
      description: description || '',
      tags: tags || [],
      createdAt: new Date().toISOString(),
      scene: sceneData,
    };
    this._userPresets.push(preset);
    this._saveUserPresets();
    this._bus.emit('preset:saved', { preset });
    return preset;
  }

  deletePreset(id) {
    this._userPresets = this._userPresets.filter(p => p.id !== id);
    this._saveUserPresets();
    this._bus.emit('preset:deleted', { id });
  }

  /** Export preset as JSON string for sharing */
  exportPreset(id) {
    const preset = this.getPresetById(id);
    if (!preset) return null;
    return JSON.stringify(preset, null, 2);
  }

  /** Import preset from JSON string */
  importPreset(json) {
    try {
      const preset = JSON.parse(json);
      if (!preset.name || !preset.scene) throw new Error('Invalid preset format');
      preset.id = `preset-${crypto.randomUUID().slice(0, 8)}`;
      preset.source = 'user';
      preset.createdAt = new Date().toISOString();
      this._userPresets.push(preset);
      this._saveUserPresets();
      this._bus.emit('preset:imported', { preset });
      return preset;
    } catch (e) {
      return null;
    }
  }

  _loadUserPresets() {
    try {
      const raw = localStorage.getItem(USER_PRESETS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  _saveUserPresets() {
    try {
      localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(this._userPresets));
    } catch (_) {}
  }
}
