const { getDb } = require('./src/db/db');

async function main() {
    const db = await getDb();
    try {
        await db.run("ALTER TABLE addresses ADD COLUMN email TEXT;");
        console.log("Column 'email' added successfully.");
    } catch (error) {
        if (error.message.includes("duplicate column name")) {
            console.log("Column 'email' already exists.");
        } else {
            console.error("Error adding column:", error.message);
        }
    }
}
main();
