import { describe, it, expect } from 'vitest';
import { parseChordString, getChordTones } from '../chord-utils.js';

describe('Chord Utils', () => {
  it('parses chord string', () => {
    const chords = parseChordString('Am F C G');
    expect(chords).toHaveLength(4);
    expect(chords[0].symbol).toBe('Am');
    expect(chords[0].type).toBe('min');
    expect(chords[1].type).toBe('maj');
  });

  it('handles complex chord types', () => {
    const chords = parseChordString('Cmaj7 Dm7 G7 Fmaj7');
    expect(chords[0].type).toBe('maj7');
    expect(chords[1].type).toBe('min7');
    expect(chords[2].type).toBe('dom7');
  });

  it('generates chord tones', () => {
    const cMaj = getChordTones(0, 'maj', 60, 72);
    expect(cMaj).toContain(60); // C
    expect(cMaj).toContain(64); // E
    expect(cMaj).toContain(67); // G
    expect(cMaj).not.toContain(62); // D is not in C major triad
  });

  it('handles empty input', () => {
    expect(parseChordString('')).toEqual([]);
    expect(parseChordString(null)).toEqual([]);
  });
});
