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
  // Horizontal leveling reach (compact & cohesive — driven by hydrostatic pressure, never teleporting!)
  const DISP = new Uint8Array([0, 4, 3, 2, 4, 4, 3, 2, 0]);
  // Surface tension: minimum stacked depth before thin edge film spreads over dry ground
  const TENSION_SPREAD_CHANCE = new Float32Array([0, 0.28, 0.22, 0.08, 0.25, 0.25, 0.18, 0.12, 0]);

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
      this.levelSolid = new Uint8Array(TOTAL); // static architectural location geometry mask
      this.solid = new Uint8Array(TOTAL);   // 1 => solid wall/level block/prop occupying cell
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

    // Pre-bake static architectural blocks (pits, stairs, catwalks, tanks) into levelSolid mask
    rebuildLevelMask(blocks) {
      this.levelSolid.fill(0);
      if (!blocks || blocks.length === 0) {
        this.solid.fill(0);
        return;
      }
      for (let i = 0; i < blocks.length; i++) {
        const blk = blocks[i];
        const x0 = Math.max(MIN_X, (blk.x / CELL) | 0);
        const x1 = Math.min(MAX_X, Math.ceil((blk.x + blk.w) / CELL) - 1);
        const y0 = Math.max(MIN_Y, (blk.y / CELL) | 0);
        const y1 = Math.min(MAX_Y, Math.ceil((blk.y + blk.h) / CELL) - 1);
        for (let y = y0; y <= y1; y++) {
          const row = y * GW;
          for (let x = x0; x <= x1; x++) {
            this.levelSolid[row + x] = 1;
          }
        }
      }
      this.solid.set(this.levelSolid);
    }

    isSolidWorld(wx, wy) {
      const gx = (wx / CELL) | 0;
      const gy = (wy / CELL) | 0;
      if (gx < MIN_X || gx > MAX_X || gy < MIN_Y || gy > MAX_Y) return true;
      return this.levelSolid[gy * GW + gx] === 1;
    }

    isLiquidWorld(wx, wy) {
      const gx = (wx / CELL) | 0;
      const gy = (wy / CELL) | 0;
      if (gx < MIN_X || gx > MAX_X || gy < MIN_Y || gy > MAX_Y) return false;
      const m = this.mat[gy * GW + gx];
      return m !== 0 && m !== MAT.ICE;
    }

    boilAt(wx, wy, radius = 36) {
      if (this.activeCount === 0) return false;
      const cx = (wx / CELL) | 0;
      const cy = (wy / CELL) | 0;
      const r = Math.max(2, Math.ceil(radius / CELL));
      const y0 = Math.max(MIN_Y, cy - r);
      const y1 = Math.min(MAX_Y, cy + r);
      const x0 = Math.max(MIN_X, cx - r);
      const x1 = Math.min(MAX_X, cx + r);
      let boiled = false;
      for (let y = y0; y <= y1; y++) {
        const row = y * GW;
        for (let x = x0; x <= x1; x++) {
          const idx = row + x;
          const m = this.mat[idx];
          if (m === MAT.WATER || m === MAT.ICE) {
            boiled = true;
            if (m === MAT.ICE) this.mat[idx] = MAT.WATER;
            else if (Math.random() < 0.08) {
              this.mat[idx] = 0;
              this.activeCount = Math.max(0, this.activeCount - 1);
            }
          }
        }
      }
      if (boiled) {
        this.dirty = true;
        this.game.particles.burstSteam(wx, wy - 6, 5, radius * 0.45, 130);
        if (this.game.audio) this.game.audio.playLiquid('acid');
      }
      return boiled;
    }

    // Stamp solid blocking props on top of the static level geometry mask!
    _rebuildSolidMask() {
      this.solid.set(this.levelSolid);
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

          // Kinetic splash & mist spray when plunging fast into liquid!
          const spd = Math.hypot(b.vx, b.vy);
          if (spd > 240 && Math.random() < dt * 34) {
            const col = domMat === MAT.ACID ? '#6cff3a' : (domMat === MAT.BLOOD ? '#b5141d' : (domMat === MAT.NAPALM ? '#f59d2a' : (domMat === MAT.CRYO ? '#8beeff' : '#7ad2ff')));
            this.game.particles.spawn({
              type: 'fire',
              x: b.x + M.rand(-12, 12),
              y: b.minY,
              vx: b.vx * 0.28 + M.rand(-130, 130),
              vy: -Math.min(390, spd * 0.48) - M.rand(35, 100),
              size: 4,
              color: col,
              life: M.rand(0.22, 0.55),
              gravity: 1.0
            });
            if (spd > 360) {
              this.game.particles.burstMist(b.x, b.minY, 2, col, b.vx * 0.12, -55, 0.34, 0.08);
            }
            if (spd > 380 && this.game.audio) this.game.audio.playLiquid('water');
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
            if (limb.onFire) {
              this.game.particles.burstSteam(b.x, b.y - 6, 8, 12, 135);
              if (this.game.audio) this.game.audio.playLiquid('acid');
            }
            limb.onFire = false;
            limb.fireTimer = 0;
            limb.acid = Math.max(0, limb.acid - 2.0 * dt);
            limb.bloodCoat = Math.max(0, limb.bloodCoat - 0.6 * dt);
            if (npc.cfg.isAndroid && Math.random() < dt * 2.2) {
              npc.electrocute(0.6);
            }
          } else if (domMat === MAT.CRYO) {
            if (limb.onFire) {
              this.game.particles.burstSteam(b.x, b.y - 6, 8, 12, 120);
            }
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
            if (Math.random() < dt * 6) this.game.particles.burstMist(b.x, b.y, 1, '#8cff66', 0, -35, 0.35);
          } else if (anyBurning && (prop.kind === 'crate' || prop.kind === 'barrel')) {
            prop.ignite();
          } else if (domMat === MAT.WATER && prop.onFire) {
            prop.onFire = false;
            this.game.particles.burstSteam(b.x, b.y - 8, 10, 14, 140);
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
      this._levelSurfaces();
      this._renderBuffer();
    }

    // Fast connected-basin hydrostatic leveling pass:
    // Scans past shelves along each elevated row to find genuine lower empty cells in belowRow,
    // pouring excess mound/dome cells smoothly into lower basins until the waterline is mirror-flat!
    _levelSurfaces() {
      const mat = this.mat;
      const dir = this.dir;
      const burn = this.burn;
      const solid = this.solid;
      const gy = this.game.physics.gravityY;
      if (Math.abs(gy) <= 80) return;

      const gravDir = gy > 0 ? 1 : -1;
      const yStart = gravDir > 0 ? MIN_Y : MAX_Y;
      const yEnd = gravDir > 0 ? MAX_Y : MIN_Y;
      const yStep = gravDir;

      for (let y = yStart; y !== yEnd; y += yStep) {
        const row = y * GW;
        const belowRow = (y + gravDir) * GW;
        const aboveY = y - gravDir;
        const aboveRow = (aboveY >= MIN_Y && aboveY <= MAX_Y) ? aboveY * GW : -1;

        let x = MIN_X;
        while (x <= MAX_X) {
          const m = mat[row + x];
          if (m === 0 || m === MAT.ICE) { x++; continue; }

          // Contiguous horizontal span [x0 .. x1] of liquid m on row y
          const x0 = x;
          while (x <= MAX_X && mat[row + x] === m) x++;
          const x1 = x - 1;

          // Scan LEFT along row y across any full shelf until hitting a lower empty cell (or solid/other liquid)
          let dropLeftX = -1;
          for (let tx = x0 - 1; tx >= MIN_X; tx--) {
            if (solid[row + tx] || mat[row + tx] !== 0) break;
            if (!solid[belowRow + tx] && mat[belowRow + tx] === 0) {
              dropLeftX = tx;
              break;
            }
          }

          // Scan RIGHT along row y across any full shelf until hitting a lower empty cell (or solid/other liquid)
          let dropRightX = -1;
          for (let tx = x1 + 1; tx <= MAX_X; tx++) {
            if (solid[row + tx] || mat[row + tx] !== 0) break;
            if (!solid[belowRow + tx] && mat[belowRow + tx] === 0) {
              dropRightX = tx;
              break;
            }
          }

          if (dropLeftX < 0 && dropRightX < 0) continue;

          // Pour exposed top cells from this elevated span smoothly into the lower shelf edge(s)!
          // Water/Acid/Cryo/Heal level briskly; Napalm/Blood level with realistic thicker viscosity.
          const rate = (m === MAT.NAPALM || m === MAT.BLOOD) ? 2 : 5;
          let lx = x0;
          let rx = x1;

          for (let k = 0; k < rate && lx <= rx; k++) {
            if (dropLeftX >= MIN_X && lx <= rx) {
              const destX = dropLeftX - k;
              if (destX >= MIN_X && !solid[row + destX] && mat[row + destX] === 0 && !solid[belowRow + destX] && mat[belowRow + destX] === 0) {
                // Pull from exposed left/right end so the remaining span stays 100% solid & unbroken
                let srcX = lx;
                while (srcX <= rx && aboveRow >= 0 && mat[aboveRow + srcX] !== 0) srcX++;
                if (srcX <= rx) {
                  const sIdx = row + srcX;
                  const dIdx = belowRow + destX;
                  mat[dIdx] = m;
                  dir[dIdx] = -1;
                  burn[dIdx] = burn[sIdx];
                  mat[sIdx] = 0;
                  burn[sIdx] = 0;
                  if (srcX === lx) lx++;
                }
              }
            }
            if (dropRightX >= MIN_X && lx <= rx) {
              const destX = dropRightX + k;
              if (destX <= MAX_X && !solid[row + destX] && mat[row + destX] === 0 && !solid[belowRow + destX] && mat[belowRow + destX] === 0) {
                let srcX = rx;
                while (srcX >= lx && aboveRow >= 0 && mat[aboveRow + srcX] !== 0) srcX--;
                if (srcX >= lx) {
                  const sIdx = row + srcX;
                  const dIdx = belowRow + destX;
                  mat[dIdx] = m;
                  dir[dIdx] = 1;
                  burn[dIdx] = burn[sIdx];
                  mat[sIdx] = 0;
                  burn[sIdx] = 0;
                  if (srcX === rx) rx--;
                }
              }
            }
          }
        }
      }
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

            // Water / Cryo extinguishes burning napalm with billowing thermal STEAM!
            const upM = y > MIN_Y ? mat[idx - GW] : 0;
            if (upM === MAT.WATER || upM === MAT.CRYO) {
              burn[idx] = 0;
              if (Math.random() < 0.35) {
                particles.burstSteam(x * CELL + 2, y * CELL - 4, 2, 6, 115);
              }
            } else if (upM === 0 && Math.random() < 0.08) {
              particles.burstFire(x * CELL + 2, y * CELL, 1, M.rand(-15, 15), -75);
              if (Math.random() < 0.35) {
                particles.burstSmoke(x * CELL + 2, y * CELL - 8, 1, true, 5, 0.7);
              }
              if (Math.random() < 0.14) {
                particles.burstEmbers(x * CELL + 2, y * CELL - 4, 1, 6);
              }
            }

            if (burn[idx] === 0 && Math.random() < 0.75) {
              // Napalm consumed by fire
              mat[idx] = 0;
              this.activeCount = Math.max(0, this.activeCount - 1);
              continue;
            }
          }

          // Cryo freezes touching Water into solid Ice with cold mist!
          if (m === MAT.CRYO) {
            const nbs = [idx - 1, idx + 1, idx + GW, idx - GW];
            for (let k = 0; k < 4; k++) {
              const nb = nbs[k];
              if (mat[nb] === MAT.WATER && Math.random() < 0.14) {
                mat[nb] = MAT.ICE;
                mat[idx] = 0;
                this.activeCount = Math.max(0, this.activeCount - 1);
                if (Math.random() < 0.18) {
                  particles.burstMist(x * CELL + 2, y * CELL, 2, '#c8f8ff', 0, 12, 0.35, 0.06);
                }
                break;
              }
            }
            if (mat[idx] === 0) continue;
            // Heavy sinking cold nitrogen vapor rolling along surface!
            if (y > MIN_Y && mat[idx - GW] === 0 && Math.random() < 0.004) {
              particles.burstMist(x * CELL + 2, y * CELL - 2, 1, '#c8f8ff', M.rand(-14, 14), 8, 0.32, 0.07);
            }
          }

          // Acid bubbles toxic neon fumes along surface
          if (m === MAT.ACID && y > MIN_Y && mat[idx - GW] === 0 && Math.random() < 0.005) {
            particles.burstMist(x * CELL + 2, y * CELL - 2, 1, '#8cff66', M.rand(-10, 10), -34, 0.42, -0.08);
          }

          // Heal serum gentle rising nanite sparkles; Mutagen subtle violet fumes
          if (m === MAT.HEAL && y > MIN_Y && mat[idx - GW] === 0 && Math.random() < 0.0022) {
            particles.spawn({
              type: 'ember', x: x * CELL + 2, y: y * CELL - 2,
              vx: M.rand(-12, 12), vy: -M.rand(25, 55),
              size: 2, color: '#87ffd0', life: 0.75, gravity: -0.05, drag: 0.96, sway: 20
            });
          } else if (m === MAT.MUTAGEN && y > MIN_Y && mat[idx - GW] === 0 && Math.random() < 0.003) {
            particles.burstMist(x * CELL + 2, y * CELL - 2, 1, '#df73ff', M.rand(-10, 10), -28, 0.3, -0.06);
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

          // 1. Gravity fall straight down (smooth 2-cell air fall or density-swap through lighter liquid)
          if (ny >= MIN_Y && ny <= MAX_Y) {
            const below1 = ny * GW + x;
            const bm1 = mat[below1];
            if (!solid[below1] && bm1 === 0) {
              let destY = ny;
              const ny2 = ny + gravDir;
              if (ny2 >= MIN_Y && ny2 <= MAX_Y && mat[ny2 * GW + x] === 0 && !solid[ny2 * GW + x]) {
                destY = ny2;
              }
              const dest = destY * GW + x;
              mat[dest] = m;
              dir[dest] = dir[idx];
              burn[dest] = burn[idx];
              stepTag[dest] = tag;
              mat[idx] = 0;
              burn[idx] = 0;
              continue;
            } else if (!solid[below1] && bm1 !== MAT.ICE && DENSITY[bm1] < myDens && Math.random() < 0.6) {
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

            // 2. Smooth diagonal cascade down-left / down-right (flattens mounds naturally!)
            const d1 = dir[idx] || (scanLeftToRight ? 1 : -1);
            const d2 = -d1;
            let movedDiag = false;
            for (let k = 0; k < 2; k++) {
              const dx = k === 0 ? d1 : d2;
              const nx = x + dx;
              if (nx < MIN_X || nx > MAX_X) continue;
              const diag = ny * GW + nx;
              const dm = mat[diag];
              if (!solid[diag] && (dm === 0 || (dm !== MAT.ICE && DENSITY[dm] < myDens && Math.random() < 0.45))) {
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

          // 3. Realistic Hydrostatic + Surface-Tension Leveling!
          // - Dry floor edges advance 1 cohesive cell at a time ONLY when pushed by pressure (zero skittering dots!)
          // - Pool surfaces scan 24 cells for genuine lower drop-offs to level mirror-flat fast (zero domes!)
          // - Isolated 1px surface bumps coalesce via surface tension (zero repeating 1px teeth!)
          const aboveY = y - gravDir;
          const hasAbove = (aboveY >= MIN_Y && aboveY <= MAX_Y) && mat[aboveY * GW + x] !== 0;
          const leftM = x > MIN_X ? mat[idx - 1] : MAT.ICE;
          const rightM = x < MAX_X ? mat[idx + 1] : MAT.ICE;
          const leftOpen = x > MIN_X && leftM === 0 && !solid[idx - 1];
          const rightOpen = x < MAX_X && rightM === 0 && !solid[idx + 1];

          // Surrounded horizontally => calm & at rest
          if (!leftOpen && !rightOpen) continue;

          const belowIdx = (ny >= MIN_Y && ny <= MAX_Y) ? ny * GW + x : -1;
          const restingOnLiquid = belowIdx >= 0 && mat[belowIdx] !== 0 && mat[belowIdx] !== MAT.ICE;
          const leftAbove = (aboveY >= MIN_Y && aboveY <= MAX_Y && x > MIN_X) ? mat[aboveY * GW + x - 1] !== 0 : false;
          const rightAbove = (aboveY >= MIN_Y && aboveY <= MAX_Y && x < MAX_X) ? mat[aboveY * GW + x + 1] !== 0 : false;
          const hasPressure = hasAbove || leftAbove || rightAbove;

          // Case A: Resting on dry solid floor (depth 1 edge)
          if (!restingOnLiquid) {
            if (!hasPressure) {
              // Surface tension: lone dots stay still; dry film only advances if pushed by a deeper puddle behind it
              const pushL = (leftM === m) && (aboveY >= MIN_Y && aboveY <= MAX_Y && x - 2 >= MIN_X && mat[aboveY * GW + x - 2] !== 0);
              const pushR = (rightM === m) && (aboveY >= MIN_Y && aboveY <= MAX_Y && x + 2 <= MAX_X && mat[aboveY * GW + x + 2] !== 0);
              if (!pushL && !pushR) {
                // Coalesce 1-cell gap if a neighbor sits 2 cells away so thin puddles stay unbroken
                if (leftOpen && x - 2 >= MIN_X && mat[idx - 2] === m && rightM === 0) {
                  mat[idx - 1] = m; dir[idx - 1] = -1; burn[idx - 1] = burn[idx]; stepTag[idx - 1] = tag;
                  mat[idx] = 0; burn[idx] = 0;
                } else if (rightOpen && x + 2 <= MAX_X && mat[idx + 2] === m && leftM === 0) {
                  mat[idx + 1] = m; dir[idx + 1] = 1; burn[idx + 1] = burn[idx]; stepTag[idx + 1] = tag;
                  mat[idx] = 0; burn[idx] = 0;
                }
                continue;
              }
              if (Math.random() > TENSION_SPREAD_CHANCE[m]) continue;
            }

            // Advance strictly 1 cohesive cell outward away from hydrostatic pressure!
            let fDir = 0;
            if (leftAbove && !rightAbove && rightOpen) fDir = 1;
            else if (rightAbove && !leftAbove && leftOpen) fDir = -1;
            else if (leftM === m && rightOpen) fDir = 1;
            else if (rightM === m && leftOpen) fDir = -1;
            else if (leftOpen && !rightOpen) fDir = -1;
            else if (rightOpen && !leftOpen) fDir = 1;
            else fDir = scanLeftToRight ? 1 : -1;

            const nidx = idx + fDir;
            if (nidx >= row + MIN_X && nidx <= row + MAX_X && mat[nidx] === 0 && !solid[nidx]) {
              mat[nidx] = m;
              dir[nidx] = fDir;
              burn[nidx] = burn[idx];
              stepTag[nidx] = tag;
              mat[idx] = 0;
              burn[idx] = 0;
            }
            continue;
          }

          // Case B: Resting on top of existing liquid (pool surface / upper layer)
          // Scan up to 24 cells left & right along row y for a genuine lower drop-off (empty cell with empty space below)
          const scanMax = 24;
          let dropL = 99, dropR = 99;
          let openL = 0, openR = 0;
          let nearSameL = 99, nearSameR = 99;

          if (leftOpen) {
            for (let s = 1; s <= scanMax; s++) {
              const nx = x - s;
              if (nx < MIN_X) break;
              const nidx = row + nx;
              if (solid[nidx]) break;
              if (mat[nidx] !== 0) {
                if (mat[nidx] === m) nearSameL = s;
                break;
              }
              openL = s;
              if (ny >= MIN_Y && ny <= MAX_Y && mat[ny * GW + nx] === 0 && !solid[ny * GW + nx]) {
                dropL = s;
                break;
              }
            }
          }

          if (rightOpen) {
            for (let s = 1; s <= scanMax; s++) {
              const nx = x + s;
              if (nx > MAX_X) break;
              const nidx = row + nx;
              if (solid[nidx]) break;
              if (mat[nidx] !== 0) {
                if (mat[nidx] === m) nearSameR = s;
                break;
              }
              openR = s;
              if (ny >= MIN_Y && ny <= MAX_Y && mat[ny * GW + nx] === 0 && !solid[ny * GW + nx]) {
                dropR = s;
                break;
              }
            }
          }

          let moveStep = 0;
          if (dropL < 99 || dropR < 99) {
            // Smooth 1-cell glide toward closer lower basin (fast bulk leveling handled cohesively by _levelSurfaces!)
            const goLeft = dropL < dropR || (dropL === dropR && !scanLeftToRight);
            moveStep = goLeft ? -1 : 1;
          } else if (hasPressure) {
            if (leftAbove && rightOpen) moveStep = 1;
            else if (rightAbove && leftOpen) moveStep = -1;
          } else if (leftOpen && rightOpen) {
            // Surface tension cohesion: pull isolated 1px bump smoothly into its nearest liquid neighbor (eliminates teeth!)
            if (nearSameL < 99 && nearSameL <= nearSameR) moveStep = -1;
            else if (nearSameR < 99) moveStep = 1;
          }

          if (moveStep !== 0) {
            const targetIdx = idx + moveStep;
            mat[targetIdx] = m;
            dir[targetIdx] = moveStep > 0 ? 1 : -1;
            burn[targetIdx] = burn[idx];
            stepTag[targetIdx] = tag;
            mat[idx] = 0;
            burn[idx] = 0;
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
            // Crisp smooth surface meniscus on connected liquid bodies (zero solitary bright speckles!)
            const hasBodyBelow = y < MAX_Y && mat[idx + GW] === m;
            const hasHoriz = (x > MIN_X && mat[idx - 1] === m) || (x < MAX_X && mat[idx + 1] === m);
            if (hasBodyBelow && hasHoriz) {
              const wave = ((x + (f >> 4)) & 15) < 3;
              px[idx] = wave ? COLORS_SURFACE[m] : (m === MAT.WATER ? packABGR(76, 178, 236, 190) : COLORS_SURFACE[m]);
            } else {
              px[idx] = COLORS_MID[m];
            }
          } else if (mat[deepRow + x] === m) {
            px[idx] = COLORS_DEEP[m];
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
