package com.dukaanai.app.data.model

import com.google.gson.annotations.SerializedName

data class ApiErrorBody(
    @SerializedName("error") val error: ApiErrorDetail? = null,
)

data class ApiErrorDetail(
    @SerializedName("code") val code: String? = null,
    @SerializedName("message") val message: String? = null,
)

data class AuthTokens(
    @SerializedName("accessToken") val accessToken: String,
    @SerializedName("refreshToken") val refreshToken: String,
    @SerializedName("expiresIn") val expiresIn: Int,
)

data class UserDto(
    @SerializedName("id") val id: String,
    @SerializedName("email") val email: String,
    @SerializedName("fullName") val fullName: String,
    @SerializedName("role") val role: String = "user",
    @SerializedName("preferredLanguage") val preferredLanguage: String = "en",
    @SerializedName("hasBusiness") val hasBusiness: Boolean = false,
    @SerializedName("memberRole") val memberRole: String? = null,
)

data class AuthResponse(
    @SerializedName("user") val user: UserDto,
    @SerializedName("tokens") val tokens: AuthTokens,
)

data class RefreshResponse(
    @SerializedName("tokens") val tokens: AuthTokens,
)

data class MeResponse(
    @SerializedName("user") val user: UserDto,
    @SerializedName("business") val business: BusinessDto? = null,
)

data class BusinessDto(
    @SerializedName("id") val id: String,
    @SerializedName("name") val name: String,
    @SerializedName("slug") val slug: String,
    @SerializedName("category") val category: String,
    @SerializedName("description") val description: String = "",
    @SerializedName("phone") val phone: String? = null,
    @SerializedName("whatsapp") val whatsapp: String? = null,
    @SerializedName("city") val city: String? = null,
    @SerializedName("state") val state: String? = null,
    @SerializedName("address") val address: String? = null,
    @SerializedName("logo_url") val logoUrl: String? = null,
    @SerializedName("brand_color") val brandColor: String = "#0F6A51",
    @SerializedName("default_language") val defaultLanguage: String = "en",
    @SerializedName("referral_code") val referralCode: String = "",
    @SerializedName("is_demo") val isDemo: Boolean = false,
)

data class BusinessResponse(
    @SerializedName("business") val business: BusinessDto,
    @SerializedName("entitlement") val entitlement: EntitlementDto? = null,
)

data class PlanLimitsDto(
    @SerializedName("monthly_poster_limit") val monthlyPosterLimit: Int = 10,
    @SerializedName("monthly_ai_text_limit") val monthlyAiTextLimit: Int = 40,
    @SerializedName("max_catalogues") val maxCatalogues: Int = 2,
    @SerializedName("max_products") val maxProducts: Int = 30,
    @SerializedName("max_staff") val maxStaff: Int = 1,
    @SerializedName("watermark_required") val watermarkRequired: Boolean = true,
    @SerializedName("premium_templates") val premiumTemplates: Boolean = false,
    @SerializedName("advanced_analytics") val advancedAnalytics: Boolean = false,
    @SerializedName("pdf_export") val pdfExport: Boolean = true,
    @SerializedName("custom_branding") val customBranding: Boolean = false,
)

data class EntitlementUsageDto(
    @SerializedName("postersThisMonth") val postersThisMonth: Int = 0,
    @SerializedName("aiTextsThisMonth") val aiTextsThisMonth: Int = 0,
    @SerializedName("cataloguesCount") val cataloguesCount: Int = 0,
    @SerializedName("productsCount") val productsCount: Int = 0,
    @SerializedName("staffCount") val staffCount: Int = 1,
)

data class EntitlementDto(
    @SerializedName("planCode") val planCode: String = "FREE",
    @SerializedName("planDisplayName") val planDisplayName: String = "Free",
    @SerializedName("limits") val limits: PlanLimitsDto = PlanLimitsDto(),
    @SerializedName("usage") val usage: EntitlementUsageDto = EntitlementUsageDto(),
    @SerializedName("bonusPosterCredits") val bonusPosterCredits: Int = 0,
    @SerializedName("bonusAiTextCredits") val bonusAiTextCredits: Int = 0,
    @SerializedName("currentPeriodEnd") val currentPeriodEnd: String? = null,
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
    @SerializedName("day") val day: String,
    @SerializedName("ordersCount") val ordersCount: Int,
    @SerializedName("salesPaise") val salesPaise: Long,
)

data class CustomerSummaryDto(
    @SerializedName("id") val id: String,
    @SerializedName("name") val name: String,
    @SerializedName("phone") val phone: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
)

data class PopularProductDto(
    @SerializedName("productName") val productName: String,
    @SerializedName("totalQty") val totalQty: Int,
    @SerializedName("revenuePaise") val revenuePaise: Long,
)

data class MarketingActivityDto(
    @SerializedName("id") val id: String,
    @SerializedName("kind") val kind: String,
    @SerializedName("label") val label: String,
    @SerializedName("language") val language: String,
    @SerializedName("imageUrl") val imageUrl: String? = null,
    @SerializedName("createdAt") val createdAt: String,
)

data class DashboardResponse(
    @SerializedName("disclaimer") val disclaimer: String,
    @SerializedName("containsDemoData") val containsDemoData: Boolean = false,
    @SerializedName("business") val business: BusinessDto,
    @SerializedName("metrics") val metrics: DashboardMetricsDto,
    @SerializedName("salesTrend") val salesTrend: List<TrendPointDto> = emptyList(),
    @SerializedName("recentCustomers") val recentCustomers: List<CustomerSummaryDto> = emptyList(),
    @SerializedName("popularProducts") val popularProducts: List<PopularProductDto> = emptyList(),
    @SerializedName("recentMarketingActivity") val recentMarketingActivity: List<MarketingActivityDto> = emptyList(),
    @SerializedName("entitlement") val entitlement: EntitlementDto,
)

data class AnalyticsResponse(
    @SerializedName("disclaimer") val disclaimer: String,
    @SerializedName("effectiveDays") val effectiveDays: Int,
    @SerializedName("advancedUnlocked") val advancedUnlocked: Boolean,
    @SerializedName("daily") val daily: List<TrendPointDto>,
    @SerializedName("paymentBreakdown") val paymentBreakdown: List<PaymentBreakdownDto>,
    @SerializedName("statusBreakdown") val statusBreakdown: List<StatusBreakdownDto>,
    @SerializedName("catalogueStats") val catalogueStats: CatalogueStatsDto,
    @SerializedName("referralCount") val referralCount: Int,
)

data class PaymentBreakdownDto(
    @SerializedName("paymentStatus") val paymentStatus: String,
    @SerializedName("count") val count: Int,
    @SerializedName("amountPaise") val amountPaise: Long,
)

data class StatusBreakdownDto(
    @SerializedName("status") val status: String,
    @SerializedName("count") val count: Int,
)

data class CatalogueStatsDto(
    @SerializedName("totalViews") val totalViews: Int,
    @SerializedName("totalShares") val totalShares: Int,
)

data class CustomerDto(
    @SerializedName("id") val id: String,
    @SerializedName("name") val name: String,
    @SerializedName("phone") val phone: String? = null,
    @SerializedName("email") val email: String? = null,
    @SerializedName("notes") val notes: String = "",
    @SerializedName("order_count") val orderCount: Int = 0,
    @SerializedName("total_spent_paise") val totalSpentPaise: Long = 0,
    @SerializedName("pending_paise") val pendingPaise: Long = 0,
)

data class CustomersResponse(
    @SerializedName("customers") val customers: List<CustomerDto>,
    @SerializedName("total") val total: Int,
)

data class EnquiryDto(
    @SerializedName("id") val id: String,
    @SerializedName("contact_name") val contactName: String,
    @SerializedName("channel") val channel: String,
    @SerializedName("message") val message: String,
    @SerializedName("status") val status: String,
    @SerializedName("created_at") val createdAt: String,
)

data class EnquiriesResponse(
    @SerializedName("enquiries") val enquiries: List<EnquiryDto>,
)

data class OrderItemDto(
    @SerializedName("id") val id: String? = null,
    @SerializedName("product_name") val productName: String,
    @SerializedName("quantity") val quantity: Int,
    @SerializedName("unit_price_paise") val unitPricePaise: Long,
    @SerializedName("line_total_paise") val lineTotalPaise: Long,
)

data class OrderDto(
    @SerializedName("id") val id: String,
    @SerializedName("order_number") val orderNumber: String,
    @SerializedName("customer_name_snapshot") val customerName: String,
    @SerializedName("status") val status: String,
    @SerializedName("payment_status") val paymentStatus: String,
    @SerializedName("total_paise") val totalPaise: Long,
    @SerializedName("paid_paise") val paidPaise: Long,
    @SerializedName("notes") val notes: String = "",
    @SerializedName("source") val source: String = "manual",
    @SerializedName("created_at") val createdAt: String = "",
    @SerializedName("items") val items: List<OrderItemDto> = emptyList(),
)

data class OrdersSummaryDto(
    @SerializedName("totalOrders") val totalOrders: Int = 0,
    @SerializedName("pendingOrders") val pendingOrders: Int = 0,
    @SerializedName("pendingPaymentPaise") val pendingPaymentPaise: Long = 0,
    @SerializedName("recordedSalesPaise") val recordedSalesPaise: Long = 0,
    @SerializedName("disclaimer") val disclaimer: String = "",
)

data class OrdersResponse(
    @SerializedName("orders") val orders: List<OrderDto>,
    @SerializedName("summary") val summary: OrdersSummaryDto,
)

data class CatalogueDto(
    @SerializedName("id") val id: String,
    @SerializedName("title") val title: String,
    @SerializedName("slug") val slug: String,
    @SerializedName("description") val description: String = "",
    @SerializedName("category") val category: String = "general",
    @SerializedName("language") val language: String = "en",
    @SerializedName("is_published") val isPublished: Boolean = false,
    @SerializedName("product_count") val productCount: Int = 0,
    @SerializedName("view_count") val viewCount: Int = 0,
    @SerializedName("pdf_url") val pdfUrl: String? = null,
    @SerializedName("publicUrl") val publicUrl: String = "",
)

data class CataloguesResponse(
    @SerializedName("catalogues") val catalogues: List<CatalogueDto>,
)

data class CatalogueDetailResponse(
    @SerializedName("catalogue") val catalogue: CatalogueDto,
    @SerializedName("products") val products: List<ProductDto>,
)

data class ProductDto(
    @SerializedName("id") val id: String,
    @SerializedName("catalogue_id") val catalogueId: String? = null,
    @SerializedName("name") val name: String,
    @SerializedName("description") val description: String = "",
    @SerializedName("category") val category: String = "General",
    @SerializedName("price_paise") val pricePaise: Long,
    @SerializedName("mrp_paise") val mrpPaise: Long? = null,
    @SerializedName("unit") val unit: String = "piece",
    @SerializedName("stock_qty") val stockQty: Int? = null,
    @SerializedName("image_urls") val imageUrls: List<String> = emptyList(),
    @SerializedName("is_available") val isAvailable: Boolean = true,
)

data class PdfExportResponse(
    @SerializedName("pdfUrl") val pdfUrl: String,
    @SerializedName("publicUrl") val publicUrl: String,
)

data class PosterPaletteDto(
    @SerializedName("bg") val bg: String = "#FAF8F4",
    @SerializedName("surface") val surface: String = "#FFFFFF",
    @SerializedName("primary") val primary: String = "#0F6A51",
    @SerializedName("accent") val accent: String = "#C85A17",
    @SerializedName("ink") val ink: String = "#171B19",
)

data class PosterTemplateDto(
    @SerializedName("id") val id: String,
    @SerializedName("name") val name: String,
    @SerializedName("category") val category: String,
    @SerializedName("festival_tag") val festivalTag: String? = null,
    @SerializedName("is_premium") val isPremium: Boolean = false,
    @SerializedName("locked") val locked: Boolean = false,
    @SerializedName("default_palette") val defaultPalette: PosterPaletteDto = PosterPaletteDto(),
)

data class TemplatesResponse(
    @SerializedName("templates") val templates: List<PosterTemplateDto>,
    @SerializedName("watermarkRequired") val watermarkRequired: Boolean = true,
)

data class PosterDto(
    @SerializedName("id") val id: String,
    @SerializedName("template_id") val templateId: String,
    @SerializedName("product_name") val productName: String,
    @SerializedName("price_text") val priceText: String,
    @SerializedName("offer_text") val offerText: String = "",
    @SerializedName("headline") val headline: String = "",
    @SerializedName("subheadline") val subheadline: String = "",
    @SerializedName("cta_text") val ctaText: String = "",
    @SerializedName("language") val language: String = "en",
    @SerializedName("format") val format: String = "square",
    @SerializedName("image_url") val imageUrl: String,
    @SerializedName("watermarked") val watermarked: Boolean = true,
    @SerializedName("ai_provider") val aiProvider: String = "local-template",
    @SerializedName("is_fallback") val isFallback: Boolean = false,
)

data class PostersResponse(
    @SerializedName("posters") val posters: List<PosterDto>,
)

data class AiMetaDto(
    @SerializedName("provider") val provider: String = "local-template",
    @SerializedName("isFallback") val isFallback: Boolean = false,
    @SerializedName("fallbackReason") val fallbackReason: String? = null,
    @SerializedName("cached") val cached: Boolean = false,
    @SerializedName("watermarked") val watermarked: Boolean? = null,
)

data class GeneratePosterResponse(
    @SerializedName("poster") val poster: PosterDto,
    @SerializedName("meta") val meta: AiMetaDto,
)

data class MarketingItemDto(
    @SerializedName("id") val id: String,
    @SerializedName("type") val type: String,
    @SerializedName("language") val language: String,
    @SerializedName("output_text") val outputText: String,
    @SerializedName("provider") val provider: String,
    @SerializedName("is_fallback") val isFallback: Boolean = false,
    @SerializedName("created_at") val createdAt: String = "",
)

data class MarketingGenerateResponse(
    @SerializedName("item") val item: MarketingItemDto,
    @SerializedName("meta") val meta: AiMetaDto,
)

data class MarketingHistoryResponse(
    @SerializedName("items") val items: List<MarketingItemDto>,
)

data class VoiceExtractedDto(
    @SerializedName("productName") val productName: String? = null,
    @SerializedName("quantity") val quantity: Int? = null,
    @SerializedName("topic") val topic: String? = null,
    @SerializedName("priceText") val priceText: String? = null,
)

data class VoiceCommandResponse(
    @SerializedName("intent") val intent: String,
    @SerializedName("spokenReply") val spokenReply: String,
    @SerializedName("requiresConfirmation") val requiresConfirmation: Boolean,
    @SerializedName("isDestructiveOrMutating") val isDestructiveOrMutating: Boolean,
    @SerializedName("extracted") val extracted: VoiceExtractedDto = VoiceExtractedDto(),
    @SerializedName("suggestedActionRoute") val suggestedActionRoute: String = "dashboard",
    @SerializedName("provider") val provider: String = "local-template",
    @SerializedName("isFallback") val isFallback: Boolean = false,
    @SerializedName("fallbackReason") val fallbackReason: String? = null,
)

data class PlanDto(
    @SerializedName("code") val code: String,
    @SerializedName("display_name") val displayName: String,
    @SerializedName("description") val description: String,
    @SerializedName("price_inr_paise") val priceInrPaise: Long? = null,
    @SerializedName("currency") val currency: String = "INR",
    @SerializedName("billing_period") val billingPeriod: String = "monthly",
    @SerializedName("play_product_id") val playProductId: String? = null,
    @SerializedName("limits_json") val limits: PlanLimitsDto = PlanLimitsDto(),
    @SerializedName("highlights_json") val highlights: List<String> = emptyList(),
)

data class PlansResponse(
    @SerializedName("billingMode") val billingMode: String,
    @SerializedName("disclosure") val disclosure: String,
    @SerializedName("plans") val plans: List<PlanDto>,
)

data class CurrentSubscriptionResponse(
    @SerializedName("entitlement") val entitlement: EntitlementDto,
)

data class VerifyPurchaseResponse(
    @SerializedName("ok") val ok: Boolean,
    @SerializedName("entitlement") val entitlement: EntitlementDto,
)

data class UploadImageResponse(
    @SerializedName("url") val url: String,
    @SerializedName("key") val key: String,
)

data class ReferralsResponse(
    @SerializedName("referralCode") val referralCode: String,
    @SerializedName("shareMessage") val shareMessage: String,
    @SerializedName("bonusBalance") val bonusBalance: BonusBalanceDto,
    @SerializedName("referrals") val referrals: List<ReferralEntryDto> = emptyList(),
)

data class BonusBalanceDto(
    @SerializedName("posterCredits") val posterCredits: Int,
    @SerializedName("aiTextCredits") val aiTextCredits: Int,
)

data class ReferralEntryDto(
    @SerializedName("id") val id: String,
    @SerializedName("referred_business_name") val referredBusinessName: String,
    @SerializedName("reward_poster_credits") val rewardPosterCredits: Int,
    @SerializedName("status") val status: String,
)

data class TeamMemberDto(
    @SerializedName("id") val id: String,
    @SerializedName("invited_email") val invitedEmail: String? = null,
    @SerializedName("email") val email: String? = null,
    @SerializedName("full_name") val fullName: String? = null,
    @SerializedName("role") val role: String,
    @SerializedName("status") val status: String,
)

data class TeamResponse(
    @SerializedName("members") val members: List<TeamMemberDto>,
    @SerializedName("maxStaff") val maxStaff: Int,
    @SerializedName("planCode") val planCode: String,
)

data class PrivacyPolicyResponse(
    @SerializedName("effectiveDate") val effectiveDate: String,
    @SerializedName("title") val title: String,
    @SerializedName("summary") val summary: List<String>,
)
