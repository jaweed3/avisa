import { createApp } from "./app";
import { env } from "./config/env";

const app = createApp().listen(env.PORT);
console.log(`Avisa AI Service jalan di http://localhost:${app.server?.port}`);
