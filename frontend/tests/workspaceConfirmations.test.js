import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { computed, reactive, ref } from "vue"

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8")
function constDeclaration(source, name, optional = false) {
	const start = source.search(new RegExp(`^const ${name} =`, "m"))
	if (start < 0) {
		assert.ok(optional, name)
		return ""
	}
	let depth = 0, quote = ""
	for (let index = start; index < source.length; index++) {
		const ch = source[index]
		if (quote) {
			if (ch === "\\") index++
			else if (ch === quote) quote = ""
			continue
		}
		if (ch === "'" || ch === '"' || ch === "`") quote = ch
		else if (ch === "(" || ch === "{" || ch === "[") depth++
		else if (ch === ")" || ch === "}" || ch === "]") depth--
		else if (ch === "\n" && depth === 0) return source.slice(start, index)
	}
	return source.slice(start)
}
function declaration(source, name) {
	const start = source.search(new RegExp(`^(?:async )?function ${name}\\(`, "m"))
	assert.ok(start >= 0, name)
	const rest = source.slice(start)
	const line = rest.split("\n")[0]
	return line.endsWith("}") ? line : rest.slice(0, rest.indexOf("\n}") + 2)
}
function workspace(path, isWorkOrder) {
	const source = read(path), calls = []
	const script = source.split("<script setup>")[1].split("</script>")[0]
	const declarations = [
		["lifecycleConfirmTitle", false],
		["lifecycleConfirmLabel", false],
		["completionCancellationMessage", true],
		["lifecycleConfirmMessage", false],
	].map(([name, optional]) => constDeclaration(script, name, optional)).filter(Boolean).join("\n")
	const functions = ["runWorkspaceAction", "requestLifecycleAction", "confirmLifecycleAction"].map(name => declaration(script, name)).join("\n")
	const api = new Function("computed", "reactive", "ref", "calls", `
		const workspace = ref({ record: { name: "WO-1" } }), currentName = ref("DC-1"), form = reactive({})
		const pendingLifecycleCommand = ref(""), lifecycleConfirmVisible = ref(false)
		const runLifecycleAction = async command => calls.push(command)
		const runCommand = async command => calls.push(command)
		const save = async submit => calls.push({ submit })
		const editWorkOrder = () => {}, openAction = () => {}
		${declarations}\n${functions}
		return { runWorkspaceAction, confirmLifecycleAction, lifecycleConfirmVisible, lifecycleConfirmTitle, lifecycleConfirmLabel, lifecycleConfirmMessage, requestLifecycleAction }
	`)(computed, reactive, ref, calls)
	if (isWorkOrder) {
		const submitAction = source.split("\n").find(line => line.includes('add("submit",'))
		new Function("add", "requestLifecycleAction", submitAction)((_key, _label, _icon, command) => command(), api.requestLifecycleAction)
		assert.equal(api.lifecycleConfirmVisible.value, true)
		assert.deepEqual(calls, [])
		api.lifecycleConfirmVisible.value = false
	}
	return { ...api, calls }
}

for (const [label, path, isWorkOrder, name, cancelMessage, cancelLabel] of [
	["Work Order", "departments/FabricWorkOrder.vue", true, "WO-1", "Cancel WO-1? This keeps the document for audit but stops further processing."],
	["Delivery Challan", "departments/fabric-store/DeliveryChallanWorkspace.vue", false, "DC-1", "Cancel DC-1? This keeps the document for audit and reverses its submitted effect."],
	["Goods Received Note", "departments/fabric-store/GoodsReceivedNoteWorkspace.vue", false, "DC-1", "Cancel DC-1? This keeps the receipt for audit and reverses its submitted effect.", "Cancel GRN"],
]) {
	test(`${label} Submit waits for lifecycle confirmation; Cancel and Amend keep their wording`, async () => {
		const state = workspace(path, isWorkOrder)
		await state.runWorkspaceAction("submit")
		assert.equal(state.lifecycleConfirmVisible.value, true)
		assert.equal(state.lifecycleConfirmTitle.value, `Submit ${label}?`)
		assert.equal(state.lifecycleConfirmMessage.value, `Permanently submit ${name}?`)
		assert.equal(state.lifecycleConfirmLabel.value, "Submit")
		assert.deepEqual(state.calls, [])
		state.lifecycleConfirmVisible.value = false
		assert.deepEqual(state.calls, [])
		await state.runWorkspaceAction("submit")
		await state.confirmLifecycleAction()
		assert.deepEqual(state.calls, [isWorkOrder ? "submit" : { submit: true }])
		assert.equal(state.lifecycleConfirmVisible.value, false)
		await state.confirmLifecycleAction()
		assert.equal(state.calls.length, 1)
		await state.runWorkspaceAction("cancel")
		assert.equal(state.lifecycleConfirmTitle.value, `Cancel ${label}?`)
		assert.equal(state.lifecycleConfirmLabel.value, cancelLabel || `Cancel ${label}`)
		assert.equal(state.lifecycleConfirmMessage.value, cancelMessage)
		await state.runWorkspaceAction("amend")
		assert.equal(state.lifecycleConfirmTitle.value, `Amend ${label}?`)
		assert.equal(state.lifecycleConfirmMessage.value, `Create a new draft amendment from ${name}?`)
		assert.equal(state.lifecycleConfirmLabel.value, "Create Amendment")
	})
}

test("CPM transaction Submit confirms identity and only submits on accept", async () => {
	const source = read("departments/cutting/CpmTransactionDialog.vue").split("<script setup>")[1].split("</script>")[0].replace(/^import .*$/gm, "")
	const confirmations = [], calls = []
	const state = new Function("ref", "watch", "defineProps", "defineEmits", "useActionConfirmation", "changeLinkedTransactionStatus", `${source}\nreturn { record, changeStatus }`)(
		ref, () => {}, () => ({ cuttingPlan: "CP-1" }), () => () => {}, () => options => confirmations.push(options),
		async (...args) => { calls.push(args); return { doctype: "YRP Stock Entry", name: "STE-1" } },
	)
	state.record.value = { doctype: "YRP Stock Entry", name: "STE-1" }
	await state.changeStatus("submit")
	assert.equal(confirmations[0].header, "Submit YRP Stock Entry?")
	assert.equal(confirmations[0].message, "Permanently submit YRP Stock Entry STE-1?")
	assert.equal(confirmations[0].acceptLabel, "Submit")
	assert.equal(confirmations[0].acceptIcon, "pi pi-check")
	assert.deepEqual(calls, [])
	await confirmations[0].accept()
	assert.deepEqual(calls, [["CP-1", "YRP Stock Entry", "STE-1", "submit"]])
	await state.changeStatus("cancel")
	assert.equal(confirmations[1].acceptLabel, "Cancel Document")
	assert.equal(calls.length, 1)
})

test("Work Order Reopen waits for confirmation before calling the command", async () => {
	const state = workspace("departments/FabricWorkOrder.vue", false)
	await state.runWorkspaceAction("reopen")
	assert.equal(state.lifecycleConfirmVisible.value, true)
	assert.equal(state.lifecycleConfirmTitle.value, "Reopen Work Order?")
	assert.equal(state.lifecycleConfirmMessage.value, "Are you sure you want to reopen this Work Order?")
	assert.equal(state.lifecycleConfirmLabel.value, "Reopen")
	assert.deepEqual(state.calls, [])
	await state.confirmLifecycleAction()
	assert.deepEqual(state.calls, ["reopen"])
})
