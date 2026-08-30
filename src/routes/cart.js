const express = require('express');
const router = express.Router();
const { getDb } = require('../db/db');
const { authenticateToken } = require('../middlewares/auth');

// Get cart for logged in user
router.get('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const userId = req.user.id;

        let cart = await db.get('SELECT id FROM carts WHERE user_id = ?', [userId]);
        if (!cart) {
            return res.json([]);
        }

        const items = await db.all(`
            SELECT 
                ci.variant_id, 
                ci.quantity,
                pv.weight_value,
                pv.weight_unit,
                pv.price,
                pv.mrp,
                p.id as product_id,
                p.name as product_name,
                (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id AND pi.is_primary = 1 LIMIT 1) as image
            FROM cart_items ci
            JOIN product_variants pv ON ci.variant_id = pv.id
            JOIN products p ON pv.product_id = p.id
            WHERE ci.cart_id = ?
        `, [cart.id]);

        const formattedItems = items.map(item => ({
            variant_id: item.variant_id,
            product_id: item.product_id,
            product_name: item.product_name,
            variant_details: `${item.weight_value}${item.weight_unit}`,
            price: item.price,
            mrp: item.mrp,
            image: item.image || '',
            quantity: item.quantity
        }));

        res.json(formattedItems);
    } catch (error) {
        console.error('Fetch cart error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Sync local cart to DB (e.g. after login)
router.post('/sync', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const userId = req.user.id;
        const { localCart } = req.body;

        await db.exec('BEGIN TRANSACTION');

        let cart = await db.get('SELECT id FROM carts WHERE user_id = ?', [userId]);
        if (!cart) {
            const result = await db.run('INSERT INTO carts (user_id) VALUES (?)', [userId]);
            cart = { id: result.lastID };
        }

        if (localCart && Array.isArray(localCart) && localCart.length > 0) {
            for (const item of localCart) {
                // Upsert cart item, capping quantity at 6
                const existing = await db.get('SELECT quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?', [cart.id, item.variant_id]);
                if (existing) {
                    let newQty = existing.quantity + item.quantity;
                    if (newQty > 6) newQty = 6;
                    await db.run('UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND variant_id = ?', [newQty, cart.id, item.variant_id]);
                } else {
                    let qty = item.quantity > 6 ? 6 : item.quantity;
                    await db.run('INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (?, ?, ?)', [cart.id, item.variant_id, qty]);
                }
            }
        }

        await db.exec('COMMIT');
        
        // Return updated cart
        const items = await db.all(`
            SELECT 
                ci.variant_id, 
                ci.quantity,
                pv.weight_value,
                pv.weight_unit,
                pv.price,
                pv.mrp,
                p.id as product_id,
                p.name as product_name,
                (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id AND pi.is_primary = 1 LIMIT 1) as image
            FROM cart_items ci
            JOIN product_variants pv ON ci.variant_id = pv.id
            JOIN products p ON pv.product_id = p.id
            WHERE ci.cart_id = ?
        `, [cart.id]);

        const formattedItems = items.map(item => ({
            variant_id: item.variant_id,
            product_id: item.product_id,
            product_name: item.product_name,
            variant_details: `${item.weight_value}${item.weight_unit}`,
            price: item.price,
            mrp: item.mrp,
            image: item.image || '',
            quantity: item.quantity
        }));

        res.json(formattedItems);
    } catch (error) {
        await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
        console.error('Sync cart error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update or add single item
router.post('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const userId = req.user.id;
        const { variant_id, quantity } = req.body;

        if (!variant_id || quantity == null) {
            return res.status(400).json({ error: 'Variant ID and quantity required' });
        }

        await db.exec('BEGIN TRANSACTION');

        let cart = await db.get('SELECT id FROM carts WHERE user_id = ?', [userId]);
        if (!cart) {
            const result = await db.run('INSERT INTO carts (user_id) VALUES (?)', [userId]);
            cart = { id: result.lastID };
        }

        if (quantity <= 0) {
            await db.run('DELETE FROM cart_items WHERE cart_id = ? AND variant_id = ?', [cart.id, variant_id]);
        } else {
            let qty = quantity > 6 ? 6 : quantity;
            const existing = await db.get('SELECT id FROM cart_items WHERE cart_id = ? AND variant_id = ?', [cart.id, variant_id]);
            if (existing) {
                await db.run('UPDATE cart_items SET quantity = ? WHERE id = ?', [qty, existing.id]);
            } else {
                await db.run('INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (?, ?, ?)', [cart.id, variant_id, qty]);
            }
        }

        await db.run('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [cart.id]);
        await db.exec('COMMIT');

        res.json({ success: true });
    } catch (error) {
        await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
        console.error('Update cart item error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Clear entire cart
router.delete('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const userId = req.user.id;

        const cart = await db.get('SELECT id FROM carts WHERE user_id = ?', [userId]);
        if (cart) {
            await db.run('DELETE FROM cart_items WHERE cart_id = ?', [cart.id]);
            await db.run('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [cart.id]);
        }

        res.json({ success: true });
    } catch (error) {
        console.error('Clear cart error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;
