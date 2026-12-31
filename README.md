# KHAOS//FT2 — Monophonic AI Melody & Tracker

Application web style **FastTracker II × Futuriste Chaotic** déployable sur **Mac** (`npm run dev`) et **Vercel**.

## Moteur IA (OpenRouter + Notation ABC)
- **OpenRouter API** : entre ta clé `sk-or-v1-...` dans **`API KEY`** (stockée uniquement dans `localStorage`, jamais envoyée ailleurs) et choisis ton modèle (`Claude Sonnet 4.5`, `Gemini 2.5 Pro / Flash`, `GPT-4o`, `DeepSeek` ou tout ID OpenRouter personnalisé).
- **Mode local Ollama / `llama.cpp`** inclus (ex. `ChatMusician` sur `http://localhost:11434/v1`).
- **Notation ABC native** : le modèle compose/transcrit en ABC strictement monophonique (mélodies connues, basse, contre-chant, variations), éditable directement dans `RAW → ABC`.
- **Thèmes connus 1-clic + Extracteur Mono `.MID` (Skyline)** : import de n'importe quel `.mid` réduit en monophonique, longueur `LEN` de **32 à 256 lignes**, export **`.MID`** et **`.CSV`**.

## Lancer en local (Mac)
```bash
npm install
npm run dev
```

*(Optionnel : tu peux aussi mettre `VITE_OPENROUTER_API_KEY=sk-or-v1-...` dans `.env.local`.)*
