window.Dinker = window.Dinker || {};

(function (D) {
  D.CONFIG = {
    // World dimensions (testing chamber in pixels)
    WORLD_W: 2400,
    WORLD_H: 1080,
    WALL_THICKNESS: 64,
    TILE_SIZE: 64,

    // Fixed physics step for 60-120fps+ determinism
    FIXED_DT: 1 / 120,
    MAX_FRAME_DT: 0.05,
    SOLVER_ITERATIONS: 10,

    // Gravity presets (px/s^2)
    GRAVITY_PRESETS: [
      { label: '1G', value: 1450 },
      { label: '0.2G', value: 290 },
      { label: '0G', value: 0 },
      { label: '2.5G', value: 3600 },
      { label: '-1G', value: -1450 }
    ],

    // Time scale presets
    TIME_SCALES: [
      { label: '1.0x', value: 1.0 },
      { label: '0.5x', value: 0.5 },
      { label: '0.2x', value: 0.2 },
      { label: '0.08x', value: 0.08 }
    ],

    // Performance caps
    MAX_PARTICLES: 3400,
    MAX_FLUIDS: 900,
    MAX_RAGDOLLS: 22,
    MAX_PROPS: 120,

    // Collision categories (bitmasks)
    CAT: {
      WORLD: 1,
      PROP: 2,
      LIMB: 4,
      SEVERED: 8,
      PROJECTILE: 16,
      WEAPON_HELD: 32
    },

    // Blood & gore palettes
    COLORS: {
      BLOOD_RED: ['#8b0d14', '#a8131b', '#c61b24', '#69090f'],
      BLOOD_ANDROID: ['#1ca8c9', '#38d3f2', '#0d7591', '#78ecff'],
      ACID: ['#6cff3a', '#44db24', '#a4ff6e'],
      NAPALM: ['#f59d2a', '#e86f1c', '#ffcc52'],
      WATER: ['#3fa7e8', '#5ec2fa', '#2882c2'],
      CRYO: ['#8beeff', '#c4f8ff', '#4bc7eb'],
      HEAL: ['#4bf0a5', '#87ffd0', '#24b875'],
      MUTAGEN: ['#c945f5', '#f26dff', '#8a23b8']
    }
  };

  // Tool & item catalog for sleek minimalist drawer
  D.CATALOG = [
    {
      id: 'interact',
      label: 'TOOL',
      title: 'INTERACT',
      items: [
        { id: 'grab', label: 'Grab', swatch: '#dce3ee', hint: 'LMB grab & fling · F freeze · R rotate · RMB inspect' },
        { id: 'rope', label: 'Rope', swatch: '#c9a973', hint: 'Drag between two bodies or walls to tether' },
        { id: 'rod', label: 'Steel Rod', swatch: '#7f8fa6', hint: 'Drag between two points to weld a rigid strut' },
        { id: 'wire', label: 'Shock Wire', swatch: '#59c9e8', hint: 'Drag between bodies to link a live electric cable' },
        { id: 'activate', label: 'Activate', swatch: '#58d68d', hint: 'Click thrusters, C4, saws, turrets, or mines to toggle' },
        { id: 'erase', label: 'Delete', swatch: '#e05a47', hint: 'Click any NPC, prop, or link to remove it' }
      ]
    },
    {
      id: 'spawn',
      label: 'NPC',
      title: 'SUBJECTS',
      items: [
        { id: 'npc_subject', label: 'Subject', swatch: '#c8cfd6', hint: 'Click to spawn a baseline lab test subject' },
        { id: 'npc_civilian', label: 'Civilian', swatch: '#7fa8d4', hint: 'Click to spawn a panicky civilian NPC' },
        { id: 'npc_guard', label: 'Guard', swatch: '#4a6572', hint: 'Click to spawn an armored guard (picks up weapons & fights)' },
        { id: 'npc_heavy', label: 'Heavy', swatch: '#a86b59', hint: 'Click to spawn a tough high-mass brawler' },
        { id: 'npc_android', label: 'Android', swatch: '#59c9e8', hint: 'Click to spawn a synth android (cyan coolant, shorts in water)' }
      ]
    },
    {
      id: 'weapons',
      label: 'ARMS',
      title: 'WEAPONS',
      sections: [
        {
          name: 'Firearms',
          items: [
            { id: 'gun_pistol', label: 'Pistol', swatch: '#9ea8b8', hint: 'Click to fire · R flip direction · Shift+Click to drop prop' },
            { id: 'gun_shotgun', label: 'Shotgun', swatch: '#c97b4b', hint: 'Click for 8-pellet blast · R flip · Shift+Click to drop' },
            { id: 'gun_smg', label: 'SMG', swatch: '#7b8799', hint: 'Hold LMB for rapid fire · R flip · Shift+Click to drop' },
            { id: 'gun_minigun', label: 'Minigun', swatch: '#e5b249', hint: 'Hold LMB for rotary cannon fire · R flip direction' },
            { id: 'gun_railgun', label: 'Railgun', swatch: '#59c9e8', hint: 'Click for piercing rail beam · R flip direction' }
          ]
        },
        {
          name: 'Blades & Melee',
          items: [
            { id: 'melee_knife', label: 'Knife', swatch: '#d0d7e2', hint: 'Swipe to slash or stab · Shift+Click to spawn physical blade' },
            { id: 'melee_katana', label: 'Katana', swatch: '#eef4ff', hint: 'Fast swipe cleanly dismembers limbs & props' },
            { id: 'melee_hammer', label: 'Sledge', swatch: '#8f6b53', hint: 'Swipe to shatter bones and launch targets across chamber' },
            { id: 'melee_chainsaw', label: 'Chainsaw', swatch: '#e05a47', hint: 'Hold LMB and drag through targets to shred' }
          ]
        },
        {
          name: 'Explosives',
          items: [
            { id: 'exp_grenade', label: 'Grenade', swatch: '#5d7a52', hint: 'Click & drag to toss a live frag grenade' },
            { id: 'exp_c4', label: 'C4 Charge', swatch: '#d49b27', hint: 'Click to stick C4 onto walls, props, or NPCs · Press G to detonate' },
            { id: 'exp_mine', label: 'Landmine', swatch: '#a3483b', hint: 'Click to place a pressure-triggered floor mine' },
            { id: 'exp_nuke', label: 'Thermobaric', swatch: '#ff6e42', hint: 'Click to drop a devastating micro-thermobaric charge' }
          ]
        }
      ]
    },
    {
      id: 'liquids',
      label: 'FLUID',
      title: 'LIQUIDS & CHEM',
      items: [
        { id: 'liq_water', label: 'Water', swatch: '#3fa7e8', hint: 'Hold LMB to flood chamber · Shift+Hold for high-flow flood hose' },
        { id: 'liq_acid', label: 'Acid', swatch: '#6cff3a', hint: 'Hold LMB to pour corrosive acid · Shift+Hold to flood fast' },
        { id: 'liq_napalm', label: 'Napalm', swatch: '#f59d2a', hint: 'Floats on water & ignites in huge chain fires · Shift+Hold fast' },
        { id: 'liq_flame', label: 'Flamer', swatch: '#ff5d2e', hint: 'Hold LMB to unleash pressurized fire & ignite napalm pools' },
        { id: 'liq_cryo', label: 'Cryo N2', swatch: '#8beeff', hint: 'Freezes NPCs brittle & turns water pools into solid ice' },
        { id: 'liq_blood', label: 'Blood', swatch: '#b5141d', hint: 'Hold LMB to flood with dense blood · Sinks under water' },
        { id: 'liq_heal', label: 'Heal Serum', swatch: '#4bf0a5', hint: 'Submerging NPCs heals wounds & revives the dead' },
        { id: 'liq_mutagen', label: 'Rage Serum', swatch: '#c945f5', hint: 'Submerging NPCs drives them into berserk rage' },
        { id: 'liq_drain', label: 'Drain', swatch: '#7c899e', hint: 'Hold LMB to vacuum & drain liquid from the chamber' }
      ]
    },
    {
      id: 'props',
      label: 'PROP',
      title: 'PROPS & TRAPS',
      items: [
        { id: 'prop_crate', label: 'Wood Crate', swatch: '#b07b4a', hint: 'Click to spawn a breakable flammable crate' },
        { id: 'prop_barrel', label: 'Red Barrel', swatch: '#cf382d', hint: 'Click to spawn a volatile explosive fuel barrel' },
        { id: 'prop_steel', label: 'Steel Box', swatch: '#647285', hint: 'Click to spawn a heavy industrial steel block' },
        { id: 'prop_anvil', label: 'Anvil', swatch: '#3b424d', hint: 'Click to drop an ultra-heavy bone-crushing anvil' },
        { id: 'prop_spikes', label: 'Spike Strip', swatch: '#bcc5d1', hint: 'Click to place impaling steel spikes (R to rotate)' },
        { id: 'prop_bounce', label: 'Launch Pad', swatch: '#e5b249', hint: 'Click to place a high-velocity pneumatic bounce pad' },
        { id: 'prop_saw', label: 'Sawblade', swatch: '#d6dde6', hint: 'Click to place a motorized spinning dismemberment saw' },
        { id: 'prop_thruster', label: 'Thruster', swatch: '#e86f1c', hint: 'Click to attach/spawn a rocket thruster · Press E to ignite' },
        { id: 'prop_turret', label: 'Auto Turret', swatch: '#e05a47', hint: 'Click to deploy an automated laser-tracking sentry gun' },
        { id: 'prop_knife', label: 'Loose Blade', swatch: '#d0d7e2', hint: 'Click to drop a physical impaling combat blade' }
      ]
    },
    {
      id: 'god',
      label: 'GOD',
      title: 'GOD POWERS',
      items: [
        { id: 'god_blackhole', label: 'Black Hole', swatch: '#9c59ff', hint: 'Hold LMB to spawn a ripping singularity · Release to slingshot' },
        { id: 'god_lightning', label: 'Smite Bolt', swatch: '#7be3ff', hint: 'Click or hold LMB to strike with high-voltage lightning' },
        { id: 'god_shockwave', label: 'Force Blast', swatch: '#f2f5fa', hint: 'Click to unleash a massive radial kinetic shockwave' },
        { id: 'god_laser', label: 'Cutter Beam', swatch: '#ff3b5c', hint: 'Hold LMB to slice cleanly through flesh and steel' },
        { id: 'god_vortex', label: 'Telekinesis', swatch: '#58d68d', hint: 'Hold LMB to swirl and hurl everything around cursor' },
        { id: 'god_vaporize', label: 'Disintegrate', swatch: '#ff9642', hint: 'Hold LMB to vaporize matter into glowing pixel ash' }
      ]
    }
  ];

  // Architectural Sandbox Locations (SCENES changes the physical room & atmosphere — zero preset chaos!)
  // World interior: X [64 .. 2336], Y [64 .. 1016] (width 2272, height 952)
  D.LOCATIONS = {
    facility: {
      id: 'facility',
      name: 'Facility',
      camX: 1200,
      camY: 825,
      zoom: 1.45,
      theme: {
        bg: '#14181f', tileA: '#171c24', tileB: '#151a22', seam: '#10141a',
        column: '#10141a', colHi: '#1c222d',
        light: 'rgba(185, 215, 245, 0.032)', lamp: '#d7ecff',
        wall: '#0a0d11', floor: '#242c38', floorHi: '#333e50',
        hazardA: '#70551d', hazardB: '#13171d', border: '#293240'
      },
      blocks: []
    },
    pit: {
      id: 'pit',
      name: 'The Pit',
      camX: 1200,
      camY: 805,
      zoom: 1.35,
      theme: {
        bg: '#13161b', tileA: '#161a21', tileB: '#14181e', seam: '#0f1217',
        column: '#0e1116', colHi: '#1c212b',
        light: 'rgba(180, 208, 240, 0.034)', lamp: '#cfe5ff',
        wall: '#090b0f', floor: '#232a36', floorHi: '#323c4d',
        hazardA: '#7a591c', hazardB: '#13161c', border: '#2a3342'
      },
      blocks: [
        // Left raised concrete deck
        { x: 64, y: 744, w: 840, h: 272, style: 'concrete' },
        // Right raised concrete deck (leaving a 592px wide, 272px deep central containment pit!)
        { x: 1496, y: 744, w: 840, h: 272, style: 'concrete' }
      ]
    },
    tower: {
      id: 'tower',
      name: 'Tower',
      camX: 1200,
      camY: 600,
      zoom: 1.15,
      theme: {
        bg: '#161418', tileA: '#1a171d', tileB: '#17151a', seam: '#110f14',
        column: '#100e13', colHi: '#241f29',
        light: 'rgba(245, 200, 145, 0.036)', lamp: '#ffe2b8',
        wall: '#0b0a0d', floor: '#2a2630', floorHi: '#3d3745',
        hazardA: '#825824', hazardB: '#161318', border: '#332d3b'
      },
      blocks: [
        // 3 staggered steel drop-shaft catwalks for long tumbles & waterfalls
        { x: 64,   y: 320, w: 860, h: 32, style: 'steel' },
        { x: 1120, y: 536, w: 1216, h: 32, style: 'steel' },
        { x: 64,   y: 752, w: 980, h: 32, style: 'steel' }
      ]
    },
    stairs: {
      id: 'stairs',
      name: 'Stairwell',
      camX: 1120,
      camY: 710,
      zoom: 1.3,
      theme: {
        bg: '#15171a', tileA: '#191b1f', tileB: '#16181c', seam: '#101215',
        column: '#101215', colHi: '#21252b',
        light: 'rgba(210, 220, 232, 0.032)', lamp: '#e2ebf5',
        wall: '#0a0b0d', floor: '#272b33', floorHi: '#383e4a',
        hazardA: '#6e5624', hazardB: '#14161a', border: '#2e333d'
      },
      blocks: [
        // High left landing + 9 descending concrete steps down to wide right floor!
        { x: 64,  y: 384, w: 540, h: 632, style: 'concrete' },
        { x: 604, y: 456, w: 96,  h: 560, style: 'concrete' },
        { x: 700, y: 528, w: 96,  h: 488, style: 'concrete' },
        { x: 796, y: 600, w: 96,  h: 416, style: 'concrete' },
        { x: 892, y: 672, w: 96,  h: 344, style: 'concrete' },
        { x: 988, y: 744, w: 96,  h: 272, style: 'concrete' },
        { x: 1084, y: 816, w: 96, h: 200, style: 'concrete' },
        { x: 1180, y: 888, w: 96, h: 128, style: 'concrete' },
        { x: 1276, y: 952, w: 96, h: 64,  style: 'concrete' }
      ]
    },
    tank: {
      id: 'tank',
      name: 'Bio Tank',
      camX: 1200,
      camY: 790,
      zoom: 1.35,
      theme: {
        bg: '#10181f', tileA: '#131d26', tileB: '#111a22', seam: '#0c1319',
        column: '#0b1218', colHi: '#1b2b38',
        light: 'rgba(130, 225, 245, 0.038)', lamp: '#b8f2ff',
        wall: '#080e13', floor: '#1d2c38', floorHi: '#2c4254',
        hazardA: '#2a788c', hazardB: '#0f1820', border: '#253a4a'
      },
      blocks: [
        // Heavy open-top central containment vat walls + flanking observation platforms
        { x: 856,  y: 640, w: 32,  h: 376, style: 'steel' },
        { x: 1512, y: 640, w: 32,  h: 376, style: 'steel' },
        { x: 480,  y: 640, w: 376, h: 28,  style: 'steel' },
        { x: 1544, y: 640, w: 376, h: 28,  style: 'steel' }
      ]
    },
    bunker: {
      id: 'bunker',
      name: 'Bunker',
      camX: 1200,
      camY: 785,
      zoom: 1.4,
      theme: {
        bg: '#151412', tileA: '#191815', tileB: '#171613', seam: '#100f0d',
        column: '#0f0e0c', colHi: '#24221e',
        light: 'rgba(245, 195, 120, 0.04)', lamp: '#ffd999',
        wall: '#0a0908', floor: '#292723', floorHi: '#3d3932',
        hazardA: '#805b1f', hazardB: '#171512', border: '#332f29'
      },
      blocks: [
        // Heavy low reinforced concrete ceiling & two recessed blast bulkheads
        { x: 64,   y: 64,  w: 2272, h: 360, style: 'concrete' },
        { x: 760,  y: 424, w: 48,   h: 280, style: 'concrete' },
        { x: 1592, y: 424, w: 48,   h: 280, style: 'concrete' },
        { x: 1080, y: 896, w: 240,  h: 120, style: 'steel' }
      ]
    }
  };

  // User-adjustable persistent game settings
  const DEFAULT_SETTINGS = {
    screenShake: 0.45,     // 0 .. 1.5
    hitstop: 0.6,          // 0 .. 1.0
    screenFlash: true,
    goreLevel: 1.0,        // 0.4 (Low) | 1.0 (Normal) | 1.8 (Brutal)
    npcDurability: 1.0,    // 0.5 .. 2.0
    fallDamage: 0.5,       // 0 .. 1.5
    masterVolume: 0.72,    // 0 .. 1.0
    ambienceVolume: 0.55,  // 0 .. 1.0
    customCursor: true
  };

  const STORAGE_KEY = 'dinker_settings_v1';
  let loadedSettings = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) loadedSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (_) {}

  D.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  D.SETTINGS = loadedSettings;
  D.saveSettings = function () {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(D.SETTINGS));
    } catch (_) {}
  };
  D.resetSettings = function () {
    Object.assign(D.SETTINGS, DEFAULT_SETTINGS);
    D.saveSettings();
  };

  // Quick lookup map for tools
  D.TOOLS_BY_ID = {};
  for (const cat of D.CATALOG) {
    if (cat.items) {
      for (const item of cat.items) D.TOOLS_BY_ID[item.id] = { ...item, category: cat.id };
    }
    if (cat.sections) {
      for (const sec of cat.sections) {
        for (const item of sec.items) D.TOOLS_BY_ID[item.id] = { ...item, category: cat.id };
      }
    }
  }
})(window.Dinker);
