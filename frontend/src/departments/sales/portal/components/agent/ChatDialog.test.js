// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import { createPinia } from "pinia"
import ChatDialog from "./ChatDialog.vue"
import { getChatMessages } from "@/api/agent"
const socket = vi.hoisted(() => ({ on: vi.fn(), off: vi.fn() }))
vi.mock("@/realtime/socket", () => ({ acquireSocket: () => socket, releaseSocket: vi.fn() }))
vi.mock("@/api/agent", () => ({ getChatMessages: vi.fn(async () => [{ name: "message", message: "New message", message_type: "Chat" }]), getChatMessagesCount: vi.fn(async () => 1) }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { props: ["open"], template: '<div v-if="open"><slot /></div>' } }))
vi.mock("./ChatPointsDialog.vue", () => ({ default: { render: () => null } }))
let app
const flush = async () => { await new Promise((resolve) => setTimeout(resolve)); await nextTick() }
afterEach(() => { app?.unmount(); vi.clearAllMocks() })
it("reloads on reopening, scoped messages and reconnect; releases listeners", async () => {
	const props = reactive({ name: "CHAT-A", open: false })
	app = createApp({ render: () => h(ChatDialog, props) }).use(createPinia()); app.mount(document.createElement("div"))
	expect(getChatMessages).not.toHaveBeenCalled()
	props.open = true; await flush()
	expect(getChatMessages).toHaveBeenLastCalledWith("CHAT-A", 0)
	props.open = false; await flush(); props.open = true; await flush()
	expect(getChatMessages).toHaveBeenCalledTimes(2)
	const listeners = Object.fromEntries(socket.on.mock.calls)
	listeners.mobile_chat_message({ chat: "OTHER" }); await flush()
	expect(getChatMessages).toHaveBeenCalledTimes(2)
	listeners.mobile_chat_update({ chat: "CHAT-A" }); await flush()
	listeners.connect(); await flush()
	listeners.partner_chat_update(); await flush()
	expect(getChatMessages).toHaveBeenCalledTimes(5)
	props.open = false; await flush(); listeners.partner_chat_update(); await flush()
	expect(getChatMessages).toHaveBeenCalledTimes(5)
	app.unmount(); app = null
	expect(socket.off).toHaveBeenCalledWith("partner_chat_update", listeners.partner_chat_update)
})
