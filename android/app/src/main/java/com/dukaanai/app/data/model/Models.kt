package com.dukaanai.app.data.model

import com.google.gson.annotations.SerializedName

data class ApiErrorBody(
    @SerializedName("error") val error: ApiErrorDetail? = null,
)

data class ApiErrorDetail(
    @SerializedName("code") val code: String? = null,
    @SerializedName("message") val message: String? = null,
)

data class UserDto(
    @SerializedName("uid") val uid: String = "",
    @SerializedName("email") val email: String = "",
    @SerializedName("fullName") val fullName: String = "",
    @SerializedName("hasBusiness") val hasBusiness: Boolean = false,
)

data class BusinessDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("slug") val slug: String = "",
    @SerializedName("category") val category: String = "kirana",
    @SerializedName("description") val description: String = "",
    @SerializedName("phone") val phone: String = "",
    @SerializedName("whatsapp") val whatsapp: String = "",
    @SerializedName("city") val city: String = "",
    @SerializedName("brandColor") val brandColor: String = "#0F6A51",
    @SerializedName("defaultLanguage") val defaultLanguage: String = "en",
)

data class MeResponse(
    @SerializedName("user") val user: UserDto,
    @SerializedName("business") val business: BusinessDto? = null,
)

data class BusinessResponse(
    @SerializedName("business") val business: BusinessDto,
)

data class DashboardMetricsDto(
    @SerializedName("totalOrders") val totalOrders: Int = 0,
    @SerializedName("pendingOrders") val pendingOrders: Int = 0,
    @SerializedName("recordedSalesPaise") val recordedSalesPaise: Long = 0,
    @SerializedName("pendingPaymentPaise") val pendingPaymentPaise: Long = 0,
    @SerializedName("totalCustomers") val totalCustomers: Int = 0,
    @SerializedName("totalProducts") val totalProducts: Int = 0,
)

data class TrendPointDto(
    @SerializedName("day") val day: String = "",
    @SerializedName("ordersCount") val ordersCount: Int = 0,
    @SerializedName("salesPaise") val salesPaise: Long = 0,
)

data class PopularProductDto(
    @SerializedName("productName") val productName: String = "",
    @SerializedName("totalQty") val totalQty: Int = 0,
    @SerializedName("revenuePaise") val revenuePaise: Long = 0,
)

data class MarketingActivityDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("kind") val kind: String = "",
    @SerializedName("label") val label: String = "",
    @SerializedName("language") val language: String = "en",
    @SerializedName("createdAt") val createdAt: String = "",
)

data class CustomerDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("phone") val phone: String = "",
    @SerializedName("notes") val notes: String = "",
    @SerializedName("createdAt") val createdAt: String = "",
)

data class DashboardResponse(
    @SerializedName("disclaimer") val disclaimer: String = "",
    @SerializedName("business") val business: BusinessDto? = null,
    @SerializedName("metrics") val metrics: DashboardMetricsDto = DashboardMetricsDto(),
    @SerializedName("salesTrend") val salesTrend: List<TrendPointDto> = emptyList(),
    @SerializedName("recentCustomers") val recentCustomers: List<CustomerDto> = emptyList(),
    @SerializedName("popularProducts") val popularProducts: List<PopularProductDto> = emptyList(),
    @SerializedName("recentMarketingActivity") val recentMarketingActivity: List<MarketingActivityDto> = emptyList(),
)

data class PaymentBreakdownDto(
    @SerializedName("paymentStatus") val paymentStatus: String = "",
    @SerializedName("count") val count: Int = 0,
    @SerializedName("amountPaise") val amountPaise: Long = 0,
)

data class AnalyticsResponse(
    @SerializedName("disclaimer") val disclaimer: String = "",
    @SerializedName("days") val days: Int = 30,
    @SerializedName("daily") val daily: List<TrendPointDto> = emptyList(),
    @SerializedName("paymentBreakdown") val paymentBreakdown: List<PaymentBreakdownDto> = emptyList(),
    @SerializedName("cataloguesCount") val cataloguesCount: Int = 0,
)

data class CustomersResponse(
    @SerializedName("customers") val customers: List<CustomerDto> = emptyList(),
)

data class EnquiryDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("contactName") val contactName: String = "",
    @SerializedName("channel") val channel: String = "whatsapp",
    @SerializedName("message") val message: String = "",
    @SerializedName("status") val status: String = "open",
    @SerializedName("createdAt") val createdAt: String = "",
)

data class EnquiriesResponse(
    @SerializedName("enquiries") val enquiries: List<EnquiryDto> = emptyList(),
)

data class OrderDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("orderNumber") val orderNumber: String = "",
    @SerializedName("customerName") val customerName: String = "",
    @SerializedName("itemName") val itemName: String = "",
    @SerializedName("quantity") val quantity: Int = 1,
    @SerializedName("unitPricePaise") val unitPricePaise: Long = 0,
    @SerializedName("totalPaise") val totalPaise: Long = 0,
    @SerializedName("paidPaise") val paidPaise: Long = 0,
    @SerializedName("status") val status: String = "pending",
    @SerializedName("paymentStatus") val paymentStatus: String = "pending",
    @SerializedName("notes") val notes: String = "",
    @SerializedName("createdAt") val createdAt: String = "",
)

data class OrdersSummaryDto(
    @SerializedName("totalOrders") val totalOrders: Int = 0,
    @SerializedName("pendingOrders") val pendingOrders: Int = 0,
    @SerializedName("pendingPaymentPaise") val pendingPaymentPaise: Long = 0,
    @SerializedName("recordedSalesPaise") val recordedSalesPaise: Long = 0,
    @SerializedName("disclaimer") val disclaimer: String = "",
)

data class OrdersResponse(
    @SerializedName("orders") val orders: List<OrderDto> = emptyList(),
    @SerializedName("summary") val summary: OrdersSummaryDto = OrdersSummaryDto(),
)

data class CatalogueDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("title") val title: String = "",
    @SerializedName("slug") val slug: String = "",
    @SerializedName("description") val description: String = "",
    @SerializedName("language") val language: String = "en",
    @SerializedName("isPublished") val isPublished: Boolean = true,
    @SerializedName("productCount") val productCount: Int = 0,
    @SerializedName("publicUrl") val publicUrl: String = "",
)

data class CataloguesResponse(
    @SerializedName("catalogues") val catalogues: List<CatalogueDto> = emptyList(),
)

data class ProductDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("catalogueId") val catalogueId: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("description") val description: String = "",
    @SerializedName("category") val category: String = "General",
    @SerializedName("pricePaise") val pricePaise: Long = 0,
    @SerializedName("unit") val unit: String = "piece",
    @SerializedName("isAvailable") val isAvailable: Boolean = true,
)

data class CatalogueDetailResponse(
    @SerializedName("catalogue") val catalogue: CatalogueDto,
    @SerializedName("products") val products: List<ProductDto> = emptyList(),
)

data class PosterPaletteDto(
    @SerializedName("bg") val bg: String = "#FAF8F4",
    @SerializedName("surface") val surface: String = "#FFFFFF",
    @SerializedName("primary") val primary: String = "#0F6A51",
    @SerializedName("accent") val accent: String = "#C85A17",
    @SerializedName("ink") val ink: String = "#171B19",
)

data class PosterTemplateDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("category") val category: String = "",
    @SerializedName("festivalTag") val festivalTag: String? = null,
    @SerializedName("palette") val palette: PosterPaletteDto = PosterPaletteDto(),
)

data class TemplatesResponse(
    @SerializedName("templates") val templates: List<PosterTemplateDto> = emptyList(),
)

data class PosterDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("productName") val productName: String = "",
    @SerializedName("priceText") val priceText: String = "",
    @SerializedName("offerText") val offerText: String = "",
    @SerializedName("headline") val headline: String = "",
    @SerializedName("templateId") val templateId: String = "kirana_fresh",
    @SerializedName("language") val language: String = "en",
    @SerializedName("format") val format: String = "square",
    @SerializedName("createdAt") val createdAt: String = "",
)

data class PostersResponse(
    @SerializedName("posters") val posters: List<PosterDto> = emptyList(),
)

data class MarketingItemDto(
    @SerializedName("id") val id: String = "",
    @SerializedName("type") val type: String = "whatsapp",
    @SerializedName("language") val language: String = "en",
    @SerializedName("outputText") val outputText: String = "",
    @SerializedName("isFallback") val isFallback: Boolean = true,
    @SerializedName("createdAt") val createdAt: String = "",
)

data class AiMetaDto(
    @SerializedName("provider") val provider: String = "local-template",
    @SerializedName("isFallback") val isFallback: Boolean = true,
    @SerializedName("fallbackReason") val fallbackReason: String? = null,
)

data class MarketingGenerateResponse(
    @SerializedName("item") val item: MarketingItemDto,
    @SerializedName("meta") val meta: AiMetaDto = AiMetaDto(),
)

data class MarketingHistoryResponse(
    @SerializedName("items") val items: List<MarketingItemDto> = emptyList(),
)

data class VoiceExtractedDto(
    @SerializedName("productName") val productName: String? = null,
    @SerializedName("quantity") val quantity: Int? = null,
    @SerializedName("topic") val topic: String? = null,
)

data class VoiceCommandResponse(
    @SerializedName("intent") val intent: String = "unknown",
    @SerializedName("spokenReply") val spokenReply: String = "",
    @SerializedName("requiresConfirmation") val requiresConfirmation: Boolean = false,
    @SerializedName("extracted") val extracted: VoiceExtractedDto = VoiceExtractedDto(),
    @SerializedName("suggestedActionRoute") val suggestedActionRoute: String = "dashboard",
)

data class PlanDto(
    @SerializedName("code") val code: String = "FREE",
    @SerializedName("displayName") val displayName: String = "Free",
    @SerializedName("description") val description: String = "",
    @SerializedName("priceLabel") val priceLabel: String = "Free",
    @SerializedName("highlights") val highlights: List<String> = emptyList(),
)

data class PlansResponse(
    @SerializedName("billingMode") val billingMode: String = "google_play",
    @SerializedName("disclosure") val disclosure: String = "",
    @SerializedName("plans") val plans: List<PlanDto> = emptyList(),
)
