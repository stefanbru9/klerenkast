// De tab Vrije tijd: Spotify bedienen, evenementen in Breda en je kijk- en gamelijst met releasedatums.
// Gebruikt vind, maak, lees, klokTijd, datumDeel, dagNaam, dagSleutel, haalPrive en SLEUTEL uit index.html.
const leesJson = (naam, anders) => { try { return JSON.parse(lees(naam)) ?? anders; } catch { return anders; } };
const buiten = (link, eigen, ...kinderen) => maak("a", { href: link?.startsWith("https://") ? link : "#", target: "_blank", rel: "noopener", ...eigen }, ...kinderen);
const vrijOpen = () => document.body.dataset.scherm === "vrijetijd" && !document.hidden;

/* ---------- Spotify ---------- */
// Inloggen gaat met PKCE: zonder geheim, dus het mag in een openbare pagina. Je Client ID en je sleutels staan alleen in deze browser.
// Spotify verbiedt bediening met je stem of door een AI-assistent (Developer Policy, III.3). Bouw dat dus niet op deze koppeling.
const SPOTIFY = "https://api.spotify.com/v1/me/", INLOG = "https://accounts.spotify.com/";
const ID = "hud-spotify-id", TOEGANG = "hud-spotify", POGING = "hud-spotify-poging", TERUG = new URL(".", location.href).href;
let speelt = null, actief = "", gelezen = 0, rust = 0, ververst = null, sleept = false;

const standSpotify = (tekst, let_ = false) => { vind("sp-stand").textContent = tekst; vind("sp-stand").classList.toggle("let", let_); };
const meldSpotify = (tekst) => { vind("sp-melding").textContent = tekst; };
const willekeurig = (bytes) => naarBase64(crypto.getRandomValues(new Uint8Array(bytes)));
const naarBase64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

async function naarInlog() {
  const poging = { geheim: willekeurig(48), staat: willekeurig(12) };
  localStorage.setItem(POGING, JSON.stringify(poging));
  const proef = naarBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(poging.geheim))));
  location.assign(`${INLOG}authorize?` + new URLSearchParams({ client_id: lees(ID), response_type: "code", redirect_uri: TERUG, state: poging.staat, code_challenge_method: "S256", code_challenge: proef, scope: "user-read-playback-state user-modify-playback-state playlist-read-private" }));
}

async function haalToegang(velden) {
  const antwoord = await fetch(INLOG + "api/token", { method: "POST", body: new URLSearchParams({ client_id: lees(ID), ...velden }), signal: AbortSignal.timeout(12000) });
  const uit = await antwoord.json().catch(() => ({}));
  if (!antwoord.ok) throw Object.assign(new Error(uit.error ?? "status " + antwoord.status), { reden: uit.error });
  localStorage.setItem(TOEGANG, JSON.stringify({ sleutel: uit.access_token, tot: Date.now() + (uit.expires_in - 60) * 1000, ververs: uit.refresh_token ?? velden.refresh_token }));
}

// Spotify stuurt je na het inloggen terug naar deze pagina met ?code=... in het adres.
async function rondInlogAf() {
  const vraag = new URLSearchParams(location.search), poging = leesJson(POGING);
  if (!vraag.has("state") || !(vraag.has("code") || vraag.has("error"))) return;
  history.replaceState(null, "", TERUG + "#vrijetijd"); // de code niet in het adres of de geschiedenis laten staan
  localStorage.removeItem(POGING);
  if (!poging || poging.staat !== vraag.get("state")) return "Inloggen is niet afgerond. Probeer het opnieuw.";
  if (vraag.has("error")) return "Je hebt Spotify geen toestemming gegeven.";
  try { await haalToegang({ grant_type: "authorization_code", code: vraag.get("code"), redirect_uri: TERUG, code_verifier: poging.geheim }); } catch (fout) {
    console.error(fout);
    return "Inloggen bij Spotify lukt niet. Controleer je Client ID en probeer het opnieuw.";
  }
}

async function toegang() {
  const nu = leesJson(TOEGANG);
  if (!nu) throw Object.assign(new Error("niet gekoppeld"), { reden: "invalid_grant" });
  if (nu.tot > Date.now()) return nu.sleutel;
  // Spotify kan bij verversen een nieuwe sleutel geven die de oude vervangt, dus nooit twee keer tegelijk.
  ververst ??= haalToegang({ grant_type: "refresh_token", refresh_token: nu.ververs }).finally(() => { ververst = null; });
  try { await ververst; } catch (fout) {
    const ander = leesJson(TOEGANG); // een ander tabblad kan net hebben ververst
    if (fout.reden !== "invalid_grant" || !ander || ander.ververs === nu.ververs) throw fout;
  }
  return leesJson(TOEGANG).sleutel;
}

async function spotify(pad, methode = "GET", inhoud, nogEens = true) {
  if (Date.now() < rust) throw Object.assign(new Error("te veel verzoeken"), { reden: "RUST" });
  const antwoord = await fetch(SPOTIFY + pad, { method: methode, headers: { Authorization: "Bearer " + await toegang() }, body: inhoud && JSON.stringify(inhoud), signal: AbortSignal.timeout(12000) });
  if (antwoord.ok) return methode === "GET" && antwoord.status !== 204 ? antwoord.json() : null;
  if (antwoord.status === 429) { rust = Date.now() + (Number(antwoord.headers.get("Retry-After")) || 60) * 1000; throw Object.assign(new Error("te veel verzoeken"), { reden: "RUST" }); }
  if (antwoord.status === 401 && nogEens && leesJson(TOEGANG)) { // te vroeg verlopen: ververs en probeer het één keer opnieuw
    localStorage.setItem(TOEGANG, JSON.stringify({ ...leesJson(TOEGANG), tot: 0 }));
    return spotify(pad, methode, inhoud, false);
  }
  const { error } = await antwoord.json().catch(() => ({}));
  throw Object.assign(new Error(error?.message ?? "status " + antwoord.status), { reden: error?.reason, status: antwoord.status });
}

function foutSpotify(fout) {
  console.error(fout);
  if (fout.reden === "invalid_grant") {
    localStorage.removeItem(TOEGANG);
    toonKoppeling();
    return meldSpotify("Je koppeling is verlopen. Spotify vraagt elke 6 maanden om opnieuw in te loggen.");
  }
  standSpotify("lukt niet", true);
  meldSpotify(fout.reden === "RUST" ? `Spotify vraagt om rust. Probeer het na ${klokTijd(rust)} opnieuw.`
    : fout.reden === "PREMIUM_REQUIRED" ? "Bedienen kan alleen met Spotify Premium."
    : fout.reden === "NO_ACTIVE_DEVICE" || fout.status === 404 ? "Geen apparaat gevonden. Open Spotify op je pc of telefoon en probeer het opnieuw."
    : fout.status === 403 ? "Spotify staat dit nu niet toe. Log in met het account waarmee je de app hebt gemaakt." : "Spotify is niet bereikbaar. Controleer je internet.");
}

function toonKoppeling() {
  const gekoppeld = Boolean(leesJson(TOEGANG));
  vind("sp-koppel").hidden = gekoppeld;
  vind("sp-speler").hidden = !gekoppeld;
  vind("sp-id").value = lees(ID) ?? "";
  vind("sp-terug").textContent = TERUG;
  if (!gekoppeld) { speelt = null; standSpotify("niet gekoppeld", true); }
  return gekoppeld;
}

const minuut = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
function toonVoortgang() {
  const duurt = speelt?.item?.duration_ms;
  if (!duurt) return;
  const nu = Math.min(duurt, speelt.progress_ms + (speelt.is_playing ? Date.now() - gelezen : 0));
  vind("sp-balk").style.setProperty("--deel", nu / duurt * 100 + "%");
  vind("sp-tijd").textContent = `${minuut(nu)} / ${minuut(duurt)}`;
  if (nu === duurt && speelt.is_playing && Date.now() - gelezen > 2000 && vrijOpen()) laadSpeler(); // het volgende nummer
}

function toonSpeler() {
  const nummer = speelt?.item, album = nummer?.album ?? nummer?.show, hoes = (nummer?.images ?? album?.images)?.find(({ width }) => width <= 640) ?? album?.images?.[0], link = nummer?.external_urls?.spotify;
  vind("sp-hoes").hidden = !hoes;
  if (hoes) { vind("sp-hoes").href = link ?? "https://open.spotify.com"; if (vind("sp-hoes").firstChild.src !== hoes.url) vind("sp-hoes").firstChild.src = hoes.url; }
  const maker = nummer?.artists?.map(({ name }) => name).join(", ") ?? nummer?.show?.name;
  vind("sp-titel").replaceChildren(nummer ? buiten(link, { title: nummer.name }, nummer.name) : speelt ? "Reclame" : "Er speelt niets");
  vind("sp-maker").textContent = nummer ? maker : speelt ? "" : "Kies een afspeellijst, of druk op afspelen om verder te gaan.";
  vind("sp-open").href = link ?? "https://open.spotify.com";
  for (const vak of ["sp-balk", "sp-tijd"]) vind(vak).hidden = !nummer;
  const aan = Boolean(speelt?.is_playing), mag = speelt?.actions?.disallows ?? {};
  vind("sp-speel").ariaLabel = aan ? "Pauzeer" : "Speel af";
  vind("sp-speel").classList.toggle("aan", aan);
  vind("sp-vorige").disabled = !speelt || Boolean(mag.skipping_prev);
  vind("sp-volgende").disabled = !speelt || Boolean(mag.skipping_next);
  const apparaat = speelt?.device, volume = apparaat?.supports_volume !== false && apparaat?.volume_percent;
  vind("sp-geluid").hidden = !Number.isFinite(volume); // op een iPhone kan het volume alleen op het toestel zelf
  if (Number.isFinite(volume) && !sleept) vind("sp-volume").value = volume;
  if (apparaat?.id && apparaat.id !== actief) vind("sp-apparaat").value = actief = apparaat.id; // jouw keuze blijft staan zolang Spotify niet wisselt
  standSpotify(!speelt ? "stil" : aan ? "speelt" : "gepauzeerd");
  toonVoortgang();
}

async function laadSpeler() {
  if (!leesJson(TOEGANG) || Date.now() < rust) return;
  try {
    speelt = await spotify("player?additional_types=track,episode");
    gelezen = Date.now();
    if (!speelt || ![...vind("sp-apparaat").options].some(({ value }) => value === speelt.device?.id)) await laadApparaten();
    meldSpotify("");
    toonSpeler();
  } catch (fout) { foutSpotify(fout); }
}

async function laadApparaten() {
  const kies = vind("sp-apparaat"), oud = kies.value, { devices } = await spotify("player/devices");
  const bruikbaar = devices.filter(({ id, is_restricted }) => id && !is_restricted);
  kies.replaceChildren(...bruikbaar.length ? bruikbaar.map(({ id, name }) => maak("option", { value: id, textContent: name })) : [maak("option", { value: "", textContent: "Open Spotify op een apparaat" })]);
  kies.value = bruikbaar.find(({ id }) => id === oud)?.id ?? bruikbaar.find(({ is_active }) => is_active)?.id ?? bruikbaar[0]?.id ?? "";
}

async function laadLijsten() {
  try {
    const { items } = await spotify("playlists?limit=50");
    vind("sp-lijst").replaceChildren(maak("option", { value: "", textContent: "Kies een afspeellijst" }), ...items.filter(Boolean).map(({ uri, name }) => maak("option", { value: uri, textContent: name })));
  } catch (fout) { foutSpotify(fout); }
}

async function bedien(pad, methode, inhoud) {
  try {
    await spotify(pad, methode, inhoud);
    setTimeout(laadSpeler, 400); // Spotify heeft even nodig om de nieuwe stand te melden
  } catch (fout) { foutSpotify(fout); }
}
const speelAf = (inhoud) => bedien("player/play" + (vind("sp-apparaat").value ? "?device_id=" + encodeURIComponent(vind("sp-apparaat").value) : ""), "PUT", inhoud);

async function openSpotify() {
  if (!toonKoppeling()) return;
  await laadSpeler();
  if (leesJson(TOEGANG) && vind("sp-lijst").options.length < 2) laadLijsten();
}

/* ---------- Evenementen in Breda ---------- */
// Een GitHub Action zet hier twee keer per dag de UITagenda van Explore Breda klaar (.github/workflows/evenementen.yml).
const EVENEMENTEN = "https://raw.githubusercontent.com/stefanbru9/klerenkast/evenementen/evenementen.json";
const PERIODEN = ["Dit weekend", "Komende 7 dagen"];
let agendaBreda = null, gekozenPeriode = PERIODEN[0];

const plusDagen = (dag, aantal) => { const datum = new Date(dag); datum.setDate(datum.getDate() + aantal); return datum; };
// Vrijdag tot en met zondag. In het weekend zelf: vanaf vandaag.
function periodeDagen(periode, nu = new Date()) {
  if (periode !== PERIODEN[0]) return Array.from({ length: 7 }, (_, i) => dagSleutel(plusDagen(nu, i)));
  const dag = nu.getDay() || 7, begin = Math.max(0, 5 - dag);
  return Array.from({ length: 8 - dag - begin }, (_, i) => dagSleutel(plusDagen(nu, begin + i)));
}
const nietVoorbij = ({ van, tot }, nu = dagSleutel() + "T" + klokTijd(Date.now())) => tot > nu || van > nu;
// De agenda schrijft 00:00 of 23:59 als er geen tijd bekend is.
function tijdVan({ van, tot }) {
  const onbekend = /T(00:00|23:59)$/.test(van) && van.slice(0, 10) === tot.slice(0, 10);
  return onbekend ? "hele dag" : van.slice(11) + (tot > van ? `–${tot.slice(11)}` : "");
}

function toonEvenementen() {
  const dagen = periodeDagen(gekozenPeriode), lijst = vind("e-dagen");
  vind("e-periode").replaceChildren(...PERIODEN.map((periode) => { const knop = maak("button", { type: "button", textContent: periode, onclick: () => { gekozenPeriode = periode; toonEvenementen(); } }); knop.setAttribute("aria-pressed", periode === gekozenPeriode); return knop; }));
  if (!agendaBreda) return;
  const los = agendaBreda.evenementen.filter(({ doorlopend }) => !doorlopend);
  lijst.replaceChildren(...dagen.map((dag) => {
    const items = los.map((item) => ({ ...item, keren: item.keren.filter((keer) => keer.van.startsWith(dag) && nietVoorbij(keer)) })).filter(({ keren }) => keren.length).sort((a, b) => a.keren[0].van.localeCompare(b.keren[0].van));
    return maak("section", {}, maak("h3", {}, datumDeel(new Date(dag + "T12:00"), { weekday: "long", day: "numeric", month: "long" })),
      maak("ul", {}, ...items.length ? items.map(({ titel, tekst, link, foto, soort, keren }) => maak("li", {}, buiten(link, { title: tekst },
        ...foto?.startsWith("https://") ? [maak("img", { alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror: ({ target }) => target.remove(), src: foto })] : [],
        maak("div", {}, maak("span", { textContent: keren.map(tijdVan).join(", ") }), maak("p", { textContent: titel }), maak("small", { textContent: soort.slice(0, 3).join(", ") })))))
        : [maak("li", { className: "leeg", textContent: "Geen losse evenementen." })]));
  }));
  const [begin, eind] = [dagen[0], dagen.at(-1)], loopt = agendaBreda.evenementen.filter(({ doorlopend, keren }) => doorlopend && keren.some((keer) => keer.van.slice(0, 10) <= eind && keer.tot.slice(0, 10) >= begin && nietVoorbij(keer)));
  vind("e-loopt").hidden = !loopt.length;
  vind("e-loopt").querySelector("summary").textContent = `Loopt langer door: ${loopt.length} tentoonstellingen en activiteiten`;
  vind("e-loopt").querySelector("ul").replaceChildren(...loopt.map(({ titel, tekst, link }) => maak("li", {}, buiten(link, { title: tekst, textContent: titel }))));
}

async function laadEvenementen() {
  const stand = vind("e-stand");
  try {
    const antwoord = await fetch(EVENEMENTEN, { signal: AbortSignal.timeout(12000) });
    if (!antwoord.ok) throw new Error("status " + antwoord.status);
    agendaBreda = await antwoord.json();
    const oud = Date.now() - agendaBreda.opgehaald > 2 * 86400000;
    stand.textContent = "van " + datumDeel(new Date(agendaBreda.opgehaald), { day: "numeric", month: "short" });
    stand.classList.toggle("let", oud);
  } catch (fout) {
    console.error(fout);
    stand.textContent = agendaBreda ? "verversen lukt niet" : "laden lukt niet";
    stand.classList.add("let");
  }
  toonEvenementen();
}

/* ---------- Kijk- en gamelijst ---------- */
// Films en games komen uit Wikidata, series uit TVmaze. Beide werken zonder account. De lijst staat in deze browser.
const LIJST = "hud-lijst", NAGEKEKEN = "hud-lijst-nagekeken", SOORTEN = ["Film", "Serie", "Game"];
const PLEKKEN = [["Q55", "Nederland"], ["Q13780930", "wereldwijd"], ["Q31", "België"], ["Q183", "Duitsland"], ["Q145", "VK"], ["Q142", "Frankrijk"], ["Q30", "VS"]];
let zoekSoort = SOORTEN[0], zoekNummer = 0;

// Kiest uit alle releasedatums bij Wikidata de Nederlandse, anders de wereldwijde, anders de eerste uit een land dichtbij.
function kiesDatum(claims, nu = new Date()) {
  const datums = (claims ?? []).filter(({ rank, mainsnak }) => rank !== "deprecated" && mainsnak.datavalue?.value.precision >= 9).map(({ mainsnak: { datavalue: { value } }, qualifiers }) => {
    const stukken = value.precision === 9 ? 4 : value.precision === 10 ? 7 : 10;
    return { datum: value.time.slice(1, 1 + stukken), plekken: (qualifiers?.P291 ?? []).map((plek) => plek.datavalue?.value.id) };
  }).filter(({ datum }) => +datum.slice(0, 4) <= nu.getFullYear() + 15) // typfouten zoals het jaar 2208
    .sort((a, b) => a.datum.slice(0, 4).localeCompare(b.datum.slice(0, 4)) || b.datum.length - a.datum.length || a.datum.localeCompare(b.datum));
  for (const [id, naam] of PLEKKEN) {
    const eigen = datums.find(({ plekken }) => plekken.includes(id));
    if (eigen) return { datum: eigen.datum, waar: naam };
  }
  return { datum: datums[0]?.datum ?? null, waar: "" };
}

// Telt af naar "2027-06-30", "2027-06" of "2027".
function aftellen(datum, vandaag = dagSleutel()) {
  if (!datum) return { tekst: "geen datum", klaar: false };
  if (datum.length < 10) return { tekst: datum < vandaag.slice(0, datum.length) ? "nu uit" : datum.length === 4 ? "in " + datum : datumDeel(new Date(datum + "-15T12:00"), { month: "long", year: "numeric" }), klaar: datum < vandaag.slice(0, datum.length) };
  const dagen = Math.round((new Date(datum + "T12:00") - new Date(vandaag + "T12:00")) / 86400000);
  return { tekst: dagen < 0 ? "nu uit" : dagen === 0 ? "vandaag" : dagen === 1 ? "morgen" : `nog ${dagen} dagen`, klaar: dagen <= 0 };
}

async function haalOpen(adres) {
  const antwoord = await fetch(adres, { signal: AbortSignal.timeout(12000) });
  if (!antwoord.ok) throw new Error("status " + antwoord.status);
  return antwoord.json();
}
const wikidata = (vraag) => haalOpen("https://www.wikidata.org/w/api.php?" + new URLSearchParams({ format: "json", origin: "*", ...vraag }));

const aflevering = (serie) => {
  const volgende = serie._embedded?.nextepisode, nieuw = !volgende && serie.premiered > dagSleutel();
  return { datum: volgende?.airdate || (nieuw ? serie.premiered : null), waar: volgende ? `seizoen ${volgende.season}${volgende.number ? `, aflevering ${volgende.number}` : ""}` : nieuw ? "eerste aflevering" : serie.status === "Ended" ? "serie is afgelopen" : "nog geen nieuwe aflevering bekend" };
};
const haalSerie = async (id) => aflevering(await haalOpen(`https://api.tvmaze.com/shows/${id}?embed=nextepisode`));

async function zoekTitels(soort, tekst) {
  if (soort === "Serie") return (await haalOpen("https://api.tvmaze.com/search/shows?" + new URLSearchParams({ q: tekst }))).slice(0, 6).map(({ show }) => ({ soort, bron: String(show.id), titel: show.name, link: show.url,
    uitleg: [show.premiered?.slice(0, 4), (show.network ?? show.webChannel)?.name].filter(Boolean).join(", ") }));
  // P4947 is het filmnummer bij TMDB, P5794 het gamenummer bij IGDB: zo komen er alleen films of games uit.
  const { query } = await wikidata({ action: "query", list: "search", srsearch: `${tekst} haswbstatement:${soort === "Film" ? "P4947" : "P5794"}`, srlimit: 6, srprop: "" });
  const ids = query.search.map(({ title }) => title);
  if (!ids.length) return [];
  const { entities } = await wikidata({ action: "wbgetentities", ids: ids.join("|"), props: "labels|claims", languages: "nl", languagefallback: 1 });
  return ids.map((id) => entities[id]).filter((item) => item?.labels?.nl).map(({ id, labels, claims }) => {
    const keuze = kiesDatum(claims?.P577);
    return { soort, bron: id, titel: labels.nl.value, link: "https://www.wikidata.org/wiki/" + id, uitleg: keuze.datum?.slice(0, 4) ?? "geen datum", ...keuze };
  });
}

const leesLijst = () => { const lijst = leesJson(LIJST, []); return Array.isArray(lijst) ? lijst : []; };
const bewaarLijst = (lijst) => { localStorage.setItem(LIJST, JSON.stringify(lijst)); toonLijst(); };
const zelfdeItem = (a, b) => a.soort === b.soort && (a.bron ?? a.titel) === (b.bron ?? b.titel);

function toonLijst() {
  const lijst = leesLijst(), volgorde = ({ datum }) => { const { klaar } = aftellen(datum); return !datum ? 1 : klaar ? 0 : 0.5; };
  // Eerst wat je nu al kunt kijken of spelen, dan wat het eerst uitkomt, dan alles zonder datum.
  const open = lijst.filter(({ gezien }) => !gezien).sort((a, b) => volgorde(a) - volgorde(b) || (a.datum ?? "").localeCompare(b.datum ?? "") || a.titel.localeCompare(b.titel));
  const rij = (item) => {
    const { tekst, klaar } = aftellen(item.datum), { soort, titel, datum, waar, link, gezien } = item;
    return maak("li", {}, maak("label", {}, maak("input", { type: "checkbox", checked: Boolean(gezien), ariaLabel: `${titel} ${soort === "Game" ? "gespeeld" : "gezien"}`, onchange: ({ target }) => bewaarLijst(leesLijst().map((ander) => zelfdeItem(ander, item) ? { ...ander, gezien: target.checked } : ander)) })),
      maak("div", {}, maak("p", {}, link ? buiten(link, { textContent: titel }) : titel), maak("small", { textContent: [soort, waar].filter(Boolean).join(", ") })),
      maak("div", { className: "wanneer" + (klaar ? " uit" : "") }, maak("b", { textContent: gezien ? "" : tekst }), maak("small", { textContent: datum?.length === 10 ? datumDeel(new Date(datum + "T12:00"), { day: "numeric", month: "short", year: "numeric" }) : "" })),
      maak("button", { type: "button", className: "weg", ariaLabel: `Haal ${titel} van je lijst`, title: "Van je lijst halen", textContent: "×", onclick: () => bewaarLijst(leesLijst().filter((ander) => !zelfdeItem(ander, item))) }));
  };
  vind("l-lijst").replaceChildren(...open.length ? open.map(rij) : [maak("li", { className: "leeg", textContent: "Je lijst is leeg. Zoek hierboven een film, serie of game." })]);
  const gezien = lijst.filter((item) => item.gezien);
  vind("l-gezien").hidden = !gezien.length;
  vind("l-gezien").querySelector("summary").textContent = `Gezien of gespeeld: ${gezien.length}`;
  vind("l-gezien").querySelector("ul").replaceChildren(...gezien.map(rij));
  vind("l-stand").textContent = open.length ? `${open.length} op je lijst` : "";
}

function toonSoorten() {
  vind("l-soort").replaceChildren(...SOORTEN.map((soort) => { const knop = maak("button", { type: "button", textContent: soort, onclick: () => { zoekSoort = soort; toonSoorten(); if (vind("l-zoek").value.trim()) zoek(); } }); knop.setAttribute("aria-pressed", soort === zoekSoort); return knop; }));
}

async function zetOpLijst({ uitleg, ...item }) {
  const melding = vind("l-melding");
  vind("l-gevonden").replaceChildren();
  vind("l-zoek").value = "";
  melding.textContent = "";
  if (leesLijst().some((ander) => zelfdeItem(ander, item))) { melding.textContent = `${item.titel} staat al op je lijst.`; return; }
  if (item.soort === "Serie" && item.bron) try { Object.assign(item, await haalSerie(item.bron)); } catch (fout) {
    console.error(fout);
    localStorage.removeItem(NAGEKEKEN); // dan haalt de volgende keer de datum alsnog op
    melding.textContent = "De datum ophalen lukt nu niet. De HUD probeert het later opnieuw.";
  }
  bewaarLijst([...leesLijst(), item]);
}

async function zoek() {
  const tekst = vind("l-zoek").value.trim(), soort = zoekSoort, nummer = ++zoekNummer, melding = vind("l-melding"), gevonden = vind("l-gevonden");
  if (!tekst) return;
  gevonden.replaceChildren();
  melding.textContent = "Zoeken…";
  let titels = [], uitkomst = "";
  try { titels = await zoekTitels(soort, tekst); uitkomst = titels.length ? "" : "Niets gevonden. Probeer de Engelse titel."; } catch (fout) { console.error(fout); uitkomst = "Zoeken lukt nu niet."; }
  if (nummer !== zoekNummer) return; // je zoekt intussen al iets anders
  melding.textContent = uitkomst;
  const knop = (item, uitleg) => maak("li", {}, maak("button", { type: "button", onclick: () => zetOpLijst(item) }, maak("span", { textContent: item.titel }), maak("small", { textContent: uitleg })));
  gevonden.replaceChildren(...titels.map((item) => knop(item, item.uitleg)), knop({ soort, titel: tekst, datum: null }, "zelf toevoegen, zonder datum"));
}

// Releasedatums schuiven vaak op, dus kijk ze elke 12 uur na.
async function kijkLijstNa() {
  const lijst = leesLijst().filter(({ bron, gezien }) => bron && !gezien);
  if (!lijst.length || Date.now() - Number(lees(NAGEKEKEN)) < 43200000) return;
  localStorage.setItem(NAGEKEKEN, Date.now());
  for (const item of lijst) {
    try {
      const nieuw = item.soort === "Serie" ? await haalSerie(item.bron) : kiesDatum((await wikidata({ action: "wbgetclaims", entity: item.bron, property: "P577" })).claims?.P577);
      bewaarLijst(leesLijst().map((ander) => zelfdeItem(ander, item) ? { ...ander, ...nieuw } : ander));
    } catch (fout) { console.error(fout); return localStorage.removeItem(NAGEKEKEN); }
  }
}

/* ---------- Aanbevolen ---------- */
// hud-prive maakt elke nacht aanbevolen.json uit je Letterboxd, Netflix en Steam. Wat je afwijst, onthoudt deze browser.
const AFGEWEZEN = "hud-afgewezen", BEHEER = "https://github.com/stefanbru9/hud-prive/", GEHEIM = BEHEER + "settings/secrets/actions/new";
const HULP = {
  tmdb: ["Films en series: maak een gratis sleutel bij ", ["TMDB", "https://www.themoviedb.org/settings/api"], " en bewaar hem ", ["als secret TMDB_TOKEN", GEHEIM], "."],
  steam: ["Games: maak een sleutel bij ", ["Steam", "https://steamcommunity.com/dev/apikey"], " en bewaar hem ", ["als secret STEAM_API_KEY", GEHEIM], "."],
};
let tips = null, gekozenTip = "Alles", tipFout = false;

// Zonder wat je hebt afgewezen of al op je kijk- en gamelijst staat. Bij Alles om en om: film, serie, game.
function kiesTips(items, soort, weg, titels) {
  const over = items.filter(({ link, titel }) => !weg.includes(link) && !titels.includes(titel.toLowerCase()));
  if (soort !== "Alles") return over.filter((item) => item.soort === soort);
  const teller = {};
  return over.map((item) => ({ item, rang: teller[item.soort] = (teller[item.soort] ?? 0) + 1 })).sort((a, b) => a.rang - b.rang).map(({ item }) => item).slice(0, 12);
}

function toonAanbevolen() {
  const { items = [], mist = [], fouten = {}, opgehaald } = tips ?? {}, soorten = SOORTEN.filter((soort) => items.some((item) => item.soort === soort));
  if (!soorten.includes(gekozenTip)) gekozenTip = "Alles";
  vind("a-stand").textContent = tipFout ? "laden lukt niet" : opgehaald ? "van " + datumDeel(new Date(opgehaald), { day: "numeric", month: "short" }) : "niet gekoppeld";
  vind("a-stand").classList.toggle("let", tipFout || !opgehaald);
  vind("a-soort").replaceChildren(...(soorten.length > 1 ? ["Alles", ...soorten] : []).map((soort) => { const knop = maak("button", { type: "button", textContent: soort, onclick: () => { gekozenTip = soort; toonAanbevolen(); } }); knop.setAttribute("aria-pressed", soort === gekozenTip); return knop; }));
  const weg = leesJson(AFGEWEZEN, []), lijst = kiesTips(items, gekozenTip, weg, leesLijst().map(({ titel }) => titel.toLowerCase()));
  vind("a-kaarten").replaceChildren(...lijst.map(({ soort, titel, datum, tekst, cijfer, foto, link, waar, omdat }) => maak("li", {},
    buiten(link, {}, ...foto?.startsWith("https://") ? [maak("img", { alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror: ({ target }) => target.remove(), src: foto })] : [],
      maak("span", { className: "mono" }, maak("b", { textContent: soort }), " " + [datum?.slice(0, 4), soort === "Game" ? `${cijfer}% positief` : `${String(cijfer).replace(".", ",")} van 10`, ...soort === "Game" ? [] : waar].filter(Boolean).join(", ")),
      maak("h3", { textContent: titel }), maak("p", { className: "omdat", textContent: `Past bij ${omdat.join(" en ")}` }), maak("p", { textContent: tekst, title: tekst })),
    maak("div", { className: "doe" },
      maak("button", { type: "button", textContent: "Op mijn lijst", ariaLabel: `Zet ${titel} op mijn lijst`, onclick: () => { bewaarLijst([...leesLijst(), { soort, titel, link, datum, waar: soort === "Game" ? "" : waar.join(", ") }]); toonAanbevolen(); } }),
      maak("button", { type: "button", textContent: "Niet voor mij", ariaLabel: `${titel} is niet voor mij`, onclick: () => { localStorage.setItem(AFGEWEZEN, JSON.stringify([...leesJson(AFGEWEZEN, []), link])); toonAanbevolen(); } })))));
  const regel = (delen) => maak("li", {}, ...delen.map((deel) => Array.isArray(deel) ? buiten(deel[1], { textContent: deel[0] }) : deel));
  vind("a-hulp").replaceChildren(...!tips ? [regel([tipFout ? "Je aanbevelingen laden lukt nu niet." : lees(SLEUTEL) ? "Er zijn nog geen aanbevelingen gemaakt, of je leessleutel werkt niet." : "Vul eerst je leessleutel in bij het ochtendrapport op Overzicht."])]
    : [...mist.filter((bron) => HULP[bron]).map((bron) => regel(HULP[bron])), ...Object.values(fouten).map((fout) => regel([`Let op: ${fout}.`])), ...items.length && !lijst.length ? [regel(["Je hebt alles gehad. Morgenvroeg kijkt de HUD opnieuw."])] : []]);
}

async function laadAanbevolen() {
  try { tips = lees(SLEUTEL) ? await haalPrive("aanbevolen.json") : null; tipFout = false; } catch (fout) { console.error(fout); tipFout = !tips; }
  toonAanbevolen();
}

/* ---------- Starten ---------- */
let vrijGestart = false;
function toonVrijetijd() {
  if (!vrijOpen()) return;
  openSpotify();
  toonEvenementen(); toonLijst(); kijkLijstNa(); laadAanbevolen();
  if (!vrijGestart || !agendaBreda) laadEvenementen();
  vrijGestart = true;
}

async function startVrijetijd() {
  vind("sp-koppel").onsubmit = (gebeurtenis) => { gebeurtenis.preventDefault(); localStorage.setItem(ID, vind("sp-id").value.trim()); naarInlog(); };
  vind("sp-kopieer").onclick = async ({ target }) => { try { await navigator.clipboard.writeText(TERUG); target.textContent = "gekopieerd"; } catch { target.textContent = "selecteer en kopieer zelf"; } };
  vind("sp-ontkoppel").onclick = () => { localStorage.removeItem(TOEGANG); vind("sp-lijst").replaceChildren(); meldSpotify(""); toonKoppeling(); };
  vind("sp-speel").onclick = () => speelt?.is_playing ? bedien("player/pause", "PUT") : speelAf();
  vind("sp-vorige").onclick = () => bedien("player/previous", "POST");
  vind("sp-volgende").onclick = () => bedien("player/next", "POST");
  vind("sp-volume").oninput = () => { sleept = true; };
  vind("sp-volume").onchange = ({ target }) => { sleept = false; bedien("player/volume?volume_percent=" + target.value, "PUT"); };
  vind("sp-apparaat").onchange = () => { if (speelt?.is_playing) speelAf(); }; // speel verder op het gekozen apparaat
  vind("sp-lijst").onchange = ({ target }) => { if (target.value) speelAf({ context_uri: target.value }); };
  vind("l-form").onsubmit = (gebeurtenis) => { gebeurtenis.preventDefault(); zoek(); };
  toonSoorten();
  const melding = await rondInlogAf();
  wissel(); // na het inloggen staat #vrijetijd in het adres
  if (melding) { toonKoppeling(); meldSpotify(melding); }
  setInterval(() => { if (vrijOpen()) toonVoortgang(); }, 1000);
  setInterval(() => { if (vrijOpen()) laadSpeler(); }, 10000);
  setInterval(() => { if (vrijOpen()) laadEvenementen(); }, 3600000);
  document.addEventListener("visibilitychange", toonVrijetijd);
}
