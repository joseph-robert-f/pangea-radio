// Two-bar lines use [sixteenth, MIDI pitch, strength, beats].
// Bass uses [sixteenth, semitones from root, strength].
export const day = {
  id: 'fog-day',
  voice: 'organ', pace: 0.85, room: 0.97, feel: 0.027,
  // Em11   G6/9   Bm11   A9sus4   Esus2   Gmaj9   Bm9   Aadd9
  chords: [17,14,8,9,12,6,15,21],
  answer: [
    [2,64,0.62,2.46], [7,71,0.47,2.11], [13,66,0.49,2], [20,74,0.52,2.45],
    [25,69,0.52,1.7],
  ],
  response: [
    [1,59,0.67,2.4], [6,62,0.59,2.36], [12,69,0.49,1.85], [19,64,0.57,2.25],
    [24,71,0.46,1.84],
  ],
  comp: [0,14,21],
  bass: [
    [9,7,0.34], [22,12,0.34], [29,7,0.36],
  ],
};

export const night = {
  id: 'fog-night',
  cue: 'The piano repeats each note an octave lower, a quarter beat later.',
  voice: 'felt', pace: 0.86, room: 1, feel: 0.032,
  // F♯m7   Em11   Gmaj7/B   F♯m11   F♯m11   Em9   Gmaj9   Bm11
  chords: [5,17,20,19,19,4,6,8],
  answer: [
    [3,57,0.79,0.94], [15,66,0.56,0.78], [26,59,0.68,1.09],
  ],
  response: [
    [1,62,0.7,1.05], [14,59,0.61,1.26], [24,57,0.68,1.35],
  ],
  comp: [5,16,30],
  bass: [
    [10,12,0.37], [25,7,0.31],
  ],
};
