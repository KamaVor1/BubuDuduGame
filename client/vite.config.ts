import { defineConfig } from 'vite'
import { loadGiftKit } from './scripts/gift-kit.mjs'

const proxy = { '/api/journeys': process.env.JOURNEY_API_TARGET || 'http://127.0.0.1:8080' }
const server = { host: '0.0.0.0', port: 5173, strictPort: true, proxy }
export function giftBuildConfig(edition?: string) {
  const { publicKit: kit, houseMedia } = loadGiftKit(edition)
  const media = [...new Set([...Object.values(kit.keepsakes), kit.photo.image, kit.bonusPhoto.image, kit.clue.recording,
    ...houseMedia])]
  const moduleId = 'virtual:gift-kit-assets'
  return defineConfig({
    define: { __GIFT_KIT__: JSON.stringify(kit) },
    plugins: [{
      name: 'gift-kit-assets',
      resolveId(id) { if (id === moduleId) return '\0' + id },
      load(id) {
        if (id !== '\0' + moduleId) return
        const imports = media.map((name, index) => `import url${index} from ${JSON.stringify('/src/assets/' + name + '?url')}`)
        const entries = media.map((name, index) => `${JSON.stringify(name)}: url${index}`)
        return [...imports, `const urls = {${entries.join(',')}}`, 'export const asset = name => urls[name]'].join('\n')
      },
    }],
    server,
    preview: server
  })
}

export default giftBuildConfig()
