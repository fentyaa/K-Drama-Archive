import { createClient as createAdminClient } from "@supabase/supabase-js";
import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";
import { createClient as createAnonClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type ArchiveState = {
  mine: Record<string, unknown>;
  custom: unknown[];
  gallery: unknown[];
  collages: unknown[];
  ytClips: unknown[];
  themePref: string;
  updatedAt: number;
};

const EMPTY_STATE: ArchiveState = {
  mine: {},
  custom: [],
  gallery: [],
  collages: [],
  ytClips: [],
  themePref: "auto",
  updatedAt: 0,
};

const DATA_DIR = path.join(process.cwd(), "data");
const ARCHIVE_FILE = path.join(DATA_DIR, "archive.json");

let writeQueue = Promise.resolve();

function getAdminSupabase() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = (process.env.SUPABASE_SECRET_KEY ?? "").trim();
  if (!url || !key) return null;
  if (/^postgres(ql)?:\/\//i.test(key)) {
    throw new Error("SUPABASE_SECRET_KEY di .env.local harus berisi API Secret Key (mis. sb_secret_...), bukan connection string postgresql://.");
  }
  return createAdminClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normalizeState(raw: any): ArchiveState {
  return {
    mine: raw?.mine && typeof raw.mine === "object" ? raw.mine : {},
    custom: Array.isArray(raw?.custom) ? raw.custom : [],
    gallery: Array.isArray(raw?.gallery) ? raw.gallery : [],
    collages: Array.isArray(raw?.collages) ? raw.collages : [],
    ytClips: Array.isArray(raw?.ytClips ?? raw?.yt_clips) ? (raw.ytClips ?? raw.yt_clips) : [],
    themePref: typeof (raw?.themePref ?? raw?.theme_pref) === "string" ? (raw.themePref ?? raw.theme_pref) : "auto",
    updatedAt: Number(raw?.updatedAt ?? raw?.updated_at ?? 0) || 0,
  };
}

async function readLocalArchive(): Promise<ArchiveState> {
  try {
    const raw = await readFile(ARCHIVE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const norm = normalizeState(parsed);
    return { ...norm, updatedAt: norm.updatedAt || 1 };
  } catch {
    return { ...EMPTY_STATE };
  }
}

async function writeLocalArchive(state: ArchiveState) {
  try {
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = `${ARCHIVE_FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(state), "utf8");
    await rename(tmp, ARCHIVE_FILE);
  } catch {
    // Ignore on read-only serverless filesystems (e.g. Vercel)
  }
}

async function readSupabaseArchive(): Promise<ArchiveState | null> {
  const sb = getAdminSupabase();
  if (!sb) return null;

  const { data, error } = await sb
    .from("archive_state")
    .select("mine, custom, gallery, collages, yt_clips, theme_pref, updated_at")
    .eq("id", "default")
    .maybeSingle();

  if (error) throw new Error(error.message);

  if (data) return normalizeState(data);

  // First run: migrate local data/archive.json to Supabase if present
  const local = await readLocalArchive();
  if (local.updatedAt > 0) {
    await writeSupabaseArchive(local);
    return local;
  }
  return { ...EMPTY_STATE };
}

async function writeSupabaseArchive(state: ArchiveState) {
  const sb = getAdminSupabase();
  if (!sb) return false;

  const { error } = await sb.from("archive_state").upsert(
    {
      id: "default",
      mine: state.mine,
      custom: state.custom,
      gallery: state.gallery,
      collages: state.collages,
      yt_clips: state.ytClips,
      theme_pref: state.themePref,
      updated_at: state.updatedAt,
    },
    { onConflict: "id" }
  );

  if (error) throw new Error(error.message);
  return true;
}

export async function GET(req: Request) {
  const check = new URL(req.url).searchParams.get("check");
  if (check === "todos") {
    try {
      const sb = await createAnonClient();
      const { data, error } = await sb.from("todos").select("id, title").limit(5);
      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, rows: data ?? [] });
    } catch (e: any) {
      return Response.json({ ok: false, error: e?.message || "Gagal membaca tabel todos." }, { status: 500 });
    }
  }

  try {
    const cloud = await readSupabaseArchive();
    if (cloud) return Response.json(cloud);
  } catch (e: any) {
    return Response.json({ error: e?.message || "Gagal membaca data arsip dari Supabase." }, { status: 500 });
  }
  return Response.json(await readLocalArchive());
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    let savedAt = Date.now();

    const task = writeQueue.then(async () => {
      const sb = getAdminSupabase();
      const cur = body?.reset
        ? { ...EMPTY_STATE }
        : sb
        ? (await readSupabaseArchive()) ?? { ...EMPTY_STATE }
        : await readLocalArchive();

      const next: ArchiveState = {
        mine: body?.mine && typeof body.mine === "object" ? body.mine : cur.mine,
        custom: Array.isArray(body?.custom) ? body.custom : cur.custom,
        gallery: Array.isArray(body?.gallery) ? body.gallery : cur.gallery,
        collages: Array.isArray(body?.collages) ? body.collages : cur.collages,
        ytClips: Array.isArray(body?.ytClips) ? body.ytClips : cur.ytClips,
        themePref: typeof body?.themePref === "string" ? body.themePref : cur.themePref,
        updatedAt: Date.now(),
      };
      savedAt = next.updatedAt;
      if (sb) await writeSupabaseArchive(next);
      await writeLocalArchive(next);
    });

    writeQueue = task.catch(() => {});
    await task;
    return Response.json({ ok: true, updatedAt: savedAt });
  } catch (e: any) {
    return Response.json({ error: e?.message || "Gagal menyimpan data arsip." }, { status: 500 });
  }
}
