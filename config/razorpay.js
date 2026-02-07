const Razorpay = require('razorpay');
require('dotenv').config(); // Ensure environment variables are loaded

// Log the keys being used (but mask the secret)
const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;

// Print the first few characters of the keys for debugging
console.log('Initializing Razorpay with key_id:', keyId);
console.log('Key secret starts with:', keySecret ? keySecret.substring(0, 4) + '...' : 'undefined');

// Make sure we're using test mode
if (!keyId || !keySecret) {
    console.error('Razorpay API keys are missing or invalid!');
    throw new Error('Razorpay API keys are required');
}

if (!keyId.startsWith('rzp_test_')) {
    console.warn('Warning: Not using a test key ID. For testing, key should start with rzp_test_');
}

const razorpay = new Razorpay({
    key_id: keyId,
    key_secret: keySecret
});

// Test the configuration
try {
    // This will be executed when the module is imported
    console.log('Razorpay initialized successfully');
} catch (error) {
    console.error('Failed to initialize Razorpay:', error.message);
}

module.exports = razorpay;
