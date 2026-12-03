// Load .env.local then .env (same precedence as Next.js) for Node scripts.
import { config } from 'dotenv';

config({ path: '.env.local', quiet: true });
config({ path: '.env', quiet: true });
