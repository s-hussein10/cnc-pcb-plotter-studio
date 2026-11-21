/* CNC Plotter Studio — geometry helpers
 * A "path" is an array of [x, y] points. A closed path has last point == first point.
 */
window.CPS = window.CPS || {};

CPS.geom = (function () {

  function bounds(paths) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of paths) for (const q of p) {
      if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0];
      if (q[1] < minY) minY = q[1]; if (q[1] > maxY) maxY = q[1];
    }
    if (minX === Infinity) return null;
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function pathLength(p) {
    let L = 0;
    for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    return L;
  }

  function isClosed(p, eps = 1e-6) {
    if (p.length < 3) return false;
    const a = p[0], b = p[p.length - 1];
    return Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps;
  }

  function polygonArea(p) {
    let a = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n];
      a += q[0] * r[1] - r[0] * q[1];
    }
    return a / 2;
  }

  /** Ramer–Douglas–Peucker simplification (iterative). */
  function simplify(pts, eps) {
    if (pts.length < 3 || eps <= 0) return pts;
    const n = pts.length, keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    const e2 = eps * eps;
    while (stack.length) {
      const [a, b] = stack.pop();
      const ax = pts[a][0], ay = pts[a][1], dx = pts[b][0] - ax, dy = pts[b][1] - ay;
      const L2 = dx * dx + dy * dy;
      let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const px = pts[i][0] - ax, py = pts[i][1] - ay;
        let d;
        if (L2 === 0) d = px * px + py * py;
        else {
          let t = (px * dx + py * dy) / L2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = t * dx - px, qy = t * dy - py;
          d = qx * qx + qy * qy;
        }
        if (d > md) { md = d; mi = i; }
      }
      if (md > e2) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
    return out;
  }

  /** Moving-average smoothing of a closed path (last == first). */
  function smoothClosed(pts, r) {
    const n = pts.length - 1;
    if (r <= 0 || n < 2 * r + 3) return pts;
    const out = new Array(n + 1), k = 2 * r + 1;
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0;
      for (let j = -r; j <= r; j++) { const p = pts[((i + j) % n + n) % n]; sx += p[0]; sy += p[1]; }
      out[i] = [sx / k, sy / k];
    }
    out[n] = out[0].slice();
    return out;
  }

  /** Moving-average smoothing of an open path (end points fixed). */
  function smoothOpen(pts, r) {
    const n = pts.length;
    if (r <= 0 || n < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < n - 1; i++) {
      const rr = Math.min(r, i, n - 1 - i);
      let sx = 0, sy = 0;
      for (let j = -rr; j <= rr; j++) { sx += pts[i + j][0]; sy += pts[i + j][1]; }
      out.push([sx / (2 * rr + 1), sy / (2 * rr + 1)]);
    }
    out.push(pts[n - 1]);
    return out;
  }

  /**
   * Scan-line hatching of closed polygons (even-odd rule).
   * Adjacent rows are linked into zig-zag chains when the connector stays inside the shape,
   * which avoids lifting the pen for every single line.
   */
  function hatch(polys, spacing, angleDeg = 0) {
    if (!(spacing > 0) || !polys.length) return [];
    const a = angleDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const edges = [];
    let minY = Infinity, maxY = -Infinity;
    for (const p0 of polys) {
      const p = p0.map(q => [q[0] * ca + q[1] * sa, -q[0] * sa + q[1] * ca]);
      const n = p.length;
      for (let i = 0; i < n; i++) {
        const A = p[i], B = p[(i + 1) % n];
        if (A[1] === B[1]) continue;
        if (A[1] < B[1]) edges.push([A[0], A[1], B[0], B[1]]); else edges.push([B[0], B[1], A[0], A[1]]);
        if (A[1] < minY) minY = A[1]; if (A[1] > maxY) maxY = A[1];
      }
    }
    if (!edges.length) return [];
    edges.sort((e1, e2) => e1[1] - e2[1]);

    const half = spacing / 2;
    const unrot = (x, y) => [x * ca - y * sa, x * sa + y * ca];
    const chainsAll = [];
    let prev = [];          // chains that ended on the previous row
    let midXs = null;       // crossings on the half-row between previous row and this one
    let active = [], ei = 0, k = 0, row = 0;

    const inside = (xs, x) => { let c = 0; for (const v of xs) { if (v < x) c++; else break; } return (c & 1) === 1; };

    for (let y = minY + half; y < maxY; y += half, k++) {
      while (ei < edges.length && edges[ei][1] <= y) active.push(edges[ei++]);
      active = active.filter(e => e[3] > y);
      const xs = active.map(e => e[0] + (y - e[1]) * (e[2] - e[0]) / (e[3] - e[1])).sort((p, q) => p - q);
      if (k % 2 === 1) { midXs = xs; continue; }

      const segs = [];
      for (let j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1] - xs[j] > 1e-9) segs.push([xs[j], xs[j + 1]]);
      const rev = row % 2 === 1;
      if (rev) segs.reverse();

      const cur = [];
      for (const s of segs) {
        const s0 = rev ? [s[1], y] : [s[0], y];
        const s1 = rev ? [s[0], y] : [s[1], y];
        let best = -1, bd = Infinity;
        for (let c = 0; c < prev.length; c++) {
          if (prev[c].used) continue;
          const e = prev[c].pts[prev[c].pts.length - 1];
          const d = Math.abs(e[0] - s0[0]);
          if (d < bd) { bd = d; best = c; }
        }
        if (best >= 0 && bd <= spacing * 2 && midXs) {
          const e = prev[best].pts[prev[best].pts.length - 1];
          if (inside(midXs, (e[0] + s0[0]) / 2)) {
            prev[best].used = true;
            prev[best].pts.push(s0, s1);
            cur.push({ pts: prev[best].pts, used: false });
            continue;
          }
        }
        const ch = { pts: [s0, s1], used: false };
        chainsAll.push(ch.pts);
        cur.push(ch);
      }
      prev = cur;
      row++;
    }
    return chainsAll.map(ch => ch.map(q => unrot(q[0], q[1])));
  }

  /**
   * Greedy nearest-neighbour ordering of paths to minimise pen-up travel.
   * Open paths may be reversed; closed paths are rotated to start at the nearest vertex.
   */
  function optimize(paths, start = [0, 0]) {
    const n = paths.length;
    if (n < 2) return paths.slice();
    if (n > 12000) {   // too many for O(n²): simple row sort
      return paths.slice().sort((p, q) => (Math.round(p[0][1] * 2) - Math.round(q[0][1] * 2)) || (p[0][0] - q[0][0]));
    }
    const info = paths.map(p => {
      const closed = isClosed(p);
      let b = null;
      if (closed) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const q of p) { if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0]; if (q[1] < minY) minY = q[1]; if (q[1] > maxY) maxY = q[1]; }
        b = [minX, minY, maxX, maxY];
      }
      return { closed, b, sx: p[0][0], sy: p[0][1], ex: p[p.length - 1][0], ey: p[p.length - 1][1] };
    });
    const used = new Uint8Array(n);
    const out = [];
    let cx = start[0], cy = start[1];
    for (let k = 0; k < n; k++) {
      let best = -1, bd = Infinity, rev = false;
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        const f = info[i];
        if (f.closed) {
          const dx = Math.max(f.b[0] - cx, 0, cx - f.b[2]), dy = Math.max(f.b[1] - cy, 0, cy - f.b[3]);
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = i; rev = false; }
        } else {
          let d = (f.sx - cx) ** 2 + (f.sy - cy) ** 2;
          if (d < bd) { bd = d; best = i; rev = false; }
          d = (f.ex - cx) ** 2 + (f.ey - cy) ** 2;
          if (d < bd) { bd = d; best = i; rev = true; }
        }
      }
      used[best] = 1;
      let p = paths[best];
      if (info[best].closed) {
        let bj = 0, bdd = Infinity;
        for (let j = 0; j < p.length - 1; j++) {
          const d = (p[j][0] - cx) ** 2 + (p[j][1] - cy) ** 2;
          if (d < bdd) { bdd = d; bj = j; }
        }
        if (bj > 0) {
          const q = p.slice(0, -1);
          p = q.slice(bj).concat(q.slice(0, bj));
          p.push(p[0]);
        }
      } else if (rev) {
        p = p.slice().reverse();
      }
      out.push(p);
      cx = p[p.length - 1][0]; cy = p[p.length - 1][1];
    }
    return out;
  }

  /** Join consecutive paths whose end touches the next start (no pen lift needed). */
  function joinTouching(paths, tol = 0.02) {
    const out = [];
    for (const p of paths) {
      if (p.length < 2) continue;
      const last = out[out.length - 1];
      if (last) {
        const e = last[last.length - 1];
        if (Math.abs(e[0] - p[0][0]) <= tol && Math.abs(e[1] - p[0][1]) <= tol) {
          for (let i = 1; i < p.length; i++) last.push(p[i]);
          continue;
        }
      }
      out.push(p.slice());
    }
    return out;
  }

  return { bounds, pathLength, isClosed, polygonArea, simplify, smoothClosed, smoothOpen, hatch, optimize, joinTouching };
})();
