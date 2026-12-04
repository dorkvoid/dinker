window.Dinker = window.Dinker || {};

(function (D) {
  const CAT_ICONS = {
    interact: '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor"><rect x="3" y="3" width="2" height="7"/><rect x="6" y="2" width="2" height="8"/><rect x="9" y="3" width="2" height="7"/><rect x="12" y="5" width="2" height="6"/><rect x="3" y="9" width="11" height="4"/><rect x="5" y="13" width="7" height="2"/></svg>',
    spawn:    '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor"><rect x="6" y="1" width="4" height="4"/><rect x="4" y="6" width="8" height="5"/><rect x="5" y="11" width="2" height="4"/><rect x="9" y="11" width="2" height="4"/></svg>',
    weapons:  '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor"><rect x="2" y="4" width="12" height="3"/><rect x="2" y="7" width="6" height="2"/><rect x="3" y="9" width="3" height="4"/></svg>',
    liquids:  '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor"><rect x="7" y="2" width="2" height="2"/><rect x="6" y="4" width="4" height="2"/><rect x="5" y="6" width="6" height="2"/><rect x="4" y="8" width="8" height="4"/><rect x="5" y="12" width="6" height="2"/></svg>',
    props:    '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor"><rect x="2" y="2" width="12" height="2"/><rect x="2" y="12" width="12" height="2"/><rect x="2" y="4" width="2" height="8"/><rect x="12" y="4" width="2" height="8"/><rect x="5" y="5" width="2" height="2"/><rect x="7" y="7" width="2" height="2"/><rect x="9" y="9" width="2" height="2"/></svg>',
    god:      '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor"><rect x="8" y="1" width="3" height="2"/><rect x="6" y="3" width="3" height="2"/><rect x="4" y="5" width="3" height="2"/><rect x="3" y="7" width="10" height="2"/><rect x="9" y="9" width="3" height="2"/><rect x="7" y="11" width="3" height="2"/><rect x="5" y="13" width="3" height="2"/></svg>'
  };

  class UIController {
    constructor(game) {
      this.game = game;
      this.openCategory = null;
      this.hudHidden = false;

      this.elHud = document.getElementById('hud');
      this.elRail = document.getElementById('category-rail');
      this.elDrawer = document.getElementById('tool-drawer');
      this.elDrawerTitle = document.getElementById('drawer-title');
      this.elDrawerGrid = document.getElementById('drawer-grid');
      this.elActiveTool = document.getElementById('active-tool-pill');
      this.elLocationBadge = document.getElementById('location-badge');
      this.elHint = document.getElementById('bottom-hint');
      this.elFps = document.getElementById('fps-badge');
      this.elCtxMenu = document.getElementById('context-menu');
      this.elScenePop = document.getElementById('scene-popover');
      this.elOptions = document.getElementById('options-panel');

      this.btnSlowmo = document.getElementById('btn-slowmo');
      this.btnPause = document.getElementById('btn-pause');
      this.btnGravity = document.getElementById('btn-gravity');
      this.btnScene = document.getElementById('btn-scene');
      this.btnClean = document.getElementById('btn-clean');
      this.btnClear = document.getElementById('btn-clear');
      this.btnAudio = document.getElementById('btn-audio');
      this.btnOptions = document.getElementById('btn-options');
      this.btnHideHud = document.getElementById('btn-hide-hud');
      this.btnShowHud = document.getElementById('btn-show-hud');

      this._buildRail();
      this._bindControls();
      this._bindOptions();
      this.syncOptions();
      this.selectTool('grab');
    }

    _buildRail() {
      this.elRail.innerHTML = '';
      for (const cat of D.CATALOG) {
        const btn = document.createElement('button');
        btn.className = 'cat-btn';
        btn.dataset.cat = cat.id;
        btn.innerHTML = `${CAT_ICONS[cat.id] || ''}<span>${cat.label}</span>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.game.audio.unlock();
          this.game.audio.playClick(580);
          this.toggleCategory(cat.id);
        });
        this.elRail.appendChild(btn);
      }
    }

    toggleCategory(catId) {
      if (this.openCategory === catId) {
        this.closeDrawer();
        return;
      }
      this.openCategory = catId;
      this.closeScenePopover();
      this.hideContextMenu();

      const cat = D.CATALOG.find(c => c.id === catId);
      if (!cat) return;

      this.elDrawerTitle.textContent = cat.title;
      this.elDrawerGrid.innerHTML = '';

      const addTile = (item) => {
        const tile = document.createElement('button');
        tile.className = 'tool-tile' + (this.game.activeTool === item.id ? ' selected' : '');
        tile.dataset.tool = item.id;
        tile.innerHTML = `<span class="tool-swatch" style="background:${item.swatch}"></span><span class="tool-label">${item.label}</span>`;
        tile.addEventListener('click', (e) => {
          e.stopPropagation();
          this.game.audio.unlock();
          this.game.audio.playClick(720);
          this.selectTool(item.id);
        });
        this.elDrawerGrid.appendChild(tile);
      };

      if (cat.items) {
        for (const item of cat.items) addTile(item);
      } else if (cat.sections) {
        for (const sec of cat.sections) {
          const h = document.createElement('div');
          h.className = 'drawer-section';
          h.textContent = sec.name;
          this.elDrawerGrid.appendChild(h);
          for (const item of sec.items) addTile(item);
        }
      }

      this.elDrawer.classList.remove('hidden');
      this._syncRailActive();
    }

    closeDrawer() {
      this.openCategory = null;
      this.elDrawer.classList.add('hidden');
      this._syncRailActive();
    }

    _syncRailActive() {
      const curTool = D.TOOLS_BY_ID[this.game.activeTool];
      const activeCat = this.openCategory || (curTool ? curTool.category : null);
      for (const btn of this.elRail.querySelectorAll('.cat-btn')) {
        btn.classList.toggle('active', btn.dataset.cat === activeCat);
      }
    }

    selectTool(toolId) {
      const info = D.TOOLS_BY_ID[toolId];
      if (!info) return;
      this.game.activeTool = toolId;
      this.game.linkStart = null;
      this.game.heldWeaponBlood = 0;
      this.elActiveTool.textContent = info.label;
      this.elHint.textContent = info.hint;

      for (const t of this.elDrawerGrid.querySelectorAll('.tool-tile')) {
        t.classList.toggle('selected', t.dataset.tool === toolId);
      }
      this._syncRailActive();
    }

    _bindControls() {
      document.getElementById('drawer-close').addEventListener('click', () => this.closeDrawer());

      this.btnSlowmo.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.cycleTimeScale();
      });

      this.btnPause.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.togglePause();
      });

      this.btnGravity.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.cycleGravity();
      });

      this.btnScene.addEventListener('click', (e) => {
        e.stopPropagation();
        this.game.audio.unlock();
        this.closeDrawer();
        this.elScenePop.classList.toggle('hidden');
      });

      for (const opt of this.elScenePop.querySelectorAll('.scene-opt')) {
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          this.game.audio.unlock();
          this.game.audio.playClick(660);
          this.game.loadLocation(opt.dataset.scene, false);
          this.closeScenePopover();
        });
      }

      this.btnClean.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.playClick(520);
        this.game.cleanGore();
      });

      this.btnClear.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.playClick(340);
        this.game.clearAll();
      });

      this.btnAudio.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.setMuted(!this.game.audio.muted);
        this.syncStatus();
      });

      this.btnOptions.addEventListener('click', (e) => {
        e.stopPropagation();
        this.game.audio.unlock();
        this.game.audio.playClick(620);
        this.closeScenePopover();
        this.elOptions.classList.toggle('hidden');
        this.btnOptions.classList.toggle('active', !this.elOptions.classList.contains('hidden'));
      });

      document.getElementById('options-close').addEventListener('click', () => this.closeOptions());

      this.btnHideHud.addEventListener('click', () => this.toggleHud());
      this.btnShowHud.addEventListener('click', () => this.toggleHud());

      // Close popovers when clicking canvas
      window.addEventListener('pointerdown', (e) => {
        if (!this.elScenePop.contains(e.target) && e.target !== this.btnScene) {
          this.closeScenePopover();
        }
        if (!this.elOptions.contains(e.target) && e.target !== this.btnOptions) {
          this.closeOptions();
        }
        if (!this.elCtxMenu.contains(e.target)) {
          this.hideContextMenu();
        }
      });
    }

    _bindOptions() {
      const S = D.SETTINGS;
      const goreVals = [0.4, 1.0, 1.8];

      const onRange = (id, fn) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
          fn(parseFloat(el.value));
          D.saveSettings();
          this.syncOptions();
          this.game.applySettings();
        });
      };

      onRange('opt-shake', v => { S.screenShake = v / 100; });
      onRange('opt-hitstop', v => { S.hitstop = v / 100; });
      onRange('opt-durability', v => { S.npcDurability = v / 100; });
      onRange('opt-fall', v => { S.fallDamage = v / 100; });
      onRange('opt-gore', v => { S.goreLevel = goreVals[v | 0] || 1.0; });
      onRange('opt-vol', v => { S.masterVolume = v / 100; });
      onRange('opt-amb', v => { S.ambienceVolume = v / 100; });

      document.getElementById('opt-flash').addEventListener('click', () => {
        S.screenFlash = !S.screenFlash;
        D.saveSettings();
        this.syncOptions();
        this.game.applySettings();
      });

      document.getElementById('opt-cursor').addEventListener('click', () => {
        S.customCursor = !S.customCursor;
        D.saveSettings();
        this.syncOptions();
        this.game.applySettings();
      });

      document.getElementById('opt-reset').addEventListener('click', () => {
        D.resetSettings();
        this.syncOptions();
        this.game.applySettings();
        this.game.audio.playClick(520);
      });
    }

    syncOptions() {
      const S = D.SETTINGS;
      const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
      const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

      setVal('opt-shake', Math.round(S.screenShake * 100));
      setTxt('val-shake', Math.round(S.screenShake * 100) + '%');

      setVal('opt-hitstop', Math.round(S.hitstop * 100));
      setTxt('val-hitstop', Math.round(S.hitstop * 100) + '%');

      setVal('opt-durability', Math.round(S.npcDurability * 100));
      setTxt('val-durability', S.npcDurability.toFixed(1) + 'x');

      setVal('opt-fall', Math.round(S.fallDamage * 100));
      setTxt('val-fall', Math.round(S.fallDamage * 100) + '%');

      const gIdx = S.goreLevel < 0.7 ? 0 : (S.goreLevel > 1.3 ? 2 : 1);
      setVal('opt-gore', gIdx);
      setTxt('val-gore', ['LOW', 'NORMAL', 'BRUTAL'][gIdx]);

      setVal('opt-vol', Math.round(S.masterVolume * 100));
      setTxt('val-vol', Math.round(S.masterVolume * 100) + '%');

      setVal('opt-amb', Math.round(S.ambienceVolume * 100));
      setTxt('val-amb', Math.round(S.ambienceVolume * 100) + '%');

      const bf = document.getElementById('opt-flash');
      if (bf) { bf.textContent = S.screenFlash ? 'ON' : 'OFF'; bf.classList.toggle('active', S.screenFlash); }

      const bc = document.getElementById('opt-cursor');
      if (bc) { bc.textContent = S.customCursor ? 'ON' : 'OFF'; bc.classList.toggle('active', S.customCursor); }
    }

    toggleOptions() {
      this.closeScenePopover();
      this.elOptions.classList.toggle('hidden');
      this.btnOptions.classList.toggle('active', !this.elOptions.classList.contains('hidden'));
    }

    closeOptions() {
      this.elOptions.classList.add('hidden');
      this.btnOptions.classList.remove('active');
    }

    closeScenePopover() {
      this.elScenePop.classList.add('hidden');
    }

    toggleHud() {
      this.hudHidden = !this.hudHidden;
      this.elHud.classList.toggle('hud-hidden', this.hudHidden);
      this.btnShowHud.classList.toggle('hidden', !this.hudHidden);
      if (this.hudHidden) {
        this.closeDrawer();
        this.closeScenePopover();
        this.closeOptions();
        this.hideContextMenu();
      }
    }

    syncStatus() {
      const g = this.game;
      const tPreset = D.CONFIG.TIME_SCALES[g.timeScaleIdx];
      this.btnSlowmo.textContent = tPreset.label;
      this.btnSlowmo.classList.toggle('active-cyan', g.timeScaleIdx > 0);

      this.btnPause.textContent = g.paused ? 'PAUSED' : 'RUN';
      this.btnPause.classList.toggle('active', g.paused);

      const grav = D.CONFIG.GRAVITY_PRESETS[g.gravityIdx];
      this.btnGravity.textContent = grav.label;
      this.btnGravity.classList.toggle('active-cyan', g.gravityIdx !== 0);

      this.btnAudio.textContent = g.audio.muted ? 'MUTE' : 'SFX';
      this.btnAudio.classList.toggle('active', g.audio.muted);

      const loc = D.LOCATIONS[g.currentLocation] || D.LOCATIONS.facility;
      if (this.elLocationBadge) this.elLocationBadge.textContent = loc.name.toUpperCase();
      for (const opt of this.elScenePop.querySelectorAll('.scene-opt')) {
        opt.classList.toggle('active', opt.dataset.scene === loc.id);
      }
    }

    setFps(fps) {
      this.elFps.textContent = fps + ' FPS';
    }

    showContextMenu(clientX, clientY, body) {
      this.elCtxMenu.innerHTML = '';
      const isNpc = body.owner && body.owner.isRagdoll;
      const isProp = body.owner && body.owner.isProp;
      const title = isNpc ? body.owner.cfg.name.toUpperCase() : (isProp ? body.owner.kind.toUpperCase() : 'OBJECT');

      const header = document.createElement('div');
      header.className = 'ctx-header';
      header.textContent = title;
      this.elCtxMenu.appendChild(header);

      const addAction = (label, fn, danger = false) => {
        const b = document.createElement('button');
        b.className = 'ctx-btn' + (danger ? ' danger' : '');
        b.textContent = label;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          fn();
          this.hideContextMenu();
        });
        this.elCtxMenu.appendChild(b);
      };

      if (isNpc) {
        const npc = body.owner;
        addAction('Heal / Revive', () => npc.heal());
        addAction('Ignite', () => npc.ignite(body.limb));
        addAction('Freeze Solid', () => npc.freezeAll(1.0));
        addAction('Electrocute', () => npc.electrocute(1.4));
        addAction(npc.rage ? 'Calm Down' : 'Berserk Rage', () => {
          npc.rage = !npc.rage;
          if (npc.rage) npc.ai.emotion = 'angry';
        });
        addAction(body.frozen ? 'Unfreeze Pos' : 'Freeze Pos', () => npc.setFrozen(!body.frozen));
        addAction('Kill', () => npc.kill(), true);
        addAction('Delete', () => npc.remove(), true);
      } else if (isProp) {
        const prop = body.owner;
        if (prop.kind === 'saw' || prop.kind === 'thruster' || prop.kind === 'turret') {
          addAction(prop.active ? 'Turn Off' : 'Activate', () => prop.toggle());
        }
        if (prop.kind === 'barrel' || prop.kind === 'c4' || prop.kind === 'nuke' || prop.kind === 'mine' || prop.kind === 'grenade') {
          addAction('Detonate', () => prop.detonate(), true);
        }
        addAction(body.frozen ? 'Unfreeze Pos' : 'Freeze Pos', () => body.setFrozen(!body.frozen));
        addAction('Ignite', () => prop.ignite());
        addAction('Delete', () => prop.remove(), true);
      }

      this.elCtxMenu.classList.remove('hidden');
      const rect = this.elCtxMenu.getBoundingClientRect();
      const x = Math.min(clientX, window.innerWidth - rect.width - 8);
      const y = Math.min(clientY, window.innerHeight - rect.height - 8);
      this.elCtxMenu.style.left = Math.max(8, x) + 'px';
      this.elCtxMenu.style.top = Math.max(8, y) + 'px';
    }

    hideContextMenu() {
      this.elCtxMenu.classList.add('hidden');
    }
  }

  D.UIController = UIController;
})(window.Dinker);
