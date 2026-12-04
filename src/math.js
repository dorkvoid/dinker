window.Dinker = window.Dinker || {};

(function (D) {
  const M = {
    clamp(v, min, max) {
      return v < min ? min : (v > max ? max : v);
    },
    lerp(a, b, t) {
      return a + (b - a) * t;
    },
    rand(min, max) {
      return min + Math.random() * (max - min);
    },
    randInt(min, max) {
      return Math.floor(min + Math.random() * (max - min + 1));
    },
    pick(arr) {
      return arr[(Math.random() * arr.length) | 0];
    },
    distSq(x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      return dx * dx + dy * dy;
    },
    dist(x1, y1, x2, y2) {
      return Math.hypot(x2 - x1, y2 - y1);
    },
    wrapAngle(a) {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    },
    angleDiff(target, current) {
      return M.wrapAngle(target - current);
    },
    cross2(ax, ay, bx, by) {
      return ax * by - ay * bx;
    },
    dot2(ax, ay, bx, by) {
      return ax * bx + ay * by;
    },
    // Transform local offset (lx, ly) to world space given body (x, y, cos, sin)
    localToWorldX(bx, lx, ly, cos, sin) {
      return bx + lx * cos - ly * sin;
    },
    localToWorldY(by, lx, ly, cos, sin) {
      return by + lx * sin + ly * cos;
    },
    // Transform world point (wx, wy) to local space
    worldToLocalX(wx, wy, bx, by, cos, sin) {
      const dx = wx - bx;
      const dy = wy - by;
      return dx * cos + dy * sin;
    },
    worldToLocalY(wx, wy, bx, by, cos, sin) {
      const dx = wx - bx;
      const dy = wy - by;
      return -dx * sin + dy * cos;
    },
    // Segment to AABB/point distance helper for raycasts & melee
    pointToSegDistSq(px, py, x1, y1, x2, y2) {
      const vx = x2 - x1;
      const vy = y2 - y1;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 1e-6) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
      const t = M.clamp(((px - x1) * vx + (py - y1) * vy) / lenSq, 0, 1);
      const cx = x1 + t * vx;
      const cy = y1 + t * vy;
      return (px - cx) * (px - cx) + (py - cy) * (py - cy);
    },
    // Ray vs Circle intersection -> returns distance t or -1
    rayCircle(ox, oy, dx, dy, cx, cy, r) {
      const fx = ox - cx;
      const fy = oy - cy;
      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - r * r;
      let disc = b * b - 4 * c;
      if (disc < 0) return -1;
      disc = Math.sqrt(disc);
      const t1 = (-b - disc) * 0.5;
      if (t1 >= 0) return t1;
      const t2 = (-b + disc) * 0.5;
      return t2 >= 0 ? t2 : -1;
    },
    // Ray vs OBB intersection -> returns { t, nx, ny } or null
    rayBox(ox, oy, dx, dy, bx, by, hw, hh, angle) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Local origin and direction
      const relX = ox - bx;
      const relY = oy - by;
      const lox = relX * cos + relY * sin;
      const loy = -relX * sin + relY * cos;
      const ldx = dx * cos + dy * sin;
      const ldy = -dx * sin + dy * cos;

      let tmin = -Infinity;
      let tmax = Infinity;
      let hitNx = 0;
      let hitNy = 0;

      if (Math.abs(ldx) < 1e-7) {
        if (lox < -hw || lox > hw) return null;
      } else {
        const inv = 1 / ldx;
        let t1 = (-hw - lox) * inv;
        let t2 = (hw - lox) * inv;
        let nx = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nx = 1; }
        if (t1 > tmin) { tmin = t1; hitNx = nx; hitNy = 0; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return null;
      }

      if (Math.abs(ldy) < 1e-7) {
        if (loy < -hh || loy > hh) return null;
      } else {
        const inv = 1 / ldy;
        let t1 = (-hh - loy) * inv;
        let t2 = (hh - loy) * inv;
        let ny = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; ny = 1; }
        if (t1 > tmin) { tmin = t1; hitNx = 0; hitNy = ny; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return null;
      }

      if (tmax < 0) return null;
      const t = tmin >= 0 ? tmin : 0;
      // Rotate normal back to world space
      const wnx = hitNx * cos - hitNy * sin;
      const wny = hitNx * sin + hitNy * cos;
      return { t, nx: wnx, ny: wny };
    }
  };

  D.Math = M;
})(window.Dinker);
