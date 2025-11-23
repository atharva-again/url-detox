import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import rulesData from '../src/utils/data.minify.json';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RuleProvider {
    urlPattern: string;
    completeProvider?: boolean;
    rules?: string[];
    rawRules?: string[];
    referralMarketing?: string[];
    exceptions?: string[];
    redirections?: string[];
    forceRedirection?: boolean;
}

interface RulesData {
    providers: { [key: string]: RuleProvider };
}

const data = rulesData as unknown as RulesData;

function generateRules() {
    const rules: any[] = [];
    let idCounter = 1;

    // 1. Global Rules
    if (data.providers.globalRules && data.providers.globalRules.rules) {
        const params = data.providers.globalRules.rules;
        // Split into chunks if necessary, but for now let's try one rule
        // DNR limit for removeParams is 1000 usually.
        
        // Filter out regex-like params for removeParams (must be exact match or use regexFilter)
        // removeParams only supports exact keys.
        const simpleParams = params.filter(p => /^[a-zA-Z0-9_.-]+$/.test(p));
        
        if (simpleParams.length > 0) {
            rules.push({
                id: idCounter++,
                priority: 1,
                action: {
                    type: 'redirect',
                    redirect: {
                        transform: {
                            queryTransform: {
                                removeParams: simpleParams
                            }
                        }
                    }
                },
                condition: {
                    resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest', 'image', 'stylesheet', 'script', 'media', 'font', 'object', 'websocket', 'other'],
                    // Apply to all URLs
                    urlFilter: "*" 
                }
            });
        }
    }

    // 2. Provider Specific Rules
    for (const key in data.providers) {
        if (key === 'globalRules') continue;
        const provider = data.providers[key];
        
        // We need to convert the provider's urlPattern to a format DNR accepts.
        // DNR uses regexFilter.
        // We must ensure the regex is RE2 compatible.
        // Most ClearURLs patterns are simple enough.
        
        if (provider.rules && provider.rules.length > 0) {
             const simpleParams = provider.rules.filter(p => /^[a-zA-Z0-9_.-]+$/.test(p));
             
             if (simpleParams.length > 0) {
                 rules.push({
                    id: idCounter++,
                    priority: 1,
                    action: {
                        type: 'redirect',
                        redirect: {
                            transform: {
                                queryTransform: {
                                    removeParams: simpleParams
                                }
                            }
                        }
                    },
                    condition: {
                        regexFilter: provider.urlPattern,
                        resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest', 'image', 'stylesheet', 'script', 'media', 'font', 'object', 'websocket', 'other']
                    }
                 });
             }
        }
    }

    return rules;
}

const browser = process.env.BROWSER || 'chrome';
const outDir = path.resolve(__dirname, `../dist/${browser}`);

if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
}

const rules = generateRules();
fs.writeFileSync(path.join(outDir, 'rules.json'), JSON.stringify(rules, null, 2));
console.log(`Generated ${rules.length} DNR rules in ${outDir}/rules.json`);
