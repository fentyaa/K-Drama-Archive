"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, animate, motion } from "motion/react";
import { Archive, BarChart3, CalendarClock, Check, Download, ExternalLink, LayoutGrid, Library, List as ListIcon, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Search, SlidersHorizontal, Sparkles, Heart, Trash2, Upload, X, ZoomIn, ZoomOut } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ArchivedCollage } from "@/components/CollageModal";
import DramaClips from "@/components/DramaClips";
import { AiringState, GENRES, Item, Meta, Personal, Status, seed } from "@/lib/collection";
import { getAllYtClips } from "@/lib/clips";
import { findDuplicateKeys, normImgKey } from "@/lib/imageDedupe";
import { createClient } from "@/lib/supabase/client";
import { EDITORIAL_THEME_IDS, THEMES, ThemeId, detectSeasonTheme } from "@/lib/themes";

const CollageModal = dynamic(() => import("@/components/CollageModal"), { ssr: false });

const NAV = [["My Collection", Library], ["Analytics", BarChart3], ["Recommendations", Sparkles], ["Archive", Archive]] as const;
const STATUS: Status[] = ["Watched", "Watching", "Watchlist"];
const STATUS_META: Record<Status, { pill: string; activeBtn: string; dot: string }> = {
  Watched: { pill: "bg-emerald-500/85 text-white border-emerald-300/30", activeBtn: "border-emerald-400/60 bg-emerald-500/20 text-emerald-200", dot: "bg-emerald-400" },
  Watching: { pill: "bg-amber-400/90 text-slate-950 border-amber-200/40", activeBtn: "border-amber-400/60 bg-amber-500/20 text-amber-200", dot: "bg-amber-400" },
  Watchlist: { pill: "bg-sky-500/85 text-white border-sky-300/30", activeBtn: "border-sky-400/60 bg-sky-500/20 text-sky-200", dot: "bg-sky-400" },
};
const AIRING_META: Record<AiringState, { label: string; pill: string }> = {
  ongoing: { label: "On Going", pill: "border-emerald-400/50 bg-emerald-500/25 text-emerald-200" },
  ended: { label: "Tamat", pill: "border-slate-400/35 bg-slate-500/25 text-slate-200" },
  upcoming: { label: "Segera", pill: "border-amber-400/50 bg-amber-500/25 text-amber-200" },
};
const img = (p: string) => (p.startsWith("http") || p.startsWith("data:") ? p : "https://image.tmdb.org/t/p/w342" + p);
const imgFull = (p: string, wide = false) => (p.startsWith("http") || p.startsWith("data:") ? p : `https://image.tmdb.org/t/p/${wide ? "w1280" : "w780"}${p}`);
const imgFace = (p: string) => "https://image.tmdb.org/t/p/w185" + p;
type CastMember = { id: number; name: string; photo: string | null; character: string };
type ActorHit = { id: number; name: string; photo: string | null; knownFor?: string };
type TopCast = ActorHit & { total: number; ids: number[] };
type TmdbImage = { path: string; lang: string; width: number; height: number; season?: number };
type DramaImages = { posters: TmdbImage[]; backdrops: TmdbImage[] };
type GalleryItem = { id: string; title: string; url: string; kind: "Poster" | "Core"; added: number };
type Rec = Meta & { title: string; type?: "Drama" | "Movie"; genres?: string[]; archiveGenres?: string[]; why: string[]; actors?: { id: number; name: string; photo: string | null }[]; score: number };
type SearchHit = Meta & { title: string; type: "Drama" | "Movie"; lang: string; genres?: string[]; archiveGenres?: string[] };
const EMPTY_FORM = { title: "", genres: [GENRES[0]] as string[], type: "Drama" as "Drama" | "Movie", status: "Watched" as Status, rating: 0, favorite: false, watchYear: "", meta: undefined as Meta | undefined };
const WATCH_YEARS = Array.from({ length: Math.max(12, new Date().getFullYear() - 2014) }, (_, i) => String(new Date().getFullYear() - i));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const fmtRelease = (date?: string, year?: string) => {
  if (date && /^\d{4}-\d{2}/.test(date)) {
    const [y, m] = date.split("-");
    const name = MONTHS[+m - 1];
    if (name) return `${name} ${y}`;
  }
  return year || "";
};
const releaseKey = (x: Item, latest = false) => {
  if (latest && x.meta?.seasons?.length) {
    const last = x.meta.seasons[x.meta.seasons.length - 1];
    if (last?.date || last?.year) return last.date || `${last.year}-00-00`;
  }
  return x.meta?.date || (x.meta?.year ? `${x.meta.year}-00-00` : "");
};
const itemReleaseYears = (x: Item) => [...new Set([x.meta?.year, ...(x.meta?.seasons?.map((s) => s.year) ?? [])].filter(Boolean) as string[])];
const fmtItemRelease = (x: Item) => {
  const s = x.meta?.seasons;
  if (s && s.length > 1) {
    const first = s[0].year;
    const last = s[s.length - 1].year;
    return first === last ? `${first} (${s.length}S)` : `${first}–${last} (${s.length}S)`;
  }
  return fmtRelease(x.meta?.date, x.meta?.year);
};

function toggleGenreList(list: string[], g: string) {
  if (list.includes(g)) return list.length > 1 ? list.filter((x) => x !== g) : list;
  return [...list, g];
}

function ActorAvatar({ name, photo, size = "md" }: { name: string; photo: string | null; size?: "sm" | "md" }) {
  const cls = size === "sm" ? "h-6 w-6 text-[10px]" : "h-9 w-9 text-xs";
  return photo
    ? <img src={imgFace(photo)} alt={name} className={`${cls} shrink-0 rounded-full object-cover bg-[var(--surface)]`} />
    : <span className={`${cls} line num flex shrink-0 items-center justify-center rounded-full bg-[var(--surface)]`}>{name.slice(0, 2).toUpperCase()}</span>;
}

function Count({ to, digits = 0 }: { to: number; digits?: number }) {
  const [v, set] = useState(0);
  useEffect(() => { const a = animate(0, to, { duration: 1, onUpdate: set }); return () => a.stop(); }, [to]);
  return <>{v.toFixed(digits)}</>;
}
function Poster({ x, i, onClick, loading, images, savedPosters, onNeedImages }: { x: Item; i: number; onClick: () => void; loading: boolean; images?: DramaImages; savedPosters?: string[]; onNeedImages?: (x: Item) => void }) {
  const [hovered, setHovered] = useState(false);
  const [slide, setSlide] = useState(0);
  const [prevSlide, setPrevSlide] = useState(0);
  const slides = (() => {
    const raw = [
      ...(x.meta?.poster ? [x.meta.poster] : []),
      ...(savedPosters ?? []),
      ...(images?.posters.map((p) => p.path) ?? []),
    ];
    const seen = new Set<string>();
    return raw.filter((u) => {
      const k = normImgKey(u);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  })();

  const go = (next: number) => {
    setSlide((cur) => {
      if (cur !== next) setPrevSlide(cur);
      return next;
    });
  };

  useEffect(() => {
    if (!hovered || slides.length <= 1) {
      go(0);
      return;
    }
    let iv: ReturnType<typeof setInterval> | undefined;
    const t = setTimeout(() => {
      go(1 % slides.length);
      iv = setInterval(() => {
        setSlide((cur) => {
          setPrevSlide(cur);
          return (cur + 1) % slides.length;
        });
      }, 2400);
    }, 650);
    return () => { clearTimeout(t); if (iv) clearInterval(iv); };
  }, [hovered, slides.length]);

  const curIdx = slide % (slides.length || 1);
  const prevIdx = prevSlide % (slides.length || 1);
  const curPoster = slides[curIdx];
  const prevPoster = slides[prevIdx];
  const nextPoster = hovered && slides.length > 1 ? slides[(curIdx + 1) % slides.length] : undefined;

  return (
    <motion.button
      onClick={onClick}
      onPointerEnter={() => { setHovered(true); onNeedImages?.(x); }}
      onPointerLeave={() => { setHovered(false); go(0); }}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 6) * 0.015 }}
      whileHover={{ scale: 1.03 }}
      className="group relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--card)] text-left shadow-xl"
    >
      {curPoster ? (
        <>
          {prevPoster && <img src={img(prevPoster)} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />}
          <motion.img
            key={`${curIdx}-${curPoster}`}
            src={img(curPoster)}
            alt={x.title}
            loading="lazy"
            initial={prevIdx === curIdx ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: hovered ? 0.7 : 0.35, ease: "easeOut" }}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </>
      ) : (
        <span className={"num flex h-full items-center p-3 " + (loading ? "animate-pulse" : "")}>{x.title}</span>
      )}
      {nextPoster && <img src={img(nextPoster)} alt="" aria-hidden className="hidden" />}
      <span className={`absolute left-2 top-2 z-10 rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm ${STATUS_META[x.status].pill}`}>{x.status}</span>
      {x.meta?.airing === "ongoing" && (
        <span className="absolute left-2 top-8 z-10 rounded-full border border-emerald-400/50 bg-emerald-600/85 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          ● On Going
        </span>
      )}
      {x.meta?.airing === "upcoming" && (
        <span className="absolute left-2 top-8 z-10 rounded-full border border-amber-300/50 bg-amber-500/85 px-2 py-0.5 text-[10px] font-semibold text-slate-950 backdrop-blur-sm">
          Segera
        </span>
      )}
      {x.meta?.nextSeason && (
        <span className={`absolute left-2 z-10 rounded-full border border-fuchsia-300/40 bg-fuchsia-600/85 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm ${x.meta?.airing && x.meta.airing !== "ended" ? "top-14" : "top-8"}`}>
          S{x.meta.nextSeason.season} {x.meta.nextSeason.date ? x.meta.nextSeason.date.slice(0, 4) : "Soon"}
        </span>
      )}
      {x.favorite && <Heart size={16} className="absolute right-2 top-2 z-10 fill-[var(--soft)] text-[var(--soft)]" aria-label="Favorit" />}
      {hovered && slides.length > 1 && <span className="absolute right-2 bottom-2 z-10 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--soft)] backdrop-blur-xs">{curIdx + 1}/{slides.length}</span>}
      <span className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5 pt-8 text-[11px] opacity-100 transition md:p-3 md:pt-10 md:text-xs md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100">
        <b className="block truncate text-xs sm:text-sm pr-6">{x.title}</b>
        <span className="hidden sm:inline">{[fmtItemRelease(x), x.meta?.airing ? AIRING_META[x.meta.airing].label : "", x.genres.join(", "), x.rating ? "★ " + x.rating : ""].filter(Boolean).join(" • ")}</span>
        <span className="sm:hidden">{[fmtItemRelease(x), x.meta?.airing ? AIRING_META[x.meta.airing].label : "", x.rating ? "★ " + x.rating : ""].filter(Boolean).join(" • ")}</span>
      </span>
    </motion.button>
  );
}

export default function App() {
  const [page, setPage] = useState<string>("My Collection");
  const [mine, setMine] = useState<Record<string, Personal>>({});
  const [custom, setCustom] = useState<Item[]>([]);
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [f, setF] = useState({ genre: "", year: "", status: "", airing: "", type: "", rating: "", fav: false, nextSeason: false });
  const [sort, setSort] = useState("date-desc");
  const [list, setList] = useState(false);
  const [colFilterOpen, setColFilterOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [casts, setCasts] = useState<Record<string, CastMember[]>>({});
  const [castLoading, setCastLoading] = useState(false);
  const [topCast, setTopCast] = useState<TopCast[] | null>(null);
  const [topCastSig, setTopCastSig] = useState("");
  const [topCastLoading, setTopCastLoading] = useState(false);
  const [mediaImages, setMediaImages] = useState<Record<string, DramaImages>>({});
  const [imagesLoading, setImagesLoading] = useState(false);
  const fetchingImgs = useRef(new Set<string>());
  const dedupedImgKeys = useRef(new Set<string>());
  const lastTmdbSyncRef = useRef<number>(Date.now());
  const lastArchiveAtRef = useRef<number>(0);
  const lastArchiveCheckRef = useRef<number>(0);
  const clientIdRef = useRef<string>("");
  const rtChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const [tmdbSyncing, setTmdbSyncing] = useState(false);
  const diskRef = useRef({
    mine: {} as Record<string, Personal>,
    custom: [] as Item[],
    gallery: [] as GalleryItem[],
    collages: [] as ArchivedCollage[],
    ytClips: [] as unknown[],
    themePref: "auto" as "auto" | ThemeId,
  });
  const [modalImgTab, setModalImgTab] = useState<"Tersimpan" | "Poster" | "Core">("Poster");
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [customImgUrl, setCustomImgUrl] = useState("");
  const [lightbox, setLightbox] = useState<{ url: string; title: string; kind: "Poster" | "Core"; season?: number } | null>(null);
  const [collageOpen, setCollageOpen] = useState(false);
  const [collageDrama, setCollageDrama] = useState<string | undefined>(undefined);
  const [collages, setCollages] = useState<ArchivedCollage[]>([]);
  const [collagePreview, setCollagePreview] = useState<ArchivedCollage | null>(null);
  const [archiveZoom, setArchiveZoom] = useState(1);
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [recMode, setRecMode] = useState<"history" | "cast" | "actor" | "discover" | "releases" | "search">("history");
  const [recLoading, setRecLoading] = useState(false);
  const [recF, setRecF] = useState({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" });
  const recMetaRef = useRef<Record<string, Meta>>({});
  const [relYear, setRelYear] = useState(() => String(new Date().getFullYear()));
  const [relMonth, setRelMonth] = useState(() => String(new Date().getMonth() + 1));
  const [relMatchOnly, setRelMatchOnly] = useState(true);
  const [newReleaseSpot, setNewReleaseSpot] = useState<{ label: string; items: Rec[] }>({ label: "", items: [] });
  const spotLoadedRef = useRef(false);
  const [recSearchKind, setRecSearchKind] = useState<"drama" | "actor">("drama");
  const [recSearchQ, setRecSearchQ] = useState("");
  const [recFilterOpen, setRecFilterOpen] = useState(false);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [skippedOwned, setSkippedOwned] = useState(0);
  const [activeActor, setActiveActor] = useState<ActorHit | null>(null);
  const [actorHits, setActorHits] = useState<ActorHit[]>([]);
  const [actorSearching, setActorSearching] = useState(false);
  const [themePref, setThemePref] = useState<"auto" | ThemeId>("classic");
  const [autoTheme, setAutoTheme] = useState<ThemeId>("classic");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [tmdbQ, setTmdbQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [addErr, setAddErr] = useState("");
  const [genreAutoTag, setGenreAutoTag] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  function broadcastSync(updatedAt: number) {
    if (!updatedAt || !rtChannelRef.current) return;
    rtChannelRef.current.send({
      type: "broadcast",
      event: "sync",
      payload: { updatedAt, clientId: clientIdRef.current },
    }).catch(() => { });
  }

  function applyRemoteState(srv: { mine?: Record<string, Personal>; custom?: Item[]; gallery?: GalleryItem[]; collages?: ArchivedCollage[]; ytClips?: unknown[]; themePref?: string; updatedAt?: number }) {
    const srvTs = Number(srv.updatedAt) || 0;
    if (srvTs <= lastArchiveAtRef.current) return;
    lastArchiveAtRef.current = srvTs;

    const nextMine = srv.mine ?? {};
    const nextCustom = Array.isArray(srv.custom) ? srv.custom : [];
    const nextGallery = Array.isArray(srv.gallery) ? srv.gallery : [];
    const nextCollages = Array.isArray(srv.collages) ? srv.collages : [];
    const nextYtClips = Array.isArray(srv.ytClips) ? srv.ytClips : [];
    const nextTheme = typeof srv.themePref === "string" && (srv.themePref === "auto" || srv.themePref in THEMES) ? (srv.themePref as "auto" | ThemeId) : "auto";

    setMine(nextMine);
    setCustom(nextCustom);
    setGallery(nextGallery);
    setCollages(nextCollages);
    setThemePref(nextTheme);
    diskRef.current = { mine: nextMine, custom: nextCustom, gallery: nextGallery, collages: nextCollages, ytClips: nextYtClips, themePref: nextTheme };

    try {
      localStorage.setItem("archive", JSON.stringify(nextMine));
      localStorage.setItem("archive-custom", JSON.stringify(nextCustom));
      localStorage.setItem("archive-gallery", JSON.stringify(nextGallery));
      localStorage.setItem("archive-yt-clips", JSON.stringify(nextYtClips));
      localStorage.setItem("archive-theme", nextTheme);
    } catch { }
  }

  async function pullLatestArchive() {
    lastArchiveCheckRef.current = Date.now();
    try {
      const r = await fetch("/api/archive", { cache: "no-store" });
      if (!r.ok) return;
      const srv = await r.json();
      if (srv) applyRemoteState(srv);
    } catch { }
  }

  function syncDisk(patch: Partial<typeof diskRef.current>, reset = false) {
    diskRef.current = reset
      ? { mine: {}, custom: [], gallery: [], collages: [], ytClips: [], themePref: "auto" }
      : { ...diskRef.current, ...patch };
    fetch("/api/archive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reset ? { reset: true, ...diskRef.current } : patch),
      keepalive: true,
    })
      .then(async (r) => {
        if (!r.ok) {
          setError("Gagal menyimpan perubahan ke disk server.");
          return;
        }
        const d = await r.json().catch(() => null);
        if (d && typeof d.updatedAt === "number" && d.updatedAt > lastArchiveAtRef.current) {
          lastArchiveAtRef.current = d.updatedAt;
          broadcastSync(d.updatedAt);
        }
      })
      .catch(() => setError("Gagal terhubung ke server penyimpanan lokal."));
  }

  async function syncCustomTmdb(list: Item[], fresh = false) {
    const targets = list.filter((x) => x.meta?.id).map((x) => ({ id: x.meta!.id, type: x.type }));
    if (!targets.length) return;
    try {
      const r = await fetch("/api/tmdb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: targets, fresh }),
      });
      if (!r.ok) return;
      const d = await r.json();
      const byId = (d?.byId ?? {}) as Record<string, Meta>;
      const latestCustom = diskRef.current.custom;
      let changed = false;
      const updated = latestCustom.map((x) => {
        if (!x.meta?.id) return x;
        const freshMeta = byId[`${x.type}-${x.meta.id}`];
        if (!freshMeta) return x;
        const merged: Meta = { ...x.meta, ...freshMeta };
        if (JSON.stringify(x.meta) === JSON.stringify(merged)) return x;
        changed = true;
        return { ...x, meta: merged };
      });
      if (changed) {
        setCustom(updated);
        try { localStorage.setItem("archive-custom", JSON.stringify(updated)); } catch { }
        syncDisk({ custom: updated });
      }
    } catch { }
  }

  async function refreshTmdb(fresh = true) {
    if (tmdbSyncing) return;
    setTmdbSyncing(true);
    try {
      const r = await fetch(`/api/tmdb${fresh ? "?fresh=1" : ""}`);
      if (r.ok) {
        const d = await r.json();
        setMeta(d);
      }
      await syncCustomTmdb(diskRef.current.custom, fresh);
      spotLoadedRef.current = false;
      lastTmdbSyncRef.current = Date.now();
    } catch { } finally {
      setTmdbSyncing(false);
    }
  }

  useEffect(() => {
    clientIdRef.current = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setAutoTheme(detectSeasonTheme());
    let localTheme: "auto" | ThemeId = "auto";
    let localMine: Record<string, Personal> = {};
    let localGallery: GalleryItem[] = [];
    let localCollages: ArchivedCollage[] = [];
    let localCustom: Item[] = [];
    const localYtClips = getAllYtClips();

    try {
      const sb = localStorage.getItem("archive-sidebar");
      if (sb === "0") setSidebarOpen(false);
    } catch { }
    try {
      const t = localStorage.getItem("archive-theme") as "auto" | ThemeId | null;
      if (t && (t === "auto" || t in THEMES)) {
        localTheme = t;
        setThemePref(t);
      }
    } catch { }
    try {
      localMine = JSON.parse(localStorage.getItem("archive") || "{}");
      setMine(localMine);
    } catch { }
    try {
      localGallery = JSON.parse(localStorage.getItem("archive-gallery") || "[]");
      setGallery(localGallery);
    } catch { }
    try {
      localCollages = JSON.parse(localStorage.getItem("archive-collages") || "[]");
      setCollages(localCollages);
    } catch { }
    try {
      const saved = JSON.parse(localStorage.getItem("archive-custom") || "[]") as (Item & { genre?: string })[];
      localCustom = saved.map((x) => ({
        ...x,
        genres: Array.isArray(x.genres) && x.genres.length ? x.genres : typeof x.genre === "string" ? [x.genre] : [GENRES[0]],
      }));
      setCustom(localCustom);
    } catch { }

    diskRef.current = { mine: localMine, custom: localCustom, gallery: localGallery, collages: localCollages, ytClips: localYtClips, themePref: localTheme };

    fetch("/api/archive", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((srv) => {
        lastArchiveCheckRef.current = Date.now();
        if (!srv) {
          syncCustomTmdb(localCustom, false);
          return;
        }
        const srvTs = Number(srv.updatedAt) || 0;
        if (srvTs > lastArchiveAtRef.current) lastArchiveAtRef.current = srvTs;
        const hasServer = srvTs > 0;
        const nextMine: Record<string, Personal> = hasServer ? { ...localMine, ...(srv.mine || {}) } : localMine;
        const nextCustom: Item[] = hasServer ? (srv.custom || []) : localCustom;
        const nextGallery: GalleryItem[] = hasServer ? (srv.gallery || []) : localGallery;
        const nextCollages: ArchivedCollage[] = hasServer ? (srv.collages || []) : localCollages;
        const nextYtClips = hasServer && Array.isArray(srv.ytClips) && srv.ytClips.length ? srv.ytClips : localYtClips;
        const srvTheme = typeof srv.themePref === "string" && (srv.themePref === "auto" || srv.themePref in THEMES) ? (srv.themePref as "auto" | ThemeId) : localTheme;
        const nextTheme = hasServer ? srvTheme : localTheme;

        setMine(nextMine);
        setCustom(nextCustom);
        setGallery(nextGallery);
        setCollages(nextCollages);
        setThemePref(nextTheme);
        diskRef.current = { mine: nextMine, custom: nextCustom, gallery: nextGallery, collages: nextCollages, ytClips: nextYtClips, themePref: nextTheme };

        // Free localStorage from large base64 collages so lightweight status/custom saves never hit 5MB quota
        try {
          localStorage.removeItem("archive-collages");
          localStorage.setItem("archive", JSON.stringify(nextMine));
          localStorage.setItem("archive-custom", JSON.stringify(nextCustom));
          localStorage.setItem("archive-yt-clips", JSON.stringify(nextYtClips));
          localStorage.setItem("archive-theme", nextTheme);
        } catch { }

        const needsInitialMigration =
          !hasServer &&
          (Object.keys(localMine).length > 0 || localCustom.length > 0 || localGallery.length > 0 || localCollages.length > 0 || localYtClips.length > 0 || localTheme !== "auto");
        const hasExtraLocalMine = hasServer && Object.keys(localMine).some((k) => !(k in (srv.mine || {})));
        const hasExtraLocalClips = hasServer && localYtClips.length > 0 && (!Array.isArray(srv.ytClips) || srv.ytClips.length === 0);
        if (needsInitialMigration || hasExtraLocalMine || hasExtraLocalClips) {
          syncDisk({ mine: nextMine, custom: nextCustom, gallery: nextGallery, collages: nextCollages, ytClips: nextYtClips, themePref: nextTheme });
        }
        syncCustomTmdb(nextCustom, false);
      })
      .catch(() => { });

    fetch("/api/tmdb").then(async (r) => { const d = await r.json(); r.ok ? setMeta(d) : setError(d.error); lastTmdbSyncRef.current = Date.now(); }).catch(() => setError("Metadata gagal dimuat.")).finally(() => setLoading(false));

    let rtCleanup: (() => void) | undefined;
    try {
      const sb = createClient();
      const ch = sb.channel("kdrama-archive-sync");
      rtChannelRef.current = ch;
      ch.on("broadcast", { event: "sync" }, ({ payload }) => {
        const p = payload as { updatedAt?: number; clientId?: string } | null;
        if (!p || p.clientId === clientIdRef.current) return;
        if (typeof p.updatedAt === "number" && p.updatedAt <= lastArchiveAtRef.current) return;
        pullLatestArchive();
      }).subscribe();
      rtCleanup = () => {
        rtChannelRef.current = null;
        sb.removeChannel(ch).catch(() => { });
      };
    } catch { }

    const onClipSynced = (e: Event) => {
      const detail = (e as CustomEvent<{ updatedAt?: number; ytClips?: unknown[] }>).detail;
      if (detail?.ytClips) diskRef.current = { ...diskRef.current, ytClips: detail.ytClips };
      if (typeof detail?.updatedAt === "number" && detail.updatedAt > lastArchiveAtRef.current) {
        lastArchiveAtRef.current = detail.updatedAt;
        broadcastSync(detail.updatedAt);
      }
    };

    const syncOnWake = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastArchiveCheckRef.current > 3000) pullLatestArchive();
      if (Date.now() - lastTmdbSyncRef.current > 5 * 60 * 1000) refreshTmdb(false);
    };

    const tmdbTimer = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - lastTmdbSyncRef.current >= 5 * 60 * 1000) {
        refreshTmdb(false);
      }
    }, 5 * 60 * 1000);

    document.addEventListener("visibilitychange", syncOnWake);
    window.addEventListener("focus", syncOnWake);
    window.addEventListener("kdrama-archive-synced", onClipSynced);
    return () => {
      clearInterval(tmdbTimer);
      document.removeEventListener("visibilitychange", syncOnWake);
      window.removeEventListener("focus", syncOnWake);
      window.removeEventListener("kdrama-archive-synced", onClipSynced);
      rtCleanup?.();
    };
  }, []);

  const all: Item[] = [...seed, ...custom].map((x) => {
    const p = mine[x.title];
    const baseMeta = x.meta ?? meta[x.title];
    return {
      ...x,
      ...p,
      genres: p?.genres?.length ? p.genres : x.genres,
      meta: baseMeta ? { ...baseMeta, poster: p?.poster ?? baseMeta.poster } : p?.poster ? { id: 0, poster: p.poster, year: "", overview: "" } : undefined,
    };
  });
  const save = (x: Item, patch: Partial<Personal>) => {
    const prev = mine[x.title];
    const next = {
      ...mine,
      [x.title]: {
        status: x.status,
        rating: x.rating,
        favorite: x.favorite,
        ...(prev?.genres ? { genres: prev.genres } : {}),
        ...(prev?.poster ? { poster: prev.poster } : {}),
        ...(prev?.watchYear ? { watchYear: prev.watchYear } : {}),
        ...patch,
      },
    };
    setMine(next);
    try {
      localStorage.removeItem("archive-collages");
      localStorage.setItem("archive", JSON.stringify(next));
    } catch { }
    syncDisk({ mine: next });
  };
  const saveGallery = (next: GalleryItem[]) => {
    setGallery(next);
    try { localStorage.setItem("archive-gallery", JSON.stringify(next)); } catch { }
    syncDisk({ gallery: next });
  };
  const saveCollages = (next: ArchivedCollage[]) => {
    setCollages(next);
    try { localStorage.removeItem("archive-collages"); } catch { }
    syncDisk({ collages: next });
  };
  const addArchivedCollage = (c: Omit<ArchivedCollage, "id" | "createdAt">) => {
    if (collages[0]?.dataUrl === c.dataUrl) return;
    saveCollages([{ ...c, id: `col-${Date.now()}`, createdAt: Date.now() }, ...collages]);
  };
  function exportBackup() {
    const payload = { mine, custom, gallery, collages, ytClips: getAllYtClips(), exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kdrama-archive-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  }
  function importBackup(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(String(reader.result || "{}"));
        const patch: Partial<typeof diskRef.current> = {};
        if (d.mine && typeof d.mine === "object") {
          setMine(d.mine);
          patch.mine = d.mine;
          try { localStorage.setItem("archive", JSON.stringify(d.mine)); } catch { }
        }
        if (Array.isArray(d.custom)) { setCustom(d.custom); patch.custom = d.custom; try { localStorage.setItem("archive-custom", JSON.stringify(d.custom)); } catch { } }
        if (Array.isArray(d.gallery)) { setGallery(d.gallery); patch.gallery = d.gallery; try { localStorage.setItem("archive-gallery", JSON.stringify(d.gallery)); } catch { } }
        if (Array.isArray(d.collages)) { setCollages(d.collages); patch.collages = d.collages; }
        if (Array.isArray(d.ytClips)) { patch.ytClips = d.ytClips; try { localStorage.setItem("archive-yt-clips", JSON.stringify(d.ytClips)); } catch { } }
        syncDisk(patch);
      } catch { setError("File backup tidak valid."); }
    };
    reader.readAsText(file);
  }
  const inGallery = (title: string, url: string) => gallery.some((g) => g.title === title && normImgKey(g.url) === normImgKey(url));
  const toggleGalleryItem = (title: string, url: string, kind: "Poster" | "Core") => {
    if (inGallery(title, url)) saveGallery(gallery.filter((g) => !(g.title === title && normImgKey(g.url) === normImgKey(url))));
    else saveGallery([{ id: `${title}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title, url, kind, added: Date.now() }, ...gallery]);
  };
  function addUrlImage(title: string, url: string, kind: "Poster" | "Core") {
    const clean = url.trim();
    if (!clean || !title) return;
    if (!inGallery(title, clean)) toggleGalleryItem(title, clean, kind);
    setCustomImgUrl("");
  }
  function uploadLocalImage(title: string, file: File | undefined, kind: "Poster" | "Core") {
    if (!file || !title) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || "");
      const el = new Image();
      el.onload = () => {
        const max = 960;
        const scale = Math.min(1, max / Math.max(el.width, el.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(el.width * scale);
        canvas.height = Math.round(el.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL("image/jpeg", 0.82);
        if (!inGallery(title, compressed)) toggleGalleryItem(title, compressed, kind);
      };
      el.src = src;
    };
    reader.readAsDataURL(file);
  }
  const saveCustom = (next: Item[]) => {
    setCustom(next);
    try {
      localStorage.removeItem("archive-collages");
      localStorage.setItem("archive-custom", JSON.stringify(next));
    } catch { }
    syncDisk({ custom: next });
  };
  const closeAdd = () => { setAddOpen(false); setTmdbQ(""); setHits([]); setAddErr(""); setGenreAutoTag(false); setForm(EMPTY_FORM); };
  async function autoDetectGenres(id: number, type: "Drama" | "Movie", fallback?: string[]) {
    try {
      const r = await fetch(`/api/tmdb?inferGenre=${id}&media=${type}`);
      if (!r.ok) return;
      const d = await r.json();
      setForm((prev) => {
        if (prev.meta?.id !== id) return prev;
        let nextMeta = Array.isArray(d.seasons) ? { ...prev.meta, seasons: d.seasons } : prev.meta;
        if (d.nextSeason) nextMeta = { ...nextMeta, nextSeason: d.nextSeason };
        if (d.airing) nextMeta = { ...nextMeta, airing: d.airing };
        if (d.nextEp) nextMeta = { ...nextMeta, nextEp: d.nextEp };
        if (Array.isArray(d.genres) && d.genres.length) return { ...prev, genres: d.genres, meta: nextMeta };
        if (fallback?.length) return { ...prev, genres: fallback, meta: nextMeta };
        return { ...prev, meta: nextMeta };
      });
      if (Array.isArray(d.genres) && d.genres.length) setGenreAutoTag(true);
    } catch { }
  }
  async function searchTmdb(e: React.FormEvent) {
    e.preventDefault();
    const query = tmdbQ.trim();
    if (!query) return;
    setSearching(true); setAddErr("");
    try {
      const r = await fetch("/api/tmdb?search=" + encodeURIComponent(query));
      const d = await r.json();
      if (!r.ok) { setAddErr(d.error || "Pencarian TMDB gagal."); setHits([]); }
      else { setHits(d); if (!d.length) setAddErr("Tidak ditemukan di TMDB. Kamu tetap bisa isi judul secara manual di bawah."); }
    } catch { setAddErr("Gagal terhubung ke TMDB."); }
    finally { setSearching(false); }
  }
  async function enrichCustomItem(title: string, hintId?: number, hintType: "Drama" | "Movie" = "Drama") {
    try {
      let id = hintId;
      let kind = hintType;
      let baseMeta: Partial<Meta> | undefined;
      let inferred: string[] | undefined;
      if (!id) {
        const sr = await fetch(`/api/tmdb?search=${encodeURIComponent(title)}`);
        if (!sr.ok) return;
        const hits = (await sr.json()) as SearchHit[];
        const best = hits.find((h) => h.lang === "ko" && h.title.toLowerCase() === title.toLowerCase()) ?? hits.find((h) => h.lang === "ko") ?? hits[0];
        if (!best?.id) return;
        id = best.id;
        kind = best.type;
        baseMeta = { id: best.id, poster: best.poster, year: best.year, date: best.date, overview: best.overview };
        inferred = best.archiveGenres;
      }
      const ir = await fetch(`/api/tmdb?inferGenre=${id}&media=${kind}`);
      const d = ir.ok ? await ir.json() : null;
      // Warm trailer endpoint so clips/trailers are ready right away
      fetch(`/api/tmdb?videos=${id}&media=${kind}`).catch(() => { });
      const latest = diskRef.current.custom;
      let changed = false;
      const updated = latest.map((x) => {
        if (x.title.toLowerCase() !== title.toLowerCase()) return x;
        const nextMeta: Meta = {
          ...(x.meta ?? { id: id!, poster: null, year: "", overview: "" }),
          ...(baseMeta ?? {}),
          ...(Array.isArray(d?.seasons) ? { seasons: d.seasons } : {}),
          ...(d?.nextSeason ? { nextSeason: d.nextSeason } : {}),
          ...(d?.airing ? { airing: d.airing } : {}),
          ...(d?.nextEp ? { nextEp: d.nextEp } : {}),
        };
        const nextGenres = Array.isArray(d?.genres) && d.genres.length ? d.genres : (!x.genres.length && inferred?.length ? inferred : x.genres);
        if (JSON.stringify(x.meta) === JSON.stringify(nextMeta) && JSON.stringify(x.genres) === JSON.stringify(nextGenres) && x.type === kind) return x;
        changed = true;
        return { ...x, type: kind, genres: nextGenres, meta: nextMeta };
      });
      if (changed) {
        setCustom(updated);
        try { localStorage.setItem("archive-custom", JSON.stringify(updated)); } catch { }
        syncDisk({ custom: updated });
      }
    } catch { }
  }

  function addTitle(e: React.FormEvent) {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) return setAddErr("Judul wajib diisi.");
    if (all.some((x) => x.title.toLowerCase() === title.toLowerCase())) return setAddErr("Judul ini sudah ada di koleksimu.");
    const item: Item = { title, genres: form.genres, type: form.type, status: form.status, rating: form.rating, favorite: form.favorite, ...(form.watchYear ? { watchYear: form.watchYear } : {}), added: Date.now(), meta: form.meta, custom: true };
    saveCustom([...custom, item]);
    closeAdd();
    enrichCustomItem(title, item.meta?.id, item.type);
  }
  function removeCustom(title: string) {
    const nextCustom = custom.filter((x) => x.title !== title);
    setCustom(nextCustom);
    try { localStorage.setItem("archive-custom", JSON.stringify(nextCustom)); } catch { }
    if (mine[title]) {
      const next = { ...mine }; delete next[title];
      setMine(next); try { localStorage.setItem("archive", JSON.stringify(next)); } catch { }
      syncDisk({ custom: nextCustom, mine: next });
    } else {
      syncDisk({ custom: nextCustom });
    }
    setOpen(null);
  }
  const rated = all.filter((x) => x.rating);
  const favs = all.filter((x) => x.favorite);
  const upcomingSeasons = all.filter((x) => x.meta?.nextSeason);
  const tally = (key: (x: Item) => string | string[] | undefined) => Object.entries(all.reduce<Record<string, number>>((a, x) => {
    const raw = key(x);
    const vals = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const k of vals) a[k] = (a[k] || 0) + 1;
    return a;
  }, {})).map(([name, total]) => ({ name, total }));
  const shown = all
    .filter((x) => x.title.toLowerCase().includes(q.toLowerCase()))
    .filter((x) => (!f.fav || x.favorite) && (!f.nextSeason || Boolean(x.meta?.nextSeason)) && (!f.genre || x.genres.includes(f.genre)) && (!f.year || itemReleaseYears(x).includes(f.year) || x.watchYear === f.year) && (!f.status || x.status === f.status) && (!f.airing || x.meta?.airing === f.airing) && (!f.type || x.type === f.type) && (!f.rating || x.rating >= +f.rating))
    .sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : sort === "date-desc" ? releaseKey(b, true).localeCompare(releaseKey(a, true)) : sort === "date-asc" ? (releaseKey(a, false) || "9999").localeCompare(releaseKey(b, false) || "9999") : sort === "rating" ? b.rating - a.rating : b.added - a.added);
  const current = all.find((x) => x.title === open);
  const currentCastKey = current?.meta?.id ? `${current.type}-${current.meta.id}` : "";
  const currentCast = currentCastKey ? casts[currentCastKey] : undefined;
  const currentImages = currentCastKey ? mediaImages[currentCastKey] : undefined;
  const castSig = all.filter((x) => x.meta?.id).map((x) => `${x.meta!.id}:${x.type}`).join(",");

  useEffect(() => {
    if (page !== "Analytics" || !castSig || castSig === topCastSig) return;
    let cancelled = false;
    setTopCastLoading(true);
    fetch("/api/tmdb?topCast=" + encodeURIComponent(castSig))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && Array.isArray(d)) { setTopCast(d); setTopCastSig(castSig); } })
      .catch(() => { })
      .finally(() => { if (!cancelled) setTopCastLoading(false); });
    return () => { cancelled = true; };
  }, [page, castSig, topCastSig]);

  useEffect(() => {
    if (!current?.meta?.id) return;
    let cancelled = false;
    if (!casts[currentCastKey]) {
      setCastLoading(true);
      fetch(`/api/tmdb?credits=${current.meta.id}&media=${current.type}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => { if (!cancelled && Array.isArray(d)) setCasts((prev) => ({ ...prev, [currentCastKey]: d })); })
        .catch(() => { })
        .finally(() => { if (!cancelled) setCastLoading(false); });
    }
    if (!mediaImages[currentCastKey]) {
      setImagesLoading(true);
      fetch(`/api/tmdb?images=${current.meta.id}&media=${current.type}`)
        .then((r) => (r.ok ? r.json() : { posters: [], backdrops: [] }))
        .then((d) => { if (!cancelled && d?.posters) cacheMediaImages(currentCastKey, d, current.meta?.poster); })
        .catch(() => { })
        .finally(() => { if (!cancelled) setImagesLoading(false); });
    }
    return () => { cancelled = true; };
  }, [current?.meta?.id, current?.type, currentCastKey, casts, mediaImages]);

  function openPrefilledAdd(r: Rec) {
    setAddErr("");
    setHits([]);
    setTmdbQ(r.title);
    const kind = r.type ?? "Drama";
    const matched = (r.genres ?? []).filter((g) => GENRES.includes(g));
    setGenreAutoTag(true);
    setForm({ ...EMPTY_FORM, title: r.title, genres: matched.length ? matched : [GENRES[0]], type: kind, status: "Watchlist", meta: { id: r.id, poster: r.poster, year: r.year, date: r.date, overview: r.overview } });
    setAddOpen(true);
    autoDetectGenres(r.id, kind, matched);
  }

  function quickAddWatchlist(r: Rec) {
    if (all.some((x) => x.title.toLowerCase() === r.title.toLowerCase())) return;
    const kind = r.type ?? "Drama";
    const matched = (r.genres ?? r.archiveGenres ?? []).filter((g) => GENRES.includes(g));
    const item: Item = {
      title: r.title,
      genres: matched.length ? matched : [GENRES[0]],
      type: kind,
      status: "Watchlist",
      rating: 0,
      favorite: false,
      added: Date.now(),
      meta: {
        id: r.id,
        poster: r.poster,
        year: r.year,
        date: r.date,
        overview: r.overview,
        ...(r.seasons ? { seasons: r.seasons } : {}),
        ...(r.nextSeason ? { nextSeason: r.nextSeason } : {}),
        ...(r.airing ? { airing: r.airing } : {}),
        ...(r.nextEp ? { nextEp: r.nextEp } : {}),
      },
      custom: true,
    };
    saveCustom([...custom, item]);
    setRecs((prev) => (prev ? prev.filter((x) => x.id !== r.id) : prev));
    setNewReleaseSpot((prev) => ({ ...prev, items: prev.items.filter((x) => x.id !== r.id) }));
    enrichCustomItem(r.title, r.id, kind);
  }

  function buildInterestScoring() {
    const weights: Record<string, number> = {};
    for (const x of all) {
      const w = x.status === "Watched" ? 3 + (x.rating || 0) + (x.favorite ? 4 : 0) : x.status === "Watching" ? 4 : 1;
      for (const g of x.genres) weights[g] = (weights[g] || 0) + w;
    }
    const ranked = Object.entries(weights).sort((a, b) => b[1] - a[1]);
    const topGenres = new Set(ranked.slice(0, 4).map(([g]) => g));
    const scoreItem = (v: any) => {
      const gs: string[] = v.archiveGenres?.length ? v.archiveGenres : [];
      const matchedGenres = gs.filter((g) => weights[g]);
      const topOverlap = gs.filter((g) => topGenres.has(g)).length;
      const genreScore = matchedGenres.reduce((s, g) => s + Math.min(25, (weights[g] || 0) * 0.3), 0);
      const popBoost = Math.min(20, (v.pop || 0) * 0.25);
      return { matchedGenres, topOverlap, score: genreScore + topOverlap * 18 + popBoost };
    };
    return { scoreItem, topGenres };
  }

  async function fetchNewReleaseList(y: string, m: string, matchOnly: boolean): Promise<Rec[]> {
    const r = await fetch(`/api/tmdb?newReleases=1&year=${encodeURIComponent(y)}&month=${encodeURIComponent(m || "0")}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Gagal memuat rilis baru.");
    const haveIds = new Set(all.map((x) => x.meta?.id));
    const haveTitles = new Set(all.map((x) => x.title.toLowerCase()));
    const { scoreItem } = buildInterestScoring();
    const mapped = (d.items ?? [])
      .filter((v: any) => !haveIds.has(v.id) && !haveTitles.has((v.title || "").toLowerCase()))
      .map((v: any) => {
        const { matchedGenres, topOverlap, score } = scoreItem(v);
        const relLabel = fmtRelease(v.date, v.year);
        const why = [
          relLabel ? `Rilis ${relLabel}` : `Rilis ${y}`,
          ...(matchedGenres.length ? [`Sesuai minat: ${matchedGenres.slice(0, 3).join(", ")}`] : ["Rilis terbaru Korea"]),
        ];
        return {
          ...v,
          genres: v.archiveGenres?.length ? v.archiveGenres : v.genres,
          why,
          score,
          _matched: topOverlap > 0 || matchedGenres.length > 0,
        };
      });
    const filtered = matchOnly ? mapped.filter((x: any) => x._matched) : mapped;
    return filtered.sort((a: any, b: any) => b.score - a.score || (b.date || "").localeCompare(a.date || ""));
  }

  async function recommendNewReleases(y = relYear, m = relMonth, matchOnly = relMatchOnly) {
    setActiveActor(null); setSkippedOwned(0); setRecMode("releases");
    setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" });
    setRecLoading(true);
    try {
      setRecs(await fetchNewReleaseList(y, m, matchOnly));
    } catch (e: any) {
      setError(e?.message || "Gagal memuat rilis baru.");
    } finally { setRecLoading(false); }
  }

  async function loadNewReleaseSpot() {
    if (spotLoadedRef.current) return;
    spotLoadedRef.current = true;
    const now = new Date();
    const y = String(now.getFullYear());
    const m = String(now.getMonth() + 1);
    try {
      let list = await fetchNewReleaseList(y, m, true);
      let label = `${MONTHS[+m - 1]} ${y}`;
      if (list.length < 3) {
        const yearList = await fetchNewReleaseList(y, "", true);
        if (yearList.length > list.length) {
          list = yearList;
          label = `Tahun ${y}`;
        }
      }
      setNewReleaseSpot({ label, items: list.slice(0, 4) });
    } catch { }
  }

  async function recommend() {
    setActiveActor(null); setSkippedOwned(0); setRecMode("history"); setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" }); setRecLoading(true);
    try {
      const weight = (x: Item) => (x.rating || 3) * 10 + all.filter((y) => y.genres.some((g) => x.genres.includes(g))).length;
      const seeds = all.filter((x) => x.meta && x.type === "Drama" && x.status === "Watched").sort((a, b) => weight(b) - weight(a)).slice(0, 10);
      const r = await fetch("/api/tmdb?recommend=" + seeds.map((x) => x.meta!.id).join(","));
      const d = await r.json();
      if (!r.ok) return setError(d.error);
      const have = new Set(all.map((x) => x.meta?.id));
      const out: Record<number, Rec> = {};
      for (const group of d) {
        const s = seeds.find((x) => x.meta!.id === group.from)!;
        for (const v of group.items) if (!have.has(v.id)) {
          const rec = (out[v.id] ||= { ...v, type: "Drama", why: [], score: 0 });
          rec.score += weight(s); rec.why.push(`${s.title} (${s.genres.join(", ")})`);
        }
      }
      setRecs(Object.values(out).sort((a, b) => b.score - a.score).slice(0, 24));
    } finally { setRecLoading(false); }
  }

  async function recommendByActor(actor: ActorHit) {
    setOpen(null);
    setPage("Recommendations");
    setActiveActor(actor);
    setSkippedOwned(0);
    setRecMode("actor");
    setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" });
    setRecLoading(true);
    try {
      const r = await fetch("/api/tmdb?actorRec=" + actor.id);
      const d = await r.json();
      if (!r.ok) return setError(d.error);
      const have = new Set(all.map((x) => x.meta?.id));
      const list: Rec[] = (d as (Meta & { title: string; type: "Drama" | "Movie"; genres?: string[]; character: string })[])
        .filter((v) => !have.has(v.id))
        .slice(0, 24)
        .map((v, i) => ({
          ...v,
          why: [v.character ? `sebagai ${v.character}` : actor.name],
          actors: [{ id: actor.id, name: actor.name, photo: actor.photo }],
          score: 100 - i,
        }));
      setRecs(list);
    } finally { setRecLoading(false); }
  }

  async function recommendByFavoriteCast() {
    setActiveActor(null); setSkippedOwned(0); setRecMode("cast"); setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" }); setRecLoading(true);
    try {
      const seeds = all
        .filter((x) => x.meta && x.status === "Watched")
        .sort((a, b) => ((b.favorite ? 100 : 0) + b.rating * 10) - ((a.favorite ? 100 : 0) + a.rating * 10))
        .slice(0, 5);
      if (!seeds.length) return setRecs([]);
      const r = await fetch("/api/tmdb?castRecs=" + seeds.map((x) => `${x.meta!.id}:${x.type}`).join(","));
      const d = await r.json();
      if (!r.ok) return setError(d.error);
      const have = new Set(all.map((x) => x.meta?.id));
      const out: Record<number, Rec> = {};
      for (const group of d) {
        const actor = group.actor as { id: number; name: string; photo: string | null };
        for (const v of group.items) if (!have.has(v.id)) {
          const rec = (out[v.id] ||= { ...v, why: [], actors: [], score: 0 });
          rec.score += group.weight * 10;
          if (!rec.actors!.some((a) => a.id === actor.id)) rec.actors!.push(actor);
          if (!rec.why.includes(actor.name)) rec.why.push(actor.name);
        }
      }
      setRecs(Object.values(out).sort((a, b) => b.score - a.score).slice(0, 24));
    } finally { setRecLoading(false); }
  }

  async function discoverUnwatched(pageNum = 1, append = false) {
    setActiveActor(null); setSkippedOwned(0); setRecMode("discover");
    if (!append) { setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" }); setRecLoading(true); }
    try {
      const r = await fetch(`/api/tmdb?discover=1&page=${pageNum}`);
      const d = await r.json();
      if (!r.ok) return setError(d.error);
      const haveIds = new Set(all.map((x) => x.meta?.id));
      const haveTitles = new Set(all.map((x) => x.title.toLowerCase()));
      const fresh: Rec[] = (d.items ?? [])
        .filter((v: any) => !haveIds.has(v.id) && !haveTitles.has((v.title || "").toLowerCase()))
        .map((v: any, i: number) => ({ ...v, why: ["Populer di TMDB"], score: (append ? 50 : 100) - i }));
      setDiscoverPage(pageNum);
      setRecs((prev) => {
        if (!append || !prev) return fresh;
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...fresh.filter((x) => !seen.has(x.id))];
      });
    } finally { setRecLoading(false); }
  }

  async function handleRecSearch(e: React.FormEvent) {
    e.preventDefault();
    const query = recSearchQ.trim();
    if (!query) return;
    if (recSearchKind === "actor") {
      setActorSearching(true);
      try {
        const r = await fetch("/api/tmdb?actor=" + encodeURIComponent(query));
        const d = await r.json();
        if (!r.ok) return setError(d.error);
        setActorHits(d);
      } finally { setActorSearching(false); }
      return;
    }
    setActiveActor(null); setActorHits([]); setRecMode("search"); setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" }); setRecLoading(true);
    try {
      const r = await fetch("/api/tmdb?search=" + encodeURIComponent(query));
      const d = await r.json();
      if (!r.ok) return setError(d.error);
      const haveIds = new Set(all.map((x) => x.meta?.id));
      const haveTitles = new Set(all.map((x) => x.title.toLowerCase()));
      const korean = (d as SearchHit[]).filter((v) => v.lang === "ko" || !v.lang);
      const unwatched = korean.filter((v) => !haveIds.has(v.id) && !haveTitles.has(v.title.toLowerCase()));
      setSkippedOwned(korean.length - unwatched.length);
      setRecs(unwatched.map((v, i) => ({
        ...v,
        genres: v.genres?.length ? v.genres : v.archiveGenres,
        why: [`Hasil pencarian "${query}"`],
        score: 100 - i,
      })));
    } finally { setRecLoading(false); }
  }

  useEffect(() => {
    if (page === "Recommendations" && recs === null && !recLoading && !loading && !activeActor && all.some((x) => x.meta?.id)) {
      recommend();
      loadNewReleaseSpot();
    }
  }, [page, recs, recLoading, loading, activeActor]);

  useEffect(() => {
    if (page !== "Recommendations") return;
    const pool = [...(recs ?? []), ...newReleaseSpot.items];
    const missing = pool
      .filter((r) => r.id && !r.airing && !recMetaRef.current[`${r.type ?? "Drama"}-${r.id}`])
      .slice(0, 36)
      .map((r) => ({ id: r.id, type: r.type ?? "Drama" }));
    if (!missing.length) return;
    let cancelled = false;
    fetch("/api/tmdb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: missing }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.byId) return;
        Object.assign(recMetaRef.current, d.byId);
        const apply = (arr: Rec[]) =>
          arr.map((it) => {
            const m = recMetaRef.current[`${it.type ?? "Drama"}-${it.id}`];
            return m ? { ...it, airing: m.airing, nextEp: m.nextEp, nextSeason: m.nextSeason ?? it.nextSeason } : it;
          });
        setRecs((prev) => (prev ? apply(prev) : prev));
        setNewReleaseSpot((prev) => (prev.items.length ? { ...prev, items: apply(prev.items) } : prev));
      })
      .catch(() => { });
    return () => { cancelled = true; };
  }, [page, recs, newReleaseSpot.items]);

  const shownRecs = (recs ?? [])
    .map((it) => {
      const m = recMetaRef.current[`${it.type ?? "Drama"}-${it.id}`];
      return m && !it.airing ? { ...it, airing: m.airing, nextEp: m.nextEp, nextSeason: m.nextSeason ?? it.nextSeason } : it;
    })
    .filter((r) =>
      (!recF.q || r.title.toLowerCase().includes(recF.q.toLowerCase())) &&
      (!recF.genre || r.genres?.includes(recF.genre)) &&
      (!recF.year || r.year === recF.year) &&
      (!recF.airing || r.airing === recF.airing) &&
      (!recF.type || r.type === recF.type)
    )
    .sort((a, b) =>
      recF.sort === "date-desc" ? (b.date || b.year || "").localeCompare(a.date || a.year || "") :
        recF.sort === "date-asc" ? (a.date || a.year || "9999").localeCompare(b.date || b.year || "9999") :
          b.score - a.score
    );

  function cacheMediaImages(key: string, d: DramaImages, mainPoster?: string | null) {
    setMediaImages((prev) => ({ ...prev, [key]: d }));
    if (dedupedImgKeys.current.has(key)) return;
    dedupedImgKeys.current.add(key);

    const posterPaths = d.posters.map((p) => p.path);
    const orderedPosters = mainPoster
      ? [mainPoster, ...posterPaths.filter((p) => normImgKey(p) !== normImgKey(mainPoster))]
      : posterPaths;
    const backdropPaths = d.backdrops.map((b) => b.path);

    Promise.all([
      findDuplicateKeys(orderedPosters),
      findDuplicateKeys(backdropPaths),
    ]).then(([dupP, dupB]) => {
      if (!dupP.length && !dupB.length) return;
      const pSet = new Set(dupP);
      const bSet = new Set(dupB);
      setMediaImages((prev) => {
        const cur = prev[key];
        if (!cur) return prev;
        return {
          ...prev,
          [key]: {
            posters: cur.posters.filter((p) => !pSet.has(normImgKey(p.path))),
            backdrops: cur.backdrops.filter((b) => !bSet.has(normImgKey(b.path))),
          },
        };
      });
    }).catch(() => { });
  }

  function ensureImages(x: Item) {
    if (!x.meta?.id) return;
    const key = `${x.type}-${x.meta.id}`;
    if (mediaImages[key] || fetchingImgs.current.has(key)) return;
    fetchingImgs.current.add(key);
    fetch(`/api/tmdb?images=${x.meta.id}&media=${x.type}`)
      .then((r) => (r.ok ? r.json() : { posters: [], backdrops: [] }))
      .then((d) => { if (d?.posters) cacheMediaImages(key, d, x.meta?.poster); })
      .catch(() => { })
      .finally(() => fetchingImgs.current.delete(key));
  }

  const activeThemeId: ThemeId = themePref === "auto" ? autoTheme : themePref;
  const theme = THEMES[activeThemeId];
  useEffect(() => {
    const s = document.documentElement.style;
    s.setProperty("--bg", theme.bg);
    s.setProperty("--surface", theme.surface);
    s.setProperty("--card", theme.card);
    s.setProperty("--accent", theme.accent);
    s.setProperty("--accent2", theme.accent2);
    s.setProperty("--soft", theme.soft);
    s.setProperty("--muted", theme.muted);
    s.setProperty("--hero", theme.hero);
  }, [theme]);
  useEffect(() => {
    if (!themeMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) setThemeMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setThemeMenuOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [themeMenuOpen]);

  const changeTheme = (next: "auto" | ThemeId) => {
    setThemePref(next);
    setThemeMenuOpen(false);
    try { localStorage.setItem("archive-theme", next); } catch { }
    syncDisk({ themePref: next });
  };

  const resetColFilters = () => {
    setQ("");
    setF({ genre: "", year: "", status: "", airing: "", type: "", rating: "", fav: false, nextSeason: false });
  };
  const resetRecFilters = () => setRecF({ q: "", genre: "", year: "", airing: "", type: "", sort: "score" });

  const grid = (items: Item[], empty: string, onReset?: () => void) => items.length
    ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 xl:grid-cols-6">{items.map((x, i) => <Poster key={x.title} x={x} i={i} loading={loading} images={x.meta?.id ? mediaImages[`${x.type}-${x.meta.id}`] : undefined} savedPosters={gallery.filter((g) => g.title === x.title && g.kind === "Poster").map((g) => g.url)} onNeedImages={ensureImages} onClick={() => setOpen(x.title)} />)}</div>
    : (
      <div className="line muted rounded-2xl border-dashed p-10 text-center">
        <p>{empty}</p>
        {onReset && <button type="button" onClick={onReset} className="btn mt-3 text-xs">Reset semua filter</button>}
      </div>
    );
  const chart = (title: string, data: { name: string; total: number }[]) => (
    <section className="min-w-0"><h2>{title}</h2>{data.length ? <ResponsiveContainer width="100%" height={250}><BarChart data={data}><XAxis dataKey="name" stroke={theme.muted} fontSize={11} /><YAxis allowDecimals={false} stroke={theme.muted} width={28} /><Tooltip cursor={false} contentStyle={{ background: theme.card, border: 0 }} /><Bar dataKey="total" fill={theme.accent} activeBar={{ fill: theme.soft }} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="muted">Belum ada data.</p>}</section>
  );
  const select = (k: Exclude<keyof typeof f, "fav" | "nextSeason">, label: string, opts: string[]) => (
    <select aria-label={label} className="field min-w-0 w-full text-xs" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">{label}</option>{opts.map((o) => <option key={o}>{o}</option>)}</select>
  );

  const toggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem("archive-sidebar", next ? "1" : "0"); } catch { }
      return next;
    });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen md:flex">
        <aside
          aria-hidden={!sidebarOpen}
          className={
            "hidden shrink-0 flex-col bg-[var(--surface)] transition-all duration-200 md:sticky md:top-0 md:flex md:h-screen " +
            (sidebarOpen ? "md:w-52 border-r border-white/10 px-2.5 py-3 opacity-100" : "md:w-0 md:overflow-hidden md:border-r-0 md:p-0 opacity-0 pointer-events-none")
          }
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-2 py-1.5">
            <span className="num truncate text-sm font-bold tracking-tight text-[var(--soft)]">K-Drama Archive</span>
            <button type="button" onClick={toggleSidebar} aria-label="Tutup sidebar" title="Tutup sidebar" className="muted rounded-lg p-1.5 transition hover:bg-white/5 hover:text-white">
              <PanelLeftClose size={16} />
            </button>
          </div>
          <div className="flex flex-col gap-0.5">
            {NAV.map(([name, Icon]) => {
              const active = page === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setPage(name)}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition " +
                    (active ? "bg-[var(--card)] text-[var(--soft)] shadow-xs" : "muted hover:bg-white/[0.04] hover:text-white")
                  }
                >
                  {Icon && <Icon size={16} className={active ? "text-[var(--soft)]" : "opacity-75"} />}
                  <span className="truncate">{name}</span>
                </button>
              );
            })}
          </div>
        </aside>
        <nav aria-label="Navigasi mobile" className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-white/10 bg-[var(--surface)]/95 px-1 py-1.5 backdrop-blur-md md:hidden">
          {NAV.map(([name, Icon]) => (
            <button key={name} onClick={() => setPage(name)} aria-current={page === name} className={"flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition " + (page === name ? "text-[var(--soft)]" : "muted")}>
              {Icon && <Icon size={18} />}
              <span>{name === "Recommendations" ? "Rekomen" : name === "My Collection" ? "Koleksi" : name === "Archive" ? "Arsip" : name}</span>
            </button>
          ))}
        </nav>
        <main className="min-w-0 flex-1 p-3.5 pb-24 sm:p-6 md:p-8 md:pb-8">
          <header className="sticky top-0 z-20 -mx-3.5 -mt-3.5 mb-5 flex flex-col gap-2 border-b border-white/10 bg-[var(--bg)]/85 px-3.5 py-2.5 backdrop-blur-md sm:-mx-6 sm:-mt-6 sm:px-6 md:-mx-8 md:-mt-8 md:mb-6 md:flex-row md:flex-wrap md:items-center md:gap-3 md:px-8 md:py-3">
            <div className="flex items-center justify-between gap-2 md:mr-auto md:justify-start">
              {!sidebarOpen && (
                <button type="button" onClick={toggleSidebar} aria-label="Buka sidebar" title="Buka sidebar" className="line hidden rounded-lg bg-[var(--surface)] p-1.5 text-[var(--soft)] transition hover:border-[var(--accent)] md:inline-flex">
                  <PanelLeftOpen size={16} />
                </button>
              )}
              <p className="num text-lg md:hidden">K-Drama Archive</p>
              <p className="hidden text-sm md:block">Welcome back, Drama Lover</p>
            </div>
            <div className="flex w-full items-center gap-2 md:w-auto">
              <div ref={themeMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setThemeMenuOpen((v) => !v)}
                  aria-haspopup="listbox"
                  aria-expanded={themeMenuOpen}
                  aria-label="Pilih tema tampilan"
                  title={`Tema: ${theme.name}`}
                  className="field flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-[var(--soft)] hover:border-[var(--accent)]"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25" style={{ background: theme.accent }} />
                  <span className="hidden sm:inline">{theme.name}</span>
                </button>
                {themeMenuOpen && (
                  <div role="listbox" aria-label="Pilihan tema" className="line absolute left-0 top-full z-30 mt-2 w-48 rounded-xl bg-[var(--surface)]/95 p-1.5 shadow-2xl backdrop-blur-md md:left-auto md:right-0">
                    <p className="muted px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider">Tema Tampilan</p>
                    {EDITORIAL_THEME_IDS.map((id) => {
                      const t = THEMES[id];
                      const active = activeThemeId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => changeTheme(id)}
                          className={"flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition " + (active ? "bg-[var(--card)] font-semibold text-[var(--soft)]" : "muted hover:bg-white/[0.04] hover:text-white")}
                        >
                          <span className="flex items-center gap-2.5">
                            <span className="h-2.5 w-2.5 rounded-full ring-1 ring-white/25" style={{ background: t.accent }} />
                            <span>{t.name}</span>
                          </span>
                          {active && <Check size={13} className="text-[var(--accent)]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <input className="field min-w-0 flex-1 text-sm md:w-48 md:flex-none" type="search" placeholder="Cari judul" aria-label="Cari judul" value={q} onChange={(e) => { setQ(e.target.value); setPage("My Collection"); }} />
              <button type="button" onClick={() => refreshTmdb(true)} disabled={tmdbSyncing} title="Sinkronkan update terbaru dari TMDB" aria-label="Sinkronkan update TMDB" className="field inline-flex shrink-0 items-center justify-center p-2 text-[var(--soft)] hover:border-[var(--accent)] disabled:opacity-50">
                <RefreshCw size={15} className={tmdbSyncing ? "animate-spin" : ""} />
              </button>
              <button className="field flex shrink-0 items-center gap-1.5 px-2.5 py-2 text-xs sm:text-sm hover:border-[var(--accent)]" onClick={() => { setCollageDrama(undefined); setCollageOpen(true); }}><LayoutGrid size={15} /> Kolase</button>
              <button className="btn flex shrink-0 items-center gap-1 px-3 py-2 text-xs sm:text-sm" onClick={() => setAddOpen(true)}><Plus size={15} /> <span className="hidden sm:inline">Tambah Judul</span><span className="sm:hidden">Tambah</span></button>
              <span className="num btn hidden !rounded-full !px-3 md:inline-flex" aria-hidden>DL</span>
            </div>
          </header>
          {error && <p role="alert" className="line mb-4 rounded-xl p-3 text-[var(--soft)]">{error}</p>}
          <AnimatePresence mode="wait">
            <motion.div key={page} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {page === "My Collection" && <>
                <section className="hero relative overflow-hidden rounded-2xl p-5 sm:p-8 md:rounded-3xl md:px-10 md:py-12">
                  <div className="absolute -right-4 top-5 hidden rotate-3 gap-3 opacity-45 lg:flex">{all.filter((x) => x.meta?.poster).slice(0, 4).map((x, i) => <img key={x.title} src={img(x.meta!.poster!)} alt="" className={"w-28 rounded-xl shadow-2xl ring-1 ring-white/10 " + (i % 2 ? "mt-8" : "")} />)}</div>
                  <span className="line relative mb-3 inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[var(--soft)]"><span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />{theme.badge}</span>
                  <h1 className="relative max-w-lg text-2xl sm:text-4xl md:text-5xl">Your Stories, Your Archive.</h1>
                  <p className="muted relative mt-2 text-xs sm:mt-3 sm:text-base">{theme.tagline}</p>
                </section>
                <dl className="my-4 grid grid-cols-2 gap-3 sm:my-5 sm:gap-5 md:grid-cols-4">{([["Total Titles Watched", all.filter((x) => x.status === "Watched").length], ["Currently Watching", all.filter((x) => x.status === "Watching").length], ["Favorites", favs.length], ["Average Rating", rated.length ? rated.reduce((a, x) => a + x.rating, 0) / rated.length : null]] as const).map(([label, v]) => <div key={label} className="border-l-2 border-[var(--accent)] pl-3 sm:pl-4"><dd className="num text-2xl sm:text-4xl">{v === null ? "–" : <Count to={v} digits={label === "Average Rating" ? 1 : 0} />}</dd><dt className="muted text-xs sm:text-sm">{label}</dt></div>)}</dl>
                {(() => {
                  const colFilters = [f.genre, f.year, f.airing, f.type, f.rating].filter(Boolean).length;
                  const hasAnyFilter = Boolean(q || colFilters || f.status || f.fav || f.nextSeason);
                  const activeTags: { label: string; clear: () => void }[] = [
                    ...(q ? [{ label: `Cari: "${q}"`, clear: () => setQ("") }] : []),
                    ...(f.genre ? [{ label: `Genre: ${f.genre}`, clear: () => setF((p) => ({ ...p, genre: "" })) }] : []),
                    ...(f.year ? [{ label: `Tahun: ${f.year}`, clear: () => setF((p) => ({ ...p, year: "" })) }] : []),
                    ...(f.airing ? [{ label: `Tayang: ${AIRING_META[f.airing as AiringState]?.label ?? f.airing}`, clear: () => setF((p) => ({ ...p, airing: "" })) }] : []),
                    ...(f.type ? [{ label: `Tipe: ${f.type}`, clear: () => setF((p) => ({ ...p, type: "" })) }] : []),
                    ...(f.rating ? [{ label: `Rating: ≥★${f.rating}`, clear: () => setF((p) => ({ ...p, rating: "" })) }] : []),
                  ];
                  return (
                    <>
                      <div className="mb-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0">
                          <button type="button" onClick={() => setF({ ...f, status: "", fav: false, nextSeason: false })} className={"line flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition " + (!f.status && !f.fav && !f.nextSeason ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>
                            Semua ({all.length})
                          </button>
                          {STATUS.map((s) => {
                            const count = all.filter((x) => x.status === s).length;
                            const active = f.status === s;
                            return (
                              <button key={s} type="button" onClick={() => setF({ ...f, status: active ? "" : s })} className={"line flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition " + (active ? STATUS_META[s].activeBtn : "bg-[var(--surface)] muted hover:text-white")}>
                                <span className={`h-2 w-2 rounded-full ${STATUS_META[s].dot}`} />
                                {s} ({count})
                              </button>
                            );
                          })}
                          <button type="button" onClick={() => setF({ ...f, fav: !f.fav })} className={"line flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition " + (f.fav ? "border-[var(--soft)]/60 bg-[var(--accent)]/25 text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>
                            <Heart size={12} className={f.fav ? "fill-[var(--soft)]" : ""} /> Favorit ({favs.length})
                          </button>
                          {upcomingSeasons.length > 0 && (
                            <button type="button" onClick={() => setF({ ...f, nextSeason: !f.nextSeason })} className={"line flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition " + (f.nextSeason ? "border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-200" : "bg-[var(--surface)] muted hover:text-white")}>
                              <CalendarClock size={12} /> Season Baru ({upcomingSeasons.length})
                            </button>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <select aria-label="Urutkan" className="field min-w-0 flex-1 py-1.5 text-xs sm:flex-none" value={sort} onChange={(e) => setSort(e.target.value)}>
                            <option value="date-desc">Rilis terbaru</option>
                            <option value="date-asc">Rilis terlama</option>
                            <option value="added">Terakhir ditambah</option>
                            <option value="title">Judul (A–Z)</option>
                            <option value="rating">Rating tertinggi</option>
                          </select>
                          <button type="button" onClick={() => setColFilterOpen(!colFilterOpen)} className={"line flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition " + (colFilterOpen || colFilters > 0 ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>
                            <SlidersHorizontal size={13} /> Filter{colFilters > 0 ? ` (${colFilters})` : ""}
                          </button>
                          <button type="button" onClick={() => setList(!list)} title={list ? "Tampilan grid" : "Tampilan list"} aria-label={list ? "Tampilan grid" : "Tampilan list"} className="line flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--soft)] transition hover:border-[var(--accent)]">
                            {list ? <LayoutGrid size={14} /> : <ListIcon size={14} />}
                            <span className="hidden sm:inline">{list ? "Grid" : "List"}</span>
                          </button>
                        </div>
                      </div>
                      {colFilterOpen && (
                        <div className="line mb-3 grid grid-cols-2 gap-2.5 rounded-2xl bg-[var(--surface)] p-3 sm:grid-cols-5">
                          <div>
                            <p className="muted mb-1 text-[11px] font-medium">Genre</p>
                            {select("genre", "Semua", [...new Set(all.flatMap((x) => x.genres))])}
                          </div>
                          <div>
                            <p className="muted mb-1 text-[11px] font-medium">Tahun</p>
                            {select("year", "Semua", [...new Set(all.flatMap((x) => [...itemReleaseYears(x), ...(x.watchYear ? [x.watchYear] : [])]))].sort().reverse())}
                          </div>
                          <div>
                            <p className="muted mb-1 text-[11px] font-medium">Status Tayang</p>
                            <select aria-label="Status tayang" className="field min-w-0 w-full text-xs" value={f.airing} onChange={(e) => setF({ ...f, airing: e.target.value })}>
                              <option value="">Semua</option>
                              <option value="ongoing">On Going</option>
                              <option value="ended">Sudah Tamat</option>
                              <option value="upcoming">Segera Tayang</option>
                            </select>
                          </div>
                          <div>
                            <p className="muted mb-1 text-[11px] font-medium">Tipe</p>
                            {select("type", "Semua", ["Drama", "Movie"])}
                          </div>
                          <div className="col-span-2 sm:col-span-1">
                            <p className="muted mb-1 text-[11px] font-medium">Rating Minimal</p>
                            {select("rating", "Semua", ["1", "2", "3", "4", "5"])}
                          </div>
                        </div>
                      )}
                      {hasAnyFilter && (
                        <div className="mb-4 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="muted">Menampilkan <b className="text-[var(--soft)]">{shown.length}</b> dari {all.length} judul</span>
                          {activeTags.map((tag) => (
                            <button key={tag.label} type="button" onClick={tag.clear} className="line flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--soft)] hover:border-[var(--accent)]">
                              {tag.label} <X size={11} />
                            </button>
                          ))}
                          <button type="button" onClick={resetColFilters} className="muted ml-1 text-[11px] underline hover:text-white">Reset semua</button>
                        </div>
                      )}
                    </>
                  );
                })()}
                {list && shown.length ? <ul>{shown.map((x) => <li key={x.title}><button onClick={() => setOpen(x.title)} className="line flex w-full flex-col items-start gap-1.5 border-x-0 border-t-0 py-3 text-left sm:flex-row sm:items-center sm:justify-between sm:gap-3"><span className="font-medium">{x.title}</span><span className="flex flex-wrap items-center gap-1.5 text-xs sm:justify-end sm:gap-2 sm:text-sm"><span className="muted">{[fmtItemRelease(x), x.genres.join(", "), x.rating ? "★ " + x.rating : ""].filter(Boolean).join(" • ")}</span>{x.meta?.airing && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${AIRING_META[x.meta.airing].pill}`}>{AIRING_META[x.meta.airing].label}</span>}<span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_META[x.status].activeBtn}`}>{x.status}</span></span></button></li>)}</ul> : grid(shown, "Tidak ada judul yang cocok dengan filter ini.", Boolean(q || f.genre || f.year || f.airing || f.type || f.rating || f.status || f.fav || f.nextSeason) ? resetColFilters : undefined)}
              </>}
              {page === "Analytics" && <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {chart("Genre favorit", tally((x) => x.genres))}{chart("Tahun rilis", tally((x) => itemReleaseYears(x)).sort((a, b) => a.name.localeCompare(b.name)))}
                {chart("Status tontonan", tally((x) => x.status))}{chart("Distribusi rating", tally((x) => x.rating ? "★ " + x.rating : undefined).sort((a, b) => a.name.localeCompare(b.name)))}
                <section className="min-w-0 xl:col-span-2">
                  <h2>Pemain paling sering ditonton <span className="muted text-sm font-normal">(klik pemain untuk cari rekomendasi)</span></h2>
                  {topCastLoading && !topCast ? <p className="muted text-sm">Menganalisis pemain dari seluruh koleksimu...</p> : topCast?.length ? (
                    <>
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={topCast}>
                          <XAxis dataKey="name" stroke={theme.muted} fontSize={11} />
                          <YAxis allowDecimals={false} stroke={theme.muted} width={28} />
                          <Tooltip cursor={false} contentStyle={{ background: theme.card, border: 0 }} />
                          <Bar dataKey="total" fill={theme.accent} activeBar={{ fill: theme.soft }} radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {topCast.map((a) => {
                          const titles = all.filter((x) => x.meta?.id && a.ids.includes(x.meta.id)).map((x) => x.title);
                          return (
                            <button key={a.id} type="button" onClick={() => recommendByActor(a)} className="line flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-xl bg-[var(--surface)] p-3 text-left transition hover:border-[var(--accent)]">
                              <ActorAvatar name={a.name} photo={a.photo} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="truncate text-sm font-semibold">{a.name}</p>
                                  <span className="shrink-0 rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--soft)]">{a.total} judul</span>
                                </div>
                                <p className="muted truncate text-xs">{titles.join(", ")}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : <p className="muted text-sm">Belum ada data pemain.</p>}
                </section>
              </div>}
              {page === "Recommendations" && <>
                {(() => {
                  const activeFilters = [recF.genre, recMode !== "releases" ? recF.year : "", recF.airing, recF.type, recF.sort !== "score" ? recF.sort : ""].filter(Boolean).length;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="line inline-flex flex-wrap gap-1 rounded-xl bg-[var(--surface)] p-1">
                        {([["history", "Riwayat", recommend], ["releases", "Rilis Baru", () => recommendNewReleases()], ["cast", "Pemain Favorit", recommendByFavoriteCast], ["discover", "Jelajah Lain", () => discoverUnwatched(1, false)]] as const).map(([id, label, fn]) => {
                          const active = recMode === id && !activeActor;
                          return (
                            <button key={id} type="button" onClick={() => { setActorHits([]); fn(); }} disabled={recLoading} className={"rounded-lg px-3 py-1.5 text-xs font-semibold transition " + (active ? "bg-[var(--accent)] text-[#0a0b0f] shadow-sm" : "muted hover:text-white")}>
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      {recs && recs.length > 0 && (
                        <button type="button" onClick={() => setRecFilterOpen(!recFilterOpen)} className={"line flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition " + (recFilterOpen || activeFilters > 0 ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>
                          <SlidersHorizontal size={13} /> Filter{activeFilters > 0 ? ` (${activeFilters})` : ""}
                        </button>
                      )}
                    </div>
                  );
                })()}
                <form onSubmit={handleRecSearch} className="line mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface)] p-1.5 sm:flex-nowrap">
                  <div className="flex shrink-0 rounded-lg bg-[var(--bg)] p-0.5 text-xs">
                    <button type="button" onClick={() => { setRecSearchKind("drama"); setActorHits([]); }} className={"rounded-md px-2.5 py-1 font-semibold transition " + (recSearchKind === "drama" ? "bg-[var(--card)] text-[var(--soft)]" : "muted")}>Drakor</button>
                    <button type="button" onClick={() => setRecSearchKind("actor")} className={"rounded-md px-2.5 py-1 font-semibold transition " + (recSearchKind === "actor" ? "bg-[var(--card)] text-[var(--soft)]" : "muted")}>Pemain</button>
                  </div>
                  <input
                    className="min-w-0 flex-1 bg-transparent px-2 py-1 text-sm outline-none placeholder:text-[var(--muted)]"
                    type="search"
                    placeholder={recSearchKind === "drama" ? "Cari drakor belum ditonton (mis. Signal, Moving)..." : "Cari nama pemain (mis. Kim Ji-won, Lee Do-hyun)..."}
                    aria-label="Cari drakor atau pemain"
                    value={recSearchQ}
                    onChange={(e) => setRecSearchQ(e.target.value)}
                  />
                  <button type="submit" className="btn flex shrink-0 items-center gap-1.5 py-1.5 text-xs" disabled={recLoading || actorSearching}>
                    <Search size={13} /> {actorSearching ? "Mencari..." : "Cari"}
                  </button>
                </form>
                {actorHits.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
                  {actorHits.map((a) => (
                    <button key={a.id} type="button" onClick={() => recommendByActor(a)} className={"line flex items-center gap-2.5 rounded-full px-3 py-1.5 text-left transition " + (activeActor?.id === a.id ? "border-[var(--accent)] bg-[var(--card)]" : "bg-[var(--surface)] hover:border-[var(--accent)]/60")}>
                      <ActorAvatar name={a.name} photo={a.photo} size="sm" />
                      <span className="text-xs font-semibold">{a.name}</span>
                    </button>
                  ))}
                </div>}
                {activeActor && <div className="line mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] p-3">
                  <div className="flex items-center gap-3">
                    <ActorAvatar name={activeActor.name} photo={activeActor.photo} />
                    <div>
                      <p className="text-sm font-semibold">Rekomendasi dibintangi {activeActor.name}</p>
                      <p className="muted text-xs">Drama &amp; movie Korea yang belum ada di koleksimu</p>
                    </div>
                  </div>
                  <button type="button" className="field text-xs" onClick={recommend}>Kembali</button>
                </div>}
                {recMode === "releases" && !activeActor && (
                  <div className="line mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--surface)] p-2.5 text-xs">
                    <span className="font-semibold text-[var(--soft)]">Periode Rilis:</span>
                    <select aria-label="Tahun rilis baru" className="field py-1 text-xs" value={relYear} onChange={(e) => { setRelYear(e.target.value); recommendNewReleases(e.target.value, relMonth, relMatchOnly); }}>
                      {WATCH_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                    <select aria-label="Bulan rilis baru" className="field py-1 text-xs" value={relMonth} onChange={(e) => { setRelMonth(e.target.value); recommendNewReleases(relYear, e.target.value, relMatchOnly); }}>
                      <option value="">Semua bulan</option>
                      {MONTHS.map((mName, idx) => <option key={mName} value={String(idx + 1)}>{mName}</option>)}
                    </select>
                    <button
                      type="button"
                      aria-pressed={relMatchOnly}
                      onClick={() => { const next = !relMatchOnly; setRelMatchOnly(next); recommendNewReleases(relYear, relMonth, next); }}
                      className={"line rounded-full px-3 py-1 text-xs font-semibold transition " + (relMatchOnly ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "bg-[var(--bg)] muted hover:text-white")}
                    >
                      {relMatchOnly ? "✓ Sesuai Minatmu" : "Semua Genre"}
                    </button>
                  </div>
                )}
                {recMode === "history" && !activeActor && newReleaseSpot.items.length > 0 && (
                  <section className="line mt-4 rounded-2xl bg-[var(--surface)] p-3.5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--soft)]">
                        <Sparkles size={13} /> Rilis Baru Sesuai Minatmu ({newReleaseSpot.label})
                      </p>
                      <button type="button" onClick={() => recommendNewReleases(relYear, newReleaseSpot.label.startsWith("Tahun") ? "" : relMonth, true)} className="text-xs font-semibold text-[var(--soft)] hover:underline">
                        Lihat semua →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {newReleaseSpot.items.map((r) => (
                        <div key={r.id} className="line flex min-w-0 gap-2.5 rounded-xl bg-[var(--bg)] p-2">
                          {r.poster ? <img src={img(r.poster)} alt={r.title} className="h-20 w-14 shrink-0 rounded-lg object-cover" /> : <div className="line flex h-20 w-14 shrink-0 items-center justify-center rounded-lg text-[10px] muted">No img</div>}
                          <div className="min-w-0 flex-1 flex flex-col">
                            <div className="flex items-start justify-between gap-1">
                              <p className="truncate text-xs font-semibold">{r.title}</p>
                              {r.airing && <span className={`shrink-0 rounded-full border px-1.5 py-0.2 text-[9px] font-semibold ${AIRING_META[r.airing].pill}`}>{AIRING_META[r.airing].label}</span>}
                            </div>
                            <p className="muted truncate text-[10px]">{[fmtRelease(r.date, r.year), r.genres?.[0]].filter(Boolean).join(" • ")}</p>
                            <div className="mt-auto flex gap-1 pt-1.5">
                              <button type="button" className="btn flex-1 py-1 text-[10px]" onClick={() => quickAddWatchlist(r)}>+ Watchlist</button>
                              <button type="button" className="field px-2 py-1 text-[10px]" onClick={() => openPrefilledAdd(r)}>Atur</button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {recFilterOpen && recs && recs.length > 0 && !recLoading && (
                  <div className={"line mt-3 grid grid-cols-2 gap-2.5 rounded-2xl bg-[var(--surface)] p-3 " + (recMode === "releases" ? "sm:grid-cols-4" : "sm:grid-cols-5")}>
                    <div>
                      <p className="muted mb-1 text-[11px] font-medium">Genre</p>
                      <select aria-label="Filter genre rekomendasi" className="field w-full text-xs" value={recF.genre} onChange={(e) => setRecF({ ...recF, genre: e.target.value })}>
                        <option value="">Semua</option>
                        {[...new Set(recs.flatMap((r) => r.genres ?? []))].sort().map((g) => <option key={g}>{g}</option>)}
                      </select>
                    </div>
                    {recMode !== "releases" && (
                      <div>
                        <p className="muted mb-1 text-[11px] font-medium">Tahun</p>
                        <select aria-label="Filter tahun rekomendasi" className="field w-full text-xs" value={recF.year} onChange={(e) => setRecF({ ...recF, year: e.target.value })}>
                          <option value="">Semua</option>
                          {[...new Set(recs.map((r) => r.year).filter(Boolean))].sort().reverse().map((y) => <option key={y}>{y}</option>)}
                        </select>
                      </div>
                    )}
                    <div>
                      <p className="muted mb-1 text-[11px] font-medium">Status Tayang</p>
                      <select aria-label="Filter status tayang rekomendasi" className="field w-full text-xs" value={recF.airing} onChange={(e) => setRecF({ ...recF, airing: e.target.value })}>
                        <option value="">Semua</option>
                        <option value="ongoing">On Going</option>
                        <option value="ended">Sudah Tamat</option>
                        <option value="upcoming">Segera Tayang</option>
                      </select>
                    </div>
                    <div>
                      <p className="muted mb-1 text-[11px] font-medium">Tipe</p>
                      <select aria-label="Filter tipe rekomendasi" className="field w-full text-xs" value={recF.type} onChange={(e) => setRecF({ ...recF, type: e.target.value })}>
                        <option value="">Semua</option>
                        <option value="Drama">Drama</option>
                        <option value="Movie">Movie</option>
                      </select>
                    </div>
                    <div className={recMode === "releases" ? "" : "col-span-2 sm:col-span-1"}>
                      <p className="muted mb-1 text-[11px] font-medium">Urutkan</p>
                      <select aria-label="Urutkan rekomendasi" className="field w-full text-xs" value={recF.sort} onChange={(e) => setRecF({ ...recF, sort: e.target.value })}>
                        <option value="score">Paling cocok</option>
                        <option value="date-desc">Rilis terbaru</option>
                        <option value="date-asc">Rilis terlama</option>
                      </select>
                    </div>
                  </div>
                )}
                {!recLoading && recs && recs.length > 0 && (recF.genre || recF.year || recF.airing || recF.type || recF.sort !== "score") && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="muted">Menampilkan <b className="text-[var(--soft)]">{shownRecs.length}</b> dari {recs.length} hasil</span>
                    {recF.genre && <button type="button" onClick={() => setRecF((p) => ({ ...p, genre: "" }))} className="line flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] text-[var(--soft)]">Genre: {recF.genre} <X size={11} /></button>}
                    {recF.year && <button type="button" onClick={() => setRecF((p) => ({ ...p, year: "" }))} className="line flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] text-[var(--soft)]">Tahun: {recF.year} <X size={11} /></button>}
                    {recF.airing && <button type="button" onClick={() => setRecF((p) => ({ ...p, airing: "" }))} className="line flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] text-[var(--soft)]">Tayang: {AIRING_META[recF.airing as AiringState]?.label ?? recF.airing} <X size={11} /></button>}
                    {recF.type && <button type="button" onClick={() => setRecF((p) => ({ ...p, type: "" }))} className="line flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] text-[var(--soft)]">Tipe: {recF.type} <X size={11} /></button>}
                    <button type="button" onClick={resetRecFilters} className="muted ml-1 text-[11px] underline hover:text-white">Reset</button>
                  </div>
                )}
                {recLoading && <p className="muted mt-5 text-sm">Menyiapkan rekomendasi otomatis...</p>}
                <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">{!recLoading && shownRecs.map((r) => (
                  <article key={r.id} className="line flex min-w-0 gap-3 rounded-2xl bg-[var(--surface)]/80 p-3 sm:gap-4">
                    {r.poster ? <img src={img(r.poster)} alt={r.title} className="w-20 shrink-0 self-start rounded-xl sm:w-24" /> : <div className="line flex h-32 w-20 shrink-0 items-center justify-center rounded-xl text-xs muted sm:h-36 sm:w-24">No poster</div>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="num text-lg">{r.title}</h3>
                        {r.airing && (
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${AIRING_META[r.airing].pill}`}>
                            {AIRING_META[r.airing].label}
                            {r.airing === "ongoing" && r.nextEp ? ` • Ep ${r.nextEp.episode}` : ""}
                          </span>
                        )}
                        {r.nextSeason && (
                          <span className="rounded-full border border-fuchsia-300/40 bg-fuchsia-600/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                            S{r.nextSeason.season} {r.nextSeason.date ? r.nextSeason.date.slice(0, 4) : "Soon"}
                          </span>
                        )}
                      </div>
                      <p className="muted text-xs">{[fmtRelease(r.date, r.year), r.type, r.genres?.slice(0, 3).join(", ")].filter(Boolean).join(" • ")}</p>
                      {r.actors?.length ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {r.actors.slice(0, 3).map((a) => (
                            <button key={a.id} type="button" onClick={() => recommendByActor(a)} className="line flex items-center gap-1.5 rounded-full bg-[var(--card)] py-0.5 pl-1 pr-2.5 text-xs hover:border-[var(--accent)]">
                              <ActorAvatar name={a.name} photo={a.photo} size="sm" />
                              <span>{a.name}</span>
                            </button>
                          ))}
                          {activeActor && r.why[0] && <span className="muted text-xs">({r.why[0]})</span>}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm">
                          {recMode === "history" && !activeActor ? `Karena kamu menonton ${r.why.slice(0, 3).join(", ")}.` : r.why.slice(0, 2).join(" • ")}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className="btn flex items-center gap-1 px-2.5 py-1 text-xs" onClick={() => quickAddWatchlist(r)}><Plus size={13} /> Watchlist</button>
                        <button type="button" className="field flex items-center gap-1 px-2.5 py-1 text-xs" onClick={() => openPrefilledAdd(r)}>+ Atur &amp; Simpan</button>
                      </div>
                    </div>
                  </article>
                ))}</div>
                {recMode === "discover" && !recLoading && recs && recs.length > 0 && (
                  <button type="button" className="field mt-5 text-xs hover:border-[var(--accent)]" onClick={() => discoverUnwatched(discoverPage + 1, true)}>Muat drakor lainnya...</button>
                )}
                {!recLoading && skippedOwned > 0 && (
                  <p className="muted mt-3 text-xs">{skippedOwned} judul dari hasil pencarian disembunyikan karena sudah ada di koleksimu.</p>
                )}
                {!recLoading && recs?.length === 0 && (
                  <div className="line muted mt-4 rounded-2xl border-dashed p-6 text-center text-sm">
                    <p>
                      {recMode === "search" && skippedOwned > 0
                        ? "Judul yang kamu cari sudah ada di koleksimu."
                        : recMode === "releases" && relMatchOnly
                          ? `Belum ada rilis baru di ${relMonth ? `${MONTHS[+relMonth - 1]} ` : ""}${relYear} yang cocok dengan minatmu.`
                          : "Belum ada rekomendasi yang cocok."}
                    </p>
                    {recMode === "releases" && relMatchOnly && (
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <button type="button" className="btn text-xs" onClick={() => { setRelMatchOnly(false); recommendNewReleases(relYear, relMonth, false); }}>Tampilkan Semua Genre</button>
                        {relMonth && <button type="button" className="field text-xs" onClick={() => { setRelMonth(""); recommendNewReleases(relYear, "", true); }}>Semua Bulan di {relYear}</button>}
                      </div>
                    )}
                  </div>
                )}
                {!recLoading && recs && recs.length > 0 && shownRecs.length === 0 && (
                  <div className="line muted mt-4 rounded-2xl border-dashed p-6 text-center text-sm">
                    <p>Tidak ada rekomendasi yang cocok dengan filter aktif.</p>
                    <button type="button" className="btn mt-3 text-xs" onClick={resetRecFilters}>Reset filter</button>
                  </div>
                )}
              </>}
              {page === "Archive" && <>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="!my-0">Arsip Kolase ({collages.length})</h2>
                    <p className="muted text-sm">Kolase yang kamu simpan atau download otomatis tersimpan di sini.</p>
                  </div>
                  <button type="button" className="btn flex items-center gap-1.5 text-sm" onClick={() => { setCollageDrama(undefined); setCollageOpen(true); }}><LayoutGrid size={15} /> Buat Kolase Baru</button>
                </div>
                {collages.length ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {collages.map((c) => (
                      <article key={c.id} className="line flex min-w-0 flex-col overflow-hidden rounded-2xl bg-[var(--surface)]">
                        <button type="button" onClick={() => setCollagePreview(c)} className="bg-[var(--bg)] p-2">
                          <img src={c.dataUrl} alt={c.title} className="aspect-[4/5] w-full rounded-xl object-contain" />
                        </button>
                        <div className="flex flex-1 flex-col gap-2 p-3.5">
                          <div>
                            <h3 className="num truncate text-base">{c.title}</h3>
                            <p className="muted truncate text-xs">{c.subtitle}</p>
                            <p className="muted mt-0.5 text-[11px]">{new Date(c.createdAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</p>
                          </div>
                          <div className="mt-auto flex gap-2 pt-1">
                            <a href={c.dataUrl} download={`${c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "kolase"}.jpg`} className="field flex flex-1 items-center justify-center gap-1.5 py-1.5 text-xs hover:border-[var(--accent)]">
                              <Download size={13} /> Download
                            </a>
                            <button type="button" aria-label="Hapus kolase" className="field px-2.5 py-1.5 text-xs text-red-300 hover:border-red-400/50" onClick={() => saveCollages(collages.filter((x) => x.id !== c.id))}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="line muted rounded-2xl border-dashed p-10 text-center">
                    <p>Belum ada kolase yang diarsipkan.</p>
                    <button type="button" className="btn mt-4 text-sm" onClick={() => { setCollageDrama(undefined); setCollageOpen(true); }}>Buat Kolase Pertamamu</button>
                  </div>
                )}

                <div className="line mt-10 rounded-2xl bg-[var(--surface)] p-4">
                  <h2 className="!mt-0 mb-1 text-base">Backup &amp; Pindah Data (PC ↔ HP)</h2>
                  <p className="muted mb-3 text-xs">Simpan seluruh rating, favorit, galeri, judul tambahan, dan arsip kolase ke satu file JSON untuk dipindahkan ke perangkat lain.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="field flex items-center gap-1.5 text-xs hover:border-[var(--accent)]" onClick={exportBackup}><Download size={13} /> Export Backup</button>
                    <label className="field flex cursor-pointer items-center gap-1.5 text-xs hover:border-[var(--accent)]">
                      <Upload size={13} /> Import Backup
                      <input type="file" accept="application/json" className="hidden" onChange={(e) => { importBackup(e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    {(Object.keys(mine).length > 0 || gallery.length > 0 || custom.length > 0 || collages.length > 0) && (
                      <button type="button" className="field ml-auto text-xs text-red-300" onClick={() => { setMine({}); setGallery([]); setCustom([]); setCollages([]); try { localStorage.removeItem("archive"); localStorage.removeItem("archive-custom"); localStorage.removeItem("archive-gallery"); localStorage.removeItem("archive-collages"); localStorage.removeItem("archive-yt-clips"); } catch { } syncDisk({}, true); }}>Reset Data Lokal</button>
                    )}
                  </div>
                </div>
              </>}
            </motion.div>
          </AnimatePresence>
          <footer className="muted mt-12 text-xs">This product uses the TMDB API but is not endorsed or certified by TMDB.</footer>
        </main>
      </div>
      {current && <div className="fixed inset-0 z-20 grid place-items-center bg-black/75 p-2.5 backdrop-blur-xs sm:p-4" onClick={() => setOpen(null)}>
        <motion.div role="dialog" aria-label={current.title} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} onClick={(e) => e.stopPropagation()} className="line max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-2xl bg-[var(--card)] p-4 shadow-2xl sm:p-6">
          <div className={current.meta?.poster ? "grid grid-cols-[96px_minmax(0,1fr)] gap-x-3.5 gap-y-3 sm:grid-cols-[128px_minmax(0,1fr)] sm:gap-x-5" : "grid grid-cols-1 gap-y-3"}>
            {current.meta?.poster && <button type="button" className="shrink-0 self-start sm:row-span-2" onClick={() => setLightbox({ url: current.meta!.poster!, title: current.title, kind: "Poster" })}><img src={img(current.meta.poster)} alt={current.title} className="w-24 rounded-xl shadow-lg sm:w-32" /></button>}
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="!mt-0 !mb-0.5 leading-snug">{current.title}</h2>
                    {current.meta?.airing && (
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${AIRING_META[current.meta.airing].pill}`}>
                        {current.meta.airing === "ended" ? "Sudah Tamat" : current.meta.airing === "ongoing" ? "On Going" : "Segera Tayang"}
                        {current.meta.airing === "ongoing" && current.meta.nextEp ? ` • Ep ${current.meta.nextEp.episode} (${fmtRelease(current.meta.nextEp.date) || current.meta.nextEp.date})` : ""}
                      </span>
                    )}
                  </div>
                  <p className="muted mt-1 text-xs">{[fmtItemRelease(current), current.genres.join(", "), current.type].filter(Boolean).join(" • ")}</p>
                  {current.meta?.seasons && current.meta.seasons.length > 1 && (
                    <p className="mt-1 text-[11px] text-[var(--soft)]">
                      {current.meta.seasons.map((s) => `S${s.season} (${s.year})`).join(" • ")}
                    </p>
                  )}
                </div>
                <button type="button" className="muted shrink-0 rounded-lg p-1 hover:text-white" aria-label="Tutup" onClick={() => setOpen(null)}><X size={18} /></button>
              </div>
              {current.meta?.nextSeason && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fuchsia-400/35 bg-fuchsia-500/15 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-fuchsia-100">
                    <CalendarClock size={14} className="shrink-0 text-fuchsia-300" />
                    <span>
                      <b>Season {current.meta.nextSeason.season}</b>{" "}
                      {current.meta.nextSeason.state === "scheduled" && current.meta.nextSeason.date
                        ? `dijadwalkan tayang ${fmtRelease(current.meta.nextSeason.date) || current.meta.nextSeason.date}`
                        : `dikonfirmasi / dalam produksi`}
                      {current.meta.nextSeason.episodes ? ` (${current.meta.nextSeason.episodes} ep)` : ""}
                      {current.meta.nextSeason.tmdbStatus ? ` • TMDB: ${current.meta.nextSeason.tmdbStatus}` : ""}
                    </span>
                  </span>
                  {current.meta.id > 0 && (
                    <a
                      href={`https://www.themoviedb.org/tv/${current.meta.id}/seasons`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-fuchsia-200 hover:underline"
                    >
                      Info TMDB <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              )}
            </div>
            <div className={current.meta?.poster ? "col-span-2 min-w-0 sm:col-span-1 sm:col-start-2" : "min-w-0"}>
              <p className="muted text-sm leading-relaxed">{current.meta?.overview || "Sinopsis belum tersedia."}</p>
              <div className="mt-3.5 flex flex-col gap-2" role="group" aria-label="Status tontonan">
                <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap">
                  {STATUS.map((s) => (
                    <button key={s} type="button" onClick={() => save(current, { status: s })} aria-pressed={current.status === s} className={"line flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 " + (current.status === s ? STATUS_META[s].activeBtn : "bg-[var(--surface)] muted hover:text-white")}>
                      <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_META[s].dot}`} />
                      <span className="truncate">{s}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select aria-label="Rating" className="field flex-1 py-1.5 text-xs sm:flex-none" value={current.rating} onChange={(e) => save(current, { rating: +e.target.value })}>{[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n ? "★ " + n : "Belum dinilai"}</option>)}</select>
                  <select aria-label="Tahun ditonton" className="field flex-1 py-1.5 text-xs sm:flex-none" value={current.watchYear || ""} onChange={(e) => save(current, { watchYear: e.target.value || undefined })}><option value="">Thn tonton</option>{WATCH_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select>
                  <button className="field flex items-center justify-center gap-1 px-3 py-1.5 text-xs" aria-pressed={current.favorite} onClick={() => save(current, { favorite: !current.favorite })}><Heart size={13} className={current.favorite ? "fill-[var(--soft)] text-[var(--soft)]" : ""} /> {current.favorite ? "Favorit" : "Favoritkan"}</button>
                  {current.custom && <button className="field flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs text-red-300" onClick={() => removeCustom(current.title)}><Trash2 size={13} /> Hapus</button>}
                </div>
              </div>
            </div>
          </div>
          <DramaClips title={current.title} tmdbId={current.meta?.id} media={current.type} />
          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--soft)]">Genre <span className="muted font-normal normal-case">(bisa pilih lebih dari 1)</span></p>
              {current.meta?.id && (
                <button type="button" className="muted text-[11px] underline hover:text-white" onClick={async () => {
                  const r = await fetch(`/api/tmdb?inferGenre=${current.meta!.id}&media=${current.type}`);
                  if (!r.ok) return;
                  const d = await r.json();
                  if (Array.isArray(d.genres) && d.genres.length) save(current, { genres: d.genres });
                }}>Auto dari TMDB</button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {GENRES.map((g) => {
                const active = current.genres.includes(g);
                return (
                  <button key={g} type="button" onClick={() => save(current, { genres: toggleGenreList(current.genres, g) })} aria-pressed={active} className={"line rounded-full px-2.5 py-1 text-[11px] font-semibold transition " + (active ? "border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>{g}</button>
                );
              })}
            </div>
          </div>
          <div className="mt-5 border-t border-white/10 pt-4">
            {(() => {
              const savedForDrama = gallery.filter((g) => g.title === current.title);
              return (
                <>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--soft)]">Galeri Poster &amp; Gambar Core</p>
                    <div className="flex gap-1">
                      {(["Poster", "Core", "Tersimpan"] as const).map((t) => (
                        <button key={t} type="button" onClick={() => setModalImgTab(t)} className={"line rounded-full px-2.5 py-0.5 text-[11px] font-semibold " + (modalImgTab === t ? "border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>
                          {t === "Poster" ? `Poster (${currentImages?.posters.length ?? 0})` : t === "Core" ? `Core (${currentImages?.backdrops.length ?? 0})` : `Tersimpan (${savedForDrama.length})`}
                        </button>
                      ))}
                    </div>
                  </div>
                  {modalImgTab === "Tersimpan" ? (
                    savedForDrama.length ? (
                      <div className="flex snap-x gap-2.5 overflow-x-auto pb-2">
                        {savedForDrama.map((g) => (
                          <div key={g.id} className={"relative shrink-0 snap-start overflow-hidden rounded-xl border border-[var(--accent)]/70 bg-[var(--surface)] " + (g.kind === "Poster" ? "w-24" : "w-44")}>
                            <button type="button" onClick={() => setLightbox({ url: g.url, title: current.title, kind: g.kind })} className="block w-full">
                              <img src={img(g.url)} alt={current.title} className={g.kind === "Poster" ? "aspect-[2/3] w-full object-cover" : "aspect-video w-full object-cover"} />
                            </button>
                            <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--soft)]">{g.kind}</span>
                            <button type="button" title="Hapus dari tersimpan" onClick={() => toggleGalleryItem(current.title, g.url, g.kind)} className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-red-300 hover:bg-red-500 hover:text-white"><Trash2 size={12} /></button>
                          </div>
                        ))}
                      </div>
                    ) : <p className="muted text-xs">Belum ada gambar tersimpan untuk drama ini. Klik tanda + di tab Poster/Core atau upload sendiri.</p>
                  ) : imagesLoading && !currentImages ? <p className="muted text-xs">Memuat galeri dari TMDB...</p> : (() => {
                    const listImgs = modalImgTab === "Poster" ? currentImages?.posters ?? [] : currentImages?.backdrops ?? [];
                    if (!listImgs.length) return <p className="muted text-xs">Belum ada gambar {modalImgTab.toLowerCase()} dari TMDB.</p>;
                    return (
                      <div className="flex snap-x gap-2.5 overflow-x-auto pb-2">
                        {listImgs.map((im) => {
                          const saved = inGallery(current.title, im.path);
                          const isMain = modalImgTab === "Poster" && current.meta?.poster === im.path;
                          return (
                            <div key={im.path} className={"relative shrink-0 snap-start overflow-hidden rounded-xl border bg-[var(--surface)] " + (saved ? "border-[var(--accent)]" : "border-white/10") + " " + (modalImgTab === "Poster" ? "w-24" : "w-44")}>
                              <button type="button" onClick={() => setLightbox({ url: im.path, title: current.title, kind: modalImgTab, season: im.season })} className="block w-full">
                                <img src={img(im.path)} alt={current.title} loading="lazy" className={modalImgTab === "Poster" ? "aspect-[2/3] w-full object-cover" : "aspect-video w-full object-cover"} />
                              </button>
                              <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white/90">{[im.lang || "Clean", im.season ? `S${im.season}` : ""].filter(Boolean).join(" • ")}</span>
                              <button type="button" title={saved ? "Hapus dari tersimpan" : "Simpan ke galeri drama ini"} onClick={() => toggleGalleryItem(current.title, im.path, modalImgTab)} className={"absolute right-1.5 top-1.5 rounded-full p-1 transition " + (saved ? "bg-[var(--accent)] text-[#0a0b0f]" : "bg-black/65 text-white hover:bg-[var(--accent)] hover:text-[#0a0b0f]")}>
                                {saved ? <Check size={12} /> : <Plus size={12} />}
                              </button>
                              {isMain && <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--soft)]">Utama</span>}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <label className="field flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs hover:border-[var(--accent)]">
                      <Upload size={12} /> Upload {modalImgTab === "Tersimpan" ? "Core" : modalImgTab}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => { uploadLocalImage(current.title, e.target.files?.[0], modalImgTab === "Poster" ? "Poster" : "Core"); e.target.value = ""; }} />
                    </label>
                    <input className="field min-w-0 w-full flex-1 py-1 text-xs sm:min-w-44" placeholder="Atau tempel URL gambar..." aria-label="URL gambar" value={customImgUrl} onChange={(e) => setCustomImgUrl(e.target.value)} />
                    {customImgUrl.trim() && <button type="button" className="btn py-1 text-xs" onClick={() => addUrlImage(current.title, customImgUrl, modalImgTab === "Poster" ? "Poster" : "Core")}>Simpan URL</button>}
                    <button type="button" className="field flex items-center gap-1 px-2.5 py-1 text-xs hover:border-[var(--accent)]" onClick={() => { setCollageDrama(current.title); setCollageOpen(true); }}><LayoutGrid size={12} /> Buat Kolase</button>
                  </div>
                </>
              );
            })()}
          </div>
          {current.meta?.id && <div className="mt-5 border-t border-white/10 pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--soft)]">Pemain <span className="muted font-normal normal-case">(klik untuk rekomen)</span></p>
            {castLoading && !currentCast ? <p className="muted text-xs">Memuat daftar pemain...</p> : currentCast?.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {currentCast.map((c) => (
                  <button key={c.id} type="button" onClick={() => recommendByActor(c)} className="line flex items-center gap-2.5 rounded-xl bg-[var(--surface)] p-2 text-left transition hover:border-[var(--accent)]">
                    <ActorAvatar name={c.name} photo={c.photo} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{c.name}</p>
                      {c.character && <p className="muted truncate text-[11px]">{c.character}</p>}
                    </div>
                  </button>
                ))}
              </div>
            ) : <p className="muted text-xs">Data pemain tidak tersedia.</p>}
          </div>}
        </motion.div>
      </div>}
      {addOpen && <div className="fixed inset-0 z-20 grid place-items-center bg-black/70 p-4" onClick={closeAdd}>
        <motion.div role="dialog" aria-label="Tambah Judul" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} onClick={(e) => e.stopPropagation()} className="line max-h-[90vh] w-full max-w-lg overflow-auto rounded-2xl bg-[var(--card)] p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="!m-0">Tambah Judul</h2>
            <button className="muted rounded-lg p-1 hover:text-white" aria-label="Tutup" onClick={closeAdd}><X size={18} /></button>
          </div>
          <form onSubmit={searchTmdb} className="flex gap-2">
            <input className="field min-w-0 flex-1" type="search" placeholder="Cari di TMDB (mis. Reply 1988, Squid Game)" aria-label="Cari di TMDB" value={tmdbQ} onChange={(e) => setTmdbQ(e.target.value)} />
            <button type="submit" className="btn shrink-0" disabled={searching}>{searching ? "Mencari..." : "Cari"}</button>
          </form>
          {addErr && <p role="alert" className="mt-3 text-sm text-[var(--soft)]">{addErr}</p>}
          {hits.length > 0 && <div className="mt-3 grid max-h-52 gap-2 overflow-y-auto pr-1">
            {hits.map((h) => {
              const selected = form.meta?.id === h.id && form.title === h.title;
              return (
                <button type="button" key={`${h.type}-${h.id}`} onClick={() => { setAddErr(""); setGenreAutoTag(true); setForm({ ...form, title: h.title, genres: h.archiveGenres?.length ? h.archiveGenres : [GENRES[0]], type: h.type, meta: { id: h.id, poster: h.poster, year: h.year, date: h.date, overview: h.overview } }); autoDetectGenres(h.id, h.type, h.archiveGenres); }} className={"line flex items-center gap-3 rounded-xl p-2 text-left transition " + (selected ? "border-[var(--accent)] bg-[var(--card)]" : "bg-[var(--surface)] hover:border-[var(--accent)]/60")}>
                  {h.poster ? <img src={img(h.poster)} alt={h.title} className="h-14 w-10 shrink-0 rounded-md object-cover" /> : <span className="line flex h-14 w-10 shrink-0 items-center justify-center rounded-md text-[10px]">No img</span>}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-sm">{h.title}</p>
                    <p className="muted text-xs">{[h.year || "–", h.type, h.archiveGenres?.join(", ")].filter(Boolean).join(" • ")}</p>
                  </div>
                </button>
              );
            })}
          </div>}
          <form onSubmit={addTitle} className="mt-4 grid gap-3">
            <input className="field" placeholder="Judul drama / movie" aria-label="Judul drama atau movie" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--soft)]">Genre <span className="muted font-normal">{genreAutoTag ? "(otomatis dari TMDB, bisa disesuaikan)" : "(pilih satu atau lebih)"}</span></p>
              <div className="flex flex-wrap gap-1.5">
                {GENRES.map((g) => {
                  const active = form.genres.includes(g);
                  return (
                    <button key={g} type="button" onClick={() => { setGenreAutoTag(false); setForm({ ...form, genres: toggleGenreList(form.genres, g) }); }} aria-pressed={active} className={"line rounded-full px-2.5 py-1 text-xs font-semibold transition " + (active ? "border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--soft)]" : "bg-[var(--surface)] muted hover:text-white")}>{g}</button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <select aria-label="Tipe" className="field" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as "Drama" | "Movie" })}><option value="Drama">Drama</option><option value="Movie">Movie</option></select>
              <select aria-label="Status" className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })}>{STATUS.map((s) => <option key={s}>{s}</option>)}</select>
              <select aria-label="Rating" className="field" value={form.rating} onChange={(e) => setForm({ ...form, rating: +e.target.value })}>{[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n ? "★ " + n : "Belum dinilai"}</option>)}</select>
              <select aria-label="Tahun ditonton" className="field" value={form.watchYear} onChange={(e) => setForm({ ...form, watchYear: e.target.value })}><option value="">Thn tonton</option>{WATCH_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button type="button" className="field" aria-pressed={form.favorite} onClick={() => setForm({ ...form, favorite: !form.favorite })}>{form.favorite ? "★ Favorit" : "Jadikan favorit"}</button>
              <div className="flex gap-2">
                <button type="button" className="field" onClick={closeAdd}>Batal</button>
                <button type="submit" className="btn">Simpan</button>
              </div>
            </div>
          </form>
        </motion.div>
      </div>}
      {lightbox && <div className="fixed inset-0 z-30 grid place-items-center bg-black/85 p-4" onClick={() => setLightbox(null)}>
        <div role="dialog" aria-label={lightbox.title} onClick={(e) => e.stopPropagation()} className="line flex max-h-[92vh] max-w-3xl flex-col overflow-hidden rounded-2xl bg-[var(--surface)] p-4">
          <img src={imgFull(lightbox.url, lightbox.kind === "Core")} alt={lightbox.title} className="max-h-[72vh] w-auto rounded-xl object-contain" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-sm">{lightbox.title}</p>
              <p className="muted text-xs">{[lightbox.kind, lightbox.season ? `Season ${lightbox.season}` : ""].filter(Boolean).join(" • ")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="field flex items-center gap-1.5 text-xs" onClick={() => toggleGalleryItem(lightbox.title, lightbox.url, lightbox.kind)}>
                {inGallery(lightbox.title, lightbox.url) ? <><Check size={14} /> Tersimpan di Galeri</> : <><Plus size={14} /> Simpan ke Galeri</>}
              </button>
              {lightbox.kind === "Poster" && (() => {
                const item = all.find((x) => x.title === lightbox.title);
                if (!item) return null;
                const active = item.meta?.poster === lightbox.url;
                return (
                  <button type="button" className="field text-xs" disabled={active} onClick={() => save(item, { poster: lightbox.url })}>
                    {active ? "Poster Utama" : "Jadikan Poster Utama"}
                  </button>
                );
              })()}
              <button type="button" className="btn text-xs" onClick={() => setLightbox(null)}>Tutup</button>
            </div>
          </div>
        </div>
      </div>}
      {collagePreview && <div className="fixed inset-0 z-30 flex flex-col bg-black/90 p-3 backdrop-blur-xs sm:p-5" onClick={() => { setCollagePreview(null); setArchiveZoom(1); }}>
        <div role="dialog" aria-label={collagePreview.title} onClick={(e) => e.stopPropagation()} className="line mx-auto flex h-full max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[var(--surface)] p-3.5 sm:p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">{collagePreview.title}</p>
              <p className="muted text-xs">{collagePreview.subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" aria-label="Perkecil" onClick={() => setArchiveZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} disabled={archiveZoom <= 1} className="line rounded-lg bg-[var(--bg)] p-1.5 text-[var(--soft)] disabled:opacity-40"><ZoomOut size={14} /></button>
              <button type="button" onClick={() => setArchiveZoom(1)} className="line num rounded-lg bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--soft)]">{Math.round(archiveZoom * 100)}%</button>
              <button type="button" aria-label="Perbesar" onClick={() => setArchiveZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))} disabled={archiveZoom >= 4} className="line rounded-lg bg-[var(--bg)] p-1.5 text-[var(--soft)] disabled:opacity-40"><ZoomIn size={14} /></button>
              <a href={collagePreview.dataUrl} download={`${collagePreview.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "kolase"}.jpg`} className="field ml-1 flex items-center gap-1.5 py-1 text-xs"><Download size={14} /> Download</a>
              <button type="button" className="btn py-1 text-xs" onClick={() => { setCollagePreview(null); setArchiveZoom(1); }}>Tutup</button>
            </div>
          </div>
          <div className={"flex flex-1 overflow-auto rounded-xl bg-[var(--bg)] p-2 " + (archiveZoom > 1 ? "items-start justify-start" : "items-center justify-center")}>
            <img
              src={collagePreview.dataUrl}
              alt={collagePreview.title}
              onClick={() => setArchiveZoom((z) => (z >= 2.5 ? 1 : +(z + 0.75).toFixed(2)))}
              style={archiveZoom > 1 ? { width: `${Math.round(archiveZoom * 70)}vw`, maxWidth: "none", height: "auto" } : undefined}
              className={"rounded-xl " + (archiveZoom === 1 ? "max-h-[76dvh] w-auto max-w-full cursor-zoom-in object-contain" : "shrink-0 cursor-zoom-out")}
            />
          </div>
        </div>
      </div>}
      {collageOpen && (
        <CollageModal
          open={collageOpen}
          onClose={() => setCollageOpen(false)}
          all={all}
          genres={GENRES}
          gallery={gallery}
          mediaImages={mediaImages}
          onCacheImages={(k, imgs) => {
            const hit = all.find((x) => `${x.type}-${x.meta?.id}` === k);
            cacheMediaImages(k, imgs, hit?.meta?.poster);
          }}
          theme={theme}
          initialDrama={collageDrama}
          onArchive={addArchivedCollage}
        />
      )}
    </MotionConfig>
  );
}
