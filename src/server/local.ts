import "dotenv/config";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

app.listen(port, "127.0.0.1", () => {
  console.log(`Make My Marriage API listening on http://127.0.0.1:${port}`);
});
