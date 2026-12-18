package com.hadhvik.ksri.dialer

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * KsriDialer — real cellular phone calls from Ksri's retro dial pad.
 *
 * Why a new tiny plugin instead of extending an existing one: none
 * of the existing plugins own telephony (keep-alive watches
 * Firestore, pip floats calls, share-target captures shares), and
 * CALL_PHONE is a sensitive runtime permission that should live in
 * one small, auditable place. The plugin declares NO manifest
 * components — only the CALL_PHONE uses-permission — so there is
 * nothing for the manifest merger to clash with (the builds
 * #125-#127 lesson was re-declaring an existing component name).
 *
 * JS API (see www/app.js, openDialPad / placePhoneCall):
 *   checkCallPermission()   -> { state: granted|prompt|denied, asked }
 *   requestCallPermission() -> { state, asked } after the system dialog
 *   placeCall({ number })   -> { placed, mode: "call", reason? }
 *   openDialer({ number })  -> { opened, mode: "dial", reason? }
 *
 * placeCall uses ACTION_CALL, which dials immediately through the
 * phone's SIM/carrier (charges may apply; on dual-SIM phones
 * Android / the user's default-SIM setting decides which SIM is
 * used — Ksri does not pick one). It only runs when CALL_PHONE is
 * already granted; otherwise it resolves placed=false with
 * reason="permission" and JS falls back to openDialer
 * (ACTION_DIAL: system dialer opens with the number prefilled and
 * the user taps Call there — no permission needed). The call
 * itself happens in the system phone app; Ksri's activity stays
 * in the back stack, so ending the call returns to Ksri with the
 * dial pad as it was left.
 *
 * Numbers are re-validated here even though JS validates first:
 * only an optional leading +, digits, * and # (3-32 chars) ever
 * reach a tel: URI, so nothing else can be smuggled into an
 * intent. Uri.fromParts encodes # (USSD-style codes) correctly.
 * Note Android may still refuse or redirect some MMI/USSD codes
 * sent via ACTION_CALL — that is system behaviour, reported back
 * as placed=false so JS can offer the dialer instead.
 *
 * No READ_CALL_LOG / READ_CONTACTS: recents are Ksri's own local
 * list in JS. No androidx imports, so no androidx dependency is
 * declared; getActivity() is deliberately not used (its
 * AppCompatActivity return type is not on this module's compile
 * classpath) — the plugin Context IS the activity.
 *
 * HONEST LIMITS: unproven until a real call is placed on the
 * phone (permission grant/deny, dual-SIM behaviour, return to
 * Ksri). CI is the end-to-end compile proof; the Kotlin is
 * compile-checked standalone and the manifest merger is run
 * locally before pushing.
 */
@CapacitorPlugin(
    name = "KsriDialer",
    permissions = [
        Permission(strings = [Manifest.permission.CALL_PHONE], alias = "callPhone")
    ]
)
class KsriDialerPlugin : Plugin() {

    companion object {
        private const val PREFS = "ksri_dialer"
        private const val PREF_ASKED = "call_perm_asked"
        private val NUMBER_RE = Regex("^\\+?[0-9*#]{3,32}$")
    }

    @PluginMethod
    fun checkCallPermission(call: PluginCall) {
        call.resolve(permissionState())
    }

    @PluginMethod
    fun requestCallPermission(call: PluginCall) {
        // Remember we asked, so a later check can tell "never asked"
        // (prompt) apart from "asked and refused" (denied) even if
        // Capacitor's stored state is unavailable.
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean(PREF_ASKED, true).apply()
        if (hasCallPermission()) {
            call.resolve(permissionState())
            return
        }
        requestPermissionForAlias("callPhone", call, "callPermissionCallback")
    }

    @PermissionCallback
    private fun callPermissionCallback(call: PluginCall?) {
        call?.resolve(permissionState())
    }

    @PluginMethod
    fun placeCall(call: PluginCall) {
        val number = cleanNumber(call.getString("number"))
        if (number == null) {
            call.resolve(JSObject().put("placed", false).put("mode", "call").put("reason", "invalid"))
            return
        }
        if (!hasCallPermission()) {
            // Never throw a SecurityException at the user: JS turns
            // this into the honest system-dialer fallback.
            call.resolve(JSObject().put("placed", false).put("mode", "call").put("reason", "permission"))
            return
        }
        val intent = Intent(Intent.ACTION_CALL, Uri.fromParts("tel", number, null))
        try {
            context.startActivity(intent)
            call.resolve(JSObject().put("placed", true).put("mode", "call"))
        } catch (e: SecurityException) {
            call.resolve(JSObject().put("placed", false).put("mode", "call").put("reason", "permission"))
        } catch (e: ActivityNotFoundException) {
            call.resolve(JSObject().put("placed", false).put("mode", "call").put("reason", "no-phone-app"))
        } catch (e: Exception) {
            call.resolve(JSObject().put("placed", false).put("mode", "call").put("reason", "failed"))
        }
    }

    @PluginMethod
    fun openDialer(call: PluginCall) {
        val number = cleanNumber(call.getString("number"))
        if (number == null) {
            call.resolve(JSObject().put("opened", false).put("mode", "dial").put("reason", "invalid"))
            return
        }
        val intent = Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null))
        try {
            context.startActivity(intent)
            call.resolve(JSObject().put("opened", true).put("mode", "dial"))
        } catch (e: ActivityNotFoundException) {
            call.resolve(JSObject().put("opened", false).put("mode", "dial").put("reason", "no-phone-app"))
        } catch (e: Exception) {
            call.resolve(JSObject().put("opened", false).put("mode", "dial").put("reason", "failed"))
        }
    }

    private fun cleanNumber(raw: String?): String? {
        val number = (raw ?: "").trim()
        return if (NUMBER_RE.matches(number)) number else null
    }

    private fun hasCallPermission(): Boolean {
        return try {
            context.checkSelfPermission(Manifest.permission.CALL_PHONE) ==
                PackageManager.PERMISSION_GRANTED
        } catch (e: Exception) {
            false
        }
    }

    private fun permissionState(): JSObject {
        val asked = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getBoolean(PREF_ASKED, false)
        val state = when {
            hasCallPermission() -> "granted"
            // Capacitor tracks prompt / prompt-with-rationale / denied
            // across requests; our own asked flag is the fallback.
            getPermissionState("callPhone") == PermissionState.DENIED -> "denied"
            asked && getPermissionState("callPhone") == null -> "denied"
            else -> "prompt"
        }
        return JSObject().put("state", state).put("asked", asked)
    }
}
