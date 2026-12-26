import { seed } from "@/lib/collection";

function getKey() {
  return (process.env.TMDB_API_KEY ?? "").trim();
}

async function tmdb(path: string, q: Record<string, string> = {}, fresh = false) {
  const key = getKey();
  const u = new URL("https://api.themoviedb.org/3/" + path);
  u.search = new URLSearchParams(q).toString();
  const long = key.length > 40;
  if (!long) u.searchParams.set("api_key", key);
  const r = await fetch(u, {
    headers: long ? { Authorization: `Bearer ${key}` } : {},
    ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: 300 } }),
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

function cachedJson(data: unknown, fresh: boolean, sMaxAge = 300) {
  return Response.json(data, {
    headers: {
      "Cache-Control": fresh ? "no-store" : `public, s-maxage=${sMaxAge}, stale-while-revalidate=1800`,
    },
  });
}
const TMDB_GENRES: Record<number, string> = {
  10759: "Aksi", 28: "Aksi", 12: "Petualangan", 16: "Animasi", 35: "Komedi", 80: "Kriminal",
  18: "Drama", 10751: "Keluarga", 14: "Fantasi", 10765: "Fantasi", 36: "Sejarah", 27: "Horor",
  9648: "Misteri", 10749: "Romansa", 878: "Sci-Fi", 53: "Thriller", 10768: "Politik",
};
const meta = (v: any) => {
  const date = v.first_air_date || v.release_date || "";
  const genres = [...new Set(((v.genre_ids ?? []) as number[]).map((id) => TMDB_GENRES[id]).filter(Boolean))];
  return { id: v.id, poster: v.poster_path, year: date.slice(0, 4), date, overview: v.overview, ...(genres.length ? { genres } : {}) };
};
function extractSeasons(details: any) {
  const today = new Date().toISOString().slice(0, 10);
  const raw = (details?.seasons ?? []) as any[];
  const list = raw
    .filter((s) => s?.season_number >= 1 && s?.air_date && s.air_date <= today && (s.episode_count ?? 1) > 0)
    .map((s) => ({
      season: s.season_number as number,
      year: String(s.air_date).slice(0, 4),
      date: String(s.air_date),
      ...(s.poster_path ? { poster: String(s.poster_path) } : {}),
    }));
  return list.length > 1 ? list : undefined;
}
function extractNextSeason(details: any) {
  if (!details) return undefined;
  const today = new Date().toISOString().slice(0, 10);
  const raw = ((details.seasons ?? []) as any[]).filter((s) => s?.season_number >= 1);
  const airedNums = raw
    .filter((s) => s.air_date && s.air_date <= today && (s.episode_count ?? 1) > 0)
    .map((s) => s.season_number as number);
  const maxAired = airedNums.length ? Math.max(...airedNums) : 0;

  const scheduled = raw.find((s) => s.season_number >= 2 && s.air_date && s.air_date > today);
  if (scheduled) {
    return {
      season: scheduled.season_number as number,
      date: String(scheduled.air_date),
      ...(scheduled.episode_count ? { episodes: scheduled.episode_count as number } : {}),
      state: "scheduled" as const,
      tmdbStatus: details.status ? String(details.status) : undefined,
    };
  }
  const nextEp = details.next_episode_to_air;
  if (nextEp?.season_number >= 2 && nextEp?.air_date && nextEp.air_date > today && nextEp.season_number > maxAired) {
    return {
      season: nextEp.season_number as number,
      date: String(nextEp.air_date),
      state: "scheduled" as const,
      tmdbStatus: details.status ? String(details.status) : undefined,
    };
  }

  const activeRenewal =
    details.in_production === true ||
    details.status === "Returning Series" ||
    details.status === "In Production" ||
    details.status === "Planned";
  const airingLowerSeason = Boolean(nextEp && nextEp.season_number <= maxAired);
  if (activeRenewal && !airingLowerSeason) {
    const planned = raw.find((s) => s.season_number >= 2 && s.season_number > maxAired && !s.air_date);
    if (planned) {
      return {
        season: planned.season_number as number,
        ...(planned.episode_count ? { episodes: planned.episode_count as number } : {}),
        state: "confirmed" as const,
        tmdbStatus: details.status ? String(details.status) : "In Production",
      };
    }
  }
  return undefined;
}
function extractAiring(details: any, media = "Drama") {
  const today = new Date().toISOString().slice(0, 10);
  if (media === "Movie") {
    const rd = details?.release_date ? String(details.release_date) : "";
    return { airing: (rd && rd > today ? "upcoming" : "ended") as "ongoing" | "ended" | "upcoming" };
  }
  const nowMs = Date.now();
  const first = details?.first_air_date ? String(details.first_air_date) : "";
  const ne = details?.next_episode_to_air;
  const le = details?.last_episode_to_air;
  const daysNext = ne?.air_date ? (Date.parse(String(ne.air_date)) - nowMs) / 86400000 : Infinity;
  const daysLast = le?.air_date ? (nowMs - Date.parse(String(le.air_date))) / 86400000 : Infinity;
  if ((!le && ne?.air_date && String(ne.air_date) > today) || (first && first > today)) {
    return {
      airing: "upcoming" as const,
      ...(ne?.air_date ? { nextEp: { season: Number(ne.season_number || 1), episode: Number(ne.episode_number || 1), date: String(ne.air_date) } } : {}),
    };
  }
  const activelyAiring = Boolean(
    (ne && daysNext <= 35 && (!le || ne.season_number === le.season_number || daysLast <= 35)) ||
    (details?.status !== "Ended" && details?.status !== "Canceled" && daysLast >= 0 && daysLast <= 10)
  );
  if (activelyAiring) {
    return {
      airing: "ongoing" as const,
      ...(ne?.air_date ? { nextEp: { season: Number(ne.season_number || 1), episode: Number(ne.episode_number || 1), date: String(ne.air_date) } } : {}),
    };
  }
  return { airing: "ended" as const };
}
const EXCLUDED_GENRES = new Set([10763, 10764, 10767]);

function inferArchiveGenres(genreIds: number[], keywords: string[] = [], overview = ""): string[] {
  const kw = keywords.join(" ").toLowerCase();
  const text = `${kw} ${overview}`.toLowerCase();
  const g = new Set<string>();

  if (/\b(doctor|surgeon|hospital|medical|nurse|clinic|obgyn|gynecologist|resident|forensic)\b/.test(text)) g.add("Medis");
  if (genreIds.includes(80) || /\b(lawyer|attorney|prosecutor|courtroom|legal|police|detective|crime|criminal|vigilante|law firm)\b/.test(text)) g.add("Hukum & Kriminal");
  if (genreIds.includes(10759) || genreIds.includes(28) || /\b(assassin|contract killer|spy|secret agent|martial|superhero|firearm|guns|undercover|rescue mission)\b/.test(text)) g.add("Aksi");
  if (genreIds.includes(10765) || genreIds.includes(14) || /\b(ghost|supernatural|demon|time travel|reincarnation|heaven|afterlife|witch|shaman|superpower|body swap|transmigration|fantasy)\b/.test(text)) g.add("Fantasi");
  if (genreIds.includes(53) || genreIds.includes(27) || genreIds.includes(9648) || /\b(thriller|serial killer|exorcism|curse|kidnapping|cold case|suspense)\b/.test(text)) g.add("Thriller");
  if (genreIds.includes(10749) || /\b(romcom|romance|arranged marriage|sweetheart|first love|love triangle)\b/.test(text)) g.add("Romcom");
  if (genreIds.includes(10751) || genreIds.includes(36) || /\b(slice of life|family|high school|youth|sports|coming of age|rural|village|friendship|baseball|badminton|rugby|workplace|housewife)\b/.test(kw)) g.add("Kehidupan");

  if (!g.size) {
    if (genreIds.includes(35) && genreIds.includes(18)) g.add("Romcom");
    if (genreIds.includes(18)) g.add("Kehidupan");
  }
  return g.size ? [...g] : ["Lainnya"];
}

async function getCast(id: number, media: string, limit = 12) {
  const res = await tmdb(media === "Movie" ? `movie/${id}/credits` : `tv/${id}/aggregate_credits`);
  return (res.cast ?? []).slice(0, limit).map((v: any) => ({
    id: v.id,
    name: v.name || "",
    photo: v.profile_path ?? null,
    character: v.roles?.[0]?.character || v.character || "",
  }));
}

async function getActorWorks(personId: number) {
  const res = await tmdb(`person/${personId}/combined_credits`);
  const seen = new Set<number>();
  return (res.cast ?? [])
    .filter((v: any) => {
      if (v.original_language !== "ko" || (v.media_type !== "tv" && v.media_type !== "movie")) return false;
      if ((v.genre_ids ?? []).some((g: number) => EXCLUDED_GENRES.has(g))) return false;
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    })
    .sort((a: any, b: any) => (b.vote_count ?? 0) - (a.vote_count ?? 0) || (b.popularity ?? 0) - (a.popularity ?? 0))
    .slice(0, 24)
    .map((v: any) => ({
      ...meta(v),
      title: v.name || v.title || "",
      type: v.media_type === "movie" ? "Movie" : "Drama",
      character: v.character || "",
    }));
}

async function getImages(id: number, media: string) {
  const rank = (lang: string | null) => (lang === "ko" ? 3 : lang === "en" ? 2 : lang === null ? 1 : 0);
  const dedup = (arr: any[], allowNull: boolean, limit = 40) => {
    const seen = new Set<string>();
    const filtered = arr.filter((v: any) => {
      if (!v?.file_path || seen.has(v.file_path)) return false;
      const ok = v.iso_639_1 === "ko" || v.iso_639_1 === "en" || (allowNull && v.iso_639_1 === null);
      if (!ok) return false;
      seen.add(v.file_path);
      return true;
    });
    const list = filtered.length || allowNull
      ? filtered
      : arr.filter((v: any) => {
          if (!v?.file_path || seen.has(v.file_path) || v.iso_639_1 !== null) return false;
          seen.add(v.file_path);
          return true;
        });
    return list
      .slice()
      .sort((a, b) => rank(b.iso_639_1) - rank(a.iso_639_1) || (b.vote_average ?? 0) - (a.vote_average ?? 0))
      .slice(0, limit)
      .map((v: any) => ({
        path: v.file_path,
        lang: v.iso_639_1 ?? "",
        width: v.width,
        height: v.height,
        ...(v._season ? { season: v._season as number } : {}),
      }));
  };

  if (media === "Movie") {
    const res = await tmdb(`movie/${id}/images`);
    return { posters: dedup(res.posters ?? [], false), backdrops: dedup(res.backdrops ?? [], true) };
  }

  const [res, details] = await Promise.all([
    tmdb(`tv/${id}/images`),
    tmdb(`tv/${id}`).catch(() => ({ seasons: [] })),
  ]);
  const seasonNums = ((details?.seasons ?? []) as { season_number: number }[])
    .map((s) => s.season_number)
    .filter((n) => n >= 1 && n <= 4);
  const seasonImgs = await Promise.all(
    seasonNums.map(async (n) => {
      const s = await tmdb(`tv/${id}/season/${n}/images`).catch(() => ({ posters: [], backdrops: [] }));
      const tag = seasonNums.length > 1 ? n : undefined;
      return {
        posters: (s.posters ?? []).map((v: any) => ({ ...v, _season: tag })),
        backdrops: (s.backdrops ?? []).map((v: any) => ({ ...v, _season: tag })),
      };
    })
  );
  const allPosters = [...seasonImgs.flatMap((s) => s.posters), ...(res.posters ?? [])];
  const allBackdrops = [...seasonImgs.flatMap((s) => s.backdrops), ...(res.backdrops ?? [])];
  return { posters: dedup(allPosters, false), backdrops: dedup(allBackdrops, true) };
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const imgPath = sp.get("img");
  if (imgPath) {
    const w = sp.get("w");
    const size = w === "w342" || w === "w500" || w === "w780" || w === "w1280" ? w : "w500";
    if (!/^\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(imgPath)) {
      return Response.json({ error: "Invalid image path" }, { status: 400 });
    }
    const r = await fetch(`https://image.tmdb.org/t/p/${size}${imgPath}`, { next: { revalidate: 86400 } });
    if (!r.ok) return new Response(null, { status: r.status });
    return new Response(r.body, {
      headers: {
        "Content-Type": r.headers.get("Content-Type") || "image/jpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  }
  if (!getKey()) return Response.json({ error: "TMDB_API_KEY belum diisi di .env.local" }, { status: 503 });
  const fresh = sp.get("fresh") === "1";
  const ids = sp.get("recommend");
  const search = sp.get("search")?.trim();
  const credits = sp.get("credits");
  const images = sp.get("images");
  const videos = sp.get("videos");
  const inferGenre = sp.get("inferGenre");
  const discover = sp.get("discover");
  const newReleases = sp.get("newReleases");
  const topCast = sp.get("topCast");
  const actor = sp.get("actor")?.trim();
  const actorRec = sp.get("actorRec");
  const castRecs = sp.get("castRecs");
  try {
    if (videos && /^\d+$/.test(videos)) {
      const kind = sp.get("media") === "Movie" ? "movie" : "tv";
      const order: Record<string, number> = { Trailer: 3, Teaser: 2, Clip: 1 };
      const langScore = (l?: string | null) => (l === "en" ? 2 : l === "ko" ? 1 : 0);
      const vidQuery = { include_video_language: "en,ko,null" };
      const pickBest = (results: any[] = [], seasonLabel = "") => {
        const best = results
          .filter((v: any) => v.site === "YouTube" && v.key)
          .sort(
            (a: any, b: any) =>
              Number(Boolean(b.official)) - Number(Boolean(a.official)) ||
              (order[b.type] ?? 0) - (order[a.type] ?? 0) ||
              langScore(b.iso_639_1) - langScore(a.iso_639_1)
          )[0];
        return best ? { id: best.id, key: best.key, name: best.name || best.type || "Video", type: best.type || "Trailer", seasonLabel } : null;
      };
      if (kind === "movie") {
        const res = await tmdb(`movie/${videos}/videos`, vidQuery, fresh);
        const hit = pickBest(res.results);
        return cachedJson(hit ? [hit] : [], fresh, hit ? 900 : 60);
      }
      const [seriesRes, details] = await Promise.all([
        tmdb(`tv/${videos}/videos`, vidQuery, fresh),
        tmdb(`tv/${videos}`, {}, fresh).catch(() => ({ seasons: [] })),
      ]);
      const seasonNums = ((details?.seasons ?? []) as { season_number: number }[])
        .map((s) => s.season_number)
        .filter((n) => n >= 1 && n <= 5);
      if (seasonNums.length <= 1) {
        let hit = pickBest(seriesRes.results);
        if (!hit && seasonNums[0]) {
          const s1 = await tmdb(`tv/${videos}/season/${seasonNums[0]}/videos`, vidQuery, fresh).catch(() => ({ results: [] }));
          hit = pickBest(s1.results);
        }
        return cachedJson(hit ? [hit] : [], fresh, hit ? 900 : 60);
      }
      const seasonVids = await Promise.all(
        seasonNums.map(async (n) => {
          const r = await tmdb(`tv/${videos}/season/${n}/videos`, vidQuery, fresh).catch(() => ({ results: [] }));
          return pickBest(r.results, `Season ${n}`);
        })
      );
      const out = seasonVids.filter((v): v is NonNullable<typeof v> => Boolean(v));
      if (!seasonVids[0]) {
        const fallback = pickBest(seriesRes.results, "Season 1");
        if (fallback && !out.some((x) => x.key === fallback.key)) out.unshift(fallback);
      }
      return cachedJson(out, fresh, out.length ? 900 : 60);
    }
    if (newReleases) {
      const now = new Date();
      const y = /^\d{4}$/.test(sp.get("year") || "") ? sp.get("year")! : String(now.getFullYear());
      const mRaw = +(sp.get("month") || "0");
      const m = mRaw >= 1 && mRaw <= 12 ? mRaw : 0;
      const pad2 = (n: number) => String(n).padStart(2, "0");
      const startDate = m ? `${y}-${pad2(m)}-01` : `${y}-01-01`;
      const lastDay = m ? new Date(+y, m, 0).getDate() : 31;
      const endDate = m ? `${y}-${pad2(m)}-${pad2(lastDay)}` : `${y}-12-31`;
      const minVotes = m ? "0" : "6";

      const [tv1, tv2, mv1] = await Promise.all([
        tmdb("discover/tv", {
          with_original_language: "ko",
          without_genres: "10763,10764,10767,16",
          "first_air_date.gte": startDate,
          "first_air_date.lte": endDate,
          "vote_count.gte": minVotes,
          sort_by: "popularity.desc",
          page: "1",
        }),
        tmdb("discover/tv", {
          with_original_language: "ko",
          without_genres: "10763,10764,10767,16",
          "first_air_date.gte": startDate,
          "first_air_date.lte": endDate,
          "vote_count.gte": minVotes,
          sort_by: "popularity.desc",
          page: "2",
        }).catch(() => ({ results: [] })),
        tmdb("discover/movie", {
          with_original_language: "ko",
          without_genres: "16,99",
          "primary_release_date.gte": startDate,
          "primary_release_date.lte": endDate,
          "vote_count.gte": minVotes,
          sort_by: "popularity.desc",
          page: "1",
        }).catch(() => ({ results: [] })),
      ]);

      const seenTv = new Set<number>();
      const tvItems = [...(tv1.results ?? []), ...(tv2.results ?? [])]
        .filter((v: any) => {
          if (!v?.id || !v?.poster_path || seenTv.has(v.id)) return false;
          seenTv.add(v.id);
          return true;
        })
        .map((v: any) => ({
          ...meta(v),
          title: v.name || "",
          type: "Drama" as const,
          archiveGenres: inferArchiveGenres(v.genre_ids ?? [], [], v.overview || ""),
          pop: v.popularity ?? 0,
        }));
      const mvItems = (mv1.results ?? [])
        .filter((v: any) => v?.id && v?.poster_path)
        .slice(0, 10)
        .map((v: any) => ({
          ...meta(v),
          title: v.title || "",
          type: "Movie" as const,
          archiveGenres: inferArchiveGenres(v.genre_ids ?? [], [], v.overview || ""),
          pop: v.popularity ?? 0,
        }));
      const items = [...tvItems, ...mvItems].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.pop - a.pop);
      return cachedJson({ year: y, month: m, items }, fresh);
    }
    if (discover) {
      const p = Math.max(1, Math.min(20, +(sp.get("page") || "1") || 1));
      const [tvRes, mvRes] = await Promise.all([
        tmdb("discover/tv", { with_original_language: "ko", without_genres: "10763,10764,10767,16", "vote_count.gte": "40", sort_by: "popularity.desc", page: String(p) }),
        tmdb("discover/movie", { with_original_language: "ko", without_genres: "16,99", "vote_count.gte": "40", sort_by: "popularity.desc", page: String(p) }),
      ]);
      const tvItems = (tvRes.results ?? []).map((v: any) => ({
        ...meta(v),
        title: v.name || "",
        type: "Drama" as const,
        archiveGenres: inferArchiveGenres(v.genre_ids ?? [], [], v.overview || ""),
        pop: v.popularity ?? 0,
      }));
      const mvItems = (mvRes.results ?? []).slice(0, 6).map((v: any) => ({
        ...meta(v),
        title: v.title || "",
        type: "Movie" as const,
        archiveGenres: inferArchiveGenres(v.genre_ids ?? [], [], v.overview || ""),
        pop: v.popularity ?? 0,
      }));
      const items = [...tvItems, ...mvItems].sort((a, b) => b.pop - a.pop);
      return cachedJson({ page: p, items }, fresh);
    }
    if (inferGenre && /^\d+$/.test(inferGenre)) {
      const kind = sp.get("media") === "Movie" ? "movie" : "tv";
      const d = await tmdb(`${kind}/${inferGenre}`, { append_to_response: "keywords" });
      const genreIds = ((d.genres ?? []) as { id: number }[]).map((x) => x.id);
      const kwList = ((d.keywords?.results ?? d.keywords?.keywords ?? []) as { name: string }[]).map((k) => k.name);
      const seasons = kind === "tv" ? extractSeasons(d) : undefined;
      const nextSeason = kind === "tv" ? extractNextSeason(d) : undefined;
      const airInfo = extractAiring(d, kind === "movie" ? "Movie" : "Drama");
      return cachedJson({
        genres: inferArchiveGenres(genreIds, kwList, d.overview || ""),
        ...(seasons ? { seasons } : {}),
        ...(nextSeason ? { nextSeason } : {}),
        ...airInfo,
      }, fresh);
    }
    if (topCast !== null) {
      const pairs = topCast.split(",").map((p) => p.split(":")).filter(([id]) => /^\d+$/.test(id)).slice(0, 100);
      const counts = new Map<number, { id: number; name: string; photo: string | null; ids: number[] }>();
      for (let i = 0; i < pairs.length; i += 12) {
        const batch = await Promise.all(pairs.slice(i, i + 12).map(async ([id, media]) => {
          try { return { id: +id, cast: await getCast(+id, media === "Movie" ? "Movie" : "Drama", 6) }; }
          catch { return { id: +id, cast: [] }; }
        }));
        for (const entry of batch) {
          for (const c of entry.cast) {
            const cur = counts.get(c.id) ?? { id: c.id, name: c.name, photo: c.photo, ids: [] as number[] };
            if (!cur.ids.includes(entry.id)) cur.ids.push(entry.id);
            counts.set(c.id, cur);
          }
        }
      }
      const ranked = [...counts.values()]
        .map((c) => ({ ...c, total: c.ids.length }))
        .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
        .slice(0, 12);
      return cachedJson(ranked, fresh, 900);
    }
    if (images && /^\d+$/.test(images)) {
      return cachedJson(await getImages(+images, sp.get("media") === "Movie" ? "Movie" : "Drama"), fresh, 1800);
    }
    if (credits && /^\d+$/.test(credits)) {
      return cachedJson(await getCast(+credits, sp.get("media") === "Movie" ? "Movie" : "Drama"), fresh, 1800);
    }
    if (actor) {
      const res = await tmdb("search/person", { query: actor });
      const items = (res.results ?? [])
        .sort((a: any, b: any) => Number(b.known_for_department === "Acting") - Number(a.known_for_department === "Acting") || (b.popularity ?? 0) - (a.popularity ?? 0))
        .slice(0, 8)
        .map((v: any) => ({
          id: v.id,
          name: v.name || "",
          photo: v.profile_path ?? null,
          knownFor: (v.known_for ?? []).slice(0, 2).map((k: any) => k.name || k.title).filter(Boolean).join(", "),
        }));
      return Response.json(items);
    }
    if (actorRec && /^\d+$/.test(actorRec)) {
      return cachedJson(await getActorWorks(+actorRec), fresh, 900);
    }
    if (castRecs !== null) {
      const pairs = castRecs.split(",").map((p) => p.split(":")).filter(([id]) => /^\d+$/.test(id)).slice(0, 5);
      const castLists = await Promise.all(pairs.map(async ([id, media]) => ({ id: +id, cast: await getCast(+id, media === "Movie" ? "Movie" : "Drama", 3) })));
      const actorMap = new Map<number, { actor: { id: number; name: string; photo: string | null }; weight: number; fromIds: number[] }>();
      for (const entry of castLists) {
        for (const c of entry.cast) {
          const cur = actorMap.get(c.id) ?? { actor: { id: c.id, name: c.name, photo: c.photo }, weight: 0, fromIds: [] as number[] };
          cur.weight += 1;
          if (!cur.fromIds.includes(entry.id)) cur.fromIds.push(entry.id);
          actorMap.set(c.id, cur);
        }
      }
      const topActors = [...actorMap.values()].sort((a, b) => b.weight - a.weight).slice(0, 6);
      const groups = await Promise.all(topActors.map(async (entry) => ({ ...entry, items: await getActorWorks(entry.actor.id) })));
      return cachedJson(groups, fresh, 900);
    }
    if (search) {
      const res = await tmdb("search/multi", { query: search });
      const items = (res.results ?? [])
        .filter((v: any) => v.media_type === "tv" || v.media_type === "movie")
        .sort((a: any, b: any) => Number(b.original_language === "ko") - Number(a.original_language === "ko"))
        .slice(0, 10)
        .map((v: any) => ({
          ...meta(v),
          title: v.name || v.title || "",
          type: v.media_type === "movie" ? "Movie" : "Drama",
          lang: v.original_language || "",
          archiveGenres: inferArchiveGenres(v.genre_ids ?? [], [], v.overview || ""),
        }));
      return Response.json(items);
    }
    if (ids !== null) {
      const lists = await Promise.all(ids.split(",").filter((i) => /^\d+$/.test(i)).slice(0, 10).map(async (id) => ({ id: +id, r: (await tmdb(`tv/${id}/recommendations`, {}, fresh)).results })));
      return cachedJson(lists.map((l) => ({ from: l.id, items: l.r.filter((v: any) => v.original_language === "ko").map((v: any) => ({ ...meta(v), title: v.name })) })), fresh, 900);
    }
    const out: Record<string, ReturnType<typeof meta> & { seasons?: ReturnType<typeof extractSeasons>; nextSeason?: ReturnType<typeof extractNextSeason>; airing?: "ongoing" | "ended" | "upcoming"; nextEp?: { season: number; episode: number; date: string } }> = {};
    for (let i = 0; i < seed.length; i += 24)
      await Promise.all(seed.slice(i, i + 24).map(async (x) => {
        const kind = x.type === "Movie" ? "movie" : "tv";
        if (x.tmdbId) {
          const raw = await tmdb(`${kind}/${x.tmdbId}`, {}, fresh);
          const seasons = kind === "tv" ? extractSeasons(raw) : undefined;
          const nextSeason = kind === "tv" ? extractNextSeason(raw) : undefined;
          const airInfo = extractAiring(raw, x.type);
          out[x.title] = { ...meta(raw), ...(seasons ? { seasons } : {}), ...(nextSeason ? { nextSeason } : {}), ...airInfo };
          return;
        }
        const res = await tmdb(`search/${kind}`, { query: x.title }, fresh);
        const hit =
          res.results.find((v: any) => v.original_language === "ko" && !(v.genre_ids ?? []).some((g: number) => EXCLUDED_GENRES.has(g))) ??
          res.results.find((v: any) => v.original_language === "ko");
        if (hit) {
          const details = kind === "tv"
            ? await tmdb(`tv/${hit.id}`, {}, fresh).catch(() => null)
            : null;
          const seasons = details ? extractSeasons(details) : undefined;
          const nextSeason = details ? extractNextSeason(details) : undefined;
          const airInfo = extractAiring(details ?? hit, x.type);
          out[x.title] = { ...meta(hit), ...(seasons ? { seasons } : {}), ...(nextSeason ? { nextSeason } : {}), ...airInfo };
        }
      }));
    return cachedJson(out, fresh);
  } catch {
    return Response.json({ error: "TMDB gagal merespons. Cek API key dan koneksi." }, { status: 502 });
  }
}

export async function POST(req: Request) {
  if (!getKey()) return Response.json({ error: "TMDB_API_KEY belum diisi di .env.local" }, { status: 503 });
  try {
    const body = await req.json();
    const fresh = Boolean(body?.fresh);
    const items = Array.isArray(body?.items) ? (body.items as { id: number; type?: string }[]).slice(0, 60) : [];
    const byId: Record<string, ReturnType<typeof meta> & { seasons?: ReturnType<typeof extractSeasons>; nextSeason?: ReturnType<typeof extractNextSeason>; airing?: "ongoing" | "ended" | "upcoming"; nextEp?: { season: number; episode: number; date: string } }> = {};

    for (let i = 0; i < items.length; i += 24) {
      await Promise.all(
        items.slice(i, i + 24).map(async (it) => {
          if (!it?.id || !Number.isFinite(+it.id)) return;
          const media = it.type === "Movie" ? "Movie" : "Drama";
          const kind = media === "Movie" ? "movie" : "tv";
          try {
            const raw = await tmdb(`${kind}/${+it.id}`, {}, fresh);
            const seasons = kind === "tv" ? extractSeasons(raw) : undefined;
            const nextSeason = kind === "tv" ? extractNextSeason(raw) : undefined;
            const airInfo = extractAiring(raw, media);
            byId[`${media}-${it.id}`] = {
              ...meta(raw),
              ...(seasons ? { seasons } : {}),
              ...(nextSeason ? { nextSeason } : {}),
              ...airInfo,
            };
          } catch {}
        })
      );
    }
    return Response.json({ byId });
  } catch {
    return Response.json({ error: "Gagal menyinkronkan metadata TMDB." }, { status: 502 });
  }
}
