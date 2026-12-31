import assert from "node:assert/strict"
import test from "node:test"
import { getFinishingInwardPrintOptions, prepareFinishingInwardPrint } from "../src/api/finishing.js"

test("inward print APIs send the plan with selected sizes and colours", async () => {
	const previousFetch = globalThis.fetch, previousWindow = globalThis.window
	const requests = []
	globalThis.window = { csrf_token: "token" }
	globalThis.fetch = async (url, options) => { requests.push({ url, args: JSON.parse(options.body) }); return { ok: true, status: 200, json: async () => ({ message: {} }) } }
	try {
		await getFinishingInwardPrintOptions("FP-1")
		await prepareFinishingInwardPrint("FP-1", ["S", "M"], ["Red", "Blue"])
	} finally {
		globalThis.fetch = previousFetch
		globalThis.window = previousWindow
	}
	assert.match(requests[0].url, /finishing\.web_workspace\.get_inward_print_options$/)
	assert.deepEqual(requests[0].args, { name: "FP-1" })
	assert.match(requests[1].url, /finishing\.web_workspace\.prepare_inward_print$/)
	assert.deepEqual(requests[1].args, { name: "FP-1", sizes: ["S", "M"], colours: ["Red", "Blue"] })
})
