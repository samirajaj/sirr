import { createApplication } from './app.js';

const port = Number(process.env['PORT'] ?? '3001');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535');
const origins = (process.env['CORS_ORIGINS'] ?? 'http://localhost:3000,http://127.0.0.1:3000').split(',').map(origin => origin.trim()).filter(Boolean);
const app = await createApplication(origins);
await app.listen(port, process.env['HOST'] ?? '127.0.0.1');
console.log(`Sirr foundation API listening at ${await app.getUrl()}/api/v1/health`);
