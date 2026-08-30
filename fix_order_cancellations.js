const { getDb } = require('./src/db/db');

async function migrateCancellations() {
    const db = await getDb();
    console.log("Starting order_cancellations schema fix...");
    
    await db.exec('PRAGMA foreign_keys=off;');
    await db.exec('BEGIN TRANSACTION;');
    
    try {
        await db.exec('ALTER TABLE order_cancellations RENAME TO order_cancellations_old;');
        
        await db.exec(`
            CREATE TABLE order_cancellations (
                  id INTEGER PRIMARY KEY AUTOINCREMENT,
                  order_id INTEGER NOT NULL UNIQUE,
                  refund_gpay_number TEXT NOT NULL,
                  status TEXT DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED')),
                  requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                  resolved_at DATETIME,
                  FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
              )
        `);
        
        await db.exec(`
            INSERT INTO order_cancellations (id, order_id, refund_gpay_number, status, requested_at, resolved_at)
            SELECT id, order_id, refund_gpay_number, status, requested_at, resolved_at FROM order_cancellations_old;
        `);
        
        await db.exec('DROP TABLE order_cancellations_old;');
        
        await db.exec('COMMIT;');
        console.log("Migration successful.");
    } catch (e) {
        await db.exec('ROLLBACK;');
        console.error("Migration failed", e);
    }
    
    await db.exec('PRAGMA foreign_keys=on;');
}

migrateCancellations();
