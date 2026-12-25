package com.dukaanai.app.billing

import android.app.Activity
import android.content.Context
import com.android.billingclient.api.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class BillingState(
    val isConnected: Boolean = false,
    val statusMessage: String? = null,
    val productPrices: Map<String, String> = emptyMap(),
)

/**
 * Google Play Billing 7.x wrapper.
 * Purchases are NEVER trusted client-side — every purchaseToken is sent to our backend
 * /api/v1/subscriptions/verify-google-play endpoint for authoritative verification.
 */
class PlayBillingManager(
    context: Context,
    private val onVerifiedPurchaseReady: (productId: String, purchaseToken: String) -> Unit,
) : PurchasesUpdatedListener {

    private val _state = MutableStateFlow(BillingState())
    val state: StateFlow<BillingState> = _state.asStateFlow()

    private val productDetailsCache = mutableMapOf<String, ProductDetails>()

    private val client: BillingClient = BillingClient.newBuilder(context.applicationContext)
        .setListener(this)
        .enablePendingPurchases(
            PendingPurchasesParams.newBuilder().enableOneTimeProducts().enablePrepaidPlans().build(),
        )
        .build()

    fun connectAndQuery(productIds: List<String>) {
        if (productIds.isEmpty()) return
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    _state.value = _state.value.copy(isConnected = true, statusMessage = null)
                    queryProducts(productIds)
                } else {
                    _state.value = _state.value.copy(
                        isConnected = false,
                        statusMessage = "Google Play Billing is unavailable on this device (${result.debugMessage.ifBlank { "check Play Store login" }}).",
                    )
                }
            }

            override fun onBillingServiceDisconnected() {
                _state.value = _state.value.copy(isConnected = false)
            }
        })
    }

    private fun queryProducts(productIds: List<String>) {
        val list = productIds.distinct().map { id ->
            QueryProductDetailsParams.Product.newBuilder()
                .setProductId(id)
                .setProductType(BillingClient.ProductType.SUBS)
                .build()
        }
        val params = QueryProductDetailsParams.newBuilder().setProductList(list).build()
        client.queryProductDetailsAsync(params) { result, details ->
            if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                val prices = mutableMapOf<String, String>()
                for (pd in details) {
                    productDetailsCache[pd.productId] = pd
                    val formatted = pd.subscriptionOfferDetails
                        ?.firstOrNull()
                        ?.pricingPhases
                        ?.pricingPhaseList
                        ?.firstOrNull()
                        ?.formattedPrice
                    if (formatted != null) prices[pd.productId] = formatted
                }
                _state.value = _state.value.copy(productPrices = prices)
            }
        }
    }

    fun launchSubscriptionFlow(activity: Activity, productId: String): Boolean {
        val details = productDetailsCache[productId] ?: return false
        val offerToken = details.subscriptionOfferDetails?.firstOrNull()?.offerToken ?: return false
        val flowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(
                listOf(
                    BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(details)
                        .setOfferToken(offerToken)
                        .build(),
                ),
            )
            .build()
        val res = client.launchBillingFlow(activity, flowParams)
        return res.responseCode == BillingClient.BillingResponseCode.OK
    }

    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        if (result.responseCode == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (p in purchases) {
                if (p.purchaseState == Purchase.PurchaseState.PURCHASED) {
                    val productId = p.products.firstOrNull() ?: continue
                    onVerifiedPurchaseReady(productId, p.purchaseToken)
                }
            }
        } else if (result.responseCode != BillingClient.BillingResponseCode.USER_CANCELED) {
            _state.value = _state.value.copy(statusMessage = "Purchase not completed: ${result.debugMessage}")
        }
    }

    fun close() {
        runCatching { client.endConnection() }
    }
}
