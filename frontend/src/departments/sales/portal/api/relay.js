import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.relay")

/** WhatsApp dashboard of a day (default today): chats and tickets now, the day's figures, 7 days and the team. */
export const getRelayDashboard = (date, options) => api.get("get_relay_dashboard", { date }, options)
