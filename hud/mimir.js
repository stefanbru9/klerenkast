// MIMIR, de coach: ringen, statusbriefing, de laatste 7 dagen en de trainingslog.
// De cijfers komen uit je Garmin (gezondheid.json in hud-prive). Persoonlijke gegevens horen niet in deze openbare code.
// Gebruikt vind, maak, lees, duur, klokTijd, datumDeel en haalPrive uit index.html.
const heel = (waarde) => Math.round(waarde).toLocaleString("nl-NL");
const kortDag = (datum) => datumDeel(new Date(datum + "T12:00"), { weekday: "short", day: "numeric", month: "short" });
const STAPDOEL = 10000;

// Vaste adviesregels, geen AI. ernst: 0 = goed, 1 = let op, 2 = rustig aan.
function advies({ slaap, batterij, gisteren, dagen = [] }, vandaag) {
  const regels = [], zeg = (ernst, tekst) => regels.push({ ernst, tekst }), nacht = slaap?.[0], uren = nacht && nacht.slaap / 3600;
  const [nu, ...eerder] = dagen.map(({ rustpols }) => rustpols).filter(Boolean);
  const hoger = eerder.length ? Math.round(nu - eerder.reduce((som, pols) => som + pols, 0) / eerder.length) : 0;
  if (nacht) {
    if (nacht.datum !== vandaag) zeg(1, `Nog geen slaap van vandaag gemeten. Dit advies gaat over ${kortDag(nacht.datum)}.`);
    if (uren < 6) zeg(2, `Slaap is kort (${duur(nacht.slaap)}). Houd de training licht of sla over.`);
    else if (uren < 7) zeg(1, `Slaap onder de 7 uur (${duur(nacht.slaap)}). Plan vanavond eerder naar bed.`);
    else zeg(0, `Slaap op orde (${duur(nacht.slaap)}).`);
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
  if (gisteren?.stappen != null) {
    const doel = gisteren.doel || STAPDOEL, stappen = `(${heel(gisteren.stappen)} op ${kortDag(gisteren.datum)})`;
    if (gisteren.stappen < doel * .6) zeg(1, `Stappen bleven achter ${stappen}. Een wandeling helpt.`);
    else if (gisteren.stappen >= doel) zeg(0, `Stappendoel gehaald ${stappen}.`);
  }
  return regels;
}

// Wat vandaag verstandig is, in één zin. Alleen slaap, Body Battery en rusthartslag van vandaag tellen mee.
function oordeel({ slaap, batterij, dagen = [] }, vandaag) {
  const nacht = slaap?.[0];
  if (nacht?.datum !== vandaag) return { ernst: 1, tekst: "Synchroniseer je horloge voor het advies van vandaag" };
  const regels = advies({ slaap, batterij, dagen }, vandaag);
  if (regels.some(({ ernst }) => ernst === 2)) return { ernst: 2, tekst: "Doe vandaag rustig aan: herstel of licht bewegen" };
  if (regels.some(({ ernst }) => ernst === 1) || !(batterij?.nu >= 70)) return { ernst: 1, tekst: "Een normale training kan, maar ga niet voor records" };
  return { ernst: 0, tekst: "Je bent hersteld: een zware training kan" };
}

const REEKSEN = { Slaap: ["slaap", duur], "Body Battery": ["batterij", heel], Rusthartslag: ["rustpols", heel], Stappen: ["stappen", heel] };
let reeks = "Slaap", metingen = null;

function toonReeks() {
  const [veld, schrijf] = REEKSEN[reeks];
  const dagen = (veld === "slaap" ? metingen.slaap : metingen.dagen).filter((dag) => dag[veld] != null).slice(0, 7).reverse();
  const hoogste = Math.max(1, ...dagen.map((dag) => dag[veld]));
  vind("m-reeksen").replaceChildren(...Object.keys(REEKSEN).map((naam) => {
    const knop = maak("button", { type: "button", textContent: naam, onclick: () => { reeks = naam; toonReeks(); vind("m-reeksen").querySelector("[aria-pressed=true]").focus(); } });
    knop.setAttribute("aria-pressed", naam === reeks);
    return knop;
  }));
  vind("m-staven").replaceChildren(...dagen.length ? dagen.map((dag) => {
    const staaf = maak("i", {});
    staaf.style.height = dag[veld] / hoogste * 100 + "%";
    return maak("li", {}, maak("b", { textContent: schrijf(dag[veld]) }), maak("div", {}, staaf), maak("small", { textContent: datumDeel(new Date(dag.datum + "T12:00"), { weekday: "short", day: "numeric" }) }));
  }) : [maak("li", { textContent: "Nog geen meting." })]);
  vind("m-uitleg").textContent = veld === "batterij" ? "Hoogste stand per dag." : "";
}

function toonMimir(gezondheid) {
  // Vóór de eerste ophaalbeurt met een hele week staat alleen gisteren in het bestand.
  metingen = { ...gezondheid, dagen: gezondheid.dagen ?? (gezondheid.gisteren ? [gezondheid.gisteren] : []) };
  const { slaap: [nacht], batterij, gisteren, dagen } = metingen, vandaag = new Date().toLocaleDateString("sv-SE");
  const pols = dagen.find(({ rustpols }) => rustpols);
  vind("m-ringen").replaceChildren(...[
    ["Slaap", nacht && duur(nacht.slaap), nacht && kortDag(nacht.datum), nacht?.slaap / 28800],
    ["Body Battery", batterij?.nu, batterij && `om ${klokTijd(batterij.tijd)}`, batterij?.nu / 100, batterij?.nu < 40],
    ["Rusthartslag", pols?.rustpols, pols && kortDag(pols.datum), (90 - pols?.rustpols) / 50],
    ["Stappen", gisteren?.stappen != null && heel(gisteren.stappen), gisteren && kortDag(gisteren.datum), gisteren?.stappen / (gisteren?.doel || STAPDOEL)],
  ].map(([naam, waarde, wanneer, deel, laag]) => {
    const ring = maak("div", { className: laag ? "meting let" : "meting" }, maak("b", { textContent: waarde || (waarde === 0 ? "0" : "–") }));
    ring.style.setProperty("--deel", Math.max(0, Math.min(1, deel || 0)) * 100 + "%");
    return maak("li", {}, ring, maak("span", { textContent: naam }), maak("small", { className: "mono", textContent: wanneer || "geen meting" }));
  }));
  const regels = advies(metingen, vandaag);
  const regel = ({ ernst, tekst }) => maak("p", { className: ["", "let", "rust"][ernst], textContent: tekst });
  vind("m-briefing").replaceChildren(...regels.map(regel));
  const uitkomst = oordeel(metingen, vandaag);
  Object.assign(vind("m-oordeel"), { className: ["", "let", "rust"][uitkomst.ernst], textContent: uitkomst.tekst });
  vind("m-kort").replaceChildren(regel(uitkomst));
  vind("m-week").hidden = false;
  toonReeks();
}

function mimirZonderData(gekoppeld) {
  if (gekoppeld && metingen) return; // verversen lukt even niet: de vorige cijfers blijven staan
  metingen = null;
  vind("m-week").hidden = true;
  vind("m-ringen").replaceChildren();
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
