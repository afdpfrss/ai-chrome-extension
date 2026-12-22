// 架空のサンプルページをポート 4320 で配信する。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = resolve(fileURLToPath(import.meta.url), '../../sample-site');
export function serve(port = 4320) {
  const server = createServer(async (req, res) => {
    const name = (req.url ?? '/').split('?')[0].replace(/^\/+/, '') || 'article.html';
    if (name.includes('..')) return res.writeHead(400).end();
    try {
      const body = await readFile(resolve(dir, name));
      res.writeHead(200, { 'Content-Type': extname(name) === '.html' ? 'text/html; charset=utf-8' : 'text/plain' }).end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve();
  console.log('http://localhost:4320/article.html');
}
