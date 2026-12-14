# CSCA Quiz Platform application

This directory contains the React/Vite frontend, Express backend, Supabase migrations and supporting scripts for **https://csca.applyforchina.com**.

Start with the [handoff README](../README.md) for the source map, GitHub history, complete asset archive and local setup. See [DEPLOYMENT.md](DEPLOYMENT.md) for the actual DigitalOcean Droplet setup, database migration history, runtime configuration and remaining SMTP work.

Use the complete private source ZIP when building: the browsable GitHub tree may omit the thousands of binary papers, question crops and images. Node.js 22 is used by the Docker build. From this directory:

```bash
npm ci
cp .env.example .env
# Set the project's public SUPABASE_URL and SUPABASE_ANON_KEY locally.
npm run dev
```

Open `http://localhost:3000` and use an authorized Supabase account. Never commit `.env` or privileged database or AI credentials. The application uses a public Supabase key and the current student's session; a service-role key is only for an authorized one-off content import.
