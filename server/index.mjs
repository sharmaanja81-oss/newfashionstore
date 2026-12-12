import http from 'node:http';
import { config } from './config.mjs';
import { runMigrations } from './db.mjs';
import { Router } from './router.mjs';

import { registerAuthRoutes } from './routes/authRoutes.mjs';
import { registerProductRoutes } from './routes/productRoutes.mjs';
import { registerOrderRoutes } from './routes/orderRoutes.mjs';
import { registerCouponRoutes } from './routes/couponRoutes.mjs';
import { registerStoreRoutes } from './routes/storeRoutes.mjs';
import { registerAdminRoutes } from './routes/adminRoutes.mjs';
import { registerCmsRoutes } from './routes/cmsRoutes.mjs';

// 1. Migrations run before server listens (see startServer)

// 2. Initialize router and register all feature routes
export const router = new Router();
registerAuthRoutes(router);
registerProductRoutes(router);
registerOrderRoutes(router);
registerCouponRoutes(router);
registerStoreRoutes(router);
registerAdminRoutes(router);
registerCmsRoutes(router);

// 3. Create HTTP server instance
export const server = http.createServer((req, res) => {
  router.handle(req, res);
});

// 4. Start listening if run directly or called
export async function startServer(port = config.port) {
  await runMigrations();
  return new Promise((resolve) => {
    server.listen(port, () => {
      console.log(`\n================================================================`);
      console.log(` ✨ Anjali Creative Collection REST API & Storefront Online!`);
      console.log(` 🌐 Storefront: http://localhost:${port}`);
      console.log(` ⚙️  Admin:      http://localhost:${port}/admin/`);
      console.log(` 🔒 Environment: ${config.nodeEnv}`);
      console.log(` 📦 Database:    ${config.dbPath}`);
      console.log(`================================================================\n`);
      resolve(server);
    });
  });
}

// Auto-start when executed directly
if (process.argv[1] && process.argv[1].endsWith('index.mjs')) {
  startServer();
}
