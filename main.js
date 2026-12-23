// main.js — the "back end" of WeeSearch.
//
// An Electron app has two parts:
//   1. This file (the main process). It opens the window and is the only part
//      allowed to touch your computer: files, folders, downloads.
//   2. index.html (the window). That is the WeeSearch you see. It can't touch
//      your computer directly. It asks this file through preload.js.
//
// Where your things are saved:  Documents/WeeSearch
//   library/  one small .json file per paper (your highlights and notes)
//   files/    the papers themselves (PDFs, and articles/Word files as .html)

const { app, BrowserWindow, protocol, ipcMain, dialog, shell, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs/promises');

const APP_DIR = __dirname; // where index.html and node_modules are
let DATA_DIR, LIB_DIR, FILE_DIR; // set once the app is ready

// ---------------------------------------------------------------------------
// 1. A private web address for the app: app://weesearch/index.html
//    Loading from our own address (instead of file://) lets the PDF reader
//    and other libraries load properly, and stops pages from reading other files.
// ---------------------------------------------------------------------------
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.map': 'application/json', '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream', '.ttf': 'font/ttf'
};

async function serveAppFile(request) {
  const url = new URL(request.url);
  const file = path.normalize(path.join(APP_DIR, decodeURIComponent(url.pathname)));
  // Only files inside the app folder can be served.
  if (!file.startsWith(APP_DIR + path.sep)) return new Response('Not allowed', { status: 403 });
  try {
    const body = await fs.readFile(file);
    return new Response(body, { headers: { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

// ---------------------------------------------------------------------------
// 2. Small helpers for saving
// ---------------------------------------------------------------------------
const safeKey = (k) => /^[\w.-]{1,120}$/.test(String(k)) ? String(k) : null;   // e.g. "p-abc123" or "links"
const safeId = (id) => /^[\w-]{1,80}$/.test(String(id)) ? String(id) : null;

// Write to a temporary file first, then rename. If the PC turns off mid-save,
// the old file is still whole.
async function writeSafe(file, data) {
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}

const extFor = (type) => (String(type).includes('pdf') ? '.pdf' : '.html');

async function findFile(id) {
  for (const ext of ['.pdf', '.html']) {
    const f = path.join(FILE_DIR, id + ext);
    try { await fs.access(f); return f; } catch { /* try the next one */ }
  }
  return null;
}

// Turn a paper name into a safe file name (no slashes or odd characters).
const safeName = (n) => path.basename(String(n || 'note.md')).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 140) || 'note.md';

// ---------------------------------------------------------------------------
// 3. What the window is allowed to ask for (see preload.js)
// ---------------------------------------------------------------------------
function registerHandlers() {
  // Read every saved paper and the links file.
  ipcMain.handle('load-all', async () => {
    const out = [];
    for (const name of await fs.readdir(LIB_DIR)) {
      if (!name.endsWith('.json')) continue;
      try { out.push(JSON.parse(await fs.readFile(path.join(LIB_DIR, name), 'utf8'))); }
      catch { console.warn('Skipped a damaged file:', name); }
    }
    return out;
  });

  // Save (or delete, when obj is null) one paper's notes.
  ipcMain.handle('save', async (_e, key, obj) => {
    const k = safeKey(key); if (!k) throw new Error('Bad name');
    const file = path.join(LIB_DIR, k + '.json');
    if (obj === null) { await fs.rm(file, { force: true }); return true; }
    await writeSafe(file, JSON.stringify(obj, null, 1));
    return true;
  });

  // The paper files themselves.
  ipcMain.handle('put-file', async (_e, id, type, bytes) => {
    const i = safeId(id); if (!i) throw new Error('Bad id');
    await writeSafe(path.join(FILE_DIR, i + extFor(type)), Buffer.from(bytes));
    return true;
  });
  ipcMain.handle('get-file', async (_e, id) => {
    const i = safeId(id); if (!i) return null;
    const f = await findFile(i);
    return f ? new Uint8Array(await fs.readFile(f)) : null;
  });
  ipcMain.handle('drop-file', async (_e, id) => {
    const i = safeId(id); if (!i) return false;
    const f = await findFile(i);
    if (f) await shell.trashItem(f).catch(() => fs.rm(f, { force: true })); // goes to the Recycle Bin
    return true;
  });

  // Download a web page or PDF for "+ Add → Article link".
  ipcMain.handle('fetch', async (_e, url, as) => {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only web links can be downloaded');
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 40000);
    try {
      const res = await net.fetch(u.href, {
        signal: stop.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', 'Accept-Language': 'en' }
      });
      if (!res.ok) throw new Error('The website answered ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 60 * 1024 * 1024) throw new Error('That download is too big');
      return as === 'base64' ? buf.toString('base64') : new Uint8Array(buf);
    } finally { clearTimeout(timer); }
  });

  // Export: ask where to save, then save.
  ipcMain.handle('save-as', async (e, name, data) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safeName(name)) });
    if (r.canceled || !r.filePath) return false;
    await fs.writeFile(r.filePath, typeof data === 'string' ? data : Buffer.from(data));
    return true;
  });

  // Obsidian vault: pick the folder once, then write notes into <vault>/WeeSearch
  ipcMain.handle('pick-folder', async (e, title) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: String(title || 'Choose a folder'), properties: ['openDirectory'] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  ipcMain.handle('write-vault', async (_e, vault, files) => {
    const st = await fs.stat(String(vault)).catch(() => null);
    if (!st || !st.isDirectory()) throw new Error('That vault folder was not found. Choose it again.');
    const dir = path.join(String(vault), 'WeeSearch');
    await fs.mkdir(dir, { recursive: true });
    let n = 0;
    for (const f of Array.isArray(files) ? files : []) {
      await fs.writeFile(path.join(dir, safeName(f.name)), String(f.text), 'utf8');
      n++;
    }
    return n;
  });

  ipcMain.handle('open-data-folder', () => shell.openPath(DATA_DIR));
}

// ---------------------------------------------------------------------------
// 4. The window
// ---------------------------------------------------------------------------
function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 720, minHeight: 500,
    title: 'WeeSearch!', backgroundColor: '#d3baab',
    icon: path.join(APP_DIR, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true, // the page can't reach Node.js directly
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Links (for example "Original page" in an article) open in your normal browser,
  // never inside WeeSearch.
  const openOutside = (url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://weesearch/')) { e.preventDefault(); openOutside(url); }
  });

  win.loadURL('app://weesearch/index.html');
}

// Only one WeeSearch window at a time (two would save over each other).
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });

  app.whenReady().then(async () => {
    DATA_DIR = path.join(app.getPath('documents'), 'WeeSearch');
    LIB_DIR = path.join(DATA_DIR, 'library');
    FILE_DIR = path.join(DATA_DIR, 'files');
    await fs.mkdir(LIB_DIR, { recursive: true });
    await fs.mkdir(FILE_DIR, { recursive: true });

    protocol.handle('app', serveAppFile);
    registerHandlers();
    Menu.setApplicationMenu(null); // no File/Edit menu bar; the app has its own buttons
    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}
