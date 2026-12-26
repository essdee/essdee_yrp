import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.news_letter")

/** Fusion NewsLetterDialog: unread news letters for the page the user opened, oldest first. */
export const getPendingNewsLetters = (route) => api.get("get_pending_news_letters", { route })

/** Fusion "Okay": the news letter does not show again. */
export const acknowledgeNewsLetter = (newsLetter, route) => api.post("acknowledge_news_letter", { news_letter: newsLetter, route })
