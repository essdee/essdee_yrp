import { computed } from "vue"
import { navigation } from "@/config/navigation"
import { canAccessItem } from "@/permissions"

export function useNavigation() {
	return computed(() => navigation.filter(canAccessItem))
}
