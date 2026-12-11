import { asciiBufferToGrid, createAsciiScratchBuffers, imageDataToAsciiBuffer, imageDataToAsciiGrid } from './engine'
import type { AsciiBackend, AsciiFrameBuffer, AsciiGridOptions, AsciiGridResult, OutputType, PreferredEngine, Print, PrintOptions } from './types'
import { DEFAULT_ASCII_OPTIONS } from './utils'
import { WebGpuAsciiPipeline } from './webgpu'

export * from './engine'
export * from './types'
export * from './utils'
export * from './webgpu'

export type BrowserImageSource = string | Blob | File | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageData

let reusableCanvas: HTMLCanvasElement | null = null

function getScratchCanvas(width: number, height: number): HTMLCanvasElement {
  if (!reusableCanvas) {
    reusableCanvas = document.createElement('canvas')
  }
  reusableCanvas.width = width
  reusableCanvas.height = height
  return reusableCanvas
}

async function loadBrowserImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', (err) => reject(err))
    image.src = url
  })
}

export async function sourceToImageData(source: BrowserImageSource, columns = 128, charAspectRatio = 0.56): Promise<ImageData> {
  if (typeof source === 'object' && source !== null && 'data' in source && source.data instanceof Uint8ClampedArray) {
    return source
  }

  let drawable: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
  let srcW = 0
  let srcH = 0
  let objectUrl: string | null = null

  try {
    if (typeof source === 'string') {
      drawable = await loadBrowserImage(source)
      srcW = drawable.naturalWidth || drawable.width
      srcH = drawable.naturalHeight || drawable.height
    } else if (source instanceof Blob) {
      objectUrl = URL.createObjectURL(source)
      drawable = await loadBrowserImage(objectUrl)
      srcW = drawable.naturalWidth || drawable.width
      srcH = drawable.naturalHeight || drawable.height
    } else if (source instanceof HTMLVideoElement) {
      drawable = source
      srcW = source.videoWidth
      srcH = source.videoHeight
    } else if (source instanceof HTMLCanvasElement) {
      drawable = source
      srcW = source.width
      srcH = source.height
    } else if (source instanceof HTMLImageElement) {
      drawable = source
      srcW = source.naturalWidth || source.width
      srcH = source.naturalHeight || source.height
    } else {
      throw new Error('Unsupported image source')
    }

    if (srcW === 0 || srcH === 0) {
      throw new Error('Image source has zero dimensions')
    }

    const cols = Math.max(8, Math.round(columns))
    const rows = Math.max(4, Math.round((srcH / srcW) * cols * charAspectRatio))
    const canvas = getScratchCanvas(cols, rows)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      throw new Error('Canvas Context Undefined')
    }
    ctx.clearRect(0, 0, cols, rows)
    ctx.drawImage(drawable, 0, 0, cols, rows)
    return ctx.getImageData(0, 0, cols, rows)
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl)
    }
  }
}

export async function sourceToAsciiGrid(source: BrowserImageSource, opts: AsciiGridOptions = {}): Promise<AsciiGridResult> {
  const { columns = DEFAULT_ASCII_OPTIONS.columns, charAspectRatio = DEFAULT_ASCII_OPTIONS.charAspectRatio, ...gridOpts } = opts
  const imageData = await sourceToImageData(source, columns, charAspectRatio)
  const buffer = imageDataToAsciiBuffer(imageData, gridOpts)
  return asciiBufferToGrid(buffer)
}

export interface AsciiProcessor {
  readonly backend: AsciiBackend
  readonly gpuAvailable: boolean
  readonly preferredEngine: PreferredEngine
  setPreferredEngine: (engine: PreferredEngine) => void
  init: () => Promise<AsciiBackend>
  process: (source: BrowserImageSource, opts?: AsciiGridOptions) => Promise<AsciiFrameBuffer>
  destroy: () => void
}

export function createAsciiProcessor(): AsciiProcessor {
  const scratch = createAsciiScratchBuffers()
  let gpuPipeline: WebGpuAsciiPipeline | null = null
  let gpuReady = false
  let preferred: PreferredEngine = 'auto'
  let activeBackend: AsciiBackend = 'cpu'

  return {
    get backend() {
      return activeBackend
    },
    get gpuAvailable() {
      return gpuReady
    },
    get preferredEngine() {
      return preferred
    },
    setPreferredEngine(engine: PreferredEngine) {
      preferred = engine
      if (engine === 'cpu') {
        activeBackend = 'cpu'
      } else if (gpuReady) {
        activeBackend = 'webgpu'
      }
    },
    async init() {
      if (WebGpuAsciiPipeline.isSupported()) {
        const candidate = new WebGpuAsciiPipeline()
        if (await candidate.init()) {
          gpuPipeline = candidate
          gpuReady = true
          activeBackend = preferred === 'cpu' ? 'cpu' : 'webgpu'
          return activeBackend
        }
      }
      gpuReady = false
      activeBackend = 'cpu'
      return activeBackend
    },
    async process(source, opts = {}) {
      const cols = opts.columns ?? DEFAULT_ASCII_OPTIONS.columns
      const ratio = opts.charAspectRatio ?? DEFAULT_ASCII_OPTIONS.charAspectRatio

      if (
        preferred !== 'cpu' &&
        gpuPipeline &&
        (source instanceof HTMLVideoElement || source instanceof HTMLImageElement || source instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap))
      ) {
        try {
          activeBackend = 'webgpu'
          return await gpuPipeline.process(source, cols, ratio, opts)
        } catch {
          // Fall back to CPU zero-alloc path on transient GPU error
        }
      }

      activeBackend = 'cpu'
      const imageData = await sourceToImageData(source, cols, ratio)
      return imageDataToAsciiBuffer(imageData, opts, scratch)
    },
    destroy() {
      gpuPipeline?.destroy()
      gpuPipeline = null
      gpuReady = false
    },
  }
}

function formatGridOutput(grid: AsciiGridResult, grayscale: boolean, output: OutputType): string {
  if (grayscale || output === 'console' || output === 'file') {
    return grid.text
  }
  return grid.cells.map((row) => row.map((cell) => `<span style="color: ${cell.color}">${cell.char}</span>`).join('')).join('\n')
}

export async function asciiPrint(source: BrowserImageSource, opts?: PrintOptions): Promise<Print> {
  const { characters = 'alphanumeric', grayscale = false, output = 'console', width = 32, widthScale = 1, widthSkew = 1.75, ...gridRest } = opts ?? {}

  const imageData = await sourceToImageData(source, gridRest.columns ?? Math.round(width * widthSkew), gridRest.charAspectRatio ?? 1 / widthSkew)
  const grid = imageDataToAsciiGrid(imageData, {
    ...gridRest,
    characters,
    colorMode: gridRest.colorMode ?? (grayscale ? 'mono' : 'source'),
    widthScale,
  })

  const rendered = formatGridOutput(grid, grayscale, output)
  return {
    getImage: async () => rendered,
  }
}