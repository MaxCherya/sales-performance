import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization, twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { prisma } from "./db.js";
import { env } from "./env.js";
import { logger } from "./logger.js";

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
    // 24h absolute expiry with a 1h sliding update — short enough that a
    // stolen cookie has a small useful window, long enough that active users
    // don't get bounced mid-day. Bump back up if customer support tickets
    // suggest people are getting logged out unexpectedly.
    expiresIn: 60 * 60 * 24,
    updateAge: 60 * 60,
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
          // Every new signup gets their own fresh workspace. They can be
          // invited into other orgs via the team invitation flow.
          //
          // We DO NOT auto-claim the seeded Default Organization here —
          // doing so would let whoever signs up first after a deploy capture
          // an org that already has RC/MS integrations + customer data.
          // Bootstrap accounts must be created by an operator (e.g. via
          // scripts/reset-password.ts) and explicitly added to the seeded org.
          try {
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
          } catch (err) {
            logger.error({ err, userId: user.id }, "post_signup_org_setup_failed");
          }
        },
      },
    },
  },
});

export type Auth = typeof auth;
