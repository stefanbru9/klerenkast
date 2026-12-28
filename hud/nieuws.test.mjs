import test from "node:test";
import assert from "node:assert/strict";
import { leesFeed, meng } from "./nieuws.mjs";

const item = (kop, link) => `<item><title>${kop}</title><link>${link}</link><pubDate>Mon, 28 Dec 2026 02:29:24 EST</pubDate></item>`;

test("leest CDATA en tekens, en laat rubrieken en onveilige links weg", () => {
  const xml = item("<![CDATA[A & B]]>", "<![CDATA[https://x.nl/1]]>") + item("Tom &amp; &#39;Jerry&#x27;", "https://x.nl/2")
    + item("Wekdienst 28/12: van alles", "https://x.nl/3") + item("28/12 in Nieuwsuur", "https://x.nl/4") + item("Koop dit - ADV", "https://x.nl/5") + item("Fout", "javascript:alert(1)");
  assert.deepEqual(leesFeed(xml, "S").map(({ kop }) => kop), ["A & B", "Tom & 'Jerry'"]);
  assert.equal(leesFeed(xml, "S")[0].tijd, Date.UTC(2026, 11, 28, 7, 29, 24));
});

test("mengt bronnen om en om en houdt van hetzelfde bericht er één over", () => {
  const maak = (bron, ...koppen) => koppen.map((kop, i) => ({ bron, kop, tijd: 100 - i }));
  const uit = meng([maak("A", "Hackers stelen paspoortnummers van hotelgasten", "Tweede bericht over fietsen", "Derde bericht over treinen"), maak("B", "Paspoortnummers hotelgasten gestolen door hackers", "Brand in centrum Breda")]);
  assert.deepEqual(uit.map(({ bron, kop }) => bron + " " + kop.split(" ")[0]), ["A Hackers", "A Tweede", "B Brand", "A Derde"]);
});
