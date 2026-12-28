package com.dukaanai.app.core.network

import android.content.Context
import com.dukaanai.app.BuildConfig
import com.dukaanai.app.data.model.ApiErrorBody
import com.dukaanai.app.data.remote.DukaanApi
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.gson.Gson
import okhttp3.Cache
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

object NetworkClient {
    private val gson = Gson()

    fun createOkHttpClient(context: Context): OkHttpClient {
        val firebaseAuthInterceptor = Interceptor { chain ->
            val original = chain.request()
            val user = runCatching { FirebaseAuth.getInstance().currentUser }.getOrNull()
            val token = if (user != null) {
                runCatching { Tasks.await(user.getIdToken(false), 10, TimeUnit.SECONDS).token }.getOrNull()
            } else null

            val req = if (!token.isNullOrBlank()) {
                original.newBuilder().header("Authorization", "Bearer $token").build()
            } else {
                original
            }
            chain.proceed(req)
        }

        val cache = Cache(File(context.cacheDir, "http_cache"), 10L * 1024L * 1024L)
        val logging = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
            redactHeader("Authorization")
        }

        return OkHttpClient.Builder()
            .cache(cache)
            .addInterceptor(firebaseAuthInterceptor)
            .addInterceptor(logging)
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
