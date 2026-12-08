const base = `http://127.0.0.1:${process.env.PORT || "3000"}`;
try {
    const page = await fetch(`${base}/`);
    const html = await page.text();
    if (page.status !== 200 || !html.includes("/_next/static/")) throw new Error("Web page unavailable");
    const entry = html.match(/<script\b[^>]*\bsrc="(\/_next\/static\/[^"\s]+\.js(?:\?[^"\s]*)?)"/)?.[1];
    if (!entry) throw new Error("Built asset entry unavailable");
    const asset = await fetch(`${base}${entry}`);
    if (asset.status !== 200 || !/javascript/i.test(asset.headers.get("content-type") || "")) throw new Error("Built asset unavailable");
    const health = await fetch(`${base}/api/health`);
    const body = await health.json();
    if (health.status !== 200 || body.ok !== true || body.db !== "ok") throw new Error("History database unavailable");
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
