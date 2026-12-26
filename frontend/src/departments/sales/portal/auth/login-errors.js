import { FrappeError } from "@/api/errors"
import { notifyError } from "@/api/notify"
import { useToastStore } from "@/stores/toast"

/** Fusion login: a refused request toasts "Error" with the server's reason; server and network failures
 * get the shared error toast, as Fusion's API utility showed them. */
export function notifyLoginError(error, fallback) {
	const isRefusal = error instanceof FrappeError && !error.isServer && !error.isNetwork && !error.isTimeout && !error.isRateLimited
	if (!isRefusal) return notifyError(error)
	useToastStore().error("Error", error.message || fallback)
}
