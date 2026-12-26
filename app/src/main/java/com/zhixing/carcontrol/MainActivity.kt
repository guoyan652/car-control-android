package com.zhixing.carcontrol

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * 主 Activity：一个全屏 WebView 壳，加载打包在 assets 里的车控网页。
 * 网页资源位于 app/src/main/assets/public/（index.html + css + js）。
 *
 * 通过 addJavascriptInterface 注入 CheryBridge，把奇瑞云端车辆 SDK 的能力
 * （QQ 登录 / 车辆列表 / 车况 / 车控）暴露给前端 JS 调用。
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var bridge: CheryBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true          // 网页依赖 JS
            settings.domStorageEnabled = true           // 启用 localStorage，车控状态持久化
            settings.allowFileAccess = true
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()
            // 沉浸式深色背景，避免白屏闪烁
            setBackgroundColor(0xFF070B10.toInt())
        }

        // 注入车控 SDK 桥接层，并恢复上次保存的登录会话（免重复登录）
        bridge = CheryBridge(applicationContext, webView)
        bridge.restoreSession()
        webView.addJavascriptInterface(bridge, "CheryBridge")

        webView.loadUrl("file:///android_asset/public/index.html")
        setContentView(webView)
    }

    // 按返回键：网页内有历史则后退，否则退出
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }
}
