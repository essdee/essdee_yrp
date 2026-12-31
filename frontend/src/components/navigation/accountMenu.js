import { computed, ref } from "vue"

import { logOut } from "../../api/frappe.js"
import { logOutAllDevices } from "../../api/account.js"
import { hasSystemManagerRole } from "./sessionUser.js"

export const ACCOUNT_CONFIRMATIONS = {
	logout: {
		title: "Log out?",
		message: "You will need to sign in again to continue.",
		confirmLabel: "Log out",
		confirmIcon: "pi pi-sign-out",
		severity: undefined,
	},
	"logout-all": {
		title: "Log out from all devices?",
		message: "This ends your sessions on every device, including this one.",
		confirmLabel: "Log out everywhere",
		confirmIcon: "pi pi-sign-out",
		severity: "danger",
	},
}

/** Holds the one pending account confirmation and runs its action on confirm. */
export function createAccountConfirmation(actions = { logout: logOut, "logout-all": logOutAllDevices }) {
	const pending = ref("")
	const busy = ref(false)
	const error = ref("")
	const current = computed(() => ACCOUNT_CONFIRMATIONS[pending.value] || null)

	function open(kind) {
		error.value = ""
		pending.value = kind
	}

	function cancel() {
		if (!busy.value) pending.value = ""
	}

	async function confirm() {
		busy.value = true
		error.value = ""
		try {
			await actions[pending.value]()
		} catch (failure) {
			error.value = failure.message
		} finally {
			busy.value = false
		}
	}

	return { pending, busy, error, current, open, cancel, confirm }
}

/** ⋮ menu items; "Layout Builder" and "Switch to Desk" only for System Managers (Desk always admits them). "White theme" and "Log out" show only on narrow screens, where the header hides them. On Sales portal pages, also offers Compact/Comfortable display density. */
export function getAccountMenuItems({ changePassword, logOut, logOutAllDevices, openLayoutBuilder, density, setDensity, isWhiteThemeOn, setWhiteTheme }, boot = globalThis.window?.frappe?.boot) {
	const items = [{ label: "Change Password", icon: "pi pi-key", command: changePassword }]
	if (setWhiteTheme) {
		items.push({
			label: "White theme",
			icon: "pi pi-palette",
			class: "app-account-menu__item--narrow",
			checked: isWhiteThemeOn,
			command: () => setWhiteTheme(!isWhiteThemeOn),
		})
	}
	if (density && setDensity) {
		items.push({
			label: "Compact density",
			icon: density === "compact" ? "pi pi-check" : "pi pi-sliders-h",
			command: () => setDensity("compact"),
		})
		items.push({
			label: "Comfortable density",
			icon: density === "comfortable" ? "pi pi-check" : "pi pi-sliders-h",
			command: () => setDensity("comfortable"),
		})
	}
	if (hasSystemManagerRole(boot)) {
		items.push({ label: "Layout Builder", icon: "pi pi-objects-column", command: openLayoutBuilder })
		items.push({ label: "Switch to Desk", icon: "pi pi-desktop", command: () => window.location.assign("/desk") })
	}
	if (logOut) items.push({ label: "Log out", icon: "pi pi-sign-out", class: "app-account-menu__item--phone", command: logOut })
	items.push({ label: "Log out from all devices", icon: "pi pi-sign-out", class: "app-account-menu__item--danger", command: logOutAllDevices })
	return items
}
