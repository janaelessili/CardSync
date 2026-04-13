/**
 * Create Admin User Script
 * 
 * Creates a new admin user that can be used to log into the app.
 * Usage: node create-admin.js
 */

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function createAdmin() {
    const email = 'admin@yourapp.com';
    const password = 'Admin123!';
    const displayName = 'App Admin';

    console.log('🔧 Creating admin user...');
    console.log(`   Email: ${email}`);
    console.log(`   Password: ${password}`);
    console.log('');

    try {
        // Hash the password
        const passwordHash = await bcrypt.hash(password, 10);

        // Check if user already exists
        const existing = await prisma.user.findUnique({ where: { email } });
        if (existing) {
            // Update the password in case it changed
            await prisma.user.update({
                where: { email },
                data: { passwordHash, active: true, role: 'ADMIN' }
            });
            console.log('✅ Admin user already existed — password reset to:', password);
        } else {
            // Ensure we have an organization
            let org = await prisma.organization.findFirst();
            if (!org) {
                org = await prisma.organization.create({
                    data: {
                        name: 'Default Organization',
                        slug: 'default-org',
                        settings: {}
                    }
                });
                console.log('✅ Created default organization:', org.name);

                // Create a subscription for the org
                const now = new Date();
                const periodEnd = new Date();
                periodEnd.setFullYear(periodEnd.getFullYear() + 10);
                await prisma.subscription.create({
                    data: {
                        organizationId: org.id,
                        plan: 'PRO',
                        status: 'ACTIVE',
                        currentPeriodStart: now,
                        currentPeriodEnd: periodEnd
                    }
                });
                console.log('✅ Created PRO subscription');
            }

            // Create the user
            const user = await prisma.user.create({
                data: {
                    email,
                    passwordHash,
                    displayName,
                    role: 'ADMIN',
                    active: true,
                    currentOrganizationId: org.id
                }
            });

            // Create membership
            await prisma.organizationMember.create({
                data: {
                    organizationId: org.id,
                    userId: user.id,
                    role: 'OWNER'
                }
            });

            console.log('✅ Admin user created successfully!');
        }

        console.log('');
        console.log('🔑 Login Credentials:');
        console.log(`   Username: ${email}`);
        console.log(`   Password: ${password}`);
        console.log('');
        console.log('🌐 Login at: http://localhost:5173/login');

    } catch (error) {
        console.error('❌ Error:', error.message);
        if (error.message.includes('connect')) {
            console.error('');
            console.error('💡 Make sure your DATABASE_URL in .env is correct and the database is running.');
        }
    } finally {
        await prisma.$disconnect();
    }
}

createAdmin();
