window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  const GUN_SPECS = {
    pistol:  { pellets: 1, spread: 0.025, dmg: 38, force: 360, rate: 0.2, pierce: 1, color: '#ffe599', width: 2 },
    shotgun: { pellets: 8, spread: 0.16,  dmg: 26, force: 290, rate: 0.65, pierce: 1, color: '#ffcc75', width: 2.2 },
    smg:     { pellets: 1, spread: 0.065, dmg: 22, force: 220, rate: 0.08, pierce: 1, color: '#ffe599', width: 1.8 },
    minigun: { pellets: 1, spread: 0.09,  dmg: 24, force: 250, rate: 0.042, pierce: 1, color: '#ffd166', width: 2 },
    railgun: { pellets: 1, spread: 0.002, dmg: 165, force: 1200, rate: 0.85, pierce: 8, color: '#7be3ff', width: 5.5 }
  };

  class WeaponSystem {
    constructor(game) {
      this.game = game;
      this.cooldown = 0;
      this.blackHole = null; // { x, y, radius, age }
      this.activeBeam = null; // { x1, y1, x2, y2, color }
      this.slashTrail = []; // recent swipe points for crisp blade trail
    }

    update(dt) {
      if (this.cooldown > 0) this.cooldown -= dt;
      this.activeBeam = null;

      // Decay blade trail
      let w = 0;
      for (let i = 0; i < this.slashTrail.length; i++) {
        this.slashTrail[i].life -= dt;
        if (this.slashTrail[i].life > 0) this.slashTrail[w++] = this.slashTrail[i];
      }
      this.slashTrail.length = w;
    }

    // Universal physics + gore explosion
    explode(x, y, opts = {}) {
      const radius = opts.radius || 240;
      const force = opts.force || 1400;
      const maxDmg = opts.damage || 150;
      const fire = !!opts.fire;
      const nuke = !!opts.nuke;
      const upwardBias = opts.upwardBias || 0.28;

      const particles = this.game.particles;
      particles.addShockwave(x, y, radius * 1.18, nuke ? '#ffe8b8' : '#ffb870', nuke ? 0.55 : 0.3, nuke ? 8 : 5);
      if (nuke) {
        particles.addShockwave(x, y, radius * 0.72, '#ffffff', 0.35, 6);
        this.game.screenFlash = 0.85;
      } else {
        this.game.screenFlash = Math.max(this.game.screenFlash, 0.22);
      }
      particles.addFlash(x, y, radius * 0.65, nuke ? '#ffffff' : '#ffbb5c', nuke ? 0.16 : 0.09);
      particles.burstFire(x, y, nuke ? 52 : 24, 0, -150);
      particles.burstSmoke(x, y, nuke ? 48 : 24, true, radius * 0.22, nuke ? 1.45 : 1.1);
      particles.burstSmoke(x, y - 14, nuke ? 20 : 10, false, radius * 0.18, 0.9);
      particles.burstEmbers(x, y, nuke ? 45 : 22, radius * 0.2);
      particles.burstDebris(x, y, nuke ? 22 : 10, true);
      particles.burstDust(x, y, nuke ? 26 : 12, 0, -1, null, 240);
      particles.burstSparks(x, y, nuke ? 42 : 22, 0, -1, '#ffd978');
      if (this.game.fluids.boilAt(x, y, radius * 0.55)) {
        particles.burstSteam(x, y - 12, nuke ? 32 : 18, radius * 0.28, 175);
      }

      if (this.game.decals) {
        this.game.decals.scorch(x, y, radius * 0.45);
      }
      if (this.game.audio) {
        this.game.audio.playExplosion(nuke ? 1.8 : 1.0);
      }
      this.game.addShake(nuke ? 16 : 8);
      this.game.triggerHitstop(nuke ? 0.045 : 0.02);

      // Ignite nearby napalm
      this.game.fluids.igniteNear(x, y, radius * 1.15);

      // Apply radial blast to every body (strong ragdoll launch + reliable blast trauma!)
      for (const b of this.game.physics.bodies) {
        if (b.dead) continue;
        const dx = b.x - x;
        const dy = b.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;

        const falloff = 1 - dist / radius;
        const nx = dist > 1 ? dx / dist : 0;
        const ny = dist > 1 ? dy / dist : -1;

        if (b.invMass > 0) {
          const imp = force * Math.pow(falloff, 0.75) * Math.min(2.6, b.mass);
          b.applyImpulse(nx * imp, (ny - upwardBias) * imp);
          b.angVel += M.rand(-20, 20) * falloff;
        }

        if (b.owner && b.owner.isRagdoll && b.limb) {
          const npc = b.owner;
          const limb = b.limb;
          npc.stunTimer = Math.max(npc.stunTimer, 1.5);
          const dmg = maxDmg * Math.pow(falloff, 1.25) * (nuke ? 1.45 : 1.0);
          if (dmg > 5) {
            npc.damageLimb(limb, dmg, { kind: 'explosion', x: b.x, y: b.y, nx, ny });
          }
          if (fire || nuke) {
            limb.burn = Math.min(1, limb.burn + falloff * (nuke ? 0.95 : 0.55));
            if (falloff > 0.35) npc.ignite(limb, 6);
          }
        } else if (b.owner && b.owner.isProp) {
          b.owner.damage(maxDmg * falloff, b.x, b.y);
          if (fire && falloff > 0.3) b.owner.ignite();
        }
      }

      // Blast real crater & splashing tidal wave in cellular liquid pools!
      this.game.fluids.blast(x, y, radius, fire || nuke);
    }

    // Direct gun firing (used by player weapons, armed NPCs, and auto-turrets)
    fireGunFrom(type, ox, oy, angle, shooter = null) {
      const spec = GUN_SPECS[type] || GUN_SPECS.pistol;
      const particles = this.game.particles;

      if (this.game.audio) this.game.audio.playGun(type);
      particles.addFlash(ox, oy, type === 'railgun' ? 46 : (type === 'shotgun' ? 38 : 22), spec.color, 0.055);
      // Realistic curling gunsmoke off hot muzzle!
      particles.burstGunsmoke(
        ox + Math.cos(angle) * 6,
        oy + Math.sin(angle) * 6,
        Math.cos(angle),
        Math.sin(angle),
        type === 'shotgun' ? 7 : (type === 'railgun' ? 6 : (type === 'minigun' ? 2 : 3))
      );
      if (type !== 'railgun') {
        particles.spawnCasing(ox - Math.cos(angle) * 8, oy - Math.sin(angle) * 8, Math.cos(angle) >= 0 ? 1 : -1);
      }

      if (shooter === null) {
        this.game.addShake(type === 'railgun' ? 6 : (type === 'shotgun' ? 4.5 : (type === 'minigun' ? 1.4 : 1.8)));
        this.game.cursorRecoil = Math.min(18, (this.game.cursorRecoil || 0) + (type === 'shotgun' ? 12 : (type === 'railgun' ? 14 : (type === 'minigun' ? 4 : 7))));
      }

      for (let p = 0; p < spec.pellets; p++) {
        const a = angle + M.rand(-spec.spread, spec.spread);
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const hits = this.game.physics.raycast(ox, oy, dx, dy, 2600);

        let endX = ox + dx * 2200;
        let endY = oy + dy * 2200;
        let remainingPierce = spec.pierce;

        for (let i = 0; i < hits.length; i++) {
          const h = hits[i];
          if (h.body && shooter && (h.body.owner === shooter)) continue;

          endX = h.x;
          endY = h.y;

          if (h.isWall) {
            particles.burstSparks(h.x, h.y, type === 'railgun' ? 20 : 6, h.nx, h.ny, '#ffd978');
            // Concrete dust puff & rock chips on bullet wall/floor impact!
            particles.burstDust(h.x, h.y, type === 'railgun' ? 12 : 4, h.nx, h.ny, null, 90);
            if (type === 'railgun') {
              particles.burstSmoke(h.x, h.y, 6, false, 8, 0.8);
              particles.burstEmbers(h.x, h.y, 10, 10);
            }
            if (this.game.decals) this.game.decals.bulletHole(h.x, h.y);
            if (this.game.audio) this.game.audio.playImpact(340, 'concrete', 'metal');
            break;
          }

          const b = h.body;
          if (b.invMass > 0) {
            b.applyImpulse(dx * spec.force * 1.45, dy * spec.force * 1.45 - 35, h.x - b.x, h.y - b.y);
            if (b.owner && b.owner.isRagdoll && b.owner.parts.torso && !b.owner.parts.torso.crushed) {
              b.owner.parts.torso.body.applyImpulse(dx * spec.force * 0.55, dy * spec.force * 0.45 - 25);
            }
          }

          if (b.owner && b.owner.isRagdoll && b.limb) {
            const npc = b.owner;
            const limb = b.limb;
            npc.damageLimb(limb, spec.dmg, { kind: 'bullet', x: h.x, y: h.y, nx: -dx, ny: -dy });
            // Exit splatter behind body!
            particles.burstBlood(h.x + dx * 14, h.y + dy * 14, type === 'railgun' ? 24 : 9, dx, dy, 420, npc.cfg.blood);
            if (this.game.decals) {
              this.game.decals.splatterBlood(h.x + dx * 26, h.y + dy * 26, type === 'railgun' ? 1.8 : 0.75, npc.cfg.blood, dx, dy);
            }
            if (type === 'railgun' && limb.name === 'head') {
              npc.popHead(dx, dy);
            }
          } else if (b.owner && b.owner.isProp) {
            b.owner.damage(spec.dmg, h.x, h.y);
            particles.burstSparks(h.x, h.y, 7, h.nx, h.ny, '#ffd978');
          }

          remainingPierce--;
          if (remainingPierce <= 0) break;
        }

        particles.addTracer(ox, oy, endX, endY, spec.color, spec.width, type === 'railgun' ? 0.24 : 0.065);
        if (type === 'railgun') {
          particles.addShockwave(ox, oy, 75, '#7be3ff', 0.18, 3);
          // Ionized plasma vapor trail along entire railgun beam!
          const dist = Math.hypot(endX - ox, endY - oy);
          const steps = Math.min(18, Math.max(4, (dist / 65) | 0));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            particles.burstMist(ox + (endX - ox) * t, oy + (endY - oy) * t, 1, '#b5f2ff', 0, -25, 0.36);
          }
        }
      }
    }

    // Player fires directly from the pixel-art gun held on the mouse cursor!
    firePlayerGun(toolId, wx, wy, shiftHeld) {
      const gunType = toolId.slice(4);
      if (shiftHeld && (gunType === 'pistol' || gunType === 'shotgun' || gunType === 'smg')) {
        this.game.spawnProp(toolId, wx, wy);
        return;
      }
      const spec = GUN_SPECS[gunType] || GUN_SPECS.pistol;
      if (this.cooldown > 0) return;
      this.cooldown = spec.rate;

      // Held gun muzzle sits right behind cursor hotspot pointing cleanly through (wx, wy)
      const dir = this.game.weaponFacing || 1;
      const ox = wx - dir * 16;
      const oy = wy;
      const angle = dir > 0 ? 0 : Math.PI;
      this.fireGunFrom(gunType, ox, oy, angle, null);
    }

    // Melee swipe / chainsaw execution (held pixel weapon slashes & cleanly dismembers!)
    handleMelee(toolId, prevX, prevY, wx, wy, dt) {
      const vx = (wx - prevX) / Math.max(dt, 0.008);
      const vy = (wy - prevY) / Math.max(dt, 0.008);
      const speed = Math.hypot(vx, vy);

      if (toolId === 'melee_chainsaw') {
        if (this.game.audio) this.game.audio.playChainsaw();
        this.slashTrail.push({ x1: prevX, y1: prevY, x2: wx, y2: wy, color: '#ff6e42', width: 5, life: 0.09 });
        for (const b of this.game.physics.bodies) {
          if (b.dead || b.isSensor) continue;
          if (!b.containsPoint(wx, wy, 24)) continue;
          if (b.owner && b.owner.isRagdoll && b.limb) {
            const npc = b.owner;
            this.game.heldWeaponBlood = Math.min(1, this.game.heldWeaponBlood + dt * 3);
            npc.damageLimb(b.limb, 340 * dt, { kind: 'sharp', x: wx, y: wy, nx: M.rand(-1, 1), ny: -1 });
            b.vx += M.rand(-180, 180) * dt * 15;
            b.vy -= 140 * dt * 15;
            this.game.particles.burstBlood(wx, wy, 6, M.rand(-1, 1), -1, 380, npc.cfg.blood);
            this.game.addShake(2.2);
          } else if (b.owner && b.owner.isProp) {
            b.owner.damage(140 * dt, wx, wy);
            this.game.particles.burstSparks(wx, wy, 3, 0, -1, '#ffd978');
          }
        }
        return;
      }

      if (speed < 160) return;

      const isKatana = toolId === 'melee_katana';
      const isHammer = toolId === 'melee_hammer';
      const trailCol = isKatana ? '#eef6ff' : (isHammer ? '#c4946c' : '#cbd5e1');
      this.slashTrail.push({ x1: prevX, y1: prevY, x2: wx, y2: wy, color: trailCol, width: isHammer ? 7 : 4, life: 0.14 });

      if (speed > 380 && this.game.audio) {
        this.game.audio.playBlade(isHammer);
      }

      const dx = vx / speed;
      const dy = vy / speed;
      const radius = isHammer ? 26 : 18;

      for (const b of this.game.physics.bodies) {
        if (b.dead || b.isSensor) continue;
        if (M.pointToSegDistSq(b.x, b.y, prevX, prevY, wx, wy) > (radius + (b.r || Math.max(b.hw, b.hh))) ** 2) continue;

        const power = M.clamp(speed / 820, 0.4, 2.5);
        if (b.invMass > 0) {
          const mult = isHammer ? 920 : 340;
          b.applyImpulse(dx * mult * power, dy * mult * power);
        }

        if (b.owner && b.owner.isRagdoll && b.limb) {
          const npc = b.owner;
          const limb = b.limb;
          this.game.heldWeaponBlood = Math.min(1, this.game.heldWeaponBlood + 0.35);
          if (isHammer) {
            npc.damageLimb(limb, 68 * power, { kind: 'blunt', x: b.x, y: b.y, nx: -dx, ny: -dy });
            if (this.game.audio) this.game.audio.playImpact(680 * power, 'flesh', 'metal');
            this.game.addShake(6 * power);
          } else {
            npc.damageLimb(limb, (isKatana ? 85 : 52) * power, { kind: 'sharp', x: b.x, y: b.y, nx: -dx, ny: -dy });
            // Clean razor dismemberment on decisive Katana or fast Knife swipe!
            if ((isKatana && speed > 520) || (!isKatana && speed > 840)) {
              npc.severLimb(limb);
            }
          }
        } else if (b.owner && b.owner.isProp) {
          b.owner.damage((isHammer ? 65 : 34) * power, wx, wy);
        }
      }
    }

    // Spray liquids & flamethrower
    handleLiquid(toolId, wx, wy, dt) {
      const type = toolId.slice(4);
      if (this.game.audio) this.game.audio.playLiquid(type);

      if (type === 'flame') {
        const angle = M.rand(-0.35, 0.35) + (this.game.mouse.vx < -20 ? Math.PI : 0);
        const dirX = Math.abs(this.game.mouse.vx) > 25 || Math.abs(this.game.mouse.vy) > 25
          ? this.game.mouse.vx : Math.cos(angle) * 260;
        const dirY = Math.abs(this.game.mouse.vx) > 25 || Math.abs(this.game.mouse.vy) > 25
          ? this.game.mouse.vy : Math.sin(angle) * 260;
        const len = Math.hypot(dirX, dirY) || 1;
        const nx = dirX / len;
        const ny = dirY / len;

        this.game.particles.burstFire(wx, wy, 4, nx * 360, ny * 360 - 40);
        if (Math.random() < 0.45) {
          this.game.particles.burstSmoke(wx + nx * 24, wy + ny * 24 - 8, 1, true, 8, 0.8);
        }
        if (Math.random() < 0.35) {
          this.game.particles.burstEmbers(wx + nx * 20, wy + ny * 20, 1, 8);
        }
        this.game.fluids.igniteNear(wx, wy, 85);
        // Boiling water/ice with Flamer creates huge billowing STEAM clouds!
        this.game.fluids.boilAt(wx + nx * 26, wy + ny * 26, 42);

        for (const b of this.game.physics.bodies) {
          if (b.dead) continue;
          if (M.distSq(wx, wy, b.x, b.y) < 75 * 75) {
            if (b.owner && b.owner.isRagdoll && b.limb) {
              b.owner.ignite(b.limb, 6.5);
            } else if (b.owner && b.owner.isProp) {
              b.owner.ignite();
            }
          }
        }
        return;
      }

      // Pour real room-filling cellular liquid stream (Shift+Hold for massive flood hose!)
      if (type === 'drain') {
        const rad = this.game.mouse.shift ? 18 : 10;
        this.game.fluids.pourStream('water', wx, wy, rad, true);
        return;
      }

      const rad = this.game.mouse.shift ? 9 : 4;
      this.game.fluids.pourStream(type, wx, wy, rad, false);
      // Slight spray droplet particles around nozzle for tactile hose feel
      if (Math.random() < 0.45) {
        const col = type === 'acid' ? '#8cff66' : (type === 'napalm' ? '#ffb74d' : (type === 'cryo' ? '#c4f8ff' : (type === 'blood' ? '#c61b24' : (type === 'heal' ? '#4bf0a5' : (type === 'mutagen' ? '#e066ff' : '#7ad2ff')))));
        this.game.particles.spawn({
          type: 'fire',
          x: wx + M.rand(-rad * 3, rad * 3),
          y: wy + M.rand(-rad * 2, rad * 2),
          vx: M.rand(-60, 60),
          vy: M.rand(20, 120),
          size: 2,
          color: col,
          life: 0.22,
          gravity: 1.0
        });
      }
    }

    // God powers!
    handleGodHold(toolId, wx, wy, dt) {
      const particles = this.game.particles;

      if (toolId === 'god_blackhole') {
        if (!this.blackHole) this.blackHole = { x: wx, y: wy, radius: 340, age: 0 };
        this.blackHole.x = wx;
        this.blackHole.y = wy;
        this.blackHole.age += dt;
        const r = Math.min(480, 260 + this.blackHole.age * 70);
        this.blackHole.radius = r;

        if (this.game.audio) this.game.audio.playGod('blackhole');
        this.game.addShake(2.2);

        // Orbiting accretion sparks
        if (Math.random() < 0.7) {
          const a = Math.random() * Math.PI * 2;
          const d = M.rand(36, 130);
          particles.spawn({
            type: 'spark',
            x: wx + Math.cos(a) * d,
            y: wy + Math.sin(a) * d,
            vx: -Math.cos(a) * 280 - Math.sin(a) * 240,
            vy: -Math.sin(a) * 280 + Math.cos(a) * 240,
            size: 2.5,
            color: M.pick(['#b57dff', '#7c4dff', '#ffffff']),
            life: 0.25,
            gravity: 0
          });
        }

        // Pull all bodies & tear limbs at the core!
        for (const b of this.game.physics.bodies) {
          if (b.dead || b.invMass === 0) continue;
          const dx = wx - b.x;
          const dy = wy - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist > r || dist < 1) continue;

          const nx = dx / dist;
          const ny = dy / dist;
          const pull = (1 - dist / r) * 4200 + 850;
          // Inward gravity + swirling tangential pull
          b.vx += (nx * pull - ny * pull * 0.32) * dt;
          b.vy += (ny * pull + nx * pull * 0.32) * dt;

          if (dist < 36 && b.owner && b.owner.isRagdoll && b.limb) {
            b.owner.damageLimb(b.limb, 120 * dt, { kind: 'explosion', x: b.x, y: b.y, nx, ny });
          }
        }
        // Drain / churn nearby liquid into the singularity!
        if (Math.random() < 0.35) {
          this.game.fluids.pourStream('water', wx, wy, 5, true);
        }
      } else if (toolId === 'god_lightning') {
        if (this.cooldown <= 0) {
          this.cooldown = 0.14;
          const topY = this.game.physics.bounds.top + 6;
          particles.addLightning(wx + M.rand(-90, 90), topY, wx, wy, '#7be3ff', 0.19);
          particles.addFlash(wx, wy, 75, '#a8f0ff', 0.08);
          particles.burstSparks(wx, wy, 20, 0, -1, '#7be3ff');
          particles.burstSmoke(wx, wy, 6, false, 10, 0.9);
          particles.burstEmbers(wx, wy, 8, 12);
          this.game.fluids.boilAt(wx, wy, 52);
          if (this.game.audio) this.game.audio.playGod('lightning');
          this.game.addShake(7);
          this.game.fluids.igniteNear(wx, wy, 90);
          this.game.fluids.conductElectricity(wx, wy, 170);

          for (const npc of this.game.ragdolls) {
            if (npc.dead) continue;
            const c = npc.getCenter();
            if (M.distSq(wx, wy, c.x, c.y) < 120 * 120) {
              npc.electrocute(1.25);
              if (Math.random() < 0.35) npc.ignite(npc.parts.torso, 4);
            }
          }
          for (const prop of this.game.props) {
            if (!prop.dead && M.distSq(wx, wy, prop.body.x, prop.body.y) < 105 * 105) {
              prop.damage(45, wx, wy);
              prop.ignite();
            }
          }
        }
      } else if (toolId === 'god_laser') {
        const ox = this.game.camera.x;
        const oy = this.game.physics.bounds.top + 8;
        const dx = wx - ox;
        const dy = wy - oy;
        const len = Math.hypot(dx, dy) || 1;
        const ndx = dx / len;
        const ndy = dy / len;

        const hits = this.game.physics.raycast(ox, oy, ndx, ndy, 2600);
        let endX = ox + ndx * 2200;
        let endY = oy + ndy * 2200;

        for (const h of hits) {
          endX = h.x;
          endY = h.y;
          if (h.isWall) {
            particles.burstSparks(h.x, h.y, 4, h.nx, h.ny, '#ff637d');
            if (Math.random() < 0.5) particles.burstSmoke(h.x, h.y, 1, false, 4, 0.7);
            if (Math.random() < 0.35) particles.burstEmbers(h.x, h.y, 1, 6);
            if (this.game.decals && Math.random() < 0.4) this.game.decals.scorch(h.x, h.y, 10);
            break;
          }
          const b = h.body;
          if (b.owner && b.owner.isRagdoll && b.limb) {
            b.owner.damageLimb(b.limb, 280 * dt, { kind: 'sharp', x: h.x, y: h.y, nx: -ndx, ny: -ndy });
            b.limb.burn = Math.min(1, b.limb.burn + dt * 1.4);
            if (Math.random() < dt * 20) {
              particles.burstFire(h.x, h.y, 2, 0, -60);
              particles.burstBlood(h.x, h.y, 4, ndx, ndy, 320, b.owner.cfg.blood);
            }
          } else if (b.owner && b.owner.isProp) {
            b.owner.damage(190 * dt, h.x, h.y);
            b.owner.ignite();
            particles.burstSparks(h.x, h.y, 4, h.nx, h.ny, '#ff738a');
            break;
          }
        }

        this.activeBeam = { x1: ox, y1: oy, x2: endX, y2: endY, color: '#ff3b5c' };
        this.game.fluids.igniteNear(endX, endY, 65);
        if (Math.random() < 0.45) this.game.fluids.boilAt(endX, endY, 34);
        if (this.game.audio) this.game.audio.playGod('laser');
      } else if (toolId === 'god_vortex') {
        if (this.game.audio) this.game.audio.playGod('vortex');
        const r = 240;
        for (const b of this.game.physics.bodies) {
          if (b.dead || b.invMass === 0) continue;
          const dx = wx - b.x;
          const dy = wy - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist > r || dist < 1) continue;
          const nx = dx / dist;
          const ny = dy / dist;
          // Levitate & swirl smoothly with mouse velocity!
          b.vx += (nx * 1400 - ny * 1100 + this.game.mouse.vx * 2.2 - b.vx * 2.4) * dt;
          b.vy += (ny * 1400 + nx * 1100 + this.game.mouse.vy * 2.2 - b.vy * 2.4) * dt;
        }
        if (Math.random() < 0.45) {
          const a = Math.random() * Math.PI * 2;
          particles.spawn({
            type: 'spark',
            x: wx + Math.cos(a) * M.rand(20, 120),
            y: wy + Math.sin(a) * M.rand(20, 120),
            vx: -Math.sin(a) * 200,
            vy: Math.cos(a) * 200,
            size: 2.5,
            color: '#58d68d',
            life: 0.25,
            gravity: 0
          });
        }
      } else if (toolId === 'god_vaporize') {
        const r = 46;
        for (const b of this.game.physics.bodies) {
          if (b.dead || b.isSensor) continue;
          if (M.distSq(wx, wy, b.x, b.y) > r * r) continue;

          // Turn limb or prop directly into rising glowing pixel ash!
          for (let k = 0; k < 14; k++) {
            particles.spawn({
              type: 'fire',
              x: b.x + M.rand(-12, 12),
              y: b.y + M.rand(-12, 12),
              vx: M.rand(-45, 45),
              vy: M.rand(-160, -40),
              size: M.rand(2.5, 5),
              color: M.pick(['#ffffff', '#ffb74d', '#ff6e42', '#474c54']),
              life: M.rand(0.4, 1.1),
              gravity: -0.25,
              drag: 0.96
            });
          }
          if (this.game.audio) this.game.audio.playGod('vaporize');

          if (b.owner && b.owner.isRagdoll && b.limb) {
            const npc = b.owner;
            const limb = b.limb;
            limb.crushed = true;
            limb.severed = true;
            b.dead = true;
            for (const j of npc.jointList) {
              if (j.partA === limb || j.partB === limb) j.broken = true;
            }
            if (limb.name === 'head') npc.headPopped = true;
            if (limb.name === 'head' || limb.name === 'torso') npc.kill(true);
          } else if (b.owner && b.owner.isProp) {
            b.owner.remove();
          }
        }
      }
    }

    handleGodClick(toolId, wx, wy) {
      if (toolId === 'god_shockwave') {
        const r = 340;
        this.game.particles.addShockwave(wx, wy, r, '#e6f0ff', 0.32, 6);
        this.game.particles.addShockwave(wx, wy, r * 0.65, '#7be3ff', 0.22, 3);
        this.game.particles.burstDust(wx, wy, 14, 0, -0.4, null, 240);
        this.game.particles.burstSteam(wx, wy, 6, 18, 95);
        if (this.game.audio) this.game.audio.playGod('shockwave');
        this.game.addShake(11);

        for (const b of this.game.physics.bodies) {
          if (b.dead || b.invMass === 0) continue;
          const dx = b.x - wx;
          const dy = b.y - wy;
          const d = Math.hypot(dx, dy);
          if (d > r || d < 1) continue;
          const p = (1 - d / r) * 1850;
          b.applyImpulse((dx / d) * p * b.mass, ((dy / d) - 0.25) * p * b.mass);
          if (b.owner && b.owner.isRagdoll) {
            b.owner.stunTimer = Math.max(b.owner.stunTimer, 1.4);
            b.owner.vocalize('scream');
          }
        }
      }
    }

    releaseBlackHole() {
      if (!this.blackHole) return;
      const { x, y, radius } = this.blackHole;
      this.blackHole = null;
      // Violent radial slingshot release!
      this.game.particles.addShockwave(x, y, radius * 0.9, '#c38fff', 0.34, 6);
      if (this.game.audio) this.game.audio.playGod('shockwave');
      this.game.addShake(12);
      for (const b of this.game.physics.bodies) {
        if (b.dead || b.invMass === 0) continue;
        const dx = b.x - x;
        const dy = b.y - y;
        const d = Math.hypot(dx, dy);
        if (d < radius && d > 1) {
          const f = (1 - d / radius) * 1650;
          b.vx += (dx / d) * f;
          b.vy += (dy / d) * f;
        }
      }
    }
  }

  D.WeaponSystem = WeaponSystem;
})(window.Dinker);
