// De wedstrijden bovenaan de tab Sport. Een GitHub Action haalt ze elk half uur op (hud/wedstrijden.mjs).
const WEDSTRIJDEN = "https://raw.githubusercontent.com/stefanbru9/klerenkast/nieuws/wedstrijden.json";
const HATEWATCH = "Barcelona", CLUBS = ["Alles", "Real Madrid", "Man United", "Liverpool", "PSV", "NAC", HATEWATCH];
const gekozen = { club: "Alles", tour: "ATP" };
let wedstrijden = null, wedstrijdFout = false;

async function laadWedstrijden() {
  try {
    const antwoord = await fetch(WEDSTRIJDEN, { signal: AbortSignal.timeout(12000) });
    if (!antwoord.ok) throw new Error("status " + antwoord.status);
    wedstrijden = await antwoord.json();
    wedstrijdFout = false;
  } catch (fout) {
    console.error(fout);
    wedstrijdFout = true;
  }
  toonWedstrijden();
}

const wanneerDuel = ({ start, tijdVast }) => `${dagNaam(start)} ${tijdVast ? klokTijd(start) : "tijd volgt"}`;
const plek = ({ naam, rang }) => naam ? naam + (rang ? ` (${rang})` : "") : "tegenstander volgt";
const isHatewatch = ({ clubs }) => Boolean(clubs?.includes(HATEWATCH));

function embleem({ logo }) {
  return logo?.startsWith("https://") ? [maak("img", { src: logo, alt: "", width: 28, height: 28, loading: "lazy", referrerPolicy: "no-referrer", onerror: ({ target }) => target.remove() })] : [];
}
const kanten = (duel) => duel.spelers ? duel.spelers.map((een) => maak("span", { textContent: plek(een) })) : [duel.thuis, duel.uit].map((een) => maak("span", {}, ...embleem(een), een.naam));
const uitleg = (duel) => duel.spelers ? `${duel.toernooi}, ${duel.ronde}` : duel.competitie;
const merk = (duel) => isHatewatch(duel) ? [maak("span", { className: "stand let", textContent: "hatewatch" })] : [];

function eerste(duel) {
  const klok = maak("div", { className: "aftel" });
  klok.setAttribute("role", "timer");
  if (duel.bezig) klok.dataset.start = 0; else if (duel.tijdVast) klok.dataset.start = duel.start;
  return [maak("p", { className: "mono" }, `${uitleg(duel)}, ${wanneerDuel(duel)} `, ...merk(duel)), maak("div", { className: "duel" }, ...kanten(duel)), klok];
}
const rij = (duel) => maak("li", {}, maak("span", { className: "mono", textContent: duel.bezig ? "nu bezig" : wanneerDuel(duel) }), maak("div", {}, maak("p", {}, ...kanten(duel)), maak("small", {}, uitleg(duel), " ", ...merk(duel))));

function keuzes(vak, opties, naam) {
  vind(vak).querySelector(".filters").replaceChildren(...opties.map((optie) => {
    const knop = maak("button", { type: "button", textContent: optie, onclick: () => { gekozen[naam] = optie; toonWedstrijden(); vind(vak).querySelector("[aria-pressed=true]").focus(); } });
    knop.setAttribute("aria-pressed", optie === gekozen[naam]);
    return knop;
  }));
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
  const voetbal = (wedstrijden?.voetbal ?? []).filter(({ start, clubs }) => start + 9000000 > nu && (gekozen.club === "Alles" || clubs.includes(gekozen.club)));
  // De grote klok telt af naar een club van jou, niet naar de hatewatch, tenzij je die zelf kiest.
  vul("d-voetbal", voetbal, voetbal.find(({ clubs }) => gekozen.club !== "Alles" || clubs.some((club) => club !== HATEWATCH)), wedstrijden ? "Geen wedstrijden gepland." : wacht);

  const vanTour = ({ tour }) => tour === gekozen.tour;
  const tennis = (wedstrijden?.tennis ?? []).filter((duel) => vanTour(duel) && (duel.bezig || !duel.tijdVast || duel.start + 14400000 > nu)), toernooien = (wedstrijden?.toernooien ?? []).filter(vanTour);
  vul("d-tennis", tennis, tennis.find(({ bezig }) => bezig) ?? tennis.find(({ tijdVast }) => tijdVast) ?? tennis[0], !wedstrijden ? wacht : toernooien.length ? "Er is nog niet geloot. Zodra de loting er is, staan hier de wedstrijden van de top 30. Deze toernooien komen eraan:" : "Geen wedstrijden van de top 30 in de komende twee weken.");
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
