import { createPinia } from "pinia"
import { createApp } from "vue"
import ConfirmationService from "primevue/confirmationservice"
import PrimeVue from "primevue/config"
import ToastService from "primevue/toastservice"
import "@fontsource-variable/inter"
import "primeicons/primeicons.css"

import App from "./App.vue"
import { guardNumberArrows } from "./components/common/childGrid/entryTable.js"
import { setPortalCardsLoader, setPortalGuardLoader } from "./departments/sales/portalGuardLoader.js"
import router, { reloadRouteChunk } from "./router/index.js"
import { EssdeeAura } from "./styles/essdeeAura.js"
import { initializeTheme, initializeWhiteTheme } from "./utils/themePreference.js"
import "./styles/main.css"
import "./styles/enterprise.css"
import "./styles/reportTables.css"

initializeTheme()
initializeWhiteTheme()
setPortalGuardLoader(() => import("./departments/sales/portalGuard.js"))
setPortalCardsLoader(() => import("./departments/sales/portalCards.js"))
document.addEventListener("keydown", guardNumberArrows, true)

// On direct /web/sales/<portal> loads, warm the portal guard + shell chunks in parallel with PrimeVue theme setup.
const startupPath = globalThis.window?.location?.pathname?.replace(/\/+$/, "") || ""
if (
	startupPath.startsWith("/web/sales/") &&
	!/^\/web\/sales\/(production-orders|item-prices|reports)(\/|$)/.test(startupPath)
) {
	import("./departments/sales/portalGuard.js").catch(() => null)
	import("./departments/sales/SalesPortalShell.vue").catch(() => null)
}

window.addEventListener("vite:preloadError", (event) => {
	event.preventDefault()
	reloadRouteChunk()
})

createApp(App)
	.use(PrimeVue, {
		theme: {
			preset: EssdeeAura,
			options: {
				darkModeSelector: false,
			},
		},
		pt: {
			dialog: {
				pcMaximizeButton: ({ state }) => {
					const label = state.maximized ? "Restore dialog" : "Maximize dialog"
					return { root: { "aria-label": label, title: label } }
				},
			},
		},
	})
	.use(createPinia())
	.use(ToastService)
	.use(ConfirmationService)
	.use(router)
	.mount("#app")
