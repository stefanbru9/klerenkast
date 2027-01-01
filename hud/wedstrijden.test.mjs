import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { leesVoetbal, voegSamen, leesTennis, vorigeTop } from "./wedstrijden.mjs";

const status = (state, name = "STATUS_SCHEDULED") => ({ type: { state, name } });
const duel = (id, thuis, uit, stand = status("pre")) => ({ id, date: "2027-01-03T15:15Z", league: { name: "Spanish LALIGA" }, competitions: [{ status: stand, timeValid: true, competitors: [
  { homeAway: "away", team: { displayName: uit } }, { homeAway: "home", team: { displayName: thuis, logos: [{ href: "https://x.nl/l.png" }] } }] }] });

test("voetbal: thuis en uit kloppen, afgelast valt weg, een onderling duel staat er één keer in", () => {
  const events = [duel("1", "Real Madrid", "Barcelona"), duel("2", "PSV Eindhoven", "Ajax", status("pre", "STATUS_POSTPONED")), duel("3", "PSV Eindhoven", "Ajax", status("post", "STATUS_FULL_TIME"))];
  const uit = voegSamen([...leesVoetbal(events, "Real Madrid"), ...leesVoetbal(events.slice(0, 1), "Barcelona")]);
  assert.deepEqual(uit, [{ id: "1", clubs: ["Real Madrid", "Barcelona"], start: Date.UTC(2027, 0, 3, 15, 15), tijdVast: true, competitie: "La Liga", thuis: { naam: "Real Madrid", logo: "https://x.nl/l.png" }, uit: { naam: "Barcelona", logo: null } }]);
  assert.deepEqual(leesVoetbal(undefined, "PSV"), []);
});

test("tennis: alleen duels met een speler uit de top, en een toernooi zonder loting apart", () => {
  const partij = (id, namen, stand = status("pre")) => ({ id, date: "2027-01-04T05:00Z", timeValid: false, status: stand, round: { displayName: "Round of 16" }, competitors: namen.map(([nr, naam]) => ({ id: nr, athlete: { displayName: naam } })) });
  const toernooi = (name, competitions, slug = "mens-singles") => ({ name, date: "2027-01-03T05:00Z", groupings: [{ grouping: { slug }, competitions }] });
  const { wedstrijden, toernooien } = leesTennis([
    toernooi("Brisbane presented by ANZ", [partij("1", [["50", "Buiten Top"], ["7", "Jannik Sinner"]]), partij("2", [["50", "Buiten Top"], ["51", "Ook Buiten"]]), partij("3", [["7", "Jannik Sinner"], ["-1", "TBD"]]), partij("4", [["7", "Jannik Sinner"], ["50", "Buiten Top"]], status("post", "STATUS_FINAL"))]),
    toernooi("Hong Kong", [partij("5", [["-1", "TBD"], ["-2", "TBD"]])]), toernooi("Alleen vrouwen", [partij("6", [["7", "X"]])], "womens-singles"),
  ], "ATP", { 7: 2 });
  assert.deepEqual(wedstrijden.map(({ id, toernooi: naam, ronde, spelers }) => [id, naam, ronde, spelers.map((een) => een.naam)]), [["1", "Brisbane", "laatste 16", ["Jannik Sinner", "Buiten Top"]], ["3", "Brisbane", "laatste 16", ["Jannik Sinner", null]]]);
  assert.deepEqual(toernooien, [{ tour: "ATP", naam: "Hong Kong", start: "2027-01-03" }]);
});

test("zonder nieuwe ranglijst telt de vorige, anders de plekken uit de vorige wedstrijden", () => {
  const tennis = [{ tour: "WTA", spelers: [{ naam: "Iga", rang: 2 }, { naam: null, rang: null }] }, { tour: "ATP", spelers: [{ naam: "Jannik", rang: 1 }] }];
  assert.deepEqual(vorigeTop({ tennis }, "WTA"), { Iga: 2 });
  assert.deepEqual(vorigeTop({ tennis, ranglijst: { WTA: { 5: 3 } } }, "WTA"), { 5: 3 });
  assert.deepEqual(vorigeTop({}, "ATP"), {});
  const duel = { id: "1", date: "2027-01-04T05:00Z", status: status("pre"), competitors: [{ id: "8", athlete: { displayName: "Iga" } }] };
  assert.equal(leesTennis([{ name: "X", date: "2027-01-03", groupings: [{ grouping: { slug: "womens-singles" }, competitions: [duel] }] }], "WTA", { Iga: 2 }).wedstrijden[0].spelers[0].rang, 2);
});

test("live: stand, minuut en rust bij voetbal, sets bij tennis, en geen stand bij een uitgesteld duel", async () => {
  const pagina = vm.createContext({});
  vm.runInContext(readFileSync(new URL("wedstrijden.js", import.meta.url), "utf8"), pagina);
  const voetbal = (id, state, name, [thuis, uit], extra = {}) => ({ id, competitions: [{ status: { displayClock: "67'", period: 2, type: { state, name, completed: name === "STATUS_FULL_TIME" } }, competitors: [{ homeAway: "home", score: thuis, ...extra }, { homeAway: "away", score: uit }] }] });
  const tennis = { groupings: [{ competitions: [{ id: "9", status: { period: 2, type: { state: "in", name: "STATUS_IN_PROGRESS" } }, competitors: [{ homeAway: "home", athlete: { displayName: "A" }, linescores: [{ value: 6 }, { value: 0 }] }, { homeAway: "away", athlete: { displayName: "B" }, linescores: [{ value: 3 }, { value: 2 }] }] }] }] };
  const uit = JSON.parse(JSON.stringify(pagina.leesLive([voetbal("1", "in", "STATUS_SECOND_HALF", ["0", "2"]), voetbal("2", "in", "STATUS_HALFTIME", ["3", "0"]), voetbal("3", "post", "STATUS_POSTPONED", ["0", "0"]), voetbal("4", "in", "STATUS_SHOOTOUT", ["1", "1"], { shootoutScore: 0 }), voetbal("5", "post", "STATUS_FULL_TIME", ["1", "0"]), tennis], 5)));
  assert.deepEqual(uit, {
    1: { staat: "in", tijd: "67'", punten: { home: "0", away: "2" }, gezien: 5 }, 2: { staat: "in", tijd: "rust", punten: { home: "3", away: "0" }, gezien: 5 },
    3: { staat: "post", tijd: "uitgesteld", punten: {}, gezien: 5 }, 4: { staat: "in", tijd: "strafschoppen", punten: { home: "1 (0)", away: "1" }, gezien: 5 },
    5: { staat: "post", tijd: "afgelopen", punten: { home: "1", away: "0" }, gezien: 5 }, 9: { staat: "in", tijd: "set 2", punten: { A: "6 0", B: "3 2" }, gezien: 5 },
  });
});
