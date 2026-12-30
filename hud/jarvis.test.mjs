import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const pagina = vm.createContext({ Intl, URL, window: {} });
vm.runInContext(readFileSync(new URL("jarvis.js", import.meta.url), "utf8"), pagina);

test("haalt het onderwerp uit een gesproken vraag", () => {
  for (const [vraag, zoek] of [["Who is Batman?", "Batman"], ["hey Jarvis, what can you tell me about Bruce Wayne", "Bruce Wayne"], ["Jarvis who is Batman really", "Batman"], ["who Batman really is", "Batman"], ["what is a black hole", "black hole"],
    ["Can you explain quantum mechanics?", "quantum mechanics"], ["tell me who Batman is", "Batman"], ["wie is Max Verstappen?", "Max Verstappen"], ["The Who", "Who"], ["Batman", "Batman"], ["what's NATO", "NATO"], ["?", ""]])
    assert.equal(pagina.onderwerp(vraag), zoek);
});

test("splitst niet na voorletters en afkortingen", () => {
  assert.deepEqual([...pagina.zinnen("J. Robert Oppenheimer was a physicist. He met Dr. Smith. It ended.")], ["J. Robert Oppenheimer was a physicist.", "He met Dr. Smith.", "It ended."]);
});

test("leest haakjes niet voor, ook niet in elkaar", () => {
  assert.equal(pagina.spreektekst("Bob Kane (born Robert (Kahn); 1915) drew it [sic]."), "Bob Kane drew it.");
});

test("panelen met foto gaan voor, in de volgorde van het artikel", () => {
  const rest = ["a", "b", "c", "d", "e", "f", "g"].map((naam, i) => ({ naam, beeld: i % 2 ? "x" : null }));
  const [nu, later] = pagina.volgende(rest);
  assert.deepEqual([...nu].map(({ naam }) => naam), ["a", "b", "c", "d", "f"]);
  assert.deepEqual([...later].map(({ naam }) => naam), ["e", "g"]);
});

test("kiest een Britse mannenstem, tenzij je zelf koos", () => {
  const stemmen = [["Google US English", "en-US"], ["Google UK English Female", "en-GB"], ["Google UK English Male", "en-GB"]].map(([name, lang]) => ({ name, lang, voiceURI: name }));
  assert.equal(pagina.kiesStem(stemmen, null).name, "Google UK English Male");
  assert.equal(pagina.kiesStem(stemmen, "Google US English").name, "Google US English");
  assert.equal(pagina.kiesStem([], null), undefined);
});
