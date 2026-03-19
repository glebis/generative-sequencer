// src/audio/__tests__/mic-recorder.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MicRecorder } from '../mic-recorder.js';

// Mock navigator.mediaDevices
const mockStream = {
  getTracks: () => [{ stop: vi.fn() }],
};

const mockMediaRecorder = {
  start: vi.fn(),
  stop: vi.fn(),
  ondataavailable: null,
  onstop: null,
  state: 'inactive',
};

beforeEach(() => {
  vi.restoreAllMocks();
  const mockMediaDevices = {
    getUserMedia: vi.fn().mockResolvedValue(mockStream),
    enumerateDevices: vi.fn().mockResolvedValue([
      { kind: 'audioinput', deviceId: 'mic1', label: 'Built-in Mic' },
      { kind: 'audioinput', deviceId: 'mic2', label: 'USB Mic' },
      { kind: 'videoinput', deviceId: 'cam1', label: 'Camera' },
    ]),
  };
  vi.stubGlobal('navigator', { mediaDevices: mockMediaDevices });
  vi.stubGlobal('requestAnimationFrame', vi.fn((cb) => setTimeout(cb, 0)));
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id) => clearTimeout(id)));
  globalThis.MediaRecorder = vi.fn().mockImplementation(() => mockMediaRecorder);
  globalThis.MediaRecorder.isTypeSupported = vi.fn().mockReturnValue(true);
});

describe('MicRecorder', () => {
  describe('enumerateDevices', () => {
    it('returns only audio input devices', async () => {
      const rec = new MicRecorder({});
      const devices = await rec.enumerateDevices();
      expect(devices).toHaveLength(2);
      expect(devices[0].label).toBe('Built-in Mic');
      expect(devices[1].label).toBe('USB Mic');
    });
  });

  describe('isRecording', () => {
    it('defaults to false', () => {
      const rec = new MicRecorder({});
      expect(rec.isRecording).toBe(false);
    });
  });

  describe('start', () => {
    it('requests mic with given deviceId', async () => {
      const rec = new MicRecorder({
        createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn() }),
        createAnalyser: vi.fn().mockReturnValue({ fftSize: 0, getByteTimeDomainData: vi.fn() }),
      });
      await rec.start({ deviceId: 'mic1' });
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: { deviceId: { exact: 'mic1' } },
      });
      expect(rec.isRecording).toBe(true);
    });
  });

  describe('codec selection', () => {
    it('tries webm/opus first', async () => {
      const rec = new MicRecorder({
        createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn() }),
        createAnalyser: vi.fn().mockReturnValue({ fftSize: 0, getByteTimeDomainData: vi.fn() }),
      });
      // isTypeSupported is already mocked to return true
      await rec.start({});
      expect(MediaRecorder.isTypeSupported).toHaveBeenCalledWith('audio/webm;codecs=opus');
    });
  });

  describe('stop', () => {
    it('returns null when not recording', async () => {
      const rec = new MicRecorder({});
      const result = await rec.stop();
      expect(result).toBeNull();
    });

    it('cleans up stream tracks on stop', async () => {
      const stopTrack = vi.fn();
      const mockStreamLocal = { getTracks: () => [{ stop: stopTrack }] };
      globalThis.navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStreamLocal);

      const fakeAudioBuffer = { duration: 1.0 };
      const mockCtx = {
        createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() }),
        createAnalyser: vi.fn().mockReturnValue({ fftSize: 0, getByteTimeDomainData: vi.fn(), frequencyBinCount: 128 }),
        decodeAudioData: vi.fn().mockResolvedValue(fakeAudioBuffer),
      };

      // Simulate MediaRecorder that fires onstop when stop() is called
      let recorderInstance;
      globalThis.MediaRecorder = vi.fn().mockImplementation((stream, opts) => {
        recorderInstance = {
          start: vi.fn().mockImplementation(function() {
            // Simulate data available after start
            setTimeout(() => {
              if (this.ondataavailable) this.ondataavailable({ data: { size: 100 } });
            }, 0);
          }),
          stop: vi.fn().mockImplementation(function() {
            this.state = 'inactive';
            if (this.onstop) setTimeout(() => this.onstop(), 0);
          }),
          requestData: vi.fn(),
          ondataavailable: null,
          onstop: null,
          state: 'recording',
          mimeType: 'audio/webm;codecs=opus',
        };
        return recorderInstance;
      });
      globalThis.MediaRecorder.isTypeSupported = vi.fn().mockReturnValue(true);
      globalThis.Blob = class { constructor() { this.size = 100; } arrayBuffer() { return Promise.resolve(new ArrayBuffer(8)); } };

      const rec = new MicRecorder(mockCtx);
      await rec.start({});
      expect(rec.isRecording).toBe(true);

      const buffer = await rec.stop();
      expect(rec.isRecording).toBe(false);
      expect(stopTrack).toHaveBeenCalled();
      expect(buffer).toBe(fakeAudioBuffer);
    });
  });

  describe('bar-synced auto-stop', () => {
    it('sets a timeout based on bars and bpm', async () => {
      vi.useFakeTimers();
      const mockCtx = {
        createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() }),
        createAnalyser: vi.fn().mockReturnValue({ fftSize: 0, getByteTimeDomainData: vi.fn(), frequencyBinCount: 128 }),
        decodeAudioData: vi.fn().mockResolvedValue({ duration: 2.0 }),
      };

      let recorderInstance;
      globalThis.MediaRecorder = vi.fn().mockImplementation(() => {
        recorderInstance = {
          start: vi.fn(), stop: vi.fn().mockImplementation(function() { if (this.onstop) setTimeout(() => this.onstop(), 0); }),
          ondataavailable: null, onstop: null, state: 'recording', mimeType: 'audio/webm',
        };
        return recorderInstance;
      });
      globalThis.MediaRecorder.isTypeSupported = vi.fn().mockReturnValue(true);
      globalThis.Blob = class { arrayBuffer() { return Promise.resolve(new ArrayBuffer(0)); } };

      const rec = new MicRecorder(mockCtx);
      const stopSpy = vi.spyOn(rec, 'stop');
      await rec.start({ bars: 2, bpm: 120 });

      // 2 bars at 120 bpm = 2 * 4 * 0.5s = 4s
      expect(rec.isRecording).toBe(true);
      vi.advanceTimersByTime(4000);
      expect(stopSpy).toHaveBeenCalled();

      vi.useRealTimers();
    });
  });
});
