export type YtClip = {
  id: string;
  title: string;
  label: string;
  ytKey: string;
  start: number;
  end: number;
  added: number;
};

export type LocalClip = {
  id: string;
  title: string;
  label: string;
  blob: Blob;
  added: number;
};

const YT_STORAGE = "archive-yt-clips";
const DB_NAME = "kdrama-archive-db";
const STORE = "clips";

export function parseSec(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return +s;
  const parts = s.split(":").map((p) => +p);
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function parseYoutube(input: string): { key: string; start?: number } | null {
  const raw = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return { key: raw };
  try {
    const u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    let key = "";
    if (u.hostname.includes("youtu.be")) key = u.pathname.slice(1).split("/")[0];
    else if (u.pathname.startsWith("/shorts/")) key = u.pathname.split("/")[2] || "";
    else if (u.pathname.startsWith("/embed/")) key = u.pathname.split("/")[2] || "";
    else key = u.searchParams.get("v") || "";
    if (!/^[a-zA-Z0-9_-]{11}$/.test(key)) return null;
    const t = u.searchParams.get("t") || u.searchParams.get("start") || "";
    let start: number | undefined;
    if (/^\d+s?$/.test(t)) start = parseInt(t, 10);
    else {
      const m = t.match(/(?:(\d+)m)?(?:(\d+)s)?/);
      if (m && (m[1] || m[2])) start = (Number(m[1] || 0) * 60) + Number(m[2] || 0);
    }
    return { key, start };
  } catch {
    return null;
  }
}

export function getAllYtClips(): YtClip[] {
  try {
    return JSON.parse(localStorage.getItem(YT_STORAGE) || "[]") as YtClip[];
  } catch {
    return [];
  }
}

export function listYtClips(title: string): YtClip[] {
  return getAllYtClips().filter((c) => c.title === title);
}

function syncYtClipsServer(next: YtClip[]) {
  if (typeof fetch === "undefined") return;
  fetch("/api/archive", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ytClips: next }),
    keepalive: true,
  })
    .then(async (r) => {
      if (!r.ok || typeof window === "undefined") return;
      const d = await r.json().catch(() => null);
      if (d && typeof d.updatedAt === "number") {
        window.dispatchEvent(new CustomEvent("kdrama-archive-synced", { detail: { updatedAt: d.updatedAt, ytClips: next } }));
      }
    })
    .catch(() => {});
}

export function addYtClip(clip: Omit<YtClip, "id" | "added">): YtClip {
  const item: YtClip = { ...clip, id: `yt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, added: Date.now() };
  const next = [item, ...getAllYtClips()];
  try {
    localStorage.setItem(YT_STORAGE, JSON.stringify(next));
  } catch {}
  syncYtClipsServer(next);
  return item;
}

export function removeYtClip(id: string) {
  const next = getAllYtClips().filter((c) => c.id !== id);
  try {
    localStorage.setItem(YT_STORAGE, JSON.stringify(next));
  } catch {}
  syncYtClipsServer(next);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("No IndexedDB"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const os = db.createObjectStore(STORE, { keyPath: "id" });
        os.createIndex("title", "title", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listLocalClips(title: string): Promise<LocalClip[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).index("title").getAll(title);
      req.onsuccess = () => resolve(((req.result as LocalClip[]) ?? []).sort((a, b) => b.added - a.added));
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveLocalClip(title: string, label: string, blob: Blob): Promise<LocalClip | null> {
  try {
    const db = await openDb();
    const item: LocalClip = { id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title, label, blob, added: Date.now() };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return item;
  } catch {
    return null;
  }
}

export async function deleteLocalClip(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}
