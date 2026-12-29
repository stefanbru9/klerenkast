import test from "node:test";
import assert from "node:assert/strict";
import { komend, leesAgenda } from "./evenementen.mjs";

const nu = "2026-12-29T20:00";
const item = (dates, extra) => ({ slug: "feest", title: "Feest", image: { url: "https://x.nl/f.webp" }, tags: [{ title: "Muziek" }], dates: dates.map(([from, until]) => ({ from: from + ":00+00:00", until: until && until + ":00+00:00" })), ...extra });

test("houdt alleen de komende twee weken over, in Nederlandse tijd", () => {
  const [feest] = komend([item([["2027-01-02T21:00", "2027-01-03T02:00"], ["2026-12-29T10:00", "2026-12-29T12:00"], ["2026-12-29T18:00", "2026-12-29T23:00"], ["2026-12-30T20:30"], ["2027-02-01T10:00"]])], nu);
  assert.deepEqual(feest.keren.map(({ van }) => van), ["2026-12-29T18:00", "2026-12-30T20:30", "2027-01-02T21:00"]);
  assert.deepEqual([feest.link, feest.soort, feest.doorlopend], ["https://www.explorebreda.com/nl/evenementen/feest", ["Muziek"], false]);
});

test("laat voorbije evenementen en vreemde links weg", () => {
  assert.deepEqual(komend([item([["2026-12-01T10:00"]]), item([["2026-12-30T10:00"]], { slug: "../weg" }), item([["2026-12-30T10:00"]], { dates: null })], nu), []);
});

test("bijna elke dag of dagen achter elkaar is doorlopend, elke week niet", () => {
  const [week, elkeDag, lang] = komend([
    item(["2026-12-16", "2026-12-23", "2026-12-30", "2027-01-06"].map((dag) => [dag + "T20:00"])),
    item([20, 21, 22, 23, 27, 30].map((dag) => [`2026-12-${dag}T11:00`, `2026-12-${dag}T17:00`])),
    item([["2026-11-01T10:00", "2027-01-31T17:00"]]),
  ], nu);
  assert.deepEqual([week.doorlopend, elkeDag.doorlopend, lang.doorlopend], [false, true, true]);
});

test("meldt het als de site anders is opgebouwd", () => {
  assert.deepEqual(leesAgenda('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"page":{"items":[{"id":1}]}}}}</script>'), [{ id: 1 }]);
  assert.throws(() => leesAgenda("<html></html>"), /anders opgebouwd/);
});
