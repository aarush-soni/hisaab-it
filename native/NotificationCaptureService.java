package __APP_ID__;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;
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

    // Messaging apps whose notifications we read. Add more package names here if needed.
    private static final Set<String> SMS_APPS = new HashSet<>(Arrays.asList(
            "com.google.android.apps.messaging",
            "com.android.mms",
            "com.samsung.android.messaging",
            "com.android.messaging",
            "com.microsoft.android.smsorganizer",
            "com.truecaller"
    ));

    // DLT header (AX-HDFCBK-S) or an all-caps brand header (HDFCBK). Must match bank.js.
    private static final Pattern SENDER = Pattern.compile(
            "^(?:[A-Za-z]{2}-[A-Za-z0-9]{3,9}(?:-[A-Za-z])?|[A-Z]{4,11})$");

    private static final Pattern OTP = Pattern.compile(
            "(?i)\\b(otp|one[- ]time password|verification code)\\b");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || !SMS_APPS.contains(sbn.getPackageName())) return;
            Notification n = sbn.getNotification();
            if (n == null || n.extras == null) return;
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

            Bundle extras = n.extras;
            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            if (titleCs == null) return;
            String title = titleCs.toString().trim();
            if (!SENDER.matcher(title).matches()) return; // not a bank-style sender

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
