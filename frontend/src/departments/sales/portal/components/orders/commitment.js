import { localDateTime } from "./editor"

const STATUS_COLORS = { Pending: "orange", Partial: "blue", Fulfilled: "green", Failed: "red" }

export function getStatusColor(status) {
	return STATUS_COLORS[status] ?? "gray"
}

/** Fusion "Aging Range": `min–max days`, or "-" without a tracker range. */
export function getRangeLabel(minRange, maxRange) {
	if (minRange == null || maxRange == null) return "-"
	return `${minRange}–${maxRange} days`
}

/** The commitment the dialog emits: the active one to link, or a validated new one; `warning` is Fusion's toast. */
export function getCommitmentData({ activeCommitment, form, today = localDateTime().date }) {
	if (activeCommitment) return { data: { existing_commitment: activeCommitment.name } }
	if (!form.commitment_date) return { warning: ["Commitment date required"] }
	if (form.commitment_date < today) return { warning: ["Invalid commitment date", "Commitment date cannot be in the past."] }
	const amount = Number(form.commitment_amount)
	if (!Number.isFinite(amount) || amount <= 0) {
		return { warning: ["Invalid commitment amount", "Commitment amount must be greater than zero."] }
	}
	return { data: { commitment_date: form.commitment_date, commitment_amount: amount, remarks: form.remarks } }
}
