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
  toonSchema();
  toonReeks();
}

function mimirZonderData(gekoppeld) {
  if (gekoppeld && metingen) return; // verversen lukt even niet: de vorige cijfers blijven staan
  metingen = null;
  vind("m-week").hidden = true;
  toonSchema();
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

// Het schema staat in schema.json in hud-prive, want er staan je eigen gewichten in.
let schema = null, dagNu = 0;
const vorigeKeer = (codes) => {
  for (const { datum, oefeningen } of metingen?.kracht ?? []) {
    const een = oefeningen.find(({ oefening }) => codes.includes(oefening));
    if (een) return `${een.sets} ${een.sets === 1 ? "set" : "sets"}, ${een.herhalingen} herhalingen, hoogste ${kilo(een.kilo)} (${kortDag(datum)})`;
  }
};
const kilo = (waarde) => waarde ? `${waarde.toLocaleString("nl-NL")} kg` : "eigen gewicht";
function toonSchema() {
  vind("s-naam").textContent = schema ? `${schema.dagen.length} dagen` : "";
  vind("s-regels").hidden = !schema;
  if (!schema) return vind("s-oefeningen").replaceChildren(maak("li", { textContent: lees(SLEUTEL) ? "Je schema laden lukt niet." : "Koppel eerst je Garmin in het ochtendrapport." })), vind("s-dagen").replaceChildren();
  vind("s-dagen").replaceChildren(...schema.dagen.map(({ naam }, i) => {
    const knop = maak("button", { type: "button", textContent: naam, onclick: () => { dagNu = i; toonSchema(); vind("s-dagen").children[i].focus(); } });
    knop.setAttribute("aria-pressed", i === dagNu);
    return knop;
  }));
  vind("s-oefeningen").replaceChildren(...schema.dagen[dagNu].oefeningen.map(({ naam, sets, herhalingen, kilo: gewicht, rust, tip, garmin }) => maak("li", {},
    maak("b", { textContent: naam }, ...tip ? [maak("small", { textContent: tip })] : []),
    maak("span", { textContent: `${sets} × ${herhalingen}, ${kilo(gewicht)}`, title: `${rust} rust tussen de sets` }),
    maak("small", { className: "mono", textContent: `rust ${rust}. ` + (vorigeKeer(garmin) ? "Vorige keer: " + vorigeKeer(garmin) : "Niet in je laatste trainingen.") }))));
  vind("s-regels").querySelector("ul").replaceChildren(...schema.uitleg.map((tekst) => maak("li", { textContent: tekst })));
}
async function laadSchema() {
  try { schema = lees(SLEUTEL) ? await haalPrive("schema.json") : null; } catch (fout) { console.error(fout); }
  toonSchema();
}

// Overleggen gaat via je eigen Claude: dit is de tekst die je daar plakt.
function overlegTekst(vraag) {
  const vandaag = new Date().toLocaleDateString("sv-SE"), delen = [`Je bent MIMIR, mijn coach voor gezondheid en krachttraining. Antwoord in het Nederlands, kort, duidelijk, streng en direct. Wees realistisch en geef geen extreme adviezen. Bij pijn, een blessure of klachten verwijs je me naar een huisarts of fysio. Gebruik alleen de cijfers hieronder en zeg het als er iets ontbreekt. Vandaag is het ${kortDag(vandaag)}.`];
  if (metingen) {
    const { slaap, dagen, hrv, kracht, activiteiten, gisteren } = metingen;
    delen.push("Advies uit de vaste regels van vandaag:\n" + [oordeel(metingen, vandaag), ...advies(metingen, vandaag)].map(({ tekst }) => "- " + tekst).join("\n"));
    delen.push("Slaap, laatste 7 nachten:\n" + slaap.slice(0, 7).map((nacht) => `- ${kortDag(nacht.datum)}: ${duur(nacht.slaap)}${nacht.score == null ? "" : `, score ${nacht.score}`}`).join("\n"));
    if (hrv) delen.push(`HRV: ${hrv.nacht} ms${hrv.week ? `, weekgemiddelde ${hrv.week} ms` : ""}`);
    if (dagen.length) delen.push("Per dag:\n" + dagen.map((dag) => `- ${kortDag(dag.datum)}: ` + [dag.rustpols && `rusthartslag ${dag.rustpols}`, dag.batterij && `hoogste Body Battery ${dag.batterij}`, dag.stappen != null && `${dag.stappen} stappen`].filter(Boolean).join(", ")).join("\n"));
    if (activiteiten?.length && gisteren) delen.push(`Activiteiten op ${kortDag(gisteren.datum)}: ` + activiteiten.map(({ soort, naam, duur: tijd }) => `${SPORTEN[soort?.replace(/_v2$/, "")] ?? naam ?? "activiteit"}${tijd ? ` (${duur(tijd)})` : ""}`).join(", "));
    if (kracht?.length) delen.push("Laatste krachttrainingen (sets, herhalingen samen, hoogste gewicht):\n" + kracht.slice(0, 8).map((een) => `- ${kortDag(een.datum)}, ${een.naam ?? "training"}, ${een.minuten} min: ` + een.oefeningen.map((set) => `${set.oefening} ${set.sets}/${set.herhalingen}/${set.kilo} kg`).join("; ")).join("\n"));
  }
  if (schema) delen.push(`Mijn schema, ${schema.naam}:\n` + schema.dagen.map((dag) => `- ${dag.naam}: ` + dag.oefeningen.map((een) => `${een.naam} ${een.sets}x${een.herhalingen} ${een.kilo} kg`).join("; ")).join("\n"));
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
