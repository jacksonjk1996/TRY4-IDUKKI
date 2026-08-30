const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const fs = require('fs');
const path = require('path');

let dbInstance = null;

async function getDb() {
    if (dbInstance) {
        return dbInstance;
    }
    
    // Determine database path
    // For Render, this might be ephemeral. We create it in a data directory or project root.
    const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '../../database/idukkiroots.sqlite');

    // Ensure the directory exists
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
    }

    try {
        dbInstance = await open({
            filename: dbPath,
            driver: sqlite3.Database
        });

        // Enable Foreign Keys in SQLite
        await dbInstance.exec('PRAGMA foreign_keys = ON;');

        console.log(`Connected to SQLite database at ${dbPath}`);
        
        await initializeDb(dbInstance);

        return dbInstance;
    } catch (error) {
        console.error('Database connection failed:', error);
        throw error;
    }
}

async function initializeDb(db) {
    try {
        const schemaPath = path.join(__dirname, '../../database/schema.sql');
        const seedPath = path.join(__dirname, '../../database/seed.sql');

        if (fs.existsSync(schemaPath)) {
            const schemaSql = fs.readFileSync(schemaPath, 'utf8');
            await db.exec(schemaSql);
            console.log('Database schema applied successfully.');
        } else {
            console.warn(`Schema file not found at ${schemaPath}`);
        }

        // Check if users table is empty to determine if seeding is needed
        const userCount = await db.get('SELECT COUNT(*) as count FROM users');
        
        if (userCount && userCount.count === 0) {
            console.log('Database is empty. Applying seed data...');
            if (fs.existsSync(seedPath)) {
                const seedSql = fs.readFileSync(seedPath, 'utf8');
                await db.exec(seedSql);
                console.log('Seed data applied successfully.');
            }
        }

        // Initialize or update admin from .env
        const adminEmail = process.env.ADMIN_EMAIL;
        const adminPassword = process.env.ADMIN_PASSWORD;
        if (adminEmail && adminPassword) {
            const bcrypt = require('bcrypt');
            const adminUser = await db.get('SELECT * FROM users WHERE email = ?', [adminEmail]);
            
            if (!adminUser) {
                const hash = await bcrypt.hash(adminPassword, 10);
                await db.run('INSERT INTO users (email, password_hash, first_name, last_name, role) VALUES (?, ?, ?, ?, ?)', [adminEmail, hash, 'Admin', 'User', 'admin']);
                console.log(`Admin user ${adminEmail} created from .env`);
            } else {
                const match = await bcrypt.compare(adminPassword, adminUser.password_hash);
                if (!match) {
                    const hash = await bcrypt.hash(adminPassword, 10);
                    await db.run('UPDATE users SET password_hash = ? WHERE email = ?', [hash, adminEmail]);
                    console.log(`Admin user ${adminEmail} password updated from .env`);
                }
            }
        }
    } catch (error) {
        console.error('Database initialization failed:', error);
    }
}

module.exports = {
    getDb
};
