window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  function snap2(v) {
    return (Math.round(v * 0.5) * 2) | 0;
  }

  function drawPixelLine(ctx, x1, y1, x2, y2, thickness, color) {
    ctx.fillStyle = color;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(2, thickness);
    const count = Math.max(1, Math.min(260, Math.ceil(dist / step)));
    const half = thickness * 0.5;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      ctx.fillRect(snap2(x1 + dx * t - half), snap2(y1 + dy * t - half), thickness, thickness);
    }
  }

  function drawPixelCircle(ctx, cx, cy, r, thickness, color) {
    ctx.fillStyle = color;
    const steps = Math.max(14, Math.min(84, (r * 0.85) | 0));
    const half = thickness * 0.5;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ctx.fillRect(snap2(cx + Math.cos(a) * r - half), snap2(cy + Math.sin(a) * r - half), thickness, thickness);
    }
  }

  class ParticleSystem {
    constructor(decals) {
      this.decals = decals;
      this.max = CFG.MAX_PARTICLES;
      this.pool = new Array(this.max);
      this.count = 0;

      for (let i = 0; i < this.max; i++) {
        this.pool[i] = {
          active: false,
          type: 'blood',
          x: 0, y: 0, vx: 0, vy: 0,
          size: 4,
          color: '#a8131b',
          alpha: 1,
          life: 0,
          maxLife: 1,
          gravity: 1,
          drag: 0.99,
          bounce: 0.2,
          angle: 0,
          angVel: 0,
          glow: false,
          palette: null
        };
      }

      // Transient pixel FX primitives (tracers, beams, lightning bolts, shockwave rings, flashes)
      this.effects = [];
    }

    clear() {
      this.count = 0;
      this.effects.length = 0;
    }

    spawn(opts) {
      let p;
      if (this.count < this.max) {
        p = this.pool[this.count++];
      } else {
        p = this.pool[(Math.random() * this.max) | 0];
      }
      p.active = true;
      p.type = opts.type || 'blood';
      p.x = opts.x;
      p.y = opts.y;
      p.vx = opts.vx || 0;
      p.vy = opts.vy || 0;
      p.size = Math.max(2, snap2(opts.size || 4));
      p.color = opts.color || '#a8131b';
      p.alpha = opts.alpha != null ? opts.alpha : 1;
      p.life = opts.life != null ? opts.life : 1.0;
      p.maxLife = p.life;
      p.gravity = opts.gravity != null ? opts.gravity : 1;
      p.drag = opts.drag != null ? opts.drag : 0.992;
      p.bounce = opts.bounce != null ? opts.bounce : 0.15;
      p.angle = opts.angle || 0;
      p.angVel = opts.angVel || 0;
      p.glow = !!opts.glow;
      p.palette = opts.palette || null;
      return p;
    }

    burstBlood(x, y, count = 14, dirX = 0, dirY = -1, speed = 260, palette = CFG.COLORS.BLOOD_RED) {
      const goreMult = D.SETTINGS ? D.SETTINGS.goreLevel : 1.0;
      const n = Math.max(1, Math.round(count * goreMult));
      for (let i = 0; i < n; i++) {
        const ang = Math.atan2(dirY, dirX) + M.rand(-1.25, 1.25);
        const spd = speed * M.rand(0.25, 1.35);
        this.spawn({
          type: 'blood',
          x: x + M.rand(-4, 4),
          y: y + M.rand(-4, 4),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - M.rand(10, 60),
          size: Math.random() < 0.35 ? 4 : 2,
          color: M.pick(palette),
          palette,
          life: M.rand(0.65, 1.9),
          gravity: 1.05,
          drag: 0.99,
          bounce: 0.08
        });
      }
      if (this.decals && n >= 3) {
        this.decals.splatterBlood(x, y, Math.min(2.6, (n / 12) * Math.max(0.6, goreMult)), palette, dirX, dirY);
      }
    }

    burstGore(x, y, count = 8, palette = CFG.COLORS.BLOOD_RED, isBone = false) {
      const goreMult = D.SETTINGS ? D.SETTINGS.goreLevel : 1.0;
      const n = Math.max(1, Math.round(count * goreMult));
      const meatCols = palette === CFG.COLORS.BLOOD_ANDROID
        ? ['#476175', '#2a3d4d', '#59c9e8', '#1b2630']
        : ['#781219', '#9c1b23', '#5c0e13', '#d9d2c5'];
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = M.rand(140, 560);
        const bone = isBone || Math.random() < 0.25;
        this.spawn({
          type: 'gore',
          x: x + M.rand(-6, 6),
          y: y + M.rand(-6, 6),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - M.rand(40, 180),
          size: bone ? 4 : 6,
          color: bone ? (palette === CFG.COLORS.BLOOD_ANDROID ? '#8ea5b8' : '#dfd8ca') : M.pick(meatCols),
          palette,
          life: M.rand(2.2, 5.0),
          gravity: 1.15,
          drag: 0.992,
          bounce: 0.32,
          angle: M.rand(0, 6.28),
          angVel: M.rand(-16, 16)
        });
      }
    }

    burstSparks(x, y, count = 12, dirX = 0, dirY = -1, color = '#ffd978') {
      for (let i = 0; i < count; i++) {
        const ang = Math.atan2(dirY, dirX) + M.rand(-1.1, 1.1);
        const spd = M.rand(180, 720);
        this.spawn({
          type: 'spark',
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 2,
          color: Math.random() < 0.35 ? '#ffffff' : color,
          life: M.rand(0.14, 0.42),
          gravity: 0.7,
          drag: 0.96,
          bounce: 0.55,
          glow: true
        });
      }
    }

    burstSmoke(x, y, count = 8, dark = true, radius = 12) {
      for (let i = 0; i < count; i++) {
        this.spawn({
          type: 'smoke',
          x: x + M.rand(-radius, radius),
          y: y + M.rand(-radius, radius),
          vx: M.rand(-55, 55),
          vy: M.rand(-110, -25),
          size: M.pick([6, 8, 10, 12]),
          color: dark ? M.pick(['#20252d', '#2b313c', '#181c22']) : M.pick(['#7a8796', '#94a2b3']),
          alpha: M.rand(0.42, 0.72),
          life: M.rand(0.5, 1.4),
          gravity: -0.14,
          drag: 0.95
        });
      }
    }

    burstFire(x, y, count = 6, vx = 0, vy = -80) {
      const cols = ['#fff2a6', '#ffb732', '#ff6e24', '#d9381e'];
      for (let i = 0; i < count; i++) {
        this.spawn({
          type: 'fire',
          x: x + M.rand(-8, 8),
          y: y + M.rand(-8, 8),
          vx: vx + M.rand(-65, 65),
          vy: vy + M.rand(-90, 20),
          size: M.pick([4, 6, 8]),
          color: M.pick(cols),
          life: M.rand(0.18, 0.5),
          gravity: -0.35,
          drag: 0.94,
          glow: true
        });
      }
    }

    burstIce(x, y, count = 18) {
      const cols = ['#d6fbff', '#8beeff', '#4bc7eb', '#ffffff'];
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = M.rand(120, 520);
        this.spawn({
          type: 'ice',
          x: x + M.rand(-8, 8),
          y: y + M.rand(-8, 8),
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - M.rand(30, 140),
          size: M.pick([4, 6]),
          color: M.pick(cols),
          life: M.rand(0.5, 1.8),
          gravity: 1.0,
          drag: 0.985,
          bounce: 0.35,
          angle: M.rand(0, 6.28),
          angVel: M.rand(-14, 14),
          glow: true
        });
      }
    }

    burstWood(x, y, count = 14) {
      const cols = ['#b57e4a', '#8c5d32', '#d19a64', '#694321'];
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = M.rand(110, 440);
        this.spawn({
          type: 'wood',
          x: x + M.rand(-10, 10),
          y: y + M.rand(-10, 10),
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - M.rand(40, 160),
          size: M.pick([4, 6, 8]),
          color: M.pick(cols),
          life: M.rand(1.0, 2.8),
          gravity: 1.05,
          drag: 0.985,
          bounce: 0.28,
          angle: M.rand(0, 6.28),
          angVel: M.rand(-18, 18)
        });
      }
    }

    spawnCasing(x, y, dir = 1) {
      this.spawn({
        type: 'casing',
        x, y,
        vx: -dir * M.rand(85, 180) + M.rand(-30, 30),
        vy: -M.rand(120, 220),
        size: 4,
        color: '#e5be5c',
        life: M.rand(2.0, 3.8),
        gravity: 1.15,
        drag: 0.995,
        bounce: 0.48,
        angle: M.rand(0, 6.28),
        angVel: M.rand(-24, 24)
      });
    }

    addTracer(x1, y1, x2, y2, color = '#ffe599', width = 2, life = 0.08) {
      this.effects.push({ kind: 'line', x1, y1, x2, y2, color, width: Math.max(2, snap2(width)), life, maxLife: life });
    }

    addShockwave(x, y, maxRadius = 220, color = '#ffffff', life = 0.26, width = 4) {
      this.effects.push({ kind: 'ring', x, y, r: 8, maxRadius, color, width: Math.max(2, snap2(width)), life, maxLife: life });
    }

    addFlash(x, y, radius = 48, color = '#ffe294', life = 0.06) {
      this.effects.push({ kind: 'flash', x, y, radius, color, life, maxLife: life });
    }

    addLightning(x1, y1, x2, y2, color = '#8beeff', life = 0.16) {
      const segs = 10;
      const pts = [{ x: x1, y: y1 }];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const jit = M.rand(-26, 26) * Math.sin(t * Math.PI);
        pts.push({ x: snap2(x1 + dx * t + px * jit), y: snap2(y1 + dy * t + py * jit) });
      }
      pts.push({ x: snap2(x2), y: snap2(y2) });
      this.effects.push({ kind: 'bolt', pts, color, life, maxLife: life });
    }

    update(dt, gravityY, bounds, audio, fluids = null) {
      const { left, right, top, bottom } = bounds;
      let w = 0;

      for (let i = 0; i < this.count; i++) {
        const p = this.pool[i];
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }

        const prevX = p.x;
        const prevY = p.y;
        p.vy += gravityY * p.gravity * dt;
        const d = Math.pow(p.drag, dt * 60);
        p.vx *= d;
        p.vy *= d;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.angVel * dt;

        let hitWall = false;
        let hitFloorSurface = false;

        // Collide particles with static architectural location blocks (stairs, catwalks, pit decks, tanks!)
        if (fluids && p.type !== 'smoke' && p.type !== 'fire' && fluids.isSolidWorld(p.x, p.y)) {
          hitWall = true;
          if (!fluids.isSolidWorld(p.x, prevY)) {
            p.y = prevY;
            if (p.type === 'casing' && Math.abs(p.vy) > 95 && audio) audio.playCasing();
            if (p.vy > 0) hitFloorSurface = true;
            p.vy = -p.vy * p.bounce;
            p.vx *= 0.72;
          } else {
            p.x = prevX;
            p.vx = -p.vx * p.bounce;
          }
          p.angVel *= 0.65;
        }

        if (p.y > bottom - p.size * 0.5) {
          p.y = bottom - p.size * 0.5;
          if (p.type === 'casing' && Math.abs(p.vy) > 95 && audio) {
            audio.playCasing();
          }
          p.vy = -p.vy * p.bounce;
          p.vx *= 0.72;
          p.angVel *= 0.65;
          hitWall = true;
          hitFloorSurface = true;
        } else if (p.y < top + p.size * 0.5) {
          p.y = top + p.size * 0.5;
          p.vy = -p.vy * p.bounce;
          hitWall = true;
        }

        if (p.x < left + p.size * 0.5) {
          p.x = left + p.size * 0.5;
          p.vx = -p.vx * p.bounce;
          hitWall = true;
        } else if (p.x > right - p.size * 0.5) {
          p.x = right - p.size * 0.5;
          p.vx = -p.vx * p.bounce;
          hitWall = true;
        }

        if (hitWall && p.type === 'blood') {
          if (this.decals) {
            if (hitFloorSurface) {
              this.decals.poolFloor(p.x, p.y + 1, p.size * 2.2, p.color);
            } else {
              this.decals.splatterBlood(p.x, p.y, 0.45, p.palette || CFG.COLORS.BLOOD_RED);
            }
          }
          p.active = false;
          continue;
        }

        if (hitWall && p.type === 'gore' && Math.hypot(p.vx, p.vy) > 60 && this.decals) {
          this.decals.splatterBlood(p.x, p.y, 0.5, p.palette || CFG.COLORS.BLOOD_RED);
        }

        if (w !== i) {
          const tmp = this.pool[w];
          this.pool[w] = p;
          this.pool[i] = tmp;
        }
        w++;
      }
      this.count = w;

      let ew = 0;
      for (let i = 0; i < this.effects.length; i++) {
        const fx = this.effects[i];
        fx.life -= dt;
        if (fx.life <= 0) continue;
        if (fx.kind === 'ring') {
          const t = 1 - fx.life / fx.maxLife;
          fx.r = 8 + (fx.maxRadius - 8) * (1 - (1 - t) * (1 - t));
        }
        this.effects[ew++] = fx;
      }
      this.effects.length = ew;
    }

    draw(ctx) {
      // Crisp pixel-snapped particles (zero smooth anti-aliased strokes)
      for (let i = 0; i < this.count; i++) {
        const p = this.pool[i];
        const t = M.clamp(p.life / p.maxLife, 0, 1);
        const alpha = p.alpha * (t < 0.25 ? t * 4 : 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;

        const px = snap2(p.x);
        const py = snap2(p.y);

        if (p.type === 'spark') {
          ctx.fillRect(px, py, 2, 2);
          ctx.fillRect(snap2(p.x - p.vx * 0.012), snap2(p.y - p.vy * 0.012), 2, 2);
        } else if (p.type === 'blood') {
          const s = p.size;
          ctx.fillRect(px, py, s, s);
          if (p.vx * p.vx + p.vy * p.vy > 70000) {
            ctx.fillRect(snap2(p.x - p.vx * 0.014), snap2(p.y - p.vy * 0.014), 2, 2);
          }
        } else if (p.type === 'casing') {
          ctx.fillRect(px - 2, py - 1, 4, 2);
        } else if (p.type === 'wood') {
          ctx.fillRect(px - 4, py - 2, 8, 4);
        } else if (p.type === 'gore' || p.type === 'ice') {
          const s = p.size;
          ctx.fillStyle = '#0d0f14';
          ctx.fillRect(px - 1, py - 1, s + 2, s + 2);
          ctx.fillStyle = p.color;
          ctx.fillRect(px, py, s, s);
        } else {
          const s = p.type === 'smoke' ? snap2(p.size * (1 + (1 - t) * 0.6)) : p.size;
          ctx.fillRect(px - (s >> 1), py - (s >> 1), Math.max(2, s), Math.max(2, s));
        }
      }
      ctx.globalAlpha = 1;

      // Pure stepped pixel-art transient FX (tracers, pixel shockrings, pixel flashes, pixel lightning)
      if (this.effects.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < this.effects.length; i++) {
          const fx = this.effects[i];
          const t = M.clamp(fx.life / fx.maxLife, 0, 1);
          ctx.globalAlpha = t;

          if (fx.kind === 'line') {
            drawPixelLine(ctx, fx.x1, fx.y1, fx.x2, fx.y2, fx.width, fx.color);
          } else if (fx.kind === 'ring') {
            drawPixelCircle(ctx, fx.x, fx.y, fx.r, Math.max(2, snap2(fx.width * t)), fx.color);
          } else if (fx.kind === 'flash') {
            // Crisp blocky pixel starburst flash (no smooth radial gradient!)
            const r = Math.max(4, snap2(fx.radius * t));
            const cx = snap2(fx.x);
            const cy = snap2(fx.y);
            ctx.fillStyle = fx.color;
            ctx.fillRect(cx - r, cy - (r >> 1), r * 2, r);
            ctx.fillRect(cx - (r >> 1), cy - r, r, r * 2);
            ctx.fillStyle = '#ffffff';
            const cr = Math.max(2, r >> 1);
            ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
          } else if (fx.kind === 'bolt') {
            for (let k = 1; k < fx.pts.length; k++) {
              drawPixelLine(ctx, fx.pts[k - 1].x, fx.pts[k - 1].y, fx.pts[k].x, fx.pts[k].y, 4, fx.color);
              drawPixelLine(ctx, fx.pts[k - 1].x, fx.pts[k - 1].y, fx.pts[k].x, fx.pts[k].y, 2, '#ffffff');
            }
          }
        }
        ctx.restore();
      }
    }
  }

  D.ParticleSystem = ParticleSystem;
})(window.Dinker);
