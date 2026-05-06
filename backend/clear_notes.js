const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

let clearedCount = 0;
if (db.documents && Array.isArray(db.documents)) {
  db.documents.forEach(doc => {
    if (doc.aiNote) {
      delete doc.aiNote;
      delete doc.aiNoteSource;
      delete doc.aiNoteUpdatedAt;
      clearedCount++;
    }
  });
}

fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
console.log(`Cleared cached AI notes for ${clearedCount} documents.`);
