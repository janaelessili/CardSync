/**
 * Authentication Routes
 * 
 * Concrete implementation of auth endpoints using Prisma + bcrypt + JWT.
 * Extends the SDK AuthController pattern with direct route handlers.
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

/**
 * POST /api/auth/login
 * 
 * Accepts { username, password } where username is the email address.
 * Returns { token, user } on success.
 */
router.post('/login', async (req, res) => {
    try {
        // Frontend sends 'username' which is actually the email
        const { username, password, email: bodyEmail } = req.body;
        const email = bodyEmail || username;

        if (!email || !password) {
            return res.status(400).json({
                error: 'Validation failed',
                message: 'Email and password are required'
            });
        }

        // Find user by email
        const user = await prisma.user.findUnique({
            where: { email },
            include: {
                memberships: {
                    include: {
                        organization: true
                    }
                }
            }
        });

        if (!user) {
            return res.status(401).json({
                error: 'Unauthorized',
                message: 'Invalid credentials'
            });
        }

        // Role-aware login: check if user's role is allowed for this portal
        // Frontend should send loginContext ('admin' | 'student' | custom) to enable portal filtering
        const loginContext = req.body.loginContext || 'default';
        const rolePortalMap = {
            admin: ['admin', 'manager', 'user', 'viewer'],
            student: ['student'],
            default: null, // null = allow all roles (backwards compatible)
        };
        const allowedRoles = rolePortalMap[loginContext];

        if (allowedRoles && !allowedRoles.includes(user.role.toLowerCase())) {
            return res.status(401).json({
                error: 'WrongPortal',
                message: `This is a ${user.role} account.`,
                redirectRole: user.role.toLowerCase(),
            });
        }

        // Check if user is active
        if (!user.active) {
            return res.status(401).json({
                error: 'Unauthorized',
                message: 'Account is deactivated'
            });
        }

        // Verify password
        const validPassword = await bcrypt.compare(password, user.passwordHash);
        if (!validPassword) {
            return res.status(401).json({
                error: 'Unauthorized',
                message: 'Invalid credentials'
            });
        }

        // Get primary organization
        const primaryOrg = user.memberships.length > 0
            ? user.memberships[0].organization
            : null;

        // Generate JWT token
        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: user.role,
                displayName: user.displayName,
                organizationId: primaryOrg?.id || null
            },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        // Return success
        return res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                name: user.displayName,
                displayName: user.displayName,
                role: user.role,
                organizationId: primaryOrg?.id || null,
                organizationName: primaryOrg?.name || null
            }
        });

    } catch (error) {
        console.error('[Auth] Login error:', error);
        return res.status(500).json({
            error: 'Internal Server Error',
            message: 'Login failed'
        });
    }
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (req, res) => {
    res.json({ message: 'Logout successful' });
});

/**
 * GET /api/auth/me
 * Returns current user from JWT token
 */
router.get('/me', async (req, res) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'No token provided' });
        }

        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const user = await prisma.user.findUnique({
            where: { id: decoded.id },
            select: {
                id: true,
                email: true,
                displayName: true,
                role: true,
                active: true,
                currentOrganizationId: true
            }
        });

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        return res.json({
            id: user.id,
            email: user.email,
            name: user.displayName,
            displayName: user.displayName,
            role: user.role,
            organizationId: user.currentOrganizationId
        });

    } catch (error) {
        console.error('[Auth] Me error:', error);
        return res.status(401).json({ error: 'Invalid token' });
    }
});

// ============================================================================
// REGISTRATION & INVITATION ENDPOINTS
// ============================================================================

/**
 * POST /api/auth/register
 * 
 * Self-service signup. Creates user + organization + membership (OWNER) + subscription.
 * Accepts { displayName, email, password, organizationName, plan?, companySize?, phone? }.
 * Plan defaults to FREE. Self-service plans (FREE/STARTER) get ACTIVE status.
 * Paid plans (PRO/ENTERPRISE) get TRIALING status + owner notification email.
 * Returns { token, user } on success.
 */
router.post('/register', async (req, res) => {
    try {
        const { displayName, email, password, organizationName, plan: requestedPlan, companySize, phone } = req.body;
        const { getPlan, isValidPlan, isSelfServicePlan } = require('../config/planConfig');

        // Validation
        if (!displayName || !email || !password || !organizationName) {
            return res.status(400).json({
                error: 'Validation failed',
                message: 'All fields are required: displayName, email, password, organizationName'
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                error: 'Validation failed',
                message: 'Password must be at least 6 characters'
            });
        }

        // Check if email already exists
        const existingUser = await prisma.user.findUnique({ where: { email } });
        if (existingUser) {
            return res.status(409).json({
                error: 'Conflict',
                message: 'An account with this email already exists'
            });
        }

        // Generate slug from org name
        const baseSlug = organizationName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

        // Ensure slug uniqueness
        let slug = baseSlug;
        let slugSuffix = 0;
        while (await prisma.organization.findUnique({ where: { slug } })) {
            slugSuffix++;
            slug = `${baseSlug}-${slugSuffix}`;
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);

        // Create everything in a transaction
        const result = await prisma.$transaction(async (tx) => {
            // 1. Create organization
            const organization = await tx.organization.create({
                data: {
                    name: organizationName,
                    slug,
                    settings: {}
                }
            });

            // 2. Create user
            const user = await tx.user.create({
                data: {
                    email,
                    passwordHash,
                    displayName,
                    role: 'ADMIN',
                    currentOrganizationId: organization.id
                }
            });

            // 3. Create membership (OWNER)
            await tx.organizationMember.create({
                data: {
                    organizationId: organization.id,
                    userId: user.id,
                    role: 'OWNER'
                }
            });

            // 4. Determine plan and create subscription
            const planKey = (requestedPlan || 'FREE').toUpperCase();
            const validPlan = isValidPlan(planKey) ? planKey : 'FREE';
            const selfService = isSelfServicePlan(validPlan);

            const now = new Date();
            const periodEnd = new Date(now);
            if (selfService) {
                periodEnd.setFullYear(periodEnd.getFullYear() + 100); // Self-service = no expiry
            } else {
                periodEnd.setDate(periodEnd.getDate() + 14); // Paid plans = 14-day trial
            }

            await tx.subscription.create({
                data: {
                    organizationId: organization.id,
                    plan: validPlan,
                    status: selfService ? 'ACTIVE' : 'TRIALING',
                    currentPeriodStart: now,
                    currentPeriodEnd: periodEnd
                }
            });

            return { user, organization, planKey: validPlan };
        });

        // Generate JWT
        const token = jwt.sign(
            {
                id: result.user.id,
                email: result.user.email,
                role: result.user.role,
                displayName: result.user.displayName,
                organizationId: result.organization.id
            },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        // Send owner notification email for paid plan requests
        if (!isSelfServicePlan(result.planKey)) {
            try {
                const { sendEmail } = require('../services/emailService');
                const { buildPlanRequestEmail } = require('../templates/planRequestEmail');
                const planInfo = getPlan(result.planKey);

                const emailContent = buildPlanRequestEmail({
                    requesterName: result.user.displayName,
                    requesterEmail: result.user.email,
                    organizationName: result.organization.name,
                    planName: planInfo.name,
                    planPrice: planInfo.price,
                    billingPeriod: planInfo.billingPeriod,
                    companySize: companySize || null,
                    phone: phone || null,
                    appName: process.env.APP_NAME || 'YouApp',
                    adminUrl: process.env.CLIENT_URL || 'http://localhost:5173'
                });

                const ownerEmail = process.env.OWNER_EMAIL;
                if (ownerEmail) {
                    const emailResult = await sendEmail({
                        to: ownerEmail,
                        subject: emailContent.subject,
                        html: emailContent.html,
                        text: emailContent.text
                    });

                    if (!emailResult.success) {
                        console.error(`[Auth] Failed to send plan request email:`, emailResult.error);
                    } else {
                        console.log(`[Auth] Plan request email sent to ${ownerEmail} via ${emailResult.transport}`);
                    }
                } else {
                    console.log(`[Auth] OWNER_EMAIL not set — skipping plan request notification for ${result.planKey} plan`);
                }
            } catch (emailErr) {
                console.error('[Auth] Plan request email error (non-blocking):', emailErr.message);
            }
        }

        return res.status(201).json({
            token,
            user: {
                id: result.user.id,
                email: result.user.email,
                name: result.user.displayName,
                displayName: result.user.displayName,
                role: result.user.role,
                organizationId: result.organization.id,
                organizationName: result.organization.name
            },
            plan: result.planKey,
            planStatus: isSelfServicePlan(result.planKey) ? 'ACTIVE' : 'TRIALING'
        });

    } catch (error) {
        console.error('[Auth] Register error:', error);
        return res.status(500).json({
            error: 'Internal Server Error',
            message: 'Registration failed'
        });
    }
});

/**
 * GET /api/auth/invite/:token
 * 
 * Validates an invitation token.
 * Returns { organizationName, role, email } if valid.
 * Returns 410 if expired, 404 if not found.
 */
router.get('/invite/:token', async (req, res) => {
    try {
        const { token } = req.params;

        const invitation = await prisma.invitation.findUnique({
            where: { token }
        });

        if (!invitation) {
            return res.status(404).json({
                error: 'Not Found',
                message: 'Invitation not found'
            });
        }

        // Check if already accepted
        if (invitation.acceptedAt) {
            return res.status(410).json({
                error: 'Gone',
                message: 'This invitation has already been accepted'
            });
        }

        // Check if expired
        if (new Date() > invitation.expiresAt) {
            return res.status(410).json({
                error: 'Gone',
                message: 'This invitation has expired'
            });
        }

        // Get organization name
        const organization = await prisma.organization.findUnique({
            where: { id: invitation.organizationId },
            select: { name: true }
        });

        return res.json({
            organizationName: organization?.name || 'Unknown Organization',
            role: invitation.role,
            email: invitation.email
        });

    } catch (error) {
        console.error('[Auth] Invite validation error:', error);
        return res.status(500).json({
            error: 'Internal Server Error',
            message: 'Failed to validate invitation'
        });
    }
});

/**
 * POST /api/auth/accept-invite
 * 
 * Creates a user from an invitation and joins the organization.
 * Accepts { token, displayName, password }.
 * Returns { token: jwtToken, user } on success.
 */
router.post('/accept-invite', async (req, res) => {
    try {
        const { token: inviteToken, displayName, password } = req.body;

        if (!inviteToken || !displayName || !password) {
            return res.status(400).json({
                error: 'Validation failed',
                message: 'All fields are required: token, displayName, password'
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                error: 'Validation failed',
                message: 'Password must be at least 6 characters'
            });
        }

        // Find and validate invitation
        const invitation = await prisma.invitation.findUnique({
            where: { token: inviteToken }
        });

        if (!invitation) {
            return res.status(404).json({
                error: 'Not Found',
                message: 'Invitation not found'
            });
        }

        if (invitation.acceptedAt) {
            return res.status(410).json({
                error: 'Gone',
                message: 'This invitation has already been accepted'
            });
        }

        if (new Date() > invitation.expiresAt) {
            return res.status(410).json({
                error: 'Gone',
                message: 'This invitation has expired'
            });
        }

        // Check if email already exists
        const existingUser = await prisma.user.findUnique({
            where: { email: invitation.email }
        });

        if (existingUser) {
            return res.status(409).json({
                error: 'Conflict',
                message: 'An account with this email already exists. Please log in and accept the invitation from your dashboard.'
            });
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);

        // Create user and join org in transaction
        const result = await prisma.$transaction(async (tx) => {
            // 1. Create user
            const user = await tx.user.create({
                data: {
                    email: invitation.email,
                    passwordHash,
                    displayName,
                    role: 'USER',
                    currentOrganizationId: invitation.organizationId
                }
            });

            // 2. Create membership with invitation's role
            await tx.organizationMember.create({
                data: {
                    organizationId: invitation.organizationId,
                    userId: user.id,
                    role: invitation.role
                }
            });

            // 3. Mark invitation as accepted
            await tx.invitation.update({
                where: { token: inviteToken },
                data: { acceptedAt: new Date() }
            });

            return user;
        });

        // Get organization name
        const organization = await prisma.organization.findUnique({
            where: { id: invitation.organizationId },
            select: { name: true }
        });

        // Generate JWT
        const jwtToken = jwt.sign(
            {
                id: result.id,
                email: result.email,
                role: result.role,
                displayName: result.displayName,
                organizationId: invitation.organizationId
            },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        return res.status(201).json({
            token: jwtToken,
            user: {
                id: result.id,
                email: result.email,
                name: result.displayName,
                displayName: result.displayName,
                role: result.role,
                organizationId: invitation.organizationId,
                organizationName: organization?.name || null
            }
        });

    } catch (error) {
        console.error('[Auth] Accept invite error:', error);
        return res.status(500).json({
            error: 'Internal Server Error',
            message: 'Failed to accept invitation'
        });
    }
});
// ============================================================================
// PASSWORD RESET
// ============================================================================

/**
 * POST /api/auth/forgot-password
 * 
 * Initiates a password reset. Sends a reset email if the user exists.
 * ALWAYS returns success to prevent email enumeration attacks.
 * Rate-limited: only one active token per user (invalidates previous).
 * Accepts { email }.
 */
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;

        // Validate input
        if (!email || typeof email !== 'string') {
            return res.status(400).json({ error: 'Email is required' });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }

        // Always respond with success (prevents email enumeration)
        const successResponse = {
            message: 'If an account with that email exists, a password reset link has been sent.'
        };

        // Look up user
        const user = await prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: { id: true, displayName: true, email: true, active: true }
        });

        if (!user || !user.active) {
            // User doesn't exist or is inactive — return success anyway
            console.log(`[Auth] Password reset requested for unknown email: ${normalizedEmail}`);
            return res.json(successResponse);
        }

        // Invalidate any existing unused tokens for this user
        await prisma.passwordResetToken.updateMany({
            where: {
                userId: user.id,
                usedAt: null
            },
            data: { usedAt: new Date() }
        });

        // Generate secure token
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour expiry

        // Store token
        await prisma.passwordResetToken.create({
            data: {
                userId: user.id,
                token,
                expiresAt
            }
        });

        // Build reset link
        const baseUrl = process.env.CLIENT_URL || 'http://localhost:5173';
        const resetLink = `${baseUrl}/reset-password/${token}`;

        // Send email
        const { sendEmail } = require('../services/emailService');
        const { buildResetEmail } = require('../templates/resetEmail');

        const emailContent = buildResetEmail({
            resetLink,
            userName: user.displayName || user.email
        });

        const emailResult = await sendEmail({
            to: user.email,
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text
        });

        if (!emailResult.success) {
            console.error(`[Auth] Failed to send reset email to ${user.email}:`, emailResult.error);
        } else {
            console.log(`[Auth] Password reset email sent to ${user.email} via ${emailResult.transport}`);
        }

        return res.json(successResponse);

    } catch (error) {
        console.error('[Auth] Forgot password error:', error);
        // Still return success to prevent information leakage
        return res.json({
            message: 'If an account with that email exists, a password reset link has been sent.'
        });
    }
});

/**
 * POST /api/auth/reset-password
 * 
 * Resets the user's password using a valid token.
 * Validates: token exists, not expired, not already used.
 * Enforces minimum password strength.
 * Accepts { token, password }.
 */
router.post('/reset-password', async (req, res) => {
    try {
        const { token, password } = req.body;

        // Validate input
        if (!token || typeof token !== 'string') {
            return res.status(400).json({ error: 'Reset token is required' });
        }
        if (!password || typeof password !== 'string') {
            return res.status(400).json({ error: 'New password is required' });
        }

        // Validate password strength
        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters long' });
        }
        if (!/[A-Z]/.test(password)) {
            return res.status(400).json({ error: 'Password must contain at least one uppercase letter' });
        }
        if (!/[a-z]/.test(password)) {
            return res.status(400).json({ error: 'Password must contain at least one lowercase letter' });
        }
        if (!/[0-9]/.test(password)) {
            return res.status(400).json({ error: 'Password must contain at least one number' });
        }

        // Find token
        const resetToken = await prisma.passwordResetToken.findUnique({
            where: { token },
            include: {
                user: {
                    select: { id: true, email: true, active: true }
                }
            }
        });

        // Token not found
        if (!resetToken) {
            return res.status(404).json({ error: 'Invalid or expired reset link. Please request a new one.' });
        }

        // Token already used
        if (resetToken.usedAt) {
            return res.status(410).json({ error: 'This reset link has already been used. Please request a new one.' });
        }

        // Token expired
        if (new Date() > resetToken.expiresAt) {
            // Mark as used to clean up
            await prisma.passwordResetToken.update({
                where: { id: resetToken.id },
                data: { usedAt: new Date() }
            });
            return res.status(410).json({ error: 'This reset link has expired. Please request a new one.' });
        }

        // User is inactive
        if (!resetToken.user.active) {
            return res.status(403).json({ error: 'This account has been deactivated.' });
        }

        // Hash new password
        const passwordHash = await bcrypt.hash(password, 10);

        // Update password and mark token as used (transaction for atomicity)
        await prisma.$transaction([
            prisma.user.update({
                where: { id: resetToken.user.id },
                data: { passwordHash }
            }),
            prisma.passwordResetToken.update({
                where: { id: resetToken.id },
                data: { usedAt: new Date() }
            }),
            // Invalidate all other unused tokens for this user
            prisma.passwordResetToken.updateMany({
                where: {
                    userId: resetToken.user.id,
                    usedAt: null
                },
                data: { usedAt: new Date() }
            })
        ]);

        console.log(`[Auth] Password reset successful for ${resetToken.user.email}`);

        return res.json({
            message: 'Your password has been reset successfully. You can now log in with your new password.'
        });

    } catch (error) {
        console.error('[Auth] Reset password error:', error);
        return res.status(500).json({
            error: 'Internal Server Error',
            message: 'Failed to reset password'
        });
    }
});

/**
 * GET /api/auth/reset-password/:token
 * 
 * Validates a reset token (used by frontend to check before showing the form).
 * Returns { valid: true, email } if the token is valid.
 */
router.get('/reset-password/:token', async (req, res) => {
    try {
        const { token } = req.params;

        const resetToken = await prisma.passwordResetToken.findUnique({
            where: { token },
            include: {
                user: {
                    select: { email: true, active: true }
                }
            }
        });

        if (!resetToken) {
            return res.status(404).json({ valid: false, error: 'Invalid reset link' });
        }

        if (resetToken.usedAt) {
            return res.status(410).json({ valid: false, error: 'This reset link has already been used' });
        }

        if (new Date() > resetToken.expiresAt) {
            return res.status(410).json({ valid: false, error: 'This reset link has expired' });
        }

        if (!resetToken.user.active) {
            return res.status(403).json({ valid: false, error: 'Account deactivated' });
        }

        // Mask email for privacy (show first 2 chars + domain)
        const email = resetToken.user.email;
        const [localPart, domain] = email.split('@');
        const maskedEmail = localPart.substring(0, 2) + '***@' + domain;

        return res.json({ valid: true, email: maskedEmail });

    } catch (error) {
        console.error('[Auth] Validate reset token error:', error);
        return res.status(500).json({ valid: false, error: 'Failed to validate token' });
    }
});

module.exports = router;
