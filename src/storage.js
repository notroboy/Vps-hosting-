// Thin wrapper around localStorage. Stores world seed, edit deltas (NOT full
// chunks — generation is deterministic so we only need overrides), and the
// player's last position + look angles.

export class Storage {
  constructor(key) { this.key = key; }

  load() {
    try { return JSON.parse(localStorage.getItem(this.key) || 'null'); }
    catch { return null; }
  }

  save(data) {
    try { localStorage.setItem(this.key, JSON.stringify(data)); }
    catch (e) { console.warn('save failed', e); }
  }

  clear() { localStorage.removeItem(this.key); }
}
