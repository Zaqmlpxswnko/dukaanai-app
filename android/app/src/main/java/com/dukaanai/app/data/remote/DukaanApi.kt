package com.dukaanai.app.data.remote

import com.dukaanai.app.data.model.*
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.*

interface DukaanApi {
    @GET("api/v1/auth/me")
    suspend fun me(): MeResponse

    @GET("api/v1/business")
    suspend fun getBusiness(): BusinessResponse

    @POST("api/v1/business")
    suspend fun saveBusiness(@Body body: Map<String, @JvmSuppressWildcards Any?>): BusinessResponse

    @GET("api/v1/dashboard")
    suspend fun getDashboard(): DashboardResponse

    @GET("api/v1/analytics")
    suspend fun getAnalytics(@Query("days") days: Int = 30): AnalyticsResponse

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

    @GET("api/v1/orders")
    suspend fun getOrders(@Query("status") status: String? = null): OrdersResponse

    @POST("api/v1/orders")
    suspend fun createOrder(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @PATCH("api/v1/orders/{id}")
    suspend fun updateOrder(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/orders/{id}")
    suspend fun deleteOrder(@Path("id") id: String): Map<String, Any>

    @GET("api/v1/export/orders-csv")
    suspend fun exportOrdersCsv(): Response<ResponseBody>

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

    @POST("api/v1/products")
    suspend fun createProduct(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/products/{id}")
    suspend fun deleteProduct(@Path("id") id: String): Map<String, Any>

    @GET("api/v1/posters/templates")
    suspend fun getPosterTemplates(): TemplatesResponse

    @GET("api/v1/posters")
    suspend fun getPosters(): PostersResponse

    @POST("api/v1/posters")
    suspend fun savePoster(@Body body: Map<String, @JvmSuppressWildcards Any?>): Map<String, Any>

    @DELETE("api/v1/posters/{id}")
    suspend fun deletePoster(@Path("id") id: String): Map<String, Any>

    @GET("api/v1/marketing/history")
    suspend fun getMarketingHistory(): MarketingHistoryResponse

    @POST("api/v1/marketing/generate")
    suspend fun generateMarketing(@Body body: Map<String, @JvmSuppressWildcards Any?>): MarketingGenerateResponse

    @POST("api/v1/ai/voice-command")
    suspend fun voiceCommand(@Body body: Map<String, String>): VoiceCommandResponse

    @GET("api/v1/subscriptions/plans")
    suspend fun getPlans(): PlansResponse

    @GET("api/v1/export/json")
    suspend fun exportUserData(): Response<ResponseBody>

    @HTTP(method = "DELETE", path = "api/v1/account/data", hasBody = true)
    suspend fun deleteAccountData(@Body body: Map<String, String>): Map<String, Any>

    @POST("api/v1/support/tickets")
    suspend fun submitTicket(@Body body: Map<String, String>): Map<String, Any>
}
