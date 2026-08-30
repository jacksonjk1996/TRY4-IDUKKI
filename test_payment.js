const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    try {
        await db.run(`
            INSERT INTO payments (order_id, utr_number, proof_image_url) 
            VALUES (?, ?, ?)
        `, ['16', '1234567890', '/uploads/test.png']);
        console.log("Payment inserted");
    } catch (e) {
        console.error(e);
    }
}
main();
