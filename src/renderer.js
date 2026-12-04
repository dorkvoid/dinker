window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  // Snap coordinate to crisp 2px pixel-art grid
  function snap2(v) {
    return (Math.round(v * 0.5) * 2) | 0;
  }

  // Draw a crisp stepped pixel-art circle outline (no smooth anti-aliased ctx.arc!)
  function drawPixelRing(ctx, cx, cy, radius, pxSize, color) {
    ctx.fillStyle = color;
    const steps = Math.max(12, Math.min(72, (radius * 0.9) | 0));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = snap2(cx + Math.cos(a) * radius);
      const y = snap2(cy + Math.sin(a) * radius);
      ctx.fillRect(x, y, pxSize, pxSize);
    }
  }

  // Draw a crisp stepped pixel-art line (Bresenham-style on 2px grid)
  function drawPixelLine(ctx, x1, y1, x2, y2, thickness, color) {
    ctx.fillStyle = color;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(2, thickness);
    const count = Math.max(1, Math.ceil(dist / step));
    const half = thickness * 0.5;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const px = snap2(x1 + dx * t - half);
      const py = snap2(y1 + dy * t - half);
      ctx.fillRect(px, py, thickness, thickness);
    }
  }

  class Renderer {
    constructor(game, canvas) {
      this.game = game;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.cursorCanvas = document.getElementById('cursor-canvas');
      this.cursorCtx = this.cursorCanvas ? this.cursorCanvas.getContext('2d') : null;
      this.dpr = 1;
      this.viewW = 1280;
      this.viewH = 720;

      D.Sprites.init();

      // Pixel dust motes drifting in facility light shafts
      this.dust = [];
      for (let i = 0; i < 65; i++) {
        this.dust.push({
          x: M.rand(CFG.WALL_THICKNESS, CFG.WORLD_W - CFG.WALL_THICKNESS),
          y: M.rand(CFG.WALL_THICKNESS, CFG.WORLD_H - CFG.WALL_THICKNESS),
          vx: M.rand(-6, 6),
          vy: M.rand(3, 11),
          sz: Math.random() < 0.35 ? 2 : 2,
          a: M.rand(0.12, 0.32)
        });
      }

      // Pre-render pure pixel-art dark industrial facility backdrop (NO text!)
      this.location = D.LOCATIONS.facility;
      this.bgCanvas = this._buildFacilityBackdrop(this.location);
      this.resize();
    }

    setLocation(loc) {
      this.location = loc || D.LOCATIONS.facility;
      this.bgCanvas = this._buildFacilityBackdrop(this.location);
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.viewW = window.innerWidth;
      this.viewH = window.innerHeight;
      this.canvas.width = (this.viewW * this.dpr) | 0;
      this.canvas.height = (this.viewH * this.dpr) | 0;
      if (this.cursorCanvas) {
        this.cursorCanvas.width = (this.viewW * this.dpr) | 0;
        this.cursorCanvas.height = (this.viewH * this.dpr) | 0;
      }
    }

    _buildFacilityBackdrop(loc) {
      // Simplified, clean People Playground-style dark architectural location (half-res 2x crisp pixels, ZERO text!)
      const S = 0.5;
      const W = (CFG.WORLD_W * S) | 0;
      const H = (CFG.WORLD_H * S) | 0;
      const T = (CFG.WALL_THICKNESS * S) | 0;
      const tile = (CFG.TILE_SIZE * S) | 0;
      const th = (loc && loc.theme) || D.LOCATIONS.facility.theme;

      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;

      // Clean matte backdrop
      g.fillStyle = th.bg;
      g.fillRect(0, 0, W, H);

      // Minimalist clean tiled grid panels
      for (let y = T; y < H - T; y += tile) {
        for (let x = T; x < W - T; x += tile) {
          const checker = (((x / tile) | 0) + ((y / tile) | 0)) & 1;
          g.fillStyle = checker ? th.tileA : th.tileB;
          g.fillRect(x, y, tile, tile);

          g.fillStyle = th.seam;
          g.fillRect(x, y + tile - 1, tile, 1);
          g.fillRect(x + tile - 1, y, 1, tile);
        }
      }

      // Simple vertical structural seams
      for (let x = T + 160; x < W - T; x += 320) {
        g.fillStyle = th.column;
        g.fillRect(x - 4, T, 8, H - T * 2);
        g.fillStyle = th.colHi;
        g.fillRect(x - 4, T, 1, H - T * 2);
      }

      // Soft stepped overhead light shafts
      for (let lx = T + 120; lx < W - T - 60; lx += 240) {
        g.fillStyle = th.light;
        for (let y = T + 5; y < H - T; y += 4) {
          const t = (y - T) / (H - T * 2);
          const hw = (18 + t * 88) | 0;
          g.fillRect(lx - hw, y, hw * 2, 4);
        }
      }

      // Solid outer walls & floor
      g.fillStyle = th.wall;
      g.fillRect(0, 0, W, T);
      g.fillRect(0, H - T, W, T);
      g.fillRect(0, 0, T, H);
      g.fillRect(W - T, 0, T, H);

      // Clean floor deck + simple hazard trim
      g.fillStyle = th.floor;
      g.fillRect(T, H - T, W - T * 2, 4);
      g.fillStyle = th.floorHi;
      g.fillRect(T, H - T, W - T * 2, 1);
      for (let x = T; x < W - T; x++) {
        for (let y = 0; y < 3; y++) {
          const stripe = (((x + y) / 6) | 0) & 1;
          g.fillStyle = stripe ? th.hazardA : th.hazardB;
          g.fillRect(x, H - T + 4 + y, 1, 1);
        }
      }

      // Clean chamber inner outline
      g.fillStyle = th.border;
      g.fillRect(T - 1, T - 1, W - T * 2 + 2, 1);
      g.fillRect(T - 1, T - 1, 1, H - T * 2 + 2);
      g.fillRect(W - T, T - 1, 1, H - T * 2 + 2);

      // Minimal pixel ceiling light strips
      for (let lx = T + 120; lx < W - T - 60; lx += 240) {
        g.fillStyle = th.floor;
        g.fillRect(lx - 18, T, 36, 4);
        g.fillStyle = th.lamp;
        g.fillRect(lx - 15, T + 2, 30, 2);
      }

      // Render static architectural blocks (pits, stairs, steel catwalks, tank walls, bunker bulkheads!)
      const blocks = (loc && loc.blocks) || [];
      for (let i = 0; i < blocks.length; i++) {
        const blk = blocks[i];
        const bx = (blk.x * S) | 0;
        const by = (blk.y * S) | 0;
        const bw = (blk.w * S) | 0;
        const bh = (blk.h * S) | 0;

        if (blk.style === 'steel') {
          g.fillStyle = '#090c10';
          g.fillRect(bx, by, bw, bh);
          g.fillStyle = th.floor;
          g.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
          g.fillStyle = th.floorHi;
          g.fillRect(bx + 1, by + 1, bw - 2, 2);
          g.fillStyle = th.seam;
          if (bw > bh) g.fillRect(bx + 2, by + (bh >> 1), bw - 4, 1);
          else g.fillRect(bx + (bw >> 1), by + 2, 1, bh - 4);
        } else {
          g.fillStyle = th.wall;
          g.fillRect(bx, by, bw, bh);
          g.fillStyle = th.seam;
          for (let sx = bx + tile; sx < bx + bw; sx += tile) {
            g.fillRect(sx, by + 4, 1, bh - 4);
          }
          for (let sy = by + tile; sy < by + bh; sy += tile) {
            g.fillRect(bx + 1, sy, bw - 2, 1);
          }
          // Walkable steel top deck trim along upper surface (skip flush ceiling slabs)
          if (by > T + 2) {
            g.fillStyle = th.floor;
            g.fillRect(bx, by, bw, 4);
            g.fillStyle = th.floorHi;
            g.fillRect(bx, by, bw, 1);
          }
          g.fillStyle = th.border;
          g.fillRect(bx, by, 1, bh);
          g.fillRect(bx + bw - 1, by, 1, bh);
          g.fillRect(bx, by + bh - 1, bw, 1);
        }
      }

      return c;
    }

    updateDust(dt) {
      const { left, right, top, bottom } = this.game.physics.bounds;
      for (let i = 0; i < this.dust.length; i++) {
        const d = this.dust[i];
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y > bottom) d.y = top + 4;
        if (d.x < left) d.x = right - 4;
        if (d.x > right) d.x = left + 4;
      }
    }

    render(dt) {
      this.updateDust(dt);

      const ctx = this.ctx;
      const cam = this.game.camera;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.imageSmoothingEnabled = false;

      // Outer void backdrop
      ctx.fillStyle = '#080a0e';
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      // Apply camera transform + quantized pixel screen shake
      const shakeX = this.game.shake > 0.1 ? snap2(M.rand(-this.game.shake, this.game.shake)) : 0;
      const shakeY = this.game.shake > 0.1 ? snap2(M.rand(-this.game.shake, this.game.shake)) : 0;
      ctx.save();
      ctx.translate(Math.round(this.viewW * 0.5 + shakeX), Math.round(this.viewH * 0.5 + shakeY));
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-Math.round(cam.x), -Math.round(cam.y));
      ctx.imageSmoothingEnabled = false;

      // 1. Pre-rendered pixel-art facility (scaled 2x crisp nearest-neighbor)
      ctx.drawImage(this.bgCanvas, 0, 0, CFG.WORLD_W, CFG.WORLD_H);

      // 2. Drifting pixel dust motes
      ctx.fillStyle = '#c8ddf5';
      for (let i = 0; i < this.dust.length; i++) {
        const d = this.dust[i];
        ctx.globalAlpha = d.a;
        ctx.fillRect(snap2(d.x), snap2(d.y), 2, 2);
      }
      ctx.globalAlpha = 1;

      // 3. Persistent pixel decals (blood, drips, scorch, acid, bullet holes)
      this.game.decals.draw(ctx);

      // 4. Ropes, steel rods & shock wires (crisp stepped pixels)
      this._drawLinks(ctx);

      // 5. Pixel-art Props & Contraptions
      for (let i = 0; i < this.game.props.length; i++) {
        const prop = this.game.props[i];
        if (!prop.dead) this._drawProp(ctx, prop);
      }

      // 6. Pixel-art Articulated Ragdolls
      for (let i = 0; i < this.game.ragdolls.length; i++) {
        const npc = this.game.ragdolls[i];
        if (!npc.dead) this._drawRagdoll(ctx, npc);
      }

      // 7. Translucent Room-Filling Cellular Liquid (rendered over bodies so submersion looks real!)
      this.game.fluids.draw(ctx);

      // 8. Pixel-art Particles & FX
      this.game.particles.draw(ctx);

      // 9. Active weapons / god powers / grab tether / slash trails
      this._drawActiveTools(ctx);

      ctx.restore(); // End world space

      // 10. Crisp screen-space feedback (slow-mo edge tint, explosion flash)
      this._drawScreenEffects(ctx);

      ctx.restore();

      // 11. Top-layer custom reactive retro pixel cursor
      this._drawCustomCursor();
    }

    _drawCustomCursor() {
      const cctx = this.cursorCtx;
      if (!cctx) return;

      cctx.setTransform(1, 0, 0, 1, 0, 0);
      cctx.clearRect(0, 0, this.cursorCanvas.width, this.cursorCanvas.height);

      const game = this.game;
      const mouse = game.mouse;
      if (!mouse.inside || !D.SETTINGS.customCursor) return;

      const C = D.Sprites.cursors;
      if (!C) return;

      const sx = Math.round(mouse.sx);
      const sy = Math.round(mouse.sy);
      const now = performance.now() * 0.001;
      const SCALE = 2; // 16x16 pixel sprite -> crisp 32x32 retro cursor

      cctx.save();
      cctx.scale(this.dpr, this.dpr);
      cctx.imageSmoothingEnabled = false;

      const blit = (spr, ox = 0, oy = 0, rot = 0) => {
        cctx.save();
        cctx.translate(sx + ox, sy + oy);
        if (rot !== 0) cctx.rotate(rot);
        cctx.drawImage(
          spr.canvas,
          -spr.hx * SCALE,
          -spr.hy * SCALE,
          spr.w * SCALE,
          spr.h * SCALE
        );
        cctx.restore();
      };

      // 1. Over HUD / Context Menu -> retro arrow or pointing hand
      if (mouse.overUI && !mouse.panning && !game.grab) {
        blit(mouse.overClickable ? C.point : C.arrow);
        cctx.restore();
        return;
      }

      // 2. Actively panning camera -> 4-way retro pan arrows
      if (mouse.panning && (mouse.rightDragMoved || mouse.button === 1)) {
        blit(C.pan);
        cctx.restore();
        return;
      }

      const tool = game.activeTool;

      // 3. GRAB tool -> open hand / ready hover hand / clenched fist
      if (tool === 'grab') {
        if (game.grab && game.grab.body) {
          blit(C.hand_grab);
        } else if (game.hoverBody) {
          blit(C.hand_hover);
        } else {
          blit(C.hand_open);
        }
        cctx.restore();
        return;
      }

      // 4. FIREARMS -> ACTUALLY HOLD THE PIXEL-ART GUN ON YOUR MOUSE (with live recoil & barrel aim pip!)
      if (tool.startsWith('gun_')) {
        const S = D.Sprites.props;
        const spr = S[tool] || S.gun_pistol;
        const dir = game.weaponFacing || 1;
        const recoil = game.cursorRecoil || 0;
        const w = spr.width * SCALE;
        const h = spr.height * SCALE;

        cctx.save();
        // Position barrel tip right behind cursor hotspot (sx, sy) with live recoil kickback & muzzle climb!
        cctx.translate(sx - dir * (12 + recoil * 0.8), sy + 2);
        cctx.scale(dir, 1);
        cctx.rotate(-recoil * 0.025);
        cctx.drawImage(spr, -w + 4, -h * 0.5, w, h);
        cctx.restore();

        // Crisp 2px pixel aim dot right at exact click point (sx, sy)
        cctx.fillStyle = '#0a0d12';
        cctx.fillRect(sx - 2, sy - 2, 4, 4);
        cctx.fillStyle = tool === 'gun_railgun' ? '#7be3ff' : '#ffe294';
        cctx.fillRect(sx - 1, sy - 1, 2, 2);
        cctx.restore();
        return;
      }

      // 5. BLADES & MELEE -> ACTUALLY HOLD THE PIXEL-ART KATANA, KNIFE, SLEDGE, OR CHAINSAW ON YOUR MOUSE!
      if (tool.startsWith('melee_')) {
        const S = D.Sprites.props;
        const dir = game.weaponFacing || 1;
        const bloody = game.heldWeaponBlood > 0.25;
        let spr = S.knife;
        if (tool === 'melee_knife') spr = bloody ? S.knife_blood : S.knife;
        else if (tool === 'melee_katana') spr = bloody ? S.melee_katana_blood : S.melee_katana;
        else if (tool === 'melee_hammer') spr = S.melee_hammer;
        else if (tool === 'melee_chainsaw') spr = S.melee_chainsaw;

        const w = spr.width * SCALE;
        const h = spr.height * SCALE;
        const jx = (tool === 'melee_chainsaw' && mouse.down) ? ((Math.random() * 5 - 2) | 0) : 0;
        const jy = (tool === 'melee_chainsaw' && mouse.down) ? ((Math.random() * 5 - 2) | 0) : 0;
        const swing = tool === 'melee_chainsaw'
          ? 0
          : M.clamp((mouse.vy * 0.00055 * dir) - (mouse.down ? 0.25 : 0), -0.95, 0.95);

        cctx.save();
        cctx.translate(sx + jx, sy + jy);
        cctx.scale(dir, 1);
        cctx.rotate(swing);
        // Grip/blade centered cleanly on cursor so swinging slices right where you swipe!
        cctx.drawImage(spr, -w * 0.65, -h * 0.5, w, h);
        cctx.restore();
        cctx.restore();
        return;
      }

      // 6. LIQUIDS -> held pixel Flamethrower, Drain vacuum, or color-matched Pipette!
      if (tool === 'liq_flame') {
        const spr = D.Sprites.props.liq_flame;
        const dir = game.weaponFacing || 1;
        const jy = mouse.down ? ((Math.sin(now * 45) * 2) | 0) : 0;
        const w = spr.width * SCALE;
        const h = spr.height * SCALE;
        cctx.save();
        cctx.translate(sx - dir * 8, sy + jy);
        cctx.scale(dir, 1);
        cctx.drawImage(spr, -w + 4, -h * 0.5, w, h);
        cctx.restore();
        cctx.restore();
        return;
      }
      if (tool === 'liq_drain') {
        const pulse = mouse.down ? ((Math.sin(now * 28) * 1.5) | 0) : 0;
        blit(C.drain, 0, pulse);
        cctx.restore();
        return;
      }
      if (tool.startsWith('liq_')) {
        blit(C.dropper);
        const info = D.TOOLS_BY_ID[tool];
        const col = info ? info.swatch : '#3fa7e8';
        cctx.fillStyle = col;
        cctx.fillRect(sx + 2, sy - 4, 4, 4);
        cctx.fillRect(sx + 6, sy - 8, 4, 4);
        const dropY = mouse.down ? (((now * 42) % 10) | 0) : 2;
        cctx.fillStyle = '#0a0d12';
        cctx.fillRect(sx - 2, sy + dropY + 1, 6, 6);
        cctx.fillStyle = col;
        cctx.fillRect(sx - 1, sy + dropY + 2, 4, 4);
        cctx.restore();
        return;
      }

      // 7. EXPLOSIVES -> HOLD THE ACTUAL PIXEL-ART GRENADE, C4, LANDMINE, OR NUKE ON YOUR MOUSE!
      if (tool.startsWith('exp_')) {
        const expKind = tool.slice(4);
        const spr = D.Sprites.props[expKind] || D.Sprites.props.grenade;
        const w = spr.width * SCALE;
        const h = spr.height * SCALE;
        cctx.drawImage(spr, sx - w * 0.5, sy - h * 0.5, w, h);
        if (Math.sin(now * 16) > 0) {
          cctx.fillStyle = '#ff4f2e';
          cctx.fillRect(sx - 2, sy - h * 0.5 - 4, 4, 4);
        }
        cctx.restore();
        return;
      }

      // 8. LINKS (Rope / Rod / Shock Wire)
      if (tool === 'rope' || tool === 'rod' || tool === 'wire') {
        blit(C.link);
        const col = tool === 'wire' ? '#59c9e8' : (tool === 'rod' ? '#a5b5c9' : '#e5c17c');
        cctx.fillStyle = col;
        cctx.fillRect(sx - 2, sy - 2, 4, 4);
        cctx.restore();
        return;
      }

      // 9. ACTIVATE / DELETE
      if (tool === 'activate') {
        blit(C.activate);
        cctx.restore();
        return;
      }
      if (tool === 'erase') {
        blit(C.erase);
        cctx.restore();
        return;
      }

      // 10. GOD POWERS -> animated stepped pixel mystic orb tinted to active power
      if (tool.startsWith('god_')) {
        const info = D.TOOLS_BY_ID[tool];
        const col = info ? info.swatch : '#9c59ff';
        const spin = now * (mouse.down ? 9 : 2.6);
        const rad = mouse.down ? 14 : 10;

        for (let i = 0; i < 4; i++) {
          const a = spin + i * (Math.PI * 0.5);
          const ox = Math.round(Math.cos(a) * rad);
          const oy = Math.round(Math.sin(a) * rad);
          cctx.fillStyle = '#0a0d12';
          cctx.fillRect(sx + ox - 3, sy + oy - 3, 6, 6);
          cctx.fillStyle = col;
          cctx.fillRect(sx + ox - 2, sy + oy - 2, 4, 4);
        }
        cctx.fillStyle = '#0a0d12';
        cctx.fillRect(sx - 4, sy - 4, 8, 8);
        cctx.fillStyle = mouse.down ? '#ffffff' : col;
        cctx.fillRect(sx - 2, sy - 2, 4, 4);
        cctx.restore();
        return;
      }

      // 11. SPAWN PROPS -> translucent pixel preview of the actual prop held on cursor!
      if (tool.startsWith('prop_')) {
        const pk = tool.slice(5);
        const spr = pk === 'turret' ? D.Sprites.props.turret_base : D.Sprites.props[pk];
        if (spr) {
          cctx.save();
          cctx.globalAlpha = 0.82;
          cctx.translate(sx, sy);
          cctx.rotate(game.placeAngle);
          const w = spr.width * SCALE;
          const h = spr.height * SCALE;
          cctx.drawImage(spr, -w * 0.5, -h * 0.5, w, h);
          cctx.restore();
        }
        cctx.restore();
        return;
      }

      // 12. SPAWN NPCs -> translucent pixel mini-head of that NPC archetype held on cursor!
      if (tool.startsWith('npc_')) {
        const nt = tool.slice(4);
        const rSpr = D.Sprites.ragdolls[nt] || D.Sprites.ragdolls.subject;
        cctx.save();
        cctx.globalAlpha = 0.88;
        cctx.drawImage(rSpr.head, sx - 12, sy - 12, 24, 24);
        cctx.fillStyle = '#11141a';
        cctx.fillRect(sx - 4, sy - 2, 2, 3);
        cctx.fillRect(sx + 2, sy - 2, 2, 3);
        cctx.restore();
        cctx.restore();
        return;
      }

      blit(C.arrow);
      cctx.restore();
    }

    _drawLinks(ctx) {
      const links = this.game.physics.links;
      for (let i = 0; i < links.length; i++) {
        const l = links[i];
        if (l.broken) continue;
        const pA = l.bodyA ? l.bodyA.localToWorld(l.ax, l.ay) : { x: l.ax, y: l.ay };
        const pB = l.bodyB ? l.bodyB.localToWorld(l.bx, l.by) : { x: l.bx, y: l.by };

        if (l.type === 'rod') {
          drawPixelLine(ctx, pA.x, pA.y, pB.x, pB.y, 4, '#5e6d82');
          drawPixelLine(ctx, pA.x, pA.y, pB.x, pB.y, 2, '#9fb0c7');
        } else if (l.type === 'wire') {
          const mx = (pA.x + pB.x) * 0.5 + M.rand(-4, 4);
          const my = (pA.y + pB.y) * 0.5 + M.rand(-4, 4);
          drawPixelLine(ctx, pA.x, pA.y, mx, my, 2, '#4cc9f0');
          drawPixelLine(ctx, mx, my, pB.x, pB.y, 2, '#9ce8ff');
        } else {
          drawPixelLine(ctx, pA.x, pA.y, pB.x, pB.y, 2, '#c9a973');
        }

        // Crisp pixel anchor bolts
        ctx.fillStyle = '#0c0f14';
        ctx.fillRect(snap2(pA.x) - 3, snap2(pA.y) - 3, 6, 6);
        ctx.fillRect(snap2(pB.x) - 3, snap2(pB.y) - 3, 6, 6);
        ctx.fillStyle = '#dce3ee';
        ctx.fillRect(snap2(pA.x) - 2, snap2(pA.y) - 2, 4, 4);
        ctx.fillRect(snap2(pB.x) - 2, snap2(pB.y) - 2, 4, 4);
      }
    }

    _drawRagdoll(ctx, npc) {
      // Flat-to-camera clean layer order: legs -> pelvis -> torso -> arms -> head
      const order = ['thighL', 'shinL', 'thighR', 'shinR', 'pelvis', 'torso', 'uArmL', 'fArmL', 'uArmR', 'fArmR', 'head'];
      const cfg = npc.cfg;
      const sprites = D.Sprites.ragdolls[npc.type] || D.Sprites.ragdolls.subject;

      for (let i = 0; i < order.length; i++) {
        const limb = npc.parts[order[i]];
        if (!limb || limb.crushed || limb.body.dead) continue;
        const b = limb.body;
        const spr = sprites[limb.name];
        if (!spr) continue;

        ctx.save();
        ctx.translate(Math.round(b.x), Math.round(b.y));
        ctx.rotate(b.angle);
        ctx.imageSmoothingEnabled = false;

        if (b.shape === 'circle') {
          const r = Math.round(b.r);
          // Flat-to-camera symmetrical pixel head
          ctx.drawImage(spr, -r, -r, r * 2, r * 2);

          // Pixel trauma & status overlays
          this._drawPixelStatus(ctx, limb, r - 2, r - 2, cfg);

          // Symmetrical flat-to-camera centered pixel face
          this._drawPixelFace(ctx, npc, r);

          if (b.frozen) {
            this._drawFreezeCorners(ctx, r, r);
          }
        } else {
          const hw = Math.round(b.hw);
          const hh = Math.round(b.hh);

          // Exposed pixel bone stub on severed limbs
          if (limb.severed) {
            ctx.fillStyle = '#0c0f14';
            ctx.fillRect(-4, -hh - 6, 8, 6);
            ctx.fillStyle = cfg.isAndroid ? '#8ea5b8' : '#e5dfd2';
            ctx.fillRect(-2, -hh - 4, 4, 4);
            ctx.fillStyle = cfg.blood[1];
            ctx.fillRect(-4, -hh - 2, 8, 2);
          }

          // Neck gore & bone stub if decapitated
          if (limb.name === 'torso' && npc.joints.neck && npc.joints.neck.broken) {
            ctx.fillStyle = cfg.blood[0];
            ctx.fillRect(-6, -hh - 2, 12, 4);
            ctx.fillStyle = cfg.isAndroid ? '#8ea5b8' : '#e5dfd2';
            ctx.fillRect(-2, -hh - 6, 4, 6);
          }

          // Blit crisp pixel-art limb sprite!
          ctx.drawImage(spr, -hw, -hh, hw * 2, hh * 2);

          // Pixel trauma & status overlays
          this._drawPixelStatus(ctx, limb, hw - 1, hh - 1, cfg);

          // Pixel fracture crack
          if (limb.broken) {
            ctx.fillStyle = '#29090d';
            ctx.fillRect(-hw + 2, -2, 4, 2);
            ctx.fillRect(-2, 0, 4, 2);
            ctx.fillRect(2, -2, 4, 2);
          }

          // Pixel bullet holes & blade slashes
          for (let w = 0; w < limb.wounds.length; w++) {
            const wd = limb.wounds[w];
            ctx.fillStyle = cfg.blood[0];
            if (wd.slash) {
              ctx.fillRect(snap2(wd.x - wd.r), snap2(wd.y), Math.max(4, snap2(wd.r * 2)), 2);
            } else {
              ctx.fillRect(snap2(wd.x - 1), snap2(wd.y - 1), 4, 4);
              ctx.fillStyle = '#140406';
              ctx.fillRect(snap2(wd.x), snap2(wd.y), 2, 2);
            }
          }

          if (b.frozen) {
            this._drawFreezeCorners(ctx, hw, hh);
          }
        }

        ctx.restore();
      }
    }

    _drawPixelStatus(ctx, limb, hw, hh, cfg) {
      if (limb.bruise > 0.1) {
        ctx.fillStyle = `rgba(92, 26, 54, ${Math.min(0.45, limb.bruise * 0.45)})`;
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      }
      if (limb.bloodCoat > 0.06) {
        const h = Math.max(2, snap2(hh * 2 * Math.min(1, limb.bloodCoat + 0.15)));
        ctx.fillStyle = cfg.blood[0];
        ctx.globalAlpha = Math.min(0.72, limb.bloodCoat * 0.72);
        ctx.fillRect(-hw, -hh, hw * 2, h);
        ctx.globalAlpha = 1;
      }
      if (limb.burn > 0.06) {
        ctx.fillStyle = `rgba(12, 10, 10, ${Math.min(0.84, limb.burn * 0.85)})`;
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      }
      if (limb.acid > 0.06) {
        ctx.fillStyle = `rgba(108, 255, 58, ${Math.min(0.55, limb.acid * 0.42)})`;
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      }
      if (limb.freeze > 0.08) {
        ctx.fillStyle = `rgba(145, 238, 255, ${Math.min(0.74, limb.freeze * 0.74)})`;
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
        if (limb.freeze > 0.48) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-hw, -hh, 4, 2);
          ctx.fillRect(-hw, -hh, 2, 4);
          ctx.fillRect(hw - 4, hh - 2, 4, 2);
        }
      }
      if (limb.electro > 0.1 && Math.random() < 0.65) {
        ctx.fillStyle = 'rgba(180, 248, 255, 0.85)';
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      }
    }

    _drawPixelFace(ctx, npc, r) {
      const em = npc.ai.emotion;
      // Subtle 1px gaze shift while keeping face cleanly centered flat-to-camera!
      const gaze = npc.alive ? (npc.facing >= 0 ? 1 : -1) : 0;

      if (npc.cfg.isAndroid) {
        ctx.fillStyle = '#10171f';
        ctx.fillRect(-r + 4, -4, (r - 4) * 2, 4);
        ctx.fillStyle = !npc.alive ? '#2f3d47' : (npc.rage ? '#ff47d6' : (em === 'angry' ? '#ff5447' : '#59c9e8'));
        ctx.fillRect(-r + 6, -4, (r - 6) * 2, 2);
        return;
      }

      const ex1 = -5 + gaze;
      const ex2 = 3 + gaze;
      const ey = -3;
      const eyeCol = npc.rage ? '#ff42d9' : '#11141a';

      if (em === 'dead') {
        ctx.fillStyle = eyeCol;
        for (const ex of [-5, 3]) {
          ctx.fillRect(ex - 1, ey - 1, 2, 2);
          ctx.fillRect(ex + 3, ey - 1, 2, 2);
          ctx.fillRect(ex + 1, ey + 1, 2, 2);
          ctx.fillRect(ex - 1, ey + 3, 2, 2);
          ctx.fillRect(ex + 3, ey + 3, 2, 2);
        }
      } else if (em === 'ko') {
        ctx.fillStyle = eyeCol;
        ctx.fillRect(-6, ey + 1, 4, 2);
        ctx.fillRect(2, ey + 1, 4, 2);
      } else if (em === 'pain') {
        ctx.fillStyle = eyeCol;
        ctx.fillRect(-6, ey, 4, 2);
        ctx.fillRect(2, ey, 4, 2);
        ctx.fillRect(-3, 4, 6, 2);
      } else if (em === 'scared') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ex1 - 1, ey - 1, 4, 4);
        ctx.fillRect(ex2 - 1, ey - 1, 4, 4);
        ctx.fillStyle = '#11141a';
        ctx.fillRect(ex1, ey, 2, 2);
        ctx.fillRect(ex2, ey, 2, 2);
        ctx.fillRect(-2 + gaze, 3, 4, 4);
      } else {
        ctx.fillStyle = eyeCol;
        ctx.fillRect(ex1, ey, 2, 3);
        ctx.fillRect(ex2, ey, 2, 3);
        if (em === 'angry' || npc.rage) {
          ctx.fillRect(ex1 - 1, ey - 2, 4, 2);
          ctx.fillRect(ex2 - 1, ey - 2, 4, 2);
        }
      }
    }

    _drawFreezeCorners(ctx, hw, hh) {
      ctx.fillStyle = 'rgba(89, 201, 232, 0.55)';
      const x1 = -hw - 2, y1 = -hh - 2, x2 = hw + 2, y2 = hh + 2;
      ctx.fillRect(x1, y1, 4, 2); ctx.fillRect(x1, y1, 2, 4);
      ctx.fillRect(x2 - 4, y1, 4, 2); ctx.fillRect(x2 - 2, y1, 2, 4);
      ctx.fillRect(x1, y2 - 2, 4, 2); ctx.fillRect(x1, y2 - 4, 2, 4);
      ctx.fillRect(x2 - 4, y2 - 2, 4, 2); ctx.fillRect(x2 - 2, y2 - 4, 2, 4);
    }

    _drawProp(ctx, prop) {
      const b = prop.body;
      const S = D.Sprites.props;
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(b.angle);
      ctx.imageSmoothingEnabled = false;

      const hw = Math.round(b.hw);
      const hh = Math.round(b.hh);
      const r = Math.round(b.r);
      const k = prop.kind;

      if (k === 'turret') {
        ctx.drawImage(S.turret_base, -hw, -hh, hw * 2, hh * 2);
        // Rotating pixel turret head + crisp stepped pixel laser sight
        ctx.rotate(-b.angle);
        ctx.translate(0, -6);
        if (prop.active) {
          const lx = Math.cos(prop.aimAngle) * 560;
          const ly = Math.sin(prop.aimAngle) * 560;
          ctx.globalAlpha = 0.45;
          drawPixelLine(ctx, Math.cos(prop.aimAngle) * 18, Math.sin(prop.aimAngle) * 18, lx, ly, 2, '#ff3b47');
          ctx.globalAlpha = 1;
        }
        ctx.rotate(prop.aimAngle);
        ctx.drawImage(S.turret_head, -14, -9, 44, 18);
      } else if (k === 'saw') {
        const spr = prop.bloodiness > 0.15 ? S.saw_blood : S.saw;
        ctx.drawImage(spr, -r - 2, -r - 2, (r + 2) * 2, (r + 2) * 2);
        if (!prop.active) {
          ctx.fillStyle = '#586578';
          ctx.fillRect(-4, -4, 8, 8);
        }
      } else if (k === 'spikes') {
        const spr = prop.bloodiness > 0.15 ? S.spikes_blood : S.spikes;
        ctx.drawImage(spr, -hw, -hh - 6, hw * 2, hh * 2 + 6);
      } else if (k === 'knife') {
        const spr = prop.bloodiness > 0.15 ? S.knife_blood : S.knife;
        ctx.drawImage(spr, -hw - 2, -hh - 2, (hw + 2) * 2, (hh + 2) * 2);
      } else if (k === 'bounce') {
        const lift = Math.round(prop.bounceAnim * 8);
        ctx.drawImage(S.bounce, -hw, -hh - lift, hw * 2, hh * 2 + lift);
      } else if (k === 'grenade') {
        ctx.drawImage(S.grenade, -r - 2, -r - 4, (r + 2) * 2, (r + 3) * 2);
        const blink = Math.sin(prop.timer * (prop.fuse < 0.8 ? 32 : 12)) > 0;
        ctx.fillStyle = blink ? '#ff3b30' : '#4a1c1a';
        ctx.fillRect(-2, -r - 4, 4, 4);
      } else if (k === 'c4') {
        ctx.drawImage(S.c4, -hw - 2, -hh - 2, (hw + 2) * 2, (hh + 2) * 2);
        const blink = Math.sin(prop.timer * 10) > 0;
        ctx.fillStyle = blink ? '#ff3b30' : '#4f1b19';
        ctx.fillRect(-2, -2, 4, 4);
      } else if (k === 'mine') {
        ctx.drawImage(S.mine, -hw - 1, -hh - 2, (hw + 1) * 2, (hh + 1) * 2);
        const blink = prop.armTimer <= 0 && Math.sin(prop.timer * 8) > 0;
        ctx.fillStyle = prop.armTimer > 0 ? '#e5b249' : (blink ? '#ff3b30' : '#691916');
        ctx.fillRect(-4, -hh - 2, 8, 2);
      } else if (k === 'nuke') {
        ctx.drawImage(S.nuke, -hw - 2, -hh - 1, (hw + 2) * 2, (hh + 1) * 2);
        if (Math.sin(prop.timer * 22) > 0) {
          ctx.fillStyle = '#fff0b8';
          ctx.fillRect(-4, -2, 8, 4);
        }
      } else if (k === 'thruster') {
        ctx.drawImage(S.thruster, -hw - 4, -hh, (hw + 2) * 2, hh * 2);
        ctx.fillStyle = prop.active ? '#58d68d' : '#586578';
        ctx.fillRect(-2, -2, 4, 4);
      } else if (S[k]) {
        ctx.drawImage(S[k], -hw, -hh, hw * 2, hh * 2);
      }

      // Subtle pixel freeze pin (never distracting!)
      if (b.frozen) {
        if (b.shape === 'circle') {
          ctx.fillStyle = 'rgba(89, 201, 232, 0.55)';
          ctx.fillRect(-2, -2, 4, 4);
        } else {
          this._drawFreezeCorners(ctx, hw, hh);
        }
      }

      ctx.restore();
    }

    _drawActiveTools(ctx) {
      const game = this.game;

      // Active Grab pixel tether
      if (game.grab && game.grab.body && !game.grab.body.dead) {
        const pt = game.grab.body.localToWorld(game.grab.lx, game.grab.ly);
        const dx = game.mouse.wx - pt.x;
        const dy = game.mouse.wy - pt.y;
        const dist = Math.hypot(dx, dy);
        const steps = Math.max(1, (dist / 8) | 0);
        ctx.fillStyle = 'rgba(220, 232, 248, 0.7)';
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          ctx.fillRect(snap2(pt.x + dx * t) - 1, snap2(pt.y + dy * t) - 1, 2, 2);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(snap2(pt.x) - 3, snap2(pt.y) - 3, 6, 6);
      }

      // Active Rope / Rod / Wire placement preview
      if (game.linkStart) {
        const pA = game.linkStart.body
          ? game.linkStart.body.localToWorld(game.linkStart.lx, game.linkStart.ly)
          : { x: game.linkStart.wx, y: game.linkStart.wy };
        const col = game.activeTool === 'wire' ? '#59c9e8' : (game.activeTool === 'rod' ? '#9fb0c7' : '#e5c17c');
        const dx = game.mouse.wx - pA.x;
        const dy = game.mouse.wy - pA.y;
        const steps = Math.max(1, (Math.hypot(dx, dy) / 8) | 0);
        ctx.fillStyle = col;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          ctx.fillRect(snap2(pA.x + dx * t), snap2(pA.y + dy * t), 2, 2);
        }
      }

      // Crisp pixel blade slash trails
      const trails = game.weapons.slashTrail;
      if (trails.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < trails.length; i++) {
          const t = trails[i];
          ctx.globalAlpha = M.clamp(t.life / 0.14, 0, 1);
          drawPixelLine(ctx, t.x1, t.y1, t.x2, t.y2, t.width > 4 ? 6 : 4, t.color);
        }
        ctx.restore();
      }

      // Crisp pixel God Laser cutting beam
      if (game.weapons.activeBeam) {
        const bm = game.weapons.activeBeam;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.4;
        drawPixelLine(ctx, bm.x1, bm.y1, bm.x2, bm.y2, 10, '#ff3b5c');
        ctx.globalAlpha = 1;
        drawPixelLine(ctx, bm.x1, bm.y1, bm.x2, bm.y2, 4, '#ff4769');
        drawPixelLine(ctx, bm.x1, bm.y1, bm.x2, bm.y2, 2, '#ffffff');
        ctx.restore();
      }

      // Pure pixel-art Black Hole singularity (stepped concentric pixel blocks!)
      if (game.weapons.blackHole) {
        const bh = game.weapons.blackHole;
        const bx = snap2(bh.x);
        const by = snap2(bh.y);
        const pulse = ((Math.sin(bh.age * 16) * 2) | 0) * 2;

        drawPixelRing(ctx, bx, by, 44 + pulse, 4, 'rgba(125, 62, 235, 0.5)');
        drawPixelRing(ctx, bx, by, 30 + pulse, 4, 'rgba(175, 115, 255, 0.85)');
        drawPixelRing(ctx, bx, by, 22 + pulse, 2, '#ebd6ff');

        // Stepped pixel dark core
        const cr = 18 + (pulse * 0.5);
        ctx.fillStyle = '#06030d';
        for (let y = -cr; y <= cr; y += 2) {
          const w = Math.floor(Math.sqrt(Math.max(0, cr * cr - y * y)) * 0.5) * 2;
          ctx.fillRect(bx - w, by + y, w * 2, 2);
        }
      }

      // Pixel ring for Telekinesis / Disintegrate / Liquid Hose Nozzle
      if (game.mouse.down && (game.activeTool === 'god_vortex' || game.activeTool === 'god_vaporize')) {
        const isV = game.activeTool === 'god_vortex';
        drawPixelRing(ctx, game.mouse.wx, game.mouse.wy, isV ? 112 : 46, 2, isV ? 'rgba(88, 214, 141, 0.55)' : 'rgba(255, 150, 66, 0.72)');
      } else if (game.activeTool.startsWith('liq_') && game.activeTool !== 'liq_flame') {
        const isDrain = game.activeTool === 'liq_drain';
        const rad = (isDrain ? (game.mouse.shift ? 18 : 10) : (game.mouse.shift ? 9 : 4)) * game.fluids.cellSize;
        drawPixelRing(ctx, game.mouse.wx, game.mouse.wy, rad, 2, isDrain ? 'rgba(220, 230, 245, 0.45)' : 'rgba(130, 220, 255, 0.4)');
      }
    }

    _drawScreenEffects(ctx) {
      if (this.game.timeScale < 0.95) {
        const a = M.clamp((1 - this.game.timeScale) * 0.18, 0, 0.16);
        ctx.fillStyle = `rgba(38, 120, 190, ${a})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }

      if (this.game.screenFlash > 0.01 && D.SETTINGS.screenFlash) {
        ctx.fillStyle = `rgba(255, 240, 210, ${Math.min(0.85, this.game.screenFlash)})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    }
  }

  D.Renderer = Renderer;
})(window.Dinker);
