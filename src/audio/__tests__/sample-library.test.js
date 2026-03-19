import { describe, it, expect, vi } from 'vitest';
import { SampleLibrary } from '../sample-library.js';

function fakeBuffer(duration = 1.0, length = 44100) {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = Math.sin(i * 0.1) * 0.5;
  return { duration, length, sampleRate: 44100, numberOfChannels: 1, getChannelData: () => data };
}

describe('SampleLibrary', () => {
  describe('set and get', () => {
    it('stores buffer with category and duration', () => {
      const lib = new SampleLibrary();
      const buf = fakeBuffer(0.5);
      lib.set('kick', buf, 'drums');
      expect(lib.get('kick')).toBe(buf);
      expect(lib.has('kick')).toBe(true);
    });
    it('defaults category to drums', () => {
      const lib = new SampleLibrary();
      lib.set('snare', fakeBuffer());
      const meta = lib.getMeta('snare');
      expect(meta.category).toBe('drums');
    });
  });
  describe('getMeta', () => {
    it('returns metadata object', () => {
      const lib = new SampleLibrary();
      const buf = fakeBuffer(2.5);
      lib.set('vocal', buf, 'recorded');
      const meta = lib.getMeta('vocal');
      expect(meta.category).toBe('recorded');
      expect(meta.duration).toBe(2.5);
      expect(meta.peaks).toBeInstanceOf(Float32Array);
      expect(meta.peaks.length).toBe(12);
    });
    it('returns null for missing id', () => {
      const lib = new SampleLibrary();
      expect(lib.getMeta('nope')).toBeNull();
    });
  });
  describe('list', () => {
    it('returns array of {id, category, duration}', () => {
      const lib = new SampleLibrary();
      lib.set('a', fakeBuffer(0.2), 'drums');
      lib.set('b', fakeBuffer(1.0), 'imported');
      const items = lib.list();
      expect(items).toHaveLength(2);
      expect(items[0]).toEqual({ id: 'a', category: 'drums', duration: 0.2 });
      expect(items[1]).toEqual({ id: 'b', category: 'imported', duration: 1.0 });
    });
  });
  describe('addWithUniqueId', () => {
    it('returns base name when no collision', () => {
      const lib = new SampleLibrary();
      const id = lib.addWithUniqueId('rec', fakeBuffer(), 'recorded');
      expect(id).toBe('rec');
    });
    it('appends suffix on collision', () => {
      const lib = new SampleLibrary();
      lib.set('rec', fakeBuffer(), 'recorded');
      const id = lib.addWithUniqueId('rec', fakeBuffer(), 'recorded');
      expect(id).toBe('rec-2');
    });
    it('increments suffix until unique', () => {
      const lib = new SampleLibrary();
      lib.set('rec', fakeBuffer(), 'recorded');
      lib.set('rec-2', fakeBuffer(), 'recorded');
      const id = lib.addWithUniqueId('rec', fakeBuffer(), 'recorded');
      expect(id).toBe('rec-3');
    });
  });
  describe('delete', () => {
    it('removes non-drum samples', () => {
      const lib = new SampleLibrary();
      lib.set('vocal', fakeBuffer(), 'recorded');
      expect(lib.delete('vocal')).toBe(true);
      expect(lib.has('vocal')).toBe(false);
    });
    it('refuses to delete drum samples', () => {
      const lib = new SampleLibrary();
      lib.set('kick', fakeBuffer(), 'drums');
      expect(lib.delete('kick')).toBe(false);
      expect(lib.has('kick')).toBe(true);
    });
    it('returns false for missing id', () => {
      const lib = new SampleLibrary();
      expect(lib.delete('nope')).toBe(false);
    });
  });
  describe('rename', () => {
    it('renames entry preserving metadata', () => {
      const lib = new SampleLibrary();
      const buf = fakeBuffer();
      lib.set('old', buf, 'imported');
      expect(lib.rename('old', 'new')).toBe(true);
      expect(lib.has('old')).toBe(false);
      expect(lib.get('new')).toBe(buf);
      expect(lib.getMeta('new').category).toBe('imported');
    });
    it('returns false for missing id', () => {
      const lib = new SampleLibrary();
      expect(lib.rename('nope', 'x')).toBe(false);
    });
    it('rejects rename when target name already exists', () => {
      const lib = new SampleLibrary();
      lib.set('a', fakeBuffer(), 'imported');
      lib.set('b', fakeBuffer(), 'imported');
      expect(lib.rename('a', 'b')).toBe(false);
      expect(lib.has('a')).toBe(true);
      expect(lib.has('b')).toBe(true);
    });
  });
  describe('getWaveformPeaks', () => {
    it('returns cached peaks array', () => {
      const lib = new SampleLibrary();
      lib.set('test', fakeBuffer(), 'drums');
      const peaks = lib.getWaveformPeaks('test');
      expect(peaks).toBeInstanceOf(Float32Array);
      expect(peaks.length).toBe(12);
      for (const p of peaks) expect(p).toBeGreaterThanOrEqual(0);
    });
    it('returns null for missing id', () => {
      const lib = new SampleLibrary();
      expect(lib.getWaveformPeaks('nope')).toBeNull();
    });
  });
});
