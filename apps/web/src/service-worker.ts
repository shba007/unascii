/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { version } from '$app/env'
import { assets, immutable, prerendered } from '$app/manifest'
import { resolve } from '$app/paths'

const sw = globalThis as unknown as ServiceWorkerGlobalScope
const CACHE = `unascii-cache-${version}`
const ASSETS: string[] = [...immutable, ...assets, ...prerendered].map((item) => resolve(item.path as '/'))

sw.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => sw.skipWaiting())
  )
})

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then(async (keys) => {
        for (const key of keys) {
          if (key !== CACHE) await caches.delete(key)
        }
      })
      .then(() => sw.clients.claim())
  )
})

sw.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  const url = new URL(event.request.url)
  if (url.origin !== sw.location.origin) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)

      if (ASSETS.includes(url.pathname)) {
        const cached = await cache.match(url.pathname)
        if (cached) return cached
      }

      try {
        const response = await fetch(event.request)
        if (response.status === 200) {
          void cache.put(event.request, response.clone())
        }
        return response
      } catch {
        const cached = await cache.match(event.request)
        if (cached) return cached
        return Response.error()
      }
    })()
  )
})