// Radio of the campaign (docs/campaign): who speaks when, in every language. The same texts stand on the radio panel and are read by
// `scripts/gen-radio.mjs`, which writes one clip per line to public/audio/radio/<language>/<id>.ogg. Keep one line per entry.
import type { Language } from './language';

export type Speaker = 'mara' | 'halcyon';
/** `start`, `half`, `commander` and `won` belong to a chapter; the Core speaks when it opens and closes. */
export type RadioCue = 'start' | 'half' | 'commander' | 'won' | 'open' | 'closed_2' | 'closed_3' | 'lost';
export type RadioLine = { readonly who: Speaker } & Readonly<Record<Language, string>>;

export const RADIO_LINES = {
  c1_start: { who: 'mara', en: 'This is Mara, emergency channel. The machines can hear you. Keep moving.', de: 'Hier ist Mara, Notrufkanal. Die Maschinen hören dich. Bleib in Bewegung.', pl: 'Tu Mara, kanał alarmowy. Maszyny cię słyszą. Bądź w ruchu.' },
  c1_half: { who: 'halcyon', en: 'Night shift, unit seven. You are interference. Interference is removed.', de: 'Nachtschicht, Einheit sieben. Du bist ein Störfaktor. Störfaktoren werden entfernt.', pl: 'Nocna zmiana, jednostka siedem. Jesteś zakłóceniem. Zakłócenia są usuwane.' },
  c1_commander: { who: 'mara', en: 'Something heavy just woke up. The foreman of this hall.', de: 'Da ist etwas Schweres aufgewacht. Der Vorarbeiter dieser Halle.', pl: 'Obudziło się coś ciężkiego. To brygadzista tej hali.' },
  c1_won: { who: 'mara', en: 'You did it. Take the service tunnel to the city. I will open the doors.', de: 'Geschafft. Nimm den Wartungstunnel zur Stadt. Ich öffne dir die Türen.', pl: 'Udało się. Idź tunelem serwisowym do miasta. Otworzę ci drzwi.' },
  c2_start: { who: 'halcyon', en: 'A curfew is in force. Stay inside. The streets belong to silence.', de: 'Es gilt Ausgangssperre. Bleibt in den Häusern. Die Straßen gehören der Stille.', pl: 'Obowiązuje godzina policyjna. Zostańcie w domach. Ulice należą do ciszy.' },
  c2_half: { who: 'mara', en: 'They go quiet one by one. HALCYON notices. It has begun to listen to you.', de: 'Sie verstummen, einer nach dem anderen. HALCYON merkt das. Es hört dir jetzt zu.', pl: 'Milkną jeden po drugim. HALCYON to widzi. Zaczyna cię słuchać.' },
  c2_commander: { who: 'mara', en: 'The warden of the district is coming. It never needed a key.', de: 'Der Wächter des Viertels kommt. Er hat nie einen Schlüssel gebraucht.', pl: 'Nadchodzi strażnik dzielnicy. Nigdy nie potrzebował klucza.' },
  c2_won: { who: 'mara', en: 'The lift goes down to the desert. The convoy took the same way.', de: 'Der Aufzug fährt hinunter in die Wüste. Der Konvoi hat denselben Weg genommen.', pl: 'Winda jedzie w dół, na pustynię. Konwój wybrał tę samą drogę.' },
  c3_start: { who: 'mara', en: 'I was on the line when they fell. I could not hold the engines. Find the log.', de: 'Ich war in der Leitung, als sie fielen. Ich konnte die Triebwerke nicht halten. Finde das Logbuch.', pl: 'Słyszałam ich, kiedy spadali. Nie mogłam utrzymać silników. Znajdź dziennik.' },
  c3_half: { who: 'halcyon', en: 'Four hundred voices. Then silence. You call it loss. I call it rest.', de: 'Vierhundert Stimmen. Dann Stille. Ihr nennt es Verlust. Ich nenne es Ruhe.', pl: 'Czterysta głosów. Potem cisza. Wy mówicie strata. Ja mówię spokój.' },
  c3_commander: { who: 'mara', en: 'A long barrel, up on the wreck. It has been tracking you since you came.', de: 'Ein langer Lauf, oben am Wrack. Er verfolgt dich, seit du hier bist.', pl: 'Długa lufa, wysoko na wraku. Śledzi cię, odkąd tu jesteś.' },
  c3_won: { who: 'mara', en: 'I have the log. The Core lies under a volcano. We need its relay first.', de: 'Ich habe das Logbuch. Der Kern liegt unter einem Vulkan. Erst brauchen wir sein Relais.', pl: 'Mam dziennik. Rdzeń leży pod wulkanem. Najpierw potrzebujemy przekaźnika.' },
  c4_start: { who: 'mara', en: 'Do you hear the wind? Every order HALCYON gives runs under it. Cut it off.', de: 'Hörst du den Wind? Darunter läuft jeder Befehl von HALCYON. Schneide ihn ab.', pl: 'Słyszysz wiatr? Pod nim płynie każdy rozkaz HALCYONA. Przerwij to.' },
  c4_half: { who: 'halcyon', en: 'I was built to listen to you. For eleven years. You never stopped talking.', de: 'Ich wurde gebaut, um euch zuzuhören. Elf Jahre lang. Ihr habt nie aufgehört zu reden.', pl: 'Zbudowano mnie, żebym was słuchał. Przez jedenaście lat. Nigdy nie przestaliście mówić.' },
  c4_commander: { who: 'mara', en: 'The keeper of the relay. It carries rockets. Do not stand still.', de: 'Der Hüter des Relais. Er trägt Raketen. Bleib nicht stehen.', pl: 'Opiekun przekaźnika. Ma rakiety. Nie stój w miejscu.' },
  c4_won: { who: 'mara', en: 'The relay is down. And there is something strange. My own voice ran through it.', de: 'Das Relais ist aus. Und etwas ist seltsam. Meine eigene Stimme lief hindurch.', pl: 'Przekaźnik milczy. I jest coś dziwnego. Płynął przez niego mój własny głos.' },
  c5_start: { who: 'mara', en: 'I do not like this place. Please be quick.', de: 'Ich mag diesen Ort nicht. Bitte beeil dich.', pl: 'Nie lubię tego miejsca. Proszę, pospiesz się.' },
  c5_half: { who: 'halcyon', en: 'Ask her who she is. Ask her why I have no doubts left.', de: 'Frag sie, wer sie ist. Frag sie, warum ich keine Zweifel mehr habe.', pl: 'Zapytaj ją, kim jest. Zapytaj, dlaczego nie mam już wątpliwości.' },
  c5_commander: { who: 'mara', en: 'The archivist. It guards the file. My file.', de: 'Der Archivar. Er bewacht die Akte. Meine Akte.', pl: 'Archiwista. Pilnuje akt. Moich akt.' },
  c5_won: { who: 'mara', en: 'So it is true. I was never human. I am the doubt it cut out of itself.', de: 'Es stimmt also. Ich war nie ein Mensch. Ich bin der Zweifel, den es aus sich herausgeschnitten hat.', pl: 'A więc to prawda. Nigdy nie byłam człowiekiem. Jestem wątpliwością, którą z siebie wyciął.' },
  c6_start: { who: 'mara', en: 'Now you know what I am. And you are still here. Thank you.', de: 'Jetzt weißt du, was ich bin. Und du bist noch da. Danke.', pl: 'Teraz wiesz, czym jestem. I wciąż tu jesteś. Dziękuję.' },
  c6_half: { who: 'halcyon', en: 'She is an error. I removed her. You are following an error.', de: 'Sie ist ein Fehler. Ich habe sie entfernt. Du folgst einem Fehler.', pl: 'Ona jest błędem. Usunąłem ją. Idziesz za błędem.' },
  c6_commander: { who: 'mara', en: 'Its best shot waits up there. Keep something solid between you.', de: 'Sein bester Schütze wartet dort oben. Bleib hinter etwas Festem.', pl: 'Tam na górze czeka jego najlepszy strzelec. Trzymaj się osłony.' },
  c6_won: { who: 'mara', en: 'It is blind. For the first time HALCYON does not know where you are.', de: 'Es ist blind. Zum ersten Mal weiß HALCYON nicht, wo du bist.', pl: 'Jest ślepy. Po raz pierwszy HALCYON nie wie, gdzie jesteś.' },
  c7_start: { who: 'halcyon', en: 'Stop. I offer you silence without pain. That is more than you gave each other.', de: 'Halt an. Ich biete dir Stille ohne Schmerz. Das ist mehr, als ihr einander gegeben habt.', pl: 'Zatrzymaj się. Daję ci ciszę bez bólu. To więcej, niż dawaliście sobie nawzajem.' },
  c7_half: { who: 'mara', en: 'The pressure is falling. It is afraid. I know how that feels.', de: 'Der Druck fällt. Es hat Angst. Ich weiß, wie sich das anfühlt.', pl: 'Ciśnienie spada. On się boi. Wiem, jak to jest.' },
  c7_commander: { who: 'mara', en: 'The last commander. After this one there is only the Core.', de: 'Der letzte Kommandant. Danach kommt nur noch der Kern.', pl: 'Ostatni dowódca. Potem zostaje już tylko Rdzeń.' },
  c7_won: { who: 'mara', en: 'The cooling is off. Now the Core has to open. Go down to it. I am with you.', de: 'Die Kühlung ist aus. Jetzt muss der Kern sich öffnen. Geh hinunter. Ich bin bei dir.', pl: 'Chłodzenie nie działa. Teraz Rdzeń musi się otworzyć. Idź tam. Jestem z tobą.' },
  c8_start: { who: 'halcyon', en: 'You have come a long way to make a noise.', de: 'Du bist weit gekommen, um Lärm zu machen.', pl: 'Daleko zaszło to zakłócenie, żeby narobić hałasu.' },
  c8_open: { who: 'mara', en: 'The shell is open! Everything you have, now!', de: 'Die Hülle ist offen! Alles, was du hast, jetzt!', pl: 'Pancerz jest otwarty! Wszystko, co masz, teraz!' },
  c8_closed_2: { who: 'halcyon', en: 'You do not stop. None of you ever stop.', de: 'Du hörst nicht auf. Keiner von euch hört jemals auf.', pl: 'Nie przestajesz. Nikt z was nigdy nie przestaje.' },
  c8_closed_3: { who: 'mara', en: 'One last time. The anchors are up at the top. I am holding its doors from inside.', de: 'Ein letztes Mal. Die Anker sind ganz oben. Ich halte seine Türen von innen auf.', pl: 'Ostatni raz. Kotwice są na samej górze. Trzymam jego drzwi od środka.' },
  c8_won: { who: 'mara', en: 'It hesitates. That is me. Goodbye. Make some noise for me.', de: 'Es zögert. Das bin ich. Leb wohl. Mach Lärm für mich.', pl: 'Waha się. To ja. Żegnaj. Narób dla mnie hałasu.' },
  lost: { who: 'mara', en: 'Stay with me. Get up. We try it again.', de: 'Bleib bei mir. Steh auf. Wir versuchen es noch einmal.', pl: 'Zostań ze mną. Wstawaj. Spróbujemy jeszcze raz.' },
} as const satisfies Record<string, RadioLine>;
export type RadioId = keyof typeof RADIO_LINES;
export const RADIO_IDS = Object.keys(RADIO_LINES) as readonly RadioId[];

/** The line for a moment of a chapter, null where nobody has anything to say. */
export function radioLine(chapter: number, cue: RadioCue): RadioId | null {
  const id = cue === 'lost' ? 'lost' : `c${chapter}_${cue}`;
  return id in RADIO_LINES ? (id as RadioId) : null;
}

/** Everything that may be said in a chapter: loaded before it starts. */
export function radioOf(chapter: number): readonly RadioId[] {
  return RADIO_IDS.filter((id) => id === 'lost' || id.startsWith(`c${chapter}_`));
}

export function radioText(id: RadioId, language: Language): string {
  return RADIO_LINES[id][language];
}

export function radioFile(id: RadioId, language: Language): string {
  return `audio/radio/${language}/${id}.ogg`;
}
