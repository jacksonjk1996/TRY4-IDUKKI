const express = require('express');
const router = express.Router();
const { getDb } = require('../db/db');

// Get all active products with their first variant and primary image
router.get('/', async (req, res) => {
    try {
        const db = await getDb();
        const products = await db.all(`
            SELECT 
                p.id, p.name, p.slug, p.description, p.custom_tag, p.custom_discount_text, p.category_id,
                c.name as category_name,
                c.slug as category_slug,
                c.service_charge as category_service_charge,
                v.price, v.mrp, v.sku, v.stock,
                i.image_url
            FROM products p
            LEFT JOIN categories c ON p.category_id = c.id
            LEFT JOIN (
                SELECT product_id, MIN(id) as first_variant_id 
                FROM product_variants 
                GROUP BY product_id
            ) fv ON fv.product_id = p.id
            LEFT JOIN product_variants v ON v.id = fv.first_variant_id
            LEFT JOIN (
                SELECT product_id, image_url 
                FROM product_images 
                WHERE is_primary = 1
                GROUP BY product_id
            ) i ON i.product_id = p.id
            WHERE p.is_active = 1
            ORDER BY p.created_at DESC
        `);

        res.json(products);
    } catch (error) {
        console.error('Fetch products error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get a single product by slug including variants and images
router.get('/:slug', async (req, res) => {
    try {
        const db = await getDb();
        const product = await db.get(`
            SELECT p.*, c.name as category_name, c.service_charge as category_service_charge
            FROM products p
            LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.slug = ? AND p.is_active = 1
        `, [req.params.slug]);

        if (!product) {
            return res.status(404).json({ error: 'Product not found.' });
        }

        // Get variants
        const variants = await db.all(`
            SELECT * FROM product_variants WHERE product_id = ?
        `, [product.id]);

        // Get images
        const images = await db.all(`
            SELECT * FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, display_order ASC
        `, [product.id]);

        res.json({
            ...product,
            variants,
            images
        });
    } catch (error) {
        console.error('Fetch product detail error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get categories
router.get('/categories/all', async (req, res) => {
    try {
        const db = await getDb();
        const categories = await db.all('SELECT * FROM categories ORDER BY name ASC');
        res.json(categories);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get reviews for a product
router.get('/:id/reviews', async (req, res) => {
    try {
        const db = await getDb();
        const reviews = await db.all('SELECT id, user_name, rating, comment, created_at FROM reviews WHERE product_id = ? AND status = "APPROVED" ORDER BY created_at DESC', [req.params.id]);
        
        const aggregate = await db.get('SELECT AVG(rating) as average, COUNT(id) as count FROM reviews WHERE product_id = ? AND status = "APPROVED"', [req.params.id]);
        
        res.json({ reviews, aggregate });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Submit a review
router.post('/:id/reviews', async (req, res) => {
    try {
        const db = await getDb();
        const { user_name, rating, comment } = req.body;
        
        if (!user_name || !rating || rating < 1 || rating > 5) {
            return res.status(400).json({ error: 'Invalid input. Name and a rating between 1 and 5 are required.' });
        }

        // Auto-approve reviews by default, admin can hide them later
        await db.run('INSERT INTO reviews (product_id, user_name, rating, comment, status) VALUES (?, ?, ?, ?, "APPROVED")', 
            [req.params.id, user_name, rating, comment]);

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

module.exports = router;
