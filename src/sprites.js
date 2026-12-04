window.Dinker = window.Dinker || {};

(function (D) {
  // Procedural Pixel-Art Sprite Bakery
  // Every sprite is drawn on an exact integer pixel grid and rendered with imageSmoothingEnabled = false
  // unified at 2px per art texel across the entire game (People Playground style).

  function makePixelCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  }

  // Draw an ASCII pixel-art matrix with a color palette map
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

  // Darken / lighten a hex color by delta (-255..255) for crisp pixel shading ramps
  function shadeHex(hex, delta) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + delta));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + delta));
    const b = Math.max(0, Math.min(255, (n & 255) + delta));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  function buildPropSprites() {
    const props = {};

    // 1. WOOD CRATE (24x24)
    {
      const { c, ctx } = makePixelCanvas(24, 24);
      ctx.fillStyle = '#18110b';
      ctx.fillRect(0, 0, 24, 24);
      // Recessed wood planks
      ctx.fillStyle = '#754b27';
      ctx.fillRect(1, 1, 22, 22);
      // Plank seams & grain
      for (let y = 4; y < 20; y += 4) {
        ctx.fillStyle = '#5c391b';
        ctx.fillRect(3, y, 18, 1);
        ctx.fillStyle = '#875930';
        ctx.fillRect(3, y + 1, 18, 1);
      }
      // Diagonal pixel plank brace
      for (let i = 3; i < 20; i++) {
        ctx.fillStyle = '#a36f40';
        ctx.fillRect(i, i, 2, 2);
        ctx.fillStyle = '#bd8754';
        ctx.fillRect(i, i - 1, 1, 1);
        ctx.fillStyle = '#543318';
        ctx.fillRect(i + 1, i + 2, 1, 1);
      }
      // Outer wooden frame rails
      ctx.fillStyle = '#a67141';
      ctx.fillRect(1, 1, 22, 3);
      ctx.fillRect(1, 20, 22, 3);
      ctx.fillRect(1, 1, 3, 22);
      ctx.fillRect(20, 1, 3, 22);
      // Top/left pixel highlight
      ctx.fillStyle = '#c48d5a';
      ctx.fillRect(1, 1, 21, 1);
      ctx.fillRect(1, 1, 1, 21);
      // Bottom/right shadow
      ctx.fillStyle = '#593619';
      ctx.fillRect(2, 22, 21, 1);
      ctx.fillRect(22, 2, 1, 21);
      // Corner iron nails
      ctx.fillStyle = '#2b2826';
      ctx.fillRect(2, 2, 1, 1); ctx.fillRect(21, 2, 1, 1);
      ctx.fillRect(2, 21, 1, 1); ctx.fillRect(21, 21, 1, 1);
      props.crate = c;
    }

    // 2. RED EXPLOSIVE BARREL (18x26)
    {
      const { c, ctx } = makePixelCanvas(18, 26);
      ctx.fillStyle = '#120808';
      ctx.fillRect(0, 0, 18, 26);
      // Cylindrical vertical pixel shading bands
      const cols = ['#821b16', '#a8251e', '#cc3329', '#de463a', '#cc3329', '#b52921', '#99201a', '#781713'];
      for (let x = 1; x < 17; x++) {
        const idx = Math.min(cols.length - 1, ((x - 1) / 2) | 0);
        ctx.fillStyle = cols[idx];
        ctx.fillRect(x, 1, 1, 24);
      }
      // Specular vertical pixel glint
      ctx.fillStyle = '#f06e60';
      ctx.fillRect(5, 2, 1, 22);
      // Top & bottom iron rims + middle barrel ribs
      const ribs = [1, 7, 18, 24];
      for (const ry of ribs) {
        ctx.fillStyle = '#1a1e24';
        ctx.fillRect(0, ry, 18, 2);
        ctx.fillStyle = '#475161';
        ctx.fillRect(1, ry, 12, 1);
        ctx.fillStyle = '#738296';
        ctx.fillRect(4, ry, 3, 1);
      }
      // Pixel hazard diamond
      drawMatrix(ctx, [
        '...Y...',
        '..YKY..',
        '.YKKKY.',
        'YKYYKKY',
        '.YKKKY.',
        '..YKY..',
        '...Y...'
      ], { Y: '#f2c14e', K: '#1a120b' }, 5, 10);
      props.barrel = c;
    }

    // 3. STEEL BLOCK (26x26)
    {
      const { c, ctx } = makePixelCanvas(26, 26);
      ctx.fillStyle = '#0e1218';
      ctx.fillRect(0, 0, 26, 26);
      ctx.fillStyle = '#4a5666';
      ctx.fillRect(1, 1, 24, 24);
      ctx.fillStyle = '#5c6b7e';
      ctx.fillRect(1, 1, 23, 2);
      ctx.fillRect(1, 1, 2, 23);
      ctx.fillStyle = '#363f4d';
      ctx.fillRect(2, 23, 23, 2);
      ctx.fillRect(23, 2, 2, 23);
      // Inner steel panel
      ctx.fillStyle = '#3f4a59';
      ctx.fillRect(4, 4, 18, 18);
      ctx.fillStyle = '#576578';
      ctx.fillRect(4, 4, 17, 1);
      ctx.fillRect(4, 4, 1, 17);
      // Diagonal brushed pixel glint
      ctx.fillStyle = '#6f8096';
      for (let i = 6; i < 14; i++) ctx.fillRect(i, 20 - i, 1, 1);
      // 4 pixel rivets
      for (const [rx, ry] of [[5, 5], [19, 5], [5, 19], [19, 19]]) {
        ctx.fillStyle = '#202630';
        ctx.fillRect(rx, ry, 2, 2);
        ctx.fillStyle = '#7f91a8';
        ctx.fillRect(rx, ry, 1, 1);
      }
      props.steel = c;
    }

    // 4. ANVIL (28x18)
    {
      const { c, ctx } = makePixelCanvas(28, 18);
      drawMatrix(ctx, [
        '.OOOOOOOOOOOOOOOOOOOOOOOOOO.',
        'OHHHHHHHHHHHHHHHHHHHHHHHHHHO',
        'OMMMMMMMMMMMMMMMMMMMMMMMMMMO',
        'OODMMMMMMMMMMMMMMMMMMMMMMDOO',
        '..OODMMMMMMMMMMMMMMMMMMDOO..',
        '....OOODDDDDDDDDDDDDDOOO....',
        '.......OMMMMMMMMMMMMO.......',
        '.......OHMMMMMMMMMMDO.......',
        '.......OMMMMMMMMMMMDO.......',
        '.......ODMMMMMMMMMMDO.......',
        '......OODDDDDDDDDDDDOO......',
        '.....OMMMMMMMMMMMMMMMMO.....',
        '....OHMMMMMMMMMMMMMMMMDO....',
        '...OMMMMMMMMMMMMMMMMMMMDO...',
        '..OOMMMMMMMMMMMMMMMMMMMMOO..',
        '..OHHHHHHHHHHHHHHHHHHHHHDO..',
        '..ODDDDDDDDDDDDDDDDDDDDDDO..',
        '..OOOOOOOOOOOOOOOOOOOOOOOO..'
      ], { O: '#0b0e12', H: '#6a7585', M: '#424a57', D: '#282e38' });
      props.anvil = c;
    }

    // 5. SPIKE STRIP (34x14) + bloodied variant
    {
      const makeSpikes = (bloody) => {
        const { c, ctx } = makePixelCanvas(34, 14);
        // Steel base plate
        ctx.fillStyle = '#0e1116';
        ctx.fillRect(0, 9, 34, 5);
        ctx.fillStyle = '#404a59';
        ctx.fillRect(1, 10, 32, 3);
        ctx.fillStyle = '#637185';
        ctx.fillRect(1, 10, 32, 1);
        // 5 razor stepped pixel spikes
        for (let i = 0; i < 5; i++) {
          const sx = 2 + i * 6;
          drawMatrix(ctx, [
            '..O..',
            '..H..',
            '.OHD.',
            '.OHD.',
            '.HMD.',
            'OHMDO',
            'OHMDO',
            'HHMDD',
            'HHMDD'
          ], {
            O: '#0d1015',
            H: bloody ? '#d42029' : '#e2ebf5',
            M: bloody ? '#99131a' : '#aebbc9',
            D: bloody ? '#660a0f' : '#657385'
          }, sx, 1);
        }
        return c;
      };
      props.spikes = makeSpikes(false);
      props.spikes_blood = makeSpikes(true);
    }

    // 6. BOUNCE PAD (34x12)
    {
      const { c, ctx } = makePixelCanvas(34, 12);
      // Base housing
      ctx.fillStyle = '#0d1015';
      ctx.fillRect(0, 8, 34, 4);
      ctx.fillStyle = '#333c4a';
      ctx.fillRect(1, 9, 32, 2);
      // Pixel spring coils
      ctx.fillStyle = '#9aa8ba';
      for (let x = 6; x < 28; x += 6) {
        ctx.fillRect(x, 5, 2, 1);
        ctx.fillRect(x + 2, 6, 2, 1);
        ctx.fillRect(x, 7, 2, 1);
      }
      // Top striped hazard pad
      ctx.fillStyle = '#0d1015';
      ctx.fillRect(0, 0, 34, 5);
      for (let x = 1; x < 33; x++) {
        ctx.fillStyle = (((x / 3) | 0) & 1) ? '#e5b249' : '#232830';
        ctx.fillRect(x, 1, 1, 3);
      }
      ctx.fillStyle = '#ffe082';
      ctx.fillRect(1, 1, 32, 1);
      props.bounce = c;
    }

    // 7. SAWBLADE (25x25) + bloodied variant
    {
      const makeSaw = (bloody) => {
        const { c, ctx } = makePixelCanvas(25, 25);
        const cx = 12, cy = 12;
        for (let y = 0; y < 25; y++) {
          for (let x = 0; x < 25; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx);
            const tooth = Math.sin(ang * 12) > 0.15 ? 1.8 : -0.6;
            const r = 10.2 + tooth;
            if (dist > r + 0.9) continue;
            if (dist > r - 0.1) {
              ctx.fillStyle = '#0e1116';
            } else if (dist < 2.2) {
              ctx.fillStyle = '#ff4b3e';
            } else if (dist < 4.4) {
              ctx.fillStyle = '#2b3340';
            } else if (dist > 8.2 && bloody) {
              ctx.fillStyle = ((x + y) & 1) ? '#b8161f' : '#8a0f16';
            } else {
              // Metallic pixel sheen
              const sheen = Math.sin(ang * 2 + 0.6);
              ctx.fillStyle = sheen > 0.4 ? '#e3ebf5' : (sheen < -0.3 ? '#7f8fa3' : '#b4c0cf');
            }
            ctx.fillRect(x, y, 1, 1);
          }
        }
        return c;
      };
      props.saw = makeSaw(false);
      props.saw_blood = makeSaw(true);
    }

    // 8. THRUSTER (18x10)
    {
      const { c, ctx } = makePixelCanvas(18, 10);
      drawMatrix(ctx, [
        'O....OOOOOOOOOOOO.',
        'OO..OHHHHHHHHHHHNO',
        'OODOMMMMMMMMMMMNNO',
        'OODOMMMGGMMMMMMNNO',
        'OODOMMMGGMMMMMMNNO',
        'OODOMMMMMMMMMMMNNO',
        'OODODDDDDDDDDDDNNO',
        'OO..ODDDDDDDDDDDNO',
        'O....OOOOOOOOOOOO.'
      ], {
        O: '#0c0f14', H: '#7c8b9e', M: '#4c5766', D: '#2c333d',
        N: '#e86f1c', G: '#58d68d'
      }, 0, 0);
      props.thruster = c;
    }

    // 9. AUTO-TURRET BASE (18x18) + HEAD (22x9)
    {
      const { c, ctx } = makePixelCanvas(18, 18);
      ctx.fillStyle = '#0d1015';
      ctx.fillRect(1, 7, 16, 11);
      ctx.fillStyle = '#3a4454';
      ctx.fillRect(2, 8, 14, 9);
      ctx.fillStyle = '#5a687d';
      ctx.fillRect(2, 8, 14, 2);
      ctx.fillStyle = '#222833';
      ctx.fillRect(4, 11, 10, 4);
      ctx.fillStyle = '#e5b249';
      ctx.fillRect(5, 12, 2, 2);
      ctx.fillRect(11, 12, 2, 2);
      props.turret_base = c;

      const head = makePixelCanvas(22, 9);
      drawMatrix(head.ctx, [
        '.OOOOOOOOOO...........',
        'OHHHHHHHHHHO..........',
        'OMMMMMMMRRMO..........',
        'OMMMMMMMMMMOOOOOOOOOOO',
        'OMMMMMMMMMMBBBBBBBBBBO',
        'ODDDDDDDDDDOOOOOOOOOOO',
        'ODDDDDDDDDDO..........',
        '.OOOOOOOOOO...........'
      ], {
        O: '#0c0f14', H: '#78889c', M: '#4e5c6e', D: '#2f3845',
        B: '#252c36', R: '#ff3b47'
      }, 0, 0);
      props.turret_head = head.c;
    }

    // 10. KNIFE (16x6) + bloodied
    {
      const makeKnife = (bloody) => {
        const { c, ctx } = makePixelCanvas(16, 6);
        drawMatrix(ctx, [
          '.....O..........',
          'OOOOOGHHHHHHH...',
          'OWWWWGMMMMMMMMO.',
          'ODDDDGDDDDDDDO..',
          'OOOOOG..........',
          '.....O..........'
        ], {
          O: '#0c0f14', W: '#5c4636', D: '#33261d', G: '#738194',
          H: bloody ? '#c71a24' : '#edf3fa',
          M: bloody ? '#8f1017' : '#b4c0cf'
        });
        return c;
      };
      props.knife = makeKnife(false);
      props.knife_blood = makeKnife(true);
    }

    // 11. FIREARMS (Pistol, Shotgun, SMG)
    {
      const pistol = makePixelCanvas(12, 8);
      drawMatrix(pistol.ctx, [
        'OOOOOOOOOOO.',
        'OHHHHHHHHHHO',
        'OMMMMMMMMMMO',
        'OODDOOODDOO.',
        'OODDO.......',
        'OODDO.......',
        'OOOO........'
      ], { O: '#0b0e12', H: '#788699', M: '#485363', D: '#29303a' });
      props.gun_pistol = pistol.c;

      const shotgun = makePixelCanvas(22, 7);
      drawMatrix(shotgun.ctx, [
        '.....OOOOOOOOOOOOOOOOO',
        '.OOOOOHHHHHHHHHHHHHHHO',
        'OWWWWMMMMMMMMMMMMMMMMO',
        'OWWWWOOWWWWWWOOOOOOOO.',
        'OWWWO..OOOOOO.........',
        'OOOO..................'
      ], { O: '#0b0e12', H: '#7a889c', M: '#46505e', W: '#996439' });
      props.gun_shotgun = shotgun.c;

      const smg = makePixelCanvas(16, 9);
      drawMatrix(smg.ctx, [
        '.OOOOOOOOOOOO...',
        'OHHHHHHHHHHHHOO.',
        'OMMMMMMMMMMMMMMO',
        'OODDOOODDOOOOOO.',
        'OODDO..OODO.....',
        'OODDO..OODO.....',
        'OOOO...OODO.....',
        '.......OOOO.....'
      ], { O: '#0b0e12', H: '#6e7c8f', M: '#3f4957', D: '#232933' });
      props.gun_smg = smg.c;
    }

    // 12. EXPLOSIVES (Grenade, C4, Mine, Nuke)
    {
      const gren = makePixelCanvas(10, 11);
      drawMatrix(gren.ctx, [
        '...OOO....',
        '..OYYYO...',
        '..OGGGO...',
        '.OGHGHGO..',
        'OGHGGGHGO.',
        'OGGDDDGGGO',
        'OGHGGGHGO.',
        'OGGDDDGGGO',
        '.OGGGGGGO.',
        '..OOOOOO..'
      ], { O: '#0d120c', G: '#4c6943', H: '#6d8f61', D: '#33472d', Y: '#d9b54a' });
      props.grenade = gren.c;

      const c4 = makePixelCanvas(12, 8);
      drawMatrix(c4.ctx, [
        'OOOOOOOOOOOO',
        'OTTTBBBBTTTO',
        'OTTTBRRBTTTO',
        'OTTTBRRBTTTO',
        'ODDDBBBBDDDO',
        'ODDDBBBBDDDO',
        'OOOOOOOOOOOO'
      ], { O: '#0d1014', T: '#c9a45b', D: '#96763b', B: '#252c36', R: '#ff3b30' });
      props.c4 = c4.c;

      const mine = makePixelCanvas(14, 6);
      drawMatrix(mine.ctx, [
        '....OOOOOO....',
        '...ORRRRRRO...',
        '.OOHHHHHHHHOO.',
        'OMMMMMMMMMMMMO',
        'ODDDDDDDDDDDDO',
        'OOOOOOOOOOOOOO'
      ], { O: '#0c0f14', H: '#788596', M: '#4c5663', D: '#2c333d', R: '#ff3b30' });
      props.mine = mine.c;

      const nuke = makePixelCanvas(20, 14);
      drawMatrix(nuke.ctx, [
        '.OOOOOOOOOOOOOOOOOO.',
        'OHHHHHHHHHHHHHHHHHHO',
        'OYYKKYYKKYYKKYYKKYYO',
        'OMMMMMMMMMMMMMMMMMMO',
        'OMMMMMOOOOOOOOMMMMMO',
        'OMMMMMORRRRRROMMMMMO',
        'OMMMMMORWWWROMMMMMMO',
        'OMMMMMORRRRRROMMMMMO',
        'OMMMMMOOOOOOOOMMMMMO',
        'ODDDDDDDDDDDDDDDDDDO',
        'OYYKKYYKKYYKKYYKKYYO',
        'ODDDDDDDDDDDDDDDDDDO',
        '.OOOOOOOOOOOOOOOOOO.'
      ], {
        O: '#0b0e12', H: '#697587', M: '#3f4754', D: '#272d36',
        Y: '#e5b249', K: '#181c22', R: '#ff4f2e', W: '#ffd285'
      });
      props.nuke = nuke.c;
    }

    return props;
  }

  // Bake crisp pixel-art ragdoll body parts for every archetype (Subject, Civilian, Guard, Heavy, Android)
  function buildRagdollSprites() {
    const map = {};
    for (const [type, cfg] of Object.entries(D.ARCHETYPES)) {
      const s = {};
      const skin = cfg.skin;
      const skinHi = shadeHex(skin, 22);
      const skinSh = shadeHex(skin, -26);
      const backSkin = cfg.skinShade;
      const backSh = shadeHex(backSkin, -22);
      const torso = cfg.torsoColor;
      const torsoHi = shadeHex(torso, 20);
      const torsoSh = shadeHex(torso, -26);
      const pelvis = cfg.pelvisColor;
      const pelvisHi = shadeHex(pelvis, 18);
      const pelvisSh = shadeHex(pelvis, -22);
      const out = '#0c0f14';

      // HEAD (13x13 pixel rounded head sprite!)
      {
        const { c, ctx } = makePixelCanvas(13, 13);
        const rows = [
          '....OOOOO....',
          '..OOHHHSSOO..',
          '.OHHHSSSSSSO.',
          '.OHSSSSSSSSO.',
          'OHSSSSSSSSSSO',
          'OHSSSSSSSSSSO',
          'OHSSSSSSSSSSO',
          'OSSSSSSSSSSDO',
          'OSSSSSSSSSSDO',
          '.OSSSSSSSSDO.',
          '.OSSSSSSSDDO.',
          '..OOSSSSDOO..',
          '....OOOOO....'
        ];
        drawMatrix(ctx, rows, { O: out, H: skinHi, S: skin, D: skinSh });

        // Archetype head flair (Guard tactical helmet, Android metallic seams, Civilian hair)
        if (type === 'guard') {
          drawMatrix(ctx, [
            '....OOOOO....',
            '..OOVVVVVOO..',
            '.OVVBBBBBBVO.',
            '.OBBBBBBBBBO.',
            'OBBBBBBBBBBB.'
          ], { O: out, V: '#4d606e', B: '#2a3742' });
        } else if (type === 'civilian') {
          drawMatrix(ctx, [
            '....OOOOO....',
            '..OOHHHHHOO..',
            '.OHHHHHHHHHO.',
            '.OHH.........'
          ], { O: out, H: '#4a3525' });
        } else if (type === 'android') {
          // Metallic plate seam
          ctx.fillStyle = '#3e4e5e';
          ctx.fillRect(6, 1, 1, 3);
          ctx.fillRect(2, 8, 9, 1);
        }
        s.head = c;
      }

      // TORSO (11x16)
      {
        const { c, ctx } = makePixelCanvas(11, 16);
        ctx.fillStyle = out;
        ctx.fillRect(0, 0, 11, 16);
        ctx.fillStyle = torso;
        ctx.fillRect(1, 1, 9, 14);
        // Pixel highlight & shade
        ctx.fillStyle = torsoHi;
        ctx.fillRect(1, 1, 2, 14);
        ctx.fillRect(1, 1, 8, 1);
        ctx.fillStyle = torsoSh;
        ctx.fillRect(8, 1, 2, 14);
        ctx.fillRect(1, 14, 9, 1);
        // Collar / neckline pixel detail
        ctx.fillStyle = skinSh;
        ctx.fillRect(4, 1, 3, 1);

        if (type === 'guard') {
          // Tactical armor vest & amber badge
          ctx.fillStyle = '#1f2930';
          ctx.fillRect(2, 2, 7, 11);
          ctx.fillStyle = '#2e3d47';
          ctx.fillRect(2, 2, 6, 1);
          ctx.fillStyle = cfg.accentColor;
          ctx.fillRect(6, 4, 2, 2);
          ctx.fillStyle = '#12181c';
          ctx.fillRect(2, 8, 7, 1);
        } else if (type === 'android') {
          // Robotic chest chassis & glowing cyan power core
          ctx.fillStyle = '#212b36';
          ctx.fillRect(2, 2, 7, 11);
          ctx.fillStyle = '#59c9e8';
          ctx.fillRect(4, 5, 3, 3);
          ctx.fillStyle = '#c4f8ff';
          ctx.fillRect(5, 6, 1, 1);
        } else if (type === 'subject') {
          // Minimalist lab subject rib contour & crimson marker
          ctx.fillStyle = '#b1bac4';
          ctx.fillRect(3, 5, 5, 1);
          ctx.fillRect(3, 8, 5, 1);
          ctx.fillStyle = cfg.accentColor;
          ctx.fillRect(6, 3, 2, 1);
        } else if (type === 'heavy') {
          // Heavy strap harness
          ctx.fillStyle = '#2d2422';
          ctx.fillRect(2, 1, 2, 14);
          ctx.fillRect(7, 1, 2, 14);
          ctx.fillStyle = '#8c7560';
          ctx.fillRect(4, 7, 3, 2);
        } else if (type === 'civilian') {
          // Shirt collar & pocket
          ctx.fillStyle = '#3e5975';
          ctx.fillRect(5, 2, 1, 12);
          ctx.fillStyle = '#7398bd';
          ctx.fillRect(6, 4, 2, 2);
        }
        s.torso = c;
      }

      // PELVIS (10x9)
      {
        const { c, ctx } = makePixelCanvas(10, 9);
        ctx.fillStyle = out;
        ctx.fillRect(0, 0, 10, 9);
        ctx.fillStyle = pelvis;
        ctx.fillRect(1, 1, 8, 7);
        ctx.fillStyle = pelvisHi;
        ctx.fillRect(1, 1, 2, 7);
        ctx.fillStyle = pelvisSh;
        ctx.fillRect(7, 1, 2, 7);
        // Pixel belt
        ctx.fillStyle = '#1b1f26';
        ctx.fillRect(1, 1, 8, 2);
        ctx.fillStyle = '#9aa6b5';
        ctx.fillRect(4, 1, 2, 2);
        s.pelvis = c;
      }

      // Helper for limb segments (front & back shades, optional sleeve/boot/hand!)
      const makeLimbSprite = (w, h, col, colHi, colSh, opts = {}) => {
        const { c, ctx } = makePixelCanvas(w, h);
        ctx.fillStyle = out;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = col;
        ctx.fillRect(1, 1, w - 2, h - 2);
        ctx.fillStyle = colHi;
        ctx.fillRect(1, 1, 1, h - 2);
        ctx.fillStyle = colSh;
        ctx.fillRect(w - 2, 1, 1, h - 2);

        if (opts.sleeve) {
          ctx.fillStyle = opts.sleeve;
          ctx.fillRect(1, 1, w - 2, Math.floor(h * 0.55));
        }
        if (opts.pants) {
          ctx.fillStyle = opts.pants;
          ctx.fillRect(1, 1, w - 2, h - 2);
          ctx.fillStyle = shadeHex(opts.pants, 16);
          ctx.fillRect(1, 1, 1, h - 2);
        }
        if (opts.hand) {
          ctx.fillStyle = shadeHex(col, -12);
          ctx.fillRect(1, h - 4, w - 2, 3);
        }
        if (opts.boot) {
          ctx.fillStyle = '#1d222b';
          ctx.fillRect(1, h - 5, w - 2, 4);
          ctx.fillStyle = '#384152';
          ctx.fillRect(1, h - 5, 2, 1);
        }
        return c;
      };

      const sleeveCol = (type === 'guard' || type === 'civilian' || type === 'heavy') ? torso : null;
      const pantsCol = (type === 'guard' || type === 'civilian' || type === 'heavy') ? pelvis : null;

      s.uArmR = makeLimbSprite(5, 13, skin, skinHi, skinSh, { sleeve: sleeveCol });
      s.uArmL = makeLimbSprite(5, 13, backSkin, skin, backSh, { sleeve: sleeveCol ? shadeHex(sleeveCol, -18) : null });
      s.fArmR = makeLimbSprite(5, 12, skin, skinHi, skinSh, { hand: true });
      s.fArmL = makeLimbSprite(5, 12, backSkin, skin, backSh, { hand: true });

      s.thighR = makeLimbSprite(6, 15, skin, skinHi, skinSh, { pants: pantsCol });
      s.thighL = makeLimbSprite(6, 15, backSkin, skin, backSh, { pants: pantsCol ? shadeHex(pantsCol, -18) : null });
      s.shinR = makeLimbSprite(6, 15, skin, skinHi, skinSh, { pants: pantsCol, boot: type !== 'subject' });
      s.shinL = makeLimbSprite(6, 15, backSkin, skin, backSh, { pants: pantsCol ? shadeHex(pantsCol, -18) : null, boot: type !== 'subject' });

      map[type] = s;
    }
    return map;
  }

  // Bake crisp 16x16 retro pixel-art cursors for every sandbox action & UI state
  function buildCursorSprites() {
    const cur = {};

    // Helper: create a cursor sprite + hotspot (in art pixels, rendered at 2x = 32x32 screen px)
    const makeCur = (rows, pal, hx, hy) => {
      const h = rows.length;
      const w = rows[0].length;
      const { c, ctx } = makePixelCanvas(w, h);
      drawMatrix(ctx, rows, pal);
      return { canvas: c, w, h, hx, hy };
    };

    // 1. Classic retro pixel arrow (over HUD panels)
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

    // 2. Retro pixel pointing finger (over clickable buttons)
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

    // 3. Open pixel hand (GRAB tool idle / ready)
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

    // 4. Highlighted ready open hand (hovering over grabbable NPC/prop)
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

    // 5. Clenched pixel fist (actively grabbing!)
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

    // 6. Four-way retro camera pan arrows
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

    // 7. Pixel knife / blade slash cursor
    cur.blade = makeCur([
      'OO..............',
      'OWO.............',
      'OHWO............',
      '.OHWO...........',
      '..OHWO..........',
      '...OHWO.........',
      '....OHWO........',
      '.....OHWO.......',
      '......OHWOO.....',
      '.......OGGGO....',
      '........OGGO....',
      '.........OBBO...',
      '..........OBBO..',
      '...........OBBO.',
      '............OO..',
      '................'
    ], { O: '#0a0d12', W: '#ffffff', H: '#b8c6d9', G: '#e5b249', B: '#6e4d34' }, 1, 1);

    // 8. Pixel sledgehammer cursor
    cur.hammer = makeCur([
      '....OOOOOO......',
      '...OHHHHHHO.....',
      '..OHMMMMMMHO....',
      '..OMMMMMMMMO....',
      '...OODDDDOO.....',
      '......OBBO......',
      '.......OBBO.....',
      '........OBBO....',
      '.........OBBO...',
      '..........OBBO..',
      '...........OBBO.',
      '............OBO.',
      '.............O..',
      '................',
      '................',
      '................'
    ], { O: '#0a0d12', H: '#9ba9bd', M: '#5f6c7d', D: '#38414f', B: '#a36e40' }, 5, 3);

    // 9. Pixel chainsaw teeth cursor
    cur.chainsaw = makeCur([
      '.O.O.O..........',
      'OWWWWWOO........',
      '.OSSSSSWOO......',
      '..OSSSSSWOO.....',
      '...OSSSSSRRO....',
      '....OSSSSRRRO...',
      '.....OOTTRRRRO..',
      '.......OTRRRRRO.',
      '........ORRRRRO.',
      '.........OORROO.',
      '...........OO...',
      '................',
      '................',
      '................',
      '................',
      '................'
    ], { O: '#0a0d12', W: '#edf2fa', S: '#9aa8ba', R: '#e05a47', T: '#38414f' }, 2, 2);

    // 10. Pixel spawn reticle
    cur.spawn = makeCur([
      'OOOO........OOOO',
      'OWWO........OWWO',
      'OWO..........OWO',
      'OO............OO',
      '.......OO.......',
      '.......OWO......',
      '.......OWO......',
      '....OOOWWWOOO...',
      '....OWWWWWWWWO..',
      '....OOOWWWOOO...',
      '.......OWO......',
      '.......OWO......',
      'OO............OO',
      'OWO..........OWO',
      'OWWO........OWWO',
      'OOOO........OOOO'
    ], { O: '#0a0d12', W: '#7be3ff' }, 7, 7);

    // 11. Pixel link / tether wrench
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

    // 12. Pixel activate bolt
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

    // 13. Pixel delete X cursor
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

    // 14. Pixel bomb / explosive placement reticle
    cur.explosive = makeCur([
      '..........OO....',
      '.........OYYO...',
      '........O.OO....',
      '......OOOO......',
      '....OODDDDOO....',
      '...ODHDDDDDDO...',
      '..ODHHDDDDDDDO..',
      '..ODHDDDDDDDDO..',
      '..ODDDDDDDDDDO..',
      '..ODDDDDDDDDDO..',
      '...ODDDDDDDDO...',
      '....OODDDDOO....',
      '......OOOO......',
      '................',
      '................',
      '................'
    ], { O: '#0a0d12', D: '#3a424e', H: '#8c99ab', Y: '#ff6e42' }, 7, 8);

    // 15. Pixel liquid pipette/dropper (colorized dynamically at draw time!)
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

    // 16. Pixel flame nozzle
    cur.flame = makeCur([
      '.......OO.......',
      '......OYYO......',
      '.....OYYYYO.....',
      '....OYWWYYYO....',
      '...OYWWWWYYYO...',
      '..OORWWWWYROO...',
      '..ORRWWWWYRRO...',
      '..ORRWWWWYRRO...',
      '..ORRRWWWRRRO...',
      '...ORRRRRRRO....',
      '....OORRRROO....',
      '......OOOO......',
      '................',
      '................',
      '................',
      '................'
    ], { O: '#0a0d12', W: '#fff4bd', Y: '#ffb732', R: '#ff4f2e' }, 7, 7);

    // 17. Pixel vacuum drain cursor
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
    ], { O: '#0a0d12', W: '#8fa1b8' }, 7, 5);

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
