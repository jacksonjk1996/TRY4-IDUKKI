const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db/db');
const { authenticateToken, optionalAuthenticateToken } = require('../middlewares/auth');
const { upload } = require('../services/storage');

// Helper function to generate Order Number
function generateOrderNumber() {
    return 'IDK-' + Date.now().toString().slice(-6) + crypto.randomBytes(2).toString('hex').toUpperCase();
}

// Create an order (Checkout)
router.post('/', optionalAuthenticateToken, async (req, res) => {
    const db = await getDb();
    
    // Using transaction for order creation
    await db.exec('BEGIN TRANSACTION');
    
    try {
        const { items, address_id, guest_address, payment_method, coupon_code } = req.body;

        if (!items || items.length === 0 || (!address_id && !guest_address) || !payment_method) {
            throw new Error('Missing required checkout fields.');
        }

        if (!['UPI'].includes(payment_method)) {
            throw new Error('Invalid payment method. Only UPI is accepted.');
        }

        // Fetch or Process Address
        let address;
        if (req.user && address_id) {
            address = await db.get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [address_id, req.user.id]);
            if (!address) {
                throw new Error('Address not found.');
            }
        } else if (guest_address) {
            if (!guest_address.full_name || !guest_address.phone || !guest_address.address_line1 || !guest_address.city || !guest_address.state || !guest_address.postal_code) {
                throw new Error('Missing guest address fields.');
            }
            address = guest_address;
        } else {
            throw new Error('Valid address required.');
        }

        let subtotal = 0;
        const orderItems = [];

        // Validate items and stock, calculate total
        for (const item of items) {
            const variant = await db.get(`
                SELECT v.*, p.name as product_name 
                FROM product_variants v
                JOIN products p ON p.id = v.product_id
                WHERE v.id = ?
            `, [item.variant_id]);

            if (!variant) throw new Error(`Variant ${item.variant_id} not found.`);
            if (variant.stock < item.quantity) throw new Error(`Insufficient stock for ${variant.product_name}.`);

            subtotal += variant.price * item.quantity;
            
            orderItems.push({
                variant_id: variant.id,
                product_name: variant.product_name,
                variant_details: `${variant.weight_value}${variant.weight_unit}`,
                price: variant.price,
                quantity: item.quantity
            });

            // Reduce stock
            await db.run('UPDATE product_variants SET stock = stock - ? WHERE id = ?', [item.quantity, variant.id]);
            
            // Add to audit log
            await db.run('INSERT INTO inventory (variant_id, change_amount, reason) VALUES (?, ?, ?)', 
                [variant.id, -item.quantity, 'Order Placed']
            );
        }

        // Handle settings for shipping (overridden to 0 based on new rules)
        const settingsRows = await db.all('SELECT key, value FROM settings WHERE key IN ("shipping_charge", "free_shipping_threshold")');
        const settings = {};
        settingsRows.forEach(row => settings[row.key] = row.value);

        let shipping_charge = 0; // Forced to free
        let service_charge = 9; // Fixed 9 Rs per order
        let cod_charge = 0; // Keeping variable so total calculation doesn't break

        let discount = 0;
        let coupon_id = null;
        if (coupon_code) {
            const coupon = await db.get('SELECT * FROM coupons WHERE code = ? AND is_active = 1', [coupon_code]);
            if (coupon) {
                // Simplified coupon logic for this iteration
                if (subtotal >= coupon.min_order_amount) {
                    if (coupon.discount_type === 'percentage') {
                        discount = (subtotal * coupon.discount_value) / 100;
                        if (coupon.max_discount_amount && discount > coupon.max_discount_amount) {
                            discount = coupon.max_discount_amount;
                        }
                    } else {
                        discount = coupon.discount_value;
                    }
                    coupon_id = coupon.id;
                }
            }
        }

        const total = subtotal + shipping_charge + cod_charge + service_charge - discount;
        const orderNumber = generateOrderNumber();
        const userId = req.user ? req.user.id : null;
        
        const orderResult = await db.run(`
            INSERT INTO orders (order_number, user_id, address_snapshot, subtotal, discount, shipping_charge, cod_charge, service_charge, total, status, payment_method, coupon_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [orderNumber, userId, JSON.stringify(address), subtotal, discount, shipping_charge, cod_charge, service_charge, total, 'PAYMENT_VERIFICATION_PENDING', payment_method, coupon_id]);

        const orderId = orderResult.lastID;

        // Insert Order Items
        for (const oi of orderItems) {
            await db.run(`
                INSERT INTO order_items (order_id, variant_id, product_name, variant_details, price, quantity)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [orderId, oi.variant_id, oi.product_name, oi.variant_details, oi.price, oi.quantity]);
        }

        // If coupon used, record usage
        if (coupon_id) {
            await db.run('INSERT INTO coupon_usage (coupon_id, user_id, order_id) VALUES (?, ?, ?)', [coupon_id, req.user.id, orderId]);
        }

        await db.exec('COMMIT');

        res.status(201).json({ 
            message: 'Order created successfully.', 
            order_id: orderId,
            order_number: orderNumber,
            total: total
        });
    } catch (error) {
        await db.exec('ROLLBACK');
        console.error('Checkout error:', error);
        res.status(400).json({ error: error.message || 'Checkout failed.' });
    }
});

// Upload UPI Payment Proof
router.post('/:id/payment-proof', optionalAuthenticateToken, upload.single('screenshot'), async (req, res) => {
    try {
        const { utr_number } = req.body;
        const orderId = req.params.id;

        if (!utr_number || !req.file) {
            return res.status(400).json({ error: 'UTR number and screenshot are required.' });
        }

        const db = await getDb();
        
        // Verify order belongs to user and is awaiting proof
        let order;
        if (req.user) {
            order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ? AND payment_method = "UPI"', [orderId, req.user.id]);
        } else {
            order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id IS NULL AND payment_method = "UPI"', [orderId]);
        }

        if (!order) {
            return res.status(404).json({ error: 'Order not found or invalid payment method.' });
        }

        const proofUrl = `/uploads/${req.file.filename}`;

        // Insert into payments table
        await db.run(`
            INSERT INTO payments (order_id, utr_number, proof_image_url) 
            VALUES (?, ?, ?)
        `, [orderId, utr_number, proofUrl]);

        // Update order payment status
        await db.run('UPDATE orders SET payment_status = "PENDING_VERIFICATION" WHERE id = ?', [orderId]);

        res.json({ message: 'Payment proof submitted successfully and is pending verification.' });
    } catch (error) {
        console.error('Payment proof error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get user orders
router.get('/my-orders', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const orders = await db.all(`
            SELECT o.*, oc.status as cancel_request_status 
            FROM orders o 
            LEFT JOIN order_cancellations oc ON o.id = oc.order_id 
            WHERE o.user_id = ? 
            ORDER BY o.created_at DESC
        `, [req.user.id]);
        
        // Fetch items for each order
        for (let order of orders) {
            order.items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
        }
        
        res.json(orders);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Request Cancellation
router.post('/:id/cancel-request', authenticateToken, async (req, res) => {
    try {
        const { refund_gpay_number } = req.body;
        const orderId = req.params.id;

        if (!refund_gpay_number) {
            return res.status(400).json({ error: 'GPay number is required for refund.' });
        }

        const db = await getDb();
        const order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [orderId, req.user.id]);

        if (!order) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        if (['SHIPPED', 'DELIVERED', 'CANCELLED'].includes(order.status)) {
            return res.status(400).json({ error: 'Order cannot be cancelled at this stage.' });
        }

        await db.run(
            'INSERT INTO order_cancellations (order_id, refund_gpay_number) VALUES (?, ?)',
            [orderId, refund_gpay_number]
        );

        res.json({ message: 'Cancellation request submitted.' });
    } catch (error) {
        if (error.message.includes('UNIQUE constraint failed')) {
            return res.status(400).json({ error: 'Cancellation already requested for this order.' });
        }
        console.error('Cancel request error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get single order details
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        
        if (!order) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
        
        // Check if there is a payment proof
        const payment = await db.get('SELECT utr_number, proof_image_url, status FROM payments WHERE order_id = ?', [order.id]);

        res.json({
            ...order,
            items,
            payment
        });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

module.exports = router;
