package com.metro.simulator.offline;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** HTTPS origin backed exclusively by packaged assets; never falls through to the network. */
final class LocalAssets {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String ENTRY = ORIGIN + "/assets/index.html";
    private final AssetManager assets;
    LocalAssets(AssetManager assets) { this.assets = assets; }

    static boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())
            && uri.getPort() == -1 && uri.getUserInfo() == null;
    }

    static String assetPath(Uri uri) {
        if (!trusted(uri)) return null;
        String p = uri.getPath();
        if (p == null || !p.startsWith("/assets/")) return null;
        p = p.substring(8);
        if (p.isEmpty() || p.indexOf('\\') >= 0 || p.indexOf('\0') >= 0) return null;
        for (String segment : p.split("/", -1)) if (segment.isEmpty() || segment.equals("..") || segment.equals(".")) return null;
        return p;
    }

    WebResourceResponse serve(WebResourceRequest request) {
        String p = assetPath(request.getUrl());
        if (p == null) return error(403, "Forbidden");
        if (!"GET".equals(request.getMethod()) && !"HEAD".equals(request.getMethod())) return error(405, "Method Not Allowed");
        try {
            boolean audio = p.endsWith(".ogg") || p.endsWith(".mp3");
            long length = -1;
            // Audio is stored uncompressed so lengths and range seeks need no full-file decode.
            if (audio) try (AssetFileDescriptor fd = assets.openFd(p)) { length = fd.getLength(); }
            Map<String, String> headers = new HashMap<>();
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Cache-Control", "no-cache");
            headers.put("Content-Security-Policy", "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob:; font-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'self'");
            InputStream stream = null;
            int status = 200;
            String range = request.getRequestHeaders().get("Range");
            if (range == null) range = request.getRequestHeaders().get("range");
            if (audio) {
                headers.put("Accept-Ranges", "bytes");
                long start = 0, end = length - 1;
                if (range != null) {
                    try {
                        if (!range.matches("bytes=[0-9]*-[0-9]*") || range.equals("bytes=-")) throw new IllegalArgumentException();
                        String[] bounds = range.substring(6).split("-", -1);
                        if (bounds[0].isEmpty()) {
                            long suffix = Long.parseLong(bounds[1]);
                            if (suffix <= 0) throw new IllegalArgumentException();
                            start = Math.max(0, length - suffix);
                        } else {
                            start = Long.parseLong(bounds[0]);
                            if (!bounds[1].isEmpty()) end = Math.min(end, Long.parseLong(bounds[1]));
                        }
                        if (start < 0 || start >= length || end < start) throw new IllegalArgumentException();
                        status = 206;
                        headers.put("Content-Range", "bytes " + start + "-" + end + "/" + length);
                    } catch (IllegalArgumentException invalid) {
                        headers.put("Content-Range", "bytes */" + length);
                        return new WebResourceResponse(mime(p), null, 416, "Range Not Satisfiable", headers, new ByteArrayInputStream(new byte[0]));
                    }
                }
                long count = end - start + 1;
                headers.put("Content-Length", Long.toString(count));
                if (!"HEAD".equals(request.getMethod())) {
                    stream = assets.open(p, AssetManager.ACCESS_RANDOM);
                    try {
                        long skipped = 0;
                        while (skipped < start) {
                            long n = stream.skip(start - skipped);
                            if (n <= 0) { if (stream.read() < 0) throw new IOException("Unexpected EOF"); n = 1; }
                            skipped += n;
                        }
                        stream = new LimitedInputStream(stream, count);
                    } catch (IOException failure) { stream.close(); throw failure; }
                }
            } else if (!"HEAD".equals(request.getMethod())) stream = assets.open(p, AssetManager.ACCESS_STREAMING);
            if (stream == null) stream = new ByteArrayInputStream(new byte[0]);
            return new WebResourceResponse(mime(p), audio ? null : "UTF-8", status, status == 206 ? "Partial Content" : "OK", headers, stream);
        } catch (IOException missing) { return error(404, "Not Found"); }
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private static WebResourceResponse error(int code, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, new HashMap<>(), new ByteArrayInputStream(reason.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }

    private static final class LimitedInputStream extends FilterInputStream {
        private long remaining;
        LimitedInputStream(InputStream stream, long count) { super(stream); remaining = count; }
        @Override public int read() throws IOException {
            if (remaining <= 0) return -1;
            int value = in.read(); if (value >= 0) remaining--; return value;
        }
        @Override public int read(byte[] buffer, int offset, int count) throws IOException {
            if (count == 0) return 0;
            if (remaining <= 0) return -1;
            int n = in.read(buffer, offset, (int)Math.min(count, remaining)); if (n > 0) remaining -= n; return n;
        }
        @Override public long skip(long count) throws IOException {
            long n = in.skip(Math.min(Math.max(0, count), remaining)); remaining -= n; return n;
        }
    }
}
