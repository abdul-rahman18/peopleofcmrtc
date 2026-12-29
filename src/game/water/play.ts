import * as THREE from 'three'
import type { Character } from '../client'
import { canvasTexture, type Materials } from '../materials'
import type { Person } from '../people'
import { tap } from '../plan'
import type { Sound } from '../sound'
import { Clock, Track } from '../track'
import { buildArena, COLORS, Spray, waterGun } from './arena'
import { joinWater, practiseWater, type Handlers, type Invite, type Link, type Lobby, type Soaker } from './net'
import { atTank, EYE, facing, FALL, JUMP, LIFE, push, RUN, SHOT_MS, spawnAt, squirt, TANK_MAX, type End, type Hit, type Row, type Spawn, type Team, type Tick } from './rules'

/** What the campus game lends to a match. */
export type Host = {
  renderer: THREE.WebGLRenderer; view: HTMLElement; mats: Materials; sound: Sound; lite: boolean
  keys: Set<string>; stick: { x: number; y: number }
  me(): { id: string; name: string; character: Character }
  make(id: string): Promise<Person>
  modelOf(c: unknown): string
  /** Whether this player has found the room, and keeping that for good. */
  found(): boolean
  find(): void
  blocked(id: string): boolean
  say(text: string): void
  /** Opens or closes the menu for teams and results. */
  menu(open: boolean): void
  /** Stops whatever the player is doing on campus. */
  pause(): void
}
export type WaterUi = {
  lobby: Lobby; invite: Invite | null; result: End | null; practice: boolean
  match: { ready: number; left: number; score: [number, number]; team: Team; mates: string[]; tank: number; wet: number; out: number; safe: boolean; filling: boolean; feed: { id: number; text: string }[] } | null
  /** Goes up with every splash that lands, for the marks on the screen. */
  landed: number; splashed: number
}
type Rival = { who: Soaker; person?: Person; gun?: ReturnType<typeof waterGun>; track: Track; pos: THREE.Vector3; yaw: number; pitch: number; row?: Row; tag?: THREE.Sprite; bar?: THREE.Sprite; safe: boolean }

const DELAY = 120 // others are drawn this far behind, so there is nearly always a newer place to move towards
const REPORT = 66
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

export class Water {
  ui: WaterUi = { lobby: { on: false, people: [], rooms: [] }, invite: null, result: null, practice: false, match: null, landed: 0, splashed: 0 }
  look = { yaw: 0, pitch: 0 }
  trigger = false
  private listeners = new Set<() => void>()
  private link: Link
  private play?: Link
  private arena?: ReturnType<typeof buildArena>
  private camera = new THREE.PerspectiveCamera(74, 1, 0.04, 60)
  private spray = new Spray()
  private rivals = new Map<string, Rival>()
  private me?: Rival
  private pos = new THREE.Vector3()
  private vel = new THREE.Vector3()
  private vy = 0
  private air = false
  private clock = new Clock()
  private gap = 0
  private last?: Tick
  private heard = 0
  private sent = { at: 0, text: '' }
  private shot = 0
  private due = 0
  private kick = 0
  private bob = 0
  private stride = 0
  private astray = 0
  private outAt = 0
  private round = 0
  private feeds = 0
  private leakAt = 0
  private uiDue = 0
  private inviteTimer?: ReturnType<typeof setTimeout>
  private calls: Handlers

  constructor(private host: Host) {
    this.calls = {
      onLobby: (lobby) => this.set({ lobby }),
      onInvite: (invite) => {
        if (this.ui.match || this.mine || host.blocked(invite.from)) return
        clearTimeout(this.inviteTimer); this.inviteTimer = setTimeout(() => this.set({ invite: null }), 20000)
        this.set({ invite }); host.sound.good()
      },
      onSay: (t) => host.say(t),
      onMatch: (p) => this.begin(p),
      onTick: (t) => this.tick(t),
      onSpawn: (s) => this.spawn(s),
      onEnd: (e) => this.end(e),
      onOut: () => { if (this.ui.match && !this.ui.practice) { this.stop(); host.menu(false) } },
    }
    this.link = joinWater(this.calls)
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  private set(u: Partial<WaterUi>) { this.ui = { ...this.ui, ...u }; this.listeners.forEach((f) => f()) }
  myself() { return this.host.me().id }
  get on() { return !!this.ui.match }
  /** The room this player is in. */
  get mine() { const id = this.host.me().id; return this.ui.lobby.rooms.find((r) => r.teams.some((t) => t.includes(id))) }

  // ---------------------------------------------------------------- The way in
  /** Once found, the room stays open to this player for good. */
  get found() { return this.host.found() }
  /** Turning the leaking tap opens the store room for good. */
  discover() {
    const first = !this.found
    this.host.find()
    this.host.sound.pipes()
    if (!first) return this.enter()
    this.host.say('The pipes rumble, and the door gives way')
    setTimeout(() => this.enter(), 1500)
  }
  enter() { void this.prepare(); this.set({ result: null }); this.host.menu(true) }
  /** A drip that can only be heard close by. */
  leak(p: THREE.Vector3, now: number) {
    if (now < this.leakAt) return
    const d = Math.hypot(p.x - tap.x, p.z - tap.z)
    this.leakAt = now + 900 + Math.random() * 1300
    if (d < 9 && p.y < 1) this.host.sound.drip(Math.min(1, 1.6 / (d + 0.6)))
  }

  // ---------------------------------------------------------------- Teams
  make() { this.link.make() }
  invite(id: string) { if (this.mine) this.link.invite(id) }
  team(t: Team) { this.link.team(t) }
  start() { this.link.start() }
  join(id: string) { this.link.join(id) }
  answer(yes: boolean) {
    const i = this.ui.invite
    if (!i) return
    this.set({ invite: null, result: null })
    if (yes) { this.host.pause(); this.link.join(i.room); void this.prepare(); this.host.menu(true) }
  }
  /** The menu was closed, so this player is no longer waiting for a match. */
  closed() { if (this.on) return; if (this.mine) this.link.quit(); this.set({ result: null }) }
  practise() {
    if (this.on) return
    if (this.mine) this.link.quit()
    this.set({ practice: true }); this.play = practiseWater(this.host.me(), this.calls)
  }

  // ---------------------------------------------------------------- A match
  private async prepare() {
    if (this.arena) return this.arena
    const a = (this.arena = buildArena(this.host.renderer, this.host.mats))
    a.scene.add(this.spray.root)
    try { await this.host.renderer.compileAsync(a.scene, this.camera) } catch { /* prepared when first drawn */ }
    return a
  }
  private begin(players: Soaker[]) {
    const id = this.host.me().id, me = players.find((p) => p.id === id)
    if (!me) return
    this.host.pause()
    void this.prepare(); this.spray.clear(); this.clear()
    const round = ++this.round, slots = [0, 0]
    this.last = undefined; this.clock = new Clock(); this.gap = this.shot = this.due = this.astray = this.outAt = this.vy = 0; this.trigger = this.air = false; this.vel.set(0, 0, 0)
    for (const who of players) {
      const s = spawnAt(who.team, slots[who.team]++), r: Rival = { who, track: new Track(), pos: new THREE.Vector3(s.x, 0, s.z), yaw: s.yaw, pitch: 0, safe: false }
      if (who === me) { this.me = r; this.pos.set(s.x, 0, s.z); this.look = { yaw: s.yaw, pitch: 0 } }
      else this.rivals.set(who.id, r)
      void this.dress(r, round).catch(() => {})
    }
    this.set({ invite: null, result: null, match: { ready: 4000, left: 180000, score: [0, 0], team: me.team, mates: players.filter((p) => p.team === me.team && p !== me).map((p) => p.name), tank: TANK_MAX, wet: 0, out: 0, safe: false, filling: false, feed: [] } })
    this.host.menu(false)
  }
  private async dress(r: Rival, round: number) {
    const p = await this.host.make(this.host.modelOf(r.who.character))
    if (round !== this.round || !this.on || !this.arena) return p.dispose()
    r.person = p; r.gun = waterGun(r.who.team)
    p.root.position.copy(r.pos); p.root.rotation.y = r.yaw
    this.arena.scene.add(p.root, r.gun.root)
    if (r === this.me) return
    r.tag = label(String(r.who.name).slice(0, 24), COLORS[r.who.team]); r.tag.position.y = 2.06
    r.bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x59c8ff, depthWrite: false })); r.bar.center.set(0, 0.5); r.bar.position.y = 1.93; r.bar.visible = false
    p.root.add(r.tag, r.bar)
  }
  private clear() {
    for (const r of [...this.rivals.values(), ...(this.me ? [this.me] : [])]) { r.person?.dispose(); r.gun?.root.removeFromParent(); r.tag?.material.map?.dispose() }
    this.rivals.clear(); this.me = undefined
  }
  private tick(t: Tick) {
    const match = this.ui.match
    if (!match) return
    const now = performance.now(), local = this.clock.local(t.t, now), id = this.host.me().id
    this.gap = t.t - local; this.last = t; this.heard = now
    const here = new Set(t.p.map((r) => r[0]))
    for (const row of t.p) {
      const r = row[0] === id ? this.me : this.rivals.get(row[0])
      if (!r) continue
      const was = r.row
      r.row = row; r.safe = !!row[10]
      if (r === this.me) continue
      if (was?.[9] && !row[9]) { r.track = new Track(); r.pos.set(row[1], row[2], row[3]) }
      r.track.push({ t: local, x: row[1], y: row[2], z: row[3], yaw: row[4], moving: !!was && Math.hypot(row[1] - was[1], row[3] - was[3]) > 0.01 })
    }
    for (const [who, r] of this.rivals) if (!here.has(who)) { r.person?.dispose(); r.gun?.root.removeFromParent(); this.rivals.delete(who) }
    for (const g of t.g) {
      const r = g[0] === id ? undefined : this.rivals.get(g[0])
      if (r) { this.jet({ x: g[2], y: g[3], z: g[4] }, { x: g[5], y: g[6], z: g[7] }, g[0]); if (r.pos.distanceTo(this.pos) < 14) this.host.sound.jet() }
    }
    for (const h of t.h) this.hit(h, id)
    if (t.score[0] !== match.score[0] || t.score[1] !== match.score[1]) this.patch({ score: t.score })
  }
  private hit([from, to, x, y, z, soaked]: Hit, id: string) {
    const me = this.me, name = (q: string) => (q === id ? 'You' : String((this.rivals.get(q)?.who.name ?? 'Someone')).split(' ')[0])
    if (!me) return
    if (to !== id) this.spray.burst({ x, y, z }, { x: 0, y: 0.4, z: 0 }, soaked ? 40 : 5, soaked ? 4 : 2.2)
    if (from === id) { this.set({ landed: this.ui.landed + 1 }); this.host.sound.splat(true) }
    else if (to === id) { this.set({ splashed: this.ui.splashed + 1 }); this.host.sound.splat(true) }
    else this.host.sound.splat(false)
    if (!soaked) return
    this.host.sound.splash()
    if (to === id) { this.outAt = performance.now(); this.trigger = false }
    if (from === id) this.host.sound.good()
    this.patch({ feed: [...this.ui.match!.feed, { id: ++this.feeds, text: `${name(from)} soaked ${name(to).replace('You', 'you')}` }].slice(-4) })
  }
  private patch(u: Partial<NonNullable<WaterUi['match']>>) { if (this.ui.match) this.set({ match: { ...this.ui.match, ...u } }) }
  private spawn(s: Spawn) { this.pos.set(s.x, 0, s.z); this.vel.set(0, 0, 0); this.look = { yaw: s.yaw, pitch: 0 }; this.air = false; this.vy = 0; this.outAt = 0; this.astray = 0 }
  private end(e: End) {
    if (!this.on) return
    this.stop(); this.set({ result: e }); this.host.menu(true)
  }
  /** Back to campus. */
  private stop() {
    this.round++; this.play?.leave(); this.play = undefined; this.trigger = false
    this.clear(); this.spray.clear(); document.exitPointerLock?.()
    this.set({ match: null, practice: false })
  }
  leave() { if (!this.on) return; if (!this.ui.practice) this.link.quit(); this.stop(); this.host.menu(false) }

  // ---------------------------------------------------------------- Controls
  aim(dx: number, dy: number) { this.look.yaw -= dx * 0.0022; this.look.pitch = THREE.MathUtils.clamp(this.look.pitch - dy * 0.002, -1.25, 1.25) }
  jump() { if (!this.air && !this.held) { this.air = true; this.vy = JUMP } }
  /** Before the start and after a soaking nobody moves. */
  private get held() { return !this.last || this.last.ready > 0 || !!this.outAt || !!this.me?.row?.[9] }

  // ---------------------------------------------------------------- Frame
  step(dt: number, now: number, draw: boolean, shade: boolean) {
    this.move(dt)
    const me = this.me, tank = me?.row?.[8] ?? TANK_MAX, able = !this.held, firing = able && this.trigger && tank >= 2
    if (firing && this.host.lite) this.assist(dt)
    if (firing && now >= this.due) {
      this.due = Math.max(this.due + SHOT_MS, now - SHOT_MS)
      const s = squirt(this.pos, this.look.yaw, this.look.pitch, this.shot++)
      this.jet(s.at, s.v); this.host.sound.jet(); this.kick = 1
    }
    this.kick = Math.max(0, this.kick - dt * 7)
    this.report(now, firing)
    this.others(dt, now)
    this.hold(dt)
    this.pour(dt)
    this.spray.update(dt, this.camera.position, (p, from) => this.touch(p, from))
    if (now > this.uiDue) { this.uiDue = now + 90; this.hud(now) }
    if (!draw || !this.arena) return
    const w = this.host.view.clientWidth || innerWidth, h = this.host.view.clientHeight || innerHeight, c = this.camera, fov = w < h ? 86 : 70
    if (c.aspect !== w / h || c.fov !== fov) { c.aspect = w / h; c.fov = fov; c.updateProjectionMatrix() }
    this.host.renderer.shadowMap.needsUpdate = shade
    this.host.renderer.render(this.arena.scene, c)
  }
  private move(dt: number) {
    const k = this.host.keys, st = this.host.stick, down = (...c: string[]) => (c.some((q) => k.has(q)) ? 1 : 0)
    const wish = new THREE.Vector3()
    if (!this.held) {
      const f = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') || st.y, s = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') || st.x, l = Math.hypot(f, s), y = this.look.yaw
      if (l > 0.12) wish.set((Math.sin(y) * f - Math.cos(y) * s) / Math.max(1, l), 0, (Math.cos(y) * f + Math.sin(y) * s) / Math.max(1, l)).multiplyScalar(RUN)
    }
    this.vel.lerp(wish, 1 - Math.exp(-dt * (this.air ? 2.5 : 11)))
    if (this.vel.lengthSq() < 0.003) this.vel.set(0, 0, 0)
    const next = { x: this.pos.x + this.vel.x * dt, z: this.pos.z + this.vel.z * dt }
    push(next); this.pos.x = next.x; this.pos.z = next.z
    if (this.air) { this.vy -= FALL * dt; this.pos.y += this.vy * dt; if (this.pos.y <= 0) { this.pos.y = 0; this.air = false; this.host.sound.step(4, false) } }
    const v = this.vel.length()
    if (v > 0.6 && !this.air) { this.stride += v * dt; if (this.stride > 1.5) { this.stride = 0; this.host.sound.step(v, false) } this.bob += v * dt * 2.1 }
    // The server keeps the true place. If it has refused ours for a second, go back to it
    const row = this.me?.row
    this.astray = row && !this.held && Math.hypot(row[1] - this.pos.x, row[3] - this.pos.z) > 2.2 ? this.astray + dt : 0
    if (this.astray > 1) { this.astray = 0; this.pos.x = row![1]; this.pos.z = row![3] }
    const c = this.camera, sway = Math.min(1, v / RUN) * (this.air ? 0 : 1)
    c.position.set(this.pos.x, this.pos.y + EYE + Math.sin(this.bob * 2) * 0.016 * sway, this.pos.z)
    const f = facing(this.look.yaw, this.look.pitch); c.up.set(0, 1, 0); c.lookAt(c.position.x + f.x, c.position.y + f.y, c.position.z + f.z)
    c.updateMatrixWorld()
  }
  /** On phones the aim leans gently towards someone it is nearly on. */
  private assist(dt: number) {
    let best: { yaw: number; pitch: number } | undefined, near = 0.13
    for (const r of this.rivals.values()) {
      if (r.who.team === this.me!.who.team || r.row?.[9]) continue
      const dx = r.pos.x - this.pos.x, dz = r.pos.z - this.pos.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), off = Math.abs(turn(this.look.yaw, yaw))
      if (d < 11 && off < near) { near = off; best = { yaw, pitch: Math.atan2(r.pos.y + 1.1 + d * d * 0.012 - d * 0.07 - this.pos.y - EYE, d) } }
    }
    if (!best) return
    this.look.yaw += turn(this.look.yaw, best.yaw) * Math.min(1, dt * 3.5); this.look.pitch += (best.pitch - this.look.pitch) * Math.min(1, dt * 2.5)
  }
  private report(now: number, firing: boolean) {
    if (now - this.sent.at < REPORT) return
    const r = (v: number, k = 100) => Math.round(v * k) / k, s = [r(this.pos.x), r(this.pos.y), r(this.pos.z), r(turn(0, this.look.yaw), 1000), r(this.look.pitch, 1000), firing ? 1 : 0] as const, text = s.join()
    if (text === this.sent.text && now - this.sent.at < 500) return
    this.sent = { at: now, text }
    ;(this.play ?? this.link).report([...s, Math.round(now - DELAY + this.gap)])
  }
  private others(dt: number, now: number) {
    for (const r of this.rivals.values()) {
      const row = r.row
      if (!row) { r.person?.update(dt); if (r.gun) r.gun.root.visible = false; continue }
      const s = r.track.at(now - DELAY), was = r.pos.clone(), out = !!row[9]
      r.pos.set(s.x, s.y, s.z)
      r.yaw += turn(r.yaw, s.yaw) * Math.min(1, dt * 16); r.pitch += (row[5] - r.pitch) * Math.min(1, dt * 14)
      const p = r.person
      if (!p || !r.gun) continue
      p.root.position.copy(r.pos); p.root.rotation.y = r.yaw
      p.anim = out ? 'laugh' : 'idle'
      const speed = Math.hypot(r.pos.x - was.x, r.pos.z - was.z) / Math.max(dt, 0.001), f = facing(r.yaw, r.pitch), rx = -Math.cos(r.yaw), rz = Math.sin(r.yaw), g = r.gun.root
      g.visible = !out
      g.position.set(r.pos.x + f.x * 0.27 + rx * 0.1, r.pos.y + 1.24 + f.y * 0.22, r.pos.z + f.z * 0.27 + rz * 0.1); g.rotation.set(-r.pitch, r.yaw, 0, 'YXZ'); g.updateMatrixWorld()
      this.grip(p, r.gun, !out)
      p.update(dt, !out && speed > 0.3 ? Math.min(speed, 6) : 0, r.pos.y > 0.08)
      this.curl(p, !out)
      r.gun.level(row[8] / TANK_MAX)
      if (r.bar) { r.bar.visible = row[7] > 0 && !out; r.bar.scale.set(0.6 * (row[7] / 100), 0.045, 1); r.bar.center.set(0.3 / Math.max(0.01, r.bar.scale.x), 0.5) }
      // Someone who has just come back cannot be soaked yet
      p.root.visible = !r.safe || Math.floor(now / 110) % 2 === 0
    }
  }
  private palm = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  /** Both hands go to the gun. The wrist sits a little behind the palm. */
  private grip(p: Person, gun: ReturnType<typeof waterGun>, on: boolean) {
    p.hands = on ? { R: gun.root.localToWorld(new THREE.Vector3(-0.04, -0.045, -0.06)), L: gun.root.localToWorld(gun.fore.clone().add(this.palm.L.set(0.05, -0.055, -0.05))) } : {}
  }
  private rest = new WeakMap<THREE.Object3D, THREE.Quaternion>()
  private bendy = new THREE.Quaternion()
  private curl(p: Person, on: boolean) {
    for (const s of ['L', 'R']) for (const f of [1, 2, 3, 4]) for (const j of ['', '1', '2']) {
      const b = p.bone(`${s}_Finger${f}${j}`)
      if (!b) continue
      if (!this.rest.has(b)) this.rest.set(b, b.quaternion.clone())
      b.quaternion.copy(this.rest.get(b)!)
      if (on) b.quaternion.multiply(this.bendy.setFromAxisAngle(BEND, CURL * (s === 'R' && f === 1 ? 0.55 : 1)))
    }
  }
  /** The player's own arms and gun. */
  private hold(dt: number) {
    const me = this.me, p = me?.person
    if (!me || !p || !me.gun) return
    const y = this.look.yaw, c = this.camera, g = me.gun.root, out = !!this.outAt, moving = Math.min(1, this.vel.length() / RUN)
    g.position.set(0.19 + Math.sin(this.bob) * 0.012 * moving, -0.25 + Math.abs(Math.cos(this.bob)) * 0.01 * moving - (out ? 0.35 : 0), -0.4 + this.kick * 0.025)
    g.position.applyMatrix4(c.matrixWorld); g.rotation.set(-this.look.pitch, y, 0, 'YXZ'); g.rotateX(-0.03 - this.kick * 0.02); g.rotateY(0.035); g.updateMatrixWorld()
    // The body stands just behind the eye and leans with the look, so the arms reach the gun at any angle
    p.root.position.set(this.pos.x - Math.sin(y) * 0.13, this.pos.y + this.look.pitch * 0.14 + 0.015, this.pos.z - Math.cos(y) * 0.13); p.root.rotation.y = y
    this.grip(p, me.gun, true); p.anim = 'idle'
    p.update(dt, 0); this.curl(p, true)
    p.bone('Head')?.scale.setScalar(0.001)
    me.gun.level((me.row?.[8] ?? TANK_MAX) / TANK_MAX)
  }
  private jets: { at: THREE.Vector3; v: THREE.Vector3; wait: number; from?: string }[] = []
  /** Water leaves as a string of drops, so it looks like one stream. */
  private jet(at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, from?: string) {
    const drops = this.host.lite ? 5 : 8
    for (let k = 0; k < drops; k++) this.jets.push({ at: new THREE.Vector3(at.x, at.y, at.z), v: new THREE.Vector3(v.x, v.y, v.z), wait: (k * SHOT_MS) / 1000 / drops, from })
  }
  private pour(dt: number) {
    this.jets = this.jets.filter((j) => {
      if ((j.wait -= dt) > 0) return true
      const gun = j.from ? this.rivals.get(j.from)?.gun : this.me?.gun
      const at = gun ? gun.root.localToWorld(gun.nose.clone()) : j.at, v = j.v
      if (!j.from) { const s = squirt(this.pos, this.look.yaw, this.look.pitch, this.shot); v.set(s.v.x, s.v.y, s.v.z) }
      // Spread each drop over the part of the frame it left in
      const late = Math.min(dt, -j.wait)
      this.spray.add({ x: at.x + v.x * late, y: at.y + v.y * late, z: at.z + v.z * late }, { x: v.x + (Math.random() - 0.5) * 0.5, y: v.y + (Math.random() - 0.5) * 0.5, z: v.z + (Math.random() - 0.5) * 0.5 }, 0.014 + Math.random() * 0.008, LIFE, true, j.from ?? 'me')
      return false
    })
  }
  private touch(p: THREE.Vector3, from?: string) {
    const team = from === 'me' ? this.me?.who.team : this.rivals.get(from ?? '')?.who.team
    if (team !== this.me?.who.team && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 0.32 && p.y < this.pos.y + 1.8) return true
    for (const r of this.rivals.values()) if (r.who.team !== team && r.person?.root.visible && Math.hypot(p.x - r.pos.x, p.z - r.pos.z) < 0.26 && p.y < r.pos.y + 1.76) return true
    return false
  }
  private hud(now: number) {
    const t = this.last, m = this.ui.match, row = this.me?.row
    if (!t || !m || !row) return
    // A quiet server for this long means the connection is gone
    if (now - this.heard > 12000) { this.leave(); this.host.say('The connection to the match was lost'); return }
    const out = this.outAt ? Math.max(1, Math.ceil((this.outAt + 3000 - now) / 1000)) : 0, u = { ready: Math.ceil(t.ready / 1000) * 1000, left: Math.ceil(t.left / 1000) * 1000, tank: row[8], wet: row[7], safe: !!row[10], out, filling: row[8] < TANK_MAX && atTank(this.pos.x, this.pos.z) }
    if (Object.entries(u).some(([k, v]) => m[k as keyof typeof u] !== v)) this.patch(u)
  }
  dispose() { clearTimeout(this.inviteTimer); this.round++; this.play?.leave(); this.link.leave(); this.clear(); this.arena?.dispose(); this.listeners.clear() }
}
const BEND = new THREE.Vector3(0, 0, 1), CURL = 1.05

function label(name: string, color: string) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 72
  const g = c.getContext('2d')!
  g.font = '700 40px Barlow, Arial, sans-serif'; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(name, 192, 48, 370); g.fillStyle = color; g.fillText(name, 192, 48, 370)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false })); s.scale.set(1.28, 0.24, 1)
  return s
}

/** The leaking tap that gives the store room away: a brass tap on a short pipe, a damp streak and a small puddle. */
export function leakingTap(mats: Materials) {
  const g = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0xa8823a, roughness: 0.35, metalness: 0.85 })
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o }
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 12), mats.steel, 0, 0.31, 0.02); add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 18), brass, 0, 0.62, 0.012, Math.PI / 2)
  add(new THREE.CylinderGeometry(0.014, 0.016, 0.1, 14), brass, 0, 0.62, 0.06, Math.PI / 2); add(new THREE.CylinderGeometry(0.012, 0.014, 0.05, 14), brass, 0, 0.595, 0.105)
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.04, 10), brass, 0, 0.65, 0.07); add(new THREE.BoxGeometry(0.075, 0.01, 0.014), brass, 0, 0.672, 0.07)
  const wet = new THREE.MeshStandardMaterial({ color: 0x2f3a3a, roughness: 0.04, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, map: canvasTexture(128, 128, (c, w) => { for (let k = 0; k < 8; k++) { const a = k * 2.4, d = k ? 26 : 0, r = k ? 20 : 34, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, q = c.createRadialGradient(x, y, r * 0.5, x, y, r); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, w, w) } }) })
  const pool = add(new THREE.PlaneGeometry(0.75, 0.55), wet, 0, 0.026, 0.2, -Math.PI / 2); pool.castShadow = false
  const streak = add(new THREE.PlaneGeometry(0.2, 0.75), wet, 0, 0.36, 0.008); streak.castShadow = false
  g.position.set(tap.x, tap.y ?? 0, tap.z); g.rotation.y = tap.ry
  return g
}
