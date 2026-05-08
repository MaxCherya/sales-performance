import { createAuthClient } from "better-auth/react";
import { organizationClient, twoFactorClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "/",
  plugins: [organizationClient(), twoFactorClient(), passkeyClient()],
});

export const { useSession, signIn, signUp, signOut } = authClient;
