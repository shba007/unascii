import { runMain as _runMain, defineCommand } from 'citty'
import { consola } from 'consola'
import pathe from 'pathe'
import { env } from 'std-env'
import { createStorage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'

import { description, name, version } from '../package.json'
import { type ColorMode, type OutputType, asciiPrint } from '.'
import type { ASCIICharacterSet } from './utils'
import { isURL } from './utils'

const storage = createStorage({
  driver: fsDriver({ base: '.' }),
})

export const main = defineCommand({
  args: {
    brightness: {
      default: '0',
      description: 'Brightness adjustment (-100 to 100)',
      type: 'string',
    },
    characters: {
      description: 'Output Character Set',
      type: 'string',
      valueHint: `beadwork|crossstitch|classic|blocks|braille|binary|dots|minimal|arrows|custom|normal|alphanumeric`,
    },
    colorMode: {
      default: 'source',
      description: 'Color mode (mono|source|theme|duo)',
      type: 'string',
    },
    contrast: {
      default: '1',
      description: 'Contrast multiplier (0.3 to 2.5)',
      type: 'string',
    },
    customCharacters: {
      description: 'Custom character ramp (when characters=custom)',
      type: 'string',
    },
    dither: {
      default: false,
      description: 'Enable Floyd-Steinberg dithering',
      type: 'boolean',
    },
    edgeDetection: {
      default: false,
      description: 'Enable Sobel edge detection',
      type: 'boolean',
    },
    grayscale: {
      description: 'Output as grayscale or color only works with console',
      type: 'boolean',
      valueHint: 'true|false',
    },
    invert: {
      default: false,
      description: 'Invert luminance',
      type: 'boolean',
    },
    mirror: {
      default: false,
      description: 'Mirror image horizontally',
      type: 'boolean',
    },
    output: {
      default: 'console',
      description: 'Output as file or console',
      type: 'string',
      valueHint: 'console|file',
    },
    path: {
      description: 'Path of the image',
      required: true,
      type: 'positional',
    },
    verbose: {
      default: false,
      description: 'Verbose Output',
      type: 'boolean',
      valueHint: 'true|false',
    },
    width: {
      default: '32',
      description: 'Width of the image',
      type: 'string',
    },
    widthSkew: {
      default: '1.75',
      description: 'Width Skew of the image',
      type: 'string',
    },
  },
  meta: {
    description,
    name,
    version,
  },
  async run({ args }) {
    if (args.verbose) {
      env.DEBUG = env.DEBUG || 'true'
    }

    const print = await asciiPrint(args.path, {
        brightness: Number.parseFloat(args.brightness) || 0,
        characters: args.characters as unknown as ASCIICharacterSet,
        colorMode: args.colorMode as unknown as ColorMode,
        contrast: Number.parseFloat(args.contrast) || 1,
        customCharacters: args.customCharacters,
        dither: args.dither,
        edgeDetection: args.edgeDetection,
        grayscale: args.grayscale,
        invert: args.invert,
        mirror: args.mirror,
        output: args.output as unknown as OutputType,
        width: args.width ? (Number.parseInt(args.width) ?? undefined) : undefined,
        widthSkew: args.widthSkew ? (Number.parseFloat(args.widthSkew) ?? undefined) : undefined,
      }),
      image = await print.getImage()
    if (args.output === 'console') {
      console.info(`\n${image}`)
    } else if (args.output === 'file') {
      const outputPath = pathe.format({
        ext: '.txt',
        name: isURL(args.path) ? args.path.split('/').at(-1)?.split('.')[0] : pathe.parse(args.path).name,
        root: '/',
      })
      await storage.setItem(outputPath, image)
    }

    if (!print) {
      consola.error('Print not started.')
      process.exit(1)
    }
  },
})

export const runMain = () => _runMain(main)