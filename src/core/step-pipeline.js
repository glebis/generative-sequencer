import { applyMelodicContext } from './melodic-context.js';
import { getScaleNotes, noteNameToMidi, SCALES } from './scale-utils.js';
import { getChordTones } from './chord-utils.js';

/**
 * Single pipeline for generating steps for a layer.
 * All code paths (loop engine, UI, presets) must use this.
 */
export function generateLayerSteps(layer, scene, registry, seed = 0) {
  const gen = registry.getGenerator(layer.generatorId);
  if (!gen) return [];

  // 1. Generate rhythm pattern
  let steps = gen.generate(layer.params);

  // 2. Apply melodic context (skip for sample voice and disabled/missing context)
  if (layer.melodicContext?.enabled && layer.voice?.mode !== 'sample') {
    const sc = layer.scaleOverride || scene?.scaleContext || { root: 'C', scale: 'major' };
    const rootMidi = noteNameToMidi(sc.root, 0);
    const scaleIntervals = SCALES[sc.scale] || SCALES['major'];
    const scaleNotes = getScaleNotes(rootMidi, scaleIntervals);

    let chordTones = [];
    const prog = scene?.chordProgression;
    if (prog?.enabled && prog.chords?.length > 0) {
      const chord = prog.chords[prog.currentIndex || 0];
      if (chord) chordTones = getChordTones(chord.rootOffset, chord.type);
    }

    steps = applyMelodicContext(steps, layer, scaleNotes, chordTones, seed);
  }

  return steps;
}
