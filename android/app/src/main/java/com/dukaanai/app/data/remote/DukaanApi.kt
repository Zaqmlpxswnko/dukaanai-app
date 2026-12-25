package com.dukaanai.app.data.remote

import com.dukaanai.app.data.model.*
import okhttp3.MultipartBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.*

interface DukaanApi {
    @GET("api/v1/health")
    suspend fun health(): Map<String, Any>

    // Auth
    @POST("api/v1/auth/register")
    suspend fun register(@Body body: Map<String, @JvmSuppressWildcards Any?>): AuthResponse

    @POST("api/v1/auth/login")
    suspend fun login(@Body body: Map<String, @JvmSuppressWildcards Any?>): AuthResponse

    @POST("api/v1/auth/refresh")
    suspend fun refresh(@Body body: Map<String, String>): RefreshResponse

    @POST("api/v1/auth/logout")
    suspend fun logout(@Body body: Map<String, String>): Map<String, Any>

    @GET("api/v1/auth/me")
    suspend fun me(): MeResponse

    @PATCH("api/v1/auth/preferences")
    suspend fun updatePreferences(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    // Business & Uploads
    @POST("api/v1/business")
    suspend fun createBusiness(@Body body: Map<String, @JvmSuppressWildcards Any?>): BusinessResponse

    @GET("api/v1/business")
    suspend fun getBusiness(): BusinessResponse

    @PATCH("api/v1/business")
    suspend fun updateBusiness(@Body body: Map<String, @JvmSuppressWildcards Any?>): BusinessResponse

    @Multipart
    @POST("api/v1/uploads/image")
    suspend fun uploadImage(@Part file: MultipartBody.Part): UploadImageResponse

    @GET("api/v1/business/team")
    suspend fun getTeam(): TeamResponse

    @POST("api/v1/business/team/invite")
    suspend fun inviteStaff(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/business/team/{memberId}")
    suspend fun removeStaff(@Path("memberId") memberId: String): Map<String, Any>

    @GET("api/v1/referrals")
    suspend fun getReferrals(): ReferralsResponse

    // Dashboard & Analytics
    @GET("api/v1/dashboard")
    suspend fun getDashboard(): DashboardResponse

    @GET("api/v1/analytics")
    suspend fun getAnalytics(@Query("days") days: Int = 30): AnalyticsResponse

    // Customers & Enquiries
    @GET("api/v1/customers")
    suspend fun getCustomers(@Query("search") search: String? = null): CustomersResponse

    @POST("api/v1/customers")
    suspend fun createCustomer(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/customers/{id}")
    suspend fun deleteCustomer(@Path("id") id: String): Map<String, Any>

    @GET("api/v1/enquiries")
    suspend fun getEnquiries(): EnquiriesResponse

    @POST("api/v1/enquiries")
    suspend fun createEnquiry(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    // Orders
    @GET("api/v1/orders")
    suspend fun getOrders(
        @Query("status") status: String? = null,
        @Query("paymentStatus") paymentStatus: String? = null,
        @Query("search") search: String? = null,
    ): OrdersResponse

    @POST("api/v1/orders")
    suspend fun createOrder(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @PATCH("api/v1/orders/{id}")
    suspend fun updateOrder(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/orders/{id}")
    suspend fun deleteOrder(@Path("id") id: String): Map<String, Any>

    @GET("api/v1/orders/export/csv")
    suspend fun exportOrdersCsv(): Response<ResponseBody>

    // Catalogues & Products
    @GET("api/v1/catalogues")
    suspend fun getCatalogues(): CataloguesResponse

    @POST("api/v1/catalogues")
    suspend fun createCatalogue(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @GET("api/v1/catalogues/{id}")
    suspend fun getCatalogueDetail(@Path("id") id: String): CatalogueDetailResponse

    @PATCH("api/v1/catalogues/{id}")
    suspend fun updateCatalogue(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/catalogues/{id}")
    suspend fun deleteCatalogue(@Path("id") id: String): Map<String, Any>

    @POST("api/v1/catalogues/{id}/export-pdf")
    suspend fun exportCataloguePdf(@Path("id") id: String): PdfExportResponse

    @POST("api/v1/products")
    suspend fun createProduct(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/products/{id}")
    suspend fun deleteProduct(@Path("id") id: String): Map<String, Any>

    // Posters
    @GET("api/v1/posters/templates")
    suspend fun getPosterTemplates(@Query("category") category: String? = null): TemplatesResponse

    @GET("api/v1/posters")
    suspend fun getPosters(): PostersResponse

    @POST("api/v1/posters/generate")
    suspend fun generatePoster(@Body body: Map<String, @JvmSuppressWildcards Any?>): GeneratePosterResponse

    @PATCH("api/v1/posters/{id}")
    suspend fun updatePoster(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/posters/{id}")
    suspend fun deletePoster(@Path("id") id: String): Map<String, Any>

    // Marketing Assistant
    @GET("api/v1/marketing/history")
    suspend fun getMarketingHistory(): MarketingHistoryResponse

    @POST("api/v1/marketing/generate")
    suspend fun generateMarketing(@Body body: Map<String, @JvmSuppressWildcards Any?>): MarketingGenerateResponse

    // Voice Assistant
    @POST("api/v1/ai/voice-command")
    suspend fun voiceCommand(@Body body: Map<String, String>): VoiceCommandResponse

    // Subscriptions
    @GET("api/v1/subscriptions/plans")
    suspend fun getPlans(): PlansResponse

    @GET("api/v1/subscriptions/current")
    suspend fun getCurrentSubscription(): CurrentSubscriptionResponse

    @POST("api/v1/subscriptions/verify-google-play")
    suspend fun verifyGooglePlayPurchase(@Body body: Map<String, String>): VerifyPurchaseResponse

    // Privacy & Support
    @GET("api/v1/privacy/policy")
    suspend fun getPrivacyPolicy(): PrivacyPolicyResponse

    @GET("api/v1/privacy/export")
    suspend fun exportUserData(): Response<ResponseBody>

    @HTTP(method = "DELETE", path = "api/v1/privacy/account", hasBody = true)
    suspend fun deleteAccount(@Body body: Map<String, String>): Map<String, Any>

    @POST("api/v1/support/tickets")
    suspend fun submitTicket(@Body body: Map<String, String>): Map<String, Any>
}
