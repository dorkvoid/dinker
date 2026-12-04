window.Dinker = window.Dinker || {};

(function (D) {
  const M = D.Math;

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfxBus = null;
      this.reverbBus = null;
      this.ambienceBus = null;
      this.noiseBuf = null;
      this.brownBuf = null;

      this.muted = false;
      this.started = false;
      this.timeScale = 1.0;

      // Rate-limit map to prevent audio clipping during chaotic pileups
      this._lastPlayed = Object.create(null);
      this._ambTimer = 0;
    }

    unlock() {
      if (this.started) {
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.started = true;

      // Master compressor to keep explosions punchy without distortion
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : D.SETTINGS.masterVolume;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.92;
      this.sfxBus.connect(this.master);

      // Procedural concrete chamber reverb
      this.reverbBus = this.ctx.createGain();
      this.reverbBus.gain.value = 0.28;
      const conv = this.ctx.createConvolver();
      conv.buffer = this._createChamberIR(1.45, 2.8);
      this.reverbBus.connect(conv);
      conv.connect(this.master);

      this.noiseBuf = this._createWhiteNoise(2.0);
      this.brownBuf = this._createBrownNoise(4.0);

      this._startAmbience();
    }

    setMuted(flag) {
      this.muted = !!flag;
      this.updateVolumes();
    }

    updateVolumes() {
      if (!this.ctx) return;
      if (this.master) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : D.SETTINGS.masterVolume, this.ctx.currentTime, 0.04);
      }
      if (this.ambienceBus) {
        this.ambienceBus.gain.setTargetAtTime(D.SETTINGS.ambienceVolume * 0.36, this.ctx.currentTime, 0.06);
      }
    }

    setTimeScale(scale) {
      this.timeScale = M.clamp(scale, 0.08, 1.0);
    }

    _pitchFactor() {
      return Math.pow(this.timeScale, 0.42);
    }

    _canPlay(key, minGapMs = 40) {
      if (!this.started || this.muted || !this.ctx) return false;
      const now = performance.now();
      if (this._lastPlayed[key] && now - this._lastPlayed[key] < minGapMs) return false;
      this._lastPlayed[key] = now;
      return true;
    }

    _createWhiteNoise(seconds) {
      const sr = this.ctx.sampleRate;
      const len = (sr * seconds) | 0;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return buf;
    }

    _createBrownNoise(seconds) {
      const sr = this.ctx.sampleRate;
      const len = (sr * seconds) | 0;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.025 * w) / 1.025;
        data[i] = last * 3.2;
      }
      return buf;
    }

    _createChamberIR(seconds, decay) {
      const sr = this.ctx.sampleRate;
      const len = (sr * seconds) | 0;
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const env = Math.pow(1 - t, decay);
          const n = (Math.random() * 2 - 1) * env;
          // Mild lowpass damping for cold concrete walls
          lp = lp * 0.62 + n * 0.38;
          d[i] = lp;
        }
      }
      return buf;
    }

    _startAmbience() {
      const ctx = this.ctx;
      this.ambienceBus = ctx.createGain();
      this.ambienceBus.gain.value = D.SETTINGS.ambienceVolume * 0.36;
      this.ambienceBus.connect(this.master);

      // Deep HVAC facility rumble
      const vent = ctx.createBufferSource();
      vent.buffer = this.brownBuf;
      vent.loop = true;
      const ventFilter = ctx.createBiquadFilter();
      ventFilter.type = 'bandpass';
      ventFilter.frequency.value = 78;
      ventFilter.Q.value = 0.85;
      const ventGain = ctx.createGain();
      ventGain.gain.value = 0.42;
      vent.connect(ventFilter);
      ventFilter.connect(ventGain);
      ventGain.connect(this.ambienceBus);
      vent.start();

      // Subtle overhead fluorescent ballast hum (60Hz + 120Hz)
      const hum1 = ctx.createOscillator();
      hum1.type = 'sine';
      hum1.frequency.value = 60;
      const hum2 = ctx.createOscillator();
      hum2.type = 'triangle';
      hum2.frequency.value = 120;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 260;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.032;

      hum1.connect(humFilter);
      hum2.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(this.ambienceBus);
      hum1.start();
      hum2.start();
    }

    update(dt) {
      if (!this.started || this.muted || !this.ctx) return;
      this._ambTimer += dt;
      if (this._ambTimer > 14 + Math.random() * 14) {
        this._ambTimer = 0;
        this._playDistantFacilityClunk();
      }
    }

    _playDistantFacilityClunk() {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(M.rand(65, 115), now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.05, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
      osc.connect(g);
      g.connect(this.reverbBus);
      osc.start(now);
      osc.stop(now + 0.48);
    }

    playImpact(speed, matA = 'flesh', matB = 'concrete') {
      const vol = M.clamp((speed - 140) / 850, 0.05, 0.72);
      const key = 'imp_' + matA;
      if (!this._canPlay(key, 38)) return;

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      if (matA === 'metal' || matB === 'metal') {
        // Metallic clang: resonant inharmonic partials
        const base = M.rand(260, 440) * pf;
        const ratios = [1, 1.54, 2.31];
        for (let i = 0; i < ratios.length; i++) {
          const osc = ctx.createOscillator();
          osc.type = i === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(base * ratios[i], now);
          const g = ctx.createGain();
          g.gain.setValueAtTime(vol * (0.28 / (i + 1)), now);
          g.gain.exponentialRampToValueAtTime(0.001, now + (0.28 / pf));
          osc.connect(g);
          g.connect(this.sfxBus);
          g.connect(this.reverbBus);
          osc.start(now);
          osc.stop(now + (0.3 / pf));
        }
      } else if (matA === 'wood' || matB === 'wood') {
        // Hollow wooden knock
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(M.rand(155, 220) * pf, now);
        osc.frequency.exponentialRampToValueAtTime(70 * pf, now + 0.09);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol * 0.45, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.12);
      } else {
        // Visceral flesh thud + wet slap
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(M.rand(110, 145) * pf, now);
        osc.frequency.exponentialRampToValueAtTime(38 * pf, now + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol * 0.55, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.15);

        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = M.rand(650, 1150) * pf;
        bp.Q.value = 1.4;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 0.32, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        n.connect(bp);
        bp.connect(ng);
        ng.connect(this.sfxBus);
        n.start(now);
        n.stop(now + 0.09);
      }
    }

    playBoneCrack(isAndroid = false) {
      if (!this._canPlay('bone', 55)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime((isAndroid ? 2800 : 1950) * pf, now);
      hp.Q.value = 3.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.58, now);
      g.gain.exponentialRampToValueAtTime(0.002, now + 0.055);
      n.connect(hp);
      hp.connect(g);
      g.connect(this.sfxBus);
      g.connect(this.reverbBus);
      n.start(now);
      n.stop(now + 0.065);

      // Secondary micro-snap 22ms later
      const n2 = ctx.createBufferSource();
      n2.buffer = this.noiseBuf;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.35, now + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      n2.connect(hp);
      hp.connect(g2);
      g2.connect(this.sfxBus);
      n2.start(now + 0.02);
      n2.stop(now + 0.075);
    }

    playDismember(isAndroid = false) {
      if (!this._canPlay('dismember', 50)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      this.playBoneCrack(isAndroid);

      // Wet tearing squelch
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isAndroid ? 1600 : 950) * pf, now);
      bp.frequency.exponentialRampToValueAtTime((isAndroid ? 600 : 320) * pf, now + 0.22);
      bp.Q.value = 2.6;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.55, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      n.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      g.connect(this.reverbBus);
      n.start(now);
      n.stop(now + 0.26);
    }

    playHeadPop(isAndroid = false) {
      if (!this._canPlay('headpop', 40)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180 * pf, now);
      osc.frequency.exponentialRampToValueAtTime(34 * pf, now + 0.16);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.7, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(og);
      og.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.2);

      this.playDismember(isAndroid);
    }

    playGun(type = 'pistol') {
      const gap = type === 'minigun' ? 35 : (type === 'smg' ? 45 : 30);
      if (!this._canPlay('gun_' + type, gap)) return;

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      if (type === 'railgun') {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1600 * pf, now);
        osc.frequency.exponentialRampToValueAtTime(90 * pf, now + 0.28);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.45, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.connect(og);
        og.connect(this.sfxBus);
        og.connect(this.reverbBus);
        osc.start(now);
        osc.stop(now + 0.34);
      }

      // Sub punch
      const punchFreq = type === 'shotgun' ? 145 : (type === 'minigun' ? 175 : 210);
      const punchDur = type === 'shotgun' ? 0.22 : 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(punchFreq * pf, now);
      osc.frequency.exponentialRampToValueAtTime(32 * pf, now + punchDur);
      const og = ctx.createGain();
      og.gain.setValueAtTime(type === 'shotgun' ? 0.78 : 0.52, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + punchDur + 0.02);
      osc.connect(og);
      og.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + punchDur + 0.03);

      // Sharp crack + concrete reverb tail
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime((type === 'shotgun' ? 3400 : 4800) * pf, now);
      lp.frequency.exponentialRampToValueAtTime(420 * pf, now + (type === 'shotgun' ? 0.26 : 0.14));

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(type === 'shotgun' ? 0.85 : (type === 'minigun' ? 0.45 : 0.62), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + (type === 'shotgun' ? 0.28 : 0.15));

      n.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxBus);
      ng.connect(this.reverbBus);
      n.start(now);
      n.stop(now + (type === 'shotgun' ? 0.3 : 0.17));
    }

    playExplosion(scale = 1.0) {
      if (!this._canPlay('exp', 45)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();
      const dur = M.clamp(0.75 * scale, 0.55, 2.2) / pf;

      // Sub boom
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(95 * pf, now);
      osc.frequency.exponentialRampToValueAtTime(22 * pf, now + dur * 0.7);
      const og = ctx.createGain();
      og.gain.setValueAtTime(Math.min(0.95, 0.72 * scale), now);
      og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.8);
      osc.connect(og);
      og.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + dur * 0.85);

      // Roaring blast noise
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600 * pf, now);
      lp.frequency.exponentialRampToValueAtTime(160 * pf, now + dur);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(Math.min(0.92, 0.75 * scale), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + dur);

      n.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxBus);
      ng.connect(this.reverbBus);
      n.start(now);
      n.stop(now + dur + 0.05);
    }

    playBlade(heavy = false) {
      if (!this._canPlay('blade', 65)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((heavy ? 700 : 1800) * pf, now);
      bp.frequency.exponentialRampToValueAtTime((heavy ? 240 : 620) * pf, now + 0.14);
      bp.Q.value = 2.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      n.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      n.start(now);
      n.stop(now + 0.18);
    }

    playChainsaw() {
      if (!this._canPlay('saw', 75)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(M.rand(105, 130) * pf, now);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 680 * pf;
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    playCasing() {
      if (!this._canPlay('casing', 48)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(M.rand(3600, 4800) * pf, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.055);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    playShatter() {
      if (!this._canPlay('shatter', 60)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();
      for (let i = 0; i < 4; i++) {
        const delay = i * 0.018;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(M.rand(2200, 5200) * pf, now + delay);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.16, now + delay);
        g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.14);
        osc.connect(g);
        g.connect(this.sfxBus);
        g.connect(this.reverbBus);
        osc.start(now + delay);
        osc.stop(now + delay + 0.15);
      }
    }

    playLiquid(kind) {
      if (!this._canPlay('liq_' + kind, 85)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      if (kind === 'heal') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520 * pf, now);
        osc.frequency.exponentialRampToValueAtTime(880 * pf, now + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.15);
        return;
      }

      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      if (kind === 'acid') f.frequency.value = 3200 * pf;
      else if (kind === 'flame') f.frequency.value = 520 * pf;
      else if (kind === 'cryo') f.frequency.value = 4200 * pf;
      else f.frequency.value = 1200 * pf;
      f.Q.value = 1.5;

      const g = ctx.createGain();
      g.gain.setValueAtTime(kind === 'flame' ? 0.24 : 0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      n.connect(f);
      f.connect(g);
      g.connect(this.sfxBus);
      n.start(now);
      n.stop(now + 0.13);
    }

    playGod(kind) {
      const gap = kind === 'laser' || kind === 'blackhole' || kind === 'vortex' ? 95 : 55;
      if (!this._canPlay('god_' + kind, gap)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor();

      if (kind === 'lightning') {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 900 * pf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.62, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        n.connect(hp);
        hp.connect(g);
        g.connect(this.sfxBus);
        g.connect(this.reverbBus);
        n.start(now);
        n.stop(now + 0.26);

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220 * pf, now);
        osc.frequency.exponentialRampToValueAtTime(42 * pf, now + 0.28);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.36, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(og);
        og.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.32);
      } else if (kind === 'shockwave') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(280 * pf, now);
        osc.frequency.exponentialRampToValueAtTime(28 * pf, now + 0.38);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.65, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(g);
        g.connect(this.sfxBus);
        g.connect(this.reverbBus);
        osc.start(now);
        osc.stop(now + 0.45);
      } else if (kind === 'blackhole') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(M.rand(46, 58) * pf, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g);
        g.connect(this.reverbBus);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.17);
      } else if (kind === 'laser') {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(M.rand(290, 340) * pf, now);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1100 * pf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.13);
      } else {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(M.rand(240, 420) * pf, now);
        osc.frequency.exponentialRampToValueAtTime(140 * pf, now + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.14);
      }
    }

    playVoice(kind = 'hurt', pitch = 1.0, isAndroid = false) {
      if (!this._canPlay('voice', 110)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pf = this._pitchFactor() * pitch;

      if (isAndroid) {
        // Synthetic glitch chime/beep
        const osc = ctx.createOscillator();
        osc.type = 'square';
        const f0 = kind === 'death' ? 320 : (kind === 'scream' ? 740 : 480);
        osc.frequency.setValueAtTime(f0 * pf, now);
        osc.frequency.exponentialRampToValueAtTime(f0 * (kind === 'death' ? 0.25 : 0.72) * pf, now + 0.18);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1100;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.21);
        return;
      }

      // Formant-filtered human-like vocal grunt / scream / gasp
      const dur = kind === 'scream' ? M.rand(0.24, 0.42) : (kind === 'death' ? 0.34 : M.rand(0.1, 0.18));
      const baseF = (kind === 'scream' ? M.rand(230, 310) : M.rand(125, 175)) * pf;
      const endF = kind === 'scream' ? baseF * M.rand(0.75, 1.15) : baseF * 0.62;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endF), now + dur);

      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.value = kind === 'scream' ? 780 : 520;
      f1.Q.value = 4.2;

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = kind === 'scream' ? 1650 : 1150;
      f2.Q.value = 5.0;

      const g = ctx.createGain();
      const peak = kind === 'scream' ? 0.22 : 0.16;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(f1);
      osc.connect(f2);
      f1.connect(g);
      f2.connect(g);
      g.connect(this.sfxBus);
      g.connect(this.reverbBus);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    playClick(freq = 640) {
      if (!this._canPlay('ui', 25)) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.04);
    }
  }

  D.AudioEngine = AudioEngine;
})(window.Dinker);
