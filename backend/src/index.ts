import { createApp } from './app';
import { db } from './db/connection';

const PORT = process.env.PORT || 3001;

const app = createApp(db);

app.listen(PORT, () => {
  console.log(`Leave Scheduler API listening on http://localhost:${PORT}`);
});
