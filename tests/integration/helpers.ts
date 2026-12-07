import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/core";
import { generateTotpSecret } from "@/lib/totp";
import { seedDefaultCategories } from "@/lib/wallet/service";

export { prisma };

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "PushSubscription", "MonthlyReport", "FollowUp", "Feedback", "BudgetCategory", "Budget", "EnvelopeMovement", "Allocation", "AllocationRule", "AllocationProfile", "Goal", "Envelope", "OrderEvent", "OrderCharge", "OrderStep", "Transaction", "Order", "CatalogItem", "Client", "Category", "SecurityEvent", "Session", "BackupCode", "User" RESTART IDENTITY CASCADE',
  );
}

export async function createOwner(email = "proprietaire@test.local") {
  const user = await prisma.user.create({
    data: { email, passwordHash: await hashPassword("phrase-de-test-assez-longue"), totpSecret: generateTotpSecret(), totpEnabled: true },
  });
  await seedDefaultCategories(prisma, user.id);
  return user;
}

export async function category(userId: string, name: string) {
  return prisma.category.findFirstOrThrow({ where: { userId, name } });
}
