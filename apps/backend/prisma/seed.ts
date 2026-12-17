
import {
  PrismaClient,
  UserRole,
  UserStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('Starting MISHWAR database seed...');

  const adminPhone = process.env.ADMIN_PHONE?.trim();

  if (!adminPhone) {
    throw new Error(
      'ADMIN_PHONE environment variable is required.',
    );
  }

  if (!/^\+[1-9]\d{7,14}$/.test(adminPhone)) {
    throw new Error(
      'ADMIN_PHONE must be a valid international phone number.',
    );
  }

  const existingAdmin = await prisma.user.findUnique({
    where: {
      phone: adminPhone,
    },
    select: {
      id: true,
      role: true,
      status: true,
    },
  });

  if (existingAdmin && existingAdmin.role !== UserRole.ADMIN) {
    throw new Error(
      'The ADMIN_PHONE belongs to an existing non-admin account. No changes were made.',
    );
  }

  await prisma.user.upsert({
    where: {
      phone: adminPhone,
    },
    update: {},
    create: {
      phone: adminPhone,
      fullName: 'System Admin',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    },
  });

  console.log('MISHWAR admin account verified successfully.');
  console.log(
    'Pricing rules were not created. They must be configured by the admin.',
  );
}

main()
  .catch((error: unknown) => {
    console.error('MISHWAR database seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
