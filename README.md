# KHAOS//FT2 — Monophonic AI Melody & Tracker

Application web **100 % locale (0 clé API)** style **FastTracker II × Futuriste Chaotic**, déployable sur **Mac** (`npm run dev`) et **Vercel**.

## Moteur Hybride Monophonique
- **Thèmes connus exacts** : Tetris, Stranger Things, Lettre à Élise, Bach Toccata, Axel F, Imperial March, Bella Ciao, Sandstorm, Daft Punk Aerodynamic, Popcorn, Marche Turque, Canon en Ré, Satie… adaptés en **monophonique strict** et transposables à la volée.
- **LLM local WebGPU (`@mlc-ai/web-llm`)** : `Qwen2.5 1.5B` / `Qwen2.5 3B` / `Llama 3.2 1B` tournant dans le navigateur (cache local, 0 clé API) pour tout prompt libre, morceau connu hors base, basse, voix ou variation.
- **Extracteur Monophonique `.MID` (Skyline)** : importe n'importe quel fichier `.mid` polyphonique et isole automatiquement la mélodie principale (1 note à la fois) + la basse.
- **Export** : `.MID` multi-pistes, `.CSV` tableur, vue Piano Roll & Tracker ASCII.

## Lancer en local (Mac)
```bash
npm install
npm run dev
```

## Déployer sur Vercel
```bash
npx vercel
```
