import { defineConfig, mergeConfig } from 'vitest/config'
import vite from './vite.config.js'

export default mergeConfig(vite, defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
    restoreMocks: true,
    env: { VITE_APP_TIMEZONE: 'Asia/Kolkata' },
  },
}))
