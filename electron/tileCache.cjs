// Keeps every OpenStreetMap tile the app has shown, so maps of places already seen still work
// without internet. Tiles always come from the network first, as OSM's tile policy expects; the
// copy on disk is used only when the network fails. Only tiles the user viewed are kept: bulk
// downloading is against that policy.
const { net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const TILE_URL = /^https:\/\/[abc]\.tile\.openstreetmap\.org\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/;
const MAX_BYTES = 200 * 1024 * 1024;

function tilePath(folder, match) {
  const [, zoom, x, y] = match;
  return path.join(folder, zoom, x, `${y}.png`);
}

async function saveTile(file, body) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file, body);
}

/** Delete the oldest tiles until the folder is under MAX_BYTES. */
async function trimTiles(folder) {
  const files = [];
  async function walk(directory) {
    for (const entry of await fs.promises.readdir(directory, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(full);
      else {
        const stats = await fs.promises.stat(full);
        files.push({ full, size: stats.size, time: stats.mtimeMs });
      }
    }
  }
  await walk(folder);
  let total = files.reduce((sum, file) => sum + file.size, 0);
  files.sort((a, b) => a.time - b.time);
  for (const file of files) {
    if (total <= MAX_BYTES) break;
    await fs.promises.unlink(file.full).catch(() => {});
    total -= file.size;
  }
}

function offlineTile(file) {
  if (!fs.existsSync(file)) return new Response('Mapa sin conexión', { status: 504 });
  return new Response(fs.readFileSync(file), {
    headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' },
  });
}

/** Route https requests through here: tiles get the disk fallback, anything else passes through. */
function enableTileCache(session, folder) {
  void trimTiles(folder);
  session.protocol.handle('https', async (request) => {
    const match = TILE_URL.exec(request.url);
    if (!match) return net.fetch(request, { bypassCustomProtocolHandlers: true });
    const file = tilePath(folder, match);
    try {
      const response = await net.fetch(request, { bypassCustomProtocolHandlers: true });
      if (!response.ok) return fs.existsSync(file) ? offlineTile(file) : response;
      const body = Buffer.from(await response.arrayBuffer());
      void saveTile(file, body).catch(() => {});
      return new Response(body, { status: response.status, headers: response.headers });
    } catch {
      return offlineTile(file);
    }
  });
}

module.exports = { enableTileCache };
