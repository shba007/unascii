<script lang="ts">
  import { onMount } from 'svelte';
  import {
    DEFAULT_ASCII_OPTIONS,
    STUDIO_PALETTES,
    asciiBufferToGrid,
    createAsciiProcessor,
    gridToSvg,
    type AsciiBackend,
    type AsciiFrameBuffer,
    type ColorMode,
    type StudioPaletteId,
  } from '@shba007/unascii/browser';
  import { AsciiCanvasRenderer } from '#lib/renderer';

  // Studio Controls (Svelte 5 Runes — defaults sourced from @shba007/unascii)
  let columns = $state(DEFAULT_ASCII_OPTIONS.columns);
  let selectedPalette = $state<StudioPaletteId>('beadwork');
  let customCharacters = $state(DEFAULT_ASCII_OPTIONS.customCharacters);
  let edgeDetection = $state(DEFAULT_ASCII_OPTIONS.edgeDetection);
  let dither = $state(DEFAULT_ASCII_OPTIONS.dither);
  let invert = $state(DEFAULT_ASCII_OPTIONS.invert);
  let mirror = $state(DEFAULT_ASCII_OPTIONS.mirror);
  let contrast = $state(DEFAULT_ASCII_OPTIONS.contrast);
  let brightness = $state(DEFAULT_ASCII_OPTIONS.brightness);
  let colorMode = $state<ColorMode>(DEFAULT_ASCII_OPTIONS.colorMode);
  let foregroundColor = $state(DEFAULT_ASCII_OPTIONS.foregroundColor);
  let secondaryColor = $state(DEFAULT_ASCII_OPTIONS.secondaryColor);
  let lineSpacing = $state(DEFAULT_ASCII_OPTIONS.lineHeight);

  // Theme State (adapts to device prefers-color-scheme, overridable via top-right toggle)
  let isDark = $state(false);

  // Input / Playback State
  let sourceMode = $state<'webcam' | 'image'>('webcam');
  let cameraState = $state<'initializing' | 'ready' | 'unavailable'>('initializing');
  let cameraError = $state<string | null>(null);
  let frozen = $state(false);
  let fps = $state(0);
  let backend = $state<AsciiBackend>('cpu');
  let gpuAvailable = $state(false);
  let levels = $state(6);
  let copied = $state(false);
  let isDragging = $state(false);
  let mobileControlsOpen = $state(false);
  let drawerTouchStartY = 0;

  function handleDrawerTouchStart(e: TouchEvent) {
    drawerTouchStartY = e.touches[0]?.clientY ?? 0;
  }

  function handleDrawerTouchEnd(e: TouchEvent) {
    const endY = e.changedTouches[0]?.clientY ?? 0;
    if (endY - drawerTouchStartY > 56) {
      mobileControlsOpen = false;
    }
  }

  let asciiCanvas: HTMLCanvasElement | undefined = $state();
  let videoEl: HTMLVideoElement | undefined = $state();
  let fileInput: HTMLInputElement | undefined = $state();
  let stream: MediaStream | null = null;
  let uploadedImage: HTMLImageElement | null = null;
  let lastBuffer: AsciiFrameBuffer | null = null;
  const processor = createAsciiProcessor();
  const renderer = new AsciiCanvasRenderer();
  let rafId = 0;
  let frameCount = 0;
  let lastFpsTick = performance.now();

  const hasActiveCanvas = $derived(
    (sourceMode === 'webcam' && cameraState === 'ready') ||
      (sourceMode === 'image' && uploadedImage !== null),
  );

  async function processFrame(now: number) {
    try {
      let src: HTMLVideoElement | HTMLImageElement | null = null;
      if (sourceMode === 'webcam' && cameraState === 'ready' && videoEl && videoEl.readyState >= 2) {
        src = videoEl;
      } else if (sourceMode === 'image' && uploadedImage) {
        src = uploadedImage;
      }

      if (src && asciiCanvas) {
        const effectiveInvert = isDark ? !invert : invert;
        const resolvedBg = isDark
          ? invert
            ? '#fcfcfb'
            : '#0c0c0c'
          : invert
            ? '#111111'
            : '#fcfcfb';
        const resolvedFg =
          isDark && foregroundColor.toLowerCase() === '#171717' ? '#f5f5f4' : foregroundColor;

        const buffer = await processor.process(src, {
          backgroundColor: resolvedBg,
          brightness,
          charAspectRatio: DEFAULT_ASCII_OPTIONS.charAspectRatio,
          characters: selectedPalette,
          colorMode,
          columns,
          contrast,
          customCharacters,
          dither,
          edgeDetection,
          foregroundColor:
            invert && !isDark ? resolvedFg : isDark && !invert ? '#f5f5f4' : resolvedFg,
          invert: effectiveInvert,
          lineHeight: lineSpacing,
          mirror: sourceMode === 'webcam' ? mirror : false,
          secondaryColor,
        });
        lastBuffer = buffer;
        backend = buffer.backend;
        levels = buffer.levels;
        renderer.render(asciiCanvas, buffer);
      }
    } catch {
      // Ignore transient frame errors during camera startup
    }

    frameCount++;
    if (now - lastFpsTick >= 500) {
      fps = hasActiveCanvas ? Math.round((frameCount * 1000) / (now - lastFpsTick)) : 0;
      frameCount = 0;
      lastFpsTick = now;
    }
  }

  function startLoop() {
    cancelAnimationFrame(rafId);
    const tick = async (now: number) => {
      if (!frozen && sourceMode === 'webcam' && cameraState === 'ready') {
        await processFrame(now);
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  async function enableWebcam() {
    sourceMode = 'webcam';
    cameraState = 'initializing';
    cameraError = null;
    fps = 0;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API unavailable in this browser context');
      }
      stopWebcam();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play();
      }
      cameraState = 'ready';
      frozen = false;
      startLoop();
    } catch (err) {
      cameraState = 'unavailable';
      cameraError = err instanceof Error ? err.message : 'Camera permission denied or no device found';
    }
  }

  function stopWebcam() {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      stream = null;
    }
  }

  async function loadFile(file: File) {
    if (!file.type.startsWith('image/')) return;
    stopWebcam();
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.addEventListener('load', async () => {
      URL.revokeObjectURL(url);
      uploadedImage = img;
      sourceMode = 'image';
      frozen = false;
      await processFrame(performance.now());
    });
    img.src = url;
  }

  function handleFileChange(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void loadFile(file);
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    isDragging = false;
    const file = e.dataTransfer?.files?.[0];
    if (file) void loadFile(file);
  }

  function toggleFreeze() {
    if (!hasActiveCanvas) return;
    frozen = !frozen;
    if (!frozen && sourceMode === 'webcam' && cameraState === 'ready') {
      startLoop();
    }
  }

  async function copyAscii() {
    if (!lastBuffer) return;
    const grid = asciiBufferToGrid(lastBuffer);
    await navigator.clipboard.writeText(grid.text);
    copied = true;
    setTimeout(() => {
      copied = false;
    }, 1500);
  }

  function downloadFile(content: BlobPart, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportTxt() {
    if (!lastBuffer) return;
    const grid = asciiBufferToGrid(lastBuffer);
    downloadFile(grid.text, 'unascii-art.txt', 'text/plain;charset=utf-8');
  }

  function exportPng() {
    if (!asciiCanvas || !hasActiveCanvas) return;
    asciiCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'unascii-art.png';
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  }

  function exportSvg() {
    if (!lastBuffer) return;
    const grid = asciiBufferToGrid(lastBuffer);
    downloadFile(gridToSvg(grid), 'unascii-art.svg', 'image/svg+xml;charset=utf-8');
  }

  function applyTheme(dark: boolean, persist = false) {
    isDark = dark;
    document.documentElement.classList.toggle('dark', dark);
    if (persist) {
      try {
        localStorage.setItem('unascii-theme', dark ? 'dark' : 'light');
      } catch {
        // Ignore storage errors
      }
    }
  }

  function toggleTheme() {
    applyTheme(!isDark, true);
  }

  function toggleEngine() {
    if (!gpuAvailable) return;
    const next = backend === 'webgpu' ? 'cpu' : 'webgpu';
    processor.setPreferredEngine(next);
    backend = processor.backend;
  }

  // Re-render immediately when any control changes while paused or viewing static image
  $effect(() => {
    void [
      backend,
      isDark,
      columns,
      selectedPalette,
      customCharacters,
      edgeDetection,
      dither,
      invert,
      mirror,
      contrast,
      brightness,
      colorMode,
      foregroundColor,
      secondaryColor,
      lineSpacing,
    ];
    if (hasActiveCanvas && (frozen || sourceMode === 'image')) {
      void processFrame(performance.now());
    }
  });

  onMount(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('unascii-theme');
    } catch {
      // Ignore storage errors
    }
    applyTheme(saved ? saved === 'dark' : media.matches, false);

    const onMediaChange = (e: MediaQueryListEvent) => {
      try {
        if (!localStorage.getItem('unascii-theme')) {
          applyTheme(e.matches, false);
        }
      } catch {
        applyTheme(e.matches, false);
      }
    };
    media.addEventListener('change', onMediaChange);

    void processor.init().then((b) => {
      gpuAvailable = processor.gpuAvailable;
      backend = b;
    });
    void enableWebcam();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        e.preventDefault();
        toggleFreeze();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      stopWebcam();
      processor.destroy();
      media.removeEventListener('change', onMediaChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  });
</script>

<main class="h-[100dvh] w-screen bg-[#fcfcfb] dark:bg-[#0c0c0c] overflow-hidden relative flex md:flex-row">
  <video bind:this={videoEl} class="hidden" playsinline muted></video>
  <input
    bind:this={fileInput}
    type="file"
    accept="image/*"
    class="hidden"
    onchange={handleFileChange}
  />

  {#if mobileControlsOpen}
    <button
      type="button"
      aria-label="Close controls drawer"
      onclick={() => (mobileControlsOpen = false)}
      class="md:hidden fixed inset-0 z-30 bg-black/35 backdrop-blur-[1px] cursor-default"
    ></button>
  {/if}

  <!-- CONTROLS SIDEBAR (Desktop) / BOTTOM SLIDE-UP DRAWER (Mobile) -->
  <aside
    aria-label="Controls"
    class="fixed inset-x-0 bottom-0 z-40 w-full max-h-[78dvh] rounded-t-2xl border-t border-neutral-200 dark:border-neutral-800 shadow-2xl transition-transform duration-300 ease-out bg-[#f8f8f7] dark:bg-[#141414] flex flex-col overflow-y-auto shrink-0 md:static md:z-auto md:translate-y-0 md:pointer-events-auto md:w-[272px] md:max-h-none md:rounded-none md:border-t-0 md:border-r md:shadow-none md:transition-none {mobileControlsOpen
      ? 'translate-y-0 pointer-events-auto'
      : 'translate-y-full pointer-events-none'}"
  >
    <!-- Mobile Drawer Grab Handle -->
    <div
      role="presentation"
      class="md:hidden sticky top-0 z-20 flex justify-center pt-2.5 pb-1 bg-[#f8f8f7] dark:bg-[#141414] rounded-t-2xl cursor-grab active:cursor-grabbing"
      ontouchstart={handleDrawerTouchStart}
      ontouchend={handleDrawerTouchEnd}
      onclick={() => (mobileControlsOpen = false)}
    >
      <span class="h-1 w-10 rounded-full bg-neutral-300 dark:bg-neutral-700"></span>
    </div>

    <!-- Sidebar Top Header -->
    <div class="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between sticky top-[18px] md:top-0 z-10 bg-[#f8f8f7] dark:bg-[#141414]">
      <span class="text-[11px] font-semibold tracking-[0.14em] text-neutral-700 dark:text-neutral-200 uppercase">
        Controls
      </span>
      <div class="flex items-center gap-2 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
        <button
          type="button"
          disabled={!gpuAvailable}
          onclick={toggleEngine}
          title={gpuAvailable
            ? `Switch engine (currently ${backend === 'webgpu' ? 'WebGPU' : 'CPU'})`
            : 'WebGPU unavailable in this browser'}
          class="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1a1a1a] px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
        >
          {backend === 'webgpu' ? 'GPU' : 'CPU'}
        </button>
        <span>{fps} FPS</span>
        <button
          type="button"
          aria-label="Close controls"
          onclick={() => (mobileControlsOpen = false)}
          class="md:hidden ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1a1a1a] text-neutral-600 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 cursor-pointer"
        >
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>

    <div class="p-4 space-y-5 text-xs">
      <!-- RESOLUTION -->
      <section class="space-y-2">
        <h2 class="text-[10px] font-semibold tracking-[0.12em] text-neutral-400 dark:text-neutral-500 uppercase">
          Resolution
        </h2>
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-neutral-600 dark:text-neutral-300">columns</span>
          <span class="text-neutral-500 dark:text-neutral-400 tabular-nums">{columns}</span>
        </div>
        <input
          type="range"
          min="64"
          max="512"
          step="2"
          bind:value={columns}
          class="studio-slider w-full"
        />
      </section>

      <!-- GLYPH PALETTE -->
      <section class="space-y-2">
        <h2 class="text-[10px] font-semibold tracking-[0.12em] text-neutral-400 dark:text-neutral-500 uppercase">
          Glyph Palette
        </h2>
        <div class="grid grid-cols-2 gap-1.5">
          {#each STUDIO_PALETTES as pal (pal.id)}
            <button
              type="button"
              onclick={() => (selectedPalette = pal.id)}
              class="rounded-md border px-2.5 py-2 text-left transition-colors cursor-pointer {selectedPalette ===
              pal.id
                ? 'bg-[#ecece9] dark:bg-[#242422] border-neutral-800 dark:border-neutral-300 shadow-[inset_0_0_0_0.5px_#171717] dark:shadow-[inset_0_0_0_0.5px_#d4d4d4]'
                : 'bg-white dark:bg-[#1a1a1a] border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'}"
            >
              <div class="text-[11px] tracking-wider text-neutral-800 dark:text-neutral-100 truncate leading-tight">
                {pal.preview}
              </div>
              <div class="text-[10px] text-neutral-400 dark:text-neutral-500 mt-1">{pal.label}</div>
            </button>
          {/each}
        </div>
        {#if selectedPalette === 'custom'}
          <input
            type="text"
            bind:value={customCharacters}
            placeholder="Dark → light chars (e.g. @#*+.)"
            class="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1a1a1a] px-2.5 py-1.5 text-[11px] text-neutral-800 dark:text-neutral-100 focus:border-neutral-800 dark:focus:border-neutral-300 focus:outline-none"
          />
        {/if}
      </section>

      <!-- PROCESSING -->
      <section class="space-y-2.5">
        <h2 class="text-[10px] font-semibold tracking-[0.12em] text-neutral-400 dark:text-neutral-500 uppercase">
          Processing
        </h2>

        {#each [
          { label: 'edge detection', get: () => edgeDetection, set: (v: boolean) => (edgeDetection = v) },
          { label: 'dither', get: () => dither, set: (v: boolean) => (dither = v) },
          { label: 'invert', get: () => invert, set: (v: boolean) => (invert = v) },
          { label: 'mirror', get: () => mirror, set: (v: boolean) => (mirror = v) },
        ] as toggle (toggle.label)}
          <label class="flex items-center justify-between cursor-pointer select-none">
            <span class="text-[11px] text-neutral-600 dark:text-neutral-300">{toggle.label}</span>
            <button
              type="button"
              role="switch"
              aria-checked={toggle.get()}
              aria-label={toggle.label}
              onclick={() => toggle.set(!toggle.get())}
              class="relative inline-flex h-4.5 w-8 items-center rounded-full transition-colors cursor-pointer {toggle.get()
                ? 'bg-neutral-900 dark:bg-neutral-100'
                : 'bg-neutral-300 dark:bg-neutral-700'}"
            >
              <span
                class="inline-block h-3.5 w-3.5 transform rounded-full bg-white dark:bg-neutral-900 shadow transition-transform {toggle.get()
                  ? 'translate-x-4'
                  : 'translate-x-0.5'}"
              ></span>
            </button>
          </label>
        {/each}

        <div class="pt-1 space-y-1">
          <div class="flex items-center justify-between text-[11px]">
            <span class="text-neutral-600 dark:text-neutral-300">contrast</span>
            <span class="text-neutral-500 dark:text-neutral-400 tabular-nums">{contrast.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min="0.3"
            max="2.5"
            step="0.05"
            bind:value={contrast}
            class="studio-slider w-full"
          />
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between text-[11px]">
            <span class="text-neutral-600 dark:text-neutral-300">brightness</span>
            <span class="text-neutral-500 dark:text-neutral-400 tabular-nums">{brightness}</span>
          </div>
          <input
            type="range"
            min="-50"
            max="50"
            step="1"
            bind:value={brightness}
            class="studio-slider w-full"
          />
        </div>
      </section>

      <!-- COLOR -->
      <section class="space-y-2">
        <h2 class="text-[10px] font-semibold tracking-[0.12em] text-neutral-400 dark:text-neutral-500 uppercase">
          Color
        </h2>
        <div class="text-[11px] text-neutral-600 dark:text-neutral-300">mode</div>
        <div class="grid grid-cols-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1a1a1a] p-0.5">
          {#each ['mono', 'source', 'theme', 'duo'] as mode (mode)}
            <button
              type="button"
              onclick={() => (colorMode = mode as ColorMode)}
              class="rounded py-1 text-[10px] transition-colors cursor-pointer {colorMode === mode
                ? 'bg-[#ecece9] dark:bg-[#2a2a27] font-semibold text-neutral-900 dark:text-neutral-100'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'}"
            >
              {mode}
            </button>
          {/each}
        </div>

        {#if colorMode === 'theme' || colorMode === 'duo' || colorMode === 'mono'}
          <div class="flex items-center gap-2 pt-1">
            <label class="flex items-center gap-1.5 text-[10px] text-neutral-500 dark:text-neutral-400">
              <input
                type="color"
                bind:value={foregroundColor}
                class="h-5 w-5 cursor-pointer rounded border border-neutral-200 dark:border-neutral-700 bg-transparent p-0"
              />
              ink
            </label>
            {#if colorMode === 'theme' || colorMode === 'duo'}
              <label class="flex items-center gap-1.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                <input
                  type="color"
                  bind:value={secondaryColor}
                  class="h-5 w-5 cursor-pointer rounded border border-neutral-200 dark:border-neutral-700 bg-transparent p-0"
                />
                accent
              </label>
            {/if}
          </div>
        {/if}
      </section>

      <!-- TYPOGRAPHY -->
      <section class="space-y-2 pb-2">
        <h2 class="text-[10px] font-semibold tracking-[0.12em] text-neutral-400 dark:text-neutral-500 uppercase">
          Typography
        </h2>
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-neutral-600 dark:text-neutral-300">line height</span>
          <span class="text-neutral-500 dark:text-neutral-400 tabular-nums">{lineSpacing.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min="0.85"
          max="1.4"
          step="0.02"
          bind:value={lineSpacing}
          class="studio-slider w-full"
        />
      </section>
    </div>
  </aside>

  <!-- RIGHT MAIN CANVAS VIEWPORT -->
  <section
    aria-label="ASCII Canvas Viewport"
    class="flex-1 flex flex-col min-w-0 min-h-0 bg-[#fcfcfb] dark:bg-[#0c0c0c] relative"
    ondragover={(e) => {
      e.preventDefault();
      isDragging = true;
    }}
    ondragleave={() => (isDragging = false)}
    ondrop={handleDrop}
  >
    <!-- Top Viewport Header -->
    <header class="px-5 py-3 border-b border-neutral-200/70 dark:border-neutral-800/80 flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-2">
          <span
            class="inline-block h-2 w-2 rounded-full {hasActiveCanvas && !frozen
              ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]'
              : 'bg-neutral-400 dark:bg-neutral-600'}"
          ></span>
          <span class="text-xs font-semibold tracking-tight text-neutral-800 dark:text-neutral-100">unascii</span>
        </div>

        <div class="flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161616] p-0.5 text-[10px]">
          <button
            type="button"
            onclick={enableWebcam}
            class="px-2 py-0.5 rounded cursor-pointer {sourceMode === 'webcam'
              ? 'bg-[#ecece9] dark:bg-[#2a2a27] text-neutral-900 dark:text-neutral-100 font-medium'
              : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'}"
          >
            cam
          </button>
          <button
            type="button"
            onclick={() => fileInput?.click()}
            class="px-2 py-0.5 rounded cursor-pointer {sourceMode === 'image'
              ? 'bg-[#ecece9] dark:bg-[#2a2a27] text-neutral-900 dark:text-neutral-100 font-medium'
              : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'}"
          >
            upload
          </button>
        </div>
      </div>

      <div class="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
        <span>{columns} cols</span>
        <span>{levels} levels</span>
        <button
          type="button"
          onclick={toggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          class="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161616] text-neutral-600 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 transition-colors cursor-pointer"
        >
          {#if isDark}
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          {:else}
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          {/if}
        </button>
      </div>
    </header>

    <!-- Center ASCII Canvas / Camera Placeholder -->
    <div class="flex-1 flex items-center justify-center p-3 overflow-hidden relative">
      {#if hasActiveCanvas}
        <canvas bind:this={asciiCanvas} class="block select-none"></canvas>
      {:else}
        <div class="max-w-sm w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#f8f8f7] dark:bg-[#141414] p-6 text-center space-y-4">
          <div class="mx-auto h-10 w-10 rounded-full border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1c1c1c] flex items-center justify-center text-neutral-600 dark:text-neutral-300">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
          </div>
          <div class="space-y-1">
            <p class="text-xs font-medium text-neutral-800 dark:text-neutral-100">
              {cameraState === 'initializing' ? 'connecting to camera…' : 'camera unavailable'}
            </p>
            <p class="text-[11px] text-neutral-500 dark:text-neutral-400">
              {#if cameraState === 'initializing'}
                Allow camera access to stream live ASCII video.
              {:else}
                {cameraError ?? 'No camera detected. Retry or drop an image file anywhere.'}
              {/if}
            </p>
          </div>
          <div class="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onclick={enableWebcam}
              class="rounded-md border border-neutral-800 dark:border-neutral-200 bg-neutral-900 dark:bg-neutral-100 px-3 py-1.5 text-[11px] font-medium text-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-neutral-200 transition-colors cursor-pointer"
            >
              retry cam
            </button>
            <button
              type="button"
              onclick={() => fileInput?.click()}
              class="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1c1c1c] px-3 py-1.5 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-500 dark:hover:border-neutral-500 transition-colors cursor-pointer"
            >
              upload image
            </button>
          </div>
        </div>
      {/if}

      {#if isDragging}
        <div
          class="absolute inset-4 rounded-lg border-2 border-dashed border-neutral-800 dark:border-neutral-300 bg-white/85 dark:bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-100"
        >
          Drop any image to render in unascii
        </div>
      {/if}
    </div>

    <!-- Bottom Status & Export Bar -->
    <footer class="px-3 md:px-5 py-2 md:py-3 border-t border-neutral-200/70 dark:border-neutral-800/80 flex flex-wrap items-center justify-between gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div class="flex flex-wrap items-center gap-1.5 md:gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
        <kbd class="hidden md:inline rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#161616] px-1.5 py-0.5 text-[10px] text-neutral-700 dark:text-neutral-300">
          space
        </kbd>
        <span class="hidden md:inline">{frozen ? 'resume' : 'freeze'}</span>

        <span class="hidden md:inline mx-1 text-neutral-300 dark:text-neutral-700">|</span>

        <button
          type="button"
          disabled={!hasActiveCanvas}
          onclick={copyAscii}
          class="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161616] px-2 py-1 md:py-0.5 text-[10px] text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          {copied ? 'copied!' : 'copy'}
        </button>
        <button
          type="button"
          disabled={!hasActiveCanvas}
          onclick={exportTxt}
          class="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161616] px-2 py-1 md:py-0.5 text-[10px] text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          .txt
        </button>
        <button
          type="button"
          disabled={!hasActiveCanvas}
          onclick={exportPng}
          class="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161616] px-2 py-1 md:py-0.5 text-[10px] text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          .png
        </button>
        <button
          type="button"
          disabled={!hasActiveCanvas}
          onclick={exportSvg}
          class="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#161616] px-2 py-1 md:py-0.5 text-[10px] text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          .svg
        </button>
      </div>

      <div class="flex items-center gap-1.5 ml-auto shrink-0">
        <a
          href="https://github.com/shba007/unascii"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Star on GitHub"
          class="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#161616] px-2.5 md:px-3 py-1 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-500 dark:hover:border-neutral-500 transition-colors cursor-pointer"
        >
          <span>⭐</span>
          <span class="hidden sm:inline">Star on GitHub</span>
        </a>
        <button
          type="button"
          onclick={() => (mobileControlsOpen = true)}
          aria-expanded={mobileControlsOpen}
          class="md:hidden inline-flex items-center gap-1.5 rounded-full border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#161616] px-3 py-1 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-500 dark:hover:border-neutral-500 transition-colors cursor-pointer"
        >
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="18" x2="20" y2="18" />
            <circle cx="9" cy="6" r="2" fill="currentColor" stroke="none" />
            <circle cx="15" cy="12" r="2" fill="currentColor" stroke="none" />
            <circle cx="11" cy="18" r="2" fill="currentColor" stroke="none" />
          </svg>
          controls
        </button>

        <button
          type="button"
          disabled={!hasActiveCanvas}
          onclick={toggleFreeze}
          class="rounded-full border border-neutral-800 dark:border-neutral-300 bg-white dark:bg-[#161616] px-3.5 md:px-4 py-1 text-[11px] font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-[#222222] transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          {frozen ? '▶ resume' : '■ freeze'}
        </button>
      </div>
    </footer>
  </section>
</main>
