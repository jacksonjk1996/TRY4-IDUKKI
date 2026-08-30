require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const { getDb } = require('./src/db/db');

// Import routes (we will create these next)
const authRoutes = require('./src/routes/auth');
const productRoutes = require('./src/routes/products');
const orderRoutes = require('./src/routes/orders');
const adminRoutes = require('./src/routes/admin');
const settingsRoutes = require('./src/routes/settings');
const cartRoutes = require('./src/routes/cart');

const app = express();
const PORT = process.env.PORT || 5000;

// Security Middlewares
app.use(helmet({
    contentSecurityPolicy: false // Disable CSP for vanilla JS frontend simplicity during development, enable for strict prod later
}));

const corsOptions = {
    origin: process.env.FRONTEND_URL || '*', // Should be restricted in production (.env)
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files (Frontend)
app.use(express.static(path.join(__dirname, 'public')));
// Serve uploaded images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health Check Endpoint (Render specific)
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/cart', cartRoutes);

// 404 Handler for APIs
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
});

// Catch-all route to serve the frontend (SPA-like routing or just returning index)
app.use((req, res, next) => {
    // Skip if it's an API route (should have been caught by 404 above)
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error(err.stack);
    const status = err.status || 500;
    // Don't leak stack traces to client
    res.status(status).json({ 
        error: process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message 
    });
});

// Start Server & Initialize DB
async function startServer() {
    try {
        await getDb(); // Initialize SQLite connection and schemas
        
        app.listen(PORT, () => {
            console.log(`Server is running on port ${PORT}`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer();
