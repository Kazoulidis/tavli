package app.tavliscore

import app.tavliscore.data.Api
import app.tavliscore.data.ApiException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.net.ServerSocket
import kotlin.concurrent.thread

/** Answers that do not come from a Tavli server (a Wi-Fi sign-in page) are errors to show, never a crash. */
class ApiTest {
    /** Runs [ask] against a tiny web server that answers every request with [body]. */
    private fun answering(body: String, ask: (Api) -> Unit) {
        ServerSocket(0, 5, java.net.InetAddress.getByName("127.0.0.1")).use { server ->
            thread(isDaemon = true) {
                runCatching {
                    while (true) server.accept().use { s ->
                        val lines = s.getInputStream().bufferedReader()
                        while (!lines.readLine().isNullOrEmpty()) Unit
                        s.getOutputStream().write("HTTP/1.1 200 OK\r\nContent-Length: ${body.toByteArray().size}\r\nConnection: close\r\n\r\n$body".toByteArray())
                    }
                }
            }
            ask(Api("http://127.0.0.1:${server.localPort}", "token"))
        }
    }

    @Test fun aSignInPageIsNotATavliServer() {
        for (body in listOf("<html>Welcome to the Wi-Fi</html>", "{}", "[]", "{\"cursor\":\"soon\"}")) answering(body) { api ->
            assertEquals(0, assertThrows(ApiException::class.java) { api.pull(0) }.status)
            assertEquals(0, assertThrows(ApiException::class.java) { api.waitForChange(0) }.status)
        }
    }

    @Test fun aRealAnswerIsRead() = answering("{\"cursor\":7}") { assertEquals(7L, it.waitForChange(0)) }
}
