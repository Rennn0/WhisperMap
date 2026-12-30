import { bindings, exports, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
import { durableUsersWorker } from "../durable-users/cloudflare.config.ts";

export default defineConfig({
	worker: {
		name: "durable-objects",
		compatibilityDate: "2026-12-17",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			USER_STORE: bindings.durableObject({ worker: durableUsersWorker, exportName: "UserStore" })
		},
		exports: {
			Room: exports.durableObject({ storage: "sqlite" })
		},
		previewUrls: true,
		workersDev: true,
		domains: []
	},
});
