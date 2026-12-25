# Meditace

Klidná appka na meditace: https://w-bot-vv.github.io/90days/meditace/

- Soubory (MP3, M4A…) i historie jsou jen v telefonu (IndexedDB, `localStorage` klíč `meditace:v1`). Do repa žádná nahrávka nepatří.
- Filtr délky zařadí každou skladbu do nejbližší skupiny 5 / 10 / 15 / 20 min; delší než 22,5 min je jen ve „Vše“.
- Spotify a upozornění se zapínají v Knihovně, postup je v `NAVOD.md`.
- Při nové verzi zvyš číslo v `CACHE` v `sw.js`, při nové ikoně i `?v=`.
