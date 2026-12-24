import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
import type { Job } from "./src/types.ts";


export default defineConfig({
	worker: {
		name: "queue-webhook-worker",
		compatibilityDate: "2026-12-17",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			MY_QUEUE: bindings.queue<Job>({ name: "webhook" }),
			QUEUE_TOKEN: bindings.secret(),
			WEBHOOK_SECRET:bindings.secret(),
			XATI_DB: bindings.d1({ name: "xati-db", id: "46cb2a6c-7bb4-4f4e-8ad8-2f2407bb48be" }),
			FLITT_BACKEND_URL: bindings.secret(),
		},
		triggers: [
			triggers.queue({
				name: "webhook",
				maxBatchSize: 10,
				maxBatchTimeout: 5,
				maxRetries: 50,
				retryDelay: 600,
				deadLetterQueue: "webhook-dlq"
			}),
		],
		domains: ["queue.x-ati.com"],
		workersDev: false,
		previewUrls: false,
	},
});
