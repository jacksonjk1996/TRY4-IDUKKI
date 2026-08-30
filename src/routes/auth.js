const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { getDb } = require('../db/db');
const { JWT_SECRET, authenticateToken } = require('../middlewares/auth');

// Rate limiting for auth routes to prevent brute force
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20, // limit each IP to 20 requests per windowMs
    message: { error: 'Too many requests, please try again later.' }
});

router.use(authLimiter);

// User Registration
router.post('/register', async (req, res) => {
    try {
        const { email, password, first_name, last_name, phone } = req.body;

        if (!email || !password || !first_name || !last_name) {
            return res.status(400).json({ error: 'Missing required fields.' });
        }

        const db = await getDb();

        // Check if user exists by email
        const existingEmail = await db.get('SELECT id FROM users WHERE email = ?', [email]);
        if (existingEmail) {
            return res.status(409).json({ error: 'Email already in use.' });
        }

        // Check if user exists by phone
        if (phone) {
            const existingPhone = await db.get('SELECT id FROM users WHERE phone = ?', [phone]);
            if (existingPhone) {
                return res.status(409).json({ error: 'Phone number already in use.' });
            }
        }

        const passwordHash = await bcrypt.hash(password, 10);

        const result = await db.run(
            'INSERT INTO users (email, password_hash, first_name, last_name, phone, role) VALUES (?, ?, ?, ?, ?, ?)',
            [email, passwordHash, first_name, last_name, phone || null, 'customer']
        );

        res.status(201).json({ message: 'User registered successfully.', userId: result.lastID });
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// User Login
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required.' });
        }

        const db = await getDb();
        const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);

        if (!user) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }

        const isValid = await bcrypt.compare(password, user.password_hash);
        if (!isValid) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }

        // Generate JWT
        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role, name: user.first_name },
            JWT_SECRET,
            { expiresIn: '7d' } // Token valid for 7 days
        );

        res.json({
            message: 'Login successful.',
            token,
            user: {
                id: user.id,
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                role: user.role
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Get Current User Profile (Protected)
router.get('/me', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const user = await db.get(
            'SELECT id, email, first_name, last_name, phone, role, created_at FROM users WHERE id = ?',
            [req.user.id]
        );

        if (!user) {
            return res.status(404).json({ error: 'User not found.' });
        }

        res.json(user);
    } catch (error) {
        console.error('Fetch profile error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Update Profile
router.put('/me', authenticateToken, async (req, res) => {
    try {
        const { first_name, last_name, phone } = req.body;
        const db = await getDb();
        
        await db.run(
            'UPDATE users SET first_name = ?, last_name = ?, phone = ? WHERE id = ?',
            [first_name, last_name, phone, req.user.id]
        );
        
        res.json({ message: 'Profile updated successfully.' });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Address Management
router.get('/addresses', authenticateToken, async (req, res) => {
    try {
        const db = await getDb();
        const addresses = await db.all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
        res.json(addresses);
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

router.post('/addresses', authenticateToken, async (req, res) => {
    try {
        const { full_name, email, phone, address_line1, address_line2, city, state, postal_code } = req.body;
        const db = await getDb();
        
        // If it's the first address, make it default
        const count = await db.get('SELECT COUNT(*) as cnt FROM addresses WHERE user_id = ?', [req.user.id]);
        const is_default = count.cnt === 0 ? 1 : 0;
        
        const result = await db.run(
            'INSERT INTO addresses (user_id, full_name, email, phone, address_line1, address_line2, city, state, postal_code, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [req.user.id, full_name, email || null, phone, address_line1, address_line2, city, state, postal_code, is_default]
        );
        
        res.status(201).json({ message: 'Address added.', id: result.lastID });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Edit Address
router.put('/address/:id', authenticateToken, async (req, res) => {
    try {
        const { full_name, email, phone, address_line1, address_line2, city, state, postal_code } = req.body;
        
        if (!full_name || !phone || !address_line1 || !city || !state || !postal_code) {
            return res.status(400).json({ error: 'All fields except Address Line 2 and Email are required.' });
        }
        
        const db = await getDb();
        // Verify ownership
        const addr = await db.get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        if (!addr) {
            return res.status(404).json({ error: 'Address not found or unauthorized.' });
        }

        await db.run(
            'UPDATE addresses SET full_name = ?, email = ?, phone = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?, postal_code = ? WHERE id = ?',
            [full_name, email || null, phone, address_line1, address_line2, city, state, postal_code, req.params.id]
        );
        
        res.json({ message: 'Address updated successfully.' });
    } catch (error) {
        res.status(500).json({ error: 'Internal server error.' });
    }
});

module.exports = router;
