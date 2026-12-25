import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export default defineConfig({
  plugins: [{
    name: 'ronca-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const codigo = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const arquivos = ['/index.html', '/manifest.webmanifest', '/assets/oficina.webp',
        '/icons/ronca-192.png', '/icons/ronca-512.png', '/icons/apple-touch-icon.png',
        ...Object.keys(bundle).filter((nome) => /\.(js|css)$/.test(nome)).sort().map((nome) => '/' + nome)];
      const html = readFileSync(new URL('./index.html', import.meta.url));
      const versao = createHash('sha256').update(codigo).update(html).update(JSON.stringify(arquivos)).digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: codigo
        .replace('__VERSAO__', JSON.stringify(versao)).replace('__ARQUIVOS__', JSON.stringify(arquivos)) });
    },
  }],
  build: {
    rollupOptions: {
      output: {
        // Os leitores procuram esses arquivos pelo nome fixo na pasta do modelo.
        assetFileNames: ({ names }) => names.some((nome) => /\.(traineddata\.gz|wasm)$/.test(nome))
          ? 'assets/leitores/[name][extname]' : 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': process.env.RONCA_API_URL || 'http://localhost:8080',
      '/swagger-ui': process.env.RONCA_API_URL || 'http://localhost:8080',
      '/v3/api-docs': process.env.RONCA_API_URL || 'http://localhost:8080',
    },
  },
});
