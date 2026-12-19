import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createLocalApi } from '@wintershield/api/local'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    css: {
      transformer: 'lightningcss',
      lightningcss: {
        drafts: { customMedia: true },
        targets: { chrome: 111 << 16, firefox: 113 << 16, safari: (16 << 16) + (4 << 8) },
      },
    },
    plugins: [
      react(),
      {
        name: 'wintershield-local-api',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use(
            createLocalApi({ scenarioMode: env.VITE_SCENARIO_MODE === 'true' }),
          )
        },
        configurePreviewServer(server) {
          server.middlewares.use(createLocalApi({ scenarioMode: false }))
        },
      },
    ],
  }
})
