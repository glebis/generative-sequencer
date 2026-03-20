/**
 * MicRecorder — captures audio from microphone as raw PCM via Web Audio API.
 * Uses ScriptProcessorNode to collect Float32Array samples directly,
 * bypassing MediaRecorder + decodeAudioData (which fails on webm/opus in Chrome).
 */
export class MicRecorder {
  constructor(audioContext) {
    this._ctx = audioContext;
    this._stream = null;
    this._source = null;
    this._analyser = null;
    this._processor = null;
    this._recording = false;
    this._pcmChunks = []; // Float32Array[]
    this._sampleRate = 0;
    this._autoStopTimer = null;
    this._waveformCallback = null;
    this._animFrame = null;
  }

  get isRecording() { return this._recording; }

  async enumerateDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter(d => d.kind === 'audioinput');
  }

  async start({ deviceId, bars = 0, bpm = 120 } = {}) {
    if (this._recording) return;

    // Get mic stream
    const constraints = { audio: deviceId ? { deviceId: { exact: deviceId } } : true };
    this._stream = await navigator.mediaDevices.getUserMedia(constraints);

    // Connect source → analyser (for waveform viz) + processor (for PCM capture)
    this._source = this._ctx.createMediaStreamSource(this._stream);
    this._sampleRate = this._ctx.sampleRate;

    this._analyser = this._ctx.createAnalyser();
    this._analyser.fftSize = 256;
    this._source.connect(this._analyser);

    // ScriptProcessorNode to capture raw PCM (mono, channel 0)
    // bufferSize 4096 = ~93ms at 44100Hz — good balance of latency vs overhead
    this._processor = this._ctx.createScriptProcessor(4096, 1, 1);
    this._pcmChunks = [];
    this._processor.onaudioprocess = (e) => {
      if (!this._recording) return;
      // Copy input buffer (it gets reused)
      const input = e.inputBuffer.getChannelData(0);
      this._pcmChunks.push(new Float32Array(input));
    };
    this._source.connect(this._processor);
    // Must connect processor to destination for it to fire (silent output)
    this._processor.connect(this._ctx.destination);

    this._recording = true;

    // Start waveform animation
    this._startWaveformLoop();

    // Auto-stop for bar-synced recording
    if (bars > 0) {
      const totalDuration = bars * 4 * (60 / bpm);
      this._autoStopTimer = setTimeout(() => this.stop(), totalDuration * 1000);
    }
  }

  async stop() {
    if (!this._recording) return null;
    this._recording = false;

    if (this._autoStopTimer) {
      clearTimeout(this._autoStopTimer);
      this._autoStopTimer = null;
    }

    this._stopWaveformLoop();

    // Build AudioBuffer from collected PCM chunks
    try {
      if (this._pcmChunks.length === 0) {
        this._cleanup();
        return null;
      }

      const totalLength = this._pcmChunks.reduce((sum, chunk) => sum + chunk.length, 0);
      if (totalLength === 0) {
        this._cleanup();
        return null;
      }

      const audioBuffer = this._ctx.createBuffer(1, totalLength, this._sampleRate);
      const output = audioBuffer.getChannelData(0);
      let offset = 0;
      for (const chunk of this._pcmChunks) {
        output.set(chunk, offset);
        offset += chunk.length;
      }

      this._cleanup();
      return audioBuffer;
    } catch (err) {
      this._cleanup();
      throw err;
    }
  }

  onWaveformData(callback) {
    this._waveformCallback = callback;
  }

  _startWaveformLoop() {
    const tick = () => {
      if (!this._recording) return;
      if (this._waveformCallback && this._analyser) {
        const data = new Uint8Array(this._analyser.frequencyBinCount);
        this._analyser.getByteTimeDomainData(data);
        this._waveformCallback(data);
      }
      this._animFrame = requestAnimationFrame(tick);
    };
    tick();
  }

  _stopWaveformLoop() {
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = null;
    }
  }

  _cleanup() {
    if (this._processor) {
      this._processor.disconnect();
      this._processor.onaudioprocess = null;
      this._processor = null;
    }
    if (this._source) { this._source.disconnect(); this._source = null; }
    this._analyser = null;
    if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
      this._stream = null;
    }
    this._pcmChunks = [];
  }
}
