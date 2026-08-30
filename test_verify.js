const { getDb } = require('./src/db/db');

async function testVerify() {
    const db = await getDb();
    try {
        await db.exec('BEGIN TRANSACTION');
        
        const payment_id = 1; // Assuming there is a payment with ID 1
        const action = 'APPROVE';
        const notes = '';
        const reqUser = { id: 1 }; // Assuming admin ID is 1

        const payment = await db.get('SELECT * FROM payments WHERE id = ?', [payment_id]);
        if (!payment) {
            console.log("No payment found to test. Let's find one.");
            const p = await db.get('SELECT * FROM payments LIMIT 1');
            if (!p) return console.log("No payments exist at all.");
            console.log("Testing with payment ID:", p.id);
            payment_id = p.id;
        } else {
            console.log("Found payment", payment_id);
        }
        
        console.log("Approving...");
        await db.run('UPDATE payments SET status = "APPROVED", verified_by = ?, verified_at = CURRENT_TIMESTAMP, notes = ? WHERE id = ?', [reqUser.id, notes, payment.id]);
        await db.run('UPDATE orders SET status = "PROCESSING", payment_status = "PAID" WHERE id = ?', [payment.order_id]);
        
        await db.exec('COMMIT');
        console.log("Success");
    } catch (e) {
        await db.exec('ROLLBACK');
        console.error("Error:", e);
    }
}

testVerify();
