# RSS Reader / Agrégateur de Flux RSS

[English](#english) | [Français](#français)

---

<a name="english"></a>
## 🇬🇧 English

**RSS Reader** is a lightweight, fast, zero-backend **Progressive Web App (PWA)** for centralizing your news and RSS/Atom feeds without opaque algorithms or tracking. Everything runs locally in your browser.

### ✨ Features

- **Feed & Folder Management**: Add RSS/Atom feeds, organize them into custom folders/categories, and rename or delete feeds and folders at any time.
- **Automatic RSS Scanner**: Enter any website URL (e.g., `lemonde.fr`) and the built-in scanner automatically detects `<link type="application/rss+xml">` / `atom+xml` tags or probes common feed paths (`/feed`, `/rss`, `/rss.xml`, `/atom.xml`).
- **Google News Explorer**: Enter any topic or keyword to dynamically generate and subscribe to a tailored Google News RSS feed.
- **Read / Unread Tracking**: Articles are marked as read automatically when opened, or toggled manually, with a **"Mark all as read"** button for the active view.
- **Favorites**: Bookmark articles into a dedicated Favorites view, persisted locally.
- **Offline Support & Caching (PWA)**:
  - Installable on desktop and mobile via a dynamic Web App Manifest and Service Worker (`sw.js`).
  - Caches the app shell locally and stores up to **300 recent articles** in `localStorage` for offline reading.
- **JSON Backup & Restore**: Export your feeds, favorites, and read history to a dated JSON file (`rss_backup_YYYY-MM-DD.json`) and import it on any device.

### 🛠️ Tech Stack

- **HTML5 / CSS3 / Vanilla JavaScript (ES6+)** — no build step required.
- **Tailwind CSS** (via CDN) & **Lucide Icons** (via CDN).
- **Service Worker** (`sw.js`) for offline app-shell caching.
- **Public CORS / RSS Gateways**:
  - `api.rss2json.com` for parsing RSS/Atom feeds into JSON (with sequential fetching and a 1.5s delay between feeds to avoid `429` rate limits).
  - `api.allorigins.win` and `api.codetabs.com` as fallback proxies for the RSS website scanner.

### 🚀 Quick Start

> **Note:** Opening `index.html` directly via `file://` may restrict `localStorage` or Service Worker registration in some browsers. Serve the folder over HTTP/HTTPS instead.

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Gathea/rss-reader.git
   cd rss-reader
   ```
2. **Run a local server** (example with Python or Node):
   ```bash
   python -m http.server 8080
   ```
   Then open `http://localhost:8080` in your browser.
3. **Deploy**: Upload the files (`index.html`, `script.js`, `style.css`, `sw.js`) to any static host (GitHub Pages, Netlify, Apache, Nginx).
   - Optional Apache routing/HTTPS redirect and search-engine blocking rules are provided in `.htaccess.txt` and `robots.txt`.

### 📁 Project Structure

```text
├── index.html       # Main UI, modals, and PWA install banner
├── script.js        # Application logic, storage, proxies, scanner, PWA setup
├── style.css        # Custom styles, spinner animation, scrollbar utilities
├── sw.js            # Service Worker (app-shell cache + external CORS exclusion)
├── .htaccess.txt    # Optional Apache rewrite & noindex headers template
├── robots.txt       # Disallows search engine indexing
└── Versions/        # Historical HTML snapshots
```

### 🔒 Privacy

No personal data is collected or sent to any private backend. Feeds, favorites, read states, and cached articles are stored strictly in your browser's `localStorage`.

### 📚 Documentation

For detailed guides, architecture notes, deployment instructions, and troubleshooting, see the **[GitHub Wiki](https://github.com/Gathea/rss-reader/wiki)**.

---

<a name="français"></a>
## 🇫🇷 Français

**RSS Reader** est une **Progressive Web App (PWA)** légère, rapide et sans serveur, conçue pour centraliser votre veille informationnelle et vos flux RSS/Atom sans algorithme opaque ni pistage. Tout fonctionne localement dans votre navigateur.

### ✨ Fonctionnalités

- **Gestion des flux et dossiers** : Ajoutez des flux RSS/Atom, organisez-les dans des dossiers personnalisés, et renommez ou supprimez flux et dossiers à tout moment.
- **Scanner automatique de flux RSS** : Saisissez l'adresse d'un site web (ex. `lemonde.fr`) pour détecter automatiquement les balises RSS/Atom dans la page ou tester les chemins courants (`/feed`, `/rss`, `/rss.xml`, `/atom.xml`).
- **Explorateur Google Actualité** : Saisissez un sujet ou mot-clé pour générer et ajouter un flux Google News sur mesure.
- **Suivi Lu / Non lu** : Les articles sont marqués comme lus à l'ouverture (ou manuellement), avec un bouton **« Marquer tout lu »** pour la vue affichée.
- **Favoris** : Enregistrez vos articles préférés dans une section dédiée, conservée localement.
- **Mode hors-ligne & Cache (PWA)** :
  - Installable sur ordinateur et mobile grâce au Manifest PWA dynamique et au Service Worker (`sw.js`).
  - Met en cache l'interface et conserve jusqu'à **300 articles récents** dans le `localStorage` pour la consultation hors-ligne.
- **Sauvegarde & Restauration JSON** : Exportez vos flux, favoris et articles lus dans un fichier JSON daté (`rss_backup_YYYY-MM-DD.json`) et réimportez-le sur n'importe quel appareil.

### 🛠️ Stack Technique

- **HTML5 / CSS3 / JavaScript Vanilla (ES6+)** — aucune étape de compilation requise.
- **Tailwind CSS** (CDN) & **Lucide Icons** (CDN).
- **Service Worker** (`sw.js`) pour la mise en cache de l'application.
- **Passerelles CORS / RSS publiques** :
  - `api.rss2json.com` pour la conversion des flux RSS/Atom en JSON (avec requêtes séquentielles et pause de 1,5 s entre chaque flux pour éviter les erreurs `429`).
  - `api.allorigins.win` et `api.codetabs.com` comme proxys de repli pour le scanner de sites web.

### 🚀 Démarrage rapide

> **Remarque :** Ouvrir `index.html` directement en `file://` peut bloquer le `localStorage` ou le Service Worker selon les navigateurs. Il est recommandé d'utiliser un serveur HTTP/HTTPS.

1. **Cloner le dépôt** :
   ```bash
   git clone https://github.com/Gathea/rss-reader.git
   cd rss-reader
   ```
2. **Lancer un serveur local** (exemple avec Python) :
   ```bash
   python -m http.server 8080
   ```
   Puis ouvrez `http://localhost:8080` dans votre navigateur.
3. **Déploiement** : Déposez les fichiers (`index.html`, `script.js`, `style.css`, `sw.js`) sur n'importe quel hébergement statique (GitHub Pages, Netlify, Apache, Nginx).
   - Des modèles optionnels pour Apache (`.htaccess.txt`) et l'indexation (`robots.txt`) sont inclus.

### 📁 Structure du projet

```text
├── index.html       # Interface principale, modales et bannière d'installation PWA
├── script.js        # Logique applicative, stockage, proxys, scanner, configuration PWA
├── style.css        # Styles personnalisés, animation de chargement et utilitaires
├── sw.js            # Service Worker (cache local + exclusion CORS externe)
├── .htaccess.txt    # Modèle optionnel de redirection HTTPS et en-tête noindex Apache
├── robots.txt       # Désactive l'indexation par les moteurs de recherche
└── Versions/        # Archives des versions HTML précédentes
```

### 🔒 Confidentialité

Aucune donnée personnelle n'est collectée ni envoyée à un serveur tiers propriétaire. Vos flux, favoris, états de lecture et le cache d'articles restent exclusivement dans le `localStorage` de votre navigateur.

### 📚 Documentation

Pour les guides détaillés, l'architecture technique, le déploiement et le dépannage, consultez le **[Wiki GitHub](https://github.com/Gathea/rss-reader/wiki)**.
