window.Dinker = window.Dinker || {};

(function (D) {
  // Simplified, clean People Playground-inspired Pixel-Art Sprite Bakery
  // Flat clean colors, crisp 1px dark outlines, minimal noise, nearest-neighbor 2x scale.

  function makePixelCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  }

  function drawMatrix(ctx, rows, palette, ox = 0, oy = 0) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const col = palette[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }

  function shadeHex(hex, delta) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + delta));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + delta));
    const b = Math.max(0, Math.min(255, (n & 255) + delta));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  // Clean simplified pixel prop sprites (flat, readable, zero noisy detail)
  function buildPropSprites() {
    const props = {};
    const O = '#0c0f14';

    // WOOD CRATE (20x20)
    {
      const { c, ctx } = makePixelCanvas(20, 20);
      ctx.fillStyle = O; ctx.fillRect(0, 0, 20, 20);
      ctx.fillStyle = '#875a32'; ctx.fillRect(1, 1, 18, 18);
      ctx.fillStyle = '#a87444';
      ctx.fillRect(1, 1, 18, 3);
      ctx.fillRect(1, 16, 18, 3);
      ctx.fillRect(1, 1, 3, 18);
      ctx.fillRect(16, 1, 3, 18);
      // Clean diagonal brace
      for (let i = 4; i < 16; i++) {
        ctx.fillStyle = '#a87444';
        ctx.fillRect(i, i, 2, 2);
      }
      ctx.fillStyle = '#633f20';
      ctx.fillRect(4, 4, 12, 1);
      ctx.fillRect(4, 15, 12, 1);
      props.crate = c;
    }

    // EXPLOSIVE BARREL (16x24)
    {
      const { c, ctx } = makePixelCanvas(16, 24);
      ctx.fillStyle = O; ctx.fillRect(0, 0, 16, 24);
      ctx.fillStyle = '#c43229'; ctx.fillRect(1, 1, 14, 22);
      ctx.fillStyle = '#9e231c'; ctx.fillRect(11, 1, 4, 22);
      ctx.fillStyle = '#de4a40'; ctx.fillRect(3, 1, 2, 22);
      // Simple metal bands
      ctx.fillStyle = '#252b34';
      ctx.fillRect(1, 5, 14, 2);
      ctx.fillRect(1, 17, 14, 2);
      // Simple yellow hazard diamond
      drawMatrix(ctx, [
        '..Y..',
        '.YYY.',
        'YYYYY',
        '.YYY.',
        '..Y..'
      ], { Y: '#f0c04a' }, 5, 9);
      props.barrel = c;
    }

    // STEEL BLOCK (22x22)
    {
      const { c, ctx } = makePixelCanvas(22, 22);
      ctx.fillStyle = O; ctx.fillRect(0, 0, 22, 22);
      ctx.fillStyle = '#4e5b6e'; ctx.fillRect(1, 1, 20, 20);
      ctx.fillStyle = '#65758c'; ctx.fillRect(1, 1, 19, 2); ctx.fillRect(1, 1, 2, 19);
      ctx.fillStyle = '#384252'; ctx.fillRect(3, 19, 18, 2); ctx.fillRect(19, 3, 2, 18);
      ctx.fillStyle = '#272f3b';
      ctx.fillRect(4, 4, 2, 2); ctx.fillRect(16, 4, 2, 2);
      ctx.fillRect(4, 16, 2, 2); ctx.fillRect(16, 16, 2, 2);
      props.steel = c;
    }

    // ANVIL (24x16)
    {
      const { c, ctx } = makePixelCanvas(24, 16);
      drawMatrix(ctx, [
        '.OOOOOOOOOOOOOOOOOOOOOO.',
        'OHHHHHHHHHHHHHHHHHHHHHHO',
        'OMMMMMMMMMMMMMMMMMMMMMMO',
        'OODMMMMMMMMMMMMMMMMMMDOO',
        '...OOODDDDDDDDDDDDOOO...',
        '......OMMMMMMMMMMO......',
        '......OMMMMMMMMMDO......',
        '......OMMMMMMMMMDO......',
        '......ODDDDDDDDDDO......',
        '.....OMMMMMMMMMMMMO.....',
        '....OMMMMMMMMMMMMMDO....',
        '...OMMMMMMMMMMMMMMMDO...',
        '..OOMMMMMMMMMMMMMMMMOO..',
        '..ODDDDDDDDDDDDDDDDDDO..',
        '..OOOOOOOOOOOOOOOOOOOO..'
      ], { O, H: '#677385', M: '#414957', D: '#2a303b' });
      props.anvil = c;
    }

    // SPIKE STRIP (30x12) + bloody
    {
      const makeSpikes = (bloody) => {
        const { c, ctx } = makePixelCanvas(30, 12);
        ctx.fillStyle = O; ctx.fillRect(0, 8, 30, 4);
        ctx.fillStyle = '#455061'; ctx.fillRect(1, 9, 28, 2);
        for (let i = 0; i < 5; i++) {
          const sx = 2 + i * 5 + i;
          drawMatrix(ctx, [
            '..O..',
            '.OHO.',
            '.HMD.',
            'OHMDO',
            'OHMDO',
            'HHMDD',
            'HHMDD'
          ], {
            O,
            H: bloody ? '#d9212a' : '#dce5f0',
            M: bloody ? '#9e131b' : '#aebbc9',
            D: bloody ? '#6e0b10' : '#738294'
          }, sx, 1);
        }
        return c;
      };
      props.spikes = makeSpikes(false);
      props.spikes_blood = makeSpikes(true);
    }

    // BOUNCE PAD (30x10)
    {
      const { c, ctx } = makePixelCanvas(30, 10);
      ctx.fillStyle = O; ctx.fillRect(0, 6, 30, 4);
      ctx.fillStyle = '#374152'; ctx.fillRect(1, 7, 28, 2);
      ctx.fillStyle = '#9aa8ba';
      ctx.fillRect(6, 4, 2, 2); ctx.fillRect(14, 4, 2, 2); ctx.fillRect(22, 4, 2, 2);
      ctx.fillStyle = O; ctx.fillRect(0, 0, 30, 5);
      ctx.fillStyle = '#e5b249'; ctx.fillRect(1, 1, 28, 3);
      ctx.fillStyle = '#242933';
      for (let x = 3; x < 27; x += 6) ctx.fillRect(x, 1, 2, 3);
      props.bounce = c;
    }

    // SAWBLADE (23x23) + bloody
    {
      const makeSaw = (bloody) => {
        const { c, ctx } = makePixelCanvas(23, 23);
        const cx = 11, cy = 11;
        for (let y = 0; y < 23; y++) {
          for (let x = 0; x < 23; x++) {
            const dx = x - cx, dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx);
            const r = 9.4 + (Math.sin(ang * 10) > 0.2 ? 1.7 : -0.5);
            if (dist > r + 0.9) continue;
            if (dist > r - 0.1) ctx.fillStyle = O;
            else if (dist < 2.2) ctx.fillStyle = '#e05a47';
            else if (dist < 4.2) ctx.fillStyle = '#2d3542';
            else if (dist > 7.6 && bloody) ctx.fillStyle = '#b5161e';
            else ctx.fillStyle = '#c5d0de';
            ctx.fillRect(x, y, 1, 1);
          }
        }
        return c;
      };
      props.saw = makeSaw(false);
      props.saw_blood = makeSaw(true);
    }

    // THRUSTER (16x9)
    {
      const { c, ctx } = makePixelCanvas(16, 9);
      drawMatrix(ctx, [
        'O...OOOOOOOOOO..',
        'OO.OMMMMMMMMMNO.',
        'OODOMMMMMMMMMNNO',
        'OODOMMMGGMMMMNNO',
        'OODOMMMGGMMMMNNO',
        'OODOMMMMMMMMMNNO',
        'OODODDDDDDDDDNNO',
        'OO.ODDDDDDDDDNO.',
        'O...OOOOOOOOOO..'
      ], { O, M: '#546173', D: '#333c4a', N: '#e86f1c', G: '#58d68d' });
      props.thruster = c;
    }

    // AUTO-TURRET BASE (16x16) + HEAD (20x8)
    {
      const { c, ctx } = makePixelCanvas(16, 16);
      ctx.fillStyle = O; ctx.fillRect(1, 6, 14, 10);
      ctx.fillStyle = '#404b5c'; ctx.fillRect(2, 7, 12, 8);
      ctx.fillStyle = '#5c6a80'; ctx.fillRect(2, 7, 12, 2);
      props.turret_base = c;

      const head = makePixelCanvas(20, 8);
      drawMatrix(head.ctx, [
        '.OOOOOOOOO..........',
        'OMMMMMMMMO..........',
        'OMMMMMMRMO..........',
        'OMMMMMMMMMOOOOOOOOOO',
        'OMMMMMMMMMBBBBBBBBBO',
        'ODDDDDDDDDOOOOOOOOOO',
        '.OOOOOOOOO..........'
      ], { O, M: '#546378', D: '#333d4a', B: '#262d38', R: '#ff3b47' });
      props.turret_head = head.c;
    }

    // KNIFE (15x5) + bloody
    {
      const makeKnife = (bloody) => {
        const { c, ctx } = makePixelCanvas(15, 5);
        drawMatrix(ctx, [
          '....O..........',
          'OOOOGMMMMMMO...',
          'OWWWGMMMMMMMO..',
          'OOOOGDDDDDDO...',
          '....O..........'
        ], {
          O, W: '#5e4634', G: '#7a889c',
          M: bloody ? '#c71a24' : '#dce5f0',
          D: bloody ? '#8c0f16' : '#9aa8ba'
        });
        return c;
      };
      props.knife = makeKnife(false);
      props.knife_blood = makeKnife(true);
    }

    // FIREARMS (clean simplified pixel silhouettes)
    {
      const pistol = makePixelCanvas(12, 8);
      drawMatrix(pistol.ctx, [
        'OOOOOOOOOO..',
        'OMMMMMMMMMO.',
        'ODDDDDDDDDO.',
        'OODDOOODDO..',
        'OODDO.......',
        'OODDO.......',
        'OOOO........'
      ], { O, M: '#6e7c91', D: '#3b4452' });
      props.gun_pistol = pistol.c;

      const shotgun = makePixelCanvas(22, 7);
      drawMatrix(shotgun.ctx, [
        '.....OOOOOOOOOOOOOOOOO',
        '.OOOOMMMMMMMMMMMMMMMMO',
        'OWWWODDDDDDDDDDDDDDDDO',
        'OWWWO..OWWWWOOOOOOOO..',
        'OWWO...OOOOO..........',
        'OOO...................'
      ], { O, M: '#6e7c91', D: '#3a4352', W: '#996439' });
      props.gun_shotgun = shotgun.c;

      const smg = makePixelCanvas(16, 9);
      drawMatrix(smg.ctx, [
        '.OOOOOOOOOOO....',
        'OMMMMMMMMMMMOO..',
        'ODDDDDDDDDDDDDO.',
        'OODDOOODDOOOOO..',
        'OODDO..OODO.....',
        'OODDO..OODO.....',
        'OOOO...OODO.....',
        '.......OOOO.....'
      ], { O, M: '#637185', D: '#313a47' });
      props.gun_smg = smg.c;

      const minigun = makePixelCanvas(24, 11);
      drawMatrix(minigun.ctx, [
        '..OOOOOOO...............',
        '.OMMMMMMMOOOOOOOOOOOOOO.',
        'OMMMYYYYMMBBBBBBBBBBBBO.',
        'OMMMYYYYMMHHHHHHHHHHHHO.',
        'OMMMMMMMMBBBBBBBBBBBBBO.',
        'ODDDDDDDDHHHHHHHHHHHHHO.',
        'ODDDDDDDDBBBBBBBBBBBBBO.',
        '.ODDDDDDDOOOOOOOOOOOOOO.',
        '..OO..OOO...............'
      ], { O, M: '#546173', D: '#323a47', B: '#2a313d', H: '#7f8fa6', Y: '#e5b249' });
      props.gun_minigun = minigun.c;

      const railgun = makePixelCanvas(24, 9);
      drawMatrix(railgun.ctx, [
        '..OOOOOOOOOOOOOOOOOOOO..',
        '.OMMMMMMMCCCCCCCCCCCCOO.',
        'OMMMMMMMMOCCCCCCCCCCCCO.',
        'OMMMCCCCCMMMMMMMMMMMMMO.',
        'ODDDDDDDDOCCCCCCCCCCCCO.',
        '.ODDDDDDDCCCCCCCCCCCCOO.',
        '..OOOOO..OOOOOOOOOOOOO..',
        '..OODO..................',
        '..OOOO..................'
      ], { O, M: '#58677d', D: '#313b4a', C: '#59c9e8' });
      props.gun_railgun = railgun.c;
    }

    // HELD MELEE SPRITES (Katana, Sledgehammer, Chainsaw)
    {
      const katana = makePixelCanvas(26, 7);
      drawMatrix(katana.ctx, [
        '.......O..................',
        '......OGOOOOOOOOOOOOOOOO..',
        'OOOOOOGWWWWWWWWWWWWWWWWWO.',
        'ORRRROGMMMMMMMMMMMMMMMMMOO',
        'OOOOOOGOOOOOOOOOOOOOOOOO..',
        '......OG..................',
        '.......O..................'
      ], { O, R: '#362d38', G: '#e5b249', W: '#f0f5fc', M: '#b4c2d4' });
      props.melee_katana = katana.c;

      const katanaB = makePixelCanvas(26, 7);
      drawMatrix(katanaB.ctx, [
        '.......O..................',
        '......OGOOOOOOOOOOOOOOOO..',
        'OOOOOOGWWWWWWWBBBBBBBBBBO.',
        'ORRRROGMMMMMMMBBBBBBBBBBOO',
        'OOOOOOGOOOOOOOOOOOOOOOOO..',
        '......OG..................',
        '.......O..................'
      ], { O, R: '#362d38', G: '#e5b249', W: '#f0f5fc', M: '#b4c2d4', B: '#c71a24' });
      props.melee_katana_blood = katanaB.c;

      const hammer = makePixelCanvas(20, 12);
      drawMatrix(hammer.ctx, [
        '............OOOOOO..',
        '...........OMMMMMMO.',
        '...........OMMMMMMO.',
        '...........ODDDDDDO.',
        'OOOOOOOOOOOOODDDDO..',
        'OWWWWWWWWWWWODDDDO..',
        'OOOOOOOOOOOOODDDDO..',
        '...........OMMMMMMO.',
        '...........ODDDDDDO.',
        '............OOOOOO..'
      ], { O, W: '#9c6b3e', M: '#6c7a8f', D: '#3c4554' });
      props.melee_hammer = hammer.c;

      const saw = makePixelCanvas(24, 10);
      drawMatrix(saw.ctx, [
        '..OOOOOOO...............',
        '.ORRRRRRRO.O.O.O.O.O.O..',
        'ORRRRRRRROWWWWWWWWWWWWO.',
        'ORRRDDRRROMMMMMMMMMMMMWO',
        'ORRRDDRRROMMMMMMMMMMMMWO',
        'ORRRRRRRROWWWWWWWWWWWWO.',
        '.ODDDDDDDO.O.O.O.O.O.O..',
        '..OOOOOOO...............'
      ], { O, R: '#e05a47', D: '#333b47', W: '#dce5f0', M: '#8c99ab' });
      props.melee_chainsaw = saw.c;
    }

    // HELD LIQUID SPRAYER & FLAMER
    {
      const flamer = makePixelCanvas(20, 9);
      drawMatrix(flamer.ctx, [
        '..OOOOOOO...........',
        '.OFFFFFFFO..........',
        'OFFFFFFFFOOOOOOOOOO.',
        'OFFFFFFFFMMMMMMMMMOO',
        'ODDDDDDDDOOOOOOOOOO.',
        '..OO..OOO...........',
        '..OODO..............',
        '..OOOO..............'
      ], { O, F: '#e85a2a', M: '#546173', D: '#9e3318' });
      props.liq_flame = flamer.c;
    }

    // EXPLOSIVES (Grenade, C4, Mine, Nuke)
    {
      const gren = makePixelCanvas(10, 10);
      drawMatrix(gren.ctx, [
        '...OOO....',
        '..OYYYO...',
        '.OGGGGGO..',
        'OGGGGGDGO.',
        'OGGGGGDGO.',
        'OGGGGGDGO.',
        'OGDDDDDGO.',
        '.OGGGGGO..',
        '..OOOOO...'
      ], { O, G: '#517047', D: '#364d2f', Y: '#d9b54a' });
      props.grenade = gren.c;

      const c4 = makePixelCanvas(12, 8);
      drawMatrix(c4.ctx, [
        'OOOOOOOOOOOO',
        'OTTTBBBBTTTO',
        'OTTTBRRBTTTO',
        'OTTTBRRBTTTO',
        'OTTTBBBBTTTO',
        'ODDDBBBBDDDO',
        'OOOOOOOOOOOO'
      ], { O, T: '#c9a45b', D: '#96763b', B: '#252c36', R: '#ff3b30' });
      props.c4 = c4.c;

      const mine = makePixelCanvas(14, 6);
      drawMatrix(mine.ctx, [
        '....OOOOOO....',
        '...ORRRRRRO...',
        '.OOMMMMMMMMOO.',
        'OMMMMMMMMMMMMO',
        'ODDDDDDDDDDDDO',
        'OOOOOOOOOOOOOO'
      ], { O, M: '#586475', D: '#333c4a', R: '#ff3b30' });
      props.mine = mine.c;

      const nuke = makePixelCanvas(18, 12);
      drawMatrix(nuke.ctx, [
        '.OOOOOOOOOOOOOOOO.',
        'OMMMMMMMMMMMMMMMMO',
        'OYYKKYYKKYYKKYYKKO',
        'OMMMMMOOOOOOMMMMMO',
        'OMMMMMORRRROMMMMMO',
        'OMMMMMORWWRMOMMMMO',
        'OMMMMMORRRROMMMMMO',
        'OMMMMMOOOOOOMMMMMO',
        'OYYKKYYKKYYKKYYKKO',
        'ODDDDDDDDDDDDDDDDO',
        '.OOOOOOOOOOOOOOOO.'
      ], { O, M: '#454e5e', D: '#2a313b', Y: '#e5b249', K: '#181c22', R: '#ff4f2e', W: '#ffd285' });
      props.nuke = nuke.c;
    }

    return props;
  }

  // Simplified, FLAT-TO-CAMERA People Playground-inspired Ragdoll Sprites!
  // Clean flat colors, crisp 1px dark pixel outline, minimal noise, symmetrical front-facing silhouettes.
  function buildRagdollSprites() {
    const map = {};
    const O = '#0c0f14';

    for (const [type, cfg] of Object.entries(D.ARCHETYPES)) {
      const s = {};
      const skin = cfg.skin;
      const skinSh = shadeHex(skin, -18);
      const torso = cfg.torsoColor;
      const torsoSh = shadeHex(torso, -18);
      const pelvis = cfg.pelvisColor;
      const pelvisSh = shadeHex(pelvis, -16);

      // FLAT-TO-CAMERA PIXEL HEAD (12x12 clean rounded-square pixel silhouette)
      {
        const { c, ctx } = makePixelCanvas(12, 12);
        drawMatrix(ctx, [
          '..OOOOOOOO..',
          '.OSSSSSSSSO.',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSSO',
          'OSSSSSSSSSDO',
          '.OSSSSSSSDO.',
          '..OOOOOOOO..'
        ], { O, S: skin, D: skinSh });

        // Clean minimal archetype hat/accent (flat & simple!)
        if (type === 'guard') {
          ctx.fillStyle = '#25313b';
          ctx.fillRect(1, 1, 10, 3);
          ctx.fillStyle = O;
          ctx.fillRect(0, 3, 12, 1);
        } else if (type === 'android') {
          ctx.fillStyle = '#334252';
          ctx.fillRect(1, 9, 10, 1);
        }
        s.head = c;
      }

      // FLAT-TO-CAMERA TORSO (12x15 clean flat pixel block)
      {
        const { c, ctx } = makePixelCanvas(12, 15);
        ctx.fillStyle = O; ctx.fillRect(0, 0, 12, 15);
        ctx.fillStyle = torso; ctx.fillRect(1, 1, 10, 13);
        // Subtle 1px right-edge flat shadow only
        ctx.fillStyle = torsoSh; ctx.fillRect(10, 1, 1, 13);

        if (type === 'guard') {
          ctx.fillStyle = '#222d36';
          ctx.fillRect(2, 2, 8, 10);
          ctx.fillStyle = cfg.accentColor;
          ctx.fillRect(7, 4, 2, 2);
        } else if (type === 'android') {
          ctx.fillStyle = '#59c9e8';
          ctx.fillRect(5, 5, 2, 2);
        } else if (type === 'subject') {
          ctx.fillStyle = cfg.accentColor;
          ctx.fillRect(7, 3, 2, 1);
        }
        s.torso = c;
      }

      // FLAT-TO-CAMERA PELVIS (10x8)
      {
        const { c, ctx } = makePixelCanvas(10, 8);
        ctx.fillStyle = O; ctx.fillRect(0, 0, 10, 8);
        ctx.fillStyle = pelvis; ctx.fillRect(1, 1, 8, 6);
        ctx.fillStyle = pelvisSh; ctx.fillRect(8, 1, 1, 6);
        s.pelvis = c;
      }

      // Clean simplified flat limb generator (identical front-facing left/right readability!)
      const makeLimb = (w, h, col, shade, opts = {}) => {
        const { c, ctx } = makePixelCanvas(w, h);
        ctx.fillStyle = O; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = col; ctx.fillRect(1, 1, w - 2, h - 2);
        ctx.fillStyle = shade; ctx.fillRect(w - 2, 1, 1, h - 2);

        if (opts.sleeve) {
          ctx.fillStyle = opts.sleeve;
          ctx.fillRect(1, 1, w - 2, Math.floor(h * 0.5));
        }
        if (opts.pants) {
          ctx.fillStyle = opts.pants;
          ctx.fillRect(1, 1, w - 2, h - 2);
          ctx.fillStyle = shadeHex(opts.pants, -16);
          ctx.fillRect(w - 2, 1, 1, h - 2);
        }
        if (opts.boot) {
          ctx.fillStyle = '#1f242e';
          ctx.fillRect(1, h - 4, w - 2, 3);
        }
        return c;
      };

      const sleeve = (type === 'guard' || type === 'civilian') ? torso : null;
      const pants = (type === 'guard' || type === 'civilian' || type === 'heavy') ? pelvis : null;

      s.uArmL = makeLimb(5, 12, skin, skinSh, { sleeve });
      s.uArmR = makeLimb(5, 12, skin, skinSh, { sleeve });
      s.fArmL = makeLimb(5, 12, skin, skinSh);
      s.fArmR = makeLimb(5, 12, skin, skinSh);

      s.thighL = makeLimb(5, 14, skin, skinSh, { pants });
      s.thighR = makeLimb(5, 14, skin, skinSh, { pants });
      s.shinL = makeLimb(5, 14, skin, skinSh, { pants, boot: type !== 'subject' });
      s.shinR = makeLimb(5, 14, skin, skinSh, { pants, boot: type !== 'subject' });

      map[type] = s;
    }
    return map;
  }

  // Crisp 16x16 retro pixel cursors for UI, grab, pan, links, god powers, and liquid tools
  function buildCursorSprites() {
    const cur = {};
    const makeCur = (rows, pal, hx, hy) => {
      const h = rows.length;
      const w = rows[0].length;
      const { c, ctx } = makePixelCanvas(w, h);
      drawMatrix(ctx, rows, pal);
      return { canvas: c, w, h, hx, hy };
    };

    cur.arrow = makeCur([
      'OO..............',
      'OWO.............',
      'OWWO............',
      'OWWWO...........',
      'OWWWWO..........',
      'OWWWWWO.........',
      'OWWWWWWO........',
      'OWWWWWWWO.......',
      'OWWWWWWWWO......',
      'OWWWWWWOOOO.....',
      'OWWWOWWO........',
      'OWWO.OWWO.......',
      'OWO..OWWO.......',
      'OO....OWWO......',
      '......OWWO......',
      '.......OO.......'
    ], { O: '#0a0d12', W: '#edf2fa' }, 1, 1);

    cur.point = makeCur([
      '....OO..........',
      '...OWWO.........',
      '...OWWO.........',
      '...OWWO.........',
      '...OWWO.........',
      '...OWWOOOOO.....',
      '.OOOWWOWWWO.....',
      'OWWOWWOWWWOO....',
      'OWWWWWWWWWWO....',
      '.OWWWWWWWWWWO...',
      '..OWWWWWWWWWO...',
      '..OWWWWWWWWWO...',
      '...OWWWWWWWWO...',
      '...OWWWWWWWO....',
      '....OOOOOOO.....',
      '................'
    ], { O: '#0a0d12', W: '#edf2fa' }, 4, 1);

    cur.hand_open = makeCur([
      '......OO........',
      '....OOWWOO......',
      '...OWWOWWO.OO...',
      '..OOWWOWWOWWO...',
      '..OWWOWWOWWO....',
      '..OWWWWWWWWO....',
      '.OOWWWWWWWWWO...',
      'OWWOWWWWWWWWO...',
      'OWWWWWWWWWWWO...',
      '.OWWWWWWWWWWO...',
      '..OWWWWWWWWWO...',
      '..OWWWWWWWWWO...',
      '...OWWWWWWWO....',
      '...OWWWWWWWO....',
      '....OOOOOOO.....',
      '................'
    ], { O: '#0a0d12', W: '#dce3ee' }, 7, 7);

    cur.hand_hover = makeCur([
      '......OO........',
      '....OOWWOO......',
      '...OWWOWWO.OO...',
      '..OOWWOWWOWWO...',
      '..OWWOWWOWWO....',
      '..OWWWWWWWWO....',
      '.OOWWWWWWWWWO...',
      'OWWOWWWWWWWWO...',
      'OWWWWWWWWWWWO...',
      '.OWWWWWWWWWWO...',
      '..OWWWWWWWWWO...',
      '..OWWWWWWWWWO...',
      '...OWWWWWWWO....',
      '...OWWWWWWWO....',
      '....OOOOOOO.....',
      '................'
    ], { O: '#0a0d12', W: '#fff2cc' }, 7, 7);

    cur.hand_grab = makeCur([
      '................',
      '................',
      '....OOOOOOOO....',
      '..OOWWOWWOWWOO..',
      '.OWWOWWOWWOWWO..',
      '.OWWWWWWWWWWWWO.',
      '.OWWWWWWWWWWWWO.',
      '.OOWWWWWWWWWWWO.',
      '..OWWWWWWWWWWWO.',
      '..OWWWWWWWWWWWO.',
      '...OWWWWWWWWWO..',
      '...OWWWWWWWWWO..',
      '....OWWWWWWWO...',
      '....OOOOOOOO....',
      '................',
      '................'
    ], { O: '#0a0d12', W: '#ffb79e' }, 7, 7);

    cur.pan = makeCur([
      '.......OO.......',
      '......OWWO......',
      '.....OWWWWO.....',
      '....OOWWWWOO....',
      '......OWWO......',
      '..OO..OWWO..OO..',
      '.OWWO.OWWO.OWWO.',
      'OWWWWWWWWWWWWWWO',
      'OWWWWWWWWWWWWWWO',
      '.OWWO.OWWO.OWWO.',
      '..OO..OWWO..OO..',
      '......OWWO......',
      '....OOWWWWOO....',
      '.....OWWWWO.....',
      '......OWWO......',
      '.......OO.......'
    ], { O: '#0a0d12', W: '#dce3ee' }, 7, 7);

    cur.link = makeCur([
      '.....OOOOOO.....',
      '....OWWWWWWO....',
      '...OWO....OWO...',
      '...OWO....OWO...',
      '....O..OO..O....',
      '......OWWO......',
      '......OWWO......',
      '......OWWO......',
      '......OWWO......',
      '......OWWO......',
      '....O..OO..O....',
      '...OWO....OWO...',
      '...OWO....OWO...',
      '....OWWWWWWO....',
      '.....OOOOOO.....',
      '................'
    ], { O: '#0a0d12', W: '#e5c17c' }, 7, 7);

    cur.activate = makeCur([
      '.......OOOO.....',
      '......OGGGO.....',
      '.....OGGGO......',
      '....OGGGO.......',
      '...OGGGGOOO.....',
      '..OGGGGGGGGO....',
      '..OOOOOGGGO.....',
      '......OGGO......',
      '.....OGGO.......',
      '....OGGO........',
      '...OGGO.........',
      '..OGGO..........',
      '..OGO...........',
      '..OO............',
      '................',
      '................'
    ], { O: '#0a0d12', G: '#58d68d' }, 7, 6);

    cur.erase = makeCur([
      '................',
      '.OOO........OOO.',
      '.ORRO......ORRO.',
      '..ORRO....ORRO..',
      '...ORRO..ORRO...',
      '....ORROORRO....',
      '.....ORRRRO.....',
      '......ORRO......',
      '.....ORRRRO.....',
      '....ORROORRO....',
      '...ORRO..ORRO...',
      '..ORRO....ORRO..',
      '.ORRO......ORRO.',
      '.OOO........OOO.',
      '................',
      '................'
    ], { O: '#0a0d12', R: '#ff5247' }, 7, 7);

    cur.dropper = makeCur([
      '................',
      '..........OOOO..',
      '.........OGGGGO.',
      '........OGGGGGGO',
      '.......OOGGGGGO.',
      '......OWWOGGGO..',
      '.....OWWWO.OO...',
      '....OWWWWO......',
      '...OWWWWO.......',
      '..OWWWWO........',
      '.OWWWWO.........',
      '.OWWWO..........',
      'OWWWO...........',
      'OWOO............',
      'OO..............',
      '................'
    ], { O: '#0a0d12', W: '#dce3ee', G: '#4a5566' }, 1, 13);

    cur.drain = makeCur([
      '....OOOOOOOO....',
      '..OOWWWWWWWWOO..',
      '.OWO........OWO.',
      '.OWO..OOOO..OWO.',
      'OWO..OWWWWO..OWO',
      'OWO.OWO..OWO.OWO',
      'OWO.OWO..OWO.OWO',
      'OWO..OWWWWO..OWO',
      '.OWO..OOOO..OWO.',
      '.OWO........OWO.',
      '..OOWWWWWWWWOO..',
      '....OOOOOOOO....',
      '................',
      '................',
      '................',
      '................'
    ], { O: '#0a0d12', W: '#8fa1b8' }, 7, 7);

    return cur;
  }

  D.Sprites = {
    props: null,
    ragdolls: null,
    cursors: null,
    init() {
      if (this.props) return;
      this.props = buildPropSprites();
      this.ragdolls = buildRagdollSprites();
      this.cursors = buildCursorSprites();
    }
  };
})(window.Dinker);
