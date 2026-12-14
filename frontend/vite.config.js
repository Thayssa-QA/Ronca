import { defineConfig } from 'vite';

export default defineConfig({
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
