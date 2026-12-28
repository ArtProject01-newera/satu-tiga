import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies only unbundled src/assets files into dist/ so we avoid duplicating
      // images already emitted with content hashes in dist/assets/.
      // Also strips unreferenced public/assets/aistudio/* screenshots from dist/
      // to keep the Android APK WebView assets lean.
      {
        name: 'optimize-dist-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname;
          const distDir = path.resolve(rootDir, 'dist');
          const distAssetsDir = path.resolve(distDir, 'assets');
          const bundledNames = new Set<string>();
          if (fs.existsSync(distAssetsDir)) {
            for (const fileName of fs.readdirSync(distAssetsDir)) {
              // Match "<stem>-<hash>.<ext>" emitted by Vite
              const match = /^(.+)-[A-Za-z0-9_-]{6,}(\.[^.]+)$/.exec(fileName);
              if (match) {
                bundledNames.add(`${match[1]}${match[2]}`);
              }
            }
          }

          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distSrcAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            const copyUnbundled = (fromDir: string, toDir: string) => {
              for (const entry of fs.readdirSync(fromDir, {withFileTypes: true})) {
                const srcPath = path.join(fromDir, entry.name);
                const dstPath = path.join(toDir, entry.name);
                if (entry.isDirectory()) {
                  copyUnbundled(srcPath, dstPath);
                } else if (!bundledNames.has(entry.name)) {
                  fs.mkdirSync(toDir, {recursive: true});
                  fs.copyFileSync(srcPath, dstPath);
                }
              }
            };
            copyUnbundled(srcAssets, distSrcAssets);
          }

          // Remove unreferenced reference-screenshot attachments from build output only
          // (never modifies source files in public/assets/aistudio/).
          const unusedAttachments = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(unusedAttachments)) {
            fs.rmSync(unusedAttachments, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      target: 'es2022',
      cssMinify: true,
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              },
              {
                name: 'lucide-icons',
                test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
              },
              {
                name: 'android-proj-core',
                test: /[\\/]src[\\/]data[\\/]androidProject[\\/](appAndUiFiles|buildAndCiFiles|dataAndSystemFiles|nativeAndRuntimeFiles)\.ts$/,
              },
              {
                name: 'android-proj-win-engine',
                test: /[\\/]src[\\/]data[\\/]androidProject[\\/]stage(1[1-4])(?![0-9])[^/]*\.ts$/,
              },
              {
                name: 'android-proj-stages-early',
                test: /[\\/]src[\\/]data[\\/]androidProject[\\/]stage([1-9]|10)(?![0-9])[^/]*\.ts$/,
              },
              {
                name: 'android-proj-stages-gaming',
                test: /[\\/]src[\\/]data[\\/]androidProject[\\/]stage(1[5-9]|2[0-4])(?![0-9])[^/]*\.ts$/,
              },
            ],
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
