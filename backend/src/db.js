const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'db.json');
const EMPTY = { users: [], parts: [], requests: [], reservations: [], ratings: [], searches: [] };

let state = loadState();

function loadState() {
  if (fs.existsSync(DATA_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch {
      console.warn('db.json unreadable, starting fresh');
    }
  }
  return structuredClone(EMPTY);
}

function save() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
}

function nextId(prefix) {
  const n = state.seq = (state.seq || 0) + 1;
  return `${prefix}_${n}`;
}

module.exports = { state, save, nextId };
