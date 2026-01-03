from flask import Flask, request, jsonify, render_template
import sqlite3
import uuid
import datetime

app = Flask(__name__, static_folder="static", template_folder="templates")
DB = "polls.db"


def connect():
    return sqlite3.connect(DB, check_same_thread=False)


def init_db():
    con = connect()
    cur = con.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS polls (
            id TEXT PRIMARY KEY,
            question TEXT NOT NULL,
            options TEXT NOT NULL,
            is_public INTEGER NOT NULL,
            expires_at TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS votes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            poll_id TEXT NOT NULL,
            option_index INTEGER NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    con.commit()
    con.close()


init_db()


def now_iso():
    return datetime.datetime.utcnow().isoformat()


def parse_iso(dt_str):
    if not dt_str:
        return None
    try:
        if dt_str.endswith("Z"):
            dt_str = dt_str[:-1]
        return datetime.datetime.fromisoformat(dt_str)
    except Exception:
        return None


def is_expired(expires_at):
    dt = parse_iso(expires_at)
    if not dt:
        return False
    return datetime.datetime.utcnow() > dt


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/polls", methods=["GET"])
def list_polls():
    con = connect()
    cur = con.cursor()
    cur.execute("SELECT id, question, options, is_public, expires_at FROM polls ORDER BY rowid DESC")
    rows = cur.fetchall()
    con.close()

    polls = []
    for id_, q, opts, pub, exp in rows:
        polls.append({
            "id": id_,
            "question": q,
            "options": opts.split(","),
            "is_public": bool(pub),
            "expires_at": exp,
            "expired": is_expired(exp)
        })

    return jsonify(polls)


@app.route("/api/polls", methods=["POST"])
def create_poll():
    data = request.get_json() or {}

    question = (data.get("question") or "").strip()
    options_raw = data.get("options") or []
    options = [str(o).strip() for o in options_raw if str(o).strip()]
    is_public = 1 if data.get("is_public", True) else 0
    expires_at = data.get("expires_at")

    if not question or len(options) < 2 or len(options) > 10:
        return jsonify({"error": "Provide a question and 2–10 options"}), 400

    poll_id = uuid.uuid4().hex[:8]

    con = connect()
    cur = con.cursor()
    cur.execute(
        "INSERT INTO polls VALUES (?, ?, ?, ?, ?)",
        (poll_id, question, ",".join(options), is_public, expires_at)
    )
    con.commit()
    con.close()

    return jsonify({"id": poll_id})


@app.route("/api/polls/<poll_id>", methods=["GET"])
def get_poll(poll_id):
    con = connect()
    cur = con.cursor()

    cur.execute("SELECT question, options, is_public, expires_at FROM polls WHERE id=?", (poll_id,))
    row = cur.fetchone()

    if not row:
        con.close()
        return jsonify({"error": "Poll not found"}), 404

    question, opts, pub, exp = row

    cur.execute(
        "SELECT option_index, COUNT(*) FROM votes WHERE poll_id=? GROUP BY option_index",
        (poll_id,)
    )
    counts = dict(cur.fetchall())
    con.close()

    options = opts.split(",")
    totals = [counts.get(i, 0) for i in range(len(options))]

    return jsonify({
        "id": poll_id,
        "question": question,
        "options": options,
        "is_public": bool(pub),
        "expires_at": exp,
        "expired": is_expired(exp),
        "totals": totals,
        "total_votes": sum(totals)
    })


@app.route("/api/polls/<poll_id>/vote", methods=["POST"])
def vote(poll_id):
    data = request.get_json() or {}
    option_index = data.get("option_index")

    if not isinstance(option_index, int):
        return jsonify({"error": "option_index must be integer"}), 400

    con = connect()
    cur = con.cursor()
    cur.execute("SELECT options, expires_at FROM polls WHERE id=?", (poll_id,))
    row = cur.fetchone()

    if not row:
        con.close()
        return jsonify({"error": "Poll not found"}), 404

    options_str, expires_at = row
    options_len = len(options_str.split(","))

    if option_index < 0 or option_index >= options_len:
        con.close()
        return jsonify({"error": "Invalid option"}), 400

    if is_expired(expires_at):
        con.close()
        return jsonify({"error": "Poll expired"}), 403

    cur.execute(
        "INSERT INTO votes (poll_id, option_index, created_at) VALUES (?, ?, ?)",
        (poll_id, option_index, now_iso())
    )
    con.commit()
    con.close()

    return jsonify({"ok": True})


if __name__ == "__main__":
    print("Server running at http://127.0.0.1:5000")
    app.run(debug=True)
