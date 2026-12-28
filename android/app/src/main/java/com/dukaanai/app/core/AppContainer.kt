package com.dukaanai.app.core

import android.content.Context
import com.dukaanai.app.BuildConfig
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.storage.SecureSessionStore
import com.dukaanai.app.data.remote.DukaanApi
import com.google.firebase.auth.FirebaseAuth
import okhttp3.OkHttpClient

class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    val sessionStore = SecureSessionStore(appContext)
    val firebaseAuth: FirebaseAuth = FirebaseAuth.getInstance()
    val apiBaseUrl: String = BuildConfig.API_BASE_URL
    val okHttpClient: OkHttpClient = NetworkClient.createOkHttpClient(appContext)
    val api: DukaanApi = NetworkClient.createApi(apiBaseUrl, okHttpClient)
}
