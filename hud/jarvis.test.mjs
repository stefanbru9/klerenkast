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
  assert.equal(pagina.kiesAntwoord("How tall is the Eiffel Tower?", eiffel).tekst[0], "Height: 330 m (1,083 ft).");
  assert.equal(pagina.kiesAntwoord("Where is the Eiffel Tower?", eiffel).tekst[0], "Location: Paris, France.");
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
