// The announcer in the other languages: spoken texts and playback trims. Priorities, groups and timing are those of the
// English lines in announcer.ts. Clips: `node scripts/gen-announcer.mjs --lang=de|pl` reads the texts from here; the same
// texts are the messages on screen.
import { ANNOUNCER_LINES, type AnnouncerLineId } from './announcer';
import type { Language } from './language';

export interface AnnouncerVoice {
  text: string;
  /** Brings the clip to the level of the others, see `AnnouncerLine.gainDb`. */
  gainDb: number;
}

const LOCAL: Readonly<Record<Exclude<Language, 'en'>, Readonly<Record<AnnouncerLineId, AnnouncerVoice>>>> = {
  de: {
    three: { text: 'Drei', gainDb: 0.7 },
    two: { text: 'Zwei', gainDb: 0.5 },
    one: { text: 'Eins', gainDb: 1.1 },
    engage: { text: 'Kampf!', gainDb: 1.8 },
    first_blood: { text: 'Erstes Blut', gainDb: 0.8 },
    double_kill: { text: 'Doppelschlag', gainDb: 1.7 },
    triple_kill: { text: 'Dreifachschlag', gainDb: 0.6 },
    quad_kill: { text: 'Vierfachschlag', gainDb: 1.8 },
    massacre: { text: 'Massaker', gainDb: 1.4 },
    streak_5: { text: 'Abschussserie', gainDb: 1.7 },
    streak_10: { text: 'Unerbittlich', gainDb: 2.9 },
    streak_15: { text: 'Unantastbar', gainDb: 1.4 },
    lead_taken: { text: 'Du führst', gainDb: 0.7 },
    lead_tied: { text: 'Gleichstand', gainDb: 0.5 },
    lead_lost: { text: 'Führung verloren', gainDb: 1.3 },
    frags_3: { text: 'Noch drei Abschüsse', gainDb: 0.6 },
    frags_2: { text: 'Noch zwei Abschüsse', gainDb: 0.3 },
    frags_1: { text: 'Noch ein Abschuss', gainDb: 2.9 },
    time_5min: { text: 'Noch fünf Minuten', gainDb: 2.9 },
    time_1min: { text: 'Noch eine Minute', gainDb: 2.3 },
    time_10s: { text: 'Zehn Sekunden', gainDb: 1.4 },
    sudden_death: { text: 'Entscheidung', gainDb: 1 },
    victory: { text: 'Sieg', gainDb: 3.1 },
    defeat: { text: 'Niederlage', gainDb: 2.3 },
    draw: { text: 'Unentschieden', gainDb: 2.7 },
    prepare: { text: 'Mach dich bereit', gainDb: 1.9 },
    respawn_ready: { text: 'Bereit zur Rückkehr', gainDb: 2.6 },
    wave_new: { text: 'Neue Welle', gainDb: 1.4 },
    wave_special: { text: 'Besondere Welle', gainDb: 3.1 },
    wave_boss: { text: 'Boss im Anmarsch', gainDb: 2.2 },
    wave_clear: { text: 'Welle geschafft', gainDb: 1.9 },
    last_enemy: { text: 'Noch ein Gegner', gainDb: 2.5 },
    life_back: { text: 'Ein Leben zurück', gainDb: 1.1 },
    last_life: { text: 'Letztes Leben', gainDb: 2.1 },
    run_over: { text: 'Dein Lauf ist vorbei', gainDb: 1.6 },
  },
  pl: {
    three: { text: 'Trzy', gainDb: 1.2 },
    two: { text: 'Dwa', gainDb: 2 },
    one: { text: 'Jeden', gainDb: 3.1 },
    engage: { text: 'Walka!', gainDb: 0.9 },
    first_blood: { text: 'Pierwsza krew', gainDb: 1.3 },
    double_kill: { text: 'Podwójna eliminacja', gainDb: 2.1 },
    triple_kill: { text: 'Potrójna eliminacja', gainDb: 1.8 },
    quad_kill: { text: 'Poczwórna eliminacja', gainDb: 1.6 },
    massacre: { text: 'Masakra', gainDb: 0.8 },
    streak_5: { text: 'Seria eliminacji', gainDb: 1.3 },
    streak_10: { text: 'Bez litości', gainDb: 1.3 },
    streak_15: { text: 'Nie do ruszenia', gainDb: 2.3 },
    lead_taken: { text: 'Prowadzisz', gainDb: 2.7 },
    lead_tied: { text: 'Remis na czele', gainDb: 1.6 },
    lead_lost: { text: 'Prowadzenie stracone', gainDb: 2.6 },
    frags_3: { text: 'Zostały trzy eliminacje', gainDb: 2.1 },
    frags_2: { text: 'Zostały dwie eliminacje', gainDb: 2.6 },
    frags_1: { text: 'Została jedna eliminacja', gainDb: 2.6 },
    time_5min: { text: 'Zostało pięć minut', gainDb: 3.4 },
    time_1min: { text: 'Została jedna minuta', gainDb: 2.6 },
    time_10s: { text: 'Dziesięć sekund', gainDb: 2.2 },
    sudden_death: { text: 'Nagła śmierć', gainDb: 2.6 },
    victory: { text: 'Zwycięstwo', gainDb: 1.7 },
    defeat: { text: 'Porażka', gainDb: 2 },
    draw: { text: 'Remis', gainDb: 3.4 },
    prepare: { text: 'Przygotuj się', gainDb: 2.5 },
    respawn_ready: { text: 'Można wracać do gry', gainDb: 3.2 },
    wave_new: { text: 'Nowa fala', gainDb: 2.2 },
    wave_special: { text: 'Fala specjalna', gainDb: 1.1 },
    wave_boss: { text: 'Nadchodzi boss', gainDb: 1.5 },
    wave_clear: { text: 'Fala odparta', gainDb: 0.7 },
    last_enemy: { text: 'Został jeden wróg', gainDb: 2.2 },
    life_back: { text: 'Odzyskane życie', gainDb: 3 },
    last_life: { text: 'Ostatnie życie', gainDb: 2.9 },
    run_over: { text: 'To koniec walki', gainDb: 2.7 },
  },
};

/** Text and trim of a line in `language`. */
export function announcerVoice(language: Language, id: AnnouncerLineId): AnnouncerVoice {
  return language === 'en' ? ANNOUNCER_LINES[id] : LOCAL[language][id];
}

/** Clip of a line, relative to the site root: English in the folder itself, the others in a folder of their own. */
export function announcerFile(language: Language, id: AnnouncerLineId): string {
  return language === 'en' ? ANNOUNCER_LINES[id].file : `audio/announcer/${language}/${id}.ogg`;
}
