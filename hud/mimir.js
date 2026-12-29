// De tab Health: advies van coach MIMIR, je energie, je nacht, je vorige workout set voor set, je cijfers over tijd en je schema.
// De cijfers komen uit je Garmin (gezondheid.json in hud-prive). Persoonlijke gegevens horen niet in deze openbare code.
// Gebruikt vind, maak, lees, duur, klokTijd, datumDeel en haalPrive uit index.html.
const heel = (waarde) => Math.round(waarde).toLocaleString("nl-NL");
const kortDag = (datum) => datumDeel(new Date(datum + "T12:00"), { weekday: "short", day: "numeric", month: "short" });
const STAPDOEL = 10000;

// Vaste adviesregels, geen AI. ernst: 0 = goed, 1 = let op, 2 = rustig aan.
function advies({ slaap, batterij, gisteren, hrv, dagen = [] }, vandaag) {
  const regels = [], zeg = (ernst, tekst) => regels.push({ ernst, tekst }), nacht = slaap?.[0], uren = nacht && nacht.slaap / 3600;
  const [nu, ...eerder] = dagen.slice(0, 8).map(({ rustpols }) => rustpols).filter(Boolean);
  const hoger = eerder.length ? Math.round(nu - eerder.reduce((som, pols) => som + pols, 0) / eerder.length) : 0;
  if (nacht) {
    if (nacht.datum !== vandaag) zeg(1, `Nog geen slaap van vandaag gemeten. Dit advies gaat over ${kortDag(nacht.datum)}.`);
    if (uren < 6) zeg(2, `Slaap is kort (${duur(nacht.slaap)}). Houd de training licht of sla over.`);
    else if (uren < 7) zeg(1, `Slaap onder de 7 uur (${duur(nacht.slaap)}). Plan vanavond eerder naar bed.`);
    else zeg(0, `Slaap op orde (${duur(nacht.slaap)})${nacht.nodig - nacht.slaap >= 3600 ? `, al had je volgens Garmin ${duur(nacht.nodig)} nodig` : ""}.`);
  }
  if (batterij) {
    const stand = `(${batterij.nu} om ${klokTijd(batterij.tijd)})`;
    if (batterij.nu < 40) zeg(2, `Body Battery is laag ${stand}. Kies herstel: wandelen of mobiliteit.`);
    else if (batterij.nu < 70) zeg(0, `Body Battery gemiddeld ${stand}. Een normale training kan, zonder PR-pogingen.`);
    else if (uren < 6) zeg(0, `Body Battery hoog ${stand}, maar je sliep te kort voor een zware dag.`);
    else if (hoger >= 5) zeg(0, `Body Battery hoog ${stand}, maar je rusthartslag is te hoog voor een zware dag.`);
    else zeg(0, `Body Battery hoog ${stand}. Goed moment voor een zware dag.`);
  }
  if (eerder.length) {
    if (hoger >= 5) zeg(1, `Rusthartslag ligt ${hoger} slagen boven je gemiddelde. Neem het rustig aan.`);
    else zeg(0, "Rusthartslag stabiel.");
  }
  if (hrv?.datum === vandaag && hrv.nacht < hrv.laag) zeg(1, `HRV was vannacht ${hrv.nacht} ms, lager dan normaal voor jou (vanaf ${hrv.laag} ms). Je lichaam is nog aan het herstellen.`);
  if (gisteren?.stappen != null) {
    const doel = gisteren.doel || STAPDOEL, stappen = `(${heel(gisteren.stappen)} op ${kortDag(gisteren.datum)})`;
    if (gisteren.stappen < doel * .6) zeg(1, `Stappen bleven achter ${stappen}. Een wandeling helpt.`);
    else if (gisteren.stappen >= doel) zeg(0, `Stappendoel gehaald ${stappen}.`);
  }
  return regels;
}

// Wat vandaag verstandig is, in één zin. Alleen slaap, Body Battery, rusthartslag en HRV van vandaag tellen mee.
function oordeel({ slaap, batterij, hrv, kracht, dagen = [] }, vandaag) {
  const nacht = slaap?.[0];
  if (kracht?.[0]?.datum === vandaag) return { ernst: 0, tekst: "Je krachttraining van vandaag zit erop: nu eten en op tijd slapen" };
  if (nacht?.datum !== vandaag) return { ernst: 1, tekst: "Synchroniseer je horloge voor het advies van vandaag" };
  const regels = advies({ slaap, batterij, hrv, dagen }, vandaag);
  if (regels.some(({ ernst }) => ernst === 2)) return { ernst: 2, tekst: "Doe vandaag rustig aan: herstel of licht bewegen" };
  if (regels.some(({ ernst }) => ernst === 1) || !(batterij?.nu >= 70)) return { ernst: 1, tekst: "Een normale training kan, maar ga niet voor records" };
  return { ernst: 0, tekst: "Je bent hersteld: een zware training kan" };
}

let metingen = null, getoond = "";
const cijfer = (waarde) => waarde.toLocaleString("nl-NL", { maximumFractionDigits: 1 });
const deelBalk = (deel) => { const balk = maak("i", {}); balk.style.setProperty("--deel", Math.max(0, Math.min(1, deel || 0)) * 100 + "%"); return balk; };
// Vakjes met naam, waarde en uitleg. Wat niet gemeten is, valt weg.
const cijfers = (...rijen) => rijen.filter(([, waarde]) => waarde != null && waarde !== false).map(([naam, waarde, uitleg, deel]) =>
  maak("div", {}, maak("dt", { textContent: naam }), maak("dd", { textContent: waarde }), ...uitleg ? [maak("dd", { textContent: uitleg })] : [], ...deel === undefined ? [] : [maak("dd", {}, deelBalk(deel))]));
// Een rij knoppen waarvan er één aan staat.
function knoppen(id, namen, gekozen, kies) {
  vind(id).replaceChildren(...namen.map((naam, i) => {
    const knop = maak("button", { type: "button", textContent: naam, onclick: () => { kies(i); vind(id).children[i].focus(); } });
    knop.setAttribute("aria-pressed", i === gekozen);
    return knop;
  }));
}

// Eén grafiek voor alle reeksen: staven vanaf nul voor hoeveelheden, een lijn voor standen. Wijs een dag aan om de waarde te lezen.
const SVG = "http://www.w3.org/2000/svg";
function grafiek(punten, schrijf, { staaf, band } = {}) {
  const tijd = ({ datum }) => Date.parse(datum + "T12:00Z") / 86400000, waarden = punten.map(({ waarde }) => waarde);
  const eerste = tijd(punten[0]), dagen = tijd(punten.at(-1)) - eerste + 1;
  const laag = Math.min(...waarden, ...band ?? []), hoog = Math.max(...waarden, ...band ?? []), rand = (hoog - laag) * .1 || 1;
  const onder = staaf ? 0 : laag - rand, boven = staaf ? hoog || 1 : hoog + rand;
  const x = (punt) => (tijd(punt) - eerste + .5) / dagen * 100, y = (waarde) => 100 - (waarde - onder) / (boven - onder) * 100;
  const teken = (soort, eigen) => { const el = document.createElementNS(SVG, soort); for (const naam in eigen) el.setAttribute(naam, eigen[naam]); return el; };
  const beeld = teken("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" }), stip = maak("i", {});
  if (band) beeld.append(teken("rect", { class: "band", x: 0, width: 100, y: y(band[1]), height: y(band[0]) - y(band[1]) }));
  if (staaf) beeld.append(...punten.map((punt) => teken("rect", { x: x(punt) - 35 / dagen, width: 70 / dagen, y: y(punt.waarde), height: 100 - y(punt.waarde) })));
  else beeld.append(teken("polyline", { points: punten.map((punt) => `${x(punt)},${y(punt.waarde)}`).join(" ") }));
  const gemiddeld = waarden.reduce((som, waarde) => som + waarde, 0) / waarden.length;
  const samen = punten.length > 1 ? `gem. ${schrijf(gemiddeld)}, laagste ${schrijf(Math.min(...waarden))}, hoogste ${schrijf(Math.max(...waarden))}` : "één meting";
  const vlak = maak("div", { className: "grafiek" }, beeld, stip), voet = maak("p", { className: "mono", textContent: samen });
  const zet = (punt) => { stip.style.left = x(punt) + "%"; stip.style.top = y(punt.waarde) + "%"; };
  zet(punten.at(-1));
  vlak.onpointermove = vlak.onpointerdown = ({ clientX }) => {
    const vak = vlak.getBoundingClientRect(), plek = (clientX - vak.left) / vak.width * 100;
    const punt = punten.reduce((beste, een) => Math.abs(x(een) - plek) < Math.abs(x(beste) - plek) ? een : beste);
    zet(punt);
    voet.textContent = `${kortDag(punt.datum)}: ${schrijf(punt.waarde)}`;
  };
  vlak.onpointerleave = () => { zet(punten.at(-1)); voet.textContent = samen; };
  return maak("div", {}, vlak, voet);
}

const reeksen = () => {
  const dag = (veld) => metingen.dagen.map((een) => ({ datum: een.datum, waarde: een[veld] }));
  return [
    ["Slaap", metingen.slaap.map(({ datum, slaap }) => ({ datum, waarde: slaap })), duur, { staaf: true }],
    ["HRV", dag("hrv"), (waarde) => heel(waarde) + " ms", metingen.hrv?.laag && metingen.hrv.hoog ? { band: [metingen.hrv.laag, metingen.hrv.hoog] } : {}],
    ["Rusthartslag", dag("rustpols"), heel],
    ["Hoogste Body Battery", dag("batterij"), heel],
    ["Stress", dag("stress"), heel],
    ["Gewicht", (metingen.gewicht ?? []).map(({ datum, kilo }) => ({ datum, waarde: kilo })), (waarde) => cijfer(waarde) + " kg"],
    ["Stappen", dag("stappen"), heel, { staaf: true }],
    ["Intensieve minuten", dag("minuten"), heel, { staaf: true }],
  ].map(([naam, punten, ...rest]) => [naam, punten.filter(({ waarde }) => waarde != null).sort((a, b) => a.datum.localeCompare(b.datum)), ...rest]).filter(([, punten]) => punten.length);
};
const PERIODES = [7, 14, 28];
let periode = 1;
const terug = (dagen) => new Date(Date.now() - dagen * 86400000).toLocaleDateString("sv-SE");
function toonTrends() {
  knoppen("m-periode", PERIODES.map((dagen) => dagen + " dagen"), periode, (i) => { periode = i; toonTrends(); });
  const vanaf = terug(PERIODES[periode] - 1), alles = reeksen();
  vind("m-trends").replaceChildren(...alles.map(([naam, punten, schrijf, soort]) => [naam, punten.filter(({ datum }) => datum >= vanaf), schrijf, soort]).filter(([, punten]) => punten.length).map(([naam, punten, schrijf, soort]) => maak("li", {},
    maak("h3", { textContent: naam }, maak("b", { textContent: schrijf(punten.at(-1).waarde), title: kortDag(punten.at(-1).datum) })), grafiek(punten, schrijf, soort),
    ...soort?.band ? [maak("p", { className: "mono", textContent: `lichte band: normaal voor jou, ${soort.band[0]} tot ${soort.band[1]} ms` })] : [])));
  const datums = [...new Set(alles.flatMap(([, punten]) => punten.map(({ datum }) => datum)))].filter((datum) => datum >= terug(27)).sort().reverse();
  const kop = (tekst, scope) => { const cel = maak("th", { textContent: tekst }); cel.scope = scope; return cel; };
  vind("m-tabel").replaceChildren(
    maak("thead", {}, maak("tr", {}, ...["Dag", ...alles.map(([naam]) => naam)].map((naam) => kop(naam, "col")))),
    maak("tbody", {}, ...datums.map((datum) => maak("tr", {}, kop(kortDag(datum), "row"), ...alles.map(([, punten, schrijf]) => {
      const punt = punten.find((een) => een.datum === datum);
      return maak("td", { textContent: punt ? schrijf(punt.waarde) : "–" });
    })))));
}

// Zonder oefeningen die je horloge niet herkende. Zulke trainingen tellen niet mee bij "vorige keer" en de grafiek.
const herkend = ({ oefeningen }) => oefeningen.every(({ oefening }) => oefening !== "UNKNOWN");
const naamVan = (code) => schema?.dagen.flatMap(({ oefeningen }) => oefeningen).find(({ garmin }) => garmin.includes(code))?.naam
  ?? (code === "UNKNOWN" ? "Niet herkend door je horloge" : code[0] + code.slice(1).toLowerCase().replaceAll("_", " "));
const kilo = (waarde) => waarde ? `${cijfer(waarde)} kg` : "eigen gewicht";
const setTekst = ({ keer, kilo: gewicht }) => gewicht ? `${keer}×${cijfer(gewicht)}` : `${keer}×`;
const setsVan = ({ reeksen: losse, sets, herhalingen, kilo: gewicht }) => losse ? losse.map(setTekst).join(", ") : `${sets} ${sets === 1 ? "set" : "sets"}, ${herhalingen} herhalingen, hoogste ${kilo(gewicht)}`;
// De laatste keer dat je een van deze oefeningen deed, eventueel vóór een bepaalde training.
function vorigeKeer(codes, voor) {
  const lijst = metingen?.kracht ?? [];
  for (const training of lijst.slice(voor ? lijst.indexOf(voor) + 1 : 0)) {
    const een = herkend(training) && training.oefeningen.find(({ oefening }) => codes.includes(oefening));
    if (een) return { datum: training.datum, tekst: setsVan(een) };
  }
}
// Welke dag van je schema een training was: de dag met de meeste dezelfde oefeningen. -1 als niets past.
function schemaDag({ oefeningen }) {
  const raak = (schema?.dagen ?? []).map((dag) => dag.oefeningen.filter(({ garmin }) => oefeningen.some(({ oefening }) => garmin.includes(oefening))).length);
  return raak.some(Boolean) ? raak.indexOf(Math.max(...raak)) : -1;
}

let workoutNu = null;
function toonWorkout() {
  const lijst = (metingen?.kracht ?? []).slice(0, 10), sleutel = ({ datum, start }) => datum + start;
  vind("h-workout").hidden = !lijst.length;
  if (!lijst.length) return void (vind("h-zones").hidden = true);
  const training = lijst.find((een) => sleutel(een) === workoutNu) ?? lijst[0], { oefeningen, zones, alle } = training;
  const naam = (een) => een.naam ? een.naam[0].toUpperCase() + een.naam.slice(1) : "Training";
  knoppen("w-keuze", lijst.map((een) => `${datumDeel(new Date(een.datum + "T12:00"), { day: "numeric", month: "short" })} ${naam(een)}`), lijst.indexOf(training), (i) => { workoutNu = sleutel(lijst[i]); toonWorkout(); });
  vind("w-wanneer").textContent = kortDag(training.datum) + (training.start ? ` om ${training.start}` : "");
  const som = (veld, een = training) => een.oefeningen.reduce((totaal, oefening) => totaal + (oefening[veld] ?? 0), 0);
  const dag = schemaDag(training), eerder = dag >= 0 && herkend(training) && lijst.slice(lijst.indexOf(training) + 1).find((een) => herkend(een) && schemaDag(een) === dag);
  vind("w-kop").replaceChildren(...cijfers(
    ["Duur", duur(training.minuten * 60)],
    ["Volume", som("volume") > 0 && heel(som("volume")) + " kg", eerder ? `vorige ${schema.dagen[dag].naam.toLowerCase()}: ${heel(som("volume", eerder))} kg` : "herhalingen × gewicht"],
    ["Sets", som("sets"), `${som("herhalingen")} herhalingen`],
    ["Energie", training.calorieen && heel(training.calorieen) + " kcal"],
    ["Hartslag", training.hartslag && heel(training.hartslag), training.piek && `gemiddeld, piek ${heel(training.piek)}`],
    ["Effect", training.anaeroob != null && cijfer(training.anaeroob), training.aeroob != null && `kracht (anaeroob), conditie ${cijfer(training.aeroob)}, max. 5`],
    ["Body Battery", training.batterij != null && String(training.batterij), "verbruik door deze workout"]));
  vind("w-hulp").hidden = herkend(training);
  vind("w-oefeningen").replaceChildren(...oefeningen.map((een) => {
    const vorige = herkend(training) && vorigeKeer(schema?.dagen.flatMap((een) => een.oefeningen).find(({ garmin }) => garmin.includes(een.oefening))?.garmin ?? [een.oefening], training);
    return maak("li", {}, maak("h3", { textContent: naamVan(een.oefening) }),
      een.reeksen ? maak("ol", {}, ...een.reeksen.map((set, i) => maak("li", {}, maak("small", { textContent: i + 1 }), set.kilo ? `${set.keer} × ${kilo(set.kilo)}` : `${set.keer} ×`, deelBalk(set.kilo / een.kilo)))) : maak("p", { textContent: setsVan(een) + (alle ? "." : ". Geen losse sets gevonden.") }),
      ...vorige ? [maak("p", { className: "mono", textContent: `vorige keer, ${kortDag(vorige.datum)}: ${vorige.tekst}` })] : []);
  }));
  const rest = vind("w-alle");
  rest.hidden = !alle;
  rest.open = !!alle && !herkend(training);
  rest.querySelector("summary").textContent = `Alle ${alle?.length} sets op volgorde (herhalingen × kg)`;
  rest.querySelector("ol").replaceChildren(...(alle ?? []).map((set) => maak("li", { textContent: setTekst(set) })));
  vind("h-zones").hidden = !zones;
  const totaal = (zones ?? []).reduce((een, ander) => een + ander, 0);
  vind("w-zones").replaceChildren(...(zones ?? []).map((seconden, i) => maak("li", {}, maak("span", { textContent: `Zone ${i + 1}, ${["heel licht", "licht", "matig", "zwaar", "maximaal"][i]}` }), maak("b", { textContent: `${Math.round(seconden / 60)} min` }), deelBalk(seconden / totaal))));
}

function toonProgressie() {
  const perNaam = {};
  for (const training of (metingen?.kracht ?? []).filter(herkend).toReversed()) {
    const top = {};
    for (const { oefening, kilo: gewicht } of training.oefeningen) if (gewicht) top[naamVan(oefening)] = Math.max(top[naamVan(oefening)] ?? 0, gewicht);
    for (const naam in top) (perNaam[naam] ??= []).push({ datum: training.datum, waarde: top[naam] });
  }
  const eigen = schema?.dagen.flatMap(({ oefeningen }) => oefeningen.map(({ naam }) => naam)) ?? []; // je schema eerst, dan de rest
  const namen = [...new Set([...eigen, ...Object.keys(perNaam)])].filter((naam) => perNaam[naam]?.length > 1), keuze = vind("p-oefening"), gekozen = namen.includes(keuze.value) ? keuze.value : namen[0];
  vind("h-progressie").hidden = !namen.length;
  if (!namen.length) return;
  keuze.replaceChildren(...namen.map((naam) => maak("option", { textContent: naam, value: naam })));
  keuze.value = gekozen;
  vind("p-grafiek").replaceChildren(grafiek(perNaam[gekozen], kilo));
}

function toonRecent() {
  const lijst = metingen?.recent ?? [];
  vind("h-recent").hidden = !lijst.length;
  vind("m-recent").replaceChildren(...lijst.slice(0, 5).map(({ datum, soort, naam, duur: tijd, afstand, calorieen, hartslag }) => maak("li", {},
    maak("h3", { textContent: SPORTEN[soort?.replace(/_v2$/, "")] ?? naam ?? "Activiteit" }), maak("b", { textContent: tijd ? duur(tijd) : "" }),
    maak("small", { className: "mono", textContent: [kortDag(datum), afstand && cijfer(afstand / 1000) + " km", calorieen && heel(calorieen) + " kcal", hartslag && `hartslag ${heel(hartslag)}`].filter(Boolean).join(", ") }))));
}

function toonMimir(gezondheid) {
  const vandaag = new Date().toLocaleDateString("sv-SE"), stand = vandaag + JSON.stringify(gezondheid);
  if (metingen && stand === getoond) return; // niets nieuws: laat staan wat je aan het bekijken bent
  getoond = stand;
  // Vóór de eerste ophaalbeurt met een hele week staat alleen gisteren in het bestand.
  metingen = { ...gezondheid, dagen: gezondheid.dagen ?? (gezondheid.gisteren ? [gezondheid.gisteren] : []) };
  for (const vak of document.querySelectorAll("[data-cijfers]")) vak.hidden = false;
  const { slaap: [nacht], batterij, gisteren, dagen, hrv, vo2max } = metingen;
  const pols = dagen.find(({ rustpols }) => rustpols), druk = dagen.find(({ stress }) => stress);
  const maandag = terug((new Date().getDay() + 6) % 7), week = dagen.filter(({ datum, minuten }) => datum >= maandag && minuten != null);
  vind("m-accu").classList.toggle("let", batterij?.nu < 40);
  vind("m-accu").querySelector("b").textContent = batterij?.nu ?? "–";
  vind("m-accu").querySelector(".boog").setAttribute("stroke-dasharray", `${batterij?.nu ?? 0} 100`);
  vind("m-wanneer").textContent = batterij ? `om ${klokTijd(batterij.tijd)}` : "";
  vind("m-nu").replaceChildren(...cijfers(
    ["HRV", hrv && `${hrv.nacht} ms`, hrv && (hrv.laag ? `normaal ${hrv.laag} tot ${hrv.hoog}` : HRV[hrv.stand])],
    ["Rusthartslag", pols?.rustpols, pols && kortDag(pols.datum)],
    ["Stress", druk?.stress, druk && `gemiddeld ${kortDag(druk.datum)}`],
    ["Stappen", gisteren?.stappen != null && heel(gisteren.stappen), gisteren && `${kortDag(gisteren.datum)}, doel ${heel(gisteren.doel || STAPDOEL)}`],
    ["Intensief", week.length > 0 && `${heel(week.reduce((som, { minuten }) => som + minuten, 0))} min`, `deze week, doel ${gisteren?.weekdoel ?? 150}`],
    ["VO2max", vo2max && cijfer(vo2max.waarde), vo2max && `conditie, ${kortDag(vo2max.datum)}`]));
  toonNacht(nacht);
  const regels = advies(metingen, vandaag);
  const regel = ({ ernst, tekst }) => maak("p", { className: ["", "let", "rust"][ernst], textContent: tekst });
  vind("m-briefing").replaceChildren(...regels.map(regel));
  const uitkomst = oordeel(metingen, vandaag);
  Object.assign(vind("m-oordeel"), { className: ["", "let", "rust"][uitkomst.ernst], textContent: uitkomst.tekst });
  vind("m-kort").replaceChildren(regel(uitkomst));
  toonTraining();
  toonRecent();
  toonTrends();
}

function toonNacht(nacht) {
  vind("h-nacht").hidden = !nacht;
  if (!nacht) return;
  vind("m-score").textContent = nacht.score == null ? "" : `score ${nacht.score}`;
  const totaal = nacht.slaap + (nacht.wakker ?? 0), fase = (naam, seconden) => [naam, seconden != null && duur(seconden), `${Math.round(seconden / totaal * 100)}%`, seconden / totaal];
  const samen = maak("dl", { className: "cijfers" }, ...cijfers(
    ["Geslapen", duur(nacht.slaap), kortDag(nacht.datum)],
    ["Nodig", nacht.nodig && duur(nacht.nodig), nacht.nodig && (nacht.slaap < nacht.nodig ? `${duur(nacht.nodig - nacht.slaap)} te weinig` : "gehaald")],
    ["In slaap", nacht.start && klokTijd(nacht.start)], ["Wakker om", nacht.eind && klokTijd(nacht.eind)]));
  vind("m-nacht").replaceChildren(samen, maak("dl", { className: "cijfers" }, ...cijfers(fase("Diep", nacht.diep), fase("REM", nacht.rem), fase("Licht", nacht.licht), fase("Wakker", nacht.wakker))));
}

function mimirZonderData(gekoppeld) {
  if (gekoppeld && metingen) return; // verversen lukt even niet: de vorige cijfers blijven staan
  metingen = null;
  for (const vak of document.querySelectorAll("[data-cijfers]")) vak.hidden = true;
  toonSchema();
  vind("m-oordeel").textContent = "";
  const uitleg = gekoppeld ? "Je cijfers laden lukt niet. MIMIR probeert het over 10 minuten opnieuw." : "Koppel eerst je Garmin in het ochtendrapport";
  vind("m-kort").textContent = uitleg; // dit vak is zelf al een link
  vind("m-briefing").replaceChildren(gekoppeld ? uitleg : maak("a", { href: "#gezondheid", textContent: uitleg }));
}

// De beginlijst staat in hud-prive. Wat je hier toevoegt of weghaalt, bewaart deze browser en gaat vóór op die lijst.
const EIGEN = "hud-training";
let beginlijst = [];
const eigenLog = () => { try { return JSON.parse(lees(EIGEN)) ?? {}; } catch { return {}; } };
const oefeningen = () => Object.entries({ ...Object.fromEntries(beginlijst), ...eigenLog() }).filter(([, sets]) => sets !== null);
function toonLog() {
  const lijst = oefeningen();
  vind("m-log").replaceChildren(...lijst.length ? lijst.map(([naam, sets]) => {
    const weg = maak("button", { type: "button", className: "tekst", textContent: "verwijder", onclick: () => bewaarOefening(naam, null) });
    weg.setAttribute("aria-label", "Verwijder " + naam);
    return maak("li", {}, maak("p", { textContent: naam }), maak("span", { textContent: sets }), weg);
  }) : [maak("li", { textContent: "Nog geen oefeningen. Zet hieronder je eerste." })]);
}
function bewaarOefening(naam, sets) {
  localStorage.setItem(EIGEN, JSON.stringify({ ...eigenLog(), [naam]: sets }));
  toonLog();
}
async function laadLog() {
  try { beginlijst = (lees(SLEUTEL) && await haalPrive("training.json")) || []; } catch (fout) { console.error(fout); }
  toonLog();
}

// Je eigen upper en lower staan in schema.json in hud-prive. De gewichten komen uit je laatste training.
let schema = null, dagNu = null;
// Aan de beurt is de dag na die van je laatste training.
const aanDeBeurt = () => { const laatste = metingen?.kracht?.[0] ? schemaDag(metingen.kracht[0]) : -1; return laatste < 0 ? null : (laatste + 1) % schema.dagen.length; };
function toonSchema() {
  if (!schema) return vind("s-oefeningen").replaceChildren(maak("li", { textContent: lees(SLEUTEL) ? "Je schema laden lukt niet." : "Koppel eerst je Garmin in het ochtendrapport." })), vind("s-dagen").replaceChildren();
  const beurt = aanDeBeurt(), dag = dagNu ?? beurt ?? 0;
  knoppen("s-dagen", schema.dagen.map(({ naam }, i) => naam + (i === beurt ? ", aan de beurt" : "")), dag, (i) => { dagNu = i; toonSchema(); });
  vind("s-oefeningen").replaceChildren(...schema.dagen[dag].oefeningen.map(({ naam, sets, tip, garmin }) => {
    const vorige = vorigeKeer(garmin);
    return maak("li", {}, maak("b", { textContent: naam }, ...tip ? [maak("small", { textContent: tip })] : []), maak("span", { textContent: `${sets} sets` }),
      maak("span", { textContent: vorige?.tekst ?? "" }, maak("small", { className: "mono", textContent: vorige ? kortDag(vorige.datum) : "Niet in je laatste trainingen." })));
  }));
}
// Deze drie gebruiken de cijfers én de namen uit het schema.
function toonTraining() { toonWorkout(); toonProgressie(); toonSchema(); }
async function laadSchema() {
  try { schema = lees(SLEUTEL) ? await haalPrive("schema.json") : null; } catch (fout) { console.error(fout); }
  if (metingen) toonTraining(); else toonSchema();
}

// Overleggen gaat via je eigen Claude: dit is de tekst die je daar plakt.
function overlegTekst(vraag) {
  const vandaag = new Date().toLocaleDateString("sv-SE"), delen = [`Je bent MIMIR, mijn coach voor gezondheid en krachttraining. Antwoord in het Nederlands, kort, duidelijk, streng en direct. Wees realistisch en geef geen extreme adviezen. Bij pijn, een blessure of klachten verwijs je me naar een huisarts of fysio. Gebruik alleen de cijfers hieronder en zeg het als er iets ontbreekt. Vandaag is het ${kortDag(vandaag)}.`];
  if (metingen) {
    const { slaap, hrv, kracht, activiteiten, gisteren, gewicht, vo2max } = metingen, dagen = metingen.dagen.slice(0, 7);
    delen.push("Advies uit de vaste regels van vandaag:\n" + [oordeel(metingen, vandaag), ...advies(metingen, vandaag)].map(({ tekst }) => "- " + tekst).join("\n"));
    delen.push("Slaap, laatste 7 nachten:\n" + slaap.slice(0, 7).map((nacht) => `- ${kortDag(nacht.datum)}: ${duur(nacht.slaap)}${nacht.score == null ? "" : `, score ${nacht.score}`}`).join("\n"));
    if (hrv) delen.push(`HRV: ${hrv.nacht} ms${hrv.week ? `, weekgemiddelde ${hrv.week} ms` : ""}${hrv.laag ? `, normaal voor mij ${hrv.laag} tot ${hrv.hoog} ms` : ""}`);
    if (gewicht?.length) delen.push(`Gewicht: ${kilo(gewicht[0].kilo)} op ${kortDag(gewicht[0].datum)}, ${kilo(gewicht.at(-1).kilo)} op ${kortDag(gewicht.at(-1).datum)}`);
    if (vo2max) delen.push(`VO2max: ${cijfer(vo2max.waarde)} op ${kortDag(vo2max.datum)}`);
    if (dagen.length) delen.push("Per dag:\n" + dagen.map((dag) => `- ${kortDag(dag.datum)}: ` + [dag.rustpols && `rusthartslag ${dag.rustpols}`, dag.batterij && `hoogste Body Battery ${dag.batterij}`, dag.hrv && `HRV ${dag.hrv}`, dag.stress && `stress ${dag.stress}`, dag.stappen != null && `${dag.stappen} stappen`].filter(Boolean).join(", ")).join("\n"));
    if (activiteiten?.length && gisteren) delen.push(`Activiteiten op ${kortDag(gisteren.datum)}: ` + activiteiten.map(({ soort, naam, duur: tijd }) => `${SPORTEN[soort?.replace(/_v2$/, "")] ?? naam ?? "activiteit"}${tijd ? ` (${duur(tijd)})` : ""}`).join(", "));
    if (kracht?.length) delen.push("Laatste krachttrainingen (herhalingen × kg per set):\n" + kracht.slice(0, 8).map((een) => `- ${kortDag(een.datum)}, ${een.naam ?? "training"}, ${een.minuten} min: ` + een.oefeningen.map((oefening) => `${naamVan(oefening.oefening)} ${setsVan(oefening)}`).join("; ")).join("\n"));
  }
  if (schema) delen.push(`Mijn eigen schema. Pas het niet aan, tenzij ik erom vraag:\n` + schema.dagen.map((dag) => `- ${dag.naam}: ` + dag.oefeningen.map((een) => `${een.naam} ${een.sets} sets`).join("; ")).join("\n"));
  return [...delen, "Mijn vraag: " + vraag].join("\n\n");
}
async function overleg(gebeurtenis) {
  gebeurtenis.preventDefault();
  const stand = vind("overlegstand"), vraag = vind("vraag").value.trim();
  if (!vraag) return;
  try { await navigator.clipboard.writeText(overlegTekst(vraag)); } catch (fout) {
    console.error(fout);
    stand.textContent = "Kopiëren lukt niet. Geef deze pagina toestemming voor het klembord en probeer het opnieuw.";
    return;
  }
  // Eerst kopiëren, dan openen: anders is deze pagina niet meer actief en weigert de browser het kopiëren.
  open("https://claude.ai/new", "_blank", "noopener");
  stand.replaceChildren("Gekopieerd. Plak de tekst in Claude. Ging Claude niet open? ", maak("a", { href: "https://claude.ai/new", target: "_blank", rel: "noopener", textContent: "Open Claude" }));
}
