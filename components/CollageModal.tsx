"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookmarkCheck, Download, ImagePlus, Maximize2, Plus, RotateCcw, Shuffle, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react";
import { Item } from "@/lib/collection";
import { computeMasonryLayout, computeMoodboardLayout, computeMosaicLayout, LayoutStyle, PlacedTile } from "@/lib/collageLayout";
import { COLOR_MOODS, ColorMood, ColorScores, computeImageSig, getOrLoadSig, ImageSig, isVisualDuplicate, loadImageBitmap, normImgKey } from "@/lib/imageDedupe";
import { EDITORIAL_THEME_IDS, THEMES, ThemeId, ThemeSpec } from "@/lib/themes";

export type ArchivedCollage = {
  id: string;
  title: string;
  subtitle: string;
  dataUrl: string;
  themeName: string;
  createdAt: number;
};

type CollageThemeId = "auto" | ThemeId | "minimal-dark" | "cream";
const EXTRA_THEMES: Record<"minimal-dark" | "cream", ThemeSpec & { ink?: string }> = {
  "minimal-dark": { id: "classic", name: "Pure Dark", emoji: "", badge: "Minimal Dark", tagline: "", particle: "", particleMode: "fall", bg: "#09090b", surface: "#111115", card: "#18181d", accent: "#a1a1aa", accent2: "#52525b", soft: "#e4e4e7", muted: "#a1a1aa", hero: "", ink: "#fafafa" },
  cream: { id: "classic", name: "Cream Paper", emoji: "", badge: "Warm Cream", tagline: "", particle: "", particleMode: "fall", bg: "#f6f1e7", surface: "#ede5d6", card: "#e3d8c5", accent: "#9a3412", accent2: "#7c2d12", soft: "#7c2d12", muted: "#57534e", hero: "", ink: "#1c1917" },
};

type TmdbImg = { path: string; lang: string; width: number; height: number; season?: number };
type DramaImgSet = { posters: TmdbImg[]; backdrops: TmdbImg[] };
type Mode = "single" | "genre" | "multi-genre" | "year" | "all";
type Kind = "Poster" | "Core" | "Campur";

const itemYear = (x: Item) => (x.meta?.date?.slice(0, 4) || x.meta?.year || "").trim();
const itemYears = (x: Item) => [...new Set([itemYear(x), x.watchYear || "", ...(x.meta?.seasons?.map((s) => s.year) ?? [])].filter(Boolean))];
const matchesYear = (x: Item, y: string) => itemYears(x).includes(y);
const seasonForYear = (x: Item, y: string) => x.meta?.seasons?.find((s) => s.year === y);
type Ratio = "story" | "feed" | "square" | "banner";

const RATIOS: Record<Ratio, { label: string; w: number; h: number }> = {
  story: { label: "Story 9:16", w: 1080, h: 1920 },
  feed: { label: "Feed 4:5", w: 1080, h: 1350 },
  square: { label: "Square 1:1", w: 1200, h: 1200 },
  banner: { label: "Banner 16:9", w: 1920, h: 1080 },
};

type Tile = { src: string; label: string; wide: boolean };

function seededOrder<T>(arr: T[], seed: number): T[] {
  const list = arr.slice();
  let s = (Math.abs(seed) + 1) * 9301 + 49297;
  for (let i = list.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = s % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function interleaveBalanced<T>(a: T[], b: T[]): T[] {
  if (!a.length) return b;
  if (!b.length) return a;
  const out: T[] = [];
  const total = a.length + b.length;
  let ia = 0;
  let ib = 0;
  for (let step = 0; step < total; step++) {
    const wantA = ia < a.length && (ib >= b.length || ia / a.length <= ib / b.length);
    if (wantA) out.push(a[ia++]);
    else if (ib < b.length) out.push(b[ib++]);
  }
  return out;
}

function toProxySrc(url: string, wide: boolean) {
  const key = normImgKey(url);
  if (key.startsWith("data:")) return key;
  if (key.startsWith("/")) return `/api/tmdb?img=${encodeURIComponent(key)}&w=${wide ? "w780" : "w500"}`;
  return url;
}

const bmpCache = new Map<string, HTMLImageElement | null>();
const sigCache = new Map<string, ImageSig | null>();

async function loadCachedBitmap(src: string): Promise<HTMLImageElement | null> {
  if (bmpCache.has(src)) return bmpCache.get(src) ?? null;
  const bmp = await loadImageBitmap(src);
  bmpCache.set(src, bmp);
  return bmp;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export default function CollageModal({
  open,
  onClose,
  all,
  genres,
  gallery,
  mediaImages,
  onCacheImages,
  theme,
  initialDrama,
  onArchive,
}: {
  open: boolean;
  onClose: () => void;
  all: Item[];
  genres: string[];
  gallery: { title: string; url: string; kind: "Poster" | "Core" }[];
  mediaImages: Record<string, DramaImgSet>;
  onCacheImages: (key: string, imgs: DramaImgSet) => void;
  theme: ThemeSpec;
  initialDrama?: string;
  onArchive?: (c: Omit<ArchivedCollage, "id" | "createdAt">) => void;
}) {
  const years = useMemo(() => {
    const counts = new Map<string, number>();
    const curYear = String(new Date().getFullYear());
    counts.set(curYear, 0);
    for (const x of all) {
      for (const y of itemYears(x)) counts.set(y, (counts.get(y) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [all]);

  const [mode, setMode] = useState<Mode>(initialDrama ? "single" : "genre");
  const [singleTitle, setSingleTitle] = useState(initialDrama || all[0]?.title || "");
  const [singleGenre, setSingleGenre] = useState(genres[0] || "Romcom");
  const [multiGenres, setMultiGenres] = useState<string[]>(genres.slice(0, 2));
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [kind, setKind] = useState<Kind>("Poster");
  const [statusFilter, setStatusFilter] = useState<"" | "Watched" | "Watching" | "Watchlist" | "Favorit">("");
  const [ratio, setRatio] = useState<Ratio>("feed");
  const [layoutStyle, setLayoutStyle] = useState<LayoutStyle>("mosaic");
  const [maxCount, setMaxCount] = useState<number>(12);
  const [gap, setGap] = useState<number>(14);
  const [radius, setRadius] = useState<number>(16);
  const [showHeader, setShowHeader] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [customTitle, setCustomTitle] = useState("");
  const [collageThemeId, setCollageThemeId] = useState<CollageThemeId>("auto");
  const [colorMood, setColorMood] = useState<ColorMood>("all");
  const [colorMap, setColorMap] = useState<Record<string, ColorScores>>({});
  const [scanningColor, setScanningColor] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [dupKeys, setDupKeys] = useState<string[]>([]);
  const [extraDramas, setExtraDramas] = useState<string[]>([]);
  const [customTiles, setCustomTiles] = useState<Tile[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQ, setPickerQ] = useState("");
  const [seedShuffle, setSeedShuffle] = useState(0);
  const [fetching, setFetching] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [archivedFlash, setArchivedFlash] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [fsZoom, setFsZoom] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) {
      setZoom(1);
      setZoomSrc(null);
      return;
    }
    if (!selectedYear && years.length) setSelectedYear(years[0][0]);
    if (initialDrama) {
      setMode("single");
      setSingleTitle(initialDrama);
      setCustomTitle(initialDrama);
    } else if (!singleTitle && all[0]?.title) {
      setSingleTitle(all[0].title);
    }
  }, [open, initialDrama, years]);

  const targetDramas = useMemo(() => {
    const base = mode === "single"
      ? all.filter((x) => x.title === singleTitle)
      : all.filter((x) => {
          if (statusFilter === "Favorit" && !x.favorite) return false;
          if (statusFilter && statusFilter !== "Favorit" && x.status !== statusFilter) return false;
          if (mode === "genre") return x.genres.includes(singleGenre);
          if (mode === "multi-genre") return multiGenres.length === 0 || x.genres.some((g) => multiGenres.includes(g));
          if (mode === "year") return selectedYear ? matchesYear(x, selectedYear) : true;
          return true;
        });
    if (!extraDramas.length) return base;
    const baseTitles = new Set(base.map((x) => x.title));
    const extras = all.filter((x) => extraDramas.includes(x.title) && !baseTitles.has(x.title));
    return [...extras, ...base];
  }, [all, mode, singleTitle, singleGenre, multiGenres, selectedYear, statusFilter, extraDramas]);

  const needTmdbFetch = mode === "single" || kind !== "Poster";

  useEffect(() => {
    if (!open || !needTmdbFetch) return;
    const cap = colorMood !== "all" ? 45 : maxCount > 0 ? Math.min(maxCount, 30) : 30;
    const candidates = (mode === "single" ? targetDramas : targetDramas.slice(0, cap))
      .filter((x) => x.meta?.id && !mediaImages[`${x.type}-${x.meta.id}`]);
    if (!candidates.length) return;
    let cancelled = false;
    setFetching(true);
    (async () => {
      for (let i = 0; i < candidates.length; i += 6) {
        if (cancelled) break;
        await Promise.all(candidates.slice(i, i + 6).map(async (x) => {
          const key = `${x.type}-${x.meta!.id}`;
          try {
            const r = await fetch(`/api/tmdb?images=${x.meta!.id}&media=${x.type}`);
            if (!r.ok) return;
            const d = await r.json();
            if (!cancelled && d?.posters) onCacheImages(key, d);
          } catch {}
        }));
      }
      if (!cancelled) setFetching(false);
    })();
    return () => { cancelled = true; };
  }, [open, needTmdbFetch, mode, targetDramas, maxCount, mediaImages]);

  useEffect(() => {
    setExcluded([]);
    setDupKeys([]);
  }, [mode, singleTitle, singleGenre, selectedYear, kind]);

  const pool = useMemo<Tile[]>(() => {
    const posters: Tile[] = [];
    const cores: Tile[] = [];
    const seen = new Set<string>();
    const pushTo = (bucket: Tile[], src: string, label: string, wide: boolean) => {
      const k = normImgKey(src);
      if (!k || seen.has(k)) return;
      seen.add(k);
      bucket.push({ src, label, wide });
    };

    if (mode === "single" && extraDramas.length === 0) {
      const x = targetDramas[0];
      if (!x) return [];
      const saved = gallery.filter((g) => g.title === x.title);
      const imgs = x.meta?.id ? mediaImages[`${x.type}-${x.meta.id}`] : undefined;
      if (kind !== "Core") {
        if (x.meta?.poster) pushTo(posters, x.meta.poster, x.title, false);
        for (const g of saved.filter((g) => g.kind === "Poster")) pushTo(posters, g.url, x.title, false);
        for (const p of imgs?.posters ?? []) pushTo(posters, p.path, x.title, false);
      }
      if (kind !== "Poster") {
        for (const g of saved.filter((g) => g.kind === "Core")) pushTo(cores, g.url, x.title, true);
        for (const b of imgs?.backdrops ?? []) pushTo(cores, b.path, x.title, true);
      }
      const pMix = seededOrder(posters, seedShuffle + 11);
      const cMix = seededOrder(cores, seedShuffle + 29);
      return kind === "Campur" ? interleaveBalanced(pMix, cMix) : [...pMix, ...cMix];
    }

    const dramas = seededOrder(targetDramas, seedShuffle + 7);
    const pickPoster = (x: Item, saved: { kind: "Poster" | "Core"; url: string }[]) => {
      const s = mode === "year" && selectedYear ? seasonForYear(x, selectedYear) : undefined;
      return {
        url: (s?.poster || x.meta?.poster || saved.find((g) => g.kind === "Poster")?.url) ?? "",
        label: s ? `${x.title} (S${s.season})` : x.title,
      };
    };
    const pickCore = (x: Item, saved: { kind: "Poster" | "Core"; url: string }[], imgs?: DramaImgSet) => {
      const s = mode === "year" && selectedYear ? seasonForYear(x, selectedYear) : undefined;
      const seasonBd = s ? imgs?.backdrops.find((b) => b.season === s.season)?.path : undefined;
      const bd = seasonBd || saved.find((g) => g.kind === "Core")?.url || imgs?.backdrops[0]?.path;
      return {
        url: bd || s?.poster || x.meta?.poster || "",
        wide: Boolean(bd),
        label: s ? `${x.title} (S${s.season})` : x.title,
      };
    };

    if (kind === "Poster") {
      for (const x of dramas) {
        const saved = gallery.filter((g) => g.title === x.title);
        const p = pickPoster(x, saved);
        if (p.url) pushTo(posters, p.url, p.label, false);
      }
      return posters;
    }

    if (kind === "Core") {
      for (const x of dramas) {
        const saved = gallery.filter((g) => g.title === x.title);
        const imgs = x.meta?.id ? mediaImages[`${x.type}-${x.meta.id}`] : undefined;
        const c = pickCore(x, saved, imgs);
        if (c.url) pushTo(cores, c.url, c.label, c.wide);
      }
      return cores;
    }

    // Campur mode across multiple dramas: first pass spreads 1 image/drama alternating Poster & Core,
    // second pass fills leftover secondary images if maxCount exceeds drama count.
    const secondary: Tile[] = [];
    dramas.forEach((x, idx) => {
      const saved = gallery.filter((g) => g.title === x.title);
      const imgs = x.meta?.id ? mediaImages[`${x.type}-${x.meta.id}`] : undefined;
      const p = pickPoster(x, saved);
      const c = pickCore(x, saved, imgs);
      const hasCore = c.wide && Boolean(c.url);
      const preferCore = (idx + seedShuffle) % 2 === 1;
      if (preferCore && hasCore) {
        pushTo(cores, c.url, c.label, true);
        if (p.url) pushTo(secondary, p.url, p.label, false);
      } else if (p.url) {
        pushTo(posters, p.url, p.label, false);
        if (hasCore) pushTo(secondary, c.url, c.label, true);
      } else if (hasCore) {
        pushTo(cores, c.url, c.label, true);
      }
    });
    return [...interleaveBalanced(posters, cores), ...seededOrder(secondary, seedShuffle + 41)];
  }, [mode, targetDramas, gallery, mediaImages, kind, seedShuffle, extraDramas.length, selectedYear]);

  const fullPool = useMemo<Tile[]>(() => {
    if (!customTiles.length) return pool;
    const seen = new Set(customTiles.map((c) => normImgKey(c.src)));
    return [...customTiles, ...pool.filter((p) => !seen.has(normImgKey(p.src)))];
  }, [pool, customTiles]);

  useEffect(() => {
    if (!open || colorMood === "all" || !fullPool.length) {
      setScanningColor(false);
      return;
    }
    let cancelled = false;
    const scanList = fullPool.slice(0, 90);
    const missing = scanList.filter((t) => !colorMap[normImgKey(t.src)]);
    if (!missing.length) {
      setScanningColor(false);
      return;
    }
    setScanningColor(true);
    (async () => {
      for (let i = 0; i < missing.length; i += 12) {
        if (cancelled) break;
        const batch = missing.slice(i, i + 12);
        const res = await Promise.all(batch.map(async (t) => [normImgKey(t.src), (await getOrLoadSig(t.src))?.colors] as const));
        if (cancelled) break;
        setColorMap((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const [k, c] of res) {
            if (c && !next[k]) {
              next[k] = c;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
      if (!cancelled) setScanningColor(false);
    })();
    return () => { cancelled = true; };
  }, [open, colorMood, fullPool]);

  const excludedSet = useMemo(() => new Set(excluded.map(normImgKey)), [excluded]);
  const dupSet = useMemo(() => new Set(dupKeys), [dupKeys]);
  const tiles = useMemo(() => {
    const kept = fullPool.filter((t) => {
      const k = normImgKey(t.src);
      return !excludedSet.has(k) && !dupSet.has(k);
    });
    if (colorMood === "all") return maxCount > 0 ? kept.slice(0, maxCount) : kept;
    const spec = COLOR_MOODS.find((m) => m.id === colorMood)!;
    const scored = kept
      .map((t, idx) => {
        const sc = colorMap[normImgKey(t.src)]?.[colorMood] ?? 0;
        const jitter = ((idx * 37 + seedShuffle * 17) % 100) * 0.0008;
        return { t, sc, rank: sc + jitter };
      })
      .filter((it) => it.sc >= spec.threshold)
      .sort((a, b) => b.rank - a.rank)
      .map((it) => it.t);
    return maxCount > 0 ? scored.slice(0, maxCount) : scored;
  }, [fullPool, excludedSet, dupSet, maxCount, colorMood, colorMap, seedShuffle]);

  const collageTheme: ThemeSpec & { ink?: string } =
    collageThemeId === "auto"
      ? theme
      : collageThemeId === "minimal-dark" || collageThemeId === "cream"
      ? EXTRA_THEMES[collageThemeId]
      : THEMES[collageThemeId];

  const defaultHeading = mode === "single"
    ? (singleTitle || "Drama Collage")
    : mode === "genre"
    ? `${singleGenre} Collection`
    : mode === "multi-genre"
    ? (multiGenres.length ? multiGenres.join(" × ") : "Mix Genre")
    : mode === "year"
    ? `${selectedYear || "Yearly"} K-Drama Recap`
    : "My K-Drama Archive";

  const recapSummary = useMemo(() => {
    if (mode !== "year") return "";
    const watched = targetDramas.filter((x) => x.status === "Watched").length;
    const rated = targetDramas.filter((x) => x.rating > 0);
    const avg = rated.length ? (rated.reduce((s, x) => s + x.rating, 0) / rated.length).toFixed(1) : "";
    return [
      `${tiles.length} judul`,
      watched ? `${watched} ditonton` : "",
      avg ? `★ ${avg}` : "",
    ].filter(Boolean).join(" • ");
  }, [mode, targetDramas, tiles.length]);

  const heading = customTitle.trim() || defaultHeading;

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let cancelled = false;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { w: W, h: H } = RATIOS[ratio];
    canvas.width = W;
    canvas.height = H;

    (async () => {
      setRendering(true);
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, collageTheme.bg);
      grad.addColorStop(0.55, collageTheme.surface);
      grad.addColorStop(1, collageTheme.card);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 20, W * 0.85, H * 0.12, W * 0.65);
      glow.addColorStop(0, collageTheme.accent + "33");
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      const pad = 44;
      const headerH = showHeader ? 112 : 0;
      const footerH = 42;
      const gridX = pad;
      const gridY = pad + headerH;
      const gridW = W - pad * 2;
      const gridH = H - pad * 2 - headerH - footerH;

      if (showHeader) {
        ctx.fillStyle = collageTheme.ink ?? "#f3f0ff";
        ctx.font = "700 44px 'Space Grotesk', Inter, sans-serif";
        ctx.fillText(heading, pad, pad + 46, W - pad * 2);
        ctx.fillStyle = collageTheme.soft;
        ctx.font = "600 22px Inter, sans-serif";
        const sub = mode === "year"
          ? `${recapSummary} • ${[collageTheme.emoji, collageTheme.badge].filter(Boolean).join(" ")}`
          : `${tiles.length} ${mode === "single" ? "gambar" : "judul"} • ${kind} • ${[collageTheme.emoji, collageTheme.badge].filter(Boolean).join(" ")}`;
        ctx.fillText(sub, pad, pad + 82, W - pad * 2);
      }

      if (tiles.length > 0) {
        const bitmaps = await Promise.all(tiles.map((t) => loadCachedBitmap(toProxySrc(t.src, t.wide))));
        if (cancelled) return;

        // Visual perceptual deduplication (catches KO/EN/textless/re-uploaded clones with different file_path)
        const acceptedSigs: ImageSig[] = [];
        const newlyFoundDups: string[] = [];
        for (let i = 0; i < tiles.length; i++) {
          const bmp = bitmaps[i];
          if (!bmp) continue;
          const k = normImgKey(tiles[i].src);
          let sig = sigCache.get(k);
          if (sig === undefined) {
            sig = computeImageSig(bmp);
            sigCache.set(k, sig);
          }
          if (!sig) continue;
          if (acceptedSigs.some((prev) => isVisualDuplicate(sig!, prev))) {
            if (!dupSet.has(k)) newlyFoundDups.push(k);
          } else {
            acceptedSigs.push(sig);
          }
        }
        if (newlyFoundDups.length > 0) {
          setDupKeys((prev) => [...new Set([...prev, ...newlyFoundDups])]);
          return;
        }

        const layoutInputs = tiles.map((tile, index) => {
          const bmp = bitmaps[index];
          const aspect = bmp && bmp.width && bmp.height ? bmp.width / bmp.height : tile.wide ? 16 / 9 : 2 / 3;
          return { index, aspect };
        });

        const seed = seedShuffle + tiles.length * 13;
        const placed: PlacedTile[] =
          layoutStyle === "moodboard"
            ? computeMoodboardLayout(layoutInputs, gridX, gridY, gridW, gridH, gap, seed)
            : layoutStyle === "masonry"
            ? computeMasonryLayout(layoutInputs, gridX, gridY, gridW, gridH, gap, seed)
            : computeMosaicLayout(layoutInputs, gridX, gridY, gridW, gridH, gap, seed);

        const isMood = layoutStyle === "moodboard";
        const framePad = isMood ? 7 : 0;

        for (const p of placed) {
          const tile = tiles[p.index];
          const bmp = bitmaps[p.index];
          const cx = p.x + p.w / 2;
          const cy = p.y + p.h / 2;

          ctx.save();
          if (p.angle) {
            ctx.translate(cx, cy);
            ctx.rotate(p.angle);
            ctx.translate(-cx, -cy);
          }

          ctx.save();
          ctx.shadowColor = collageThemeId === "cream" ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.52)";
          ctx.shadowBlur = isMood ? 22 : 16;
          ctx.shadowOffsetY = isMood ? 8 : 6;
          roundRect(ctx, p.x, p.y, p.w, p.h, radius);
          ctx.fillStyle = isMood && collageThemeId === "cream" ? "#fffcf6" : collageTheme.card;
          ctx.fill();
          ctx.restore();

          const imgX = p.x + framePad;
          const imgY = p.y + framePad;
          const imgW = Math.max(8, p.w - framePad * 2);
          const imgH = Math.max(8, p.h - framePad * 2);
          const innerRadius = Math.max(0, radius - (isMood ? 4 : 0));

          ctx.save();
          roundRect(ctx, imgX, imgY, imgW, imgH, innerRadius);
          ctx.clip();

          if (bmp && bmp.width && bmp.height) {
            ctx.drawImage(bmp, 0, 0, bmp.width, bmp.height, imgX, imgY, imgW, imgH);
          }

          if (showLabels && mode !== "single" && imgW >= 95 && imgH >= 85) {
            const barH = Math.min(48, imgH * 0.3);
            const g = ctx.createLinearGradient(0, imgY + imgH - barH, 0, imgY + imgH);
            g.addColorStop(0, "rgba(0,0,0,0)");
            g.addColorStop(1, "rgba(0,0,0,0.82)");
            ctx.fillStyle = g;
            ctx.fillRect(imgX, imgY + imgH - barH, imgW, barH);
            ctx.fillStyle = "#ffffff";
            const fontSize = Math.max(11, Math.min(18, Math.round(Math.min(imgW, imgH) * 0.085)));
            ctx.font = `600 ${fontSize}px Inter, sans-serif`;
            ctx.fillText(tile.label, imgX + 10, imgY + imgH - 10, imgW - 20);
          }
          ctx.restore();

          ctx.save();
          roundRect(ctx, p.x, p.y, p.w, p.h, radius);
          ctx.strokeStyle = collageThemeId === "cream" ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.16)";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();

          ctx.restore();
        }
      } else {
        ctx.fillStyle = collageTheme.muted;
        ctx.font = "500 26px Inter, sans-serif";
        const emptyMsg = colorMood !== "all"
          ? scanningColor
            ? `Memindai gambar bernuansa ${COLOR_MOODS.find((m) => m.id === colorMood)?.label ?? colorMood}...`
            : `Belum ada gambar bernuansa ${COLOR_MOODS.find((m) => m.id === colorMood)?.label ?? colorMood} di pilihan ini.`
          : "Belum ada gambar untuk pilihan ini.";
        ctx.fillText(emptyMsg, pad, gridY + 60, W - pad * 2);
      }

      ctx.fillStyle = collageTheme.muted;
      ctx.font = "500 18px Inter, sans-serif";
      ctx.fillText("K-Drama Archive", pad, H - 18);

      if (!cancelled) setRendering(false);
    })();

    return () => { cancelled = true; };
  }, [open, tiles, dupSet, ratio, layoutStyle, seedShuffle, gap, radius, showHeader, showLabels, heading, recapSummary, collageTheme, collageThemeId, mode, kind, colorMood, scanningColor]);

  function addCustomPhotos(files: FileList | null) {
    if (!files?.length) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const src = String(reader.result || "");
        const el = new Image();
        el.onload = () => {
          const max = 1280;
          const scale = Math.min(1, max / Math.max(el.width, el.height));
          const tmp = document.createElement("canvas");
          tmp.width = Math.round(el.width * scale);
          tmp.height = Math.round(el.height * scale);
          const ctx = tmp.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(el, 0, 0, tmp.width, tmp.height);
          const dataUrl = tmp.toDataURL("image/jpeg", 0.9);
          const label = file.name.replace(/\.[^.]+$/, "") || "Foto Tambahan";
          setCustomTiles((prev) => [{ src: dataUrl, label, wide: tmp.width > tmp.height }, ...prev]);
        };
        el.src = src;
      };
      reader.readAsDataURL(file);
    });
  }

  function saveToArchive() {
    const canvas = canvasRef.current;
    if (!canvas || !onArchive || !tiles.length) return;
    const max = 1200;
    const scale = Math.min(1, max / Math.max(canvas.width, canvas.height));
    const tmp = document.createElement("canvas");
    tmp.width = Math.round(canvas.width * scale);
    tmp.height = Math.round(canvas.height * scale);
    const tctx = tmp.getContext("2d");
    if (!tctx) return;
    tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
    const dataUrl = tmp.toDataURL("image/jpeg", 0.82);
    const subtitle = mode === "year"
      ? `${recapSummary} • ${[collageTheme.emoji, collageTheme.name].filter(Boolean).join(" ")}`
      : `${tiles.length} ${mode === "single" ? "gambar" : "judul"} • ${kind} • ${[collageTheme.emoji, collageTheme.name].filter(Boolean).join(" ")}`;
    onArchive({ title: heading, subtitle, dataUrl, themeName: collageTheme.name });
    setArchivedFlash(true);
    setTimeout(() => setArchivedFlash(false), 2000);
  }

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    saveToArchive();
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "kolase-kdrama"}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }

  function openFullscreenZoom() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setFsZoom(1);
    setZoomSrc(canvas.toDataURL("image/png"));
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/80 p-2 backdrop-blur-xs sm:p-3" onClick={onClose}>
      <div role="dialog" aria-label="Buat Kolase" onClick={(e) => e.stopPropagation()} className="line grid max-h-[94dvh] w-full max-w-6xl gap-4 overflow-auto rounded-2xl bg-[var(--surface)] p-3.5 shadow-2xl sm:gap-5 sm:p-5 lg:grid-cols-[360px_1fr]">
        <div className="order-2 flex flex-col gap-3.5 overflow-y-auto pr-1 lg:order-1">
          <div className="flex items-center justify-between">
            <h2 className="!m-0 flex items-center gap-2 text-lg"><Sparkles size={18} className="text-[var(--soft)]" /> Buat Kolase</h2>
            <button type="button" className="muted rounded-lg p-1 hover:text-white" aria-label="Tutup" onClick={onClose}><X size={18} /></button>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--soft)]">Sumber Kolase</p>
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-3 gap-1.5">
                {([["single", "Satu Drama"], ["genre", "Satu Genre"], ["multi-genre", "Campuran"]] as const).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setMode(id)} className={"line rounded-lg px-2 py-1.5 text-xs font-semibold transition " + (mode === id ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--bg)] muted hover:text-white")}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {([["year", "Recap Tahun"], ["all", "Semua List"]] as const).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setMode(id)} className={"line rounded-lg px-2 py-1.5 text-xs font-semibold transition " + (mode === id ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--bg)] muted hover:text-white")}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === "year" && (
            <select aria-label="Pilih tahun recap" className="field text-sm" value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)}>
              {years.length
                ? years.map(([y, count]) => <option key={y} value={y}>Tahun {y} ({count} judul)</option>)
                : <option value="">Data tahun sedang dimuat...</option>}
            </select>
          )}

          {mode === "single" && (
            <select aria-label="Pilih drama" className="field text-sm" value={singleTitle} onChange={(e) => { setSingleTitle(e.target.value); setCustomTitle(e.target.value); }}>
              {all.map((x) => <option key={x.title}>{x.title}</option>)}
            </select>
          )}

          {mode === "genre" && (
            <select aria-label="Pilih genre" className="field text-sm" value={singleGenre} onChange={(e) => setSingleGenre(e.target.value)}>
              {genres.map((g) => <option key={g}>{g}</option>)}
            </select>
          )}

          {mode === "multi-genre" && (
            <div>
              <p className="mb-1 text-xs muted">Pilih 2+ genre:</p>
              <div className="flex flex-wrap gap-1.5">
                {genres.map((g) => {
                  const active = multiGenres.includes(g);
                  return (
                    <button key={g} type="button" onClick={() => setMultiGenres(active ? (multiGenres.length > 1 ? multiGenres.filter((v) => v !== g) : multiGenres) : [...multiGenres, g])} className={"line rounded-full px-2.5 py-1 text-[11px] font-semibold " + (active ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--bg)] muted")}>
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--soft)]">Tata Letak</p>
            <div className="grid grid-cols-3 gap-1.5">
              {([["mosaic", "Mosaic"], ["masonry", "Masonry"], ["moodboard", "Moodboard"]] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setLayoutStyle(id)} className={"line rounded-lg px-2 py-1.5 text-xs font-semibold transition " + (layoutStyle === id ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--bg)] muted hover:text-white")}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="mb-1 text-xs muted">Jenis Gambar</p>
              <select aria-label="Jenis gambar" className="field w-full text-xs" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                <option value="Poster">Poster</option>
                <option value="Core">Core / Scene</option>
                <option value="Campur">Poster + Core</option>
              </select>
            </div>
            <div>
              <p className="mb-1 text-xs muted">Rasio Kanvas</p>
              <select aria-label="Rasio kanvas" className="field w-full text-xs" value={ratio} onChange={(e) => setRatio(e.target.value as Ratio)}>
                {(Object.keys(RATIOS) as Ratio[]).map((r) => <option key={r} value={r}>{RATIOS[r].label}</option>)}
              </select>
            </div>
            <div>
              <p className="mb-1 text-xs muted">Jumlah Gambar</p>
              <select aria-label="Jumlah gambar" className="field w-full text-xs" value={maxCount} onChange={(e) => setMaxCount(+e.target.value)}>
                {[4, 6, 9, 12, 16, 25, 36].map((n) => <option key={n} value={n}>{n} gambar</option>)}
                <option value={0}>Semua ({mode === "single" ? "maks" : targetDramas.length})</option>
              </select>
            </div>
            {mode !== "single" && (
              <div>
                <p className="mb-1 text-xs muted">Filter Status</p>
                <select aria-label="Filter status kolase" className="field w-full text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
                  <option value="">Semua status</option>
                  <option value="Watched">Watched</option>
                  <option value="Watching">Watching</option>
                  <option value="Watchlist">Watchlist</option>
                  <option value="Favorit">Favorit saja</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="muted">Jarak (Gap)</span>
                <span className="num font-semibold text-[var(--soft)]">{gap}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                aria-label="Jarak antar gambar"
                value={gap}
                onChange={(e) => setGap(+e.target.value)}
                className="w-full cursor-pointer accent-[var(--accent)]"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="muted">Sudut (Radius)</span>
                <span className="num font-semibold text-[var(--soft)]">{radius}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={48}
                step={1}
                aria-label="Sudut"
                value={radius}
                onChange={(e) => setRadius(+e.target.value)}
                className="w-full cursor-pointer accent-[var(--accent)]"
              />
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs muted">Nuansa Warna Gambar</p>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_MOODS.map((m) => {
                const active = colorMood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setColorMood(m.id)}
                    aria-pressed={active}
                    className={"line flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition " + (active ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--bg)] muted hover:text-white")}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/25" style={{ background: m.dot }} />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1 text-xs muted">Tema Kolase</p>
            <select aria-label="Tema kolase" className="field w-full text-xs" value={collageThemeId} onChange={(e) => setCollageThemeId(e.target.value as CollageThemeId)}>
              <option value="auto">Ikuti Dashboard ({theme.name})</option>
              {EDITORIAL_THEME_IDS.map((id) => <option key={id} value={id}>{THEMES[id].name}</option>)}
              <option value="minimal-dark">Pure Dark</option>
              <option value="cream">Cream Paper</option>
            </select>
          </div>

          <input className="field text-xs" placeholder={`Judul kolase (${defaultHeading})`} aria-label="Judul kolase" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} />

          <div className="flex flex-wrap gap-2 text-xs">
            <button type="button" className="field py-1.5" aria-pressed={showHeader} onClick={() => setShowHeader(!showHeader)}>{showHeader ? "✓ Judul Kolase" : "Tanpa Judul"}</button>
            {mode !== "single" && <button type="button" className="field py-1.5" aria-pressed={showLabels} onClick={() => setShowLabels(!showLabels)}>{showLabels ? "✓ Nama Drama" : "Tanpa Nama"}</button>}
          </div>

          <div className="mt-auto flex flex-wrap gap-2 pt-2">
            <button type="button" className="field flex items-center gap-1.5 text-xs" onClick={() => setSeedShuffle((s) => s + 1)}><Shuffle size={14} /> Acak</button>
            <button type="button" className="field flex items-center gap-1.5 text-xs" onClick={saveToArchive} disabled={!tiles.length || rendering}>
              <BookmarkCheck size={14} /> {archivedFlash ? "Tersimpan!" : "Arsipkan"}
            </button>
            <button type="button" className="btn flex flex-1 items-center justify-center gap-1.5 text-sm" onClick={downloadPng} disabled={!tiles.length || rendering}>
              <Download size={15} /> {rendering ? "Menyiapkan..." : "Download"}
            </button>
          </div>
          {(fetching || scanningColor) && <p className="muted text-xs">{scanningColor ? "Memindai nuansa warna gambar..." : "Mengambil gambar dari TMDB..."}</p>}
        </div>

        <div className="order-1 flex min-w-0 flex-col gap-3 lg:order-2">
          <div className="line relative flex min-h-[240px] flex-1 flex-col rounded-2xl bg-[var(--bg)] p-2.5 sm:min-h-[340px] sm:p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span className="muted">Klik gambar untuk perbesar</span>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Perkecil preview" title="Perkecil" onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} disabled={zoom <= 1} className="line rounded-md bg-[var(--surface)] p-1 text-[var(--soft)] disabled:opacity-40"><ZoomOut size={13} /></button>
                <button type="button" aria-label="Reset zoom" title="Reset zoom" onClick={() => setZoom(1)} className="line num rounded-md bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--soft)]">{Math.round(zoom * 100)}%</button>
                <button type="button" aria-label="Perbesar preview" title="Perbesar" onClick={() => setZoom((z) => Math.min(3, +(z + 0.5).toFixed(1)))} disabled={zoom >= 3} className="line rounded-md bg-[var(--surface)] p-1 text-[var(--soft)] disabled:opacity-40"><ZoomIn size={13} /></button>
                <button type="button" aria-label="Buka layar penuh" title="Layar penuh" onClick={openFullscreenZoom} className="line ml-1 flex items-center gap-1 rounded-md bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--soft)] hover:border-[var(--accent)]"><Maximize2 size={12} /> Full</button>
              </div>
            </div>
            <div className={"flex flex-1 overflow-auto rounded-xl " + (zoom > 1 ? "max-h-[44dvh] items-start justify-start lg:max-h-[62vh]" : "items-center justify-center")}>
              <canvas
                ref={canvasRef}
                onClick={openFullscreenZoom}
                title="Klik untuk zoom layar penuh"
                style={zoom > 1 ? { width: `${Math.round(zoom * 520)}px`, maxWidth: "none", height: "auto" } : undefined}
                className={"cursor-zoom-in rounded-xl shadow-2xl " + (zoom === 1 ? "max-h-[40dvh] w-auto max-w-full lg:max-h-[60vh]" : "shrink-0")}
              />
            </div>
          </div>
          <div className="line rounded-xl bg-[var(--bg)] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--soft)]">Pilah Gambar ({tiles.length} dipakai{excluded.length ? ` • ${excluded.length} dihapus` : ""}{dupKeys.length ? ` • ${dupKeys.length} duplikat disaring` : ""})</span>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setPickerOpen(!pickerOpen)} className="line flex items-center gap-1 rounded-md bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--soft)] hover:border-[var(--accent)]">
                  <Plus size={11} /> Drama
                </button>
                <label className="line flex cursor-pointer items-center gap-1 rounded-md bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--soft)] hover:border-[var(--accent)]">
                  <ImagePlus size={11} /> Foto
                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addCustomPhotos(e.target.files); e.target.value = ""; }} />
                </label>
                {excluded.length > 0 && (
                  <button type="button" className="flex items-center gap-1 text-[var(--soft)] hover:underline" onClick={() => setExcluded([])}>
                    <RotateCcw size={12} /> Pulihkan
                  </button>
                )}
              </div>
            </div>
            {pickerOpen && (
              <div className="line mb-2.5 rounded-lg bg-[var(--surface)] p-2">
                <input
                  className="field mb-1.5 w-full py-1 text-xs"
                  placeholder="Cari judul dari koleksimu untuk ditambahkan..."
                  aria-label="Cari drama untuk ditambahkan ke kolase"
                  value={pickerQ}
                  onChange={(e) => setPickerQ(e.target.value)}
                />
                <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                  {all
                    .filter((x) => !targetDramas.some((t) => t.title === x.title) && x.title.toLowerCase().includes(pickerQ.toLowerCase()))
                    .slice(0, 24)
                    .map((x) => (
                      <button
                        key={x.title}
                        type="button"
                        onClick={() => setExtraDramas((prev) => (prev.includes(x.title) ? prev : [...prev, x.title]))}
                        className="line rounded-full bg-[var(--bg)] px-2 py-0.5 text-[11px] hover:border-[var(--accent)] hover:text-[var(--soft)]"
                      >
                        + {x.title}
                      </button>
                    ))}
                </div>
              </div>
            )}
            {extraDramas.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1 text-[11px]">
                <span className="muted">Ditambahkan:</span>
                {extraDramas.map((t) => (
                  <button key={t} type="button" onClick={() => setExtraDramas((prev) => prev.filter((v) => v !== t))} className="line flex items-center gap-1 rounded-full bg-[var(--card)] px-2 py-0.5 text-[var(--soft)]">
                    {t} <X size={10} />
                  </button>
                ))}
              </div>
            )}
            <div className="flex snap-x gap-2 overflow-x-auto pb-1">
              {tiles.map((t) => (
                <div key={t.src} className={"group relative shrink-0 snap-start overflow-hidden rounded-lg border border-white/10 bg-[var(--card)] " + (t.wide ? "w-20" : "w-12")}>
                  <img src={toProxySrc(t.src, false)} alt={t.label} title={t.label} className={t.wide ? "aspect-video w-full object-cover" : "aspect-[2/3] w-full object-cover"} />
                  <button
                    type="button"
                    title={`Hapus ${t.label} dari kolase`}
                    aria-label={`Hapus ${t.label}`}
                    onClick={() => {
                      const k = normImgKey(t.src);
                      if (customTiles.some((c) => normImgKey(c.src) === k)) {
                        setCustomTiles((prev) => prev.filter((c) => normImgKey(c.src) !== k));
                      } else {
                        setExcluded((prev) => [...prev, k]);
                      }
                    }}
                    className="absolute right-1 top-1 rounded-full bg-black/75 p-0.5 text-white transition hover:bg-red-500"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
              {excluded.length > 0 && fullPool.filter((t) => excludedSet.has(normImgKey(t.src))).map((t) => (
                <button key={t.src} type="button" title={`Kembalikan ${t.label}`} onClick={() => setExcluded((prev) => prev.filter((s) => normImgKey(s) !== normImgKey(t.src)))} className={"relative shrink-0 snap-start overflow-hidden rounded-lg border border-dashed border-white/25 opacity-45 transition hover:opacity-100 " + (t.wide ? "w-20" : "w-12")}>
                  <img src={toProxySrc(t.src, false)} alt={t.label} className={t.wide ? "aspect-video w-full object-cover grayscale" : "aspect-[2/3] w-full object-cover grayscale"} />
                  <span className="absolute inset-0 grid place-items-center bg-black/40 text-xs font-bold text-white">+</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      {zoomSrc && (
        <div className="fixed inset-0 z-40 flex flex-col bg-black/92 p-3 backdrop-blur-xs sm:p-5" onClick={() => setZoomSrc(null)}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm font-semibold text-white">{heading}</p>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label="Perkecil" onClick={() => setFsZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} disabled={fsZoom <= 1} className="line rounded-lg bg-[var(--surface)] p-1.5 text-white disabled:opacity-40"><ZoomOut size={15} /></button>
              <button type="button" onClick={() => setFsZoom(1)} className="line num rounded-lg bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-white">{Math.round(fsZoom * 100)}%</button>
              <button type="button" aria-label="Perbesar" onClick={() => setFsZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))} disabled={fsZoom >= 4} className="line rounded-lg bg-[var(--surface)] p-1.5 text-white disabled:opacity-40"><ZoomIn size={15} /></button>
              <button type="button" className="field ml-2 py-1 text-xs" onClick={downloadPng}><Download size={13} className="inline mr-1" />Download</button>
              <button type="button" aria-label="Tutup zoom" className="btn py-1 text-xs" onClick={() => setZoomSrc(null)}>Tutup</button>
            </div>
          </div>
          <div className={"flex flex-1 overflow-auto rounded-xl " + (fsZoom > 1 ? "items-start justify-start" : "items-center justify-center")} onClick={(e) => e.stopPropagation()}>
            <img
              src={zoomSrc}
              alt={heading}
              onClick={() => setFsZoom((z) => (z >= 2.5 ? 1 : +(z + 0.75).toFixed(2)))}
              style={fsZoom > 1 ? { width: `${Math.round(fsZoom * 75)}vw`, maxWidth: "none", height: "auto" } : undefined}
              className={"rounded-xl shadow-2xl " + (fsZoom === 1 ? "max-h-[84dvh] w-auto max-w-full cursor-zoom-in object-contain" : "shrink-0 cursor-zoom-out")}
            />
          </div>
        </div>
      )}
    </div>
  );
}
