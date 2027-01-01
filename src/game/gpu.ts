// Which drawing profile to use. Intel's built-in graphics, common in student laptops, get the light one.

export type Graphics = 'auto' | 'light' | 'full'
const KEY = 'cmrtc.graphics'

export function chosenGraphics(): Graphics {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'full' ? saved : 'auto'
  } catch { return 'auto' }
}
export function chooseGraphics(g: Graphics) {
  try { localStorage.setItem(KEY, g) } catch { /* private windows keep the automatic choice */ }
}
/** Built-in Intel graphics and software drawing. Intel's separate Arc cards are not slowed down. */
export const isWeak = (renderer: string) => /swiftshader|llvmpipe|software|basic render/i.test(renderer) || (/intel/i.test(renderer) && !/\barc\b.*a[3-9]\d\d/i.test(renderer))

export function weakGpu() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return isWeak(name)
  } catch { return false }
}
