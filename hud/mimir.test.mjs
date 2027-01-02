import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// mimir.js is een gewoon script in de pagina; hier krijgt het alleen de hulpjes die advies() nodig heeft.
const pagina = vm.createContext({ duur: (s) => s / 3600 + "u", klokTijd: () => "08:00", datumDeel: () => "zo 27 dec" });
vm.runInContext(readFileSync(new URL("mimir.js", import.meta.url), "utf8"), pagina);
const ernst = (gezondheid) => Array.from(pagina.advies(gezondheid, "2026-12-28"), (regel) => regel.ernst);
const nacht = (uren, datum = "2026-12-28") => [{ datum, slaap: uren * 3600 }];
const dagen = (...polsen) => polsen.map((rustpols) => ({ rustpols }));

test("goede dag: niets om op te letten", () => {
  assert.deepEqual(ernst({ slaap: nacht(7), batterij: { nu: 70 }, dagen: dagen(54, 50, 50), gisteren: { stappen: 8000, doel: 8000 } }), [0, 0, 0, 0]);
});
test("slechte dag: slaap, accu, rusthartslag en stappen", () => {
  assert.deepEqual(ernst({ slaap: nacht(5.9), batterij: { nu: 39 }, dagen: dagen(55, 50, null, 50), gisteren: { stappen: 0 } }), [2, 2, 1, 1]);
});
test("korte nacht of hoge rusthartslag met volle accu geeft geen advies voor een zware dag", () => {
  const regels = pagina.advies({ slaap: nacht(5), batterij: { nu: 90 } }, "2026-12-28");
  assert.match(regels[1].tekst, /te kort voor een zware dag/);
  assert.match(pagina.advies({ slaap: nacht(8), batterij: { nu: 90 }, dagen: dagen(58, 50) }, "2026-12-28")[1].tekst, /te hoog voor een zware dag/);
});
test("oude nacht wordt gemeld, ontbrekende metingen vallen weg", () => {
  assert.deepEqual(ernst({ slaap: nacht(6.5, "2026-12-27"), batterij: null, gisteren: null, dagen: dagen(50) }), [1, 1]);
  assert.deepEqual(ernst({ slaap: [], batterij: null, gisteren: null }), []);
});
test("een accu van gisteren geeft geen advies voor een zware dag, en lang geen cijfers wijst op de sleutel", () => {
  const regels = pagina.advies({ slaap: nacht(8), batterij: { nu: 90, tijd: Date.parse("2026-12-27T12:00Z") } }, "2026-12-28");
  assert.match(regels[1].tekst, /Nog geen Body Battery van vandaag/);
  assert.ok(!regels.some(({ tekst }) => tekst.includes("zware dag")));
  assert.match(pagina.oordeel({ slaap: nacht(8, "2026-12-24") }, "2026-12-28").tekst, /4 dagen achter/);
});
test("oordeel: zwaar, normaal, rustig, of eerst synchroniseren", () => {
  const ernst = (gezondheid) => pagina.oordeel(gezondheid, "2026-12-28").ernst, accu = (nu) => ({ nu });
  assert.equal(ernst({ slaap: nacht(8), batterij: accu(80), dagen: dagen(50, 50) }), 0);
  assert.equal(ernst({ slaap: nacht(8), batterij: accu(80), dagen: dagen(58, 50) }), 1);
  assert.equal(ernst({ slaap: nacht(8), batterij: accu(60) }), 1);
  assert.equal(ernst({ slaap: nacht(8), batterij: null }), 1);
  assert.equal(ernst({ slaap: nacht(5), batterij: accu(80) }), 2);
  assert.equal(ernst({ slaap: nacht(8), batterij: accu(80), hrv: { datum: "2026-12-28", nacht: 40, laag: 50 } }), 1);
  assert.match(pagina.oordeel({ slaap: nacht(5), kracht: [{ datum: "2026-12-28" }] }, "2026-12-28").tekst, /zit erop/);
  assert.match(pagina.oordeel({ slaap: nacht(8, "2026-12-27"), batterij: accu(80) }, "2026-12-28").tekst, /Synchroniseer/);
});
test("overlegtekst bevat cijfers, trainingen, schema en je vraag", () => {
  Object.assign(pagina, { SPORTEN: { tennis: "Tennis" } });
  vm.runInContext(`metingen = { slaap: [{ datum: "2026-12-28", slaap: 25200, score: null }], batterij: null, hrv: null, gisteren: { datum: "2026-12-27" }, activiteiten: [{ soort: "tennis_v2" }],
    dagen: [{ datum: "2026-12-28", rustpols: 52, stappen: null, batterij: 80 }], kracht: [{ datum: "2026-12-26", naam: "lower", minuten: 56, oefeningen: [{ oefening: "WEIGHTED_SQUAT", sets: 4, herhalingen: 36, kilo: 80 }, { oefening: "CALF_RAISE", sets: 2, herhalingen: 18, kilo: 60, reeksen: [{ keer: 10, kilo: 50 }, { keer: 8, kilo: 60 }] }] }] };
    schema = { naam: "Proef", dagen: [{ naam: "Lower", oefeningen: [{ naam: "Squat", sets: 4, garmin: ["WEIGHTED_SQUAT"] }] }] };`, pagina);
  const tekst = pagina.overlegTekst("Wat nu?");
  for (const stuk of ["rusthartslag 52, hoogste Body Battery 80", "Tennis", "Squat 4 sets, 36 herhalingen, hoogste 80 kg; Calf raise 10×50, 8×60", "Lower: Squat 4 sets", "Mijn vraag: Wat nu?"]) assert.ok(tekst.includes(stuk), stuk);
  assert.doesNotMatch(tekst, /undefined|null|NaN/);
});
test("aan de beurt en vorige keer: niet-herkende trainingen tellen niet mee bij vorige keer", () => {
  vm.runInContext(`schema = { dagen: [{ naam: "Upper", oefeningen: [{ garmin: ["ROW"] }, { garmin: ["BENCH_PRESS"] }] }, { naam: "Lower", oefeningen: [{ garmin: ["SQUAT"] }] }] };
    metingen = { kracht: [
      { datum: "2026-12-28", oefeningen: [{ oefening: "ROW", kilo: 5, sets: 1, herhalingen: 9 }, { oefening: "UNKNOWN" }] },
      { datum: "2026-12-26", oefeningen: [{ oefening: "SQUAT", kilo: 60, sets: 1, herhalingen: 8 }] },
      { datum: "2026-12-24", oefeningen: [{ oefening: "ROW", kilo: 50, sets: 1, herhalingen: 10, reeksen: [{ keer: 10, kilo: 50 }] }] }] };`, pagina);
  assert.equal(vm.runInContext("aanDeBeurt()", pagina), 1);
  assert.equal(vm.runInContext('vorigeKeer(["ROW"]).tekst', pagina), "10×50");
  assert.equal(vm.runInContext('vorigeKeer(["SQUAT"], metingen.kracht[1])', pagina), undefined);
  assert.equal(vm.runInContext('schemaDag({ oefeningen: [{ oefening: "PLANK" }] })', pagina), -1);
});
const proef = (code) => vm.runInContext(code, pagina);
test("record: pas vanaf de derde keer, en alleen zwaarder dan alles ervoor", () => {
  proef(`schema = null; metingen = { kracht: [70, 60, 70, 65, 50].map((kilo, i) => ({ datum: "2026-12-0" + (9 - i), oefeningen: [{ oefening: "ROW", kilo, sets: 1, volume: kilo }] })) };`);
  assert.deepEqual(Array.from(proef(`voortgang().Row`), ({ waarde, record }) => [waarde, record]), [[50, false], [65, false], [70, true], [60, false], [70, false]]);
});
test("record: ook meer herhalingen op een gewicht dat je al deed", () => {
  const dagen = [[[10, 40], [1, 100]], [[8, 80], [1, 100]], [[12, 40], [2, 100]], [[9, 80], [2, 100]], [[3, 90], [1, 100]], [[10, 80]]];
  Object.assign(pagina, { dagen: dagen.map((sets, i) => ({ datum: "2026-12-0" + (i + 1), oefeningen: [{ oefening: "ROW", kilo: sets.at(-1)[1], sets: sets.length, herhalingen: 9, reeksen: sets.map(([keer, kilo]) => ({ keer, kilo })) }] })).reverse() });
  proef("schema = null; metingen = { kracht: dagen };");
  // 12×40 is een opwarmset en 3×90 een gewicht dat nog nooit gedaan is.
  assert.deepEqual(Array.from(proef("voortgang().Row"), ({ record, prestatie }) => record && prestatie), [false, false, "2 herhalingen op 100 kg", "9 herhalingen op 80 kg", false, "10 herhalingen op 80 kg"]);
});
test("samenhang: volgorde telt, een uitschieter niet, en zonder verschil geen verband", () => {
  assert.equal(proef("samenhang([{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 900 }])"), 1);
  assert.equal(proef("samenhang([{ x: 1, y: 9 }, { x: 2, y: 8 }, { x: 3, y: 1 }])"), -1);
  assert.equal(proef("samenhang([{ x: 1, y: 5 }, { x: 2, y: 5 }])"), 0);
});
test("sessie: vergelijkt per set met je vorige keren", () => {
  const training = (datum, factor) => `{ datum: "${datum}", oefeningen: ["ROW", "SQUAT", "CURL"].map((oefening) => ({ oefening, kilo: 50, sets: 2, volume: ${factor} * 1000 })) }`;
  proef(`metingen = { kracht: [${training("2026-12-05", 1.1)}, ${training("2026-12-03", 1)}, ${training("2026-12-01", 1)}] };`);
  assert.deepEqual(Array.from(proef("sessies()"), ({ score }) => score && Math.round(score)), [null, null, 110]);
});
test("weekrapport: korte nachten, wisselende bedtijd, overgeslagen dag en te lange reeks", () => {
  const start = (dag, uur) => new Date(2026, 11, dag, uur).getTime();
  Object.assign(pagina, { nachten: [[21, 23, 8], [22, 23, 8], [23, 28, 5], [24, 23, 8]].map(([dag, uur, uren]) => ({ datum: "2026-12-" + dag, slaap: uren * 3600, start: start(dag - 1, uur) })) });
  proef(`schema = { dagen: [{ naam: "Upper", oefeningen: [{ naam: "Roeien", garmin: ["ROW"] }] }, { naam: "Lower", oefeningen: [{ naam: "Squat", garmin: ["SQUAT"] }] }] };
    metingen = { slaap: nachten, dagen: [], gisteren: null, hrv: null, kracht: [24, 23, 22, 21].map((dag) => ({ datum: "2026-12-" + dag, oefeningen: [{ oefening: "ROW", kilo: 50, sets: 1, volume: 500 }] })) };`);
  const { goed, beter, klaar } = proef('weekrapport("2026-12-21", "2026-12-29")');
  assert.equal(klaar, true);
  for (const stuk of [/1 nacht onder de 6 uur/, /tussen 23:00 en 04:00/, /sloeg lower over/, /4 dagen achter elkaar/]) assert.ok(beter.some((tekst) => stuk.test(tekst)), String(stuk));
  assert.ok(goed.some((tekst) => /4 krachttrainingen/.test(tekst)));
  assert.equal(proef('maandagVan("2026-12-27")'), "2026-12-21");
  assert.equal(proef('weekrapport("2026-12-28", "2026-12-29")').beter.length, 0);
});
test("doel: eerst herhalingen, dan gewicht, en een maximale test telt niet", () => {
  const set = (keer, kilo) => ({ keer, kilo });
  const doel = (...keren) => {
    Object.assign(pagina, { keren: keren.map((een, i) => ({ datum: "2026-12-0" + (9 - i), oefeningen: [{ oefening: "ROW", ...Array.isArray(een) ? { reeksen: een } : een }] })) });
    return proef('metingen = { kracht: keren }; (doelVan({ garmin: ["ROW"], doel: { van: 8, tot: 10, stap: 2.5 } })?.sets ?? []).map(setTekst).join(" ")');
  };
  assert.equal(doel([set(10, 40), set(8, 60), set(7, 60)]), "10×40 9×60 8×60");
  assert.equal(doel([set(10, 40), set(10, 60), set(8, 60)]), "10×40 10×60 9×60"); // pas zwaarder als alle sets op dat gewicht 10 halen
  assert.equal(doel([set(10, 40), set(10, 60), set(12, 60)]), "10×40 8×62,5 8×62,5");
  assert.equal(doel([set(10, 40), set(10, 60), set(10, 60), set(5, 70)]), "10×40 8×62,5 8×62,5 8×62,5"); // te zwaar gaat terug naar 8 herhalingen
  assert.equal(doel([set(10, 30), set(5, 60)]), "10×30 8×55");
  assert.equal(doel([set(10, 40), set(10, 60), set(4, 70), set(8, 65)]), "10×40 8×62,5 8×62,5 9×65"); // 4 herhalingen is te zwaar, geen maximale test
  assert.equal(doel([set(10, 30), set(6, 62)]), "10×30 8×57"); // omlaag in stappen vanaf het eigen gewicht
  assert.equal(doel([set(10, 40), set(8, 60), set(1, 90)], [set(10, 40), set(8, 80), set(5, 85)]), "10×40 8×80 8×77,5");
  assert.equal(doel({ sets: 3, herhalingen: 28, kilo: 60, volume: 1480 }), "10×40 10×60 10×60");
  assert.equal(doel({ sets: 3, herhalingen: 28, kilo: 60, volume: 900 }), "");
  assert.equal(doel(), "");
  // Een machine in pounds: 45 kg is 100 lb, een stap van 15 lb erbij is 115 lb en dat is 52 kg.
  pagina.keren = [{ datum: "2026-12-09", oefeningen: [{ oefening: "ROW", reeksen: [set(10, 23), set(10, 45), set(6, 52)] }] }];
  const pond = proef('metingen = { kracht: keren }; doelVan({ garmin: ["ROW"], doel: { van: 8, tot: 10, stap: 15, pond: true } })');
  assert.equal(pond.sets.map(({ keer, kilo }) => `${keer}×${kilo}`).join(" "), "10×23 8×52 8×45");
  assert.match(pond.uitleg, /15 lb erbij.*in pounds: 10×50, 8×115, 8×100$/);
});

test("maanddoel: 15% boven je beste van voor deze maand, in haalbare stappen, en een maximale poging telt niet", () => {
  const maand = (keren, doel = "{ van: 8, tot: 10, stap: 5 }") => { pagina.keren = keren.map(([datum, ...reeksen]) => ({ datum, oefeningen: [{ oefening: "ROW", reeksen: reeksen.map(([keer, kilo]) => ({ keer, kilo })) }] })); return JSON.parse(proef(`metingen = { kracht: keren }; JSON.stringify(maandVan({ garmin: ["ROW"], doel: ${doel} }, "2027-01-15"))`)); };
  const nieuw = maand([["2026-12-29", [10, 20], [10, 40], [1, 90]]]);
  assert.deepEqual([nieuw.groei, nieuw.getraind, nieuw.eind], [0, false, "8×50"]); // 53,3 moet 61,3 worden: 10×45 is 60, 8×50 is 63,3
  const halverwege = maand([["2027-01-12", [8, 45]], ["2027-01-05", [9, 40]], ["2026-12-29", [10, 40]], ["2026-12-20", [8, 40]]]);
  assert.deepEqual([Math.round(halverwege.groei * 1000), halverwege.vooruit, halverwege.eind], [69, true, "8×50"]);
  assert.equal(maand([["2027-01-12", [8, 30]], ["2026-12-29", [10, 40]]]).groei, 0);
  assert.equal(maand([["2026-12-29", [1, 90]]]), null);
  assert.match(maand([["2026-12-29", [10, 20]]], "{ van: 8, tot: 10, stap: 5, pond: true }").eind, /\(\d+ lb\)$/);
});

test("push: duwt bij een achterstand, niet bij te weinig herstel of na je training", () => {
  const dag = { datum: "2027-01-20", slaap: 28800 }, keer = (datum, kilo) => ({ datum, oefeningen: [{ oefening: "ROW", reeksen: [{ keer: 8, kilo }] }] });
  const push = (kracht, slaap = dag, vandaag = "2027-01-20") => { pagina.nu = { kracht, slaap: [slaap], dagen: [] }; pagina.dag = { naam: "Upper", oefeningen: [{ garmin: ["ROW"], doel: { van: 8, tot: 10, stap: 5 } }] }; return proef(`metingen = nu; pushTekst(dag, "${vandaag}")`); };
  const oud = keer("2026-12-29", 100);
  assert.match(push([oud]), /op 0%.*ongeveer 3 keer Upper/);
  assert.match(push([keer("2027-01-18", 105), oud]), /5% van de 15%: je loopt achter\. Vorige keer ging je wel vooruit/);
  assert.match(push([keer("2027-01-18", 100), oud]), /maar 0 van de 1/);
  assert.match(push([keer("2027-01-18", 112), oud]), /op schema/);
  assert.match(push([keer("2027-01-18", 120), oud]), /Maanddoel gehaald/);
  assert.match(push([oud], { ...dag, slaap: 18000 }), /geen push/);
  assert.match(push([keer("2027-01-20", 105), oud]), /Vandaag staat erin/);
});

test("jaardoel: ideale lijn van je beste in december naar het doel, en pas gehaald als je het echt tilt", () => {
  const jaar = (keren, doel = "{ kilo: 120, keer: 8 }") => { pagina.keren = keren.map(([datum, ...reeksen]) => ({ datum, oefeningen: [{ oefening: "ROW", reeksen: reeksen.map(([keer, kilo]) => ({ keer, kilo })) }] })); return proef(`metingen = { kracht: keren }; var j = jaarVan({ garmin: ["ROW"], jaar: ${doel} }, { van: "2027-01-01", tot: "2027-12-31" }); j && JSON.stringify({ begin: j.begin, nu: j.nu, eind: j.ideaalOp("2027-12-31"), start: j.ideaalOp("2026-12-01"), punten: j.punten.length, lijn: j.ideaal.length, gehaald: j.gehaald ?? null, stand: jaarStand(j, "2027-01-02")[0] })`); };
  const uit = JSON.parse(jaar([["2026-12-29", [8, 80]], ["2026-12-15", [8, 100], [1, 110]], ["2026-10-01", [8, 200]]]));
  assert.deepEqual([uit.begin, uit.start, Math.round(uit.eind), uit.punten, uit.lijn, uit.gehaald], [100, 100, 120, 2, 365, null]);
  assert.equal(JSON.parse(jaar([["2027-02-01", [10, 115]], ["2026-12-15", [8, 100]]])).gehaald, null); // schatting haalt het, de set niet
  assert.equal(JSON.parse(jaar([["2027-02-01", [8, 120]], ["2026-12-15", [8, 100]]])).stand, "Gehaald");
  assert.equal(JSON.parse(jaar([["2026-12-20", [1, 100]]], "{ kilo: 130, keer: 1 }")).begin, 100);
  assert.equal(jaar([]), null);
});
