package __APP_ID__;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Hisaab It: listens for SMS notifications and keeps only messages that come from a
 * bank-style sender header (like AX-HDFCBK-S). Personal chats and OTPs are never stored.
 * Everything stays on the phone. The web app drains the queue when it opens.
 */
public class NotificationCaptureService extends NotificationListenerService {

    static final String PREFS = "hisaab_capture";
    static final String KEY_QUEUE = "queue";
    static final String KEY_SEEN = "seen";
    private static final int MAX_QUEUE = 500;
    private static final int MAX_SEEN = 300;

    // Known SMS apps (fallback). Other apps are found automatically, see isMessagingApp().
    private static final Set<String> SMS_APPS = new HashSet<>(Arrays.asList(
            "com.google.android.apps.messaging",
            "com.android.mms",
            "com.samsung.android.messaging",
            "com.android.messaging",
            "com.microsoft.android.smsorganizer",
            "com.truecaller"
    ));

    // Chat apps are skipped: bank messages there would duplicate the SMS.
    private static final Set<String> CHAT_APPS = new HashSet<>(Arrays.asList(
            "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger",
            "com.facebook.orca", "com.instagram.android", "com.snapchat.android"
    ));

    // DLT header (AX-HDFCBK-S) or an all-caps brand header (HDFCBK). Must match bank.js.
    private static final Pattern SENDER = Pattern.compile(
            "^(?:[A-Za-z]{2}-[A-Za-z0-9]{3,9}(?:-[A-Za-z])?|[A-Z]{4,11})$");

    // Verified business names shown by Google Messages or Truecaller, e.g. "HDFC Bank".
    // Must match bank.js.
    private static final Pattern BANK_NAME = Pattern.compile(
            "(?i)\\b(bank|upi|hdfc|icici|sbi|axis|kotak|pnb|canara|idfc|indusind|bandhan|federal|rbl|paytm|phonepe|gpay|google pay|amazon pay|bhim)\\b");

    // A real one-time-password message carries the code ("OTP is 123456"). Bank alerts that only end
    // with "Never share OTP/PIN" have no code and must be kept. Must match OTP_CODE_RE in bank.js.
    private static final Pattern OTP = Pattern.compile(
            "(?i)\\b(?:otp|verification code|security code|one[- ]time (?:password|code))\\b\\W{0,12}(?:is\\W{0,3})?\\d{4,8}\\b"
                    + "|\\b\\d{4,8}\\b\\s+is\\s+(?:your|the|an?)\\s+(?:otp|verification code|security code|one[- ]time (?:password|code))");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null) return;
            Notification n = sbn.getNotification();
            if (n == null || n.extras == null) return;
            if (!isMessagingApp(sbn, n)) return;
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

            Bundle extras = n.extras;
            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            if (titleCs == null) return;
            String title = titleCs.toString().trim();
            if (!looksLikeBank(title)) return; // not a bank-style sender

            // Chat-style notifications can hold several messages; read them all.
            Parcelable[] msgs = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (msgs != null && msgs.length > 0) {
                for (Parcelable p : msgs) {
                    if (!(p instanceof Bundle)) continue;
                    Bundle b = (Bundle) p;
                    CharSequence t = b.getCharSequence("text");
                    long time = b.getLong("time", sbn.getPostTime());
                    if (t != null) record(this, title, t.toString(), time);
                }
            } else {
                CharSequence text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
                if (text == null) text = extras.getCharSequence(Notification.EXTRA_TEXT);
                if (text != null) record(this, title, text.toString(), sbn.getPostTime());
            }
        } catch (Exception ignored) {
            // Never crash the listener.
        }
    }

    /** Any app that behaves like a messaging app: the default SMS app, a known SMS app, or one that
     *  marks its notifications as messages (Google Messages, Truecaller, Samsung, Vivo, and so on). */
    private boolean isMessagingApp(StatusBarNotification sbn, Notification n) {
        String pkg = sbn.getPackageName();
        if (pkg == null || CHAT_APPS.contains(pkg)) return false;
        if (SMS_APPS.contains(pkg)) return true;
        if (Notification.CATEGORY_MESSAGE.equals(n.category)) return true;
        try {
            return pkg.equals(Telephony.Sms.getDefaultSmsPackage(this));
        } catch (Exception e) {
            return false;
        }
    }

    static boolean looksLikeBank(String title) {
        return SENDER.matcher(title).matches()
                || (title.length() <= 40 && BANK_NAME.matcher(title).find());
    }

    static synchronized void record(Context ctx, String title, String text, long time) {
        try {
            if (text.trim().isEmpty() || OTP.matcher(text).find()) return;
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);

            String id = title + "|" + time + "|" + text.hashCode();
            JSONArray seen = new JSONArray(sp.getString(KEY_SEEN, "[]"));
            for (int i = 0; i < seen.length(); i++) {
                if (id.equals(seen.optString(i))) return; // already captured
            }
            seen.put(id);

            JSONArray queue = new JSONArray(sp.getString(KEY_QUEUE, "[]"));
            JSONObject item = new JSONObject();
            item.put("title", title);
            item.put("text", text);
            item.put("ts", time);
            queue.put(item);

            sp.edit()
                    .putString(KEY_SEEN, trim(seen, MAX_SEEN).toString())
                    .putString(KEY_QUEUE, trim(queue, MAX_QUEUE).toString())
                    .commit();
        } catch (Exception ignored) {
        }
    }

    /** Returns everything captured so far and empties the queue. */
    static synchronized JSONArray drain(Context ctx) {
        try {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray queue = new JSONArray(sp.getString(KEY_QUEUE, "[]"));
            sp.edit().putString(KEY_QUEUE, "[]").commit();
            return queue;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static JSONArray trim(JSONArray a, int max) {
        if (a.length() <= max) return a;
        JSONArray r = new JSONArray();
        for (int i = a.length() - max; i < a.length(); i++) r.put(a.opt(i));
        return r;
    }
}
