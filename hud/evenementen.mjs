// Haalt de evenementen van de komende twee weken uit de UITagenda van Explore Breda en schrijft ze als JSON.
// Gebruik: node hud/evenementen.mjs evenementen.json
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const AGENDA = "https://www.explorebreda.com/nl/evenementen", DAGEN = 14, VAAK = 6;
// De site schrijft Nederlandse tijd met "+00:00" erachter. Zonder dat stuk leest de browser hem goed.
const lokaal = (tijd) => tijd.slice(0, 16);

export function leesAgenda(html) {
  const ruw = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const items = ruw && JSON.parse(ruw).props?.pageProps?.page?.items;
  if (!Array.isArray(items)) throw new Error("De UITagenda is anders opgebouwd");
  return items;
}

// Houdt alleen de keren over die tussen nu en over twee weken vallen. nu = "2026-12-29T23:05", Nederlandse tijd.
export function komend(items, nu) {
  const [begin, grens] = [-DAGEN, DAGEN].map((dagen) => new Date(Date.parse(nu + "Z") + dagen * 86400000).toISOString().slice(0, 16));
  return items.flatMap(({ slug, title, introText, image, dates, tags }) => {
    const rond = (dates ?? []).filter(({ from }) => from).map(({ from, until }) => ({ van: lokaal(from), tot: lokaal(until ?? from) })).filter(({ van, tot }) => tot > begin && van < grens);
    const keren = rond.filter(({ van, tot }) => tot > nu || van > nu).sort((a, b) => a.van.localeCompare(b.van));
    if (!keren.length || !title || !/^[\w-]+$/.test(slug ?? "")) return [];
    return [{ titel: title, tekst: introText ?? "", link: `${AGENDA}/${slug}`, foto: image?.url?.startsWith("https://") ? image.url : null, soort: (tags ?? []).map((tag) => tag.title), keren,
      // Een tentoonstelling die bijna elke dag open is, hoort niet tussen de losse avonden. Iets wat elke week is wel.
      doorlopend: new Set(rond.map(({ van }) => van.slice(0, 10))).size >= VAAK || keren.some(({ van, tot }) => Date.parse(tot + "Z") - Date.parse(van + "Z") > 2 * 86400000) }];
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const alles = new Map();
  for (let bladzijde = 1; bladzijde <= 40; bladzijde++) {
    const antwoord = await fetch(`${AGENDA}?page=${bladzijde}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; agendalezer)" }, signal: AbortSignal.timeout(30000) });
    if (!antwoord.ok) throw new Error(`Bladzijde ${bladzijde}: status ${antwoord.status}`); // de vorige versie blijft dan staan
    const items = leesAgenda(await antwoord.text()), nieuw = items.filter(({ id }) => !alles.has(id));
    for (const item of nieuw) alles.set(item.id, item);
    if (!nieuw.length) break;
    await new Promise((klaar) => setTimeout(klaar, 1000)); // rustig aan met andermans site
  }
  const nu = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Amsterdam" }).replace(" ", "T").slice(0, 16);
  const evenementen = komend([...alles.values()], nu);
  if (!evenementen.length) throw new Error("Geen evenementen gevonden");
  console.log(`${alles.size} evenementen gelezen, ${evenementen.length} in de komende ${DAGEN} dagen`);
  await writeFile(process.argv[2], JSON.stringify({ opgehaald: Date.now(), evenementen }));
}
