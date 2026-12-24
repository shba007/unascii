import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, lazyPlugins } from 'vite-plus'

const rawBase = process.env.BASE_PATH ?? ''
const base: '' | `/${string}` = rawBase.startsWith('/') ? `/${rawBase.slice(1)}` : ''

export default defineConfig({
  plugins: lazyPlugins(() => [
    tailwindcss(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({
        fallback: 'index.html',
      }),
      paths: {
        base,
      },
    }),
  ]),
})