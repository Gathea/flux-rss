# Consignes pour l'agent (AGENTS.md)

## Règle obligatoire : Modern Web Guidance
- **À chaque demande de l'utilisateur**, consulter systématiquement le skill **`modern-web-guidance`** (`C:\Users\gathe.DESKTOP-2Q4AA6S\.gemini\config\plugins\modern-web-guidance-plugin\skills\modern-web-guidance\SKILL.md`) **avant** de proposer une solution ou de modifier du code HTML, CSS, JavaScript ou PWA.
- Vérifier notamment l'accessibilité (taille des cibles tactiles ≥ 44×44 px sur tactile, contrastes, `aria-label`, `<dialog>` natif), la sécurité (sanitisation HTML sans `innerHTML` sur du contenu non fiable, `rel="noopener noreferrer"`), et la compatibilité mobile/tactile (ne jamais cacher d'actions essentielles derrière `:hover`).

## Conventions du projet
- **Proxy RSS** : utiliser `./proxy.php` (hébergement PHP o2switch) avec parseur XML natif (`DOMParser`).
- **PWA** : maintenir [manifest.json](manifest.json) et incrémenter `CACHE_NAME` dans [sw.js](sw.js) lors des modifications front-end.
- **Archives** : tenir à jour [Versions/flux-rss-16.html](Versions/flux-rss-16.html) lorsque `index.html` évolue.
