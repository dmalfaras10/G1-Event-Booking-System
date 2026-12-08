const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const User = require('../models/User');
const { createAccessToken, errorHandler } = require('../auth');

// Register a new user account (including mobileNo)
module.exports.registerUser = (req, res) => {
    // Check that all required fields are provided
    if (!req.body.firstName || !req.body.lastName || !req.body.email || !req.body.mobileNo || !req.body.password) {
        return res.status(400).send({
            success: false,
            message: "First name, last name, email, mobile number, and password are required."
        });
    } else if (!req.body.email.includes("@")) {
        return res.status(400).send({
            success: false,
            message: "Please provide a valid email address."
        });
    } else if (req.body.mobileNo.trim().length < 10) {
        return res.status(400).send({
            success: false,
            message: "Please provide a valid mobile number."
        });
    } else if (req.body.password.length < 8) {
        return res.status(400).send({
            success: false,
            message: "Password must be at least 8 characters long."
        });
    } else {
        // Normalize email to prevent case and whitespace duplicates
        const normalizedEmail = req.body.email.toLowerCase().trim();

        // Check if a user with this email already exists
        return User.findOne({ email: normalizedEmail })
        .then(existingUser => {
            if (existingUser) {
                return res.status(409).send({
                    success: false,
                    message: "Email is already registered."
                });
            } else {
                // Create new user with trimmed fields and bcrypt-hashed password
                const newUser = new User({
                    firstName: req.body.firstName.trim(),
                    lastName: req.body.lastName.trim(),
                    email: normalizedEmail,
                    mobileNo: req.body.mobileNo.trim(),
                    password: bcrypt.hashSync(req.body.password, 10)
                });

                return newUser.save()
                .then(() => res.status(201).send({
                    success: true,
                    message: "User registered successfully."
                }));
            }
        })
        .catch(error => errorHandler(error, req, res));
    }
};

// Authenticate user credentials and issue a JWT access token
module.exports.loginUser = (req, res) => {
    if (!req.body.email || !req.body.password) {
        return res.status(400).send({
            success: false,
            message: "Email and password are required."
        });
    } else if (!req.body.email.includes("@")) {
        return res.status(400).send({
            success: false,
            message: "Please provide a valid email address."
        });
    } else {
        const normalizedEmail = req.body.email.toLowerCase().trim();

        // Look up user by normalized email
        return User.findOne({ email: normalizedEmail })
        .then(user => {
            if (!user) {
                return res.status(404).send({
                    success: false,
                    message: "No account found with that email."
                });
            } else {
                // Verify submitted password against stored bcrypt hash
                const isPasswordCorrect = bcrypt.compareSync(req.body.password, user.password);

                if (!isPasswordCorrect) {
                    return res.status(401).send({
                        success: false,
                        message: "Incorrect email or password."
                    });
                } else {
                    // Return signed JWT token for protected endpoints
                    return res.status(200).send({
                        success: true,
                        message: "User logged in successfully.",
                        access: createAccessToken(user)
                    });
                }
            }
        })
        .catch(error => errorHandler(error, req, res));
    }
};

// Get profile details for the authenticated user
module.exports.getProfile = (req, res) => {
    // Omit password and password-reset fields from the response
    return User.findById(req.user.id)
    .select("-password -resetPasswordToken -resetPasswordExpires")
    .then(user => {
        if (!user) {
            return res.status(404).send({
                success: false,
                message: "User not found."
            });
        } else {
            return res.status(200).send({
                success: true,
                message: "User profile retrieved successfully.",
                user: user
            });
        }
    })
    .catch(error => errorHandler(error, req, res));
};

module.exports.updateProfile = (req, res) => {
    const { firstName, lastName, mobileNo } = req.body;

    if (!firstName || !lastName || !mobileNo) {
        return res.status(400).send({
            success: false,
            message: "First name, last name, and mobile number are required."
        });
    }

    return User.findByIdAndUpdate(
        req.user.id,
        {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            mobileNo: mobileNo.trim()
        },
        { returnDocument: 'after', runValidators: true }
    )
    .select("-password -resetPasswordToken -resetPasswordExpires")
    .then(updatedUser => {
        if (!updatedUser) {
            return res.status(404).send({
                success: false,
                message: "User not found."
            });
        }

        return res.status(200).send({
            success: true,
            message: "Profile updated successfully.",
            user: updatedUser
        });
    })
    .catch(error => errorHandler(error, req, res));
};

// Change password while logged in
module.exports.changePassword = (req, res) => {
    if (!req.body.currentPassword || !req.body.newPassword) {
        return res.status(400).send({
            success: false,
            message: "Current password and new password are required."
        });
    } else if (req.body.newPassword.length < 8) {
        return res.status(400).send({
            success: false,
            message: "New password must be at least 8 characters long."
        });
    } else if (req.body.currentPassword === req.body.newPassword) {
        return res.status(400).send({
            success: false,
            message: "New password must be different from your current password."
        });
    } else {
        // Find the logged-in user by ID from the decoded JWT payload
        return User.findById(req.user.id)
        .then(user => {
            if (!user) {
                return res.status(404).send({
                    success: false,
                    message: "User not found."
                });
            } else {
                // Confirm currentPassword matches the stored bcrypt hash
                const isCurrentPasswordValid = bcrypt.compareSync(req.body.currentPassword, user.password);

                if (!isCurrentPasswordValid) {
                    return res.status(401).send({
                        success: false,
                        message: "Current password is incorrect."
                    });
                } else {
                    // Hash and store the new password
                    user.password = bcrypt.hashSync(req.body.newPassword, 10);

                    return user.save()
                    .then(() => res.status(200).send({
                        success: true,
                        message: "Password changed successfully."
                    }));
                }
            }
        })
        .catch(error => errorHandler(error, req, res));
    }
};

// Forgot Password: Generate a time-limited reset token and hash it with bcrypt
module.exports.forgotPassword = (req, res) => {
    if (!req.body.email || !req.body.email.includes("@")) {
        return res.status(400).send({
            success: false,
            message: "Please provide a valid email address."
        });
    } else {
        const normalizedEmail = req.body.email.toLowerCase().trim();

        return User.findOne({ email: normalizedEmail })
        .then(user => {
            // Return generic success even when email is not found so attackers cannot enumerate accounts
            if (!user) {
                return res.status(200).send({
                    success: true,
                    message: "If that email is registered, a password reset token has been sent."
                });
            } else {
                // Generate a raw reset token string and hash it with bcrypt before saving
                const rawToken = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
                const hashedToken = bcrypt.hashSync(rawToken, 10);

                // Set token expiration to 15 minutes from now (15 * 60 * 1000 ms)
                user.resetPasswordToken = hashedToken;
                user.resetPasswordExpires = Date.now() + 15 * 60 * 1000;

                return user.save()
                .then(() => {
                    if (!process.env.BREVO_API_KEY) {
                        throw new Error("Missing BREVO_API_KEY environment variable.");
                    }

                    if (!process.env.MAIL_FROM) {
                        throw new Error("Missing MAIL_FROM environment variable.");
                    }

                    const frontendUrl = (process.env.FRONTEND_URL);
                    const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;

                    return fetch("https://api.brevo.com/v3/smtp/email", {
                        method: "POST",
                        headers: {
                            "api-key": process.env.BREVO_API_KEY,
                            "Content-Type": "application/json",
                            "Accept": "application/json"
                        },
                        body: JSON.stringify({
                            sender: {
                                name: "Support",
                                email: process.env.MAIL_FROM
                            },
                            to: [{ email: user.email }],
                            subject: "Password Reset Token",
                            textContent: `Reset your password (valid for 15 minutes): ${resetUrl}`,
                            htmlContent: `
                                <p>Click the link below to reset your password (valid for <strong>15 minutes</strong>):</p>
                                <p>${resetUrl}</p>
                            `
                        })
                    })
                    .then(response => {
                        if (!response.ok) {
                            return response.text().then(errorBody => {
                                throw new Error(`Brevo API error (${response.status}): ${errorBody}`);
                            });
                        }
                    });
                })
                .then(() => {
                    return res.status(200).send({
                        success: true,
                        message: "If that email is registered, a password reset token has been sent."
                    });
                });
            }
        })
        .catch(error => errorHandler(error, req, res));
    }
};

// Reset Password: Verify token and expiration, then set a new password
module.exports.resetPassword = (req, res) => {
    if (!req.body.email || !req.body.token || !req.body.newPassword) {
        return res.status(400).send({
            success: false,
            message: "Email, reset token, and new password are required."
        });
    } else if (req.body.newPassword.length < 8) {
        return res.status(400).send({
            success: false,
            message: "New password must be at least 8 characters long."
        });
    } else {
        const normalizedEmail = req.body.email.toLowerCase().trim();

        return User.findOne({ email: normalizedEmail })
        .then(user => {
            // Check that the user has an active token and expiration timestamp
            if (!user || !user.resetPasswordToken || !user.resetPasswordExpires) {
                return res.status(400).send({
                    success: false,
                    message: "Reset token is invalid or has expired."
                });
            } else if (user.resetPasswordExpires.getTime() <= Date.now()) {
                // Reject expired reset tokens
                return res.status(400).send({
                    success: false,
                    message: "Reset token is invalid or has expired."
                });
            } else {
                // Compare submitted raw token against the stored bcrypt hash
                const isTokenValid = bcrypt.compareSync(req.body.token, user.resetPasswordToken);

                if (!isTokenValid) {
                    return res.status(400).send({
                        success: false,
                        message: "Reset token is invalid or has expired."
                    });
                } else {
                    // Hash new password with bcrypt and clear single-use reset fields
                    user.password = bcrypt.hashSync(req.body.newPassword, 10);
                    user.resetPasswordToken = undefined;
                    user.resetPasswordExpires = undefined;

                    return user.save()
                    .then(() => res.status(200).send({
                        success: true,
                        message: "Password reset successfully."
                    }));
                }
            }
        })
        .catch(error => errorHandler(error, req, res));
    }
};

module.exports.getAllUsers = (req, res) => {
    return User.find({})
        .select("-password -resetPasswordToken -resetPasswordExpires")
        .sort({ createdAt: -1 })
        .then(users => res.status(200).send({
            success: true,
            message: "Users retrieved successfully.",
            users
        }))
        .catch(error => errorHandler(error, req, res));
};