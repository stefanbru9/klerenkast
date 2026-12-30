// De tab Experimenteel Jarvis: stel hardop een vraag, en een stem legt het uit terwijl er panelen met beeld oplichten.
// Geen AI: de uitleg komt uit de Engelse Wikipedia, de stem en de spraakherkenning uit je browser. Dus geen sleutel nodig.
// Gebruikt vind, maak en lees uit index.html en haalOpen uit vrijetijd.js.
const WIKI = "https://en.wikipedia.org", PER_KEER = 5, STEM = "hud-jarvis-stem";
const OVERSLAAN = /^(references|notes|see also|external links|further reading|bibliography|sources|citations|footnotes|explanatory notes|works cited|gallery|contents)\b/i;

/* ---------- Van vraag naar uitleg ---------- */
function onderwerp(vraag) {
  return vraag.trim().replace(/[?!.\s]+$/, "")
    .replace(/^((hey|hi|hello|ok|okay|hé)\s+)?jarvis\b[,\s]*/i, "")
    .replace(/^(please\s+)?(can|could|would) you\s+(please\s+)?/i, "")
    .replace(/^(please\s+)?(what (can|do) you (know|tell me) about|what do you know about|(tell|teach) me (more |something )?about|tell me who|tell me what|explain( to me)?|vertel( me| mij)?( iets| meer)? over|leg uit)\s+/i, "")
    .replace(/^(who|what|where|wie|wat|waar)('s|\s+(is|are|was|were|zijn|waren))\s+/i, "")
    .replace(/^(who|what)\s+(?=.+\s(is|are|was|were)$)/i, "").replace(/(\s+really)?(\s+(is|are|was|were))?$/i, "")
    .replace(/^(a|an|the|een|de|het)\s+(?=\S)/i, "").trim();
}

// Splitst in zinnen, maar niet na afkortingen en voorletters zoals "Dr." en "J.".
function zinnen(tekst) {
  const uit = [];
  let vast = false;
  for (const { segment } of new Intl.Segmenter("en", { granularity: "sentence" }).segment(tekst)) {
    if (vast) uit[uit.length - 1] += segment; else uit.push(segment);
    vast = /(\b[A-Z]|\b(Dr|Mr|Mrs|Ms|Prof|St|Sr|Jr|No|vs|c|ca|e\.g|i\.e))\.\s*$/.test(segment);
  }
  return uit.map((zin) => zin.trim()).filter(Boolean);
}

// Wat tussen haakjes staat is vaak uitspraak of een jaartal: goed om te lezen, vervelend om te horen.
function spreektekst(zin) {
  const uit = zin.replace(/\s*[([][^()[\]]*[)\]]/g, "");
  return uit === zin ? zin.trim() : spreektekst(uit); // nog eens, voor haakjes in haakjes
}

// Alleen beeld van Wikipedia zelf. De grootste maat uit srcset, want zelf een maat verzinnen weigert Wikipedia soms.
function beeldVan(img) {
  const bron = img && [img.getAttribute("src"), ...(img.getAttribute("srcset") ?? "").split(/,\s+/).map((deel) => deel.trim().split(/\s+/)[0])].filter(Boolean).at(-1);
  if (!bron || Number(img.getAttribute("width")) < 80) return null;
  const adres = new URL(bron, WIKI);
  return adres.protocol === "https:" && adres.hostname === "upload.wikimedia.org" ? adres.href : null;
}

// Loopt de pagina van boven naar beneden door: eerst de inleiding, daarna per kop de eerste twee zinnen en de eerste foto.
function leesArtikel({ title, text }) {
  const pagina = new DOMParser().parseFromString(text, "text/html");
  pagina.querySelectorAll("style, script, sup.reference, .noprint, .IPA, .navbox, .hatnote, .mw-empty-elt").forEach((el) => el.remove());
  const schoon = (el) => el.textContent.replace(/\[(\d+|[a-z]|citation needed)\]/g, "").replace(/\(\s*[;,]*\s*/g, "(").replace(/\s*\(\)/g, "").replace(/\s+/g, " ").trim();
  const info = pagina.querySelector("table.infobox"), hoofd = { naam: title, tekst: [], beeld: null }, delen = [hoofd];
  let deel = hoofd, dicht = false;
  for (const el of pagina.querySelectorAll("h2, h3, p, figure, .thumb")) {
    if (el.closest("table, blockquote, li")) continue;
    if (/^H/.test(el.tagName)) {
      const naam = schoon(el);
      if (el.tagName === "H2") dicht = OVERSLAAN.test(naam);
      deel = { naam, tekst: [], beeld: null };
      if (!dicht) delen.push(deel);
    } else if (el.tagName === "P") {
      if (deel.tekst.length < (deel === hoofd ? 3 : 2)) deel.tekst.push(...zinnen(schoon(el)));
    } else deel.beeld ??= beeldVan(el.querySelector("img"));
  }
  for (const dit of delen) dit.tekst = dit.tekst.slice(0, dit === hoofd ? 3 : 2);
  hoofd.beeld = [...info?.querySelectorAll("img") ?? []].map(beeldVan).find(Boolean) ?? hoofd.beeld;
  info?.querySelectorAll("br, li + li").forEach((el) => el.before(", "));
  const feiten = [...info?.querySelectorAll("tr") ?? []].map((rij) => [rij.querySelector(":scope > th"), rij.querySelector(":scope > td")]).filter(([kop, cel]) => kop && cel)
    .map((paar) => paar.map((el) => schoon(el).replace(/( ?, ?)+/g, ", ").replace(/^, |, $/g, ""))).filter(([kop, waarde]) => kop && waarde && waarde.length < 90).slice(0, 4);
  return { hoofd, feiten, rest: delen.slice(1).filter(({ tekst }) => tekst.length) };
}

// Kiest de volgende panelen: liefst met foto, in de volgorde van het artikel.
function volgende(rest) {
  const keus = [...rest.filter(({ beeld }) => beeld), ...rest.filter(({ beeld }) => !beeld)].slice(0, PER_KEER);
  return [rest.filter((deel) => keus.includes(deel)), rest.filter((deel) => !keus.includes(deel))];
}

async function zoekArtikel(zoek) {
  const vraag = (velden) => haalOpen(`${WIKI}/w/api.php?` + new URLSearchParams({ format: "json", formatversion: 2, origin: "*", ...velden }));
  const { query } = await vraag({ action: "query", generator: "search", gsrsearch: zoek, gsrlimit: 5, prop: "pageprops", ppprop: "disambiguation" });
  const beste = (query?.pages ?? []).sort((a, b) => a.index - b.index).find(({ pageprops }) => pageprops?.disambiguation === undefined);
  if (!beste) return null;
  const { parse } = await vraag({ action: "parse", pageid: beste.pageid, prop: "text", disableeditsection: 1, disabletoc: 1 });
  if (!parse) throw new Error("geen artikel in het antwoord");
  return { ...leesArtikel(parse), link: `${WIKI}/?curid=${beste.pageid}` };
}

/* ---------- Stem ---------- */
// Een kalme Britse mannenstem. Welke er is, verschilt per browser en toestel; daarom kun je zelf kiezen.
const VOORKEUR = [/Ryan.*Natural/i, /Thomas.*Natural/i, /Google UK English Male/i, /Daniel/i, /George/i, /en-gb-x-(rjs|gbb|gbd)/i];
const engels = () => (window.speechSynthesis?.getVoices() ?? []).filter(({ lang }) => /^en/i.test(lang));
function kiesStem(stemmen, eigen) {
  const brits = stemmen.filter(({ lang }) => /^en[-_]GB/i.test(lang));
  return stemmen.find(({ voiceURI }) => voiceURI === eigen) ?? VOORKEUR.map((naam) => brits.find((stem) => naam.test(stem.name))).find(Boolean) ?? brits[0] ?? stemmen[0];
}
function toonStemmen() {
  const stemmen = engels(), gekozen = kiesStem(stemmen, lees(STEM));
  vind("j-stem").replaceChildren(...stemmen.map((stem) => maak("option", { value: stem.voiceURI, textContent: `${stem.name} (${stem.lang})`, selected: stem === gekozen })));
  vind("j-stemvak").hidden = !stemmen.length;
}

let beurt = 0, artikel = null, luistert = null, spraak = null; // spraak vasthouden: Chrome ruimt hem anders op vóór "end"
const pauze = (ms) => new Promise((klaar) => setTimeout(klaar, ms));
// Spreekt één zin uit en laat hem als ondertitel zien. Per zin, want Chrome kapt lange teksten af.
async function zeg(tekst, mijn) {
  if (mijn !== beurt) return;
  const hoorbaar = spreektekst(tekst), stem = kiesStem(engels(), lees(STEM));
  vind("j-tekst").textContent = hoorbaar;
  if (!stem) return pauze(900 + hoorbaar.length * 55); // geen stem op dit toestel: leestijd
  await Promise.race([pauze(4000 + hoorbaar.length * 130), new Promise((klaar) => { // soms komt "end" nooit
    spraak = Object.assign(new SpeechSynthesisUtterance(hoorbaar), { voice: stem, lang: stem.lang, rate: 1.02, pitch: .85, onend: klaar, onerror: klaar });
    speechSynthesis.speak(spraak);
  })]);
}

/* ---------- Scherm ---------- */
const STANDEN = { rust: "Klik op de bol en stel je vraag in het Engels", luistert: "Ik luister…", denkt: "Zoeken…", spreekt: "Klik op de bol om te stoppen" };
function zetStand(stand, tekst = STANDEN[stand]) {
  vind("jarvis").dataset.stand = stand;
  vind("j-stand").textContent = tekst;
  vind("j-bol").setAttribute("aria-label", stand === "rust" ? "Stel een vraag met je stem" : "Stop");
  tekenBol();
}

// Een plek is een vaste plaats in de ruimte: 0 = hoofdplaat, 1 = weetjes, 2 t/m 6 = de rest. Zie index.html.
function maakPlaat(plek, ...inhoud) {
  const plaat = maak("li", { className: plek ? "" : "hoofd", tabIndex: 0 }, maak("article", {}, ...inhoud));
  plaat.dataset.plek = plek;
  plaat.style.setProperty("--plek", plek);
  return plaat;
}
function maakPaneel({ naam, tekst, beeld }, plek) {
  const inhoud = [maak("h3", { textContent: naam })];
  if (beeld) inhoud.push(maak("img", { alt: "", referrerPolicy: "no-referrer", onerror: ({ target }) => target.remove(), src: beeld }));
  inhoud.push(maak("p", { textContent: tekst.join(" ") }));
  return maakPlaat(plek, ...inhoud);
}

function belicht(paneel) {
  for (const ander of vind("j-panelen").children) ander.classList.toggle("nu", ander === paneel);
  if (!paneel) return;
  paneel.classList.add("gezien");
  paneel.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// Zet de volgende panelen klaar en geeft de functie terug die ze één voor één voorleest.
function zetKlaar(mijn) {
  const [nu, later] = volgende(artikel.rest);
  const panelen = nu.map((deel, i) => maakPaneel(deel, i + 2));
  artikel.rest = later;
  vind("j-panelen").querySelectorAll('li:not([data-plek="0"], [data-plek="1"])').forEach((oud) => oud.remove()); // hun plek is weer nodig
  vind("j-panelen").append(...panelen);
  return async () => {
    for (const [i, { tekst }] of nu.entries()) {
      if (mijn !== beurt) return;
      belicht(panelen[i]);
      for (const zin of tekst) await zeg(zin, mijn);
    }
    if (mijn !== beurt) return;
    belicht(null);
    vind("j-verder").hidden = !later.length;
    await zeg(later.length ? `Shall I go further into ${volgende(later)[0][0].naam}?` : "That is all I have on this subject.", mijn);
    if (mijn === beurt) zetStand("rust");
  };
}

async function gaVerder() {
  const mijn = stop();
  vind("j-verder").hidden = true;
  zetStand("spreekt");
  await zetKlaar(mijn)();
}

async function beantwoord(vraag) {
  const antwoord = vraag.trim().replace(/[.!?]+$/, "");
  if (artikel?.rest.length && /^(yes|yeah|yep|sure|go on|go ahead|continue|please do|ja|ga door|ga verder)( please)?$/i.test(antwoord)) return gaVerder();
  const zoek = onderwerp(vraag);
  if (!zoek) return;
  const mijn = stop();
  artikel = null;
  vind("j-verder").hidden = true;
  vind("j-panelen").replaceChildren();
  vind("j-bron").hidden = true;
  vind("jarvis").classList.remove("antwoord");
  zetStand("denkt");
  const begin = zeg("Certainly. One moment.", mijn); // vult de wachttijd
  let gevonden;
  try { gevonden = await zoekArtikel(zoek); } catch (fout) {
    console.error(fout);
    await begin;
    await zeg("I am afraid I cannot reach my sources.", mijn);
    if (mijn === beurt) zetStand("rust", "Wikipedia laden lukt niet. Probeer het opnieuw.");
    return;
  }
  await begin;
  if (mijn !== beurt) return;
  if (!gevonden) {
    await zeg(`I am afraid I found nothing on ${zoek}.`, mijn);
    if (mijn === beurt) zetStand("rust", "Niets gevonden. Probeer een naam of een korter onderwerp.");
    return;
  }
  artikel = gevonden;
  const { hoofd, feiten, link } = artikel, groot = maakPaneel(hoofd, 0);
  const weetjes = feiten.length && maakPlaat(1, maak("h3", { textContent: "Key facts" }), maak("dl", {}, ...feiten.flatMap(([kop, waarde]) => [maak("dt", { textContent: kop }), maak("dd", { textContent: waarde })])));
  vind("j-panelen").append(groot, ...weetjes ? [weetjes] : []);
  vind("j-bron").hidden = false;
  vind("j-link").href = link;
  vind("j-link").textContent = hoofd.naam;
  vind("jarvis").classList.add("antwoord");
  zetStand("spreekt");
  const vervolg = zetKlaar(mijn);
  for (const [i, zin] of hoofd.tekst.entries()) {
    if (mijn !== beurt) return;
    belicht(i === 1 && weetjes || groot);
    await zeg(zin, mijn);
  }
  await vervolg();
}

// Breekt praten en luisteren af en geeft het nummer van de nieuwe beurt; alles van een oude beurt houdt vanzelf op.
function stop() {
  window.speechSynthesis?.cancel();
  luistert?.abort();
  luistert = null;
  vind("j-tekst").textContent = "";
  belicht(null);
  return ++beurt;
}
function stopJarvis() {
  if (vind("jarvis").dataset.stand === "rust") return;
  stop();
  vind("j-verder").hidden = !artikel?.rest.length;
  zetStand("rust");
}

/* ---------- Luisteren ---------- */
const FOUTEN = { "not-allowed": "Geef de HUD toestemming voor je microfoon, of typ je vraag.", "no-speech": "Ik hoorde niets. Klik op de bol en probeer het opnieuw.", "audio-capture": "Geen microfoon gevonden. Typ je vraag.", network: "Spraakherkenning lukt nu niet. Typ je vraag." };
function luister() {
  const Herkenning = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Herkenning) { zetStand("rust", "Deze browser verstaat geen spraak. Gebruik Chrome of Edge, of typ je vraag."); return vind("j-vraag").focus(); }
  stop();
  const oor = luistert = Object.assign(new Herkenning(), { lang: "en-US", interimResults: true });
  let gehoord = "", fout = "";
  oor.onresult = ({ results }) => { if (oor === luistert) vind("j-tekst").textContent = gehoord = [...results].map(([keus]) => keus.transcript).join(""); };
  oor.onerror = ({ error }) => { fout = error; };
  oor.onend = () => {
    if (oor !== luistert) return; // zelf gestopt
    luistert = null;
    if (gehoord && !fout) { zetStand("rust"); return beantwoord(gehoord); }
    zetStand("rust", FOUTEN[fout] ?? FOUTEN["no-speech"]);
  };
  zetStand("luistert");
  oor.start();
}

/* ---------- De bol ---------- */
// Punten die van een ring (rust) naar een draaiende bol (luisteren, zoeken, spreken) schuiven.
const PUNTEN = Array.from({ length: 1100 }, (_, i) => {
  const y = 1 - 2 * (i + .5) / 1100, straal = Math.sqrt(1 - y * y), hoek = i * 2.39996, ver = .62 + .42 * Math.random() ** 1.8;
  return { bol: [Math.cos(hoek) * straal, y, Math.sin(hoek) * straal], ring: [Math.cos(hoek) * ver, Math.sin(hoek) * ver, 0], fase: Math.random() * 6.28 };
});
let vorm = 0, frame = 0;
function tekenBol(tijd = performance.now()) {
  cancelAnimationFrame(frame);
  const doek = vind("j-bol").firstElementChild, breed = doek.clientWidth * Math.min(devicePixelRatio, 2);
  if (!breed) return; // tab is dicht; wissel() start hem weer
  if (doek.width !== breed) doek.width = doek.height = breed;
  const pen = doek.getContext("2d"), { stand } = vind("jarvis").dataset, stil = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doel = stand === "rust" && !vind("jarvis").classList.contains("antwoord") ? 0 : 1, t = stil ? 0 : tijd / 1000;
  vorm = stil ? doel : vorm + (doel - vorm) * .07;
  const draai = t * (stand === "denkt" ? 2.2 : .5), klop = stand === "spreekt" ? .05 * Math.sin(t * 9) * Math.sin(t * 3.7) : stand === "luistert" ? .04 * Math.sin(t * 5) : 0;
  const r = breed * .4 * (1 - .12 * vorm + klop), stip = Math.max(breed / 210, 1.3);
  pen.clearRect(0, 0, breed, breed);
  pen.globalCompositeOperation = "lighter";
  for (const { bol, ring, fase } of PUNTEN) {
    const golf = 1 + .035 * Math.sin(t * 2 + fase), [bx, by, bz] = bol, c = Math.cos(draai), s = Math.sin(draai);
    const cr = Math.cos(t * .12), sr = Math.sin(t * .12);
    const x = (ring[0] * cr - ring[1] * sr) * (1 - vorm) + (bx * c + bz * s) * vorm, y = (ring[0] * sr + ring[1] * cr) * (1 - vorm) + by * vorm, z = (bz * c - bx * s) * vorm;
    pen.fillStyle = `rgba(${70 + 60 * z | 0}, 205, 255, ${.75 + .25 * z * vorm})`;
    const maat = stip * (1 + .5 * z);
    pen.fillRect(breed / 2 + x * r * golf, breed / 2 + y * r * golf, maat, maat);
  }
  if (!stil && !document.hidden) frame = requestAnimationFrame(tekenBol);
}

function startJarvis() {
  vind("j-bol").onclick = () => vind("jarvis").dataset.stand === "rust" ? luister() : stopJarvis();
  vind("j-verder").onclick = gaVerder;
  vind("j-form").onsubmit = (gebeurtenis) => {
    gebeurtenis.preventDefault();
    beantwoord(vind("j-vraag").value);
    vind("j-form").reset();
  };
  // De platen draaien iets mee met je muis. Zo zie je de diepte.
  vind("jarvis").onpointermove = ({ clientX, clientY, pointerType }) => {
    if (pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    vind("j-panelen").style.setProperty("--kx", (clientX / innerWidth * 2 - 1).toFixed(3));
    vind("j-panelen").style.setProperty("--ky", (clientY / innerHeight * 2 - 1).toFixed(3));
  };
  vind("j-stem").onchange = ({ target }) => {
    localStorage.setItem(STEM, target.value);
    stopJarvis();
    zeg("Good day. How may I be of service?", stop());
  };
  window.speechSynthesis?.addEventListener("voiceschanged", toonStemmen); // Chrome laadt de stemmen later
  document.addEventListener("visibilitychange", () => tekenBol());
  toonStemmen();
  zetStand("rust");
}
