import { NOTE_NAMES } from './scale-utils.js';

export const CHORD_TYPES = {
  'maj':  [0, 4, 7],
  'min':  [0, 3, 7],
  'dim':  [0, 3, 6],
  'aug':  [0, 4, 8],
  'maj7': [0, 4, 7, 11],
  'min7': [0, 3, 7, 10],
  'dom7': [0, 4, 7, 10],
  'sus2': [0, 2, 7],
  'sus4': [0, 5, 7],
};

export function getChordTones(rootOffset, type, lowMidi = 24, highMidi = 108) {
  const intervals = CHORD_TYPES[type] || CHORD_TYPES['maj'];
  const tones = [];
  for (let midi = lowMidi; midi <= highMidi; midi++) {
    const pc = ((midi - rootOffset) % 12 + 12) % 12;
    if (intervals.includes(pc)) tones.push(midi);
  }
  return tones;
}

export function parseChordString(str) {
  if (!str || !str.trim()) return [];
  return str.trim().split(/\s+/).map(symbol => {
    const match = symbol.match(/^([A-G][#b]?)(m7?|min7?|maj7?|dim|aug|dom7|sus[24]|7)?$/i);
    if (!match) return null;
    let rootName = match[1];
    // Handle flats: Bb -> A#, Eb -> D#, etc.
    if (rootName.length === 2 && rootName[1] === 'b') {
      const idx = NOTE_NAMES.indexOf(rootName[0].toUpperCase());
      rootName = NOTE_NAMES[(idx - 1 + 12) % 12];
    }
    const rootOffset = NOTE_NAMES.indexOf(rootName[0].toUpperCase() + (rootName.length > 1 && rootName[1] === '#' ? '#' : ''));
    if (rootOffset === -1) return null;

    let type = 'maj';
    const suffix = (match[2] || '').toLowerCase();
    if (suffix === 'm' || suffix === 'min') type = 'min';
    else if (suffix === 'm7' || suffix === 'min7') type = 'min7';
    else if (suffix === 'maj7') type = 'maj7';
    else if (suffix === '7' || suffix === 'dom7') type = 'dom7';
    else if (suffix === 'dim') type = 'dim';
    else if (suffix === 'aug') type = 'aug';
    else if (suffix === 'sus2') type = 'sus2';
    else if (suffix === 'sus4') type = 'sus4';

    return { symbol, rootOffset, type, duration: 4 };
  }).filter(Boolean);
}

export function chordToString(chord) {
  const rootName = NOTE_NAMES[chord.rootOffset % 12];
  const typeSuffix = chord.type === 'maj' ? '' : chord.type;
  return rootName + typeSuffix;
}
