import { createApp } from "./server/app.js";

// Vercel recognizes this Express entry point and runs it as a Function.
const app = createApp();

export default app;
