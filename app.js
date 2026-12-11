const COLOR_INFO = {
  R: { name: "Rot", manaClass: "ms-r" },
  U: { name: "Blau", manaClass: "ms-u" },
  W: { name: "Weiß", manaClass: "ms-w" },
  B: { name: "Schwarz", manaClass: "ms-b" },
  G: { name: "Grün", manaClass: "ms-g" },
  M: { name: "Mehrfarbig" }
};

const TYPE_ORDER = [
  "Creature",
  "Sorcery",
  "Instant",
  "Enchantment",
  "Artifact",
  "Planeswalker",
  "Battle",
  "Other",
  "Land"
];

const TYPE_LABELS = {
  Creature: "Kreaturen",
  Sorcery: "Hexereien",
  Instant: "Spontanzauber",
  Enchantment: "Verzauberungen",
  Artifact: "Artefakte",
  Planeswalker: "Planeswalker",
  Battle: "Schlachten",
  Other: "Sonstige",
  Land: "Länder"
};

const CARD_TYPE_CACHE_KEY = "mtg-jumpstart-card-types-v1";
const app = document.querySelector("#app");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function manaBadge(color) {
  const info = COLOR_INFO[color] || { name: color };
  const badge = el("i", `mana ms ${info.manaClass || ""} mana-${color}`.trim());
  badge.title = info.name;
  badge.setAttribute("aria-label", info.name);
  badge.setAttribute("role", "img");
  return badge;
}

function manaRow(colors) {
  const row = el("span", "mana-row");
  colors.forEach(color => row.append(manaBadge(color)));
  return row;
}

function cardTotal(deck) {
  return [...(deck.cards || []), ...(deck.lands || [])]
    .reduce((sum, item) => sum + Number(item.qty || 0), 0);
}

function allDeckEntries(deck) {
  return [...(deck.cards || []), ...(deck.lands || [])];
}

function variantBaseName(name = "") {
  const match = name.match(/^(.*) \(([12])\)$/);
  return match ? { base: match[1], number: Number(match[2]) } : null;
}

function uniqueVariantEntries(deck, otherDeck) {
  const otherCounts = new Map();
  allDeckEntries(otherDeck).forEach(item => {
    otherCounts.set(item.name, (otherCounts.get(item.name) || 0) + Number(item.qty || 0));
  });

  return allDeckEntries(deck).filter(item => {
    const ownQty = Number(item.qty || 0);
    return ownQty > (otherCounts.get(item.name) || 0);
  });
}

function recognitionCard(deck, otherDeck, preferredName) {
  const unique = uniqueVariantEntries(deck, otherDeck);
  if (preferredName) {
    const preferred = unique.find(item => item.name === preferredName);
    if (preferred) return preferred.name;
  }
  return (unique.find(item => item.type === "Creature") || unique[0])?.name || "abweichende Karte";
}

function collapseAvatarVariants(decks) {
  const regular = [];
  const variantGroups = new Map();

  decks.forEach(deck => {
    const variant = deck.collection?.includes("Avatar: The Last Airbender")
      ? variantBaseName(deck.name)
      : null;

    if (!variant) {
      regular.push(deck);
      return;
    }

    const key = `${deck.sourceFile}::${variant.base}`;
    if (!variantGroups.has(key)) variantGroups.set(key, []);
    variantGroups.get(key).push({ ...deck, variantNumber: variant.number });
  });

  const preferredRecognition = {
    Gliding: ["Koala-Sheep", "Glider Kids"]
  };

  variantGroups.forEach(variants => {
    variants.sort((a, b) => a.variantNumber - b.variantNumber);
    if (variants.length !== 2) {
      regular.push(...variants);
      return;
    }

    const [first, second] = variants;
    const base = variantBaseName(first.name).base;
    const preferred = preferredRecognition[base] || [];
    const firstCue = recognitionCard(first, second, preferred[0]);
    const secondCue = recognitionCard(second, first, preferred[1]);

    regular.push({
      ...first,
      id: first.id.replace(/-[12]$/, ""),
      name: base,
      description: `Offizielles Avatar: The Last Airbender Jumpstart-Thema „${base}“.`,
      variants: [first, second],
      variantRecognition: [firstCue, secondCue]
    });
  });

  return regular;
}

async function loadLibrary() {
  const configResponse = await fetch("data/library.json", { cache: "no-cache" });
  if (!configResponse.ok) throw new Error("library.json konnte nicht geladen werden.");
  const config = await configResponse.json();

  const sourceFiles = await Promise.all(
    config.sources.map(async source => {
      const response = await fetch(source, { cache: "no-cache" });
      if (!response.ok) throw new Error(`${source} konnte nicht geladen werden.`);
      const data = await response.json();
      return { source, ...data };
    })
  );

  const decks = sourceFiles.flatMap(file =>
    (file.decks || []).map(deck => ({
      ...deck,
      collection: file.collection || "",
      sourceFile: file.source
    }))
  );

  return { config, decks: collapseAvatarVariants(decks) };
}

function createDeckCard(deck) {
  const link = el("a", `deck-card group-${deck.group}`);
  link.href = `?deck=${encodeURIComponent(deck.id)}`;

  link.append(el("h3", "deck-name", deck.name));
  link.append(manaRow(deck.colors || [deck.group]));
  link.append(el("p", "deck-desc", deck.description || "Keine Beschreibung hinterlegt."));

  if (deck.variants?.length === 2) {
    link.append(el(
      "p",
      "variant-hint",
      `Erkennung*: ${deck.variantRecognition[0]} oder ${deck.variantRecognition[1]}`
    ));
  }

  return link;
}

function renderOverview(config, decks) {
  document.title = config.title || "MTG Jumpstart Cube";
  app.replaceChildren();

  const hero = el("section", "hero");
  const intro = el("div");
  intro.append(el("p", "eyebrow", "Jumpstart-Bibliothek"));
  intro.append(el("h1", "", config.title || "MTG Jumpstart Cube"));
  intro.append(el("p", "hero-copy", config.subtitle || "Deck auswählen und Karten zurücksortieren."));
  hero.append(intro);

  const toolbar = el("div", "toolbar");
  const search = el("input", "search");
  search.type = "search";
  search.placeholder = "Deck suchen…";
  search.autocomplete = "off";
  search.setAttribute("aria-label", "Deck suchen");
  const count = el("div", "library-count", `${decks.length} Themen`);
  toolbar.append(search, count);
  hero.append(toolbar);
  app.append(hero);

  const sections = [];
  const colorOrder = config.colorOrder || ["R", "U", "W", "B", "G", "M"];

  colorOrder.forEach(group => {
    const groupDecks = decks
      .filter(deck => deck.group === group)
      .sort((a, b) => a.name.localeCompare(b.name, "de"));

    if (!groupDecks.length) return;

    const section = el("section", `color-section group-${group}`);
    section.dataset.group = group;

    const title = el("h2", "section-title");
    if (group === "M") title.append(manaRow(["W", "U", "B", "R", "G"]));
    else title.append(manaBadge(group));
    title.append(document.createTextNode(COLOR_INFO[group]?.name || group));
    title.append(el("span", "count", `${groupDecks.length} Themen`));
    section.append(title);

    const grid = el("div", "deck-grid");
    groupDecks.forEach(deck => {
      const card = createDeckCard(deck);
      card.dataset.search = `${deck.name} ${deck.description || ""} ${(deck.variantRecognition || []).join(" ")}`.toLocaleLowerCase("de");
      grid.append(card);
    });
    section.append(grid);
    app.append(section);
    sections.push(section);
  });

  const noResults = el("div", "empty-state hidden", "Kein passendes Deck gefunden.");
  app.append(noResults);

  if (decks.some(deck => deck.variants?.length === 2)) {
    app.append(el(
      "p",
      "variant-overview-note",
      "* Einige Avatar-Themen werden von Wizards mit derselben Themenkarte, aber zwei unterschiedlichen offiziellen 20-Karten-Inhalten verkauft. Die genannten Erkennungskarten helfen dir, deinen Inhalt zuzuordnen."
    ));
  }

  search.addEventListener("input", () => {
    const query = search.value.trim().toLocaleLowerCase("de");
    let visible = 0;

    sections.forEach(section => {
      let sectionVisible = 0;
      section.querySelectorAll(".deck-card").forEach(card => {
        const match = !query || card.dataset.search.includes(query);
        card.classList.toggle("hidden", !match);
        if (match) {
          visible += 1;
          sectionVisible += 1;
        }
      });
      section.classList.toggle("hidden", sectionVisible === 0);
    });

    count.textContent = query ? `${visible} Treffer` : `${decks.length} Themen`;
    noResults.classList.toggle("hidden", visible !== 0);
  });
}

function normalizeType(item, fallback = "Other") {
  const value = item.type || fallback;
  return TYPE_ORDER.includes(value) ? value : "Other";
}

function primaryType(typeLine = "") {
  const precedence = ["Creature", "Planeswalker", "Battle", "Sorcery", "Instant", "Enchantment", "Artifact", "Land"];
  return precedence.find(type => typeLine.includes(type)) || "Other";
}

function readTypeCache() {
  try {
    return JSON.parse(localStorage.getItem(CARD_TYPE_CACHE_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeTypeCache(cache) {
  try {
    localStorage.setItem(CARD_TYPE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Local storage is optional; the page still works without it.
  }
}

async function resolveMissingCardTypes(deck) {
  const cards = deck.cards || [];
  const missing = cards.filter(item => !item.type);
  if (!missing.length) return;

  const cache = readTypeCache();
  const unresolved = [];

  missing.forEach(item => {
    if (cache[item.name]) item.type = cache[item.name];
    else unresolved.push(item);
  });

  if (!unresolved.length) return;

  try {
    const response = await fetch("https://api.scryfall.com/cards/collection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: unresolved.map(item => ({ name: item.name })) })
    });

    if (!response.ok) throw new Error(`Scryfall: ${response.status}`);
    const data = await response.json();

    (data.data || []).forEach(card => {
      const type = primaryType(card.type_line || "");
      cache[card.name] = type;
      const item = unresolved.find(entry => entry.name === card.name);
      if (item) item.type = type;
    });

    writeTypeCache(cache);
  } catch (error) {
    console.warn("Kartentypen konnten nicht vollständig nachgeladen werden.", error);
  }
}

function renderList(title, entries) {
  const panel = el("section", "list-panel");
  const itemCount = entries.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const heading = el("h2", "type-heading");
  heading.append(el("span", "", title));
  heading.append(el("span", "type-count", `${itemCount}`));
  panel.append(heading);

  const list = el("ul", "card-list");
  entries.forEach(item => {
    const row = el("li");
    row.append(el("span", "qty", `${item.qty}×`));
    row.append(el("span", "", item.name));
    list.append(row);
  });

  panel.append(list);
  return panel;
}

function groupedDeckEntries(deck) {
  const groups = new Map(TYPE_ORDER.map(type => [type, []]));

  (deck.cards || []).forEach(item => {
    groups.get(normalizeType(item)).push(item);
  });

  (deck.lands || []).forEach(item => {
    groups.get("Land").push({ ...item, type: "Land" });
  });

  return TYPE_ORDER
    .map(type => ({ type, entries: groups.get(type) }))
    .filter(group => group.entries.length > 0);
}

async function renderDeckLists(deck, target) {
  target.replaceChildren();

  const loadingTypes = el("div", "type-loading", "Kartentypen werden zugeordnet …");
  target.append(loadingTypes);
  await resolveMissingCardTypes(deck);
  loadingTypes.remove();

  const lists = el("div", "card-lists card-lists-types");
  groupedDeckEntries(deck).forEach(group => {
    lists.append(renderList(TYPE_LABELS[group.type] || group.type, group.entries));
  });
  target.append(lists);
}

function variantSelector(deck, listTarget, initiallySelected = -1) {
  const panel = el("section", "variant-panel");
  panel.append(el("h2", "", "Welche Packliste hast du?"));
  panel.append(el(
    "p",
    "variant-recognition",
    `Erkennung*: ${deck.variantRecognition[0]} oder ${deck.variantRecognition[1]}`
  ));
  panel.append(el(
    "p",
    "variant-explanation",
    "* Wizards verkauft bei einigen Avatar-Themen zwei verschiedene offizielle 20-Karten-Inhalte unter derselben Themen-/Artkarte. Deshalb verwenden wir hier keine Bezeichnungen wie „1“ oder „2“."
  ));

  const buttons = el("div", "variant-buttons");

  deck.variants.forEach((variant, index) => {
    const cue = deck.variantRecognition[index];
    const button = el("button", "variant-button", `Enthält ${cue}`);
    button.type = "button";

    button.addEventListener("click", async () => {
      buttons.querySelectorAll(".variant-button").forEach(item => {
        item.classList.toggle("active", item === button);
      });
      await renderDeckLists(variant, listTarget);
    });

    buttons.append(button);
  });

  panel.append(buttons);

  if (initiallySelected >= 0 && buttons.children[initiallySelected]) {
    queueMicrotask(() => buttons.children[initiallySelected].click());
  } else {
    listTarget.replaceChildren(el(
      "div",
      "variant-prompt",
      "Nimm eine der beiden Erkennungskarten aus deinem Halfdeck und tippe oben auf die passende Auswahl."
    ));
  }

  return panel;
}

async function renderDetail(config, decks, deckId) {
  const deck = decks.find(item =>
    item.id === deckId || item.variants?.some(variant => variant.id === deckId)
  );
  app.replaceChildren();

  const detail = el("article", `detail group-${deck?.group || "M"}`);

  const back = el("a", "back-link", "← Zur Übersicht");
  back.href = "./";
  detail.append(back);

  if (!deck) {
    detail.append(el("div", "error", "Dieses Deck wurde nicht gefunden."));
    app.append(detail);
    return;
  }

  document.title = `${deck.name} · ${config.title || "MTG Jumpstart Cube"}`;

  const head = el("header", "detail-head");
  head.append(el("p", "eyebrow", deck.collection || "Jumpstart"));
  head.append(el("h1", "", deck.name));
  head.append(el("p", "detail-description", deck.description || "Keine Beschreibung hinterlegt."));

  const meta = el("div", "detail-meta");
  meta.append(manaRow(deck.colors || [deck.group]));
  meta.append(el(
    "span",
    "",
    deck.variants?.length === 2 ? "20 Karten pro Pack · 2 mögliche offizielle Inhalte*" : `${cardTotal(deck)} Karten gesamt`
  ));
  head.append(meta);
  detail.append(head);

  const listTarget = el("div", "deck-list-target");

  if (deck.variants?.length === 2) {
    const selectedIndex = deck.variants.findIndex(variant => variant.id === deckId);
    detail.append(variantSelector(deck, listTarget, selectedIndex));
    detail.append(listTarget);
    app.append(detail);
    return;
  }

  detail.append(listTarget);
  app.append(detail);
  await renderDeckLists(deck, listTarget);
}

async function init() {
  try {
    const { config, decks } = await loadLibrary();
    const deckId = new URLSearchParams(location.search).get("deck");
    if (deckId) await renderDetail(config, decks, deckId);
    else renderOverview(config, decks);
  } catch (error) {
    console.error(error);
    app.replaceChildren(el("div", "error", "Die Bibliothek konnte nicht geladen werden. Bitte prüfe die JSON-Dateien."));
  }
}

init();
