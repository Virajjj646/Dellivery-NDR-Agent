import { config } from './config.js';
import { connectDatabase, createTables } from './db.js';
import { createApp } from './app.js';
import { startJobs } from './jobs.js';

connectDatabase(config.databaseUrl);
await createTables();
createApp().listen(config.port, () => console.log(`NDR Rescue is listening on port ${config.port}`));
startJobs();
