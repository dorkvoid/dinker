window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  class DinkerGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.audio = new D.AudioEngine();
      this.decals = new D.DecalLayer();
      this.particles = new D.ParticleSystem(this.decals);
      this.physics = new D.PhysicsWorld();
      this.fluids = new D.FluidSystem(this);
      this.ai = new D.AISystem(this);
      this.weapons = new D.WeaponSystem(this);
      this.renderer = new D.Renderer(this, this.canvas);

      this.ragdolls = [];
      this.props = [];

      // Simulation state
      this.activeTool = 'grab';
      this.paused = false;
      this.timeScaleIdx = 0;
      this.timeScale = 1.0;
      this.gravityIdx = 0;
      this.hitstop = 0;
      this.shake = 0;
      this.screenFlash = 0;
      this.placeAngle = 0;
      this.weaponFacing = 1;
      this.heldWeaponBlood = 0;
      this.cursorRecoil = 0;
      this.hoverBody = null;

      // Camera centered nicely on the testing floor
      this.camera = {
        x: CFG.WORLD_W * 0.5,
        y: CFG.WORLD_H - 360,
        zoom: 1.0,
        targetZoom: 1.0
      };

      // Input state
      this.mouse = {
        sx: window.innerWidth * 0.5, sy: window.innerHeight * 0.5,
        wx: CFG.WORLD_W * 0.5, wy: CFG.WORLD_H * 0.5,
        prevWx: CFG.WORLD_W * 0.5, prevWy: CFG.WORLD_H * 0.5,
        vx: 0, vy: 0,
        down: false,
        button: 0,
        panning: false,
        panStartSx: 0, panStartSy: 0,
        panCamX: 0, panCamY: 0,
        rightDragMoved: false,
        shift: false,
        inside: true,
        overUI: false,
        overClickable: false
      };

      this.keys = Object.create(null);
      this.grab = null; // { body, lx, ly }
      this.linkStart = null; // { body, lx, ly, wx, wy }

      this.physics.onImpact = (a, b, cx, cy, nx, ny, speed) => this._onPhysicsImpact(a, b, cx, cy, nx, ny, speed);

      this.ui = new D.UIController(this);
      this.currentLocation = 'facility';
      this.applySettings();

      this._bindEvents();
      this.loadLocation('facility', true);

      // Timing loop (120Hz fixed physics + uncapped rAF rendering for 60/120/144/240fps)
      this._lastTime = performance.now();
      this._accumulator = 0;
      this._fpsFrames = 0;
      this._fpsTimer = 0;

      requestAnimationFrame((t) => this._loop(t));
    }

    screenToWorld(sx, sy) {
      return {
        x: (sx - this.renderer.viewW * 0.5) / this.camera.zoom + this.camera.x,
        y: (sy - this.renderer.viewH * 0.5) / this.camera.zoom + this.camera.y
      };
    }

    applySettings() {
      this.audio.updateVolumes();
      document.body.classList.toggle('native-cursor', !D.SETTINGS.customCursor);
    }

    addShake(amount) {
      const mult = D.SETTINGS ? D.SETTINGS.screenShake : 0.45;
      if (mult <= 0) return;
      this.shake = Math.min(20 * mult, this.shake + amount * mult);
    }

    triggerHitstop(seconds) {
      const mult = D.SETTINGS ? D.SETTINGS.hitstop : 0.6;
      if (mult <= 0) return;
      this.hitstop = Math.max(this.hitstop, seconds * mult);
    }

    spawnRagdoll(type, x, y) {
      if (this.ragdolls.length >= CFG.MAX_RAGDOLLS) {
        const old = this.ragdolls.shift();
        if (old) old.remove();
      }
      // Clamp spawn safely above the floor, inside walls, and above any architectural ledge/stair!
      const arch = D.ARCHETYPES[type] || D.ARCHETYPES.subject;
      const s = arch.scale || 1.0;
      const b = this.physics.bounds;
      const sx = M.clamp(x, b.left + 28 * s, b.right - 28 * s);
      let sy = M.clamp(y, b.top + 54 * s, b.bottom - 74 * s);

      const loc = D.LOCATIONS[this.currentLocation];
      if (loc && loc.blocks) {
        for (const blk of loc.blocks) {
          if (sx + 18 * s > blk.x && sx - 18 * s < blk.x + blk.w) {
            // If feet or body overlap a solid level block, snap cleanly right onto its top surface (or below ceiling)!
            if (sy + 74 * s > blk.y && sy - 46 * s < blk.y + blk.h) {
              if (blk.y <= b.top + 8) {
                sy = Math.max(sy, blk.y + blk.h + 54 * s);
              } else {
                sy = Math.min(sy, blk.y - 74 * s);
              }
            }
          }
        }
      }
      sy = M.clamp(sy, b.top + 54 * s, b.bottom - 74 * s);
      const npc = new D.Ragdoll(this, sx, sy, type);
      this.ragdolls.push(npc);
      return npc;
    }

    spawnProp(kind, x, y, opts = {}) {
      if (this.props.length >= CFG.MAX_PROPS) {
        const old = this.props.shift();
        if (old) old.remove();
      }
      // Clamp prop safely inside chamber bounds and out of solid level blocks
      const def = D.PROP_DEFS[kind] || D.PROP_DEFS.crate;
      const padX = (def.shape === 'circle' ? def.r : def.hw) + 2;
      const padY = (def.shape === 'circle' ? def.r : def.hh) + 2;
      const b = this.physics.bounds;
      const sx = M.clamp(x, b.left + padX, b.right - padX);
      let sy = M.clamp(y, b.top + padY, b.bottom - padY);

      const loc = D.LOCATIONS[this.currentLocation];
      if (loc && loc.blocks && kind !== 'c4') {
        for (const blk of loc.blocks) {
          if (sx + padX > blk.x && sx - padX < blk.x + blk.w && sy + padY > blk.y && sy - padY < blk.y + blk.h) {
            if (blk.y <= b.top + 8) sy = Math.max(sy, blk.y + blk.h + padY);
            else sy = Math.min(sy, blk.y - padY);
          }
        }
      }
      const prop = new D.Prop(this, kind, sx, sy, opts);
      this.props.push(prop);
      return prop;
    }

    cycleTimeScale(stepToSlowOnly = false) {
      if (stepToSlowOnly) {
        this.timeScaleIdx = this.timeScaleIdx === 0 ? 2 : 0;
      } else {
        this.timeScaleIdx = (this.timeScaleIdx + 1) % CFG.TIME_SCALES.length;
      }
      this.timeScale = CFG.TIME_SCALES[this.timeScaleIdx].value;
      this.audio.setTimeScale(this.timeScale);
      this.audio.playClick(this.timeScaleIdx === 0 ? 680 : 380);
      this.ui.syncStatus();
    }

    togglePause() {
      this.paused = !this.paused;
      this.audio.playClick(this.paused ? 320 : 620);
      this.ui.syncStatus();
    }

    cycleGravity() {
      this.gravityIdx = (this.gravityIdx + 1) % CFG.GRAVITY_PRESETS.length;
      this.physics.gravityY = CFG.GRAVITY_PRESETS[this.gravityIdx].value;
      this.audio.playClick(540);
      this.ui.syncStatus();
    }

    cleanGore() {
      this.decals.clear();
      this.fluids.clear();
      this.particles.clear();
      this.heldWeaponBlood = 0;
      for (const npc of this.ragdolls) {
        for (const p of npc.partList) {
          p.bloodCoat = 0;
        }
      }
      for (const prop of this.props) {
        prop.bloodiness = 0;
      }
    }

    clearAll() {
      this.grab = null;
      this.linkStart = null;
      for (const n of this.ragdolls) n.remove();
      for (const p of this.props) p.remove();
      this.ragdolls.length = 0;
      this.props.length = 0;
      // Clear dynamic objects while preserving the active location's architecture!
      this.physics.clearDynamic();
      this.decals.clear();
      this.particles.clear();
      this.fluids.clear();
    }

    detonateAllC4() {
      let triggered = false;
      for (const p of [...this.props]) {
        if (!p.dead && p.kind === 'c4') {
          p.detonate();
          triggered = true;
        }
      }
      if (!triggered) {
        // Also ignite thrusters if no C4 present
        for (const p of this.props) {
          if (!p.dead && p.kind === 'thruster') p.toggle();
        }
      }
    }

    loadLocation(locId, initialBoot = false) {
      const loc = D.LOCATIONS[locId] || D.LOCATIONS.facility;
      this.currentLocation = loc.id;

      // Full reset including old static level blocks
      this.grab = null;
      this.linkStart = null;
      for (const n of this.ragdolls) n.remove();
      for (const p of this.props) p.remove();
      this.ragdolls.length = 0;
      this.props.length = 0;
      this.physics.clear();
      this.decals.clear();
      this.particles.clear();
      this.fluids.clear();

      // Build real static physics colliders for this location's architecture!
      for (const blk of loc.blocks) {
        this.physics.addBody({
          shape: 'box',
          x: blk.x + blk.w * 0.5,
          y: blk.y + blk.h * 0.5,
          hw: blk.w * 0.5,
          hh: blk.h * 0.5,
          mass: 0,
          isStatic: true,
          isLevelBlock: true,
          restitution: 0.12,
          friction: 0.78,
          material: blk.style === 'steel' ? 'metal' : 'concrete',
          category: CFG.CAT.WORLD,
          mask: 0xffff
        });
      }

      this.fluids.rebuildLevelMask(loc.blocks);
      this.renderer.setLocation(loc);

      this.camera.x = loc.camX;
      this.camera.y = loc.camY;
      this.camera.zoom = loc.zoom || 1.45;
      this.camera.targetZoom = loc.zoom || 1.45;

      // Only spawn a calm starter Subject on initial page load so switching locations always gives a clean empty room!
      if (initialBoot) {
        this.spawnRagdoll('subject', loc.camX, this.physics.bounds.bottom - 95);
      }

      this.ui.syncStatus();
    }

    _onPhysicsImpact(a, b, cx, cy, nx, ny, speed) {
      // Forward to prop custom behaviors (mines, bounce pads, spikes, knives, anvils, crates, barrels)
      if (a.owner && a.owner.isProp) a.owner.onImpact(b, cx, cy, nx, ny, speed);
      if (b && b.owner && b.owner.isProp) b.owner.onImpact(a, cx, cy, -nx, -ny, speed);

      // High-velocity impact trauma on ragdolls (normal falls safe; scaled by Fall Damage option!)
      const applyRagdollImpact = (limbBody, otherBody, dirNx, dirNy) => {
        if (!limbBody.owner || !limbBody.owner.isRagdoll || !limbBody.limb) return;
        const npc = limbBody.owner;
        if (npc.spawnGrace > 0) return;
        const fallScale = D.SETTINGS ? D.SETTINGS.fallDamage : 0.5;
        if (fallScale <= 0 || speed < 640) return;
        const limb = limbBody.limb;
        const otherMass = otherBody ? (otherBody.invMass === 0 ? 12 : otherBody.mass) : 10;
        const energy = speed * Math.min(2.2, 0.55 + otherMass * 0.12);

        if (energy > 960) {
          const dmg = (energy - 880) * 0.13 * fallScale;
          npc.damageLimb(limb, dmg, { kind: 'blunt', x: cx, y: cy, nx: dirNx, ny: dirNy });
          if (speed > 1220 && limb.name === 'head' && otherMass >= 8 && fallScale >= 0.4) {
            npc.popHead(dirNx, dirNy);
          }
          if (speed > 760) this.addShake(Math.min(5, speed * 0.004));
        }
      };

      applyRagdollImpact(a, b, nx, ny);
      if (b) applyRagdollImpact(b, a, -nx, -ny);

      // Skip clang/spark spam for sticky C4 packs
      const isC4 = (a.owner && a.owner.kind === 'c4') || (b && b.owner && b.owner.kind === 'c4');
      if (isC4) return;

      // Material sparks & realistic surface impact dust clouds!
      if (speed > 340 && (a.material === 'metal' || (b && b.material === 'metal'))) {
        this.particles.burstSparks(cx, cy, Math.min(12, (speed / 80) | 0), nx, ny, '#ffd978');
      }
      const heavyHit = (a.mass >= 4 || (b && b.mass >= 4) || speed > 520);
      if (speed > 260 && heavyHit && (!b || b.isLevelBlock || b.material === 'concrete' || a.material === 'concrete')) {
        const dustN = Math.min(10, Math.max(3, ((speed - 200) / 85) | 0));
        this.particles.burstDust(cx, cy, dustN, nx, ny, a.material === 'wood' ? '#b58d63' : null, Math.min(170, speed * 0.25));
      }

      // Impact audio
      if (speed > 225) {
        this.audio.playImpact(speed, a.material, b ? b.material : 'concrete');
      }
    }

    _bindEvents() {
      window.addEventListener('resize', () => this.renderer.resize());

      // Global pointer tracking for zero-lag custom retro cursor over BOTH canvas and HUD
      window.addEventListener('pointermove', (e) => {
        this.mouse.inside = true;
        this.mouse.sx = e.clientX;
        this.mouse.sy = e.clientY;
        this.mouse.shift = e.shiftKey;
        this.mouse.overUI = e.target !== this.canvas;
        this.mouse.overClickable = !!(e.target && e.target.closest && e.target.closest('button, a, input'));
      });

      document.documentElement.addEventListener('pointerleave', () => {
        this.mouse.inside = false;
      });
      window.addEventListener('blur', () => {
        this.mouse.inside = false;
      });

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      this.canvas.addEventListener('pointerdown', (e) => {
        this.audio.unlock();
        this.canvas.setPointerCapture(e.pointerId);
        this.mouse.inside = true;
        this.mouse.overUI = false;
        this.mouse.button = e.button;
        this.mouse.sx = e.clientX;
        this.mouse.sy = e.clientY;
        this.mouse.shift = e.shiftKey;
        const w = this.screenToWorld(e.clientX, e.clientY);
        this.mouse.wx = w.x;
        this.mouse.wy = w.y;
        this.mouse.prevWx = w.x;
        this.mouse.prevWy = w.y;

        if (e.button === 1) {
          // Middle mouse pan
          this.mouse.panning = true;
          this.mouse.panStartSx = e.clientX;
          this.mouse.panStartSy = e.clientY;
          this.mouse.panCamX = this.camera.x;
          this.mouse.panCamY = this.camera.y;
          return;
        }

        if (e.button === 2) {
          // Right click: drag empty space to pan, or click entity for context menu
          this.mouse.panning = true;
          this.mouse.rightDragMoved = false;
          this.mouse.panStartSx = e.clientX;
          this.mouse.panStartSy = e.clientY;
          this.mouse.panCamX = this.camera.x;
          this.mouse.panCamY = this.camera.y;
          return;
        }

        if (e.button === 0) {
          this.mouse.down = true;
          this.mouse.button = 0;
          this._onLeftDown(w.x, w.y, e.shiftKey);
        }
      });

      this.canvas.addEventListener('pointermove', (e) => {
        this.mouse.sx = e.clientX;
        this.mouse.sy = e.clientY;
        this.mouse.shift = e.shiftKey;

        if (this.mouse.panning) {
          const dx = e.clientX - this.mouse.panStartSx;
          const dy = e.clientY - this.mouse.panStartSy;
          if (Math.hypot(dx, dy) > 5) this.mouse.rightDragMoved = true;
          this.camera.x = M.clamp(this.mouse.panCamX - dx / this.camera.zoom, 120, CFG.WORLD_W - 120);
          this.camera.y = M.clamp(this.mouse.panCamY - dy / this.camera.zoom, 100, CFG.WORLD_H - 100);
        }

        const w = this.screenToWorld(e.clientX, e.clientY);
        this.mouse.wx = w.x;
        this.mouse.wy = w.y;
      });

      this.canvas.addEventListener('pointerup', (e) => {
        if (e.button === 1 || e.button === 2) {
          const wasRightClick = e.button === 2 && !this.mouse.rightDragMoved;
          this.mouse.panning = false;
          if (wasRightClick) {
            const w = this.screenToWorld(e.clientX, e.clientY);
            const hit = this.physics.queryPoint(w.x, w.y, 10);
            if (hit) {
              this.ui.showContextMenu(e.clientX, e.clientY, hit);
            }
          }
          return;
        }

        if (e.button === 0) {
          this.mouse.down = false;
          this._onLeftUp();
        }
      });

      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.camera.targetZoom = M.clamp(this.camera.targetZoom * factor, 0.55, 3.0);
      }, { passive: false });

      window.addEventListener('keydown', (e) => {
        this.audio.unlock();
        const code = e.code;
        this.keys[code] = true;

        if (code === 'Space') {
          e.preventDefault();
          this.cycleTimeScale(!e.shiftKey);
        } else if (code === 'KeyP') {
          this.togglePause();
        } else if (code === 'KeyV') {
          this.cycleGravity();
        } else if (code === 'KeyC') {
          this.cleanGore();
        } else if (code === 'KeyM') {
          this.audio.setMuted(!this.audio.muted);
          this.ui.syncStatus();
        } else if (code === 'KeyH' || code === 'Tab') {
          e.preventDefault();
          this.ui.toggleHud();
        } else if (code === 'KeyG') {
          this.detonateAllC4();
        } else if (code === 'KeyE') {
          const hit = (this.grab && this.grab.body) || this.physics.queryPoint(this.mouse.wx, this.mouse.wy, 12);
          if (hit && hit.owner && hit.owner.isProp) {
            hit.owner.toggle();
          } else {
            // Toggle all thrusters
            for (const p of this.props) {
              if (!p.dead && p.kind === 'thruster') p.toggle();
            }
          }
        } else if (code === 'KeyF') {
          const target = (this.grab && this.grab.body) || this.physics.queryPoint(this.mouse.wx, this.mouse.wy, 10);
          if (target) {
            if (e.shiftKey && target.owner && target.owner.isRagdoll) {
              target.owner.setFrozen(!target.frozen);
            } else {
              target.setFrozen(!target.frozen);
            }
            this.audio.playClick(target.frozen ? 840 : 480);
          }
        } else if (code === 'KeyR') {
          if (this.grab && this.grab.body) {
            this.grab.body.angle = M.wrapAngle(this.grab.body.angle + Math.PI * 0.25);
            this.grab.body.angVel = 0;
          } else if (this.activeTool.startsWith('gun_') || this.activeTool.startsWith('melee_') || this.activeTool === 'liq_flame') {
            this.weaponFacing = -this.weaponFacing;
          } else {
            this.placeAngle = M.wrapAngle(this.placeAngle + Math.PI * 0.25);
          }
          this.audio.playClick(620);
        } else if (code === 'Delete' || code === 'Backspace') {
          const target = this.physics.queryPoint(this.mouse.wx, this.mouse.wy, 8);
          if (target && !e.shiftKey) {
            if (target.owner) target.owner.remove();
            this.audio.playClick(300);
          } else {
            this.clearAll();
          }
        } else if (code === 'KeyO') {
          this.ui.toggleOptions();
        } else if (code === 'Escape') {
          this.ui.closeDrawer();
          this.ui.closeScenePopover();
          this.ui.closeOptions();
          this.ui.hideContextMenu();
          this.linkStart = null;
        } else if (code === 'Digit0') {
          const loc = D.LOCATIONS[this.currentLocation] || D.LOCATIONS.facility;
          this.camera.x = loc.camX;
          this.camera.y = loc.camY;
          this.camera.targetZoom = loc.zoom || 1.45;
        } else if (code === 'Digit1') this.ui.selectTool('grab');
        else if (code === 'Digit2') this.ui.selectTool('npc_subject');
        else if (code === 'Digit3') this.ui.selectTool('gun_pistol');
        else if (code === 'Digit4') this.ui.selectTool('melee_katana');
        else if (code === 'Digit5') this.ui.selectTool('liq_acid');
        else if (code === 'Digit6') this.ui.selectTool('prop_barrel');
        else if (code === 'Digit7') this.ui.selectTool('god_blackhole');
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });
    }

    _onLeftDown(wx, wy, shiftHeld) {
      const tool = this.activeTool;

      if (tool === 'grab') {
        const hit = this.physics.queryPoint(wx, wy, 10);
        if (hit) {
          const loc = hit.worldToLocal(wx, wy);
          this.grab = { body: hit, lx: loc.x, ly: loc.y };
        }
        return;
      }

      if (tool === 'rope' || tool === 'rod' || tool === 'wire') {
        const hit = this.physics.queryPoint(wx, wy, 10);
        if (hit) {
          const loc = hit.worldToLocal(wx, wy);
          this.linkStart = { body: hit, lx: loc.x, ly: loc.y, wx, wy };
        } else {
          this.linkStart = { body: null, lx: wx, ly: wy, wx, wy };
        }
        return;
      }

      if (tool === 'activate') {
        const hit = this.physics.queryPoint(wx, wy, 14);
        if (hit && hit.owner && hit.owner.isProp) {
          hit.owner.toggle();
        }
        return;
      }

      if (tool === 'erase') {
        const hit = this.physics.queryPoint(wx, wy, 10);
        if (hit && hit.owner) {
          hit.owner.remove();
          this.audio.playClick(300);
          return;
        }
        // Check links near cursor
        for (const l of this.physics.links) {
          const pA = l.bodyA ? l.bodyA.localToWorld(l.ax, l.ay) : { x: l.ax, y: l.ay };
          const pB = l.bodyB ? l.bodyB.localToWorld(l.bx, l.by) : { x: l.bx, y: l.by };
          if (M.pointToSegDistSq(wx, wy, pA.x, pA.y, pB.x, pB.y) < 225) {
            l.broken = true;
            this.audio.playClick(300);
            break;
          }
        }
        return;
      }

      if (tool.startsWith('npc_')) {
        const npcType = tool.slice(4);
        this.spawnRagdoll(npcType, wx, wy);
        this.audio.playClick(540);
        return;
      }

      if (tool.startsWith('prop_')) {
        const propKind = tool.slice(5);
        const host = propKind === 'thruster' ? this.physics.queryPoint(wx, wy, 6) : null;
        const prop = this.spawnProp(propKind, wx, wy, {
          angle: this.placeAngle,
          active: propKind === 'saw' || propKind === 'turret' || (propKind === 'thruster' && shiftHeld)
        });
        if (propKind === 'thruster' && host && host !== prop.body) {
          const loc = host.worldToLocal(wx, wy);
          this.physics.addWeld({ bodyA: host, bodyB: prop.body, ax: loc.x, ay: loc.y, bx: 0, by: 0, breakForce: 4000, tag: 'thruster' });
        }
        this.audio.playClick(500);
        return;
      }

      if (tool === 'exp_grenade') {
        this.spawnProp('grenade', wx, wy, { vx: this.mouse.vx * 0.4, vy: this.mouse.vy * 0.4 - 160 });
        this.audio.playClick(620);
        return;
      }

      if (tool === 'exp_c4') {
        // Ignore existing C4 packs as weld hosts so placing many C4s close together NEVER glitches or spams noise!
        const host = this.physics.queryPoint(wx, wy, 6, b => !(b.owner && b.owner.kind === 'c4'));
        const prop = this.spawnProp('c4', wx, wy, { angle: this.placeAngle });
        // Sticky C4 does not collide with neighboring C4s or limbs/props once placed
        prop.body.category = CFG.CAT.WEAPON_HELD;
        prop.body.mask = CFG.CAT.WORLD;
        if (host && host !== prop.body) {
          const loc = host.worldToLocal(wx, wy);
          this.physics.addWeld({ bodyA: host, bodyB: prop.body, ax: loc.x, ay: loc.y, bx: 0, by: 0, breakForce: 3200, tag: 'c4' });
        } else {
          // Stick cleanly to back wall
          prop.body.setFrozen(true);
        }
        this.audio.playClick(820);
        return;
      }

      if (tool === 'exp_mine') {
        this.spawnProp('mine', wx, wy, { active: true });
        this.audio.playClick(760);
        return;
      }

      if (tool === 'exp_nuke') {
        this.spawnProp('nuke', wx, wy);
        this.audio.playClick(420);
        return;
      }

      if (tool.startsWith('gun_')) {
        this.weapons.firePlayerGun(tool, wx, wy, shiftHeld);
        return;
      }

      if (tool === 'melee_knife' && shiftHeld) {
        this.spawnProp('knife', wx, wy, { angle: this.placeAngle });
        return;
      }

      if (tool.startsWith('god_')) {
        this.weapons.handleGodClick(tool, wx, wy);
      }
    }

    _onLeftUp() {
      if (this.grab) {
        this.grab = null;
      }

      if (this.linkStart) {
        const s = this.linkStart;
        const wx = this.mouse.wx;
        const wy = this.mouse.wy;
        const pA = s.body ? s.body.localToWorld(s.lx, s.ly) : { x: s.wx, y: s.wy };
        const dist = M.dist(pA.x, pA.y, wx, wy);
        if (dist > 14) {
          const hitB = this.physics.queryPoint(wx, wy, 10);
          if (hitB !== s.body || !s.body) {
            const locB = hitB ? hitB.worldToLocal(wx, wy) : { x: wx, y: wy };
            this.physics.addLink({
              type: this.activeTool,
              bodyA: s.body,
              bodyB: hitB || null,
              ax: s.lx, ay: s.ly,
              bx: locB.x, by: locB.y,
              length: dist
            });
            this.audio.playClick(680);
          }
        }
        this.linkStart = null;
      }

      if (this.weapons.blackHole) {
        this.weapons.releaseBlackHole();
      }
    }

    _updateCameraAndHoldTools(realDt, simDt) {
      // Smooth zoom interpolation
      this.camera.zoom = M.lerp(this.camera.zoom, this.camera.targetZoom, Math.min(1, realDt * 12));

      // WASD / Arrow smooth pan
      const panSpeed = 760 / this.camera.zoom;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) this.camera.x -= panSpeed * realDt;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) this.camera.x += panSpeed * realDt;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) this.camera.y -= panSpeed * realDt;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) this.camera.y += panSpeed * realDt;

      this.camera.x = M.clamp(this.camera.x, 120, CFG.WORLD_W - 120);
      this.camera.y = M.clamp(this.camera.y, 100, CFG.WORLD_H - 100);

      // Update world mouse velocity
      const w = this.screenToWorld(this.mouse.sx, this.mouse.sy);
      this.mouse.vx = (w.x - this.mouse.prevWx) / Math.max(realDt, 0.004);
      this.mouse.vy = (w.y - this.mouse.prevWy) / Math.max(realDt, 0.004);
      this.mouse.wx = w.x;
      this.mouse.wy = w.y;

      // Held continuous tools
      if (this.mouse.down && !this.mouse.panning) {
        const t = this.activeTool;
        if (t === 'gun_smg' || t === 'gun_minigun') {
          this.weapons.firePlayerGun(t, w.x, w.y, false);
        } else if (t.startsWith('melee_')) {
          this.weapons.handleMelee(t, this.mouse.prevWx, this.mouse.prevWy, w.x, w.y, realDt);
        } else if (t.startsWith('liq_')) {
          this.weapons.handleLiquid(t, w.x, w.y, simDt > 0 ? simDt : realDt);
        } else if (t.startsWith('god_')) {
          this.weapons.handleGodHold(t, w.x, w.y, simDt > 0 ? simDt : realDt);
        }
      }

      this.mouse.prevWx = w.x;
      this.mouse.prevWy = w.y;
    }

    _stepSimulation(dt) {
      // Grab spring force (snappy People Playground feel!)
      if (this.grab && this.grab.body && !this.grab.body.dead) {
        const b = this.grab.body;
        if (b.frozen) {
          b.x = this.mouse.wx;
          b.y = this.mouse.wy;
          b.updateCache();
        } else if (b.invMass > 0) {
          const pt = b.localToWorld(this.grab.lx, this.grab.ly);
          const dx = this.mouse.wx - pt.x;
          const dy = this.mouse.wy - pt.y;
          const rX = pt.x - b.x;
          const rY = pt.y - b.y;
          const vX = b.vx - b.angVel * rY;
          const vY = b.vy + b.angVel * rX;

          const stiff = 210 * b.mass;
          const damp = 18 * b.mass;
          const fx = M.clamp(dx * stiff - vX * damp, -24000, 24000);
          const fy = M.clamp(dy * stiff - vY * damp, -24000, 24000);
          b.applyImpulse(fx * dt, fy * dt, rX * 0.65, rY * 0.65);
        }
      }

      // Live shock wires periodically zap connected bodies!
      for (const l of this.physics.links) {
        if (l.broken || l.type !== 'wire') continue;
        l.shockTimer += dt;
        if (l.shockTimer > 0.35) {
          l.shockTimer = 0;
          for (const b of [l.bodyA, l.bodyB]) {
            if (b && b.owner && b.owner.isRagdoll) b.owner.electrocute(0.65);
          }
        }
      }

      this.ai.update(dt);
      this.physics.step(dt);

      for (let i = 0; i < this.ragdolls.length; i++) {
        if (!this.ragdolls[i].dead) this.ragdolls[i].update(dt);
      }
      for (let i = 0; i < this.props.length; i++) {
        if (!this.props[i].dead) this.props[i].update(dt);
      }

      this.fluids.update(dt);
      this.particles.update(dt, this.physics.gravityY, this.physics.bounds, this.audio, this.fluids);
      this.decals.update(dt);

      // Periodic entity cleanup
      this.physics.cleanup();
      if (this.ragdolls.some(r => r.dead)) {
        this.ragdolls = this.ragdolls.filter(r => !r.dead);
      }
      if (this.props.some(p => p.dead)) {
        this.props = this.props.filter(p => !p.dead);
      }
    }

    _loop(now) {
      const realDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0.001, (now - this._lastTime) / 1000));
      this._lastTime = now;

      // FPS counter
      this._fpsFrames++;
      this._fpsTimer += realDt;
      if (this._fpsTimer >= 0.4) {
        const fps = Math.round(this._fpsFrames / this._fpsTimer);
        this.ui.setFps(fps);
        this._fpsFrames = 0;
        this._fpsTimer = 0;
      }

      // Decay screen shake, flash, cursor recoil & hitstop
      if (this.shake > 0) this.shake = Math.max(0, this.shake - realDt * 42);
      if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - realDt * 2.6);
      if (this.cursorRecoil > 0) this.cursorRecoil = Math.max(0, this.cursorRecoil - realDt * 45);
      this.hoverBody = (!this.mouse.overUI && this.activeTool === 'grab' && !this.grab)
        ? this.physics.queryPoint(this.mouse.wx, this.mouse.wy, 10)
        : null;
      this.audio.update(realDt);
      this.weapons.update(realDt);

      let simDt = 0;
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - realDt);
      } else if (!this.paused) {
        simDt = realDt * this.timeScale;
      }

      this._updateCameraAndHoldTools(realDt, simDt);

      if (simDt > 0) {
        this._accumulator += simDt;
        const step = CFG.FIXED_DT;
        let substeps = 0;
        while (this._accumulator >= step && substeps < 5) {
          this._stepSimulation(step);
          this._accumulator -= step;
          substeps++;
        }
        if (substeps === 5) this._accumulator = 0;
      }

      this.renderer.render(realDt);
      requestAnimationFrame((t) => this._loop(t));
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    D.game = new DinkerGame();
  });
})(window.Dinker);
