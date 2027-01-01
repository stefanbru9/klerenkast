// De wedstrijden bovenaan de tab Sport. Een GitHub Action haalt ze elk half uur op (hud/wedstrijden.mjs).
const WEDSTRIJDEN = "https://raw.githubusercontent.com/stefanbru9/klerenkast/nieuws/wedstrijden.json";
const HATEWATCH = "Barcelona", CLUBS = ["Alles", "Real Madrid", "Man United", "Liverpool", "PSV", "NAC", HATEWATCH];
const gekozen = { club: "Alles", tour: "ATP" };
let wedstrijden = null, wedstrijdFout = false;

// De live stand komt rechtstreeks van ESPN, want de Action draait daar te weinig voor.
// shortcut: open maar niet officiële data, net als in wedstrijden.mjs. Valt die weg, dan blijft "nu bezig" staan.
const LIVE = "https://site.api.espn.com/apis/site/v2/sports/", UUR = 3600000;
const gevraagd = {}; // per adres wanneer voor het laatst
let live = {}; // per wedstrijd: staat (pre, in, post), tijd, punten per kant, gezien

const DUURT = [[/POSTPONE/, "uitgesteld"], [/CANCEL/, "afgelast"], [/ABANDON/, "gestaakt"], [/SUSPEND|DELAY/, "onderbroken"], [/HALFTIME/, "rust"], [/SHOOTOUT|PENALT/, "strafschoppen"]];
function leesLive(events, gezien) {
  const duels = (events ?? []).flatMap(({ id, competitions, groupings }) => groupings ? groupings.flatMap((groep) => groep.competitions ?? []) : [{ ...competitions[0], id }]);
  return Object.fromEntries(duels.map(({ id, status: { type, period, displayClock }, competitors }) => {
    const tennis = competitors.some(({ athlete }) => athlete), staat = type.state;
    const tijd = DUURT.find(([naam]) => naam.test(type.name))?.[1] ?? (staat === "pre" ? "begint zo" : staat === "post" ? "afgelopen" : tennis ? `set ${period}` : displayClock);
    const gespeeld = staat === "in" || type.completed;
    const punten = Object.fromEntries(!gespeeld ? [] : competitors.map(({ athlete, homeAway, score, shootoutScore, linescores }) =>
      tennis ? [athlete?.displayName, (linescores ?? []).map(({ value }) => value).join(" ")] : [homeAway, score + (shootoutScore == null ? "" : ` (${shootoutScore})`)]));
    return [id, { staat, tijd, punten, gezien }];
  }));
}

function koppelLive() {
  for (const duel of [...wedstrijden?.voetbal ?? [], ...wedstrijden?.tennis ?? []]) duel.live = live[duel.id];
}

// Vraagt alleen iets op als er een wedstrijd bezig kan zijn en je ernaar kijkt.
async function laadLive() {
  if (document.hidden || !wedstrijden) return;
  const nu = Date.now(), open = (vak) => vind(vak).offsetParent !== null, loopt = (duel) => duel.live?.staat !== "post";
  const adressen = new Set();
  if (open("d-voetbal") || open("telt")) for (const duel of wedstrijden.voetbal) {
    if (loopt(duel) && duel.tijdVast && duel.start < nu + UUR / 12 && duel.start + 4 * UUR > nu) adressen.add(`soccer/all/scoreboard?limit=400&dates=${new Date(duel.start).toISOString().slice(0, 10).replaceAll("-", "")}`);
  }
  // Bij tennis is vaak alleen de dag bekend, in Amerikaanse tijd.
  if (open("d-tennis") && wedstrijden.tennis.some((duel) => loopt(duel) && duel.tour === gekozen.tour && duel.start - 12 * UUR < nu && duel.start + 36 * UUR > nu)) adressen.add(`tennis/${gekozen.tour.toLowerCase()}/scoreboard`);
  const nodig = [...adressen].filter((adres) => !(nu - gevraagd[adres] < 30000));
  if (!nodig.length) return;
  for (const adres of nodig) gevraagd[adres] = nu;
  await Promise.all(nodig.map(async (adres) => {
    try {
      const antwoord = await fetch(LIVE + adres, { signal: AbortSignal.timeout(12000) });
      if (!antwoord.ok) throw new Error("status " + antwoord.status);
      live = { ...live, ...leesLive((await antwoord.json()).events, Date.now()) };
    } catch (fout) { console.error(fout); }
  }));
  // Een oude stand mag niet live lijken.
  for (const stand of Object.values(live)) if (stand.staat === "in" && Date.now() - stand.gezien > 180000) stand.tijd = `stand van ${klokTijd(stand.gezien)}`;
  koppelLive();
  toonWedstrijden();
  toonVandaag();
}

async function laadWedstrijden() {
  if (!wedstrijden && (wedstrijden = await bewaarde(WEDSTRIJDEN))) toonWedstrijden();
  try {
    wedstrijden = await haalOpenbaar(WEDSTRIJDEN);
    wedstrijdFout = false;
  } catch (fout) {
    console.error(fout);
    wedstrijdFout = true;
  }
  koppelLive();
  toonWedstrijden();
  toonVandaag();
}

const isBezig = ({ live, bezig }) => live ? live.staat === "in" : Boolean(bezig);
const isKlaar = ({ live }) => live?.staat === "post";
const wanneerDuel = ({ start, tijdVast }) => `${dagNaam(start)} ${tijdVast ? klokTijd(start) : "tijd volgt"}`;
const plek = ({ naam, rang }) => naam ? naam + (rang ? ` (${rang})` : "") : "tegenstander volgt";
const isHatewatch = ({ clubs }) => Boolean(clubs?.includes(HATEWATCH));

function embleem({ logo }) {
  return logo?.startsWith("https://") ? [maak("img", { src: logo, alt: "", width: 28, height: 28, loading: "lazy", referrerPolicy: "no-referrer", onerror: ({ target }) => target.remove() })] : [];
}
const punten = ({ live }, kant) => live?.punten[kant] ? [maak("b", { className: "punten", textContent: live.punten[kant] })] : [];
const kanten = (duel) => duel.spelers ? duel.spelers.map((een) => maak("span", {}, plek(een), ...punten(duel, een.naam))) : [[duel.thuis, "home"], [duel.uit, "away"]].map(([een, kant]) => maak("span", {}, ...embleem(een), een.naam, ...punten(duel, kant)));
const uitleg = (duel) => duel.spelers ? `${duel.toernooi}, ${duel.ronde}` : duel.competitie;
const merk = (duel) => isHatewatch(duel) ? [maak("span", { className: "stand let", textContent: "hatewatch" })] : [];

function eerste(duel) {
  const klok = maak("div", { className: "aftel" });
  klok.setAttribute("role", "timer");
  if (duel.live && (isBezig(duel) || isKlaar(duel) || duel.start <= Date.now())) klok.append(maak("b", { textContent: isBezig(duel) ? `Live, ${duel.live.tijd}` : duel.live.tijd }));
  else if (isBezig(duel)) klok.dataset.start = 0; else if (duel.tijdVast) klok.dataset.start = duel.start;
  return [maak("p", { className: "mono" }, `${uitleg(duel)}${isBezig(duel) ? "" : `, ${wanneerDuel(duel)}`} `, ...merk(duel)), maak("div", { className: "duel" }, ...kanten(duel)), klok];
}
const rij = (duel) => maak("li", {}, maak("span", { className: isBezig(duel) ? "mono live" : "mono", textContent: isKlaar(duel) ? duel.live.tijd : isBezig(duel) ? duel.live ? `live, ${duel.live.tijd}` : "nu bezig" : wanneerDuel(duel) }), maak("div", {}, maak("p", {}, ...kanten(duel)), maak("small", {}, uitleg(duel), " ", ...merk(duel))));

function keuzes(vak, opties, naam) {
  const groep = vind(vak).querySelector(".filters");
  // De knoppen blijven staan, zodat de toetsenbordfocus niet wegvalt bij elke nieuwe stand.
  if (!groep.children.length) groep.append(...opties.map((optie) => maak("button", { type: "button", textContent: optie, onclick: () => { gekozen[naam] = optie; toonWedstrijden(); } })));
  for (const knop of groep.children) knop.setAttribute("aria-pressed", knop.textContent === gekozen[naam]);
}

function vul(vak, lijst, top, leeg) {
  const [groot, rijen, stand] = [".eerst", "ul", ".stand"].map((naam) => vind(vak).querySelector(naam));
  groot.replaceChildren(...top ? eerste(top) : [maak("p", { textContent: leeg })]);
  rijen.replaceChildren(...lijst.filter((duel) => duel !== top).slice(0, 7).map(rij));
  stand.textContent = !wedstrijden ? "" : Date.now() - wedstrijden.opgehaald > 43200000 ? `van ${dagNaam(wedstrijden.opgehaald)}` : lijst.length ? `${lijst.length} gepland` : "";
}

function toonWedstrijden() {
  const [vak, deel] = location.hash.slice(1).split("/"), alles = !deel;
  vind("d-voetbal").hidden = !alles && deel !== "Voetbal";
  vind("d-tennis").hidden = !alles && deel !== "Tennis";
  vind("duels").hidden = vak !== "sport" || (vind("d-voetbal").hidden && vind("d-tennis").hidden);
  if (vind("duels").hidden) return;
  keuzes("d-voetbal", CLUBS, "club");
  keuzes("d-tennis", ["ATP", "WTA"], "tour");
  const wacht = wedstrijdFout ? "Wedstrijden laden lukt niet." : "Wedstrijden laden…", nu = Date.now();

  // Een voetbalwedstrijd duurt met rust en verlenging hoogstens tweeënhalf uur.
  const voetbal = (wedstrijden?.voetbal ?? []).filter((duel) => (duel.start + 9000000 > nu || isBezig(duel)) && (gekozen.club === "Alles" || duel.clubs.includes(gekozen.club)));
  // De grote klok telt af naar een club van jou, niet naar de hatewatch, tenzij je die zelf kiest.
  vul("d-voetbal", voetbal, voetbal.find((duel) => !isKlaar(duel) && (gekozen.club !== "Alles" || duel.clubs.some((club) => club !== HATEWATCH))), wedstrijden ? "Geen wedstrijden gepland." : wacht);

  const vanTour = ({ tour }) => tour === gekozen.tour;
  const tennis = (wedstrijden?.tennis ?? []).filter((duel) => vanTour(duel) && (isBezig(duel) || !duel.tijdVast || duel.start + 14400000 > nu)), toernooien = (wedstrijden?.toernooien ?? []).filter(vanTour);
  vul("d-tennis", tennis, tennis.find(isBezig) ?? tennis.find((duel) => duel.tijdVast && !isKlaar(duel)) ?? tennis.find((duel) => !isKlaar(duel)) ?? tennis[0], !wedstrijden ? wacht : wedstrijden.ranglijst && !wedstrijden.ranglijst[gekozen.tour] ? "De wereldranglijst is er nu niet, dus de top 30 is nog niet bekend. Dit wordt vanzelf aangevuld." : toernooien.length ? "Er is nog niet geloot. Zodra de loting er is, staan hier de wedstrijden van de top 30. Deze toernooien komen eraan:" : "Geen wedstrijden van de top 30 in de komende twee weken.");
  vind("d-tennis").querySelector("ul").append(...tennis.length > 3 ? [] : toernooien.map(({ naam, start }) => maak("li", {}, maak("span", { className: "mono", textContent: dagNaam(start + "T12:00") }), maak("div", {}, maak("p", { textContent: naam }), maak("small", { textContent: "loting volgt" })))));
  tikAf();
}

function tikAf() {
  for (const klok of document.querySelectorAll("#duels:not([hidden]) .aftel[data-start]")) {
    const over = Math.floor((klok.dataset.start - Date.now()) / 1000);
    if (over <= 0) { klok.replaceChildren(maak("b", { textContent: "Nu bezig" })); continue; }
    const delen = [["dagen", over / 86400], ["uur", over / 3600 % 24], ["min", over / 60 % 60], ["sec", over % 60]];
    klok.replaceChildren(...delen.map(([naam, waarde]) => maak("span", {}, maak("b", { textContent: String(Math.floor(waarde)).padStart(2, "0") }), maak("small", { textContent: naam === "dagen" && Math.floor(waarde) === 1 ? "dag" : naam }))));
  }
}
