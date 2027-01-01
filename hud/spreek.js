// De ronde knop onderaan op de telefoon: zeg je taak hardop, bijvoorbeeld "zet in mijn taken morgen naar de gym".
// Gebruikt vind, leesTaken, bewaarTaken, dagSleutel en dagNaam uit index.html.
const WEEKDAGEN = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"], MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const TELWOORD = ["nul", "een", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen", "tien"];
const TAKENLIJST = /\s*\b(?:in|op|aan|bij|tot) (?:mijn|m'n|me|de|het) (?:taken(?:lijst(?:je)?)?|to[- ]?do(?:[- ]?lijst(?:je)?)?|planning|agenda|lijstje)\b[,:]?/i;
const ZETWOORD = /^(?:zet|voeg|schrijf|noteer|plaats)\b(?: (?:even|maar|eens|ook|nog)\b)*/i, ZETTEN = / (?:zetten|toevoegen|schrijven|plaatsen)$/i;

// Zoekt één dag in de zin. Geeft de zin zonder die dag, en de datum.
function haalDag(zin, nu) {
  const over = (dagen) => new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + dagen, 12), weekdag = WEEKDAGEN.join("|");
  const vormen = [
    [`(?:(?:${weekdag}) )?(\\d{1,2}) (${MAANDEN.join("|")})(?: (20\\d\\d))?`, ([, dag, maand, jaar]) => {
      const op = (welk) => new Date(welk, MAANDEN.indexOf(maand), dag, 12), dit = op(jaar ?? nu.getFullYear());
      if (dit.getDate() !== Number(dag)) return null; // 31 februari
      return !jaar && dagSleutel(dit) < dagSleutel(nu) ? op(nu.getFullYear() + 1) : dit;
    }],
    [`volgende week(?: (${weekdag}))?`, ([, naam]) => over(naam ? 7 - (nu.getDay() + 6) % 7 + (WEEKDAGEN.indexOf(naam) + 6) % 7 : 7)],
    ["over (\\d{1,3}|één|" + TELWOORD.join("|") + ") (dag|dagen|week|weken)", ([, aantal, soort]) => over((Number(aantal) || TELWOORD.indexOf(aantal.replace("één", "een"))) * (soort[0] === "w" ? 7 : 1))],
    ["overmorgen", () => over(2)],
    ["morgen", () => over(1)],
    ["vandaag|van(?=ochtend|middag|avond|nacht)", () => over(0)],
    [`(?:volgende )?(${weekdag})`, ([, naam]) => over((WEEKDAGEN.indexOf(naam) - nu.getDay() + 6) % 7 + 1)], // "vrijdag" op vrijdag is volgende week
  ];
  for (const [vorm, reken] of vormen) {
    const gevonden = new RegExp(`(?<![\\wé])((?:(?:op|voor|tegen|uiterlijk|aanstaande|komende|deze) )*)(?<!(?:elke|iedere|alle) )(?:${vorm})(?:[- ]?(ochtend|middag|avond|nacht))?(?![\\wé])`, "i").exec(zin);
    if (!gevonden) continue;
    const [heel, , ...rest] = gevonden, deel = rest.pop()?.toLowerCase(), dag = reken([heel, ...rest.map((een) => een?.toLowerCase())]);
    if (!dag) continue;
    const voor = zin.slice(0, gevonden.index), na = zin.slice(gevonden.index + heel.length);
    // "de toets van maandag leren" wordt onleesbaar zonder de dag, dus daar blijft hij staan.
    return { zin: /\bvan $/i.test(voor) ? zin : `${voor} ${na}${deel ? ` (${deel})` : ""}`, deadline: dagSleutel(dag) };
  }
  return { zin, deadline: null };
}

// Maakt van wat je zei een taak, of null als er geen taak in zit.
function leesOpdracht(gehoord, nu = new Date()) {
  let zin = gehoord.trim().replace(/[.!?]+$/, "").replace(/^(?:(?:hey|hé|hallo|oké|ok)[, ]+)?(?:jarvis\b[, ]*)?/i, "").replace(/^(?:kun|kan|wil|zou) (?:je|jij) /i, "");
  // Zonder "in mijn taken" blijft het werkwoord staan: "zet de vuilnis buiten" is zelf de taak.
  if (TAKENLIJST.test(zin) && (ZETWOORD.test(zin) || ZETTEN.test(zin))) {
    if (/^voeg\b/i.test(zin)) zin = zin.replace(/ toe\b/i, "");
    zin = zin.replace(TAKENLIJST, "").replace(ZETWOORD, "").replace(ZETTEN, "");
  } else zin = zin.replace(/^voeg (.+) toe$/i, "$1");
  zin = zin.trim().replace(/^(?:noteer|onthoud|herinner (?:me|mij)(?: er ?aan)?|(?:maak )?(?:een )?(?:nieuwe )?taak(?: aan)?)\b[,: ]*/i, "")
    .replace(/^dat ik (.+?)(?: (?:moet|wil|ga|moet gaan))?$/i, "$1").replace(/^ik (?:moet|wil|ga) /i, "");
  const { zin: rest, deadline } = haalDag(zin, nu);
  const tekst = rest.replace(/\s+/g, " ").replace(/^[\s,:.]+|[\s,:]+$/g, "").replace(/^om (?!\d|half|kwart|.*\buur\b)/i, "").slice(0, 120);
  return /[a-zà-ÿ\d]/i.test(tekst.replace(/\(\w+\)$/, "")) ? { tekst: tekst[0].toUpperCase() + tekst.slice(1), deadline } : null;
}

const SPREEKFOUT = { "not-allowed": "Geef de HUD toestemming voor je microfoon in de instellingen van je browser.", "service-not-allowed": "Je browser staat spraak niet toe.", "audio-capture": "Geen microfoon gevonden.", network: "Spraak verstaan lukt alleen met internet." };
let spreekOor = null, gesproken = null; // gesproken = id van de taak die er net bij kwam
function toonSpreek(stand, tekst, uitleg) {
  vind("spreek").dataset.stand = stand;
  vind("spreek-tekst").textContent = tekst;
  vind("spreek-uitleg").textContent = uitleg;
  vind("spreek-weg").hidden = stand !== "klaar";
  vind("spreek-nog").textContent = { luistert: "Klaar", klaar: "Nog een taak" }[stand] ?? "Probeer opnieuw";
}
function spreekIn() {
  const Herkenning = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!vind("spreek").open) vind("spreek").showModal();
  if (!Herkenning) return toonSpreek("mis", "Deze browser verstaat geen spraak", "Open de HUD in Chrome.");
  const oor = spreekOor = Object.assign(new Herkenning(), { lang: "nl-NL", interimResults: true });
  let gehoord = "", fout = "";
  toonSpreek("luistert", "Microfoon start…", "Zeg bijvoorbeeld: zet in mijn taken morgen naar de gym");
  oor.onaudiostart = () => { if (oor === spreekOor && !gehoord) vind("spreek-tekst").textContent = "Ik luister…"; };
  oor.onresult = ({ results }) => {
    if (oor !== spreekOor) return;
    gehoord = [...results].map(([beste]) => beste.transcript.trim()).join(" ");
    if (gehoord) vind("spreek-tekst").textContent = gehoord;
  };
  oor.onerror = ({ error }) => { fout = error; };
  oor.onend = () => {
    if (oor !== spreekOor) return; // venster is dicht: dan niets bewaren
    spreekOor = null;
    const taak = leesOpdracht(gehoord);
    if (!taak) return toonSpreek("mis", gehoord || "Ik hoorde niets", gehoord ? "Hier hoorde ik geen taak in." : SPREEKFOUT[fout] ?? "Praat zodra er “Ik luister” staat.");
    gesproken = crypto.randomUUID();
    bewaarTaken([...leesTaken(), { id: gesproken, ...taak, klaar: null }]);
    toonSpreek("klaar", taak.tekst, `Staat in je taken, ${taak.deadline ? `voor ${dagNaam(taak.deadline + "T12:00")}` : "zonder datum"}.`);
  };
  oor.start();
}
vind("spreekknop").onclick = spreekIn;
vind("spreek-nog").onclick = () => { if (spreekOor) spreekOor.stop(); else spreekIn(); };
vind("spreek-weg").onclick = () => { bewaarTaken(leesTaken().filter(({ id }) => id !== gesproken)); vind("spreek").close(); };
vind("spreek-dicht").onclick = () => vind("spreek").close();
vind("spreek").onclose = () => { const oor = spreekOor; spreekOor = null; oor?.abort(); };
