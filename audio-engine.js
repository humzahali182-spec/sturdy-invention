/* ============================================================
   محرّك الصوت — سكينة v3
   نغمات + 7 أصوات طبيعة + تحكم + تسجيل + VU + Presets + Playlist
   ============================================================ */

const AudioEngine = {
  ctx: null, masterGain: null, toneGain: null, ambientGain: null,
  layers: [], isPlaying: false, currentSession: null,
  recorder: null, recordedChunks: [],
  vuAnalyser: null, _vuRAF: null,

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.getPref("master", 0.8);
    this.masterGain.connect(this.ctx.destination);
    this.toneGain = this.ctx.createGain();
    this.toneGain.gain.value = this.getPref("tone", 0.7);
    this.toneGain.connect(this.masterGain);
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = this.getPref("ambient", 0.6);
    this.ambientGain.connect(this.masterGain);
  },

  getPref(key, fallback = 0.7) {
    try {
      const saved = JSON.parse(localStorage.getItem("sakina_audio_prefs") || "{}");
      return saved[key] ?? fallback;
    } catch (e) { return fallback; }
  },

  savePrefs() {
    localStorage.setItem("sakina_audio_prefs", JSON.stringify({
      master: this.masterGain?.gain.value ?? 0.8,
      tone: this.toneGain?.gain.value ?? 0.7,
      ambient: this.ambientGain?.gain.value ?? 0.6,
    }));
  },

  setMasterVolume(v) { this.init(); this.masterGain.gain.value = v; this.savePrefs(); },
  setToneVolume(v) { this.init(); this.toneGain.gain.value = v; this.savePrefs(); },
  setAmbientVolume(v) { this.init(); this.ambientGain.gain.value = v; this.savePrefs(); },

  async resume() {
    this.init();
    if (this.ctx.state === "suspended") await this.ctx.resume();
  },

  stop() {
    this.layers.forEach((l) => { try { l.stop?.(); l.disconnect?.(); } catch (e) {} });
    this.layers = [];
    this.isPlaying = false;
    this.currentSession = null;
  },

  addLayer(node, gainValue, fadeInSec = 2, targetBus = "tone") {
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const bus = targetBus === "ambient" ? this.ambientGain : this.toneGain;
    gain.connect(bus);
    node.connect(gain);
    node.start?.();
    const now = this.ctx.currentTime;
    gain.gain.linearRampToValueAtTime(gainValue, now + fadeInSec);
    this.layers.push({
      node, gain,
      stop: () => {
        gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 1.5);
        setTimeout(() => { try { node.stop?.(); gain.disconnect(); } catch (e) {} }, 1600);
      },
      disconnect: () => gain.disconnect(),
    });
  },

  addTone(freq, gainValue = 0.12, options = {}) {
    const { type = "sine", lfoFreq = 0.1, lfoDepth = 0.3, detune = 0 } = options;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    if (detune) osc.detune.value = detune;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = lfoFreq;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = gainValue * lfoDepth;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfo.start();
    this.addLayer(osc, gainValue, 3, "tone");
    this.layers.push({ node: lfo, stop: () => lfo.stop(), disconnect: () => lfo.disconnect() });
  },

  createNoiseBuffer(seconds = 4) {
    const length = this.ctx.sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  },

  addRain(gainValue = 0.15) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(4); src.loop = true;
    const hp = this.ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 800;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 6000;
    const masterRain = this.ctx.createGain(); masterRain.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(masterRain); masterRain.connect(this.ambientGain); src.start();
    const dripSrc = this.ctx.createBufferSource();
    dripSrc.buffer = this.createNoiseBuffer(2); dripSrc.loop = true;
    const dripFilter = this.ctx.createBiquadFilter(); dripFilter.type = "bandpass"; dripFilter.frequency.value = 3000; dripFilter.Q.value = 5;
    const dripGain = this.ctx.createGain(); dripGain.gain.value = 0.3;
    const dripLfo = this.ctx.createOscillator(); dripLfo.frequency.value = 3;
    const dripLfoGain = this.ctx.createGain(); dripLfoGain.gain.value = 0.25;
    dripLfo.connect(dripLfoGain); dripLfoGain.connect(dripGain.gain); dripLfo.start();
    dripSrc.connect(dripFilter); dripFilter.connect(dripGain); dripGain.connect(masterRain); dripSrc.start();
    masterRain.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 3);
    this.layers.push({ stop: () => { src.stop(); dripSrc.stop(); dripLfo.stop(); }, disconnect: () => masterRain.disconnect() });
  },

  addOcean(gainValue = 0.2) {
    const src = this.ctx.createBufferSource(); src.buffer = this.createNoiseBuffer(6); src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 800; lp.Q.value = 1;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.12;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 0.6;
    const waveGain = this.ctx.createGain(); waveGain.gain.value = 0.5;
    lfo.connect(lfoGain); lfoGain.connect(waveGain.gain); lfo.start();
    src.connect(lp); lp.connect(waveGain);
    const master = this.ctx.createGain(); master.gain.value = 0;
    waveGain.connect(master); master.connect(this.ambientGain);
    master.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 4);
    src.start();
    this.layers.push({ stop: () => { src.stop(); lfo.stop(); }, disconnect: () => master.disconnect() });
  },

  addForest(gainValue = 0.15) {
    const wind = this.ctx.createBufferSource(); wind.buffer = this.createNoiseBuffer(6); wind.loop = true;
    const windFilter = this.ctx.createBiquadFilter(); windFilter.type = "lowpass"; windFilter.frequency.value = 500;
    const windGain = this.ctx.createGain(); windGain.gain.value = 0.4;
    const windLfo = this.ctx.createOscillator(); windLfo.frequency.value = 0.07;
    const windLfoGain = this.ctx.createGain(); windLfoGain.gain.value = 0.3;
    windLfo.connect(windLfoGain); windLfoGain.connect(windGain.gain); windLfo.start();
    wind.connect(windFilter); windFilter.connect(windGain); wind.start();
    const master = this.ctx.createGain(); master.gain.value = 0;
    windGain.connect(master); master.connect(this.ambientGain);
    master.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 3);
    const birdInterval = setInterval(() => {
      if (!this.isPlaying) return;
      const baseFreq = 1500 + Math.random() * 1500;
      const duration = 0.15 + Math.random() * 0.2;
      const osc = this.ctx.createOscillator(); osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * (0.7 + Math.random() * 0.6), this.ctx.currentTime + duration);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.15, this.ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(g); g.connect(this.ambientGain);
      osc.start(); osc.stop(this.ctx.currentTime + duration + 0.1);
      setTimeout(() => { try { osc.disconnect(); g.disconnect(); } catch (e) {} }, (duration + 0.2) * 1000);
    }, 4000 + Math.random() * 3000);
    this.layers.push({ stop: () => { wind.stop(); windLfo.stop(); clearInterval(birdInterval); }, disconnect: () => master.disconnect() });
  },

  addFire(gainValue = 0.18) {
    const base = this.ctx.createBufferSource(); base.buffer = this.createNoiseBuffer(4); base.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 600;
    const baseGain = this.ctx.createGain(); baseGain.gain.value = 0.3;
    base.connect(lp); lp.connect(baseGain); base.start();
    const master = this.ctx.createGain(); master.gain.value = 0;
    baseGain.connect(master); master.connect(this.ambientGain);
    master.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 2);
    const crackleInterval = setInterval(() => {
      if (!this.isPlaying) return;
      const burst = this.ctx.createBufferSource(); burst.buffer = this.createNoiseBuffer(0.08);
      const bp = this.ctx.createBiquadFilter(); bp.type = "bandpass";
      bp.frequency.value = 1500 + Math.random() * 2500; bp.Q.value = 10;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.5, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
      burst.connect(bp); bp.connect(g); g.connect(this.ambientGain);
      burst.start();
      setTimeout(() => { try { burst.disconnect(); g.disconnect(); } catch (e) {} }, 200);
    }, 300 + Math.random() * 900);
    this.layers.push({ stop: () => { base.stop(); clearInterval(crackleInterval); }, disconnect: () => master.disconnect() });
  },

  addWind(gainValue = 0.15) {
    const src = this.ctx.createBufferSource(); src.buffer = this.createNoiseBuffer(6); src.loop = true;
    const bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 400; bp.Q.value = 1.5;
    const lfo1 = this.ctx.createOscillator(); lfo1.frequency.value = 0.08;
    const lfo1Gain = this.ctx.createGain(); lfo1Gain.gain.value = 250;
    lfo1.connect(lfo1Gain); lfo1Gain.connect(bp.frequency); lfo1.start();
    const lfo2 = this.ctx.createOscillator(); lfo2.frequency.value = 0.05;
    const lfo2Gain = this.ctx.createGain(); lfo2Gain.gain.value = 0.4;
    const windGain = this.ctx.createGain(); windGain.gain.value = 0.6;
    lfo2.connect(lfo2Gain); lfo2Gain.connect(windGain.gain); lfo2.start();
    src.connect(bp); bp.connect(windGain); src.start();
    const master = this.ctx.createGain(); master.gain.value = 0;
    windGain.connect(master); master.connect(this.ambientGain);
    master.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 3);
    this.layers.push({ stop: () => { src.stop(); lfo1.stop(); lfo2.stop(); }, disconnect: () => master.disconnect() });
  },

  addWaterfall(gainValue = 0.16) {
    const src = this.ctx.createBufferSource(); src.buffer = this.createNoiseBuffer(5); src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3000;
    const hp = this.ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300;
    const foam = this.ctx.createBufferSource(); foam.buffer = this.createNoiseBuffer(2); foam.loop = true;
    const foamFilter = this.ctx.createBiquadFilter(); foamFilter.type = "bandpass"; foamFilter.frequency.value = 2000; foamFilter.Q.value = 2;
    const foamGain = this.ctx.createGain(); foamGain.gain.value = 0.5;
    src.connect(lp); lp.connect(hp);
    foam.connect(foamFilter); foamFilter.connect(foamGain);
    const master = this.ctx.createGain(); master.gain.value = 0;
    hp.connect(master); foamGain.connect(master); master.connect(this.ambientGain);
    master.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 2);
    src.start(); foam.start();
    this.layers.push({ stop: () => { src.stop(); foam.stop(); }, disconnect: () => master.disconnect() });
  },

  addStorm(gainValue = 0.2) {
    const rain = this.ctx.createBufferSource(); rain.buffer = this.createNoiseBuffer(5); rain.loop = true;
    const rainFilter = this.ctx.createBiquadFilter(); rainFilter.type = "highpass"; rainFilter.frequency.value = 500;
    const rainGain = this.ctx.createGain(); rainGain.gain.value = 0.6;
    rain.connect(rainFilter); rainFilter.connect(rainGain);
    const thunderInterval = setInterval(() => {
      if (!this.isPlaying) return;
      if (Math.random() > 0.4) return;
      const thunder = this.ctx.createBufferSource(); thunder.buffer = this.createNoiseBuffer(2);
      const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass";
      lp.frequency.setValueAtTime(200, this.ctx.currentTime);
      lp.frequency.exponentialRampToValueAtTime(50, this.ctx.currentTime + 2);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.8, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 2.5);
      thunder.connect(lp); lp.connect(g); g.connect(this.ambientGain);
      thunder.start();
      setTimeout(() => { try { thunder.disconnect(); g.disconnect(); } catch (e) {} }, 3000);
    }, 6000 + Math.random() * 4000);
    const master = this.ctx.createGain(); master.gain.value = 0;
    rainGain.connect(master); master.connect(this.ambientGain);
    master.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 3);
    rain.start();
    this.layers.push({ stop: () => { rain.stop(); clearInterval(thunderInterval); }, disconnect: () => master.disconnect() });
  },

  async playSession(config) {
    await this.resume();
    this.stop();
    this.isPlaying = true;
    this.currentSession = config;
    (config.frequencies || []).forEach((f, idx) => {
      this.addTone(f.freq, f.gain ?? 0.1, {
        type: f.type || "sine",
        lfoFreq: 0.08 + idx * 0.03,
        lfoDepth: 0.4,
      });
    });
    (config.ambient || []).forEach((amb) => {
      switch (amb.type) {
        case "rain": this.addRain(amb.gain ?? 0.15); break;
        case "ocean": this.addOcean(amb.gain ?? 0.2); break;
        case "forest": this.addForest(amb.gain ?? 0.15); break;
        case "fire": this.addFire(amb.gain ?? 0.18); break;
        case "wind": this.addWind(amb.gain ?? 0.15); break;
        case "waterfall": this.addWaterfall(amb.gain ?? 0.16); break;
        case "storm": this.addStorm(amb.gain ?? 0.2); break;
      }
    });
  },

  async playFrequency(freq, ambientType = "rain") {
    await this.resume();
    this.stop();
    this.isPlaying = true;
    this.currentSession = { frequencies: [{ freq, gain: 0.12, type: "sine" }], ambient: [] };
    this.addTone(freq, 0.12, { type: "sine", lfoFreq: 0.1, lfoDepth: 0.4 });
    this.addTone(freq * 1.5, 0.05, { type: "sine", lfoFreq: 0.08, lfoDepth: 0.3 });
    if (ambientType) {
      const fn = "add" + ambientType.charAt(0).toUpperCase() + ambientType.slice(1);
      if (typeof this[fn] === "function") this[fn](0.1);
    }
  },

  async playCustomFrequency(freq, ambientType = "rain") {
    await this.resume();
    this.stop();
    this.isPlaying = true;
    this.currentSession = { frequencies: [{ freq, gain: 0.12, type: "sine" }], ambient: [] };
    this.addTone(freq, 0.12, { type: "sine", lfoFreq: 0.1, lfoDepth: 0.35 });
    this.addTone(freq * 1.5, 0.045, { type: "sine", lfoFreq: 0.07, lfoDepth: 0.3 });
    this.addTone(freq * 2, 0.02, { type: "triangle", lfoFreq: 0.05, lfoDepth: 0.25 });
    if (ambientType) {
      const fn = "add" + ambientType.charAt(0).toUpperCase() + ambientType.slice(1);
      if (typeof this[fn] === "function") this[fn](0.1);
    }
  },

  fadeOut(seconds = 2) {
    if (!this.ctx) return;
    this.masterGain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + seconds);
    setTimeout(() => {
      this.stop();
      this.masterGain.gain.value = this.getPref("master", 0.8);
    }, seconds * 1000);
  },

  startRecording() {
    if (!this.ctx) this.init();
    if (this.recorder) return false;
    const dest = this.ctx.createMediaStreamDestination();
    this.masterGain.connect(dest);
    const mimeTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    const supported = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m));
    if (!supported) return false;
    this.recorder = new MediaRecorder(dest.stream, { mimeType: supported });
    this.recordedChunks = [];
    this.recorder.ondataavailable = (e) => { if (e.data.size > 0) this.recordedChunks.push(e.data); };
    this.recorder.start();
    this._recDest = dest;
    return true;
  },

  stopRecording() {
    return new Promise((resolve) => {
      if (!this.recorder) return resolve(null);
      this.recorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: this.recorder.mimeType });
        const ext = this.recorder.mimeType.includes("mp4") ? "m4a" : "webm";
        this.recorder = null;
        this.recordedChunks = [];
        if (this._recDest) { try { this.masterGain.disconnect(this._recDest); } catch (e) {} this._recDest = null; }
        resolve({ blob, ext });
      };
      this.recorder.stop();
    });
  },

  startVUMeter(canvas, style = "waveform", theme = "default") {
    if (!this.ctx) this.init();
    if (!this.vuAnalyser) {
      this.vuAnalyser = this.ctx.createAnalyser();
      this.vuAnalyser.fftSize = 512;
      this.vuAnalyser.smoothingTimeConstant = 0.85;
      this.masterGain.connect(this.vuAnalyser);
    }
    if (this._vuRAF) cancelAnimationFrame(this._vuRAF);
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    const bufferLength = this.vuAnalyser.fftSize;
    const timeData = new Uint8Array(bufferLength);
    const freqData = new Uint8Array(this.vuAnalyser.frequencyBinCount);
    const W = rect.width, H = rect.height;
    const themeConf = VU_THEMES[theme] || VU_THEMES.default;
    const colors = themeConf.colors;

    const draw = () => {
      if (!this.isPlaying) { ctx.clearRect(0, 0, W, H); return; }
      this._vuRAF = requestAnimationFrame(draw);
      const bg = getComputedStyle(document.body).getPropertyValue("--bg");
      const border = getComputedStyle(document.body).getPropertyValue("--border");
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = themeConf.bg !== "transparent" ? themeConf.bg : bg;
      ctx.fillRect(0, 0, W, H);

      if (style === "waveform") {
        this.vuAnalyser.getByteTimeDomainData(timeData);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) { const v = (timeData[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / bufferLength);
        const intensity = Math.min(1, rms * 4);
        const color = colors[Math.min(2, Math.floor(intensity * 3))];
        ctx.strokeStyle = border; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = themeConf.strokeWidth || 2.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        const sliceWidth = W / bufferLength;
        let x = 0;
        for (let i = 0; i < bufferLength; i++) {
          const v = (timeData[i] - 128) / 128;
          const y = H / 2 + v * (H / 2) * 0.9;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.stroke();
        if (themeConf.glow) {
          ctx.save();
          ctx.shadowColor = color;
          ctx.shadowBlur = 8 + intensity * 12;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          x = 0;
          for (let i = 0; i < bufferLength; i++) {
            const v = (timeData[i] - 128) / 128;
            const y = H / 2 + v * (H / 2) * 0.9;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            x += sliceWidth;
          }
          ctx.stroke();
          ctx.restore();
        }
        const barW = W * intensity;
        const gradient = ctx.createLinearGradient(0, 0, W, 0);
        gradient.addColorStop(0, colors[0]);
        gradient.addColorStop(0.6, colors[1]);
        gradient.addColorStop(1, colors[2]);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, H - 3, barW, 3);
      } else if (style === "bars") {
        this.vuAnalyser.getByteFrequencyData(freqData);
        const barWidth = (W / freqData.length) * 2.5;
        let x = 0;
        for (let i = 0; i < freqData.length; i++) {
          const v = freqData[i] / 255;
          const barHeight = v * H;
          const color = colors[Math.min(2, Math.floor(v * 3))];
          ctx.fillStyle = color;
          ctx.fillRect(x, H - barHeight, barWidth, barHeight);
          x += barWidth + 1;
          if (x > W) break;
        }
      }
    };
    draw();
  },

  stopVUMeter() {
    if (this._vuRAF) { cancelAnimationFrame(this._vuRAF); this._vuRAF = null; }
    if (this.vuAnalyser) { try { this.masterGain.disconnect(this.vuAnalyser); } catch (e) {} this.vuAnalyser = null; }
  },
};

// ============ Presets ============
const AUDIO_PRESETS = {
  calm: {
    name: "هادئ", icon: "🌊", desc: "توازن بين النغمات والطبيعة",
    prefs: { master: 0.7, tone: 0.6, ambient: 0.75 },
    frequencies: [{ freq: 432, gain: 0.1, type: "sine" }, { freq: 648, gain: 0.04, type: "sine" }],
    ambient: [{ type: "ocean", gain: 0.18 }],
  },
  focus: {
    name: "تركيز", icon: "🎯", desc: "نغمات نقية بلا تشتيت",
    prefs: { master: 0.65, tone: 0.85, ambient: 0.3 },
    frequencies: [{ freq: 432, gain: 0.12, type: "sine" }, { freq: 864, gain: 0.05, type: "triangle" }, { freq: 1296, gain: 0.02, type: "triangle" }],
    ambient: [{ type: "rain", gain: 0.06 }],
  },
  sleep: {
    name: "نوم", icon: "😴", desc: "ترددات منخفضة ونار هادئة",
    prefs: { master: 0.6, tone: 0.7, ambient: 0.65 },
    frequencies: [{ freq: 174, gain: 0.13, type: "sine" }, { freq: 261, gain: 0.06, type: "sine" }],
    ambient: [{ type: "fire", gain: 0.12 }],
  },
  energy: {
    name: "طاقة", icon: "⚡", desc: "ترددات عليا مع شلال",
    prefs: { master: 0.75, tone: 0.7, ambient: 0.6 },
    frequencies: [{ freq: 741, gain: 0.1, type: "sine" }, { freq: 1111, gain: 0.04, type: "triangle" }],
    ambient: [{ type: "waterfall", gain: 0.12 }],
  },
  gratitude: {
    name: "امتنان", icon: "🙏", desc: "528Hz — تردد الحب",
    prefs: { master: 0.7, tone: 0.75, ambient: 0.55 },
    frequencies: [{ freq: 528, gain: 0.12, type: "sine" }, { freq: 792, gain: 0.05, type: "sine" }],
    ambient: [{ type: "forest", gain: 0.12 }],
  },
  storm: {
    name: "عاصفة", icon: "⛈️", desc: "رعد ورياح",
    prefs: { master: 0.7, tone: 0.55, ambient: 0.85 },
    frequencies: [{ freq: 285, gain: 0.09, type: "sine" }, { freq: 427, gain: 0.04, type: "triangle" }],
    ambient: [{ type: "storm", gain: 0.2 }],
  },
};

const SOLFEGGIO_LIBRARY = [
  { freq: 174, name: "174 Hz", desc: "تسكين الألم — نوم عميق", mood: "نوم" },
  { freq: 285, name: "285 Hz", desc: "تجديد الأنسجة — شفاء", mood: "شفاء" },
  { freq: 396, name: "396 Hz", desc: "تحرر من الخوف والذنب", mood: "تحرر" },
  { freq: 417, name: "417 Hz", desc: "إزالة العوائق — تغيير", mood: "تغيير" },
  { freq: 432, name: "432 Hz", desc: "تناغم مع الطبيعة", mood: "توازن" },
  { freq: 528, name: "528 Hz", desc: "الحب والتحول", mood: "حب" },
  { freq: 639, name: "639 Hz", desc: "العلاقات والانسجام", mood: "علاقات" },
  { freq: 741, name: "741 Hz", desc: "التعبير والحدس", mood: "تعبير" },
  { freq: 852, name: "852 Hz", desc: "الحدس الروحي", mood: "روحاني" },
  { freq: 963, name: "963 Hz", desc: "الاتصال بالوعي الأعلى", mood: "وعي" },
];

const VU_THEMES = {
  default: { name: "افتراضي", colors: ["#43a047", "#fdd835", "#e53935"], glow: true, bg: "transparent", strokeWidth: 2.5 },
  neon: { name: "نيون", colors: ["#00ff88", "#ff00ff", "#00ffff"], glow: true, bg: "#0a0a0f", strokeWidth: 3 },
  classic: { name: "كلاسيك", colors: ["#2e7d32", "#fbc02d", "#c62828"], glow: false, bg: "transparent", strokeWidth: 2 },
  nature: { name: "طبيعة", colors: ["#4caf50", "#8bc34a", "#cddc39"], glow: false, bg: "transparent", strokeWidth: 2.5 },
  ocean: { name: "محيط", colors: ["#00bcd4", "#2196f3", "#3f51b5"], glow: true, bg: "transparent", strokeWidth: 2.5 },
  sunset: { name: "غروب", colors: ["#ff9800", "#ff5722", "#e91e63"], glow: true, bg: "transparent", strokeWidth: 2.5 },
};

const SESSION_CONFIGS = {
  quick_3: {
    frequencies: [{ freq: 440, gain: 0.08, type: "sine" }, { freq: 660, gain: 0.04, type: "sine" }],
    ambient: [{ type: "rain", gain: 0.1 }],
  },
  breath_5: {
    frequencies: [{ freq: 396, gain: 0.1, type: "sine" }, { freq: 594, gain: 0.05, type: "sine" }, { freq: 792, gain: 0.025, type: "triangle" }],
    ambient: [{ type: "ocean", gain: 0.18 }],
  },
  gratitude_5: {
    frequencies: [{ freq: 528, gain: 0.11, type: "sine" }, { freq: 792, gain: 0.05, type: "sine" }, { freq: 1056, gain: 0.02, type: "triangle" }],
    ambient: [{ type: "forest", gain: 0.13 }],
  },
  bodyscan_10: {
    frequencies: [{ freq: 432, gain: 0.1, type: "sine" }, { freq: 648, gain: 0.05, type: "sine" }, { freq: 864, gain: 0.025, type: "triangle" }],
    ambient: [{ type: "forest", gain: 0.12 }, { type: "rain", gain: 0.08 }],
  },
  sleep_15: {
    frequencies: [{ freq: 174, gain: 0.12, type: "sine" }, { freq: 261, gain: 0.06, type: "sine" }, { freq: 348, gain: 0.03, type: "triangle" }],
    ambient: [{ type: "fire", gain: 0.15 }],
  },
};

const AudioEnginePresets = {
  async playPreset(presetKey) {
    const preset = AUDIO_PRESETS[presetKey];
    if (!preset) return;
    AudioEngine.setMasterVolume(preset.prefs.master);
    AudioEngine.setToneVolume(preset.prefs.tone);
    AudioEngine.setAmbientVolume(preset.prefs.ambient);
    await AudioEngine.playSession({ frequencies: preset.frequencies, ambient: preset.ambient });
  },
};
AudioEngine.playPreset = AudioEnginePresets.playPreset;

const PlaylistManager = {
  queue: [], currentIndex: -1, isPlaying: false, currentSessionId: null, _checkInterval: null,
  setQueue(sessions) { this.queue = [...sessions]; this.currentIndex = 0; },
  add(session) { this.queue.push(session); },
  clear() { this.queue = []; this.currentIndex = -1; this.stop(); },
  async play() { if (!this.queue.length) return; this.isPlaying = true; await this.playCurrent(); },
  async playCurrent() {
    if (this.currentIndex < 0 || this.currentIndex >= this.queue.length) { this.stop(); return; }
    const session = this.queue[this.currentIndex];
    this.currentSessionId = session.id;
    window.dispatchEvent(new CustomEvent("playlist:playing", { detail: { session, index: this.currentIndex } }));
    if (session.config) await AudioEngine.playSession(session.config);
    else if (session.freq) await AudioEngine.playFrequency(session.freq, session.ambientType || "rain");
    clearInterval(this._checkInterval);
    const durationMs = (session.minutes || 5) * 60 * 1000;
    const startTime = Date.now();
    this._checkInterval = setInterval(() => {
      if (!this.isPlaying) { clearInterval(this._checkInterval); return; }
      const elapsed = Date.now() - startTime;
      window.dispatchEvent(new CustomEvent("playlist:progress", { detail: { elapsed, duration: durationMs, session, index: this.currentIndex } }));
      if (elapsed >= durationMs) this.next();
    }, 1000);
  },
  next() { if (this.currentIndex >= this.queue.length - 1) { this.stop(); return; } this.currentIndex++; this.playCurrent(); },
  prev() { if (this.currentIndex <= 0) return; this.currentIndex--; this.playCurrent(); },
  stop() { this.isPlaying = false; this.currentIndex = -1; clearInterval(this._checkInterval); AudioEngine.fadeOut(2); window.dispatchEvent(new CustomEvent("playlist:stopped")); },
  skipTo(index) { if (index < 0 || index >= this.queue.length) return; this.currentIndex = index; this.playCurrent(); },
};

const SyncManager = {
  isEnabled() { return !!(window.SUPABASE_CONFIG?.enabled && window.SupabaseClient); },
  async getUserKey() {
    if (window.SupabaseClient?.getUserKey) return await window.SupabaseClient.getUserKey();
    let key = localStorage.getItem("sakina_user_key");
    if (!key) { key = crypto.randomUUID(); localStorage.setItem("sakina_user_key", key); }
    return key;
  },
  collectLocal() {
    return {
      favorites: JSON.parse(localStorage.getItem("sakina_favorite_freqs") || "[]"),
      custom_presets: JSON.parse(localStorage.getItem("sakina_custom_presets") || "[]"),
      audio_prefs: JSON.parse(localStorage.getItem("sakina_audio_prefs") || "{}"),
    };
  },
  saveLocal(data) {
    if (data.favorites) localStorage.setItem("sakina_favorite_freqs", JSON.stringify(data.favorites));
    if (data.custom_presets) localStorage.setItem("sakina_custom_presets", JSON.stringify(data.custom_presets));
    if (data.audio_prefs) localStorage.setItem("sakina_audio_prefs", JSON.stringify(data.audio_prefs));
  },
  async push() {
    if (!this.isEnabled()) return { ok: false, reason: "disabled" };
    const userKey = await this.getUserKey();
    const local = this.collectLocal();
    const res = await fetch(`${window.SUPABASE_CONFIG.url}/rest/v1/user_preferences`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: window.SUPABASE_CONFIG.anonKey,
        Authorization: `Bearer ${window.SUPABASE_CONFIG.anonKey}`,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        id: userKey, user_key: userKey,
        favorites: local.favorites, custom_presets: local.custom_presets, audio_prefs: local.audio_prefs,
        updated_at: new Date().toISOString(),
      }),
    });
    return { ok: res.ok, status: res.status };
  },
  async pull() {
    if (!this.isEnabled()) return null;
    const userKey = await this.getUserKey();
    const res = await fetch(`${window.SUPABASE_CONFIG.url}/rest/v1/user_preferences?id=eq.${userKey}&select=*`, {
      headers: { apikey: window.SUPABASE_CONFIG.anonKey, Authorization: `Bearer ${window.SUPABASE_CONFIG.anonKey}` },
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return rows[0] || null;
  },
  async sync() {
    const remote = await this.pull();
    const local = this.collectLocal();
    if (!remote) { await this.push(); return { merged: "pushed", remote: null }; }
    const merged = {
      favorites: [...new Set([...(local.favorites || []), ...(remote.favorites || [])])],
      custom_presets: mergePresets(local.custom_presets || [], remote.custom_presets || []),
      audio_prefs: remote.audio_prefs || local.audio_prefs || {},
    };
    this.saveLocal(merged);
    await this.push();
    return { merged: "both", remote };
  },
};

function mergePresets(local, remote) {
  const map = new Map();
  [...remote, ...local].forEach((p) => map.set(p.name, p));
  return Array.from(map.values());
}