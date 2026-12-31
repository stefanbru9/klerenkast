// De stem van Jarvis. Drie soorten: Phonon (natuurlijk, gratis, draait in je browser), ElevenLabs (eigen sleutel) en de gewone browserstem als terugval.
// Gebruikt vind, maak en lees uit index.html en leesJson uit vrijetijd.js.
const STEM = "hud-jarvis-stem", ELEVEN = "hud-jarvis-eleven", ELEVEN_API = "https://api.elevenlabs.io/";
// Britse mannenstemmen uit de catalogus gradium/phonon-voices op Hugging Face. Geen ervan is de stem van een acteur.
const PHONON = { Spencer: ["JOW0vchyswkQUMDS", "rustig en geduldig"], Hugh: ["YyKcxPG7iIgS3jsK", "zacht en warm"], Edwin: ["zUCxzrOrugTSis03", "zakelijk en helder"], Toby: ["dME3IWyZBvmh1n1q", "opgewekt"], Teddy: ["Zn7g6NxLqXlJb7Qi", "jong en vlot"], Alfie: ["X6NceqF285Gr04gb", "jong en pittig"] };
const VOORKEUR = [/Ryan.*Natural/i, /Thomas.*Natural/i, /Google UK English Male/i, /Daniel/i, /George/i, /en-gb-x-(rjs|gbb|gbd)/i];

let phonon = null, phononLaadt = null, elevenStemmen = [], geluid = null, meter = null, bron = null, spraak = null, traag = 0, motor = null, stuk = false, prive = false;
const pauze = (ms) => new Promise((klaar) => setTimeout(klaar, ms));
const meldStem = (tekst) => { vind("j-stemstand").textContent = tekst; };

// Wat tussen haakjes staat is vaak uitspraak of een jaartal: goed om te lezen, vervelend om te horen.
function zonderHaakjes(zin) {
  const uit = zin.replace(/\s*[([][^()[\]]*[)\]]/g, "");
  return uit === zin ? zin.trim() : zonderHaakjes(uit); // nog eens, voor haakjes in haakjes
}
// Schrijft uit wat een stem anders verkeerd zegt. Gewone getallen, bedragen en datums kan de stem zelf.
const ROMEINS = { II: ["two", "second"], III: ["three", "third"], IV: ["four", "fourth"], V: ["five", "fifth"], VI: ["six", "sixth"], VII: ["seven", "seventh"], VIII: ["eight", "eighth"], IX: ["nine", "ninth"], X: ["ten", "tenth"], XI: ["eleven", "eleventh"], XII: ["twelve", "twelfth"], XIII: ["thirteen", "thirteenth"], XIV: ["fourteen", "fourteenth"], XV: ["fifteen", "fifteenth"], XVI: ["sixteen", "sixteenth"] };
const VORSTEN = /^(Elizabeth|Charles|Henry|George|Edward|William|Louis|James|Richard|Philip|Paul|Benedict|Pius|Leo|Francis|Catherine|Frederick|Nicholas|Napoleon|Ramesses|Alexander|Peter|Ferdinand|Leopold|Wilhelm|Albert|Mary|Margaret|Ptolemy|Cleopatra|Harald|Christian|Gustav|Carl)$/;
const EENHEDEN = [["km/h", "kilometres per hour"], ["mph", "miles per hour"], ["m/s", "metres per second"], ["km2", "square kilometres"], ["km²", "square kilometres"], ["m2", "square metres"], ["m²", "square metres"], ["sq mi", "square miles"], ["km", "kilometres"], ["cm", "centimetres"], ["mm", "millimetres"], ["m", "metres"], ["kg", "kilograms"], ["mg", "milligrams"], ["ft", "feet"], ["mi", "miles"], ["lb", "pounds"], ["lbs", "pounds"], ["GB", "gigabytes"], ["TB", "terabytes"], ["kW", "kilowatts"], ["MW", "megawatts"], ["GHz", "gigahertz"], ["Hz", "hertz"]];
const UITSPRAAK = [
  [/\b(?:No|Nr)s?\.\s?(?=\d)|№\s?|#(?=\d)/gi, "number "], [/\bvs?\.(?=\s)/g, "versus"], [/\be\.g\.,?/gi, "for example"], [/\bi\.e\.,?/gi, "that is"], [/\betc\./gi, "et cetera"], [/\bapprox\./gi, "approximately"], [/\b(?:ca?|circa)\.\s?(?=\d)|[~≈]\s?(?=\d)/g, "around "],
  [/\bDr\.(?=\s[A-Z])/g, "Doctor"], [/\bMr\./g, "Mister"], [/\bMrs\./g, "Missus"], [/\bProf\./g, "Professor"], [/\bSt\.(?=\s[A-Z])/g, "Saint"], [/\bJr\./g, "Junior"], [/\bSr\./g, "Senior"], [/\bU\.S\.(?:A\.)?/g, "US"], [/\bU\.K\./g, "UK"],
  [/(\d)\s?°\s?C\b/g, "$1 degrees Celsius"], [/(\d)\s?°\s?F\b/g, "$1 degrees Fahrenheit"], [/(\d)\s?°\s?/g, "$1 degrees "], [/(\d)\s?%/g, "$1 percent"], [/\s?&\s?/g, " and "], [/(\d)\s?[×x]\s?(?=\d)/g, "$1 by "],
  [/(\d)\s?–\s?(?=[\d$€£])|\b(\d{4})-(?=\d{2,4}\b(?!-))/g, "$1$2 to "], [/\s[–—]\s|—/g, ", "],
  [/\b([A-Z][a-z]+) ([XVI]{2,5}|V)\b(?!\.\s[A-Z])/g, (alles, naam, cijfer) => (!ROMEINS[cijfer] ? alles : VORSTEN.test(naam) ? `${naam} the ${ROMEINS[cijfer][1]}` : `${naam} ${ROMEINS[cijfer][0]}`)],
  [/\b(World War|Part|Chapter|Type|Class|Phase|Act|Volume) I\b/g, "$1 one"],
];
function spreektekst(zin) {
  let uit = zonderHaakjes(zin).replace(new RegExp(`(\\d)[\\s-]?(${EENHEDEN.map(([kort]) => kort).sort((a, b) => b.length - a.length).join("|")})(?![\\w/²])`, "g"), (_, cijfer, kort) => `${cijfer} ${EENHEDEN.find(([een]) => een === kort)[1]}`);
  for (const [zoek, zeg] of UITSPRAAK) uit = uit.replace(zoek, zeg);
  return uit.replace(/\s+/g, " ").trim();
}

const engels = () => (window.speechSynthesis?.getVoices() ?? []).filter(({ lang }) => /^en/i.test(lang));
function kiesStem(stemmen, eigen) {
  const brits = stemmen.filter(({ lang }) => /^en[-_]GB/i.test(lang));
  return stemmen.find(({ voiceURI }) => voiceURI === eigen) ?? VOORKEUR.map((naam) => brits.find((stem) => naam.test(stem.name))).find(Boolean) ?? brits[0] ?? stemmen[0];
}
// De keuze is "phonon:Hugh", "eleven:<id>" of "browser:<adres>".
const gekozenStem = () => { const [, soort, naam] = /^(phonon|eleven|browser):(.*)$/.exec(lees(STEM) ?? "") ?? []; return !soort || (soort === "phonon" && !PHONON[naam]) ? { soort: "phonon", naam: "Spencer" } : { soort, naam }; };

function toonStemmen() {
  const { soort, naam } = gekozenStem(), optie = (waarde, tekst) => maak("option", { value: waarde, textContent: tekst, selected: waarde === `${soort}:${naam}` });
  vind("j-stem").replaceChildren(
    maak("optgroup", { label: "Natuurlijk, gratis" }, ...Object.entries(PHONON).map(([wie, [, hoe]]) => optie(`phonon:${wie}`, `${wie}, ${hoe}`))),
    ...elevenStemmen.length ? [maak("optgroup", { label: "ElevenLabs" }, ...elevenStemmen.map(({ voice_id, name, labels }) => optie(`eleven:${voice_id}`, [name, labels?.accent].filter(Boolean).join(", "))))] : [],
    ...engels().length ? [maak("optgroup", { label: "Van dit toestel" }, ...engels().map((stem) => optie(`browser:${stem.voiceURI}`, `${stem.name} (${stem.lang})`)))] : []);
}

/* ---------- Phonon ---------- */
const mobielNet = () => Boolean(navigator.connection?.saveData || navigator.connection?.type === "cellular");
// Haalt één keer 65 MB op en bewaart dat in de browser.
function laadPhonon() {
  if (phonon) return meldStem("Natuurlijke stem staat klaar");
  phononLaadt ??= (async () => {
    vind("j-haalstem").hidden = true;
    const totaal = {};
    meldStem("Natuurlijke stem laden…");
    const { PhononTTS } = await import("./phonon/index.js");
    const tts = await PhononTTS.load({ lang: "en", onProgress: ({ file, loaded, total, cached }) => {
      totaal[file] = [loaded, total ?? loaded];
      const [klaar, alles] = Object.values(totaal).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
      if (!cached && alles > 1e6) meldStem(`Natuurlijke stem laden: ${Math.round(klaar / alles * 100)}% van ${Math.round(alles / 1e6)} MB, eenmalig`);
    } });
    const { soort, naam } = gekozenStem();
    if (soort === "phonon") await voegStemToe(tts, naam);
    await tts.synth("Ready.", { voice: soort === "phonon" ? naam : undefined }); // de eerste keer is altijd traag
    phonon = tts;
    meldStem("Natuurlijke stem staat klaar");
  })().catch((fout) => {
    console.error(fout);
    phononLaadt = null;
    meldStem("Natuurlijke stem laden lukt niet, ik gebruik de stem van je toestel");
    vind("j-haalstem").hidden = false;
  });
  return phononLaadt;
}
const voegStemToe = (tts, naam) => tts.voices.includes(naam) ? null : tts.addVoice(naam, `https://huggingface.co/gradium/phonon-voices/resolve/main/voices/${PHONON[naam][0]}.safetensors`);
// Zet de stem klaar als dat nog niet zo is. Op mobiel internet vraagt de HUD het eerst.
function bereidStemVoor() {
  if (phonon || phononLaadt || gekozenStem().soort !== "phonon") return;
  if (mobielNet()) { vind("j-haalstem").hidden = false; return meldStem("Je zit op mobiel internet. De natuurlijke stem is 65 MB, eenmalig."); }
  laadPhonon();
}

/* ---------- ElevenLabs ---------- */
const ELEVEN_FOUT = { 401: "Je ElevenLabs-sleutel werkt niet.", 402: "Deze ElevenLabs-stem werkt alleen met een betaald account.", 429: "Je ElevenLabs-tegoed is op of het is te druk." };
async function vraagEleven(pad, inhoud) {
  const antwoord = await fetch(ELEVEN_API + pad, { method: inhoud ? "POST" : "GET", headers: { "xi-api-key": lees(ELEVEN), ...inhoud && { "content-type": "application/json" } }, body: inhoud && JSON.stringify(inhoud), signal: AbortSignal.timeout(15000) });
  if (!antwoord.ok) throw Object.assign(new Error(`ElevenLabs: status ${antwoord.status}`), { uitleg: ELEVEN_FOUT[antwoord.status] });
  return antwoord;
}
async function laadEleven() {
  elevenStemmen = [];
  if (lees(ELEVEN)) try {
    elevenStemmen = (await (await vraagEleven("v2/voices?page_size=100")).json()).voices.filter(({ labels }) => labels?.gender !== "female").sort((a, b) => /british/i.test(b.labels?.accent) - /british/i.test(a.labels?.accent));
    vind("j-elevenstand").textContent = elevenStemmen.length ? `Gekoppeld. Kies een van de ${elevenStemmen.length} stemmen bij Stem.` : "Gekoppeld, maar je account heeft nog geen stemmen. Voeg er bij ElevenLabs een toe.";
  } catch (fout) {
    console.error(fout);
    vind("j-elevenstand").textContent = fout.uitleg ?? "ElevenLabs is niet bereikbaar.";
  }
  toonStemmen();
}

/* ---------- Spreken ---------- */
// Mag alleen na een klik: browsers blokkeren anders geluid.
function wekGeluid() {
  geluid ??= new AudioContext();
  if (!meter) { meter = geluid.createAnalyser(); meter.fftSize = 512; meter.connect(geluid.destination); }
  if (geluid.state === "suspended") geluid.resume();
}
const MONSTERS = new Uint8Array(512);
// Hoe hard Jarvis nu klinkt, van 0 tot 1. De bol beweegt ermee mee.
function volume() {
  if (!bron) return window.speechSynthesis?.speaking ? .35 + .25 * Math.sin(performance.now() / 90) * Math.sin(performance.now() / 37) : 0;
  meter.getByteTimeDomainData(MONSTERS);
  return Math.min(1, Math.sqrt(MONSTERS.reduce((som, punt) => som + (punt - 128) ** 2, 0) / MONSTERS.length) / 32);
}

// Legt aan het begin van een antwoord vast welke stem spreekt, zodat hij niet halverwege wisselt.
function kiesMotor() { motor = traag >= 3 ? null : phonon; stuk = prive = false; }

// Maakt het geluid van één zin, of geeft null als de browserstem het moet doen.
async function maakGeluid(zin, vorige = "") {
  const { soort, naam } = gekozenStem(), tekst = spreektekst(zin);
  if (!geluid || stuk || soort === "browser" || !/[\p{L}\p{N}]/u.test(tekst)) return null;
  try {
    if (soort === "eleven" && lees(ELEVEN) && !prive) { // je slaap, agenda en taken gaan niet naar ElevenLabs
      const antwoord = await vraagEleven(`v1/text-to-speech/${encodeURIComponent(naam)}?output_format=mp3_44100_128`, { text: tekst, model_id: "eleven_flash_v2_5", previous_text: spreektekst(vorige) || undefined });
      return await geluid.decodeAudioData(await antwoord.arrayBuffer());
    }
    if (!motor) return null;
    const wie = PHONON[naam] ? naam : "Spencer", begin = performance.now();
    await voegStemToe(motor, wie);
    const golf = await motor.synth(tekst, { voice: wie }), buffer = geluid.createBuffer(1, golf.length, motor.sampleRate);
    buffer.getChannelData(0).set(golf);
    // Duurt maken langer dan afspelen, dan vallen er gaten. Na drie keer op rij neemt de browserstem het over.
    traag = performance.now() - begin > buffer.duration * 1300 ? traag + 1 : 0;
    if (traag === 3) meldStem("Dit toestel is te traag voor de natuurlijke stem, ik gebruik de gewone");
    return buffer;
  } catch (fout) {
    console.error(fout);
    stuk = true;
    if (fout.uitleg) meldStem(fout.uitleg);
    return null;
  }
}

// Speelt een zin af en wacht tot hij klaar is. stopGeluid() breekt af.
async function spreek(zin, buffer) {
  const tekst = spreektekst(zin);
  if (buffer) {
    const eigen = bron = Object.assign(geluid.createBufferSource(), { buffer });
    eigen.connect(meter);
    const af = new Promise((klaar) => { eigen.onended = klaar; });
    eigen.start();
    await Promise.race([af, pauze(buffer.duration * 1000 + 1500)]); // soms komt "ended" nooit
    if (bron === eigen) bron = null; // na stoppen kan de volgende al spelen
    return pauze(110);
  }
  const { soort, naam } = gekozenStem(), stem = kiesStem(engels(), soort === "browser" ? naam : null);
  if (!stem) return pauze(900 + tekst.length * 55); // geen stem op dit toestel: leestijd
  await Promise.race([pauze(4000 + tekst.length * 130), new Promise((klaar) => {
    spraak = Object.assign(new SpeechSynthesisUtterance(tekst), { voice: stem, lang: stem.lang, rate: 1.02, pitch: .9, onend: klaar, onerror: klaar }); // vasthouden, anders ruimt Chrome hem op
    speechSynthesis.speak(spraak);
  })]);
}
function stopGeluid() {
  window.speechSynthesis?.cancel();
  bron?.stop();
}
