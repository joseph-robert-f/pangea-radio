// Two-bar lines use [sixteenth, MIDI pitch, strength, beats].
// Bass uses [sixteenth, semitones from root, strength].
export const day = {
  id: 'snow-day',
  voice: 'bells', pace: 0.9, room: 0.75, feel: 0.01,
  // G6/9   D6/9   Em9   A9sus4   Gmaj9   Dmaj9   Em11   Dsus2
  chords: [14,16,4,9,6,0,17,10],
  answer: [
    [1,71,0.68,0.66], [5,74,0.54,0.81], [14,81,0.6,0.56], [21,78,0.66,0.84],
    [30,74,0.43,0.42],
  ],
  response: [
    [2,76,0.63,0.69], [9,71,0.5,0.6], [12,67,0.62,0.8], [22,69,0.59,0.92],
    [26,76,0.51,0.79],
  ],
  comp: [1,12,18,28],
  bass: [
    [11,7,0.35], [15,12,0.28], [24,7,0.41], [30,12,0.29],
  ],
};

export const night = {
  id: 'snow-night',
  voice: 'strings', pace: 0.85, room: 0.99, feel: 0.002,
  // Dsus2   Esus2   Gmaj9   Dmaj9/A   D6/9   Em11   G6/9   Dsus2
  chords: [10,12,6,7,16,17,14,10],
  answer: [
    [0,69,0.59,2.48], [6,76,0.5,2.32], [16,71,0.58,2.49], [23,78,0.44,2.17],
  ],
  response: [
    [0,74,0.56,2.37], [8,69,0.5,2.42], [17,76,0.55,2.49], [24,74,0.44,1.96],
  ],
  comp: [2,15,24],
  bass: [
    [12,12,0.29], [28,7,0.32],
  ],
};
