// Haalt de komende wedstrijden van je clubs en van de tennis-top 30 op en schrijft ze als JSON.
// Gebruik: node hud/wedstrijden.mjs wedstrijden.json
// shortcut: dit is de open maar niet officiële data achter espn.com, overstappen op een andere bron als ESPN hem afsluit.
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/";
const CLUBS = { "Real Madrid": 86, "Man United": 360, Liverpool: 364, PSV: 148, NAC: 141, Barcelona: 83 };
const TOP = 30, DAGEN = 14;

const NAMEN = { "Manchester United": "Man United", "PSV Eindhoven": "PSV", "NAC Breda": "NAC" };
const RONDES = [[/^Qualifying Final$/, "laatste kwalificatieronde"], [/^Qualifying/, "kwalificatie"], [/^Round of (\d+)$/, "laatste $1"], [/^Round (\d+)$/, "ronde $1"], [/^Quarterfinals?$/, "kwartfinale"], [/^Semifinals?$/, "halve finale"], [/^Finals?$/, "finale"], [/^Group Stage$/, "groepsfase"]];
const vertaal = (ronde = "") => RONDES.reduce((tekst, [van, naar]) => tekst.replace(van, naar), ronde);
const competitie = (naam = "") => naam.replace(/^(Spanish|English|Dutch|UEFA) /, "").replace("LALIGA", "La Liga");
// Afgelast, uitgesteld en gespeeld vallen weg.
const komt = ({ status }) => ["pre", "in"].includes(status?.type?.state) && !/CANCEL|POSTPONE/.test(status.type.name);

export const leesVoetbal = (events, club) => (events ?? []).flatMap(({ id, date, league, competitions: [duel] }) => {
  const kant = (welke) => {
    const team = duel.competitors.find(({ homeAway }) => homeAway === welke)?.team ?? {};
    return { naam: NAMEN[team.displayName] ?? team.displayName ?? "nog onbekend", logo: (team.logos?.find(({ rel }) => rel?.includes("dark")) ?? team.logos?.[0])?.href ?? null };
  };
  return komt(duel) ? [{ id, clubs: [club], start: Date.parse(date), tijdVast: duel.timeValid !== false, competitie: competitie(league?.name), thuis: kant("home"), uit: kant("away") }] : [];
});

// Spelen twee van je clubs tegen elkaar, dan staat die wedstrijd er één keer in.
export const voegSamen = (wedstrijden) => Object.values(wedstrijden.reduce((alle, een) => {
  if (alle[een.id]) alle[een.id].clubs.push(...een.clubs); else alle[een.id] = een;
  return alle;
}, {})).sort((a, b) => a.start - b.start);

// `top` koppelt het nummer (of de naam, zie onder) van een speler aan de plek op de wereldranglijst.
export function leesTennis(events, tour, top) {
  const soort = tour === "ATP" ? "mens-singles" : "womens-singles";
  const toernooien = (events ?? []).flatMap(({ name, date, groupings }) => {
    const duels = groupings?.find(({ grouping }) => grouping?.slug === soort)?.competitions ?? [];
    return duels.length ? [{ naam: name.replace(/ presented by .*/i, ""), start: date.slice(0, 10), duels }] : [];
  });
  const speler = ({ id, athlete }) => ({ naam: !athlete?.displayName || athlete.displayName === "TBD" ? null : athlete.displayName, rang: top[id] ?? top[athlete?.displayName] ?? null });
  const wedstrijden = toernooien.flatMap(({ naam, duels }) => duels.filter(komt).map((duel) => ({
    id: duel.id, tour, toernooi: naam, ronde: vertaal(duel.round?.displayName), start: Date.parse(duel.date), tijdVast: duel.timeValid !== false, bezig: duel.status.type.state === "in",
    spelers: duel.competitors.map(speler).sort((a, b) => (a.rang ?? 999) - (b.rang ?? 999)),
  }))).filter(({ spelers }) => spelers[0]?.rang).sort((a, b) => a.start - b.start);
  // Zolang er niet is geloot, is alleen bekend welk toernooi eraan komt.
  const zonderLoting = toernooien.filter(({ duels }) => duels.some(komt) && !duels.some(({ competitors }) => competitors.some((een) => speler(een).naam)));
  return { wedstrijden, toernooien: zonderLoting.map(({ naam, start }) => ({ tour, naam, start })) };
}

const OPEN = "https://raw.githubusercontent.com/stefanbru9/klerenkast/nieuws/wedstrijden.json";
// Top 30 van 28 december 2026, één keer met de hand overgenomen (namen zoals ESPN ze schrijft). Alleen tot ESPN weer een ranglijst geeft.
// Bewust niet automatisch van atptour.com: hun voorwaarden verbieden dat voor ranglijsten.
const BEGIN = {
  ATP: "Alexander Zverev,Jannik Sinner,Carlos Alcaraz,Ben Shelton,Daniil Medvedev,Arthur Fils,Flavio Cobolli,Frances Tiafoe,Taylor Fritz,Rafael Jodar,Alex de Minaur,Novak Djokovic,Tommy Paul,Jiri Lehecka,Jakub Mensik,Alejandro Davidovich Fokina,Felix Auger-Aliassime,Casper Ruud,Brandon Nakashima,Francisco Cerundolo,Luciano Darderi,Learner Tien,Andrey Rublev,Karen Khachanov,Alexander Bublik,Valentin Vacherot,Lorenzo Musetti,Alexander Blockx,Tomas Martin Etcheverry,Hubert Hurkacz",
  WTA: "Elena Rybakina,Mirra Andreeva,Aryna Sabalenka,Coco Gauff,Jessica Pegula,Elina Svitolina,Linda Noskova,Karolina Muchova,Iga Swiatek,Marta Kostyuk,Diana Shnaider,Maja Chwalinska,Iva Jovic,Elise Mertens,Alexandra Eala,Sorana Cirstea,Naomi Osaka,Leylah Fernandez,Madison Keys,Belinda Bencic,Victoria Mboko,Zheng Qinwen,Amanda Anisimova,Marie Bouzkova,Jelena Ostapenko,Anna Kalinskaya,Emma Navarro,Anastasia Potapova,Maria Sakkari,Nikola Bartunkova",
};
// Is de ranglijst van ESPN leeg, dan telt de vorige, mits die volledig is.
export function vorigeTop(vorige, tour) {
  const oud = vorige.ranglijst?.[tour] ?? {};
  return Object.keys(oud).length >= TOP ? oud : Object.fromEntries(BEGIN[tour].split(",").map((naam, plek) => [naam, plek + 1]));
}

async function vraag(pad) {
  const antwoord = await fetch(new URL(pad, ESPN), { signal: AbortSignal.timeout(20000) });
  if (!antwoord.ok) throw new Error(`status ${antwoord.status} bij ${pad}`);
  return antwoord.json();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dag = (verder) => new Date(Date.now() + verder * 86400000).toISOString().slice(0, 10).replaceAll("-", "");
  const vorige = await vraag(OPEN).catch(() => ({}));
  const voetbal = Promise.all(Object.entries(CLUBS).map(async ([club, nummer]) => leesVoetbal((await vraag(`soccer/all/teams/${nummer}/schedule?fixture=true`)).events, club)));
  const tennis = Promise.all(["ATP", "WTA"].map(async (tour) => {
    const pad = `tennis/${tour.toLowerCase()}/`;
    const [lijst, bord] = await Promise.all([vraag(pad + "rankings"), vraag(`${pad}scoreboard?dates=${dag(-1)}-${dag(DAGEN)}`)]);
    const nieuw = Object.fromEntries((lijst.rankings?.[0]?.ranks ?? []).filter(({ current }) => current <= TOP).map(({ current, athlete }) => [athlete.id, current]));
    const top = Object.keys(nieuw).length ? nieuw : vorigeTop(vorige, tour);
    if (top !== nieuw) console.error(`geen ranglijst voor ${tour}, de vorige telt`);
    return { ...leesTennis(bord.events, tour, top), tour, top };
  }));
  const [clubs, tours] = await Promise.all([voetbal, tennis]); // lukt er iets niet, dan blijft de vorige versie staan
  await writeFile(process.argv[2], JSON.stringify({
    opgehaald: Date.now(), voetbal: voegSamen(clubs.flatMap((lijst) => lijst.slice(0, 8))),
    tennis: tours.flatMap(({ wedstrijden }) => wedstrijden), toernooien: tours.flatMap(({ toernooien }) => toernooien),
    ranglijst: Object.fromEntries(tours.map(({ tour, top }) => [tour, top])),
  }));
}
