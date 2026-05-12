import { auth } from "../server/auth.js";
import { prisma } from "../server/db.js";

const email = process.argv[2];
const newPassword = process.argv[3];

if (!email || !newPassword) {
  console.error("usage: tsx scripts/reset-password.ts <email> <new-password>");
  process.exit(1);
}

const user = await prisma.user.findUnique({ where: { email } });
if (!user) {
  console.error(`no user with email ${email}`);
  process.exit(1);
}

const ctx = await auth.$context;
const hash = await ctx.password.hash(newPassword);

const updated = await prisma.account.updateMany({
  where: { userId: user.id, providerId: "credential" },
  data: { password: hash },
});

console.log(`updated ${updated.count} credential row(s) for ${email}`);
await prisma.$disconnect();
