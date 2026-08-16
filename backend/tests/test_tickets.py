"""Tests for iteration 7 Support Ticket system (artist <-> admin chat) + related stats/email flows.

Coverage:
  - POST /api/tickets (artist auth only; admin/unauth rejected)
  - GET /api/tickets (artist only, own tickets)
  - GET /api/tickets/{id} (owning artist + admin allowed; cross-artist 403, unauth 401, unknown 404)
  - POST /api/tickets/{id}/reply (admin -> status=answered + notification; artist -> status=open; cross-artist 403)
  - POST /api/tickets/{id}/close (owner + admin)
  - GET /api/admin/tickets (+ status filter)
  - GET /api/admin/export/tickets (.xlsx w/ expected header + row per message)
  - GET /api/admin/stats includes open_tickets + unanswered_tickets (int)
  - GET /api/artist/stats includes open_tickets (int)
  - POST /api/auth/register still returns 200 (best-effort admin+welcome emails)
"""
import io
import uuid
import pytest
import requests
from openpyxl import load_workbook


# --------------------------- Helpers ---------------------------

def _register_artist(api_client, base_url, prefix="tkt"):
    email = f"TEST_{prefix}_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": f"TEST {prefix.upper()} Artist",
        "email": email,
        "mobile": "9876543210",
        "password": "pass1234",
        "pickup_address": "1 Test St",
        "city": "Mumbai",
        "state": "MH",
        "pincode": "400001",
        "agree_to_sell": True,
    }
    r = api_client.post(f"{base_url}/api/auth/register", json=payload)
    assert r.status_code == 200, f"register failed: {r.status_code} {r.text}"
    data = r.json()
    return {
        "token": data["token"],
        "user_id": data["user"]["user_id"],
        "email": email,
        "headers": {"Authorization": f"Bearer {data['token']}"},
    }


# --------------------------- Fixtures ---------------------------

@pytest.fixture(scope="module")
def second_artist(api_client, base_url):
    return _register_artist(api_client, base_url, prefix="tkt2")


@pytest.fixture(scope="module")
def ticket_created(api_client, base_url, artist_ctx):
    subj = f"TEST_subject_{uuid.uuid4().hex[:6]}"
    r = api_client.post(f"{base_url}/api/tickets",
                        json={"subject": subj, "message": "Hello, I need help."},
                        headers=artist_ctx["headers"])
    assert r.status_code == 200, r.text
    t = r.json()
    return t


# ============================================================
# 1. POST /api/tickets  — create ticket
# ============================================================

class TestCreateTicket:
    def test_create_returns_open_ticket_with_first_message(self, api_client, base_url, artist_ctx):
        subj = f"TEST_create_{uuid.uuid4().hex[:6]}"
        r = api_client.post(f"{base_url}/api/tickets",
                            json={"subject": subj, "message": "First message body"},
                            headers=artist_ctx["headers"])
        assert r.status_code == 200, r.text
        t = r.json()
        assert t.get("ticket_id") and len(t["ticket_id"]) >= 8
        assert t["subject"] == subj
        assert t["status"] == "open"
        assert t["last_sender"] == "artist"
        assert t["artist_id"] == artist_ctx["user_id"]
        assert t["artist_email"] == artist_ctx["email"]
        assert isinstance(t.get("messages"), list) and len(t["messages"]) == 1
        m0 = t["messages"][0]
        assert m0["sender"] == "artist"
        assert m0["body"] == "First message body"
        assert m0.get("created_at")
        assert "_id" not in t  # ObjectId must not leak

    def test_admin_cannot_create_ticket(self, api_client, base_url, admin_token):
        r = api_client.post(f"{base_url}/api/tickets",
                            json={"subject": "x", "message": "y"},
                            headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code in (401, 403), r.text

    def test_unauth_cannot_create_ticket(self, api_client, base_url):
        r = requests.post(f"{base_url}/api/tickets",
                          json={"subject": "x", "message": "y"})
        assert r.status_code in (401, 403), r.text


# ============================================================
# 2. GET /api/tickets  — artist's own tickets
# ============================================================

class TestListMyTickets:
    def test_artist_only_sees_own(self, api_client, base_url, artist_ctx, ticket_created, second_artist):
        # second artist has no tickets
        r2 = api_client.get(f"{base_url}/api/tickets", headers=second_artist["headers"])
        assert r2.status_code == 200
        assert r2.json() == []

        r1 = api_client.get(f"{base_url}/api/tickets", headers=artist_ctx["headers"])
        assert r1.status_code == 200
        items = r1.json()
        assert isinstance(items, list) and len(items) >= 1
        ids = [t["ticket_id"] for t in items]
        assert ticket_created["ticket_id"] in ids
        # all rows must belong to caller
        for t in items:
            assert t["artist_id"] == artist_ctx["user_id"]

    def test_admin_forbidden(self, api_client, base_url, admin_token):
        r = api_client.get(f"{base_url}/api/tickets",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code in (401, 403)


# ============================================================
# 3. GET /api/tickets/{id}
# ============================================================

class TestGetTicket:
    def test_owner_can_read(self, api_client, base_url, artist_ctx, ticket_created):
        r = api_client.get(f"{base_url}/api/tickets/{ticket_created['ticket_id']}",
                           headers=artist_ctx["headers"])
        assert r.status_code == 200
        assert r.json()["ticket_id"] == ticket_created["ticket_id"]

    def test_admin_can_read(self, api_client, base_url, admin_token, ticket_created):
        r = api_client.get(f"{base_url}/api/tickets/{ticket_created['ticket_id']}",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        assert r.json()["ticket_id"] == ticket_created["ticket_id"]

    def test_other_artist_forbidden(self, api_client, base_url, second_artist, ticket_created):
        r = api_client.get(f"{base_url}/api/tickets/{ticket_created['ticket_id']}",
                           headers=second_artist["headers"])
        assert r.status_code == 403, r.text

    def test_unauth_401(self, api_client, base_url, ticket_created):
        r = requests.get(f"{base_url}/api/tickets/{ticket_created['ticket_id']}")
        assert r.status_code in (401, 403)

    def test_unknown_ticket_404(self, api_client, base_url, artist_ctx):
        r = api_client.get(f"{base_url}/api/tickets/does-not-exist-{uuid.uuid4().hex}",
                           headers=artist_ctx["headers"])
        assert r.status_code == 404


# ============================================================
# 4. POST /api/tickets/{id}/reply
# ============================================================

class TestReplyTicket:
    def test_admin_reply_sets_answered_and_notifies_artist(
        self, api_client, base_url, artist_ctx, admin_token, ticket_created
    ):
        tid = ticket_created["ticket_id"]
        body = f"admin_reply_{uuid.uuid4().hex[:6]}"
        r = api_client.post(f"{base_url}/api/tickets/{tid}/reply",
                            json={"body": body},
                            headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200, r.text
        t = r.json()
        assert t["status"] == "answered"
        assert t["last_sender"] == "admin"
        assert len(t["messages"]) >= 2
        last = t["messages"][-1]
        assert last["sender"] == "admin"
        assert last["body"] == body

        # verify notification was created for owning artist
        n = api_client.get(f"{base_url}/api/notifications",
                          headers=artist_ctx["headers"])
        assert n.status_code == 200
        payload = n.json()
        assert "items" in payload and isinstance(payload["items"], list)
        titles = [i.get("title") for i in payload["items"]]
        assert "Support reply" in titles, f"notification not created; got {titles}"

    def test_artist_reply_sets_open(self, api_client, base_url, artist_ctx, ticket_created):
        tid = ticket_created["ticket_id"]
        body = f"artist_reply_{uuid.uuid4().hex[:6]}"
        r = api_client.post(f"{base_url}/api/tickets/{tid}/reply",
                            json={"body": body},
                            headers=artist_ctx["headers"])
        assert r.status_code == 200, r.text
        t = r.json()
        assert t["status"] == "open"
        assert t["last_sender"] == "artist"
        last = t["messages"][-1]
        assert last["sender"] == "artist"
        assert last["body"] == body

    def test_other_artist_reply_403(self, api_client, base_url, second_artist, ticket_created):
        r = api_client.post(f"{base_url}/api/tickets/{ticket_created['ticket_id']}/reply",
                            json={"body": "malicious"},
                            headers=second_artist["headers"])
        assert r.status_code == 403


# ============================================================
# 5. POST /api/tickets/{id}/close
# ============================================================

class TestCloseTicket:
    def test_owner_can_close(self, api_client, base_url, artist_ctx):
        # create a fresh ticket to close
        c = api_client.post(f"{base_url}/api/tickets",
                            json={"subject": "TEST_close_owner", "message": "close me"},
                            headers=artist_ctx["headers"])
        tid = c.json()["ticket_id"]
        r = api_client.post(f"{base_url}/api/tickets/{tid}/close",
                            headers=artist_ctx["headers"])
        assert r.status_code == 200
        assert r.json().get("ok") is True

        g = api_client.get(f"{base_url}/api/tickets/{tid}", headers=artist_ctx["headers"])
        assert g.json()["status"] == "closed"

    def test_admin_can_close(self, api_client, base_url, artist_ctx, admin_token):
        c = api_client.post(f"{base_url}/api/tickets",
                            json={"subject": "TEST_close_admin", "message": "close by admin"},
                            headers=artist_ctx["headers"])
        tid = c.json()["ticket_id"]
        r = api_client.post(f"{base_url}/api/tickets/{tid}/close",
                            headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        g = api_client.get(f"{base_url}/api/tickets/{tid}", headers=artist_ctx["headers"])
        assert g.json()["status"] == "closed"


# ============================================================
# 6. GET /api/admin/tickets  (list + status filter)
# ============================================================

class TestAdminListTickets:
    def test_admin_lists_all_and_filters(self, api_client, base_url, artist_ctx, admin_token):
        # create 3 tickets in distinct states
        subj_prefix = f"TEST_admfilter_{uuid.uuid4().hex[:4]}"

        # open (fresh)
        c1 = api_client.post(f"{base_url}/api/tickets",
                             json={"subject": f"{subj_prefix}_open", "message": "hi"},
                             headers=artist_ctx["headers"]).json()
        # answered (admin replies)
        c2 = api_client.post(f"{base_url}/api/tickets",
                             json={"subject": f"{subj_prefix}_ans", "message": "hi"},
                             headers=artist_ctx["headers"]).json()
        api_client.post(f"{base_url}/api/tickets/{c2['ticket_id']}/reply",
                        json={"body": "reply"},
                        headers={"Authorization": f"Bearer {admin_token}"})
        # closed
        c3 = api_client.post(f"{base_url}/api/tickets",
                             json={"subject": f"{subj_prefix}_cls", "message": "hi"},
                             headers=artist_ctx["headers"]).json()
        api_client.post(f"{base_url}/api/tickets/{c3['ticket_id']}/close",
                        headers=artist_ctx["headers"])

        # no filter
        r = api_client.get(f"{base_url}/api/admin/tickets",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        all_ids = {t["ticket_id"] for t in r.json()}
        for c in (c1, c2, c3):
            assert c["ticket_id"] in all_ids

        # filter=open
        ro = api_client.get(f"{base_url}/api/admin/tickets?status=open",
                            headers={"Authorization": f"Bearer {admin_token}"})
        assert ro.status_code == 200
        statuses = {t["status"] for t in ro.json()}
        assert statuses == {"open"} if statuses else True
        ids = {t["ticket_id"] for t in ro.json()}
        assert c1["ticket_id"] in ids
        assert c2["ticket_id"] not in ids
        assert c3["ticket_id"] not in ids

        # filter=answered
        ra = api_client.get(f"{base_url}/api/admin/tickets?status=answered",
                            headers={"Authorization": f"Bearer {admin_token}"})
        assert ra.status_code == 200
        ids = {t["ticket_id"] for t in ra.json()}
        assert c2["ticket_id"] in ids
        assert c1["ticket_id"] not in ids
        assert c3["ticket_id"] not in ids

        # filter=closed
        rc = api_client.get(f"{base_url}/api/admin/tickets?status=closed",
                            headers={"Authorization": f"Bearer {admin_token}"})
        assert rc.status_code == 200
        ids = {t["ticket_id"] for t in rc.json()}
        assert c3["ticket_id"] in ids
        assert c1["ticket_id"] not in ids
        assert c2["ticket_id"] not in ids

    def test_artist_forbidden(self, api_client, base_url, artist_ctx):
        r = api_client.get(f"{base_url}/api/admin/tickets", headers=artist_ctx["headers"])
        assert r.status_code in (401, 403)

    def test_unauth_forbidden(self, base_url):
        r = requests.get(f"{base_url}/api/admin/tickets")
        assert r.status_code in (401, 403)


# ============================================================
# 7. GET /api/admin/export/tickets  (xlsx)
# ============================================================

class TestExportTickets:
    EXPECTED_HEADER = ["Ticket ID", "Artist Name", "Artist Email", "Subject", "Status",
                       "Created", "Last Updated", "Message #", "Sender",
                       "Message", "Message Time"]

    def test_export_admin_only(self, api_client, base_url, artist_ctx):
        r = api_client.get(f"{base_url}/api/admin/export/tickets",
                           headers=artist_ctx["headers"])
        assert r.status_code in (401, 403)

    def test_export_returns_valid_xlsx_with_row_per_message(
        self, api_client, base_url, artist_ctx, admin_token
    ):
        # create a fresh ticket + admin reply → 2 messages
        subj = f"TEST_export_{uuid.uuid4().hex[:6]}"
        c = api_client.post(f"{base_url}/api/tickets",
                            json={"subject": subj, "message": "msg1"},
                            headers=artist_ctx["headers"]).json()
        tid = c["ticket_id"]
        api_client.post(f"{base_url}/api/tickets/{tid}/reply",
                        json={"body": "msg2_admin"},
                        headers={"Authorization": f"Bearer {admin_token}"})

        r = api_client.get(f"{base_url}/api/admin/export/tickets",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )

        wb = load_workbook(io.BytesIO(r.content))
        assert "Support Tickets" in wb.sheetnames
        ws = wb["Support Tickets"]

        header = [c.value for c in ws[1]]
        assert header == self.EXPECTED_HEADER, f"header mismatch: {header}"

        # collect rows for our test ticket
        rows_for_ticket = []
        for row in ws.iter_rows(min_row=2, values_only=True):
            if row[0] == tid:
                rows_for_ticket.append(row)

        # 2 messages → 2 rows
        assert len(rows_for_ticket) == 2, f"expected 2 message rows, got {len(rows_for_ticket)}"

        # verify row layout
        senders = [r[8] for r in rows_for_ticket]
        bodies = [r[9] for r in rows_for_ticket]
        msg_nums = [r[7] for r in rows_for_ticket]
        assert senders == ["artist", "admin"]
        assert bodies == ["msg1", "msg2_admin"]
        assert msg_nums == [1, 2]
        # subject + email consistent
        for r in rows_for_ticket:
            assert r[3] == subj
            assert r[2] == artist_ctx["email"]
            assert r[4] == "answered"


# ============================================================
# 8. Stats include ticket counters
# ============================================================

class TestStatsIncludeTickets:
    def test_admin_stats_has_ticket_counters(self, api_client, base_url, admin_token):
        r = api_client.get(f"{base_url}/api/admin/stats",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        d = r.json()
        assert "open_tickets" in d and isinstance(d["open_tickets"], int)
        assert "unanswered_tickets" in d and isinstance(d["unanswered_tickets"], int)
        assert d["open_tickets"] >= d["unanswered_tickets"]  # open includes answered+open? No, sanity: unanswered <= open

    def test_artist_stats_has_open_tickets(self, api_client, base_url, artist_ctx):
        r = api_client.get(f"{base_url}/api/artist/stats", headers=artist_ctx["headers"])
        assert r.status_code == 200
        d = r.json()
        assert "open_tickets" in d and isinstance(d["open_tickets"], int)
        assert d["open_tickets"] >= 1  # artist_ctx has at least one open/answered ticket from earlier tests


# ============================================================
# 9. Registration still returns 200 (email is best-effort)
# ============================================================

class TestRegistrationNonBlocking:
    def test_register_returns_token_and_user(self, api_client, base_url):
        email = f"TEST_regmail_{uuid.uuid4().hex[:8]}@test.com"
        r = api_client.post(f"{base_url}/api/auth/register", json={
            "full_name": "TEST Reg Mail",
            "email": email,
            "mobile": "9999999999",
            "password": "pass1234",
            "pickup_address": "1 test",
            "city": "Mumbai",
            "state": "MH",
            "pincode": "400001",
        "agree_to_sell": True,
        })
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("token")
        assert d.get("user", {}).get("email") == email
