const { getDb } = require('./src/db/db');

async function migrate() {
    const db = await getDb();
    console.log("Starting reviews schema update...");
    
    await db.exec('PRAGMA foreign_keys=off;');
    await db.exec('BEGIN TRANSACTION;');
    
    try {
        await db.exec('DROP TABLE IF EXISTS reviews;');
        
        await db.exec(`
            CREATE TABLE reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER NOT NULL,
                user_name TEXT NOT NULL,
                rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
                comment TEXT,
                status TEXT DEFAULT 'APPROVED' CHECK(status IN ('APPROVED', 'HIDDEN')),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
            );
        `);
        
        await db.exec('COMMIT;');
        console.log("Migration successful.");
    } catch (e) {
        await db.exec('ROLLBACK;');
        console.error("Migration failed", e);
    }
    
    await db.exec('PRAGMA foreign_keys=on;');
}

migrate();
