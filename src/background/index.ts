import browser from 'webextension-polyfill';
import { SHORTENER_DOMAINS_LIST } from '../utils/shorteners';
import { cleanUrl } from '../utils/cleaner';

const SHORTENER_DOMAINS = new Set(SHORTENER_DOMAINS_LIST);

// Track in-flight navigations to prevent double-trigger in Firefox
// Map: tabId -> canonical URL
const inFlightNavigations = new Map<number, string>();

// Cleanup alarm name
const CLEANUP_ALARM = 'cleanup-bypass';

// Context Menu ID
const CONTEXT_MENU_ID = 'clean-and-copy';

// Initialize alarms
browser.alarms.create(CLEANUP_ALARM, { periodInMinutes: 1 });

browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === CLEANUP_ALARM) {
        await cleanupBypass();
    }
});

// Initialize Context Menu
browser.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: 'Clean and Copy Link',
    contexts: ['link']
}, () => {
    if (browser.runtime.lastError) {
        // Ignore error if item already exists (reloads)
        // console.log('Context menu item creation warning:', browser.runtime.lastError.message);
    }
});

browser.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === CONTEXT_MENU_ID && info.linkUrl) {
        let targetUrl = info.linkUrl;
        console.log('[BACKGROUND] Context menu clicked for:', targetUrl);

        // 1. Unshorten if needed
        if (isShortener(targetUrl)) {
            console.log('[BACKGROUND] Shortener detected, unshortening first...');
            try {
                targetUrl = await unshortenUrl(targetUrl);
                console.log('[BACKGROUND] Unshortened to:', targetUrl);
            } catch (e) {
                console.error('[BACKGROUND] Unshortening failed, proceeding with original:', e);
            }
        }

        // 2. Clean
        const cleanedUrl = cleanUrl(targetUrl);
        console.log('[BACKGROUND] Final cleaned URL:', cleanedUrl);

        if (tab && tab.id) {
            // Send message to content script to copy to clipboard
            try {
                await browser.tabs.sendMessage(tab.id, {
                    type: 'copyToClipboard',
                    text: cleanedUrl
                });
                console.log('[BACKGROUND] Sent copy request to tab', tab.id);
            } catch (e) {
                console.error('[BACKGROUND] Failed to send copy message to tab:', e);
            }
        }
    }
});

async function cleanupBypass() {
    const now = Date.now();
    try {
        const data = await browser.storage.session.get(null);
        const keysToRemove: string[] = [];
        
        for (const [key, value] of Object.entries(data)) {
            if (key.startsWith('bypass_')) {
                const timestamp = value as number;
                if (now - timestamp > 5 * 60 * 1000) {
                    keysToRemove.push(key);
                }
            }
        }
        
        if (keysToRemove.length > 0) {
            await browser.storage.session.remove(keysToRemove);
            console.log('Cleaned up old bypass entries:', keysToRemove.length);
        }
    } catch (e) {
        console.error('Failed to cleanup bypass entries:', e);
    }
}

/**
 * Checks if a URL belongs to a known shortener.
 */
function isShortener(url: string): boolean {
    try {
        const urlObj = new URL(url);
        return SHORTENER_DOMAINS.has(urlObj.hostname) || SHORTENER_DOMAINS.has(urlObj.hostname.replace(/^www\./, ''));
    } catch (e) {
        return false;
    }
}

/**
 * Canonicalizes a URL for bypass comparison.
 */
function canonicalize(u: string): string {
    try {
        const obj = new URL(u);
        obj.hash = '';
        obj.hostname = obj.hostname.toLowerCase();
        return obj.toString();
    } catch (e) {
        return u;
    }
}

/**
 * Intercepts navigation to shorteners.
 */
function setupNavigationInterception() {
    browser.webNavigation.onBeforeNavigate.addListener(async (details) => {
        if (details.frameId !== 0) return; // Only handle main frame

        console.log('[BACKGROUND] onBeforeNavigate:', details.url);
        
        const canonicalUrl = canonicalize(details.url);
        console.log('[BACKGROUND] Canonical URL:', canonicalUrl);

        // Check if this navigation is already in-flight (Firefox double-trigger protection)
        const inFlight = inFlightNavigations.get(details.tabId);
        if (inFlight === canonicalUrl) {
            console.log('[BACKGROUND] ⏭ In-flight navigation, skipping duplicate event');
            return;
        }

        // Check for a one-time bypass in storage
        const bypassKey = `bypass_${canonicalUrl}`;
        try {
            const result = await browser.storage.session.get(bypassKey);
            if (result[bypassKey]) {
                // Found bypass entry
                console.log('[BACKGROUND] ✓ Bypass consumed for', details.url);
                console.log('[BACKGROUND] Skipping interception');
                
                // Remove it immediately (one-time use)
                await browser.storage.session.remove(bypassKey);

                // Mark as in-flight to prevent double-trigger
                inFlightNavigations.set(details.tabId, canonicalUrl);
                
                // Clear in-flight after navigation completes
                setTimeout(() => {
                    inFlightNavigations.delete(details.tabId);
                    console.log('[BACKGROUND] Cleared in-flight for tab', details.tabId);
                }, 1000);

                return; // Skip interception
            }
        } catch (e) {
            console.error('Failed to check bypass storage:', e);
        }

        if (isShortener(details.url)) {
            console.log('[BACKGROUND] ✗ Detected shortener:', details.url);
            console.log('[BACKGROUND] Redirecting to loader');

            const loaderUrl = browser.runtime.getURL('src/loader/index.html');
            const targetUrl = encodeURIComponent(details.url);

            // Redirect to loader
            await browser.tabs.update(details.tabId, {
                url: `${loaderUrl}?url=${targetUrl}`
            });
        }
    }, {
        url: [{ schemes: ['http', 'https'] }]
    });
}

/**
 * Unshorten a URL by making the request from the background script
 * This avoids CORS issues that occur when fetching from the popup/content script
 */
async function unshortenUrl(targetUrl: string): Promise<string> {
  console.log(`[BACKGROUND] Unshortening: ${targetUrl}`);

  try {
    // 1. Try HEAD first (fastest, handles standard HTTP redirects)
    try {
      const headResponse = await fetch(targetUrl, {
        method: 'HEAD',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });

      console.log(`[BACKGROUND] HEAD response status: ${headResponse.status}`);
      if (headResponse.status >= 300 && headResponse.status < 400) {
        const location = headResponse.headers.get('Location');
        if (location) {
          const finalUrl = new URL(location, targetUrl).href;
          console.log(`[BACKGROUND] HEAD redirect found: ${finalUrl}`);
          return finalUrl;
        }
      }
    } catch (e) {
      console.log('[BACKGROUND] HEAD request failed, falling back to GET', e);
    }

    // 2. Try GET with redirect follow
    console.log('[BACKGROUND] Trying GET with redirect follow...');
    const response = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5'
      }
    });

    console.log(`[BACKGROUND] GET response status: ${response.status}`);
    console.log(`[BACKGROUND] GET response URL: ${response.url}`);

    // If the browser followed redirects, response.url will be different
    if (response.url !== targetUrl) {
      return response.url;
    }

    // 3. If URL is same, check for client-side redirects (Meta Refresh / JS)
    console.log('[BACKGROUND] URL did not change, checking for client-side redirects...');
    const text = await response.text();
    
    // Check for <meta http-equiv="refresh" content="0;URL='...'">
    // Handles: <meta http-equiv="refresh" content="0;URL=http://example.com">
    const metaRefreshMatch = text.match(/<meta\s+http-equiv=["']?refresh["']?\s+content=["']?\d+;\s*url=["']?([^"']+)["']?/i);
    if (metaRefreshMatch && metaRefreshMatch[1]) {
      const finalUrl = new URL(metaRefreshMatch[1], targetUrl).href;
      console.log(`[BACKGROUND] Found Meta Refresh redirect: ${finalUrl}`);
      return finalUrl;
    }

    // Check for window.location = "..." or similar
    const jsRedirectMatch = text.match(/window\.location(?:\.replace)?\s*=\s*["']([^"']+)["']/i);
    if (jsRedirectMatch && jsRedirectMatch[1]) {
      const finalUrl = new URL(jsRedirectMatch[1], targetUrl).href;
      console.log(`[BACKGROUND] Found JS redirect: ${finalUrl}`);
      return finalUrl;
    }

    throw new Error('URL did not redirect and no client-side redirect found');

  } catch (error) {
    console.error('[BACKGROUND] Unshorten failed:', error);
    throw error;
  }
}

/**
 * Handle runtime messages for bypass registration and unshortening.
 */
// @ts-ignore
browser.runtime.onMessage.addListener((message: any, _sender, sendResponse) => {
    console.log('[BACKGROUND] Received message:', message);
    
    if (message.type === 'addBypass' && message.url) {
        const canonical = canonicalize(message.url);
        const key = `bypass_${canonical}`;
        
        // We MUST await the storage set to ensure it's written before we respond
        // This prevents the race condition where the loader redirects before the background sees the bypass
        browser.storage.session.set({ [key]: Date.now() })
            .then(() => {
                console.log('[BACKGROUND] Bypass added for', message.url);
                sendResponse({ success: true });
            })
            .catch(err => {
                console.error('[BACKGROUND] Failed to add bypass:', err);
                sendResponse({ success: false, error: err.message });
            });
            
        return true; // Async response
    }
    
    if (message.type === 'unshorten' && message.url) {
        // Check if it is a shortener first to avoid unnecessary requests
        if (isShortener(message.url)) {
             unshortenUrl(message.url)
                .then(unshortenedUrl => {
                    sendResponse({ success: true, url: unshortenedUrl });
                })
                .catch(error => {
                    sendResponse({ success: false, error: error.message });
                });
             return true;
        } else {
            // Not a shortener, just return original
            sendResponse({ success: true, url: message.url });
            return false;
        }
    }
    
    return undefined;
});

// Initialize
browser.runtime.onInstalled.addListener(async () => {
    console.log('URL Detox installed and initialized.');
});

// Also setup listeners immediately
setupNavigationInterception();
