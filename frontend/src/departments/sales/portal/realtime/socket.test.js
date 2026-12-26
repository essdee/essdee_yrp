import { describe, expect, it, vi } from "vitest"
import { io } from "socket.io-client"
import { acquireSocket, releaseSocket, getSocketUrl } from "./socket"

const page = { protocol: "http:", hostname: "yrp.site", origin: "http://yrp.site:8002" }

describe("socket URL", () => {
	it("uses the socketio port for a built page in developer mode", () => {
		expect(getSocketUrl({ site: "yrp.site", port: 9002, use_port: true }, page)).toBe("http://yrp.site:9002/yrp.site")
	})

	it("uses the Vite origin (proxied /socket.io) in Vite dev", () => {
		const vite = { protocol: "http:", hostname: "localhost", origin: "http://localhost:8090" }
		expect(getSocketUrl({ site: "yrp.site", port: 9002, use_port: true }, vite, { isViteDev: true })).toBe("http://localhost:8090/yrp.site")
	})

	it("uses the page origin in production, whatever the port", () => {
		const live = { protocol: "https:", hostname: "erp.example.com", origin: "https://erp.example.com" }
		expect(getSocketUrl({ site: "erp.example.com", port: 9000, use_port: false }, live)).toBe("https://erp.example.com/erp.example.com")
	})

	it("falls back to the page origin without a port", () => {
		expect(getSocketUrl({ site: "yrp.site", port: null, use_port: true }, page)).toBe("http://yrp.site:8002/yrp.site")
	})
})

vi.mock("socket.io-client", () => ({ io: vi.fn(() => ({ disconnect: vi.fn() })) }))

it("shares a websocket-only connection and releases the last subscriber", () => {
	const config = { site: "yrp.site" }
	const socket = acquireSocket(config, page)
	expect(acquireSocket(config, page)).toBe(socket)
	expect(io).toHaveBeenCalledOnce()
	expect(io.mock.calls[0][1].transports).toEqual(["websocket"])
	releaseSocket()
	expect(socket.disconnect).not.toHaveBeenCalled()
	releaseSocket()
	expect(socket.disconnect).toHaveBeenCalledOnce()
})
