import { bindings, defineConfig, defineWorker, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export const durableUsersWorker = defineWorker({
name: "durable-users",
		compatibilityDate: "2026-12-17",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {},
		exports:{UserStore:exports.durableObject({ storage: "sqlite" })},
		previewUrls: false,
		workersDev: false,
		domains: []
});

export default defineConfig({
	worker: durableUsersWorker,
});
