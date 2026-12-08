/**
 * homography.js
 * Four point projective transform, solved by Gaussian elimination on an
 * eight by eight system. About sixty lines, no library.
 *
 * We fit canonical MILLIMETRES to image PIXELS, so every coordinate in
 * sheet/geometry.js can be projected into the photograph directly.
 */

/**
 * @param {Array<{x:number,y:number}>} src four points in canonical mm
 * @param {Array<{x:number,y:number}>} dst four matching points in image px
 * @returns {Float64Array} nine element row major matrix
 */
export function solveHomography(src, dst) {
  if (src.length !== 4 || dst.length !== 4) throw new Error('Need exactly four correspondences');
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); b.push(v);
  }
  const h = gaussian(A, b);
  return Float64Array.from([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]);
}

/** Solve A x = b for a small dense square system, partial pivoting. */
function gaussian(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) throw new Error('Degenerate marker geometry, cannot solve');
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map(row => row[n]);
}

/**
 * Project a canonical millimetre point into image pixels.
 * @param {Float64Array} H
 * @param {number} x mm
 * @param {number} y mm
 */
export function project(H, x, y) {
  const d = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d };
}

/** Root mean square reprojection error in pixels, a cheap sanity check. */
export function reprojectionError(H, src, dst) {
  let s = 0;
  for (let i = 0; i < src.length; i++) {
    const p = project(H, src[i].x, src[i].y);
    s += (p.x - dst[i].x) ** 2 + (p.y - dst[i].y) ** 2;
  }
  return Math.sqrt(s / src.length);
}
