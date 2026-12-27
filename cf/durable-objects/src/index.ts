import { env, exports } from "cloudflare:workers";
export { Room } from "./room";

export default {
    fetch(request): Response | Promise<Response> {
        const room = /^\/rooms\/([\w-]{1,64})$/.exec(new URL(request.url).pathname)?.[1];
        if (!room) return new Response(null, { status: 404 });
        return exports.Room.getByName(room).fetch(request);
    }
} satisfies ExportedHandler;
