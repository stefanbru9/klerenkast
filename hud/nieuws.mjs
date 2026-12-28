// Haalt koppen op bij NOS en CBS Sports en schrijft ze als JSON. Nodig omdat een browser die feeds niet zelf mag lezen.
// Gebruik: node hud/nieuws.mjs nieuws.json
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const NOS = "https://feeds.nos.nl/", CBS = "https://www.cbssports.com/rss/headlines/";
const FEEDS = {
  nieuws: [["Nederland", NOS + "nosnieuwsbinnenland"], ["Economie", NOS + "nosnieuwseconomie"], ["Tech", NOS + "nosnieuwstech"], ["Wereld", NOS + "nosnieuwsbuitenland"], ["Cultuur en media", NOS + "nosnieuwscultuurenmedia"], ["Opmerkelijk", NOS + "nosnieuwsopmerkelijk"]],
  sport: [["Voetbal", NOS + "nosvoetbal"], ["Tennis", NOS + "nossporttennis"], ["Basketbal", CBS + "nba/", "/nba/"], ["American football", CBS + "nfl/", "/nfl/"], ["IJshockey", CBS + "nhl/", "/nhl/"], ["Honkbal", CBS + "mlb/", "/mlb/"]],
};
const TEKENS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const ontcijfer = (tekst) => tekst.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (heel, tien, zestien, naam) =>
  naam ? TEKENS[naam] ?? heel : String.fromCodePoint(tien ? +tien : parseInt(zestien, 16)));

const veld = (stuk, naam) => {
  const ruw = stuk.match(new RegExp(`<${naam}>([\\s\\S]*?)</${naam}>`))?.[1].trim() ?? "";
  const cdata = ruw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return (cdata ? cdata[1] : ontcijfer(ruw)).replace(/\s+/g, " ").trim();
};

export function leesFeed(xml, soort) {
  return [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)]
    .map(([stuk]) => ({ soort, kop: veld(stuk, "title"), link: veld(stuk, "link"), tijd: Date.parse(veld(stuk, "pubDate")) }))
    // Vaste rubrieken zoals "Wekdienst 28/12: ..." zijn programma-aankondigingen, geen nieuws.
    .filter(({ kop, link, tijd }) => kop && link.startsWith("https://") && tijd && !/^(Wekdienst )?\d+\/\d+\b/.test(kop));
}

// CBS zet soms een bericht over een andere sport in een feed; met `pad` valt dat weg.
async function haal([soort, adres, pad = ""]) {
  try {
    const antwoord = await fetch(adres, { signal: AbortSignal.timeout(20000) });
    if (!antwoord.ok) throw new Error("status " + antwoord.status);
    const items = leesFeed(await antwoord.text(), soort).filter(({ link }) => link.includes(pad));
    if (!items.length) throw new Error(`geen koppen, status ${antwoord.status}`);
    return items.slice(0, 12);
  } catch (fout) {
    console.error(soort, String(fout));
    return [];
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const uit = { opgehaald: Date.now() };
  for (const [naam, feeds] of Object.entries(FEEDS)) {
    uit[naam] = (await Promise.all(feeds.map(haal))).flat();
    if (!uit[naam].length) throw new Error("Geen koppen voor " + naam); // de vorige versie blijft dan staan
  }
  await writeFile(process.argv[2], JSON.stringify(uit));
}
