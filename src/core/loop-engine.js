import { generateLayerSteps } from './step-pipeline.js';
import { mutateParams, chaosPerturb } from './mutation-engine.js';

const LOOKAHEAD_MS = 25;    // How often the scheduler wakes (ms)
const SCHEDULE_AHEAD = 0.1; // How far ahead to schedule (seconds)

export class LoopEngine {
  constructor(bus, synthCore, registry) {
    this._bus = bus;
    this._synth = synthCore;
    this._registry = registry;
    this._playing = false;
    this._timerId = null;
    this._bpm = 120;
    this._scene = null;
    this._startTime = 0;

    // Per-layer state: { stepIndex, nextStepTime, cycleCount, currentSteps }
    this._layerState = new Map();
  }

  get playing() { return this._playing; }
  get bpm() { return this._bpm; }

  setBpm(bpm) {
    this._bpm = Math.max(20, Math.min(300, bpm));
    if (this._playing) this._startBarTimer();
  }

  setScene(scene) {
    this._scene = scene;
    if (scene) this._bpm = scene.bpm;
    this._initLayerStates();
  }

  _initLayerStates() {
    this._layerState.clear();
    if (!this._scene) return;
    for (const layer of this._scene.layers) {
      this._layerState.set(layer.id, {
        stepIndex: 0,
        nextStepTime: 0,
        cycleCount: 0,
        currentSteps: null,
      });
    }
  }

  /** Seconds per step for a given layer step count */
  _stepDuration(stepCount) {
    const beatsPerCycle = 4;
    const secondsPerBeat = 60 / this._bpm;
    return (beatsPerCycle * secondsPerBeat) / stepCount;
  }

  start() {
    if (this._playing) return;
    this._playing = true;
    this._startTime = this._synth.currentTime;

    const now = this._synth.currentTime;
    for (const [layerId, state] of this._layerState) {
      state.stepIndex = 0;
      state.nextStepTime = now;
      state.currentSteps = this._generateSteps(layerId);
    }

    this._timerId = setInterval(() => this._schedule(), LOOKAHEAD_MS);
    this._startBarTimer();
    this._bus.emit('transport:start', {});
  }

  stop() {
    if (!this._playing) return;
    this._playing = false;
    clearInterval(this._timerId);
    clearInterval(this._barTimerId);
    this._timerId = null;
    this._barTimerId = null;
    this._synth.releaseAllVoices();
    this._bus.emit('transport:stop', {});
  }

  _schedule() {
    if (!this._scene) return;
    const deadline = this._synth.currentTime + SCHEDULE_AHEAD;

    for (const layer of this._scene.layers) {
      const state = this._layerState.get(layer.id);
      if (!state || !state.currentSteps) continue;

      const stepCount = layer.params.steps?.value || 16;
      const dur = this._stepDuration(stepCount);

      while (state.nextStepTime < deadline) {
        // Shuffle: offset odd steps by a fraction of step duration
        const shuffle = layer.shuffle?.value ?? 0; // 0-1, where 0.5 = straight, >0.5 = swing
        const shuffleOffset = (state.stepIndex % 2 === 1) ? shuffle * dur * 0.5 : 0;
        this._scheduleStep(layer, state, state.nextStepTime + shuffleOffset);
        state.stepIndex++;

        if (state.stepIndex >= stepCount) {
          state.stepIndex = 0;
          state.cycleCount++;
          this._bus.emit('cycle:complete', { layerId: layer.id, cycle: state.cycleCount });
          this._mutateAndRegenerate(layer, state);
        }

        state.nextStepTime += dur;
      }
    }
  }

  _scheduleStep(layer, state, time) {
    if (layer.muted) return;

    const stepsAtPos = state.currentSteps.filter(
      s => s.position === state.stepIndex
    );

    for (const step of stepsAtPos) {
      if (Math.random() > step.probability) continue;

      this._synth.triggerVoice(layer.id, step.note, step.velocity, time);

      this._bus.emit('step:trigger', {
        layerId: layer.id,
        step,
        time,
        stepIndex: state.stepIndex,
      });
    }
  }

  _generateSteps(layerId) {
    const layer = this._scene?.layers.find(l => l.id === layerId);
    if (!layer) return [];
    const seed = this._hashLayerId(layerId) + (this._layerState.get(layerId)?.cycleCount || 0);
    return generateLayerSteps(layer, this._scene, this._registry, seed);
  }

  _hashLayerId(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = ((h << 5) - h + id.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  _mutateAndRegenerate(layer, state) {
    if (layer.stability < 1) {
      layer.params = mutateParams(layer.params, layer.stability);
      // Also mutate melodic rules (only if they use the schema format)
      if (layer.melodicContext?.rules) {
        const firstRule = Object.values(layer.melodicContext.rules)[0];
        if (firstRule && typeof firstRule === 'object' && 'value' in firstRule) {
          layer.melodicContext.rules = mutateParams(layer.melodicContext.rules, layer.stability);
        }
      }
      // Mutate shuffle
      if (layer.shuffle && typeof layer.shuffle === 'object' && 'value' in layer.shuffle) {
        layer.shuffle = mutateParams({ shuffle: layer.shuffle }, layer.stability).shuffle;
      }
      this._bus.emit('layer:mutated', { layerId: layer.id, params: layer.params, layer });
    }
    state.currentSteps = this._generateSteps(layer.id);
    // Update cached steps for renderer
    layer._cachedSteps = state.currentSteps;

    this._tickRecovery();
  }

  /**
   * Switch to a new scene without stopping the scheduler.
   * Preserves the clock so the playhead angle is continuous.
   */
  switchScene(newScene) {
    const angle = this.getPlayheadAngle();
    const now = this._synth.currentTime;

    this._scene = newScene;
    if (newScene) this._bpm = newScene.bpm;
    if (this._playing) this._startBarTimer();

    // Rebuild layer states aligned to current playhead position
    this._layerState.clear();
    if (!newScene) return;

    for (const layer of newScene.layers) {
      const stepCount = layer.params.steps?.value || 16;
      const stepIndex = Math.floor(angle * stepCount) % stepCount;
      const dur = this._stepDuration(stepCount);
      const steps = this._generateSteps(layer.id);
      layer._cachedSteps = steps;

      this._layerState.set(layer.id, {
        stepIndex,
        nextStepTime: now,
        cycleCount: 0,
        currentSteps: steps,
      });
    }
  }

  addLayerState(layerId) {
    const now = this._synth.currentTime;
    const steps = this._generateSteps(layerId);
    // Also cache on layer for renderer
    const layer = this._scene?.layers.find(l => l.id === layerId);
    if (layer) layer._cachedSteps = steps;
    this._layerState.set(layerId, {
      stepIndex: 0,
      nextStepTime: now,
      cycleCount: 0,
      currentSteps: steps,
    });
  }

  triggerExtinction(intensity = 0.8) {
    if (!this._scene) return;

    // Cache pre-extinction stability values for recovery
    this._preExtinctionStability = new Map();

    for (const layer of this._scene.layers) {
      this._preExtinctionStability.set(layer.id, layer.stability);

      // Apply chaos to generator params
      layer.params = chaosPerturb(layer.params, intensity);

      // Apply chaos to melodic rules if present
      if (layer.melodicContext?.rules) {
        const firstRule = Object.values(layer.melodicContext.rules)[0];
        if (firstRule && typeof firstRule === 'object' && 'value' in firstRule) {
          layer.melodicContext.rules = chaosPerturb(layer.melodicContext.rules, intensity);
        }
      }

      // Set stability to 0 (maximum mutation) during chaos
      layer.stability = 0;

      // Regenerate steps
      const state = this._layerState.get(layer.id);
      if (state) {
        state.currentSteps = this._generateSteps(layer.id);
        layer._cachedSteps = state.currentSteps;
      }
    }

    // Start recovery over 10 cycles
    this._extinctionRecovery = { cyclesRemaining: 10, totalCycles: 10 };

    this._bus.emit('extinction:triggered', { intensity });
    this._bus.emit('layer:mutated', { layerId: this._scene.layers[0]?.id, params: this._scene.layers[0]?.params });
  }

  _tickRecovery() {
    if (!this._extinctionRecovery || !this._scene) return;

    const { cyclesRemaining, totalCycles } = this._extinctionRecovery;
    if (cyclesRemaining <= 0) {
      // Recovery complete — restore original stability
      for (const layer of this._scene.layers) {
        const original = this._preExtinctionStability?.get(layer.id);
        if (original !== undefined) layer.stability = original;
      }
      this._extinctionRecovery = null;
      this._preExtinctionStability = null;
      this._bus.emit('extinction:recovered', {});
      return;
    }

    // Gradually restore stability
    const progress = 1 - (cyclesRemaining / totalCycles);
    for (const layer of this._scene.layers) {
      const original = this._preExtinctionStability?.get(layer.id) ?? 0.7;
      layer.stability = progress * original; // ramp from 0 toward original
    }

    this._extinctionRecovery.cyclesRemaining--;
  }

  removeLayerState(layerId) {
    this._layerState.delete(layerId);
  }

  _startBarTimer() {
    if (this._barTimerId) clearInterval(this._barTimerId);
    const barDuration = (4 * 60 / this._bpm) * 1000; // ms per bar
    this._barTimerId = setInterval(() => this._advanceChord(), barDuration);
  }

  _advanceChord() {
    const prog = this._scene?.chordProgression;
    if (!prog?.enabled || !prog.chords?.length) return;
    prog.cycleCounter = (prog.cycleCounter || 0) + 1;
    if (prog.cycleCounter >= (prog.chords[prog.currentIndex]?.duration || 4)) {
      prog.cycleCounter = 0;
      prog.currentIndex = (prog.currentIndex + 1) % prog.chords.length;
      // Regenerate all layer steps with new chord context
      for (const [layerId, state] of this._layerState) {
        state.currentSteps = this._generateSteps(layerId);
        const layer = this._scene?.layers.find(l => l.id === layerId);
        if (layer) layer._cachedSteps = state.currentSteps;
      }
      this._bus.emit('chord:changed', { chord: prog.chords[prog.currentIndex], index: prog.currentIndex });
    }
  }

  /** Returns normalized playhead angle (0-1) for the current time */
  getPlayheadAngle() {
    if (!this._playing || !this._scene) return 0;
    let maxSteps = 16;
    for (const layer of this._scene.layers) {
      const s = layer.params.steps?.value || 16;
      if (s > maxSteps) maxSteps = s;
    }
    const cycleDuration = this._stepDuration(maxSteps) * maxSteps;
    const elapsed = (this._synth.currentTime - this._startTime) % cycleDuration;
    return elapsed / cycleDuration;
  }
}
