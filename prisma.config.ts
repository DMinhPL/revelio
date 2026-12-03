// Prisma CLI config. The SQL files in core/db/sql are the source of truth for the
// database (tables, views, functions, triggers); Prisma only reads it (`db pull`)
// and generates the typed client. Never run `prisma migrate` / `db push` here.
import { config } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

config({ path: '.env.local', quiet: true });
config({ path: '.env', quiet: true });

export default defineConfig({
  schema: 'core/db/schema.prisma',
  datasource: { url: env('DATABASE_URL') },
});
