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

    // Master gain
    this._masterGain = this._ctx.createGain();
    this._masterGain.gain.value = 0.8;

    // Master compressor
    this._compressor = this._ctx.createDynamicsCompressor();
    this._compressor.threshold.value = -24;
    this._compressor.knee.value = 12;
    this._compressor.ratio.value = 4;
    this._compressor.attack.value = 0.003;
    this._compressor.release.value = 0.25;

    // Limiter (aggressive compressor)
    this._limiter = this._ctx.createDynamicsCompressor();
    this._limiter.threshold.value = -3;
    this._limiter.knee.value = 0;
    this._limiter.ratio.value = 20;
    this._limiter.attack.value = 0.001;
    this._limiter.release.value = 0.01;

    // Analyser for visualizations
    this._analyser = this._ctx.createAnalyser();
    this._analyser.fftSize = 512;

    // Chain: masterGain -> compressor -> limiter -> analyser -> destination
    this._masterGain.connect(this._compressor);
    this._compressor.connect(this._limiter);
    this._limiter.connect(this._analyser);
    this._analyser.connect(this._ctx.destination);

    // Recorder setup: tap after limiter, before destination
    this._mediaStreamDest = this._ctx.createMediaStreamDestination();
    this._limiter.connect(this._mediaStreamDest);
    this._recorder = null;
    this._recordedChunks = [];

    if (this._ctx.state === 'suspended') {
      await this._ctx.resume();
    }
  }

  get masterGain() {
    return this._masterGain;
  }

  get analyser() { return this._analyser; }
  get compressor() { return this._compressor; }
  get limiter() { return this._limiter; }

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

  startRecording() {
    if (!this._mediaStreamDest) return;
    this._recordedChunks = [];
    this._recorder = new MediaRecorder(this._mediaStreamDest.stream, {
      mimeType: 'audio/webm;codecs=opus'
    });
    this._recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this._recordedChunks.push(e.data);
    };
    this._recorder.start(100); // collect data every 100ms
    return true;
  }

  stopRecording() {
    return new Promise((resolve) => {
      if (!this._recorder || this._recorder.state === 'inactive') {
        resolve(null);
        return;
      }
      this._recorder.onstop = () => {
        const blob = new Blob(this._recordedChunks, { type: 'audio/webm' });
        this._recordedChunks = [];
        resolve(blob);
      };
      this._recorder.stop();
    });
  }

  get isRecording() {
    return this._recorder?.state === 'recording';
  }

  setMasterVolume(value) {
    // value: 0-1
    if (this._masterGain) {
      this._masterGain.gain.linearRampToValueAtTime(value, this._ctx.currentTime + 0.05);
    }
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
