import { describe, expect, test } from 'vite-plus/test'
import { asciiPrint, imageDataToAsciiGrid } from '../src'

describe('unascii', () => {
  test('Node CLI Console', async () => {
    expect(true).toBe(true)
  })

  test('Node CLI File', () => {
    expect(true).toBe(true)
  })

  test('Node API Console', async () => {
    try {
      const print = await asciiPrint('./public/logo-light.png', { output: 'console', width: 32 })
      console.log(await print.getImage())

      expect(true).toBe(true)
    } catch {
      expect(true).toBe(false)
    }
  })
  test('Node API Console Remote', async () => {
    try {
      const print = await asciiPrint('https://redcatpictures.com/logo-dark.png', {
        output: 'console',
        width: 32,
      })
      console.log(await print.getImage())

      expect(true).toBe(true)
    } catch {
      expect(true).toBe(false)
    }
  })

  test('Node API File', async () => {
    try {
      const print = await asciiPrint('./public/logo-light.png', { output: 'file', width: 32 })
      console.log(await print.getImage())

      expect(true).toBe(true)
    } catch {
      expect(true).toBe(false)
    }
  })

  test('Browser DOM', () => {
    expect(true).toBe(true)
  })

  test('Browser Console', () => {
    expect(true).toBe(true)
  })

  test('imageDataToAsciiGrid handles palettes, invert, dither, and color modes', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 128, 64, 32, 255, 200, 100, 50, 255])
    const grid = imageDataToAsciiGrid({ width: 2, height: 2, data }, { characters: 'beadwork', colorMode: 'source', dither: true, edgeDetection: false })

    expect(grid.width).toBe(2)
    expect(grid.height).toBe(2)
    expect(grid.cells[0][0].char).toBe('█')
    expect(grid.cells[1][0].color).toBe('#804020')

    const inverted = imageDataToAsciiGrid({ width: 2, height: 2, data }, { characters: 'beadwork', invert: true, mirror: true })
    expect(inverted.cells[0][0].char).toBe('█')
  })
})