// Draai met: node --test kledingkast.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const pagina = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const deel = (naam) => pagina.match(new RegExp(`// ===== js/${naam}\\.js =====([\\s\\S]*?)</script>`))[1];
const { Regels, Kijker, KLEUREN, SOORTNAMEN, VOORBEELDEN, kleurTekst, kleurenVan } = vm.runInThisContext(`(() => {${deel("gegevens")}${deel("kijker")}${deel("regels")} return { Regels, Kijker, KLEUREN, VOORBEELDEN, SOORTNAMEN: Kijker.SOORTNAMEN, kleurTekst, kleurenVan }; })()`);

let id = 0;
const stuk = (categorie, kleur, extra = {}) => ({ id: ++id, naam: `${kleur} ${categorie}`, categorie, kleur, warmte: "normaal", gelegenheden: ["casual"], ...extra });
const oordeel = (...stukken) => Regels.beoordeel(stukken, null, "casual");
const zegt = (uitkomst, tekst) => uitkomst.redenen.some((reden) => reden.tekst.includes(tekst));

test("het onderste deel van een trui telt voor de broek", () => {
  const broek = stuk("broek", "groen"), schoenen = stuk("schoenen", "wit");
  const past = oordeel(stuk("trui", "zwart", { vlakken: ["wit", "zwart", "groen"] }), broek, schoenen);
  const botst = oordeel(stuk("trui", "zwart", { vlakken: ["groen", "zwart", "rood"] }), broek, schoenen);
  assert.ok(zegt(past, "loopt mooi over"));
  assert.ok(zegt(botst, "onderkant"));
  assert.ok(past.punten > botst.punten);
});

test("kleding zonder vlakken blijft gewoon werken", () => {
  const trui = stuk("trui", "grijs");
  assert.equal(kleurTekst(trui), "grijs");
  assert.deepEqual(kleurenVan(trui), ["grijs"]);
  assert.equal(kleurTekst({ ...trui, vlakken: ["wit", "grijs", "navy"], accent: "rood" }), "boven wit, midden grijs, onder navy met rood");
});

test("van boven naar beneden: kleur komt terug, navy op zwart niet, winterjas op korte broek niet", () => {
  assert.ok(zegt(oordeel(stuk("top", "wit"), stuk("broek", "zwart"), stuk("schoenen", "wit")), "komt onderaan terug"));
  assert.ok(zegt(oordeel(stuk("top", "navy"), stuk("broek", "zwart"), stuk("schoenen", "grijs")), "vergissing"));
  const kort = stuk("broek", "beige", { warmte: "dun" });
  assert.ok(zegt(oordeel(stuk("top", "wit"), kort, stuk("schoenen", "grijs"), stuk("jas", "zwart", { warmte: "warm" })), "boven warm en onder dun"));
  assert.ok(!zegt(oordeel(stuk("top", "wit"), kort, stuk("schoenen", "grijs")), "boven warm"));
  assert.ok(zegt(oordeel(stuk("top", "wit"), kort, stuk("schoenen", "zwart", { naam: "Zwarte laarzen" })), "lage schoenen"));
});

// Een foto van 224 bij 224 met banen, en het masker dat precies om de trui ligt.
function trui(...banen) {
  const n = 224, data = new Uint8ClampedArray(n * n * 4), masker = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const p = y * n + x, binnen = x >= 40 && x < 184 && y >= 32 && y < 192;
    masker[p] = binnen ? 1 : 0;
    data.set([...(binnen ? banen[Math.floor((y - 32) / 160 * banen.length)] : [255, 255, 255]), 255], p * 4);
  }
  return [data, masker];
}
const WIT = [245, 245, 243], NAVY = [32, 44, 80], ROOD = [190, 40, 45];

test("de app ziet per deel een kleur, en alleen als die echt anders is", () => {
  assert.deepEqual(Kijker.kleurPerDeel(...trui(WIT, NAVY, ROOD), "navy"), ["wit", "navy", "rood"]);
  assert.equal(Kijker.kleurPerDeel(...trui(NAVY), "navy"), undefined);
});

test("het model helpt bij twijfel over de kleur, maar verzint geen kleur die er niet is", () => {
  const kleuren = Object.keys(KLEUREN), van = (kleur, kans) => kleuren.map((k) => (k === kleur ? kans : (1 - kans) / (kleuren.length - 1)));
  const donker = [{ kleur: "zwart", deel: 0.55 }, { kleur: "navy", deel: 0.4 }];
  assert.equal(Kijker.kiesKleuren(donker, van("navy", 0.9)).kleur, "navy");
  assert.equal(Kijker.kiesKleuren(donker, van("geel", 0.99)).kleur, "zwart");
});

test("bij twijfel vult de app geen soort in, maar geeft hij wel keuzes", () => {
  const kansen = (deel) => SOORTNAMEN.map((naam) => deel[naam] ?? 0);
  const zeker = Kijker.maakVoorstel(kansen({ hoodie: 0.7, vest: 0.25, jas: 0.05 }), { kleur: "grijs", print: "weinig" });
  assert.equal(zeker.velden.naam, "Grijze hoodie");
  assert.equal(zeker.velden.hals, "capuchon");
  assert.equal(zeker.velden.print, "weinig");
  assert.deepEqual(zeker.opties.map(({ soort }) => soort), ["hoodie", "vest", "jas"]);
  const twijfel = Kijker.maakVoorstel(kansen({ jas: 0.45, overhemd: 0.4, anders: 0.15 }), { kleur: "blauw" });
  assert.equal(twijfel.velden.categorie, undefined);
  assert.equal(twijfel.opties[1].velden.naam, "Blauw overhemd");
  assert.equal(Kijker.maakVoorstel(kansen({ pet: 1 })).velden.soort, "pet");
});

test("stijlscore: een kloppende basis is goed, een laag en structuur maken het beter, botsen maakt het slechter", () => {
  const top = stuk("top", "wit", { naam: "Wit T-shirt", pasvorm: "normaal", print: "geen" }), jeans = stuk("broek", "blauw", { naam: "Blauwe jeans", pasvorm: "normaal", print: "geen" });
  const sneakers = stuk("schoenen", "wit", { naam: "Witte sneakers" }), score = (...stukken) => Regels.stijl(stukken, "casual").score;
  const basis = score(top, jeans, sneakers);
  assert.ok(basis >= 70 && basis < 80, `basis is ${basis}`);
  const jas = stuk("jas", "bruin", { naam: "Bruine suède jas", print: "geen" });
  assert.ok(score(top, jeans, sneakers, jas) >= 80);
  assert.ok(score(top, { ...jeans, pasvorm: "strak" }, sneakers) < basis);
  assert.ok(score({ ...top, mankement: true }, jeans, sneakers) < basis);
  assert.ok(score({ ...top, kleur: "rood" }, { ...jeans, kleur: "groen" }, { ...sneakers, kleur: "geel" }) < 55);
  assert.ok(score(top, { ...jeans, naam: "Grijze joggingbroek" }, stuk("schoenen", "bruin", { naam: "Bruine leren schoenen" })) < 70);
  assert.equal(Regels.stijl([top, jeans], "casual"), null);
  assert.equal(Regels.stijl([top, jeans, sneakers], "sport"), null);

  const tip = Regels.stijlTip([top, jeans, sneakers], [top, jeans, sneakers, jas], null, "casual");
  assert.equal(tip.stuk, jas);
  assert.equal(score(...tip.stukken), basis + tip.winst);
  assert.equal(Regels.stijlTip([top, jeans, sneakers], [{ ...jas, inWas: "2027-01-01" }], null, "casual"), undefined);
  const warm = { gevoel: 25, regenkans: 0, regen: 0, wind: 0 }; // een jas is dan te warm, dus geen tip
  assert.equal(Regels.stijlTip([top, jeans, sneakers], [jas], warm, "casual"), undefined);
});

test("bij elke voorbeeldoutfit blijft elk deel tussen 0 en 25", () => {
  for (const gelegenheid of ["casual", "school", "netjes"]) {
    const { outfits } = Regels.stelVoor({ kleding: VOORBEELDEN.map((voorbeeld, i) => ({ ...voorbeeld, id: 1000 + i })), weer: { gevoel: 5, regenkans: 0, regen: 0, wind: 0 }, gelegenheid, aantal: 5 });
    assert.ok(outfits.length);
    for (const { stukken } of outfits) {
      const { score, delen } = Regels.stijl(stukken, gelegenheid);
      assert.equal(score, delen.reduce((som, deel) => som + deel.punten, 0));
      assert.ok(delen.every(({ punten }) => Number.isFinite(punten) && punten >= 0 && punten <= 25));
    }
  }
});

test("koppeling: niets raakt kwijt als twee apparaten hun kleding samenvoegen", () => {
  const { voegSamen } = vm.runInThisContext(`(() => {${deel("koppeling")} return Koppeling; })()`);
  const a = { naam: "a" }, b = { naam: "b" }, c = { naam: "c" }, a2 = { naam: "a2" }, a3 = { naam: "a3" };
  assert.deepEqual(voegSamen({}, { a }, { b }), { a, b }, "de eerste keer komt alles bij elkaar");
  assert.deepEqual(voegSamen({ a, b }, { a, b }, { a }), { a }, "daar weggegooid");
  assert.deepEqual(voegSamen({ a, b }, { b }, { a, b, c }), { b, c }, "hier weggegooid, daar iets nieuws");
  assert.deepEqual(voegSamen({ a, b }, { b }, { a: a2, b }), { a: a2, b }, "een wijziging wint van weggooien");
  assert.deepEqual(voegSamen({ a }, { a: a2 }, { a: a3 }), { a: a2 }, "op beide veranderd: dit apparaat wint");
  assert.deepEqual(voegSamen({ a, b }, {}, { a, b }), { a, b }, "een gewiste kast gooit niets weg op het andere apparaat");
  assert.deepEqual(voegSamen({ a: { naam: "a", x: 1 } }, { a: { x: 1, naam: "a", leeg: null } }, { a: a2 }), { a: a2 }, "een lege waarde of andere volgorde is geen wijziging");
});
