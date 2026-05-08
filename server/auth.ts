import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization, twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { prisma } from "./db.js";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { DEFAULT_ORG_SLUG } from "./bootstrap.js";

if (!env.BETTER_AUTH_SECRET || !env.BETTER_AUTH_URL) {
  throw new Error(
    "BETTER_AUTH_SECRET and BETTER_AUTH_URL must be set when auth is mounted",
  );
}

const isProd = env.NODE_ENV === "production";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [
    env.BETTER_AUTH_URL,
    ...env.ALLOWED_ORIGINS,
    // Vite dev server proxies /api here; the browser's Origin is 5173.
    ...(env.NODE_ENV === "development"
      ? ["http://localhost:5173", "http://127.0.0.1:5173"]
      : []),
  ],

  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 10,
    requireEmailVerification: false,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },

  advanced: {
    cookiePrefix: "sp",
    defaultCookieAttributes: {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
    },
  },

  plugins: [
    organization(),
    twoFactor({
      issuer: "Sales Performance",
    }),
    passkey({
      rpName: "Sales Performance",
      // Relying-party ID must be the host the user is on. In dev that's
      // localhost. better-auth derives this from baseURL by default; setting
      // explicitly avoids ambiguity.
    }),
  ],

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // First-user-wins for the seeded Default Organization (which already
          // has the RingCentral integration). Subsequent signups get their own
          // org.
          try {
            const defaultOrg = await prisma.organization.findUnique({
              where: { slug: DEFAULT_ORG_SLUG },
            });
            if (!defaultOrg) return;

            const existingMembers = await prisma.member.count({
              where: { organizationId: defaultOrg.id },
            });

            if (existingMembers === 0) {
              await prisma.member.create({
                data: {
                  organizationId: defaultOrg.id,
                  userId: user.id,
                  role: "owner",
                },
              });
              logger.info(
                { userId: user.id, orgId: defaultOrg.id },
                "first_user_claimed_default_org",
              );
            } else {
              const slug = `org-${user.id.slice(0, 8)}`;
              const newOrg = await prisma.organization.create({
                data: { name: `${user.name}'s Workspace`, slug },
              });
              await prisma.member.create({
                data: {
                  organizationId: newOrg.id,
                  userId: user.id,
                  role: "owner",
                },
              });
              logger.info(
                { userId: user.id, orgId: newOrg.id },
                "new_user_org_created",
              );
            }
          } catch (err) {
            logger.error({ err, userId: user.id }, "post_signup_org_setup_failed");
          }
        },
      },
    },
  },
});

export type Auth = typeof auth;
