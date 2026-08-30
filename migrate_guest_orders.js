const { getDb } = require('./src/db/db');

async function migrate() {
    const db = await getDb();
    console.log("Starting migration...");
    
    await db.exec('PRAGMA foreign_keys=off;');
    await db.exec('BEGIN TRANSACTION;');
    
    try {
        await db.exec('ALTER TABLE orders RENAME TO orders_old;');
        
        await db.exec(`
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_number TEXT UNIQUE NOT NULL,
            user_id INTEGER,
            address_snapshot TEXT NOT NULL,
            subtotal REAL NOT NULL,
            discount REAL DEFAULT 0,
            shipping_charge REAL DEFAULT 0,
            cod_charge REAL DEFAULT 0,
            total REAL NOT NULL,
            status TEXT DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'PAYMENT_VERIFICATION_PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
            payment_method TEXT CHECK(payment_method IN ('COD', 'UPI')),
            payment_status TEXT DEFAULT 'UNPAID' CHECK(payment_status IN ('UNPAID', 'PENDING_VERIFICATION', 'PAID', 'FAILED', 'REFUNDED')),
            coupon_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id),
            FOREIGN KEY(coupon_id) REFERENCES coupons(id)
        );
        `);
        
        await db.exec('INSERT INTO orders SELECT * FROM orders_old;');
        await db.exec('DROP TABLE orders_old;');
        
        await db.exec('COMMIT;');
        console.log("Migration successful.");
    } catch (e) {
        await db.exec('ROLLBACK;');
        console.error("Migration failed", e);
    }
    
    await db.exec('PRAGMA foreign_keys=on;');
}

migrate();
