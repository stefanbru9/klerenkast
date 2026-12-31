import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const pagina = vm.createContext({ Intl, URL, window: {} });
for (const bestand of ["jarvis-brein.js", "jarvis-stem.js", "jarvis-waak.js"]) vm.runInContext(readFileSync(new URL(bestand, import.meta.url), "utf8"), pagina);
const gewoon = (waarde) => JSON.parse(JSON.stringify(waarde)); // objecten uit een andere context zijn anders nooit gelijk

test("haalt het onderwerp uit een gesproken vraag", () => {
  for (const [vraag, zoek] of [["Who is Batman?", "Batman"], ["hey Jarvis, what can you tell me about Bruce Wayne", "Bruce Wayne"], ["Jarvis who is Batman really", "Batman"], ["who Batman really is", "Batman"], ["what is a black hole", "black hole"],
    ["Can you explain quantum mechanics?", "quantum mechanics"], ["tell me who Batman is", "Batman"], ["wie is Max Verstappen?", "Max Verstappen"], ["The Who", "Who"], ["Batman", "Batman"], ["what's NATO", "NATO"], ["?", ""]])
    assert.equal(pagina.onderwerp(vraag), zoek);
});

test("splitst niet na voorletters en afkortingen", () => {
  assert.deepEqual([...pagina.zinnen("J. Robert Oppenheimer was a physicist. He met Dr. Smith. It ended.")], ["J. Robert Oppenheimer was a physicist.", "He met Dr. Smith.", "It ended."]);
});

test("leest haakjes niet voor, ook niet in elkaar", () => {
  assert.equal(pagina.spreektekst("Bob Kane (born Robert (Kahn); 1915) drew it [sic]."), "Bob Kane drew it.");
});

test("panelen met foto gaan voor, in de volgorde van het artikel", () => {
  const rest = ["a", "b", "c", "d", "e", "f", "g"].map((naam, i) => ({ naam, beeld: i % 2 ? "x" : null }));
  const [nu, later] = pagina.volgende(rest);
  assert.deepEqual([...nu].map(({ naam }) => naam), ["a", "b", "c", "d", "f"]);
  assert.deepEqual([...later].map(({ naam }) => naam), ["e", "g"]);
});

test("kiest een Britse mannenstem, tenzij je zelf koos", () => {
  const stemmen = [["Google US English", "en-US"], ["Google UK English Female", "en-GB"], ["Google UK English Male", "en-GB"]].map(([name, lang]) => ({ name, lang, voiceURI: name }));
  assert.equal(pagina.kiesStem(stemmen, null).name, "Google UK English Male");
  assert.equal(pagina.kiesStem(stemmen, "Google US English").name, "Google US English");
  assert.equal(pagina.kiesStem([], null), undefined);
});

const eiffel = {
  hoofd: { naam: "Eiffel Tower", tekst: ["The Eiffel Tower is a lattice tower."], beeld: null },
  feiten: [{ groep: "General information", kop: "Location", waarde: "Paris, France" }, { groep: "Height", kop: "Architectural", waarde: "330 m (1,083 ft)" }],
  alles: ["The Eiffel Tower is a lattice tower.", "It was painted brown in 1968 by hand.", "Nearly six million people visited the tower in 2022."],
};
test("geeft een direct antwoord uit de feiten of uit de best passende zin", () => {
  assert.equal(pagina.kiesAntwoord("How tall is the Eiffel Tower?", eiffel).tekst[0], "The height of the Eiffel Tower is 330 m.");
  assert.equal(pagina.kiesAntwoord("Where is the Eiffel Tower?", eiffel).tekst[0], "The location of the Eiffel Tower is Paris, France.");
  assert.equal(pagina.kiesAntwoord("How many people visited the Eiffel Tower?", eiffel).tekst[0], "Nearly six million people visited the tower in 2022.");
  assert.equal(pagina.kiesAntwoord("Tell me about the Eiffel Tower", eiffel), null);
  assert.equal(pagina.kiesAntwoord("Who is the Eiffel Tower dating?", eiffel), null); // niets goeds gevonden: geen onzin zeggen
});

const nu = new Date("2026-12-31T09:05:00");
const eigen = { nu, weer: { plaats: "Breda", current: { temperature_2m: 4.4, weather_code: 3 }, daily: { temperature_2m_min: [1, 2], temperature_2m_max: [6, 9], precipitation_probability_max: [60, 10], weather_code: [3, 61] } },
  gezondheid: null, agenda: null, taken: [{ tekst: "Verslag", deadline: "2026-12-31" }, { tekst: "Oud", klaar: true }], koppen: null, wedstrijden: { voetbal: [{ start: +nu + 864e5, tijdVast: true, clubs: ["PSV"], thuis: { naam: "PSV" }, uit: { naam: "Ajax" } }] } };
test("vragen over je eigen gegevens beantwoordt de HUD zelf, de rest niet", () => {
  const zeg = (vraag) => gewoon(pagina.vraagHud(vraag, eigen))?.flatMap(({ tekst }) => tekst).join(" ");
  assert.match(zeg("Good morning, Jarvis"), /^Good morning\. It is 9:05 on .*Breda.*one open task, and one needs/);
  assert.match(zeg("Jarvis, will it rain?"), /60 percent chance of rain\. I would take a coat/);
  assert.match(zeg("What is the weather tomorrow?"), /Tomorrow.* 2 to 9 degrees.* 10 percent/);
  assert.match(zeg("when does PSV play"), /PSV play Ajax tomorrow at/);
  assert.match(zeg("How did I sleep?"), /not linked/);
  for (const vraag of ["What is the weather in Paris?", "Who is Batman?", "What is sleep?", "Who invented the calendar?", "How is my friend Batman?"]) assert.equal(zeg(vraag), undefined, vraag);
});

test("leest platen uit een AI-antwoord dat nog binnenkomt", () => {
  const half = "# Batman | Batman\nHe is a hero. He lives in Go";
  assert.deepEqual(gewoon(pagina.leesPlaten("# Bat", false)), []);
  assert.deepEqual(gewoon(pagina.leesPlaten(half, false)), [{ naam: "Batman", artikel: "Batman", tekst: ["He is a hero."] }]);
  assert.deepEqual(gewoon(pagina.leesPlaten(`${half}tham.\n# Joker | -\nHis **enemy**.`, true)), [{ naam: "Batman", artikel: "Batman", tekst: ["He is a hero.", "He lives in Gotham."] }, { naam: "Joker", artikel: "", tekst: ["His enemy."] }]);
  assert.deepEqual(gewoon(pagina.leesPlaten("Good evening.", true)), [{ naam: "Jarvis", artikel: "", tekst: ["Good evening."] }]);
});

test("wordt alleen wakker van zijn naam na een groet", () => {
  for (const [gehoord, vraag] of [["hey Jarvis who is Batman", "who is Batman"], ["blah blah. Hey, Jarvis, what time is it?", "what time is it?"], ["hey Jarvis", ""], ["good morning Jarvis", "good morning"],
    ["hey jarvis no wait hey jarvis who is Robin", "who is Robin"], ["I like Jarvis from Iron Man", null], ["hey you", null], ["they jarvis", null]])
    assert.equal(pagina.naWekwoord(gehoord), vraag, gehoord);
  assert.equal(pagina.voegSpraak(["hey", "hey Jarvis", "hey Jarvis who is", "Hey Jarvis who is Batman"]), "Hey Jarvis who is Batman");
  assert.equal(pagina.voegSpraak(["hey Jarvis", " who is Batman"]), "hey Jarvis who is Batman");
});

test("schrijft uit wat een stem verkeerd zegt", () => {
  for (const [zin, klank] of [["He was No.1 and No. 2, then #3.", "He was number 1 and number 2, then number 3."], ["It is 330 m tall, 50 km/h & 20% off.", "It is 330 metres tall, 50 kilometres per hour and 20 percent off."],
    ["World War II (1939–1945) ended.", "World War two ended."], ["From 1939–45, vs. Dr. No.", "From 1939 to 45, versus Doctor No."], ["Queen Elizabeth II and Rocky II", "Queen Elizabeth the second and Rocky two"], ["It was 21 °C on 2026-12-31.", "It was 21 degrees Celsius on 2026-12-31."],
    ["Malcolm X met John V. Smith.", "Malcolm X met John V. Smith."], ["No. That is it.", "No. That is it."], ["I am in 5 minutes there", "I am in 5 minutes there"]])
    assert.equal(pagina.spreektekst(zin), klank);
});

const bale = { hoofd: { naam: "Christian Bale", tekst: ["Christian Bale is an English actor."], vol: ["Christian Bale is an English actor."], beeld: null },
  feiten: [{ groep: "", kop: "Born", waarde: "Christian Charles Philip Bale (1974-01-30) 30 January 1974 (age 52), Haverfordwest, Wales" }, { groep: "", kop: "Spouse", waarde: "Sibi Blažić (m. 2000)" }],
  alles: ["Christian Bale is an English actor.", "He won an Academy Award for The Fighter in 2011."], rest: [{ naam: "Early life", vol: ["He was a child."] }, { naam: "Awards", vol: ["Many."] }] };
test("je kunt doorvragen over het vorige antwoord", () => {
  for (const vraag of ["How old is he?", "and his wife", "what about Robin", "why?", "Who is his wife?", "When did they meet?"]) assert.ok(pagina.isVervolg(vraag), vraag);
  for (const vraag of ["Who is Robin?", "How tall is the Eiffel Tower?", "What is a black hole?"]) assert.ok(!pagina.isVervolg(vraag), vraag);
  const zeg = (vraag) => pagina.kiesAntwoord(pagina.metNaam(vraag, "Christian Bale"), bale)?.tekst[0];
  assert.equal(zeg("How old is he?"), "Christian Bale is 52 years old.");
  assert.equal(zeg("Where was he born?"), "Christian Bale was born in Haverfordwest, Wales.");
  assert.equal(zeg("Who is his wife?"), "The spouse of Christian Bale is Sibi Blažić.");
  assert.equal(pagina.zoekDeel("tell me about his early life", bale).naam, "Early life");
  assert.equal(pagina.zoekDeel("who is he?", bale), undefined);
});

test("stelt daarna een logische vraag waar hij het antwoord op heeft, en nooit twee keer dezelfde", () => {
  const vragen = [], artikel = { ...bale, hoofd: { ...bale.hoofd }, rest: bale.rest.map((deel) => ({ ...deel })) };
  for (let i = 0, label = "born"; i < 5; i++) { const aanbod = pagina.kiesAanbod(artikel, label); if (!aanbod) break; vragen.push(aanbod.zin); if (aanbod.deel) aanbod.deel.gehad = true; label = aanbod.direct?.label; }
  assert.deepEqual(vragen, ["Would you like to know who they married?", "Shall I give you a short summary of Christian Bale?", "Shall we look at Early life next?"]);
});

test("vat samen in plaats van alles voor te lezen", () => {
  const tekst = ["The tower is a lattice tower in Paris.", "This was unusual.", "It was built by the company of Gustave Eiffel for the World's Fair, which was held in 1889 to celebrate a hundred years since the start of the French Revolution in Paris.", "Pigeons like the tower a lot in general.", "The tower in Paris was criticised by artists."];
  const kort = gewoon(pagina.vatSamen(tekst, [...tekst, "The tower was built for the fair in Paris by Eiffel."]));
  assert.equal(kort.length, 3);
  assert.equal(kort[0], tekst[0]);
  assert.ok(kort.includes("It was built by the company of Gustave Eiffel for the World's Fair."));
});

test("houdt bij wat de microfoon ook gehoord kan hebben", () => {
  const deel = (...tekst) => tekst.map((transcript) => ({ transcript }));
  assert.deepEqual(gewoon(pagina.varianten([deel("who is", "who's"), deel(" bad man", " Batman")])), ["who is bad man", "who is Batman", "who's bad man"]);
  assert.equal(pagina.naWekwoord("hey jar vis what time is it"), "what time is it");
});

test("let op het soort vraag: wie, wanneer, waarom, hoeveel en waar", () => {
  const land = {
    hoofd: { naam: "Freedonia", tekst: ["Freedonia is a country."], beeld: null }, rest: [{ naam: "Death" }, { naam: "Childhood and education" }, { naam: "Freedonia Square" }],
    feiten: [["Capital", "Glory"], ["Official languages", "English, Dutch"], ["Founder", "Rufus"], ["Founded", "4 July 1933"], ["Children", "3"], ["Known for", "Ducks, Soup"], ["Died", "4 July 1950, Glory"]].map(([kop, waarde]) => ({ groep: "", kop, waarde })),
    alles: ["Freedonia is a country.", "Of these, some use the sea.", "It has 12 islands.", "The national sport is croquet.", "Freedonia was named after a song.", "Its name is short."],
  };
  for (const [vraag, antwoord] of [["what is the capital", "The capital of Freedonia is Glory."], ["what language do they speak", "The official languages of Freedonia are English and Dutch."], ["who founded it", "The founder of Freedonia is Rufus."],
    ["when was it founded", "Freedonia was founded on 4 July 1933."], ["how many children did he have", "The number of children of Freedonia is 3."], ["what is he known for", "Freedonia is best known for Ducks and Soup."], ["when did he die", "Freedonia died on 4 July 1950, in Glory."],
    ["how many islands does it have", "It has 12 islands."], ["why is it called that", "Freedonia was named after a song."], ["what is the national sport", "The national sport is croquet."], ["what is the national anthem", undefined], ["how many cities does it have", undefined], ["who uses the sea", undefined]])
    assert.equal(pagina.kiesAntwoord(vraag, land)?.tekst[0], antwoord, vraag);
  assert.equal(pagina.zoekDeel("how did he die", land)?.naam, "Death");
  for (const vraag of ["how many children did he have", "what does Freedonia do"]) assert.equal(pagina.zoekDeel(vraag, land), undefined, vraag);
});

test("een losse vraag zonder naam gaat over het vorige onderwerp", () => {
  for (const vraag of ["what is the capital", "how tall", "when", "who is behind it", "give me an example"]) assert.equal(pagina.isVervolg(vraag), true, vraag);
  for (const vraag of ["what is the capital of France", "who is Robin", "what is a volcano"]) assert.equal(pagina.isVervolg(vraag), false, vraag);
});

test("houdt van een zin met een formule alleen het leesbare stuk over", () => {
  assert.equal(pagina.zonderFormule("A Hermitian matrix is a square matrix equal to its transpose, that is, \u2060 for all rows."), "A Hermitian matrix is a square matrix equal to its transpose.");
  assert.equal(pagina.zonderFormule("Here \u2060 is real."), "");
});

test("de AI krijgt de feiten en de zinnen uit het artikel die bij de vraag horen", () => {
  const artikel = { hoofd: { naam: "Batman" }, feiten: [{ groep: "Publication", kop: "First appearance", waarde: "May 1939" }], rest: [{ naam: "Enemies", vol: ["The Joker is his greatest enemy."] }],
    alles: ["Batman is a superhero.", "His parents were killed in an alley.", "The Joker is his greatest enemy."] };
  const over = (vraag) => pagina.uitArtikel(vraag, artikel);
  assert.match(over("what happened to his parents"), /Publication, First appearance: May 1939[^]*passages[^]*\nHis parents were killed in an alley\.$/);
  assert.match(over("tell me about his enemies"), /\nThe Joker is his greatest enemy\.$/);
  assert.doesNotMatch(over("who is Batman"), /passages/);
});

test("yes gaat over de vraag die Jarvis net stelde", () => {
  assert.deepEqual(gewoon(pagina.overWat("yes", "# Batman | Batman\nHe is a hero. Shall I tell you how the Joker became his enemy?", "Batman")), { vraag: "Shall I tell you how the Joker became his enemy?", zoek: "Joker Batman" });
  assert.deepEqual(gewoon(pagina.overWat("yes", "Good evening.", "Batman")), { vraag: "yes", zoek: "Batman" });
});
