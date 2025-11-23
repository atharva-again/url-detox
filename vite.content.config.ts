import { defineConfig } from 'vite';
import { resolve } from 'path';

const browser = process.env.BROWSER || 'chrome';

export default defineConfig({
    build: {
        emptyOutDir: false,
        outDir: `dist/${browser}`,
        lib: {
            entry: resolve(__dirname, 'src/content/index.ts'),
            name: 'content',
            fileName: () => 'content.js',
            formats: ['iife']
        },
        rollupOptions: {
            output: {
                extend: true,
            }
        }
    },
    define: {
        'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV),
    }
});
