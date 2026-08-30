const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    const result = await db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='orders'");
    console.log(result.sql);
}
main();
