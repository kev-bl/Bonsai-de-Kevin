/* Bonsai de Kevin — V2.3 */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ===== Dates ===== */
const DAY = 86400000;
const pad = n => String(n).padStart(2, "0");
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => toISO(new Date());
const parse = s => new Date(s + "T12:00:00");
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return toISO(d); };
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
const daysUntil = s => daysBetween(today(), s);
const maxDate = (a, b) => (a > b ? a : b);
const uid = () => Math.random().toString(36).slice(2, 10);
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* ===== Données ===== */
const KEY = "bonsai-kevin-v1";
const seed = () => ({
  trees: [{ id: "pine", name: "Pin noir", species: "Pinus thunbergii", date: today(), place: "Extérieur", notes: "Mon premier compagnon de jardin.", photo: "", created: Date.now() }],
  events: [{ id: uid(), treeId: "pine", type: "Observation", date: today(), note: "Bienvenue dans le jardin. Pense à observer l'humidité du substrat." }],
  tasks: [{ id: uid(), title: "Observer l'humidité du substrat", treeId: "pine", date: today(), done: false }]
});
function normalize(d) {
  d.trees = Array.isArray(d.trees) ? d.trees : [];
  d.events = Array.isArray(d.events) ? d.events : [];
  d.tasks = Array.isArray(d.tasks) ? d.tasks : [];
  d.trees.forEach(t => {
    t.reminders = t.reminders || {};
    t.measures = Array.isArray(t.measures) ? t.measures : [];
    t.wires = Array.isArray(t.wires) ? t.wires : [];
    t.photos = Array.isArray(t.photos) ? t.photos : [];
    t.status = t.status || "collection";
  });
  return d;
}
function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY)) || seed()); }
  catch { return normalize(seed()); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); schedulePushSync(); scheduleBackup(); return true; }
  catch (e) {
    alert("Impossible d'enregistrer : l'espace de stockage de l'appareil est plein (souvent à cause des photos). Exporte une sauvegarde depuis les paramètres, puis supprime quelques photos.");
    return false;
  }
}
let db = load();
let page = "home", filter = "Tous", selectedTreeId = null, detailTab = "soins";
let q = "", sortBy = "name", statusFilter = "collection", careType = "", careDays = 60;
let metric = "height", compareMode = false, compareSel = [];

/* ===== Utilitaires ===== */
function esc(v = "") { return String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmt(d) { if (!d) return "Date inconnue"; return parse(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); }
function fmtShort(d) { return parse(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); }
function fmtNum(v) { return String(Math.round(v * 10) / 10).replace(".", ","); }
function age(d) { if (!d) return "Âge non renseigné"; const n = Math.max(0, Math.floor((Date.now() - parse(d)) / DAY)); return n === 0 ? "Acquis aujourd'hui" : `Depuis ${n} jour${n > 1 ? "s" : ""}`; }
function tree(id) { return db.trees.find(t => t.id === id); }
const STATUS_LABEL = { collection: "En collection", sold: "Vendu / offert", dead: "Décédé" };
const statusOf = t => t.status || "collection";
const isActive = t => statusOf(t) === "collection";
const activeTrees = () => db.trees.filter(isActive);
function treePhotos(t) {
  const p = [...(t.photos || [])];
  if (t.photo && !p.some(x => x.src === t.photo)) p.unshift({ src: t.photo, date: t.date || today() });
  return p;
}
function icon(type) { return ({ Arrosage: "💧", Taille: "✂️", Fertilisation: "🌱", Rempotage: "🪴", Observation: "♡", Ligature: "🧵" })[type] || "日"; }
let toastTimer;
function toast(msg, undo) {
  const el = $("#toast");
  el.textContent = msg;
  if (undo) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "toast-undo"; b.textContent = "Annuler";
    b.onclick = () => { clearTimeout(toastTimer); el.classList.remove("show"); undo(); };
    el.append(" ", b);
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), undo ? 6000 : 2300);
}
function empty(title, desc, action = "Ajouter un bonsaï", fn = "tree") {
  return `<div class="empty"><div class="empty-icon">盆栽</div><strong>${title}</strong><p>${desc}</p><button class="btn primary" data-open="${fn}">${action}</button></div>`;
}
function pageHeader(kicker, title, sub) { return `<div class="page-intro"><div class="eyebrow">${kicker}</div><h2>${title}</h2><p>${sub}</p></div>`; }
function readFile(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); });
}
async function readImage(file, max = 1600, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } catch { return readFile(file); }
  finally { URL.revokeObjectURL(url); }
}

/* ===== Saisons ===== */
const SEASONS = [
  { k: "winter", label: "Hiver", ic: "❄️" },
  { k: "spring", label: "Printemps", ic: "🌸" },
  { k: "summer", label: "Été", ic: "☀️" },
  { k: "autumn", label: "Automne", ic: "🍂" }
];
const seasonKey = ds => { const m = parse(ds).getMonth() + 1; return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn"; };
function nextSeasonStart(ds) {
  const d = parse(ds), cur = seasonKey(ds);
  d.setDate(1);
  for (let i = 0; i < 4; i++) { d.setMonth(d.getMonth() + 1); if (seasonKey(toISO(d)) !== cur) break; }
  return toISO(d);
}

/* ===== Rappels ===== */
const REM_TYPES = [
  { type: "Arrosage", label: "Arrosage", verb: "Arroser", def: { every: 3, unit: "d" } },
  { type: "Fertilisation", label: "Fertilisation", verb: "Fertiliser", def: { every: 2, unit: "w" } },
  { type: "Taille", label: "Taille", verb: "Tailler", def: { every: 2, unit: "m" } },
  { type: "Rempotage", label: "Rempotage", verb: "Rempoter", def: { every: 2, unit: "y" } }
];
const UNITS = { d: "jour(s)", w: "semaine(s)", m: "mois", y: "an(s)" };

/* Rythmes indicatifs : [unité, hiver, printemps, été, automne] — 0 = pause */
const PRESETS = {
  generic: { label: "Générique", Arrosage: ["d", 6, 3, 2, 4], Fertilisation: ["w", 0, 3, 0, 4], Taille: ["m", 0, 2, 2, 3], Rempotage: ["y", 0, 2, 0, 0] },
  pine: { label: "Pin (noir, sylvestre…)", g: "Conifères", Arrosage: ["d", 7, 3, 2, 4], Fertilisation: ["w", 0, 4, 0, 4], Taille: ["m", 3, 2, 0, 3], Rempotage: ["y", 0, 2, 0, 0] },
  ficus: { label: "Ficus", g: "Intérieur et tropicales", Arrosage: ["d", 6, 3, 2, 3], Fertilisation: ["w", 4, 2, 2, 3], Taille: ["m", 0, 1, 1, 0], Rempotage: ["y", 0, 2, 2, 0] },
  maple: { label: "Érable (Acer)", g: "Feuillus caducs", Arrosage: ["d", 5, 2, 1, 2], Fertilisation: ["w", 0, 3, 0, 4], Taille: ["m", 3, 1, 2, 0], Rempotage: ["y", 0, 2, 0, 0] },
  juniper: { label: "Genévrier", g: "Conifères", Arrosage: ["d", 8, 3, 2, 4], Fertilisation: ["w", 0, 4, 0, 4], Taille: ["m", 0, 2, 2, 3], Rempotage: ["y", 0, 3, 0, 0] },
  elm: { label: "Orme de Chine", g: "Feuillus caducs", Arrosage: ["d", 6, 3, 1, 3], Fertilisation: ["w", 0, 3, 3, 4], Taille: ["m", 2, 1, 1, 2], Rempotage: ["y", 0, 2, 0, 0] },
  olive: { label: "Olivier", g: "Persistants et méditerranéens", Arrosage: ["d", 10, 4, 3, 5], Fertilisation: ["w", 0, 4, 4, 6], Taille: ["m", 3, 2, 2, 3], Rempotage: ["y", 0, 3, 0, 0] },
  azalea: { label: "Azalée (Satsuki)", g: "Fleurs et fruits", Arrosage: ["d", 5, 2, 1, 3], Fertilisation: ["w", 0, 3, 0, 4], Taille: ["m", 0, 0, 2, 0], Rempotage: ["y", 0, 0, 2, 0] },
  boxwood: { label: "Buis", g: "Persistants et méditerranéens", Arrosage: ["d", 7, 3, 2, 4], Fertilisation: ["w", 0, 4, 0, 4], Taille: ["m", 0, 1, 1, 2], Rempotage: ["y", 0, 2, 0, 0] },
};
/* Préréglages supplémentaires (rythmes indicatifs, à ajuster selon ton climat et ton arbre) */
const PRESET_GROUPS = ["Conifères", "Feuillus caducs", "Fleurs et fruits", "Persistants et méditerranéens", "Intérieur et tropicales"];
const P = (label, g, Arrosage, Fertilisation, Taille, Rempotage) => ({ label, g, Arrosage, Fertilisation, Taille, Rempotage });
Object.assign(PRESETS, {
  /* Conifères */
  cedar: P("Cèdre (Cedrus)", "Conifères", ["d", 8, 4, 2, 4], ["w", 0, 4, 0, 4], ["m", 0, 2, 2, 0], ["y", 0, 3, 0, 0]),
  larch: P("Mélèze (Larix)", "Conifères", ["d", 10, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 3, 1, 2, 0], ["y", 0, 2, 0, 0]),
  spruce: P("Épicéa (Picea)", "Conifères", ["d", 8, 3, 2, 4], ["w", 0, 4, 0, 4], ["m", 0, 2, 2, 0], ["y", 0, 3, 0, 0]),
  yew: P("If (Taxus)", "Conifères", ["d", 8, 3, 2, 4], ["w", 0, 4, 0, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  cypress: P("Cyprès (Chamaecyparis, Cupressus)", "Conifères", ["d", 7, 3, 2, 3], ["w", 0, 4, 0, 4], ["m", 0, 1, 1, 2], ["y", 0, 3, 0, 0]),
  baldcypress: P("Cyprès chauve / Cryptomère / Métaséquoia", "Conifères", ["d", 5, 2, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 1, 0, 0]),
  /* Feuillus caducs */
  beech: P("Hêtre (Fagus)", "Feuillus caducs", ["d", 6, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 1, 2, 0], ["y", 0, 2, 0, 0]),
  hornbeam: P("Charme (Carpinus)", "Feuillus caducs", ["d", 6, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  zelkova: P("Zelkova (Keyaki)", "Feuillus caducs", ["d", 6, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 2, 1, 1, 2], ["y", 0, 2, 0, 0]),
  oak: P("Chêne (Quercus)", "Feuillus caducs", ["d", 7, 3, 2, 4], ["w", 0, 3, 3, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  birch: P("Bouleau (Betula)", "Feuillus caducs", ["d", 6, 2, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  willow: P("Saule (Salix)", "Feuillus caducs", ["d", 4, 1, 1, 2], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 1, 0, 0]),
  linden: P("Tilleul (Tilia)", "Feuillus caducs", ["d", 6, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  rowan: P("Sorbier (Sorbus)", "Feuillus caducs", ["d", 6, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  ginkgo: P("Ginkgo", "Feuillus caducs", ["d", 8, 3, 2, 4], ["w", 0, 3, 3, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  /* Fleurs et fruits */
  prunus: P("Cerisier / Prunier / Abricotier du Japon (Prunus)", "Fleurs et fruits", ["d", 6, 2, 1, 3], ["w", 0, 3, 0, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  crabapple: P("Pommetier (Malus)", "Fleurs et fruits", ["d", 6, 2, 1, 3], ["w", 0, 3, 0, 4], ["m", 0, 2, 2, 3], ["y", 0, 2, 0, 0]),
  quince: P("Cognassier du Japon (Chaenomeles)", "Fleurs et fruits", ["d", 6, 3, 2, 3], ["w", 0, 3, 0, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  hawthorn: P("Aubépine (Crataegus)", "Fleurs et fruits", ["d", 6, 3, 2, 3], ["w", 0, 3, 0, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  cotoneaster: P("Cotonéaster / Pyracantha", "Fleurs et fruits", ["d", 7, 3, 2, 4], ["w", 0, 3, 0, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  wisteria: P("Glycine (Wisteria)", "Fleurs et fruits", ["d", 8, 2, 1, 3], ["w", 0, 3, 3, 0], ["m", 0, 2, 1, 3], ["y", 0, 2, 0, 0]),
  pomegranate: P("Grenadier (Punica)", "Fleurs et fruits", ["d", 10, 3, 2, 5], ["w", 0, 3, 3, 4], ["m", 0, 2, 2, 3], ["y", 0, 2, 0, 0]),
  fig: P("Figuier (Ficus carica)", "Fleurs et fruits", ["d", 8, 3, 2, 4], ["w", 0, 3, 3, 0], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  camellia: P("Camélia", "Fleurs et fruits", ["d", 6, 3, 2, 3], ["w", 0, 3, 0, 4], ["m", 0, 2, 0, 0], ["y", 0, 2, 0, 0]),
  crapemyrtle: P("Lilas des Indes (Lagerstroemia)", "Fleurs et fruits", ["d", 10, 3, 2, 4], ["w", 0, 3, 3, 0], ["m", 3, 0, 2, 0], ["y", 0, 2, 0, 0]),
  jasmine: P("Jasmin", "Fleurs et fruits", ["d", 7, 3, 2, 4], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  citrus: P("Agrume (citronnier, kumquat, calamondin)", "Fleurs et fruits", ["d", 8, 4, 3, 5], ["w", 4, 3, 2, 3], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  /* Persistants et méditerranéens */
  myrtle: P("Myrte (Myrtus)", "Persistants et méditerranéens", ["d", 7, 3, 2, 4], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  laurel: P("Laurier (Laurus)", "Persistants et méditerranéens", ["d", 8, 4, 3, 5], ["w", 0, 4, 4, 5], ["m", 0, 2, 2, 3], ["y", 0, 2, 0, 0]),
  holly: P("Houx (Ilex)", "Persistants et méditerranéens", ["d", 7, 3, 2, 4], ["w", 0, 3, 3, 4], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  pistachio: P("Pistachier lentisque (Pistacia)", "Persistants et méditerranéens", ["d", 8, 4, 2, 5], ["w", 0, 4, 4, 5], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  /* Intérieur et tropicales */
  carmona: P("Carmona (thé de Fukien)", "Intérieur et tropicales", ["d", 4, 2, 1, 2], ["w", 4, 2, 2, 3], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  serissa: P("Serissa (arbre aux mille étoiles)", "Intérieur et tropicales", ["d", 4, 2, 2, 3], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  sageretia: P("Sageretia", "Intérieur et tropicales", ["d", 4, 2, 1, 2], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  schefflera: P("Schefflera (arbre-ombrelle)", "Intérieur et tropicales", ["d", 8, 4, 3, 5], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  pachira: P("Pachira (châtaignier de Guyane)", "Intérieur et tropicales", ["d", 10, 5, 3, 6], ["w", 0, 4, 4, 6], ["m", 0, 2, 2, 0], ["y", 0, 2, 0, 0]),
  bougainvillea: P("Bougainvillier", "Intérieur et tropicales", ["d", 10, 3, 2, 5], ["w", 0, 2, 2, 4], ["m", 0, 2, 2, 3], ["y", 0, 2, 0, 0]),
  hibiscus: P("Hibiscus", "Intérieur et tropicales", ["d", 6, 2, 1, 3], ["w", 0, 2, 2, 3], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  /* Génériques par grande famille (pour une espèce qui n'est pas dans la liste) */
  g_conifer: P("Conifère (générique)", "Conifères", ["d", 8, 3, 2, 4], ["w", 0, 4, 0, 4], ["m", 0, 2, 2, 0], ["y", 0, 3, 0, 0]),
  g_deciduous: P("Feuillu caduc (générique)", "Feuillus caducs", ["d", 6, 3, 1, 3], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  g_evergreen: P("Feuillu persistant (générique)", "Persistants et méditerranéens", ["d", 7, 3, 2, 4], ["w", 0, 3, 3, 4], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0]),
  g_tropical: P("Tropical d'intérieur (générique)", "Intérieur et tropicales", ["d", 6, 3, 2, 4], ["w", 4, 2, 2, 3], ["m", 0, 1, 1, 2], ["y", 0, 2, 0, 0])
});
function presetOptions(sel) {
  const opt = ([k, p]) => `<option value="${k}" ${sel === k ? "selected" : ""}>${p.label}</option>`;
  const all = Object.entries(PRESETS), byLabel = (x, y) => x[1].label.localeCompare(y[1].label, "fr");
  return all.filter(([, p]) => !p.g).map(opt).join("") + PRESET_GROUPS.map(g => `<optgroup label="${g}">${all.filter(([, p]) => p.g === g).sort(byLabel).map(opt).join("")}</optgroup>`).join("");
}
function guessPreset(t) {
  const s = norm(`${t.species || ""} ${t.name || ""}`);
  const rules = [
    [/figuier|ficus carica/, "fig"],
    [/ficus/, "ficus"],
    [/\bpin\b|pinus/, "pine"],
    [/genev|junip/, "juniper"],
    [/cedre|cedrus/, "cedar"],
    [/meleze|larix/, "larch"],
    [/epicea|picea/, "spruce"],
    [/\bif\b|taxus/, "yew"],
    [/cypres chauve|taxodium|cryptomer|metasequoia|sequoia/, "baldcypress"],
    [/cypres|chamaecyparis|cupressus/, "cypress"],
    [/conifere/, "g_conifer"],
    [/erable|\bacer\b/, "maple"],
    [/\borme\b|ulmus/, "elm"],
    [/hetre|fagus/, "beech"],
    [/charme|carpinus/, "hornbeam"],
    [/zelkova|keyaki/, "zelkova"],
    [/chene|quercus/, "oak"],
    [/bouleau|betula/, "birch"],
    [/saule|salix/, "willow"],
    [/tilleul|tilia/, "linden"],
    [/sorbier|sorbus|cormier/, "rowan"],
    [/ginkgo/, "ginkgo"],
    [/cerisier|prunier|prunus|abricotier|sakura|\bume\b/, "prunus"],
    [/pommetier|malus/, "crabapple"],
    [/cognassier|chaenomeles|cydonia/, "quince"],
    [/aubepine|crataegus/, "hawthorn"],
    [/cotoneaster|pyracantha|buisson ardent/, "cotoneaster"],
    [/glycine|wisteria/, "wisteria"],
    [/grenadier|punica/, "pomegranate"],
    [/camelia|camellia/, "camellia"],
    [/lagerstroemia|lilas des indes/, "crapemyrtle"],
    [/jasmin/, "jasmine"],
    [/citron|oranger|mandarin|kumquat|agrume|citrus|calamondin/, "citrus"],
    [/azal|rhodo|satsuki/, "azalea"],
    [/buis|buxus/, "boxwood"],
    [/olivier|olea/, "olive"],
    [/myrte|myrtus/, "myrtle"],
    [/laurier|laurus/, "laurel"],
    [/houx|\bilex\b/, "holly"],
    [/pistach/, "pistachio"],
    [/carmona|fukien|ehretia/, "carmona"],
    [/serissa/, "serissa"],
    [/sageretia/, "sageretia"],
    [/schefflera|arbre ombrelle|heptapleurum/, "schefflera"],
    [/pachira|chataignier de guyane|money tree/, "pachira"],
    [/bougainvill/, "bougainvillea"],
    [/hibiscus/, "hibiscus"]
  ];
  for (const [re, key] of rules) if (re.test(s)) return key;
  return null;
}

function addInterval(dateStr, every, unit) {
  const d = parse(dateStr); every = Number(every) || 1;
  if (unit === "d") d.setDate(d.getDate() + every);
  else if (unit === "w") d.setDate(d.getDate() + 7 * every);
  else if (unit === "m") d.setMonth(d.getMonth() + every);
  else d.setFullYear(d.getFullYear() + every);
  return toISO(d);
}
function dueLabel(n) { return n < 0 ? `En retard de ${-n} jour${-n > 1 ? "s" : ""}` : n === 0 ? "Aujourd'hui" : n === 1 ? "Demain" : `Dans ${n} jours`; }
function lastDone(t, type) { return db.events.filter(e => e.treeId === t.id && e.type === type).map(e => e.date).sort().pop() || null; }
function seasonCfg(r, k) {
  const s = r.seasons && r.seasons[k];
  return s ? { every: Math.max(1, Number(s.every) || Number(r.every) || 1), off: !!s.off } : { every: Math.max(1, Number(r.every) || 1), off: false };
}
function baseDate(t, type, r) { return [lastDone(t, type), r.skippedOn].filter(Boolean).sort().pop() || r.start || today(); }
function nextFrom(r, base) {
  if (!r.seasonal) return addInterval(base, Math.max(1, Number(r.every) || 1), r.unit);
  const cfg = seasonCfg(r, seasonKey(base));
  let d = cfg.off ? nextSeasonStart(base) : addInterval(base, cfg.every, r.unit);
  for (let i = 0; i < 5 && seasonCfg(r, seasonKey(d)).off; i++) d = nextSeasonStart(d);
  return seasonCfg(r, seasonKey(d)).off ? null : d;
}
function dueDate(t, type) {
  const r = t.reminders && t.reminders[type];
  if (!r || !r.on) return null;
  let d = nextFrom(r, baseDate(t, type, r));
  if (!d) return null;
  if (r.postponeTo && r.postponeTo > d) d = r.postponeTo;
  return d;
}
function upcoming(treeId) {
  const out = [];
  (treeId ? db.trees.filter(t => t.id === treeId) : activeTrees()).forEach(t => {
    REM_TYPES.forEach(rt => { const d = dueDate(t, rt.type); if (d) out.push({ kind: "care", tree: t, type: rt.type, rt, date: d, days: daysUntil(d) }); });
    (t.wires || []).filter(w => !w.removedDate && w.removeBy).forEach(w => out.push({ kind: "wire", tree: t, type: "Ligature", wire: w, date: w.removeBy, days: daysUntil(w.removeBy) }));
  });
  return out.sort((a, b) => a.days - b.days);
}

/* ===== Santé (calculée) ===== */
const HEALTH_W = { Arrosage: 50, Fertilisation: 20, Taille: 15, Rempotage: 15 };
function health(t) {
  let pen = 0, wsum = 0; const late = [];
  REM_TYPES.forEach(rt => {
    const r = t.reminders && t.reminders[rt.type];
    if (!r || !r.on) return;
    const base = baseDate(t, rt.type, r), nd = nextFrom(r, base);
    if (!nd) return;
    const d = dueDate(t, rt.type), lateDays = Math.max(0, -daysUntil(d)), interval = Math.max(1, daysBetween(base, nd));
    wsum += HEALTH_W[rt.type];
    pen += HEALTH_W[rt.type] * Math.min(1, lateDays / (2 * interval));
    if (lateDays > 0) late.push({ type: rt.type, days: lateDays });
  });
  if (!wsum) return null;
  const score = Math.round(100 - 100 * pen / wsum);
  const [label, cls] = score >= 85 ? ["En pleine forme", "good"] : score >= 60 ? ["Correct", "ok"] : score >= 35 ? ["À surveiller", "warn"] : ["Besoin de soins", "bad"];
  return { score, label, cls, late };
}

/* ===== Actions avec annulation ===== */
function logCare(t, type, date = today(), note = "") {
  db.events.unshift({ id: uid(), treeId: t.id, type, date, note });
  const r = t.reminders && t.reminders[type];
  if (r) delete r.postponeTo;
}
function withUndo(msg, fn) {
  const snap = {
    events: db.events.slice(),
    rem: Object.fromEntries(db.trees.map(t => [t.id, JSON.stringify(t.reminders || {})])),
    wires: Object.fromEntries(db.trees.map(t => [t.id, JSON.stringify(t.wires || [])]))
  };
  fn(); save(); render();
  toast(msg, () => {
    db.events = snap.events;
    db.trees.forEach(t => { if (snap.rem[t.id] != null) { t.reminders = JSON.parse(snap.rem[t.id]); t.wires = JSON.parse(snap.wires[t.id]); } });
    save(); render(); toast("Action annulée");
  });
}
function handleUp(action, ds) {
  const t = tree(ds.tree); if (!t) return;
  if (ds.wire) {
    const w = (t.wires || []).find(x => x.id === ds.wire); if (!w) return;
    if (action === "done") withUndo(`Fil déposé · ${t.name}`, () => { w.removedDate = today(); });
    else if (action === "snooze") { const nd = addDays(maxDate(w.removeBy, today()), 1); withUndo(`Dépose reportée au ${fmtShort(nd)}`, () => { w.removeBy = nd; }); }
    return;
  }
  const rt = REM_TYPES.find(x => x.type === ds.type), r = t.reminders && t.reminders[ds.type]; if (!rt || !r) return;
  if (action === "done") {
    if (ds.type === "Fertilisation") { openCare(t.id, "Fertilisation"); return; }
    withUndo(`${rt.label} noté · ${t.name}`, () => logCare(t, ds.type));
  } else if (action === "snooze") {
    const due = dueDate(t, ds.type), nd = addDays(maxDate(due, today()), 1);
    withUndo(`Reporté au ${fmtShort(nd)}`, () => { r.postponeTo = nd; });
  } else if (action === "skip") {
    withUndo(`Ignoré cette fois · ${t.name}`, () => { r.skippedOn = today(); delete r.postponeTo; });
  }
}
function bulkDone(type) {
  const rt = REM_TYPES.find(x => x.type === type);
  const due = upcoming().filter(u => u.kind === "care" && u.type === type && u.days <= 0);
  if (!rt || !due.length) return;
  withUndo(`${rt.label} noté pour ${due.length} arbre${due.length > 1 ? "s" : ""}`, () => due.forEach(u => logCare(u.tree, type)));
}

/* ===== Vues : lignes d'échéance ===== */
function upRow(u, showTree = true) {
  const cls = u.days < 0 ? "late" : u.days === 0 ? "today" : "";
  const name = showTree ? ` · ${esc(u.tree.name)}` : "";
  const title = u.kind === "wire" ? `Déposer le fil${u.wire.branch ? " · " + esc(u.wire.branch) : ""}${name}` : `${u.rt.verb}${showTree ? " " + esc(u.tree.name) : ""}`;
  const ds = `data-tree="${u.tree.id}" data-type="${u.type}"${u.kind === "wire" ? ` data-wire="${u.wire.id}"` : ""}`;
  return `<div class="up-row ${cls}"><div class="up-top"><div class="event-icon">${icon(u.type)}</div><div class="up-main"><strong>${title}</strong><small>${fmt(u.date)} · ${dueLabel(u.days)}</small></div></div>
  <div class="up-actions"><button class="mini-btn done-btn" data-up="done" ${ds}>Fait ✓</button><button class="mini-btn" data-up="snooze" ${ds}>Reporter 1 j</button>${u.kind === "care" ? `<button class="mini-btn" data-up="skip" ${ds}>Ignorer</button>` : ""}</div></div>`;
}
function bulkBar() {
  const due = upcoming().filter(u => u.kind === "care" && u.days <= 0);
  const items = REM_TYPES.map(rt => ({ rt, n: due.filter(u => u.type === rt.type).length })).filter(x => x.n > 0);
  if (!items.length) return "";
  return `<div class="bulk"><div class="eyebrow">ACTIONS GROUPÉES</div><div class="bulk-row">${items.map(({ rt, n }) => `<button class="bulk-btn" data-bulk="${rt.type}"><span>${icon(rt.type)}</span> ${rt.verb} ${n > 1 ? `les ${n} arbres` : "l'arbre"} du jour</button>`).join("")}</div></div>`;
}
function upcomingSections() {
  const ups = upcoming();
  if (!ups.length) return `<div class="empty"><div class="empty-icon">予定</div><strong>Aucun rappel actif</strong><p>Ouvre la fiche d'un arbre, onglet « Rappels », pour choisir un préréglage d'espèce ou régler la fréquence des soins.</p><button class="btn primary" data-page="collection">Choisir un arbre</button></div>`;
  const groups = [["En retard", u => u.days < 0], ["Aujourd'hui", u => u.days === 0], ["Cette semaine", u => u.days > 0 && u.days <= 7], ["Plus tard", u => u.days > 7]];
  return bulkBar() + groups.map(([label, f]) => { const l = ups.filter(f); return l.length ? `<h3 class="subheading">${label} <span class="count">${l.length}</span></h3>${l.map(u => upRow(u)).join("")}` : ""; }).join("");
}
function homeUpcoming() {
  const ups = upcoming(); if (!ups.length) return "";
  const late = ups.filter(u => u.days < 0).length;
  return `<div class="section-head"><div><h2>À venir</h2><p>${late ? `${late} intervention${late > 1 ? "s" : ""} en retard` : "Les prochaines interventions"}</p></div><button class="text-btn" data-page="tasks">Tout voir →</button></div>${bulkBar()}${ups.slice(0, 3).map(u => upRow(u)).join("")}`;
}

/* ===== Fiche : cartes de rappel ===== */
function remCard(t, rt) {
  const r = (t.reminders && t.reminders[rt.type]) || { on: false, ...rt.def };
  const d = r.on ? dueDate(t, rt.type) : null, last = lastDone(t, rt.type), cur = seasonKey(today());
  const sub = r.on ? (d ? `Prochain : ${fmt(d)} · ${dueLabel(daysUntil(d))}${r.postponeTo && r.postponeTo >= d ? " (reporté)" : ""}` : "En pause toute l'année") : "Désactivé";
  const grid = SEASONS.map(s => {
    const c = seasonCfg(r, s.k);
    return `<div class="season-cell ${s.k === cur ? "current" : ""} ${c.off ? "off" : ""}"><span class="season-name">${s.ic} ${s.label}</span><input type="number" inputmode="numeric" min="1" max="99" value="${c.every}" data-rem-sev="${rt.type}:${s.k}" aria-label="Fréquence ${s.label}" ${c.off ? "disabled" : ""}><label class="pause"><input type="checkbox" data-rem-soff="${rt.type}:${s.k}" ${c.off ? "checked" : ""}><span>Pause</span></label></div>`;
  }).join("");
  const unitSel = `<select data-rem-unit="${rt.type}" aria-label="Unité">${Object.entries(UNITS).map(([k, v]) => `<option value="${k}" ${r.unit === k ? "selected" : ""}>${v}</option>`).join("")}</select>`;
  return `<div class="rem-card ${r.on ? "on" : ""}"><div class="rem-head"><div class="event-icon">${icon(rt.type)}</div><div class="rem-title"><strong>${rt.label}</strong><small>${sub}</small></div><label class="switch" aria-label="Activer le rappel ${rt.label}"><input type="checkbox" data-rem-on="${rt.type}" ${r.on ? "checked" : ""}><span></span></label></div>
  ${r.on ? `<div class="rem-body">${r.seasonal ? `<span>Fréquence par saison, en</span>` : `<span>Tous les</span><input type="number" inputmode="numeric" min="1" max="99" value="${Number(r.every) || 1}" data-rem-every="${rt.type}" aria-label="Fréquence">`}${unitSel}</div>
  <label class="rem-seasonal"><input type="checkbox" data-rem-seasonal="${rt.type}" ${r.seasonal ? "checked" : ""}><span>Adapter aux saisons</span></label>
  ${r.seasonal ? `<div class="season-grid">${grid}</div>` : ""}
  <div class="rem-foot"><small>Dernier soin : ${last ? fmt(last) : "pas encore noté"}</small><button class="mini-btn" data-care="${t.id}" data-care-type="${rt.type}">＋ Noter</button></div>` : ""}</div>`;
}
function ensureRem(t, type) {
  const rt = REM_TYPES.find(x => x.type === type);
  t.reminders = t.reminders || {};
  if (!t.reminders[type]) t.reminders[type] = { on: false, ...rt.def };
  return t.reminders[type];
}
function setRem(type, patch) {
  const t = tree(selectedTreeId); if (!t) return;
  const r = ensureRem(t, type);
  Object.assign(r, patch);
  if (patch.on === true) { r.start = today(); delete r.postponeTo; delete r.skippedOn; }
  if (r.on && !r.start) r.start = today();
  if (patch.seasonal === true && !r.seasons) { r.seasons = {}; SEASONS.forEach(s => { r.seasons[s.k] = { every: r.every, off: false }; }); }
  save(); render();
}
function setSeason(type, key, patch) {
  const t = tree(selectedTreeId); if (!t) return;
  const r = ensureRem(t, type);
  r.seasons = r.seasons || {};
  SEASONS.forEach(s => { if (!r.seasons[s.k]) r.seasons[s.k] = { every: r.every, off: false }; });
  Object.assign(r.seasons[key], patch);
  save(); render();
}
function applyPreset(t, key, quiet) {
  const p = PRESETS[key]; if (!p) return;
  t.preset = key; t.reminders = t.reminders || {};
  REM_TYPES.forEach(rt => {
    const [unit, ...vals] = p[rt.type];
    const act = vals.find(v => v > 0) || rt.def.every, prev = t.reminders[rt.type] || {};
    const seasons = {};
    SEASONS.forEach((s, i) => { seasons[s.k] = vals[i] > 0 ? { every: vals[i], off: false } : { every: act, off: true }; });
    t.reminders[rt.type] = { ...prev, on: true, unit, every: vals[1] || act, seasonal: true, seasons, start: prev.start || today() };
    delete t.reminders[rt.type].postponeTo;
  });
  save(); render(); if (!quiet) toast(`Rythme « ${p.label} » appliqué`);
}

/* ===== Cartes et lignes ===== */
function frameStyle(t) {
  const f = t.frame; if (!f) return "";
  const x = +f.x, y = +f.y, z = +f.z; if (![x, y, z].every(Number.isFinite)) return "";
  return ` style="object-position:${x}% ${y}%;transform-origin:${x}% ${y}%;transform:scale(${z})"`;
}
function treeCard(t) {
  const events = db.events.filter(e => e.treeId === t.id), h = health(t), st = statusOf(t);
  const zoom = t.photo ? `data-zoom="${t.id}:${Math.max(0, treePhotos(t).findIndex(p => p.src === t.photo))}"` : "";
  return `<article class="tree-card tree-card-clickable" data-tree-open="${t.id}" role="button" tabindex="0" aria-label="Ouvrir la fiche de ${esc(t.name)}"><div class="tree-thumb">${t.photo ? `<img src="${t.photo}" alt="${esc(t.name)}" ${zoom}${frameStyle(t)}>` : `<span class="tree-emoji">🌳</span>`}</div><div class="tree-info"><h3>${esc(t.name)}</h3><p>${esc(t.species || "Espèce non renseignée")} · ${esc(t.place || "")}${t.style ? ` · ${esc(t.style)}` : ""}</p><div class="tree-meta"><span class="pill">${age(t.date)}</span><span class="pill">${events.length ? `${events.length} soin${events.length > 1 ? "s" : ""} noté${events.length > 1 ? "s" : ""}` : "À découvrir"}</span>${st !== "collection" ? `<span class="pill pill-status">${STATUS_LABEL[st]}</span>` : ""}${h ? `<span class="pill health ${h.cls}">${h.label}</span>` : ""}</div><div class="tree-actions"><button class="mini-btn" data-care="${t.id}">＋ Soin</button><button class="mini-btn" data-edit="${t.id}">Modifier</button><button class="mini-btn" data-delete="${t.id}">Supprimer</button></div></div></article>`;
}
function eventRow(e) {
  const t = tree(e.treeId);
  return `<div class="event"><div class="event-icon">${icon(e.type)}</div><div><h3>${esc(e.type)} · ${esc(t?.name || "Arbre supprimé")}</h3><p>${e.type === "Fertilisation" ? `Engrais ${esc((e.fertilizerKind || "").toLowerCase())}${e.product ? " · " + esc(e.product) : ""}${e.amount ? " · " + esc(e.amount) : ""}${e.note ? " · " + esc(e.note) : ""}` : esc(e.note || "Aucun commentaire")}</p><time>${fmt(e.date)}</time></div></div>`;
}

/* ===== Pages ===== */
function renderHome() {
  const latest = [...db.events].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), act = activeTrees();
  return `
  <section class="hero"><div class="hero-art"></div><div class="hero-top"><div><div class="eyebrow">盆栽 · L'ART DU TEMPS</div><h2>Un jardin, une<br>histoire vivante.</h2><div class="hero-meta">${act.length} arbre${act.length > 1 ? "s" : ""} dans ta collection</div></div><span style="font-size:28px">🌿</span></div><div class="hero-bottom"><div class="hero-quote">« La patience est la première taille du bonsaï. »</div><button class="hero-cta" data-open="tree">＋ Ajouter</button></div></section>
  <div class="stats"><button type="button" class="stat stat-link" data-page="collection" aria-label="Ouvrir ma collection"><span class="symbol">🌳</span><strong>${act.length}</strong><span>Bonsaïs</span></button><div class="stat"><span class="symbol">💧</span><strong>${db.events.filter(e => e.type === "Arrosage").length}</strong><span>Arrosages notés</span></div><div class="stat"><span class="symbol">日</span><strong>${db.events.length}</strong><span>Soins consignés</span></div></div>
  <div id="wx-slot"></div>
  <div class="section-head"><div><h2>Les gestes du jour</h2><p>Prends soin de tes compagnons</p></div></div>
  <div class="quick-actions"><button class="quick" data-quick="Arrosage"><span>💧</span><small>Arroser</small></button><button class="quick" data-quick="Taille"><span>✂️</span><small>Tailler</small></button><button class="quick" data-quick="Fertilisation"><span>🌱</span><small>Nourrir</small></button><button class="quick" data-quick="Rempotage"><span>🪴</span><small>Rempoter</small></button></div>
  <div class="section-head"><div><h2>Mes arbres</h2><p>Chaque arbre a son propre rythme</p></div><button class="text-btn" data-page="collection">Tout voir →</button></div>
  ${act.length ? `<div class="tree-list">${act.slice(0, 2).map(treeCard).join("")}</div>` : empty("Ton jardin attend son premier arbre", "Ajoute ton premier bonsaï pour commencer à suivre son histoire.")}
  ${homeUpcoming()}
  <div class="section-head"><div><h2>Derniers instants</h2><p>Les traces de tes soins</p></div><button class="text-btn" data-page="journal">Journal →</button></div>
  ${latest.length ? `<div class="timeline">${latest.map(eventRow).join("")}</div>` : empty("Le journal est encore vierge", "Tes gestes apparaîtront ici.")}
  <div class="garden-note">庭 — Un bonsaï ne se presse pas. Il s'observe, s'écoute et grandit au fil des saisons.</div>`;
}

function filteredTrees() {
  let list = db.trees.slice();
  if (statusFilter !== "all") list = list.filter(t => statusOf(t) === statusFilter);
  if (filter !== "Tous") list = list.filter(t => t.place === filter);
  if (q.trim()) { const n = norm(q.trim()); list = list.filter(t => norm([t.name, t.species, t.style, t.notes].join(" ")).includes(n)); }
  if (careType) list = list.filter(t => { const d = lastDone(t, careType); return !d || daysBetween(d, today()) >= careDays; });
  const byName = (a, b) => a.name.localeCompare(b.name, "fr");
  const sorters = {
    name: byName,
    species: (a, b) => (a.species || "￿").localeCompare(b.species || "￿", "fr") || byName(a, b),
    dateDesc: (a, b) => (b.date || "").localeCompare(a.date || "") || byName(a, b),
    dateAsc: (a, b) => (a.date || "9999").localeCompare(b.date || "9999") || byName(a, b),
    health: (a, b) => ((health(a)?.score ?? 101) - (health(b)?.score ?? 101)) || byName(a, b)
  };
  return list.sort(sorters[sortBy] || byName);
}
function treeResults() {
  const list = filteredTrees();
  const note = careType ? ` · sans ${careType.toLowerCase()} depuis ${careDays} jour${careDays > 1 ? "s" : ""} ou plus` : "";
  return `<p class="result-count">${list.length} arbre${list.length > 1 ? "s" : ""}${note}</p>${list.length ? `<div class="tree-list">${list.map(treeCard).join("")}</div>` : empty("Aucun arbre ici", "Change de filtre ou ajoute un bonsaï.")}`;
}
function refreshResults() { const el = $("#tree-results"); if (el) el.innerHTML = treeResults(); }
function renderCollection() {
  const sorts = [["name", "Nom (A → Z)"], ["species", "Espèce"], ["dateDesc", "Acquisition : récente"], ["dateAsc", "Acquisition : ancienne"], ["health", "À soigner d'abord"]];
  const statuses = [["collection", "En collection"], ["sold", "Vendus / offerts"], ["dead", "Décédés"], ["all", "Tous"]];
  return `${pageHeader("盆栽 · COLLECTION", "Ma collection", "Chaque arbre, une silhouette et une histoire.")}
  <div class="toolbar"><input id="tree-search" type="search" placeholder="Rechercher…" value="${esc(q)}" aria-label="Rechercher"><select id="tree-sort" aria-label="Trier par">${sorts.map(([v, l]) => `<option value="${v}" ${sortBy === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
  <div class="filter-row">${["Tous", "Extérieur", "Intérieur lumineux", "Serre froide"].map(f => `<button class="filter-chip ${filter === f ? "active" : ""}" data-filter="${f}">${f}</button>`).join("")}</div>
  <div class="filter-row">${statuses.map(([v, l]) => `<button class="filter-chip ${statusFilter === v ? "active" : ""}" data-status="${v}">${l}</button>`).join("")}</div>
  <div class="care-filter"><span>Pas de</span><select id="cf-type" aria-label="Type de soin"><option value="">— soin —</option>${REM_TYPES.map(rt => `<option value="${rt.type}" ${careType === rt.type ? "selected" : ""}>${rt.label.toLowerCase()}</option>`).join("")}</select><span>depuis</span><input id="cf-days" type="number" min="1" max="999" value="${careDays}" ${careType ? "" : "disabled"} aria-label="Nombre de jours"><span>jours</span></div>
  <div id="tree-results">${treeResults()}</div>
  <button class="fab" data-open="tree" aria-label="Ajouter un bonsaï">＋</button>`;
}
function renderJournal() {
  const events = [...db.events].sort((a, b) => b.date.localeCompare(a.date));
  return `${pageHeader("成長の記録 · MÉMOIRE", "Le journal", "Garde une trace de chaque geste et de chaque saison.")}<div class="stats"><div class="stat"><span class="symbol">✂️</span><strong>${db.events.filter(e => e.type === "Taille").length}</strong><span>Tailles</span></div><div class="stat"><span class="symbol">🌱</span><strong>${db.events.filter(e => e.type === "Fertilisation").length}</strong><span>Fertilisations</span></div><div class="stat"><span class="symbol">🪴</span><strong>${db.events.filter(e => e.type === "Rempotage").length}</strong><span>Rempotages</span></div></div><div class="section-head"><div><h2>Chronologie</h2><p>${events.length} entrée${events.length > 1 ? "s" : ""} enregistrée${events.length > 1 ? "s" : ""}</p></div><button class="text-btn" data-open="care">＋ Ajouter</button></div>${events.length ? `<div class="timeline">${events.map(eventRow).join("")}</div>` : empty("Pas encore de souvenir", "Enregistre ton premier soin pour démarrer le journal.", "Noter un soin", "care")}<button class="fab" data-open="care" aria-label="Ajouter un soin">＋</button>`;
}
function renderTasks() {
  const tasks = [...db.tasks].sort((a, b) => a.date.localeCompare(b.date)), done = tasks.filter(t => t.done).length;
  return `${pageHeader("予定 · ORGANISATION", "Interventions à venir", "Selon le rythme réglé pour chaque arbre.")}${upcomingSections()}<h3 class="subheading">Mes tâches</h3><div class="stat" style="margin-bottom:18px"><span class="symbol">🌿</span><strong>${done}/${tasks.length}</strong><span>Tâches accomplies</span><div class="progress"><span style="width:${tasks.length ? done / tasks.length * 100 : 0}%"></span></div></div><div class="section-head"><div><h2>Mon carnet</h2><p>À ton rythme, sans précipitation</p></div><button class="text-btn" data-open="task">＋ Ajouter</button></div>${tasks.length ? tasks.map(t => `<div class="task ${t.done ? "done" : ""}"><input type="checkbox" data-task="${t.id}" ${t.done ? "checked" : ""}><div class="task-main"><strong>${esc(t.title)}</strong><small>${esc(tree(t.treeId)?.name || "Tous les arbres")} · ${fmt(t.date)}</small></div><button class="icon-btn" data-task-delete="${t.id}" aria-label="Supprimer">×</button></div>`).join("") : empty("Aucune tâche prévue", "Ajoute une attention à ne pas oublier.", "Créer une tâche", "task")}<button class="fab" data-open="task" aria-label="Ajouter une tâche">＋</button>`;
}

/* ===== Fiche arbre ===== */
function tabInfos(t, { photos }) {
  const idx = Math.max(0, photos.findIndex(p => p.src === t.photo));
  return `<div class="detail-panel"><div class="detail-photo">${t.photo ? `<img src="${t.photo}" alt="${esc(t.name)}" data-zoom="${t.id}:${idx}"${frameStyle(t)}><button type="button" class="frame-btn" data-frame="${t.id}">✂︎ Recadrer</button>` : "<span>🌳</span>"}</div>
  <div class="detail-facts"><div><small>Espèce</small><strong>${esc(t.species || "Non renseignée")}</strong></div><div><small>Emplacement</small><strong>${esc(t.place || "Non renseigné")}</strong></div><div><small>Style</small><strong>${esc(t.style || "Non renseigné")}</strong></div><div><small>Statut</small><strong>${STATUS_LABEL[statusOf(t)]}</strong></div><div><small>Acquis le</small><strong>${fmt(t.date)}</strong></div><div><small>Dans le jardin</small><strong>${age(t.date)}</strong></div></div>
  <div class="detail-notes"><span class="eyebrow">NOTES PERSONNELLES</span><p>${esc(t.notes || "Aucune note pour le moment.")}</p></div>
  <div class="btn-row"><button class="btn secondary" data-edit="${t.id}">Modifier les informations</button><button class="btn secondary" data-share="${t.id}">Partager cet arbre</button></div></div>`;
}
function tabAgenda(t, { events, tasks }) {
  return `<div class="section-head"><div><h2>Historique et échéances</h2><p>Les dates de ${esc(t.name)}</p></div><button class="text-btn" data-open-task-tree="${t.id}">＋ Rappel</button></div>
  ${tasks.length ? `<h3 class="subheading">Rappels</h3>${tasks.map(x => `<div class="task ${x.done ? "done" : ""}"><input type="checkbox" data-task="${x.id}" ${x.done ? "checked" : ""}><div class="task-main"><strong>${esc(x.title)}</strong><small>${fmt(x.date)}</small></div><button class="icon-btn" data-task-delete="${x.id}" aria-label="Supprimer">×</button></div>`).join("")}` : `<div class="empty compact-empty"><strong>Aucun rappel prévu</strong><p>Ajoute une prochaine intervention à ne pas oublier.</p><button class="btn primary" data-open-task-tree="${t.id}">Créer un rappel</button></div>`}
  <h3 class="subheading">Interventions réalisées</h3>
  ${events.length ? `<div class="timeline">${events.map(eventRow).join("")}</div>` : `<p class="muted">Aucune intervention enregistrée pour cet arbre.</p>`}`;
}
function photoFig(t, p, i) {
  const sel = compareSel.includes(i);
  const img = compareMode ? `<img src="${p.src}" alt="Photo ${i + 1} de ${esc(t.name)}">` : `<img src="${p.src}" alt="Photo ${i + 1} de ${esc(t.name)}" data-zoom="${t.id}:${i}">`;
  return `<figure ${compareMode ? `data-compare="${i}"` : ""} class="${sel ? "selected" : ""}">${img}<figcaption>${fmt(p.date || today())}${sel ? ` · ${compareSel.indexOf(i) + 1}` : ""}</figcaption></figure>`;
}
function tabPhotos(t, { photos }) {
  const idx = photos.map((p, i) => ({ ...p, i }));
  const years = [...new Set(idx.map(p => (p.date || "").slice(0, 4)))].sort().reverse();
  const body = years.map(y => {
    const list = idx.filter(p => (p.date || "").slice(0, 4) === y).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return `<h3 class="subheading">${y || "Sans date"} <span class="count">${list.length}</span></h3><div class="photo-grid">${list.map(p => photoFig(t, p, p.i)).join("")}</div>`;
  }).join("");
  return `<div class="section-head"><div><h2>Évolution en images</h2><p>${photos.length} photo${photos.length > 1 ? "s" : ""} dans le carnet</p></div><div class="head-actions">${photos.length > 1 ? `<button class="text-btn" data-compare-toggle>${compareMode ? "Terminer" : "Comparer"}</button>` : ""}<button class="text-btn" data-add-photo="${t.id}">＋ Ajouter</button></div></div>
  <input id="tree-photo-add" type="file" accept="image/*" hidden>
  ${compareMode ? `<div class="compare-hint">Choisis deux photos à comparer (${compareSel.length}/2)</div>` : ""}
  ${photos.length ? body : `<div class="empty"><div class="empty-icon">写真</div><strong>Le carnet photo est vide</strong><p>Ajoute une photo pour suivre l'évolution de ton bonsaï au fil des saisons.</p><button class="btn primary" data-add-photo="${t.id}">Ajouter une photo</button></div>`}`;
}
function healthBlock(t) {
  const h = health(t);
  if (!h) return `<div class="health-card"><div class="health-score none">–</div><div><strong>Santé de l'arbre</strong><p>Active des rappels (onglet Rappels) pour calculer un indicateur à partir des soins en retard.</p></div></div>`;
  return `<div class="health-card"><div class="health-score ${h.cls}">${h.score}</div><div><strong>${h.label}</strong><p>${h.late.length ? "En retard : " + h.late.map(l => `${l.type.toLowerCase()} (${l.days} j)`).join(", ") + "." : "Tous les soins sont à jour."} Indicateur calculé à partir des retards par rapport au rythme prévu.</p></div></div>`;
}
function growthChart(points, label) {
  if (points.length < 2) return `<div class="chart-empty">Ajoute au moins deux mesures de « ${label} » pour voir la courbe.</div>`;
  const W = 320, H = 170, L = 38, R = 14, T = 14, B = 28;
  const xs = points.map(p => parse(p.date).getTime()), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const vs = points.map(p => p.v); let v0 = Math.min(...vs), v1 = Math.max(...vs);
  if (v0 === v1) { v0 -= 1; v1 += 1; }
  const padv = (v1 - v0) * 0.15; v0 = Math.max(0, v0 - padv); v1 += padv;
  const X = x => L + (x1 === x0 ? 0 : (x - x0) / (x1 - x0)) * (W - L - R), Y = v => T + (1 - (v - v0) / (v1 - v0)) * (H - T - B);
  const ticks = [v0, (v0 + v1) / 2, v1];
  const path = points.map((p, i) => `${i ? "L" : "M"}${X(parse(p.date).getTime()).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution de ${label}">
  ${ticks.map(v => `<line class="ch-grid" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="ch-txt" x="${L - 6}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${fmtNum(v)}</text>`).join("")}
  <path class="ch-line" d="${path}"/>
  ${points.map(p => `<circle class="ch-dot" cx="${X(parse(p.date).getTime()).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="3.5"/>`).join("")}
  <text class="ch-txt" x="${L}" y="${H - 8}" text-anchor="start">${fmtShort(points[0].date)}</text>
  <text class="ch-txt" x="${W - R}" y="${H - 8}" text-anchor="end">${fmtShort(last.date)}</text></svg>`;
}
const METRICS = { height: ["Hauteur", "height"], trunk: ["Tronc", "trunk"], pot: ["Pot", "pot"] };
function tabGrowth(t) {
  const ms = [...t.measures].sort((a, b) => a.date.localeCompare(b.date));
  const [mlabel, mkey] = METRICS[metric];
  const pts = ms.filter(m => m[mkey] != null).map(m => ({ date: m.date, v: m[mkey] }));
  const delta = pts.length >= 2 ? pts[pts.length - 1].v - pts[0].v : null;
  const wires = [...t.wires].sort((a, b) => b.date.localeCompare(a.date)), onWires = wires.filter(w => !w.removedDate), offWires = wires.filter(w => w.removedDate);
  return `${healthBlock(t)}
  <div class="section-head"><div><h2>Mesures</h2><p>Hauteur, tronc et pot au fil du temps</p></div></div>
  <form class="inline-form" data-form="measure"><label>Date<input type="date" name="date" value="${today()}" required></label>
   <label>Hauteur (cm)<input type="number" name="height" step="any" min="0" inputmode="decimal"></label>
   <label>Tronc (cm)<input type="number" name="trunk" step="any" min="0" inputmode="decimal"></label>
   <label>Pot (cm)<input type="number" name="pot" step="any" min="0" inputmode="decimal"></label>
   <button class="btn primary" type="submit">Ajouter la mesure</button></form>
  <div class="chart-card"><div class="filter-row">${Object.entries(METRICS).map(([k, [l]]) => `<button class="filter-chip ${metric === k ? "active" : ""}" data-measure-metric="${k}">${l}</button>`).join("")}</div>
   ${pts.length ? `<p class="chart-sum"><strong>${fmtNum(pts[pts.length - 1].v)} cm</strong>${delta != null ? ` · ${delta >= 0 ? "+" : "−"}${fmtNum(Math.abs(delta))} cm depuis le ${fmtShort(pts[0].date)}` : ""}</p>` : ""}
   ${growthChart(pts, mlabel.toLowerCase())}</div>
  ${ms.length ? `<div class="timeline">${[...ms].reverse().map(m => `<div class="event"><div class="event-icon">📏</div><div><h3>${[m.height != null ? `Hauteur ${fmtNum(m.height)} cm` : "", m.trunk != null ? `Tronc ${fmtNum(m.trunk)} cm` : "", m.pot != null ? `Pot ${fmtNum(m.pot)} cm` : ""].filter(Boolean).join(" · ")}</h3><time>${fmt(m.date)}</time> <button class="link-del" data-measure-delete="${m.id}">Supprimer</button></div></div>`).join("")}</div>` : ""}
  <div class="section-head"><div><h2>Ligatures</h2><p>Pose du fil et rappel de dépose</p></div></div>
  <form class="inline-form" data-form="wire"><label>Posé le<input type="date" name="date" value="${today()}" required></label>
   <label>Zone / branche<input type="text" name="branch" placeholder="Ex. branche haute gauche"></label>
   <label>Fil (mm)<input type="number" name="thickness" step="any" min="0" inputmode="decimal" placeholder="2"></label>
   <label>Dépose dans (sem.)<input type="number" name="weeks" min="1" max="104" value="8" required></label>
   <button class="btn primary" type="submit">Enregistrer la ligature</button></form>
  ${onWires.length ? `<h3 class="subheading">En place</h3>${onWires.map(w => { const d = daysUntil(w.removeBy); return `<div class="up-row ${d < 0 ? "late" : d === 0 ? "today" : ""}"><div class="up-top"><div class="event-icon">🧵</div><div class="up-main"><strong>${esc(w.branch || "Ligature")}${w.thickness ? ` · Ø ${fmtNum(w.thickness)} mm` : ""}</strong><small>Posé le ${fmt(w.date)} · dépose ${fmt(w.removeBy)} · ${dueLabel(d)}</small></div></div><div class="up-actions"><button class="mini-btn done-btn" data-up="done" data-tree="${t.id}" data-type="Ligature" data-wire="${w.id}">Retirée ✓</button><button class="mini-btn" data-up="snooze" data-tree="${t.id}" data-type="Ligature" data-wire="${w.id}">Reporter 1 j</button><button class="mini-btn" data-wire-delete="${w.id}">Supprimer</button></div></div>`; }).join("")}` : ""}
  ${offWires.length ? `<h3 class="subheading">Historique</h3><div class="timeline">${offWires.map(w => `<div class="event"><div class="event-icon">🧵</div><div><h3>${esc(w.branch || "Ligature")}${w.thickness ? ` · Ø ${fmtNum(w.thickness)} mm` : ""}</h3><p>Posé le ${fmt(w.date)} · retiré le ${fmt(w.removedDate)}</p> <button class="link-del" data-wire-delete="${w.id}">Supprimer</button></div></div>`).join("")}</div>` : ""}
  ${!wires.length ? `<p class="muted">Aucune ligature enregistrée.</p>` : ""}`;
}
function tabCare(t, { events }) {
  return `<div class="detail-care-summary"><div><strong>${events.length}</strong><small>Soins notés</small></div><div><strong>${events.filter(e => e.type === "Arrosage").length}</strong><small>Arrosages</small></div><div><strong>${events.filter(e => e.type === "Fertilisation").length}</strong><small>Fertilisations</small></div></div>
  <div class="section-head"><div><h2>Noter une intervention</h2><p>Un carnet dédié à ${esc(t.name)}</p></div></div>
  <div class="quick-actions detail-quick"><button class="quick" data-care="${t.id}" data-care-type="Arrosage"><span>💧</span><small>Arroser</small></button><button class="quick" data-care="${t.id}" data-care-type="Taille"><span>✂️</span><small>Tailler</small></button><button class="quick" data-care="${t.id}" data-care-type="Fertilisation"><span>🌱</span><small>Nourrir</small></button><button class="quick" data-care="${t.id}" data-care-type="Rempotage"><span>🪴</span><small>Rempoter</small></button></div>
  <div class="section-head"><div><h2>Historique des soins</h2><p>${events.length} intervention${events.length > 1 ? "s" : ""}</p></div></div>
  ${events.length ? `<div class="timeline">${events.map(eventRow).join("")}</div>` : `<div class="empty"><div class="empty-icon">盆栽</div><strong>Aucun soin enregistré</strong><p>Les interventions de ${esc(t.name)} apparaîtront ici.</p></div>`}`;
}
function tabReminders(t) {
  const ups = upcoming(t.id), cur = SEASONS.find(s => s.k === seasonKey(today()));
  const sel = t.preset || guessPreset(t) || "generic";
  return `<div class="preset-card"><div class="eyebrow">PRÉRÉGLAGE D'ESPÈCE</div><p class="muted">Rythmes indicatifs par saison (pause de l'engrais en été, arrosage espacé l'hiver…). Ajuste-les ensuite selon ton climat et ton arbre. Saison actuelle : ${cur.ic} ${cur.label}.</p>
   <div class="preset-row"><select id="preset-select" aria-label="Espèce">${presetOptions(sel)}</select><button class="btn primary" data-apply-preset="${t.id}">Appliquer</button></div></div>
  <div class="section-head"><div><h2>Rythme de soins</h2><p>Règle la fréquence pour ${esc(t.name)}</p></div></div>
  ${REM_TYPES.map(rt => remCard(t, rt)).join("")}
  <div class="section-head"><div><h2>Prochaines interventions</h2><p>Calculées depuis le dernier soin noté</p></div></div>
  ${ups.length ? ups.map(u => upRow(u, false)).join("") : `<p class="muted">Active un rappel ci-dessus pour voir les échéances de cet arbre. Quand tu notes un soin, le compte à rebours repart tout seul.</p>`}`;
}
function renderTreeDetail() {
  const t = tree(selectedTreeId); if (!t) { page = "collection"; return renderCollection(); }
  const ctx = {
    events: db.events.filter(e => e.treeId === t.id).sort((a, b) => b.date.localeCompare(a.date)),
    tasks: db.tasks.filter(x => x.treeId === t.id).sort((a, b) => a.date.localeCompare(b.date)),
    photos: treePhotos(t)
  };
  const tabs = [["infos", "Infos"], ["calendrier", "Agenda"], ["photos", "Photos"], ["croissance", "Croissance"], ["soins", "Soins"], ["rappels", "Rappels"]];
  const views = { infos: tabInfos, calendrier: tabAgenda, photos: tabPhotos, croissance: tabGrowth, soins: tabCare, rappels: tabReminders };
  return `${pageHeader("盆栽 · CARNET INDIVIDUEL", esc(t.name), `${esc(t.species || "Espèce non renseignée")} · ${esc(t.place || "")}`)}
  <button class="back-link" data-back-collection>← Retour à la collection</button>
  <div class="detail-tabs">${tabs.map(([id, label]) => `<button class="detail-tab ${detailTab === id ? "active" : ""}" data-detail-tab="${id}">${label}</button>`).join("")}</div>
  ${(views[detailTab] || tabCare)(t, ctx)}`;
}
function render() {
  $("#view").innerHTML = ({ home: renderHome, collection: renderCollection, journal: renderJournal, tasks: renderTasks, detail: renderTreeDetail })[page]();
  $$(".tab").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  const n = upcoming().filter(u => u.days <= 0).length, tb = $('.tab[data-page="tasks"]');
  tb.querySelector(".badge")?.remove();
  if (n) tb.insertAdjacentHTML("beforeend", `<i class="badge">${n}</i>`);
  const a = $(".detail-tab.active");
  if (a) { const c = a.parentElement; c.scrollLeft = a.offsetLeft - (c.clientWidth - a.offsetWidth) / 2; }
  if (page === "home") fillWeatherSlot();
}

/* ===== Dialogues ===== */
function openTree(id) {
  const t = id ? tree(id) : null;
  $("#tree-form").reset();
  $("#tree-id").value = t?.id || "";
  $("#tree-modal-title").textContent = t ? "Modifier l'arbre" : "Ajouter un bonsaï";
  $("#tree-name").value = t?.name || "";
  $("#tree-species").value = t?.species || "";
  $("#tree-date").value = t?.date || today();
  $("#tree-place").value = t?.place || "Extérieur";
  $("#tree-style").value = t?.style || "";
  $("#tree-status").value = t ? statusOf(t) : "collection";
  $("#tree-notes").value = t?.notes || "";
  $("#tree-photo").value = "";
  $("#tree-preset-label").hidden = !!t; // pour un arbre existant, le rythme se règle dans l'onglet Rappels
  $("#tree-preset").innerHTML = `<option value="auto">Automatique (selon l'espèce)</option><option value="none">Aucun pour l'instant</option>` + presetOptions("");
  $("#tree-preset").value = "auto"; updateAutoPreset();
  $("#tree-dialog").showModal();
}
function updateAutoPreset() {
  const o = $("#tree-preset option[value=auto]"); if (!o) return;
  const k = guessPreset({ species: $("#tree-species").value, name: $("#tree-name").value });
  o.textContent = k ? `Automatique : ${PRESETS[k].label}` : "Automatique (espèce non reconnue)";
}
$("#tree-species").addEventListener("input", updateAutoPreset);
$("#tree-name").addEventListener("input", updateAutoPreset);
function openCare(treeId, type) {
  $("#care-form").reset();
  $("#care-tree").innerHTML = db.trees.filter(t => isActive(t) || t.id === treeId).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("");
  if (treeId) $("#care-tree").value = treeId;
  $("#care-type").value = type || "Arrosage";
  $("#care-date").value = today();
  $("#fertilizer-fields").hidden = $("#care-type").value !== "Fertilisation";
  $("#fertilizer-kind").value = "Liquide";
  $("#care-product").value = ""; $("#care-amount").value = ""; $("#care-next-date").value = "";
  $("#care-dialog").showModal();
}
function openTask(treeId = "") {
  $("#task-form").reset();
  $("#task-tree").innerHTML = '<option value="">Tous les arbres</option>' + activeTrees().map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("");
  $("#task-date").value = today();
  if (treeId) $("#task-tree").value = treeId;
  $("#task-dialog").showModal();
}
function openCompare() {
  const t = tree(selectedTreeId); if (!t) return;
  const ph = treePhotos(t), [a, b] = compareSel.map(i => ph[i]).sort((x, y) => (x.date || "").localeCompare(y.date || ""));
  $("#cmp-a").src = a.src; $("#cmp-b").src = b.src;
  $("#cmp-a-cap").textContent = `Avant · ${fmt(a.date)}`; $("#cmp-b-cap").textContent = `Après · ${fmt(b.date)}`;
  const n = Math.abs(daysBetween(a.date || today(), b.date || today()));
  $("#cmp-delta").textContent = n ? `${n} jour${n > 1 ? "s" : ""} d'écart` : "Même jour";
  $("#compare").showModal();
}

/* ===== Partage d'un arbre ===== */
async function shareTree(id) {
  const t = tree(id); if (!t) return;
  const payload = { format: "bonsai-kevin-tree", version: 1, exportedAt: new Date().toISOString(), tree: t, events: db.events.filter(e => e.treeId === id), tasks: db.tasks.filter(x => x.treeId === id) };
  const slug = norm(t.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "arbre";
  const json = JSON.stringify(payload), name = `bonsai-${slug}.json`;
  try {
    const file = new File([json], name, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: t.name, text: `Carnet de ${t.name}` }); return; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
  toast("Fichier de l'arbre exporté");
}
function importTree(data) {
  if (!data || data.format !== "bonsai-kevin-tree" || !data.tree || !data.tree.name) throw Error("format");
  const nid = uid();
  const t = { ...data.tree, id: nid, created: Date.now(), status: data.tree.status || "collection" };
  const events = (Array.isArray(data.events) ? data.events : []).map(e => ({ ...e, id: uid(), treeId: nid }));
  const tasks = (Array.isArray(data.tasks) ? data.tasks : []).map(x => ({ ...x, id: uid(), treeId: nid }));
  db.trees.unshift(t); db.events.push(...events); db.tasks.push(...tasks);
  normalize(db);
  return t;
}

/* ===== Événements ===== */
document.addEventListener("click", e => {
  const card = e.target.closest("[data-tree-open]");
  if (card && !e.target.closest("button,[data-zoom]")) { selectedTreeId = card.dataset.treeOpen; detailTab = "soins"; page = "detail"; render(); }
});
document.addEventListener("click", e => {
  const fig = e.target.closest("[data-compare]");
  if (fig) {
    const i = +fig.dataset.compare;
    compareSel = compareSel.includes(i) ? compareSel.filter(x => x !== i) : [...compareSel, i];
    if (compareSel.length === 2) { openCompare(); compareSel = []; compareMode = false; }
    render(); return;
  }
  const z = e.target.closest("[data-zoom]");
  if (z) { const [zid, zi] = z.dataset.zoom.split(":"); const zt = tree(zid); if (zt) openViewer(treePhotos(zt), +zi); return; }
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.viewer) { if (d.viewer === "close") $("#viewer").close(); else if (d.viewer === "prev") vShow(V.i - 1); else if (d.viewer === "next") vShow(V.i + 1); else if (d.viewer === "in") vZoom(1.5, 0, 0); else if (d.viewer === "out") vZoom(1 / 1.5, 0, 0); return; }
  if (b.hasAttribute("data-compare-close")) { $("#compare").close(); return; }
  if (d.up) { handleUp(d.up, d); return; }
  if (d.bulk) { bulkDone(d.bulk); return; }
  if (d.page) { page = d.page; render(); return; }
  if (d.treeOpen) { selectedTreeId = d.treeOpen; detailTab = "soins"; page = "detail"; render(); return; }
  if (d.detailTab) { detailTab = d.detailTab; compareMode = false; compareSel = []; render(); return; }
  if (b.hasAttribute("data-back-collection")) { page = "collection"; render(); return; }
  if (d.openTaskTree) { openTask(d.openTaskTree); return; }
  if (d.frame) { openFrame(d.frame); return; }
  if (d.addPhoto) { $("#tree-photo-add").click(); return; }
  if (b.hasAttribute("data-compare-toggle")) { compareMode = !compareMode; compareSel = []; render(); return; }
  if (d.applyPreset) { const t = tree(d.applyPreset); if (t) applyPreset(t, $("#preset-select").value); return; }
  if (d.share) { shareTree(d.share); return; }
  if (d.measureMetric) { metric = d.measureMetric; render(); return; }
  if (d.measureDelete) { const t = tree(selectedTreeId); if (t && confirm("Supprimer cette mesure ?")) { t.measures = t.measures.filter(m => m.id !== d.measureDelete); save(); render(); } return; }
  if (d.wireDelete) { const t = tree(selectedTreeId); if (t && confirm("Supprimer cette ligature ?")) { t.wires = t.wires.filter(w => w.id !== d.wireDelete); save(); render(); } return; }
  if (d.open === "tree") { openTree(); return; } if (d.open === "care") { openCare(); return; } if (d.open === "task") { openTask(); return; }
  if (d.close) { $("#" + d.close).close(); return; }
  if (d.quick) { openCare(null, d.quick); return; }
  if (d.care) { openCare(d.care, d.careType || "Arrosage"); return; }
  if (d.edit) { openTree(d.edit); return; }
  if (d.delete) { const t = tree(d.delete); if (confirm(`Supprimer ${t.name} et son historique ?`)) { db.trees = db.trees.filter(x => x.id !== t.id); db.events = db.events.filter(x => x.treeId !== t.id); db.tasks = db.tasks.filter(x => x.treeId !== t.id); save(); render(); toast("Arbre supprimé"); } return; }
  if (d.filter) { filter = d.filter; render(); return; }
  if (d.status) { statusFilter = d.status; render(); return; }
  if (d.taskDelete) { db.tasks = db.tasks.filter(t => t.id !== d.taskDelete); save(); render(); toast("Tâche supprimée"); return; }
});
document.addEventListener("input", e => {
  if (e.target.id === "tree-search") { q = e.target.value; refreshResults(); }
});
document.addEventListener("change", e => {
  const el = e.target, d = el.dataset;
  if (d.task) { const t = db.tasks.find(x => x.id === d.task); if (t) { t.done = el.checked; save(); render(); } }
  if (d.taskDelete) { db.tasks = db.tasks.filter(t => t.id !== d.taskDelete); save(); render(); }
  if (d.remOn) setRem(d.remOn, { on: el.checked });
  if (d.remEvery) setRem(d.remEvery, { every: Math.max(1, Math.min(99, parseInt(el.value) || 1)) });
  if (d.remUnit) setRem(d.remUnit, { unit: el.value });
  if (d.remSeasonal) setRem(d.remSeasonal, { seasonal: el.checked });
  if (d.remSev) { const [ty, k] = d.remSev.split(":"); setSeason(ty, k, { every: Math.max(1, Math.min(99, parseInt(el.value) || 1)) }); }
  if (d.remSoff) { const [ty, k] = d.remSoff.split(":"); setSeason(ty, k, { off: el.checked }); }
  if (el.id === "tree-sort") { sortBy = el.value; refreshResults(); }
  if (el.id === "cf-type") { careType = el.value; $("#cf-days").disabled = !careType; refreshResults(); }
  if (el.id === "cf-days") { careDays = Math.max(1, parseInt(el.value) || 60); el.value = careDays; refreshResults(); }
});
document.addEventListener("submit", e => {
  const f = e.target.closest("form[data-form]"); if (!f) return;
  e.preventDefault();
  const t = tree(selectedTreeId); if (!t) return;
  const fd = new FormData(f);
  const num = k => { const v = parseFloat(String(fd.get(k) || "").replace(",", ".")); return isFinite(v) && v > 0 ? v : null; };
  if (f.dataset.form === "measure") {
    const m = { id: uid(), date: fd.get("date") || today(), height: num("height"), trunk: num("trunk"), pot: num("pot") };
    if (m.height == null && m.trunk == null && m.pot == null) { toast("Renseigne au moins une mesure"); return; }
    t.measures.push(m); save(); render(); toast("Mesure ajoutée");
  } else if (f.dataset.form === "wire") {
    const date = fd.get("date") || today(), weeks = Math.max(1, parseInt(fd.get("weeks")) || 8);
    t.wires.push({ id: uid(), date, branch: String(fd.get("branch") || "").trim(), thickness: num("thickness"), weeks, removeBy: addDays(date, weeks * 7), removedDate: null });
    save(); render(); toast("Ligature enregistrée");
  }
});
$("#tree-form").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("#tree-id").value, old = tree(id);
  let photo = old?.photo || "";
  const file = $("#tree-photo").files[0];
  if (file) photo = await readImage(file);
  const t = {
    ...(old || {}), id: id || uid(), name: $("#tree-name").value.trim(), species: $("#tree-species").value.trim(),
    date: $("#tree-date").value, place: $("#tree-place").value, style: $("#tree-style").value.trim(), status: $("#tree-status").value,
    notes: $("#tree-notes").value.trim(), photo, photos: old?.photos || [], reminders: old?.reminders || {},
    measures: old?.measures || [], wires: old?.wires || [], created: old?.created || Date.now()
  };
  let presetKey = null;
  if (!old) { const c = $("#tree-preset").value; presetKey = c === "auto" ? guessPreset(t) : c === "none" ? null : c; if (presetKey && !PRESETS[presetKey]) presetKey = null; }
  if (old) db.trees = db.trees.map(x => x.id === id ? t : x); else db.trees.unshift(t);
  if (presetKey) applyPreset(t, presetKey, true); // enregistre et redessine
  save(); $("#tree-dialog").close(); render();
  toast(old ? "Arbre mis à jour" : presetKey ? `Bienvenue dans le jardin · rythme « ${PRESETS[presetKey].label} » appliqué` : "Bienvenue dans le jardin");
});
$("#care-form").addEventListener("submit", e => {
  e.preventDefault();
  const type = $("#care-type").value, tid = $("#care-tree").value;
  const event = { id: uid(), treeId: tid, type, date: $("#care-date").value, note: $("#care-note").value.trim() };
  if (type === "Fertilisation") {
    event.fertilizerKind = $("#fertilizer-kind").value; event.product = $("#care-product").value.trim(); event.amount = $("#care-amount").value.trim(); event.nextDate = $("#care-next-date").value;
    if (event.nextDate) db.tasks.push({ id: uid(), title: `Fertilisation (${event.fertilizerKind.toLowerCase()})${event.product ? " · " + event.product : ""}`, treeId: tid, date: event.nextDate, done: false });
  }
  db.events.unshift(event);
  const r = tree(tid)?.reminders?.[type]; if (r) delete r.postponeTo;
  save(); $("#care-dialog").close(); render(); toast("Soin ajouté au carnet de l'arbre");
});
$("#task-form").addEventListener("submit", e => { e.preventDefault(); db.tasks.push({ id: uid(), title: $("#task-title").value.trim(), treeId: $("#task-tree").value, date: $("#task-date").value, done: false }); save(); $("#task-dialog").close(); render(); toast("Tâche ajoutée"); });
$("#care-type").addEventListener("change", () => { $("#fertilizer-fields").hidden = $("#care-type").value !== "Fertilisation"; });
$("#fertilizer-kind").addEventListener("change", () => { $("#care-amount-label").textContent = $("#fertilizer-kind").value === "Liquide" ? "Dosage / quantité" : "Quantité de granulés ou boulettes"; });
document.addEventListener("change", async e => {
  if (e.target.id !== "tree-photo-add") return;
  const file = e.target.files[0]; if (!file) return;
  const t = tree(selectedTreeId); if (!t) return;
  const src = await readImage(file);
  t.photos = t.photos || []; t.photos.unshift({ src, date: today() });
  if (!t.photo) t.photo = src;
  if (save()) { render(); toast("Photo ajoutée au carnet"); } else { t.photos.shift(); if (t.photo === src) t.photo = ""; render(); }
});
$("#open-settings").addEventListener("click", () => {
  updatePushUI(); updateBackupUI(); updateWeatherUI();
  $("#settings-dialog").showModal();
  const u = pushCfg().url; if (u) fetchPushKey(u).catch(() => {});
});
$("#export-data").addEventListener("click", () => { const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bonsai-de-kevin-sauvegarde.json"; a.click(); URL.revokeObjectURL(a.href); toast("Sauvegarde exportée"); });
$("#import-data").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data.trees) || !Array.isArray(data.events) || !Array.isArray(data.tasks)) throw Error();
    db = normalize(data); save(); render(); $("#settings-dialog").close(); toast("Sauvegarde importée");
  } catch { alert("Fichier de sauvegarde invalide."); }
  e.target.value = "";
});
$("#import-tree").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const t = importTree(JSON.parse(await f.text())); save(); render(); $("#settings-dialog").close(); toast(`« ${t.name} » ajouté à ta collection`); }
  catch { alert("Ce fichier n'est pas un arbre partagé valide."); }
  e.target.value = "";
});
$("#reset-data").addEventListener("click", () => { if (confirm("Effacer toutes les données de ce jardin ? Cette action est irréversible.")) { db = normalize({ trees: [], events: [], tasks: [] }); save(); render(); $("#settings-dialog").close(); toast("Jardin réinitialisé"); } });

/* ===== Notifications push (service gratuit Cloudflare — voir NOTIFICATIONS.md) ===== */
const PUSH_KEY = "bonsai-kevin-push";
function pushCfg() { try { return JSON.parse(localStorage.getItem(PUSH_KEY)) || {}; } catch { return {}; } }
function setPushCfg(c) { try { localStorage.setItem(PUSH_KEY, JSON.stringify(c)); } catch {} }
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && location.protocol.startsWith("http");
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function b64uToBytes(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
const isServiceUrl = u => /^https:\/\/[^/\s]+/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u);
const pushKeyCache = {};
async function fetchPushKey(url) {
  if (pushKeyCache[url]) return pushKeyCache[url];
  const r = await fetch(url + "/vapid");
  if (!r.ok) throw Error("HTTP " + r.status);
  const j = await r.json();
  if (!j.publicKey) throw Error("clé absente");
  return (pushKeyCache[url] = j.publicKey);
}
function pushItems() {
  const limit = addDays(today(), 60);
  const care = upcoming().filter(u => u.date <= limit).map(u => ({ i: icon(u.type), v: u.kind === "wire" ? "Déposer le fil" : u.rt.verb, n: u.tree.name, d: u.date }));
  const tasks = db.tasks.filter(t => !t.done && t.date && t.date <= limit).map(t => ({ i: "🌿", v: t.title, n: tree(t.treeId)?.name || "", d: t.date }));
  return care.concat(tasks).slice(0, 200);
}
let pushTimer, lastPushBody = "";
function schedulePushSync() {
  const c = pushCfg(); if (!c.enabled || !c.url) return;
  clearTimeout(pushTimer); pushTimer = setTimeout(() => syncPush(false), 1500);
}
async function syncPush(force) {
  const c = pushCfg(); if (!c.enabled || !c.url || !pushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (!sub) return false;
    const body = JSON.stringify({ subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, hour: c.hour ?? 9, items: pushItems(), wx: wxPayload() });
    if (!force && body === lastPushBody) return true;
    const r = await fetch(c.url + "/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (!r.ok) throw Error("HTTP " + r.status);
    lastPushBody = body; return true;
  } catch { return false; }
}
function updatePushUI() {
  const c = pushCfg(), el = $("#push-status"); if (!el) return;
  if (c.url) $("#push-url").value = c.url;
  $("#push-hour").value = String(c.hour ?? 9);
  let t;
  if (!pushSupported()) t = "Ce navigateur ne gère pas les notifications push." + (isIOS() ? " Sur iPhone : iOS 16.4 ou plus, et app ajoutée à l'écran d'accueil." : "");
  else if (c.enabled && Notification.permission === "granted") t = `✅ Activées — un récapitulatif chaque jour à ${c.hour ?? 9} h`;
  else if (Notification.permission === "denied") t = "Notifications bloquées dans les réglages de l'appareil : autorise-les pour cette app.";
  else t = "Pas encore activées." + (isIOS() && !isStandalone() ? " Ajoute d'abord l'app à l'écran d'accueil." : "");
  el.textContent = t;
  $("#push-test").hidden = !c.enabled; $("#push-disable").hidden = !c.enabled;
}
async function enablePush() {
  const url = ($("#push-url").value || "").trim().replace(/\/+$/, "");
  const hour = parseInt($("#push-hour").value) || 9;
  if (!isServiceUrl(url)) { alert("Colle l'adresse de ton service de notifications (elle commence par https://). Le guide NOTIFICATIONS.md explique comment l'obtenir."); return; }
  if (!pushSupported()) { alert("Ce navigateur ne gère pas les notifications push." + (isIOS() ? " Sur iPhone, il faut iOS 16.4 ou plus et l'app ajoutée à l'écran d'accueil." : "")); return; }
  if (isIOS() && !isStandalone()) { alert("Sur iPhone, ajoute d'abord l'app à l'écran d'accueil (bouton Partager → « Sur l'écran d'accueil »), puis ouvre-la depuis son icône et réessaie."); return; }
  const permission = Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission(); // à appeler dans le geste de l'utilisateur
  try {
    if ((await permission) !== "granted") { alert("Les notifications n'ont pas été autorisées. Tu peux les autoriser dans les réglages de l'appareil, pour cette app."); updatePushUI(); return; }
    const key = await fetchPushKey(url), reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && pushCfg().key && pushCfg().key !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
    setPushCfg({ url, hour, key, endpoint: sub.endpoint, enabled: true });
    const ok = await syncPush(true);
    updatePushUI();
    toast(ok ? "Notifications activées" : "Activées, mais la synchronisation a échoué : réessaie");
  } catch (e) { alert("Activation impossible : " + ((e && e.message) || e) + "\n\nVérifie l'adresse du service (voir NOTIFICATIONS.md)."); }
}
async function disablePush() {
  const c = pushCfg();
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    const endpoint = (sub && sub.endpoint) || c.endpoint;
    if (endpoint && c.url) fetch(c.url + "/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint }) }).catch(() => {});
    if (sub) await sub.unsubscribe();
  } catch {}
  setPushCfg({ ...c, enabled: false }); lastPushBody = ""; updatePushUI(); toast("Notifications désactivées");
}
async function testPush() {
  const c = pushCfg(); if (!c.enabled) { alert("Active d'abord les notifications."); return; }
  try {
    await syncPush(true);
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    const r = await fetch(c.url + "/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    const j = await r.json().catch(() => ({}));
    if (j.ok) toast("Notification envoyée : elle arrive dans quelques secondes");
    else alert("Échec de l'envoi (code " + (j.status || r.status) + ") : " + (j.detail || j.error || "erreur inconnue"));
  } catch (e) { alert("Impossible de joindre le service : " + ((e && e.message) || e)); }
}
$("#push-enable").addEventListener("click", enablePush);
$("#push-disable").addEventListener("click", disablePush);
$("#push-test").addEventListener("click", testPush);
$("#push-url").addEventListener("change", e => { const u = e.target.value.trim().replace(/\/+$/, ""); if (isServiceUrl(u)) fetchPushKey(u).catch(() => {}); });
$("#push-hour").addEventListener("change", e => { const c = pushCfg(); if (c.enabled) { setPushCfg({ ...c, hour: parseInt(e.target.value) || 9 }); syncPush(true); updatePushUI(); } });

/* ===== Visionneuse photo (zoom) ===== */
const V = { list: [], i: 0, s: 1, x: 0, y: 0, pts: new Map(), d0: 0, s0: 1, lastTap: 0, moved: false, sx: 0 };
function vApply() { const st = $("#viewer-stage"), mx = st.clientWidth * (V.s - 1) / 2, my = st.clientHeight * (V.s - 1) / 2; V.x = Math.max(-mx, Math.min(mx, V.x)); V.y = Math.max(-my, Math.min(my, V.y)); $("#viewer-img").style.transform = `translate(${V.x}px,${V.y}px) scale(${V.s})`; st.style.cursor = V.s > 1 ? "grab" : "zoom-in"; }
function vReset() { V.s = 1; V.x = 0; V.y = 0; vApply(); }
function vShow(i) { V.i = (i + V.list.length) % V.list.length; const p = V.list[V.i]; $("#viewer-img").src = p.src; $("#viewer-caption").textContent = `${fmt(p.date)} · ${V.i + 1}/${V.list.length}`; $$(".viewer-nav").forEach(b => b.hidden = V.list.length < 2); vReset(); }
function openViewer(list, i) { if (!list.length) return; V.list = list; $("#viewer").showModal(); vShow(i || 0); }
function vZoom(f, fx, fy) { const ns = Math.min(6, Math.max(1, V.s * f)), r = ns / V.s; V.x = fx - (fx - V.x) * r; V.y = fy - (fy - V.y) * r; V.s = ns; if (ns === 1) { V.x = 0; V.y = 0; } vApply(); }
function vFocal(cx, cy) { const r = $("#viewer-stage").getBoundingClientRect(); return [cx - (r.left + r.width / 2), cy - (r.top + r.height / 2)]; }
(() => {
  const st = $("#viewer-stage");
  st.addEventListener("pointerdown", e => { st.setPointerCapture(e.pointerId); V.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (V.pts.size === 1) { V.moved = false; V.sx = e.clientX; } if (V.pts.size === 2) { const [a, b] = [...V.pts.values()]; V.d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; V.s0 = V.s; V.moved = true; } });
  st.addEventListener("pointermove", e => {
    const p = V.pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (V.pts.size === 2) { const [a, b] = [...V.pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const [fx, fy] = vFocal((a.x + b.x) / 2, (a.y + b.y) / 2); vZoom((V.s0 * d / V.d0) / V.s, fx, fy); }
    else { if (Math.abs(e.clientX - V.sx) > 6 || Math.abs(dy) > 2) V.moved = true; if (V.s > 1) { V.x += dx; V.y += dy; vApply(); } }
  });
  const end = e => {
    if (!V.pts.has(e.pointerId)) return;
    const wasOne = V.pts.size === 1; V.pts.delete(e.pointerId); if (!wasOne) return;
    const dx = e.clientX - V.sx;
    if (V.s === 1 && Math.abs(dx) > 60 && V.list.length > 1) { vShow(V.i + (dx < 0 ? 1 : -1)); return; }
    if (!V.moved) { const now = Date.now(); if (now - V.lastTap < 300) { V.lastTap = 0; const [fx, fy] = vFocal(e.clientX, e.clientY); V.s > 1 ? vReset() : vZoom(2.5, fx, fy); } else V.lastTap = now; }
  };
  st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end);
  st.addEventListener("wheel", e => { e.preventDefault(); const [fx, fy] = vFocal(e.clientX, e.clientY); vZoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, fx, fy); }, { passive: false });
  $("#viewer").addEventListener("keydown", e => { if (e.key === "ArrowLeft") vShow(V.i - 1); if (e.key === "ArrowRight") vShow(V.i + 1); if (e.key === "+") vZoom(1.5, 0, 0); if (e.key === "-") vZoom(1 / 1.5, 0, 0); });
})();

/* ===== Sauvegarde automatique (même service Cloudflare : une copie par code, remplacée à chaque envoi) ===== */
const BK_KEY = "bonsai-kevin-backup";
const BK_MAX = 24 * 1024 * 1024;
function bkCfg() { try { return JSON.parse(localStorage.getItem(BK_KEY)) || {}; } catch { return {}; } }
function setBkCfg(c) { try { localStorage.setItem(BK_KEY, JSON.stringify(c)); } catch {} }
const bkValidCode = c => /^[A-Za-z0-9]{24,64}$/.test(c);
function bkNewCode() { const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(32)); return Array.from(r, x => abc[x % abc.length]).join(""); }
const bkDate = iso => { try { return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
let bkTimer, bkDirty = false, bkBusy = false;
function scheduleBackup() {
  const c = bkCfg(); if (!c.enabled || !c.url || !c.code) return;
  bkDirty = true; clearTimeout(bkTimer); bkTimer = setTimeout(() => runBackup(false), 20000);
}
async function runBackup(manual) {
  const c = bkCfg(); if (!c.enabled || !c.url || !bkValidCode(c.code) || bkBusy) return false;
  const body = JSON.stringify(db);
  if (body.length > BK_MAX) { if (manual) alert("Tes données dépassent 24 Mo (surtout à cause des photos) : la sauvegarde automatique ne peut pas les envoyer. Exporte-les à la main."); return false; }
  bkBusy = true;
  try {
    const r = await fetch(c.url + "/backup", { method: "PUT", headers: { "Content-Type": "application/json", "X-Backup-Code": c.code }, body });
    if (!r.ok) throw Error("HTTP " + r.status);
    const j = await r.json(); bkDirty = false;
    setBkCfg({ ...bkCfg(), last: j.ts, size: j.size, error: "" });
    if (manual) toast("Sauvegarde envoyée ✓");
    return true;
  } catch (e) { setBkCfg({ ...bkCfg(), error: "Dernier envoi impossible" }); if (manual) alert("Impossible d'envoyer la sauvegarde. Vérifie l'adresse du service et ta connexion."); return false; }
  finally { bkBusy = false; updateBackupUI(); }
}
function updateBackupUI() {
  const c = bkCfg(), el = $("#bk-status"); if (!el) return;
  if (c.url) $("#bk-url").value = c.url;
  if (c.code) $("#bk-code").value = c.code;
  let t;
  if (c.enabled) t = c.last ? `✅ Active — dernière copie le ${bkDate(c.last)} (${(c.size / 1024 / 1024 >= 1 ? (c.size / 1024 / 1024).toFixed(1) + " Mo" : Math.max(1, Math.round(c.size / 1024)) + " Ko")})` : "Active — première copie en cours…";
  else t = "Pas encore activée. Une copie de tes données est envoyée à ton service quelques secondes après chaque modification, et remplace la précédente.";
  if (c.enabled && c.error) t += " — " + c.error;
  el.textContent = t;
  $("#bk-enable").hidden = !!c.enabled; $("#bk-now").hidden = !c.enabled; $("#bk-disable").hidden = !c.enabled;
}
$("#bk-enable").addEventListener("click", async () => {
  const url = ($("#bk-url").value || "").trim().replace(/\/+$/, "");
  let code = ($("#bk-code").value || "").trim();
  if (!isServiceUrl(url)) { alert("Colle l'adresse de ton service (elle commence par https://)."); return; }
  const given = !!code;
  if (!code) code = bkNewCode();
  if (!bkValidCode(code)) { alert("Ce code n'est pas valide (24 à 64 lettres et chiffres). Laisse le champ vide pour en créer un."); return; }
  if (given) { // un code déjà utilisé : ne pas écraser une sauvegarde existante sans prévenir
    try {
      const r = await fetch(url + "/restore", { method: "POST", headers: { "X-Backup-Code": code } });
      if (r.ok && !confirm("Une sauvegarde existe déjà avec ce code.\n\nLa remplacer par les données de cet appareil ? Pour la récupérer à la place, annule puis touche « Restaurer ma sauvegarde ».")) return;
    } catch {}
  }
  setBkCfg({ url, code, enabled: true }); $("#bk-code").value = code; updateBackupUI();
  if (await runBackup(true)) alert("Sauvegarde automatique activée.\n\nNote bien ton code, il sert à tout restaurer si tu réinstalles l'app :\n\n" + code);
});
$("#bk-now").addEventListener("click", () => runBackup(true));
$("#bk-disable").addEventListener("click", async () => {
  const c = bkCfg();
  if (confirm("Supprimer aussi la copie stockée en ligne ?\n\nOK : on la supprime. Annuler : on la garde, mais elle ne sera plus mise à jour.")) {
    try { await fetch(c.url + "/backup", { method: "DELETE", headers: { "X-Backup-Code": c.code } }); } catch {}
  }
  setBkCfg({ ...c, enabled: false }); updateBackupUI(); toast("Sauvegarde automatique désactivée");
});
$("#bk-restore").addEventListener("click", async () => {
  const url = ($("#bk-url").value || "").trim().replace(/\/+$/, ""), code = ($("#bk-code").value || "").trim();
  if (!isServiceUrl(url) || !bkValidCode(code)) { alert("Pour restaurer, remplis l'adresse du service et ton code de sauvegarde."); return; }
  try {
    const r = await fetch(url + "/restore", { method: "POST", headers: { "X-Backup-Code": code } });
    if (r.status === 404) { alert("Aucune sauvegarde trouvée pour ce code."); return; }
    if (!r.ok) throw Error();
    const ts = r.headers.get("X-Backup-Ts"), data = JSON.parse(await r.text());
    if (!Array.isArray(data.trees) || !Array.isArray(data.events) || !Array.isArray(data.tasks)) throw Error();
    if (!confirm(`Remplacer les données de cet appareil par la sauvegarde${ts ? " du " + bkDate(ts) : ""} (${data.trees.length} arbre${data.trees.length > 1 ? "s" : ""}) ?`)) return;
    db = normalize(data); setBkCfg({ url, code, enabled: true, last: ts || undefined, size: JSON.stringify(data).length });
    save(); render(); updateBackupUI(); toast("Sauvegarde restaurée ✓");
  } catch { alert("Impossible de restaurer : vérifie l'adresse, le code et ta connexion."); }
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && bkDirty) runBackup(false); });

/* ===== Recadrage de la photo de présentation ===== */
let FR = null;
function frameApply() {
  const st = `object-position:${FR.x}% ${FR.y}%;transform-origin:${FR.x}% ${FR.y}%;transform:scale(${FR.z})`;
  $$("#frame-dialog .frame-prev img").forEach(i => i.setAttribute("style", st));
}
function openFrame(id) {
  const t = tree(id); if (!t || !t.photo) return;
  const f = t.frame || {}; FR = { id, x: Number.isFinite(+f.x) ? +f.x : 50, y: Number.isFinite(+f.y) ? +f.y : 50, z: Number.isFinite(+f.z) ? +f.z : 1 };
  $$("#frame-dialog .frame-prev img").forEach(i => { i.src = t.photo; });
  $("#frame-x").value = FR.x; $("#frame-y").value = FR.y; $("#frame-z").value = Math.round(FR.z * 100);
  frameApply(); $("#frame-dialog").showModal();
}
["#frame-x", "#frame-y", "#frame-z"].forEach(s => $(s).addEventListener("input", () => { FR.x = +$("#frame-x").value; FR.y = +$("#frame-y").value; FR.z = +$("#frame-z").value / 100; frameApply(); }));
$("#frame-reset").addEventListener("click", () => { FR.x = 50; FR.y = 50; FR.z = 1; $("#frame-x").value = 50; $("#frame-y").value = 50; $("#frame-z").value = 100; frameApply(); });
$("#frame-save").addEventListener("click", () => {
  const t = FR && tree(FR.id); if (!t) return;
  if (FR.x === 50 && FR.y === 50 && FR.z === 1) delete t.frame; else t.frame = { x: FR.x, y: FR.y, z: Math.round(FR.z * 100) / 100 };
  save(); $("#frame-dialog").close(); render(); toast("Cadrage enregistré");
});

/* ===== Alerte météo (prévisions Open-Meteo : gratuit, sans clé) ===== */
const WX_KEY = "bonsai-kevin-weather";
const WX_HARD = -5;
function wxCfg() { try { return JSON.parse(localStorage.getItem(WX_KEY)) || {}; } catch { return {}; } }
function setWxCfg(c) { try { localStorage.setItem(WX_KEY, JSON.stringify(c)); } catch {} }
function treeFragile(t) { const k = t.preset || guessPreset(t), p = PRESETS[k]; return !!p && (p.g === "Intérieur et tropicales" || k === "citrus"); }
function wxTrees() { return activeTrees().filter(t => t.place === "Extérieur" || t.place === "Serre froide").map(t => ({ n: t.name, f: treeFragile(t) ? 1 : 0, s: t.place === "Serre froide" ? 1 : 0 })); }
function wxPayload() { const c = wxCfg(); return c.on && Number.isFinite(c.lat) ? { lat: c.lat, lon: c.lon, gel: c.gel ?? 2, chaleur: c.chaleur ?? 32, trees: wxTrees() } : null; }
const wxDeg = n => `${Math.round(n)} °C`;
const wxNames = arr => { const u = [...new Set(arr)]; return u.length > 5 ? u.slice(0, 5).join(", ") + "…" : u.join(", "); };
function weatherAlerts(days, c, trees) {
  const out = []; if (!days || !days.length || !trees.length) return out;
  const night = (days[1] || days[0]).min, hot = Math.max(days[0].max, days[1] ? days[1].max : -99), hotDay = days[0].max >= c.chaleur ? "aujourd'hui" : "demain";
  if (night <= WX_HARD) out.push(`🥶 Gel fort cette nuit (${wxDeg(night)}) : protège tous tes arbres d'extérieur (voile d'hivernage, pots contre un mur ou à l'abri, paillage sur le substrat).`);
  else { const f = trees.filter(t => t.f && night <= c.gel - (t.s ? 2 : 0)).map(t => t.n); if (f.length) out.push(`🥶 Gel annoncé cette nuit (${wxDeg(night)}) : rentre ${wxNames(f)} à l'abri.`); }
  if (hot >= c.chaleur) out.push(`🔥 Forte chaleur ${hotDay} (${wxDeg(hot)}) : ombre l'après-midi, arrose matin et soir si besoin — ${wxNames(trees.map(t => t.n))}.`);
  return out;
}
let wxCache = null;
async function wxForecast(c, force) {
  if (!force && wxCache && wxCache.k === `${c.lat},${c.lon}` && Date.now() - wxCache.t < 3600e3) return wxCache.days;
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&daily=temperature_2m_min,temperature_2m_max&timezone=auto&forecast_days=2`);
  if (!r.ok) throw Error("HTTP " + r.status);
  const d = (await r.json()).daily, days = d.time.map((x, i) => ({ d: x, min: Number(d.temperature_2m_min[i]), max: Number(d.temperature_2m_max[i]) }));
  wxCache = { k: `${c.lat},${c.lon}`, t: Date.now(), days }; return days;
}
async function fillWeatherSlot() {
  const slot = $("#wx-slot"), c = wxCfg(); if (!slot || !c.on || !Number.isFinite(c.lat)) return;
  try {
    const days = await wxForecast(c), al = weatherAlerts(days, { gel: c.gel ?? 2, chaleur: c.chaleur ?? 32 }, wxTrees()), s = $("#wx-slot"); if (!s) return;
    const night = (days[1] || days[0]).min;
    s.innerHTML = al.length ? `<div class="wx-card warn"><strong>⚠️ Alerte météo${c.place ? " · " + esc(c.place) : ""}</strong>${al.map(x => `<p>${esc(x)}</p>`).join("")}</div>`
      : `<div class="wx-card">🌤️ ${esc(c.place || "Météo")} : minimum ${wxDeg(night)} cette nuit, maximum ${wxDeg(days[0].max)} aujourd'hui — rien à signaler.</div>`;
  } catch {}
}
function updateWeatherUI() {
  const c = wxCfg(), el = $("#wx-status"); if (!el) return;
  if (c.place) $("#wx-city").placeholder = c.place;
  $("#wx-gel").value = String(c.gel ?? 2); $("#wx-heat").value = String(c.chaleur ?? 32);
  const push = pushCfg().enabled;
  el.textContent = c.on ? `✅ Active — ${c.place || "position enregistrée"} : gel (arbres fragiles) à ${c.gel ?? 2} °C, forte chaleur à ${c.chaleur ?? 32} °C.${push ? ` Notification à ${pushCfg().hour ?? 9} h si besoin.` : " L'alerte s'affiche sur l'accueil. Active aussi les notifications pour être prévenu app fermée."}`
    : "Pas encore activée. Tu seras prévenu quand le gel menace tes arbres sensibles ou en cas de forte chaleur. Données météo : Open-Meteo.com.";
  $("#wx-enable").hidden = !!c.on; $("#wx-disable").hidden = !c.on; $("#wx-check").hidden = !c.on;
}
let wxPick = null;
$("#wx-search").addEventListener("click", async () => {
  const q = ($("#wx-city").value || "").trim(); if (q.length < 2) { alert("Écris le nom d'une ville."); return; }
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=fr&format=json`);
    const res = ((await r.json()).results || []);
    if (!res.length) { alert("Aucune ville trouvée. Essaie avec un autre nom."); return; }
    const sel = $("#wx-results"); sel.hidden = false;
    sel.innerHTML = res.map((x, i) => `<option value="${i}">${esc(x.name)}${x.admin1 ? ", " + esc(x.admin1) : ""} (${esc(x.country || "")})</option>`).join("");
    wxPick = res; sel.value = "0";
  } catch { alert("Impossible de chercher la ville. Vérifie ta connexion."); }
});
$("#wx-geo").addEventListener("click", () => {
  if (!navigator.geolocation) { alert("La localisation n'est pas disponible sur cet appareil."); return; }
  navigator.geolocation.getCurrentPosition(p => { wxPick = [{ name: "Ma position", latitude: p.coords.latitude, longitude: p.coords.longitude }]; $("#wx-results").hidden = true; toast("Position récupérée ✓"); },
    () => alert("Position refusée. Cherche plutôt ta ville par son nom."), { timeout: 10000 });
});
$("#wx-enable").addEventListener("click", async () => {
  const c = wxCfg(), pick = wxPick && wxPick[Number($("#wx-results").hidden ? 0 : $("#wx-results").value) || 0];
  const lat = pick ? pick.latitude : c.lat, lon = pick ? pick.longitude : c.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) { alert("Cherche d'abord ta ville (ou utilise ta position)."); return; }
  setWxCfg({ on: true, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, place: pick ? pick.name : c.place, gel: Number($("#wx-gel").value), chaleur: Number($("#wx-heat").value) });
  wxCache = null; updateWeatherUI(); syncPush(true); render(); toast("Alerte météo activée ✓");
});
$("#wx-disable").addEventListener("click", () => { setWxCfg({ ...wxCfg(), on: false }); updateWeatherUI(); syncPush(true); render(); toast("Alerte météo désactivée"); });
["#wx-gel", "#wx-heat"].forEach(s => $(s).addEventListener("change", () => { const c = wxCfg(); if (!c.on) return; setWxCfg({ ...c, gel: Number($("#wx-gel").value), chaleur: Number($("#wx-heat").value) }); wxCache = null; updateWeatherUI(); syncPush(true); render(); }));
$("#wx-check").addEventListener("click", async () => {
  const c = wxCfg();
  try {
    const days = await wxForecast(c, true), al = weatherAlerts(days, { gel: c.gel ?? 2, chaleur: c.chaleur ?? 32 }, wxTrees()), n = days[1] || days[0];
    alert(`${c.place || "Ta position"}\nCette nuit : minimum ${wxDeg(n.min)}\nAujourd'hui : maximum ${wxDeg(days[0].max)}\n\n` + (al.length ? al.join("\n\n") : "Rien à signaler pour tes arbres."));
  } catch { alert("Impossible de récupérer la météo. Vérifie ta connexion."); }
});

render();
schedulePushSync();
scheduleBackup();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(() => {});
