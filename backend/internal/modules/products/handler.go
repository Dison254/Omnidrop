package products

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/audit"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/modules/inventory"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterPublic(g *gin.RouterGroup) {
	g.GET("/products", h.list)
	g.GET("/products/search", h.list)
	g.GET("/products/:id", h.get)
	g.GET("/categories", h.categories)
	g.GET("/brands", h.brands)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/products", h.adminList)
	g.POST("/products", h.create)
	g.PUT("/products/:id", h.update)
	g.DELETE("/products/:id", h.archive)
	g.POST("/products/:id/images", h.addImage)
	g.POST("/products/:id/variants", h.createVariant)
	g.PUT("/variants/:id", h.updateVariant)
	g.POST("/variants/:id/stock", h.adjustStock)
	g.POST("/categories", h.createCategory)
	g.POST("/brands", h.createBrand)
	g.GET("/inventory/low-stock", h.lowStock)
}

// ---- public ----

// list supports ?q=&category=<slug>&brand=<id>&min_price=&max_price=&in_stock=true&sort=&page=&per_page=
// Prices are minor units (KES cents). Only published products are returned.
func (h *Handler) list(c *gin.Context) { h.listProducts(c, true) }

func (h *Handler) adminList(c *gin.Context) { h.listProducts(c, false) }

func (h *Handler) listProducts(c *gin.Context, publishedOnly bool) {
	where := []string{"1=1"}
	var args []any
	arg := func(v any) string { args = append(args, v); return "$" + strconv.Itoa(len(args)) }

	if publishedOnly {
		where = append(where, "p.status = 'published'")
	} else if s := c.Query("status"); s != "" {
		where = append(where, "p.status = "+arg(s))
	}
	if q := strings.TrimSpace(c.Query("q")); q != "" {
		// prefix match on every word, plus a substring fallback on name/brand
		words := strings.Fields(q)
		for i, w := range words {
			words[i] = strings.Map(func(r rune) rune {
				if r == '&' || r == '|' || r == '!' || r == ':' || r == '(' || r == ')' || r == '\'' || r == '*' || r == '\\' {
					return -1
				}
				return r
			}, w) + ":*"
		}
		tsq := arg(strings.Join(words, " & "))
		like := arg("%" + q + "%")
		where = append(where, fmt.Sprintf("(p.search_tsv @@ to_tsquery('simple', %s) OR p.name ILIKE %s OR b.name ILIKE %s)", tsq, like, like))
	}
	if v := c.Query("category"); v != "" {
		// include subcategories
		ph := arg(v)
		where = append(where, "(cat.slug = "+ph+" OR cat.parent_id IN (SELECT id FROM categories WHERE slug = "+ph+"))")
	}
	if v := c.Query("brand"); v != "" {
		where = append(where, "p.brand_id = "+arg(v)+"::uuid")
	}
	having := []string{"COUNT(v.id) FILTER (WHERE v.is_active) > 0"}
	if v, err := strconv.ParseInt(c.Query("min_price"), 10, 64); err == nil {
		having = append(having, "MIN(v.price) FILTER (WHERE v.is_active) >= "+arg(v))
	}
	if v, err := strconv.ParseInt(c.Query("max_price"), 10, 64); err == nil {
		having = append(having, "MIN(v.price) FILTER (WHERE v.is_active) <= "+arg(v))
	}
	if c.Query("in_stock") == "true" {
		having = append(having, "COALESCE(SUM(v.stock_quantity - v.reserved_quantity) FILTER (WHERE v.is_active), 0) > 0")
	}

	order := map[string]string{
		"price_asc":  "min_price ASC",
		"price_desc": "min_price DESC",
		"newest":     "p.created_at DESC",
		"rating":     "avg_rating DESC NULLS LAST",
		"popular":    "sold DESC",
	}[c.DefaultQuery("sort", "newest")]
	if order == "" {
		order = "p.created_at DESC"
	}

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	per, _ := strconv.Atoi(c.DefaultQuery("per_page", "24"))
	if page < 1 {
		page = 1
	}
	if per < 1 || per > 60 {
		per = 24
	}

	sql := fmt.Sprintf(`
		SELECT p.id, p.name, p.slug, b.name, cat.name, p.status,
		       MIN(v.price) FILTER (WHERE v.is_active) AS min_price,
		       COALESCE(SUM(v.stock_quantity - v.reserved_quantity) FILTER (WHERE v.is_active), 0) AS available,
		       (SELECT AVG(rating)::float8 FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'visible') AS avg_rating,
		       (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'visible') AS review_count,
		       COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.product_id = p.id), 0) AS sold,
		       (SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY display_order LIMIT 1),
		       (SELECT v2.id::text FROM product_variants v2 WHERE v2.product_id = p.id AND v2.is_active ORDER BY v2.price, v2.sku LIMIT 1) AS first_variant_id,
		       (SELECT v2.sku FROM product_variants v2 WHERE v2.product_id = p.id AND v2.is_active ORDER BY v2.price, v2.sku LIMIT 1) AS first_sku,
		       COUNT(*) OVER () AS total
		  FROM products p
		  JOIN categories cat ON cat.id = p.category_id
		  LEFT JOIN brands b ON b.id = p.brand_id
		  LEFT JOIN product_variants v ON v.product_id = p.id
		 WHERE %s
		 GROUP BY p.id, b.name, cat.name
		HAVING %s
		 ORDER BY %s
		 LIMIT %d OFFSET %d`, strings.Join(where, " AND "), strings.Join(having, " AND "), order, per, (page-1)*per)

	rows, err := h.d.DB.Query(c, sql, args...)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	items := []gin.H{}
	var total int64
	for rows.Next() {
		var id, name, slug, cat, status string
		var brand, image, firstVariantID, firstSKU *string
		var minPrice *int64
		var available, reviews, sold int64
		var avg *float64
		if err := rows.Scan(&id, &name, &slug, &brand, &cat, &status, &minPrice, &available, &avg, &reviews, &sold, &image, &firstVariantID, &firstSKU, &total); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		items = append(items, gin.H{"id": id, "name": name, "slug": slug, "brand": brand, "category": cat, "status": status,
			"price_from": minPrice, "in_stock": available > 0, "available": available, "rating": avg, "review_count": reviews,
			"image": image, "first_variant_id": firstVariantID, "first_sku": firstSKU})
	}
	if err := rows.Err(); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"items": items, "page": page, "per_page": per, "total": total})
}

func (h *Handler) get(c *gin.Context) {
	key := c.Param("id")
	var id, name, slug, status, cat string
	var desc, brand *string
	var specs []byte
	var warranty, returns int
	err := h.d.DB.QueryRow(c, `
		SELECT p.id, p.name, p.slug, p.description, p.specifications, p.warranty_period_days, p.return_period_days, p.status, b.name, cat.name
		  FROM products p JOIN categories cat ON cat.id = p.category_id LEFT JOIN brands b ON b.id = p.brand_id
		 WHERE (p.id::text = $1 OR p.slug = $1) AND p.status <> 'archived'`, key).
		Scan(&id, &name, &slug, &desc, &specs, &warranty, &returns, &status, &brand, &cat)
	if err != nil {
		httpx.NotFound(c, "product")
		return
	}
	if status != "published" && httpx.Role(c) != "admin" {
		httpx.NotFound(c, "product")
		return
	}

	variants := []gin.H{}
	vr, err := h.d.DB.Query(c, `SELECT id, sku, attributes, price, stock_quantity - reserved_quantity FROM product_variants
		WHERE product_id = $1 AND is_active ORDER BY price, sku`, id)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	for vr.Next() {
		var vid, sku string
		var attrs []byte
		var price int64
		var avail int
		if err := vr.Scan(&vid, &sku, &attrs, &price, &avail); err != nil {
			vr.Close()
			httpx.Internal(c, h.d.Log, err)
			return
		}
		variants = append(variants, gin.H{"id": vid, "sku": sku, "attributes": json.RawMessage(attrs), "price": price,
			"available": avail, "in_stock": avail > 0})
	}
	vr.Close()

	images := []gin.H{}
	ir, err := h.d.DB.Query(c, `SELECT image_url, variant_id FROM product_images WHERE product_id = $1 ORDER BY display_order`, id)
	if err == nil {
		for ir.Next() {
			var url string
			var vid *string
			if ir.Scan(&url, &vid) == nil {
				images = append(images, gin.H{"url": url, "variant_id": vid})
			}
		}
		ir.Close()
	}

	// rating distribution for the product page
	dist := map[int]int{1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
	dr, err := h.d.DB.Query(c, `SELECT rating, COUNT(*) FROM product_reviews WHERE product_id = $1 AND status = 'visible' GROUP BY rating`, id)
	if err == nil {
		for dr.Next() {
			var r, n int
			if dr.Scan(&r, &n) == nil {
				dist[r] = n
			}
		}
		dr.Close()
	}

	httpx.OK(c, gin.H{"id": id, "name": name, "slug": slug, "description": desc, "specifications": json.RawMessage(specs),
		"warranty_period_days": warranty, "return_period_days": returns, "brand": brand, "category": cat,
		"variants": variants, "images": images, "rating_distribution": dist})
}

func (h *Handler) categories(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT id, parent_id, name, slug, image_url FROM categories WHERE is_active ORDER BY name`)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, name, slug string
		var parent, img *string
		if err := rows.Scan(&id, &parent, &name, &slug, &img); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "parent_id": parent, "name": name, "slug": slug, "image_url": img})
	}
	httpx.OK(c, out)
}

func (h *Handler) brands(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT id, name, logo_url FROM brands ORDER BY name`)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, name string
		var logo *string
		if err := rows.Scan(&id, &name, &logo); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "name": name, "logo_url": logo})
	}
	httpx.OK(c, out)
}

// ---- admin ----

type initialVariantReq struct {
	SKU       string          `json:"sku" binding:"required,min=2,max=64"`
	Attrs     json.RawMessage `json:"attributes"`
	Price     int64           `json:"price" binding:"required,min=0"` // minor units (KES cents)
	CostPrice int64           `json:"cost_price" binding:"min=0"`     // minor units (KES cents)
	Stock     int             `json:"stock_quantity" binding:"min=0"`
	Threshold *int            `json:"low_stock_threshold" binding:"omitempty,min=0"`
}

type productReq struct {
	CategoryID   string             `json:"category_id" binding:"omitempty,uuid"`
	CategoryName string             `json:"category_name" binding:"omitempty,min=2,max=120"`
	BrandID      string             `json:"brand_id" binding:"omitempty,uuid"`
	BrandName    string             `json:"brand_name" binding:"omitempty,min=1,max=120"`
	Name         string             `json:"name" binding:"required,min=2,max=200"`
	Slug         string             `json:"slug" binding:"omitempty,min=2,max=220"`
	Description  string             `json:"description"`
	Specs        json.RawMessage    `json:"specifications"`
	WarrantyDays *int               `json:"warranty_period_days" binding:"omitempty,min=0,max=3650"`
	ReturnDays   *int               `json:"return_period_days" binding:"omitempty,min=0,max=365"`
	Status       string             `json:"status" binding:"omitempty,oneof=draft published"`
	ImageURLs    []string           `json:"image_urls"`
	Variant      *initialVariantReq `json:"variant"`
}

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	prevDash := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevDash = false
		} else if !prevDash && b.Len() > 0 {
			b.WriteByte('-')
			prevDash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

func (h *Handler) create(c *gin.Context) {
	var req productReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "invalid product: "+err.Error())
		return
	}
	if req.CategoryID == "" && strings.TrimSpace(req.CategoryName) == "" {
		httpx.BadRequest(c, "category_id or category_name is required")
		return
	}
	slug := strings.TrimSpace(req.Slug)
	if slug == "" {
		slug = slugify(req.Name)
	}
	if slug == "" {
		httpx.BadRequest(c, "could not generate a valid slug from product name")
		return
	}
	specs := []byte(req.Specs)
	if len(specs) == 0 {
		specs = []byte("{}")
	}
	warranty, returns := 365, 7
	if req.WarrantyDays != nil {
		warranty = *req.WarrantyDays
	}
	if req.ReturnDays != nil {
		returns = *req.ReturnDays
	}
	status := req.Status
	if status == "" {
		status = "published"
	}
	var id, variantID string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		catID := req.CategoryID
		if catID == "" {
			catSlug := slugify(req.CategoryName)
			if err := tx.QueryRow(c, `
				INSERT INTO categories (name, slug)
				VALUES ($1, $2)
				ON CONFLICT (slug) DO UPDATE SET name = categories.name
				RETURNING id`, strings.TrimSpace(req.CategoryName), catSlug).Scan(&catID); err != nil {
				return err
			}
		}
		brandID := req.BrandID
		if brandID == "" && strings.TrimSpace(req.BrandName) != "" {
			if err := tx.QueryRow(c, `
				INSERT INTO brands (name)
				VALUES ($1)
				ON CONFLICT (name) DO UPDATE SET name = brands.name
				RETURNING id`, strings.TrimSpace(req.BrandName)).Scan(&brandID); err != nil {
				return err
			}
		}
		if err := tx.QueryRow(c, `INSERT INTO products (category_id, brand_id, name, slug, description, specifications, warranty_period_days, return_period_days, status)
			VALUES ($1, NULLIF($2,'')::uuid, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
			catID, brandID, strings.TrimSpace(req.Name), slug, req.Description, specs, warranty, returns, status).Scan(&id); err != nil {
			return err
		}
		for i, u := range req.ImageURLs {
			u = strings.TrimSpace(u)
			if u == "" {
				continue
			}
			if _, err := tx.Exec(c, `INSERT INTO product_images (product_id, image_url, display_order) VALUES ($1,$2,$3)`, id, u, i); err != nil {
				return err
			}
		}
		if req.Variant != nil {
			attrs := []byte(req.Variant.Attrs)
			if len(attrs) == 0 {
				attrs = []byte("{}")
			}
			threshold := 3
			if req.Variant.Threshold != nil {
				threshold = *req.Variant.Threshold
			}
			if err := tx.QueryRow(c, `INSERT INTO product_variants (product_id, sku, attributes, price, cost_price, stock_quantity, low_stock_threshold)
				VALUES ($1,$2,$3,$4,$5,0,$6) RETURNING id`,
				id, strings.TrimSpace(req.Variant.SKU), attrs, req.Variant.Price, req.Variant.CostPrice, threshold).Scan(&variantID); err != nil {
				return err
			}
			if req.Variant.Stock > 0 {
				if err := inventory.Adjust(c, tx, variantID, req.Variant.Stock, "stock_received", httpx.UserID(c)); err != nil {
					return err
				}
			}
		}
		return audit.Log(c, tx, httpx.UserID(c), "product.create", "product", id, gin.H{"name": req.Name, "slug": slug, "status": status})
	})
	if err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "duplicate", "a product with this slug or SKU already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	resp := gin.H{"id": id, "slug": slug, "status": status}
	if variantID != "" {
		resp["variant_id"] = variantID
	}
	httpx.Created(c, resp)
}

func (h *Handler) addImage(c *gin.Context) {
	var req struct {
		ImageURL     string `json:"image_url" binding:"required"`
		VariantID    string `json:"variant_id" binding:"omitempty,uuid"`
		DisplayOrder *int   `json:"display_order"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "image_url is required")
		return
	}
	order := 0
	if req.DisplayOrder != nil {
		order = *req.DisplayOrder
	}
	var id string
	if err := h.d.DB.QueryRow(c, `
		INSERT INTO product_images (product_id, variant_id, image_url, display_order)
		VALUES ($1, NULLIF($2,'')::uuid, $3, $4) RETURNING id`,
		c.Param("id"), req.VariantID, strings.TrimSpace(req.ImageURL), order).Scan(&id); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id})
}

func (h *Handler) update(c *gin.Context) {
	var req productReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "invalid product: "+err.Error())
		return
	}
	specs := []byte(req.Specs)
	if len(specs) == 0 {
		specs = []byte("{}")
	}
	tag, err := h.d.DB.Exec(c, `UPDATE products SET category_id=$2, brand_id=NULLIF($3,'')::uuid, name=$4, slug=$5, description=$6,
		specifications=$7, warranty_period_days=COALESCE($8, warranty_period_days), return_period_days=COALESCE($9, return_period_days),
		status=COALESCE(NULLIF($10,''), status), updated_at=now() WHERE id=$1 AND status <> 'archived'`,
		c.Param("id"), req.CategoryID, req.BrandID, req.Name, req.Slug, req.Description, specs, req.WarrantyDays, req.ReturnDays, req.Status)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "product")
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "product.update", "product", c.Param("id"), nil)
	httpx.OK(c, gin.H{"updated": true})
}

// archive soft-deletes: orders keep their snapshots, the product just disappears from the shop.
func (h *Handler) archive(c *gin.Context) {
	tag, err := h.d.DB.Exec(c, `UPDATE products SET status='archived', updated_at=now() WHERE id=$1 AND status <> 'archived'`, c.Param("id"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "product")
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "product.archive", "product", c.Param("id"), nil)
	httpx.OK(c, gin.H{"archived": true})
}

type variantReq struct {
	SKU       string          `json:"sku" binding:"required,min=2,max=64"`
	Attrs     json.RawMessage `json:"attributes"`
	Price     int64           `json:"price" binding:"required,min=0"` // minor units
	CostPrice int64           `json:"cost_price" binding:"min=0"`     // minor units
	Stock     int             `json:"stock_quantity" binding:"min=0"`
	Threshold *int            `json:"low_stock_threshold" binding:"omitempty,min=0"`
}

func (h *Handler) createVariant(c *gin.Context) {
	var req variantReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "invalid variant: "+err.Error())
		return
	}
	attrs := []byte(req.Attrs)
	if len(attrs) == 0 {
		attrs = []byte("{}")
	}
	threshold := 3
	if req.Threshold != nil {
		threshold = *req.Threshold
	}
	var id string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if err := tx.QueryRow(c, `INSERT INTO product_variants (product_id, sku, attributes, price, cost_price, stock_quantity, low_stock_threshold)
			VALUES ($1,$2,$3,$4,$5,0,$6) RETURNING id`, c.Param("id"), req.SKU, attrs, req.Price, req.CostPrice, threshold).Scan(&id); err != nil {
			return err
		}
		if req.Stock > 0 {
			if err := inventory.Adjust(c, tx, id, req.Stock, "stock_received", httpx.UserID(c)); err != nil {
				return err
			}
		}
		return audit.Log(c, tx, httpx.UserID(c), "variant.create", "variant", id, gin.H{"sku": req.SKU})
	})
	if err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "duplicate", "this SKU already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id})
}

func (h *Handler) updateVariant(c *gin.Context) {
	var req struct {
		Price     *int64 `json:"price" binding:"omitempty,min=0"`
		CostPrice *int64 `json:"cost_price" binding:"omitempty,min=0"`
		IsActive  *bool  `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "invalid variant: "+err.Error())
		return
	}
	tag, err := h.d.DB.Exec(c, `UPDATE product_variants SET price=COALESCE($2,price), cost_price=COALESCE($3,cost_price),
		is_active=COALESCE($4,is_active) WHERE id=$1`, c.Param("id"), req.Price, req.CostPrice, req.IsActive)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "variant")
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "variant.update", "variant", c.Param("id"), req)
	httpx.OK(c, gin.H{"updated": true})
}

// adjustStock receives or corrects stock. delta is signed; reserved stock cannot be removed.
func (h *Handler) adjustStock(c *gin.Context) {
	var req struct {
		Delta int    `json:"delta" binding:"required"`
		Kind  string `json:"kind" binding:"required,oneof=stock_received stock_adjustment stock_returned"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Delta < -100000 || req.Delta > 100000 {
		httpx.BadRequest(c, "delta and kind (stock_received, stock_adjustment, stock_returned) are required")
		return
	}
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if err := inventory.Adjust(c, tx, c.Param("id"), req.Delta, req.Kind, httpx.UserID(c)); err != nil {
			return err
		}
		return audit.Log(c, tx, httpx.UserID(c), "stock.adjust", "variant", c.Param("id"), req)
	})
	if err == inventory.ErrInsufficientStock {
		httpx.Conflict(c, "stock_conflict", "that would drop stock below what is reserved by open orders")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"adjusted": true})
}

func (h *Handler) lowStock(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT v.id, v.sku, p.name, v.stock_quantity - v.reserved_quantity, v.low_stock_threshold
		FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE v.is_active AND p.status <> 'archived' AND v.stock_quantity - v.reserved_quantity <= v.low_stock_threshold
		ORDER BY 4, p.name LIMIT 200`)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, sku, name string
		var avail, thr int
		if err := rows.Scan(&id, &sku, &name, &avail, &thr); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"variant_id": id, "sku": sku, "product": name, "available": avail, "threshold": thr})
	}
	httpx.OK(c, out)
}

func (h *Handler) createCategory(c *gin.Context) {
	var req struct {
		ParentID string `json:"parent_id" binding:"omitempty,uuid"`
		Name     string `json:"name" binding:"required,min=2,max=120"`
		Slug     string `json:"slug" binding:"required,min=2,max=140"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "name and slug are required")
		return
	}
	var id string
	if err := h.d.DB.QueryRow(c, `INSERT INTO categories (parent_id, name, slug) VALUES (NULLIF($1,'')::uuid,$2,$3) RETURNING id`,
		req.ParentID, req.Name, req.Slug).Scan(&id); err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "duplicate", "that slug is taken")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id})
}

func (h *Handler) createBrand(c *gin.Context) {
	var req struct {
		Name string `json:"name" binding:"required,min=1,max=120"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "name is required")
		return
	}
	var id string
	if err := h.d.DB.QueryRow(c, `INSERT INTO brands (name) VALUES ($1) RETURNING id`, req.Name).Scan(&id); err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "duplicate", "that brand already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id})
}
