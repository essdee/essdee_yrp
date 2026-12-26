<script setup>
import { useCustomerLiveUpdates } from "@/components/customer/live"
useCustomerLiveUpdates()
import NewsLetterDialog from "@/components/layout/NewsLetterDialog.vue"
import ToastHost from "@/components/ui/ToastHost.vue"
</script>

<template>
	<RouterView />
	<NewsLetterDialog />
	<ToastHost />
</template>
