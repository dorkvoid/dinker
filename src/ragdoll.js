window.Dinker = window.Dinker || {};

(function (D) {
  const CFG = D.CONFIG;
  const M = D.Math;

  let nextRagdollId = 1;
  let nextCollisionGroup = 10;

  const ARCHETYPES = {
    subject: {
      name: 'Subject',
      scale: 1.22,
      massScale: 1.0,
      skin: '#cfd5dc',
      skinShade: '#a4adb8',
      torsoColor: '#c4cbd4',
      pelvisColor: '#3a424e',
      accentColor: '#e05a47',
      armor: 0,
      hpScale: 1.0,
      blood: CFG.COLORS.BLOOD_RED,
      isAndroid: false,
      bravery: 0.35,
      aggression: 0.15,
      voicePitch: 1.0
    },
    civilian: {
      name: 'Civilian',
      scale: 1.18,
      massScale: 0.92,
      skin: '#e0c4ae',
      skinShade: '#bd9d84',
      torsoColor: '#56789c',
      pelvisColor: '#2f3a4a',
      accentColor: '#8fb4db',
      armor: 0,
      hpScale: 0.85,
      blood: CFG.COLORS.BLOOD_RED,
      isAndroid: false,
      bravery: 0.1,
      aggression: 0.05,
      voicePitch: 1.15
    },
    guard: {
      name: 'Guard',
      scale: 1.26,
      massScale: 1.15,
      skin: '#d9bfa9',
      skinShade: '#b0947d',
      torsoColor: '#334652',
      pelvisColor: '#252e36',
      accentColor: '#e5b249',
      armor: 0.38,
      hpScale: 1.45,
      blood: CFG.COLORS.BLOOD_RED,
      isAndroid: false,
      bravery: 0.85,
      aggression: 0.72,
      voicePitch: 0.86
    },
    heavy: {
      name: 'Heavy',
      scale: 1.44,
      massScale: 1.8,
      skin: '#c4a695',
      skinShade: '#9c7d6c',
      torsoColor: '#5e3d35',
      pelvisColor: '#2c2524',
      accentColor: '#d96b43',
      armor: 0.25,
      hpScale: 2.1,
      blood: CFG.COLORS.BLOOD_RED,
      isAndroid: false,
      bravery: 0.9,
      aggression: 0.82,
      voicePitch: 0.68
    },
    android: {
      name: 'Android',
      scale: 1.25,
      massScale: 1.35,
      skin: '#7e91a3',
      skinShade: '#536475',
      torsoColor: '#3d4c5c',
      pelvisColor: '#27323d',
      accentColor: '#59c9e8',
      armor: 0.42,
      hpScale: 1.7,
      blood: CFG.COLORS.BLOOD_ANDROID,
      isAndroid: true,
      bravery: 1.0,
      aggression: 0.55,
      voicePitch: 0.95
    }
  };

  class Ragdoll {
    constructor(game, x, y, type = 'subject') {
      this.id = nextRagdollId++;
      this.game = game;
      this.type = type;
      this.cfg = ARCHETYPES[type] || ARCHETYPES.subject;
      this.group = nextCollisionGroup++;
      this.isRagdoll = true;

      // Vital state
      this.alive = true;
      this.blood = 100;
      this.oxygen = 100;
      this.consciousness = 100;
      this.pain = 0;
      this.stunTimer = 0;
      this.spawnGrace = 0.45;
      this.rage = false;
      this.pulseTimer = 0;
      this.voiceCooldown = 0;
      this.headPopped = false;
      this.facing = Math.random() < 0.5 ? 1 : -1;
      this.submerged = 0;
      this.headSubmerged = false;

      // AI state populated & controlled by src/ai.js
      this.ai = {
        state: 'idle', // idle | patrol | panic | fight | crawl | ko
        timer: M.rand(0.5, 2.5),
        walkDir: 0,
        walkPhase: Math.random() * Math.PI * 2,
        targetX: x,
        threatX: x,
        threatY: y,
        targetNpc: null,
        heldWeapon: null,
        attackCooldown: 0,
        emotion: 'neutral', // neutral | alert | scared | pain | angry | ko | dead
        lookAngle: 0,
        alertLevel: 0
      };

      this.parts = {};
      this.partList = [];
      this.joints = {};
      this.jointList = [];
      this.dead = false;

      this._build(x, y);
    }

    _makeLimb(name, opts) {
      const s = this.cfg.scale;
      const ms = this.cfg.massScale;
      const body = this.game.physics.addBody({
        shape: opts.shape || 'box',
        x: opts.x,
        y: opts.y,
        hw: (opts.hw || 6) * s,
        hh: (opts.hh || 14) * s,
        r: (opts.r || 12) * s,
        mass: (opts.mass || 1.2) * ms,
        restitution: 0.08,
        friction: name.startsWith('shin') ? 0.88 : 0.52,
        linearDamping: 0.14,
        angularDamping: 0.25,
        category: CFG.CAT.LIMB,
        mask: CFG.CAT.WORLD | CFG.CAT.PROP | CFG.CAT.LIMB | CFG.CAT.SEVERED,
        collisionGroup: this.group,
        material: this.cfg.isAndroid ? 'metal' : 'flesh',
        owner: this,
        partName: name
      });

      const limb = {
        name,
        body,
        hp: (opts.hp || 100) * this.cfg.hpScale,
        maxHp: (opts.hp || 100) * this.cfg.hpScale,
        severed: false,
        broken: false,
        bleeding: 0,
        burn: 0,
        onFire: false,
        fireTimer: 0,
        freeze: 0,
        acid: 0,
        electro: 0,
        bloodCoat: 0,
        bruise: 0,
        crushed: false,
        wounds: [],
        zIndex: opts.zIndex || 0
      };

      body.limb = limb;
      this.parts[name] = limb;
      this.partList.push(limb);
      return limb;
    }

    _link(name, partA, partB, ax, ay, bx, by, minA, maxA, breakForce) {
      const s = this.cfg.scale;
      const j = this.game.physics.addJoint({
        name,
        bodyA: partA.body,
        bodyB: partB.body,
        ax: ax * s,
        ay: ay * s,
        bx: bx * s,
        by: by * s,
        minAngle: minA,
        maxAngle: maxA,
        breakForce: breakForce * this.cfg.hpScale * this.cfg.massScale,
        onBreak: (joint) => this._onJointBroken(joint)
      });
      j.partA = partA;
      j.partB = partB;
      this.joints[name] = j;
      this.jointList.push(j);
      return j;
    }

    _build(cx, cy) {
      const s = this.cfg.scale;
      // Flat-to-camera proportions with sweet-spot People Playground HP (sturdy vs falls, lethal vs guns/blasts!)
      const head = this._makeLimb('head', { shape: 'circle', x: cx, y: cy - 35 * s, r: 12 * s, mass: 1.3, hp: 95, zIndex: 4 });
      const torso = this._makeLimb('torso', { x: cx, y: cy - 8 * s, hw: 11, hh: 15, mass: 3.4, hp: 140, zIndex: 3 });
      const pelvis = this._makeLimb('pelvis', { x: cx, y: cy + 14 * s, hw: 10, hh: 7.5, mass: 2.3, hp: 115, zIndex: 2 });

      // Arms mounted cleanly at outer left & right shoulders
      const uArmL = this._makeLimb('uArmL', { x: cx - 14 * s, y: cy - 8 * s, hw: 4.5, hh: 11.5, mass: 0.85, hp: 65, zIndex: 5 });
      const fArmL = this._makeLimb('fArmL', { x: cx - 14 * s, y: cy + 13 * s, hw: 4.2, hh: 11.5, mass: 0.7, hp: 60, zIndex: 6 });
      const uArmR = this._makeLimb('uArmR', { x: cx + 14 * s, y: cy - 8 * s, hw: 4.5, hh: 11.5, mass: 0.85, hp: 65, zIndex: 5 });
      const fArmR = this._makeLimb('fArmR', { x: cx + 14 * s, y: cy + 13 * s, hw: 4.2, hh: 11.5, mass: 0.7, hp: 60, zIndex: 6 });

      // Legs mounted clearly under left & right hips (feet end at cy + 72 * s)
      const thighL = this._makeLimb('thighL', { x: cx - 6 * s, y: cy + 32 * s, hw: 5.0, hh: 14, mass: 1.4, hp: 80, zIndex: 1 });
      const shinL = this._makeLimb('shinL', { x: cx - 6 * s, y: cy + 58 * s, hw: 4.6, hh: 14, mass: 1.2, hp: 75, zIndex: 1 });
      const thighR = this._makeLimb('thighR', { x: cx + 6 * s, y: cy + 32 * s, hw: 5.0, hh: 14, mass: 1.4, hp: 80, zIndex: 2 });
      const shinR = this._makeLimb('shinR', { x: cx + 6 * s, y: cy + 58 * s, hw: 4.6, hh: 14, mass: 1.2, hp: 75, zIndex: 2 });

      // Articulated joints (symmetric knee range so walking left & right both bend cleanly!)
      this._link('neck', torso, head, 0, -15, 0, 12, -0.62, 0.62, 4200);
      this._link('waist', torso, pelvis, 0, 14, 0, -7, -0.48, 0.48, 5600);

      this._link('shoulderL', torso, uArmL, -11, -11, 0, -10, -2.8, 2.8, 3400);
      this._link('elbowL', uArmL, fArmL, 0, 10, 0, -10, -2.35, 2.35, 3000);
      this._link('shoulderR', torso, uArmR, 11, -11, 0, -10, -2.8, 2.8, 3400);
      this._link('elbowR', uArmR, fArmR, 0, 10, 0, -10, -2.35, 2.35, 3000);

      this._link('hipL', pelvis, thighL, -5.5, 6, 0, -12, -1.65, 1.65, 4200);
      this._link('kneeL', thighL, shinL, 0, 12, 0, -12, -1.9, 1.9, 3600);
      this._link('hipR', pelvis, thighR, 5.5, 6, 0, -12, -1.65, 1.65, 4200);
      this._link('kneeR', thighR, shinR, 0, 12, 0, -12, -1.9, 1.9, 3600);
    }

    _onJointBroken(joint) {
      const partB = joint.partB;
      const partA = joint.partA;
      partB.severed = true;
      partB.body.collisionGroup = 0;
      partB.body.category = CFG.CAT.SEVERED;
      partA.bleeding = Math.min(10, partA.bleeding + 4.5);
      partB.bleeding = Math.min(10, partB.bleeding + 3.0);

      // Severing child chain marks downstream limbs as severed too
      const chainMap = {
        shoulderL: ['fArmL'],
        shoulderR: ['fArmR'],
        hipL: ['shinL'],
        hipR: ['shinR'],
        waist: ['thighL', 'shinL', 'thighR', 'shinR']
      };
      if (chainMap[joint.name]) {
        for (const childName of chainMap[joint.name]) {
          const ch = this.parts[childName];
          if (ch) {
            ch.severed = true;
            ch.body.collisionGroup = 0;
            ch.body.category = CFG.CAT.SEVERED;
          }
        }
      }

      // Give the detached limb a crisp separation pop & tumble so it visibly falls off the body!
      const dx = partB.body.x - partA.body.x;
      const dy = partB.body.y - partA.body.y;
      const dLen = Math.hypot(dx, dy) || 1;
      partB.body.vx += (dx / dLen) * 150 + M.rand(-75, 75);
      partB.body.vy += (dy / dLen) * 80 - M.rand(60, 130);
      partB.body.angVel += M.rand(-14, 14);
      joint.motorStrength = 0;

      const pos = partA.body.localToWorld(joint.ax, joint.ay);
      this.game.particles.burstBlood(pos.x, pos.y, 28, dx / dLen, -0.8, 380, this.cfg.blood);
      this.game.particles.burstGore(pos.x, pos.y, 7, this.cfg.blood, true);
      if (this.game.fluids && this.game.fluids.addDrop) {
        this.game.fluids.addDrop(this.cfg.isAndroid ? 'cryo' : 'blood', pos.x, pos.y, 2);
      }
      if (this.game.audio) {
        this.game.audio.playDismember(this.cfg.isAndroid);
      }
      this.game.triggerHitstop(0.025);
      this.game.addShake(6.5);

      this.pain = Math.min(100, this.pain + 65);
      this.stunTimer = Math.max(this.stunTimer, 1.8);

      if (joint.name === 'neck' || joint.name === 'waist') {
        this.kill(true);
      } else {
        this.vocalize('scream');
      }
    }

    severJoint(jointName) {
      const j = this.joints[jointName];
      if (!j || j.broken) return false;
      j.broken = true;
      this._onJointBroken(j);
      return true;
    }

    severLimb(limb) {
      if (!limb || limb.crushed) return false;
      if (limb.name === 'torso') {
        return this.severJoint('waist');
      }
      for (const j of this.jointList) {
        if (!j.broken && j.partB === limb) {
          return this.severJoint(j.name);
        }
      }
      return false;
    }

    popHead(dirX = 0, dirY = -1) {
      if (this.headPopped) return;
      this.headPopped = true;
      const head = this.parts.head;
      const hx = head.body.x;
      const hy = head.body.y;
      head.crushed = true;
      head.severed = true;
      head.body.dead = true;
      if (this.joints.neck) this.joints.neck.broken = true;
      this.parts.torso.bleeding = 9;

      this.game.particles.burstBlood(hx, hy, 45, dirX, dirY, 480, this.cfg.blood);
      this.game.particles.burstGore(hx, hy, 14, this.cfg.blood, true);
      if (this.game.decals) {
        this.game.decals.splatterBlood(hx, hy, 2.5, this.cfg.blood, dirX, dirY);
      }
      if (this.game.audio) {
        this.game.audio.playHeadPop(this.cfg.isAndroid);
      }
      this.game.triggerHitstop(0.038);
      this.game.addShake(11);
      this.kill(true);
    }

    shatterFrozenLimb(limb) {
      if (limb.crushed) return;
      const bx = limb.body.x;
      const by = limb.body.y;
      limb.crushed = true;
      limb.severed = true;
      limb.body.dead = true;

      for (const j of this.jointList) {
        if (j.partA === limb || j.partB === limb) {
          j.broken = true;
        }
      }

      this.game.particles.burstIce(bx, by, 26);
      this.game.particles.burstGore(bx, by, 6, this.cfg.blood, false);
      if (this.game.audio) this.game.audio.playShatter();
      this.game.addShake(7);

      if (limb.name === 'head' || limb.name === 'torso') {
        if (limb.name === 'head') this.headPopped = true;
        this.kill(true);
      } else {
        this.pain = Math.min(100, this.pain + 55);
        this.vocalize('scream');
      }
    }

    damageLimb(limb, amount, opts = {}) {
      if (!limb || limb.crushed) return;
      const kind = opts.kind || 'blunt'; // blunt | sharp | bullet | fire | acid | electric | explosion
      const hitX = opts.x != null ? opts.x : limb.body.x;
      const hitY = opts.y != null ? opts.y : limb.body.y;
      const nx = opts.nx || 0;
      const ny = opts.ny || -1;

      // Scale incoming damage by user's NPC Durability setting
      const dur = D.SETTINGS ? Math.max(0.25, D.SETTINGS.npcDurability) : 1.0;
      let dmg = amount / dur;
      if ((limb.name === 'torso' || limb.name === 'pelvis') && this.cfg.armor > 0 && kind !== 'acid' && kind !== 'electric') {
        dmg *= (1 - this.cfg.armor);
      }

      // Explosions & heavy bullet hits stagger active standing muscles so knockback truly ragdolls them!
      if (kind === 'explosion' && dmg > 10) {
        this.stunTimer = Math.max(this.stunTimer, 1.4);
      } else if (kind === 'bullet' && dmg > 14) {
        this.stunTimer = Math.max(this.stunTimer, dmg > 36 ? 0.55 : 0.24);
      }

      // Frozen limbs shatter dramatically on blunt/explosion/bullet impact!
      if (limb.freeze > 0.62 && (kind === 'blunt' || kind === 'explosion' || kind === 'bullet' || kind === 'sharp') && dmg > 24) {
        this.shatterFrozenLimb(limb);
        return;
      }

      limb.hp -= dmg;
      this.pain = Math.min(100, this.pain + dmg * 0.7);
      limb.bruise = Math.min(1, limb.bruise + dmg * 0.008);

      // Visible local wound mark on limb
      if ((kind === 'bullet' || kind === 'sharp' || kind === 'explosion') && limb.wounds.length < 10) {
        const loc = limb.body.worldToLocal(hitX, hitY);
        limb.wounds.push({
          x: M.clamp(loc.x, -limb.body.hw + 2, limb.body.hw - 2),
          y: M.clamp(loc.y, -limb.body.hh + 2, limb.body.hh - 2),
          r: kind === 'sharp' ? M.rand(2.5, 4.5) : M.rand(1.8, 3.2),
          slash: kind === 'sharp'
        });
      }

      // Bleeding & blood spray
      if (kind === 'bullet' || kind === 'sharp' || kind === 'explosion') {
        limb.bleeding = Math.min(10, limb.bleeding + dmg * 0.045);
        limb.bloodCoat = Math.min(1, limb.bloodCoat + 0.28);
        this.blood = Math.max(0, this.blood - dmg * 0.14);
        const droplets = Math.min(24, Math.max(4, (dmg * 0.35) | 0));
        this.game.particles.burstBlood(hitX, hitY, droplets, -nx, -ny, 240 + dmg * 3.5, this.cfg.blood);
      } else if (kind === 'blunt' && dmg > 22) {
        limb.bleeding = Math.min(10, limb.bleeding + dmg * 0.015);
        this.game.particles.burstBlood(hitX, hitY, Math.min(14, (dmg * 0.22) | 0), nx, ny, 190, this.cfg.blood);
      }

      // Bone fracture on heavy trauma
      if (!limb.broken && dmg > 52 && (kind === 'blunt' || kind === 'explosion')) {
        limb.broken = true;
        for (const j of this.jointList) {
          if (j.partB === limb) {
            j.minAngle = -2.8;
            j.maxAngle = 2.8;
          }
        }
        if (this.game.audio) this.game.audio.playBoneCrack(this.cfg.isAndroid);
        this.stunTimer = Math.max(this.stunTimer, 1.1);
      }

      // Sever limb reliably when HP depleted by sharp, bullets, explosions, acid, or heavy crush!
      if (limb.hp <= 0) {
        if (limb.name === 'head' && (kind === 'explosion' || dmg > 55 || limb.hp < -35)) {
          this.popHead(-nx, -ny);
          return;
        }
        if (kind === 'sharp' || kind === 'explosion' || kind === 'bullet' || kind === 'acid' || (kind === 'blunt' && dmg > 55)) {
          if (limb.name === 'torso') {
            if (kind === 'sharp' || kind === 'explosion') this.severJoint('waist');
          } else {
            this.severLimb(limb);
          }
        }
      }

      // Lethal head/torso thresholds (clean & decisive for guns/blasts while falls stay safe!)
      if (limb.name === 'head') {
        this.consciousness = Math.max(0, this.consciousness - dmg * 0.85);
        if (dmg > 26) this.stunTimer = Math.max(this.stunTimer, 0.9);
        if (limb.hp <= 0) this.kill();
      } else if (limb.name === 'torso' && limb.hp <= 0) {
        this.kill();
      }

      // Pain vocalization & alert AI
      if (this.alive && dmg > 12) {
        this.ai.alertLevel = 1;
        this.ai.threatX = hitX;
        this.ai.threatY = hitY;
        if (dmg > 32) this.vocalize('scream');
        else if (Math.random() < 0.6) this.vocalize('hurt');
      }
    }

    ignite(limb = null, duration = 6.5) {
      const target = limb || this.parts.torso;
      if (!target || target.crushed) return;
      target.onFire = true;
      target.fireTimer = Math.max(target.fireTimer, duration);
      target.freeze = Math.max(0, target.freeze - 0.5);
      if (this.alive) {
        this.ai.state = 'panic';
        this.ai.alertLevel = 1;
        this.vocalize('scream');
      }
    }

    freezeAll(amount = 0.85) {
      for (const p of this.partList) {
        if (p.crushed) continue;
        p.freeze = Math.min(1, p.freeze + amount);
        p.onFire = false;
        p.fireTimer = 0;
      }
      this.stunTimer = Math.max(this.stunTimer, 2.5);
    }

    electrocute(intensity = 1.0) {
      for (const p of this.partList) {
        if (p.crushed) continue;
        p.electro = Math.min(1.5, p.electro + 0.6 * intensity);
        // Violent muscle spasms
        p.body.vx += M.rand(-220, 220) * intensity;
        p.body.vy += M.rand(-260, 120) * intensity;
        p.body.angVel += M.rand(-16, 16) * intensity;
      }
      const mult = this.cfg.isAndroid ? 2.4 : 1.0;
      this.damageLimb(this.parts.torso, 18 * intensity * mult, { kind: 'electric' });
      this.stunTimer = Math.max(this.stunTimer, 1.4);
      if (this.cfg.isAndroid) {
        this.game.particles.burstSparks(this.parts.torso.body.x, this.parts.torso.body.y, 16, 0, -1, '#59c9e8');
      }
      this.vocalize('scream');
    }

    heal() {
      if (this.headPopped) return; // Can't heal a vaporized head!
      this.alive = true;
      this.blood = 100;
      this.oxygen = 100;
      this.consciousness = 100;
      this.pain = 0;
      this.stunTimer = 0;
      for (const p of this.partList) {
        if (p.crushed) continue;
        p.hp = p.maxHp;
        p.bleeding = 0;
        p.burn = 0;
        p.onFire = false;
        p.fireTimer = 0;
        p.freeze = 0;
        p.acid = 0;
        p.electro = 0;
        p.bruise = 0;
        p.bloodCoat = 0;
        p.broken = false;
        p.wounds.length = 0;
      }
      this.ai.emotion = 'neutral';
      this.ai.state = 'idle';
      this.game.particles.burstSparks(this.parts.torso.body.x, this.parts.torso.body.y, 12, 0, -1, '#4bf0a5');
    }

    setFrozen(flag) {
      for (const p of this.partList) {
        if (!p.crushed) p.body.setFrozen(flag);
      }
    }

    kill(silent = false) {
      if (!this.alive) return;
      this.alive = false;
      this.consciousness = 0;
      this.ai.state = 'ko';
      this.ai.emotion = 'dead';
      // Drop weapon if holding one
      if (this.ai.heldWeapon) {
        this.ai.heldWeapon.holder = null;
        this.ai.heldWeapon = null;
      }
      // Disable all active ragdoll motors so body goes gloriously limp
      for (const j of this.jointList) j.motorStrength = 0;
      if (!silent) this.vocalize('death');
    }

    vocalize(kind) {
      if (this.voiceCooldown > 0 || !this.game.audio) return;
      if (!this.alive && kind !== 'death') return;
      this.voiceCooldown = kind === 'scream' ? M.rand(0.9, 1.8) : M.rand(0.5, 1.2);
      this.game.audio.playVoice(kind, this.cfg.voicePitch, this.cfg.isAndroid);
    }

    getCenter() {
      const t = this.parts.torso;
      return t && !t.crushed ? { x: t.body.x, y: t.body.y } : { x: this.parts.pelvis.body.x, y: this.parts.pelvis.body.y };
    }

    canWalk() {
      if (!this.alive || this.stunTimer > 0 || this.consciousness < 30) return false;
      const hipL = !this.joints.hipL.broken && !this.parts.thighL.broken && !this.parts.shinL.broken && !this.parts.shinL.severed;
      const hipR = !this.joints.hipR.broken && !this.parts.thighR.broken && !this.parts.shinR.broken && !this.parts.shinR.severed;
      return hipL || hipR;
    }

    update(dt) {
      if (this.spawnGrace > 0) this.spawnGrace -= dt;
      if (this.voiceCooldown > 0) this.voiceCooldown -= dt;
      if (this.stunTimer > 0) this.stunTimer -= dt;
      if (this.pain > 0) this.pain = Math.max(0, this.pain - dt * 4.5);

      // Consciousness recovery if alive & has blood
      if (this.alive && this.blood > 35 && this.stunTimer <= 0 && this.consciousness < 100) {
        this.consciousness = Math.min(100, this.consciousness + dt * 11);
      }

      // Drowning when head is submerged in deep liquid (Androids don't breathe!)
      if (this.alive && !this.cfg.isAndroid) {
        if (this.headSubmerged) {
          this.oxygen = Math.max(0, this.oxygen - dt * 12);
          if (Math.random() < dt * 4 && this.parts.head && !this.parts.head.crushed) {
            this.game.particles.spawn({
              type: 'smoke',
              x: this.parts.head.body.x + M.rand(-4, 4),
              y: this.parts.head.body.y - 8,
              vx: M.rand(-12, 12),
              vy: M.rand(-70, -35),
              size: 4,
              color: '#d4f3ff',
              alpha: 0.75,
              life: 0.65,
              gravity: -0.25
            });
          }
          if (this.oxygen <= 18) this.consciousness = Math.max(0, this.consciousness - dt * 24);
          if (this.oxygen <= 0) this.kill(true);
        } else if (this.oxygen < 100) {
          this.oxygen = Math.min(100, this.oxygen + dt * 22);
        }
      }

      // Heartbeat pulse for arterial bleeding
      let totalBleed = 0;
      for (const p of this.partList) {
        if (p.crushed) continue;

        // Bleeding
        if (p.bleeding > 0.05) {
          totalBleed += p.bleeding;
          p.bleeding = Math.max(0, p.bleeding - dt * (this.alive ? 0.12 : 0.45));
        }

        // Fire simulation & spreading
        if (p.onFire) {
          p.fireTimer -= dt;
          p.burn = Math.min(1, p.burn + dt * 0.15);
          p.hp -= dt * 11;
          if (Math.random() < dt * 20) {
            this.game.particles.burstFire(p.body.x, p.body.y, 1, p.body.vx * 0.2, -90);
          }
          if (Math.random() < dt * 6) {
            this.game.particles.burstSmoke(p.body.x, p.body.y - 6, 1, true, 6);
          }
          // Spread fire to adjacent connected limbs
          if (Math.random() < dt * 0.55) {
            const other = M.pick(this.partList);
            if (!other.crushed && !other.onFire && M.distSq(p.body.x, p.body.y, other.body.x, other.body.y) < 1600) {
              other.onFire = true;
              other.fireTimer = M.rand(3, 6);
            }
          }
          if (p.fireTimer <= 0) p.onFire = false;
          if (this.alive && p.name === 'torso' && p.hp <= 0) this.kill();
        }

        // Acid corrosion
        if (p.acid > 0.02) {
          p.acid = Math.max(0, p.acid - dt * 0.22);
          p.hp -= dt * 24 * p.acid;
          p.burn = Math.min(1, p.burn + dt * 0.14 * p.acid);
          if (Math.random() < dt * 10 * p.acid) {
            this.game.particles.spawn({
              type: 'smoke',
              x: p.body.x + M.rand(-6, 6),
              y: p.body.y + M.rand(-6, 6),
              vx: M.rand(-15, 15),
              vy: M.rand(-55, -20),
              size: M.rand(4, 7),
              color: '#72ff47',
              alpha: 0.45,
              life: 0.45,
              gravity: -0.2
            });
          }
          if (p.hp <= -20 && p.name !== 'torso' && p.name !== 'pelvis') {
            // Acid melts limbs clean off
            for (const j of this.jointList) {
              if (!j.broken && j.partB === p) this.severJoint(j.name);
            }
          } else if (p.hp <= -15 && (p.name === 'torso' || p.name === 'head')) {
            this.kill();
          }
        }

        // Cryo freeze decay & stiffness
        if (p.freeze > 0.01) {
          p.freeze = Math.max(0, p.freeze - dt * 0.035);
          if (p.freeze > 0.5) {
            p.body.angularDamping = 3.5;
            if (Math.random() < dt * 4) {
              this.game.particles.spawn({
                type: 'smoke',
                x: p.body.x + M.rand(-6, 6),
                y: p.body.y,
                vx: M.rand(-10, 10),
                vy: M.rand(10, 35),
                size: 5,
                color: '#b5f4ff',
                alpha: 0.28,
                life: 0.55,
                gravity: 0.08
              });
            }
          } else {
            p.body.angularDamping = 0.25;
          }
        }

        // Electro decay
        if (p.electro > 0) {
          p.electro = Math.max(0, p.electro - dt * 1.4);
          if (Math.random() < dt * 14 * p.electro) {
            this.game.particles.burstSparks(p.body.x, p.body.y, 1, M.rand(-1, 1), M.rand(-1, 1), '#7be3ff');
          }
        }
      }

      // Bleed-out & arterial pulsing
      if (totalBleed > 0 && this.blood > 0) {
        this.blood = Math.max(0, this.blood - totalBleed * dt * 0.42);
        this.pulseTimer -= dt;
        if (this.pulseTimer <= 0) {
          this.pulseTimer = this.alive ? M.rand(0.24, 0.44) : M.rand(0.55, 1.0);
          for (const p of this.partList) {
            if (!p.crushed && p.bleeding > 0.8) {
              const spurt = this.alive ? Math.min(8, Math.ceil(p.bleeding * 0.7)) : 2;
              const spd = this.alive ? (100 + p.bleeding * 26) : 45;
              this.game.particles.burstBlood(
                p.body.x, p.body.y,
                spurt,
                Math.sin(p.body.angle),
                -Math.cos(p.body.angle),
                spd,
                this.cfg.blood
              );
              // Arterial bleeding also adds real liquid blood to the room fluid grid!
              if (this.game.fluids && this.game.fluids.addDrop && Math.random() < 0.65) {
                this.game.fluids.addDrop(this.cfg.isAndroid ? 'cryo' : 'blood', p.body.x, p.body.y, 1);
              }
            }
          }
        }
        if (this.blood < 22) this.consciousness = Math.max(0, this.consciousness - dt * 15);
        if (this.blood <= 4) this.kill();
      }
    }

    remove() {
      this.dead = true;
      for (const p of this.partList) {
        p.body.dead = true;
      }
      for (const j of this.jointList) {
        j.broken = true;
      }
    }
  }

  D.ARCHETYPES = ARCHETYPES;
  D.Ragdoll = Ragdoll;
})(window.Dinker);
