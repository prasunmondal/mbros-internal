// Shared helpers for the internal app: header/navigation and formatting.
// Everything lives under one global, `Mb`, so it never clashes with a page's own function names.
(function () {
    // Site root, worked out from this script's own URL (assets/js/common.js), so links work
    // under any base path (custom domain or a GitHub Pages project path).
    const ROOT = new URL('../../', document.currentScript.src);
    // <script ... data-public> on a public page (share/): helpers only, no password gate, app header or service worker.
    const PUBLIC = document.currentScript.hasAttribute('data-public');

    // Single source for the app navigation and the overview page's tool cards.
    const TOOLS = [
        { id: 'profits', path: 'app/profits/', title: 'Dashboards', group: 'Analytics',
          description: 'Profit, expenses, due balance and year-over-year trends.' },
        { id: 'statements', path: 'app/statements/', title: 'Statements', group: 'Reports',
          description: 'MBros statement with each supplier or party, dues per party, and customer statements, each with a running balance.' },
        { id: 'deliveries', path: 'app/deliveries/', title: 'Past Deliveries', group: 'Reports',
          description: 'Delivered KG per customer across date groups and years.' },
        { id: 'customer-performance', path: 'app/customer-performance/', title: 'Customer Performance', group: 'Reports',
          description: 'Order frequency, average order size and KG trends per customer.' },
        { id: 'daily', path: 'app/daily/', title: 'Day Summary', group: 'Reports',
          description: 'One day: loading, sales, dues, expenses, profit, staff and customer deliveries.' },
        { id: 'customer-profit', path: 'app/customer-profit/', title: 'Customer Profile', group: 'Reports',
          description: 'Profit, debt movement and balance history for a customer over a date range.' },
        { id: 'ideas', path: 'app/ideas/', title: 'Ideas & Bugs', group: 'Admin',
          description: 'Log and update ideas, bugs, tasks and improvements, and answer the AI triage questions.' },
        { id: 'checks', path: 'app/checks/', title: 'Data Checks', group: 'Admin',
          description: 'Runs sanity checks on every worksheet the site reads and shows what passes or fails.' }
    ];

    // Password gate for every app page. A deterrent only: this is a static site, so the hash is
    // public and the engine URL still answers without it (see context/known-issues.md).
    // ACCESS_HASH is the SHA-256 hex of the password; changing it signs every device out.
    const ACCESS_HASH = '58cc26784282971f2b6966b587a3ece669163e5f7e90e7c3bbfe7ce7f5666ced';
    const ACCESS_KEY = 'mb-access';
    const SESSION_MS = 0.5 * 60 * 60 * 1000; // an unlock lasts 0.5 hours, then the password is asked again

    // Unlock time (ms) if this browser holds a current, unexpired unlock; otherwise null.
    function storedUnlockTime() {
        try {
            const { hash, at } = JSON.parse(localStorage.getItem(ACCESS_KEY));
            return hash === ACCESS_HASH && Date.now() - at < SESSION_MS ? at : null;
        } catch {
            return null;
        }
    }

    // Lock an open page when its session runs out.
    function scheduleExpiry(at) {
        setTimeout(lock, Math.max(0, at + SESSION_MS - Date.now()));
    }

    // Theme: light or black, remembered per browser. Set here in <head> so the page never flashes light.
    const THEME_KEY = 'mb-theme';

    function storedTheme() {
        try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
    }

    function applyTheme(theme) {
        document.documentElement.dataset.theme = theme;
        const button = document.querySelector('[data-theme-toggle]');
        if (button) button.textContent = theme === 'dark' ? 'Light theme' : 'Black theme';
    }

    applyTheme(storedTheme());

    let unlock;
    // Resolves once the password is accepted; callSheetsApi waits on it, so nothing loads while locked.
    const ready = new Promise(resolve => { unlock = resolve; });
    const unlockedAt = storedUnlockTime();
    if (PUBLIC) {
        unlock();
    } else if (unlockedAt !== null) {
        unlock();
        scheduleExpiry(unlockedAt);
    } else {
        document.documentElement.classList.add('mb-locked');
    }

    async function sha256(text) {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
    }

    function renderLock() {
        if (!document.documentElement.classList.contains('mb-locked')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div class="lock-screen">
                <form class="card lock-card">
                    <span class="brand-mark">MB</span>
                    <h1>Mondal Brothers Internal</h1>
                    <div class="field">
                        <label for="mbPassword">Password</label>
                        <input class="input" id="mbPassword" type="password" inputmode="numeric" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="current-password" required autofocus>
                    </div>
                    <div class="status status-error" hidden></div>
                    <button class="btn btn-primary btn-block" type="submit">Unlock</button>
                </form>
            </div>`);

        const screen = document.body.lastElementChild;
        const input = screen.querySelector('input');
        const status = screen.querySelector('.status');
        screen.querySelector('form').addEventListener('submit', async event => {
            event.preventDefault();
            let hash;
            try {
                hash = await sha256(input.value);
            } catch {
                setStatus(status, 'error', 'This browser cannot check the password here. Open the site over https.');
                return;
            }
            if (hash !== ACCESS_HASH) {
                setStatus(status, 'error', 'Wrong password.');
                input.select();
                return;
            }
            const at = Date.now();
            try { localStorage.setItem(ACCESS_KEY, JSON.stringify({ hash, at })); } catch { /* unlocked for this page view only */ }
            screen.remove();
            document.documentElement.classList.remove('mb-locked');
            unlock();
            scheduleExpiry(at);
        });
    }

    function lock() {
        try { localStorage.removeItem(ACCESS_KEY); } catch { /* nothing stored */ }
        location.reload();
    }

    function url(path) {
        return new URL(path, ROOT).href;
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
        ));
    }

    // Shift a UTC timestamp to IST (UTC+5:30) and return it as YYYY-MM-DD.
    function toISTDate(timestamp) {
        const date = new Date(timestamp);
        return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
    }

    function todayIST() {
        return toISTDate(Date.now());
    }

    // Sitewide: money and counts show no decimals, KG shows 3, rates show paise only when they have any.
    function formatNumber(value, decimals = 0) {
        const number = Number(value) || 0;
        return number.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }

    // A rate per KG: 112 stays "112", 112.5 shows "112.50".
    function formatRate(value) {
        const number = Number(value) || 0;
        return formatNumber(number, Number.isInteger(Math.round(number * 100) / 100) ? 0 : 2);
    }

    // The sign comes from the rounded amount, so a running total left at −0.0000001 shows ₹0, not −₹0.
    function formatINR(value, decimals = 0) {
        const number = Number(value) || 0;
        return (Number(number.toFixed(decimals)) < 0 ? '−₹' : '₹') + formatNumber(Math.abs(number), decimals);
    }

    // Show a loading / error / empty message in a `.status` element; type null hides it.
    function setStatus(element, type, message) {
        if (!type) {
            element.hidden = true;
            return;
        }
        element.hidden = false;
        element.className = `status status-${type}`;
        element.innerHTML = (type === 'info' ? '<span class="spinner" aria-hidden="true"></span>' : '')
            + `<span>${escapeHtml(message)}</span>`;
    }

    // A dismissible page-wide message above the page content (type: error | info | success), shown once per
    // `key` per page view. Used by the column check in assets/js/config.js.
    const shownNotices = new Set();
    function notice(type, message, key = message) {
        if (shownNotices.has(key)) return;
        shownNotices.add(key);
        const show = () => {
            let area = document.getElementById('mbNotices');
            if (!area) {
                area = document.createElement('div');
                area.id = 'mbNotices';
                area.className = 'mb-notices no-print';
                (document.querySelector('main .container') || document.querySelector('main') || document.body).prepend(area);
            }
            const element = document.createElement('div');
            element.setAttribute('role', type === 'error' ? 'alert' : 'status');
            setStatus(element, type, message);
            element.querySelector('.spinner')?.remove();
            const close = Object.assign(document.createElement('button'), { type: 'button', className: 'mb-notice-close', textContent: '×', title: 'Dismiss' });
            close.setAttribute('aria-label', 'Dismiss');
            close.addEventListener('click', () => element.remove());
            element.append(close);
            area.append(element);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
        else show();
    }

    // Insert the app header (brand + nav) and footer. The current page is <body data-page="...">.
    function renderShell() {
        const current = document.body.dataset.page;
        const links = [{ id: 'overview', path: 'app/', title: 'Overview' }, ...TOOLS]
            .map(t => `<a href="${url(t.path)}"${t.id === current ? ' aria-current="page"' : ''}>${escapeHtml(t.title)}</a>`)
            .join('');

        document.body.insertAdjacentHTML('afterbegin', `
            <header class="app-header">
                <div class="app-header-inner">
                    <a class="brand" href="${url('app/')}">
                        <span class="brand-mark">MB</span>
                        <span>Mondal Brothers <span class="brand-sub">Internal</span></span>
                    </a>
                    <nav class="app-nav" aria-label="Tools">${links}</nav>
                    <button class="btn btn-primary app-install" type="button" data-install hidden title="Install as an app on this device" aria-label="Install app">
                        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>
                        <span>Install app</span>
                    </button>
                </div>
            </header>`);

        document.querySelector('[data-install]').addEventListener('click', promptInstall);
        updateInstallButton();

        document.body.insertAdjacentHTML('beforeend', `
            <footer class="app-footer">
                <div class="container">
                    <span>Mondal Brothers internal tools · <a href="${url('')}">Public site</a> · <a href="${url('pay/')}">Payment page</a> · <a href="#" data-lock>Lock</a></span>
                    <button class="theme-toggle" type="button" data-theme-toggle></button>
                </div>
            </footer>`);

        document.querySelector('[data-lock]').addEventListener('click', event => {
            event.preventDefault();
            lock();
        });
        applyTheme(storedTheme());
        document.querySelector('[data-theme-toggle]').addEventListener('click', () => {
            const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            try { localStorage.setItem(THEME_KEY, theme); } catch { /* this page view only */ }
            applyTheme(theme);
            // Pages with charts listen for this to redraw in the new colours.
            document.dispatchEvent(new CustomEvent('mb:themechange', { detail: { theme } }));
        });
        document.querySelector('.app-nav [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }

    // Put each page's description behind a small "i" button next to its title, to save space.
    // A <p> with an id is live page content (e.g. the day title on Day Summary), so it stays visible.
    function compactPageHeader() {
        document.querySelectorAll('.page-header').forEach(header => {
            const h1 = header.querySelector('h1');
            const desc = h1 && [...h1.parentElement.children].find(el => el.tagName === 'P' && !el.id);
            if (!desc) return;
            const row = document.createElement('div');
            row.className = 'page-title';
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'page-info no-print';
            button.textContent = 'i';
            button.title = 'About this page';
            button.setAttribute('aria-label', 'About this page');
            button.setAttribute('aria-expanded', 'false');
            button.addEventListener('click', () => {
                const open = header.classList.toggle('show-desc');
                button.setAttribute('aria-expanded', String(open));
            });
            h1.replaceWith(row);
            row.append(h1, button);
            desc.classList.add('page-desc');
        });
    }

    function start() {
        compactPageHeader();
        if (PUBLIC) return;
        renderShell();
        renderLock();
    }

    // "Install app" button in the header. Chrome/Edge fire `beforeinstallprompt` only while the app
    // is installable and not yet installed; we keep the event and show the button instead of
    // Chrome's own mini-infobar. Other browsers (Safari, Firefox) never fire it, so no button there.
    let installPrompt = null;

    function updateInstallButton() {
        const button = document.querySelector('[data-install]');
        if (button) button.hidden = !installPrompt;
    }

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        installPrompt = event;
        updateInstallButton();
    });

    window.addEventListener('appinstalled', () => {
        installPrompt = null;
        updateInstallButton();
    });

    async function promptInstall() {
        if (!installPrompt) return;
        const prompt = installPrompt;
        installPrompt = null; // an event can be prompted only once
        updateInstallButton();
        await prompt.prompt();
        // If dismissed, Chrome fires beforeinstallprompt again later and the button comes back.
    }

    // Installable app (PWA): the service worker at the site root caches pages so the app opens
    // offline; sheet data still needs the network. Needs https (or localhost).
    if (!PUBLIC && 'serviceWorker' in navigator && window.isSecureContext) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register(url('sw.js')).catch(error => console.warn('Service worker not registered', error));
        });
    }

    window.Mb = { TOOLS, ready, url, escapeHtml, toISTDate, todayIST, formatNumber, formatRate, formatINR, setStatus, notice };

    // Loaded in <head>, so `Mb` exists before page scripts run; the shell goes in once the body is parsed.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
