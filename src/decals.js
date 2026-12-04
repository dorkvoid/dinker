window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  // Half-res pixel-aligned offscreen canvas rendered crisp at 2x scale
  const SCALE = 0.5;

  class DecalLayer {
    constructor() {
      this.w = Math.ceil(CFG.WORLD_W * SCALE);
      this.h = Math.ceil(CFG.WORLD_H * SCALE);
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.w;
      this.canvas.height = this.h;
      this.ctx = this.canvas.getContext('2d');
      this.ctx.imageSmoothingEnabled = false;

      // Active slow wall/surface drips for atmospheric gore
      this.drips = [];
    }

    clear() {
      this.ctx.clearRect(0, 0, this.w, this.h);
      this.drips.length = 0;
    }

    splatterBlood(wx, wy, amount = 1, palette = CFG.COLORS.BLOOD_RED, dirX = 0, dirY = 0) {
      const ctx = this.ctx;
      const sx = (wx * SCALE) | 0;
      const sy = (wy * SCALE) | 0;
      const count = Math.min(28, Math.max(3, (4 + amount * 7) | 0));

      for (let i = 0; i < count; i++) {
        const spread = (3 + amount * 14) * Math.random();
        const ang = Math.random() * Math.PI * 2;
        const ox = Math.cos(ang) * spread + dirX * Math.random() * amount * 8;
        const oy = Math.sin(ang) * spread + dirY * Math.random() * amount * 8;
        const px = (sx + ox) | 0;
        const py = (sy + oy) | 0;
        const sz = Math.random() < 0.25 ? ((2 + amount * 1.8) | 0) : (Math.random() < 0.6 ? 2 : 1);

        ctx.fillStyle = M.pick(palette);
        ctx.globalAlpha = M.rand(0.55, 0.92);
        ctx.fillRect(px, py, sz, sz);
      }
      ctx.globalAlpha = 1;

      // Occasional slow vertical drip on the background wall
      if (this.drips.length < 90 && Math.random() < 0.35 * amount) {
        this.drips.push({
          x: sx + M.randInt(-3, 3),
          y: sy,
          life: M.rand(1.2, 4.5),
          speed: M.rand(3.5, 11),
          color: M.pick(palette)
        });
      }
    }

    poolFloor(wx, wy, radius = 10, color = '#7d0b12') {
      const ctx = this.ctx;
      const sx = (wx * SCALE) | 0;
      const sy = (wy * SCALE) | 0;
      const rw = Math.max(2, (radius * SCALE) | 0);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(sx - rw, sy - 2, rw * 2, 3);
      ctx.globalAlpha = 1;
    }

    scorch(wx, wy, radius = 36) {
      const ctx = this.ctx;
      const sx = (wx * SCALE) | 0;
      const sy = (wy * SCALE) | 0;
      const r = Math.max(4, (radius * SCALE) | 0);
      const count = Math.min(80, r * 2);

      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.pow(Math.random(), 0.75) * r;
        const px = (sx + Math.cos(a) * d) | 0;
        const py = (sy + Math.sin(a) * d) | 0;
        const sz = d < r * 0.45 ? 3 : 2;
        ctx.fillStyle = d < r * 0.35 ? '#07080a' : '#141518';
        ctx.globalAlpha = M.clamp(1 - d / r, 0.15, 0.78);
        ctx.fillRect(px, py, sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    acidBurn(wx, wy, radius = 16) {
      const ctx = this.ctx;
      const sx = (wx * SCALE) | 0;
      const sy = (wy * SCALE) | 0;
      const r = Math.max(2, (radius * SCALE) | 0);
      for (let i = 0; i < 10; i++) {
        const px = (sx + M.rand(-r, r)) | 0;
        const py = (sy + M.rand(-r, r)) | 0;
        ctx.fillStyle = Math.random() < 0.35 ? '#356b22' : '#152014';
        ctx.globalAlpha = M.rand(0.35, 0.7);
        ctx.fillRect(px, py, 2, 2);
      }
      ctx.globalAlpha = 1;
    }

    bulletHole(wx, wy) {
      const ctx = this.ctx;
      const sx = (wx * SCALE) | 0;
      const sy = (wy * SCALE) | 0;
      ctx.fillStyle = '#050608';
      ctx.fillRect(sx - 1, sy - 1, 2, 2);
      ctx.fillStyle = 'rgba(130, 145, 165, 0.35)';
      ctx.fillRect(sx - 2, sy, 1, 1);
      ctx.fillRect(sx + 1, sy - 1, 1, 1);
    }

    wash(wx, wy, radius = 26) {
      const ctx = this.ctx;
      const sx = (wx * SCALE) | 0;
      const sy = (wy * SCALE) | 0;
      const r = Math.max(4, (radius * SCALE) | 0);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
      ctx.restore();
    }

    update(dt) {
      if (this.drips.length === 0) return;
      const ctx = this.ctx;
      const maxY = (CFG.WORLD_H - CFG.WALL_THICKNESS) * SCALE;
      let w = 0;
      for (let i = 0; i < this.drips.length; i++) {
        const d = this.drips[i];
        d.life -= dt;
        d.y += d.speed * dt;
        if (d.life > 0 && d.y < maxY) {
          ctx.fillStyle = d.color;
          ctx.globalAlpha = 0.6;
          ctx.fillRect(d.x | 0, d.y | 0, 1, 2);
          this.drips[w++] = d;
        }
      }
      ctx.globalAlpha = 1;
      this.drips.length = w;
    }

    draw(ctx) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.canvas, 0, 0, CFG.WORLD_W, CFG.WORLD_H);
      ctx.restore();
    }
  }

  D.DecalLayer = DecalLayer;
})(window.Dinker);
