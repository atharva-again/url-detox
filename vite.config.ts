import { defineConfig } from 'vite';
import { resolve } from 'path';
// Actually, for a simple setup without a plugin, we can use rollupOptions input.
// But generating manifest.json is easier with a script or a plugin.
// Let's use a simple custom plugin approach or just a script to generate manifest.
// The user asked to "Use the build tool to automatically generate valid manifest.json".

// Let's define a simple function to generate manifest based on browser
import fs from 'fs';

const browser = process.env.BROWSER || 'chrome';

export default defineConfig({
    build: {
        rollupOptions: {
            input: {
                background: resolve(__dirname, 'src/background/index.ts'),
                loader: resolve(__dirname, 'src/loader/index.html'),
            },
            output: {
                entryFileNames: '[name].js',
                chunkFileNames: '[name].js',
                assetFileNames: '[name].[ext]',
            },
        },
        outDir: `dist/${browser}`,
        emptyOutDir: true,
    },
    plugins: [
        // Manifest generation moved to scripts/generate-manifest.ts
    ]
});
