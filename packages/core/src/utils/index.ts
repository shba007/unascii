import type { AsciiGridOptions, StudioPaletteId } from '../types'

export type ASCIICharacterSet = keyof typeof asciiCharacterSet

export const asciiCharacterSet = {
  alphabetic: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890abcdefghijklmnopqrstuvwxyz',
  arrow: '↑↗→↘↓↙←↖',
  arrows: '◆▲▶·',
  beadwork: '█#○+·',
  binary: '10',
  blockelement: '█',
  blocks: '█▓▒░',
  braille: '⣿⣶⣤⣀⠁',
  classic: '@%#*+=-:.',
  codepage437: '█▓▒░',
  crossstitch: '×●◆○·',
  dots: '●◉○◦·',
  extended: '@%#{}[]()<>^*+=~-:.',
  grayscale: '@$BWM#*oahkbdpwmZO0QCJYXzcvnxrjft/|()1{}[]-_+~<>i!lI;:,"^\'.',
  math: '+-×÷=≠≈∞√π',
  max: "ÆÑÊŒØMÉËÈÃÂWQBÅæ#NÁþEÄÀHKRŽœXgÐêqÛŠÕÔA€ßpmãâGµø\u00F0é8ÚÜ$ëdÙýèÓÞÖåÿÒbªFDñáZPäšÇàhûŸÝkŸ®S9žUTeµuOyxÎ¾f4õ5ôú&aü™2ùçw©Y£0V\u00C7LrÌ³3Ïì\u00D3C@n\u00C4òs¢u‰½¼‡zJ\u0123%¤Itoc«rjv1l\u00AD=ïì<>i7†[¿?×}*{+()/»«•¬|!¡÷¦¯—^ª„\"\"~³º²–°­¹‹›;:''‚'˜ˆ¸…·¨´",
  minimal: '█▪·',
  minimalist: '#+-.',
  normal: '@%#*+=-:.',
  normal2: '&$Xx+;:.',
  numerical: '0896452317',
}

export interface StudioPalette {
  id: StudioPaletteId
  label: string
  preview: string
}

export const STUDIO_PALETTES: StudioPalette[] = [
  { id: 'beadwork', label: 'beadwork', preview: '█ # ○ + ·' },
  { id: 'crossstitch', label: 'crossstitch', preview: '× ● ◆ ○ ·' },
  { id: 'classic', label: 'classic', preview: '@ % # * +' },
  { id: 'blocks', label: 'blocks', preview: '█ ▓ ▒ ░' },
  { id: 'braille', label: 'braille', preview: '⣿ ⣶ ⣤ ⣀ ⠁' },
  { id: 'binary', label: 'binary', preview: '1 0' },
  { id: 'dots', label: 'dots', preview: '● ◉ ○ ◦ ·' },
  { id: 'minimal', label: 'minimal', preview: '█ ▪ ·' },
  { id: 'arrows', label: 'arrows', preview: '◆ ▲ ▶ ·' },
  { id: 'custom', label: 'custom', preview: '+' },
]

export const DEFAULT_ASCII_OPTIONS: Required<
  Pick<
    AsciiGridOptions,
    | 'columns'
    | 'charAspectRatio'
    | 'characters'
    | 'customCharacters'
    | 'widthScale'
    | 'contrast'
    | 'brightness'
    | 'invert'
    | 'mirror'
    | 'dither'
    | 'edgeDetection'
    | 'colorMode'
    | 'foregroundColor'
    | 'secondaryColor'
    | 'lineHeight'
  >
> = {
  brightness: 0,
  charAspectRatio: 0.56,
  characters: 'beadwork',
  colorMode: 'mono',
  columns: 128,
  contrast: 1,
  customCharacters: '@#%*+=-:.',
  dither: true,
  edgeDetection: false,
  foregroundColor: '#171717',
  invert: false,
  lineHeight: 1.08,
  mirror: true,
  secondaryColor: '#2563eb',
  widthScale: 1,
}

export function rgbToHex({ r, g, b }: { r: number; g: number; b: number }) {
  r = Math.max(0, Math.min(255, Math.round(r)))
  g = Math.max(0, Math.min(255, Math.round(g)))
  b = Math.max(0, Math.min(255, Math.round(b)))

  const redHex = r.toString(16).padStart(2, '0'),
    greenHex = g.toString(16).padStart(2, '0'),
    blueHex = b.toString(16).padStart(2, '0')

  return `#${redHex}${greenHex}${blueHex}`
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '')
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean
  const num = Number.parseInt(full, 16)
  if (Number.isNaN(num)) {
    return { b: 17, g: 17, r: 17 }
  }
  return {
    b: num & 255,
    g: (num >> 8) & 255,
    r: (num >> 16) & 255,
  }
}

export function isURL(str: string) {
  const urlPattern = /^(https?:\/\/)?([\d.a-z-]+)\.([.a-z]{2,6})([\w ./-]*)*\/?$/

  return urlPattern.test(str)
}