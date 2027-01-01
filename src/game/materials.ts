import * as THREE from 'three'

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void
export function canvasTexture(w: number, h: number, draw: Draw, repeat = false) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Halves large pictures before they reach the graphics card, for phones with little memory. */
export function shrink(root: THREE.Object3D) {
  root.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material].flat()) {
      if (!m) continue
      for (const t of Object.values(m) as THREE.Texture[]) {
        const i = t?.isTexture && (t.image as (CanvasImageSource & { width: number; height: number }) | null)
        // Boards are drawn on again later, so they keep their canvas
        if (!i || t.userData.keep || small.has(t.source) || !(i.width > 256 && i.height > 100)) continue
        small.add(t.source)
        const c = document.createElement('canvas')
        c.width = Math.ceil(i.width / 2); c.height = Math.ceil(i.height / 2)
        c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height)
        t.image = c; t.anisotropy = 2; t.needsUpdate = true
      }
    }
  })
}
const small = new WeakSet<object>()

/** Everything glowing after dark shares these, so the day cycle can switch them on together. */
export type Materials = Record<string, THREE.MeshStandardMaterial>

export function makeMaterials(base: string, loader: THREE.TextureLoader) {
  const tex = (name: string, srgb: boolean) => {
    const t = loader.load(`${base}tex/${name}.webp`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const sets = new Map<string, Partial<THREE.MeshStandardMaterialParameters>>()
  const set = (id: string) => {
    let s = sets.get(id)
    if (!s) sets.set(id, (s = { map: tex(id + '_d', true), normalMap: tex(id + '_n', false), roughnessMap: tex(id + '_r', false) }))
    return s
  }
  const m: Materials = {}
  const surface = (name: string, id: string, color: number, size: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    m[name] = new THREE.MeshStandardMaterial({ ...set(id), color, ...extra })
    m[name].userData.size = size
  }
  const plain = (name: string, color: number, roughness = 0.7, extra: THREE.MeshStandardMaterialParameters = {}) => {
    m[name] = new THREE.MeshStandardMaterial({ color, roughness, ...extra })
  }
  // Outside
  surface('white', 'plaster', 0xe9f1ff, 3)
  // The photographed tile covers two metres. Its roughness is nearly uniform.
  const facadeFinish = {
    map: tex('exterior-plaster_d', true),
    normalMap: tex('exterior-plaster_n', false),
    normalScale: new THREE.Vector2(0.68, 0.68),
    roughness: 0.92,
  }
  m.ivory = new THREE.MeshStandardMaterial({ ...facadeFinish, color: 0xfff2d9 })
  m.pale = new THREE.MeshStandardMaterial({ ...facadeFinish, color: 0xe6e8e2 })
  m.ivory.userData.size = m.pale.userData.size = 2
  surface('grey', 'plaster', 0xb8bfc8, 3)
  surface('blue', 'plaster', 0x5f97d8, 3)
  surface('steelblue', 'plaster', 0xa6d2ee, 3)
  surface('teal', 'plaster', 0x3b7fa6, 3)
  surface('cream', 'plaster', 0xfbeed2, 3)
  surface('redbrown', 'plaster', 0xa8583c, 3)
  surface('boundary', 'boundary', 0xe6e6e6, 2.5)
  surface('drive', 'drive', 0xe9ecf2, 2.4)
  surface('concrete', 'greywall', 0xdcdcda, 4)
  surface('brick', 'brick', 0xffc4b4, 1.6)
  surface('steps', 'plaster', 0xa94a3c, 2)
  surface('roof', 'roof', 0xffffff, 2, { metalness: 0.1, roughness: 0.5 })
  surface('redroof', 'roof', 0xc6574a, 2)
  surface('rust', 'rust', 0xffffff, 2)
  surface('grass', 'grass', 0xb9d48c, 2.2)
  surface('soil', 'earth', 0x9a6a4c, 2)
  // Sun and rain leave marks: blotches, streaks running down walls and splash dirt at the foot.
  // Paving gets uneven patches so its tile does not visibly repeat.
  const weather = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = 'varying vec3 wornAt; varying vec3 wornFace;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\n wornAt = (modelMatrix * vec4(transformed, 1.)).xyz; wornFace = mat3(modelMatrix) * normal;')
    shader.fragmentShader = `varying vec3 wornAt; varying vec3 wornFace;
      float wh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }
      ` + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        float wall = 1. - smoothstep(.3, .7, abs(normalize(wornFace).y));
        vec2 side = vec2(wornAt.x + wornAt.z, wornAt.y);
        float blotch = wn(mix(wornAt.xz * .22, side * .35, wall)) * .65 + wn(mix(wornAt.xz * 1.1, side * 1.4, wall)) * .35;
        float streak = smoothstep(.52, .9, wn(vec2(side.x * 2.6, side.y * .16))) * wn(side * vec2(.3, .45) + 7.);
        float foot = (1. - smoothstep(-.1, 1.3, wornAt.y)) * (.5 + .5 * wn(side * 2.2));
        diffuseColor.rgb *= mix(.86, 1.06, blotch);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.62, .6, .55), wall * clamp(streak * .75 + foot * .6, 0., 1.));
        // Less sky reaches the last half metre above the ground
        float contact = smoothstep(-.3, -.05, wornAt.y) * (1. - smoothstep(0., .75, wornAt.y));
        diffuseColor.rgb *= 1. - wall * contact * .3;
      }`)
  }
  for (const name of ['white', 'ivory', 'pale', 'grey', 'blue', 'steelblue', 'teal', 'cream', 'redbrown', 'boundary', 'drive', 'concrete', 'roof', 'redroof']) m[name].onBeforeCompile = weather
  // Inside
  surface('peach', 'plaster', 0xffd9ae, 3)
  surface('dado', 'plaster', 0x6fa6cc, 3)
  surface('room', 'plaster', 0xfff8e2, 3)
  surface('skyblue', 'plaster', 0x86bff5, 3)
  surface('orange', 'plaster', 0xe8683a, 3)
  surface('wood', 'wood', 0xffffff, 2)
  surface('darkwood', 'wood', 0x5e4a42, 2, { roughness: 0.6 })
  surface('panel', 'wood', 0xb08a72, 2.4)
  surface('rubber', 'rubber', 0xffffff, 2)
  surface('maroonwood', 'wood', 0x7c2f2a, 2, { roughness: 0.45 })
  surface('redporch', 'brick', 0x9c4a44, 1.6)
  const fade = canvasTexture(4, 64, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
  })
  // Soft shade under sills, inside window heads and along the foot of walls. Unlit, so it only darkens.
  m.shade = new THREE.MeshBasicMaterial({
    color: 0x000000, map: fade, transparent: true, opacity: 0.68, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  }) as unknown as THREE.MeshStandardMaterial
  m.shade.userData.noShadow = true
  plain('maroon', 0x8f1f28, 0.55)
  plain('dark', 0x23272c, 0.6)
  plain('black', 0x101214, 0.35)
  plain('charcoal', 0x3c4147, 0.55)
  plain('frame', 0x2b3036, 0.5)
  plain('trim', 0xf4f5f6, 0.6)
  plain('steel', 0xc7ccd1, 0.32, { metalness: 0.85 })
  plain('yellow', 0xf0b91d, 0.5)
  plain('ochre', 0xc98f35, 0.7)
  plain('green', 0x1f7a4d, 0.7)
  plain('rubyred', 0x9c2b2f, 0.7)
  plain('ceiling', 0xf3f2ee, 0.95, { emissive: 0xe9eef2, emissiveIntensity: 0.32 })
  plain('beam', 0xf7ccA0, 0.9)
  plain('tealseat', 0x15849c, 0.75)
  plain('blueseat', 0x2a3fb5, 0.75)
  plain('greytop', 0x4a4644, 0.5)
  // Auditorium
  surface('purple', 'plaster', 0x967ab4, 3)
  surface('stagewood', 'wood', 0xd2a878, 2.4, { roughness: 0.45 })
  surface('tier', 'plaster', 0xb59a72, 3)
  plain('purpledeep', 0x4b2d70, 0.75)
  plain('curtain', 0x3c1f5c, 0.95)
  plain('doorpurple', 0x5a3387, 0.55)
  plain('tieredge', 0xd9b54a, 0.7)
  plain('blackceiling', 0x17181b, 0.95)
  plain('palewood', 0xd9bf96, 0.5)
  plain('redseat', 0xa52430, 0.8)
  plain('screen', 0xf4f5f7, 0.9, { emissive: 0xe9edf5, emissiveIntensity: 0.55 })
  plain('warmlight', 0xffffff, 0.5, { emissive: 0xffd9a0, emissiveIntensity: 1.6 })
  plain('lotus', 0xf07a2b, 0.7)
  plain('lotusdeep', 0xd9541e, 0.7)
  plain('lotusleaf', 0x2f9a52, 0.7)
  plain('sage', 0x7f9a94, 0.8)
  plain('turf', 0x4b7443, 0.95)
  plain('courtgreen', 0x1c9a78, 0.6)
  plain('counter', 0xf3efe6, 0.35)
  plain('bark', 0x7b6a58, 0.95)
  plain('glass', 0x34464f, 0.13, { envMapIntensity: 1.25 })
  plain('darkglass', 0x343c3f, 0.14, { metalness: 0.3, envMapIntensity: 0.7 })
  plain('blueglass', 0x456b7a, 0.11, { envMapIntensity: 1.25 })
  plain('litglass', 0x2a2620, 0.2, { emissive: 0xffc677, emissiveIntensity: 0 })
  plain('spandrel', 0x294552, 0.24)
  plain('clear', 0xbfd8e0, 0.05, { transparent: true, opacity: 0.18, side: THREE.DoubleSide })
  // The reflected ray meets the actual driveway tree line, baked looking west across
  // z=5 .. -155 and y=0 .. 16. The existing sky probe supplies the changing daylight.
  const trees = tex('window-trees', false)
  trees.wrapS = trees.wrapT = THREE.ClampToEdgeWrapping
  const roomLight = { value: 0 }
  plain('facadePane', 0x364854, 0.11, {
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  const pane = m.facadePane
  pane.forceSinglePass = true
  pane.userData.noShadow = true
  pane.onBeforeRender = () => { roomLight.value = Math.min(1, m.litglass.emissiveIntensity / 1.5) }
  pane.onBeforeCompile = (shader) => {
    shader.uniforms.driveTrees = { value: trees }
    shader.uniforms.afterDark = roomLight
    shader.vertexShader = 'varying vec3 windowPosition;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\nwindowPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    )
    shader.fragmentShader = `varying vec3 windowPosition;
      uniform sampler2D driveTrees;
      uniform float afterDark;
      float paneHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float paneNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(paneHash(i), paneHash(i+vec2(1,0)), f.x), mix(paneHash(i+vec2(0,1)), paneHash(i+vec2(1,1)), f.x), f.y); }
      ` + shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
        vec3 toEye = normalize(cameraPosition - windowPosition);
        vec3 surfaceNormal = transformDirectionByInverseViewMatrix(normal, viewMatrix);
        vec3 reflected = reflect(-toEye, surfaceNormal);
        float rayLength = (-12. - windowPosition.x) / (abs(reflected.x) > .001 ? reflected.x : .001);
        vec3 treePlane = windowPosition + rayLength * reflected;
        vec2 treeUV = vec2((5. - treePlane.z) / 160., treePlane.y / 16.);
        float canopy = texture2D(driveTrees, clamp(treeUV, 0., 1.)).r;
        canopy *= step(0., rayLength) * step(0., treeUV.x) * step(treeUV.x, 1.) * step(0., treeUV.y) * step(treeUV.y, 1.);
        float fresnel = pow(1. - clamp(abs(dot(toEye, surfaceNormal)), 0., 1.), 5.);
        #ifdef USE_ENVMAP
          vec3 reflectedSky = getIBLRadiance(normalize(vViewPosition), normal, roughnessFactor);
          // No sheet of glass is quite flat, so clouds and skyline bend a little from pane to pane
          vec2 along = vec2(windowPosition.x + windowPosition.z, windowPosition.y);
          vec3 bent = reflected + (vec3(paneNoise(along * .9), paneNoise(along * .7 + 5.), paneNoise(along * .8 + 11.)) - .5) * .22;
          vec2 overhead = bent.xz / (abs(bent.y) + .35) + vec2(along.x * .16, along.y * .3);
          float cloud = smoothstep(.25, .9, paneNoise(overhead * 2.1) * .65 + paneNoise(overhead * 5.3) * .35);
          float skyline = .04 + paneNoise(vec2(bent.x + bent.z, bent.x - bent.z) * 9.) * .16;
          float open = smoothstep(skyline - .07, skyline + .07, bent.y);
          vec3 skyView = reflectedSky * mix(vec3(.74, .9, 1.1), vec3(1.25, 1.25, 1.25), cloud) * mix(1.15, .8, clamp(bent.y, 0., 1.));
          vec3 glazingReflection = mix(reflectedSky * vec3(.36, .42, .36), skyView, open) * mix(vec3(.92, .97, 1.), vec3(.07, .13, .08), canopy);
          #ifdef OPAQUE
            outgoingLight = mix(outgoingLight, glazingReflection, mix(mix(.5, .045, afterDark), .9, fresnel));
          #else
            outgoingLight = glazingReflection + reflectedLight.directSpecular;
          #endif
        #endif
        diffuseColor.a = mix(mix(mix(.29, .66, smoothstep(2.8, 5., windowPosition.y)), .10, afterDark), .9, fresnel);
        #include <opaque_fragment>`,
    )
  }
  // Back-painted panels and modeled upper façades keep their opaque depth.
  // Transparent panes share the reflection and retain a view into furnished rooms.
  for (const glass of [m.glass, m.darkglass, m.blueglass, m.litglass, m.spandrel]) {
    glass.onBeforeCompile = pane.onBeforeCompile
    glass.onBeforeRender = pane.onBeforeRender
  }
  // A soft ceiling wash, rear divider and benches read through the recessed upper
  // rooms. Shared materials keep both the recess and its glass batched per block.
  const roomView = canvasTexture(256, 160, (c, w, h) => {
    const wall = c.createLinearGradient(0, 0, 0, h)
    wall.addColorStop(0, '#979d9e'); wall.addColorStop(0.17, '#d4d0bd')
    wall.addColorStop(0.68, '#9b9d92'); wall.addColorStop(1, '#606560')
    c.fillStyle = wall; c.fillRect(0, 0, w, h)
    c.fillStyle = '#92948a'; c.fillRect(w * 0.72, 0, w * 0.035, h)
    c.fillStyle = '#43534d'; c.fillRect(w * 0.14, h * 0.37, w * 0.33, h * 0.23)
    c.fillStyle = '#5d6258'; c.fillRect(w * 0.06, h * 0.79, w * 0.55, h * 0.025)
    c.fillStyle = '#454e49'; c.fillRect(w * 0.07, h * 0.81, w * 0.025, h * 0.19)
    c.fillRect(w * 0.57, h * 0.81, w * 0.025, h * 0.19)
  })
  plain('windowRoom', 0x646e71, 0.95, { map: roomView })
  plain('windowRoomLit', 0x717670, 0.95, {
    map: roomView, emissiveMap: roomView, emissive: 0xffda99, emissiveIntensity: 0,
  })
  m.windowRoomLit.onBeforeRender = () => { m.windowRoomLit.emissiveIntensity = m.litglass.emissiveIntensity * 0.8 }
  plain('mirror', 0xdfe8ee, 0.04, { metalness: 1 })
  plain('tube', 0xffffff, 0.5, { emissive: 0xf4f8ff, emissiveIntensity: 2.2 })
  plain('lamp', 0xffffff, 0.5, { emissive: 0xffdca0, emissiveIntensity: 0 })
  plain('solar', 0x1e2226, 0.18, { metalness: 0.5 })
  m.clear.userData.noShadow = true
  for (const k of ['turf', 'tube', 'lamp']) m[k].userData.noShadow = true

  const tiles = (name: string, tile: string, joint: string, size: number, rough: number, speck = 0) => {
    const map = canvasTexture(512, 512, (c, w) => {
      c.fillStyle = tile; c.fillRect(0, 0, w, w)
      for (let k = 0; k < speck; k++) { c.fillStyle = `rgba(${k % 2 ? '20,20,24' : '255,255,255'},.16)`; c.fillRect(Math.random() * w, Math.random() * w, 2, 2) }
      c.strokeStyle = joint; c.lineWidth = 2; c.strokeRect(0, 0, w, w); c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, w); c.moveTo(0, w / 2); c.lineTo(w, w / 2); c.stroke()
    }, true)
    m[name] = new THREE.MeshStandardMaterial({ map, roughness: rough, envMapIntensity: 0.6 })
    m[name].userData.size = size
  }
  tiles('tile', '#bcb7aa', '#96928a', 1.6, 0.3)
  tiles('granite', '#8f9196', '#7b7d82', 2.4, 0.25, 5000)
  tiles('browntile', '#a98d74', '#8c7460', 1.2, 0.5, 1500)
  tiles('whitetile', '#f2f3f1', '#c8cbc8', 0.4, 0.3)
  tiles('falseceiling', '#f1f2f2', '#b9bcbd', 1.2, 0.95)
  m.falseceiling.emissive.setHex(0xe9eef2); m.falseceiling.emissiveIntensity = 0.32
  // Shelf backs filled with book spines
  m.books = new THREE.MeshStandardMaterial({
    roughness: 0.8,
    map: canvasTexture(1024, 512, (c, w, h) => {
      const tones = ['#7b2d26', '#26466b', '#d9b44a', '#e8e4d8', '#2f6b4f', '#3a3a44', '#b5532d', '#8fb0c9', '#5a2b54', '#c7c2b2']
      c.fillStyle = '#241c18'; c.fillRect(0, 0, w, h)
      for (let r = 0; r < 5; r++) {
        const y = (r * h) / 5
        for (let x = 4; x < w - 8;) {
          const bw = 8 + Math.random() * 14, bh = 62 + Math.random() * 26
          c.fillStyle = tones[Math.floor(Math.random() * tones.length)]
          c.fillRect(x, y + 96 - bh, bw - 1, bh)
          c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x + 2, y + 108 - bh, bw - 5, 4)
          x += bw + (Math.random() < 0.06 ? 16 : 0)
        }
        c.fillStyle = '#6d5344'; c.fillRect(0, y + 96, w, 7)
      }
    }, true),
  })
  m.books.userData.size = 2
  return m
}

/** Flat lettering placed on a wall. */
export function sign(text: string, w: number, h: number, o: { bg?: string; fg?: string; font?: string; sub?: string; glow?: boolean; logo?: boolean } = {}) {
  // Small signs need fewer dots
  const tall = h > 0.6 ? 256 : 128, px = Math.min(2048, Math.round((w / h) * tall))
  const map = canvasTexture(px, tall, (c, W, H) => {
    if (o.bg) { c.fillStyle = o.bg; c.fillRect(0, 0, W, H) }
    c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillStyle = o.fg ?? '#fff'
    let left = 0
    if (o.logo) {
      left = H * 1.7
      c.save(); c.translate(H * 0.95, H * 0.34); c.fillStyle = '#d8452f'
      for (let k = 0; k < 7; k++) { c.save(); c.rotate(-1.2 + k * 0.4); c.beginPath(); c.ellipse(0, -H * 0.17, H * 0.05, H * 0.15, 0, 0, 7); c.fill(); c.restore() }
      c.restore(); c.fillStyle = o.fg ?? '#fff'; c.font = `700 ${H * 0.36}px Georgia, serif`; c.fillText('CMR', H * 0.95, H * 0.68)
    }
    let size = H * (o.sub ? 0.56 : 0.66)
    const font = () => (c.font = `700 ${size}px ${o.font ?? 'Georgia, serif'}`)
    font()
    const room = (W - left) * 0.93
    if (c.measureText(text).width > room) { size *= room / c.measureText(text).width; font() }
    c.fillText(text, left + (W - left) / 2, H * (o.sub ? 0.4 : 0.54))
    if (o.sub) { c.font = `600 ${H * 0.2}px ${o.font ?? 'Georgia, serif'}`; c.fillText(o.sub, left + (W - left) / 2, H * 0.82) }
  })
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.6, transparent: !o.bg, alphaTest: o.bg ? 0 : 0.3 })
  // nights.ts lights these after 6 PM
  if (o.glow) { mat.emissiveMap = map; mat.emissive.setHex(0xffffff); mat.emissiveIntensity = 0; mat.userData.afterDark = true }
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
}
