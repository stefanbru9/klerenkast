import test from "node:test";
import assert from "node:assert/strict";
import { leesVoetbal, voegSamen, leesTennis } from "./wedstrijden.mjs";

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
