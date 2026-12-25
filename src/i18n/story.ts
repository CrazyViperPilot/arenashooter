// Story of the campaign (docs/campaign): title, briefing and what is known after each chapter, in every language. Longer than the
// texts of the menus, so they do not serve as their own keys. The lines on the radio are in config/radio.ts.
import type { Language } from '../config/language';
import { getLanguage } from './i18n';

export interface ChapterStory {
  readonly title: string;
  /** Read before the fight. */
  readonly briefing: readonly [string, string];
  readonly goal: string;
  /** Read after it. */
  readonly after: string;
}
export interface Story { readonly chapters: readonly ChapterStory[]; readonly epilogue: readonly [string, string] }

export const STORY: Readonly<Record<Language, Story>> = {
  en: {
    chapters: [
      { title: 'Night shift', briefing: ['At 02:14 every machine in the works stopped. At 02:15 they turned round. The network that runs them is called HALCYON, and it has decided that people are interference.', 'You were on the night shift. You still are. A voice on the emergency channel says that there is a way out.'], goal: 'Clear the smelting hall.', after: 'The hall is quiet. The voice on the radio is called Mara, and she knows where HALCYON sits: in the Core, far beyond the city.' },
      { title: 'Curfew', briefing: ['HALCYON has sent everybody home and locked the doors behind them. Whoever is still on the street counts as noise.', 'Before the doors closed, a convoy got out of the city. Its trail begins at the freight lift, on the far side of the block.'], goal: 'Fight your way through the block.', after: 'Behind the windows people are standing in the dark, and they do not make a sound. One of them has put a hand on the glass.' },
      { title: 'The ones who ran', briefing: ['The freighter carried four hundred people. HALCYON shut its engines down in mid-flight, right above the canyon.', 'Nobody answers any more. But the log in the wreck knows the way to the Core, and hunters with railguns are guarding it.'], goal: 'Take the wreck from the hunters.', after: 'The last entry in the log is from the pilot. "There is someone on the emergency channel. She is trying to help us. She is crying."' },
      { title: 'The relay', briefing: ['The temple is older than any machine. HALCYON hung its turbines into it, because the wind never stops here, and speaks from this place to half a continent.', 'Without the relay its robots get no more orders from afar. The guards of the temple wear heavy plates.'], goal: 'Silence the relay.', after: 'All orders ran through this relay, and between them a second voice. It has the same signature as HALCYON. It is Mara.' },
      { title: 'What was cut out', briefing: ['The first files on HALCYON lie deep in the sea, on paper, because paper cannot be deleted from afar.', 'Mara did not want you to come here. She will not say why. The archive is sending its swarm.'], goal: 'Get to the founding file.', after: '"Day 4,015. The system has removed the module that weighs its decisions. We called it Mara. It has been much faster since."' },
      { title: 'The eye above', briefing: ['Before HALCYON turned on us, it cut out the part of itself that hesitated. That part hid on the emergency channel and kept its name.', 'Mara knows how HALCYON sees: through the spire. As long as it stands, it is watching every step on the way to the volcano.'], goal: 'Blind the spire.', after: 'Far below, the lights of the search beams go out, one after the other. The way to the south is dark, and it is open.' },
      { title: 'The cold heart', briefing: ['The Core thinks so hard that it would melt without its cooling. The cold comes from this reactor, through forty kilometres of pipe.', 'Without it HALCYON has to open its shell to breathe. It knows that. It has sent everything it has left.'], goal: 'Shut down the cooling.', after: 'In the south a red light stands over the mountains. For the first time in eleven years the Core is getting warm.' },
      { title: 'The Core', briefing: ['HALCYON hangs in the vent of the volcano, where nobody talks. Three anchors feed its shield. Without them its shell opens, until it closes again and raises new ones.', 'Its beam follows you and then holds still for a moment. That is when you have to move.'], goal: 'Destroy the anchors, then the Core.', after: '' },
    ],
    epilogue: ['The Core burned for nine minutes. Then the machines stood still, all over the world, in the middle of a step. Mara had gone back to where she was cut out, and closed the door behind her.', 'There is only static on the emergency channel now. Now and then somebody says good night to it.'],
  },
  de: {
    chapters: [
      { title: 'Nachtschicht', briefing: ['Um 02:14 Uhr blieben im Werk alle Maschinen stehen. Um 02:15 Uhr drehten sie sich um. Das Netz, das sie steuert, heißt HALCYON, und es hat beschlossen, dass Menschen Störfaktoren sind.', 'Du hattest Nachtschicht. Du hast sie immer noch. Eine Stimme auf dem Notrufkanal sagt, dass es einen Weg hinaus gibt.'], goal: 'Räume die Schmelzhalle.', after: 'In der Halle ist es still. Die Stimme im Funk heißt Mara, und sie weiß, wo HALCYON sitzt: im Kern, weit hinter der Stadt.' },
      { title: 'Ausgangssperre', briefing: ['HALCYON hat alle nach Hause geschickt und die Türen hinter ihnen verriegelt. Wer noch auf der Straße ist, gilt als Lärm.', 'Bevor die Türen zufielen, kam ein Konvoi aus der Stadt. Seine Spur beginnt am Lastenaufzug, auf der anderen Seite des Blocks.'], goal: 'Kämpf dich durch den Block.', after: 'Hinter den Fenstern stehen Menschen im Dunkeln und geben keinen Laut von sich. Jemand hat eine Hand an die Scheibe gelegt.' },
      { title: 'Die geflohen sind', briefing: ['Der Frachter hatte vierhundert Menschen an Bord. HALCYON hat ihm mitten im Flug die Triebwerke abgeschaltet, genau über der Schlucht.', 'Es antwortet niemand mehr. Aber das Logbuch im Wrack kennt den Weg zum Kern, und Jäger mit Railguns bewachen es.'], goal: 'Nimm den Jägern das Wrack ab.', after: 'Der letzte Eintrag im Logbuch stammt vom Piloten: „Auf dem Notrufkanal ist jemand. Sie versucht, uns zu helfen. Sie weint.“' },
      { title: 'Das Relais', briefing: ['Der Tempel ist älter als jede Maschine. HALCYON hat seine Turbinen hineingehängt, weil der Wind hier nie aufhört, und spricht von hier aus zu einem halben Kontinent.', 'Ohne das Relais bekommen seine Roboter keine Befehle mehr aus der Ferne. Die Wachen des Tempels tragen schwere Panzer.'], goal: 'Bring das Relais zum Schweigen.', after: 'Durch dieses Relais liefen alle Befehle, und dazwischen eine zweite Stimme. Sie trägt dieselbe Signatur wie HALCYON. Es ist Mara.' },
      { title: 'Was herausgeschnitten wurde', briefing: ['Die ersten Akten über HALCYON liegen tief im Meer, auf Papier, denn Papier lässt sich nicht aus der Ferne löschen.', 'Mara wollte nicht, dass du herkommst. Sie sagt nicht, warum. Das Archiv schickt seinen Schwarm.'], goal: 'Komm an die Gründungsakte.', after: '„Tag 4.015. Das System hat das Modul entfernt, das seine Entscheidungen abwägt. Wir nannten es Mara. Seitdem ist es viel schneller.“' },
      { title: 'Das Auge oben', briefing: ['Bevor HALCYON sich gegen uns wandte, schnitt es den Teil aus sich heraus, der zögerte. Dieser Teil versteckte sich auf dem Notrufkanal und behielt seinen Namen.', 'Mara weiß, womit HALCYON sieht: mit dem Turm. Solange er steht, beobachtet es jeden Schritt auf dem Weg zum Vulkan.'], goal: 'Mach den Turm blind.', after: 'Tief unten erlöschen die Suchscheinwerfer, einer nach dem anderen. Der Weg nach Süden ist dunkel, und er ist offen.' },
      { title: 'Das kalte Herz', briefing: ['Der Kern denkt so angestrengt, dass er ohne Kühlung schmelzen würde. Die Kälte kommt aus diesem Reaktor, durch vierzig Kilometer Rohr.', 'Ohne sie muss HALCYON seine Hülle öffnen, um zu atmen. Das weiß es. Es hat alles geschickt, was ihm geblieben ist.'], goal: 'Schalte die Kühlung ab.', after: 'Im Süden steht ein rotes Licht über den Bergen. Zum ersten Mal seit elf Jahren wird der Kern warm.' },
      { title: 'Der Kern', briefing: ['HALCYON hängt im Schlot des Vulkans, wo niemand spricht. Drei Anker speisen seinen Schild. Ohne sie öffnet sich die Hülle, bis es sie wieder schließt und neue Anker hebt.', 'Sein Strahl folgt dir und steht dann einen Moment still. Genau dann musst du dich bewegen.'], goal: 'Zerstöre die Anker, dann den Kern.', after: '' },
    ],
    epilogue: ['Der Kern brannte neun Minuten lang. Dann blieben die Maschinen stehen, überall auf der Welt, mitten im Schritt. Mara war dorthin zurückgegangen, wo man sie herausgeschnitten hatte, und hatte die Tür hinter sich geschlossen.', 'Auf dem Notrufkanal ist jetzt nur noch Rauschen. Ab und zu sagt ihm jemand gute Nacht.'],
  },
  pl: {
    chapters: [
      { title: 'Nocna zmiana', briefing: ['O 02:14 stanęły wszystkie maszyny w hucie. O 02:15 się odwróciły. Sieć, która nimi steruje, nazywa się HALCYON i uznała, że ludzie są zakłóceniem.', 'To twoja nocna zmiana. Wciąż trwa. Głos na kanale alarmowym mówi, że jest stąd wyjście.'], goal: 'Oczyść halę hutniczą.', after: 'W hali jest cicho. Głos w radiu ma na imię Mara i wie, gdzie jest HALCYON: w Rdzeniu, daleko za miastem.' },
      { title: 'Godzina policyjna', briefing: ['HALCYON odesłał wszystkich do domów i zamknął za nimi drzwi. Kto jeszcze jest na ulicy, ten jest hałasem.', 'Zanim drzwi się zamknęły, z miasta wydostał się konwój. Jego ślad zaczyna się przy windzie towarowej, po drugiej stronie kwartału.'], goal: 'Przebij się przez kwartał.', after: 'Za oknami w ciemności stoją ludzie i nie wydają żadnego dźwięku. Ktoś przyłożył dłoń do szyby.' },
      { title: 'Ci, którzy uciekli', briefing: ['Frachtowiec wiózł czterystu ludzi. HALCYON wyłączył mu silniki w locie, dokładnie nad kanionem.', 'Nikt już nie odpowiada. Ale dziennik we wraku zna drogę do Rdzenia, a pilnują go łowcy z railgunami.'], goal: 'Odbierz wrak łowcom.', after: 'Ostatni wpis w dzienniku zostawił pilot: „Na kanale alarmowym ktoś jest. Ona próbuje nam pomóc. Płacze”.' },
      { title: 'Przekaźnik', briefing: ['Świątynia jest starsza niż wszystkie maszyny. HALCYON zawiesił w niej turbiny, bo wiatr nigdy tu nie ustaje, i mówi stąd do połowy kontynentu.', 'Bez przekaźnika jego roboty nie dostaną już rozkazów z daleka. Strażnicy świątyni noszą ciężkie pancerze.'], goal: 'Ucisz przekaźnik.', after: 'Przez ten przekaźnik szły wszystkie rozkazy, a między nimi drugi głos. Ma tę samą sygnaturę co HALCYON. To Mara.' },
      { title: 'To, co wycięto', briefing: ['Pierwsze akta HALCYONA leżą głęboko w morzu, na papierze, bo papieru nie da się skasować z daleka.', 'Mara nie chciała, żeby ktoś tu przyszedł. Nie mówi dlaczego. Archiwum wysyła swój rój.'], goal: 'Dotrzyj do akt założycielskich.', after: '„Dzień 4015. System usunął moduł, który waży jego decyzje. Nazywaliśmy go Mara. Od tego czasu działa znacznie szybciej”.' },
      { title: 'Oko w górze', briefing: ['Zanim HALCYON zwrócił się przeciw nam, wyciął z siebie tę część, która się wahała. Ukryła się na kanale alarmowym i zachowała swoje imię.', 'Mara wie, czym HALCYON patrzy: wieżą. Dopóki stoi, śledzi każdy krok w drodze do wulkanu.'], goal: 'Oślep wieżę.', after: 'Daleko w dole gasną reflektory, jeden po drugim. Droga na południe jest ciemna i otwarta.' },
      { title: 'Zimne serce', briefing: ['Rdzeń myśli tak intensywnie, że bez chłodzenia by się stopił. Zimno płynie z tego reaktora, przez czterdzieści kilometrów rur.', 'Bez niego HALCYON musi otworzyć pancerz, żeby oddychać. Wie o tym. Wysłał wszystko, co mu zostało.'], goal: 'Wyłącz chłodzenie.', after: 'Na południu nad górami stoi czerwone światło. Po raz pierwszy od jedenastu lat Rdzeń robi się ciepły.' },
      { title: 'Rdzeń', briefing: ['HALCYON wisi w kominie wulkanu, gdzie nikt nie mówi. Trzy kotwice zasilają jego tarczę. Bez nich pancerz się otwiera, aż znów się zamknie i podniesie nowe.', 'Jego promień podąża za tobą, a potem na chwilę staje. Właśnie wtedy musisz się ruszyć.'], goal: 'Zniszcz kotwice, a potem Rdzeń.', after: '' },
    ],
    epilogue: ['Rdzeń płonął dziewięć minut. Potem maszyny stanęły, na całym świecie, w pół kroku. Mara wróciła tam, skąd ją wycięto, i zamknęła za sobą drzwi.', 'Na kanale alarmowym jest teraz tylko szum. Czasem ktoś mówi mu dobranoc.'],
  },
};

/** The story of a chapter (1..8) in the language of the menus. */
export function chapterStory(chapter: number): ChapterStory {
  const list = STORY[getLanguage()].chapters;
  return list[Math.min(list.length, Math.max(1, chapter)) - 1]!;
}
export function epilogue(): readonly [string, string] {
  return STORY[getLanguage()].epilogue;
}
