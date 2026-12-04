package com.metro.simulator.offline;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Minimal permission-free Android host. Game logic remains in parts/. */
public final class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private boolean foreground;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setBackgroundDrawableResource(android.R.color.black);
        getWindow().getDecorView().setBackgroundColor(Color.BLACK);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams attributes = getWindow().getAttributes();
        attributes.preferredRefreshRate = 60f;
        if (Build.VERSION.SDK_INT >= 28) attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_NEVER;
        getWindow().setAttributes(attributes);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportMultipleWindows(false);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " MetroAndroid/1.4.3");
        WebView.setWebContentsDebuggingEnabled(false);
        LocalAssets assets = new LocalAssets(getAssets());
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return assets.serve(request); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && view.getUrl() != null && LocalAssets.trusted(Uri.parse(view.getUrl()))
                    && "metroapp".equals(uri.getScheme()) && "orientation".equals(uri.getHost())) {
                    setRequestedOrientation("/portrait".equals(uri.getPath()) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    return true;
                }
                return !LocalAssets.trusted(uri);
            }
            @Override public void onPageFinished(WebView view, String url) { if (!foreground) dispatch("background"); }
            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                if (isFinishing()) return true;
                ((android.view.ViewGroup)view.getParent()).removeView(view);
                view.destroy(); web = null;
                new AlertDialog.Builder(MainActivity.this).setTitle("图形进程已退出")
                    .setMessage("本机存档保留。重新打开可降低画质后继续。")
                    .setPositiveButton("重新打开", new android.content.DialogInterface.OnClickListener() {
                        @Override public void onClick(android.content.DialogInterface dialog, int which) { recreate(); }
                    }).setNegativeButton("退出", new android.content.DialogInterface.OnClickListener() {
                        @Override public void onClick(android.content.DialogInterface dialog, int which) { finish(); }
                    }).setCancelable(false).show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                try { startActivityForResult(params.createIntent(), 71); return true; }
                catch (android.content.ActivityNotFoundException missing) { picker = null; return false; }
            }
        });
        setContentView(web);
        immersive();
        web.loadUrl(LocalAssets.ENTRY);
    }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) { controller.hide(WindowInsets.Type.systemBars()); controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
    private void dispatch(String action) {
        if (web != null) web.evaluateJavascript("window.__METRO_ANDROID__ && window.__METRO_ANDROID__." + action + "()", null);
    }
    @Override public void onWindowFocusChanged(boolean focused) { super.onWindowFocusChanged(focused); if (focused) immersive(); else dispatch("background"); }
    @Override protected void onPause() {
        foreground = false; dispatch("background");
        if (web != null) web.onPause();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume(); foreground = true;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (web != null) { web.onResume(); dispatch("foreground"); }
        immersive();
    }
    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("Boolean(window.__METRO_ANDROID__ && window.__METRO_ANDROID__.back())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String result) {
                if (!"true".equals(result) && !isFinishing()) new AlertDialog.Builder(MainActivity.this).setTitle("退出游戏？")
                    .setMessage("退出前请在暂停菜单保存当前运营进度。")
                    .setPositiveButton("退出", new android.content.DialogInterface.OnClickListener() {
                        @Override public void onClick(android.content.DialogInterface dialog, int which) { finish(); }
                    }).setNegativeButton("继续", null).show();
            }
        });
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == 71 && picker != null) { picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); picker = null; }
    }
    @Override protected void onDestroy() {
        if (picker != null) { picker.onReceiveValue(null); picker = null; }
        if (web != null) { ((android.view.ViewGroup)web.getParent()).removeView(web); web.destroy(); web = null; }
        super.onDestroy();
    }
}
