window.Dinker = window.Dinker || {};

(function (D) {
  const M = D.Math;
  const CFG = D.CONFIG;

  class AISystem {
    constructor(game) {
      this.game = game;
    }

    update(dt) {
      const ragdolls = this.game.ragdolls;
      const gravityDown = this.game.physics.gravityY > 350;

      for (let i = 0; i < ragdolls.length; i++) {
        const npc = ragdolls[i];
        if (npc.dead) continue;
        this._updateNpc(npc, dt, gravityDown);
      }
    }

    _updateNpc(npc, dt, gravityDown) {
      const ai = npc.ai;
      if (ai.attackCooldown > 0) ai.attackCooldown -= dt;

      // Dead or unconscious => zero muscles, floppy ragdoll
      if (!npc.alive || npc.consciousness < 30) {
        ai.state = 'ko';
        ai.emotion = npc.alive ? 'ko' : 'dead';
        for (const j of npc.jointList) j.motorStrength = 0;
        return;
      }

      // Check if grabbed by the player
      const isGrabbed = this.game.grab && this.game.grab.body && this.game.grab.body.owner === npc;
      const torso = npc.parts.torso;
      const pelvis = npc.parts.pelvis;
      const head = npc.parts.head;
      if (!torso || torso.crushed) return;

      const cx = torso.body.x;
      const cy = torso.body.y;
      const anyFootGrounded = (!npc.parts.shinL.severed && npc.parts.shinL.body.grounded)
        || (!npc.parts.shinR.severed && npc.parts.shinR.body.grounded)
        || pelvis.body.grounded;
      const burning = npc.partList.some(p => p.onFire);
      const frozenHard = torso.freeze > 0.55;

      // If frozen solid, disable muscles
      if (frozenHard) {
        ai.emotion = 'scared';
        for (const j of npc.jointList) j.motorStrength = 0;
        return;
      }

      // 1. Situational awareness & threat scanning
      let threatX = ai.threatX;
      let threatY = ai.threatY;
      let threatFound = false;
      let rival = null;
      let rivalDist = 620;

      // Check dangerous tools aimed near NPC
      const tool = this.game.activeTool;
      const mx = this.game.mouse.wx;
      const my = this.game.mouse.wy;
      const cursorDist = M.dist(cx, cy, mx, my);
      const cursorIsScary = tool.startsWith('gun_') || tool.startsWith('melee_') || tool.startsWith('god_') || tool === 'liq_flame' || tool === 'liq_acid';
      if (cursorIsScary && cursorDist < 340) {
        threatFound = true;
        threatX = mx;
        threatY = my;
        ai.alertLevel = Math.min(1, ai.alertLevel + dt * 2.5);
      }

      // Check dangerous props (sawblades, armed grenades, burning barrels, turrets)
      for (const prop of this.game.props) {
        if (prop.dead) continue;
        const d = M.dist(cx, cy, prop.body.x, prop.body.y);
        if (d < 240 && (prop.kind === 'saw' || prop.kind === 'grenade' || prop.kind === 'nuke' || prop.kind === 'turret' || prop.onFire)) {
          threatFound = true;
          threatX = prop.body.x;
          threatY = prop.body.y;
          ai.alertLevel = Math.min(1, ai.alertLevel + dt * 3);
        }
      }

      // Check other NPCs (rivals, rage targets, or witnessing a corpse!)
      for (const other of this.game.ragdolls) {
        if (other === npc || other.dead) continue;
        const oc = other.getCenter();
        const d = M.dist(cx, cy, oc.x, oc.y);
        if (d > 680) continue;

        if (!other.alive && d < 260 && npc.cfg.bravery < 0.6 && !npc.rage) {
          threatFound = true;
          threatX = oc.x;
          threatY = oc.y;
          ai.alertLevel = Math.min(1, ai.alertLevel + dt * 0.9);
        }

        if (other.alive) {
          const hostile = npc.rage
            || (other.rage)
            || (npc.type === 'guard' && (other.type === 'heavy' || other.rage))
            || (npc.type === 'heavy' && (other.type === 'guard' || other.type === 'android'));
          if (hostile && d < rivalDist) {
            rival = other;
            rivalDist = d;
          }
        }
      }

      if (!threatFound && !burning && npc.pain < 15) {
        ai.alertLevel = Math.max(0, ai.alertLevel - dt * 0.35);
      }

      // 2. State machine
      const canWalk = npc.canWalk();
      if (isGrabbed || (!anyFootGrounded && Math.abs(torso.body.vy) > 220)) {
        // Flailing in midair!
        ai.emotion = 'scared';
        this._applyFlailPose(npc, dt);
        if (isGrabbed && Math.hypot(torso.body.vx, torso.body.vy) > 650) {
          npc.vocalize('scream');
        }
        return;
      }

      if (npc.stunTimer > 0) {
        ai.emotion = 'pain';
        for (const j of npc.jointList) j.motorStrength = 12;
        return;
      }

      if (!canWalk) {
        // Injured / crippled legs => crawl desperately with arms
        ai.state = 'crawl';
        ai.emotion = 'pain';
        const dir = threatFound ? (cx >= threatX ? 1 : -1) : npc.facing;
        this._applyCrawl(npc, dir, dt);
        return;
      }

      if (burning) {
        ai.state = 'panic';
        ai.emotion = 'scared';
        ai.timer -= dt;
        if (ai.timer <= 0) {
          ai.timer = M.rand(0.4, 0.9);
          ai.walkDir = Math.random() < 0.5 ? -1 : 1;
        }
        npc.facing = ai.walkDir || 1;
        if (Math.random() < dt * 1.4) npc.vocalize('scream');
      } else if (rival && (npc.rage || npc.cfg.aggression > 0.45)) {
        ai.state = 'fight';
        ai.targetNpc = rival;
        ai.emotion = 'angry';
        const rc = rival.getCenter();
        const dx = rc.x - cx;
        npc.facing = dx >= 0 ? 1 : -1;

        // Try picking up a nearby loose gun or knife if unarmed
        if (!ai.heldWeapon) {
          this._tryPickupWeapon(npc);
        }

        const preferDist = ai.heldWeapon && ai.heldWeapon.isGun ? 240 : 54;
        if (Math.abs(dx) > preferDist) {
          ai.walkDir = npc.facing;
        } else if (ai.heldWeapon && ai.heldWeapon.isGun && Math.abs(dx) < 130) {
          ai.walkDir = -npc.facing;
        } else {
          ai.walkDir = 0;
        }

        // Attack rival!
        this._performCombat(npc, rival, rc.x, rc.y, Math.abs(dx));
      } else if ((threatFound || ai.alertLevel > 0.55) && npc.cfg.bravery < 0.65 && !npc.rage) {
        ai.state = 'panic';
        ai.emotion = 'scared';
        ai.threatX = threatX;
        ai.threatY = threatY;
        const away = cx >= threatX ? 1 : -1;
        // Don't run endlessly into a wall — turn or cower near corner
        const { left, right } = this.game.physics.bounds;
        if ((away < 0 && cx < left + 120) || (away > 0 && cx > right - 120)) {
          ai.walkDir = 0;
        } else {
          ai.walkDir = away;
          npc.facing = away;
        }
        if (Math.random() < dt * 0.6) npc.vocalize('hurt');
      } else {
        // Calm idle / patrol / curiosity
        ai.timer -= dt;
        if (ai.timer <= 0) {
          if (Math.random() < 0.45) {
            ai.state = 'idle';
            ai.walkDir = 0;
            ai.timer = M.rand(1.2, 3.2);
          } else {
            ai.state = 'patrol';
            const { left, right } = this.game.physics.bounds;
            ai.targetX = M.clamp(cx + M.rand(-340, 340), left + 140, right - 140);
            ai.walkDir = ai.targetX >= cx ? 1 : -1;
            npc.facing = ai.walkDir;
            ai.timer = M.rand(1.8, 4.2);
          }
        }
        if (ai.state === 'patrol' && Math.abs(ai.targetX - cx) < 28) {
          ai.walkDir = 0;
          ai.state = 'idle';
        }
        ai.emotion = npc.pain > 28 ? 'pain' : (ai.alertLevel > 0.25 ? 'alert' : 'neutral');
      }

      // Update head look angle toward cursor or rival
      if (ai.state === 'fight' && ai.targetNpc) {
        const rc = ai.targetNpc.getCenter();
        ai.lookAngle = Math.atan2(rc.y - cy, rc.x - cx);
      } else if (cursorDist < 420) {
        ai.lookAngle = Math.atan2(my - cy, mx - cx);
      } else {
        ai.lookAngle = npc.facing > 0 ? 0 : Math.PI;
      }

      // 3. Apply active ragdoll standing balance & locomotion
      if (gravityDown) {
        this._applyStandingAndWalk(npc, dt);
      } else {
        // Zero-G or inverted gravity: gentle float posture
        this._applyFlailPose(npc, dt);
      }
    }

    _tryPickupWeapon(npc) {
      if (npc.parts.fArmR.severed || npc.parts.uArmR.severed) return;
      const hand = npc.parts.fArmR.body;
      for (const prop of this.game.props) {
        if (prop.dead || prop.holder || (!prop.isGun && prop.kind !== 'knife')) continue;
        if (M.distSq(hand.x, hand.y, prop.body.x, prop.body.y) < 75 * 75) {
          prop.holder = npc;
          npc.ai.heldWeapon = prop;
          break;
        }
      }
    }

    _performCombat(npc, rival, rx, ry, distX) {
      const ai = npc.ai;
      // Hold weapon smoothly at hand
      if (ai.heldWeapon && !ai.heldWeapon.dead && !npc.parts.fArmR.severed) {
        const w = ai.heldWeapon;
        const hand = npc.parts.fArmR.body;
        const aimAngle = Math.atan2(ry - hand.y, rx - hand.x);
        w.body.x = hand.x + Math.cos(aimAngle) * 14;
        w.body.y = hand.y + Math.sin(aimAngle) * 14;
        w.body.vx = hand.vx;
        w.body.vy = hand.vy;
        w.body.angle = aimAngle;
        w.body.angVel = 0;

        if (w.isGun && ai.attackCooldown <= 0 && distX < 580) {
          ai.attackCooldown = w.gunType === 'smg' ? 0.18 : (w.gunType === 'shotgun' ? 0.95 : 0.55);
          this.game.weapons.fireGunFrom(w.gunType, w.body.x + Math.cos(aimAngle) * 18, w.body.y + Math.sin(aimAngle) * 18, aimAngle + M.rand(-0.08, 0.08), npc);
        } else if (!w.isGun && ai.attackCooldown <= 0 && distX < 80) {
          ai.attackCooldown = 0.55;
          const tPart = rival.parts.torso;
          if (tPart && !tPart.crushed) {
            rival.damageLimb(tPart, 26, { kind: 'sharp', x: tPart.body.x, y: tPart.body.y, nx: -npc.facing, ny: 0 });
            tPart.body.vx += npc.facing * 220;
            if (this.game.audio) this.game.audio.playBlade();
          }
        }
        return;
      }

      // Unarmed melee punch!
      if (ai.attackCooldown <= 0 && distX < 74) {
        ai.attackCooldown = npc.rage ? 0.42 : 0.68;
        const hand = npc.parts.fArmR.body;
        const mult = npc.rage ? 1.8 : (npc.type === 'heavy' ? 1.5 : 1.0);
        hand.vx += npc.facing * 520 * mult;
        hand.vy -= 120;
        const targetLimb = Math.random() < 0.4 ? rival.parts.head : rival.parts.torso;
        if (targetLimb && !targetLimb.crushed) {
          targetLimb.body.vx += npc.facing * 320 * mult;
          targetLimb.body.vy -= 140 * mult;
          rival.damageLimb(targetLimb, 16 * mult, { kind: 'blunt', x: targetLimb.body.x, y: targetLimb.body.y, nx: npc.facing, ny: -0.2 });
          if (this.game.audio) this.game.audio.playImpact(440 * mult, 'flesh', 'flesh');
        }
      }
    }

    _applyStandingAndWalk(npc, dt) {
      const ai = npc.ai;
      const s = npc.cfg.scale;
      const torso = npc.parts.torso.body;
      const pelvis = npc.parts.pelvis.body;
      const head = npc.parts.head.body;

      const speedMult = (ai.state === 'panic' || npc.rage) ? 1.55 : (ai.state === 'fight' ? 1.25 : 0.85);
      const woundedScale = (npc.parts.thighL.broken || npc.parts.thighR.broken || npc.pain > 45) ? 0.6 : 1.0;

      // Measure height above floor to apply true active-ragdoll gravity-compensated standing balance
      const floorY = this.game.physics.bounds.bottom;
      const gy = this.game.physics.gravityY;
      const desiredTorsoY = floorY - 82 * s;
      const desiredPelvisY = floorY - 58 * s;
      const desiredHeadY = floorY - 110 * s;

      // Stand up smoothly if near ground (even recovering from knocked-down posture!)
      // NOTE: Canvas +Y points DOWNWARD, so upward lift counteracting gravity (+gy) is NEGATIVE (-gy)!
      if (torso.y > floorY - 135 * s) {
        const uprightFactor = Math.abs(torso.angle) < 1.15 ? 1.0 : 0.72;
        const k = woundedScale * uprightFactor;

        const liftTorso = M.clamp(-gy * 1.42 + (desiredTorsoY - torso.y) * 58 - torso.vy * 9.5, -5400, 900) * k;
        const liftPelvis = M.clamp(-gy * 1.18 + (desiredPelvisY - pelvis.y) * 48 - pelvis.vy * 8.5, -4200, 750) * k;
        torso.vy += liftTorso * dt;
        pelvis.vy += liftPelvis * dt;

        if (!npc.parts.head.severed && !npc.parts.head.crushed) {
          const liftHead = M.clamp(-gy * 1.12 + (desiredHeadY - head.y) * 42 - head.vy * 7.5, -3400, 600) * k;
          head.vy += liftHead * dt;
        }
      }

      // Crisp upright PD stabilization on torso, pelvis, and head (also self-rights knocked-down NPCs)
      const lean = ai.walkDir * 0.1 * speedMult;
      const uprightTorque = (M.angleDiff(lean, torso.angle) * 115 - torso.angVel * 14) * woundedScale;
      torso.angVel += M.clamp(uprightTorque, -48, 48) * dt;

      const pelvisTorque = (M.angleDiff(0, pelvis.angle) * 90 - pelvis.angVel * 12) * woundedScale;
      pelvis.angVel += M.clamp(pelvisTorque, -40, 40) * dt;

      if (!npc.parts.head.severed && !npc.parts.head.crushed) {
        const headTorque = M.angleDiff(0, head.angle) * 65 - head.angVel * 9;
        head.angVel += M.clamp(headTorque, -32, 32) * dt;
      }

      // Active joint targets
      const str = 96 * woundedScale;
      npc.joints.waist.motorTarget = 0;
      npc.joints.waist.motorStrength = str;
      npc.joints.neck.motorTarget = 0;
      npc.joints.neck.motorStrength = str * 0.75;

      if (ai.walkDir !== 0) {
        ai.walkPhase += dt * 9.2 * speedMult * woundedScale;
        const swing = Math.sin(ai.walkPhase) * 0.58;
        const kneeBendL = Math.max(0, Math.sin(ai.walkPhase + 0.9)) * 0.78;
        const kneeBendR = Math.max(0, Math.sin(ai.walkPhase + Math.PI + 0.9)) * 0.78;

        npc.joints.hipL.motorTarget = swing;
        npc.joints.hipL.motorStrength = str;
        npc.joints.kneeL.motorTarget = kneeBendL;
        npc.joints.kneeL.motorStrength = str * 0.9;

        npc.joints.hipR.motorTarget = -swing;
        npc.joints.hipR.motorStrength = str;
        npc.joints.kneeR.motorTarget = kneeBendR;
        npc.joints.kneeR.motorStrength = str * 0.9;

        // Horizontal walking propulsion
        const targetVx = ai.walkDir * 170 * speedMult * woundedScale;
        const push = M.clamp((targetVx - torso.vx) * 6.0, -820, 820);
        torso.vx += push * dt;
        pelvis.vx += push * 0.75 * dt;
      } else {
        // Planted upright idle stance
        npc.joints.hipL.motorTarget = -0.08;
        npc.joints.hipL.motorStrength = str * 0.95;
        npc.joints.kneeL.motorTarget = 0.04;
        npc.joints.kneeL.motorStrength = str * 0.95;

        npc.joints.hipR.motorTarget = 0.08;
        npc.joints.hipR.motorStrength = str * 0.95;
        npc.joints.kneeR.motorTarget = 0.04;
        npc.joints.kneeR.motorStrength = str * 0.95;

        // Gentle horizontal damping to stay planted cleanly
        torso.vx *= Math.max(0, 1 - 4.5 * dt);
        pelvis.vx *= Math.max(0, 1 - 4.5 * dt);
      }

      // Expressive arm poses!
      if (ai.state === 'panic') {
        // Arms raised waving frantically in terror!
        const wave = Math.sin(performance.now() * 0.018 + npc.id) * 0.45;
        npc.joints.shoulderL.motorTarget = -2.4 + wave;
        npc.joints.shoulderL.motorStrength = 65;
        npc.joints.elbowL.motorTarget = -0.6;
        npc.joints.elbowL.motorStrength = 55;
        npc.joints.shoulderR.motorTarget = 2.4 - wave;
        npc.joints.shoulderR.motorStrength = 65;
        npc.joints.elbowR.motorTarget = -0.6;
        npc.joints.elbowR.motorStrength = 55;
      } else if (ai.state === 'fight') {
        // Guard up / aiming pose
        npc.joints.shoulderR.motorTarget = -npc.facing * 1.45;
        npc.joints.shoulderR.motorStrength = 85;
        npc.joints.elbowR.motorTarget = ai.heldWeapon ? -0.15 : -0.9;
        npc.joints.elbowR.motorStrength = 70;
        npc.joints.shoulderL.motorTarget = -npc.facing * 0.9;
        npc.joints.shoulderL.motorStrength = 55;
        npc.joints.elbowL.motorTarget = -1.1;
        npc.joints.elbowL.motorStrength = 50;
      } else {
        // Natural subtle arm swing
        const aSwing = ai.walkDir !== 0 ? Math.sin(ai.walkPhase) * 0.35 : 0;
        npc.joints.shoulderL.motorTarget = -aSwing;
        npc.joints.shoulderL.motorStrength = 34;
        npc.joints.elbowL.motorTarget = -0.25;
        npc.joints.elbowL.motorStrength = 28;
        npc.joints.shoulderR.motorTarget = aSwing;
        npc.joints.shoulderR.motorStrength = 34;
        npc.joints.elbowR.motorTarget = -0.25;
        npc.joints.elbowR.motorStrength = 28;
      }
    }

    _applyFlailPose(npc, dt) {
      const t = performance.now() * 0.02 + npc.id * 3;
      const s = 42;
      npc.joints.shoulderL.motorTarget = -1.9 + Math.sin(t) * 0.85;
      npc.joints.shoulderL.motorStrength = s;
      npc.joints.shoulderR.motorTarget = 1.9 + Math.cos(t * 1.1) * 0.85;
      npc.joints.shoulderR.motorStrength = s;
      npc.joints.elbowL.motorTarget = -0.7;
      npc.joints.elbowL.motorStrength = s * 0.7;
      npc.joints.elbowR.motorTarget = -0.7;
      npc.joints.elbowR.motorStrength = s * 0.7;
      npc.joints.hipL.motorTarget = Math.sin(t * 1.3) * 0.7;
      npc.joints.hipL.motorStrength = s * 0.7;
      npc.joints.hipR.motorTarget = -Math.sin(t * 1.3) * 0.7;
      npc.joints.hipR.motorStrength = s * 0.7;
      npc.joints.kneeL.motorTarget = 0.7;
      npc.joints.kneeL.motorStrength = s * 0.5;
      npc.joints.kneeR.motorTarget = 0.7;
      npc.joints.kneeR.motorStrength = s * 0.5;
    }

    _applyCrawl(npc, dir, dt) {
      npc.ai.walkPhase += dt * 5.2;
      const pull = Math.sin(npc.ai.walkPhase);
      const torso = npc.parts.torso.body;
      if (!npc.parts.uArmR.severed || !npc.parts.uArmL.severed) {
        if (pull > 0.3 && torso.y > this.game.physics.bounds.bottom - 55) {
          torso.vx += dir * 165 * dt;
        }
        npc.joints.shoulderR.motorTarget = -dir * (1.2 + pull * 0.7);
        npc.joints.shoulderR.motorStrength = 48;
        npc.joints.shoulderL.motorTarget = -dir * (1.2 - pull * 0.7);
        npc.joints.shoulderL.motorStrength = 48;
      }
      npc.joints.hipL.motorStrength = 0;
      npc.joints.hipR.motorStrength = 0;
      npc.joints.kneeL.motorStrength = 0;
      npc.joints.kneeR.motorStrength = 0;
    }
  }

  D.AISystem = AISystem;
})(window.Dinker);
