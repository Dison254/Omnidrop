// Package audit records sensitive administrative and financial actions (blueprint 10.5).
package audit

import (
	"context"
	"encoding/json"

	"github.com/sparkdrop/backend/internal/database"
)

// Log writes an audit row. Pass a pgx.Tx to make the audit entry atomic with the change it describes.
// entityID may be empty.
func Log(ctx context.Context, q database.Querier, userID, action, entityType, entityID string, meta any) error {
	raw, err := json.Marshal(meta)
	if err != nil || meta == nil {
		raw = []byte("{}")
	}
	_, err = q.Exec(ctx,
		`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata)
		 VALUES (NULLIF($1,'')::uuid, $2, NULLIF($3,''), NULLIF($4,'')::uuid, $5)`,
		userID, action, entityType, entityID, raw)
	return err
}
