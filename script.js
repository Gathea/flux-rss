// --- Enregistrement du Service Worker (OBLIGATOIRE POUR PWA) ---
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => console.log('Service Worker enregistré', reg))
            .catch(err => console.log('Erreur Service Worker', err));
    });
}

// --- Gestion de l'installation PWA ---
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (typeof app !== 'undefined' && app.updateInstallBannerVisibility) {
        app.updateInstallBannerVisibility();
    }
});

window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    try { localStorage.setItem('rss_pwa_installed', '1'); } catch (e) {}
    if (typeof app !== 'undefined' && app.updateInstallBannerVisibility) {
        app.updateInstallBannerVisibility();
        app.showToast('Application installée avec succès !');
    }
});

/**
 * Logique de l'application
 */
const app = {
    STORAGE_KEY: 'rss_feeds_v2', 
    STORAGE_KEY_READ: 'rss_read_v1',
    STORAGE_KEY_FAVS: 'rss_favs_v1',
    STORAGE_KEY_CACHE: 'rss_articles_cache_v1',
    STORAGE_KEY_INSTALLED: 'rss_pwa_installed',
    PROXY_BASE: './proxy.php?url=',
    
    state: {
        feeds: [],
        articles: [],
        readArticles: new Set(),
        favorites: [],
        loading: false,
        filter: 'all',
        storageAvailable: true,
        feedToDeleteIndex: null,
        feedToRenameIndex: null,
        categoryToRename: null,
        foundFeed: null,
        scannedFeed: null
    },

    init() {
        try {
            localStorage.setItem('test', 'test');
            localStorage.removeItem('test');
            this.state.storageAvailable = true;
            document.getElementById('storageStatus').innerText = "Sauvegarde locale activée";
        } catch (e) {
            this.state.storageAvailable = false;
            document.getElementById('storageStatus').innerHTML = "<span class='text-orange-500'>⚠ Mode Session (Non sauvegardé)</span>";
            this.showToast('Attention : Sauvegarde impossible sur fichier local', 'error');
        }

        let saved = null;
        if(this.state.storageAvailable) saved = localStorage.getItem(this.STORAGE_KEY);

        if (saved) {
            this.state.feeds = JSON.parse(saved).map(f => ({ ...f, category: f.category || 'Général' }));
        } else {
            this.state.feeds = [
                { url: 'https://www.lemonde.fr/rss/une.xml', title: 'Le Monde', category: 'Actualités' },
                { url: 'https://korben.info/feed', title: 'Korben', category: 'Tech' },
                { url: 'https://www.science-et-vie.com/feed', title: 'Science & Vie', category: 'Sciences' }
            ];
            this.saveFeeds();
        }

        if(this.state.storageAvailable) {
            const savedRead = localStorage.getItem(this.STORAGE_KEY_READ);
            if (savedRead) this.state.readArticles = new Set(JSON.parse(savedRead));
            
            const savedFavs = localStorage.getItem(this.STORAGE_KEY_FAVS);
            if (savedFavs) this.state.favorites = JSON.parse(savedFavs);

            const cachedArticles = localStorage.getItem(this.STORAGE_KEY_CACHE);
            if(cachedArticles) {
                this.state.articles = JSON.parse(cachedArticles);
                this.renderArticles();
                document.getElementById('pwaStatus').classList.remove('hidden');
                document.getElementById('lastUpdate').innerText = "Chargé depuis le cache";
            }
        }

        this.updateCategoriesUI();
        this.renderFeedList();
        
        if(navigator.onLine) {
            this.fetchAllFeeds();
        }
        
        lucide.createIcons();
        this.setupEventListeners();
        this.updateInstallBannerVisibility();

        window.addEventListener('online', () => this.showToast("Connexion rétablie"));
        window.addEventListener('offline', () => this.showToast("Mode hors-ligne activé", "error"));
    },

    setupEventListeners() {
        // Fallback Safari pour <dialog closedby="any">
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const outside = (e, dialog) => {
                const r = dialog.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
                let pressedOutside = false;
                dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
                dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
            }
        }

        // Nettoyage automatique d'état à la fermeture (Échap, clic extérieur ou bouton)
        document.getElementById('addModal').addEventListener('close', () => {
            this.resetCategorySelection();
        });
        document.getElementById('finderModal').addEventListener('close', () => {
            document.getElementById('finderResults').classList.add('hidden');
            document.getElementById('finderInput').value = '';
            this.state.foundFeed = null;
        });
        document.getElementById('scannerModal').addEventListener('close', () => {
            document.getElementById('scannerResults').classList.add('hidden');
            document.getElementById('scannerInput').value = '';
            this.state.scannedFeed = null;
            this.resetScannerCategory();
        });
        document.getElementById('deleteModal').addEventListener('close', () => {
            this.state.feedToDeleteIndex = null;
        });
        document.getElementById('renameModal').addEventListener('close', () => {
            this.state.categoryToRename = null;
        });
        document.getElementById('renameFeedModal').addEventListener('close', () => {
            this.state.feedToRenameIndex = null;
        });
    },

    saveFeeds() {
        this.updateCategoriesUI();
        if(!this.state.storageAvailable) return;
        try { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.state.feeds)); } catch (e) { console.warn(e); }
    },

    saveReadArticles() {
        if(!this.state.storageAvailable) return;
        try { localStorage.setItem(this.STORAGE_KEY_READ, JSON.stringify([...this.state.readArticles])); } catch (e) { console.warn(e); }
    },

    saveFavorites() {
        if(!this.state.storageAvailable) return;
        try { localStorage.setItem(this.STORAGE_KEY_FAVS, JSON.stringify(this.state.favorites)); } catch (e) { console.warn(e); }
    },

    saveCache() {
        if(!this.state.storageAvailable || this.state.articles.length === 0) return;
        const toCache = this.state.articles.slice(0, 300);
        try { localStorage.setItem(this.STORAGE_KEY_CACHE, JSON.stringify(toCache)); } catch (e) {}
    },

    exportConfig() {
        const data = {
            feeds: this.state.feeds,
            favorites: this.state.favorites,
            readArticles: [...this.state.readArticles],
            timestamp: new Date().toISOString(),
            version: 1
        };
        
        const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rss_backup_${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.showToast('Sauvegarde exportée !');
    },

    importConfig(input) {
        const file = input.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                if (data.feeds && Array.isArray(data.feeds)) {
                    this.state.feeds = data.feeds;
                    this.saveFeeds();
                }
                if (data.favorites && Array.isArray(data.favorites)) {
                    this.state.favorites = data.favorites;
                    this.saveFavorites();
                }
                if (data.readArticles && Array.isArray(data.readArticles)) {
                    this.state.readArticles = new Set(data.readArticles);
                    this.saveReadArticles();
                }
                
                this.updateCategoriesUI();
                this.renderFeedList();
                this.fetchAllFeeds();
                this.showToast('Configuration restaurée avec succès');
            } catch (err) {
                console.error(err);
                this.showToast('Fichier invalide ou corrompu', 'error');
            }
        };
        reader.readAsText(file);
        input.value = '';
    },

    toggleFavorite(link) {
        const index = this.state.favorites.findIndex(a => a.link === link);
        if (index !== -1) {
            this.state.favorites.splice(index, 1);
            this.showToast('Retiré des favoris');
        } else {
            const article = this.state.articles.find(a => a.link === link);
            if (article) {
                this.state.favorites.push(article);
                this.showToast('Ajouté aux favoris');
            }
        }
        this.saveFavorites();
        if (this.state.filter === 'favorites') {
            app.renderArticles();
        } else {
            this.updateFavoriteIcons();
        }
        this.renderFeedList(); 
    },

    isFavorite(link) {
        return this.state.favorites.some(a => a.link === link);
    },

    updateFavoriteIcons() {
        const buttons = document.querySelectorAll('.fav-btn');
        buttons.forEach(btn => {
            const link = btn.getAttribute('data-link');
            const icon = btn.querySelector('svg') || btn.querySelector('i');
            if (!icon) return; 
            if (this.isFavorite(link)) {
                icon.setAttribute('fill', 'currentColor');
                icon.classList.add('text-yellow-400');
                icon.classList.remove('text-slate-300');
            } else {
                icon.setAttribute('fill', 'none');
                icon.classList.remove('text-yellow-400');
                icon.classList.add('text-slate-300');
            }
        });
    },

    getCategoryOptions() {
        const categories = [...new Set(this.state.feeds.map(f => f.category))].sort();
        let html = categories.map(c => `<option value="${c}">${c}</option>`).join('');
        html += `<option value="__NEW__" class="font-bold text-blue-600 bg-blue-50">+ Créer un dossier...</option>`;
        return html;
    },

    updateCategoriesUI() {
        const html = this.getCategoryOptions();
        const mainSelect = document.getElementById('categorySelect');
        const scannerSelect = document.getElementById('scannerCategorySelect');
        if (mainSelect) mainSelect.innerHTML = html;
        if (scannerSelect) scannerSelect.innerHTML = html;
    },

    handleCategoryChange(value) {
        const inputWrapper = document.getElementById('newCategoryInputWrapper');
        const select = document.getElementById('categorySelect');
        const customInput = document.getElementById('customCategoryInput');
        if (value === '__NEW__') {
            select.classList.add('hidden');
            inputWrapper.classList.remove('hidden');
            customInput.focus();
            customInput.value = '';
        } else {
            select.classList.remove('hidden');
            inputWrapper.classList.add('hidden');
        }
    },

    resetCategorySelection() {
        const inputWrapper = document.getElementById('newCategoryInputWrapper');
        const select = document.getElementById('categorySelect');
        select.classList.remove('hidden');
        inputWrapper.classList.add('hidden');
        select.value = select.options[0].value;
    },

    handleScannerCategoryChange(value) {
        const inputWrapper = document.getElementById('scannerNewCategoryWrapper');
        const select = document.getElementById('scannerCategorySelect');
        const customInput = document.getElementById('scannerCustomCategory');
        if (value === '__NEW__') {
            select.classList.add('hidden');
            inputWrapper.classList.remove('hidden');
            customInput.focus();
            customInput.value = '';
        } else {
            select.classList.remove('hidden');
            inputWrapper.classList.add('hidden');
        }
    },

    resetScannerCategory() {
        const inputWrapper = document.getElementById('scannerNewCategoryWrapper');
        const select = document.getElementById('scannerCategorySelect');
        select.classList.remove('hidden');
        inputWrapper.classList.add('hidden');
        select.value = select.options[0].value;
    },

    markAsRead(url) {
        if (this.state.readArticles.has(url)) return;
        this.state.readArticles.add(url);
        this.saveReadArticles();
        const links = document.querySelectorAll(`a[href="${url}"]`);
        links.forEach(link => {
            const card = link.closest('article');
            if (card) this.applyReadStyles(card, true);
        });
        this.renderFeedList(); 
    },

    markAllAsRead() {
        let targets = [];
        if (this.state.filter === 'all') {
            targets = this.state.articles;
        } else if (this.state.filter === 'favorites') {
            targets = this.state.favorites;
        } else {
            targets = this.state.articles.filter(a => a.sourceUrl === this.state.filter);
        }

        if (targets.length === 0) return;

        let count = 0;
        targets.forEach(article => {
            if (!this.state.readArticles.has(article.link)) {
                this.state.readArticles.add(article.link);
                count++;
            }
        });

        if (count === 0) {
            this.showToast('Aucun nouvel article à marquer.');
            return;
        }

        this.saveReadArticles();
        this.renderArticles();
        this.renderFeedList();
        this.showToast(`${count} articles marqués comme lus`);
    },

    toggleRead(url) {
        if (this.state.readArticles.has(url)) {
            this.state.readArticles.delete(url);
        } else {
            this.state.readArticles.add(url);
        }
        this.saveReadArticles();
        const scrollPos = document.getElementById('mainScroll').scrollTop;
        this.renderArticles();
        document.getElementById('mainScroll').scrollTop = scrollPos;
        this.renderFeedList(); 
    },

    applyReadStyles(cardElement, isRead) {
        const title = cardElement.querySelector('h3');
        if (isRead) {
            cardElement.className = "bg-slate-200/80 rounded-xl border border-slate-300 overflow-hidden transition-all duration-300 flex flex-col h-full group relative opacity-60 grayscale";
            if (title) {
                title.classList.remove('text-slate-800', 'font-bold');
                title.classList.add('text-slate-600', 'font-normal');
            }
        } else {
            cardElement.className = "bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg transition-all duration-300 flex flex-col h-full group relative";
            if (title) {
                title.classList.add('text-slate-800', 'font-bold');
                title.classList.remove('text-slate-600', 'font-normal');
            }
        }
    },

    // --- CHARGEMENT VIA MINI-PROXY PHP (+ SECOURS CORS PARALLÈLE AVEC TIMEOUT) + PARSEUR XML NATIF ---
    async fetchWithTimeout(url, timeoutMs = 5000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(url, { signal: controller.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const text = await res.text();
            if (!text || text.trim().length === 0) throw new Error('Réponse vide');
            return text;
        } finally {
            clearTimeout(timer);
        }
    },

    async fetchFeedText(cleanUrl) {
        try {
            return await this.fetchWithTimeout(this.PROXY_BASE + encodeURIComponent(cleanUrl), 12000);
        } catch (proxyErr) {
            const fallbacks = [
                `https://api.allorigins.win/raw?url=${encodeURIComponent(cleanUrl)}`,
                `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(cleanUrl)}`
            ];
            return await Promise.any(fallbacks.map(url => this.fetchWithTimeout(url, 12000)));
        }
    },

    async fetchFeedXml(feedUrl) {
        const cleanUrl = feedUrl.replace(/([^:]\/)\/+/g, "$1");
        const xmlText = await this.fetchFeedText(cleanUrl);
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlText, 'text/xml');

        if (doc.querySelector('parsererror')) {
            throw new Error('XML invalide');
        }

        const isAtom = doc.documentElement && doc.documentElement.nodeName.toLowerCase().includes('feed');
        const channelTitle = this.stripHtml(
            isAtom
                ? (doc.querySelector('feed > title')?.textContent || '')
                : (doc.querySelector('channel > title')?.textContent || '')
        );

        const rawItems = isAtom
            ? Array.from(doc.querySelectorAll('entry'))
            : Array.from(doc.querySelectorAll('item'));

        if (!isAtom && !doc.querySelector('channel')) {
            throw new Error('Format RSS/Atom non reconnu');
        }

        const resolveUrl = (href) => {
            if (!href) return '';
            try { return new URL(href, cleanUrl).href; } catch (e) { return href; }
        };

        const items = rawItems.map(el => {
            const titleEl = el.querySelector('title');
            const rawTitle = titleEl ? (titleEl.textContent || '') : '';
            const title = this.stripHtml(rawTitle) || 'Sans titre';

            let link = '';
            if (isAtom) {
                const altLink = el.querySelector('link[rel="alternate"]') || el.querySelector('link');
                link = resolveUrl(altLink?.getAttribute('href') || altLink?.textContent?.trim() || '');
            } else {
                link = resolveUrl(el.querySelector('link')?.textContent?.trim() || '');
            }

            const contentEncoded = el.getElementsByTagName('content:encoded')[0]?.textContent;
            const description = contentEncoded
                || el.querySelector('description')?.textContent
                || el.querySelector('content')?.textContent
                || el.querySelector('summary')?.textContent
                || '';

            const pubDate = el.querySelector('pubDate')?.textContent
                || el.getElementsByTagName('dc:date')[0]?.textContent
                || el.querySelector('published')?.textContent
                || el.querySelector('updated')?.textContent
                || '';

            const enclosureEl = el.querySelector('enclosure');
            const mediaContent = el.getElementsByTagName('media:content')[0] || el.getElementsByTagName('media:thumbnail')[0];
            const thumbnail = mediaContent?.getAttribute('url') || '';
            const enclosure = enclosureEl ? {
                link: resolveUrl(enclosureEl.getAttribute('url') || ''),
                type: enclosureEl.getAttribute('type') || ''
            } : null;

            return {
                title,
                link,
                description,
                pubDate: pubDate.trim(),
                thumbnail,
                enclosure
            };
        });

        return {
            feedTitle: channelTitle,
            items
        };
    },

    async fetchAllFeeds() {
        if (!navigator.onLine) {
            this.showToast("Pas de connexion Internet. Affichage du cache.", "error");
            return;
        }

        this.setLoading(true);
        const fetchedArticles = [];
        
        const updateLabel = document.getElementById('lastUpdate');
        const loadingStatus = document.getElementById('loadingStatus');
        loadingStatus.classList.remove('hidden');

        let failureCount = 0;
        const batchSize = 5;

        for (let i = 0; i < this.state.feeds.length; i += batchSize) {
            const batch = this.state.feeds.slice(i, i + batchSize);
            updateLabel.innerText = `Récupération des flux (${Math.min(i + batch.length, this.state.feeds.length)}/${this.state.feeds.length})...`;

            const results = await Promise.allSettled(
                batch.map(async (feed) => {
                    const parsed = await this.fetchFeedXml(feed.url);
                    return parsed.items.map(item => ({
                        ...item,
                        sourceTitle: feed.title || parsed.feedTitle || 'Flux RSS',
                        sourceUrl: feed.url,
                        category: feed.category || 'Général',
                        extractedImage: this.extractImage(item)
                    }));
                })
            );

            results.forEach((result, idx) => {
                if (result.status === 'fulfilled') {
                    fetchedArticles.push(...result.value);
                } else {
                    console.warn(`Problème avec le flux ${batch[idx].url}:`, result.reason);
                    failureCount++;
                }
            });
        }

        if (failureCount > 0) {
            this.showToast(`${failureCount} flux n'ont pas pu être chargés.`, 'error');
        }

        if (fetchedArticles.length > 0 || failureCount === 0) {
            this.state.articles = fetchedArticles;
            this.state.articles.sort((a, b) => (this.parseDate(b.pubDate)?.getTime() || 0) - (this.parseDate(a.pubDate)?.getTime() || 0));
            this.saveCache();
        }

        app.renderArticles();
        
        this.renderFeedList();
        this.setLoading(false);
        loadingStatus.classList.add('hidden');
        
        const now = new Date();
        updateLabel.innerText = `Dernière mise à jour : ${now.toLocaleTimeString()}`;
    },

    stripHtml(html) {
        if (!html) return '';
        const doc = new DOMParser().parseFromString(String(html), 'text/html');
        return (doc.body.textContent || '').trim();
    },

    sanitizeToFragment(html, baseUrl = '') {
        const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
        const allowedTags = new Set([
            'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI',
            'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'A', 'IMG', 'PRE', 'CODE',
            'FIGURE', 'FIGCAPTION', 'SPAN', 'DIV'
        ]);
        const resolveSafeUrl = (raw) => {
            if (!raw) return null;
            try {
                const resolved = baseUrl ? new URL(raw, baseUrl).href : new URL(raw).href;
                return /^https?:\/\//i.test(resolved) ? resolved : null;
            } catch (e) {
                return null;
            }
        };

        const walk = (node) => {
            if (node.nodeType === Node.TEXT_NODE) {
                return document.createTextNode(node.textContent);
            }
            if (node.nodeType !== Node.ELEMENT_NODE) {
                return null;
            }
            const tag = node.tagName.toUpperCase();
            if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG'].includes(tag)) {
                return null;
            }
            if (!allowedTags.has(tag)) {
                const frag = document.createDocumentFragment();
                node.childNodes.forEach(child => {
                    const cleanChild = walk(child);
                    if (cleanChild) frag.appendChild(cleanChild);
                });
                return frag;
            }
            const el = document.createElement(tag.toLowerCase());
            if (tag === 'A') {
                const href = resolveSafeUrl(node.getAttribute('href'));
                if (href) {
                    el.setAttribute('href', href);
                    el.setAttribute('target', '_blank');
                    el.setAttribute('rel', 'noopener noreferrer');
                }
            } else if (tag === 'IMG') {
                const src = resolveSafeUrl(node.getAttribute('src'));
                if (!src) return null;
                el.setAttribute('src', src);
                el.setAttribute('alt', node.getAttribute('alt') || '');
                el.setAttribute('loading', 'lazy');
                el.setAttribute('referrerpolicy', 'no-referrer');
            }
            node.childNodes.forEach(child => {
                const cleanChild = walk(child);
                if (cleanChild) el.appendChild(cleanChild);
            });
            return el;
        };

        const fragment = document.createDocumentFragment();
        doc.body.childNodes.forEach(child => {
            const clean = walk(child);
            if (clean) fragment.appendChild(clean);
        });
        return fragment;
    },

    escapeHtml(text) {
        if (!text) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    parseDate(dateStr) {
        if (!dateStr) return null;
        const standard = new Date(dateStr);
        if (!isNaN(standard.getTime())) return standard;

        const frMatch = String(dateStr).match(/(\d{2})\/(\d{2})\/(\d{4})(?:[^\d]*(\d{2}):(\d{2}))?/);
        if (frMatch) {
            const [, day, month, year, hour = '0', minute = '0'] = frMatch;
            const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
            if (!isNaN(parsed.getTime())) return parsed;
        }
        return null;
    },

    sanitizeHttpUrl(url) {
        if (!url) return '#';
        const trimmed = String(url).trim();
        return /^https?:\/\//i.test(trimmed) ? trimmed : '#';
    },

    extractImage(item) {
        // 1. Vérifier les images explicites (enclosure / media:content)
        if (item.thumbnail) return item.thumbnail;
        if (item.enclosure && item.enclosure.link && item.enclosure.type && item.enclosure.type.startsWith('image/')) {
            return item.enclosure.link;
        }

        // 2. Chercher une image dans le contenu HTML (via DOMParser pour ne pas exécuter de scripts/onerror)
        const htmlContent = item.description || item.content || '';
        const doc = new DOMParser().parseFromString(htmlContent, 'text/html');
        const img = doc.querySelector('img');
        if (img && img.getAttribute('src')) {
            return img.getAttribute('src');
        }

        // 3. Cas spécial : YouTube (Shorts ou Vidéos classiques)
        // On détecte les liens YouTube dans le contenu ou le lien principal
        const youtubeRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
        
        // Vérifier dans le lien de l'article
        const linkMatch = item.link.match(youtubeRegex);
        if (linkMatch && linkMatch[1]) {
            return `https://img.youtube.com/vi/${linkMatch[1]}/mqdefault.jpg`;
        }

        // Vérifier dans le contenu (iframe ou liens)
        const contentMatch = htmlContent.match(youtubeRegex);
        if (contentMatch && contentMatch[1]) {
            return `https://img.youtube.com/vi/${contentMatch[1]}/mqdefault.jpg`;
        }

        return null;
    },

    setLoading(isLoading) {
        this.state.loading = isLoading;
        const loader = document.getElementById('loader');
        const grid = document.getElementById('articlesGrid');
        if (isLoading) {
            loader.classList.remove('hidden');
            grid.classList.add('opacity-50');
        } else {
            loader.classList.add('hidden');
            grid.classList.remove('opacity-50');
        }
    },

    renderFeedList() {
        const list = document.getElementById('feedList');
        list.innerHTML = '';

        const totalUnread = this.state.articles.filter(a => !this.state.readArticles.has(a.link)).length;
        const allBtn = document.createElement('div');
        allBtn.className = `cursor-pointer px-4 py-3 rounded-lg flex items-center justify-between group transition-colors mb-1 ${this.state.filter === 'all' ? 'bg-blue-50 text-blue-700' : 'hover:bg-slate-100 text-slate-600'}`;
        const badgeClass = totalUnread > 0 ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400";
        
        allBtn.innerHTML = `
            <div class="flex items-center gap-3 font-medium text-sm">
                <i data-lucide="layers" class="w-4 h-4"></i>
                <span>Tous les flux</span>
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full shadow-sm transition-colors ${badgeClass}">${totalUnread}</span>
        `;
        allBtn.onclick = () => this.filterArticles('all');
        list.appendChild(allBtn);

        const favBtn = document.createElement('div');
        favBtn.className = `cursor-pointer px-4 py-3 rounded-lg flex items-center justify-between group transition-colors mb-4 ${this.state.filter === 'favorites' ? 'bg-yellow-50 text-yellow-700' : 'hover:bg-slate-100 text-slate-600'}`;
        favBtn.innerHTML = `
            <div class="flex items-center gap-3 font-medium text-sm">
                <i data-lucide="star" class="w-4 h-4 ${this.state.filter === 'favorites' ? 'fill-current' : ''}"></i>
                <span>Favoris</span>
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full shadow-sm bg-slate-100 text-slate-400">${this.state.favorites.length}</span>
        `;
        favBtn.onclick = () => this.filterArticles('favorites');
        list.appendChild(favBtn);

        const grouped = this.state.feeds.reduce((acc, feed) => {
            const cat = feed.category || 'Général';
            if (!acc[cat]) acc[cat] = [];
            acc[cat].push(feed);
            return acc;
        }, {});

        Object.keys(grouped).sort().forEach(category => {
            const catHeader = document.createElement('div');
            catHeader.className = "px-4 py-2 mt-2 text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between group/header";
            
            let renameBtn = '';
            if (category !== 'Général') {
                const safeCat = category.replace(/'/g, "\\'");
                renameBtn = `
                    <button onclick="app.openRenameModal('${safeCat}')" class="opacity-0 group-hover/header:opacity-100 p-1 hover:bg-slate-200 rounded transition-opacity" title="Renommer">
                        <i data-lucide="edit-2" class="w-3 h-3 text-slate-500"></i>
                    </button>
                `;
            }

            catHeader.innerHTML = `
                <div class="flex items-center gap-2">
                    <i data-lucide="folder" class="w-3 h-3"></i> ${category}
                </div>
                ${renameBtn}
            `;
            list.appendChild(catHeader);

            grouped[category].forEach((feed) => {
                const originalIndex = this.state.feeds.indexOf(feed);
                const el = document.createElement('div');
                const isActive = this.state.filter === feed.url;
                const feedArticles = this.state.articles.filter(a => a.sourceUrl === feed.url);
                const feedUnread = feedArticles.filter(a => !this.state.readArticles.has(a.link)).length;

                el.className = `cursor-pointer px-4 py-2.5 mx-2 rounded-md flex items-center justify-between group transition-colors ${isActive ? 'bg-white border border-blue-100 shadow-sm' : 'hover:bg-slate-100 border border-transparent text-slate-600'}`;
                
                el.innerHTML = `
                    <div class="flex items-center gap-3 overflow-hidden flex-1" onclick="app.filterArticles('${feed.url}')">
                        <img src="https://www.google.com/s2/favicons?domain=${new URL(feed.url).hostname}" alt="" class="w-4 h-4 opacity-70" referrerpolicy="no-referrer">
                        <span class="text-sm font-medium truncate ${isActive ? 'text-blue-700' : ''}">${feed.title}</span>
                    </div>
                    <div class="flex items-center gap-1">
                        ${feedUnread > 0 ? `<span class="text-[10px] font-bold bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-full min-w-[1.2rem] text-center">${feedUnread}</span>` : ''}
                        <button onclick="event.stopPropagation(); app.openRenameFeedModal(${originalIndex})" class="opacity-0 group-hover:opacity-100 p-1 hover:bg-blue-50 hover:text-blue-600 rounded transition-all" title="Renommer le flux">
                            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                        </button>
                        <button onclick="event.stopPropagation(); app.requestDeleteFeed(${originalIndex})" class="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-50 hover:text-red-600 rounded transition-all" title="Supprimer">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                `;
                list.appendChild(el);
            });
        });
        lucide.createIcons();
    },

    renderArticles() {
        const grid = document.getElementById('articlesGrid');
        const empty = document.getElementById('emptyState');
        grid.innerHTML = '';

        let filtered = [];
        if (this.state.filter === 'favorites') {
            filtered = this.state.favorites.sort((a, b) => (this.parseDate(b.pubDate)?.getTime() || 0) - (this.parseDate(a.pubDate)?.getTime() || 0));
            document.getElementById('currentFeedTitle').innerText = 'Mes Favoris';
        } else if (this.state.filter === 'all') {
            filtered = this.state.articles;
            document.getElementById('currentFeedTitle').innerText = 'Tous les articles';
        } else {
            filtered = this.state.articles.filter(a => a.sourceUrl === this.state.filter);
            const feed = this.state.feeds.find(f => f.url === this.state.filter);
            document.getElementById('currentFeedTitle').innerText = feed ? feed.title : 'Flux';
        }

        if (filtered.length === 0 && !this.state.loading) {
            empty.classList.remove('hidden');
            return;
        }
        empty.classList.add('hidden');

        filtered.forEach(article => {
            const parsedDate = this.parseDate(article.pubDate);
            const date = parsedDate
                ? parsedDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute:'2-digit' })
                : '';
            const safeArticleUrl = this.sanitizeHttpUrl(article.link);
            const safeImageUrl = article.extractedImage && /^https?:\/\//i.test(article.extractedImage) ? article.extractedImage : '';
            const isRead = this.state.readArticles.has(article.link);
            const isFav = this.isFavorite(article.link);

            const cleanTitle = this.escapeHtml(this.stripHtml(article.title));
            const textContent = this.escapeHtml(this.stripHtml(article.description));
            const cleanSourceTitle = this.escapeHtml(this.stripHtml(article.sourceTitle));
            const cleanCategory = this.escapeHtml(this.stripHtml(article.category));
            
            const card = document.createElement('article');
            this.applyReadStyles(card, isRead);
            
            let imageHtml = '';
            if (safeImageUrl) {
                // IMPORTANT : referrerpolicy="no-referrer" permet de charger l'image sans envoyer de cookies tiers
                imageHtml = `<div class="h-48 overflow-hidden bg-slate-100 relative">
                                <img src="${safeImageUrl}" alt="" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" referrerpolicy="no-referrer" onerror="this.style.display='none'">
                             </div>`;
            }
            const safeLink = safeArticleUrl.replace(/'/g, "\\'");

            card.innerHTML = `
                ${imageHtml}
                <div class="absolute top-3 right-3 z-10 flex gap-2">
                    <button onclick="event.stopPropagation(); app.toggleRead('${safeLink}')"
                        class="p-2 rounded-full bg-white/90 shadow-sm hover:bg-white transition-colors border border-slate-100 group/read"
                        title="${isRead ? 'Marquer comme non lu' : 'Marquer comme lu'}">
                        <i data-lucide="${isRead ? 'check-circle-2' : 'circle'}" class="w-4 h-4 ${isRead ? 'text-green-600' : 'text-slate-300 group-hover/read:text-blue-500'}"></i>
                    </button>
                    
                    <button onclick="event.stopPropagation(); app.toggleFavorite('${safeLink}')" 
                        class="fav-btn p-2 rounded-full bg-white/90 shadow-sm hover:bg-white transition-colors border border-slate-100" 
                        data-link="${article.link}" title="Ajouter aux favoris">
                        <i data-lucide="star" class="w-4 h-4 ${isFav ? 'text-yellow-400' : 'text-slate-300'}" ${isFav ? 'fill="currentColor"' : 'fill="none"'}></i>
                    </button>
                </div>

                <div class="p-5 flex flex-col flex-1">
                    <div class="flex items-center gap-2 mb-3">
                        <span class="bg-blue-50 text-blue-700 text-xs font-bold px-2 py-1 rounded border border-blue-100 truncate max-w-[150px]">${cleanSourceTitle}</span>
                        <span class="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200">${cleanCategory}</span>
                        <span class="text-xs text-slate-400 ml-auto">${date}</span>
                    </div>
                    <h3 class="text-lg mb-2 leading-tight group-hover:text-blue-600 transition-colors ${isRead ? 'text-slate-600 font-normal' : 'text-slate-800 font-bold'}">
                        <a href="${safeArticleUrl}" target="_blank" rel="noopener noreferrer" onclick="event.preventDefault(); app.openArticleReader('${safeLink}')">${cleanTitle}</a>
                    </h3>
                    <p class="text-slate-500 text-sm line-clamp-3 mb-4 flex-1">
                        ${textContent.substring(0, 150)}${textContent.length > 150 ? '...' : ''}
                    </p>
                    <a href="${safeArticleUrl}" target="_blank" rel="noopener noreferrer" onclick="event.preventDefault(); app.openArticleReader('${safeLink}')" class="mt-auto inline-flex items-center text-sm font-semibold text-blue-600 hover:text-blue-800">
                        Lire l'article <i data-lucide="arrow-right" class="w-4 h-4 ml-1"></i>
                    </a>
                </div>
            `;
            grid.appendChild(card);
        });
        lucide.createIcons();
        document.getElementById('mainScroll').scrollTop = 0;
    },

    filterArticles(filterUrl) {
        this.state.filter = filterUrl;
        this.renderFeedList(); 
        this.renderArticles();
        if(window.innerWidth < 768) this.toggleSidebar();
    },

    async addFeed() {
        const input = document.getElementById('newFeedUrl');
        const titleInput = document.getElementById('newFeedTitle'); 
        const select = document.getElementById('categorySelect');
        const customInput = document.getElementById('customCategoryInput');
        
        let url = input.value.trim();
        let category = 'Général';

        if (url && !/^https?:\/\//i.test(url)) {
            url = 'https://' + url;
        }

        if (!select.classList.contains('hidden')) {
            category = select.value;
            if(category === '__NEW__') return;
        } else {
            category = customInput.value.trim() || 'Général';
        }
        
        if (!url) return;
        
        if (url.match(/^(http:\/\/)?(localhost|127\.0\.0\.1|file:)/i)) {
            this.showToast('Erreur : Impossible d\'accéder aux fichiers locaux.', 'error');
            return;
        }
        
        if (this.state.feeds.some(f => f.url === url)) {
            this.showToast('Ce flux existe déjà', 'error');
            return;
        }

        const btn = document.querySelector('#addModal button.bg-blue-600');
        const originalText = btn.innerText;
        btn.innerText = '...';
        btn.disabled = true;

        try {
            const parsed = await this.fetchFeedXml(url);
            const userTitle = titleInput.value.trim();

            this.state.feeds.push({
                url: url,
                title: userTitle || parsed.feedTitle || 'Nouveau flux',
                category: category
            });
            this.saveFeeds();
            this.renderFeedList();
            this.fetchAllFeeds();
            this.closeModal();
            this.showToast('Flux ajouté avec succès');

            input.value = '';
            titleInput.value = ''; 
            this.resetCategorySelection();
        } catch (e) {
            this.showToast('Erreur lors de l\'ajout du flux.', 'error');
        } finally {
            btn.innerText = originalText;
            btn.disabled = false;
        }
    },

    openFinderModal() {
        const modal = document.getElementById('finderModal');
        if (!modal.open) modal.showModal();
    },

    closeFinderModal() {
        const modal = document.getElementById('finderModal');
        if (modal.open) modal.close();
    },

    openScannerModal() {
        this.updateCategoriesUI();
        const modal = document.getElementById('scannerModal');
        if (!modal.open) modal.showModal();
    },

    closeScannerModal() {
        const modal = document.getElementById('scannerModal');
        if (modal.open) modal.close();
    },

    async scanSite() {
        let urlInput = document.getElementById('scannerInput').value.trim();
        document.getElementById('scannerFeedTitle').value = '';

        if (!urlInput) return;
        if (!/^https?:\/\//i.test(urlInput)) urlInput = 'https://' + urlInput;

        const btn = document.getElementById('scanBtn');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>';
        btn.disabled = true;

        let feedUrl = null;
        let pageTitle = 'Flux trouvé';

        try {
            let htmlContent = null;
            const strategies = [
                async (url) => {
                    const res = await fetch(this.PROXY_BASE + encodeURIComponent(url));
                    if (!res.ok) throw new Error('Proxy PHP failed');
                    return await res.text();
                },
                async (url) => {
                    const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`);
                    if (!res.ok) throw new Error('Proxy 1 failed');
                    const data = await res.json();
                    return data.contents;
                },
                async (url) => {
                    const res = await fetch(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`);
                    if (!res.ok) throw new Error('Proxy 2 failed');
                    return await res.text();
                }
            ];

            for (const strategy of strategies) {
                try {
                    htmlContent = await strategy(urlInput);
                    if (htmlContent) break;
                } catch (e) { console.warn('Proxy failed', e); }
            }

            if (htmlContent) {
                const parser = new DOMParser();
                const doc = parser.parseFromString(htmlContent, "text/html");
                pageTitle = doc.title || 'Flux trouvé';
                const links = doc.querySelectorAll('link[type="application/rss+xml"], link[type="application/atom+xml"]');
                if (links.length > 0) {
                    feedUrl = links[0].getAttribute('href');
                    if (feedUrl && !feedUrl.startsWith('http')) {
                        const u = new URL(urlInput);
                        feedUrl = feedUrl.startsWith('/') ? u.origin + feedUrl : u.origin + '/' + feedUrl;
                    }
                }
            }

            if (!feedUrl) {
                const commonPaths = ['/feed', '/rss', '/rss.xml', '/atom.xml'];
                for (const path of commonPaths) {
                    const tryUrl = urlInput.replace(/\/+$/, '') + path;
                    try {
                        const parsed = await this.fetchFeedXml(tryUrl);
                        feedUrl = tryUrl;
                        pageTitle = parsed.feedTitle || pageTitle;
                        break;
                    } catch (e) { }
                }
            }

            if (!feedUrl) {
                throw new Error('Aucun flux détecté automatiquement.');
            }

            this.state.scannedFeed = {
                url: feedUrl,
                title: pageTitle,
            };
            
            document.getElementById('scannerResultTitle').innerText = this.state.scannedFeed.title;
            document.getElementById('scannerResultUrl').innerText = this.state.scannedFeed.url;
            document.getElementById('scannerResults').classList.remove('hidden');
            
            this.updateCategoriesUI();

        } catch (e) {
            this.showToast(e.message || 'Erreur lors du scan.', 'error');
            console.error(e);
        } finally {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    },

    addScannedFeed() {
        if (!this.state.scannedFeed) return;

        const newFeed = this.state.scannedFeed;
        
        const titleInput = document.getElementById('scannerFeedTitle');
        const userTitle = titleInput.value.trim();
        if (userTitle) {
            newFeed.title = userTitle;
        }
        
        const select = document.getElementById('scannerCategorySelect');
        const customInput = document.getElementById('scannerCustomCategory');
        let category = 'Général';

        if (!select.classList.contains('hidden')) {
            category = select.value;
            if(category === '__NEW__') return; 
        } else {
            category = customInput.value.trim() || 'Général';
        }
        
        newFeed.category = category;

        if (this.state.feeds.some(f => f.url === newFeed.url)) {
            this.showToast('Ce flux existe déjà.', 'error');
            return;
        }

        this.state.feeds.push(newFeed);
        this.saveFeeds();
        this.renderFeedList();
        this.fetchAllFeeds();
        
        titleInput.value = '';
        
        this.closeScannerModal();
        this.showToast('Flux ajouté avec succès !');
    },

    async findFeeds() {
        const query = document.getElementById('finderInput').value.trim();
        if (!query) return;

        const googleNewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=fr&gl=FR&ceid=FR:fr`;

        try {
            const parsed = await this.fetchFeedXml(googleNewsUrl);

            this.state.foundFeed = {
                url: googleNewsUrl,
                title: parsed.feedTitle || `Actualités : ${query}`,
                category: 'Actualités'
            };
            
            document.getElementById('finderResultTitle').innerText = this.state.foundFeed.title;
            document.getElementById('finderResultUrl').innerText = "Source : Google News (Généré dynamiquement)";
            document.getElementById('finderResults').classList.remove('hidden');
        } catch (e) {
            this.showToast('Aucun flux trouvé pour ce sujet.', 'error');
        }
    },

    addFoundFeed() {
        if (!this.state.foundFeed) return;

        const newFeed = this.state.foundFeed;

        if (this.state.feeds.some(f => f.url === newFeed.url)) {
            this.showToast('Ce flux existe déjà.', 'error');
            return;
        }

        this.state.feeds.push(newFeed);
        this.saveFeeds();
        this.renderFeedList();
        this.fetchAllFeeds();
        this.closeFinderModal();
        this.showToast('Flux ajouté avec succès !');
    },

    async openArticleReader(link) {
        const article = this.state.articles.find(a => a.link === link)
            || this.state.favorites.find(a => a.link === link);
        if (!article) return;

        this.markAsRead(link);

        const modal = document.getElementById('readerModal');
        const safeUrl = this.sanitizeHttpUrl(article.link);
        const parsedDate = this.parseDate(article.pubDate);

        document.getElementById('readerSourceBadge').innerText = this.stripHtml(article.sourceTitle) || 'Flux RSS';
        document.getElementById('readerCategoryBadge').innerText = this.stripHtml(article.category) || 'Général';
        document.getElementById('readerDate').innerText = parsedDate
            ? parsedDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
            : '';
        document.getElementById('readerOriginalLink').href = safeUrl;
        document.getElementById('readerModalTitle').innerText = this.stripHtml(article.title) || 'Sans titre';

        const coverImg = document.getElementById('readerCoverImg');
        if (article.extractedImage && /^https?:\/\//i.test(article.extractedImage)) {
            coverImg.src = article.extractedImage;
            coverImg.classList.remove('hidden');
        } else {
            coverImg.classList.add('hidden');
            coverImg.removeAttribute('src');
        }

        const contentEl = document.getElementById('readerContent');
        const rssHtml = article.description || article.content || '';
        contentEl.replaceChildren(this.sanitizeToFragment(rssHtml, safeUrl));

        if (!modal.open) modal.showModal();
        lucide.createIcons();

        // Si le flux ne fournit qu'un court résumé, tenter d'extraire l'article complet via le proxy
        const plainLen = this.stripHtml(rssHtml).length;
        const statusEl = document.getElementById('readerFetchStatus');
        if (plainLen < 500 && safeUrl !== '#') {
            statusEl.classList.remove('hidden');
            try {
                const pageHtml = await this.fetchFeedText(safeUrl);
                const doc = new DOMParser().parseFromString(pageHtml, 'text/html');
                const container = doc.querySelector('article') || doc.querySelector('main') || doc.querySelector('[role="main"]');
                if (container) {
                    const paragraphs = Array.from(container.querySelectorAll('p, h2, h3, blockquote, ul, ol'))
                        .filter(el => el.textContent.trim().length > 20);
                    if (paragraphs.length >= 2) {
                        const extractedHtml = paragraphs.map(p => p.outerHTML).join('');
                        if (this.stripHtml(extractedHtml).length > plainLen) {
                            contentEl.replaceChildren(this.sanitizeToFragment(extractedHtml, safeUrl));
                        }
                    }
                }
            } catch (e) {
                // Conserver silencieusement l'extrait RSS déjà affiché
            } finally {
                statusEl.classList.add('hidden');
            }
        } else {
            statusEl.classList.add('hidden');
        }
    },

    closeReaderModal() {
        const modal = document.getElementById('readerModal');
        if (modal && modal.open) modal.close();
    },

    openInfoModal() {
        const modal = document.getElementById('infoModal');
        if (!modal.open) modal.showModal();
    },
    closeInfoModal() {
        const modal = document.getElementById('infoModal');
        if (modal.open) modal.close();
    },

    requestDeleteFeed(index) {
        this.state.feedToDeleteIndex = index;
        const modal = document.getElementById('deleteModal');
        if (!modal.open) modal.showModal();
    },

    confirmDelete() {
        const index = this.state.feedToDeleteIndex;
        if (index === null || index < 0 || index >= this.state.feeds.length) {
            this.closeDeleteModal();
            return;
        }
        const removedUrl = this.state.feeds[index].url;
        this.state.feeds.splice(index, 1);
        this.saveFeeds();
        if (this.state.filter === removedUrl) this.state.filter = 'all';
        this.renderFeedList();
        this.fetchAllFeeds();
        this.showToast('Flux supprimé');
        this.closeDeleteModal();
    },

    closeDeleteModal() {
        const modal = document.getElementById('deleteModal');
        if (modal.open) modal.close();
    },

    openRenameModal(categoryName) {
        this.state.categoryToRename = categoryName;
        const modal = document.getElementById('renameModal');
        const input = document.getElementById('renameInput');
        
        input.value = categoryName; 
        if (!modal.open) modal.showModal();
        input.select(); 
    },

    confirmRename() {
        const newName = document.getElementById('renameInput').value.trim();
        const oldName = this.state.categoryToRename;

        if (!newName) return; 
        if (newName === oldName) {
            this.closeRenameModal();
            return;
        }

        let count = 0;
        this.state.feeds.forEach(feed => {
            if (feed.category === oldName) {
                feed.category = newName;
                count++;
            }
        });

        if (count > 0) {
            this.saveFeeds();
            this.state.articles.forEach(article => {
                if (article.category === oldName) {
                    article.category = newName;
                }
            });
            
            this.renderFeedList();
            this.renderArticles(); 
            this.showToast('Dossier renommé');
        }

        this.closeRenameModal();
    },

    closeRenameModal() {
        const modal = document.getElementById('renameModal');
        if (modal.open) modal.close();
    },

    openRenameFeedModal(index) {
        this.state.feedToRenameIndex = index;
        const modal = document.getElementById('renameFeedModal');
        const input = document.getElementById('renameFeedInput');
        
        input.value = this.state.feeds[index].title;
        if (!modal.open) modal.showModal();
        input.select();
    },

    confirmFeedRename() {
        const index = this.state.feedToRenameIndex;
        const newTitle = document.getElementById('renameFeedInput').value.trim();
        
        if (!newTitle) return;
        
        this.state.feeds[index].title = newTitle;
        this.saveFeeds();
        this.renderFeedList();
        
        if (this.state.filter === this.state.feeds[index].url) {
            document.getElementById('currentFeedTitle').innerText = newTitle;
        }
        
        this.showToast('Flux renommé');
        this.closeRenameFeedModal();
    },

    closeRenameFeedModal() {
        const modal = document.getElementById('renameFeedModal');
        if (modal.open) modal.close();
    },

    openModal() {
        this.updateCategoriesUI();
        const modal = document.getElementById('addModal');
        if (!modal.open) modal.showModal();
    },

    closeModal() {
        const modal = document.getElementById('addModal');
        if (modal.open) modal.close();
    },

    toggleSidebar() {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('overlay');
        if (sidebar.classList.contains('-translate-x-full')) {
            sidebar.classList.remove('-translate-x-full');
            overlay.classList.remove('hidden');
        } else {
            sidebar.classList.add('-translate-x-full');
            overlay.classList.add('hidden');
        }
    },

    isAppInstalled() {
        const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        let savedInstalled = false;
        try { savedInstalled = localStorage.getItem(this.STORAGE_KEY_INSTALLED) === '1'; } catch (e) {}
        return isStandalone || savedInstalled;
    },

    updateInstallBannerVisibility() {
        const banner = document.getElementById('installBanner');
        const backupSection = document.getElementById('sidebarBackupSection');
        if (!banner) return;

        if (this.isAppInstalled()) {
            banner.classList.add('translate-y-full');
            banner.classList.add('hidden');
            if (backupSection) backupSection.classList.remove('pb-28', 'sm:pb-24');
            return;
        }

        if (backupSection) backupSection.classList.add('pb-28', 'sm:pb-24');
        banner.classList.remove('hidden');
        setTimeout(() => banner.classList.remove('translate-y-full'), 50);
    },

    openInstallGuideModal() {
        const modal = document.getElementById('installGuideModal');
        if (modal && !modal.open) modal.showModal();
    },

    closeInstallGuideModal() {
        const modal = document.getElementById('installGuideModal');
        if (modal && modal.open) modal.close();
    },

    async installPWA() {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            console.log(`Réponse utilisateur: ${outcome}`);
            if (outcome === 'accepted') {
                try { localStorage.setItem(this.STORAGE_KEY_INSTALLED, '1'); } catch (e) {}
                deferredPrompt = null;
                this.updateInstallBannerVisibility();
            }
            return;
        }
        this.openInstallGuideModal();
    },

    showToast(msg, type = 'success') {
        const toast = document.getElementById('toast');
        const toastMsg = document.getElementById('toastMsg');
        toast.className = `fixed bottom-6 right-6 px-6 py-3 rounded-lg shadow-lg transform transition-transform duration-300 z-50 flex items-center gap-3 font-medium text-sm ${type === 'error' ? 'bg-red-600 text-white' : 'bg-slate-800 text-white'}`;
        toastMsg.innerText = msg;
        toast.classList.remove('translate-y-20');
        setTimeout(() => { toast.classList.add('translate-y-20'); }, 3000);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    app.init();
});