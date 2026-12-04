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
      this.bgCanvas = this._buildFacilityBackdrop();
      this.resize();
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

    _buildFacilityBackdrop() {
      // Half-res authentic pixel-art canvas (1200x540) scaled crisp 2x with imageSmoothingEnabled = false
      const S = 0.5;
      const W = (CFG.WORLD_W * S) | 0;
      const H = (CFG.WORLD_H * S) | 0;
      const T = (CFG.WALL_THICKNESS * S) | 0;
      const tile = (CFG.TILE_SIZE * S) | 0; // 32x32 pixel concrete panels

      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;

      // Dark base chamber wall
      g.fillStyle = '#12161c';
      g.fillRect(0, 0, W, H);

      // Deterministic pixel hash for subtle concrete grain
      const hash = (x, y) => {
        let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
        n = (n ^ (n >> 13)) * 1274126177;
        return ((n ^ (n >> 16)) >>> 0) / 4294967295;
      };

      // Tiled pixel-art brutalist concrete panels (zero text!)
      for (let y = T; y < H - T; y += tile) {
        for (let x = T; x < W - T; x += tile) {
          const checker = (((x / tile) | 0) + ((y / tile) | 0)) & 1;
          g.fillStyle = checker ? '#171c24' : '#141920';
          g.fillRect(x, y, tile, tile);

          // Crisp 1-texel concrete seam groove & top/left highlight
          g.fillStyle = '#0f1318';
          g.fillRect(x, y + tile - 1, tile, 1);
          g.fillRect(x + tile - 1, y, 1, tile);
          g.fillStyle = '#1e2530';
          g.fillRect(x, y, tile - 1, 1);
          g.fillRect(x, y, 1, tile - 1);

          // Subtle pixel concrete grain speckles inside each tile
          for (let k = 0; k < 5; k++) {
            const rx = x + 2 + ((hash(x + k * 7, y + k * 13) * (tile - 4)) | 0);
            const ry = y + 2 + ((hash(y + k * 11, x + k * 5) * (tile - 4)) | 0);
            g.fillStyle = (k & 1) ? '#1c222c' : '#10141a';
            g.fillRect(rx, ry, 1, 1);
          }

          // Corner steel bolts on 4x4 concrete slab intersections
          if (((x - T) % (tile * 4)) === 0 && ((y - T) % (tile * 4)) === 0) {
            g.fillStyle = '#252e3b';
            g.fillRect(x + 2, y + 2, 2, 2);
            g.fillStyle = '#0d1014';
            g.fillRect(x + 3, y + 3, 1, 1);
          }
        }
      }

      // Vertical recessed steel I-beam columns
      for (let x = T + 128; x < W - T; x += 256) {
        g.fillStyle = '#0e1117';
        g.fillRect(x - 7, T, 14, H - T * 2);
        g.fillStyle = '#1d2430';
        g.fillRect(x - 7, T, 2, H - T * 2);
        g.fillStyle = '#181e28';
        g.fillRect(x + 5, T, 2, H - T * 2);
        // Periodic bolt plates along columns
        for (let by = T + 32; by < H - T - 16; by += 64) {
          g.fillStyle = '#242c38';
          g.fillRect(x - 5, by, 10, 4);
          g.fillStyle = '#0a0d11';
          g.fillRect(x - 4, by + 1, 1, 1);
          g.fillRect(x + 3, by + 1, 1, 1);
        }
      }

      // Pixel recessed industrial air vents (upper wall)
      for (let x = T + 80; x < W - T - 80; x += 256) {
        const vx = x;
        const vy = T + 72;
        g.fillStyle = '#0a0d12';
        g.fillRect(vx, vy, 48, 22);
        g.fillStyle = '#242d3a';
        g.fillRect(vx, vy, 48, 1);
        g.fillRect(vx, vy, 1, 22);
        g.fillStyle = '#151a22';
        g.fillRect(vx, vy + 21, 48, 1);
        g.fillRect(vx + 47, vy, 1, 22);
        for (let s = 3; s < 20; s += 4) {
          g.fillStyle = '#1b222e';
          g.fillRect(vx + 3, vy + s, 42, 2);
          g.fillStyle = '#263040';
          g.fillRect(vx + 3, vy + s, 42, 1);
        }
      }

      // Subtle stepped pixel-art light cones from overhead ceiling lamps (no smooth vectors!)
      for (let lx = T + 120; lx < W - T - 60; lx += 240) {
        const bands = [
          { y0: T + 5, y1: T + 120, halfTop: 18, halfBot: 54, a: 0.045 },
          { y0: T + 120, y1: H - T - 80, halfTop: 54, halfBot: 96, a: 0.025 },
          { y0: H - T - 80, y1: H - T, halfTop: 96, halfBot: 112, a: 0.015 }
        ];
        for (const b of bands) {
          g.fillStyle = `rgba(185, 218, 250, ${b.a})`;
          for (let y = b.y0; y < b.y1; y += 2) {
            const t = (y - b.y0) / (b.y1 - b.y0);
            const hw = (b.halfTop + (b.halfBot - b.halfTop) * t) | 0;
            g.fillRect(lx - hw, y, hw * 2, 2);
          }
        }
      }

      // Solid outer steel-concrete walls & floor
      g.fillStyle = '#090c10';
      g.fillRect(0, 0, W, T);
      g.fillRect(0, H - T, W, T);
      g.fillRect(0, 0, T, H);
      g.fillRect(W - T, 0, T, H);

      // Heavy pixel steel floor deck
      g.fillStyle = '#212834';
      g.fillRect(T, H - T, W - T * 2, 5);
      g.fillStyle = '#333e50';
      g.fillRect(T, H - T, W - T * 2, 1);
      g.fillStyle = '#151921';
      g.fillRect(T, H - T + 4, W - T * 2, 1);

      // Crisp pixel-stepped diagonal hazard trim under floor deck
      for (let x = T; x < W - T; x++) {
        for (let y = 0; y < 4; y++) {
          const stripe = (((x + y) / 6) | 0) & 1;
          g.fillStyle = stripe ? '#785a1c' : '#14181f';
          g.fillRect(x, H - T + 5 + y, 1, 1);
        }
      }

      // Inner crisp pixel border frame around chamber
      g.fillStyle = '#2b3442';
      g.fillRect(T - 1, T - 1, W - T * 2 + 2, 1);
      g.fillRect(T - 1, T - 1, 1, H - T * 2 + 2);
      g.fillRect(W - T, T - 1, 1, H - T * 2 + 2);

      // Pixel overhead industrial cage lights
      for (let lx = T + 120; lx < W - T - 60; lx += 240) {
        g.fillStyle = '#232b38';
        g.fillRect(lx - 21, T, 42, 5);
        g.fillStyle = '#131820';
        g.fillRect(lx - 19, T + 1, 38, 3);
        g.fillStyle = '#d7ecff';
        g.fillRect(lx - 17, T + 3, 34, 2);
        g.fillStyle = '#89b4db';
        g.fillRect(lx - 17, T + 5, 34, 1);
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
      if (!mouse.inside) return;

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

      // 4. FIREARMS -> dynamic recoiling retro pixel tactical crosshair!
      if (tool.startsWith('gun_')) {
        const isRail = tool === 'gun_railgun';
        const isShotgun = tool === 'gun_shotgun';
        const col = isRail ? '#7be3ff' : (mouse.down ? '#ff8b66' : '#ffe294');
        const gap = Math.round((isShotgun ? 8 : 5) + (game.cursorRecoil || 0));
        const arm = isRail ? 10 : 8;

        // Crisp 1px dark outline + 2px pixel bars
        const bar = (x, y, w, h) => {
          cctx.fillStyle = '#0a0d12';
          cctx.fillRect(x - 1, y - 1, w + 2, h + 2);
          cctx.fillStyle = col;
          cctx.fillRect(x, y, w, h);
        };
        bar(sx - gap - arm, sy - 1, arm, 2);
        bar(sx + gap, sy - 1, arm, 2);
        bar(sx - 1, sy - gap - arm, 2, arm);
        bar(sx - 1, sy + gap, 2, arm);
        // Center 2px pixel dot
        cctx.fillStyle = '#0a0d12';
        cctx.fillRect(sx - 2, sy - 2, 4, 4);
        cctx.fillStyle = '#ffffff';
        cctx.fillRect(sx - 1, sy - 1, 2, 2);

        // Extra shotgun spread corners
        if (isShotgun) {
          const d = gap + 5;
          for (const [cx, cy] of [[-d, -d], [d - 2, -d], [-d, d - 2], [d - 2, d - 2]]) {
            cctx.fillStyle = '#0a0d12';
            cctx.fillRect(sx + cx - 1, sy + cy - 1, 4, 4);
            cctx.fillStyle = col;
            cctx.fillRect(sx + cx, sy + cy, 2, 2);
          }
        }
        cctx.restore();
        return;
      }

      // 5. BLADES & MELEE -> knife/katana, sledgehammer, or vibrating chainsaw
      if (tool === 'melee_chainsaw') {
        const jx = mouse.down ? ((Math.random() * 5 - 2) | 0) : 0;
        const jy = mouse.down ? ((Math.random() * 5 - 2) | 0) : 0;
        blit(C.chainsaw, jx, jy);
        cctx.restore();
        return;
      }
      if (tool === 'melee_hammer') {
        const tilt = mouse.down ? M.clamp(mouse.vx * 0.0005, -0.55, 0.55) : 0;
        blit(C.hammer, 0, 0, tilt);
        cctx.restore();
        return;
      }
      if (tool === 'melee_knife' || tool === 'melee_katana') {
        const tilt = mouse.down ? M.clamp(mouse.vx * 0.0006, -0.65, 0.65) : 0;
        blit(C.blade, 0, 0, tilt);
        cctx.restore();
        return;
      }

      // 6. LIQUIDS -> flame, vacuum drain, or color-matched dripping pixel pipette!
      if (tool === 'liq_flame') {
        const jy = mouse.down ? ((Math.sin(now * 45) * 2) | 0) : 0;
        blit(C.flame, 0, jy);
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
        // Color-matched liquid inside glass tip + animated falling pixel droplet when pouring!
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

      // 7. EXPLOSIVES -> bomb with blinking retro spark
      if (tool.startsWith('exp_')) {
        blit(C.explosive);
        if (Math.sin(now * 16) > 0) {
          cctx.fillStyle = '#fff2a6';
          cctx.fillRect(sx + 4, sy - 16, 4, 4);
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

      // 10. GOD POWERS -> animated stepped pixel mystic orb/star tinted to active power!
      if (tool.startsWith('god_')) {
        const info = D.TOOLS_BY_ID[tool];
        const col = info ? info.swatch : '#9c59ff';
        const spin = now * (mouse.down ? 9 : 2.6);
        const rad = mouse.down ? 14 : 10;

        // 4 orbiting pixel diamonds around center
        for (let i = 0; i < 4; i++) {
          const a = spin + i * (Math.PI * 0.5);
          const ox = Math.round(Math.cos(a) * rad);
          const oy = Math.round(Math.sin(a) * rad);
          cctx.fillStyle = '#0a0d12';
          cctx.fillRect(sx + ox - 3, sy + oy - 3, 6, 6);
          cctx.fillStyle = col;
          cctx.fillRect(sx + ox - 2, sy + oy - 2, 4, 4);
        }
        // Bright center pixel core
        cctx.fillStyle = '#0a0d12';
        cctx.fillRect(sx - 4, sy - 4, 8, 8);
        cctx.fillStyle = mouse.down ? '#ffffff' : col;
        cctx.fillRect(sx - 2, sy - 2, 4, 4);
        cctx.restore();
        return;
      }

      // 11. SPAWN NPCs & PROPS -> crisp placement reticle + rotation tick
      blit(C.spawn);
      if (game.placeAngle !== 0 && tool.startsWith('prop_')) {
        const rx = Math.round(Math.cos(game.placeAngle) * 16);
        const ry = Math.round(Math.sin(game.placeAngle) * 16);
        cctx.fillStyle = '#0a0d12';
        cctx.fillRect(sx + rx - 3, sy + ry - 3, 6, 6);
        cctx.fillStyle = '#e5b249';
        cctx.fillRect(sx + rx - 2, sy + ry - 2, 4, 4);
      }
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
      const order = ['uArmL', 'fArmL', 'thighL', 'shinL', 'pelvis', 'torso', 'thighR', 'shinR', 'head', 'uArmR', 'fArmR'];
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
          // Flip head sprite horizontally to match facing when neutral
          ctx.save();
          if (npc.facing < 0) ctx.scale(-1, 1);
          ctx.drawImage(spr, -r, -r, r * 2, r * 2);
          ctx.restore();

          // Pixel trauma & status overlays (clipped to pixel head box)
          this._drawPixelStatus(ctx, limb, r - 2, r - 2, cfg);

          // Crisp pixel face expression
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
      const dir = npc.facing >= 0 ? 1 : -1;

      if (npc.cfg.isAndroid) {
        ctx.fillStyle = '#111820';
        ctx.fillRect(dir > 0 ? -2 : -r + 2, -4, r, 4);
        ctx.fillStyle = !npc.alive ? '#2f3d47' : (npc.rage ? '#ff47d6' : (em === 'angry' ? '#ff5447' : '#59c9e8'));
        ctx.fillRect(dir > 0 ? 0 : -r + 4, -4, r - 4, 2);
        return;
      }

      const ex1 = dir > 0 ? 0 : -6;
      const ex2 = dir > 0 ? 6 : 0;
      const ey = -4;
      const eyeCol = npc.rage ? '#ff42d9' : '#11141a';

      if (em === 'dead') {
        // Crisp pixel X X eyes
        ctx.fillStyle = eyeCol;
        for (const ex of [ex1, ex2]) {
          ctx.fillRect(ex - 2, ey - 2, 2, 2);
          ctx.fillRect(ex + 2, ey - 2, 2, 2);
          ctx.fillRect(ex, ey, 2, 2);
          ctx.fillRect(ex - 2, ey + 2, 2, 2);
          ctx.fillRect(ex + 2, ey + 2, 2, 2);
        }
      } else if (em === 'ko') {
        ctx.fillStyle = eyeCol;
        ctx.fillRect(ex1 - 2, ey, 4, 2);
        ctx.fillRect(ex2 - 2, ey, 4, 2);
      } else if (em === 'pain') {
        ctx.fillStyle = eyeCol;
        ctx.fillRect(ex1 - 2, ey, 4, 2);
        ctx.fillRect(ex2 - 2, ey, 4, 2);
        ctx.fillRect(dir > 0 ? 0 : -4, 4, 6, 2);
      } else if (em === 'scared') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ex1 - 2, ey - 2, 4, 4);
        ctx.fillRect(ex2 - 2, ey - 2, 4, 4);
        ctx.fillStyle = '#11141a';
        ctx.fillRect(ex1, ey, 2, 2);
        ctx.fillRect(ex2, ey, 2, 2);
        // Open screaming pixel mouth
        ctx.fillRect(dir > 0 ? 2 : -4, 2, 4, 4);
      } else {
        ctx.fillStyle = eyeCol;
        ctx.fillRect(ex1, ey, 2, 4);
        ctx.fillRect(ex2, ey, 2, 4);
        if (em === 'angry' || npc.rage) {
          ctx.fillRect(ex1 - 2, ey - 2, 4, 2);
          ctx.fillRect(ex2, ey - 2, 4, 2);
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

      if (this.game.screenFlash > 0.01) {
        ctx.fillStyle = `rgba(255, 240, 210, ${Math.min(0.85, this.game.screenFlash)})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    }
  }

  D.Renderer = Renderer;
})(window.Dinker);
