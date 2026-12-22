// Christmas songs for the Christmas mode, note for note from the owner's Christmas3D project (src/audio/songs.ts there).
export type SongId = 'jingle-bells' | 'deck-the-halls' | 'we-wish-you' | 'przybiezeli';

export interface Song {
  /** Quarter notes per minute. */
  bpm: number;
  beatsPerBar: number;
  /**
   * Notes as `name:beats` (one beat = a quarter, the default), `-` is a rest, `|` ends a bar.
   * One string per sung line, so the score can be compared with a songbook.
   */
  bell: readonly string[];
  bass: readonly string[];
}

const JINGLE_CHORUS_OPENING = [
  'E5 E5 E5:2 | E5 E5 E5:2 | E5 G5 C5:1.5 D5:.5 | E5:4',
  'F5 F5 F5:1.5 F5:.5 | F5 E5 E5 E5:.5 E5:.5',
];
const JINGLE_CHORUS_OPENING_BASS = [
  'C3:2 G3:2 | C3:2 G3:2 | C3:2 G3:2 | C3:2 G3:2',
  'F3:2 C3:2 | C3:2 G3:2',
];

const DECK_REFRAIN = 'C5:1.5 Bb4:.5 A4 G4 | F4 G4 A4 F4 | G4:.5 A4:.5 Bb4:.5 G4:.5 A4:1.5 G4:.5 | F4 E4 F4:2';
const DECK_REFRAIN_BASS = 'F3:2 C3:2 | F3:2 C3:2 | C3:2 F3:2 | C3:2 F3:2';

const PRZYBIEZELI_VERSE = 'C5:.5 B4:.5 C5:.5 D5:.5 | E5:.5 D5:.5 E5:.5 F5:.5 | G5 A5 | G5:2';
const PRZYBIEZELI_VERSE_BASS = 'C3 G3 | C3 G3 | C3 F3 | C3:2';
const PRZYBIEZELI_CHORUS = [
  'C6:.5 G5:.25 G5:.25 A5:.5 G5:.5 | F5 E5',
  'F5:.5 F5:.25 F5:.25 A5:.5 G5:.5 | F5 E5',
  'D5:.5 E5:.5 F5:.5 G5:.5 | E5:.5 D5:.5 C5',
];
const PRZYBIEZELI_CHORUS_BASS = ['C3 F3 | G3 C3', 'F3 F3 | G3 C3', 'G3 G3 | G3 C3'];

/**
 * Public-domain tunes only. All are written in C or F major, so the chimes of the
 * sound effects (C pentatonic) stay in tune with the music.
 */
export const SONGS: Record<SongId, Song> = {
  /** James Lord Pierpont, 1857: verse and chorus. */
  'jingle-bells': {
    bpm: 168,
    beatsPerBar: 4,
    bell: [
      'G4 E5 D5 C5 | G4:3 G4:.5 G4:.5 | G4 E5 D5 C5 | A4:4',
      'A4 F5 E5 D5 | B4:4 | G5 G5 F5 D5 | E5:4',
      'G4 E5 D5 C5 | G4:3 G4 | G4 E5 D5 C5 | A4:3 A4',
      'A4 F5 E5 D5 | G5 G5 G5 G5 | A5 G5 F5 D5 | C5:2 G5:2',
      ...JINGLE_CHORUS_OPENING,
      'E5 D5 D5 E5 | D5:2 G5:2',
      ...JINGLE_CHORUS_OPENING,
      'G5 G5 F5 D5 | C5:4',
    ],
    bass: [
      'C3:2 G3:2 | C3:2 G3:2 | C3:2 G3:2 | F3:2 C3:2',
      'F3:2 G3:2 | G3:2 D3:2 | G3:2 B2:2 | C3:2 G3:2',
      'C3:2 G3:2 | C3:2 G3:2 | C3:2 G3:2 | F3:2 C3:2',
      'F3:2 G3:2 | C3:2 E3:2 | G3:2 B2:2 | C3:2 G3:2',
      ...JINGLE_CHORUS_OPENING_BASS,
      'D3:2 D3:2 | G3:2 B2:2',
      ...JINGLE_CHORUS_OPENING_BASS,
      'G3:2 B2:2 | C3:4',
    ],
  },

  /** Welsh tune "Nos Galan", 16th century. */
  'deck-the-halls': {
    bpm: 184,
    beatsPerBar: 4,
    bell: [
      DECK_REFRAIN,
      DECK_REFRAIN,
      'G4:1.5 A4:.5 Bb4 G4 | A4:1.5 Bb4:.5 C5 G4',
      'A4:.5 B4:.5 C5 D5:.5 E5:.5 F5 | E5 D5 C5:2',
      'C5:1.5 Bb4:.5 A4 G4 | F4 G4 A4 F4',
      'D5:.5 D5:.5 D5:.5 D5:.5 C5:1.5 Bb4:.5 | A4 G4 F4:2',
    ],
    bass: [
      DECK_REFRAIN_BASS,
      DECK_REFRAIN_BASS,
      'C3:2 E3:2 | F3:2 C3:2',
      'A2:2 D3:2 | G2:2 C3:2',
      'F3:2 C3:2 | F3:2 C3:2',
      'Bb2:2 F3:2 | C3:2 F3:2',
    ],
  },

  /** English West Country carol: verse and "Good tidings". The first bar holds only the pickup. */
  'we-wish-you': {
    bpm: 150,
    beatsPerBar: 3,
    bell: [
      '-:2 G4 | C5 C5:.5 D5:.5 C5:.5 B4:.5 | A4 A4 A4',
      'D5 D5:.5 E5:.5 D5:.5 C5:.5 | B4 G4 G4',
      'E5 E5:.5 F5:.5 E5:.5 D5:.5 | C5 A4 G4:.5 G4:.5 | A4 D5 B4 | C5:2 G4',
      'C5 C5 C5 | B4:2 B4 | C5 B4 A4 | G4:2 D5',
      'E5 D5 C5 | G5 G4 G4:.5 G4:.5 | A4 D5 B4 | C5:3',
    ],
    bass: [
      '-:3 | C3:2 G3 | F3:2 C3',
      'D3:2 A3 | G3:2 D3',
      'E3:2 B2 | A2:2 E3 | F3 D3 G3 | C3:3',
      'C3:2 G3 | G3:2 D3 | A2:2 D3 | G3:2 B2',
      'C3:2 G3 | C3:2 E3 | F3 D3 G3 | C3:3',
    ],
  },

  /** Polish carol, 17th century: "Przybieżeli do Betlejem pasterze", chorus "Chwała na wysokości". */
  przybiezeli: {
    bpm: 100,
    beatsPerBar: 2,
    bell: [PRZYBIEZELI_VERSE, PRZYBIEZELI_VERSE, ...PRZYBIEZELI_CHORUS, ...PRZYBIEZELI_CHORUS],
    bass: [
      PRZYBIEZELI_VERSE_BASS,
      PRZYBIEZELI_VERSE_BASS,
      ...PRZYBIEZELI_CHORUS_BASS,
      ...PRZYBIEZELI_CHORUS_BASS,
    ],
  },
};

export interface ScheduledNote {
  beat: number;
  hz: number;
  beats: number;
  voice: 'bell' | 'bass';
}

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, Bb: 10, B: 11 };

function toHz(name: string): number {
  const semitone = SEMITONES[name.slice(0, -1)];
  const octave = Number(name.slice(-1));
  return 440 * 2 ** ((semitone - 9) / 12 + octave - 4);
}

interface ParsedSong {
  notes: readonly ScheduledNote[];
  lengthBeats: number;
}

function parseSong(song: Song): ParsedSong {
  const notes: ScheduledNote[] = [];
  let lengthBeats = 0;
  for (const voice of ['bell', 'bass'] as const) {
    let beat = 0;
    for (const token of song[voice].join(' ').split(/[\s|]+/)) {
      const [name, length = '1'] = token.split(':');
      const beats = Number(length);
      if (name !== '-') notes.push({ beat, hz: toHz(name), beats, voice });
      beat += beats;
    }
    lengthBeats = Math.max(lengthBeats, beat);
  }
  return { notes: notes.sort((a, b) => a.beat - b.beat), lengthBeats };
}

const PARSED = Object.fromEntries(
  Object.entries(SONGS).map(([id, song]) => [id, parseSong(song)])
) as Record<SongId, ParsedSong>;

export function songLengthBeats(song: SongId): number {
  return PARSED[song].lengthBeats;
}

/**
 * Notes that begin in `[fromBeat, toBeat)`. Songs loop forever: beats keep counting up
 * across loops, so neighbouring ranges never repeat or lose a note.
 */
export function notesBetween(song: SongId, fromBeat: number, toBeat: number): ScheduledNote[] {
  const { notes, lengthBeats } = PARSED[song];
  const result: ScheduledNote[] = [];
  for (let start = Math.floor(fromBeat / lengthBeats) * lengthBeats; start < toBeat; start += lengthBeats) {
    for (const note of notes) {
      const beat = start + note.beat;
      if (beat >= fromBeat && beat < toBeat) result.push({ ...note, beat });
    }
  }
  return result;
}
