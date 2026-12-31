import { createApp, watch } from "vue"
import { createPinia } from "pinia"
import App from "./App.vue"
import { router } from "./router"
import { useBootStore } from "./stores/boot"
import { startSessionManager } from "./auth/session-manager"
import { installErrorToasts } from "./api/notify"
import { applyAppearance, applyBranding } from "./utils/document"
import "./styles/main.css"

applyAppearance()

const app = createApp(App)
app.use(createPinia())
installErrorToasts(app)

const boot = useBootStore()
await boot.load()
watch(() => boot.branding, applyBranding, { immediate: true })

startSessionManager(router)
app.use(router)
app.mount("#app")
