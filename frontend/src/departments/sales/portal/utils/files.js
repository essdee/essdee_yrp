/** The file's bytes as base64, the form the upload APIs take inside their JSON call. */
export function readBase64(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "")
		reader.onerror = () => reject(reader.error)
		reader.readAsDataURL(file)
	})
}
