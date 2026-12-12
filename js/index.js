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
const MAX_SUGGESTIONS = 5;

let trashData = [];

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
    .slice(0, MAX_SUGGESTIONS)
    .map(([name]) => name);

  for (const name of knownNames) {
    if (top.length >= MAX_SUGGESTIONS) break;
    if (!top.includes(name)) top.push(name);
  }

  return top;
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
  .suggestions .suggestions-title {
    padding: 4px 12px;
    font-size: 0.75rem;
    color: #777;
    cursor: default;
  }
  .suggestions li[role="option"] {
    padding: 8px 12px;
    cursor: pointer;
  }
  .suggestions li[role="option"]:hover {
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

function hideSuggestions() {
  suggestionsList.hidden = true;
}

function showSuggestions() {
  const topProducts = getTopProducts();

  if (topProducts.length === 0) {
    hideSuggestions();
    return;
  }

  suggestionsList.innerHTML = "";

  const title = document.createElement("li");
  title.className = "suggestions-title";
  title.setAttribute("role", "presentation");
  title.textContent = "Häufig gesucht";
  suggestionsList.appendChild(title);

  topProducts.forEach(name => {
    const item = document.createElement("li");
    item.setAttribute("role", "option");
    item.textContent = name;
    item.addEventListener("click", () => {
      productInput.value = name;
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
  if (suggestionsList.hidden && !productInput.value) showSuggestions();
});
productInput.addEventListener("blur", hideSuggestions);
productInput.addEventListener("input", () => {
  // Vorschläge nur bei leerem Input anzeigen
  if (productInput.value) {
    hideSuggestions();
  } else {
    showSuggestions();
  }
});
productInput.addEventListener("keydown", event => {
  if (event.key === "Escape") hideSuggestions();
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
showDefaultView();
loadTrashData();