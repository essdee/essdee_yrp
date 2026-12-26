<script setup>
import { computed, reactive, ref, watch } from "vue"
import { createAssetMovement } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"

/** Single-asset Quick Transfer DC Dialog launched directly from the Asset Verification Dialog.
 * Raises an `Internal Transfer` EYP Asset Movement DC (moves asset to In Transit until GRN). */
const props = defineProps({
	open: Boolean,
	asset: { type: Object, default: null },
	location: { type: String, default: "" },
})
const emit = defineEmits(["update:open", "created"])
const toast = useToastStore()

const REASON_PRESETS = ["Production requirement", "Repair / service", "Relocation", "Idle – shifted to store"]

const form = reactive({
	target_location: "",
	qty: "1",
	receiver_name: "",
	reason: "",
	remarks: "",
})
const isSaving = ref(false)
const error = ref("")

const sourceLocation = computed(() => props.asset?.current_location || props.location || "")
const maxQty = computed(() => Number(props.asset?.qty ?? 1) || 1)
const targetFilters = computed(() => (sourceLocation.value ? { name: ["!=", sourceLocation.value] } : null))
const isValid = computed(() => {
	const qtyNum = Number(form.qty)
	return (
		Boolean(props.asset?.asset) &&
		Boolean(sourceLocation.value) &&
		Boolean(form.target_location) &&
		Boolean(form.reason.trim()) &&
		Number.isInteger(qtyNum) &&
		qtyNum >= 1 &&
		qtyNum <= maxQty.value
	)
})

watch(
	() => [props.open, props.asset?.asset],
	([isOpen]) => {
		if (!isOpen) return
		error.value = ""
		Object.assign(form, {
			target_location: "",
			qty: String(maxQty.value),
			receiver_name: "",
			reason: "",
			remarks: "",
		})
	},
	{ immediate: true },
)

async function submit() {
	if (!isValid.value || isSaving.value) return
	isSaving.value = true
	error.value = ""
	try {
		const created = await createAssetMovement({
			purpose: "Internal Transfer",
			source_location: sourceLocation.value,
			target_location: form.target_location,
			receiver_name: form.receiver_name.trim(),
			reason: form.reason.trim(),
			remarks: form.remarks.trim(),
			items: [{ asset: props.asset.asset, qty: Number(form.qty) || 1 }],
		})
		toast.success(`Transfer DC ${created.name} created`, `${props.asset.asset_code} is now In Transit`)
		emit("created", created)
		emit("update:open", false)
	} catch (err) {
		error.value = err?.message || "Failed to create Transfer DC"
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog
		:open="open && Boolean(asset)"
		title="Transfer Asset (New DC)"
		icon="truck"
		size="md"
		@update:open="(v) => !v && emit('update:open', false)"
	>
		<form v-if="asset" class="flex flex-col gap-3" data-verify-transfer-form @submit.prevent="submit">
			<div class="rounded-md border border-outline-gray-2 bg-surface-white px-3 py-2 text-xs">
				<p class="font-semibold text-ink-gray-9">{{ asset.asset_code }} · {{ asset.asset_name }}</p>
				<p class="mt-0.5 text-ink-gray-6">From Location: <b>{{ sourceLocation }}</b> · Available Qty: {{ maxQty }}</p>
			</div>

			<LinkInput
				v-model="form.target_location"
				doctype="Location"
				query-key="asset_location"
				:filters="targetFilters"
				label="To Location"
				placeholder="Search destination location"
				required
				data-transfer-target-location
			/>

			<div v-if="maxQty > 1" class="flex flex-col gap-1">
				<Input
					v-model="form.qty"
					label="Transfer Qty"
					type="number"
					min="1"
					:max="maxQty"
					step="1"
					inputmode="numeric"
					data-transfer-qty
				/>
				<p v-if="Number(form.qty) > 0 && Number(form.qty) < maxQty" class="text-[11px] text-ink-blue-3">
					Partial transfer will auto-split {{ form.qty }} of {{ maxQty }} into a child code on dispatch.
				</p>
			</div>

			<Input v-model="form.receiver_name" label="Receiver / User Name" placeholder="Person receiving the asset" data-transfer-receiver />

			<div class="flex flex-col gap-1.5">
				<Input v-model="form.reason" label="Reason" placeholder="e.g. Relocation, Production requirement" required data-transfer-reason />
				<div class="flex flex-wrap gap-1.5">
					<button
						v-for="preset in REASON_PRESETS"
						:key="preset"
						type="button"
						class="cursor-pointer rounded-full border border-outline-gray-2 bg-surface-cards px-2.5 py-0.5 text-[11px] font-medium text-ink-gray-7 hover:bg-surface-gray-2"
						@click="form.reason = preset"
					>
						{{ preset }}
					</button>
				</div>
			</div>

			<Textarea v-model="form.remarks" label="Remarks" rows="2" data-transfer-remarks />

			<p class="flex items-center gap-1.5 rounded-md bg-surface-gray-1 px-2.5 py-2 text-xs text-ink-gray-6">
				<Icon name="info" :size="14" class="shrink-0" />
				Raises a Transfer DC (In Transit). Asset location updates once the receiving team confirms GRN.
			</p>

			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-transfer-error>
				{{ error }}
			</p>
		</form>

		<template #actions>
			<Button type="button" variant="outline" :disabled="isSaving" @click="emit('update:open', false)">Cancel</Button>
			<Button type="button" variant="solid" :disabled="!isValid" :loading="isSaving" data-transfer-submit @click="submit">
				<Icon name="truck" :size="14" />Create Transfer DC
			</Button>
		</template>
	</Dialog>
</template>
