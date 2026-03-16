import { snapToScale, snapToNearest, scaleDegreeDistance } from './scale-utils.js';

function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CONTOUR_PRESETS = {
  'flat':    (pos, total) => 0.5,
  'rise':    (pos, total) => total <= 1 ? 0.5 : pos / (total - 1),
  'fall':    (pos, total) => total <= 1 ? 0.5 : 1 - pos / (total - 1),
  'arc':     (pos, total) => total <= 1 ? 0.5 : Math.sin(Math.PI * pos / (total - 1)),
  'valley':  (pos, total) => total <= 1 ? 0.5 : 1 - Math.sin(Math.PI * pos / (total - 1)),
  'zigzag':  (pos, total) => total <= 1 ? 0.5 : (pos % 2 === 0) ? 0.8 : 0.2,
  'spiral':  (pos, total) => total <= 1 ? 0.5 : (Math.sin(4 * Math.PI * pos / (total - 1)) + 1) / 2,
  'stairs':  (pos, total) => total <= 1 ? 0.5 : Math.floor(pos / Math.max(total / 4, 1)) / 3,
};

export function applyMelodicContext(steps, layer, scaleNotes, chordTones, seed) {
  const mc = layer.melodicContext;
  if (!mc?.enabled || scaleNotes.length === 0 || steps.length === 0) return steps;

  const totalSteps = layer.params.steps?.value || 16;
  const centerNote = layer.params.note?.value ?? 60;
  const octaves = mc.octaveRange || 1;
  const lowNote = centerNote - octaves * 6;
  const highNote = centerNote + octaves * 6;
  const rangeNotes = scaleNotes.filter(n => n >= lowNote && n <= highNote);
  if (rangeNotes.length === 0) return steps;

  const contourFn = CONTOUR_PRESETS[mc.contour] || CONTOUR_PRESETS['flat'];
  const rng = mulberry32(seed);
  const rules = {
    maxInterval: mc.rules?.maxInterval?.value ?? 4,
    directionBias: mc.rules?.directionBias?.value ?? 0,
    chordGravity: mc.rules?.chordGravity?.value ?? 0.5,
    repeatChance: mc.rules?.repeatChance?.value ?? 0.1,
  };

  let prevNote = snapToScale(centerNote, rangeNotes);

  // Sort steps by position so melody contour is applied in sequential order
  const sortedSteps = [...steps].sort((a, b) => a.position - b.position);

  return sortedSteps.map(step => {
    // Contour maps by position over full step count
    const contourVal = contourFn(step.position, totalSteps);
    const targetIdx = Math.round(contourVal * (rangeNotes.length - 1));
    let note = rangeNotes[Math.max(0, Math.min(targetIdx, rangeNotes.length - 1))];

    // Chord gravity
    if (chordTones.length > 0 && rng() < rules.chordGravity) {
      note = snapToNearest(note, chordTones);
    }

    // Max interval in scale degrees
    const degDist = scaleDegreeDistance(note, prevNote, scaleNotes);
    if (degDist > rules.maxInterval) {
      const dir = note > prevNote ? 1 : -1;
      const prevIdx = rangeNotes.indexOf(snapToScale(prevNote, rangeNotes));
      if (prevIdx !== -1) {
        const clampedIdx = Math.max(0, Math.min(rangeNotes.length - 1, prevIdx + dir * rules.maxInterval));
        note = rangeNotes[clampedIdx];
      }
    }

    // Direction bias — nudge toward ascending/descending from contour target
    if (rules.directionBias !== 0 && rng() < Math.abs(rules.directionBias)) {
      const dir = Math.sign(rules.directionBias);
      const noteIdx = rangeNotes.indexOf(snapToScale(note, rangeNotes));
      if (noteIdx !== -1) {
        const nudgedIdx = Math.max(0, Math.min(rangeNotes.length - 1, noteIdx + dir));
        note = rangeNotes[nudgedIdx];
      }
    }

    // Repeat chance
    if (rng() < rules.repeatChance) {
      note = prevNote;
    }

    prevNote = note;
    return { ...step, note };
  });
}

// Default melodic context for new layers
export function createDefaultMelodicContext() {
  return {
    enabled: true,
    contour: 'arc',
    octaveRange: 1,
    rules: {
      maxInterval:   { value: 4, min: 1, max: 7, step: 1, mutatable: true, drift: 0.1 },
      directionBias: { value: 0, min: -1, max: 1, step: 0.1, mutatable: true, drift: 0.15 },
      chordGravity:  { value: 0.5, min: 0, max: 1, step: 0.05, mutatable: true, drift: 0.1 },
      repeatChance:  { value: 0.1, min: 0, max: 0.5, step: 0.05, mutatable: true, drift: 0.1 },
    },
  };
}
