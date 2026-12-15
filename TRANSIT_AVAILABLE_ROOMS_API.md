# Highlanderstay Transit Available Rooms API (AI Integration Reference)

Public, read-only, real-time JSON API for querying available **Transit Rooms (3h / 6h / 12h / 24h)** across all branches, modeled after the OpenKos `GET /api/v1/available-rooms` schema.

---

## Endpoints (Categorized per Cabang)

| Scope | Endpoint URL | Returns |
| :--- | :--- | :--- |
| **Cabang Greenville / Mangga** | `GET https://highlanderstay.com/api/v1/transit/available-rooms/greenville` *(alias: `/mangga`)* | Single branch object (`data: { ... }`) |
| **Cabang Palembang** | `GET https://highlanderstay.com/api/v1/transit/available-rooms/palembang` | Single branch object (`data: { ... }`) |
| **All Branches** | `GET https://highlanderstay.com/api/v1/transit/available-rooms` | Array of all branches (`data: [ ... ]`) + `branch_endpoints` |

- **Authentication**: None required (Public Read-Only API — matches OpenKos `available-rooms`).
- **Response Format**: `application/json`

---

## Query Parameters (All Optional)

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `branch` or `branch_id` | string \| number | *(all)* | Filter by branch ID (`1`, `4`) or keyword (`greenville`, `mangga`, `palembang`). |
| `duration` | number | *(all)* | Filter returned `rates` to a specific package: `3`, `6`, `12`, or `24` (hours). |
| `check_in_date` | string (`YYYY-MM-DD`) | Today (WIB) | Date used to evaluate dynamic pricing rules (weekday vs. weekend). |
| `check_in_time` | string (`HH:mm`) | Now (WIB) | Time used to evaluate time-range dynamic pricing rules (e.g., night rate `18:00–06:00`). |
| `include_sold_out` | boolean (`true`/`false` or `1`/`0`) | `true` | Set to `false` or `0` to exclude branches with `0` available rooms. |

### Example Requests

```bash
# 1. Get all transit branches & live available rooms right now
curl "https://highlanderstay.com/api/v1/transit/available-rooms"

# 2. Filter only Cabang Palembang
curl "https://highlanderstay.com/api/v1/transit/available-rooms?branch=palembang"

# 3. Check 6-hour package pricing for Saturday night (weekend dynamic rate)
curl "https://highlanderstay.com/api/v1/transit/available-rooms?duration=6&check_in_date=2026-12-19&check_in_time=21:00"

# 4. Only return branches that currently have ready rooms
curl "https://highlanderstay.com/api/v1/transit/available-rooms?include_sold_out=false"
```

---

## Live Availability & Pricing Logic

1. **Real-Time Availability**:
   A room is counted as **available** ONLY when all three conditions hold:
   - `is_available = 1`
   - `room_status = 'available'` (excludes `occupied`, `dirty`, and `maintenance`)
   - No active `checked_in` booking currently occupies that `room_id`
2. **Dynamic Pricing Evaluation**:
   Every rate in `rates[]` automatically applies active `transit_pricing_rules` (matching branch/room scope, weekday/weekend, and time range including overnight ranges) for the `check_in_date` + `check_in_time` in **Asia/Jakarta (WIB)**.

---

## Response Schema

```json
{
  "success": true,
  "generated_at": "2026-12-15T15:35:00+07:00",
  "pricing_context": {
    "check_in_date": "2026-12-15",
    "check_in_time": "15:35",
    "timezone": "Asia/Jakarta (WIB)"
  },
  "summary": {
    "total_branches": 2,
    "total_rooms": 21,
    "total_available_rooms": 14,
    "total_occupied_rooms": 7
  },
  "data": [
    {
      "id": 1,
      "name": "Cabang Greenville / Mangga",
      "slug": "cabang-greenville-mangga",
      "canonical_slug": "cabang-greenville-mangga",
      "canonical_id": "TRANSIT_BRANCH_1",
      "city": "Jakarta Barat",
      "location": "Greenville / Mangga, Jakarta Barat",
      "address": "Jl. Mangga, Greenville, Jakarta Barat",
      "phone": "+6281234567890",
      "booking_url": "https://highlanderstay.com/transit",
      "description": "Kamar transit nyaman & privat di Cabang Greenville / Mangga...",
      "image_url": "https://highlanderstay.com/...",
      "image_urls": ["https://highlanderstay.com/..."],
      "total_rooms_count": 11,
      "available_rooms_count": 8,
      "occupied_rooms_count": 3,
      "dirty_rooms_count": 0,
      "maintenance_rooms_count": 0,
      "availability_status": "Ready 8 kamar",
      "price_range": "Mulai Rp 120.000/3 jam",
      "active_pricing_rule": null,
      "rates": [
        {
          "duration_hours": 3,
          "label": "3 Jam",
          "amount": 120000,
          "billing_interval": 3,
          "billing_unit": "hour",
          "applied_rule": null
        },
        {
          "duration_hours": 6,
          "label": "6 Jam",
          "amount": 175000,
          "billing_interval": 6,
          "billing_unit": "hour",
          "applied_rule": null
        },
        {
          "duration_hours": 12,
          "label": "12 Jam",
          "amount": 240000,
          "billing_interval": 12,
          "billing_unit": "hour",
          "applied_rule": null
        },
        {
          "duration_hours": 24,
          "label": "24 Jam",
          "amount": 320000,
          "billing_interval": 24,
          "billing_unit": "hour",
          "applied_rule": null
        }
      ],
      "facilities": ["AC", "WiFi", "Smart TV", "Kamar Mandi Dalam"],
      "available_rooms": ["MG-101", "MG-102"],
      "available_room_details": [
        {
          "id": 12,
          "room_code": "MG-101",
          "name": "Transit Mangga 101",
          "slug": "transit-mangga-101",
          "room_type": "Standard Transit",
          "capacity": 2,
          "size_sqm": 18,
          "room_status": "available",
          "rates": [
            { "duration_hours": 3, "label": "3 Jam", "amount": 120000, "billing_interval": 3, "billing_unit": "hour", "applied_rule": null }
          ],
          "image_url": "https://highlanderstay.com/..."
        }
      ]
    }
  ]
}
```

---

## AI Agent Usage Guidelines (Recommended Prompt Rules)

When connecting this endpoint to your AI assistant (n8n, OpenAI Function Calling, Gemini Tools, or Chatwoot AI):

1. **Always present by Branch (`name`) + Remaining Count (`availability_status`)** — do not overwhelm customers with individual room unit codes (`MG-101`, `PLB-A101`).
2. **Quote live `rates[]`** for 3h, 6h, 12h, and 24h directly from the API response (do not hardcode prices, since managers can update branch prices and weekend/night rules in `/transit-admin`).
3. **Direct customers to `booking_url`** (`https://highlanderstay.com/transit`) to complete online booking & DOKU payment (requires login, WhatsApp OTP verification, and 16-digit NIK).
4. **Tool Definition Example (JSON Schema for AI Function Calling)**:
   ```json
   {
     "name": "get_transit_available_rooms",
     "description": "Check live available Highlanderstay transit rooms (3, 6, 12, 24 hours) and real-time prices by branch.",
     "parameters": {
       "type": "object",
       "properties": {
         "branch": {
           "type": "string",
           "description": "Optional branch keyword such as 'greenville', 'mangga', or 'palembang'."
         },
         "duration": {
           "type": "integer",
           "enum": [3, 6, 12, 24],
           "description": "Optional transit duration package in hours."
         },
         "check_in_date": {
           "type": "string",
           "description": "Optional check-in date (YYYY-MM-DD) for dynamic pricing."
         },
         "check_in_time": {
           "type": "string",
           "description": "Optional check-in time (HH:mm, WIB) for dynamic pricing."
         }
       }
     }
   }
   ```
