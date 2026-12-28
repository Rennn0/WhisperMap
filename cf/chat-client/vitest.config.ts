import { defineConfig } from "vite-plus";

// Separate from vite.config.ts because these tests don't need the Cloudflare plugin.
export default defineConfig({
	test: { env: { VITE_ROOM_SERVER: "ws://rooms.test" } },
});
