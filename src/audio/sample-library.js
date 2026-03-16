import { generateDrumKit } from './drum-synth.js';

export class SampleLibrary {
  constructor() {
    this._buffers = new Map();
  }

  has(id) { return this._buffers.has(id); }
  get(id) { return this._buffers.get(id) || null; }
  set(id, buffer) { this._buffers.set(id, buffer); }
  list() { return [...this._buffers.keys()]; }

  generateBuiltIns(ctx) {
    const kit = generateDrumKit(ctx);
    for (const [id, buffer] of Object.entries(kit)) {
      this._buffers.set(id, buffer);
    }
  }

  async loadFromUrl(ctx, id, url) {
    const resp = await fetch(url);
    const ab = await resp.arrayBuffer();
    const buffer = await ctx.decodeAudioData(ab);
    this._buffers.set(id, buffer);
    return buffer;
  }

  async loadFromFile(ctx, file) {
    const ab = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(ab);
    const id = file.name.replace(/\.[^.]+$/, '');
    this._buffers.set(id, buffer);
    return { id, buffer };
  }
}
