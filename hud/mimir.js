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
  const gemeten = batterij && new Date(batterij.tijd).toLocaleDateString("sv-SE");
  if (gemeten < vandaag) zeg(1, `Nog geen Body Battery van vandaag. De laatste stand was ${batterij.nu} op ${kortDag(gemeten)}.`);
  else if (batterij) {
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
  const dagenOud = nacht ? Math.round((Date.parse(vandaag) - Date.parse(nacht.datum)) / 86400000) : 0;
  if (dagenOud > 2) return { ernst: 1, tekst: `Je cijfers lopen ${dagenOud} dagen achter. Synchroniseer je horloge. Helpt dat niet, dan is je Garmin-sleutel misschien verlopen` };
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
// ideaal: de punten van een streeflijn. Die mag verder lopen dan je metingen.
function grafiek(punten, schrijf, { staaf, band, ideaal } = {}) {
  const tijd = ({ datum }) => Date.parse(datum + "T12:00Z") / 86400000, waarden = punten.map(({ waarde }) => waarde);
  const alle = [...waarden, ...band ?? [], ...(ideaal ?? []).map(({ waarde }) => waarde)];
  const eerste = Math.min(tijd(punten[0]), ...ideaal ? [tijd(ideaal[0])] : []), dagen = tijd((ideaal ?? punten).at(-1)) - eerste + 1;
  const laag = Math.min(...alle), hoog = Math.max(...alle), rand = (hoog - laag) * .1 || 1;
  const onder = staaf ? 0 : laag - rand, boven = staaf ? hoog || 1 : hoog + rand;
  const x = (punt) => (tijd(punt) - eerste + .5) / dagen * 100, y = (waarde) => 100 - (waarde - onder) / (boven - onder) * 100;
  const teken = (soort, eigen) => { const el = document.createElementNS(SVG, soort); for (const naam in eigen) el.setAttribute(naam, eigen[naam]); return el; };
  const beeld = teken("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" }), stip = maak("i", {});
  if (band) beeld.append(teken("rect", { class: "band", x: 0, width: 100, y: y(band[1]), height: y(band[0]) - y(band[1]) }));
  if (staaf) beeld.append(...punten.map((punt) => teken("rect", { x: x(punt) - 35 / dagen, width: 70 / dagen, y: y(punt.waarde), height: 100 - y(punt.waarde) })));
  const streef = (datum) => ideaal?.findLast((een) => een.datum <= datum)?.waarde;
  if (ideaal) beeld.append(teken("polyline", { class: "ideaal", points: ideaal.map((punt) => `${x(punt)},${y(punt.waarde)}`).join(" ") }));
  if (!staaf) beeld.append(teken("polyline", { points: punten.map((punt) => `${x(punt)},${y(punt.waarde)}`).join(" ") }));
  const samen = ideaal ? "Wijs een training aan voor de waarde." : punten.length > 1 ? `gem. ${schrijf(gemiddeld(waarden))}, laagste ${schrijf(Math.min(...waarden))}, hoogste ${schrijf(Math.max(...waarden))}` : "één meting";
  const vlak = maak("div", { className: "grafiek" }, beeld, stip), voet = maak("p", { className: "mono", textContent: samen });
  const zet = (punt) => { stip.style.left = x(punt) + "%"; stip.style.top = y(punt.waarde) + "%"; };
  zet(punten.at(-1));
  vlak.onpointermove = vlak.onpointerdown = ({ clientX }) => {
    const vak = vlak.getBoundingClientRect(), plek = (clientX - vak.left) / vak.width * 100;
    const punt = punten.reduce((beste, een) => Math.abs(x(een) - plek) < Math.abs(x(beste) - plek) ? een : beste);
    zet(punt);
    voet.textContent = `${kortDag(punt.datum)}: ${schrijf(punt.waarde)}${streef(punt.datum) ? `, ideaal ${schrijf(streef(punt.datum))}` : ""}`;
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
  const records = herkend(training) ? recordsTussen(training.datum, training.datum) : [];
  vind("w-oefeningen").replaceChildren(...oefeningen.map((een) => {
    const vorige = herkend(training) && vorigeKeer(schema?.dagen.flatMap((een) => een.oefeningen).find(({ garmin }) => garmin.includes(een.oefening))?.garmin ?? [een.oefening], training);
    return maak("li", {}, maak("h3", { textContent: naamVan(een.oefening) }, ...records.some(({ naam }) => naam === naamVan(een.oefening)) ? [maak("span", { className: "merkje", textContent: "Record" })] : []),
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

const middelste = (lijst) => { const rij = [...lijst].sort((a, b) => a - b), half = rij.length >> 1; return rij.length % 2 ? rij[half] : (rij[half - 1] + rij[half]) / 2; };
const gemiddeld = (lijst) => lijst.reduce((som, waarde) => som + waarde, 0) / lijst.length;
const oudEerst = () => (metingen?.kracht ?? []).filter(herkend).toReversed();

// Per oefening het hoogste gewicht van elke training, en of er een record bij zat: een zwaarder gewicht, of meer herhalingen dan ooit op een gewicht dat je al eens deed.
// De eerste twee keer telt niet: dan is er nog niets te verslaan.
function voortgang() {
  const perNaam = {}, gedaan = {};
  for (const training of oudEerst()) {
    const nu = {};
    for (const een of training.oefeningen) if (een.kilo) {
      const naam = naamVan(een.oefening), dag = nu[naam] ??= { waarde: 0, reeksen: [], sets: [] };
      dag.waarde = Math.max(dag.waarde, een.kilo);
      dag.reeksen.push(...een.reeksen ?? []);
      // Zonder losse sets schat de HUD je herhalingen. Daarmee haal je zelf geen record, maar je moet ze wel verslaan.
      dag.sets.push(...setsOfSchatting(een) ?? [{ keer: Math.ceil(een.herhalingen / een.sets) || 0, kilo: een.kilo }]);
    }
    for (const naam in nu) {
      const { waarde, reeksen, sets } = nu[naam], eerder = perNaam[naam] ??= [], oud = gedaan[naam] ??= [];
      const zwaarder = eerder.every((punt) => punt.waarde < waarde);
      const meer = reeksen.filter((set) => set.kilo >= waarde * .8 && oud.some((ander) => ander.kilo === set.kilo) && oud.every((ander) => ander.kilo < set.kilo || ander.keer < set.keer)).sort((x, y) => y.kilo - x.kilo || y.keer - x.keer)[0]; // onder 80% is het een opwarmset
      eerder.push({ datum: training.datum, waarde, record: eerder.length >= 2 && Boolean(zwaarder || meer), prestatie: zwaarder || !meer ? kilo(waarde) : `${meer.keer} ${meer.keer === 1 ? "herhaling" : "herhalingen"} op ${kilo(meer.kilo)}` });
      oud.push(...sets);
    }
  }
  return perNaam;
}
const recordsTussen = (van, tot) => Object.entries(voortgang()).flatMap(([naam, punten]) => punten.filter(({ datum, record }) => record && datum >= van && datum <= tot).map((punt) => ({ naam, ...punt })));

// Hoe een sessie ging: het gewicht per set van elke oefening, vergeleken met je vorige 4 keer. De middelste oefening telt, zodat één uitschieter niets zegt.
function sessies() {
  const eerder = {};
  return oudEerst().map((training) => {
    const delen = [];
    for (const { oefening, sets, volume } of training.oefeningen) {
      if (!volume || !sets) continue;
      const vorige = eerder[naamVan(oefening)] ??= [];
      if (vorige.length >= 2) delen.push(volume / sets / middelste(vorige.slice(-4)));
      vorige.push(volume / sets);
    }
    return { datum: training.datum, start: training.start, score: delen.length >= 3 ? middelste(delen) * 100 : null };
  });
}

let groepNu = null;
function toonProgressie() {
  const perNaam = voortgang(), eigen = (schema?.dagen ?? []).map((dag) => [dag.naam, dag.oefeningen.map(({ naam }) => naam)]), bekend = eigen.flatMap(([, namen]) => namen);
  const groepen = [...eigen, ["Overig", Object.keys(perNaam).filter((naam) => !bekend.includes(naam))]].map(([naam, namen]) => [naam, namen.filter((een) => perNaam[een]?.length > 1)]).filter(([, namen]) => namen.length);
  vind("h-voortgang").hidden = !groepen.length;
  if (!groepen.length) return;
  const laatste = metingen.kracht[0] ? schemaDag(metingen.kracht[0]) : 0, nu = groepen[groepNu ?? Math.max(0, laatste)] ? groepNu ?? Math.max(0, laatste) : 0;
  knoppen("p-groepen", groepen.map(([naam]) => naam), nu, (i) => { groepNu = i; toonProgressie(); });
  const nieuw = recordsTussen(terug(6), terug(0)).length;
  vind("p-stand").textContent = nieuw ? `${nieuw} ${nieuw === 1 ? "record" : "records"} in 7 dagen` : "";
  vind("p-oefeningen").replaceChildren(...groepen[nu][1].map((naam) => {
    const punten = perNaam[naam], verschil = punten.at(-1).waarde - punten[0].waarde, beste = punten.findLast(({ record }) => record);
    return maak("li", {}, maak("h3", { textContent: naam }, maak("b", { textContent: kilo(punten.at(-1).waarde), title: kortDag(punten.at(-1).datum) })), grafiek(punten, kilo),
      maak("p", { className: "mono", textContent: `${verschil > 0 ? "+" : ""}${cijfer(verschil)} kg sinds ${kortDag(punten[0].datum)}, ${punten.length} trainingen` }),
      ...beste ? [maak("p", { className: "mono" }, ...beste.datum >= terug(6) ? [maak("span", { className: "merkje", textContent: "Nieuw" }), " "] : [], `Laatste record: ${beste.prestatie}, ${kortDag(beste.datum)}`)] : []);
  }));
}

// ---------- Weekrapport ----------
const dagErbij = (datum, dagen) => new Date(Date.parse(datum + "T12:00Z") + dagen * 86400000).toISOString().slice(0, 10);
const maandagVan = (datum) => dagErbij(datum, -(new Date(datum + "T12:00Z").getUTCDay() + 6) % 7);
// Bedtijd als getal: na middernacht telt door, dus 01:30 is 25,5.
const bedtijd = ({ start }) => { const tijd = new Date(start), uur = tijd.getHours() + tijd.getMinutes() / 60; return uur < 12 ? uur + 24 : uur; };
const alsTijd = (uur) => { const minuten = Math.round(uur * 60) % 1440; return `${String(Math.floor(minuten / 60)).padStart(2, "0")}:${String(minuten % 60).padStart(2, "0")}`; };

// Wat goed ging en wat beter moet in de week vanaf deze maandag. Vaste regels, het belangrijkste eerst.
function weekrapport(maandag, vandaag) {
  const zondag = dagErbij(maandag, 6), klaar = zondag < vandaag, goed = [], beter = [];
  const inWeek = (lijst, begin = maandag) => (lijst ?? []).filter(({ datum }) => datum >= begin && datum <= dagErbij(begin, 6));
  const vorige = dagErbij(maandag, -7), nachten = inWeek(metingen.slaap), dagen = inWeek(metingen.dagen), kracht = inWeek(metingen.kracht), { gisteren, hrv } = metingen;
  const van = (lijst, veld) => lijst.map((een) => een[veld]).filter((waarde) => waarde != null);
  if (nachten.length) {
    const slaap = gemiddeld(van(nachten, "slaap")), toen = van(inWeek(metingen.slaap, vorige), "slaap"), verschil = toen.length >= 3 ? slaap - gemiddeld(toen) : 0;
    const erbij = Math.abs(verschil) >= 900 ? `, ${duur(Math.abs(verschil))} ${verschil > 0 ? "meer" : "minder"} dan de week ervoor` : "";
    (slaap >= 25200 ? goed : beter).push(`Je sliep gemiddeld ${duur(slaap)}${erbij}.${slaap >= 25200 ? "" : " Dat is te weinig: mik op minstens 7 uur."}`);
    const kort = nachten.filter((nacht) => nacht.slaap < 21600);
    if (kort.length) beter.push(`${kort.length} ${kort.length === 1 ? "nacht" : "nachten"} onder de 6 uur (${kort.map((nacht) => `${kortDag(nacht.datum)}: ${duur(nacht.slaap)}`).reverse().join(", ")}). Daar herstel je niet van.`);
    const naarBed = nachten.filter(({ start }) => start).map(bedtijd);
    if (naarBed.length >= 3) {
      const vroeg = Math.min(...naarBed), laat = Math.max(...naarBed);
      if (laat - vroeg > 2.5) beter.push(`Je viel in slaap tussen ${alsTijd(vroeg)} en ${alsTijd(laat)}. Kies een vaste bedtijd.`);
      else if (laat - vroeg <= 1.5) goed.push(`Vaste bedtijd: tussen ${alsTijd(vroeg)} en ${alsTijd(laat)}.`);
    }
  }
  const datums = [...new Set(van(kracht, "datum"))].sort();
  if (kracht.length >= 3) goed.push(`${kracht.length} krachttrainingen gedaan.`);
  else if (klaar) beter.push(kracht.length ? `Maar ${kracht.length} ${kracht.length === 1 ? "krachttraining" : "krachttrainingen"}. Plan er volgende week minstens 3.` : "Geen krachttraining gedaan.");
  if (klaar && kracht.length >= 2) for (const [i, { naam }] of (schema?.dagen ?? []).entries()) if (!kracht.some((training) => schemaDag(training) === i)) beter.push(`Je sloeg ${naam.toLowerCase()} over. Train beide elke week.`);
  const reeks = datums.reduce((lopend, datum) => { lopend.nu = datums.includes(dagErbij(datum, -1)) ? lopend.nu + 1 : 1; lopend.meest = Math.max(lopend.meest, lopend.nu); return lopend; }, { nu: 0, meest: 0 }).meest;
  if (reeks >= 4) beter.push(`${reeks} dagen achter elkaar krachttraining. Plan een rustdag, dan word je sterker van wat je doet.`);
  for (const { naam, prestatie, datum } of recordsTussen(maandag, zondag).filter((een, i, alle) => alle[i + 1]?.naam !== een.naam)) goed.push(`Record op ${naam.toLowerCase()}: ${prestatie} (${kortDag(datum)}).`);
  const scores = van(inWeek(sessies()), "score");
  if (scores.length) {
    const sessie = Math.round(gemiddeld(scores));
    if (sessie >= 103) goed.push(`Je sessies waren ${sessie - 100}% zwaarder dan je vorige keren.`);
    else if (sessie <= 95) beter.push(`Je sessies waren ${100 - sessie}% lichter dan je vorige keren. Kijk naar je slaap en eten.`);
  }
  const minuten = van(dagen, "minuten"), doel = gisteren?.weekdoel;
  if (minuten.length && doel) {
    const samen = minuten.reduce((som, waarde) => som + waarde, 0);
    if (samen >= doel) goed.push(`Weekdoel gehaald: ${heel(samen)} van ${doel} intensieve minuten.`);
    else if (klaar) beter.push(`${heel(samen)} van ${doel} intensieve minuten. Tennis of hardlopen telt hiervoor het snelst.`);
  }
  const stappen = van(dagen, "stappen");
  if (stappen.length >= 3) {
    const samen = gemiddeld(stappen), stapdoel = gisteren?.doel || STAPDOEL;
    if (samen >= stapdoel) goed.push(`Gemiddeld ${heel(samen)} stappen per dag.`);
    else if (samen < stapdoel * .6) beter.push(`Maar ${heel(samen)} stappen per dag. Loop elke dag een blok extra.`);
  }
  const hrvs = van(dagen, "hrv");
  if (hrvs.length >= 3 && hrv?.laag) (gemiddeld(hrvs) >= hrv.laag ? goed : beter).push(gemiddeld(hrvs) >= hrv.laag ? `HRV gemiddeld ${heel(gemiddeld(hrvs))} ms: je lichaam herstelt goed.` : `HRV gemiddeld ${heel(gemiddeld(hrvs))} ms, onder normaal voor jou. Neem meer rust.`);
  return { goed, beter, klaar };
}

let weekNu = null;
function toonWeek() {
  const vandaag = terug(0), deze = maandagVan(vandaag), vroegste = metingen.slaap.at(-1)?.datum ?? vandaag;
  const weken = [0, 1, 2, 3].map((i) => dagErbij(deze, -7 * i)).filter((maandag, i) => !i || dagErbij(maandag, 6) >= vroegste);
  // Aan het begin van de week is er nog weinig te melden: laat dan de vorige week zien.
  const nu = weekNu ?? (dagErbij(deze, 3) > vandaag && weken[1] ? 1 : 0), maandag = weken[nu], { goed, beter, klaar } = weekrapport(maandag, vandaag);
  knoppen("r-weken", weken.map((datum, i) => ["Deze week", "Vorige week"][i] ?? `Week van ${datumDeel(new Date(datum + "T12:00"), { day: "numeric", month: "short" })}`), nu, (i) => { weekNu = i; toonWeek(); });
  vind("r-stand").textContent = klaar ? "" : "week is nog bezig";
  const scores = sessies(), records = recordsTussen(maandag, dagErbij(maandag, 6));
  vind("r-dagen").replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) => dagErbij(maandag, i)).map((datum) => {
    const nacht = metingen.slaap.find((een) => een.datum === datum), sessie = scores.filter((een) => een.datum === datum), balk = maak("div", { className: nacht?.slaap < 21600 ? "staaf kort" : "staaf" }, deelBalk(nacht?.slaap / 36000));
    const sporten = (metingen.recent ?? metingen.kracht?.map((een) => ({ ...een, soort: "strength_training", duur: een.minuten * 60 })) ?? []).filter((een) => een.datum === datum).toReversed();
    return maak("li", {}, maak("span", { textContent: datumDeel(new Date(datum + "T12:00"), { weekday: "short", day: "numeric" }) }), balk,
      maak("div", {}, maak("b", { textContent: nacht ? duur(nacht.slaap) : "–" }), maak("small", { className: "mono", textContent: nacht ? `slaap${nacht.score == null ? "" : `, score ${nacht.score}`}` : datum > vandaag ? "" : "geen meting" })),
      ...sporten.map(({ soort, naam, duur: tijd, start }) => {
        const kracht = soort === "strength_training", score = kracht && sessie.find((een) => een.start === start)?.score;
        return maak("div", { className: "sport" }, kracht ? naam ?? "Kracht" : SPORTEN[soort?.replace(/_v2$/, "")] ?? naam ?? "Activiteit", maak("small", { className: "mono", textContent: [tijd && duur(tijd), score && `sessie ${Math.round(score)}%`].filter(Boolean).join(", ") }));
      }),
      ...records.filter((een) => een.datum === datum).map(({ naam }) => maak("small", { className: "mono" }, maak("span", { className: "merkje", textContent: "Record" }), " " + naam)));
  }));
  const regels = (lijst, klasse, leeg) => lijst.length ? lijst.map((tekst, i) => maak("p", { className: klasse && !i ? "rust" : klasse, textContent: tekst })) : [maak("p", { className: klasse, textContent: leeg })];
  vind("r-goed").replaceChildren(...regels(goed, "", "Nog niets om te vieren."));
  vind("r-beter").replaceChildren(...regels(beter, "let", klaar ? "Niets. Volhouden." : "Nog niets opvallends."));
}

// ---------- Verbanden ----------
// Rangcorrelatie (Spearman): gaat het één omhoog als het ander omhoog gaat? 1 = altijd, 0 = geen verband, -1 = precies andersom. Uitschieters tellen zo minder zwaar.
function samenhang(punten) {
  const rang = (veld) => { const rij = punten.map((punt) => punt[veld]).sort((a, b) => a - b); return punten.map((punt) => (rij.indexOf(punt[veld]) + rij.lastIndexOf(punt[veld])) / 2); };
  const x = rang("x"), y = rang("y"), midden = (punten.length - 1) / 2, som = (tel) => x.reduce((totaal, _, i) => totaal + tel(x[i] - midden, y[i] - midden), 0);
  return som((a, b) => a * b) / Math.sqrt(som((a) => a * a) * som((_, b) => b * b)) || 0;
}
// Puur toeval komt ongeveer 1 op de 100 keer boven deze grens. Streng, want er staan 6 verbanden naast elkaar.
const DUIDELIJK = (aantal) => 2.6 / Math.sqrt(aantal), MINSTENS = 12;
function verbanden() {
  const nacht = Object.fromEntries(metingen.slaap.map((een) => [een.datum, een])), dag = Object.fromEntries(metingen.dagen.map((een) => [een.datum, een]));
  const training = sessies(), procent = (waarde) => Math.round(waarde) + "%", vandaag = terug(0);
  const uurVan = ({ start }) => start ? Number(start.slice(0, 2)) + Number(start.slice(3)) / 60 : null;
  return [
    ["Slaapduur en je sessie", training.map(({ datum, score }) => ({ datum, x: nacht[datum]?.slaap, y: score })), duur, procent, ["kort geslapen", "lang geslapen"], "sessie"],
    ["Slaapscore en je sessie", training.map(({ datum, score }) => ({ datum, x: nacht[datum]?.score, y: score })), heel, procent, ["lage slaapscore", "hoge slaapscore"], "sessie"],
    ["HRV en je sessie", training.map(({ datum, score }) => ({ datum, x: dag[datum]?.hrv, y: score })), (waarde) => heel(waarde) + " ms", procent, ["lage HRV", "hoge HRV"], "sessie"],
    ["Bedtijd en je slaapscore", metingen.slaap.map((een) => ({ datum: een.datum, x: een.start ? bedtijd(een) : null, y: een.score })), alsTijd, heel, ["vroeg in slaap", "laat in slaap"], "slaapscore"],
    // Vandaag is nog niet voorbij, dus die stress telt niet mee.
    ["Slaapduur en stress overdag", metingen.dagen.filter(({ datum }) => datum < vandaag).map(({ datum, stress }) => ({ datum, x: nacht[datum]?.slaap, y: stress })), duur, heel, ["kort geslapen", "lang geslapen"], "stress"],
    ["Hoe laat je traint en je slaap erna", oudEerst().map((een) => ({ datum: een.datum, x: uurVan(een), y: nacht[dagErbij(een.datum, 1)]?.score })), alsTijd, heel, ["vroeg getraind", "laat getraind"], "slaapscore"],
  ].map(([naam, alle, schrijfX, schrijfY, groepen, wat]) => {
    const punten = alle.filter(({ x, y }) => x != null && y != null), grens = punten.length ? middelste(punten.map(({ x }) => x)) : 0;
    const laag = punten.filter(({ x }) => x < grens), hoog = punten.filter(({ x }) => x >= grens), sterkte = samenhang(punten), genoeg = punten.length >= MINSTENS && laag.length > 2;
    const duidelijk = genoeg && Math.abs(sterkte) >= DUIDELIJK(punten.length);
    const conclusie = !genoeg ? "Te weinig metingen voor een conclusie." : duidelijk ? `Duidelijk verband: ${groepen[1]} gaat bij jou samen met ${wat === "stress" ? (sterkte > 0 ? "meer" : "minder") : sterkte > 0 ? "een hogere" : "een lagere"} ${wat}.` : "Geen duidelijk verband in je cijfers tot nu toe.";
    return { naam, punten, schrijfX, schrijfY, duidelijk, conclusie, vergelijk: genoeg ? groepen.map((groep, i) => `${groep} (${i ? "vanaf" : "tot"} ${schrijfX(grens)}): ${wat} ${schrijfY(gemiddeld([laag, hoog][i].map(({ y }) => y)))}`) : [] };
  });
}
function puntenwolk({ punten, schrijfX, schrijfY }) {
  const grenzen = (veld) => { const lijst = punten.map((punt) => punt[veld]); return [Math.min(...lijst), Math.max(...lijst)]; };
  const [links, rechts] = grenzen("x"), [onder, boven] = grenzen("y"), voet = maak("p", { className: "mono assen" }), vlak = maak("div", { className: "grafiek" });
  const plek = ({ x, y }) => [4 + (x - links) / (rechts - links || 1) * 92, 92 - (y - onder) / (boven - onder || 1) * 84];
  const assen = () => voet.replaceChildren(maak("span", { textContent: schrijfX(links) }), maak("span", { textContent: `${punten.length} metingen` }), maak("span", { textContent: schrijfX(rechts) }));
  const stippen = punten.map((punt) => { const stip = maak("i", { className: "punt" }), [x, y] = plek(punt); stip.style.left = x + "%"; stip.style.top = y + "%"; return stip; });
  vlak.append(...stippen);
  const uit = () => { stippen.forEach((stip) => stip.classList.add("punt")); assen(); };
  vlak.onpointermove = vlak.onpointerdown = ({ clientX, clientY }) => {
    const vak = vlak.getBoundingClientRect(), afstand = (punt) => { const [x, y] = plek(punt); return Math.hypot(x / 100 * vak.width - clientX + vak.left, y / 100 * vak.height - clientY + vak.top); };
    const punt = punten.reduce((beste, een) => afstand(een) < afstand(beste) ? een : beste);
    stippen.forEach((stip, i) => stip.classList.toggle("punt", punten[i] !== punt));
    voet.textContent = `${kortDag(punt.datum)}: ${schrijfX(punt.x)}, ${schrijfY(punt.y)}`;
  };
  vlak.onpointerleave = uit;
  uit();
  return maak("div", {}, vlak, voet);
}
function toonVerbanden() {
  const lijst = verbanden().filter(({ punten }) => punten.length > 2);
  vind("h-verbanden").hidden = !lijst.length;
  vind("v-lijst").replaceChildren(...lijst.map((een) => maak("li", {}, maak("h3", { textContent: een.naam }), maak("p", { textContent: een.conclusie }), puntenwolk(een),
    ...een.vergelijk.map((tekst) => maak("p", { className: "mono", textContent: tekst })))));
}

function toonRecent() {
  const lijst = metingen?.recent ?? [];
  vind("h-recent").hidden = !lijst.length;
  vind("m-recent").replaceChildren(...lijst.slice(0, 7).map(({ datum, soort, naam, duur: tijd, afstand, calorieen, hartslag }) => maak("li", {},
    maak("h3", { textContent: SPORTEN[soort?.replace(/_v2$/, "")] ?? naam ?? "Activiteit" }), maak("b", { textContent: tijd ? duur(tijd) : "" }),
    maak("small", { className: "mono", textContent: [kortDag(datum), afstand && cijfer(afstand / 1000) + " km", calorieen && heel(calorieen) + " kcal", hartslag && `hartslag ${heel(hartslag)}`].filter(Boolean).join(", ") }))));
}

function toonMimir(gezondheid) {
  const vandaag = new Date().toLocaleDateString("sv-SE"), stand = vandaag + JSON.stringify(gezondheid);
  if (metingen && stand === getoond) return; // niets nieuws: laat staan wat je aan het bekijken bent
  getoond = stand;
  if (!metingen) {
    vind("m-ververs").hidden = false;
    vind("m-sleutel").hidden = true;
    vind("m-verversstand").textContent = "Haalt alle cijfers op deze pagina opnieuw op bij Garmin.";
  }
  // Vóór de eerste ophaalbeurt met een hele week staat alleen gisteren in het bestand.
  metingen = { ...gezondheid, dagen: gezondheid.dagen ?? (gezondheid.gisteren ? [gezondheid.gisteren] : []) };
  for (const vak of document.querySelectorAll("[data-cijfers]")) vak.hidden = false;
  const { slaap: [nacht], batterij, gisteren, dagen, hrv, vo2max } = metingen;
  const pols = dagen.find(({ rustpols }) => rustpols), druk = dagen.find(({ stress }) => stress);
  const maandag = terug((new Date().getDay() + 6) % 7), week = dagen.filter(({ datum, minuten }) => datum >= maandag && minuten != null);
  vind("m-accu").classList.toggle("let", batterij?.nu < 40);
  vind("m-accu").querySelector("b").textContent = batterij?.nu ?? "–";
  vind("m-accu").querySelector(".boog").setAttribute("stroke-dasharray", `${batterij?.nu ?? 0} 100`);
  vind("m-wanneer").textContent = batterij ? omTijd(batterij.tijd) : "";
  vind("m-nu").replaceChildren(...cijfers(
    ["HRV", hrv && `${hrv.nacht} ms`, hrv && (hrv.laag ? `normaal ${hrv.laag} tot ${hrv.hoog}` : HRV[hrv.stand])],
    ["Rusthartslag", pols?.rustpols, pols && kortDag(pols.datum)],
    ["Stress", druk?.stress, druk && `gemiddeld ${kortDag(druk.datum)}`],
    ["Stappen", gisteren?.stappen != null && heel(gisteren.stappen), gisteren && `${kortDag(gisteren.datum)}, doel ${heel(gisteren.doel || STAPDOEL)}`],
    ["Intensief", week.length > 0 && `${heel(week.reduce((som, { minuten }) => som + minuten, 0))} min`, `deze week, doel ${gisteren?.weekdoel ?? 150}`],
    ["VO2max", vo2max && cijfer(vo2max.waarde), vo2max && `conditie, ${kortDag(vo2max.datum)}`]));
  toonNacht(nacht);
  const regels = advies(metingen, vandaag);
  vind("m-briefing").replaceChildren(...regels.map(adviesRegel));
  toonTraining();
  toonRecent();
  toonTrends();
}

const adviesRegel = ({ ernst, tekst }) => maak("p", { className: ["", "let", "rust"][ernst], textContent: tekst });
// Toont in Health een vak voor een nieuwe GitHub-sleutel, met de reden.
function vraagSleutel(reden, na = "") {
  vind("m-sleutel").hidden = false;
  vind("m-verversstand").replaceChildren(reden + " ", maak("a", { href: vind("koppel").querySelector("a").href, target: "_blank", rel: "noopener", textContent: "Maak een nieuwe sleutel bij GitHub" }), `, kies alleen hud-prive en plak hem hieronder.${na}`);
}
// Laat GitHub nu nieuwe cijfers bij Garmin ophalen. Dat mag alleen als de sleutel ook het recht "Actions: Read and write" heeft.
async function ververs() {
  const knop = vind("m-ververs"), meld = (...tekst) => vind("m-verversstand").replaceChildren(...tekst);
  const github = async (pad, opties) => {
    const antwoord = await fetch(new URL("../actions/workflows/slaap.yml/" + pad, PRIVE), { cache: "no-store", headers: { Authorization: "Bearer " + lees(SLEUTEL), Accept: "application/vnd.github+json", ...opties?.body && { "Content-Type": "application/json" } }, signal: AbortSignal.timeout(12000), ...opties });
    if (!antwoord.ok) throw Object.assign(new Error("status " + antwoord.status), { status: antwoord.status });
    return antwoord;
  };
  const laatste = async () => (await (await github("runs?event=workflow_dispatch&per_page=1")).json()).workflow_runs[0];
  let magLezen = false;
  vind("m-sleutel").hidden = true;
  knop.disabled = true;
  meld("Nieuwe cijfers ophalen bij Garmin…");
  try {
    const vorige = (await laatste())?.id;
    magLezen = true;
    await github("dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
    const einde = Date.now() + 180000;
    let beurt;
    while (Date.now() < einde && !(beurt && beurt.id !== vorige && beurt.status === "completed")) {
      await new Promise((klaar) => setTimeout(klaar, 5000));
      beurt = await laatste().catch(() => beurt); // één gemiste controle is niet erg
    }
    if (!beurt || beurt.id === vorige || beurt.status !== "completed") return meld("GitHub is nog bezig. Nieuwe cijfers verschijnen hier vanzelf als het klaar is.");
    if (beurt.conclusion !== "success") return meld("Ophalen bij Garmin is mislukt. Probeer het later opnieuw. Blijft het mislukken, dan is je Garmin-sleutel misschien verlopen: ",
      maak("a", { href: "https://connect.garmin.com/app/settings/personalApiToken", target: "_blank", rel: "noopener", textContent: "maak een nieuwe" }), " en bewaar hem ", maak("a", { href: "https://github.com/stefanbru9/hud-prive/settings/secrets/actions", target: "_blank", rel: "noopener", textContent: "als secret GARMIN_API_KEY" }), ".");
    await laadSlaap();
    meld(`Alles opgehaald om ${klokTijd(Date.now())}. Is je Body Battery ouder? Open dan Garmin Connect, zodat je horloge synchroniseert, en ververs opnieuw.`);
  } catch (fout) {
    console.error(fout);
    if ([401, 403, 404].includes(fout.status)) {
      return vraagSleutel(fout.status === 401 ? "De sleutel in deze browser is verlopen of ingetrokken." : magLezen ? "De sleutel in deze browser mag Actions alleen lezen, niet starten." : "De sleutel in deze browser heeft geen recht op Actions. Dat kan een andere sleutel zijn dan die je hebt aangepast.", ` (GitHub gaf code ${fout.status}.)`);
    }
    if (fout.status) return meld(`GitHub weigerde het verzoek met code ${fout.status}. Probeer het later opnieuw.`);
    meld("GitHub is niet bereikbaar. Probeer het later opnieuw.");
  } finally { knop.disabled = false; }
}

function toonKort() {
  const vandaag = terug(0);
  const uitkomst = oordeel(metingen, vandaag);
  Object.assign(vind("m-oordeel"), { className: ["", "let", "rust"][uitkomst.ernst], textContent: uitkomst.tekst });
  const records = recordsTussen(terug(2), vandaag).filter((een, i, alle) => alle[i + 1]?.naam !== een.naam);
  vind("m-kort").replaceChildren(adviesRegel(uitkomst), ...records.length ? [adviesRegel({ ernst: 0, tekst: `Nieuw record: ${records.map(({ naam, prestatie }) => `${naam.toLowerCase()} ${prestatie}`).join(", ")}` })] : []);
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
  vind("m-ververs").hidden = true;
  if (!gekoppeld) vraagSleutel(lees(SLEUTEL) ? "GitHub weigert de sleutel in deze browser, dus je cijfers zijn niet te lezen." : "Er staat nog geen sleutel van GitHub in deze browser, dus je cijfers zijn niet te lezen.");
  const uitleg = gekoppeld ? "Je cijfers laden lukt niet. MIMIR probeert het zo opnieuw." : "Vul eerst je sleutel van GitHub in, bovenaan Health.";
  vind("m-kort").textContent = vind("m-briefing").textContent = uitleg;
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
  try { beginlijst = (lees(SLEUTEL) && await haalPrive("training.json")) || []; } catch (fout) { console.error(fout); beginlijst = await bewaarde(PRIVE + "training.json") ?? beginlijst; }
  toonLog();
}

// Je eigen upper en lower staan in schema.json in hud-prive. De gewichten komen uit je laatste training.
let schema = null, dagNu = null;
// Aan de beurt is de dag na die van je laatste training.
const aanDeBeurt = () => { const laatste = metingen?.kracht?.[0] ? schemaDag(metingen.kracht[0]) : -1; return laatste < 0 ? null : (laatste + 1) % schema.dagen.length; };
// De losse sets van een oefening. Zijn er alleen totalen, dan is dit een schatting: één lichtere opwarmset en de rest op het hoogste gewicht.
function setsOfSchatting({ reeksen: losse, sets, herhalingen, kilo: gewicht, volume }) {
  if (losse) return losse;
  const keer = Math.floor(herhalingen / sets), eerste = herhalingen - keer * (sets - 1), opwarm = (volume - keer * (sets - 1) * gewicht) / eerste;
  return sets > 1 && opwarm > 0 && opwarm <= gewicht ? [{ keer: eerste, kilo: Math.round(opwarm * 2) / 2 }, ...Array(sets - 1).fill({ keer, kilo: gewicht })] : null;
}
// Garmin bewaart afgeronde kilo's. Op een apparaat in pounds hoort daar het dichtstbijzijnde vijftal bij.
const POND = .45359237, inPond = (sets) => sets?.map((set) => ({ ...set, kilo: Math.round(set.kilo / POND / 5) * 5 }));
const krachtVan = ({ keer, kilo: gewicht }) => gewicht * (1 + keer / 30); // schatting van je maximum (formule van Epley)
// Alle keren dat je een oefening deed, nieuwste eerst.
const kerenVan = (garmin, pond) => (metingen?.kracht ?? []).filter(herkend).flatMap(({ datum, oefeningen }) => oefeningen.filter(({ oefening }) => garmin.includes(oefening)).map((een) => ({ datum, geschat: !een.reeksen, sets: pond ? inPond(setsOfSchatting(een)) : setsOfSchatting(een) }))).filter(({ sets }) => sets);
// Het doel voor de volgende keer: eerst meer herhalingen op hetzelfde gewicht, en pas zwaarder als elke zware set de bovengrens haalt.
// Zo schuift het doel mee met wat je echt deed. van, tot en stap staan per oefening in schema.json. stap is in kilo's, of in pounds met "pond": true; dan telt de hele berekening in pounds.
function doelVan({ garmin, doel }) {
  if (!doel) return null;
  const { van, tot, stap, pond } = doel;
  const keren = kerenVan(garmin, pond).slice(0, 3)
    .map((keer) => ({ ...keer, top: keer.sets.filter((set) => set.keer >= 5 && set.kilo).sort((a, b) => b.kilo - a.kilo || b.keer - a.keer)[0] })).filter(({ top }) => top);
  if (!keren.length) return null;
  // Testte je je maximum (1 tot 3 herhalingen op het zwaarste gewicht)? Dan zegt die dag weinig over je gewone sets en telt je beste van de laatste 3 keer.
  const getest = keren[0].sets.some((set) => set.keer < 4 && set.kilo > keren[0].top.kilo);
  const basis = getest ? keren.reduce((beste, keer) => krachtVan(keer.top) > krachtVan(beste.top) ? keer : beste) : keren[0], { sets, top, datum } = basis;
  // Werksets: vanaf 85% van je zwaarste set binnen het bereik. Lichtere sets zijn opwarmsets en blijven gelijk.
  const ijk = Math.max(...sets.filter((set) => set.keer >= van && set.kilo).map((set) => set.kilo)), werk = sets.filter((set) => set.kilo >= (ijk >= top.kilo * .8 ? ijk : top.kilo) * .85);
  const gedaan = new Set(), doen = (wat, keer, gewicht) => { gedaan.add(wat); return { keer, kilo: gewicht }; };
  // In hele stappen omlaag vanaf je eigen gewicht, zodat het op je apparaat te kiezen is.
  const lichter = (set) => { const gewicht = set.kilo - Math.ceil((set.kilo - krachtVan(set) / (1 + van / 30)) / stap - 1e-6) * stap; return gewicht > 0 ? gewicht : set.kilo; };
  const nieuw = sets.map((set) => {
    if (!werk.includes(set)) return set;
    if (set.keer < van - 1) return doen(`sets onder de ${van - 1}: lichter, voor ${van} herhalingen`, van, lichter(set));
    if (getest) return set;
    if (werk.every((ander) => ander.kilo !== set.kilo || ander.keer >= tot)) return doen(`${tot} gehaald: ${cijfer(stap)} ${pond ? "lb" : "kg"} erbij`, van, set.kilo + stap);
    return set.keer < tot ? doen("1 herhaling erbij", set.keer + 1, set.kilo) : { keer: tot, kilo: set.kilo };
  });
  return { sets: pond ? nieuw.map((set) => ({ ...set, kilo: Math.round(set.kilo * POND) })) : nieuw, uitleg: (getest ? `volume in plaats van je maximum, op basis van ${kortDag(datum)}` : [...gedaan].join("; ")) + (basis.geschat ? "; geschat uit je totalen" : "") + (pond ? `; in pounds: ${nieuw.map(setTekst).join(", ")}` : "") };
}

// Maanddoel: 15% sterker per oefening (keuze van de gebruiker), gemeten met je beste set. Het begin is je beste van de laatste 3 keer voor deze maand.
const MAANDDOEL = .15, PER_WEEK = 2; // elke dag van het schema komt twee keer per week langs
function maandVan({ garmin, doel }, vandaag) {
  if (!doel) return null;
  const { van, tot, stap, pond } = doel, eerste = vandaag.slice(0, 8) + "01";
  // Een maximale poging en een heel lange set geven een slechte schatting.
  const keren = kerenVan(garmin, pond).map(({ datum, sets }) => ({ datum, set: sets.filter(({ keer, kilo: gewicht }) => keer >= 5 && keer <= 15 && gewicht).sort((a, b) => krachtVan(b) - krachtVan(a))[0] })).filter(({ set }) => set);
  const sterkste = (lijst) => lijst.reduce((beste, keer) => krachtVan(keer.set) > krachtVan(beste.set) ? keer : beste);
  const nu = keren.filter(({ datum }) => datum >= eerste), eerder = keren.filter(({ datum }) => datum < eerste).slice(0, 3);
  if (!keren.length) return null;
  const begin = (eerder.length ? sterkste(eerder) : nu.at(-1)).set, groei = nu.length ? Math.max(0, krachtVan(sterkste(nu).set) / krachtVan(begin) - 1) : 0;
  // De lichtste set die het doel haalt, in stappen die op je apparaat bestaan.
  const nodig = krachtVan(begin) * (1 + MAANDDOEL), sets = [];
  for (let keer = van; keer <= tot; keer++) sets.push({ keer, kilo: begin.kilo + Math.max(0, Math.ceil((nodig / (1 + keer / 30) - begin.kilo) / stap - 1e-6)) * stap });
  const eind = sets.reduce((beste, set) => krachtVan(set) < krachtVan(beste) ? set : beste);
  return { groei, deel: groei / MAANDDOEL, getraind: nu.length > 0, vooruit: keren.length > 1 && krachtVan(keren[0].set) > krachtVan(keren[1].set), eind: pond ? `${setTekst({ ...eind, kilo: Math.round(eind.kilo * POND) })} (${eind.kilo} lb)` : setTekst(eind) };
}

// ---------- Jaardoelen ----------
// Ze staan in schema.json: "jaardoel" is de periode, en "jaar" per oefening het gewicht en de herhalingen.
// Alles telt in het gewicht dat je bij dat aantal herhalingen aankunt, geschat uit je beste set. Zo zijn 10×80 en 5×90 te vergelijken.
function jaarVan({ garmin, doel, jaar }, { van, tot }) {
  const pond = doel?.pond, aantal = jaar.keer === 1 ? 1 : 1 + jaar.keer / 30, schat = (set) => (set.keer === 1 ? set.kilo : krachtVan(set)) / aantal * (pond ? POND : 1);
  const punten = kerenVan(garmin, pond).map(({ datum, sets }) => ({ datum, sets, waarde: Math.max(0, ...sets.filter(({ keer, kilo: gewicht }) => keer <= 15 && gewicht).map(schat)) })).filter(({ waarde }) => waarde).reverse();
  const hoogste = (lijst) => Math.max(...lijst.map(({ waarde }) => waarde)), aanloop = dagErbij(van, -31), eerder = punten.filter(({ datum }) => datum >= aanloop && datum < van);
  if (!punten.length) return null;
  const begin = hoogste(eerder.length ? eerder : [punten.find(({ datum }) => datum >= van) ?? punten.at(-1)]), dagen = (Date.parse(tot) - Date.parse(van)) / 86400000;
  const ideaalOp = (datum) => begin * (jaar.kilo / begin) ** Math.min(1, Math.max(0, (Date.parse(datum) - Date.parse(van)) / 86400000 / dagen));
  const ideaal = Array.from({ length: dagen + 1 }, (_, i) => dagErbij(van, i)).map((datum) => ({ datum, waarde: ideaalOp(datum) }));
  const gehaald = punten.find(({ datum, sets }) => datum >= van && sets.some((set) => set.keer >= jaar.keer && set.kilo * (pond ? POND : 1) >= jaar.kilo))?.datum;
  return { punten: punten.filter(({ datum }) => datum >= aanloop), nu: hoogste(punten.slice(-3)), begin, ideaal, ideaalOp, gehaald };
}
function jaarStand({ nu, ideaalOp, gehaald }, vandaag) {
  const verschil = nu - ideaalOp(vandaag);
  if (gehaald) return ["Gehaald", `op ${kortDag(gehaald)}`];
  return verschil < -ideaalOp(vandaag) * .03 ? ["Achter", `${kilo(-verschil)} onder de ideale lijn`] : verschil > ideaalOp(vandaag) * .03 ? ["Voor", `${kilo(verschil)} boven de ideale lijn`] : ["Op schema", "rond de ideale lijn"];
}
const jaarDoelen = () => !schema?.jaardoel || !metingen?.kracht ? [] : schema.dagen.flatMap(({ oefeningen }) => oefeningen).filter(({ jaar }) => jaar).map((oefening) => ({ ...oefening, stand: jaarVan(oefening, schema.jaardoel) }));
function toonDoelen() {
  const doelen = jaarDoelen(), vandaag = terug(0), maandNaam = (datum) => datumDeel(new Date(datum + "T12:00"), { month: "short", year: "numeric" });
  vind("d-leeg").hidden = doelen.length > 0;
  vind("d-uitleg").hidden = !doelen.length;
  vind("d-lijst").replaceChildren(...doelen.map(({ naam, jaar, stand }) => {
    const wat = jaar.keer === 1 ? "1 herhaling" : `${jaar.keer} herhalingen`, kop = maak("h3", { textContent: naam }, maak("b", { textContent: jaar.keer === 1 ? kilo(jaar.kilo) : `${jaar.keer}×${kilo(jaar.kilo)}` }));
    if (!stand) return maak("li", {}, kop, maak("p", { className: "mono", textContent: `Doel voor ${wat}. Nog geen training met deze oefening.` }));
    const { punten, nu, ideaal, ideaalOp } = stand, [oordeelNu, uitleg] = jaarStand(stand, vandaag), jaartal = schema.jaardoel.tot.slice(0, 4);
    const tussen = ["03-31", "06-30", "09-30", "12-31"].map((dag) => `${jaartal}-${dag}`).filter((datum) => datum >= vandaag && datum <= schema.jaardoel.tot);
    return maak("li", {}, kop, maak("p", {}, maak("span", { className: "merkje", textContent: oordeelNu }), ` ${uitleg}`),
      maak("p", { className: "mono", textContent: `Nu ongeveer ${kilo(nu)} voor ${wat}, ideaal ${kilo(ideaalOp(vandaag))}` }),
      grafiek(punten, kilo, { ideaal }), maak("div", { className: "asje mono" }, maak("span", { textContent: maandNaam(punten[0].datum < ideaal[0].datum ? punten[0].datum : ideaal[0].datum) }), maak("span", { textContent: maandNaam(schema.jaardoel.tot) })),
      maak("p", { className: "mono", textContent: "Tussendoelen: " + tussen.map((datum) => `${datumDeel(new Date(datum + "T12:00"), { month: "short" })} ${kilo(ideaalOp(datum))}`).join(", ") }));
  }));
}

const alsProcent = (deel) => cijfer(Math.round(deel * 1000) / 10) + "%";
// De coach pusht, maar alleen met echte cijfers, en niet als je lichaam om rust vraagt.
function pushTekst({ naam, oefeningen }, vandaag) {
  const doelen = oefeningen.map((een) => maandVan(een, vandaag)).filter(Boolean);
  if (!doelen.length) return "";
  if (metingen.kracht[0]?.datum === vandaag) return "Vandaag staat erin. Nu eten en slapen, want daar word je sterker van.";
  if (oordeel(metingen, vandaag).ernst === 2) return "Vandaag geen push: je slaap of Body Battery is te laag. Rust nu, dan kun je straks weer gewicht toevoegen.";
  const [jaar, maand, dag] = vandaag.split("-").map(Number), dagen = new Date(jaar, maand, 0).getDate(), groei = gemiddeld(doelen.map((een) => een.groei));
  const keer = Math.max(1, Math.round((dagen - dag + 1) / 7 * PER_WEEK)), nog = `Nog ongeveer ${keer} keer ${naam} deze maand.`, twijfel = "Voel je je niet helemaal klaar? Doe je opwarmset en beslis dan pas.";
  if (doelen.every(({ deel }) => deel >= 1)) return "Maanddoel gehaald op elke oefening. Sterk. Houd dit vast met nette techniek.";
  if (!doelen.some(({ getraind }) => getraind)) return `Nieuwe maand en je staat op 0%. ${nog} De 15% komt niet vanzelf: pak je tas. ${twijfel}`;
  if (groei / MAANDDOEL >= dag / dagen) return `Gemiddeld ${alsProcent(groei)} erbij, je ligt op schema. Niet achteroverleunen. ${nog}`;
  const beter = doelen.filter(({ vooruit }) => vooruit).length;
  return `Gemiddeld ${alsProcent(groei)} van de 15%: je loopt achter. ${beter * 2 >= doelen.length ? "Vorige keer ging je wel vooruit, dus doorpakken." : `Vorige keer werd je op maar ${beter} van de ${doelen.length} oefeningen beter. Dat kan scherper.`} ${nog} ${twijfel}`;
}

function toonSchema() {
  if (!schema) return vind("s-oefeningen").replaceChildren(maak("li", { textContent: "Je schema verschijnt hier zodra het laden lukt." })), vind("s-dagen").replaceChildren();
  const beurt = aanDeBeurt(), dag = dagNu ?? beurt ?? 0;
  knoppen("s-dagen", schema.dagen.map(({ naam }, i) => naam + (i === beurt ? ", aan de beurt" : "")), dag, (i) => { dagNu = i; toonSchema(); });
  const vandaag = terug(0), push = metingen ? pushTekst(schema.dagen[dag], vandaag) : "";
  vind("s-push").hidden = !push;
  vind("s-push").textContent = push;
  vind("s-uitleg").hidden = !schema.dagen[dag].oefeningen.some(({ doel }) => doel);
  vind("s-oefeningen").replaceChildren(...schema.dagen[dag].oefeningen.map((oefening) => {
    const { naam, sets, tip, garmin } = oefening, vorige = vorigeKeer(garmin), doel = doelVan(oefening), maand = maandVan(oefening, vandaag);
    return maak("li", { className: doel ? "metdoel" : "" }, maak("b", { textContent: naam }, ...tip ? [maak("small", { textContent: tip })] : []), doel ? maak("span", { textContent: doel.sets.map(setTekst).join(", ") }, maak("small", { className: "mono", textContent: `doel: ${doel.uitleg}` })) : maak("span", { textContent: `${sets} sets` }),
      maak("span", { textContent: vorige?.tekst ?? "" }, maak("small", { className: "mono", textContent: vorige ? `vorige keer: ${kortDag(vorige.datum)}` : "Niet in je laatste trainingen." })),
      ...maand ? [maak("div", { className: "maand" }, deelBalk(maand.deel), maak("small", { className: "mono", textContent: maand.deel >= 1 ? `maanddoel gehaald: ${alsProcent(maand.groei)} sterker` : `deze maand ${alsProcent(maand.groei)} van 15% sterker, doel ${maand.eind}` }))] : []);
  }));
}
// Deze gebruiken de cijfers én de namen uit het schema.
function toonTraining() { toonWorkout(); toonWeek(); toonProgressie(); toonVerbanden(); toonSchema(); toonKort(); toonDoelen(); }
async function laadSchema() {
  try { schema = lees(SLEUTEL) ? await haalPrive("schema.json") : null; } catch (fout) { console.error(fout); schema ??= await bewaarde(PRIVE + "schema.json"); }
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
  if (metingen?.kracht) {
    const { goed, beter } = weekrapport(dagErbij(maandagVan(vandaag), -7), vandaag);
    delen.push("Weekrapport van vorige week:\n" + [...goed.map((tekst) => "- goed: " + tekst), ...beter.map((tekst) => "- moet beter: " + tekst)].join("\n"));
    delen.push("Verbanden in mijn cijfers (geen bewezen oorzaak):\n" + verbanden().map(({ naam, punten, conclusie, vergelijk }) => `- ${naam}, ${punten.length} metingen: ${[conclusie, ...vergelijk].join(" ")}`).join("\n"));
  }
  if (schema) delen.push(`Mijn eigen schema. Pas het niet aan, tenzij ik erom vraag:\n` + schema.dagen.map((dag) => `- ${dag.naam}: ` + dag.oefeningen.map((een) => `${een.naam} ${een.sets} sets${doelVan(een) ? `, doel volgende keer ${doelVan(een).sets.map(setTekst).join(", ")}` : ""}`).join("; ")).join("\n"));
  const doelen = jaarDoelen().filter(({ stand }) => stand);
  if (doelen.length) delen.push(`Mijn jaardoelen voor ${kortDag(schema.jaardoel.tot)} (nu en ideaal zijn schattingen uit mijn beste set):\n` + doelen.map(({ naam, jaar, stand }) => `- ${naam}: ${jaar.keer}×${cijfer(jaar.kilo)}, nu ${kilo(stand.nu)}, ideaal ${kilo(stand.ideaalOp(vandaag))}`).join("\n"));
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
