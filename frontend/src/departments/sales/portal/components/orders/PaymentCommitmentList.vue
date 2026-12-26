<script setup>
import { ref } from "vue"
import { paymentCommitments as config } from "@/config/lists/payment-commitments"
import ListView from "@/components/list/ListView.vue"
import PaymentCommitmentDialog from "./PaymentCommitmentDialog.vue"

const selected = ref(null)
</script>
<template>
	<ListView :config="config" embedded fixed-tab="all" @open="selected = $event" />
	<PaymentCommitmentDialog v-model:commitment="selected" />
</template>
