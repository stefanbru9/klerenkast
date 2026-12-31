// "Hey Jarvis": luistert mee zolang de tab Jarvis open staat, tot je zijn naam zegt. Uit tot je hem zelf aanzet.
// Gebruikt vind en lees uit index.html en beantwoord, luister, zetStand uit jarvis.js.
const WAAK = "hud-jarvis-waak", NAUWKEURIG = "hud-jarvis-nauwkeurig", PROEF = "hud-jarvis-proef";
let waker = null, wekker = 0, wachttijd = 400, lokaal = false;
const waakAan = () => ["aan", "lokaal"].includes(lees(WAAK)); // "lokaal": het geluid mag het toestel niet uit

// Android stuurt bij elke tussenstand een nieuw resultaat dat het vorige herhaalt ("who", "who is"). Dan telt alleen het langste.
function voegSpraak(delen) {
  return delen.reduce((uit, deel) => {
    const vorig = uit.at(-1), dit = deel.trim();
    if (vorig && dit.toLowerCase().startsWith(vorig.toLowerCase())) uit.pop();
    return dit ? [...uit, dit] : uit;
  }, []).join(" ");
}
// Alles wat de microfoon gehoord kan hebben, het waarschijnlijkste eerst.
function varianten(results) {
  const delen = [...results].slice(-8), kies = (wissel, nr) => voegSpraak(delen.map((deel, i) => (i === wissel ? deel[nr] : deel[0]).transcript));
  return [...new Set([kies(-1, 0), ...delen.flatMap((deel, i) => Array.from({ length: Math.max(deel.length - 1, 0) }, (_, nr) => kies(i, nr + 1))).reverse()])].filter(Boolean).slice(0, 4);
}
// Geeft wat er na "Hey Jarvis" komt, of null als zijn naam niet viel. "Good morning Jarvis" is zelf al de vraag.
function naWekwoord(tekst) {
  const [, groet, rest] = /.*\b(hey|hay|hi|hello|ok|okay|good (?:morning|afternoon|evening)),? (?:[jg]ar ?v[iaeu]s|charvis|jervis|javis|travis|jarvish)\b[,.!?\s]*(.*)$/i.exec(tekst) ?? [];
  return groet === undefined ? null : rest || (/^good/i.test(groet) ? groet : "");
}

function stopWaak() {
  clearTimeout(wekker);
  const oud = waker;
  waker = null;
  oud?.abort();
}
// Even wachten: de vorige herkenning moet eerst klaar zijn, anders weigert Chrome de nieuwe.
function planWaak() {
  stopWaak();
  if (waakAan()) wekker = setTimeout(waak, wachttijd);
}
function waak() {
  const Herkenning = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Herkenning || (lees(WAAK) === "lokaal" && !lokaal) || document.hidden || vind("jarvis").hidden || vind("jarvis").dataset.stand !== "rust") return;
  const oor = waker = Object.assign(new Herkenning(), { lang: "en-US", interimResults: true, continuous: true, maxAlternatives: 4 }), begin = Date.now();
  if (lokaal) { oor.processLocally = true; try { oor.phrases = [new SpeechRecognitionPhrase("hey Jarvis", 8)]; } catch { /* oudere browser: zonder hulp */ } }
  let vraag = null, andere = [], klaar = 0, fout = "";
  const rondAf = () => {
    clearTimeout(klaar);
    if (oor !== waker) return;
    stopWaak();
    if (vraag) beantwoord(vraag, true, andere); else luister(true); // alleen zijn naam gehoord: nog één keer luisteren
  };
  oor.onresult = ({ results }) => {
    if (oor !== waker) return;
    const mogelijk = varianten(results).map(naWekwoord).filter((een) => een !== null);
    if (!mogelijk.length) return;
    const [gehoord] = mogelijk;
    andere = [...new Set(mogelijk.slice(1))].filter((een) => een && een !== gehoord);
    if (vraag === null) { wachttijd = 400; vind("jarvis").dataset.stand = "luistert"; vind("j-stand").textContent = STANDEN.luistert; }
    vraag = gehoord;
    vind("j-tekst").textContent = vraag;
    clearTimeout(klaar);
    klaar = setTimeout(rondAf, vraag ? 1300 : 6000); // je bent uitgepraat als het even stil is
  };
  oor.onerror = ({ error }) => { fout = error; };
  oor.onend = () => {
    if (oor !== waker) return clearTimeout(klaar); // zelf gestopt
    if (vraag !== null) return rondAf();
    waker = null;
    if (["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(fout)) {
      if (lokaal && fout !== "not-allowed" && fout !== "audio-capture") lokaal = false; // taalpakket weg: dan via de browserdienst, maar pas na een nieuwe klik
      return zetWaak(false, FOUTEN[fout] ?? "Meeluisteren lukt niet. Zet Hey Jarvis opnieuw aan.");
    }
    // Stopt hij steeds meteen, dan steeds langer wachten.
    wachttijd = Date.now() - begin < 2000 ? Math.min(wachttijd * 2, 30000) : 400;
    planWaak();
  };
  oor.start();
}

// Chrome en Edge op een pc kunnen op het toestel zelf luisteren. Dan gaat er geen geluid naar buiten.
async function zoekLokaal(magLaden) {
  const Herkenning = window.SpeechRecognition ?? window.webkitSpeechRecognition, soort = { langs: ["en-US"], processLocally: true };
  lokaal = false;
  // In sommige browsers laat available() de hele pagina crashen. Staat de proef nog open, dan ging het vorige keer mis: niet nog eens.
  if (!Herkenning?.available || lees(PROEF)) return;
  try {
    localStorage.setItem(PROEF, "bezig");
    const stand = await Herkenning.available(soort);
    localStorage.removeItem(PROEF);
    lokaal = stand === "available" && lees(NAUWKEURIG) !== "ja";
    vind("j-nauwkeurig").parentElement.hidden = !stand || stand === "unavailable";
    if (stand === "downloadable" && magLaden && lees(NAUWKEURIG) !== "ja") { vind("j-stand").textContent = "Engels taalpakket laden, eenmalig…"; lokaal = await Herkenning.install(soort); }
  } catch (fout) { console.error(fout); lokaal = false; localStorage.removeItem(PROEF); }
}
function toonWaak() {
  vind("j-waak").setAttribute("aria-pressed", waakAan());
  vind("j-waak").textContent = `Hey Jarvis ${waakAan() ? "aan" : "uit"}`;
  STANDEN.rust = !waakAan() ? "Tik op de bol en praat Engels" : navigator.userActivation?.hasBeenActive === false ? "Tik één keer op het scherm, anders mag Jarvis niet praten" : 'Zeg "Hey Jarvis" en stel je vraag in het Engels';
}
function zetWaak(aan, melding) {
  localStorage.setItem(WAAK, !aan ? "uit" : lokaal ? "lokaal" : "aan");
  toonWaak();
  zetStand("rust", melding);
}
async function klikWaak() {
  if (waakAan()) { stopJarvis(); return zetWaak(false); }
  if (!(window.SpeechRecognition ?? window.webkitSpeechRecognition)) return zetStand("rust", "Deze browser verstaat geen spraak. Gebruik Chrome of Edge.");
  stopJarvis();
  await zoekLokaal(true);
  zetWaak(true, lokaal ? undefined : 'Zeg "Hey Jarvis". Je browser stuurt nu geluid naar zijn spraakdienst zolang deze tab open is.');
}
async function startWaak() {
  toonWaak();
  vind("j-waak").onclick = klikWaak;
  vind("j-nauwkeurig").checked = lees(NAUWKEURIG) === "ja";
  vind("j-nauwkeurig").onchange = async ({ target }) => { localStorage.setItem(NAUWKEURIG, target.checked ? "ja" : "nee"); await zoekLokaal(true); if (waakAan()) zetWaak(true); };
  // Zonder klik mag een pagina geen geluid maken. De eerste klik, waar dan ook, is genoeg.
  document.addEventListener("click", () => { wekGeluid(); toonWaak(); if (vind("jarvis").dataset.stand === "rust" && waakAan()) vind("j-stand").textContent = STANDEN.rust; }, { once: true, capture: true });
  document.addEventListener("visibilitychange", planWaak);
  vind("j-nauwkeurig").parentElement.hidden = lees(NAUWKEURIG) !== "ja";
  if (lees(WAAK) === "lokaal") await zoekLokaal(false);
  if (lees(WAAK) === "lokaal" && !lokaal) return zetWaak(false, "Meeluisteren op je eigen toestel kan nu niet. Zet Hey Jarvis opnieuw aan.");
  planWaak();
}
