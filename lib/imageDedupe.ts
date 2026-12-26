export type ColorMood = "all" | "white" | "black" | "blue" | "warm" | "pink" | "green";
export type ColorScores = Record<Exclude<ColorMood, "all">, number>;

export const COLOR_MOODS: { id: ColorMood; label: string; dot: string; threshold: number }[] = [
  { id: "all", label: "Semua", dot: "linear-gradient(135deg,#f8fafc,#38bdf8,#fb7185)", threshold: 0 },
  { id: "white", label: "Putih", dot: "#f8fafc", threshold: 0.4 },
  { id: "black", label: "Hitam", dot: "#18181b", threshold: 0.42 },
  { id: "blue", label: "Biru", dot: "#38bdf8", threshold: 0.11 },
  { id: "warm", label: "Hangat", dot: "#fb923c", threshold: 0.22 },
  { id: "pink", label: "Pink/Ungu", dot: "#f472b6", threshold: 0.1 },
  { id: "green", label: "Hijau", dot: "#34d399", threshold: 0.1 },
];

export type ImageSig = {
  aspect: number;
  z: Float32Array;
  rg: Float32Array;
  yb: Float32Array;
  colors: ColorScores;
};

const sigCache = new Map<string, ImageSig | null>();

export function normImgKey(url: string): string {
  const s = (url || "").trim();
  if (!s || s.startsWith("data:")) return s;
  const tmdbMatch = s.match(/image\.tmdb\.org\/t\/p\/[^/]+(\/[^?#]+)/i);
  if (tmdbMatch?.[1]) return tmdbMatch[1];
  if (s.startsWith("/")) return s.split("?")[0];
  return s;
}

export function toDedupeThumbSrc(url: string): string {
  const key = normImgKey(url);
  if (key.startsWith("/")) return `/api/tmdb?img=${encodeURIComponent(key)}&w=w342`;
  return url;
}

export function computeImageSig(bmp: HTMLImageElement): ImageSig | null {
  const w = bmp.naturalWidth || bmp.width;
  const h = bmp.naturalHeight || bmp.height;
  if (!w || !h || typeof document === "undefined") return null;

  try {
    const N = 12;
    const canvas = document.createElement("canvas");
    canvas.width = N;
    canvas.height = N;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, N, N);
    const data = ctx.getImageData(0, 0, N, N).data;

    const len = N * N;
    const lum = new Float32Array(len);
    const rg = new Float32Array(len);
    const yb = new Float32Array(len);
    let sum = 0;
    let sumL = 0;
    let sumS = 0;
    let lightCount = 0;
    let darkCount = 0;
    let blueSum = 0;
    let greenSum = 0;
    let pinkSum = 0;
    let warmSum = 0;

    for (let i = 0; i < len; i++) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      lum[i] = l;
      rg[i] = r - g;
      yb[i] = 0.5 * (r + g) - b;
      sum += l;

      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      const mx = Math.max(rn, gn, bn);
      const mn = Math.min(rn, gn, bn);
      const d = mx - mn;
      const hl = (mx + mn) / 2;
      const hs = d === 0 ? 0 : d / (1 - Math.abs(2 * hl - 1));
      let hh = 0;
      if (d > 0) {
        if (mx === rn) hh = 60 * (((gn - bn) / d) % 6);
        else if (mx === gn) hh = 60 * ((bn - rn) / d + 2);
        else hh = 60 * ((rn - gn) / d + 4);
        if (hh < 0) hh += 360;
      }

      sumL += hl;
      sumS += hs;
      if (hl >= 0.7 || (hl >= 0.6 && hs <= 0.26)) lightCount++;
      if (hl <= 0.26 || (hl <= 0.34 && hs <= 0.28)) darkCount++;
      const cw = Math.min(1, hs * 1.4);
      if (hs >= 0.16 && hl >= 0.1 && hl <= 0.88 && hh >= 178 && hh <= 255) blueSum += cw;
      if (hs >= 0.15 && hl >= 0.1 && hl <= 0.86 && hh >= 72 && hh < 178) greenSum += cw;
      if (hs >= 0.15 && hl >= 0.12 && hl <= 0.88 && hh > 255 && hh <= 346) pinkSum += cw;
      if (hs >= 0.28 && hl >= 0.12 && hl <= 0.84 && (hh < 58 || hh > 346)) warmSum += cw;
    }

    const mean = sum / len;
    let varSum = 0;
    for (let i = 0; i < len; i++) {
      const d = lum[i] - mean;
      varSum += d * d;
    }
    const std = Math.max(1, Math.sqrt(varSum / len));
    const z = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      z[i] = (lum[i] - mean) / std;
    }

    const meanL = sumL / len;
    const meanS = sumS / len;
    const colors: ColorScores = {
      white: (lightCount / len * 0.68 + Math.max(0, Math.min(1, (meanL - 0.5) / 0.32)) * 0.32) * (1 - Math.min(0.45, meanS * 0.55)),
      black: darkCount / len * 0.68 + Math.max(0, Math.min(1, (0.44 - meanL) / 0.32)) * 0.32,
      blue: blueSum / len,
      warm: warmSum / len,
      pink: pinkSum / len,
      green: greenSum / len,
    };

    return { aspect: w / h, z, rg, yb, colors };
  } catch {
    return null;
  }
}

export function isVisualDuplicate(a: ImageSig, b: ImageSig): boolean {
  const aspectRatio = Math.max(a.aspect / b.aspect, b.aspect / a.aspect);
  if (aspectRatio > 1.45) return false;

  const len = a.z.length;
  let dot = 0;
  let chromaSum = 0;
  let match = 0;

  for (let i = 0; i < len; i++) {
    dot += a.z[i] * b.z[i];
    const dc = (Math.abs(a.rg[i] - b.rg[i]) + Math.abs(a.yb[i] - b.yb[i])) * 0.5;
    chromaSum += dc;
    if (Math.abs(a.z[i] - b.z[i]) < 0.45 && dc < 28) {
      match++;
    }
  }

  const cos = dot / len;
  const matchFrac = match / len;
  const meanChroma = chromaSum / len;

  return (cos >= 0.85 && matchFrac >= 0.74 && meanChroma <= 20) || (cos >= 0.93 && meanChroma <= 26);
}

export function loadImageBitmap(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const el = new Image();
    if (!src.startsWith("data:") && !src.startsWith("/")) el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = src;
  });
}

export async function getOrLoadSig(url: string, existingBmp?: HTMLImageElement | null): Promise<ImageSig | null> {
  const key = normImgKey(url);
  if (sigCache.has(key)) return sigCache.get(key) ?? null;

  const bmp = existingBmp ?? (await loadImageBitmap(toDedupeThumbSrc(url)));
  if (!bmp) return null;

  const sig = computeImageSig(bmp);
  sigCache.set(key, sig);
  return sig;
}

export async function findDuplicateKeys(urls: string[]): Promise<string[]> {
  const uniqueUrls: string[] = [];
  const seenKeys = new Set<string>();
  for (const u of urls) {
    const k = normImgKey(u);
    if (!k || seenKeys.has(k)) continue;
    seenKeys.add(k);
    uniqueUrls.push(u);
  }

  const accepted: ImageSig[] = [];
  const dups: string[] = [];

  for (let i = 0; i < uniqueUrls.length; i += 8) {
    const batch = uniqueUrls.slice(i, i + 8);
    const sigs = await Promise.all(batch.map((u) => getOrLoadSig(u)));
    for (let j = 0; j < batch.length; j++) {
      const sig = sigs[j];
      if (!sig) continue;
      if (accepted.some((prev) => isVisualDuplicate(sig, prev))) {
        dups.push(normImgKey(batch[j]));
      } else {
        accepted.push(sig);
      }
    }
  }

  return dups;
}
