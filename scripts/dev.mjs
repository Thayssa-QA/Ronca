import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer as vite } from 'vite';
import handler from '../api/index.js';

const servidor = createServer((req, res) => handler(req, res));
const porta = Number(process.env.RONCA_API_PORT || 8080);
await new Promise((resolve) => servidor.listen(porta, '127.0.0.1', resolve));
process.env.RONCA_API_URL = `http://127.0.0.1:${porta}`;
try {
  const frontend = await vite({ root: fileURLToPath(new URL('../frontend/', import.meta.url)) });
  await frontend.listen();
  frontend.printUrls();
} catch (erro) {
  servidor.close();
  throw erro;
}
