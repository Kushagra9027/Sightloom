import sqlite3

for db in ['backend/app.db', 'backend/datavyn.db', 'backend/sql_app.db']:
    try:
        conn = sqlite3.connect(db)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [r[0] for r in cur.fetchall()]
        print(f"=== {db} ===")
        print("Tables:", tables)
        for t in tables:
            if 'data' in t.lower():
                cur.execute(f"SELECT * FROM {t} LIMIT 5")
                cols = [d[0] for d in cur.description]
                print(f"  {t} cols: {cols}")
                rows = cur.fetchall()
                for row in rows:
                    print(f"    row: {row}")
    except Exception as e:
        print(f"Error {db}: {e}")
