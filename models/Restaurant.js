const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema({
    name: { type: String, required: true },
    price: { type: Number, required: true },
    description: { type: String },
    type: { type: String, enum: ['veg', 'non-veg'], required: true }
});

const menuCategorySchema = new mongoose.Schema({
    name: { type: String, required: true },
    items: [menuItemSchema]
});

const restaurantSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    cuisine: { type: String, required: true },
    rating: { type: Number, required: true },
    deliveryTime: { type: String, required: true },
    image: { type: String, required: true },
    menu: [menuCategorySchema],
    orders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }]
});

module.exports = mongoose.model('Restaurant', restaurantSchema);