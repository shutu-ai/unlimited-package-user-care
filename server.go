package main

import (
	"bytes"
	"compress/gzip"
	"database/sql"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"

	_ "github.com/lib/pq"
)

// The frontend (including map assets) must be present under dist after the frontend build.
//
//go:embed dist
var frontend embed.FS

type packCounts struct {
	Total   int64 `json:"total"`
	Monthly int64 `json:"monthly"`
	Weekly  int64 `json:"weekly"`
	Daily   int64 `json:"daily"`
	TwoHour int64 `json:"twoHour"`
	Hourly  int64 `json:"hourly"`
}

type dailySummary struct {
	Myday string `json:"myday"`
	packCounts
}

type summary15m struct {
	WindowStart string `json:"windowStart"`
	WindowEnd   string `json:"windowEnd"`
	packCounts
}

type userRow struct {
	Myday    string  `json:"myday"`
	Msisdn   string  `json:"msisdn"`
	PackType string  `json:"packType"`
	FupTime  string  `json:"fupTime"`
	HomeCell string  `json:"homeCell"`
	Area     string  `json:"area"`
	Region   string  `json:"region"`
	Lon      *float64 `json:"lon"`
	Lat      *float64 `json:"lat"`
}

type eventRow struct {
	userRow
	EventID string `json:"eventId"`
}

type dashboardPayload struct {
	DailySummaries []dailySummary `json:"dailySummaries"`
	Summaries15m   []summary15m   `json:"summaries15m"`
	Users          []userRow      `json:"users"`
	Events         []eventRow     `json:"events"`
	Areas          []string       `json:"areas"`
	GeneratedAt    string         `json:"generatedAt"`
}

var eat = time.FixedZone("EAT", 3*3600)

const fupTimeFormat = "2006-01-02T15:04:05-07:00"

func queryDashboard(db *sql.DB) (dashboardPayload, error) {
	payload := dashboardPayload{
		DailySummaries: []dailySummary{},
		Summaries15m:   []summary15m{},
		Users:          []userRow{},
		Events:         []eventRow{},
		Areas:          []string{},
	}

	rows, err := db.Query(`
		SELECT stat_date::text, msisdn, pack_type, first_throttle_time,
		       COALESCE(event_id, ''), COALESCE(home_cell, ''),
		       COALESCE(NULLIF(area_name, ''), 'Unknown Area'),
		       longitude, latitude
		FROM dashboard.fup_user_detail
		ORDER BY stat_date, first_throttle_time, subscriber_identifier`)
	if err != nil {
		return payload, fmt.Errorf("query user detail: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var statDate, msisdn, packType, eventID, homeCell, area string
		var fupTime sql.NullTime
		var lon, lat sql.NullFloat64
		if err := rows.Scan(&statDate, &msisdn, &packType, &fupTime, &eventID, &homeCell, &area, &lon, &lat); err != nil {
			return payload, fmt.Errorf("scan user detail: %w", err)
		}
		fupTimeText := ""
		if fupTime.Valid {
			fupTimeText = fupTime.Time.In(eat).Format(fupTimeFormat)
		}
		base := userRow{
			Myday: statDate, Msisdn: msisdn, PackType: packType, FupTime: fupTimeText,
			HomeCell: homeCell, Area: area, Region: "Ethiopia",
			Lon: nullableFloat(lon), Lat: nullableFloat(lat),
		}
		payload.Users = append(payload.Users, base)
		if eventID != "" {
			payload.Events = append(payload.Events, eventRow{userRow: base, EventID: eventID})
		}
	}
	if err := rows.Err(); err != nil {
		return payload, fmt.Errorf("iterate user detail: %w", err)
	}

	rows, err = db.Query(`
		SELECT stat_date::text, total_count, monthly_count, weekly_count, daily_count, two_hour_count, hourly_count
		FROM dashboard.fup_daily_summary ORDER BY stat_date`)
	if err != nil {
		return payload, fmt.Errorf("query daily summary: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var row dailySummary
		if err := rows.Scan(&row.Myday, &row.Total, &row.Monthly, &row.Weekly, &row.Daily, &row.TwoHour, &row.Hourly); err != nil {
			return payload, fmt.Errorf("scan daily summary: %w", err)
		}
		payload.DailySummaries = append(payload.DailySummaries, row)
	}
	rows.Close()

	rows, err = db.Query(`
		SELECT window_start, window_end,
		       total_count, monthly_count, weekly_count, daily_count, two_hour_count, hourly_count
		FROM dashboard.fup_15min_summary ORDER BY window_start`)
	if err != nil {
		return payload, fmt.Errorf("query 15min summary: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var windowStart, windowEnd time.Time
		var row summary15m
		if err := rows.Scan(&windowStart, &windowEnd, &row.Total, &row.Monthly, &row.Weekly, &row.Daily, &row.TwoHour, &row.Hourly); err != nil {
			return payload, fmt.Errorf("scan 15min summary: %w", err)
		}
		row.WindowStart = windowStart.In(eat).Format(fupTimeFormat)
		row.WindowEnd = windowEnd.In(eat).Format(fupTimeFormat)
		payload.Summaries15m = append(payload.Summaries15m, row)
	}
	rows.Close()

	rows, err = db.Query(`
		SELECT DISTINCT COALESCE(NULLIF(area_name, ''), 'Unknown Area')
		FROM dashboard.fup_user_detail ORDER BY 1`)
	if err != nil {
		return payload, fmt.Errorf("query areas: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var area string
		if err := rows.Scan(&area); err != nil {
			return payload, fmt.Errorf("scan areas: %w", err)
		}
		payload.Areas = append(payload.Areas, area)
	}

	payload.GeneratedAt = time.Now().In(eat).Format(fupTimeFormat)
	return payload, nil
}

func nullableFloat(value sql.NullFloat64) *float64 {
	if !value.Valid {
		return nil
	}
	return &value.Float64
}

func main() {
	addr := flag.String("addr", "127.0.0.1:19090", "HTTP listen address")
	noBrowser := flag.Bool("no-browser", false, "do not open a browser")
	databaseURL := flag.String("database-url", os.Getenv("DATABASE_URL"), "PostgreSQL connection URL")
	basemapDir := flag.String("basemap-dir", "basemaps", "directory serving /basemaps/ (large pmtiles kept out of the binary)")
	flag.Parse()

	if *databaseURL == "" {
		*databaseURL = "postgres://dashboard@127.0.0.1:5432/unlimited_package_user_care?sslmode=disable"
	}
	db, err := sql.Open("postgres", *databaseURL)
	if err != nil {
		log.Fatalf("open database: %v", err)
	}
	db.SetMaxOpenConns(4)

	assets, err := fs.Sub(frontend, "dist")
	if err != nil {
		log.Fatalf("embed dist: %v", err)
	}

	var cacheMu sync.Mutex
	var cacheBytes []byte
	var cacheAt time.Time

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		if err := db.Ping(); err != nil {
			http.Error(w, `{"status":"database unavailable"}`, http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"status":"ok"}`)
	})
	mux.HandleFunc("/api/dashboard", func(w http.ResponseWriter, r *http.Request) {
		cacheMu.Lock()
		if time.Since(cacheAt) < 15*time.Second && cacheBytes != nil {
			body := cacheBytes
			cacheMu.Unlock()
			serveDashboard(w, r, body)
			return
		}
		cacheMu.Unlock()

		payload, err := queryDashboard(db)
		if err != nil {
			log.Printf("dashboard query failed: %v", err)
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		var buf bytes.Buffer
		if err := json.NewEncoder(&buf).Encode(payload); err != nil {
			log.Printf("dashboard encode failed: %v", err)
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		body := buf.Bytes()
		cacheMu.Lock()
		cacheBytes = body
		cacheAt = time.Now()
		cacheMu.Unlock()

		serveDashboard(w, r, body)
	})
	mux.Handle("/basemaps/", http.StripPrefix("/basemaps/", http.FileServer(http.Dir(*basemapDir))))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// index.html must always revalidate, otherwise browsers can keep an
		// old JS bundle (and old anchor logic) across deployments.
		if r.URL.Path == "/" {
			w.Header().Set("Cache-Control", "no-cache")
		}
		http.FileServer(http.FS(assets)).ServeHTTP(w, r)
	})


	server := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	log.Printf("FUP dashboard listening on %s", *addr)
	if runtime.GOOS == "windows" && !*noBrowser {
		go func() {
			time.Sleep(300 * time.Millisecond)
			url := "http://" + *addr
			openBrowser(url)
		}()
	}
	log.Fatal(server.ListenAndServe())
}

func openBrowser(url string) {
	_ = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Start()
}

func serveDashboard(w http.ResponseWriter, r *http.Request, body []byte) {
	w.Header().Set("Content-Type", "application/json")
	if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		w.Write(body)
		return
	}
	w.Header().Set("Content-Encoding", "gzip")
	gz := gzip.NewWriter(w)
	gz.Write(body)
	gz.Close()
}
