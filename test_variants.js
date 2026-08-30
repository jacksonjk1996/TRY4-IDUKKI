const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    try {
        // Create product
        const res1 = await db.run(`INSERT INTO products (name, slug) VALUES ('Test', 'test')`);
        const pId = res1.lastID;
        
        // Add variant
        await db.run(
            'INSERT INTO product_variants (product_id, sku, weight_value, weight_unit, mrp, price, stock) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [pId, 'SKU-TEST-1', 500, 'g', 100, 90, 10]
        );
        
        console.log("Variant added manually.");

        // Simulate PUT endpoint
        const productIdStr = pId.toString();
        await db.run(
            'INSERT INTO product_variants (product_id, sku, weight_value, weight_unit, mrp, price, stock) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [productIdStr, 'SKU-TEST-2', 250, 'g', 50, 45, 10]
        );
        console.log("Variant added via PUT logic.");
    } catch (e) {
        console.error(e);
    }
}
main();
