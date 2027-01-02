import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const pagina = vm.createContext({});
vm.runInContext(readFileSync(new URL("beurs.js", import.meta.url), "utf8") + "\nvar proef = { tekort, leesReeks };", pagina);
const gewoon = (iets) => JSON.parse(JSON.stringify(iets));
const post = (fonds, datum, aantal, bedrag) => ({ fonds, datum, aantal, bedrag });
const stand = (bezit, koersen, dag = "2027-01-08") => gewoon(pagina.beursStand(bezit, koersen, dag));
const fondsen = { ETF: { naam: "ETF", valuta: "EUR" }, US: { naam: "US", valuta: "USD" }, UK: { naam: "UK", valuta: "GBX" } };
const koersen = {
  ETF: { reeks: [["2027-01-05", 100], ["2027-01-06", 110], ["2027-01-07", 105]] },
  US: { reeks: [["2027-01-06", 200], ["2027-01-07", 220]] }, USD: { reeks: [["2027-01-05", .9], ["2027-01-07", .8]] },
  UK: { reeks: [["2027-01-07", 500]] }, GBP: { reeks: [["2027-01-07", 1.2]] },
};
const rond = (getal) => Math.round(getal * 100) / 100;

test("winst, percentage, laatste beursdag en verloop", () => {
  const uit = stand({ fondsen: { ETF: fondsen.ETF }, posten: [post("ETF", "2027-01-05", 2, 201)] }, koersen);
  assert.deepEqual([uit.waarde, uit.winst, rond(uit.deel * 100), uit.dag, uit.laatste], [210, 9, 4.48, -10, "2027-01-07"]);
  assert.deepEqual(uit.verloop.map(({ waarde }) => waarde), [-1, 19, 9]);
});

test("een bijkoop telt niet als winst op die dag", () => {
  const uit = stand({ fondsen: { ETF: fondsen.ETF }, posten: [post("ETF", "2027-01-05", 1, 100), post("ETF", "2027-01-07", 1, 105)] }, koersen);
  assert.deepEqual([uit.waarde, uit.winst, uit.dag], [210, 5, -5]);
});

test("verkopen met winst blijft meetellen, ook als je niets meer hebt", () => {
  const uit = stand({ fondsen: { ETF: fondsen.ETF }, posten: [post("ETF", "2027-01-05", 2, 200), post("ETF", "2027-01-06", -2, -220)] }, koersen);
  assert.deepEqual([uit.waarde, uit.winst, uit.deel], [0, 20, .1]);
});

test("dollars en Britse pence worden euro's, met de wisselkoers van die dag", () => {
  const op = (fonds, dag) => pagina.koersOp({ fondsen }, koersen, fonds, dag);
  assert.equal(rond(op("US", "2027-01-06")), 180);
  assert.equal(rond(op("US", "2027-01-08")), 176);
  assert.equal(rond(op("UK", "2027-01-08")), 6);
});

test("ontbreekt een koers, dan komt er geen half totaal", () => {
  assert.equal(stand({ fondsen, posten: [post("ETF", "2027-01-05", 1, 100), post("US", "2027-01-05", 1, 180)] }, { ETF: koersen.ETF }), null);
  assert.equal(stand({ fondsen: {}, posten: [] }, {}), null);
});

test("meer verkopen dan je op die dag had, kan niet", () => {
  assert.equal(pagina.proef.tekort([post("ETF", "2027-01-05", .1, 1), post("ETF", "2027-01-05", .2, 1), post("ETF", "2027-01-06", -.3, -1)], "ETF"), false);
  assert.equal(pagina.proef.tekort([post("ETF", "2027-01-06", 1, 1), post("ETF", "2027-01-05", -1, -1)], "ETF"), true);
});

test("leest de antwoorden van de koersbron", () => {
  assert.deepEqual(gewoon(pagina.proef.leesReeks({ "Time Series (Daily)": { "2027-01-07": { "4. close": "105.5000" }, "2027-01-06": { "4. close": "110.0000" } } })), [["2027-01-06", 110], ["2027-01-07", 105.5]]);
  assert.deepEqual(gewoon(pagina.proef.leesReeks({})), []);
});
