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
  christmas: {
    id: "christmas",
    name: "Winter Christmas",
    emoji: "🎄",
    badge: "Winter Christmas",
    tagline: "Warm stories & cocoa for a snowy holiday night.",
    particle: "❄",
    particleMode: "fall",
    bg: "#0b1416",
    surface: "#112024",
    card: "#172b2f",
    accent: "#d94f5c",
    accent2: "#2f8f6b",
    soft: "#fde68a",
    muted: "#9bb8b3",
    hero: "linear-gradient(120deg, #1b3a34, #0b1416, #5c222d, #132528)",
  },
  newyear: {
    id: "newyear",
    name: "New Year Glow",
    emoji: "✨",
    badge: "New Year Edition",
    tagline: "New year, new episodes waiting to unfold.",
    particle: "✦",
    particleMode: "float",
    bg: "#0e1020",
    surface: "#161932",
    card: "#1e2345",
    accent: "#eab308",
    accent2: "#6366f1",
    soft: "#fef08a",
    muted: "#a5abd0",
    hero: "linear-gradient(120deg, #272252, #0e1020, #5a4319, #161932)",
  },
  valentine: {
    id: "valentine",
    name: "Sweet Romance",
    emoji: "💌",
    badge: "Romance Season",
    tagline: "Heart-fluttering stories worth keeping forever.",
    particle: "♡",
    particleMode: "float",
    bg: "#180d17",
    surface: "#241323",
    card: "#321a30",
    accent: "#ec4899",
    accent2: "#be185d",
    soft: "#fbcfe8",
    muted: "#c49db9",
    hero: "linear-gradient(120deg, #421738, #180d17, #6b1d4c, #241323)",
  },
  spring: {
    id: "spring",
    name: "Cherry Blossom",
    emoji: "🌸",
    badge: "Spring Blossom",
    tagline: "Petals in the breeze and unforgettable stories.",
    particle: "✿",
    particleMode: "fall",
    bg: "#16111e",
    surface: "#21192d",
    card: "#2b203b",
    accent: "#f472b6",
    accent2: "#a855f7",
    soft: "#f9a8d4",
    muted: "#b8a3c9",
    hero: "linear-gradient(120deg, #3c1f47, #16111e, #5e2750, #21192d)",
  },
  summer: {
    id: "summer",
    name: "Jeju Breeze",
    emoji: "🌊",
    badge: "Summer Edition",
    tagline: "Cool ocean nights and coastal drama marathons.",
    particle: "◦",
    particleMode: "float",
    bg: "#091521",
    surface: "#0f2133",
    card: "#152d44",
    accent: "#06b6d4",
    accent2: "#0284c7",
    soft: "#67e8f9",
    muted: "#93b4cc",
    hero: "linear-gradient(120deg, #103a52, #091521, #0d5466, #0f2133)",
  },
  autumn: {
    id: "autumn",
    name: "Seoul Autumn",
    emoji: "🍁",
    badge: "Autumn Maple",
    tagline: "Golden leaves, warm tea, and timeless stories.",
    particle: "🍂",
    particleMode: "fall",
    bg: "#19110d",
    surface: "#261913",
    card: "#342219",
    accent: "#ea580c",
    accent2: "#b45309",
    soft: "#fdba74",
    muted: "#c4a393",
    hero: "linear-gradient(120deg, #472515, #19110d, #6b3416, #261913)",
  },
  halloween: {
    id: "halloween",
    name: "Midnight Thriller",
    emoji: "🎃",
    badge: "Spooky Thriller",
    tagline: "Chilling mysteries for dark October nights.",
    particle: "✦",
    particleMode: "float",
    bg: "#110d17",
    surface: "#1a1324",
    card: "#251a33",
    accent: "#f97316",
    accent2: "#7c3aed",
    soft: "#fdba74",
    muted: "#a99ab8",
    hero: "linear-gradient(120deg, #3b1c0e, #110d17, #3d1d5c, #1a1324)",
  },
  winter: {
    id: "winter",
    name: "First Snow",
    emoji: "❄️",
    badge: "Winter Season",
    tagline: "First snow, quiet nights, and binge-worthy stories.",
    particle: "❄",
    particleMode: "fall",
    bg: "#0c1322",
    surface: "#131e33",
    card: "#1a2944",
    accent: "#60a5fa",
    accent2: "#3b82f6",
    soft: "#bae6fd",
    muted: "#9bb0cc",
    hero: "linear-gradient(120deg, #1b3154, #0c1322, #22436b, #131e33)",
  },
  classic: {
    id: "classic",
    name: "Classic Violet",
    emoji: "💜",
    badge: "Classic Archive",
    tagline: "Every drama leaves a story worth remembering.",
    particle: "",
    particleMode: "fall",
    bg: "#10111f",
    surface: "#17172a",
    card: "#201a38",
    accent: "#8067e8",
    accent2: "#5b47b8",
    soft: "#c4b5fd",
    muted: "#a5a0ba",
    hero: "linear-gradient(120deg, #201a38, #10111f, #3a2b72, #17172a)",
  },
};

export function detectSeasonTheme(now = new Date()): ThemeId {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if (m === 12 && d >= 15) return "christmas";
  if (m === 1 && d <= 10) return "newyear";
  if (m === 2 && d >= 10 && d <= 18) return "valentine";
  if ((m === 10 && d >= 24) || (m === 11 && d <= 2)) return "halloween";
  if (m >= 3 && m <= 5) return "spring";
  if (m >= 6 && m <= 8) return "summer";
  if (m >= 9 && m <= 11) return "autumn";
  return "winter";
}
