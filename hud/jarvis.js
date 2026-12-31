// De tab Experimenteel Jarvis: stel hardop een vraag en een stem legt het uit, terwijl er platen met beeld oplichten.
// Het antwoord komt uit jarvis-brein.js, het geluid uit jarvis-stem.js. Gebruikt vind, maak en lees uit index.html.
let beurt = 0, breker = null, luistert = null, gesprek = [], restant = [], volgt = true;
const PLAATVOLGORDE = [0, 2, 3, 4, 5, 6, 1]; // plaatsen in de ruimte, zie index.html: 0 = hoofdplaat, 1 = weetjes

/* ---------- Scherm ---------- */
const STANDEN = { rust: "Tik op de bol en praat Engels", luistert: "Ik luister…", denkt: "Even denken…", spreekt: "Tik op de bol om te stoppen" };
function zetStand(stand, tekst = STANDEN[stand]) {
  vind("jarvis").dataset.stand = stand;
  vind("j-stand").textContent = tekst;
  vind("j-bol").setAttribute("aria-label", stand === "rust" ? "Stel een vraag met je stem" : "Stop");
  tekenBol();
  if (stand === "rust") planWaak(); else stopWaak();
}

function maakPlaat(plek, { naam, tekst = [], beeld, lijst, feiten }) {
  const vlak = maak("article", {}, maak("h3", { textContent: naam }), maak("p", { textContent: tekst.join(" ") }));
  if (lijst?.length) vlak.append(maak("ul", {}, ...lijst.map((regel) => maak("li", { textContent: regel }))));
  if (feiten) vlak.append(maak("dl", {}, ...feiten.flatMap(({ kop, waarde }) => [maak("dt", { textContent: kop }), maak("dd", { textContent: waarde })])));
  const plaat = maak("li", { className: plek ? "" : "hoofd", tabIndex: 0 }, vlak);
  plaat.dataset.plek = plek;
  plaat.style.setProperty("--plek", plek);
  zetBeeld(plaat, beeld);
  vind("j-panelen").append(plaat);
  return plaat;
}
function zetBeeld(plaat, beeld) {
  if (beeld) plaat.firstChild.prepend(maak("img", { alt: "", referrerPolicy: "no-referrer", onerror: ({ target }) => target.remove(), src: beeld }));
}

function belicht(plaat) {
  for (const ander of vind("j-panelen").children) ander.classList.toggle("nu", ander === plaat);
  if (!plaat) return;
  plaat.classList.add("gezien");
  if (volgt) plaat.scrollIntoView({ block: "nearest", inline: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/* ---------- Een beurt ---------- */
// Breekt praten, denken en luisteren af en geeft het nummer van de nieuwe beurt; alles van een oude beurt houdt vanzelf op.
function stop() {
  beurt++;
  stopWaak();
  stopGeluid();
  breker?.abort();
  luistert?.abort();
  luistert = null;
  vind("j-tekst").textContent = "";
  belicht(null);
  return beurt;
}
function stopJarvis() {
  stopWaak();
  if (vind("jarvis").dataset.stand === "rust") return;
  stop();
  vind("j-verder").hidden = !restant.length;
  zetStand("rust");
}

// Leest de rij zinnen voor. De rij mag nog groeien; rij.klaar zegt dat er niets meer bij komt.
async function leesVoor(rij, mijn) {
  for (let i = 0; mijn === beurt; i++) {
    while (!rij[i] && !rij.klaar && mijn === beurt) await pauze(40);
    if (!rij[i] || mijn !== beurt) return;
    const { plaat, zin } = rij[i], maakKlaar = (nr) => rij[nr] && (rij[nr].geluid ??= maakGeluid(rij[nr].zin, rij[nr - 1]?.zin));
    const buffer = await maakKlaar(i);
    if (mijn !== beurt) return;
    if (vind("jarvis").dataset.stand !== "spreekt") zetStand("spreekt");
    if (plaat) belicht(plaat);
    vind("j-tekst").textContent = spreektekst(zin);
    const klaar = spreek(zin, buffer);
    maakKlaar(i + 1); // de volgende alvast maken, dan valt er geen gat
    await klaar;
  }
}

function leegScherm() {
  vind("j-panelen").replaceChildren();
  vind("j-verder").hidden = vind("j-bron").hidden = true;
  vind("jarvis").classList.remove("antwoord");
}
function toonAntwoord(link) {
  vind("jarvis").classList.add("antwoord");
  vind("j-bron").hidden = !link;
  if (link) Object.assign(vind("j-link"), link);
}
const zinnenVan = (plaat, tekst) => tekst.map((zin) => ({ plaat, zin }));

// Elk antwoord vult de rij en zet daarna rij.klaar. Een antwoord dat niet lukt, gooit een fout.
function antwoordUitHud(platen, rij) {
  prive = true;
  toonAntwoord();
  platen.forEach((deel, i) => rij.push(...zinnenVan(maakPlaat(PLAATVOLGORDE[i], deel), deel.tekst)));
}

async function antwoordUitAi(vraag, rij, mijn) {
  breker = new AbortController();
  const klok = setTimeout(() => breker.abort(), 30000), berichten = [...gesprek, { role: "user", content: metNaslag(vraag, await naslag(vraag)) }], platen = [];
  let tekst = "";
  const verwerk = (klaar) => leesPlaten(tekst, klaar).forEach(({ naam, artikel, tekst: nieuw }, i) => {
    if (!platen[i]) {
      if (!i) toonAntwoord();
      const plaat = i < PLAATVOLGORDE.length ? maakPlaat(PLAATVOLGORDE[i], { naam }) : platen.at(-1).plaat;
      platen[i] = { plaat, aantal: 0 };
      if (artikel && i < PLAATVOLGORDE.length) fotoVan(artikel).then((beeld) => zetBeeld(plaat, beeld));
    }
    const deel = platen[i], erbij = nieuw.slice(deel.aantal);
    if (!erbij.length) return;
    deel.aantal = nieuw.length;
    deel.plaat.querySelector("p").append(`${erbij.join(" ")} `);
    rij.push(...zinnenVan(deel.plaat, erbij));
  });
  try {
    for await (const stuk of praatMetAi(berichten, breker.signal)) {
      if (mijn !== beurt) return;
      clearTimeout(klok); // de tijd geldt tot het eerste woord
      tekst += stuk;
      verwerk(false);
    }
    verwerk(true);
  } catch (fout) {
    if (!rij.length) throw fout; // nog niets gezegd: dan neemt Wikipedia het over
    console.error(fout);
  } finally { clearTimeout(klok); }
  if (!rij.length) throw new Error("AI gaf een leeg antwoord");
  gesprek = [...gesprek, { role: "user", content: vraag }, { role: "assistant", content: tekst }].slice(-8);
}

function zetRestantKlaar(rij) {
  const [nu, later] = volgende(restant);
  vind("j-panelen").querySelectorAll(':scope > li:not([data-plek="0"], [data-plek="1"])').forEach((oud) => oud.remove()); // hun plek is weer nodig
  const platen = nu.map((deel, i) => maakPlaat(i + 2, deel));
  nu.forEach((deel, i) => rij.push(...zinnenVan(platen[i], deel.tekst)));
  restant = later;
  rij.push({ plaat: null, zin: later.length ? `Shall I go further into ${volgende(later)[0][0].naam}?` : "That is all I have on this subject." });
}
async function antwoordUitWiki(vraag, rij, mijn) {
  const artikel = await zoekArtikel(vraag);
  if (mijn !== beurt) return;
  if (!artikel) return void rij.push({ plaat: null, zin: `I am afraid I found nothing on ${onderwerp(vraag)}.` });
  const direct = kiesAntwoord(vraag, artikel), { hoofd, feiten, rest, link } = artikel;
  toonAntwoord({ href: link, textContent: hoofd.naam });
  const groot = maakPlaat(0, direct ?? hoofd), weetjes = feiten.length ? maakPlaat(1, { naam: "Key facts", feiten: feiten.slice(0, 4) }) : groot;
  if (direct) {
    rij.push(...zinnenVan(groot, direct.tekst), { plaat: null, zin: `Shall I tell you more about ${hoofd.naam}?` });
    restant = [{ ...hoofd, naam: "Overview" }, ...rest];
    return;
  }
  rij.push(...hoofd.tekst.map((zin, i) => ({ plaat: i === 1 ? weetjes : groot, zin })));
  restant = rest;
  zetRestantKlaar(rij);
}

// Voert één beurt uit: eerst een antwoord maken, en tegelijk voorlezen wat er al is.
async function beurtVan(maakAntwoord, viaStem) {
  const mijn = stop(), rij = [];
  volgt = true;
  kiesMotor();
  zetStand("denkt");
  const voorlezen = leesVoor(rij, mijn);
  let melding;
  try { melding = await maakAntwoord(rij, mijn); } catch (fout) {
    console.error(fout);
    melding = "Wikipedia laden lukt niet. Controleer je internet.";
    rij.push({ plaat: null, zin: "I am afraid I cannot reach my sources." });
  }
  rij.klaar = true;
  await voorlezen;
  if (mijn !== beurt) return;
  belicht(null);
  vind("j-verder").hidden = !restant.length;
  zetStand("rust", melding);
  if (viaStem && rij.at(-1)?.zin.endsWith("?")) luister(true); // Jarvis stelde een vraag, dus hij luistert
}
const gaVerder = (viaStem) => beurtVan((rij) => { vind("j-verder").hidden = true; zetRestantKlaar(rij); }, viaStem);

function beantwoord(vraag, viaStem = false) {
  const kort = zonderAanhef(vraag).replace(/[.!?]+$/, "");
  if (!kort) return;
  if (restant.length && /^(yes|yeah|yep|sure|go on|go ahead|continue|please do|tell me more|ja|ga door|ga verder)( please)?$/i.test(kort)) return gaVerder(viaStem);
  const einde = /^(no|nope|no thanks|no thank you|thanks|thank you|that('s| is| will be) all|stop|goodbye|bye|nee)( jarvis)?$/i.test(kort);
  return beurtVan(async (rij, mijn) => {
    if (einde) return void rij.push({ plaat: null, zin: /thank/i.test(kort) ? "My pleasure." : "Very well." });
    restant = [];
    leegScherm();
    const platen = vraagHud(vraag, { nu: new Date(), weer: weerNu, agenda: agendaNu, taken: leesTaken(), gezondheid: metingen, koppen, wedstrijden });
    if (platen) return antwoordUitHud(platen, rij);
    let melding;
    if (leesAi()) try { return await antwoordUitAi(vraag, rij, mijn); } catch (fout) {
      if (mijn !== beurt) return;
      console.error(fout);
      melding = fout.uitleg ?? "De AI antwoordt nu niet. Dit komt van Wikipedia.";
      leegScherm();
    }
    await antwoordUitWiki(vraag, rij, mijn);
    return melding;
  }, viaStem);
}

/* ---------- Luisteren ---------- */
const FOUTEN = { "not-allowed": "Geef de HUD toestemming voor je microfoon, of typ je vraag.", "no-speech": "Ik hoorde niets. Tik op de bol en probeer het opnieuw.", "audio-capture": "Geen microfoon gevonden. Typ je vraag.", network: "Spraakherkenning lukt nu niet. Typ je vraag." };
function luister(vanzelf = false) {
  const Herkenning = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Herkenning) { if (!vanzelf) { zetStand("rust", "Deze browser verstaat geen spraak. Gebruik Chrome of Edge, of typ je vraag."); vind("j-vraag").focus(); } return; }
  stop();
  const oor = luistert = Object.assign(new Herkenning(), { lang: "en-US", interimResults: true });
  if (lokaal) oor.processLocally = true;
  let gehoord = "", fout = "";
  oor.onresult = ({ results }) => { if (oor === luistert) vind("j-tekst").textContent = gehoord = [...results].map(([keus]) => keus.transcript).join(""); };
  oor.onerror = ({ error }) => { fout = error; };
  oor.onend = () => {
    if (oor !== luistert) return; // zelf gestopt
    luistert = null;
    if (gehoord && !fout) { zetStand("rust"); return beantwoord(gehoord, true); }
    vind("j-verder").hidden = !restant.length;
    zetStand("rust", vanzelf ? undefined : FOUTEN[fout] ?? FOUTEN["no-speech"]);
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
let vorm = 0, frame = 0, hard = 0;
function tekenBol(tijd = performance.now()) {
  cancelAnimationFrame(frame);
  const doek = vind("j-bol").firstElementChild, breed = doek.clientWidth * Math.min(devicePixelRatio, 2);
  if (!breed) return; // tab is dicht; wissel() start hem weer
  if (doek.width !== breed) doek.width = doek.height = breed;
  const pen = doek.getContext("2d"), { stand } = vind("jarvis").dataset, stil = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doel = stand === "rust" && !vind("jarvis").classList.contains("antwoord") ? 0 : 1, t = stil ? 0 : tijd / 1000;
  vorm = stil ? doel : vorm + (doel - vorm) * .07;
  const draai = t * (stand === "denkt" ? 2.2 : .5), klop = stand === "spreekt" ? .16 * (hard += (volume() - hard) * .35) : stand === "luistert" ? .04 * Math.sin(t * 5) : 0;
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

/* ---------- Instellingen ---------- */
function toonAi() {
  const ai = leesAi();
  vind("j-ai").textContent = ai ? "AI aan" : "zonder AI";
  vind("j-aistand").textContent = !ai ? "Nog geen AI gekoppeld. Jarvis zoekt nu op Wikipedia." : ai.soort === "claude" ? "Claude is gekoppeld." : "OpenRouter is gekoppeld, met gratis modellen.";
  vind("j-ontkoppel").hidden = !ai;
  vind("j-openrouter").hidden = Boolean(ai);
  if (ai?.model) vind("j-claudemodel").value = ai.model;
}

async function startJarvis() {
  startWaak();
  const venster = vind("j-instellingen");
  vind("j-bol").onclick = () => { wekGeluid(); if (vind("jarvis").dataset.stand === "rust") luister(); else stopJarvis(); };
  vind("j-verder").onclick = () => { wekGeluid(); gaVerder(); };
  vind("j-form").onsubmit = (gebeurtenis) => {
    gebeurtenis.preventDefault();
    wekGeluid();
    beantwoord(vind("j-vraag").value);
    vind("j-form").reset();
    vind("j-vraag").blur(); // anders blijft het toetsenbord voor de platen staan
  };
  for (const knop of vind("j-voorbeelden").children) knop.onclick = () => { wekGeluid(); beantwoord(knop.textContent); };
  // De platen draaien iets mee met je muis. Zo zie je de diepte.
  vind("jarvis").onpointermove = ({ clientX, clientY, pointerType }) => {
    if (pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    vind("j-panelen").style.setProperty("--kx", (clientX / innerWidth * 2 - 1).toFixed(3));
    vind("j-panelen").style.setProperty("--ky", (clientY / innerHeight * 2 - 1).toFixed(3));
  };
  vind("j-panelen").ontouchmove = () => { volgt = false; }; // zelf vegen: dan springt het beeld niet meer weg

  vind("j-open").onclick = () => venster.showModal();
  vind("j-dicht").onclick = () => venster.close();
  vind("j-haalstem").onclick = () => laadPhonon();
  vind("j-stem").onchange = async ({ target }) => {
    localStorage.setItem(STEM, target.value);
    wekGeluid();
    if (target.value.startsWith("phonon:")) { traag = 0; await laadPhonon(); }
    beurtVan((rij) => void rij.push({ plaat: null, zin: "Good day. All systems are operational. How may I be of service?" }));
  };
  vind("j-elevenform").onsubmit = (gebeurtenis) => { gebeurtenis.preventDefault(); localStorage.setItem(ELEVEN, vind("j-elevensleutel").value.trim()); vind("j-elevenform").reset(); laadEleven(); };
  vind("j-openrouter").onclick = koppelOpenrouter;
  vind("j-claudeform").onsubmit = (gebeurtenis) => {
    gebeurtenis.preventDefault();
    const sleutel = vind("j-claudesleutel").value.trim() || (leesAi()?.soort === "claude" ? leesAi().sleutel : "");
    if (!sleutel) return vind("j-claudesleutel").focus();
    localStorage.setItem(AI, JSON.stringify({ soort: "claude", sleutel, model: vind("j-claudemodel").value }));
    vind("j-claudesleutel").value = "";
    toonAi();
  };
  vind("j-ontkoppel").onclick = () => { localStorage.removeItem(AI); gesprek = []; toonAi(); };
  window.speechSynthesis?.addEventListener("voiceschanged", toonStemmen); // Chrome laadt de stemmen later
  document.addEventListener("visibilitychange", () => tekenBol());
  zetStand("rust");
  toonAi();
  laadEleven();
  const melding = await rondAiAf();
  if (melding) { toonAi(); wissel(); zetStand("rust", melding); }
}
