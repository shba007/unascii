import type { ASCIICharacterSet } from '../utils'

export type OutputType = 'console' | 'file' | 'dom'

export type ColorMode = 'mono' | 'source' | 'theme' | 'duo'

export type AsciiBackend = 'webgpu' | 'cpu'

export type PreferredEngine = 'auto' | 'webgpu' | 'cpu'

export interface AsciiFrameBuffer {
  width: number
  height: number
  levels: number
  lineHeight: number
  backgroundColor: string
  ramp: string
  charIndices: Uint16Array
  rgb: Uint8Array
  backend: AsciiBackend
}

export type StudioPaletteId = 'beadwork' | 'crossstitch' | 'classic' | 'blocks' | 'braille' | 'binary' | 'dots' | 'minimal' | 'arrows' | 'custom'

export interface AsciiGridOptions {
  columns?: number
  charAspectRatio?: number
  characters?: ASCIICharacterSet | 'custom'
  customCharacters?: string
  widthScale?: number
  contrast?: number
  brightness?: number
  invert?: boolean
  mirror?: boolean
  dither?: boolean
  edgeDetection?: boolean
  colorMode?: ColorMode
  foregroundColor?: string
  secondaryColor?: string
  backgroundColor?: string
  lineHeight?: number
}

export interface PrintOptions extends AsciiGridOptions {
  width?: number
  widthSkew?: number
  output?: OutputType
  grayscale?: boolean
}

export interface Print {
  getImage: () => Promise<string>
}

export interface AsciiCell {
  char: string
  r: number
  g: number
  b: number
  color: string
  brightness: number
}

export interface AsciiGridResult {
  width: number
  height: number
  levels: number
  lineHeight: number
  backgroundColor: string
  cells: AsciiCell[][]
  text: string
}