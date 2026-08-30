const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    try {
        const result = await db.run(`
            INSERT INTO orders (order_number, user_id, address_snapshot, subtotal, discount, shipping_charge, cod_charge, service_charge, total, status, payment_method, coupon_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, ['TEST-ORD-123456', null, '{}', 100, 0, 0, 0, 9, 109, 'PAYMENT_VERIFICATION_PENDING', 'UPI', null]);
        console.log("Last ID:", result.lastID);
    } catch (e) {
        console.error(e);
    }
}
main();
