import "dotenv/config";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const app = createApp();
// The API binds only to loopback, where Vite overwrites X-Forwarded-For.
app.set("trust proxy", (address: string, hop: number) => hop === 0 && address === "127.0.0.1");

app.listen(port, "127.0.0.1", () => {
  console.log(`Make My Marriage API listening on http://127.0.0.1:${port}`);
});
