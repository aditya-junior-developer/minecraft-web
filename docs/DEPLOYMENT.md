# Vercel frontend + Render game authority

This repository can serve the React frontend and the Node.js authority from one origin. The deployed Vercel project is currently a static Vite frontend, so a separate Render Web Service is required for `/api/*` and the long-lived `/ws` WebSocket.

## Persistence requirement

The current authority stores its real PostgreSQL data in PGlite under `DATA_DIR`. Render's free web services have an ephemeral filesystem and spin down after inactivity. A persistent disk requires a **paid Render service plan**; see [Render persistent disks](https://render.com/docs/disks). Do not choose a free-only setup if saves must survive restarts. This document does not enable billing or create a paid resource.

Render Web Services support public WebSockets and bind the app to `0.0.0.0` and the port supplied in `PORT`; see [Render WebSockets](https://render.com/docs/websocket) and [Render web services](https://render.com/docs/web-services).

## 1. Create the Render Web Service

1. Open the [Render dashboard](https://dashboard.render.com/) and choose **New → Web Service**.
2. Connect GitHub if asked, then select `aditya-junior-developer/minecraft-web`.
3. Choose `main` for production after this change is merged, or `arena/224238e0-minecraft-web` for a private preview of this change. Leave **Root Directory** blank.
4. Set **Runtime** to **Node**.
5. Set **Build Command** to:

   ```text
   npm ci --include=dev && npm run build
   ```

6. Set **Start Command** to:

   ```text
   npm start
   ```

7. Choose a paid plan that supports persistent disks. Do not choose Free for a persistent-save deployment.
8. Under **Advanced → Environment Variables**, add:

   | Key | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `DATA_DIR` | `/var/data` |
   | `CORS_ORIGINS` | `https://minecraft-web-pearl.vercel.app` |

   Add any additional frontend origins as comma-separated entries, for example a preview Vercel origin. Do not add `*`; credentialed CORS requires an explicit origin allowlist. `PORT` is supplied by Render (normally `10000`), so it does not need to be set manually.

9. Under **Advanced → Disk → Add disk**, set **Mount Path** to `/var/data` and choose a disk size (1 GB is a reasonable starting point for this checkpoint). This requires the paid plan selected above. Render attaches a disk to one service instance and redeploys may cause brief downtime.
10. Set **Health Check Path** to `/api/health`, then deploy the service.

## 2. Verify the Render authority

Replace `<render-service>` with the name shown in the Render dashboard. The service URL will be `https://<render-service>.onrender.com`.

```bash
curl -i https://<render-service>.onrender.com/api/health
curl -i https://<render-service>.onrender.com/api/session
```

`/api/health` must return JSON containing `"ok":true`; `/api/session` must return JSON containing a `player` and `world`, not the Vercel HTML page. Do not paste session cookies or other credentials into chat or logs.

## 3. Connect the Vercel frontend

1. Open the Vercel project **minecraft-web** and go to **Settings → Environment Variables**.
2. Add the following **Production** variable (and Preview/Development variables if those environments will also be used):

   ```text
   VITE_SERVER_URL=https://<render-service>.onrender.com
   ```

   Use only the backend origin: no `/api`, `/ws`, trailing path, or query string. This is a public build-time URL, not a secret.
3. Redeploy the Vercel production frontend after adding the variable. Vite embeds this value in the browser bundle; changing only the Render environment will not update it.
4. Confirm that Render's `CORS_ORIGINS` contains the exact Vercel origin used by the browser, including a custom domain if one is configured.
5. Hard-refresh `https://minecraft-web-pearl.vercel.app`, open a world, and verify that the browser network panel shows JSON from the Render `/api/session` endpoint and a `wss://<render-service>.onrender.com/ws` connection. Then test movement, block editing, crafting, saving, and a Render restart.

Cross-origin session cookies require HTTPS. The server emits `SameSite=None; Secure` for an allowlisted cross-site HTTPS session; same-origin local/development play continues to use the existing cookie behavior.

## Supabase boundary

This checkpoint still uses PGlite for the authority; it does **not** claim a live Supabase connection. Before using Supabase in production, identify the dedicated project and add its server-only service-role credential in Render's secret environment settings. Never put that credential in the React bundle, Git, `.env.example`, or chat. Do not apply the migrations to either unrelated connected Supabase project without explicit authorization.
