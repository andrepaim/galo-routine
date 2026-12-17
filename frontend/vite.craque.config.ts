import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { fontLicenses } from './font-licenses';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  root: path('craque/'),
  mode: 'craque',
  base: './',
  publicDir: false,
  plugins: [react(), fontLicenses(), {
    // Browser development mirrors the local Android WebView feed routes.
    name: 'craque-team-feeds',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const [, kind, team] = /^\/(schedules|news)\/(atletico|cruzeiro|flamengo|corinthians|palmeiras)\.json$/.exec(req.url ?? '') ?? [];
        if (!team || req.method !== 'GET') return next();
        const slug = team === 'atletico' ? 'atletico-mg' : team;
        try {
          const url = kind === 'news' ? 'https://ge.globo.com/rss/ge/futebol/times/' + slug + '/'
            : 'https://ge.globo.com/futebol/times/' + slug + '/agenda-de-jogos-do-' + slug + '/';
          const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12000) });
          if (!response.ok) throw Error();
          const body = await response.text();
          if (body.length > 3000000) throw Error();
          if (kind === 'news') {
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify(body));
          }
          const json = /^\s*scheduleTeam:\s*(\{.*\}),?$/m.exec(body)?.[1];
          const events = JSON.parse(json ?? '').teamAgenda.future;
          if (!Array.isArray(events)) throw Error();
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(events));
        } catch {
          res.writeHead(503).end();
        }
      });
    },
  }],
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: [path('src/{craque,official}/**/*.{ts,tsx}')],
          theme: { extend: {
            colors: {
              pitch: 'var(--canvas)', surface: 'var(--panel)', raised: 'var(--raised)',
              chalk: { DEFAULT: '#fafafa', ink: '#343434', track: '#dedede' },
              ash: 'var(--muted)', mist: 'var(--muted)', danger: '#ff9187',
              gold: { DEFAULT: '#ffcb48', edge: '#bd8622', ink: '#141414', soft: '#ffda80', 'soft-border': '#c5a15a' },
              secondary: { DEFAULT: 'var(--raised)', edge: 'var(--canvas)' },
            },
            fontFamily: {
              display: ['Nunito Variable', 'system-ui', 'sans-serif'],
              score: ['Barlow Condensed', 'sans-serif'],
            },
          } },
        }),
        autoprefixer(),
      ],
    },
  },
  build: {
    outDir: path('dist-craque/'),
    emptyOutDir: true,
    target: 'es2022',
    license: { fileName: 'licenses/third-party.md' },
  },
});
