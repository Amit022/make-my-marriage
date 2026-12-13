import express from "express";
import { configureApp } from "./server/app.js";

// Vercel recognizes this Express entry point and runs it as a Function.
const app = express();
configureApp(app);

export default app;
