import { describe, it, expect } from 'vitest';
import { SCALES, noteNameToMidi, getScaleNotes, snapToScale, scaleDegreeDistance } from '../scale-utils.js';

describe('Scale Utils', () => {
  it('converts note names to MIDI', () => {
    expect(noteNameToMidi('C', 4)).toBe(60);
    expect(noteNameToMidi('A', 4)).toBe(69);
    expect(noteNameToMidi('D', 3)).toBe(50);
  });

  it('generates scale notes within range', () => {
    const cMajor = getScaleNotes(60, SCALES['major'], 60, 72);
    expect(cMajor).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
  });

  it('snaps to nearest scale note', () => {
    const cMajor = getScaleNotes(60, SCALES['major'], 60, 72);
    expect(snapToScale(61, cMajor)).toBe(60); // C# equidistant, ties go to lower
    expect(snapToScale(70, cMajor)).toBe(69); // A#(70) is 1 from A(69), 2 from B(71)
  });

  it('calculates scale degree distance', () => {
    const cMajor = getScaleNotes(60, SCALES['major'], 48, 84);
    expect(scaleDegreeDistance(60, 64, cMajor)).toBe(2); // C to E = 2 degrees
    expect(scaleDegreeDistance(60, 67, cMajor)).toBe(4); // C to G = 4 degrees
  });
});
