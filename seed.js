const mongoose = require('mongoose');
const dotenv = require('dotenv');
const connectDB = require('./database');
const Restaurant = require('./models/Restaurant');
const User = require('./models/User');
const bcrypt = require('bcryptjs');

dotenv.config();

const seedDB = async () => {
    await connectDB();

    console.log('--- Cleaning old data... ---');
    await Restaurant.deleteMany({});
    await User.deleteMany({});

    console.log('--- Seeding new data... ---');

    const restaurants = [
        {
            name: "Burger Hub",
            cuisine: "Burgers, American",
            rating: 4.3,
            deliveryTime: "25-30",
            image: "https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&q=80&w=2072",
            menu: [
                {
                    name: "Recommended",
                    items: [
                        { name: "Veggie Supreme Burger", price: 180, description: "Crispy veg patty, fresh lettuce, and special sauce.", type: "veg" },
                        { name: "Chicken Maharaja Burger", price: 250, description: "Double grilled chicken patties and cheese.", type: "non-veg" }
                    ]
                },
                {
                    name: "Sides",
                    items: [
                        { name: "Peri Peri Fries", price: 120, description: "Crispy fries tossed in spicy peri peri seasoning.", type: "veg" }
                    ]
                }
            ],
            email: "burger@example.com",
            password: await bcrypt.hash('password123', 10),
            orders: []
        },
        {
            name: "Paradise Biryani",
            cuisine: "Biryani, Hyderabadi",
            rating: 4.5,
            deliveryTime: "35-40",
            image: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&q=80&w=1974",
            menu: [
                 {
                    name: "Biryani",
                    items: [
                        { name: "Chicken Dum Biryani", price: 350, description: "Authentic Hyderabadi dum biryani.", type: "non-veg" },
                        { name: "Veg Dum Biryani", price: 280, description: "Aromatic basmati rice with fresh vegetables.", type: "veg" }
                    ]
                },
                {
                    name: "Kebabs",
                    items: [
                        { name: "Paneer Tikka Kebab", price: 290, description: "Soft paneer cubes marinated and grilled.", type: "veg" }
                    ]
                }
            ],
            email: "paradise@example.com",
            password: await bcrypt.hash('password123', 10),
            orders: []
        },
        {
            name: "La Pino'z Pizza",
            cuisine: "Pizza, Italian",
            rating: 4.1,
            deliveryTime: "30-35",
            image: "https://images.unsplash.com/photo-1593560708920-61dd98c46a4e?auto=format&fit=crop&q=80&w=1935",
            menu: [
                {
                    name: "Pizzas",
                    items: [
                        { name: "Margherita Pizza", price: 250, description: "Classic delight with 100% real mozzarella cheese.", type: "veg" },
                        { name: "Chicken Pepperoni", price: 450, description: "Classic with chicken pepperoni and lots of cheese.", type: "non-veg" }
                    ]
                }
            ],
            email: "lapino@example.com",
            password: await bcrypt.hash('password123', 10),
            orders: []
        },
        {
            name: "Haldiram's",
            cuisine: "North Indian, Sweets",
            rating: 4.6,
            deliveryTime: "40-45",
            image: "https://images.unsplash.com/photo-1653850280260-aa3b9e00b230?auto=format&fit=crop&q=80&w=2070",
            menu: [
                {
                    name: "Main Course",
                    items: [
                        { name: "Chole Bhature", price: 240, description: "A classic North Indian dish of spiced chickpeas.", type: "veg" },
                        { name: "Special Thali", price: 350, description: "A complete meal with dal, paneer, veg, rice, roti.", type: "veg" }
                    ]
                }
            ],
            email: "haldiram@example.com",
            password: await bcrypt.hash('password123', 10),
            orders: []
        }
    ];

    const hashedPassword = await bcrypt.hash('password123', 10);
    const users = [
        {
            name: 'Manan',
            email: 'manan@example.com',
            password: hashedPassword,
            addresses: [
                { type: 'Home', line1: '123 Urban Estate', line2: 'Patiala, Punjab' }
            ]
        }
    ];

    await Restaurant.insertMany(restaurants);
    await User.insertMany(users);

    console.log('--- Database seeded successfully! ---');
    mongoose.connection.close();
};

seedDB().catch(err => {
    console.error(err);
    mongoose.connection.close();
});