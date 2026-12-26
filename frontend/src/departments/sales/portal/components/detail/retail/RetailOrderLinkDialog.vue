<script setup>
import { computed, provide } from "vue"
import { DOCUMENT_CONTEXT } from "@/composables/useRouteDocument"
import RetailOrderDetailDialog from "./RetailOrderDetailDialog.vue"

const name = defineModel("name", { type: String, default: "" })
const close = () => { name.value = "" }
const isOpen = computed({ get: () => Boolean(name.value), set: (open) => { if (!open) close() } })
provide(DOCUMENT_CONTEXT, { name, isOpen, close })
</script>

<template><RetailOrderDetailDialog /></template>
