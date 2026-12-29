// Package sms sends SMS through Africa's Talking.
package sms

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	username, apiKey, senderID string
	http                       *http.Client
}

func New(username, apiKey, senderID string) *Client {
	return &Client{username: username, apiKey: apiKey, senderID: senderID, http: &http.Client{Timeout: 15 * time.Second}}
}

func (c *Client) Configured() bool { return c.username != "" && c.apiKey != "" }

var ErrNotConfigured = errors.New("sms is not configured")

// Send delivers a message to a number in 254XXXXXXXXX form.
func (c *Client) Send(ctx context.Context, phone, message string) error {
	if !c.Configured() {
		return ErrNotConfigured
	}
	host := "https://api.africastalking.com"
	if c.username == "sandbox" {
		host = "https://api.sandbox.africastalking.com"
	}
	form := url.Values{"username": {c.username}, "to": {"+" + phone}, "message": {message}}
	if c.senderID != "" {
		form.Set("from", c.senderID)
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, host+"/version1/messaging", strings.NewReader(form.Encode()))
	req.Header.Set("apiKey", c.apiKey)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
	if resp.StatusCode >= 300 {
		return fmt.Errorf("africastalking http %d: %s", resp.StatusCode, string(body))
	}
	return nil
}
