import { onBeforeUnmount, ref } from "vue"

const TICK_MS = 30_000
const now = ref(Date.now())
let users = 0
let timer = null

/** One shared clock for relative times: it ticks on the client only while a component reads it. */
export function useNow() {
	users += 1
	if (!timer) {
		now.value = Date.now()
		timer = setInterval(() => (now.value = Date.now()), TICK_MS)
	}
	onBeforeUnmount(() => {
		users -= 1
		if (!users) {
			clearInterval(timer)
			timer = null
		}
	})
	return now
}
