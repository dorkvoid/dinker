window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  const CELL = 22;

  class FluidSystem {
    constructor(game) {
      this.game = game;
      this.max = CFG.MAX_FLUIDS;
      this.pool = new Array(this.max);
      this.count = 0;

      for (let i = 0; i < this.max; i++) {
        this.pool[i] = {
          type: 'water', // acid | napalm | water | cryo | heal | mutagen
          x: 0, y: 0, vx: 0, vy: 0,
          r: 4.5,
          life: 0,
          color: '#3fa7e8',
          burning: false,
          burnLife: 0
        };
      }
      this.grid = new Map();
    }

    clear() {
      this.count = 0;
      this.grid.clear();
    }

    spawn(type, x, y, vx, vy) {
      let f;
      if (this.count < this.max) {
        f = this.pool[this.count++];
      } else {
        f = this.pool[(Math.random() * this.max) | 0];
      }

      const pal = type === 'acid' ? CFG.COLORS.ACID
        : type === 'napalm' ? CFG.COLORS.NAPALM
        : type === 'cryo' ? CFG.COLORS.CRYO
        : type === 'heal' ? CFG.COLORS.HEAL
        : type === 'mutagen' ? CFG.COLORS.MUTAGEN
        : CFG.COLORS.WATER;

      f.type = type;
      f.x = x;
      f.y = y;
      f.vx = vx;
      f.vy = vy;
      f.r = type === 'napalm' ? M.rand(4.2, 5.8) : M.rand(3.6, 5.0);
      f.life = type === 'cryo' ? M.rand(4, 8) : (type === 'heal' || type === 'mutagen' ? M.rand(5, 9) : M.rand(12, 24));
      f.color = M.pick(pal);
      f.burning = false;
      f.burnLife = 0;
      return f;
    }

    igniteNear(x, y, radius = 90) {
      const rSq = radius * radius;
      for (let i = 0; i < this.count; i++) {
        const f = this.pool[i];
        if (f.type === 'napalm' && !f.burning && M.distSq(x, y, f.x, f.y) < rSq) {
          f.burning = true;
          f.burnLife = M.rand(4.5, 9.5);
        }
      }
    }

    conductElectricity(x, y, radius = 140) {
      const rSq = radius * radius;
      let hitWater = false;
      for (let i = 0; i < this.count; i++) {
        const f = this.pool[i];
        if (f.type === 'water' && M.distSq(x, y, f.x, f.y) < rSq) {
          hitWater = true;
          if (Math.random() < 0.25) {
            this.game.particles.burstSparks(f.x, f.y, 2, 0, -1, '#7be3ff');
          }
          // Shock any NPC standing in nearby water!
          for (const npc of this.game.ragdolls) {
            if (npc.dead) continue;
            const c = npc.getCenter();
            if (M.distSq(f.x, f.y, c.x, c.y) < 120 * 120) {
              npc.electrocute(0.65);
            }
          }
        }
      }
      return hitWater;
    }

    update(dt) {
      if (this.count === 0) return;

      const bounds = this.game.physics.bounds;
      const gy = this.game.physics.gravityY;
      const gx = this.game.physics.gravityX;
      const bodies = this.game.physics.bodies;
      const decals = this.game.decals;
      const particles = this.game.particles;

      // 1. Spatial hash for Granule-like fluid spreading & chemical reactions
      this.grid.clear();
      for (let i = 0; i < this.count; i++) {
        const f = this.pool[i];
        const cx = (f.x / CELL) | 0;
        const cy = (f.y / CELL) | 0;
        const key = (cx + 1000) * 4096 + (cy + 1000);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = [];
          this.grid.set(key, bucket);
        }
        bucket.push(i);
      }

      // 2. Pairwise fluid pressure + chemistry
      for (let i = 0; i < this.count; i++) {
        const a = this.pool[i];
        const cx = (a.x / CELL) | 0;
        const cy = (a.y / CELL) | 0;

        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const key = (cx + ox + 1000) * 4096 + (cy + oy + 1000);
            const bucket = this.grid.get(key);
            if (!bucket) continue;

            for (let k = 0; k < bucket.length; k++) {
              const j = bucket[k];
              if (j <= i) continue;
              const b = this.pool[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const minD = (a.r + b.r) * 1.45;
              const dSq = dx * dx + dy * dy;
              if (dSq >= minD * minD || dSq < 0.001) continue;

              const d = Math.sqrt(dSq);
              const nx = dx / d;
              const ny = dy / d;
              const push = (minD - d) * 32;
              a.vx -= nx * push * dt * 8;
              a.vy -= ny * push * dt * 8;
              b.vx += nx * push * dt * 8;
              b.vy += ny * push * dt * 8;

              // Fluid-to-fluid chemistry!
              if (a.burning && b.type === 'napalm' && !b.burning) {
                b.burning = true;
                b.burnLife = M.rand(4.5, 9.0);
              } else if (b.burning && a.type === 'napalm' && !a.burning) {
                a.burning = true;
                a.burnLife = M.rand(4.5, 9.0);
              }
              if ((a.type === 'water' || a.type === 'cryo') && b.burning) {
                b.burning = false;
                particles.burstSmoke(b.x, b.y, 1, false, 4);
              } else if ((b.type === 'water' || b.type === 'cryo') && a.burning) {
                a.burning = false;
                particles.burstSmoke(a.x, a.y, 1, false, 4);
              }
            }
          }
        }
      }

      // 3. Integrate, collide with chamber & bodies, apply effects
      let w = 0;
      for (let i = 0; i < this.count; i++) {
        const f = this.pool[i];
        f.life -= dt;
        if (f.burning) {
          f.burnLife -= dt;
          if (Math.random() < dt * 10) {
            particles.burstFire(f.x, f.y - 3, 1, f.vx * 0.2, -75);
          }
          if (f.burnLife <= 0) {
            f.life = 0;
          }
        }
        if (f.life <= 0) continue;

        const visc = f.type === 'napalm' ? 0.94 : 0.985;
        f.vx = f.vx * visc + gx * dt;
        f.vy = f.vy * visc + gy * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;

        // Chamber wall clamping & pooling
        if (f.y > bounds.bottom - f.r) {
          f.y = bounds.bottom - f.r;
          f.vy = -f.vy * 0.12;
          f.vx *= f.type === 'napalm' ? 0.65 : 0.88;
          if (f.type === 'acid' && Math.random() < dt * 1.4 && decals) {
            decals.acidBurn(f.x, bounds.bottom - 2, 8);
          } else if (f.type === 'water' && Math.random() < dt * 2.5 && decals) {
            decals.wash(f.x, bounds.bottom - 2, 16);
          }
        } else if (f.y < bounds.top + f.r) {
          f.y = bounds.top + f.r;
          f.vy = -f.vy * 0.2;
        }
        if (f.x < bounds.left + f.r) {
          f.x = bounds.left + f.r;
          f.vx = -f.vx * 0.2;
        } else if (f.x > bounds.right - f.r) {
          f.x = bounds.right - f.r;
          f.vx = -f.vx * 0.2;
        }

        // Body interactions (sampled cleanly for 120fps)
        for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
          const b = bodies[bIdx];
          if (b.dead || b.isSensor) continue;
          if (f.x < b.minX - f.r || f.x > b.maxX + f.r || f.y < b.minY - f.r || f.y > b.maxY + f.r) continue;
          if (!b.containsPoint(f.x, f.y, f.r)) continue;

          // Deflect droplet gently
          const dx = f.x - b.x;
          const dy = f.y - b.y;
          const d = Math.hypot(dx, dy) || 1;
          f.vx = (dx / d) * 45 + b.vx * 0.5;
          f.vy = (dy / d) * 45 + b.vy * 0.5;

          // Ragdoll limb interaction!
          if (b.owner && b.owner.isRagdoll && b.limb) {
            const npc = b.owner;
            const limb = b.limb;
            if (f.type === 'acid') {
              limb.acid = Math.min(1.5, limb.acid + 0.45);
              npc.pain = Math.min(100, npc.pain + 6);
              if (npc.alive && Math.random() < 0.08) npc.vocalize('scream');
              f.life -= 1.8;
            } else if (f.type === 'napalm') {
              if (f.burning || limb.onFire) {
                npc.ignite(limb, 7.0);
                f.burning = true;
                f.burnLife = Math.max(f.burnLife, 4);
              }
              // Stick gently to limb
              f.vx = b.vx * 0.92;
              f.vy = b.vy * 0.92;
            } else if (f.type === 'water') {
              limb.onFire = false;
              limb.fireTimer = 0;
              limb.acid = Math.max(0, limb.acid - 0.5);
              limb.bloodCoat = Math.max(0, limb.bloodCoat - 0.12);
              if (npc.cfg.isAndroid && Math.random() < 0.14) {
                npc.electrocute(0.5);
              }
            } else if (f.type === 'cryo') {
              limb.freeze = Math.min(1, limb.freeze + 0.28);
              limb.onFire = false;
              limb.fireTimer = 0;
              f.life -= 2.2;
            } else if (f.type === 'heal') {
              if (!npc.headPopped) {
                npc.heal();
                f.life = 0;
              }
            } else if (f.type === 'mutagen') {
              npc.rage = true;
              npc.ai.emotion = 'angry';
              npc.cfg = { ...npc.cfg, aggression: 1.0, bravery: 1.0 };
              if (npc.alive && Math.random() < 0.15) npc.vocalize('scream');
              f.life = 0;
            }
          } else if (b.owner && b.owner.isProp) {
            // Prop chemistry (acid melts crates, burning napalm ignites crates & explosive barrels!)
            const prop = b.owner;
            if (f.type === 'acid' && prop.kind === 'crate') {
              prop.damage(18 * dt * 25, f.x, f.y);
              f.life -= 1.5;
            } else if (f.burning && (prop.kind === 'crate' || prop.kind === 'barrel')) {
              prop.ignite();
            } else if (f.type === 'water' && prop.onFire) {
              prop.onFire = false;
            }
          }
          break;
        }

        if (w !== i) {
          const tmp = this.pool[w];
          this.pool[w] = f;
          this.pool[i] = tmp;
        }
        w++;
      }
      this.count = w;
    }

    draw(ctx) {
      if (this.count === 0) return;
      for (let i = 0; i < this.count; i++) {
        const f = this.pool[i];
        const sz = f.r * 2;
        ctx.fillStyle = f.burning ? '#ff9929' : f.color;
        ctx.globalAlpha = f.type === 'water' ? 0.72 : 0.88;
        ctx.fillRect((f.x - f.r) | 0, (f.y - f.r) | 0, Math.ceil(sz), Math.ceil(sz));
        // Crisp 1px top highlight for wet/glossy pixel feel
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect((f.x - f.r + 1) | 0, (f.y - f.r + 1) | 0, Math.max(2, (sz * 0.4) | 0), 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  D.FluidSystem = FluidSystem;
})(window.Dinker);
