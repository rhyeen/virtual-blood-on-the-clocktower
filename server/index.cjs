const { createReadStream, statSync } = require('node:fs');
const { createServer } = require('node:http');
const { extname, resolve, sep } = require('node:path');
const { createRooms } = require('./rooms.cjs');
const { fileRoomStore, postgresRoomStore } = require('./roomStore.cjs');

const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function createGameServer({ dataDir = process.env.CLOCKTOWER_DATA_DIR || resolve('.clocktower'), databaseUrl = process.env.DATABASE_URL, staticDir } = {}) {
  const store = databaseUrl ? postgresRoomStore(databaseUrl) : fileRoomStore(dataDir);
  const rooms = createRooms(store);
  const server = createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch {
      res.writeHead(400).end();
      return;
    }
    if (pathname === '/api/rooms' || pathname.startsWith('/api/rooms/')) {
      void rooms(req, res, pathname);
      return;
    }
    if (!staticDir || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end();
      return;
    }
    const root = resolve(staticDir);
    const page = pathname === '/' || /^\/game\/[\w-]{16}\/?$/.test(pathname);
    const file = resolve(root, page ? 'index.html' : `.${pathname}`);
    try {
      if (!file.startsWith(`${root}${sep}`) || !statSync(file).isFile()) throw new Error('Missing file');
      res.writeHead(200, { 'Content-Type': contentTypes[extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      if (req.method === 'HEAD') res.end();
      else createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch {
      res.writeHead(404).end('Page not found. Run npm run build before serving the app.');
    }
  });
  server.once('close', () => void store.close().catch(error => console.error('Unable to close the room database:', error.message)));
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createGameServer({ staticDir: resolve('build') });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  server.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log(`Clocktower is serving on port ${port}.`);
  });
}

module.exports = { createGameServer };
