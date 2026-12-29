package cart

import (
	"context"
	"encoding/json"

	"github.com/gin-gonic/gin"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) Register(g *gin.RouterGroup) {
	g.GET("/cart", h.get)
	g.DELETE("/cart", h.clear)
	g.POST("/cart/items", h.add)
	g.PUT("/cart/items/:id", h.setQty)
	g.DELETE("/cart/items/:id", h.remove)
	g.GET("/wishlist", h.wishlist)
	g.POST("/wishlist/items", h.wishlistAdd)
	g.DELETE("/wishlist/items/:id", h.wishlistRemove)
	g.POST("/wishlist/items/:id/move-to-cart", h.wishlistMove)
}

// ActiveCartID returns the user's active cart, creating it on first use. The cart lives in the
// database so it persists across sessions and devices.
func ActiveCartID(ctx context.Context, q database.Querier, userID string) (string, error) {
	var id string
	err := q.QueryRow(ctx,
		`INSERT INTO carts (user_id) VALUES ($1)
		 ON CONFLICT (user_id) WHERE status = 'active' DO UPDATE SET updated_at = now()
		 RETURNING id`, userID).Scan(&id)
	return id, err
}

func (h *Handler) get(c *gin.Context) {
	cartID, err := ActiveCartID(c, h.d.DB, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	rows, err := h.d.DB.Query(c, `
		SELECT ci.id, ci.quantity, ci.unit_price_snapshot, v.id, v.sku, v.attributes, v.price,
		       v.stock_quantity - v.reserved_quantity, v.is_active AND p.status = 'published', p.id, p.name,
		       (SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY display_order LIMIT 1)
		  FROM cart_items ci
		  JOIN product_variants v ON v.id = ci.variant_id
		  JOIN products p ON p.id = v.product_id
		 WHERE ci.cart_id = $1 ORDER BY ci.id`, cartID)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	items := []gin.H{}
	var subtotal int64
	for rows.Next() {
		var id, vid, sku, pid, pname string
		var qty, avail int
		var snap, price int64
		var attrs []byte
		var live bool
		var image *string
		if err := rows.Scan(&id, &qty, &snap, &vid, &sku, &attrs, &price, &avail, &live, &pid, &pname, &image); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		if live {
			subtotal += price * int64(qty)
		}
		items = append(items, gin.H{
			"id": id, "variant_id": vid, "product_id": pid, "name": pname, "sku": sku, "attributes": json.RawMessage(attrs),
			"quantity": qty, "unit_price": price, "line_total": price * int64(qty), "image": image,
			"price_changed": snap != price, "available": avail, "unavailable": !live || avail < qty,
		})
	}
	// Totals here are an estimate for display; the order endpoint recalculates everything.
	httpx.OK(c, gin.H{"id": cartID, "items": items, "subtotal": subtotal})
}

type addReq struct {
	VariantID string `json:"variant_id" binding:"required,uuid"`
	Quantity  int    `json:"quantity" binding:"required,min=1,max=100"`
}

func (h *Handler) add(c *gin.Context) {
	var req addReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "choose a variation and a quantity between 1 and 100")
		return
	}
	cartID, err := ActiveCartID(c, h.d.DB, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	var price int64
	var avail int
	err = h.d.DB.QueryRow(c, `SELECT v.price, v.stock_quantity - v.reserved_quantity
		FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE v.id = $1 AND v.is_active AND p.status = 'published'`, req.VariantID).Scan(&price, &avail)
	if err != nil {
		httpx.NotFound(c, "variation")
		return
	}
	var existing int
	_ = h.d.DB.QueryRow(c, `SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2`, cartID, req.VariantID).Scan(&existing)
	want := existing + req.Quantity
	if want > 100 {
		want = 100
	}
	if want > avail {
		httpx.Conflict(c, "insufficient_stock", "not enough stock for that quantity")
		return
	}
	_, err = h.d.DB.Exec(c, `INSERT INTO cart_items (cart_id, variant_id, quantity, unit_price_snapshot) VALUES ($1,$2,$3,$4)
		ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = $3, unit_price_snapshot = $4`, cartID, req.VariantID, want, price)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	h.get(c)
}

func (h *Handler) setQty(c *gin.Context) {
	var req struct {
		Quantity int `json:"quantity" binding:"min=0,max=100"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "quantity must be between 0 and 100")
		return
	}
	if req.Quantity == 0 {
		h.remove(c)
		return
	}
	var avail int
	err := h.d.DB.QueryRow(c, `SELECT v.stock_quantity - v.reserved_quantity FROM cart_items ci
		JOIN carts ct ON ct.id = ci.cart_id JOIN product_variants v ON v.id = ci.variant_id
		WHERE ci.id = $1 AND ct.user_id = $2 AND ct.status = 'active'`, c.Param("id"), httpx.UserID(c)).Scan(&avail)
	if err != nil {
		httpx.NotFound(c, "cart item")
		return
	}
	if req.Quantity > avail {
		httpx.Conflict(c, "insufficient_stock", "not enough stock for that quantity")
		return
	}
	if _, err := h.d.DB.Exec(c, `UPDATE cart_items SET quantity = $2 WHERE id = $1`, c.Param("id"), req.Quantity); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	h.get(c)
}

func (h *Handler) clear(c *gin.Context) {
	_, err := h.d.DB.Exec(c, `DELETE FROM cart_items ci USING carts ct
		WHERE ci.cart_id = ct.id AND ct.user_id = $1 AND ct.status = 'active'`, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	h.get(c)
}

func (h *Handler) remove(c *gin.Context) {
	_, err := h.d.DB.Exec(c, `DELETE FROM cart_items ci USING carts ct
		WHERE ci.id = $1 AND ct.id = ci.cart_id AND ct.user_id = $2`, c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	h.get(c)
}

// ---- wishlist ----

func (h *Handler) wishlistID(c *gin.Context) (string, error) {
	var id string
	err := h.d.DB.QueryRow(c, `INSERT INTO wishlists (user_id) VALUES ($1)
		ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id`, httpx.UserID(c)).Scan(&id)
	return id, err
}

func (h *Handler) wishlist(c *gin.Context) {
	wid, err := h.wishlistID(c)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	rows, err := h.d.DB.Query(c, `SELECT wi.id, p.id, p.name, p.slug,
		(SELECT MIN(price) FROM product_variants v WHERE v.product_id = p.id AND v.is_active),
		(SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY display_order LIMIT 1)
		FROM wishlist_items wi JOIN products p ON p.id = wi.product_id
		WHERE wi.wishlist_id = $1 AND p.status = 'published' ORDER BY wi.created_at DESC`, wid)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, pid, name, slug string
		var from *int64
		var img *string
		if err := rows.Scan(&id, &pid, &name, &slug, &from, &img); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "product_id": pid, "name": name, "slug": slug, "price_from": from, "image": img})
	}
	httpx.OK(c, out)
}

func (h *Handler) wishlistAdd(c *gin.Context) {
	var req struct {
		ProductID string `json:"product_id" binding:"required,uuid"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "product_id is required")
		return
	}
	wid, err := h.wishlistID(c)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	_, err = h.d.DB.Exec(c, `INSERT INTO wishlist_items (wishlist_id, product_id)
		SELECT $1, id FROM products WHERE id = $2 AND status = 'published' ON CONFLICT DO NOTHING`, wid, req.ProductID)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	h.wishlist(c)
}

func (h *Handler) wishlistRemove(c *gin.Context) {
	_, err := h.d.DB.Exec(c, `DELETE FROM wishlist_items wi USING wishlists w
		WHERE wi.id = $1 AND w.id = wi.wishlist_id AND w.user_id = $2`, c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	h.wishlist(c)
}

// wishlistMove adds the product to the cart (variant required because a variation must be chosen) and removes it from the wishlist.
func (h *Handler) wishlistMove(c *gin.Context) {
	var req struct {
		VariantID string `json:"variant_id" binding:"required,uuid"`
		Quantity  int    `json:"quantity" binding:"omitempty,min=1,max=100"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "choose a variation to move to your cart")
		return
	}
	var ok bool
	err := h.d.DB.QueryRow(c, `SELECT EXISTS (
		SELECT 1 FROM wishlist_items wi JOIN wishlists w ON w.id = wi.wishlist_id
		JOIN product_variants v ON v.product_id = wi.product_id
		WHERE wi.id = $1 AND w.user_id = $2 AND v.id = $3)`, c.Param("id"), httpx.UserID(c), req.VariantID).Scan(&ok)
	if err != nil || !ok {
		httpx.NotFound(c, "wishlist item")
		return
	}
	q := req.Quantity
	if q == 0 {
		q = 1
	}
	cartID, err := ActiveCartID(c, h.d.DB, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	_, err = h.d.DB.Exec(c, `INSERT INTO cart_items (cart_id, variant_id, quantity, unit_price_snapshot)
		SELECT $1, v.id, $3, v.price FROM product_variants v JOIN products p ON p.id = v.product_id
		 WHERE v.id = $2 AND v.is_active AND p.status = 'published'
		ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 100)`,
		cartID, req.VariantID, q)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	_, _ = h.d.DB.Exec(c, `DELETE FROM wishlist_items WHERE id = $1`, c.Param("id"))
	h.get(c)
}
