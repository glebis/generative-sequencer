import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MicRecorder } from '../mic-recorder.js';

// Mock navigator.mediaDevices
const mockStream = {
  getTracks: () => [{ stop: vi.fn() }],
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: vi.fn().mockResolvedValue(mockStream),
      enumerateDevices: vi.fn().mockResolvedValue([
        { kind: 'audioinput', deviceId: 'mic1', label: 'Built-in Mic' },
        { kind: 'audioinput', deviceId: 'mic2', label: 'USB Mic' },
        { kind: 'videoinput', deviceId: 'cam1', label: 'Camera' },
      ]),
    },
  });
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

function mockAudioContext() {
  return {
    sampleRate: 44100,
    destination: {},
    createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() }),
    createAnalyser: vi.fn().mockReturnValue({ fftSize: 0, getByteTimeDomainData: vi.fn(), frequencyBinCount: 128 }),
    createScriptProcessor: vi.fn().mockReturnValue({
      connect: vi.fn(),
      disconnect: vi.fn(),
      onaudioprocess: null,
    }),
    createBuffer: vi.fn().mockImplementation((channels, length, sampleRate) => ({
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    })),
  };
}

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
      const ctx = mockAudioContext();
      const rec = new MicRecorder(ctx);
      await rec.start({ deviceId: 'mic1' });
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: { deviceId: { exact: 'mic1' } },
      });
      expect(rec.isRecording).toBe(true);
    });

    it('creates ScriptProcessor for PCM capture', async () => {
      const ctx = mockAudioContext();
      const rec = new MicRecorder(ctx);
      await rec.start({});
      expect(ctx.createScriptProcessor).toHaveBeenCalledWith(4096, 1, 1);
    });
  });

  describe('stop', () => {
    it('returns null when not recording', async () => {
      const rec = new MicRecorder(mockAudioContext());
      const result = await rec.stop();
      expect(result).toBeNull();
    });

    it('builds AudioBuffer from PCM chunks and cleans up', async () => {
      const stopTrack = vi.fn();
      const mockStreamLocal = { getTracks: () => [{ stop: stopTrack }] };
      vi.stubGlobal('navigator', {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue(mockStreamLocal),
          enumerateDevices: vi.fn().mockResolvedValue([]),
        },
      });

      const ctx = mockAudioContext();
      const rec = new MicRecorder(ctx);
      await rec.start({});

      // Simulate audio data arriving via ScriptProcessor
      const processor = ctx.createScriptProcessor.mock.results[0].value;
      const fakeInput = new Float32Array([0.1, 0.2, 0.3, 0.4]);
      processor.onaudioprocess({
        inputBuffer: { getChannelData: () => fakeInput },
      });
      processor.onaudioprocess({
        inputBuffer: { getChannelData: () => new Float32Array([0.5, 0.6]) },
      });

      const buffer = await rec.stop();
      expect(buffer).not.toBeNull();
      expect(ctx.createBuffer).toHaveBeenCalledWith(1, 6, 44100);
      expect(buffer.duration).toBeCloseTo(6 / 44100, 5);
      expect(rec.isRecording).toBe(false);
      expect(stopTrack).toHaveBeenCalled();
    });

    it('returns null when no audio data collected', async () => {
      const ctx = mockAudioContext();
      const rec = new MicRecorder(ctx);
      await rec.start({});
      const buffer = await rec.stop();
      expect(buffer).toBeNull();
    });
  });

  describe('bar-synced auto-stop', () => {
    it('sets a timeout based on bars and bpm', async () => {
      vi.useFakeTimers();
      const ctx = mockAudioContext();
      const rec = new MicRecorder(ctx);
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
