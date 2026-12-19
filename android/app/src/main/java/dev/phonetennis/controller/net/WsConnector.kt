package dev.phonetennis.controller.net

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit

interface WsListener {
    fun onOpen()
    fun onMessage(text: String)
    fun onClosed()
}

interface WsHandle {
    fun send(text: String): Boolean
    fun close()
}

interface WsConnector {
    fun connect(url: String, listener: WsListener): WsHandle
}

/** Production connector. Callbacks arrive on OkHttp threads; PhoneSession serializes them. */
class OkHttpConnector : WsConnector {
    private val client = OkHttpClient.Builder()
        .pingInterval(10, TimeUnit.SECONDS)
        .connectTimeout(5, TimeUnit.SECONDS)
        .build()

    override fun connect(url: String, listener: WsListener): WsHandle {
        val ws = client.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = listener.onOpen()
            override fun onMessage(webSocket: WebSocket, text: String) = listener.onMessage(text)
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = listener.onClosed()
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = listener.onClosed()
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(code, null)
            }
        })
        return object : WsHandle {
            override fun send(text: String) = ws.send(text)
            override fun close() { ws.close(1000, null) }
        }
    }
}
