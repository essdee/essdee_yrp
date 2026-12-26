import { sanitizePrintHtml } from "@/utils/html-sanitizer"

export const MIN_SCALE = 0.55
export const MAX_SCALE = 1.5
export const SCALE_STEP = 0.1
const PAGE_WIDTH = 960
const LANDSCAPE_PAGE_WIDTH = 1180
const PAGE_RESET = "html{overflow:hidden}html,body{margin:0;background:#fff;color:#101828}.print-format{margin:0 auto!important}"

export function clampScale(value) {
	return Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, value)) * 100) / 100
}

export function isLandscape(html) {
	return /class="[^"]*\bprint-format\b[^"]*\blandscape\b/.test(html ?? "")
}

export function getPageWidth(html) {
	return isLandscape(html) ? LANDSCAPE_PAGE_WIDTH : PAGE_WIDTH
}

/** Scale that fits the page into the viewport, leaving the legacy side padding. */
export function getFitScale(viewportWidth, pageWidth) {
	const padding = viewportWidth < 640 ? 16 : 32
	return Math.max(0.01, Math.min(MAX_SCALE, Math.floor(((viewportWidth - padding) / pageWidth) * 100) / 100))
}

/** Frappe's print view page wrapper, so the format's page padding applies; kept when the HTML has one. */
export function wrapPrintPage(html) {
	return /class="[^"]*\bprint-format\b/.test(html ?? "") ? html : `<div class="print-format">${html ?? ""}</div>`
}

/** A standalone document for the sandboxed preview frame; the page stays white in dark mode. */
export function buildPrintDocument(html, style, stylesheet = "") {
	const css = (style ?? "").replace(/</g, "")
	const link = /^\/assets\/[\w./-]+\.css$/.test(stylesheet) ? `<link rel="stylesheet" href="${stylesheet}">` : ""
	return `<!doctype html><html><head><meta charset="utf-8">${link}<style>${css}</style><style>${PAGE_RESET}</style></head><body>${wrapPrintPage(sanitizePrintHtml(html))}</body></html>`
}
