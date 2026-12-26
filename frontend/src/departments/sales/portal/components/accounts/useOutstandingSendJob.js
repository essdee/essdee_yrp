import { computed, onBeforeUnmount, ref } from "vue"
import { getOutstandingSendJob } from "@/api/accounts"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"

const POLL_MS = 3000
const EVENT = "outstanding_send_progress"

/** An outstanding send job's state, from realtime events and polled as a fallback while `isWatching()` holds. */
export function useOutstandingSendJob(isWatching) {
	const job = ref(null)
	const error = ref("")
	const isDone = computed(() => job.value?.status === "done")
	let socket = null
	let pollTimer = null

	function update(next) {
		if (!next || next.job !== job.value?.job || next.done < job.value.done) return
		job.value = next
	}

	async function poll() {
		clearTimeout(pollTimer)
		try {
			update(await getOutstandingSendJob(job.value.job))
		} catch (failure) {
			error.value = failure.message
		}
		if (!isDone.value && isWatching()) pollTimer = setTimeout(poll, POLL_MS)
	}

	function follow(next) {
		job.value = next
		if (!socket) {
			socket = acquireSocket(useBootStore().socket)
			socket.on(EVENT, update)
		}
		poll()
	}

	function stop() {
		clearTimeout(pollTimer)
		if (!socket) return
		socket.off(EVENT, update)
		releaseSocket()
		socket = null
	}

	onBeforeUnmount(stop)
	return { job, error, isDone, follow, poll, stop }
}
