import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";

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

async function readArchive(): Promise<ArchiveState> {
  try {
    const raw = await readFile(ARCHIVE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      mine: parsed?.mine && typeof parsed.mine === "object" ? parsed.mine : {},
      custom: Array.isArray(parsed?.custom) ? parsed.custom : [],
      gallery: Array.isArray(parsed?.gallery) ? parsed.gallery : [],
      collages: Array.isArray(parsed?.collages) ? parsed.collages : [],
      ytClips: Array.isArray(parsed?.ytClips) ? parsed.ytClips : [],
      themePref: typeof parsed?.themePref === "string" ? parsed.themePref : "auto",
      updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : 1,
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

async function writeArchive(state: ArchiveState) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${ARCHIVE_FILE}.tmp`;
  await writeFile(tmp, JSON.stringify(state), "utf8");
  await rename(tmp, ARCHIVE_FILE);
}

export async function GET() {
  return Response.json(await readArchive());
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    let savedAt = Date.now();

    const task = writeQueue.then(async () => {
      const cur = body?.reset ? { ...EMPTY_STATE } : await readArchive();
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
      await writeArchive(next);
    });

    writeQueue = task.catch(() => {});
    await task;
    return Response.json({ ok: true, updatedAt: savedAt });
  } catch {
    return Response.json({ error: "Gagal menyimpan data arsip ke server." }, { status: 500 });
  }
}
