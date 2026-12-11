// Generates seed.sql from data/data-pack.json (2 Dec 2026 export).
// NO secrets: courier apiKey/apiSecret are forced to '' — the user re-enters
// them in Settings after deploy. Run: npm run seed:generate
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pack = JSON.parse(readFileSync(join(root, "data", "data-pack.json"), "utf8"));
const tables = pack.tables ?? {};

const COLS = {
  products: ["id", "name", "category", "description", "preferred_supplier", "image_url", "location", "active", "created_at"],
  variants: ["id", "product_id", "sku", "barcode", "label", "cost", "price", "sale_price", "reorder_level", "on_hand", "reserved", "damaged", "in_transit", "created_at"],
  customers: ["id", "name", "phone", "email", "city", "address", "notes", "created_at"],
  web_orders: ["id", "external_id", "source", "customer_name", "phone", "city", "address", "status", "cod_amount", "delivery_fee", "reserved_applied", "packed_by", "notes", "created_at"],
  web_order_items: ["id", "order_id", "variant_id", "item_name", "sku", "qty", "unit_price"],
  courier_profiles: ["id", "name", "account_no", "api_key", "api_secret", "api_url", "active", "created_at"],
  settings: ["key", "value"],
};
const KEYS = {
  products: ["id", "name", "category", "description", "preferredSupplier", "imageUrl", "location", "active", "createdAt"],
  variants: ["id", "productId", "sku", "barcode", "label", "cost", "price", "salePrice", "reorderLevel", "onHand", "reserved", "damaged", "inTransit", "createdAt"],
  customers: ["id", "name", "phone", "email", "city", "address", "notes", "createdAt"],
  web_orders: ["id", "externalId", "source", "customerName", "phone", "city", "address", "status", "codAmount", "deliveryFee", "reservedApplied", "packedBy", "notes", "createdAt"],
  web_order_items: ["id", "orderId", "variantId", "itemName", "sku", "qty", "unitPrice"],
  courier_profiles: ["id", "name", "accountNo", "apiKey", "apiSecret", "apiUrl", "active", "createdAt"],
  settings: ["key", "value"],
};
const SRC = {
  products: "products",
  variants: "variants",
  customers: "customers",
  web_orders: "webOrders",
  web_order_items: "webOrderItems",
  courier_profiles: "courierProfiles",
  settings: "settings",
};

const esc = (v) => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return `'${String(v).replace(/'/g, "''")}'`;
};

const lines = ["-- GiftWALA software seed — generated from data/data-pack.json (2 Dec 2026). No secrets inside."];
let total = 0;
for (const [table, srcName] of Object.entries(SRC)) {
  const rows = tables[srcName] ?? [];
  const cols = COLS[table];
  const keys = KEYS[table];
  for (const row of rows) {
    const vals = keys.map((k) => {
      let v = row[k];
      if (k === "createdAt" && typeof v === "string") v = Date.parse(v);
      if (table === "courier_profiles" && (k === "apiKey" || k === "apiSecret")) v = "";
      if (k === "hasApiKey" || k === "hasApiSecret") return undefined;
      return v;
    });
    lines.push(`INSERT OR IGNORE INTO ${table} (${cols.join(", ")}) VALUES (${vals.map(esc).join(", ")});`);
    total++;
  }
}
// GitHub update-check repo (same as desktop build).
lines.push(`INSERT OR IGNORE INTO settings (key, value) VALUES ('githubRepoUrl', 'https://github.com/saimansari123/software');`);
lines.push(`-- rows: ${total} + 1 settings row`);
writeFileSync(join(root, "seed.sql"), lines.join("\n") + "\n");
console.log(`seed.sql written: ${total} data rows + githubRepoUrl`);
