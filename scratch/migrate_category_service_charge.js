const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, '../database/idukkiroots.sqlite');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    db.run("ALTER TABLE categories ADD COLUMN service_charge REAL DEFAULT 0", (err) => {
        if (err) {
            console.error("Column might already exist:", err.message);
        } else {
            console.log("Added service_charge column to categories");
        }
    });
});

db.close();
