import { CAPTURE_PRINT_CLASS, expandForCapture, getCaptureSize } from "./copyElementAsImage.js"

// Printable width of A4 with 10 mm margins, in CSS pixels (96 per inch).
const MILLIMETRE = 96 / 25.4
export const PORTRAIT_WIDTH = Math.floor(190 * MILLIMETRE)
export const LANDSCAPE_WIDTH = Math.floor(277 * MILLIMETRE)
// Print forces static layout, which would show these screen-reader-only texts.
const SCREEN_READER_ONLY = [".sr-only", "[class*='sr-only']", ".p-hidden-accessible"]
const PRINT_STYLE = `
html, body { margin: 0; padding: 0; background: #ffffff !important; }
.report-print { width: max-content; min-width: 100%; }
.report-print__title { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: #000000; }
.report-print__subtitle { margin: 0 0 10px; font-size: 12px; color: #000000; }
.report-print * { overflow: visible !important; max-height: none !important; position: static !important; box-shadow: none !important; }
.report-print .report-shell { border: 0 !important; }
.report-print .report-shell__results { padding: 0 !important; }
.report-print thead { display: table-header-group; }
.report-print tr, .report-print .report-metric { break-inside: avoid; }
`

/** Page orientation and zoom that fit a report of `width` CSS pixels on A4. */
export function getPrintLayout(width) {
	if (width <= PORTRAIT_WIDTH) return { orientation: "portrait", zoom: 1 }
	return { orientation: "landscape", zoom: width > LANDSCAPE_WIDTH ? Math.floor((LANDSCAPE_WIDTH / width) * 1000) / 1000 : 1 }
}

export function escapeHtml(value) {
	return String(value ?? "").replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)
}

/** Full HTML for the print frame: the page's own stylesheets, an A4 page rule and the report markup. */
export function buildPrintDocument({ title, subtitle = "", body, styles = "", layout }) {
	const subtitleHtml = subtitle ? `<p class="report-print__subtitle">${escapeHtml(subtitle)}</p>` : ""
	return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${styles}`
		+ `<style>@page { size: A4 ${layout.orientation}; margin: 10mm; }${PRINT_STYLE}.report-print { zoom: ${layout.zoom}; }</style></head>`
		+ `<body><div class="report-print ${CAPTURE_PRINT_CLASS}"><h1 class="report-print__title">${escapeHtml(title)}</h1>${subtitleHtml}${body}</div></body></html>`
}

function getReportMarkup(element, hide) {
	const restore = expandForCapture(element, window, { hide })
	try {
		const { width } = getCaptureSize(element)
		const copy = element.cloneNode(true)
		for (const node of copy.querySelectorAll(["[data-capture-hide]", ...SCREEN_READER_ONLY, ...hide].join(", "))) node.remove()
		return { body: copy.outerHTML, layout: getPrintLayout(width) }
	} finally {
		restore()
	}
}

function getPageStyles() {
	return [...document.querySelectorAll("link[rel='stylesheet'], style")].map(node => node.outerHTML).join("")
}

function waitForStyles(frameDocument) {
	const links = [...frameDocument.querySelectorAll("link[rel='stylesheet']")]
	return Promise.all(links.map(link => link.sheet ? null : new Promise(done => {
		link.addEventListener("load", done, { once: true })
		link.addEventListener("error", done, { once: true })
	})))
}

/** Prints `element` as shown on screen, without `hide` selectors, on an A4 page sized to fit it. */
export async function printElement(element, { title, subtitle = "", hide = [] } = {}) {
	if (!element) throw new Error("Nothing available to print.")
	const { body, layout } = getReportMarkup(element, hide)
	for (const previous of document.querySelectorAll("iframe[data-report-print]")) previous.remove()
	const frame = document.createElement("iframe")
	frame.setAttribute("aria-hidden", "true")
	frame.dataset.reportPrint = ""
	frame.style.cssText = "position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0;"
	document.body.appendChild(frame)
	const frameDocument = frame.contentDocument
	frameDocument.open()
	frameDocument.write(buildPrintDocument({ title, subtitle, body, layout, styles: getPageStyles() }))
	frameDocument.close()
	await waitForStyles(frameDocument)
	frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true })
	frame.contentWindow.focus()
	frame.contentWindow.print()
	return frame
}
