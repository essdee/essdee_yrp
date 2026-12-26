import { shallowRef } from "vue"

export const PORTAL_CONTAINER_ID = "sales-portal-popups"

/** Scoped pop-up container mounted by SalesPortalShell; undefined outside the shell so Reka falls back to body (e.g. unit tests). */
export const portalTarget = shallowRef(undefined)

export function setPortalContainer(element) {
	portalTarget.value = element || undefined
}
