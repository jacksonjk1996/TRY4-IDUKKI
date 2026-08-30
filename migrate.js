const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');

async function migrate() {
    const db = await open({
        filename: path.join(__dirname, 'database/idukkiroots.sqlite'),
        driver: sqlite3.Database
    });
    
    try {
        await db.exec('ALTER TABLE products ADD COLUMN custom_tag TEXT;');
        console.log('Added custom_tag column');
    } catch (e) {
        console.log('custom_tag probably exists', e.message);
    }
    
    try {
        await db.exec('ALTER TABLE products ADD COLUMN custom_discount_text TEXT;');
        console.log('Added custom_discount_text column');
    } catch (e) {
        console.log('custom_discount_text probably exists', e.message);
    }
}

migrate();
