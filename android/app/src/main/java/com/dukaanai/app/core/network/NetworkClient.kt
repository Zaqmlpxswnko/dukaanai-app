package com.dukaanai.app.core.network

import android.content.Context
import com.dukaanai.app.BuildConfig
import com.dukaanai.app.core.storage.SecureSessionStore
import com.dukaanai.app.data.model.ApiErrorBody
import com.dukaanai.app.data.model.RefreshResponse
import com.dukaanai.app.data.remote.DukaanApi
import com.google.gson.Gson
import okhttp3.Authenticator
import okhttp3.Cache
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.Route
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

object NetworkClient {
    private val gson = Gson()

    fun resolveBaseUrl(sessionStore: SecureSessionStore): String {
        val raw = sessionStore.customBaseUrl?.takeIf { it.isNotBlank() } ?: BuildConfig.API_BASE_URL
        return if (raw.endsWith("/")) raw else "$raw/"
    }

    fun createOkHttpClient(
        context: Context,
        sessionStore: SecureSessionStore,
        onSessionExpired: () -> Unit,
    ): OkHttpClient {
        val authInterceptor = Interceptor { chain ->
            val original = chain.request()
            val token = sessionStore.accessToken
            val req = if (!token.isNullOrBlank() && original.header("Authorization") == null) {
                original.newBuilder().header("Authorization", "Bearer $token").build()
            } else {
                original
            }
            chain.proceed(req)
        }

        val tokenRefreshClient = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .build()

        val authenticator = Authenticator { _: Route?, response: Response ->
            if (response.request.url.encodedPath.contains("/auth/")) return@Authenticator null
            if (responseCount(response) >= 2) return@Authenticator null
            val refresh = sessionStore.refreshToken ?: run {
                onSessionExpired()
                return@Authenticator null
            }

            synchronized(this) {
                val currentAccess = sessionStore.accessToken
                val reqAuth = response.request.header("Authorization")
                if (!currentAccess.isNullOrBlank() && reqAuth != "Bearer $currentAccess") {
                    return@Authenticator response.request.newBuilder()
                        .header("Authorization", "Bearer $currentAccess")
                        .build()
                }
                val bodyJson = gson.toJson(mapOf("refreshToken" to refresh))
                    .toRequestBody("application/json".toMediaType())
                val refreshReq = Request.Builder()
                    .url("${resolveBaseUrl(sessionStore)}api/v1/auth/refresh")
                    .post(bodyJson)
                    .build()

                try {
                    tokenRefreshClient.newCall(refreshReq).execute().use { r ->
                        if (!r.isSuccessful) {
                            sessionStore.clearSession()
                            onSessionExpired()
                            return@Authenticator null
                        }
                        val parsed = gson.fromJson(r.body?.string(), RefreshResponse::class.java)
                        sessionStore.saveTokens(parsed.tokens.accessToken, parsed.tokens.refreshToken)
                        response.request.newBuilder()
                            .header("Authorization", "Bearer ${parsed.tokens.accessToken}")
                            .build()
                    }
                } catch (_: Exception) {
                    null
                }
            }
        }

        val cache = Cache(File(context.cacheDir, "http_cache"), 10L * 1024L * 1024L)
        val logging = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
            redactHeader("Authorization")
        }

        return OkHttpClient.Builder()
            .cache(cache)
            .addInterceptor(authInterceptor)
            .addInterceptor(logging)
            .authenticator(authenticator)
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(35, TimeUnit.SECONDS)
            .writeTimeout(35, TimeUnit.SECONDS)
            .build()
    }

    fun createApi(baseUrl: String, client: OkHttpClient): DukaanApi {
        val safeUrl = if (baseUrl.endsWith("/")) baseUrl else "$baseUrl/"
        return Retrofit.Builder()
            .baseUrl(safeUrl)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create(gson))
            .build()
            .create(DukaanApi::class.java)
    }

    private fun responseCount(response: Response): Int {
        var r: Response? = response
        var count = 1
        while (r?.priorResponse != null) {
            count++
            r = r.priorResponse
        }
        return count
    }

    fun friendlyErrorMessage(throwable: Throwable): String = when (throwable) {
        is HttpException -> {
            val raw = runCatching { throwable.response()?.errorBody()?.string() }.getOrNull()
            val parsed = runCatching { gson.fromJson(raw, ApiErrorBody::class.java) }.getOrNull()
            parsed?.error?.message ?: "Server returned HTTP ${throwable.code()}."
        }
        is IOException -> "Network unavailable. Please check your internet connection and try again."
        else -> throwable.message ?: "Something went wrong. Please try again."
    }
}
