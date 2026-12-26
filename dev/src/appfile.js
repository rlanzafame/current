// App files: route files, wind files and later others. Every file has the same envelope and the same metadata,
// so any page can show, edit and save it the same way (design note: research/FILES.md):
//   {format: 'bay-delta-<kind>', version, meta: {name, description, notes, created, modified}, ...body}
// Files the user saves live in this browser (localStorage) and can be downloaded or opened from disk.
// Library files ship with the app in data/ and are read-only; saving one makes a copy of your own.

export function newMeta(name = 'Untitled') {
  const now = new Date().toISOString();
  return {name, description: '', notes: '', created: now, modified: now};
}
// make sure a file read from anywhere has a complete meta block (older files had none)
export function withMeta(file, fallbackName = 'Untitled') {
  const m = Object.assign(newMeta(fallbackName), file.meta || {});
  if (!file.meta && file.saved) m.created = m.modified = file.saved;
  return {...file, meta: m};
}
export const touch = meta => ({...meta, modified: new Date().toISOString()});

// ---------- the user's own files, kept in this browser ----------
const KEY = kind => 'bay-delta-files-' + kind;
export const store = {
  list(kind) { try { return JSON.parse(localStorage.getItem(KEY(kind)) || '{}'); } catch { return {}; } },
  get(kind, id) { return this.list(kind)[id] || null; },
  put(kind, id, file) { const all = this.list(kind); all[id] = file; localStorage.setItem(KEY(kind), JSON.stringify(all)); return id; },
  remove(kind, id) { const all = this.list(kind); delete all[id]; localStorage.setItem(KEY(kind), JSON.stringify(all)); }
};
export const newId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const slug = s => (s || 'file').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'file';

export function download(filename, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2) + '\n'], {type: 'application/json'}));
  a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function pickFile() {
  return new Promise((resolve, reject) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => { try { resolve(i.files[0] ? JSON.parse(await i.files[0].text()) : null); } catch (e) { reject(e); } };
    i.click();
  });
}

// ---------- metadata dialog: name, description, notes (tags later) ----------
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
export function metaDialog(meta, {title = 'File details', action = 'Save', readOnly = false, extra = ''} = {}) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'meta-dialog';
    d.innerHTML = `<form method="dialog">
      <h3 style="margin:0 0 8px">${esc(title)}</h3>
      <label>Name<br><input name="name" value="${esc(meta.name)}" required ${readOnly ? 'readonly' : ''} style="width:100%"></label>
      <label>Description<br><input name="description" value="${esc(meta.description)}" ${readOnly ? 'readonly' : ''} style="width:100%" placeholder="One line: what this is"></label>
      <label>Notes<br><textarea name="notes" rows="4" ${readOnly ? 'readonly' : ''} style="width:100%" placeholder="Anything worth remembering: conditions, sources, what to check">${esc(meta.notes)}</textarea></label>
      <p style="font-size:12px;color:#667;margin:6px 0">Created ${esc((meta.created || '').slice(0, 16).replace('T', ' '))} · changed ${esc((meta.modified || '').slice(0, 16).replace('T', ' '))}${extra ? '<br>' + extra : ''}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button value="cancel" formnovalidate>${readOnly ? 'Close' : 'Cancel'}</button>${readOnly ? '' : `<button value="ok" class="pri">${esc(action)}</button>`}</div>
    </form>`;
    document.body.append(d);
    d.addEventListener('close', () => {
      const f = d.querySelector('form'), ok = d.returnValue === 'ok';
      const out = ok ? {...meta, name: f.name.value.trim() || meta.name, description: f.description.value.trim(), notes: f.notes.value.trim()} : null;
      d.remove(); resolve(out);
    });
    d.showModal();
  });
}

// ---------- save status: a small badge that says whether the current file has unsaved changes ----------
// pin (optional): a second, small element kept in view (e.g. fixed in a corner) that shows only while there are unsaved changes
export class SaveStatus {
  constructor(el, {pin = null} = {}) { this.el = el; this.pin = pin; this.state = 'new'; this.name = ''; this.where = ''; this.render(); }
  saved(name, where = 'this browser') { this.state = 'saved'; this.name = name; this.where = where; this.render(); }
  opened(name, where) { this.state = 'saved'; this.name = name; this.where = where; this.render(); }
  dirty() { if (this.state !== 'dirty') { this.state = this.state === 'new' ? 'new-dirty' : 'dirty'; this.render(); } }
  get unsaved() { return this.state === 'dirty' || this.state === 'new-dirty'; }
  render() {
    const t = {
      new: ['○', 'Not saved yet', 'Nothing changed yet'],
      'new-dirty': ['●', 'Not saved yet', 'Changes are not saved in any file'],
      saved: ['✓', `Saved: ${this.name}`, `Saved in ${this.where}`],
      dirty: ['●', `Unsaved changes: ${this.name}`, `Changed since it was saved in ${this.where}`]
    }[this.state];
    this.el.className = 'save-status ' + this.state;
    this.el.innerHTML = `<span aria-hidden="true">${t[0]}</span> ${esc(t[1])}`;
    this.el.title = t[2];
    if (this.pin) { this.pin.hidden = !this.unsaved; this.pin.title = t[2]; }
  }
}
