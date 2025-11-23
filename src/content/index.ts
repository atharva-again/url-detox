import browser from 'webextension-polyfill';
import { cleanUrl } from '../utils/cleaner';

let hoverButton: HTMLElement | null = null;
let currentLink: HTMLAnchorElement | null = null;
let hideTimeout: any = null;
let showTimeout: any = null;

function createHoverButton() {
    if (hoverButton) return;

    hoverButton = document.createElement('div');
    hoverButton.id = 'url-detox-hover-btn';
    // Use an SVG icon (Copy + Sparkle hint)
    hoverButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
    
    // Detect theme
    const isDarkMode = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    // Styles - Glassy, adaptive for light/dark mode
    Object.assign(hoverButton.style, {
        position: 'absolute',
        zIndex: '2147483647', // Max z-index
        padding: '6px',
        backgroundColor: isDarkMode ? 'rgba(0, 0, 0, 0.6)' : 'rgba(255, 255, 255, 0.8)', // Dark for dark mode, light for light mode
        backdropFilter: 'blur(4px)', // Glassy effect
        color: isDarkMode ? 'white' : 'black', // Text color for SVG stroke
        borderRadius: '6px',
        cursor: 'pointer',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        pointerEvents: 'auto',
        transition: 'opacity 0.2s ease, transform 0.2s ease',
        display: 'none', // Default hidden
        alignItems: 'center',
        justifyContent: 'center'
    });

    hoverButton.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        if (currentLink) {
            const originalUrl = currentLink.href;
            // Visual feedback: Pulse or change icon
            hoverButton!.style.transform = 'scale(0.9)';
            
            try {
                const response = await browser.runtime.sendMessage({
                    type: 'unshorten',
                    url: originalUrl
                }) as any;

                let targetUrl = originalUrl;
                if (response && response.success && response.url) {
                    targetUrl = response.url;
                }

                // 2. Clean locally
                const cleanedUrl = cleanUrl(targetUrl);
                
                // 3. Copy
                await navigator.clipboard.writeText(cleanedUrl);
                
                // Feedback - Success Icon (Check)
                hoverButton!.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
                hoverButton!.style.transform = 'scale(1)';
                
                setTimeout(() => {
                    if (hoverButton) {
                        // Revert to Copy Icon
                        hoverButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
                        hoverButton.style.display = 'none';
                    }
                }, 1500);
            } catch (err) {
                console.error('Failed to copy:', err);
                // Error Icon (X)
                hoverButton!.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
                hoverButton!.style.transform = 'scale(1)';
            }
        }
    });

    // Keep button visible when hovering over it
    hoverButton.addEventListener('mouseenter', () => {
        if (hideTimeout) clearTimeout(hideTimeout);
    });

    hoverButton.addEventListener('mouseleave', () => {
        hideButton();
    });

    document.body.appendChild(hoverButton);
}

function showButton(link: HTMLAnchorElement, x: number, y: number) {
    if (!hoverButton) createHoverButton();
    if (hideTimeout) clearTimeout(hideTimeout);

    currentLink = link;
    
    // Position just above the cursor/link
    hoverButton!.style.left = `${x + 10}px`;
    hoverButton!.style.top = `${y + 10}px`;
    hoverButton!.style.display = 'flex'; // Flex for centering icon
}

function hideButton() {
    hideTimeout = setTimeout(() => {
        if (hoverButton) {
            hoverButton.style.display = 'none';
            currentLink = null;
        }
    }, 300);
}

// Event Delegation
document.addEventListener('mouseover', (e) => {
    const target = e.target as HTMLElement;
    const link = target.closest('a');

    if (link && link.href) {
        // Only show for http/https links
        if (link.href.startsWith('http')) {
            // Clear any pending show timer
            if (showTimeout) clearTimeout(showTimeout);
            
            // Set new timer for 1.5 seconds
            showTimeout = setTimeout(() => {
                showButton(link, e.pageX, e.pageY);
            }, 1500);
        }
    }
});

document.addEventListener('mouseout', (e) => {
    const target = e.target as HTMLElement;
    const link = target.closest('a');

    if (link) {
        // Cancel showing if user leaves before 2s
        if (showTimeout) clearTimeout(showTimeout);
        hideButton();
    }
});

// Listen for messages from background (Context Menu)
browser.runtime.onMessage.addListener(async (message: any) => {
    if (message.type === 'copyToClipboard' && message.text) {
        try {
            await navigator.clipboard.writeText(message.text);
            return { success: true };
        } catch (e) {
            console.error('Failed to copy from background request:', e);
            return { success: false, error: String(e) };
        }
    }
});

// Automatic Clipboard Cleaning
document.addEventListener('copy', (e) => {
    const selection = document.getSelection();
    if (!selection) return;
    
    const text = selection.toString().trim();
    if (text && (text.startsWith('http://') || text.startsWith('https://'))) {
        const cleaned = cleanUrl(text);
        if (cleaned !== text) {
            e.clipboardData?.setData('text/plain', cleaned);
            e.preventDefault();
            console.log('URL Detox: Cleaned copied URL');
        }
    }
});
