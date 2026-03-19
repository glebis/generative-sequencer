# Sample Library Panel — Design Spec

## Overview

A new collapsible panel providing mic recording, file import, and a browsable sample library with waveform thumbnails, audition, and category filtering. Recording supports both free-length and BPM-synced bar-count modes with visual progress. Trimming includes beat/bar snapping for precise edits.

## UI Structure

### DOM Mount Point

Add `<div id="sample-panel"></div>` to `index.html` after `#layer-sidebar`. The `SamplePanel` class creates its own DOM inside this container (same pattern as `MasterFX` which appends to `document.body`, but we use an explicit mount point for layout control).

### Panel Layout

Collapsible panel (same pattern as `MasterFX`), title "Sample Library". A toggle button in the transport bar opens/closes the panel (add a "Samples" button next to the existing "FX" button that toggles Master FX).

**Top row** (always visible when panel open):
- **Rec button** — toggles inline recorder open/closed, starts/stops recording
- **Length selector** — `free | 1 | 2 | 4 | 8 | ...` buttons. "free" = manual stop. Numbers = bar count. "..." reveals an inline numeric input (replaces the button temporarily; Enter/blur confirms, Escape cancels). Range: 1–64
- **Import button** (+) — opens file picker for audio files

**Duration hint** — single line below top row showing calculated duration at current BPM (e.g. "4 bars = 8.0s @ 120 bpm"). BPM is read from `sceneManager.getActiveScene().bpm`. Shows "free length — manual stop" when free is selected.

**Inline recorder** — expands/collapses with CSS transition (max-height + opacity, same easing as existing sidebar animations) when Rec is clicked:
- Device selector dropdown (populated via `navigator.mediaDevices.enumerateDevices()`, filtered to `kind === 'audioinput'`)
- Waveform display area with bar grid overlay
- Progress row: bar counter, progress bar, elapsed/remaining time
- Trim controls (post-recording)

**Category tabs**: All | Drums | Recorded | Imported

**Sample list**: scrollable rows, each containing:
- Mini waveform canvas (44x22px, drawn from cached waveform peaks)
- Sample name + category/duration metadata
- Audition (play) button

**Right-click context menu** on sample rows:
- Delete (with confirmation via inline prompt, not browser confirm())
- Rename (inline text edit on the name span)
- Built-in drum samples: Delete is grayed out

**Drop zone** at bottom: "Drop audio or click to import"

### CSS Class Conventions

All new classes prefixed with `sp-` to avoid collision with existing styles:
- `.sp-panel`, `.sp-header`, `.sp-body` — panel structure
- `.sp-rec-btn`, `.sp-rec-btn--recording` — record button states
- `.sp-length-selector`, `.sp-len-btn`, `.sp-len-btn--active`
- `.sp-recorder`, `.sp-recorder--open` — inline recorder expand/collapse
- `.sp-waveform`, `.sp-bar-grid`, `.sp-bar-cell`, `.sp-bar-cell--current`, `.sp-bar-cell--filled`
- `.sp-progress-track`, `.sp-progress-fill`, `.sp-progress-fill--ending`, `.sp-progress-fill--danger`
- `.sp-sample-row`, `.sp-sample-row--selected`, `.sp-sample-wf`
- `.sp-context-menu` — right-click menu
- `.sp-trim-handle`, `.sp-trim-region`
- `.sp-drop-zone`, `.sp-drop-zone--active`

Animations: recorder expand/collapse uses `transition: max-height 0.4s var(--ease-out-quart), opacity 0.3s ease`. Rec button glow uses `@keyframes sp-rec-glow`. Sample slide-in uses `@keyframes sp-slide-in`. These reuse the existing CSS custom property tokens (`--ease-out-quart`, `--dur-normal`, `--accent`, `--danger`, etc.) from `styles.css`.

## Recording Flow

### BPM Access

The recorder needs the current BPM for bar-synced timing and snap calculations. BPM is read from the active scene: `sceneManager.getActiveScene().bpm`. The `SamplePanel` constructor receives `sceneManager` as a dependency (same pattern as `LayerSidebar`). If BPM changes mid-recording (scene switch), the recording continues at the original BPM — BPM is captured once at recording start.

### Pre-recording
1. User selects length from the always-visible selector before recording
2. Device dropdown allows choosing audio input (default: system default mic)

### Starting
1. Click Rec — inline recorder expands with slide animation
2. `MicRecorder.start({ deviceId, bars, bpm })` is called
3. Inside `MicRecorder.start()`:
   - Request mic permission via `navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } })`
   - Create `MediaRecorder` from the mic stream. Codec selection: try `audio/webm;codecs=opus` first via `MediaRecorder.isTypeSupported()`, fallback to `audio/mp4` (Safari), then default
   - Connect mic stream to an `AnalyserNode` (created from the shared AudioContext via `synthCore.ctx`) for live waveform visualization. This analyser is NOT connected to destination (no monitoring/feedback)
   - If bar-synced: calculate total duration from `bars * 4 * (60 / bpm)` (4 beats per bar)
   - Start collecting MediaRecorder data chunks

### During Recording

**Free mode:**
- Live waveform animates from AnalyserNode frequency/time data (red/orange bars)
- Elapsed timer counts up
- No progress bar, no bar grid
- Manual stop only

**Bar-synced mode:**
- Live waveform animates with numbered bar grid overlay
- Each bar cell shows its number (1, 2, 3...) with beat subdivision lines at 25%/50%/75%
- Current bar cell highlights (subtle red tint), completed bars dim green
- Progress bar fills left to right with color transitions:
  - 0–75%: green (`--accent` / #4af626)
  - 75–90%: orange (#fa0)
  - 90–100%: red (`--danger` / #f66)
- Time display: `elapsed / remaining` with remaining text colored to match progress stage
- Bar counter: `bar N/total` — last bar number flashes as countdown warning
- **Auto-stops** via `setTimeout` set to the total duration at recording start

### Stopping
- Click Stop (free mode) or auto-stop (bar-synced) or timeout fires
- `MicRecorder.stop()` returns a `Promise<AudioBuffer>`:
  - Stops MediaRecorder, waits for final `dataavailable` event
  - Assembles Blob from chunks
  - Converts to ArrayBuffer
  - Decodes via `synthCore.ctx.decodeAudioData(arrayBuffer)`
  - Disconnects and closes mic stream (`stream.getTracks().forEach(t => t.stop())`)
- Transitions to trim state

## Trim / Crop

### Trim UI
- Waveform rendered as static green bars from the recorded AudioBuffer (downsampled to canvas width)
- Two draggable handles (left = start, right = end) with green visual indicators
- Shaded region between handles = kept audio
- Dimmed regions outside handles = trimmed away
- Bar grid remains visible for bar-synced recordings as reference

### Beat/Bar Snapping
- **Snap enabled by default** for bar-synced recordings (disabled for free recordings since there's no grid)
- Trim handles snap to nearest beat boundary when dragged
- Snap granularity:
  - **Beat** — snaps to beat boundaries (default). `snapPoint = round(position / beatDuration) * beatDuration`
  - **Bar** — snaps to bar boundaries. `snapPoint = round(position / barDuration) * barDuration`
  - **Off** — free positioning
- Hold **Shift** while dragging to temporarily disable snap (free drag override)
- Hold **Cmd/Ctrl** while dragging to snap to bars instead of beats
- `beatDuration = 60 / bpm`, `barDuration = beatDuration * 4`
- Snap values are stored as seconds (float), converted to sample offsets for crop: `sampleOffset = Math.round(seconds * buffer.sampleRate)`
- Visual feedback: handle "magnetizes" to snap point (jumps to nearest grid line)

### Trim Actions
- **Discard** — cancels, returns to idle, recorder collapses. Recording buffer released.
- **Play** — auditions the trimmed region through master output. Creates a temporary `BufferSourceNode` connected to `synthCore.masterGain`, plays from `trimStart` to `trimEnd` using `start(0, trimStart, trimEnd - trimStart)`. Clicking again stops playback (`source.stop()`).
- **Save to Library** — crops the AudioBuffer, saves to library, collapses recorder.

### Crop Implementation
```
const cropped = new AudioBuffer({
  numberOfChannels: source.numberOfChannels,
  length: endSample - startSample,
  sampleRate: source.sampleRate,
});
for (let ch = 0; ch < source.numberOfChannels; ch++) {
  const src = source.getChannelData(ch);
  cropped.copyToChannel(src.subarray(startSample, endSample), ch);
}
```
Where `startSample = Math.round(trimStart * sampleRate)` and `endSample = Math.round(trimEnd * sampleRate)`.

## Sample Import

- Triggered by Import button click (opens `<input type="file" accept="audio/*" multiple>`) or drag-drop onto drop zone
- Accepts: wav, mp3, ogg, webm, flac, aac (validated by file extension + decodeAudioData success)
- Each file decoded via `synthCore.ctx.decodeAudioData()`
- Stored in SampleLibrary with category `"imported"`
- Filename (without extension) used as sample name. Collision handling: append `-2`, `-3`, etc. (`sampleLibrary.addWithUniqueId(baseName, buffer, 'imported')`)
- Multiple files processed sequentially (Promise chain)
- No trim step — goes straight into library
- Each successful import emits `sample:added` event

## Sample Browser

### Display
- Category tabs filter the list; "All" shows everything
- Each row: mini waveform canvas (from cached peaks), name, category + duration, play button
- Selected row highlighted with green accent (`--accent-bg`)
- Hover effects on rows and play buttons (background shift, scale on play button)

### Interactions
- **Click row** = select sample. Emits `sample:select` event on bus. If the currently expanded layer in the sidebar is in sample voice mode, `main.js` handles this by updating `layer.voice.preset.sampleId` and calling `voice.setBuffer(sampleLibrary.get(id))`. If no sample layer is active, the selection is stored on `samplePanel.selectedSampleId` — when a layer switches to sample mode, `main.js` reads this as the initial sample.
- **Click play button** = audition through master output. Creates `BufferSourceNode` → `synthCore.masterGain`. One-shot playback; clicking again stops. Only one audition at a time (previous is stopped).
- **Right-click row** = context menu (custom div, positioned at mouse, dismissed on click-outside):
  - **Delete**: inline confirmation ("Delete {name}? [Yes] [No]"). Removes from SampleLibrary, emits `sample:deleted`, updates UI. Built-in drum samples: option is grayed out and non-clickable.
  - **Rename**: row name becomes an `<input type="text">`, Enter/blur confirms, emits `sample:renamed`.
- **Drag-drop files** onto drop zone: triggers import flow (same as Import button)

### Waveform Thumbnails
- Generated from AudioBuffer data when sample is added to library
- `sampleLibrary.getWaveformPeaks(id, numBuckets)` returns cached Float32Array of peak amplitudes
- Default `numBuckets = 12` (scales well at 44px width with ~3px bars + 1px gaps)
- Drawn on canvas: green fill if selected, gray (#555) otherwise, 50-70% opacity

## Data Model Changes: SampleLibrary

Current `SampleLibrary` stores only `Map<string, AudioBuffer>`. Replace internal storage with:

```js
// Each entry:
this._entries = new Map();  // id → { buffer, category, duration, peaks }
// Where:
// - buffer: AudioBuffer
// - category: 'drums' | 'recorded' | 'imported' (string, extensible)
// - duration: number (seconds, computed from buffer.duration)
// - peaks: Float32Array (cached waveform peaks for thumbnails)
```

### New/Modified Methods

```js
// Modified — stores with metadata
set(id, buffer, category = 'drums') {
  const peaks = this._computePeaks(buffer, 12);
  this._entries.set(id, { buffer, category, duration: buffer.duration, peaks });
}

// New — add with collision-safe ID
addWithUniqueId(baseName, buffer, category) {
  let id = baseName;
  let n = 2;
  while (this._entries.has(id)) { id = `${baseName}-${n++}`; }
  this.set(id, buffer, category);
  return id;
}

// Modified — returns buffer only (backward compatible)
get(id) { return this._entries.get(id)?.buffer || null; }

// New
getMeta(id) { return this._entries.get(id) || null; }

// Modified — returns array of { id, category, duration }
list() { return [...this._entries.entries()].map(([id, e]) => ({ id, category: e.category, duration: e.duration })); }

// Existing list() callers in main.js/sidebar use .list() to get IDs for dropdown —
// must update sidebar.setSampleList() call to map: sampleLibrary.list().map(s => s.id)

// New
delete(id) {
  const entry = this._entries.get(id);
  if (!entry || entry.category === 'drums') return false;  // protect built-ins
  this._entries.delete(id);
  return true;
}

// New
rename(id, newName) {
  const entry = this._entries.get(id);
  if (!entry) return false;
  this._entries.delete(id);
  this._entries.set(newName, entry);
  return true;
}

// New
getWaveformPeaks(id) { return this._entries.get(id)?.peaks || null; }

// Internal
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
```

### Backward Compatibility

`generateBuiltIns(ctx)` must be updated to use `this.set(id, buffer, 'drums')` instead of `this._buffers.set(id, buffer)`. The `loadFromUrl` and `loadFromFile` methods must also use the new `set()` method. `loadFromFile` should accept an optional category parameter defaulting to `'imported'`.

The call in `main.js:160` — `sidebar.setSampleList(sampleLibrary.list())` — must be updated since `list()` now returns objects: `sidebar.setSampleList(sampleLibrary.list().map(s => s.id))`.

### Persistence (MVP: None)

For MVP, samples are in-memory only and lost on page refresh. Built-in drums are regenerated. Recorded/imported samples are session-only. A future iteration can add IndexedDB persistence — the data model supports it since all state is in `_entries`.

## Integration

### New Files
- `src/ui/sample-panel.js` — panel component (recorder UI, browser, context menu, drop zone). Constructor: `new SamplePanel(container, bus, sceneManager, synthCore, sampleLibrary)`
- `src/audio/mic-recorder.js` — mic access, MediaRecorder wrapper, bar-synced auto-stop. API:
  - `constructor(audioContext)` — stores ctx reference for AnalyserNode + decodeAudioData
  - `async enumerateDevices()` — returns list of audio input devices
  - `async start({ deviceId, bars, bpm })` — begins recording, returns nothing. Emits waveform data via callback
  - `async stop()` — stops recording, returns `Promise<AudioBuffer>`
  - `onWaveformData(callback)` — registers callback receiving Float32Array of time-domain data each animation frame
  - `isRecording` — boolean getter

### Modified Files
- `index.html`: add `<div id="sample-panel"></div>` after `#layer-sidebar`
- `src/audio/sample-library.js`: rewrite internal storage to entries map (see Data Model section). All existing callers updated for new `list()` return format.
- `src/main.js`:
  - Import `SamplePanel` from `./ui/sample-panel.js`
  - Instantiate: `const samplePanel = new SamplePanel(document.getElementById('sample-panel'), bus, sceneManager, synthCore, sampleLibrary)`
  - Wire `sample:select` handler: find active layer, if sample mode, update `layer.voice.preset.sampleId` + call `voice.setBuffer()`
  - Wire `sample:added` / `sample:deleted`: update sidebar sample list via `sidebar.setSampleList(sampleLibrary.list().map(s => s.id))`
  - Update existing `sidebar.setSampleList(sampleLibrary.list())` call after `generateBuiltIns` to `sidebar.setSampleList(sampleLibrary.list().map(s => s.id))`
- `src/ui/transport.js`: add "Samples" toggle button next to "FX" button. Emits `sample-panel:toggle` on bus.
- `src/styles.css`: add all `.sp-*` classes. Use existing CSS custom properties for colors, easing, and timing.

### Bus Events
| Event | Payload | Emitted by | Handled by |
|-------|---------|-----------|------------|
| `sample:select` | `{ sampleId }` | SamplePanel | main.js → updates active layer voice |
| `sample:added` | `{ id, category }` | SamplePanel | main.js → refreshes sidebar sample list |
| `sample:deleted` | `{ id }` | SamplePanel | main.js → refreshes sidebar sample list, checks if any layer used this sample |
| `sample:renamed` | `{ id, newName }` | SamplePanel | main.js → refreshes sidebar, updates any layer referencing old ID |
| `sample:audition` | `{ id }` | SamplePanel (internal) | SamplePanel (internal, plays through synthCore.masterGain) |
| `sample-panel:toggle` | `{}` | Transport | SamplePanel → show/hide |

### Architecture
```
mic-recorder.js               sample-library.js
  (capture + bar-sync +          (Map<id, {buffer, category,
   MediaRecorder + stream)        duration, peaks}> + CRUD)
        ↓                              ↑
    sample-panel.js ────────────────────┘
   (UI: recorder + browser +     reads sceneManager.getActiveScene().bpm
    trim + context menu +        plays via synthCore.masterGain
    drop zone)                   emits sample:* events on bus
        ↓
    event bus
        ↓
    main.js
   (wires sample:select → active layer voice.setBuffer()
    wires sample:added/deleted → sidebar.setSampleList()
    wires sample:renamed → update layer references)
```

## Clarifications

- **Audition routing**: audition playback connects a temporary `BufferSourceNode` to `synthCore.masterGain` (before compressor/limiter chain), so it is affected by master volume and effects. This is intentional — you hear the sample as it will sound in the mix.
- **Sample select with no active sample layer**: if no layer is selected or the active layer is in synth mode, clicking a sample row stores the selection on `samplePanel.selectedSampleId`. When a layer switches to sample mode (via `voice:param-changed`), `main.js` can read this as the default sample.
- **Concurrent recording**: mic recording and master output recording (existing Rec in transport) are independent streams and can run simultaneously without conflict. Mic stream is NOT routed to speakers.
- **Category model**: categories stored as plain strings (not enum) to allow future extension. MVP categories are `drums`, `recorded`, `imported`.
- **Large file warning**: advisory only — user can proceed past the warning.
- **Trim discard/save finality**: Save crops the buffer and adds to library (no undo). Discard collapses recorder immediately, recording buffer released. No re-trim after save.
- **Sidebar sample dropdown**: the existing dropdown in `LayerSidebar` continues to work. It shows the same sample IDs from `sampleLibrary.list()`. The new `SamplePanel` provides a richer browsing experience but both select samples through the same mechanism.
- **Sample deletion safety**: when a sample is deleted, `main.js` checks all layers. Any layer using the deleted sample gets its `sampleId` reset to the first available sample (or falls back to synth mode if none).

## Edge Cases

- **Mic permission denied**: show inline error in recorder area, "Microphone access required". Rec button reverts to idle state.
- **No audio input devices**: device dropdown shows "No devices found", Rec button disabled (grayed out).
- **Empty recording**: if recording is < 50ms, auto-discard with brief toast message "Recording too short".
- **Sample name collision on import**: `addWithUniqueId()` appends `-2`, `-3`, etc.
- **Delete built-in drums**: context menu Delete option is grayed out for samples with category `'drums'`.
- **Recording while sequencer playing**: allowed — useful for sampling live output through mic.
- **Browser tab AudioContext suspension**: call `synthCore.ctx.resume()` before starting mic recorder if `ctx.state === 'suspended'`.
- **Large files**: files > 30s show advisory warning toast. Import still proceeds.
- **MediaRecorder codec**: `MicRecorder` tries codecs in order via `MediaRecorder.isTypeSupported()`: `audio/webm;codecs=opus` → `audio/ogg;codecs=opus` → `audio/mp4` → browser default. Final buffer is always decoded to AudioBuffer regardless of container format.
- **Page refresh**: all recorded/imported samples are lost (MVP). Built-in drums regenerated from `drum-synth.js`.
- **Scene switch during recording**: recording continues at the BPM captured at start. Duration hint updates to show new scene's BPM for next recording.
