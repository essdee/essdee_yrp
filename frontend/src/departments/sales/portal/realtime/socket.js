import { io } from "socket.io-client"

let client = null
let users = 0

/** Frappe's Socket.IO namespace URL: the socketio port in developer mode (built page), else the page origin. */
export function getSocketUrl(socket, location, { isViteDev = false } = {}) {
	const usePort = socket.use_port && socket.port && !isViteDev
	const origin = usePort ? `${location.protocol}//${location.hostname}:${socket.port}` : location.origin
	return `${origin}/${socket.site}`
}

/** One shared connection for the page; the server joins the `user:<user>` room from the `sid` cookie. */
export function acquireSocket(socket, location = window.location) {
	users += 1
	client ??= io(getSocketUrl(socket, location, { isViteDev: import.meta.env.DEV }), {
		path: "/socket.io",
		transports: ["websocket"],
		withCredentials: true,
		reconnectionAttempts: Infinity,
		reconnectionDelayMax: 10_000,
	})
	return client
}

/** Disconnect once the last report view is gone. */
export function releaseSocket() {
	users = Math.max(0, users - 1)
	if (users || !client) return
	client.disconnect()
	client = null
}
