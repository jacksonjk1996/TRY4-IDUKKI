const express = require('express');
const router = express.Router();
const { getDb } = require('../db/db');

// Get all public business settings
router.get('/', async (req, res) => {
    try {
        const db = await getDb();
        const settingsRows = await db.all('SELECT key, value FROM settings');
        
        const settings = {};
        settingsRows.forEach(row => {
            settings[row.key] = row.value;
        });

        res.json(settings);
    } catch (error) {
        console.error('Fetch settings error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get active banners
router.get('/banners', async (req, res) => {
    try {
        const db = await getDb();
        const banners = await db.all('SELECT * FROM banners WHERE is_active = 1 ORDER BY display_order ASC, id DESC');
        res.json(banners);
    } catch (error) {
        console.error('Fetch banners error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

module.exports = router;
