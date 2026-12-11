import { resolveGlyphRamp, resolveThemeColors, SPACE_GLYPH_INDEX } from './engine'
import type { AsciiFrameBuffer, AsciiGridOptions } from './types'
import { DEFAULT_ASCII_OPTIONS, hexToRgb } from './utils'

const WGSL_ASCII_COMPUTE = /* wgsl */ `
struct Params {
  cols: u32,
  rows: u32,
  srcWidth: u32,
  srcHeight: u32,
  rampLen: u32,
  flags: u32, // bit0: mirror, bit1: invert, bit2: dither, bit3: edgeDetection
  colorMode: u32, // 0: mono, 1: source, 2: theme, 3: duo
  spaceMask: u32, // 1 if last glyph in ramp is space
  contrast: f32,
  brightOffset: f32,
  fgR: f32,
  fgG: f32,
  fgB: f32,
  secR: f32,
  secG: f32,
  secB: f32,
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: Params;
@group(0) @binding(2) var<storage, read_write> outCells: array<u32>;

const BAYER4 = array<f32, 16>(
   0.0/16.0,  8.0/16.0,  2.0/16.0, 10.0/16.0,
  12.0/16.0,  4.0/16.0, 14.0/16.0,  6.0/16.0,
   3.0/16.0, 11.0/16.0,  1.0/16.0,  9.0/16.0,
  15.0/16.0,  7.0/16.0, 13.0/16.0,  5.0/16.0
);

fn sampleCell(cx: i32, cy: i32) -> vec4<f32> {
  let clampedX = clamp(cx, 0, i32(params.cols) - 1);
  let clampedY = clamp(cy, 0, i32(params.rows) - 1);
  let mirroredX = select(clampedX, i32(params.cols) - 1 - clampedX, (params.flags & 1u) != 0u);
  let sx = clamp(i32((f32(mirroredX) + 0.5) * f32(params.srcWidth) / f32(params.cols)), 0, i32(params.srcWidth) - 1);
  let sy = clamp(i32((f32(clampedY) + 0.5) * f32(params.srcHeight) / f32(params.rows)), 0, i32(params.srcHeight) - 1);
  return textureLoad(srcTex, vec2<i32>(sx, sy), 0);
}

fn adjustedLuma(rgba: vec4<f32>) -> f32 {
  var lum = (0.299 * rgba.r + 0.587 * rgba.g + 0.114 * rgba.b) * 255.0;
  lum = clamp((lum - 128.0) * params.contrast + 128.0 + params.brightOffset, 0.0, 255.0);
  if ((params.flags & 2u) != 0u) {
    lum = 255.0 - lum;
  }
  return lum;
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.cols || gid.y >= params.rows) {
    return;
  }
  let idx = gid.y * params.cols + gid.x;
  let rgba = sampleCell(i32(gid.x), i32(gid.y));
  if (rgba.a < 0.0625) {
    let r = u32(clamp(params.fgR, 0.0, 255.0));
    let g = u32(clamp(params.fgG, 0.0, 255.0));
    let b = u32(clamp(params.fgB, 0.0, 255.0));
    outCells[idx] = 255u | (r << 8u) | (g << 16u) | (b << 24u);
    return;
  }

  var lum = adjustedLuma(rgba);

  if ((params.flags & 8u) != 0u) {
    let x = i32(gid.x);
    let y = i32(gid.y);
    if (x == 0 || y == 0 || gid.x == params.cols - 1u || gid.y == params.rows - 1u) {
      lum = 255.0;
    } else {
      let tl = adjustedLuma(sampleCell(x - 1, y - 1));
      let tc = adjustedLuma(sampleCell(x, y - 1));
      let tr = adjustedLuma(sampleCell(x + 1, y - 1));
      let ml = adjustedLuma(sampleCell(x - 1, y));
      let mr = adjustedLuma(sampleCell(x + 1, y));
      let bl = adjustedLuma(sampleCell(x - 1, y + 1));
      let bc = adjustedLuma(sampleCell(x, y + 1));
      let br = adjustedLuma(sampleCell(x + 1, y + 1));
      let gx = -tl + tr - 2.0 * ml + 2.0 * mr - bl + br;
      let gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
      lum = 255.0 - min(255.0, sqrt(gx * gx + gy * gy));
    }
  }

  var dithered = lum;
  if ((params.flags & 4u) != 0u && params.rampLen > 1u && lum > 1.0 && lum < 254.0) {
    let bayerIdx = (gid.y & 3u) * 4u + (gid.x & 3u);
    let centered = (BAYER4[bayerIdx] * 16.0 + 0.5) / 16.0 - 0.5;
    let threshold = centered * (192.0 / f32(params.rampLen - 1u));
    dithered = clamp(lum + threshold, 0.0, 255.0);
  }

  let maxIdx = f32(max(1u, params.rampLen) - 1u);
  let levelIdx = min(params.rampLen - 1u, u32(floor((dithered / 255.0) * maxIdx)));

  var outR = params.fgR;
  var outG = params.fgG;
  var outB = params.fgB;

  if (params.colorMode == 1u) {
    outR = rgba.r * 255.0;
    outG = rgba.g * 255.0;
    outB = rgba.b * 255.0;
  } else if (params.colorMode == 2u) {
    let t = (dithered / 255.0) * 0.45;
    outR = mix(params.fgR, params.secR, t);
    outG = mix(params.fgG, params.secG, t);
    outB = mix(params.fgB, params.secB, t);
  } else if (params.colorMode == 3u) {
    let t = dithered / 255.0;
    outR = mix(params.fgR, params.secR, t);
    outG = mix(params.fgG, params.secG, t);
    outB = mix(params.fgB, params.secB, t);
  }

  let rByte = u32(clamp(round(outR), 0.0, 255.0));
  let gByte = u32(clamp(round(outG), 0.0, 255.0));
  let bByte = u32(clamp(round(outB), 0.0, 255.0));

  outCells[idx] = (levelIdx & 0xffu) | (rByte << 8u) | (gByte << 16u) | (bByte << 24u);
}
`

export type WebGpuImageSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap

/* eslint-disable @typescript-eslint/no-explicit-any */
interface GpuContext {
  device: any
  pipeline: any
  uniformBuffer: any
  srcTexture: any
  srcW: number
  srcH: number
  storageBuffer: any
  readBuffer: any
  capacityCells: number
  bindGroup: any
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export class WebGpuAsciiPipeline {
  private gpu: GpuContext | null = null
  private charIndices = new Uint16Array(0)
  private rgb = new Uint8Array(0)
  private uniformScratch = new ArrayBuffer(64)
  private uniformU32 = new Uint32Array(this.uniformScratch)
  private uniformF32 = new Float32Array(this.uniformScratch)

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'gpu' in navigator
  }

  async init(): Promise<boolean> {
    if (this.gpu) return true
    if (!WebGpuAsciiPipeline.isSupported()) return false

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const navGpu = (navigator as any).gpu
      const adapter = await navGpu.requestAdapter({ powerPreference: 'high-performance' })
      if (!adapter) return false
      const device = await adapter.requestDevice()

      const shaderModule = device.createShaderModule({ code: WGSL_ASCII_COMPUTE })
      const pipeline = device.createComputePipeline({
        compute: { entryPoint: 'main', module: shaderModule },
        layout: 'auto',
      })

      // GPUBufferUsage.UNIFORM (64) | GPUBufferUsage.COPY_DST (8)
      const uniformBuffer = device.createBuffer({ size: 64, usage: 64 | 8 })

      this.gpu = {
        bindGroup: null,
        capacityCells: 0,
        device,
        pipeline,
        readBuffer: null,
        srcH: 0,
        srcTexture: null,
        srcW: 0,
        storageBuffer: null,
        uniformBuffer,
      }
      return true
    } catch {
      return false
    }
  }

  private ensureResources(srcW: number, srcH: number, totalCells: number) {
    if (!this.gpu) return
    const { device, pipeline, uniformBuffer } = this.gpu
    let needsBind = false

    if (!this.gpu.srcTexture || this.gpu.srcW !== srcW || this.gpu.srcH !== srcH) {
      this.gpu.srcTexture?.destroy()
      // TEXTURE_BINDING (4) | COPY_DST (2) | RENDER_ATTACHMENT (16)
      this.gpu.srcTexture = device.createTexture({
        format: 'rgba8unorm',
        size: [srcW, srcH, 1],
        usage: 4 | 2 | 16,
      })
      this.gpu.srcW = srcW
      this.gpu.srcH = srcH
      needsBind = true
    }

    if (this.gpu.capacityCells < totalCells) {
      this.gpu.storageBuffer?.destroy()
      this.gpu.readBuffer?.destroy()
      const byteLen = Math.max(256, totalCells * 4)
      // STORAGE (128) | COPY_SRC (4)
      this.gpu.storageBuffer = device.createBuffer({ size: byteLen, usage: 128 | 4 })
      // MAP_READ (1) | COPY_DST (8)
      this.gpu.readBuffer = device.createBuffer({ size: byteLen, usage: 1 | 8 })
      this.gpu.capacityCells = totalCells
      needsBind = true
    }

    if (this.charIndices.length < totalCells) {
      this.charIndices = new Uint16Array(totalCells)
      this.rgb = new Uint8Array(totalCells * 3)
    }

    if (needsBind || !this.gpu.bindGroup) {
      this.gpu.bindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: this.gpu.srcTexture.createView() },
          { binding: 1, resource: { buffer: uniformBuffer } },
          { binding: 2, resource: { buffer: this.gpu.storageBuffer } },
        ],
        layout: pipeline.getBindGroupLayout(0),
      })
    }
  }

  async process(source: WebGpuImageSource, columns = DEFAULT_ASCII_OPTIONS.columns, charAspectRatio = DEFAULT_ASCII_OPTIONS.charAspectRatio, opts: AsciiGridOptions = {}): Promise<AsciiFrameBuffer> {
    if (!this.gpu) {
      const ok = await this.init()
      if (!ok || !this.gpu) {
        throw new Error('WebGPU not available')
      }
    }

    let srcW = 0
    let srcH = 0
    if (source instanceof HTMLVideoElement) {
      srcW = source.videoWidth
      srcH = source.videoHeight
    } else if (source instanceof HTMLImageElement) {
      srcW = source.naturalWidth || source.width
      srcH = source.naturalHeight || source.height
    } else {
      srcW = source.width
      srcH = source.height
    }

    if (srcW === 0 || srcH === 0) {
      throw new Error('Image source has zero dimensions')
    }

    const cols = Math.max(8, Math.round(columns))
    const rows = Math.max(4, Math.round((srcH / srcW) * cols * charAspectRatio))
    const totalCells = cols * rows

    this.ensureResources(srcW, srcH, totalCells)

    const { device, pipeline, uniformBuffer, srcTexture, storageBuffer, readBuffer, bindGroup } = this.gpu

    device.queue.copyExternalImageToTexture({ source }, { texture: srcTexture }, [srcW, srcH])

    const ramp = resolveGlyphRamp(opts)
    const rampLen = Math.max(1, ramp.length)
    const { backgroundColor, foregroundColor, secondaryColor } = resolveThemeColors(opts)
    const fg = hexToRgb(foregroundColor)
    const sec = hexToRgb(secondaryColor)

    const mirror = opts.mirror ?? false
    const invert = opts.invert ?? DEFAULT_ASCII_OPTIONS.invert
    const dither = opts.dither ?? false
    const edgeDetection = opts.edgeDetection ?? DEFAULT_ASCII_OPTIONS.edgeDetection
    const contrast = opts.contrast ?? DEFAULT_ASCII_OPTIONS.contrast
    const brightness = opts.brightness ?? DEFAULT_ASCII_OPTIONS.brightness
    const colorMode = opts.colorMode ?? DEFAULT_ASCII_OPTIONS.colorMode
    const lineHeight = opts.lineHeight ?? DEFAULT_ASCII_OPTIONS.lineHeight

    const flags = (mirror ? 1 : 0) | (invert ? 2 : 0) | (dither ? 4 : 0) | (edgeDetection ? 8 : 0)
    const colorModeId = colorMode === 'source' ? 1 : colorMode === 'theme' ? 2 : colorMode === 'duo' ? 3 : 0

    this.uniformU32[0] = cols
    this.uniformU32[1] = rows
    this.uniformU32[2] = srcW
    this.uniformU32[3] = srcH
    this.uniformU32[4] = rampLen
    this.uniformU32[5] = flags
    this.uniformU32[6] = colorModeId
    this.uniformU32[7] = 1
    this.uniformF32[8] = contrast
    this.uniformF32[9] = brightness * 2.55
    this.uniformF32[10] = fg.r
    this.uniformF32[11] = fg.g
    this.uniformF32[12] = fg.b
    this.uniformF32[13] = sec.r
    this.uniformF32[14] = sec.g
    this.uniformF32[15] = sec.b

    device.queue.writeBuffer(uniformBuffer, 0, this.uniformScratch)

    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.dispatchWorkgroups(Math.ceil(cols / 16), Math.ceil(rows / 16))
    pass.end()

    encoder.copyBufferToBuffer(storageBuffer, 0, readBuffer, 0, totalCells * 4)
    device.queue.submit([encoder.finish()])

    // GPUMapMode.READ = 1
    await readBuffer.mapAsync(1, 0, totalCells * 4)
    const mapped = new Uint32Array(readBuffer.getMappedRange(0, totalCells * 4))

    const outChar = this.charIndices
    const outRgb = this.rgb
    for (let i = 0; i < totalCells; i++) {
      const packed = mapped[i]
      const level = packed & 0xff
      if (level === 255 || (ramp[level] ?? ' ') === ' ') {
        outChar[i] = SPACE_GLYPH_INDEX
      } else {
        outChar[i] = level
      }
      const off = i * 3
      outRgb[off] = (packed >> 8) & 0xff
      outRgb[off + 1] = (packed >> 16) & 0xff
      outRgb[off + 2] = (packed >> 24) & 0xff
    }

    readBuffer.unmap()

    return {
      backend: 'webgpu',
      backgroundColor,
      charIndices: outChar.subarray(0, totalCells),
      height: rows,
      levels: rampLen,
      lineHeight,
      ramp,
      rgb: outRgb.subarray(0, totalCells * 3),
      width: cols,
    }
  }

  destroy() {
    if (!this.gpu) return
    this.gpu.srcTexture?.destroy()
    this.gpu.storageBuffer?.destroy()
    this.gpu.readBuffer?.destroy()
    this.gpu.uniformBuffer?.destroy()
    this.gpu = null
  }
}