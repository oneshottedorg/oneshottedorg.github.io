// Import/export and storage helpers for Paint Studio.
// Every function resolves null/false on failure instead of throwing (private mode, quota, no APIs).

const DB_NAME = 'paint-studio';
const DB_VERSION = 1;
const STORE = 'projects';
const AUTOSAVE_KEY = 'autosave';
const PREFS_KEY = 'ps.prefs';

// ---------- canvas / blob helpers ----------

function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const meta = dataUrl.slice(5, comma); // strip "data:"
  const type = meta.split(';')[0] || 'application/octet-stream';
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

function toBlobSafe(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      if (!canvas || typeof canvas.toBlob !== 'function') return resolve(null);
      canvas.toBlob((blob) => resolve(blob || null), type, quality);
    } catch {
      resolve(null);
    }
  });
}

/** Export a canvas as a downloaded file. Returns true on success, false otherwise. */
export async function exportImage(canvas, { type = 'image/png', quality = 0.92, filename = 'painting.png' } = {}) {
  try {
    if (!canvas || typeof document === 'undefined') return false;

    let href = null;
    let objectUrl = null;
    const blob = await toBlobSafe(canvas, type, quality);
    if (blob) {
      objectUrl = URL.createObjectURL(blob);
      href = objectUrl;
    } else {
      href = canvas.toDataURL(type, quality);
    }

    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();

    if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    return true;
  } catch {
    return false;
  }
}

/** Canvas to PNG Blob. Falls back to toDataURL when toBlob is unavailable or returns null. */
export async function canvasToBlob(canvas) {
  try {
    if (!canvas) return null;
    const blob = await toBlobSafe(canvas, 'image/png');
    if (blob) return blob;
    return dataUrlToBlob(canvas.toDataURL('image/png'));
  } catch {
    return null;
  }
}

/** Blob to a drawable: ImageBitmap when available, otherwise an HTMLImageElement. Null on failure. */
export async function blobToImage(blob) {
  try {
    if (!blob) return null;
    if (typeof createImageBitmap === 'function') return await createImageBitmap(blob);
    if (typeof Image === 'undefined' || typeof URL === 'undefined') return null;
    const url = URL.createObjectURL(blob);
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  } catch {
    return null;
  }
}

// ---------- IndexedDB (promisified) ----------

function openDb() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) return reject(new Error('no indexedDB'));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('open failed'));
      req.onblocked = () => reject(new Error('open blocked'));
    } catch (err) {
      reject(err);
    }
  });
}

// Runs one request inside one transaction; resolves with the request result after commit.
function idbRun(mode, makeRequest) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(STORE, mode);
    } catch (err) {
      db.close();
      return reject(err);
    }
    let result;
    try {
      const req = makeRequest(tx.objectStore(STORE));
      req.onsuccess = () => { result = req.result; };
    } catch (err) {
      db.close();
      return reject(err);
    }
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('tx error')); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('tx aborted')); };
  }));
}

/** Save the project (autosave slot). Returns true on success, false otherwise. */
export async function saveProject(project) {
  try {
    if (!project) return false;
    await idbRun('readwrite', (store) => store.put(project, AUTOSAVE_KEY));
    return true;
  } catch {
    return false;
  }
}

/** Load the autosaved project, or null. */
export async function loadProject() {
  try {
    const value = await idbRun('readonly', (store) => store.get(AUTOSAVE_KEY));
    return value || null;
  } catch {
    return null;
  }
}

/** Delete the autosaved project. Returns true on success, false otherwise. */
export async function clearProject() {
  try {
    await idbRun('readwrite', (store) => store.delete(AUTOSAVE_KEY));
    return true;
  } catch {
    return false;
  }
}

// ---------- localStorage prefs ----------

/** Read preferences object from localStorage. Returns {} on any failure. */
export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

/** Write preferences object to localStorage. Returns true on success, false otherwise. */
export function savePrefs(obj) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(obj || {}));
    return true;
  } catch {
    return false;
  }
}
