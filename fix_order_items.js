const { getDb } = require('./src/db/db');

async function migrateOrderItems() {
    const db = await getDb();
    console.log("Starting order_items schema fix...");
    
    await db.exec('PRAGMA foreign_keys=off;');
    await db.exec('BEGIN TRANSACTION;');
    
    try {
        await db.exec('ALTER TABLE order_items RENAME TO order_items_old;');
        
        await db.exec(`
            CREATE TABLE order_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER NOT NULL,
                variant_id INTEGER NOT NULL,
                product_name TEXT NOT NULL,
                variant_details TEXT NOT NULL,
                price REAL NOT NULL,
                quantity INTEGER NOT NULL,
                FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
                FOREIGN KEY(variant_id) REFERENCES product_variants(id)
            );
        `);
        
        await db.exec(`
            INSERT INTO order_items (id, order_id, variant_id, product_name, variant_details, price, quantity)
            SELECT id, order_id, variant_id, product_name, variant_details, price, quantity FROM order_items_old;
        `);
        
        await db.exec('DROP TABLE order_items_old;');
        
        await db.exec('COMMIT;');
        console.log("Migration successful.");
    } catch (e) {
        await db.exec('ROLLBACK;');
        console.error("Migration failed", e);
    }
    
    await db.exec('PRAGMA foreign_keys=on;');
}

migrateOrderItems();
