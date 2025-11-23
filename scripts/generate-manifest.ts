import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const browser = process.env.BROWSER || 'chrome';
const outDir = path.resolve(__dirname, `../dist/${browser}`);

if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
}

function generateManifest() {
    const manifest: any = {
        manifest_version: 3,
        name: 'URL Detox',
        version: '1.0.0',
        description: 'Seamlessly clean URLs and unshorten links.',
        permissions: [
            'declarativeNetRequest',
            'webNavigation',
            'storage',
            'alarms',
            'contextMenus',
            'clipboardWrite'
        ],
        host_permissions: [
            '<all_urls>'
        ],
        content_scripts: [
            {
                matches: ['<all_urls>'],
                js: ['content.js'],
                run_at: 'document_end'
            }
        ],
        action: {
            // No default popup, we want it to be just an icon or maybe a settings page later
        },
        icons: {
            '16': 'url-detox-16.png',
            '48': 'url-detox-48.png',
            '128': 'url-detox-128.png'
        },
        background: browser === 'firefox'
            ? { scripts: ['background.js'], type: 'module' }
            : { service_worker: 'background.js', type: 'module' },
        declarative_net_request: {
            rule_resources: [{
                id: 'ruleset_1',
                enabled: true,
                path: 'rules.json'
            }]
        },
        web_accessible_resources: [
            {
                resources: ['src/loader/index.html', 'assets/*'], // Vite might put assets in assets/
                matches: ['<all_urls>']
            }
        ]
    };

    return manifest;
}

const manifest = generateManifest();
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Generated manifest.json in ${outDir}`);
