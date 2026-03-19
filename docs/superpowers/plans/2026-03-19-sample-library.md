# Sample Library Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a collapsible sample library panel with mic recording (free + bar-synced), audio file import, categorized browser with waveform thumbnails, trim/crop with beat/bar snapping, and right-click context menu.

**Architecture:** New `SamplePanel` UI component (follows `MasterFX` pattern) backed by an upgraded `SampleLibrary` data model (entries with metadata) and a new `MicRecorder` audio module. Communication through existing event bus. BPM read from `sceneManager.getActiveScene().bpm`.

**Tech Stack:** Web Audio API (AudioContext, MediaRecorder, getUserMedia, AnalyserNode), Vitest for tests, vanilla JS with event bus pattern.

**Spec:** `docs/superpowers/specs/2026-03-19-sample-library-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `src/audio/sample-library.js` | Modify | Entries map with `{buffer, category, duration, peaks}`, CRUD, waveform peaks |
| `src/audio/mic-recorder.js` | Create | Mic access, MediaRecorder, bar-synced auto-stop, AnalyserNode for live waveform |
| `src/ui/sample-panel.js` | Create | Panel UI: recorder inline, browser list, trim, context menu, drop zone |
| `src/main.js` | Modify | Import SamplePanel, wire `sample:*` bus events, update `setSampleList` call |
| `src/ui/transport.js` | Modify | Add "Samples" toggle button |
| `index.html` | Modify | Add `#sample-panel` div |
| `src/styles.css` | Modify | Add all `.sp-*` styles |
| `src/audio/__tests__/sample-library.test.js` | Create | Tests for upgraded SampleLibrary |
| `src/audio/__tests__/mic-recorder.test.js` | Create | Tests for MicRecorder |
| `src/ui/__tests__/sample-panel.test.js` | Skip (manual) | SamplePanel is DOM-heavy vanilla JS — tested manually in Task 8 |

---

## Task 1: Upgrade SampleLibrary Data Model

**Files:**
- Modify: `src/audio/sample-library.js` (full rewrite of internals)
- Create: `src/audio/__tests__/sample-library.test.js`

- [ ] **Step 1: Write failing tests for the new data model**

```js
// src/audio/__tests__/sample-library.test.js
import { describe, it, expect, vi } from 'vitest';
import { SampleLibrary } from '../sample-library.js';

// Helper: create a fake AudioBuffer-like object
function fakeBuffer(duration = 1.0, length = 44100) {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = Math.sin(i * 0.1) * 0.5;
  return {
    duration,
    length,
    sampleRate: 44100,
    numberOfChannels: 1,
    getChannelData: () => data,
  };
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
      expect(lib.has('rec')).toBe(true);
    });

    it('appends suffix on collision', () => {
      const lib = new SampleLibrary();
      lib.set('rec', fakeBuffer(), 'recorded');
      const id = lib.addWithUniqueId('rec', fakeBuffer(), 'recorded');
      expect(id).toBe('rec-2');
      expect(lib.has('rec-2')).toBe(true);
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
  });

  describe('getWaveformPeaks', () => {
    it('returns cached peaks array', () => {
      const lib = new SampleLibrary();
      lib.set('test', fakeBuffer(), 'drums');
      const peaks = lib.getWaveformPeaks('test');
      expect(peaks).toBeInstanceOf(Float32Array);
      expect(peaks.length).toBe(12);
      // All peaks should be positive (absolute values)
      for (const p of peaks) expect(p).toBeGreaterThanOrEqual(0);
    });

    it('returns null for missing id', () => {
      const lib = new SampleLibrary();
      expect(lib.getWaveformPeaks('nope')).toBeNull();
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/audio/__tests__/sample-library.test.js`
Expected: Multiple failures — `getMeta`, `addWithUniqueId`, `delete`, `rename`, `getWaveformPeaks` don't exist. `list()` returns strings not objects.

- [ ] **Step 3: Implement the upgraded SampleLibrary**

Replace the contents of `src/audio/sample-library.js`:

```js
import { generateDrumKit } from './drum-synth.js';

export class SampleLibrary {
  constructor() {
    this._entries = new Map(); // id → { buffer, category, duration, peaks }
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/audio/__tests__/sample-library.test.js`
Expected: All tests PASS.

- [ ] **Step 5: Fix backward compatibility in main.js**

In `src/main.js`, find line 160:
```js
sidebar.setSampleList(sampleLibrary.list());
```
Replace with:
```js
sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
```

Also search for any other calls to `sampleLibrary.list()` and update them similarly.

- [ ] **Step 6: Run full test suite**

Run: `npx vitest run`
Expected: All existing tests still pass + new SampleLibrary tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/audio/sample-library.js src/audio/__tests__/sample-library.test.js src/main.js
git commit -m "feat: upgrade SampleLibrary with entries model, CRUD, waveform peaks"
```

---

## Task 2: Create MicRecorder Module

**Files:**
- Create: `src/audio/mic-recorder.js`
- Create: `src/audio/__tests__/mic-recorder.test.js`

- [ ] **Step 1: Write failing tests for MicRecorder**

```js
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
  globalThis.navigator = {
    mediaDevices: {
      getUserMedia: vi.fn().mockResolvedValue(mockStream),
      enumerateDevices: vi.fn().mockResolvedValue([
        { kind: 'audioinput', deviceId: 'mic1', label: 'Built-in Mic' },
        { kind: 'audioinput', deviceId: 'mic2', label: 'USB Mic' },
        { kind: 'videoinput', deviceId: 'cam1', label: 'Camera' },
      ]),
    },
  };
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
    it('tries webm/opus first', () => {
      const rec = new MicRecorder({
        createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn() }),
        createAnalyser: vi.fn().mockReturnValue({ fftSize: 0, getByteTimeDomainData: vi.fn() }),
      });
      // isTypeSupported is already mocked to return true
      rec.start({});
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
          start: vi.fn(),
          stop: vi.fn().mockImplementation(function() {
            this.state = 'inactive';
            if (this.onstop) setTimeout(() => this.onstop(), 0);
          }),
          ondataavailable: null,
          onstop: null,
          state: 'recording',
          mimeType: 'audio/webm;codecs=opus',
        };
        return recorderInstance;
      });
      globalThis.MediaRecorder.isTypeSupported = vi.fn().mockReturnValue(true);
      globalThis.Blob = class { arrayBuffer() { return Promise.resolve(new ArrayBuffer(0)); } };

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/audio/__tests__/mic-recorder.test.js`
Expected: FAIL — `MicRecorder` doesn't exist yet.

- [ ] **Step 3: Implement MicRecorder**

```js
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

    return new Promise((resolve, reject) => {
      this._recorder.onstop = async () => {
        try {
          const blob = new Blob(this._chunks, { type: this._recorder.mimeType });
          const arrayBuffer = await blob.arrayBuffer();
          const audioBuffer = await this._ctx.decodeAudioData(arrayBuffer);
          resolve(audioBuffer);
        } catch (err) {
          reject(err);
        } finally {
          this._cleanup();
        }
      };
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/audio/__tests__/mic-recorder.test.js`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/audio/mic-recorder.js src/audio/__tests__/mic-recorder.test.js
git commit -m "feat: add MicRecorder module for mic capture with bar-synced auto-stop"
```

---

## Task 3: Add Panel Mount Point and Toggle Button

**Files:**
- Modify: `index.html` (add `#sample-panel` div)
- Modify: `src/ui/transport.js` (add "Samples" button)

- [ ] **Step 1: Add mount point to index.html**

In `index.html`, after line 13 (`<div id="layer-sidebar"...>`), add:
```html
<div id="sample-panel"></div>
```

- [ ] **Step 2: Add Samples button to transport.js**

In `src/ui/transport.js`, find the existing FX button in `_render()`:
```html
<button class="transport-btn" data-action="master-fx" style="font-size:11px" title="Master effects">FX</button>
```
Add immediately after it:
```html
<button class="transport-btn" data-action="sample-panel" style="font-size:11px" title="Sample library">Samples</button>
```

In the `_bind()` click handler, find:
```js
if (action === 'master-fx') this._bus.emit('master-fx:toggle', {});
```
Add after it:
```js
if (action === 'sample-panel') this._bus.emit('sample-panel:toggle', {});
```

- [ ] **Step 3: Verify app still loads**

Run: `npm run dev` — open http://localhost:3000, confirm the "Samples" button appears in transport bar next to "FX". Clicking it should do nothing yet (no handler).

- [ ] **Step 4: Commit**

```bash
git add index.html src/ui/transport.js
git commit -m "feat: add sample panel mount point and transport toggle button"
```

---

## Task 4: Add SP Styles to CSS

**Files:**
- Modify: `src/styles.css`

- [ ] **Step 1: Add all `.sp-*` styles**

Append to the end of `src/styles.css` (before any `@media` queries if present). The styles follow existing patterns — dark backgrounds, green accent, monospace font. Reference the existing `master-fx-panel` styles for consistency.

```css
/* ═══════════════════════════════════════════
   Sample Panel (.sp-*)
   ═══════════════════════════════════════════ */

.sp-panel {
  position: fixed; right: 0; top: 50%;
  transform: translateY(-50%);
  width: 280px; max-height: 85vh;
  background: var(--bg-raised);
  border: 1px solid var(--border-default);
  border-radius: 6px;
  font-size: 11px;
  z-index: 90;
  overflow-y: auto;
  display: flex; flex-direction: column;
  transition: opacity var(--dur-normal) ease, transform var(--dur-normal) var(--ease-out-quart);
}
.sp-panel.hidden { display: none; }

.sp-header {
  background: var(--bg-surface);
  padding: 8px 12px;
  font-size: 10px; text-transform: uppercase; letter-spacing: 1px;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border-default);
  display: flex; justify-content: space-between; align-items: center;
  cursor: pointer; flex-shrink: 0;
}
.sp-header:hover { background: var(--bg-hover); }

.sp-body { padding: 10px 12px; flex: 1; overflow-y: auto; }

/* Action row */
.sp-action-row { display: flex; gap: 4px; margin-bottom: 8px; align-items: center; }

.sp-rec-btn {
  background: #442222; color: var(--danger); border: 1px solid #553333;
  border-radius: 4px; padding: 5px 10px; font-size: 10px; cursor: pointer;
  font-family: inherit; transition: all var(--dur-fast) ease; white-space: nowrap; flex-shrink: 0;
}
.sp-rec-btn:hover { background: #553333; border-color: #664444; }
.sp-rec-btn--recording {
  background: var(--danger); color: #1a0a0a; font-weight: 600; border-color: var(--danger);
  animation: sp-rec-glow 1.2s ease-in-out infinite;
}
@keyframes sp-rec-glow {
  0%, 100% { box-shadow: 0 0 0 0 rgba(246,102,102,0.4); }
  50% { box-shadow: 0 0 12px 2px rgba(246,102,102,0.3); }
}

.sp-import-btn {
  background: var(--bg-surface); border: 1px dashed var(--border-strong);
  border-radius: 4px; padding: 5px 8px; font-size: 10px; color: var(--text-dim);
  cursor: pointer; font-family: inherit; transition: all var(--dur-fast) ease; flex-shrink: 0;
}
.sp-import-btn:hover {
  border-color: var(--accent); color: var(--accent); background: var(--accent-bg); border-style: solid;
}

/* Length selector */
.sp-length-selector {
  display: flex; gap: 1px; background: var(--bg-base); border-radius: 3px; padding: 2px; flex: 1; min-width: 0;
}
.sp-len-btn {
  padding: 3px 0; font-size: 8px; color: var(--text-dim); border-radius: 2px; cursor: pointer;
  border: none; background: none; font-family: inherit; transition: all 0.15s;
  flex: 1; text-align: center; white-space: nowrap;
}
.sp-len-btn:hover { color: var(--text-muted); background: var(--bg-surface); }
.sp-len-btn--active { background: var(--accent-bg); color: var(--accent); }
.sp-len-custom {
  width: 28px; background: var(--bg-raised); border: 1px solid var(--border-default);
  color: var(--accent); font-size: 8px; font-family: inherit; text-align: center;
  border-radius: 2px; padding: 2px; display: none;
}
.sp-len-custom--visible { display: block; }
.sp-len-custom:focus { border-color: var(--accent); outline: none; }

.sp-duration-hint {
  font-size: 8px; color: var(--text-dim); text-align: center; margin-bottom: 6px;
  font-variant-numeric: tabular-nums;
}

/* Inline recorder */
.sp-recorder {
  background: var(--bg-base); border: 1px solid var(--border-default); border-radius: 5px;
  padding: 0 8px; margin-bottom: 0; overflow: hidden;
  max-height: 0; opacity: 0;
  transition: max-height 0.4s var(--ease-out-quart), opacity 0.3s ease,
              padding 0.4s var(--ease-out-quart), margin 0.4s var(--ease-out-quart);
}
.sp-recorder--open { max-height: 240px; opacity: 1; padding: 8px; margin-bottom: 10px; }
.sp-recorder--recording { border-color: #553333; }

.sp-device-select {
  width: 100%; background: var(--bg-raised); border: 1px solid var(--border-default);
  color: var(--text-secondary); padding: 4px 6px; font-size: 9px; border-radius: 3px;
  font-family: inherit; cursor: pointer; margin-bottom: 6px;
}
.sp-device-select:hover { border-color: var(--border-focus); }
.sp-device-select:focus { border-color: var(--accent); outline: none; }

/* Waveform area */
.sp-waveform { height: 56px; background: #0d0d0d; border-radius: 4px; position: relative; overflow: hidden; border: 1px solid var(--border-subtle); margin-bottom: 4px; }
.sp-waveform--recording { border-color: #553333; }
.sp-waveform--trim { border-color: #2a4a2a; }
.sp-waveform canvas { width: 100%; height: 100%; display: block; }

/* Bar grid */
.sp-bar-grid { position: absolute; top: 0; left: 0; right: 0; bottom: 0; pointer-events: none; display: flex; }
.sp-bar-cell { flex: 1; border-right: 1px solid rgba(255,255,255,0.04); position: relative; transition: background var(--dur-fast); }
.sp-bar-cell:last-child { border-right: none; }
.sp-bar-cell--current { background: rgba(246,102,102,0.06); }
.sp-bar-cell--filled { background: rgba(74,246,38,0.04); }
.sp-bar-label { position: absolute; top: 2px; left: 3px; font-size: 7px; color: rgba(255,255,255,0.15); }
.sp-bar-cell--current .sp-bar-label { color: rgba(246,102,102,0.5); }
.sp-bar-cell--filled .sp-bar-label { color: rgba(74,246,38,0.3); }
.sp-beat-div { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(255,255,255,0.03); }

/* Progress */
.sp-progress-row { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
.sp-progress-track { flex: 1; height: 4px; background: var(--bg-surface); border-radius: 2px; overflow: hidden; }
.sp-progress-fill { height: 100%; background: var(--accent); width: 0%; border-radius: 2px; transition: width 0.08s linear; }
.sp-progress-fill--ending { background: #fa0; }
.sp-progress-fill--danger { background: var(--danger); }
.sp-time-left { font-size: 9px; color: var(--text-dim); font-variant-numeric: tabular-nums; white-space: nowrap; }
.sp-bar-text { font-size: 8px; color: var(--text-dim); font-variant-numeric: tabular-nums; }

/* Trim handles */
.sp-trim-region { position: absolute; top: 0; bottom: 0; background: rgba(74,246,38,0.06); border-left: 2px solid rgba(74,246,38,0.35); border-right: 2px solid rgba(74,246,38,0.35); }
.sp-trim-handle { position: absolute; top: 0; bottom: 0; width: 6px; cursor: ew-resize; z-index: 2; }
.sp-trim-handle::after { content: ''; position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); width: 2px; height: 20px; background: var(--accent); border-radius: 1px; }
.sp-trim-handle:hover::after { width: 3px; background: #6fff4a; box-shadow: 0 0 8px rgba(74,246,38,0.5); }
.sp-trim-actions { display: flex; gap: 4px; margin-top: 6px; }
.sp-trim-btn { flex: 1; padding: 5px; font-size: 9px; background: var(--bg-surface); border: 1px solid var(--border-default); color: var(--text-secondary); border-radius: 3px; cursor: pointer; font-family: inherit; transition: all 0.15s; }
.sp-trim-btn:hover { background: var(--bg-hover); border-color: var(--border-strong); }
.sp-trim-btn--save { background: var(--accent-bg); color: var(--accent); border-color: var(--accent-hover); }
.sp-trim-btn--save:hover { background: var(--accent-hover); }
.sp-trim-btn--discard { color: var(--danger); border-color: var(--danger-border); }
.sp-trim-btn--discard:hover { background: #2a1a1a; }

/* Category tabs */
.sp-cat-tabs { display: flex; gap: 0; margin-bottom: 8px; border-bottom: 1px solid var(--border-subtle); }
.sp-cat-tab {
  padding: 4px 8px; font-size: 9px; color: var(--text-dim); border: none; border-bottom: 2px solid transparent;
  background: none; font-family: inherit; cursor: pointer; transition: all 0.15s; margin-bottom: -1px;
}
.sp-cat-tab:hover { color: var(--text-muted); }
.sp-cat-tab--active { color: var(--accent); border-bottom-color: var(--accent); }

/* Sample list */
.sp-sample-list { display: flex; flex-direction: column; gap: 1px; }
.sp-sample-row {
  display: flex; align-items: center; gap: 6px; padding: 5px 6px; border-radius: 4px;
  cursor: pointer; transition: all 0.15s; border: 1px solid transparent;
}
.sp-sample-row:hover { background: var(--bg-surface); }
.sp-sample-row--selected { background: var(--accent-bg); border-color: var(--accent-hover); }
.sp-sample-wf { width: 44px; height: 22px; background: var(--bg-base); border-radius: 3px; overflow: hidden; flex-shrink: 0; }
.sp-sample-wf canvas { width: 100%; height: 100%; display: block; }
.sp-sample-info { flex: 1; min-width: 0; }
.sp-sample-name { font-size: 10px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color 0.15s; }
.sp-sample-row:hover .sp-sample-name { color: var(--text-primary); }
.sp-sample-row--selected .sp-sample-name { color: var(--accent); }
.sp-sample-meta { font-size: 8px; color: var(--text-dim); }
.sp-sample-row--selected .sp-sample-meta { color: #3a7a3a; }
.sp-play-btn {
  width: 20px; height: 20px; background: none; border: 1px solid var(--border-strong);
  border-radius: 50%; color: var(--text-dim); font-size: 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  transition: all 0.15s; font-family: inherit;
}
.sp-play-btn:hover { border-color: var(--accent); color: var(--accent); transform: scale(1.1); }

/* Drop zone */
.sp-drop-zone {
  margin-top: 6px; padding: 8px; border: 1px dashed var(--border-default); border-radius: 4px;
  text-align: center; font-size: 9px; color: var(--text-dim); cursor: pointer; transition: all var(--dur-fast);
}
.sp-drop-zone:hover { border-color: var(--accent); color: var(--accent); background: rgba(74,246,38,0.03); }
.sp-drop-zone--active { border-color: var(--accent); background: rgba(74,246,38,0.08); color: var(--accent); border-style: solid; }

/* Context menu */
.sp-context-menu {
  position: fixed; background: var(--bg-raised); border: 1px solid var(--border-strong);
  border-radius: 4px; padding: 4px 0; min-width: 120px; z-index: 200;
  box-shadow: 0 4px 12px rgba(0,0,0,0.5);
}
.sp-context-item {
  padding: 6px 12px; font-size: 10px; color: var(--text-secondary); cursor: pointer;
  transition: background 0.1s;
}
.sp-context-item:hover { background: var(--bg-hover); }
.sp-context-item--danger { color: var(--danger); }
.sp-context-item--disabled { color: var(--text-dim); cursor: default; pointer-events: none; }

/* Slide-in animation for new samples */
@keyframes sp-slide-in {
  from { opacity: 0; transform: translateY(-8px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.sp-sample-row--new { animation: sp-slide-in 0.4s var(--ease-out-quart) both; }

/* Rec footer */
.sp-rec-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; font-size: 9px; }
.sp-rec-status--live { color: var(--danger); }
.sp-rec-status--synced { color: var(--accent); }
```

- [ ] **Step 2: Verify existing UI still renders correctly**

Run dev server, check that existing styles aren't broken by the new additions.

- [ ] **Step 3: Commit**

```bash
git add src/styles.css
git commit -m "feat: add .sp-* styles for sample library panel"
```

---

## Task 5: Build SamplePanel UI — Browser Section

**Files:**
- Create: `src/ui/sample-panel.js`

Build the panel incrementally. This task creates the panel shell, category tabs, sample list with waveform thumbnails, audition, and context menu. The recorder section comes in Task 6.

- [ ] **Step 1: Create the panel with browser functionality**

```js
// src/ui/sample-panel.js
import { escapeHtml } from '../core/utils.js';

export class SamplePanel {
  constructor(container, bus, sceneManager, synthCore, sampleLibrary) {
    this._container = container;
    this._bus = bus;
    this._scenes = sceneManager;
    this._synth = synthCore;
    this._lib = sampleLibrary;
    this._visible = false;
    this._activeCat = 'all';
    this._selectedSampleId = null;
    this._auditionSource = null;
    this._contextMenu = null;

    this._el = document.createElement('div');
    this._el.className = 'sp-panel hidden';
    this._container.appendChild(this._el);

    // Hidden file input for import
    this._fileInput = document.createElement('input');
    this._fileInput.type = 'file';
    this._fileInput.accept = 'audio/*';
    this._fileInput.multiple = true;
    this._fileInput.style.display = 'none';
    this._container.appendChild(this._fileInput);
    this._fileInput.addEventListener('change', () => this._handleFileImport(this._fileInput.files));

    bus.on('sample-panel:toggle', () => this.toggle());
    bus.on('sample:added', () => this._renderList());
    bus.on('sample:deleted', () => this._renderList());
    bus.on('sample:renamed', () => this._renderList());

    this._render();
  }

  get selectedSampleId() { return this._selectedSampleId; }

  toggle() { this._visible ? this.hide() : this.show(); }

  show() {
    this._visible = true;
    this._el.classList.remove('hidden');
    this._render();
  }

  hide() {
    this._visible = false;
    this._el.classList.add('hidden');
    this._stopAudition();
    this._dismissContextMenu();
  }

  _render() {
    const bpm = this._scenes.getActiveScene()?.bpm || 120;
    this._el.innerHTML = `
      <div class="sp-header">
        <span>Sample Library</span>
        <span style="cursor:pointer" data-action="sp-close">&times;</span>
      </div>
      <div class="sp-body">
        <div class="sp-action-row">
          <button class="sp-rec-btn" data-action="sp-rec">&#9679; Rec</button>
          <div class="sp-length-selector" data-action="sp-length">
            <button class="sp-len-btn sp-len-btn--active" data-bars="0">free</button>
            <button class="sp-len-btn" data-bars="1">1</button>
            <button class="sp-len-btn" data-bars="2">2</button>
            <button class="sp-len-btn" data-bars="4">4</button>
            <button class="sp-len-btn" data-bars="8">8</button>
            <button class="sp-len-btn" data-bars="custom">...</button>
          </div>
          <input class="sp-len-custom" type="number" min="1" max="64" value="16" data-action="sp-custom-bars">
          <button class="sp-import-btn" data-action="sp-import">+</button>
        </div>
        <div class="sp-duration-hint" id="sp-duration-hint"></div>
        <div class="sp-recorder" id="sp-recorder"></div>
        <div class="sp-cat-tabs" id="sp-cat-tabs">
          <button class="sp-cat-tab sp-cat-tab--active" data-cat="all">All</button>
          <button class="sp-cat-tab" data-cat="drums">Drums</button>
          <button class="sp-cat-tab" data-cat="recorded">Recorded</button>
          <button class="sp-cat-tab" data-cat="imported">Imported</button>
        </div>
        <div class="sp-sample-list" id="sp-sample-list"></div>
        <div class="sp-drop-zone" data-action="sp-drop">Drop audio or click to import</div>
      </div>
    `;
    this._updateDurationHint();
    this._renderList();
    this._bind();
  }

  _renderList() {
    const listEl = this._el.querySelector('#sp-sample-list');
    if (!listEl) return;
    const items = this._lib.list();
    const filtered = this._activeCat === 'all' ? items : items.filter(s => s.category === this._activeCat);

    listEl.innerHTML = filtered.map(s => `
      <div class="sp-sample-row ${s.id === this._selectedSampleId ? 'sp-sample-row--selected' : ''}" data-sample-id="${escapeHtml(s.id)}">
        <div class="sp-sample-wf"><canvas width="88" height="44" data-sample-id="${escapeHtml(s.id)}"></canvas></div>
        <div class="sp-sample-info">
          <div class="sp-sample-name">${escapeHtml(s.id)}</div>
          <div class="sp-sample-meta">${escapeHtml(s.category)} &middot; ${s.duration.toFixed(1)}s</div>
        </div>
        <button class="sp-play-btn" data-action="sp-audition" data-sample-id="${escapeHtml(s.id)}">&#9654;</button>
      </div>
    `).join('');

    // Draw waveform thumbnails
    listEl.querySelectorAll('.sp-sample-wf canvas').forEach(canvas => {
      const id = canvas.dataset.sampleId;
      const peaks = this._lib.getWaveformPeaks(id);
      if (peaks) this._drawMiniWaveform(canvas, peaks, id === this._selectedSampleId);
    });
  }

  _drawMiniWaveform(canvas, peaks, selected) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = selected ? '#4af626' : '#555';
    ctx.globalAlpha = selected ? 0.7 : 0.5;
    const barW = (w - (peaks.length - 1)) / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const barH = peaks[i] * (h - 8);
      ctx.fillRect(i * (barW + 1), (h - barH) / 2, barW, barH);
    }
  }

  _updateDurationHint() {
    const hint = this._el.querySelector('#sp-duration-hint');
    if (!hint) return;
    const bars = this._selectedBars || 0;
    const bpm = this._scenes.getActiveScene()?.bpm || 120;
    if (bars === 0) {
      hint.textContent = 'free length \u2014 manual stop';
    } else {
      const dur = (bars * 4 * 60 / bpm).toFixed(1);
      hint.textContent = `${bars} bar${bars > 1 ? 's' : ''} = ${dur}s @ ${bpm} bpm`;
    }
  }

  _bind() {
    this._selectedBars = 0;

    this._el.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) {
        // Click on sample row (not a button inside it)
        const row = e.target.closest('.sp-sample-row');
        if (row && !e.target.closest('.sp-play-btn')) {
          this._selectedSampleId = row.dataset.sampleId;
          this._bus.emit('sample:select', { sampleId: this._selectedSampleId });
          this._renderList();
        }
        return;
      }

      const action = el.dataset.action;
      if (action === 'sp-close') this.hide();
      if (action === 'sp-import') this._fileInput.click();
      if (action === 'sp-drop') this._fileInput.click();
      if (action === 'sp-audition') this._toggleAudition(el.dataset.sampleId);
    });

    // Length selector
    this._el.querySelector('.sp-length-selector')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.sp-len-btn');
      if (!btn) return;
      this._el.querySelectorAll('.sp-len-btn').forEach(b => b.classList.remove('sp-len-btn--active'));
      btn.classList.add('sp-len-btn--active');
      const v = btn.dataset.bars;
      const customInput = this._el.querySelector('.sp-len-custom');
      if (v === 'custom') {
        customInput.classList.add('sp-len-custom--visible');
        customInput.focus();
        this._selectedBars = parseInt(customInput.value) || 16;
      } else {
        customInput.classList.remove('sp-len-custom--visible');
        this._selectedBars = parseInt(v);
      }
      this._updateDurationHint();
    });

    // Custom bar input
    this._el.querySelector('[data-action="sp-custom-bars"]')?.addEventListener('input', (e) => {
      this._selectedBars = Math.max(1, Math.min(64, parseInt(e.target.value) || 1));
      this._updateDurationHint();
    });

    // Category tabs
    this._el.querySelector('#sp-cat-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('.sp-cat-tab');
      if (!tab) return;
      this._activeCat = tab.dataset.cat;
      this._el.querySelectorAll('.sp-cat-tab').forEach(t => t.classList.remove('sp-cat-tab--active'));
      tab.classList.add('sp-cat-tab--active');
      this._renderList();
    });

    // Right-click context menu
    this._el.querySelector('#sp-sample-list')?.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.sp-sample-row');
      if (!row) return;
      e.preventDefault();
      this._showContextMenu(e.clientX, e.clientY, row.dataset.sampleId);
    });

    // Drop zone
    const dropZone = this._el.querySelector('.sp-drop-zone');
    if (dropZone) {
      dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('sp-drop-zone--active'); });
      dropZone.addEventListener('dragleave', () => dropZone.classList.remove('sp-drop-zone--active'));
      dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('sp-drop-zone--active');
        if (e.dataTransfer.files.length) this._handleFileImport(e.dataTransfer.files);
      });
    }

    // Dismiss context menu on click outside
    document.addEventListener('click', () => this._dismissContextMenu());
  }

  // --- Audition ---
  _toggleAudition(sampleId) {
    if (this._auditionSource) {
      this._stopAudition();
      return;
    }
    const buffer = this._lib.get(sampleId);
    if (!buffer) return;
    const ctx = this._synth.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this._synth.masterGain);
    source.onended = () => { this._auditionSource = null; };
    source.start();
    this._auditionSource = source;
  }

  _stopAudition() {
    if (this._auditionSource) {
      try { this._auditionSource.stop(); } catch (_) {}
      this._auditionSource = null;
    }
  }

  // --- Import ---
  async _handleFileImport(files) {
    const ctx = this._synth.ctx;
    for (const file of files) {
      try {
        const { id, buffer } = await this._lib.loadFromFile(ctx, file, 'imported');
        // Warn on large files (> 30s) but still import
        if (buffer.duration > 30) {
          console.warn(`Large sample imported: ${id} (${buffer.duration.toFixed(1)}s)`);
          // Show advisory in duration hint area briefly
          const hint = this._el.querySelector('#sp-duration-hint');
          if (hint) {
            const orig = hint.textContent;
            hint.textContent = `Warning: ${id} is ${buffer.duration.toFixed(1)}s (large)`;
            hint.style.color = 'var(--danger)';
            setTimeout(() => { hint.textContent = orig; hint.style.color = ''; }, 3000);
          }
        }
        this._bus.emit('sample:added', { id, category: 'imported' });
      } catch (err) {
        console.warn('Import failed:', err.message);
      }
    }
  }

  // --- Context menu ---
  _showContextMenu(x, y, sampleId) {
    this._dismissContextMenu();
    const meta = this._lib.getMeta(sampleId);
    if (!meta) return;
    const isDrum = meta.category === 'drums';

    const menu = document.createElement('div');
    menu.className = 'sp-context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.innerHTML = `
      <div class="sp-context-item" data-ctx-action="rename" data-sample-id="${escapeHtml(sampleId)}">Rename</div>
      <div class="sp-context-item sp-context-item--danger ${isDrum ? 'sp-context-item--disabled' : ''}"
           data-ctx-action="delete" data-sample-id="${escapeHtml(sampleId)}">Delete</div>
    `;
    menu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-ctx-action]');
      if (!item) return;
      const action = item.dataset.ctxAction;
      const id = item.dataset.sampleId;
      if (action === 'delete' && !isDrum) {
        // Show inline confirmation instead of immediate delete
        item.textContent = 'Confirm delete?';
        item.style.fontWeight = '600';
        item.dataset.ctxAction = 'confirm-delete';
        return; // don't dismiss — wait for second click
      }
      if (action === 'confirm-delete') {
        if (this._lib.delete(id)) {
          this._bus.emit('sample:deleted', { id });
          this._renderList();
        }
      }
      if (action === 'rename') {
        this._startInlineRename(id);
      }
      this._dismissContextMenu();
    });
    document.body.appendChild(menu);
    this._contextMenu = menu;
  }

  _dismissContextMenu() {
    if (this._contextMenu) {
      this._contextMenu.remove();
      this._contextMenu = null;
    }
  }

  _startInlineRename(sampleId) {
    const nameEl = this._el.querySelector(`.sp-sample-row[data-sample-id="${sampleId}"] .sp-sample-name`);
    if (!nameEl) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = sampleId;
    input.style.cssText = 'font-size:10px;background:var(--bg-base);border:1px solid var(--accent);color:var(--accent);padding:1px 4px;border-radius:2px;width:100%;font-family:inherit;outline:none;';
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    const commit = () => {
      const newName = input.value.trim();
      if (newName && newName !== sampleId) {
        if (this._lib.rename(sampleId, newName)) {
          if (this._selectedSampleId === sampleId) this._selectedSampleId = newName;
          this._bus.emit('sample:renamed', { id: sampleId, newName });
        }
      }
      this._renderList();
    };
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { input.value = sampleId; input.blur(); }
    });
  }
}
```

- [ ] **Step 2: Verify panel renders**

Wire it up temporarily in main.js (we'll do the full wiring in Task 7) to test:
- Import `SamplePanel`
- Instantiate after `ensureAudio`
- Open browser, click "Samples" button, verify panel appears with drum samples listed

- [ ] **Step 3: Commit**

```bash
git add src/ui/sample-panel.js
git commit -m "feat: add SamplePanel browser section — list, audition, context menu, import"
```

---

## Task 6: Add Recorder Section to SamplePanel

**Files:**
- Modify: `src/ui/sample-panel.js` (add recorder + trim methods)

- [ ] **Step 1: Add recorder state and methods to SamplePanel**

Add these properties to the constructor:
```js
this._micRecorder = null; // lazy-init on first Rec press
this._recState = 'idle'; // idle | recording | trim
this._recordedBuffer = null;
this._trimStart = 0;
this._trimEnd = 1; // ratio 0-1
this._recStartTime = 0;
this._recAnimFrame = null;
```

Add recorder initialization in `_bind()` for the Rec button:
```js
if (action === 'sp-rec') this._handleRecToggle();
```

Add these methods to `SamplePanel`:

```js
async _handleRecToggle() {
  if (this._recState === 'idle') {
    await this._startRecording();
  } else if (this._recState === 'recording') {
    await this._stopRecording();
  }
}

async _startRecording() {
  const { MicRecorder } = await import('../audio/mic-recorder.js');
  if (!this._micRecorder) {
    this._micRecorder = new MicRecorder(this._synth.ctx);
  }

  // Resume AudioContext if suspended
  if (this._synth.ctx.state === 'suspended') await this._synth.ctx.resume();

  // Populate device list
  const recEl = this._el.querySelector('#sp-recorder');
  const devices = await this._micRecorder.enumerateDevices();

  // Handle no-devices edge case
  if (devices.length === 0) {
    recEl.innerHTML = `<div style="color:var(--text-dim);font-size:10px;padding:8px">No audio input devices found</div>`;
    recEl.classList.add('sp-recorder--open');
    return;
  }

  const deviceId = devices[0]?.deviceId || undefined;
  const bars = this._selectedBars || 0;
  const bpm = this._scenes.getActiveScene()?.bpm || 120;

  // Build recorder UI
  recEl.innerHTML = `
    <select class="sp-device-select" id="sp-device-select">
      ${devices.map(d => `<option value="${d.deviceId}">${escapeHtml(d.label || 'Microphone')}</option>`).join('')}
    </select>
    <div class="sp-waveform sp-waveform--recording" id="sp-waveform">
      <canvas id="sp-wf-canvas"></canvas>
      <div class="sp-bar-grid" id="sp-bar-grid"></div>
    </div>
    <div class="sp-progress-row">
      <div class="sp-bar-text" id="sp-bar-text"></div>
      <div class="sp-progress-track"><div class="sp-progress-fill" id="sp-progress-fill"></div></div>
      <div class="sp-time-left" id="sp-time-display"></div>
    </div>
    <div class="sp-rec-footer">
      <span class="sp-rec-status--${bars > 0 ? 'synced' : 'live'}" id="sp-rec-status">
        ${bars > 0 ? `synced @ ${bpm} bpm` : 'recording'}
      </span>
    </div>
  `;

  // Render bar grid
  if (bars > 0) this._renderBarGrid(bars);

  // Expand recorder
  recEl.classList.add('sp-recorder--open', 'sp-recorder--recording');

  // Update button
  const recBtn = this._el.querySelector('[data-action="sp-rec"]');
  recBtn.innerHTML = '&#9632; Stop';
  recBtn.classList.add('sp-rec-btn--recording');

  // Start mic recording
  const selectedDeviceId = this._el.querySelector('#sp-device-select')?.value || deviceId;
  this._recState = 'recording';
  this._recStartTime = performance.now();

  this._micRecorder.onWaveformData((data) => this._drawLiveWaveform(data));

  try {
    await this._micRecorder.start({ deviceId: selectedDeviceId, bars, bpm });
    // For bar-synced, handle auto-stop
    if (bars > 0) {
      const totalMs = bars * 4 * (60 / bpm) * 1000;
      this._autoStopTimeout = setTimeout(() => {
        if (this._recState === 'recording') this._stopRecording();
      }, totalMs + 200); // small buffer
    }
    this._startRecAnimation(bars, bpm);
  } catch (err) {
    recEl.innerHTML = `<div style="color:var(--danger);font-size:10px;padding:8px">Microphone access required</div>`;
    this._recState = 'idle';
    recBtn.innerHTML = '&#9679; Rec';
    recBtn.classList.remove('sp-rec-btn--recording');
  }
}

async _stopRecording() {
  if (this._recState !== 'recording') return;
  if (this._autoStopTimeout) { clearTimeout(this._autoStopTimeout); this._autoStopTimeout = null; }
  this._stopRecAnimation();

  try {
    this._recordedBuffer = await this._micRecorder.stop();
  } catch (err) {
    console.warn('Recording failed:', err);
    this._recState = 'idle';
    this._renderRecorderIdle();
    return;
  }

  // Check minimum duration — show brief message instead of silent discard
  if (this._recordedBuffer.duration < 0.05) {
    this._recordedBuffer = null;
    this._recState = 'idle';
    this._renderRecorderIdle();
    const hint = this._el.querySelector('#sp-duration-hint');
    if (hint) {
      const orig = hint.textContent;
      hint.textContent = 'Recording too short';
      hint.style.color = 'var(--danger)';
      setTimeout(() => { hint.textContent = orig; hint.style.color = ''; }, 2000);
    }
    return;
  }

  this._recState = 'trim';
  this._trimStart = 0;
  this._trimEnd = 1;
  this._renderTrimUI();
}

_renderRecorderIdle() {
  const recEl = this._el.querySelector('#sp-recorder');
  recEl.innerHTML = '';
  recEl.classList.remove('sp-recorder--open', 'sp-recorder--recording');
  const recBtn = this._el.querySelector('[data-action="sp-rec"]');
  recBtn.innerHTML = '&#9679; Rec';
  recBtn.classList.remove('sp-rec-btn--recording');
}

_renderTrimUI() {
  const recEl = this._el.querySelector('#sp-recorder');
  const recBtn = this._el.querySelector('[data-action="sp-rec"]');
  recBtn.innerHTML = '&#9679; Rec';
  recBtn.classList.remove('sp-rec-btn--recording');
  recEl.classList.remove('sp-recorder--recording');

  recEl.innerHTML = `
    <div class="sp-waveform sp-waveform--trim" id="sp-waveform">
      <canvas id="sp-wf-canvas"></canvas>
      <div class="sp-bar-grid" id="sp-bar-grid"></div>
      <div class="sp-trim-region" id="sp-trim-region"></div>
      <div class="sp-trim-handle" id="sp-trim-left" style="left:0%"></div>
      <div class="sp-trim-handle" id="sp-trim-right" style="right:0%"></div>
    </div>
    <div class="sp-rec-footer">
      <span style="font-size:9px;color:var(--accent)">drag handles to trim</span>
      <span style="font-size:9px;color:var(--text-dim)" id="sp-trim-time">${this._recordedBuffer.duration.toFixed(1)}s</span>
    </div>
    <div class="sp-trim-actions">
      <button class="sp-trim-btn sp-trim-btn--discard" data-action="sp-trim-discard">Discard</button>
      <button class="sp-trim-btn" data-action="sp-trim-play">&#9654; Play</button>
      <button class="sp-trim-btn sp-trim-btn--save" data-action="sp-trim-save">Save</button>
    </div>
  `;

  // Draw static waveform
  this._drawStaticWaveform();

  // Render bar grid if bar-synced
  const bars = this._selectedBars || 0;
  if (bars > 0) this._renderBarGrid(bars);

  // Bind trim handles (drag)
  this._bindTrimHandles();

  // Bind trim action buttons
  recEl.addEventListener('click', (e) => {
    const act = e.target.closest('[data-action]');
    if (!act) return;
    if (act.dataset.action === 'sp-trim-discard') {
      this._recordedBuffer = null;
      this._recState = 'idle';
      this._renderRecorderIdle();
    }
    if (act.dataset.action === 'sp-trim-play') this._auditionTrim();
    if (act.dataset.action === 'sp-trim-save') this._saveTrimmed();
  });
}

_bindTrimHandles() {
  const wfEl = this._el.querySelector('#sp-waveform');
  const leftHandle = this._el.querySelector('#sp-trim-left');
  const rightHandle = this._el.querySelector('#sp-trim-right');
  const region = this._el.querySelector('#sp-trim-region');
  if (!wfEl || !leftHandle || !rightHandle) return;

  const bpm = this._scenes.getActiveScene()?.bpm || 120;
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const totalDur = this._recordedBuffer.duration;
  const bars = this._selectedBars || 0;

  const snap = (ratio, e) => {
    if (bars <= 0 || e?.shiftKey) return ratio; // no snap in free mode or with shift
    const seconds = ratio * totalDur;
    const snapUnit = e?.metaKey || e?.ctrlKey ? barDur : beatDur;
    const snapped = Math.round(seconds / snapUnit) * snapUnit;
    return Math.max(0, Math.min(1, snapped / totalDur));
  };

  const updateRegion = () => {
    region.style.left = `${this._trimStart * 100}%`;
    region.style.right = `${(1 - this._trimEnd) * 100}%`;
    leftHandle.style.left = `${this._trimStart * 100}%`;
    rightHandle.style.right = `${(1 - this._trimEnd) * 100}%`;
    const trimDur = (this._trimEnd - this._trimStart) * totalDur;
    const timeEl = this._el.querySelector('#sp-trim-time');
    if (timeEl) timeEl.textContent = `${trimDur.toFixed(1)}s`;
  };

  const makeDraggable = (handle, getSetter) => {
    let dragging = false;
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      dragging = true;
      const onMove = (me) => {
        if (!dragging) return;
        const rect = wfEl.getBoundingClientRect();
        let ratio = (me.clientX - rect.left) / rect.width;
        ratio = Math.max(0, Math.min(1, ratio));
        ratio = snap(ratio, me);
        getSetter(ratio);
        updateRegion();
      };
      const onUp = () => { dragging = false; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  };

  makeDraggable(leftHandle, (r) => { this._trimStart = Math.min(r, this._trimEnd - 0.01); });
  makeDraggable(rightHandle, (r) => { this._trimEnd = Math.max(r, this._trimStart + 0.01); });
  updateRegion();
}

_auditionTrim() {
  this._stopAudition();
  const buf = this._recordedBuffer;
  if (!buf) return;
  const ctx = this._synth.ctx;
  const source = ctx.createBufferSource();
  source.buffer = buf;
  source.connect(this._synth.masterGain);
  const start = this._trimStart * buf.duration;
  const dur = (this._trimEnd - this._trimStart) * buf.duration;
  source.start(0, start, dur);
  source.onended = () => { this._auditionSource = null; };
  this._auditionSource = source;
}

_saveTrimmed() {
  const buf = this._recordedBuffer;
  if (!buf) return;
  const sr = buf.sampleRate;
  const startSample = Math.round(this._trimStart * buf.duration * sr);
  const endSample = Math.round(this._trimEnd * buf.duration * sr);
  const length = endSample - startSample;
  if (length <= 0) return;

  const cropped = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length, sampleRate: sr });
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const src = buf.getChannelData(ch);
    cropped.copyToChannel(src.subarray(startSample, endSample), ch);
  }

  const id = this._lib.addWithUniqueId('rec', cropped, 'recorded');
  this._bus.emit('sample:added', { id, category: 'recorded' });

  this._recordedBuffer = null;
  this._recState = 'idle';
  this._renderRecorderIdle();
}

// --- Animation helpers ---
_renderBarGrid(bars) {
  const grid = this._el.querySelector('#sp-bar-grid');
  if (!grid || bars <= 0) return;
  grid.innerHTML = Array.from({ length: bars }, (_, i) => {
    const beats = Array.from({ length: 3 }, (_, b) =>
      `<div class="sp-beat-div" style="left:${((b + 1) / 4) * 100}%"></div>`
    ).join('');
    return `<div class="sp-bar-cell" data-bar="${i}"><span class="sp-bar-label">${i + 1}</span>${beats}</div>`;
  }).join('');
}

_startRecAnimation(bars, bpm) {
  const canvas = this._el.querySelector('#sp-wf-canvas');
  const progressFill = this._el.querySelector('#sp-progress-fill');
  const timeDisplay = this._el.querySelector('#sp-time-display');
  const barText = this._el.querySelector('#sp-bar-text');
  if (!canvas) return;

  const totalDur = bars > 0 ? bars * 4 * (60 / bpm) : Infinity;
  const barDur = 4 * (60 / bpm);
  let waveData = [];

  const tick = () => {
    if (this._recState !== 'recording') return;
    const elapsed = (performance.now() - this._recStartTime) / 1000;
    const ctx2d = canvas.getContext('2d');
    const w = canvas.width = canvas.offsetWidth * 2;
    const h = canvas.height = canvas.offsetHeight * 2;
    ctx2d.clearRect(0, 0, w, h);

    // Use real analyser data if available, fallback to synthetic
    let v;
    if (this._liveWaveformData && this._liveWaveformData.length > 0) {
      // Compute RMS from Uint8Array time-domain data (centered at 128)
      let sum = 0;
      for (let i = 0; i < this._liveWaveformData.length; i++) {
        const sample = (this._liveWaveformData[i] - 128) / 128;
        sum += sample * sample;
      }
      v = Math.sqrt(sum / this._liveWaveformData.length) * 3; // amplify for visibility
      v = Math.min(1, Math.max(0.05, v));
    } else {
      v = Math.sin(elapsed * 8) * 0.3 + Math.random() * 0.4 + 0.15;
    }
    waveData.push(v);
    if (waveData.length > 200) waveData.shift();

    const barW = Math.max(2, w / 140);
    const gap = 1;
    const maxBars2 = Math.floor(w / (barW + gap));
    const visible = waveData.slice(-maxBars2);
    visible.forEach((val, i) => {
      const barH = val * (h - 10);
      const x = i * (barW + gap);
      const y = (h - barH) / 2;
      ctx2d.fillStyle = val > 0.7 ? `rgba(246,102,102,${0.5 + val * 0.3})` : `rgba(246,140,102,${0.4 + val * 0.3})`;
      ctx2d.fillRect(x, y, barW, barH);
    });

    // Timer
    const mins = Math.floor(elapsed / 60);
    const secs = Math.floor(elapsed % 60);
    const ms = Math.floor((elapsed * 10) % 10);
    const elapsedStr = `${mins}:${String(secs).padStart(2, '0')}.${ms}`;

    if (bars > 0 && totalDur !== Infinity) {
      const progress = Math.min(elapsed / totalDur, 1);
      const remaining = Math.max(0, totalDur - elapsed);
      const rMins = Math.floor(remaining / 60);
      const rSecs = Math.floor(remaining % 60);
      const rMs = Math.floor((remaining * 10) % 10);

      if (progressFill) {
        progressFill.style.width = `${progress * 100}%`;
        progressFill.className = 'sp-progress-fill' +
          (progress > 0.9 ? ' sp-progress-fill--danger' : progress > 0.75 ? ' sp-progress-fill--ending' : '');
      }
      if (timeDisplay) timeDisplay.innerHTML = `${elapsedStr} / ${rMins}:${String(rSecs).padStart(2, '0')}.${rMs}`;

      const currentBar = Math.min(Math.floor(elapsed / barDur), bars - 1);
      if (barText) barText.innerHTML = `bar ${currentBar + 1}/${bars}`;

      this._el.querySelectorAll('.sp-bar-cell').forEach((cell, i) => {
        cell.classList.toggle('sp-bar-cell--current', i === currentBar);
        cell.classList.toggle('sp-bar-cell--filled', i < currentBar);
      });
    } else {
      if (timeDisplay) timeDisplay.textContent = elapsedStr;
      if (barText) barText.textContent = 'free';
    }

    this._recAnimFrame = requestAnimationFrame(tick);
  };
  tick();
}

_stopRecAnimation() {
  if (this._recAnimFrame) { cancelAnimationFrame(this._recAnimFrame); this._recAnimFrame = null; }
}

_drawStaticWaveform() {
  const canvas = this._el.querySelector('#sp-wf-canvas');
  if (!canvas || !this._recordedBuffer) return;
  const ctx2d = canvas.getContext('2d');
  const w = canvas.width = canvas.offsetWidth * 2;
  const h = canvas.height = canvas.offsetHeight * 2;
  ctx2d.clearRect(0, 0, w, h);

  const data = this._recordedBuffer.getChannelData(0);
  const barW = 3, gap = 1;
  const numBars = Math.floor(w / (barW + gap));
  const bucketSize = Math.floor(data.length / numBars);

  for (let i = 0; i < numBars; i++) {
    let max = 0;
    for (let j = 0; j < bucketSize; j++) max = Math.max(max, Math.abs(data[i * bucketSize + j]));
    const barH = max * (h - 10);
    const x = i * (barW + gap);
    const y = (h - barH) / 2;
    ctx2d.fillStyle = `rgba(74,246,38,${0.35 + max * 0.35})`;
    ctx2d.fillRect(x, y, barW, barH);
  }
}

_drawLiveWaveform(data) {
  // Called by MicRecorder's onWaveformData callback with Uint8Array of time-domain data
  // This feeds real analyser data into the recording animation canvas
  // The _startRecAnimation tick loop handles the actual drawing;
  // we just store the latest data for it to use
  this._liveWaveformData = data;
}
```

- [ ] **Step 2: Test recorder manually**

Open browser, click Samples, select "4" bars, click Rec. Verify:
- Device dropdown appears
- Waveform animates
- Bar grid shows 4 numbered cells
- Progress bar fills
- Auto-stops after 4 bars
- Trim handles appear
- Drag handles with snap
- Save adds sample to list

- [ ] **Step 3: Commit**

```bash
git add src/ui/sample-panel.js
git commit -m "feat: add recorder section with bar-synced recording, trim, and snap"
```

---

## Task 7: Wire Everything in main.js

**Files:**
- Modify: `src/main.js`

- [ ] **Step 1: Add imports and instantiation**

At the top of `src/main.js`, add import:
```js
import { SamplePanel } from './ui/sample-panel.js';
```

After the `sidebar` instantiation (around line 46), add:
```js
const samplePanel = new SamplePanel(
  document.getElementById('sample-panel'), bus, sceneManager, synthCore, sampleLibrary
);
```

- [ ] **Step 2: Wire sample:select handler**

After the existing `voice:param-changed` handler, add:
```js
bus.on('sample:select', ({ sampleId }) => {
  // Find the currently expanded layer in the sidebar
  const expandedLayerId = sidebar._expandedLayerId;
  if (!expandedLayerId) return;
  const layer = sceneManager.getLayer(expandedLayerId);
  if (!layer || layer.voice?.mode !== 'sample') return;

  layer.voice.preset.sampleId = sampleId;
  const voice = synthCore.getVoice(expandedLayerId);
  if (voice?.setBuffer) {
    const buffer = sampleLibrary.get(sampleId);
    if (buffer) voice.setBuffer(buffer);
  }
  bus.emit('layer:updated', { layer });
});
```

- [ ] **Step 3: Wire sample:added and sample:deleted**

```js
bus.on('sample:added', () => {
  sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
});

bus.on('sample:deleted', ({ id }) => {
  sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
  // Check if any layer uses this sample — fallback to first available
  const scene = sceneManager.getActiveScene();
  if (!scene) return;
  const fallbackId = sampleLibrary.list()[0]?.id;
  for (const layer of scene.layers) {
    if (layer.voice?.mode === 'sample' && layer.voice.preset.sampleId === id) {
      layer.voice.preset.sampleId = fallbackId || null;
      const voice = synthCore.getVoice(layer.id);
      if (voice?.setBuffer && fallbackId) voice.setBuffer(sampleLibrary.get(fallbackId));
      bus.emit('layer:updated', { layer });
    }
  }
});

bus.on('sample:renamed', ({ id, newName }) => {
  sidebar.setSampleList(sampleLibrary.list().map(s => s.id));
  // Update any layer referencing the old name
  const scene = sceneManager.getActiveScene();
  if (!scene) return;
  for (const layer of scene.layers) {
    if (layer.voice?.mode === 'sample' && layer.voice.preset.sampleId === id) {
      layer.voice.preset.sampleId = newName;
    }
  }
});
```

- [ ] **Step 4: Run full app test**

Run dev server. Test complete flow:
1. Click "Samples" — panel opens with drum samples
2. Click a sample row — audition plays
3. Switch to a sample layer — selecting in panel updates the layer
4. Click "+" — import a wav/mp3 file
5. Right-click → Rename, Delete
6. Record a sample with 4-bar sync
7. Trim and save
8. Verify new sample appears in list and in sidebar dropdown

- [ ] **Step 5: Run test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/main.js
git commit -m "feat: wire sample panel events — select, add, delete, rename handlers"
```

---

## Task 8: Final Integration Test and Cleanup

- [ ] **Step 1: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 2: Manual smoke test**

Test all flows end to end:
- Panel toggle from transport
- Sample audition (play button)
- Sample selection → layer voice update
- File import (single + multi file)
- Drag-drop import
- Mic recording (free mode)
- Mic recording (bar-synced: 1, 2, 4, 8 bars)
- Auto-stop at bar limit
- Trim with snap (beat + bar via Cmd)
- Trim with Shift (free drag)
- Save trimmed sample
- Discard recording
- Right-click → Delete (verify drums can't be deleted)
- Right-click → Rename
- Verify sidebar dropdown updates after add/delete/rename

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: integration fixes for sample library panel"
```
