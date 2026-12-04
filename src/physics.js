window.Dinker = window.Dinker || {};

(function (D) {
  const M = D.Math;
  const CFG = D.CONFIG;

  let nextBodyId = 1;
  let nextJointId = 1;

  class Body {
    constructor(opts) {
      this.id = nextBodyId++;
      this.shape = opts.shape || 'box'; // 'box' | 'circle'
      this.x = opts.x || 0;
      this.y = opts.y || 0;
      this.vx = opts.vx || 0;
      this.vy = opts.vy || 0;
      this.angle = opts.angle || 0;
      this.angVel = opts.angVel || 0;

      this.hw = opts.hw || 12;
      this.hh = opts.hh || 12;
      this.r = opts.r || 12;

      this.isStatic = !!opts.isStatic;
      this.isLevelBlock = !!opts.isLevelBlock;
      this.frozen = !!opts.frozen;

      const mass = opts.mass != null ? opts.mass : 1;
      this.mass = mass;
      if (this.isStatic || this.frozen || mass <= 0) {
        this.invMass = 0;
        this.inertia = 0;
        this.invInertia = 0;
      } else {
        this.invMass = 1 / mass;
        if (this.shape === 'circle') {
          this.inertia = 0.5 * mass * this.r * this.r;
        } else {
          const w = this.hw * 2;
          const h = this.hh * 2;
          this.inertia = (mass * (w * w + h * h)) / 12;
        }
        this.invInertia = 1 / Math.max(this.inertia, 1);
      }

      // Saved dynamic mass properties for freeze/unfreeze
      this._dynInvMass = mass > 0 ? 1 / mass : 0;
      this._dynInvInertia = this.inertia > 0 ? 1 / Math.max(this.inertia, 1) : 0;

      this.restitution = opts.restitution != null ? opts.restitution : 0.14;
      this.friction = opts.friction != null ? opts.friction : 0.55;
      this.linearDamping = opts.linearDamping != null ? opts.linearDamping : 0.08;
      this.angularDamping = opts.angularDamping != null ? opts.angularDamping : 0.12;

      this.category = opts.category != null ? opts.category : CFG.CAT.PROP;
      this.mask = opts.mask != null ? opts.mask : 0xffff;
      this.collisionGroup = opts.collisionGroup || 0;
      this.noCollideWith = null; // optional Set of body ids

      this.material = opts.material || 'metal';
      this.owner = opts.owner || null;
      this.partName = opts.partName || '';
      this.isSensor = !!opts.isSensor;
      this.gravityScale = opts.gravityScale != null ? opts.gravityScale : 1;
      this.dead = false;

      // Cached trig and AABB
      this.cos = Math.cos(this.angle);
      this.sin = Math.sin(this.angle);
      this.minX = 0;
      this.minY = 0;
      this.maxX = 0;
      this.maxY = 0;
      this.grounded = false;
      this.updateCache();
    }

    setFrozen(flag) {
      if (this.isStatic) return;
      this.frozen = !!flag;
      if (this.frozen) {
        this.vx = 0;
        this.vy = 0;
        this.angVel = 0;
        this.invMass = 0;
        this.invInertia = 0;
      } else {
        this.invMass = this._dynInvMass;
        this.invInertia = this._dynInvInertia;
      }
    }

    updateCache() {
      this.cos = Math.cos(this.angle);
      this.sin = Math.sin(this.angle);
      if (this.shape === 'circle') {
        this.minX = this.x - this.r;
        this.maxX = this.x + this.r;
        this.minY = this.y - this.r;
        this.maxY = this.y + this.r;
      } else {
        const ac = Math.abs(this.cos);
        const as = Math.abs(this.sin);
        const ex = this.hw * ac + this.hh * as;
        const ey = this.hw * as + this.hh * ac;
        this.minX = this.x - ex;
        this.maxX = this.x + ex;
        this.minY = this.y - ey;
        this.maxY = this.y + ey;
      }
    }

    applyImpulse(ix, iy, rx = 0, ry = 0) {
      if (this.invMass === 0) return;
      this.vx += ix * this.invMass;
      this.vy += iy * this.invMass;
      this.angVel += (rx * iy - ry * ix) * this.invInertia;
    }

    applyForce(fx, fy, dt) {
      if (this.invMass === 0) return;
      this.vx += fx * this.invMass * dt;
      this.vy += fy * this.invMass * dt;
    }

    containsPoint(wx, wy, pad = 0) {
      if (this.shape === 'circle') {
        const rr = this.r + pad;
        return M.distSq(wx, wy, this.x, this.y) <= rr * rr;
      }
      const lx = M.worldToLocalX(wx, wy, this.x, this.y, this.cos, this.sin);
      const ly = M.worldToLocalY(wx, wy, this.x, this.y, this.cos, this.sin);
      return Math.abs(lx) <= this.hw + pad && Math.abs(ly) <= this.hh + pad;
    }

    localToWorld(lx, ly) {
      return {
        x: this.x + lx * this.cos - ly * this.sin,
        y: this.y + lx * this.sin + ly * this.cos
      };
    }

    worldToLocal(wx, wy) {
      const dx = wx - this.x;
      const dy = wy - this.y;
      return {
        x: dx * this.cos + dy * this.sin,
        y: -dx * this.sin + dy * this.cos
      };
    }
  }

  class RevoluteJoint {
    constructor(opts) {
      this.id = nextJointId++;
      this.type = 'revolute';
      this.bodyA = opts.bodyA;
      this.bodyB = opts.bodyB;
      this.ax = opts.ax || 0;
      this.ay = opts.ay || 0;
      this.bx = opts.bx || 0;
      this.by = opts.by || 0;
      this.minAngle = opts.minAngle != null ? opts.minAngle : -Math.PI;
      this.maxAngle = opts.maxAngle != null ? opts.maxAngle : Math.PI;
      this.enableLimit = opts.enableLimit !== false;
      this.breakForce = opts.breakForce != null ? opts.breakForce : 999999;
      this.name = opts.name || '';
      this.broken = false;
      this.stress = 0;
      this.onBreak = opts.onBreak || null;

      // Active ragdoll PD motor
      this.motorTarget = 0;
      this.motorStrength = 0;
      this.motorDamping = 0.25;
      this.stiffness = opts.stiffness != null ? opts.stiffness : 0.92;
    }
  }

  class WeldJoint {
    constructor(opts) {
      this.id = nextJointId++;
      this.type = 'weld';
      this.bodyA = opts.bodyA || null; // null => pinned to world
      this.bodyB = opts.bodyB;
      this.ax = opts.ax || 0;
      this.ay = opts.ay || 0;
      this.bx = opts.bx || 0;
      this.by = opts.by || 0;
      this.relAngle = opts.relAngle != null
        ? opts.relAngle
        : (this.bodyA ? M.wrapAngle(this.bodyB.angle - this.bodyA.angle) : this.bodyB.angle);
      this.breakForce = opts.breakForce != null ? opts.breakForce : 4500;
      this.broken = false;
      this.tag = opts.tag || 'weld'; // 'stab', 'c4', 'thruster', 'pin'
      this.onBreak = opts.onBreak || null;
    }
  }

  class LinkConstraint {
    constructor(opts) {
      this.id = nextJointId++;
      this.type = opts.type || 'rope'; // 'rope' | 'rod' | 'wire'
      this.bodyA = opts.bodyA || null;
      this.bodyB = opts.bodyB || null;
      this.ax = opts.ax || 0;
      this.ay = opts.ay || 0;
      this.bx = opts.bx || 0;
      this.by = opts.by || 0;
      this.length = opts.length != null ? opts.length : 80;
      this.stiffness = opts.stiffness != null ? opts.stiffness : 0.85;
      this.broken = false;
      this.shockTimer = 0;
    }
  }

  // Scratch contact array to minimize GC pressure
  const MAX_CONTACTS = 1024;
  const contactPool = new Array(MAX_CONTACTS);
  for (let i = 0; i < MAX_CONTACTS; i++) {
    contactPool[i] = {
      a: null, b: null,
      cx: 0, cy: 0,
      nx: 0, ny: 0,
      pen: 0,
      isWall: false
    };
  }

  class PhysicsWorld {
    constructor() {
      this.bodies = [];
      this.joints = [];
      this.welds = [];
      this.links = [];
      this.gravityY = CFG.GRAVITY_PRESETS[0].value;
      this.gravityX = 0;

      const t = CFG.WALL_THICKNESS;
      this.bounds = {
        left: t,
        right: CFG.WORLD_W - t,
        top: t,
        bottom: CFG.WORLD_H - t
      };

      this.onImpact = null;
      this.contactCount = 0;
    }

    addBody(opts) {
      const b = opts instanceof Body ? opts : new Body(opts);
      this.bodies.push(b);
      return b;
    }

    removeBody(body) {
      body.dead = true;
    }

    addJoint(opts) {
      const j = opts instanceof RevoluteJoint ? opts : new RevoluteJoint(opts);
      this.joints.push(j);
      return j;
    }

    addWeld(opts) {
      const w = opts instanceof WeldJoint ? opts : new WeldJoint(opts);
      // Prevent welded bodies from violently colliding with their own host!
      if (w.bodyA && w.bodyB) {
        if (!w.bodyA.noCollideWith) w.bodyA.noCollideWith = new Set();
        if (!w.bodyB.noCollideWith) w.bodyB.noCollideWith = new Set();
        w.bodyA.noCollideWith.add(w.bodyB.id);
        w.bodyB.noCollideWith.add(w.bodyA.id);
      }
      this.welds.push(w);
      return w;
    }

    addLink(opts) {
      const l = opts instanceof LinkConstraint ? opts : new LinkConstraint(opts);
      this.links.push(l);
      return l;
    }

    clear() {
      this.bodies.length = 0;
      this.joints.length = 0;
      this.welds.length = 0;
      this.links.length = 0;
    }

    clearDynamic() {
      this.bodies = this.bodies.filter(b => b.isLevelBlock);
      this.joints.length = 0;
      this.welds.length = 0;
      this.links.length = 0;
    }

    cleanup() {
      // Remove dead bodies and broken/orphaned constraints
      let w = 0;
      for (let i = 0; i < this.bodies.length; i++) {
        if (!this.bodies[i].dead) this.bodies[w++] = this.bodies[i];
      }
      this.bodies.length = w;

      w = 0;
      for (let i = 0; i < this.joints.length; i++) {
        const j = this.joints[i];
        if (!j.broken && !j.bodyA.dead && !j.bodyB.dead) this.joints[w++] = j;
      }
      this.joints.length = w;

      w = 0;
      for (let i = 0; i < this.welds.length; i++) {
        const j = this.welds[i];
        if (!j.broken && (!j.bodyA || !j.bodyA.dead) && !j.bodyB.dead) this.welds[w++] = j;
      }
      this.welds.length = w;

      w = 0;
      for (let i = 0; i < this.links.length; i++) {
        const l = this.links[i];
        if (!l.broken && (!l.bodyA || !l.bodyA.dead) && (!l.bodyB || !l.bodyB.dead)) this.links[w++] = l;
      }
      this.links.length = w;
    }

    step(dt) {
      const bodies = this.bodies;
      const n = bodies.length;
      const gx = this.gravityX;
      const gy = this.gravityY;

      // 1. Integrate forces & velocities
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        b.grounded = false;
        if (b.invMass === 0) continue;

        b.vx += gx * b.gravityScale * dt;
        b.vy += gy * b.gravityScale * dt;

        // Exponential damping
        const linDamp = Math.max(0, 1 - b.linearDamping * dt);
        const angDamp = Math.max(0, 1 - b.angularDamping * dt);
        b.vx *= linDamp;
        b.vy *= linDamp;
        b.angVel *= angDamp;

        // Clamp absurd speeds to keep solver rock solid
        const maxV = 3400;
        const speedSq = b.vx * b.vx + b.vy * b.vy;
        if (speedSq > maxV * maxV) {
          const s = maxV / Math.sqrt(speedSq);
          b.vx *= s;
          b.vy *= s;
        }
        if (b.angVel > 45) b.angVel = 45;
        else if (b.angVel < -45) b.angVel = -45;

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle = M.wrapAngle(b.angle + b.angVel * dt);
        b.updateCache();
      }

      // 2. Apply active joint motors (active ragdoll muscles)
      for (let i = 0; i < this.joints.length; i++) {
        const j = this.joints[i];
        if (j.broken || j.motorStrength <= 0) continue;
        const a = j.bodyA;
        const b = j.bodyB;
        if (a.invInertia === 0 && b.invInertia === 0) continue;
        const curRel = M.wrapAngle(b.angle - a.angle);
        const err = M.angleDiff(j.motorTarget, curRel);
        const relVel = b.angVel - a.angVel;
        const torque = (err * j.motorStrength - relVel * j.motorDamping * Math.sqrt(j.motorStrength)) * dt;
        const clamped = M.clamp(torque, -28, 28);
        const sumII = a.invInertia + b.invInertia;
        if (a.invInertia > 0) a.angVel -= clamped * (a.invInertia / sumII);
        if (b.invInertia > 0) b.angVel += clamped * (b.invInertia / sumII);
      }

      // 3. Detect contacts (world walls + body-body)
      this.contactCount = 0;
      this._detectWallContacts();
      this._detectBodyContacts();

      // 4. Iterative velocity + constraint solver
      const iters = CFG.SOLVER_ITERATIONS;
      for (let iter = 0; iter < iters; iter++) {
        this._solveContacts(iter === 0);
        this._solveJoints(dt, iter === 0);
        this._solveWelds(dt, iter === 0);
        this._solveLinks(dt);
      }

      // 5. Mild position correction to eliminate overlap & joint drift
      this._correctPositions();

      // 6. Keep all caches fresh
      for (let i = 0; i < n; i++) {
        bodies[i].updateCache();
      }
    }

    _pushContact(a, b, cx, cy, nx, ny, pen, isWall) {
      if (this.contactCount >= MAX_CONTACTS) return;
      const c = contactPool[this.contactCount++];
      c.a = a;
      c.b = b;
      c.cx = cx;
      c.cy = cy;
      c.nx = nx;
      c.ny = ny;
      c.pen = pen;
      c.isWall = isWall;
    }

    _detectWallContacts() {
      const { left, right, top, bottom } = this.bounds;
      const bodies = this.bodies;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.invMass === 0 || b.isSensor) continue;

        if (b.shape === 'circle') {
          const r = b.r;
          if (b.y + r > bottom) {
            this._pushContact(b, null, b.x, bottom, 0, -1, (b.y + r) - bottom, true);
            b.grounded = true;
          }
          if (b.y - r < top) {
            this._pushContact(b, null, b.x, top, 0, 1, top - (b.y - r), true);
          }
          if (b.x - r < left) {
            this._pushContact(b, null, left, b.y, 1, 0, left - (b.x - r), true);
          }
          if (b.x + r > right) {
            this._pushContact(b, null, right, b.y, -1, 0, (b.x + r) - right, true);
          }
        } else {
          // Box: check all 4 corners against walls
          if (b.maxY <= bottom && b.minY >= top && b.minX >= left && b.maxX <= right) continue;
          const hw = b.hw, hh = b.hh, c = b.cos, s = b.sin;
          const c0x = b.x + (hw * c - hh * s), c0y = b.y + (hw * s + hh * c);
          const c1x = b.x + (-hw * c - hh * s), c1y = b.y + (-hw * s + hh * c);
          const c2x = b.x + (-hw * c + hh * s), c2y = b.y + (-hw * s - hh * c);
          const c3x = b.x + (hw * c + hh * s), c3y = b.y + (hw * s - hh * c);

          const xs = [c0x, c1x, c2x, c3x];
          const ys = [c0y, c1y, c2y, c3y];
          for (let k = 0; k < 4; k++) {
            const vx = xs[k], vy = ys[k];
            if (vy > bottom) {
              this._pushContact(b, null, vx, bottom, 0, -1, vy - bottom, true);
              b.grounded = true;
            } else if (vy < top) {
              this._pushContact(b, null, vx, top, 0, 1, top - vy, true);
            }
            if (vx < left) {
              this._pushContact(b, null, left, vy, 1, 0, left - vx, true);
            } else if (vx > right) {
              this._pushContact(b, null, right, vy, -1, 0, vx - right, true);
            }
          }
        }
      }
    }

    _canCollide(a, b) {
      if (a.invMass === 0 && b.invMass === 0) return false;
      if (a.isSensor || b.isSensor) return false;
      if ((a.mask & b.category) === 0 || (b.mask & a.category) === 0) return false;
      if (a.collisionGroup > 0 && a.collisionGroup === b.collisionGroup) return false;
      if (a.noCollideWith && a.noCollideWith.has(b.id)) return false;
      if (b.noCollideWith && b.noCollideWith.has(a.id)) return false;
      return true;
    }

    _detectBodyContacts() {
      const bodies = this.bodies;
      const n = bodies.length;
      for (let i = 0; i < n; i++) {
        const a = bodies[i];
        if (a.dead) continue;
        for (let j = i + 1; j < n; j++) {
          const b = bodies[j];
          if (b.dead) continue;
          // Fast AABB reject
          if (a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY) continue;
          if (!this._canCollide(a, b)) continue;

          if (a.shape === 'circle' && b.shape === 'circle') {
            this._collideCircleCircle(a, b);
          } else if (a.shape === 'circle' && b.shape === 'box') {
            this._collideCircleBox(a, b);
          } else if (a.shape === 'box' && b.shape === 'circle') {
            this._collideCircleBox(b, a);
          } else {
            this._collideBoxBox(a, b);
          }
        }
      }
    }

    _collideCircleCircle(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const rSum = a.r + b.r;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rSum * rSum) return;
      const d = Math.sqrt(dSq);
      let nx, ny, pen;
      if (d < 1e-5) {
        nx = 0; ny = -1; pen = rSum;
      } else {
        nx = dx / d; ny = dy / d; pen = rSum - d;
      }
      const cx = b.x + nx * b.r;
      const cy = b.y + ny * b.r;
      // Normal points from B -> A (pushing A along +n)
      this._pushContact(a, b, cx, cy, nx, ny, pen, false);
    }

    _collideCircleBox(circle, box) {
      // Transform circle center to box local space
      const dx = circle.x - box.x;
      const dy = circle.y - box.y;
      const lx = dx * box.cos + dy * box.sin;
      const ly = -dx * box.sin + dy * box.cos;

      const clx = M.clamp(lx, -box.hw, box.hw);
      const cly = M.clamp(ly, -box.hh, box.hh);
      let dlx = lx - clx;
      let dly = ly - cly;
      const dSq = dlx * dlx + dly * dly;

      let lnx, lny, pen, px, py;
      if (dSq > 1e-8) {
        if (dSq >= circle.r * circle.r) return;
        const d = Math.sqrt(dSq);
        lnx = dlx / d;
        lny = dly / d;
        pen = circle.r - d;
        px = clx;
        py = cly;
      } else {
        // Circle center is inside box
        const ox = box.hw - Math.abs(lx);
        const oy = box.hh - Math.abs(ly);
        if (ox < oy) {
          lnx = lx >= 0 ? 1 : -1;
          lny = 0;
          pen = ox + circle.r;
          px = lnx * box.hw;
          py = ly;
        } else {
          lnx = 0;
          lny = ly >= 0 ? 1 : -1;
          pen = oy + circle.r;
          px = lx;
          py = lny * box.hh;
        }
      }

      // World normal pointing from box -> circle
      const nx = lnx * box.cos - lny * box.sin;
      const ny = lnx * box.sin + lny * box.cos;
      const cx = box.x + px * box.cos - py * box.sin;
      const cy = box.y + px * box.sin + py * box.cos;
      this._pushContact(circle, box, cx, cy, nx, ny, pen, false);
    }

    _collideBoxBox(a, b) {
      // 2D SAT for two OBBs
      const axX = a.cos, axY = a.sin;
      const ayX = -a.sin, ayY = a.cos;
      const bxX = b.cos, bxY = b.sin;
      const byX = -b.sin, byY = b.cos;

      const tx = a.x - b.x;
      const ty = a.y - b.y;

      let minPen = Infinity;
      let bestNx = 0, bestNy = 0;
      let bestAxis = 0; // 0,1 = A axes; 2,3 = B axes

      // Helper to test axis (ux, uy)
      const testAxis = (ux, uy, axisId) => {
        const projA = a.hw * Math.abs(ux * axX + uy * axY) + a.hh * Math.abs(ux * ayX + uy * ayY);
        const projB = b.hw * Math.abs(ux * bxX + uy * bxY) + b.hh * Math.abs(ux * byX + uy * byY);
        const dist = tx * ux + ty * uy;
        const pen = projA + projB - Math.abs(dist);
        if (pen <= 0) return false;
        if (pen < minPen) {
          minPen = pen;
          bestAxis = axisId;
          // Orient normal from B -> A
          if (dist < 0) {
            bestNx = -ux;
            bestNy = -uy;
          } else {
            bestNx = ux;
            bestNy = uy;
          }
        }
        return true;
      };

      if (!testAxis(axX, axY, 0)) return;
      if (!testAxis(ayX, ayY, 1)) return;
      if (!testAxis(bxX, bxY, 2)) return;
      if (!testAxis(byX, byY, 3)) return;

      // Find deepest contact vertex (clean support point on incident box)
      let cx, cy;
      if (bestAxis < 2) {
        // Reference is A, find support point of B in direction +bestN
        const sx = (bestNx * bxX + bestNy * bxY) >= 0 ? b.hw : -b.hw;
        const sy = (bestNx * byX + bestNy * byY) >= 0 ? b.hh : -b.hh;
        cx = b.x + sx * bxX + sy * byX;
        cy = b.y + sx * bxY + sy * byY;
      } else {
        // Reference is B, find support point of A in direction -bestN
        const sx = (bestNx * axX + bestNy * axY) <= 0 ? a.hw : -a.hw;
        const sy = (bestNx * ayX + bestNy * ayY) <= 0 ? a.hh : -a.hh;
        cx = a.x + sx * axX + sy * ayX;
        cy = a.y + sx * axY + sy * ayY;
      }

      if (bestNy < -0.5) a.grounded = true;
      else if (bestNy > 0.5) b.grounded = true;

      this._pushContact(a, b, cx, cy, bestNx, bestNy, minPen, false);
    }

    _solveContacts(reportImpacts) {
      for (let i = 0; i < this.contactCount; i++) {
        const c = contactPool[i];
        const a = c.a;
        const b = c.b; // null if wall
        const nx = c.nx;
        const ny = c.ny;

        const rAx = c.cx - a.x;
        const rAy = c.cy - a.y;
        const rBx = b ? c.cx - b.x : 0;
        const rBy = b ? c.cy - b.y : 0;

        // Relative velocity of A minus B at contact point
        let rvx = (a.vx - a.angVel * rAy) - (b ? (b.vx - b.angVel * rBy) : 0);
        let rvy = (a.vy + a.angVel * rAx) - (b ? (b.vy + b.angVel * rBx) : 0);

        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal > 0) continue; // separating

        // Fire impact event on first solver iteration for high-speed hits
        if (reportImpacts && -velAlongNormal > 165 && this.onImpact) {
          this.onImpact(a, b, c.cx, c.cy, nx, ny, -velAlongNormal);
        }

        const invMassA = a.invMass;
        const invMassB = b ? b.invMass : 0;
        const invIA = a.invInertia;
        const invIB = b ? b.invInertia : 0;

        const rACrossN = rAx * ny - rAy * nx;
        const rBCrossN = rBx * ny - rBy * nx;
        const invMassSum = invMassA + invMassB + rACrossN * rACrossN * invIA + rBCrossN * rBCrossN * invIB;
        if (invMassSum <= 0) continue;

        const e = -velAlongNormal > 110
          ? Math.min(a.restitution, b ? b.restitution : 0.2)
          : 0;

        let jn = -(1 + e) * velAlongNormal / invMassSum;
        if (jn < 0) jn = 0;

        const impX = jn * nx;
        const impY = jn * ny;

        a.vx += impX * invMassA;
        a.vy += impY * invMassA;
        a.angVel += (rAx * impY - rAy * impX) * invIA;

        if (b && invMassB > 0) {
          b.vx -= impX * invMassB;
          b.vy -= impY * invMassB;
          b.angVel -= (rBx * impY - rBy * impX) * invIB;
        }

        // Friction impulse
        rvx = (a.vx - a.angVel * rAy) - (b ? (b.vx - b.angVel * rBy) : 0);
        rvy = (a.vy + a.angVel * rAx) - (b ? (b.vy + b.angVel * rBx) : 0);

        let tx = rvx - (rvx * nx + rvy * ny) * nx;
        let ty = rvy - (rvx * nx + rvy * ny) * ny;
        const tLen = Math.hypot(tx, ty);
        if (tLen > 1e-5) {
          tx /= tLen;
          ty /= tLen;
          const rACrossT = rAx * ty - rAy * tx;
          const rBCrossT = rBx * ty - rBy * tx;
          const tInvMass = invMassA + invMassB + rACrossT * rACrossT * invIA + rBCrossT * rBCrossT * invIB;
          if (tInvMass > 0) {
            let jt = -(rvx * tx + rvy * ty) / tInvMass;
            const mu = Math.sqrt(a.friction * (b ? b.friction : 0.72));
            const maxF = jn * mu;
            jt = M.clamp(jt, -maxF, maxF);
            const fX = jt * tx;
            const fY = jt * ty;

            a.vx += fX * invMassA;
            a.vy += fY * invMassA;
            a.angVel += (rAx * fY - rAy * fX) * invIA;

            if (b && invMassB > 0) {
              b.vx -= fX * invMassB;
              b.vy -= fY * invMassB;
              b.angVel -= (rBx * fY - rBy * fX) * invIB;
            }
          }
        }
      }
    }

    _solveJoints(dt, checkBreak) {
      const invDt = 1 / dt;
      for (let i = 0; i < this.joints.length; i++) {
        const j = this.joints[i];
        if (j.broken) continue;
        const a = j.bodyA;
        const b = j.bodyB;
        if (a.invMass === 0 && b.invMass === 0) continue;

        const rAx = j.ax * a.cos - j.ay * a.sin;
        const rAy = j.ax * a.sin + j.ay * a.cos;
        const rBx = j.bx * b.cos - j.by * b.sin;
        const rBy = j.bx * b.sin + j.by * b.cos;

        const pAx = a.x + rAx;
        const pAy = a.y + rAy;
        const pBx = b.x + rBx;
        const pBy = b.y + rBy;

        // Position error (Baumgarte)
        const ex = pBx - pAx;
        const ey = pBy - pAy;
        const bias = 0.32 * invDt;

        // Relative anchor velocity
        const vAx = a.vx - a.angVel * rAy;
        const vAy = a.vy + a.angVel * rAx;
        const vBx = b.vx - b.angVel * rBy;
        const vBy = b.vy + b.angVel * rBx;

        const rvx = (vBx - vAx) + ex * bias;
        const rvy = (vBy - vAy) + ey * bias;

        // 2x2 effective mass matrix K
        const imA = a.invMass, imB = b.invMass;
        const iiA = a.invInertia, iiB = b.invInertia;
        const k11 = imA + imB + rAy * rAy * iiA + rBy * rBy * iiB;
        const k12 = -rAx * rAy * iiA - rBx * rBy * iiB;
        const k22 = imA + imB + rAx * rAx * iiA + rBx * rBx * iiB;

        const det = k11 * k22 - k12 * k12;
        if (Math.abs(det) < 1e-8) continue;
        const invDet = 1 / det;

        const px = -(k22 * rvx - k12 * rvy) * invDet;
        const py = -(-k12 * rvx + k11 * rvy) * invDet;

        // Break check on extreme joint stress
        if (checkBreak) {
          const impMag = Math.hypot(px, py);
          const posStretch = Math.hypot(ex, ey);
          j.stress = impMag;
          if (impMag > j.breakForce || posStretch > 44) {
            j.broken = true;
            if (j.onBreak) j.onBreak(j, impMag);
            continue;
          }
        }

        a.vx -= px * imA;
        a.vy -= py * imA;
        a.angVel -= (rAx * py - rAy * px) * iiA;

        b.vx += px * imB;
        b.vy += py * imB;
        b.angVel += (rBx * py - rBy * px) * iiB;

        // Angular limit constraint
        if (j.enableLimit && (iiA + iiB) > 0) {
          const relAng = M.wrapAngle(b.angle - a.angle);
          let angErr = 0;
          if (relAng < j.minAngle) angErr = relAng - j.minAngle;
          else if (relAng > j.maxAngle) angErr = relAng - j.maxAngle;

          if (angErr !== 0) {
            const relW = b.angVel - a.angVel;
            const angImp = -(relW + angErr * 0.25 * invDt) / (iiA + iiB);
            // Clamp limit impulse only pushing back into legal range
            if ((angErr > 0 && angImp < 0) || (angErr < 0 && angImp > 0)) {
              a.angVel -= angImp * iiA;
              b.angVel += angImp * iiB;
            }
          }
        }
      }
    }

    _solveWelds(dt, checkBreak) {
      const invDt = 1 / dt;
      for (let i = 0; i < this.welds.length; i++) {
        const w = this.welds[i];
        if (w.broken) continue;
        const a = w.bodyA;
        const b = w.bodyB;

        const rAx = a ? (w.ax * a.cos - w.ay * a.sin) : 0;
        const rAy = a ? (w.ax * a.sin + w.ay * a.cos) : 0;
        const pAx = a ? a.x + rAx : w.ax;
        const pAy = a ? a.y + rAy : w.ay;

        const rBx = w.bx * b.cos - w.by * b.sin;
        const rBy = w.bx * b.sin + w.by * b.cos;
        const pBx = b.x + rBx;
        const pBy = b.y + rBy;

        const ex = pBx - pAx;
        const ey = pBy - pAy;
        const bias = 0.35 * invDt;

        const vAx = a ? (a.vx - a.angVel * rAy) : 0;
        const vAy = a ? (a.vy + a.angVel * rAx) : 0;
        const vBx = b.vx - b.angVel * rBy;
        const vBy = b.vy + b.angVel * rBx;

        const rvx = (vBx - vAx) + ex * bias;
        const rvy = (vBy - vAy) + ey * bias;

        const imA = a ? a.invMass : 0;
        const imB = b.invMass;
        const iiA = a ? a.invInertia : 0;
        const iiB = b.invInertia;

        const k11 = imA + imB + rAy * rAy * iiA + rBy * rBy * iiB;
        const k12 = -rAx * rAy * iiA - rBx * rBy * iiB;
        const k22 = imA + imB + rAx * rAx * iiA + rBx * rBx * iiB;
        const det = k11 * k22 - k12 * k12;
        if (Math.abs(det) < 1e-8) continue;
        const invDet = 1 / det;

        const px = -(k22 * rvx - k12 * rvy) * invDet;
        const py = -(-k12 * rvx + k11 * rvy) * invDet;

        if (checkBreak && (Math.hypot(px, py) > w.breakForce || Math.hypot(ex, ey) > 55)) {
          w.broken = true;
          if (w.onBreak) w.onBreak(w);
          continue;
        }

        if (a && imA > 0) {
          a.vx -= px * imA;
          a.vy -= py * imA;
          a.angVel -= (rAx * py - rAy * px) * iiA;
        }
        if (imB > 0) {
          b.vx += px * imB;
          b.vy += py * imB;
          b.angVel += (rBx * py - rBy * px) * iiB;
        }

        // Angular lock
        const targetAng = a ? M.wrapAngle(a.angle + w.relAngle) : w.relAngle;
        const angErr = M.angleDiff(targetAng, b.angle);
        const relW = (a ? a.angVel : 0) - b.angVel;
        const iiSum = iiA + iiB;
        if (iiSum > 0) {
          const angImp = (relW + angErr * 0.35 * invDt) / iiSum;
          if (a && iiA > 0) a.angVel -= angImp * iiA;
          if (iiB > 0) b.angVel += angImp * iiB;
        }
      }
    }

    _solveLinks(dt) {
      const invDt = 1 / dt;
      for (let i = 0; i < this.links.length; i++) {
        const l = this.links[i];
        if (l.broken) continue;
        const a = l.bodyA;
        const b = l.bodyB;

        const rAx = a ? (l.ax * a.cos - l.ay * a.sin) : 0;
        const rAy = a ? (l.ax * a.sin + l.ay * a.cos) : 0;
        const pAx = a ? a.x + rAx : l.ax;
        const pAy = a ? a.y + rAy : l.ay;

        const rBx = b ? (l.bx * b.cos - l.by * b.sin) : 0;
        const rBy = b ? (l.bx * b.sin + l.by * b.cos) : 0;
        const pBx = b ? b.x + rBx : l.bx;
        const pBy = b ? b.y + rBy : l.by;

        const dx = pBx - pAx;
        const dy = pBy - pAy;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-4) continue;

        // Ropes & wires only pull when stretched beyond length
        if (l.type !== 'rod' && dist <= l.length) continue;

        const nx = dx / dist;
        const ny = dy / dist;
        const diff = dist - l.length;

        const vAx = a ? (a.vx - a.angVel * rAy) : 0;
        const vAy = a ? (a.vy + a.angVel * rAx) : 0;
        const vBx = b ? (b.vx - b.angVel * rBy) : 0;
        const vBy = b ? (b.vy + b.angVel * rBx) : 0;

        const relVel = (vBx - vAx) * nx + (vBy - vAy) * ny;
        const bias = diff * 0.22 * invDt;

        const imA = a ? a.invMass : 0;
        const imB = b ? b.invMass : 0;
        const iiA = a ? a.invInertia : 0;
        const iiB = b ? b.invInertia : 0;
        const rACrossN = rAx * ny - rAy * nx;
        const rBCrossN = rBx * ny - rBy * nx;
        const eff = imA + imB + rACrossN * rACrossN * iiA + rBCrossN * rBCrossN * iiB;
        if (eff <= 0) continue;

        let imp = -(relVel + bias) / eff;
        if (l.type !== 'rod' && imp > 0) imp = 0;

        const ix = imp * nx;
        const iy = imp * ny;
        if (a && imA > 0) {
          a.vx -= ix * imA;
          a.vy -= iy * imA;
          a.angVel -= (rAx * iy - rAy * ix) * iiA;
        }
        if (b && imB > 0) {
          b.vx += ix * imB;
          b.vy += iy * imB;
          b.angVel += (rBx * iy - rBy * ix) * iiB;
        }
      }
    }

    _correctPositions() {
      const percent = 0.42;
      const slop = 0.25;
      for (let i = 0; i < this.contactCount; i++) {
        const c = contactPool[i];
        const corr = Math.max(c.pen - slop, 0) * percent;
        if (corr <= 0) continue;
        const a = c.a;
        const b = c.b;
        const imA = a.invMass;
        const imB = b ? b.invMass : 0;
        const sum = imA + imB;
        if (sum <= 0) continue;
        const mag = corr / sum;
        const cx = c.nx * mag;
        const cy = c.ny * mag;
        a.x += cx * imA;
        a.y += cy * imA;
        if (b && imB > 0) {
          b.x -= cx * imB;
          b.y -= cy * imB;
        }
      }

      // Hard clamp inside walls so high-velocity objects NEVER escape the chamber
      const { left, right, top, bottom } = this.bounds;
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        if (b.invMass === 0 || b.isSensor) continue;
        const pad = b.shape === 'circle' ? b.r : Math.min(b.hw, b.hh);
        if (b.x < left + pad * 0.5) b.x = left + pad * 0.5;
        if (b.x > right - pad * 0.5) b.x = right - pad * 0.5;
        if (b.y < top + pad * 0.5) b.y = top + pad * 0.5;
        if (b.y > bottom - pad * 0.5) b.y = bottom - pad * 0.5;
      }
    }

    queryPoint(wx, wy, pad = 6, filter = null) {
      let best = null;
      let bestScore = Infinity;
      for (let i = this.bodies.length - 1; i >= 0; i--) {
        const b = this.bodies[i];
        if (b.dead || b.isLevelBlock) continue;
        if (filter && !filter(b)) continue;
        if (wx < b.minX - pad || wx > b.maxX + pad || wy < b.minY - pad || wy > b.maxY + pad) continue;
        if (b.containsPoint(wx, wy, pad)) {
          const d = M.distSq(wx, wy, b.x, b.y);
          // Slight priority for ragdoll heads/torsos and smaller items
          const prio = (b.partName === 'head' || b.partName === 'torso') ? d * 0.55 : d;
          if (prio < bestScore) {
            bestScore = prio;
            best = b;
          }
        }
      }
      return best;
    }

    raycast(ox, oy, dx, dy, maxDist = 2600, ignoreBody = null) {
      const hits = [];
      // 1. Check chamber walls
      const { left, right, top, bottom } = this.bounds;
      let wallT = maxDist;
      let wallNx = 0, wallNy = 0;

      if (Math.abs(dx) > 1e-6) {
        const tL = (left - ox) / dx;
        if (tL > 0 && tL < wallT) { wallT = tL; wallNx = 1; wallNy = 0; }
        const tR = (right - ox) / dx;
        if (tR > 0 && tR < wallT) { wallT = tR; wallNx = -1; wallNy = 0; }
      }
      if (Math.abs(dy) > 1e-6) {
        const tT = (top - oy) / dy;
        if (tT > 0 && tT < wallT) { wallT = tT; wallNx = 0; wallNy = 1; }
        const tB = (bottom - oy) / dy;
        if (tB > 0 && tB < wallT) { wallT = tB; wallNx = 0; wallNy = -1; }
      }

      // 2. Check all bodies up to wallT
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        if (b.dead || b === ignoreBody || b.isSensor) continue;
        if (b.shape === 'circle') {
          const t = M.rayCircle(ox, oy, dx, dy, b.x, b.y, b.r);
          if (t >= 0 && t < wallT) {
            const hx = ox + dx * t;
            const hy = oy + dy * t;
            const len = Math.hypot(hx - b.x, hy - b.y) || 1;
            hits.push({ body: b, t, x: hx, y: hy, nx: (hx - b.x) / len, ny: (hy - b.y) / len, isWall: false });
          }
        } else {
          const res = M.rayBox(ox, oy, dx, dy, b.x, b.y, b.hw, b.hh, b.angle);
          if (res && res.t >= 0 && res.t < wallT) {
            hits.push({
              body: b, t: res.t,
              x: ox + dx * res.t, y: oy + dy * res.t,
              nx: res.nx, ny: res.ny, isWall: !!b.isLevelBlock
            });
          }
        }
      }

      hits.sort((a, b) => a.t - b.t);
      if (wallT < maxDist) {
        hits.push({
          body: null, t: wallT,
          x: ox + dx * wallT, y: oy + dy * wallT,
          nx: wallNx, ny: wallNy, isWall: true
        });
      }
      return hits;
    }
  }

  D.Body = Body;
  D.RevoluteJoint = RevoluteJoint;
  D.WeldJoint = WeldJoint;
  D.LinkConstraint = LinkConstraint;
  D.PhysicsWorld = PhysicsWorld;
})(window.Dinker);
