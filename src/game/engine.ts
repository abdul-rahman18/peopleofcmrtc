import * as THREE from 'three'
import { gsap } from 'gsap'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { buildCampus, type Campus } from './campus'
import type { Activity, Art, Character, Chore, Food } from './client'
import { Explored, type Saved } from './explore'
import { Flora, wind } from './flora'
import { Colliders } from './kit'
import type { Greet, Live, LiveEvent, LiveState, Peer } from './live'
import { Voice, type VoiceMessage } from './voice'
import { canvasTexture, shrink, sign, makeMaterials, type Materials } from './materials'
import { People, Person, type Anim } from './people'
import { Cycles } from './cycles'
import { SPEED } from './cycling'
import { Riding } from './riding'
import { MarkWall } from './garden'
import { sameLook, tidyLook, type Look } from './looks'
import type { Mark } from './client'
import { DELAY, Track } from './track'
import { classDoors, markWalls, MARKS, towerDoor, hall, hallFloor, rowAt, ROWS, seatsAt, benchSeats, chores, edge, floorAt, foods, frontD, frontK, gym, heightAt, inside, noticeBoards, library, paintWalls, people, pitch, placeAt, places, wings, PLINTH, court, gallery, tap, liftAt, footballGoals, goal, STOREY, roundOf, type ChoreId, type PlaceId } from './plan'
import type { Backend, Player } from './practice'
import type { News } from './social'
import { seats } from './members'
import { Sound } from './sound'
import { Nights, sinceMidnight } from './nights'
import { ShotGuide } from './shotGuide'
import { SportNet } from './sportNet'
import { clockText, DayNight, hourAt } from './sky'
import { GOAL } from './tips'
import { Ambience, EventScreen } from './ambience'
import { chooseGraphics, chosenGraphics, weakGpu, type Graphics } from './gpu'
import { HOME, stalls } from './stalls'
import { Badminton, Basketball, Cricket, Football, shuttleCourt, type BallMsg, type SportHud } from './sports'
import { Walls } from './walls'
import { leakingTap, Water } from './water/play'

import { carry, Climber, padFloor, parkourRect } from './parkour'
export type Phase = 'loading' | 'title' | 'pick' | 'play' | 'removed'
/** What two people can do side by side. */
export const greets: { id: Greet; name: string; ms: number; ask: string }[] = [
  { id: 'shake', name: 'Shake hands', ms: 2700, ask: 'wants to shake hands' }, { id: 'five', name: 'High five', ms: 1900, ask: 'wants a high five' },
  { id: 'bump', name: 'Fist bump', ms: 1900, ask: 'wants a fist bump' }, { id: 'dance', name: 'Dance together', ms: 12000, ask: 'wants to dance with you' },
]
/** Movements other players see as they are. */
const SHOWN = new Set<Anim>(['lift', 'sit', 'wave', 'talk', 'clap', 'cheer', 'dance', 'laugh', 'stretch', 'shake', 'five', 'bump'])
/** How far apart two people stand, in metres. */
const GAP: Record<Greet, number> = { shake: 0.8, five: 0.92, bump: 0.96, dance: 1.3 }
/** Chores done by bending down to the floor. */
const STOOP = new Set<ChoreId>(['pick-litter', 'collect-balls'])
const PAIRED = new Set<Anim>(['shake', 'five', 'bump'])
const HELLOS = ['Hi! Good to see you.', 'Hey, coming to the ground later?', 'Hello! Seen the club stalls yet?', 'Hi there. Nice day for cricket.', 'Hey! The canteen has fresh samosas.']
/** Gestures, in the order of keys 1 to 6. */
export const moves: { id: Anim; name: string; ms: number }[] = [
  { id: 'wave', name: 'Wave', ms: 2700 }, { id: 'clap', name: 'Clap', ms: 5000 }, { id: 'cheer', name: 'Cheer', ms: 4800 },
  { id: 'dance', name: 'Dance', ms: 15500 }, { id: 'laugh', name: 'Laugh', ms: 5600 }, { id: 'stretch', name: 'Stretch', ms: 6300 },
]
export type Panel = 'seat' | 'cycle' | 'voice' | 'pause' | 'lift' | 'person' | 'club' | 'moves' | 'food' | 'jobs' | 'board' | 'help' | 'level' | 'news' | 'people' | 'chat' | 'water' | 'look' | 'mark' | null
export type Notice = { title: string; by: string; when?: string }
export type Ui = {
  phase: Phase; progress: number; me: Player | null; place: string; clock: string; night: boolean
  prompt: { key: string; text: string; hold: number } | null; near: string
  toast: string; sport: SportHud | null; job: { name: string; done: number; total: number } | null
  entering: string; panel: Panel; paint: { wall: string; name: string; color: string; size: number; strokes: number } | null
  players: number; fps: number; scale: number; locked: boolean; model: string; chat: { from: string; text: string }[]; practice: boolean; sound: boolean; looked: boolean; unread: number; asks: number; riding: boolean; live: { title: string; place: string } | null
  /** The next events and notices, and short lines about other players. */
  next: { id: string; title: string; when: string; now: boolean }[]; feed: { id: number; text: string }[]
}
export type Options = {
  signOut?: () => Promise<void>
  base: string; backend: Backend; practice: boolean; news?: () => Promise<News>
  live?: (o: { me: { id: string; name: string; character: Character }; onPeers(p: Peer[]): void; onEvent(e: LiveEvent & { from?: string }): void; onVoice?(m: VoiceMessage | null): void }) => Live
}
type Act = { x: number; z: number; r: number; text: string; hold?: number; run: () => void; blocked?: boolean }
type Beat = { activity: Activity; title: string; verb: string; help: string; tempo: number; anim: Anim; at: THREE.Vector3; yaw: number; count: number; value: number; dir: number; pulse: number; pace: number; partner?: string }
type Other = { person: Person; peer: Peer; track: Track; pos: THREE.Vector3; yaw: number; bar?: THREE.Object3D; tag: THREE.Sprite; phase: number; met?: number }

const known = new Set<string>(people.map((p) => p.id))
export const modelOf = (c: { model?: unknown } | null | undefined) => (typeof c?.model === 'string' && known.has(c.model) ? c.model : 'arjun')
const clamp = THREE.MathUtils.clamp
const turn = (a: number, b: number) => ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI

/** From best to lightest: sharpness, shadow size, frames between shadow updates, metres of full trees, and metres at which people cast shadows. */
const QUALITY = [
  { scale: 1, shadow: 2048, shade: 2, reach: 26, people: 40 },
  { scale: 0.85, shadow: 2048, shade: 2, reach: 24, people: 32 },
  { scale: 0.72, shadow: 1024, shade: 3, reach: 18, people: 24 },
  { scale: 0.6, shadow: 1024, shade: 3, reach: 12, people: 16 },
  { scale: 0.5, shadow: 1024, shade: 4, reach: 7, people: 10 },
]

export class Game {
  ui: Ui = { phase: 'loading', progress: 0, me: null, place: 'Campus', clock: '', night: false, prompt: null, near: '', toast: '', entering: '', sport: null, job: null, panel: null, paint: null, players: 1, fps: 60, scale: 1, locked: false, model: 'arjun', chat: [], practice: false, sound: true, looked: false, unread: 0, asks: 0, riding: false, live: null, next: [], feed: [] }
  pos = new THREE.Vector3(0, 0, -4)
  yaw = Math.PI
  hourOverride?: number
  sound = new Sound()
  peers = new Map<string, Other>()
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(55, 1, 0.1, 5000)
  campus!: Campus
  day!: DayNight
  nights!: Nights
  private told = true
  walls = new Walls()
  /** What this player has opened on the map, and the secrets they found. */
  explore = new Explored()
  private climber!: Climber
  private touchedAt = -1e9
  private coarse = false
  private climbTime = 0
  /** A spot the player marked on the map. */
  pin: { x: number; z: number; name: string } | null = null
  /** True while the pause menu hides the campus, so nothing is drawn behind it. */
  covered = false
  private shotGuide = new ShotGuide()
  private basketNet?: SportNet
  private goalNet?: SportNet
  hoop!: Basketball
  bat!: Cricket
  shuttle!: Badminton
  foot!: Football
  private people: People
  private flora!: Flora
  hit!: Colliders
  private mats!: Materials
  private loader = new GLTFLoader()
  private listeners = new Set<() => void>()
  keys = new Set<string>()
  private mouse = { down: false, x: 0, y: 0, u: 0, v: 0 }
  look = { yaw: Math.PI, pitch: -0.08, dist: 3.4 }
  vel = new THREE.Vector3()
  private vy = 0
  floor = 0
  private looked = 0
  private swing = 0
  private kicked = 9
  private tread = 0
  private wide = 0
  private dust: { m: THREE.Mesh; t: number }[] = []
  private moved = 0
  private air = false
  hero?: Person
  private npcs: Npc[] = []
  private activity: Activity | null = null
  /** Someone standing close enough to greet. */
  beside?: { id: string; name: string; person: Person; npc?: Npc }
  /** Who the player is facing. With act, both people play their part from this one clock, so hands meet in time on every screen. */
  private meeting?: { who: Person; npc?: Npc; other?: Other; act?: Greet; at: THREE.Vector3; to: THREE.Vector3; start: number; side: number }
  private offer?: { from: string; act: Greet; until: number }
  private asked?: { to: string; act: Greet; until: number }
  private ride?: { t: number; from: number; to: number; block: string; moved: boolean }
  /** The club whose stall is open. */
  club = ''
  private beat?: Beat
  private seated?: { at: THREE.Vector3; yaw: number; from?: THREE.Vector3 }
  private get here() { return placeAt(this.pos.x, this.pos.z, this.pos.y) }
  /** In the auditorium itself, not on its stairs. */
  private get upstairs() { return this.pos.y > hall.y0 && inside(hall.rect, this.pos.x, this.pos.z) }
  private emote: { anim: Anim; until: number } | null = null
  private inputs = 0
  private lastBeat = 0
  private lastPlace = ''
  private offset = 0
  private holding = 0
  private job?: { id: ChoreId; spots: ReturnType<typeof roundOf>; done: Set<number>; busy: boolean }
  private jobMarks = new THREE.Group()
  private live?: Live
  /** Mics and voices, once the live campus is joined. */
  voice?: Voice
  private lastSend = 0
  private lastBall = 0
  private heldRemote = 0
  private paintDue = new Map<string, number>()
  private bars: THREE.Object3D[] = []
  private racket!: THREE.Object3D
  private rivalRacket!: THREE.Object3D
  private batMesh!: THREE.Object3D
  private bowler?: Person
  private rival?: Person
  /** The hidden water gun matches. While one is on, it takes over the picture and the controls. */
  water?: Water
  private doors: Record<'library' | 'gym' | 'auditorium', THREE.Group> = { library: new THREE.Group(), gym: new THREE.Group(), auditorium: new THREE.Group() }
  private raf = 0
  private due = 0
  private last = 0
  private frame = 0
  private slow = 16.7
  /** Phones and tablets start with lighter graphics. */
  lite = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  /** The player's graphics choice, and whether the light profile is in use. */
  readonly graphics = chosenGraphics()
  readonly light = this.graphics === 'light' || (this.graphics === 'auto' && weakGpu())
  private tier = this.lite ? 2 : this.light ? 1 : 0
  private late = 0
  private counted = 0
  private span = 0
  private good = 0
  private patience = 10
  private resized = true
  private uiDue = 0
  private behind = 0
  private toastUntil = 0
  private dead = false
  riding!: Riding
  private stop: (() => void)[] = []
  private ray = new THREE.Raycaster()
  private titleShot = { travel: 0 }
  private stroke: Art['strokes'][number] | null = null

  constructor(private host: HTMLElement, public opt: Options) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.host.appendChild(this.renderer.domElement)
    this.people = new People(this.loader, opt.base)
    this.ui.practice = opt.practice
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  set(u: Partial<Ui>) { this.ui = { ...this.ui, ...u }; this.listeners.forEach((f) => f()) }
  say(text: string, ms = 3500) { this.toastUntil = performance.now() + ms; this.set({ toast: text }) }
  now() { return Date.now() + this.offset }

  // ---------------------------------------------------------------- Loading
  async load() {
    const manager = new THREE.LoadingManager(), tl = new THREE.TextureLoader(manager)
    // The version lets browsers keep these files between visits
    const v = process.env.NEXT_PUBLIC_GAME_FILES
    if (v) for (const m of [manager, THREE.DefaultLoadingManager]) m.setURLModifier((u) => (u.startsWith(this.opt.base) && !u.includes('?') ? `${u}?v=${v}` : u))
    this.mats = makeMaterials(this.opt.base, tl)
    const land = this.terrain(tl)
    this.campus = buildCampus(this.mats, land)
    this.boards()
    this.floods()
    this.nights = new Nights(this.mats, land, this.campus.group, this.campus.lamps, this.campus.boxes, this.lite)
    const cycles = new Cycles(this.mats)
    this.scene.add(cycles.group); this.campus.boxes.push(...cycles.boxes())
    this.riding = new Riding(this, cycles)
    this.hit = new Colliders(this.campus.boxes)
    this.coarse = matchMedia('(pointer: coarse)').matches
    this.climber = new Climber(this.opt.backend, (text, ms) => this.say(text, ms))
    for (const w of wings) for (let f = 0; f < 5; f++) this.doorsTo(w.id, f, 0)
    this.liftDoors.frustumCulled = false; this.scene.add(this.liftDoors)
    this.leaves.frustumCulled = false; classDoors.forEach((_, k) => this.swingDoor(k, 0))
    this.ambience = new Ambience()
    this.screen = new EventScreen(-4.6, floorAt(-4.6, -27), -27, 0.5)
    this.campus.boxes.push({ x0: -6.1, x1: -3.1, y0: 0, y1: 4.4, z0: -27.8, z1: -26.2 })
    this.scene.add(this.ambience.group, this.screen.group)
    this.scene.add(this.markWall.group, this.leaves, leakingTap(this.mats), this.campus.group, this.nights.group, this.walls.group, this.jobMarks, this.flags)
    this.day = new DayNight(this.renderer, this.scene, this.mats, this.campus.lamps, this.lite || this.light ? 2 : 5, this.light ? 45 : 70)
    this.set({ progress: 0.25 })
    this.flora = new Flora(this.campus.trees, this.light)
    this.scene.add(this.flora.group)
    this.gear()
    let done = 0
    const jobs: Promise<unknown>[] = [this.flora.load(this.loader, this.opt.base), this.blockBPortal(), this.props(), this.people.moves(), new Promise<void>((ok) => { manager.onLoad = () => ok(); manager.onError = (u) => console.warn('Missing file', u) })]
    await Promise.all(jobs.map((j) => j.then(() => this.set({ progress: 0.25 + (0.7 * ++done) / jobs.length }))))
    if (this.dead) return
    this.flora.update(this.pos, QUALITY[this.tier].reach)
    this.listen()
    this.resize()
    await this.warm()
    if (this.dead) return
    void this.cast().catch((e) => console.warn('Some campus people are missing', e))
    this.due = performance.now()
    this.loop(this.due)
  }
  /** Prepares every material, texture and shape behind the loading bar, so walking somewhere new never pauses the game. */
  private async warm() {
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = []
    this.scene.traverse((o) => {
      if (!o.visible) { o.visible = true; hidden.push(o) }
      if (o.frustumCulled) { o.frustumCulled = false; culled.push(o) }
    })
    if (this.lite) shrink(this.scene)
    this.view(0)
    this.day.setShadow(QUALITY[this.tier].shadow)
    this.day.update(0, this.now(), this.pos, false, 16.9)
    try { await this.renderer.compileAsync(this.scene, this.camera) } catch { /* the first frames prepare the rest */ }
    if (!this.dead) { this.renderer.shadowMap.needsUpdate = true; this.renderer.render(this.scene, this.camera) }
    for (const o of hidden) o.visible = false
    for (const o of culled) o.frustumCulled = true
  }
  /** Prepares one person before they first appear. */
  private async ready(p: Person) {
    if (this.lite) shrink(p.root)
    const maps = new Set<THREE.Texture>()
    p.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; for (const t of [m?.map, m?.normalMap, m?.roughnessMap, m?.metalnessMap]) if (t) maps.add(t) })
    // One picture at a time, so none of them holds up a frame for long
    for (const t of maps) { if (this.warmed.has(t)) continue; this.warmed.add(t); this.renderer.initTexture(t); await new Promise((ok) => setTimeout(ok, 30)) }
    try { await this.renderer.compileAsync(p.root, this.camera, this.scene) } catch { /* prepared when first drawn */ }
    return p
  }
  private warmed = new WeakSet<THREE.Texture>()
  private terrain(tl: THREE.TextureLoader) {
    const t = (n: string, srgb: boolean) => { const x = tl.load(`${this.opt.base}tex/${n}.webp`); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x }
    const m = new THREE.MeshStandardMaterial({ map: t('earth_d', true), normalMap: t('earth_n', false), roughness: 0.96, color: 0xe4d8c6 }), grass = { value: t('grass_d', true) }
    m.onBeforeCompile = (s) => {
      s.uniforms.grassMap = grass
      s.vertexShader = 'attribute float green; varying float vGreen; varying vec2 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGreen = green; vAt = position.xz;')
      s.fragmentShader = `uniform sampler2D grassMap; varying float vGreen; varying vec2 vAt;
        float gh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }
        ` + s.fragmentShader.replace('#include <map_fragment>', `
          vec3 e1 = texture2D(map, vMapUv).rgb, e2 = texture2D(map, vMapUv * .137 + .31).rgb;
          vec3 earth = mix(e1, e2, .45) * mix(.82, 1.12, gn(vAt * .09)) ;
          earth = mix(earth, vec3(dot(earth, vec3(.33))) * vec3(1.12, 1., .9), .45);
          vec3 g1 = texture2D(grassMap, vMapUv * 1.3).rgb * vec3(1.15, 1.45, .8) * mix(.8, 1.25, gn(vAt * .23 + 9.));
          float patchy = gn(vAt * .55) * .5 + gn(vAt * 1.9) * .3 + gn(vAt * 6.) * .2;
          float k = smoothstep(.5, .72, vGreen * .75 + patchy * .55);
          // Beyond the walls the land is patched with scrub and grass, not bare sand
          float away = 1. - step(-172., vAt.x) * step(vAt.x, 70.) * step(-240., vAt.y) * step(vAt.y, 56.);
          float scrub = smoothstep(.36, .62, gn(vAt * .028) * .6 + gn(vAt * .11 + 4.) * .28 + gn(vAt * .9) * .12) * away;
          diffuseColor.rgb *= mix(mix(earth, g1, k), vec3(.075, .105, .038) * (.6 + .8 * gn(vAt * .6)), scrub * .9);`)
    }
    return m
  }
  private async blockBPortal() {
    try {
      const { scene } = await this.loader.loadAsync(`${this.opt.base}architecture/block-b.glb`)
      if (this.dead) return
      const { position, fallback } = this.campus.blockBPortal
      scene.name = 'block-b-entrance'
      scene.position.copy(position)
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          // Keep the two authored glazing slots distinct and reflect the same live
          // campus environment as the neighboring windows.
          const glass = node.material.name
          if (glass === '05 • Blue vision glass') node.material = this.mats.blueglass
          if (glass === '06 • Blue spandrel glass') node.material = this.mats.spandrel
          node.castShadow = true
          node.receiveShadow = true
        }
      })
      this.campus.group.add(scene)
      fallback.removeFromParent()
    } catch (error) {
      console.warn('Using the built-in Block B entrance', error)
    }
  }
  private async props() {
    const byModel = new Map<string, Campus['props']>()
    for (const p of this.campus.props) byModel.set(p.model, [...(byModel.get(p.model) ?? []), p])
    await Promise.all([...byModel].map(async ([model, list]) => {
      const g = await this.loader.loadAsync(`${this.opt.base}props/${model}.glb`), o = new THREE.Object3D()
      if (this.dead) return
      g.scene.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(g.scene)
      g.scene.traverse((n) => {
        const m = n as THREE.Mesh
        if (!m.isMesh) return
        const lampLens = model === 'street_lamp_01' && (m.material as THREE.Material).name === 'street_lamp_01_glass'
        const material = lampLens ? this.mats.lamp : m.material
        const inst = new THREE.InstancedMesh(m.geometry.clone().applyMatrix4(m.matrixWorld).translate(0, model === 'ceiling_fan' ? 0 : -box.min.y, 0), material, list.length)
        const placeInstances = (angle: number) => {
          list.forEach((p, k) => {
            o.position.set(p.x, p.y, p.z)
            o.rotation.y = p.r + angle
            o.scale.setScalar(p.s)
            o.updateMatrix()
            inst.setMatrixAt(k, o.matrix)
          })
          inst.instanceMatrix.needsUpdate = true
        }
        placeInstances(0)
        const materialName = (material as THREE.Material).name
        if (materialName === 'basketball_hoop_net') this.basketNet = new SportNet(inst, true)
        if (materialName === 'football_goal_net') this.goalNet = new SportNet(inst, false)
        inst.castShadow = model !== 'ceiling_fan' && !lampLens; inst.receiveShadow = true; inst.frustumCulled = false; inst.name = 'prop ' + model
        this.scene.add(inst)
        if (model === 'ceiling_fan' && m.name === 'ceiling_fan_blades') {
          inst.name = 'prop ceiling_fan_blades'
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
          const motion = gsap.matchMedia()
          motion.add('(prefers-reduced-motion: no-preference)', () => {
            const rotor = { angle: 0 }
            gsap.to(rotor, {
              angle: Math.PI * 2, duration: 1.8, repeat: -1, ease: 'none',
              onUpdate: () => placeInstances(rotor.angle),
            })
          })
          this.stop.push(() => motion.revert())
        }
      })
    }))
  }
  /** Two floodlights so the courts can be used at night. Their place is a guess. */
  private floods() {
    for (const [x, z] of [[-46.5, -122], [-46.5, -150]]) {
      const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.7, roughness: 0.45 }), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 8, 12), m)
      pole.position.y = 4; pole.castShadow = pole.receiveShadow = true; g.add(pole)
      for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.6), m), l = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.34), this.mats.lamp); b.position.set(0.1, 7.9, s * 0.4); b.rotation.z = -0.5; b.castShadow = b.receiveShadow = true; l.position.set(0.17, 7.87, s * 0.4); l.rotation.set(0, Math.PI / 2, 0); g.add(b, l) }
      const y = heightAt(x, z); g.position.set(x, y, z); this.scene.add(g)
      this.campus.boxes.push({ x0: x - 0.12, x1: x + 0.12, y0: y, y1: y + 8, z0: z - 0.12, z1: z + 0.12 })
      this.campus.lamps.push({ x: x + 0.28, y: y + 7.87, z, color: 0xfff0d8, power: 130, always: false })
    }
  }
  private boardFaces: THREE.CanvasTexture[] = []
  private boards() {
    for (const [x, z, r] of noticeBoards) {
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x5b2b22, roughness: 0.55 }), steel = new THREE.MeshStandardMaterial({ color: 0xaab0b5, metalness: 0.8, roughness: 0.35 })
      const box = (m: THREE.Material, w: number, h: number, d: number, px: number, py: number, pz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(px, py, pz); b.castShadow = b.receiveShadow = true; g.add(b) }
      for (const s of [-1, 1]) { box(steel, 0.07, 2.5, 0.07, s * 1.2, 1.25); box(wood, 0.08, 1.46, 0.1, s * 1.12, 1.63) }
      for (const y of [0.94, 2.32]) box(wood, 2.32, 0.08, 0.1, 0, y)
      box(steel, 2.7, 0.05, 0.55, 0, 2.5)
      const t = canvasTexture(1024, 620, () => {}); t.userData.keep = true
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.18, 1.32), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })), back = new THREE.Mesh(face.geometry, wood)
      face.position.set(0, 1.63, 0.03); back.position.set(0, 1.63, 0.02); back.rotation.y = Math.PI; face.receiveShadow = true
      g.add(face, back); g.position.set(x, floorAt(x, z), z); g.rotation.y = r; this.scene.add(g); this.boardFaces.push(t)
      // The board beside Block B carries Vedhrishi's name
      if (placeAt(x + 8, z).id === 'block-b') { box(wood, 1.9, 0.34, 0.06, 0, 0.71); const name = sign('Vedhrishi, CodeOHolics', 1.8, 0.26, { bg: '#d9b45a', fg: '#2a1c10', font: 'Barlow, Arial, sans-serif' }); name.position.set(0, 0.71, 0.04); g.add(name) }
      this.campus.boxes.push({ x0: x - 0.12, x1: x + 0.12, y0: 0, y1: 2.6, z0: z - 1.25, z1: z + 1.25 })
    }
    this.notices([])
  }
  private ambience!: Ambience
  private screen!: EventScreen
  private feedId = 0
  private told_ = new Map<string, number>()
  /** Adds one line about another player. It leaves by itself. */
  private note_(text: string) {
    const now = performance.now()
    if (now - (this.told_.get(text) ?? -60000) < 45000) return
    this.told_.set(text, now)
    const id = ++this.feedId
    this.set({ feed: [...this.ui.feed, { id, text }].slice(-3) })
    setTimeout(() => { if (!this.dead) this.set({ feed: this.ui.feed.filter((f) => f.id !== id) }) }, 6000)
  }
  private newsAt = 0
  private requests?: number
  private blocked = new Set<string>()
  /** Fills the notice boards and marks events happening now in the game. */
  async readNews() {
    this.newsAt = performance.now() + 60000
    if (!this.opt.news) return
    try {
      const n = await this.opt.news(), when = (t: number) => new Date(t).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' })
      this.blocked = new Set(n.blocked); this.voice?.block(n.blocked)
      const at = Date.now() + this.offset, soon = n.board.filter((b) => b.ends > at).map((b) => ({ id: b.id, title: b.title, by: b.by, when: b.kind === 'event' ? (b.starts <= at ? 'On now' : when(b.starts)) : 'Notice', now: b.kind === 'event' && b.starts <= at }))
      this.screen.show(soon)
      this.set({ next: soon.slice(0, 2).map(({ id, title, when, now }) => ({ id, title, when, now })) })
      this.notices(n.board.map((b) => ({ title: b.title, by: b.by, when: b.kind === 'event' ? when(b.starts) : undefined })))
      this.venues = n.live.filter((l) => l.setting !== 'college' && Number.isFinite(l.x) && Number.isFinite(l.z)).map((l) => ({ x: l.x!, z: l.z!, title: l.title, place: places.find((p) => p.id === l.place)?.name ?? 'the gate' }))
      // Said once for each new request, and not for those that were waiting before the player came in
      if (this.requests !== undefined && n.requests > this.requests && this.ui.panel !== 'people') this.say('Someone wants to be your friend. Look under People', 5000)
      this.requests = n.requests
      this.set({ unread: n.unread, asks: n.requests, live: this.venues[0] ?? null })
      this.flags.clear()
      for (const v of this.venues) {
        const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 5, 10), new THREE.MeshStandardMaterial({ color: 0xd0d4d8, metalness: 0.7, roughness: 0.4 })), cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.6), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9, map: canvasTexture(300, 520, (c, w, h) => { c.fillStyle = '#8f1f28'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4c343'; c.fillRect(0, 0, w, 14); c.fillRect(0, h - 14, w, 14); c.save(); c.translate(w / 2, h / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '700 76px Barlow, Arial, sans-serif'; c.fillText('HAPPENING', 0, -20, h - 50); c.fillText('NOW', 0, 66, h - 50); c.restore() }) }))
        pole.position.y = 2.5; cloth.position.set(0.8, 3.6, 0); pole.castShadow = cloth.castShadow = true
        g.add(pole, cloth); g.position.set(v.x + 6, floorAt(v.x + 6, v.z), v.z); g.rotation.y = 0.2; this.flags.add(g)
      }
    } catch { /* try again in a minute */ }
  }
  private venues: { x: number; z: number; title: string; place: string }[] = []
  private flags = new THREE.Group()
  /** Pins up to six notices on the boards around campus. */
  notices(list: Notice[]) {
    for (const t of this.boardFaces) {
      const cv = t.image as HTMLCanvasElement, c = cv.getContext('2d')!, w = cv.width, h = cv.height
      c.fillStyle = '#2f6a4b'; c.fillRect(0, 0, w, h)
      c.fillStyle = '#f4ecd2'; c.font = '700 54px Barlow, Arial, sans-serif'; c.textAlign = 'center'; c.fillText('NOTICE BOARD', w / 2, 68)
      const say = (s: string, x: number, y: number, max: number, rows: number, step: number) => { let line = '', n = 0; for (const word of (s + ' ').split(' ')) { if (c.measureText(line + word).width > max || word === '') { if (line && n < rows) c.fillText(line.trim(), x, y + n++ * step, max); line = '' } line += word + ' ' } }
      c.textAlign = 'left'
      if (!list.length) { c.fillStyle = '#fbf8ef'; c.fillRect(312, 190, 400, 250); c.fillStyle = '#2a2723'; c.font = '600 36px Barlow, Arial, sans-serif'; say('Notices from clubs and departments go up here', 340, 250, 350, 4, 46) }
      list.slice(0, 6).forEach((n, k) => {
        const x = 44 + (k % 3) * 318, y = 100 + Math.floor(k / 3) * 252
        c.save(); c.translate(x + 150, y + 118); c.rotate((((k * 37) % 5) - 2) * 0.012); c.fillStyle = ['#fbf8ef', '#fff3c9', '#e6f0f7'][k % 3]; c.fillRect(-150, -118, 300, 236)
        c.fillStyle = '#1f2321'; c.font = '700 32px Barlow, Arial, sans-serif'; say(String(n.title).slice(0, 80), -134, -72, 268, 3, 36)
        c.fillStyle = '#5b5a52'; c.font = '500 25px Barlow, Arial, sans-serif'; c.fillText(String(n.by).slice(0, 40), -134, 58, 268); if (n.when) c.fillText(n.when, -134, 92, 268)
        c.fillStyle = '#b3282d'; c.beginPath(); c.arc(0, -102, 8, 0, 7); c.fill(); c.restore()
      })
      t.needsUpdate = true
    }
  }
  /** Balls, bats, bars and doors made from simple shapes. */
  private gear() {
    const mesh = (g: THREE.BufferGeometry, color: number, rough = 0.6, metal = 0) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })); m.castShadow = m.receiveShadow = true; return m }
    const ball = new THREE.Group(), core = mesh(new THREE.SphereGeometry(0.12, 24, 16), 0xc9642a, 0.75)
    ball.add(core)
    for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) { const l = mesh(new THREE.TorusGeometry(0.1205, 0.0025, 6, 40), 0x1c1512); l.rotation.set(r[0], r[1], r[2]); ball.add(l) }
    const red = mesh(new THREE.SphereGeometry(0.045, 16, 12), 0x8e1d1d, 0.4), cock = new THREE.Group()
    const skirt = mesh(new THREE.ConeGeometry(0.045, 0.08, 14, 1, true), 0xffffff); (skirt.material as THREE.Material).side = THREE.DoubleSide; skirt.rotation.x = Math.PI; skirt.position.y = 0.04
    cock.add(skirt, mesh(new THREE.SphereGeometry(0.018, 10, 8), 0xffffff)); cock.scale.setScalar(1.7)
    this.hoop = new Basketball(ball); this.bat = new Cricket(red); this.shuttle = new Badminton(cock)
    cock.position.set(shuttleCourt.x, 0.1, shuttleCourt.z + 2)
    const white = canvasTexture(256, 128, (c, w, h) => { c.fillStyle = '#f3f3ef'; c.fillRect(0, 0, w, h); c.fillStyle = '#17191b'; for (let r = 0; r < 4; r++) for (let q = 0; q < 6; q++) { c.beginPath(); for (let v = 0; v < 5; v++) { const t = (v / 5) * Math.PI * 2; c.lineTo((q + (r % 2) / 2) * 43 + 14 + Math.cos(t) * 10, r * 34 + 12 + Math.sin(t) * 8) } c.fill() } }), foot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), new THREE.MeshStandardMaterial({ map: white, roughness: 0.5 }))
    foot.castShadow = foot.receiveShadow = true; this.foot = new Football(foot)
    this.hoop.onNet = (end, point, speed) => this.basketNet?.hit(end, point, speed)
    this.foot.onNet = (end, point, speed) => this.goalNet?.hit(end, point, speed)
    this.scene.add(ball, red, cock, foot, this.shotGuide.dots)
    const bat = new THREE.Group(), blade = mesh(new THREE.BoxGeometry(0.108, 0.55, 0.045), 0xd9b98a), grip = mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.3, 10), 0x1f3f8f)
    blade.position.y = -0.52; grip.position.y = -0.1; bat.add(blade, grip); this.batMesh = bat; bat.visible = false
    const racket = () => { const g = new THREE.Group(), rim = mesh(new THREE.TorusGeometry(0.11, 0.006, 8, 28), 0xc02a2a), rod = mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.42, 8), 0x222222), strings = new THREE.Mesh(new THREE.CircleGeometry(0.108, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide })); rim.position.y = strings.position.y = 0.5; rim.scale.y = strings.scale.y = 1.2; rod.position.y = 0.18; g.add(rim, rod, strings); g.visible = false; this.scene.add(g); return g }
    this.racket = racket(); this.rivalRacket = racket()
    this.scene.add(bat)
    for (const [k, x, w, y, z] of [['library', -51, 4.8, PLINTH, frontD - 0.12], ['gym', (gym[0] + gym[1]) / 2, 3.6, 0, frontK - 0.12], ['auditorium', towerDoor.x, towerDoor.w, 0, frontD - 0.12]] as const) {
      const g = this.doors[k]
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.04, 2.66, 0.03), new THREE.MeshStandardMaterial({ color: 0x9fc4cf, transparent: true, opacity: 0.35, roughness: 0.05 })); p.position.set((s * w) / 4, 1.34, 0)
        const h = mesh(new THREE.BoxGeometry(0.05, 0.5, 0.08), 0xd0d4d8, 0.3, 0.8); h.position.set(s * 0.12, 1.15, 0.03)
        const f = mesh(new THREE.BoxGeometry(0.06, 2.7, 0.06), 0x2b3036); f.position.set(s * (w / 2 - 0.03), 1.35, 0); g.add(p, h, f)
      }
      g.position.set(x, y, z); this.scene.add(g)
    }
  }
  private barbell() {
    const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.9, roughness: 0.3 }), iron = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 })
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.9, 10), steel); rod.rotation.z = Math.PI / 2; g.add(rod)
    for (const s of [-1, 1]) for (const [d, r] of [[0.72, 0.21], [0.78, 0.17]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.045, 24), iron); p.rotation.z = Math.PI / 2; p.position.x = s * d; p.castShadow = true; g.add(p) }
    this.scene.add(g); this.bars.push(g)
    return g
  }
  /** Staff and students who keep the campus from feeling empty. They earn nothing and block nobody. */
  private async cast() {
    const add = async (id: string, x: number, z: number, yaw: number, anim: Anim, path?: [number, number][], y = floorAt(x, z), near?: number, hours?: [number, number]) => {
      const p = await this.ready(await this.people.make(id))
      if (this.dead) return
      p.root.position.set(x, y, z); p.root.rotation.y = yaw; p.anim = anim
      p.onBench = anim === 'sit'
      if (hours) p.root.visible = false
      this.scene.add(p.root)
      const n: Npc = { p, path, i: 0, pause: 0, anim, near, hours, yaw, turn: yaw, name: id === 'guard' ? 'the guard' : id === 'cleaner' ? 'the cleaner' : people.find((q) => q.id === id)!.name }
      this.npcs.push(n)
    }
    await Promise.all([
      add('guard', 6.2, -3, -Math.PI / 2, 'idle'),
      add('cleaner', 9, -20, 0, 'work', [[9, -20], [9, -46], [4, -70], [9, -100], [3, -130]]),
      add('sana', -4, -40, 0, 'idle', [[-4, -14], [-4, -70], [2, -110], [-4, -146]]),
      add('dev', 3, -90, 0, 'idle', [[3, -130], [3, -60], [1, -14]]),
      add('priya', -2.2, -62, 0.9, 'talk'), add('kabir', -1.3, -61.2, 0.9 + Math.PI, 'phone'),
      ...benchSeats.slice(0, 2).map(([x, z, r], k) => add(['ananya', 'arjun'][k], x, z, r, 'sit')),
      // Students coming to class and spending breaks along the Block B drive.
      add('meera', benchSeats[3][0], benchSeats[3][1] - 0.48, benchSeats[3][2], 'sit', undefined, 0, 42, [8, 19]),
      add('rahul', 7.6, -61.3, Math.PI / 2, 'idle', undefined, 0, 40, [8, 18]),
      add('arjun', 2, -66, Math.PI, 'idle', [[2, -71.8], [16.5, -71.8], [2, -71.8], [2, -50]], 0, 48, [7.5, 19]),
      ...(!this.lite ? [
        add('ananya', -10.8, -73.1, -Math.PI / 2, 'talk', undefined, 0, 44, [9, 18]),
        add('dev', -11.7, -73.5, Math.PI / 2.7, 'idle', undefined, 0, 44, [9, 18]),
        add('sana', 0.5, -83, Math.PI, 'idle', [[0.5, -93], [0.5, -81], [-2, -76], [-2, -57]], 0, 48, [8, 20]),
      ] : []),
      // Club members at a few stalls, drawn only from nearby
      ...stalls.filter((s) => s.block === HOME.block || SPOKEN.includes(s.club)).map((s, k) => add(['kabir', 'priya', 'dev', 'sana', 'rahul'][k % 5], s.host[0], s.host[1], s.face, k % 2 ? 'talk' : 'present', undefined, 0.03, 32)),
      add('ananya', 35.75, -74.9, Math.PI / 2, 'idle', undefined, 0.045, 32), add('rahul', 39.5, -66.4, Math.PI / 2, 'work', undefined, 0.045, 32),
      this.people.make('dev').then((p) => { this.bowler = p; p.root.visible = false; this.scene.add(p.root) }),
      this.people.make('meera').then((p) => { this.rival = p; p.root.visible = false; this.scene.add(p.root) }),
      ...(this.opt.practice ? [add('rahul', -120.5, -159.9, 0, 'lift')] : []),
    ])
  }

  // ---------------------------------------------------------------- Entering the game
  /** Called once accounts are ready: shows the picker for a new player, or goes straight in. */
  begin(me: Player) {
    this.take(me)
    if (this.ui.phase === 'removed') return
    if (me.name) void this.play(me)
    else { this.set({ phase: 'pick' }); void this.dress('arjun') }
  }
  async dress(model: string) {
    this.set({ model })
    const p = await this.people.make(model, { ...this.style, model })
    if (this.ui.model !== model || this.dead) return
    this.hero?.dispose()
    this.hero = p
    if (this.ui.phase === 'pick') { p.root.position.set(4.2, 0, -71); p.root.rotation.y = -Math.PI / 2 - 0.25; p.anim = 'idle' }
    this.scene.add(p.root)
  }
  async join(name: string) {
    const me = await this.opt.backend.join(name, { model: this.ui.model } as Character)
    this.take(me)
    await this.play(me)
  }
  private async play(me: Player) {
    const model = modelOf(me.character)
    this.style = tidyLook(me.character)
    if (!this.hero || this.ui.model !== model) await this.dress(model)
    else await this.people.wear(this.hero, this.style)
    void this.readMarks()
    this.riding.drop(); void this.riding.load()
    this.resume(await this.recall(me))
    this.set({ phase: 'play', panel: this.ui.practice || me.points < 1 ? 'help' : null })
    this.connect(me)
    this.water ??= this.pump()
    void this.pulse()
    // Only players can load these, so not before this point
    this.wallAt = performance.now() + 15000
    for (const w of paintWalls) void this.fetchWall(w.id)
  }
  /** When each wall was last loaded. A wall that failed to load is not here, so it is tried again. */
  private walled = new Map<string, number>()
  private wallAt = 0
  /** Loads a wall's drawings, or only the new ones after the first time. */
  private async fetchWall(id: string) {
    const known = this.walled.has(id), since = known ? Math.max(0, ...this.walls.drawings.filter((d) => d.wall === id).map((d) => d.painted)) : 0
    this.walled.delete(id)
    try { this.walls.show(id, await this.opt.backend.graffiti(id as never, since), known); this.walled.set(id, performance.now()) } catch {}
  }
  /** Opens the player's map. Slow connections don't hold up the game: the browser's copy is there at once. */
  private async recall(me: Player) {
    this.explore.arrive = () => this.pulse()
    return Promise.race([this.explore.load(me.id, this.opt.backend), new Promise<null>((ok) => setTimeout(ok, 4000, null))])
  }
  /** Starts where the player last was, on the ground floor, or at the gate the first time. */
  private resume(s: Saved | null) {
    this.floor = 0; this.pos.set(0, 0, -4); this.yaw = this.look.yaw = Math.PI
    if (typeof s?.x !== 'number' || typeof s.z !== 'number' || !inside(edge, s.x, s.z, -1)) return
    // Whoever was upstairs may come down inside a stall or a wall, so look for the nearest free spot
    for (let far = 0; far < 12; far += 0.6) for (let k = 0; k < (far ? 12 : 1); k++) {
      const a = (k / 12) * Math.PI * 2, x = s.x + Math.sin(a) * far, z = s.z + Math.cos(a) * far, p = { x, z }
      this.hit.push(p, floorAt(x, z), 0.3)
      if (Math.hypot(p.x - x, p.z - z) > 0.01 || !inside(edge, x, z, -1)) continue
      this.pos.set(x, floorAt(x, z), z)
      return
    }
  }
  /** Saves everything at once. Says what could not be saved yet, or nothing when all of it is stored. */
  async save(): Promise<string> {
    const began = Date.now()
    while (this.pulsing && Date.now() - began < 5000) await new Promise((ok) => setTimeout(ok, 100))
    this.sentAt = 0
    await this.pulse()
    const map = await this.explore.save(true)
    if (!this.sentAt) return 'The campus could not be reached, so the last few seconds are not saved. Check your connection and try again.'
    return map ? '' : 'Your level, points and tokens are saved. The newest part of your map is saved only in this browser for now, and is sent when you next play here.'
  }
  private sentAt = 0
  /** Back to the start screen. Everything is saved before this. */
  quit() {
    this.leave()
    if (this.seated || this.activity) this.leave()
    this.voice?.stop(); this.voice = undefined; this.live?.leave(); this.live = undefined; this.meet([])
    this.water?.dispose(); this.water = undefined
    this.riding.drop()
    this.job = undefined; this.jobMarks.clear(); this.keys.clear(); this.emote = null; this.pin = null; this.covered = false
    this.hero?.dispose(); this.hero = undefined
    this.set({ phase: 'title', panel: null, job: null, prompt: null, near: '', sport: null, toast: '', chat: [], looked: false })
  }
  private seatAt = 0
  /** The seat in the members room the player is about to write on. */
  seat = 0
  private async readSeats() {
    this.seatAt = performance.now() + 20000
    try { this.campus.members.show(await this.opt.backend.seats()) } catch { /* try again shortly */ }
  }
  /** Puts the player's own name on the chosen seat. Gives back what went wrong, if anything did. */
  async takeSeat() {
    try {
      this.campus.members.show(await this.opt.backend.takeSeat(this.seat))
      this.open(null); this.sound.good(); this.say('Your name is on the seat for good', 5000)
      return ''
    } catch (e) { void this.readSeats(); return (e as Error).message }
  }
  private connect(me: Player) {
    if (this.live || !this.opt.live) return
    this.voice = new Voice((m) => this.live?.voice(m), (text, ms) => this.say(text, ms))
    this.voice.block(this.blocked); this.voice.silence(!this.ui.sound)
    this.live = this.opt.live({ me: { id: me.id, name: me.name ?? 'Player', character: { model: this.ui.model } as Character }, onPeers: (p) => this.meet(p), onEvent: (e) => this.hear(e), onVoice: (m) => this.voice?.receive(m) })
  }
  private pump() {
    const game = this
    return new Water({
      renderer: this.renderer, view: this.host, mats: this.mats, sound: this.sound, lite: this.lite, keys: this.keys, stick: this.stick,
      me: () => ({ id: this.ui.me!.id, name: this.ui.me!.name ?? 'Player', character: { model: this.ui.model } as Character }),
      make: (id) => this.people.make(id).then((p) => this.ready(p)), modelOf: (c) => modelOf(c as Character),
      found: () => this.explore.has('pump-room'), find: () => this.explore.find('pump-room'),
      blocked: (id) => game.blocked.has(id), say: (t) => this.say(t), menu: (on) => this.open(on ? 'water' : null),
      pause: () => { if (this.ui.paint) this.endPaint(); if (this.activity || this.seated) this.leave(); this.emote = null; this.vel.set(0, 0, 0) },
    })
  }
  private take(me: Player) {
    this.offset = me.serverTime - Date.now()
    const old = this.ui.me
    if (old && me.level > old.level) { this.ambience?.celebrate(this.pos); const opened = places.filter((p) => p.level > old.level && p.level <= me.level).map((p) => p.name.toLowerCase()); this.say(`Level ${me.level}${opened.length ? `. The ${opened.join(' and ')} ${opened.length > 1 ? 'are' : 'is'} open to you` : ''}${old.level < 2 && me.level >= 2 ? '. You can now design your own cycle at the workshop by the gate' : ''}`, 6000) }
    const out = me.status === 'kicked' || me.status === 'banned' || me.status === 'pending'
    if (out && this.live) { this.voice?.stop(); this.voice = undefined; this.live.leave(); this.live = undefined; this.meet([]) }
    if (out) { this.riding?.drop(); document.exitPointerLock?.(); this.water?.dispose(); this.water = undefined }
    const back = !out && this.ui.phase === 'removed'
    this.set({ me, ...(out ? { phase: 'removed' as Phase, panel: null } : {}) })
    if (this.campus) for (const k of ['library', 'gym', 'auditorium'] as const) { const open = me.level >= places.find((p) => p.id === k)!.level; this.campus.doors[k].forEach((b) => (b.open = open)); this.doors[k].visible = !open }
    if (back) void this.play(me)
  }
  private pulsing = false
  /** Reports position and activity. The server works out every reward itself. */
  async pulse() {
    if (this.pulsing) return
    this.pulsing = true
    this.lastBeat = performance.now()
    const partners = this.activity ? [...this.peers.values()].filter((o) => o.peer.activity === (this.activity === 'spot' ? 'weights' : this.activity) && o.pos.distanceTo(this.pos) < (this.activity === 'cricket' ? 25 : 15)).map((o) => o.peer.id).slice(0, 6) : []
    const inputs = this.inputs
    this.inputs = 0
    try { this.take(await this.opt.backend.beat({ x: this.pos.x, z: this.pos.z, activity: this.activity, inputs, ...(partners.length ? { partners } : {}) })); this.sentAt = Date.now() }
    catch (e) { this.say((e as Error).message) }
    this.pulsing = false
    if (!this.explore.saved) void this.explore.save()
  }

  // ---------------------------------------------------------------- Other players
  private meet(list: Peer[]) {
    const seen = new Set<string>()
    for (const p of list) {
      if (![p.x, p.y, p.z, p.yaw].every(Number.isFinite)) continue
      seen.add(p.id)
      const o = this.peers.get(p.id)
      const spot = { t: p.t, x: p.x, y: clamp(p.y, -5, 30), z: p.z, yaw: p.yaw, moving: p.anim === 'walk' || p.anim === 'run' || (p.anim === 'ride' && !!o && Math.hypot(p.x - o.peer.x, p.z - o.peer.z) > 0.05) }
      if (o && modelOf(o.peer.character) === modelOf(p.character)) {
        // Someone changed their clothes
        if (o.person && !sameLook(o.peer.character, p.character)) void this.people.wear(o.person, p.character as Look)
        o.peer = p; o.track.push(spot); continue
      }
      if (o) { this.riding.gone(p.id); o.person?.dispose(); o.bar?.removeFromParent() }
      const slot = { peer: p, track: new Track() } as Other
      slot.track.push(spot)
      this.peers.set(p.id, slot)
      void this.people.make(modelOf(p.character), slot.peer.character as Look).then((person) => {
        if (this.peers.get(p.id) !== slot) return
        slot.pos = new THREE.Vector3(p.x, p.y, p.z); slot.yaw = p.yaw; slot.phase = 0; slot.tag = tag(String(p.name).slice(0, 24))
        this.note_(`${String(p.name).slice(0, 24)} is on campus`); this.ambience.arrive(slot.pos)
        person.root.add(slot.tag); person.root.position.copy(slot.pos); this.scene.add(person.root); slot.person = person
      })
    }
    for (const [id, o] of this.peers) if (!seen.has(id)) { if (o.person) this.note_(`${String(o.peer.name).slice(0, 24)} left the campus`); this.riding.gone(id); o.person?.dispose(); o.bar?.removeFromParent(); this.peers.delete(id) }
    this.set({ players: this.peers.size + 1 })
  }
  private hear(e: LiveEvent & { from?: string }) {
    if (e.type === 'paint') { if (!this.paintDue.has(e.wall)) this.paintDue.set(e.wall, performance.now() + 4000); return }
    if (e.type === 'greet') return this.greeted(e)
    if (e.type === 'chat') { if (e.from && this.blocked.has(e.from)) return; const who = this.peers.get(e.from ?? '')?.peer.name ?? 'Player'; this.set({ chat: [...this.ui.chat, { from: String(who).slice(0, 24), text: String(e.text).slice(0, 120) }].slice(-5) }); return }
    if (![e.x, e.y, e.z, e.vx, e.vy, e.vz].every((v) => Number.isFinite(v) && Math.abs(v) < 500)) return
    if (e.sport === 'cricket') this.bat.receive(e)
    else if (e.sport === 'badminton') this.shuttle.receive(e)
    else if (e.sport === 'football') this.foot.receive(e)
    else if (e.sport === 'basketball') {
      this.hoop.cancelAttempt()
      if (!e.vx && !e.vy && !e.vz) { this.hoop.ball.held = true; this.heldRemote = performance.now(); this.hoop.ball.p.set(e.x, e.y, e.z); this.mineBall = false }
      else { this.hoop.ball.set(e); this.heldRemote = 0; this.mineBall = false }
    }
  }
  nameOf(id: string) { return String(this.peers.get(id)?.peer.name ?? 'Player').slice(0, 24) }
  /** Everyone else on campus and how far away they are. */
  around() { return [...this.peers.values()].map((o) => ({ id: o.peer.id, name: this.nameOf(o.peer.id), metres: Math.hypot(o.peer.x - this.pos.x, o.peer.z - this.pos.z) })) }
  private mineBall = false
  chat(text: string) { const t = text.trim().slice(0, 120); if (!t) return; this.live?.event({ type: 'chat', text: t }); this.set({ chat: [...this.ui.chat, { from: 'You', text: t }].slice(-5) }) }
  private pass(m?: BallMsg) { if (m) { this.lastBall = performance.now(); this.live?.event({ type: 'ball', ...m }) } }
  private human(a: Activity) { return [...this.peers.values()].filter((o) => o.pos && o.peer.activity === a && o.pos.distanceTo(this.pos) < 60) }

  // ---------------------------------------------------------------- Input
  private listen() {
    const el = this.renderer.domElement, on = <K extends keyof WindowEventMap>(t: EventTarget, k: K | string, f: (e: never) => void) => { t.addEventListener(k, f as EventListener); this.stop.push(() => t.removeEventListener(k, f as EventListener)) }
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? '') || this.ui.phase !== 'play') return
      // These panels hold forms, so they take every key themselves and ask before closing
      if (this.ui.panel === 'pause' || this.ui.panel === 'water' || this.ui.panel === 'club' || this.ui.panel === 'news' || this.ui.panel === 'people') return
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
      if (e.repeat) return
      this.sound.start(); this.keys.add(e.code); this.inputs++; this.press(e.code)
    })
    on(window, 'keyup', (e: KeyboardEvent) => this.keys.delete(e.code))
    on(window, 'blur', () => { this.keys.clear(); this.mouse.down = false; if (this.water) this.water.trigger = false; this.cancelShot() })
    on(window, 'resize', () => this.resize())
    on(el, 'webglcontextrestored', () => this.day.refresh())
    on(document, 'pointerlockchange', () => {
      const locked = document.pointerLockElement === el
      this.set({ locked })
      // While the mouse is captured, browsers use Escape to let go of it and don't report the key
      if (!locked && document.hasFocus() && this.ui.phase === 'play' && !this.ui.panel && !this.ui.paint && !this.water?.on) this.open('pause')
    })
    // Closing the tab or switching away saves right then
    on(document, 'visibilitychange', () => { if (document.hidden && this.ui.phase === 'play') void this.pulse() })
    on(window, 'pointerdown', (e: PointerEvent) => { if (e.pointerType === 'touch') this.touchedAt = performance.now() })
    on(el, 'pointerdown', (e: PointerEvent) => {
      if (this.ui.phase !== 'play') return
      this.sound.start(); this.inputs++; this.mouse.down = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY
      if (this.water?.on) { if (e.pointerType === 'touch') return; if (document.pointerLockElement !== el) { try { void Promise.resolve(el.requestPointerLock()).catch(() => {}) } catch { /* dragging still works */ } } if (e.button === 0) this.water.trigger = true; return }
      if (this.ui.paint) { this.point(e); this.spray(true); return }
      // In the workshop, dragging turns the cycle
      if (this.ui.panel === 'cycle') return
      if (this.ui.panel) { this.open(null); return }
      if (e.pointerType === 'touch') return
      if (document.pointerLockElement !== el) { try { void Promise.resolve(el.requestPointerLock()).catch(() => {}) } catch { /* dragging still works */ } if (!this.activity) return }
      if (e.button === 0) this.action(true)
    })
    on(window, 'pointerup', (e: PointerEvent) => { if (!this.mouse.down) return; this.mouse.down = false; this.stroke = null; if (this.water?.on) { if (e.pointerType !== 'touch') this.water.trigger = false; return } if (!this.ui.paint && e.pointerType !== 'touch') this.action(false) })
    on(window, 'pointermove', (e: PointerEvent) => {
      if (this.ui.phase !== 'play') return
      if (this.ui.paint) { this.point(e); if (this.mouse.down) this.spray(false); return }
      const locked = document.pointerLockElement === el
      if (!locked && e.pointerType === 'touch' && e.target !== el) return
      if (!locked && !this.mouse.down) return
      const dx = locked ? e.movementX : e.clientX - this.mouse.x, dy = locked ? e.movementY : e.clientY - this.mouse.y
      this.mouse.x = e.clientX; this.mouse.y = e.clientY
      // Browsers sometimes report one huge jump while the mouse is captured. Leave out a move that dwarfs the one before it
      const jump = Math.hypot(dx, dy), was = this.swing
      this.swing = jump
      if (jump > 300 || (locked && jump > 90 && jump > was * 8 + 40)) return
      if ((this.looked += Math.abs(dx) + Math.abs(dy)) > 80) { this.looked = 0; this.inputs++ }
      if (this.water?.on) return this.water.aim(dx, dy)
      if (!this.ui.looked) this.set({ looked: true })
      this.look.yaw -= dx * 0.0024; this.look.pitch = clamp(this.look.pitch - dy * 0.002, -1.1, 1.36)
    })
    on(el, 'wheel', (e: WheelEvent) => { e.preventDefault(); this.look.dist = clamp(this.look.dist + e.deltaY * 0.003, 1.6, 9) })
    on(el, 'contextmenu', (e: Event) => e.preventDefault())
  }
  private press(k: string) {
    if (this.water?.on) { if (k === 'Space') this.water.jump(); else if (k === 'KeyM') this.set({ sound: this.sound.toggle() }); return }
    if (this.water?.ui.invite && !this.ui.panel && (k === 'KeyY' || k === 'KeyX')) return this.water.answer(k === 'KeyY')
    if (k === 'Tab') return this.open(this.ui.panel === 'board' ? null : 'board')
    if (k === 'KeyJ') return this.open(this.ui.panel === 'jobs' ? null : 'jobs')
    if (k === 'KeyL') return this.ui.panel === 'look' ? void (this.tryLook(tidyLook(this.ui.me?.character)), this.open(null)) : this.open('look')
    if (k === 'KeyN') return this.open(this.ui.panel === 'news' ? null : 'news')
    if (k === 'KeyP') return this.showPeople()
    if (k === 'KeyT' || k === 'Enter') return this.open('chat')
    if (k === 'KeyK' && this.voice?.ui.ready) return this.open(this.ui.panel === 'voice' ? null : 'voice')
    if (k === 'KeyH') return this.open(this.ui.panel === 'help' ? null : 'help')
    if (k === 'KeyU') return this.open(this.ui.panel === 'level' ? null : 'level')
    if (k === 'Escape') { if (this.ui.paint) this.endPaint(); else this.open(this.ui.panel ? null : 'pause'); return }
    if (this.ui.panel) return
    if (this.riding.now && this.riding.press(k)) return
    if (k === 'KeyE') this.tapped = true
    if (k === 'KeyM') { this.hush(); return this.say(this.ui.sound ? 'Sound on' : 'Sound off', 1500) }
    if (k === 'KeyQ') return this.leave()
    if (k === 'KeyR' && this.activity === 'cricket') { this.bat.role = this.bat.role === 'bat' ? 'bowl' : 'bat'; this.stand(); return }
    if (k === 'KeyF') return this.meetUp()
    if (k === 'KeyG') return this.act('wave')
    if (k === 'KeyV') return this.voice?.toggle()
    if (k === 'KeyY') return this.voice?.answer(true)
    if (k === 'KeyB' && !this.activity && !this.riding.now) return this.open(this.ui.panel === 'moves' ? null : 'moves')
    if (/^Digit[1-6]$/.test(k)) return this.act(moves[Number(k[5]) - 1].id)
    if (k === 'Space') {
      if (this.beat || (this.activity && this.activity !== 'basketball' && this.activity !== 'football')) this.action(true)
      else if (!this.air && !this.seated) { this.vy = 4.3; this.air = true }
    }
  }
  /** Greets whoever stands beside the player. Campus people join in at once; players are asked first. */
  greet(id: Anim) {
    const b = this.beside, g = greets.find((q) => q.id === id)
    this.open(null)
    if (!b) return this.say('Nobody is close enough')
    if (!g) {
      this.act(id); this.meeting = this.emote ? { who: b.person, npc: b.npc, at: this.pos.clone(), to: b.person.root.position.clone(), start: 0, side: 0 } : undefined
      if (b.npc) this.answer(b.npc, id, 3200)
      return
    }
    if (!b.npc) {
      this.asked = { to: b.id, act: g.id, until: performance.now() + 9000 }
      this.live?.event({ type: 'greet', to: b.id, act: g.id, ok: false })
      return this.say(`Waiting for ${b.name} to accept`)
    }
    if (b.npc.anim === 'sit' || b.npc.anim === 'lift') { this.act('wave'); return this.say(`${b.name}: Let me stay here, but hello!`) }
    this.answer(b.npc, g.id, g.ms); this.together(b.person, g.id, true, b.npc)
  }
  private answer(n: Npc, id: Anim, ms: number) {
    this.say(`${n.name}: ${HELLOS[Math.floor(Math.random() * HELLOS.length)]}`)
    n.turn = Math.atan2(this.pos.x - n.p.root.position.x, this.pos.z - n.p.root.position.z)
    if (n.anim !== 'sit' && n.anim !== 'lift') n.act = { anim: id === 'talk' ? 'talk' : id, until: performance.now() + ms }
  }
  /** Starts something for two. One steps up to the other, both turn to face, and then it begins. */
  private together(who: Person, id: Greet, step: boolean, npc?: Npc, other?: Other) {
    const p = who.root.position, dx = p.x - this.pos.x, dz = p.z - this.pos.z, d = Math.max(0.1, Math.hypot(dx, dz)), gap = GAP[id], now = performance.now()
    const start = now + 450 + clamp((Math.abs(d - gap) / 1.7) * 1000, 0, 1500), go = 1 - gap / d
    this.emote = { anim: id, until: start + greets.find((q) => q.id === id)!.ms }
    if (npc?.act) npc.act = { anim: id, until: this.emote.until }
    const at = this.pos.clone(), to = p.clone()
    if (step) { at.x += dx * go; at.z += dz * go } else { to.x -= dx * go; to.z -= dz * go }
    // The camera swings round to the side it is nearer to, so the hands can be seen
    this.meeting = { who, npc, other, act: id, at, to, start, side: turn(Math.atan2(dx, dz), this.look.yaw) < 0 ? -1.05 : 1.05 }
  }
  /** Forgets an offer once it runs out, either person walks off or the player starts something else. */
  private stale() {
    const o = this.offer, who = o && this.peers.get(o.from)
    if (o && (!who?.person || performance.now() > o.until || who.pos.distanceTo(this.pos) > 4 || this.activity || this.beat || this.seated || this.ride || this.riding.now)) this.offer = undefined
  }
  /** F: says yes to an offer, or opens the list for the person beside the player. */
  private meetUp() {
    this.stale()
    const o = this.offer, who = o && this.peers.get(o.from)
    if (o && who?.person && performance.now() < o.until) {
      this.offer = undefined
      this.live?.event({ type: 'greet', to: o.from, act: o.act, ok: true })
      return this.together(who.person, o.act, true, undefined, who)
    }
    if (this.beside) this.open('person')
  }
  private greeted(e: { from?: string; to: string; act: Greet; ok: boolean }) {
    const who = this.peers.get(e.from ?? ''), g = greets.find((q) => q.id === e.act), me = this.ui.me
    if (!who?.person || !g || !me || e.to !== me.id || this.blocked.has(e.from!) || who.pos.distanceTo(this.pos) > 4) return
    if (this.activity || this.beat || this.seated || this.ride || this.riding.now) return
    if (!e.ok) { this.offer = { from: e.from!, act: g.id, until: performance.now() + 8000 }; return }
    if (this.asked?.to !== e.from || this.asked!.act !== e.act || performance.now() > this.asked!.until) return
    this.asked = undefined; this.together(who.person, g.id, false, undefined, who)
  }
  /** The closest person within reach, whether a player or someone who belongs to the campus. */
  private look4() {
    let best: Game['beside'], d = 2.1
    if (!this.activity && !this.beat && !this.seated && !this.ride && !this.riding.now && !this.floor)
      for (const n of this.npcs) { const q = n.p.root.position, r = Math.hypot(q.x - this.pos.x, q.z - this.pos.z); if (n.p.root.visible && r < d && Math.abs(q.y - this.pos.y) < 1.2) { d = r; best = { id: '', name: n.name, person: n.p, npc: n } } }
    if (!this.activity && !this.beat && !this.seated && !this.ride && !this.riding.now)
      for (const o of this.peers.values()) if (o.person && !this.blocked.has(o.peer.id)) { const r = o.pos.distanceTo(this.pos); if (r < d + 0.4) { d = r; best = { id: o.peer.id, name: String(o.peer.name).slice(0, 24), person: o.person } } }
    if (!this.ui.panel) this.beside = best
    this.stale()
    const from = this.offer && this.peers.get(this.offer.from)?.peer.name
    return from ? `${String(from).slice(0, 24)} ${greets.find((g) => g.id === this.offer!.act)!.ask}` : best ? `Greet ${best.name}` : ''
  }
  /** Hands meet for everyone in view who is shaking hands or giving a high five. */
  private hands() {
    const all: Person[] = [...(this.hero ? [this.hero] : []), ...[...this.peers.values()].flatMap((o) => (o.person ? [o.person] : [])), ...this.npcs.map((n) => n.p)].filter((p) => PAIRED.has(p.anim))
    for (const p of all) { let mate: Person | undefined, d = 1.7; for (const q of all) { const r = q === p ? 9 : q.root.position.distanceTo(p.root.position); if (q.anim === p.anim && r < d) { d = r; mate = q } } if (mate && Math.abs(mate.clock - p.clock) < 1) mate.clock = p.clock = Math.min(mate.clock, p.clock); p.greet(mate) }
    for (const p of this.greeting) if (!PAIRED.has(p.anim)) p.part()
    this.greeting = all
  }
  private greeting: Person[] = []

  // ---------------------------------------------------------------- Lifts
  /** The block the player is in, if it has a lift. */
  get lift() { const id = this.here.id; return liftAt(id) ? id : undefined }
  level() { return this.floor }
  goTo(floor: number) {
    const block = this.lift
    this.open(null)
    if (!block || floor === this.floor || this.ride) return
    this.ride = { t: 0, from: this.floor, to: clamp(floor, 0, 4), block, moved: false }
    this.emote = null; this.vel.set(0, 0, 0); this.sound.ding()
  }
  /** In through the doors, up or down, and out again. */
  private lifting(dt: number) {
    const r = this.ride!, l = liftAt(r.block)!, gap = 1.1 + Math.abs(r.to - r.from) * 0.4
    r.t += dt; this.inputs = Math.max(this.inputs, 1)
    if (!r.moved && r.t > 2.2) { r.moved = true; this.floor = r.to; this.tread = -1 }
    const back = r.t - 2.2 - gap, go = !r.moved ? THREE.MathUtils.smoothstep(r.t, 0.7, 1.7) : 1 - THREE.MathUtils.smoothstep(back, 0.6, 1.6), z = l.z + 0.95 - go * 1.75
    const speed = Math.abs(z - this.pos.z) / Math.max(dt, 0.001)
    this.pos.set(l.x, this.floor * STOREY, z); this.yaw = this.look.yaw = !r.moved && r.t < 1.75 ? Math.PI : 0
    if (r.moved && back - dt < 0 && back >= 0) this.sound.ding()
    this.doorsTo(r.block, this.floor, !r.moved ? THREE.MathUtils.smoothstep(r.t, 0, 0.6) - THREE.MathUtils.smoothstep(r.t, 1.7, 2.2) : THREE.MathUtils.smoothstep(back, 0, 0.6) - THREE.MathUtils.smoothstep(back, 1.8, 2.4))
    if (back > 1.65) { this.pos.z = l.z + 0.95; this.look.yaw = this.yaw = 0; this.look.pitch = -0.08; this.cam = 1.2 }
    if (back > 2.4) this.ride = undefined
    return speed
  }
  // ---------------------------------------------------------------- Classroom doors
  private entering?: { t: number; door: (typeof classDoors)[number]; inward: boolean }
  private leaves = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 2.26, 0.64).translate(0, 0, 0.32), new THREE.MeshStandardMaterial({ color: 0x6a3b2a, roughness: 0.5 }), classDoors.length * 2)
  private swingDoor(k: number, open: number) {
    const d = classDoors[k], m = new THREE.Matrix4(), turnBy = new THREE.Matrix4()
    for (const s of [0, 1]) {
      // Each leaf hangs on its own post and swings into the room
      const side = s ? 1 : -1
      m.makeTranslation(d.x, 1.14, d.z + side * 0.65).multiply(turnBy.makeRotationY((s ? Math.PI : 0) - side * open * 1.7))
      this.leaves.setMatrixAt(k * 2 + s, m)
    }
    this.leaves.instanceMatrix.needsUpdate = true
  }
  enterClass(k: number, inward: boolean) {
    if (this.entering || this.activity || this.seated) return
    const door = classDoors[k]
    this.entering = { t: 0, door, inward }
    this.emote = null; this.vel.set(0, 0, 0); this.sound.ding()
    this.set({ entering: inward ? door.name : 'Corridor' })
  }
  private walkIn(dt: number) {
    const e = this.entering!, k = classDoors.indexOf(e.door), ss = THREE.MathUtils.smoothstep
    e.t += dt; this.inputs = Math.max(this.inputs, 1)
    const go = ss(e.t, 0.5, 2.1), from = e.door.x + (e.inward ? 1.15 : -1.3), to = e.door.x + (e.inward ? -2.3 : 1.25), x = from + (to - from) * go
    const speed = Math.abs(x - this.pos.x) / Math.max(dt, 0.001), yaw = e.inward ? -Math.PI / 2 : Math.PI / 2
    this.pos.set(x, 0, e.door.z); this.yaw = this.look.yaw = yaw; this.look.pitch = -0.08
    this.swingDoor(k, ss(e.t, 0, 0.55) - ss(e.t, 2.05, 2.6))
    if (e.t > 2.7) {
      // Inside, turn to the board. Outside, stay facing the way out
      if (e.inward) { const block = places.find((p) => p.id === e.door.block)!.rect; this.yaw = this.look.yaw = e.door.z > (block[2] + block[3]) / 2 ? 0 : Math.PI; this.cam = 1.4 }
      this.entering = undefined; this.swingDoor(k, 0); this.set({ entering: '' }) }
    return speed
  }

  // ---------------------------------------------------------------- Remembrance garden
  private markWall = new MarkWall()
  private marksAt = 0
  marks: Mark[] = []
  private async readMarks() {
    this.marksAt = performance.now() + 30000
    try { this.marks = await this.opt.backend.marks(); this.markWall.show(this.marks) } catch { this.marksAt = performance.now() + 8000 }
  }
  async leaveMark(text: string, color: string) {
    await this.opt.backend.leaveMark({ text, color })
    await this.readMarks()
    this.open(null)
    this.say('Your name is on the wall now. It stays for good', 6000)
  }

  // ---------------------------------------------------------------- Changing how you look
  private style: Look = {}
  /** Tries a look on without saving it. */
  async tryLook(look: Look) {
    this.style = look
    const model = modelOf(look)
    if (!this.hero || this.hero.id !== model) await this.dress(model)
    else await this.people.wear(this.hero, look)
  }
  async saveLook(look: Look) {
    const me = await this.opt.backend.setLook(look as never)
    this.take(me)
    await this.tryLook(me.character as Look)
    this.open(null)
  }
  private liftDoors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.66, 2.16, 0.03), new THREE.MeshStandardMaterial({ color: 0xb9c0c6, metalness: 0.8, roughness: 0.35 }), 30)
  private doorsTo(block: string, floor: number, open: number) {
    const w = wings.findIndex((q) => q.id === block), l = liftAt(block)!, m = new THREE.Matrix4()
    for (const s of [0, 1]) this.liftDoors.setMatrixAt((w * 5 + floor) * 2 + s, m.makeTranslation(l.x + (s ? 1 : -1) * (0.325 + open * 0.6), floor * STOREY + 1.1, l.z - 0.14))
    this.liftDoors.instanceMatrix.needsUpdate = true
  }

  /** Plays a gesture until it ends or the player walks off. */
  act(id: Anim) {
    const m = moves.find((q) => q.id === id)
    if (!m || this.riding.now || this.activity || this.beat || this.seated || this.air || this.ui.phase !== 'play') return
    this.meeting = undefined
    this.emote = { anim: id, until: performance.now() + m.ms }
  }
  /** Turns every sound on or off, voices too. */
  hush() { this.set({ sound: this.sound.toggle() }); this.voice?.silence(!this.ui.sound) }
  visit(club: string) { this.club = club; this.open('club') }
  /** Opens the list of people, or one player's profile. */
  showPeople(id = '') { this.met = id; this.open('people') }
  open(panel: Panel) { if (panel) this.cancelShot(); if (panel === 'look' && this.riding.now) return this.say('Get off the cycle first', 2000); if (this.ui.panel === 'look' && panel !== 'look') void this.tryLook(tidyLook(this.ui.me?.character)); if (this.ui.panel === 'water' && panel !== 'water') this.water?.closed(); if (!panel && (this.ui.panel === 'news' || this.ui.panel === 'people')) this.newsAt = 0; if (panel) document.exitPointerLock?.(); this.keys.clear(); this.set({ panel }) }
  /** The left mouse button, or Space, for whatever the player is doing. */
  private action(down: boolean) {
    if (this.beat) { if (down) this.tap(); return }
    if (this.activity === 'basketball') {
      const h = this.hoop
      if (down && !h.charging && h.ball.held && this.mineBall) {
        if (Math.abs(this.pos.x - court.x) >= court.w / 2 || Math.abs(this.pos.z - court.z) >= court.l / 2) { h.note = 'Step inside the court'; return }
        h.charging = true; h.charge = 0
      } else if (!down && h.charging) {
        this.pass(h.shoot(this.pos, this.look.yaw, this.skill())); this.mineBall = false
      }
    } else if (this.activity === 'cricket') {
      if (this.bat.role === 'bat') { if (down) this.bat.hit() }
      else if (down) { this.bat.charging = true; this.bat.charge = 0 }
      else if (this.bat.charging) { this.bat.charging = false; this.pass(this.bat.deliver(12 + this.bat.charge * 11, this.steer())); this.bat.charge = 0 }
    } else if (this.activity === 'football') {
      if (down) this.foot.beginCharge(this.pos)
      else if (this.foot.charging) {
        const shot = this.foot.kick(this.pos, this.look.yaw, this.look.pitch)
        if (shot) { this.pass(shot); this.kicked = 0.25; this.sound.bounce(2) }
      }
    } else if (this.activity === 'badminton' && down) this.pass(this.shuttle.hit(this.pos, this.steer(), this.keys.has('KeyS') ? 0.05 : this.keys.has('KeyW') ? 1 : 0.6))
  }
  private skill() { return this.ui.me?.stats.agility ?? 0 }
  private steer() { if (Math.abs(this.stick.x) > 0.4) return -Math.sign(this.stick.x); return (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) }

  // ---------------------------------------------------------------- Things to do
  private acts(): Act[] {
    const a: Act[] = [], me = this.ui.me
    if (!me || this.activity || this.seated || this.ride || this.entering || this.riding.now) return a
    const g = gallery(this.here.id)
    if (g) {
      if (this.floor < 4) a.push({ x: g.up[0], z: g.up[1], r: 1.7, text: `Take the stairs up to floor ${this.floor + 1}`, run: () => this.climb(1) })
      if (this.floor > 0) a.push({ x: g.down[0], z: g.down[1], r: 1.7, text: this.floor > 1 ? `Take the stairs down to floor ${this.floor - 1}` : 'Take the stairs down to the ground floor', run: () => this.climb(-1) })
    }
    if (g) { const l = liftAt(this.here.id)!; a.push({ x: l.x, z: l.z + 0.8, r: 1.15, text: 'Use the lift', run: () => this.open('lift') }) }
    if (this.floor) return a
    if (this.upstairs) { this.hallActs(a); this.jobActs(a); return a }
    a.push(...this.riding.acts())
    const back = this.climber.back
    if (back && inside(parkourRect, this.pos.x, this.pos.z) && this.pos.y < floorAt(this.pos.x, this.pos.z) + 0.15) a.push({ x: this.pos.x, z: this.pos.z, r: 1, text: 'Climb back to your checkpoint', run: () => { this.pos.set(back.x, back.top, back.z); this.vel.set(0, 0, 0); this.air = false; this.vy = 0 } })
    for (const [id, x, z] of [['library', -51, frontD + 0.6], ['gym', (gym[0] + gym[1]) / 2, frontK + 0.8], ['auditorium', towerDoor.x, frontD + 0.6]] as const) {
      const need = places.find((p) => p.id === id)!
      if (me.level < need.level) a.push({ x, z, r: 3, text: `The ${id} opens at level ${need.level}. You are level ${me.level}`, run: () => this.say('Do chores, sport and classes to level up'), blocked: true })
    }
    for (const [k, d] of classDoors.entries()) {
      a.push({ x: d.x + 1.15, z: d.z, r: 1.3, text: `Enter ${d.name}`, run: () => this.enterClass(k, true) })
      a.push({ x: d.x - 1.3, z: d.z, r: 1.3, text: 'Leave the classroom', run: () => this.enterClass(k, false) })
    }
    if (!this.marks.some((m) => m.mine)) for (const w of markWalls) { const long = w.ry === 0, mid = w.panels * MARKS.panel / 2; a.push({ x: long ? w.x + mid : w.x - 2, z: long ? w.z + 2 : w.z + mid, r: mid, text: 'Leave your name on the wall', run: () => this.open('mark') }) }
    for (const s of stalls) a.push({ x: s.stand[0], z: s.stand[1], r: 1.7, text: `Visit ${s.name}`, run: () => this.visit(s.club) })
    const room = this.campus.members.list
    if (room && this.campus.members.near(this.pos) && !room.seats.some((s) => s.mine)) seats.forEach((s, k) => {
      if (room.seats.some((q) => q.seat === k)) return
      const spot = { x: s.x - 0.8, z: s.z, r: 0.8 }
      if (room.member) a.push({ ...spot, text: `Write your name on seat ${k + 1}`, run: () => { this.seat = k; this.open('seat') } })
      else a.push({ ...spot, text: 'Only approved members can write on a seat', run: () => this.say('Ask an admin to approve you as a CodeOHolics member'), blocked: true })
    })
    if (Math.abs(this.pos.x - court.x) <= court.w / 2 && Math.abs(this.pos.z - court.z) <= court.l / 2) a.push({ x: this.pos.x, z: this.pos.z, r: 1, text: 'Play basketball', run: () => this.start('basketball') })
    a.push({ x: pitch.x, z: pitch.z, r: 13, text: 'Play cricket', run: () => this.start('cricket') })
    for (const g of footballGoals) a.push({ x: g.x, z: this.foot.spot(g) + g.out * 2, r: 9, text: 'Play football', run: () => this.start('football') })
    a.push({ x: shuttleCourt.x, z: shuttleCourt.z, r: 7, text: 'Play badminton', run: () => this.start('badminton') })
    a.push({ x: -37, z: -225.8, r: 5.5, text: 'Order food', run: () => this.open('food') })
    for (const x of [-124, ...(this.opt.practice ? [] : [-120.5]), -117]) a.push({ x, z: -159.9, r: 1.6, text: 'Lift weights', run: () => this.rhythm('weights', new THREE.Vector3(x, 0, -159.9), Math.PI) })
    if (this.opt.practice) a.push({ x: -120.5, z: -161.4, r: 1.5, text: 'Spot Rahul (practice partner)', run: () => this.rhythm('spot', new THREE.Vector3(-120.5, 0, -161.3), 0, 'Rahul') })
    for (const o of this.peers.values()) if (o.pos && o.peer.activity === 'weights') a.push({ x: o.pos.x, z: o.pos.z, r: 2.6, text: `Spot ${o.peer.name}`, run: () => this.rhythm('spot', new THREE.Vector3(o.pos.x, 0, o.pos.z + (o.yaw > 1 ? 1.2 : -1.2)), o.yaw + Math.PI, String(o.peer.name)) })
    for (let q = 0; q < 4; q++) a.push({ x: -96 + q * 1.7, z: -165.8, r: 1.2, text: 'Run on the treadmill', run: () => this.rhythm('treadmill', new THREE.Vector3(-96 + q * 1.7, 0.2, -166.6), Math.PI) })
    for (const z of [-170.2, -174]) for (const x of [-66, -57, -46, -35.5]) a.push({ x, z, r: 2.3, text: 'Study here', run: () => this.rhythm('study', new THREE.Vector3(x + 0.4, PLINTH, z + 0.95), Math.PI) })
    for (const w of ['block-a', 'block-b', 'block-c'] as const) { const r = places.find((p) => p.id === w)!.rect; for (const [z2, dir] of [[r[2] + 0.3, 1], [r[3] - 0.3, -1]]) a.push({ x: 18, z: z2 + dir * (3.6 + 1.55 + 0.79), r: 4.5, text: 'Attend class', run: () => this.rhythm('class', new THREE.Vector3(17.2, 0, z2 + dir * (3.6 + 1.55 + 0.79)), dir > 0 ? Math.PI : 0) }) }
    for (const [x, z, r] of benchSeats.slice(2)) a.push({ x, z, r: 1.5, text: 'Sit down', run: () => { this.seated = { at: new THREE.Vector3(x, 0, z + 0.39), yaw: r } } })
    for (const w of paintWalls) { const nx = Math.sin(w.ry), nz = Math.cos(w.ry); a.push({ x: w.x + nx * 2.4, z: w.z + nz * 2.4, r: 5, text: `Paint on ${w.name}`, run: () => this.startPaint(w.id) }) }
    for (const [x, z, r] of noticeBoards) a.push({ x: x + Math.sin(r) * 1.2, z, r: 2.2, text: 'Read the notice board', run: () => this.open('news') })
    if (this.water) { const known = this.water.found; a.push({ x: tap.x + Math.sin(tap.ry) * 0.6, z: tap.z + Math.cos(tap.ry) * 0.6, r: 1, text: known ? 'Open the store room' : 'Turn the leaking tap', hold: known ? undefined : 1.4, run: () => this.water?.discover() }) }
    this.jobActs(a)
    return a
  }
  /** The nearest free seat, taken from the aisle. */
  private hallActs(a: Act[]) {
    const { x, z } = this.pos
    if (x > ROWS.x + 1 || x < ROWS.x - ROWS.n - 1) return
    const taken = [...this.peers.values()].filter((o) => o.pos && o.peer.anim === 'sit').map((o) => o.pos)
    let best: { at: THREE.Vector3; d: number } | undefined
    for (let r = 0; r < ROWS.n; r++) {
      const row = rowAt(r)
      if (Math.abs(row.x - x) > 2.2) continue
      for (const s of seatsAt) {
        const d = Math.hypot(row.x - x, s - z)
        if (d < 2.6 && (!best || d < best.d) && !taken.some((p) => Math.hypot(p.x - row.x, p.z - s) < 0.4)) best = { at: new THREE.Vector3(row.x, row.y, s), d }
      }
    }
    if (best) { const { at } = best; a.push({ x: at.x, z: at.z, r: 2.7, text: 'Take a seat', run: () => { this.seated = { at, yaw: Math.PI / 2, from: this.pos.clone() } } }) }
  }
  private jobActs(a: Act[]) {
    if (this.job) {
      const c = chores.find((q) => q.id === this.job!.id)!
      if (this.job.id === 'set-chairs' && !this.upstairs) return
      if (this.job.done.size === this.job.spots.length && !this.job.busy) a.push({ x: this.pos.x, z: this.pos.z, r: 1, text: 'Hand in the finished chore', run: () => void this.finishJob() })
      this.job.spots.forEach(([x, z], k) => { if (!this.job!.done.has(k)) a.push({ x, z, r: 2, text: c.verb, hold: STOOP.has(c.id) ? 1.6 : 4.2, run: () => this.didSpot(k) }) })
    }
  }
  /** Arrives at the other end of the landing, so a second press keeps climbing. */
  private climb(by: number) {
    const g = gallery(this.here.id)
    if (!g) return
    this.floor = clamp(this.floor + by, 0, 4)
    const at = by > 0 ? g.up : g.down
    this.pos.set(at[0], this.floor * STOREY, at[1]); this.vel.set(0, 0, 0); this.air = false; this.vy = 0
    this.look.yaw = this.yaw = by > 0 ? 0 : Math.PI
  }
  private start(sport: 'basketball' | 'cricket' | 'badminton' | 'football') {
    if (this.ui.me?.tired) this.say('You are too tired to earn from sport. Eat something or rest first')
    this.activity = sport
    if (sport === 'basketball') {
      const h = this.hoop
      h.cancelAttempt(); h.score = h.shots = h.makes = h.streak = 0
      h.note = 'Collect the ball'
      if (!this.heldRemote && !this.human('basketball').length) { h.ball.held = true; this.mineBall = true; h.note = 'Hold the left mouse button, release in green' }
    }
    if (sport === 'cricket') { const others = this.human('cricket'); this.bat.role = others.some((o) => o.pos.z > pitch.z) ? 'bowl' : 'bat'; this.bat.runs = this.bat.balls = this.bat.wickets = 0; this.stand() }
    if (sport === 'badminton') { const others = this.human('badminton'); this.shuttle.side = others.some((o) => o.pos.z > shuttleCourt.z) ? -1 : 1; this.shuttle.me = this.shuttle.them = 0; this.shuttle.ball.live = false; this.shuttle.note = 'Click to serve'; this.pos.set(shuttleCourt.x, 0, shuttleCourt.z + this.shuttle.side * 3.8); this.look.yaw = this.yaw = this.shuttle.side > 0 ? Math.PI : 0; this.look.pitch = -0.05 }
    if (sport === 'football') {
      const solo = !this.human('football').length, g = this.foot.start(this.pos.z, solo)
      const z = this.foot.spot(g) - g.out * 0.78
      this.pos.set(g.x, floorAt(g.x, z), z); this.vel.set(0, 0, 0)
      this.yaw = this.look.yaw = g.out > 0 ? 0 : Math.PI; this.look.pitch = 0.035
    }
    void this.pulse()
  }
  private stand() { this.pos.copy(this.bat.spot()); this.yaw = this.look.yaw = this.bat.role === 'bat' ? Math.PI : 0; this.look.pitch = -0.06 }
  private rhythm(activity: Activity, at: THREE.Vector3, yaw: number, partner?: string) {
    const k = { weights: ['Weights', 'Rep', 'Press Space in the green zone to lift', 0.62, 'lift'], treadmill: ['Treadmill', 'Stride', 'Press Space in the green zone to keep pace', 1.0, 'run'], spot: [`Spotting ${partner}`, 'Assist', 'Press Space in the green zone to help the lift', 0.62, 'work'], study: ['Studying', 'Page', 'Press Space in the green zone to turn the page', 0.34, 'sit'], class: ['In class', 'Note', 'Press Space in the green zone to take a note', 0.34, 'sit'] }[activity as 'weights']! as [string, string, string, number, Anim]
    if (this.ui.me?.tired && (activity === 'weights' || activity === 'treadmill')) this.say('You are too tired to gain from training. Eat something or rest first')
    this.activity = activity; this.pos.copy(at); this.yaw = yaw; this.look.yaw = yaw + 0.7
    this.beat = { activity, title: k[0], verb: k[1], help: k[2], tempo: k[3], anim: k[4], at, yaw, count: 0, value: 0, dir: 1, pulse: 0, pace: 0, partner }
    void this.pulse()
  }
  private note = ''
  private tap() {
    const b = this.beat!
    if (b.pulse > 0) return
    if (b.value > 0.62 && b.value < 0.86) { b.count++; b.pulse = 1; b.pace = Math.min(1, b.pace + 0.34); if (b.activity === 'weights' || b.activity === 'spot') this.sound.clank(); else this.sound.good(); this.note = `${b.verb} ${b.count}` } else { b.pace = Math.max(0, b.pace - 0.2); this.note = b.value <= 0.62 ? 'Too soon' : 'Too late' }
  }
  leave() {
    if (this.seated) { const s = this.seated; this.seated = undefined; if (s.from) this.pos.copy(s.from); else this.pos.set(s.at.x + Math.sin(s.yaw) * 0.8, 0, s.at.z + Math.cos(s.yaw) * 0.8); return }
    if (!this.activity) { if (this.job) { this.job = undefined; this.jobMarks.clear(); this.say('Chore dropped') } return }
    void this.pulse()
    const b = this.beat
    if (b) { const back = b.activity === 'treadmill' ? 1.4 : b.activity === 'study' ? 0.9 : b.activity === 'class' ? 0 : 1.4; this.pos.set(b.at.x + (b.activity === 'class' ? 2.7 : 0), 0, b.at.z + (b.activity === 'treadmill' || b.activity === 'study' ? back : b.activity === 'class' ? 0 : -back)) ; if (b.activity === 'study') this.pos.y = PLINTH }
    if (this.activity === 'basketball') {
      this.hoop.cancelAttempt()
      if (this.mineBall) {
        const b = this.hoop.ball
        const drop: BallMsg = { sport: 'basketball', x: b.p.x, y: b.p.y, z: b.p.z, vx: 0, vy: 1, vz: 0 }
        b.set(drop); this.pass(drop); this.mineBall = false
      }
    }
    if (this.activity === 'football') this.foot.leave()
    this.hoop.charging = this.bat.charging = false
    this.beat = undefined; this.activity = null; this.note = ''
    this.set({ sport: null })
  }
  async takeJob(id: Chore) {
    const c = chores.find((q) => q.id === id)!
    const shut = places.find((p) => p.level > (this.ui.me?.level ?? 1) && c.where.toLowerCase().startsWith(p.name.toLowerCase()))
    if (shut) return this.say(`The ${shut.name.toLowerCase()} opens at level ${shut.level}`)
    this.job = { id: c.id, spots: roundOf(c), done: new Set(), busy: false }
    this.mark()
    this.open(null)
    this.say(`${c.name}: follow the yellow markers on the map`, 5000)
  }
  private mark() {
    this.jobMarks.clear()
    if (!this.job) return
    this.job.spots.forEach(([x, z], k) => {
      if (this.job!.done.has(k)) return
      const g = new THREE.Group(), id = this.job!.id, y = id === 'set-chairs' ? hallFloor(x, z) : floorAt(x, z)
      const add = (geo: THREE.BufferGeometry, color: number, px: number, py: number, pz: number, r = 0) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8 })); m.position.set(px, py, pz); m.rotation.set(r, k * 2 + px * 9, r * 1.3); m.castShadow = true; g.add(m) }
      if (id === 'pick-litter') { add(new THREE.CylinderGeometry(0.035, 0.028, 0.1, 12), 0xf2f0ea, 0.1, 0.05, 0, 1.4); add(new THREE.IcosahedronGeometry(0.06, 0), 0xdad6c8, -0.15, 0.05, 0.12); add(new THREE.BoxGeometry(0.13, 0.01, 0.09), 0xc0392b, 0.02, 0.015, -0.2); add(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 12), 0x7fb8d0, 0.25, 0.035, 0.16, 1.57) }
      else if (id === 'sweep-corridor') for (let q = 0; q < 22; q++) add(new THREE.CircleGeometry(0.035 + (q % 3) * 0.012, 5), [0x8a6a35, 0xa88a48, 0x6d5a2c][q % 3], Math.sin(q * 2.4) * 0.1 * Math.sqrt(q), 0.03 + (q % 4) * 0.006, Math.cos(q * 2.4) * 0.1 * Math.sqrt(q), -1.5)
      else if (id === 'water-plants') { add(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 18), 0x4f8a5b, 0, 0.35, 0); add(new THREE.CylinderGeometry(0.015, 0.03, 0.3, 8), 0x4f8a5b, 0.22, 0.4, 0, 0.6) }
      else if (id === 'collect-balls') add(new THREE.SphereGeometry([0.12, 0.036, 0.11][k % 3], 20, 14), [0xc8642a, 0xb03030, 0xf0f0ea][k % 3], 0.1, 0.11, 0)
      else if (id === 'rack-weights') for (let q = 0; q < 2; q++) { add(new THREE.CylinderGeometry(0.17 - q * 0.04, 0.17 - q * 0.04, 0.045, 24), 0x23262a, 0.05, 0.03 + q * 0.05, 0); add(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 14), 0xb9c0c6, 0.05, 0.057 + q * 0.05, 0) }
      else if (id === 'pin-notices') { add(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 14), 0xf4f1e6, 0.1, 0.035, 0, 1.57); add(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 14), 0xf1d9a0, -0.05, 0.035, 0.08, 1.57) }
      else if (id === 'clear-tables') { add(new THREE.CylinderGeometry(0.13, 0.09, 0.02, 24), 0xe8e8e4, 0, 0.02, 0); add(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 14), 0x9a5b34, 0.2, 0.045, 0.05) }
      else if (id === 'arrange-books') for (let q = 0; q < 4; q++) add(new THREE.BoxGeometry(0.24, 0.045, 0.17), [0x7b2d26, 0x26466b, 0xd9b44a, 0x2f6b4f][q], 0, 0.03 + q * 0.047, 0)
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.56, 40), new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04
      g.add(ring); g.position.set(x, y + (id === 'water-plants' ? 0.1 : 0), z); this.jobMarks.add(g)
    })
  }
  /** The server's idea of where a player walked can trail by a second or two, so give it one more go. */
  private async sure<T>(f: () => Promise<T>): Promise<T> {
    try { return await f() } catch (e) {
      if ((e as Error).message !== 'You are not there yet') throw e
      await new Promise((ok) => setTimeout(ok, 2200))
      await this.pulse()
      return f()
    }
  }
  private async didSpot(k: number) {
    const j = this.job
    if (!j || j.busy) return
    if (!j.done.size) {
      j.busy = true
      try { await this.pulse(); await this.sure(() => this.opt.backend.startChore(j.id)) } catch (e) { return this.say((e as Error).message) } finally { j.busy = false }
    }
    j.done.add(k); this.mark()
    if (j.done.size === j.spots.length) await this.finishJob()
  }
  /** Keeps the chore until the server has paid for it, so a lost connection costs nothing. */
  private async finishJob() {
    const j = this.job
    if (!j || j.busy) return
    j.busy = true
    const c = chores.find((q) => q.id === j.id)!, before = this.ui.me!
    try {
      await this.pulse()
      const me = await this.sure(() => this.opt.backend.completeChore(j.id))
      if (this.job === j) { this.job = undefined; this.jobMarks.clear() }
      this.take(me); this.sound.good()
      if (me.level === before.level) this.say(`${c.name}: done. ${c.xp} XP and ${c.points} points`)
    } catch (e) { this.say(`${(e as Error).message.replace(/\.$/, '')}. Press E to try again, or Q to drop the chore`, 6000) }
    j.busy = false
  }
  /** The ball is this browser's, so the server only limits how often and how much a goal pays. */
  private async rewardGoal() {
    try {
      await this.pulse()
      this.take(await this.sure(() => this.opt.backend.scoreGoal()))
      this.ambience.celebrate(this.pos); this.say(`Goal! ${GOAL.tokens} tokens and ${GOAL.points} points`)
    } catch (e) { this.say((e as Error).message) }
  }
  async buy(id: Food) {
    try {
      await this.pulse()
      this.take(await this.sure(() => this.opt.backend.buyFood(id)))
      this.emote = { anim: 'drink', until: performance.now() + 4000 }
      this.say(`You had ${foods.find((f) => f.id === id)!.name.toLowerCase()}. Energy ${Math.round(this.ui.me!.energy)}`)
      this.open(null)
    } catch (e) { this.say((e as Error).message) }
  }

  // ---------------------------------------------------------------- Graffiti
  private startPaint(id: string) {
    const w = paintWalls.find((q) => q.id === id)!
    document.exitPointerLock?.()
    this.walls.draft = []
    this.set({ paint: { wall: id, name: w.name, color: '#d7263d', size: 0.035, strokes: 0 } })
  }
  brush(b: Partial<{ color: string; size: number }>) { if (this.ui.paint) this.set({ paint: { ...this.ui.paint, ...b } }) }
  private point(e: PointerEvent) { const r = this.renderer.domElement.getBoundingClientRect(); this.mouse.u = ((e.clientX - r.left) / r.width) * 2 - 1; this.mouse.v = 1 - ((e.clientY - r.top) / r.height) * 2 }
  private spray(begin: boolean) {
    const p = this.ui.paint!
    this.ray.setFromCamera(new THREE.Vector2(this.mouse.u, this.mouse.v), this.camera)
    const h = this.ray.intersectObject(this.walls.face(p.wall).mesh)[0]
    if (!h?.uv) { this.stroke = null; return }
    if (JSON.stringify(this.walls.draft).length > 7400) { this.stroke = null; return this.say('This drawing is full. Save it, then start another') }
    const at: [number, number] = [+h.uv.x.toFixed(3), +h.uv.y.toFixed(3)]
    if (begin || !this.stroke || this.stroke.points.length > 480) { this.stroke = { color: p.color, size: p.size, points: [at] }; this.walls.draft.push(this.stroke) }
    else { this.sound.spray(); const l = this.stroke.points.at(-1)!; if (Math.hypot(l[0] - at[0], (l[1] - at[1]) * 0.2) < 0.004) return; this.stroke.points.push(at) }
    this.walls.redraw(p.wall, true)
    if (begin) this.set({ paint: { ...p, strokes: this.walls.draft.length } })
  }
  undo() { const p = this.ui.paint; if (!p) return; this.walls.draft.pop(); this.walls.redraw(p.wall, true); this.set({ paint: { ...p, strokes: this.walls.draft.length } }) }
  async savePaint() {
    const p = this.ui.paint
    if (!p || !this.walls.draft.length) return this.endPaint()
    try {
      await this.pulse()
      await this.sure(() => this.opt.backend.paint(p.wall as never, { strokes: this.walls.draft }))
      this.walls.draft = []
      this.walls.show(p.wall, await this.opt.backend.graffiti(p.wall as never))
      this.live?.event({ type: 'paint', wall: p.wall as never })
      this.set({ paint: null }); this.resize(); this.say('Painted. The cleaners wipe it after 7 days')
    } catch (e) { this.say((e as Error).message) }
  }
  endPaint() { const p = this.ui.paint; if (!p) return; this.resize(); this.walls.draft = []; this.walls.redraw(p.wall); this.stroke = null; this.set({ paint: null }) }
  async report() {
    const p = this.ui.paint, list = this.walls.drawings.filter((d) => d.wall === p?.wall && !d.mine), last = list.at(-1)
    if (!p || !last) return this.say('There is no drawing by another player here')
    try { await this.opt.backend.reportGraffiti(last.id, 'Reported in the game'); this.say(`Reported the newest drawing, by ${last.by}. An admin will look at it`) } catch (e) { this.say((e as Error).message) }
  }

  // ---------------------------------------------------------------- Frame
  resize() { this.resized = true }
  /** Sizing the canvas wipes it, so this happens right before a frame is drawn and never shows an empty one. */
  private size() {
    this.resized = false
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.light ? 1 : 1.5) * QUALITY[this.tier].scale)
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h; this.camera.fov = w < h ? 68 : 55; this.camera.updateProjectionMatrix()
  }
  /** Never draws more than 60 times a second, and lowers sharpness before it lets the rate drop. */
  private loop = (t: number) => {
    if (this.dead) return
    this.raf = requestAnimationFrame(this.loop)
    if (t < this.due - 1.5) return
    this.due = Math.max(this.due + 1000 / 60, t - 8)
    const ms = Math.min(250, t - this.last || 16.7)
    this.last = t
    this.step(Math.min(0.05, ms / 1000), !this.covered)
    if (document.hidden) return
    this.slow += (Math.min(ms, 100) - this.slow) * 0.04
    this.judge(ms)
  }
  /** About every second: lowers the quality when many came late, and tries one level up again after a long smooth stretch. */
  private judge(ms: number) {
    this.counted++; this.span += Math.min(ms, 250)
    if (ms > 21) this.late++
    if (this.counted < 8 || (this.counted < 40 && this.span < 1500)) return
    const share = this.late / this.counted
    this.counted = this.late = this.span = 0
    if (share > 0.25 && this.tier < QUALITY.length - 1) {
      // Falling straight back means the higher level is too much here, so wait longer before the next try
      if (this.good < 4) this.patience = Math.min(400, this.patience * 2)
      this.good = 0
      this.tune(this.tier + (share > 0.7 ? 2 : 1))
    } else if (share > 0.05) this.good = Math.min(this.good, 4)
    else if (++this.good > this.patience && this.tier > (this.lite || this.light ? 1 : 0)) { this.good = 0; this.tune(this.tier - 1) }
  }
  /** Frames between redraws of the sun's shadows. */
  private get shade() { return this.light ? Math.max(4, QUALITY[this.tier].shade) : QUALITY[this.tier].shade }
  /** Saves, remembers the choice and reloads, because the trees and shadows are set up when drawing starts. */
  setGraphics(next: Graphics) {
    chooseGraphics(next)
    void this.save().catch(() => {}).then(() => location.reload())
  }
  private tune(tier: number) {
    this.tier = Math.min(QUALITY.length - 1, tier); this.ui.scale = QUALITY[this.tier].scale
    this.day.setShadow(QUALITY[this.tier].shadow); this.resize()
  }
  met = ''
  /** On-screen controls for phones. */
  readonly stick = { x: 0, y: 0 }
  hold(code: string, down: boolean) { if (this.ui.phase !== 'play') return; this.inputs++; if (code === 'Mouse') return this.action(down); if (down) { this.keys.add(code); this.press(code) } else this.keys.delete(code) }
  cancelShot() {
    if (this.hoop) { this.hoop.charging = false; this.hoop.charge = 0 }
    if (this.foot) { this.foot.charging = false; this.foot.charge = 0 }
  }
  /** Advances and draws one frame. Tests call this directly. */
  step(dt: number, draw = true) {
    this.frame++
    const phase = this.ui.phase, now = performance.now()
    if (this.water?.on) {
      if (this.riding.now) this.riding.drop()
      // The campus waits. The player still counts as here, standing where they left
      if (this.keys.size || this.water.trigger) this.inputs++
      if (now - this.lastBeat > 11000) void this.pulse()
      this.sound.frame(dt, true, 0); this.send(now)
      if (this.resized && draw) this.size()
      if (now > this.uiDue) { this.uiDue = now + 500; this.set({ fps: Math.min(60, Math.round(1000 / this.slow)), ...(now > this.toastUntil ? { toast: '' } : {}) }) }
      return this.water.step(dt, now, draw, this.frame % this.shade === 0)
    }
    wind.value += dt
    if (phase === 'play') this.move(dt)
    this.campus.members.update(dt, [this.pos, ...[...this.peers.values()].flatMap((o) => (o.pos ? [o.pos] : []))])
    this.npc(dt)
    this.hands()
    this.settle(dt)
    this.others(dt)
    this.riding.update(dt)
    this.play2(dt)
    this.basketNet?.update(dt)
    this.goalNet?.update(dt)
    if (phase === 'play' && !this.ui.panel && this.activity === 'basketball' && this.hoop.charging) {
      this.shotGuide.update(this.hoop.previewShot(this.pos, this.look.yaw, this.skill()), this.hoop.ball)
    } else if (phase === 'play' && !this.ui.panel && this.activity === 'football' && this.foot.charging) {
      this.shotGuide.update(this.foot.previewShot(this.pos, this.look.yaw, this.look.pitch), this.foot.ball)
    } else {
      this.shotGuide.dots.visible = false
    }
    this.view(dt)
    const focus = phase === 'play' || phase === 'pick' ? (phase === 'play' ? this.pos : new THREE.Vector3(5, 0, -71)) : this.camera.position
    const at = this.here, room = phase === 'play' && this.indoors(at.id)
    this.day.update(dt, this.now(), focus, room, phase === 'play' ? this.hourOverride : this.hourOverride ?? (phase === 'pick' ? 9.2 : 16.9))
    this.nights.frame(this.now(), this.day.hour, this.camera.position, this.renderer.domElement.height, this.day.fill, phase !== 'play' || this.hourOverride !== undefined, this.sound, room)
    // A short word just before the crackers, once a night
    const late = sinceMidnight(this.now()), soon = late > -9 && late < 0
    if (soon && !this.told && phase === 'play') this.say('Midnight crackers are about to start. Look up over the ground.', 7000)
    this.told = soon
    this.ambience.update(dt, wind.value, phase === 'play' ? this.pos : focus, this.day.night, !room)
    this.screen.update(wind.value)
    this.camera.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(this.whole.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    this.flora.update(focus, QUALITY[this.tier].reach, this.frustum)
    for (const i of this.campus.interiors) { const see = inside(i.rect, this.camera.position.x, this.camera.position.z, 34) && this.camera.position.y > i.above && !(i.zone === 'library' && this.upstairs); for (const m of i.mesh) m.visible = see }
    this.renderer.shadowMap.needsUpdate = this.frame % this.shade === 0
    if (phase === 'play') {
      this.sound.frame(dt, room, this.day.night); if (!this.floor) this.water?.leak(this.pos, now)
      if (now > this.newsAt) void this.readNews()
      if (now - this.lastBeat > 11000 || (at.id !== this.lastPlace && now - this.lastBeat > 1500)) { this.lastPlace = at.id; void this.pulse() }
      this.send(now)
      this.chart()
      if (now > this.seatAt && this.campus.members.near(this.pos)) void this.readSeats()
      if (now > this.marksAt && at.id === 'garden') void this.readMarks()
      for (const [w, due] of this.paintDue) if (now > due) { this.paintDue.delete(w); void this.fetchWall(w) }
      // One wall every 15 seconds, in turn, in case the news of a drawing got lost
      if (now > this.wallAt) { this.wallAt = now + 15000; const next = paintWalls.map((w) => w.id).sort((a, b) => (this.walled.get(a) ?? 0) - (this.walled.get(b) ?? 0))[0]; void this.fetchWall(next) }
    }
    if (now > this.uiDue) { this.uiDue = now + (this.hoop.charging || this.foot.charging ? 33 : 90); this.hud(at.id, at.name, now); this.speakers() }
    if (!draw) return
    if (this.resized) this.size()
    this.crowd()
    this.renderer.render(this.scene, this.camera)
  }
  /** Tells voice how far everyone is, and turns the name of whoever speaks green. */
  private speakers() {
    if (!this.voice?.ui.ready) return
    const far = new Map<string, number>()
    for (const [id, o] of this.peers) {
      if (o.pos) far.set(id, o.pos.distanceTo(this.pos))
      if (o.tag) o.tag.material.color.setHex(this.voice.ui.talking.includes(id) ? 0x7dff95 : 0xffffff)
    }
    this.voice.place(far)
  }
  private frustum = new THREE.Frustum()
  private whole = new THREE.Matrix4()
  private ball = new THREE.Sphere(new THREE.Vector3(), 1.3)
  private shadowRay = new THREE.Vector3()
  /** Leaves out people the camera can't see. Those close by stay, because their shadows may still show. */
  private crowd() {
    const eye = this.camera.position, sort = (p: Person) => {
      const at = p.root.position, far = at.distanceToSquared(eye)
      this.ball.center.set(at.x, at.y + 0.9, at.z)
      const shade = far < (this.light ? Math.min(12, QUALITY[this.tier].people) : QUALITY[this.tier].people) ** 2
      let seen = far < 144 || this.frustum.intersectsSphere(this.ball)
      if (!seen && shade && this.day.sun.intensity > 0.01) {
        // A character outside the frame can still cast a long shadow into the picture at dawn.
        const light = this.day.sun
        const direction = this.shadowRay.subVectors(light.position, light.target.position).normalize()
        const reach = Math.min(30, 1.8 / Math.max(0.02, direction.y))
        this.ball.center.addScaledVector(direction, -reach * 0.5)
        this.ball.radius += reach * 0.5
        seen = this.frustum.intersectsSphere(this.ball)
        this.ball.radius = 1.3
      }
      p.show(seen, shade)
    }
    for (const n of this.npcs) if (n.p.root.visible) sort(n.p)
    for (const o of this.peers.values()) if (o.person) sort(o.person)
  }
  private indoors(id: PlaceId) {
    if (this.floor) return true
    const { x, z } = this.pos
    if (id === 'auditorium') return true
    if (id === 'library') return z < frontD
    if (id === 'gym') return z < frontK
    if (id === 'canteen') return true
    if (id.startsWith('block')) return x > 15.3 && x < 29
    return false
  }
  private move(dt: number) {
    const k = this.keys, wish = new THREE.Vector3()
    const locked = !!this.entering || !!this.ride || !!this.beat || !!this.seated || this.activity === 'cricket' || !!this.ui.panel || !!this.ui.paint || !!this.emote || (this.activity === 'basketball' && this.hoop.charging)
    if (this.emote && (performance.now() > this.emote.until || ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((q) => k.has(q)) || Math.hypot(this.stick.x, this.stick.y) > 0.3)) this.emote = null
    if (!this.emote) this.meeting = undefined
    if (this.seated && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((q) => k.has(q))) this.leave()
    if (!locked) {
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)
      const sx = s || this.stick.x, fy = f || this.stick.y, push = Math.hypot(sx, fy)
      if (push > 0.15) {
        // A held key is one press, so moving counts twice a second for the check-in
        if ((this.moved += dt) > 0.5) { this.moved = 0; this.inputs++ }
        const a = this.look.yaw + Math.atan2(-sx, fy); wish.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(k.has('ShiftLeft') || k.has('ShiftRight') ? 6 : k.has('KeyC') ? 1.45 : !f && !s ? (push > 0.97 ? 6 : 1.2 + push * 2.2) : 3.2) }
    }
    if (this.riding.now) { this.emote = null; this.riding.move(dt, wish.lengthSq() ? { yaw: Math.atan2(wish.x, wish.z), speed: wish.length() > 5 ? SPEED.fast : wish.length() < 1.6 ? SPEED.easy : SPEED.ride } : null); return }
    // Slow down to turn round, then take a few steps to reach full speed
    if (wish.lengthSq()) wish.multiplyScalar(0.3 + 0.7 * Math.max(0, Math.cos(turn(this.yaw, Math.atan2(wish.x, wish.z)))))
    this.vel.lerp(wish, 1 - Math.exp(-dt * (this.air ? 1.5 : wish.lengthSq() > this.vel.lengthSq() ? 5.5 : 8)))
    if (this.vel.lengthSq() < 0.002) this.vel.set(0, 0, 0)
    let rode = 0
    const mate = this.meeting
    if (mate?.act) {
      const dx = mate.at.x - this.pos.x, dz = mate.at.z - this.pos.z, d = Math.hypot(dx, dz), left = Math.max(0.12, (mate.start - performance.now()) / 1000 - 0.25)
      this.vel.set(dx, 0, dz).multiplyScalar(d > 0.01 ? Math.min(2.2, d / left) / d : 0)
      if (!this.mouse.down) { const face = Math.atan2(mate.to.x - mate.at.x, mate.to.z - mate.at.z), ease = 1 - Math.exp(-dt * 3.5); this.look.yaw += turn(this.look.yaw, face + mate.side) * ease; this.look.pitch += (-0.12 - this.look.pitch) * ease }
      // The other player walked off
      if (mate.other && performance.now() > mate.start + 1200 && (mate.other.peer.anim === 'walk' || mate.other.peer.anim === 'run')) this.emote = null
    }
    if (this.ride) rode = this.lifting(dt)
    else if (this.entering) rode = this.walkIn(dt)
    else if (this.beat) this.pos.copy(this.beat.at)
    else if (this.seated) this.pos.copy(this.seated.at)
    else {
      this.climbTime = Date.now() / 1000
      const slid = !this.air && !this.floor ? carry(this.pos.x, this.pos.y, this.pos.z, this.climbTime - dt, this.climbTime) : null
      if (slid) { this.pos.x += slid.x; this.pos.z += slid.z }
      const next = { x: this.pos.x + this.vel.x * dt, z: this.pos.z + this.vel.z * dt }
      this.hit.push(next, this.pos.y, 0.3)
      if (this.activity === 'badminton') { const c = shuttleCourt, s = this.shuttle.side; next.x = clamp(next.x, c.x - 3.8, c.x + 3.8); next.z = s > 0 ? clamp(next.z, c.z + 0.4, c.z + 7.6) : clamp(next.z, c.z - 7.6, c.z - 0.4) }
      const ring = this.floor ? gallery(this.here.id) : null
      if (ring) {
        next.x = clamp(next.x, ring.x0 + 0.35, ring.x1 - 0.35); next.z = clamp(next.z, ring.z0 + 0.35, ring.z1 - 0.35)
        // Keep behind the parapet: leave the courtyard by the nearest side
        const a = ring.x0 + 1.55, b = ring.x1 - 1.55, c = ring.z0 + 1.55, d = ring.z1 - 1.55
        if (next.x > a && next.x < b && next.z > c && next.z < d) { const m = Math.min(next.x - a, b - next.x, next.z - c, d - next.z); if (m === next.x - a) next.x = a; else if (m === b - next.x) next.x = b; else if (m === next.z - c) next.z = c; else next.z = d }
      } else this.floor = 0
      next.x = clamp(next.x, edge[0] + 0.6, edge[1] - 0.6); next.z = clamp(next.z, edge[2] + 0.6, edge[3] + 0.5)
      this.pos.x = next.x; this.pos.z = next.z
      const pad = !this.floor && inside(parkourRect, next.x, next.z) ? padFloor(next.x, next.z, this.pos.y, this.climbTime) : null
      const g = this.floor ? this.floor * STOREY : pad ?? floorAt(next.x, next.z, this.pos.y)
      // Walking off a parkour pad is a fall, not a ramp
      if (!this.air && !this.floor && inside(parkourRect, next.x, next.z) && this.pos.y - g > 0.3) { this.air = true; this.vy = 0 }
      if (this.air) { this.vy -= 12 * dt; this.pos.y += this.vy * dt; if (this.pos.y <= g) { this.pos.y = g; this.air = false; this.vy = 0 } }
      else this.pos.y += (g - this.pos.y) * Math.min(1, dt * 14)
      if (this.activity === 'football') { if (!this.foot.onPitch(this.pos.x, this.pos.z, 4)) this.leave() }
      else if (this.activity && this.activity !== 'badminton' && this.activity !== 'cricket' && Math.hypot(this.pos.x - court.x, this.pos.z - court.z) > 19) this.leave()
    }
    this.campus.slide(Date.now() / 1000)
    this.climber.touchDevice = this.coarse || performance.now() - this.touchedAt < 3000
    if (!this.floor && !this.ride && !this.entering) this.climber.tick(dt, this.pos.x, this.pos.y, this.pos.z, !this.air)
    if (this.ride || this.entering) this.vel.set(0, 0, 0)
    else if (mate) { const p = mate.act ? mate.to : mate.who.root.position; this.yaw += turn(this.yaw, Math.atan2(p.x - this.pos.x, p.z - this.pos.z)) * Math.min(1, dt * 9) }
    else if (this.beat) this.yaw = this.beat.yaw
    else if (this.seated) this.yaw = this.seated.yaw
    else if (this.activity === 'cricket') this.yaw = this.bat.role === 'bat' ? Math.PI + 0.9 : 0
    else if (this.activity === 'badminton') this.yaw += turn(this.yaw, this.shuttle.side > 0 ? Math.PI : 0) * Math.min(1, dt * 10)
    else if (this.activity === 'football' && this.foot.charging) this.yaw += turn(this.yaw, this.look.yaw) * Math.min(1, dt * 10)
    else if (this.activity === 'basketball' && this.hoop.charging) this.yaw += turn(this.yaw, this.look.yaw) * Math.min(1, dt * 14)
    else if (this.vel.lengthSq() > 0.05) this.yaw += turn(this.yaw, Math.atan2(wish.lengthSq() ? wish.x : this.vel.x, wish.lengthSq() ? wish.z : this.vel.z)) * Math.min(1, dt * (this.vel.lengthSq() > 16 ? 6.5 : 9))
    const h = this.hero
    if (!h) return
    h.root.position.copy(this.pos); h.root.rotation.y = this.yaw
    h.onBench = !!this.seated
    const b = this.beat
    let speed = rode || Math.hypot(this.vel.x, this.vel.z)
    h.anim = 'idle'; h.phase = 0
    if (b) { h.anim = b.anim; h.phase = b.activity === 'weights' ? Math.sin(Math.min(1, b.pulse) * Math.PI) : 0; if (b.activity === 'treadmill') { speed = 1.4 + b.pace * 4; h.anim = 'idle' } }
    else if (this.seated) h.anim = 'sit'
    else if (this.emote) h.anim = mate?.act && performance.now() < mate.start ? 'idle' : this.emote.anim
    else if (this.activity === 'basketball' && (this.hoop.charging || (this.hoop.shots && this.hoop.ball.bounces === 0 && !this.hoop.ball.held))) { h.anim = 'throw'; h.phase = this.hoop.charging ? 0.25 : 1 }
    else if (this.activity === 'cricket') { if (this.bat.role === 'bat') { h.anim = 'bat'; h.phase = Math.max(0, this.bat.swing) } else if (this.bat.charging) { h.anim = 'throw'; h.phase = this.bat.charge } }
    else if (this.activity === 'badminton' && this.shuttle.swing < 1) { h.anim = 'swing'; h.phase = this.shuttle.swing }
    else if (this.activity === 'football' && (this.foot.charging || this.kicked < 1)) { h.anim = 'kick'; h.phase = this.foot.charging ? 0 : this.kicked }
    else if (this.holding > 0) h.anim = this.job && STOOP.has(this.job.id) ? 'pick' : 'work'
    this.kicked = Math.min(9, this.kicked + dt / 0.42)
    // The dribbling hand follows the ball down and up again
    const ball = this.hoop.ball, dribble = this.activity === 'basketball' && ball.held && this.mineBall && !this.hoop.charging
    if (!PAIRED.has(h.anim)) h.hands.R = dribble ? this.palm.set(ball.p.x, Math.max(this.pos.y + 0.82, ball.p.y + 0.13), ball.p.z) : undefined
    h.gaze = !this.beat && !this.seated && !this.emote && this.activity !== 'cricket' ? clamp(turn(this.yaw, this.look.yaw), -1, 1) * (Math.abs(turn(this.yaw, this.look.yaw)) > 2.2 ? 0 : 1) : 0
    const high = !this.floor && inside(parkourRect, this.pos.x, this.pos.z) && this.pos.y > floorAt(this.pos.x, this.pos.z) + 0.15
    h.ground = this.floor || high || this.activity === 'badminton' ? undefined : floorAt
    h.update(dt, speed, this.air)
    if (h.steps !== this.tread) { this.tread = h.steps; if (speed > 0.5 && !b) { const soft = !high && this.pos.y < -0.2; this.sound.step(speed, soft); if (soft && speed > 2.5) this.puff() } }
  }
  private palm = new THREE.Vector3()
  /** A little dust behind each running step on the earth ground. */
  private puff() {
    let d = this.dust.find((q) => q.t >= 1)
    if (!d) {
      if (this.dust.length >= 10) return
      dustMap ??= canvasTexture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(214,176,140,.75)'); g.addColorStop(1, 'rgba(214,176,140,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64) })
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: dustMap, transparent: true, depthWrite: false }))
      this.scene.add(m); this.dust.push((d = { m, t: 1 }))
    }
    d.t = 0; d.m.visible = true; d.m.position.set(this.pos.x - Math.sin(this.yaw) * 0.25, this.pos.y + 0.1, this.pos.z - Math.cos(this.yaw) * 0.25)
  }
  private settle(dt: number) {
    for (const d of this.dust) {
      if (d.t >= 1) continue
      d.t += dt / 0.7; d.m.visible = d.t < 1; d.m.position.y += dt * 0.35; d.m.scale.setScalar(0.25 + d.t * 0.7); (d.m.material as THREE.MeshLambertMaterial).opacity = (1 - d.t) * 0.55; d.m.quaternion.copy(this.camera.quaternion)
    }
  }
  private carry(p: Person | undefined, bar: THREE.Object3D) {
    const l = p?.bone('L_Hand'), r = p?.bone('R_Hand')
    bar.visible = !!(l && r)
    if (!l || !r) return
    const a = l.getWorldPosition(new THREE.Vector3()), b = r.getWorldPosition(new THREE.Vector3())
    bar.position.copy(a).add(b).multiplyScalar(0.5); bar.position.y += 0.05; bar.rotation.y = Math.atan2(-(a.z - b.z), a.x - b.x)
  }
  private grip(p: Person | undefined, o: THREE.Object3D, show: boolean, flip = false) {
    o.visible = show
    const h = show && p?.bone('R_Hand'), f = show && p?.bone('R_Forearm')
    if (!h || !f) return
    const a = h.getWorldPosition(new THREE.Vector3()), d = a.clone().sub(f.getWorldPosition(new THREE.Vector3())).normalize()
    o.position.copy(a).addScaledVector(d, 0.07)
    if (flip) d.lerp(new THREE.Vector3(0, -1, 0), 0.35).negate().normalize()
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)
  }
  private heard = [0, 0, 0]
  /** Sports, gym bars and held gear. */
  private play2(dt: number) {
    const speeds = [this.hoop.ball, this.bat.ball, this.shuttle.ball].map((b) => (b.live && !b.held ? b.v.y : 0))
    const A = this.activity, playing = this.ui.phase === 'play'
    if (this.beat) {
      const b = this.beat
      if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - dt / 1.3)
      else { b.value += b.dir * b.tempo * dt; if (b.value > 1) { b.value = 1; b.dir = -1 } if (b.value < 0) { b.value = 0; b.dir = 1 } }
      b.pace = Math.max(0, b.pace - dt * 0.13)
    }
    // Basketball
    const h = this.hoop
    if (this.heldRemote && performance.now() - this.heldRemote > 1500) { this.heldRemote = 0; h.ball.held = false; h.ball.v.set(0, 0, 0) }
    const before = h.ball.held, makesBefore = h.makes
    h.update(dt, this.pos, this.yaw, playing && A === 'basketball' && !this.heldRemote, this.mineBall)
    if (h.makes > makesBefore) this.sound.good()
    if (!before && h.ball.held && !this.heldRemote) this.mineBall = true
    if (this.mineBall && h.ball.held && performance.now() - this.lastBall > 260) this.pass({ sport: 'basketball', x: h.ball.p.x, y: h.ball.p.y, z: h.ball.p.z, vx: 0, vy: 0, vz: 0 })
    // Cricket
    const mates = A === 'cricket' ? this.human('cricket') : []
    this.pass(this.bat.update(dt, { playing: playing && A === 'cricket', aim: this.steer(), skill: this.skill(), humanBowler: mates.some((o) => o.pos.z < pitch.z), humanBatter: mates.some((o) => o.pos.z > pitch.z) }))
    this.grip(this.hero, this.batMesh, playing && A === 'cricket' && this.bat.role === 'bat', true)
    if (this.bowler) {
      const show = playing && A === 'cricket' && !mates.length
      this.bowler.root.visible = show
      if (show) {
        if (this.bat.role === 'bat') { const to = this.bat.bowlerAt(), from = this.bowler.root.position, sp = Math.min(6, Math.hypot(to.x - from.x, to.z - from.z) / Math.max(dt, 0.001)); from.copy(to); this.bowler.root.rotation.y = 0; this.bowler.anim = this.bat.run > 0.85 && this.bat.ball.live ? 'throw' : 'idle'; this.bowler.phase = 1; this.bowler.update(dt, this.bat.running ? Math.max(3, sp) : 0) }
        else { this.bowler.root.position.copy(this.bat.spot('bat')); this.bowler.root.rotation.y = Math.PI + 0.9; this.bowler.anim = 'bat'; this.bowler.phase = 0; this.bowler.update(dt) }
      }
    }
    // Badminton
    const duo = A === 'badminton' ? this.human('badminton') : []
    this.pass(this.shuttle.update(dt, playing && A === 'badminton', duo.length > 0))
    this.grip(this.hero, this.racket, playing && A === 'badminton')
    if (this.rival) {
      const show = playing && A === 'badminton' && !duo.length, r = this.rival
      r.root.visible = show
      if (show) { const sp = Math.min(4, r.root.position.distanceTo(this.shuttle.rival) / Math.max(dt, 0.001)); r.root.position.copy(this.shuttle.rival); r.root.rotation.y = this.shuttle.side > 0 ? 0 : Math.PI; r.anim = this.shuttle.rivalSwing < 1 ? 'swing' : 'idle'; r.phase = this.shuttle.rivalSwing; r.update(dt, sp > 0.4 ? sp : 0) }
      this.grip(r, this.rivalRacket, show)
    }
    // The cricket bowler and badminton rival keep one goal each during solo football.
    const football = playing && A === 'football', soloFootball = football && !this.human('football').length
    const goalsBefore = this.foot.goals
    this.pass(this.foot.update(dt, this.pos, this.vel, this.look.yaw, football, soloFootball))
    if (this.foot.goals > goalsBefore) { this.sound.good(); void this.rewardGoal() }
    if (soloFootball) [this.bowler, this.rival].forEach((person, i) => {
      if (!person) return
      const keeper = this.foot.keepers[i], ball = this.foot.ball
      person.root.visible = true; person.root.position.copy(keeper)
      person.root.rotation.y = footballGoals[i].out > 0 ? Math.PI : 0
      person.anim = 'idle'
      if (ball.p.distanceTo(keeper) < 2.6 && ball.v.lengthSq() > 9) person.hands.L = person.hands.R = ball.p
      person.update(dt, 0); person.hands = {}
    })
    // Bounces are the moments a falling ball turns upward
    ;[this.hoop.ball, this.bat.ball].forEach((b, k) => { if (speeds[k] < -1.2 && b.v.y > 0.2 && b.p.distanceTo(this.pos) < 25) this.sound.bounce(-speeds[k] * (k ? 0.5 : 1)) })
    const dir = Math.sign(this.bat.ball.v.z)
    if (dir && this.heard[0] && dir !== this.heard[0] && this.bat.ball.live) this.sound.crack()
    this.heard[0] = this.bat.ball.live ? dir : 0
    const side = Math.sign(this.shuttle.ball.v.z)
    if (side && this.shuttle.ball.live && side !== this.heard[1] && A === 'badminton') this.sound.crack()
    this.heard[1] = this.shuttle.ball.live ? side : 0
    // Bars for everyone lifting
    let n = 0
    const lifter = (p?: Person) => { const b = this.bars[n] ?? this.barbell(); n++; this.carry(p, b) }
    if (this.beat?.activity === 'weights') lifter(this.hero)
    for (const o of this.peers.values()) if (o.person && o.peer.anim === 'lift') lifter(o.person)
    for (const q of this.npcs) if (q.anim === 'lift') lifter(q.p)
    for (let q = n; q < this.bars.length; q++) this.bars[q].visible = false
  }
  private npc(dt: number) {
    for (const n of this.npcs) {
      const r = n.p.root, far = r.position.distanceToSquared(this.camera.position)
      // Keep a nearby conversation or seated companion in view across the end of their shift.
      const onCampus = !n.hours || (this.day.hour >= n.hours[0] && this.day.hour < n.hours[1]) || (r.visible && this.pos.distanceToSquared(r.position) < 100)
      r.visible = onCampus && far < (n.near ?? 130) ** 2
      if (!onCampus) continue
      if (!r.visible && !n.path) continue
      let speed = 0
      if (n.act && performance.now() > n.act.until) n.act = undefined
      if (n.act || (n.path && this.beside?.npc === n)) { const face = n.act ? n.turn : Math.atan2(this.pos.x - r.position.x, this.pos.z - r.position.z); r.rotation.y += turn(r.rotation.y, face) * Math.min(1, dt * 7); n.p.anim = this.meeting?.npc === n && performance.now() < this.meeting.start ? 'idle' : n.act?.anim ?? 'idle' }
      else if (n.path) {
        const [x, z] = n.path[n.i], dx = x - r.position.x, dz = z - r.position.z, d = Math.hypot(dx, dz)
        if (n.pause > 0) { n.pause -= dt; n.p.anim = n.anim }
        else if (d < 0.4) { n.i = (n.i + 1) % n.path.length; n.pause = n.anim === 'work' ? 14 : 4 }
        else { speed = 1.25; n.p.anim = 'idle'; r.position.x += (dx / d) * speed * dt; r.position.z += (dz / d) * speed * dt; r.position.y = floorAt(r.position.x, r.position.z); r.rotation.y += turn(r.rotation.y, Math.atan2(dx, dz)) * Math.min(1, dt * 4) }
      }
      else { n.p.anim = n.anim; r.rotation.y += turn(r.rotation.y, n.yaw) * Math.min(1, dt * 5) }
      if (!r.visible) continue
      // People glance at a player who comes close
      const look = turn(r.rotation.y, Math.atan2(this.pos.x - r.position.x, this.pos.z - r.position.z))
      n.p.gaze = r.position.distanceToSquared(this.pos) < 20 && Math.abs(look) < 1.5 && !speed ? clamp(look, -1, 1) : 0
      if (n.anim === 'lift') n.p.phase = Math.max(0, Math.sin(wind.value * 1.4))
      // Distant people update less often
      n.p.ground = far < 200 && n.path ? floorAt : undefined
      if (far < 1600 || this.frame % 3 === 0) n.p.update(far < 1600 ? dt : dt * 3, speed)
    }
  }
  private others(dt: number) {
    const when = performance.now() - DELAY
    for (const o of this.peers.values()) {
      if (!o.person) continue
      const p = o.peer, was = o.pos.clone(), spot = o.track.at(when), to = new THREE.Vector3(spot.x, spot.y, spot.z)
      if (o.pos.distanceTo(to) > 12) o.pos.copy(to)
      else o.pos.lerp(to, 1 - Math.exp(-dt * 8))
      const pact = this.emote && this.meeting?.act && this.meeting.other === o ? this.meeting : undefined, begun = performance.now() >= (pact?.start ?? 0)
      if (pact) {
        // Their part is played here rather than taken from the slightly late updates
        o.pos.copy(was); const left = Math.max(0.12, (pact.start - performance.now()) / 1000 - 0.25), d = was.distanceTo(pact.to)
        o.pos.lerp(pact.to, d > 0.005 ? Math.min(1, (Math.min(2.2, d / left) * dt) / d) : 1)
      }
      o.yaw += turn(o.yaw, pact ? Math.atan2(pact.at.x - o.pos.x, pact.at.z - o.pos.z) : spot.yaw) * Math.min(1, dt * (pact ? 9 : 12))
      const speed = Math.hypot(o.pos.x - was.x, o.pos.z - was.z) / Math.max(dt, 0.001), r = o.person.root
      r.position.copy(o.pos); r.rotation.y = o.yaw
      o.phase += dt
      const near = clamp(o.pos.distanceTo(this.camera.position) * 0.034, 0.11, 0.55)
      o.tag.scale.set(near * 5.33, near, 1); o.tag.position.y = 1.92 + near * 0.6
      o.person.anim = p.activity === 'cricket' && p.anim === 'throw' && o.pos.z > pitch.z ? 'bat' : p.anim === 'sweep' ? 'work' : p.anim === 'jump' ? 'idle' : p.anim
      o.person.onBench = p.anim === 'sit' && !p.activity
      o.person.phase = p.anim === 'lift' ? Math.max(0, Math.sin(o.phase * 2.2)) : 1
      if (p.anim === 'walk' || p.anim === 'run') o.person.anim = 'idle'
      if (pact) o.person.anim = begun ? pact.act! : 'idle'
      // Their own copy ends a moment later than this one, and starts a moment later too
      else if (o.met && performance.now() < o.met && PAIRED.has(p.anim as Anim)) o.person.anim = 'idle'
      if (pact) o.met = this.emote!.until + 2500
      // Older versions of the game show a rider as someone running
      if (this.riding.peer(p.id, o.person, p.anim === 'ride', o.pos, o.yaw, speed, dt)) { o.person.ground = undefined; o.person.gaze = 0; o.person.update(dt, 0); continue }
      const far = o.pos.distanceToSquared(this.camera.position)
      o.person.ground = far < 200 && Math.abs(floorAt(o.pos.x, o.pos.z, o.pos.y) - o.pos.y) < 0.6 ? floorAt : undefined
      if (far < 2500 || this.frame % 3 === 0) o.person.update(far < 2500 ? dt : dt * 3, p.activity === 'treadmill' ? 3.6 : speed > 0.25 ? speed : 0, p.anim === 'jump')
    }
  }
  private send(now: number) {
    if (!this.live || !this.hero) return
    const speed = this.vel.length(), moving = speed > 0.2
    const a = this.hero.anim, anim: LiveState['anim'] = this.riding.now ? 'ride' : this.air ? 'jump' : moving ? (speed > 2.6 ? 'run' : 'walk') : a === 'work' ? 'sweep' : a === 'bat' || a === 'swing' || a === 'throw' ? 'throw' : SHOWN.has(a) ? (a as LiveState['anim']) : 'idle'
    // Starting, stopping and new moves go out at once, so nobody is seen gliding on
    const state = anim + (anim === 'ride' && moving ? '+' : '')
    if (now - this.lastSend < (this.sent !== state ? 200 : moving || this.air ? 250 : 2500)) return
    this.lastSend = now; this.sent = state
    const r = (v: number) => Math.round(v * 100) / 100
    this.live.send({ x: r(this.pos.x), y: r(this.pos.y), z: r(this.pos.z), yaw: r(this.yaw), anim, activity: this.activity })
  }
  private sent = ''
  /** The title overlay owns the tween and releases it on entry or a reduced-motion change. */
  animateTitleCamera() {
    return gsap.to(this.titleShot, { travel: 1, duration: 14, ease: 'sine.inOut', repeat: -1, yoyo: true })
  }
  private view(dt: number) {
    const c = this.camera, phase = this.ui.phase
    if (phase === 'loading' || phase === 'title' || phase === 'removed') {
      const t = this.titleShot.travel
      const portrait = c.aspect < 1
      c.position.set(-6.3 - t * 1.4, 3.0 + t * 0.65, -54.8 - t * 6)
      c.lookAt(13, portrait ? 7.0 : 9.4, (portrait ? -74 : -81) + t * 0.7)
      return
    }
    if (phase === 'pick') { this.hero?.update(dt); const p = c.aspect < 1; c.position.set(p ? -0.6 : 0.9, 1.45, p ? -71.2 : -70.6); c.lookAt(4.2, p ? 0.55 : 0.98, p ? -71 : -71.75); return }
    if (this.ui.paint) {
      // Stands in the gap in front of the wall and widens the lens until the wall fits above the tools
      const w = paintWalls.find((q) => q.id === this.ui.paint!.wall)!, d = w.id === 'wall-gate' || w.id === 'wall-block-a' ? 4.6 : 8, need = Math.max(w.h * 0.95, (w.w / 2 / c.aspect) * 1.06)
      c.fov = Math.min(105, (Math.atan(need / d) * 360) / Math.PI); c.updateProjectionMatrix()
      const eye = w.y - need * 0.22
      c.position.set(w.x + Math.sin(w.ry) * d, Math.max(0.3, eye), w.z + Math.cos(w.ry) * d); c.lookAt(w.x, Math.max(0.3, eye), w.z)
      if (this.hero) this.hero.root.visible = false
      return
    }
    if (this.ui.panel === 'cycle') { this.riding.film(c); this.cam = 2.4; return }
    if (this.hero) this.hero.root.visible = true
    if (this.ride) {
      // Watches the doors from across the gallery, on whichever floor the lift is
      const l = liftAt(this.ride.block)!, y = this.floor * STOREY
      c.position.set(l.x + 0.55, y + 1.75, l.z + 3); c.lookAt(l.x - 0.05, y + 1.15, l.z - 0.4); this.cam = 2.4
      return
    }
    if (this.entering) {
      // Waits on the far side and watches the doors open
      const d = this.entering.door, inward = this.entering.inward
      c.position.set(d.x + (inward ? -3.5 : 2.9), 1.75, d.z + 1.05); c.lookAt(d.x + (inward ? 0.2 : -0.2), 1.1, d.z)
      if (this.hero) this.hero.root.visible = true
      return
    }
    const room = this.indoors(this.here.id), y = this.look.yaw
    const football = this.activity === 'football', pitchA = this.look.pitch - (football ? 0.15 : 0)
    let dist = room ? Math.min(this.look.dist, 2.5) : this.look.dist, side = 0.42, up = 1.55
    // Facing the player while they choose clothes, standing to the left of the panel
    if (this.ui.panel === 'look') { this.look.yaw = this.yaw + Math.PI; this.look.pitch = -0.1; dist = 2.6; side = c.aspect > 1 ? 0.75 : 0; up = c.aspect > 1 ? 1.2 : 0.75 }
    if (this.activity === 'cricket') { dist = 3.1; side = this.bat.role === 'bat' ? 0.55 : 0.5; up = 1.75 }
    if (this.activity === 'badminton') { dist = 4.4; side = 0; up = 2.1 }
    if (football) { dist += 0.9; side = c.aspect < 1 ? 0.68 : 0.9; up = 1.85 }
    if (this.activity === 'basketball') { side = 0; up = 2.10 }
    if (this.seated || this.beat?.anim === 'sit') up = 1.15
    if (this.riding.now) { dist = Math.max(4.3, dist); up = 1.6; side = 0.25 }
    // Two people greeting share the middle of a closer view
    const pact = this.meeting?.act ? this.meeting : undefined
    this.duo += ((pact ? 1 : 0) - this.duo) * (1 - Math.exp(-dt * 4))
    if (pact) this.between.copy(pact.to)
    if (this.duo > 0.01) { dist += ((pact?.act === 'dance' ? 3.4 : 2.1) - dist) * this.duo; side *= 1 - this.duo; up -= 0.2 * this.duo }
    const f = new THREE.Vector3(Math.sin(y) * Math.cos(pitchA), Math.sin(pitchA), Math.cos(y) * Math.cos(pitchA)), r = new THREE.Vector3(-Math.cos(y), 0, Math.sin(y))
    const pivot = new THREE.Vector3(this.pos.x, this.pos.y + up, this.pos.z)
    if (this.duo > 0.01) { pivot.x += (this.between.x - pivot.x) * 0.5 * this.duo; pivot.z += (this.between.z - pivot.z) * 0.5 * this.duo }
    side = Math.min(side, Math.max(0, this.hit.ray(pivot, r, side + 0.2) - 0.2)); pivot.addScaledVector(r, side)
    const back = f.clone().negate(), clear = Math.max(0.5, this.hit.ray(pivot, back, dist + 0.25, true) - 0.25)
    // Walls behind the camera draw it in at once. Pillars, posts and trunks do so gently, and only once they have been in the way for a moment
    const near = Math.min(...[-0.42, 0.42].map((s) => Math.max(0.9, this.hit.ray(pivot, back.clone().multiplyScalar(dist).addScaledVector(r, s).normalize(), dist) - 0.2)))
    // The same for anything between the camera and the player, who stands to one side of the view
    const body = new THREE.Vector3(this.pos.x, this.pos.y + up - 0.25, this.pos.z), sight = pivot.clone().addScaledVector(back, dist).sub(body), far = sight.length(), seen = this.hit.ray(body, sight.normalize(), far)
    const open = seen < far ? Math.max(0.9, seen - 0.2) : dist
    const slim = Math.min(near, open, this.hit.ray(pivot, back, dist + 0.25) - 0.25)
    this.behind = slim < Math.min(dist, clear) - 0.05 ? this.behind + dt : 0
    this.cam = Math.min(clear, this.cam + (Math.min(dist, clear, this.behind > 0.3 ? Math.max(0.9, slim) : dist) - this.cam) * Math.min(1, dt * 5))
    c.position.copy(pivot).addScaledVector(back, this.cam)
    // A sprint widens the view slightly, and each stride nudges it
    const fast = clamp((Math.hypot(this.vel.x, this.vel.z) - 3.4) / 2.6, 0, 1); this.wide += (fast - this.wide) * Math.min(1, dt * 4)
    const fov = (c.aspect < 1 ? 68 : 55) + this.wide * 6
    if (Math.abs(c.fov - fov) > 0.02) { c.fov = fov; c.updateProjectionMatrix() }
    const g = heightAt(c.position.x, c.position.z) + 0.25
    if (c.position.y < g) c.position.y = g
    if (this.floor) c.position.y = clamp(c.position.y, this.pos.y + 0.3, this.pos.y + STOREY - 0.5)
    c.lookAt(pivot.x + f.x * 20, pivot.y + f.y * 20, pivot.z + f.z * 20)
    if (this.hero) this.hero.root.visible = this.cam > 0.75
  }
  private cam = 3.4
  /** 1 while the camera shows two people greeting. */
  private duo = 0
  private between = new THREE.Vector3()
  /** E went down since the last look, so a quick tap counts even if it is already up. */
  private tapped = false
  private hud(_id: PlaceId, name: string, now: number) {
    const u: Partial<Ui> = { place: name, clock: clockText(this.day.hour), night: this.day.night > 0.5, fps: Math.min(60, Math.round(1000 / this.slow)) }
    if (this.toastUntil && now > this.toastUntil) { this.toastUntil = 0; u.toast = '' }
    if (this.ui.phase === 'play') {
      let best: Act | undefined, score = 1
      if (!this.ui.panel && !this.ui.paint) for (const a of this.acts()) { const d = Math.hypot(a.x - this.pos.x, a.z - this.pos.z) / a.r; if (d < 1 && (a.hold ? d - 1 : d) < score) { score = a.hold ? d - 1 : d; best = a } }
      const use = this.keys.has('KeyE') || this.tapped
      this.tapped = false
      if (use && best) {
        if (best.hold) { this.holding += 0.09; if (this.holding >= best.hold) { this.holding = 0; this.keys.delete('KeyE'); best.run() } }
        else { this.keys.delete('KeyE'); best.run(); best = undefined }
      } else this.holding = 0
      u.prompt = best ? { key: best.blocked ? '' : 'E', text: (best.hold ? 'Hold to ' + best.text.toLowerCase() : best.text), hold: best.hold ? this.holding / best.hold : 0 } : this.seated ? { key: 'Q', text: 'Stand up', hold: 0 } : this.riding.now ? this.riding.prompt() : null
      const c = this.job && chores.find((q) => q.id === this.job!.id)
      u.job = c ? { name: c.name, done: this.job!.done.size, total: this.job!.spots.length } : null
      u.sport = this.board()
      u.near = this.look4()
      u.riding = !!this.riding.now
    }
    // The menus are drawn again only when something they show has changed
    const old = this.ui as Record<string, unknown>
    if (Object.entries(u).some(([k, v]) => old[k] !== v && (typeof v !== 'object' || JSON.stringify(old[k]) !== JSON.stringify(v)))) this.set(u)
  }
  private board(): SportHud | null {
    if (this.beat) { const b = this.beat; return { title: b.title, score: `${b.count}`, note: this.note || 'Watch the marker', help: `${b.help}. Q to stop`, meter: { value: b.value, from: 0.62, to: 0.86, label: b.verb } } }
    if (this.activity === 'basketball') {
      const h = this.hoop, zone = h.zone(this.pos, h.target(this.look.yaw, this.pos), this.skill())
      const note = h.charging ? h.aim(this.pos, this.look.yaw) : h.note
      return { title: 'Basketball', score: `${h.score} pts · ${h.makes}/${h.shots}`, note, help: 'Face either rim. Hold to aim and release in green. Run to the rebound.', meter: h.charging ? { value: h.charge, from: zone.from, to: zone.to, label: 'Release' } : undefined }
    }
    if (this.activity === 'cricket') { const b = this.bat; return b.role === 'bat' ? { title: 'Batting', score: `${b.runs}/${b.wickets}`, note: b.note, help: 'Click as the ball reaches you. A or D to place the shot. R to bowl, Q to stop' } : { title: 'Bowling', score: '', note: b.note, help: 'Hold left mouse for pace, release to bowl. A or D for line. R to bat, Q to stop', meter: b.charging ? { value: b.charge, from: 0.7, to: 0.95, label: 'Pace' } : undefined } }
    if (this.activity === 'football') {
      const f = this.foot
      return { title: 'Football', score: `${f.goals} ${f.goals === 1 ? 'goal' : 'goals'}`, note: f.note,
        help: 'Run with the ball. Aim with the camera. Tap to pass or hold to shoot. Look up to chip. Q to stop. ' + `A goal pays ${GOAL.tokens} tokens and ${GOAL.points} points, ${GOAL.perDay} a day.`,
        meter: f.charging ? { value: f.charge, from: 0.45, to: 0.78, label: 'Power' } : undefined }
    }
    if (this.activity === 'badminton') { const s = this.shuttle; return { title: 'Badminton', score: `${s.me} : ${s.them}`, note: s.note, help: 'Move under the shuttle and click. A or D to aim, W deep, S short. Q to stop' } }
    return null
  }
  /** Opens the map around the player and names the places they reach for the first time. */
  private chart() {
    const m = this.pin
    if (m && Math.hypot(m.x - this.pos.x, m.z - this.pos.z) < 6) { this.pin = null; this.say(`You are at ${m.name}`) }
    const w = this.explore.walk(this.pos.x, this.pos.z)
    if (w?.done) { this.sound.good(); this.say('You have explored the whole campus. The full map stays open for good', 6000) }
    else if (w?.found.length && !this.ui.toast) { this.sound.good(); this.say(`New on your map: ${w.found.map((f) => f.name).join(', ')}`) }
  }
  /** Points the map should show. */
  pins() {
    return { events: this.venues.map((v) => [v.x, v.z] as [number, number]), job: this.job ? this.job.spots.filter((_, k) => !this.job!.done.has(k)) : [], peers: [...this.peers.values()].filter((o) => o.pos).map((o) => [o.pos.x, o.pos.z] as [number, number]), look: this.look.yaw, pin: this.pin }
  }
  /** Used by tests and the title screen to place the player. */
  teleport(x: number, z: number, yaw = this.yaw, pitch = -0.08, y = 0) { this.floor = 0; this.pos.set(x, floorAt(x, z, y), z); this.yaw = this.look.yaw = yaw; this.look.pitch = pitch; this.cam = this.look.dist; this.vel.set(0, 0, 0) }
  dispose() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    this.stop.forEach((f) => f())
    this.voice?.stop()
    this.live?.leave()
    this.water?.dispose()
    this.sound.stop()
    this.shotGuide.dispose()
    this.basketNet?.dispose()
    this.goalNet?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.listeners.clear()
  }
}

/** Someone who belongs to the campus. act is a reply to a player, which ends by itself. */
type Npc = { p: Person; name: string; path?: [number, number][]; i: number; pause: number; anim: Anim; near?: number; hours?: [number, number]; yaw: number; turn: number; act?: { anim: Anim; until: number } }
let dustMap: THREE.Texture | undefined
/** Clubs with someone at the stall. A person at every stall would cost too much drawing. */
const SPOKEN = ['akriti', 'luminous', 'the-lexis', 'innovative']

function tag(name: string) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 72
  const g = c.getContext('2d')!
  g.font = '600 38px Barlow, Arial, sans-serif'; g.textAlign = 'center'
  const wide = Math.min(372, g.measureText(name).width + 52)
  g.fillStyle = 'rgba(14,20,26,.6)'; g.beginPath(); g.roundRect(192 - wide / 2, 8, wide, 56, 28); g.fill()
  g.fillStyle = '#6fdc8c'; g.beginPath(); g.arc(192 - wide / 2 + 16, 36, 6, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.65)'; g.strokeText(name, 192, 48); g.fillStyle = '#fff'; g.fillText(name, 192, 48)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }))
  s.scale.set(1.5, 0.28, 1); s.position.y = 2.02
  return s
}
