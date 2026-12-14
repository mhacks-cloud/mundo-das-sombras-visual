import { defineConfig, type Plugin } from 'vite'
import { join } from 'node:path'

// modos de build:
//  - (padrão)  jogo completo servido por server/index.ts (co-op via WebSocket)
//  - offline   prévia estática com caminhos relativos (sem servidor; só solo + patrulha, save no navegador)
//  - artifact  igual à offline, mas o PixiJS vem do jsDelivr por import map (para publicar só o código do jogo)
const PIXI_CDN = 'https://cdn.jsdelivr.net/npm/pixi.js@8.23.0/dist/pixi.min.mjs'

function pixiFromCdn(): Plugin {
  return {
    name: 'pixi-from-cdn',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace('</title>', `</title>\n    <script type="importmap">{"imports":{"pixi.js":"${PIXI_CDN}"}}</script>`),
    },
  }
}

export default defineConfig(({ mode }) => {
  const staticBuild = mode === 'offline' || mode === 'artifact'
  return {
    root: join(import.meta.dirname, 'client'),
    base: staticBuild ? './' : '/',
    define: { __OFFLINE__: JSON.stringify(staticBuild) },
    plugins: mode === 'artifact' ? [pixiFromCdn()] : [],
    build: {
      outDir: join(import.meta.dirname, mode === 'offline' ? 'dist-offline' : mode === 'artifact' ? 'dist-artifact' : 'dist'),
      emptyOutDir: true,
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 1500,
      rollupOptions: mode === 'artifact' ? { external: ['pixi.js'] } : {},
    },
    server: { fs: { allow: [import.meta.dirname] } },
  }
})
