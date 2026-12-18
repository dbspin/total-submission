import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.TOTAL_SUBMISSION_DB ?? "./data/app.db",
  },
  verbose: true,
  strict: true,
});
