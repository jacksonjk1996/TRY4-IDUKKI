const express = require('express');
const { getDb } = require('./src/db/db');

async function testPut() {
    const db = await getDb();
    const req = {
        params: { id: '1' },
        body: {
            name: 'Test Product',
            slug: 'test-product',
            category_id: '',
            variants: [
                { id: '', weight_value: '500', weight_unit: 'g', mrp: '100', price: '90', stock: '10' }
            ]
        }
    };
    
    try {
        const { category_id, name, slug, description, custom_tag, custom_discount_text, is_active, variants } = req.body;
        const productId = req.params.id;

        await db.exec('BEGIN TRANSACTION');

        await db.run(
            'UPDATE products SET category_id = ?, name = ?, slug = ?, description = ?, custom_tag = ?, custom_discount_text = ?, is_active = ? WHERE id = ?',
            [category_id || null, name, slug, description || '', custom_tag || null, custom_discount_text || null, is_active !== undefined ? is_active : 1, productId]
        );

        let variantCounter = 0;
        for (const v of variants) {
            const vId = parseInt(v.id, 10);
            const weightVal = parseFloat(v.weight_value) || 0;
            const mrpVal = parseFloat(v.mrp) || 0;
            const priceVal = parseFloat(v.price) || 0;
            const stockVal = Math.max(0, parseInt(v.stock, 10) || 0);

            if (!isNaN(vId) && vId > 0) {
                await db.run(
                    'UPDATE product_variants SET weight_value = ?, weight_unit = ?, mrp = ?, price = ?, stock = ? WHERE id = ?',
                    [weightVal, v.weight_unit || 'g', mrpVal, priceVal, stockVal, vId]
                );
            } else {
                variantCounter++;
                const sku = `SKU-${Date.now()}-${variantCounter}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
                await db.run(
                    'INSERT INTO product_variants (product_id, sku, weight_value, weight_unit, mrp, price, stock) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [productId, sku, weightVal, v.weight_unit || 'g', mrpVal, priceVal, stockVal]
                );
            }
        }

        await db.exec('COMMIT');
        console.log("Success");
    } catch (e) {
        await db.exec('ROLLBACK');
        console.error("Failed:", e);
    }
}
testPut();
