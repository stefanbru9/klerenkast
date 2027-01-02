// De deeltab Beurs bij Nieuws: je eigen aankopen, wat ze nu waard zijn en je winst of verlies.
// Alles staat alleen in deze browser. Naar de koersbron gaan alleen je zoekwoord en het symbool, nooit je bedragen.
const BEZIT = "hud-beurs", KOERSEN = "hud-beurs-koersen", BEURSSLEUTEL = "hud-beurs-sleutel";
const ALPHA = "https://www.alphavantage.co/query?", ECB = "https://api.frankfurter.dev/v1/";
// shortcut: gratis zijn er 25 vragen per dag en slotkoersen. Met deze wachttijd kan dat tot 12 beleggingen; bij meer een ruimer plan of langer wachten.
const WACHT = 12 * 3600000, TUSSENDOOR = 1300; // milliseconden; hoogstens één vraag per seconde

// fondsen: per symbool { naam, valuta, zelf }. posten: { id, fonds, datum, aantal, bedrag }, bij verkoop zijn aantal en bedrag negatief.
const leesBezit = () => ({ fondsen: {}, posten: [], ...leesJson(BEZIT, {}) });
const leesKoersen = () => leesJson(KOERSEN, {}); // per symbool of munt { reeks: [[datum, koers], ...] oud naar nieuw, gehaald }
const aantalOp = (posten, fonds, datum) => posten.reduce((som, post) => post.fonds === fonds && post.datum <= datum ? som + post.aantal : som, 0);
const nietNul = (aantal) => Math.abs(aantal) > 1e-9; // 0,1 + 0,2 - 0,3 is voor een computer net geen nul

// Koers in euro's op een dag: de laatste slotkoers tot en met die dag. Null als die er niet is.
function koersOp({ fondsen }, koersen, fonds, datum) {
  const op = (naam) => koersen[naam]?.reeks.findLast(([dag]) => dag <= datum)?.[1];
  const munt = fondsen[fonds].valuta, pence = munt === "GBX", koers = op(fonds), wissel = munt === "EUR" ? 1 : op(pence ? "GBP" : munt);
  return koers && wissel ? koers * wissel / (pence ? 100 : 1) : null;
}

// Waarde en winst op een dag. Winst = wat je nu hebt, min wat je erin stopte, plus wat je door verkopen terugkreeg.
function standOp(bezit, koersen, datum) {
  let waarde = 0, betaald = 0;
  for (const post of bezit.posten) if (post.datum <= datum) betaald += post.bedrag;
  for (const fonds of Object.keys(bezit.fondsen)) {
    const aantal = aantalOp(bezit.posten, fonds, datum);
    if (!nietNul(aantal)) continue;
    const koers = koersOp(bezit, koersen, fonds, datum);
    if (koers === null) return null; // een half totaal zou misleiden
    waarde += aantal * koers;
  }
  return { waarde, winst: waarde - betaald };
}

// Alles wat je in één blik wilt weten, ook voor Vandaag telt. Null als er niets is ingevuld of een koers ontbreekt.
function beursStand(bezit, koersen, vandaag) {
  const nu = bezit.posten.length ? standOp(bezit, koersen, vandaag) : null;
  if (!nu) return null;
  const eerste = bezit.posten.reduce((vroegst, { datum }) => datum < vroegst ? datum : vroegst, vandaag);
  const dagen = [...new Set(Object.keys(bezit.fondsen).flatMap((fonds) => koersen[fonds]?.reeks.map(([dag]) => dag) ?? []))].filter((dag) => dag >= eerste && dag <= vandaag).sort();
  const verloop = dagen.map((datum) => ({ datum, waarde: standOp(bezit, koersen, datum)?.winst })).filter(({ waarde }) => waarde !== undefined);
  const ingelegd = bezit.posten.reduce((som, { bedrag }) => som + Math.max(bedrag, 0), 0), vorige = dagen.at(-2) && standOp(bezit, koersen, dagen.at(-2));
  return { ...nu, ingelegd, deel: nu.winst / ingelegd, dag: vorige ? nu.winst - vorige.winst : null, laatste: dagen.at(-1) ?? null, verloop };
}

// Zou je op een dag meer verkopen dan je had, dan klopt er iets niet.
const tekort = (posten, fonds) => posten.some(({ datum }) => aantalOp(posten, fonds, datum) < -1e-9);

const leesReeks = (antwoord) => Object.entries(antwoord["Time Series (Daily)"] ?? {}).map(([dag, koers]) => [dag, Number(koers["4. close"])]).filter(([, koers]) => koers > 0).sort(([a], [b]) => a.localeCompare(b));
const leesGevonden = (antwoord) => (antwoord.bestMatches ?? []).map((een) => ({ symbool: een["1. symbol"], naam: een["2. name"], soort: een["3. type"], beurs: een["4. region"], valuta: een["8. currency"] }));

/* ---------- Koersen ophalen ---------- */
async function haalKoers(adres) {
  const antwoord = await fetch(adres, { signal: AbortSignal.timeout(12000) });
  if (!antwoord.ok) throw new Error("status " + antwoord.status);
  return antwoord.json();
}
async function vraagAlpha(velden) {
  const inhoud = await haalKoers(ALPHA + new URLSearchParams({ ...velden, apikey: lees(BEURSSLEUTEL) }));
  if (inhoud.Information || inhoud.Note) throw Object.assign(new Error("limiet"), { op: true }); // de bron geeft dan gewoon status 200
  if (inhoud["Error Message"]) throw new Error(inhoud["Error Message"]);
  return inhoud;
}

let beursBezig = false, beursMelding = "", beursPoging = 0;
async function laadBeurs(nu = false) {
  const { fondsen, posten } = leesBezit(), koersen = leesKoersen(), vandaag = dagSleutel();
  if (beursBezig || (!nu && Date.now() - beursPoging < 3600000)) return;
  const oud = (naam) => !(Date.now() - koersen[naam]?.gehaald < WACHT);
  const open = Object.keys(fondsen).filter((fonds) => !fondsen[fonds].zelf && nietNul(aantalOp(posten, fonds, vandaag)));
  const halen = lees(BEURSSLEUTEL) ? open.filter(oud) : [], munten = [...new Set(open.map((fonds) => fondsen[fonds].valuta === "GBX" ? "GBP" : fondsen[fonds].valuta))].filter((munt) => munt !== "EUR" && oud(munt));
  if (!halen.length && !munten.length) return;
  beursBezig = true; beursMelding = ""; beursPoging = Date.now();
  toonBeurs();
  // Opnieuw lezen vlak voor het bewaren: een ander venster kan ook iets hebben opgehaald.
  const bewaar = (naam, reeks) => { if (!reeks.length) throw new Error("geen koersen voor " + naam); localStorage.setItem(KOERSEN, JSON.stringify({ ...leesKoersen(), [naam]: { reeks, gehaald: Date.now() } })); };
  const mislukt = (fout) => { console.error(fout); beursMelding = fout.op ? "Je gratis vragen van vandaag zijn op, of je sleutel klopt niet. De laatste koersen blijven staan." : "Niet alle koersen laden lukt nu. De laatste koersen blijven staan."; };
  for (const munt of munten) try {
    const { rates } = await haalKoers(`${ECB}${dagSleutel(new Date(Date.now() - 160 * 86400000))}..?base=${encodeURIComponent(munt)}&symbols=EUR`);
    bewaar(munt, Object.entries(rates).map(([dag, { EUR }]) => [dag, EUR]).sort(([a], [b]) => a.localeCompare(b)));
  } catch (fout) { mislukt(fout); }
  for (const [i, symbol] of halen.entries()) try {
    if (i) await new Promise((klaar) => setTimeout(klaar, TUSSENDOOR));
    bewaar(symbol, leesReeks(await vraagAlpha({ function: "TIME_SERIES_DAILY", symbol })));
  } catch (fout) { mislukt(fout); if (fout.op) break; }
  beursBezig = false;
  toonBeurs();
}

/* ---------- Tonen ---------- */
const euro = (bedrag) => bedrag.toLocaleString("nl-NL", { style: "currency", currency: "EUR" });
const metTeken = (bedrag) => (bedrag > 0 ? "+" : bedrag < 0 ? "-" : "") + euro(Math.abs(bedrag));
const procent = (deel) => deel.toLocaleString("nl-NL", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
const stuks = (aantal) => aantal.toLocaleString("nl-NL", { maximumFractionDigits: 6 });
const beursDag = (datum) => datumDeel(new Date(datum + "T12:00"), { day: "numeric", month: "short", year: "numeric" });
const beursNu = () => beursStand(leesBezit(), leesKoersen(), dagSleutel());

function toonBeurs() {
  toonVandaag();
  if (vind("beurs").hidden) return;
  const bezit = leesBezit(), koersen = leesKoersen(), vandaag = dagSleutel(), { fondsen, posten } = bezit, stand = beursNu(), sleutel = Boolean(lees(BEURSSLEUTEL));
  const namen = Object.keys(fondsen), open = namen.filter((fonds) => nietNul(aantalOp(posten, fonds, vandaag)));
  const zonder = open.filter((fonds) => koersOp(bezit, koersen, fonds, vandaag) === null).map((fonds) => fondsen[fonds].naam);
  vind("b-stand").textContent = beursBezig ? "koersen laden…" : stand?.laatste ? "koers van " + dagNaam(stand.laatste + "T12:00") : "";
  vind("b-kop").replaceChildren(...(stand ? [
    ["Waarde nu", euro(stand.waarde), `ingelegd ${euro(stand.ingelegd)}`],
    [stand.winst < 0 ? "Verlies" : "Winst", metTeken(stand.winst), procent(stand.deel), stand.winst],
    ...stand.dag === null ? [] : [["Laatste verandering", metTeken(stand.dag), dagNaam(stand.laatste + "T12:00"), stand.dag]],
  ] : []).map(([naam, waarde, uitleg, kleur = 0]) => maak("div", {}, maak("dt", { textContent: naam }), maak("dd", { className: kleur < 0 ? "let" : "", textContent: waarde }), maak("dd", { textContent: uitleg }))));
  vind("b-melding").textContent = [!posten.length && "Nog niets ingevuld. Zet je eerste aankoop erin, dan zie je hier hoe het gaat.", beursMelding,
    zonder.length && !beursBezig && `Nog geen koers van ${zonder.join(" en ")}${sleutel ? "" : ". Koppel de gratis koersen"}. Daarom staat er nog geen totaal.`].filter(Boolean).join(" ");
  vind("b-verloop").replaceChildren(...stand?.verloop.length > 1 ? [maak("h3", { textContent: "Winst of verlies per dag" }), grafiek(stand.verloop, metTeken)] : []);
  if (!vind("b-lijst").contains(document.activeElement) || document.activeElement.tagName !== "INPUT") vind("b-lijst").replaceChildren(...open.map((fonds) => {
    const { naam, zelf } = fondsen[fonds], aantal = aantalOp(posten, fonds, vandaag), koers = koersOp(bezit, koersen, fonds, vandaag), eigen = posten.filter((post) => post.fonds === fonds);
    const winst = koers === null ? null : aantal * koers - eigen.reduce((som, { bedrag }) => som + bedrag, 0), ingelegd = eigen.reduce((som, { bedrag }) => som + Math.max(bedrag, 0), 0);
    return maak("li", {}, maak("div", {}, maak("p", { textContent: naam }), maak("small", { textContent: `${stuks(aantal)} stuks${koers === null ? "" : ` × ${euro(koers)}`}` })),
      maak("div", { className: "wanneer" }, maak("b", { textContent: koers === null ? "–" : euro(aantal * koers) }), maak("small", { className: winst < 0 ? "let" : "", textContent: winst === null ? "geen koers" : `${metTeken(winst)} (${procent(winst / ingelegd)})` })),
      maak("button", { type: "button", className: "tekst", textContent: "koop of verkoop", ariaLabel: `Koop of verkoop van ${naam} invullen`, onclick: () => kiesFonds({ symbool: fonds, ...fondsen[fonds] }) }),
      ...zelf ? [maak("label", { className: "mono" }, "Koers nu in €", maak("input", { type: "number", min: "0", step: "any", inputMode: "decimal", value: koers?.toFixed(2) ?? "", onchange: ({ target }) => { if (target.valueAsNumber > 0) { zetKoers(fonds, dagSleutel(), target.valueAsNumber); target.blur(); toonBeurs(); } } }))] : []);
  }));
  vind("b-posten").hidden = !posten.length;
  vind("b-posten").querySelector("summary").textContent = `Alles wat je invulde (${posten.length})`;
  vind("b-posten").querySelector("ul").replaceChildren(...posten.toSorted((a, b) => b.datum.localeCompare(a.datum)).map((post) => maak("li", {},
    maak("div", {}, maak("p", { textContent: fondsen[post.fonds].naam }), maak("small", { textContent: `${beursDag(post.datum)}, ${post.aantal < 0 ? "verkocht" : "gekocht"}: ${stuks(Math.abs(post.aantal))} stuks` })),
    maak("div", { className: "wanneer" }, maak("b", { textContent: euro(Math.abs(post.bedrag)) })),
    maak("button", { type: "button", className: "weg", textContent: "×", title: "Verwijderen", ariaLabel: `Verwijder ${fondsen[post.fonds].naam} van ${beursDag(post.datum)}`, onclick: () => verwijderPost(post) }))));
  vind("b-koppel").hidden = sleutel;
  vind("b-zoekform").hidden = !sleutel;
  vind("b-ontkoppel").hidden = !sleutel;
}

/* ---------- Invullen ---------- */
let gekozenFonds = null;
function kiesFonds(fonds) {
  gekozenFonds = fonds;
  vind("b-gevonden").replaceChildren();
  vind("b-zoekstand").textContent = "";
  vind("b-post").hidden = false;
  vind("b-naam").value = fonds?.naam ?? "";
  vind("b-naam").readOnly = Boolean(fonds);
  vind("b-datum").max = dagSleutel();
  vind("b-datum").value ||= dagSleutel();
  vind(fonds ? "b-aantal" : "b-naam").focus();
}
function sluitPost() {
  gekozenFonds = null;
  vind("b-post").reset();
  vind("b-post").hidden = true;
  vind("b-fout").textContent = "";
}
function zetKoers(fonds, datum, koers) {
  const koersen = leesKoersen(), reeks = (koersen[fonds]?.reeks ?? []).filter(([dag]) => dag !== datum);
  localStorage.setItem(KOERSEN, JSON.stringify({ ...koersen, [fonds]: { reeks: [...reeks, [datum, koers]].sort(([a], [b]) => a.localeCompare(b)) } }));
}
function bewaarPost(gebeurtenis) {
  gebeurtenis.preventDefault();
  const naam = vind("b-naam").value.trim(), aantal = vind("b-aantal").valueAsNumber, bedrag = vind("b-bedrag").valueAsNumber, datum = vind("b-datum").value, kant = vind("b-kant").value === "verkoop" ? -1 : 1;
  if (!naam) return;
  const { fondsen, posten } = leesBezit(), fonds = gekozenFonds?.symbool ?? Object.keys(fondsen).find((een) => fondsen[een].zelf && fondsen[een].naam.toLowerCase() === naam.toLowerCase()) ?? "zelf:" + crypto.randomUUID();
  const nieuw = [...posten, { id: crypto.randomUUID(), fonds, datum, aantal: kant * aantal, bedrag: kant * bedrag }];
  if (tekort(nieuw, fonds)) return vind("b-fout").textContent = "Je verkoopt meer dan je op die dag had. Kijk het aantal en de datum na.";
  localStorage.setItem(BEZIT, JSON.stringify({ fondsen: { ...fondsen, [fonds]: fondsen[fonds] ?? { naam, valuta: gekozenFonds?.valuta ?? "EUR", zelf: !gekozenFonds } }, posten: nieuw }));
  if (!gekozenFonds && !leesKoersen()[fonds]) zetKoers(fonds, datum, bedrag / aantal); // tot je zelf een koers invult, telt je aankoopprijs
  sluitPost();
  vind("b-zoek").value = "";
  toonBeurs();
  laadBeurs(true);
}
function verwijderPost({ id, fonds }) {
  const { fondsen, posten } = leesBezit(), rest = posten.filter((post) => post.id !== id);
  if (tekort(rest, fonds)) return vind("b-postfout").textContent = "Verwijder eerst de verkoop die hierbij hoort.";
  if (!confirm("Deze regel verwijderen?")) return;
  vind("b-postfout").textContent = "";
  if (!rest.some((post) => post.fonds === fonds)) {
    delete fondsen[fonds];
    const { [fonds]: weg, ...over } = leesKoersen();
    localStorage.setItem(KOERSEN, JSON.stringify(over));
  }
  localStorage.setItem(BEZIT, JSON.stringify({ fondsen, posten: rest }));
  toonBeurs();
}
async function zoekFonds(gebeurtenis) {
  gebeurtenis.preventDefault();
  sluitPost();
  vind("b-zoekstand").textContent = "Zoeken…";
  vind("b-gevonden").replaceChildren();
  try {
    const gevonden = leesGevonden(await vraagAlpha({ function: "SYMBOL_SEARCH", keywords: vind("b-zoek").value.trim() }));
    vind("b-zoekstand").textContent = gevonden.length ? "Kies de beurs waar jij koopt." : "Niets gevonden. Probeer de afkorting (ticker) uit de app van je broker, of vul hem zelf in.";
    vind("b-gevonden").replaceChildren(...gevonden.map((een) => maak("li", {}, maak("button", { type: "button", onclick: () => kiesFonds(een) }, maak("span", { textContent: een.naam }), maak("small", { textContent: `${een.symbool}, ${een.beurs}, ${een.valuta}` })))));
  } catch (fout) {
    console.error(fout);
    vind("b-zoekstand").textContent = fout.op ? "Je gratis vragen van vandaag zijn op, of je sleutel klopt niet. Zelf invullen kan wel." : "Zoeken lukt nu niet. Zelf invullen kan wel.";
  }
}

function startBeurs() {
  vind("b-koppel").onsubmit = (gebeurtenis) => { gebeurtenis.preventDefault(); localStorage.setItem(BEURSSLEUTEL, vind("b-sleutel").value.trim()); vind("b-koppel").reset(); toonBeurs(); laadBeurs(true); };
  vind("b-ontkoppel").onclick = () => { localStorage.removeItem(BEURSSLEUTEL); toonBeurs(); };
  vind("b-zoekform").onsubmit = zoekFonds;
  vind("b-zelf").onclick = () => kiesFonds(null);
  vind("b-post").onsubmit = bewaarPost;
  vind("b-sluit").onclick = sluitPost;
  addEventListener("storage", ({ key }) => { if ([BEZIT, KOERSEN, BEURSSLEUTEL].includes(key)) toonBeurs(); });
  toonBeurs();
}
