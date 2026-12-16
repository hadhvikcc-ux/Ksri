package com.hadhvik.ksri.updater

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * KsriUpdater — in-app software updates for Ksri.
 *
 * Android does not let a regular app silently install its own
 * update: the system installer always asks the user to confirm.
 * This plugin does everything around that one confirmation tap:
 *
 *   getInfo()            -> installed versionCode/versionName and
 *                           whether Ksri may install packages
 *                           ("install unknown apps" grant)
 *   openInstallSettings()-> deep-link to that grant's settings page
 *   downloadUpdate({url, size, sha256})
 *                        -> downloads the APK to cacheDir/updates/
 *                           with "downloadProgress" listener events;
 *                           resumable via HTTP Range when the server
 *                           allows it, size + SHA-256 verified when
 *                           the caller provides them
 *   installDownloaded()  -> launches the system installer for the
 *                           downloaded APK via our own FileProvider
 *                           (authority com.hadhvik.ksri.updater.
 *                           fileprovider — distinct from Capacitor's
 *                           ${applicationId}.fileprovider)
 *
 * The download URL is restricted to HTTPS on github.com /
 * *.githubusercontent.com: the update source is the rolling
 * "latest" GitHub Release of hadhvikcc-ux/Ksri, and nothing else
 * should ever be fetched-and-installed through here.
 *
 * The Activity behind this plugin's Context is deliberately not
 * used (same reason as ksri-pip): intents are started from the
 * plugin context with FLAG_ACTIVITY_NEW_TASK.
 */
@CapacitorPlugin(name = "KsriUpdater")
class KsriUpdaterPlugin : Plugin() {

    @Volatile
    private var downloading = false

    @PluginMethod
    fun getInfo(call: PluginCall) {
        try {
            val pm = context.packageManager
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(context.packageName, 0)
            }
            val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                info.versionCode.toLong()
            }
            call.resolve(
                JSObject()
                    .put("versionCode", versionCode)
                    .put("versionName", info.versionName ?: "")
                    .put("canInstall", canInstallPackages())
            )
        } catch (e: Exception) {
            call.reject("Could not read the installed version.", e)
        }
    }

    @PluginMethod
    fun openInstallSettings(call: PluginCall) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.packageName)
                )
            } else {
                Intent(Settings.ACTION_SECURITY_SETTINGS)
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (e: Exception) {
            call.reject("Could not open the install settings.", e)
        }
    }

    @PluginMethod
    fun downloadUpdate(call: PluginCall) {
        val url = call.getString("url") ?: ""
        val expectedSize = call.getLong("size") ?: 0L
        val expectedSha = (call.getString("sha256") ?: "").lowercase()
        if (!isAllowedUpdateUrl(url)) {
            call.reject("That download address is not allowed.")
            return
        }
        if (downloading) {
            call.reject("An update download is already running.")
            return
        }
        downloading = true
        Thread {
            try {
                val file = downloadApk(url, expectedSize, expectedSha)
                downloading = false
                call.resolve(
                    JSObject()
                        .put("downloaded", true)
                        .put("size", file.length())
                        .put("canInstall", canInstallPackages())
                )
            } catch (e: Exception) {
                downloading = false
                call.reject(e.message ?: "The update download failed.", e)
            }
        }.start()
    }

    @PluginMethod
    fun installDownloaded(call: PluginCall) {
        val file = updateFile()
        if (!file.exists() || file.length() == 0L) {
            call.reject("No downloaded update is waiting. Download it first.")
            return
        }
        if (!canInstallPackages()) {
            call.resolve(JSObject().put("launched", false).put("needsPermission", true))
            return
        }
        try {
            val uri = FileProvider.getUriForFile(
                context,
                context.packageName + ".updater.fileprovider",
                file
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("launched", true))
        } catch (e: Exception) {
            call.reject("Could not open the installer.", e)
        }
    }

    private fun canInstallPackages(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    private fun updateDir(): File {
        val dir = File(context.cacheDir, "updates")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun updateFile(): File = File(updateDir(), "ksri-update.apk")

    private fun isAllowedUpdateUrl(raw: String): Boolean {
        return try {
            val u = URL(raw)
            val host = u.host.lowercase()
            u.protocol == "https" &&
                (host == "github.com" || host.endsWith(".githubusercontent.com"))
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Downloads to ksri-update.apk.part and renames on success, so a
     * half-downloaded file is never handed to the installer. A
     * leftover .part from an interrupted attempt is resumed with a
     * Range request; if the server answers 200 instead of 206 the
     * download simply restarts from zero.
     */
    private fun downloadApk(url: String, expectedSize: Long, expectedSha: String): File {
        val part = File(updateDir(), "ksri-update.apk.part")
        val dest = updateFile()
        var resumeFrom = if (part.exists()) part.length() else 0L
        if (expectedSize > 0 && resumeFrom > expectedSize) {
            part.delete()
            resumeFrom = 0L
        }

        var conn = openConnection(url, resumeFrom)
        if (conn.responseCode == 416 && resumeFrom > 0) {
            // Range not satisfiable: the partial file is stale.
            conn.disconnect()
            part.delete()
            resumeFrom = 0L
            conn = openConnection(url, 0L)
        }
        val code = conn.responseCode
        if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
            conn.disconnect()
            throw Exception("Download failed (HTTP $code). Please try again.")
        }
        val append = code == HttpURLConnection.HTTP_PARTIAL && resumeFrom > 0
        if (!append) resumeFrom = 0L
        val total = when {
            expectedSize > 0 -> expectedSize
            conn.contentLengthLong > 0 -> resumeFrom + conn.contentLengthLong
            else -> 0L
        }

        var downloaded = resumeFrom
        var lastNotified = -1L
        conn.inputStream.use { input ->
            FileOutputStream(part, append).use { out ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    downloaded += n
                    // Progress at most every ~256 KB so the bridge
                    // is not flooded on a fast connection.
                    if (downloaded - lastNotified >= 256 * 1024 || downloaded == total) {
                        lastNotified = downloaded
                        notifyListeners(
                            "downloadProgress",
                            JSObject()
                                .put("downloaded", downloaded)
                                .put("total", total)
                                .put(
                                    "percent",
                                    if (total > 0) (downloaded * 100 / total).toInt() else -1
                                )
                        )
                    }
                }
            }
        }
        conn.disconnect()

        if (expectedSize > 0 && part.length() != expectedSize) {
            throw Exception(
                "The download did not finish (${part.length()} of $expectedSize bytes). " +
                    "Tap Download again to resume it."
            )
        }
        if (expectedSha.isNotEmpty()) {
            val actual = sha256Hex(part)
            if (actual != expectedSha) {
                part.delete()
                throw Exception("The downloaded update did not match its checksum, so it was discarded. Please download it again.")
            }
        }
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) {
            part.copyTo(dest, overwrite = true)
            part.delete()
        }
        return dest
    }

    private fun openConnection(url: String, resumeFrom: Long): HttpURLConnection {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 30_000
        conn.readTimeout = 60_000
        conn.instanceFollowRedirects = true
        conn.setRequestProperty("User-Agent", "Ksri-Updater")
        if (resumeFrom > 0) conn.setRequestProperty("Range", "bytes=$resumeFrom-")
        return conn
    }

    private fun sha256Hex(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
