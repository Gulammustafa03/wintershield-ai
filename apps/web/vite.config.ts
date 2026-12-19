import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createLocalApi } from '@wintershield/api/local'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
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
      },
    ],
  }
})
