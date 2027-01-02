// Het vak "Vandaag telt" op Overzicht: hoogstens drie dingen die nu aandacht vragen, en daaronder je beleggingen als je die hebt ingevuld. Gebruikt dagNaam, klokTijd en dagSleutel uit index.html.
const STRAKS = 12 * 3600000; // 's avonds telt de ochtend erna ook mee
function watTelt({ nu, agenda, taken, voetbal, uren, beurs }) {
  const lijst = [], binnenkort = (tijd) => tijd <= nu + STRAKS || dagNaam(tijd, nu) === "vandaag";
  const moment = (tijd) => dagNaam(tijd, nu) === "vandaag" ? klokTijd(tijd) : `${dagNaam(tijd, nu)} ${klokTijd(tijd)}`;

  const afspraken = (agenda ?? []).filter(({ start, eind }) => eind > nu && binnenkort(start)).sort((a, b) => a.heleDag - b.heleDag || a.start - b.start);
  // Loopt er iets en begint er zo iets nieuws, dan telt het nieuwe.
  const afspraak = afspraken.find(({ heleDag, start }) => !heleDag && start > nu && start <= nu + 3600000) ?? afspraken[0];
  if (afspraak) {
    const { titel, plek, start, eind, heleDag } = afspraak, over = Math.ceil((start - nu) / 60000);
    const wanneer = heleDag ? `${start <= nu ? "vandaag" : dagNaam(start, nu)}, hele dag` : over <= 0 ? `nu, tot ${klokTijd(eind)}` : over < 60 ? `over ${over} min` : moment(start);
    lijst.push({ soort: "agenda", tekst: titel, uitleg: [wanneer, plek].filter(Boolean).join(", "), let: !heleDag && over > 0 && over <= 30 });
  }

  const vandaag = dagSleutel(new Date(nu)), morgen = dagSleutel(new Date(new Date(nu).setHours(36)));
  const open = (taken ?? []).filter(({ klaar, deadline }) => !klaar && deadline && deadline <= morgen).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const nodig = open.filter(({ deadline }) => deadline <= vandaag), [taak] = open;
  if (taak) lijst.push({ soort: "taken", tekst: taak.tekst, let: nodig.length > 0,
    uitleg: (taak.deadline < vandaag ? "te laat" : taak.deadline === vandaag ? "vandaag af" : "morgen af") + (nodig.length > 1 ? `, en nog ${nodig.length - 1}` : "") });

  const nat = (uren ?? []).find(({ tijd, kans }) => tijd > nu - 3600000 && tijd <= nu + STRAKS && kans >= 60 && new Date(tijd).getHours() >= 6);
  if (nat) lijst.push({ soort: "weervak", tekst: nat.tijd <= nu ? "Nu grote kans op neerslag" : `Grote kans op neerslag vanaf ${klokTijd(nat.tijd)}`, uitleg: `${nat.kans}%, neem een jas mee` });

  const duel = (voetbal ?? []).filter(({ start, tijdVast, live }) => tijdVast && live?.staat !== "post" && (start + 9000000 > nu || live?.staat === "in") && binnenkort(start)).sort((a, b) => isHatewatch(a) - isHatewatch(b) || a.start - b.start)[0];
  if (duel) lijst.push({ soort: "sport", tekst: `${duel.thuis.naam} tegen ${duel.uit.naam}`, uitleg: duel.start <= nu ? duel.live ? [[duel.live.punten.home, duel.live.punten.away].filter(Boolean).join("-"), duel.live.tijd].filter(Boolean).join(", ") : "nu bezig" : moment(duel.start) + (isHatewatch(duel) ? ", hatewatch" : "") });
  // Geen waarschuwingskleur bij verlies: een slechte beursdag vraagt niet om actie.
  const geld = beurs && { soort: "nieuws/beurs", tekst: `Beleggingen ${euro(beurs.waarde)}`, uitleg: `${metTeken(beurs.winst)} (${procent(beurs.deel)})${beurs.dag === null ? "" : `, laatste verandering ${metTeken(beurs.dag)}`}` };
  return [...lijst.slice(0, 3), ...geld ? [geld] : []];
}

const TEKENS = {
  "nieuws/beurs": ["#3fd9f2", "M4 4v16h16M7 15l4-5 3 3 5-7"],
  agenda: ["#3b9dff", "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"], taken: ["#2fd08a", "M12 3a9 9 0 1 0 .1 0M8 12l3 3 5-6"],
  weervak: ["#a77bff", "M7 15a4 4 0 1 1 1-8 5 5 0 0 1 9.500 2A3 3 0 0 1 17 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3"], sport: ["#ffb347", "M12 3a9 9 0 1 0 .1 0M5.600 5.600c4 3.500 4 9.300 0 12.800M18.400 5.600c-4 3.500-4 9.300 0 12.800"],
};
function toonVandaag() {
  const lijst = watTelt({ nu: Date.now(), agenda: agendaNu, taken: leesTaken(), voetbal: wedstrijden?.voetbal, uren: weerNu?.uren, beurs: beursNu() });
  if (vind("telt").contains(document.activeElement)) return; // je staat er met het toetsenbord op
  vind("telt").replaceChildren(...lijst.length ? lijst.map(({ soort, tekst, uitleg, let: let_ }) => {
    const [kleur, vorm] = TEKENS[soort], teken = document.createElementNS("http://www.w3.org/2000/svg", "svg"), lijn = document.createElementNS(teken.namespaceURI, "path");
    teken.setAttribute("viewBox", "0 0 24 24"); teken.setAttribute("aria-hidden", "true"); lijn.setAttribute("d", vorm); teken.append(lijn);
    const rij = maak("a", { href: "#" + soort }, teken, maak("p", {}, tekst, maak("small", { className: let_ ? "let" : "", textContent: uitleg })));
    rij.style.setProperty("--kleur", kleur);
    return maak("li", {}, rij);
  }) : [maak("li", { className: "leeg", textContent: agendaVers || agendaNu ? "Niets dringends vandaag." : "Je agenda laden lukt niet, dus kijk die zelf even na." })]);
}
