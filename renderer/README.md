# D Menu drawing service

Draws logos and menu cards as PNG, JPG or PDF without anyone having the website open. It shows the studio's own
designs (`frontend/render.html`) in a hidden Chrome, so the pictures match the website. Nothing to install: it needs
Node 22 or newer and Chrome, Edge or Chromium.

    cd frontend && npm run build        # once, and after every design change
    cd ../renderer
    RENDER_SECRET=<a long password> node server.mjs

| Setting | Meaning |
|---|---|
| `RENDER_SECRET` | Password shared with the main server. Required, at least 16 characters |
| `PORT`, `HOST` | Default `8090` and `127.0.0.1` (this computer only) |
| `CHROME_PATH` | Chrome's location, when it isn't in the usual place |
| `CHROME_NO_SANDBOX=1` | Only for containers where Chrome can't start otherwise |

`POST /render` with `Authorization: Bearer <RENDER_SECRET>` and a design (see `design.mjs` for every field):

    { "type": "logo", "format": "png", "size": 1024,
      "brand": { "name": "Raju's Hotel", "tagline": "", "primaryColor": "#dc2626", "bgColor": "#fbf8f1", "accentColor": "#1c1917", "icon": "chefhat" },
      "logo": { "style": 4, "variant": 0 } }

A menu card uses `"type": "menucard"` and adds `"menu": { "template", "currency", "categories", "shop" }`.

Tests: `npm test` (draws real pictures, needs internet for the fonts).

## On Render (free plan works)

`renderer/Dockerfile` brings Chromium, so nothing else is needed:

1. Render: **New → Web Service**, the same GitHub repository, branch `main`
2. Language **Docker**, Dockerfile path `renderer/Dockerfile`, Docker build context `.` (root directory left empty), instance **Free**
3. Environment: `RENDER_SECRET` = a long random password (at least 16 characters). Don't share it
4. When it is live, copy its address. In the **restaurant-studio** service add `RENDER_URL` = that address and the same `RENDER_SECRET`

The free plan sleeps after about 15 minutes without use, so the first drawing after a break can take about a minute.
