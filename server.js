// --- Importing Libraries ---
require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const connectDB = require('./database');
const Restaurant = require('./models/Restaurant');
const User = require('./models/User');
const Order = require('./models/Order');
const razorpay = require('./config/razorpay');

const app = express();
const port = 3001;

// --- Database Connection ---
connectDB();

// --- Middleware ---
app.use(cors());
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// --- Session Management ---
app.use(session({
    secret: process.env.SESSION_SECRET || 'a very secret key',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI }),
    cookie: { maxAge: 1000 * 60 * 60 * 24 } // 1 day
}));

// Middleware to make user and cart info available to all templates
app.use((req, res, next) => {
    res.locals.user = req.session.user;
    res.locals.cart = req.session.cart || { items: {}, total: 0 };
    next();
});


// Welcome & Auth Routes
app.get('/', (req, res) => res.render('pages/welcome', { title: 'Welcome' }));
app.get('/login', (req, res) => res.render('pages/customer_login', { title: 'Login', error: req.query.error }));
app.get('/signup', (req, res) => res.render('pages/customer_signup', { title: 'Sign Up' }));

app.post('/signup', async (req, res) => {
    const { fullname, email, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({ name: fullname, email, password: hashedPassword });
        await user.save();
        req.session.user = { id: user._id, name: user.name, email: user.email, isRestaurant: false };
        res.redirect('/home');
    } catch (error) {
        console.error("Signup Error:", error);
        res.redirect('/signup?error=1');
    }
});

app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (user && await bcrypt.compare(password, user.password)) {
        req.session.user = { id: user._id, name: user.name, email: user.email, isRestaurant: false };
        req.session.cart = { restaurantId: null, restaurantName: '', items: {}, total: 0 };
        res.redirect('/home');
    } else {
        res.redirect('/login?error=1');
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/');
    });
});

// Search suggestions endpoint
app.get('/api/search/suggestions', async (req, res) => {
    console.log('Search term received:', req.query.term);
    try {
        const searchTerm = req.query.term || '';
        console.log('Searching for:', searchTerm);
        
        if (!searchTerm) {
            console.log('No search term provided, returning empty array');
            return res.json([]);
        }

        const query = {
            $or: [
                { name: { $regex: searchTerm, $options: 'i' } },
                { 'cuisines': { $regex: searchTerm, $options: 'i' } }
            ]
        };
        
        console.log('MongoDB query:', JSON.stringify(query, null, 2));
        
        const restaurants = await Restaurant.find(query)
            .limit(5)
            .select('name cuisines')
            .lean();
            
        console.log('Found restaurants:', restaurants.length);
        res.json(restaurants);
    } catch (error) {
        console.error('Error in search suggestions:', error);
        res.status(500).json({ error: 'Error fetching suggestions' });
    }
});

// Test database connection
app.get('/test-db', async (req, res) => {
    try {
        const count = await Restaurant.countDocuments();
        res.send(`Database connection successful. Found ${count} restaurants.`);
    } catch (error) {
        res.status(500).send('Database connection error: ' + error.message);
    }
});

// Customer App Routes
app.get('/home', async (req, res) => {
    if (!req.session.user || req.session.user.isRestaurant) return res.redirect('/login');
    
    const searchQuery = req.query.search || '';
    let query = {};
    
    console.log('Search query:', searchQuery);
    
    if (searchQuery) {
        query = {
            $or: [
                { name: { $regex: searchQuery, $options: 'i' } },
                { 'cuisines': { $regex: searchQuery, $options: 'i' } },
                { 'location.area': { $regex: searchQuery, $options: 'i' } }
            ]
        };
        console.log('MongoDB query:', JSON.stringify(query, null, 2));
    }
    
    try {
        const restaurants = await Restaurant.find(query);
        res.render('pages/customer_home', { 
            title: 'Home', 
            restaurants,
            query: req.query,
            searchQuery: searchQuery
        });
    } catch (error) {
        console.error('Error fetching restaurants:', error);
        res.status(500).send('Error loading restaurants');
    }
});

app.get('/menu/:id', async (req, res) => {
    if (!req.session.user || req.session.user.isRestaurant) return res.redirect('/login');
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) return res.status(404).send('Restaurant not found');
        res.render('pages/menu', { title: restaurant.name, restaurant });
    } catch (error) {
        res.status(500).send("Error fetching menu");
    }
});

app.get('/cart', (req, res) => {
    if (!req.session.user || req.session.user.isRestaurant) return res.redirect('/login');
    res.render('pages/cart', { title: 'Your Cart' });
});

app.get('/checkout', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    if (!req.session.cart || Object.keys(req.session.cart.items).length === 0) {
        return res.redirect('/cart');
    }
    
    // Get user with addresses
    const user = await User.findById(req.session.user.id);
    
    res.render('pages/checkout', { 
        title: 'Checkout', 
        paymentError: req.query.error,
        user
    });
});

app.post('/checkout', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    
    try {
        const { paymentMethod, addressId, razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body;
        const cart = req.session.cart;
        
        if (!cart || !cart.restaurantId || Object.keys(cart.items).length === 0) {
            return res.redirect('/cart');
        }
        
        // Get the selected address
        const user = await User.findById(req.session.user.id);
        let deliveryAddress = null;
        
        if (addressId && user.addresses) {
            deliveryAddress = user.addresses.id(addressId);
            if (!deliveryAddress) {
                return res.redirect('/checkout?error=address');
            }
        } else {
            return res.redirect('/checkout?error=address');
        }
        
        // For Razorpay payments, verify the signature
        let paymentVerified = true;
        if (paymentMethod === 'razorpay') {
            if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
                return res.redirect('/checkout?error=payment');
            }
            
            // Verify the payment signature
            const sign = razorpay_order_id + '|' + razorpay_payment_id;
            const expectedSignature = crypto
                .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
                .update(sign)
                .digest('hex');
                
            if (expectedSignature !== razorpay_signature) {
                paymentVerified = false;
                return res.redirect('/checkout?error=payment_verification');
            }
        }
        
        // Generate a unique order number
        const orderNumber = await Order.generateOrderNumber();
        
        // Calculate tax and grand total
        const deliveryFee = 40;
        const tax = cart.total * 0.05;
        let grandTotal = cart.total + deliveryFee + tax;
        
        // Round up to the nearest integer for COD orders
        if (paymentMethod === 'cod') {
            grandTotal = Math.ceil(grandTotal);
        }
        
        // Create order items array from cart items
        const orderItems = Object.values(cart.items).map(item => ({
            name: item.name,
            price: item.price,
            quantity: item.quantity,
            itemId: item.id
        }));
        
        // Create and save the new order
        const newOrder = new Order({
            orderNumber,
            user: req.session.user.id,
            restaurant: cart.restaurantId,
            items: orderItems,
            deliveryAddress: {
                type: deliveryAddress.type,
                line1: deliveryAddress.line1,
                line2: deliveryAddress.line2
            },
            total: cart.total,
            deliveryFee,
            tax,
            grandTotal,
            status: 'new',
            paymentMethod,
            paymentStatus: paymentMethod === 'razorpay' ? 'paid' : 'pending',
            razorpayOrderId: razorpay_order_id || null,
            razorpayPaymentId: razorpay_payment_id || null,
            paymentDate: paymentMethod === 'razorpay' ? new Date() : null
        });
        
        await newOrder.save();
        
        // Update user's order history
        await User.findByIdAndUpdate(
            req.session.user.id,
            { $push: { orderHistory: newOrder._id } }
        );
        
        // Update restaurant's orders
        await Restaurant.findByIdAndUpdate(
            cart.restaurantId,
            { $push: { orders: newOrder._id } }
        );
        
        // Clear the cart
        req.session.cart = null;
        
        // Redirect to order tracking page
        res.redirect(`/track-order/${newOrder._id}`);
    } catch (error) {
        console.error('Error processing checkout:', error);
        res.status(500).send('Error processing your order. Please try again.');
    }
});

app.get('/dashboard', async (req, res) => {
    if (!req.session.user || req.session.user.isRestaurant) return res.redirect('/login');
    const user = await User.findById(req.session.user.id);
    const favoriteRestaurants = await Restaurant.find().limit(4);
    
    // Fetch user's order history with populated restaurant details
    const orders = await Order.find({ user: req.session.user.id })
        .populate('restaurant', 'name')
        .sort({ createdAt: -1 });
    
    res.render('pages/dashboard', { 
        title: 'My Account',
        user,
        favoriteRestaurants,
        orders
    });
});


// --- API ROUTES(CART LOGIC) ---
app.post('/api/cart/add', async (req, res) => {
    try {
        if (!req.session.user) return res.status(401).json({ error: 'Please log in' });

        const { itemId, restaurantId } = req.body;
        const restaurant = await Restaurant.findById(restaurantId);
        if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

        let menuItem = null;
        for (const category of restaurant.menu) {
            const found = category.items.find(item => item._id.toString() === itemId);
            if (found) {
                menuItem = found;
                break;
            }
        }
        if (!menuItem) return res.status(404).json({ error: 'Item not found in menu' });
        
        // Initialize cart if it doesn't exist
        if (!req.session.cart) {
            req.session.cart = { restaurantId: null, restaurantName: '', items: {}, total: 0 };
        }
        const cart = req.session.cart;

        if (cart.restaurantId && cart.restaurantId !== restaurantId) {
            return res.status(409).json({ message: `Your cart contains items from ${cart.restaurantName}. Start a new cart to add items from ${restaurant.name}.` });
        }

        cart.restaurantId = restaurantId;
        cart.restaurantName = restaurant.name;

        if (cart.items[itemId]) {
            cart.items[itemId].quantity++;
        } else {
            cart.items[itemId] = { id: itemId, name: menuItem.name, price: menuItem.price, quantity: 1 };
        }
        
        cart.total = Object.values(cart.items).reduce((sum, item) => sum + (item.price * item.quantity), 0);
        
        req.session.save(); // Explicitly save the session
        res.json({ success: true, cart });
    } catch (error) {
        console.error("Error adding to cart:", error);
        res.status(500).json({ error: 'Server error while adding to cart' });
    }
});

app.post('/api/cart/update', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please log in' });
    const { itemId, change } = req.body;
    const cart = req.session.cart;
    if (cart && cart.items[itemId]) {
        cart.items[itemId].quantity += change;
        if (cart.items[itemId].quantity <= 0) {
            delete cart.items[itemId];
        }
    }
    if (Object.keys(cart.items).length === 0) {
        cart.restaurantId = null;
        cart.restaurantName = '';
    }
    cart.total = Object.values(cart.items).reduce((sum, item) => sum + (item.price * item.quantity), 0);
    req.session.save();
    res.json({ success: true, cart });
});

// app.post('/api/cart/clear-and-add', async (req, res) => {
//     // Clear the cart first
//     req.session.cart = { restaurantId: null, restaurantName: '', items: {}, total: 0 };
    
//     // Now, call the add logic again by directly invoking the function
//     await app._router.handle({ method: 'POST', url: '/api/cart/add', body: req.body, session: req.session }, { 
//         json: (data) => res.json(data),
//         status: (code) => ({ json: (data) => res.status(code).json(data) })
//     }, () => {});
// });

app.post('/api/cart/clear-and-add', async (req, res) => {
    try {
        if (!req.session.user) return res.status(401).json({ error: 'Please log in' });

        // Clear cart
        req.session.cart = { restaurantId: null, restaurantName: '', items: {}, total: 0 };

        // Reuse add logic
        const { itemId, restaurantId } = req.body;

        const restaurant = await Restaurant.findById(restaurantId);
        if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

        let menuItem;
        for (const category of restaurant.menu) {
            const found = category.items.find(i => i._id.toString() === itemId);
            if (found) {
                menuItem = found;
                break;
            }
        }

        if (!menuItem) return res.status(404).json({ error: 'Item not found' });

        req.session.cart.restaurantId = restaurantId;
        req.session.cart.restaurantName = restaurant.name;
        req.session.cart.items[itemId] = {
            id: itemId,
            name: menuItem.name,
            price: menuItem.price,
            quantity: 1
        };

        req.session.cart.total = menuItem.price;
        req.session.save();

        res.json({ success: true, cart: req.session.cart });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});


// Search suggestions endpoint
app.get('/api/search/suggestions', async (req, res) => {
    try {
        const searchTerm = req.query.term || '';
        if (!searchTerm) return res.json([]);

        const restaurants = await Restaurant.find({
            $or: [
                { name: { $regex: searchTerm, $options: 'i' } },
                { 'cuisines': { $regex: searchTerm, $options: 'i' } }
            ]
        }).limit(5).select('name cuisines');

        res.json(restaurants);
    } catch (error) {
        console.error('Error fetching search suggestions:', error);
        res.status(500).json({ error: 'Error fetching suggestions' });
    }
});

// --- RESTAURANT PORTAL ---
app.get('/restaurant_login', (req, res) => res.render('pages/restaurant_login', { title: 'Partner Login', error: req.query.error }));
app.get('/restaurant_signup', (req, res) => res.render('pages/restaurant_signup', { title: 'Partner Signup' }));
app.post('/restaurant_signup', async (req, res) => {
    const { restaurantName, email, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const newRestaurant = new Restaurant({
            name: restaurantName,
            email,
            password: hashedPassword,
            cuisine: 'Not Set',
            rating: 4.0,
            deliveryTime: "20-25",
            image: "https://placehold.co/600x400/orange/white?text=My+Restaurant",
            menu: []
        });
        await newRestaurant.save();
        res.redirect('/restaurant_login');
    } catch(err) {
        res.redirect('/restaurant_signup?error=1');
    }
});

app.post('/restaurant_login', async (req, res) => {
    const { email, password } = req.body;
    const restaurant = await Restaurant.findOne({ email });
    if (restaurant && await bcrypt.compare(password, restaurant.password)) {
        req.session.user = { id: restaurant._id, name: restaurant.name, isRestaurant: true };
        res.redirect('/restaurant_dashboard');
    } else {
        res.redirect('/restaurant_login?error=1');
    }
});

app.get('/restaurant_dashboard', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const restaurant = await Restaurant.findById(req.session.user.id).populate('orders');
        if (!restaurant) throw new Error("Restaurant not found");

        const date = new Date();
        const timeOptions = { hour: 'numeric', minute: 'numeric', hour12: true };
        const greeting = `Here's your live look for ${date.toLocaleDateString('en-US', {weekday: 'long'})}, ${date.toLocaleTimeString('en-US', timeOptions)}`;

        // Get new orders (status = 'new')
        const newOrders = restaurant.orders.filter(order => order.status === 'new').length;
        
        // Get orders completed today
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const completedToday = restaurant.orders.filter(order => 
            order.status === 'completed' && 
            new Date(order.createdAt) >= today
        ).length;
        
        // Get orders delivered today
        const deliveredToday = restaurant.orders.filter(order => 
            order.status === 'delivered' && 
            new Date(order.createdAt) >= today
        ).length;

        // Get menu items count
        const menuItemsCount = restaurant.menu.reduce((sum, cat) => sum + cat.items.length, 0);

        // Get live orders (new and preparing)
        const liveOrders = restaurant.orders
            .filter(order => ['new', 'preparing'].includes(order.status))
            .sort((a, b) => b.createdAt - a.createdAt); // Sort by newest first

        res.render('pages/restaurant_dashboard', {
            title: 'Kitchen Dashboard',
            name: restaurant.name,
            greeting,
            stats: { 
                newOrders, 
                completedToday, 
                deliveredToday,
                menuItems: menuItemsCount 
            },
            liveOrders,
            activePage: 'dashboard'
        });
    } catch (error) {
        console.error("Error loading restaurant dashboard:", error);
        res.status(500).send("Server error");
    }
});

app.get('/restaurant/orders', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const restaurant = await Restaurant.findById(req.session.user.id).populate({
            path: 'orders',
            populate: {
                path: 'user',
                select: 'name email'
            }
        });
        
        if (!restaurant) throw new Error('Restaurant not found');
        
        // Group orders by status
        const newOrders = restaurant.orders.filter(order => order.status === 'new');
        const preparingOrders = restaurant.orders.filter(order => order.status === 'preparing');
        const completedOrders = restaurant.orders.filter(order => order.status === 'completed');
        const deliveredOrders = restaurant.orders.filter(order => order.status === 'delivered');
        
        res.render('pages/restaurant_orders', {
            title: 'Live Orders',
            name: restaurant.name,
            newOrders,
            preparingOrders,
            completedOrders,
            deliveredOrders,
            activePage: 'orders'
        });
    } catch (error) {
        console.error("Error loading orders:", error);
        res.status(500).send("An error occurred while loading orders");
    }
});

// Update order status
app.post('/restaurant/orders/:orderId/status', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { orderId } = req.params;
        const { status } = req.body;
        
        // Validate status
        if (!['new', 'preparing', 'completed', 'delivered'].includes(status)) {
            return res.status(400).send('Invalid status');
        }
        
        // Get the order to check payment method
        const order = await Order.findById(orderId);
        
        // Update object to apply to the order
        const updateData = { status };
        
        // If order is being marked as delivered and it's COD, set payment date
        if (status === 'delivered' && order && order.paymentMethod === 'cod') {
            updateData.paymentDate = new Date();
            // Also update payment status for COD orders
            updateData.paymentStatus = 'paid';
        }
        
        // Update the order with all changes
        await Order.findByIdAndUpdate(orderId, updateData);
        
        res.redirect('/restaurant/orders');
    } catch (error) {
        console.error('Error updating order status:', error);
        res.status(500).send('Error updating order status');
    }
});

// Restaurant: Menu Manager
app.get('/restaurant/menu-manager', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        res.render('pages/restaurant_menu_manager', {
            title: 'Menu Manager',
            name: restaurant.name,
            restaurant,
            activePage: 'menu'
        });
    } catch (error) {
        console.error('Failed to load menu manager page:', error);
        res.status(500).send('Error loading menu manager');
    }
});

// Restaurant: Profile Edit
app.get('/restaurant/profile', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        res.render('pages/restaurant_profile', {
            title: 'Edit Profile',
            restaurant,
            activePage: 'profile'
        });
    } catch (error) {
        console.error('Failed to load profile page:', error);
        res.status(500).send('Error loading profile');
    }
});

app.post('/restaurant/profile', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { name, image, cuisine, deliveryTime } = req.body;
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        if (name && name.trim()) restaurant.name = name.trim();
        if (image && image.trim()) restaurant.image = image.trim();
        if (cuisine && cuisine.trim()) restaurant.cuisine = cuisine.trim();
        if (deliveryTime && deliveryTime.trim()) restaurant.deliveryTime = deliveryTime.trim();
        await restaurant.save();
        res.redirect('/restaurant/profile');
    } catch (error) {
        console.error('Failed to update profile:', error);
        res.redirect('/restaurant/profile');
    }
});

// --- RESTAURANT MENU MANAGEMENT API ---
app.post('/restaurant/menu/category', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { name } = req.body;
        if (!name || !name.trim()) return res.redirect('/restaurant/menu-manager');
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        restaurant.menu.push({ name: name.trim(), items: [] });
        await restaurant.save();
        res.redirect('/restaurant/menu-manager');
    } catch (error) {
        console.error('Add category failed:', error);
        res.redirect('/restaurant/menu-manager');
    }
});

app.post('/restaurant/menu/category/:categoryId/delete', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { categoryId } = req.params;
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        restaurant.menu = restaurant.menu.filter(c => c._id.toString() !== categoryId);
        await restaurant.save();
        res.redirect('/restaurant/menu-manager');
    } catch (error) {
        console.error('Delete category failed:', error);
        res.redirect('/restaurant/menu-manager');
    }
});

app.post('/restaurant/menu/item', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { categoryId, name, price, description, type } = req.body;
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        const category = restaurant.menu.id(categoryId);
        if (!category) throw new Error('Category not found');
        const parsedPrice = Number(price);
        if (!name || Number.isNaN(parsedPrice) || parsedPrice < 0 || !['veg','non-veg'].includes(type)) {
            return res.redirect('/restaurant/menu-manager');
        }
        category.items.push({ name: name.trim(), price: parsedPrice, description: description || '', type });
        await restaurant.save();
        res.redirect('/restaurant/menu-manager');
    } catch (error) {
        console.error('Add item failed:', error);
        res.redirect('/restaurant/menu-manager');
    }
});

app.post('/restaurant/menu/item/:itemId/delete', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { itemId } = req.params;
        const { categoryId } = req.body;
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        const category = restaurant.menu.id(categoryId);
        if (!category) throw new Error('Category not found');
        category.items = category.items.filter(i => i._id.toString() !== itemId);
        await restaurant.save();
        res.redirect('/restaurant/menu-manager');
    } catch (error) {
        console.error('Delete item failed:', error);
        res.redirect('/restaurant/menu-manager');
    }
});

// --- SIMPLE MENU (flat list) helpers ---
function getOrCreateCategoryByName(restaurant, categoryName) {
    const name = (categoryName && categoryName.trim()) ? categoryName.trim() : 'Recommended';
    let category = restaurant.menu.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (!category) {
        restaurant.menu.push({ name, items: [] });
        category = restaurant.menu.find(c => c.name.toLowerCase() === name.toLowerCase());
    }
    return category;
}

app.post('/restaurant/menu/simple-item', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { name, price, type, description, categoryName } = req.body;
        const parsedPrice = Number(price);
        if (!name || Number.isNaN(parsedPrice) || parsedPrice < 0 || !['veg','non-veg'].includes(type)) {
            return res.redirect('/restaurant/menu-manager');
        }
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        const category = getOrCreateCategoryByName(restaurant, categoryName);
        category.items.push({ name: name.trim(), price: parsedPrice, description: (description || '').trim(), type });
        await restaurant.save();
        res.redirect('/restaurant/menu-manager');
    } catch (error) {
        console.error('Add simple item failed:', error);
        res.redirect('/restaurant/menu-manager');
    }
});

app.post('/restaurant/menu/simple-item/:itemId/delete', async (req, res) => {
    if (!req.session.user || !req.session.user.isRestaurant) return res.redirect('/restaurant_login');
    try {
        const { itemId } = req.params;
        const restaurant = await Restaurant.findById(req.session.user.id);
        if (!restaurant) throw new Error('Restaurant not found');
        // Look across all categories and remove the item if found
        for (const category of restaurant.menu) {
            const before = category.items.length;
            category.items = category.items.filter(i => i._id.toString() !== itemId);
            if (category.items.length !== before) break;
        }
        await restaurant.save();
        res.redirect('/restaurant/menu-manager');
    } catch (error) {
        console.error('Delete simple item failed:', error);
        res.redirect('/restaurant/menu-manager');
    }
});

// --- PAYMENT GATEWAY ROUTES ---
app.post('/create-payment', async (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please log in' });
    
    try {
        const { amount, orderId } = req.body;
        
        console.log('Payment request received:', { amount, orderId });
        
        // Validate amount - Razorpay requires minimum amount of 1
        if (!amount || amount < 1) {
            return res.status(400).json({ error: 'Amount must be at least 1' });
        }
        
        // Ensure amount is a number and convert to paise
        const amountInPaise = Math.round(parseFloat(amount) * 100);
        
        console.log('Amount in paise:', amountInPaise);
        
        // Validate receipt format
        const receipt = `receipt_order_${orderId || Date.now()}`;
        
        const options = {
            amount: amountInPaise, // Razorpay expects amount in paise
            currency: 'INR',
            receipt: receipt,
            payment_capture: 1 // Auto-capture the payment
        };
        
        console.log('Creating Razorpay order with options:', options);
        
        try {
            const response = await razorpay.orders.create(options);
            console.log('Razorpay order created:', response);
            
            res.json({
                id: response.id,
                amount: response.amount,
                currency: response.currency
            });
        } catch (apiError) {
            console.error('Razorpay API error:', apiError);
            
            // Check for specific error types
            if (apiError.statusCode === 401) {
                console.error('Authentication failed. Check your API keys.');
                return res.status(500).json({ 
                    error: 'Payment gateway authentication failed. Please check API keys.',
                    details: apiError.error ? apiError.error.description : 'No details available'
                });
            }
            
            throw apiError; // Re-throw for general error handling
        }
    } catch (error) {
        console.error('Error creating payment:', error);
        console.error('Error details:', error.message);
        if (error.stack) console.error('Stack trace:', error.stack);
        res.status(500).json({ 
            error: 'Failed to create payment: ' + (error.message || 'Unknown error'),
            details: error.error ? JSON.stringify(error.error) : 'No additional details'
        });
    }
});

// Endpoint to log payment errors from the client
app.post('/log-payment-error', (req, res) => {
    const { error } = req.body;
    console.error('Client reported payment error:', error);
    res.status(200).send('Error logged');
});

// Track order page
app.get('/track-order/:orderId', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    
    try {
        // Populate restaurant information
        const order = await Order.findById(req.params.orderId).populate('restaurant');
        
        if (!order || order.user.toString() !== req.session.user.id) {
            return res.render('pages/track_order', { 
                title: 'Track Order',
                order: null
            });
        }
        
        console.log('Order data:', {
            orderNumber: order.orderNumber,
            status: order.status,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            razorpayOrderId: order.razorpayOrderId,
            razorpayPaymentId: order.razorpayPaymentId
        });
        
        res.render('pages/track_order', {
            title: 'Track Order',
            order
        });
    } catch (error) {
        console.error('Error fetching order:', error);
        res.render('pages/track_order', { 
            title: 'Track Order',
            order: null
        });
    }
});

app.post('/verify-payment', async (req, res) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;
        
        // Verify the payment signature
        const sign = razorpay_order_id + '|' + razorpay_payment_id;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(sign)
            .digest('hex');
            
        if (expectedSignature === razorpay_signature) {
            // Payment is verified, update the order status and payment date
            await Order.findByIdAndUpdate(orderId, { 
                paymentStatus: 'paid',
                paymentDate: new Date(),
                razorpayOrderId: razorpay_order_id,
                razorpayPaymentId: razorpay_payment_id
            });
            
            // Redirect to success page or order tracking
            res.redirect(`/track-order/${orderId}?payment=success`);
        } else {
            // Payment verification failed
            res.redirect('/checkout?error=payment');
        }
    } catch (error) {
        console.error('Payment verification error:', error);
        res.redirect('/checkout?error=payment');
    }
});

// --- ADDRESS MANAGEMENT ROUTES ---
app.post('/add-address', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    
    try {
        const { type, line1, line2 } = req.body;
        
        if (!type || !line1 || !line2) {
            return res.redirect('/dashboard');
        }
        
        await User.findByIdAndUpdate(
            req.session.user.id,
            { $push: { addresses: { type, line1, line2 } } }
        );
        
        res.redirect('/dashboard');
    } catch (error) {
        console.error('Error adding address:', error);
        res.redirect('/dashboard');
    }
});

// Add address from checkout page
app.post('/add-address-checkout', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    
    try {
        const { type, line1, line2 } = req.body;
        
        if (!type || !line1 || !line2) {
            return res.redirect('/checkout');
        }
        
        // Add the address to the user's profile
        const updatedUser = await User.findByIdAndUpdate(
            req.session.user.id,
            { $push: { addresses: { type, line1, line2 } } },
            { new: true } // Return the updated document
        );
        
        // Redirect back to checkout page
        res.redirect('/checkout');
    } catch (error) {
        console.error('Error adding address from checkout:', error);
        res.redirect('/checkout');
    }
});

app.post('/edit-address', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    
    try {
        const { addressId, type, line1, line2 } = req.body;
        
        if (!addressId || !type || !line1 || !line2) {
            return res.redirect('/dashboard');
        }
        
        // Find the user and update the specific address
        await User.updateOne(
            { 
                _id: req.session.user.id,
                'addresses._id': addressId 
            },
            { 
                $set: { 
                    'addresses.$.type': type,
                    'addresses.$.line1': line1,
                    'addresses.$.line2': line2 
                } 
            }
        );
        
        res.redirect('/dashboard');
    } catch (error) {
        console.error('Error updating address:', error);
        res.redirect('/dashboard');
    }
});

app.post('/delete-address', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    
    try {
        const { addressId } = req.body;
        
        await User.findByIdAndUpdate(
            req.session.user.id,
            { $pull: { addresses: { _id: addressId } } }
        );
        
        res.redirect('/dashboard');
    } catch (error) {
        console.error('Error deleting address:', error);
        res.redirect('/dashboard');
    }
});

// --- SERVER START ---
app.listen(port, () => {
    console.log(`🚀 Server is live! Access your website at: http://localhost:${port}`);
});