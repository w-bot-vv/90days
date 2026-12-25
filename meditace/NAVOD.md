# Nastavení appky Meditace

## 1. Na plochu
1. Otevři https://w-bot-vv.github.io/90days/meditace/ **v Safari**.
2. Sdílet → **Přidat na plochu**. Dál používej jen tuhle ikonu.
3. **Nahrát meditace** → vyber soubory → u každého zvol Vedená / Jen hudba.

## 2. Spotify (volitelné, asi 5 minut)
Potřebuješ Spotify Premium.
1. Na https://developer.spotify.com/dashboard se přihlas a dej **Create app**.
2. **Redirect URI:** `https://w-bot-vv.github.io/90days/meditace/` (přesně, i s lomítkem na konci). API: **Web API**.
3. Zkopíruj **Client ID**. Client Secret nepotřebuješ a nikam ho nevkládej.
4. V appce Knihovna → **Spotify** → vlož Client ID → **Přihlásit**.
5. U playlistů vyber Vedené / Jen hudba → **Uložit a načíst**.

Playlisty vytvořené přímo Spotify přes jejich rozhraní načíst nejdou. Skladby z nich si přidej do vlastního playlistu.
Když Spotify vrátí chybu 403, přidej si v dashboardu svůj účet do **User Management**.
Skladba se pouští v aplikaci Spotify. Po návratu se appka zeptá, jestli meditaci započítat.

## 3. Upozornění (asi 5 minut, zdarma)
Přijde 20. den, čtyři dny před koncem a poslední den měsíce, vždy jen když cíl není splněný.
1. V Cloudflare otevři **Workers KV** → **Create instance** → název `meditace` → **Create**.
2. **Workers & Pages** → vytvoř nový Worker (Hello World) s názvem `meditace` → **Deploy**. Worker od Garminu nech být.
3. **Edit code** → smaž obsah, vlož celý `push/worker.js` → **Deploy**.
4. U Workeru záložka **Bindings** → **Add binding** → **KV namespace** → Variable name `DB`, vyber `meditace` → **Add binding**.
5. **Settings** → **Triggers** → **Cron Triggers** → přidej `0 17 * * *`.
6. V appce **spuštěné z plochy**: Knihovna → **Upozornění** → vlož adresu Workeru (`https://meditace.….workers.dev`) → **Zapnout** → **Poslat zkušební**.
