export class SceneManager {
  constructor(bus) {
    this._bus = bus;
    this._scenes = [];
    this._activeId = null;
  }

  createScene(name, bpm = 120) {
    const scene = {
      id: `scene-${crypto.randomUUID().slice(0, 8)}`,
      name,
      bpm,
      layers: [],
      scaleContext: { root: 'C', scale: 'minor' },
      chordProgression: { enabled: false, chords: [], currentIndex: 0, cycleCounter: 0 },
    };
    this._scenes.push(scene);
    if (!this._activeId) this._activeId = scene.id;
    this._bus.emit('scene:created', { scene });
    return scene;
  }

  getScenes() {
    return this._scenes;
  }

  getActiveScene() {
    return this._scenes.find(s => s.id === this._activeId) || null;
  }

  setActiveScene(id) {
    const prev = this.getActiveScene();
    const next = this._scenes.find(s => s.id === id);
    if (!next || next === prev) return;
    this._activeId = id;
    this._bus.emit('scene:switch', { prev, next });
  }

  addLayer({ generatorId, params, color, voice, stability, melodicContext, scaleOverride }) {
    const scene = this.getActiveScene();
    if (!scene) return null;
    const layer = {
      id: `layer-${crypto.randomUUID().slice(0, 8)}`,
      generatorId,
      params: params || {},
      voice: voice || {
        mode: 'compact',
        preset: {
          oscType: 'triangle',
          adsr: { a: 5, d: 120, s: 0.4, r: 200 },
          filter: { type: 'lowpass', freq: 800, q: 2.0 },
          effect: { type: 'none' },
        },
      },
      stability: stability ?? 0.7,
      muted: false,
      soloed: false,
      color: color || '#ffffff',
      pinnedActions: [],
      melodicContext: melodicContext || null,
      scaleOverride: scaleOverride || null,
      shuffle: { value: 0, min: 0, max: 0.8, step: 0.05, mutatable: true, drift: 0.05 },
    };
    scene.layers.push(layer);
    this._bus.emit('layer:added', { layer, scene });
    return layer;
  }

  removeLayer(layerId) {
    const scene = this.getActiveScene();
    if (!scene) return;
    const idx = scene.layers.findIndex(l => l.id === layerId);
    if (idx === -1) return;
    const [removed] = scene.layers.splice(idx, 1);
    this._bus.emit('layer:removed', { layer: removed, scene });
  }

  updateLayer(layerId, updates) {
    const layer = this.getLayer(layerId);
    if (!layer) return;
    Object.assign(layer, updates);
    this._bus.emit('layer:updated', { layer });
    return layer;
  }

  getLayer(layerId) {
    for (const scene of this._scenes) {
      const layer = scene.layers.find(l => l.id === layerId);
      if (layer) return layer;
    }
    return null;
  }

  duplicateScene(sceneId) {
    const source = this._scenes.find(s => s.id === sceneId);
    if (!source) return null;
    const scene = {
      id: `scene-${crypto.randomUUID().slice(0, 8)}`,
      name: `${source.name} (copy)`,
      bpm: source.bpm,
      scaleContext: JSON.parse(JSON.stringify(source.scaleContext)),
      chordProgression: JSON.parse(JSON.stringify(source.chordProgression)),
      layers: source.layers.map(l => ({
        ...l,
        id: `layer-${crypto.randomUUID().slice(0, 8)}`,
        params: JSON.parse(JSON.stringify(l.params)),
        voice: JSON.parse(JSON.stringify(l.voice)),
        muted: l.muted,
        stability: l.stability,
        pinnedActions: l.pinnedActions ? [...l.pinnedActions] : [],
        melodicContext: l.melodicContext ? JSON.parse(JSON.stringify(l.melodicContext)) : null,
        scaleOverride: l.scaleOverride ? { ...l.scaleOverride } : null,
      })),
    };
    this._scenes.push(scene);
    this._bus.emit('scene:created', { scene });
    return scene;
  }

  serialize() {
    return JSON.stringify({
      scenes: this._scenes,
      activeId: this._activeId,
    });
  }

  deserialize(json) {
    const data = JSON.parse(json);
    this._scenes = data.scenes.map(scene => ({
      ...scene,
      scaleContext: scene.scaleContext || { root: 'C', scale: 'minor' },
      chordProgression: scene.chordProgression || { enabled: false, chords: [], currentIndex: 0, cycleCounter: 0 },
      layers: scene.layers.map(l => ({
        ...l,
        melodicContext: l.melodicContext || null,
        scaleOverride: l.scaleOverride || null,
        pinnedActions: l.pinnedActions || [],
      })),
    }));
    this._activeId = data.activeId;
  }
}
