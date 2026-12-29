// Haalt koppen op bij de bronnen hieronder en schrijft ze als JSON. Nodig omdat een browser die feeds niet zelf mag lezen.
// Gebruik: node hud/nieuws.mjs nieuws.json
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Per onderwerp: [bron, feed, stuk dat in de link moet staan]. Alleen gratis te lezen bronnen; AD, BN DeStem, NRC en de Volkskrant hebben vaak een betaalmuur.
const nos = (feed) => ["NOS", "https://feeds.nos.nl/" + feed], nu = (feed, pad) => ["NU.nl", "https://www.nu.nl/rss/" + feed, pad], rtl = (deel) => ["RTL", "https://www.rtl.nl/rss.xml", `/nieuws/${deel}/`];
const cbs = (sport) => ["CBS", `https://www.cbssports.com/rss/headlines/${sport}/`, `/${sport}/`]; // CBS zet soms een andere sport in een feed
const FEEDS = {
  nieuws: {
    Nederland: [nos("nosnieuwsbinnenland"), nu("Algemeen", "/binnenland/"), rtl("binnenland")],
    Regio: [["BredaVandaag", "https://www.bredavandaag.nl/rss"], ["Omroep Brabant", "https://www.omroepbrabant.nl/rss"], ["Punt Avans", "https://punt.avans.nl/feed/"]],
    Tech: [["Tweakers", "https://tweakers.net/feeds/nieuws.xml"], ["Bright", "https://www.bright.nl/feed/news.xml"], nos("nosnieuwstech")],
    Games: [["IGN", "https://nl.ign.com/feed.xml"]],
    Wereld: [nos("nosnieuwsbuitenland"), nu("Algemeen", "/buitenland/"), rtl("buitenland")],
    Economie: [nos("nosnieuwseconomie"), nu("Economie"), rtl("economie")],
    Cultuur: [nos("nosnieuwscultuurenmedia"), nu("Achterklap")],
    Opmerkelijk: [nos("nosnieuwsopmerkelijk"), nu("Opmerkelijk")],
  },
  sport: {
    Voetbal: [nos("nosvoetbal"), ["VI", "https://www.vi.nl/feed/news.xml"], ["FCUpdate", "https://www.fcupdate.nl/rss"], nu("Voetbal")],
    Tennis: [nos("nossporttennis"), nu("Tennis")],
    NBA: [cbs("nba")], NFL: [cbs("nfl")], NHL: [cbs("nhl")], MLB: [cbs("mlb")],
  },
};
const TEKENS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", euml: "ë", egrave: "è", iuml: "ï", ouml: "ö", uuml: "ü", euro: "€", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—" };

const ontcijfer = (tekst) => tekst.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (heel, tien, zestien, naam) =>
  naam ? TEKENS[naam] ?? heel : String.fromCodePoint(tien ? +tien : parseInt(zestien, 16)));

const veld = (stuk, naam) => {
  const ruw = stuk.match(new RegExp(`<${naam}>([\\s\\S]*?)</${naam}>`))?.[1].trim() ?? "";
  const cdata = ruw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return (cdata ? cdata[1] : ontcijfer(ruw)).replace(/\s+/g, " ").trim();
};

// De inleiding zonder opmaak, afgekapt op een heel woord.
const inleiding = (stuk) => {
  const heel = ontcijfer(veld(stuk, "description").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  return heel.length > 180 ? heel.slice(0, 180).replace(/\s+\S*$/, "") + "…" : heel;
};

const foto = (stuk) => {
  const tag = stuk.match(/<(?:enclosure|media:content|media:thumbnail)\b[^>]*>/g)?.find((een) => !/type="(audio|video)/.test(een)) ?? "";
  const adres = ontcijfer((tag.match(/\burl="([^"]+)"/) ?? veld(stuk, "description").match(/<img[^>]*\bsrc="([^"]+)"/))?.[1] ?? "");
  return adres.startsWith("https://") ? adres : null;
};

export function leesFeed(xml, soort, bron) {
  return [...xml.matchAll(/<item[ >][\s\S]*?<\/item>/g)]
    .map(([stuk]) => ({ soort, bron, kop: veld(stuk, "title"), link: veld(stuk, "link"), tijd: Date.parse(veld(stuk, "pubDate")), tekst: inleiding(stuk), foto: foto(stuk) }))
    // Vaste rubrieken zoals "Wekdienst 28/12: ..." zijn programma-aankondigingen en "- ADV" is reclame.
    .filter(({ kop, link, tijd }) => kop && link.startsWith("https://") && tijd && !/^(Wekdienst )?\d+\/\d+\b|- ADV$/.test(kop));
}

const woorden = (kop) => new Set(kop.toLowerCase().match(/[\p{L}\d]{4,}/gu));
const zelfde = (a, b) => { const [klein, groot] = [woorden(a.kop), woorden(b.kop)].sort((x, y) => x.size - y.size); return klein.size > 2 && [...klein].filter((woord) => groot.has(woord)).length / klein.size >= .6; };

// Eerst van elke bron het nieuwste, dan van elke bron het tweede: zo overheerst een bron die veel schrijft niet.
// Schrijven twee bronnen over hetzelfde, dan blijft er één kop over.
export const meng = (lijsten) => lijsten
  .flatMap((items) => items.sort((a, b) => b.tijd - a.tijd).map((item, rang) => ({ item, rang })))
  .sort((a, b) => a.rang - b.rang || b.item.tijd - a.item.tijd)
  .reduce((uit, { item }) => uit.some((ander) => zelfde(ander, item)) ? uit : [...uit, item], []);

const opgehaald = {}; // een feed die bij twee onderwerpen hoort, halen we één keer op
const tekst = (adres) => opgehaald[adres] ??= fetch(adres, { headers: { "User-Agent": "Mozilla/5.0 (compatible; nieuwslezer)" }, signal: AbortSignal.timeout(20000) }).then((antwoord) => {
  if (!antwoord.ok) throw new Error("status " + antwoord.status);
  return antwoord.text();
});

const WEEK = 7 * 86400000;
async function haal(soort, [bron, adres, pad = ""]) {
  try {
    const items = leesFeed(await tekst(adres), soort, bron).filter(({ link, tijd }) => link.includes(pad) && tijd > Date.now() - WEEK);
    if (!items.length) throw new Error("geen koppen van deze week");
    return items.slice(0, 12);
  } catch (fout) {
    console.error(soort, bron, String(fout));
    return [];
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const uit = { opgehaald: Date.now() };
  for (const [naam, soorten] of Object.entries(FEEDS)) {
    uit[naam] = (await Promise.all(Object.entries(soorten).map(async ([soort, bronnen]) =>
      meng(await Promise.all(bronnen.map((bron) => haal(soort, bron)))).slice(0, 12)))).flat();
    if (!uit[naam].length) throw new Error("Geen koppen voor " + naam); // de vorige versie blijft dan staan
  }
  await writeFile(process.argv[2], JSON.stringify(uit));
}
