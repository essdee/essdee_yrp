<script setup>
import { useTemplateRef } from "vue"
import { useRoute } from "vue-router"
import ListView from "@/components/list/ListView.vue"

const route = useRoute()
const listView = useTemplateRef("listView")
</script>

<template>
	<ListView ref="listView" :key="route.meta.list.key" :config="route.meta.list" />
	<RouterView v-slot="{ Component }">
		<component :is="Component" @changed="listView?.reload()" />
	</RouterView>
</template>
