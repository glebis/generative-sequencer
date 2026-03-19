import { generateDrumKit } from './drum-synth.js';

export class SampleLibrary {
  constructor() {
    this._entries = new Map();
  }

  has(id) { return this._entries.has(id); }
  get(id) { return this._entries.get(id)?.buffer || null; }
  getMeta(id) { return this._entries.get(id) || null; }

  set(id, buffer, category = 'drums') {
    const peaks = this._computePeaks(buffer, 12);
    this._entries.set(id, { buffer, category, duration: buffer.duration, peaks });
  }

  addWithUniqueId(baseName, buffer, category) {
    let id = baseName;
    let n = 2;
    while (this._entries.has(id)) { id = `${baseName}-${n++}`; }
    this.set(id, buffer, category);
    return id;
  }

  list() {
    return [...this._entries.entries()].map(([id, e]) => ({
      id, category: e.category, duration: e.duration,
    }));
  }

  delete(id) {
    const entry = this._entries.get(id);
    if (!entry || entry.category === 'drums') return false;
    this._entries.delete(id);
    return true;
  }

  rename(id, newName) {
    const entry = this._entries.get(id);
    if (!entry) return false;
    this._entries.delete(id);
    this._entries.set(newName, entry);
    return true;
  }

  getWaveformPeaks(id) { return this._entries.get(id)?.peaks || null; }

  generateBuiltIns(ctx) {
    const kit = generateDrumKit(ctx);
    for (const [id, buffer] of Object.entries(kit)) {
      this.set(id, buffer, 'drums');
    }
  }

  async loadFromUrl(ctx, id, url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Failed to load sample from ${url}: ${resp.status}`);
    const ab = await resp.arrayBuffer();
    try {
      const buffer = await ctx.decodeAudioData(ab);
      this.set(id, buffer, 'imported');
      return buffer;
    } catch (err) {
      throw new Error(`Failed to decode audio from ${url}: ${err.message}`);
    }
  }

  async loadFromFile(ctx, file, category = 'imported') {
    const ab = await file.arrayBuffer();
    try {
      const buffer = await ctx.decodeAudioData(ab);
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const id = this.addWithUniqueId(baseName, buffer, category);
      return { id, buffer };
    } catch (err) {
      throw new Error(`Failed to decode ${file.name}: ${err.message}`);
    }
  }

  _computePeaks(buffer, numBuckets) {
    const data = buffer.getChannelData(0);
    const bucketSize = Math.floor(data.length / numBuckets);
    const peaks = new Float32Array(numBuckets);
    for (let i = 0; i < numBuckets; i++) {
      let max = 0;
      for (let j = 0; j < bucketSize; j++) {
        max = Math.max(max, Math.abs(data[i * bucketSize + j]));
      }
      peaks[i] = max;
    }
    return peaks;
  }
}
