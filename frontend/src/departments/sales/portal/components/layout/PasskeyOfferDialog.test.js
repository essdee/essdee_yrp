// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import { createPasskey, runConfirmed } from "@/auth/passkey"
import { requestPasskeyOffer, shouldOfferPasskey } from "@/auth/passkey-offer"
import { useSessionStore } from "@/stores/session"
import PasskeyOfferDialog from "./PasskeyOfferDialog.vue"

vi.mock("@/stores/boot", () => ({ useBootStore: () => ({ user: "Guest", setCsrfToken: vi.fn() }) }))
vi.mock("@/auth/passkey-offer", async (importOriginal) => ({ ...(await importOriginal()), shouldOfferPasskey: vi.fn() }))
vi.mock("@/auth/passkey", () => ({
	createPasskey: vi.fn(),
	isPromptDismissed: (error) => error?.name === "NotAllowedError",
	runConfirmed: vi.fn((change) => change()),
}))

let app
let session

const flush = async () => {
	for (let round = 0; round < 4; round++) {
		await new Promise((resolve) => setTimeout(resolve))
		await nextTick()
	}
}
const offer = () => document.querySelector("[data-passkey-offer-add]")

async function mount() {
	const pinia = createPinia()
	app = createApp(PasskeyOfferDialog).use(pinia)
	session = useSessionStore(pinia)
	const root = document.createElement("div")
	document.body.append(root)
	app.mount(root)
	await flush()
}

async function logIn(user, { isOtp = true } = {}) {
	if (isOtp) requestPasskeyOffer(user)
	session.signIn({ user, csrf_token: "token" })
	await flush()
}

beforeEach(() => {
	vi.clearAllMocks()
	shouldOfferPasskey.mockResolvedValue(true)
})
afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
})

describe("passkey offer after login", () => {
	it("shows nothing on a page load or a passkey login", async () => {
		await mount()
		await logIn("ravi", { isOtp: false })
		expect(offer()).toBeNull()
		expect(shouldOfferPasskey).not.toHaveBeenCalled()
	})

	it("asks once per OTP login; Not now closes it until the next login", async () => {
		await mount()
		await logIn("ravi")
		expect(shouldOfferPasskey).toHaveBeenCalledWith("ravi")
		expect(offer()).not.toBeNull()
		document.querySelector("[data-passkey-offer-later]").click()
		await flush()
		expect(offer()).toBeNull()

		await logIn("ravi")
		expect(offer()).not.toBeNull()
	})

	it("shows nothing when the user already has a passkey", async () => {
		shouldOfferPasskey.mockResolvedValue(false)
		await mount()
		await logIn("ravi")
		expect(offer()).toBeNull()
	})

	it("adds a passkey, with a confirmation when needed", async () => {
		createPasskey.mockResolvedValue({ name: "pk" })
		await mount()
		await logIn("ravi")
		offer().click()
		await flush()
		expect(runConfirmed).toHaveBeenCalledOnce()
		expect(createPasskey).toHaveBeenCalledOnce()
		expect(offer()).toBeNull()
	})

	it("stays open when the browser prompt is cancelled", async () => {
		createPasskey.mockRejectedValue(Object.assign(new Error("cancel"), { name: "NotAllowedError" }))
		await mount()
		await logIn("ravi")
		offer().click()
		await flush()
		expect(offer()).not.toBeNull()
	})
})
