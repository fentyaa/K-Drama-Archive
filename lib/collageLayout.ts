export type LayoutStyle = "mosaic" | "masonry" | "moodboard";

export type LayoutInput = {
  index: number;
  aspect: number;
};

export type PlacedTile = {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
};

function makeRng(seed: number) {
  let s = (Math.abs(seed) + 1) * 1664525 + 1013904223;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type MNode =
  | { kind: "leaf"; index: number; aspect: number; s: number; c: number; p: number; d: number }
  | { kind: "H" | "V"; children: MNode[]; s: number; c: number; p: number; d: number };

function leafNode(index: number, aspect: number): MNode {
  const safe = Math.max(0.25, Math.min(4, aspect || 1));
  return { kind: "leaf", index, aspect: safe, s: safe, c: 0, p: 1 / safe, d: 0 };
}

function combineNode(kind: "H" | "V", children: MNode[], gap: number): MNode {
  if (children.length === 1) return children[0];
  if (kind === "H") {
    const s = children.reduce((acc, ch) => acc + ch.s, 0);
    const c = children.reduce((acc, ch) => acc + ch.c, 0) + (children.length - 1) * gap;
    return { kind: "H", children, s, c, p: 1 / s, d: -c / s };
  }
  const p = children.reduce((acc, ch) => acc + ch.p, 0);
  const d = children.reduce((acc, ch) => acc + ch.d, 0) + (children.length - 1) * gap;
  return { kind: "V", children, s: 1 / p, c: -d / p, p, d };
}

function naturalAspect(slice: LayoutInput[], dir: "H" | "V") {
  if (dir === "H") return slice.reduce((acc, it) => acc + it.aspect, 0);
  return 1 / slice.reduce((acc, it) => acc + 1 / Math.max(0.25, it.aspect), 0);
}

function buildThree(slice: LayoutInput[], targetRatio: number, gap: number, rng: () => number): MNode {
  const perms: [number, number, number][] = [
    [0, 1, 2],
    [1, 0, 2],
    [2, 0, 1],
  ];
  const candidates: MNode[] = [];
  for (const [i, j, k] of perms) {
    const a = leafNode(slice[i].index, slice[i].aspect);
    const b = leafNode(slice[j].index, slice[j].aspect);
    const c = leafNode(slice[k].index, slice[k].aspect);
    candidates.push(combineNode("H", [a, combineNode("V", [b, c], gap)], gap));
    candidates.push(combineNode("V", [a, combineNode("H", [b, c], gap)], gap));
  }
  const a0 = leafNode(slice[0].index, slice[0].aspect);
  const a1 = leafNode(slice[1].index, slice[1].aspect);
  const a2 = leafNode(slice[2].index, slice[2].aspect);
  candidates.push(combineNode("H", [a0, a1, a2], gap));
  candidates.push(combineNode("V", [a0, a1, a2], gap));

  const scored = candidates.map((node) => {
    const r = Math.max(0.1, node.s);
    const aspectErr = Math.abs(Math.log(r / Math.max(0.2, targetRatio)));
    const areas: number[] = [];
    const probeH = 300;
    const probeW = node.s * probeH + node.c;
    if (probeW <= 20) return { node, score: 999 };
    const collect = (nd: MNode, w: number, h: number) => {
      if (nd.kind === "leaf") {
        areas.push(w * h);
        return;
      }
      if (nd.kind === "H") {
        for (const ch of nd.children) collect(ch, ch.s * h + ch.c, h);
      } else {
        for (const ch of nd.children) collect(ch, w, ch.p * w + ch.d);
      }
    };
    collect(node, probeW, probeH);
    const minA = Math.min(...areas);
    const maxA = Math.max(...areas);
    const areaRatio = minA > 0 ? maxA / minA : 99;
    const areaPenalty = areaRatio > 2.2 ? (areaRatio - 2.2) * 1.3 : 0;
    return { node, score: aspectErr + areaPenalty + rng() * 0.08 };
  });

  scored.sort((x, y) => x.score - y.score);
  return scored[0].node;
}

function buildTree(
  slice: LayoutInput[],
  targetW: number,
  targetH: number,
  gap: number,
  rng: () => number,
  depth = 0
): MNode {
  const n = slice.length;
  const targetRatio = Math.max(0.25, targetW) / Math.max(0.25, targetH);
  if (n === 1) return leafNode(slice[0].index, slice[0].aspect);
  if (n === 2) {
    const a = leafNode(slice[0].index, slice[0].aspect);
    const b = leafNode(slice[1].index, slice[1].aspect);
    const hNode = combineNode("H", [a, b], gap);
    const vNode = combineNode("V", [a, b], gap);
    const errH = Math.abs(Math.log(Math.max(0.1, hNode.s) / targetRatio));
    const errV = Math.abs(Math.log(Math.max(0.1, vNode.s) / targetRatio));
    return errH <= errV ? hNode : vNode;
  }
  if (n === 3) return buildThree(slice, targetRatio, gap, rng);

  // Choose H vs V split based on remaining region aspect + small seeded variety
  const preferH = targetRatio >= 1.05 ? rng() < 0.78 : targetRatio <= 0.85 ? rng() < 0.25 : rng() < 0.5;
  const dir: "H" | "V" = preferH ? "H" : "V";

  // Consider 3-way split occasionally when n >= 6 and depth <= 1 for richer composition
  if (n >= 6 && depth <= 1 && rng() < 0.35) {
    const k1 = Math.max(1, Math.min(n - 2, Math.round(n * (0.28 + rng() * 0.14))));
    const k2 = Math.max(k1 + 1, Math.min(n - 1, Math.round(n * (0.62 + rng() * 0.14))));
    const parts = [slice.slice(0, k1), slice.slice(k1, k2), slice.slice(k2)];
    const children = parts.map((sub) => {
      const frac = sub.length / n;
      return buildTree(
        sub,
        dir === "H" ? targetW * frac : targetW,
        dir === "V" ? targetH * frac : targetH,
        gap,
        rng,
        depth + 1
      );
    });
    return combineNode(dir, children, gap);
  }

  // Pick a balanced binary split that steers child aspect toward complementary shape
  const minK = n >= 6 ? Math.max(2, Math.floor(n * 0.32)) : 1;
  const maxK = n >= 6 ? Math.min(n - 2, Math.ceil(n * 0.68)) : n - 1;
  let bestK = Math.floor(n / 2);
  let bestFit = Infinity;
  for (let k = minK; k <= maxK; k++) {
    const left = slice.slice(0, k);
    const right = slice.slice(k);
    const frac = k / n;
    const lw = dir === "H" ? targetW * frac : targetW;
    const lh = dir === "V" ? targetH * frac : targetH;
    const rw = dir === "H" ? targetW * (1 - frac) : targetW;
    const rh = dir === "V" ? targetH * (1 - frac) : targetH;
    const estAspect = (sub: LayoutInput[]) =>
      sub.length <= 2
        ? naturalAspect(sub, dir === "H" ? "V" : "H")
        : sub.reduce((s, x) => s + x.aspect, 0) / sub.length;
    const la = estAspect(left);
    const ra = estAspect(right);
    const err =
      Math.abs(Math.log(la / Math.max(0.2, lw / lh))) +
      Math.abs(Math.log(ra / Math.max(0.2, rw / rh))) +
      Math.abs(frac - 0.5) * 0.4 +
      rng() * 0.25;
    if (err < bestFit) {
      bestFit = err;
      bestK = k;
    }
  }

  const left = slice.slice(0, bestK);
  const right = slice.slice(bestK);
  const frac = bestK / n;
  const leftNode = buildTree(
    left,
    dir === "H" ? Math.max(40, targetW * frac - gap / 2) : targetW,
    dir === "V" ? Math.max(40, targetH * frac - gap / 2) : targetH,
    gap,
    rng,
    depth + 1
  );
  const rightNode = buildTree(
    right,
    dir === "H" ? Math.max(40, targetW * (1 - frac) - gap / 2) : targetW,
    dir === "V" ? Math.max(40, targetH * (1 - frac) - gap / 2) : targetH,
    gap,
    rng,
    depth + 1
  );
  return combineNode(dir, [leftNode, rightNode], gap);
}

function materialize(node: MNode, x: number, y: number, w: number, h: number, gap: number, out: PlacedTile[]) {
  if (node.kind === "leaf") {
    out.push({ index: node.index, x, y, w, h, angle: 0 });
    return;
  }
  if (node.kind === "H") {
    let curX = x;
    for (const ch of node.children) {
      const cw = ch.s * h + ch.c;
      materialize(ch, curX, y, cw, h, gap, out);
      curX += cw + gap;
    }
  } else {
    let curY = y;
    for (const ch of node.children) {
      const chH = ch.p * w + ch.d;
      materialize(ch, x, curY, w, chH, gap, out);
      curY += chH + gap;
    }
  }
}

export function computeMosaicLayout(
  items: LayoutInput[],
  gridX: number,
  gridY: number,
  gridW: number,
  gridH: number,
  gap: number,
  seed: number
): PlacedTile[] {
  if (!items.length) return [];
  if (items.length === 1) {
    const a = items[0].aspect;
    const w = Math.min(gridW, gridH * a);
    const h = w / a;
    return [{ index: items[0].index, x: gridX + (gridW - w) / 2, y: gridY + (gridH - h) / 2, w, h, angle: 0 }];
  }

  let bestPlaced: PlacedTile[] | null = null;
  let bestScore = -Infinity;

  for (let attempt = 0; attempt < 36; attempt++) {
    const rng = makeRng(seed * 97 + attempt * 31 + items.length);
    const ordered = items.slice();
    if (attempt > 0) {
      // Slightly vary local grouping while keeping overall curated mix
      for (let i = ordered.length - 1; i > 0; i--) {
        const span = Math.min(i, attempt % 3 === 0 ? i : 3);
        const j = i - Math.floor(rng() * (span + 1));
        [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
      }
    }

    const root = buildTree(ordered, gridW, gridH, gap, rng, 0);
    if (root.s <= 0) continue;
    const maxHForW = (gridW - root.c) / root.s;
    const rootH = Math.min(gridH, maxHForW);
    const rootW = root.s * rootH + root.c;
    if (rootH <= 40 || rootW <= 40) continue;

    const placed: PlacedTile[] = [];
    const ox = gridX + Math.max(0, (gridW - rootW) / 2);
    const oy = gridY + Math.max(0, (gridH - rootH) / 2);
    materialize(root, ox, oy, rootW, rootH, gap, placed);

    if (placed.some((t) => t.w < 32 || t.h < 32)) continue;

    const areas = placed.map((t) => t.w * t.h);
    const totalArea = areas.reduce((s, a) => s + a, 0);
    const fill = totalArea / (gridW * gridH);
    const minA = Math.min(...areas);
    const maxA = Math.max(...areas);
    const areaRatio = maxA / Math.max(1, minA);
    const ratioPenalty = areaRatio > 1.9 ? (areaRatio - 1.9) * 0.55 : 0;
    const uniqueWidths = new Set(placed.map((t) => Math.round(t.w / 18))).size;
    const varietyBonus = Math.min(0.22, uniqueWidths * 0.03);
    const score = fill - ratioPenalty + varietyBonus;

    if (score > bestScore) {
      bestScore = score;
      bestPlaced = placed;
    }
  }

  return bestPlaced ?? computeMasonryLayout(items, gridX, gridY, gridW, gridH, gap, seed);
}

export function computeMasonryLayout(
  items: LayoutInput[],
  gridX: number,
  gridY: number,
  gridW: number,
  gridH: number,
  gap: number,
  seed: number
): PlacedTile[] {
  if (!items.length) return [];
  const canvasRatio = gridW / Math.max(1, gridH);
  let cols = canvasRatio > 1.25 ? (items.length >= 10 ? 5 : 4) : canvasRatio < 0.72 ? (items.length >= 10 ? 3 : 2) : items.length >= 9 ? 3 : 2;
  if (items.length <= 2) cols = items.length;
  if (items.length >= 20 && cols < 4) cols = 4;

  const vw = 1000;
  const colW = (vw - gap * (cols - 1)) / cols;
  const colY = new Array(cols).fill(0);
  const raw: PlacedTile[] = [];
  const rng = makeRng(seed + 17);
  const queue = items.slice();

  while (queue.length > 0) {
    const it = queue[0];
    const isWide = it.aspect >= 1.2 && cols >= 2;
    let placedSpan = false;

    if (isWide) {
      let bestC = -1;
      let bestTop = Infinity;
      for (let c = 0; c < cols - 1; c++) {
        const diff = Math.abs(colY[c] - colY[c + 1]);
        const top = Math.max(colY[c], colY[c + 1]);
        if (diff <= colW * 0.85 && top < bestTop) {
          bestTop = top;
          bestC = c;
        }
      }
      if (bestC >= 0) {
        queue.shift();
        const w = colW * 2 + gap;
        const h = w / it.aspect;
        const x = bestC * (colW + gap);
        raw.push({ index: it.index, x, y: bestTop, w, h, angle: 0 });
        colY[bestC] = colY[bestC + 1] = bestTop + h + gap;
        placedSpan = true;
      } else {
        const portraitIdx = queue.findIndex((q) => q.aspect < 1.2);
        if (portraitIdx > 0) {
          const [pItem] = queue.splice(portraitIdx, 1);
          let bestC = 0;
          for (let c = 1; c < cols; c++) {
            if (colY[c] < colY[bestC]) bestC = c;
          }
          const w = colW;
          const h = w / pItem.aspect;
          raw.push({ index: pItem.index, x: bestC * (colW + gap), y: colY[bestC], w, h, angle: 0 });
          colY[bestC] += h + gap;
          continue;
        }
      }
    }

    if (!placedSpan) {
      queue.shift();
      let bestC = 0;
      for (let c = 1; c < cols; c++) {
        if (colY[c] < colY[bestC] - 1 || (Math.abs(colY[c] - colY[bestC]) < 1 && rng() < 0.4)) {
          bestC = c;
        }
      }
      const w = colW;
      const h = w / it.aspect;
      const x = bestC * (colW + gap);
      const y = colY[bestC];
      raw.push({ index: it.index, x, y, w, h, angle: 0 });
      colY[bestC] = y + h + gap;
    }
  }

  const vh = Math.max(1, Math.max(...colY) - gap);
  const scale = Math.min(gridW / vw, gridH / vh);
  const finalW = vw * scale;
  const finalH = vh * scale;
  const ox = gridX + Math.max(0, (gridW - finalW) / 2);
  const oy = gridY + Math.max(0, (gridH - finalH) / 2);

  return raw.map((t) => ({
    index: t.index,
    x: ox + t.x * scale,
    y: oy + t.y * scale,
    w: t.w * scale,
    h: t.h * scale,
    angle: 0,
  }));
}

export function computeMoodboardLayout(
  items: LayoutInput[],
  gridX: number,
  gridY: number,
  gridW: number,
  gridH: number,
  gap: number,
  seed: number
): PlacedTile[] {
  if (!items.length) return [];
  const rng = makeRng(seed * 53 + items.length);
  const n = items.length;
  const fillTarget = Math.max(0.45, Math.min(0.9, 0.58 + n * 0.02 - gap * 0.004));
  const baseArea = (gridW * gridH * fillTarget) / n;

  const cols = Math.max(2, Math.round(Math.sqrt(n * (gridW / Math.max(1, gridH)))));
  const rows = Math.max(1, Math.ceil(n / cols));
  const cellW = gridW / cols;
  const cellH = gridH / rows;

  const tiles = items.map((it, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const isLastRow = row === rows - 1;
    const itemsInRow = isLastRow ? n - row * cols : cols;
    const rowOffset = isLastRow ? ((cols - itemsInRow) * cellW) / 2 : 0;

    // Stagger odd rows horizontally so it never looks like a rigid table
    const stagger = rows > 2 && !isLastRow ? (row % 2 === 0 ? -0.06 : 0.06) * cellW : 0;
    const scaleVar = 0.88 + rng() * 0.24;
    const area = baseArea * scaleVar;
    let w = Math.sqrt(area * it.aspect);
    let h = w / it.aspect;
    const maxW = gridW * (n <= 4 ? 0.56 : 0.44);
    const maxH = gridH * (n <= 4 ? 0.56 : 0.44);
    if (w > maxW) {
      w = maxW;
      h = w / it.aspect;
    }
    if (h > maxH) {
      h = maxH;
      w = h * it.aspect;
    }

    const cx = gridX + rowOffset + stagger + (col + 0.5) * cellW + (rng() - 0.5) * cellW * 0.28;
    const cy = gridY + (row + 0.5) * cellH + (rng() - 0.5) * cellH * 0.28;
    const angle = (rng() - 0.5) * 0.17; // about -5deg..+5deg
    return { index: it.index, cx, cy, w, h, angle };
  });

  // Gentle relaxation pass so centers don't collide heavily while still overlapping tastefully
  for (let step = 0; step < 18; step++) {
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) {
        const a = tiles[i];
        const b = tiles[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const minX = (a.w + b.w) * 0.44 + gap * 0.7;
        const minY = (a.h + b.h) * 0.44 + gap * 0.7;
        if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
          const pushX = (minX - Math.abs(dx)) * 0.18 * (dx >= 0 ? 1 : -1);
          const pushY = (minY - Math.abs(dy)) * 0.18 * (dy >= 0 ? 1 : -1);
          a.cx -= pushX;
          a.cy -= pushY;
          b.cx += pushX;
          b.cy += pushY;
        }
      }
    }
    for (const t of tiles) {
      const marginX = t.w * 0.52 + 6;
      const marginY = t.h * 0.52 + 6;
      t.cx = Math.max(gridX + marginX, Math.min(gridX + gridW - marginX, t.cx));
      t.cy = Math.max(gridY + marginY, Math.min(gridY + gridH - marginY, t.cy));
    }
  }

  return tiles.map((t) => ({
    index: t.index,
    x: t.cx - t.w / 2,
    y: t.cy - t.h / 2,
    w: t.w,
    h: t.h,
    angle: t.angle,
  }));
}
