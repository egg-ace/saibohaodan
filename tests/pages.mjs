import assert from "node:assert/strict";

export async function checkPages(request, origin, cookie) {
  async function get(path, auth = true, status = 200) {
    const r = await request(origin + "/api/" + path, {
      headers: auth ? { cookie } : {},
    });
    assert.equal(r.status, status, path + " returned " + r.status);
    assert.match(r.headers.get("cache-control"), /no-store/);
    return r.json();
  }
  async function write(path, data, method = "POST") {
    const r = await request(origin + "/api/" + path, {
      method,
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    assert.equal(r.status, 200, await r.text());
  }
  const { settings } = await get("admin/panel?section=settings");
  const eggs = Array.from({ length: 29 }, (_, i) => ({
    id: "paging_" + i,
    title: "Page fixture " + i,
    category: "desktop",
    summary: "summary",
    url: "https://example.org/page/" + i,
    created: 1,
    pinned: i === 28 ? 1 : 0,
    details: i === 24 ? "跨页搜索 %_" : "",
    expires: i === 0 ? "2000-01-01" : "",
    status: i === 27 ? "draft" : i === 26 ? "expired" : "live",
  }));
  await write("admin/save/import", { eggs, settings, categories: [] });
  const path = "catalog?category=desktop";
  const pages = await Promise.all(
    [1, 2, 3].map((n) => get(path + "&page=" + n)),
  );
  assert.deepEqual(
    pages.map((p) => p.eggs.length),
    [12, 12, 4],
  );
  assert.equal(pages[0].eggs[0].id, "paging_28");
  assert.equal(new Set(pages.flatMap((p) => p.eggs.map((e) => e.id))).size, 28);
  assert.equal((await get(path + "&page=99")).info.page, 3);
  assert.equal((await get(path + "&sort=valid")).info.total, 26);
  assert.equal((await get(path + "&sort=expired")).info.total, 2);
  assert.equal(
    (await get(path + "&q=" + encodeURIComponent("跨页搜索 %_"))).eggs[0].id,
    "paging_24",
  );
  await get("catalog/paging_27", false, 404);
  await get(path + "&size=101", false, 400);
  await get("admin/lights?uid=anonymous", false, 401);
  const user = pages[0].user;
  for (const e of eggs.slice(1, 14))
    await write("light/" + e.id, { lit: true }, "PUT");
  const mine = await get(path + "&mine=1&page=2");
  assert.equal(mine.eggs.length, 1);
  assert.ok(mine.eggs[0].litAt);
  assert.equal(mine.categories.find((c) => c.id === "desktop").lit, 13);
  assert.equal((await get(path + "&sort=unlit")).info.total, 15);
  assert.equal((await get(path + "&sort=hot")).eggs[0].total, 1);
  assert.ok((await get("catalog/paging_1")).litAt);
  assert.equal((await get("catalog/paging_1", false)).litAt, null);
  assert.equal((await get(path + "&mine=1", false)).info.total, 0);
  const history = await get(
    "admin/lights?uid=" + encodeURIComponent(user.id) + "&page=2",
  );
  assert.ok(history.lights.some((x) => x.title.startsWith("Page fixture")));
  const panel = await get("admin/panel?section=eggs&q=fixture&page=2");
  assert.equal(panel.info.total, 29);
  assert.equal(panel.eggs.length, 9);
  assert.equal(panel.lights.length, 0);
  assert.ok(panel.stats.eggs >= 29);
  for (const tab of ["users", "reports", "categories", "logs"]) {
    const result = await get("admin/panel?section=" + tab + "&size=1");
    assert.ok(result[tab].length <= 1);
    assert.equal(result.eggs.length, 0);
  }
  const backup = await get("admin/export/resources");
  assert.equal(
    backup.eggs.filter((e) => e.id.startsWith("paging_")).length,
    29,
  );
  assert.ok((await get("admin/export/lights")).length >= 13);
  await write("light/paging_1", { lit: false }, "PUT");
  assert.equal((await get(path + "&mine=1&page=2")).info.page, 1);
  const selected = ["paging_3", "paging_24", "paging_3"];
  const batch = (action, extra = {}) =>
    write("admin/eggs/batch", { ids: selected, action, ...extra });
  await batch("hidden");
  await get("catalog/paging_3", false, 404);
  await get("catalog/paging_24", false, 404);
  await get("catalog/paging_2", false);
  await batch("pin");
  await batch("move", { category: "vps" });
  await batch("live");
  for (const id of new Set(selected)) {
    const entry = await get("catalog/" + id);
    assert.equal(entry.category, "vps");
    assert.equal(entry.pinned, 1);
    assert.equal(entry.url, "https://example.org/page/" + id.split("_")[1]);
  }
  await batch("unpin");
  await batch("expired");
  assert.equal((await get("catalog/paging_3")).status, "expired");
  assert.equal((await get("catalog/paging_3")).pinned, 0);
  await batch("draft");
  await get("catalog/paging_3", false, 404);
  await batch("deleted");
  await batch("live");
  await get("catalog/paging_3", false, 404);
  assert.equal(
    (await get("admin/panel?section=eggs&q=fixture")).info.total,
    27,
  );
  assert.ok(
    (await get("admin/export/lights")).some((l) => l.egg === "paging_3"),
  );
  assert.ok(
    (await get("admin/panel?section=logs")).logs.some((l) =>
      l.action.includes("批量删除（选中 2 颗鸡蛋）"),
    ),
  );
}
