import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// config.json과 version.json은 배포 환경이 제공한다. 로컬 public/에 있어도 빌드 결과에서 뺀다.
const excludeDeploymentFiles = (): Plugin => {
  let outDir = ''
  return {
    name: 'exclude-deployment-files',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      for (const file of ['config.json', 'version.json']) {
        rmSync(resolve(outDir, file), { force: true })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    excludeDeploymentFiles(),
  ],
})
