/** Every sound is made in the browser, so there are no audio files to download. */
export class Sound {
  on = true
  private ctx?: AudioContext
  private out!: GainNode
  private noise!: AudioBuffer
  private air!: GainNode
  private bird = 3
  /** Browsers only allow sound after a click or key press. */
  start() {
    if (this.ctx) { if (this.on) void this.ctx.resume(); return }
    try { this.ctx = new AudioContext() } catch { return }
    const c = this.ctx
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.5 : 0; this.out.connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // A light breeze under everything
    const s = c.createBufferSource(), f = c.createBiquadFilter(); this.air = c.createGain()
    s.buffer = this.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 320; this.air.gain.value = 0.05
    s.connect(f).connect(this.air).connect(this.out); s.start()
  }
  toggle() { this.on = !this.on; if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.05); return this.on }
  private burst(freq: number, long: number, loud: number, q = 1) {
    if (!this.ctx || !this.on) return
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0008, t + long)
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 1.5, long)
  }
  private tone(from: number, to: number, long: number, loud: number, wait = 0, type: OscillatorType = 'sine') {
    if (!this.ctx || !this.on) return
    const c = this.ctx, t = c.currentTime + wait, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + long)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + long * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + long)
    o.connect(g).connect(this.out); o.start(t); o.stop(t + long)
  }
  bounce(hard: number) { this.tone(150, 70, 0.14, Math.min(0.6, hard * 0.09)); this.burst(500, 0.05, Math.min(0.25, hard * 0.04)) }
  crack() { this.burst(1500, 0.07, 0.8, 2); this.tone(420, 180, 0.07, 0.4) }
  good() { this.tone(660, 660, 0.12, 0.12); this.tone(880, 880, 0.2, 0.12, 0.1) }
  clank() { this.tone(1250, 1180, 0.22, 0.08, 0, 'triangle'); this.burst(2600, 0.06, 0.12, 4) }
  ding() { this.tone(880, 880, 0.35, 0.12); this.tone(660, 660, 0.5, 0.1, 0.28) }
  /** The pause menu: moving to another line, and changing page. */
  tick() { this.tone(520, 700, 0.05, 0.07, 0, 'triangle') }
  swoosh() { this.burst(700, 0.22, 0.14, 0.6); this.tone(300, 150, 0.16, 0.09) }
  bell() { for (const w of [0, 0.13]) { this.tone(2350, 2340, 0.7, 0.07, w); this.tone(3920, 3900, 0.4, 0.035, w) } }
  ratchet() { this.burst(4200, 0.018, 0.035, 5) }
  spray() { this.burst(5200, 0.09, 0.09, 0.7) }
  jet() { this.burst(3400 + Math.random() * 900, 0.13, 0.13, 0.6) }
  splat(near: boolean) { this.burst(1300 + Math.random() * 500, 0.12, near ? 0.4 : 0.14, 0.7) }
  splash() { this.burst(700, 0.5, 0.6, 0.5); this.burst(2600, 0.35, 0.25, 0.5) }
  drip(loud: number) { this.tone(900 + Math.random() * 500, 1900, 0.07, 0.12 * loud) }
  pipes() { this.tone(70, 48, 1.3, 0.4); this.burst(240, 1.4, 0.5, 2); this.burst(5200, 1.1, 0.05, 1) }
  /** A cracker climbing into the sky. */
  rocket(loud: number) { this.tone(700, 2100, 1.1, 0.03 * loud); this.burst(3200, 0.9, 0.05 * loud, 0.6) }
  /** The thump of a cracker opening, and for some a crackle after it. */
  cracker(loud: number, crackle: boolean) {
    this.tone(95, 34, 0.7, 0.55 * loud); this.burst(210, 0.75, 0.6 * loud, 0.5); this.burst(900, 0.22, 0.16 * loud, 0.5)
    if (crackle) for (let k = 0; k < 14; k++) this.tone(1900 + Math.random() * 1700, 700, 0.03, 0.05 * loud, 0.9 + Math.random() * 1.3, 'square')
  }
  step(speed: number, soft: boolean) { this.burst(soft ? 380 : 900 + Math.random() * 300, soft ? 0.1 : 0.06, Math.min(0.3, 0.07 + speed * 0.028), 0.8) }
  frame(dt: number, indoors: boolean, night: number) {
    if (!this.ctx || !this.on) return
    this.air.gain.value += ((indoors ? 0.012 : 0.05) - this.air.gain.value) * Math.min(1, dt * 2)
    this.bird -= dt
    if (this.bird < 0 && !indoors) {
      if (night > 0.6) { this.bird = 0.5 + Math.random() * 0.9; for (let k = 0; k < 3; k++) this.tone(4300, 4250, 0.035, 0.014, k * 0.055) }
      else { this.bird = 2 + Math.random() * 6; const f = 2300 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 4); for (let k = 0; k < n; k++) this.tone(f * (1 + Math.random() * 0.12), f * (0.8 + Math.random() * 0.45), 0.09, 0.025, k * 0.13) }
    }
  }
  stop() { void this.ctx?.close(); this.ctx = undefined }
}
