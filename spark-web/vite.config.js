import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const source = relative => fileURLToPath(new URL(relative, import.meta.url));
export default defineConfig({
  server: {
    fs: {
      allow: [
        source('./'),
        source('../android/app/src/main/res/drawable-nodpi/matchday_stripes.webp'),
        source('../android/spark/src/main/res/drawable-nodpi/spark_google_g.png'),
        source('../frontend/public/atletico-badge.svg')
      ]
    }
  }
});
