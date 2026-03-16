export class SynthCore {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._voices = new Map(); // layerId -> voice instance
  }

  get ctx() {
    return this._ctx;
  }

  /** Must be called after user gesture (click/keypress) */
  async init() {
    if (this._ctx) return;
    this._ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._masterGain = this._ctx.createGain();
    this._masterGain.gain.value = 0.8;
    this._masterGain.connect(this._ctx.destination);

    if (this._ctx.state === 'suspended') {
      await this._ctx.resume();
    }
  }

  get masterGain() {
    return this._masterGain;
  }

  get currentTime() {
    return this._ctx?.currentTime ?? 0;
  }

  setVoice(layerId, voice) {
    this.removeVoice(layerId);
    voice.output.connect(this._masterGain);
    this._voices.set(layerId, voice);
  }

  removeVoice(layerId) {
    const existing = this._voices.get(layerId);
    if (existing) {
      existing.dispose?.();
      try { existing.output.disconnect(); } catch (_) {}
      this._voices.delete(layerId);
    }
  }

  getVoice(layerId) {
    return this._voices.get(layerId) || null;
  }

  triggerVoice(layerId, note, velocity, time) {
    const voice = this._voices.get(layerId);
    if (voice) voice.trigger(note, velocity, time);
  }

  releaseAllVoices() {
    for (const [id, voice] of this._voices) {
      try {
        if (voice.release) voice.release();
        voice.output.disconnect();
      } catch (_) {}
    }
    this._voices.clear();
  }
}
