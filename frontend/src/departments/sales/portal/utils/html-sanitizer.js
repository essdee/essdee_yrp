import createDOMPurify from "dompurify"

const ALLOWED_TAGS = [
	"a", "address", "article", "aside", "b", "blockquote", "br", "caption", "code", "col", "colgroup", "dd", "div", "dl", "dt",
	"em", "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "i", "img", "label", "li", "link",
	"main", "mark", "ol", "p", "pre", "s", "section", "small", "span", "strong", "style", "sub", "sup", "table", "tbody", "td",
	"tfoot", "th", "thead", "tr", "u", "ul",
]
const ALLOWED_ATTR = [
	"class", "dir", "id", "lang", "role", "style", "title", "href", "name", "rel", "target", "cite", "align", "span", "valign",
	"width", "alt", "height", "loading", "src", "value", "media", "type", "reversed", "start", "border", "cellpadding",
	"cellspacing", "colspan", "headers", "rowspan", "abbr", "scope",
]
const FORBID_TAGS = [
	"base", "button", "embed", "form", "iframe", "input", "meta", "object", "script", "select", "source", "template", "textarea",
	"track", "video", "audio",
]
/** http(s), mailto and tel links, and relative URLs. */
const SAFE_URL = /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i
const PRINT_STYLESHEET = /^\/assets\/frappe\/(?:dist\/)?css\/print(?:\.bundle)?(?:\.[a-z0-9_-]+)?\.css(?:\?[^#]*)?$/i
const CSS_ESCAPE = /\\([0-9a-f]{1,6})\s?|\\([^\r\n\f])/gi
const CSS_LOADER = /@import|(?:^|[^a-z-])url\s*\(|(?:^|[^a-z-])(?:-webkit-)?image-set\s*\(|(?:^|[^a-z-])image\s*\(|expression\s*\(|javascript\s*:|vbscript\s*:|data\s*:|-moz-binding\s*:|behavior\s*:/i

const purifier = createDOMPurify(window)
purifier.addHook("afterSanitizeAttributes", applyFusionPolicy)

/** CSS with comments and escapes resolved, so `u\72l(` reads as `url(`. */
function normalizeCss(css) {
	return css
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(CSS_ESCAPE, (match, hexadecimal, character) => {
			if (!hexadecimal) return character
			const point = Number.parseInt(hexadecimal, 16)
			return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "�"
		})
		.toLowerCase()
}

function isDangerousCss(css) {
	return CSS_LOADER.test(normalizeCss(css))
}

function isPrintStylesheet(link) {
	const rel = link.getAttribute("rel")?.trim().toLowerCase()
	return rel === "stylesheet" && PRINT_STYLESHEET.test(link.getAttribute("href")?.trim() ?? "")
}

/** Fusion's extra rules: CSS that loads resources is dropped, only Frappe's print stylesheet may be linked,
 * and a `_blank` link cannot reach its opener. A print `<style>` block loses only its font loaders. */
function applyFusionPolicy(node) {
	if (node.hasAttribute?.("style") && isDangerousCss(node.getAttribute("style"))) node.removeAttribute("style")
	if (node.localName === "a" && node.getAttribute("target")?.toLowerCase() === "_blank") node.setAttribute("rel", "noopener noreferrer")
	if (node.localName === "link" && !isPrintStylesheet(node)) node.remove()
	if (node.localName === "style") {
		node.textContent = node.textContent.replace(/@font-face\s*\{[^{}]*\}/gi, "").replace(/^\s*@import\b[^\r\n;]*(?:;|$)/gim, "")
		if (!node.textContent.trim() || isDangerousCss(node.textContent)) node.remove()
	}
}

/** Fusion's htmlSanitizer (DOMPurify) for server HTML shown with v-html: print, letter head and news letter. */
export function sanitizePrintHtml(html) {
	if (typeof html !== "string" || !html) return ""
	return purifier.sanitize(html, {
		ALLOWED_TAGS,
		ALLOWED_ATTR,
		ALLOWED_URI_REGEXP: SAFE_URL,
		ALLOW_ARIA_ATTR: true,
		ALLOW_DATA_ATTR: true,
		FORBID_TAGS,
		FORBID_ATTR: ["srcdoc", "srcset", "ping"],
		FORCE_BODY: true,
	})
}
