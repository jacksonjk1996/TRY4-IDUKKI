const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    try {
        // Insert a test order
        const result = await db.run(`
            INSERT INTO orders (order_number, user_id, address_snapshot, subtotal, discount, shipping_charge, cod_charge, service_charge, total, status, payment_method, coupon_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, ['TEST-ORD-FK-1', null, '{}', 100, 0, 0, 0, 9, 109, 'PAYMENT_VERIFICATION_PENDING', 'UPI', null]);
        
        const orderIdStr = result.lastID.toString(); // IT IS A STRING NOW!

        console.log("Inserting payment for order_id string:", orderIdStr);
        await db.run(`
            INSERT INTO payments (order_id, utr_number, proof_image_url) 
            VALUES (?, ?, ?)
        `, [orderIdStr, '1234567890', '/uploads/test.png']);
        
        console.log("Success with string orderId!");
    } catch (e) {
        console.error("Failed!", e);
    }
}
main();
