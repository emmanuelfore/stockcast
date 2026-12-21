package local.stockdisplay.tv

import android.app.Activity
import android.os.Bundle
import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.os.Handler
import android.os.Looper
import java.net.URI

class MainActivity : Activity() {
    private lateinit var web: WebView
    private val handler = Handler(Looper.getMainLooper())
    private var origin: String? = null
    private val prefs by lazy { getSharedPreferences("stockdisplay", Context.MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val saved = prefs.getString("server", null)
        if (saved == null) showSetup() else open(saved)
    }

    private fun showSetup(error: String = "") {
        origin = null
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(70, 35, 70, 35); setBackgroundColor(Color.rgb(42,42,42)) }
        val title = TextView(this).apply { text = "CMD FASHION WHOLESALE TV"; textSize = 32f; setTextColor(Color.rgb(245,79,9)) }
        val hint = TextView(this).apply { text = if (error.isEmpty()) "Enter the local server address, including port" else error; textSize = 18f; setTextColor(Color.WHITE) }
        val input = EditText(this).apply { setSingleLine(true); this.hint = "http://192.168.1.100:8080"; setText(prefs.getString("server", "")); textSize = 22f; setTextColor(Color.WHITE); setHintTextColor(Color.LTGRAY) }
        val button = Button(this).apply { text = "Connect to display"; setOnClickListener {
            val raw = input.text.toString().trim().trimEnd('/')
            try {
                val uri = URI(raw)
                require((uri.scheme == "http" || uri.scheme == "https") && uri.host != null && uri.userInfo == null && uri.query == null && uri.fragment == null && (uri.path.isNullOrEmpty() || uri.path == "/"))
                prefs.edit().putString("server", raw).apply(); open(raw)
            } catch (_: Exception) { showSetup("Use a valid http:// or https:// local server address") }
        } }
        layout.addView(title); layout.addView(hint); layout.addView(input); layout.addView(button); setContentView(layout)
    }

    private fun open(server: String) {
        origin = server
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportMultipleWindows(false)
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val allowed = URI(origin ?: "").let { it.scheme == request.url.scheme && it.host == request.url.host && it.port == request.url.port }
                    return !allowed
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                    if (request.isForMainFrame) handler.postDelayed({ view.loadUrl("$server/display") }, 5000)
                }
            }
            loadUrl("$server/display")
        }
        setContentView(web)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_SETTINGS) { showSetup(); return true }
        return super.onKeyDown(keyCode, event)
    }
    override fun onDestroy() { if (::web.isInitialized) web.destroy(); super.onDestroy() }
}
