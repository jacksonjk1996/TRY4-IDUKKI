const { getDb } = require('./src/db/db');

async function migratePayments() {
    const db = await getDb();
    console.log("Starting payments schema fix...");
    
    await db.exec('PRAGMA foreign_keys=off;');
    await db.exec('BEGIN TRANSACTION;');
    
    try {
        await db.exec('ALTER TABLE payments RENAME TO payments_old;');
        
        await db.exec(`
            CREATE TABLE payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER NOT NULL,
                utr_number TEXT,
                proof_image_url TEXT,
                verified_by INTEGER,
                verified_at DATETIME,
                status TEXT DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED')),
                notes TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
                FOREIGN KEY(verified_by) REFERENCES users(id)
            );
        `);
        
        await db.exec(`
            INSERT INTO payments (id, order_id, utr_number, proof_image_url, verified_by, verified_at, status, notes, created_at)
            SELECT id, order_id, utr_number, proof_image_url, verified_by, verified_at, status, notes, created_at FROM payments_old;
        `);
        
        await db.exec('DROP TABLE payments_old;');
        
        await db.exec('COMMIT;');
        console.log("Migration successful.");
    } catch (e) {
        await db.exec('ROLLBACK;');
        console.error("Migration failed", e);
    }
    
    await db.exec('PRAGMA foreign_keys=on;');
}

migratePayments();
