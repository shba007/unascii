import { env, runtime } from 'std-env'
import { imageDataToAsciiGrid } from './engine'
import type { AsciiGridOptions, OutputType, Print, PrintOptions } from './types'

export * from './engine'
export * from './types'
export * from './utils'

let colorizer: (color: string, char: string, output?: OutputType) => string, createCanvas: (width: number, height: number) => HTMLCanvasElement, loadImage: (url: string) => Promise<HTMLImageElement>

async function loadFunctions() {
  if (runtime === '') {
    function createCanvasBrowser(width: number, height: number) {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height

      return canvas
    }
    async function loadImageBrowser(url: string): Promise<HTMLImageElement> {
      return new Promise((resolve) => {
        const image = new Image()
        image.crossOrigin = 'anonymous'
        image.addEventListener('load', () => resolve(image))

        image.src = url
      })
    }

    createCanvas = createCanvasBrowser
    loadImage = loadImageBrowser
    colorizer = (color, char, output) => (output === 'console' ? char : `<span style="color: ${color}">${char}</span>`)
  } else {
    try {
      const { createCanvas: createCanvasNode, loadImage: loadImageNode } = await import(/* @vite-ignore */ '@napi-rs/canvas'),
        { Chalk } = await import(/* @vite-ignore */ 'chalk')

      createCanvas = createCanvasNode as unknown as typeof createCanvas
      loadImage = loadImageNode as unknown as typeof loadImage

      const chalk = new Chalk()
      colorizer = (color, char, output) => (output === 'console' ? chalk.hex(color)(char) : char)
    } catch {
      throw new Error('Unable to import canvas/chalk modules')
    }
  }
}

async function imagePathToASCII(imagePath: string, width: number, widthSkew: number, isGrayscale: boolean, outputType: OutputType, gridOpts: AsciiGridOptions) {
  if (env.DEBUG) {
    console.time('loadImage')
  }
  const image = await loadImage(imagePath)
  if (env.DEBUG) {
    console.timeEnd('loadImage')
  }
  const aspectRatio = image.width / image.height,
    canvas = createCanvas(width * widthSkew, Math.floor(width / aspectRatio)),
    ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas Context Undefined')
  }
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)

  if (env.DEBUG) {
    console.time('imageDataToASCII')
  }
  const grid = imageDataToAsciiGrid(imageData, {
    ...gridOpts,
    colorMode: gridOpts.colorMode ?? (isGrayscale ? 'mono' : 'source'),
  })

  const data = grid.cells.map((row) => row.map((cell) => (isGrayscale ? cell.char : colorizer(cell.color, cell.char, outputType))).join('')).join('\n')

  if (env.DEBUG) {
    console.timeEnd('imageDataToASCII')
  }

  return data
}

export async function asciiPrint(imagePath: string, opts?: PrintOptions): Promise<Print> {
  const { characters = 'alphanumeric', grayscale = false, output = 'console', width = 32, widthScale = 1, widthSkew = 1.75, ...gridRest } = opts ?? {}
  await loadFunctions()

  if (env.DEBUG) {
    console.time('imagePathToASCII')
  }
  const image = imagePathToASCII(imagePath, width, widthSkew, grayscale, output, {
    ...gridRest,
    characters,
    widthScale,
  })
  if (env.DEBUG) {
    console.timeEnd('imagePathToASCII')
  }

  return {
    getImage: () => image,
  }
}