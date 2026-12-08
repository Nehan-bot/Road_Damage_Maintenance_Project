import NextAuth, { type NextAuthOptions } from "next-auth";
import type { OAuthConfig } from "next-auth/providers/oauth";

const issuer = process.env.OIDC_ISSUER?.replace(/\/+$/, "");

const providers: NextAuthOptions["providers"] = issuer
  ? [
      {
        id: "oidc",
        name: process.env.OIDC_PROVIDER_NAME || "Organization login",
        type: "oauth",
        issuer,
        wellKnown: `${issuer}/.well-known/openid-configuration`,
        clientId: process.env.OIDC_CLIENT_ID,
        clientSecret: process.env.OIDC_CLIENT_SECRET,
        checks: ["pkce", "state"],
        idToken: true,
        authorization: { params: { scope: "openid profile email" } },
        profile(profile) {
          return {
            id: String(profile.sub),
            name: [profile.name, profile.preferred_username, profile.email].find((value) => typeof value === "string") as string | undefined,
            // Role allowlists are based on verified identity email only.
            email: profile.email_verified === true && typeof profile.email === "string"
              ? profile.email
              : null,
            image: typeof profile.picture === "string" ? profile.picture : null,
          };
        },
      } as OAuthConfig<Record<string, unknown>>,
    ]
  : [];

export const authOptions: NextAuthOptions = {
  providers,
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
};

export default NextAuth(authOptions);
