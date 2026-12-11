import type { AsciiCell, AsciiFrameBuffer, AsciiGridOptions, AsciiGridResult } from './types'
import { asciiCharacterSet, DEFAULT_ASCII_OPTIONS, hexToRgb, rgbToHex } from './utils'

export const SPACE_GLYPH_INDEX = 0xffff

export interface AsciiScratchBuffers {
  luma: Float32Array
  edge: Float32Array
  alpha: Uint8Array
  charIndices: Uint16Array
  rgb: Uint8Array
}

export function createAsciiScratchBuffers(): AsciiScratchBuffers {
  return {
    alpha: new Uint8Array(0),
    charIndices: new Uint16Array(0),
    edge: new Float32Array(0),
    luma: new Float32Array(0),
    rgb: new Uint8Array(0),
  }
}

function ensureScratch(scratch: AsciiScratchBuffers, len: number): void {
  if (scratch.luma.length < len) {
    scratch.luma = new Float32Array(len)
    scratch.edge = new Float32Array(len)
    scratch.alpha = new Uint8Array(len)
    scratch.charIndices = new Uint16Array(len)
    scratch.rgb = new Uint8Array(len * 3)
  }
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v
}

export function resolveGlyphRamp(opts: AsciiGridOptions): string {
  const widthScale = Math.max(0, Math.round(opts.widthScale ?? DEFAULT_ASCII_OPTIONS.widthScale))
  let base: string
  if (opts.characters === 'custom') {
    base = opts.customCharacters && opts.customCharacters.length > 0 ? opts.customCharacters : DEFAULT_ASCII_OPTIONS.customCharacters
  } else {
    const key = opts.characters ?? DEFAULT_ASCII_OPTIONS.characters
    if (key === 'custom') {
      base = DEFAULT_ASCII_OPTIONS.customCharacters
    } else {
      base = asciiCharacterSet[key] ?? asciiCharacterSet.beadwork
    }
  }
  return base + ' '.repeat(widthScale)
}

export function resolveThemeColors(opts: AsciiGridOptions): {
  backgroundColor: string
  foregroundColor: string
  secondaryColor: string
} {
  const colorMode = opts.colorMode ?? DEFAULT_ASCII_OPTIONS.colorMode
  const invert = opts.invert ?? DEFAULT_ASCII_OPTIONS.invert
  const foregroundColor = opts.foregroundColor ?? DEFAULT_ASCII_OPTIONS.foregroundColor
  const secondaryColor = opts.secondaryColor ?? DEFAULT_ASCII_OPTIONS.secondaryColor
  const backgroundColor = opts.backgroundColor ?? (invert ? '#111111' : '#fcfcfb')
  const resolvedFg = invert && colorMode === 'mono' && foregroundColor.toLowerCase() === '#171717' ? '#f5f5f4' : foregroundColor

  return {
    backgroundColor,
    foregroundColor: resolvedFg,
    secondaryColor,
  }
}

function applyEdgeDetection(luma: Float32Array, out: Float32Array, width: number, height: number): Float32Array {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[y * width + x] = 255
        continue
      }
      const tl = luma[(y - 1) * width + (x - 1)]
      const tc = luma[(y - 1) * width + x]
      const tr = luma[(y - 1) * width + (x + 1)]
      const ml = luma[y * width + (x - 1)]
      const mr = luma[y * width + (x + 1)]
      const bl = luma[(y + 1) * width + (x - 1)]
      const bc = luma[(y + 1) * width + x]
      const br = luma[(y + 1) * width + (x + 1)]

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br
      const mag = Math.min(255, Math.sqrt(gx * gx + gy * gy))
      out[y * width + x] = 255 - mag
    }
  }
  return out
}

export function imageDataToAsciiBuffer(
  imageData: Pick<ImageData, 'width' | 'height' | 'data'>,
  opts: AsciiGridOptions = {},
  scratch: AsciiScratchBuffers = createAsciiScratchBuffers()
): AsciiFrameBuffer {
  const {
    brightness = DEFAULT_ASCII_OPTIONS.brightness,
    colorMode = DEFAULT_ASCII_OPTIONS.colorMode,
    contrast = DEFAULT_ASCII_OPTIONS.contrast,
    dither = false,
    edgeDetection = DEFAULT_ASCII_OPTIONS.edgeDetection,
    invert = DEFAULT_ASCII_OPTIONS.invert,
    lineHeight = DEFAULT_ASCII_OPTIONS.lineHeight,
    mirror = false,
  } = opts

  const { width, height, data } = imageData
  const total = width * height
  ensureScratch(scratch, total)

  const ramp = resolveGlyphRamp(opts)
  const rampLen = Math.max(1, ramp.length)
  const { backgroundColor, foregroundColor, secondaryColor } = resolveThemeColors(opts)

  const { alpha, charIndices, edge, luma, rgb } = scratch
  const brightOffset = brightness * 2.55
  const colorModeId = colorMode === 'source' ? 1 : colorMode === 'theme' ? 2 : colorMode === 'duo' ? 3 : 0

  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      const srcX = mirror ? width - 1 - x : x
      const srcIdx = (rowOff + srcX) * 4
      const dstIdx = rowOff + x

      const r = data[srcIdx]
      const g = data[srcIdx + 1]
      const b = data[srcIdx + 2]
      const a = data[srcIdx + 3]

      alpha[dstIdx] = a
      if (colorModeId === 1) {
        const rgbOff = dstIdx * 3
        rgb[rgbOff] = r
        rgb[rgbOff + 1] = g
        rgb[rgbOff + 2] = b
      }

      let lum = 0.299 * r + 0.587 * g + 0.114 * b
      lum = (lum - 128) * contrast + 128 + brightOffset
      lum = clampByte(lum)
      if (invert) {
        lum = 255 - lum
      }
      luma[dstIdx] = lum
    }
  }

  const workingLuma = edgeDetection ? applyEdgeDetection(luma, edge, width, height) : luma

  const fg = hexToRgb(foregroundColor)
  const sec = hexToRgb(secondaryColor)
  const scale = (rampLen - 1) / 255

  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x
      const rgbOff = idx * 3

      if (alpha[idx] < 16) {
        charIndices[idx] = SPACE_GLYPH_INDEX
        rgb[rgbOff] = fg.r
        rgb[rgbOff + 1] = fg.g
        rgb[rgbOff + 2] = fg.b
        continue
      }

      const oldVal = clampByte(workingLuma[idx])
      const levelIdx = Math.min(rampLen - 1, (oldVal * scale) | 0)
      const ch = ramp[levelIdx] ?? ' '
      charIndices[idx] = ch === ' ' ? SPACE_GLYPH_INDEX : levelIdx

      if (dither && rampLen > 1) {
        const quantizedVal = (levelIdx / (rampLen - 1)) * 255
        const err = oldVal - quantizedVal
        if (x + 1 < width) workingLuma[idx + 1] += (err * 7) / 16
        if (y + 1 < height) {
          const nextRow = (y + 1) * width
          if (x > 0) workingLuma[nextRow + x - 1] += (err * 3) / 16
          workingLuma[nextRow + x] += (err * 5) / 16
          if (x + 1 < width) workingLuma[nextRow + x + 1] += (err * 1) / 16
        }
      }

      if (colorModeId === 0) {
        rgb[rgbOff] = fg.r
        rgb[rgbOff + 1] = fg.g
        rgb[rgbOff + 2] = fg.b
      } else if (colorModeId === 2) {
        const t = (oldVal / 255) * 0.45
        rgb[rgbOff] = (fg.r * (1 - t) + sec.r * t + 0.5) | 0
        rgb[rgbOff + 1] = (fg.g * (1 - t) + sec.g * t + 0.5) | 0
        rgb[rgbOff + 2] = (fg.b * (1 - t) + sec.b * t + 0.5) | 0
      } else if (colorModeId === 3) {
        const t = oldVal / 255
        rgb[rgbOff] = (fg.r * (1 - t) + sec.r * t + 0.5) | 0
        rgb[rgbOff + 1] = (fg.g * (1 - t) + sec.g * t + 0.5) | 0
        rgb[rgbOff + 2] = (fg.b * (1 - t) + sec.b * t + 0.5) | 0
      }
    }
  }

  return {
    backend: 'cpu',
    backgroundColor,
    charIndices: charIndices.subarray(0, total),
    height,
    levels: rampLen,
    lineHeight,
    ramp,
    rgb: rgb.subarray(0, total * 3),
    width,
  }
}

export function asciiBufferToGrid(buffer: AsciiFrameBuffer): AsciiGridResult {
  const { backgroundColor, charIndices, height, levels, lineHeight, ramp, rgb, width } = buffer
  const cells: AsciiCell[][] = []
  const textLines: string[] = []

  for (let y = 0; y < height; y++) {
    const row: AsciiCell[] = []
    let line = ''
    const rowOff = y * width

    for (let x = 0; x < width; x++) {
      const idx = rowOff + x
      const rgbOff = idx * 3
      const gIdx = charIndices[idx]
      const char = gIdx === SPACE_GLYPH_INDEX ? ' ' : (ramp[gIdx] ?? ' ')
      const r = rgb[rgbOff]
      const g = rgb[rgbOff + 1]
      const b = rgb[rgbOff + 2]
      const color = rgbToHex({ b, g, r })
      const brightness = 0.299 * r + 0.587 * g + 0.114 * b

      row.push({ brightness, char, color, g, b, r })
      line += char
    }

    cells.push(row)
    textLines.push(line)
  }

  return {
    backgroundColor,
    cells,
    height,
    levels,
    lineHeight,
    text: textLines.join('\n'),
    width,
  }
}

export function imageDataToAsciiGrid(imageData: Pick<ImageData, 'width' | 'height' | 'data'>, opts: AsciiGridOptions = {}): AsciiGridResult {
  const buffer = imageDataToAsciiBuffer(imageData, opts)
  return asciiBufferToGrid(buffer)
}

export function gridToSvg(grid: AsciiGridResult): string {
  const cellW = 10
  const cellH = Math.round(17 * grid.lineHeight)
  const w = grid.width * cellW
  const h = grid.height * cellH

  const tspans: string[] = []
  for (let y = 0; y < grid.height; y++) {
    const py = y * cellH + cellH * 0.75
    for (let x = 0; x < grid.width; x++) {
      const cell = grid.cells[y][x]
      if (cell.char === ' ') continue
      const escaped = cell.char.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      tspans.push(`<text x="${x * cellW + cellW / 2}" y="${py}" fill="${cell.color}">${escaped}</text>`)
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="background:${grid.backgroundColor};font-family:monospace;font-size:13px;text-anchor:middle">${tspans.join('')}</svg>`
}