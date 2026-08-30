const express = require('express');
const router = express.Router();
const { getDb } = require('../db/db');
const { authenticateToken, requireAdmin } = require('../middlewares/auth');
const { upload } = require('../services/storage');

// All routes in this file require Admin privileges
router.use(authenticateToken);
router.use(requireAdmin);

// Dashboard Stats
router.get('/dashboard', async (req, res) => {
    try {
        const db = await getDb();
        const stats = {
            total_orders: (await db.get('SELECT COUNT(*) as count FROM orders')).count,
            pending_payments: (await db.get('SELECT COUNT(*) as count FROM orders WHERE status = "PAYMENT_VERIFICATION_PENDING"')).count,
            total_sales: (await db.get('SELECT SUM(total) as sum FROM orders WHERE status != "CANCELLED" AND payment_status = "PAID"')).sum || 0,
            total_customers: (await db.get('SELECT COUNT(*) as count FROM users WHERE role = "customer"')).count,
            low_stock_items: (await db.get('SELECT COUNT(*) as count FROM product_variants WHERE stock < 10')).count
        };
        res.json(stats);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// User Management
router.get('/users', async (req, res) => {
    try {
        const db = await getDb();
        const users = await db.all('SELECT id, first_name, last_name, email, phone, role, created_at FROM users WHERE role = "customer" ORDER BY created_at DESC');
        res.json(users);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

const bcrypt = require('bcrypt'); // Ensure bcrypt is available for password hashing

router.put('/users/:id', async (req, res) => {
    try {
        const { first_name, last_name, email, phone, password } = req.body;
        const userId = req.params.id;
        const db = await getDb();

        if (!first_name || !last_name || !email) {
            return res.status(400).json({ error: 'Name and email are required.' });
        }

        // Check if email is used by another user
        const existingEmail = await db.get('SELECT id FROM users WHERE email = ? AND id != ?', [email, userId]);
        if (existingEmail) {
            return res.status(409).json({ error: 'Email already in use.' });
        }

        // Check if phone is used by another user
        if (phone) {
            const existingPhone = await db.get('SELECT id FROM users WHERE phone = ? AND id != ?', [phone, userId]);
            if (existingPhone) {
                return res.status(409).json({ error: 'Phone number already in use.' });
            }
        }

        if (password && password.length >= 6) {
            const passwordHash = await bcrypt.hash(password, 10);
            await db.run(
                'UPDATE users SET first_name = ?, last_name = ?, email = ?, phone = ?, password_hash = ? WHERE id = ?',
                [first_name, last_name, email, phone || null, passwordHash, userId]
            );
        } else {
            await db.run(
                'UPDATE users SET first_name = ?, last_name = ?, email = ?, phone = ? WHERE id = ?',
                [first_name, last_name, email, phone || null, userId]
            );
        }

        res.json({ message: 'User updated successfully.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Settings Management
router.put('/settings', async (req, res) => {
    try {
        const settingsToUpdate = req.body; // Expecting { key: value, ... }
        const db = await getDb();
        
        await db.exec('BEGIN TRANSACTION');
        for (const [key, value] of Object.entries(settingsToUpdate)) {
            await db.run('UPDATE settings SET value = ? WHERE key = ?', [value, key]);
        }
        await db.exec('COMMIT');
        
        res.json({ message: 'Settings updated successfully.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Verify Payment Proof
router.post('/payments/verify', async (req, res) => {
    try {
        const { payment_id, action, notes } = req.body; // action = 'APPROVE' or 'REJECT'
        const db = await getDb();
        
        const payment = await db.get('SELECT * FROM payments WHERE id = ?', [payment_id]);
        if (!payment) return res.status(404).json({ error: 'Payment not found.' });

        await db.exec('BEGIN TRANSACTION');
        
        if (action === 'APPROVE') {
            await db.run('UPDATE payments SET status = "APPROVED", verified_by = ?, verified_at = CURRENT_TIMESTAMP, notes = ? WHERE id = ?', [req.user.id, notes, payment_id]);
            await db.run('UPDATE orders SET status = "PROCESSING", payment_status = "PAID" WHERE id = ?', [payment.order_id]);
        } else if (action === 'REJECT') {
            await db.run('UPDATE payments SET status = "REJECTED", verified_by = ?, verified_at = CURRENT_TIMESTAMP, notes = ? WHERE id = ?', [req.user.id, notes, payment_id]);
            await db.run('UPDATE orders SET payment_status = "FAILED" WHERE id = ?', [payment.order_id]);
        }

        await db.exec('COMMIT');
        res.json({ message: `Payment ${action}D successfully.` });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Update Order Status
router.put('/orders/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['PENDING', 'PAYMENT_VERIFICATION_PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
        
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: 'Invalid status.' });
        }

        const db = await getDb();
        await db.run('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
        
        res.json({ message: 'Order status updated.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get all orders (for admin list)
router.get('/orders', async (req, res) => {
    try {
        const db = await getDb();
        const orders = await db.all(`
            SELECT o.*, u.first_name, u.last_name, u.email, u.phone as customer_phone
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
            ORDER BY o.created_at DESC
        `);
        res.json(orders);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get pending payments
router.get('/payments/pending', async (req, res) => {
    try {
        const db = await getDb();
        const pendingPayments = await db.all(`
            SELECT p.*, o.order_number, o.total 
            FROM payments p
            JOIN orders o ON p.order_id = o.id
            WHERE p.status = 'PENDING'
        `);
        res.json(pendingPayments);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Add Category
router.post('/categories', async (req, res) => {
    try {
        const db = await getDb();
        const { name, slug, description, service_charge } = req.body;
        if (!name || !slug) return res.status(400).json({ error: 'Name and slug are required' });

        const result = await db.run(`
            INSERT INTO categories (name, slug, description, service_charge)
            VALUES (?, ?, ?, ?)
        `, [name, slug, description, service_charge || 0]);

        res.json({ id: result.lastID, success: true });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT') {
            return res.status(400).json({ error: 'Slug already exists' });
        }
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Update Category
router.put('/categories/:id', async (req, res) => {
    try {
        const db = await getDb();
        const { name, slug, description, service_charge } = req.body;
        const id = req.params.id;

        if (!name || !slug) return res.status(400).json({ error: 'Name and slug are required' });

        await db.run(
            'UPDATE categories SET name = ?, slug = ?, description = ?, service_charge = ? WHERE id = ?',
            [name, slug, description, service_charge || 0, id]
        );
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Delete Category
router.delete('/categories/:id', async (req, res) => {
    try {
        const db = await getDb();
        await db.run('DELETE FROM categories WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get all reviews
router.get('/reviews', async (req, res) => {
    try {
        const db = await getDb();
        const reviews = await db.all(`
            SELECT r.*, p.name as product_name 
            FROM reviews r
            JOIN products p ON r.product_id = p.id
            ORDER BY r.created_at DESC
        `);
        res.json(reviews);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Update review
router.put('/reviews/:id', async (req, res) => {
    try {
        const db = await getDb();
        const { user_name, rating, comment, status } = req.body;
        await db.run(
            'UPDATE reviews SET user_name = ?, rating = ?, comment = ?, status = ? WHERE id = ?',
            [user_name, rating, comment, status, req.params.id]
        );
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Delete review
router.delete('/reviews/:id', async (req, res) => {
    try {
        const db = await getDb();
        await db.run('DELETE FROM reviews WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get admin products list
router.get('/products/list', async (req, res) => {
    try {
        const db = await getDb();
        const products = await db.all(`
            SELECT 
                p.id, p.name, p.slug, p.is_active, p.custom_tag, p.custom_discount_text,
                c.name as category_name,
                v.price, v.mrp, v.stock, v.id as variant_id
            FROM products p
            LEFT JOIN categories c ON p.category_id = c.id
            LEFT JOIN (
                SELECT product_id, MIN(id) as first_variant_id 
                FROM product_variants 
                GROUP BY product_id
            ) fv ON fv.product_id = p.id
            LEFT JOIN product_variants v ON v.id = fv.first_variant_id
            ORDER BY p.created_at DESC
        `);
        res.json(products);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get single product for edit
router.get('/products/:id', async (req, res) => {
    try {
        const db = await getDb();
        const product = await db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
        if (!product) return res.status(404).json({ error: 'Product not found.' });

        const variants = await db.all('SELECT * FROM product_variants WHERE product_id = ?', [product.id]);
        res.json({ ...product, variants });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Create product
router.post('/products', async (req, res) => {
    try {
        const { category_id, name, slug, description, custom_tag, custom_discount_text, variants } = req.body;
        
        if (!name || !slug || !variants || variants.length === 0) {
            return res.status(400).json({ error: 'Missing required fields or variants.' });
        }

        const db = await getDb();
        await db.exec('BEGIN TRANSACTION');

        const productResult = await db.run(
            'INSERT INTO products (category_id, name, slug, description, custom_tag, custom_discount_text) VALUES (?, ?, ?, ?, ?, ?)',
            [category_id || null, name, slug, description || '', custom_tag || null, custom_discount_text || null]
        );
        const productId = productResult.lastID;

        // Insert variants
        let variantCounter = 0;
        for (const v of variants) {
            variantCounter++;
            const sku = `SKU-${Date.now()}-${variantCounter}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
            const weightVal = parseFloat(v.weight_value) || 0;
            const mrpVal = parseFloat(v.mrp) || 0;
            const priceVal = parseFloat(v.price) || 0;
            const stockVal = Math.max(0, parseInt(v.stock, 10) || 0);

            await db.run(
                'INSERT INTO product_variants (product_id, sku, weight_value, weight_unit, mrp, price, stock) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [productId, sku, weightVal, v.weight_unit || 'g', mrpVal, priceVal, stockVal]
            );
        }

        await db.exec('COMMIT');
        res.status(201).json({ message: 'Product created successfully.', product_id: productId });
    } catch (error) {
        console.error(error);
        if (error.message && error.message.includes('UNIQUE constraint failed')) {
            await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
            return res.status(400).json({ error: 'Slug might already exist.' });
        }
        await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Upload Product Images
router.post('/products/:id/images', upload.array('images', 10), async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) return res.status(400).json({ error: 'No images uploaded.' });
        
        const productId = req.params.id;
        const db = await getDb();
        
        // Ensure product exists
        const product = await db.get('SELECT id FROM products WHERE id = ?', [productId]);
        if (!product) return res.status(404).json({ error: 'Product not found.' });

        // Check if there are existing images to determine which one is primary
        const imageCount = await db.get('SELECT COUNT(*) as cnt FROM product_images WHERE product_id = ?', [productId]);
        let isPrimary = imageCount.cnt === 0 ? 1 : 0;

        for (const file of req.files) {
            const imageUrl = `/uploads/${file.filename}`;
            await db.run(
                'INSERT INTO product_images (product_id, image_url, is_primary) VALUES (?, ?, ?)',
                [productId, imageUrl, isPrimary]
            );
            isPrimary = 0; // Only the first image uploaded in a batch is primary (if there were no previous images)
        }

        res.json({ message: 'Images uploaded successfully.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Update Product
router.put('/products/:id', async (req, res) => {
    try {
        const productId = req.params.id;
        const { category_id, name, slug, description, custom_tag, custom_discount_text, is_active, variants } = req.body;
        
        if (!name || !slug || !variants || variants.length === 0) {
            return res.status(400).json({ error: 'Missing required fields or variants.' });
        }

        const db = await getDb();
        await db.exec('BEGIN TRANSACTION');

        await db.run(
            'UPDATE products SET category_id = ?, name = ?, slug = ?, description = ?, custom_tag = ?, custom_discount_text = ?, is_active = ? WHERE id = ?',
            [category_id || null, name, slug, description || '', custom_tag || null, custom_discount_text || null, is_active !== undefined ? is_active : 1, productId]
        );

        // For simplicity, we delete existing variants and re-insert them, 
        // but we must preserve IDs if they existed to avoid breaking cart references.
        // So instead, we will update existing ones by ID, and insert new ones.
        
        // Fetch existing variant IDs
        const existingVariants = await db.all('SELECT id FROM product_variants WHERE product_id = ?', [productId]);
        const existingIds = existingVariants.map(v => v.id);
        const incomingIds = variants.map(v => parseInt(v.id, 10)).filter(id => !isNaN(id));

        // Delete variants that are no longer in the list
        const idsToDelete = existingIds.filter(id => !incomingIds.includes(id));
        if (idsToDelete.length > 0) {
            await db.run(`DELETE FROM product_variants WHERE id IN (${idsToDelete.join(',')})`);
        }

        let variantCounter = 0;
        for (const v of variants) {
            const vId = parseInt(v.id, 10);
            const weightVal = parseFloat(v.weight_value) || 0;
            const mrpVal = parseFloat(v.mrp) || 0;
            const priceVal = parseFloat(v.price) || 0;
            const stockVal = Math.max(0, parseInt(v.stock, 10) || 0);

            if (!isNaN(vId) && vId > 0) {
                // Update
                await db.run(
                    'UPDATE product_variants SET weight_value = ?, weight_unit = ?, mrp = ?, price = ?, stock = ? WHERE id = ?',
                    [weightVal, v.weight_unit || 'g', mrpVal, priceVal, stockVal, vId]
                );
            } else {
                // Insert
                variantCounter++;
                const sku = `SKU-${Date.now()}-${variantCounter}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
                await db.run(
                    'INSERT INTO product_variants (product_id, sku, weight_value, weight_unit, mrp, price, stock) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [productId, sku, weightVal, v.weight_unit || 'g', mrpVal, priceVal, stockVal]
                );
            }
        }

        await db.exec('COMMIT');
        res.json({ message: 'Product updated successfully.' });
    } catch (error) {
        console.error(error);
        if (error.message && error.message.includes('UNIQUE constraint failed')) {
            await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
            return res.status(400).json({ error: 'Slug might already exist.' });
        }
        await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Deactivate Product (Soft Delete)
router.delete('/products/:id', async (req, res) => {
    try {
        const db = await getDb();
        // Soft delete to preserve order history
        await db.run('UPDATE products SET is_active = 0 WHERE id = ?', [req.params.id]);
        res.json({ message: 'Product deleted (deactivated) successfully.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get all cancellation requests
router.get('/orders/cancellations', async (req, res) => {
    try {
        const db = await getDb();
        const cancellations = await db.all(`
            SELECT c.*, o.order_number, o.total, u.first_name, u.last_name, u.email
            FROM order_cancellations c
            JOIN orders o ON c.order_id = o.id
            JOIN users u ON o.user_id = u.id
            WHERE c.status = 'PENDING'
            ORDER BY c.requested_at DESC
        `);
        res.json(cancellations);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Approve cancellation
router.post('/orders/cancellations/:id/approve', async (req, res) => {
    try {
        const db = await getDb();
        const cancelReq = await db.get('SELECT * FROM order_cancellations WHERE id = ?', [req.params.id]);
        if (!cancelReq) return res.status(404).json({ error: 'Cancellation request not found.' });

        await db.exec('BEGIN TRANSACTION');
        await db.run('UPDATE order_cancellations SET status = "APPROVED", resolved_at = CURRENT_TIMESTAMP WHERE id = ?', [req.params.id]);
        await db.run('UPDATE orders SET status = "CANCELLED" WHERE id = ?', [cancelReq.order_id]);
        await db.exec('COMMIT');

        res.json({ message: 'Cancellation approved.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Reject cancellation
router.post('/orders/cancellations/:id/reject', async (req, res) => {
    try {
        const db = await getDb();
        await db.run('UPDATE order_cancellations SET status = "REJECTED", resolved_at = CURRENT_TIMESTAMP WHERE id = ?', [req.params.id]);
        res.json({ message: 'Cancellation rejected.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// --- Settings Routes ---
// Update Settings
router.post('/settings', async (req, res) => {
    try {
        const { settings } = req.body;
        if (!settings || typeof settings !== 'object') {
            return res.status(400).json({ error: 'Invalid settings object.' });
        }

        const db = await getDb();
        await db.exec('BEGIN TRANSACTION');

        for (const [key, value] of Object.entries(settings)) {
            await db.run(
                'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
                [key, value]
            );
        }

        await db.exec('COMMIT');
        res.json({ message: 'Settings updated successfully.' });
    } catch (error) {
        console.error(error);
        await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Upload QR Image
router.post('/settings/upload-qr', upload.single('image'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
        
        const imageUrl = `/uploads/${req.file.filename}`;
        const db = await getDb();
        await db.run(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
            ['payment_qr_url', imageUrl]
        );

        res.json({ message: 'QR Code uploaded successfully.', image_url: imageUrl });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// --- Banners ---

// Get all banners
router.get('/banners', async (req, res) => {
    try {
        const db = await getDb();
        const banners = await db.all('SELECT * FROM banners ORDER BY display_order ASC, id DESC');
        res.json(banners);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Upload Banners (Up to 10 at once)
router.post('/banners', upload.array('images', 50), async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) return res.status(400).json({ error: 'No images uploaded.' });
        
        const db = await getDb();
        await db.exec('BEGIN TRANSACTION');
        
        for (const file of req.files) {
            const imageUrl = `/uploads/${file.filename}`;
            // If they upload multiple, title applies to all or leave blank
            const title = req.body.title || '';
            
            await db.run(
                'INSERT INTO banners (title, image_url, is_active) VALUES (?, ?, 1)',
                [title, imageUrl]
            );
        }
        await db.exec('COMMIT');

        res.json({ message: `${req.files.length} Banner(s) uploaded successfully.` });
    } catch (error) {
        await getDb().then(db => db.exec('ROLLBACK').catch(()=>{}));
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Delete Banner
router.delete('/banners/:id', async (req, res) => {
    try {
        const db = await getDb();
        await db.run('DELETE FROM banners WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

module.exports = router;
