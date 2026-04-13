const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    const users = await prisma.user.findMany({
        select: { email: true, role: true, active: true, displayName: true }
    });
    console.log('Users in database:');
    users.forEach(u => {
        console.log(`  ${u.email} | ${u.role} | ${u.active ? 'active' : 'inactive'} | ${u.displayName}`);
    });
    if (users.length === 0) {
        console.log('  (no users found)');
    }
    await prisma.$disconnect();
}

main().catch(e => { console.error(e.message); process.exit(1); });
