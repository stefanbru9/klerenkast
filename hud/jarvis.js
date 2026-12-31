// De tab Experimenteel Jarvis: stel hardop een vraag en een stem legt het uit, terwijl er platen met beeld oplichten.
// Het antwoord komt uit jarvis-brein.js, het geluid uit jarvis-stem.js. Gebruikt vind, maak en lees uit index.html.
let beurt = 0, breker = null, luistert = null, gesprek = [], laatst = null, aanbod = null, thema = "", volgt = true; // laatst = het artikel waar we het over hebben, aanbod = wat Jarvis net voorstelde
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
  vind("j-verder").hidden = !aanbod;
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
    vind("j-tekst").textContent = zonderHaakjes(zin);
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
  aanbod = platen.vervolg ?? null;
  rij.push({ plaat: null, zin: aanbod?.zin ?? "What else can I do for you?" });
}

async function antwoordUitAi(vraag, rij, mijn, andere) {
  const ja = JA.test(vraag.replace(/[.!?]+$/, "")), verder = isVervolg(vraag) || ja, wat = ja && overWat(vraag, gesprek.at(-1)?.content ?? "", thema), over = wat ? wat.zoek : verder ? `${thema} ${/^(and|what about|how about)\b/i.test(vraag) ? onderwerp(vraag.replace(/^(and|(what|how) about)\s+/i, "")) : ""}`.trim() : onderwerp(vraag);
  breker = new AbortController();
  const klok = setTimeout(() => breker.abort(), 30000), berichten = [...gesprek, { role: "user", content: metNaslag(vraag, over && await naslag(over, wat?.vraag || vraag), andere) }], platen = [];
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
  gesprek = [...gesprek, { role: "user", content: vraag }, { role: "assistant", content: tekst }].slice(-12);
  thema = leesPlaten(tekst, true).find(({ artikel }) => artikel)?.artikel || (verder ? thema : onderwerp(vraag)); // zo weet hij bij "how old is he" over wie het nu gaat
}

// Legt een plaat op een plek en haalt weg wat daar lag.
function vervangPlaat(plek, deel) {
  const oud = vind("j-panelen").querySelector(`:scope > [data-plek="${plek}"]`), plaat = maakPlaat(plek, deel);
  oud?.replaceWith(plaat); // op dezelfde plaats in de rij slides
  return plaat;
}
// Sluit af met een logische vervolgvraag.
function bied(rij, label, uit) {
  aanbod = kiesAanbod(laatst, label, uit);
  rij.push({ plaat: aanbod?.deel?.plaat ?? null, zin: aanbod?.zin ?? "What else would you like to know?" });
}
function vertelDeel(deel, rij) {
  deel.gehad = true;
  const tekst = vatSamen(deel.vol, laatst.alles);
  if (!deel.plaat?.isConnected) deel.plaat = vervangPlaat(deel === laatst.hoofd ? 0 : 6, deel);
  deel.plaat.querySelector("p").textContent = tekst.join(" ");
  rij.push(...zinnenVan(deel.plaat, tekst));
  bied(rij);
}
function vertelDirect(direct, rij) {
  rij.push(...zinnenVan(vervangPlaat(0, direct), direct.tekst));
  bied(rij, direct.label || "feit", direct.deel);
}
async function antwoordUitWiki(vraag, rij, mijn, andere) {
  let zoek = vraag;
  if (laatst) {
    const deel = zoekDeel(vraag, laatst), { naam } = laatst.hoofd;
    if (deel) return vertelDeel(deel, rij);
    if (isVervolg(vraag)) {
      zoek = metNaam(vraag, naam);
      const direct = kiesAntwoord(zoek, laatst), ander = /^(?:and|(?:and )?(?:what|how) about)\s+(.+)/i.exec(zonderAanhef(vraag))?.[1];
      if (direct) return vertelDirect(direct, rij);
      if (ander) zoek = `${onderwerp(ander)} ${naam}`;
      else if (stammen(vraag).length < 3) {
        rij.push({ plaat: null, zin: `I could not find that in what I have on ${metLidwoord(laatst.hoofd)}.` });
        return bied(rij);
      }
    }
  }
  const artikel = await zoekArtikel(zoek, andere);
  if (mijn !== beurt) return;
  // Niets nieuws gevonden? Misschien staat het in het artikel waar we het al over hadden.
  if (laatst && (!artikel || artikel.link === laatst.link) && !stammen(laatst.hoofd.naam).every((stam) => stammen(vraag).includes(stam))) {
    const direct = kiesAntwoord(vraag, laatst);
    if (direct) return vertelDirect(direct, rij);
    if (artikel) { rij.push({ plaat: null, zin: `I could not find that in what I have on ${metLidwoord(laatst.hoofd)}.` }); return bied(rij); }
  }
  if (!artikel) return void rij.push({ plaat: null, zin: `I am afraid I found nothing on ${onderwerp(vraag)}. Could you say that another way?` });
  leegScherm();
  laatst = artikel;
  const direct = kiesAntwoord(zoek, artikel), { hoofd, feiten, rest, link } = artikel;
  toonAntwoord({ href: link, textContent: hoofd.naam });
  if (!direct) hoofd.plaat = maakPlaat(0, hoofd);
  if (feiten.length) maakPlaat(1, { naam: "Key facts", feiten: feiten.slice(0, 4) });
  // De hoofdstukken hangen erbij om zelf te bekijken. Jarvis leest ze pas voor als je erom vraagt.
  volgende(rest)[0].forEach((deel, i) => { deel.plaat = maakPlaat(i + 2, deel); });
  if (direct) vertelDirect(direct, rij); else vertelDeel(hoofd, rij);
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
  vorige = rij;
  await voorlezen;
  if (mijn !== beurt) return;
  belicht(null);
  vind("j-verder").hidden = !aanbod;
  zetStand("rust", melding);
  if (viaStem && rij.at(-1)?.zin.endsWith("?")) luister(true); // Jarvis stelde een vraag, dus hij luistert
}
const gaVerder = (viaStem) => {
  const { vraag, deel, direct } = aanbod;
  aanbod = null;
  return vraag ? beantwoord(vraag, viaStem) : beurtVan((rij) => (deel ? vertelDeel(deel, rij) : vertelDirect(direct, rij)), viaStem);
};

const JA = /^(yes|yeah|yep|yup|sure|ok|okay|go on|go ahead|continue|please( do)?|tell me( more)?|of course|absolutely|ja|ga door|ga verder)([, ]+(please|jarvis|do|sure|go on|go ahead|tell me( more)?|of course|i would|i do))*$/i;
const NEE = /^(no|nope|nah|nee|not now|no,? not really)([, ]+jarvis)?$/i, HERHAAL = /^((can|could) you )?(please )?(repeat( that| it)?|say (that|it) again|what did you say|pardon|come again)( please)?$/i, EINDE = /^((no|ok|okay|great|cool|nice)[, ]+)?((thanks|thank you)( very much| so much)?|that('s| is| will be) (all|it)|stop|goodbye|good night|bye)([, ]+jarvis)?$/i;
let vorige = []; // de zinnen van het vorige antwoord, voor "repeat that"
// andere = wat de microfoon ook gehoord kan hebben.
function beantwoord(vraag, viaStem = false, andere = []) {
  const kort = zonderAanhef(vraag).replace(/[.!?]+$/, "");
  if (!kort) return;
  if (viaStem) vind("j-vraag").value = vraag; // dan kun je een verkeerd woord verbeteren
  if (JA.test(kort) && aanbod) return gaVerder(viaStem);
  return beurtVan(async (rij, mijn) => {
    if (HERHAAL.test(kort) && vorige.length) return void rij.push(...vorige.map(({ zin }) => ({ plaat: null, zin })));
    const nog = !aanbod && /^(tell me more|go on|continue|ga (door|verder))$/i.test(kort) && laatst?.rest.find(({ gehad }) => !gehad);
    if (nog) return vertelDeel(nog, rij);
    if (EINDE.test(kort)) { aanbod = null; return void rij.push({ plaat: null, zin: /thank/i.test(kort) ? "My pleasure." : "Very well." }); }
    if (NEE.test(kort) || (JA.test(kort) && !gesprek.length)) { aanbod = null; return void rij.push({ plaat: null, zin: `${NEE.test(kort) ? "Very well" : "Gladly"}. What would you like to know?` }); }
    aanbod = null;
    const platen = vraagHud(vraag, { nu: new Date(), weer: weerNu, agenda: agendaNu, taken: leesTaken(), gezondheid: metingen, koppen, wedstrijden });
    if (platen) { leegScherm(); return antwoordUitHud(platen, rij); }
    let melding;
    if (leesAi()) try { leegScherm(); await antwoordUitAi(vraag, rij, mijn, andere); laatst = null; return; } catch (fout) {
      if (mijn !== beurt) return;
      console.error(fout);
      melding = fout.uitleg ?? "De AI antwoordt nu niet. Dit komt van Wikipedia.";
      leegScherm();
    }
    await antwoordUitWiki(vraag, rij, mijn, andere);
    return melding;
  }, viaStem);
}

/* ---------- Luisteren ---------- */
const FOUTEN = { "not-allowed": "Geef de HUD toestemming voor je microfoon, of typ je vraag.", "no-speech": "Ik hoorde niets. Tik op de bol en probeer het opnieuw.", "audio-capture": "Geen microfoon gevonden. Typ je vraag.", network: "Spraakherkenning lukt nu niet. Typ je vraag." };
function luister(vanzelf = false) {
  const Herkenning = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Herkenning) { if (!vanzelf) { zetStand("rust", "Deze browser verstaat geen spraak. Gebruik Chrome of Edge, of typ je vraag."); vind("j-vraag").focus(); } return; }
  const vraag = vind("j-tekst").textContent;
  stop();
  if (vanzelf) vind("j-tekst").textContent = vraag; // laat staan wat Jarvis net vroeg
  // Doorlopend luisteren: zo mag je even nadenken midden in een zin. Hij stopt als het echt stil is.
  const oor = luistert = Object.assign(new Herkenning(), { lang: "en-US", interimResults: true, continuous: true, maxAlternatives: 4 });
  let gehoord = [], fout = "", klok = 0;
  const wacht = (ms) => { clearTimeout(klok); klok = setTimeout(() => { if (oor === luistert) oor.stop(); }, ms); };
  oor.onaudiostart = () => { if (oor === luistert) vind("j-stand").textContent = STANDEN.luistert; };
  oor.onresult = ({ results }) => {
    if (oor !== luistert) return;
    gehoord = varianten(results);
    vind("j-tekst").textContent = gehoord[0] ?? "";
    if (gehoord.length) wacht(results[results.length - 1].isFinal ? 1300 : 2200);
  };
  oor.onerror = ({ error }) => { fout = error; };
  oor.onend = () => {
    clearTimeout(klok);
    if (oor !== luistert) return; // zelf gestopt
    luistert = null;
    if (gehoord.length) { const [vraag, ...andere] = gehoord; return beantwoord(vraag, true, andere); }
    vind("j-verder").hidden = !aanbod;
    zetStand("rust", vanzelf ? undefined : FOUTEN[fout] ?? FOUTEN["no-speech"]);
  };
  zetStand("luistert", "Microfoon start, wacht even…"); // wie nu al praat, mist zijn eerste woorden
  wacht(9000);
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
  pcStand().then((stand) => { vind("j-pcvak").hidden = stand === "unavailable" || ai?.soort === "pc"; });
  vind("j-aistand").textContent = !ai ? "Nog geen AI gekoppeld. Jarvis zoekt nu op Wikipedia." : ai.soort === "pc" ? "De AI op deze pc is gekoppeld." : ai.soort === "claude" ? "Claude is gekoppeld." : "OpenRouter is gekoppeld, met gratis modellen.";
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
  vind("j-vraag").onfocus = ({ target }) => target.select();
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
  vind("j-pc").onclick = async () => {
    vind("j-aistand").textContent = "AI op je pc klaarzetten…";
    try {
      (await LanguageModel.create({ ...TALEN, monitor: (model) => model.addEventListener("downloadprogress", ({ loaded }) => { vind("j-aistand").textContent = `AI ophalen: ${Math.round(loaded * 100)}%, eenmalig. Laat Chrome open.`; }) })).destroy();
      localStorage.setItem(AI, JSON.stringify({ soort: "pc" }));
      toonAi();
    } catch (fout) { console.error(fout); vind("j-aistand").textContent = "Klaarzetten lukt niet. Chrome wil 22 GB vrije ruimte en een sterke pc."; }
  };
  vind("j-claudeform").onsubmit = (gebeurtenis) => {
    gebeurtenis.preventDefault();
    const sleutel = vind("j-claudesleutel").value.trim() || (leesAi()?.soort === "claude" ? leesAi().sleutel : "");
    if (!sleutel) return vind("j-claudesleutel").focus();
    localStorage.setItem(AI, JSON.stringify({ soort: "claude", sleutel, model: vind("j-claudemodel").value }));
    vind("j-claudesleutel").value = "";
    toonAi();
  };
  vind("j-ontkoppel").onclick = () => { localStorage.removeItem(AI); gesprek = []; thema = ""; toonAi(); };
  window.speechSynthesis?.addEventListener("voiceschanged", toonStemmen); // Chrome laadt de stemmen later
  document.addEventListener("visibilitychange", () => tekenBol());
  zetStand("rust");
  toonAi();
  laadEleven();
  const melding = await rondAiAf();
  if (melding) { toonAi(); wissel(); zetStand("rust", melding); }
}
