import * as THREE from 'three'

/** Each end shares the same mesh, while impacts travel only through the net the ball touched. */
export class SportNet {
  private pulse: THREE.InstancedBufferAttribute
  private impacts: { age: number; force: number }[]
  private inverse = new THREE.Matrix4()
  private local = new THREE.Vector3()

  constructor(private mesh: THREE.InstancedMesh, private hoop: boolean) {
    this.pulse = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.impacts = Array.from({ length: mesh.count }, () => ({ age: 2, force: 0 }))
    const g = mesh.geometry
    g.setAttribute('netPulse', this.pulse)
    g.computeBoundingBox()
    const bounds = g.boundingBox!
    const bottom = bounds.min.y.toFixed(4), top = bounds.max.y.toFixed(4)
    const rear = (Math.abs(bounds.max.z) > Math.abs(bounds.min.z) ? 1 : -1).toFixed(1)
    const displacement = hoop ? `
      // Zero at the rim, with stretch and flare towards the loose ends.
      float loose = 1.0 - smoothstep(${bottom}, ${top}, position.y);
      transformed.y -= .17 * loose * netPulse.z;
      transformed.xz += (position.xz * .45 + netPulse.xy * .22) * loose * netPulse.z;
    ` : `
      float height = clamp((position.y - ${bottom}) / (${top} - ${bottom}), 0., 1.);
      float loose = smoothstep(.0, .4, position.z * ${rear}) * sin(3.14159 * height);
      vec2 away = (position.xy - netPulse.xy) * vec2(1.35, 1.0);
      float ripple = exp(-dot(away, away)) * loose * netPulse.z;
      transformed.z += .36 * ${rear} * ripple;
      transformed.x += .055 * position.x * ripple;
    `
    const addDisplacement = (mat: THREE.Material) => {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = 'attribute vec4 netPulse;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + displacement)
      }
      mat.customProgramCacheKey = () => 'sports-net-' + (hoop ? 'basket' : 'goal')
    }
    const cords = mesh.material as THREE.Material
    cords.alphaTest = 0.001
    addDisplacement(cords)
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial()
    addDisplacement(mesh.customDepthMaterial)
    // Preserve soft coverage on screen. Only the strands should write shadow depth.
    mesh.onBeforeShadow = (_renderer, _object, _camera, _lightCamera, _geometry, depth) => { depth.alphaTest = 0.3 }
  }

  hit(end: number, point: THREE.Vector3, speed: number) {
    const hit = this.impacts[end]
    if (!hit || speed < 0.7) return
    const force = THREE.MathUtils.clamp(speed / (this.hoop ? 5 : 13), 0.18, 1.3)
    // A shot can brush the side immediately before striking the back net.
    if (hit.age < 0.15 && force <= hit.force) return
    this.mesh.getMatrixAt(end, this.inverse)
    this.local.copy(point).applyMatrix4(this.inverse.invert())
    this.pulse.setX(end, this.local.x)
    this.pulse.setY(end, this.hoop ? this.local.z : this.local.y)
    hit.age = 0
    hit.force = force
  }

  update(dt: number) {
    this.impacts.forEach((hit, end) => {
      if (hit.age >= 1.3) return
      hit.age += dt
      const shake = hit.age < 1.3 ? Math.sin(hit.age * 24) * Math.exp(-hit.age * 5.5) : 0
      this.pulse.setZ(end, hit.force * shake)
      this.pulse.needsUpdate = true
    })
  }

  dispose() { this.mesh.customDepthMaterial?.dispose() }
}
