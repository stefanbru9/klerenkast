import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// vrijetijd.js is een gewoon script in de pagina; hier krijgt het alleen de hulpjes die de rekenfuncties nodig hebben.
const pagina = vm.createContext({ URL, location: { href: "https://x.nl/hud/" }, Date, dagSleutel: (dag = new Date()) => dag.toLocaleDateString("sv-SE"), datumDeel: (dag, opties) => dag.toLocaleDateString("nl-NL", opties) });
vm.runInContext(readFileSync(new URL("vrijetijd.js", import.meta.url), "utf8"), pagina);
const claim = (tijd, precision, plekken, rank = "normal") => ({ rank, mainsnak: { datavalue: { value: { time: `+${tijd}T00:00:00Z`, precision } } }, qualifiers: plekken && { P291: plekken.map((id) => ({ datavalue: { value: { id } } })) } });
const kies = (...claims) => { const { datum, waar } = pagina.kiesDatum(claims, new Date("2026-12-29T12:00")); return [datum, waar]; };
const dagen = (nu, periode = "Dit weekend") => Array.from(pagina.periodeDagen(periode, new Date(nu + "T12:00")));

test("het weekend loopt van vrijdag tot en met zondag, ook over de jaarwisseling", () => {
  assert.deepEqual(dagen("2026-12-29"), ["2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.deepEqual(dagen("2027-01-01"), ["2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.deepEqual(dagen("2027-01-02"), ["2027-01-02", "2027-01-03"]);
  assert.deepEqual(dagen("2027-01-03"), ["2027-01-03"]);
  assert.equal(dagen("2026-12-29", "Komende 7 dagen").at(-1), "2027-01-04");
});

test("kiest de Nederlandse datum, dan wereldwijd, dan een land dichtbij", () => {
  assert.deepEqual(kies(claim("2026-06-09", 11, ["Q65"]), claim("2026-06-19", 11, ["Q30"]), claim("2026-06-18", 11, ["Q28", "Q55"])), ["2026-06-18", "Nederland"]);
  assert.deepEqual(kies(claim("2026-05-26", 11, ["Q13780930"], "deprecated"), claim("2026-11-19", 11, ["Q13780930"])), ["2026-11-19", "wereldwijd"]);
  assert.deepEqual(kies(claim("2208-02-17", 11, ["Q183"]), claim("2028-02-18", 11, ["Q183"])), ["2028-02-18", "Duitsland"]);
});

test("een halve datum blijft half, en binnen een jaar wint de precieze", () => {
  assert.deepEqual(kies(claim("2027-06-00", 10), claim("2027-00-00", 9)), ["2027-06", ""]);
  assert.deepEqual(kies(claim("2027-00-00", 9)), ["2027", ""]);
  assert.deepEqual(kies(), [null, ""]);
});

test("telt af in dagen", () => {
  const tel = (datum) => { const { tekst, klaar } = pagina.aftellen(datum, "2026-12-29"); return [tekst, klaar]; };
  assert.deepEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2027-01-08"].map(tel), [["nu uit", true], ["vandaag", true], ["morgen", false], ["nog 10 dagen", false]]);
  assert.deepEqual([null, "2027", "2026", "2025", "2027-06"].map(tel), [["geen datum", false], ["in 2027", false], ["in 2026", false], ["nu uit", true], ["juni 2027", false]]);
});

test("toont geen verzonnen tijd als de agenda er geen heeft", () => {
  assert.deepEqual([["2027-01-02T23:59", "2027-01-02T23:59"], ["2027-01-02T21:00", "2027-01-03T02:00"], ["2027-01-02T20:30", "2027-01-02T20:30"]].map(([van, tot]) => pagina.tijdVan({ van, tot })), ["hele dag", "21:00–02:00", "20:30"]);
});

test("toont tips om en om, zonder wat je afwees of al op je lijst hebt", () => {
  const items = ["Film a", "Film b", "Film c", "Serie d", "Game e"].map((naam) => ({ soort: naam.split(" ")[0], titel: naam.toUpperCase(), link: naam }));
  assert.deepEqual(Array.from(pagina.kiesTips(items, "Alles", ["Film a"], ["film c"]), ({ link }) => link), ["Film b", "Serie d", "Game e"]);
  assert.deepEqual(Array.from(pagina.kiesTips(items, "Film", [], []), ({ link }) => link), ["Film a", "Film b", "Film c"]);
});
