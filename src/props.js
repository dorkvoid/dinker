window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  let nextPropId = 1;

  const PROP_DEFS = {
    crate:    { shape: 'box', hw: 24, hh: 24, mass: 5.5, hp: 70, material: 'wood', restitution: 0.14, friction: 0.65 },
    barrel:   { shape: 'box', hw: 17, hh: 26, mass: 7.5, hp: 48, material: 'metal', restitution: 0.16, friction: 0.55 },
    steel:    { shape: 'box', hw: 26, hh: 26, mass: 18, hp: 9999, material: 'metal', restitution: 0.1, friction: 0.6 },
    anvil:    { shape: 'box', hw: 28, hh: 18, mass: 42, hp: 9999, material: 'metal', restitution: 0.05, friction: 0.75 },
    spikes:   { shape: 'box', hw: 34, hh: 10, mass: 14, hp: 9999, material: 'metal', restitution: 0.05, friction: 0.85 },
    bounce:   { shape: 'box', hw: 34, hh: 10, mass: 16, hp: 9999, material: 'rubber', restitution: 0.6, friction: 0.7 },
    saw:      { shape: 'circle', r: 24, mass: 12, hp: 9999, material: 'metal', restitution: 0.12, friction: 0.4 },
    thruster: { shape: 'box', hw: 14, hh: 9, mass: 2.2, hp: 80, material: 'metal', restitution: 0.15, friction: 0.5 },
    turret:   { shape: 'box', hw: 18, hh: 18, mass: 15, hp: 140, material: 'metal', restitution: 0.08, friction: 0.85 },
    knife:    { shape: 'box', hw: 14, hh: 3.5, mass: 0.85, hp: 9999, material: 'metal', restitution: 0.12, friction: 0.45 },
    grenade:  { shape: 'circle', r: 8.5, mass: 0.9, hp: 40, material: 'metal', restitution: 0.42, friction: 0.45 },
    c4:       { shape: 'box', hw: 10, hh: 6, mass: 0.6, hp: 35, material: 'metal', restitution: 0.1, friction: 0.8 },
    mine:     { shape: 'box', hw: 13, hh: 5, mass: 2.0, hp: 25, material: 'metal', restitution: 0.05, friction: 0.95 },
    nuke:     { shape: 'box', hw: 18, hh: 13, mass: 9.0, hp: 50, material: 'metal', restitution: 0.1, friction: 0.75 },
    gun_pistol:  { shape: 'box', hw: 11, hh: 6, mass: 1.1, hp: 9999, material: 'metal', restitution: 0.18, friction: 0.5 },
    gun_shotgun: { shape: 'box', hw: 20, hh: 5.5, mass: 2.2, hp: 9999, material: 'metal', restitution: 0.16, friction: 0.5 },
    gun_smg:     { shape: 'box', hw: 15, hh: 6.5, mass: 1.7, hp: 9999, material: 'metal', restitution: 0.16, friction: 0.5 }
  };

  class Prop {
    constructor(game, kind, x, y, opts = {}) {
      this.id = nextPropId++;
      this.game = game;
      this.kind = kind;
      this.isProp = true;
      this.dead = false;

      const def = PROP_DEFS[kind] || PROP_DEFS.crate;
      this.hp = def.hp;
      this.maxHp = def.hp;
      this.onFire = false;
      this.fireTimer = 0;
      this.bloodiness = 0;
      this.active = opts.active !== undefined ? opts.active : (kind === 'saw' || kind === 'turret' || kind === 'mine');
      this.timer = 0;
      this.fuse = kind === 'grenade' ? 2.5 : (kind === 'nuke' ? 2.4 : 0);
      this.bounceAnim = 0;
      this.aimAngle = 0;
      this.fireCooldown = 0;
      this.holder = null;
      this.isGun = kind.startsWith('gun_');
      this.gunType = this.isGun ? kind.slice(4) : null;
      this.sawSpin = 0;
      this.armTimer = kind === 'mine' ? 0.65 : 0;

      this.body = game.physics.addBody({
        shape: def.shape,
        x, y,
        hw: def.hw,
        hh: def.hh,
        r: def.r,
        mass: def.mass,
        angle: opts.angle || 0,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        angVel: opts.angVel || 0,
        restitution: def.restitution,
        friction: def.friction,
        material: def.material,
        category: CFG.CAT.PROP,
        mask: CFG.CAT.WORLD | CFG.CAT.PROP | CFG.CAT.LIMB | CFG.CAT.SEVERED,
        frozen: !!opts.frozen,
        owner: this
      });
    }

    toggle() {
      if (this.kind === 'c4') {
        this.detonate();
        return;
      }
      if (this.kind === 'nuke' || this.kind === 'barrel' || this.kind === 'mine') {
        this.detonate();
        return;
      }
      this.active = !this.active;
      if (this.game.audio) this.game.audio.playClick(this.active ? 760 : 420);
    }

    ignite() {
      if (this.kind === 'crate') {
        this.onFire = true;
        this.fireTimer = Math.max(this.fireTimer, 7);
      } else if (this.kind === 'barrel') {
        this.onFire = true;
        this.fireTimer = Math.max(this.fireTimer, 1.4);
      }
    }

    damage(amount, hx, hy) {
      if (this.dead) return;
      if (this.maxHp >= 9000) {
        this.game.particles.burstSparks(hx || this.body.x, hy || this.body.y, 4, 0, -1, '#ffd978');
        return;
      }
      this.hp -= amount;
      if (this.kind === 'crate') {
        this.game.particles.burstWood(hx || this.body.x, hy || this.body.y, 4);
      } else if (this.kind === 'barrel' && this.hp > 0 && this.hp < this.maxHp * 0.55) {
        this.ignite();
      }
      if (this.hp <= 0) {
        if (this.kind === 'barrel' || this.kind === 'grenade' || this.kind === 'c4' || this.kind === 'mine' || this.kind === 'nuke') {
          this.detonate();
        } else if (this.kind === 'crate') {
          this.game.particles.burstWood(this.body.x, this.body.y, 18);
          if (this.game.audio) this.game.audio.playImpact(600, 'wood', 'wood');
          this.remove();
        } else {
          this.game.particles.burstSparks(this.body.x, this.body.y, 18, 0, -1, '#ff9d42');
          this.game.particles.burstSmoke(this.body.x, this.body.y, 8);
          this.remove();
        }
      }
    }

    detonate() {
      if (this.dead) return;
      const x = this.body.x;
      const y = this.body.y;
      const kind = this.kind;
      this.remove();

      if (kind === 'nuke') {
        this.game.weapons.explode(x, y, { radius: 460, force: 2600, damage: 340, fire: true, nuke: true });
      } else if (kind === 'c4') {
        this.game.weapons.explode(x, y, { radius: 270, force: 1650, damage: 180, fire: true });
      } else if (kind === 'barrel') {
        this.game.weapons.explode(x, y, { radius: 260, force: 1450, damage: 155, fire: true });
      } else if (kind === 'mine') {
        this.game.weapons.explode(x, y, { radius: 210, force: 1550, damage: 165, fire: true, upwardBias: 0.7 });
      } else {
        this.game.weapons.explode(x, y, { radius: 225, force: 1350, damage: 140, fire: false });
      }
    }

    update(dt) {
      if (this.dead) return;
      this.timer += dt;
      if (this.bounceAnim > 0) this.bounceAnim = Math.max(0, this.bounceAnim - dt * 5);
      if (this.armTimer > 0) this.armTimer -= dt;

      // Burning crates & barrels with thick dark smoke & glowing embers
      if (this.onFire) {
        this.fireTimer -= dt;
        if (Math.random() < dt * 18) {
          this.game.particles.burstFire(this.body.x, this.body.y - 10, 1, this.body.vx * 0.2, -95);
        }
        if (Math.random() < dt * 10) {
          this.game.particles.burstSmoke(this.body.x, this.body.y - 16, 1, true, 8, 0.8);
        }
        if (Math.random() < dt * 5) {
          this.game.particles.burstEmbers(this.body.x, this.body.y - 10, 1, 8);
        }
        if (this.kind === 'crate') {
          this.hp -= dt * 12;
          if (this.hp <= 0) this.damage(10);
        } else if (this.kind === 'barrel') {
          if (this.fireTimer <= 0) this.detonate();
        }
      }

      // Timed explosives
      if (this.kind === 'grenade' || this.kind === 'nuke') {
        this.fuse -= dt;
        if (this.fuse <= 0) {
          this.detonate();
          return;
        }
      }

      // Spinning sawblade
      if (this.kind === 'saw' && this.active) {
        this.sawSpin += dt * 26;
        this.body.angle = this.sawSpin;
        // Shred nearby limbs & crates!
        const sx = this.body.x;
        const sy = this.body.y;
        const rad = this.body.r + 7;
        for (const b of this.game.physics.bodies) {
          if (b === this.body || b.dead || b.isSensor) continue;
          if (M.distSq(sx, sy, b.x, b.y) > (rad + 22) * (rad + 22)) continue;
          if (!b.containsPoint(sx, sy, rad)) continue;

          if (b.owner && b.owner.isRagdoll && b.limb) {
            const npc = b.owner;
            const limb = b.limb;
            this.bloodiness = Math.min(1, this.bloodiness + dt * 2.5);
            const dx = b.x - sx;
            const dy = b.y - sy;
            const d = Math.hypot(dx, dy) || 1;
            // Tangential spin fling + brutal slash damage!
            b.vx += (-dy / d) * 420 * dt * 14 + (dx / d) * 180 * dt * 14;
            b.vy += (dx / d) * 420 * dt * 14 + (dy / d) * 180 * dt * 14;
            npc.damageLimb(limb, 155 * dt, { kind: 'sharp', x: sx + (dx / d) * this.body.r, y: sy + (dy / d) * this.body.r, nx: dx / d, ny: dy / d });
            if (Math.random() < dt * 16) {
              this.game.particles.burstBlood(sx + (dx / d) * this.body.r, sy + (dy / d) * this.body.r, 5, -dy / d, dx / d, 360, npc.cfg.blood);
            }
            if (this.game.audio) this.game.audio.playChainsaw();
          } else if (b.owner && b.owner.isProp && b.owner.kind === 'crate') {
            b.owner.damage(85 * dt, sx, sy);
          } else if (b.material === 'metal' && Math.random() < dt * 14) {
            this.game.particles.burstSparks(sx, sy, 2, M.rand(-1, 1), -1, '#ffd978');
          }
        }
      }

      // Rocket thruster propulsion
      if (this.kind === 'thruster' && this.active && !this.body.frozen) {
        const fx = Math.cos(this.body.angle);
        const fy = Math.sin(this.body.angle);
        const thrust = 4400;
        this.body.applyForce(fx * thrust, fy * thrust, dt);
        // Also transfer thrust to welded host body for super snappy acceleration
        for (const w of this.game.physics.welds) {
          if (!w.broken && w.bodyB === this.body && w.bodyA && w.bodyA.invMass > 0) {
            w.bodyA.applyForce(fx * thrust * 0.85, fy * thrust * 0.85, dt);
          }
        }
        if (Math.random() < dt * 48) {
          const ex = this.body.x - fx * 16;
          const ey = this.body.y - fy * 16;
          this.game.particles.burstFire(ex, ey, 2, -fx * 320, -fy * 320);
          this.game.particles.burstSteam(ex - fx * 6, ey - fy * 6, 2, 6, 75);
          if (Math.random() < 0.35) this.game.particles.burstSparks(ex, ey, 1, -fx, -fy, '#ffd978');
        }
        if (this.game.audio) this.game.audio.playLiquid('flame');
      }

      // Auto-turret tracking & firing
      if (this.kind === 'turret' && this.active) {
        if (this.fireCooldown > 0) this.fireCooldown -= dt;
        let target = null;
        let bestDist = 780;
        for (const npc of this.game.ragdolls) {
          if (npc.dead || !npc.alive) continue;
          const c = npc.getCenter();
          const d = M.dist(this.body.x, this.body.y, c.x, c.y);
          if (d < bestDist) {
            bestDist = d;
            target = c;
          }
        }
        if (target) {
          const desired = Math.atan2(target.y - (this.body.y - 6), target.x - this.body.x);
          this.aimAngle += M.angleDiff(desired, this.aimAngle) * Math.min(1, dt * 8);
          if (Math.abs(M.angleDiff(desired, this.aimAngle)) < 0.16 && this.fireCooldown <= 0) {
            this.fireCooldown = 0.22;
            const mx = this.body.x + Math.cos(this.aimAngle) * 26;
            const my = this.body.y - 6 + Math.sin(this.aimAngle) * 26;
            this.game.weapons.fireGunFrom('smg', mx, my, this.aimAngle + M.rand(-0.04, 0.04), this);
          }
        } else {
          // Idle sweeping scan
          this.aimAngle = Math.sin(this.timer * 1.1) * 0.55;
        }
      }
    }

    onImpact(other, cx, cy, nx, ny, speed) {
      if (this.dead) return;

      // Landmine trigger!
      if (this.kind === 'mine' && this.active && this.armTimer <= 0 && other && speed > 55) {
        this.detonate();
        return;
      }

      // Bounce pad launch!
      if (this.kind === 'bounce' && other && other.invMass > 0) {
        const upX = Math.sin(this.body.angle);
        const upY = -Math.cos(this.body.angle);
        const launch = 1280;
        other.vx += upX * launch;
        other.vy += upY * launch;
        if (other.owner && other.owner.isRagdoll) {
          for (const p of other.owner.partList) {
            if (!p.crushed && !p.severed) {
              p.body.vx += upX * launch * 0.45;
              p.body.vy += upY * launch * 0.45;
            }
          }
          other.owner.vocalize('scream');
        }
        this.bounceAnim = 1.0;
        // Pneumatic air-burst steam puff from piston!
        this.game.particles.burstSteam(this.body.x + upX * 8, this.body.y + upY * 8, 8, 16, 110);
        if (this.game.audio) this.game.audio.playGod('shockwave');
        return;
      }

      // Spike strip impaling!
      if (this.kind === 'spikes' && other && other.owner && other.owner.isRagdoll && speed > 210) {
        const npc = other.owner;
        const limb = other.limb;
        this.bloodiness = Math.min(1, this.bloodiness + 0.35);
        npc.damageLimb(limb, speed * 0.14, { kind: 'sharp', x: cx, y: cy, nx, ny });
        // Pin limb onto spike strip if not already welded!
        const alreadyPinned = this.game.physics.welds.some(w => !w.broken && w.bodyB === other && w.bodyA === this.body);
        if (!alreadyPinned && speed > 270) {
          const locA = this.body.worldToLocal(cx, cy);
          const locB = other.worldToLocal(cx, cy);
          this.game.physics.addWeld({
            bodyA: this.body,
            bodyB: other,
            ax: locA.x, ay: locA.y,
            bx: locB.x, by: locB.y,
            breakForce: 1550,
            tag: 'stab'
          });
        }
        return;
      }

      // Loose knife impaling on fast throw!
      if (this.kind === 'knife' && other && other.owner && other.owner.isRagdoll && speed > 280) {
        const npc = other.owner;
        const limb = other.limb;
        this.bloodiness = Math.min(1, this.bloodiness + 0.4);
        npc.damageLimb(limb, speed * 0.12, { kind: 'sharp', x: cx, y: cy, nx, ny });
        const alreadyStabbed = this.game.physics.welds.some(w => !w.broken && w.bodyB === this.body);
        if (!alreadyStabbed) {
          const locA = other.worldToLocal(cx, cy);
          this.game.physics.addWeld({
            bodyA: other,
            bodyB: this.body,
            ax: locA.x, ay: locA.y,
            bx: 8, by: 0,
            breakForce: 1100,
            tag: 'stab'
          });
          if (this.game.audio) this.game.audio.playDismember(npc.cfg.isAndroid);
        }
        return;
      }

      // Explosive barrel detonation on heavy slam
      if (this.kind === 'barrel' && speed > 560) {
        this.damage((speed - 420) * 0.16, cx, cy);
      }

      // Wooden crate splintering
      if (this.kind === 'crate' && speed > 440) {
        this.damage((speed - 360) * 0.15, cx, cy);
      }

      // Anvil bone-crushing!
      if (this.kind === 'anvil' && other && other.owner && other.owner.isRagdoll && speed > 220) {
        const npc = other.owner;
        const limb = other.limb;
        npc.damageLimb(limb, speed * 0.25, { kind: 'blunt', x: cx, y: cy, nx, ny });
        if (limb.name === 'head' && speed > 390) {
          npc.popHead(nx, ny);
        }
      }
    }

    remove() {
      this.dead = true;
      this.body.dead = true;
      if (this.holder && this.holder.ai.heldWeapon === this) {
        this.holder.ai.heldWeapon = null;
      }
    }
  }

  D.PROP_DEFS = PROP_DEFS;
  D.Prop = Prop;
})(window.Dinker);
