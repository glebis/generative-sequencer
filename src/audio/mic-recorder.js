// src/audio/mic-recorder.js

const CODEC_PREFERENCE = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/mp4',
];

export class MicRecorder {
  constructor(audioContext) {
    this._ctx = audioContext;
    this._stream = null;
    this._recorder = null;
    this._chunks = [];
    this._analyser = null;
    this._source = null;
    this._recording = false;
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

    // Connect to analyser for waveform visualization (NOT to destination)
    this._source = this._ctx.createMediaStreamSource(this._stream);
    this._analyser = this._ctx.createAnalyser();
    this._analyser.fftSize = 256;
    this._source.connect(this._analyser);

    // Select codec
    const mimeType = this._selectCodec();

    // Create MediaRecorder
    this._chunks = [];
    this._recorder = new MediaRecorder(this._stream, mimeType ? { mimeType } : undefined);
    this._recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this._chunks.push(e.data);
    };
    this._recorder.start(100); // collect every 100ms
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

    if (this._autoStopTimer) {
      clearTimeout(this._autoStopTimer);
      this._autoStopTimer = null;
    }

    this._stopWaveformLoop();

    // Request final data before stopping to avoid empty chunks
    return new Promise((resolve, reject) => {
      const mimeType = this._recorder.mimeType;
      this._recorder.onstop = async () => {
        try {
          if (this._chunks.length === 0) {
            resolve(null); // no data captured
            return;
          }
          const blob = new Blob(this._chunks, { type: mimeType });
          if (blob.size === 0) {
            resolve(null);
            return;
          }
          const arrayBuffer = await blob.arrayBuffer();
          const audioBuffer = await this._ctx.decodeAudioData(arrayBuffer);
          resolve(audioBuffer);
        } catch (err) {
          reject(err);
        } finally {
          this._cleanup();
        }
      };
      // Request any pending data before stopping
      if (this._recorder.state === 'recording' && this._recorder.requestData) {
        this._recorder.requestData();
      }
      this._recorder.stop();
      this._recording = false;
    });
  }

  onWaveformData(callback) {
    this._waveformCallback = callback;
  }

  getAnalyserData() {
    if (!this._analyser) return null;
    const data = new Uint8Array(this._analyser.frequencyBinCount);
    this._analyser.getByteTimeDomainData(data);
    return data;
  }

  _selectCodec() {
    for (const codec of CODEC_PREFERENCE) {
      if (MediaRecorder.isTypeSupported(codec)) return codec;
    }
    return null; // use browser default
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
    if (this._source) { this._source.disconnect(); this._source = null; }
    if (this._analyser) { this._analyser = null; }
    if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
      this._stream = null;
    }
    this._recorder = null;
    this._chunks = [];
  }
}
