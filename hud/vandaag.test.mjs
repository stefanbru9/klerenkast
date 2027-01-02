import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

process.env.TZ = "Europe/Amsterdam";
const lees = (bestand) => readFileSync(new URL(bestand, import.meta.url), "utf8"), html = lees("index.html");
const pagina = vm.createContext({});
// De hulpjes komen uit de pagina zelf, zodat de proef niet op een eigen kopie draait.
for (const stuk of [/const klokTijd = .*/, /const datumDeel = .*/, /const dagSleutel = .*/, /const dagNaam = [\s\S]*?\n};/]) vm.runInContext(html.match(stuk)[0], pagina);
vm.runInContext("const leesJson = () => null;" + lees("beurs.js"), pagina);
vm.runInContext(lees("vandaag.js") + "\nvar isHatewatch = ({ clubs }) => clubs.includes('Barcelona');", pagina);
const om = (dag, uur, min = 0) => new Date(2027, 0, dag, uur, min).getTime();
const telt = (gegevens) => JSON.parse(JSON.stringify(pagina.watTelt(gegevens)));
const les = (titel, start, eind, heleDag = false) => ({ titel, plek: "", start, eind, heleDag });
const taak = (tekst, deadline, klaar = null) => ({ tekst, deadline, klaar });

test("zonder gegevens telt er niets", () => assert.deepEqual(telt({ nu: om(5, 9) }), []));

test("kiest de eerstvolgende afspraak en waarschuwt een half uur van tevoren", () => {
  const agenda = [les("Voorbij", om(5, 7), om(5, 8)), les("Vakantie", om(5, 0), om(6, 0), true), les("College", om(5, 9, 20), om(5, 11)), les("Later", om(5, 15), om(5, 16))];
  assert.deepEqual(telt({ nu: om(5, 9), agenda }), [{ soort: "agenda", tekst: "College", uitleg: "over 20 min", let: true }]);
  assert.equal(telt({ nu: om(5, 10), agenda })[0].uitleg, "nu, tot 11:00");
  assert.equal(telt({ nu: om(5, 12), agenda })[0].uitleg, "15:00");
  assert.equal(telt({ nu: om(5, 17), agenda })[0].uitleg, "vandaag, hele dag");
});

test("een nieuwe afspraak gaat voor een die al loopt", () => {
  assert.equal(telt({ nu: om(5, 9), agenda: [les("Loopt", om(5, 8), om(5, 12)), les("Zo", om(5, 9, 45), om(5, 11))] })[0].tekst, "Zo");
});

test("'s avonds telt morgenochtend mee, morgenmiddag niet", () => {
  const agenda = [les("Vroeg", om(6, 8, 45), om(6, 10))];
  assert.equal(telt({ nu: om(5, 22), agenda })[0].uitleg, "morgen 08:45");
  assert.deepEqual(telt({ nu: om(5, 10), agenda }), []);
});

test("taken: te laat eerst, zonder deadline of afgevinkt telt niet", () => {
  const taken = [taak("Morgen", "2027-01-06"), taak("Nu", "2027-01-05"), taak("Laat", "2027-01-03"), taak("Ooit", null), taak("Klaar", "2027-01-02", "2027-01-05")];
  assert.deepEqual(telt({ nu: om(5, 9), taken }), [{ soort: "taken", tekst: "Laat", let: true, uitleg: "te laat, en nog 1" }]);
  assert.equal(telt({ nu: om(5, 9), taken: [taken[0]] })[0].uitleg, "morgen af");
});

test("neerslag telt vanaf 60 procent en niet midden in de nacht", () => {
  const uren = [[2, 90], [9, 30], [14, 70]].map(([uur, kans]) => ({ tijd: om(5, uur), kans }));
  assert.equal(telt({ nu: om(5, 1), uren })[0]?.tekst, undefined);
  assert.equal(telt({ nu: om(5, 8), uren })[0].tekst, "Grote kans op neerslag vanaf 14:00");
  assert.equal(telt({ nu: om(5, 14, 30), uren })[0].tekst, "Nu grote kans op neerslag");
});

test("nooit meer dan drie, en je eigen club gaat voor de hatewatch", () => {
  const duel = (thuis, club, uur) => ({ clubs: [club], start: om(5, uur), tijdVast: true, thuis: { naam: thuis }, uit: { naam: "X" } });
  const voetbal = [duel("Barcelona", "Barcelona", 18), duel("PSV", "PSV", 20)];
  assert.equal(telt({ nu: om(5, 9), voetbal })[0].tekst, "PSV tegen X");
  const alles = { nu: om(5, 9), voetbal, agenda: [les("A", om(5, 10), om(5, 11))], taken: [taak("B", "2027-01-05")], uren: [{ tijd: om(5, 12), kans: 80 }] };
  assert.deepEqual(telt(alles).map(({ soort }) => soort), ["agenda", "taken", "weervak"]);
  const beurs = { waarde: 510, winst: 10, deel: .02, dag: -2 };
  assert.deepEqual(telt({ ...alles, beurs }).map(({ soort }) => soort), ["agenda", "taken", "weervak", "nieuws/beurs"]);
});

test("elk bestand dat de kopie voor zonder internet nodig heeft, bestaat, en elk script van de pagina zit erin", () => {
  const lijst = JSON.parse(lees("sw.js").match(/PAGINA = (\[.*\])/)[1]);
  for (const bestand of lijst.slice(1)) assert.ok(existsSync(new URL(bestand, import.meta.url)), bestand);
  for (const [, bestand] of html.matchAll(/<script src="([^"]+)"/g)) assert.ok(lijst.includes(bestand), bestand);
});

test("de kledingkast heeft ook alles voor zonder internet", () => {
  const lijst = JSON.parse(lees("../sw.js").match(/PAGINA = (\[.*\])/)[1]);
  for (const bestand of [...lijst.slice(1), "hud/sw-basis.js"]) assert.ok(existsSync(new URL("../" + bestand, import.meta.url)), bestand);
});
