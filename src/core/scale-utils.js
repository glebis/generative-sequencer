export const SCALES = {
  'major':           [0, 2, 4, 5, 7, 9, 11],
  'minor':           [0, 2, 3, 5, 7, 8, 10],
  'dorian':          [0, 2, 3, 5, 7, 9, 10],
  'mixolydian':      [0, 2, 4, 5, 7, 9, 10],
  'pentatonic':      [0, 2, 4, 7, 9],
  'minor-pentatonic': [0, 3, 5, 7, 10],
  'whole-tone':      [0, 2, 4, 6, 8, 10],
  'chromatic':       [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  'harmonic-minor':  [0, 2, 3, 5, 7, 8, 11],
  'phrygian':        [0, 1, 3, 5, 7, 8, 10],
};

export const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

export function noteNameToMidi(name, octave = 4) {
  const idx = NOTE_NAMES.indexOf(name);
  if (idx === -1) return 60;
  return idx + (octave + 1) * 12;
}

export function midiToNoteName(midi) {
  return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}

export function getScaleNotes(rootMidi, scaleIntervals, lowMidi = 24, highMidi = 108) {
  const notes = [];
  for (let midi = lowMidi; midi <= highMidi; midi++) {
    const pc = ((midi - rootMidi) % 12 + 12) % 12;
    if (scaleIntervals.includes(pc)) notes.push(midi);
  }
  return notes;
}

export function snapToScale(midi, scaleNotes) {
  if (scaleNotes.length === 0) return midi;
  let closest = scaleNotes[0];
  let minDist = Math.abs(midi - closest);
  for (const n of scaleNotes) {
    const d = Math.abs(midi - n);
    if (d < minDist) { minDist = d; closest = n; }
  }
  return closest;
}

export function snapToNearest(midi, noteList) {
  if (noteList.length === 0) return midi;
  let closest = noteList[0];
  let minDist = Infinity;
  for (const n of noteList) {
    const d = Math.abs(midi - n);
    if (d < minDist) { minDist = d; closest = n; }
  }
  return closest;
}

export function scaleDegreeDistance(midiA, midiB, scaleNotes) {
  const snappedA = snapToScale(midiA, scaleNotes);
  const snappedB = snapToScale(midiB, scaleNotes);
  const idxA = scaleNotes.indexOf(snappedA);
  const idxB = scaleNotes.indexOf(snappedB);
  if (idxA === -1 || idxB === -1) return Math.abs(midiA - midiB);
  return Math.abs(idxA - idxB);
}
