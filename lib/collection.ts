export type Status = "Watched" | "Watching" | "Watchlist";
export type SeasonMeta = { season: number; year: string; date?: string; poster?: string | null };
export type NextSeasonMeta = { season: number; date?: string; episodes?: number; state: "scheduled" | "confirmed"; tmdbStatus?: string };
export type AiringState = "ongoing" | "ended" | "upcoming";
export type Personal = { status: Status; rating: number; favorite: boolean; genres?: string[]; poster?: string; watchYear?: string };
export type Meta = { id: number; poster: string | null; year: string; date?: string; overview: string; seasons?: SeasonMeta[]; nextSeason?: NextSeasonMeta; airing?: AiringState; nextEp?: { season: number; episode: number; date: string } };
export type Item = Omit<Personal, "genres"> & { title: string; genres: string[]; type: "Drama" | "Movie"; added: number; meta?: Meta; custom?: boolean; tmdbId?: number };
const G: Record<string, string> = {
  Romcom: "Hometown Cha-Cha-Cha|King the Land|Queen of Tears|Bon Appetit, Your Majesty|My Dearest Nemesis|When the Phone Rings|18 Again|Love Scout|Can This Love Be Translated?|Welcome to Samdal-ri|My Demon|Doctor Slump|Melo Movie|Goblin|Twinkling Watermelon|When Life Gives You Tangerines|Mr. Sunshine|Bad Memory Eraser|Hotel del Luna|Head Over Heels|The Midnight Studio|Family by Choice|Undercover High School",
  Medis: "Dr. Romantic|Doctor Cha|Doctor John|Doctor X|The Trauma Code|Resident Playbook|Ghost Doctor|Doctor Slump|Partners for Justice",
  "Hukum & Kriminal": "The First Responders|Taxi Driver|Flex X Cop|Tell Me What You Saw|Voice|The Fiery Priest|Seoul Busters|Phantom Lawyer|Beyond the Bar|Partners for Justice|Chief Detective 1958|One Dollar Lawyer|Vigilante|Trigger|Good Boy|Nine Puzzle|Crash|Oh My Ghost Clients|A Bona Fide Killer|Agent Kim Reactivated|Husbands in Action|Unmasked|Salon de Holmes|Bloody Flower|The Blue Road|When the Phone Rings",
  Aksi: "A Shop for Killers|Teach You a Lesson|Agent Kim Reactivated|Husbands in Action|Fifties Professionals|A Bona Fide Killer|The Uncanny Counter|Good Boy|Trigger|Study Group|The First Responders|Taxi Driver|Flex X Cop|The Fiery Priest|Vigilante|The Trauma Code|High School Return of a Gangster|Undercover High School|Mr. Sunshine|Crash|The Wonderfools|Chief Detective 1958",
  Fantasi: "Goblin|The Wonderfools|Hotel del Luna|Heavenly Ever After|Head Over Heels|Twinkling Watermelon|The Midnight Studio|Light Shop|High School Return of a Gangster|Oh My Ghost Clients|The Legend of Kitchen Soldier|Bad Memory Eraser|My Demon|Ghost Doctor|The Uncanny Counter|The Witch|Exhuma|Bon Appetit, Your Majesty|18 Again|Phantom Lawyer|S Line",
  Thriller: "The Witch|Bloody Flower|Salon de Holmes|Unmasked|S Line|Nine Puzzle|Exhuma|When the Phone Rings|Vigilante|Trigger|Light Shop|A Shop for Killers|A Bona Fide Killer|Partners for Justice|Tell Me What You Saw|Voice|The Blue Road|Doctor X",
  Kehidupan: "Move to Heaven|The Good Bad Mother|Racket Boys|The Winning Try|Family by Choice|When Life Gives You Tangerines|Mr. Sunshine|Crash|Undercover High School|Queen of Tears|Doctor Slump|Twinkling Watermelon|High School Return of a Gangster|18 Again|Doctor Cha|Gift|Shin's Project|Heavenly Ever After|Study Group|Teach You a Lesson",
  Lainnya: "",
};
export const GENRES = Object.keys(G);
const byTitle = new Map<string, string[]>();
for (const [genre, s] of Object.entries(G)) {
  for (const title of s.split("|").filter(Boolean)) {
    const list = byTitle.get(title) ?? [];
    if (!list.includes(genre)) list.push(genre);
    byTitle.set(title, list);
  }
}
const MOVIES = new Set(["Exhuma", "Husbands in Action"]);
const TMDB_ID: Record<string, number> = { Goblin: 67915, "Husbands in Action": 1451344 };
export const seed: Item[] = [...byTitle.entries()].map(([title, genres], added) => ({
  title,
  genres,
  added,
  type: MOVIES.has(title) ? "Movie" : "Drama",
  tmdbId: TMDB_ID[title],
  status: "Watched",
  rating: 0,
  favorite: false,
}));
