const { getDb } = require('./src/db/db');

async function check() {
    const db = await getDb();
    const table = await db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='order_cancellations'");
    console.log(table?.sql);
}

check();
