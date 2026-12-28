import { bindings, exports, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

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
		env: {},
		exports: {
			Room: exports.durableObject({ storage: "sqlite" })
		},
		previewUrls: true,
		workersDev: true,
		domains: []
	},
});
