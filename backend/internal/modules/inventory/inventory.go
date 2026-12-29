// Package inventory holds the transactional stock operations. Every change is a single conditional
// UPDATE so overselling is impossible even under concurrent checkouts; each also writes an
// inventory_movements row (blueprint 10.2). Callers pass the pgx.Tx of the surrounding order/payment change.
package inventory

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

var ErrInsufficientStock = errors.New("insufficient stock")

// Reserve holds qty units for an order item. Fails with ErrInsufficientStock if available < qty.
func Reserve(ctx context.Context, tx pgx.Tx, orderItemID, variantID string, qty int, expires time.Time, actor string) error {
	tag, err := tx.Exec(ctx,
		`UPDATE product_variants
		    SET reserved_quantity = reserved_quantity + $2
		  WHERE id = $1 AND is_active AND stock_quantity - reserved_quantity >= $2`, variantID, qty)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrInsufficientStock
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO stock_reservations (order_item_id, variant_id, quantity, expires_at) VALUES ($1,$2,$3,$4)`,
		orderItemID, variantID, qty, expires); err != nil {
		return err
	}
	return movement(ctx, tx, variantID, "stock_reserved", qty, "order_item", orderItemID, actor)
}

// ReleaseOrder frees every active reservation of an order (cancellation or expiry). Returns units released.
func ReleaseOrder(ctx context.Context, tx pgx.Tx, orderID, actor, status string) (int, error) {
	return closeReservations(ctx, tx, orderID, actor, status, false)
}

// CommitOrder turns active reservations into a sale at delivery: stock leaves the shelf.
func CommitOrder(ctx context.Context, tx pgx.Tx, orderID, actor string) (int, error) {
	return closeReservations(ctx, tx, orderID, actor, "committed", true)
}

func closeReservations(ctx context.Context, tx pgx.Tx, orderID, actor, newStatus string, sell bool) (int, error) {
	rows, err := tx.Query(ctx,
		`SELECT r.id, r.variant_id, r.quantity, r.order_item_id
		   FROM stock_reservations r JOIN order_items oi ON oi.id = r.order_item_id
		  WHERE oi.order_id = $1 AND r.status = 'active'
		  ORDER BY r.variant_id FOR UPDATE OF r`, orderID)
	if err != nil {
		return 0, err
	}
	type res struct {
		id, variant, item string
		qty               int
	}
	var list []res
	for rows.Next() {
		var r res
		if err := rows.Scan(&r.id, &r.variant, &r.qty, &r.item); err != nil {
			rows.Close()
			return 0, err
		}
		list = append(list, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	total := 0
	for _, r := range list {
		if sell {
			_, err = tx.Exec(ctx, `UPDATE product_variants
				SET reserved_quantity = reserved_quantity - $2, stock_quantity = stock_quantity - $2 WHERE id = $1`, r.variant, r.qty)
		} else {
			_, err = tx.Exec(ctx, `UPDATE product_variants SET reserved_quantity = reserved_quantity - $2 WHERE id = $1`, r.variant, r.qty)
		}
		if err != nil {
			return 0, err
		}
		if _, err := tx.Exec(ctx, `UPDATE stock_reservations SET status = $2::reservation_status WHERE id = $1`, r.id, newStatus); err != nil {
			return 0, err
		}
		mt := "reservation_released"
		if sell {
			mt = "stock_sold"
		}
		if err := movement(ctx, tx, r.variant, mt, r.qty, "order_item", r.item, actor); err != nil {
			return 0, err
		}
		total += r.qty
	}
	return total, nil
}

// Adjust changes physical stock (receiving stock, corrections). delta may be negative but never
// below what is already reserved.
func Adjust(ctx context.Context, tx pgx.Tx, variantID string, delta int, kind, actor string) error {
	tag, err := tx.Exec(ctx,
		`UPDATE product_variants SET stock_quantity = stock_quantity + $2
		  WHERE id = $1 AND stock_quantity + $2 >= reserved_quantity`, variantID, delta)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrInsufficientStock
	}
	return movement(ctx, tx, variantID, kind, delta, "adjustment", "", actor)
}

func movement(ctx context.Context, tx pgx.Tx, variantID, kind string, qty int, refType, refID, actor string) error {
	_, err := tx.Exec(ctx,
		`INSERT INTO inventory_movements (variant_id, movement_type, quantity, reference_type, reference_id, performed_by)
		 VALUES ($1, $2::movement_type, $3, $4, NULLIF($5,'')::uuid, NULLIF($6,'')::uuid)`,
		variantID, kind, qty, refType, refID, actor)
	return err
}

// ExpireStale releases reservations whose payment window passed, for orders that are still unpaid
// and not yet confirmed. Returns the number of orders cancelled.
func ExpireStale(ctx context.Context, tx pgx.Tx) ([]string, error) {
	rows, err := tx.Query(ctx,
		`SELECT o.id
		   FROM orders o
		  WHERE o.payment_status <> 'paid' AND o.order_status = 'pending_confirmation'
		    AND EXISTS (SELECT 1 FROM order_items oi
		                  JOIN stock_reservations r ON r.order_item_id = oi.id
		                 WHERE oi.order_id = o.id AND r.status = 'active' AND r.expires_at < now())
		  FOR UPDATE OF o SKIP LOCKED`)
	if err != nil {
		return nil, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	rows.Close()
	for _, id := range ids {
		if _, err := closeReservations(ctx, tx, id, "", "expired", false); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET order_status='cancelled', payment_status = 'cancelled',
			cancellation_reason='Payment window expired', updated_at=now() WHERE id=$1`, id); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO order_status_history (order_id, previous_status, new_status, notes)
			VALUES ($1,'pending_confirmation','cancelled','Reservation expired')`, id); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `UPDATE payments SET status='cancelled', updated_at=now() WHERE order_id=$1 AND status='pending'`, id); err != nil {
			return nil, err
		}
	}
	return ids, nil
}
