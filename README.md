<p align="center">
  <picture>
    <source srcset="https://raw.githubusercontent.com/shba007/unascii/main/public/logo-dark.svg" media="(prefers-color-scheme: dark)">
    <source srcset="https://raw.githubusercontent.com/shba007/unascii/main/public/logo-light.svg" media="(prefers-color-scheme: light)">
    <img src="https://raw.githubusercontent.com/shba007/unascii/main/public/logo-light.svg" alt="UnASCII Logo" width="128">
  </picture>
</p>

<h1 align="center">UnASCII</h1>

<p align="center">
  <em>Print any image in ASCII anywhere (CLI, Node.js, and Browser)</em>
</p>

<p align="center">
  <a href="https://github.com/shba007/unascii/actions/workflows/integrate.yml"><img src="https://github.com/shba007/unascii/actions/workflows/integrate.yml/badge.svg" alt="CI Status"></a>
  <a href="https://npmjs.com/package/@shba007/unascii"><img src="https://img.shields.io/npm/v/@shba007/unascii?color=blue" alt="npm version"></a>
  <a href="https://npmjs.com/package/@shba007/unascii"><img src="https://img.shields.io/npm/dm/@shba007/unascii?color=blue" alt="npm downloads"></a>
  <a href="https://npmjs.com/package/@shba007/unascii"><img src="https://img.shields.io/npm/unpacked-size/@shba007/unascii?color=blue" alt="Unpacked Size"></a>
  <a href="https://github.com/shba007/unascii/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@shba007/unascii?color=blue" alt="License"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-Ready-blue?logo=typescript&logoColor=white" alt="TypeScript"></a>
</p>

**UnASCII** is a universal image-to-ASCII converter made for both terminal and web environments. It dynamically samples image pixels using canvas engines to render ASCII art with true 24-bit ANSI colors in the console or HTML markup for browser DOM integration. Whether you need fast terminal previews, automated text banner generation, or web-based ASCII canvas effects, UnASCII provides both a zero-config CLI and an isomorphic TypeScript API.

### Features

- 🌐 **Universal Runtime Support** – Runs seamlessly in Node.js, Bun, and modern browsers without configuration.
- ⚡ **High-Performance Canvas Engines** – Powered by Rust-based `@napi-rs/canvas` in Node.js and native `HTMLCanvasElement` in the browser.
- 🎨 **24-Bit Color & Grayscale Modes** – Output vibrant ANSI TrueColor in terminals, styled HTML `<span style="color: ...">` in DOM, or clean monochrome ASCII.
- 🔠 **13 Built-in Character Ramps** – Choose from 13 density presets ranging from minimalist symbols to dense alphanumeric, mathematical, and extended unicode ramps.
- 📐 **Aspect Ratio Skewing** – Automatic horizontal character scaling to counteract taller rectangular monospace font dimensions.
- 📦 **Dual ESM & CJS with Full TypeScript** – Lightweight bundle with complete `.d.ts` types and CDN readiness (`esm.sh`).

<p align="center">
  <video controls poster="https://raw.githubusercontent.com/shba007/unascii/main/public/thumbnail.png" src="https://raw.githubusercontent.com/shba007/unascii/main/public/demo.mp4" title="UnASCII Demo" loop muted autoplay width="100%"></video>
</p>

## CLI Usage

Run directly with `npx` (no installation required):

```sh
# Basic usage with a local image
npx @shba007/unascii@latest ./path/to/image.jpg

# Fetch and render directly from a remote URL
npx @shba007/unascii@latest https://example.com/logo.png

# Customize width, character set, and monochrome output
npx @shba007/unascii@latest ./avatar.png --width=60 --characters=codepage437 --grayscale

# Export plain ASCII text directly to a file
npx @shba007/unascii@latest ./banner.png --output=file
```

### CLI Options Table

| Flag           | Type                  | Default        | Description                                                                                                                                                                          |
| :------------- | :-------------------- | :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<path>`       | `string`              | _(Required)_   | Path to a local image file or a remote image URL (`http://` / `https://`).                                                                                                           |
| `--width`      | `number`              | `32`           | Output column width of the ASCII art.                                                                                                                                                |
| `--widthSkew`  | `number`              | `1.75`         | Horizontal aspect ratio multiplier to balance monospace character height.                                                                                                            |
| `--output`     | `'console' \| 'file'` | `console`      | Destination: `console` (prints with ANSI color to terminal) or `file` (writes plain text to `<image-name>.txt`).                                                                     |
| `--characters` | `string`              | `alphanumeric` | Character set preset (`minimalist`, `normal`, `normal2`, `alphabetic`, `alphanumeric`, `numerical`, `extended`, `math`, `arrow`, `grayscale`, `max`, `codepage437`, `blockelement`). |
| `--grayscale`  | `boolean`             | `false`        | Render as monochrome ASCII without color formatting.                                                                                                                                 |
| `--verbose`    | `boolean`             | `false`        | Enable performance benchmarking logs (`loadImage`, `imageDataToASCII`, etc.).                                                                                                        |

> [!NOTE]
> When using `--output file`, UnASCII automatically saves the uncolored text file to `./<image-name>.txt` in the current working directory.

## Programmatic Usage (API)

### Installation

Install using your preferred package manager:

```sh
# ✨ Auto-detect package manager
npx nypm install @shba007/unascii

# npm
npm install @shba007/unascii

# pnpm
pnpm add @shba007/unascii

# yarn
yarn add @shba007/unascii

# bun
bun add @shba007/unascii
```

### Node.js / Bun (ESM)

`asciiPrint` accepts an image path or URL and returns an object with a `getImage()` method that resolves to the formatted ASCII string:

```ts
import { asciiPrint } from '@shba007/unascii'

// Render colored ASCII in terminal
const print = await asciiPrint('./public/logo-light.png', {
  width: 40,
  characters: 'normal',
  grayscale: false,
  output: 'console',
})

const ascii = await print.getImage()
console.log(ascii)
```

### Node.js (CommonJS)

```js
const { asciiPrint } = require('@shba007/unascii')

async function main() {
  const print = await asciiPrint('./public/logo-light.png', {
    width: 32,
    grayscale: true,
  })

  const ascii = await print.getImage()
  console.log(ascii)
}

main()
```

### Saving ASCII to a File (Node.js)

When `output: 'file'` is passed to the API, `getImage()` returns clean ASCII text without ANSI escape sequences:

```ts
import { writeFile } from 'node:fs/promises'
import { asciiPrint } from '@shba007/unascii'

const print = await asciiPrint('./image.png', {
  width: 60,
  output: 'file',
})

const ascii = await print.getImage()
await writeFile('./image.txt', ascii, 'utf-8')
```

### Browser / Deno (CDN via esm.sh)

In browser environments, use `output: 'dom'` to produce HTML with `<span style="color: #hex">` color styling:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>UnASCII Browser Example</title>
    <style>
      body {
        background: #0f172a;
        color: #fff;
        display: flex;
        justify-content: center;
        align-items: center;
        min-height: 100vh;
        margin: 0;
      }
      pre {
        font-family: monospace;
        line-height: 1;
        letter-spacing: 0;
      }
    </style>
  </head>
  <body>
    <pre id="ascii-art">Loading...</pre>

    <script type="module">
      import { asciiPrint } from 'https://esm.sh/@shba007/unascii'

      const print = await asciiPrint('https://raw.githubusercontent.com/shba007/unascii/main/public/logo-light.png', {
        width: 48,
        widthSkew: 2.0,
        output: 'dom',
        characters: 'alphabetic',
        grayscale: false,
      })

      const html = await print.getImage()
      document.getElementById('ascii-art').innerHTML = html
    </script>
  </body>
</html>
```

### API Options Reference

The `asciiPrint(imagePath, options)` function accepts the following options:

| Option       | Type                           | Default          | Description                                                                                                                                                                         |
| :----------- | :----------------------------- | :--------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `width`      | `number`                       | `32`             | Target column width of the ASCII art.                                                                                                                                               |
| `widthSkew`  | `number`                       | `1.75`           | Horizontal aspect ratio multiplier (`width * widthSkew`) to adjust for non-square characters.                                                                                       |
| `widthScale` | `number`                       | `1`              | Trailing space padding multiplier added to character ramps for whitespace balance.                                                                                                  |
| `output`     | `'console' \| 'file' \| 'dom'` | `'console'`      | Output formatting mode: `'console'` (ANSI color in Node, plain text in browser), `'file'` (plain text without ANSI codes), or `'dom'` (HTML `<span style="color: #hex">` elements). |
| `characters` | `ASCIICharacterSet`            | `'alphanumeric'` | Character ramp preset name (see table below).                                                                                                                                       |
| `grayscale`  | `boolean`                      | `false`          | When `true`, disables colorization and renders monochromatic ASCII.                                                                                                                 |

#### Return Value

`asciiPrint` returns a `Promise<Print>`:

```ts
interface Print {
  getImage: () => Promise<string>
}
```

### Character Ramp Presets

UnASCII ships with 13 built-in character ramps:

| Preset                     | Length | Characters                                                       |
| :------------------------- | :----- | :--------------------------------------------------------------- |
| `minimalist`               | 4      | `#+-.`                                                           |
| `normal`                   | 9      | `@%#*+=-:.`                                                      |
| `normal2`                  | 8      | `&$Xx+;:.`                                                       |
| `alphabetic`               | 26     | `ABCDEFGHIJKLMNOPQRSTUVWXYZ`                                     |
| `alphanumeric` _(default)_ | 62     | `ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890abcdefghijklmnopqrstuvwxyz` |
| `numerical`                | 10     | `0896452317`                                                     |
| `extended`                 | 19     | `@%#{}[]()<>^*+=~-:.`                                            |
| `math`                     | 10     | `+-×÷=≠≈∞√π`                                                     |
| `arrow`                    | 8      | `↑↗→↘↓↙←↖`                                                       |
| `grayscale`                | 69     | `@$BWM#*oahkbdpwmZO0QCJYXzcvnxrjft/\|()1{}[]-_+~<>i!lI;:,"^'.`   |
| `max`                      | 180+   | Full extended unicode and diacritics spectrum                    |
| `codepage437`              | 4      | `█▓▒░`                                                           |
| `blockelement`             | 1      | `█`                                                              |

## Development

<details>
<summary>Local Development Setup</summary>

1. **Clone the repository:**

   ```sh
   git clone https://github.com/shba007/unascii.git
   cd unascii
   ```

2. **Install dependencies:**

   ```sh
   # Recommended with Bun or pnpm
   bun install
   # or
   pnpm install
   ```

3. **Available scripts:**
   - `bun run dev` / `pnpm dev` – Run interactive test runner via Vitest
   - `bun run build` / `pnpm build` – Build package with `unbuild` (outputs ESM, CJS, and TypeScript definitions to `dist/`)
   - `bun run test` / `pnpm test` – Run linter, type checks, and Vitest suite with coverage
   - `bun run test:types` – Typecheck via `tsc --noEmit`
   - `bun run lint` / `pnpm lint` – Lint and auto-fix with `oxlint`
   - `bun run format` / `pnpm format` – Code formatting with `oxfmt`

</details>

## License

Published under the [MIT](https://github.com/shba007/unascii/blob/main/LICENSE) License.

<a href="https://github.com/shba007/unascii/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=shba007/unascii" alt="Contributors" />
</a>