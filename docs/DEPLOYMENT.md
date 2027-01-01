# Running Voxel World

Voxel World is a standalone client application. It does not require Supabase, Render, PostgreSQL, Docker, or an external API.

For local play or an Arena preview, run:

```bash
npm install
npm run dev
```

Vite listens on `0.0.0.0:5173`. For a production static build:

```bash
npm run build
npm start
```

`npm start` runs the included minimal static Node server on `0.0.0.0:5173`. Set `PORT=3001 npm start` to use port 3001 instead. It serves only `dist/`; all gameplay and saves remain in the browser, with no game API or database.
