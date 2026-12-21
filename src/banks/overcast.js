// Two-bar lines use [sixteenth, MIDI pitch, strength, beats].
// Bass uses [sixteenth, semitones from root, strength].
export const day = {
  id: 'overcast-day',
  voice: 'strings', pace: 0.89, room: 0.35, feel: 0.021,
  // Em9   Gmaj7/B   Dmaj9   A9sus4   Em11   Gmaj9   Bm7   F♯m11
  chords: [4,20,0,9,17,6,2,19],
  answer: [
    [0,67,0.73,1.82], [8,66,0.6,1.3], [15,64,0.57,0.73], [19,62,0.72,1.65],
    [27,59,0.61,1.14],
  ],
  response: [
    [1,57,0.69,1.56], [9,62,0.65,1.22], [16,64,0.73,1.31], [22,59,0.58,0.95],
    [28,57,0.65,0.97],
  ],
  comp: [1,10,16,25],
  bass: [
    [8,7,0.56], [13,12,0.36], [24,7,0.48], [29,12,0.4],
  ],
};

export const night = {
  id: 'overcast-night',
  voice: 'reed', pace: 0.87, room: 0.64, feel: 0.014,
  // Bm11   F♯m11   Em9   A9sus4   B5   F♯m7   Bm11   A9sus4
  chords: [8,19,4,9,11,5,8,9],
  answer: [
    [1,59,0.78,1.13], [7,61,0.54,0.51], [10,62,0.77,1.33], [18,57,0.69,1.61],
    [25,59,0.67,1.64],
  ],
  response: [
    [1,64,0.75,1.26], [8,62,0.65,0.85], [12,59,0.65,1.12], [19,57,0.67,1.07],
    [24,64,0.74,0.91], [29,59,0.6,0.67],
  ],
  comp: [0,13,18,29],
  bass: [
    [9,12,0.42], [15,7,0.35], [25,7,0.58], [29,12,0.36],
  ],
};
