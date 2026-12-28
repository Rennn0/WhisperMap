import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [cloudflare()],
	server: {
		// The rooms worker (../durable-objects) runs on Vite's default port, 5173.
		port: 5174,
		strictPort: true,
		proxy: { "/room": { target: "http://127.0.0.1:5173", ws: true } },
	},
	fmt: { useTabs: true },
	lint: { options: { typeAware: true, typeCheck: true } },
});
