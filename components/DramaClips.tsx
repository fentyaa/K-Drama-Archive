"use client";
import { useEffect, useState } from "react";
import { Film, Play, Plus, Trash2, Upload, X } from "lucide-react";
import { LocalClip, YtClip, addYtClip, deleteLocalClip, fmtSec, listLocalClips, listYtClips, parseSec, parseYoutube, removeYtClip, saveLocalClip } from "@/lib/clips";

type TmdbVideo = { id: string; key: string; name: string; type: string; seasonLabel?: string };
type ActivePlay =
  | { kind: "yt"; key: string; title: string; start?: number; end?: number }
  | { kind: "local"; url: string; title: string };

const videoCache = new Map<string, TmdbVideo[]>();

export default function DramaClips({ title, tmdbId, media }: { title: string; tmdbId?: number; media: "Drama" | "Movie" }) {
  const [tmdbVideos, setTmdbVideos] = useState<TmdbVideo[]>([]);
  const [vidLoading, setVidLoading] = useState(false);
  const [ytClips, setYtClips] = useState<YtClip[]>([]);
  const [localClips, setLocalClips] = useState<(LocalClip & { url: string })[]>([]);
  const [playing, setPlaying] = useState<ActivePlay | null>(null);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<"yt" | "file">("yt");
  const [ytUrl, setYtUrl] = useState("");
  const [label, setLabel] = useState("");
  const [startStr, setStartStr] = useState("0:00");
  const [endStr, setEndStr] = useState("0:15");
  const [clipErr, setClipErr] = useState("");

  useEffect(() => {
    setPlaying(null);
    setAdding(false);
    setClipErr("");
    setYtClips(listYtClips(title));

    let urls: string[] = [];
    let cancelled = false;
    listLocalClips(title).then((items) => {
      if (cancelled) return;
      const mapped = items.map((c) => {
        const url = URL.createObjectURL(c.blob);
        urls.push(url);
        return { ...c, url };
      });
      setLocalClips(mapped);
    });

    if (tmdbId) {
      const k = `${media}-${tmdbId}`;
      const cached = videoCache.get(k);
      if (cached && cached.length > 0) {
        setTmdbVideos(cached);
      } else {
        setVidLoading(true);
        fetch(`/api/tmdb?videos=${tmdbId}&media=${media}`)
          .then((r) => (r.ok ? r.json() : []))
          .then((d) => {
            if (!cancelled && Array.isArray(d)) {
              if (d.length > 0) videoCache.set(k, d);
              setTmdbVideos(d);
            }
          })
          .catch(() => {})
          .finally(() => { if (!cancelled) setVidLoading(false); });
      }
    } else {
      setTmdbVideos([]);
    }

    return () => {
      cancelled = true;
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [title, tmdbId, media]);

  function onYtInput(val: string) {
    setYtUrl(val);
    const parsed = parseYoutube(val);
    if (parsed?.start !== undefined) {
      setStartStr(fmtSec(parsed.start));
      setEndStr(fmtSec(parsed.start + 15));
    }
  }

  function handleSaveYt(e: React.FormEvent) {
    e.preventDefault();
    setClipErr("");
    const parsed = parseYoutube(ytUrl);
    if (!parsed) return setClipErr("Link YouTube tidak valid.");
    const start = parseSec(startStr) ?? 0;
    const endRaw = parseSec(endStr);
    const end = endRaw !== null && endRaw > start ? endRaw : start + 15;
    const created = addYtClip({
      title,
      label: label.trim() || `Klip ${fmtSec(start)}–${fmtSec(end)}`,
      ytKey: parsed.key,
      start,
      end,
    });
    setYtClips((prev) => [created, ...prev]);
    setPlaying({ kind: "yt", key: created.ytKey, title: created.label, start: created.start, end: created.end });
    setYtUrl(""); setLabel(""); setAdding(false);
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setClipErr("");
    const saved = await saveLocalClip(title, label.trim() || file.name.replace(/\.[^.]+$/, ""), file);
    if (!saved) return setClipErr("Gagal menyimpan video di browser.");
    const url = URL.createObjectURL(saved.blob);
    setLocalClips((prev) => [{ ...saved, url }, ...prev]);
    setPlaying({ kind: "local", url, title: saved.label });
    setLabel(""); setAdding(false);
  }

  async function handleDeleteLocal(id: string, url: string) {
    await deleteLocalClip(id);
    URL.revokeObjectURL(url);
    setLocalClips((prev) => prev.filter((c) => c.id !== id));
    if (playing?.kind === "local" && playing.url === url) setPlaying(null);
  }

  function handleDeleteYt(id: string) {
    removeYtClip(id);
    setYtClips((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--soft)]">
          <Film size={13} /> Cuplikan &amp; Trailer
        </p>
        <button type="button" onClick={() => setAdding(!adding)} className="field flex shrink-0 items-center gap-1 px-2.5 py-1 text-[11px] hover:border-[var(--accent)]">
          {adding ? <><X size={12} /> Tutup</> : <><Plus size={12} /> <span className="hidden sm:inline">Tambah Klip 10–15d</span><span className="sm:hidden">Klip 10–15d</span></>}
        </button>
      </div>

      {playing && (
        <div className="line mb-3 overflow-hidden rounded-xl bg-black">
          {playing.kind === "yt" ? (
            <iframe
              title={playing.title}
              src={`https://www.youtube.com/embed/${playing.key}?autoplay=1&rel=0${playing.start !== undefined ? `&start=${playing.start}` : ""}${playing.end !== undefined ? `&end=${playing.end}` : ""}`}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="aspect-video w-full"
            />
          ) : (
            <video src={playing.url} controls autoPlay playsInline loop className="aspect-video w-full bg-black" />
          )}
          <div className="flex items-center justify-between gap-2 bg-[var(--surface)] px-3 py-1.5 text-xs">
            <span className="truncate font-semibold">{playing.title}</span>
            <button type="button" className="muted hover:text-white" onClick={() => setPlaying(null)}>Tutup player</button>
          </div>
        </div>
      )}

      {adding && (
        <div className="line mb-3 rounded-xl bg-[var(--surface)] p-3">
          <div className="mb-2.5 flex gap-1.5">
            <button type="button" onClick={() => setTab("yt")} className={"line rounded-lg px-2.5 py-1 text-xs font-semibold " + (tab === "yt" ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "muted")}>Link YouTube (10–15d)</button>
            <button type="button" onClick={() => setTab("file")} className={"line rounded-lg px-2.5 py-1 text-xs font-semibold " + (tab === "file" ? "border-[var(--accent)] bg-[var(--card)] text-[var(--soft)]" : "muted")}>Upload Video (.mp4)</button>
          </div>
          {clipErr && <p className="mb-2 text-xs text-red-300">{clipErr}</p>}
          {tab === "yt" ? (
            <form onSubmit={handleSaveYt} className="grid gap-2">
              <input className="field py-1.5 text-xs" placeholder="Tempel link YouTube / Shorts adegan favorit" aria-label="Link YouTube" value={ytUrl} onChange={(e) => onYtInput(e.target.value)} />
              <div className="grid grid-cols-3 gap-2">
                <input className="field col-span-3 py-1.5 text-xs sm:col-span-1" placeholder="Label (mis. Adegan lucu)" aria-label="Label klip" value={label} onChange={(e) => setLabel(e.target.value)} />
                <input className="field py-1.5 text-xs" placeholder="Mulai (0:45)" aria-label="Detik mulai" value={startStr} onChange={(e) => setStartStr(e.target.value)} />
                <input className="field py-1.5 text-xs" placeholder="Selesai (1:00)" aria-label="Detik selesai" value={endStr} onChange={(e) => setEndStr(e.target.value)} />
              </div>
              <button type="submit" className="btn py-1.5 text-xs">Simpan Klip YouTube</button>
            </form>
          ) : (
            <div className="grid gap-2">
              <input className="field py-1.5 text-xs" placeholder="Label klip (mis. Core scene Ep 4)" aria-label="Label video" value={label} onChange={(e) => setLabel(e.target.value)} />
              <label className="field flex cursor-pointer items-center justify-center gap-1.5 py-2 text-xs hover:border-[var(--accent)]">
                <Upload size={13} /> Pilih file video (.mp4 / .webm)
                <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => { handleFileUpload(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {localClips.map((c) => (
          <div key={c.id} className="line flex items-center gap-1 rounded-lg bg-[var(--surface)] pl-2.5 pr-1 py-1 text-xs">
            <button type="button" onClick={() => setPlaying({ kind: "local", url: c.url, title: c.label })} className="flex items-center gap-1.5 font-semibold text-[var(--soft)] hover:underline">
              <Play size={11} className="fill-current" /> {c.label}
            </button>
            <button type="button" aria-label="Hapus klip" onClick={() => handleDeleteLocal(c.id, c.url)} className="muted p-1 hover:text-red-300"><Trash2 size={11} /></button>
          </div>
        ))}
        {ytClips.map((c) => (
          <div key={c.id} className="line flex items-center gap-1 rounded-lg bg-[var(--surface)] pl-2.5 pr-1 py-1 text-xs">
            <button type="button" onClick={() => setPlaying({ kind: "yt", key: c.ytKey, title: c.label, start: c.start, end: c.end })} className="flex items-center gap-1.5 font-semibold text-[var(--soft)] hover:underline">
              <Play size={11} className="fill-current" /> {c.label} <span className="muted font-normal">({fmtSec(c.start)}–{fmtSec(c.end)})</span>
            </button>
            <button type="button" aria-label="Hapus klip" onClick={() => handleDeleteYt(c.id)} className="muted p-1 hover:text-red-300"><Trash2 size={11} /></button>
          </div>
        ))}
        {tmdbVideos.map((v) => (
          <button key={v.id} type="button" title={v.name} onClick={() => setPlaying({ kind: "yt", key: v.key, title: v.seasonLabel ? `${v.seasonLabel} — ${v.name}` : v.name })} className="line flex items-center gap-1.5 rounded-lg bg-[var(--bg)] px-2.5 py-1 text-xs transition hover:border-[var(--accent)]">
            <Play size={11} className="text-[var(--soft)]" />
            {v.seasonLabel ? (
              <>
                <span className="font-semibold text-[var(--soft)]">{v.seasonLabel}</span>
                <span className="muted text-[10px]">• {v.type}</span>
              </>
            ) : (
              <>
                <span className="max-w-44 truncate">{v.name}</span>
                <span className="muted text-[10px]">({v.type})</span>
              </>
            )}
          </button>
        ))}
        {!vidLoading && !localClips.length && !ytClips.length && !tmdbVideos.length && (
          <p className="muted text-xs">Belum ada trailer/klip. Klik &ldquo;Tambah Klip 10–15d&rdquo; untuk simpan adegan favoritmu.</p>
        )}
        {vidLoading && <p className="muted text-xs">Memuat trailer dari TMDB...</p>}
      </div>
    </div>
  );
}
