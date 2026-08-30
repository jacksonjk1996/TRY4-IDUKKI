const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
(async () => {
    const db = await open({ filename: './database/idukkiroots.sqlite', driver: sqlite3.Database });
    try {
        const ids = [1, 2];
        const placeholders = ids.map(() => '?').join(',');
        await db.run(`SELECT * FROM product_variants WHERE id IN (${placeholders})`, ids);
        console.log('Array parameter mapped perfectly!');
    } catch (e) {
        console.error('FAILED!', e.message);
    }
})();
