import rulesData from './data.minify.json' with { type: 'json' };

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

const data = rulesData as RulesData;

const regexCache = new Map<string, RegExp>();

/**
 * Compiles a regex string into a RegExp object with caching.
 */
function compileRegex(pattern: string): RegExp {
    let regex = regexCache.get(pattern);
    if (!regex) {
        regex = new RegExp(pattern, 'i');
        regexCache.set(pattern, regex);
    }
    return regex;
}

/**
 * Cleans a URL using ClearURLs rules.
 * @param url The URL to clean.
 * @returns The cleaned URL.
 */
export function cleanUrl(url: string): string {
    try {
        let urlObj = new URL(url);
        let urlString = urlObj.toString();

        // 1. Global Rules
        // Apply global parameter removals first (efficient)
        if (data.providers.globalRules) {
            const processGlobalRules = (rules: string[]) => {
                rules.forEach(paramPattern => {
                    // Optimization: If pattern has no special chars, direct lookup.
                    const isSimple = /^[a-zA-Z0-9_]+$/.test(paramPattern);

                    if (isSimple) {
                        if (urlObj.searchParams.has(paramPattern)) {
                            urlObj.searchParams.delete(paramPattern);
                        }
                    } else {
                        // Regex match against keys
                        const regex = compileRegex('^' + paramPattern + '$');
                        const keys = Array.from(urlObj.searchParams.keys());
                        for (const key of keys) {
                            if (regex.test(key)) {
                                urlObj.searchParams.delete(key);
                            }
                        }
                    }
                });
            };

            if (data.providers.globalRules.rules) {
                processGlobalRules(data.providers.globalRules.rules);
            }
            if (data.providers.globalRules.referralMarketing) {
                processGlobalRules(data.providers.globalRules.referralMarketing);
            }
        }

        // 2. Provider Specific Rules
        for (const key in data.providers) {
            if (key === 'globalRules') continue;
            const provider = data.providers[key];

            const providerRegex = compileRegex(provider.urlPattern);

            if (providerRegex.test(urlString)) {
                // Check exceptions
                if (provider.exceptions) {
                    const isException = provider.exceptions.some(ex => compileRegex(ex).test(urlString));
                    if (isException) continue;
                }

                // Handle Redirections (skip tracking redirects)
                if (provider.redirections) {
                    for (const redirPattern of provider.redirections) {
                        const redirRegex = compileRegex(redirPattern);
                        const match = urlString.match(redirRegex);
                        if (match && match[1]) {
                            try {
                                const decoded = decodeURIComponent(match[1]);
                                // Recursively clean the target
                                return cleanUrl(decoded);
                            } catch (e) {
                                // Decoding failed, ignore
                            }
                        }
                    }
                }

                // Remove Parameters
                if (provider.rules) {
                    provider.rules.forEach(paramPattern => {
                        const regex = compileRegex('^' + paramPattern + '$');
                        const keys = Array.from(urlObj.searchParams.keys());
                        for (const key of keys) {
                            if (regex.test(key)) {
                                urlObj.searchParams.delete(key);
                            }
                        }
                    });
                }

                // Remove Referral Marketing Parameters
                if (provider.referralMarketing) {
                    provider.referralMarketing.forEach(paramPattern => {
                        const regex = compileRegex('^' + paramPattern + '$');
                        const keys = Array.from(urlObj.searchParams.keys());
                        for (const key of keys) {
                            if (regex.test(key)) {
                                urlObj.searchParams.delete(key);
                            }
                        }
                    });
                }

                // Apply Raw Rules (Regex replacements on full string)
                if (provider.rawRules) {
                    provider.rawRules.forEach(rawRule => {
                        const ruleRegex = compileRegex(rawRule);
                        urlString = urlString.replace(ruleRegex, '');
                    });
                    // Re-parse urlObj from modified string
                    try {
                        urlObj = new URL(urlString);
                    } catch (e) {
                        // If raw rule broke the URL, return original or current best
                        return urlString;
                    }
                }
            }
        }

        return urlObj.toString();
    } catch (e) {
        return url;
    }
}

/**
 * List of common tracking parameters to remove.
 * Restored for DNR efficiency as ClearURLs uses complex regexes.
 */
export const TRACKING_PARAMS = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'fbclid', 'gclid', 'gclsrc', 'dclid', 'msclkid', 'zanpid',
    '_ga', '_gl', 'mc_eid', 'yclid', '_hsenc', '_hsmi', 'hsCtaTracking',
    'vero_id', 'vero_conv', 'wickedid', 'wickedsource',
    'ad_id', 'campaign_id', 'adgroup_id', 'ad_name', 'campaign_name', 'adgroup_name',
    'ref', 'source', 'feature', 'share', 'igsh' // Common ones
];

/**
 * Helper to get all simple parameter rules for DNR.
 * Returns a list of objects { domains: string[], params: string[] }
 * This is a simplification for DNR which doesn't support full regex power easily.
 */
export function getDnrRules(): { domains?: string[], params: string[] }[] {
    const dnrRules: { domains?: string[], params: string[] }[] = [];

    // 1. Add manual TRACKING_PARAMS as a global rule
    dnrRules.push({ params: TRACKING_PARAMS });

    // 2. Extract simple params from ClearURLs Global Rules
    if (data.providers.globalRules && data.providers.globalRules.rules) {
        const simpleParams = data.providers.globalRules.rules
            .map(p => p.replace(/^(?:\(\?:%3F\)\?)?/, '')) // Remove optional leading (? :%3F)?
            .filter(p => /^[a-zA-Z0-9_]+$/.test(p))
            .filter(p => !TRACKING_PARAMS.includes(p)); // Avoid duplicates

        if (simpleParams.length > 0) {
            dnrRules.push({ params: simpleParams });
        }
    }

    // 3. Provider rules
    for (const key in data.providers) {
        if (key === 'globalRules') continue;
        const provider = data.providers[key];
        if (provider.rules) {
            const simpleParams = provider.rules
                .map(p => p.replace(/^(?:\(\?:%3F\)\?)?/, ''))
                .filter(p => /^[a-zA-Z0-9_]+$/.test(p));

            if (simpleParams.length > 0) {
                dnrRules.push({
                    domains: [provider.urlPattern],
                    params: simpleParams
                });
            }
        }
    }

    return dnrRules;
}
