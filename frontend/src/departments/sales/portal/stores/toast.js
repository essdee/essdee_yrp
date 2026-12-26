import { defineStore } from "pinia"

const DEDUPE_WINDOW = 1500
let nextId = 0

export const useToastStore = defineStore("toast", {
	state: () => ({ toasts: [], lastShown: {} }),
	actions: {
		isDuplicate(key, now) {
			const isVisible = this.toasts.some((toast) => toast.key === key)
			return isVisible || now - (this.lastShown[key] ?? -Infinity) < DEDUPE_WINDOW
		},
		/** A toast whose text is already showing, or just was, is dropped: one failure reads once. */
		show({ title, message = "", tone = "neutral", duration, action = null }) {
			const key = `${tone}|${message || title}`
			const now = Date.now()
			if (this.isDuplicate(key, now)) return null
			this.lastShown[key] = now
			const id = ++nextId
			const timeout = duration ?? (tone === "error" ? 15_000 : 4000)
			this.toasts.push({ id, key, title, message, tone, duration: timeout, action })
			return id
		},
		success(title, message) {
			return this.show({ title, message, tone: "success" })
		},
		error(title, message) {
			return this.show({ title, message, tone: "error" })
		},
		warn(title, message) {
			return this.show({ title, message, tone: "warning" })
		},
		dismiss(id) {
			this.toasts = this.toasts.filter((toast) => toast.id !== id)
		},
	},
})
