/** Mics and voices. The live room (live/voice.js) decides who may hear whom; this file plays and sends the sound. */
export type VoiceTo = 'near' | 'team'
type Named = { id: string; name?: string }
type State = {
  /** Who this player receives: id, stream, and 2 when they are equally loud everywhere */
  hear: [id: string, mid: string, how: 1 | 2][]
  heard: number
  team: Named[]
  hall: { host: Named | null; open: boolean; quiet: string[]; stage: boolean } | null
  hushed: boolean
  admin?: boolean
  silent?: string[]
}
export type VoiceUi = State & {
  /** False until the live room says it has voice. */
  ready: boolean
  mic: 'off' | 'starting' | 'on'
  to: VoiceTo
  talking: string[]
  loud: boolean
  muted: string[]
  invite: Named | null
}
export type VoiceMessage =
  | ({ op: 'state' } & State)
  | { op: 'mic'; turn: number; sdp: string }
  | { op: 'off'; turn?: number; why: string }
  | { op: 'offer'; turn: number; sdp: string }
  | { op: 'reset' }
  | { op: 'relay'; servers: RTCIceServer[] | RTCIceServer }
  | { op: 'invite'; from: string; name: string }
  | { op: 'note'; text: string }
type Ear = { audio: HTMLAudioElement; track: MediaStreamTrack; energy: number; time: number; until: number }

const KEY = 'cmrtc-muted'
const FULL = 3 // metres within which a voice has its full loudness
const FAR = 25
const nothing: State = { hear: [], heard: 0, team: [], hall: null, hushed: false }
/** Asks for speech quality and for silence to cost nothing. */
export const speech = (sdp: string) => sdp.replace(/^(a=fmtp:\d+ .*useinbandfec=1.*)$/gm, (line) => `${line.replace(/;(usedtx|maxaveragebitrate)=\d+/g, '')};usedtx=1;maxaveragebitrate=32000`)
export const loudness = (metres: number, how: number) => (how === 2 ? 1 : Math.max(0.05, Math.min(1, 1 - (metres - FULL) / (FAR - FULL))))

export class Voice {
  ui: VoiceUi = { ...nothing, ready: false, mic: 'off', to: 'near', talking: [], loud: false, muted: [], invite: null }
  private listeners = new Set<() => void>()
  private out?: { pc: RTCPeerConnection; mic: MediaStream; energy: number; time: number }
  private in?: RTCPeerConnection
  private ears = new Map<string, Ear>()
  private servers: RTCIceServer[] = []
  private turn = 0
  private loudUntil = 0
  private blocked: string[] = []
  private distance = new Map<string, number>()
  private sound = true
  private told = false
  private failed = 0
  private clock: ReturnType<typeof setInterval>

  constructor(private post: (m: Record<string, unknown>) => void, private say: (text: string, ms?: number) => void) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]')
      if (Array.isArray(saved)) this.ui.muted = saved.filter((id) => typeof id === 'string').slice(-200)
    } catch { /* storage is off, so mutes last until the page closes */ }
    this.clock = setInterval(() => void this.measure(), 200)
    window.addEventListener('pointerup', this.wake)
    window.addEventListener('keydown', this.wake)
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  private set(u: Partial<VoiceUi>) { this.ui = { ...this.ui, ...u }; this.listeners.forEach((f) => f()) }

  /** null means the connection to the live room was lost. */
  receive(m: VoiceMessage | null) {
    if (!m) {
      if (this.ui.mic !== 'off') this.off('Connection lost, so your mic is off')
      this.unhear()
      this.set({ ...nothing, ready: false, invite: null })
      return
    }
    if (m.op === 'state') {
      const { op: _, ...state } = m
      if (!this.ui.ready) this.sendMutes()
      this.set({ admin: undefined, silent: undefined, ...state, ready: true, ...(state.team.length || this.ui.to === 'near' || this.ui.mic !== 'off' ? {} : { to: 'near' as const }) })
      this.mix()
    } else if (m.op === 'mic') void this.connected(m)
    else if (m.op === 'off') {
      if (m.turn === undefined || m.turn === this.turn) this.off(m.why)
    } else if (m.op === 'offer') void this.offered(m)
    else if (m.op === 'reset') this.unhear()
    else if (m.op === 'relay') {
      this.servers = [m.servers].flat()
      if (this.in) { this.unhear(); this.post({ op: 'fail' }) }
      if (this.out) void this.start()
    } else if (m.op === 'invite') {
      if (this.quiet(m.from)) return
      const invite = { id: m.from, name: String(m.name).slice(0, 60) }
      this.set({ invite })
      setTimeout(() => { if (this.ui.invite === invite) this.set({ invite: null }) }, 60000)
    } else if (m.op === 'note') this.say(m.text)
  }

  // ---------------------------------------------------------------- Speaking
  toggle() {
    if (!this.ui.ready) return
    if (this.ui.mic === 'off') void this.start()
    else this.off()
  }
  /** Switching who can hear makes a new stream, so the people from before stop hearing at once. */
  aim(to: VoiceTo) {
    if (to === this.ui.to) return
    this.set({ to })
    if (this.ui.mic !== 'off') void this.start()
  }
  private async start() {
    if (this.ui.hushed) return this.say('An admin muted you')
    const turn = ++this.turn
    const old = this.out
    let mic = old?.mic
    old?.pc.close()
    this.out = undefined
    this.set({ mic: 'starting', loud: false })
    if (!mic) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('none')
        mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      } catch (e) {
        const why = (e as Error).name
        if (turn === this.turn) this.off(why === 'NotAllowedError' ? 'The browser blocked the mic. Allow it in the site settings, then try again' : why === 'NotFoundError' ? 'No microphone found' : why === 'NotReadableError' ? 'Another app is using the mic' : 'This browser can’t use the mic. Open the game in Chrome or Safari')
        return
      }
    }
    const track = mic.getAudioTracks()[0]
    if (turn !== this.turn) return track.stop() // switched off while the browser was asking
    track.onended = () => { if (this.out?.mic === mic) this.off('The mic was disconnected') }
    const pc = new RTCPeerConnection({ iceServers: this.servers, bundlePolicy: 'max-bundle' })
    this.out = { pc, mic, energy: 0, time: 0 }
    const sender = pc.addTransceiver(track, { direction: 'sendonly' })
    pc.onconnectionstatechange = () => {
      if (this.out?.pc !== pc) return
      if (pc.connectionState === 'connected') {
        this.post({ op: 'live', turn })
        this.set({ mic: 'on' })
        if (!this.told) this.say(this.ui.to === 'team' ? 'Your team can hear you' : 'People near you can hear you. Nothing is recorded', 5000)
        this.told = true
      } else if (pc.connectionState === 'failed') this.trouble()
    }
    try {
      await pc.setLocalDescription(await pc.createOffer())
      await gathered(pc)
      if (this.out?.pc === pc) this.post({ op: 'mic', turn, to: this.ui.to, mid: sender.mid, sdp: pc.localDescription!.sdp })
    } catch { if (this.out?.pc === pc) this.off('The mic could not start') }
    setTimeout(() => { if (this.turn === turn && this.ui.mic === 'starting') this.trouble() }, 15000)
  }
  private async connected(m: { turn: number; sdp: string }) {
    const pc = this.out?.pc
    if (!pc || m.turn !== this.turn) return
    try { await pc.setRemoteDescription({ type: 'answer', sdp: speech(m.sdp) }) } catch { if (this.out?.pc === pc) this.off('The mic could not start') }
  }
  /** Turns the mic off for real: the browser's recording light goes out too. */
  off(why?: string) {
    const was = this.ui.mic !== 'off'
    this.turn++
    this.out?.pc.close()
    this.out?.mic.getTracks().forEach((t) => t.stop())
    this.out = undefined
    if (was) this.post({ op: 'off' })
    this.set({ mic: 'off', loud: false })
    if (why) this.say(why, 5000)
  }
  private trouble() {
    if (!this.servers.length) this.post({ op: 'relay' })
    this.off('Voice could not connect on this network. Try again, or switch to mobile data')
  }

  // ---------------------------------------------------------------- Listening
  private async offered(m: { turn: number; sdp: string }) {
    const pc = (this.in ??= this.open())
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp })
      await pc.setLocalDescription(await pc.createAnswer())
      await gathered(pc)
      if (this.in !== pc) return
      this.post({ op: 'answer', turn: m.turn, sdp: pc.localDescription!.sdp })
    } catch {
      if (this.in === pc) { this.unhear(); this.post({ op: 'fail' }) }
    }
  }
  private open() {
    const pc = new RTCPeerConnection({ iceServers: this.servers, bundlePolicy: 'max-bundle' })
    pc.ontrack = (e) => {
      const audio = new Audio(), mid = e.transceiver.mid!
      audio.srcObject = new MediaStream([e.track])
      audio.muted = true
      this.ears.set(mid, { audio, track: e.track, energy: 0, time: 0, until: 0 })
      this.mix()
    }
    pc.onconnectionstatechange = () => {
      if (this.in !== pc) return
      if (pc.connectionState === 'connected') this.failed = 0
      if (pc.connectionState !== 'failed') return
      // After two failures in a row, try the route for strict networks as well
      if (++this.failed === 2 && !this.servers.length) this.post({ op: 'relay' })
      this.unhear()
      this.post({ op: 'fail' })
    }
    return pc
  }
  private unhear() {
    this.in?.close()
    this.in = undefined
    for (const e of this.ears.values()) { e.audio.pause(); e.audio.srcObject = null }
    this.ears.clear()
    this.set({ talking: [] })
  }
  /** Sets how loud each voice is. A stream nobody should hear any more stays silent. */
  private mix() {
    const now = new Map(this.ui.hear.map(([id, mid, how]) => [mid, { id, how }]))
    for (const [mid, e] of this.ears) {
      const who = now.get(mid), on = !!who && this.sound && !this.quiet(who.id)
      e.audio.muted = !on
      if (on) e.audio.volume = loudness(this.distance.get(who.id) ?? 0, who.how)
      if (on && e.audio.paused) e.audio.play().catch(() => { /* phones wait for the next tap, see wake */ })
    }
  }
  private wake = () => { for (const e of this.ears.values()) if (!e.audio.muted && e.audio.paused) e.audio.play().catch(() => {}) }
  /** The game calls this with how far away everyone is. */
  place(distance: Map<string, number>) { this.distance = distance; if (this.ears.size) this.mix() }
  silence(on: boolean) { this.sound = !on; this.mix() }

  /** Finds out who is speaking, from the sound that arrives. */
  private async measure() {
    const now = performance.now(), pc = this.in, out = this.out
    if (pc && this.ui.hear.length) {
      const stats = await pc.getStats().catch(() => null)
      if (stats && this.in === pc) {
        stats.forEach((r) => {
          if (r.type !== 'inbound-rtp' || r.kind !== 'audio') return
          for (const [mid, e] of this.ears) if (r.mid === mid || r.trackIdentifier === e.track.id) if (level(e, r)) e.until = now + 500
        })
        const talking = this.ui.hear.filter(([id, mid]) => (this.ears.get(mid)?.until ?? 0) > now && !this.quiet(id)).map(([id]) => id)
        if (talking.join() !== this.ui.talking.join()) this.set({ talking })
      }
    } else if (this.ui.talking.length) this.set({ talking: [] })
    if (out && this.ui.mic === 'on') {
      const stats = await out.pc.getStats().catch(() => null)
      if (!stats || this.out !== out) return
      stats.forEach((r) => { if (r.type === 'media-source' && r.kind === 'audio' && level(out, r)) this.loudUntil = now + 500 })
      const loud = this.loudUntil > now
      if (loud !== this.ui.loud) this.set({ loud })
    }
  }

  // ---------------------------------------------------------------- People
  quiet(id: string) { return this.ui.muted.includes(id) || this.blocked.includes(id) }
  mute(id: string, on: boolean) {
    const muted = [...this.ui.muted.filter((q) => q !== id), ...(on ? [id] : [])].slice(-200)
    try { localStorage.setItem(KEY, JSON.stringify(muted)) } catch { /* lasts until the page closes */ }
    this.set({ muted, talking: this.ui.talking.filter((q) => !muted.includes(q)) })
    this.mix()
    this.sendMutes()
  }
  /** People this player blocked are never heard either. */
  block(ids: Iterable<string>) {
    const list = [...ids]
    if (list.join() === this.blocked.join()) return
    this.blocked = list
    this.mix()
    this.sendMutes()
  }
  private sendMutes() { this.post({ op: 'mute', ids: [...this.ui.muted, ...this.blocked] }) }
  invite(id: string, name: string) { this.post({ op: 'invite', to: id }); this.say(`Asked ${name} to join your team`) }
  /** Joining a team doesn't switch who hears the mic. The player picks that. */
  answer(yes: boolean) { if (!this.ui.invite) return; if (yes) this.post({ op: 'join' }); this.set({ invite: null }) }
  leaveTeam() { this.post({ op: 'leave' }) }
  host(on: boolean) { this.post({ op: on ? 'host' : 'end' }) }
  openFloor(on: boolean) { this.post({ op: 'open', on }) }
  /** The host's mute, for the auditorium. */
  hostMute(id: string, on: boolean) { this.post({ op: 'quiet', to: id, on }) }
  /** An admin's mute, everywhere and for a day. */
  hush(id: string, on: boolean) { this.post({ op: 'hush', to: id, on }) }

  stop() {
    clearInterval(this.clock)
    window.removeEventListener('pointerup', this.wake)
    window.removeEventListener('keydown', this.wake)
    this.off()
    this.unhear()
    this.listeners.clear()
  }
}

/** True when the sound since the last look was loud enough to be speech. */
function level(e: { energy: number; time: number }, r: { totalAudioEnergy?: number; totalSamplesDuration?: number }) {
  const energy = r.totalAudioEnergy ?? 0, time = r.totalSamplesDuration ?? 0
  const rms = time > e.time ? Math.sqrt(Math.max(0, energy - e.energy) / (time - e.time)) : 0
  e.energy = energy
  e.time = time
  return rms > 0.012
}
/** Waits for the browser's own addresses, but not long: Realtime can be reached without them. */
function gathered(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise<void>((done) => {
    const end = setTimeout(done, 500)
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(end); done() } })
  })
}
