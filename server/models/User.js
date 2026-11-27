const mongoose = require('mongoose');

// Define the User schema with profile, authentication, role, and password-recovery fields
const userSchema = new mongoose.Schema({
    firstName: {
        type: String,
        required: [true, "First name is required."],
        trim: true
    },
    lastName: {
        type: String,
        required: [true, "Last name is required."],
        trim: true
    },
    email: {
        type: String,
        required: [true, "Email is required."],
        unique: true,
        lowercase: true,
        trim: true
    },
    mobileNo: {
        type: String,
        required: [true, "Mobile number is required."],
        trim: true
    },
    password: {
        type: String,
        required: [true, "Password is required."]
    },
    isAdmin: {
        type: Boolean,
        default: false
    },
    // Populated only during an active password-reset request; cleared after reset
    resetPasswordToken: {
        type: String
    },
    resetPasswordExpires: {
        type: Date
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('User', userSchema);