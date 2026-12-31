import { downloadStatement } from "@/api/accounts"
import { handleApiError } from "@/api/client"
import { useToastStore } from "@/stores/toast"

/** Fusion's Party Outstanding PDF for one customer, with its toasts (Ledger PDF and Collection Follow-Up's
 * Download PDF). */
export async function downloadOutstandingPdf(customer) {
	const toast = useToastStore()
	if (!customer) return toast.warn("Outstanding PDF", "Select Customer First")
	try {
		await downloadStatement(customer)
		toast.success("Download Complete", `${customer}_Outstanding.pdf has been downloaded.`)
	} catch (error) {
		handleApiError(error)
	}
}
