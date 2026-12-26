import { withListDefaults } from "./defaults"
import { assetMovementsList } from "./asset-movements"
import { assetVerificationsList } from "./asset-verifications"
import { commissionStatementsList } from "./commission-statements"
import { customersList } from "./customers"
import { lrEntriesList } from "./lr-entries"
import { fixedAssetsList } from "./fixed-assets"
import { cuttingRatiosList } from "./cutting-ratios"
import { inventoryAuditsList } from "./inventory-audits"
import { processAuditsList } from "./process-audits"
import { ordersList } from "./orders"
import { packingSlipsList } from "./packing-slips"
import { pickupManifestsList } from "./pickup-manifests"
import { priceListsList } from "./price-lists"
import { productsList } from "./products"
import { retailOrdersList } from "./retail-orders"
import { returnGoodsList } from "./return-goods"
import { retailSummariesList } from "./retail-summaries"
import { salesPartnersList } from "./sales-partners"
import { salesmanProductsList } from "./salesman-products"
import { stockEntriesList } from "./stock-entries"
import { supplierPaymentsList } from "./supplier-payments"

export const lists = [
	ordersList,
	packingSlipsList,
	pickupManifestsList,
	customersList,
	productsList,
	priceListsList,
	salesPartnersList,
	retailOrdersList,
	retailSummariesList,
	stockEntriesList,
	returnGoodsList,
	supplierPaymentsList,
	lrEntriesList,
	cuttingRatiosList,
	salesmanProductsList,
	inventoryAuditsList,
	commissionStatementsList,
	processAuditsList,
	assetVerificationsList,
	fixedAssetsList,
	assetMovementsList,
].map(withListDefaults)

export const listConfigs = Object.fromEntries(lists.map((list) => [list.key, list]))

/** Lists shown as their own page; the rest live inside workspaces. */
export const pageLists = []
