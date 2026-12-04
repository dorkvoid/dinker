window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  // True Cellular Automata Room-Filling Liquid Engine (Noita / Granule style)
  // 4px cell size -> 600x270 grid (162,000 cells), rendered via direct Uint32Array ImageData
  const CELL = 4;
  const GW = (CFG.WORLD_W / CELL) | 0; // 600
  const GH = (CFG.WORLD_H / CELL) | 0; // 270
  const TOTAL = GW * GH;

  const MIN_X = (CFG.WALL_THICKNESS / CELL) | 0;           // 16
  const MAX_X = ((CFG.WORLD_W - CFG.WALL_THICKNESS) / CELL) - 1; // 583
  const MIN_Y = (CFG.WALL_THICKNESS / CELL) | 0;           // 16
  const MAX_Y = ((CFG.WORLD_H - CFG.WALL_THICKNESS) / CELL) - 1; // 253

  // Material IDs
  const MAT = {
    EMPTY: 0,
    WATER: 1,
    ACID: 2,
    NAPALM: 3,
    CRYO: 4,
    HEAL: 5,
    MUTAGEN: 6,
    BLOOD: 7,
    ICE: 8
  };

  const TYPE_TO_MAT = {
    water: MAT.WATER,
    acid: MAT.ACID,
    napalm: MAT.NAPALM,
    cryo: MAT.CRYO,
    heal: MAT.HEAL,
    mutagen: MAT.MUTAGEN,
    blood: MAT.BLOOD,
    ice: MAT.ICE
  };

  // Densities (heavier sinks under lighter: Blood > Acid > Mutagen > Water = Heal > Cryo > Napalm)
  const DENSITY = new Uint8Array([0, 20, 22, 12, 18, 20, 21, 24, 99]);
  // Horizontal dispersion reach per step (higher = levels faster like thin water)
  const DISP = new Uint8Array([0, 8, 6, 3, 7, 7, 5, 4, 0]);

  // Pack RGBA into little-endian Uint32 (0xAABBGGRR)
  function packABGR(r, g, b, a) {
    return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
  }

  // Color ramps per material: [surface foam, mid body, deep body, shimmer highlight]
  const COLORS_SURFACE = new Uint32Array([
    0,
    packABGR(145, 224, 255, 225), // WATER foam edge
    packABGR(172, 255, 118, 240), // ACID bright top
    packABGR(255, 198, 86, 238),  // NAPALM sheen
    packABGR(214, 250, 255, 235), // CRYO frosty surface
    packABGR(148, 255, 214, 235), // HEAL glow top
    packABGR(240, 145, 255, 235), // MUTAGEN top
    packABGR(208, 34, 44, 240),   // BLOOD arterial surface
    packABGR(226, 250, 255, 245)  // ICE crisp surface
  ]);

  const COLORS_MID = new Uint32Array([
    0,
    packABGR(42, 148, 220, 165),  // WATER translucent
    packABGR(82, 228, 44, 185),   // ACID translucent glow
    packABGR(214, 114, 26, 200),  // NAPALM
    packABGR(96, 222, 248, 180),  // CRYO
    packABGR(48, 220, 150, 175),  // HEAL
    packABGR(178, 52, 224, 185),  // MUTAGEN
    packABGR(148, 16, 24, 210),   // BLOOD rich translucent
    packABGR(158, 228, 246, 230)  // ICE
  ]);

  const COLORS_DEEP = new Uint32Array([
    0,
    packABGR(24, 98, 168, 195),   // WATER deep
    packABGR(52, 176, 28, 210),   // ACID deep
    packABGR(164, 78, 16, 222),   // NAPALM deep
    packABGR(56, 178, 214, 205),  // CRYO deep
    packABGR(26, 166, 108, 200),  // HEAL deep
    packABGR(126, 30, 172, 210),  // MUTAGEN deep
    packABGR(102, 10, 16, 228),   // BLOOD deep
    packABGR(118, 198, 224, 238)  // ICE deep
  ]);

  const COL_FIRE_1 = packABGR(255, 224, 102, 250);
  const COL_FIRE_2 = packABGR(255, 112, 34, 248);
  const COL_ELEC = packABGR(190, 248, 255, 250);

  class FluidSystem {
    constructor(game) {
      this.game = game;
      this.cellSize = CELL;
      this.gw = GW;
      this.gh = GH;

      this.mat = new Uint8Array(TOTAL);
      this.dir = new Int8Array(TOTAL);      // horizontal flow momentum (-1 or +1)
      this.burn = new Uint8Array(TOTAL);    // >0 => burning napalm timer
      this.elec = new Uint8Array(TOTAL);    // >0 => electrified water flash timer
      this.solid = new Uint8Array(TOTAL);   // 1 => solid static/heavy prop occupying cell
      this.stepTag = new Uint8Array(TOTAL); // prevents moving a cell twice in one tick

      this.canvas = document.createElement('canvas');
      this.canvas.width = GW;
      this.canvas.height = GH;
      this.ctx = this.canvas.getContext('2d');
      this.imgData = this.ctx.createImageData(GW, GH);
      this.px32 = new Uint32Array(this.imgData.data.buffer);

      this.activeCount = 0;
      this.frame = 0;
      this.simAcc = 0;
      this.dirty = true;

      // Scratch BFS queue for flooded-room lightning conduction
      this._bfsQueue = new Int32Array(8192);
      this._bfsVisited = new Uint16Array(TOTAL);
      this._bfsToken = 1;
    }

    clear() {
      this.mat.fill(0);
      this.dir.fill(0);
      this.burn.fill(0);
      this.elec.fill(0);
      this.px32.fill(0);
      this.activeCount = 0;
      this.dirty = true;
      this.ctx.putImageData(this.imgData, 0, 0);
    }

    // Pour a continuous hose stream of real liquid at (wx, wy)
    pourStream(type, wx, wy, radiusCells = 3, isDrain = false) {
      const cx = (wx / CELL) | 0;
      const cy = (wy / CELL) | 0;
      const m = isDrain ? MAT.EMPTY : (TYPE_TO_MAT[type] || MAT.WATER);
      const rSq = radiusCells * radiusCells;

      for (let dy = -radiusCells; dy <= radiusCells; dy++) {
        const y = cy + dy;
        if (y < MIN_Y || y > MAX_Y) continue;
        const row = y * GW;
        for (let dx = -radiusCells; dx <= radiusCells; dx++) {
          if (dx * dx + dy * dy > rSq) continue;
          const x = cx + dx;
          if (x < MIN_X || x > MAX_X) continue;
          const idx = row + x;
          if (isDrain) {
            if (this.mat[idx] !== 0) {
              this.mat[idx] = 0;
              this.burn[idx] = 0;
              this.elec[idx] = 0;
              this.activeCount = Math.max(0, this.activeCount - 1);
              this.dirty = true;
            }
          } else {
            if (this.solid[idx]) continue;
            if (this.mat[idx] === MAT.EMPTY) {
              this.mat[idx] = m;
              this.dir[idx] = Math.random() < 0.5 ? -1 : 1;
              this.burn[idx] = 0;
              this.activeCount++;
              this.dirty = true;
            }
          }
        }
      }
    }

    // Add a small drop of real liquid (e.g. from arterial bleeding!)
    addDrop(type, wx, wy, radiusCells = 1) {
      this.pourStream(type, wx, wy, radiusCells, false);
    }

    // Backwards-compatible alias
    spawn(type, wx, wy) {
      this.addDrop(type, wx, wy, 2);
    }

    // Ignite napalm pools near (wx, wy)
    igniteNear(wx, wy, radius = 90) {
      if (this.activeCount === 0) return;
      const cx = (wx / CELL) | 0;
      const cy = (wy / CELL) | 0;
      const r = Math.ceil(radius / CELL);
      const rSq = r * r;
      const y0 = Math.max(MIN_Y, cy - r);
      const y1 = Math.min(MAX_Y, cy + r);
      const x0 = Math.max(MIN_X, cx - r);
      const x1 = Math.min(MAX_X, cx + r);

      for (let y = y0; y <= y1; y++) {
        const row = y * GW;
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy > rSq) continue;
          const idx = row + x;
          if (this.mat[idx] === MAT.NAPALM && this.burn[idx] === 0) {
            this.burn[idx] = 140 + ((Math.random() * 110) | 0);
            this.dirty = true;
          } else if (this.mat[idx] === MAT.ICE) {
            // Heat melts ice back to water!
            this.mat[idx] = MAT.WATER;
            this.dirty = true;
          }
        }
      }
    }

    // Blast a dramatic crater & splashing tidal wave out of liquid pools during explosions!
    blast(wx, wy, radius = 220, ignite = false) {
      if (this.activeCount === 0) return;
      const cx = (wx / CELL) | 0;
      const cy = (wy / CELL) | 0;
      const r = Math.ceil(radius / CELL);
      const rSq = r * r;
      const y0 = Math.max(MIN_Y, cy - r);
      const y1 = Math.min(MAX_Y, cy + r);
      const x0 = Math.max(MIN_X, cx - r);
      const x1 = Math.min(MAX_X, cx + r);

      const particles = this.game.particles;
      let launched = 0;

      for (let y = y0; y <= y1; y++) {
        const row = y * GW;
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dSq = dx * dx + dy * dy;
          if (dSq > rSq) continue;
          const idx = row + x;
          const m = this.mat[idx];
          if (m === 0) continue;

          // Shatter ice cleanly into frosty shards
          if (m === MAT.ICE) {
            this.mat[idx] = 0;
            this.activeCount = Math.max(0, this.activeCount - 1);
            if (launched < 30 && Math.random() < 0.08) {
              particles.burstIce(x * CELL, y * CELL, 1);
              launched++;
            }
            continue;
          }

          // Displace liquid outward & upward into flying waves!
          if (dSq < rSq * 0.65) {
            const d = Math.sqrt(dSq) || 1;
            const nx = dx / d;
            const ny = dy / d;
            // Relocate a fraction of cells upward/outward so volume stays conserved!
            const tx = M.clamp((x + nx * r * 0.72 + M.rand(-4, 4)) | 0, MIN_X, MAX_X);
            const ty = M.clamp((y + (ny - 0.55) * r * 0.72 + M.rand(-4, 4)) | 0, MIN_Y, MAX_Y);
            const tidx = ty * GW + tx;
            if (this.mat[tidx] === 0 && !this.solid[tidx]) {
              this.mat[tidx] = m;
              this.dir[tidx] = nx >= 0 ? 1 : -1;
              if (ignite && m === MAT.NAPALM) this.burn[tidx] = 180;
              this.mat[idx] = 0;
              this.burn[idx] = 0;
            }
            if (launched < 55 && Math.random() < 0.03) {
              const col = m === MAT.ACID ? '#6cff3a' : (m === MAT.BLOOD ? '#b5141d' : (m === MAT.NAPALM ? '#f59d2a' : '#5ec2fa'));
              particles.spawn({
                type: 'fire',
                x: x * CELL, y: y * CELL,
                vx: nx * M.rand(260, 720),
                vy: (ny - 0.5) * M.rand(260, 720),
                size: 4,
                color: col,
                life: M.rand(0.25, 0.7),
                gravity: 1.0
              });
              launched++;
            }
          } else if (ignite && m === MAT.NAPALM) {
            this.burn[idx] = 190;
          }
        }
      }
      this.dirty = true;
    }

    // Flood-fill electric conduction through an entire connected body of water!
    conductElectricity(wx, wy, radius = 140) {
      if (this.activeCount === 0) return false;
      const cx = (wx / CELL) | 0;
      const cy = (wy / CELL) | 0;
      const r = Math.ceil(radius / CELL);
      const y0 = Math.max(MIN_Y, cy - r);
      const y1 = Math.min(MAX_Y, cy + r);
      const x0 = Math.max(MIN_X, cx - r);
      const x1 = Math.min(MAX_X, cx + r);

      let seed = -1;
      for (let y = y0; y <= y1 && seed < 0; y += 2) {
        const row = y * GW;
        for (let x = x0; x <= x1; x += 2) {
          if (this.mat[row + x] === MAT.WATER) {
            seed = row + x;
            break;
          }
        }
      }
      if (seed < 0) return false;

      // Fast BFS through connected water cells (up to 6000 cells = huge flooded room!)
      const token = ++this._bfsToken;
      if (token >= 65000) {
        this._bfsVisited.fill(0);
        this._bfsToken = 1;
      }
      const q = this._bfsQueue;
      let head = 0, tail = 0;
      q[tail++] = seed;
      this._bfsVisited[seed] = this._bfsToken;
      this.elec[seed] = 16;

      let minEx = GW, maxEx = 0, minEy = GH, maxEy = 0;

      while (head < tail && tail < 6000) {
        const cur = q[head++];
        const x = cur % GW;
        const y = (cur / GW) | 0;
        if (x < minEx) minEx = x;
        if (x > maxEx) maxEx = x;
        if (y < minEy) minEy = y;
        if (y > maxEy) maxEy = y;

        // Stride by 2 for lightning-fast full-room coverage
        const nbs = [cur - 2, cur + 2, cur - GW * 2, cur + GW * 2, cur - 1, cur + 1, cur - GW, cur + GW];
        for (let k = 0; k < 8 && tail < 6000; k++) {
          const nb = nbs[k];
          if (nb < 0 || nb >= TOTAL) continue;
          if (this._bfsVisited[nb] === this._bfsToken) continue;
          if (this.mat[nb] === MAT.WATER) {
            this._bfsVisited[nb] = this._bfsToken;
            this.elec[nb] = 12 + ((Math.random() * 8) | 0);
            q[tail++] = nb;
          }
        }
      }

      // Visually spark across the electrified pool & zap every NPC touching it!
      for (let k = 0; k < 6; k++) {
        const idx = q[(Math.random() * tail) | 0];
        const sx = (idx % GW) * CELL;
        const sy = ((idx / GW) | 0) * CELL;
        this.game.particles.burstSparks(sx, sy, 3, 0, -1, '#7be3ff');
      }

      for (const npc of this.game.ragdolls) {
        if (npc.dead) continue;
        for (const p of npc.partList) {
          if (p.crushed) continue;
          const px = (p.body.x / CELL) | 0;
          const py = (p.body.y / CELL) | 0;
          if (px >= minEx - 2 && px <= maxEx + 2 && py >= minEy - 2 && py <= maxEy + 2) {
            const idx = M.clamp(py, MIN_Y, MAX_Y) * GW + M.clamp(px, MIN_X, MAX_X);
            if (this._bfsVisited[idx] === this._bfsToken || this.elec[idx] > 0) {
              npc.electrocute(1.1);
              break;
            }
          }
        }
      }

      this.dirty = true;
      return true;
    }

    // Stamp solid blocking props into the cell mask so liquids pool on crates & dams!
    _rebuildSolidMask() {
      this.solid.fill(0);
      const props = this.game.props;
      for (let i = 0; i < props.length; i++) {
        const prop = props[i];
        if (prop.dead) continue;
        // Solid obstacles that can hold back/dam liquid
        if (prop.kind !== 'crate' && prop.kind !== 'steel' && prop.kind !== 'anvil' && prop.kind !== 'barrel' && prop.kind !== 'bounce' && prop.kind !== 'spikes' && prop.kind !== 'turret') continue;

        const b = prop.body;
        const x0 = Math.max(MIN_X, (b.minX / CELL) | 0);
        const x1 = Math.min(MAX_X, (b.maxX / CELL) | 0);
        const y0 = Math.max(MIN_Y, (b.minY / CELL) | 0);
        const y1 = Math.min(MAX_Y, (b.maxY / CELL) | 0);

        for (let y = y0; y <= y1; y++) {
          const wy = y * CELL + 2;
          const row = y * GW;
          for (let x = x0; x <= x1; x++) {
            const wx = x * CELL + 2;
            if (b.containsPoint(wx, wy, -1)) {
              const idx = row + x;
              this.solid[idx] = 1;
              // Push trapped liquid out upward when a solid crate/anvil drops into water!
              const m = this.mat[idx];
              if (m !== 0 && m !== MAT.ICE) {
                let ty = y - 1;
                while (ty >= MIN_Y && (this.mat[ty * GW + x] !== 0 || this.solid[ty * GW + x])) {
                  ty--;
                }
                if (ty >= MIN_Y) {
                  this.mat[ty * GW + x] = m;
                  this.dir[ty * GW + x] = this.dir[idx];
                  this.burn[ty * GW + x] = this.burn[idx];
                } else {
                  this.activeCount = Math.max(0, this.activeCount - 1);
                }
                this.mat[idx] = 0;
                this.burn[idx] = 0;
              }
            }
          }
        }
      }
    }

    // Apply real Archimedes buoyancy, drag, splashing, and chemical effects to physics bodies & ragdolls!
    _couplePhysics(dt) {
      if (this.activeCount === 0) {
        for (const npc of this.game.ragdolls) {
          npc.submerged = 0;
          npc.headSubmerged = false;
        }
        return;
      }

      const gy = this.game.physics.gravityY;
      const bodies = this.game.physics.bodies;

      // Reset NPC submersion flags
      for (const npc of this.game.ragdolls) {
        npc.submerged = 0;
        npc.headSubmerged = false;
      }

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.dead || b.isSensor) continue;

        const x0 = Math.max(MIN_X, (b.minX / CELL) | 0);
        const x1 = Math.min(MAX_X, (b.maxX / CELL) | 0);
        const y0 = Math.max(MIN_Y, (b.minY / CELL) | 0);
        const y1 = Math.min(MAX_Y, (b.maxY / CELL) | 0);
        if (x0 > x1 || y0 > y1) continue;

        let sampled = 0;
        let wet = 0;
        let domMat = 0;
        let anyBurning = false;
        const stepX = Math.max(1, ((x1 - x0) / 4) | 0);
        const stepY = Math.max(1, ((y1 - y0) / 4) | 0);

        for (let y = y0; y <= y1; y += stepY) {
          const row = y * GW;
          for (let x = x0; x <= x1; x += stepX) {
            sampled++;
            const idx = row + x;
            const m = this.mat[idx];
            if (m !== 0 && m !== MAT.ICE) {
              wet++;
              domMat = m;
              if (this.burn[idx] > 0) anyBurning = true;
            }
          }
        }

        if (wet === 0) continue;
        const sub = wet / sampled;

        // 1. Buoyancy & Fluid Drag
        if (b.invMass > 0) {
          let buoy = 1.05;
          if (b.owner && b.owner.isProp) {
            const k = b.owner.kind;
            if (k === 'crate') buoy = 1.75;
            else if (k === 'barrel') buoy = 1.35;
            else if (k === 'anvil' || k === 'steel' || k === 'turret') buoy = 0.28;
            else buoy = 0.65;
          } else if (b.owner && b.owner.isRagdoll) {
            buoy = b.owner.cfg.isAndroid ? 0.55 : 1.18;
          }

          b.vy -= gy * buoy * sub * dt;
          // Viscous water drag slows fast impacts smoothly!
          const drag = Math.max(0.7, 1 - (domMat === MAT.NAPALM ? 7.5 : 4.2) * sub * dt);
          b.vx *= drag;
          b.vy *= drag;
          b.angVel *= Math.max(0.75, 1 - 3.8 * sub * dt);

          // Kinetic splash when plunging fast into liquid!
          const spd = Math.hypot(b.vx, b.vy);
          if (spd > 280 && Math.random() < dt * 28) {
            const col = domMat === MAT.ACID ? '#6cff3a' : (domMat === MAT.BLOOD ? '#b5141d' : (domMat === MAT.NAPALM ? '#f59d2a' : (domMat === MAT.CRYO ? '#8beeff' : '#7ad2ff')));
            this.game.particles.spawn({
              type: 'fire',
              x: b.x + M.rand(-10, 10),
              y: b.minY,
              vx: b.vx * 0.25 + M.rand(-110, 110),
              vy: -Math.min(360, spd * 0.45) - M.rand(30, 90),
              size: 4,
              color: col,
              life: M.rand(0.2, 0.5),
              gravity: 1.0
            });
            if (spd > 420 && this.game.audio) this.game.audio.playLiquid('water');
          }
        }

        // 2. Ragdoll chemical & biological interactions!
        if (b.owner && b.owner.isRagdoll && b.limb) {
          const npc = b.owner;
          const limb = b.limb;
          if (limb.name === 'torso') npc.submerged = sub;
          if (limb.name === 'head' && sub > 0.35) npc.headSubmerged = true;

          if (domMat === MAT.ACID) {
            limb.acid = Math.min(1.5, limb.acid + 1.8 * sub * dt);
            npc.pain = Math.min(100, npc.pain + 22 * sub * dt);
            if (npc.alive && Math.random() < dt * 1.4) npc.vocalize('scream');
          } else if (domMat === MAT.NAPALM) {
            if (anyBurning || limb.onFire) {
              npc.ignite(limb, 7.0);
              this.igniteNear(b.x, b.y, 44);
            }
          } else if (domMat === MAT.WATER) {
            limb.onFire = false;
            limb.fireTimer = 0;
            limb.acid = Math.max(0, limb.acid - 2.0 * dt);
            limb.bloodCoat = Math.max(0, limb.bloodCoat - 0.6 * dt);
            if (npc.cfg.isAndroid && Math.random() < dt * 2.2) {
              npc.electrocute(0.6);
            }
          } else if (domMat === MAT.CRYO) {
            limb.freeze = Math.min(1, limb.freeze + 1.25 * sub * dt);
            limb.onFire = false;
            limb.fireTimer = 0;
          } else if (domMat === MAT.HEAL) {
            if (!npc.headPopped && Math.random() < dt * 3.5) {
              npc.heal();
            }
          } else if (domMat === MAT.MUTAGEN) {
            if (!npc.rage) {
              npc.rage = true;
              npc.ai.emotion = 'angry';
              npc.cfg = { ...npc.cfg, aggression: 1.0, bravery: 1.0 };
              if (npc.alive) npc.vocalize('scream');
            }
          }
        } else if (b.owner && b.owner.isProp) {
          const prop = b.owner;
          if (domMat === MAT.ACID && prop.kind === 'crate') {
            prop.damage(36 * sub * dt, b.x, b.y);
          } else if (anyBurning && (prop.kind === 'crate' || prop.kind === 'barrel')) {
            prop.ignite();
          } else if (domMat === MAT.WATER && prop.onFire) {
            prop.onFire = false;
          }
        }
      }
    }

    update(dt) {
      // Couple with rigid bodies every physics tick for crisp buoyancy
      this._couplePhysics(dt);

      if (this.activeCount === 0) return;

      // Run cellular fluid step at 60Hz (2 physics ticks per cellular step)
      this.simAcc += dt;
      const stepInterval = 1 / 60;
      if (this.simAcc < stepInterval) return;
      this.simAcc -= stepInterval;

      this._rebuildSolidMask();
      this._stepCellular();
      this._renderBuffer();
    }

    _stepCellular() {
      this.frame++;
      const tag = (this.frame & 127) + 1;
      const mat = this.mat;
      const dir = this.dir;
      const burn = this.burn;
      const elec = this.elec;
      const solid = this.solid;
      const stepTag = this.stepTag;

      const gy = this.game.physics.gravityY;
      const gravDir = gy > 80 ? 1 : (gy < -80 ? -1 : 0);
      const scanLeftToRight = (this.frame & 1) === 0;

      // Scan opposite to gravity so falling columns move cleanly without gaps
      const yStart = gravDir >= 0 ? MAX_Y : MIN_Y;
      const yEnd = gravDir >= 0 ? MIN_Y - 1 : MAX_Y + 1;
      const yStep = gravDir >= 0 ? -1 : 1;

      const xStart = scanLeftToRight ? MIN_X : MAX_X;
      const xEnd = scanLeftToRight ? MAX_X + 1 : MIN_X - 1;
      const xStep = scanLeftToRight ? 1 : -1;

      const particles = this.game.particles;

      for (let y = yStart; y !== yEnd; y += yStep) {
        const row = y * GW;
        for (let x = xStart; x !== xEnd; x += xStep) {
          const idx = row + x;
          const m = mat[idx];
          if (m === 0 || stepTag[idx] === tag) continue;

          // Decay electricity glow
          if (elec[idx] > 0) elec[idx]--;

          // Solid Ice behavior (freezes water or slowly melts if surrounded by fire)
          if (m === MAT.ICE) continue;

          // Burning Napalm chemistry & spreading!
          if (burn[idx] > 0) {
            burn[idx]--;
            // Spread fire to adjacent napalm cells
            if (x > MIN_X && mat[idx - 1] === MAT.NAPALM && burn[idx - 1] === 0) burn[idx - 1] = 170 + ((Math.random() * 80) | 0);
            if (x < MAX_X && mat[idx + 1] === MAT.NAPALM && burn[idx + 1] === 0) burn[idx + 1] = 170 + ((Math.random() * 80) | 0);
            if (y > MIN_Y && mat[idx - GW] === MAT.NAPALM && burn[idx - GW] === 0) burn[idx - GW] = 170 + ((Math.random() * 80) | 0);
            if (y < MAX_Y && mat[idx + GW] === MAT.NAPALM && burn[idx + GW] === 0) burn[idx + GW] = 170 + ((Math.random() * 80) | 0);

            // Water / Cryo extinguishes burning napalm!
            const upM = y > MIN_Y ? mat[idx - GW] : 0;
            if (upM === MAT.WATER || upM === MAT.CRYO) {
              burn[idx] = 0;
            } else if (upM === 0 && Math.random() < 0.06) {
              particles.burstFire(x * CELL + 2, y * CELL, 1, M.rand(-15, 15), -70);
            }

            if (burn[idx] === 0 && Math.random() < 0.75) {
              // Napalm consumed by fire
              mat[idx] = 0;
              this.activeCount = Math.max(0, this.activeCount - 1);
              continue;
            }
          }

          // Cryo freezes touching Water into solid Ice!
          if (m === MAT.CRYO) {
            const nbs = [idx - 1, idx + 1, idx + GW, idx - GW];
            for (let k = 0; k < 4; k++) {
              const nb = nbs[k];
              if (mat[nb] === MAT.WATER && Math.random() < 0.14) {
                mat[nb] = MAT.ICE;
                mat[idx] = 0;
                this.activeCount = Math.max(0, this.activeCount - 1);
                break;
              }
            }
            if (mat[idx] === 0) continue;
          }

          // Acid bubbles occasional toxic vapor on surface
          if (m === MAT.ACID && y > MIN_Y && mat[idx - GW] === 0 && Math.random() < 0.0025) {
            particles.spawn({
              type: 'smoke',
              x: x * CELL + 2, y: y * CELL,
              vx: M.rand(-12, 12), vy: M.rand(-45, -18),
              size: 4, color: '#8cff66', alpha: 0.48, life: 0.5, gravity: -0.15
            });
          }

          // Water washes floor decals along bottom row
          if (m === MAT.WATER && y === MAX_Y && Math.random() < 0.008 && this.game.decals) {
            this.game.decals.wash(x * CELL, (MAX_Y + 1) * CELL, 10);
          }

          // Zero-G: gentle drifting
          if (gravDir === 0) {
            if (Math.random() < 0.18) {
              const nx = x + (Math.random() < 0.5 ? -1 : 1);
              const ny = y + (Math.random() < 0.5 ? -1 : 1);
              if (nx >= MIN_X && nx <= MAX_X && ny >= MIN_Y && ny <= MAX_Y) {
                const nidx = ny * GW + nx;
                if (mat[nidx] === 0 && !solid[nidx]) {
                  mat[nidx] = m; dir[nidx] = dir[idx]; burn[nidx] = burn[idx]; stepTag[nidx] = tag;
                  mat[idx] = 0; burn[idx] = 0;
                }
              }
            }
            continue;
          }

          const ny = y + gravDir;
          const myDens = DENSITY[m];

          // 1. Try falling straight down (up to 3 cells fast in open air, or density-swap through lighter liquid!)
          if (ny >= MIN_Y && ny <= MAX_Y) {
            const below1 = ny * GW + x;
            const bm1 = mat[below1];
            if (!solid[below1] && bm1 === 0) {
              // Fast gravity acceleration through open air (up to 3 cells/tick = 720 px/s!)
              let destY = ny;
              for (let fstep = 1; fstep <= 2; fstep++) {
                const testY = destY + gravDir;
                if (testY < MIN_Y || testY > MAX_Y) break;
                const tidx = testY * GW + x;
                if (mat[tidx] === 0 && !solid[tidx]) destY = testY;
                else break;
              }
              const dest = destY * GW + x;
              mat[dest] = m;
              dir[dest] = dir[idx];
              burn[dest] = burn[idx];
              stepTag[dest] = tag;
              mat[idx] = 0;
              burn[idx] = 0;
              continue;
            } else if (!solid[below1] && bm1 !== MAT.ICE && DENSITY[bm1] < myDens && Math.random() < 0.65) {
              mat[below1] = m;
              const tmpDir = dir[below1];
              const tmpBurn = burn[below1];
              dir[below1] = dir[idx];
              burn[below1] = burn[idx];
              stepTag[below1] = tag;

              mat[idx] = bm1;
              dir[idx] = tmpDir;
              burn[idx] = tmpBurn;
              stepTag[idx] = tag;
              continue;
            }

            // 2. Try falling diagonally down-left / down-right
            const d1 = dir[idx] || (Math.random() < 0.5 ? 1 : -1);
            const d2 = -d1;
            let movedDiag = false;
            for (let k = 0; k < 2; k++) {
              const dx = k === 0 ? d1 : d2;
              const nx = x + dx;
              if (nx < MIN_X || nx > MAX_X) continue;
              const diag = ny * GW + nx;
              const dm = mat[diag];
              if (!solid[diag] && (dm === 0 || (dm !== MAT.ICE && DENSITY[dm] < myDens && Math.random() < 0.5))) {
                mat[diag] = m;
                const tmpDir = dir[diag];
                const tmpBurn = burn[diag];
                dir[diag] = dx;
                burn[diag] = burn[idx];
                stepTag[diag] = tag;

                mat[idx] = dm;
                dir[idx] = tmpDir;
                burn[idx] = tmpBurn;
                stepTag[idx] = tag;
                movedDiag = true;
                break;
              }
            }
            if (movedDiag) continue;
          }

          // 3. Fast momentum-preserving horizontal dispersion so pools level completely flat & flood rooms!
          let flowDir = dir[idx];
          if (flowDir === 0) {
            flowDir = Math.random() < 0.5 ? -1 : 1;
            dir[idx] = flowDir;
          }
          const reach = DISP[m];
          let bestIdx = -1;

          // Scan in current momentum direction first
          for (let step = 1; step <= reach; step++) {
            const nx = x + flowDir * step;
            if (nx < MIN_X || nx > MAX_X) {
              dir[idx] = -flowDir;
              break;
            }
            const nidx = row + nx;
            if (solid[nidx] || mat[nidx] === MAT.ICE) {
              dir[idx] = -flowDir;
              break;
            }
            if (mat[nidx] === 0) {
              bestIdx = nidx;
              // Prefer stopping right over a drop-off so liquid cascades cleanly over crates!
              if (ny >= MIN_Y && ny <= MAX_Y && mat[ny * GW + nx] === 0 && !solid[ny * GW + nx]) {
                break;
              }
            } else if (mat[nidx] !== m && DENSITY[mat[nidx]] < myDens) {
              bestIdx = nidx;
              break;
            } else {
              // Blocked by same/heavier liquid; try opposite side
              if (step === 1) dir[idx] = -flowDir;
              break;
            }
          }

          // If blocked in primary direction, check immediate opposite side
          if (bestIdx < 0) {
            const opp = -flowDir;
            for (let step = 1; step <= reach; step++) {
              const nx = x + opp * step;
              if (nx < MIN_X || nx > MAX_X) break;
              const nidx = row + nx;
              if (solid[nidx] || mat[nidx] === MAT.ICE) break;
              if (mat[nidx] === 0) {
                bestIdx = nidx;
                flowDir = opp;
                if (ny >= MIN_Y && ny <= MAX_Y && mat[ny * GW + nx] === 0 && !solid[ny * GW + nx]) break;
              } else {
                break;
              }
            }
          }

          if (bestIdx >= 0) {
            const tm = mat[bestIdx];
            const tb = burn[bestIdx];
            mat[bestIdx] = m;
            dir[bestIdx] = flowDir;
            burn[bestIdx] = burn[idx];
            stepTag[bestIdx] = tag;

            mat[idx] = tm;
            burn[idx] = tb;
            stepTag[idx] = tag;
          }
        }
      }

      this.dirty = true;
    }

    _renderBuffer() {
      if (!this.dirty) return;
      this.dirty = false;

      const mat = this.mat;
      const burn = this.burn;
      const elec = this.elec;
      const px = this.px32;
      const f = this.frame;

      for (let y = MIN_Y; y <= MAX_Y; y++) {
        const row = y * GW;
        const aboveRow = (y - 1) * GW;
        const deepRow = Math.max(MIN_Y, y - 4) * GW;
        for (let x = MIN_X; x <= MAX_X; x++) {
          const idx = row + x;
          const m = mat[idx];
          if (m === 0) {
            px[idx] = 0;
            continue;
          }

          if (elec[idx] > 0 && (((x + y + f) & 3) === 0)) {
            px[idx] = COL_ELEC;
            continue;
          }

          if (burn[idx] > 0) {
            px[idx] = (((x * 3 + y + f) & 3) < 2) ? COL_FIRE_1 : COL_FIRE_2;
            continue;
          }

          const above = mat[aboveRow + x];
          if (above === 0) {
            // Crisp glossy surface meniscus line with subtle ripple shimmer!
            const ripple = ((x + (f >> 2)) & 7) === 0;
            px[idx] = ripple ? COLORS_SURFACE[m] : (m === MAT.WATER ? packABGR(102, 198, 248, 220) : COLORS_SURFACE[m]);
          } else if (mat[deepRow + x] === m) {
            // Subtle deeper color underwater + gentle caustic speckle
            const caustic = (((x * 7 + y * 13 + (f >> 3)) & 31) === 0);
            px[idx] = caustic ? COLORS_MID[m] : COLORS_DEEP[m];
          } else {
            px[idx] = COLORS_MID[m];
          }
        }
      }

      this.ctx.putImageData(this.imgData, 0, 0);
    }

    draw(ctx) {
      if (this.activeCount === 0) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.canvas, 0, 0, CFG.WORLD_W, CFG.WORLD_H);
      ctx.restore();
    }
  }

  D.FluidSystem = FluidSystem;
})(window.Dinker);
