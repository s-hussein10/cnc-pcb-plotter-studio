/* CNC Plotter Studio — Raster image tracer (Contours, Centerline, Hatching) */
window.CPS = window.CPS || {};

CPS.tracer = (function () {

  /** Convert an HTMLImageElement / ImageBitmap into a working grayscale buffer (max 700px). */
  function rasterize(img, maxDim = 650) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(2, Math.round(img.width * scale));
    const h = Math.max(2, Math.round(img.height * scale));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      const a = data[p + 3] / 255;
      const luma = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      gray[i] = Math.round(luma * a + 255 * (1 - a));
    }
    return { w, h, gray };
  }

  /** Threshold grayscale into binary mask (1 = ink, 0 = background) with 1px white border. */
  function binarize(gray, w, h, threshold, invert) {
    const bw = w + 2, bh = h + 2;
    const bin = new Uint8Array(bw * bh);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const g = gray[y * w + x];
        const dark = invert ? (g > threshold) : (g < threshold);
        if (dark) bin[(y + 1) * bw + (x + 1)] = 1;
      }
    }
    return { bin, w: bw, h: bh };
  }

  /** Marching Squares contour extraction -> closed polylines. */
  function extractContours(bin, w, h) {
    // Each cell (x,y) spans [x..x+1, y..y+1], corners: tl, tr, br, bl
    // Collect directed edge segments then stitch them into closed loops
    const nextMap = new Map();
    const key = (x, y) => `${x * 2},${y * 2}`;
    const addSeg = (x1, y1, x2, y2) => {
      const k = key(x1, y1);
      let arr = nextMap.get(k);
      if (!arr) { arr = []; nextMap.set(k, arr); }
      arr.push([x2, y2]);
    };

    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const tl = bin[y * w + x];
        const tr = bin[y * w + x + 1];
        const br = bin[(y + 1) * w + x + 1];
        const bl = bin[(y + 1) * w + x];
        const idx = (tl << 3) | (tr << 2) | (br << 1) | bl;
        if (idx === 0 || idx === 15) continue;

        const T = [x + 0.5, y];
        const R = [x + 1, y + 0.5];
        const B = [x + 0.5, y + 1];
        const L = [x, y + 0.5];

        switch (idx) {
          case 1: addSeg(L[0], L[1], B[0], B[1]); break;
          case 2: addSeg(B[0], B[1], R[0], R[1]); break;
          case 3: addSeg(L[0], L[1], R[0], R[1]); break;
          case 4: addSeg(R[0], R[1], T[0], T[1]); break;
          case 5: addSeg(L[0], L[1], T[0], T[1]); addSeg(R[0], R[1], B[0], B[1]); break;
          case 6: addSeg(B[0], B[1], T[0], T[1]); break;
          case 7: addSeg(L[0], L[1], T[0], T[1]); break;
          case 8: addSeg(T[0], T[1], L[0], L[1]); break;
          case 9: addSeg(T[0], T[1], B[0], B[1]); break;
          case 10: addSeg(T[0], T[1], R[0], R[1]); addSeg(B[0], B[1], L[0], L[1]); break;
          case 11: addSeg(T[0], T[1], R[0], R[1]); break;
          case 12: addSeg(R[0], R[1], L[0], L[1]); break;
          case 13: addSeg(R[0], R[1], B[0], B[1]); break;
          case 14: addSeg(B[0], B[1], L[0], L[1]); break;
        }
      }
    }

    const loops = [];
    for (const [startKey, list] of nextMap.entries()) {
      while (list.length) {
        const [sx2, sy2] = startKey.split(',').map(Number);
        const startPt = [sx2 / 2, sy2 / 2];
        const pts = [startPt];
        let cur = list.pop();
        let guard = 0;
        while (cur && guard++ < 200000) {
          pts.push(cur);
          if (cur[0] === startPt[0] && cur[1] === startPt[1]) break;
          const k = key(cur[0], cur[1]);
          const nxt = nextMap.get(k);
          if (!nxt || !nxt.length) break;
          cur = nxt.pop();
        }
        if (pts.length >= 4) loops.push(pts);
      }
    }
    return loops;
  }

  /** Zhang-Suen morphological thinning for centerline / sketch tracing. */
  function thin(src, w, h) {
    const img = new Uint8Array(src);
    const del = new Uint8Array(w * h);
    let changed = true, iter = 0;
    while (changed && iter++ < 80) {
      changed = false;
      for (let step = 0; step < 2; step++) {
        del.fill(0);
        for (let y = 1; y < h - 1; y++) {
          const row = y * w;
          for (let x = 1; x < w - 1; x++) {
            const i = row + x;
            if (!img[i]) continue;
            const p2 = img[i - w], p3 = img[i - w + 1], p4 = img[i + 1], p5 = img[i + w + 1];
            const p6 = img[i + w], p7 = img[i + w - 1], p8 = img[i - 1], p9 = img[i - w - 1];
            const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
            if (B < 2 || B > 6) continue;
            let A = 0;
            if (!p2 && p3) A++; if (!p3 && p4) A++; if (!p4 && p5) A++; if (!p5 && p6) A++;
            if (!p6 && p7) A++; if (!p7 && p8) A++; if (!p8 && p9) A++; if (!p9 && p2) A++;
            if (A !== 1) continue;
            if (step === 0) {
              if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
            } else {
              if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
            }
            del[i] = 1;
            changed = true;
          }
        }
        for (let i = 0; i < img.length; i++) if (del[i]) img[i] = 0;
      }
    }
    return img;
  }

  /** Trace 1px skeleton into polylines. */
  function traceSkeleton(skel, w, h) {
    const vis = new Uint8Array(w * h);
    const dirs = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];
    const paths = [];

    const neighbors = (x, y) => {
      const out = [];
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && skel[ny * w + nx]) out.push([nx, ny]);
      }
      return out;
    };

    const walk = (sx, sy) => {
      const pts = [[sx, sy]];
      vis[sy * w + sx] = 1;
      let cx = sx, cy = sy;
      while (true) {
        let next = null;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            const idx = ny * w + nx;
            if (skel[idx] && !vis[idx]) { next = [nx, ny]; break; }
          }
        }
        if (!next) break;
        vis[next[1] * w + next[0]] = 1;
        pts.push(next);
        cx = next[0]; cy = next[1];
      }
      return pts;
    };

    // Start from endpoints (degree == 1) first for cleaner strokes
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (skel[idx] && !vis[idx] && neighbors(x, y).length === 1) {
          const p = walk(x, y);
          if (p.length >= 2) paths.push(p);
        }
      }
    }
    // Then remaining closed loops
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (skel[idx] && !vis[idx]) {
          const p = walk(x, y);
          if (p.length >= 3) {
            if (Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) <= 1.5) p.push(p[0].slice());
            paths.push(p);
          }
        }
      }
    }
    return paths;
  }

  /**
   * Main trace entry point.
   * Returns paths in pixel coordinates (origin 0,0).
   */
  function trace(raster, opts) {
    const {
      mode = 'contour',
      threshold = 128,
      smoothing = 1.0,
      invert = false,
      hatch = false,
      hatchSpacingPx = 3
    } = opts;

    const { bin, w, h } = binarize(raster.gray, raster.w, raster.h, threshold, invert);
    let paths = [];
    let contours = null;

    if (mode === 'contour' || mode === 'hatch' || hatch) {
      contours = extractContours(bin, w, h);
    }

    if (mode === 'contour') {
      const r = Math.round(smoothing);
      const eps = Math.max(0.25, smoothing * 0.65);
      for (let c of contours) {
        if (r > 0) c = CPS.geom.smoothClosed(c, r);
        c = CPS.geom.simplify(c, eps);
        if (c.length >= 3 && CPS.geom.pathLength(c) > 2) paths.push(c);
      }
    } else if (mode === 'centerline') {
      const skel = thin(bin, w, h);
      const raw = traceSkeleton(skel, w, h);
      const r = Math.round(smoothing);
      const eps = Math.max(0.25, smoothing * 0.6);
      for (let p of raw) {
        const closed = CPS.geom.isClosed(p);
        if (r > 0) p = closed ? CPS.geom.smoothClosed(p, r) : CPS.geom.smoothOpen(p, r);
        p = CPS.geom.simplify(p, eps);
        if (p.length >= 2 && CPS.geom.pathLength(p) > 2) paths.push(p);
      }
    }

    if ((mode === 'hatch' || hatch) && contours && contours.length) {
      const hatched = CPS.geom.hatch(contours, Math.max(1.2, hatchSpacingPx), 45);
      paths = paths.concat(hatched);
    }

    // Shift by -1,-1 to remove border padding
    return paths.map(p => p.map(q => [q[0] - 1, q[1] - 1]));
  }

  return { rasterize, trace };
})();
