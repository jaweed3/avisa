import { createApp } from "./app";
import { assertSafeRuntimeConfig, env } from "./config/env";

assertSafeRuntimeConfig();

const app = createApp().listen({ hostname: env.HOST, port: env.PORT });
console.log(`Avisa AI Service jalan di http://${env.HOST}:${app.server?.port}`);
