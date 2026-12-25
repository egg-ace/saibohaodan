import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { drizzle } from "drizzle-orm/d1";
import type { Env } from "./app.ts";

const base = () => ({
  id: text().primaryKey(),
  createdAt: integer({ mode: "timestamp_ms" }).notNull(),
  updatedAt: integer({ mode: "timestamp_ms" }).notNull(),
});
const time = () => integer({ mode: "timestamp_ms" });
const schema = {
  user: sqliteTable("user", {
    ...base(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: integer({ mode: "boolean" }).notNull(),
    image: text(),
  }),
  account: sqliteTable("account", {
    ...base(),
    userId: text().notNull(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    password: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: time(),
    refreshTokenExpiresAt: time(),
    scope: text(),
  }),
  session: sqliteTable("session", {
    ...base(),
    userId: text().notNull(),
    token: text().notNull().unique(),
    expiresAt: time().notNull(),
    ipAddress: text(),
    userAgent: text(),
  }),
  verification: sqliteTable("verification", {
    ...base(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: time().notNull(),
  }),
};
export function auth(env: Env, siteOrigin: string) {
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32)
    throw Error("请设置 BETTER_AUTH_SECRET");
  return betterAuth({
    baseURL: siteOrigin,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(env.DB as Parameters<typeof drizzle>[0]), {
      provider: "sqlite",
      schema,
      transaction: false,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },
    advanced: {
      useSecureCookies: siteOrigin.startsWith("https://"),
      ipAddress: { disableIpTracking: true },
    },
    telemetry: { enabled: false },
  });
}
