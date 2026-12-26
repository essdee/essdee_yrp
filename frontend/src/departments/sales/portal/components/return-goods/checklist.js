import { formatNumber } from "@/components/list/format"
import { renderPng } from "@/utils/screenshot"

/** Fusion's checklist prints whole rupees and absolute differences. */
export function checklistCurrency(value) {
	if (value == null || Number.isNaN(Number(value))) return "-"
	return `₹${formatNumber(Math.abs(Number(value)), 0)}`
}

export function checklistSignedAmount(value) {
	const amount = Number(value) || 0
	return amount ? `${amount > 0 ? "(-)" : "(+)"} ${checklistCurrency(amount)}` : "-"
}

/** Freeze the visible values and computed styles without changing the editable dialog. */
export function checklistSnapshot(node) {
	const clone = node.cloneNode(true)
	const sources = [node, ...node.querySelectorAll("*")]
	const targets = [clone, ...clone.querySelectorAll("*")]
	for (const [index, source] of sources.entries()) {
		const target = targets[index]
		const styles = getComputedStyle(source)
		for (const property of styles) target.style.setProperty(property, styles.getPropertyValue(property))
		if (source.matches("input,textarea")) {
			const text = document.createElement("span")
			text.style.cssText = target.style.cssText
			Object.assign(text.style, { border: "0", background: "transparent", padding: "0", height: "auto", width: "auto", resize: "none", whiteSpace: "pre-wrap" })
			text.textContent = source.dataset.captureFormat === "currency" ? checklistCurrency(source.value)
				: source.dataset.captureFormat === "signed" ? checklistSignedAmount(source.value)
				: source.type === "radio" ? "●" : source.value || "-"
			if (source.type === "radio" && !source.checked) target.closest("label")?.setAttribute("data-screenshot-hide", "")
			target.replaceWith(text)
		}
	}
	for (const control of clone.querySelectorAll("button,[data-screenshot-hide]")) control.remove()
	Object.assign(clone.style, { position: "fixed", left: "-100000px", width: `${node.scrollWidth}px` })
	return clone
}

export async function downloadChecklist(node, detail) {
	const clone = checklistSnapshot(node)
	document.body.appendChild(clone)
	try {
		const blob = await renderPng(clone)
		const url = URL.createObjectURL(blob)
		const link = Object.assign(document.createElement("a"), {
			href: url,
			download: `${(detail.customer_name || "RG").replace(/\s+/g, "_")}_${detail.name || "Checklist"}.png`,
		})
		link.click()
		URL.revokeObjectURL(url)
	} finally {
		clone.remove()
	}
}
