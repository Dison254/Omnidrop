// Package mpesa is the Safaricom Daraja client (STK Push and STK Query).
// Credentials stay on the server; clients never see them (blueprint 10.3).
package mpesa

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"

	core "github.com/sparkdrop/backend/internal/core/mpesa"
)

type Client struct {
	baseURL        string
	key, secret    string
	shortcode      string
	passkey        string
	callbackURL    string
	http           *http.Client
	mu             sync.Mutex
	token          string
	tokenExpiresAt time.Time
}

type Options struct {
	Env, ConsumerKey, ConsumerSecret, Shortcode, Passkey, CallbackURL string
}

func New(o Options) *Client {
	base := "https://sandbox.safaricom.co.ke"
	if o.Env == "production" {
		base = "https://api.safaricom.co.ke"
	}
	return &Client{
		baseURL: base, key: o.ConsumerKey, secret: o.ConsumerSecret,
		shortcode: o.Shortcode, passkey: o.Passkey, callbackURL: o.CallbackURL,
		http: &http.Client{Timeout: 20 * time.Second},
	}
}

func (c *Client) Configured() bool {
	return c.key != "" && c.secret != "" && c.shortcode != "" && c.passkey != "" && c.callbackURL != ""
}

var ErrNotConfigured = errors.New("m-pesa is not configured")

func (c *Client) accessToken(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.token != "" && time.Now().Before(c.tokenExpiresAt) {
		return c.token, nil
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/oauth/v1/generate?grant_type=client_credentials", nil)
	req.Header.Set("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte(c.key+":"+c.secret)))
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   string `json:"expires_in"`
	}
	if err := c.do(req, &out); err != nil {
		return "", fmt.Errorf("daraja auth: %w", err)
	}
	c.token = out.AccessToken
	c.tokenExpiresAt = time.Now().Add(50 * time.Minute) // tokens last 1h; refresh early
	return c.token, nil
}

type STKResponse struct {
	MerchantRequestID   string `json:"MerchantRequestID"`
	CheckoutRequestID   string `json:"CheckoutRequestID"`
	ResponseCode        string `json:"ResponseCode"`
	ResponseDescription string `json:"ResponseDescription"`
	CustomerMessage     string `json:"CustomerMessage"`
}

// STKPush prompts the customer's phone. amountKES must be whole shillings. phone is 254XXXXXXXXX.
// A successful response only means the prompt was sent, NOT that the customer paid.
func (c *Client) STKPush(ctx context.Context, phone string, amountKES int64, accountRef, desc string) (*STKResponse, error) {
	if !c.Configured() {
		return nil, ErrNotConfigured
	}
	tok, err := c.accessToken(ctx)
	if err != nil {
		return nil, err
	}
	ts := core.Timestamp(time.Now())
	payload := map[string]any{
		"BusinessShortCode": c.shortcode,
		"Password":          core.Password(c.shortcode, c.passkey, ts),
		"Timestamp":         ts,
		"TransactionType":   "CustomerPayBillOnline", // use CustomerBuyGoodsOnline for a Till number
		"Amount":            amountKES,
		"PartyA":            phone,
		"PartyB":            c.shortcode,
		"PhoneNumber":       phone,
		"CallBackURL":       c.callbackURL,
		"AccountReference":  truncate(accountRef, 12),
		"TransactionDesc":   truncate(desc, 13),
	}
	var out STKResponse
	if err := c.post(ctx, tok, "/mpesa/stkpush/v1/processrequest", payload, &out); err != nil {
		return nil, err
	}
	if out.ResponseCode != "0" {
		return nil, fmt.Errorf("daraja rejected request: %s", out.ResponseDescription)
	}
	return &out, nil
}

type QueryResponse struct {
	ResponseCode      string `json:"ResponseCode"`
	CheckoutRequestID string `json:"CheckoutRequestID"`
	ResultCode        string `json:"ResultCode"`
	ResultDesc        string `json:"ResultDesc"`
}

// STKQuery asks Daraja for the outcome of a prompt. Used by reconciliation when a callback never arrived.
func (c *Client) STKQuery(ctx context.Context, checkoutRequestID string) (*QueryResponse, error) {
	if !c.Configured() {
		return nil, ErrNotConfigured
	}
	tok, err := c.accessToken(ctx)
	if err != nil {
		return nil, err
	}
	ts := core.Timestamp(time.Now())
	payload := map[string]any{
		"BusinessShortCode": c.shortcode,
		"Password":          core.Password(c.shortcode, c.passkey, ts),
		"Timestamp":         ts,
		"CheckoutRequestID": checkoutRequestID,
	}
	var out QueryResponse
	if err := c.post(ctx, tok, "/mpesa/stkpushquery/v1/query", payload, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) post(ctx context.Context, tok, path string, body, out any) error {
	b, _ := json.Marshal(body)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(b))
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	return c.do(req, out)
}

func (c *Client) do(req *http.Request, out any) error {
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 300 {
		return fmt.Errorf("daraja http %d: %s", resp.StatusCode, truncate(string(body), 200))
	}
	return json.Unmarshal(body, out)
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}
