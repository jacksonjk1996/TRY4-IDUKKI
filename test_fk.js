const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    try {
        await db.run(`
            INSERT INTO orders (order_number, user_id, address_snapshot, subtotal, discount, shipping_charge, cod_charge, service_charge, total, status, payment_method, coupon_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, ['TEST-ORD-12345', null, '{}', 100, 0, 0, 0, 9, 109, 'PAYMENT_VERIFICATION_PENDING', 'UPI', null]);
        console.log("Success");
    } catch (e) {
        console.error(e);
    }
}
main();
