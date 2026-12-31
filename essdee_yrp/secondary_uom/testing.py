import unittest
from unittest.mock import patch


class EveryWarehouse(set):
	def isdisjoint(self, _warehouses):
		return False


def keep_secondary_stock_everywhere():
	"""Call from setUpModule of tests that are not about Secondary Stock Warehouses."""
	patcher = patch(
		"essdee_yrp.secondary_uom.warehouses.get_secondary_warehouses", return_value=EveryWarehouse()
	)
	patcher.start()
	unittest.addModuleCleanup(patcher.stop)
