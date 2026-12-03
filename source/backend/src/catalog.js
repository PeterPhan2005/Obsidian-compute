import { Router } from "express";
import { z } from "zod";
import { db, camel } from "./db.js";
import { check, paging, meta, ok, text } from "./lib.js";
import { searchProductText } from "./product-search.js";
export const catalog = Router();
export function variantDto({ attributes, ...row }) {
  return { ...camel(row), attributes };
}

export async function productDto(row, conn = db, admin = false) {
  const [variants, images, summary] = await Promise.all([
    conn("product_variants")
      .where({ product_id: row.id })
      .modify((q) => {
        if (!admin) q.where({ is_active: true });
      })
      .orderBy("price_vnd")
      .orderBy("id"),
    conn("product_images").where({ product_id: row.id }).orderBy("sort_order"),
    conn("ratings")
      .where({ product_id: row.id })
      .select(
        conn.raw(
          "COALESCE(ROUND(AVG(stars),1),0)::float AS average_rating, COUNT(*)::int AS rating_count",
        ),
      )
      .first(),
  ]);
  const [{ count }] = await conn("comments")
    .where({ product_id: row.id })
    .count();
  const category = await conn("categories")
    .where({ id: row.category_id })
    .first();
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    category: camel(category),
    shortDescription: row.short_description,
    descriptionLines: row.description_lines,
    tags: row.tags,
    images: images.map((i) => i.url),
    imageDetails: camel(images),
    thumbnailUrl: images[0]?.url,
    minPriceVnd: variants.find((v) => v.is_active)?.price_vnd ?? null,
    variants: variants.map((v) => {
      const c = variantDto(v);
      if (!admin) {
        delete c.costPriceVnd;
        delete c.stockVersion;
      }
      return { ...c, isAvailable: row.is_active && v.is_active && v.stock > 0 };
    }),
    reviewSummary: { ...camel(summary), commentCount: Number(count) },
    ...(admin ? { revision: row.revision } : {}),
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export async function getProduct(slug, conn = db, admin = false) {
  const row = await conn("products")
    .where(admin ? { id: slug } : { slug, is_active: true })
    .first();
  check(row, 404, "NOT_FOUND", "Product not found.");
  return productDto(row, conn, admin);
}
export async function listProducts(input = {}, admin = false, onSearchBackend) {
  const { page, pageSize } = paging(input);
  const q = z
    .object({
      q: z.string().max(200).optional(),
      category: z.string().max(100).optional(),
      brand: z.string().max(100).optional(),
      minPrice: z.coerce.number().int().min(0).optional(),
      maxPrice: z.coerce.number().int().min(0).optional(),
      ratingMin: z.coerce.number().min(1).max(5).optional(),
      tag: z.string().max(80).optional(),
      collection: z.enum(["new", "best_sellers"]).optional(),
      sort: z
        .enum([
          "name_asc",
          "name_desc",
          "price_asc",
          "price_desc",
          "newest",
          "best_selling",
          "relevance",
        ])
        .optional(),
    })
    .parse(input);
  check(
    q.minPrice === undefined ||
      q.maxPrice === undefined ||
      q.minPrice <= q.maxPrice,
    400,
    "INVALID_RANGE",
    "Minimum price must not exceed maximum price.",
  );
  if (admin) return listProductRows(db, q, page, pageSize, admin, null);

  let keyword;
  let matches = null;
  if (q.q?.trim()) {
    const { rows } = await db.raw("SELECT product_search_text(?) AS keyword", [q.q]);
    keyword = rows[0].keyword;
    if (keyword) matches = await searchProductText(keyword);
    onSearchBackend?.(matches ? "elasticsearch" : "postgresql");
    if (!keyword || matches?.length === 0) {
      return { data: [], meta: meta(page, pageSize, 0), filters: { selected: q } };
    }
  }
  return db.transaction(
    (conn) => listProductRows(conn, q, page, pageSize, admin, matches, keyword),
    { isolationLevel: "repeatable read", readOnly: true },
  );
}

async function listProductRows(conn, q, page, pageSize, admin, matches, keyword) {
  const query = conn("products as p")
    .join("categories as c", "c.id", "p.category_id")
    .joinRaw(
      "JOIN (SELECT product_id, MIN(price_vnd) AS min_price FROM product_variants WHERE is_active=true GROUP BY product_id) v ON v.product_id=p.id",
    )
    .leftJoin(
      conn("ratings")
        .select("product_id")
        .avg("stars as avg_rating")
        .groupBy("product_id")
        .as("r"),
      "r.product_id",
      "p.id",
    )
    .leftJoin(
      conn("order_items")
        .select("product_id")
        .sum("quantity as sold")
        .groupBy("product_id")
        .as("sales"),
      "sales.product_id",
      "p.id",
    );
  if (!admin) query.where("p.is_active", true).where("c.is_active", true);
  if (q.category) query.where("c.slug", q.category);
  if (q.brand) query.where("p.brand", q.brand);
  if (q.minPrice !== undefined) query.where("v.min_price", ">=", q.minPrice);
  if (q.maxPrice !== undefined) query.where("v.min_price", "<=", q.maxPrice);
  if (q.ratingMin) query.whereRaw("COALESCE(r.avg_rating,0)>=?", [q.ratingMin]);
  if (q.tag) query.whereRaw("p.tags @> ?::jsonb", [JSON.stringify([q.tag])]);
  if (matches) {
    query.joinRaw(
      "JOIN unnest(?::uuid[], ?::float8[]) AS search_match(product_id, score) ON search_match.product_id = p.id",
      [matches.map((hit) => hit._id), matches.map((hit) => hit._score)],
    );
  } else if (keyword) {
    query
      .joinRaw(`
        CROSS JOIN LATERAL (SELECT product_search_text(p.name) AS name) AS search_name
        CROSS JOIN LATERAL (SELECT concat_ws(' ', search_name.name,
          product_search_text(p.brand), product_search_text(p.short_description),
          product_search_tags(p.tags)
        ) AS document) AS search_words
      `)
      .whereRaw(`
        NOT EXISTS (
          SELECT 1 FROM unnest(?::text[]) AS terms(term)
          WHERE strpos(' ' || search_words.document, ' ' || term) = 0
        )
      `, [keyword.split(" ")]);
  } else if (admin && q.q)
    query.whereRaw(
      "(p.name || ' ' || p.brand || ' ' || p.short_description || ' ' || p.tags::text) ILIKE ?",
      [`%${q.q.replace(/[\\%_]/g, "\\$&")}%`],
    );
  const total = await query.clone().count("p.id as count").first();
  const sort =
    q.sort ||
    (q.collection === "best_sellers"
      ? "best_selling"
      : q.q
        ? "relevance"
        : "newest");
  if (sort === "name_asc" || sort === "name_desc")
    query.orderBy("p.name", sort === "name_asc" ? "asc" : "desc");
  else if (sort.startsWith("price"))
    query.orderBy("v.min_price", sort === "price_asc" ? "asc" : "desc");
  else if (sort === "best_selling")
    query.orderByRaw("COALESCE(sales.sold,0) DESC");
  else if (sort === "relevance" && matches)
    query.orderBy("search_match.score", "desc");
  else if (sort === "relevance" && keyword)
    query.orderByRaw(`
      (SELECT count(*) FROM unnest(?::text[]) AS terms(term)
        WHERE strpos(' ' || search_words.document || ' ', ' ' || term || ' ') > 0
      ) DESC,
      (strpos(' ' || search_name.name || ' ', ' ' || ? || ' ') > 0) DESC,
      (SELECT count(*) FROM unnest(?::text[]) AS terms(term)
        WHERE strpos(' ' || search_name.name, ' ' || term) > 0
      ) DESC
    `, [keyword.split(" "), keyword, keyword.split(" ")]);
  else if (sort === "relevance" && admin && q.q)
    query.orderByRaw("CASE WHEN p.name ILIKE ? THEN 0 ELSE 1 END", [
      `%${q.q}%`,
    ]);
  else query.orderBy("p.created_at", "desc");
  const rows = await query
    .select("p.*")
    .orderBy("p.id")
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return {
    data: await Promise.all(rows.map((r) => productDto(r, conn, admin))),
    meta: meta(page, pageSize, total.count),
    filters: { selected: q },
  };
}
export async function categories(conn = db) {
  return camel(
    await conn("categories as c")
      .leftJoin("products as p", function () {
        this.on("p.category_id", "=", "c.id").andOnVal("p.is_active", true);
      })
      .where("c.is_active", true)
      .groupBy("c.id")
      .select("c.*")
      .count("p.id as product_count")
      .orderBy("c.name"),
  );
}
const homeCollections = [
  ["new", "Fresh arrivals"],
  ["best_sellers", "The crowd favourites"],
];
const preferredHomeCategories = new Map([
  ["laptop", "Take your work anywhere"],
  ["monitor", "See the bigger picture"],
  ["gpu", "A new level of performance"],
]);

async function homeCategorySections(conn) {
  const available = await conn("categories as c")
    .select("c.slug", "c.name")
    .where("c.is_active", true)
    .whereExists(
      conn("products as p")
        .join("product_variants as v", "v.product_id", "p.id")
        .whereColumn("p.category_id", "c.id")
        .where("p.is_active", true)
        .where("v.is_active", true)
        .select("p.id"),
    )
    .orderBy("c.name")
    .orderBy("c.slug");
  const availableSlugs = new Set(available.map(({ slug }) => slug));
  const preferred = [...preferredHomeCategories].filter(([slug]) =>
    availableSlugs.has(slug),
  );
  const alternatives = available
    .filter(({ slug }) => !preferredHomeCategories.has(slug))
    .map(({ slug, name }) => [slug, name]);
  return [...preferred, ...alternatives]
    .slice(0, preferredHomeCategories.size)
    .map(([slug, title]) => [`category:${slug}`, title]);
}

function sectionQuery(key, query = {}) {
  return {
    ...query,
    pageSize: query.pageSize || 8,
    ...(key.startsWith("category:")
      ? { category: key.slice("category:".length) }
      : { collection: key }),
  };
}
catalog.get("/categories", async (req, res) => ok(res, await categories()));
catalog.get("/brands", async (req, res) =>
  ok(
    res,
    camel(
      await db("products")
        .where({ is_active: true })
        .select("brand as name")
        .count("* as product_count")
        .groupBy("brand")
        .orderBy("brand"),
    ),
  ),
);
catalog.get("/tags", async (req, res) => {
  const tags = await db("products as p")
    .join("categories as c", "c.id", "p.category_id")
    .crossJoin(db.raw("LATERAL jsonb_array_elements_text(p.tags) AS t(tag)"))
    .where("p.is_active", true)
    .where("c.is_active", true)
    .whereExists(
      db("product_variants as v")
        .select("v.id")
        .whereColumn("v.product_id", "p.id")
        .where("v.is_active", true),
    )
    .distinct("t.tag")
    .orderBy("t.tag")
    .pluck("t.tag");
  ok(res, tags);
});
async function listPublicProducts(res, input) {
  const result = await listProducts(input, false, (backend) =>
    res.set("X-Search-Backend", backend),
  );
  res.json(result);
}

catalog.get("/products", (req, res) => listPublicProducts(res, req.query));
catalog.get("/products/:slug", async (req, res) =>
  ok(res, await getProduct(req.params.slug)),
);
catalog.get("/home/sections/:key/products", async (req, res) => {
  const { key } = req.params;
  const category = key.startsWith("category:") &&
    await db("categories").where({
      slug: key.slice("category:".length), is_active: true,
    }).first("id");
  check(
    category || homeCollections.some(([collection]) => collection === key),
    404, "NOT_FOUND", "Collection not found.",
  );
  await listPublicProducts(res, sectionQuery(key, req.query));
});

catalog.get("/home", async (_req, res) => {
  const result = await db.transaction(async (conn) => {
    const selected = [...homeCollections, ...await homeCategorySections(conn)];
    const sections = await Promise.all(selected.map(async ([key, title]) => {
      const q = sectionQuery(key);
      const { data, meta: pagingMeta } = await listProductRows(conn, q, 1, q.pageSize, false, null);
      return { key, title, products: data, meta: pagingMeta };
    }));
    return { sections, categories: await categories(conn) };
  }, { isolationLevel: "repeatable read", readOnly: true });
  ok(res, result);
});

function publicComment({ id, product_id, author_name, body, created_at }) {
  return camel({ id, product_id, author_name, body, created_at });
}

export function reviewRoutes(requireCustomer, limiter, publishProductEvent) {
  catalog.get("/products/:slug/comments", async (req, res) => {
    const p = await db("products")
      .where({ slug: req.params.slug, is_active: true })
      .first();
    check(p, 404, "NOT_FOUND", "Product not found.");
    const { page, pageSize } = paging(req.query, 10);
    const base = db("comments as c")
      .leftJoin("users as u", "u.id", "c.user_id")
      .where("c.product_id", p.id);
    const total = await base.clone().count("c.id as count").first();
    const rows = await base
      .select(
        "c.id", "c.product_id", "c.body", "c.created_at",
        db.raw("COALESCE(u.full_name,c.guest_name) AS author_name"),
      )
      .orderBy("c.created_at", "desc")
      .orderBy("c.id")
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    res.json({ data: rows.map(publicComment), meta: meta(page, pageSize, total.count) });
  });
  catalog.post(
    "/products/:slug/comments",
    limiter("comments", 20, 60),
    async (req, res) => {
      check(!req.user?.is_banned, 403, "BANNED", "This account is suspended.");
      const body = z
        .object({ body: text(2, 3000), guestName: text(1, 100).optional() })
        .strict()
        .parse(req.body);
      check(
        req.user || body.guestName,
        400,
        "NAME_REQUIRED",
        "Please enter your name.",
      );
      const p = await db("products")
        .where({ slug: req.params.slug, is_active: true })
        .first();
      check(p, 404, "NOT_FOUND", "Product not found.");
      const [row] = await db("comments")
        .insert({
          product_id: p.id,
          user_id: req.user?.id,
          guest_name: req.user ? null : body.guestName,
          body: body.body,
        })
        .returning(["id", "product_id", "body", "created_at"]);
      const comment = publicComment({
        ...row,
        author_name: req.user?.full_name ?? body.guestName,
      });
      const { count } = await db("comments")
        .where({ product_id: p.id })
        .count()
        .first();
      publishProductEvent("comment.created", {
        productId: p.id,
        comment,
        commentCount: Number(count),
      });
      ok(res, comment, 201);
    },
  );
  catalog.put("/products/:slug/rating", requireCustomer, async (req, res) => {
    const { stars } = z
      .object({ stars: z.number().int().min(1).max(5) })
      .strict()
      .parse(req.body);
    const p = await db("products")
      .where({ slug: req.params.slug, is_active: true })
      .first();
    check(p, 404, "NOT_FOUND", "Product not found.");
    const [rating] = await db("ratings")
      .insert({ product_id: p.id, user_id: req.user.id, stars })
      .onConflict(["product_id", "user_id"])
      .merge({ stars, updated_at: db.fn.now() })
      .returning("*");
    const summary = (await productDto(p)).reviewSummary;
    publishProductEvent("rating.updated", {
      productId: p.id,
      summary,
    });
    ok(res, { myRating: camel(rating), summary });
  });
}
