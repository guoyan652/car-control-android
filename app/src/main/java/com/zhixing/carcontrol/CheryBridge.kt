package com.zhixing.carcontrol

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import io.github.cheryvehiclesdk.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * JS <-> Kotlin 桥接层。
 *
 * WebView 内以 window.CheryBridge 暴露。车控方法统一通过 invoke(id, method, argsJson) 异步调用，
 * 结果通过 window.__cheryCb(id, payload) 回调到 JS：
 *   成功 -> { ok: true,  data: ... }
 *   失败 -> { ok: false, error: "...", kind: "...", code: "..." }
 *
 * SDK 要求客户端方法串行执行，故用单线程 Executor；网络/等待均在后台线程，
 * 结果通过 webView.post 切回主线程调用 evaluateJavascript。
 *
 * 会话（含账号 token）用应用私有 SharedPreferences 持久化；
 * 生产环境建议改用 EncryptedSharedPreferences / Android Keystore。
 *
 * 当前接入：奇瑞 QQ（qqImageChallenge -> sendQQSMS -> loginQQSMS -> qqVehicles -> readNtspState -> qqControl）。
 */
class CheryBridge(
    private val context: Context,
    private val webView: WebView
) {
    private val client: CheryClient = CheryClient(Config.bundled(context))
    private val executor = Executors.newSingleThreadExecutor()
    private val prefs = context.getSharedPreferences("chery_session", Context.MODE_PRIVATE)

    /** 启动时恢复已保存的登录会话，返回是否存在有效会话 */
    fun restoreSession(): Boolean {
        val json = prefs.getString("session", null) ?: return false
        return try {
            client.importSession(Session.fromJson(json))
            client.exportSession().app.optString("token").isNotEmpty()
        } catch (e: Exception) {
            false
        }
    }

    private fun persistSession() {
        try {
            val json = client.exportSession().toJson().toString()
            prefs.edit().putString("session", json).apply()
        } catch (e: Exception) { /* 忽略持久化失败 */ }
    }

    @JavascriptInterface fun getVersion(): String = "0.17.4"

    @JavascriptInterface fun isLoggedIn(): Boolean = try {
        client.exportSession().app.optString("token").isNotEmpty()
    } catch (e: Exception) {
        false
    }

    @JavascriptInterface fun logout() {
        try { client.clearSession() } catch (e: Exception) {}
        prefs.edit().remove("session").apply()
    }

    /** JS 统一入口。method 为方法名，argsJson 为 JSON 数组字符串。 */
    @JavascriptInterface fun invoke(id: Int, method: String, argsJson: String) {
        executor.execute {
            val payload = try {
                dispatch(method, JSONArray(argsJson))
            } catch (e: CheryException) {
                err(e.message ?: e.kind, e.kind, e.code.ifEmpty { null })
            } catch (e: QQLoginException) {
                err(e.serverMessage.ifEmpty { "QQ 登录失败" }, "qq", e.code)
            } catch (e: Exception) {
                err(e.message ?: "未知错误", "error")
            }
            // 切回主线程回调 JS
            webView.post {
                runCatching { webView.evaluateJavascript("window.__cheryCb($id, $payload)", null) }
            }
        }
    }

    private fun dispatch(method: String, args: JSONArray): String = when (method) {
        // 1. 取图片验证码 -> Base64 字符串（JS 拼 data:image/png;base64, 展示）
        "qqImageChallenge" -> ok(client.qqImageChallenge(args.getString(0)))

        // 2. 用图片答案发送短信验证码
        "sendQQSMS" -> {
            client.sendQQSMS(args.getString(0), args.getString(1))
            ok(true)
        }

        // 3. 用短信验证码登录，成功后持久化会话
        "loginQQSMS" -> {
            client.loginQQSMS(args.getString(0), args.getString(1))
            persistSession()
            ok(true)
        }

        // 4. QQ 车辆列表（VIN 字段为 vinCode）
        "qqVehicles" -> {
            val arr = JSONArray()
            for (car in client.qqVehicles()) arr.put(car)
            ok(arr)
        }

        // 5. 读取 NTSP 车况快照（JSON）
        "readNtspState" -> ok(client.readNtspState(args.getString(0)))

        // 6. 车控：lock/unlock/window_open/window_close/window_vent/air_on/air_off
        //    提交后等待服务端回执（默认最长 50s）
        "qqControl" -> {
            val ticket = client.qqControl(args.getString(0), args.getString(1))
            ok(ticketResult(ticket, client.waitForCommand(ticket)))
        }

        // 7. 预约充电查询
        "qqChargeSchedule" -> {
            val s = client.qqChargeSchedule(args.getString(0))
            ok(s?.toString() ?: "null")
        }

        // 8. 设置预约充电：(vin, start, end, weekdays[], enabled, planEnabled)
        "setQQChargeSchedule" -> {
            val wd = args.getJSONArray(3)
            val weekdays = (0 until wd.length()).map { wd.getInt(it) }
            val ticket = client.setQQChargeSchedule(
                args.getString(0), args.getString(1), args.getString(2),
                weekdays, args.getBoolean(4), args.getBoolean(5)
            )
            ok(ticketResult(ticket, client.waitForCommand(ticket)))
        }

        // 9. 立即开始/停止充电（实验功能，服务端可能拒绝 A08980）
        "controlQQCharging" -> {
            val ticket = client.controlQQCharging(
                args.getString(0), args.getBoolean(1), allowUnverified = true
            )
            ok(ticketResult(ticket, client.waitForCommand(ticket)))
        }

        else -> err("未知方法: $method", "error")
    }

    /** 把票据 + 回执打包成给 JS 的 JSON */
    private fun ticketResult(ticket: CommandTicket, r: CommandResult): JSONObject {
        val o = JSONObject()
        o.put("vin", ticket.vin)
        o.put("seq", ticket.seq)
        o.put("action", ticket.action)
        o.put("platform", ticket.platform)
        o.put("status", r.status)
        o.put("succeeded", r.status == "success")
        o.put("reasons", r.reasons)
        if (r.message.isNotEmpty()) o.put("message", r.message)
        if (r.result.isNotEmpty()) o.put("result", r.result)
        return o
    }

    private fun ok(data: Any?): String {
        val o = JSONObject()
        o.put("ok", true)
        o.put("data", data ?: JSONObject.NULL)
        return o.toString()
    }

    private fun err(message: String, kind: String, code: String? = null): String {
        val o = JSONObject()
        o.put("ok", false)
        o.put("error", message)
        o.put("kind", kind)
        if (code != null) o.put("code", code)
        return o.toString()
    }
}
