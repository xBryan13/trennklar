/*
 * Trennklar – index.js
 *
 * Changelog
 * 1.2.0  Versionsanzeige, dynamische Vorschläge beim Tippen (String Matching)
 * 1.1.0  Zentrale normalize()-Funktion, Top-5-Vorschläge (localStorage)
 * 1.0.0  Basis-Suche nach Produkt und Bundesland
 */
const APP_VERSION = "1.2.0";
const APP_BUILD_DATE = "2026-12-12";

const searchForm = document.getElementById("productSearchBar");
const productInput = document.getElementById("productInput");
const statesDropdown = document.getElementById("states");
const productNameElement = document.getElementById("productName");
const binNameElement = document.getElementById("binName");
const binImageElement = document.getElementById("binImage");
const instructionsList = document.getElementById("instructionsList");
const defaultView = document.getElementById("defaultView");
const resultView = document.getElementById("resultView");

const SEARCH_COUNTS_KEY = "trennklar_searchCounts";
const MAX_TOP_PRODUCTS = 5;
const MAX_MATCHES = 8;

let trashData = [];

/* ---------- Version ---------- */

// Version in Konsole ausgeben und im DOM hinterlegen
function showVersion() {
  console.log(`Trennklar v${APP_VERSION} (${APP_BUILD_DATE})`);
  document.documentElement.dataset.version = APP_VERSION;

  // Existiert im HTML ein Element mit id="appVersion", wird es befüllt.
  // Andernfalls wird ein kleines Badge unten rechts eingefügt.
  let badge = document.getElementById("appVersion");

  if (!badge) {
    badge = document.createElement("div");
    badge.id = "appVersion";
    badge.style.cssText =
      "position:fixed;right:8px;bottom:8px;font-size:12px;opacity:.6;" +
      "pointer-events:none;z-index:1000;";
    document.body.appendChild(badge);
  }

  badge.textContent = `v${APP_VERSION}`;
  badge.title = `Build vom ${APP_BUILD_DATE}`;
}

/* ---------- Normalisierung ---------- */

// Text vereinheitlichen: alles klein, getrimmt, mehrfache Leerzeichen zu einem
function normalize(text) {
  return String(text)
    .toLocaleLowerCase("de")
    .trim()
    .replace(/\s+/g, " ");
}

/* ---------- Suchstatistik (localStorage) ---------- */

// Zähler lesen: { "Plastikflasche": 3, "Batterie": 1, ... }
function getSearchCounts() {
  try {
    const stored = localStorage.getItem(SEARCH_COUNTS_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch (error) {
    console.error("Suchstatistik konnte nicht gelesen werden:", error);
    return {};
  }
}

// Zähler für ein gefundenes Produkt erhöhen
function countSearch(productName) {
  try {
    const counts = getSearchCounts();
    counts[productName] = (counts[productName] || 0) + 1;
    localStorage.setItem(SEARCH_COUNTS_KEY, JSON.stringify(counts));
  } catch (error) {
    console.error("Suchstatistik konnte nicht gespeichert werden:", error);
  }
}

// Top-5 ermitteln; fehlende Plätze werden mit Produkten aus der JSON aufgefüllt
function getTopProducts() {
  const counts = getSearchCounts();
  const knownNames = trashData.map(item => item.productName);

  const top = Object.entries(counts)
    .filter(([name]) => knownNames.includes(name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TOP_PRODUCTS)
    .map(([name]) => name);

  for (const name of knownNames) {
    if (top.length >= MAX_TOP_PRODUCTS) break;
    if (!top.includes(name)) top.push(name);
  }

  return top;
}

/* ---------- String Matching für Vorschläge ---------- */

// Passt ein Produkt zur Eingabe? Gibt einen Score zurück (kleiner = besser) oder null.
//   0 = Produktname beginnt mit Eingabe
//   1 = ein Wort im Produktnamen beginnt mit Eingabe
//   2 = ein Suchbegriff beginnt mit Eingabe
//   3 = Produktname enthält Eingabe
//   4 = ein Suchbegriff enthält Eingabe
function getMatchScore(item, query) {
  if (item._name.startsWith(query)) return 0;
  if (item._name.split(" ").some(word => word.startsWith(query))) return 1;
  if (item._terms.some(term => term.startsWith(query))) return 2;
  if (item._name.includes(query)) return 3;
  if (item._terms.some(term => term.includes(query))) return 4;
  return null;
}

// Passende Produkte für die Eingabe, sortiert nach Score, dann nach Suchhäufigkeit
function getMatches(query) {
  const counts = getSearchCounts();

  return trashData
    .map(item => ({ item, score: getMatchScore(item, query) }))
    .filter(entry => entry.score !== null)
    .sort((a, b) =>
      a.score - b.score ||
      (counts[b.item.productName] || 0) - (counts[a.item.productName] || 0) ||
      a.item.productName.localeCompare(b.item.productName, "de")
    )
    .slice(0, MAX_MATCHES)
    .map(({ item }) => {
      // Position der Eingabe im Produktnamen für die Hervorhebung
      const lower = item.productName.toLocaleLowerCase("de");
      const start = lower.length === item.productName.length ? lower.indexOf(query) : -1;
      return { name: item.productName, matchStart: start, matchLength: query.length };
    });
}

/* ---------- Vorschlagsliste ---------- */

// Stil einmalig einfügen
const suggestionStyle = document.createElement("style");
suggestionStyle.textContent = `
  .suggestions {
    position: absolute;
    z-index: 1000;
    margin: 4px 0 0;
    padding: 4px 0;
    list-style: none;
    background: #fff;
    color: #222;
    border: 1px solid #ccc;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    box-sizing: border-box;
  }
  .suggestions[hidden] { display: none; }
  .suggestions .suggestions-title,
  .suggestions .suggestions-empty {
    padding: 4px 12px;
    font-size: 0.75rem;
    color: #777;
    cursor: default;
  }
  .suggestions li[role="option"] {
    padding: 8px 12px;
    cursor: pointer;
  }
  .suggestions li[role="option"]:hover,
  .suggestions li[role="option"].active {
    background: #eee;
  }
`;
document.head.appendChild(suggestionStyle);

// Liste erstellen und direkt unter dem Input einfügen
const suggestionsList = document.createElement("ul");
suggestionsList.className = "suggestions";
suggestionsList.setAttribute("role", "listbox");
suggestionsList.hidden = true;
productInput.insertAdjacentElement("afterend", suggestionsList);

// Elternelement als Positionierungs-Anker setzen
if (getComputedStyle(productInput.parentElement).position === "static") {
  productInput.parentElement.style.position = "relative";
}

let activeIndex = -1;

function hideSuggestions() {
  suggestionsList.hidden = true;
  activeIndex = -1;
}

// Eintrag per Tastatur markieren
function setActive(index) {
  const options = suggestionsList.querySelectorAll('li[role="option"]');
  options.forEach(option => option.classList.remove("active"));
  activeIndex = index;
  if (options[index]) options[index].classList.add("active");
}

// Name mit hervorgehobenem Treffer in ein Listenelement schreiben
function renderLabel(listItem, entry) {
  const { name, matchStart, matchLength } = entry;

  if (matchStart < 0) {
    listItem.textContent = name;
    return;
  }

  const strong = document.createElement("strong");
  strong.textContent = name.slice(matchStart, matchStart + matchLength);

  listItem.append(
    name.slice(0, matchStart),
    strong,
    name.slice(matchStart + matchLength)
  );
}

function showSuggestions() {
  const query = normalize(productInput.value);

  // Leere Eingabe: Top 5, sonst: Treffer zur Eingabe
  const entries = query
    ? getMatches(query)
    : getTopProducts().map(name => ({ name, matchStart: -1, matchLength: 0 }));

  // Noch keine Daten geladen
  if (trashData.length === 0) {
    hideSuggestions();
    return;
  }

  suggestionsList.innerHTML = "";
  activeIndex = -1;

  const title = document.createElement("li");
  title.className = entries.length === 0 ? "suggestions-empty" : "suggestions-title";
  title.setAttribute("role", "presentation");
  title.textContent = entries.length === 0
    ? "Keine passenden Produkte"
    : query ? "Vorschläge" : "Häufig gesucht";
  suggestionsList.appendChild(title);

  entries.forEach(entry => {
    const item = document.createElement("li");
    item.setAttribute("role", "option");
    renderLabel(item, entry);
    item.addEventListener("click", () => {
      productInput.value = entry.name;
      hideSuggestions();
      searchForm.requestSubmit();
    });
    suggestionsList.appendChild(item);
  });

  // An Position und Breite des Inputs anpassen
  suggestionsList.style.left = productInput.offsetLeft + "px";
  suggestionsList.style.top = productInput.offsetTop + productInput.offsetHeight + "px";
  suggestionsList.style.width = productInput.offsetWidth + "px";

  suggestionsList.hidden = false;
}

// Fokus bleibt im Input, damit der Klick auf einen Vorschlag funktioniert
suggestionsList.addEventListener("mousedown", event => event.preventDefault());

productInput.addEventListener("focus", showSuggestions);
productInput.addEventListener("click", () => {
  if (suggestionsList.hidden) showSuggestions();
});
productInput.addEventListener("blur", hideSuggestions);
productInput.addEventListener("input", showSuggestions);

productInput.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    hideSuggestions();
    return;
  }

  if (suggestionsList.hidden) {
    if (event.key === "ArrowDown") showSuggestions();
    return;
  }

  const options = suggestionsList.querySelectorAll('li[role="option"]');
  if (options.length === 0) return;

  if (event.key === "ArrowDown") {
    event.preventDefault();
    setActive((activeIndex + 1) % options.length);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    setActive((activeIndex - 1 + options.length) % options.length);
  } else if (event.key === "Enter" && activeIndex >= 0) {
    event.preventDefault();
    options[activeIndex].click();
  }
});

/* ---------- Daten & Suche ---------- */

// JSON laden
async function loadTrashData() {
  try {
    const response = await fetch("trashList.json");

    if (!response.ok) {
      throw new Error("HTTP-Fehler: " + response.status);
    }

    const data = await response.json();

    if (!data.products || !Array.isArray(data.products)) {
      throw new Error("Die JSON-Datei enthält kein gültiges products-Array.");
    }

    // Suchfelder einmalig normalisieren (Originalfelder bleiben für die Anzeige erhalten)
    trashData = data.products.map(item => ({
      ...item,
      _name: normalize(item.productName),
      _terms: (item.searchTerms || []).map(normalize)
    }));

    console.log("Mülldaten erfolgreich geladen:", trashData);
  } catch (error) {
    console.error("Fehler beim Laden der Mülldaten:", error);
  }
}

// Produkt suchen
function searchProduct(product, state) {
  const searchTerm = normalize(product);

  const foundProduct = trashData.find(item =>
    item._name === searchTerm ||
    item._terms.includes(searchTerm)
  );

  // Produkt nicht gefunden
  if (!foundProduct) {
    showError("Produkt wurde nicht gefunden.");
    return;
  }

  // Erfolgreiche Suche für die Top-5-Statistik zählen
  countSearch(foundProduct.productName);

  // Bundesland-Daten ermitteln
  const stateData = foundProduct.states[state];

  if (!stateData) {
    showError("Für dieses Bundesland liegen keine Daten vor.");
    return;
  }

  updateFrontend(foundProduct, stateData);
}

// Frontend aktualisieren
function updateFrontend(product, stateData) {
  // Fenster umschalten
  defaultView.classList.add("hidden");
  resultView.classList.remove("hidden");

  // Bild anzeigen
  binImageElement.classList.remove("hidden");
  binImageElement.src = stateData.binImage;
  binImageElement.alt = stateData.binName;

  // Produktinformationen
  productNameElement.textContent = product.productName;
  binNameElement.textContent = stateData.binName;

  // Trennhinweise aktualisieren
  instructionsList.innerHTML = "";

  stateData.instructions.forEach(instruction => {
    const listItem = document.createElement("li");
    listItem.textContent = instruction;
    instructionsList.appendChild(listItem);
  });
}

// Fehlermeldung anzeigen
function showError(message) {
  defaultView.classList.add("hidden");
  resultView.classList.remove("hidden");

  productNameElement.textContent = message;
  binNameElement.textContent = "-";
  binImageElement.classList.add("hidden");
  instructionsList.innerHTML = "";
}

// Default-Fenster anzeigen
function showDefaultView() {
  defaultView.classList.remove("hidden");
  resultView.classList.add("hidden");
}

// Formular-Event
searchForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  hideSuggestions();

  const product = normalize(productInput.value);
  const state = statesDropdown.value;

  // Prüfen, ob ein Bundesland ausgewählt wurde
  if (!state) {
    statesDropdown.classList.add("input-error");
    return; // Suche abbrechen – Ergebnisfenster bleibt geschlossen
  }

  // Rote Markierung entfernen, sobald ein Bundesland ausgewählt ist
  statesDropdown.classList.remove("input-error");

  if (!product) {
    productInput.focus();
    return;
  }

  if (trashData.length === 0) {
    await loadTrashData();
  }

  if (trashData.length === 0) {
    showError("Die Produktdaten konnten nicht geladen werden.");
    return;
  }

  searchProduct(product, state);
});

statesDropdown.addEventListener("change", function () {
  if (statesDropdown.value) {
    statesDropdown.classList.remove("input-error");
  }
});

// Initialisierung
showVersion();
showDefaultView();
loadTrashData();