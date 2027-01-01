import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

process.env.TZ = "Europe/Amsterdam";
const lees = (bestand) => readFileSync(new URL(bestand, import.meta.url), "utf8");
const pagina = vm.createContext({ vind: () => ({}) });
vm.runInContext(lees("index.html").match(/const dagSleutel = .*/)[0] + "\n" + lees("spreek.js"), pagina);
const vrijdag = new Date(2027, 0, 1, 23, 5);
const hoort = (zin, tekst, deadline = null, nu = vrijdag) => assert.deepEqual({ ...pagina.leesOpdracht(zin, nu) }, { tekst, deadline }, zin);

test("haalt de opdracht weg en houdt de taak over", () => {
  for (const zin of ["zet in mijn taken morgen naar de gym", "Zet morgen naar de gym in mijn taken.", "voeg morgen naar de gym toe aan mijn takenlijst", "voeg toe aan mijn taken morgen naar de gym",
    "kun je morgen naar de gym in mijn taken zetten", "Hey Jarvis, zet even op mijn to-do lijst morgen naar de gym", "zet in mijn taken dat ik morgen naar de gym moet", "ik moet morgen naar de gym",
    "herinner me eraan dat ik morgen naar de gym moet gaan", "nieuwe taak morgen naar de gym", "morgen naar de gym"]) hoort(zin, "Naar de gym", "2027-01-02");
});
test("een taak die zelf met een werkwoord begint blijft heel", () => {
  hoort("zet de vuilnis buiten", "Zet de vuilnis buiten");
  hoort("maak huiswerk voor maandag", "Maak huiswerk", "2027-01-04");
  hoort("schrijf verslag", "Schrijf verslag");
});
test("rekent dagen uit", () => {
  hoort("bellen vandaag", "Bellen", "2027-01-01");
  hoort("overmorgen oma bellen", "Oma bellen", "2027-01-03");
  hoort("vrijdag sporten", "Sporten", "2027-01-08");
  hoort("volgende week dinsdag tandarts", "Tandarts", "2027-01-05");
  hoort("volgende week tandarts", "Tandarts", "2027-01-08");
  hoort("volgende week zondag eten", "Eten", "2027-01-10");
  hoort("over één week opzeggen", "Opzeggen", "2027-01-08");
  hoort("over 3 dagen opzeggen", "Opzeggen", "2027-01-04");
  hoort("verslag inleveren op dinsdag 12 januari", "Verslag inleveren", "2027-01-12");
  hoort("cadeau kopen voor 5 december", "Cadeau kopen", "2027-12-05");
  hoort("belasting 1 mei", "Belasting", "2028-05-01", new Date(2027, 5, 1));
  hoort("morgen sporten", "Sporten", "2027-03-28", new Date(2027, 2, 27, 23, 30)); // nacht van de zomertijd
});
test("houdt tijd en dagdeel in de tekst, want een taak heeft alleen een datum", () => {
  hoort("zet in mijn taken morgen om 18:00 naar de gym", "Om 18:00 naar de gym", "2027-01-02");
  hoort("morgenavond naar de gym", "Naar de gym (avond)", "2027-01-02");
  hoort("vanavond lezen", "Lezen (avond)", "2027-01-01");
  hoort("maandag avond lezen", "Lezen (avond)", "2027-01-04");
});
test("laat staan wat geen losse dag is", () => {
  hoort("elke maandag sporten", "Elke maandag sporten");
  hoort("leren voor de toets van maandag", "Leren voor de toets van maandag", "2027-01-04");
  hoort("zoek 31 februari op", "Zoek 31 februari op");
});
test("zonder taak komt er niets in de lijst", () => {
  for (const zin of ["", "zet in mijn taken", "zet in mijn taken morgen", "morgenavond"]) assert.equal(pagina.leesOpdracht(zin, vrijdag), null, zin);
});
// Eén dubbele const of let op het hoogste niveau en dat script laadt niet meer.
test("alle scripts van de pagina passen samen", () => {
  const los = [...lees("index.html").matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => code);
  const bestanden = ["mimir", "wedstrijden", "vandaag", "vrijetijd", "koppel", "spreek", "jarvis-brein", "jarvis-stem", "jarvis-waak", "jarvis"].map((naam) => lees(naam + ".js"));
  new vm.Script([...los, ...bestanden].join("\n;"));
});
