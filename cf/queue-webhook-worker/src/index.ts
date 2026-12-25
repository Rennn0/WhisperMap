import { env } from "cloudflare:workers";
import type { Job } from "./types"

class PermanentError extends Error { }

async function isAuthorized(orderId: string, token: string): Promise<boolean> {
	if (!orderId || !/^[0-9a-f]{64}$/.test(token)) return false;

	const enc = new TextEncoder();
	const key = await crypto.subtle.importKey
		("raw", enc.encode(env.QUEUE_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
	const signature = Uint8Array.from(token.match(/../g)!, h => parseInt(h, 16));
	return crypto.subtle.verify("HMAC", key, signature, enc.encode(orderId));
}

export default {
	async fetch(request): Promise<Response> {
		if (request.method !== "POST") return new Response(null, { status: 405 });

		const params = new URL(request.url).searchParams;
		const orderId = params.get("orderId") ?? "";
		const token = params.get("token") ?? "";

		if (!await isAuthorized(orderId, token)) return new Response(null, { status: 401 });

		// Persist first: if this throws, the caller gets a 500 and nothing is queued.
		const body = await request.text();
		const saved = await env.XATI_DB
			.prepare("INSERT INTO PaymentCallbacks (OrderId, Body) VALUES (?, ?) RETURNING Id")
			.bind(orderId, body)
			.first<{ Id: number }>();
		if (!saved) throw new Error(`Callback for order ${orderId} was not saved`);
		//

		const job: Job = {
			type: "flitt.callback",
			payload: { callbackId: saved.Id, orderId, body }
		};
		await env.MY_QUEUE.send(job);
		return new Response(null, { status: 202 });
	},

	async queue(batch): Promise<void> {
		for (const msg of batch.messages) {
			try {
				await handleJob(msg.body);
				msg.ack();
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				console.error(`Job ${msg.id} attempt ${msg.attempts} failed: ${message}`);
				if (error instanceof PermanentError && msg.attempts >= 3) msg.ack(); // raw body is still in D1
				else msg.retry();
			}
		}
	}

} satisfies ExportedHandler<Env, Job>;

const handleJob = async (job: Job): Promise<void> => {
	switch (job.type) {
		case "flitt.callback":
			{
				const { orderId, body } = job.payload;
				const url = new URL(`/webhook/payment/order/${encodeURIComponent(orderId)}`, env.FLITT_BACKEND_URL);
				url.searchParams.set("secret", env.WEBHOOK_SECRET);
				const res = await fetch(url, {
					method: "POST", headers: { "content-type": "application/json" }, body
				});
				if (!res.ok) {
					const text = `Backend returned ${res.status} for order ${orderId}`;
					throw res.status === 404 || res.status === 400 ? new PermanentError(text) : new Error(text);
				}
				break;
			}
		default: throw new Error(`unknown job type: ${job.type}`);
	}
}