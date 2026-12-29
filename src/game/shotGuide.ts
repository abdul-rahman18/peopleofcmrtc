import * as THREE from 'three'
import { heightAt } from './plan'
import type { Ball, BallMsg } from './sports'

type Launch = Omit<BallMsg, 'sport'>

/** A short preview of the release. Depth testing keeps the dots behind people and equipment. */
export class ShotGuide {
  private positions = new THREE.BufferAttribute(new Float32Array(9 * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private geometry = new THREE.BufferGeometry()
  private ink = new THREE.PointsMaterial({ color: 0xffedbc, size: 0.062, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })
  readonly dots = new THREE.Points(this.geometry, this.ink)

  constructor() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.beginPath()
    ctx.arc(16, 16, 14, 0, Math.PI * 2)
    ctx.fillStyle = 'white'
    ctx.fill()
    this.ink.map = new THREE.CanvasTexture(canvas)
    this.geometry.setAttribute('position', this.positions)
    this.dots.frustumCulled = false
    this.dots.visible = false
    this.dots.name = 'Shot direction'
  }

  update(launch: Launch | undefined, ball: Ball) {
    this.dots.visible = !!launch
    if (!launch) return
    let { x, y, z, vx, vy, vz } = launch
    // Limit the guide to the first few metres. Players still read the goal and judge the finish.
    const stride = Math.min(0.055, 0.50 / Math.max(1, Math.hypot(vx, vy, vz)))
    const dt = stride / 4, drag = Math.exp(-ball.drag * dt)
    for (let i = 0; i < this.positions.count; i++) {
      for (let step = 0; step < 4; step++) {
        vx *= drag
        vy = (vy - ball.g * dt) * drag
        vz *= drag
        x += vx * dt
        y += vy * dt
        z += vz * dt
        const floor = heightAt(x, z) + ball.r
        if (y < floor) {
          y = floor
          vy = vy < -0.7 ? -vy * ball.bounce : 0
        }
      }
      this.positions.setXYZ(i, x, y, z)
    }
    this.positions.needsUpdate = true
  }

  dispose() {
    this.geometry.dispose()
    this.ink.map?.dispose()
    this.ink.dispose()
  }
}
