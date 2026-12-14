import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': process.env.RONCA_API_URL || 'http://localhost:8080',
      '/swagger-ui': process.env.RONCA_API_URL || 'http://localhost:8080',
      '/v3/api-docs': process.env.RONCA_API_URL || 'http://localhost:8080',
    },
  },
});
