import { SPACE_GLYPH_INDEX, type AsciiFrameBuffer } from '@shba007/unascii/browser'

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in float aGlyphIdx;
layout(location = 2) in vec3 aColor;

uniform vec2 uGridSize;
uniform float uRampLen;
uniform vec2 uPadUv; // (padX / slotW, padY / slotH)

out vec2 vUv;
out vec3 vColor;

void main() {
  if (aGlyphIdx > 65000.0) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }

  float idx = float(gl_InstanceID);
  float col = mod(idx, uGridSize.x);
  float row = floor(idx / uGridSize.x);

  vec2 cellPos = vec2(col, row) + aQuad;
  vec2 ndc = (cellPos / uGridSize) * 2.0 - 1.0;
  ndc.y = -ndc.y;

  gl_Position = vec4(ndc, 0.0, 1.0);

  // Sample strictly inside the padded glyph box to eliminate neighbor bleed & edge fringes
  float uLocal = mix(uPadUv.x, 1.0 - uPadUv.x, aQuad.x);
  float vLocal = mix(uPadUv.y, 1.0 - uPadUv.y, aQuad.y);
  vUv = vec2((aGlyphIdx + uLocal) / uRampLen, vLocal);
  vColor = aColor;
}
`

const FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uAtlas;
in vec2 vUv;
in vec3 vColor;

out vec4 outColor;

void main() {
  float alpha = texture(uAtlas, vUv).a;
  if (alpha < 0.02) discard;
  outColor = vec4(vColor, alpha);
}
`

const ATLAS_CELL_W = 24
const ATLAS_PAD = 4

function hexToNormRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const n = Number.parseInt(clean, 16)
  if (Number.isNaN(n)) return [0.99, 0.99, 0.98]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function buildAtlasCanvas(ramp: string, cellW: number, cellH: number, pad: number, color = '#ffffff'): HTMLCanvasElement {
  const atlas = document.createElement('canvas')
  const len = Math.max(1, ramp.length)
  const slotW = cellW + pad * 2
  const slotH = cellH + pad * 2
  atlas.width = slotW * len
  atlas.height = slotH

  const ctx = atlas.getContext('2d')
  if (!ctx) return atlas

  const fontSize = Math.max(8, Math.floor(cellH * 0.88))
  ctx.font = `500 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color

  for (let i = 0; i < len; i++) {
    const ch = ramp[i]
    if (!ch || ch === ' ') continue
    const slotX = i * slotW
    if (ch === '█') {
      // Bleed full-block 2px into gutter so adjacent blocks join seamlessly without grid seams
      ctx.fillRect(slotX + pad - 2, pad - 2, cellW + 4, cellH + 4)
    } else {
      ctx.fillText(ch, slotX + pad + cellW / 2, pad + cellH / 2)
    }
  }
  return atlas
}

export class AsciiCanvasRenderer {
  private gl: WebGL2RenderingContext | null = null
  private program: WebGLProgram | null = null
  private vao: WebGLVertexArrayObject | null = null
  private glyphBuf: WebGLBuffer | null = null
  private colorBuf: WebGLBuffer | null = null
  private atlasTex: WebGLTexture | null = null
  private uGridSizeLoc: WebGLUniformLocation | null = null
  private uRampLenLoc: WebGLUniformLocation | null = null
  private uPadUvLoc: WebGLUniformLocation | null = null

  private glyphF32 = new Float32Array(0)
  private lastAtlasKey = ''
  private lastAtlasSlotH = 0
  private fallbackAtlas: HTMLCanvasElement | null = null
  private glFailed = false

  private initWebGL(canvas: HTMLCanvasElement): boolean {
    if (this.glFailed) return false
    if (this.gl) return true

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      preserveDrawingBuffer: true,
    })
    if (!gl) {
      this.glFailed = true
      return false
    }

    const vs = gl.createShader(gl.VERTEX_SHADER)
    const fs = gl.createShader(gl.FRAGMENT_SHADER)
    if (!vs || !fs) return false

    gl.shaderSource(vs, VERT_SRC)
    gl.compileShader(vs)
    gl.shaderSource(fs, FRAG_SRC)
    gl.compileShader(fs)

    const prog = gl.createProgram()
    if (!prog) return false
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      this.glFailed = true
      return false
    }

    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)

    const quadBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    const glyphBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, glyphBuf)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(1, 1)

    const colorBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuf)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 0, 0)
    gl.vertexAttribDivisor(2, 1)

    const atlasTex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, atlasTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2)

    this.gl = gl
    this.program = prog
    this.vao = vao
    this.glyphBuf = glyphBuf
    this.colorBuf = colorBuf
    this.atlasTex = atlasTex
    this.uGridSizeLoc = gl.getUniformLocation(prog, 'uGridSize')
    this.uRampLenLoc = gl.getUniformLocation(prog, 'uRampLen')
    this.uPadUvLoc = gl.getUniformLocation(prog, 'uPadUv')

    return true
  }

  render(canvas: HTMLCanvasElement, buffer: AsciiFrameBuffer): void {
    const parent = canvas.parentElement
    const maxW = parent ? parent.clientWidth - 24 : 800
    const maxH = parent ? parent.clientHeight - 24 : 560

    const cellW = Math.max(4, Math.floor(maxW / Math.max(1, buffer.width)))
    const cellH = Math.max(6, Math.round(cellW * 1.72 * buffer.lineHeight))
    const totalW = buffer.width * cellW
    const totalH = buffer.height * cellH
    const scale = Math.min(1, maxW / totalW, maxH / totalH)

    const cssW = Math.max(1, Math.floor(totalW * scale))
    const cssH = Math.max(1, Math.floor(totalH * scale))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    canvas.style.width = `${cssW}px`
    canvas.style.height = `${cssH}px`
    canvas.width = Math.max(1, Math.floor(cssW * dpr))
    canvas.height = Math.max(1, Math.floor(cssH * dpr))

    if (this.initWebGL(canvas) && this.gl && this.program && this.vao) {
      this.renderWebGL(canvas, buffer)
      return
    }

    this.renderCanvas2D(canvas, buffer, cellW, cellH, totalW, totalH, scale, dpr)
  }

  private renderWebGL(canvas: HTMLCanvasElement, buffer: AsciiFrameBuffer) {
    const gl = this.gl!
    const total = buffer.width * buffer.height

    const atlasCellH = Math.round(ATLAS_CELL_W * 1.72 * buffer.lineHeight)
    const slotW = ATLAS_CELL_W + ATLAS_PAD * 2
    const slotH = atlasCellH + ATLAS_PAD * 2
    const atlasKey = `${buffer.ramp}|${atlasCellH}`

    if (this.lastAtlasKey !== atlasKey) {
      const atlasCanvas = buildAtlasCanvas(buffer.ramp, ATLAS_CELL_W, atlasCellH, ATLAS_PAD, '#ffffff')
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas)
      gl.generateMipmap(gl.TEXTURE_2D)
      this.lastAtlasKey = atlasKey
      this.lastAtlasSlotH = slotH
    }

    if (this.glyphF32.length < total) {
      this.glyphF32 = new Float32Array(total)
    }
    const gOut = this.glyphF32
    const cIn = buffer.charIndices
    for (let i = 0; i < total; i++) {
      gOut[i] = cIn[i] === SPACE_GLYPH_INDEX ? 65535 : cIn[i]
    }

    gl.viewport(0, 0, canvas.width, canvas.height)
    const [bgR, bgG, bgB] = hexToNormRgb(buffer.backgroundColor)
    gl.clearColor(bgR, bgG, bgB, 1.0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)

    gl.uniform2f(this.uGridSizeLoc, buffer.width, buffer.height)
    gl.uniform1f(this.uRampLenLoc, Math.max(1, buffer.ramp.length))
    gl.uniform2f(this.uPadUvLoc, ATLAS_PAD / slotW, ATLAS_PAD / this.lastAtlasSlotH)

    gl.bindBuffer(gl.ARRAY_BUFFER, this.glyphBuf)
    gl.bufferData(gl.ARRAY_BUFFER, gOut.subarray(0, total), gl.DYNAMIC_DRAW)

    gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuf)
    gl.bufferData(gl.ARRAY_BUFFER, buffer.rgb.subarray(0, total * 3), gl.DYNAMIC_DRAW)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex)

    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, total)
  }

  private renderCanvas2D(canvas: HTMLCanvasElement, buffer: AsciiFrameBuffer, cellW: number, cellH: number, totalW: number, totalH: number, scale: number, dpr: number) {
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0)
    ctx.fillStyle = buffer.backgroundColor
    ctx.fillRect(0, 0, totalW, totalH)

    const r0 = buffer.rgb[0] ?? 17
    const g0 = buffer.rgb[1] ?? 17
    const b0 = buffer.rgb[2] ?? 17
    const atlasKey = `2d|${buffer.ramp}|${cellW}|${cellH}|${r0},${g0},${b0}`

    if (this.lastAtlasKey !== atlasKey || !this.fallbackAtlas) {
      this.fallbackAtlas = buildAtlasCanvas(buffer.ramp, cellW, cellH, 0, `rgb(${r0},${g0},${b0})`)
      this.lastAtlasKey = atlasKey
    }

    const atlas = this.fallbackAtlas
    const { charIndices, height, width } = buffer
    for (let y = 0; y < height; y++) {
      const rowOff = y * width
      const dy = y * cellH
      for (let x = 0; x < width; x++) {
        const gIdx = charIndices[rowOff + x]
        if (gIdx === SPACE_GLYPH_INDEX) continue
        ctx.drawImage(atlas, gIdx * cellW, 0, cellW, cellH, x * cellW, dy, cellW, cellH)
      }
    }
  }
}