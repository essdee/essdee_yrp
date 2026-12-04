import frappe
from frappe import _
from frappe.model.document import Document

SYSTEM_FIELDS = ("status", "work_order")


class SDYRPFabricBill(Document):
	"""Fabric photographed on arrival; the system closes it when its Work Order is submitted."""

	def validate(self):
		self.keep_system_fields()
		self.validate_closed_images()

	def on_update(self):
		self.attach_uploaded_images()

	def keep_system_fields(self):
		"""Status and Work Order change only through closing.py, never through a user save."""
		if self.flags.system_update:
			return
		before = self.get_doc_before_save()
		for fieldname in SYSTEM_FIELDS:
			self.set(fieldname, before.get(fieldname) if before else None)
		self.status = self.status or "Unclosed"

	def validate_closed_images(self):
		"""Images are read-only once the bill is Closed."""
		before = self.get_doc_before_save()
		if not before or before.status != "Closed":
			return
		if [row.image for row in self.images] != [row.image for row in before.images]:
			frappe.throw(_("Images cannot be added or removed on a Closed Fabric Bill."))

	def attach_uploaded_images(self):
		"""Attach unattached uploads so private images follow this bill's permissions."""
		urls = [row.image for row in self.images if row.image]
		if not urls:
			return
		for name in frappe.get_all(
			"File", filters={"file_url": ["in", urls], "attached_to_name": ["is", "not set"]}, pluck="name"
		):
			frappe.db.set_value(
				"File", name, {"attached_to_doctype": self.doctype, "attached_to_name": self.name}
			)
