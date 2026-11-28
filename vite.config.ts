import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type UserConfig} from 'vite';

export default defineConfig(async ({command}): Promise<UserConfig> => {
  const isBuild = command === 'build';
  const pwaPlugins = isBuild
    ? [
        (await import('vite-plugin-pwa')).VitePWA({
          selfDestroying: true,
          registerType: 'autoUpdate',
          includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
          manifest: {
            id: '/',
            name: 'Aura Chekku Oil Mill',
            short_name: 'Aura Chekku',
            description: 'Pure wooden cold-pressed oils milled fresh in Madurai.',
            theme_color: '#1F4D36',
                background_color: '#FFF6DE',
                display: 'standalone',
                start_url: '/',
                scope: '/',
                icons: [
                  {
                    src: '/pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                skipWaiting: true,
                clientsClaim: true,
                cleanupOutdatedCaches: true,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
                globIgnores: ['**/assets/aistudio/**'],
                navigateFallbackDenylist: [/^\/api\//, /^\/ws/],
              },
              devOptions: {
                enabled: false,
                type: 'module',
              },
            }),
          ]
        : [];

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...pwaPlugins,
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true,
      hmr: false,
      ws: false,
      watch: null,
    },
  };
});
