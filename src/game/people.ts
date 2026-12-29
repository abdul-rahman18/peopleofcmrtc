import * as THREE from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { female } from './plan'
import { dyed, extras, tidyLook, type Look } from './looks'

export type Anim = 'idle' | 'walk' | 'run' | 'jump' | 'wave' | 'sit' | 'lift' | 'sweep' | 'throw' | 'cheer' | 'talk' | 'drink' | 'phone' | 'work' | 'bat' | 'swing' | 'kick' | 'clap' | 'laugh' | 'dance' | 'present' | 'stretch' | 'pick' | 'namaste' | 'shake' | 'five' | 'bump' | 'ride'
const CLIP: Partial<Record<Anim, string>> = { jump: 'idle', namaste: 'idle', dance: 'idle', laugh: 'idle', lift: 'idle', sweep: 'work', throw: 'idle', bat: 'idle', swing: 'idle', kick: 'idle', shake: 'idle', five: 'idle', bump: 'idle', ride: 'sit' }
/** Poses that keep the feet planted whatever the ground speed. */
/** Everyone uses the women's recording of these, because the men's hardly moves. */
const BIG = new Set(['wave', 'cheer'])
const PLANTED = new Set<Anim>(['sit', 'lift', 'bat', 'swing', 'ride'])
// Walking to sprinting, slowest first. PACE is the metres a second each recording covers, so feet do not slide.
const GAITS = ['walk', 'brisk', 'jog', 'run', 'sprint']
const PACE: Record<string, number> = { walk: 1.02, brisk: 1.49, jog: 2.41, run: 2.87, sprint: 5.86, f_walk: 1.21, f_brisk: 1.52, f_jog: 2.27, f_run: 2.76, f_sprint: 5.38 }

type Grip = { to: THREE.Vector3; thumb: THREE.Vector3; close: number; thumbs?: number }
/** How far each finger joint turns in a closed fist, in radians, from the knuckle out. */
/** From the middle of the hand to its skin. */
const PALM = 0.017
const CURL = [1.35, 1.6, 1.1], THUMB = [0, 0.75, 0.9]

export class People {
  private models = new Map<string, Promise<THREE.Object3D>>()
  private clips?: Promise<THREE.AnimationClip[]>
  constructor(private loader: GLTFLoader, private base: string) {}
  moves() {
    return (this.clips ??= this.loader.loadAsync(this.base + 'people/moves.glb').then((g) => g.animations))
  }
  model(id: string) {
    let m = this.models.get(id)
    if (!m)
      this.models.set(id, (m = this.loader.loadAsync(`${this.base}people/${id}.glb`).then((g) => {
        g.scene.traverse((o) => {
          const s = o as THREE.SkinnedMesh
          if (!s.isSkinnedMesh) return
          s.castShadow = s.receiveShadow = true
          s.frustumCulled = false
          const mat = s.material as THREE.MeshStandardMaterial
          if (mat.map) mat.map.anisotropy = 4
          mat.envMapIntensity = 0.8
          // Hair textures are white where they are clear, so shade thin strands back towards the hair
          if (mat.name === 'opacity') {
            mat.alphaTest = 0.5
            mat.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(.12, 1., smoothstep(.55, 1., diffuseColor.a)); diffuseColor.rgb = min(diffuseColor.rgb, vec3(.5, .4, .3));') }
          }
        })
        return g.scene
      })))
    return m
  }
  private masks = new Map<string, Promise<THREE.Texture>>()
  /** Says which part of the character each spot on its texture belongs to. */
  private mask(id: string) {
    let m = this.masks.get(id)
    if (!m) this.masks.set(id, (m = new THREE.TextureLoader().loadAsync(`${this.base}people/${id}-parts.png`).then((t) => { t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t })))
    return m
  }
  async make(id: string, look?: Look) {
    const [m, clips] = await Promise.all([this.model(id), this.moves()])
    const p = new Person(clone(m), clips, id)
    if (look) await this.wear(p, look)
    return p
  }
  /** Puts a player's colours, glasses, cap, bag and ID card on their character. */
  async wear(p: Person, look: Look) {
    p.dress(tidyLook(look), await this.mask(p.id))
  }
}

const UP = new THREE.Vector3(0, 1, 0), OUT = new THREE.Vector3(0, 0, 1), turned = new THREE.Matrix4(), RIGHT = new THREE.Vector3(1, 0, 0)
const a = new THREE.Vector3(), b = new THREE.Vector3(), hip = new THREE.Vector3(), knee = new THREE.Vector3(), end = new THREE.Vector3(), way = new THREE.Vector3(), bend = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion()

export class Person {
  root = new THREE.Group()
  anim: Anim = 'idle'
  phase = 0
  onBench = false
  held?: THREE.Object3D
  /** Height of the floor under a point. Set it for people close to the camera, and their feet find steps and slopes. */
  ground?: (x: number, z: number, y?: number) => number
  /** Which way to look, in radians from straight ahead. */
  gaze = 0
  /** Where the hands should be, such as on a ball. */
  hands: { L?: THREE.Vector3; R?: THREE.Vector3 } = {}
  /** How the hands are held: which way the fingers and the thumb point, and how far the fingers and thumb close, from 0 to 1. */
  grips: { L?: Grip; R?: Grip } = {}
  private held2: { L?: Grip; R?: Grip } = {}
  /** Leaning forward from the ankles, in radians. */
  lean = 0
  /** On a cycle: where the hips and ankles belong, how far the back bends, how strongly all of it applies, and the cycle's own slope and lean. */
  rider?: { hip: THREE.Vector3; L: THREE.Vector3; R: THREE.Vector3; fold: number; w: number; pitch: number; roll: number }
  /** Goes up by one each time a foot lands. */
  steps = 0
  private tilt = new THREE.Group()
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private weights = new Map<string, number>()
  private lead: Record<string, number> = {}
  private bones: Record<string, THREE.Object3D> = {}
  private undo = new Map<THREE.Object3D, THREE.Quaternion>()
  private pose = 0
  private blob: THREE.Mesh
  private stride = Math.random()
  private pace = 0
  private yaw = 0
  private spin = 0
  private push = 0
  private facing = 0
  private reach = { L: 0, R: 0 }
  private lift = { L: 0, R: 0 }
  private benchPalm: Grip = { to: new THREE.Vector3(), thumb: new THREE.Vector3(), close: 0.08 }
  private restingFeet = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }
  private ankleHeight = { L: 0, R: 0 }
  private flying = false
  private landing = 1
  /** Seconds since the present movement began. */
  clock = 0
  private lastAnim: Anim = 'idle'
  private rest = 4 + Math.random() * 14
  private fidget = ''
  constructor(body: THREE.Object3D, clips: THREE.AnimationClip[], public id: string) {
    this.tilt.add(body); this.root.add(this.tilt)
    body.traverse((o) => { if (o.name.startsWith('Bip01')) this.bones[o.name.replace('Bip01_', '').replace('Bip01', 'root')] = o })
    body.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.skins.push(o as THREE.Mesh) })
    this.mixer = new THREE.AnimationMixer(body)
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c))
    this.line()
    // Soft contact shadow keeps feet on the floor indoors, where the sun does not reach
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), blobMaterial())
    this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.025
    this.root.add(this.blob)
    this.update(0)
    for (const s of ['L', 'R'] as const) {
      const foot = this.bones[s + '_Foot']
      foot.getWorldQuaternion(this.restingFeet[s])
      this.ankleHeight[s] = foot.getWorldPosition(a).y
    }
    this.actions.get(this.own('idle'))!.time = Math.random() * 5
  }
  bone(name: string) { return this.bones[name] }
  private tinted: THREE.Material[] = []
  private worn: THREE.Object3D[] = []
  dress(look: Look, parts: THREE.Texture) {
    const body = this.skins.filter((s): s is THREE.SkinnedMesh => (s as THREE.SkinnedMesh).isSkinnedMesh)
    this.undress(); this.skins = body
    const by = (n: string) => body.find((s) => ((s.userData.plain ?? s.material) as THREE.Material).name === n)
    for (const s of body) {
      const plain = (s.userData.plain ??= s.material) as THREE.MeshStandardMaterial
      if (look.top || look.bottom || look.shoes || look.hair || look.skin || look.pattern !== 'none') { const m = dyed(plain, this.id, look, parts); s.material = m; this.tinted.push(m) } else s.material = plain
    }
    const torso = by('body'), head = by('head')
    if (!torso || !head) return
    for (const { bone, at } of extras(this.id, look, torso.geometry, head.geometry)) {
      const b = this.bones[bone], k = torso.skeleton.bones.indexOf(b as THREE.Bone)
      if (k < 0) continue
      at.applyMatrix4(torso.skeleton.boneInverses[k]); b.add(at); this.worn.push(at)
      at.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; this.skins.push(m) } })
    }
  }
  private undress() {
    for (const m of this.tinted) m.dispose()
    for (const w of this.worn) { w.removeFromParent(); w.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } }) }
    this.tinted = []; this.worn = []
  }
  private skins: THREE.Mesh[] = []
  /** Draws the body or leaves it out, with or without its shadow in the sun. */
  show(seen: boolean, shade: boolean) { for (const m of this.skins) { m.visible = seen; m.castShadow = shade } }
  /** Women have their own version of most movements. */
  private own(name: string) { return (female.has(this.id) || BIG.has(name)) && this.actions.has('f_' + name) ? 'f_' + name : name }
  /** Finds the moment in each gait when the left foot is furthest forward, so they can blend in step. */
  private line() {
    const at = new THREE.Vector3()
    for (const g of GAITS) {
      const name = this.own(g), act = this.actions.get(name)
      if (!act) continue
      const saved = leads.get(name)
      if (saved !== undefined) { this.lead[name] = saved; continue }
      act.play()
      let best = -9, when = 0
      for (let k = 0; k < 24; k++) {
        act.time = (k / 24) * act.getClip().duration; this.mixer.update(0); this.root.updateMatrixWorld(true)
        const z = this.bones.L_Foot.getWorldPosition(at).z - this.bones.R_Foot.getWorldPosition(b).z
        if (z > best) { best = z; when = k / 24 }
      }
      act.stop(); leads.set(name, when); this.lead[name] = when
    }
  }
  /** speed is the real ground speed; phase drives lifts, throws, kicks and bat swings from 0 to 1. */
  update(dt: number, speed = 0, air = false) {
    for (const [o, q] of this.undo) o.quaternion.copy(q)
    this.undo.clear()
    this.clock = this.anim === this.lastAnim ? this.clock + dt : 0; this.lastAnim = this.anim
    const was = this.pace, ease = (rate: number) => 1 - Math.exp(-dt * rate)
    this.pace += (speed - this.pace) * ease(12)
    if (!speed && this.pace < 0.08) this.pace = 0
    const want: Record<string, number> = {}
    if (this.pace > 0.12 && !PLANTED.has(this.anim)) {
      const names = GAITS.map((g) => this.own(g)), v = this.pace
      let k = 0
      while (k < names.length - 2 && v > PACE[names[k + 1]]) k++
      const lo = PACE[names[k]], hi = PACE[names[k + 1]], t = THREE.MathUtils.clamp((v - lo) / (hi - lo), 0, 1), go = Math.min(1, v / lo)
      want[names[k]] = (1 - t) * go; want[names[k + 1]] = t * go
      if (go < 1) want[this.own('idle')] = 1 - go
      const long = (n: string) => PACE[n] * this.actions.get(n)!.getClip().duration, step = THREE.MathUtils.lerp(long(names[k]), long(names[k + 1]), t) * Math.max(0.55, Math.sqrt(go))
      const before = Math.floor(this.stride * 2)
      this.stride += dt * Math.min(2.2, v / step) * (air ? 0.15 : 1)
      if (Math.floor(this.stride * 2) !== before && !air) this.steps++
      this.rest = 6 + Math.random() * 12; this.fidget = ''
    } else {
      let clip = CLIP[this.anim] ?? this.anim
      // Someone waiting looks around or stretches now and then
      if (this.anim !== 'idle') { this.rest = 6 + Math.random() * 12; this.fidget = '' }
      else if ((this.rest -= dt) < 0) {
        if (this.fidget) { this.fidget = ''; this.rest = 8 + Math.random() * 14 }
        else { this.fidget = female.has(this.id) || Math.random() < 0.6 ? 'look' : 'stretch'; this.rest = (this.actions.get(this.own(this.fidget))?.getClip().duration ?? 1) - 0.35 }
      }
      if (this.fidget) clip = this.fidget
      want[this.actions.has(this.own(clip)) ? this.own(clip) : this.own('idle')] = 1
    }
    this.mix(want, dt ? ease(9) : 1)
    this.mixer.update(dt)
    // Lean into turns and into speeding up or slowing down
    const yaw = this.root.rotation.y
    if (dt > 0) {
      const turned = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / dt
      this.spin += (THREE.MathUtils.clamp(turned, -5, 5) - this.spin) * ease(8)
      this.push += (THREE.MathUtils.clamp((this.pace - was) / dt, -9, 9) - this.push) * ease(7)
    }
    this.yaw = yaw
    this.tilt.rotation.set(THREE.MathUtils.clamp(this.push * 0.014 + this.pace * 0.008, -0.1, 0.16) + this.lean, 0, THREE.MathUtils.clamp(-this.spin * this.pace * 0.012, -0.2, 0.2))
    this.tilt.position.set(0, 0, 0)
    if (this.flying && !air) this.landing = 0
    this.flying = air
    if (this.landing < 1) this.landing = Math.min(1, this.landing + dt / 0.42)
    const posed = this.anim === 'lift' || this.anim === 'throw' || this.anim === 'bat' || this.anim === 'swing' || this.anim === 'kick' || air ? 1 : 0
    this.pose += (posed - this.pose) * Math.min(1, dt * 12)
    if (this.pose > 0.02) this.shape(air)
    this.facing += (this.gaze - this.facing) * ease(6)
    if (Math.abs(this.facing) > 0.02) { this.twist('Neck', this.facing * 0.4); this.twist('Head', this.facing * 0.5) }
    this.act(air)
    if (this.rider) this.saddle(this.rider)
    else {
    if (this.onBench && this.anim === 'sit') {
      for (const s of ['L', 'R'] as const) {
        const side = s === 'L' ? 1 : -1
        const ankle = this.root.localToWorld(a.set(side * 0.105, this.ankleHeight[s], side > 0 ? 0.35 : 0.29))
        this.limb(s + '_Thigh', s + '_Calf', s + '_Foot', ankle, bend.set(0, 0.1, 1).applyQuaternion(this.root.quaternion), 1)
        this.set(this.bones[s + '_Foot'], q2.copy(this.root.quaternion).multiply(this.restingFeet[s]), 1)
        // Rest each hand on its thigh after adjusting the knees to this bench.
        const wrist = this.bones[s + '_Thigh'].getWorldPosition(a)
        wrist.lerp(this.bones[s + '_Calf'].getWorldPosition(b), 0.45)
        wrist.y += 0.115
        this.limb(s + '_UpperArm', s + '_Forearm', s + '_Hand', wrist, bend.set(side, -0.5, -0.5).applyQuaternion(this.root.quaternion), 1)
        const palm = this.benchPalm
        palm.to.set(-side * 0.10, -0.16, 1).applyQuaternion(this.root.quaternion)
        palm.thumb.set(-side, 0.14, 0).applyQuaternion(this.root.quaternion)
        this.hold(s, palm, 1)
      }
    }
      if ((this.ground || this.dip > 0.002) && this.anim !== 'sit' && !air) this.stand(dt)
    }
    for (const s of ['L', 'R'] as const) {
      const to = this.hands[s]
      this.reach[s] += ((to ? 1 : 0) - this.reach[s]) * ease(10)
      if (to) { this.aimed[s].copy(to); this.held2[s] = this.grips[s] }
      if (this.reach[s] <= 0.02) continue
      const w = this.reach[s] * this.reach[s] * (3 - 2 * this.reach[s])
      this.limb(s + '_UpperArm', s + '_Forearm', s + '_Hand', this.aimed[s], bend.set(s === 'L' ? 0.5 : -0.5, -0.6, -0.6).applyQuaternion(this.root.quaternion), w)
      const g = this.held2[s]
      if (g) this.hold(s, g, w)
    }
  }
  // Letting go eases back from the last place the hand was
  private aimed = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  /** Turns the hand and closes its fingers. Fingers lie along x and the thumb is on the z side. */
  private hold(s: 'L' | 'R', g: Grip, w: number) {
    const hand = this.bones[s + '_Hand'], side = s === 'R' ? 1 : -1
    if (!hand) return
    way.copy(g.to).normalize(); end.copy(g.thumb).multiplyScalar(side); end.addScaledVector(way, -end.dot(way)).normalize(); knee.crossVectors(end, way)
    this.set(hand, q2.setFromRotationMatrix(turned.makeBasis(way, knee, end)), w)
    for (let f = 0; f < 5; f++) for (const [k, by] of (f ? CURL : THUMB).entries()) {
      const bone = this.bones[`${s}_Finger${f}${k || ''}`]
      if (!bone || (!f && !k)) continue
      if (!this.undo.has(bone)) this.undo.set(bone, bone.quaternion.clone())
      bone.quaternion.slerp(q1.setFromAxisAngle(OUT, by * side * (f ? g.close * (1 + (f - 2) * 0.06) : g.thumbs ?? g.close)), w)
    }
  }
  private mix(want: Record<string, number>, rate: number) {
    for (const name of Object.keys(want)) if (!this.weights.has(name)) { this.weights.set(name, 0); this.actions.get(name)!.reset().play() }
    let sum = 0
    for (const [name, w] of this.weights) { const v = w + ((want[name] ?? 0) - w) * rate; this.weights.set(name, v); sum += v }
    for (const [name, w] of this.weights) {
      const act = this.actions.get(name)!
      if (w < 0.004 && !want[name]) { act.stop(); this.weights.delete(name); continue }
      act.setEffectiveWeight(w / (sum || 1))
      const lead = this.lead[name]
      if (lead !== undefined) { act.timeScale = 0; act.time = ((this.stride + lead) % 1) * act.getClip().duration }
    }
  }
  /** Turns a bone in world space and remembers how the recording had it. */
  private set(bone: THREE.Object3D, world: THREE.Quaternion, w: number) {
    if (!this.undo.has(bone)) this.undo.set(bone, bone.quaternion.clone())
    bone.parent!.getWorldQuaternion(q0).invert()
    bone.quaternion.slerp(q0.multiply(world), w)
  }
  private along(name: string, dir: THREE.Vector3, w: number) {
    const bone = this.bones[name]
    if (!bone?.parent) return
    bone.updateWorldMatrix(true, false)
    bone.getWorldQuaternion(q1)
    b.copy(RIGHT).applyQuaternion(q1)
    this.set(bone, q2.setFromUnitVectors(b, dir).multiply(q1), w)
  }
  /** Turns a bone so its length points along a direction in the character's own frame. */
  private aim(name: string, x: number, y: number, z: number, w = this.pose) { this.along(name, a.set(x, y, z).normalize().applyQuaternion(this.root.quaternion), w) }
  private twist(name: string, by: number) {
    const bone = this.bones[name]
    if (!bone?.parent) return
    bone.updateWorldMatrix(true, false)
    this.set(bone, q2.setFromAxisAngle(UP, by).multiply(bone.getWorldQuaternion(q1)), 1)
  }
  /** Bends an arm or leg so its end reaches a point, with the joint pushed towards pole. */
  private limb(top: string, mid: string, tip: string, to: THREE.Vector3, pole: THREE.Vector3, w = 1) {
    const t = this.bones[top], m = this.bones[mid], e = this.bones[tip]
    if (!t || !m || !e) return
    e.updateWorldMatrix(true, false)
    hip.setFromMatrixPosition(t.matrixWorld); knee.setFromMatrixPosition(m.matrixWorld); end.setFromMatrixPosition(e.matrixWorld)
    const l1 = hip.distanceTo(knee), l2 = knee.distanceTo(end)
    way.subVectors(to, hip)
    const d = THREE.MathUtils.clamp(way.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.003)
    way.normalize()
    pole.addScaledVector(way, -pole.dot(way)).normalize()
    const c = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
    knee.copy(way).multiplyScalar(l1 * c).addScaledVector(pole, l1 * Math.sqrt(1 - c * c))
    end.copy(way).multiplyScalar(d).sub(knee).normalize()
    this.along(top, knee.normalize(), w)
    this.along(mid, end, w)
  }
  /** Puts each foot on the floor beneath it, and bends the knees on landing. */
  private stand(dt: number) {
    const dip = this.dip + (this.landing < 1 ? Math.sin(Math.PI * Math.sqrt(this.landing)) * 0.16 : 0), at = { L: new THREE.Vector3(), R: new THREE.Vector3() }
    this.root.updateMatrixWorld(true)
    for (const s of ['L', 'R'] as const) {
      this.bones[s + '_Foot'].getWorldPosition(at[s])
      const to = this.ground ? THREE.MathUtils.clamp(this.ground(at[s].x, at[s].z, this.root.position.y) - this.root.position.y, -0.45, 0.45) : 0
      this.lift[s] += (to - this.lift[s]) * (1 - Math.exp(-dt * 16))
    }
    const { L, R } = this.lift
    if (Math.abs(L) < 0.012 && Math.abs(R) < 0.012 && !dip) return
    this.tilt.position.y = Math.min(L, R, 0) - dip
    for (const s of ['L', 'R'] as const) {
      const foot = this.bones[s + '_Foot'], flat = foot.getWorldQuaternion(new THREE.Quaternion())
      at[s].y += this.lift[s]
      this.limb(s + '_Thigh', s + '_Calf', s + '_Foot', at[s], bend.set(0, 0.15, 1).applyQuaternion(this.root.quaternion))
      foot.updateWorldMatrix(true, false)
      this.set(foot, flat, 1)
    }
  }
  /** Moves the hips onto the seat, bends the back towards the bars and puts the feet where they belong. */
  private saddle(r: NonNullable<Person['rider']>) {
    this.tilt.rotation.set(r.pitch * r.w, 0, r.roll * r.w)
    this.root.updateMatrixWorld(true)
    this.tilt.position.copy(this.bones.Pelvis.getWorldPosition(a).negate().add(r.hip).multiplyScalar(r.w).applyQuaternion(q1.copy(this.root.quaternion).invert()))
    this.root.updateMatrixWorld(true)
    this.pitch('Spine', r.fold * 0.6 * r.w); this.pitch('Spine1', r.fold * 0.4 * r.w); this.pitch('Head', -r.fold * 0.7 * r.w)
    for (const s of ['L', 'R'] as const) {
      this.limb(s + '_Thigh', s + '_Calf', s + '_Foot', r[s], bend.set(s === 'L' ? 0.1 : -0.1, 0.4, 1).applyQuaternion(this.root.quaternion), r.w)
      // Toes point ahead and a little down
      const foot = this.bones[s + '_Foot']
      foot.updateWorldMatrix(true, false)
      this.along(s + '_Foot', b.set(0, -0.97, -0.22).normalize().applyQuaternion(this.root.quaternion).clone(), r.w)
    }
  }
  /** How far the knees bend, in metres. */
  private dip = 0
  private acting = false
  private act2 = { L: new THREE.Vector3(), R: new THREE.Vector3(), gL: { to: new THREE.Vector3(), thumb: new THREE.Vector3(), close: 0 } as Grip, gR: { to: new THREE.Vector3(), thumb: new THREE.Vector3(), close: 0 } as Grip }
  /** Arms, knees and shoulders for the dance, the laugh and the namaste, on top of the recording. */
  private act(air: boolean) {
    const kind = air || this.pace > 0.2 ? '' : this.anim, t = this.clock, in1 = Math.min(1, t * 2.5)
    if (kind !== 'dance' && kind !== 'laugh' && kind !== 'namaste') {
      if (this.acting) { this.acting = false; this.part(); this.hands.L = this.grips.L = undefined }
      this.dip *= 0.8
      return
    }
    this.acting = true
    const m = this.act2, put = (s: 'L' | 'R', x: number, y: number, z: number, to: [number, number, number], thumb: [number, number, number], close: number) => {
      const o = s === 'L' ? 1 : -1, g = s === 'L' ? m.gL : m.gR
      m[s].set(x * o, y, z).applyQuaternion(this.root.quaternion).add(this.root.position); this.hands[s] = m[s]
      g.to.set(to[0] * o, to[1], to[2]).applyQuaternion(this.root.quaternion); g.thumb.set(thumb[0] * o, thumb[1], thumb[2]).applyQuaternion(this.root.quaternion); g.close = close; this.grips[s] = g
    }
    if (kind === 'dance') {
      // Two beats a second: arms up and pumping, then side to side, then clapping, four beats each
      const beat = t * 2, bounce = Math.abs(Math.sin(beat * Math.PI)), part = Math.floor(beat / 8) % 3, sway = Math.sin(beat * Math.PI)
      this.dip = (0.03 + bounce * 0.055) * in1
      this.twist('Spine', sway * 0.16 * in1); this.twist('Head', -sway * 0.12 * in1)
      this.tilt.rotation.z += sway * 0.035 * in1
      if (part === 0) for (const [s, o] of [['L', 1], ['R', -1]] as const) put(s, 0.36, 1.66 + bounce * 0.13, 0.16 + o * sway * 0.05, [-0.25, 1, 0.05], [-0.4, 0, -1], 0.12)
      else if (part === 1) for (const [s, o] of [['L', 1], ['R', -1]] as const) { const up = 0.5 + 0.5 * o * sway; put(s, 0.34 - up * 0.08, 1.12 + up * 0.55, 0.3, [-0.3, 0.6 + up * 0.5, 0.55], [-0.7, 0.4, 0], 0.75) }
      else for (const s of ['L', 'R'] as const) { const gap = 0.03 + (1 - bounce) * 0.17; put(s, gap, 1.38, 0.36, [-0.12, 0.85, 0.5], [0, 0.5, -0.85], 0.06) }
    } else if (kind === 'laugh') {
      // Doubles over a little, one hand on the belly and one on the knee side, shoulders shaking
      const go = Math.sin(Math.min(1, t / 5) * Math.PI) ** 0.5, shake = Math.sin(t * 27) * go
      this.dip = 0.05 * go
      this.pitch('Spine', 0.2 * go + shake * 0.018); this.pitch('Spine1', 0.14 * go + shake * 0.02); this.pitch('Head', (Math.sin(t * 2.1) * 0.16 - 0.24) * go)
      put('R', 0.02, 1.08, 0.24 + go * 0.05, [-0.95, 0.05, 0.1], [0, 1, 0.1], 0.2)
      put('L', 0.2, 1.0, 0.2 + go * 0.06, [-0.9, 0.05, 0.3], [0, 1, 0.1], 0.2)
    } else {
      // Palms together at the chest with a small bow
      const bow = THREE.MathUtils.smoothstep(t, 0.45, 0.95) - THREE.MathUtils.smoothstep(t, 1.7, 2.2)
      this.pitch('Spine', bow * 0.16); this.pitch('Head', bow * 0.24)
      if (t < 2.3) for (const s of ['L', 'R'] as const) put(s, 0.02, 1.24 - bow * 0.03, 0.25 + bow * 0.06, [-0.02, 1, 0.22], [0, 0.22, -1], 0.03)
      else this.hands.L = this.hands.R = undefined
    }
  }
  /** Bends a bone forward. */
  private pitch(name: string, by: number) {
    const bone = this.bones[name]
    if (!bone?.parent) return
    bone.updateWorldMatrix(true, false)
    this.set(bone, q2.setFromAxisAngle(b.copy(RIGHT).applyQuaternion(this.root.quaternion), by).multiply(bone.getWorldQuaternion(q1)), 1)
  }
  private shape(air: boolean) {
    const p = this.phase
    if (air && this.anim !== 'throw') { this.aim('L_Thigh', 0.05, -1, 0.5, 0.6 * this.pose); this.aim('R_Thigh', -0.05, -1, -0.1, 0.5 * this.pose); this.aim('L_UpperArm', 0.75, -0.45, -0.25, 0.55 * this.pose); this.aim('R_UpperArm', -0.75, -0.35, 0.4, 0.55 * this.pose); return }
    if (this.anim === 'lift') {
      // Overhead press: elbows down by the ribs, then arms straight up
      const e = p * p * (3 - 2 * p)
      for (const [s, o] of [['L', 1], ['R', -1]] as const) {
        this.aim(s + '_UpperArm', o * 0.75, THREE.MathUtils.lerp(-0.55, 0.95, e), 0.35 * (1 - e))
        this.aim(s + '_Forearm', o * THREE.MathUtils.lerp(0.1, 0.12, e), 1, THREE.MathUtils.lerp(0.3, 0.02, e))
      }
    } else if (this.anim === 'throw') {
      const e = Math.min(1, p)
      this.aim('R_UpperArm', -0.3, THREE.MathUtils.lerp(-0.2, 0.9, e), 0.8); this.aim('R_Forearm', 0.05, THREE.MathUtils.lerp(0.75, 0.9, e), 0.5)
      this.aim('L_UpperArm', 0.35, THREE.MathUtils.lerp(-0.2, 0.6, e), 0.8); this.aim('L_Forearm', -0.25, THREE.MathUtils.lerp(0.7, 0.8, e), 0.5)
    } else if (this.anim === 'bat') {
      // Phase 0 is the stance, 1 is the follow-through across the body
      const e = p < 0.01 ? 0 : p, x = THREE.MathUtils.lerp(-0.5, 0.75, e), y = THREE.MathUtils.lerp(-0.85, 0.15, Math.max(0, e * 1.6 - 0.6)), z = 0.35 + Math.sin(e * Math.PI) * 0.8
      this.aim('R_UpperArm', x, y, z); this.aim('R_Forearm', x + 0.15, y - 0.1, z); this.aim('L_UpperArm', x * 0.8 - 0.1, y, z); this.aim('L_Forearm', x - 0.35, y - 0.1, z)
    } else if (this.anim === 'swing') {
      const e = p, y = THREE.MathUtils.lerp(0.9, -0.15, e)
      this.aim('R_UpperArm', -0.45, y * 0.8, 0.3 + e * 0.5); this.aim('R_Forearm', -0.05 + e * 0.25, y, THREE.MathUtils.lerp(-0.25, 0.9, e))
    } else if (this.anim === 'kick') {
      // Phase 0 draws the leg back, 1 is the follow-through
      const e = p * p * (3 - 2 * p), w = this.pose * (p > 0.8 ? (1 - p) * 5 : 1)
      this.aim('R_Thigh', -0.08, -1, THREE.MathUtils.lerp(-0.55, 1.15, e), w); this.aim('R_Calf', -0.05, -1, THREE.MathUtils.lerp(-1.5, 0.9, Math.min(1, e * 1.15)), w)
      this.aim('L_UpperArm', 0.7, -0.5, THREE.MathUtils.lerp(0.6, -0.2, e), w * 0.8); this.aim('R_UpperArm', -0.7, -0.5, THREE.MathUtils.lerp(-0.4, 0.4, e), w * 0.8)
    }
  }
  /** Brings the right hands of two people together for a handshake, high five or fist bump. Both use the same clock, so they meet in time. */
  greet(other?: Person) {
    const t = this.clock, me = this.root.position, kind = this.anim, y0 = this.root.rotation.y, ease = THREE.MathUtils.smoothstep
    const go = this.fore, left = this.side
    if (other) go.set(other.root.position.x - me.x, 0, other.root.position.z - me.z); else go.set(Math.sin(y0) * 0.9, 0, Math.cos(y0) * 0.9)
    const half = go.length() / 2, floor = other ? (other.root.position.y - me.y) / 2 : 0, w = this.touch, g = this.grip
    go.normalize(); left.set(go.z, 0, -go.x)
    let until = 1.5, near = 0
    if (kind === 'shake') {
      // Thumbs up, palms flat together, then three small pumps
      until = 2.3; near = ease(t, 0.1, 0.6)
      const pump = t > 0.65 && t < 2 ? Math.sin((t - 0.65) * 13.96) * 0.032 * Math.min(1, (2 - t) * 3) : 0
      g.to.copy(go).multiplyScalar(0.93).addScaledVector(left, 0.36); g.to.y = 0.05 + pump * 1.5
      g.thumb.copy(UP); g.close = 0.1 + near * 0.27; g.thumbs = 0.15 + near * 0.35
      w.copy(go).multiplyScalar(half - (1 - near) * 0.12).addScaledVector(g.to, -0.07)
      w.addScaledVector(left, -0.93 * PALM).addScaledVector(go, 0.36 * PALM); w.y += 1.03 + pump
    } else if (kind === 'five') {
      // Drawn back beside the head, a clap at 0.62 seconds, then away again
      near = ease(t, 0.38, 0.62) - ease(t, 0.74, 1.15)
      g.to.copy(UP).addScaledVector(go, (near - 0.75) * 0.5); g.thumb.copy(left); g.close = 0.04; g.thumbs = 0
      w.copy(go).multiplyScalar(half - PALM - (1 - near) * 0.24).addScaledVector(left, (1 - near) * -0.12); w.y = 1.5 + near * 0.05
    } else {
      // Drawn back to the ribs, knuckles touch at 0.6 seconds, then the hands open as they part
      near = ease(t, 0.35, 0.6) - ease(t, 0.8, 1.2)
      const open = ease(t, 0.85, 1.15)
      g.to.copy(go); g.to.y = 0.05; g.thumb.copy(left).addScaledVector(UP, 0.5); g.close = 1 - open * 0.9; g.thumbs = 1 - open
      w.copy(go).multiplyScalar(half - 0.106 - (1 - near) * 0.2).addScaledVector(left, (1 - near) * -0.1); w.y = 1.2 + open * 0.08
    }
    w.add(me); w.y += floor
    this.lean = (kind === 'shake' ? near * (1 - ease(t, 1.9, 2.4)) : near) * 0.055
    this.hands.R = t < until ? w : undefined; this.grips.R = t < until ? g : undefined
  }
  /** Lets go after a greeting. */
  part() { this.hands.R = this.grips.R = undefined; this.lean = 0 }
  private fore = new THREE.Vector3()
  private side = new THREE.Vector3()
  private grip: Grip = { to: new THREE.Vector3(), thumb: new THREE.Vector3(), close: 0, thumbs: 0 }
  private touch = new THREE.Vector3()
  dispose() { this.undress(); this.mixer.stopAllAction(); this.root.removeFromParent() }
}

const leads = new Map<string, number>()
let blob: THREE.MeshBasicMaterial | undefined
function blobMaterial() {
  if (blob) return blob
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 2, 32, 32, 32)
  r.addColorStop(0, 'rgba(0,0,0,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return (blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
}
