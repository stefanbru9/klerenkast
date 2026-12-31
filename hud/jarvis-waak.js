// "Hey Jarvis": luistert mee zolang de tab Jarvis open staat, tot je zijn naam zegt. Uit tot je hem zelf aanzet.
// Gebruikt vind en lees uit index.html en beantwoord, luister, zetStand uit jarvis.js.
const WAAK = "hud-jarvis-waak";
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
// Geeft wat er na "Hey Jarvis" komt, of null als zijn naam niet viel. "Good morning Jarvis" is zelf al de vraag.
function naWekwoord(tekst) {
  const [, groet, rest] = /.*\b(hey|hay|hi|hello|ok|okay|good (?:morning|afternoon|evening)),? (?:jarvis|jervis|javis|jarvas|travis)\b[,.!?\s]*(.*)$/i.exec(tekst) ?? [];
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
  const oor = waker = Object.assign(new Herkenning(), { lang: "en-US", interimResults: true, continuous: true }), begin = Date.now();
  if (lokaal) oor.processLocally = true;
  let vraag = null, klaar = 0, fout = "";
  const rondAf = () => {
    clearTimeout(klaar);
    if (oor !== waker) return;
    stopWaak();
    if (vraag) beantwoord(vraag, true); else luister(true); // alleen zijn naam gehoord: nog één keer luisteren
  };
  oor.onresult = ({ results }) => {
    if (oor !== waker) return;
    const gehoord = naWekwoord(voegSpraak([...results].slice(-8).map(([keus]) => keus.transcript)));
    if (gehoord === null) return;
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
  try {
    const stand = await Herkenning?.available?.(soort);
    lokaal = stand === "available";
    if (stand === "downloadable" && magLaden) { vind("j-stand").textContent = "Engels taalpakket laden, eenmalig…"; lokaal = await Herkenning.install(soort); }
  } catch (fout) { console.error(fout); lokaal = false; }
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
  // Zonder klik mag een pagina geen geluid maken. De eerste klik, waar dan ook, is genoeg.
  document.addEventListener("click", () => { wekGeluid(); toonWaak(); if (vind("jarvis").dataset.stand === "rust" && waakAan()) vind("j-stand").textContent = STANDEN.rust; }, { once: true, capture: true });
  document.addEventListener("visibilitychange", planWaak);
  if (waakAan()) await zoekLokaal(false);
  if (lees(WAAK) === "lokaal" && !lokaal) return zetWaak(false, "Meeluisteren op je eigen toestel kan nu niet. Zet Hey Jarvis opnieuw aan.");
  planWaak();
}
