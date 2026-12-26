import { getFusionPath } from "@/router/fusion-paths"

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

/** The page a news letter targets, as Fusion's path: where a redirect started, else the current page. */
export function getNewsLetterRoute(route) {
	return getFusionPath(route.redirectedFrom ?? route)
}

/** Fusion decodes entities in the stored Text Editor HTML before it sanitizes and renders it. */
export function decodeStoredHtml(value) {
	return String(value ?? "").replace(/&(#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi, (entity, code) => {
		if (code[0] !== "#") return NAMED_ENTITIES[code.toLowerCase()] ?? entity
		const point = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
		return point <= 0x10ffff ? String.fromCodePoint(point) : entity
	})
}
