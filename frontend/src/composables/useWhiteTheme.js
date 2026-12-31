import { readonly, ref } from "vue"

import { isWhiteTheme, saveWhiteTheme } from "../utils/themePreference.js"

const isOn = ref(isWhiteTheme())

/** Shared by the top bar switch and its phone copy in the account menu. */
export function useWhiteTheme() {
	return {
		isWhiteThemeOn: readonly(isOn),
		setWhiteTheme: (value) => { isOn.value = saveWhiteTheme(value) },
	}
}
