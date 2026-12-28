import { defineConfig } from "cf/config";

// No entrypoint: this Worker only serves the built files.
export default defineConfig({
	worker: {
		name: "chat-client",
		compatibilityDate: "2026-12-17",
	},
});
