import { describe, expect, it } from "vitest"
import { matchesFuzzy, normalize } from "./fuzzy"

describe("fuzzy search", () => {
	it("normalises accents, case and punctuation", () => {
		expect(normalize("  Café-Ünited/Traders ")).toBe("cafe united traders")
	})

	it("matches every term as text or as letters in order inside one word", () => {
		const texts = ["SO-00042", "Sri Murugan Traders", "Tiruppur", null]
		expect(matchesFuzzy(texts, "")).toBe(true)
		expect(matchesFuzzy(texts, "murugan tirupp")).toBe(true)
		expect(matchesFuzzy(texts, "so 42")).toBe(true)
		expect(matchesFuzzy(texts, "mrgn")).toBe(true)
		expect(matchesFuzzy(texts, "murugan chennai")).toBe(false)
		expect(matchesFuzzy(texts, "ngrm")).toBe(false)
	})
})
