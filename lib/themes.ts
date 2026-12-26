export type ThemeId = "classic" | "spring" | "summer" | "autumn" | "winter" | "christmas" | "valentine" | "halloween" | "newyear";

export type ThemeSpec = {
  id: ThemeId;
  name: string;
  emoji: string;
  badge: string;
  tagline: string;
  particle: string;
  particleMode: "fall" | "float";
  bg: string;
  surface: string;
  card: string;
  accent: string;
  accent2: string;
  soft: string;
  muted: string;
  hero: string;
};

export const THEMES: Record<ThemeId, ThemeSpec> = {
  classic: {
    id: "classic",
    name: "Obsidian Gold",
    emoji: "",
    badge: "Editorial Archive",
    tagline: "Every drama leaves a story worth remembering.",
    particle: "",
    particleMode: "float",
    bg: "#0a0b0f",
    surface: "#11131a",
    card: "#171a23",
    accent: "#c5a368",
    accent2: "#9b7c46",
    soft: "#eadbc0",
    muted: "#9296a6",
    hero: "linear-gradient(135deg, #161822 0%, #0b0c10 58%, #1d1912 100%)",
  },
  christmas: {
    id: "christmas",
    name: "Evergreen Pine",
    emoji: "",
    badge: "Winter Pine",
    tagline: "Quiet nights, warm light, and timeless stories.",
    particle: "",
    particleMode: "fall",
    bg: "#0a0e0d",
    surface: "#101715",
    card: "#16201d",
    accent: "#84a997",
    accent2: "#5a7f6d",
    soft: "#dce8e1",
    muted: "#8ea098",
    hero: "linear-gradient(135deg, #121d1a 0%, #0a0e0d 58%, #1b1714 100%)",
  },
  newyear: {
    id: "newyear",
    name: "Champagne Noir",
    emoji: "",
    badge: "Champagne Edition",
    tagline: "New chapters, curated and remembered.",
    particle: "",
    particleMode: "float",
    bg: "#0b0b0f",
    surface: "#131319",
    card: "#1a1a22",
    accent: "#d4b572",
    accent2: "#a28345",
    soft: "#efe2c6",
    muted: "#9694a4",
    hero: "linear-gradient(135deg, #191822 0%, #0b0b0f 58%, #211c13 100%)",
  },
  valentine: {
    id: "valentine",
    name: "Velvet Rosewood",
    emoji: "",
    badge: "Rosewood Edition",
    tagline: "Heartfelt stories worth keeping close.",
    particle: "",
    particleMode: "float",
    bg: "#100b0e",
    surface: "#181015",
    card: "#21161d",
    accent: "#c28495",
    accent2: "#915b6a",
    soft: "#e8cfd6",
    muted: "#a49298",
    hero: "linear-gradient(135deg, #21141c 0%, #100b0e 58%, #1c1317 100%)",
  },
  spring: {
    id: "spring",
    name: "Sakura Mist",
    emoji: "",
    badge: "Spring Mist",
    tagline: "Soft petals, quiet evenings, unforgettable scenes.",
    particle: "",
    particleMode: "fall",
    bg: "#0e0d12",
    surface: "#16141c",
    card: "#1e1b26",
    accent: "#c29db2",
    accent2: "#8f6d80",
    soft: "#e5d5de",
    muted: "#9c94a3",
    hero: "linear-gradient(135deg, #1e1824 0%, #0e0d12 58%, #1b161b 100%)",
  },
  summer: {
    id: "summer",
    name: "Noir Graphite",
    emoji: "",
    badge: "Monochrome Slate",
    tagline: "Crisp contrast and timeless Korean cinema.",
    particle: "",
    particleMode: "float",
    bg: "#090a0d",
    surface: "#111317",
    card: "#181b21",
    accent: "#9eb0ba",
    accent2: "#6b7d87",
    soft: "#dfe6ea",
    muted: "#8f969e",
    hero: "linear-gradient(135deg, #15181e 0%, #090a0d 58%, #13161b 100%)",
  },
  autumn: {
    id: "autumn",
    name: "Warm Espresso",
    emoji: "",
    badge: "Espresso Bronze",
    tagline: "Warm amber tones and timeless stories.",
    particle: "",
    particleMode: "fall",
    bg: "#100d0b",
    surface: "#181310",
    card: "#211a15",
    accent: "#c49268",
    accent2: "#916642",
    soft: "#e6d0be",
    muted: "#a19287",
    hero: "linear-gradient(135deg, #211812 0%, #100d0b 58%, #1a1410 100%)",
  },
  halloween: {
    id: "halloween",
    name: "Smoked Velvet",
    emoji: "",
    badge: "Noir Thriller",
    tagline: "Atmospheric mysteries for late-night viewing.",
    particle: "",
    particleMode: "float",
    bg: "#0d0c11",
    surface: "#14121a",
    card: "#1d1a26",
    accent: "#a391c2",
    accent2: "#736291",
    soft: "#d9d0ea",
    muted: "#9892a6",
    hero: "linear-gradient(135deg, #1c1826 0%, #0d0c11 58%, #17151c 100%)",
  },
  winter: {
    id: "winter",
    name: "Midnight Slate",
    emoji: "",
    badge: "Midnight Edition",
    tagline: "Crisp winter nights and unforgettable stories.",
    particle: "",
    particleMode: "fall",
    bg: "#0a0d14",
    surface: "#111622",
    card: "#171f30",
    accent: "#88a4c4",
    accent2: "#5b7796",
    soft: "#d2dfee",
    muted: "#8e99ad",
    hero: "linear-gradient(135deg, #141c2c 0%, #0a0d14 58%, #121722 100%)",
  },
};

export const EDITORIAL_THEME_IDS: ThemeId[] = ["classic", "winter", "autumn", "valentine", "summer"];

export function detectSeasonTheme(): ThemeId {
  return "classic";
}
