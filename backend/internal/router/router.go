package router

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/middleware"
	"github.com/sparkdrop/backend/internal/modules/auth"
	"github.com/sparkdrop/backend/internal/modules/cart"
	"github.com/sparkdrop/backend/internal/modules/coupons"
	"github.com/sparkdrop/backend/internal/modules/deliveries"
	"github.com/sparkdrop/backend/internal/modules/notifications"
	"github.com/sparkdrop/backend/internal/modules/orders"
	"github.com/sparkdrop/backend/internal/modules/payments"
	"github.com/sparkdrop/backend/internal/modules/products"
	"github.com/sparkdrop/backend/internal/modules/returns"
	"github.com/sparkdrop/backend/internal/modules/reviews"
	"github.com/sparkdrop/backend/internal/modules/support"
	"github.com/sparkdrop/backend/internal/modules/users"
)

func New(d *deps.Deps) *gin.Engine {
	if d.Cfg.IsProd() {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.New()
	_ = r.SetTrustedProxies(nil) // trust no proxy headers unless you configure your host's proxy ranges
	r.Use(middleware.Recover(d.Log), middleware.RequestLog(d.Log), middleware.CORS(d.Cfg.AllowedOrigins))
	r.MaxMultipartMemory = 8 << 20

	r.GET("/healthz", func(c *gin.Context) {
		if err := d.DB.Ping(c); err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "db_down"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	v1 := r.Group("/api/v1", middleware.RateLimit(240, 60))

	authH := auth.NewHandler(d)
	productsH := products.NewHandler(d)
	cartH := cart.NewHandler(d)
	ordersH := orders.NewHandler(d)
	paymentsH := payments.NewHandler(d)
	deliveriesH := deliveries.NewHandler(d)
	usersH := users.NewHandler(d)
	notifH := notifications.NewHandler(d)
	reviewsH := reviews.NewHandler(d)
	returnsH := returns.NewHandler(d)
	couponsH := coupons.NewHandler(d)
	supportH := support.NewHandler(d)

	// public
	productsH.RegisterPublic(v1)
	reviewsH.RegisterPublic(v1)
	deliveriesH.RegisterPublic(v1)
	paymentsH.RegisterCallback(r.Group("/api/v1")) // no rate limit: Safaricom retries

	// Supabase-authenticated routes: backend verifies JWTs via JWKS and enforces RBAC only.
	supaOnly := v1.Group("", middleware.SupabaseToken(d.Verifier))
	authed := v1.Group("", middleware.Auth(d.Verifier, d.DB))
	authH.Register(v1, supaOnly, authed)
	notifH.Register(authed)
	supportH.RegisterAuthed(authed)

	// customers
	customer := authed.Group("", middleware.RequireRole("customer"))
	usersH.Register(customer)
	cartH.Register(customer)
	ordersH.RegisterCustomer(customer)
	paymentsH.RegisterCustomer(customer)
	reviewsH.RegisterCustomer(customer)
	returnsH.RegisterCustomer(customer)
	couponsH.RegisterCustomer(customer)
	supportH.RegisterCustomer(customer)

	// riders
	deliveriesH.RegisterRider(authed.Group("", middleware.RequireRole("rider")))

	// admin
	admin := authed.Group("/admin", middleware.RequireRole("admin"))
	authH.RegisterAdmin(admin)
	productsH.RegisterAdmin(admin)
	ordersH.RegisterAdmin(admin)
	paymentsH.RegisterAdmin(admin)
	deliveriesH.RegisterAdmin(admin)
	reviewsH.RegisterAdmin(admin)
	returnsH.RegisterAdmin(admin)
	couponsH.RegisterAdmin(admin)
	supportH.RegisterAdmin(admin)

	r.NoRoute(func(c *gin.Context) {
		c.JSON(http.StatusNotFound, gin.H{
			"error": gin.H{
				"code":    "not_found",
				"message": "route not found: " + c.Request.Method + " " + c.Request.URL.Path,
			},
		})
	})

	return r
}
