import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import type { Lamp } from './campus'
import type { Materials } from './materials'
import { DAY_SECONDS } from './plan'

const LAT = (17.6 * Math.PI) / 180
const mix = THREE.MathUtils.lerp
const step = THREE.MathUtils.smoothstep

/** One campus day lasts 15 minutes and is the same moment for everyone. Daylight gets ten of them. */
export function hourAt(serverMs: number) {
  const t = ((serverMs / 1000) % DAY_SECONDS) / DAY_SECONDS
  return t < 0.68 ? 5.5 + (t / 0.68) * 13.5 : (19 + ((t - 0.68) / 0.32) * 10.5) % 24
}
/** Midnight as a share of the campus day. */
export const MIDNIGHT = 0.68 + (0.32 * 5) / 10.5
/** 0 while the lamps are off and 1 while they burn: on at 6 PM, off again just before 6 AM. */
export const lampsAt = (hour: number) => (hour >= 12 ? step(hour, 18, 18.1) : 1 - step(hour, 5.8, 6))
export const clockText = (h: number) => {
  const m = Math.floor((h % 1) * 60), q = Math.floor(h)
  return `${q % 12 || 12}:${String(m - (m % 5)).padStart(2, '0')} ${q < 12 ? 'AM' : 'PM'}`
}
/** Sun direction over Hyderabad in late December, in campus axes: +z north, -x east. */
export function sunAt(hour: number, out = new THREE.Vector3()) {
  const dec = (-23.3 * Math.PI) / 180, H = ((hour - 12.2) / 24) * Math.PI * 2
  const up = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H)
  const north = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(H)
  return out.set(Math.cos(dec) * Math.sin(H), up, north).normalize()
}

export class DayNight {
  sun = new THREE.DirectionalLight(0xffffff, 3)
  fill = new THREE.HemisphereLight(0xbfd6ff, 0x8a6b52, 0.4)
  night = 0
  hour = 12
  private dir = new THREE.Vector3()
  private moonDir = new THREE.Vector3()
  private lightDir = new THREE.Vector3()
  private shadowRight = new THREE.Vector3()
  private shadowUp = new THREE.Vector3()
  private sky = new Sky()
  private envSky = new Sky()
  private envScene = new THREE.Scene()
  private envGround: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>
  private pmrem: THREE.PMREMGenerator
  private target?: THREE.WebGLCubeRenderTarget
  private cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false })
  private eye = new THREE.CubeCamera(0.1, 1000, this.cube)
  private lastEnv = -99
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private points: THREE.PointLight[] = []
  private inside = 0
  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private mats: Materials, private lamps: Lamp[], pointCount: number, public shadowSpan = 70) {
    this.pmrem = new THREE.PMREMGenerator(renderer)
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms
      u.rayleigh.value = 1.1; u.mieCoefficient.value = 0.0036; u.mieDirectionalG.value = 0.8
      // The foreground sky layer composites both discs behind one moving cloud layer.
      u.showSunDisc.value = 0
      u.cloudCoverage.value = 0
    }
    // Keep the solar disc distinguishable inside the atmospheric halo on an SDR display.
    this.sky.material.fragmentShader = this.sky.material.fragmentShader.replace(
      'gl_FragColor = vec4( texColor, 1.0 );',
      'gl_FragColor = vec4(texColor / (1.0 + dot(texColor, vec3(.21, .72, .07)) / 2.8), 1.0);',
    )
    // Shade on real walls is nearly grey, so the light taken from the sky keeps only a little of its blue
    this.envSky.material.uniforms.nightBlend = { value: 0 }
    this.envSky.material.fragmentShader = 'uniform float nightBlend;\n' + this.envSky.material.fragmentShader.replace(
      'gl_FragColor = vec4( texColor, 1.0 );',
      `vec3 skyLight = mix(vec3(dot(texColor, vec3(.3, .5, .2))), texColor, .28);
       gl_FragColor = vec4(mix(skyLight, vec3(.02, .03, .06), nightBlend), 1.0);`,
    )
    this.sky.scale.setScalar(4000)
    this.envSky.scale.setScalar(900)
    this.envGround = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8d7462, side: THREE.BackSide }))
    this.envScene.add(this.envSky, this.envGround)
    // Night tint, stars and moving clouds over the physical sky
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      uniforms: { time: { value: 0 }, night: { value: 0 }, sun: { value: this.dir }, moon: { value: this.moonDir }, warm: { value: 0 }, day: { value: 1 }, dusk: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform float time,night,warm,day,dusk; uniform vec3 sun,moon;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float a=0.,b=.5; for(int k=0;k<5;k++){ a+=b*n(p); p=p*2.03+17.; b*=.5; } return a; }
        void main(){
          vec3 v=normalize(d); float up=max(v.y,0.);
          vec3 col=vec3(.012,.02,.05)*(1.-up*.45); float a=night*.985;
          // Afterglow, strongest low down and towards the sun
          float glow=.35+.65*pow(max(dot(normalize(v.xz+vec2(.0001)),normalize(sun.xz+vec2(.0001)))*.5+.5,0.),2.);
          vec3 dusky=mix(vec3(1.5,.62,.24)*glow+vec3(.16,.14,.2),vec3(.13,.2,.42),smoothstep(0.,.42,up));
          col=mix(col,dusky,dusk); a=max(a,dusk*.94);
          if(night>.05){ vec3 q=floor(v*210.); float s=h(q.xy+q.z*7.3); vec3 c=fract(v*210.)-.5; float st=smoothstep(.9965,1.,s)*(1.-smoothstep(.05,.42,length(c))); col+=st*vec3(.9,.95,1.)*night*smoothstep(.02,.2,v.y); }
          // Angular distances keep both discs in the same direction from anywhere on campus.
          float solarDistance=length(v-sun);
          float sunEdge=max(fwidth(solarDistance),.0003);
          float solar=(1.-smoothstep(.012-sunEdge,.012+sunEdge,solarDistance))*smoothstep(-.003,.006,v.y);
          if(solar>0.){
            col=mix(col,mix(vec3(5.,1.65,.5),vec3(10.,9.,7.),smoothstep(.015,.22,sun.y)),solar);
            a=mix(a,1.,solar);
          }
          float lunarDistance=length(v-moon);
          float moonEdge=max(fwidth(lunarDistance),.0003);
          float lunar=(1.-smoothstep(.013-moonEdge,.013+moonEdge,lunarDistance))*smoothstep(-.003,.008,v.y);
          if(lunar>0.){
            vec3 right=normalize(cross(vec3(0.,1.,0.),moon));
            vec2 uv=vec2(dot(v,right),dot(v,cross(moon,right)))/.013;
            float limb=sqrt(max(0.,1.-dot(uv,uv)));
            float maria=.68+.32*fbm(uv*4.+17.);
            col=mix(col,vec3(1.16,1.19,1.28)*maria*(.66+.34*limb),lunar);
            a=mix(a,1.,lunar);
          }
          if(v.y>.015){
            vec2 p=v.xz/(v.y+.09)*1.05+vec2(time*.0045,time*.002);
            float f=fbm(p*1.15), c=smoothstep(.5,.78,f)*smoothstep(.015,.2,v.y);
            float f2=fbm(p*1.15+normalize(sun.xz+vec2(.001))*.16);
            float lit=clamp(.72+(f-f2)*2.4,.7,1.12);
            vec3 cloud=mix(vec3(.86,.88,.92),vec3(1.0,.62,.43),warm)*lit*mix(.05,1.,day);
            float ca=c*.92; col=mix(col,cloud,ca); a=max(a,ca);
          }
          gl_FragColor=vec4(col,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    this.dome.renderOrder = 1; this.dome.frustumCulled = false
    this.sky.renderOrder = 0
    this.sun.castShadow = true
    this.sun.shadow.radius = 2.2
    this.sun.shadow.bias = -0.00015; this.sun.shadow.normalBias = 0.035
    this.setShadow(2048)
    scene.add(this.sky, this.dome, this.sun, this.sun.target, this.fill)
    scene.fog = new THREE.FogExp2(0xbcd0e4, 0.0021)
    for (let k = 0; k < pointCount; k++) { const p = new THREE.PointLight(0xffffff, 0, 22, 1.7); this.points.push(p); scene.add(p) }
  }
  setShadow(size: number) {
    const s = this.sun.shadow
    if (s.mapSize.x === size) return
    s.mapSize.set(size, size)
    s.map?.dispose(); s.map = null
    const c = s.camera, r = this.shadowSpan
    c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 1; c.far = 420; c.updateProjectionMatrix()
  }
  update(dt: number, serverMs: number, focus: THREE.Vector3, indoors: boolean, hourOverride?: number) {
    const hour = (this.hour = hourOverride ?? hourAt(serverMs)), up = sunAt(hour, this.dir).y
    // A full moon opposite the sun gives the game a continuous, repeatable lunar arc.
    this.moonDir.copy(this.dir).negate()
    const day = step(up, -0.2, 0.14), night = (this.night = 1 - step(up, -0.28, 0)), lamps = lampsAt(hour), warm = step(up, -0.12, 0.02) * (1 - step(up, 0.08, 0.36))
    const dusk = step(up, -0.3, -0.04) * (1 - step(up, 0.05, 0.26))
    this.inside += ((indoors ? 1 : 0) - this.inside) * Math.min(1, dt * 3)
    const skySun = this.sky.material.uniforms.sunPosition.value as THREE.Vector3
    skySun.copy(this.dir).setY(Math.max(this.dir.y, -0.08))
    const d = this.dome.material.uniforms
    d.time.value = (serverMs / 1000) % 100000; d.night.value = night; d.warm.value = warm; d.day.value = Math.max(day, 0.05); d.dusk.value = dusk
    // Reuse one shadow map. Both sources fade to zero at the horizon before the hand-off.
    const moonlit = up < 0
    this.lightDir.copy(moonlit ? this.moonDir : this.dir)
    this.sun.color.setHex(0x9db8ff)
    if (!moonlit) this.sun.color.setRGB(1, mix(0.94, 0.62, warm), mix(0.85, 0.34, warm))
    this.sun.intensity = moonlit ? 1.7 * step(-up, 0.008, 0.22) : 5.45 * step(up, 0.008, 0.22)
    // Snap in the shadow camera's right/up plane, where one unit here is one texture pixel.
    const texel = 2 * this.shadowSpan / this.sun.shadow.mapSize.x
    this.shadowRight.set(this.lightDir.z, 0, -this.lightDir.x).normalize()
    this.shadowUp.crossVectors(this.lightDir, this.shadowRight)
    const x = focus.dot(this.shadowRight), y = focus.dot(this.shadowUp)
    const target = this.sun.target.position.copy(focus)
    target.addScaledVector(this.shadowRight, Math.round(x / texel) * texel - x)
    target.addScaledVector(this.shadowUp, Math.round(y / texel) * texel - y)
    this.sun.position.copy(target).addScaledVector(this.lightDir, 210)
    this.fill.intensity = mix(0.85, mix(0.30, 0.16, this.inside), day) + dusk * 1.5
    this.fill.color.setRGB(mix(mix(0.3, 0.95, day), 1, dusk * 0.8), mix(mix(0.4, 0.96, day), 0.78, dusk * 0.8), 1 - dusk * 0.3)
    this.scene.environmentIntensity = mix(mix(1.5, 0.62, day), mix(0.4, 0.55, day), this.inside)
    const fog = this.scene.fog as THREE.FogExp2
    fog.color.setRGB(mix(0.012, mix(0.55, 0.78, warm), day), mix(0.018, mix(0.66, 0.62, warm), day), mix(0.035, mix(0.76, 0.52, warm), day))
    this.renderer.toneMappingExposure = mix(mix(1.05, 0.70, day) * (1 - 0.13 * step(up, 0.5, 0.8)) + 0.2 * (1 - step(up, 0.2, 0.42)) * day, mix(0.8, 0.66, day), this.inside)
    this.mats.litglass.emissiveIntensity = lamps * 1.5
    this.mats.lamp.emissiveIntensity = 0.6 + lamps * 4
    if (Math.abs(hour - this.lastEnv) > (this.dir.y < 0.3 ? 0.12 : 0.3) || !this.target) this.bake(hour, day, night)
    this.light(focus, lamps)
  }
  /** Draws the sky's light again, for example after the browser lost the graphics card for a moment. */
  refresh() { this.target = undefined; this.lastEnv = -99 }
  private bake(hour: number, day: number, night: number) {
    this.lastEnv = hour
    const u = this.envSky.material.uniforms
    ;(u.sunPosition.value as THREE.Vector3).copy(this.dir).setY(Math.max(this.dir.y, 0.01))
    this.envGround.material.color.setRGB(mix(0.01, 0.36, day), mix(0.012, 0.29, day), mix(0.02, 0.23, day))
    u.nightBlend.value = night
    this.envSky.visible = night < 1
    this.envScene.background = new THREE.Color(0.02, 0.03, 0.06)
    const exp = this.renderer.toneMappingExposure
    this.eye.update(this.renderer, this.envScene)
    this.renderer.toneMappingExposure = exp
    // Always the same texture. A new one each time would make every material on campus prepare itself again, which drops frames
    this.target = this.pmrem.fromCubemap(this.cube.texture, this.target)
    this.scene.environment = this.target.texture
  }
  /** Hands the few real lights to whichever lamps are nearest. */
  private light(f: THREE.Vector3, night: number) {
    if (!this.points.length) return
    const near = this.lamps.filter((l) => l.always || night > 0.05).map((l) => ({ l, d: (l.x - f.x) ** 2 + (l.z - f.z) ** 2 + (Math.abs(l.y - f.y - 3) > 5.5 ? 2500 : 0) })).sort((a, b) => a.d - b.d).slice(0, this.points.length)
    this.points.forEach((p, k) => {
      const n = near[k]
      if (!n || n.d > 1600) { p.intensity = 0; return }
      p.position.set(n.l.x, n.l.y, n.l.z); p.color.setHex(n.l.color)
      p.intensity = n.l.power * (n.l.always ? 1 : night) * (1 - step(Math.sqrt(n.d), 26, 40))
    })
  }
}
