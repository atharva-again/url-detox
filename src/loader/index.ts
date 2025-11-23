import { cleanUrl } from '../utils/cleaner';
import browser from 'webextension-polyfill';

async function unshortenAndRedirect() {
    const params = new URLSearchParams(window.location.search);
    const targetUrl = params.get('url');
    const statusEl = document.getElementById('status');
    const spinnerEl = document.getElementById('spinner');
    const errorEl = document.getElementById('error-msg');
    const targetUrlEl = document.getElementById('target-url') as HTMLSpanElement | null;
    const buttonsEl = document.getElementById('buttons');
    const retryBtn = document.getElementById('retry-btn');
    const proceedBtn = document.getElementById('proceed-btn');

    if (!targetUrl) {
        if (statusEl) statusEl.textContent = 'No URL provided.';
        if (spinnerEl) spinnerEl.style.display = 'none';
        return;
    }

    // Decode the incoming url param once and show a user-friendly display
    const decodedTarget = decodeURIComponent(targetUrl);
    let copyFeedbackTimer: number | null = null;
    const displayUrl = decodedTarget.replace(/^https?:\/\//i, 'https://');
    if (targetUrlEl) {
        targetUrlEl.textContent = displayUrl;
    }

    const copyBtn = document.getElementById('copy-btn') as HTMLButtonElement | null;
    if (copyBtn) {
        copyBtn.onclick = async () => {
            try {
                await navigator.clipboard.writeText(decodedTarget);
                copyBtn.classList.add('success');
                if (copyFeedbackTimer) {
                    window.clearTimeout(copyFeedbackTimer);
                }
                copyFeedbackTimer = window.setTimeout(() => {
                    copyBtn.classList.remove('success');
                    copyFeedbackTimer = null;
                }, 1200);
            } catch (e) {
                console.error('[LOADER] copy failed', e);
            }
        };
    }

    let attempt = 0;

    const attemptUnshorten = async () => {
        attempt++;
        try {
            console.log('[LOADER] Starting unshorten attempt', attempt, 'for:', targetUrl);
            if (statusEl) statusEl.textContent = `Unshortening link...`;

            // Request unshortening from background script to avoid CORS issues
            console.log('[LOADER] Requesting unshorten from background script...');
            const response: any = await browser.runtime.sendMessage({
                type: 'unshorten',
                url: targetUrl
            });

            console.log('[LOADER] Background response:', response);

            if (!response.success) {
                throw new Error(response.error || 'Unshorten failed');
            }

            const finalUrl = response.url;
            console.log('[LOADER] ✓ Unshortened to:', finalUrl);

            // Check if we actually redirected
            const normalize = (u: string) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');

            console.log('[LOADER] Comparing normalized URLs:');
            console.log('[LOADER]   Original:', normalize(targetUrl));
            console.log('[LOADER]   Final:', normalize(finalUrl));

            if (normalize(finalUrl) === normalize(targetUrl)) {
                throw new Error('URL did not redirect (effectively same as target)');
            }

            const cleanedUrl = cleanUrl(finalUrl);

            if (statusEl) statusEl.textContent = 'Redirecting to clean URL...';
            window.location.replace(cleanedUrl);

        } catch (error) {
            console.error(`Attempt ${attempt} failed:`, error);
            // Show options
            if (statusEl) statusEl.textContent = `Failed to resolve URL.`;
            if (spinnerEl) spinnerEl.style.display = 'none';
            if (errorEl) {
                errorEl.style.display = 'block';
                // User-friendly error message
                errorEl.textContent = "We couldn't unshorten this link. It might be broken or already expanded.";
                // Log the technical error for debugging
                console.debug(`Technical error: ${error instanceof Error ? error.message : String(error)}`);
            }
            if (buttonsEl) buttonsEl.style.display = 'flex';

            // Set onclick for proceed button
            if (proceedBtn) {
                proceedBtn.onclick = async () => {
                    console.log('[LOADER] Proceed button clicked');
                    // The loader was given an encoded target URL in the `url` query param.
                    const decoded = decodeURIComponent(targetUrl);
                    console.log('[LOADER] Decoded URL:', decoded);

                    try {
                        // Send message to background to add bypass entry
                        console.log('[LOADER] Sending bypass message...');
                        const response: any = await browser.runtime.sendMessage({
                            type: 'addBypass',
                            url: decoded
                        });
                        
                        console.log('[LOADER] Received response:', response);
                        if (response && response.success) {
                            console.log('[LOADER] Bypass registered successfully');
                        } else {
                            console.error('[LOADER] Bypass registration failed or no success response');
                        }
                    } catch (e) {
                        console.error('[LOADER] Failed to register bypass:', e);
                    }

                    // Navigate to the original URL without adding any visible flag for the user.
                    console.log('[LOADER] Navigating to:', decoded);
                    window.location.replace(decoded);
                };
            }
        }
    };

    // Start first attempt
    await attemptUnshorten();

    // Setup retry button
    if (retryBtn) {
        retryBtn.onclick = async () => {
            // Hide buttons and error, show spinner
            if (buttonsEl) buttonsEl.style.display = 'none';
            if (errorEl) errorEl.style.display = 'none';
            if (spinnerEl) spinnerEl.style.display = 'block';
            await attemptUnshorten();
        };
    }
}

document.addEventListener('DOMContentLoaded', unshortenAndRedirect);
