const API_BASE = '/api';

const api = {
    // Utility to handle JSON fetch and errors
    async fetchJSON(url, options = {}) {
        const token = localStorage.getItem('token');
        const headers = {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` }),
            ...options.headers
        };

        const response = await fetch(`${API_BASE}${url}`, { ...options, headers });
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Something went wrong');
        }

        return data;
    },

    // Utility for FormData (File Uploads)
    async fetchFormData(url, formData, method = 'POST') {
        const token = localStorage.getItem('token');
        const headers = {
            ...(token && { 'Authorization': `Bearer ${token}` })
        };

        const response = await fetch(`${API_BASE}${url}`, {
            method,
            headers,
            body: formData
        });

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Something went wrong');
        }
        return data;
    },

    // Auth
    async login(email, password) {
        return this.fetchJSON('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
    },

    async register(userData) {
        return this.fetchJSON('/auth/register', {
            method: 'POST',
            body: JSON.stringify(userData)
        });
    },

    async getProfile() {
        return this.fetchJSON('/auth/me');
    },

    logout() {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/?login=true';
    },

    isLoggedIn() {
        return !!localStorage.getItem('token');
    },

    getUser() {
        const user = localStorage.getItem('user');
        return user ? JSON.parse(user) : null;
    },

    // Products
    async getProducts() {
        return this.fetchJSON('/products');
    },

    async getProductBySlug(slug) {
        return this.fetchJSON(`/products/${slug}`);
    },

    // Settings
    async getSettings() {
        return this.fetchJSON('/settings');
    },

    // Cart Management (Local Storage based)
    getCart() {
        const cart = localStorage.getItem('cart');
        return cart ? JSON.parse(cart) : [];
    },

    async addToCart(variant, product, quantity = 1) {
        const cart = this.getCart();
        const existing = cart.find(item => item.variant_id === variant.id);
        
        let newQty = quantity;
        if (existing) {
            newQty = existing.quantity + quantity;
            if (newQty > 6) newQty = 6;
            existing.quantity = newQty;
        } else {
            if (newQty > 6) newQty = 6;
            cart.push({
                variant_id: variant.id,
                product_id: product.id,
                category_id: product.category_id,
                product_name: product.name,
                variant_details: `${variant.weight_value}${variant.weight_unit}`,
                price: variant.price,
                image: product.images && product.images[0] ? product.images[0].image_url : '',
                quantity: newQty
            });
        }
        
        localStorage.setItem('cart', JSON.stringify(cart));
        this.updateCartCount();
        ui.showToast('Added to cart successfully!');

        if (this.isLoggedIn()) {
            try {
                await this.fetchJSON('/cart', {
                    method: 'POST',
                    body: JSON.stringify({ variant_id: variant.id, quantity: newQty })
                });
            } catch (e) {
                console.error('Failed to sync add to cart', e);
            }
        }
    },

    async updateCartItem(variant_id, quantity) {
        let cart = this.getCart();
        if (quantity <= 0) {
            cart = cart.filter(item => item.variant_id !== variant_id);
        } else {
            const item = cart.find(item => item.variant_id === variant_id);
            if (item) item.quantity = quantity;
        }
        localStorage.setItem('cart', JSON.stringify(cart));
        this.updateCartCount();

        if (this.isLoggedIn()) {
            try {
                await this.fetchJSON('/cart', {
                    method: 'POST',
                    body: JSON.stringify({ variant_id, quantity })
                });
            } catch (e) {
                console.error('Failed to sync update cart item', e);
            }
        }
    },

    async clearCart() {
        localStorage.removeItem('cart');
        this.updateCartCount();

        if (this.isLoggedIn()) {
            try {
                await this.fetchJSON('/cart', { method: 'DELETE' });
            } catch (e) {
                console.error('Failed to clear cart on server', e);
            }
        }
    },

    async fetchCart() {
        if (!this.isLoggedIn()) return;
        try {
            const dbCart = await this.fetchJSON('/cart');
            localStorage.setItem('cart', JSON.stringify(dbCart));
            this.updateCartCount();
        } catch (e) {
            console.error('Failed to fetch cart from server', e);
        }
    },

    async syncCart() {
        const localCart = this.getCart();
        try {
            const dbCart = await this.fetchJSON('/cart/sync', {
                method: 'POST',
                body: JSON.stringify({ localCart })
            });
            localStorage.setItem('cart', JSON.stringify(dbCart));
            this.updateCartCount();
        } catch (e) {
            console.error('Failed to sync cart during login', e);
        }
    },

    updateCartCount() {
        const cart = this.getCart();
        const count = cart.reduce((sum, item) => sum + item.quantity, 0);
        const badges = document.querySelectorAll('.cart-count');
        badges.forEach(b => b.textContent = count);
    },
    
    // Checkout
    async getAddresses() {
        return this.fetchJSON('/auth/addresses');
    },

    async addAddress(addressData) {
        return this.fetchJSON('/auth/addresses', {
            method: 'POST',
            body: JSON.stringify(addressData)
        });
    },

    async updateAddress(id, addressData) {
        return this.fetchJSON(`/auth/address/${id}`, {
            method: 'PUT',
            body: JSON.stringify(addressData)
        });
    },

    async createOrder(checkoutData) {
        return this.fetchJSON('/orders', {
            method: 'POST',
            body: JSON.stringify(checkoutData)
        });
    },
    
    async uploadPaymentProof(orderId, utr, file) {
        const formData = new FormData();
        formData.append('utr_number', utr);
        formData.append('screenshot', file);
        return this.fetchFormData(`/orders/${orderId}/payment-proof`, formData);
    }
};

// UI Utilities
const ui = {
    showToast(message, type = 'success') {
        let container = document.querySelector('.toast-container');
        if (!container) {
            container = document.createElement('div');
            container.className = 'toast-container';
            document.body.appendChild(container);
        }

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;

        container.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    },

    formatCurrency(amount) {
        return new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            minimumFractionDigits: 0
        }).format(amount);
    },
    
    setupNavbar() {
        const navLinks = document.querySelector('.nav-links');
        if(!navLinks) return;
        
        if (api.isLoggedIn()) {
            const user = api.getUser();
            const isAdmin = user && user.role === 'admin';
            let html = `
                <a href="/">Store</a>
                ${isAdmin ? '' : '<a href="/cart.html">Cart (<span class="cart-count">0</span>)</a>'}
                ${isAdmin ? '' : '<a href="/profile.html">My Account</a>'}
            `;
            if (isAdmin) {
                html += `<a href="/admin/index.html">Admin</a>`;
            }
            html += `<a href="#" onclick="api.logout(); return false;">Logout</a>`;
            navLinks.innerHTML = html;
        } else {
            navLinks.innerHTML = `
                <a href="/">Store</a>
                <a href="#" onclick="ui.toggleLoginDrawer(); return false;" class="btn btn-outline" style="padding: 5px 15px;">Login</a>
            `;
        }
        api.updateCartCount();

        // Check if redirected from login.html
        if (window.location.search.includes('login=true')) {
            // Give a tiny delay to ensure DOM is fully ready
            setTimeout(() => ui.toggleLoginDrawer(), 100);
            
            // Clean up the URL so it doesn't reopen on refresh
            const url = new URL(window.location);
            url.searchParams.delete('login');
            window.history.replaceState({}, document.title, url.toString() || '/');
        }
    },

    toggleLoginDrawer() {
        let drawer = document.getElementById('loginDrawer');
        let overlay = document.getElementById('loginDrawerOverlay');
        
        if (!drawer) {
            // Create overlay
            overlay = document.createElement('div');
            overlay.id = 'loginDrawerOverlay';
            overlay.className = 'drawer-overlay';
            overlay.onclick = () => ui.toggleLoginDrawer();
            document.body.appendChild(overlay);

            // Create drawer
            drawer = document.createElement('div');
            drawer.id = 'loginDrawer';
            drawer.className = 'side-drawer';
            drawer.innerHTML = `
                <div class="drawer-header" style="border-bottom: none; padding-bottom: 0;">
                    <h2 style="font-size: 1.8rem; font-weight: 700; color: #333;">Sign in</h2>
                    <button class="drawer-close" onclick="ui.toggleLoginDrawer()" style="font-size: 1rem; color: #333; display: flex; align-items: center; gap: 5px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> 
                        Close
                    </button>
                </div>
                <div class="drawer-body" style="padding-top: 15px;">
                    <form id="drawerLoginForm">
                        <div class="form-group" style="margin-bottom: 25px;">
                            <label class="form-label" style="font-weight: 400; color: #555;">Username or email address <span style="color: red;">*</span></label>
                            <input type="text" id="drawerEmail" class="form-control" style="border-radius: 30px; padding: 12px 20px; border: 1px solid #ccc; font-size: 1rem;" required>
                        </div>
                        <div class="form-group" style="margin-bottom: 25px;">
                            <label class="form-label" style="font-weight: 400; color: #555;">Password <span style="color: red;">*</span></label>
                            <div class="password-wrapper">
                                <input type="password" id="drawerPassword" class="form-control" style="border-radius: 30px; padding: 12px 20px; border: 1px solid #ccc; font-size: 1rem;" required>
                                <button type="button" class="toggle-password" onclick="togglePassword('drawerPassword', this)" aria-label="Toggle password visibility" style="right: 20px;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#777" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                        <circle cx="12" cy="12" r="3"></circle>
                                    </svg>
                                </button>
                            </div>
                        </div>
                        <button type="submit" class="btn" style="width: 100%; margin-top: 10px; background-color: #1b4d22; color: white; border-radius: 30px; padding: 15px; font-weight: 700; letter-spacing: 0.5px; border: none;">LOG IN</button>
                        
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 20px; font-size: 0.95rem;">
                            <label style="display: flex; align-items: center; gap: 8px; color: #555; cursor: pointer;">
                                <input type="checkbox" style="width: 16px; height: 16px; accent-color: #1b4d22;"> Remember me
                            </label>
                            <a href="https://wa.me/916382229393?text=Hello,%20I%20forgot%20my%20password%20for%20my%20Idukki%20Roots%20account.%20Could%20you%20please%20reset%20it%20for%20me?" target="_blank" style="color: #1b4d22; text-decoration: none;">Lost your password?</a>
                        </div>
                    </form>
                    
                    <div style="text-align: center; margin-top: 60px; border-top: 1px solid #eee; padding-top: 40px;">
                        <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="#ddd" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 15px;">
                            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                            <circle cx="12" cy="7" r="4"></circle>
                        </svg>
                        <h3 style="font-size: 1.1rem; color: #333; margin-bottom: 20px; font-weight: 600;">No account yet?</h3>
                        <a href="/register.html" style="color: #333; font-weight: 700; text-transform: uppercase; text-decoration: none; border-bottom: 2px solid #333; padding-bottom: 2px; font-size: 0.95rem;">CREATE AN ACCOUNT</a>
                    </div>
                </div>
            `;
            document.body.appendChild(drawer);

            document.getElementById('drawerLoginForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                const btn = e.target.querySelector('button');
                btn.disabled = true;
                btn.textContent = 'Logging in...';

                try {
                    const res = await api.login(
                        document.getElementById('drawerEmail').value,
                        document.getElementById('drawerPassword').value
                    );
                    
                    localStorage.setItem('token', res.token);
                    localStorage.setItem('user', JSON.stringify(res.user));
                    
                    await api.syncCart();
                    
                    if (res.user.role === 'admin') {
                        window.location.href = '/admin/index.html';
                    } else {
                        window.location.reload();
                    }
                } catch (error) {
                    ui.showToast(error.message, 'error');
                    btn.disabled = false;
                    btn.textContent = 'Login';
                }
            });
        }
        
        const isActive = drawer.classList.contains('active');
        if (isActive) {
            drawer.classList.remove('active');
            overlay.classList.remove('active');
        } else {
            drawer.classList.add('active');
            overlay.classList.add('active');
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    ui.setupNavbar();
    if (api.isLoggedIn()) {
        api.fetchCart();
    }
});
