import { bus } from './core/event-bus.js';
import { SceneManager } from './core/scene-manager.js';
import { LoopEngine } from './core/loop-engine.js';
import { ModuleRegistry } from './core/module-registry.js';
import { SynthCore } from './audio/synth-core.js';
import { createCompactVoice } from './audio/voice-compact.js';
import { SampleLibrary } from './audio/sample-library.js';
import { createSampleVoice } from './audio/voice-sample.js';
import { RadialRenderer } from './ui/radial-renderer.js';
import { Transport } from './ui/transport.js';
import { LayerSidebar } from './ui/layer-sidebar.js';
import { CommandPalette } from './ui/command-palette.js';
import { ContextActions } from './ui/context-actions.js';
import { WSClient } from './net/ws-client.js';
import { PresetManager } from './core/preset-manager.js';
import { PresetBrowser } from './ui/preset-browser.js';
import { Toast } from './ui/toast.js';
import { builtInPresets } from './presets/built-in.js';
import { generateLayerSteps } from './core/step-pipeline.js';
import { mutateParams } from './core/mutation-engine.js';
import { parseChordString } from './core/chord-utils.js';
import { createDefaultMelodicContext } from './core/melodic-context.js';
import { SamplePanel } from './ui/sample-panel.js';
import { InputReceiver } from './net/input-receiver.js';
import { ModMatrix } from './core/mod-matrix.js';
import { ModMatrixPanel } from './ui/mod-matrix-panel.js';

// --- Init (HMR-safe: persist core state on window) ---
if (!window.__seq) {
  window.__seq = {
    sceneManager: new SceneManager(bus),
    registry: new ModuleRegistry(bus),
    synthCore: new SynthCore(),
    sampleLibrary: new SampleLibrary(),
  };
  window.__seq.loopEngine = new LoopEngine(bus, window.__seq.synthCore, window.__seq.registry);
  window.__seq.presetManager = new PresetManager(bus);
  window.__seq.presetManager.registerBuiltIn(builtInPresets);
  window.__seq.inputReceiver = new InputReceiver(bus);
  window.__seq.modMatrix = new ModMatrix(bus);
}

const { sceneManager, registry, synthCore, loopEngine, presetManager, sampleLibrary } = window.__seq;

const canvas = document.getElementById('radial-canvas');
const renderer = new RadialRenderer(canvas, bus, loopEngine);

const transport = new Transport(
  document.getElementById('transport'), bus, loopEngine, sceneManager
);
const sidebar = new LayerSidebar(
  document.getElementById('layer-sidebar'), bus, sceneManager, registry
);
sidebar.setSampleLibrary(sampleLibrary);
const samplePanel = new SamplePanel(
  document.getElementById('sample-panel'), bus, sceneManager, synthCore, sampleLibrary
);

// WebSocket
const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsClient = new WSClient(bus);
const palette = new CommandPalette(
  document.getElementById('command-palette'), bus, wsClient
);
const contextActions = new ContextActions(bus, sceneManager, registry, renderer);
const presetBrowser = new PresetBrowser(bus, presetManager, sceneManager, registry);

const toast = new Toast();

// Master FX panel
import { MasterFX } from './ui/master-fx.js';
const masterFX = new MasterFX(bus, synthCore);
bus.on('master-fx:toggle', () => masterFX.toggle());

// Open preset browser via bus event (from transport button)
bus.on('preset:open-browser', () => presetBrowser.show());

bus.on('layer:remove-request', ({ layerId }) => {
  const layer = sceneManager.getLayer(layerId);
  if (!layer) return;
  const scene = sceneManager.getActiveScene();
  const layerData = JSON.parse(JSON.stringify(layer));
  sceneManager.removeLayer(layerId);
  toast.show(`Removed ${layer.generatorId} layer`, () => {
    const restored = sceneManager.addLayer({
      generatorId: layerData.generatorId,
      params: layerData.params,
      color: layerData.color,
      voice: layerData.voice,
      stability: layerData.stability,
      melodicContext: layerData.melodicContext,
      scaleOverride: layerData.scaleOverride,
    });
    if (restored) {
      restored._cachedSteps = generateLayerSteps(restored, sceneManager.getActiveScene(), registry, Date.now());
    }
  });
});

bus.on('preset:delete-request', ({ presetId }) => {
  const preset = presetManager.getPresetById(presetId);
  if (!preset) return;
  const presetData = JSON.parse(JSON.stringify(preset));
  presetManager.deletePreset(presetId);
  toast.show(`Deleted "${preset.name}"`, () => {
    presetManager.importPreset(JSON.stringify(presetData));
  });
});

// --- Default Scene ---
const DEFAULT_COLORS = [
  '#4af626', '#26c8f6', '#f6a626', '#f626c8',
  '#f62626', '#26f6d8', '#c826f6', '#f6f626',
  '#2668f6', '#f67826', '#26f680', '#a0a0ff',
];

function createDefaultScene() {
  sceneManager.createScene('Scene 1', 120);
  addLayerToScene('euclidean', { steps: 16, pulses: 5, rotation: 0, note: 60, velocity: 100 }, 0);
  addLayerToScene('step-sequencer', { steps: 12, pattern: '0,3,6,9', note: 72, velocity: 80 }, 1);
  addLayerToScene('probabilistic', { steps: 16, density: 0.4, note: 48, velocity: 110, seed: 42 }, 2);
}

function addLayerToScene(generatorId, rawParams, colorIndex) {
  const gen = registry.getGenerator(generatorId);
  if (!gen) return null;

  // Merge raw param values into generator's param schema
  const params = {};
  for (const [key, schema] of Object.entries(gen.params)) {
    params[key] = { ...schema, value: rawParams[key] ?? schema.value };
  }

  const layer = sceneManager.addLayer({
    generatorId,
    params,
    color: DEFAULT_COLORS[colorIndex % DEFAULT_COLORS.length],
    voice: {
      mode: 'compact',
      preset: {
        oscType: colorIndex === 2 ? 'sine' : colorIndex === 1 ? 'square' : 'triangle',
        adsr: { a: 5, d: 120, s: 0.3, r: 200 },
        filter: { type: 'lowpass', freq: 1200, q: 2.0 },
        effects: [{ id: 'fx_default_0', type: 'delay', time: 150, feedback: 0.2, mix: 15 }],
      },
    },
    melodicContext: createDefaultMelodicContext(),
  });

  // Cache generated steps for renderer (loop engine uses registry directly)
  if (layer) {
    layer._cachedSteps = generateLayerSteps(layer, sceneManager.getActiveScene(), registry, Date.now());
  }
  return layer;
}

// --- Event Wiring ---

function createVoiceForLayer(ctx, layer) {
  if (layer.voice?.mode === 'sample') {
    const buffer = sampleLibrary.get(layer.voice.preset.sampleId);
    return createSampleVoice(ctx, layer.voice.preset, buffer);
  }
  return createCompactVoice(ctx, layer.voice.preset);
}

let audioInited = false;
let audioIniting = false;
async function ensureAudio() {
  if (audioInited || audioIniting) return;
  audioIniting = true;
  await synthCore.init();
  sampleLibrary.generateBuiltIns(synthCore.ctx);
  sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
  audioInited = true;

  const scene = sceneManager.getActiveScene();
  if (scene) {
    for (const layer of scene.layers) {
      const voice = createVoiceForLayer(synthCore.ctx, layer);
      synthCore.setVoice(layer.id, voice);
    }
  }
  audioIniting = false;
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  // Space = play/stop (unless typing in an input)
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    e.preventDefault();
    if (loopEngine.playing) {
      bus.emit('transport:stop-request', {});
    } else {
      bus.emit('transport:play', {});
    }
  }

  // Number keys 1-9, 0: expand layer (0 = layer 10)
  if (e.key >= '0' && e.key <= '9' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    const scene = sceneManager.getActiveScene();
    if (scene) {
      const idx = e.key === '0' ? 9 : parseInt(e.key) - 1;
      if (scene.layers[idx]) {
        bus.emit('layer:select', { layerId: scene.layers[idx].id });
      }
    }
  }

  // X key: toggle mod matrix panel
  if (e.key === 'x' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    bus.emit('mod-matrix:toggle');
  }

  // M key: mute/unmute currently selected layer
  if (e.key === 'm' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    const scene = sceneManager.getActiveScene();
    if (scene && sidebar._expandedLayerId) {
      const layer = scene.layers.find(l => l.id === sidebar._expandedLayerId);
      if (layer) {
        sceneManager.updateLayer(layer.id, { muted: !layer.muted });
        sidebar._render();
      }
    }
  }
});

if (!window.__seqHandlersWired) {
  window.__seqHandlersWired = true;

  bus.on('transport:play', async () => {
    await ensureAudio();
    const scene = sceneManager.getActiveScene();
    if (!scene) return;
    loopEngine.setScene(scene);
    loopEngine.start();
    renderer.setScene(scene);
    renderer.start();
  });

  bus.on('transport:stop-request', () => {
    loopEngine.stop();
    renderer.stop();
  });

  bus.on('layer:added', async ({ layer }) => {
    if (audioInited && synthCore.ctx) {
      const voice = createVoiceForLayer(synthCore.ctx, layer);
      synthCore.setVoice(layer.id, voice);
    }
    if (loopEngine.playing) {
      loopEngine.addLayerState(layer.id);
    }
    renderer.setScene(sceneManager.getActiveScene());
  });

  bus.on('layer:removed', ({ layer }) => {
    synthCore.removeVoice(layer.id);
    loopEngine.removeLayerState(layer.id);
    renderer.setScene(sceneManager.getActiveScene());
  });

  bus.on('scene:switch', ({ next }) => {
    // Release old voices
    synthCore.releaseAllVoices();

    // Brief canvas fade on scene switch
    canvas.classList.add('scene-transition');
    setTimeout(() => canvas.classList.remove('scene-transition'), 300);

    // Create voices for the new scene
    if (audioInited) {
      for (const layer of next.layers) {
        const voice = createVoiceForLayer(synthCore.ctx, layer);
        synthCore.setVoice(layer.id, voice);
      }
    }

    if (loopEngine.playing) {
      // Hot-swap: keep the scheduler running, preserve playhead angle
      loopEngine.switchScene(next);
    } else {
      // Cold swap: just update scene reference
      loopEngine.setScene(next);
    }
    renderer.setScene(next);
  });

  bus.on('scene:create-request', () => {
    const count = sceneManager.getScenes().length;
    sceneManager.createScene(`Scene ${count + 1}`);
  });

  bus.on('scene:duplicate-request', () => {
    const active = sceneManager.getActiveScene();
    if (!active) return;
    const dup = sceneManager.duplicateScene(active.id);
    if (dup) {
      // Cache steps for duplicated layers
      for (const layer of dup.layers) {
        layer._cachedSteps = generateLayerSteps(layer, dup, registry, Date.now());
      }
      sceneManager.setActiveScene(dup.id);
    }
  });

  bus.on('record:toggle', async () => {
    if (synthCore.isRecording) {
      const blob = await synthCore.stopRecording();
      if (blob) {
        // Auto-download the file
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sequencer-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
      }
      bus.emit('record:stopped', {});
    } else {
      await ensureAudio();
      synthCore.startRecording();
      bus.emit('record:started', {});
    }
  });

  bus.on('master:volume', ({ value }) => {
    synthCore.setMasterVolume(value);
  });

  bus.on('layer:add-request', () => {
    const scene = sceneManager.getActiveScene();
    if (!scene) return;
    const colorIdx = scene.layers.length;
    addLayerToScene('euclidean', { steps: 8, pulses: 3, note: 60, velocity: 100 }, colorIdx);
  });

  bus.on('agent:ask-layer', ({ layerId, generatorId, params }) => {
    palette.showWithContext({ layerId, generatorId, params });
  });

  bus.on('agent:result', async ({ prompt, result }) => {
    if (result.error) {
      console.error('Agent error:', result.error);
      return;
    }

    // Decide: add to current scene or create new scene
    // "add" / "add a" prefixes → layer in current scene
    // Everything else → new scene
    const isAddLayer = /^add\b/i.test(prompt?.trim() || '');
    const currentScene = sceneManager.getActiveScene();

    if (!isAddLayer || !currentScene) {
      // Create a new scene titled from the prompt
      const sceneTitle = prompt
        ? prompt.replace(/^(add|create|make|generate)\s+(a|an|the)?\s*/i, '').slice(0, 40).trim() || prompt.slice(0, 40)
        : 'Generated';
      const bpm = result.scene?.bpm || currentScene?.bpm || 120;
      const newScene = sceneManager.createScene(sceneTitle, bpm);
      sceneManager.setActiveScene(newScene.id);
    }

    const colorIdx = sceneManager.getActiveScene()?.layers.length || 0;

    if (result.moduleId && result.path) {
      try {
        const mod = await registry.loadModule(result.path, result.type || 'generator');
        addLayerToScene(mod.id, {}, colorIdx);
      } catch (err) {
        console.error('Failed to load generated module:', err);
      }
    } else if (result.generatorId) {
      const rawParams = {};
      if (result.params) {
        for (const [k, v] of Object.entries(result.params)) {
          rawParams[k] = typeof v === 'object' ? v.value : v;
        }
      }
      const layer = addLayerToScene(result.generatorId, rawParams, colorIdx);
      if (layer && result.voicePreset) {
        sceneManager.updateLayer(layer.id, {
          voice: { mode: 'compact', preset: result.voicePreset }
        });
      }
    }
  });

  // --- Effect chain events ---
  bus.on('effect:add', ({ layerId, effect }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer?.voice?.preset) return;
    if (!layer.voice.preset.effects) layer.voice.preset.effects = [];
    layer.voice.preset.effects.push(effect);
    const voice = synthCore.getVoice(layerId);
    if (voice?.chain) voice.chain.addEffect(effect);
    bus.emit('layer:updated', { layer });
  });

  bus.on('effect:remove', ({ layerId, effectId }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer?.voice?.preset?.effects) return;
    layer.voice.preset.effects = layer.voice.preset.effects.filter(f => f.id !== effectId);
    const voice = synthCore.getVoice(layerId);
    if (voice?.chain) voice.chain.removeEffect(effectId);
    bus.emit('layer:updated', { layer });
  });

  bus.on('effect:move', ({ layerId, effectId, direction }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer?.voice?.preset?.effects) return;
    const effects = layer.voice.preset.effects;
    const idx = effects.findIndex(f => f.id === effectId);
    if (idx === -1) return;
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= effects.length) return;
    // Swap in preset array
    [effects[idx], effects[newIdx]] = [effects[newIdx], effects[idx]];
    // Reorder in live chain
    const voice = synthCore.getVoice(layerId);
    if (voice?.chain) voice.chain.reorder(idx, newIdx);
    bus.emit('layer:updated', { layer });
  });

  bus.on('effect:bypass', ({ layerId, effectId }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer?.voice?.preset?.effects) return;
    const fx = layer.voice.preset.effects.find(f => f.id === effectId);
    if (!fx) return;
    fx.bypassed = !fx.bypassed;
    const voice = synthCore.getVoice(layerId);
    if (voice?.chain) voice.chain.setBypass(effectId, fx.bypassed);
    bus.emit('layer:updated', { layer });
  });

  bus.on('effect:type-change', ({ layerId, effectId, newType }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer?.voice?.preset?.effects) return;
    const effects = layer.voice.preset.effects;
    const idx = effects.findIndex(f => f.id === effectId);
    if (idx === -1) return;
    // Build new effect descriptor with defaults for the type
    const defaults = {
      delay: { time: 200, feedback: 0.3, mix: 20 },
      reverb: { decay: 1.5, mix: 30 },
      distortion: { drive: 50, tone: 4000, mix: 50 },
    };
    effects[idx] = { id: effectId, type: newType, ...(defaults[newType] || {}), bypassed: false };
    // Rebuild the chain
    const voice = synthCore.getVoice(layerId);
    if (voice?.chain) voice.chain.buildFromPreset(effects);
    bus.emit('layer:updated', { layer });
  });

  bus.on('effect:param-changed', ({ layerId, effectId, params }) => {
    const voice = synthCore.getVoice(layerId);
    if (voice?.chain) voice.chain.updateEffect(effectId, params);
  });

  // Recreate voice when synth params change
  bus.on('voice:param-changed', ({ layerId, preset }) => {
    if (!audioInited) return;
    const layer = sceneManager.getLayer(layerId);
    if (!layer) return;

    const existing = synthCore.getVoice(layerId);
    // Detect voice mode change — must recreate entire voice
    const existingIsSample = !!existing?.setBuffer;
    const needsSample = layer.voice?.mode === 'sample';
    const modeChanged = existingIsSample !== needsSample;

    if (modeChanged || !existing?.updatePreset) {
      // Mode switched or no existing voice — full recreation
      const voice = createVoiceForLayer(synthCore.ctx, layer);
      synthCore.setVoice(layerId, voice);
    } else {
      // Same mode — live-update without interrupting sound
      existing.updatePreset(preset);
      if (needsSample && existing.setBuffer) {
        const buffer = sampleLibrary.get(preset.sampleId);
        existing.setBuffer(buffer);
      }
    }
  });

  // --- Sample panel events ---
  bus.on('sample:select', ({ sampleId }) => {
    const expandedLayerId = sidebar._expandedLayerId;
    if (!expandedLayerId) return;
    const layer = sceneManager.getLayer(expandedLayerId);
    if (!layer || layer.voice?.mode !== 'sample') return;
    layer.voice.preset.sampleId = sampleId;
    const voice = synthCore.getVoice(expandedLayerId);
    if (voice?.setBuffer) {
      const buffer = sampleLibrary.get(sampleId);
      if (buffer) voice.setBuffer(buffer);
    }
    bus.emit('layer:updated', { layer });
  });

  bus.on('sample:added', () => {
    sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
  });

  bus.on('sample:deleted', ({ id }) => {
    sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
    const scene = sceneManager.getActiveScene();
    if (!scene) return;
    const fallbackId = sampleLibrary.list()[0]?.id;
    for (const layer of scene.layers) {
      if (layer.voice?.mode === 'sample' && layer.voice.preset.sampleId === id) {
        layer.voice.preset.sampleId = fallbackId || null;
        const voice = synthCore.getVoice(layer.id);
        if (voice?.setBuffer && fallbackId) voice.setBuffer(sampleLibrary.get(fallbackId));
        bus.emit('layer:updated', { layer });
      }
    }
  });

  bus.on('sample:renamed', ({ id, newName }) => {
    sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
    const scene = sceneManager.getActiveScene();
    if (!scene) return;
    for (const layer of scene.layers) {
      if (layer.voice?.mode === 'sample' && layer.voice.preset.sampleId === id) {
        layer.voice.preset.sampleId = newName;
      }
    }
  });

  // Audition a sample from the sidebar picker
  bus.on('sample:audition-request', async ({ sampleId }) => {
    const buffer = sampleLibrary.get(sampleId);
    if (!buffer) return;
    await synthCore.init();
    const ctx = synthCore.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(synthCore.masterGain);
    source.start();
  });

  bus.on('chords:changed', ({ input }) => {
    const scene = sceneManager.getActiveScene();
    if (!scene) return;
    const chords = parseChordString(input);
    scene.chordProgression.chords = chords;
    scene.chordProgression.enabled = chords.length > 0;
    scene.chordProgression.currentIndex = 0;
    scene.chordProgression.cycleCounter = 0;
  });

  // Sync ring highlight with layer selection
  bus.on('layer:select', ({ layerId }) => {
    renderer.setSelectedLayer(layerId);
  });

  bus.on('extinction:request', () => {
    if (!loopEngine.playing) return;
    loopEngine.triggerExtinction(0.8);
  });

  // Force mutation — intensity increases with rapid presses
  const _mutateHeat = new Map(); // layerId → { count, lastTime }
  bus.on('layer:force-mutate', ({ layerId }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer) return;

    // Track rapid presses: if pressed within 800ms, increase intensity
    const now = Date.now();
    const heat = _mutateHeat.get(layerId) || { count: 0, lastTime: 0 };
    if (now - heat.lastTime < 800) {
      heat.count = Math.min(heat.count + 1, 5); // max 5x intensity
    } else {
      heat.count = 1;
    }
    heat.lastTime = now;
    _mutateHeat.set(layerId, heat);

    // Apply N rounds of mutation at stability 0
    const origStability = layer.stability;
    layer.stability = 0;
    for (let i = 0; i < heat.count; i++) {
      layer.params = mutateParams(layer.params, 0);
      if (layer.melodicContext?.rules) {
        const firstRule = Object.values(layer.melodicContext.rules)[0];
        if (firstRule && typeof firstRule === 'object' && 'value' in firstRule) {
          layer.melodicContext.rules = mutateParams(layer.melodicContext.rules, 0);
        }
      }
      if (layer.shuffle && typeof layer.shuffle === 'object' && 'value' in layer.shuffle) {
        layer.shuffle = mutateParams({ shuffle: layer.shuffle }, 0).shuffle;
      }
    }
    layer.stability = origStability;
    layer._cachedSteps = generateLayerSteps(layer, sceneManager.getActiveScene(), registry, Date.now());
    bus.emit('layer:mutated', { layerId, params: layer.params, layer });
    bus.emit('layer:updated', { layer });
    bus.emit('mutate:heat', { layerId, intensity: heat.count });
  });

  bus.on('layer:mutated', ({ layerId }) => {
    const scene = sceneManager.getActiveScene();
    if (!scene) return;
    const layer = scene.layers.find(l => l.id === layerId);
    if (!layer) return;
    layer._cachedSteps = generateLayerSteps(layer, scene, registry, Date.now());
  });

  // Ring edit mode
  bus.on('param:edit-request', ({ layerId, paramKey, paramMin, paramMax, paramStep }) => {
    renderer.enterEditMode(layerId, paramKey, paramMin, paramMax, paramStep);
  });

  bus.on('param:edit-end', () => {
    renderer.exitEditMode();
  });

  bus.on('param:edited', ({ layerId, paramKey, value }) => {
    const layer = sceneManager.getLayer(layerId);
    if (!layer) return;
    const gen = registry.getGenerator(layer.generatorId);
    if (gen) {
      layer._cachedSteps = generateLayerSteps(layer, sceneManager.getActiveScene(), registry, Date.now());
    }
    bus.emit('layer:updated', { layer });
  });
}

// --- Navigation guard ---
window.addEventListener('beforeunload', (e) => {
  if (synthCore.isRecording) {
    e.preventDefault();
    e.returnValue = 'Recording in progress — your recording will be lost if you leave.';
    return e.returnValue;
  }
  if (loopEngine.playing) {
    e.preventDefault();
    e.returnValue = 'Sequencer is playing. Leave anyway?';
    return e.returnValue;
  }
});

// --- Persistence ---
const STORAGE_KEY = 'radial-seq:scenes';

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, sceneManager.serialize());
  } catch (_) {}
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return false;
    const data = JSON.parse(saved);
    // Sanity check: reject corrupted/bloated state
    const totalLayers = data.scenes?.reduce((n, s) => n + (s.layers?.length || 0), 0) || 0;
    if (totalLayers > 20) {
      console.warn('Rejecting bloated localStorage state, resetting');
      localStorage.removeItem(STORAGE_KEY);
      return false;
    }
    sceneManager.deserialize(saved);
    for (const scene of sceneManager.getScenes()) {
      for (const layer of scene.layers) {
        // Migrate old preset.effect (singular) to preset.effects (array)
        const preset = layer.voice?.preset;
        if (preset && !preset.effects) {
          if (preset.effect && preset.effect.type && preset.effect.type !== 'none') {
            const fx = { id: 'fx_legacy_0', type: preset.effect.type, ...preset.effect };
            // Old format used mix as 0-1, new format uses 0-100
            if (typeof fx.mix === 'number' && fx.mix <= 1) {
              fx.mix = Math.round(fx.mix * 100);
            }
            preset.effects = [fx];
          } else {
            preset.effects = [];
          }
        }
        layer._cachedSteps = generateLayerSteps(layer, scene, registry, Date.now());
      }
    }
    return true;
  } catch (_) {
    localStorage.removeItem(STORAGE_KEY);
    return false;
  }
}

// --- Boot ---
if (sceneManager.getScenes().length === 0) {
  if (!loadState()) {
    createDefaultScene();
  }
}
// Trigger initial sidebar render after state is loaded
sidebar._render();

// Wire persistence (only once)
if (!window.__seqPersistenceWired) {
  window.__seqPersistenceWired = true;
  bus.on('layer:added', saveState);
  bus.on('layer:removed', saveState);
  bus.on('layer:updated', saveState);
  bus.on('scene:switch', saveState);
  bus.on('voice:param-changed', saveState);
  bus.on('scene:renamed', saveState);
  bus.on('scene:created', saveState);
}

const activeScene = sceneManager.getActiveScene();
renderer.setScene(activeScene);
renderer.start();

wsClient.connect(`${wsProtocol}//${location.host}/ws`);

// --- External Input + Mod Matrix ---
const { inputReceiver, modMatrix } = window.__seq;

// Start listening for BroadcastChannel messages (same-device controller)
inputReceiver.startBroadcastChannel();
// Register the phone-accel channel
inputReceiver.registerChannel('phone-accel');

// Route WS external-input messages to InputReceiver
bus.on('ws:message', (msg) => {
  if (msg.type === 'external-input') {
    inputReceiver.handleMessage(msg);
  }
});

// Mod matrix panel UI
if (!window.__seqModPanel) {
  window.__seqModPanel = new ModMatrixPanel(bus, modMatrix, sceneManager, registry);
}

// Handle mod:update — apply values to layer params silently (no layer:updated to avoid 60Hz DOM rebuilds)
bus.on('mod:update', ({ targetPath, value }) => {
  const scene = sceneManager.getActiveScene();
  if (!scene) return;

  const parts = targetPath.split('.');
  if (parts[0] !== 'layers' || parts.length < 3) return;

  const layerIndex = parseInt(parts[1]);
  const layer = scene.layers[layerIndex];
  if (!layer) return;

  if (parts[2] === 'stability') {
    layer.stability = Math.max(0, Math.min(1, value));
  } else if (parts[2] === 'params' && parts[3]) {
    const paramKey = parts[3];
    const param = layer.params[paramKey];
    if (param && typeof param === 'object' && 'value' in param) {
      const clamped = Math.max(param.min, Math.min(param.max, value));
      const snapped = Math.round(clamped / param.step) * param.step;
      param.value = snapped;
      layer._cachedSteps = generateLayerSteps(layer, scene, registry, Date.now());
    }
  }
});
