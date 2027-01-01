// Zet de sleutel van GitHub over van je pc naar je telefoon: de pc toont een QR-code, de telefoon leest hem met de camera.
// De sleutel gaat dus niet over het internet. qrcode.mjs komt van github.com/kazuhikoarase/qrcode-generator (MIT).
function koppelVenster(titel, ...inhoud) {
  const venster = maak("dialog", { id: "koppeling", ariaLabel: titel }, maak("div", { className: "titel" }, maak("h2", { textContent: titel }), maak("button", { className: "knop", type: "button", textContent: "Sluit", onclick: () => venster.close() })), ...inhoud);
  venster.onclose = () => venster.remove();
  document.body.append(venster);
  venster.showModal();
  return venster;
}

vind("m-telefoon").onclick = async () => {
  try {
    const { default: qrcode } = await import("./qrcode.mjs"), code = qrcode(0, "M");
    code.addData(lees(SLEUTEL));
    code.make();
    const beeld = new DOMParser().parseFromString(code.createSvgTag({ cellSize: 4, margin: 16, scalable: true }), "image/svg+xml").documentElement;
    beeld.setAttribute("aria-label", "QR-code met je sleutel");
    koppelVenster("Koppel je telefoon", beeld, maak("ol", {}, ...["Open de HUD op je telefoon en ga naar Health.", "Tik op Scan de code op je pc.", "Richt de camera op deze code."].map((stap) => maak("li", { textContent: stap }))),
      maak("p", { className: "mono", textContent: "In deze code zit je sleutel. Deel er geen foto of screenshot van." }));
  } catch (fout) { console.error(fout); vind("m-verversstand").textContent = "De code maken lukt niet. Controleer je internet en probeer het opnieuw."; }
};

async function scan() {
  const beeld = maak("video", { muted: true, playsInline: true }), uitleg = maak("p", { role: "status", textContent: "Open op je pc Health, klik op Koppel je telefoon en richt de camera op de code." });
  const venster = koppelVenster("Scan de code op je pc", beeld, uitleg);
  const anders = "Vul de sleutel dan zelf in.";
  if (!("BarcodeDetector" in window)) { beeld.remove(); uitleg.textContent = `Deze browser kan geen codes scannen. Open de HUD in Chrome. ${anders}`; return; }
  let stroom;
  try {
    stroom = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 1280 } } });
    beeld.srcObject = stroom;
    await beeld.play();
    const lezer = new BarcodeDetector({ formats: ["qr_code"] });
    while (venster.open) {
      const code = (await lezer.detect(beeld)).map(({ rawValue }) => rawValue.trim()).find((tekst) => /^(github_pat_|ghp_)\w+$/.test(tekst));
      if (code) {
        venster.close();
        vind("sleutel").value = code;
        vind("koppel").requestSubmit();
        return;
      }
      await new Promise((klaar) => setTimeout(klaar, 200));
    }
  } catch (fout) {
    if (!venster.open) return;
    console.error(fout);
    beeld.remove();
    uitleg.textContent = fout.name === "NotAllowedError" ? "De camera is geblokkeerd. Geef deze site toegang tot de camera in de instellingen van je browser en probeer het opnieuw." : `Scannen lukt niet op dit apparaat. ${anders}`;
  } finally { stroom?.getTracks().forEach((spoor) => spoor.stop()); }
}
for (const knop of document.querySelectorAll("[data-scan]")) knop.onclick = scan;
