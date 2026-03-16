import { mutateParams } from './mutation-engine.js';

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
    this._bus.emit('transport:start', {});
  }

  stop() {
    if (!this._playing) return;
    this._playing = false;
    clearInterval(this._timerId);
    this._timerId = null;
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
        this._scheduleStep(layer, state, state.nextStepTime);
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
    const gen = this._registry.getGenerator(layer.generatorId);
    if (!gen) return [];
    return gen.generate(layer.params);
  }

  _mutateAndRegenerate(layer, state) {
    if (layer.stability < 1) {
      layer.params = mutateParams(layer.params, layer.stability);
      this._bus.emit('layer:mutated', { layerId: layer.id, params: layer.params, layer });
    }
    state.currentSteps = this._generateSteps(layer.id);
    // Update cached steps for renderer
    layer._cachedSteps = state.currentSteps;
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

  removeLayerState(layerId) {
    this._layerState.delete(layerId);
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
