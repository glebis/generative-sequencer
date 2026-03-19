# Sample Library Panel — Design Spec

## Overview

A new collapsible panel providing mic recording, file import, and a browsable sample library with waveform thumbnails, audition, and category filtering. Recording supports both free-length and BPM-synced bar-count modes with visual progress. Trimming includes beat/bar snapping for precise edits.

## UI Structure

### Panel Layout

Collapsible panel (same pattern as Master FX), title "Sample Library".

**Top row** (always visible when panel open):
- **Rec button** — toggles inline recorder open/closed, starts/stops recording
- **Length selector** — `free | 1 | 2 | 4 | 8 | ...` buttons. "free" = manual stop. Numbers = bar count. "..." opens a numeric input for custom bar count (1–64)
- **Import button** (+) — opens file picker for audio files

**Duration hint** — single line below top row showing calculated duration at current BPM (e.g. "4 bars = 8.0s @ 120 bpm"). Shows "free length — manual stop" when free is selected.

**Inline recorder** — expands/collapses with animation when Rec is clicked:
- Device selector dropdown (populated via `navigator.mediaDevices.enumerateDevices()`)
- Waveform display area with bar grid overlay
- Progress row: bar counter, progress bar, elapsed/remaining time
- Trim controls (post-recording)

**Category tabs**: All | Drums | Recorded | Imported

**Sample list**: scrollable rows, each containing:
- Mini waveform canvas (44x22px)
- Sample name + category/duration metadata
- Audition (play) button

**Right-click context menu** on sample rows:
- Delete (with confirmation)
- Rename (inline text edit)

**Drop zone** at bottom: "Drop audio or click to import"

## Recording Flow

### Pre-recording
1. User selects length from the always-visible selector before recording
2. Device dropdown allows choosing audio input (default: system default mic)

### Starting
1. Click Rec — inline recorder expands with slide animation
2. Request mic permission via `navigator.mediaDevices.getUserMedia({ audio: { deviceId } })`
3. Create MediaRecorder + connect to AudioContext analyser for live waveform
4. If bar-synced: calculate total duration from `bars * beatsPerBar * (60 / bpm)`

### During Recording

**Free mode:**
- Live waveform animates (red/orange bars)
- Elapsed timer counts up
- No progress bar
- Manual stop only

**Bar-synced mode:**
- Live waveform animates with numbered bar grid overlay
- Each bar cell shows its number (1, 2, 3...) with beat subdivision lines
- Current bar highlights (subtle red tint), filled bars dim green
- Progress bar fills left to right with color transitions:
  - 0–75%: green (#4af626)
  - 75–90%: orange (#fa0)
  - 90–100%: red (#f66)
- Time display: `elapsed / remaining` with remaining colored to match progress
- Bar counter: `bar N/total` — last bar number flashes as countdown warning
- **Auto-stops** when total duration reached

### Stopping
- Click Stop (free mode) or auto-stop (bar-synced)
- MediaRecorder stops, chunks assembled into AudioBuffer via `decodeAudioData`
- Transitions to trim state

## Trim / Crop

### Trim UI
- Waveform rendered as static green bars from the recorded AudioBuffer
- Two draggable handles (left = start, right = end) with green visual indicators
- Shaded region between handles = kept audio
- Dimmed regions outside handles = trimmed away
- Bar grid remains visible for bar-synced recordings as reference

### Beat/Bar Snapping
- **Snap enabled by default** for bar-synced recordings
- Trim handles snap to nearest beat boundary when dragged
- Snap granularity options (shown as small toggle or modifier):
  - **Bar** — snaps to bar boundaries
  - **Beat** — snaps to beat boundaries (default)
  - **Off** — free positioning, no snapping
- Hold **Shift** while dragging to temporarily disable snap (free drag)
- Hold **Cmd/Ctrl** while dragging to snap to bars instead of beats
- Snap positions calculated from BPM: `snapPoint = round(position / beatDuration) * beatDuration`
- Visual feedback: handle "magnetizes" to snap point with subtle jump

### Trim Actions
- **Discard** — cancels, returns to idle, recorder collapses
- **Play** — auditions the trimmed region through master output (one-shot)
- **Save to Library** — crops the AudioBuffer to the trimmed region, saves to library

### Crop Implementation
- Create new AudioBuffer with duration = trimEnd - trimStart
- Copy sample data from source buffer for the selected region
- Store the cropped buffer (original is discarded)

## Sample Import

- Triggered by Import button click or drag-drop onto drop zone
- Accepts: wav, mp3, ogg, webm, flac, aac
- File decoded via `AudioContext.decodeAudioData()`
- Stored in SampleLibrary with category "imported"
- Filename (without extension) used as sample name
- No trim step — goes straight into library
- Multiple files can be dropped at once

## Sample Browser

### Display
- Category tabs filter the list; "All" shows everything
- Each row: mini waveform canvas, name, category + duration, play button
- Selected row highlighted with green accent
- Hover effects on rows and play buttons

### Interactions
- **Click row** = select sample for the active layer (if layer is in sample voice mode). Emits `sample:select` event
- **Click play button** = audition through master output. One-shot playback, clicking again stops. Clicking a different play button stops previous audition
- **Right-click row** = context menu:
  - **Delete**: confirmation prompt, removes from SampleLibrary and updates UI. Built-in drum samples cannot be deleted.
  - **Rename**: row name becomes an inline text input, Enter/blur confirms
- **Drag-drop files** onto drop zone: triggers import flow

### Waveform Thumbnails
- Generated from AudioBuffer data on load/save
- Downsampled to ~9–12 amplitude peaks
- Drawn on canvas with appropriate color (green if selected, gray otherwise)

## Integration

### New Files
- `src/ui/sample-panel.js` — panel component (recorder UI, browser, context menu, drop zone)
- `src/audio/mic-recorder.js` — mic access, MediaRecorder, bar-synced auto-stop timing, returns AudioBuffer

### Modified Files
- `src/audio/sample-library.js`:
  - Add category metadata per sample (`drums` | `recorded` | `imported`)
  - Add `delete(id)`, `rename(id, newName)` methods
  - Add `getWaveformData(id, numBuckets)` — returns downsampled amplitude array for thumbnails
  - Store duration per sample
- `src/main.js`:
  - Instantiate SamplePanel
  - Wire bus events: `sample:select`, `sample:added`, `sample:deleted`, `sample:renamed`
  - Connect `sample:select` to active layer's voice preset update
- `src/styles.css`:
  - Styles for sample panel, recorder, browser, context menu, trim handles
  - Animations: recorder expand/collapse, sample slide-in, rec button glow, progress color transitions

### Bus Events
| Event | Payload | Description |
|-------|---------|-------------|
| `sample:select` | `{ sampleId, layerId? }` | Sample selected for a layer |
| `sample:added` | `{ id, category }` | New sample added to library |
| `sample:deleted` | `{ id }` | Sample removed from library |
| `sample:renamed` | `{ id, newName }` | Sample renamed |
| `sample:audition` | `{ id }` | Audition playback requested |

### Architecture
```
mic-recorder.js            sample-library.js
  (capture + bar-sync)   ←→  (storage + metadata + waveform data)
        ↓                          ↑
    sample-panel.js ───────────────┘
   (UI: recorder + browser + trim + context menu)
        ↓
    event bus → main.js → voice system
```

## Clarifications

- **Audition routing**: audition playback connects a temporary BufferSourceNode to the master gain (before compressor/limiter chain), so it is affected by master volume and effects. This is intentional — you hear the sample as it will sound in the mix.
- **Sample select with no active sample layer**: if no layer is selected or the active layer is in synth mode, clicking a sample row is a no-op (no toast, no mode switch). The selection is stored so that the next layer switched to sample mode picks it up.
- **Concurrent recording**: mic recording and master output recording (existing Rec in transport) are independent streams and can run simultaneously without conflict.
- **Category model**: categories stored as plain strings (not enum) to allow future extension. MVP categories are `drums`, `recorded`, `imported`.
- **Custom bar input**: the "..." button reveals an inline numeric input in its place. Enter/blur confirms, Escape cancels and reverts to previous selection.
- **Large file warning**: advisory only — user can proceed past the warning.
- **Trim discard/save finality**: Save crops the buffer and adds to library (no undo). Discard collapses recorder immediately, recording is lost. No re-trim after save.

## Edge Cases

- **Mic permission denied**: show inline error in recorder area, "Microphone access required"
- **No audio input devices**: device dropdown shows "No input devices", Rec button disabled
- **Empty recording**: if recording is < 50ms, auto-discard with brief message
- **Sample name collision on import**: append numeric suffix (my-sample, my-sample-2, etc.)
- **Delete built-in drums**: context menu Delete option is grayed out / hidden for built-in samples
- **Recording while sequencer playing**: allowed — useful for sampling live output through mic
- **Browser tab AudioContext suspension**: resume context on Rec click if suspended
- **Large files**: no explicit limit, but AudioBuffer memory is finite. Files > 30s show advisory warning.
- **MediaRecorder codec**: use `MediaRecorder.isTypeSupported()` to select best available codec (prefer opus/webm, fallback to mp4 for Safari). Final buffer is always decoded to AudioBuffer regardless of container format.
