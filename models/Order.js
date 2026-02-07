const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
    name: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
    itemId: { type: mongoose.Schema.Types.ObjectId, required: true }
});

const orderSchema = new mongoose.Schema({
    orderNumber: { 
        type: Number, 
        required: true,
        unique: true
    },
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User',
        required: true
    },
    restaurant: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Restaurant',
        required: true
    },
    deliveryAddress: {
        type: {
            type: String,
            enum: ['Home', 'Work', 'Other']
        },
        line1: String,
        line2: String
    },
    items: [orderItemSchema],
    total: { 
        type: Number, 
        required: true 
    },
    deliveryFee: { 
        type: Number, 
        default: 40 
    },
    tax: { 
        type: Number, 
        required: true 
    },
    grandTotal: { 
        type: Number, 
        required: true 
    },
    status: { 
        type: String, 
        enum: ['new', 'preparing', 'completed', 'delivered'], 
        default: 'new' 
    },
    paymentMethod: { 
        type: String, 
        enum: ['upi', 'card', 'cod', 'razorpay'], 
        required: true 
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid', 'failed'],
        default: 'pending'
    },
    razorpayOrderId: {
        type: String
    },
    razorpayPaymentId: {
        type: String
    },
    paymentDate: {
        type: Date
    },
    createdAt: { 
        type: Date, 
        default: Date.now 
    }
});

// Static method to generate a unique order number
orderSchema.statics.generateOrderNumber = async function() {
    const lastOrder = await this.findOne().sort({ orderNumber: -1 });
    return lastOrder ? lastOrder.orderNumber + 1 : 1001; // Start from 1001 if no orders exist
};

module.exports = mongoose.model('Order', orderSchema);
